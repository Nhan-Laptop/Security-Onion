# Bản nháp mục 4.2 cho báo cáo (Word): Kịch bản 5 — Network Visibility (inline, container)

Dành để dán vào `NT204.P21.ANTT_G12-A32-SecurityOnion.docx` như một mục mới **4.2**, ngay sau mục 4.1 và trước Chương 6. Giữ đúng khung heading của các mục 4.x khác: Mục tiêu, Ngữ cảnh và Mô hình triển khai, Quy trình triển khai, Kết quả và đánh giá.

Ảnh dùng trong bản nháp nằm trong `evidence/`: hai sơ đồ icon (`s5-01`, `s5-02`), tám ảnh terminal dựng lại từ nhật ký lệnh thật (`s5-03` đến `s5-07`, `s5-15` đến `s5-17`) và chín ảnh chụp SOC thật (`s5-08` đến `s5-14`, `s5-18`, `s5-19`); số trong tên file trùng với số hình `Hình 4.2-n`. Phần "Ghi chú cho người duyệt" ở cuối không đưa vào báo cáo.

---

## 4.2. Kịch Bản 5: Network Visibility (Inline, Container)

*Xem Video Demo tại:* [bổ sung liên kết video sau khi tải lên]

### 4.2.1. Mục tiêu

Kịch bản này là kịch bản nền (baseline) về khả năng quan sát mạng, không phải một cuộc tấn công, nên không áp dụng kỹ thuật MITRE ATT&CK nào. Một nhóm container giả lập các máy trong mạng nội bộ ping, truy vấn DNS, gọi HTTP và kết nối TCP với nhau; Security Onion nằm **inline** giữa các container (mọi gói tin đều đi xuyên qua nó) nên thấy từng sự kiện.

Mục tiêu là trả lời ba câu hỏi:

- Container A nói chuyện với container B thì Security Onion có thấy không?
- Thấy ở mức nào: chỉ có kết nối (metadata), hay cả nội dung?
- Điều gì xảy ra khi sensor dừng (chứng minh sensor thật sự nằm trên đường đi của gói tin)?

Cần lưu ý "inline" ở đây nghĩa là **nằm trên đường đi nhưng vẫn là IDS**: Security Onion ghi nhận và cảnh báo, không chặn gói tin.

### 4.2.2. Ngữ cảnh và Mô hình triển khai

#### 4.2.2.1. Ngữ cảnh

Nếu hai container dùng chung một đoạn mạng (segment), chúng nói chuyện trực tiếp với nhau và Security Onion không thấy gì, kể cả khi sensor cùng mạng. Muốn sensor thấy **mọi cặp** máy, mỗi container phải đứng sau một cổng riêng của sensor, và Security Onion đóng vai một cái switch. Đây là khác biệt so với Kịch bản 1 (out-of-band), nơi sensor chỉ nhận bản sao traffic của một máy mục tiêu.

Chỉ Security Onion là máy ảo; các máy còn lại là container Docker nhẹ, nên cả lab chạy được trên một laptop.

#### 4.2.2.2. Mô hình triển khai

*[Chèn hình `evidence/s5-01-topology.png`, đặt chú thích: Hình 4.2-1 — Mô hình triển khai Kịch bản 5]*

Mỗi container có **một bridge riêng** `br-<tên>` trên host (không có địa chỉ IP, chỉ có hai cổng: veth của container và một card mạng ảo của máy ảo Security Onion). Trong máy ảo, bốn card mạng này được gom vào bridge `br-inline` (lớp 2, không IP), nên cả lab là một mạng `10.10.0.0/24` và không cần định tuyến. Trên **ingress** của từng card mạng có một bộ lọc `tc mirred` sao chép gói sang veth `tap-s0`; đầu kia `tap-s1` được thêm vào `bond0`, interface mà Suricata, Zeek và PCAP đọc. Analyst truy cập SOC qua card quản lý `192.168.122.10`, tách khỏi đường dữ liệu.

Ba quyết định thiết kế quan trọng:

