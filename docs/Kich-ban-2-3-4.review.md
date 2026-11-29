## PHỤ LỤC A — KẾT QUẢ THỰC NGHIỆM KỊCH BẢN 2, 3, 4

Phụ lục này ghi lại kết quả chạy thực tế ba kịch bản 2, 3 và 4 trên lab ảo hoá VMware Workstation. Toàn bộ số liệu, câu lệnh và hình ảnh đều lấy từ các lần chạy ngày 28–29/11/2026, không phải số liệu mô phỏng. Số hiệu Bảng/Hình trong phụ lục được đánh lại từ 1; khi ghép vào báo cáo chính chỉ cần đổi lại cho liên tục.

Bằng chứng thô (ảnh chụp màn hình, log, kết quả truy vấn) được lưu cùng bộ tài liệu này; mọi hình dưới đây đều là ảnh chụp trực tiếp console của máy trong lab, không qua chỉnh sửa.

## A.0. Môi trường và mốc thời gian thực hiện

Bảng 1. Môi trường thực nghiệm dùng chung

Thành phần | Giá trị
Hypervisor | VMware Workstation (host Windows)
Security Onion | 3.3.0 — Oracle Linux 9.8 — standalone
NIC quản lý của sensor | ens160 — 192.168.182.10/24 (VMnet8)
NIC bắt gói của sensor | ens224 (không IP) → bond0, chế độ PROMISC
Máy tấn công | Kali — 192.168.100.50/24 (VMnet2)
Máy tấn công (NIC quản trị) | Kali — 192.168.182.60/24 (VMnet8), dùng để enroll Fleet và SSH vào sensor
Máy mục tiêu | Metasploitable 2 — 192.168.100.188/24 (VMnet2)
Endpoint ở kịch bản 4 | chính máy Kali (đóng thêm vai trò endpoint được giám sát)
Công cụ truy vấn | so-elasticsearch-query — cùng index và pipeline với giao diện Hunt



Bảng 2. Mốc thời gian của từng lần chạy

Kịch bản | Thời điểm chạy (UTC) | Ghi chú
2 — SSH brute force | 29/11/2026, 05:06 | 6 lần thử, cách nhau khoảng 3 giây
3 — Web đáng ngờ | 29/11/2026, 04:59:52 và 05:00:11 | hai request, cách nhau 19 giây
4 — Endpoint | 29/11/2026, 04:56 – 05:10 | agent enroll ngày 28/11, telemetry chạy liên tục



Ghi chú về đồng hồ: máy mục tiêu Metasploitable ghi log theo giờ địa phương (UTC−5) và không đồng bộ NTP, trong khi Zeek và Elasticsearch ghi theo UTC. Ngoài chênh lệch 5 giờ do múi giờ, đồng hồ của Metasploitable còn nhanh khoảng 9 phút so với sensor (quan sát được khi so mốc thời gian của script và của auth.log trong cùng một lần chạy). Vì vậy khi đối chiếu phải quy đổi múi giờ và chấp nhận sai số vài phút. Đây là hạn chế của lab, không phải sai lệch dữ liệu.

## A.1. Kịch bản 2 — Mô phỏng tấn công xác thực SSH

## A.1.1. Mục tiêu

Mô phỏng hành vi dò mật khẩu SSH (password guessing) vào máy chủ Metasploitable 2 và kiểm chứng khả năng phối hợp giữa hai nguồn bằng chứng: metadata mạng do Zeek ghi nhận và nhật ký xác thực trên chính máy mục tiêu.

Kỹ thuật ATT&CK: T1110 — Brute Force, kỹ thuật con T1110.001 — Password Guessing.

## A.1.2. Các bước thực hiện

1.  Bật dịch vụ SSH trên máy mục tiêu và tạo tài khoản kiểm thử labuser:

/etc/init.d/ssh start

useradd -m -s /bin/bash labuser

echo "labuser:Lab@123456" | chpasswd

