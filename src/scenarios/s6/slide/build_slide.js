// Dựng s6-slide.pptx cho Scenario 6 (11 slide, 16:9 rộng 13.33" x 7.5").
//   NODE_PATH=<thư mục có node_modules> node build_slide.js
// Cần: pptxgenjs, react, react-dom, react-icons, sharp. Ảnh SOC lấy từ assets/ (python3 crop_evidence.py).
// Tùy chọn: PPTX_SKILL_DIR=<thư mục skill pptx> để ghi màu theme vào file (applyTheme).
const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = Object.assign({}, require("react-icons/fa"), require("react-icons/fa6")); // FA5 + FA6

const HERE = __dirname;
const OUT = path.join(HERE, "..", "s6-slide.pptx");
const SIZES = JSON.parse(fs.readFileSync(path.join(HERE, "assets", "sizes.json")));

// ---- Theme: Network = hổ phách, Host = lục lam (motif hai góc nhìn) ----
const THEME = {
  name: "SO-S6",
  headFontFace: "Cambria",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "0F1B2D", lt1: "FFFFFF", dk2: "24364F", lt2: "EEF2F6",
    accent1: "F2A33A", // network view
    accent2: "0E8F83", // host view
    accent3: "5B6B82", accent4: "D8452B", accent5: "7A5CFA", accent6: "3A86FF",
    hlink: "0E8F83", folHlink: "5B6B82",
  },
};
const HEX = { ink: "0F1B2D", white: "FFFFFF", amber: "F2A33A", teal: "0E8F83", slate: "5B6B82", red: "D8452B", mist: "EEF2F6", panel: "24364F", line: "C9D3DF" };

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "Scenario 6 — Host Visibility";
pres.author = "NT204 nhóm 10";
const C = pres.SchemeColor;
const W = 13.33, M = 0.5, CW = W - 2 * M;

pres.defineSlideMaster({
  title: "TITLE", background: { color: HEX.ink },
  objects: [],
});
pres.defineSlideMaster({
  title: "CONTENT", background: { color: HEX.white },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.4, w: CW, h: 0.85, fontFace: THEME.headFontFace, fontSize: 34, bold: true, color: C.text1, align: "left", valign: "middle", margin: 0 }, text: "" } },
  ],
  slideNumber: { x: 12.4, y: 7.05, w: 0.5, h: 0.3, fontFace: "Calibri", fontSize: 11, color: HEX.slate },
});
pres.defineSlideMaster({
  title: "END", background: { color: HEX.ink },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.4, w: CW, h: 0.85, fontFace: THEME.headFontFace, fontSize: 34, bold: true, color: C.background1, align: "left", valign: "middle", margin: 0 }, text: "" } },
  ],
});

// ---- icon -> PNG data URI ----
async function icon(name, color, px = 256) {
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(fa[name], { color: "#" + color, size: String(px) }));
  const buf = await sharp(Buffer.from(svg)).resize(px, px, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}
async function iconCircle(slide, name, x, y, d, fill, iconColor, label) {
  slide.addShape(pres.ShapeType.ellipse, { x, y, w: d, h: d, fill: { color: fill }, line: { color: fill, width: 0 }, objectName: `${label || name} vòng` });
  const s = d * 0.5;
  slide.addImage({ data: await icon(name, iconColor), x: x + (d - s) / 2, y: y + (d - s) / 2, w: s, h: s, altText: label || name });
}
const txt = (slide, t, o) => slide.addText(t, Object.assign({ isTextBox: true, margin: 0, fontFace: "Calibri", color: HEX.ink, valign: "top" }, o));
const rr = (slide, o) => slide.addShape(pres.ShapeType.roundRect, Object.assign({ rectRadius: 0.12 }, o));

