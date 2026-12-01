﻿﻿﻿# Notification：仅记录通知事件，不改变行为
param()
$ErrorActionPreference = 'Continue'
. (Join-Path $PSScriptRoot '_common.ps1')

if ($env:TAPIN_HOOK_DEPTH -and [int]$env:TAPIN_HOOK_DEPTH -ge 2) { exit 0 }
$env:TAPIN_HOOK_DEPTH = '1'

$hookInput = Read-TapinHookInput
Write-TapinLog 'Notification' @{
  sessionId = [string](Get-TapinValue $hookInput @('session_id', 'sessionId'))
  message   = [string](Get-TapinValue $hookInput @('message', 'notification', 'title'))
}
exit 0
