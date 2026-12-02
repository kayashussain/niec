# Student Recruit 360, version 1.3: a deep review, then faster, safer, cleaner and easier to work in

2 Dec 2026. The owner asked for a deep review of the whole code and a full upgrade. Six reviewers each took one part: the look of every
page, the browser code, the server, security, data and operations, and each team's daily work. Six engineers then built the fixes, each
on their own files, and every change was checked again before it was merged.

All of it follows `CLAUDE.md`. **No stored data changes shape** (no column, file or field added, renamed or removed). **Nothing new is
automatic** (no task, stage move or date is made by itself). A stage move still writes no date. The 16 Nov rule is kept, and so is the
page size (zoom) the owner chose. **Before uploading, follow GO-LIVE-DATA-SAFETY.md.**

## What the review found, in one page

**Already strong, kept as it is**
- Access rules: the security reviewer tried a branch opening another branch's students, a team calling Admin pages, and forged
  whole-sheet saves. Every one was refused.
- Passwords (scrypt), logins (HttpOnly, SameSite=Strict, a new token at each login), uploads, outbound requests and off-site encryption.
  No npm packages at all, so nothing outside can break or poison the code.
- Saves are whole or nothing. One server per data folder. A damaged file is recovered from a copy.

**What made it "basic"**
- **On the live site (under `/niec`), every page, script and style went out uncompressed and could not be cached.** The main script was
  179 KB on every visit instead of 54 KB once.
- **The server froze for up to half a second** about a second after every save. It was rewriting 50 MB of history each time.
- **Admin had no work list at all** for Payment, CAS and Visa, the stages Admin works. The 13 "Needs attention" lists were built for
  every Today but never shown to Admin, the Manager or branches. VERSION-1.2.md pointed to a "Dashboard, Decisions" page that no longer
  exists.
- **Typing could be lost.** On the sheet, a value being typed was thrown away when a save met someone else's change. On Today, an update
  typed but not sent vanished at the next refresh. On Follow-up, typing in search wiped an open note.
- **A Mock Team "Answer" button led nowhere**, so some lines in Missing details could never be cleared.
- **A WhatsApp "opened" counted as a contact.** It threw away the next follow-up date the Follow-up Team had just written.
- **Anyone could lock the owner out of Admin's login** by guessing from many addresses.
- **Three style layers fought each other.** Every page had a different title size and stat tiles in three designs. Keyboard focus was
  hard to see, and a placeholder looked like a typed value.
- **Two browser tests always failed offline.** Tests left hundreds of temp folders behind. CI ran on one Node version that has reached
  end of life. `deploy.sh` switched the live code before testing it.

## What changed

### 1. Work lists and figures (what teams see)

| # | Change | Before | Who notices · productivity |
|---|---|---|---|
| W1 | **Admin's Work lists on Today** (item B6), under the two task columns. Folded lists with counts, longest waiting first:<br>• Details to check (a stage past a missing day, days out of order)<br>• Offers waiting for the deposit<br>• At Payment Stage with no payment<br>• Paid but CAS not requested<br>• CAS requested, not received<br>• CAS received, visa not lodged<br>• Lodged with no decision<br>The lists use the Dashboard's own rules (`dashboard-stats.js`), leave hidden intakes out and are read only: a name opens the card. The Manager sees the same lists. | Admin hunted on All Students. The "dates missing" figure was shown nowhere. | **Admin: up, strongly.** Manager: a useful Today. |
| W2 | **One "paid" rule everywhere.** Today's "Offers waiting for the deposit" and the branch Dashboard now count paid, applied and mock held the way the Dashboard does. A deposit amount or a CAS Requested Date counts as paid. | Branch figures and Today used their own rules and disagreed with the Dashboard. | Branches, Admin: one set of numbers. On the demo data the figures are unchanged. Real rows with a missing day may move. |
| W3 | **The branch Dashboard shows Needs attention**, and branch Missing details names the stage-without-date and date-order gaps (report only). | Built, never shown. | Branches: up. |
| W4 | **A matched mock with no answer is never a dead end.** The line opens the student's Feedback task. If there is none, Bookings lists the mock, and the team answers it in the usual window with its Save step. No task is created. | "Answer" opened a page that did not ask about it. | Mock Team: up. |
| W5 | **A WhatsApp "opened" is no longer a contact**; the note is. The opened record stays on the card. | Writing a note and then opening WhatsApp threw the next follow-up date away. | Follow-up Team: up. A student only sent a WhatsApp, with no note, now shows as not yet contacted. |
| W6 | **WhatsApp on the Follow-up list row**, next to Call. It uses the same number cleaning as the card. | Call only; WhatsApp meant opening the card. | Follow-up Team: up. |
| W7 | **Branches are warned (never blocked) when moving a student to CAS Stage or Visa Lodge with the day missing**, the same question Admin already gets. No date is written. | No warning for branches on those two moves. | Branches: one question on those moves; better data. |

