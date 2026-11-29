// Module "deck": một interface nhỏ — buildDeck({ title, author, root, out, scenarios }) —
// giấu toàn bộ chuyện theme, bố cục, đo ảnh, ghi chú người nói và xuất .pptx.
//
// Nội dung (content/*.js) chỉ khai báo dữ liệu: mỗi slide là { layout, ...fields }.
// Thêm một scenario = thêm một file content; không đụng vào đây.
//
// Layout hỗ trợ: title · section · cards · table · figure · terminal · stats · twoUp · closing
const path = require("path");
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = Object.assign({}, require("react-icons/fa"), require("react-icons/fa6"));

const HEX = {
  ink: "0F1B2D", white: "FFFFFF", amber: "F2A33A", teal: "0E8F83", slate: "5B6B82",
  red: "D8452B", mist: "EEF2F6", panel: "24364F", line: "C9D3DF", soft: "CADCFC",
  violet: "6D4AE0", dim: "9FB0C8", comment: "7F93AD", out: "D7E3F4",
};
const W = 13.33, M = 0.5, CW = W - 2 * M, BOTTOM = 6.3;

// ---------- primitives (private) ----------
async function iconData(name, color, px = 256) {
  if (!fa[name]) throw new Error(`Icon không tồn tại: ${name}`);
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(fa[name], { color: "#" + color, size: String(px) }));
  const buf = await sharp(Buffer.from(svg)).resize(px, px, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}

function fit(iw, ih, bw, bh) {
  const r = Math.min(bw / iw, bh / ih);
  return { w: iw * r, h: ih * r };
}

function makeKit(pres) {
  const txt = (s, t, o) => s.addText(t, Object.assign({ isTextBox: true, margin: 0, fontFace: "Calibri", color: HEX.ink, valign: "top" }, o));
  const box = (s, o) => s.addShape(pres.ShapeType.roundRect, Object.assign({ rectRadius: 0.1, line: { color: o.fill.color, width: 0 } }, o));
  const rect = (s, o) => s.addShape(pres.ShapeType.rect, Object.assign({ line: { color: o.fill.color, width: 0 } }, o));
  async function iconCircle(s, name, x, y, d, fill, color, label) {
    s.addShape(pres.ShapeType.ellipse, { x, y, w: d, h: d, fill: { color: fill }, line: { color: fill, width: 0 }, objectName: `${label || name} vòng` });
    const k = d * 0.5;
    s.addImage({ data: await iconData(name, color), x: x + (d - k) / 2, y: y + (d - k) / 2, w: k, h: k, altText: label || name });
  }
  // bullets: chuỗi, hoặc [nhãn, nội dung] để nhãn in đậm
  function bullets(s, items, o) {
    const size = o.fontSize || 16;
    const runs = [];
    items.forEach((it) => {
      const [label, body] = Array.isArray(it) ? it : [null, it];
      const bullet = { indent: 16 };
      if (label) {
        runs.push({ text: label + " ", options: { bold: true, bullet } });
        runs.push({ text: body, options: { breakLine: true } });
      } else {
        runs.push({ text: body, options: { bullet, breakLine: true } });
      }
    });
    txt(s, runs, Object.assign({ fontSize: size, paraSpaceAfter: o.gap == null ? 9 : o.gap, color: HEX.ink }, o));
  }
  // khối mã: dòng "$ " có prompt vàng, "#" là chú thích, còn lại là output
  function code(s, x, y, w, lines, size = 14, h) {
    const lh = (size * 1.28) / 72;
    const perLine = Math.floor(((w - 0.6) * 72) / (size * 0.6));
    const visual = lines.reduce((n, ln) => n + Math.max(1, Math.ceil(ln.length / perLine)), 0);
    const hh = h || visual * lh + 0.7;
    box(s, { x, y, w, h: hh, fill: { color: HEX.ink }, objectName: "terminal" });
    const runs = [];
    lines.forEach((ln) => {
      if (ln.startsWith("$ ")) {
        runs.push({ text: "$ ", options: { color: HEX.amber, bold: true } });
        runs.push({ text: ln.slice(2), options: { color: HEX.white, breakLine: true } });
      } else if (ln.trim().startsWith("#")) runs.push({ text: ln, options: { color: HEX.comment, breakLine: true } });
      else runs.push({ text: ln, options: { color: HEX.out, breakLine: true } });
    });
    txt(s, runs, { x: x + 0.3, y: y + 0.27, w: w - 0.6, h: hh - 0.4, fontSize: size, fontFace: "Courier New", lineSpacingMultiple: 1.2 });
    return hh;
  }
  function takeaway(s, text, color = HEX.amber) {
    if (!text) return;
    box(s, { x: M, y: 6.45, w: CW, h: 0.58, fill: { color: HEX.ink }, objectName: "chốt" });
    rect(s, { x: M, y: 6.45, w: 0.1, h: 0.58, fill: { color }, objectName: "chốt vạch" });
    txt(s, text, { x: M + 0.35, y: 6.45, w: CW - 0.6, h: 0.58, fontSize: 17, bold: true, color: HEX.white, fontFace: "Cambria", valign: "middle" });
  }
  function imageFrame(s, img, x, y, maxW, maxH, alt, center) {
    const d = fit(img.w, img.h, maxW, maxH);
    if (center) x += (maxW - d.w) / 2;
    rect(s, { x: x - 0.04, y: y - 0.04, w: d.w + 0.08, h: d.h + 0.08, fill: { color: HEX.white }, line: { color: HEX.line, width: 1 }, objectName: "khung ảnh" });
    s.addImage({ path: img.path, x, y, w: d.w, h: d.h, altText: alt || "" });
    return d;
  }
  return { txt, box, rect, iconCircle, bullets, code, takeaway, imageFrame };
}

