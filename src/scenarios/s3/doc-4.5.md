# Bản nháp mục 4.5 cho báo cáo (Word): Kịch bản 3 — Phát hiện tấn công web bằng signature

Bổ sung chương 4. Khung heading: 4.5.1 Mục tiêu, 4.5.2 Ngữ cảnh và Mô hình triển khai, 4.5.3 Quy trình triển khai, 4.5.4 Kết quả và đánh giá. Đánh số 4.5 vì 4.3 là Kịch bản 6 và 4.4 là Kịch bản 2.

Ảnh dùng: `evidence/s3-01…s3-05`. Phần "Ghi chú cho người duyệt" không đưa vào báo cáo.

---

## 4.5. Kịch Bản 3: Phát hiện tấn công web bằng signature

*Video demo:* bản quay cục bộ `demo/scenario3_web_alerts_final.mp4` (1:59). File `*.mp4` bị `.gitignore` loại nên không nằm trong repo — đưa lên Drive cùng báo cáo như Kịch bản 1.

### 4.5.1. Mục tiêu

Kịch bản kiểm chứng năng lực phát hiện tự động của sensor: gửi các request web mang dấu hiệu dò quét tới một máy chủ Apache, rồi chứng minh chuỗi **alert → Hunt → gói tin gốc**. Kỹ thuật ATT&CK: **T1595.002 — Active Scanning: Vulnerability Scanning** (thăm dò) và **T1190 — Exploit Public-Facing Application** (thử khai thác Log4j).

Đây là kịch bản duy nhất trong ba kịch bản 2–4 có alert tự động, nên nó là bằng chứng cho phần detection của báo cáo.

### 4.5.2. Ngữ cảnh và Mô hình triển khai

#### 4.5.2.1. Ngữ cảnh

Kali (`192.168.100.50`) gửi request tới Apache 2.2.8 trên Metasploitable (`192.168.100.188`:80). Sensor Security Onion đọc traffic trên VMnet2 và đối chiếu với bộ rule Emerging Threats đang bật (**52.821 rule**, không cần viết custom rule — Security Onion 3.3 đã bỏ công cụ `so-rule`).

#### 4.5.2.2. Mô hình triển khai

![Mô hình triển khai Kịch bản 3](../../../assets/architecture-s3-web.png)

*Hình 4.5-0: Mô hình triển khai Kịch bản 3 — Web attack detection bằng rule ET trên VMnet2*

Bốn nhóm request tương ứng bốn nhóm rule: path traversal (`/etc/passwd`), truy cập file nhạy cảm (`.env`, `.git/config`, `phpinfo`), giả User-Agent sqlmap, và payload JNDI của Log4j gửi trong cả header lẫn URI.

#### 4.5.2.3. Mô tả các thành phần

1. Kali — gửi request vô hại nhưng khớp signature.
2. Apache trên Metasploitable — trả 400/404/200, không bị khai thác.
3. Suricata — khớp rule ET và ghi alert kèm request gốc.
4. Bộ đệm PCAP của Suricata — lưu gói tin để đối chiếu.
5. SOC — Alerts và Hunt.

### 4.5.3. Quy trình triển khai

#### 4.5.3.1. Gửi nhóm request dò quét

*[Chèn `evidence/s3-01-request-groups.png` — Hình 4.5-1: bốn nhóm request và mã trả về]*

Toàn bộ request đều vô hại với máy chủ: path traversal trả 400, `.env` và `.git/config` trả 404, `phpinfo.php` trả 200, request sqlmap và Log4j trả 200.

#### 4.5.3.2. Xem alert trên SOC

*[Chèn `evidence/s3-02-soc-alerts.png` — Hình 4.5-2: giao diện Alerts, 60 alert / 15 nhóm]*

Trong 10 phút quanh lần chạy có **20 alert** mức medium trở lên cho đích `192.168.100.188`.

#### 4.5.3.3. Hunt theo rule

*[Chèn `evidence/s3-03-soc-hunt-log4j.png` — Hình 4.5-3: Hunt `rule.name:*log4j*` trả 14 alert]*

#### 4.5.3.4. Đọc chi tiết alert

*[Chèn `evidence/s3-04-alert-payload.png` — Hình 4.5-4: rule, severity, category và request HTTP gốc]*

#### 4.5.3.5. Lấy lại gói tin

*[Chèn `evidence/s3-05-pcap-jndi.png` — Hình 4.5-5: payload JNDI trong bộ đệm PCAP]*

### 4.5.4. Kết quả và đánh giá

| Rule (Emerging Threats) | Mức | Category | Số alert |
|---|---|---|---|
| ET EXPLOIT Apache log4j RCE Attempt (http ldap) — CVE-2021-44228, sid 2034647 | high | Attempted Administrator Privilege Gain | 1 |
| ET EXPLOIT Apache log4j RCE Attempt (tcp ldap) | medium | Attempted Administrator Privilege Gain | 1 |
| ET EXPLOIT Apache log4j RCE Attempt — lower/upper TCP Bypass M2 | medium | Attempted Administrator Privilege Gain | 1 |
| ET WEB_SERVER /etc/passwd Detected in URI — sid 2049400 | medium | Attempted Information Leak | 2 |
| ET SCAN Sqlmap SQL Injection Scan | medium | Web Application Attack | 2 |
| ET WEB_SERVER WEB-PHP phpinfo access | medium | Attempted Information Leak | 1 |

Điểm mạnh: alert lưu nguyên trường `network.data.decoded` — request HTTP đầy đủ, gồm cả User-Agent chứa payload JNDI — nên analyst thấy nội dung tấn công ngay trong alert, không cần mở PCAP. Chuỗi bằng chứng khép kín ở ba lớp: alert (rule, sid, severity) → Hunt (lọc và đếm) → packet (payload gốc trong bộ đệm Suricata, 637 gói của phiên).

## Ghi chú cho người duyệt (không đưa vào báo cáo)

- Ảnh console cắt từ bản ghi màn hình; ảnh Alerts/Hunt là ảnh chụp giao diện SOC thật.
- Số liệu từ lần chạy 2026-11-29 (14:59–15:00 giờ VN).
- Nếu báo cáo cần bảng ATT&CK, dùng T1595.002 + T1190 như trên.
