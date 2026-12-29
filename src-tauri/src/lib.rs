use serde::Serialize;
use std::fs;

/// Real device facts readable without extra plugins/permissions on Android
/// (and Linux). Anything unreadable is returned as None — never invented.
#[derive(Serialize)]
struct DeviceInfo {
    ram_total_mb: Option<u64>,
    ram_available_mb: Option<u64>,
    battery_pct: Option<u64>,
    battery_status: Option<String>,
    uptime_hours: Option<f64>,
}

fn meminfo_kb(key: &str) -> Option<u64> {
    let text = fs::read_to_string("/proc/meminfo").ok()?;
    for line in text.lines() {
        if let Some(rest) = line.strip_prefix(key) {
            return rest.trim().trim_end_matches(" kB").trim().parse().ok();
        }
    }
    None
}

#[tauri::command]
fn device_info() -> DeviceInfo {
    let battery_pct = fs::read_to_string("/sys/class/power_supply/battery/capacity")
        .ok()
        .and_then(|s| s.trim().parse().ok());
    let battery_status = fs::read_to_string("/sys/class/power_supply/battery/status")
        .ok()
        .map(|s| s.trim().to_string());
    let uptime_hours = fs::read_to_string("/proc/uptime")
        .ok()
        .and_then(|s| s.split_whitespace().next()?.parse::<f64>().ok())
        .map(|secs| (secs / 360.0).round() / 10.0);
    DeviceInfo {
        ram_total_mb: meminfo_kb("MemTotal:").map(|kb| kb / 1024),
        ram_available_mb: meminfo_kb("MemAvailable:").map(|kb| kb / 1024),
        battery_pct,
        battery_status,
        uptime_hours,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_phoneinfo::init())
        .invoke_handler(tauri::generate_handler![device_info])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
