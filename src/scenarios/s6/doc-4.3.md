# Bản nháp mục 4.3 cho báo cáo (Word): Kịch bản 6 — Host Visibility (container + Elastic Agent)

Dành để dán vào `NT204.P21.ANTT_G12-A32-SecurityOnion.docx` như mục **4.3**, ngay sau mục 4.2 và trước Chương 6. Nội dung bám theo `simple.md` (bản gọn: một chuỗi bí mật, hai lớp quan sát) và video demo của nhóm.

Ảnh trong `evidence/`: sơ đồ (`s6-01`, `s6-02`, cắt từ slide `s6-slide-simple.pdf`), ảnh SOC chụp lại ngày 23/11/2026 (`s6-03`, `s6-05` đến `s6-09`), ảnh terminal dựng lại từ lệnh chạy thật cùng ngày (`s6-04`, `s6-10`, `s6-11`). Số trong tên file trùng với số hình `Hình 4.3-n`. Phần "Ghi chú cho người duyệt" ở cuối không đưa vào báo cáo.

---

## 4.3. Kịch Bản 6: Host Visibility (Container + Elastic Agent)

*Xem Video Demo tại:* https://drive.google.com/drive/folders/1acT_YeJQ_of-htzI5UJWdpjkwxtjT6Bo?hl=vi

### 4.3.1. Mục tiêu

Kịch bản này cho thấy giới hạn của việc chỉ nhìn từ mạng. Một người dùng hợp lệ đăng nhập SSH bằng khóa công khai vào một máy chủ (kỹ thuật minh họa: **T1078 — Valid Accounts**). Phiên SSH được mã hóa, nên cảm biến mạng của Security Onion (Zeek, PCAP) chỉ thấy *có một kết nối*, còn Elastic Agent chạy trên chính máy chủ thì biết *ai đăng nhập, bằng cách nào, có thành công không*.

Để dễ kiểm chứng, ta gửi một **chuỗi bí mật** `SO-LAB-S6-SECRET-42` qua phiên SSH: máy đích nhận được nguyên vẹn, nhưng bắt gói trên đường truyền thì không tìm thấy chuỗi đó vì đã bị mã hóa. Kịch bản trả lời các câu hỏi:

- Cùng một phiên SSH, lớp mạng thấy gì và lớp host thấy gì?
- Chuỗi bí mật có đọc được trên đường truyền không, và vì sao?
- Hai lớp được nối với nhau bằng thông tin nào?

Khác Kịch bản 2 (nhiều lần đăng nhập thất bại, brute force), ở đây chỉ có **một đăng nhập thành công** để đặt hai góc nhìn cạnh nhau cho cùng một sự kiện.

### 4.3.2. Ngữ cảnh và Mô hình triển khai

#### 4.3.2.1. Ngữ cảnh

Zeek và PCAP rất mạnh về metadata kết nối nhưng không thể đọc nội dung đã mã hóa, và cũng không biết tài khoản nào đã đăng nhập. Muốn biết điều đó phải có dữ liệu từ bên trong máy chủ, ví dụ nhật ký `auth.log`. Elastic Agent đọc nhật ký này và gửi về Security Onion qua Fleet. Kịch bản dùng lại lab inline của Kịch bản 5 (mục 4.2) và thêm một container `sshhost` làm máy chủ cần quan sát.

#### 4.3.2.2. Mô hình triển khai

*[Chèn hình `evidence/s6-01-topology.png`, đặt chú thích: Hình 4.3-1 — Mô hình triển khai Kịch bản 6: dữ liệu qua sensor, log qua Fleet]*

Container `attacker` (`10.10.0.10`) SSH tới `sshhost` (`10.10.0.30`). Gói tin đi qua `br-inline` trong máy ảo Security Onion và được sao chép sang `bond0` cho Zeek và PCAP: đây là **Network view**. Trên `sshhost`, Elastic Agent đọc `auth.log` và gửi log về Fleet và Logstash của Security Onion rồi vào SOC: đây là **Host view**.

