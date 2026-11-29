# Security Onion 

> Nhan_laptop
> Lvy-H
> Supershy

## Security Onion là gì ? 

Security Onion hiện được mô tả chính thức là một nền tảng mở dành cho:
- network visibility.
- host visibility
- intrusion detection honeypots
- log management
- case management

![alt text](assets/Security_onion.png)

Nó kết hợp các nguồn telemetry rồi đưa chúng vào Elasticsearch (là một công cụ tìm kiếm và phân tích dữ liệu phân tán mã nguồn mở dựa trên nền tảng Apache Lucene) và cung cấp các giao diện phục vụ detection, dashboards, threat hunting và investigation.

Security Onion có thể thực hiện nhiều chức năng SIEM (Security Information and Event Management là giải pháp công nghệ quản lý thông tin và sự kiện bảo mật, giúp doanh nghiệp thu thập, phân tích dữ liệu và phát hiện các mối đe dọa an ninh mạng), nhưng về bản chất nó mạnh đặc biệt ở network security monitoring + investigation hơn là một SIEM tổng quát cho mọi loại nghiệp vụ doanh nghiệp.

## Motivation 
Một mạng doanh nghiệp nhỏ có thể nhìn như sau:

![alt text](assets/SEM.png)

Vấn đề là mỗi thiết bị tạo dữ liệu ở nơi khác nhau.

| Pain point                       | Vấn đề thực tế                                                |
| -------------------------------- | ------------------------------------------------------------- |
| Log phân tán                     | Firewall, Windows, Linux, IDS mỗi nơi một log                 |
| Alert thiếu context              | IDS nói “suspicious traffic” nhưng chưa biết host đang làm gì |
| Traffic mã hóa                   | Network sensor có thể không nhìn thấy nội dung                |
| Alert fatigue                    | Quá nhiều detection, khó biết cái nào quan trọng              |
| Không có packet evidence         | Có alert nhưng khó chứng minh chuyện gì đã xảy ra             |
| Không phát hiện được hành vi mới | Signature-only không đủ                                       |
| Không có investigation workflow  | Analyst phát hiện nhưng không có nơi quản lý case             |


Security Onion giải quyết bằng cách kết hợp network telemetry, endpoint telemetry, PCAP, detections và case management.

## Technology stack 
![alt text](assets/technology_stack.png)

| Technology                        | Vai trò               | Bạn sẽ chứng minh gì?                |
| --------------------------------- | --------------------- | ------------------------------------ |
| **Security Onion**                | Nền tảng trung tâm    | Unified security monitoring          |
| **Suricata**                      | NIDS + detection      | Signature-based detection            |
| **Zeek**                          | Network telemetry     | Connection/DNS/HTTP/SSL/FTP metadata |
| **Suricata PCAP**                 | Full packet capture   | Forensic evidence                    |
| **Elasticsearch**                 | Storage/search/index  | SIEM data layer                      |
| **Elastic Agent / Fleet**         | Endpoint telemetry    | Host visibility                      |
| **osquery**                       | Endpoint query        | Host investigation                   |
| **Strelka**                       | File analysis         | Metadata từ file network             |
| **Sigma / ElastAlert**            | Detection             | Log-based detection                  |
| **YARA**                          | File detection        | File-based detection                 |
| **OpenCanary**                    | Honeypot              | Intrusion detection honeypot         |
| **Syslog / Elastic integrations** | Third-party telemetry | Firewall/router/server visibility    |
| **SOC**                           | Main UI               | Alerts/Dashboards/Hunt/Cases/PCAP    |
| **Kibana**                        | Advanced analytics    | Deep investigation                   |
| **CyberChef**                     | Analyst utility       | Decode/analyze data                  |
| **Attack Navigator**              | ATT&CK view           | Mapping attack behavior              |
| **Docker containers**             | Lab nhẹ               | attacker / web / db / dns / ...      |
| **Linux bridge + tc**             | Đường đi inline       | SO nằm trong đường đi của traffic    |

