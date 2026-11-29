# Bản nháp mục 4.6 cho báo cáo (Word): Kịch bản 4 — Endpoint Windows với Sysmon và Elastic Defend

Bổ sung chương 4. Khung heading: 4.6.1 Mục tiêu, 4.6.2 Ngữ cảnh và Mô hình triển khai, 4.6.3 Quy trình triển khai, 4.6.4 Kết quả và đánh giá. Đánh số 4.6 vì 4.3 là Kịch bản 6, 4.4 là Kịch bản 2, 4.5 là Kịch bản 3.

Ảnh dùng: `evidence/s4-01…s4-06`. Phần "Ghi chú cho người duyệt" không đưa vào báo cáo.

---

## 4.6. Kịch Bản 4: Endpoint Windows với Sysmon và Elastic Defend

*Video demo:* bản quay cục bộ `demo/scenario4_windows_sysmon_final.mp4` (0:51). File `*.mp4` bị `.gitignore` loại nên không nằm trong repo — đưa lên Drive cùng báo cáo như Kịch bản 1.

### 4.6.1. Mục tiêu

Kịch bản bổ sung lớp telemetry trên máy trạm — thứ mà cảm biến mạng không có. Máy Windows 10 được cài Elastic Agent và Sysmon, ghi lại tiến trình cùng **command line** của lệnh chạy trên máy; Elastic Defend (EDR) độc lập đánh giá hành vi và tự sinh alert.

Kỹ thuật ATT&CK: **T1059.001 — Command and Scripting Interpreter: PowerShell**, **T1140 — Deobfuscate/Decode Files or Information**, **T1027 — Obfuscated Files or Information**, **T1082 — System Information Discovery**.

### 4.6.2. Ngữ cảnh và Mô hình triển khai

#### 4.6.2.1. Ngữ cảnh

Máy endpoint là **DESKTOP-A0IFTCS** (`192.168.182.130`, cùng dải quản lý với sensor). Agent 9.4.5 enroll vào Fleet Server của Security Onion (`8220`) với policy `endpoints-initial`; dữ liệu đẩy về Elasticsearch (`9200`). Hai lớp phát hiện chạy song song trên cùng một máy: Sysmon ghi sự kiện, Elastic Defend đánh giá hành vi.

#### 4.6.2.2. Mô hình triển khai

![Mô hình triển khai Kịch bản 4](../../../assets/architecture-s4-endpoint.png)

*Hình 4.6-0: Mô hình triển khai Kịch bản 4 — Endpoint Windows 10, Sysmon + Elastic Defend qua Elastic Agent*

*[Chèn `evidence/s4-06-fleet-agent.png` — Hình 4.6-1: agent đã enroll, policy bật các kênh winlog]*

Policy bật sáu kênh winlog: `sysmon_operational`, `powershell_operational`, `security`, `system`, `application`, `forwarded`.

#### 4.6.2.3. Mô tả các thành phần

1. Endpoint Windows 10 — Sysmon + Elastic Agent + Elastic Defend.
2. Fleet Server trên Security Onion — quản lý policy và cấu hình.
3. Elasticsearch — lưu `logs-windows.*` và `logs-endpoint.*`.
4. SOC — Hunt và Alerts.

### 4.6.3. Quy trình triển khai

#### 4.6.3.1. Đưa endpoint vào giám sát

Cài Elastic Agent và enroll vào Fleet; cài Sysmon với cấu hình ghi toàn bộ sự kiện, sau đó khởi động lại agent để nó mở kênh `Microsoft-Windows-Sysmon/Operational`. Với CA tự ký của Security Onion, cần nạp CA vào trust store của máy và trỏ hostname nội bộ về địa chỉ sensor — nếu thiếu bước này agent vẫn báo "online" nhưng không gửi được dữ liệu.

#### 4.6.3.2. Tạo hành vi trên endpoint

*[Chèn `evidence/s4-01-marker.png` — Hình 4.6-2: lệnh marker chạy trong PowerShell]*

Chạy `powershell.exe -NoProfile -Command "Write-Output 'SO-LAB-POWERSHELL-MARKER-2026'"` và một payload Base64 để kiểm tra việc ghi nhận dòng lệnh.

#### 4.6.3.3. Kiểm tra Sysmon trên máy

*[Chèn `evidence/s4-02-sysmon-event1.png` — Hình 4.6-3: Sysmon Event ID 1 với UtcTime, user, parent, hash]*

#### 4.6.3.4. Hunt trên SOC

*[Chèn `evidence/s4-03-hunt-soc.png` — Hình 4.6-4: Hunt `event.code:1` lọc command line marker]*

#### 4.6.3.5. Hành vi bị EDR phát hiện

*[Chèn `evidence/s4-05-av-command.png` — Hình 4.6-5: lệnh Get-CimInstance duyệt sản phẩm bảo mật; `evidence/s4-04-edr-toast.png` — Hình 4.6-6: alert của Elastic Security]*

Đây là **hành vi khác**, không phải lệnh marker: khi tiến trình duyệt danh sách sản phẩm bảo mật, Elastic Defend bắn alert *Malicious Behavior Prevention: Suspicious Security Product Enumeration* (`event.action: rule_detection`) mà không cần viết rule.

### 4.6.4. Kết quả và đánh giá

| Hạng mục | Giá trị |
|---|---|
| Agent | DESKTOP-A0IFTCS · 192.168.182.130 · 9.4.5 · policy endpoints-initial |
| Telemetry 90 phút | 1.004 sự kiện Sysmon `event.code:1` · 1.590 process event của Defend · 2 alert EDR |
| Sysmon Event ID 1 (marker) | UtcTime 2026-11-29 08:30:39.666Z · user `windows` · parent `powershell.exe` · SHA256 `9785001b0dcf…c217c7a3` |
| Hunt trên SOC | `event.code:1 AND process.command_line:*SO-LAB-POWERSHELL*` → 1 kết quả |
| Alert EDR | Suspicious Security Product Enumeration, 08:57:13Z và 09:12:14Z |

Đánh giá: Sysmon trả lời *chạy cái gì, bằng command line nào, tiến trình cha là gì*; Elastic Defend trả lời *hành vi đó có đáng ngờ không*. Hai lớp bổ sung nhau, và cả hai đều không thể thay thế bằng phân tích gói tin — vì hành vi diễn ra hoàn toàn trong máy.

## Ghi chú cho người duyệt (không đưa vào báo cáo)

- Ảnh PowerShel/Sysmon cắt từ bản ghi màn hình của máy endpoint; ảnh Hunt và Fleet là ảnh chụp giao diện SOC.
- Số liệu từ lần chạy 2026-11-29 (08:30–09:12 UTC).
- Kịch bản chạy trên VMware Workstation, khác S1/S5/S6 dùng KVM/libvirt.
