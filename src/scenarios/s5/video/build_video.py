#!/usr/bin/env python3
"""Dựng video demo Scenario 5 từ scenes.json.

  python3 build_video.py render   # scenes.json -> frames/NN-id.png (headless Chrome)
  python3 build_video.py video    # frames/*.png -> s5-demo.mp4 (ffmpeg)
  python3 build_video.py all      # cả hai

Mỗi cảnh có "kind":
  title     : màn hình tiêu đề (dùng title + caption)
  svg/image : nhúng file ảnh (đường dẫn tương đối so với thư mục video/)
  terminal  : nhúng file text trong captures/, hiển thị như cửa sổ terminal
              ("slice": [đầu, cuối] để cắt dòng, tùy chọn)
Cảnh nào thiếu file nguồn thì bị bỏ qua và in cảnh báo (không dựng ảnh giả).
"""
import html
import os
import re
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
FRAMES = HERE / "frames"
CLIPS = HERE / "clips"
OUT = HERE / "s5-demo.mp4"
W, H, FPS = 1920, 1080, 30
CHROME = shutil.which("google-chrome") or shutil.which("chromium") or "google-chrome"

CSS = """
:root{--bg:#0f172a;--panel:#ffffff;--ink:#0f172a;--muted:#64748b;--accent:#0f766e;--cap:#111827}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1920px;height:1080px;overflow:hidden;background:#f1f5f9;
  font-family:'Segoe UI',Roboto,'Noto Sans','DejaVu Sans',Arial,sans-serif;color:var(--ink)}
header{height:96px;display:flex;align-items:center;justify-content:space-between;
  padding:0 56px;background:#fff;border-bottom:4px solid var(--accent)}
header .t{font-size:38px;font-weight:700}
header .p{font-size:22px;color:var(--muted);text-align:right;line-height:1.35}
header .p b{color:var(--accent)}
main{position:absolute;top:96px;bottom:176px;left:0;right:0;display:flex;
  align-items:center;justify-content:center;padding:28px 56px}
main img{height:100%;width:auto;max-width:100%;object-fit:contain;background:#fff;
  border-radius:14px;box-shadow:0 10px 30px rgba(15,23,42,.15)}
.term{width:100%;max-height:100%;background:#0b1020;border-radius:14px;overflow:hidden;
  box-shadow:0 10px 30px rgba(15,23,42,.25)}
.term .bar{height:40px;background:#1e293b;display:flex;align-items:center;gap:10px;padding:0 18px;
  color:#94a3b8;font-size:18px}
.term .dot{width:13px;height:13px;border-radius:50%;background:#ef4444}
.term .dot:nth-child(2){background:#f59e0b}.term .dot:nth-child(3){background:#22c55e}
.term pre{padding:18px 24px;color:#e2e8f0;white-space:pre;overflow:hidden;
  font-family:'JetBrains Mono','DejaVu Sans Mono',Consolas,monospace}
.term pre .cmd{color:#5eead4}
footer{position:absolute;left:0;right:0;bottom:0;height:176px;background:var(--cap);color:#f8fafc;
  display:flex;align-items:center;padding:0 56px;font-size:34px;line-height:1.4}
footer span{border-left:8px solid #2dd4bf;padding-left:24px}
.wrap{display:flex;gap:32px;width:100%;height:100%;align-items:stretch}
.wrap .term{flex:1 1 62%;min-width:0;align-self:center}
.notes{flex:0 0 34%;background:#fff;border-radius:14px;padding:30px 34px;border-top:8px solid var(--accent);
  box-shadow:0 10px 30px rgba(15,23,42,.12);display:flex;flex-direction:column;justify-content:center}
.notes h3{font-size:30px;color:var(--accent);margin-bottom:18px}
.notes ol{padding-left:34px;font-size:27px;line-height:1.4;color:#1e293b}
.notes li{margin:0 0 16px 0}
.notes code{font-family:'JetBrains Mono','DejaVu Sans Mono',monospace;font-size:24px;background:#f1f5f9;padding:1px 6px;border-radius:5px}
.title{position:absolute;inset:0;background:linear-gradient(135deg,#0f172a,#134e4a);color:#fff;
  display:flex;flex-direction:column;justify-content:center;padding:0 140px}
.title .k{font-size:30px;color:#5eead4;letter-spacing:2px;font-weight:600}
.title h1{font-size:84px;line-height:1.15;margin:24px 0}
.title p{font-size:34px;color:#cbd5e1;line-height:1.5;max-width:1500px}
"""