Endpoint visibility dùng Elastic Agent + Elastic Fleet, trong đó Osquery có thể dùng để thực hiện live/scheduled queries.

## Kiến trúc hoạt động 

```mermaid 
flowchart TD
    Internet["Internet"] --> FW["Firewall<br/>OPNsense"]
    
    FW --- LAN_BUS["Enterprise LAN"]
    
    subgraph LAN [" Enterprise LAN "]
        direction LR
        Users["Users"]
        Servers["Servers"]
        DMZ["DMZ"]
    end
    
    LAN_BUS --- LAN
    LAN_BUS -->|SPAN / TAP| SO["<b>Security Onion</b><br/>-------------------<br/>• Suricata<br/>• Zeek<br/>• PCAP<br/>• Strelka<br/>-------------------<br/>• Elasticsearch<br/>• Elastic Agent<br/>• Fleet"]
    
    SO --> SOC["<b>Security Onion Console</b><br/>-------------------<br/>• Alerts<br/>• Dashboards<br/>• Hunt<br/>• Detections<br/>• PCAP<br/>• Cases"]

    %% Bảng màu trang trí (tuỳ chọn)
    style Internet fill:#f9f9f9,stroke:#333,stroke-width:1px
    style FW fill:#e1f5fe,stroke:#0288d1,stroke-width:2px
    style SO fill:#fff3e0,stroke:#f57c00,stroke-width:2px
    style SOC fill:#e8f5e9,stroke:#388e3c,stroke-width:2px
```
Security Onion yêu cầu interface dùng để sniff traffic phải dành riêng cho sniffing và không có IP address; management interface mới là interface có IP.

## Inline vs Out-of-band

| Tiêu chí | Out-of-band (SPAN / TAP / mirror) | Inline (in-path) |
| --- | --- | --- |
| Vị trí sensor | Nhận **bản copy** của traffic | Nằm **trên đường đi** của traffic |
| Nếu sensor chết | Mạng vẫn chạy, chỉ mất khả năng quan sát | Mạng đứt (fail-closed) trừ khi có bypass |
| Sensor thấy gì | Những gì switch/hypervisor copy sang | Mọi frame **đi qua** sensor; muốn thấy traffic giữa hai host thì mỗi host phải có cổng riêng trên sensor |
| Rủi ro | Mirror thiếu một chiều, mất packet khi quá tải | Thêm độ trễ, là single point of failure |
| Trong đồ án này | Lần chạy đầu của Scenario 1 (`tc mirror` ở host) | **Mô hình chính** cho các scenario còn lại |

> **Lưu ý về phạm vi "inline":** Security Onion được thiết kế cho giám sát thụ động (interface sniffing không có IP, Suricata đọc từ `bond0`). Theo các thảo luận cộng đồng, Security Onion không có chế độ IPS/drop chính thức; cần đối chiếu lại với tài liệu 3.x trước khi khẳng định trong báo cáo. Vì vậy "inline" ở đây nghĩa là **in-path**: traffic bắt buộc đi xuyên qua VM Security Onion qua một L2 bridge, nhưng việc phát hiện vẫn là IDS (alert, không drop).

## Architecture dành cho project (inline + containers)

Lab dựng bằng container để nhẹ; chỉ có Security Onion (và Windows ở Scenario 4) là VM. Thiết kế dùng Security Onion như **một cái switch**: mỗi container cắm vào một cổng riêng của VM, nên mọi gói giữa hai container bất kỳ đều đi xuyên qua sensor.

