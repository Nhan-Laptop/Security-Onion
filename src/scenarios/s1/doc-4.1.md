# Bản nháp mục 4.1 cho báo cáo (Word): Kịch bản 1 — Network Service Scanning

Dành để dán vào `NT204.P21.ANTT_G12-A32-SecurityOnion.docx`, thay nội dung hiện có của mục 4.1 (mục hiện tại đang giới thiệu các tiện ích trong SideBar của SOC và dùng mô hình VMware). Giữ đúng khung heading của tài liệu: 4.1.1 Mục tiêu, 4.1.2 Ngữ cảnh và Mô hình triển khai, 4.1.3 Quy trình triển khai, 4.1.4 Kết quả và đánh giá.

Ảnh dùng trong bản nháp: `s1-topology.png` và `s1-components.png` (hai sơ đồ icon mới), `evidence/s1-0*.png` (khung hình cắt từ video demo, riêng `s1-02` được dựng lại từ nhật ký lệnh). Phần "Ghi chú cho người duyệt" ở cuối không đưa vào báo cáo.

---

## 4.1. Kịch Bản 1: Network Service Scanning

*Xem Video Demo tại:* https://drive.google.com/drive/folders/1RuUItXg7NyJd54tUx-sgSn7Uz24iIEXv?usp=drive_link

### 4.1.1. Mục tiêu

Kịch bản này mô phỏng giai đoạn trinh sát (reconnaissance): một máy quét thử nhiều cổng TCP của máy mục tiêu để tìm các dịch vụ đang mở. Kỹ thuật được mô phỏng là **T1046 — Network Service Scanning** trong ma trận MITRE ATT&CK. Kịch bản không khai thác lỗ hổng; chỉ quan sát hành vi quét.

Security Onion được triển khai ở chế độ Standalone với hai card mạng (NIC) riêng biệt: một NIC cho quản lý và một NIC cho giám sát. Việc tách riêng traffic quản lý và traffic giám sát giúp việc truy cập giao diện SOC không làm nhiễu dữ liệu mà bộ cảm biến thu được.

Mục tiêu của kịch bản là chứng minh rằng Security Onion ghi nhận được hành vi quét cổng, và người phân tích (analyst) có thể dùng **Hunt** (metadata kết nối của Zeek) và đối chiếu với **bằng chứng ở mức gói tin** để trả lời năm câu hỏi: *Ai quét? Quét máy nào? Quét cổng nào? Khi nào? Có bằng chứng packet không?*

### 4.1.2. Ngữ cảnh và Mô hình triển khai

#### 4.1.2.1. Ngữ cảnh

Nếu chỉ quét địa chỉ IP quản lý của Security Onion thì chỉ kiểm tra được chính máy cảm biến. Vì vậy kịch bản dùng một máy mục tiêu riêng là **Metasploitable 2** (máy ảo có sẵn nhiều dịch vụ mở), còn Security Onion đứng ngoài đường đi của gói tin và chỉ quan sát.

Cần lưu ý: Security Onion không tự nhìn thấy traffic unicast giữa hai máy khác chỉ vì NIC giám sát cùng mạng `lab-net`. Cần một cơ chế sao chép traffic (SPAN/TAP hoặc mirror). Trong môi trường KVM/libvirt của đồ án, cơ chế này là `tc mirred`: sao chép mọi gói đi qua tap của máy mục tiêu sang tap của NIC giám sát trên Security Onion.

#### 4.1.2.2. Mô hình triển khai

*[Chèn hình `s1-topology.png`, đặt chú thích: Hình 4.1 — Mô hình triển khai Kịch bản 1]*

Mô hình gồm một mạng ảo cô lập `lab-net` (192.168.100.0/24). Máy host quét Metasploitable qua mạng này. Tap `vnet2` của Metasploitable được sao chép (`tc mirred`) sang tap `vnet1` là NIC giám sát của Security Onion; từ đó Zeek, Suricata và PCAP đọc traffic. Analyst truy cập SOC qua NIC quản lý `vnet0` (mạng `default`).

#### 4.1.2.3. Mô tả các thành phần

*[Chèn hình `s1-components.png`, chú thích: Hình 4.2 — Sáu thành phần của Kịch bản 1]*

Sáu thành phần được đánh số trên hình: (1) máy host chạy Nmap, (2) mạng ảo `lab-net`, (3) máy mục tiêu Metasploitable 2, (4) Security Onion Standalone với hai NIC, (5) cơ chế sao chép `tc mirred` từ `vnet2` sang `vnet1`, (6) các cảm biến Zeek, Suricata, PCAP và giao diện SOC. Cấu hình chi tiết của từng thành phần nằm ở mục 4.1.3.