`sshhost` có **hai card mạng**: `eth1` là đường dữ liệu, đi xuyên qua sensor; `eth2` (`192.168.122.30`, mạng `virbr0`) chỉ dành cho agent nói chuyện với Fleet (cổng 8220) và Logstash (cổng 5055). Như hệ thống thật, mạng quản lý tách khỏi mạng dữ liệu, nên log của agent không làm bẩn Network view.

#### 4.3.2.3. Mô tả các thành phần

*[Chèn hình `evidence/s6-02-two-views.png`, chú thích: Hình 4.3-2 — Cùng một phiên SSH, hai lớp quan sát trả lời hai câu hỏi khác nhau]*

| Thành phần | Vai trò |
|---|---|
| `attacker` (`10.10.0.10`) | Máy khách SSH, đăng nhập bằng khóa ed25519, không mật khẩu |
| `sshhost` (`10.10.0.30`) | Máy chủ: Ubuntu 22.04, `sshd` ghi log chi tiết vào `auth.log`, `rsyslog`, Elastic Agent 9.4.8 |
| Sensor trong Security Onion | `br-inline` → mirror → `bond0` → Zeek, Suricata, PCAP (Network view) |
| Elastic Agent → Fleet → SOC | Đọc `auth.log`, gửi dataset `system.auth` (Host view) |

### 4.3.3. Quy trình triển khai

#### 4.3.3.1. Cấu hình phần cứng và phần mềm

Dùng lại máy chủ vật lý, máy ảo Security Onion 3.4.0 (STANDALONE) và lab container của mục 4.2. Phần riêng của kịch bản này:

| Thành phần | Cấu hình |
|---|---|
| Container `sshhost` | Image Ubuntu 22.04 với `openssh-server`, `rsyslog`; user `demo` đăng nhập bằng khóa |
| Elastic Agent | Phiên bản 9.4.8, lấy từ chính Security Onion (thư mục artifact của Fleet), nên không cần Internet |
| Chế độ chạy agent | `container` (không có systemd), enroll vào policy `endpoints-initial` bằng token của Fleet; dùng `--insecure` vì chứng chỉ tự ký |

Lưu ý khi chọn hệ điều hành cho `sshhost`: policy System của Security Onion coi Debian 12 và 13 là máy dùng `journald` nên **bỏ qua** tệp `/var/log/auth.log`, khiến không có `system.auth`. Vì vậy dùng Ubuntu 22.04.

#### 4.3.3.2. Cấu hình mạng

| Card trong `sshhost` | Địa chỉ | Mạng | Vai trò |
|---|---|---|---|
| `eth1` | `10.10.0.30/24` (MAC trong VM `52:54:00:5a:00:30`) | `br-sshhost` → `br-inline` | Đường dữ liệu, đi qua sensor |
| `eth2` | `192.168.122.30/24` | `virbr0` | Đường quản lý, chỉ cho agent tới Fleet và Logstash |

Security Onion mặc định chặn các host lạ, nên ta cho phép `192.168.122.30` vào nhóm `elastic_agent_endpoint`:

```bash
sudo so-firewall includehost elastic_agent_endpoint 192.168.122.30 --apply
```

#### 4.3.3.3. Thiết lập `sshhost` và Elastic Agent

Ta thiết lập các thành phần sau:

- Container `sshhost` chạy `--network none`, nối hai card: `eth1` vào bridge `br-sshhost` (card thứ năm của máy ảo Security Onion, được gom vào `br-inline` giống bốn card của mục 4.2) và `eth2` vào `virbr0`. Tắt checksum offload trên `eth1` như ở mục 4.2.
- Bộ cài Elastic Agent và token enroll lấy từ Security Onion; agent chạy ở chế độ `container` và enroll vào Fleet.

Kiểm tra trước khi thực hiện kịch bản: Fleet trả mã `200`, đường dữ liệu thông, và agent ở trạng thái Healthy.

```bash
docker exec sshhost curl -sk -o /dev/null -w '%{http_code}\n' https://192.168.122.10:8220/api/status
docker exec attacker ping -c 2 10.10.0.30
```

Trong Kibana, mở **Fleet → Agents**, lọc `status:online`: agent `sshhost` phải ở trạng thái **Healthy** (Hình 4.3-3).

