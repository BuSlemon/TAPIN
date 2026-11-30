# TAPIN 项目知识库

> 定位：长期有效、经过源码或运行验证的项目知识。不是对话记录仓库，也不是规范正文。
> 规范正文见 `AGENTS.md`（最高总纲）与 `PROJECT.md`（项目宪法）；执行方法见 `.trae/skills/`。

## 信息分类图例（强制）

| 标记 | 含义 | 写入门槛 |
|---|---|---|
| 【用户决策】 | 项目负责人明确确认的范围、方案、优先级 | 必须有 ADR、任务书或明确指令出处 |
| 【技术事实】 | 已由源码、配置或命令输出验证 | 必须给出文件路径或命令 |
| 【Agent 建议】 | Agent 提出的方案，未经用户确认 | 不得写成既定事实 |
| 【待确认】 | 信息不足或互相矛盾 | 必须写明缺什么证据 |

## 目录索引

| 文件 | 内容 |
|---|---|
| [architecture/system-overview.md](architecture/system-overview.md) | 技术栈、目录、运行方式、验证命令 |
| [architecture/module-relations.md](architecture/module-relations.md) | 包与层依赖、路由表、数据流 |
| [decisions/confirmed-decisions.md](decisions/confirmed-decisions.md) | 已确认决策（含出处） |
| [decisions/pending-decisions.md](decisions/pending-decisions.md) | 待用户确认 / 待实施项 |
| [bugs/known-issues.md](bugs/known-issues.md) | 仍未解决的问题与限制 |
| [bugs/resolved-issues.md](bugs/resolved-issues.md) | 已解决项：根因、修复、验证 |
| [development/technical-lessons.md](development/technical-lessons.md) | 可复用工程经验与踩坑 |
| [development/compatibility.md](development/compatibility.md) | Web / Android 能力差异与兼容约束 |
| [changelog/development-history.md](changelog/development-history.md) | 里程碑（详见 `docs/development/CHANGELOG.md`） |

## 维护规则

1. 只写经过验证、有长期价值的信息；临时任务要求不得永久化。
2. 技术债编号沿用 `docs/phase0/TECH_DEBT_REGISTER.md`（TD-xx），不另立一套。
3. 已解决项从 known-issues 移入 resolved-issues，保留根因与验证证据。
4. 信息过时：标注「已过时（日期）+ 取代者」，不直接删除历史结论。
5. 用户核心决策的修改只能由用户发起；Agent 只能提出建议并列入 pending-decisions。
6. 一次任务新增知识 ≤ 必要范围，避免把实现细节复述成文档。
7. 更新知识库后，检查相关 Skill 是否需要同步（见 `.trae/skills/knowledge-maintenance/SKILL.md`）。
