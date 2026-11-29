#!/usr/bin/env python3
"""Cắt ảnh SOC trong ../evidence/ thành các vùng dùng cho slide (giữ nguyên điểm ảnh, không chỉnh sửa nội dung).
Ghi kết quả vào slide/assets/ và kích thước vào slide/assets/sizes.json."""
import json
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
EV = HERE.parent / "evidence"
OUT = HERE / "assets"
OUT.mkdir(exist_ok=True)

# tên ra: (ảnh nguồn, (trái, trên, phải, dưới))
CROPS = {
    "net-conn": ("10-soc-net-conn.jpg", (184, 405, 1545, 585)),
    "net-ssh": ("11-soc-net-ssh.jpg", (184, 405, 1545, 585)),
    "host-login": ("13-soc-host-ssh-login.jpg", (184, 405, 1545, 540)),
    "pcap-clear": ("15-soc-pcap-cleartext-kex.jpg", (184, 215, 1545, 400)),
    "pcap-enc": ("16-soc-pcap-encrypted.jpg", (184, 215, 1545, 400)),
    "control": ("17-soc-control-agent-off.jpg", (129, 250, 1559, 545)),
}
sizes = {}
for name, (src, box) in CROPS.items():
    im = Image.open(EV / src).convert("RGB").crop(box)
    im.save(OUT / f"{name}.png")
    sizes[name] = im.size
(OUT / "sizes.json").write_text(json.dumps(sizes))
print(sizes)