*[Chèn hình `evidence/s6-03-fleet-agent.jpg`, Hình 4.3-3 — Agent `sshhost` Healthy trong Fleet, policy `endpoints-initial`]*

Các dòng `sshhost` ở trạng thái Offline trong danh sách đầy đủ là các lần enroll cũ khi thử nghiệm, không ảnh hưởng kết quả.

#### 4.3.3.4. Gửi chuỗi bí mật qua SSH

Từ host, cho `attacker` SSH vào `sshhost`, ghi chuỗi bí mật vào tệp `/tmp/proof` trên máy đích, rồi giữ phiên mở khoảng 25 giây để agent kịp đọc `auth.log`:

```bash
docker exec attacker ssh -i /root/.ssh/id_ed25519 -o StrictHostKeyChecking=no \
    -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR demo@10.10.0.30 \
    'echo SO-LAB-S6-SECRET-42 > /tmp/proof; id; sleep 25'
docker exec sshhost cat /tmp/proof
```

Kết quả: phiên chạy từ 13:47:06 đến 13:47:32 ngày 23/11/2026, `id` trả `uid=1000(demo)`, và `cat /tmp/proof` trên `sshhost` in ra đúng `SO-LAB-S6-SECRET-42`: bí mật đã tới nơi nguyên vẹn (Hình 4.3-4).

*[Chèn hình `evidence/s6-04-ssh-secret.png`, Hình 4.3-4 — Phiên SSH mang chuỗi bí mật và tệp `/tmp/proof` trên máy đích]*

#### 4.3.3.5. Dọn dẹp

Sau demo, ta xóa tệp `/tmp/proof` trên `sshhost` và các tệp PCAP tạm trong `attacker`. Có thể dừng agent hoặc giữ nguyên để dùng lại; không xóa cấu hình lab của mục 4.2.

### 4.3.4. Kết quả và đánh giá

Các truy vấn dưới đây chạy trong **Hunt** (khoảng thời gian *Last 1 hours*, không dùng truy vấn mặc định vì nó chỉ hiển thị log của Elastic Agent). Kết quả thu ngày 23/11/2026 trên Security Onion 3.4.0.

**Host view: ai đăng nhập, bằng cách nào.**

```text
event.dataset:"system.auth" AND host.name:"sshhost" AND event.action:"ssh_login"
```

Hunt trả đúng **1 sự kiện** lúc 13:47:06 (+07:00) với `agent.name: sshhost`, `user.name: demo`, `source.ip: 10.10.0.10`, `source.port: 34904`, `event.outcome: success`, `system.auth.ssh.method: publickey` và `system.auth.ssh.signature` bắt đầu bằng `ED25519 SHA256:` (Hình 4.3-5). Dữ liệu này do Elastic Agent trên máy đích gửi về, trả lời đúng ba câu mà lớp mạng không trả lời được: ai, bằng cách nào, thành công hay không.

*[Chèn hình `evidence/s6-05-hunt-host.jpg`, Hình 4.3-5 — Host view: sự kiện `system.auth` của phiên đăng nhập]*

**Network view: có một kết nối, nhưng của ai.**

```text
event.dataset:"zeek.conn" AND destination.port:22 AND source.ip:10.10.0.10
event.dataset:"zeek.ssh" AND destination.ip:10.10.0.30
```

`zeek.conn` ghi đúng một kết nối `10.10.0.10:34904 → 10.10.0.30:22`, `event.duration` khoảng 25,3 giây, `connection.state: SF` (kết thúc bình thường), `client.bytes` 3677 và `server.bytes` 4166 (Hình 4.3-6). `zeek.ssh` cho biết hai đầu dùng `SSH-2.0-OpenSSH_9.7` và `SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.18`, với `ssh.authentication.attempts: 0` và **không có trường người dùng** (Hình 4.3-7): Zeek không thấy bên trong phiên mã hóa nên không biết ai đăng nhập hay thành công hay không.

*[Chèn hình `evidence/s6-06-hunt-conn.jpg`, Hình 4.3-6 — Network view: `zeek.conn` của phiên SSH]*

*[Chèn hình `evidence/s6-07-hunt-ssh.jpg`, Hình 4.3-7 — Network view: `zeek.ssh` chỉ có banner, không có người dùng]*

