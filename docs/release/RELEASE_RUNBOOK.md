# TAPIN Android 发布手册（RELEASE RUNBOOK）

> **2026-11-23 最终决策（ADR-0004）**：作品仅用于比赛参赛，**暂不上架应用商店、暂不商业化**，iOS 已移出范围。本手册保留为未来参考；其中商店账号、商店素材、上架、灰度与正式签名密钥步骤**当前不执行**。当前交付物为 Web 站点与 Android 本地构建包（debug 或自签名 release），并完成真机功能验收。

- 日期：2026-11-23
- 范围：`apps/android`（Capacitor 8 壳），Web 产物经 `cap sync` 打入 APK / AAB
- 当前状态：本地构建链已就绪（R8、资源裁剪、版本号、条件签名）；商店发布不适用；真机验收仍待设备

## 1. 版本与产物

| 项 | 当前值 | 说明 |
|---|---|---|
| applicationId | `com.tapin.app` | 商店唯一标识，发布后不可更改 |
| versionCode | `3` | 见 §3 版本策略 |
| versionName | `0.3.0` | 与 CHANGELOG / 商店文案一致 |
| minSdk | `26` | Android 8.0 |
| targetSdk | `34` | **未达商店新要求，见 TD-31** |
| compileSdk | `36` | |
| 构建类型 | release + R8 | `isMinifyEnabled` / `isShrinkResources`，规则见 `app/proguard-rules.pro` |

产物位置（构建后）：

- APK：`apps/android/app/build/outputs/apk/release/app-release.apk`（已签名）/ `app-release-unsigned.apk`（未签名）
- AAB：`apps/android/app/build/outputs/bundle/release/app-release.aab`

本轮实测（2026-11-23，源提交 `6b31f3e`，未配置 keystore；已重新执行 `android:sync` 打入最新 Web 产物）：

| 产物 | 大小（字节） | SHA-256 |
|---|---|---|
| `app-debug.apk` | 12,768,700 | `A57E1F47606AA9458A7F22B10B4A5C70640B3C64736709DB5BEC0BA61D62616E` |
| `app-release-unsigned.apk` | 8,198,077 | `22FC0B4614AD7E2A0C90DE9504C70A0E23978FCC32BE21BA10C370ABDD42A4FD` |
| `app-release.aab` | 9,000,622 | `6223C799AF05D63418CB17FFEEF830E0E06D12238CBF81DA15A3B3E0B163D3AD` |

`:app:signingReport` 中 release 为 `Config: null`；`apksigner verify` 判定 release APK 未签名、`jarsigner -verify` 判定 AAB 未签名（无密钥预期）。R8 映射 `apps/android/app/build/outputs/mapping/release/mapping.txt`（8,878,198 字节）必须随每个版本归档，用于崩溃还原。配置 keystore 后需重新构建并复核签名与哈希。

完整构建命令（Web 构建 + 资源同步 + Android 门禁）：

```bat
npm run android:sync
cd apps/android
gradlew.bat :app:testDebugUnitTest :app:assembleRelease :app:bundleRelease
```

`app/build.gradle.kts` 在 `versionCode` / `versionName` 中维护版本；`cap sync` 会把 `apps/web/dist` 复制到 `app/src/main/assets/public`（该目录不入库）。

## 2. 签名配置

签名参数不写入仓库。`app/build.gradle.kts` 仅在 `apps/android/keystore.properties` 存在且 `storeFile` / `storePassword` / `keyAlias` / `keyPassword` 四项齐全时启用 release 签名；缺失时构建仍成功，但产物为未签名包，不能安装或上架。

### 2.1 生成密钥（仅首次，用户本机执行）

```bat
keytool -genkeypair -v -keystore tapin-release.jks -alias tapin ^
  -keyalg RSA -keysize 4096 -validity 10000
```

- 建议启用 Google Play App Signing：本密钥作为「上传密钥」，由 Play 托管最终签名密钥。
- 密钥文件必须离线备份（至少两份异地），丢失后无法以同一身份更新已上架应用。

### 2.2 本地口令文件（不入库）

`apps/android/keystore.properties`：

```properties
storeFile=tapin-release.jks
storePassword=***
keyAlias=tapin
keyPassword=***
```

