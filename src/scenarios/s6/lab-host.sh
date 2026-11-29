#!/usr/bin/env bash
# ==============================================================================
# Scenario 6 — Host Visibility. Phía HOST.
#
# Thêm node thứ 5, container `sshhost` (10.10.0.30), vào lab của Scenario 5:
#   - eth1: đường DỮ LIỆU. br-sshhost -> NIC hot-plug của VM Security Onion
#           (MAC ...:30) -> br-inline, nên SSH tới sshhost đi xuyên sensor.
#   - eth2: đường QUẢN LÝ. veth gắn virbr0 (192.168.122.30) để Elastic Agent nói
#           chuyện với Fleet trên Security Onion. KHÔNG qua sensor, nên traffic
#           của agent không lẫn vào network view.
#
# Cần Scenario 5 đang chạy (./lab-host.sh up và sudo ./lab-so.sh up của s5).
#
# Dùng:  ./lab-host.sh up | down | status
# Biến:  DOMAIN=securityonion  (tên domain libvirt của VM Security Onion)
# ==============================================================================
set -euo pipefail

DOMAIN="${DOMAIN:-rocky9}"
IMAGE="so-lab-ssh"
NAME="sshhost"
DATA_IP="10.10.0.30"
MGMT_IP="192.168.122.30"
MGMT_BR="virbr0"
# MAC của NIC gắn vào VM. Giữ đồng bộ với MACS trong ../s5/lab-so.sh.
VM_MAC="52:54:00:5a:00:30"

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
KEYS="$HERE/.keys"
VIRSH="virsh -c qemu:///system"

build_image() {
  if docker image inspect "$IMAGE" >/dev/null 2>&1; then
    echo "[image] $IMAGE đã có"
  else
    echo "[image] build $IMAGE (--network host: Docker bridge của host có thể không ra Internet)"
    docker build --network host -t "$IMAGE" "$HERE"
  fi
}

make_keys() { # khóa ed25519 cho attacker -> demo@sshhost, không mật khẩu, chỉ dùng trong lab
  mkdir -p "$KEYS"
  if [ ! -f "$KEYS/id_ed25519" ]; then
    ssh-keygen -q -t ed25519 -N '' -C 'so-lab-attacker' -f "$KEYS/id_ed25519"
    echo "  tạo khóa mới trong $KEYS"
  fi
  cp "$KEYS/id_ed25519.pub" "$KEYS/authorized_keys"
  chmod 644 "$KEYS/authorized_keys"
}

make_bridge() {
  local br="br-$NAME"
  ip link show "$br" >/dev/null 2>&1 || sudo ip link add "$br" type bridge stp_state 0
  sudo sysctl -qw "net.ipv6.conf.$br.disable_ipv6=1"
  sudo ip link set "$br" up
  # Docker đặt FORWARD=DROP; khi br_netfilter nạp thì frame cùng bridge cũng bị lọc.
  if sudo iptables -nL DOCKER-USER >/dev/null 2>&1; then
    local b
    for b in "$br" "$MGMT_BR"; do
      sudo iptables -C DOCKER-USER -i "$b" -o "$b" -j ACCEPT 2>/dev/null ||
        sudo iptables -I DOCKER-USER -i "$b" -o "$b" -j ACCEPT
    done
  else
    echo "  cảnh báo: không có chain DOCKER-USER, bỏ qua mở iptables"
  fi
}

vm_nic_up() {
  if $VIRSH domiflist "$DOMAIN" | grep -qi "$VM_MAC"; then
    echo "  (đã có NIC $VM_MAC trên $DOMAIN)"
    return
  fi
  $VIRSH attach-interface "$DOMAIN" bridge "br-$NAME" --model virtio --mac "$VM_MAC" --live --config >/dev/null
  echo "  gắn NIC $VM_MAC -> br-$NAME"
}

run_container() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  # --network none: không có đường vòng qua Docker bridge.
  # rsyslogd ghi /var/log/auth.log; sshd chạy nền không -e để log đi qua syslog.
  docker run -d --name "$NAME" --hostname "$NAME" --network none \
    -v "$KEYS/authorized_keys:/etc/ssh/authorized_keys/demo:ro" \
    "$IMAGE" sh -c 'rsyslogd; mkdir -p /run/sshd; exec /usr/sbin/sshd -D' >/dev/null
  # Khóa riêng cho attacker (container của Scenario 5).
  docker exec attacker sh -c 'mkdir -p /root/.ssh && chmod 700 /root/.ssh'
  docker cp "$KEYS/id_ed25519" attacker:/root/.ssh/id_ed25519
  docker exec attacker chmod 600 /root/.ssh/id_ed25519
}

