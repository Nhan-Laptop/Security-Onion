# Web Attack Detection (signature)

Bốn nhóm request dò quét tới Apache, để chứng minh chuỗi alert → Hunt → packet.

- Kỹ thuật ATT&CK: **T1595.002 — Active Scanning: Vulnerability Scanning**, **T1190 — Exploit Public-Facing Application**.
- Câu hỏi cần trả lời: *Request nào khớp rule? Rule nào bắn, mức nào? Có lấy lại được payload không?*

## Môi trường

Lab VMware: Kali `192.168.100.50` → Metasploitable `192.168.100.188:80`, sensor đọc VMnet2.

## Chạy kịch bản

```bash
curl --path-as-is "http://192.168.100.188/../../../../etc/passwd"
for p in /.env /.git/config /phpinfo.php; do curl "http://192.168.100.188$p"; done
curl -A "sqlmap/1.7.2#stable" "http://192.168.100.188/?id=1"
curl -A '${jndi:ldap://127.0.0.1:1389/a}' 'http://192.168.100.188/?x=${jndi:ldap://127.0.0.1:1389/a}'
```

Hoặc chạy `scripts/s3-requests.sh` (đã đóng gói sẵn bốn nhóm request).

## Bằng chứng

| Nguồn | Nội dung | Trạng thái |
|---|---|---|
| Suricata | 20 alert ≥ medium; Log4j sid **2034647** high; `/etc/passwd` sid **2049400** | đã kiểm chứng |
| SOC Alerts | 60 alert / 15 nhóm / 10 critical-high | đã kiểm chứng |
| SOC Hunt | `rule.name:*log4j*` → **14** alert | đã kiểm chứng |
| PCAP | payload JNDI còn trong `/nsm/suripcap`, 637 gói | đã kiểm chứng |

Ảnh: `evidence/s3-01…05`. Tài liệu Word: `doc-4.5.md`. Truy vấn mẫu: `scripts/s3-queries.sh`.

## Truy vấn dùng lại

```text
event.dataset:"suricata.alert" AND destination.ip:192.168.100.188
event.dataset:suricata.alert AND rule.name:*log4j*
```
