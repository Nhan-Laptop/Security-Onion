#!/usr/bin/env bash
# ==============================================================================
# Scenario 6 — một phiên SSH THÀNH CÔNG từ attacker tới sshhost, kèm vài lệnh vô hại.
# Network view chỉ thấy kết nối cổng 22 (đã mã hóa); host view thấy user, nguồn,
# kết quả đăng nhập và tiến trình. Marker: SO-LAB-S6.
#
# Dùng:  ./simulate-session.sh
# ==============================================================================
set -uo pipefail

echo "[$(date -Is)] START phiên SSH attacker (10.10.0.10) -> demo@sshhost (10.10.0.30)"

# Phiên giữ mở ~25 giây để system.process (lấy mẫu định kỳ) kịp bắt tiến trình.
docker exec attacker ssh -i /root/.ssh/id_ed25519 \
  -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR \
  demo@10.10.0.30 '
    echo "SO-LAB-S6 session as $(whoami) on $(hostname)"
    id
    uname -sr
    head -n 3 /etc/passwd
    ss -tln
    touch /tmp/SO-LAB-S6
    (nohup sleep 601 >/dev/null 2>&1 &)
    sleep 25
  ' 2>&1 | sed 's/^/    /'

echo "[$(date -Is)] END"