def load():
    data = json.loads((HERE / "scenes.json").read_text(encoding="utf-8"))
    return data["meta"], data["scenes"]


def term_block(sc):
    src = HERE / sc["src"]
    lines = src.read_text(encoding="utf-8", errors="replace").splitlines()
    if "slice" in sc:
        a, b = sc["slice"]
        lines = lines[a:b]
    for rx in sc.get("drop", []):
        lines = [ln for ln in lines if not re.search(rx, ln)]
    mc = sc.get("max_cols")
    if mc:
        lines = [ln if len(ln) <= mc else ln[:mc - 1] + "…" for ln in lines]
    n = max(len(lines), 1)
    width = 1100 if sc.get("notes") else 1720          # px dùng được cho chữ
    longest = max((len(ln) for ln in lines), default=1)
    size = int(min(26, 700 / n / 1.35, width / (longest * 0.61)))
    out = []
    for ln in lines:
        e = html.escape(ln)
        out.append(f'<span class="cmd">{e}</span>' if ln.startswith(("$ ", "# ")) else e)
    body = "\n".join(out)
    title = html.escape(sc.get("term_title", "terminal"))
    return (f'<div class="term"><div class="bar"><i class="dot"></i><i class="dot"></i>'
            f'<i class="dot"></i>&nbsp;{title}</div>'
            f'<pre style="font-size:{size}px;line-height:1.35">{body}</pre></div>')


def inline(text):
    """`code` -> <code>code</code>, phần còn lại escape HTML."""
    parts = html.escape(text).split("`")
    return "".join(f"<code>{p}</code>" if i % 2 else p for i, p in enumerate(parts))


def page(meta, sc, idx, total):
    cap = html.escape(sc.get("caption", ""))
    if sc["kind"] == "title":
        return (f'<!doctype html><meta charset="utf-8"><style>{CSS}</style>'
                f'<div class="title"><div class="k">{html.escape(meta["kicker"])}</div>'
                f'<h1>{html.escape(sc["title"])}</h1><p>{cap}</p></div>')
    if sc["kind"] in ("svg", "image"):
        content = f'<img src="{(HERE / sc["src"]).as_uri()}">'
    elif sc["kind"] == "terminal":
        content = term_block(sc)
        if sc.get("notes"):
            items = "".join(f"<li>{inline(n)}</li>" for n in sc["notes"])
            head = html.escape(sc.get("notes_title", "Bước này làm gì?"))
            content = f'<div class="wrap">{content}<div class="notes"><h3>{head}</h3><ol>{items}</ol></div></div>'
    else:
        raise SystemExit(f"kind không hỗ trợ: {sc['kind']}")
    part = html.escape(sc.get("part", ""))
    return (f'<!doctype html><meta charset="utf-8"><style>{CSS}</style>'
            f'<header><div class="t">{html.escape(sc["title"])}</div>'
            f'<div class="p"><b>{part}</b><br>{html.escape(meta["short"])} · {idx}/{total}</div></header>'
            f'<main>{content}</main><footer><span>{cap}</span></footer>')


def available(scenes):
    ok, missing = [], []
    for sc in scenes:
        if sc["kind"] != "title" and not (HERE / sc["src"]).exists():
            missing.append(sc)
        else:
            ok.append(sc)
    for sc in missing:
        print(f"  [bỏ qua] {sc['id']}: chưa có {sc['src']}")
    return ok