attach() {
  local pid
  if ip link show "h-$NAME" >/dev/null 2>&1; then
    echo "  (đã gắn veth cho $NAME)"
    return
  fi
  pid=$(docker inspect -f '{{.State.Pid}}' "$NAME")

  # eth1: dữ liệu -> br-sshhost. Tắt TX checksum offload để gói tới sensor
  # qua mirror có checksum đúng (bài học của Scenario 5).
  sudo ip link add "h-$NAME" type veth peer name "p-$NAME"
  sudo ip link set "p-$NAME" netns "$pid"
  sudo nsenter -t "$pid" -n ip link set "p-$NAME" name eth1
  sudo nsenter -t "$pid" -n ip addr add "$DATA_IP/24" dev eth1
  sudo nsenter -t "$pid" -n ip link set eth1 up
  sudo nsenter -t "$pid" -n ethtool -K eth1 tx off >/dev/null
  sudo sysctl -qw "net.ipv6.conf.h-$NAME.disable_ipv6=1"
  sudo ip link set "h-$NAME" master "br-$NAME" up
  echo "  eth1 $DATA_IP/24 <-> h-$NAME <-> br-$NAME (đường dữ liệu)"

  # eth2: quản lý -> virbr0. Không có default route; chỉ tới được 192.168.122.0/24.
  sudo ip link add "m-$NAME" type veth peer name "q-$NAME"
  sudo ip link set "q-$NAME" netns "$pid"
  sudo nsenter -t "$pid" -n ip link set "q-$NAME" name eth2
  sudo nsenter -t "$pid" -n ip addr add "$MGMT_IP/24" dev eth2
  sudo nsenter -t "$pid" -n ip link set eth2 up
  sudo nsenter -t "$pid" -n ethtool -K eth2 tx off >/dev/null
  sudo sysctl -qw "net.ipv6.conf.m-$NAME.disable_ipv6=1"
  sudo ip link set "m-$NAME" master "$MGMT_BR" up
  echo "  eth2 $MGMT_IP/24 <-> m-$NAME <-> $MGMT_BR (đường quản lý, tới Fleet)"
}

cmd_up() {
  echo "== 1/6 image";              build_image
  echo "== 2/6 khóa SSH";           make_keys
  echo "== 3/6 bridge trên host";   make_bridge
  echo "== 4/6 NIC cho VM $DOMAIN"; vm_nic_up
  echo "== 5/6 container";          run_container
  echo "== 6/6 gắn veth";           attach
  cat <<EOF2

Xong phần host. Tiếp theo:
  - Trong VM Security Onion: sudo ./lab-so.sh up   (bản s5 đã nhận NIC ...:30)
  - Cài agent:               ./lab-agent.sh enroll
  - Thử một phiên SSH:       ./simulate-session.sh
EOF2
}

cmd_down() {
  echo "== dọn sshhost"
  $VIRSH detach-interface "$DOMAIN" bridge --mac "$VM_MAC" --live --config >/dev/null 2>&1 || true
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  sudo ip link del "h-$NAME" 2>/dev/null || true
  sudo ip link del "m-$NAME" 2>/dev/null || true
  sudo iptables -D DOCKER-USER -i "br-$NAME" -o "br-$NAME" -j ACCEPT 2>/dev/null || true
  sudo iptables -D DOCKER-USER -i "$MGMT_BR" -o "$MGMT_BR" -j ACCEPT 2>/dev/null || true
  sudo ip link del "br-$NAME" 2>/dev/null || true
  echo "Nhớ chạy 'sudo ./lab-so.sh up' (hoặc down) trong VM để cập nhật br-inline."
}

cmd_status() {
  echo "== container"; docker ps --filter "name=^${NAME}\$" --format '  {{.Names}}\t{{.Status}}'
  echo "== địa chỉ trong container"
  docker exec "$NAME" ip -br addr 2>/dev/null | sed 's/^/  /' || echo "  (container chưa chạy)"
  echo "== veth/bridge"; ip -br link | grep -E "^(br-$NAME|h-$NAME|m-$NAME)" | sed 's/^/  /' || true
  echo "== NIC của $DOMAIN"; $VIRSH domiflist "$DOMAIN" | grep -i "$VM_MAC" | sed 's/^/  /' || echo "  (chưa có NIC $VM_MAC)"
  echo "== sshd / agent"
  docker exec "$NAME" sh -c 'pgrep -a sshd | head -1; pgrep -a elastic-agent | head -1' 2>/dev/null | sed 's/^/  /' || true
}

case "${1:-}" in
  up)     cmd_up ;;
  down)   cmd_down ;;
  status) cmd_status ;;
  *) echo "Dùng: $0 up | down | status" >&2; exit 1 ;;
esac
