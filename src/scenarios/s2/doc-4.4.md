# Bản nháp mục 4.4 cho báo cáo (Word): Kịch bản 2 — SSH Authentication Attack

Bổ sung cho chương 4 của báo cáo nhóm. Giữ khung heading: 4.4.1 Mục tiêu, 4.4.2 Ngữ cảnh và Mô hình triển khai, 4.4.3 Quy trình triển khai, 4.4.4 Kết quả và đánh giá. Đánh số 4.4 vì 4.3 đã là Kịch bản 6; đổi lại nếu báo cáo xếp kịch bản theo thứ tự 1→6.

Ảnh dùng: `evidence/s2-01…s2-05` (cắt từ bản ghi màn hình và console của sensor). Phần "Ghi chú cho người duyệt" không đưa vào báo cáo.

Môi trường: lab VMware Workstation (Kali + Metasploitable + Security Onion), khác S1/S5/S6 dùng KVM/libvirt trong repo.

---

## 4.4. Kịch Bản 2: SSH Authentication Attack

*Video demo:* bản quay cục bộ `demo/scenario2_ssh_alerts_final.mp4` (1:53). File `*.mp4` bị `.gitignore` loại nên không nằm trong repo — đưa lên Drive cùng báo cáo như Kịch bản 1.

### 4.4.1. Mục tiêu

Kịch bản mô phỏng giai đoạn dò mật khẩu SSH (password guessing) vào một tài khoản trên máy chủ Linux, kỹ thuật **T1110.001 — Password Guessing** trong MITRE ATT&CK. Kịch bản không khai thác lỗ hổng phần mềm; nó kiểm chứng việc Security Onion phát hiện và điều tra được hành vi xác thực bất thường.

Mục tiêu cụ thể là chứng minh bốn lớp bằng chứng cùng mô tả một lần chạy: alert của Suricata, metadata phiên SSH của Zeek, nhật ký xác thực trên máy mục tiêu, và gói tin trong bộ đệm PCAP.

### 4.4.2. Ngữ cảnh và Mô hình triển khai

#### 4.4.2.1. Ngữ cảnh

Máy tấn công là Kali (`192.168.100.50`, mạng lab VMnet2), máy mục tiêu là Metasploitable 2 (`192.168.100.188`, OpenSSH 4.7p1). Security Onion 3.3.0 chạy standalone, NIC quản lý `192.168.182.10` (VMnet8) và NIC bắt gói `ens224` ở chế độ PROMISC trên VMnet2.

Hydra 9.7 không dùng được với OpenSSH 4.7p1 vì hai bên không thoả thuận được thuật toán MAC (`kex error: no match for method mac algo client->server`); script mô phỏng vì vậy dùng thư viện paramiko.

#### 4.4.2.2. Mô hình triển khai

![Mô hình triển khai Kịch bản 2](../../../assets/architecture-s2-ssh.png)

*Hình 4.4-0: Mô hình triển khai Kịch bản 2 — Security Onion thụ động trên VMnet2 (PROMISC)*

Traffic đi từ Kali sang Metasploitable trên VMnet2; NIC `ens224` của sensor nhận toàn bộ frame trên mạng này nên Zeek và Suricata đọc được mà không cần SPAN/TAP.

#### 4.4.2.3. Mô tả các thành phần

1. Máy tấn công Kali — chạy script dò 6 mật khẩu.
2. Máy mục tiêu Metasploitable 2 — dịch vụ SSH và nhật ký `/var/log/auth.log`.
3. Sensor Security Onion — Zeek, Suricata, bộ đệm PCAP.
4. Giao diện SOC — Alerts và Hunt.

### 4.4.3. Quy trình triển khai

#### 4.4.3.1. Chuẩn bị máy mục tiêu

*[Chèn `evidence/s2-01-authlog-failed.png` — Hình 4.4-1: sáu lần dò mật khẩu thất bại và 12 dòng nhật ký tương ứng]*

Bật SSH và tạo tài khoản kiểm thử `labuser` trên Metasploitable. Tài khoản này chỉ dùng cho lab.

#### 4.4.3.2. Thực hiện dò mật khẩu

Script gửi 6 mật khẩu sai liên tiếp, cách nhau khoảng 3 giây, tương ứng hành vi dò mật khẩu tự động.

#### 4.4.3.3. Đọc nhật ký trên máy mục tiêu

Kết quả: **6 dòng** `Failed password for labuser from 192.168.100.50`, xen kẽ **6 dòng** `pam_unix(sshd:auth): authentication failure`, trong khoảng 00:43:45–00:43:59 (giờ máy mục tiêu, UTC−5).

#### 4.4.3.4. Kiểm tra trên SOC

*[Chèn `evidence/s2-02-soc-alerts.png` — Hình 4.4-2: giao diện Alerts; `evidence/s2-03-soc-hunt-ssh.png` — Hình 4.4-3: Hunt theo rule SSH]*

Mục Alerts có rule **ET SCAN Potential SSH Scan** (sid **2001219**, mức medium, category Attempted Information Leak). Hunt với `event.dataset:suricata.alert AND rule.name:*SSH*` trả về **18** alert.

#### 4.4.3.5. Lấy lại gói tin trong PCAP

*[Chèn `evidence/s2-04-zeek-ssh.png` — Hình 4.4-4: zeek.ssh; `evidence/s2-05-pcap-banner.png` — Hình 4.4-5: pcap chỉ lộ banner]*

Bộ đệm PCAP của Suricata (`/nsm/suripcap`) chứa **2.395 gói** của phiên SSH; chỉ đọc được banner `SSH-2.0-OpenSSH_4.7p1 Debian-8ubuntu1`, và **không** có chuỗi mật khẩu nào.

### 4.4.4. Kết quả và đánh giá

| Lớp bằng chứng | Nội dung | Giá trị điều tra |
|---|---|---|
| Alert (Suricata) | ET SCAN Potential SSH Scan, sid 2001219, medium | phát hiện sớm, không cần đọc log |
| Metadata (Zeek) | 7 phiên SSH / 3 phút từ 192.168.100.50 | quy mô và thời điểm |
| Host (auth.log) | 6 cặp dòng thất bại, 00:43:45–00:43:59 | tài khoản bị dò và kết quả |
| Packet (PCAP) | 2.395 gói, chỉ banner, 0 chuỗi mật khẩu | chứng minh phiên đã mã hoá |

Đánh giá: alert cho biết *có* brute force, Zeek cho biết *quy mô*, chỉ nhật ký trên máy mới trả lời *tài khoản nào và kết quả ra sao*. Bản thân PCAP không trả lời được câu hỏi đó vì toàn bộ phiên đã mã hoá — đây chính là lý do Kịch bản 4 bổ sung telemetry trên endpoint.

## Ghi chú cho người duyệt (không đưa vào báo cáo)

- Ảnh console cắt từ bản ghi màn hình; ảnh SOC là ảnh chụp giao diện thật.
- Số liệu lấy từ lần chạy 2026-11-29 08:43Z (14:43 giờ VN).
- Nếu báo cáo chèn hình theo thứ tự khác, đánh lại số Hình 4.4-n cho khớp.
