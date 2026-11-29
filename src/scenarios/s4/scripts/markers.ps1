# markers.ps1 — tao hanh vi de kiem chung Kich ban 4 (chay tren endpoint Windows, PowerShell Admin)
# Dung: powershell -ExecutionPolicy Bypass -File markers.ps1

Write-Host "== [1] Danh tinh may =="
hostname
whoami

Write-Host "== [2] Lenh marker (Sysmon Event ID 1) =="
powershell.exe -NoProfile -Command "Write-Output 'SO-LAB-POWERSHELL-MARKER-2026'"

Write-Host "== [3] Payload Base64 =="
$b = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("Write-Output 'SO-LAB-ENCODED-2026'"))
powershell.exe -NoProfile -WindowStyle Hidden -EncodedCommand $b

Write-Host "== [4] Duyet san pham bao mat (Elastic Defend se bat hanh vi nay) =="
Get-CimInstance -Namespace "root\SecurityCenter2" -ClassName AntiVirusProduct | Select-Object displayName, productState

Write-Host "== [5] Ba su kien Sysmon gan nhat =="
Start-Sleep 3
Get-WinEvent -LogName "Microsoft-Windows-Sysmon/Operational" -MaxEvents 3 |
  Format-List TimeCreated, Id, Message
