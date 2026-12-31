#!/usr/bin/env bash
set -euo pipefail
umask 077
root=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
dir=${BACKUP_DIR:-"$root/backups/postgres"}
days=${KEEP_DAYS:-14}
[[ $days =~ ^[1-9][0-9]{0,3}$ && $days -le 3650 ]] || { echo 'KEEP_DAYS must be 1..3650' >&2; exit 2; }
mkdir -p -- "$dir"
dir=$(cd -- "$dir" && pwd -P)
cd -- "$root"
export TZ=Etc/GMT-7 MSYS_NO_PATHCONV=1
lock="$dir/.backup.lock"
log() { printf '%s %s\n' "$(date -u '+%Y-%m-%d %H:%M:%SZ')" "$*" | tee -a "$dir/backup.log"; }
mkdir -- "$lock" || { log "ERROR cannot acquire $lock"; exit 1; }
partial=''
cleanup() {
  status=$?
  if [[ -n $partial ]]; then rm -f -- "$partial"; fi
  rmdir -- "$lock"
  if ((status)); then log "ERROR backup failed ($status)"; fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
stamp=$(date +%Y%m%d-%H%M%S)
cutoff=$(date -d "${stamp:0:8} $((days-1)) days ago" +%Y%m%d)
partial=$(mktemp "$dir/.XXXXXXXX.partial")
db=(docker compose -f docker-compose.yml exec -T db)
"${db[@]}" pg_dump -U postgres -d seafood -w -Fc -Z 6 --lock-wait-timeout=60s >"$partial"
"${db[@]}" pg_restore --exit-on-error --file=/dev/null <"$partial"
sha=$(sha256sum <"$partial")
name="seafood-$stamp-${sha%% *}.dump"
[[ ! -e $dir/$name ]]
mv -- "$partial" "$dir/$name"
partial=''
log "OK $name ($(wc -c <"$dir/$name") bytes)"
for file in "$dir"/seafood-*.dump; do
  [[ -f $file && ! -L $file ]] || continue
  base=${file##*/}
  [[ $base =~ ^seafood-([0-9]{8})-([0-9]{2})([0-9]{2})([0-9]{2})-[0-9a-f]{64}\.dump$ ]] || continue
  day=${BASH_REMATCH[1]}
  when="$day ${BASH_REMATCH[2]}:${BASH_REMATCH[3]}:${BASH_REMATCH[4]}"
  [[ $day < $cutoff ]] || continue
  date -d "$when" >/dev/null 2>&1 || continue
  rm -- "$file"
  log "EXPIRED $base"
done
