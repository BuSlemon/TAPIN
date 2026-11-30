# 阶段 4 报告：Android Capacitor 8 壳 + 原生通知队列

日期：2026-11-22  
依据：`docs/cross-platform/PHASE4_ANDROID_SHELL_PLAN.md`（已批准方案）  
范围：APK 启动进入 Web 全功能页；原生通知队列与作答回传；未改评分 / SRS / 题型 / 结算规则。

---

## 1. 结论

自动化门禁全部通过；**真机行为尚待用户按第 6 节清单确认**，未验证项不按通过计。

| 验收项 | 结果 |
|---|---|
| Web typecheck | 0 错误 |
| Web + Core 单测 | 320 用例全绿（Web 203 + Core 117，既有 314 + 新增 6） |
| Web 构建 | 成功（主包 635.19 kB / gzip 209.06 kB） |
| Web E2E | 17/17 |
| Android 单测 | 24/24（既有 20 + 通知队列 4） |
| Debug APK | 成功，18.23 MB，包名 `com.tapin.app`，versionCode 2 / 0.2.0 |
| 真机验收 | **待用户确认**（见第 6 节） |

---

## 2. 交付清单

### 2.1 工具链

| 项 | 变更 |
|---|---|
| Android SDK | 新增 `platforms;android-36`、`build-tools;36.0.0`（原有仅 34） |
| AGP | 8.5.2 → 8.13.0（Capacitor 8 要求） |
| Gradle | 8.10.2 → 8.13；`distributionUrl` 改为腾讯镜像（官方源多次在 10% 停滞） |
| compileSdk | 34 → 36；`targetSdk` 保持 34（规避 Android 15 强制 edge-to-edge 的视觉回归） |
| Java / Kotlin 目标 | 运行 JDK 21；模块 `sourceCompatibility`/`jvmTarget` 保持 17，未出现字节码冲突 |

### 2.2 Capacitor 接线（手工接入既有 apps/android）

| 文件 | 变更 |
|---|---|
| `apps/web/capacitor.config.ts`（新建） | `appId com.tapin.app`、`webDir dist`、`android.path ../android`、`androidScheme https` |
| `apps/web/package.json` | 依赖 `@capacitor/core` `@capacitor/android` `@capacitor/app` 8.x，devDeps `@capacitor/cli`；新增 `native:sync` |
| 根 `package.json` | 新增 `android:sync`、`android:apk` |
| `apps/android/settings.gradle.kts` | 手工 include `:capacitor-android` 与 `:capacitor-app`；`repositoriesMode` 改 `PREFER_SETTINGS`（Capacitor 模块自带仓库声明） |
| `apps/android/app/build.gradle.kts` | 依赖两个 Capacitor 模块与 appcompat 1.7.1；存在 `capacitor.build.gradle` 时应用；versionCode/Name 升级 |
| `MainActivity.kt` | 改为 `BridgeActivity`，注册 `TapinNotificationsPlugin`，保留通知权限请求，移除 Compose 入口 |
| `themes.xml` | parent 改 `Theme.AppCompat.DayNight.NoActionBar`（BridgeActivity 必须 AppCompat 主题），保留深色背景 |
| `AndroidManifest.xml` | 增加 `INTERNET`、`configChanges`、`adjustResize` |
| `.gitignore` | 忽略 `assets/public`、Capacitor 生成配置与两个生成 gradle、Cordova 兼容模块 |

`npx cap sync android` 实测：复制 19.94 MB legacy 资源成功，识别 `@capacitor/app@8.1.2`。

### 2.3 Room v3：通知任务与回复

| 文件 | 变更 |
|---|---|
| `Entities.kt` | 新增 `NotificationTaskEntity`（status/scheduledAt/wordId 索引）与 `NotificationReplyEntity`（taskId 主键，consumedAt/answeredAt 索引） |
| `Daos.kt` | 新增 `NotificationTaskDao`（幂等插入、到期选择、标记展示/作答、过期清理、队列词 id）与 `NotificationReplyDao`（幂等插入、待消费、确认、清理） |
| `WordFlowDatabase.kt` | version 3、`MIGRATION_2_3`（只建表与索引）、注册两条迁移、导出 `schemas/.../3.json` |
| `packages/contracts/data-contract.v1.json` | 只增两个实体映射与 1 条差异说明，版本仍为 1 |

