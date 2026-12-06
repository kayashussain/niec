#!/usr/bin/env bash
# Runs ON THE LIVE SERVER, started by the "Go live" GitHub workflow (.github/workflows/go-live.yml) over SSH. Read GO-LIVE.md.
#
# Order: checks -> quiet check -> counts before -> dated backups (tested) -> new code in place -> restart -> wait until the new
# code answers /healthz -> counts after, compared file by file -> sign-in page check. The data folder is only ever read and zipped.
#
# Settings (environment): APP_DIR (the code folder, required), HEALTH_URL (the live /healthz address, required), NEW_SHA,
# INCOMING (folder holding code.tar.gz, deleted.txt and data-counts.js), DATA_DIR and INCENTIVE_DIR (optional: found by
# themselves), DRY_RUN=yes (stop after the backups), QUIET_MINUTES (10), QUIET_WAIT_MINUTES (30), STOP_OLD (yes),
# STAY_UP_SECONDS (120: how long the new code must stay up before the counts after).
set -euo pipefail

say()  { printf '%s  %s\n' "$(date '+%H:%M:%S')" "$*"; }
stop() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }

: "${APP_DIR:?APP_DIR is not set}" "${HEALTH_URL:?HEALTH_URL is not set}" "${NEW_SHA:?NEW_SHA is not set}" "${INCOMING:?INCOMING is not set}"
DRY_RUN="${DRY_RUN:-no}"; QUIET_MINUTES="${QUIET_MINUTES:-10}"; QUIET_WAIT_MINUTES="${QUIET_WAIT_MINUTES:-30}"; STOP_OLD="${STOP_OLD:-yes}"
SHORT="${NEW_SHA:0:7}"
STAMP="$(date '+%Y-%m-%d-%H%M')"
BK="$HOME/backups"
CHANGED=no   # becomes yes the moment the live code folder is touched

# One go-live at a time.
LOCK="$HOME/.go-live.lock"
mkdir "$LOCK" 2>/dev/null || stop "another go-live is running (or one stopped hard: remove $LOCK once you are sure none runs)."
trap 'rmdir "$LOCK" 2>/dev/null || true; rm -rf "$INCOMING"; if [ "$CHANGED" = yes ] && [ "${DONE:-no}" != yes ]; then echo "The new code IS in the live folder; see above where it stopped." >&2; fi' EXIT

# Node: on cPanel it lives in the app's own nodevenv, which an SSH login does not switch on.
if ! command -v node >/dev/null 2>&1; then
  ACT="$(ls -d "$HOME"/nodevenv/*/*/bin/activate 2>/dev/null | sort -V | tail -1 || true)"
  [ -n "$ACT" ] || stop "node was not found (no nodevenv under $HOME/nodevenv)."
  # shellcheck disable=SC1090
  set +u; source "$ACT"; set -u
fi
say "node $(node -v)"

# --- 1. Checks: nothing has changed yet -----------------------------------------------------------------------------------
APP_DIR="$(cd "$APP_DIR" && pwd -P)" || stop "the code folder APP_DIR does not exist."
[ -f "$APP_DIR/student-details/server.js" ] || stop "$APP_DIR is not the portal's code folder (no student-details/server.js)."
if [ -z "${DATA_DIR:-}" ]; then
  [ -s "$APP_DIR/student-details/.data-folder" ] || stop "the data folder is not known: set the LIVE_DATA_DIR secret (no student-details/.data-folder note)."
  DATA_DIR="$(cat "$APP_DIR/student-details/.data-folder")"