```mermaid
flowchart LR
    ATT["attacker<br/>10.10.0.10"] --- B1["br-attacker"] --- P1
    WEB["web<br/>10.10.0.20"] --- B2["br-web"] --- P2
    DB["db<br/>10.10.0.21"] --- B3["br-db"] --- P3
    DNS["dns<br/>10.10.0.53"] --- B4["br-dns"] --- P4
    subgraph SO ["Security Onion VM - inline, đóng vai switch"]
        P1["NIC 1"] --- BRI
        P2["NIC 2"] --- BRI
        P3["NIC 3"] --- BRI
        P4["NIC 4"] --- BRI
        BRI["br-inline<br/>L2 bridge, không IP"]
        BRI -.->|"tc mirred ingress<br/>trên mọi NIC"| TAP["tap-s0 / tap-s1"]
        TAP --> BOND["bond0<br/>Suricata, Zeek, PCAP"]
    end
    ANALYST["Analyst"] -->|"HTTPS, management enp1s0<br/>192.168.122.10"| SOC["SOC Console"]
    SO --- SOC
    style SO fill:#fff3e0,stroke:#f57c00,stroke-width:2px
    style SOC fill:#e8f5e9,stroke:#388e3c,stroke-width:2px
```

Mỗi `br-<tên>` là một bridge của host, **không có IP**, chỉ có hai cổng: veth của container và một NIC của VM. Bên trong VM, mọi NIC nằm chung `br-inline`, nên vẫn là một subnet `10.10.0.0/24`, không cần định tuyến.

| Thành phần | Địa chỉ | Vai trò |
|---|---|---|
| `attacker` (container) | `10.10.0.10/24` | Sinh traffic: nmap, curl, ssh, ping |
| `web` (container nginx) | `10.10.0.20/24` | Mục tiêu web (Scenario 1, 3, 5) |
| `db` (container, listener cổng 3306 giả) | `10.10.0.21/24` | Đối tác đông-tây của `web` (Scenario 5) |
| `dns` (container dnsmasq) | `10.10.0.53/24` | Phân giải tên nội bộ, sinh `zeek.dns` (Scenario 5) |
| `sshhost` (container, cổng riêng khi cần) | `10.10.0.30/24` | Mục tiêu SSH + Elastic Agent (Scenario 2, 6) |
| `canary` (container OpenCanary, cổng riêng khi cần) | `10.10.0.40/24` | Honeypot (Scenario 7) |
| Windows VM (tùy chọn, cổng riêng) | `10.10.0.50/24` | Endpoint (Scenario 4) |
| Security Onion management | `192.168.122.10` | SOC, Fleet, tách khỏi đường dữ liệu |

Mỗi container thêm một cổng nghĩa là thêm một NIC cho VM. Nhóm bốn container của Scenario 5 dùng bốn NIC; `sshhost`, `canary` và Windows chỉ được cắm thêm khi chạy scenario của chúng, để không vượt quá số slot PCI của VM.

Mặt phẳng quản lý (management) tách khỏi đường dữ liệu: `sshhost` có thêm eth0 trên Docker bridge để agent về được `192.168.122.10`. Mọi container còn lại dùng `--network none` để không có đường vòng qua Docker bridge và bỏ qua sensor.

> **Ghi chú tài liệu:** các lệnh dựng chi tiết trong [`scenarios_step_by_step.md`](scenarios_step_by_step.md), mục 3, vẫn mô tả bản hai segment `br-ext`/`br-int` cũ và cần cập nhật theo thiết kế một cổng cho mỗi container ở trên.

## Architecture tham chiếu (out-of-band, SPAN/TAP) 


