﻿﻿﻿# Stop：任务结束检查（未验证的代码修改会阻断一次；第二次放行并告警）
param()
$ErrorActionPreference = 'Continue'
. (Join-Path $PSScriptRoot '_common.ps1')

if ($env:TAPIN_HOOK_DEPTH -and [int]$env:TAPIN_HOOK_DEPTH -ge 2) { exit 0 }
$env:TAPIN_HOOK_DEPTH = '1'

$hookInput = Read-TapinHookInput
$stateDir = Get-TapinStateDir
$dirtyPath = Join-Path $stateDir 'dirty.json'
$verifiedPath = Join-Path $stateDir 'verified.json'
$guardPath = Join-Path $stateDir 'stop-guard.json'

$dirty = Read-TapinJsonFile $dirtyPath
$sessionId = [string](Get-TapinValue $hookInput @('session_id', 'sessionId'))

if ($null -eq $dirty -or $null -eq $dirty.files -or @($dirty.files).Count -eq 0) {
  Write-TapinLog 'Stop' @{ sessionId = $sessionId; result = 'allow-no-dirty' }
  exit 0
}

$files = @($dirty.files)
$verified = Read-TapinJsonFile $verifiedPath
$dirtyEpoch = 0
if ($null -ne $dirty.sinceEpoch) { $dirtyEpoch = [long]$dirty.sinceEpoch }
$verifiedEpoch = 0
if ($null -ne $verified -and $null -ne $verified.epoch) { $verifiedEpoch = [long]$verified.epoch }

if ($verifiedEpoch -ge $dirtyEpoch -and $verifiedEpoch -gt 0) {
  Remove-Item -LiteralPath $dirtyPath -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $guardPath -Force -ErrorAction SilentlyContinue
  Write-TapinLog 'Stop' @{ sessionId = $sessionId; result = 'allow-verified'; files = ($files -join ';') }
  exit 0
}

$hash = Get-TapinHash (($files -join '|') + '|' + $dirtyEpoch)
$guard = Read-TapinJsonFile $guardPath
if ($null -ne $guard -and [string]$guard.hash -eq $hash -and $guard.warned -eq $true) {
  Write-TapinLog 'Stop' @{ sessionId = $sessionId; result = 'allow-warned-once'; files = ($files -join ';') }
  Write-Output '[TAPIN Hook] 仍有未验证的代码修改，已提醒过一次，本次放行。请补验证后用 verify.ps1 -Record 记录。'
  exit 0
}

Write-TapinJsonFile $guardPath @{ hash = $hash; warned = $true; at = (Get-TapinStamp) }
Write-TapinLog 'Stop' @{ sessionId = $sessionId; result = 'block-unverified'; files = ($files -join ';') }

$suggest = @()
if ($files -match '^(apps\\web|packages\\)') {
  $suggest += 'npm run typecheck'
  $suggest += 'npm test'
  $suggest += 'npm run build'
}
if ($files -match '^packages\\core\\') { $suggest += 'npm run test -w @tapin/core' }
if ($files -match '^apps\\android\\') {
  $suggest += 'npm run android:sync'
  $suggest += 'apps/android: .\gradlew.bat :app:testDebugUnitTest :app:assembleDebug'
}
if ($suggest.Count -eq 0) { $suggest += '按改动范围执行对应构建/测试' }

$msg = @()
$msg += '[TAPIN Hook] 任务结束检查：存在未记录验证结果的代码修改，已阻断结束。'
$msg += '待验证文件：'
$msg += ($files | ForEach-Object { "  - $_" })
$msg += '请执行（按涉及范围）：'
$msg += ($suggest | ForEach-Object { "  $($_)" })
$msg += '完成后记录（必须写真实结果）：'
$msg += '  powershell -NoProfile -ExecutionPolicy Bypass -File .trae/hooks/scripts/verify.ps1 -Record -Note "命令=结果"'
$msg += '若确认无需验证（纯文档/配置任务），同样用 -Note 说明依据。'
[Console]::Error.WriteLine(($msg -join "`n"))
exit 2
