# Kịch bản thuyết trình — Scenario 5: Network Visibility (inline)

Tài liệu này là **lời dẫn để bạn trình bày**, không phải hướng dẫn cài đặt. Lab được giả định đã chạy sẵn; bạn chỉ thao tác phần trình diễn.

Mỗi phần có bốn khối:

| Khối | Dùng để |
|---|---|
| **Mục tiêu** | Bạn muốn khán giả hiểu gì sau phần này |
| **Nói** | Lời thoại gần như nguyên văn — đọc hoặc diễn đạt lại |
| **Làm** | Thao tác/lệnh chạy trong lúc nói |
| **Chốt** | Một câu chốt hạ, và chỗ dễ bị hỏi |

Tổng thời lượng: **~15 phút** trình bày + 5 phút hỏi đáp. Nếu chiếu video `s5-demo.mp4` (6:13) thì dùng lời thoại tương ứng với từng cảnh, số cảnh ghi trong ngoặc.

---

## Bảng điều khiển nhanh

| # | Phần | Phút | Cảnh video |
|---|---|---|---|
| 0 | Mở màn: câu hỏi trung tâm | 1 | 1–2 |
| 1 | Vì sao mỗi container một cổng | 2 | 3–4 |
| 2 | Lab đang chạy gồm những gì | 1 | 5–6 |
| 3 | Chứng minh sensor nằm trên đường đi | 3 | 7–9 |
| 4 | Sinh traffic có marker | 2 | 10 |
| 5 | Điều tra: Hunt | 4 | 11–15 |
| 6 | Phát hiện: Suricata alert | 3 | 16–18 |
| 7 | PCAP: từ metadata tới nội dung | 2 | 19 |
| 8 | Fail-closed | 2 | 20–21 |
| 9 | Đối chứng: cùng cổng thì mù | 2 | 22–23 |
| 10 | Case và quy trình SOC | 1 | 24 |
| 11 | Kết luận và giới hạn | 1 | 25 |

---

## Phần 0 — Mở màn (1 phút)

**Mục tiêu:** đặt đúng câu hỏi để cả bài là câu trả lời, không phải danh sách tính năng.

**Nói:**

> "Kịch bản này không phải một cuộc tấn công. Nó trả lời một câu hỏi đơn giản nhưng là nền của mọi thứ phía sau: khi container A nói chuyện với container B, Security Onion có thấy không — và thấy ở mức nào? Chỉ biết là có kết nối, hay đọc được cả nội dung? Và nếu sensor dừng thì chuyện gì xảy ra?"

**Làm:** để sẵn ba cửa sổ: SOC trên trình duyệt, một terminal host, một terminal SSH vào VM.

**Chốt:** ba mức trả lời sẽ lần lượt được chứng minh — *metadata* (Zeek conn), *nội dung* (DNS/HTTP/PCAP), và *hệ quả khi sensor chết* (fail-closed).

---

## Phần 1 — Vì sao mỗi container một cổng (2 phút)

**Mục tiêu:** khán giả hiểu thiết kế topology, không phải học thuộc sơ đồ.

**Nói:**

> "Cách dễ nhất để không thấy gì là để hai máy nói chuyện trực tiếp với nhau. Nếu tôi cắm cả bốn container vào chung một bridge của Docker, chúng nói chuyện qua bridge đó, gói không bao giờ đi qua sensor — và bài demo sẽ 'thành công' một cách vô nghĩa.
>
> Nên mỗi container có một bridge riêng, không có IP, và mỗi bridge có đúng một NIC cắm vào VM Security Onion. Bốn NIC đó, bên trong VM, được gộp vào một bridge L2 tên `br-inline`. Kết quả: VM không phải router, nó là **cái switch** — mọi frame giữa hai container bắt buộc đi qua nó.
>
> Còn tín hiệu cho sensor thì lấy bằng cách sao chép: một luật `tc` ở cổng vào của từng NIC mirror frame sang `tap-s0`, rồi `tap-s1` được thêm vào `bond0` — đây là interface mà Suricata, Zeek và PCAP cùng đọc."

