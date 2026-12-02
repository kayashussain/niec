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
- `package.json` version is `1.3.0`. New tests: `test/version-1-3-*.test.js` and `test/dark-css-sync.test.js`.

## 7. Built after the owner's yes (2 Dec 2026, `CLAUDE.md` answers 13 and 14)

The review's proposals that change what is stored or what a team may do. The owner said yes to all except the larger text (Q12): the
pages stay at 80%. Only the stored-data changes named here were made.

| # | Change | Why | Who notices · productivity |
|---|---|---|---|
| Q1 | **Payment, CAS and visa days on the student card.** A new "Payment, CAS and visa" box (and "Fill in the day" on a Details to check line) takes the six days: Payment, CAS Requested, CAS Received, Visa Lodge, VFS Attended, Visa Received. "Check before saving" lists each change and warnings (a day still to come, steps out of order, no offer recorded); "Yes, this is correct" saves. **Only the day is written: the stage stays, and no other date or amount is filled in.** The save shows in the card's notes, Activity and the sheet. The Claude write door gains nothing. | 8 to 10 actions per student on All Students; the card said "fill in the day" and could not. | **Admin** (any student) and **branches** (their own): about 3 clicks. Application, Mock, Follow-up and the Manager cannot edit these days. Up. |
| Q2 | **Admin's All Students saves check each changed cell** like team saves (a real date in date columns, text only, the 5,000-character cap, a Source from the list). Old values never block a save. A refused save now shows the reason ("Not saved: Hari Testseven, Payment date must be a real date") and keeps the typing, instead of "Save failed. Retrying…" forever. | "paid yes" could go into Payment Date and drop a student from the figures and Incentive. | Admin, and every team saving from the sheet. Data up. |
| Q3 | **Follow-up keeps Inquiry and Defer students of every intake**, each row with its intake. On earlier intakes Follow-up gets exactly what it has on the newest (notes, tags, row colour, Remarks, its own moves), checked column by column. New students still go on the newest intake. | A new intake sheet dropped the old intake's warm leads. | Follow-up Team: up. |
| Q4 | **"No mock booked yet" on Bookings:** Mock Stage students with no booking and no Mock Schedule, longest waiting first, read only. | Such a student was on no Mock Team list. | Mock Team (Admin and the Manager read only): up. |
| Q5 | **Temporary passwords expire after 72 hours** (`tempIssuedAt`, new field; existing accounts are stamped at the first start, so nobody is locked out by the upload). Users shows "Temporary password expired"; Admin sends a new setup email. **New passwords: 12 or more characters**, not a common password (1,157 built in, with letter swaps), not the username, "niec", the company name or "nepal" plus a year. Existing passwords keep working. | A temporary password worked until used; "Nepal@2026" was accepted. | Everyone choosing a password. Neutral; safer. |
| Q6 | **The office mailbox password is sealed** with the same key as the personal mailboxes (sealed once at start, only after a check that it opens again). The key stays in the version copies: without it a restored copy would lose every saved mailbox and partner password. GO-LIVE-DATA-SAFETY.md and OFFSITE-BACKUP.md say where the key lives. | It was plain text in `mail.json`. | Nobody. |
| Q7 | **Booking page limits:** at most 12 new bookings a day per Mock person (`MOCK_BOOKINGS_PER_DAY`), 2 upcoming per email (already there), and a hidden box robots fill and people do not. No outside CAPTCHA, no confirmation email. | Anyone could fill the Mock Team's calendar with fake bookings. | Mock Team: calendars cannot be flooded. Students: unchanged. |
| Q8 | **Ready for its own sub-domain:** the code already runs at a domain's root; README "Deploying and running it" has the steps (sub-domain and SSL, settings, a redirect from `/niec`). | Shared web address. | Nobody until done on cPanel. |
| Q9 | **`TRUST_PROXY_HOPS`:** when set, the visitor's address is read that many entries from the right of `X-Forwarded-For`. Unset, nothing changes. README has the one-minute live check. | A made-up address could dodge the per-address login limits. | Nobody until set. |
| Q10 | **Backups:** the per-file daily copies are gzipped (about a tenth of the disk; old plain copies still read). The message log is rotated at 20 MB, read by position (one small read per message), held in each daily copy and sent off-site. Version copies leave out closed log files. Files left by a crash (`.tmp`, half-made copies) older than an hour are swept at start. | `backups/` grew to about 320 MB at 3,000 students; the message log was in no backup. | Nobody; opening a message is faster. |
| Q11 | **The sheet tidies only when data changes**, not on every search or filter. Same result; a test proves it. | Each keystroke re-sorted every row. | Admin, Manager, branches: faster search on big sheets. |
| B8 | **Stricter fee reading:** "12 500" is 12,500 and "Rs.12500/-" is 12,500 (it was read as 0.125). "12k", "12 lakh", "12.500", "12,5" and ranges are not guessed: Incentive shows **"Fee unclear"** for that student, names the cells, and counts no commission until the sheet is corrected. | A fee could be misread silently, and so could a commission. | **Admin: check Incentive for "Fee unclear" before fixing an intake's payout.** No demo or test student changes. |
| B9 | **One branch rule** for the Dashboard and Incentive: a branch source is "<name> Branch" (Incentive's rule, as the README and card describe). | The Dashboard also took any source containing "branch". | Payouts do not change. The Dashboard's head office count can change, only for sources like "Branch referral". |
| B11 | **Start fresh keeps the eight event dates** with the stages (Application Submitted, Offer Received, Payment, CAS Requested, CAS Received, Visa Lodge, VFS Attended, Visa Received), and its confirmation says so. | A student kept at Visa Issued lost the Visa Received Date and dropped off Incentive. | Admin: data up. |

New tests for these: `test/version-1-3-card-dates`, `-followup-mock`, `-security` and `-data`. **Whole suite: 580 pass, 0 fail, 1 skipped.**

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
5. Small follow-ups found while building: a "Fee unclear" mark on All Students (`NiecCalc.unclearFees` is ready); the Claude connector
   reads only the current message log; `card-fields.js` names a branch source slightly differently from the one rule (B9).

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
   - Admin and branches can now record Payment, CAS and visa days on the student card ("Payment, CAS and visa", Edit).
   - New passwords need 12 or more characters; a temporary password works for 72 hours.
   - Follow-up's list now includes earlier intakes; the Mock Team has "No mock booked yet" on Bookings.
5. Before fixing an intake's payout on Incentive, look for **"Fee unclear"** and correct those fees on the sheet.
6. When convenient: the off-site backup settings, the `TRUST_PROXY_HOPS` check (README) and, if wanted, the move to a sub-domain.
