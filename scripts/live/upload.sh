#!/bin/bash
# Uploads the code of master to the live server (GO-LIVE-DATA-SAFETY.md), for whichever Claude account is the uploader today.
#   bash scripts/live/upload.sh <label> [base-commit]
# Run it from a checkout of master that is pushed (HEAD == origin/master, nothing uncommitted). It:
#  1. takes the upload lock on the server (Production/tmp/upload-lock.txt); another upload less than 45 minutes old stops it,
#  2. finds the commit live runs (Production/tmp/live-commit.txt, written by the last upload; or the base given),
#  3. zips the data folder and the code to ~/backups (before anything changes),
#  4. checks that every file it will replace is on live exactly as in that commit, or already as in master after an interrupted
#     upload (a file changed on the server by hand stops it),
#  5. uploads the changed files and reads each one back,
#  6. restarts the app (Production/tmp/restart.txt) and watches /healthz,
#  7. writes the new live commit and frees the lock.
# Needs CPANEL_USERNAME, CPANEL_TOKEN and NIEC_LIVE_URL in the environment. Never prints them.
set -u
LABEL=${1:?give a label, e.g. wave62}
ROOT=$(git rev-parse --show-toplevel) || exit 1
cd "$ROOT"
PY="python3 $ROOT/scripts/live/cpanel.py"
WORK=$(mktemp -d)
WHO="${CLAUDE_SESSION_NAME:-$(hostname)}"

git fetch -q origin master
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "STOP: uncommitted changes. Commit and push first."; exit 1; }
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/master)" ] || { echo "STOP: HEAD is not origin/master. Merge into master and push first (only master goes live)."; exit 1; }

# 1. The lock.
if $PY read tmp/upload-lock.txt > "$WORK/lock" 2>/dev/null; then
  age=$(python3 -c "import sys,datetime;t=open(sys.argv[1]).read().split()[0];print(int((datetime.datetime.now(datetime.timezone.utc)-datetime.datetime.fromisoformat(t.replace('Z','+00:00'))).total_seconds()))" "$WORK/lock" 2>/dev/null || echo 99999)
  # UPLOAD_TAKE_LOCK=1 only on the owner's word that the other account is not uploading (TEAM-WORKING.md section 2).
  if [ "$age" -lt 2700 ] && [ "${UPLOAD_TAKE_LOCK:-}" != 1 ]; then echo "STOP: another upload is going (lock: $(cat "$WORK/lock"), ${age}s ago). Wait, or ask the owner. Only if you know that upload stopped (no upload.sh running), run again with UPLOAD_TAKE_LOCK=1."; exit 1; fi
fi
echo "$(date -u +%FT%TZ) $WHO $LABEL" > "$WORK/upload-lock.txt"
$PY put "$WORK/upload-lock.txt" Production/tmp > /dev/null
free_lock() { : > "$WORK/empty"; echo "2000-01-01T00:00:00Z free" > "$WORK/upload-lock.txt"; $PY put "$WORK/upload-lock.txt" Production/tmp > /dev/null; }
trap free_lock EXIT

# 2. The live commit.
BASE=${2:-}
if [ -z "$BASE" ]; then BASE=$($PY read tmp/live-commit.txt 2>/dev/null | tr -d ' \n'); fi
[ -n "$BASE" ] || { echo "STOP: no live commit known. Give it: upload.sh $LABEL <commit live runs>."; exit 1; }
git cat-file -e "$BASE^{commit}" 2>/dev/null || { echo "STOP: $BASE is not a commit here (a code id from /healthz is not a commit)."; exit 1; }
git merge-base --is-ancestor "$BASE" HEAD || { echo "STOP: live ($BASE) is not in master's history. Ask the owner which code is live."; exit 1; }
echo "live runs $BASE; uploading $(git rev-parse --short HEAD)"

# The files: code only (no scripts, tests, notes or screenshots), plus the partner logos.
{ git diff --name-only --diff-filter=AMR "$BASE" HEAD | grep -v '^scripts/\|^test/\|^qa-shots/\|^\.\|\.md$\|\.png$\|\.jpg$'; git diff --name-only --diff-filter=AMR "$BASE" HEAD | grep '^student-details/partner-logos/'; } | sort -u > "$WORK/files"
[ -s "$WORK/files" ] || { echo "NOTHING TO UPLOAD"; exit 0; }
echo "files: $(wc -l < "$WORK/files")"