**Làm:** chỉ vào `s5-topology.svg`; nếu đang live thì `ip -br link` để thấy `br-attacker`…`br-dns` và bốn `h-*`.

**Chốt:** "Chỉ mirror **ingress**. Mỗi gói vào VM đúng một lần, nên Zeek ghi đúng một bản ghi. Mirror cả hai chiều thì mọi thứ nhân đôi."

**Dễ bị hỏi:** *"Sao không dùng port mirror của switch?"* → Lab không có switch vật lý; `tc mirred` là cách tương đương trên Linux, và nó chứng minh đúng nguyên lý: vị trí quan trọng hơn công cụ.

---

## Phần 2 — Lab đang chạy gồm những gì (1 phút)

**Mục tiêu:** cho khán giả thấy quy mô, và tách management khỏi đường dữ liệu. Không đi vào cách cài.

**Nói:**

> "Lab gồm bốn container: attacker `10.10.0.10`, web `10.10.0.20` chạy nginx, db `10.10.0.21` là một listener giả ở cổng 3306, và dns `10.10.0.53` chạy dnsmasq. Cả bốn dùng chung subnet `10.10.0.0/24`, nên không cần định tuyến — chỉ cần chuyển frame.
>
> Một chi tiết quan trọng: management của Security Onion vẫn ở `192.168.122.10`, đi qua NIC `enp1s0`, hoàn toàn tách khỏi đường dữ liệu. Điều này sẽ được dùng lại ở phần fail-closed."

**Làm:** `docker ps` (bốn container `Up`), và nếu muốn: `virsh domiflist securityonion` — chỉ ra bốn dòng `bridge br-*`.

**Chốt:** "Container chạy `--network none`, nên không có đường vòng nào qua Docker. Muốn ra ngoài thì buộc phải qua sensor."

---

## Phần 3 — Chứng minh sensor nằm trên đường đi (3 phút)

**Mục tiêu:** chứng minh bằng gói tin, không bằng lời.

**Nói:**

> "Trước khi tin bất kỳ cảnh báo nào, tôi phải chứng minh traffic thật sự đi qua đây. Tôi cho `web` ping `db`… `ttl=64` — hai máy cùng một L2, không có router nào ở giữa, tức là frame đi xuyên qua VM.
>
> Giờ tôi bắt gói ở hai chỗ: `br-inline` là đường dữ liệu thật, `bond0` là bản sao mà sensor nhìn thấy. Cả hai phải có đúng ba request và ba reply, cùng số sequence — không mất, không nhân đôi."

**Làm:**

```bash
docker exec web ping -c 3 10.10.0.21
```

```bash
sudo tcpdump -nn -i br-inline -c 6 icmp     # trong VM
sudo tcpdump -nn -i bond0 -c 6 icmp         # trong VM
```

**Chốt:** "Nếu `br-inline` có mà `bond0` không có, đường đi đúng nhưng pipeline sniffing hỏng — và đó là lỗi cấu hình, không phải lỗi kịch bản."

**Dễ bị hỏi:** *"Sao đúng 6 gói?"* → 3 lần ping, mỗi lần một request và một reply; `-c 6` dừng sau đúng 6 gói.

---

## Phần 4 — Sinh traffic có marker (2 phút)

**Mục tiêu:** tạo đủ bốn loại traffic để phần điều tra có dữ liệu, và giải thích vì sao có marker.

**Nói:**

> "Tôi sinh bốn nhóm traffic, tất cả đều vô hại và đều mang dấu `SO-LAB`: ICMP với padding là chuỗi `SO-LAB-ICMP`; một kết nối TCP tới cổng 3306 với payload `SO-LAB-DB-PROBE`; ba truy vấn DNS cho các tên `*.lab`; và hai request HTTP với User-Agent `SO-LAB-NET`, một cái 200 và một cái 404.
>
> Marker không phải để làm đẹp: nó cho phép luật Suricata và truy vấn Hunt **chỉ** khớp traffic của lab, không lẫn với traffic thật của máy."

**Làm:**

```bash
./generate-traffic.sh
```