```mermaid
flowchart TD
    INET["INTERNET"] --> FW["OPNsense<br/>Firewall"]
    FW --> CS["Core Switch"]

    subgraph LAN [" Mạng nội bộ / Enterprise Network "]
        direction LR
        subgraph USERS [" USERS "]
            U_PC["Windows PC"]
        end

        subgraph SERVERS [" SERVERS "]
            S_SRV["Windows / Linux"]
        end

        subgraph DMZ_ZONE [" DMZ "]
            D_WEB["Web Server"]
        end
    end

    CS --- USERS
    CS --- SERVERS
    CS --- DMZ_ZONE

    CS -->|SPAN / TAP| SO["<b>SECURITY ONION</b><br/>-----------------------<br/>• Suricata<br/>• Zeek<br/>• PCAP<br/>• Strelka<br/>-----------------------<br/>• Elasticsearch<br/>• Elastic Fleet<br/>-----------------------<br/><b>SOC Console</b><br/>├─ Alerts<br/>├─ Dashboards<br/>├─ Hunt<br/>├─ Detections<br/>├─ PCAP<br/>└─ Cases"]

    SO --> ANALYST["SECURITY ANALYST"]

    %% Tùy chỉnh màu sắc đồ họa
    style INET fill:#f9f9f9,stroke:#666,stroke-width:1px
    style FW fill:#e1f5fe,stroke:#0288d1,stroke-width:2px
    style CS fill:#ede7f6,stroke:#512da8,stroke-width:2px
    style SO fill:#fff3e0,stroke:#f57c00,stroke-width:2px
    style ANALYST fill:#e8f5e9,stroke:#388e3c,stroke-width:2px
```

## Scenarios -usecase 
### Scenario 1 — Network Scanning
```
Kali
 │
 │ scan
 ▼
Enterprise network
 │
 ▼
Security Onion
 ├── Suricata alert
 ├── Zeek connection logs
 └── PCAP
```
Mục tiêu:
```
Chứng minh NIDS có thể phát hiện reconnaissance và analyst có thể pivot từ alert → network metadata → PCAP.
```

ATT&CK mapping có thể dùng:
- T1046 — Network Service Scanning

### Scenario 2 — Authentication Attack Simulation

```
Kali
   │
   │ repeated failed login
   ▼
sshhost (container)
   │
   ├── auth log
   └── network connection
          │
          ▼
     Security Onion
```

Kiểm tra : 
- NETWORK VIEW
- HOST VIEW

Endpoint được quản lý bằng Elastic Agent/Fleet và có thể thu thập system authentication logs.

attack vector : 
```
source.ip
       ↓
failed login
       ↓
host
       ↓
user
       ↓
timeline
       ↓
case
```
**Hai cách triển khai** (cùng một kịch bản, khác môi trường):

| | Container, inline | VMware, out-of-band (Supershy) |
|---|---|---|
| Attacker | container `attacker` `10.10.0.10` | Linux/Kali `192.168.100.50` |
| Mục tiêu | container `sshhost` `10.10.0.30` | Metasploitable 2 `192.168.100.188` |
| Cách sensor thấy traffic | Đi xuyên qua `br-inline` | `VMnet2` promiscuous vSwitch → NIC sniffing `ens34` |
| Host view | Elastic Agent trong container (`system.auth`) | `/var/log/auth.log` trên Metasploitable 2 |
| Script | lệnh `docker exec` hoặc script bên phải | [`src/scenarios/s2/auth_attack_simulation.sh`](src/scenarios/s2/auth_attack_simulation.sh) |

ATT&CK: **T1110 — Brute Force**, sub-technique **T1110.001 — Password Guessing**. Tài liệu đầy đủ của bản VMware: [`src/scenarios/s2/readme.md`](src/scenarios/s2/readme.md).

Điểm nhấn: SSH được mã hóa nên Zeek chỉ thấy kết nối tới cổng 22 và banner; auth log mới cho biết user bị dò và kết quả `Failed password`. Đây là giá trị của hai lớp giám sát (network + host).

### Scenario 3 — Suspicious Web Activity
```
Kali / Client
       │
       ▼
     DMZ
       │
   Web Server
       │
       ▼
 Security Onion
 ```

Tạo một request không phá hoại tới web server.

Security Onion có thể cho thấy: 
```
Suricata
   ↓
Alert

Zeek
   ↓
HTTP metadata

PCAP
   ↓
Packet evidence
```

Sau đó:
```
Alert
  ↓
Dashboards
  ↓
Hunt
  ↓
PCAP
  ↓
Case
```
### Scenario 4 — Endpoint Detection
Windows endpoint cài Elastic Agent.
```
Windows
   │
   ├── Process
   ├── Network
   ├── File
   ├── Registry
   └── Security logs
          │
          ▼
     Elastic Agent
          │
          ▼
      Security Onion
```

