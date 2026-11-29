$ErrorActionPreference = "Continue"
$hosts = "C:\Windows\System32\drivers\etc\hosts"

Write-Host "=== [1/5] Them 192.168.182.10 shyonion vao hosts ==="
if (Select-String -Path $hosts -Pattern "shyonion" -Quiet) {
    Write-Host "  da co entry, bo qua"
} else {
    [System.IO.File]::AppendAllText($hosts, [char]13 + [char]10 + "192.168.182.10    shyonion" + [char]13 + [char]10)
    Write-Host "  da them: 192.168.182.10 shyonion"
}

Write-Host "=== [2/5] Nap CA cua Security Onion vao Root store ==="
iwr "http://192.168.182.60:8080/so-ca.crt" -OutFile "C:\so-ca.crt" -UseBasicParsing
Import-Certificate -FilePath "C:\so-ca.crt" -CertStoreLocation Cert:\LocalMachine\Root | Out-Null
Write-Host "  CA da nap"

Write-Host "=== [3/5] Kiem tra ket noi toi shyonion:9200 ==="
$r = Test-NetConnection -ComputerName shyonion -Port 9200 -WarningAction SilentlyContinue
Write-Host ("  resolve: " + $r.RemoteAddress + "  tcp9200: " + $r.TcpTestSucceeded)

Write-Host "=== [4/5] Restart elastic-agent ==="
Restart-Service elastic-agent
Start-Sleep 30
& "C:\Program Files\Elastic\Agent\elastic-agent.exe" status

Write-Host "=== [5/5] 10 dong log loi gan nhat ==="
Get-ChildItem "C:\Program Files\Elastic\Agent\data\elastic-agent-*\logs\elastic-agent-*.ndjson" -ErrorAction SilentlyContinue |
  ForEach-Object { Get-Content $_.FullName -Tail 600 } |
  Select-String -Pattern "error|fail|x509|no such host|winlog|sysmon" | Select-Object -Last 10 |
  ForEach-Object { $_.Line.Substring(0, [Math]::Min(200, $_.Line.Length)) }
Write-Host "=== XONG ==="
