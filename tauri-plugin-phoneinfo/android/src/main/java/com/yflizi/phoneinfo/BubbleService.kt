package com.yflizi.phoneinfo

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.util.Base64
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.ImageView
import android.widget.TextView
import kotlin.math.abs

/**
 * System-wide floating Coffee Guy bubble (like Messenger chat heads).
 *
 * Android rules followed:
 * - Needs the user-granted "Display over other apps" special access
 *   (SYSTEM_ALERT_WINDOW, checked with Settings.canDrawOverlays).
 *   Declaring the permission is NOT enough; the user grants it manually
 *   in Settings, and can revoke it any time.
 * - Runs as a FOREGROUND service (Android 8+ background limits): a
 *   low-priority ongoing notification is always visible while the
 *   bubble is on screen, with a stop action. On Android 14+ the
 *   service declares type `specialUse` (manifest + startForeground
 *   type) with the required subtype property, because no standard
 *   FGS type covers a user-requested floating assistant bubble.
 * - The bubble is draggable; dragging it to the ✕ target at the
 *   bottom (or long-pressing it) stops the service. Tapping it opens
 *   the app. It never reads screen content and never intercepts
 *   touches outside its own small circle.
 */
class BubbleService : Service() {

    private lateinit var windowManager: WindowManager
    private var bubbleView: ImageView? = null
    private var dismissView: TextView? = null
    private var params: WindowManager.LayoutParams? = null

    companion object {
        @Volatile
        var isRunning: Boolean = false
            private set

        const val ACTION_STOP = "com.yflizi.phoneinfo.STOP_BUBBLE"
        private const val CHANNEL_ID = "coffee_guy_bubble"
        private const val NOTIFICATION_ID = 4201

        // Coffee Guy happy face (160px JPEG, base64) — same character
        // sheet the user supplied; embedded so no binary asset or
        // resource plumbing is needed in the plugin.
        private const val BUBBLE_IMAGE_B64 =
        "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAkGBwgHBgkIBwgKCgkLDRYPDQwMDRsUFRAWIB0iIiAdHx8kKDQsJCYxJx8fLT0tMTU3" +
        "Ojo6Iys/RD84QzQ5Ojf/2wBDAQoKCg0MDRoPDxo3JR8lNzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3" +
        "Nzc3Nzc3Nzf/wAARCACgAIQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUF" +
        "BAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVW" +
        "V1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi" +
        "4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAEC" +
        "AxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVm" +
        "Z2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq" +
        "8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD2+iiigAryj4g+G5tOvDqdjCzWjtvk28+Wx6/QGvV6R1V1KsAykYIIyDWVWkqkbM2oVpUZ" +
        "cyPHLK8mvtPVbW4a3u4SHidWxyP6V1L6hokemy69qXmW80fM8KvgSuBnp71meOtO0DRXFxbzvaXL7j5URDKMDP3e2TxXkfiLxRd6" +
        "naG3eXFqXDGPA+YjnOQPpXFRoTpz5Zao9DEYmnVp80dJGh4o8WS+J7l7nVr2by0INvYQDEadfvE8HtzgmuYlvn83zLYCBgwIKLsY" +
        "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" +
        "/9k=" 
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (!Settings.canDrawOverlays(this)) {
            // Permission revoked (or never granted): do not crash, just stop.
            stopSelf()
            return START_NOT_STICKY
        }
        startForegroundWithNotification()
        if (bubbleView == null) showBubble()
        isRunning = true
        return START_STICKY
    }

    override fun onDestroy() {
        removeView(bubbleView); bubbleView = null
        removeView(dismissView); dismissView = null
        isRunning = false
        super.onDestroy()
    }

    private fun removeView(view: View?) {
        if (view == null) return
        try { windowManager.removeView(view) } catch (_: Exception) { }
    }

    // ------------------------------------------------------------------
    // Foreground notification (required by Android while running)
    // ------------------------------------------------------------------