có thể tạo một harmless test event, chẳng hạn một hành vi PowerShell có chủ ý trong lab, rồi tạo Sigma detection.

- Security Onion hỗ trợ Sigma detections thông qua Detections interface.

Điều này chứng minh:

- Threat Hunting không chỉ dựa vào network packet.

Triển khai của nhóm (Supershy) trên VMware, tài liệu đầy đủ ở [`src/scenarios/s4/readme.md`](src/scenarios/s4/readme.md):

- **Topology:** Security Onion làm Fleet Server `192.168.182.10` (cổng 8220); Windows Endpoint `192.168.182.20` cài Elastic Agent và Sysmon.
- **Sysmon:** Event ID 1 (Process Creation, có command line, parent, hash), 3 (Network Connection), 11 (File Create).
- **Firewall Security Onion 3.3:** mặc định chặn cổng 443 và 8220; mở bằng `sudo so-firewall includehost analyst <CIDR> --apply` và `sudo so-firewall includehost fleet <CIDR> --apply` (không dùng `so-allow` cũ). Lệnh cài agent cần cờ `--insecure` vì chứng chỉ tự ký trong lab.
- **Mô phỏng:** [`endpoint_simulation.ps1`](src/scenarios/s4/endpoint_simulation.ps1) (Windows) và [`endpoint_simulation.sh`](src/scenarios/s4/endpoint_simulation.sh) (Linux): lệnh PowerShell có marker `SO-LAB-POWERSHELL`, lệnh mã hóa Base64 (`-EncodedCommand`), thu thập thông tin hệ thống.
- **ATT&CK:** T1059.001 (PowerShell), T1082 (System Information Discovery).
- **Truy vấn Hunt:** `event.code:1 AND process.command_line:*SO-LAB-POWERSHELL*`.

Trong lab inline, cắm Windows VM vào một cổng riêng của Security Onion (`10.10.0.50/24`); xem ghi chú trong [`scenarios_step_by_step.md`](scenarios_step_by_step.md), Scenario 4.



### Scenario 5 — Network Visibility (inline, containers)

```
attacker ─ br-attacker ─┐                          ┌─ br-web ─ web
                        │                          │
db ─────── br-db ───────┤   Security Onion (inline)├─ br-dns ─ dns
                        │   br-inline = switch     │
                        └──────────────────────────┘
                              ├── Zeek: conn / dns / http
                              ├── Suricata: alert
                              └── PCAP
```

Mục tiêu: cho các container **ping và nói chuyện lẫn nhau**, và chứng minh Security Onion nằm inline nhìn thấy từng sự kiện giữa mọi cặp container.

Vì mỗi container có cổng riêng trên sensor, không còn khoảng "mù" giữa hai container như khi chúng dùng chung một segment.

| Hành vi | Ví dụ | Security Onion thấy gì |
|---|---|---|
| Ping chéo | `web` ping `db`, `db` ping `dns` | `zeek.conn` giao thức `icmp`, cả hai chiều |
| TCP đông-tây | `web` kết nối `db:3306` | `zeek.conn` (cổng, byte, thời lượng) |
| DNS | `web` hỏi `db.lab` tới `dns` | `zeek.dns` (tên truy vấn, kết quả) |
| HTTP | `attacker` curl `web` | `zeek.http` (method, URI, User-Agent, status) và PCAP |
| Phát hiện | Luật ICMP echo tự viết có marker `SO-LAB` | Suricata alert |
| Fail-closed | Tắt `br-inline` | Mọi cặp container mất kết nối với nhau |

Mức nhìn thấy khác nhau theo giao thức: metadata và nội dung với ICMP, DNS, HTTP không mã hóa; chỉ metadata với traffic đã mã hóa (SSH, TLS).