same_on_live() { # <path> <local file with the expected bytes>
  case "$1" in
    *.png|*.jpg|*.jpeg|*.gif|*.webp|*.woff|*.woff2|*.ico|*.pdf) s=$($PY size "$1" 2>/dev/null) || return 1; [ "$s" = "$(stat -c %s "$2")" ];;
    *) $PY read "$1" > "$WORK/live.tmp" 2>/dev/null || return 1; cmp -s "$WORK/live.tmp" "$2";;
  esac
}

# 3. Backups.
TS=$(date -u +%Y-%m-%d-%H%M)
for pair in niec:data Production:production-code; do
  $PY api2 Fileman fileop op=compress metadata=zip sourcefiles=/home2/studentr/${pair%%:*} destfiles=/home2/studentr/backups/${pair##*:}-$TS-before-$LABEL.zip doubledecode=0 > /dev/null
done
$PY uapi Fileman list_files dir=/home2/studentr/backups | python3 -c "import json,sys;l=[f for f in json.load(sys.stdin)['data'] if sys.argv[1] in f['file']];[print('backup',f['file'],f['size']) for f in l];sys.exit(0 if len(l)==2 else 1)" "$TS-before-$LABEL" || { echo "STOP: the two backups were not made."; exit 1; }

# 4. Live is what master had at BASE.
bad=0
while read -r f; do
  if git cat-file -e "$BASE:$f" 2>/dev/null; then git show "$BASE:$f" > "$WORK/base.tmp"; same_on_live "$f" "$WORK/base.tmp" || same_on_live "$f" "$f" || { echo "LIVE DIFFERS FROM $BASE: $f"; bad=1; }; fi
done < "$WORK/files"
[ $bad = 0 ] || { echo "STOP: a file on live was changed outside master. Download it, merge it into master, then upload."; exit 1; }

# 5. Upload and read back.
while read -r f; do
  for t in 1 2 3; do $PY put "$f" "Production/$(dirname "$f")" > /dev/null; same_on_live "$f" "$f" && break; echo "retry $f"; sleep 5; done
done < "$WORK/files"
bad=0; while read -r f; do same_on_live "$f" "$f" || { echo "READBACK DIFF $f"; bad=1; }; done < "$WORK/files"; echo "readback-bad=$bad"
[ $bad = 0 ] || { echo "STOP: not restarted. The backups are in ~/backups."; exit 1; }

# 6. Restart and watch.
# The restart write can fail once on its own (10 Dec 2026: a 308 from cPanel, and the old code kept running): it is tried up to three
# times, and the upload counts only once /healthz says the app started again after it.
since_of() { curl -s -m 20 "$NIEC_LIVE_URL/healthz" | python3 -c 'import json,sys;print(json.load(sys.stdin)["since"])' 2>/dev/null; }
OLD_SINCE=$(since_of); restarted=0
for t in 1 2 3; do
  date -u +%FT%TZ > "$WORK/restart.txt"; $PY put "$WORK/restart.txt" Production/tmp > /dev/null 2>&1 || { echo "restart write failed, retry $t"; sleep 5; continue; }
  for i in 1 2 3 4 5 6 7 8; do sleep 10; curl -s -m 20 "$NIEC_LIVE_URL/healthz" | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d["since"],d["code"],d["uptimeS"])' 2>&1 | head -1
    NEW_SINCE=$(since_of); if [ -n "$NEW_SINCE" ] && [ "$NEW_SINCE" != "$OLD_SINCE" ]; then restarted=1; break; fi; done
  [ $restarted = 1 ] && break
done
# The host often starts the app twice, about 20 s apart (10 Dec 2026): wait until the same start has held for 150 s (11 Dec 2026: it started three times over three minutes once), so the check that
# follows does not land in the second start.
if [ $restarted = 1 ]; then
  held=0; last=$(since_of)
  for i in $(seq 1 36); do sleep 10; now=$(since_of); if [ -n "$now" ] && [ "$now" = "$last" ]; then held=$((held+10)); else held=0; last=$now; fi; [ $held -ge 150 ] && break; done
  echo "settled: up since $last"
fi
[ $restarted = 1 ] || { echo "STOP: the files are uploaded but the app did not restart (healthz 'since' unchanged). Write Production/tmp/restart.txt again and watch /healthz; live-commit.txt was NOT changed."; exit 1; }

# 7. The new live commit (the next upload compares with it).
git rev-parse HEAD > "$WORK/live-commit.txt"; $PY put "$WORK/live-commit.txt" Production/tmp > /dev/null || { echo "STOP: live-commit.txt was not written; write it by hand: $(git rev-parse HEAD)"; exit 1; }
echo "live now runs $(git rev-parse --short HEAD). Check it (scripts/live/drawcheck.js) and write the wave in OVERNIGHT-2026-12-07.md / TEAM-WORKING.md."
