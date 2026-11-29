// Scenario 5 — Network Visibility (inline, containers). Nguồn: src/scenarios/s5/readme.md
const T = "0E8F83", RED = "D8452B", INK = "0F1B2D", WH = "FFFFFF", A = "F2A33A", V = "6D4AE0";
const EV = "src/scenarios/s5/evidence/";

module.exports = {
  id: "s5",
  section: "Scenario 5",
  kicker: "SCENARIO 5 · NETWORK VISIBILITY · INLINE",
  accent: T,
  slides: [
    {
      layout: "section",
      n: "05",
      title: "Network Visibility",
      subtitle: "Các container ping và nói chuyện với nhau. Security Onion nằm inline giữa chúng nên thấy từng sự kiện, ở mức nào?",
      tags: ["Baseline", "Inline", "Security Onion 3.4.0", "Zeek · Suricata · PCAP"],
      notes: "Đây là kịch bản baseline về khả năng quan sát, không phải tấn công nên không áp dụng ATT&CK.",
    },
    {
      layout: "figure",
      title: "Mỗi container một cổng trên sensor",
      image: EV + "s5-01-topology.png",
      imageW: 8.0,
      bullets: [
        ["br-<tên>", "bridge host không IP, hai cổng: veth + một NIC của VM"],
        ["br-inline", "trong VM, L2 không IP; Security Onion là một cái switch"],
        ["tc mirred", "ingress mọi NIC → tap-s0 ⇄ tap-s1 → bond0"],
        ["--network none", "không có đường vòng qua Docker bridge"],
      ],
      fontSize: 15,
      takeaway: "Mỗi container một cổng riêng: không còn khoảng mù giữa hai container.",
      notes: "Chỉ mirror ingress để mỗi gói được bắt đúng một lần; mirror cả egress sẽ nhân đôi. Management 192.168.122.10 tách khỏi đường dữ liệu.",
    },
    {
      layout: "table",
      title: "Hành vi nào, Security Onion thấy gì",
      colW: [2.2, 5.2, 4.93],
      head: ["Hành vi", "Ví dụ", "Security Onion thấy"],
      rows: [
        ["Ping chéo", "web ping db, db ping dns", { t: "zeek.conn", mono: true }],
        ["TCP đông-tây", "web → db:3306", { t: "zeek.conn: cổng, byte, thời lượng", mono: false }],
        ["DNS", "web hỏi db.lab tới dns", { t: "zeek.dns: tên truy vấn, kết quả", mono: false }],
        ["HTTP", "attacker curl web", { t: "zeek.http + PCAP", mono: false }],
        ["Phát hiện", "Luật ICMP/TCP/HTTP có marker SO-LAB", "Suricata alert"],
        ["Fail-closed", "Tắt br-inline", { t: "Mọi cặp container mất kết nối", c: RED, b: true }],
      ],
      rowH: 0.62,
      fontSize: 16,
      takeaway: "ICMP, DNS, HTTP: metadata + nội dung. SSH, TLS: chỉ metadata (đã mã hoá).",
      notes: "Mức nhìn thấy khác nhau theo giao thức. Traffic vô hại, mọi payload có marker SO-LAB để Hunt chỉ khớp traffic của lab.",
    },
    {
      layout: "figure",
      title: "Suricata alert trên traffic giữa container",
      image: EV + "s5-13-alerts.jpg",
      imageW: 7.4,
      caption: "SOC → Alerts, lọc source.ip:10.10.0.0/24: 34 alert, 5 nhóm",
      panelTitle: "Chuỗi điều tra",
      bullets: [
        ["Luật có sẵn", "GPL ICMP PING *NIX (18), ET SCAN mySQL 3306 (6)"],
        ["Luật tự viết", "ba luật SO-LAB: ICMP (6), HTTP User-Agent (2), db:3306 (2)"],
        ["Pivot", "Hunt → Alerts → PCAP → Case"],
      ],
      fontSize: 15,
      query: 'source.ip:"10.10.0.0/24"',
      takeaway: "Có zeek.conn không đồng nghĩa có alert: chỉ ghi “Suricata phát hiện” khi thấy trong Alerts.",
      notes: "Ba luật SO-LAB thêm qua Detections → Create (engine Suricata). Sau demo disable lại. Đã xác minh PCAP pivot thấy nguyên văn User-Agent SO-LAB-NET.",
    },
    {
      layout: "twoUp",
      title: "Hai thí nghiệm đối chứng",
      items: [
        {
          head: "Fail-closed: sensor nằm trên đường đi", color: RED,
          image: EV + "s5-15-failclosed-down.png",
          body: "br-inline DOWN → web ping db mất 100%. SOC vẫn trả 302 qua enp1s0 vì management không đi qua bridge.",
        },
        {
          head: "Cùng cổng: sensor không thấy", color: T,
          image: EV + "s5-18-hunt-ghost.jpg",
          body: "ghost (10.10.0.99) cắm cùng br-web với web: ping, HTTP thông nhưng Hunt trả 0 kết quả.",
        },
      ],
      maxH: 2.95,
      takeaway: "“Thấy được” phụ thuộc vào việc traffic có đi qua sensor hay không.",
      notes: "Fail-closed chứng minh sensor inline. Thí nghiệm ghost chứng minh khoảng mù khi hai container dùng chung một cổng. Khôi phục br-inline ngay sau khi thử.",
    },
    {
      layout: "cards",
      title: "Bài học khi vận hành",
      headSize: 19,
      cards: [
        {
          icon: "FaWrench", color: A, iconColor: INK,
          head: "Checksum offload", sub: "Zeek bỏ qua nội dung",
          bullets: ["Lần đầu chỉ có conn + weird (bad_TCP_checksum)", "Sửa: ethtool -K eth1 tx off trong mỗi container", "Sau đó Zeek ghi dns.log, http.log"],
        },
        {
          icon: "FaSyncAlt", color: T, iconColor: WH,
          head: "Không bền qua reboot", sub: "tc, veth, br-inline",
          bullets: ["Cấu hình mất khi khởi động lại VM", "Chạy lại phần dựng trong VM", "Script chạy lặp lại được"],
        },
        {
          icon: "FaExclamationTriangle", color: RED, iconColor: WH,
          head: "Điểm lỗi duy nhất", sub: "Giới hạn của mô hình",
          bullets: ["Security Onion là single point of failure", "Chỉ IDS: alert, không drop", "Container chung kernel, không đại diện máy thật"],
        },
      ],
      takeaway: "Đã xác minh trên Security Onion 3.4.0 (16/11/2026): conn, dns, http, alert, PCAP, Case.",
      notes: "Ba điều cần biết khi tái hiện: checksum offload, cấu hình mất khi reboot, và giới hạn của mô hình inline.",
    },
  ],
};
