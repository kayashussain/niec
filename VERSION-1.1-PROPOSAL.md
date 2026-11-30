# Student Recruit 360, version 1.1: FINAL upgrade list

**Status: release 1.1 built 29 Nov 2026 (VERSION-1.1.md); release 1.2 built 30 Nov 2026 (VERSION-1.2.md) except B8, B9 and B11, which change payouts or kept data and wait for the owner's yes; B6 (Admin's Payment, CAS and visa lists on Today) moves to 1.3. Release 1.3 waits for approval.**

29 Nov 2026. Built from a full review of the code by six engineers, each on one part of the portal (stages and sheet; tasks and
Today; student card, Follow-up and student view; Universities and partners; Dashboard and Incentive; platform, safety and speed).
Every key finding below was checked again in the code before it was written here. The owner's decisions are kept in `CLAUDE.md`
and every item follows them:

- Payment, CAS and Visa stages are worked by **Admin**.
- **A stage is not an event.** Moving to Payment Stage is not paying; CAS Stage is not requesting the CAS; a Visa stage is not
  receiving the visa. Only the saved date of the event counts.
- **No new automatic behaviour.** Nothing below creates tasks, moves stages or fills dates by itself.
- **No documents list. No student access.**
- **Goal: productivity, efficiency, proper data.**

Each item says: **Why** (what the code does today, with the file), **Touches** (existing code), **Effect on teams**, **Productivity**.
Tick `[x]` to approve, `[-]` to skip.

---

## What the review found, in one page

**Already right, keep as it is**
- No stage move writes a date anywhere (sheet, card, tasks). Stage moves only write a timeline note.
- Payment answers write Payment Date and the amount and **never move the stage**. CAS and Visa answers write the event's own
  date first and only then move the stage forward (event, then stage). That is your rule.
- Saves are whole-or-nothing, one server per data folder, a damaged file is recovered, and a restore saves a copy first.
- Passwords (scrypt), cookies, the script policy and per-team page checks are strong.

**Where the portal goes against your rule "a stage is not an event"**
- The **Dashboard counts a student as paid once they are at CAS Stage**, even with no Payment Date (`dashboard-stats.js:115`, and
  `portal-api.js:2870`). The same happens for "CAS received" (CAS Issued) and "Visa lodged" (Visa Lodge).
- The same figure is counted differently on different pages. Paid, Visas and Applied each have up to four rules (Dashboard,
  Trends, branch dashboard, team dashboards, Events, Incentive), so the pages disagree.
- Follow-up's "moved on" list says "CAS requested" for a student who is only at CAS Stage (`portal-api.js:2907-2909`).
- Admin types Payment, CAS and Visa dates on the card and moves the stage separately. **Nothing checks that the two agree** (for
  example Visa Issued with no Visa Received Date).
- "Start fresh" keeps stages but deletes every date (`fresh-start.js`).

**Bugs found**
- **1 January 2027 (in 33 days):** Universities, Assign task and the finder switch to the May 2027 intake on 1 Jan, while
  February and March 2027 courses are still being applied for (`intake-window.js:40-46`, checked by running it).
- Every server restart turns all **Documents** tasks into **Application** tasks (`server.js:1246-1254`), though Documents can be
  chosen again since 25 Nov.
- A task **cannot be closed** for a Withdrawn, Visa Rejected or Visa Issued student in some cases (`portal-api.js:831, 2064`).
- The application and offer windows **pre-fill "Applied" and today's date** (`portal-ui.js:457, 495, 513, 530`): one click saves a
  wrong application date.
- A shortlisted course can carry a **wrong or empty fee** into the student's email (`portal-api.js:325-335` reads an old table).
- The mailbox key can be **overwritten** after one failed read, which would make every saved mailbox password unreadable
  (`user-mail.js:22-28`).
- The Thursday refresh can **replace a page's courses with a partial answer**, and retries a failed partner sign-in every 3 hours.
- The course-link search uses **DuckDuckGo** (`course-finder.js:9`), although the README says only universities' own websites.
- Text in a date cell (for example "pending" in Payment Date) **counts as the event** on the Dashboard.
- Mock reminders, the Thursday refresh and Navitas run only on timers. When the host stops the server while idle, they run late or never.

