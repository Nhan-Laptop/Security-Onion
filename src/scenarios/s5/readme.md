# Scenario 5 — Network Visibility (inline, containers)

Các container ping và nói chuyện với nhau; Security Onion nằm **inline** giữa chúng nên thấy từng sự kiện.

- **Kỹ thuật ATT&CK:** không áp dụng. Đây là kịch bản baseline về khả năng quan sát, không phải một cuộc tấn công.
- **Câu hỏi cần trả lời:** *Container A nói chuyện với container B thì Security Onion có thấy không? Thấy ở mức nào: metadata, nội dung, hay chỉ có kết nối? Điều gì xảy ra khi sensor dừng?*
- **Trạng thái (16/11/2026, Security Onion 3.4.0):** đã xác minh trên VM thật toàn bộ chuỗi: `zeek.conn`, `zeek.dns`, `zeek.http`, Suricata alert (luật có sẵn và 3 luật SO-LAB), PCAP, Case, fail-closed và đối chứng cùng cổng (xem mục 8). Video demo: `video/` (mục 11).

---

## 1. Vì sao cần mỗi container một cổng

Nếu hai container dùng chung một segment, chúng nói chuyện trực tiếp với nhau và Security Onion không thấy gì. Muốn sensor thấy mọi cặp, mỗi container phải đứng sau một cổng riêng của sensor, và Security Onion đóng vai một cái switch.

```text
 attacker ─ br-attacker ─┐                             ┌─ br-web ─ web
 10.10.0.10              │                             │  10.10.0.20
                         ├── Security Onion VM ────────┤
 db ─────── br-db ───────┤   br-inline (L2, không IP)  ├─ br-dns ─ dns
 10.10.0.21              │            │                │  10.10.0.53
                         └────────────┼────────────────┘
                              tc mirred (ingress, mọi NIC)
                                      ▼
                          tap-s0 ⇄ tap-s1 ─► bond0 ─► Suricata / Zeek / PCAP
```

- Mỗi `br-<tên>` là một bridge của host, **không có IP**, chỉ có hai cổng: veth của container và một NIC của VM.
- Trong VM, bốn NIC nằm chung `br-inline`, nên cả lab là một subnet `10.10.0.0/24`, không cần định tuyến.
- Chỉ mirror **ingress** của từng NIC. Một gói `web → db` vào VM đúng một lần qua NIC của `web`, nên Zeek ghi một lần. Mirror cả egress sẽ nhân đôi.
- Mọi container dùng `--network none`. Nếu để Docker bridge, hai container có thể nói chuyện với nhau mà bỏ qua sensor.

| Container | IP | Chạy gì | NIC trong VM (MAC) |
|---|---|---|---|
| `attacker` | `10.10.0.10` | `sleep`; chạy `curl`, `nmap`, `dig`, `ping` | `52:54:00:5a:00:10` |
| `web` | `10.10.0.20` | nginx, cổng 80 | `52:54:00:5a:00:20` |
| `db` | `10.10.0.21` | listener giả cổng 3306 (banner `SO-LAB-DB-READY`) | `52:54:00:5a:00:21` |
| `dns` | `10.10.0.53` | dnsmasq, trả lời `*.lab` | `52:54:00:5a:00:53` |

Security Onion management giữ nguyên `192.168.122.10`, tách khỏi đường dữ liệu.

## 2. Cấu trúc thư mục

| File | Vai trò |
|---|---|
| `readme.md` | Tài liệu này |
| `Dockerfile` | Một image `so-lab` (alpine + bash, curl, iputils, dig, nc, nmap, nginx, dnsmasq) dùng cho cả 4 container |
| `web/default.conf`, `web/index.html` | Cấu hình nginx và trang mẫu có marker `SO-LAB-WEB` |
| `dns/dnsmasq.conf` | Bản ghi `attacker.lab`, `web.lab`, `db.lab`, `dns.lab` |
| `lab-host.sh` | **Chạy trên host:** dựng bridge, container, gắn NIC vào VM |
| `lab-so.sh` | **Chạy trong VM Security Onion:** `br-inline`, mirror, `bond0` |
| `generate-traffic.sh` | Sinh traffic giữa các container, có marker `SO-LAB` |
| `local.rules` | Ba luật Suricata chỉ khớp traffic có marker |