    private fun startForegroundWithNotification() {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID, "فقاعة صاحب القهوة", NotificationManager.IMPORTANCE_LOW
            ).apply { description = "كيبان ملي فقاعة صاحب القهوة خدامة فوق التطبيقات" }
            manager.createNotificationChannel(channel)
        }
        val openIntent = packageManager.getLaunchIntentForPackage(packageName)
            ?.apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP) }
        val openPending = PendingIntent.getActivity(
            this, 0, openIntent ?: Intent(),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val stopPending = PendingIntent.getService(
            this, 1,
            Intent(this, BubbleService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION") Notification.Builder(this)
        }
        val notification = builder
            .setContentTitle("☕ صاحب القهوة معاك")
            .setContentText("الفقاعة خدامة فوق التطبيقات — اضغط باش تفتح التطبيق")
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentIntent(openPending)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "وقف الفقاعة", stopPending)
            .setOngoing(true)
            .build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    // ------------------------------------------------------------------
    // Bubble window
    // ------------------------------------------------------------------

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun overlayType(): Int =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        else
            @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE

    private fun showBubble() {
        val size = dp(60)
        val image = ImageView(this).apply {
            val bytes = Base64.decode(BUBBLE_IMAGE_B64, Base64.DEFAULT)
            setImageBitmap(BitmapFactory.decodeByteArray(bytes, 0, bytes.size))
            scaleType = ImageView.ScaleType.CENTER_CROP
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setStroke(dp(3), Color.rgb(245, 158, 11)) // amber ring
                setColor(Color.WHITE)
            }
            clipToOutline = true
            contentDescription = "فقاعة صاحب القهوة"
        }
        val layoutParams = WindowManager.LayoutParams(
            size, size, overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = dp(16); y = dp(180)
        }
        params = layoutParams
        bubbleView = image
        attachTouch(image, layoutParams)
        try {
            windowManager.addView(image, layoutParams)
        } catch (_: Exception) {
            stopSelf()
        }
    }

    private fun attachTouch(view: ImageView, layoutParams: WindowManager.LayoutParams) {
        var startX = 0; var startY = 0
        var touchX = 0f; var touchY = 0f
        var downAt = 0L
        view.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    startX = layoutParams.x; startY = layoutParams.y
                    touchX = event.rawX; touchY = event.rawY
                    downAt = System.currentTimeMillis()
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    layoutParams.x = startX + (event.rawX - touchX).toInt()
                    layoutParams.y = startY + (event.rawY - touchY).toInt()
                    try { windowManager.updateViewLayout(view, layoutParams) } catch (_: Exception) { }
                    if (abs(event.rawX - touchX) > dp(12) || abs(event.rawY - touchY) > dp(12)) {
                        showDismissTarget()
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    val moved = abs(event.rawX - touchX) > dp(12) || abs(event.rawY - touchY) > dp(12)
                    val held = System.currentTimeMillis() - downAt
                    hideDismissTarget()
                    when {
                        moved && isOverDismiss(event.rawX, event.rawY) -> stopSelf()
                        !moved && held >= 600 -> stopSelf() // long-press dismisses
                        !moved -> openApp()
                    }
                    true
                }
                else -> false
            }
        }
    }

    private fun openApp() {
        try {
            packageManager.getLaunchIntentForPackage(packageName)
                ?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                ?.let { startActivity(it) }
        } catch (_: Exception) { }
    }

    // ✕ target shown at bottom-center while dragging.
    private fun showDismissTarget() {
        if (dismissView != null) return
        val target = TextView(this).apply {
            text = "✕"
            textSize = 28f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.argb(200, 220, 38, 38))
            }
        }
        val size = dp(72)
        val targetParams = WindowManager.LayoutParams(
            size, size, overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            y = dp(48)
        }
        dismissView = target
        try { windowManager.addView(target, targetParams) } catch (_: Exception) { dismissView = null }
    }

    private fun hideDismissTarget() {
        removeView(dismissView); dismissView = null
    }

    private fun isOverDismiss(rawX: Float, rawY: Float): Boolean {
        val metrics = resources.displayMetrics
        val centerX = metrics.widthPixels / 2f
        val centerY = metrics.heightPixels - dp(48) - dp(36)
        return abs(rawX - centerX) < dp(64) && abs(rawY - centerY) < dp(64)
    }
}
