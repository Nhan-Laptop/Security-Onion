# Security Onion — Scenario guide và handoff

> **Cập nhật mô hình:** từ bản này, lab chính dùng Security Onion **inline (in-path)** với **containers**. Lần chạy đầu của Scenario 1 (Metasploitable VM + `tc mirror` ở host) được giữ lại như bằng chứng out-of-band, xem mục Scenario 1.

## 1. Các thành phần có ý nghĩa gì?

| Thành phần | Dùng để làm gì? |
|---|---|
| **Suricata** | Phát hiện traffic khớp signature/rule và tạo alert. |
| **Zeek** | Biến traffic thành metadata như connection, DNS, HTTP, file. |
| **PCAP** | Lưu packet để chứng minh chính xác chuyện gì xảy ra. |
| **Elastic Agent** | Gửi log/process/authentication từ endpoint vào Security Onion. |
| **Hunt** | Tìm và tương quan dữ liệu; không phải mọi event trong Hunt đều là alert. |
| **Cases** | Lưu kết luận, thời gian và bằng chứng của investigation. |
| **Linux bridge + `tc mirred`** | Đặt Security Onion vào đường đi của traffic và cấp bản copy cho interface sniffing. |
| **Docker containers** | Máy tấn công/mục tiêu nhẹ, thay cho VM đầy đủ. |

Mỗi scenario nên đi theo chuỗi:

```text
Tạo hành vi vô hại trong lab
→ sensor nhận traffic/log
→ Hunt tìm metadata
→ Alerts kiểm tra detection
→ PCAP kiểm tra packet
→ Case ghi kết luận
```

**Quan trọng:** Có `zeek.conn` không đồng nghĩa đã có Suricata alert. Có packet trong `tcpdump` cũng chưa đồng nghĩa SOC đã lưu PCAP.

> **"Inline" ở đây nghĩa là gì:** Security Onion không có chế độ IPS/drop chính thức (theo thảo luận cộng đồng; cần đối chiếu tài liệu 3.x). Inline trong tài liệu này là **in-path**: traffic bắt buộc đi xuyên qua VM Security Onion. Kết quả vẫn là **phát hiện** (IDS), không phải chặn.

---

## 2. Topology lab

### 2.1. Mô hình chính — inline

```text
        EXT segment (br-ext)                         INT segment (br-int)
┌──────────────┐        ┌───────────────────────────────────┐        ┌────────────────────┐
│ attacker     │        │ Security Onion VM (rocky9)        │        │ web      10.10.0.20│
│ 10.10.0.10   ├────────┤ enp8s0 ─ br-inline ─ enp9s0       ├────────┤ sshhost  10.10.0.30│
│ (container)  │        │              │ tc mirred ingress  │        │ canary   10.10.0.40│
└──────────────┘        │              ▼                    │        │ Windows* 10.10.0.50│
                        │     tap-s0 ⇄ tap-s1 ─► bond0      │        └────────────────────┘
                        │     Suricata / Zeek / PCAP        │
                        │ enp1s0 management 192.168.122.10  │      * tùy chọn (Scenario 4)
                        └───────────────────────────────────┘
```

| Thành phần | Giá trị |
|---|---|
| Security Onion VM | `rocky9` (tên domain libvirt) |
| Management NIC | `enp1s0`, `192.168.122.10/24`, mạng `default` |
| NIC phía EXT / INT (thêm mới) | `enp8s0` ↔ `br-ext`, `enp9s0` ↔ `br-int`; xác nhận lại bằng MAC |
| Bridge trong VM | `br-inline` (không IP) |
| Cặp sniffing trong VM | `tap-s0` (nhận mirror) → `tap-s1` (thành viên `bond0`) |
| Subnet dữ liệu | `10.10.0.0/24`, một subnet, hai segment L2 |
| Containers | `attacker` (EXT); `web`, `sshhost`, `canary` (INT) |

Hai segment `br-ext` và `br-int` chỉ nối với nhau qua `br-inline`. Host **không** gán IP cho hai bridge này, nên host không thể làm đường vòng.

### 2.2. Mô hình cũ — out-of-band (chỉ còn là bằng chứng)

```text
Kali/host: 192.168.100.1 ──► Metasploitable: 192.168.100.188 (tap vnet5)
                                         │ tc mirror (copy)
                                         ▼
                      Security Onion sniffing: vnet1 → enp7s0
```

| Thành phần | Giá trị lúc chạy lần đầu |
|---|---|
| Metasploitable VM | `linux2024`, tap `vnet5`, e1000, `192.168.100.188` |
| Security Onion | `rocky9`: management `vnet0` (`default`), sniffing `vnet1` (`lab-net`, `enp7s0`) |

Tap có thể đổi sau reboot. Luôn kiểm tra lại:

```bash
sudo virsh domiflist linux2024
sudo virsh domiflist rocky9
```

---

## 3. Dựng lab inline

> Chỉ làm trên máy lab của mình. Các bước 3.1–3.4 chạm vào mạng host và VM; đọc lệnh trước khi chạy. **Chưa có bước nào trong mục này được xác minh trên máy thật**, hãy ghi lại kết quả từng bước.

### 3.1. Host: tạo hai bridge không IP

```bash
sudo ip link add br-ext type bridge
sudo ip link add br-int type bridge
sudo ip link set br-ext up
sudo ip link set br-int up
```

Docker đặt chính sách `FORWARD` là `DROP`. Khi `br_netfilter` được nạp, frame đi giữa hai cổng **cùng một bridge** cũng bị lọc. Kiểm tra rồi mở cho hai bridge của lab:

```bash
sudo iptables -S FORWARD | head
sudo iptables -I DOCKER-USER -i br-ext -o br-ext -j ACCEPT
sudo iptables -I DOCKER-USER -i br-int -o br-int -j ACCEPT
```

