# 影响矩阵（2026-11-23 核实）

| 改动位置 | 直接影响 | 必查同类/回归 |
|---|---|---|
| `apps/web/src/app/App.tsx` | 全部路由、返回栈、Android launch route | 所有页面跳转、通知点击落点、e2e |
| `presentation/styles/ds.css` | 全站组件外观 | 所有使用该类的页面、弹窗、抽屉、答题态 |
| `css/tapin-tokens.css` | Web + Android WebView 全局视觉 | 全站色块、字体、动效时长、对比度 |
| `presentation/components/**` | 所有引用页面 | `apps/web/contracts/component-contract.v1.json`、COMPONENT_REGISTRY |
| `presentation/pages/**` | 单页及其导航入口 | 路由、返回、深链、页面测试 |
| `presentation/motion/**` | 页面与答题动效 | 动画竞态、清理、低端机表现 |
| `application/contracts/**` | 服务接口与实现方 | 所有服务调用点、测试替身 |
| `infrastructure/local/**`（Dexie） | 本地数据读写、统计、复习 | schema 版本、迁移、历史数据保留、core 契约测试 |
| `infrastructure/native/**` | Web ↔ Capacitor 桥 | Android 插件、权限、降级路径 |
| `infrastructure/legacy/bridge.ts` | 冻结旧脚本装载 | 根目录 `js/ data/ engine/ css/` 与 `sync:legacy` |
| `packages/core/**` | Web 与 Android 共同规则 | 双端契约测试（Vitest + DomainContractTest） |
| `packages/contracts/**` | 双端冻结契约 | 升版规则、双端测试、迁移说明 |
| `apps/android/**` | APK、通知、Room、权限 | `android:sync`、Gradle 单测、真机行为 |
| 根 `data/ js/ engine/ css/` | 旧运行时全局行为 | 视为冻结资产；改动需迁移方案与用户确认 |
| `docs/design-system/**` | 设计规范文本 | 与 `tapin-tokens.css`、`ds.css` 是否一致 |

## 高风险路径（需先方案；PreToolUse 会要求确认）
- `AGENTS.md`、`PROJECT.md`、`docs/decisions/ADR-*`
- `packages/contracts/**`、`apps/web/contracts/**`
- `css/tapin-tokens.css`
- 根 `data/**`、`engine/**`、`js/**`

## 跨端一致性检查
1. 同一业务规则是否只存在于 `packages/core`。
2. 事件/实体是否符合 `data-contract.v1.json`。
3. Web 与 Android 的通知、复习、统计入口是否行为一致。
4. Android `assets/public` 是否为 cap sync 产物（禁止手改）。

## 回归分层
- L1 局部：改动文件相关单测 + typecheck。
- L2 模块：该模块全部单测 + 受影响页面手工/浏览器验证。
- L3 全站：typecheck + 全量 Vitest + build；Android 改动追加 Gradle 单测与 APK 构建。