- Chỉ sao chép **ingress**. Một gói `web → db` đi vào máy ảo đúng một lần qua card mạng của `web`, nên Zeek ghi đúng một lần. Sao chép cả egress sẽ nhân đôi.
- Mọi container chạy với `--network none`. Nếu để Docker bridge, hai container có thể nói chuyện với nhau mà bỏ qua sensor.
- Mỗi container một bridge riêng. Đặt hai container chung một bridge là cách làm đối chứng (xem mục 4.2.4): sensor sẽ không thấy chúng.

#### 4.2.2.3. Mô tả các thành phần

*[Chèn hình `evidence/s5-02-components.png`, chú thích: Hình 4.2-2 — Các thành phần của Kịch bản 5]*

Lab gồm 27 đối tượng thuộc ba lớp: trên host (4 container, 4 bridge, 4 veth, 4 card mạng ảo), trong Security Onion (`br-inline`, 4 bộ lọc `tc mirred`, cặp `tap-s0`/`tap-s1`, `bond0`) và lớp cảm biến cùng giao diện (Suricata, Zeek, PCAP, SOC). Bốn container dùng chung một image `so-lab` (Alpine), vai trò do lệnh chạy quyết định:

| Container | IP | Vai trò | MAC card mạng trong VM |
|---|---|---|---|
| `attacker` | `10.10.0.10` | Máy nguồn: chạy `curl`, `dig`, `ping`, `nmap` | `52:54:00:5a:00:10` |
| `web` | `10.10.0.20` | nginx, cổng 80, trang có marker `SO-LAB-WEB` | `52:54:00:5a:00:20` |
| `db` | `10.10.0.21` | "Database" giả, nghe cổng 3306, trả banner `SO-LAB-DB-READY` | `52:54:00:5a:00:21` |
| `dns` | `10.10.0.53` | dnsmasq, trả lời tên miền `*.lab` | `52:54:00:5a:00:53` |

### 4.2.3. Quy trình triển khai

#### 4.2.3.1. Cấu hình phần cứng

Dùng cùng máy chủ vật lý và môi trường **KVM/QEMU + libvirt** như Kịch bản 1 (Dell Inspiron 15 3530, Intel Core i7-1355U, RAM 32 GB, SSD NVMe 512 GB, Ubuntu Linux). Máy ảo và công cụ của riêng kịch bản này:

| Thành phần | Cấu hình |
|---|---|
| Máy ảo Security Onion (`securityonion`) | Security Onion 3.4.0, chế độ STANDALONE; 4 vCPU, 16 GiB RAM, đĩa ảo virtio 200 GiB |
| Container | Docker 29.1.3; image `so-lab` (Alpine 3.20 + bash, curl, iputils, dig, nc, nmap, nginx, dnsmasq, tcpdump) |
| Mạng libvirt | `default` (quản lý, 192.168.122.0/24) và `so-sniff` (card giám sát gốc của Security Onion) |

#### 4.2.3.2. Cấu hình mạng

Ba lớp địa chỉ:

- **Quản lý:** Security Onion `192.168.122.10` (card `enp1s0`, mạng `default`), dùng để vào SOC và SSH.
- **Dữ liệu của lab:** `10.10.0.0/24` giữa bốn container, đi qua `br-inline`.
- **Bridge trên host:** `br-attacker`, `br-web`, `br-db`, `br-dns`, không có IP, mỗi bridge nối một container với một card mạng của máy ảo.

Địa chỉ MAC của bốn card mạng được cố định (bảng ở mục 4.2.2.3) để máy ảo nhận ra đúng card theo MAC chứ không dựa vào tên `enpXsY` (tên này đổi khi hot-plug).

#### 4.2.3.3. Dựng phía host

Yêu cầu: Docker dùng được không cần `sudo`, `ethtool`, và `sudo` cho `ip`, `iptables`, `nsenter`. Nếu `docker build` báo `temporary error` khi tải gói Alpine (Docker bridge trên host không ra Internet), build trước bằng `docker build --network host -t so-lab .`. Container của lab chạy `--network none` nên không bị ảnh hưởng.

Trên host, ta thiết lập các thành phần sau:

