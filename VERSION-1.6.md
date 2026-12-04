# Version 1.6: one look, one intake at a time, strict data (plan of 4 Dec 2026)

The owner (4 Dec 2026, answering the Admin design canvas): the Admin design is approved; make it for every team; the Manager and the
Follow-up Team in the same Chrome look (design self-approved, the owner trusts the review method); fix the Update / Record offer save;
the Add student window must close after Save; then a list of upgrades to the Universities section, the partners, the stages and the
data, "make it lighter and faster", "the system is yours now completely". The owner's words are kept in CLAUDE.md, answers 22 to 33.

Every item below says why it is needed, what code it touches, what it changes for the portal and each team, and whether productivity
goes up or down (CLAUDE.md, rule 6). Nothing below writes a date by itself, moves a stage by itself or creates a task by itself
(rules 2 and 3); the 16 Nov rule stays.

## A. Bugs

| # | What | Why | Code | Effect |
|---|---|---|---|---|
| A1 | Update / Record offer on an application that comes from All Students saved it to University options before the window opened, even on Cancel; a second press failed silently. | Breaks the 16 Nov rule; adds false timeline notes. | `student-page.js` updateApplication | The option is created only when Save is pressed. Every team that records applications. Up. |
| A2 | Add student: the window stayed open after a successful Save. | The owner saw it on the live site. | `new-student.js`, `portal-api.js` addStudent | Found by running the demo; the window closes and the new row shows. Every team that adds students. Up. |
| A3 | The rest found on the way: links never drawn on a university page, a level jump row removed by the page's own jump bar, a course search labelling every course with three seasons, a dead "next year" filter, scholarship lines put on the wrong level, a missing Visa Rejected warning, stale comments. | Wrong or missing information on screen. | listed per item in the work log below | Fewer wrong readings. Up. |

## B. One look for every team

| # | What | Why | Code | Effect |
|---|---|---|---|---|
| B1 | Admin in the Chrome look (approved canvas, 4 Dec). | Approved. | `shared/header.js`, `scripts/build-chrome.js` (rules on `.app-admin`) | Admin only. Same layout. Neutral. |
| B2 | The Manager and the Follow-up Team in the same Chrome look (owner: self-approve by the same method). | One look, one menu for everyone. | `shared/header.js` (new `manager` kind), `build-chrome.js` (Admin's page rules shared with the Manager; the Follow-up page's own style block), tests that pinned the Apple look | Their layout stays; every page, window and side panel checked in light and dark. Neutral to up (one way of working to learn). Done: a person in more than one team too (kind `all`), so every account is in the Chrome look; Admin's review rules hang on `html:is(.app-admin, .app-manager, .app-follow, .app-all)`; the Follow-up page's own part `HAND7`; `test/version-1-6-looks.test.js`. |
| B3 | The shared fixes of the Admin review stay for every Chrome team (owner: keep for all). | Answer 20. | already in `build-chrome.js` | Done. |

## C. Universities