## 3. Yêu cầu

- VM Security Onion đang chạy, SOC truy cập được qua `https://192.168.122.10`, và đã có interface sniffing `bond0`. Domain libvirt mặc định là `rocky9`; với VM cài mới (Security Onion 3.4.0, STANDALONE) domain là `securityonion`, nên chạy `DOMAIN=securityonion ./lab-host.sh up`.
- Trong VM cần lệnh `tc`: bản cài 3.4.0 không có sẵn, cài bằng `sudo dnf install -y iproute-tc`.
- Host có Docker (không cần `docker compose`; script dùng `docker run`), `ethtool`, và quyền `sudo` cho `ip`, `iptables`, `nsenter`. Người dùng cần dùng được Docker không qua sudo (nhóm `docker`).
- Nếu `docker build` báo `temporary error` khi tải gói Alpine (Docker bridge trên host không ra Internet), build trước bằng `docker build --network host -t so-lab .`; `lab-host.sh` sẽ dùng lại image đã có. Container của lab chạy `--network none` nên không bị ảnh hưởng.
- Người dùng chạy được `virsh -c qemu:///system` (đã kiểm tra: không cần `sudo`).
- VM có đủ cổng PCIe trống. Đã kiểm tra: VM `q35` có 14 cổng, 7 đang dùng, còn 7 trống; đủ cho 4 NIC mới.
- Nếu còn mirror của Scenario 1 trên `vnet*` của host, gỡ trước để traffic cũ không lẫn vào `bond0`:

```bash
sudo tc filter show dev vnet5 ingress    # tên tap có thể khác, xem 'virsh domiflist linux2024'
```

> **Chỉ chạy trên máy lab của bạn.** Script thêm bridge, luật `iptables`, và NIC vào VM; `down` gỡ lại đúng những thứ đó.

## 4. Chuẩn bị môi trường

### 4.1. Trên host

```bash
cd src/scenarios/s5
./lab-host.sh up
```

Script làm theo thứ tự: build image `so-lab` nếu chưa có; tạo `br-attacker`, `br-web`, `br-db`, `br-dns` (không IP, tắt IPv6); mở `DOCKER-USER` cho từng bridge; hot-plug 4 NIC (MAC cố định ở bảng trên) vào VM; chạy 4 container; nối mỗi container vào bridge của nó bằng một cặp veth (`eth1` trong container).

Kiểm tra:

```bash
./lab-host.sh status
virsh -c qemu:///system domiflist rocky9    # phải có thêm 4 NIC, source br-*
```

Chưa ping được ở bước này: Security Onion chưa nối các NIC với nhau.

### 4.2. Trong VM Security Onion

Chép script vào VM rồi chạy:

```bash
scp src/scenarios/s5/lab-so.sh nhan@192.168.122.10:~/
ssh nhan@192.168.122.10
sudo ./lab-so.sh up
```

Nếu `scp`/`ssh` bị tường lửa Security Onion chặn, mở trong console `virt-manager` rồi dán nội dung file, hoặc mở SSH qua `so-firewall` (tên hostgroup cần đối chiếu với bản 3.3).

Script tìm 4 NIC **theo MAC** (không đoán tên `enpXsY`), rồi:

1. Gộp chúng vào `br-inline` (không IP, `promisc on`); đặt `bridge-nf-call-iptables=0` nếu có, để iptables của VM không chặn frame bridge.
2. Tạo cặp veth `tap-s0`/`tap-s1`.
3. Gắn `tc mirred` ở ingress của từng NIC, mirror sang `tap-s0`.
4. Thêm `tap-s1` vào `bond0` làm interface sniffing.

Cấu hình **không bền qua reboot**; chạy lại `up` sau khi khởi động lại VM (script chạy lặp lại được).

### 4.3. Kiểm tra đường đi

Trong VM, mở hai cửa sổ và theo dõi trước:

```bash
sudo tcpdump -nn -i br-inline -c 10 icmp
sudo tcpdump -nn -i bond0 -c 10 icmp
```

Trên host:

```bash
docker exec web ping -c 3 10.10.0.21
```

Điều kiện để tiếp tục:

