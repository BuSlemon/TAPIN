# TAPIN Android 发布包混淆与裁剪规则（阶段 8）
# 原则：只保留运行时确实依赖反射/JS 桥接的入口，其余交给 R8 正常压缩。

# Room 实体与仓库：实体列名、DTO 字段由生成的 Dao 与 JSON 序列化按名称访问。
-keep class com.tapin.app.data.** { *; }

# Capacitor 壳：插件通过 @CapacitorPlugin 注解与反射注册，Web 侧按插件名调用。
-keepattributes *Annotation*
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod public *;
}