- Bốn bridge `br-attacker`, `br-web`, `br-db`, `br-dns` (không IP, tắt IPv6), đồng thời mở chain `DOCKER-USER` cho từng bridge.
- Bốn card mạng virtio (MAC cố định) gắn nóng vào máy ảo đang chạy, mỗi card nối vào một bridge.
- Bốn container chạy với `--network none`.
- Mỗi container nối vào bridge của nó bằng một cặp veth (`eth1` trong container), và tắt checksum offload trên `eth1` (lý do ở mục 4.2.4).

Xác nhận card mạng đã gắn vào máy ảo:

```bash
virsh -c qemu:///system domiflist securityonion
```

Ngoài hai card cũ (`default`, `so-sniff`) phải có thêm bốn card `virtio` trên `br-attacker`, `br-web`, `br-db`, `br-dns` với đúng MAC ở mục 4.2.2.3.

*[Chèn hình `evidence/s5-03-domiflist.png`, Hình 4.2-3 — Bốn card mạng mới trên các bridge `br-*`]*

Chưa ping được ở bước này vì Security Onion chưa nối các card mạng với nhau.

#### 4.2.3.4. Cấu hình inline trong máy ảo Security Onion

Máy ảo cần lệnh `tc` (bản cài 3.4.0 không có sẵn): `sudo dnf install -y iproute-tc`. Trong máy ảo Security Onion, ta thiết lập:

- Bridge `br-inline` (không IP), gom bốn card mạng của lab vào đó (nhận diện theo MAC, bật `promisc`); đặt `bridge-nf-call-iptables=0` để iptables của máy ảo (Security Onion chạy Docker) không chặn frame đi qua bridge.
- Cặp veth `tap-s0`/`tap-s1`; `tap-s1` được thêm vào `bond0` làm interface giám sát.
- Bộ lọc `tc mirred` ở ingress của từng card, sao chép gói sang `tap-s0`:

```bash
sudo ip link add br-inline type bridge stp_state 0
sudo ip link set <card> master br-inline
sudo ip link add tap-s0 type veth peer name tap-s1
sudo tc qdisc add dev <card> clsact
sudo tc filter add dev <card> ingress pref 49150 matchall action mirred egress mirror dev tap-s0
sudo ip link set tap-s1 master bond0
```

(`<card>` lần lượt là bốn card có MAC ở mục 4.2.2.3.) Kiểm tra `tap-s1` đã là slave của `bond0`:

```bash
grep -E "Slave Interface|MII Status" /proc/net/bonding/bond0
```

*[Chèn hình `evidence/s5-04-bond0.png`, Hình 4.2-4 — `bond0` có slave `tap-s1` bên cạnh interface sniffing gốc `enp2s0`]*

Cấu hình này không bền qua khởi động lại máy ảo; phải thiết lập lại sau mỗi lần khởi động.

#### 4.2.3.5. Kiểm tra đường đi

Trước khi sinh traffic phải chắc chắn gói đi đúng đường. Trên host, cho hai container ping nhau:

```bash
docker exec web ping -c 3 10.10.0.21
```

*[Chèn hình `evidence/s5-05-ping.png`, Hình 4.2-5 — `web` ping `db`: 3/3 gói, `ttl=64` (cùng một mạng lớp 2)]*

Đồng thời trong máy ảo, bắt gói trên hai interface:

```bash
sudo tcpdump -nn -i br-inline -c 6 icmp
sudo tcpdump -nn -i bond0 -c 6 icmp
```

`br-inline` là đường dữ liệu thật giữa hai container; `bond0` là bản sao mà sensor nhìn thấy. Cả hai phải cho cùng 3 request và 3 reply với cùng số `seq`: nghĩa là mỗi gói được sao chép **đúng một lần**, không mất, không nhân đôi.

*[Chèn hình `evidence/s5-06-tcpdump.png`, Hình 4.2-6 — Cùng một luồng ICMP thấy ở `br-inline` và `bond0`]*

Nếu `ping` không thông thì không chạy tiếp kịch bản; truy vết bằng `tcpdump -i br-<tên>` trên host và `tcpdump -i <card>` trong máy ảo để biết gói rơi ở đâu.

