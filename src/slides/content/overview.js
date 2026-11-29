// Mở đầu + so sánh chung. Chỉ khai báo dữ liệu; bố cục nằm trong lib/deck.js.
const A = "F2A33A", T = "0E8F83", V = "6D4AE0", INK = "0F1B2D", WH = "FFFFFF", RED = "D8452B";

const opening = {
  id: "overview",
  section: "Mở đầu",
  kicker: "TỔNG QUAN",
  accent: "5B6B82",
  slides: [
    {
      layout: "title",
      icons: ["FaSearch", "FaNetworkWired", "FaDesktop"],
      kicker: "Security Onion 3.x",
      title: "Ba kịch bản: quét cổng,\nthấy mọi cặp, thấy cả máy",
      subtitle: "Scenario 1 · Scenario 5 · Scenario 6   |   Zeek · Suricata · PCAP · Elastic Agent",
      footer: "NT204 · nhóm 10  |  Lab KVM/libvirt + Docker",
      notes: "Giới thiệu ba kịch bản đã dựng và xác minh trên lab: S1 out-of-band, S5 và S6 inline với container. Mỗi kịch bản trả lời một câu hỏi khác nhau về khả năng quan sát của Security Onion.",
    },
    {
      layout: "cards",
      title: "Ba kịch bản, ba câu hỏi",
      headSize: 18,
      cardFont: 13,
      cards: [
        {
          icon: "FaSearch", color: A, iconColor: INK, tag: "T1046",
          head: "S1 · Network Scanning", sub: "Out-of-band · Security Onion 3.3.0",
          big: "Ai quét máy nào, cổng nào, khi nào?", bigColor: RED, bigLines: 2,
          bullets: ["nmap từ host vào Metasploitable 2", "tc mirred copy traffic sang NIC sniff", "Zeek ghi 1.000 sự kiện zeek.conn"],
        },
        {
          icon: "FaNetworkWired", color: T, iconColor: WH, tag: "baseline",
          head: "S5 · Network Visibility", sub: "Inline · Security Onion 3.4.0",
          big: "Sensor thấy gì giữa mọi cặp container?", bigColor: T,
          bullets: ["4 container, mỗi con một cổng riêng", "Zeek conn/dns/http, Suricata, PCAP", "Fail-closed và đối chứng cùng cổng"],
        },
        {
          icon: "FaDesktop", color: V, iconColor: WH, tag: "T1078",
          head: "S6 · Host Visibility", sub: "Inline + Elastic Agent · SO 3.4.0",
          big: "Mạng thấy gì, máy thấy gì?", bigColor: V,
          bullets: ["Cùng một phiên SSH, hai lớp nhìn", "Host: ai, khoá nào, thành công không", "Mạng: chỉ kết nối và banner"],
        },
      ],
      takeaway: "Từ “có ai đó quét” đến “biết cả người đăng nhập”: mỗi kịch bản thêm một lớp nhìn.",
      notes: "S1 là reconnaissance (T1046). S5 là baseline về khả năng quan sát, không phải tấn công nên không có ATT&CK ID. S6 minh hoạ Valid Accounts (T1078) để so network view và host view.",
    },
    {
      layout: "table",
      title: "Out-of-band và inline: sensor đứng ở đâu?",
      colW: [2.4, 4.8, 5.13],
      head: ["Tiêu chí", "Out-of-band (SPAN / TAP / mirror)", "Inline (in-path)"],
      rows: [
        ["Vị trí sensor", "Nhận bản copy của traffic", "Nằm trên đường đi của traffic"],
        ["Nếu sensor chết", "Mạng vẫn chạy, chỉ mất quan sát", { t: "Mạng đứt (fail-closed)", c: RED, b: true }],
        ["Sensor thấy gì", "Những gì switch/hypervisor copy sang", "Mọi frame đi qua; mỗi host một cổng riêng"],
        ["Rủi ro", "Mirror thiếu một chiều, rớt gói khi quá tải", "Thêm độ trễ, single point of failure"],
        ["Trong đồ án", { t: "Scenario 1 (tc mirror ở host)", b: true }, { t: "Scenario 5 và 6", b: true }],
      ],
      rowH: 0.7,
      fontSize: 16,
      takeaway: "“Inline” = in-path: vẫn là IDS (alert), Security Onion không có IPS/drop chính thức.",
      notes: "Nhấn mạnh phạm vi chữ inline: traffic bắt buộc đi xuyên VM Security Onion qua một L2 bridge, nhưng việc phát hiện vẫn là alert, không drop.",
    },
  ],
};

const comparison = {
  id: "compare",
  section: "Tổng kết",
  kicker: "TỔNG KẾT",
  accent: "5B6B82",
  slides: [
    {
      layout: "table",
      title: "So sánh ba kịch bản",
      colW: [2.3, 3.3, 3.3, 3.43],
      head: ["", "S1 · Scanning", "S5 · Network Visibility", "S6 · Host Visibility"],
      rows: [
        ["Kiểu giám sát", "Out-of-band (mirror)", "Inline (in-path)", "Inline + host"],
        ["Máy trong lab", "Host + Metasploitable 2 (VM)", "attacker, web, db, dns", "Như S5 + sshhost"],
        ["ATT&CK", { t: "T1046", mono: true }, { t: "N/A (baseline)", mono: true }, { t: "T1078", mono: true }],
        ["Nguồn dữ liệu", "Zeek conn", "Zeek conn/dns/http, Suricata, PCAP", "Agent system.auth + Zeek + PCAP"],
        ["Bằng chứng chính", "1.000 zeek.conn, cổng đóng REJ", "Event mọi cặp; cùng cổng thì vắng", "Host có user; mạng không; grep = 0"],
        ["Nếu sensor tắt", "Lab chạy, mất quan sát", { t: "Mạng đứt", c: RED, b: true }, { t: "Mạng đứt", c: RED, b: true }],
      ],
      rowH: 0.68,
      fontSize: 14,
      takeaway: "Ba kịch bản đã xác minh trên lab thật (S1: 3.3.0; S5, S6: 3.4.0).",
      notes: "Bảng tóm tắt để chốt lại. Lưu ý S1 chạy trên Security Onion 3.3.0, S5 và S6 trên 3.4.0.",
    },
    {
      layout: "closing",
      title: "Điều rút ra",
      pairs: [
        ["FaRoute", A, INK, "Vị trí sensor", "Quyết định tầm nhìn: traffic không đi qua hoặc không được mirror thì sensor không thấy."],
        ["FaLock", T, WH, "Mã hoá", "Giấu nội dung, không giấu metadata: vẫn đủ phát hiện quét cổng, brute force."],
        ["FaDesktop", V, WH, "Lớp host", "Cần thêm lớp host: agent trả lời ai, bằng gì, thành công không."],
      ],
      points: [
        ["FaCrosshairs", "S1: quét cổng để lại dấu vết rõ ràng trong zeek.conn: mỗi cổng một kết nối, cổng đóng là REJ"],
        ["FaProjectDiagram", "S5: inline cho phép thấy mọi cặp container; “thấy được” phụ thuộc việc traffic có đi qua sensor"],
        ["FaLink", "S6: hai lớp nối nhau bằng source.ip và source.port; thiếu một lớp là thiếu một nửa câu chuyện"],
      ],
      notes: "Ba ý chốt: vị trí sensor, giới hạn của mã hoá, và giá trị của lớp host.",
    },
  ],
};

module.exports = { opening, comparison };
