﻿﻿﻿# SessionStart：注入项目上下文索引（不复制规范正文）
param()
$ErrorActionPreference = 'Continue'
. (Join-Path $PSScriptRoot '_common.ps1')

if ($env:TAPIN_HOOK_DEPTH -and [int]$env:TAPIN_HOOK_DEPTH -ge 2) { exit 0 }
$env:TAPIN_HOOK_DEPTH = '1'

$hookInput = Read-TapinHookInput
$root = Get-TapinProjectRoot
$stateDir = Get-TapinStateDir
$logDir = Join-Path $root '.trae\hooks\logs'
if (-not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Force -Path $logDir | Out-Null }

Write-TapinLog 'SessionStart' @{
  sessionId = [string](Get-TapinValue $hookInput @('session_id', 'sessionId'))
  cwd       = (Get-Location).Path
}

$skills = @(Get-ChildItem -LiteralPath (Join-Path $root '.trae\skills') -Directory -ErrorAction SilentlyContinue | ForEach-Object { $_.Name })

$context = @"
[TAPIN 项目上下文 · SessionStart]
阅读顺序：AGENTS.md（总纲）→ PROJECT.md（宪法）→ docs/decisions/ADR-0004 → 相关 docs → 相关 Skill。
技能目录：.trae/skills/（$($skills.Count) 个）$($skills -join ', ')
知识库：project-knowledge/README.md（按需读取，不整库加载）
基线验证：npm run typecheck / npm test / npm run build；Android：npm run android:sync 后在 apps/android 执行 gradlew。
硬性要求：修改前先读规范与真实源码；不得伪造验证结果；真机未测项必须标注"未验证"；不得自动 git commit/push。
"@
Write-Output $context

exit 0