- `ping` thông.
- Cả `br-inline` **và** `bond0` đều thấy ICMP. Chỉ thấy ở `br-inline` thì đường đi đã đúng nhưng pipeline sniffing chưa nhận traffic (xem mục 8).
- `cat /proc/net/bonding/bond0` liệt kê `tap-s1` là slave.

`sudo ./lab-so.sh status` in cổng của bridge, slave của bond, và bộ đếm mirror từng NIC; bộ đếm phải tăng khi có traffic.

**Nếu `ping` không thông, không chạy tiếp kịch bản.** Truy vết bằng `tcpdump -i br-<tên>` trên host và `tcpdump -i <NIC>` trong VM để biết gói rơi ở đâu.

## 5. Chạy kịch bản

```bash
./generate-traffic.sh          # tất cả; hoặc: icmp | tcp | dns | http
```

Script in mốc thời gian đầu và cuối để chọn khoảng thời gian trong Hunt. Các hành vi:

| Nhóm | Lệnh (trong container) | Marker |
|---|---|---|
| ICMP | `web → db`, `db → dns`, `attacker → web` (`ping -c 3`) | Padding `SO-LAB-ICMP` |
| TCP đông-tây | `web → db:3306`, `attacker → db:3306` | Payload `SO-LAB-DB-PROBE` |
| DNS | `web`, `db`, `attacker` hỏi `db.lab`/`web.lab` tới `dns` | Tên `*.lab` |
| HTTP | `attacker → web` | User-Agent `SO-LAB-NET`; một URL `404` |

Toàn bộ là traffic vô hại, không có khai thác.

## 6. Điều tra trong SOC

Chọn đúng khoảng thời gian (dùng mốc do script in ra). **Không** dùng truy vấn mặc định của Hunt, vì nó chỉ hiện log Elastic Agent. Tên field có thể khác; mở một event để xác nhận.

| Câu hỏi | Truy vấn Hunt | Mong đợi |
|---|---|---|
| Container nào ping nhau? | `event.dataset:"zeek.conn" AND source.ip:10.10.0.20 AND destination.ip:10.10.0.21` | Kết nối `icmp` của `web → db` |
| Mọi kết nối trong lab | `event.dataset:"zeek.conn" AND source.ip:10.10.0.0/24 AND destination.ip:10.10.0.0/24` | Đủ các cặp đã chạy |
| TCP tới "database" | `event.dataset:"zeek.conn" AND destination.port:3306` | Hai nguồn: `web` và `attacker` |
| Ai hỏi tên gì? | `event.dataset:"zeek.dns"` | Truy vấn `db.lab`, `web.lab` và câu trả lời |
| Request HTTP | `event.dataset:"zeek.http" AND destination.ip:10.10.0.20` | `GET /` → 200, `GET /does-not-exist` → 404, UA `SO-LAB-NET` |

Chuỗi điều tra: Hunt → Alerts → PCAP → Case. Với một request HTTP, pivot sang PCAP và xác minh method, URI, User-Agent.

### Mức nhìn thấy theo giao thức

| Traffic | Metadata | Nội dung |
|---|---|---|
| ICMP | Có | Có (padding trong PCAP) |
| DNS | Có | Có (tên truy vấn và kết quả) |
| HTTP | Có | Có |
| TCP thô tới `3306` | Có | Có (banner, payload trong PCAP) |
| SSH, TLS (nếu thêm sau) | Có | **Không** (mã hóa) |

## 7. Phát hiện và các đối chứng

### 7.1. Suricata alert

Thêm luật trong `local.rules` qua SOC → **Detections → Create** (engine Suricata), deploy, rồi chạy lại `./generate-traffic.sh`:

| SID | Khớp | Sinh bởi |
|---|---|---|
| 1000501 | ICMP echo có `SO-LAB-ICMP` | nhóm `icmp` |
| 1000502 | TCP tới cổng 3306 có `SO-LAB-DB-PROBE` | nhóm `tcp` |
| 1000503 | HTTP User-Agent `SO-LAB-NET` | nhóm `http` |

Có `zeek.conn` không đồng nghĩa có alert. Chỉ ghi "Suricata phát hiện" khi thấy alert trong **Alerts**. Sau demo, disable ba luật này.

