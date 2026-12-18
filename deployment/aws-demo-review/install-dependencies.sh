#!/usr/bin/env bash
# Review copy. AWS-DEP-05 and AWS-DEP-06 must be resolved before installer reuse.
# AWS-03.1 dependency installation proposal. Run only on the approved demo host.
set -Eeuo pipefail
umask 022
export LC_ALL=C
export PATH=/usr/sbin:/usr/bin:/sbin:/bin

readonly node_version=22.24.0 traccar_version=6.18.1
readonly node_archive="node-v${node_version}-linux-x64.tar.xz"
readonly traccar_archive="traccar-other-${traccar_version}.zip"
readonly node_hash=d97f6cf3dcda8aac8401ffc168b0e6b6debb387a10816752e40e4bc88de33fa2
readonly traccar_hash=bfd6f627791c44a2395379e1e0f3c2d1bc192d58ac17f23c00a897b7349bee4a
readonly traccar_jar_hash=25a45790a4a7be322ac6c7617c742b0bdf342795484aae814008441d26f4be2e
readonly prefix=/opt/sna-demo-deps
readonly policy=/usr/sbin/policy-rc.d
packages=(ca-certificates curl xz-utils unzip nginx postgresql-16
          postgresql-client-16 openjdk-21-jre-headless fontconfig fonts-dejavu-core)
units=(nginx.service postgresql.service postgresql@.service)
service_units=(nginx.service postgresql.service traccar.service sna-fleet.service)

die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
usage() {
  printf '%s\n' 'Usage: sudo bash AWS_03_1_INSTALL_DEPENDENCIES.sh' \
    'Installs pinned dependencies and leaves network services dormant.'
}

