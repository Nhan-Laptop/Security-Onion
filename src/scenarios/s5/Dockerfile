# Image dùng chung cho cả 4 container của Scenario 5 (attacker, web, db, dns); openssh-client để attacker SSH vào sshhost của Scenario 6.
# Nhỏ (~40MB); vai trò của từng container do lệnh chạy quyết định, xem lab-host.sh.
FROM alpine:3.20
RUN apk add --no-cache bash curl iputils bind-tools netcat-openbsd nmap nginx dnsmasq tcpdump openssh-client
CMD ["sleep", "infinity"]
