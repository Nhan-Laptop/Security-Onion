// Dựng s6-slide-simple.pptx — Scenario 6 bản gọn (10 slide, 16:9).
//   NODE_PATH=<thư mục có node_modules> node build_slide_simple.js
// Cần: pptxgenjs, react, react-dom, react-icons, sharp.
// Lời thoại lấy từ ../transcripts-simple.md (khối "**Nói:**") và nạp vào ghi chú.
const fs = require("fs");
const path = require("path");
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = Object.assign({}, require("react-icons/fa"), require("react-icons/fa6"));

const HERE = __dirname;
const OUT = path.join(HERE, "..", "s6-slide-simple.pptx");

const HEX = { ink: "0F1B2D", white: "FFFFFF", amber: "F2A33A", teal: "0E8F83", slate: "5B6B82", red: "D8452B", mist: "EEF2F6", panel: "24364F", line: "C9D3DF", soft: "CADCFC" };
const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.theme = { headFontFace: "Cambria", bodyFontFace: "Calibri" };
pres.title = "Scenario 6 — Một chuỗi bí mật, hai lớp quan sát";
pres.author = "NT204 nhóm 10";
const C = pres.SchemeColor;
const W = 13.33, M = 0.5, CW = W - 2 * M;

pres.defineSlideMaster({ title: "TITLE", background: { color: HEX.ink }, objects: [] });
pres.defineSlideMaster({
  title: "CONTENT", background: { color: HEX.white },
  objects: [{ placeholder: { options: { name: "title", type: "title", x: M, y: 0.4, w: CW, h: 0.85, fontFace: "Cambria", fontSize: 34, bold: true, color: C.text1, align: "left", valign: "middle", margin: 0 }, text: "" } }],
  slideNumber: { x: 12.4, y: 7.05, w: 0.5, h: 0.3, fontFace: "Calibri", fontSize: 11, color: HEX.slate },
});
pres.defineSlideMaster({
  title: "END", background: { color: HEX.ink },
  objects: [{ placeholder: { options: { name: "title", type: "title", x: M, y: 0.4, w: CW, h: 0.85, fontFace: "Cambria", fontSize: 34, bold: true, color: C.background1, align: "left", valign: "middle", margin: 0 }, text: "" } }],
});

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
const rr = (slide, o) => slide.addShape(pres.ShapeType.roundRect, Object.assign({ rectRadius: 0.1 }, o));