**Nối hai lớp.** Hai nguồn dữ liệu đi hai đường khác nhau (agent qua Fleet, Zeek qua sensor) nhưng khớp nhau ở `source.ip: 10.10.0.10`, `source.port: 34904` và mốc thời gian 13:47:06. Nhờ đó người phân tích có thể gắn danh tính `demo` (từ host) vào kết nối `34904 → 22` (từ mạng) để dựng lại sự kiện.

**PCAP: bí mật không đọc được trên dây.** Từ sự kiện `zeek.conn`, lấy giá trị `source.ip` rồi chọn Actions → PCAP. Job PCAP của phiên chỉ cho thấy phần bắt tay còn rõ: banner `SSH-2.0-OpenSSH_9.7` (Hình 4.3-8) và danh sách thuật toán trao đổi khóa (`curve25519-sha256`, `ecdh-sha2-nistp256`, `diffie-hellman-group14-sha256`...) ở gói `KEXINIT` (Hình 4.3-9). Từ đó trở đi là các byte đã mã hóa.

*[Chèn hình `evidence/s6-08-pcap-banner.jpg`, Hình 4.3-8 — PCAP của phiên SSH: banner của máy khách]*

*[Chèn hình `evidence/s6-09-pcap-kex.jpg`, Hình 4.3-9 — PCAP của phiên SSH: danh sách thuật toán trao đổi khóa]*

Để kiểm chứng bằng dòng lệnh, ta bắt gói phiên SSH ngay trên card `eth1` của `attacker` (`tcpdump -w`), rồi tìm chuỗi bí mật trong tệp bắt được: **0 dòng khớp**, trong khi banner và các thuật toán (`aes256-ctr`, `hmac-sha2-256`...) vẫn thấy rõ (Hình 4.3-10).

*[Chèn hình `evidence/s6-10-pcap-grep.png`, Hình 4.3-10 — Tìm chuỗi bí mật trong PCAP phiên SSH: 0 dòng khớp]*

**Đối chứng HTTP.** Để chứng minh con số 0 ở trên không phải do bắt gói kém, ta gửi cùng chuỗi qua HTTP (giao thức không mã hóa) và bắt gói theo cùng cách. Lần này `tcpdump` thấy nguyên văn `GET /?secret=SO-LAB-S6-SECRET-42` và `grep -c` trả 2 (chuỗi xuất hiện trong dòng yêu cầu và trong nội dung gói) (Hình 4.3-11). Cùng chuỗi, cùng đường đi; khác nhau đúng một điều là SSH có mã hóa.

*[Chèn hình `evidence/s6-11-http-control.png`, Hình 4.3-11 — Đối chứng: cùng chuỗi qua HTTP đọc được trên dây]*

**Bảng đối chiếu một phiên SSH.**

| Cùng một phiên SSH | Network view (Zeek / PCAP) | Host view (Agent → Fleet → SOC) |
|---|---|---|
| Kết nối, thời lượng | Có: IP, cổng, 25,3 s, `SF` | `source.ip`, `source.port`, `process.name: sshd` |
| Ai đăng nhập | **Không** (không có trường user) | `user.name: demo` |
| Thành công hay không | **Không biết** (`attempts = 0`) | `event.outcome: success` |
| Cách xác thực | Không | `publickey`, `ED25519 SHA256:...` |
| Nội dung / chuỗi bí mật | **Không** (`grep` = 0, chỉ có banner và thuật toán) | Không có (`auth.log` không ghi lệnh) |
| Khi agent dừng | Vẫn thấy `zeek.conn`, `zeek.ssh` | Mất `system.auth` (đã xác minh ngày 18/11/2026, lần chạy trước) |

**Trả lời các câu hỏi của kịch bản.**