2.  Trên Kali, chạy script mô phỏng dò mật khẩu với 6 mật khẩu sai liên tiếp, mỗi lần cách nhau khoảng 3 giây:

./auth_attack_simulation.sh 192.168.100.188 labuser

Script là lớp bao quanh thư viện paramiko. Hydra và OpenSSH hiện đại không dùng được với OpenSSH 4.7p1 trên Metasploitable 2 vì hai bên không thoả thuận được thuật toán MAC (Hydra báo: kex error - no match for method mac algo client->server) và KEX; paramiko chấp nhận được bộ thuật toán cũ nên được dùng thay thế.

3.  Kiểm tra nhật ký xác thực trên máy mục tiêu để xác định tài khoản bị dò và kết quả. Lệnh dưới đây được chạy từ Kali qua một phiên SSH sang máy mục tiêu (script rmsf.py), vì vậy nó xuất hiện trong ảnh chụp ở Hình 1:

grep -E "Failed password|authentication failure" /var/log/auth.log | tail -12

4.  Trên sensor, truy vấn metadata SSH mà Zeek ghi nhận:

event.dataset:"zeek.ssh" AND destination.ip:192.168.100.188

## A.1.3. Kết quả và bằng chứng

Cả 6 lần đăng nhập đều thất bại, đúng như kỳ vọng của một cuộc dò mật khẩu không thành công.

Bảng 3. Bằng chứng kịch bản 2 trên hai nguồn

Nguồn bằng chứng | Nội dung ghi nhận được
Máy mục tiêu (/var/log/auth.log) | 6 dòng Failed password for labuser from 192.168.100.50 port … ssh2, đánh dấu lúc 00:15:52 – 00:16:14 theo giờ máy mục tiêu (UTC−5), xen kẽ 6 dòng pam_unix(sshd:auth): authentication failure
Sensor — Zeek (zeek.ssh) | 7 bản ghi trong cửa sổ 3 phút, toàn bộ source.ip = 192.168.100.50. Zeek ghi theo phiên SSH ở tầng giao thức nên số bản ghi có thể lớn hơn số lần đăng nhập; con số chính xác về số lần thử là 6, lấy từ auth.log



Hình 1. Sáu lần dò mật khẩu thất bại và 12 dòng nhật ký tương ứng (6 Failed password + 6 authentication failure) trên máy mục tiêu

Hình 2. Truy vấn metadata zeek.ssh trên sensor: 7 phiên SSH trong 3 phút, toàn bộ từ 192.168.100.50

## A.1.4. Kết luận

Zeek thấy được kết nối, phiên SSH và quá trình trao đổi banner, nhưng không thể giải mã nội dung phiên. Metadata mạng vì thế đủ để phát hiện một chuỗi đăng nhập bất thường, nhưng không đủ để khẳng định tài khoản nào bị dò và kết quả ra sao; nhật ký xác thực trên endpoint là nguồn quyết định để kết luận. Đây chính là lý do phải bổ sung telemetry endpoint ở kịch bản 4.

## A.2. Kịch bản 3 — Phát hiện tấn công web bằng signature

## A.2.1. Mục tiêu

Chứng minh chuỗi phát hiện đầy đủ đối với tấn công web: hành vi dò quét/khai thác đi qua sensor, Suricata khớp rule của bộ Emerging Threats và bắn alert, analyst dùng Hunt để lọc alert rồi lấy lại gói tin gốc trong bộ đệm PCAP của Suricata.

Kỹ thuật ATT&CK: T1595.002 — Active Scanning: Vulnerability Scanning; T1190 — Exploit Public-Facing Application (thử khai thác Log4j, CVE-2021-44228).

Đây là kịch bản duy nhất trong bộ sáu kịch bản có alert tự động, vì vậy nó là bằng chứng cho phần "detection" của báo cáo, không chỉ là hunting thủ công.