Không tắt `bridge-nf-call-iptables` toàn host, vì Docker còn dùng nó cho các network khác.

### 3.2. Host: gắn hai NIC mới vào VM Security Onion

```bash
sudo virsh attach-interface rocky9 bridge br-ext --model virtio --live --config
sudo virsh attach-interface rocky9 bridge br-int --model virtio --live --config
sudo virsh domiflist rocky9
```

Ghi lại MAC của hai dòng mới. Trong VM, đối chiếu MAC để biết tên NIC (giả định dưới đây là `enp8s0` cho EXT, `enp9s0` cho INT):

```bash
ip -br link
```

**Cảnh báo:** libvirt có thể áp bộ lọc chống giả MAC (`clean-traffic`). Nếu sau bước 3.3 `ping` qua bridge không thông nhưng `tcpdump` trên `enp8s0` thấy frame vào, hãy kiểm tra `virsh dumpxml rocky9` và `virsh nwfilter-list` trước khi nghi ngờ phần khác.

### 3.3. Trong VM: bridge inline

```bash
sudo nmcli device set enp8s0 managed no
sudo nmcli device set enp9s0 managed no

sudo ip link add br-inline type bridge stp_state 0
sudo ip link set enp8s0 promisc on up
sudo ip link set enp9s0 promisc on up
sudo ip link set enp8s0 master br-inline
sudo ip link set enp9s0 master br-inline
sudo ip link set br-inline up
```

Security Onion chạy Docker, nên frame đi qua bridge có thể bị iptables của VM chặn. Nếu file sau tồn tại, đặt về 0:

```bash
ls /proc/sys/net/bridge/bridge-nf-call-iptables && sudo sysctl -w net.bridge.bridge-nf-call-iptables=0
```

`br-inline` **không có IP**, đúng nguyên tắc interface dữ liệu của sensor.

### 3.4. Trong VM: cấp bản copy cho pipeline sniffing

Security Onion đọc packet từ `bond0`. Bridge chuyển tiếp frame nhưng không cấp packet cho `bond0`, nên mirror ingress của cả hai NIC sang một cặp `veth`:

```bash
sudo ip link add tap-s0 type veth peer name tap-s1
sudo ip link set tap-s0 up

sudo tc qdisc add dev enp8s0 clsact
sudo tc qdisc add dev enp9s0 clsact
sudo tc filter add dev enp8s0 ingress pref 49150 matchall action mirred egress mirror dev tap-s0
sudo tc filter add dev enp9s0 ingress pref 49150 matchall action mirred egress mirror dev tap-s0
```

Chỉ mirror **ingress** của hai NIC: mỗi frame đi vào bridge đúng một lần, nên mỗi packet xuất hiện một lần trên `tap-s0`. Mirror cả egress sẽ nhân đôi packet.

Thêm `tap-s1` làm interface sniffing:

```bash
cat /proc/net/bonding/bond0
sudo ip link set tap-s1 down
sudo ip link set tap-s1 master bond0
sudo ip link set tap-s1 up
cat /proc/net/bonding/bond0
```

Mong đợi: `tap-s1` xuất hiện trong danh sách slave của `bond0`. Cấu hình này mất khi reboot. **Cần xác minh** trên Security Onion 3.3.0: nếu bond từ chối `veth` hoặc có công cụ chính thức để thêm interface sniffing (ví dụ `so-monitor-add` ở bản cũ), dùng cách đó thay thế.

Kiểm tra sensor thấy packet (sau khi có container ở 3.5):

```bash
sudo timeout 30 tcpdump -nn -i tap-s1 -c 20
sudo timeout 30 tcpdump -nn -i bond0 'host 10.10.0.20' -c 20
```

### 3.5. Host: dựng containers

Image cho `attacker` và `sshhost` (build một lần, cần Internet; container sau đó chạy không cần Internet):

```bash
docker build -t so-attacker - <<'EOF'
FROM alpine:3.20
RUN apk add --no-cache bash nmap curl openssh-client sshpass netcat-openbsd iproute2
CMD ["sleep", "infinity"]
EOF

docker build -t so-sshhost - <<'EOF'
FROM ubuntu:24.04
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      openssh-server rsyslog sudo iproute2 netcat-openbsd curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -m -s /bin/bash labuser \
    && echo 'labuser:LabPass-2026!' | chpasswd \
    && mkdir -p /run/sshd
CMD ["/bin/bash", "-c", "rsyslogd; exec /usr/sbin/sshd -D"]
EOF
```

Mật khẩu `LabPass-2026!` chỉ dùng trong lab này.

Chạy containers. `attacker` và `web` dùng `--network none` để **không có đường vòng** ngoài đường inline; `sshhost` giữ `eth0` trên Docker bridge chỉ để agent về được mặt phẳng quản lý:

```bash
docker run -d --name attacker --network none so-attacker
docker run -d --name web      --network none nginx:alpine
docker run -d --name sshhost  so-sshhost
```

Hàm gắn container vào bridge (đặt trong shell của bạn):

```bash
attach() {   # attach <container> <bridge> <ifname> <ip/cidr>
  local c=$1 br=$2 ifn=$3 addr=$4
  local pid; pid=$(docker inspect -f '{{.State.Pid}}' "$c")
  sudo ip link add "h-$c" type veth peer name "p-$c"
  sudo ip link set "p-$c" netns "$pid"
  sudo nsenter -t "$pid" -n ip link set "p-$c" name "$ifn"
  sudo nsenter -t "$pid" -n ip addr add "$addr" dev "$ifn"
  sudo nsenter -t "$pid" -n ip link set "$ifn" up
  sudo ip link set "h-$c" master "$br" up
}

attach attacker br-ext eth1 10.10.0.10/24
attach web      br-int eth1 10.10.0.20/24
attach sshhost  br-int eth1 10.10.0.30/24
```

