﻿﻿﻿# PostToolUse：文件修改后轻量检查（记录、脏标记、调试残留扫描）
param()
$ErrorActionPreference = 'Continue'
. (Join-Path $PSScriptRoot '_common.ps1')

if ($env:TAPIN_HOOK_DEPTH -and [int]$env:TAPIN_HOOK_DEPTH -ge 2) { exit 0 }
$env:TAPIN_HOOK_DEPTH = '1'

$hookInput = Read-TapinHookInput
$root = Get-TapinProjectRoot
$tool = Get-TapinToolName $hookInput
$paths = @(Get-TapinPaths $hookInput)

$codeFiles = New-Object System.Collections.ArrayList
$warnings = New-Object System.Collections.ArrayList

foreach ($p in $paths) {
  $rel = Get-TapinRelativePath $p $root
  if (-not $rel) { continue }
  if (Test-TapinCodePath $rel) { [void]$codeFiles.Add($rel) }

  $full = Join-Path $root $rel
  if ((Test-Path -LiteralPath $full) -and $rel -match '\.(ts|tsx|js|jsx|mjs|cjs|kt|kts)$') {
    try {
      $info = Get-Item -LiteralPath $full
      if ($info.Length -lt 1572864) {
        $text = Get-Content -LiteralPath $full -Raw -Encoding UTF8
        if ($text -match '(?m)^\s*debugger\s*;?\s*$') { [void]$warnings.Add("$rel 含 debugger;") }
        if ($text -match '\.only\s*\(') { [void]$warnings.Add("$rel 含 .only( 测试聚焦") }
      }
    } catch { }
  }
}

if ($codeFiles.Count -gt 0) {
  $stateDir = Get-TapinStateDir
  $dirtyPath = Join-Path $stateDir 'dirty.json'
  $dirty = Read-TapinJsonFile $dirtyPath
  $existing = @()
  if ($null -ne $dirty -and $null -ne $dirty.files) { $existing = @($dirty.files) }
  foreach ($f in $codeFiles) { if ($existing -notcontains $f) { $existing += $f } }
  Write-TapinJsonFile $dirtyPath @{
    since      = (Get-TapinStamp)
    sinceEpoch = [long](Get-Date).ToUniversalTime().ToFileTimeUtc()
    files      = $existing
  }
}

Write-TapinLog 'PostToolUse' @{
  sessionId = [string](Get-TapinValue $hookInput @('session_id', 'sessionId'))
  tool      = $tool
  paths     = (@($paths) -join ';')
  dirty     = (@($codeFiles) -join ';')
  warnings  = (@($warnings) -join ';')
}

if ($warnings.Count -gt 0) {
  Write-Output ("[TAPIN Hook] 修改后检查警告：`n- " + ($warnings -join "`n- "))
}
exit 0
