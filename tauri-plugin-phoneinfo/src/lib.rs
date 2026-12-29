//! tauri-plugin-phoneinfo — real Android phone inspection.
//!
//! On Android the commands delegate to the Kotlin side
//! (`com.yflizi.phoneinfo.PhoneInfoPlugin`) through
//! [`tauri::plugin::PluginHandle::run_mobile_plugin`].
//! On every other platform (desktop, iOS) they resolve successfully with
//! `{ "available": false, ... }` so the UI can show a plain
//! "not available here" state instead of handling an error.
//! No value is ever invented: unreadable facts come back as `null`
//! and the reason is listed in `notes`.

use serde::{Deserialize, Serialize};
use tauri::{
    plugin::{Builder, TauriPlugin},
    AppHandle, Runtime,
};

#[cfg(target_os = "android")]
use tauri::Manager;

#[cfg(target_os = "android")]
use tauri::plugin::PluginHandle;

/// One entry of `topBySize` (largest user apps, app+data+cache).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSize {
    pub name: String,
    #[serde(rename = "package")]
    pub package_name: String,
    /// Megabytes (bytes / 1024 / 1024), one decimal.
    pub size_mb: f64,
}

/// One entry of `topByUsage` (foreground time over the last 7 days).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppUsage {
    pub name: String,
    #[serde(rename = "package")]
    pub package_name: String,
    pub foreground_minutes: i64,
    /// `None` when Android reports no last-used time for the app.
    pub last_used_days_ago: Option<f64>,
}

/// One entry of `suspicious`: a user app scoring >= 20 (cap 100).
/// `signs` are human-readable Moroccan Darija strings, each with its points.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SuspiciousApp {
    pub name: String,
    #[serde(rename = "package")]
    pub package_name: String,
    pub score: i64,
    pub signs: Vec<String>,
    /// Whole days since first install; `None` when Android reports none.
    pub installed_days_ago: Option<i64>,
    /// Installing package (e.g. `com.android.vending`); `None` = unknown.
    pub installer: Option<String>,
}

/// Full result of `scan_phone`. Every scalar is `Option`: `None` means
/// "could not be read on this device", never a guessed number.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ScanResponse {
    /// `false` on desktop/iOS, `true` when the Android scan actually ran.
    pub available: bool,
    pub model: Option<String>,
    pub manufacturer: Option<String>,
    pub android_version: Option<String>,
    pub sdk_int: Option<i64>,
    pub battery_pct: Option<i64>,
    /// Darija label, e.g. "مزيانة" (good), "سخونة بزاف" (overheating).
    pub battery_health: Option<String>,
    pub battery_temp_c: Option<f64>,
    /// Darija label, e.g. "كتشارجا" (charging), "عامرة" (full).
    pub battery_status: Option<String>,
    pub ram_total_mb: Option<i64>,
    pub ram_avail_mb: Option<i64>,
    /// GiB (bytes / 1024^3), two decimals.
    pub storage_total_gb: Option<f64>,
    pub storage_free_gb: Option<f64>,
    pub uptime_hours: Option<f64>,
    /// Number of user-installed (non-system) apps, including this app.
    pub apps_count: Option<i64>,
    /// Whether the user granted Usage Access (PACKAGE_USAGE_STATS).
    pub usage_access_granted: bool,
    /// Up to 10 largest user apps; empty without Usage Access.
    pub top_by_size: Vec<AppSize>,
    /// Up to 10 most-used user apps (7 days); empty without Usage Access.
    pub top_by_usage: Vec<AppUsage>,
    /// User apps scoring >= 20, sorted by score desc, max 50.
    /// This app itself is excluded.
    pub suspicious: Vec<SuspiciousApp>,
    /// Darija notes for every section that was unavailable or failed,
    /// prefixed with the section name, e.g. "topByUsage: ...".
    pub notes: Vec<String>,
}

impl Default for ScanResponse {
    fn default() -> Self {
        Self {
            available: false,
            model: None,
            manufacturer: None,
            android_version: None,
            sdk_int: None,
            battery_pct: None,
            battery_health: None,
            battery_temp_c: None,
            battery_status: None,
            ram_total_mb: None,
            ram_avail_mb: None,
            storage_total_gb: None,
            storage_free_gb: None,
            uptime_hours: None,
            apps_count: None,
            usage_access_granted: false,
            top_by_size: Vec::new(),
            top_by_usage: Vec::new(),
            suspicious: Vec::new(),
            notes: Vec::new(),
        }
    }
}

