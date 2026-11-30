﻿﻿﻿# PreToolUse：修改前检查（受保护路径 ask/deny、危险命令 ask/deny）
param()
$ErrorActionPreference = 'Continue'
. (Join-Path $PSScriptRoot '_common.ps1')

if ($env:TAPIN_HOOK_DEPTH -and [int]$env:TAPIN_HOOK_DEPTH -ge 2) { exit 0 }
$env:TAPIN_HOOK_DEPTH = '1'

$hookInput = Read-TapinHookInput
$root = Get-TapinProjectRoot
$tool = Get-TapinToolName $hookInput
$paths = @(Get-TapinPaths $hookInput)
$command = Get-TapinCommand $hookInput

$relPaths = @()
foreach ($p in $paths) {
  $rel = Get-TapinRelativePath $p $root
  if ($rel) { $relPaths += $rel }
}

$decision = $null
$reason = ''

foreach ($rel in $relPaths) {
  $hit = Get-TapinProtectedReason $rel
  if ($null -ne $hit) {
    if ($hit.level -eq 'deny') { $decision = 'deny'; $reason = "$rel：$($hit.reason)"; break }
    if ($null -eq $decision) { $decision = 'ask'; $reason = "$rel：$($hit.reason)" }
  }
}

if ($null -eq $decision -and $command) {
  $risk = Get-TapinCommandRisk $command
  if ($null -ne $risk) { $decision = $risk.level; $reason = $risk.reason }
}

Write-TapinLog 'PreToolUse' @{
  sessionId = [string](Get-TapinValue $hookInput @('session_id', 'sessionId'))
  tool      = $tool
  paths     = ($relPaths -join ';')
  command   = $command
  decision  = $(if ($decision) { $decision } else { 'allow' })
  reason    = $reason
}

if ($decision) {
  Write-TapinPermissionDecision $decision "[TAPIN Hook] $reason"
}
exit 0
