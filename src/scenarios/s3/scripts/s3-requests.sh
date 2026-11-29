#!/bin/bash
# Bon nhom request do quet cho Kich ban 3 — chay tren Kali
# Dung: bash s3-requests.sh [IP_muc_tieu]
T="${1:-192.168.100.188}"

echo "[1] Path traversal"
curl -s -o /dev/null -w "  /etc/passwd -> %{http_code}\n" --path-as-is "http://$T/../../../../etc/passwd"

echo "[2] File nhay cam"
for p in /.env /.git/config /phpinfo.php; do
  curl -s -o /dev/null -w "  $p -> %{http_code}\n" "http://$T$p"
done

echo "[3] User-Agent sqlmap"
curl -s -o /dev/null -w "  /?id=1 -> %{http_code}\n" -A "sqlmap/1.7.2#stable" "http://$T/?id=1"

echo "[4] Payload JNDI Log4j (header + URI)"
curl -s -o /dev/null -w "  /?x=jndi -> %{http_code}\n" \
  -A '${jndi:ldap://127.0.0.1:1389/a}' \
  "http://$T/?x=${jndi:ldap://127.0.0.1:1389/a}"
