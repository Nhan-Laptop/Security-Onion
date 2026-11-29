#!/usr/bin/env bash
# ==============================================================================
# cap.sh — ghi transcript cho video Scenario 5.
#
# Mỗi file trong captures/ là một đoạn terminal thật: dòng đầu là `$ lệnh`,
# các dòng sau là output. Script này chạy lệnh, lọc nhiễu (banner SSH, prompt
# sudo, ký tự \r của pty) và ghi đúng định dạng đó.
#
# Dùng:
#   ./cap.sh host <file> <lệnh chạy trên host>
#   ./cap.sh vm   <file> <lệnh chạy trong VM, nhớ có sudo>
#   ./cap.sh --append host|vm <file> <lệnh>      # nối thêm một khối nữa
#   ./cap.sh --before '<lệnh host>' vm <file> <lệnh VM>
#                                                # chạy <lệnh host> song song
#                                                # (dùng cho tcpdump + ping)
#   ./cap.sh paste <file> '<dòng $ hiển thị>'     # dán output bằng tay, Ctrl-D
#   ./cap.sh --header '$ sudo tcpdump ...  # chú thích' host|vm <file> <lệnh>
#                                                # dòng $ hiển thị khác lệnh chạy
#
# Ví dụ:
#   ./cap.sh host 04-ping.txt docker exec web ping -c 3 10.10.0.21
#   ./cap.sh --before 'sleep 6; docker exec web ping -c 3 10.10.0.21' \
#            vm 05a-tcpdump-brinline.txt sudo tcpdump -nn -i br-inline -c 6 icmp
#
# Biến: VM=nhan@192.168.122.10 (đổi nếu user/host khác);
#        SSH_OPTS="-F /dev/null" nếu ssh client đọc config lỗi.
# ==============================================================================
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CAPS="$HERE/captures"
VM="${VM:-nhan@192.168.122.10}"

usage() { sed -n '2,30p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }

# Bỏ nhiễu không nên xuất hiện trong video.
clean() {
  LC_ALL=C sed -e 's/\r$//' "$1" \
    | grep -vE '^(\*\* (WARNING|This session|The server may need)|#{3,}|\[sudo\] password for |Connection to .* closed\.|Warning: Permanently added)' \
    | awk 'NF { last = NR } { line[NR] = $0 } END { for (i = 1; i <= last; i++) print line[i] }'
}

append=0
before=""
header_override=""
while [ $# -gt 0 ]; do
  case "$1" in
    --append) append=1; shift ;;
    --before) before="${2:-}"; shift 2 ;;
    --header) header_override="${2:-}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    host|vm|paste) mode="$1"; shift; break ;;
    *) echo "Sai tham số: $1" >&2; usage >&2; exit 1 ;;
  esac
done
[ -n "${mode:-}" ] || { usage >&2; exit 1; }

file="${1:-}"; shift || true
[ -n "$file" ] || { usage >&2; exit 1; }
mkdir -p "$CAPS"
case "$file" in /*) out="$file" ;; *) out="$CAPS/$file" ;; esac

write_block() { # write_block <header> <file-output>
  if [ "$append" = 1 ] && [ -s "$out" ]; then
    { printf '\n$ %s\n' "$1"; clean "$2"; } >> "$out"
  else
    { printf '$ %s\n' "$1"; clean "$2"; } > "$out"
  fi
}

if [ "$mode" = paste ]; then
  header="$*"
  tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
  echo "Dán output, xong thì Ctrl-D:" >&2
  cat > "$tmp"
  write_block "$header" "$tmp"
  echo "=> $out ($(wc -l < "$out") dòng)" >&2
  exit 0
fi

cmd="$*"
[ -n "$cmd" ] || { usage >&2; exit 1; }
tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT

bpid=""
if [ -n "$before" ]; then
  ( eval "$before" ) >/dev/null 2>&1 &
  bpid=$!
fi

echo "== chạy ($mode): $cmd" >&2
if [ "$mode" = host ]; then
  bash -c "$cmd" 2>&1 | tee "$tmp"
  rc=${PIPESTATUS[0]}
else
  # -tt để sudo có TTY hỏi mật khẩu; tee để bạn thấy prompt ngay trên terminal.
  ssh -tt -o ConnectTimeout=10 ${SSH_OPTS:-} "$VM" "$cmd" 2>&1 | tee "$tmp"
  rc=${PIPESTATUS[0]}
fi

[ -n "$bpid" ] && wait "$bpid" 2>/dev/null

hdr="${header_override:-$cmd}"; hdr="${hdr#\$ }"
write_block "$hdr" "$tmp"
echo "== rc=$rc, đã ghi $out ($(wc -l < "$out") dòng)" >&2
exit "$rc"
