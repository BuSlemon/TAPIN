# 开发历史（里程碑）

> 权威明细见 `docs/development/CHANGELOG.md`；本表只保留里程碑与对应产物，便于快速定位。

| 日期 | 里程碑 | 产物 / 证据 |
|---|---|---|
| 阶段 0 | 现状审计、旧运行时分诊、技术债登记 | `docs/phase0/AUDIT_REPORT.md`、`TECH_DEBT_REGISTER.md`（TD-01…TD-31） |
| 2026-11-22 | ADR-0001/0002/0003：技术路线、Dexie 单一来源、域层单一来源 | `docs/decisions/` |
| 2026-11-22 | 阶段 1–3：monorepo 迁移、数据层、域层与契约冻结 | `docs/cross-platform/PHASE1/2/3_*.md`、`packages/core`、`packages/contracts` |
| 2026-11-22 | 阶段 4：Android 壳（Capacitor + Kotlin + Room）、通知与语音插件 | `docs/cross-platform/PHASE4_ANDROID_SHELL_REPORT.md` |
| 2026-11-23 | 阶段 7：首屏并行装载、启动错误页、原生队列 48h 预排、移除 Compose 原型 | `docs/cross-platform/PHASE7_8_PROGRESS_REPORT.md` |
| 2026-11-23 | 阶段 8：R8、签名配置、发布手册、APK/AAB；ADR-0004 最终范围决策 | `docs/release/RELEASE_RUNBOOK.md`、`ADR-0004` |
| 2026-11-23 | 通知链路统一、edge-to-edge 安全区、答题悬浮布局（QuizScreen） | 实机未测项见 known-issues |
| 2026-11-23 | 版本 0.5.0：`versionCode 5`，产物 `dist/TAPIN-0.5.0-debug.apk`（13,091,011 字节），Web 部署 `https://37l8ddn2eniwfal2xqs.traesite.cn` | 构建记录 |
| 2026-11-23 | Agent 体系落地：`PROJECT.md`、8 个 Skill、原生 Hooks、`project-knowledge/` | 本目录与 `.trae/` |

## 记录规则

- 每个里程碑必须能指向文件或命令产物，禁止只写「已完成」。
- 真机未验证的功能在里程碑中必须标注，不得写成已验收。
- 发布相关数字（字节数、SHA-256）以构建输出为准，重新构建后需更新。
