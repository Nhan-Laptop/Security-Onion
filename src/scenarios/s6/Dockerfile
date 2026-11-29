# Image của container sshhost (Scenario 6): máy "có agent".
# Dùng Ubuntu 22.04 (glibc) vì Elastic Agent không chạy trên alpine (musl).
# KHÔNG dùng Debian 12/13: policy System của Security Onion coi chúng là máy dùng
# journald và bỏ qua /var/log/auth.log, mà container không có journald nên mất dữ liệu.
# Có sshd + rsyslog để sshd ghi /var/log/auth.log — nguồn của dataset system.auth.
FROM ubuntu:22.04
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      openssh-server rsyslog procps iproute2 iputils-ping curl ca-certificates tar \
 && rm -rf /var/lib/apt/lists/* \
 && ssh-keygen -A \
 && mkdir -p /run/sshd \
 && useradd -m -s /bin/bash demo \
 && usermod -p '*' demo \
 && sed -i 's/^module(load="imklog".*$/# imklog tắt: container không có kernel log/' /etc/rsyslog.conf
COPY sshd_config /etc/ssh/sshd_config
CMD ["sleep", "infinity"]