**Chốt:** "Script in ra mốc thời gian đầu và cuối. Đó là khoảng tôi sẽ chọn trong Hunt — không chọn 'Last 24 hours' rồi đoán."

---

## Phần 5 — Điều tra: Hunt (4 phút)

**Mục tiêu:** trả lời câu hỏi trung tâm ở ba mức: ai nói với ai, nói gì, và bằng chứng nằm ở đâu.

**Nói:**

> "Trong SOC, truy vấn mặc định chỉ hiện log của Elastic Agent, nên tôi luôn thay nó bằng truy vấn theo dataset."

**Làm — theo đúng thứ tự này:**

| Bước | Truy vấn | Điều cần chỉ cho khán giả |
|---|---|---|
| 1 | `event.dataset:"zeek.conn" AND source.ip:10.10.0.20 AND destination.ip:10.10.0.21` | Có kết nối `icmp` giữa hai container |
| 2 | `event.dataset:"zeek.conn" AND source.ip:10.10.0.0/24 AND destination.ip:10.10.0.0/24` | Đủ mọi cặp, không chỉ cặp "đi ra ngoài" |
| 3 | `event.dataset:"zeek.conn" AND destination.port:3306` | **Hai** nguồn: `web` và `attacker` |
| 4 | `event.dataset:"zeek.dns"` | Tên `db.lab`, `web.lab` và câu trả lời `NOERROR` |
| 5 | `event.dataset:"zeek.http" AND destination.ip:10.10.0.20` | `GET /` → 200, `GET /does-not-exist` → 404, UA `SO-LAB-NET` |

**Nói tiếp khi mở một event:**

> "Ở mức metadata, tôi biết ai nói với ai, cổng nào, bao nhiêu byte, kéo dài bao lâu. Nhưng nội dung thì giao thức quyết định: DNS cho tôi tên miền, HTTP cho tôi URI và User-Agent, còn TCP thô thì tôi chỉ thấy payload nếu nó không mã hoá. Với SSH hay TLS thì metadata vẫn còn, còn nội dung thì không."

**Chốt:** "Đây là lý do phải nói 'thấy ở mức nào' chứ không chỉ 'thấy'."

**Dễ bị hỏi:** *"Sao tôi tìm không ra?"* → log vào Elastic trễ 2–3 phút; phải đúng khoảng thời gian; và phải thoát truy vấn mặc định.

---

## Phần 6 — Phát hiện: Suricata alert (3 phút)

**Mục tiêu:** phân biệt "có bản ghi" với "có cảnh báo" — đây là chỗ nhiều bạn nhầm.

**Nói:**

> "Zeek ghi lại sự kiện; nó không phán xét. Cảnh báo là việc của Suricata, và Suricata chỉ báo khi có luật khớp.
>
> Với traffic này, luật có sẵn đã bắt được hai thứ: `GPL ICMP PING *NIX` cho ICMP, và `ET SCAN Suspicious inbound to mySQL port 3306` cho kết nối tới cổng 3306. Nhưng đó là luật chung của cộng đồng — nó báo vì *hành vi*, không biết đây là lab.
>
> Nên tôi thêm ba luật riêng, chỉ khớp marker: một cho ICMP có padding `SO-LAB-ICMP`, một cho TCP tới 3306 có payload `SO-LAB-DB-PROBE`, một cho HTTP có User-Agent `SO-LAB-NET`."

**Làm:** mở **Alerts** (chỉ hai alert có sẵn) → **Detections → Create** ba luật → bật → chạy lại traffic:

```bash
./generate-traffic.sh
```

→ quay lại **Alerts**: lần này có thêm `SO-LAB ICMP echo with marker`, `SO-LAB east-west connect to db:3306`, `SO-LAB HTTP marker User-Agent`.

**Chốt:** "Có `zeek.conn` không có nghĩa là có alert. Chỉ được nói 'Suricata phát hiện' khi ảnh Alerts thật sự có dòng đó."

**Dễ bị hỏi:** *"Luật này có chặn được không?"* → Không. Security Onion là IDS; "inline" ở đây là in-path, không phải IPS. Muốn chặn phải có thiết bị/IPS khác.

