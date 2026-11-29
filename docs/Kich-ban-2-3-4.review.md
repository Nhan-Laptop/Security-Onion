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



Ghi chú về đồng hồ: máy mục tiêu Metasploitable ghi log theo giờ địa phương (UTC−5) và không đồng bộ NTP, trong khi Zeek và Elasticsearch ghi theo UTC. Vì vậy cùng một sự kiện có thể lệch 5 giờ giữa auth.log và truy vấn Elasticsearch; khi đối chiếu phải quy đổi múi giờ trước. Đây là hạn chế của lab, không phải sai lệch dữ liệu.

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

3.  Kiểm tra nhật ký xác thực trên máy mục tiêu để xác định tài khoản bị dò và kết quả:

grep "Failed password" /var/log/auth.log | tail -6

4.  Trên sensor, truy vấn metadata SSH mà Zeek ghi nhận:

event.dataset:"zeek.ssh" AND destination.ip:192.168.100.188

## A.1.3. Kết quả và bằng chứng

Cả 6 lần đăng nhập đều thất bại, đúng như kỳ vọng của một cuộc dò mật khẩu không thành công.

Bảng 3. Bằng chứng kịch bản 2 trên hai nguồn

Nguồn bằng chứng | Nội dung ghi nhận được
Máy mục tiêu (/var/log/auth.log) | 6 dòng Failed password for labuser from 192.168.100.50 port … ssh2, đánh dấu lúc 00:06:43 – 00:07:00 theo giờ máy mục tiêu (UTC−5), kèm 6 dòng pam_unix(sshd:auth): authentication failure
Sensor — Zeek (zeek.ssh) | 7 bản ghi trong cửa sổ 5 phút, toàn bộ source.ip = 192.168.100.50. Zeek ghi theo phiên SSH ở tầng giao thức nên số bản ghi có thể lớn hơn số lần đăng nhập; con số chính xác về số lần thử là 6, lấy từ auth.log



Hình 1. Sáu lần dò mật khẩu thất bại và 6 dòng nhật ký auth.log tương ứng trên máy mục tiêu

Hình 2. Truy vấn metadata zeek.ssh trên sensor: 7 phiên SSH, toàn bộ từ 192.168.100.50

## A.1.4. Kết luận

Zeek thấy được kết nối, phiên SSH và quá trình trao đổi banner, nhưng không thể giải mã nội dung phiên. Metadata mạng vì thế đủ để phát hiện một chuỗi đăng nhập bất thường, nhưng không đủ để khẳng định tài khoản nào bị dò và kết quả ra sao; nhật ký xác thực trên endpoint là nguồn quyết định để kết luận. Đây chính là lý do phải bổ sung telemetry endpoint ở kịch bản 4.

## A.2. Kịch bản 3 — Hoạt động web đáng ngờ

## A.2.1. Mục tiêu

Tạo hai HTTP request vô hại nhưng có dấu hiệu nhận biết (marker) để chứng minh khả năng truy vết một request từ metadata của Zeek: ai gọi, gọi đường dẫn nào, bằng User-Agent gì và kết quả ra sao.

Kỹ thuật ATT&CK: T1595.002 — Active Scanning: Vulnerability Scanning (ở mức thăm dò HTTP, không khai thác).

## A.2.2. Các bước thực hiện

1.  Gửi request tới đường dẫn không tồn tại, có marker trong query string:

curl -i "http://192.168.100.188/does-not-exist?lab=SO-SCENARIO3"

2.  Gửi request thứ hai với User-Agent tuỳ chỉnh:

curl -i -A "SO-LAB-TEST" http://192.168.100.188/

3.  Truy vấn metadata HTTP trên sensor:

event.dataset:"zeek.http" AND destination.ip:192.168.100.188

## A.2.3. Kết quả và bằng chứng

Hai request được gửi cách nhau 19 giây, đúng như hai lệnh curl ở trên.

Bảng 4. Hai request marker nhìn từ phía máy chủ web

Thời điểm (GMT, theo header) | Method | URI | User-Agent | Status
29/11/2026 04:59:52 | GET | /does-not-exist?lab=SO-SCENARIO3 | curl/8.20.0 | 404
29/11/2026 05:00:11 | GET | / | SO-LAB-TEST | 200



Bản ghi zeek.http tương ứng (Hình 3) giữ nguyên method, URI đầy đủ kể cả query string, User-Agent và mã trạng thái. Ngoài ra bản ghi còn có trường virtual_host (tên miền/IP mà client gửi trong header Host) và số byte phản hồi.

Hình 3. Hai request vô hại gửi từ Kali, kèm header thời gian do máy chủ trả về

Hình 4. Metadata zeek.http trên sensor: đủ method, URI, User-Agent và mã trạng thái

## A.2.4. Kết luận

Với marker vô hại, analyst chứng minh được chuỗi phát hiện – truy vết – kết luận mà không cần thực hiện khai thác SQLi/XSS thật. Đây là cách kiểm thử pipeline đúng đắn cho môi trường lab.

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



Bảng 7. Ba dòng lệnh đáng ngờ lấy từ telemetry tiến trình

Tiến trình | Command line | User | Tiến trình cha
bash | bash -c echo SO-LAB-POWERSHELL-MARKER-2026 | kali | zsh
bash | bash -c echo ZWNobyBTTy1MQUItQkFTRTY0LURFQ09ERUQ= | base64 -d | bash | kali | zsh
base64 | base64 -d | kali | bash



Với cùng sự kiện của dòng đầu tiên, trường process.hash.sha256 có giá trị a3240e3ca305f1482afce389898daece2551098b9862d6d540dcf5fa1822482f — đủ để đối chiếu mẫu khi cần.

Hình 5. Ba lệnh đáng ngờ chạy trên endpoint (marker, payload Base64, thu thập thông tin hệ thống)

Hình 6. Telemetry tiến trình trên sensor: 1.375 sự kiện và các dòng lệnh đáng ngờ

## A.3.5. Kết luận

Chuỗi Elastic Agent → Fleet → Elasticsearch → Hunt hoạt động đầy đủ và trả về đúng dòng lệnh đã chạy. Với hành vi không tạo lưu lượng mạng, sensor mạng không có gì để phân tích; chính telemetry tiến trình mới cung cấp người dùng, tiến trình cha và command line nguyên bản. Để tái hiện đúng bản Windows cần một máy ảo Windows có quyền quản trị để cài Sysmon.

## A.4. Hạn chế của thực nghiệm

• Toàn bộ quá trình điều tra ở ba kịch bản trên là hunting thủ công bằng truy vấn: chưa ghi nhận alert tự động nào từ Suricata hay Elastic Defend cho các hành vi này, nên báo cáo không khẳng định có phát hiện tự động.

• Máy tấn công Kali đồng thời là endpoint được giám sát ở kịch bản 4; điều này giúp giảm số máy ảo nhưng không phản ánh mô hình doanh nghiệp, nơi endpoint và máy tấn công là hai hệ thống tách biệt.

• Để agent gửi được dữ liệu, firewall của SO được mở cho cả dải 192.168.182.0/24 (cổng 8220 và 9200). Trong môi trường thật chỉ nên mở cho đúng IP của endpoint (/32) và bật xác thực mạnh hơn.

• Đồng hồ của Metasploitable không đồng bộ NTP với sensor; khi đối chiếu thời gian giữa auth.log và Zeek phải quy đổi múi giờ (chênh 5 giờ) trước khi kết luận.