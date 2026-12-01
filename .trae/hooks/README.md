# TAPIN Agent Hooks（TRAE 原生）

## 1. 事件映射

| 任务要求 | TRAE 事件 | 脚本 | 行为 |
|---|---|---|---|
| A 任务开始 | `SessionStart` | `session-start.ps1` | 注入规范阅读顺序、Skill 清单、基线命令；确保日志目录存在 |
| A 任务开始（每次输入） | `UserPromptSubmit` | `task-intake.ps1` | 提醒判定模块、按需加载 Skill、高风险先出方案、结束前记录验证 |
| B 修改前 | `PreToolUse`（`Edit/Write/DeleteFile/RunCommand/Shell`） | `pre-change.ps1` | 受保护路径 → `ask`；生成物 → `deny`；危险命令 → `ask`/`deny` |
| C 文件修改 | `PostToolUse`（同上） | `post-change.ps1` | 记录修改、代码文件写入脏标记、扫描 `debugger;` / `.only(` |
| D 修改完成 | `Stop`（阻断一次） | `stop-check.ps1` + `verify.ps1` | 有未记录验证的代码修改 → 阻断结束并给出命令；验证后放行 |
| E 任务结束 | `Stop` | `stop-check.ps1` | 写日志（修改文件、验证状态）；第二次同状态放行并告警，防死循环 |
| F Git 提交 | Git `pre-commit` | `git-pre-commit.ps1` | 敏感信息、私钥、`debugger`、`.only(`、大文件、生成物、提交范围；只阻断不修改 |

`Stop` 配置 `loop_limit: 1`，脚本内另有「同状态只阻断一次」保护，避免无限递归。

## 2. 部署位置

```
.trae/hooks.json                  项目级原生 Hook 配置
.trae/hooks/scripts/*.ps1         执行脚本（PowerShell 5 兼容）
.trae/hooks/logs/YYYY-MM-DD.jsonl 运行日志（gitignore）
.trae/hooks/state/                脏标记 / 验证记录 / 防重（gitignore）
.trae/githooks/pre-commit         Git 钩子入口
```

全局配置位置（不使用，仅记录）：`%userprofile%/.trae-cn/hooks.json`。

## 3. 启用步骤（必须人工确认一次）

1. 打开设置：菜单 **文件 → 首选项 → 设置**（实测 Trae CN 中 `Ctrl+,` 绑定为「配置文件」，不是设置）。
2. 在设置中搜索 **hooks** / **Agent Hooks**，确认项目 Hook 已启用、运行方式为「沙箱运行」或「本地自动运行」。
3. 运行日志查看：**设置 > Hooks > 运行日志**，或输出面板 **Agent Hooks**；同时可查本地 `.trae/hooks/logs/*.jsonl`（`sessionId` 非空即为真实触发）。
4. Git 钩子启用（一次性，本仓库已执行）：

```powershell
git config core.hooksPath .trae/githooks
```

5. 取消：删除 `.trae/hooks.json` 或在设置中停用；Git 钩子用 `git config --unset core.hooksPath`。

> 若设置中未启用，本文件中的 Hook **不会执行**。此处不声称默认已生效，实际状态以运行日志为准。
> 2026-11-23 实测：使用 `Write` 写入探针文件后本地日志无新增（仍为手动测试记录），判定本会话未加载项目 Hook；`hooks.json` 与 9 个脚本已通过结构/语法校验，等待人工启用或新会话加载。

## 4. 边界与已知限制

- 仅在 Windows + PowerShell 5 环境下验证；`hooks.json` 内为绝对路径，项目移动后需同步修改。
- `SessionStart` 只在会话开始触发，不会为已开始的会话补发。
- `PreToolUse` 的 `ask`/`deny` 依赖 TRAE 对 Hook 输出的解析；若不支持，仍会记录日志但不阻断。
- `Stop` 只能阻断结束，不能代替真实测试；`verify.ps1 -Record` 记录的是 Agent 声明的结果，Hook 不校验测试是否真的运行过。
- 不做全量测试自动运行（昂贵），只做轻量检查与提醒。
- 日志保留策略：按天分文件，无自动清理；体积过大时手动删除 `.trae/hooks/logs/`。
- 不读取、不上传任何代码内容到外部。

## 5. 手动验证

```powershell
# 模拟 PreToolUse（受保护路径 → ask）
'{"hook_event_name":"PreToolUse","tool_name":"Edit","tool_input":{"file_path":"packages/contracts/domain-contract.v1.json"}}' |
  powershell -NoProfile -ExecutionPolicy Bypass -File .trae/hooks/scripts/pre-change.ps1

# 模拟 Stop（有脏标记 → 阻断，退出码 2）
'{"hook_event_name":"Stop","session_id":"manual"}' |
  powershell -NoProfile -ExecutionPolicy Bypass -File .trae/hooks/scripts/stop-check.ps1
"exit=$LASTEXITCODE"

# 记录验证并放行
powershell -NoProfile -ExecutionPolicy Bypass -File .trae/hooks/scripts/verify.ps1 -Record -Note "npm run typecheck=0"
```

## 6. 安全

- 脚本只读 stdin、写日志/状态、读取被修改文件（≤1.5MB）做字符串扫描；不执行被修改文件、不联网、不删除业务文件。
- 危险命令由 `pre-change.ps1` 拦截；Git 钩子不会自动提交或推送。
- 任何脚本异常都以「放行 + 日志」结束，不阻塞正常开发。
