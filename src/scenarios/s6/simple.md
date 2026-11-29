# S6 gọn — một chuỗi bí mật, hai lớp quan sát

**Câu để nhớ cả bài:** gửi một chuỗi bí mật qua SSH. Máy đích nhận được nguyên vẹn, nhưng bắt gói trên dây thì không tìm thấy chuỗi đó — vì nó đã bị mã hoá.

Bản gọn này **vẫn đi đủ chuỗi thật**: Elastic Agent → Fleet → SOC cho host view, và Zeek → PCAP cho network view. Cái được rút gọn là số thao tác, không phải kiến trúc.

| Lớp | Đường đi | Trả lời câu hỏi |
|---|---|---|
| Network view | attacker → br-inline (mirror) → bond0 → Zeek / PCAP | Có kết nối không? Cổng nào? Bao lâu? |
| Host view | sshhost: `auth.log` → Elastic Agent → Fleet → SOC (`system.auth`) | Ai đăng nhập? Bằng gì? Thành công không? |

## Chuẩn bị một lần (hạ tầng, không phải phần trình diễn)

```bash
cd src/scenarios/s6
DOMAIN=securityonion ./lab-host.sh up                          # sshhost + 2 NIC
ssh -t nhan@192.168.122.10 'sudo /home/nhan/lab-so.sh up'      # br-inline + mirror (5 NIC)
ssh -t nhan@192.168.122.10 'sudo so-firewall includehost elastic_agent_endpoint 192.168.122.30 --apply'
./lab-agent.sh fetch && ./lab-agent.sh enroll                  # agent 9.4.8 → Fleet
```

Hai điều kiện phải xanh trước khi bắt đầu:

```bash
docker exec sshhost curl -sk -o /dev/null -w '%{http_code}\n' https://192.168.122.10:8220/api/status   # 200
docker exec attacker ping -c 2 10.10.0.30                                                              # 0% loss
```

Và **sensor phải đẩy được Zeek** (nếu không, network view trống — xem `RECORD.md` bước 0):

```bash
ssh -F /dev/null nhan@192.168.122.10 'ps -eo cmd | grep -o "path.data=[^ ]*" | sed "s|.*/run/||" | sort -u'
```

---

# Phần 1 — Kịch bản thuyết trình

Sáu nhịp, khoảng 5 phút. Mỗi nhịp: **Nói** · **Làm** · **Thấy** · **Chốt**.

## Nhịp 1 — Đặt vấn đề (~30 s)

**Nói:**

> "Tôi có một chuỗi bí mật: `SO-LAB-S6-SECRET-42`. Tôi sẽ ghi nó vào một file trên máy sshhost qua một phiên SSH hợp lệ.
>
> Hai lớp cùng nhìn phiên này. Lớp mạng của Security Onion — Zeek, PCAP. Và lớp agent trên chính máy đích — Elastic Agent gửi log về Fleet, rồi lên SOC. Câu hỏi: mỗi lớp thấy được gì, và lớp nào đọc được chuỗi bí mật?"

**Chốt:** "Nếu lớp mạng không thấy, thì không phải vì tôi bắt gói kém — mà vì giao thức."

## Nhịp 2 — Gửi bí mật qua SSH (~30 s)

**Làm:**

```bash
./simulate-session.sh
```

**Thấy:** `START … demo@sshhost`, `SO-LAB-S6-SECRET-42`, `uid=1000(demo)`, `END` sau ~25 s.

**Nói:**

> "Phiên mở bằng khoá công khai, ghi chuỗi bí mật vào `/tmp/proof` trên máy đích, rồi giữ mở hai mươi lăm giây để agent kịp đọc `auth.log`. Cổng nguồn của phiên — ví dụ `4xxxx` — là thứ sẽ dùng để nối hai lớp."

**Chốt:** "Bí mật đã tới nơi. Giờ xem ai biết nó."

## Nhịp 3 — Host view trong SOC (~60 s)

**Làm:** SOC → Hunt, **Last 1 hours**:

```text
event.dataset:"system.auth" AND host.name:"sshhost" AND event.action:"ssh_login"
```

**Thấy:** `user.name demo`, `source.ip 10.10.0.10`, `event.action ssh_login`, `event.outcome success`, `process.name sshd`, `message: Accepted publickey … ED25519 SHA256:…`.

