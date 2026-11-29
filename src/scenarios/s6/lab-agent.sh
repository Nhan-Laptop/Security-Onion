#!/usr/bin/env bash
# ==============================================================================
# Scenario 6 — Elastic Agent trong container sshhost.
#
# Container không có systemd nên không dùng `elastic-agent install`; chạy agent
# ở chế độ `container` (tự enroll vào Fleet rồi chạy nền). Bản agent là bản
# Security Onion đã có sẵn (/nsm/elastic-fleet/artifacts), không cần Internet.
# Token enroll thuộc policy `endpoints-initial`, lưu trong .agent/ (git bỏ qua).
#
# Dùng:  ./lab-agent.sh fetch | enroll | status | stop | start
#   fetch   chép bộ cài + token từ VM Security Onion về .agent/ (hỏi mật khẩu sudo của VM)
#   enroll  chép agent vào sshhost, enroll vào Fleet và chạy
#   stop    dừng agent (thí nghiệm đối chứng: host view biến mất)
#   start   chạy lại agent đã enroll
# Biến:  SO_HOST=192.168.122.10  SO_USER=nhan
# ==============================================================================
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AGENT_DIR="$HERE/.agent"
SO_HOST="${SO_HOST:-192.168.122.10}"
SO_USER="${SO_USER:-nhan}"
NAME="sshhost"
FLEET_URL="https://$SO_HOST:8220"
# Phiên bản agent do Security Onion cung cấp (xem /nsm/elastic-fleet/artifacts).
AGENT_VER="${AGENT_VER:-9.4.8}"
TARBALL="elastic-agent-$AGENT_VER-linux-x86_64.tar.gz"
AGENT_HOME="/opt/elastic-agent-$AGENT_VER-linux-x86_64"
STATE="/opt/agent-state"

need_container() { docker ps --format '{{.Names}}' | grep -qx "$NAME" || { echo "Container $NAME chưa chạy: ./lab-host.sh up" >&2; exit 1; }; }

cmd_fetch() {
  mkdir -p "$AGENT_DIR"; chmod 700 "$AGENT_DIR"
  echo "== trích bản agent Linux và token enroll trên VM (sẽ hỏi mật khẩu sudo của VM)"
  ssh -t "$SO_USER@$SO_HOST" "sudo bash -c '
    set -e
    rm -rf /nsm/s6-agent; mkdir -p /nsm/s6-agent
    tar -xzf /nsm/elastic-fleet/artifacts/elastic-agent_SO-$AGENT_VER.tar.gz -C /nsm/s6-agent \
        --wildcards \"*linux-x86_64.tar.gz\" \"*linux-x86_64.tar.gz.sha512\"
    . /usr/sbin/so-common; . /usr/sbin/so-elastic-fleet-common
    elastic_fleet_active_enrollment_token endpoints-initial > /nsm/s6-agent/token
    chmod 644 /nsm/s6-agent/*
  '"
  scp -q "$SO_USER@$SO_HOST:/nsm/s6-agent/$TARBALL" "$SO_USER@$SO_HOST:/nsm/s6-agent/$TARBALL.sha512" \
        "$SO_USER@$SO_HOST:/nsm/s6-agent/token" "$AGENT_DIR/"
  chmod 600 "$AGENT_DIR/token"
  ( cd "$AGENT_DIR" && sha512sum -c "$TARBALL.sha512" )
  ssh "$SO_USER@$SO_HOST" 'rm -rf /nsm/s6-agent' 2>/dev/null || echo "  (xóa /nsm/s6-agent trên VM bằng: sudo rm -rf /nsm/s6-agent)"
}

run_agent() {
  # Token đi qua file env (chmod 600), không nằm trên dòng lệnh.
  umask 077
  {
    echo FLEET_ENROLL=1
    echo "FLEET_URL=$FLEET_URL"
    echo FLEET_INSECURE=1   # chứng chỉ tự ký trong lab
    echo "FLEET_ENROLLMENT_TOKEN=$(cat "$AGENT_DIR/token")"
    echo "STATE_PATH=$STATE"
    echo "CONFIG_PATH=$STATE"
  } > "$AGENT_DIR/env"
  docker exec -d --env-file "$AGENT_DIR/env" "$NAME" sh -c \
    "cd $AGENT_HOME && exec ./elastic-agent container > /var/log/elastic-agent-container.log 2>&1"
}

cmd_enroll() {
  need_container
  [ -f "$AGENT_DIR/$TARBALL" ] && [ -f "$AGENT_DIR/token" ] || { echo "Thiếu bộ cài hoặc token: chạy ./lab-agent.sh fetch" >&2; exit 1; }
  echo "== kiểm tra sshhost tới được Fleet ($FLEET_URL) qua đường quản lý"
  docker exec "$NAME" curl -sk -m 5 -o /dev/null -w '  /api/status -> HTTP %{http_code}\n' "$FLEET_URL/api/status"
  if ! docker exec "$NAME" test -x "$AGENT_HOME/elastic-agent"; then
    echo "== chép agent vào $NAME"
    docker cp "$AGENT_DIR/$TARBALL" "$NAME:/opt/"
    docker exec "$NAME" sh -c "cd /opt && tar xzf $TARBALL && rm $TARBALL"
  fi
  if docker exec "$NAME" pgrep -x elastic-agent >/dev/null 2>&1; then
    echo "agent đang chạy"
  else
    echo "== enroll và chạy agent"; run_agent
  fi
  echo "Chờ ~1 phút rồi xem SOC → Hunt: event.dataset:\"system.auth\" hoặc ./lab-agent.sh status"
}

cmd_status() {
  need_container
  echo "== tiến trình agent"; docker exec "$NAME" sh -c 'pgrep -a elastic-agent | cut -c1-100' || echo "  (không chạy)"
  echo "== thành phần đã khởi tạo (từ log)"
  docker exec "$NAME" sh -c "grep -o '\"component.id\":\"[^\"]*\"' $STATE/data/logs/*.ndjson 2>/dev/null | sort | uniq -c" || true
  echo "== kiểm tra Fleet: SOC → Fleet → Agents (hoặc trong VM: sudo so-elastic-agent-status)"
}

cmd_stop() {
  need_container
  docker exec "$NAME" pkill -x elastic-agent || true
  docker exec "$NAME" sh -c 'pkill -f "elastic-agent-.*/components" || true'
  echo "Agent đã dừng. sshd vẫn chạy: SSH tới sshhost vẫn được, nhưng không còn host view."
}

cmd_start() {
  need_container
  [ -f "$AGENT_DIR/env" ] || { echo "Chưa enroll lần nào: ./lab-agent.sh enroll" >&2; exit 1; }
  run_agent
  echo "Đã chạy lại agent."
}

case "${1:-}" in
  fetch)  cmd_fetch ;;
  enroll) cmd_enroll ;;
  status) cmd_status ;;
  stop)   cmd_stop ;;
  start)  cmd_start ;;
  *) echo "Dùng: $0 fetch | enroll | status | stop | start" >&2; exit 1 ;;
esac