Kiểm tra đường đi phải xuyên qua Security Onion:

```bash
# Trong VM Security Onion, chạy trước:
sudo timeout 30 tcpdump -nn -i br-inline icmp

# Trên host:
docker exec attacker ping -c 3 10.10.0.20
```

Mong đợi: `ping` thông và `tcpdump` trong VM thấy ICMP. Nếu `ping` thông nhưng VM không thấy gì, traffic đang đi đường khác; dừng lại tìm nguyên nhân, **không** tiếp tục scenario.

### 3.6. Elastic Agent cho `sshhost` (dùng cho Scenario 2 và 6)

Container có thêm `eth0` trên Docker bridge nên đi tới `192.168.122.10` qua NAT của host. Security Onion sẽ thấy nguồn là IP sau NAT (thường `192.168.122.1`); kiểm tra trong log kết nối.

1. Trên Security Onion 3.3, tường lửa mặc định chặn cổng Fleet (8220). Theo kết quả nhóm đã dùng ở Scenario 4, mở bằng `so-firewall` (không dùng `so-allow` cũ), thay `<IP>` bằng IP nguồn mà Security Onion thấy:

```bash
sudo so-firewall includehost fleet <IP> --apply
```

   Nếu máy analyst chưa vào được SOC, thêm tương tự với hostgroup `analyst`.
2. SOC → **Administration → Fleet → Add Agent**: lấy lệnh cài đặt cho Linux. Lab dùng chứng chỉ tự ký nên lệnh cần cờ `--insecure` (nhóm đã ghi nhận ở Scenario 4); copy vào container và chạy.
3. Xác nhận `host.name: sshhost` xuất hiện trong Hunt và System integration thu `system.auth`.

**Rủi ro đã biết:** installer thường dựa vào `systemd`, trong container có thể thất bại. Nếu vậy, chạy agent ở chế độ foreground theo tài liệu Elastic, hoặc dùng phương án dự phòng: `rsyslog` của `sshhost` chuyển tiếp `auth.log` tới syslog input của Security Onion (cần mở cổng syslog trong firewall của Security Onion). Dữ liệu dự phòng nằm ở dataset `syslog`, không phải `system.auth`; ghi rõ nguồn dữ liệu trong báo cáo.

### 3.7. Dọn dẹp lab inline

```bash
docker rm -f attacker web sshhost canary 2>/dev/null
sudo ip link del br-ext; sudo ip link del br-int
sudo iptables -D DOCKER-USER -i br-ext -o br-ext -j ACCEPT
sudo iptables -D DOCKER-USER -i br-int -o br-int -j ACCEPT
```

Trong VM:

```bash
sudo tc filter del dev enp8s0 ingress pref 49150
sudo tc filter del dev enp9s0 ingress pref 49150
sudo ip link set tap-s1 nomaster
sudo ip link del tap-s0
sudo ip link set enp8s0 nomaster; sudo ip link set enp9s0 nomaster
sudo ip link del br-inline
```

Gỡ hai NIC khỏi VM nếu không dùng nữa (`virsh detach-interface`). Không xóa qdisc hoặc filter không thuộc bài lab.

---

# Scenario 1 — Network Scanning

## 1.1. Scenario này nói về gì?

Một máy quét thử nhiều cổng của máy mục tiêu để tìm dịch vụ đang mở.

- Kỹ thuật ATT&CK: **T1046 — Network Service Scanning**.
- Câu hỏi cần trả lời: *Ai quét? Quét máy nào? Quét cổng nào? Khi nào? Có bằng chứng packet không?*
- Không cần khai thác lỗ hổng; chỉ cần quan sát reconnaissance.

## 1.2. Chạy trên lab inline (mô hình chính)

Yêu cầu: hoàn tất mục 3.

1. Trong VM Security Onion:

```bash
sudo timeout 90 tcpdump -nn -i bond0 'host 10.10.0.20 and tcp'
```

2. Trên host, một dòng duy nhất:

```bash
date -Is
docker exec attacker nmap -sS -Pn -p 1-1000 -T3 --reason 10.10.0.20 -oN /tmp/scenario1-inline-scan.txt
docker cp attacker:/tmp/scenario1-inline-scan.txt ./scenario1-inline-scan.txt
```

3. SOC → **Hunt**, chọn đúng khoảng thời gian:

```text
event.dataset:"zeek.conn" AND source.ip:10.10.0.10 AND destination.ip:10.10.0.20
```

4. SOC → **Alerts**: tìm theo source/destination và thời gian. Không có alert thì chỉ kết luận "Zeek ghi nhận scan".
5. Pivot sang PCAP nếu SOC cho phép, xác minh TCP SYN tới nhiều cổng.
6. Tạo Case:

```text
Title: LAB Scenario 1 — Network Service Scanning (inline)
Technique: T1046
Source: 10.10.0.10
Target: 10.10.0.20
Disposition: Authorized lab activity
```

Khác lần chạy đầu: không cần `tc mirror` ở host; sensor thấy scan vì scan **đi xuyên qua** `br-inline`.

## 1.3. Lần chạy đầu — out-of-band (đã có bằng chứng)

> Phần này mô tả những gì **đã làm và đã xác minh**: Metasploitable VM, `tc mirror` ở host. Giữ lại làm bằng chứng và để so sánh với inline.

### Vì sao cần target riêng?

