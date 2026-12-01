﻿﻿﻿# UserPromptSubmit：任务进入提醒（识别模块、按需加载 Skill、先分析后修改）
param()
$ErrorActionPreference = 'Continue'
. (Join-Path $PSScriptRoot '_common.ps1')

if ($env:TAPIN_HOOK_DEPTH -and [int]$env:TAPIN_HOOK_DEPTH -ge 2) { exit 0 }
$env:TAPIN_HOOK_DEPTH = '1'

$hookInput = Read-TapinHookInput
$prompt = [string](Get-TapinValue $hookInput @('prompt', 'user_prompt', 'message'))
$preview = ''
if ($prompt.Length -gt 80) { $preview = $prompt.Substring(0, 80) } else { $preview = $prompt }

Write-TapinLog 'UserPromptSubmit' @{
  sessionId  = [string](Get-TapinValue $hookInput @('session_id', 'sessionId'))
  promptLen  = $prompt.Length
  promptHead = $preview
}

$reminder = @'
[TAPIN 任务开始检查]
1. 判定模块与影响面；跨模块改动先读 .trae/skills/change-impact-analysis。
2. 按需加载 Skill：UI/样式→frontend-design-system；React 功能→react-feature-development；Android→android-platform；缺陷→debugging-regression；验收→quality-verification。
3. 高风险路径（AGENTS.md / PROJECT.md / ADR / packages/contracts / css/tapin-tokens.css / 根 data·js·engine）先出方案再改。
4. 结束时执行验证，并运行：powershell -NoProfile -ExecutionPolicy Bypass -File .trae/hooks/scripts/verify.ps1 -Record -Note "<命令与结果>"。
'@
Write-Output $reminder

exit 0
