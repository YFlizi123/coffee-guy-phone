package com.yflizi.phoneinfo

import android.app.Activity
import android.app.ActivityManager
import android.app.AppOpsManager
import android.app.admin.DevicePolicyManager
import android.app.usage.StorageStatsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.Process
import android.os.StatFs
import android.os.SystemClock
import android.os.storage.StorageManager
import android.Manifest
import android.content.pm.PackageManager as PM
import android.os.Bundle
import android.provider.Settings
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import java.util.Locale
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONArray
import org.json.JSONObject

/** Arguments for [PhoneInfoPlugin.openAppSettings]: `{ packageName: "..." }`. */
@InvokeArg
class OpenAppSettingsArgs {
    var packageName: String? = null
}

/** Arguments for [PhoneInfoPlugin.speakText]: `{ text: "..." }`. */
@InvokeArg
class SpeakArgs {
    var text: String? = null
}

/**
 * Real Android phone inspection for «صاحب القهوة يحلل هاتفك».
 *
 * Every scan section is wrapped in its own try/catch: one failing section
 * leaves its fields null/empty and adds a Darija explanation to `notes`,
 * it never kills the whole scan and never invents a number.
 * Nothing here touches the network; results only go back to the WebView.
 */
@TauriPlugin
@Suppress("DEPRECATION") // pre-API-33 PackageManager / installer fallbacks below
class PhoneInfoPlugin(private val activity: Activity) : Plugin(activity) {

    private val context: Context
        get() = activity.applicationContext

    private data class UserApp(
        val packageInfo: PackageInfo,
        val appInfo: ApplicationInfo,
        val name: String,
        val packageName: String
    )

    companion object {
        private const val DAY_MS = 24L * 60L * 60L * 1000L
        private const val TOP_LIMIT = 10
        private const val SUSPICIOUS_LIMIT = 50
        private const val MIN_SUSPICIOUS_SCORE = 20

        /** Installers considered known stores (no suspicious points). */
        private val KNOWN_STORES = setOf(
            "com.android.vending",               // Google Play
            "com.sec.android.app.samsungapps",   // Galaxy Store
            "com.xiaomi.mipicks",                // Xiaomi GetApps
            "com.huawei.appmarket"               // Huawei AppGallery
        )
    }

    // ------------------------------------------------------------------
    // Commands
    // ------------------------------------------------------------------

    @Command
    fun scanPhone(invoke: Invoke) {
        // StorageStatsManager over every user app can be slow; keep it
        // off the main thread so the UI does not freeze / ANR.
        Thread {
            try {
                invoke.resolve(buildScan())
            } catch (e: Exception) {
                invoke.reject("scanPhone فشل: ${e.message ?: e.javaClass.simpleName}")
            }
        }.start()
    }

    @Command
    fun openUsageAccessSettings(invoke: Invoke) {
        activity.runOnUiThread {
            try {
                activity.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
                invoke.resolve(settingsResult(opened = true, note = null))
            } catch (e: Exception) {
                // Some OEM builds hide the dedicated screen; fall back to
                // general Settings rather than failing silently.
                try {
                    activity.startActivity(Intent(Settings.ACTION_SETTINGS))
                    invoke.resolve(
                        settingsResult(
                            opened = true,
                            note = "فتحنا الإعدادات العامة، قلب على «الوصول إلى بيانات الاستعمال» وفعلها لهاد التطبيق"
                        )
                    )
                } catch (e2: Exception) {
                    invoke.resolve(
                        settingsResult(
                            opened = false,
                            note = "ما قدرناش نفتحو إعدادات الوصول إلى بيانات الاستعمال في هاد الهاتف"
                        )
                    )
                }
            }
        }
    }