#### 4.2.3.6. Sinh traffic

Từ host, ta chạy các luồng traffic sau bằng `docker exec` vào từng container và ghi lại giờ bắt đầu, giờ kết thúc để chọn khoảng thời gian trong Hunt. Toàn bộ là traffic vô hại, mang marker `SO-LAB` để luật và truy vấn chỉ khớp traffic của lab:

```bash
docker exec web      ping -c 3 -p 534f2d4c41422d49434d50 10.10.0.21
docker exec db       ping -c 3 -p 534f2d4c41422d49434d50 10.10.0.53
docker exec attacker ping -c 3 10.10.0.20
docker exec web      sh -c 'echo SO-LAB-DB-PROBE | nc -w 2 10.10.0.21 3306'
docker exec attacker sh -c 'echo SO-LAB-DB-PROBE | nc -w 2 10.10.0.21 3306'
docker exec web      dig +short +time=2 +tries=1 @10.10.0.53 db.lab
docker exec db       dig +short +time=2 +tries=1 @10.10.0.53 web.lab
docker exec attacker dig +short +time=2 +tries=1 @10.10.0.53 db.lab
docker exec attacker curl -s -o /dev/null -w 'status=%{http_code}\n' -A SO-LAB-NET http://10.10.0.20/
docker exec attacker curl -s -o /dev/null -w 'status=%{http_code}\n' -A SO-LAB-NET 'http://10.10.0.20/does-not-exist?lab=SO-SCENARIO5'
```

Tùy chọn `-p` của `ping` đặt phần đệm gói là chuỗi `SO-LAB-ICMP` (dạng hex) để luật Suricata khớp được. Các luồng chia thành bốn nhóm:

| Nhóm | Lệnh (chạy trong container) | Marker |
|---|---|---|
| ICMP | `web → db`, `db → dns`, `attacker → web` (`ping -c 3`) | Phần đệm `SO-LAB-ICMP` |
| TCP đông-tây | `web → db:3306`, `attacker → db:3306` | Dữ liệu `SO-LAB-DB-PROBE` |
| DNS | `web`, `db`, `attacker` hỏi `db.lab`/`web.lab` tới `dns` | Tên miền `*.lab` |
| HTTP | `attacker → web` | User-Agent `SO-LAB-NET`; một URL trả `404` |

*[Chèn hình `evidence/s5-07-traffic.png`, Hình 4.2-7 — Kết quả chạy các luồng traffic (đã rút gọn phần thống kê của ping)]*

#### 4.2.3.7. Luật Suricata tùy chỉnh

Ngoài bộ luật có sẵn, thêm ba luật chỉ khớp traffic có marker. Trong SOC mở **Detections → Create**, chọn engine Suricata (Language Suricata, License None) rồi dán luật; **chọn Language và License trước, sau đó mới dán luật**, vì form tự chèn mẫu khi chọn Language.

| SID | Khớp | Sinh bởi |
|---|---|---|
| 1000501 | ICMP echo có `SO-LAB-ICMP` | nhóm ICMP |
| 1000502 | TCP tới cổng 3306 có `SO-LAB-DB-PROBE` | nhóm TCP |
| 1000503 | HTTP User-Agent `SO-LAB-NET` | nhóm HTTP |

Ví dụ luật `1000503`:

```text
alert http any any -> any any (msg:"SO-LAB HTTP marker User-Agent"; http.user_agent; content:"SO-LAB-NET"; sid:1000503; rev:1; classtype:misc-activity;)
```

Sau khi bật (Enabled), chạy lại các luồng traffic ở mục 4.2.3.6 để luật có traffic khớp.

*[Chèn hình `evidence/s5-08-detections.jpg`, Hình 4.2-8 — Ba luật `SO-LAB` đã được thêm và bật trong Detections]*

#### 4.2.3.8. Dọn dẹp