### 7.2. Fail-closed: chứng minh sensor nằm trên đường đi

Trong VM:

```bash
sudo ip link set br-inline down
```

Trên host:

```bash
docker exec web ping -c 3 -W 1 10.10.0.21     # mong đợi: 100% packet loss
```

Khôi phục ngay:

```bash
sudo ip link set br-inline up
```

SOC vẫn truy cập được vì management (`enp1s0`) không đi qua bridge. Báo trước nếu có người khác dùng chung lab.

### 7.3. Đối chứng: cùng cổng thì sensor không thấy (tùy chọn)

Nối thêm một container `ghost` vào **cùng** `br-web` (không gắn NIC mới cho VM) rồi cho `ghost` và `web` nói chuyện với nhau. Chúng đi qua bridge của host, không qua Security Onion, nên Hunt **không** có kết quả. Đây là bằng chứng "thấy được" phụ thuộc vào việc traffic có đi qua sensor.

## 8. Trạng thái xác minh

### Đã xác minh trên VM thật (04/11/2026)

| Giả định | Bằng chứng |
|---|---|
| Hot-plug 4 NIC khi VM đang chạy | `virsh domiflist rocky9` có thêm `vnet3`–`vnet6` trên `br-attacker`, `br-web`, `br-db`, `br-dns` |
| VM làm bridge được; libvirt, Docker và iptables của VM không chặn frame | `docker exec web ping 10.10.0.21` thông 3/3, `ttl=64` (cùng L2) |
| Gói đi xuyên qua `br-inline` | `tcpdump -i br-inline` thấy ICMP request và reply |
| `veth` `tap-s1` làm slave của `bond0` được | `/proc/net/bonding/bond0` liệt kê `tap-s1`, `MII Status: up`, 10000 Mbps |
| Mỗi gói được mirror **đúng một lần** | `tcpdump -i bond0 icmp`: seq 1, 2, 3 mỗi seq một request và một reply, `0 packets dropped` |
| Sensor thấy mọi cặp, không chỉ cặp qua cổng ngoài | `bond0` thấy cả `web ↔ db` lẫn `db ↔ dns` |
| Zeek ghi `zeek.conn` từ traffic trên `bond0` | Hunt (`Last 1 hours`) có 4 event `zeek.conn` của `web → db` (10.10.0.20 → 10.10.0.21): hai `icmp` lúc 09:26:10 và 09:29:43, hai `tcp` cổng 3306 lúc 09:30:01 và 09:30:46. ICMP hiển thị `source.port=8`, `destination.port=0` (type/code ICMP) |

### Đã xác minh trên VM cài mới, Security Onion 3.4.0 STANDALONE (16/11/2026)

Bằng chứng gốc (output terminal, ảnh SOC) nằm trong `video/captures/` và `video/soc/`.

| Giả định | Bằng chứng |
|---|---|
| Dựng lại lab trên VM mới (`DOMAIN=securityonion`) | `domiflist` có `vnet8`–`vnet11` trên 4 `br-<tên>`; `bond0` có slave `enp2s0` và `tap-s1` |
| Mirror đúng một lần | `tcpdump` trên `br-inline` và `bond0` cùng thấy 3 request + 3 reply, cùng seq |
| **Checksum offload làm Zeek bỏ qua nội dung** | Lần chạy đầu chỉ có `zeek.conn` + `zeek.weird` (`bad_TCP_checksum`, `bad_UDP_checksum`), mỗi luồng HTTP/DNS sinh 2 bản ghi conn. Sửa: `ethtool -K eth1 tx off` trong mỗi container (đã thêm vào `lab-host.sh`). Sau khi sửa, Zeek ghi `dns.log`, `http.log` |
| Zeek ghi `zeek.dns` | Hunt: `db.lab → 10.10.0.21`, `web.lab → 10.10.0.20`, `NOERROR` từ web, db, attacker |
| Zeek ghi `zeek.http` | Hunt: `GET /` → 200 và `GET /does-not-exist?lab=SO-SCENARIO5` → 404, `http.useragent: SO-LAB-NET` |
| Tên field Hunt mục 6 dùng được trên 3.4.0 | `event.dataset`, `source.ip`, `destination.ip`, `destination.port`, `dns.query.name`, `http.uri`, `http.useragent` đều trả kết quả |
| Suricata alert với luật có sẵn | `GPL ICMP PING *NIX`, `ET SCAN Suspicious inbound to mySQL port 3306` cho traffic giữa container |
| Suricata alert với `local.rules` | 3 luật thêm qua Detections → Create (Language Suricata, License None), bật Enabled; sau khi chạy lại traffic: `SO-LAB ICMP echo with marker` (6), `SO-LAB HTTP marker User-Agent` (2), `SO-LAB east-west connect to db:3306` (2) |
| PCAP pivot | Hunt `zeek.http` → giá trị `source.ip` → Actions → PCAP: thấy nguyên văn request `User-Agent: SO-LAB-NET` và response `SO-LAB-WEB` |
| Fail-closed (7.2) | `br-inline` DOWN → `web` ping `db` mất 100%; SOC vẫn trả `302` qua `enp1s0`; bật lại → 0% loss |
| Đối chứng cùng cổng (7.3) | `ghost` 10.10.0.99 trên `br-web`: ping/HTTP tới `web` thông (RTT ~0.04 ms); Hunt 0 kết quả; `conn.log` (cập nhật sau đó) có 0 dòng chứa 10.10.0.99 |
| Case | Case "LAB Scenario 5 - Network Visibility (inline)" đã tạo trong SOC |

