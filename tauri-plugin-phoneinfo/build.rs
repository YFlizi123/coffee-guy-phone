const COMMANDS: &[&str] = &[
    "scan_phone",
    "open_usage_access_settings",
    "open_app_settings",
    "overlay_status",
    "open_overlay_settings",
    "start_bubble",
    "stop_bubble",
    "start_listening",
    "speak_text",
    "stop_speaking",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .build();
}