Sau khi demo, ta gỡ cấu hình theo thứ tự ngược lại: trong máy ảo gỡ `br-inline`, các bộ lọc `tc` và `tap-s1` khỏi `bond0`; trên host gỡ bốn card mạng khỏi máy ảo, xóa container, veth, bridge và luật `iptables` của lab. Disable ba luật `SO-LAB` trong Detections. Không xóa qdisc hay bộ lọc không thuộc bài lab.

### 4.2.4. Kết quả và đánh giá

Toàn bộ kết quả dưới đây thu ngày 16/11/2026 trên Security Onion 3.4.0 STANDALONE. Trong SOC, mở **Hunt**, chọn khoảng thời gian chứa traffic và **không** dùng truy vấn mặc định (chỉ hiển thị nhật ký của Elastic Agent). Log mất khoảng 2 đến 3 phút để xuất hiện trong Hunt.

**Network view: Security Onion thấy gì.**

| Câu hỏi | Truy vấn Hunt | Kết quả |
|---|---|---|
| Container nào ping nhau? | `event.dataset:"zeek.conn" AND source.ip:10.10.0.20 AND destination.ip:10.10.0.21` | Kết nối `icmp` của `web → db` (hiển thị `source.port=8`, `destination.port=0`: loại và mã ICMP) và kết nối `tcp` cổng 3306 (Hình 4.2-9) |
| TCP tới "database" | `event.dataset:"zeek.conn" AND destination.port:3306` | 2 kết nối, từ `web` (10.10.0.20) và `attacker` (10.10.0.10) (Hình 4.2-10) |
| Ai hỏi tên gì? | `event.dataset:"zeek.dns"` | 3 truy vấn: `db.lab → 10.10.0.21`, `web.lab → 10.10.0.20`, đều `NOERROR` (Hình 4.2-11) |
| Request HTTP | `event.dataset:"zeek.http" AND destination.ip:10.10.0.20` | `GET /` → 200 và `GET /does-not-exist?lab=SO-SCENARIO5` → 404, `http.useragent: SO-LAB-NET` (Hình 4.2-12) |

*[Chèn các hình `evidence/s5-09-hunt-icmp.jpg` (Hình 4.2-9), `evidence/s5-10-hunt-3306.jpg` (Hình 4.2-10), `evidence/s5-11-hunt-dns.jpg` (Hình 4.2-11), `evidence/s5-12-hunt-http.jpg` (Hình 4.2-12)]*

**Mức nhìn thấy theo giao thức.**

| Traffic | Metadata | Nội dung |
|---|---|---|
| ICMP | Có | Có (phần đệm `SO-LAB-ICMP` trong PCAP) |
| DNS | Có | Có (tên truy vấn và kết quả) |
| HTTP | Có | Có (method, URI, User-Agent, nội dung phản hồi) |
| TCP thô tới `3306` | Có | Có (banner, dữ liệu trong PCAP) |
| SSH, TLS (nếu thêm sau) | Có | Không (mã hóa) |

**Cảnh báo Suricata.** Trong **Alerts**, lọc `source.ip:"10.10.0.0/24"`, kết quả là 34 cảnh báo, 5 nhóm (Hình 4.2-13): hai luật có sẵn `GPL ICMP PING *NIX` (18) và `ET SCAN Suspicious inbound to mySQL port 3306` (6), cùng ba luật `SO-LAB` do nhóm thêm: `SO-LAB ICMP echo with marker` (6), `SO-LAB HTTP marker User-Agent` (2) và `SO-LAB east-west connect to db:3306` (2). Có `zeek.conn` không đồng nghĩa có alert; chỉ kết luận "Suricata phát hiện" khi thấy alert trong **Alerts**.

*[Chèn hình `evidence/s5-13-alerts.jpg`, Hình 4.2-13 — Cảnh báo Suricata cho traffic giữa các container]*

**Bằng chứng ở mức gói tin (PCAP).** Từ một sự kiện `zeek.http`, lấy giá trị `source.ip` rồi chọn Actions → PCAP. Job PCAP hiển thị nguyên văn request `GET / HTTP/1.1` với `User-Agent: SO-LAB-NET` và response `200 OK` mang nội dung `SO-LAB-WEB` (Hình 4.2-14), xác nhận traffic thật khớp với metadata Zeek.