Ghi chú khi thực hiện: form Detections → Create tự chèn template khi chọn Language; chọn Language và License trước, rồi mới xóa và dán luật. Log mất khoảng 2–3 phút để xuất hiện trong Hunt.

### Còn chưa xác minh

| # | Giả định | Cách kiểm tra | Nếu sai |
|---|---|---|---|
| 1 | Security Onion không có chế độ IPS/drop chính thức | Đối chiếu tài liệu 3.x | "Inline" ở đây là in-path; phát hiện kiểu IDS, không chặn |

Giới hạn của mô hình: Security Onion là điểm lỗi duy nhất của lab (xem 7.2); container dùng chung kernel với host nên chỉ phù hợp cho kịch bản mạng, không đại diện cho máy thật. Cấu hình `tc`, `veth`, `br-inline` mất khi reboot VM; chạy lại `sudo ./lab-so.sh up`.

## 9. Bằng chứng cần lưu

Đã thu ngày 16/11/2026 (`video/captures/*.txt`, `video/soc/*.jpg`):

- [x] `cat /proc/net/bonding/bond0` có `tap-s1` (`03-lab-so-up.txt`).
- [x] `tcpdump` trên `br-inline` và `bond0` cùng thấy ICMP (`05-tcpdump.txt`).
- [x] Ảnh Hunt cho từng truy vấn ở mục 6 (`soc/01`–`05`).
- [x] Một event `zeek.http` và PCAP của nó (`soc/05-hunt-http.jpg`, `soc/08-pcap.jpg`).
- [x] Alert Suricata (`soc/07a-alerts-builtin.jpg`, `soc/07-alerts.jpg`).
- [x] Kết quả fail-closed trước/sau (`07-failclosed.txt`, `08-failclosed-restore.txt`).
- [x] Đối chiếu cùng cổng (`09-ghost.txt`, `soc/09-hunt-ghost.jpg`).
- [x] Case trong SOC (`soc/10-case.jpg`).

Case mẫu:

```text
Title: LAB Scenario 5 — Network Visibility (inline)
Nguồn: attacker 10.10.0.10, web 10.10.0.20
Đích:  db 10.10.0.21, dns 10.10.0.53
Disposition: Authorized lab activity
```

## 10. Dọn dẹp

Trong VM, rồi trên host:

```bash
sudo ./lab-so.sh down      # trong VM Security Onion
./lab-host.sh down         # trên host: gỡ NIC khỏi VM, xóa container, veth, bridge, luật iptables
```

Disable ba luật SO-LAB trong Detections nếu đã bật. Không xóa qdisc hoặc filter không thuộc bài lab.

## 11. Video demo

Thư mục `video/` dựng video trình bày kịch bản (~6 phút, 1920×1080, chú thích tiếng Việt, có nhạc nền) từ 3 SVG giới thiệu, output terminal và ảnh SOC thật. Xem `video/README.md`.