    @Command
    fun openAppSettings(invoke: Invoke) {
        val args = try {
            invoke.parseArgs(OpenAppSettingsArgs::class.java)
        } catch (e: Exception) {
            null
        }
        val packageName = args?.packageName?.trim().orEmpty()
        if (packageName.isEmpty()) {
            invoke.resolve(settingsResult(opened = false, note = "ما وصلناش اسم التطبيق"))
            return
        }
        activity.runOnUiThread {
            val exists = try {
                context.packageManager.getPackageInfo(packageName, 0)
                true
            } catch (e: Exception) {
                false
            }
            if (!exists) {
                invoke.resolve(
                    settingsResult(opened = false, note = "هاد التطبيق ما لقيناهش في الهاتف")
                )
                return@runOnUiThread
            }
            try {
                val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.fromParts("package", packageName, null)
                }
                activity.startActivity(intent)
                invoke.resolve(settingsResult(opened = true, note = null))
            } catch (e: Exception) {
                invoke.resolve(
                    settingsResult(
                        opened = false,
                        note = "ما قدرناش نفتحو إعدادات هاد التطبيق في هاد الهاتف"
                    )
                )
            }
        }
    }

    // ------------------------------------------------------------------
    // Floating bubble over other apps (SYSTEM_ALERT_WINDOW rules)
    // ------------------------------------------------------------------

    private fun overlayResult(note: String?): JSObject {
        val result = JSObject()
        result.put("available", true)
        result.put("granted", Settings.canDrawOverlays(context))
        result.put("running", BubbleService.isRunning)
        result.putOrNull("note", note)
        return result
    }

    @Command
    fun overlayStatus(invoke: Invoke) {
        invoke.resolve(overlayResult(null))
    }

    @Command
    fun openOverlaySettings(invoke: Invoke) {
        activity.runOnUiThread {
            try {
                // Deep-link straight to this app's "Display over other
                // apps" toggle; the user grants/revokes it there.
                val intent = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.fromParts("package", context.packageName, null)
                )
                activity.startActivity(intent)
                invoke.resolve(overlayResult(null))
            } catch (e: Exception) {
                try {
                    activity.startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION))
                    invoke.resolve(overlayResult("قلّب على «صاحب القهوة» في اللائحة وفعّل «الظهور فوق التطبيقات»"))
                } catch (e2: Exception) {
                    invoke.resolve(overlayResult("ما قدرناش نفتحو إعدادات الظهور فوق التطبيقات في هاد الهاتف"))
                }
            }
        }
    }

    @Command
    fun startBubble(invoke: Invoke) {
        activity.runOnUiThread {
            if (!Settings.canDrawOverlays(context)) {
                invoke.resolve(overlayResult("خاصك تفعّل إذن «الظهور فوق التطبيقات» أولاً من الإعدادات"))
                return@runOnUiThread
            }
            try {
                val intent = Intent(context, BubbleService::class.java)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(intent)
                } else {
                    context.startService(intent)
                }
                invoke.resolve(overlayResult("الفقاعة بدات ☕ جرّها لعلامة ✕ لتحت ولا اضغط عليها مطولاً باش توقفها"))
            } catch (e: Exception) {
                invoke.resolve(overlayResult("ما قدرناش نشغلو الفقاعة: ${e.message ?: e.javaClass.simpleName}"))
            }
        }
    }

    @Command
    fun stopBubble(invoke: Invoke) {
        activity.runOnUiThread {
            try {
                context.stopService(Intent(context, BubbleService::class.java))
                invoke.resolve(overlayResult("توقفات الفقاعة"))
            } catch (e: Exception) {
                invoke.resolve(overlayResult("ما قدرناش نوقفو الفقاعة من هنا، وقفها من الإشعار"))
            }
        }
    }

    // ------------------------------------------------------------------
    // Voice talk: SpeechRecognizer (ar-MA/ar) + TextToSpeech reply.
    // RECORD_AUDIO is a runtime permission: we request it on first use
    // and ask the user to tap again after granting (the plugin has no
    // reliable permission-result callback, so we never block on it).
    // Audio goes to Android's speech service; nothing is recorded or
    // stored by this plugin.
    // ------------------------------------------------------------------

    private var speechRecognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false

    private fun voiceResult(granted: Boolean, text: String?, note: String?): JSObject {
        val result = JSObject()
        result.put("available", true)
        result.put("granted", granted)
        result.putOrNull("text", text)
        result.putOrNull("note", note)
        return result
    }

    @Command
    fun startListening(invoke: Invoke) {
        activity.runOnUiThread {
            if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PM.PERMISSION_GRANTED) {
                try {
                    activity.requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 4202)
                } catch (_: Exception) { }
                invoke.resolve(voiceResult(false, null,
                    "خاصك توافق على إذن الميكروفون أولاً، ومن بعد عاود اضغط «هضر مع صاحب القهوة» 🎙️"))
                return@runOnUiThread
            }
            if (!SpeechRecognizer.isRecognitionAvailable(context)) {
                invoke.resolve(voiceResult(true, null,
                    "خدمة التعرف على الصوت ما متوفراش في هاد الهاتف 😟 جرّب تثبّت تطبيق Google وتفعّل التعرف الصوتي"))
                return@runOnUiThread
            }
            try {
                speechRecognizer?.destroy()
                val recognizer = SpeechRecognizer.createSpeechRecognizer(context)
                speechRecognizer = recognizer
                var resolved = false
                fun finish(text: String?, note: String?) {
                    if (resolved) return
                    resolved = true
                    try { recognizer.destroy() } catch (_: Exception) { }
                    if (speechRecognizer === recognizer) speechRecognizer = null
                    invoke.resolve(voiceResult(true, text, note))
                }
                recognizer.setRecognitionListener(object : RecognitionListener {
                    override fun onResults(results: Bundle?) {
                        val text = results
                            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull()?.trim()
                        if (text.isNullOrEmpty()) finish(null, "ما سمعتكش مزيان 😅 عاود وقرّب من الميكروفون")
                        else finish(text, null)
                    }
                    override fun onError(error: Int) {
                        val note = when (error) {
                            SpeechRecognizer.ERROR_NO_MATCH,
                            SpeechRecognizer.ERROR_SPEECH_TIMEOUT ->
                                "ما سمعتكش مزيان 😅 عاود وقرّب من الميكروفون"
                            SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
                                "إذن الميكروفون ما معطيش، فعّلو من الإعدادات ← التطبيقات ← صاحب القهوة ← الأذونات"
                            SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT ->
                                "التعرف على الصوت خاصو الإنترنت في هاد الهاتف 🌐 تأكد من الاتصال وعاود"
                            else -> "وقع مشكل في التعرف على الصوت (رمز $error)، عاود المحاولة"
                        }
                        finish(null, note)
                    }
                    override fun onReadyForSpeech(params: Bundle?) {}
                    override fun onBeginningOfSpeech() {}
                    override fun onRmsChanged(rmsdB: Float) {}
                    override fun onBufferReceived(buffer: ByteArray?) {}
                    override fun onEndOfSpeech() {}
                    override fun onPartialResults(partialResults: Bundle?) {}
                    override fun onEvent(eventType: Int, params: Bundle?) {}
                })
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    // Moroccan Arabic first; recognizer falls back to ar.
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-MA")
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "ar-MA")
                    putExtra(RecognizerIntent.EXTRA_ONLY_RETURN_LANGUAGE_PREFERENCE, false)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                }
                recognizer.startListening(intent)
            } catch (e: Exception) {
                invoke.resolve(voiceResult(true, null,
                    "ما قدرناش نشغلو الميكروفون: ${e.message ?: e.javaClass.simpleName}"))
            }
        }
    }

    @Command
    fun speakText(invoke: Invoke) {
        val text = try { invoke.parseArgs(SpeakArgs::class.java)?.text } catch (_: Exception) { null }
            ?.trim().orEmpty()
        if (text.isEmpty()) {
            invoke.resolve(voiceResult(true, null, "ما كاين حتى نص باش نقراه"))
            return
        }
        activity.runOnUiThread {
            fun speakNow() {
                // Arabic voice if the engine has one (ar-MA, else ar).
                val lang = listOf(Locale("ar", "MA"), Locale("ar"))
                    .firstOrNull { (tts?.isLanguageAvailable(it) ?: -1) >= TextToSpeech.LANG_AVAILABLE }
                if (lang != null) tts?.language = lang
                tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "coffee-guy-reply")
                invoke.resolve(voiceResult(true, text,
                    if (lang == null) "صوت عربي ما متوفرش في هاد الهاتف، الجواب مكتوب في الفقاعة" else null))
            }
            if (tts != null && ttsReady) {
                speakNow()
            } else {
                tts = TextToSpeech(context) { status ->
                    ttsReady = status == TextToSpeech.SUCCESS
                    activity.runOnUiThread {
                        if (ttsReady) speakNow()
                        else invoke.resolve(voiceResult(true, text,
                            "محرك الصوت ما خدامش في هاد الهاتف، الجواب مكتوب في الفقاعة"))
                    }
                }
            }
        }
    }

    @Command
    fun stopSpeaking(invoke: Invoke) {
        activity.runOnUiThread {
            try { tts?.stop() } catch (_: Exception) { }
            try { speechRecognizer?.cancel() } catch (_: Exception) { }
            invoke.resolve(voiceResult(true, null, null))
        }
    }

    private fun settingsResult(opened: Boolean, note: String?): JSObject {
        val result = JSObject()
        result.put("available", true)
        result.put("opened", opened)
        result.putOrNull("note", note)
        return result
    }

    // ------------------------------------------------------------------
    // Scan
    // ------------------------------------------------------------------

    private fun buildScan(): JSObject {
        val root = JSObject()
        val notes = JSONArray()

        root.put("available", true)
        // Stable shape: every scalar starts null, sections overwrite what
        // they could really read.
        for (key in listOf(
            "model", "manufacturer", "androidVersion", "sdkInt",
            "batteryPct", "batteryHealth", "batteryTempC", "batteryStatus",
            "ramTotalMb", "ramAvailMb", "storageTotalGb", "storageFreeGb",
            "uptimeHours", "appsCount"
        )) {
            root.put(key, JSONObject.NULL)
        }
        root.put("usageAccessGranted", false)
        root.put("topBySize", JSONArray())
        root.put("topByUsage", JSONArray())
        root.put("suspicious", JSONArray())

        scanDevice(root, notes)
        scanBattery(root, notes)
        scanRam(root, notes)
        scanStorage(root, notes)
        scanUptime(root, notes)

        val usageAccessGranted = try {
            hasUsageAccess()
        } catch (e: Exception) {
            notes.put("usageAccess: ما قدرناش نتحققو من صلاحية الوصول إلى بيانات الاستعمال")
            false
        }
        root.put("usageAccessGranted", usageAccessGranted)

        val userApps: List<UserApp>? = try {
            val apps = loadUserApps()
            root.put("appsCount", apps.size)
            apps
        } catch (e: Exception) {
            notes.put("apps: ما قدرناش نقراو قائمة التطبيقات المثبتة")
            null
        }

        if (userApps != null) {
            // Each list section is isolated: a failure in one leaves the
            // others (and the scalar facts above) intact.
            root.put(
                "topBySize",
                try {
                    topBySize(userApps, usageAccessGranted, notes)
                } catch (e: Exception) {
                    notes.put("topBySize: ما قدرناش نقراو حجم التطبيقات")
                    JSONArray()
                }
            )
            root.put(
                "topByUsage",
                try {
                    topByUsage(userApps, usageAccessGranted, notes)
                } catch (e: Exception) {
                    notes.put("topByUsage: ما قدرناش نقراو إحصائيات استعمال التطبيقات")
                    JSONArray()
                }
            )
            root.put(
                "suspicious",
                try {
                    suspiciousApps(userApps, notes)
                } catch (e: Exception) {
                    notes.put("suspicious: ما قدرناش نكملو فحص التطبيقات المشبوهة")
                    JSONArray()
                }
            )
        } else {
            notes.put("topBySize: ما متوفرش حيت قائمة التطبيقات ما تقراتش")
            notes.put("topByUsage: ما متوفرش حيت قائمة التطبيقات ما تقراتش")
            notes.put("suspicious: ما متوفرش حيت قائمة التطبيقات ما تقراتش")
        }

        root.put("notes", notes)
        return root
    }

    private fun scanDevice(root: JSObject, notes: JSONArray) {
        try {
            root.putOrNull("model", Build.MODEL)
            root.putOrNull("manufacturer", Build.MANUFACTURER)
            root.putOrNull("androidVersion", Build.VERSION.RELEASE)
            root.put("sdkInt", Build.VERSION.SDK_INT)
        } catch (e: Exception) {
            notes.put("device: ما قدرناش نقراو معلومات الجهاز")
        }
    }

    private fun scanBattery(root: JSObject, notes: JSONArray) {
        try {
            val intent = context.registerReceiver(
                null,
                IntentFilter(Intent.ACTION_BATTERY_CHANGED)
            )
            if (intent == null) {
                notes.put("battery: ما قدرناش نقراو حالة البطارية")
                return
            }
            val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
            if (level >= 0 && scale > 0) {
                root.put("batteryPct", Math.round(level * 100f / scale))
            }
            if (intent.hasExtra(BatteryManager.EXTRA_HEALTH)) {
                root.putOrNull(
                    "batteryHealth",
                    when (intent.getIntExtra(BatteryManager.EXTRA_HEALTH, -1)) {
                        BatteryManager.BATTERY_HEALTH_GOOD -> "مزيانة"
                        BatteryManager.BATTERY_HEALTH_OVERHEAT -> "سخونة بزاف"
                        BatteryManager.BATTERY_HEALTH_DEAD -> "ميتة"
                        BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE -> "الجهد زائد"
                        BatteryManager.BATTERY_HEALTH_COLD -> "باردة بزاف"
                        BatteryManager.BATTERY_HEALTH_UNSPECIFIED_FAILURE -> "فيها مشكل"
                        else -> "ما معروفاش"
                    }
                )
            }
            if (intent.hasExtra(BatteryManager.EXTRA_TEMPERATURE)) {
                // EXTRA_TEMPERATURE is in tenths of a degree Celsius.
                val tenths = intent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0)
                root.put("batteryTempC", round(tenths / 10.0, 1))
            }
            if (intent.hasExtra(BatteryManager.EXTRA_STATUS)) {
                root.putOrNull(
                    "batteryStatus",
                    when (intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)) {
                        BatteryManager.BATTERY_STATUS_CHARGING -> "كتشارجا"
                        BatteryManager.BATTERY_STATUS_DISCHARGING -> "كتفرغ"
                        BatteryManager.BATTERY_STATUS_FULL -> "عامرة"
                        BatteryManager.BATTERY_STATUS_NOT_CHARGING -> "ما كتشارجاش"
                        else -> "ما معروفاش"
                    }
                )
            }
        } catch (e: Exception) {
            notes.put("battery: ما قدرناش نقراو حالة البطارية")
        }
    }

    private fun scanRam(root: JSObject, notes: JSONArray) {
        try {
            val activityManager =
                context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            if (activityManager == null) {
                notes.put("ram: ما قدرناش نقراو الذاكرة (RAM)")
                return
            }
            val info = ActivityManager.MemoryInfo()
            activityManager.getMemoryInfo(info)
            if (info.totalMem > 0) {
                root.put("ramTotalMb", info.totalMem / (1024L * 1024L))
            }
            if (info.availMem > 0) {
                root.put("ramAvailMb", info.availMem / (1024L * 1024L))
            }
        } catch (e: Exception) {
            notes.put("ram: ما قدرناش نقراو الذاكرة (RAM)")
        }
    }

    private fun scanStorage(root: JSObject, notes: JSONArray) {
        try {
            val stat = StatFs(Environment.getDataDirectory().path)
            val totalBytes = stat.totalBytes
            val freeBytes = stat.availableBytes
            if (totalBytes > 0) {
                root.put("storageTotalGb", round(totalBytes / 1073741824.0, 2))
            }
            if (freeBytes >= 0) {
                root.put("storageFreeGb", round(freeBytes / 1073741824.0, 2))
            }
        } catch (e: Exception) {
            notes.put("storage: ما قدرناش نقراو مساحة التخزين")
        }
    }

    private fun scanUptime(root: JSObject, notes: JSONArray) {
        try {
            val uptimeMs = SystemClock.elapsedRealtime()
            root.put("uptimeHours", round(uptimeMs / 3600000.0, 2))
        } catch (e: Exception) {
            notes.put("uptime: ما قدرناش نقراو مدة تشغيل الهاتف")
        }
    }

    private fun hasUsageAccess(): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager
            ?: return false
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        } else {
            appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }

    /** User-installed apps only (system apps, incl. updated ones, excluded). */
    private fun loadUserApps(): List<UserApp> {
        val pm = context.packageManager
        val packages: List<PackageInfo> =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getInstalledPackages(
                    PackageManager.PackageInfoFlags.of(
                        PackageManager.GET_PERMISSIONS.toLong()
                    )
                )
            } else {
                pm.getInstalledPackages(PackageManager.GET_PERMISSIONS)
            }
        return packages.mapNotNull { packageInfo ->
            val appInfo = packageInfo.applicationInfo ?: return@mapNotNull null
            if ((appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0) {
                return@mapNotNull null
            }
            val label = try {
                appInfo.loadLabel(pm).toString().takeIf { it.isNotBlank() }
            } catch (e: Exception) {
                null
            } ?: packageInfo.packageName
            UserApp(packageInfo, appInfo, label, packageInfo.packageName)
        }
    }

    private fun topBySize(
        userApps: List<UserApp>,
        usageAccessGranted: Boolean,
        notes: JSONArray
    ): JSONArray {
        if (!usageAccessGranted) {
            notes.put(
                "topBySize: خاص تفعيل «الوصول إلى بيانات الاستعمال» باش نشوفو حجم كل تطبيق"
            )
            return JSONArray()
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            notes.put("topBySize: حجم التطبيقات ما متوفرش في هاد النسخة القديمة من أندرويد")
            return JSONArray()
        }
        return try {
            val storageStats = context.getSystemService(Context.STORAGE_STATS_SERVICE)
                as? StorageStatsManager
            if (storageStats == null) {
                notes.put("topBySize: خدمة إحصائيات التخزين ما متوفراش في هاد الهاتف")
                return JSONArray()
            }
            val sized = mutableListOf<Pair<UserApp, Long>>()
            var failures = 0
            for (app in userApps) {
                try {
                    val stats = storageStats.queryStatsForPackage(
                        StorageManager.UUID_DEFAULT,
                        app.packageName,
                        Process.myUserHandle()
                    )
                    val bytes = stats.appBytes + stats.dataBytes + stats.cacheBytes
                    sized.add(app to bytes)
                } catch (e: SecurityException) {
                    // No PACKAGE_USAGE_STATS grant for this package (or it
                    // was revoked mid-scan): skip it, count it, never guess.
                    failures++
                } catch (e: Exception) {
                    failures++
                }
            }
            if (sized.isEmpty() && userApps.isNotEmpty()) {
                notes.put("topBySize: ما قدرناش نقراو حجم حتى تطبيق، يمكن الصلاحية ما مفعّلاش مزيان")
            } else if (failures > 0) {
                notes.put("topBySize: ما قدرناش نقراو حجم $failures تطبيق")
            }
            val result = JSONArray()
            for ((app, bytes) in sized.sortedByDescending { it.second }.take(TOP_LIMIT)) {
                val entry = JSONObject()
                entry.put("name", app.name)
                entry.put("package", app.packageName)
                entry.put("sizeMb", round(bytes / 1048576.0, 1))
                result.put(entry)
            }
            result
        } catch (e: Exception) {
            notes.put("topBySize: ما قدرناش نقراو حجم التطبيقات")
            JSONArray()
        }
    }

    private fun topByUsage(
        userApps: List<UserApp>,
        usageAccessGranted: Boolean,
        notes: JSONArray
    ): JSONArray {
        if (!usageAccessGranted) {
            notes.put(
                "topByUsage: خاص تفعيل «الوصول إلى بيانات الاستعمال» باش نشوفو شحال كتستعمل كل تطبيق"
            )
            return JSONArray()
        }
        return try {
            val usageStats = context.getSystemService(Context.USAGE_STATS_SERVICE)
                as? UsageStatsManager
            if (usageStats == null) {
                notes.put("topByUsage: خدمة إحصائيات الاستعمال ما متوفراش في هاد الهاتف")
                return JSONArray()
            }
            val byPackage = userApps.associateBy { it.packageName }
            val end = System.currentTimeMillis()
            val begin = end - 7L * DAY_MS
            val stats = usageStats.queryUsageStats(
                UsageStatsManager.INTERVAL_BEST,
                begin,
                end
            ) ?: emptyList()
            // queryUsageStats can return several buckets per package over
            // 7 days: sum foreground time, keep the most recent last-used.
            val foregroundMs = mutableMapOf<String, Long>()
            val lastUsedMs = mutableMapOf<String, Long>()
            for (stat in stats) {
                val packageName = stat.packageName ?: continue
                if (!byPackage.containsKey(packageName)) continue
                foregroundMs[packageName] =
                    (foregroundMs[packageName] ?: 0L) + stat.totalTimeInForeground
                if (stat.lastTimeUsed > (lastUsedMs[packageName] ?: 0L)) {
                    lastUsedMs[packageName] = stat.lastTimeUsed
                }
            }
            val ranked = foregroundMs.entries
                .filter { it.value > 0L }
                .sortedByDescending { it.value }
                .take(TOP_LIMIT)
            if (ranked.isEmpty()) {
                notes.put("topByUsage: ما كاين حتى استعمال مسجل للتطبيقات في آخر 7 أيام")
            }
            val result = JSONArray()
            for ((packageName, foreground) in ranked) {
                val app = byPackage[packageName] ?: continue
                val entry = JSONObject()
                entry.put("name", app.name)
                entry.put("package", packageName)
                entry.put("foregroundMinutes", foreground / 60000L)
                val lastUsed = lastUsedMs[packageName] ?: 0L
                if (lastUsed > 0L) {
                    entry.put(
                        "lastUsedDaysAgo",
                        round(((end - lastUsed).coerceAtLeast(0L)) / DAY_MS.toDouble(), 1)
                    )
                } else {
                    entry.put("lastUsedDaysAgo", JSONObject.NULL)
                }
                result.put(entry)
            }
            result
        } catch (e: Exception) {
            notes.put("topByUsage: ما قدرناش نقراو إحصائيات استعمال التطبيقات")
            JSONArray()
        }
    }

    /**
     * Suspicious-app scoring (user apps only, this app excluded).
     * A sign is only awarded when it could actually be checked: if a
     * signal source fails (e.g. launcher query), that sign is skipped for
     * every app and explained in `notes`, instead of flagging everything.
     */
    private fun suspiciousApps(userApps: List<UserApp>, notes: JSONArray): JSONArray {
        val pm = context.packageManager
        val now = System.currentTimeMillis()

        val launcherPackages: Set<String>? = try {
            val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            val resolved =
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    pm.queryIntentActivities(
                        intent,
                        PackageManager.ResolveInfoFlags.of(0L)
                    )
                } else {
                    pm.queryIntentActivities(intent, 0)
                }
            resolved.mapNotNull { it.activityInfo?.packageName }.toSet()
        } catch (e: Exception) {
            notes.put("suspicious: ما قدرناش نتحققو من أيقونات التطبيقات، تخطينا هاد العلامة")
            null
        }

        val accessibilityPackages: Set<String>? = try {
            val enabled = Settings.Secure.getString(
                context.contentResolver,
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            )
            enabled?.split(':')
                ?.map { it.substringBefore('/').trim() }
                ?.filter { it.isNotEmpty() }
                ?.toSet()
                ?: emptySet()
        } catch (e: Exception) {
            notes.put("suspicious: ما قدرناش نتحققو من خدمات إمكانية الوصول، تخطينا هاد العلامة")
            null
        }

        val adminPackages: Set<String>? = try {
            val policyManager = context.getSystemService(Context.DEVICE_POLICY_SERVICE)
                as? DevicePolicyManager
            policyManager?.activeAdmins?.map { it.packageName }?.toSet() ?: emptySet()
        } catch (e: Exception) {
            notes.put("suspicious: ما قدرناش نتحققو من مديري الجهاز، تخطينا هاد العلامة")
            null
        }

        val appOps = try {
            context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager
        } catch (e: Exception) {
            null
        }
        if (appOps == null) {
            notes.put("suspicious: ما قدرناش نتحققو من صلاحية الطلوع فوق الشاشة، غادي نحسبو غير الطلب ديالها")
        }

        var installerReadFailures = 0
        val flagged = mutableListOf<JSONObject>()

        for (app in userApps) {
            if (app.packageName == context.packageName) continue // never flag ourselves
            try {
                var score = 0
                val signs = JSONArray()
                val requested: Set<String> =
                    app.packageInfo.requestedPermissions?.toSet() ?: emptySet()

                // Overlay ("draw over other apps"): granted is worse than
                // merely requested, and the two never stack.
                val overlayGranted = appOps != null && try {
                    appOps.checkOpNoThrow(
                        AppOpsManager.OPSTR_SYSTEM_ALERT_WINDOW,
                        app.appInfo.uid,
                        app.packageName
                    ) == AppOpsManager.MODE_ALLOWED
                } catch (e: Exception) {
                    false
                }
                if (overlayGranted) {
                    score += 30
                    signs.put("كيقدر يطلع فوق الشاشة (+30)")
                } else if (requested.contains("android.permission.SYSTEM_ALERT_WINDOW")) {
                    score += 15
                    signs.put("طالب يطلع فوق الشاشة (+15)")
                }

                if (launcherPackages != null && !launcherPackages.contains(app.packageName)) {
                    score += 25
                    signs.put("ما كيبانش في قائمة التطبيقات (+25)")
                }

                if (accessibilityPackages != null &&
                    accessibilityPackages.contains(app.packageName)
                ) {
                    score += 20
                    signs.put("مفعّلة ليه خدمة إمكانية الوصول (+20)")
                }

                if (adminPackages != null && adminPackages.contains(app.packageName)) {
                    score += 20
                    signs.put("عندو صلاحية مدير الجهاز (+20)")
                }

                // installer is null for "unknown source"; installerReadOk
                // is false only when reading threw, which is not a sign.
                val (installer, installerReadOk) = installerOf(app.packageName)
                if (installer == null) {
                    if (installerReadOk) {
                        score += 15
                        signs.put("مثبت من مصدر ما معروفش (+15)")
                    } else {
                        installerReadFailures++
                    }
                } else if (!KNOWN_STORES.contains(installer)) {
                    score += 8
                    signs.put("مثبت من خارج المتاجر المعروفة (+8)")
                }

                val firstInstall = app.packageInfo.firstInstallTime
                val installedDaysAgo: Long? = if (firstInstall > 0L) {
                    ((now - firstInstall) / DAY_MS).coerceAtLeast(0L)
                } else {
                    null
                }
                if (installedDaysAgo != null && installedDaysAgo < 30L) {
                    score += 10
                    signs.put("تثبت غير مؤخراً، أقل من 30 يوم (+10)")
                }

                if (requested.contains("android.permission.RECEIVE_BOOT_COMPLETED")) {
                    score += 10
                    signs.put("كيبدا مع تشغيل الهاتف (+10)")
                }

                // FOREGROUND_SERVICE itself, or any Android 14 typed
                // variant (FOREGROUND_SERVICE_CAMERA, ...): counted once.
                if (requested.any {
                        it == "android.permission.FOREGROUND_SERVICE" ||
                            it.startsWith("android.permission.FOREGROUND_SERVICE_")
                    }
                ) {
                    score += 5
                    signs.put("عندو خدمة كتخدم في الخلفية (+5)")
                }

                val cappedScore = minOf(score, 100)
                if (cappedScore >= MIN_SUSPICIOUS_SCORE) {
                    val entry = JSONObject()
                    entry.put("name", app.name)
                    entry.put("package", app.packageName)
                    entry.put("score", cappedScore)
                    entry.put("signs", signs)
                    entry.putOrNull("installedDaysAgo", installedDaysAgo)
                    entry.putOrNull("installer", installer)
                    flagged.add(entry)
                }
            } catch (e: Exception) {
                // One broken app must not kill the whole suspicious scan.
                continue
            }
        }

        if (installerReadFailures > 0) {
            notes.put("suspicious: ما قدرناش نقراو مصدر التثبيت ديال $installerReadFailures تطبيق")
        }

        val sorted = flagged.sortedWith(
            compareByDescending<JSONObject> { it.optInt("score") }
                .thenBy { it.optString("name") }
        ).take(SUSPICIOUS_LIMIT)
        val result = JSONArray()
        for (entry in sorted) {
            result.put(entry)
        }
        return result
    }

    /**
     * Installing package name paired with whether the read succeeded.
     * (null, true) = Android reports no installer (unknown source, a sign);
     * (null, false) = reading threw (not a sign, never award points for it).
     */
    private fun installerOf(packageName: String): Pair<String?, Boolean> {
        return try {
            val installer = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                context.packageManager
                    .getInstallSourceInfo(packageName)
                    .installingPackageName
            } else {
                context.packageManager.getInstallerPackageName(packageName)
            }
            installer?.takeIf { it.isNotBlank() } to true
        } catch (e: Exception) {
            null to false
        }
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    private fun round(value: Double, decimals: Int): Double {
        val factor = Math.pow(10.0, decimals.toDouble())
        return Math.round(value * factor) / factor
    }

    /** Put [value], or JSON null when it could not be read. Never invents. */
    private fun JSONObject.putOrNull(key: String, value: Any?) {
        put(key, value ?: JSONObject.NULL)
    }
}
