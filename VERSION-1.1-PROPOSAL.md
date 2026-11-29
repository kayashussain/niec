# Student Recruit 360, version 1.1: FINAL list for approval (nothing built yet)

29 Nov 2026. The owner: systemise the work so staff type and chase less and more students are finished each intake. No new
screens for their own sake.

## How this list was made

I went through every file of the project (284 files, about 39,000 lines of code, 78 test files): a map of what each file does, the
stage and team rules (`shared/teams.js`, `student-details/workbook.js`), the task, card and Today code, security, login, backups,
the Incentive module, the Claude connector, and I ran the 472 automated tests. 469 pass. The 3 that fail (`test/ui.test.js`)
fail only because the machine I used cannot reach outside websites (`ERR_TUNNEL_CONNECTION_FAILED`); they are not faults in the portal.
I did not read every line by eye; where I say something does not exist, I searched the whole code for it.

**The owner's decision of 29 Nov 2026: the rule of 16 Nov 2026 ("nothing is filled in by itself; every write is confirmed first") is
REMOVED.** The upgrade may fill dates and move stages by itself. To keep this safe, every automatic write is shown on the student's
timeline with "by Student Recruit 360", and can be undone with one press.

## What the portal already does well (so it is NOT repeated here)

Stage rules per team with "cannot move on until filled" checks; tasks with a Mark-as-done flow that writes the dates and moves the
stage; student cards with timeline, notes, shortlist and course options; fee calculation (`calc.js`); Excel/CSV import and
"Add many students"; undo (100 steps) on the sheet; duplicate WhatsApp numbers highlighted on the sheet; email checklist of
documents by study level; mock booking page for students; students' own portal; Follow-up with email and WhatsApp to many;
Dashboard, per-team dashboards and Incentive; events and marketing; Universities with weekly refresh; Claude connector;
login lockout, scrypt passwords, strict cookies and a strict content policy; daily and off-site backups; one-server lock.
Removed by you on purpose, not proposed: the authenticator (two-step login) and the Mock interview guides.

## What I found that is still manual or missing (these are the upgrades)

1. No automatic handoff: when a student passes to the next team, someone types a new task.
2. Nothing watches how long a student sits in a stage (only a Team page on the Dashboard).
3. No automatic reminders before dates that matter (language test, offer deadline, deposit, CAS, VFS, visa).
4. Add student does not check email or passport against existing students (only phones are highlighted, afterwards).
5. No one box to search students, universities, courses and partners together.
6. The documents list is an email checklist; I found no per-student "received / missing" tracking.
7. No automatic messages at stage changes; every message is sent by hand from Follow-up.
8. No daily summary for Admin and Managers; no failure emails when a backup fails (roadmap step 4).
9. The spreadsheet library is loaded from an outside website (cdnjs), so Export Excel stops if that site is down.
10. The whole workbook is rewritten on each save and the two biggest files are 4,100 and 3,400 lines: fine today, a limit as volume grows.

---

## THE LIST

### A. Handoffs and tasks run themselves (finding 1; owner's 16 Nov rule removed)
- [ ] **A1. Stage change creates the next team's task automatically** (Inquiry to Application, Application to Mock, Mock to Payment, Payment to CAS, and so on), with university, course and intake filled in. Admin edits the wording once per stage. (M, med)
- [ ] **A2. Mark as done writes straight away** (no confirmation window): dates filled, stage moved, note added, all on the timeline with an **Undo**. (M, med)
- [ ] **A3. A task closes itself** when its work is done in the sheet (Mock Schedule filled closes "Book mock"; CAS Received Date closes "Get CAS"). (S, low)
- [ ] **A4. A date typed in the sheet moves the stage** (CAS Received Date filled moves to CAS Issued; Visa Received Date moves to Visa Issued), never backwards. (S, med)
- [ ] **A5. Visa Rejected** creates the standard next-step tasks (review reason, reapply or refund, other university). (S, low)