fi
DATA_DIR="$(cd "$DATA_DIR" && pwd -P)" || stop "the data folder $DATA_DIR does not exist."
[ -f "$DATA_DIR/data.json" ] || ls "$DATA_DIR"/*.sqlite >/dev/null 2>&1 || stop "the data folder holds no students; is it the right one?"
case "$DATA_DIR/" in "$APP_DIR/"*) stop "the data folder is inside the code folder; it must be moved out first (ask the owner)." ;; esac
INCENTIVE_DIR="${INCENTIVE_DIR:-$DATA_DIR/../counselor-incentive}"
if [ -d "$INCENTIVE_DIR" ]; then INCENTIVE_DIR="$(cd "$INCENTIVE_DIR" && pwd -P)"; else say "No Incentive data folder at $INCENTIVE_DIR (left out)."; INCENTIVE_DIR=""; fi
say "Code folder:  $APP_DIR"
say "Data folder:  $DATA_DIR"
say "Incentive:    ${INCENTIVE_DIR:-none}"
[ -f "$INCOMING/code.tar.gz" ] || stop "the new code package did not arrive."

health_code() { local body; body="$(curl -fsS --max-time 20 "$HEALTH_URL" 2>/dev/null || true)"; printf '%s' "$body" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log(j.ok?j.code:"down")}catch(e){console.log("down")}})'; }
OLD_CODE="$(health_code || echo down)"
[ "$OLD_CODE" != down ] || stop "the live portal does not answer $HEALTH_URL as ok right now; find out why first (nothing was changed)."
say "Live now: code $OLD_CODE, commit $(cat "$APP_DIR/.live-commit" 2>/dev/null || echo 'not noted')"

mkdir -p "$BK"
DATA_KB="$(du -sk "$DATA_DIR" | cut -f1)"; FREE_KB="$(df -Pk "$BK" | awk 'NR==2{print $4}')"
say "Data folder $((DATA_KB / 1024)) MB; free $((FREE_KB / 1024)) MB"
[ "$FREE_KB" -gt $((DATA_KB * 2 + 512000)) ] || stop "not enough free disk for the backups (need twice the data folder plus 500 MB); tell the owner."

# --- 2. Quiet check: nobody saved students, tasks or bookings in the last QUIET_MINUTES minutes -------------------------------
newest_save() { local n=0 t f; for f in data.json cards.json planning.json mock-bookings.json; do [ -f "$DATA_DIR/$f" ] || continue; t="$(stat -c %Y "$DATA_DIR/$f")"; [ "$t" -gt "$n" ] && n="$t"; done; echo "$n"; }
WAITED=0
while :; do
  AGO=$(( ($(date +%s) - $(newest_save)) / 60 ))
  [ "$AGO" -ge "$QUIET_MINUTES" ] && break
  [ "$WAITED" -ge "$QUIET_WAIT_MINUTES" ] && stop "people are still saving (last save $AGO min ago, waited $WAITED min). Run it again later, at a quiet time. Nothing was changed."
  say "Last save $AGO min ago: waiting for $QUIET_MINUTES quiet minutes..."
  sleep 60; WAITED=$((WAITED + 1))
done
say "Quiet: last save $AGO min ago."

# --- 3. Counts before, then dated backups, each one tested ---------------------------------------------------------------
cp "$INCOMING/data-counts.js" "$BK/.data-counts.js"
BEFORE="$BK/counts-$STAMP-before-$SHORT.txt"
node "$BK/.data-counts.js" "$DATA_DIR" ${INCENTIVE_DIR:+"$INCENTIVE_DIR"} > "$BEFORE"
say "Counts noted: $BEFORE"

backup() { # name folder [exclude...]
  local name="$1" dir="$2"; shift 2
  local out="$BK/$name-$STAMP-before-$SHORT"
  if command -v zip >/dev/null 2>&1; then
    local ex=(-x "*.sock"); for e in "$@"; do ex+=("$e"); done
    (cd "$(dirname "$dir")" && zip -qr -y "$out.zip" "$(basename "$dir")" "${ex[@]}") || stop "the $name backup could not be made. Nothing was changed."
    unzip -tq "$out.zip" >/dev/null || stop "the $name backup does not test as whole. Nothing was changed."
    say "Backup made and tested: $out.zip ($(du -h "$out.zip" | cut -f1))"
  else
    local ex=(--exclude="*.sock"); for e in "$@"; do ex+=(--exclude="${e//\*/}"); done
    tar -czf "$out.tar.gz" -C "$(dirname "$dir")" "${ex[@]}" "$(basename "$dir")" || stop "the $name backup could not be made. Nothing was changed."
    tar -tzf "$out.tar.gz" >/dev/null || stop "the $name backup does not test as whole. Nothing was changed."
    say "Backup made and tested: $out.tar.gz ($(du -h "$out.tar.gz" | cut -f1))"
  fi
}
backup data "$DATA_DIR"
[ -n "$INCENTIVE_DIR" ] && backup incentive "$INCENTIVE_DIR"
backup code "$APP_DIR" "*/node_modules/*" "*/tmp/*"
# Keep the newest 8 go-live backups of each kind; older ones (and their counts) are removed to spare the disk.
for kind in data incentive code; do { ls -1t "$BK"/$kind-*-before-* 2>/dev/null || true; } | tail -n +9 | xargs -r rm -f; done
{ ls -1t "$BK"/counts-*.txt 2>/dev/null || true; } | tail -n +33 | xargs -r rm -f

if [ "$DRY_RUN" = yes ]; then DONE=yes; say "Dry run: checks, counts and backups done. The live code was NOT changed."; exit 0; fi

# --- 4. The new code in place --------------------------------------------------------------------------------------------
STAGE="$INCOMING/stage"; mkdir -p "$STAGE"
tar -xzf "$INCOMING/code.tar.gz" -C "$STAGE"
[ -f "$STAGE/student-details/server.js" ] || stop "the new code package is incomplete. Nothing was changed."
if [ -n "$(grep -rlI $'\r' "$STAGE" --include='*.js' --include='*.html' --include='*.css' 2>/dev/null || true)" ]; then
  stop "the new code has Windows line ends (the 2 Dec sign-in fault). Nothing was changed."