---

## A. Fix now (bugs; no change to how teams work)

- [ ] **A1. Keep the current intake until it really ends (urgent, before 1 Jan 2027).**
  - **Why:** from 1 Jan the portal shows only May 2027 courses; January/February/March 2027 courses vanish from Universities and Assign task.
  - **Touches:** `intake-window.js`, `fact-present.js` pageData, `server.js` /choices, `partner-refresh.js`.
  - **Teams:** Application keeps assigning Feb/Mar courses; Follow-up and branches keep shortlisting. **Productivity: up** (otherwise a stop in January).
  - **Your rule needed:** show January 2027 until the end of March, and May 2027 beside it from 1 January? (Recommended.)
- [ ] **A2. Documents tasks stay Documents.**
  - **Touches:** `server.js:1246-1254` (run once, then never again).
  - **Teams:** Application and branches get the right finish window. **Productivity: up.** Removes an automatic change, adds none.
- [ ] **A3. Tasks can be closed for students who have ended** (Withdrawn, Visa Rejected, Visa Issued): "Nothing to record" with a note.
  - **Touches:** `portal-api.js:831, 2064`, the offer windows in `portal-ui.js`.
  - **Teams:** Application and branches stop carrying stuck tasks. **Productivity: up.**
- [ ] **A4. No pre-filled "Applied" or today's date** in the application and offer windows: the person chooses.
  - **Touches:** `portal-ui.js:446-458, 495, 507-516, 530`.
  - **Teams:** Application and the Manager: one more click per answer. **Productivity: slightly down per click, data: up.**
- [ ] **A5. Show the warnings before a quick window closes** ("no application recorded" and the like are thrown away today).
  - **Touches:** `portal-ui.js:771`. **Teams:** Application and Mock see the problem at once. **Neutral time, better data.**
- [ ] **A6. Correct fee on shortlisted courses** (taken from what the university page shows).
  - **Touches:** `portal-api.js:325-338`. Courses already shortlisted keep their saved fee.
  - **Teams:** Follow-up emails show correct fees. **Data: up.**
- [ ] **A7. Mailbox key never overwritten** (use the safe key-making that partner passwords already use).
  - **Touches:** `user-mail.js:22-28`. **Teams:** none see a change. Prevents losing every saved mailbox password.
- [ ] **A8. Safer Thursday refresh and Navitas reading:** keep the old value when the new one is blank; do not replace a page whose
  course count falls by half (list it in Activity instead); after a failed sign-in wait until next Thursday.
  - **Touches:** `partner-refresh.js:207-275`, `navitas-toolkit.js:153, 390`.
  - **Teams:** Universities stops losing courses; Admin sees a short list when a partner changes. **Data: up.**
- [ ] **A9. No search engine for course links** (switch off `course-finder.js`), as the README promises.
  - **Teams:** fewer links found by themselves until the sitemap job covers them (A10). **Your yes needed.**
- [ ] **A10. Course-link job runs soon after a start** (today it may never run on a host that restarts often), and covers the partner courses the pages show.
  - **Touches:** `server.js:1821`, `course-sitemap.js:104`, `course-index.js:138`.

## B. Proper data: every figure from the event's date (your rule "a stage is not an event")

- [ ] **B1. Payments, CAS received, Visa lodged and Visas counted only from their saved dates** on every page. Students who are at a
  stage but have no date are shown as their own number: "12 at CAS Stage or later, no Payment Date".
  - **Touches:** `dashboard-stats.js:102-125, 294-299`, `portal-api.js:1545, 1757, 1845, 1875, 2866-2871`, `branch-insights.js:46, 106-118`.
    A later saved date still proves the earlier steps (a visa lodge date proves the CAS came).
  - **Consequence:** the headline Payments, CAS and Visa figures **will drop** to what is proven; the gap becomes a to-do list for Admin.
  - **Teams:** Admin fills in missing dates once; Admin and Manager then trust the numbers. **Productivity: one-off work, then up.**