// ---- lời thoại -> ghi chú người nói ----
function notesFor(n) {
  try {
    const md = fs.readFileSync(path.join(HERE, "..", "transcripts.md"), "utf8");
    const part = md.split(/^## Slide /m).find((p) => p.startsWith(n + " "));
    const m = part && part.match(/\*\*Nói:\*\*\s*"?([\s\S]*?)"?\s*\n\n/);
    return m ? m[1].trim() : "";
  } catch (e) { return ""; }
}
function content(title, n, section) {
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: section });
  s.addText(title, { placeholder: "title" });
  const nt = notesFor(n); if (nt) s.addNotes(nt);
  return s;
}
function img(slide, name, x, y, w, alt) {
  const [pw, ph] = SIZES[name];
  slide.addImage({ path: path.join(HERE, "assets", name + ".png"), x, y, w, h: (w * ph) / pw, altText: alt });
  return (w * ph) / pw;
}

(async () => {
  // ===== 1. Tiêu đề =====
  pres.addSection({ title: "Mở đầu" });
  let s = pres.addSlide({ masterName: "TITLE", sectionTitle: "Mở đầu" });
  s.addNotes(notesFor(1));
  await iconCircle(s, "FaNetworkWired", 0.9, 1.55, 1.1, HEX.amber, HEX.ink, "Network view");
  await iconCircle(s, "FaDesktop", 2.2, 1.55, 1.1, HEX.teal, HEX.white, "Host view");
  txt(s, "Scenario 6", { x: 0.9, y: 3.0, w: 11, h: 0.6, fontSize: 24, color: HEX.amber, bold: true });
  txt(s, "Host Visibility", { x: 0.9, y: 3.55, w: 11.5, h: 1.2, fontSize: 60, bold: true, color: HEX.white, fontFace: "Cambria" });
  txt(s, "Cùng một phiên SSH: sensor mạng thấy gì, agent trên máy thấy gì", { x: 0.9, y: 4.85, w: 11.5, h: 0.6, fontSize: 24, color: "CADCFC" });
  txt(s, "NT204 · nhóm 10  |  Security Onion 3.4.0 · Elastic Agent 9.4.8", { x: 0.9, y: 6.5, w: 11.5, h: 0.4, fontSize: 16, color: "9FB0C8" });

  // ===== 2. Câu hỏi và kịch bản =====
  pres.addSection({ title: "Kịch bản" });
  s = content("Một phiên SSH hợp lệ, hai góc nhìn", 2, "Kịch bản");
  await iconCircle(s, "FaUserSecret", 1.0, 1.75, 1.3, HEX.slate, HEX.white, "attacker");
  txt(s, "attacker", { x: 0.6, y: 3.15, w: 2.1, h: 0.35, fontSize: 16, bold: true, align: "center" });
  txt(s, "10.10.0.10", { x: 0.6, y: 3.47, w: 2.1, h: 0.3, fontSize: 14, color: HEX.slate, align: "center", fontFace: "Courier New" });
  s.addShape(pres.ShapeType.line, { x: 2.9, y: 2.4, w: 7.5, h: 0, line: { color: HEX.ink, width: 3, endArrowType: "triangle" }, objectName: "mũi tên SSH" });
  txt(s, "SSH hợp lệ · khóa công khai · đăng nhập thành công", { x: 3.0, y: 1.85, w: 7.3, h: 0.4, fontSize: 18, bold: true, align: "center" });
  await iconCircle(s, "FaServer", 11.0, 1.75, 1.3, HEX.ink, HEX.white, "sshhost");
  txt(s, "sshhost", { x: 10.6, y: 3.15, w: 2.1, h: 0.35, fontSize: 16, bold: true, align: "center" });
  txt(s, "10.10.0.30", { x: 10.6, y: 3.47, w: 2.1, h: 0.3, fontSize: 14, color: HEX.slate, align: "center", fontFace: "Courier New" });
  const qs = [
    ["FaEye", HEX.amber, HEX.ink, "Network view", "Zeek · PCAP", "Mạng thấy gì?"],
    ["FaDesktop", HEX.teal, HEX.white, "Host view", "Elastic Agent trên máy", "Máy thấy gì?"],
    ["FaPlugCircleXmark", HEX.red, HEX.white, "Đối chứng", "Dừng agent", "Mất đi điều gì?"],
  ];
  const qw = (CW - 0.6) / 3;
  for (let i = 0; i < 3; i++) {
    const [ic, fill, ink, head, sub, q] = qs[i];
    const x = M + i * (qw + 0.3);
    rr(s, { x, y: 4.3, w: qw, h: 2.4, fill: { color: HEX.mist }, line: { color: HEX.mist, width: 0 }, objectName: `thẻ ${head}` });
    await iconCircle(s, ic, x + 0.3, 4.6, 0.9, fill, ink, head);
    txt(s, head, { x: x + 1.4, y: 4.65, w: qw - 1.6, h: 0.4, fontSize: 20, bold: true });
    txt(s, sub, { x: x + 1.4, y: 5.1, w: qw - 1.6, h: 0.35, fontSize: 14, color: HEX.slate });
    txt(s, q, { x: x + 0.3, y: 5.85, w: qw - 0.6, h: 0.6, fontSize: 24, bold: true, fontFace: "Cambria" });
  }

  // ===== 3. Kiến trúc =====
  s = content("Hai đường đi: dữ liệu qua sensor, quản lý qua Fleet", 3, "Kịch bản");
  // attacker
  await iconCircle(s, "FaUserSecret", 0.7, 2.55, 1.1, HEX.slate, HEX.white, "attacker");
  txt(s, "attacker\n10.10.0.10", { x: 0.4, y: 3.75, w: 1.7, h: 0.7, fontSize: 14, align: "center", bold: true });
  // SO VM box
  rr(s, { x: 3.4, y: 1.7, w: 5.4, h: 3.6, fill: { color: HEX.mist }, line: { color: HEX.slate, width: 1.5 }, objectName: "VM Security Onion" });
  txt(s, "Security Onion VM", { x: 3.6, y: 1.8, w: 5.0, h: 0.4, fontSize: 18, bold: true });
  rr(s, { x: 3.7, y: 2.4, w: 4.8, h: 1.2, fill: { color: HEX.amber }, line: { color: HEX.amber, width: 0 }, objectName: "Network view" });
  await iconCircle(s, "FaEye", 3.85, 2.65, 0.7, HEX.ink, HEX.amber, "Network view");
  txt(s, "br-inline → mirror → bond0", { x: 4.75, y: 2.55, w: 3.7, h: 0.4, fontSize: 16, bold: true, fontFace: "Courier New" });
  txt(s, "Zeek · Suricata · PCAP", { x: 4.75, y: 3.0, w: 3.7, h: 0.4, fontSize: 16 });
  rr(s, { x: 3.7, y: 3.8, w: 4.8, h: 1.2, fill: { color: HEX.teal }, line: { color: HEX.teal, width: 0 }, objectName: "Host view" });
  await iconCircle(s, "FaDatabase", 3.85, 4.05, 0.7, HEX.white, HEX.teal, "Fleet");
  txt(s, "Fleet · Logstash", { x: 4.75, y: 3.95, w: 3.7, h: 0.4, fontSize: 16, bold: true, color: HEX.white, fontFace: "Courier New" });
  txt(s, "Elasticsearch · SOC (:8220 · :5055)", { x: 4.75, y: 4.4, w: 3.7, h: 0.4, fontSize: 16, color: HEX.white });
  // sshhost
  rr(s, { x: 10.2, y: 1.9, w: 2.7, h: 3.2, fill: { color: HEX.ink }, line: { color: HEX.ink, width: 0 }, objectName: "sshhost" });
  await iconCircle(s, "FaServer", 10.4, 2.05, 0.8, HEX.white, HEX.ink, "sshhost");
  txt(s, "sshhost", { x: 11.3, y: 2.15, w: 1.5, h: 0.4, fontSize: 18, bold: true, color: HEX.white });
  txt(s, "sshd · auth.log", { x: 10.4, y: 3.05, w: 2.4, h: 0.35, fontSize: 14, color: "CADCFC" });
  rr(s, { x: 10.4, y: 3.5, w: 2.3, h: 0.5, fill: { color: HEX.teal }, line: { color: HEX.teal, width: 0 }, objectName: "Elastic Agent" });
  txt(s, "Elastic Agent", { x: 10.4, y: 3.5, w: 2.3, h: 0.5, fontSize: 16, bold: true, color: HEX.white, align: "center", valign: "middle" });
  txt(s, "eth1  10.10.0.30\neth2  192.168.122.30", { x: 10.4, y: 4.2, w: 2.4, h: 0.7, fontSize: 13, color: "CADCFC", fontFace: "Courier New" });
  // data path (amber)
  s.addShape(pres.ShapeType.line, { x: 2.0, y: 3.1, w: 1.4, h: 0, line: { color: HEX.amber, width: 4 }, objectName: "đường dữ liệu 1" });
  s.addShape(pres.ShapeType.line, { x: 8.8, y: 3.1, w: 1.4, h: 0, line: { color: HEX.amber, width: 4, endArrowType: "triangle" }, objectName: "đường dữ liệu 2" });
  txt(s, "dữ liệu\nqua sensor", { x: 1.95, y: 3.25, w: 1.4, h: 0.6, fontSize: 13, bold: true, color: "B26F00", align: "center" });
  // management path (teal, dashed, elbow below)
  s.addShape(pres.ShapeType.line, { x: 11.55, y: 5.1, w: 0, h: 1.2, line: { color: HEX.teal, width: 4, dashType: "dash" }, objectName: "quản lý 1" });
  s.addShape(pres.ShapeType.line, { x: 6.1, y: 6.3, w: 5.45, h: 0, line: { color: HEX.teal, width: 4, dashType: "dash" }, objectName: "quản lý 2" });
  s.addShape(pres.ShapeType.line, { x: 6.1, y: 5.0, w: 0, h: 1.3, line: { color: HEX.teal, width: 4, dashType: "dash", beginArrowType: "triangle" }, objectName: "quản lý 3" });
  txt(s, "quản lý · agent → Fleet (không qua sensor)", { x: 6.4, y: 5.85, w: 5.0, h: 0.35, fontSize: 14, bold: true, color: HEX.teal, align: "center" });

  // ===== 4. Dựng lab =====
  pres.addSection({ title: "Dựng lab" });
  s = content("Dựng sshhost và đưa agent vào Fleet", 4, "Dựng lab");
  const steps = [
    ["FaCubes", HEX.ink, HEX.white, "lab-host.sh up", "container + 2 NIC"],
    ["FaProjectDiagram", HEX.amber, HEX.ink, "lab-so.sh up", "br-inline + mirror"],
    ["FaDownload", HEX.teal, HEX.white, "lab-agent.sh enroll", "agent 9.4.8 → Fleet"],
  ];
  const sw = (CW - 0.6) / 3;
  for (let i = 0; i < 3; i++) {
    const [ic, fill, ink, name, sub] = steps[i];
    const x = M + i * (sw + 0.3);
    rr(s, { x, y: 1.6, w: sw, h: 1.5, fill: { color: HEX.mist }, line: { color: HEX.mist, width: 0 }, objectName: `bước ${i + 1}` });
    await iconCircle(s, ic, x + 0.25, 1.95, 0.8, fill, ink, name);
    txt(s, name, { x: x + 1.25, y: 1.95, w: sw - 1.4, h: 0.4, fontSize: 15, bold: true, fontFace: "Courier New" });
    txt(s, sub, { x: x + 1.25, y: 2.45, w: sw - 1.4, h: 0.4, fontSize: 16, color: HEX.slate });
  }
  const term = (x, y, w, h, title, lines) => {
    rr(s, { x, y, w, h, fill: { color: HEX.ink }, line: { color: HEX.ink, width: 0 }, rectRadius: 0.1, objectName: title });
    txt(s, title, { x: x + 0.3, y: y + 0.2, w: w - 0.6, h: 0.35, fontSize: 14, color: HEX.amber, fontFace: "Courier New", bold: true });
    txt(s, lines.join("\n"), { x: x + 0.3, y: y + 0.65, w: w - 0.6, h: h - 0.8, fontSize: 15, color: HEX.white, fontFace: "Courier New", lineSpacingMultiple: 1.2 });
  };
  term(M, 3.5, 6.0, 2.8, "$ ./lab-host.sh status", [
    "eth1@if36  UP  10.10.0.30/24",
    "eth2@if38  UP  192.168.122.30/24",
    "br-sshhost  h-sshhost  m-sshhost",
    "vnet9  br-sshhost  52:54:00:5a:00:30",
    "sshd listener · elastic-agent container",
  ]);
  term(6.8, 3.5, 6.03, 2.8, "Fleet API (trong VM)", [
    "sshhost   online   endpoints-initial  9.4.8",
    "securityonion  online  so-grid-nodes_general",
    "",
    "eth2 → https://192.168.122.10:8220",
    "/api/status → HTTP 200",
  ]);

  // ===== 5. Phiên SSH =====
  s = content("Phiên SSH thành công, agent đang chạy", 5, "Dựng lab");
  rr(s, { x: M, y: 1.55, w: 7.9, h: 5.15, fill: { color: HEX.ink }, line: { color: HEX.ink, width: 0 }, rectRadius: 0.1, objectName: "terminal" });
  txt(s, [
    "$ ./simulate-session.sh",
    "START  attacker (10.10.0.10) -> demo@sshhost",
    "SO-LAB-S6 session as demo on sshhost",
    "uid=1000(demo) gid=1000(demo)",
    "Linux 7.0.0-43-generic",
    "ss -tln   LISTEN 0.0.0.0:22",
    "END    (~25 s)",
    "",
    "$ docker exec sshhost grep Accepted /var/log/auth.log",
    "sshd[253]: Accepted publickey for demo",
    "  from 10.10.0.10 port 39710 ssh2: ED25519",
  ].join("\n"), { x: M + 0.35, y: 1.8, w: 7.3, h: 4.7, fontSize: 17, color: HEX.white, fontFace: "Courier New", lineSpacingMultiple: 1.3 });
  const calls = [
    ["FaKey", HEX.teal, HEX.white, "Khóa công khai", "không mật khẩu"],
    ["FaClock", HEX.slate, HEX.white, "Giữ phiên ~25 s", "để agent kịp đọc log"],
    ["FaMicrochip", HEX.amber, HEX.ink, "Kernel = host", "container chung kernel"],
  ];
  for (let i = 0; i < 3; i++) {
    const [ic, fill, ink, a, b] = calls[i];
    const y = 1.55 + i * 1.75;
    rr(s, { x: 8.7, y, w: 4.13, h: 1.55, fill: { color: HEX.mist }, line: { color: HEX.mist, width: 0 }, objectName: a });
    await iconCircle(s, ic, 8.95, y + 0.4, 0.75, fill, ink, a);
    txt(s, a, { x: 9.9, y: y + 0.42, w: 2.8, h: 0.4, fontSize: 18, bold: true });
    txt(s, b, { x: 9.9, y: y + 0.85, w: 2.8, h: 0.4, fontSize: 14, color: HEX.slate });
  }

  // ===== 6. Network view =====
  pres.addSection({ title: "Điều tra" });
  s = content("Network view: có kết nối, nhưng không biết ai", 6, "Điều tra");
  rr(s, { x: M, y: 1.45, w: 2.4, h: 0.42, fill: { color: HEX.amber }, line: { color: HEX.amber, width: 0 }, objectName: "nhãn zeek.conn" });
  txt(s, "zeek.conn · cổng 22", { x: M, y: 1.45, w: 2.4, h: 0.42, fontSize: 14, bold: true, align: "center", valign: "middle" });
  const h1 = img(s, "net-conn", M, 1.95, CW, "Hunt zeek.conn: 10.10.0.10 tới 10.10.0.30 cổng 22, thời lượng khoảng 25 giây");
  rr(s, { x: M, y: 1.95 + h1 + 0.25, w: 2.4, h: 0.42, fill: { color: HEX.amber }, line: { color: HEX.amber, width: 0 }, objectName: "nhãn zeek.ssh" });
  txt(s, "zeek.ssh", { x: M, y: 1.95 + h1 + 0.25, w: 2.4, h: 0.42, fontSize: 14, bold: true, align: "center", valign: "middle" });
  const y2 = 1.95 + h1 + 0.25 + 0.5;
  const h2 = img(s, "net-ssh", M, y2, CW, "Hunt zeek.ssh: banner client và server, số lần xác thực bằng 0");
  txt(s, "ssh.authentication.attempts = 0 · không có user · không biết thành công hay không", { x: M, y: y2 + h2 + 0.15, w: CW, h: 0.4, fontSize: 18, bold: true, color: "B26F00" });

  // ===== 7. PCAP =====
  s = content("PCAP: chỉ đọc được phần mở đầu", 7, "Điều tra");
  rr(s, { x: M, y: 1.45, w: 4.6, h: 0.42, fill: { color: HEX.amber }, line: { color: HEX.amber, width: 0 }, objectName: "nhãn trang đầu" });
  txt(s, "Trang đầu: banner + thuật toán", { x: M, y: 1.45, w: 4.6, h: 0.42, fontSize: 14, bold: true, align: "center", valign: "middle" });
  const p1 = img(s, "pcap-clear", M, 1.95, CW, "PCAP trang đầu: banner SSH và danh sách thuật toán, đọc được");
  const py = 1.95 + p1 + 0.3;
  rr(s, { x: M, y: py, w: 4.6, h: 0.42, fill: { color: HEX.red }, line: { color: HEX.red, width: 0 }, objectName: "nhãn trang cuối" });
  txt(s, "Trang cuối: byte mã hóa", { x: M, y: py, w: 4.6, h: 0.42, fontSize: 14, bold: true, color: HEX.white, align: "center", valign: "middle" });
  const p2 = img(s, "pcap-enc", M, py + 0.5, CW, "PCAP trang cuối: dữ liệu mã hóa không đọc được");
  txt(s, "Tên người dùng và lệnh gõ trong phiên không đọc được từ mạng", { x: M, y: py + 0.5 + p2 + 0.15, w: CW, h: 0.4, fontSize: 18, bold: true });

  // ===== 8. Host view =====
  s = content("Host view: ai, bằng cách nào, có thành công không", 8, "Điều tra");
  rr(s, { x: M, y: 1.45, w: 3.2, h: 0.42, fill: { color: HEX.teal }, line: { color: HEX.teal, width: 0 }, objectName: "nhãn system.auth" });
  txt(s, "system.auth · ssh_login", { x: M, y: 1.45, w: 3.2, h: 0.42, fontSize: 14, bold: true, color: HEX.white, align: "center", valign: "middle" });
  const hh = img(s, "host-login", M, 1.95, CW, "Hunt system.auth: user demo, nguồn 10.10.0.10, ssh_login, success, sshd, sshhost");
  const stats = [["user.name", "demo", "FaUser"], ["source.ip", "10.10.0.10", "FaLocationDot"], ["event.action", "ssh_login", "FaRightToBracket"], ["event.outcome", "success", "FaCircleCheck"]];
  const cw4 = (CW - 0.9) / 4, sy = 1.95 + hh + 0.4;
  for (let i = 0; i < 4; i++) {
    const [k, v, ic] = stats[i];
    const x = M + i * (cw4 + 0.3);
    rr(s, { x, y: sy, w: cw4, h: 2.1, fill: { color: HEX.mist }, line: { color: HEX.mist, width: 0 }, objectName: `thẻ ${k}` });
    await iconCircle(s, ic, x + 0.25, sy + 0.25, 0.65, HEX.teal, HEX.white, k);
    txt(s, v, { x: x + 0.25, y: sy + 1.0, w: cw4 - 0.4, h: 0.55, fontSize: 24, bold: true, fontFace: "Courier New" });
    txt(s, k, { x: x + 0.25, y: sy + 1.55, w: cw4 - 0.4, h: 0.35, fontSize: 14, color: HEX.slate, fontFace: "Courier New" });
  }

  // ===== 9. Bảng so sánh =====
  pres.addSection({ title: "So sánh và đối chứng" });
  s = content("Cùng một phiên, hai câu trả lời khác nhau", 9, "So sánh và đối chứng");
  const hdr = (t, fill, color) => ({ text: t, options: { bold: true, fill: { color: fill }, color, fontSize: 18, fontFace: "Calibri", align: "left", valign: "middle" } });
  const cell = (t, o) => ({ text: t, options: Object.assign({ fontSize: 16, fontFace: "Calibri", color: HEX.ink, valign: "middle" }, o || {}) });
  const rows = [
    [hdr("Cùng phiên SSH", HEX.ink, HEX.white), hdr("Network view", HEX.amber, HEX.ink), hdr("Host view", HEX.teal, HEX.white)],
    [cell("Kết nối, thời lượng", { bold: true }), cell("IP, cổng, ~25,5 s"), cell("source.ip, sshd")],
    [cell("Ai đăng nhập", { bold: true }), cell("Không biết (attempts = 0)", { color: HEX.red, bold: true }), cell("user.name = demo", { bold: true })],
    [cell("Thành công?", { bold: true }), cell("Không biết", { color: HEX.red, bold: true }), cell("ssh_login · success", { bold: true })],
    [cell("Cách xác thực", { bold: true }), cell("Không"), cell("Accepted publickey, ED25519")],
    [cell("Nội dung / lệnh", { bold: true }), cell("Mã hóa, không đọc được"), cell("Không có lệnh (chỉ auth.log)")],
    [cell("Khi agent dừng", { bold: true }), cell("Vẫn thấy", { bold: true }), cell("Mất system.auth", { color: HEX.red, bold: true })],
  ];
  s.addTable(rows, { x: M, y: 1.6, w: CW, colW: [3.4, 4.5, 4.43], rowH: 0.7, border: { type: "solid", pt: 1, color: HEX.line }, fill: { color: HEX.white }, margin: [0.05, 0.15, 0.05, 0.15] });
  txt(s, "Hai view nối nhau bằng source.ip và source.port: cổng 39710 có một dòng zeek.conn và một dòng ssh_login", { x: M, y: 6.65, w: CW, h: 0.4, fontSize: 16, color: HEX.slate });

  // ===== 10. Đối chứng =====
  s = content("Đối chứng: dừng agent, phiên mới chỉ còn network", 10, "So sánh và đối chứng");
  const ch = img(s, "control", M, 1.5, CW, "Hunt hai view: cổng nguồn 50610 chỉ có zeek.conn, không có ssh_login");
  const [cw0, ch0] = SIZES["control"];
  const sc = CW / cw0;
  // hộp nhấn dòng đầu (phiên 50610): dòng nằm ở y=294 trong ảnh gốc, vùng cắt bắt đầu y=250
  s.addShape(pres.ShapeType.roundRect, { x: M + 0.05, y: 1.5 + (276 - 250) * sc, w: CW - 0.1, h: 34 * sc, fill: { type: "none" }, line: { color: HEX.red, width: 3 }, rectRadius: 0.08, objectName: "nhấn phiên 50610" });
  const iy = 1.5 + ch + 0.45;
  const items = [
    ["FaPowerOff", HEX.red, HEX.white, "lab-agent.sh stop", "SSH vẫn thành công, auth.log trên máy vẫn ghi"],
    ["FaEye", HEX.amber, HEX.ink, "Network còn", "phiên 50610 có zeek.conn"],
    ["FaEyeSlash", HEX.slate, HEX.white, "Host mất", "không có dòng ssh_login"],
  ];
  const iw = (CW - 0.6) / 3;
  for (let i = 0; i < 3; i++) {
    const [ic, fill, ink, a, b] = items[i];
    const x = M + i * (iw + 0.3);
    rr(s, { x, y: iy, w: iw, h: 1.7, fill: { color: HEX.mist }, line: { color: HEX.mist, width: 0 }, objectName: a });
    await iconCircle(s, ic, x + 0.25, iy + 0.3, 0.8, fill, ink, a);
    txt(s, a, { x: x + 1.25, y: iy + 0.3, w: iw - 1.4, h: 0.4, fontSize: i === 0 ? 15 : 18, bold: true, fontFace: i === 0 ? "Courier New" : "Calibri" });
    txt(s, b, { x: x + 1.25, y: iy + 0.78, w: iw - 1.4, h: 0.8, fontSize: 14, color: HEX.slate });
  }

  txt(s, "Mất agent là mất lớp host; lớp network vẫn còn nhưng không biết người dùng", { x: M, y: 6.55, w: CW, h: 0.45, fontSize: 20, bold: true });

  // ===== 11. Giới hạn và kết luận =====
  pres.addSection({ title: "Kết luận" });
  s = pres.addSlide({ masterName: "END", sectionTitle: "Kết luận" });
  s.addText("Cần cả hai lớp, và biết giới hạn của từng lớp", { placeholder: "title" });
  s.addNotes(notesFor(11));
  const lim = [
    ["FaEye", HEX.amber, HEX.ink, "Network", "trả lời: có kết nối"],
    ["FaDesktop", HEX.teal, HEX.white, "Host", "trả lời: ai, bằng cách nào, thành công"],
  ];
  for (let i = 0; i < 2; i++) {
    const [ic, fill, ink, a, b] = lim[i];
    const x = M + i * (CW / 2 + 0.15);
    rr(s, { x, y: 1.6, w: CW / 2 - 0.15, h: 1.5, fill: { color: HEX.panel }, line: { color: HEX.panel, width: 0 }, objectName: a });
    await iconCircle(s, ic, x + 0.3, 2.0, 0.8, fill, ink, a);
    txt(s, a, { x: x + 1.4, y: 1.95, w: 4.2, h: 0.45, fontSize: 24, bold: true, color: HEX.white, fontFace: "Cambria" });
    txt(s, b, { x: x + 1.4, y: 2.5, w: 4.2, h: 0.4, fontSize: 16, color: "CADCFC" });
  }
  txt(s, "Giới hạn của lab", { x: M, y: 3.55, w: CW, h: 0.45, fontSize: 22, bold: true, color: HEX.amber, fontFace: "Cambria" });
  const gl = [
    ["FaMicrochip", "Container chung kernel với host: chỉ dùng System integration, không có Elastic Defend"],
    ["FaFileLines", "Agent đọc auth.log: thấy đăng nhập, không thấy lệnh người dùng gõ"],
    ["FaQuestion", "Chưa xác minh dữ liệu tiến trình (policy mặc định tắt system/metrics)"],
  ];
  for (let i = 0; i < 3; i++) {
    const y = 4.15 + i * 0.95;
    await iconCircle(s, gl[i][0], M, y, 0.65, HEX.panel, HEX.amber, gl[i][1]);
    txt(s, gl[i][1], { x: M + 0.9, y: y + 0.08, w: CW - 1.0, h: 0.55, fontSize: 18, color: HEX.white, valign: "middle" });
  }

  await pres.writeFile({ fileName: OUT });
  if (process.env.PPTX_SKILL_DIR) {
    const { applyTheme } = require(path.join(process.env.PPTX_SKILL_DIR, "scripts", "apply_theme.js"));
    await applyTheme(OUT, THEME);
  } else {
    console.warn("PPTX_SKILL_DIR chưa đặt: bỏ qua applyTheme (màu theme mặc định của Office).");
  }
  console.log("=> " + OUT);
})().catch((e) => { console.error(e); process.exit(1); });