Tùy chọn đối chứng: cắm hai container vào **cùng một** `br-<tên>`. Traffic giữa chúng không đi qua sensor, nên không xuất hiện trong Hunt. Đây là bằng chứng rằng "thấy được" phụ thuộc vào việc traffic có đi qua sensor hay không.

Chuỗi điều tra: `Hunt (zeek.conn / zeek.dns / zeek.http) → Alerts → PCAP → Case`.

### Scenario 6 — Host Visibility (containers + Elastic Agent)

```
attacker ── SSH hợp lệ ──► sshhost (container)
                              │
                              ├── system.auth: user, source.ip, outcome
                              ├── process / socket trên host
                              └── Elastic Agent ──► Security Onion
```

Mục tiêu: chỉ ra thông tin mà network sensor **không thể** có. Phiên SSH được mã hóa nên Zeek chỉ thấy kết nối tới port 22; còn host cho biết user nào đăng nhập, từ IP nào, đã chạy tiến trình gì, mở cổng nào.

Khác Scenario 2 (nhiều lần đăng nhập thất bại): Scenario 6 dùng một phiên đăng nhập **thành công**, rồi đối chiếu bảng *Network view* và *Host view* của cùng một sự kiện.

Giới hạn: container dùng chung kernel với host, nên chỉ quan sát được log/tiến trình trong container và chỉ dùng System integration; không thay thế Elastic Defend trên máy thật như Scenario 4.

Đã dựng và xác minh trên Security Onion 3.4.0 (18/11/2026): network view (`zeek.conn`, `zeek.ssh` không có user), host view (`system.auth`: `user.name`, `source.ip`, `ssh_login`, `success`), PCAP mã hóa và thí nghiệm đối chứng (dừng agent thì mất host view). Chi tiết, bằng chứng, cách tái hiện và slide: [`src/scenarios/s6/`](src/scenarios/s6/readme.md).

### Scenario 7 — Honeypot (canary container)

```
              DMZ
               │
        ┌──────▼──────┐
        │ OpenCanary  │
        │ Honeypot    │
        └──────┬──────┘
               │
               ▼
         Security Onion
               │
             Alert
```

Security Onion có Intrusion Detection Honeypot dựa trên OpenCanary; kết nối tới các service honeypot có thể tạo alert.


### Threat Hunting workflow
Phần này phải được xem là một chapter riêng, không phải phụ của IDS.

Official Security Onion mô tả Hunt là interface được thiết kế riêng cho threat hunting, với query mặc định tập trung hơn vào các hoạt động cần điều tra.

```
                ALERT
                  │
                  ▼
              Analyst
                  │
        ┌─────────┴─────────┐
        │                   │
    What happened?      Is it isolated?
        │                   │
        ▼                   ▼
       Hunt             Correlate
        │                   │
        └─────────┬─────────┘
                  │
                  ▼
                 PCAP
                  │
                  ▼
               Evidence
                  │
                  ▼
                CASE
```
DS tells us that something suspicious happened. Threat hunting helps us determine whether the event is isolated, what else happened around it, and whether the same behavior exists elsewhere.
### Case Management

Cases cho phép analyst lấy dữ liệu từ Alerts, Dashboards và Hunt rồi chuyển thành investigation case, assign analyst, thêm comments, attachments và observables.
```
CASE-001
Suspicious Network Scanning

CASE-002
Repeated Authentication Failures

CASE-003
Suspicious Web Activity
```
Mỗi case:

```
Title
Severity
Affected Host
Source IP
Destination IP
Timestamp
Detection
Evidence
PCAP
Investigation
Conclusion
```