- [ ] **B2. One rule per figure on every page** (Paid, Visas, Applied), so Dashboard, Trends, branch and team dashboards agree.
  - **Touches:** the same files as B1, plus `portal-api.js:1872-1875, 3970` (Events "Applied" renamed "Converted" or counted from the submission date).
- [ ] **B3. Date cells hold only dates:** a pasted "pending" in Payment Date is refused with a clear message; pasted dates always
  read day first (Nepal and UK order), whatever the browser.
  - **Touches:** `app.js:501, 2244`, dashboard `has()` becomes a date check, partner and university counters (`portal-api.js:3174, 3754-3756`).
  - **Teams:** Admin and branches get a message instead of hidden bad data. **Data: up.**
- [ ] **B4. Labels that say what is counted:** Follow-up shows "At CAS Stage" (not "CAS requested") when the date is blank; the Mock
  dashboard's "Moved on to payment" becomes "Payments made".
  - **Touches:** `portal-api.js:1654, 2907-2909`. Words only.
- [ ] **B5. "Details to check" for Admin (report only, fills nothing):** CAS Issued or later with no CAS Received Date, Visa Lodge with
  no lodge date, Visa Issued with no Visa Received Date, CAS Stage with no CAS Requested Date.
  - **Touches:** `portal-api.js` checksOf (1284). **Teams:** Admin gets one clean-up list. **Data: up.**
- [ ] **B6. Admin's "Payment, CAS and visa" lists on Today**, read only, by date: paid but CAS not requested, CAS requested not
  received, lodged with no decision (these rules already exist on the Dashboard).
  - **Touches:** `portal-api.js` WORKSPACES (1438). **Teams:** Admin works from Today instead of hunting on the Dashboard. **Productivity: up for Admin.**
- [ ] **B7. A warning (not a block) when Admin moves a student to CAS Issued or Visa Issued with no date.**
  - **Touches:** `app.js:1728`, `teams.js` checkMove. **Teams:** Admin, one more click on those moves only. **Data: up.**
- [ ] **B8. Stricter fee reading:** "12 500" read as 12500; "12k" and "12.500" warned instead of guessed (today "12 500" is read as 12).
  - **Touches:** `calc.js:8`. **Consequence:** fees and commissions change only where they were misread; re-check open intakes on Incentive.
- [ ] **B9. One branch rule** for the Dashboard and Incentive (`dashboard-stats.js:73`, `counselor-incentive/calc.js:137`), so a
  student is a branch student on both. Do it before an intake's payout is fixed.
