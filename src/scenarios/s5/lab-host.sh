#!/usr/bin/env bash
# ==============================================================================
# Scenario 5 — Network Visibility (inline). Phía HOST.
#
# Dựng: image, 4 container (attacker/web/db/dns), mỗi container một bridge
# riêng không IP (br-<tên>), mỗi bridge một NIC hot-plug vào VM Security Onion.
# Phía trong VM do lab-so.sh làm.
#
# Dùng:  ./lab-host.sh up | down | status
# Biến:  DOMAIN=rocky9  (tên domain libvirt của VM Security Onion)
# ==============================================================================
set -euo pipefail

DOMAIN="${DOMAIN:-rocky9}"
IMAGE="so-lab"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VIRSH="virsh -c qemu:///system"

# name ip vm_mac — MAC của NIC gắn vào VM. Giữ đồng bộ với lab-so.sh.
NODES=(
  "attacker 10.10.0.10 52:54:00:5a:00:10"
  "web      10.10.0.20 52:54:00:5a:00:20"
  "db       10.10.0.21 52:54:00:5a:00:21"
  "dns      10.10.0.53 52:54:00:5a:00:53"
)

each_node() { # each_node <hàm>: gọi hàm với name ip mac
  local fn=$1 node name ip mac
  for node in "${NODES[@]}"; do
    read -r name ip mac <<<"$node"
    "$fn" "$name" "$ip" "$mac"
  done
}

build_image() {
  if docker image inspect "$IMAGE" >/dev/null 2>&1; then
    echo "[image] $IMAGE đã có"
  else
    echo "[image] build $IMAGE"
    docker build -t "$IMAGE" "$HERE"
  fi
}

make_bridge() { # name
  local br="br-$1"
  if ! ip link show "$br" >/dev/null 2>&1; then
    sudo ip link add "$br" type bridge stp_state 0
  fi
  # Bridge không IP và không IPv6 để host không tự sinh traffic nhiễu.
  sudo sysctl -qw "net.ipv6.conf.$br.disable_ipv6=1"
  sudo ip link set "$br" up
  # Docker đặt FORWARD=DROP; khi br_netfilter nạp thì frame giữa hai cổng
  # cùng bridge cũng bị lọc. Mở riêng cho bridge của lab.
  if sudo iptables -nL DOCKER-USER >/dev/null 2>&1; then
    sudo iptables -C DOCKER-USER -i "$br" -o "$br" -j ACCEPT 2>/dev/null ||
      sudo iptables -I DOCKER-USER -i "$br" -o "$br" -j ACCEPT
  else
    echo "  cảnh báo: không có chain DOCKER-USER, bỏ qua mở iptables cho $br"
  fi
}

vm_nic_up() { # name ip mac
  if $VIRSH domiflist "$DOMAIN" | grep -qi "$3"; then
    echo "  (đã có NIC $3 trên $DOMAIN)"
    return
  fi
  $VIRSH attach-interface "$DOMAIN" bridge "br-$1" --model virtio --mac "$3" --live --config >/dev/null
  echo "  gắn NIC $3 -> br-$1"
}

run_containers() {
  local n
  for n in attacker web db dns; do docker rm -f "$n" >/dev/null 2>&1 || true; done

  # --network none: không có đường vòng qua Docker bridge, mọi traffic
  # dữ liệu chỉ đi qua veth gắn vào br-<tên> rồi xuyên qua Security Onion.
  docker run -d --name attacker --hostname attacker --network none \
    "$IMAGE" sleep infinity >/dev/null

  docker run -d --name web --hostname web --network none \
    -v "$HERE/web/default.conf:/etc/nginx/http.d/default.conf:ro" \
    -v "$HERE/web/index.html:/usr/share/nginx/html/index.html:ro" \
    "$IMAGE" sh -c 'mkdir -p /run/nginx && exec nginx -g "daemon off;"' >/dev/null

  # "Database" giả: chỉ nghe cổng 3306 và trả một dòng banner, đủ để sinh kết nối TCP.
  docker run -d --name db --hostname db --network none \
    "$IMAGE" sh -c 'while true; do echo SO-LAB-DB-READY | nc -l 3306; done' >/dev/null

  docker run -d --name dns --hostname dns --network none \
    -v "$HERE/dns/dnsmasq.conf:/etc/dnsmasq.conf:ro" \
    "$IMAGE" dnsmasq --conf-file=/etc/dnsmasq.conf >/dev/null
}

attach() { # name ip mac — nối container vào br-<tên> bằng một cặp veth
  local c=$1 ip=$2 pid
  if ip link show "h-$c" >/dev/null 2>&1; then
    echo "  (đã gắn veth cho $c)"
    return
  fi
  pid=$(docker inspect -f '{{.State.Pid}}' "$c")
  sudo ip link add "h-$c" type veth peer name "p-$c"
  sudo ip link set "p-$c" netns "$pid"
  sudo nsenter -t "$pid" -n ip link set "p-$c" name eth1
  sudo nsenter -t "$pid" -n ip addr add "$ip/24" dev eth1
  sudo nsenter -t "$pid" -n ip link set eth1 up
  # Tắt TX checksum offload: veth để checksum "partial", gói tới sensor qua
  # mirror sẽ mang checksum sai, Zeek bỏ qua (bad_TCP/UDP_checksum) và không
  # sinh zeek.dns / zeek.http. Tính checksum đầy đủ ngay tại container.
  sudo nsenter -t "$pid" -n ethtool -K eth1 tx off >/dev/null
  sudo sysctl -qw "net.ipv6.conf.h-$c.disable_ipv6=1"
  sudo ip link set "h-$c" master "br-$c" up
  echo "  $c: eth1 $ip/24 <-> h-$c <-> br-$c"
}

teardown_node() { # name ip mac
  local c=$1 mac=$3
  $VIRSH detach-interface "$DOMAIN" bridge --mac "$mac" --live --config >/dev/null 2>&1 || true
  docker rm -f "$c" >/dev/null 2>&1 || true
  sudo ip link del "h-$c" 2>/dev/null || true
  sudo iptables -D DOCKER-USER -i "br-$c" -o "br-$c" -j ACCEPT 2>/dev/null || true
  sudo ip link del "br-$c" 2>/dev/null || true
  echo "  đã dọn $c"
}

cmd_up() {
  echo "== 1/5 image";            build_image
  echo "== 2/5 bridge trên host"; each_node make_bridge
  echo "== 3/5 NIC cho VM $DOMAIN"; each_node vm_nic_up
  echo "== 4/5 containers";       run_containers
  echo "== 5/5 gắn veth";         each_node attach
  cat <<EOF

Xong phần host. Tiếp theo, trong VM Security Onion chạy: sudo ./lab-so.sh up
Sau đó kiểm tra bằng: ./generate-traffic.sh
EOF
}

cmd_down() {
  echo "== dọn lab (host)"
  each_node teardown_node
  echo "Nhớ chạy 'sudo ./lab-so.sh down' trong VM Security Onion."
}

cmd_status() {
  echo "== containers";  docker ps --filter name='^(attacker|web|db|dns)$' --format '  {{.Names}}\t{{.Status}}'
  echo "== bridge/veth"; ip -br link | grep -E '^(br-(attacker|web|db|dns)|h-)' | sed 's/^/  /' || true
  echo "== NIC của $DOMAIN"; $VIRSH domiflist "$DOMAIN" | sed 's/^/  /'
}

case "${1:-}" in
  up)     cmd_up ;;
  down)   cmd_down ;;
  status) cmd_status ;;
  *) echo "Dùng: $0 up | down | status" >&2; exit 1 ;;
esac