- `storeFile` 相对 `apps/android` 目录，或使用绝对路径。
- 该文件与 `*.jks` / `*.keystore` 已在根 `.gitignore` 中忽略；禁止提交、禁止写入 CI 明文日志。
- Agent 不得代为生成或保存真实密钥与口令。

### 2.3 签名校验

```bat
cd apps/android
gradlew.bat :app:signingReport
%ANDROID_HOME%\build-tools\36.0.0\apksigner.bat verify --print-certs ^
  app\build\outputs\apk\release\app-release.apk
```

AAB 由 Play Console 在上传时校验签名；可在本地用 `jarsigner -verify -verbose app\build\outputs\bundle\release\app-release.aab` 做完整性检查。

## 3. 版本号策略

- `versionCode` 采用 `major * 10000 + minor * 100 + patch`：
  - `0.3.0` → 300（自下一次发版起启用；历史值 3 保持不动）
  - `0.4.0` → 400，`1.0.0` → 10000
- 每次上传前必须确认 `versionCode` 大于商店中任何已上传构建，且严格递增。
- `versionName` 与 `package.json`、CHANGELOG、商店文案保持一致；补丁版只递增 patch。

## 4. 权限与隐私事实

### 4.1 权限清单（`AndroidManifest.xml`）

| 权限 | 用途 | 备注 |
|---|---|---|
| `INTERNET` | 可选在线采集（维基百科条目）与用户自行配置的 AI 接口 | 无自有后端；不配置则完全离线可用 |
| `POST_NOTIFICATIONS` | 通知栏快速学习提醒 | Android 13+ 运行时申请；拒绝后应用内状态如实显示 |
| `SCHEDULE_EXACT_ALARM` | 按学习计划定时提醒 | Android 12+ 需用户在系统设置授权；未授权时退化为非精确闹钟 |
| `RECEIVE_BOOT_COMPLETED` | 开机后恢复通知排期 | |
| `VIBRATE` | 通知作答触感反馈 | |

无位置、相机、麦克风、通讯录、外部存储权限；`FileProvider` 仅暴露应用内部缓存目录（备份导出用）。

### 4.2 数据事实

- 学习记录、复习调度、自定义词、设置全部保存在设备本地：Web 层 IndexedDB（Dexie），原生层 Room/SQLite。
- 无账号体系、无云端同步（阶段 6 挂起），**学习数据不上传自有服务器**。
- 备份导出与词表导出由用户主动触发，经系统分享面板保存，应用不保留副本。
- 网络请求仅出现在两类用户主动行为：开启并配置 AI endpoint 后提交学习材料文本；执行维基百科条目采集。请求目标为 `settings.ai.endpoint` 与 `*.wikipedia.org`，不含学习历史与设备标识。
- 无分析、广告、崩溃上报类第三方 SDK。

### 4.3 商店合规材料

- 隐私政策需覆盖：本地存储、上述两类网络请求、无数据收集/共享声明。若上架时保留在线采集功能，Data safety 表单须如实声明「用户主动发起的内容发送」。
- 建议 Data safety：不收集、不共享用户数据；无广告标识符。
- 素材（图标 512×512、截图、短描述/长描述、分类、内容分级问卷）由用户提供，Agent 不代填账号信息。

## 5. 构建产物核验

发布前对 release 包执行：

1. `apksigner verify --print-certs` 通过且证书指纹为用户 keystore。
2. `classes.dex` 保留原生插件入口：`TapinNotifications`、`TapinSpeech`（R8 keep 规则已覆盖）。
3. `resources.arsc` 保留通知布局 `notif_micro` 与日/夜配色。
4. `assets/public` 内含完整 Web 产物与 legacy 词库数据（约 20MB）。
5. 与上一版本对比体积变化，异常增大需排查是否误打包缓存或截图。

## 6. 灰度发布方案（Google Play）

前提：targetSdk 达到商店当期要求（见 TD-31），AAB 已签名并上传。

| 阶段 | 受众 | 最短观察 | 进入下一阶段条件 |
|---|---|---|---|
| 内部测试 | 1–5 人（含 1 台低端机） | 1 天 | 安装/启动/通知/作答主链路通过，无 P0 |
| 封闭测试 | ≥ 20 人 | 3 天 | 崩溃率 < 1.0%，ANR < 0.47%，无数据丢失反馈 |
| 生产 10% | 分阶段发布 | 24 小时且安装量 ≥ 100 | 崩溃率 < 1.0%，无 P1 |
| 生产 25% → 50% → 100% | 逐档 | 每档 24 小时 | 同上；每档扩展前复核 Play Console 崩溃/ANR/评论 |