Scan thẳng IP quản lý Security Onion chỉ kiểm tra chính máy sensor. Dùng Metasploitable làm target giúp mô hình đúng hơn. Ở chế độ out-of-band, Security Onion không tự nhìn thấy traffic unicast chỉ vì NIC sniffing cùng `lab-net`; cần SPAN/TAP hoặc mirror. Lab này dùng `tc mirred` để copy traffic từ tap của target sang tap sniffing.

### Bước 1 — Tạo target

1. Tạo VM từ `metasploitable2.qcow2`.
2. Metasploitable 2 cũ không boot được khi disk dùng VirtIO; VM rơi vào `(initramfs)` và chỉ thấy `lo`.
3. Đổi disk bus sang **SATA/IDE**.
4. Đổi NIC sang **e1000**.
5. Nối NIC duy nhất vào **`lab-net`**, không nối `default`/bridged.

### Bước 2 — Lấy IP target

```bash
sudo virsh net-dhcp-leases lab-net
ping -c 3 192.168.100.188
```

Kết quả thực tế:

```text
MAC 52:54:00:ef:1e:15
IP  192.168.100.188/24
```

### Bước 3 — Xác định tap

```text
linux2024: vnet5 → lab-net → 52:54:00:ef:1e:15
rocky9:     vnet1 → lab-net → Security Onion sniffing NIC
```

### Bước 4 — Kiểm tra và tạo mirror

Trước khi sửa, hai lệnh sau không trả output, nên scan thành công nhưng Hunt không có `zeek.conn`: packet chưa được copy tới sensor.

```bash
sudo tc -s filter show dev vnet5 ingress
sudo tc -s filter show dev vnet5 egress
sudo tc qdisc show dev vnet5
```

Nếu chưa có `clsact`:

```bash
sudo tc qdisc add dev vnet5 clsact
```

Mirror hai chiều (`ingress` và `egress` đều cần để thấy cả chiều scan lẫn chiều phản hồi):

```bash
sudo tc filter add dev vnet5 ingress pref 49151 matchall action mirred egress mirror dev vnet1
sudo tc filter add dev vnet5 egress pref 49151 matchall action mirred egress mirror dev vnet1
```

### Bước 5 — Bắt packet rồi quét

Trong Security Onion, chạy trước và chờ dòng `listening on enp7s0`:

```bash
sudo timeout 60 tcpdump -nn -i enp7s0 'host 192.168.100.188 and tcp'
```

Lệnh Nmap phải nằm trên **một dòng** (từng bị lỗi `192.168.100.188: command not found` vì IP bị xuống dòng):

```bash
sudo nmap -sS -Pn -p 1-1000 -T3 --reason 192.168.100.188 -oN scenario1-metasploitable-scan.txt
```

| Tùy chọn | Ý nghĩa |
|---|---|
| `-sS` | TCP SYN scan |
| `-Pn` | Không bỏ qua target vì host discovery |
| `-p 1-1000` | Chỉ quét 1000 cổng đầu |
| `-T3` | Timing vừa phải cho lab |
| `--reason` | Hiển thị vì sao Nmap quyết định open/closed |
| `-oN` | Lưu bằng chứng dạng text |

Kết quả thực tế có 12 cổng mở, gồm FTP, SSH, Telnet, HTTP, SMB và các dịch vụ khác; 988 cổng còn lại bị đóng.

### Bước 6 — Hunt

```text
event.dataset:"zeek.conn" AND destination.ip:"192.168.100.188"
```

Kết quả thực tế đã xác minh:

- `Total Found: 1,000`; `event.dataset: zeek.conn`.
- `source.ip: 192.168.100.1`; `destination.ip: 192.168.100.188`.
- Nhiều `destination.port`, ví dụ `665` và `277`.
- Timestamp khoảng `2026-10-08 22:03:17 +07:00`.

Đây là bằng chứng Zeek nhận được nhiều kết nối tới nhiều cổng trong thời gian ngắn. **Chưa xác minh:** Suricata alert, PCAP qua SOC, Case.

### Bước 7 — Cleanup out-of-band

```bash
sudo tc filter del dev vnet5 ingress pref 49151
sudo tc filter del dev vnet5 egress pref 49151
```

Nếu tap đã đổi, kiểm tra lại bằng `virsh domiflist` như mục 2.2.

---

# Scenario 2 — Authentication Attack Simulation

## 2.1. Scenario này nói về gì?

Mô phỏng chuỗi các lần đăng nhập SSH thất bại liên tiếp vào máy chủ mục tiêu để kiểm tra sự phối hợp giữa:

- **Network visibility:** Zeek ghi nhận các session dồn dập tới cổng 22 và SSH banner exchange, đi qua đường inline.
- **Host visibility:** Auth log (`/var/log/auth.log`) cho biết tài khoản bị nhắm tới, IP nguồn và kết quả xác thực thất bại.

ATT&CK: **T1110 — Brute Force** (Sub-technique: **T1110.001 — Password Guessing**). Chỉ dùng vài lần thất bại có chủ ý trong lab, không chạy password spray lớn.

Hai cách chạy: mục 2.2 (container, inline, mô hình chính) và mục 2.3 (VMware, out-of-band, bản của nhóm).

## 2.2. Chạy trên lab inline (container)

1. Yêu cầu: mục 3 hoàn tất và Elastic Agent của `sshhost` đã hoạt động (mục 3.6).
2. Từ `attacker` thử đăng nhập sai 5 lần:

```bash
for i in 1 2 3 4 5; do
  docker exec attacker sshpass -p "wrong$i" ssh \
    -o StrictHostKeyChecking=no -o PreferredAuthentications=password \
    -o PubkeyAuthentication=no -o ConnectTimeout=5 labuser@10.10.0.30 true
done
```

Hoặc dùng script của nhóm ([`src/scenarios/s2/auth_attack_simulation.sh`](src/scenarios/s2/auth_attack_simulation.sh)); script cần `bash` và `sshpass`, đã có trong image `so-attacker`:

