# 兼容性

> 【技术事实】+【待确认】，核实 2026-11-23。

## 1. 平台能力差异

| 能力 | Web 浏览器 | Android WebView（壳内） | 处理方式 |
|---|---|---|---|
| 后台定时通知 | 受浏览器限制，仅前台可靠 | 原生 `NotificationScheduler` + 队列 | `platform.capability().background` 分支 |
| 系统通知权限 | `Notification.permission` | `POST_NOTIFICATIONS` 运行时权限 | 统一经平台能力查询 |
| 语音合成 | `speechSynthesis` | WebView 不提供 → 注入兼容层走 `TapinSpeech` 插件 | `infrastructure/speech` |
| 文件下载/导出 | Blob 下载 | Blob 不执行 → Filesystem + Share | `infrastructure/native/backup.ts` |
| 文件导入 | `<input type=file>` | Capacitor `BridgeWebChromeClient` 系统选择器 | 待真机确认 |
| 缩放/长按/选择 | 浏览器默认 | 由 `html.cap-native` 关闭 | 输入框保留选择 |
| 安全区 | `env(safe-area-inset-*)` | 原生注入 `--t-sat` / `--t-sab` | 统一读 Token |

## 2. Android 基线

- `minSdk 26` / `targetSdk 34` / `compileSdk 36`；JDK 21。
- 权限仅：`INTERNET`、`POST_NOTIFICATIONS`、`SCHEDULE_EXACT_ALARM`、`USE_EXACT_ALARM`、`RECEIVE_BOOT_COMPLETED`、`WAKE_LOCK`、`VIBRATE`。
- FileProvider 仅暴露应用 cache 目录。
- 精确闹钟在 Android 12+ 需用户允许；`ReminderScheduler` 负责调度与恢复。

## 3. 范围约束

- iOS 不在范围（ADR-0004），不得新增相关适配。
- 桌面端未作为独立平台；Web 以移动优先布局，`--t-content-max` 限制内容宽度。

## 4. 数据结构兼容

- Web Dexie：v1→v2→v3 前进迁移；只新增表/索引，不改旧字段语义。
- Android Room：v1→v2 只 `CREATE TABLE` / `CREATE INDEX`。
- 契约 v1 只增不改；破坏性变更升 v2 并同步两端契约测试。
- 备份/恢复需同时兼容旧 localStorage 数据与 Dexie 数据（经 `importData` 重建）。

## 5. 性能基线（桌面 headless，仅参考）

- 冷启动约 3.1–3.3s；legacy 装载 859–902ms；`Dict.init` 831–868ms；DB 初始化 240–332ms。
- 解码约 21.2MB（data 20.0MB）；堆 used 159–167MB / total 210–224MB。
- 移动端 WebView 峰值未测（TD-11），不得用桌面数据推断真机结论。