// ---------- layouts (private): (ctx, spec) -> Promise ----------
const layouts = {
  async title({ s, k }, p) {
    await k.iconCircle(s, p.icons[0], 0.9, 1.45, 1.1, HEX.amber, HEX.ink, "biểu tượng 1");
    await k.iconCircle(s, p.icons[1], 2.2, 1.45, 1.1, HEX.teal, HEX.white, "biểu tượng 2");
    await k.iconCircle(s, p.icons[2], 3.5, 1.45, 1.1, HEX.violet, HEX.white, "biểu tượng 3");
    k.txt(s, p.kicker, { x: 0.9, y: 2.95, w: 11.5, h: 0.5, fontSize: 22, color: HEX.amber, bold: true });
    k.txt(s, p.title, { x: 0.9, y: 3.45, w: 11.8, h: 1.7, fontSize: 50, bold: true, color: HEX.white, fontFace: "Cambria", lineSpacingMultiple: 0.95 });
    k.txt(s, p.subtitle, { x: 0.9, y: 5.25, w: 11.5, h: 0.5, fontSize: 21, color: HEX.soft });
    k.txt(s, p.footer, { x: 0.9, y: 6.6, w: 11.5, h: 0.4, fontSize: 15, color: HEX.dim });
  },

  async section({ s, k }, p) {
    k.txt(s, p.n, { x: 0.9, y: 1.1, w: 5, h: 2.0, fontSize: 120, bold: true, color: p.accent, fontFace: "Cambria" });
    k.txt(s, p.title, { x: 0.9, y: 3.25, w: 11.6, h: 1.0, fontSize: 46, bold: true, color: HEX.white, fontFace: "Cambria" });
    k.txt(s, p.subtitle, { x: 0.9, y: 4.4, w: 11.2, h: 0.9, fontSize: 22, color: HEX.soft });
    let x = 0.9;
    for (const tag of p.tags || []) {
      const w = 0.45 + tag.length * 0.115;
      k.box(s, { x, y: 5.75, w, h: 0.5, fill: { color: HEX.panel }, line: { color: p.accent, width: 1.25 }, objectName: `thẻ ${tag}` });
      k.txt(s, tag, { x, y: 5.75, w, h: 0.5, fontSize: 15, bold: true, color: HEX.white, align: "center", valign: "middle" });
      x += w + 0.2;
    }
  },

  async cards({ s, k }, p) {
    let top = 1.55;
    if (p.chip) {
      k.box(s, { x: M, y: 1.45, w: CW, h: 0.7, fill: { color: HEX.mist }, line: { color: HEX.line, width: 1 }, objectName: "chuỗi" });
      k.txt(s, p.chip, { x: M, y: 1.45, w: CW, h: 0.7, fontSize: 19, bold: true, fontFace: "Courier New", align: "center", valign: "middle" });
      top = 2.4;
    }
    const n = p.cards.length, gap = 0.3, cw = (CW - gap * (n - 1)) / n, ch = (p.takeaway ? 6.25 : 6.7) - top;
    for (let i = 0; i < n; i++) {
      const c = p.cards[i], x = M + i * (cw + gap);
      k.box(s, { x, y: top, w: cw, h: ch, fill: { color: HEX.mist }, line: { color: HEX.line, width: 1 }, objectName: c.head });
      k.rect(s, { x: x + 0.3, y: top, w: cw - 0.6, h: 0.07, fill: { color: c.color || HEX.amber }, objectName: `${c.head} vạch` });
      await k.iconCircle(s, c.icon, x + 0.3, top + 0.35, 0.85, c.color || HEX.amber, c.iconColor || HEX.ink, c.head);
      if (c.tag) {
        const tw = 0.4 + c.tag.length * 0.1;
        k.box(s, { x: x + cw - 0.3 - tw, y: top + 0.5, w: tw, h: 0.42, fill: { color: HEX.ink }, objectName: `${c.head} thẻ` });
        k.txt(s, c.tag, { x: x + cw - 0.3 - tw, y: top + 0.5, w: tw, h: 0.42, fontSize: 13, bold: true, color: HEX.white, align: "center", valign: "middle" });
      }
      k.txt(s, c.head, { x: x + 0.3, y: top + 1.3, w: cw - 0.6, h: 0.45, fontSize: p.headSize || 19, bold: true, fontFace: "Cambria" });
      if (c.sub) k.txt(s, c.sub, { x: x + 0.3, y: top + 1.78, w: cw - 0.6, h: 0.35, fontSize: 13, color: HEX.slate });
      const by = top + (c.sub ? 2.25 : 1.9);
      const bigH = c.big ? 0.36 * (c.bigLines || 2) + 0.15 : 0;
      if (c.big) k.txt(s, c.big, { x: x + 0.3, y: by, w: cw - 0.6, h: bigH, fontSize: 19, bold: true, fontFace: "Cambria", color: c.bigColor || HEX.red });
      if (c.bullets) k.bullets(s, c.bullets, { x: x + 0.3, y: by + bigH + 0.05, w: cw - 0.6, h: top + ch - by - bigH - 0.2, fontSize: c.fontSize || p.cardFont || 14, gap: 6 });
    }
    k.takeaway(s, p.takeaway);
  },

  async table({ s, k }, p) {
    const size = p.fontSize || 15;
    const cell = (c, o = {}) => {
      const v = typeof c === "string" ? { t: c } : c;
      return { text: v.t, options: Object.assign({ bold: !!v.b, color: v.c || HEX.ink, fontFace: v.mono ? "Courier New" : "Calibri" }, o) };
    };
    const rows = [p.head.map((h) => cell(h, { bold: true, color: HEX.white, fill: { color: HEX.ink }, fontSize: size }))];
    p.rows.forEach((r, i) => rows.push(r.map((c, j) => cell(c, { fill: { color: i % 2 ? HEX.white : HEX.mist }, bold: j === 0 || undefined, fontSize: size }))));
    s.addTable(rows, {
      x: M, y: 1.5, w: CW, colW: p.colW, valign: "middle", fontFace: "Calibri", fontSize: size,
      border: { type: "solid", pt: 0.75, color: HEX.line }, margin: [0.07, 0.12, 0.07, 0.12], rowH: p.rowH || 0.55,
      autoPage: false,
    });
    k.takeaway(s, p.takeaway, p.takeawayColor);
  },

  async figure({ s, k, img }, p) {
    const i = img(p.image);
    if (p.stack) {
      const d = k.imageFrame(s, i, M, 1.5, CW, p.maxH || 4.3, p.alt, true);
      if (p.caption) k.txt(s, p.caption, { x: M, y: 1.5 + d.h + 0.15, w: CW, h: 0.4, fontSize: 14, italic: true, color: HEX.slate, align: "center" });
      k.takeaway(s, p.takeaway);
      return;
    }
    const d = k.imageFrame(s, i, M, 1.5, p.imageW || 7.6, p.maxH || 4.7, p.alt);
    if (p.caption) k.txt(s, p.caption, { x: M, y: 1.5 + d.h + 0.12, w: d.w, h: 0.5, fontSize: 12, italic: true, color: HEX.slate });
    const px = M + d.w + 0.4, pw = W - M - px;
    let qh = 0;
    if (p.query) {
      qh = Math.ceil(p.query.length / (pw * 9.5)) * 0.24 + 0.5;
      k.box(s, { x: px, y: BOTTOM - qh, w: pw, h: qh, fill: { color: HEX.ink }, objectName: "truy vấn" });
      k.txt(s, p.query, { x: px + 0.2, y: BOTTOM - qh + 0.2, w: pw - 0.4, h: qh - 0.3, fontSize: 12, color: HEX.white, fontFace: "Courier New", lineSpacingMultiple: 1.15 });
    }
    if (p.panelTitle) k.txt(s, p.panelTitle, { x: px, y: 1.5, w: pw, h: 0.4, fontSize: 19, bold: true, fontFace: "Cambria" });
    k.bullets(s, p.bullets || [], { x: px, y: p.panelTitle ? 2.0 : 1.5, w: pw, h: BOTTOM - qh - (p.panelTitle ? 2.15 : 1.65), fontSize: p.fontSize || 16 });
    k.takeaway(s, p.takeaway);
  },

  async terminal({ s, k }, p) {
    const size = p.size || 15;
    if (p.bullets) {
      const cw = p.codeW || 7.5;
      const h = k.code(s, M, 1.5, cw, p.lines, size, p.codeH);
      const px = M + cw + 0.4, pw = W - M - px;
      if (p.panelTitle) k.txt(s, p.panelTitle, { x: px, y: 1.5, w: pw, h: 0.4, fontSize: 19, bold: true, fontFace: "Cambria" });
      k.bullets(s, p.bullets, { x: px, y: p.panelTitle ? 2.0 : 1.5, w: pw, h: BOTTOM - 1.7, fontSize: p.fontSize || 16 });
    } else k.code(s, M, 1.5, CW, p.lines, size, p.codeH);
    k.takeaway(s, p.takeaway);
  },

  async stats({ s, k }, p) {
    const n = p.stats.length, gap = 0.3, cw = (CW - gap * (n - 1)) / n, top = 1.5, ch = p.statH || 2.2;
    p.stats.forEach((c, i) => {
      const x = M + i * (cw + gap), fill = c.fill || HEX.mist, ink = c.ink || HEX.ink;
      k.box(s, { x, y: top, w: cw, h: ch, fill: { color: fill }, line: { color: fill === HEX.mist ? HEX.line : fill, width: 1 }, objectName: `số ${c.value}` });
      k.txt(s, c.value, { x, y: top + 0.1, w: cw, h: 1.4, fontSize: c.size || 72, bold: true, color: c.color || ink, align: "center", fontFace: "Cambria", valign: "middle" });
      k.txt(s, c.label, { x: x + 0.2, y: top + 1.5, w: cw - 0.4, h: 0.6, fontSize: 14, color: c.labelColor || ink, align: "center" });
    });
    let y = top + ch + 0.3;
    if (p.query) {
      const qh = 0.75;
      k.box(s, { x: M, y, w: CW, h: qh, fill: { color: HEX.ink }, objectName: "truy vấn" });
      k.txt(s, p.query, { x: M + 0.3, y, w: CW - 0.6, h: qh, fontSize: 15, color: HEX.white, fontFace: "Courier New", valign: "middle" });
      y += qh + 0.25;
    }
    if (p.lines) y += k.code(s, M, y, CW, p.lines, p.size || 14) + 0.2;
    if (p.bullets) k.bullets(s, p.bullets, { x: M, y, w: CW, h: BOTTOM - y + 0.1, fontSize: p.fontSize || 17 });
    k.takeaway(s, p.takeaway, p.takeawayColor);
  },

  async twoUp({ s, k, img }, p) {
    const gap = 0.4, cw = (CW - gap) / 2;
    p.items.forEach((it, i) => {
      const x = M + i * (cw + gap), im = img(it.image), mh = p.maxH || 2.9;
      k.txt(s, it.head, { x, y: 1.5, w: cw, h: 0.45, fontSize: 20, bold: true, fontFace: "Cambria", color: it.color || HEX.ink });
      const d = fit(im.w, im.h, cw - 0.08, mh);
      k.imageFrame(s, im, x, 2.1 + (mh - d.h) / 2, cw - 0.08, mh, it.alt);
      k.txt(s, it.body, { x, y: 5.15, w: cw, h: 1.15, fontSize: 15, color: HEX.panel });
    });
    k.takeaway(s, p.takeaway);
  },

  async closing({ s, k }, p) {
    const head = p.pairs || [];
    const cw = (CW - 0.3 * (head.length - 1)) / Math.max(head.length, 1);
    for (let i = 0; i < head.length; i++) {
      const [ic, fill, ink, a, b] = head[i], x = M + i * (cw + 0.3);
      k.box(s, { x, y: 1.55, w: cw, h: 1.85, fill: { color: HEX.panel }, objectName: a });
      await k.iconCircle(s, ic, x + 0.3, 2.05, 0.85, fill, ink, a);
      k.txt(s, a, { x: x + 1.35, y: 1.8, w: cw - 1.5, h: 0.45, fontSize: 19, bold: true, color: HEX.white, fontFace: "Cambria" });
      k.txt(s, b, { x: x + 1.35, y: 2.3, w: cw - 1.5, h: 1.0, fontSize: 14, color: HEX.soft });
    }
    for (let i = 0; i < p.points.length; i++) {
      const y = 3.75 + i * 1.0;
      await k.iconCircle(s, p.points[i][0], M, y, 0.65, HEX.panel, HEX.amber, p.points[i][1]);
      k.txt(s, p.points[i][1], { x: M + 0.9, y: y + 0.02, w: CW - 1.0, h: 0.62, fontSize: 18, color: HEX.white, valign: "middle" });
    }
  },
};