### 4.1.3. Quy trình triển khai

#### 4.1.3.1. Cấu hình phần cứng

Sử dụng môi trường ảo hóa Linux **KVM/QEMU + libvirt** (quản lý bằng virt-manager). Máy chủ vật lý:

- Host: Laptop Dell Inspiron 15 3530
- CPU: Intel Core i7-1355U (12 luồng)
- RAM: 32 GB
- Ổ cứng: SSD NVMe 512 GB
- Hệ điều hành host: Ubuntu Linux (libvirt 12.0, QEMU 12.0)

#### 4.1.3.2. Cấu hình mạng

Hai mạng ảo của libvirt:

| Mạng | Dải địa chỉ | Vai trò |
|---|---|---|
| `default` (NAT) | 192.168.122.0/24 | Quản lý Security Onion, truy cập SOC |
| `lab-net` (cô lập) | 192.168.100.0/24 | Nơi diễn ra quét; NIC giám sát cũng nối vào đây |

Gán card mạng:

| Máy ảo | NIC | Mạng | Mô hình | MAC |
|---|---|---|---|---|
| Metasploitable 2 | `vnet2` | `lab-net` | e1000 | 52:54:00:ef:1e:15 |
| Security Onion | `vnet0` | `default` | virtio | 52:54:00:0d:bf:fa |
| Security Onion | `vnet1` | `lab-net` | virtio | 52:54:00:bb:47:60 |

Kiểm tra địa chỉ cấp cho máy mục tiêu và xác nhận nó hoạt động (trên host):

```bash
sudo virsh net-dhcp-leases lab-net
ping -c 3 192.168.100.188
```

Kết quả: MAC `52:54:00:ef:1e:15` nhận IP `192.168.100.188/24`.

#### 4.1.3.3. Chuẩn bị máy mục tiêu

Bước 1. Tạo máy ảo từ ảnh đĩa `metasploitable2.qcow2`.

Bước 2. Metasploitable 2 cũ không khởi động được khi đĩa dùng VirtIO (máy rơi vào `(initramfs)` và chỉ thấy `lo`), nên đổi bus đĩa sang **SATA/IDE**.

Bước 3. Đổi NIC sang **e1000**.

Bước 4. Nối NIC duy nhất vào `lab-net`, không nối `default` hay bridged.

Sau khi cả hai máy ảo khởi động, console của Security Onion (`rocky9`, bên trái) và Metasploitable (`linux2024`, bên phải, dấu nhắc `msfadmin@metasploitable`) đều sẵn sàng:

*[Chèn hình `evidence/s1-01-hai-may-ao.png`, Hình 4.3 — Hai máy ảo đang chạy]*

#### 4.1.3.4. Sao chép traffic sang Security Onion

Xác định tap của hai máy ảo (trên host):

```bash
sudo virsh domiflist linux2024   # Metasploitable -> vnet2
sudo virsh domiflist rocky9      # Security Onion -> vnet0 (default), vnet1 (lab-net)
```

Máy mục tiêu dùng `vnet2`; NIC giám sát của Security Onion là `vnet1`. Tạo bộ lọc sao chép trên tap của máy mục tiêu:

```bash
sudo tc qdisc add dev vnet2 clsact
sudo tc filter add dev vnet2 ingress pref 49151 matchall action mirred egress mirror dev vnet1
sudo tc filter add dev vnet2 egress  pref 49151 matchall action mirred egress mirror dev vnet1
```

Hai bộ lọc `ingress` và `egress` cùng `pref 49151` để sao chép cả hai chiều (yêu cầu và phản hồi) của máy mục tiêu.

*[Chèn hình `evidence/s1-02-virsh-domiflist-tc.png`, Hình 4.4 — Xác định tap và tạo bộ lọc `tc mirred`]*

Trong máy ảo Security Onion, kiểm tra NIC giám sát bằng `ip -br addr`:

```bash
ip -br addr
```

NIC `enp7s0` ở trạng thái `UP` và không có địa chỉ IP (chỉ dùng để thu traffic, được gom vào `bond0`); NIC quản lý `enp1s0` có địa chỉ `192.168.122.10/24`.