**数据归属**：原生只写任务与回复，不写 events / progress / 统计；Web 合并时以 `notification:${taskId}` 幂等写入。

### 2.4 原生通知与调度

- `NotificationQueue.kt`（新建）：入队幂等、按最早未展示任务排闹钟、展示、作答、待消费回复、确认消费；超过 24 小时未展示的任务过期；连续处理至少间隔 30 秒，避免积压轰炸。
- `NotificationScheduler`：新增 `cancelAlarm` 与 `savePolicy`；仍用精确闹钟 + WorkManager 兜底。
- `Notifier`：入参改为任务模型，选项来自 `optionsJson`，PendingIntent 携带 `taskId / optionId / shownAt`；保留结果提示、稍后提醒、暂停今日。
- `MicroLearningReceiver`：展示 → 作答写回复 → 链路安排下一条；不再调用 `WordRepository.answerNotif`。
- `MicroLearningWorker` / `BootReceiver` / `WordFlowApplication`：统一走队列；启动只恢复渠道、兜底任务与闹钟，不再写种子词或由原生出题。

### 2.5 Capacitor 插件 `TapinNotifications`

`syncQueue / status / getReplies / ackReplies / showNextNow / pauseToday / resumeToday / requestPermission` 全部实现；状态包含权限、精确闹钟可用性、剩余队列、队列词 id、今日暂停。

### 2.6 Web 桥接

| 文件 | 变更 |
|---|---|
| `infrastructure/native/shell.ts`（新建） | `isNative()`、安装 `html.cap-native`、返回键路由返回/退到后台、`appStateChange` 恢复回调 |
| `infrastructure/native/notifications.ts`（新建） | 队列下发、回复合并、确认；非原生环境全部空操作 |
| `infrastructure/native/platform.ts`（新建） | 原生平台能力：权限、后台可用、手动测试推送、健康状态 |
| `infrastructure/local/index.ts` | 原生时选择原生 PlatformService |
| `infrastructure/local/notification.ts` | 新增 `buildNativeQueue` / `nativePolicy` / `applyNativeReply`；原生壳内定时 tick 与 schedule 推送返回 `native-managed`，避免双重提醒；设置变更、暂停、恢复同步到原生 |
| `main.tsx` | 原生壳内不注册 Service Worker |
| `base.css` | 新增 `html.cap-native` 安全区，Web 视觉不变 |
| `bootstrap.ts` | 启动即合并回复并补充队列，前台恢复重复该流程 |

### 2.7 测试

- Web：新增 3 例回复合并/错误分支/原生停止调度 + 3 例桥接空操作。
- Android：新增 `NotificationQueueTest` 4 例（入队幂等与到期选择、作答只写回复、确认消费、过期清理）；`DataContractTest` 改读 v3 schema；`MigrationTest` 覆盖 v1 → v3 链式迁移。

---

## 3. 实施中发现的问题与修复

| 问题 | 根因 | 修复 |
|---|---|---|
| `sdkmanager` 下载 0 字节、长时间停滞 | 首个进程下载挂起，临时文件未增长 | 终止进程后单独安装 `platforms;android-36` 与 `build-tools;36.0.0`，均成功 |
| Gradle 8.13 从官方源下载停在 10% | services.gradle.org 在当前网络下极慢 | 镜像下载完整包，手工放入 wrapper dists；`distributionUrl` 改腾讯镜像 |
| `FAIL_ON_PROJECT_REPOS` 与 Capacitor 模块冲突 | Capacitor 库自带 `repositories {}` | `settings.gradle.kts` 改 `PREFER_SETTINGS` |
| BridgeActivity 主题要求 | 原主题为 `Theme.Material.NoActionBar`，非 AppCompat | 改 `Theme.AppCompat.DayNight.NoActionBar` 并显式引入 appcompat |
| Service Worker 在壳内造成资源滞留 | 原逻辑无条件注册 | 原生壳内跳过注册 |
| Web 定时与系统通知双重提醒 | Web `tick` 与原生队列同时运行 | 原生壳内 `tick` 与定时 `push` 返回 `native-managed`，只保留手动站内推送 |