| # | What | Why | Code | Effect |
|---|---|---|---|---|
| C1 | **Choose the intake first.** Universities opens on a large screen: "Which intake are you looking for?" with one tile per intake the system reads (January 2027, April/May 2027, September 2027). After the choice the list, every university page and every course show that intake only: its courses, its fees, its deadlines, open or closed for it. The intake stays chosen while the person works and is shown at the top with "Change intake". | Mixing intakes confused the teams. | `intake-window.js` (named seasons), `fact-present.js` pageData / liveSeason (a chosen season), `facts.js` list and search (the season asked), `universities-page.js`, `university-page.js`, `server.js` / `portal-api.js` (an `intake` parameter) | No stored data changes; only what is shown. Every team. Up. |
| C2 | **Find course from the student card opens the approved UCAS-style Universities page**, not the old finder: the intake question first, then the list with the student named at the top ("Shortlisting for ..."), the level and subject of the card already chosen, Shortlist going to that student. | The old finder layout was never meant to be seen any more. | `universities-page.js` (the `?for=` path), `finder.js` (no longer loaded) | Same results, one layout. Every team that shortlists. Up. |
| C3 | **Courses as a compact list with a search bar that stays at the top** while scrolling: search words, level filter (All, Foundation, Year One, Undergraduate, Pre-Masters, Postgraduate, ...), with counts; each course one row: name (a link to the university's own course page), level, start, length, campus, fee, scholarship, apply by, Share and Shortlist. Closed courses of the chosen intake are hidden under "Show closed". | Finding one course in big cards meant scrolling a long page. | `university-page.js` renderProfile, `universities.css` / theme rules, `build-chrome.js` | Same data. Every team. Up. |
| C4 | **Share and Shortlist side by side** for everyone who shortlists (Admin, branches, the Follow-up Team, a Manager with teams); the Application and Mock Teams keep Share. | Owner. | `fact-finder.js` ShortlistFor.button | Up. |
| C5 | **Course links**: each course name opens the university's own page for that course when the system has found it (the 4-day sitemap reading, `course-links.json`). | Owner; README already promised it. | `portal-api.js` /api/fact-courses, `university-page.js` | Up. |

## D. Data that can be trusted

| # | What | Why | Code | Effect |
|---|---|---|---|---|
| D1 | **Pathway colleges read as pathways.** A pathway college offers the International Foundation Programme (IFP), the International Year One (IY1) and Pre-Masters (with the Masters). Degrees on its page are the degrees a student progresses to, never direct entry; the levels, lengths and scholarships are filed under the programme the student starts on. | The Navitas toolkit's sheets name them Bachelor / Master. | `navitas-toolkit.js`, `fact-present.js` levelOf / scholarshipFor, `facts.js` search levels | What is shown and filtered; the stored readings are not changed in shape. Up. |
| D2 | **One name per university.** One shared name rule (`uni-names.js`) used by every reader and lookup: "Bangor University" = "University of Bangor"; a university and its own pathway college stay separate pages. Existing duplicates are listed for Admin with a Merge button (nothing merged by itself). | Two names for one university split its data. | `facts.js`, `apply-through.js`, `partner-names.js`, `navitas-toolkit.js`, `partner-refresh.js` | Merge only on Admin's press. Up. |
| D3 | **Readings compared across partners.** Each university page keeps what each partner portal said (already `profile.others`); where they differ (fee, scholarship, deadline) the page shows the difference with the source so the team picks the right one, and fills only gaps by itself, never overwrites. | Different portals say different things. | `fact-merge.js`, `partner-refresh.js` fillIn, `university-page.js` | Up. Apply Board has no reader (no login method in the code); built only when its login is available. |
| D4 | **A live reading that stops working tells Admin**: a notification and an email to the office mailbox when a partner login fails, a reading comes back empty or shrunk, or a reading has not run when due; `/healthz` shows each reading's last good run; a "Data readings" line on Universities for Admin. | Owner. | `partner-refresh.js`, `navitas-toolkit.js`, `course-sitemap.js`, `shared/mailer.js`, notifications | Up. |

## E. Partners

| # | What | Why | Code | Effect |
|---|---|---|---|---|
| E1 | **Partners as a compact list** (one row each: name, status, city, agreement dates, contacts, actions) instead of large cards. | Owner: more professional, quicker to scan. | `b2b-page.js`, `direct-page.js`, `agents` page, styles | Up. |
| E2 | **Stop working with a partner without losing anything**: "Stop working with" sets the partner to Ended (kept, hidden from the working list, shown under "Past partners", can be started again). Students who went through it keep the partner on their row and card; past intakes are untouched. Delete stays only for a partner added by mistake with no students. | Owner. | `b2b-page.js`, `portal-api.js` partner routes | No stored shape change (status Ended exists). Up. |

## F. Stages and strict data

| # | What | Why | Code | Effect |
|---|---|---|---|---|
| F1 | **New stage: PCI Failed** (pre-CAS interview failed). It ends the student's way like Visa Rejected; the Mock Team moves a student from Mock Stage to it, and only when the Pre-CAS Interview is recorded as Fail; Admin can too. Recording Fail never moves the stage by itself. Shown in the stage lists, Show numbers, the Dashboard (with the students who left), the card's journey and the timeline. | Owner. | `shared/teams.js` (one stage list for server and page), `app.js`, `dashboard-stats.js`, `stage-log.js`, `card-fields.js`, `portal-api.js`, `student-page.js`, `insights-engine.js`, `branch-insights.js`, tests | New allowed value (owner's request). Mock Team and Admin. Up. |
| F2 | **Required data before a stage, for everyone including Admin** (the rules branches already have): CAS Issued needs the CAS Received Date, Visa Issued needs the Visa Received Date, PCI Failed needs Pre-CAS Interview = Fail, leaving Application Stage needs university, course, submitted and offer dates (as now for the Application Team). The server refuses the save with the reason; no date is written for the person. Also refused: a value not in a column's list (stage, Pre-CAS, NOC, medical), a received date before its requested or lodged date, an application with no university. | Owner: "mandatory points so data won't mismatch, strict workflow through all teams". | `shared/teams.js` checkMove, `server.js` cell checks, `cards.js` options | A save can be refused and the reason shown; proper data. Slightly more typing, far less correcting. Up. |
| F2b | **Adding a student** (decided in the review, 4 Dec): a student may be added at a team's own starting stage (Inquiry, Application Stage, Mock Stage) by any account, Admin included, as before 1.6; never straight at PCI Failed, Payment Stage, CAS Issued or later. | Requiring university, course and offer from the Mock Team's short form would stop it adding students. | `shared/teams.js` START_STAGES, addProblem | Same as before for the teams; Admin can no longer create a student at a late stage. Up (proper data). |
| F3 | **Show numbers for Admin** in groups instead of fourteen boxes in a row: Working (Inquiry to Mock Stage), Head office (Payment Stage to Visa Lodge), Outcome (Visa Issued, Visa Rejected, PCI Failed, Withdrawn, Defer), each box a number and its stage, click to filter. | Fourteen boxes did not fit. | `app.js` renderStatusSummary, styles | Up. |
| F4 | **The intake switch on All Students** drawn as Material segmented buttons with each intake's student count. | Owner. | `app.js` renderSheetTabs, `build-chrome.js` | Up. |

## G. Lighter and faster

The System Fast session made seven passes (VERSION-1.4-SPEED.md). This version adds: no old finder loaded on Universities, scripts
no page needs removed, the dead student-shortlist code removed, each page's script and style weight measured before and after.

## J. The student card, stage by stage, with Documents (from the "Documents" session; CLAUDE.md answers 34 to 38)

The owner designed this card in the "Documents" session (canvas "Student card, stage by stage, with Documents") and asked for it to be
built here, on the same code as version 1.6, so nothing conflicts. The full specification taken from that session, every answer quoted:
kept with the session notes (documents-spec.md).

| # | What | Why | Code | Effect |
|---|---|---|---|---|
| J1 | **Six tabs:** Profile, Application, Mock, Payment, CAS, Visa; always opens on Profile; the student's details, then Tasks, then the tab's card, then the Timeline; Back / n of 6 / Next. A PCI Failed student's Mock tab shows the Fail; Visa Rejected sits on the Visa tab. | One place per stage; Tasks first. | `student-page.js` render, card styles, `build-chrome.js` | Same data, easier to find. Every team. Up. |
| J2 | **Each student's documents:** fixed types per tab (Application: Academics, Passport, English Test Report, Curriculum Vitae, Letter Of Recommendation, Medium Of Instruction, Statement Of Purpose, Additional / Supporting Document; Mock: Pre-CAS Interview Result; Payment: Payment Receipt 1st to 4th Installment; CAS: CAS Letter; Visa: E-Visa, Share Code). Named `Type_Student Name`, never typed. Files up to 200 MB are made 5 MB or smaller in the browser; the server refuses more than 5 MB. Upload replaces the old file at once; View, Download, Upload, no Remove. Each student's own folder outside the data file; Activity records each upload. | Owner. Decision 4 replaced for these documents (answer 34). | new `student-files.js` (store, like the partner agreement files), `portal-api.js` routes, `student-page.js`, a browser shrinker | New stored files (approved). Disk space to be checked on the host before go-live; the files are backed up apart from the daily data copy. Up. |
| J3 | **Payment tab:** Tuition Fee, Scholarship, Early Bird Discount, Additional Discount (each an amount or a percentage, as the fee maths already reads them), Net Fee, Paid, Remaining Balance; 1st to 4th Installment each with its date, Paid Through (Flywire, Convera, Direct Bank Transfer) and amount; **Add Payment** asks for every value, writes only what was typed, never moves the stage. Today's Payment Date is shown as the 1st Installment's date (no date invented). | Owner (answer 36: no separate Full Fee Payment Discount). | `shared/teams.js` columns and choices, `calc.js` unchanged order, `workbook.js`, `card-fields.js`, `portal-api.js` | New columns (approved): 2nd to 4th installment dates, Paid Through per installment, 4th installment amount. Up. |
| J4 | **CAS and Visa tabs:** CAS Requested, CAS Received, CAS Letter; Visa Lodged, VFS Attended, UKVI Interview (Yes / No), Interview Result (Pass / Fail, asked with Yes), Visa Received Date (with Pass, or with No) or **Visa Refused Date** (with Fail). Nothing moves the stage; Visa Rejected needs the Visa Refused Date, as Visa Issued needs the Visa Received Date. | Owner (answer 37). | `shared/teams.js` (DATE_ORDER, stage needs), `student-page.js` | New columns (approved): UKVI Interview, Interview Result, Visa Refused Date. Up. |
| J5 | **Who sees what, enforced by the server:** Admin, the Manager (Admin's rights everywhere, answer 35) and each branch for its own students: all six tabs, edit and upload. Application Team: Profile, Application (edit, upload), Mock (view). Mock Team: Profile, Application (view), Mock (edit mocks, upload only the Pre-CAS Interview Result). Follow-up Team: Profile, Application, Mock, view only (answer 38). Payment, CAS and Visa data are never sent to the teams that do not see those tabs. | Owner. | `shared/teams.js` teamOf / canEdit, `portal-api.js` cardColumns, `header.js` (the Manager's menu) | The Manager can change data from now on. Up. |

## Order of work

A1, A2 → F1, F2 → B2 → C1 to C5 → D1 to D4 → E1, E2 → F3, F4 → G, with J1 to J5 built beside D and G → the full check (every team,
every page, the new card, light and dark, `npm test`) → screenshots for the owner → go-live by GO-LIVE-DATA-SAFETY.md.
