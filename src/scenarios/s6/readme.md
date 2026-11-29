# Scenario 6 — Host Visibility (container + Elastic Agent)

Một phiên SSH **hợp lệ** từ `attacker` tới `sshhost`. Cùng một sự kiện được nhìn bằng hai lớp: sensor mạng (Zeek, PCAP) và agent trên máy (Elastic Agent).

- **Kỹ thuật ATT&CK (minh họa):** T1078 Valid Accounts, T1059.004 Unix Shell.
- **Câu hỏi cần trả lời:** *Cùng một phiên SSH, network thấy gì và host thấy gì? Điều gì mất đi khi agent dừng?*
- **Khác Scenario 2:** S2 là nhiều lần đăng nhập thất bại (brute force). S6 chỉ có một đăng nhập thành công, để đặt Network view cạnh Host view của cùng một sự kiện.
- **Trạng thái (18/11/2026, Security Onion 3.4.0, Elastic Agent 9.4.8):** đã xác minh trên VM thật network view, host view, PCAP mã hóa và thí nghiệm đối chứng (mục 7). Chưa xác minh: tiến trình (`system.process`), Case (mục 7).
- Bằng chứng: `evidence/` (output terminal và ảnh SOC). Cách tự làm lại và quay: [`RECORD.md`](RECORD.md) (từng bước, sinh lại `evidence/`) và [`poc.md`](poc.md). Lời thoại: [`transcripts.md`](transcripts.md). Slide: `s6-slide.pptx`.

---

## 1. Kết quả chính

| Cùng phiên SSH | Network view (Zeek / PCAP) | Host view (Elastic Agent) |
|---|---|---|
| Kết nối | IP, cổng, thời lượng (~25,5 s), trạng thái | `source.ip`, `process.name: sshd` |
| Ai đăng nhập | **Không có** (`ssh.authentication.attempts: 0`) | `user.name: demo` |
| Có thành công không | Không biết | `event.action: ssh_login`, `event.outcome: success` |
| Đăng nhập bằng gì | Không | `Accepted publickey ... ED25519 SHA256:...` |
| Nội dung / lệnh | Mã hóa, PCAP chỉ đọc được banner và danh sách thuật toán | Ghi nhận phiên, thời điểm vào/ra |
| Banner phiên bản | `SSH-2.0-OpenSSH_9.7` ↔ `OpenSSH_8.9p1 Ubuntu` | Không cần |
| Khi agent dừng | **Vẫn thấy** (`zeek.conn`, `zeek.ssh`) | **Mất** `system.auth` |

Kết luận: hai lớp bổ sung nhau. Network cho biết *có kết nối*, host cho biết *ai, bằng cách nào, có thành công không*. Cần cả hai để dựng lại một sự kiện.

## 2. Kiến trúc

```text
 attacker 10.10.0.10 ── br-attacker ─┐
                                     ├─ Security Onion VM: br-inline ── mirror ingress ──► bond0 ─► Zeek / Suricata / PCAP
 sshhost  10.10.0.30 ── br-sshhost ──┘                                                    (NETWORK VIEW)
   │ eth1  dữ liệu, đi xuyên sensor
   │ eth2  192.168.122.30 ── virbr0 ──────────────► Fleet :8220  /  Logstash :5055        (đường QUẢN LÝ, không qua sensor)
   └─ sshd + rsyslog (/var/log/auth.log) + elastic-agent ─────────────────────────────────► system.auth (HOST VIEW)
```

- Dùng lại lab của Scenario 5 (`br-inline`, mirror, `attacker`). `sshhost` là node thứ 5, MAC NIC trong VM `52:54:00:5a:00:30`.
- `sshhost` chạy `--network none`. Có **hai** NIC: `eth1` là đường dữ liệu qua sensor (SSH của attacker đi đường này), `eth2` gắn `virbr0` chỉ để agent nói chuyện với Fleet. Như hệ thống thật: mạng quản lý tách mạng dữ liệu, và traffic của agent không làm bẩn Network view.
- Đăng nhập bằng khóa ed25519 sinh trong lab (`.keys/`, git bỏ qua), không mật khẩu.
- Agent chạy ở chế độ `container` (không có systemd), enroll vào policy `endpoints-initial` của Security Onion bằng bản agent 9.4.8 mà SO đã có sẵn trong `/nsm/elastic-fleet/artifacts`, nên không cần Internet.

## 3. Cấu trúc thư mục