---

## 4. 实测证据

| 命令 | 结果 |
|---|---|
| `npm run typecheck` | Web 与 Core 0 错误 |
| `npm test` | Web 203 + Core 117 = 320 全绿 |
| `npm run build` | 成功，137 模块，19.94 MB legacy 资源 |
| `npm run e2e` | 17/17（浏览器基线：首屏可用 4227 ms，路由 155–315 ms） |
| `npm run android:sync` | 资源复制与插件识别成功 |
| `.\gradlew.bat :app:testDebugUnitTest` | 24/24 |
| `.\gradlew.bat :app:assembleDebug` | 成功，APK 18.23 MB |

---

## 5. 已知缺口与风险（如实登记）

1. **真机未验证**：无模拟器/自动化设备，锁屏、重启、Doze、WebView 首屏均需用户实测。
2. **听力题（TD-22 已修复，真机待确认）**：Android WebView 不提供 `speechSynthesis`；现由 `TapinSpeechPlugin`（系统 `TextToSpeech`）提供真实语言探测与朗读，Web 在旧运行时加载前注入兼容层。设备缺少 ja/en 语音包时仍不生成听力题；系统 TTS 无暂停能力（`pause` 停止、`resume` 从头重读）；实际发声需真机确认。
3. **导入/导出（TD-23 已修复，真机待确认）**：WebView 不执行 Blob 下载；设置页备份与自定义词表导出改为 Capacitor Filesystem 写入缓存 + Share 系统分享面板，Android 清单补 `FileProvider`（仅暴露缓存目录）；导入沿用 `<input type=file>`，由 Capacitor 内置文件选择器处理。
4. **队列耗尽**：原生队列约 20 条，耗尽后需再次打开 App 补充；不伪造推送（TD-24 已于阶段 7 加深到 48 小时预排，仍需前台补充）。
5. **targetSdk 34**：仅适合内测分发；上架前需升 35/36 并处理 edge-to-edge 视觉。
6. **Compose 原型代码已于阶段 7 删除**（TD-25 关闭，含 Compose 依赖与 `audio/SoundEngine.kt`），见 `PHASE7_8_PROGRESS_REPORT.md`。
7. **首次加载耗时未在 APK 内测量**：E2E 浏览器数据不能替代 WebView 真机数据。

---

## 6. 真机验收清单（请按项确认）

1. 安装新 APK（覆盖安装即可），启动进入 Web 首页；底部 Tab、词书、统计、我的、设置、AI 页面均可进入。
2. 完成一次 10 题学习并结算，返回首页统计正确；杀进程重开数据仍在。
3. 首次启动允许通知权限后，通知栏出现四选项微学习通知；点任一选项显示判定结果。
4. 通知上的「稍后提醒」约 10 分钟后再次提醒；「暂停今日」当天不再推送。
5. 重启手机后通知恢复调度。
6. 打开 App 后，「统计 → 通知」与通知历史包含刚才的作答；同一题重复打开不重复计数。
7. 返回键：二级页返回上一级，首页退到后台。

如任一项不符合，请提供机型、Android 版本与现象；我会按真机结果修复，不预设通过。

---

## 7. 回滚说明

- 代码回滚需同时回退 AGP/Gradle/compileSdk 与 Capacitor 依赖；仅回退 UI 不影响 Room v3 数据（v3 只新增表）。
- 覆盖安装会保留 WebView 的 IndexedDB 数据；卸载会清空本地学习数据。用户可在设置页导出备份（系统分享保存），但无自动备份。
