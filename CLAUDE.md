# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

A university project (UIT NT204, group 10) that demonstrates **Security Onion 3.3** (Suricata, Zeek, PCAP, Elastic Agent/Fleet, SOC console) as an IDS/NSM platform. It is **documentation plus lab scripts**, not an application: there is no build system, test suite, or linter. Content is written in **Vietnamese** — keep new docs/comments in Vietnamese and match the existing tone (ATT&CK mapping, "câu hỏi cần trả lời", Hunt queries, evidence checklists).

Contributors are credited in the top-level `Readme.md` (Nhan_laptop, Lvy-H, Supershy). Supershy's scenario docs target VMware; Nhan's target KVM/libvirt + Docker.

## Layout

- `Readme.md` — the main report: Security Onion overview, tech stack, architecture (inline vs out-of-band), the 7-scenario list, ATT&CK/data-source summary table, and the first out-of-band run (Appendix A, `tc mirred` on libvirt `vnet*` taps).
- `src/scenarios/s1|s2|s4|s5|s6/` — one directory per scenario, each with a `readme.md` (full walkthrough, SOC/Hunt queries, evidence checklist). Scenarios 3 and 7 are described only in `Readme.md`; they have no directory yet.
- `assets/` — diagrams referenced by `Readme.md`.
- `Security-Onion-IDS-Project-refer-project/` — an untracked copy of a reference project from another group. Treat it as read-only reference material, not part of this project.
- `.gitignore` excludes `*.pcap`, `*.log`, `*.iso`, `*.mp4`, `*.pptx`, `*.docx`, `*.pdf`, `*.xlsx` (although some are present in the tree).

Two files that `Readme.md` links to — `scenarios_step_by_step.md` and `scenarios_report.md` — are **deleted in the working tree** (they still exist in git history, and `Readme.md` itself says the step-by-step file describes an outdated two-segment `br-ext`/`br-int` design). Do not assume they exist; either restore or fix the links if touching those sections.

## Two lab architectures (the key thing to understand)

1. **Inline, containers (primary design; Scenario 5, planned for 1–7).** Only Security Onion (and Windows in S4) is a VM. Each container gets its **own** zero-IP host bridge `br-<name>` with a veth from the container and one hot-plugged virtio NIC of the SO VM. Inside the VM all those NICs are enslaved into `br-inline` (L2, no IP), so SO acts as a switch and every frame between any two containers passes through it. A `tc mirred` filter on each NIC's **ingress only** (egress would double-count) copies frames to veth `tap-s0`; its peer `tap-s1` is added to `bond0`, the sniffing interface read by Suricata/Zeek/PCAP. All containers share `10.10.0.0/24`; SO management stays on `192.168.122.10` (`enp1s0`), separate from the data path. Containers run with `--network none` so nothing bypasses the sensor via the Docker bridge. "Inline" means **in-path, still IDS** (alert, not drop) — SO has no official IPS mode. Putting two containers on the *same* `br-<name>` deliberately makes them invisible to the sensor (control experiment).
2. **Out-of-band (S1, and VMware S2/S4).** SO sniffs a mirror/promiscuous vSwitch. KVM: `tc filter ... matchall action mirred egress mirror dev <so-sniff-tap>` from the target's `vnet*` tap. VMware: `VMnet2` promiscuous → sniff NIC.

Keep IP/MAC assignments consistent across files: `10.10.0.10` attacker, `.20` web, `.21` db, `.53` dns, `.30` sshhost, `.40` canary, `.50` Windows; NIC MACs `52:54:00:5a:00:{10,20,21,53}`. The MAC list is duplicated in `lab-host.sh` and `lab-so.sh` and **must stay in sync**; `lab-so.sh` finds NICs by MAC, never by `enpXsY` name.

## Scenario 5 commands (`src/scenarios/s5/`)

Requires a running SO VM (libvirt domain `rocky9`, override with `DOMAIN=`), Docker, and sudo for `ip`/`iptables`/`nsenter`. Do not run these against a machine that is not the lab host — they add bridges, iptables rules and NICs.

```bash
./lab-host.sh up|down|status        # on the host: image, br-* bridges, hot-plug NICs, containers, veths
sudo ./lab-so.sh up|down|status     # inside the SO VM: br-inline, tc mirror, tap-s0/s1, bond0 (not reboot-persistent; re-run after reboot)
./generate-traffic.sh [icmp|tcp|dns|http]   # harmless traffic with SO-LAB markers
```

Both lab scripts are idempotent (safe to re-run). `local.rules` holds three Suricata rules (SID 1000501–1000503) that match only `SO-LAB-*` markers; they are added by hand via SOC → Detections, not deployed by script. One `so-lab` alpine image serves all four containers; role is set by the `docker run` command in `lab-host.sh`.

Other scenario scripts (`s2/auth_attack_simulation.sh`, `s4/endpoint_simulation.{sh,ps1}`) are standalone traffic/event generators meant to run on the attacker/endpoint VM, not on the dev machine.

## Scenario 6 commands (`src/scenarios/s6/`)

Builds on the S5 lab (needs `br-inline`, the `attacker` container and `sudo ./lab-so.sh up` in the VM). Adds container `sshhost` (`10.10.0.30`, NIC MAC `52:54:00:5a:00:30`) with two NICs: `eth1` on the data path through the sensor, `eth2` on `virbr0` (`192.168.122.30`) so the Elastic Agent reaches Fleet without crossing the sensor.

```bash
DOMAIN=securityonion ./lab-host.sh up|down|status   # host: so-lab-ssh image, br-sshhost, NIC, sshhost, two veths
./lab-agent.sh fetch|enroll|status|stop|start      # agent 9.4.8 from SO (/nsm/elastic-fleet/artifacts) in `container` mode, no systemd
./simulate-session.sh                              # one successful key-based SSH session, marker SO-LAB-S6
```

The `sshhost` image must be **Ubuntu**, not Debian 12/13: SO's System policy treats those as journald hosts and skips `/var/log/auth.log`. `.keys/` and `.agent/` (keys, agent tarball, enrollment token) are git-ignored — never commit them. The MAC `…:30` is an optional entry in `s5/lab-so.sh`; keep it in sync with `s6/lab-host.sh`. `slide/` rebuilds `s6-slide.pptx` from `evidence/`; `poc.md` and `transcripts.md` are for re-recording.

## Conventions when editing scenarios

- Each scenario readme keeps a **verified vs. not-yet-verified** section; only claim something works (e.g. `zeek.dns`, Suricata alert, PCAP pivot, fail-closed) when there is evidence, and record the date. Update that section when verifying something.
- Hunt queries use Security Onion 3.3 field names (`event.dataset:"zeek.conn"`, `source.ip`, `destination.port`); the default Hunt query only shows Elastic Agent logs, so scenario docs tell readers to override it.
- SO 3.3 firewall: use `so-firewall includehost <hostgroup> <CIDR> --apply` (the old `so-allow` is gone). Lab agent installs use `--insecure` due to self-signed certs.
- Traffic generators must stay non-destructive and use identifiable markers (`SO-LAB-*`) so rules and Hunt queries match only lab activity.
