# Endpoint Windows: Sysmon + Elastic Defend

Máy Windows 10 được giám sát bằng Sysmon và Elastic Defend, chứng minh telemetry tiến trình và phát hiện hành vi.

- Kỹ thuật ATT&CK: **T1059.001 (PowerShell)**, **T1140**, **T1027**, **T1082**.
- Câu hỏi cần trả lời: *Tiến trình nào chạy? Command line gì? Ai chạy? EDR có bắt hành vi không?*

## Môi trường

```text
Windows 10 (DESKTOP-A0IFTCS, 192.168.182.130)
  ├── Sysmon 64-bit  → logs-windows.sysmon_operational
  ├── Elastic Agent 9.4.5 → Fleet 192.168.182.10:8220
  └── Elastic Defend → logs-endpoint.events.*, logs-endpoint.alerts
```

## Chuẩn bị endpoint

1. Thêm bản ghi `192.168.182.10 shyonion` vào `C:\Windows\System32\drivers\etc\hosts` (policy đẩy dữ liệu bằng hostname).
2. Nạp CA của Security Onion vào `LocalMachine\Root`.
3. Cài Elastic Agent với `--url=https://192.168.182.10:8220 --insecure --non-interactive`.
4. Cài Sysmon, sau đó `Restart-Service elastic-agent`.

Script tham khảo: `scripts/fix-s4.ps1` (kiểm tra hosts, CA, cổng 9200, restart agent, in status).

## Tạo hành vi

*[Chèn `scripts/markers.ps1` vào phụ lục hoặc dùng trực tiếp]*

```powershell
powershell.exe -NoProfile -Command "Write-Output 'SO-LAB-POWERSHELL-MARKER-2026'"
$b = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("Write-Output 'SO-LAB-ENCODED-2026'"))
powershell.exe -NoProfile -WindowStyle Hidden -EncodedCommand $b
Get-CimInstance -Namespace "root\SecurityCenter2" -ClassName AntiVirusProduct
```

## Bằng chứng

| Nguồn | Nội dung | Trạng thái |
|---|---|---|
| Sysmon `event.code:1` | 1.004 sự kiện; marker có command line + SHA256 | đã kiểm chứng |
| Elastic Defend | 1.590 process event; 2 alert *Suspicious Security Product Enumeration* | đã kiểm chứng |
| Hunt SOC | `event.code:1 AND process.command_line:*SO-LAB-POWERSHELL*` → 1 | đã kiểm chứng |
| Fleet | agent online, 6 kênh winlog bật | đã kiểm chứng |

Ảnh: `evidence/s4-01…06`. Tài liệu Word: `doc-4.6.md`. Truy vấn: `scripts/s4-queries.sh`.

## Lưu ý khi điều tra

Cùng một hành vi có thể nằm ở ba nơi khác nhau:

| Nơi lưu | Chứa gì | Khi nào có |
|---|---|---|
| `logs-windows.sysmon_operational` | `event.code:1` — tiến trình mới | chỉ khi có process mới |
| `logs-windows.powershell_operational` | `event.code:4104` — nội dung script block | khi Script Block Logging bật |
| `logs-endpoint.alerts` | alert EDR (`event.action: rule_detection`) | khi khớp rule của Defend |

Lệnh gõ trong cửa sổ PowerShell đang mở **không** sinh Sysmon Event ID 1 — đó là lý do phải tìm thêm ở kênh 4104.

## Việc còn treo

- Chưa tạo case trong SOC cho alert EDR.