**Nói:**

> "Đây là dữ liệu do **Elastic Agent trên máy đích** gửi về qua Fleet rồi vào Elasticsearch. Nó trả lời đúng ba câu mà lớp mạng không trả lời được: ai, bằng cách nào, có thành công không. Dòng message còn cho biết đăng nhập bằng khoá ED25519."

**Chốt:** "Host view = danh tính. Đây là thứ chỉ có agent trên máy mới biết."

## Nhịp 4 — Network view trong SOC (~50 s)

**Làm:** Hunt:

```text
event.dataset:"zeek.conn" AND destination.port:22 AND source.ip:10.10.0.10
event.dataset:"zeek.ssh" AND destination.ip:10.10.0.30
```

**Thấy:** kết nối `10.10.0.10 → 10.10.0.30:22`, `event.duration` ≈ 25 s; `ssh.client` / `ssh.server` (banner OpenSSH), `ssh.authentication.attempts: 0`, **không có trường người dùng**.

**Nói:**

> "Lớp mạng thấy có một phiên, kéo dài bao lâu, hai đầu dùng OpenSSH phiên bản nào. Nhưng số lần xác thực bằng không, không có user, và không biết phiên thành công hay thất bại."

**Chốt:** "Zeek biết có một phiên; nó không biết phiên của ai."

## Nhịp 5 — PCAP: bí mật không đọc được (~60 s)

**Làm:** dùng PCAP tải từ SOC (Hunt `zeek.conn` → `source.ip` → Actions → PCAP), hoặc bắt tại chỗ trên host:

```bash
sudo timeout 20 tcpdump -nn -i br-sshhost -c 30 -w /tmp/ssh.pcap 'tcp port 22' &
docker exec attacker ssh -i /root/.ssh/id_ed25519 \
  -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR \
  demo@10.10.0.30 'echo SO-LAB-S6-SECRET-42 > /tmp/proof; id'
wait

sudo tcpdump -nn -A -r /tmp/ssh.pcap | grep -c 'SO-LAB-S6-SECRET'   # => 0
sudo tcpdump -nn -A -r /tmp/ssh.pcap | head -20                     # banner + thuật toán
```

**Thấy:** `0`, và trong PCAP chỉ có `SSH-2.0-OpenSSH_9.7` / `SSH-2.0-OpenSSH_8.9p1 Ubuntu` cùng danh sách `kex`, `enc`, `mac`.

**Nói:**

> "Tôi tìm đúng chuỗi bí mật trong PCAP: không có dòng nào. Nhưng dây có thấy gì? Banner phiên bản và danh sách thuật toán — tức là phần bắt tay. Từ đó trở đi là byte đã mã hoá. Bí mật có đi qua dây, nhưng dây không đọc được."

**Chốt:** "Mã hoá giấu nội dung, **không** giấu metadata."

## Nhịp 6 — Đối chứng HTTP (~40 s)

**Nói:**

> "Để chứng minh số không kia không phải vì tcpdump kém, tôi gửi cùng chuỗi đó bằng HTTP — giao thức không mã hoá."

**Làm:**

```bash
sudo timeout 15 tcpdump -nn -i br-web -c 12 -w /tmp/http.pcap 'tcp port 80' &
sleep 1
docker exec attacker curl -s 'http://10.10.0.20/?secret=SO-LAB-S6-SECRET-42' >/dev/null
wait

sudo tcpdump -nn -A -r /tmp/http.pcap | grep -o 'GET /[^ ]*'        # GET /?secret=SO-LAB-S6-SECRET-42
sudo tcpdump -nn -A -r /tmp/http.pcap | grep -c 'SO-LAB-S6-SECRET'  # 1
```

**Chốt:** "Cùng chuỗi, cùng đường đi. Khác đúng một thứ: SSH có mã hoá."

---

# Phần 2 — Bảng đối chiếu

