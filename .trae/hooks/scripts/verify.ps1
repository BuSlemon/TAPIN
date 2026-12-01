﻿﻿﻿# verify.ps1：查看/记录验证结果
# 用法：
#   查看建议命令：  powershell -NoProfile -ExecutionPolicy Bypass -File .trae/hooks/scripts/verify.ps1
#   记录验证结果：  ... verify.ps1 -Record -Note "npm run typecheck=0; npm test=Web 228/Core 117; npm run build=ok"
param(
  [switch]$Record,
  [string]$Note = ''
)
$ErrorActionPreference = 'Continue'
. (Join-Path $PSScriptRoot '_common.ps1')

$stateDir = Get-TapinStateDir
$dirtyFiles = @(Get-TapinDirtyFiles)

if (-not $Record) {
  if ($dirtyFiles.Count -eq 0) {
    Write-Output '[TAPIN] 当前没有待验证的代码修改。'
    exit 0
  }
  Write-Output '[TAPIN] 待验证文件：'
  $dirtyFiles | ForEach-Object { Write-Output "  - $_" }
  Write-Output '建议验证（按涉及范围选择）：'
  if ($dirtyFiles -match '^(apps\\web|packages\\)') {
    Write-Output '  npm run typecheck'
    Write-Output '  npm test'
    Write-Output '  npm run build'
  }
  if ($dirtyFiles -match '^packages\\core\\') { Write-Output '  npm run test -w @tapin/core' }
  if ($dirtyFiles -match '^apps\\android\\') {
    Write-Output '  npm run android:sync'
    Write-Output '  cd apps/android; .\gradlew.bat :app:testDebugUnitTest :app:assembleDebug'
  }
  Write-Output '记录：verify.ps1 -Record -Note "<实际执行的命令与结果>"'
  exit 0
}

if ([string]::IsNullOrWhiteSpace($Note)) {
  Write-Error '必须使用 -Note 记录实际执行的验证命令与结果，禁止空记录。'
  exit 1
}
if ($Note -notmatch '(?i)(typecheck|test|vitest|build|e2e|gradle|assembleDebug|unitTest)') {
  Write-Error '记录内容未包含可识别的验证命令（typecheck/test/build/e2e/gradle 等），请写真实结果。'
  exit 1
}

$now = Get-Date
$stamp = $now.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
Write-TapinJsonFile (Join-Path $stateDir 'verified.json') @{
  at        = $stamp
  epoch     = [long]$now.ToUniversalTime().ToFileTimeUtc()
  note      = $Note
  dirtyHash = (Get-TapinHash (($dirtyFiles -join '|') + '|' + $stamp))
}

$dirtyPath = Join-Path $stateDir 'dirty.json'
if (Test-Path -LiteralPath $dirtyPath) { Remove-Item -LiteralPath $dirtyPath -Force }
$guardPath = Join-Path $stateDir 'stop-guard.json'
if (Test-Path -LiteralPath $guardPath) { Remove-Item -LiteralPath $guardPath -Force }

Write-TapinLog 'VerifyRecorded' @{ note = $Note; files = (@($dirtyFiles) -join ';') }
Write-Output "[TAPIN] 已记录验证结果：$Note"
exit 0