| Câu hỏi | Trả lời từ bằng chứng |
|---|---|
| Cùng một phiên SSH, mỗi lớp thấy gì? | Mạng: có kết nối `34904 → 22`, 25,3 s, banner OpenSSH. Host: user `demo`, từ `10.10.0.10`, `publickey`, thành công |
| Chuỗi bí mật có đọc được trên dây không? | Không: `grep` trong PCAP trả 0; chỉ có máy đích đọc được trên filesystem (`/tmp/proof`). Qua HTTP thì đọc được |
| Hai lớp nối với nhau bằng gì? | `source.ip`, `source.port` (34904) và mốc thời gian |
| Mã hóa rồi thì IDS vô dụng à? | Không: metadata vẫn đủ để phát hiện quét cổng, brute force, beaconing; nhưng muốn biết ai và có thành công hay không thì cần agent |

**Đánh giá.**

- Hai lớp **bổ sung** cho nhau: mạng trả lời *có kết nối*, host trả lời *ai và thành công không*; cần cả hai để dựng lại một sự kiện.
- Mã hóa giấu nội dung nhưng **không** giấu metadata: kích thước, thời lượng, banner và danh sách thuật toán vẫn lộ ra.
- Việc tách đường quản lý (`eth2`) khỏi đường dữ liệu (`eth1`) giữ cho Network view sạch: log của agent không đi qua sensor.

**Hạn chế và phần chưa xác minh.**

- Chỉ dùng System integration của Elastic Agent. Container dùng chung kernel với host nên **không** chạy được Elastic Defend; `auth.log` không ghi lệnh người dùng gõ, nên Host view ở đây không cho biết lệnh nào đã chạy.
- Chưa xác minh tiến trình (`system.process`) và chưa tạo Case cho kịch bản này.
- Zeek chỉ có log khi pipeline của sensor đang chạy; nếu Network view trống thì phải kiểm tra lại sensor trước khi kết luận.
- Thí nghiệm dừng agent làm mất `system.auth` được xác minh ở lần chạy 18/11/2026, chưa chụp lại trong lần chạy 23/11/2026.

---

## Ghi chú cho người duyệt (không đưa vào báo cáo)

1. **Số mục và số hình.** Bản nháp đặt S6 ở **4.3**, sau 4.2 (S5), trước Chương 6; hình đánh số `Hình 4.3-n` (n = 1 đến 11). Tiêu đề giữ "Kịch Bản 6" theo tên trong repo.
2. **Nguồn dữ liệu.** Luồng bám `simple.md` và video `scenario6.mp4`. Ảnh SOC (Hình 4.3-3, 4.3-5 đến 4.3-9) được **chụp lại** ngày 23/11/2026 sau một lần chạy mới (13:47) thay vì cắt từ video, vì video 1280×720 chữ rất nhỏ; một lần chạy duy nhất nên mọi con số khớp nhau (cổng nguồn 34904). Video có lần chạy lúc 12:29 với chuỗi ngẫu nhiên khác `SO-LAB-S6-SECRET-42`.
3. **Ảnh terminal (Hình 4.3-4, 4.3-10, 4.3-11) không phải ảnh chụp màn hình**: dựng lại bằng font đơn cách từ output thật của các lệnh chạy lúc 13:47 ngày 23/11/2026. Bắt gói thực hiện **bên trong `attacker`** (card `eth1`) thay vì trên bridge của host, nên không cần `sudo`.
4. **Khác `simple.md`:** (a) phiên SSH giữ mở 25 s bằng `sleep 25` thay vì chạy riêng một script; (b) đối chứng HTTP cho `grep -c` = **2** (không phải 1) vì `tcpdump -A` in chuỗi ở hai dòng (dòng yêu cầu và phần nội dung gói); (c) Hình 4.3-8 và 4.3-9 là giao diện danh sách gói của job PCAP, không phải chế độ luồng.
5. **Không nhắc tên script.** Theo yêu cầu, báo cáo chỉ nói "ta thiết lập" và dùng lệnh gốc (`docker`, `so-firewall`); các script vẫn nằm trong repo để tái hiện.
6. **Bằng chứng cũ.** Thư mục `evidence/` cũ (ảnh ngày 18/11) không còn trong repo; "mất `system.auth` khi agent dừng" lấy từ `readme.md` (xác minh 18/11/2026), đã ghi rõ trong báo cáo là lần chạy trước.
7. **Liên kết video** là thư mục Drive bạn đưa; kiểm tra quyền chia sẻ trước khi nộp.
