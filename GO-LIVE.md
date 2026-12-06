# Going live

**Every Claude session reads this before putting code on the live server.** It works the same from any computer, any cloud
session and any Claude account that has this repository: nothing here needs the owner's own computer.

The rule (owner, 27 November 2026): **an upload changes code only. Live data stays complete.** If any check fails, stop.

This repository is public: it holds no server address, path, login or password. Those are GitHub secrets (below), which a
workflow can use but nobody can read back, not even Claude.

## For Claude: how to go live

The owner has said once and for all (6 Dec 2026): **when the owner says "make it live" (or "go live", "put it live"), Claude does
it with the Go live workflow below and does not ask how.** That one sentence covers merging the session's pull request into
`master` and running the workflow. Claude still asks first when step 2 finds a change that rewrites or removes saved data.

1. **Finish the work.** `npm test` passes; the work is committed and pushed; its pull request is merged into `master` (only
   `master` goes live: the workflow refuses anything else). Merge with `gh api -X PUT repos/kayashussain/niec/pulls/<n>/merge -f merge_method=merge`.
2. **Read what changes saved data at start.** `LIVE` is the last commit in the Record below (or the server's `.live-commit`):

   ```bash
   git fetch origin master
   git diff --stat LIVE origin/master -- student-details/facts.js student-details/fact-seed-partners.json student-details/partner-tidy.js student-details/data-tidy.js student-details/workbook.js student-details/apply-through.js student-details/apply-through-seed.json student-details/server.js student-details/version-guard.js student-details/store.js
   ```

   Read each change. If one rewrites or removes saved entries, tell the owner exactly what and wait for a yes. If nothing does
   (or the owner said yes), the answer for the workflow is `data_files_checked=yes`.
3. **Run the workflow** (full commit id of `origin/master`):

   ```bash
   gh api -X POST repos/kayashussain/niec/actions/workflows/go-live.yml/dispatches -f ref=master -f 'inputs[commit]=<full sha>' -f 'inputs[reason]=<one line: what this release is>' -f 'inputs[data_files_checked]=yes' -f 'inputs[dry_run]=no'
   ```

4. **Follow it** (it takes 10 to 30 minutes: tests, then the server). Find the run, then read its result and its log:

   ```bash
   gh api 'repos/kayashussain/niec/actions/workflows/go-live.yml/runs?per_page=1' --jq '.workflow_runs[0] | {id, status, conclusion, html_url}'
   ```

   ```bash
   gh api repos/kayashussain/niec/actions/runs/<run id>/jobs --jq '.jobs[0] | {id, status, conclusion, steps: [.steps[] | {name, conclusion}]}'
   ```

   ```bash
   gh api repos/kayashussain/niec/actions/jobs/<job id>/logs | tail -80
   ```

   Check again every few minutes (never a tight loop). The log of "Go live on the server" says each step.
5. **Afterwards:** add a line to the Record below (date and time, commit, counts file names, anything noted), commit and push it.
   Tell the owner it is live, and that Admin can press **Log everyone else out** so every open page loads the new code.
   If the run **failed**, report the step and the lines that say STOPPED, word for word. A failure before "New code in place"
   changed nothing. Never restore data, never stop a process by hand and never run it again blindly: tell the owner what the log says.

A **dry run** (`dry_run=yes`) does every check, the counts and the backups, and stops before the code changes: use it the first
time after the setup, or when unsure the server is ready.

## What the workflow does (so nobody has to)

`.github/workflows/go-live.yml` on GitHub, then `scripts/go-live-server.sh` on the server over SSH:

| Step | What happens | If it fails |
|---|---|---|
| Only master | The commit must be on `master`. | Stops; nothing changed. |
| Tests | The syntax check and the whole `npm test`, with the browser tests, on that commit. | Stops; nothing changed. |
| Data files read | If a file that changes saved data at start differs from the live commit, it needs `data_files_checked=yes`. | Stops; nothing changed. |
| Code package | `git archive` of `student-details`, `shared`, `counselor-incentive`, `package.json`: code only, Unix line ends (the 2 Dec sign-in fault cannot come back). The server refuses a package holding a data file or Windows line ends. | Stops; nothing changed. |
| Server checks | The code folder, the data folder (from `student-details/.data-folder`, the note the server keeps), the data folder outside the code folder, `/healthz` answering ok, free disk at least twice the data folder plus 500 MB. | Stops; nothing changed. |
| Quiet time | Waits until nobody has saved students, tasks or bookings for 10 minutes (up to 30 minutes of waiting). | Stops; nothing changed. Run it later. |
| Counts before | `scripts/data-counts.js`: each data file, list by list, in `~/backups/counts-<date>-before-<commit>.txt`. | Stops; nothing changed. |
| Backups | Dated ZIPs of the data folder (with `student-files/` and `mail-key`; socket files left out), the Incentive data folder and the code folder in `~/backups`, each one tested. The newest 8 of each are kept. | Stops; nothing changed. |
| New code | Unpacked over the code folder; files the release deleted are removed (only inside `student-details`, `shared`, `counselor-incentive`); `.live-commit` notes the commit. | |
| Restart | `tmp/restart.txt`, then waits until `/healthz` shows the new code's own fingerprint, and that it is still up two minutes later. The old-process trap (3 Dec): after 10 minutes, the processes of the old code that were running before are asked to stop (TERM; it saves first), then 5 more minutes. | Stops, red; the backups are named in the log. |
| Counts after | Compared file by file. A count of people's work (students, cards and tasks, accounts, universities, partners, agents, planning, bookings, guidelines, templates, incentive, documents) that went down turns the run red; others (logins, caches) are only noted. | Red: the new code is live; report the lines to the owner. |
| Sign-in page | `/login` answers with its password box. | Red: check it in a browser. |

The portal itself also copies every data file to `version-backups/` before new code changes anything, and checks again 15
minutes later (below). Read the Activity entries from "Student Recruit 360 (automatic)" when the owner or Admin can.

## One-time setup (the owner, once)

About 15 minutes. After this, any Claude session (any account with this repository) can go live without asking.

1. **cPanel, SSH key.** cPanel > **SSH Access** > **Manage SSH Keys** > **Generate a New Key** (name `github-go-live`, a
   passphrase left empty, type RSA 4096 or ed25519). Then **Manage** > **Authorize**. Then **View/Download** the *private* key and
   copy all of it. (If there is no SSH Access in cPanel, ask the host to switch on SSH, or "shell access", for the account.)
2. **The details**, from cPanel: the server name (cPanel > **General Information**: "Shared IP Address" or the server's host name),
   the SSH port (often 22; some hosts use another, such as 21098; the host's help page says), the cPanel user name, the app's
   folder (cPanel > **Setup Node.js App** > the portal > **Application root**, written as a full path such as `/home/<user>/<root>`),
   and the live address of `/healthz` (the portal's address followed by `/healthz`, for example `https://<domain>/niec/healthz`).
3. **GitHub secrets.** github.com > this repository > **Settings** > **Secrets and variables** > **Actions** > **New repository
   secret**, one for each:

   | Secret | Value |
   |---|---|
   | `LIVE_SSH_HOST` | the server name or IP address |
   | `LIVE_SSH_PORT` | the SSH port (leave out if 22) |
   | `LIVE_SSH_USER` | the cPanel user name |
   | `LIVE_SSH_KEY` | the whole private key, from `-----BEGIN` to the end |
   | `LIVE_APP_DIR` | the app's folder (full path) |
   | `LIVE_HEALTH_URL` | the live `/healthz` address |
   | `LIVE_DATA_DIR` | only if the run says the data folder is not known: the data folder's full path |
   | `LIVE_INCENTIVE_DIR` | only if the Incentive data is not beside it in `counselor-incentive` |
   | `LIVE_SSH_KNOWN_HOSTS` | optional, safer: the server's key line (cPanel Terminal: `ssh-keyscan -p <port> localhost`, with `localhost` changed to the server name) |

4. **A first dry run:** Actions > **Go live** > **Run workflow**: commit `master`, reason `setup check`, data_files_checked `yes`,
   dry_run `yes`, live_commit `8bf36db` (the commit live on 5 Dec; only needed the first time, the server notes it from then on).
   It should end green with "Dry run: checks, counts and backups done". Or ask any Claude session: "do a dry run of Go live".

To take the access away: delete the key in cPanel > SSH Access (and the `LIVE_SSH_KEY` secret). Who can run the workflow: only
people with write access to this repository. Pull requests from others never see the secrets.

## By hand (if GitHub or SSH is not available)

On the server, in cPanel > **Terminal**, with the same safety: make the backups first (Activity > Restore data > **Back up now**
in the portal, and a dated ZIP of the data folder and the Incentive data folder in `~/backups`), then put the code package in the
app's folder, built with:

```bash
git -c core.autocrlf=false -c core.eol=lf archive --format=zip -o "isr-code-$(git rev-parse --short HEAD).zip" HEAD student-details shared counselor-incentive package.json
```

Never zip the folder by hand (the local folder holds local data files). Restart in cPanel > Setup Node.js App, then check
`/healthz`, the sign-in page and the counts. `deploy.sh` does the same on a server where the code folder is a git checkout run by pm2.

## Where data can go missing

Found by reading the code on 27 November 2026.

| Risk | What happens | What prevents it |
|---|---|---|
| Typing during the restart | The page shows "Save failed. Retrying...". Closing or reloading it then loses the change. | The quiet-time wait; the server keeps its last 12 versions so a page a few saves behind still saves. |
| The data folder setting is lost | Without `STUDENT_DETAILS_DATA_DIR` the portal reads the code folder and would look empty. | The server refuses to start (below); the counts after would show it. |
| New university details in the code | When the `version` in `student-details/fact-seed-partners.json` differs from the one last applied, each matching partner page takes the shipped details (a newer weekly reading is kept). | Step 2 (data files read). |
| Tidy-ups that run at start | `partner-tidy.js`, `data-tidy.js` and the task-kind change rewrite or remove saved entries when the server starts. | Step 2; the counts after; Activity. |
| An older build is uploaded | Older code may not keep newer details. | Only `master` goes live, by commit id; the Record names each one. |
| Local data expected on live | Data entered on the local or demo copy is never uploaded. This is on purpose. | Enter real data on the live portal only. |

## What the server does by itself

Added 27 November 2026 (`student-details/version-guard.js`). The copy and the check work from that first start; the right-folder check works from the
start after it. It does not protect changes typed during a restart, so the workflow still does every step above.

- **Copy first.** When new code starts, every data file is copied to `version-backups/` in the data folder before
  anything is changed. The newest 10 copies are kept. If the copy cannot be made, the portal does not start
  (the app log says why). Free the disk space or fix the folder, then restart. `SR360_SKIP_VERSION_BACKUP=1` starts it
  without a copy: only with the owner's yes.
- **Check afterwards.** It compares the data with that copy at the start and again 15 minutes later, and writes in
  **Activity** either that the copy was made, or **Check the data** with the names of what disappeared or was emptied.
  The later check also lists anything people removed on purpose in those minutes.
- **Right folder.** It refuses to start on an empty data folder when the folder used before still holds the students
  (the folder is noted in `student-details/.data-folder` on the server). Delete that note only when the data was moved
  on purpose.
- **University pages.** A newer weekly reading on the live server is no longer replaced by older details in the code.
- **Saves around the restart.** Added 28 November 2026. When the server stops it keeps its last 12 versions of the students in
  `recent-revisions.json.gz` in the data folder and reads them back at the start, so a page that was a few saves behind still saves
  after the upload. A page whose version is older than that puts its own changes back on top of the sheet as it is now and saves
  them; only a cell someone else changed meanwhile is left out, and named. Still ask everyone to wait for **All changes saved**.
- **Partner portal passwords sealed.** Added 28 November 2026. At the first start, the B2B partner, agent and Partner University
  files are written once more with each portal password sealed (nothing else changes). They open with `mail-key` in the data folder:
  never delete or replace that file. If it is lost, the mailbox and partner portal passwords must be typed again.
- **Office mailbox password sealed.** Added in version 1.3. At the first start, the password in `mail.json` is sealed with the same
  `mail-key` (nothing else in the file changes, and it is written only when the sealed text opens again). `node scripts/email.js
  setup` seals it too. The key lives only in the data folder (and in each copy in `version-backups/`, on purpose: that copy is the
  way back after an upload); it is not in the daily or off-site backups. It is in every data-folder backup the Go live workflow makes.
- **Off-site copy.** Until it is switched on (OFFSITE-BACKUP.md) every backup is on this server only.
- **Backup files (version 1.3).** The day's first copy of each data file in `backups/` is now `<name>-<date>.json.gz` (compressed,
  60 kept per file as before); older plain `.json` copies are still read when something has to be recovered, and age out by
  themselves. The sent-messages log is set aside as `message-log-<date>.jsonl` past 20 MB and is now in every daily backup. Each copy in
  `version-backups/` holds the activity record and message log in use, not the closed ones (they never change; they stay in the data
  folder). At every start, `*.tmp` files left by a crash mid-write and half-made `.partial-*` copies in `version-backups/` are deleted,
  only when an hour old or more.
- **Starter university pages.** Added 28 November 2026. A starter page nobody has edited gets the usual application steps back
  (Application submitted, Offer letter received, ...) if it lost them. Nothing else on it changes.

Uploaded files (agreements, guidelines, signatures) are not in these copies, because an upload does not change them.
The copies sit on the same server, so they do not replace the dated backups in `~/backups` the workflow makes (or an off-site copy, OFFSITE-BACKUP.md).

To get something back, take it from the copy made before that upload, with the owner's yes, after copying the data
folder as it is now. Putting a whole file back loses everything entered in it since the copy.

## Never

- Delete, move, rename or overwrite the live data folder.
- Upload data files, local or demo data, or the demo `users.json`.
- Press **Start fresh** as part of an upload.
- Upload an older build, except in an emergency the owner has approved.
- Put a server address, path, login, password or key in this repository (it is public). They belong in the GitHub secrets.

## If something is missing

1. Stop, and ask people not to type anything.
2. Copy the whole data folder as it is now, before changing anything.
3. Check the data folder setting, then Activity, then files named `*.corrupt-*` or `*.damaged-*` in the data folder.
4. Compare with the backup made before the upload (`~/backups/data-<date>-before-<commit>.zip` and its counts file).
   **Restoring replaces the whole part chosen**, so anything added to it after that backup is lost. Ask the owner before restoring.

## Record

One line per upload, newest last. Counts are kept on the server (`~/backups/counts-*`), never here: this project is public.


| Date | Commit uploaded | Counts before | Counts after | Anything missing (what, whose, when entered) |
|---|---|---|---|---|
| 28 Nov 2026, about 9:04 PM | `4956962` (replaced `ab11341`) | Noted on the server (`counts-before.txt`); not written here, this project is public | The same as before | Nothing, by the counts and the automatic check at the start |
| 29 Nov 2026, about 4:55 PM | `068d844` version 1.0 (replaced `3d099b8`) | Noted on the server; not written here | The same as before, plus the automatic "Copy made before the new version" Activity entry | Nothing. The old process kept serving after the restart until it was stopped, with the owner's yes; one 502 during the switch |
| 29 Nov 2026, about 11:07 PM | `3127ea9` teams see all students (replaced `068d844`) | Noted on the server; not written here | The same as before, plus the automatic "Copy made before the new version" Activity entry | Nothing. The old process (started 10:13 PM by the host, not by an upload) kept serving until it was stopped, with the owner's yes; no failed request this time |
| 30 Nov 2026, about 10:44 AM | `4dbb536` versions 1.1 + 1.2 + Partners To/CC (replaced `3127ea9`) | Noted on the server; not written here | The same as before, plus the automatic "Copy made before the new version" entry ("Nothing was missing after the start") | Nothing. Same old-process trap (started 9:11 AM): stopped on the owner's "make it live"; one 502 during the switch. The four files 1.1 removed (student portal and shortlist) were deleted from the server after the unzip. `/healthz` "code" is a fingerprint of the files, not the commit: live shows `1597e04b` |
| 1 Dec 2026, about 12:22 PM | `3d5dd4e` contact numbers saved clean (replaced `4dbb536`) | Noted on the server the evening before (30 Nov, 7:59 PM); not written here | Higher only, from the team's own work that morning (students, a mock booking, Activity lines); nothing lower. The automatic entry says "Nothing was missing after the start" | Nothing. This release cleans saved contact numbers once at the start, with the owner's yes: every saved number is now digits only (the copy in version-backups keeps the old ones). Code unzipped 30 Nov 8:01 PM, but the old process (started 30 Nov 2:35 PM) kept serving until it was stopped the next day, with the owner's yes; live shows `685a300f` |
| 1 Dec 2026, about 9:18 PM | `1526eb4` teams fill in their details at any stage (replaced `3d5dd4e`) | Noted on the server just before (9:17 PM); not written here | The same as before, plus the automatic entry ("Nothing was missing after the start") | Nothing. No file that changes saved data at start was in this release. The old process stepped aside by itself this time (no stop needed); live shows `cfa3a110` |
| 2 Dec 2026, about 10:33 PM | `90669ea` version 1.3 (replaced `1526eb4`) | Noted on the server just before (10:31 PM, `counts-2026-12-02-before-90669ea.txt`); not written here | The same as before, file by file (`counts-2026-12-02-after-90669ea.txt`). The Activity entry from "Student Recruit 360 (automatic)" was not read at the time of this record | Nothing missing by the counts. Dated ZIPs of the data and code folders made first in `~/backups`. The old process had already been replaced after the restart (it was not stopped by hand). For the first few minutes the app restarted several times, then stayed up (5+ minutes, `node` v22.23.5, `/niec/healthz` code `217657a2`); the cause was not found |
| 2 Dec 2026, about 11:18 PM | `a2a639d` Remove a wrongly typed university; partner pages show the next intake (replaced `90669ea`) | Noted on the server just before (11:17 PM, `counts-2026-12-02-before-a2a639d.txt`); not written here | The same as before, file by file (`counts-2026-12-02-after-a2a639d.txt`). The automatic Activity entry was not read at the time of this record | Nothing missing by the counts. Dated ZIPs of the data and code folders made first in `~/backups`. No stored data changed shape; the Thursday refresh now keeps three seasons per university. The app restarted about once a minute for the first 3 to 4 minutes, then stayed up (`/niec/healthz` code `bdd48fa0`); the cause was not found |
| 3 Dec 2026, about 9:31 AM | `eb00a6f` login page fix (replaced `a2a639d`) | Noted on the server just before (9:27 AM, `counts-2026-12-03-before-eb00a6f.txt`); not written here | The same as before, file by file (`counts-2026-12-03-after-eb00a6f.txt`). The automatic entry says "Nothing was missing after the start" | Nothing. Since the 2 Dec uploads nobody could sign in: those packages had Windows line ends and the login script was blocked. Build with step 4 exactly, and after every upload check that the sign-in boxes appear. Dated ZIPs of the data and code folders made first in `~/backups`. The app restarted a few times in the first 2 minutes, then stayed up (`/niec/healthz` code `a5f5aa96`). An app process started 2 Dec 11:06 PM was still running after the upload; stopped at about 9:40 AM with the owner's yes, and the new one kept serving |
| 3 Dec 2026, about 3:04 PM | `6691cc6` the Mock Team's Chrome look, sheet buttons, own email and signature for the Mock and Application Teams (replaced `eb00a6f`) | Noted on the server just before (3:03 PM, `counts-2026-12-03-before-6691cc6.txt`); not written here | The same as before, file by file (`counts-2026-12-03-after-6691cc6.txt`), apart from one more Activity line: the automatic entry, "Nothing was missing after the start" | Nothing. Dated ZIPs of the data and code folders made first in `~/backups` (`*-2026-12-03-1503-before-6691cc6.zip`, both tested). No file deleted by this release; no stored data changes shape. The old process stepped aside by itself. Sign-in boxes checked after the upload. The app restarted about once a minute for the first 4 minutes (one process at a time, nothing new in stderr.log), then stayed up (`/niec/healthz` code `76b97f27`); the cause was not found |
| 3 Dec 2026, about 4:04 PM | `70f0008` one line per Universities search field, the design's menu icons, the same account menu for every team (replaced `6691cc6`) | Noted on the server just before (4:00 PM, `counts-2026-12-03-before-70f0008.txt`); not written here | The same as before, file by file (`counts-2026-12-03-after-70f0008.txt`), apart from one more Activity line: the automatic entry, "Copy made before the new version" | Nothing. Dated ZIPs of the data and code folders made first in `~/backups` (`*-2026-12-03-1600-before-70f0008.zip`, both tested). No file deleted; no stored data changes shape; the only server change is that branches and a view-only Manager may open their own email setup. Sign-in boxes checked. The old process stepped aside by itself. The app restarted about once a minute for the first 3 minutes, then stayed up (`/niec/healthz` code `804b2a89`); the cause was not found. Checked signed in as the Mock Team: one line per search field, the design's menu icons, the four account-menu items |
| 3 Dec 2026, about 5:07 PM | `b25ae98` no blue ring on the Universities search box; Add email its own page at /my-email; Add phone (replaced `70f0008`; built from branch `claude/live-2026-12-03`, not from master, which also holds the Application Team's Chrome look, not yet approved for live) | Noted on the server just before (4:53 PM, `counts-2026-12-03-before-b25ae98.txt`); not written here | The same as before, file by file (`counts-2026-12-03-after-b25ae98.txt`), apart from one more Activity line: the automatic entry, "Copy made before the new version" | Nothing. Dated ZIPs of the data and code folders made first in `~/backups` (`*-2026-12-03-1653-before-b25ae98.zip`, both tested). No file deleted; no stored data changes shape; the server change is that bulk.html is served at /my-email and /bulk leads there. Sign-in boxes checked. The old process stepped aside by itself. The app restarted about once a minute for the first 5 minutes (`/niec/healthz` code `f171129f`); the cause was not found. Checked signed in as the Mock Team: no ring on the search box, Add email at its own address with no menu item highlighted, the old address leads there |
| 3 Dec 2026, about 5:51 PM | `9be2d61` the Universities search field never draws the keyboard focus ring inside its box (replaced `b25ae98`; built from branch `claude/live-2026-12-03`, the same code as master's `19a0077` without the Application Team's Chrome look) | Noted on the server just before (5:44 PM, `counts-2026-12-03-before-9be2d61.txt`); not written here | The same as before, file by file (`counts-2026-12-03-after-9be2d61.txt`), apart from one more Activity line: the automatic entry, "Copy made before the new version" | Nothing. Dated ZIPs of the data and code folders made first in `~/backups` (`*-2026-12-03-1744-before-9be2d61.zip`, both tested). Style files only; no stored data changes shape. Sign-in boxes checked. The old process stepped aside by itself. The app restarted about once a minute for the first 3 minutes (`/niec/healthz` code `6951815a`); the cause was not found. Checked signed in as the Mock Team with real clicks and typing in What, Where and How far: no box, ring or outline |
| 3 Dec 2026, about 6:50 PM | `666b2f0` every branch's view in the Chrome look, one menu for the Chrome look, the dark-mode grey box (replaced `9be2d61`; built by the Branch Team View session on branch `claude/live-2026-12-03`, the same code as master's `65b8802` without the Application Team's Chrome look and the Manager's menu order) | Noted on the server just before (6:49 PM, `counts-2026-12-03-before-666b2f0.txt`); not written here | The same as before, file by file (`counts-2026-12-03-after-666b2f0.txt`), apart from one more Activity line: the automatic entry, "Copy made before the new version" | Nothing. Dated ZIPs of the data and code folders made first in `~/backups` (`*-2026-12-03-1849-before-666b2f0.zip`, both tested). Style and menu files only; no stored data changes shape; no file deleted. Sign-in boxes checked. The old process stepped aside by itself (`/niec/healthz` code `5a1e2314`). Checked signed in as the Mock Team: its pages unchanged. The branch pages were checked by the Branch Team View session on its screenshots in light and dark at three widths, not on the live site (no branch sign-in at hand) |
| 3 Dec 2026, about 8:01 PM (serving from 8:10 PM) | `48c4e38` the Application Team's view in the Chrome look, the Manager's menu in Admin's order, the red delete button in dark mode (replaced `666b2f0`; built by the Application Team View session on branch `claude/friendly-bohr-qotevx`; master's `c1198de` holds it plus the System Fast speed work, which is not live) | Noted on the server just before (7:55 PM, `counts-2026-12-03-before-48c4e38.txt`); not written here | The same as before, file by file (`counts-2026-12-03-after-48c4e38.txt`), apart from one more Activity line: the automatic entry, "Copy made before the new version" | Nothing. Dated ZIPs of the data and code folders made first in `~/backups` (`*-2026-12-03-1955-before-48c4e38.zip`, both tested). Only `shared/header.js` and `shared/chrome.css` change in code; no stored data changes shape; no file deleted. **The old-process trap again:** after `touch tmp/restart.txt` the process started 6:51 PM kept serving the old code for 9 minutes (`/niec/healthz` still `5a1e2314`, no automatic entry); stopped with the owner's yes at about 8:10 PM, one 503 during the switch, then the new code served (`353e0b00`) and the automatic copy was made. Sign-in boxes checked. Checked signed in as the Mock Team: its pages unchanged. The Application Team's pages were checked by its session on screenshots at five sizes, not on the live site (no Application Team sign-in at hand) |
| 4 Dec 2026, about 12:22 PM | `67e91fb` the System Fast speed work (seven passes: first answers inside each page, brotli, style rules filed, the server answers every desk while others save) with the All Students fixes and a branch opening the intake that holds its students (replaced `48c4e38`; built from GitHub master) | Noted on the server just before (12:21 PM, `counts-2026-12-04-before-67e91fb.txt`); not written here | The same as before, file by file (`counts-2026-12-04-after-67e91fb.txt`), apart from one more Activity line: the automatic entry, "Copy made before the new version" | Nothing. Dated ZIPs of the data and code folders made first in `~/backups` (`*-2026-12-04-1221-before-67e91fb.zip`, both tested). Two files added (`shared/css-buckets.js`, `student-details/early-answers.js`), none removed; `workbook.js` keeps its start-up tidy rules (a changed copy instead of a change in place); no stored data changes shape. Checked first on this computer as Admin, a branch and the Mock Team (an edit confirmed, saved and kept after a reload). The new code took over by itself (`/niec/healthz` `ad2cb853`, as the System Fast session expected); it restarted every 20 to 30 seconds for the first 2 minutes, then held. The write lock is held by the new process; a host-started process of the old code from 3 Dec 11:05 PM was still running but holds no lock, so it writes nothing. Sign-in boxes checked; Admin's Today, All Students, Dashboard, Universities and Activity checked on the live site with no script errors |
| 5 Dec 2026, about 12:55 AM | `8bf36db` version 1.6 (the owner's answers 22 to 41: the Chrome look for Admin, the Manager and the Follow-up Team; the student card's stage tabs with each student's own documents; PCI Failed; the Manager has Admin's rights; the full check of every page) (replaced `67e91fb`; built from GitHub master, downloaded by the server from GitHub) | Noted on the server just before (`counts-2026-12-05-0055-before-8bf36db.txt`); not written here | The same as before, file by file (`counts-2026-12-05-0055-after-8bf36db.txt`), apart from one more Activity line: the automatic entry, "Copy made before the new version" | Nothing. Run with the version 1.6 session's go-live script. Its first run stopped safely at the backup step, before any code changed: zip cannot copy the data folder's socket file (`primary.sock`) and the script took that warning as a failure; the backup now leaves out socket files (`-x "*.sock"`), the only such file, and every data file was readable. Dated ZIPs of the data and code folders made first in `~/backups` (`*-2026-12-05-0055-before-8bf36db.zip`, both tested; a complete earlier copy from the stopped run, `data-2026-12-05-0053-…`, is also there). Read-only checks passed first: none of the 11 new column names in use, all 9 Navitas colleges matched their own pages, no duplicate university names. Only `student-details/finder.js` removed. The new code took over by itself (`/niec/healthz` `492588f5`), held without restarts for the first 2 minutes, and the write lock is held by the new process; the host-started old process of 3 Dec 11:05 PM still runs without the lock, so it writes nothing. Sign-in page answers 200 and shows its boxes with no script errors |
