#!/bin/bash
# Truy van kiem chung Kich ban 3 — chay tren Security Onion
# Dung: PW=<mat_khau_sudo> bash s3-queries.sh
PW="${PW:-}"
s() { echo "$PW" | sudo -S -p '' "$@"; }

echo "== Alert theo dich 192.168.100.188 (severity >= medium) =="
s so-elasticsearch-query '.ds-logs-suricata.alerts-so-*/_search' -d '{"size":0,"query":{"bool":{"filter":[{"term":{"destination.ip":"192.168.100.188"}},{"range":{"@timestamp":{"gte":"now-24h"}}},{"terms":{"event.severity_label":["medium","high","critical"]}}]}},"aggs":{"rules":{"terms":{"field":"rule.name","size":10}}}}' 2>/dev/null \
  | jq -r '"  total: \(.hits.total.value)", (.aggregations.rules.buckets[]? | "  \(.doc_count)x  \(.key)")'

echo
echo "== Mot alert Log4j day du (co request goc) =="
s so-elasticsearch-query '.ds-logs-suricata.alerts-so-*/_search' -d '{"size":1,"query":{"bool":{"filter":[{"wildcard":{"rule.name":"*log4j*"}},{"range":{"@timestamp":{"gte":"now-24h"}}}]}},"sort":[{"@timestamp":"desc"}]}' 2>/dev/null \
  | jq -r '.hits.hits[0]._source | "  sid=\(.rule.uuid)  severity=\(.event.severity_label)  category=\(.rule.category)", "  request:", "  \(.network.data.decoded)"'

echo
echo "== Payload trong pcap =="
F=$(s bash -c 'ls -t /nsm/suripcap/1/* 2>/dev/null | head -1')
s bash -c "tcpdump -nn -r '$F' -A 'tcp port 80 and host 192.168.100.188' 2>/dev/null | grep -a -m1 -A3 'jndi'"