impl ScanResponse {
    fn unavailable() -> Self {
        Self {
            notes: vec![
                "scanPhone: الفحص الحقيقي خدام غير في أندرويد، ما متوفرش في هاد الجهاز".to_string(),
            ],
            ..Self::default()
        }
    }
}

/// Result of the two "open settings" commands.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SettingsResponse {
    /// `false` on desktop/iOS.
    pub available: bool,
    /// Whether a settings screen was actually opened.
    pub opened: bool,
    /// Darija explanation when `opened` is `false`.
    pub note: Option<String>,
}

impl SettingsResponse {
    fn unavailable() -> Self {
        Self {
            available: false,
            opened: false,
            note: Some("هاد الإعدادات كاينة غير في أندرويد، ما متوفراش في هاد الجهاز".to_string()),
        }
    }
}

/// Result of the floating-bubble commands.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OverlayResponse {
    /// `false` on desktop/iOS.
    pub available: bool,
    /// Whether the user granted "Display over other apps".
    pub granted: bool,
    /// Whether the bubble foreground service is currently running.
    pub running: bool,
    /// Darija explanation / next step, when relevant.
    pub note: Option<String>,
}

impl OverlayResponse {
    fn unavailable() -> Self {
        Self {
            available: false,
            granted: false,
            running: false,
            note: Some("الفقاعة فوق التطبيقات كاينة غير في أندرويد".to_string()),
        }
    }
}

/// Result of the voice commands (listen / speak / stop).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct VoiceResponse {
    /// `false` on desktop/iOS.
    pub available: bool,
    /// Whether RECORD_AUDIO is granted (listen only).
    pub granted: bool,
    /// Recognized speech (listen) or spoken text (speak).
    pub text: Option<String>,
    /// Darija explanation when something could not happen.
    pub note: Option<String>,
}

impl VoiceResponse {
    fn unavailable() -> Self {
        Self {
            available: false,
            granted: false,
            text: None,
            note: Some("الهضرة بالصوت كاينة غير في أندرويد".to_string()),
        }
    }
}

#[cfg(target_os = "android")]
struct PhoneInfoHandle<R: Runtime>(PluginHandle<R>);

/// Run the full phone scan. On Android this calls the Kotlin
/// `scanPhone` command; elsewhere it returns `{ available: false }`.
#[tauri::command]
async fn scan_phone<R: Runtime>(app: AppHandle<R>) -> Result<ScanResponse, String> {
    #[cfg(target_os = "android")]
    let result = {
        let handle = app.state::<PhoneInfoHandle<R>>();
        handle
            .0
            .run_mobile_plugin::<_, ScanResponse>("scanPhone", serde_json::json!({}))
            .map_err(|e| e.to_string())
    };
    #[cfg(not(target_os = "android"))]
    let result = {
        let _ = &app;
        Ok(ScanResponse::unavailable())
    };
    result
}

/// Open Android Settings > Usage Access so the user can grant
/// PACKAGE_USAGE_STATS to this app. No-op result off Android.
#[tauri::command]
async fn open_usage_access_settings<R: Runtime>(
    app: AppHandle<R>,
) -> Result<SettingsResponse, String> {
    #[cfg(target_os = "android")]
    let result = {
        let handle = app.state::<PhoneInfoHandle<R>>();
        handle
            .0
            .run_mobile_plugin::<_, SettingsResponse>(
                "openUsageAccessSettings",
                serde_json::json!({}),
            )
            .map_err(|e| e.to_string())
    };
    #[cfg(not(target_os = "android"))]
    let result = {
        let _ = &app;
        Ok(SettingsResponse::unavailable())
    };
    result
}

/// Open the system App Info screen for `package_name`
/// (JS: `{ packageName: "com.example.app" }`), where the user can
/// force-stop / uninstall a suspicious app. No-op result off Android.
#[tauri::command]
async fn open_app_settings<R: Runtime>(
    app: AppHandle<R>,
    package_name: String,
) -> Result<SettingsResponse, String> {
    #[cfg(target_os = "android")]
    let result = {
        let handle = app.state::<PhoneInfoHandle<R>>();
        handle
            .0
            .run_mobile_plugin::<_, SettingsResponse>(
                "openAppSettings",
                serde_json::json!({ "packageName": package_name }),
            )
            .map_err(|e| e.to_string())
    };
    #[cfg(not(target_os = "android"))]
    let result = {
        let _ = (&app, &package_name);
        Ok(SettingsResponse::unavailable())
    };
    result
}