```bash
docker cp src/scenarios/s2/auth_attack_simulation.sh attacker:/tmp/
docker exec -w /tmp attacker bash auth_attack_simulation.sh 10.10.0.30 labuser
docker cp attacker:/tmp/scenario2-auth-attack.log .
```

Phần hướng dẫn điều tra in ra cuối script nhắc `192.168.100.188` và Metasploitable 2; bỏ qua, dùng các truy vấn bên dưới.

3. Hunt (host view):

```text
event.dataset:"system.auth" AND source.ip:"10.10.0.10" AND event.outcome:"failure"
```

Nếu field khác:

```text
message:"Failed password" AND source.ip:"10.10.0.10"
```

4. Hunt (network view):

```text
event.dataset:"zeek.conn" AND source.ip:"10.10.0.10" AND destination.ip:"10.10.0.30" AND destination.port:22
event.dataset:"zeek.ssh" AND destination.ip:"10.10.0.30"
```

5. Xác minh user, source IP, host và timestamp ở cả hai view.
6. Pivot PCAP: thấy TCP handshake, SSH KEXINIT, sau đó payload được mã hóa.
7. Nếu cần alert, tạo Sigma threshold cho nhiều thất bại trong một khoảng thời gian.
8. Tạo Case `LAB Scenario 2 — SSH Authentication Brute Force Attempt`, phân loại `Authorized lab activity`.

Zeek chỉ thấy kết nối SSH, không đọc được payload. Auth log từ endpoint mới cho biết user nào bị dò và kết quả đăng nhập, vì vậy cần Elastic Agent.

## 2.3. Biến thể VMware — out-of-band (Metasploitable 2)

> Do nhóm viết và chạy trên VMware: Metasploitable 2 + `VMnet2` promiscuous, không phải mô hình inline. Giữ nguyên làm bằng chứng và để so sánh.

### Topology trên VMware

```text
Attacker Linux: 192.168.100.50 (VMnet2)
       │
       │ SSH Failed Logins (Port 22)
       ▼
Metasploitable 2 Target: 192.168.100.188 (VMnet2)
       │
       ▼ (Promiscuous vSwitch)
Security Onion Sniffing NIC: ens34 (VMnet2, Promisc, NO IP)

Security Onion Management NIC: ens33 (VMnet8 / NAT, IP 192.168.182.10, GW 192.168.182.2)
Host Analyst (Windows): 192.168.182.1 (VMware Network Adapter VMnet8)
Web SOC: https://192.168.182.10
```

### Các bước thực hiện trên VMware

1. **Chuẩn bị Metasploitable 2:**
   - Nối card mạng vào **`VMnet2`** (Custom / Isolated Lab).
   - Đặt IP tĩnh `192.168.100.188/24` trong `/etc/network/interfaces`.
   - Kiểm tra SSH đang lắng nghe: `sudo netstat -tlpn | grep :22`.
   - Tạo user kiểm thử:
     ```bash
     sudo useradd -m -s /bin/bash labuser
     echo "labuser:Lab@123456" | sudo chpasswd
     ```

2. **Cấu hình Security Onion Sniffing NIC:**
   - Card sniffing (ví dụ `ens34`) nối vào **`VMnet2`**, **không gán IP**:
     ```bash
     sudo ip link set ens34 up
     sudo ip link set ens34 promisc on
     ```

3. **Cấu hình Firewall trên Security Onion 3.3 (`so-firewall`):**
   - Mặc định Security Onion 3.3 chặn toàn bộ kết nối HTTPS (port 443) tới Web SOC.
   - Để máy Host Analyst (Windows `192.168.182.1` hoặc toàn dải `192.168.182.0/24`) truy cập được giao diện `https://192.168.182.10`, chạy lệnh sau trên terminal của Security Onion:
     ```bash
     sudo so-firewall includehost analyst 192.168.182.0/24 --apply
     ```
   - *(Lưu ý: Security Onion 3.3 dùng công cụ `so-firewall`, không dùng `so-allow` cũ).*

4. **Chạy tấn công mô phỏng từ Attacker Linux (`192.168.100.50`):**
   - Chạy script tự động:
     ```bash
     ./src/scenarios/s2/auth_attack_simulation.sh 192.168.100.188 labuser
     ```
   - Hoặc chạy Hydra:
     ```bash
     hydra -l labuser -P passlist.txt ssh://192.168.100.188 -t 2 -V
     ```

5. **Điều tra trên Security Onion SOC (Hunt):**
   - **Network metadata (Zeek):**
     ```text
     event.dataset:"zeek.conn" AND destination.port:22 AND destination.ip:"192.168.100.188"
     ```
   - **SSH metadata (Zeek):**
     ```text
     event.dataset:"zeek.ssh" AND destination.ip:"192.168.100.188"
     ```
   - **Host view (Metasploitable 2 auth log):**
     ```bash
     sudo cat /var/log/auth.log | grep sshd
     ```
     *(Thấy rõ: `Failed password for labuser from 192.168.100.50 port ... ssh2`)*.

6. **Pivot PCAP & Đóng Case:**
   - Kiểm tra PCAP: Thấy TCP handshake, SSH KEXINIT, sau đó toàn bộ payload đều được mã hóa (`Encrypted packet`).
   - Tạo Case: `LAB Scenario 2 — SSH Authentication Brute Force Attempt (VMware)`, phân loại `Authorized lab activity`.

### Điểm nhấn kiến trúc

Zeek chỉ thấy các kết nối SSH nhưng không thể giải mã payload. Auth log từ máy mục tiêu là yếu tố quyết định để xác định chính xác username bị dò quét và kết quả đăng nhập.

---