## A.2.2. Các bước thực hiện

1.  Gửi nhóm request dò đường dẫn và file nhạy cảm (đều vô hại với máy chủ, chỉ để khớp signature):

curl -s -o /dev/null -w '%{http_code}' --path-as-is 'http://192.168.100.188/../../../../etc/passwd'

for p in /.env /.git/config /phpinfo.php; do curl -s -o /dev/null http://192.168.100.188$p; done

2.  Gửi request mang User-Agent của sqlmap:

curl -s -o /dev/null -A 'sqlmap/1.7.2#stable' 'http://192.168.100.188/?id=1'

3.  Gửi payload JNDI của Log4j trong cả User-Agent lẫn URI:

curl -s -o /dev/null -A '${jndi:ldap://127.0.0.1:1389/a}' \

'http://192.168.100.188/?x=${jndi:ldap://127.0.0.1:1389/a}'

4.  Trên SOC, mở Alerts để xem alert mới, sau đó dùng Hunt lọc theo đích:

event.dataset:"suricata.alert" AND destination.ip:192.168.100.188

event.dataset:suricata.alert AND rule.name:*log4j*

5.  Lấy lại gói tin gốc: tìm pcap mới nhất trong bộ đệm của Suricata và lọc payload:

F=$(ls -t /nsm/suripcap/1/* | head -1)

tcpdump -nn -r $F -A 'tcp port 80 and host 192.168.100.188' | grep -A4 jndi

## A.2.3. Kết quả và bằng chứng

Các request không khai thác được gì (máy chủ trả 404/400/200), nhưng đều khớp rule nên Suricata bắn alert thật. Trong 10 phút quanh lần chạy, SOC ghi nhận 20 alert mức medium trở lên cho đích 192.168.100.188.

Bảng 4. Các alert Suricata bắn cho chuỗi request dò quét

Rule (Emerging Threats) | Mức | Category | Số alert
ET EXPLOIT Apache log4j RCE Attempt (http ldap) — CVE-2021-44228 | high | Attempted Administrator Privilege Gain | 1
ET EXPLOIT Apache log4j RCE Attempt (tcp ldap) — CVE-2021-44228 | medium | Attempted Administrator Privilege Gain | 1
ET EXPLOIT Apache log4j RCE Attempt — lower/upper TCP Bypass M2 | medium | Attempted Administrator Privilege Gain | 1
ET WEB_SERVER /etc/passwd Detected in URI (sid 2049400) | medium | Attempted Information Leak | 2
ET SCAN Sqlmap SQL Injection Scan | medium | Web Application Attack | 2
ET WEB_SERVER WEB-PHP phpinfo access | medium | Attempted Information Leak | 1
ET INFO Request to Hidden Environment File - Inbound | low | Bad Unknown Traffic | 1



Alert Log4j có sid 2034647 và severity high; trường network.data.decoded trong alert lưu nguyên request HTTP, gồm cả User-Agent chứa payload JNDI — tức analyst thấy được nội dung tấn công ngay trong bản ghi alert, không cần mở file pcap.

Hình 3. Bốn nhóm request dò quét gửi từ Kali; máy chủ trả 400/404/200 nhưng đủ để khớp signature

Hình 4. Giao diện Alerts của SOC: 60 alert, 15 nhóm, trong đó có Log4j, sqlmap và /etc/passwd

Hình 5. Hunt với query event.dataset:suricata.alert AND rule.name:*log4j* trả về 14 alert và bảng sự kiện

Hình 6. Truy vấn alert trên sensor: tên rule, mức severity, category và request HTTP gốc của alert Log4j

Hình 7. Lấy lại gói tin: pcap mới nhất của Suricata chứa đúng payload JNDI đã gửi

## A.2.4. Kết luận

Chuỗi bằng chứng khép kín ở ba lớp: alert (rule, sid, severity, category) → Hunt (lọc và đếm theo rule) → packet (payload gốc trong pcap). So với hai request marker ở bản trước, kịch bản này chứng minh được năng lực phát hiện của sensor chứ không chỉ khả năng đọc metadata HTTP. Toàn bộ request đều vô hại với máy chủ, không có khai thác thật nào được thực hiện.

## A.3. Kịch bản 4 — Phát hiện trên endpoint

## A.3.1. Mục tiêu

Chứng minh rằng với hành vi không sinh lưu lượng mạng, hoặc lưu lượng đã bị che giấu, chỉ telemetry trên endpoint mới cho biết tiến trình nào đã chạy, do ai chạy và bằng dòng lệnh nào.

Kỹ thuật ATT&CK áp dụng cho lần chạy này (endpoint Linux): T1059.004 — Command and Scripting Interpreter: Unix Shell; T1140 — Deobfuscate/Decode Files or Information; T1027 — Obfuscated Files or Information; T1082 — System Information Discovery.

Kịch bản gốc trong đề cương nhắm tới T1059.001 (PowerShell) trên Windows với Sysmon. Vì máy ảo Windows 10 trong lab không có quyền quản trị để cài Sysmon, thực nghiệm thay bằng chuỗi lệnh shell tương đương trên endpoint Linux; cơ chế ghi nhận cần chứng minh (command line của tiến trình) là như nhau, chỉ khác nguồn dữ liệu (Sysmon Event ID 1 so với endpoint.events.process của Elastic Defend).

## A.3.2. Các bước thực hiện

1.  Cài Elastic Agent 9.4.5 trên endpoint và enroll vào Fleet Server của Security Onion với policy endpoints-initial:

./elastic-agent install --url=https://192.168.182.10:8220 \

--enrollment-token <token> --insecure --non-interactive

2.  Tạo hành vi đáng ngờ: một lệnh có marker và một payload mã hoá Base64 được giải mã rồi thực thi. Cả hai đều chạy qua bash -c để bản thân tiến trình shell xuất hiện trong telemetry:

bash -c 'echo SO-LAB-POWERSHELL-MARKER-2026'

bash -c 'echo ZWNobyBTTy1MQUItQkFTRTY0LURFQ09ERUQ= | base64 -d | bash'

uname -a

3.  Truy vấn telemetry tiến trình trên sensor:

event.category:process AND process.command_line:*SO-LAB*

process.name:"bash" AND process.command_line:*base64*

## A.3.3. Bốn lỗi hạ tầng đã xử lý khi triển khai

Đây là phần đóng góp kỹ thuật chính của kịch bản: bốn lỗi dưới đây đều gặp thật khi triển khai và đều được kiểm chứng bằng log của agent hoặc bằng lệnh kiểm tra.

Bảng 5. Bốn lỗi hạ tầng khi triển khai agent

# | Triệu chứng | Nguyên nhân | Cách xử lý
1 | Không kết nối được cổng 8220 | Chuỗi DOCKER-USER của SO chỉ mở 80/443 cho nhóm analyst; 8220 thuộc nhóm elastic_agent_endpoint | so-firewall includehost elastic_agent_endpoint 192.168.182.0/24 --apply
2 | Cổng 9200 đóng từ endpoint | Output của agent đi thẳng Elasticsearch:9200, chỉ mở cho nhóm eval | so-firewall includehost eval 192.168.182.0/24 --apply
3 | lookup shyonion … no such host | Policy đẩy dữ liệu theo hostname nội bộ, endpoint không có DNS nội bộ | Thêm dòng 192.168.182.10 shyonion vào /etc/hosts của endpoint
4 | x509: certificate signed by unknown authority | CA tự ký của SO chưa có trong trust store của endpoint. Cờ --insecure chỉ bỏ qua kiểm tra khi enroll với Fleet, còn output gửi Elasticsearch vẫn kiểm tra CA | Chép /etc/pki/ca.crt từ sensor sang endpoint thành /usr/local/share/ca-certificates/so-ca.crt rồi chạy update-ca-certificates



## A.3.4. Kết quả và bằng chứng

Bảng 6. Chỉ số của endpoint sau khi enroll

Chỉ số | Giá trị
Agent | fafbd3a0-fb37-47ed-b9e8-a024432c2db3 — host kali — phiên bản 9.4.5
Trạng thái | elastic-agent: HEALTHY Running; Fleet: Connected
Sự kiện tiến trình | 1.375 bản ghi endpoint.events.process trong cửa sổ 30 phút tại thời điểm truy vấn
Trường bằng chứng | user.name, process.name, process.parent.name, process.command_line, process.hash.sha256



Bảng 7. Bốn dòng lệnh đáng ngờ lấy từ telemetry tiến trình

Tiến trình | Command line | User | Tiến trình cha
base64 | base64 -d | kali | bash
bash | bash -c echo ZWNobyBTTy1MQUItQkFTRTY0LURFQ09ERUQ= | base64 -d | bash | kali | bash
bash | bash -c echo ZWNobyBTTy1MQUItQkFTRTY0LURFQ09ERUQ= | base64 -d | bash (bản ghi thứ hai) | kali | bash
bash | bash -c echo SO-LAB-POWERSHELL-MARKER-2026 | kali | zsh



Dòng thứ hai và thứ ba trùng nội dung vì cùng một tiến trình được ghi ở hai thời điểm (sự kiện bắt đầu và kết thúc), không phải hai lần chạy khác nhau. Bảng sao đúng bốn dòng hiển thị trong Hình 6.

Hình 8. Ba lệnh đáng ngờ chạy trên endpoint (marker, payload Base64, thu thập thông tin hệ thống)

Hình 9. Telemetry tiến trình trên sensor: 1.375 sự kiện và các dòng lệnh đáng ngờ

Hình 10. Trường chi tiết của sự kiện: uname -a cho T1082, và user/tiến trình cha/hash của một sự kiện marker

## A.3.5. Kết luận

Chuỗi Elastic Agent → Fleet → Elasticsearch → Hunt hoạt động đầy đủ và trả về đúng dòng lệnh đã chạy. Với hành vi không tạo lưu lượng mạng, sensor mạng không có gì để phân tích; chính telemetry tiến trình mới cung cấp người dùng, tiến trình cha và command line nguyên bản. Để tái hiện đúng bản Windows cần một máy ảo Windows có quyền quản trị để cài Sysmon.

## A.4. Hạn chế của thực nghiệm

• Chỉ kịch bản 3 có alert tự động từ Suricata (rule ET); kịch bản 2 và 4 là hunting thủ công vì hành vi không khớp signature mặc định nào, nên báo cáo không khẳng định có phát hiện tự động cho hai kịch bản đó.

• Máy tấn công Kali đồng thời là endpoint được giám sát ở kịch bản 4; điều này giúp giảm số máy ảo nhưng không phản ánh mô hình doanh nghiệp, nơi endpoint và máy tấn công là hai hệ thống tách biệt.

• Để agent gửi được dữ liệu, firewall của SO được mở cho cả dải 192.168.182.0/24 (cổng 8220 và 9200). Trong môi trường thật chỉ nên mở cho đúng IP của endpoint (/32) và bật xác thực mạnh hơn.

• Các hình trong phụ lục là ảnh chụp console của máy trong lab, trong đó phần kết quả do các script truy vấn in ra — cùng index và cùng câu truy vấn với Hunt, nhưng không phải ảnh chụp giao diện SOC. Khi bảo vệ cần nói rõ điểm này để tránh hiểu nhầm là đã thao tác trên giao diện.

• Đồng hồ của Metasploitable không đồng bộ NTP với sensor; khi đối chiếu thời gian giữa auth.log và Zeek phải quy đổi múi giờ (chênh 5 giờ) trước khi kết luận.