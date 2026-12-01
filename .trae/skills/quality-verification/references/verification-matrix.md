# 验证矩阵（按风险分层）

| 改动类型 | 必跑检查 | 追加检查 |
|---|---|---|
| 单页文案/局部样式 | `apps/web` typecheck + 相关 Vitest | 浏览器自查该页 |
| 共用组件/`ds.css` | typecheck + 全量 Vitest + build | 逐页抽查使用方、弹层、答题态 |
| 路由/导航 | typecheck + 相关页面测试 + build | 深链、返回、通知落点、e2e 冒烟 |
| 服务/仓储/Dexie | typecheck + 相关 Vitest + core 契约测试 | 旧数据读取、迁移、统计口径 |
| `packages/core` 规则 | core 全量测试 + Web 相关测试 | Android `DomainContractTest` |
| `packages/contracts` | 双端契约测试 | 升版说明、迁移路径、用户确认 |
| Android 通知/闹钟 | `android:sync` + Gradle 单测 + assembleDebug | 真机：权限、冷启动、重启恢复 |
| Room/schema | MigrationTest + DataContractTest | 旧库升级、数据保留 |
| 仅文档/知识库 | 链接与路径存在性检查 | 与源码事实一致性抽查 |

## 命令基线
- Web：`npm run typecheck` → `npx vitest run` → `npm run build`
- Core：`npm run test -w @tapin/core`
- 全仓：根目录 `npm run typecheck`、`npm run test`
- Android：根目录 `npm run android:sync` → `apps/android` 下 `.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug`
- e2e：`npm run e2e -w @tapin/web`（Playwright，按需）

## 证据要求
1. 记录命令、退出码、关键输出行数/通过数。
2. 失败保留首个错误与上下文，不贴无关长日志。
3. 产物路径（如 APK、dist）需实际存在。
4. 未验证项写原因与环境限制，禁止模糊表述。
