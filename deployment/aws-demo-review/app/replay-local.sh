#!/usr/bin/env bash
# Synthetic GPS only. No provider credentials or external listener.
set -Eeuo pipefail
umask 077
export LC_ALL=C
usage() {
  printf '%s\n' 'Usage: bash replay-local.sh historical|live INTERVAL_SECONDS DURATION_SECONDS EVIDENCE_DIR START_UTC|now ID=INSTALL_UTC ...'
  printf '%s\n' 'Use only approved sna-demo-* trackers already installed in SNA. Historical windows must precede the current time.'
}
die() { printf '%s\n' "$*" >&2; exit 2; }
if [[ ${1:-} == --help ]]; then usage; exit 0; fi
(( $# >= 6 && $# <= 20 )) || die 'Expected settings and 1–15 approved synthetic trackers.'
mode=$1 interval=$2 duration=$3 directory=$4 start=$5
shift 5
[[ $mode == historical || $mode == live ]] || die 'Invalid simulation mode.'
[[ $interval =~ ^[1-9][0-9]{0,2}$ && $duration =~ ^[1-9][0-9]{0,3}$ ]] || die 'Invalid numeric bounds.'
(( interval >= 5 && interval <= 120 && duration >= interval*8 && duration <= 1800 && duration % interval == 0 )) ||
  die 'Use 5–120 second samples and 8 or more intervals, up to 1800 seconds.'
[[ -d $directory && ! -L $directory && $(stat -c '%u:%a' "$directory") == "$EUID:700" ]] ||
  die 'Evidence directory must be private, owned by the operator and mode 0700.'
utc_epoch() {
  [[ $1 =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]] || return 2
  date -u -d "$1" +%s
}
now=$(date -u +%s)
if [[ $mode == live ]]; then
  [[ $start == now ]] || die 'Live simulation starts at now.'
  started=$now
else
  started=$(utc_epoch "$start") || die 'Expected an explicit historical UTC start.'
  (( started + duration < now )) || die 'Historical samples must all be in the past.'
fi
declare -A installed=()
ids=()
for spec in "$@"; do
  id=${spec%%=*}
  [[ $id =~ ^sna-demo-[a-z0-9-]{1,40}$ && $spec == *=* && ! -v 'installed[$id]' ]] ||
    die 'Expected distinct synthetic tracker identifiers.'
  cutover=$(utc_epoch "${spec#*=}") || die 'An installation timestamp is invalid.'
  (( started > cutover )) || die 'Simulation starts before or at a trusted installation.'
  installed[$id]=$cutover
  ids+=("$id")
done
log="$directory/$mode-$started.log"
if ! (set -o noclobber; printf 'mode=%s interval=%s duration=%s\n' "$mode" "$interval" "$duration" > "$log"); then
  die 'Prior window exists. Reconcile submitted samples instead of replaying this window.'
fi
trap 'printf "exit=%s at=%s\n" "$?" "$(date -u +%FT%TZ)" >> "$log"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
for (( offset=0; offset<=duration; offset+=interval )); do
  timestamp=$((started+offset))
  if [[ $mode == live ]]; then
    remaining=$((timestamp-$(date -u +%s)))
    if (( remaining > 0 )); then sleep "$remaining"; fi
    (( $(date -u +%s) - timestamp <= interval )) || die 'Live cadence fell behind. Review partial evidence.'
  fi
  for index in "${!ids[@]}"; do
    id=${ids[$index]}
    # Travel north at 22 knots; latitude changes by distance / 111.2 km per degree.
    read -r lat lon speed ignition < <(awk -v t="$offset" -v s="$interval" -v d="$duration" -v i="$index" 'BEGIN {
      from=2*s; to=d-2*s; travel=t<from?0:(t>to?to-from:t-from);
      moving=t>=from && t<to;
      printf "%.7f %.7f %d %s\n",24.870+travel*(22*1.852)/(3600*111.2),67.070+i*0.00003,moving?22:0,moving?"true":"false"
    }')
    printf 'attempt %s %s\n' "$id" "$timestamp" >> "$log"
    curl --disable --noproxy '*' --silent --show-error --fail --max-time 3 --get --output /dev/null \
      --data-urlencode "id=$id" --data-urlencode "timestamp=$timestamp" \
      --data-urlencode "lat=$lat" --data-urlencode "lon=$lon" \
      --data-urlencode "speed=$speed" --data-urlencode "ignition=$ignition" http://127.0.0.1:5055/
    printf 'http_accepted %s %s\n' "$id" "$timestamp" >> "$log"
  done
done
printf 'Synthetic submissions logged privately. Verify storage, visibility, trips and alerts separately.\n'
