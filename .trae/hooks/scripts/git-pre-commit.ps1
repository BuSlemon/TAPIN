﻿﻿﻿# Git pre-commit：敏感信息 / 调试残留 / 大文件 / 提交范围检查
# 只检查并阻断，不修改任何文件，不自动提交。
$ErrorActionPreference = 'Continue'
. (Join-Path $PSScriptRoot '_common.ps1')

$root = Get-TapinProjectRoot
Push-Location -LiteralPath $root
$blocking = New-Object System.Collections.ArrayList
$warnings = New-Object System.Collections.ArrayList

try {
  $staged = @(& git diff --cached --name-only --diff-filter=ACMR 2>$null)
  if ($LASTEXITCODE -ne 0) {
    Write-Output '[TAPIN pre-commit] 无法读取暂存区（非 Git 仓库？），跳过检查。'
    exit 0
  }
  $staged = @($staged | Where-Object { $_ })
  if ($staged.Count -eq 0) { exit 0 }

  if ($staged.Count -gt 80) {
    [void]$warnings.Add("暂存文件 $($staged.Count) 个，提交范围可能过大，请确认是否包含无关改动")
  }

  $secretPatterns = @(
    '-----BEGIN [A-Z ]*PRIVATE KEY-----',
    'AKIA[0-9A-Z]{16}',
    'sk-[A-Za-z0-9]{20,}',
    '(?i)(api[_-]?key|client[_-]?secret|access[_-]?token|password)\s*[:=]\s*[''"][^''"]{8,}'
  )

  foreach ($f in $staged) {
    $rel = $f.Replace('/', '\')

    if ($rel -match '(^|\\)(\.env|\.env\.local|keystore\.properties)$') {
      [void]$blocking.Add("$f：疑似密钥/环境配置文件，禁止提交")
    }
    if ($rel -match '^apps\\android\\app\\src\\main\\assets\\public\\') {
      [void]$blocking.Add("$f：cap sync 生成物，禁止提交（已在 .gitignore）")
    }
    if ($rel -match '^docs\\decisions\\' -or $rel -eq 'AGENTS.md' -or $rel -eq 'PROJECT.md' -or $rel -match '^packages\\contracts\\' -or $rel -eq 'css\tapin-tokens.css') {
      [void]$warnings.Add("$f：受保护文件（规范/契约/Token），确认已获用户同意")
    }

    $full = Join-Path $root $rel
    if (Test-Path -LiteralPath $full) {
      $size = (Get-Item -LiteralPath $full).Length
      if ($size -gt 2097152) { [void]$blocking.Add("$f：文件 $([math]::Round($size/1MB,2))MB 超过 2MB 限制") }
    }

    if ($rel -match '\.(ts|tsx|js|jsx|mjs|cjs|kt|kts)$') {
      $diff = @(& git diff --cached -U0 -- $f 2>$null)
      if ($LASTEXITCODE -eq 0) {
        foreach ($line in $diff) {
          if (-not $line.StartsWith('+') -or $line.StartsWith('+++')) { continue }
          foreach ($pat in $secretPatterns) {
            if ($line -match $pat) { [void]$blocking.Add("$f：疑似敏感信息 -> $($line.Trim())"); break }
          }
          $isComment = $line -match '^\+\s*(//|\*|#)'
          if (-not $isComment -and $line -match '(^|[^\w$])debugger\s*;') { [void]$blocking.Add("$f：残留 debugger;") }
          if ($line -match '\.only\s*\(') { [void]$blocking.Add("$f：测试聚焦 .only( 未移除") }
        }
      }
    }
  }

  Write-TapinLog 'GitPreCommit' @{
    staged   = (@($staged) -join ';')
    blocking = (@($blocking) -join ';')
    warnings = (@($warnings) -join ';')
  }

  if ($warnings.Count -gt 0) {
    Write-Output '[TAPIN pre-commit] 提示：'
    $warnings | ForEach-Object { Write-Output "  - $_" }
  }
  if ($blocking.Count -gt 0) {
    Write-Output '[TAPIN pre-commit] 阻断提交：'
    $blocking | ForEach-Object { Write-Output "  - $_" }
    Write-Output '请修复后重新暂存；本检查不会自动修改文件。'
    exit 1
  }
  Write-Output "[TAPIN pre-commit] 通过（$($staged.Count) 个文件）"
  exit 0
} finally {
  Pop-Location
}
