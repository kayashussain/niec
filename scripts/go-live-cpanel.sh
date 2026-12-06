#!/usr/bin/env bash
# Puts one commit of GitHub master live on the cPanel server, in one command, from the cPanel Terminal:
#
#   curl -fsSL https://raw.githubusercontent.com/kayashussain/niec/master/scripts/go-live-cpanel.sh | bash -s <full commit> <expected code>
#
# Follows GO-LIVE-DATA-SAFETY.md: an upload changes code only, live data stays complete. The data folder is only read and zipped.
# Order: find the folders -> checks -> quiet check -> counts before -> dated backups, each tested -> new code (only student-details,
# shared, counselor-incentive and package.json) -> restart -> wait until /healthz shows the expected code -> counts after -> sign-in.
# If any check fails before "New code in place", nothing was changed. It never deletes, moves or renames the data folder.
set -euo pipefail

SHA="${1:?the full commit to put live}"
EXPECT="${2:-}"                      # the first 8 characters of the new code's fingerprint (/healthz "code"), from the session
HEALTH_URL="${HEALTH_URL:-https://studentrecruit360.com/niec/healthz}"
LOGIN_URL="${LOGIN_URL:-https://studentrecruit360.com/niec/login}"
QUIET_MINUTES="${QUIET_MINUTES:-10}"; QUIET_WAIT_MINUTES="${QUIET_WAIT_MINUTES:-30}"
SHORT="${SHA:0:7}"; STAMP="$(date '+%Y-%m-%d-%H%M')"; BK="$HOME/backups"
say()  { printf '%s  %s\n' "$(date '+%H:%M:%S')" "$*"; }
stop() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }
WORK="$(mktemp -d "$HOME/.go-live-XXXXXX")"; CHANGED=no
trap 'rm -rf "$WORK"; if [ "$CHANGED" = yes ] && [ "${DONE:-no}" != yes ]; then echo "The new code IS in the live folder; see above where it stopped. The backups are in $BK." >&2; fi' EXIT
case "$SHA" in *[!0-9a-f]*|"") stop "the commit must be a full 40-character id." ;; esac
[ "${#SHA}" -eq 40 ] || stop "the commit must be a full 40-character id."

# Node: on cPanel it lives in the app's own nodevenv, which a Terminal login does not switch on.
if ! command -v node >/dev/null 2>&1; then
  ACT="$(ls -d "$HOME"/nodevenv/*/*/bin/activate "$HOME"/nodevenv/*/*/*/bin/activate 2>/dev/null | sort -V | tail -1 || true)"
  [ -n "$ACT" ] || stop "node was not found (no nodevenv under $HOME/nodevenv)."
  set +u; . "$ACT"; set -u
fi
say "node $(node -v)"

# --- 1. The folders: found, never guessed ---------------------------------------------------------------------------------
mapfile -t CANDS < <(find "$HOME" -maxdepth 4 -path "$HOME/backups" -prune -o -path "$HOME/nodevenv" -prune -o -path '*/.go-live-*' -prune \
  -o -type f -path '*/student-details/server.js' -print 2>/dev/null | while read -r f; do d="$(dirname "$(dirname "$f")")"; \
  [ -s "$d/student-details/.data-folder" ] && [ -f "$d/package.json" ] && echo "$d"; done | grep -v '\.backup-' | sort -u)