| File | Vai trò |
|---|---|
| `Dockerfile` | Image `so-lab-ssh` (Ubuntu 22.04, openssh-server, rsyslog, user `demo`) |
| `sshd_config` | Chỉ khóa công khai, `LogLevel VERBOSE` |
| `lab-host.sh` | **Host:** image, khóa, `br-sshhost`, NIC hot-plug, container `sshhost`, hai veth |
| `lab-agent.sh` | `fetch` (lấy bộ cài + token từ VM), `enroll`, `status`, `stop`, `start` |
| `simulate-session.sh` | Một phiên SSH thành công kèm lệnh vô hại, giữ mở ~25 s, marker `SO-LAB-S6` |
| `evidence/` | Output terminal (`*.txt`) và ảnh SOC (`*.jpg`) |
| `poc.md`, `transcripts.md` | Tái hiện từng bước, lời thoại từng slide |
| `RECORD.md`, `cap.sh` | Chạy lại và sinh lại `evidence/`: từng bước, đúng tên file, `cap.sh` ghi transcript tự động |
| `simple.md` | **Bản gọn để thuyết trình**: 6 nhịp, vẫn đủ Agent → Fleet → SOC và Zeek/PCAP, nhưng ít thao tác |
| `s6-slide-simple.pptx`, `transcripts-simple.md` | Slide 10 trang cho bản gọn (lời thoại trong ghi chú người nói) |
| `s6-slide.pptx` | Slide 11 trang (lời thoại nằm trong phần ghi chú người nói) |
| `slide/build_slide.js`, `slide/crop_evidence.py` | Dựng lại slide: cắt ảnh SOC trong `evidence/` rồi tạo pptx |

Phía S5 có hai thay đổi nhỏ: `s5/lab-so.sh` nhận NIC `…:30` như tùy chọn (S5 chạy bình thường khi chưa có S6), `s5/Dockerfile` thêm `openssh-client` cho `attacker`.

## 4. Yêu cầu

- Lab Scenario 5 đang chạy (xem `../s5/readme.md`): VM `securityonion` (SO 3.4.0 STANDALONE), `lab-host.sh up` và `sudo ./lab-so.sh up`.
- Quyền `sudo` trên host (bridge, iptables, nsenter) và dùng được Docker không qua sudo.
- Host SSH được vào VM bằng khóa (để `lab-agent.sh fetch` chép bộ cài). Lệnh `sudo` trong VM sẽ hỏi mật khẩu.
- Mở firewall SO cho `sshhost` (một lần): `sudo so-firewall includehost elastic_agent_endpoint 192.168.122.30 --apply` trong VM. Ngay sau khi VM khởi động, lệnh này có thể chờ vài phút vì xếp hàng sau `highstate`.

## 5. Chạy

```bash
cd src/scenarios/s6
DOMAIN=securityonion ./lab-host.sh up       # host: sshhost + NIC + veth (cần sudo)
# trong VM: sudo ./lab-so.sh up (gom NIC mới vào br-inline và mirror)
./lab-agent.sh fetch                        # chép bộ cài + token từ VM (hỏi mật khẩu sudo của VM)
./lab-agent.sh enroll                       # enroll và chạy agent trong sshhost
./simulate-session.sh                       # phiên SSH thành công
./lab-agent.sh stop; ./simulate-session.sh  # đối chứng: agent dừng
./lab-agent.sh start
```

Từng bước, kết quả mong đợi và truy vấn: [`poc.md`](poc.md).

## 6. Truy vấn Hunt (SO 3.4)

Đặt khung thời gian "Last 1 hours". Sau khi đổi truy vấn qua URL, bấm nút Hunt để chạy lại (giao diện có lúc không tự tải).

| Mục đích | Truy vấn |
|---|---|
| Network: kết nối SSH | `event.dataset:"zeek.conn" AND destination.port:22 AND source.ip:10.10.0.10 \| table source.ip source.port destination.ip destination.port event.duration connection.state_description` |
| Network: banner | `event.dataset:"zeek.ssh" AND destination.ip:10.10.0.30 \| table source.ip destination.port ssh.client ssh.server ssh.authentication.attempts` |
| Host: đăng nhập | `event.dataset:"system.auth" AND host.name:"sshhost" AND event.action:"ssh_login" \| table user.name source.ip event.action event.outcome process.name host.name message` |
| Hai view cạnh nhau | `source.ip:10.10.0.10 AND ((event.dataset:"zeek.conn" AND destination.port:22) OR event.action:"ssh_login") \| table event.dataset source.ip source.port destination.port user.name event.action event.outcome host.name` |
| PCAP | Trong kết quả `zeek.conn`, bấm giá trị `source.ip` → Actions → PCAP |

Cột `source.port` nối hai view: cùng cổng nguồn là cùng một phiên (ví dụ `39710` có cả `zeek.conn` và `ssh_login`).

## 7. Đã xác minh và chưa xác minh

Ngày 18/11/2026, Security Onion 3.4.0, Elastic Agent 9.4.8.

