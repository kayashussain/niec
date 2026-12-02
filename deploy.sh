#!/usr/bin/env bash
# One-command update + (re)start for a VPS / server terminal.
#
#   ./deploy.sh --backup-done [branch]          (or: SR360_BACKUP_DONE=yes ./deploy.sh [branch])
#
# Read GO-LIVE-DATA-SAFETY.md first. The script refuses to run until you confirm the backup of step 2 is made.
# The new code is tested in a separate temporary folder first; the live folder changes only when every test passes, so a
# failed test never leaves untested code on disk for the next crash-restart to pick up.
# Needs Node 18+ and git. Uses pm2 (installed automatically via npm if missing) to keep the app running.
set -euo pipefail
cd "$(dirname "$0")"
LIVE_DIR="$(pwd -P)"

BRANCH="master"   # the one and only branch the live code comes from
BACKUP_DONE="${SR360_BACKUP_DONE:-}"
for arg in "$@"; do
  case "$arg" in
    --backup-done) BACKUP_DONE="yes" ;;
    -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
    -*) echo "Unknown option: $arg (see ./deploy.sh --help)" >&2; exit 2 ;;
    *) BRANCH="$arg" ;;
  esac
done
PORT="${PORT:-8080}"
DATA_ROOT="${DATA_ROOT:-$HOME/niec-data}"   # data lives OUTSIDE the repo so updates never touch it

cat <<'EOF'
Before this upload (GO-LIVE-DATA-SAFETY.md, "Before the upload"):
  1. Quiet time: everyone has finished, seen "All changes saved", and closed the portal.
  2. Back up, and keep both copies: Activity -> Restore data -> Back up now (write down the counts), AND a dated ZIP of
     the whole data folder and the Incentive data folder, kept outside the code folder and outside the public web folder.
  3. Read what the new code changes in saved data at start (the list is printed below, before anything changes).
EOF

if [ "$BACKUP_DONE" != "yes" ]; then
  echo >&2
  echo "Stopped: nothing was changed. Make the backups of step 2 first, then run ./deploy.sh --backup-done $BRANCH" >&2
  exit 1
fi

# The data folder must be outside the code folder: a data folder inside it could be overwritten by git.
mkdir -p "$DATA_ROOT/student-details" "$DATA_ROOT/counselor-incentive"
DATA_REAL="$(cd "$DATA_ROOT" && pwd -P)"
case "$DATA_REAL/" in
  "$LIVE_DIR/"*) echo "Stopped: the data folder ($DATA_REAL) is inside the code folder. Move it out first." >&2; exit 1 ;;
esac

# Local edits to tracked files in the live folder would be thrown away by the switch below, silently. Stop instead.
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Stopped: the live folder has changes that are not in git (git status). Nothing was changed." >&2
  exit 1
fi

git fetch origin "$BRANCH"
TARGET="$(git rev-parse "origin/$BRANCH^{commit}")"
CURRENT="$(git rev-parse HEAD)"
echo
echo "Live now: $(git log -1 --format='%h %s' "$CURRENT")"
echo "New:      $(git log -1 --format='%h %s' "$TARGET")"
echo "Files that can change saved data at start (step 3; read each change, and ask the owner if one rewrites or removes data):"
git diff --stat "$CURRENT" "$TARGET" -- student-details/facts.js student-details/fact-seed-partners.json student-details/partner-tidy.js \
  student-details/data-tidy.js student-details/workbook.js student-details/apply-through.js student-details/apply-through-seed.json \
  student-details/server.js || true

# Test the new code in its own temporary folder. The data folder settings are removed for the tests, so no test can ever
# read or write the live data.
TEST_DIR="$(mktemp -d "${TMPDIR:-/tmp}/sr360-deploy-XXXXXX")"
cleanup() { git worktree remove --force "$TEST_DIR" >/dev/null 2>&1 || rm -rf "$TEST_DIR"; git worktree prune >/dev/null 2>&1 || true; }
trap cleanup EXIT
git worktree add --quiet --detach "$TEST_DIR" "$TARGET"
echo
echo "Testing $(git rev-parse --short "$TARGET") in $TEST_DIR ..."
if ! (cd "$TEST_DIR" && env -u STUDENT_DETAILS_DATA_DIR -u COUNSELOR_DATA_DIR -u DATA_ROOT -u PORT \
        sh -c 'npm install --omit=dev --no-audit --no-fund && npm test --silent'); then
  echo "Stopped: the tests failed. The live code was NOT changed and is still $(git rev-parse --short "$CURRENT")." >&2
  exit 1
fi

# Every test passed: only now does the live folder change. Not "git pull": master may be rebuilt from the start; the data is
# outside git and never touched.
git checkout --quiet "$BRANCH" 2>/dev/null || git checkout --quiet -b "$BRANCH" "$TARGET"
git reset --quiet --hard "$TARGET"
npm install --omit=dev --no-audit --no-fund

command -v pm2 >/dev/null || npm install -g pm2

after() {
  cat <<'EOF'

After the upload (GO-LIVE-DATA-SAFETY.md, "After the upload"):
  1. No app process started before the upload is still running (ask the owner before stopping one).
  2. Open /healthz, then log in.
  3. Compare every count with the ones written down; open a few recently changed students, tasks and university pages.
  4. Read the new Activity entries from "Student Recruit 360 (automatic)", and add a line to the Record table.
EOF
}

if pm2 describe niec >/dev/null 2>&1; then
  pm2 reload niec --update-env
  pm2 save
  echo "Reloaded $(git rev-parse --short HEAD). Logs: pm2 logs niec"
  after
  exit 0
fi

PORT="$PORT" \
STUDENT_DETAILS_DATA_DIR="$DATA_ROOT/student-details" COUNSELOR_DATA_DIR="$DATA_ROOT/counselor-incentive" \
  pm2 start gateway/server.js --name niec
pm2 save
echo "Running $(git rev-parse --short HEAD) on port $PORT. Logs: pm2 logs niec"
after
