# TAPIN 可复用与需重建判定（阶段 0）

> 决策已更新：**采用路线乙**（React + TypeScript + Vite），现阶段所有功能以**完整接口 + 本地实现**交付，后端暂不引入。详见 `docs/decisions/ADR-0001-stack-route-b-local-first.md`。

## 1. 判定总表

| 模块 | 判定 | 理由与迁移注意 |
|---|---|---|
| `engine/dict-*.js`（9 文件） | 保留 | 362 项测试护栏；响应结构 `{success,data,error,meta}` 已对齐计划书 §03.2；以适配器接入新栈，阶段 2 起评估 TS 化 |
| `js/grade.js` | 保留（锁定） | 13 档阈值 SSS+101 ~ D0；`HINT_FACTOR 0.6`；阶段 3 原样迁入 `domain/scoring` 并冻结快照 |
| `js/srs.js` + `js/recommend.js` | 重构 | 行为保留；合并调度口径为单一域模块（TD-10） |
| `js/questions.js` | 保留 | 10 题型注册表结构符合计划书 §05.2；阶段 3 迁入 `domain/questions` 并补单测 |
| `js/store.js` | 重构（高优先） | 数据模型与规则保留；阶段 2 迁 IndexedDB，拆分领域 / 持久化（TD-01/02） |
| `js/audio.js` / `fx.js` / `geo.js` / `motion.js` | 保留 | 独立于业务状态，符合 AGENTS §08；阶段 4 包装为 `platform` 适配器 |
| `js/notify.js` + `sw.js` 通知链 | 保留 | 真实系统通知三级降级；`platform-adapters` 首个适配对象 |
| `js/screens-*.js`（10 文件） | 重构 | 页面逐个以 React 重写，行为不删减（AGENTS §00.1-3），旧实现保留至对照验收通过 |
| `js/ui.js` / `js/util.js` | 重构 | 收敛进 `presentation/components` 与 `shared/utils` |
| `js/kb-*`（4 文件） | 重构 | 素材 / 出题 / 任务框架保留，阶段 6 接入 AI Provider |
| `js/ai-seg.js` / `js/ai-grammar.js` | 重构 | 本地规则是真实现（非在线 LLM）；输出补结构化校验 |
| `js/exam-store.js` + `data/jlpt-exam.js` | 保留 | 考试语料与运行时完整 |
| `data/*`（19 文件） | 保留 | 来源 / 许可齐全；AI 内容不入权威词库的分级已落地 |
| `css/tapin-tokens.css` | 保留 | Token 体系已在；阶段 1 对齐计划书 §07.2 补缺 |
| `css/wf.css`（2012 行） | 重构 | 按 Token 与模块拆分，存量别名逐步迁移 |
| `js/app.js` | 重构 | 外壳逻辑保留；新外壳负责加载清单校验与错误边界（TD-12） |
| `android/` | 待决策（默认冻结保留） | 规则内核可复用；词库未迁移；UI 需按新架构重接。未经确认不投入、不删除 |
| `FULL_SOURCE.js` / `SOURCE_MANIFEST.txt` | 归档 | 2026-11-20 只读审查包，非运行代码 |
| `.screenshots/` / `tools/**/.cache` | 归档或清理 | 历史产物与构建缓存，待确认后处理 |
| `node_modules`（仅 playwright-core） | 保留 | 浏览器验收依赖；新工程独立安装，不升级旧依赖 |

## 2. 需新建（无存量代码）

| 模块 | 依据 |
|---|---|
| 账号认证与用户资料服务 | AGENTS §01、计划书阶段 7；**阶段 1 仅定义接口 + 本地设备档案实现，接口标注 `local-only`** |
| 数据同步服务（版本冲突 / 幂等） | AGENTS §04.4；**阶段 1 接口完整，本地实现为显式 no-op（不伪装同步成功）** |
| 统一 AI Provider 层 | AGENTS §06.1；阶段 6 实现，阶段 1 先落接口与禁用适配器 |
| AI 输出结构化校验（尤其日语） | AGENTS §06.2 五条红线 |
| 统一日志体系（INFO/WARN/ERROR/DEBUG） | AGENTS §12；现状 console 散落 |
| 统一请求生命周期管理（requestId / loading / cancel / retry） | AGENTS §10.1；`WF.Dict` 已实现，需推广 |
| 加载清单静态校验 | TD-03；新工程改为显式 import + 运行时装配校验 |
| 契约测试（Web ↔ Android 规则同步） | TD-08；阶段 3 随域层抽取建立 |

## 3. 最终技术架构（路线乙）

```text
app/
  src/
    app/            启动、路由、Providers、错误边界
    presentation/   React 页面与组件、设计系统
    application/    用例编排 + 服务契约（全部功能接口）
    domain/         评分 / SRS / 题型 / 计划 / 结算（阶段 3 迁入，单一来源）
    infrastructure/ 本地适配器（Dict 引擎、IndexedDB、AI、日志）+ 未来远端适配器
    platform/       通知 / 语音 / 音效 / 动效 / Service Worker
    shared/         类型、常量、工具
```

- 前端：React 18 + TypeScript + Vite + React Router；状态管理 Zustand（阶段 4 引入）、服务端态 TanStack Query 暂缓（无远端）。
- 本地数据：阶段 1 复用现有 `WF.Store`（localStorage）经适配器访问；阶段 2 迁 IndexedDB（Dexie），保留导入兼容。
- 后端：**暂不引入**。账号 / 同步 / AI 均以接口 + 本地实现交付，未来仅替换 `infrastructure` 适配器，不改 `application` / `presentation`。
- 旧应用（根目录静态 PWA）在迁移完成前保持可运行、可部署，作为行为对照基线。

## 4. 分阶段实施顺序

1. **阶段 1 工程骨架**：新工程可构建；服务契约与本地适配器；加载清单校验；文档基线修正（TD-03/07）；Token 接入。
2. 阶段 2 数据层：IndexedDB 迁移 + 迁移链 + 备份兼容（TD-01/02）。
3. 阶段 3 领域层：grade / srs / questions / schedule / settle 单源化 + 单测 + Android 契约测试（TD-06/08/10）。
4. 阶段 4 表现层：实现设计系统与 20 个页面逐个迁移，逐页行为对照。
5. 阶段 5 平台层：通知 / 语音 / 音效 / 动效适配器收口。
6. 阶段 6 AI 层：Provider 抽象 + 结构化校验 + kb 接入（TD-05）。
7. 阶段 7 账号与同步：待后端方案确认；本地数据可上行迁移。

## 5. 主要风险

存储可靠性（TD-01 最先解决）、加载顺序隐式化（TD-03 先于任何目录重排）、纯静态约束下的账号 / AI 方案（阶段 7 前必须决策）。