---

## Phần 7 — PCAP: từ metadata tới nội dung (2 phút)

**Mục tiêu:** chứng minh nội dung là thật, không phải Zeek "đoán".

**Nói:**

> "Một bản ghi HTTP nói có request; PCAP chứng minh request đó trông như thế nào. Tôi mở event HTTP, chọn Actions → PCAP, và đọc được nguyên văn `User-Agent: SO-LAB-NET` cùng response `SO-LAB-WEB`."

**Làm:** Hunt `event.dataset:"zeek.http" AND destination.ip:10.10.0.20` → chọn một event → **Actions → PCAP**.

**Chốt:** "Đây là chuỗi điều tra của SOC: Hunt → Alert → PCAP → Case. Mỗi bước thu hẹp và tăng độ tin cậy."

---

## Phần 8 — Fail-closed (2 phút)

**Mục tiêu:** chứng minh bằng phản chứng rằng sensor nằm trên đường đi.

**Nói:**

> "Tôi có thể chứng minh 'inline' bằng cách tắt nó đi. Đây là `br-inline` — bridge bên trong VM. Tôi hạ nó xuống. `web` ping `db`: mất 100% gói. Không có đường vòng nào.
>
> Nhưng SOC vẫn trả `302` — vì management đi qua `enp1s0`, không đi qua bridge. Đó là lý do tôi tách hai đường ngay từ đầu. Bật lại, ping thông ngay, 0% mất gói."

**Làm:**

```bash
sudo ip link set br-inline down     # trong VM
docker exec web ping -c 3 -W 1 10.10.0.21
curl -sk -o /dev/null -w "%{http_code}\n" https://192.168.122.10/
sudo ip link set br-inline up       # trong VM
docker exec web ping -c 3 10.10.0.21
```

**Chốt:** "Đây cũng là giới hạn của mô hình: Security Onion là điểm lỗi duy nhất của lab. Trong mạng thật, người ta tránh đúng kiểu này hoặc dùng bypass."

**Dễ bị hỏi:** *"Vậy nó chặn traffic à?"* → Không. Nó **là** đường đi; khi nó chết thì đường đứt. Đó là fail-closed của kiến trúc, không phải tính năng IPS.

---

## Phần 9 — Đối chứng: cùng cổng thì mù (2 phút)

**Mục tiêu:** chứng minh khả năng thấy phụ thuộc vị trí, không phụ thuộc "SO giỏi".

**Nói:**

> "Tôi cắm thêm một container tên `ghost`, địa chỉ `10.10.0.99`, vào **cùng** `br-web` với `web` — không thêm NIC nào cho VM. Hai máy này nói chuyện qua bridge của host, không chạm sensor.
>
> Ping vẫn thông, RTT khoảng 0.04 ms — nhanh hơn nhiều so với 0.3 ms khi đi qua VM. HTTP vẫn trả 200. Nhưng Hunt cho `10.10.0.99` không có kết quả, và `conn.log` của Zeek không có dòng nào."

**Làm:**

```bash
docker exec ghost ping -c 3 10.10.0.20
docker exec ghost curl -s -o /dev/null -w "%{http_code}\n" -A SO-LAB-GHOST http://10.10.0.20/
sudo grep -c 10.10.0.99 /nsm/zeek/logs/current/conn.log    # trong VM, mong đợi 0
```

**Chốt:** "Cùng một bộ công cụ, cùng một mạng — chỉ khác vị trí, và kết quả đảo ngược. Đây là đối chứng quan trọng nhất của bài."

**Dễ bị hỏi:** *"Vậy SO vô dụng à?"* → Không. Nó chỉ thấy cái đi qua nó. Bài học là thiết kế vị trí cảm biến, không phải mua công cụ.

---

## Phần 10 — Case và quy trình SOC (1 phút)

**Mục tiêu:** cho thấy kết quả cuối là một hồ sơ, không phải một ảnh chụp màn hình.

**Nói:**