### 2. Nothing typed is lost (browser)

| # | Change | Who notices |
|---|---|---|
| F1 | The sheet keeps the student row being typed in. A save that meets someone else's change waits until you finish typing. If the student was removed meanwhile, you are told the typing was not saved. | Everyone editing the sheet |
| F2 | An update typed on Today or on the card, and not yet sent, stays through Today's refresh. | Every team |
| F3 | Follow-up: search, view and interest buttons keep an open note. Search waits for a short pause. | Follow-up Team |
| F4 | The student card's Escape and Close ask about unsaved changes, like a click outside does. | Everyone |
| F5 | Events: a failed Remove says so and keeps the window. Events and Incentive search wait for a pause. | Admin |
| F6 | The sheet tells others where you are only when you move, instead of checking 20 times a second. A University page loads its four parts at once. | Nobody sees it; the pages are lighter |

### 3. Faster (server)

Measured at 3,000 students on the live address form (`/niec`):

| | Before | After |
|---|---|---|
| Main script (`app.js`) | 179 KB raw, every visit | 54 KB gzip / 44 KB brotli, then cached |
| Login page | 24 KB raw | 6.6 KB brotli |
| Longest pause of other people's requests during saves | 335 ms | 80 ms |
| A save from a page three saves behind (500 cells) | 4.9 s | 0.26 s |
| Today (Admin), repeated | 32 ms per ask (259 students) | about 3 ms until something changes |

- Every file is read, compressed (gzip and brotli) and fingerprinted once at start. An old server process therefore never hands out
  newly uploaded files. Style sheets go out without their comments; the files on disk are unchanged.
- The rolling backup is written from memory when the disk file is provably the same. The clash check reads each revision once.
  The cards file is checked on disk at most once a second.
- The history file (`recent-revisions.json.gz`, used only to merge clashing edits) is written at most once a minute, off the main
  thread, and at once on a clean stop. Its format is unchanged. After a crash it can be up to a minute old: a page that far behind then
  gets "someone else changed this" instead of a quiet merge.

### 4. Safer (server)

| # | Change |
|---|---|
| S1 | **Nobody can lock the owner out.** Past the account-wide limit, an address that has logged in to the account before still gets in. Any other address gets one try per 30 seconds instead of a refusal for as long as the guessing goes on. The per-address limits stay hard. |
| S2 | The login cookie is Secure, and HSTS is sent, whenever `SITE_URL` is https, even if the proxy forgets to say so. |
| S3 | A login that is too large or not readable gets a clear 413/400. Before, it was "Wrong username or password", counted as a wrong try. |
| S4 | A second server copy adds the real address to `X-Forwarded-For`, so a made-up address cannot dodge the login limits. |
| S5 | **Two copies can never both write.** The lock heartbeat checks it still owns the lock; if not, it stops. |
| S6 | **A data file that cannot be read stops saves** (503), and `/healthz` says so. Before, the first save would have replaced the students silently. A new, empty install works as before. |
| S7 | **Every start-up recovery is written in Activity** ("Check the data: ... was recovered from ..."), not only in the server log. |
| S8 | `/healthz` adds the Node version, memory, uptime, the last daily backup and event-loop delay. Nothing secret. |
| S9 | Every `/api/` answer is JSON with the right status (404 unknown, 405, 500, 503 not loaded). A view-only account is refused before the server reads a large body. |
| S10 | A restart no longer waits 5 seconds when an Incentive tab is open. |

