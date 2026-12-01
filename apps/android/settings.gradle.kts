pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    // Capacitor 8 的模块自带 repositories 声明，PREFER_SETTINGS 以根配置为准并忽略模块内声明。
    repositoriesMode.set(RepositoriesMode.PREFER_SETTINGS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "TAPIN"
include(":app")
// 独立最小验证模块：仅用于真机验证 Android 16 Live Updates，不参与 TAPIN 主流程。
include(":live-update-prototype")

// Capacitor 壳与官方插件：模块清单由 cap sync 生成，统一从这里引入，
// 新增插件无需再手工维护 include，避免与生成的 capacitor.settings.gradle 脱节。
apply(from = "capacitor.settings.gradle")