const DARK = new Set(["title", "section", "closing"]);

// ---------- interface duy nhất ----------
async function buildDeck({ title, author, root, out, scenarios, footer }) {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE";
  pres.theme = { headFontFace: "Cambria", bodyFontFace: "Calibri" };
  pres.title = title;
  pres.author = author;
  const C = pres.SchemeColor;
  const titlePh = (color) => ({ placeholder: { options: { name: "title", type: "title", x: M, y: 0.55, w: CW, h: 0.8, fontFace: "Cambria", fontSize: 30, bold: true, color, align: "left", valign: "middle", margin: 0, fit: "shrink" }, text: "" } });
  pres.defineSlideMaster({ title: "DARK", background: { color: HEX.ink }, objects: [] });
  pres.defineSlideMaster({
    title: "CONTENT", background: { color: HEX.white },
    objects: [
      { rect: { x: 0, y: 0, w: W, h: 0.12, fill: { color: HEX.ink } } },
      titlePh(C.text1),
      { text: { text: footer, options: { x: M, y: 7.1, w: 8, h: 0.3, fontFace: "Calibri", fontSize: 10, color: HEX.slate, margin: 0 } } },
    ],
    slideNumber: { x: 12.3, y: 7.1, w: 0.55, h: 0.3, fontFace: "Calibri", fontSize: 10, color: HEX.slate, align: "right" },
  });

  const k = makeKit(pres);
  const cache = new Map();
  const imgReg = new Map();
  const abs = (rel) => path.join(root, rel);
  const img = (rel) => {
    const i = imgReg.get(rel);
    if (!i) throw new Error(`Ảnh chưa được nạp: ${rel}`);
    return i;
  };

  // nạp kích thước mọi ảnh một lần
  const refs = new Set();
  scenarios.forEach((sc) => sc.slides.forEach((sl) => {
    if (sl.image) refs.add(sl.image);
    (sl.items || []).forEach((it) => it.image && refs.add(it.image));
  }));
  for (const rel of refs) {
    const m = await sharp(abs(rel)).metadata();
    imgReg.set(rel, { path: abs(rel), w: m.width, h: m.height });
  }

  let count = 0;
  for (const sc of scenarios) {
    pres.addSection({ title: sc.section });
    for (const spec of sc.slides) {
      const fn = layouts[spec.layout];
      if (!fn) throw new Error(`Layout không tồn tại: ${spec.layout}`);
      const dark = DARK.has(spec.layout);
      const s = pres.addSlide({ masterName: dark ? "DARK" : "CONTENT", sectionTitle: sc.section });
      if (!dark) {
        if (sc.kicker) k.txt(s, sc.kicker, { x: M, y: 0.27, w: CW, h: 0.28, fontSize: 12, bold: true, color: sc.accent || HEX.slate, charSpacing: 2 });
        s.addText(spec.title, { placeholder: "title" });
      }
      if (spec.notes) s.addNotes(spec.notes);
      const p = spec.layout === "section" ? Object.assign({ accent: sc.accent || HEX.amber }, spec) : spec;
      if (spec.layout === "closing") {
        s.addText(spec.title, { x: M, y: 0.5, w: CW, h: 0.85, fontFace: "Cambria", fontSize: 32, bold: true, color: HEX.white, margin: 0, valign: "middle", fit: "shrink" });
      }
      await fn({ s, k, img, cache }, p);
      count++;
    }
  }
  await pres.writeFile({ fileName: out });
  return { out, slides: count };
}

module.exports = { buildDeck, HEX };