> "Bước cuối là ghi lại thành Case: nguồn, đích, kết luận, và disposition. Với lab, disposition là 'Authorized lab activity' — nghĩa là tôi biết đây là traffic của mình, không phải sự cố."

**Làm:** SOC → **Cases**, tạo case `LAB Scenario 5 — Network Visibility (inline)`.

---

## Phần 11 — Kết luận và giới hạn (1 phút)

**Nói:**

> "Ba điều rút ra. Một: sensor thấy được vì nó nằm trên đường đi — điều này do thiết kế, không do công cụ. Hai: mức độ thấy phụ thuộc giao thức — metadata luôn có, nội dung chỉ khi không mã hoá. Ba: cái giá của việc nằm trên đường đi là nó trở thành điểm lỗi duy nhất.
>
> Giới hạn của mô hình: container dùng chung kernel với host, nên lab này đúng cho kịch bản mạng, không đại diện cho máy thật. Và Security Onion không có chế độ IPS chính thức — muốn chặn phải có thiết bị khác."

---

## Phụ lục A — Câu hỏi phản biện thường gặp

| Câu hỏi | Trả lời ngắn |
|---|---|
| Sao không mirror cả egress? | Mỗi gói vào VM đúng một lần; mirror hai chiều thì Zeek ghi hai bản, số liệu sai gấp đôi |
| Sao phải tắt checksum offload trong container? | veth để checksum "partial"; gói qua mirror mang checksum sai, Zeek đánh `bad_TCP_checksum` và bỏ qua nội dung — từng gặp thật, đã sửa bằng `ethtool -K eth1 tx off` |
| SO có phải switch thật không? | Là Linux bridge L2, không IP, chỉ chuyển frame; không định tuyến, không NAT |
| Vì sao dùng `bond0` mà không sniff thẳng `tap-s1`? | `bond0` là interface sniffing chuẩn của SO; thêm `tap-s1` làm slave để Suricata/Zeek/PCAP cùng đọc một nguồn |
| Container chung bridge thì sao? | Chính là thí nghiệm `ghost`: nhanh hơn, nhưng sensor mù hoàn toàn |
| Có phải SO chặn traffic ở phần fail-closed? | Không, nó là đường đi; hạ bridge là hạ đường, không phải "drop" của IPS |
| Log vào chậm? | 2–3 phút; phải chọn đúng khoảng thời gian của lần chạy |
| Sao dùng marker `SO-LAB`? | Để luật và Hunt chỉ khớp traffic lab, không lẫn traffic thật |

## Phụ lục B — Thu lại bằng chứng (chỉ khi cần quay lại video)

`video/cap.sh` chạy lệnh và ghi transcript đúng định dạng `$ lệnh` + output, lọc banner SSH và prompt sudo:

```bash
cd src/scenarios/s5
video/cap.sh host 04-ping.txt 'docker exec web ping -c 3 10.10.0.21'
video/cap.sh vm   03-lab-so-up.txt 'sudo /home/nhan/lab-so.sh up'
```

Lệnh tạo ra từng file có ở dòng đầu (`$ ...`) của file đó; ảnh SOC chụp theo bảng ở Phần 5–10. Dựng video: `python3 video/build_video.py all`, và dùng `S5_WORKERS=1` nếu ffmpeg bị `Killed` (4 clip 4K song song rất tốn RAM).

## Phụ lục C — Thông số để trả lời nhanh

| Thành phần | Giá trị |
|---|---|
| attacker / web / db / dns | `10.10.0.10` / `.20` / `.21` / `.53` |
| MAC NIC trong VM | `52:54:00:5a:00:{10,20,21,53}` |
| Management SOC | `192.168.122.10` (`enp1s0`) |
| Bridge phía host | `br-attacker`, `br-web`, `br-db`, `br-dns` |
| Bridge trong VM | `br-inline` (L2, không IP) |
| Sniffing | `tap-s0` ⇄ `tap-s1` → `bond0` |
| Luật lab | SID `1000501` (ICMP), `1000502` (TCP 3306), `1000503` (HTTP UA) |
| Ghost | `10.10.0.99` trên `br-web` |