## Combine 
| Scenario | Attack Technique | MITRE ATT&CK ID | Security Onion Data Source | Primary Detection / Artifact |
| :--- | :--- | :--- | :--- | :--- |
| **1. Reconnaissance** | Network Service Scanning | `T1046` | Zeek (`conn.log`), Suricata | NIDS Alert + High Volume SYN Packets |
| **2. Auth Attack** | Brute Force / Password Guessing | `T1110`, `T1110.001` | Zeek (`conn`, `ssh`) + Elastic Agent / `auth.log` | Event ID 4625 (Windows) / `sshd` `Failed password` |
| **3. Web Attack** | Exploit Public-Facing App | `T1190` | Zeek (`http.log`), Suricata | HTTP 4xx/5xx errors, SQLi/XSS Payloads |
| **4. Endpoint Execution** | Command and Scripting Interpreter (PowerShell), System Information Discovery | `T1059.001`, `T1082` | Elastic Agent + Sysmon | Event ID 4688 / Sysmon Event ID 1, 3, 11 |
| **5. Network Visibility** | Baseline telemetry (không phải kỹ thuật tấn công) | `N/A` | Zeek (`conn`, `dns`, `http`), Suricata, PCAP qua đường inline | Zeek event giữa mọi cặp container + PCAP; traffic cùng cổng không xuất hiện |
| **6. Host Visibility** | Valid Accounts / Unix Shell | `T1078`, `T1059.004` | Elastic Agent (`system.auth`, process) | Đăng nhập SSH thành công: user + source IP + tiến trình trên host |
| **7. Honeypot** | Honeypot Trigger | `DS0028` | OpenCanary Integration | Unauthorized Service Connection Alert |


## Tài liệu và script theo scenario

| Scenario | Tài liệu chi tiết | Script / bằng chứng |
|---|---|---|
| 1. Network Scanning | [`src/scenarios/s1/readme.md`](src/scenarios/s1/readme.md) | `scenario1-metasploitable-scan.txt` |
| 2. Auth Attack (VMware) | [`src/scenarios/s2/readme.md`](src/scenarios/s2/readme.md) | `auth_attack_simulation.sh` |
| 4. Endpoint Detection (VMware) | [`src/scenarios/s4/readme.md`](src/scenarios/s4/readme.md) | `endpoint_simulation.ps1`, `endpoint_simulation.sh` |
| 1–7 (lab inline, containers) | [`scenarios_step_by_step.md`](scenarios_step_by_step.md) | Dựng lab ở mục 3 của file này |
| Trạng thái, rủi ro, điểm chưa xác minh | [`scenarios_report.md`](scenarios_report.md) | n/a |

## Hiện thực

### Hiện thực chính: inline với containers

Thứ tự dựng (lệnh đầy đủ trong [`scenarios_step_by_step.md`](scenarios_step_by_step.md), mục 3, cần cập nhật theo thiết kế một cổng cho mỗi container):

1. **Host:** với mỗi container tạo một bridge không IP `br-<tên>` (`br-attacker`, `br-web`, `br-db`, `br-dns`); mở `DOCKER-USER` để frame trong từng bridge không bị chặn.
2. **VM Security Onion:** gắn mỗi bridge một NIC virtio, ví dụ `enp8s0` … `enp11s0`.
3. **Trong VM:** gộp mọi NIC vào `br-inline` (L2 bridge, không IP), rồi dùng `tc mirred` ở **ingress** của từng NIC sang cặp `veth` `tap-s0`/`tap-s1`; `tap-s1` được thêm vào `bond0` làm interface sniffing. Chỉ mirror ingress để mỗi gói được bắt đúng một lần.
4. **Containers:** chạy với `--network none`, nối mỗi container vào `br-<tên>` của nó, cùng subnet `10.10.0.0/24`.
5. **Kiểm tra:** `ping` từ `web` tới `db` phải thông, `tcpdump -i br-inline` trong VM phải thấy ICMP, và `tcpdump -i bond0` phải thấy cùng traffic đó.

> Phần `bond0` và `veth` là cách ghép vào pipeline sniffing của Security Onion; cần xác minh trên bản 3.3.0 trước khi ghi "đã hoàn thành". Bộ lọc MAC (`clean-traffic`) của libvirt cũng có thể chặn frame khi VM làm bridge.

### Phụ lục A — Lần chạy đầu: out-of-band (Metasploitable VM + tc mirror) 

