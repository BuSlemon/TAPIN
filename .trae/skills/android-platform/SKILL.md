---
name: android-platform
description: TAPIN Android 与 Capacitor 平台规范。用于修改 Kotlin 原生层、通知栏快学、提醒闹钟、Room 数据、权限、语音插件、APK 构建与 Web-Android 桥接时。
---

# Android 平台开发（android-platform）

## 1. 技能职责
- 维护 Web 与 Android 的能力边界，确保平台不支持时有明确降级。
- 指导通知、闹钟、后台恢复、Room、插件与 APK 构建的正确改法。
- 防止 Web 代码直接依赖 Android 专属 API。

## 2. 适用场景
- 修改通知栏快速学习、提醒调度、通知点击跳转。
- 修改 Room 实体/DAO/迁移、Android 侧事件与 Outbox。
- 修改 Capacitor 插件、权限、MainActivity 路由注入。
- 构建 APK、cap sync、Gradle 测试。

## 3. 自动触发条件
- 请求包含：Android、Capacitor、Kotlin、APK、通知、闹钟、Room、插件、权限、后台、真机。
- 修改 `apps/android/**` 或 `infrastructure/native/**` 时提示加载。

## 4. 需要读取的项目资料
1. `apps/android/app/src/main/AndroidManifest.xml`（权限/组件）。
2. `apps/android/app/src/main/java/com/tapin/app/notify/`（Notifier、NotificationQueue、NotificationScheduler、ReminderScheduler、ReminderReceiver、BootReceiver、MicroLearningWorker）。
3. `data/`（Room：WordFlowDatabase、Daos、Entities、Migration）。
4. `MainActivity.kt`（launch route / WebView）。
5. `packages/contracts`（DataContract / DomainContract）与 `packages/core`。
6. `docs/pages/NOTIFICATION_SPEC.md`、`docs/release/RELEASE_RUNBOOK.md`。

## 5. 标准工作流程
1. 确认需求是否属于原生能力；Web 侧只通过桥调用。
2. 对照 Manifest 检查权限与组件声明（POST_NOTIFICATIONS、SCHEDULE_EXACT_ALARM、BOOT_COMPLETED 等）。
3. 修改通知/闹钟时同时检查：调度、取消、重启恢复、点击深链、权限拒绝降级。
4. 修改数据时检查 Room schema 版本与迁移，保留旧数据。
5. 涉及规则时对照 `packages/core` 与契约测试，保持双端一致。
6. 根目录执行 `npm run android:sync`，再构建与单测。
7. 标注真机验证状态；未实测不得宣称已通过。

## 6. 具体操作方法
```powershell
# 根目录：构建 Web 并同步到 Android
npm run android:sync
# 构建 APK + JVM 单测（JDK 21，SDK: C:\Android\Sdk）
cd apps/android
.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug
```
- 通知渠道/文案/快捷答题遵循 `NOTIFICATION_SPEC.md`。
- 精确闹钟不可用时必须降级为可用提醒，不得静默失败。
- 通知点击必须落到正确路由（如学习/复习），并兼容冷启动。
- WebView 安全区、状态栏与手势条使用统一 Token/变量。
- `assets/public` 为生成物，禁止手改；改 Web 后重新 sync。
- 插件方法必须返回明确错误码，Web 侧提供降级。

## 7. 禁止行为
- 禁止在 Web 代码中直接调用 Android 专属类。
- 禁止无迁移直接改 Room schema 或删除旧表。
- 禁止用 Web 模拟通知栏替代原生通知。
- 禁止绕过权限申请或假设权限已授予。
- 禁止未执行 Gradle 构建/单测就宣称 Android 改动完成。
- 禁止手改 `app/src/main/assets/public`、`capacitor.config` 生成文件。

## 8. 与其他 Skill 的协作
- 影响面：`change-impact-analysis`；Web 侧：`react-feature-development`。
- 视觉/安全区：`frontend-design-system`；验证：`quality-verification`。
- 通知相关缺陷：`debugging-regression`。

## 9. 检查清单
- [ ] 权限与 Manifest 组件完整
- [ ] 调度/取消/重启恢复/点击跳转均覆盖
- [ ] Room 迁移保留旧数据
- [ ] 双端规则与契约一致
- [ ] `android:sync` + Gradle 单测 + APK 构建通过
- [ ] 真机项已实测或明确标注未验证

## 10. 完成验收标准
- APK 可安装启动，通知/提醒核心路径可用（或如实标注未实测）。
- Gradle 单测与构建成功，无新增警告级错误。
- Web 与 Android 行为差异有文档说明与降级方案。

## 11. 参考资料
- `docs/pages/NOTIFICATION_SPEC.md`
- `docs/release/RELEASE_RUNBOOK.md`
- `project-knowledge/development/compatibility.md`