| Hạng mục | Trạng thái | Bằng chứng |
|---|---|---|
| `sshhost` có hai đường (dữ liệu qua sensor, quản lý tới Fleet) | Đã xác minh | `evidence/01-lab-status.txt` |
| Agent enroll, Fleet thấy `online` (policy `endpoints-initial`, 9.4.8) | Đã xác minh (API) | `evidence/04-fleet-agents.txt` |
| Network view: `zeek.conn` cổng 22, thời lượng ~25 s | Đã xác minh | `evidence/10-soc-net-conn.jpg` |
| Network view: `zeek.ssh` chỉ có banner, `attempts: 0`, không có user | Đã xác minh | `evidence/11-soc-net-ssh.jpg` |
| Host view: `system.auth` → `user.name=demo`, `source.ip`, `ssh_login`, `success` | Đã xác minh | `evidence/13-soc-host-ssh-login.jpg` |
| PCAP: banner và danh sách thuật toán đọc được, phần còn lại mã hóa | Đã xác minh | `evidence/15-…`, `16-…` |
| Đối chứng: agent dừng → phiên mới chỉ có `zeek.conn`, không có `ssh_login` | Đã xác minh | `evidence/17-soc-control-agent-off.jpg`, `05-`, `06-` |
| Bật lại agent | Đã xác minh | `evidence/07-agent-start.txt` |
| Tiến trình (`system.process`) trong Hunt | **Chưa xác minh** | Policy `endpoints-initial` tắt `system/metrics` |
| Case "Scenario 6" | **Chưa làm** | Làm theo S5 mục 6 nếu cần |
| Ảnh Fleet → Agents | **Không chụp** | Kibana yêu cầu đăng nhập riêng; dùng API thay thế |

## 8. Lưu ý đã gặp

- **Dùng Ubuntu, không dùng Debian 12/13.** Policy System của Security Onion coi Debian 12 (bookworm) và 13 là máy dùng journald nên bỏ qua `/var/log/auth.log`; container không có journald nên không có `system.auth`. Image Ubuntu 22.04 đi nhánh đọc file.
- **Tài khoản `demo` không được khóa.** `passwd -l` khiến sshd từ chối cả khóa công khai khi `UsePAM no`; dùng `usermod -p '*'`.
- **Elastic Defend báo lỗi trong container** (`failed to start endpoint service`). Policy `endpoints-initial` có sẵn integration này nhưng container chung kernel với host nên không chạy được; bỏ qua, các component log và osquery vẫn chạy. Lần kiểm tra đầu, Fleet báo agent `online` nhưng trạng thái check-in là `starting`; dữ liệu vẫn về.
- **Agent cũ còn lại trong Fleet** ở trạng thái `offline` nếu container bị dựng lại (xóa trong Fleet nếu muốn gọn).
- **Múi giờ:** SOC hiển thị +07, log trong container là UTC.
- **Hunt có thể chưa tải dữ liệu mới** sau khi đổi truy vấn qua URL: bấm nút Hunt (biểu tượng đích) để chạy lại.
- **Zeek ghi `zeek.conn` khi kết nối kết thúc**, nên phiên vừa xong có thể chậm vài chục giây mới hiện.

## 9. Giới hạn

- Container dùng chung kernel với host (`uname -r` trong `sshhost` trùng host), nên chỉ quan sát được log và tiến trình trong container và chỉ dùng được System integration. Đây không thay thế Elastic Defend trên máy thật như Scenario 4.
- Agent đọc `auth.log` nên thấy được đăng nhập nhưng không thấy lệnh người dùng gõ (không có auditd/Defend trong container).
- `system.process` là lấy mẫu định kỳ nên bỏ sót lệnh ngắn; hơn nữa policy mặc định đang tắt (chưa xác minh).

## 10. Dựng lại slide

```bash
cd src/scenarios/s6/slide
python3 crop_evidence.py                              # cắt ảnh SOC -> assets/ (cần Pillow)
npm install pptxgenjs react react-dom react-icons sharp   # một lần, trong thư mục tạm
NODE_PATH=<thư mục chứa node_modules> node build_slide.js # ghi ../s6-slide.pptx
```

Ảnh trong slide là điểm ảnh thật của `evidence/`, chỉ cắt vùng bảng kết quả, không chỉnh sửa. Lời thoại ở `transcripts.md` được nạp vào ghi chú người nói.

## 11. Dọn dẹp

```bash
./lab-agent.sh stop
DOMAIN=securityonion ./lab-host.sh down       # gỡ sshhost, NIC, veth, bridge
# trong VM: sudo ./lab-so.sh up   (cập nhật br-inline sau khi NIC …:30 bị gỡ)
# trong VM: sudo so-firewall removehost 192.168.122.30 --apply   (tùy chọn)
# xóa agent offline trong Fleet (tùy chọn)
```