1. Tạo VM từ `metasploitable2.qcow2`.
2. Metasploitable 2 cũ không boot được khi disk dùng VirtIO; VM rơi vào `(initramfs)` và chỉ thấy `lo`.
3. Đổi disk bus sang **SATA/IDE**.
4. Đổi NIC sang **e1000**.
5. Nối NIC duy nhất vào **`lab-net`**, không nối `default`/bridged.

#### Trên máy host 
Trên host:

```bash
sudo virsh net-dhcp-leases lab-net
```

Kết quả thực tế:

```text
MAC 52:54:00:ef:1e:15
IP  192.168.100.188/24
```

Kiểm tra target sống:

```bash
ping -c 3 192.168.100.188
```

#### Xác định tap 

xem interface của meta: 
```
(base) ┌──(nhanlaptop㉿nhanlaptop)-[~/UIT/NT204/Security-Onion]
└─$    sudo virsh domiwwflist linux2024
 Interface   Type      Source    Model   MAC
------------------------------------------------------------
 vnet2       network   lab-net   e1000   52:54:00:ef:1e:15

Metasploitable tap = vnet2
```
của Security: 
```
(base) ┌──(nhanlaptop㉿nhanlaptop)-[~/UIT/NT204/Security-Onion]
└─$ sudo virsh domiflist rocky9
 Interface   Type      Source    Model    MAC
-------------------------------------------------------------
 vnet0       network   default   virtio   52:54:00:0d:bf:fa
 vnet1       network   lab-net   virtio   52:54:00:bb:47:60
```

Nên:

```text
   Security Onion sniffing tap = vnet1
```

 - vnet0 → management, mạng default.
 - vnet1 → sniffing, mạng lab-net.


Trong VM Security Onion chạy:

 ```bash
   ip -br addr
 ```
 ![alt text](image.png)


#### Dùng tap để mirror

Sau khi xác định:

```text
  Target tap: vnet2
  SO sniffing tap: vnet1
```

Mirror traffic:

```bash
  sudo tc qdisc add dev vnet2 clsact
```

```bash
   sudo tc filter add dev vnet2 ingress pref 49151 matchall action mirred egress mirror dev vnet1
```

```bash
   sudo tc filter add dev vnet2 egress pref 49151 matchall action mirred egress mirror dev vnet1
```


Kiểm tra:

```bash
  sudo tc -s filter show dev vnet2 ingress
  sudo tc -s filter show dev vnet2 egress
```

```
filter protocol all pref 49151 matchall chain 0
filter protocol all pref 49151 matchall chain 0 handle 0x1
  not_in_hw (rule hit 0)
        action order 1: mirred (Egress Mirror to device vnet1) pipe
        index 1 ref 1 bind 1 installed 32 sec used 32 sec
        Action statistics:
        Sent 0 bytes 0 pkt (dropped 0, overlimits 0 requeues 0)
        backlog 0b 0p requeues 0

filter protocol all pref 49151 matchall chain 0
filter protocol all pref 49151 matchall chain 0 handle 0x1
  not_in_hw (rule hit 14)
        action order 1: mirred (Egress Mirror to device vnet1) pipe
        index 2 ref 1 bind 1 installed 28 sec used 1 sec firstused 27 sec
        Action statistics:
        Sent 728 bytes 14 pkt (dropped 0, overlimits 0 requeues 0)
        backlog 0b 0p requeues 0

```

Kết quả thực tế:

```text
linux2024: vnet2 → lab-net → 52:54:00:ef:1e:15
rocky9:     vnet1 → lab-net → Security Onion sniffing NIC
```

## References 



- https://docs.securityonion.net/en/3/main/introduction
- https://viblo.asia/p/elasticsearch-la-gi-1Je5E8RmlnL
- https://aws.amazon.com/vi/what-is/elasticsearch/
- https://www.viettelidc.com.vn/tin-tuc/siem-la-gi
- https://thietbimanggiare.com/tin-tuc/mo-hinh-mang-cho-doanh-nghiep.html