/// Shared body of the four bubble commands (Kotlin names in camelCase).
async fn overlay_command<R: Runtime>(
    app: AppHandle<R>,
    kotlin_name: &'static str,
) -> Result<OverlayResponse, String> {
    #[cfg(target_os = "android")]
    let result = {
        let handle = app.state::<PhoneInfoHandle<R>>();
        handle
            .0
            .run_mobile_plugin::<_, OverlayResponse>(kotlin_name, serde_json::json!({}))
            .map_err(|e| e.to_string())
    };
    #[cfg(not(target_os = "android"))]
    let result = {
        let _ = (&app, kotlin_name);
        Ok(OverlayResponse::unavailable())
    };
    result
}

/// Bubble state: permission granted? service running?
#[tauri::command]
async fn overlay_status<R: Runtime>(app: AppHandle<R>) -> Result<OverlayResponse, String> {
    overlay_command(app, "overlayStatus").await
}

/// Open Settings > Display over other apps for this app.
#[tauri::command]
async fn open_overlay_settings<R: Runtime>(app: AppHandle<R>) -> Result<OverlayResponse, String> {
    overlay_command(app, "openOverlaySettings").await
}

/// Start the floating bubble foreground service (needs the overlay
/// permission; without it the result explains instead of starting).
#[tauri::command]
async fn start_bubble<R: Runtime>(app: AppHandle<R>) -> Result<OverlayResponse, String> {
    overlay_command(app, "startBubble").await
}

/// Stop the floating bubble service.
#[tauri::command]
async fn stop_bubble<R: Runtime>(app: AppHandle<R>) -> Result<OverlayResponse, String> {
    overlay_command(app, "stopBubble").await
}

async fn voice_command<R: Runtime>(
    app: AppHandle<R>,
    kotlin_name: &'static str,
    args: serde_json::Value,
) -> Result<VoiceResponse, String> {
    #[cfg(target_os = "android")]
    let result = {
        let handle = app.state::<PhoneInfoHandle<R>>();
        handle
            .0
            .run_mobile_plugin::<_, VoiceResponse>(kotlin_name, args)
            .map_err(|e| e.to_string())
    };
    #[cfg(not(target_os = "android"))]
    let result = {
        let _ = (&app, kotlin_name, args);
        Ok(VoiceResponse::unavailable())
    };
    result
}

/// Listen once with Android SpeechRecognizer (ar-MA/ar).
/// First call may only request RECORD_AUDIO and ask to tap again.
#[tauri::command]
async fn start_listening<R: Runtime>(app: AppHandle<R>) -> Result<VoiceResponse, String> {
    voice_command(app, "startListening", serde_json::json!({})).await
}

/// Speak `text` with Android TextToSpeech (Arabic voice if present).
#[tauri::command]
async fn speak_text<R: Runtime>(app: AppHandle<R>, text: String) -> Result<VoiceResponse, String> {
    voice_command(app, "speakText", serde_json::json!({ "text": text })).await
}

/// Stop TTS (and cancel any listening in progress).
#[tauri::command]
async fn stop_speaking<R: Runtime>(app: AppHandle<R>) -> Result<VoiceResponse, String> {
    voice_command(app, "stopSpeaking", serde_json::json!({})).await
}

/// Register the plugin with the host app:
///
/// ```ignore
/// tauri::Builder::default()
///     .plugin(tauri_plugin_phoneinfo::init())
/// ```
///
/// and add `"phoneinfo:default"` to the app capability permissions.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("phoneinfo")
        .invoke_handler(tauri::generate_handler![
            scan_phone,
            open_usage_access_settings,
            open_app_settings,
            overlay_status,
            open_overlay_settings,
            start_bubble,
            stop_bubble,
            start_listening,
            speak_text,
            stop_speaking
        ])
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                let handle =
                    api.register_android_plugin("com.yflizi.phoneinfo", "PhoneInfoPlugin")?;
                app.manage(PhoneInfoHandle(handle));
            }
            #[cfg(not(target_os = "android"))]
            {
                let _ = (app, api);
            }
            Ok(())
        })
        .build()
}