- [ ] **B10. Incentive: flag Visa Issued students with no Visa Received Date** (no change to who is paid). See question 3.
- [ ] **B11. "Start fresh" keeps the event dates**, or warns first that they will go (`fresh-start.js`). **Your yes needed.**
- [ ] **B12. Deferred student moved to the next intake keeps every cell** (`app.js:677` copies only the next sheet's columns).

## C. Removals you asked for

- [ ] **C1. Remove the documents list:** the "Documents to send" word and chip in Follow-up and in card messages
  (`card-fields.js:90-105`, `messages.js`, `portal-api.js:319`, `bulk-page.js:20, 52`, `portal.test.js`).
  - **Kept:** the "Documents" task kind, and old sent messages (history). **Teams:** Admin and branches have one chip fewer. Follow-up
    itself stays (see question 1).
- [ ] **C2. Remove student access, in a safe order:**
  1. Student accounts can no longer log in, and live sessions end. Records stay, so nothing is lost.
  2. Remove "Student (own portal)" from the Users page; existing student accounts show as "switched off", with Remove for Admin.
  3. Delete the student portal pages, the student shortlist (`shortlist.js`, `/api/shortlist`), the student menu and the routes.
  4. Keep the server treating "student" as no access, so a former student login can never become a Manager's view.
     **This order matters:** deleting the code first would give old student logins the Manager's read access to every student.
  - **Kept:** shortlisted courses and notes students made (history). **Teams:** Admin has a simpler Users page. **Productivity: up.**
  - **Your decision:** the Mock Team's no-login booking page (`/book/...`) is not a login to the system. Keep it? (Recommended: keep.)

## D. Platform: fast and safe for more students (invisible to teams)

- [ ] **D1. No more 8 to 20 second wait after quiet.** A one-minute uptime monitor on `/healthz` (you set it up, 10 minutes; I give
  the steps), and a warm-up after each start so the first person is not slow.
- [ ] **D2. Jobs that are due also run from requests** (mock reminders, Thursday refresh, Navitas), like the daily backup already
  does, so they run on time even if the host stopped the server. These jobs exist already; nothing new is automated.
- [ ] **D3. `/healthz` shows which code is running and the free disk**, with a warning in Activity when the disk is nearly full
  (catches old code still serving after an upload).
- [ ] **D4. Add the typed course links and the mailbox settings to the daily and off-site backups** (`server.js:246-257`). A backup
  holds more parts: **your yes needed** (storage rule).
- [ ] **D5. Faster start:** saved versions kept as text instead of being unpacked at every start (`server.js:424-441, 481-483`).
- [ ] **D6. Dark-mode and Apple style files cached properly** (`header.js:33, 52`): one less trip to the server per page.
- [ ] **D7. Lighter university pictures:** at most 4 picture downloads at once on the server; smaller copies for the list cards
  (needs an image tool on cPanel, checked first).
- [ ] **D8. Turn on the off-site backup** (needs your bucket and passphrase; until then there is no copy outside the server).
- [ ] **D9. Claude's write door:** keep it switched off unless needed, and never give one Claude project both the read and write
  addresses. Its "the owner says yes" step is a rule for Claude, not checked by the server.

## E. Less friction (small, optional)

- [ ] **E1. One question per stage move:** no second "Make this change?" after the stage-move question has already asked (`app.js:1731`).
- [ ] **E2. Add many students saves once** for the whole list instead of once per student (200 students = 200 full saves today).
- [ ] **E3. Bulk email answers in batches** with progress, so a slow mailbox does not look failed and get sent twice (duplicate emails to students).
- [ ] **E4. Shortlist sent all or nothing** (today a failure on the 2nd course leaves the 1st sent and blocks a retry).
- [ ] **E5. WhatsApp "opened" is not counted as a contact made** (`portal-api.js:2710`), so Follow-up figures are honest.

---

## Not proposed, and why
- **Automatic handoffs, tasks or date fills:** your decision 3.
- **Removing the 16 Nov check window:** in practice it shows only on Admin's Payment and CAS/Visa answers. That is where a wrong
  date costs most, so I recommend keeping it (see question 2).
- **Splitting the two big files or moving to a database now:** no gain for users, risk of new faults; later, with your approval.
- **Two-step login and Mock guides:** removed by you on purpose.
- **Social features, AI extras, calendars, e-signature:** they add work rather than remove it.

## Release order (each tested, uploaded only after your OK, following GO-LIVE-DATA-SAFETY.md)

| Release | Items | Why this order |
|---|---|---|
| **1.1 (before 1 Jan 2027)** | A1 to A10, C1, C2, D1, D2, D3 | Bugs, the January intake, your removals; no change to how teams work |
| **1.2** | B1 to B12 | Proper data. Numbers change, so you see the before and after first |
| **1.3** | D4 to D9, E1 to E5 | Speed, safety and small time-savers |

## Questions for you
1. **Follow-up:** remove only the documents list (C1), or the whole Follow-up section?
2. **16 Nov rule:** keep the "Check before saving" window on Admin's Payment and CAS/Visa answers? (Recommended: keep.)
3. **Incentive:** today only students whose stage is exactly "Visa Issued" are paid incentive, whatever the date. Keep this, or
   require the Visa Received Date? (Changing it changes payouts.)
4. **January intake (A1):** show January 2027 until the end of March, with May 2027 beside it from 1 January?
5. **Mock booking page:** keep it (it is not a login)?
6. **Fees:** is the early-bird and additional discount each taken from the fee after scholarship (£15,000, £2,000 scholarship, 10%
   and 5% gives £11,050), as the code does now?
