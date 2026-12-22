#!/usr/bin/env bash
# Read-only EC2 host memory/deploy observation. No AWS/API configuration access.
set -euo pipefail
usage() {
  echo 'Usage: bash scripts/prod-sizing-preflight.sh [--phase steady|boot|deploy] [--seconds N] [--interval N] [--gate]' >&2
  echo 'Writes TSV and summary to stdout. --gate evaluates a 2 GiB candidate, never the existing larger host.' >&2
}
phase=steady; seconds=300; interval=2; gate=0
while (($#)); do
  case "$1" in
    --phase) [[ $# -ge 2 ]] || { usage; exit 2; }; phase=$2; shift 2 ;;
    --seconds) [[ $# -ge 2 ]] || { usage; exit 2; }; seconds=$2; shift 2 ;;
    --interval) [[ $# -ge 2 ]] || { usage; exit 2; }; interval=$2; shift 2 ;;
    --gate) gate=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage; exit 2 ;;
  esac
done
[[ "$phase" =~ ^(steady|boot|deploy)$ && "$seconds" =~ ^[1-9][0-9]{0,4}$ && "$interval" =~ ^[1-9][0-9]?$ ]] || { usage; exit 2; }
((interval <= 10 && interval <= seconds)) || { usage; exit 2; }
# Test fixture location, intentionally not part of the operator CLI.
proc="${ROOTMAIL_SIZING_PROC_ROOT:-/proc}"
for f in meminfo vmstat uptime pressure/memory; do
  [[ -r "$proc/$f" ]] || { echo "Missing Linux evidence: $f" >&2; exit 2; }
done
command -v timeout >/dev/null && command -v docker >/dev/null || { echo 'GNU timeout and Docker are required.' >&2; exit 2; }

services='api worker marketing developers dashboard admin'
format='{{index .Config.Labels "com.docker.compose.service"}} {{.Id}} {{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}missing{{end}} {{.State.OOMKilled}} {{.RestartCount}}'
observe() {
  local ids id
  ids="$(timeout 2s docker ps --filter label=com.docker.compose.project=rootmail --format '{{.ID}}' 2>/dev/null)" || return 1
  [[ -n "$ids" ]] || return 0
  set --
  while read -r id; do
    [[ "$id" =~ ^[a-f0-9]{12,64}$ ]] || return 1
    set -- "$@" "$id"
  done <<< "$ids"
  timeout 2s docker inspect --format "$format" "$@" 2>/dev/null
}
min=9999999; total=0; good_since=-1; seen_transition=0; regressions=0; errors=0; restarts=0; docker_seen=0
first_swap=-1; first_oom=-1; first_pressure=-1; last_swap=-1; last_oom=-1; last_pressure=-1
past=''
boot_age="$(awk '{printf "%d",$1}' "$proc/uptime")"
start=$SECONDS
printf 'time_utc\tphase\ttotal_mib\tavailable_mib\tswap_io_pages\tkernel_oom_kills\tfull_pressure_us\thealthy_services\truntime\n'
while :; do
  now=$((SECONDS-start))
  read -r tm av <<< "$(awk '/^MemTotal:/{t=int($2/1024)} /^MemAvailable:/{a=int($2/1024); found=1} END {if(t && found) print t,a}' "$proc/meminfo")"
  read -r sw oo <<< "$(awk '$1=="pswpin" || $1=="pswpout"{s+=$2; found++} $1=="oom_kill"{o=$2; found++} END {if(found==3) print s+0,o+0}' "$proc/vmstat")"
  pr="$(awk '$1=="full"{for(i=2;i<=NF;i++) if($i ~ /^total=/){sub(/^total=/,"",$i); print $i}}' "$proc/pressure/memory")"
  for val in "$tm" "$av" "$sw" "$oo" "$pr"; do
    [[ "$val" =~ ^[0-9]+$ ]] || { echo 'Missing or invalid memory counter.' >&2; exit 2; }
  done
  ((av <= tm && (total == 0 || total == tm))) || { echo 'Host memory changed during capture.' >&2; exit 2; }
  total=$tm
  if ((av < min)); then min=$av; fi
  if ((first_swap == -1)); then
    first_swap=$sw; first_oom=$oo; first_pressure=$pr
  elif ((sw < last_swap || oo < last_oom || pr < last_pressure)); then
    echo 'A monotonic counter reset; discard this capture.' >&2; exit 2
  fi
  last_swap=$sw; last_oom=$oo; last_pressure=$pr
  healthy=0; runtime=ready; current=''
  if state="$(observe)"; then
    docker_seen=1
    for svc in $services; do
      row="$(awk -v svc="$svc" '$1==svc{row=$0; n++} END{if(n==1) print row}' <<< "$state")"
      if [[ -z "$row" ]]; then continue; fi
      read -r name cid status health oom count <<< "$row"
      if [[ ! "$cid" =~ ^[a-f0-9]{12,64}$ || ! "$count" =~ ^[0-9]+$ || ! "$oom" =~ ^(true|false)$ ]]; then
        ((errors+=1)); continue
      fi
      if [[ "$oom" == true ]]; then regressions=1; fi
      old="$(awk -v cid="$cid" '$2==cid{print $3}' <<< "$past")"
      if [[ -n "$old" ]] && ((count > old)); then restarts=1; fi
      if [[ -z "$old" ]] && ((count > 0)); then restarts=1; fi
      current+="$(printf '%s %s %s' "$name" "$cid" "$count")"$'\n'
      if [[ "$status" == running && "$health" == healthy ]]; then ((healthy+=1)); fi
    done
    if [[ -n "$past" && "$past" != "$current" && "$phase" == deploy ]]; then seen_transition=1; fi
    past=$current
  else
    runtime=unavailable
    # Docker is expected to be unavailable before it starts, but not after.
    if [[ "$phase" != boot ]] || ((docker_seen)); then ((errors+=1)); fi
  fi
  if ((healthy == 6)); then
    if ((good_since < 0)); then good_since=$now; fi
  else
    good_since=-1
    if [[ "$phase" == boot ]]; then seen_transition=1; fi
    if [[ "$phase" == steady && "$runtime" == ready ]]; then regressions=1; fi
  fi
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$(date -u +%FT%TZ)" "$phase" "$tm" "$av" "$sw" "$oo" "$pr" "$healthy" "$runtime"
  if ((now >= seconds)); then break; fi
  sleep "$interval"
done
hold=0; if ((good_since >= 0)); then hold=$((now-good_since)); fi
pressure=$((last_pressure-first_pressure)); swap=$((last_swap-first_swap)); oom=$((last_oom-first_oom))
printf 'summary: minimum_available_mib=%s max_observed_nonavailable_mib=%s healthy_tail_seconds=%s visible_transition=%s boot_age_at_start_seconds=%s swap_io_pages=%s oom_kills=%s full_pressure_us=%s docker_sample_errors=%s container_restart=%s\n' "$min" "$((total-min))" "$hold" "$seen_transition" "$boot_age" "$swap" "$oom" "$pressure" "$errors" "$restarts"
if ((!gate)); then echo 'OBSERVED only; no resizing decision made.'; exit 0; fi
failure=0
need() { if ! (("$1")); then printf 'HOLD: %s\n' "$2"; failure=1; fi; }
need 'total >= 1700 && total <= 2048' 'not the expected 2 GiB candidate (Linux usable total)'
need 'seconds >= 300 && interval <= 2' 'capture at least five minutes at two-second intervals or faster'
need 'min >= 512' 'available memory dropped below the 512 MiB reserve'
need 'hold >= 60' 'all six services must stay healthy for the final minute'
need 'swap == 0 && oom == 0 && regressions == 0 && restarts == 0 && errors == 0' 'swap, OOM, restarts, missing health, or failed Docker samples'
need 'pressure <= 1000000' 'more than one second of full memory pressure'
if [[ "$phase" == boot ]]; then need 'boot_age <= 120 && seen_transition == 1' 'start within two minutes of boot and before all six services are healthy'; fi
if [[ "$phase" == deploy ]]; then need 'seen_transition == 1' 'no container transition seen; keep the actual deployment receipt separately'; fi
if ((failure)); then exit 1; fi
echo 'PASS: this candidate observation window passed; this is not production-resize authorization.'