*[Chèn hình `evidence/s1-03-ip-br-addr-zoom.png`, Hình 4.5 — NIC giám sát `enp7s0` và NIC quản lý `enp1s0` trong Security Onion]*

#### 4.1.3.5. Bắt gói tin trước khi quét

Trong Security Onion chạy trước khi quét để có bằng chứng ở mức gói tin:

```bash
sudo timeout 60 tcpdump -nn -i enp7s0 'host 192.168.100.188 and tcp'
```

Phải thấy dòng `listening on enp7s0, link-type EN10MB` trước khi chạy Nmap. Lưu ý gõ đúng tên lệnh: ở lần quay, lệnh đầu gõ nhầm thành `tcmpdump` nên báo `timeout: failed to run command ... No such file or directory`; gõ lại đúng `tcpdump` thì chạy bình thường.

*[Chèn hình `evidence/s1-04-tcpdump-listening-zoom.png`, Hình 4.6 — tcpdump trên NIC giám sát đang chờ gói]*

#### 4.1.3.6. Thực hiện quét

Chạy Nmap trên máy host, **trên một dòng** (nếu IP bị xuống dòng, shell sẽ báo `192.168.100.188: command not found`):

```bash
sudo nmap -sS -Pn -p 1-1000 -T3 --reason 192.168.100.188 -oN scenario1-metasploitable-scan.txt
```

| Tùy chọn | Ý nghĩa |
|---|---|
| `-sS` | Quét TCP SYN |
| `-Pn` | Không bỏ qua máy mục tiêu vì bước dò máy sống |
| `-p 1-1000` | Chỉ quét 1000 cổng đầu |
| `-T3` | Tốc độ vừa phải cho lab |
| `--reason` | Hiển thị lý do Nmap kết luận cổng mở/đóng |
| `-oN` | Lưu kết quả dạng văn bản làm bằng chứng |

*[Chèn hình `evidence/s1-05-nmap-va-tcpdump.png`, Hình 4.7 — Nmap (bên trái) và tcpdump trên Security Onion (bên phải) trong lúc quét]*

#### 4.1.3.7. Dọn dẹp

Sau khi demo, chỉ xóa đúng hai bộ lọc của bài lab (không xóa toàn bộ qdisc hay bộ lọc khác):

```bash
sudo tc filter del dev vnet2 ingress pref 49151
sudo tc filter del dev vnet2 egress  pref 49151
```

### 4.1.4. Kết quả và đánh giá

**Kết quả quét của Nmap.** 12 cổng mở, 988 cổng còn lại đóng (trả về RST), quét xong trong chưa đầy một giây:

| Cổng | Dịch vụ | Cổng | Dịch vụ |
|---|---|---|---|
| 21/tcp | ftp | 111/tcp | rpcbind |
| 22/tcp | ssh | 139/tcp | netbios-ssn |
| 23/tcp | telnet | 445/tcp | microsoft-ds |
| 25/tcp | smtp | 512/tcp | exec |
| 53/tcp | domain | 513/tcp | login |
| 80/tcp | http | 514/tcp | shell |

**Kết quả trong Security Onion.** Trong SOC, mở **Hunt**, chọn khoảng thời gian chứa lần quét và không dùng truy vấn mặc định (chỉ hiển thị nhật ký của Elastic Agent). Truy vấn:

```text
event.dataset:"zeek.conn" AND destination.ip:"192.168.100.188"
```

Kết quả:

- Trên NIC giám sát, `tcpdump` thấy hàng loạt gói SYN từ `192.168.100.1` tới nhiều cổng của `192.168.100.188` và các gói RST trả về từ cổng đóng (Hình 4.7).
- Trong **Hunt**, truy vấn trên cho **Total Found: 1,000** sự kiện (Hình 4.8): đúng bằng 1000 cổng đã quét, mỗi cổng một kết nối. Mỗi sự kiện có `event.dataset: zeek.conn`, `source.ip: 192.168.100.1`, `destination.ip: 192.168.100.188` và `destination.port` khác nhau (ví dụ 316, 574, 616, 347...), `network.transport: tcp` (Hình 4.9).
- Mở chi tiết một sự kiện của cổng đóng: `conn_state: REJ` ("Connection attempt rejected"), `orig_pkts: 1`, thời lượng khoảng 0,00002 giây, nằm trong `/nsm/zeek/logs/current/conn.log` (Hình 4.10).

*[Chèn các hình `evidence/s1-06-hunt-zeek-conn-1000.png` (Hình 4.8), `evidence/s1-07-hunt-events.png` (Hình 4.9), `evidence/s1-08-hunt-event-detail.png` (Hình 4.10)]*

