plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.yflizi.phoneinfo"
    // Must not exceed the host app's generated Android project compileSdk.
    // Tauri v2's generated project currently uses 35; lower this to match
    // the host if its build complains (see README "Untested").
    compileSdk = 36

    defaultConfig {
        // Matches bundle.android.minSdkVersion in the host tauri.conf.json.
        // StorageStatsManager / UsageStatsManager paths used here need
        // API 26+ / 21+ respectively; everything newer is version-guarded.
        minSdk = 24
        consumerProguardFiles("consumer-rules.pro")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    // Provided by the host app's generated Android project (Tauri v2).
    // Brings app.tauri.plugin.Plugin / Invoke / JSObject and the
    // @TauriPlugin / @Command / @InvokeArg annotations.
    implementation(project(":tauri-android"))
}
