plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// 独立最小验证模块：不依赖 TAPIN 主工程、不接入主学习流程。
// 仅用于在真实 Android 16 设备上验证 Live Updates 的资格、展示、交互与限制。
android {
    namespace = "com.tapin.liveprototype"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.tapin.liveprototype"
        minSdk = 26
        // Live Updates 为 Android 16 (API 36) 能力，原型直接以 36 为目标平台验证系统行为。
        targetSdk = 36
        versionCode = 1
        versionName = "0.1"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    // 1.17.0 起提供 setRequestPromotedOngoing / setShortCriticalText。
    implementation("androidx.core:core-ktx:1.17.0")
}