### 5. Look and feel (one consistent front end on the approved look)

| # | Change |
|---|---|
| L1 | A solid, clearly visible keyboard focus ring on every control, and a **Skip to content** link on every page. |
| L2 | Placeholders are a light grey, so an empty box looks empty. **Add student marks each wrong box** with a red ring and a line under it, and puts focus on the first one (`NiecUI.fieldError`). |
| L3 | One icon set (`window.Sr360Icons`). The menu caret, the message close and Back to top are drawn icons, not text characters. |
| L4 | **The current page in the menu is a light blue tint with blue text**, not a solid blue bar. One solid blue per screen: the main action. |
| L5 | **One page frame:** every page title is 34px, weight 600 (30px on a phone), and "+ Add" sits on the title line on a laptop. The Dashboard is as wide as the other Admin pages. |
| L6 | **One stat-tile design** on Dashboard, Activity, Events and Partners: white, a grey label, the number in even-width digits, colour only in a small dot. |
| L7 | Partner and agent cards show missing details as one line with **Add details**, not "Not entered yet" four times. |
| L8 | The Apple and dark style sheets carry a fingerprint: cached properly and loaded at once. This means fewer re-checks and less of the restyling "flash" on each page. |
| L9 | Login: no glow round the logo. Only the first photo loads with the page; the others load one step ahead of the slideshow. |
| L10 | On a phone, the Universities Search button is a normal height (it was about 110px tall). |
| L11 | A test keeps `dark.css` and the fingerprints in step with the light styles. DESIGN.md now describes dark mode as built. |

Every CSS change is in `CSS-CHANGES.md` with its 🔴 line, and `dark.css` was rebuilt. Screenshots before and after (1440px and phone) were
taken for Today, All Students, Dashboard, Universities, Partners, Agents, Users, Activity, Events, Bookings and Incentive.

### 6. Tests, CI and deploy

- **The whole suite passes with no outside network**: 550 tests, 0 failures, 1 skipped (the accessibility check, which needs `axe-core`;
  CI installs it). Outside pictures are answered by a stand-in during browser tests.
- Tests clean up after themselves (a full run left 310 temp folders before, 0 now). The instance-lock test picks free ports and waits
  until each server is ready.
- CI runs on **Node 20, 22 and 24**, with pinned Playwright and axe-core versions. The SQLite store test now really runs on Node 22.
- **`deploy.sh` is safe.** It refuses to run until the backup is confirmed (`--backup-done`), refuses if the data folder is inside the
  code folder or the live checkout has local edits, and tests the new code in a separate folder. Only if every test passes does it
  switch the live code and reload. It prints the GO-LIVE steps before and after.
- `package.json` version is `1.3.0`. New tests: `test/version-1-3-*.test.js` (8 files) and `test/dark-css-sync.test.js`.

## Waiting for the owner's yes (found by the review, not built)

Each of these changes what is stored, what a team may do, or the approved look, so each needs your answer first.

