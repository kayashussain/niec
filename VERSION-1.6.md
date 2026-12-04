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
| D4 | **A live reading that stops working tells Admin**: a notification and an email to the office mailbox when a partner login fails, a reading comes back empty or shrunk, or a reading has not run when due; `/healthz` shows each reading's last good run; a "Data readings" line on Universities for Admin. | Owner. | `partner-refresh.js`, `navitas-toolkit.js`, `course-sitemap.js`, `shared/mailer.js`, notifications | Up. **Done** (4 Dec, branch v16-partners): `readings-health.js` keeps each reading's last run, last good run and problem in `readings-health.json`; a NEW problem gives Admin one bell notification, one line in Activity and one email to the office mailbox (at most one a day for a reading; with no mailbox, the notification only); one "working again" notification when it recovers; overdue checked every half hour; fix round 1: each problem has its own key (a new problem of the same kind is told), sign-in errors marked (refused, page changed, website fault), overdue only after the reading had its chance since the server started or woke; `/healthz` has `readings` (names, states, last good run; no error text); "Data readings" line and window on Universities (`readings-line.js`, Admin only); Navitas failures written in Activity. Tests: `test/readings-health.test.js`. |

## E. Partners

| # | What | Why | Code | Effect |
|---|---|---|---|---|
| E1 | **Partners as a compact list** (one row each: name, status, city, agreement dates, contacts, actions) instead of large cards. | Owner: more professional, quicker to scan. | `b2b-page.js`, `direct-page.js`, `agents` page, styles | Up. **Done** (4 Dec, branch v16-partners): `partners-list.js` (shared by the three pages) draws one row per partner (name, status, city or campuses, agreement, main contact, students and visas, actions) with a search and status chips; a row opens the full details (the same view and editor as before) in a side panel over the list. Admin and the Manager, light and dark (HAND8 in `build-chrome.js`). Fix round 1: the panel keeps the keyboard focus inside it; the tab counts leave out Past partners (as the list's All); the working and Past tables line up; the old card styles removed; the shared row cells in `partners-list.js`. |
| E2 | **Stop working with a partner without losing anything**: "Stop working with" sets the partner to Ended (kept, hidden from the working list, shown under "Past partners", can be started again). Students who went through it keep the partner on their row and card; past intakes are untouched. Delete stays only for a partner added by mistake with no students. | Owner. | `b2b-page.js`, `portal-api.js` partner routes | Stored: `endedAt` and `endedBy` on a partner only while it is Ended (approved in the task). Up. **Done** (4 Dec, branch v16-partners): "Stop working with" (a confirm, then Ended with the day and who) and "Start again" (Active) on all three pages (`POST /api/{direct,b2b,agents}/<id>/end`); Ended partners under a closed "Past partners (n)" part; Delete only when no student, card option, Apply through place, commission or file refers to the partner (the server answers 409 with the reason; a Partner University with files is never deleted, so its files folder stays). Fix round 1: the day and who of Ended are always the server's (never taken from a request, and an old Ended record is not given a day); a B2B partner with "College" or "University" in its name stays under Past partners when stopped (only the tidy-up's old cards are hidden). Tests: `test/v16-partners.test.js`, `test/direct.test.js`. |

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

## Order of work

A1, A2 → F1, F2 → B2 → C1 to C5 → D1 to D4 → E1, E2 → F3, F4 → G → the full check (every team, every page, light and dark, `npm test`)
→ screenshots for the owner → go-live by GO-LIVE-DATA-SAFETY.md.