### B. Nothing is forgotten (findings 2, 3)
- [ ] **B1. Days in a stage.** Admin sets the days allowed per stage; students past it appear on the owning team's Today and on the Dashboard, and the counsellor gets one task. (S, low)
- [ ] **B2. Reminders before dates that matter** (language test, mock, offer deadline, deposit, CAS, VFS, visa, travel): a task 3 days and 1 day before, for the right team and counsellor. (M, low)
- [ ] **B3. Deferred and Hold students come back by themselves** when the next intake opens, as an Inquiry with a task. (S, low)

### C. Less typing and fewer mistakes (findings 4, 5, 6)
- [ ] **C1. Duplicate check in Add student and in import:** same email, phone or passport as an existing student shows "already added by [branch] on [date]" with a link, so no student is worked twice. (M, med)
- [ ] **C2. Search everything from one box** (press `/` anywhere): students, universities, courses, partners, tasks. (M, low)
- [ ] **C3. Document tracking per student:** the list you already email (by study level) becomes a received / missing list on the card, with "missing 3" shown on the sheet and Today. Student uploads are a separate, later step. (M, low; uploads **HIGH**)
- [ ] **C4. Bulk stage, counsellor and task changes** on selected rows, with undo. (M, med)

### D. Messages that send themselves (finding 7)
- [ ] **D1. Automatic messages at the right moment** (offer received, deposit due, CAS issued, visa reminder) using your existing templates; each is logged on the card; switch off per student or per message. (M, med)
- [ ] **D2. Scheduled Follow-up messages** (write now, send at 9 a.m. Nepal time, cancel before). (S, low)

### E. Management view (finding 8)
- [ ] **E1. One morning summary email** to Admin and Managers: moved, stuck, due, overdue, new, per team. (S, low)
- [ ] **E2. Conversion by branch, source and intake** (Inquiry to Application to Visa Issued). (M, low)
- [ ] **E3. Workload per person** (open students, overdue tasks) with one-click reassign. (S, med)
- [ ] **E4. Failure emails to Admin** (backup failed, off-site failed, disk nearly full, server restarted) and a weekly restore check. (S, low)

### F. Speed and strength for more volume (findings 9, 10)
- [ ] **F1. Keep the server awake** (first visit after quiet took 8 to 20 s) and turn on the off-site backup (needs your bucket and passphrase). (S, low)
- [ ] **F2. Spreadsheet library kept on our own server**, so Export Excel never depends on an outside website. (S, low)
- [ ] **F3. The sheet draws only the rows on screen**, and typing is kept if the connection drops. (M, med)
- [ ] **F4. Smaller university pictures** (up to 2.8 MB each today). (S, low)
- [ ] **F5. Split `portal-api.js` and `app.js`** into smaller files, no change on screen, with the tests as the safety net. (L, low)
- [ ] **F6. Database (SQLite) in the roadmap's careful steps:** only when volume needs it; I ask for your approval at each step. (L, **HIGH**)

---

## Release order (each is tested and uploaded only after your OK)

| Release | Items | What the team feels |
|---|---|---|
| **1.1** | A1, A2, A3, A4, A5, B1, E4, F1, F2 | Handoffs and dates stop being typed; stuck students show up; safer server |
| **1.2** | B2, B3, C1, C2, E1 | Nothing forgotten; no double work; one search box |
| **1.3** | C3, C4, D1, D2, E2, E3 | Documents tracked, messages automatic, management numbers |
| **1.4** | F3, F4 | Fast and smooth with many more students |
| **2.0** | F5, F6 | Foundation, each step needs your go-ahead |

Because the 16 Nov rule is gone, release 1.1 changes how staff work (A1 to A4). I suggest a one-week trial with a single team first,
then all teams.

## What I need from you

1. Approve all, or tell me which letters and numbers to skip (for example "all but D1, F6").
2. One line: which step costs your staff the most time each day? I will build that one first inside release 1.1.
3. Off-site backup (F1): the bucket and passphrase, when ready.
