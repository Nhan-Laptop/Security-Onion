#!/usr/bin/env bash
# ==============================================================================
# Scenario 5 — sinh traffic giữa các container để Security Onion quan sát.
# Chỉ gửi gói vô hại, có marker SO-LAB để dễ tìm trong Hunt/PCAP.
#
# Dùng:  ./generate-traffic.sh [cặp]
#   không tham số = chạy tất cả; hoặc một trong: icmp tcp dns http
# ==============================================================================
set -uo pipefail

step() { printf '\n[%s] %s\n' "$(date -Is)" "$*"; }

# Chạy một lệnh trong container và ghi nhận kết quả, không dừng khi lỗi.
run() { # container lệnh...
  local c=$1; shift
  echo "  \$ docker exec $c $*"
  docker exec "$c" "$@" 2>&1 | sed 's/^/    /' || true
}

icmp() {
  step "ICMP: web -> db, db -> dns, attacker -> web (marker SO-LAB-ICMP)"
  # -p đặt mẫu padding là chuỗi "SO-LAB-ICMP" (hex), để luật Suricata khớp được.
  run web      ping -c 3 -p 534f2d4c41422d49434d50 10.10.0.21
  run db       ping -c 3 -p 534f2d4c41422d49434d50 10.10.0.53
  run attacker ping -c 3 10.10.0.20
}

tcp() {
  step "TCP đông-tây: web -> db:3306, attacker -> db:3306"
  run web      sh -c 'echo SO-LAB-DB-PROBE | nc -w 2 10.10.0.21 3306'
  run attacker sh -c 'echo SO-LAB-DB-PROBE | nc -w 2 10.10.0.21 3306'
}

dns() {
  step "DNS: web, db, attacker hỏi dns (10.10.0.53)"
  run web      dig +short +time=2 +tries=1 @10.10.0.53 db.lab
  run db       dig +short +time=2 +tries=1 @10.10.0.53 web.lab
  run attacker dig +short +time=2 +tries=1 @10.10.0.53 db.lab
}

http() {
  step "HTTP: attacker -> web (User-Agent SO-LAB-NET, một URL 404)"
  run attacker curl -s -o /dev/null -w '    status=%{http_code}\n' -A SO-LAB-NET http://10.10.0.20/
  run attacker curl -s -o /dev/null -w '    status=%{http_code}\n' -A SO-LAB-NET 'http://10.10.0.20/does-not-exist?lab=SO-SCENARIO5'
}

START="$(date -Is)"
case "${1:-all}" in
  icmp) icmp ;;
  tcp)  tcp ;;
  dns)  dns ;;
  http) http ;;
  all)  icmp; tcp; dns; http ;;
  *)    echo "Dùng: $0 [icmp|tcp|dns|http]" >&2; exit 1 ;;
esac

printf '\nKhoảng thời gian để chọn trong Hunt: %s  ->  %s\n' "$START" "$(date -Is)"
