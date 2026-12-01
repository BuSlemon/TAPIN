﻿﻿﻿# TAPIN Hook 公共函数（PowerShell 5 兼容）
# 只做读取 stdin、路径归一、日志、状态读写；不修改业务文件。

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

function Get-TapinProjectRoot {
  $resolved = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..\..')
  return $resolved.Path
}

function Get-TapinStamp {
  return (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
}

function Read-TapinHookInput {
  if (-not [Console]::IsInputRedirected) { return $null }
  try { $raw = [Console]::In.ReadToEnd() } catch { return $null }
  if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
  try { return ($raw | ConvertFrom-Json) } catch { return $null }
}

function Get-TapinValue {
  param($Object, [string[]]$Names)
  if ($null -eq $Object) { return $null }
  foreach ($n in $Names) {
    $p = $Object.PSObject.Properties[$n]
    if ($null -ne $p -and $null -ne $p.Value) { return $p.Value }
  }
  return $null
}

function Get-TapinToolName {
  param($HookInput)
  $name = Get-TapinValue $HookInput @('tool_name', 'toolName', 'llm_tool_name')
  if ($null -eq $name) { return '' }
  return [string]$name
}

function Get-TapinPaths {
  param($HookInput)
  $list = New-Object System.Collections.ArrayList
  $ti = Get-TapinValue $HookInput @('tool_input', 'toolInput', 'arguments', 'input')
  if ($null -ne $ti) {
    $single = Get-TapinValue $ti @('file_path', 'filePath', 'path', 'notebook_path')
    if ($single) { [void]$list.Add([string]$single) }
    $multi = Get-TapinValue $ti @('file_paths', 'filePaths', 'paths')
    if ($null -ne $multi) {
      foreach ($x in @($multi)) { if ($x) { [void]$list.Add([string]$x) } }
    }
  }
  return $list
}

function Get-TapinCommand {
  param($HookInput)
  $ti = Get-TapinValue $HookInput @('tool_input', 'toolInput', 'arguments', 'input')
  if ($null -eq $ti) { return '' }
  $cmd = Get-TapinValue $ti @('command', 'cmd', 'script')
  if ($null -eq $cmd) { return '' }
  return [string]$cmd
}

function Get-TapinRelativePath {
  param([string]$Path, [string]$Root)
  if ([string]::IsNullOrWhiteSpace($Path)) { return '' }
  $p = $Path.Replace('/', '\')
  if ([System.IO.Path]::IsPathRooted($p)) {
    try { $p = [System.IO.Path]::GetFullPath($p) } catch { }
    $r = ([System.IO.Path]::GetFullPath($Root)).TrimEnd('\') + '\'
    if ($p.StartsWith($r, [System.StringComparison]::OrdinalIgnoreCase)) {
      $p = $p.Substring($r.Length)
    }
  }
  return $p.TrimStart('\')
}

function Write-TapinLog {
  param([string]$Event, [hashtable]$Data)
  try {
    $root = Get-TapinProjectRoot
    $dir = Join-Path $root '.trae\hooks\logs'
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    $entry = [ordered]@{ ts = (Get-Date).ToString('yyyy-MM-ddTHH:mm:ss'); event = $Event }
    if ($null -ne $Data) { foreach ($k in $Data.Keys) { $entry[$k] = $Data[$k] } }
    $line = $entry | ConvertTo-Json -Compress -Depth 6
    Add-Content -LiteralPath (Join-Path $dir ((Get-Date).ToString('yyyy-MM-dd') + '.jsonl')) -Value $line -Encoding UTF8
  } catch { }
}

function Get-TapinStateDir {
  $d = Join-Path (Get-TapinProjectRoot) '.trae\hooks\state'
  if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
  return $d
}

function Read-TapinJsonFile {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  try { return (Get-Content -LiteralPath $Path -Raw -Encoding UTF8 | ConvertFrom-Json) } catch { return $null }
}

function Write-TapinJsonFile {
  param([string]$Path, $Data)
  $Data | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $Path -Encoding UTF8
}

function Test-TapinCodePath {
  param([string]$Rel)
  $r = $Rel.Replace('/', '\')
  if ($r -match '^apps\\(?!android\\app\\src\\main\\assets\\public)') { return $true }
  if ($r -match '^packages\\') { return $true }
  if ($r -match '^(js|data|engine|css|tools)\\') { return $true }
  if ($r -eq 'sw.js' -or $r -eq 'index.html') { return $true }
  if ($r -match '^(package\.json|package-lock\.json|tsconfig\.base\.json)$') { return $true }
  return $false
}

function Get-TapinProtectedReason {
  param([string]$Rel)
  $r = $Rel.Replace('/', '\')
  if ($r -match '^apps\\android\\app\\src\\main\\assets\\public\\') {
    return @{ level = 'deny'; reason = '生成物目录由 cap sync 重建，禁止手改（AGENTS.md §D-08）' }
  }
  if ($r -match '^packages\\contracts\\') {
    return @{ level = 'ask'; reason = '跨端冻结契约 v1 只增不改；修改需升 v2 并同步两端契约测试' }
  }
  if ($r -match '^docs\\decisions\\') {
    return @{ level = 'ask'; reason = 'ADR 决策记录是项目决策依据，修改需先经用户确认' }
  }
  if ($r -eq 'AGENTS.md' -or $r -eq 'PROJECT.md') {
    return @{ level = 'ask'; reason = '项目最高规范/项目宪法，修改需用户明确同意' }
  }
  if ($r -eq 'css\tapin-tokens.css') {
    return @{ level = 'ask'; reason = '设计 Token 唯一来源，修改影响全站视觉与动效' }
  }
  if ($r -match '^(css|js|engine|data)\\') {
    return @{ level = 'ask'; reason = '冻结旧运行时行为基线，改动需评估 sync:legacy 全链路' }
  }
  if ($r -match '^apps\\android\\app\\build\.gradle\.kts$' -or $r -match 'AndroidManifest\.xml$') {
    return @{ level = 'ask'; reason = 'Android 构建/权限配置，影响构建产物与隐私面' }
  }
  if ($r -eq '.trae\hooks.json' -or $r -match '^\.trae\\hooks\\') {
    return @{ level = 'ask'; reason = 'Agent 自动化配置，修改会改变 Hook 行为' }
  }
  if ($r -match '^(package\.json|package-lock\.json)$' -or $r -eq 'apps\web\package.json') {
    return @{ level = 'ask'; reason = '依赖清单，新增依赖需用户确认（AGENTS.md §01.2）' }
  }
  return $null
}

function Get-TapinCommandRisk {
  param([string]$Command)
  if ([string]::IsNullOrWhiteSpace($Command)) { return $null }
  if ($Command -match '(?i)\brm\s+-rf\s+(/|~|\*)|format\s+[a-zA-Z]:|del\s+/[sf]') {
    return @{ level = 'deny'; reason = '破坏性命令：可能删除磁盘或根目录数据' }
  }
  if ($Command -match '(?i)git\s+push\s+(--force|-f)\b') {
    return @{ level = 'deny'; reason = '禁止强制推送（安全规范，不得改写远端历史）' }
  }
  if ($Command -match '(?i)git\s+(commit|push|reset\s+--hard|clean\s+-[a-z]*f|rebase\s+-i|filter-branch)') {
    return @{ level = 'ask'; reason = 'Git 写操作需用户明确授权；不得自动提交、推送或改写历史' }
  }
  if ($Command -match '(?i)npm\s+publish|Remove-Item\s+.*-Recurse\s+-Force') {
    return @{ level = 'ask'; reason = '发布或批量删除操作需用户确认' }
  }
  if ($Command -match '(?i)(api[_-]?key|secret|password|token)\s*=\s*[''"]') {
    return @{ level = 'ask'; reason = '命令疑似包含明文密钥，日志与历史会泄露' }
  }
  return $null
}

function Write-TapinPermissionDecision {
  param([string]$Decision, [string]$Reason)
  $payload = @{
    hookSpecificOutput = @{
      hookEventName            = 'PreToolUse'
      permissionDecision       = $Decision
      permissionDecisionReason = $Reason
    }
  }
  $payload | ConvertTo-Json -Compress -Depth 5 | Write-Output
}

function Get-TapinDirtyFiles {
  $dirty = Read-TapinJsonFile (Join-Path (Get-TapinStateDir) 'dirty.json')
  if ($null -eq $dirty -or $null -eq $dirty.files) { return @() }
  return @($dirty.files)
}

function Get-TapinHash {
  param([string]$Text)
  $md5 = [System.Security.Cryptography.MD5]::Create()
  try {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($Text)
    $hash = $md5.ComputeHash($bytes)
    return ([System.BitConverter]::ToString($hash)).Replace('-', '').Substring(0, 12)
  } finally { $md5.Dispose() }
}