| Cùng một phiên SSH | Network view (Zeek / PCAP) | Host view (Agent → Fleet → SOC) |
|---|---|---|
| Kết nối, thời lượng | Có — IP, cổng, ~25 s | `source.ip`, `process.name: sshd` |
| Ai đăng nhập | **Không** — không có trường user | `user.name: demo` |
| Thành công? | **Không biết** — `attempts = 0` | `event.outcome: success` |
| Cách xác thực | Không | `Accepted publickey … ED25519` |
| Nội dung / chuỗi bí mật | **Không** — `grep` = 0, PCAP chỉ có byte mã hoá | Không có lệnh gõ (auth.log không ghi lệnh) |
| Khi agent dừng | Vẫn thấy | **Mất** `system.auth` |

## Bốn câu dễ bị hỏi

| Câu hỏi | Trả lời |
|---|---|
| Sao biết không phải tcpdump kém? | Nhịp 6: cùng lệnh, cùng cách, HTTP ra `1` |
| Ai đọc được chuỗi bí mật? | Chỉ máy đích, trên filesystem (`/tmp/proof`). Không lớp nào thấy nó trên dây |
| Mã hoá rồi thì IDS vô dụng à? | Không. Metadata vẫn đủ để phát hiện quét cổng, brute force, beaconing |
| Host view lấy từ đâu? | `system.auth` do Elastic Agent trên sshhost gửi về Fleet qua `eth2`, không đi qua sensor |

**Câu kết:** "Network trả lời *có kết nối*; agent trả lời *ai và thành công không*. Muốn dựng lại sự kiện thì cần cả hai, nối với nhau bằng `source.ip` và `source.port`."

---

# Phần 3 — PoC copy-paste

```bash
cd src/scenarios/s6

# --- hạ tầng, một lần ---
DOMAIN=securityonion ./lab-host.sh up
ssh -t nhan@192.168.122.10 'sudo /home/nhan/lab-so.sh up'
ssh -t nhan@192.168.122.10 'sudo so-firewall includehost elastic_agent_endpoint 192.168.122.30 --apply'
./lab-agent.sh fetch && ./lab-agent.sh enroll
docker exec sshhost curl -sk -o /dev/null -w '%{http_code}\n' https://192.168.122.10:8220/api/status

# --- trình diễn ---
./simulate-session.sh

sudo -v
sudo timeout 20 tcpdump -nn -i br-sshhost -c 30 -w /tmp/ssh.pcap 'tcp port 22' &
sleep 1
docker exec attacker ssh -i /root/.ssh/id_ed25519 \
  -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR \
  demo@10.10.0.30 'echo SO-LAB-S6-SECRET-42 > /tmp/proof; id'
wait

docker exec sshhost cat /tmp/proof                                       # => SO-LAB-S6-SECRET-42
sudo tcpdump -nn -A -r /tmp/ssh.pcap | grep -c 'SO-LAB-S6-SECRET'        # => 0
sudo tcpdump -nn -A -r /tmp/ssh.pcap | head -20                          # banner + thuật toán

# --- đối chứng HTTP ---
sudo timeout 15 tcpdump -nn -i br-web -c 12 -w /tmp/http.pcap 'tcp port 80' &
sleep 1
docker exec attacker curl -s 'http://10.10.0.20/?secret=SO-LAB-S6-SECRET-42' >/dev/null
wait
sudo tcpdump -nn -A -r /tmp/http.pcap | grep -c 'SO-LAB-S6-SECRET'       # => 1
```

Hai truy vấn SOC (chạy ở Hunt, Last 1 hours):

```text
event.dataset:"system.auth" AND host.name:"sshhost" AND event.action:"ssh_login"
event.dataset:"zeek.conn" AND destination.port:22 AND source.ip:10.10.0.10
```

Dọn: `sudo rm -f /tmp/ssh.pcap /tmp/http.pcap; docker exec sshhost rm -f /tmp/proof`

## Slide

- `s6-slide-simple.pptx` — 10 trang, lời thoại từng slide nằm trong ghi chú người nói
- `s6-slide-simple.pdf` — bản chiếu nhanh
- Lời thoại rời: `transcripts-simple.md`

Dựng lại sau khi sửa lời thoại:

```bash
cd slide
npm install pptxgenjs react react-dom react-icons sharp
NODE_PATH=$PWD/node_modules node build_slide_simple.js
soffice --headless --convert-to pdf ../s6-slide-simple.pptx --outdir ..
```