*[Chèn hình `evidence/s5-14-pcap.jpg`, Hình 4.2-14 — PCAP của request HTTP từ `attacker` tới `web`]*

**Fail-closed: sensor nằm trên đường đi.** Trong máy ảo chạy `sudo ip link set br-inline down`, rồi trên host `docker exec web ping -c 3 -W 1 10.10.0.21`: mất 100% gói. Truy cập SOC vẫn thành công (`curl` tới `https://192.168.122.10/` trả `302`) vì card quản lý `enp1s0` không đi qua bridge. Bật lại `br-inline` thì ping trở lại bình thường (0% mất gói). Đây là bằng chứng sensor thật sự nằm trên đường đi, đồng thời cũng là điểm lỗi duy nhất của lab.

*[Chèn các hình `evidence/s5-15-failclosed-down.png` (Hình 4.2-15) và `evidence/s5-16-failclosed-up.png` (Hình 4.2-16)]*

**Đối chứng: cùng cổng thì sensor không thấy.** Nối thêm container `ghost` (`10.10.0.99`) vào **cùng** `br-web` với `web`, không gắn card mạng mới cho máy ảo. `ghost` ping và gọi HTTP tới `web` đều thành công (RTT khoảng 0,04 ms, nhanh hơn hẳn vì không đi qua máy ảo), nhưng Hunt với `source.ip:10.10.0.99 OR destination.ip:10.10.0.99` trả về **0 kết quả**, và `conn.log` trên Security Onion có 0 dòng chứa `10.10.0.99`. Vậy "thấy được" phụ thuộc vào việc traffic có đi qua sensor.

*[Chèn các hình `evidence/s5-17-ghost.png` (Hình 4.2-17) và `evidence/s5-18-hunt-ghost.jpg` (Hình 4.2-18)]*

**Case.** Toàn bộ chuỗi điều tra Hunt → Alerts → PCAP → Case được ghi lại trong một Case của SOC, disposition là hoạt động lab được phép (Hình 4.2-19).

*[Chèn hình `evidence/s5-19-case.jpg`, Hình 4.2-19 — Case "LAB Scenario 5 - Network Visibility (inline)"]*

**Trả lời các câu hỏi của kịch bản.**

| Câu hỏi | Trả lời từ bằng chứng |
|---|---|
| Container A nói chuyện với B thì Security Onion có thấy không? | Có, với mọi cặp (`web ↔ db`, `db ↔ dns`, `attacker → web`...), miễn là traffic đi qua `br-inline` |
| Thấy ở mức nào? | ICMP, DNS, HTTP và TCP thô: thấy cả metadata lẫn nội dung (PCAP); traffic mã hóa chỉ có metadata |
| Khi sensor dừng thì sao? | `br-inline` xuống: mất kết nối 100% giữa các container (fail-closed); SOC vẫn truy cập được qua card quản lý |
| Container chung bridge có thấy không? | Không: traffic không qua sensor nên không có log |

**Đánh giá và bài học.**

- **Checksum offload làm Zeek bỏ qua nội dung.** Lần chạy đầu trên máy ảo mới chỉ có `zeek.conn` và `zeek.weird` (`bad_TCP_checksum`, `bad_UDP_checksum`), mỗi luồng HTTP/DNS sinh hai bản ghi `conn`, và không có `dns.log`, `http.log`. Nguyên nhân là gói đi qua veth chưa được tính checksum. Cách sửa: `ethtool -K eth1 tx off` trong mỗi container; sau đó Zeek ghi đầy đủ `dns.log` và `http.log`.
- **Mirror ingress là đủ và chính xác:** `tcpdump` trên `bond0` cho đúng một request và một reply cho mỗi `seq`, không rơi gói.
- **Mô hình inline cho thấy mọi cặp máy**, khác hẳn mô hình out-of-band ở Kịch bản 1 chỉ thấy traffic của một máy. Cái giá là Security Onion trở thành điểm lỗi duy nhất.

**Hạn chế và phần chưa xác minh.**

