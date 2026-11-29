# Video demo Scenario 5

Video trình bày Scenario 5 (~6 phút, 1920×1080, 30 fps, chú thích tiếng Việt, nhạc nền tự tổng hợp, không lời thoại), dựng từ ảnh tĩnh:

1. Mở đầu: 3 SVG `../s5-scenario.svg`, `../s5-topology.svg`, `../s5-components.svg`.
2. Dựng lab, kiểm tra đường đi, sinh traffic: output terminal thật trong `captures/*.txt`, hiển thị như cửa sổ terminal kèm khung "Bước này làm gì?".
3. Điều tra, phát hiện, PCAP, Case, đối chứng: ảnh chụp SOC thật trong `soc/*.jpg`.

Tất cả bằng chứng thu ngày 16/11/2026 trên Security Onion 3.4.0 STANDALONE (VM `securityonion`).

## Dựng lại

Cần `python3`, `google-chrome` (headless) và `ffmpeg`.

```bash
python3 build_video.py render   # scenes.json -> frames/NN-id.png
python3 build_video.py video    # frames -> s5-demo.mp4
python3 build_video.py all      # cả hai
```

Cảnh nào thiếu file nguồn sẽ bị bỏ qua kèm cảnh báo; không có ảnh giả.

## Tốc độ và nhạc nền

Trong `scenes.json`, mục `meta`:

| Trường | Mặc định | Ý nghĩa |
|---|---|---|
| `speed` | `1.6` | chia `duration` của mọi cảnh cho hệ số này (1.6 → khoảng 6 phút 14 giây) |
| `min_duration` | `7` | không cảnh nào ngắn hơn số giây này, để kịp đọc chú thích |
| `music` | `music/bgm-loop.wav` | nhạc nền, tự lặp cho hết video, fade in 2 s, fade out 4 s; bỏ trường này để xuất video không nhạc |
| `music_volume` | `0.5` | âm lượng nhạc |

`music/bgm-loop.wav` do `make_music.py` tự tổng hợp (Am–F–C–G, 100 BPM, vòng 8 ô nhịp), không vướng bản quyền. Đổi nhịp: `python3 make_music.py music/bgm-loop.wav 110`. Muốn dùng bài khác thì chép file (mp3/wav, có quyền sử dụng) vào `music/` và sửa `music`. Sau khi đổi `meta` chỉ cần `python3 build_video.py video`.

Mọi cảnh đều zoom chậm (ảnh SOC 4%, còn lại 3%) và chuyển cảnh bằng fade 0,25 s.

## Sửa nội dung

Mọi thứ nằm trong `scenes.json`. Mỗi cảnh có:

| Trường | Ý nghĩa |
|---|---|
| `kind` | `title`, `svg`, `image` (ảnh SOC, có zoom chậm) hoặc `terminal` |
| `src` | đường dẫn tương đối so với thư mục này |
| `title`, `caption`, `part`, `duration` | tiêu đề, chú thích dưới, nhóm, số giây |
| `notes`, `notes_title` | (terminal) khung giải thích bên phải; `` `code` `` được tô |
| `drop`, `slice`, `max_cols` | (terminal) bỏ dòng theo regex, cắt dòng, cắt dòng dài bằng "…" |

## Thu lại bằng chứng

Kịch bản thuyết trình (lời dẫn từng phần, câu hỏi phản biện): [`RECORD.md`](RECORD.md).

Lệnh tạo từng file trong `captures/` có ở dòng đầu (`$ ...`) của file đó. Các truy vấn Hunt dùng cho `soc/` nằm trong `../readme.md` mục 6 và 8.

Ghi transcript bằng `cap.sh` — nó chạy lệnh, lọc banner SSH và prompt sudo, rồi ghi đúng dạng `$ lệnh` + output:

```bash
./cap.sh host 04-ping.txt 'docker exec web ping -c 3 10.10.0.21'
./cap.sh vm   03-lab-so-up.txt 'sudo /home/nhan/lab-so.sh up'   # -tt để sudo hỏi được mật khẩu
./cap.sh --append vm 03-lab-so-up.txt 'grep -E "Slave Interface|MII Status" /proc/net/bonding/bond0'
./cap.sh --help
```

Dựng clip 4K song song tốn RAM; nếu ffmpeg bị `Killed`, chạy `S5_WORKERS=1 python3 build_video.py video`.