fi
shopt -s nullglob
for f in "$STAGE"/student-details/*.json "$STAGE"/student-details/*.jsonl; do
  case "$(basename "$f")" in fact-seed-*|apply-through-seed.json|package.json) ;; *) stop "the package holds a data file ($(basename "$f")). Nothing was changed." ;; esac
done
shopt -u nullglob
# The app's processes now running (node, or Passenger's "NodeApp" for this folder), to know an old one if it keeps serving.
OLD_PIDS=""
for p in $(pgrep -f "$APP_DIR" 2>/dev/null || true); do
  [ "$p" = "$$" ] && continue
  case "$(ps -o comm= -p "$p" 2>/dev/null || true) $(tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null || true)" in *node*|*Node*|*Passenger*) OLD_PIDS="$OLD_PIDS $p" ;; esac
done
CHANGED=yes
cp -R "$STAGE"/. "$APP_DIR"/
if [ -s "$INCOMING/deleted.txt" ]; then
  while IFS= read -r rel; do
    case "$rel" in ''|*..*|/*) continue ;; student-details/*|shared/*|counselor-incentive/*) ;; *) continue ;; esac
    [ -f "$APP_DIR/$rel" ] && rm -f "$APP_DIR/$rel" && say "Removed (deleted in this release): $rel"
  done < "$INCOMING/deleted.txt"
fi
echo "$NEW_SHA" > "$APP_DIR/.live-commit"
EXPECT="$(node -e 'console.log(require(process.argv[1]+"/student-details/version-guard").codeFingerprint(process.argv[1]).slice(0,8))' "$APP_DIR")"
say "New code in place: commit $SHORT, expected code $EXPECT (was $OLD_CODE)"

# --- 5. Restart and wait until the new code answers ----------------------------------------------------------------------
mkdir -p "$APP_DIR/tmp"; touch "$APP_DIR/tmp/restart.txt"
say "Restart asked (tmp/restart.txt)."
wait_for() { local mins="$1" i=0; while [ "$i" -lt $((mins * 4)) ]; do [ "$(health_code || echo down)" = "$EXPECT" ] && return 0; sleep 15; i=$((i + 1)); done; return 1; }
if ! wait_for 10; then
  if [ "$STOP_OLD" = yes ] && [ -n "$OLD_PIDS" ]; then
    # The old-process trap (3 Dec): a process of the old code kept serving. Stopped politely (TERM: it saves and keeps its last
    # versions for pages that are behind), only processes that were already running before the upload.
    for p in $OLD_PIDS; do kill -0 "$p" 2>/dev/null && { say "Old process $p still running: asking it to stop (TERM)."; kill -TERM "$p" || true; }; done
    curl -fsS --max-time 20 "$HEALTH_URL" >/dev/null 2>&1 || true
    wait_for 5 || stop "the new code ($EXPECT) does not answer after 15 minutes (now: $(health_code || echo down)). Check cPanel > Setup Node.js App and the app's stderr.log; the backups are in $BK."
  else
    stop "the new code ($EXPECT) does not answer after 10 minutes (now: $(health_code || echo down)). Check cPanel > Setup Node.js App; the backups are in $BK."
  fi
fi
say "The new code answers /healthz ($EXPECT)."
# It often restarts a few times in the first minutes: it must still be up two minutes later.
STAY="${STAY_UP_SECONDS:-120}"
sleep "$STAY"
[ "$(health_code || echo down)" = "$EXPECT" ] || { sleep "$STAY"; [ "$(health_code || echo down)" = "$EXPECT" ] || stop "the new code did not stay up (now: $(health_code || echo down)). Check the app's stderr.log; the backups are in $BK."; }
say "Still up after two minutes."

# --- 6. Counts after, compared; the sign-in page ------------------------------------------------------------------------
AFTER="$BK/counts-$STAMP-after-$SHORT.txt"
node "$BK/.data-counts.js" "$DATA_DIR" ${INCENTIVE_DIR:+"$INCENTIVE_DIR"} > "$AFTER"
RESULT=0; node "$BK/.data-counts.js" --compare "$BEFORE" "$AFTER" || RESULT=$?
BASE="${HEALTH_URL%/healthz}"
PAGE="$(curl -fsSL --max-time 20 "$BASE/login" 2>/dev/null || true)"
if printf '%s' "$PAGE" | grep -qi 'password'; then say "Sign-in page answers and shows its boxes."; else say "WARNING: the sign-in page did not show a password box at $BASE/login (check it in a browser)."; RESULT=4; fi
DONE=yes
echo
say "LIVE: commit $SHORT, code $EXPECT. Backups and counts in $BK (*-$STAMP-*)."
[ "$RESULT" -eq 0 ] || stop "the new code is live but a check above needs a look (counts or sign-in page). Do not restore anything without the owner's yes."