- Security Onion không có chế độ IPS (chặn gói) chính thức theo hiểu biết của nhóm; chưa đối chiếu lại với tài liệu của bản 3.x. "Inline" ở đây là nằm trên đường đi, phát hiện kiểu IDS.
- Container dùng chung kernel với host nên chỉ phù hợp để mô phỏng kịch bản mạng, không đại diện cho máy thật.
- Cấu hình `tc`, `veth`, `br-inline` mất khi khởi động lại máy ảo, phải thiết lập lại.
- Số liệu và ảnh Hunt, Alerts, PCAP, Case lấy từ lần chạy ngày 16/11/2026 trên Security Onion 3.4.0; một lần chạy trước đó (04/11/2026, máy ảo `rocky9`) chỉ xác minh `zeek.conn` cho ICMP và TCP; DNS, HTTP, Suricata, PCAP, fail-closed và đối chứng được xác minh ở lần chạy 16/11/2026.

---

## Ghi chú cho người duyệt (không đưa vào báo cáo)

1. **Số mục.** Chương 4 hiện chỉ còn mục 4.1 (S1), nên S5 được đặt ngay sau đó thành **4.2**, trước Chương 6. Tiêu đề giữ "Kịch Bản 5" theo tên trong repo, nên số kịch bản và số mục không trùng nhau; đổi số heading nếu nhóm muốn thứ tự khác.
2. **Đánh số hình.** Dùng dạng `Hình 4.2-n` (n = 1 đến 19) để không trùng với Hình 4.1 đến 4.10 của mục 4.1. Thống nhất lại kiểu đánh số trên toàn tài liệu nếu cần.
3. **Nguồn của các hình.** Hình 4.2-1 và 4.2-2 là sơ đồ icon dựng từ `s5-topology.svg` và `s5-components.svg` (đã bỏ tiêu đề trong ảnh). Các hình terminal (4.2-3 đến 4.2-7, 4.2-15 đến 4.2-17) **không phải ảnh chụp màn hình**: dựng lại bằng font đơn cách từ đúng file nhật ký `video/captures/*.txt` thu ngày 16/11/2026 (Hình 4.2-7 chỉ giữ các lệnh `docker exec` và kết quả, bỏ thống kê của `ping`). Các hình SOC (Hunt, Detections, Alerts, PCAP, Case) là ảnh chụp thật từ `video/soc/`.
4. **Không dùng `s5-scenario.svg`.** Sơ đồ này còn ghi "Chưa xác minh" cho DNS, HTTP, Suricata alert, fail-closed (lỗi thời so với `readme.md`); cần cập nhật trước khi dùng ở nơi khác.
5. **Ảnh Hunt tổng quát** (`video/soc/02-hunt-all.jpg`, "Total Found 14") không đưa vào vì có các dòng `zeek.conn` trùng dấu thời gian, dễ gây thắc mắc; ba truy vấn còn lại đã đủ.
6. **Hình 4.2-9 và 4.2-10** thuộc đợt chạy thủ công lúc 20:03; **Hình 4.2-11 và 4.2-12** thuộc đợt chạy các luồng traffic lúc 20:08 cùng ngày 16/11/2026, nên số lượng event khác nhau là bình thường.
7. **Liên kết video** chưa có (video `s5/lab5.mp4` và `video/s5-demo.mp4` nằm trong repo nhưng chưa được tải lên); bổ sung dòng "Xem Video Demo tại" khi có liên kết.
8. **Cấu hình máy ảo** (4 vCPU, 16 GiB RAM, đĩa 200 GiB) đọc từ `virsh dominfo`/`domblkinfo` của máy ảo `securityonion` hiện tại; sửa nếu lúc quay dùng cấu hình khác. Docker 29.1.3 đọc từ máy hiện tại.
9. **Không nhắc tên script.** Theo yêu cầu, báo cáo chỉ nói "ta thiết lập" và liệt kê các thành phần/lệnh gốc (`ip`, `tc`, `docker`, `virsh`); không nêu `lab-host.sh`, `lab-so.sh`, `generate-traffic.sh`. Các script này vẫn nằm trong repo để tái hiện.
