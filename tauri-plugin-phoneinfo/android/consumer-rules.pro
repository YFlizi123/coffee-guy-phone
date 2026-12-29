# Keep the plugin entry point and its @Command methods: Tauri resolves
# them by name/reflection from the host app.
-keep class com.yflizi.phoneinfo.PhoneInfoPlugin { *; }
-keep class com.yflizi.phoneinfo.** { *; }