| # | Proposal | Why | Effect |
|---|---|---|---|
| Q1 | **Record Payment, CAS and Visa days on the student card** (Admin, and branches for their own students), with the existing date checks and "Check before saving". It writes the date only and never moves the stage. | Today about 8 to 10 actions per student on All Students. The card's Details to check says "fill in the day" but the card cannot. | Admin: about 3 clicks instead of 8 to 10. Adds columns the card may edit, so the Claude write door must keep them out. |
| Q2 | **Admin's whole-sheet save checks each changed cell** like team saves do (a real date in date columns, text only, the length cap). | Admin's All Students save skips them: "paid yes" can go into Payment Date and quietly drop a student from the figures and from Incentive. | Admin is refused bad input that is accepted today. Old cells are never blocked. |
| Q3 | **Follow-up keeps Inquiry and Defer students of earlier intakes** on its list. | When a new intake sheet is added, the old intake's leads drop off the Follow-up list. | Follow-up keeps warm leads. Lets them colour rows and edit Remarks on those students (a permission change). |
| Q4 | A read-only "no mock booked yet" group on Bookings. | A new Mock Stage student with no booking is on no Mock Team list. | You removed this line on 26 Nov, so only with your yes. |
| Q5 | Temporary passwords expire after 72 hours; a longer minimum password or a check against common passwords. | A temporary password works until used; "Nepal@2026" is accepted. | Needs one new stored field (`tempIssuedAt`). No two-step login. |
| Q6 | Encrypt the office mailbox password (`mail.json`), and keep the mail key out of the version copies. | Personal mailboxes and partner passwords are encrypted; the office one is not. | Existing installs need a one-time change. |
| Q7 | The booking page holds a slot only after the student confirms by email (or adds a CAPTCHA), with a daily cap per Mock person. | Without logging in, someone can fill a Mock person's open slots with fake bookings. | The page stays (answer 11). |
| Q8 | Serve the portal from its own sub-domain (for example `portal.<domain>`). | Under `/niec` it shares the web address with anything else on the domain, which could then read portal answers. | DNS and cPanel work, about an hour. |
| Q9 | Trust only the hosting proxy's own `X-Forwarded-For` entry. | Needs one check on the live server first: send `X-Forwarded-For: 1.2.3.4` and see what Activity records. | Makes the per-address login limits exact. |
| Q10 | Backups: gzip the per-file daily copies, rotate the message log and add it to the backups, leave old activity files out of each version copy. | `backups/` grows to about 320 MB at 3,000 students; the message log is in no backup. | Changes the backup files' format. |
| Q11 | The sheet's tidying (deferred moves, grouping) runs only when data changes, not on every search or sort. | Heavy at thousands of rows. | Existing automatic behaviour, same result, so only with your yes. |
| Q12 | Larger text: the pages are drawn at 80% (your choice of 21 to 23 Nov). Sheet headers render at about 10px. | The review's top suggestion for readability. | Only if you want it; widths change. |
| Q13 | The open items of 1.1: B8 stricter fee reading, B9 one branch rule for Dashboard and Incentive, B11 Start fresh keeps the event dates. | Unchanged since 1.2. | Change payouts or kept data. |

**For you to set up (no code):** the off-site backup settings (OFFSITE-BACKUP.md), with versioning or a retention lock on the bucket.
There is still no copy outside the server. Also, leave the Claude write door (`NIEC_ADVISOR_WRITE_TOKEN`) unset unless needed.

## Next, in this order (engineering, no change on screen)

1. Split `portal-api.js` (4,100 lines) and `server.js` (1,900 lines) into modules along their existing sections. Then split `app.js`
   (3,400 lines) the same way. Do it in small steps, each behind a golden-answer test.
2. One shared dates helper and one fetch helper for the browser; remove the copies of `esc`, `el` and `$` across files.
3. Merge `theme.css` and `apple.css` into one set of style values (tokens) under cascade layers, page by page with screenshot checks,
   then replace the 9,000-line `dark.css` with about 60 dark values.
4. Remove the last code of the removed student access (Users picker, Universities shortlist buttons), keeping old student logins
   read-only.

## What the owner should do with the upload

1. Follow GO-LIVE-DATA-SAFETY.md (backup first).
2. After the upload, `/niec/healthz` must show the new `code` and a new `since`. It now also shows `node`: tell us the version, because
   it decides when SQLite can be used.
3. Open **Today, Work lists** as Admin. "Details to check" and "At Payment Stage with no payment" are the students to fill in.
4. Tell the teams:
   - The menu's current page is now a light tint.
   - Add student marks the wrong box itself.
   - Follow-up has WhatsApp on each row.
   - Branches get a question before CAS Stage or Visa Lodge without the day.