function notesFor(n) {
  try {
    const md = fs.readFileSync(path.join(HERE, "..", "transcripts-simple.md"), "utf8");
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
function term(s, x, y, w, h, lines, size = 15) {
  rr(s, { x, y, w, h, fill: { color: HEX.ink }, line: { color: HEX.ink, width: 0 }, objectName: "terminal" });
  txt(s, lines.join("\n"), { x: x + 0.3, y: y + 0.3, w: w - 0.6, h: h - 0.5, fontSize: size, color: HEX.white, fontFace: "Courier New", lineSpacingMultiple: 1.25 });
}
function queryBox(s, x, y, w, h, q, size = 14) {
  rr(s, { x, y, w, h, fill: { color: HEX.ink }, line: { color: HEX.ink, width: 0 }, objectName: "truy vấn" });
  txt(s, q, { x: x + 0.25, y: y + 0.2, w: w - 0.5, h: h - 0.3, fontSize: size, color: HEX.white, fontFace: "Courier New", lineSpacingMultiple: 1.2 });
}

(async () => {
  // ===== 1. Tiêu đề =====
  pres.addSection({ title: "Mở đầu" });
  let s = pres.addSlide({ masterName: "TITLE", sectionTitle: "Mở đầu" });
  s.addNotes(notesFor(1));
  await iconCircle(s, "FaLock", 0.9, 1.55, 1.1, HEX.amber, HEX.ink, "mã hoá");
  await iconCircle(s, "FaEyeSlash", 2.2, 1.55, 1.1, HEX.teal, HEX.white, "không đọc được");
  txt(s, "Scenario 6", { x: 0.9, y: 3.0, w: 11, h: 0.6, fontSize: 24, color: HEX.amber, bold: true });
  txt(s, "Một chuỗi bí mật,\nhai lớp quan sát", { x: 0.9, y: 3.5, w: 11.5, h: 1.5, fontSize: 52, bold: true, color: HEX.white, fontFace: "Cambria", lineSpacingMultiple: 0.95 });
  txt(s, "Elastic Agent · Fleet · SOC  |  Zeek · PCAP", { x: 0.9, y: 5.15, w: 11.5, h: 0.5, fontSize: 22, color: HEX.soft });
  txt(s, "NT204 · nhóm 10  |  Security Onion 3.4 · Elastic Agent 9.4.8", { x: 0.9, y: 6.5, w: 11.5, h: 0.4, fontSize: 16, color: "9FB0C8" });

  // ===== 2. Câu hỏi =====
  pres.addSection({ title: "Câu hỏi" });
  s = content("Cùng một sự kiện, hai lớp nhìn", 2, "Câu hỏi");
  await iconCircle(s, "FaUserSecret", 0.9, 1.7, 1.1, HEX.slate, HEX.white, "attacker");
  txt(s, "attacker\n10.10.0.10", { x: 0.6, y: 2.9, w: 1.7, h: 0.7, fontSize: 15, align: "center", bold: true });
  s.addShape(pres.ShapeType.line, { x: 2.3, y: 2.25, w: 8.0, h: 0, line: { color: HEX.ink, width: 3, endArrowType: "triangle" }, objectName: "mũi tên SSH" });
  txt(s, "SSH hợp lệ · khoá công khai", { x: 3.4, y: 1.75, w: 5.8, h: 0.4, fontSize: 18, bold: true, align: "center" });
  await iconCircle(s, "FaServer", 10.7, 1.7, 1.1, HEX.ink, HEX.white, "sshhost");
  txt(s, "sshhost\n10.10.0.30", { x: 10.4, y: 2.9, w: 1.7, h: 0.7, fontSize: 15, align: "center", bold: true });
  rr(s, { x: 4.0, y: 3.35, w: 5.3, h: 0.6, fill: { color: HEX.mist }, line: { color: HEX.line, width: 1 }, objectName: "chuỗi bí mật" });
  txt(s, "SO-LAB-S6-SECRET-42", { x: 4.0, y: 3.35, w: 5.3, h: 0.6, fontSize: 20, bold: true, fontFace: "Courier New", align: "center", valign: "middle" });
  const two = [
    ["FaEye", HEX.amber, HEX.ink, "Network view", "Zeek · Suricata · PCAP", "Có kết nối — của ai?", HEX.red],
    ["FaDesktop", HEX.teal, HEX.white, "Host view", "Elastic Agent · Fleet · SOC", "Ai, bằng gì, thành công?", HEX.ink],
  ];
  const tw = (CW - 0.4) / 2;
  for (let i = 0; i < 2; i++) {
    const [ic, fill, ink, head, sub, big, bigColor] = two[i];
    const x = M + i * (tw + 0.4);
    rr(s, { x, y: 4.25, w: tw, h: 2.35, fill: { color: HEX.mist }, line: { color: HEX.mist, width: 0 }, objectName: head });
    await iconCircle(s, ic, x + 0.3, 4.55, 0.9, fill, ink, head);
    txt(s, head, { x: x + 1.4, y: 4.6, w: tw - 1.6, h: 0.4, fontSize: 20, bold: true });
    txt(s, sub, { x: x + 1.4, y: 5.05, w: tw - 1.6, h: 0.35, fontSize: 14, color: HEX.slate });
    txt(s, big, { x: x + 0.3, y: 5.65, w: tw - 0.6, h: 0.6, fontSize: 24, bold: true, fontFace: "Cambria", color: bigColor });
  }

  // ===== 3. Kiến trúc =====
  pres.addSection({ title: "Kiến trúc" });
  s = content("Hai đường: dữ liệu qua sensor, log qua Fleet", 3, "Kiến trúc");
  await iconCircle(s, "FaUserSecret", 0.7, 2.45, 1.05, HEX.slate, HEX.white, "attacker");
  txt(s, "attacker\n10.10.0.10", { x: 0.4, y: 3.6, w: 1.7, h: 0.7, fontSize: 14, align: "center", bold: true });
  rr(s, { x: 3.2, y: 1.7, w: 5.2, h: 3.3, fill: { color: HEX.mist }, line: { color: HEX.slate, width: 1.5 }, objectName: "VM Security Onion" });
  txt(s, "Security Onion VM", { x: 3.4, y: 1.8, w: 4.8, h: 0.4, fontSize: 18, bold: true });
  rr(s, { x: 3.45, y: 2.4, w: 4.7, h: 1.15, fill: { color: HEX.amber }, line: { color: HEX.amber, width: 0 }, objectName: "Network view" });
  await iconCircle(s, "FaEye", 3.6, 2.6, 0.7, HEX.ink, HEX.amber, "Network view");
  txt(s, "Network view", { x: 4.45, y: 2.5, w: 3.5, h: 0.4, fontSize: 17, bold: true });
  txt(s, "br-inline → mirror → bond0 · Zeek/PCAP", { x: 4.45, y: 2.95, w: 3.6, h: 0.4, fontSize: 13 });
  rr(s, { x: 3.45, y: 3.75, w: 4.7, h: 1.0, fill: { color: HEX.teal }, line: { color: HEX.teal, width: 0 }, objectName: "Host view" });
  await iconCircle(s, "FaDesktop", 3.6, 3.9, 0.7, HEX.white, HEX.teal, "Host view");
  txt(s, "Host view", { x: 4.45, y: 3.82, w: 3.5, h: 0.4, fontSize: 17, bold: true, color: HEX.white });
  txt(s, "agent → Fleet → system.auth", { x: 4.45, y: 4.2, w: 3.6, h: 0.4, fontSize: 13, color: HEX.white });
  rr(s, { x: 9.7, y: 1.7, w: 3.1, h: 3.3, fill: { color: HEX.ink }, line: { color: HEX.ink, width: 0 }, objectName: "sshhost" });
  await iconCircle(s, "FaServer", 9.95, 1.9, 0.8, HEX.white, HEX.ink, "sshhost");
  txt(s, "sshhost", { x: 10.9, y: 2.0, w: 1.7, h: 0.4, fontSize: 18, bold: true, color: HEX.white });
  txt(s, "sshd · auth.log", { x: 9.95, y: 2.95, w: 2.6, h: 0.35, fontSize: 14, color: HEX.soft });
  rr(s, { x: 9.95, y: 3.4, w: 2.6, h: 0.45, fill: { color: HEX.teal }, line: { color: HEX.teal, width: 0 }, objectName: "Elastic Agent" });
  txt(s, "Elastic Agent", { x: 9.95, y: 3.4, w: 2.6, h: 0.45, fontSize: 14, bold: true, color: HEX.white, align: "center", valign: "middle" });
  txt(s, "eth1 10.10.0.30\neth2 192.168.122.30", { x: 9.95, y: 4.0, w: 2.7, h: 0.7, fontSize: 12, color: HEX.soft, fontFace: "Courier New" });
  s.addShape(pres.ShapeType.line, { x: 1.8, y: 2.95, w: 1.4, h: 0, line: { color: HEX.amber, width: 4 }, objectName: "dữ liệu 1" });
  s.addShape(pres.ShapeType.line, { x: 8.4, y: 2.95, w: 1.3, h: 0, line: { color: HEX.amber, width: 4, endArrowType: "triangle" }, objectName: "dữ liệu 2" });
  txt(s, "dữ liệu\nqua sensor", { x: 1.75, y: 3.1, w: 1.4, h: 0.6, fontSize: 12, bold: true, color: "B26F00", align: "center" });
  s.addShape(pres.ShapeType.line, { x: 11.25, y: 5.0, w: 0, h: 0.9, line: { color: HEX.teal, width: 4, dashType: "dash" }, objectName: "quản lý 1" });
  s.addShape(pres.ShapeType.line, { x: 7.3, y: 5.9, w: 3.95, h: 0, line: { color: HEX.teal, width: 4, dashType: "dash", beginArrowType: "triangle" }, objectName: "quản lý 2" });
  rr(s, { x: 5.1, y: 4.98, w: 2.2, h: 0.86, fill: { color: HEX.teal }, line: { color: HEX.teal, width: 0 }, objectName: "Fleet" });
  txt(s, "Fleet · Logstash\n→ SOC", { x: 5.1, y: 4.98, w: 2.2, h: 0.86, fontSize: 13, bold: true, color: HEX.white, align: "center", valign: "middle" });
  txt(s, "Hai đường tách nhau: log của agent đi đường quản lý, không làm bẩn network view.", { x: M, y: 6.35, w: CW, h: 0.4, fontSize: 15, color: HEX.slate });

  // ===== 4. Chuẩn bị =====
  pres.addSection({ title: "Chuẩn bị" });
  s = content("Chuẩn bị: sshhost + agent vào Fleet", 4, "Chuẩn bị");
  term(s, M, 1.55, 8.2, 3.1, [
    "$ DOMAIN=securityonion ./lab-host.sh up",
    "$ ssh -t nhan@192.168.122.10 'sudo lab-so.sh up'",
    "$ ./lab-agent.sh fetch && ./lab-agent.sh enroll",
    "",
    "enroll → FLEET_URL=https://192.168.122.10:8220",
    "/api/status -> HTTP 200",
  ], 14);
  const c4 = [["FaCloud", HEX.teal, HEX.white, "Fleet", "sshhost online · endpoints-initial"], ["FaKey", HEX.amber, HEX.ink, "Agent 9.4.8", "lấy từ /nsm/elastic-fleet, không cần Internet"]];
  for (let i = 0; i < 2; i++) {
    const [ic, fill, ink, head, sub] = c4[i];
    const y = 1.55 + i * 2.05;
    rr(s, { x: 8.9, y, w: 3.93, h: 1.8, fill: { color: HEX.mist }, line: { color: HEX.mist, width: 0 }, objectName: head });
    await iconCircle(s, ic, 9.1, y + 0.3, 0.75, fill, ink, head);
    txt(s, head, { x: 10.0, y: y + 0.32, w: 2.7, h: 0.4, fontSize: 19, bold: true });
    txt(s, sub, { x: 9.1, y: y + 1.05, w: 3.5, h: 0.6, fontSize: 13, color: HEX.slate });
  }
  txt(s, "Đây là hạ tầng, không phải phần trình diễn — chạy một lần trước khi quay.", { x: M, y: 4.95, w: CW, h: 0.4, fontSize: 16, color: HEX.slate });

  // ===== 5. Gửi bí mật =====
  pres.addSection({ title: "Trình diễn" });
  s = content("Gửi bí mật qua một phiên SSH hợp lệ", 5, "Trình diễn");
  term(s, M, 1.55, CW, 2.8, [
    "$ ./simulate-session.sh",
    "START  attacker (10.10.0.10) -> demo@sshhost (10.10.0.30)",
    "    echo SO-LAB-S6-SECRET-42 > /tmp/proof",
    "    uid=1000(demo) gid=1000(demo)",
    "END    (~25 s, cổng nguồn 4xxxx)",
  ], 15);
  txt(s, "Giữ phiên ~25 giây để agent kịp đọc auth.log; cổng nguồn là cầu nối giữa hai lớp.", { x: M, y: 4.65, w: CW, h: 0.4, fontSize: 16, color: HEX.slate });
  txt(s, "Bí mật đã nằm trong file /tmp/proof trên máy đích.", { x: M, y: 5.15, w: CW, h: 0.5, fontSize: 20, bold: true, color: HEX.teal });

  // ===== 6. Host view =====
  s = content("Host view: ai, bằng cách nào, thành công không", 6, "Trình diễn");
  queryBox(s, M, 1.5, CW, 0.85, 'event.dataset:"system.auth" AND host.name:"sshhost" AND event.action:"ssh_login"', 14);
  const stats = [["FaKey", "demo", "user.name"], ["FaLocationDot", "10.10.0.10", "source.ip"], ["FaRightToBracket", "ssh_login", "event.action"], ["FaCircleCheck", "success", "event.outcome"]];
  const cw4 = (CW - 0.9) / 4;
  for (let i = 0; i < 4; i++) {
    const [ic, v, k] = stats[i];
    const x = M + i * (cw4 + 0.3);
    rr(s, { x, y: 3.0, w: cw4, h: 2.1, fill: { color: HEX.mist }, line: { color: HEX.mist, width: 0 }, objectName: k });
    await iconCircle(s, ic, x + 0.25, 3.25, 0.65, HEX.teal, HEX.white, k);
    txt(s, v, { x: x + 0.25, y: 4.0, w: cw4 - 0.4, h: 0.55, fontSize: i === 3 ? 22 : 22, bold: true, fontFace: "Courier New" });
    txt(s, k, { x: x + 0.25, y: 4.55, w: cw4 - 0.4, h: 0.35, fontSize: 13, color: HEX.slate, fontFace: "Courier New" });
  }
  txt(s, "Message: Accepted publickey for demo … ED25519 SHA256:…", { x: M, y: 5.3, w: CW, h: 0.45, fontSize: 16, fontFace: "Courier New", color: HEX.panel });
  txt(s, "Dữ liệu này do Elastic Agent trên sshhost gửi về qua Fleet — lớp mạng không có nó.", { x: M, y: 5.85, w: CW, h: 0.5, fontSize: 19, bold: true, color: HEX.teal });

  // ===== 7. Network view =====
  s = content("Network view: có kết nối, không biết là ai", 7, "Trình diễn");
  queryBox(s, M, 1.5, CW, 1.0, 'event.dataset:"zeek.ssh" AND destination.ip:10.10.0.30', 14);
  const facts = [
    ["FaClock", "Thời lượng ~25,5 s · cổng 22 · SYN/FIN bình thường"],
    ["FaFileLines", "Banner: SSH-2.0-OpenSSH_9.7  <->  OpenSSH_8.9p1 Ubuntu"],
    ["FaUserSlash", "ssh.authentication.attempts = 0 · không có user · không biết thành công"],
  ];
  for (let i = 0; i < 3; i++) {
    const y = 2.95 + i * 1.1;
    await iconCircle(s, facts[i][0], M, y, 0.65, HEX.amber, HEX.ink, facts[i][1]);
    txt(s, facts[i][1], { x: M + 0.9, y: y + 0.05, w: CW - 1.0, h: 0.55, fontSize: 19, valign: "middle" });
  }
  txt(s, "Zeek biết có một phiên; nó không biết phiên của ai.", { x: M, y: 6.35, w: CW, h: 0.5, fontSize: 22, bold: true, color: "B26F00" });

  // ===== 8. PCAP =====
  pres.addSection({ title: "PCAP" });
  s = content("PCAP: bí mật không đọc được trên dây", 8, "PCAP");
  rr(s, { x: M, y: 1.5, w: 3.5, h: 2.5, fill: { color: HEX.amber }, line: { color: HEX.amber, width: 0 }, objectName: "số 0" });
  txt(s, "0", { x: M, y: 1.55, w: 3.5, h: 1.8, fontSize: 96, bold: true, color: HEX.ink, align: "center", fontFace: "Cambria" });
  txt(s, "kết quả grep bí mật trong PCAP", { x: M + 0.2, y: 3.35, w: 3.1, h: 0.5, fontSize: 13, color: HEX.ink, align: "center" });
  term(s, 4.3, 1.5, 8.53, 2.5, [
    "$ sudo tcpdump -nn -A -r /tmp/ssh.pcap \\",
    "    | grep -c 'SO-LAB-S6-SECRET'",
    "0",
    "",
    "# 0 dòng khớp: không chỗ nào chứa chuỗi bí mật",
  ], 15);
  txt(s, "Nhưng dây có thấy gì?", { x: M, y: 4.3, w: CW, h: 0.45, fontSize: 20, bold: true });
  const see = [
    "SSH-2.0-OpenSSH_9.7   <->   SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.18",
    "kex: diffie-hellman-group14-sha256, ecdh-sha2-nistp256, …",
    "enc: aes128-ctr, aes192-ctr, aes256-ctr   mac: hmac-sha2-256, …",
  ];
  for (let i = 0; i < 3; i++) txt(s, see[i], { x: M + 0.2, y: 4.85 + i * 0.42, w: CW - 0.4, h: 0.38, fontSize: 15, fontFace: "Courier New", color: HEX.panel });
  txt(s, "Từ dòng tiếp theo trở đi là byte đã mã hoá — bí mật nằm trong đó.", { x: M, y: 6.05, w: CW, h: 0.4, fontSize: 16, italic: true, color: HEX.slate });
  txt(s, "Bí mật có đi qua dây — nhưng dây không đọc được.", { x: M, y: 6.45, w: CW, h: 0.5, fontSize: 22, bold: true });

  // ===== 9. Đối chứng HTTP =====
  pres.addSection({ title: "Đối chứng" });
  s = content("Đối chứng: cùng chuỗi, HTTP thì đọc được", 9, "Đối chứng");
  rr(s, { x: M, y: 1.5, w: 3.5, h: 2.5, fill: { color: HEX.red }, line: { color: HEX.red, width: 0 }, objectName: "số 1" });
  txt(s, "1", { x: M, y: 1.55, w: 3.5, h: 1.8, fontSize: 96, bold: true, color: HEX.white, align: "center", fontFace: "Cambria" });
  txt(s, "kết quả grep bí mật trong PCAP", { x: M + 0.2, y: 3.35, w: 3.1, h: 0.5, fontSize: 13, color: HEX.white, align: "center" });
  term(s, 4.3, 1.5, 8.53, 3.9, [
    "$ docker exec attacker curl -s \\",
    "    'http://10.10.0.20/?secret=SO-LAB-S6-SECRET-42'",
    "",
    "$ sudo tcpdump -nn -A -r /tmp/http.pcap \\",
    "    | grep -o 'GET /[^ ]*'",
    "GET /?secret=SO-LAB-S6-SECRET-42",
    "",
    "$ sudo tcpdump -nn -A -r /tmp/http.pcap \\",
    "    | grep -c 'SO-LAB-S6-SECRET'",
    "1",
  ], 14);
  txt(s, "Cùng chuỗi, cùng đường đi. Khác đúng một thứ: SSH có mã hoá.", { x: M, y: 5.7, w: CW, h: 0.5, fontSize: 22, bold: true, color: HEX.red });
  txt(s, "Và đây cũng là bằng chứng tcpdump không hề kém — chỉ là không có gì để đọc.", { x: M, y: 6.25, w: CW, h: 0.4, fontSize: 16, color: HEX.slate });

  // ===== 10. Kết luận =====
  pres.addSection({ title: "Kết luận" });
  s = pres.addSlide({ masterName: "END", sectionTitle: "Kết luận" });
  s.addText("Cần cả hai lớp, và biết lớp nào trả lời câu gì", { placeholder: "title" });
  s.addNotes(notesFor(10));
  const lim = [
    ["FaEye", HEX.amber, HEX.ink, "Network", "có kết nối · cổng · thời lượng · banner"],
    ["FaDesktop", HEX.teal, HEX.white, "Host (agent)", "ai · bằng khoá nào · thành công không"],
  ];
  for (let i = 0; i < 2; i++) {
    const [ic, fill, ink, a, b] = lim[i];
    const x = M + i * (CW / 2 + 0.15);
    rr(s, { x, y: 1.6, w: CW / 2 - 0.15, h: 1.5, fill: { color: HEX.panel }, line: { color: HEX.panel, width: 0 }, objectName: a });
    await iconCircle(s, ic, x + 0.3, 2.0, 0.8, fill, ink, a);
    txt(s, a, { x: x + 1.4, y: 1.95, w: 4.4, h: 0.45, fontSize: 24, bold: true, color: HEX.white, fontFace: "Cambria" });
    txt(s, b, { x: x + 1.4, y: 2.5, w: 4.8, h: 0.5, fontSize: 15, color: HEX.soft });
  }
  const gl = [
    ["FaLock", "Mã hoá giấu nội dung, không giấu metadata: vẫn đủ phát hiện quét cổng, brute force"],
    ["FaLink", "Hai lớp nối nhau bằng source.ip và source.port — cùng một cổng nguồn là cùng một phiên"],
    ["FaFileLines", "Agent đọc auth.log: thấy đăng nhập, không thấy lệnh gõ trong phiên"],
  ];
  for (let i = 0; i < 3; i++) {
    const y = 3.6 + i * 1.0;
    await iconCircle(s, gl[i][0], M, y, 0.65, HEX.panel, HEX.amber, gl[i][1]);
    txt(s, gl[i][1], { x: M + 0.9, y: y + 0.05, w: CW - 1.0, h: 0.6, fontSize: 18, color: HEX.white, valign: "middle" });
  }

  await pres.writeFile({ fileName: OUT });
  console.log("=> " + OUT);
})().catch((e) => { console.error(e); process.exit(1); });