- 阻断指标：崩溃率 ≥ 2%、启动失败、通知/答题数据丢失、备份导入破坏数据 → 立即在 Play Console 暂停分阶段发布（halt rollout）。
- 观察指标（不阻断）：通知权限授予率、通知点击率、次日留存、首屏耗时上报（当前无远程埋点，依赖用户反馈与本地实测）。
- 回滚：Android 不支持降级安装；紧急问题以更高 `versionCode` 发修复版并暂停发布，同时保留上一版本 AAB 以便排查。

## 7. 真机验收矩阵

发布前至少覆盖：低端机 Android 10/11（API 29/30）、主流 Android 13（API 33）、新系统 Android 15/16（API 35/36）。

| # | 项 | 验收标准 | 关联 |
|---|---|---|---|
| 1 | 冷启动 | 首屏 ≤ 5s 出现，无白屏、无无限 loading | TD-11 / TD-13 |
| 2 | 启动失败提示 | 断网/资源损坏时展示「启动失败 + 原因 + 重新加载」 | TD-12 |
| 3 | 通知权限 | 13+ 首次请求；拒绝后设置页状态正确；重新授权后队列补排 | TD-28 |
| 4 | 系统通知样式 | 日/夜模式配色与浅色设计体系一致，四个选项可点 | TD-28 |
| 5 | 锁屏作答 | 锁屏通知可作答，结果幂等回传，历史仅记一条 | TD-21 |
| 6 | Doze / 省电 | 灭屏 2 小时后仍按间隔提醒；解锁不连续轰炸（2 小时展示时效） | TD-24 |
| 7 | 重启恢复 | 重启后通知排期恢复 | TD-24 |
| 8 | 精确闹钟 | 未授权 `SCHEDULE_EXACT_ALARM` 时提醒仍到达（非精确降级） | — |
| 9 | 系统栏观感 | 状态栏/导航栏纸色、深色图标、启动无黑边、页面无回弹光晕与滚动条 | TD-29 |
| 10 | 导入导出 | 系统文件选择器导入备份成功；分享面板导出可保存 | TD-23 |
| 11 | TTS | 日语/英语正常发声；缺语音包时听力题不出现、功能不中断 | TD-22 |
| 12 | 内存 | 低端机完整学习流程不 OOM、切页不卡顿 | TD-11 |
| 13 | 离线 | 飞行模式下学习、复习、检索可用；通知仍按已排期触达 | — |
| 14 | 返回键 / 前后台 | 返回键行为正确，恢复前台后通知队列补充、作答回传 | TD-24 / TD-27 |

## 8. 挂起项与前置条件

| 项 | 状态 | 前置条件 |
|---|---|---|
| release 签名（TD-30） | 签名配置已就绪，产物仍为未签名包 | 用户提供 keystore、口令、上架账号与素材 |
| targetSdk 34 → 35/36（TD-31） | 未改动 | 真机回归系统栏、精确闹钟、通知权限、文件选择、TTS 后升级；商店新版本要求 35+ |
| 真机验收（§7） | 未执行 | 需要目标机型 |
| iOS 发布 | 挂起 | 无 macOS / Xcode 环境 |
| 云端同步（阶段 6） | 挂起 | 无 Cloudflare 账号；当前版本为纯本地应用，不影响上架 |

## 9. 发布检查清单

- [ ] keystore 已生成并完成离线备份
- [ ] `apps/android/keystore.properties` 本地配置完成，`git status` 中不出现
- [ ] `versionCode` / `versionName` 已递增且一致
- [ ] `npm run typecheck` / `npm test` / `npm run build` / `npm run e2e` 全绿
- [ ] `gradlew.bat :app:testDebugUnitTest :app:assembleRelease :app:bundleRelease` 成功
- [ ] AAB 签名校验通过，`app-release.apk` 可安装
- [ ] §5 产物核验通过
- [ ] targetSdk 满足商店要求（TD-31 完成）
- [ ] 隐私政策 URL 可访问，Data safety 表单与 §4 一致
- [ ] 商店素材齐备
- [ ] §7 真机矩阵通过并留有记录
- [ ] Play App Signing 上传密钥配置完成