[ "${#CANDS[@]}" -eq 1 ] || { printf '  %s\n' "${CANDS[@]:-none}" >&2; stop "expected exactly one live code folder (with student-details/.data-folder), found ${#CANDS[@]}. Nothing was changed."; }
APP_DIR="$(cd "${CANDS[0]}" && pwd -P)"
DATA_DIR="$(cd "$(cat "$APP_DIR/student-details/.data-folder")" && pwd -P)" || stop "the data folder in .data-folder does not exist."
[ -f "$DATA_DIR/data.json" ] || ls "$DATA_DIR"/*.sqlite >/dev/null 2>&1 || stop "the data folder holds no students; is it the right one? Nothing was changed."
case "$DATA_DIR/" in "$APP_DIR/"*) stop "the data folder is inside the code folder; ask the owner. Nothing was changed." ;; esac
INC_DIR="$DATA_DIR/../counselor-incentive"; if [ -d "$INC_DIR" ]; then INC_DIR="$(cd "$INC_DIR" && pwd -P)"; else INC_DIR=""; fi
say "Code folder:  $APP_DIR"
say "Data folder:  $DATA_DIR"
say "Incentive:    ${INC_DIR:-none}"

health_code() { curl -fsS --max-time 20 "$HEALTH_URL" 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log(j.ok?j.code:"down")}catch(e){console.log("down")}})' || echo down; }
OLD_CODE="$(health_code)"
[ "$OLD_CODE" != down ] || stop "the portal does not answer $HEALTH_URL as ok right now; find out why first. Nothing was changed."
say "Live now: code $OLD_CODE, commit $(cat "$APP_DIR/.live-commit" 2>/dev/null || echo 'not noted')"
[ -z "$EXPECT" ] || [ "$OLD_CODE" != "$EXPECT" ] || { say "This code is already live ($EXPECT). Nothing to do."; DONE=yes; exit 0; }

mkdir -p "$BK"
DATA_KB="$(du -sk "$DATA_DIR" | cut -f1)"; FREE_KB="$(df -Pk "$BK" | awk 'NR==2{print $4}')"
say "Data folder $((DATA_KB / 1024)) MB; free $((FREE_KB / 1024)) MB"
[ "$FREE_KB" -gt $((DATA_KB * 2 + 512000)) ] || stop "not enough free disk for the backups (twice the data folder plus 500 MB); tell the owner. Nothing was changed."

# --- 2. The new code: downloaded and checked before anything changes ------------------------------------------------------
curl -fsSL --max-time 300 -o "$WORK/code.tar.gz" "https://codeload.github.com/kayashussain/niec/tar.gz/$SHA" || stop "the code could not be downloaded from GitHub. Nothing was changed."
mkdir "$WORK/new"; tar -xzf "$WORK/code.tar.gz" -C "$WORK/new" --strip-components=1 || stop "the download is not a whole package. Nothing was changed."
for p in student-details/server.js shared/header.js counselor-incentive package.json; do [ -e "$WORK/new/$p" ] || stop "the package has no $p. Nothing was changed."; done
if find "$WORK/new/student-details" "$WORK/new/shared" "$WORK/new/counselor-incentive" -type f \( -name 'data.json' -o -name 'users.json' -o -name '*.sqlite' -o -name 'cards.json' \) | grep -q .; then stop "the package holds a data file. Nothing was changed."; fi
if grep -rlI $'\r' --include='*.js' --include='*.html' --include='*.css' "$WORK/new/student-details" "$WORK/new/shared" "$WORK/new/counselor-incentive" | grep -q .; then stop "the package has Windows line ends (the 2 Dec sign-in fault). Nothing was changed."; fi
NEW_CODE="$(cd "$WORK/new" && node -e 'console.log(require("./student-details/version-guard").codeFingerprint(process.cwd()).slice(0,8))')"
say "New code: $NEW_CODE (commit $SHORT, as packaged)"
[ -z "$EXPECT" ] || [ "$NEW_CODE" = "$EXPECT" ] || stop "the downloaded code is $NEW_CODE, not the expected $EXPECT. Nothing was changed."
say "Files that can change saved data at start, live folder against the new code:"
for f in facts.js fact-seed-partners.json partner-tidy.js data-tidy.js workbook.js apply-through.js apply-through-seed.json server.js version-guard.js store.js; do
  cmp -s "$APP_DIR/student-details/$f" "$WORK/new/student-details/$f" 2>/dev/null && continue
  say "  changed: student-details/$f (read by the session before this run)"
done

# --- 3. Quiet check, counts before, dated backups (each one tested) -------------------------------------------------------
newest_save() { local n=0 t f; for f in data.json cards.json planning.json mock-bookings.json; do [ -f "$DATA_DIR/$f" ] || continue; t="$(stat -c %Y "$DATA_DIR/$f")"; [ "$t" -gt "$n" ] && n="$t"; done; echo "$n"; }
WAITED=0
while :; do
  AGO=$(( ($(date +%s) - $(newest_save)) / 60 ))
  [ "$AGO" -ge "$QUIET_MINUTES" ] && break
  [ "$WAITED" -ge "$QUIET_WAIT_MINUTES" ] && stop "people are still saving (last save $AGO min ago). Run it again at a quiet time. Nothing was changed."
  say "Last save $AGO min ago: waiting for $QUIET_MINUTES quiet minutes..."; sleep 60; WAITED=$((WAITED + 1))
done
say "Quiet: last save $AGO min ago."
counts() { (cd "$1" && find . -maxdepth 2 -type f \( -name '*.json' -o -name '*.jsonl' -o -name '*.sqlite' \) -not -path './version-backups/*' -printf '%p %s\n' | sort); }
BEFORE="$BK/counts-$STAMP-before-$SHORT.txt"; counts "$DATA_DIR" > "$BEFORE"
STUDENTS_BEFORE="$(node -e 'try{const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log((d.sheets||[]).reduce((n,x)=>n+(x.rows||[]).length,0))}catch(e){console.log("?")}' "$DATA_DIR/data.json")"
say "Counts noted: $BEFORE (students: $STUDENTS_BEFORE)"
command -v zip >/dev/null || stop "zip is not installed on the server. Nothing was changed."
ZD="$BK/data-$STAMP-before-$SHORT.zip"; ZC="$BK/code-$STAMP-before-$SHORT.zip"
(cd "$(dirname "$DATA_DIR")" && zip -qr -y "$ZD" "$(basename "$DATA_DIR")" -x '*.sock') || stop "the data backup failed. Nothing was changed."
unzip -tq "$ZD" >/dev/null || stop "the data backup does not test whole. Nothing was changed."
if [ -n "$INC_DIR" ]; then ZI="$BK/incentive-$STAMP-before-$SHORT.zip"; (cd "$(dirname "$INC_DIR")" && zip -qr -y "$ZI" "$(basename "$INC_DIR")" -x '*.sock') && unzip -tq "$ZI" >/dev/null || stop "the Incentive backup failed. Nothing was changed."; fi
(cd "$(dirname "$APP_DIR")" && zip -qr -y "$ZC" "$(basename "$APP_DIR")" -x '*/node_modules/*' '*.sock') && unzip -tq "$ZC" >/dev/null || stop "the code backup failed. Nothing was changed."
say "Backups made and tested: $ZD${ZI:+, $ZI}, $ZC"

# --- 4. New code in place, restart, wait for the new code -----------------------------------------------------------------
CHANGED=yes
for p in student-details shared counselor-incentive; do cp -a "$WORK/new/$p/." "$APP_DIR/$p/"; done
cp -a "$WORK/new/package.json" "$APP_DIR/package.json"
echo "$SHA" > "$APP_DIR/.live-commit"
say "New code in place (files only added or replaced; nothing in the data folder touched)."
# Files in the live code folders that the release does not have (left from older uploads). They are not removed, but they are
# part of the fingerprint /healthz reports, so the code to wait for is the live folder's own.
EXTRA="$(cd "$APP_DIR" && for p in student-details shared counselor-incentive; do find "$p" -maxdepth 1 -type f \( -name '*.js' -o -name '*.html' -o -name '*.css' \); done | while read -r f; do [ -e "$WORK/new/$f" ] || echo "$f"; done)"
[ -z "$EXTRA" ] || { say "Older files in the live folder that this release does not have (left in place; tell the session):"; printf '    %s\n' $EXTRA; }
NEW_CODE="$(cd "$APP_DIR" && node -e 'console.log(require("./student-details/version-guard").codeFingerprint(process.cwd()).slice(0,8))')"
say "The live folder's code is now $NEW_CODE."
for d in "$APP_DIR/student-details/tmp" "$APP_DIR/tmp"; do mkdir -p "$d" && touch "$d/restart.txt"; done
say "Restart asked. Waiting for /healthz to show $NEW_CODE ..."
for i in $(seq 1 60); do C="$(health_code)"; [ "$C" = "$NEW_CODE" ] && break; sleep 10; done
[ "$C" = "$NEW_CODE" ] || stop "after 10 minutes /healthz still shows $C, not $NEW_CODE: an old process may still be serving (the old-process trap of 3 Dec). Ask the owner before stopping it; do not run this again."
say "The new code answers ($NEW_CODE). Checking it stays up for 2 minutes ..."; sleep 120
C="$(health_code)"; [ "$C" = "$NEW_CODE" ] || stop "/healthz shows $C two minutes later. Report this."

# --- 5. Counts after, sign-in page ----------------------------------------------------------------------------------------
AFTER="$BK/counts-$STAMP-after-$SHORT.txt"; counts "$DATA_DIR" > "$AFTER"
STUDENTS_AFTER="$(node -e 'try{const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log((d.sheets||[]).reduce((n,x)=>n+(x.rows||[]).length,0))}catch(e){console.log("?")}' "$DATA_DIR/data.json")"
say "Counts after: $AFTER (students: $STUDENTS_BEFORE before, $STUDENTS_AFTER after)"
MISSING="$(comm -23 <(cut -d' ' -f1 "$BEFORE") <(cut -d' ' -f1 "$AFTER") || true)"
[ -z "$MISSING" ] || { printf '  %s\n' $MISSING >&2; stop "data files present before are missing after. Report this; the backup is $ZD."; }
if [ "$STUDENTS_BEFORE" != "?" ] && [ "$STUDENTS_AFTER" != "?" ] && [ "$STUDENTS_AFTER" -lt "$STUDENTS_BEFORE" ]; then stop "fewer students after ($STUDENTS_AFTER) than before ($STUDENTS_BEFORE). Report this; the backup is $ZD."; fi
curl -fsS --max-time 20 "$LOGIN_URL" | grep -qi 'type="password"' && say "Sign-in page answers with its password box." || say "CHECK: the sign-in page did not show its password box; open it in a browser."
DONE=yes
say "LIVE: commit $SHORT, code $NEW_CODE. Now, as Admin: Log everyone else out, so every open page loads the new code."
