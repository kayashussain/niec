---
name: niec-release
description: Merge finished work into master, run the full tests, upload Student Recruit 360 to the live server and check it. Use whenever the owner says "push it live", "upload", "make it live", or work on a branch is finished and tested.
---

# Releasing Student Recruit 360 (one "wave")

Follow TEAM-WORKING.md (two Claude accounts; master is the truth; one uploader at a time). Never skip a step.

## 1. Merge
- `git fetch origin`. Work in a checkout of master. Merge each finished branch: `git merge --no-edit origin/<branch>`.
- Conflicts that are expected:
  - `shared/header.js`, `shared/chrome.css`, `shared/dark.css`: version stamps or generated output. Take ours
    (`git checkout --ours <file>`), then rebuild: `node scripts/build-chrome.js && node scripts/build-dark.js`.
  - `CLAUDE.md`: keep BOTH sides (each branch adds its own numbered answer), in number order.
  - Anything else: read both sides and keep both changes; never drop the other account's work.
- After any style change or merge touching styles, run the two build scripts and commit the result.
- **After every merge, before committing:** `git diff --name-only --diff-filter=U` must be empty and
  `git grep -nE '^(<<<<<<<|>>>>>>>) '` must find nothing. Never run a merge inside a background command whose output you do not
  read (on 10 Dec 2026 a conflict went unseen and merge markers reached master).

## 2. Test
- `npm i axe-core@4.14.1 --no-save` once per checkout, then `npm test > ../npmtest.log 2>&1` (about 20 minutes, ~1,140 tests;
  run it in the background and wait for `# fail` in the log).
- Every failure is read. A test that fails only under load (browser tests such as `deep2-c-frontend`) is re-run alone; if it
  passes alone it is a timing failure, say so. Anything else is fixed (with its test) before uploading.
- Common real failures: a new top-level address missing from `student-details/base-path.js` ROUTES; a literal en or em dash
  in a source file (write –); a test expecting an old rule after an owner answer changed it (update the test, with a
  comment naming the answer).

## 3. Upload
- Push master first (`git push origin HEAD:master`). Then `bash scripts/live/upload.sh wave<N>`.
- Do not upload while the Thursday partner refresh runs (Universities > Data readings; about 20 minutes on Thursday from
  2 a.m. Nepal time, or after Admin's "Try again now"): the restart cuts it off (it resumes after 40 minutes by itself).
- The script stops on: someone else's upload lock (wait), uncommitted or unpushed work, a live file changed outside master
  (download it, merge it into master, then upload), a failed read-back (nothing restarted; backups are in ~/backups).
- The host often restarts the app once more a few minutes after an upload, and a request in that minute can fail or say
  "Please log in again". Wait until /healthz answers, then check.

## 4. Check live (read only)
- Use the niec-live-check skill: every Admin page, the pages the change touched, as each team it touches.
- A fault found on live is fixed on a branch, tested, and uploaded as the next wave the same way.

## 5. Record
- `OVERNIGHT-2026-12-07.md`: one line per wave (what went live, the commit).
- `TEAM-WORKING.md` section 4: the line for the work, state "live".
- Tell the owner in plain words: what is live, what was checked, what is waiting for their answer.

- **Never run upload.sh under a short `timeout`** (11 Dec 2026): `timeout 1100 bash scripts/live/upload.sh` cut wave 82 (75 files, after the backups) halfway; live then held a mix of old and new files under the old running code. Run it with no `timeout` (in the background with a long tool limit). If one is ever cut, check the lock and /healthz, then run it again at once: it accepts files that already match the new code.