# Scenario 3 — Suspicious Web Activity

## 3.1. Scenario này nói về gì?

Kiểm tra một HTTP request đáng chú ý nhưng không khai thác thật. Analyst cần nối:

```text
HTTP request → Zeek HTTP metadata → Suricata/custom detection → PCAP → Case
```

## 3.2. Các bước

1. Mục tiêu là container `web` (nginx, `10.10.0.20`); không cần cài thêm gì.
2. Kiểm tra web:

```bash
docker exec attacker curl -sI http://10.10.0.20/
```

3. Gửi request vô hại:

```bash
docker exec attacker curl -si "http://10.10.0.20/does-not-exist?lab=SO-SCENARIO3"
docker exec attacker curl -si -A "SO-LAB-TEST" http://10.10.0.20/
```

4. Không cần mirror: request đi xuyên qua `br-inline`, sensor tự thấy.
5. Hunt:

```text
event.dataset:"zeek.http" AND destination.ip:"10.10.0.20"
```

6. Kiểm tra method, URI, status code (`404` cho đường dẫn không tồn tại), User-Agent và source IP.
7. Nếu cần alert chắc chắn, tạo custom rule chỉ tìm marker `SO-LAB-TEST`, deploy rồi gửi lại request.
8. Pivot PCAP để xem request/response.
9. Tạo Case.

## 3.3. Vì sao không dùng SQLi/XSS thật?

Mục tiêu scenario là chứng minh visibility và workflow, không phải khai thác. Marker vô hại đủ để kiểm tra pipeline.

---

# Scenario 4 — Endpoint Detection & Host Telemetry (Elastic Agent + Sysmon)

## 4.1. Scenario này nói về gì?

Kiểm tra Security Onion có phát hiện được hành vi đáng ngờ trên máy trạm (Endpoint) hay không, kể cả khi mã độc chạy ngầm hoặc kết nối mạng bị mã hóa. Kịch bản tập trung so sánh giữa **Network Visibility** và **Host Visibility**.

- ATT&CK: **T1059.001 — Command and Scripting Interpreter: PowerShell** & **T1082 — System Information Discovery**.
- Thư mục kịch bản chi tiết: [`src/scenarios/s4/`](src/scenarios/s4/)
- Script mô phỏng PowerShell: [`endpoint_simulation.ps1`](src/scenarios/s4/endpoint_simulation.ps1)
- Script mô phỏng Linux: [`endpoint_simulation.sh`](src/scenarios/s4/endpoint_simulation.sh)


> **Đặt vào lab inline (KVM):** các bước dưới do nhóm viết cho VMware (`192.168.182.x`, out-of-band). Ở lab KVM inline, nối NIC của VM Windows vào `br-int` với IP `10.10.0.50/24` và cho nó đi tới management `192.168.122.10` (ví dụ thêm NIC thứ hai trên mạng `default`); đổi các IP `192.168.182.x` trong lệnh tương ứng. Bản Linux của script ([`endpoint_simulation.sh`](src/scenarios/s4/endpoint_simulation.sh)) có thể chạy trong container `sshhost` sau khi agent hoạt động; dòng `curl` trong script trỏ `192.168.182.10`, hãy sửa thành `192.168.122.10`.

## 4.2. Topology mạng Endpoint trên VMware

```text
Security Onion (Fleet Server): 192.168.182.10 (VMnet8 / NAT, Port 8220)
       ▲
       │ Elastic Agent Ingest (SSL Encrypted)
       │
Windows Endpoint: 192.168.182.20 (VMnet8 / NAT)
       • Sysmon Driver (Event ID 1, 3, 11)
       • Elastic Agent (Enrolled to Fleet)
```

## 4.3. Các bước thực hiện

1. **Mở Tường lửa trên Security Onion 3.3 (`so-firewall`):**
   - Mặc định Security Onion 3.3 chặn cổng Web (443) và cổng tiếp nhận Agent của Fleet Server (8220).
   - Chạy các lệnh sau trên terminal của Security Onion:
     ```bash
     # Mở quyền cho Host Analyst truy cập Web SOC Console (port 443)
     sudo so-firewall includehost analyst 192.168.182.0/24 --apply

     # Mở quyền cho Endpoint kết nối tới Fleet Server (port 8220)
     sudo so-firewall includehost fleet 192.168.182.0/24 --apply
     ```
   - *(Lưu ý: Dùng `so-firewall`, không dùng `so-allow` cũ).*

2. **Lấy lệnh cài Elastic Agent từ SOC Console:**
   - Vào `https://192.168.182.10` ➔ **Administration** ➔ **Fleet** ➔ **Add Agent**.
   - Copy lệnh cài đặt PowerShell cho Windows Endpoint (bắt buộc kèm cờ `--insecure` trong lab).

3. **Cài đặt Sysmon trên Windows Endpoint:**
   - Tải file thực thi `sysmon64.exe` và file cấu hình `sysmonconfig.xml` (SwiftOnSecurity).
   - Cài đặt với quyền Admin:
     ```cmd
     sysmon64.exe -i sysmonconfig.xml -accepteula
     ```

4. **Chạy mô phỏng hành vi tấn công:**
   - Chạy script tự động:
     ```powershell
     .\src\scenarios\s4\endpoint_simulation.ps1
     ```
   - Hoặc chạy lệnh PowerShell mã hóa Base64 (`-EncodedCommand`):
     ```powershell
     powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Write-Output 'SO-LAB-POWERSHELL-MARKER-2026'"
     powershell.exe -NoProfile -WindowStyle Hidden -EncodedCommand <BASE64_PAYLOAD>
     ```

