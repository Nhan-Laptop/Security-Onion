#!/bin/bash
# Truy van kiem chung Kich ban 2 — chay tren Security Onion
# Dung: PW=<mat_khau_sudo> bash s2-queries.sh
PW="${PW:-}"
s() { echo "$PW" | sudo -S -p '' "$@"; }

echo "== 1. Alert SSH cua Suricata =="
s so-elasticsearch-query '.ds-logs-suricata.alerts-so-*/_search' -d '{"size":5,"query":{"bool":{"filter":[{"term":{"destination.ip":"192.168.100.188"}},{"range":{"@timestamp":{"gte":"now-24h"}}}],"should":[{"wildcard":{"rule.name":"*SSH*"}}],"minimum_should_match":1}},"sort":[{"@timestamp":"desc"}]}' 2>/dev/null \
  | jq -r '.hits.total.value as $t | "total=\($t)", (.hits.hits[]?._source | "  \(.["@timestamp"])  sid=\(.rule.uuid)  \(.rule.name)")'

echo
echo "== 2. Metadata phien SSH (Zeek) =="
s so-elasticsearch-query '.ds-logs-zeek-so-*/_search' -d '{"size":0,"query":{"bool":{"filter":[{"term":{"event.dataset":"zeek.ssh"}},{"term":{"destination.ip":"192.168.100.188"}},{"range":{"@timestamp":{"gte":"now-24h"}}}]}},"aggs":{"src":{"terms":{"field":"source.ip"}}}}' 2>/dev/null \
  | jq -r '"  total sessions: \(.hits.total.value)", (.aggregations.src.buckets[]? | "  source \(.key): \(.doc_count)")'

echo
echo "== 3. Pcap: chi thay banner, khong thay mat khau =="
F=$(s bash -c 'ls -t /nsm/suripcap/1/* 2>/dev/null | head -1')
s bash -c "printf '  file: '; basename '$F'"
s bash -c "printf '  packets: '; tcpdump -nn -r '$F' 'tcp port 22 and host 192.168.100.188' 2>/dev/null | wc -l"
s bash -c "printf '  password strings: '; tcpdump -nn -r '$F' -A 'tcp port 22 and host 192.168.100.188' 2>/dev/null | grep -c -aiE 'password|123456|letmein'"