def render():
    meta, scenes = load()
    scenes = available(scenes)
    FRAMES.mkdir(exist_ok=True)
    for f in FRAMES.glob("*.png"):
        f.unlink()
    with tempfile.TemporaryDirectory() as tmp:
        for i, sc in enumerate(scenes, 1):
            hp = Path(tmp) / f"{i:02d}.html"
            hp.write_text(page(meta, sc, i, len(scenes)), encoding="utf-8")
            png = FRAMES / f"{i:02d}-{sc['id']}.png"
            subprocess.run([CHROME, "--headless", "--disable-gpu", "--no-sandbox",
                            "--hide-scrollbars", "--allow-file-access-from-files",
                            f"--window-size={W},{H}", f"--screenshot={png}", hp.as_uri()],
                           check=True, capture_output=True, timeout=90)
            print(f"  frame {png.name}")
    (FRAMES / "durations.json").write_text(
        json.dumps({f"{i:02d}-{sc['id']}.png": [sc["duration"], sc["kind"]]
                    for i, sc in enumerate(scenes, 1)}), encoding="utf-8")


def scaled(meta, d):
    """Áp hệ số tốc độ của meta, không ngắn hơn min_duration (đủ đọc chú thích)."""
    speed = float(meta.get("speed", 1.0))
    return max(float(meta.get("min_duration", 0)), round(d / speed, 1))


def make_clip(name, d, kind):
    clip = CLIPS / name.replace(".png", ".mp4")
    frames = int(d * FPS)
    fd = 0.25
    fade = f"fade=t=in:st=0:d={fd},fade=t=out:st={d - fd}:d={fd}"
    # Zoom chậm cho mọi cảnh để video đỡ tĩnh; ảnh SOC zoom mạnh hơn một chút.
    amt = 0.04 if kind == "image" else 0.03
    vf = (f"scale={W*2}:{H*2},zoompan=z='1+{amt}*on/{frames}':d={frames}"
          f":x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={W}x{H}:fps={FPS},{fade},format=yuv420p")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(FRAMES / name), "-vf", vf,
                    "-r", str(FPS), "-frames:v", str(frames), "-c:v", "libx264", "-preset", "medium",
                    "-crf", "20", str(clip)], check=True)
    return clip


def video():
    meta, _ = load()
    raw = json.loads((FRAMES / "durations.json").read_text(encoding="utf-8"))
    dur = {name: (scaled(meta, d), kind) for name, (d, kind) in raw.items()}
    if CLIPS.exists():
        shutil.rmtree(CLIPS)
    CLIPS.mkdir()
    from concurrent.futures import ThreadPoolExecutor
    workers = max(1, int(os.environ.get("S5_WORKERS", "4")))
    with ThreadPoolExecutor(max_workers=workers) as ex:
        clips = list(ex.map(lambda kv: make_clip(kv[0], *kv[1]), dur.items()))
    for c, (name, (d, _)) in zip(clips, dur.items()):
        print(f"  clip {c.name} ({d}s)")
    lst = CLIPS / "list.txt"
    lst.write_text("".join(f"file '{c}'\n" for c in clips), encoding="utf-8")
    silent = CLIPS / "video-only.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0",
                    "-i", str(lst), "-c", "copy", str(silent)], check=True)
    total = sum(v[0] for v in dur.values())

    music = meta.get("music")
    if music and (HERE / music).exists():
        vol = float(meta.get("music_volume", 0.5))
        af = (f"[1:a]volume={vol},afade=t=in:st=0:d=2,"
              f"afade=t=out:st={max(total - 4, 0):.1f}:d=4[a]")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(silent),
                        "-stream_loop", "-1", "-i", str(HERE / music), "-filter_complex", af,
                        "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
                        "-t", f"{total:.2f}", "-movflags", "+faststart", str(OUT)], check=True)
        note = f", nhạc: {music}"
    else:
        shutil.copy(silent, OUT)
        note = ", không nhạc"
    t = int(round(total))
    print(f"=> {OUT} ({len(dur)} cảnh, {t // 60}:{t % 60:02d}{note})")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "all"
    if cmd in ("render", "all"):
        render()
    if cmd in ("video", "all"):
        video()
