#!/bin/bash
# Truy van kiem chung Kich ban 4 — chay tren Security Onion
# Dung: PW=<mat_khau_sudo> bash s4-queries.sh
PW="${PW:-}"
s() { echo "$PW" | sudo -S -p '' "$@"; }

echo "== 1. Agent Windows trong Fleet =="
s so-elasticsearch-query '.fleet-agents/_search' -d '{"size":20,"sort":[{"last_checkin":"desc"}]}' 2>/dev/null \
  | jq -r '.hits.hits[]?._source | select((.local_metadata.host.hostname//"")|startswith("DESKTOP")) | "  host=\(.local_metadata.host.hostname)  ver=\(.agent.version)  policy=\(.policy_id)  checkin=\(.last_checkin)"'

echo
echo "== 2. Sysmon Event ID 1 cua lenh marker =="
s so-elasticsearch-query '.ds-logs-windows.sysmon_operational-*/_search' -d '{"size":1,"query":{"wildcard":{"process.command_line":"*SO-LAB*"}},"sort":[{"@timestamp":"desc"}],"_source":["@timestamp","winlog.computer_name","user.name","process.name","process.command_line","process.parent.name","process.hash.sha256"]}' 2>/dev/null \
  | jq -r '.hits.hits[]?._source | "  time=\(.["@timestamp"])  computer=\(.["winlog"].computer_name)  user=\(.user.name)", "  image=\(.process.name)  parent=\(.process.parent.name)", "  cmd=\(.process.command_line)", "  sha256=\(.process.hash.sha256)"'

echo
echo "== 3. Alert cua Elastic Defend tren cung may =="
s so-elasticsearch-query '.ds-logs-endpoint.alerts-*/_search' -d '{"size":3,"sort":[{"@timestamp":"desc"}],"_source":["@timestamp","host.name","user.name","rule.name","rule.severity","message","event.action","process.name"]}' 2>/dev/null \
  | jq -r '.hits.total.value as $t | "  total alerts: \($t)", (.hits.hits[]?._source | "  ---", "  time=\(.["@timestamp"])  host=\(.host.name)  user=\(.user.name)", "  rule=\(.rule.name)", "  message=\(.message)")'

echo
echo "== 4. So sanh: process event cua Defend =="
s so-elasticsearch-query '.ds-logs-endpoint.events.process-*/_search' -d '{"size":0,"query":{"range":{"@timestamp":{"gte":"now-24h"}}},"aggs":{"h":{"terms":{"field":"host.name","size":5}}}}' 2>/dev/null \
  | jq -r '.aggregations.h.buckets[]? | "  \(.key): \(.doc_count) process event"'
