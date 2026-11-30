@echo off
powershell.exe -NoProfile -Command "Unregister-ScheduledTask -TaskName 'WordAtlasLogon' -Confirm:$false -ErrorAction SilentlyContinue"
schtasks /Delete /TN "WordAtlasDev" /F
echo If the line above says Access is denied, re-run this file as administrator to remove the old SYSTEM task.
pause