5. **Điều tra trên Security Onion SOC (Hunt):**
   - **Tìm log Process Creation (Sysmon Event ID 1):**
     ```text
     event.code:1 AND process.command_line:*SO-LAB-POWERSHELL*
     ```
   - **Tìm lệnh PowerShell thực thi Base64:**
     ```text
     process.name:"powershell.exe" AND process.command_line:*-EncodedCommand*
     ```
   - **Xác minh các trường bằng chứng:** Host (`host.hostname`), User (`user.name`), Parent Process (`process.parent.name`), Command Line nguyên bản và Hash SHA256.

6. **Tương quan và đóng Case:**
   - Tạo Detection Rule cho kỹ thuật PowerShell mã hóa.
   - Tạo Case `LAB Scenario 4 — Suspicious PowerShell Execution on Windows Endpoint`, phân loại `Authorized lab activity`.

## 4.4. Điểm nhấn kiến trúc

Network sensor (Zeek/Suricata) chỉ thấy lưu lượng mạng nhưng không thể thấy được tiến trình nào sinh ra kết nối đó nếu traffic bị mã hóa. Elastic Agent kết hợp Sysmon cung cấp ngữ cảnh đầy đủ: Process ID, Parent Process, Hash và Command Line chi tiết.

---

# Scenario 5 — Network Visibility (inline, containers)

## 5.1. Scenario này nói về gì?

Trả lời câu hỏi: *khi Security Onion nằm inline, nó thấy gì và không thấy gì?*

| Đường đi của traffic | Sensor có thấy không? | Vì sao |
|---|---|---|
| `attacker` → `web` (EXT → INT) | **Có** | Đi xuyên qua `br-inline` |
| `sshhost` → `web` (cùng INT) | **Không** | Không rời segment INT, không qua sensor |
| Nội dung payload mã hóa | **Chỉ metadata** | Zeek ghi connection/SSL, không đọc được nội dung |
| Khi sensor dừng | Mạng EXT ↔ INT **đứt** | Fail-closed, chứng minh sensor nằm trên đường đi |

Chuỗi điều tra: `Hunt (zeek.conn / zeek.http) → Alerts → PCAP → Case`.

## 5.2. Các bước

1. Yêu cầu: mục 3 hoàn tất. Trong VM Security Onion, bắt packet trước:

```bash
sudo timeout 120 tcpdump -nn -i bond0 'host 10.10.0.20'
```

2. Tạo traffic EXT → INT (qua sensor):

```bash
date -Is
docker exec attacker curl -s -o /dev/null -w '%{http_code}\n' -A "SO-LAB-NET" http://10.10.0.20/
docker exec attacker curl -s -o /dev/null -w '%{http_code}\n' "http://10.10.0.20/does-not-exist?lab=SO-SCENARIO5"
docker exec attacker nmap -sT -Pn -p 22,80,443 10.10.0.20
```

3. Tạo traffic **cùng segment** làm đối chứng (không qua sensor):

```bash
docker exec sshhost curl -s -o /dev/null -A "SO-LAB-EASTWEST" http://10.10.0.20/
```

4. Hunt traffic EXT → INT:

```text
event.dataset:"zeek.conn" AND source.ip:10.10.0.10 AND destination.ip:10.10.0.20
event.dataset:"zeek.http" AND destination.ip:10.10.0.20
```

5. Hunt đối chứng. Tìm chuỗi `SO-LAB-EASTWEST` trong dữ liệu `zeek.http` (tên field User-Agent có thể khác nhau). **Mong đợi: không có kết quả.** Nếu có kết quả, traffic đang đi đường khác và mô hình inline chưa đúng; kiểm tra lại bước 3.5.
6. Kiểm tra Alerts với source `10.10.0.10`. Nmap có thể kích hoạt rule scan, nhưng không đảm bảo; không có alert thì không ghi "Suricata phát hiện".
7. Thử fail-closed (chỉ làm trong lab, báo trước cho người dùng chung lab). Trong VM:

```bash
sudo ip link set br-inline down
```

Trên host:

```bash
docker exec attacker curl -s --max-time 3 -o /dev/null -w '%{http_code}\n' http://10.10.0.20/ ; echo "exit=$?"
```

Mong đợi: không nhận được `200`, thường kèm timeout. Khôi phục ngay:

```bash
sudo ip link set br-inline up
```

SOC vẫn truy cập được vì management (`enp1s0`) không đi qua bridge.

8. Pivot PCAP cho một request HTTP ở bước 2 và xác minh method, URI, User-Agent `SO-LAB-NET`.
9. Điền bảng "Sensor có thấy không?" ở mục 5.1 bằng bằng chứng thực tế.
10. Tạo Case:

```text
Title: LAB Scenario 5 — Network Visibility (inline)
Source: 10.10.0.10
Target: 10.10.0.20
Disposition: Authorized lab activity
```

## 5.3. Bằng chứng cần lưu

- Ảnh `tcpdump` trên `bond0`.
- Ảnh Hunt có `zeek.conn` và `zeek.http` cho EXT → INT.
- Ảnh Hunt đối chứng **không** có `SO-LAB-EASTWEST`.
- Kết quả bước fail-closed (trước/sau).
- PCAP và alert, nếu thực sự có.

## 5.4. Vì sao scenario này quan trọng?

Inline cho sensor góc nhìn chắc chắn với mọi thứ đi qua nó, nhưng chỉ những thứ đó. Traffic đông-tây trong cùng segment cần chính sách mạng khác (đặt thêm sensor/segment hoặc dùng telemetry từ host, xem Scenario 6).

---

# Scenario 6 — Host Visibility (containers + Elastic Agent)

## 6.1. Scenario này nói về gì?

Chỉ ra thông tin mà network sensor **không thể** có. Phiên SSH được mã hóa nên Zeek chỉ thấy kết nối tới cổng 22; host cho biết user nào đăng nhập, từ IP nào, đã chạy tiến trình gì.

