#!/usr/bin/env bash
# ==============================================================================
# Scenario 5 — Network Visibility (inline). Phía TRONG VM Security Onion.
#
# Chạy sau khi lab-host.sh đã hot-plug 4 NIC vào VM. Việc làm:
#   1. Tìm 4 NIC theo MAC (tên enpXsY không đoán trước được).
#   2. Gộp chúng vào br-inline: VM trở thành một switch L2, không IP.
#   3. Mirror ingress của từng NIC sang veth tap-s0; tap-s1 vào bond0 để
#      Suricata/Zeek/PCAP đọc.
#
# Dùng:  sudo ./lab-so.sh up | down | status
# Cấu hình này không bền qua reboot.
# ==============================================================================
set -euo pipefail

BR="br-inline"
TAP0="tap-s0"
TAP1="tap-s1"
BOND="bond0"
PREF=49150

# MAC của 4 NIC lab. Giữ đồng bộ với lab-host.sh.
MACS=(
  52:54:00:5a:00:10   # attacker
  52:54:00:5a:00:20   # web
  52:54:00:5a:00:21   # db
  52:54:00:5a:00:53   # dns
)
# NIC tùy chọn: chỉ nhận nếu đã có (Scenario 6 thêm sshhost). Đồng bộ với ../s6/lab-host.sh.
OPTIONAL_MACS=(
  52:54:00:5a:00:30   # sshhost (Scenario 6)
)

[ "$(id -u)" -eq 0 ] || { echo "Cần chạy bằng sudo." >&2; exit 1; }

ifname_by_mac() { # mac -> tên interface, rỗng nếu không thấy
  ip -o link | awk -v m="$1" '{
    for (i = 1; i <= NF; i++) if (tolower($i) == m) { n = $2; sub(":", "", n); print n; exit }
  }'
}

find_ifaces() {
  IFACES=()
  local mac ifn
  for mac in "${MACS[@]}"; do
    ifn="$(ifname_by_mac "$mac")"
    if [ -z "$ifn" ]; then
      echo "Không thấy NIC có MAC $mac. Đã chạy './lab-host.sh up' chưa?" >&2
      return 1
    fi
    IFACES+=("$ifn")
  done
  for mac in "${OPTIONAL_MACS[@]}"; do
    ifn="$(ifname_by_mac "$mac")"
    [ -n "$ifn" ] && IFACES+=("$ifn")
  done
  return 0
}

cmd_up() {
  command -v tc >/dev/null || { echo "Thiếu lệnh tc (gói iproute-tc)." >&2; exit 1; }
  [ -d "/sys/class/net/$BOND" ] || { echo "Không có $BOND; Security Onion chưa cấu hình sniffing?" >&2; exit 1; }
  find_ifaces || exit 1

  echo "== 1/4 br-inline"
  ip link show "$BR" >/dev/null 2>&1 || ip link add "$BR" type bridge stp_state 0
  # Frame qua bridge không được đi qua iptables của VM (Security Onion chạy Docker).
  if [ -e /proc/sys/net/bridge/bridge-nf-call-iptables ]; then
    sysctl -qw net.bridge.bridge-nf-call-iptables=0
  fi
  local ifn
  for ifn in "${IFACES[@]}"; do
    command -v nmcli >/dev/null && nmcli device set "$ifn" managed no >/dev/null 2>&1 || true
    ip link set "$ifn" promisc on up
    ip link set "$ifn" master "$BR"
    echo "  $ifn -> $BR"
  done
  ip link set "$BR" up

  echo "== 2/4 cặp veth $TAP0/$TAP1"
  ip link show "$TAP0" >/dev/null 2>&1 || ip link add "$TAP0" type veth peer name "$TAP1"
  ip link set "$TAP0" up

  echo "== 3/4 mirror ingress -> $TAP0"
  for ifn in "${IFACES[@]}"; do
    tc qdisc show dev "$ifn" | grep -q clsact || tc qdisc add dev "$ifn" clsact
    tc filter del dev "$ifn" ingress pref "$PREF" 2>/dev/null || true
    tc filter add dev "$ifn" ingress pref "$PREF" matchall action mirred egress mirror dev "$TAP0"
  done

  echo "== 4/4 $TAP1 -> $BOND"
  if ! grep -q "$TAP1" "/proc/net/bonding/$BOND"; then
    ip link set "$TAP1" down
    ip link set "$TAP1" master "$BOND"
  fi
  ip link set "$TAP1" up

  cat <<EOF

Xong. Kiểm tra:
  cat /proc/net/bonding/$BOND            # phải thấy $TAP1 là slave
  sudo tcpdump -nn -i $BR -c 10 icmp     # rồi ping giữa hai container
  sudo tcpdump -nn -i $BOND -c 10 icmp   # cùng traffic phải xuất hiện ở đây
EOF
}

cmd_down() {
  find_ifaces || true
  local ifn
  ip link set "$TAP1" nomaster 2>/dev/null || true
  for ifn in "${IFACES[@]:-}"; do
    [ -n "$ifn" ] || continue
    tc filter del dev "$ifn" ingress pref "$PREF" 2>/dev/null || true
    ip link set "$ifn" nomaster 2>/dev/null || true
    ip link set "$ifn" promisc off 2>/dev/null || true
  done
  ip link del "$TAP0" 2>/dev/null || true
  ip link del "$BR" 2>/dev/null || true
  echo "Đã gỡ br-inline, mirror và $TAP0/$TAP1."
}

cmd_status() {
  echo "== cổng của $BR";     bridge link show master "$BR" 2>/dev/null | sed 's/^/  /' || true
  echo "== bond $BOND";       grep -E 'Slave Interface|MII Status' "/proc/net/bonding/$BOND" | sed 's/^/  /'
  find_ifaces || exit 1
  local ifn
  for ifn in "${IFACES[@]}"; do
    echo "== mirror $ifn"
    tc -s filter show dev "$ifn" ingress | grep -E 'mirred|Sent' | sed 's/^/  /'
  done
}

case "${1:-}" in
  up)     cmd_up ;;
  down)   cmd_down ;;
  status) cmd_status ;;
  *) echo "Dùng: sudo $0 up | down | status" >&2; exit 1 ;;
esac
