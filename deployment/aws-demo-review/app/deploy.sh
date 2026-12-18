#!/usr/bin/env bash
# Proposed AWS-04 internal automation. Each invocation performs one stage.
set -Eeuo pipefail
umask 022
export LC_ALL=C PATH=/usr/sbin:/usr/bin:/sbin:/bin
readonly revision=090d56a40f4e1e1b1beb570cfab78d3ad75e611a
readonly base=/srv/sna-demo state=/var/lib/sna-demo
readonly node_bin=/opt/sna-demo-deps/node-v22.24.0/bin
readonly release="$base/releases/$revision"
readonly here="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
readonly evidence=/var/log/sna-demo-deploy
readonly baseline=/var/lib/sna-demo/baseline
readonly manifest="$base/manifests/$revision.json"
units=(sna-demo-proxy.service sna-fleet.service sna-demo-traccar.service)

usage() {
  cat <<'USAGE'
Usage: sudo bash deploy.sh prepare-host | stage-release ARCHIVE SHA256 |
                           capture-baseline | activate-db | migrate | select-release |
                           activate-traccar | activate-backend | activate-proxy |
                           reconcile-privileges | verify-internal | initialize-fixtures | make-dormant
Activation and shutdown stages require their own operational authorization.
USAGE
}
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
if [[ ${1:-} == --help ]]; then usage; exit 0; fi
case ${1:-} in
  prepare-host|capture-baseline|activate-db|migrate|select-release|activate-traccar|activate-backend|activate-proxy|reconcile-privileges|verify-internal|initialize-fixtures|make-dormant) (( $# == 1 )) || die 'Unexpected arguments.' ;;
  stage-release) (( $# == 3 )) || die 'Expected archive and approved SHA-256.' ;;
  *) usage >&2; exit 2 ;;
esac
(( EUID == 0 )) || die 'Run via sudo on the approved AWS demo host.'
# shellcheck source=/dev/null
source /etc/os-release
[[ $ID == ubuntu && $VERSION_ID == 24.04 && $(dpkg --print-architecture) == amd64 ]] ||
  die 'Expected Ubuntu 24.04 amd64.'
validate() { "$node_bin/node" "$here/validate.cjs" "$@"; }
private_file() {
  [[ -f $1 && ! -L $1 && $(stat -c '%u:%a' "$1") == 0:600 ]] ||
    die "Expected root-owned 0600 input $1."
}
verify_host() {
  local approval=/etc/sna-demo-approved-instance instance account region extra token
  private_file "$approval"
  read -r instance account region extra < "$approval"
  [[ $instance =~ ^i-[0-9a-f]{17}$ && $account =~ ^[0-9]{12}$ && $region == ap-south-1 && -z $extra ]] ||
    die 'Invalid approved host identity.'
  token=$(curl --disable --noproxy '*' -fsS --max-time 3 -X PUT \
    -H 'X-aws-ec2-metadata-token-ttl-seconds: 60' http://169.254.169.254/latest/api/token)
  [[ -n $token && $token != *$'\n'* && $token != *$'\r'* ]] || die 'Invalid IMDSv2 response.'
  printf 'X-aws-ec2-metadata-token: %s\n' "$token" | curl --disable --noproxy '*' -fsS --max-time 3 \
    -H @- http://169.254.169.254/latest/dynamic/instance-identity/document |
    validate identity "$instance" "$account" "$region" || die 'Instance identity differs from approval.'
}

listeners() { ss -H -lntu | awk '{print $1, $5}' | sort -u; }
access_snapshot() {
  sshd -T
  systemctl show ssh.service ssh.socket --property=ActiveState,UnitFileState
  find /etc/ssh /etc/ufw -type f ! -name 'ssh_host_*' -print0 | sort -z | xargs -0 -r sha256sum
  ufw status verbose
  iptables-save | sed -E '/^#/d; s/\[[0-9]+:[0-9]+\]/[0:0]/g'
  ip6tables-save | sed -E '/^#/d; s/\[[0-9]+:[0-9]+\]/[0:0]/g'
  if command -v nft >/dev/null; then nft --stateless list ruleset; fi
}
capture_baseline() {
  ensure_stopped
  [[ $(systemctl show postgresql@16-main.service -p ActiveState --value) == inactive ]] ||
    die 'The demo PostgreSQL instance must be inactive.'
  [[ ! -e $baseline && ! -L $baseline ]] || die 'Baseline already exists. Preserve it for review.'
  local pending
  pending=$(mktemp -d "$state/.baseline.XXXXXX")
  listeners > "$pending/listeners"
  access_snapshot > "$pending/access"
  validate listeners "$pending/listeners" "$pending/listeners" baseline
  mv -T -- "$pending" "$baseline"
  printf 'Inspect and approve baseline at %s before activation.\n' "$baseline"
  baseline_digest
}
baseline_digest() {
  (cd "$baseline"; sha256sum listeners access) | sha256sum | cut -d ' ' -f1
}
check_network() {
  [[ -d $baseline && ! -L $baseline && $(stat -c '%u:%a' "$baseline") == 0:700 ]] ||
    die 'Approved private baseline is missing.'
  private_file /etc/sna-demo-baseline.sha256
  [[ $(< /etc/sna-demo-baseline.sha256) == "$(baseline_digest)" ]] ||
    die 'Baseline differs from the separately approved snapshot digest.'
  listeners > "$run/listeners.$1"
  access_snapshot > "$run/access.$1"
  validate listeners "$baseline/listeners" "$run/listeners.$1" "$1"
  cmp -s "$baseline/access" "$run/access.$1" || die 'SSH/firewall differs from approved baseline.'
}

wait_network() {
  local stage=$1 attempt status
  for attempt in {1..15}; do
    listeners > "$run/listeners.$stage.$attempt"
    if validate listeners "$baseline/listeners" "$run/listeners.$stage.$attempt" "$stage" wait; then
      check_network "$stage"
      return
    else
      status=$?
      [[ $status == 3 ]] || die 'Unexpected listener change during startup.'
    fi
    sleep 2
  done
  die "Timed out waiting for required $stage listeners."
}
ensure_stopped() {
  local unit
  for unit in "${units[@]}"; do
    [[ $(systemctl show "$unit" -p ActiveState --value) == inactive ]] ||
      die "$unit must be inactive."
  done
}

require_db_stage() {
  ensure_stopped
  systemctl is-active --quiet postgresql@16-main.service ||
    die 'The approved PostgreSQL 16/main instance must be active.'
  check_network db
}

ensure_account() {
  local name=$1 user password uid gid comment home shell group
  if ! getent passwd "$name" >/dev/null; then
    useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$name"
  fi
  IFS=: read -r user password uid gid comment home shell < <(getent passwd "$name")
  group=$(getent group "$name" | cut -d: -f3)
  [[ $uid =~ ^[0-9]+$ && $uid -ge 100 && $uid -lt 1000 && $gid == "$group" &&
     $home == /nonexistent && $shell == /usr/sbin/nologin && $(id -G "$name") == "$gid" ]] ||
    die "Unexpected existing service account $name."
}

prepare_host() {
  ensure_stopped
  local name
  for name in sna-demo-build sna-demo-api sna-demo-traccar sna-demo-proxy; do ensure_account "$name"; done
  secure_directory "$base" root root 755
  secure_directory "$base/releases" root root 755
  secure_directory "$state" root root 755
  secure_directory "$base/manifests" root root 700
  secure_directory /var/backups/sna-demo root root 700
  secure_directory /etc/sna-demo root sna-demo-traccar 750
  secure_directory "$state/vehicle-images" sna-demo-api sna-demo-api 750
  secure_directory "$state/traccar" sna-demo-traccar sna-demo-traccar 750
}

secure_directory() {
  local directory=$1 owner=$2 group=$3 mode=$4
  [[ ! -L $directory ]] || die "Unexpected symlink at $directory."
  if [[ ! -e $directory ]]; then install -d -m "$mode" -o "$owner" -g "$group" "$directory"; fi
  [[ -d $directory && $(stat -c '%U:%G:%a' "$directory") == "$owner:$group:$mode" ]] ||
    die "Unexpected directory ownership or mode at $directory."
}

stage_release() {
  local archive digest staging incoming
  umask 022
  archive=$(realpath -e "$1")
  digest=$2
  [[ -f $archive && $digest =~ ^[0-9a-f]{64}$ ]] || die 'Invalid archive or digest.'
  [[ -x $node_bin/node && -x $node_bin/npm ]] || die 'Pinned Node/npm are missing.'
  if [[ -e $release || -L $release ]]; then
    [[ -d $release && ! -L $release && -f $release/.source-sha256 &&
       $(< "$release/.source-sha256") == "$digest" && -s $release/frontend/dist/index.html &&
       -f $release/backend/src/server.js && -d $release/backend/node_modules &&
       -L $release/backend/storage/vehicle-images &&
       $(readlink "$release/backend/storage/vehicle-images") == "$state/vehicle-images" ]] ||
      die 'Existing release differs or is incomplete. Preserve it for review.'
    verify_integrity
    return
  fi
  staging=$(mktemp -d "$base/releases/.build.XXXXXX")
  printf 'Staging directory %s\n' "$staging"
  # Layout must come from the approved git archive of backend and frontend only.
  # Verify the actual copied bytes and extract that root-owned private copy.
  incoming=$(mktemp -d "$base/.source.XXXXXX")
  chmod 0755 "$incoming"
  install -o root -g sna-demo-build -m 0640 "$archive" "$incoming/source.tar"
  (cd "$incoming"; printf '%s  source.tar\n' "$digest" | sha256sum --check --strict)
  validate archive "$incoming/source.tar"
  chown sna-demo-build:sna-demo-build "$staging"
  chmod 0755 "$staging"
  # Closing the transient unit also terminates its remaining processes before root inspects the tree.
  systemd-run --wait --pipe --collect --service-type=exec \
    -p User=sna-demo-build -p Group=sna-demo-build -p KillMode=control-group \
    -p NoNewPrivileges=yes -p ProtectHome=yes -p ProtectSystem=strict -p PrivateTmp=yes \
    -p "ReadWritePaths=$staging" -p InaccessiblePaths=/etc/sna-demo \
    /usr/bin/env -i PATH="$node_bin:/usr/bin:/bin" HOME="$staging" npm_config_cache="$staging/.npm" \
    VITE_API_BASE_URL=/api RAYON_NUM_THREADS=2 /bin/bash -eu -c '
      umask 022
      cd "$1"
      tar -xf "$2" --no-same-owner --no-same-permissions
      npm --prefix backend ci --omit=dev --ignore-scripts
      npm --prefix frontend ci --include=dev --include=optional --ignore-scripts
      npm --prefix frontend --ignore-scripts run build
      rm -rf -- .npm frontend/node_modules
    ' build "$staging" "$incoming/source.tar"
  [[ -s $staging/frontend/dist/index.html ]] || die 'Frontend output missing.'
  # Preserve source and deploy only the backend dependencies and frontend build output.
  [[ -d $staging/backend && ! -L $staging/backend && ! -e $staging/backend/storage &&
     ! -L $staging/backend/storage && ! -e $staging/.source-sha256 &&
     ! -L $staging/.source-sha256 ]] || die 'Unexpected build-created paths.'
  mkdir "$staging/backend/storage"
  ln -s "$state/vehicle-images" "$staging/backend/storage/vehicle-images"
  printf '%s\n' "$digest" > "$staging/.source-sha256"
  validate tree "$staging"
  validate archive "$incoming/source.tar" "$staging"
  chown -hR root:root "$staging"
  chmod -R go-w "$staging"
  chmod 0755 "$staging"
  [[ ! -e $manifest && ! -L $manifest ]] || die 'Existing release manifest requires review.'
  validate manifest "$staging" > "$run/release.manifest"
  install -m 0600 "$run/release.manifest" "$manifest"
  mv -T -- "$staging" "$release"
  verify_integrity
  rm -- "$incoming/source.tar"
  rmdir "$incoming"
}

verify_integrity() {
  private_file "$manifest"
  [[ -d $release && ! -L $release ]] || die 'Expected immutable release directory.'
  validate manifest "$release" > "$run/release.actual"
  cmp -s "$manifest" "$run/release.actual" || die 'Immutable release integrity mismatch.'
  printf 'Immutable release manifest verified.\n'
}

schema_psql() {
  runuser -u postgres -- env PGOPTIONS='-c role=sna_demo_owner' /usr/lib/postgresql/16/bin/psql \
    -X -v ON_ERROR_STOP=1 --host=/var/run/postgresql --port=5432 --dbname=sna_fleet_demo "$@"
}

expected_migrations() {
  local number file sum
  for number in 001 {003..018}; do
    local matches=("$release/backend/database/${number}_"*.sql)
    (( ${#matches[@]} == 1 )) && [[ -f ${matches[0]} ]] || die "Ambiguous migration $number."
    file=${matches[0]}
    [[ ${file##*/} =~ ^[0-9]{3}_[a-z0-9_]+\.sql$ ]] || die 'Unexpected migration filename.'
    sum=$(sha256sum "$file")
    printf '%s|%s\n' "${file##*/}" "${sum%% *}"
  done
}

verify_ledger() {
  local mode=$1
  [[ $(schema_psql -Atc "SELECT inet_server_addr() IS NULL AND current_database()='sna_fleet_demo' AND current_user='sna_demo_owner'") == t ]] ||
    die 'Unexpected migration identity or database.'
  expected_migrations > "$run/migrations.expected"
  schema_psql -Atc "SELECT filename,sha256 FROM deploy_meta.schema_migrations ORDER BY filename" > "$run/migrations.actual"
  validate ledger "$run/migrations.expected" "$run/migrations.actual" "$mode"
  [[ $(schema_psql -Atc "SELECT (SELECT count(*) FROM deploy_meta.schema_state)=1 AND
    EXISTS (SELECT FROM deploy_meta.schema_state WHERE fingerprint=deploy_meta.public_fingerprint())") == t ]] ||
    die 'Schema fingerprint is missing or differs from the ledger boundary.'
  printf 'Migration ledger and schema boundary verified (%s).\n' "$mode"
}

migrate() {
  require_db_stage
  verify_integrity
  [[ $(schema_psql -Atc "SELECT inet_server_addr() IS NULL AND current_database()='sna_fleet_demo' AND current_user='sna_demo_owner'") == t ]] ||
    die 'Unexpected migration identity or database.'
  if [[ $(schema_psql -Atc "SELECT to_regnamespace('deploy_meta') IS NULL") == t ]]; then
    schema_psql --file=- < "$here/migration-ledger.sql"
  fi
  verify_ledger prefix
  local number file name digest applied
  for number in 001 {003..018}; do
    local matches=("$release/backend/database/${number}_"*.sql)
    (( ${#matches[@]} == 1 )) && [[ -f ${matches[0]} ]] || die "Ambiguous migration $number."
    file=${matches[0]}
    name=${file##*/}
    [[ $name =~ ^[0-9]{3}_[a-z0-9_]+\.sql$ ]] || die "Unexpected migration name $name."
    digest=$(sha256sum "$file")
    digest=${digest%% *}
    applied=$(schema_psql -Atc "SELECT sha256 FROM deploy_meta.schema_migrations WHERE filename='$name'")
    if [[ -n $applied ]]; then
      [[ $applied == "$digest" ]] || die "Applied migration drift: $name"
      continue
    fi
    printf 'Applying %s\n' "$name"
    # Keep the repository transaction and add its ledger entry immediately before COMMIT.
    # Fail closed if the reviewed transaction-boundary layout changes.
    awk -v filename="$name" -v digest="$digest" '
      { sub(/\r$/, ""); lines[NR]=$0 }
      END {
        for (i=1; i<=NR; i++) {
          if (lines[i] ~ /^[[:space:]]*BEGIN;[[:space:]]*$/) begins++
          if (lines[i] ~ /^[[:space:]]*COMMIT;[[:space:]]*$/) { commits++; boundary=i }
          if (lines[i] !~ /^[[:space:]]*($|--)/) last=i
        }
        if (begins!=1 || commits!=1 || boundary!=last) exit 1
        for (i=1; i<=NR; i++) {
          if (i==boundary) {
            printf "INSERT INTO deploy_meta.schema_migrations(filename,sha256) VALUES (%c%s%c,%c%s%c);\n",39,filename,39,39,digest,39
            if (filename ~ /^013_/) print "REVOKE INSERT, UPDATE, DELETE ON public.billing_invoice_balances FROM sna_demo_app;"
            print "UPDATE deploy_meta.schema_state SET fingerprint=deploy_meta.public_fingerprint();"
          }
          print lines[i]
        }
      }
    ' "$file" | schema_psql --file=-
  done
  verify_ledger exact
  schema_psql -c 'SELECT filename, applied_at FROM deploy_meta.schema_migrations ORDER BY filename'
}

select_release() {
  require_db_stage
  verify_integrity
  verify_ledger exact
  [[ ! -e $base/current || -L $base/current ]] || die 'Refusing to replace a non-symlink current path.'
  local switch
  switch=$(mktemp -d "$base/.switch.XXXXXX")
  ln -s "$release" "$switch/current"
  mv -Tf -- "$switch/current" "$base/current"
  rmdir "$switch"
  printf 'Selected %s. Services remain stopped.\n' "$release"
}

verify_internal() {
  local unit
  for unit in postgresql@16-main.service "${units[@]}"; do
    systemctl is-active "$unit"
  done
  /usr/lib/postgresql/16/bin/pg_isready --host=127.0.0.1 --port=5432
  verify_integrity
  verify_ledger exact
  check_database_access
  check_provider
  check_backend
  check_network proxy
  curl --disable --noproxy '*' -fsS --max-time 5 http://127.0.0.1:8090/api/health
  printf '\n'
  curl --disable --noproxy '*' -fsS --max-time 5 http://127.0.0.1:8090/r/tracknova/login >/dev/null
  local code method uri
  for method in GET POST; do
    for uri in /api/telemetry/traccar /api/TeLeMeTrY/traccar/ /api//telemetry/traccar \
      /api/%74elemetry/traccar /api/telemetry%2ftraccar /api/telemetry%252ftraccar /api/x/../telemetry/traccar; do
      code=$(curl --disable --noproxy '*' --path-as-is -sS --max-time 5 -X "$method" \
        -D "$run/telemetry-probe.headers" -o /dev/null -w '%{http_code}' "http://127.0.0.1:8090$uri")
      [[ $code == 400 || $code == 404 ]] || die 'Telemetry variant was not rejected.'
      if grep -iq '^X-SNA-Upstream-Status:' "$run/telemetry-probe.headers"; then
        die 'A telemetry variant reached an upstream.'
      fi
      printf 'Telemetry edge rejection %s %s %s\n' "$method" "$uri" "$code"
    done
  done
  curl --disable --noproxy '*' -fsS --max-time 5 http://127.0.0.1:8082/ >/dev/null
  printf 'Internal smoke checks passed. Authenticated fixture and final acceptance checks remain separate.\n'
}

check_database_access() {
  private_file /etc/sna-demo/probe.pgpass
  /usr/lib/postgresql/16/bin/pg_isready -h 127.0.0.1 -p 5432
  [[ $(schema_psql -Atc 'SHOW hba_file') == /etc/postgresql/16/main/pg_hba.conf ]] &&
    cmp -s "$here/pg_hba.demo.conf" /etc/postgresql/16/main/pg_hba.conf ||
    die 'Unexpected effective HBA configuration.'
  runuser -u postgres -- /usr/lib/postgresql/16/bin/psql -X -v ON_ERROR_STOP=1 \
    --host=/var/run/postgresql --port=5432 --dbname=sna_fleet_demo --file=- < "$here/database-verify.sql"
  local pair db role
  for pair in sna_fleet_demo:sna_demo_app sna_traccar_demo:sna_demo_traccar_db; do
    db=${pair%:*}; role=${pair#*:}
    PGPASSFILE=/etc/sna-demo/probe.pgpass /usr/lib/postgresql/16/bin/psql -X -w -At \
      -h 127.0.0.1 -p 5432 -U "$role" -d "$db" -c 'SELECT current_user' | grep -Fxq "$role"
  done
  for pair in sna_fleet_demo:sna_demo_traccar_db sna_traccar_demo:sna_demo_app; do
    db=${pair%:*}; role=${pair#*:}
    if PGPASSFILE=/etc/sna-demo/probe.pgpass /usr/lib/postgresql/16/bin/psql -X -w \
      -h 127.0.0.1 -p 5432 -U "$role" -d "$db" -c 'SELECT 1' > /dev/null 2>&1; then
      die 'Unexpected cross-database login success.'
    fi
  done
}

reconcile_privileges() {
  require_db_stage
  verify_integrity
  verify_ledger exact
  runuser -u postgres -- env PGOPTIONS='-c sna_demo.reconcile=on' /usr/lib/postgresql/16/bin/psql \
    -X -v ON_ERROR_STOP=1 -h /var/run/postgresql -p 5432 -d sna_fleet_demo --file=- < "$here/database-verify.sql"
  schema_psql --file=- < "$here/database-reconcile.sql"
  check_database_access
}

check_provider() {
  private_file /etc/sna-demo/provider-probe.netrc
  curl --disable --noproxy '*' --netrc-file /etc/sna-demo/provider-probe.netrc \
    -fsS --max-time 6 -o /dev/null http://127.0.0.1:8082/api/devices
  curl --disable --noproxy '*' --netrc-file /etc/sna-demo/provider-probe.netrc \
    -fsS --max-time 6 http://127.0.0.1:8082/api/server |
    "$node_bin/node" -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); if (d.registration!==false) process.exit(1)'
}

check_backend() {
  local auth=/etc/sna-demo/platform-probe.header
  private_file "$auth"
  grep -Eq '^Authorization: Bearer [A-Za-z0-9_.-]+$' "$auth" &&
    [[ $(grep -c '^' "$auth") == 1 ]] || die 'Invalid private probe header format.'
  curl --disable --noproxy '*' -fsS --max-time 8 -H "@$auth" \
    http://127.0.0.1:3000/api/platform/ops/health |
    "$node_bin/node" -e '
      const d=JSON.parse(require("fs").readFileSync(0,"utf8"));
      if (d.postgres?.status!=="healthy" || d.traccar?.authenticated!==true ||
          d.alerts?.forwardingConfigured!==true) process.exit(1)
    '
}

check_unit() {
  local unit=$1
  [[ $(systemctl show "$unit" -p FragmentPath --value) == "/etc/systemd/system/$unit" &&
     -z $(systemctl show "$unit" -p DropInPaths --value) ]] ||
    die "Unexpected unit path or drop-in for $unit."
  cmp -s "$here/$unit" "/etc/systemd/system/$unit" || die "Installed $unit differs from the reviewed unit."
}

start_unit() {
  local unit=$1
  timeout 45s systemctl start "$unit"
  systemctl is-active "$unit"
}

activate_db() {
  ensure_stopped
  check_network baseline
  local clusters
  clusters=$(pg_lsclusters --no-header)
  [[ $clusters != *$'\n'* &&
     $clusters =~ ^16[[:space:]]+main[[:space:]]+5432[[:space:]]+down[[:space:]] ]] ||
    die 'Expected the approved PostgreSQL 16/main cluster down.'
  cmp -s "$here/pg_hba.demo.conf" /etc/postgresql/16/main/pg_hba.conf ||
    die 'Installed HBA differs from the approved template.'
  [[ $(runuser -u postgres -- /usr/lib/postgresql/16/bin/postgres -D /var/lib/postgresql/16/main \
    -C listen_addresses -c config_file=/etc/postgresql/16/main/postgresql.conf 2>/dev/null) == 127.0.0.1 ]] ||
    die 'PostgreSQL listen_addresses is not loopback.'
  systemctl unmask postgresql@.service
  start_unit postgresql@16-main.service
  wait_network db
  /usr/lib/postgresql/16/bin/pg_isready -h 127.0.0.1 -p 5432
}

activate_traccar() {
  check_network db
  verify_integrity
  verify_ledger exact
  check_database_access
  check_unit sna-demo-traccar.service
  [[ ! -L /etc/sna-demo/traccar.xml &&
     $(stat -c '%u:%G:%a' /etc/sna-demo/traccar.xml) == 0:sna-demo-traccar:640 ]] ||
    die 'Invalid Traccar configuration ownership or mode.'
  validate traccar "$here/traccar.xml" /etc/sna-demo/traccar.xml
  start_unit sna-demo-traccar.service
  wait_network traccar
  printf 'Initialize or verify the private Traccar operator before backend activation.\n'
}

activate_backend() {
  check_network traccar
  verify_integrity
  [[ $(readlink "$base/current") == "$release" ]] || die 'Expected the selected verified release.'
  verify_ledger exact
  check_database_access
  check_provider
  check_unit sna-fleet.service
  private_file /etc/sna-demo/backend.env
  validate backend "$here/reference.env.example" /etc/sna-demo/backend.env
  start_unit sna-fleet.service
  wait_network backend
  printf 'Use the direct private endpoint to establish authenticated backend readiness.\n'
}

activate_proxy() {
  check_network backend
  verify_integrity
  [[ $(readlink "$base/current") == "$release" ]] || die 'Expected the selected verified release.'
  verify_ledger exact
  check_database_access
  check_provider
  check_backend
  check_unit sna-demo-proxy.service
  cmp -s "$here/nginx.conf" /etc/sna-demo-nginx.conf || die 'Installed proxy differs from reviewed configuration.'
  start_unit sna-demo-proxy.service
  wait_network proxy
}

make_dormant() {
  local unit
  for unit in "${units[@]}"; do timeout 45s systemctl stop "$unit"; done
  timeout 45s systemctl stop postgresql@16-main.service
  systemctl mask postgresql@.service
  check_network baseline
}

capture_failure() {
  local code=$?
  printf 'Stage %s ended %s with exit %s\n' "$stage" "$(date -u +%FT%TZ)" "$code"
  if (( code )); then
    set +e
    listeners > "$run/listeners.failure"
    if [[ -r $baseline/listeners ]]; then
      diff -u "$baseline/listeners" "$run/listeners.failure" > "$run/listeners.failure.diff"
    fi
    pg_lsclusters > "$run/clusters.failure"
    systemctl show postgresql@16-main.service "${units[@]}" -p Id,ActiveState,SubState,Result \
      > "$run/units.failure"
    if [[ -d $release ]]; then validate manifest "$release" > "$run/release.failure"; fi
    if /usr/lib/postgresql/16/bin/pg_isready -q -h /var/run/postgresql -p 5432; then
      schema_psql -Atc 'SELECT filename,sha256,applied_at FROM deploy_meta.schema_migrations ORDER BY filename' \
        > "$run/ledger.failure" 2>/dev/null
    fi
    # Preserve bounded journal metadata without free-form messages or process arguments.
    journalctl -n 60 --no-pager -u postgresql@16-main.service -u sna-demo-traccar.service \
      -u sna-fleet.service -u sna-demo-proxy.service -o json \
      --output-fields=__REALTIME_TIMESTAMP,_SYSTEMD_UNIT,PRIORITY,MESSAGE_ID,EXIT_CODE,EXIT_STATUS \
      > "$run/journal.failure"
  fi
  return "$code"
}

stage=$1
umask 077
verify_host
exec 9>/run/lock/sna-demo-deploy.lock
flock -n 9 || die 'A local demo deployment is already running.'
[[ ! -L $evidence ]] || die 'Refusing symlink evidence directory.'
if [[ ! -e $evidence ]]; then install -d -m 0700 "$evidence"; fi
[[ -d $evidence && $(stat -c '%u:%a' "$evidence") == 0:700 ]] || die 'Unsafe evidence directory.'
run=$(mktemp -d "$evidence/$stage.XXXXXX")
printf 'Private evidence directory: %s\n' "$run"
exec >>"$run/stage.log" 2>&1
trap capture_failure EXIT
printf 'Stage %s started %s\n' "$stage" "$(date -u +%FT%TZ)"
if [[ $stage != prepare-host ]]; then
  for safe_dir in "$base" "$base/releases"; do
    [[ ! -L $safe_dir && $(stat -c '%u:%g:%a' "$safe_dir") == 0:0:755 ]] ||
      die 'Prepare the trusted deployment directories first.'
  done
  for safe_user in sna-demo-build sna-demo-api sna-demo-traccar sna-demo-proxy; do
    getent passwd "$safe_user" >/dev/null || die "Expected prepared service account $safe_user."
    ensure_account "$safe_user"
  done
fi
case $1 in
  prepare-host) prepare_host ;;
  stage-release) stage_release "$2" "$3" ;;
  migrate) migrate ;;
  select-release) select_release ;;
  verify-internal) verify_internal ;;
  reconcile-privileges) reconcile_privileges ;;
  initialize-fixtures)
    verify_internal
    SNA_APPROVED_FIXTURE_STAGE=1 "$node_bin/node" "$here/fixtures.cjs"
    ;;
  capture-baseline) capture_baseline ;;
  activate-db) activate_db ;;
  activate-traccar) activate_traccar ;;
  activate-backend) activate_backend ;;
  activate-proxy) activate_proxy ;;
  make-dormant) make_dormant ;;
esac