ATT&CK: **T1078 — Valid Accounts** và **T1059.004 — Unix Shell**.

Khác Scenario 2 (nhiều lần đăng nhập **thất bại**): đây là một phiên đăng nhập **thành công**, rồi đối chiếu hai view của cùng một sự kiện.

Giới hạn: container dùng chung kernel với host, nên agent chỉ thấy log và tiến trình trong container và chỉ có System integration. Đây là giả lập nhẹ, không thay thế Elastic Defend trên máy thật (Scenario 4).

## 6.2. Các bước

1. Yêu cầu: mục 3 hoàn tất và agent của `sshhost` hoạt động (mục 3.6). Xác nhận trong Hunt:

```text
host.name:"sshhost"
```

2. Từ `attacker` đăng nhập thành công và tạo hoạt động trên host:

```bash
date -Is
docker exec attacker sshpass -p 'LabPass-2026!' ssh -o StrictHostKeyChecking=no \
  labuser@10.10.0.30 'id; touch /tmp/SO-LAB-HOST-MARKER; nohup sleep 600 >/dev/null 2>&1 & echo started'
```

3. **Network view** (Hunt):

```text
event.dataset:"zeek.conn" AND source.ip:10.10.0.10 AND destination.ip:10.10.0.30 AND destination.port:22
```

Ghi lại: thời lượng, số byte, trạng thái kết nối. Không có user, không có lệnh.

4. **Host view** (Hunt):

```text
event.dataset:"system.auth" AND source.ip:10.10.0.10 AND event.outcome:"success"
```

Ghi lại: `user.name`, `source.ip`, `host.name`, thời điểm đăng nhập.

5. Tiến trình trên host. Thử:

```text
host.name:"sshhost" AND process.name:"sleep"
```

Nếu System integration không thu process, ghi rõ giới hạn đó. Có thể lấy "sự thật nền" từ container để đối chiếu (đây không phải bằng chứng từ Security Onion):

```bash
docker exec sshhost ps -ef | grep 'sleep 600'
docker exec sshhost ls -l /tmp/SO-LAB-HOST-MARKER
```

Nếu có Osquery manager, dùng truy vấn trực tiếp như `SELECT pid, name, cmdline FROM processes WHERE name = 'sleep';`. Nếu không có, ghi "không áp dụng".

6. Điền bảng so sánh với dữ liệu thực tế:

| Câu hỏi | Network view | Host view |
|---|---|---|
| Ai kết nối? | `10.10.0.10` | `10.10.0.10` |
| Dùng tài khoản nào? | Không biết | `labuser` |
| Thành công hay thất bại? | Không chắc | `success` |
| Đã chạy lệnh gì? | Không biết (mã hóa) | Tiến trình / marker file |

7. Tạo Case, đính kèm hai view và ghi rõ đây là authorized lab test.

## 6.3. Vì sao container thay cho VM?

Giảm tài nguyên và thời gian dựng, dễ xóa và dựng lại. Đổi lại, container không phải máy thật: đừng dùng kết quả này để kết luận về khả năng của Elastic Defend/Endpoint.

---

# Scenario 7 — Honeypot

## 7.1. Scenario này nói về gì?

OpenCanary giả lập các service dễ bị chú ý. Bất kỳ kết nối nào tới service đó đều đáng điều tra vì không có lý do hợp lệ trong lab.

## 7.2. Các bước

1. Chạy `canary` như container trên `--network none`, nối vào `br-int` như các container khác (`attach canary br-int eth1 10.10.0.40/24`). Không nối Internet hoặc bridged network.
2. Cài OpenCanary trong image theo tài liệu đúng phiên bản (Python, `opencanaryd`).
3. Bật một số service giả như SSH/HTTP/FTP.
4. Cấu hình gửi log về Security Onion qua syslog/integration. Container `--network none` không có đường tới management; cần cấp thêm đường như `sshhost` (mục 3.6) hoặc chuyển log bằng cách khác.
5. Kiểm tra service:

```bash
docker exec canary ss -lnt
```

6. Từ `attacker` tạo một kết nối đơn giản:

```bash
docker exec attacker nc -vz 10.10.0.40 22
```

7. Hunt/Alerts theo `10.10.0.40`, source IP, port và thời gian.
8. Nếu không có event, kiểm tra remote logging và sensor trước khi test lại. Zeek vẫn nên thấy kết nối vì nó đi xuyên sensor, ngay cả khi log OpenCanary chưa về.
9. Tạo Case với source IP, service, timestamp và alert/log.

## 7.3. Vì sao honeypot hữu ích?

Honeypot giảm nhiễu: một connection tới service giả thường có độ nghi ngờ cao hơn traffic tới server production.

---

# 8. Checklist bằng chứng

Mỗi scenario cần lưu:

- [ ] Topology và IP.
- [ ] Timestamp/timezone.
- [ ] Lệnh hoặc request test.
- [ ] Tcpdump hoặc endpoint telemetry.
- [ ] Zeek/Hunt event.
- [ ] Suricata/Sigma alert nếu thực sự có.
- [ ] PCAP nếu thực sự truy xuất được.
- [ ] Case ID.
- [ ] Cleanup sau test.

Riêng mô hình inline, lưu thêm:

- [ ] `cat /proc/net/bonding/bond0` cho thấy `tap-s1` là slave.
- [ ] `tcpdump -i br-inline` thấy traffic của `attacker`.
- [ ] Đối chứng cùng segment không xuất hiện trong Hunt.
- [ ] Kết quả fail-closed (nếu thực hiện).

Cleanup: xem mục 3.7 (inline) và Scenario 1, bước 7 (out-of-band).