**Trả lời các câu hỏi của kịch bản.**

| Câu hỏi | Trả lời từ bằng chứng |
|---|---|
| Ai quét? | `source.ip: 192.168.100.1` |
| Quét máy nào? | `destination.ip: 192.168.100.188` |
| Quét cổng nào? | 1000 giá trị `destination.port` khác nhau (cổng 1–1000), 12 cổng mở |
| Khi nào? | Dấu thời gian của các sự kiện `zeek.conn` (hiển thị theo giờ +07:00), tập trung trong khoảng dưới một giây |
| Có bằng chứng packet không? | Có, ở mức `tcpdump` trên NIC giám sát (Hình 4.7) |

**Đánh giá.**

- Zeek ghi nhận đầy đủ và nhanh hành vi quét: 1000 kết nối tới 1000 cổng trong chưa đầy một giây, đủ để phân tích viên nhận ra mẫu "một nguồn, một đích, rất nhiều cổng".
- Mô hình out-of-band đủ để quan sát reconnaissance mà không làm thay đổi đường đi của traffic. Ngược lại, việc sao chép bằng `tc mirred` là thủ công; tên tap `vnet*` có thể đổi sau khi khởi động lại máy ảo nên phải kiểm tra lại trước mỗi lần chạy.
- Đây là hệ thống phát hiện (IDS), không phải ngăn chặn: Security Onion ghi nhận và cảnh báo, không chặn gói.

**Hạn chế và phần chưa xác minh.**

- Chưa có bằng chứng về **cảnh báo Suricata** cho lần quét này; kết luận chỉ dựa trên `zeek.conn`. Việc có cảnh báo hay không phụ thuộc vào bộ luật đang bật.
- Chưa thực hiện **Alerts**, **pivot sang PCAP** trong SOC và tạo **Case**; vì vậy bằng chứng ở mức gói tin chỉ có `tcpdump` trên NIC giám sát.
- Số liệu và ảnh Hunt lấy từ phiên bản Security Onion 3.3.0.

---

## Ghi chú cho người duyệt (không đưa vào báo cáo)

1. **Hai lần chạy khác nhau.** `scenario1-metasploitable-scan.txt` ghi lần quét 8/10/2026 21:57; `readme.md` ghi Hunt lúc khoảng 22:03 ngày 8/10; còn các khung hình trong video là lần quét 9/10/2026 11:44 (cổng nguồn 53309). Riêng khung hình "Total Found: 1,000" (Hình 4.8) là của đợt quét trước đó lúc 11:13 (cổng nguồn 60146); Hình 4.9 và 4.10 là của đợt 11:44. Kết quả giống nhau (12 cổng mở, 1.000 sự kiện). Nếu dán dấu thời gian cụ thể vào báo cáo, nên lấy từ cùng một lần chạy.
2. **Nguồn của các hình.** Video **không quay** bước `virsh domiflist` và `tc filter` (làm trước khi quay). Hình 4.4 (`s1-02`) vì vậy được dựng lại từ đúng đoạn lệnh và kết quả ghi trong `Readme.md` (Phụ lục A), không phải ảnh chụp màn hình; nếu thầy cô yêu cầu ảnh thật thì phải chạy lại trên lab. Các hình khác là khung hình cắt từ video (1280×720, chữ terminal nhỏ nên Hình 4.5 và 4.6 đã được phóng to).
3. **Cấu hình máy ảo** (CPU, RAM, đĩa của Security Onion `rocky9` và Metasploitable `linux2024`) chưa có trong repo nên bản nháp không nêu. Hãy thêm vào bảng 4.1.2.3 hoặc 4.1.3.1 nếu thầy cô yêu cầu.
4. **Phần cứng host** (Dell Inspiron 15 3530, i7-1355U, 32 GB, NVMe 512 GB) đọc từ máy hiện tại; sửa nếu lúc quay dùng máy khác.
5. **Mục 4.1 hiện tại** trong Word (giới thiệu các tiện ích SideBar của SOC: Grid, Detection...) sẽ bị thay. Nếu muốn giữ, có thể chuyển thành mục riêng (ví dụ "Giới thiệu các tiện ích của SOC") ở chương 3 hoặc đặt sau 4.1.4.
6. Hai kịch bản 4.2 và 4.3 trong tài liệu cũng đang theo mô hình VMware; chưa sửa theo repo.