if [[ ${1:-} == --help ]]; then usage; exit 0; fi
if (( $# != 0 )); then usage >&2; exit 2; fi
(( EUID == 0 )) || die 'Run as root via sudo on the approved demo host.'
# shellcheck source=/dev/null
source /etc/os-release
[[ $ID == ubuntu && $VERSION_ID == 24.04 && $(dpkg --print-architecture) == amd64 ]] ||
  die 'Expected Ubuntu 24.04 LTS amd64.'
[[ -d /run/systemd/system ]] || die 'Expected systemd.'
exec 9>/run/lock/sna-demo-deps.lock
flock -n 9 || die 'A dependency installation is already running.'

capture_listeners() {
  ss -H -lntu | awk '{print $1, $2, $5, $6}' | sort
}

check_reserved_ports() {
  if awk '$3 ~ /:(80|443|3000|3001|5432|8082|5055)$/ { found=1; print }
          END { exit !found }' "$1"; then
    die 'A reserved demo service port is already listening. Review host state.'
  fi
}

check_services() {
  local unit state clusters
  for unit in "${service_units[@]}"; do
    state=$(systemctl show "$unit" --property=ActiveState --value)
    printf '%s %s\n' "$unit" "$state"
    [[ $state == inactive ]] || die "$unit is in state $state."
  done
  if command -v pg_lsclusters >/dev/null; then
    clusters=$(pg_lsclusters --no-header)
    printf 'PostgreSQL clusters (version, name, port, status, owner, paths):\n%s\n' "$clusters"
    if awk 'NF && $4 !~ /^down(,|$)/ { found=1 } END { exit !found }' <<< "$clusters"; then
      die 'A PostgreSQL cluster is not down.'
    fi
  fi
}

check_package_state() {
  local audit
  audit=$(dpkg --audit)
  [[ -z $audit ]] || die "dpkg audit found unfinished package work:"$'\n'"$audit"
}

snapshot_access() {
  # Privileged snapshots stay in the private scratch directory.
  find /etc/ssh /etc/ufw \( -type f -o -type l \) ! -name 'ssh_host_*' -print0 |
    sort -z | xargs -0 -r sha256sum
  sshd -T
  systemctl show ssh.service ssh.socket --property=ActiveState,UnitFileState
  ufw status verbose
  # Omit packet/byte counters so normal host traffic does not invalidate comparison.
  iptables-save | sed -E '/^#/d; s/\[[0-9]+:[0-9]+\]/[0:0]/g'
  ip6tables-save | sed -E '/^#/d; s/\[[0-9]+:[0-9]+\]/[0:0]/g'
  if command -v nft >/dev/null; then nft --stateless list ruleset; fi
}

verify_isolation() {
  local added
  capture_listeners > "$scratch/listeners.after"
  printf 'Listeners before (protocol, state, local endpoint, peer):\n'
  cat "$scratch/listeners.before"
  printf 'Listeners after:\n'
  cat "$scratch/listeners.after"
  added=$(comm -13 "$scratch/listeners.before" "$scratch/listeners.after")
  [[ -z $added ]] || die "Unexpected new listeners:"$'\n'"$added"
  check_reserved_ports "$scratch/listeners.after"
  check_services
  snapshot_access > "$scratch/access.after"
  cmp -s "$scratch/access.before" "$scratch/access.after" ||
    die 'SSH or firewall configuration/state differs from the baseline. Review on host.'
  printf 'SSH and host firewall snapshots match.\n'
}

scratch=$(mktemp -d /opt/.sna-demo-deps.XXXXXX)
policy_id=
policy_body=$'#!/bin/sh\n# AWS-03.1 temporary package startup guard\nexit 101'
cleanup() {
  if [[ -n $policy_id ]]; then release_policy || true; fi
  rm -rf -- "$scratch"
}
release_policy() {
  if [[ -L $policy || ! -f $policy || $(stat -c '%d:%i:%u' "$policy") != "$policy_id" ||
        $(< "$policy") != "$policy_body" ]]; then
    printf 'Temporary policy ownership or contents changed. Preserved %s for review.\n' "$policy" >&2
    return 1
  fi
  rm -- "$policy" || return 1
  policy_id=
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

check_package_state
capture_listeners > "$scratch/listeners.before"
check_reserved_ports "$scratch/listeners.before"
check_services
snapshot_access > "$scratch/access.before"

missing=()
for package in "${packages[@]}"; do
  if [[ $(dpkg-query -W -f='${db:Status-Status}' "$package" 2>/dev/null || true) != installed ]]; then
    missing+=("$package")
  fi
done

if (( ${#missing[@]} )); then
  [[ ! -e $policy && ! -L $policy ]] || die "Existing $policy must be reviewed. It was preserved."
  if ! (set -o noclobber; printf '%s\n' "$policy_body" > "$policy"); then
    die "Existing $policy must be reviewed. It was preserved."
  fi
  policy_id=$(stat -c '%d:%i:%u' "$policy")
  chmod 0755 "$policy"
fi

# Keep vendor units dormant across reboot until deployment explicitly unmasks them.
systemctl mask "${units[@]}"
if (( ${#missing[@]} )); then
  apt-get -o APT::Update::Error-Mode=any update
  if ! DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l apt-get install -y \
    --no-install-recommends --no-upgrade "${missing[@]}"; then
    dpkg --audit >&2
    die 'Package installation failed. Follow the documented recovery procedure.'
  fi
  check_package_state
  release_policy
fi

[[ ! -L $prefix ]] || die "Refusing a symlink at $prefix."
if [[ ! -e $prefix ]]; then install -d -m 0755 "$prefix"; fi
[[ -d $prefix ]] || die "Expected a directory at $prefix."
[[ $(stat -c '%u:%a' "$prefix") == 0:755 ]] || die "Unexpected ownership or mode at $prefix."
fetch() {
  local url=$1 file=$2 digest=$3
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
    --connect-timeout 15 --max-time 600 --retry 2 --output "$scratch/$file" "$url"
  (cd "$scratch"; printf '%s  %s\n' "$digest" "$file" | sha256sum --check --strict)
}

verify_release() {
  local kind=$1 root=$2 unsafe
  unsafe=$(find "$root" \( ! -uid 0 -o \( ! -type l -perm /022 \) \) -print -quit)
  [[ -z $unsafe ]] || die "Release contains an entry writable by others or owned by a non-root user: $unsafe"
  case $kind in
    node)
      [[ -d $root/bin && ! -L $root/bin && -x $root/bin/node && ! -L $root/bin/node &&
         -x $root/bin/npm && -s $root/lib/node_modules/npm/bin/npm-cli.js &&
         $(realpath -e "$root/bin/npm") == "$root/lib/node_modules/npm/bin/npm-cli.js" ]] ||
        die "Invalid Node/npm release layout at $root."
      [[ $("$root/bin/node" --version) == "v$node_version" ]] ||
        die "Unexpected Node version at $root."
      [[ $("$root/bin/node" "$root/lib/node_modules/npm/bin/npm-cli.js" --version) == 10.9.9 ]] ||
        die "Unexpected bundled npm version at $root."
      ;;
    traccar)
      [[ -d $root/conf && ! -L $root/conf && -s $root/conf/traccar.xml &&
         -s $root/tracker-server.jar && ! -L $root/tracker-server.jar &&
         -d $root/schema && ! -L $root/schema &&
         -d $root/web && ! -L $root/web && -s $root/web/index.html ]] ||
        die "Invalid Traccar manual release layout at $root."
      (cd "$root"; printf '%s  tracker-server.jar\n' "$traccar_jar_hash" | sha256sum --check --strict)
      unzip -tq "$root/tracker-server.jar"
      ;;
    *) die "Unknown release type: $kind." ;;
  esac
}

install_release() {
  local kind=$1 target=$2 archive=$3 digest=$4 url=$5
  if [[ -e $target || -L $target ]]; then
    [[ -d $target && ! -L $target && -f $target/.sna-archive-sha256 &&
       $(< "$target/.sna-archive-sha256") == "$digest" ]] ||
      die "Existing $target differs from this proposal."
    verify_release "$kind" "$target"
    return
  fi
  fetch "$url" "$archive" "$digest"
  mkdir -m 0755 "$scratch/$kind"
  if [[ $kind == node ]]; then
    tar -xJf "$scratch/$archive" --no-same-owner --strip-components=1 -C "$scratch/$kind"
  else
    unzip -q "$scratch/$archive" -d "$scratch/$kind"
  fi
  verify_release "$kind" "$scratch/$kind"
  printf '%s\n' "$digest" > "$scratch/$kind/.sna-archive-sha256"
  mv -T -- "$scratch/$kind" "$target"
}

node_dir="$prefix/node-v$node_version"
traccar_dir="$prefix/traccar-$traccar_version"
install_release node "$node_dir" "$node_archive" "$node_hash" \
  "https://nodejs.org/dist/v$node_version/$node_archive"
install_release traccar "$traccar_dir" "$traccar_archive" "$traccar_hash" \
  "https://github.com/traccar/traccar/releases/download/v$traccar_version/$traccar_archive"

printf '\nDependency verification\n'
dpkg-query -W -f='${Package} ${Version} ${db:Status-Status}\n' "${packages[@]}"
printf 'Node v%s / npm 10.9.9\n' "$node_version"
pg_version=$(/usr/lib/postgresql/16/bin/postgres --version)
[[ $pg_version == 'postgres (PostgreSQL) 16.'* ]] || die 'Unexpected PostgreSQL major.'
printf '%s\n' "$pg_version"
/usr/lib/postgresql/16/bin/psql --version
java_version=$(/usr/lib/jvm/java-21-openjdk-amd64/bin/java -version 2>&1)
[[ $java_version == *'version "21.'* ]] || die 'Unexpected Java major.'
printf '%s\n' "$java_version"
nginx -v
nginx -t
printf 'Traccar %s archive prepared at %s\n' "$traccar_version" "$traccar_dir"
for unit in "${units[@]}"; do
  unit_file_state=$(systemctl is-enabled "$unit" 2>/dev/null || true)
  [[ $unit_file_state == masked ]] || die "$unit is not masked."
done
check_package_state
command -v pg_lsclusters >/dev/null || die 'PostgreSQL cluster inventory command is missing.'
verify_isolation
df -h / /opt
printf '%s\n' 'Dependencies verified offline. Service activation and application deployment remain pending.'
