# Register the Word Atlas dev server to start at logon for the CURRENT user.
# No administrator rights needed. Safe to re-run (idempotent).
$script = Join-Path $PSScriptRoot "serve-background.ps1"
$task = "WordAtlasLogon"
$me = "$env:USERDOMAIN\$env:USERNAME"

if (-not (Test-Path $script)) {
  Write-Host "Launcher not found: $script"
  exit 1
}

$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File $script"
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $me
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero)
$principal = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Write-Host "Registered task '$task' for $me (at logon, battery allowed)."

Start-ScheduledTask -TaskName $task
Start-Sleep -Seconds 5
$info = Get-ScheduledTask -TaskName $task | Get-ScheduledTaskInfo
Write-Host "LastRunTime=$($info.LastRunTime) LastTaskResult=$($info.LastTaskResult)"
Write-Host "Heartbeat log: $(Join-Path (Split-Path -Parent $PSScriptRoot) 'logs\autostart.log')"
Write-Host "Site: http://localhost:5188"
