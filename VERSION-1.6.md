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
| C1 | **Choose the intake first.** Universities opens on a large screen: "Which intake are you looking for?" with one tile per intake the system reads (January 2027, April/May 2027, September 2027). After the choice the list, every university page and every course show that intake only: its courses, its fees, its deadlines, open or closed for it. The intake stays chosen while the person works and is shown at the top with "Change intake". | Mixing intakes confused the teams. | `intake-window.js` (named seasons), `fact-present.js` pageData / liveSeason (a chosen season), `facts.js` list and search (the season asked), `universities-page.js`, `university-page.js`, `server.js` / `portal-api.js` (an `intake` parameter) | No stored data changes; only what is shown. Every team. Up. Done: `intake-choice.js` (the question, the tiles with how many universities have courses for each and whether it is closed everywhere, "Intake: ... · Change intake"; kept in the tab and in the address `?intake=2027-01`, links carry it), `intake-window.js` `choices`, `byCode`, `suggested`, `fromSheet`, `/api/facts/intakes`; the automatic window's tile is marked and has the keyboard, the person presses it; a university with nothing for the intake says "No courses listed for April/May 2027 yet"; the search's every-season label fixed (each course its own start months); the dead "next year" filter removed. |
| C2 | **Find course from the student card opens the approved UCAS-style Universities page**, not the old finder: the intake question first, then the list with the student named at the top ("Shortlisting for ..."), the level and subject of the card already chosen, Shortlist going to that student. | The old finder layout was never meant to be seen any more. | `universities-page.js` (the `?for=` path), `finder.js` (no longer loaded) | Same results, one layout. Every team that shortlists. Up. Done: `?for=ID` asks the intake with the student's own (their sheet's) marked, then the list with "Finding courses for ... · intake · level" and Stop; the card's level and subject chosen as filters; eligibility tags from `/api/eligibility` and "Eligible for ..."; `finder.js` and the dead `window.Shortlist` removed. |
| C3 | **Courses as a compact list with a search bar that stays at the top** while scrolling: search words, level filter (All, Foundation, Year One, Undergraduate, Pre-Masters, Postgraduate, ...), with counts; each course one row: name (a link to the university's own course page), level, start, length, campus, fee, scholarship, apply by, Share and Shortlist. Closed courses of the chosen intake are hidden under "Show closed". | Finding one course in big cards meant scrolling a long page. | `university-page.js` renderProfile, `universities.css` / theme rules, `build-chrome.js` | Same data. Every team. Up. Done: `course-rows.js` (one row per course, also in the course search), the toolbar ("Search N courses", the levels present with counts, "Show closed (n)") that stays under the jump bar, rows under level headings, a pathway college's degrees named as progression degrees, "Asks more" on a course asking more than its level; the jump bar bug fixed; a narrow list folds each row into short lines. |
| C4 | **Share and Shortlist side by side** for everyone who shortlists (Admin, branches, the Follow-up Team, a Manager with teams); the Application and Mock Teams keep Share. | Owner. | `fact-finder.js` ShortlistFor.button | Up. Done. |
| C5 | **Course links**: each course name opens the university's own page for that course when the system has found it (the 4-day sitemap reading, `course-links.json`). | Owner; README already promised it. | `portal-api.js` /api/fact-courses, `university-page.js` | Up. Done: `/api/fact-courses` answers for a partner's courses (`profile`); Share's copied text has the course page. |

Fix round 1 of task C (the review of 4 Dec 2026): Share of a course shown for April/May or September reads that intake's course, fee and apply-by date (it named January before); a course shortlisted from that intake gets that intake's fee (the Shortlist request passes its intake to the server, `fact-present.js` `seasonOf`); a direct route's page opened for an intake with no date of its own shows no other intake's "Apply by"; when every course of the intake is closed the level chips count the closed courses; the intake line keeps one line on a phone; the helpers that were written two or three times (a course's length, name and money, the card's levels) are in `fact-present.js` once, and two unused exports are gone. No stored data changes shape.

Fix round 2 of task C (the second review of 4 Dec 2026): Share of a direct route's course gives the "Apply by" date its row shows, its own intake's only (`fact-present.js` `ownApplyBy`, used by the page, its rows and Share; it said "Not given" before); a direct route's course goes by its name ("Accounting and Finance BSc (Hons)", not "... : £19,000"), so the student's card keeps the name and the course's own fee is found (a course shortlisted before by its written line is still found); money reads the same everywhere (`plainMoney` leaves out a list dash; `levelCard` finds a level's fee and scholarship the same way on the page, in the course search, in Share and for a shortlisted course, which also takes the course's own scholarship first); the course search row of a course with no fee or scholarship of its own shows its level's, as the page does, and a long fee is shown by its amount (the whole of it on hover), like a scholarship; a search row with no intake of its own carries the intake chosen (`rowIntake`), never an empty one; a direct route's date on the list is written short, as on its page. Tests now run the code (Share, the shortlisted course, the course search on made-up universities) instead of reading its text: `test/version-1-6-universities-fix2.test.js`. Effect on work: what a team copies to a student and what the card keeps now agree with the row they looked at; productivity up (no second look at the university page). No stored data changes shape; options saved before keep their text.

## D. Data that can be trusted

| # | What | Why | Code | Effect |
|---|---|---|---|---|
| D1 | **Pathway colleges read as pathways.** A pathway college offers the International Foundation Programme (IFP), the International Year One (IY1) and Pre-Masters (with the Masters). Degrees on its page are the degrees a student progresses to, never direct entry; the levels, lengths and scholarships are filed under the programme the student starts on. | The Navitas toolkit's sheets name them Bachelor / Master. | `navitas-toolkit.js`, `fact-present.js` levelOf / scholarshipFor, `facts.js` search levels | What is shown and filtered; the stored readings are not changed in shape. Up. |
| D2 | **One name per university.** One shared name rule (`uni-names.js`) used by every reader and lookup: "Bangor University" = "University of Bangor"; a university and its own pathway college stay separate pages. Existing duplicates are listed for Admin with a Merge button (nothing merged by itself). | Two names for one university split its data. | `facts.js`, `apply-through.js`, `partner-names.js`, `navitas-toolkit.js`, `partner-refresh.js` | Merge only on Admin's press. Up. |
| D3 | **Readings compared across partners.** Each university page keeps what each partner portal said (already `profile.others`); where they differ (fee, scholarship, deadline) the page shows the difference with the source so the team picks the right one, and fills only gaps by itself, never overwrites. | Different portals say different things. | `fact-merge.js`, `partner-refresh.js` fillIn, `university-page.js` | Up. Apply Board has no reader (no login method in the code); built only when its login is available. |
| D4 | **A live reading that stops working tells Admin**: a notification and an email to the office mailbox when a partner login fails, a reading comes back empty or shrunk, or a reading has not run when due; `/healthz` shows each reading's last good run; a "Data readings" line on Universities for Admin. | Owner. | `partner-refresh.js`, `navitas-toolkit.js`, `course-sitemap.js`, `shared/mailer.js`, notifications | Up. **Done** (4 Dec, branch v16-partners): `readings-health.js` keeps each reading's last run, last good run and problem in `readings-health.json`; a NEW problem gives Admin one bell notification, one line in Activity and one email to the office mailbox (at most one a day for a reading; with no mailbox, the notification only); one "working again" notification when it recovers; overdue checked every half hour; fix round 1: each problem has its own key (a new problem of the same kind is told), sign-in errors marked (refused, page changed, website fault), overdue only after the reading had its chance since the server started or woke; fix round 2: the Adventus sign-in judged by where the form sends it (back to the sign-in page is a refused login), a partner whose readings fail after its sign-in is told even when another partner read well, an empty answer is one problem whatever error its words quote; `/healthz` has `readings` (names, states, last good run; no error text); "Data readings" line and window on Universities (`readings-line.js`, Admin only); Navitas failures written in Activity. Tests: `test/readings-health.test.js`. |

**D1 to D3, built (4 Dec 2026, branch v16-data).**

- **D1, pathway colleges.** One vocabulary of course levels, `student-details/levels.js` (Node and the browser), used by the toolkit's
  reading (`navitas-toolkit.js`), the page (`fact-present.js`, `university-page.js`), the list's rows and level filter
  (`universities-page.js`), the search filter (`facts.js`), Find course's eligibility (`server.js`) and the student card's levels
  (`CARD_LEVELS`). A pathway college's page groups its courses under the programme the student starts on: "International Foundation
  Year (IFP)", "International Year One (IY1)", "IFP or IY1" (the toolkit's September Bachelor list does not say which) and
  "Pre-Masters"; each heading has one line, Route ("4 years in all", "3 years in all", "Pre-Masters, then the Masters"), Starting fee
  and Scholarship; each degree row says "IY1, then this degree" or "Pre-Masters, then this Masters", never direct entry. In the search
  filter a college's programme counts as Foundation, Year One or Pre-Masters (an "IFP or IY1" degree under both), never Undergraduate
  or Postgraduate, and a Foundation or Year One student finds the "IFP or IY1" degrees. The toolkit's January column and its
  September column are each their own intake (the sheet's header changed to "Courses for Sept 2027 | FOR JAN COURSES", so September
  was being lost). Scholarships are filed by the programmes a line names: a UG line is both routes to a Bachelor (IFP and IY1), a PG
  line the Pre-Masters, a plain "Masters progression" line no programme (it is kept in the notes under "Scholarships on the degree"),
  never on the Pre-Masters; "Integrated" is the IY1. Stored readings keep their shape (the same page fields; only the course lists'
  headings and an intake more). Tests: `test/v16-pathway-levels.test.js`, `test/navitas-toolkit.test.js` (updated).
- **D2, one name per university.** `student-details/uni-names.js`: one rule for when two names are one university (case, accents,
  "University of X" or "X University", ", University of London", a town after a comma, the short names UWE, QMUL, RHUL and others;
  a provider's campus such as "(QA)", INTO, Kaplan, ONCAMPUS or an ISC stays its own place; "University of London" is not "University
  of West London"). Used by `facts.js` (the partner pages' lookup; the list of other spellings kept there is gone), `apply-through.js`
  (its list of other spellings is gone; found the same on every page, except that the Oxford Brookes QA campus now finds its own
  place, not the main university), `partner-names.js`, `navitas-toolkit.js`. A new page, or a page renamed, that is a university
  already in the list is refused, naming the page that exists. Admin sees "Possible duplicates (n)" beside Data readings on
  Universities (no extra request: `/api/readings` carries the pairs); its window shows each pair side by side, the page added first
  marked as kept, and Merge, which asks first. Merge (`POST /api/facts/merge`, Admin only, Activity records it) keeps that page, fills only
  its empty places from the other (texts, level rows, intakes, steps, rules, the partner's details; the other partner becomes one more
  partner), keeps the other name as an alias, removes the other page, and keeps the other page's id pointing to the kept page
  (`merged` in fact-file.json), so a student's option or a task saved on it still opens the page kept; its course page links are kept
  for the kept page (a link it has is never replaced). Student cards' references are moved to the kept page (fix round 1). Stored: `aliases` on a merged page and the
  `merged` pointers, only after a merge. Tests: `test/v16-one-name.test.js`.
- **D3, the partners' readings compared.** The Thursday refresh keeps each partner's own last reading of a page beside its figures
  (`profile.readings`: for Real Dreams, Adventus or Apply Board, the read time, each level's fee, scholarship, entry and English, the
  dates and the start months; only on a page read by a partner, and only what the reading gave). The figures shown stay the main
  partner's, with only its gaps filled from the others; nothing is overwritten. The page says "Sources: Real Dreams (read 4 Dec),
  Adventus (read 1 Dec)" under its four facts, and where two partners give a different fee, scholarship, entry requirement, English,
  intake or apply-by date, a small "Partners differ" note opens to each partner's value and read date (`fact-present.js` `sources`,
  `differences`). Apply Board has no reader (its sign-in asks a person to prove they are not a robot): it is listed as "not read by
  itself" and has no reading to compare. Tests: `test/v16-partner-readings.test.js` (two made-up partner answers that differ).
- **D1 to D3, fix round 1** (the review of 4 Dec 2026, 12 findings; tests `test/v16-data-fix1.test.js`):
  - Merge moves the references: after the confirm, every University option and application task on a student's card that points at
    the removed page (`cards.moveUniversity`) and every interview guideline file kept under it (`mockGuidelines.moveUniversity`, its
    name too) point at the page kept, in one write each; Activity says how many moved. Whatever else saved the old id is read through
    `facts.resolve`: a shortlisted course's fee and link (`factsForOption`), a course page link typed on a card, the course rows of the
    page (`/api/fact-courses`) and a branch's students at each university (`universityStudents`, which also finds a name by the one
    name rule). The student card page itself is not changed (it is being rebuilt on another branch).
  - The Navitas reading with two pages of one college: a name is found by its exact spelling first (`uni-names.js` `find`), and the
    reading writes the toolkit's own page; a page kept by a Merge keeps its name and its other names (the sheet's name is added as one);
    a college whose page refuses the save is counted (`refused`) and told to Admin as a Data readings problem and in Activity. The
    Merge window says what the toolkit does to a college it reads, and calls the kept page "Kept (added first)".
  - Pounds: "15500* GBP", "1,500 GBP", "GBP 4,000", "17,520 - 21,430 GBP", "Fee Range From: 17950 £22,450" and a range over two
    lines are read as pounds and written one way (`fact-present.js` `pounds`, `plainMoney`): "From £15,500", "£17,950 to £22,450".
    An "IFP or IY1" degree shows and stores both routes' scholarships ("IFP £2,000 · IY1 £1,500"). The IFP and IY1 cards count the
    "IFP or IY1" degrees. A pathway row stays short (the scholarship by its amount, "3 yrs", "3 to 4 yrs", "PM + Masters"; the rest
    on hover). A London campus ("University of Sunderland in London", "... London Campus") is the university; "West London" and
    "East London" stay names.
  - One reader: `levels.js` holds the programme words used by `levelOf`, `isProgramme` and `programmesIn` ("IMP" is the Pre-Masters,
    "Integrated Masters" too, "Integrated" alone the IY1), and `cardLevelOf` for the card's study levels, now used by `course-index.js`
    and `eligibility.js` (each had its own list). `branch-insights.js` and `uni-logos.js` find a university by `uni-names.js`.
    Removed: `/api/courses` and `searchCourses` (no page called them; the test now searches as Universities does), the unused
    exports `pageFor` (facts.js) and `readCourses` (navitas-toolkit.js). A branch or the Follow-up Team opening a university's page
    is answered "no Apply through entry" instead of a refusal (no failed request in the console).
- **D1 to D3, fix round 2** (the second review of 4 Dec 2026, findings F1 to F7; tests `test/v16-data-fix2.test.js`):
  - F1, a merge and the toolkit: a page Admin kept that is not the toolkit's own (it has other names and its own name is not the
    sheet's) only has its empty places filled by a reading (`fillGaps`), with the intakes' dates read as every reading reads them
    (`mergeIntakeDates`: a date the team corrected stays). The team's overview, courses, notes and programme figures are never
    replaced. The toolkit's own page (the sheet's name) is written as before. The Merge window says which of the two happens.
    No new stored field.
  - F2, the scholarship of an "IFP or IY1" degree: each route's amount is the one tied to a scholarship word ("3,000 discount" is
    £3,000, "Up to 2000 GBP for UG" is "Up to £2,000"); what the line says is paid after it ("Fees after schl", "Net Tuition Fee
    after scholarship") is never taken (`fact-present.js` `scholarshipAmount`). A route with no scholarship amount is written in
    full, shortened on the row with the whole on hover; the same amount on both routes is written once. The same on the page, the
    course search and a shortlisted course. A course row shows a level's scholarship by that amount too (no figure cut in two), and
    so does the scholarship figure of a level card on the page (found on the demo: the IY1 card showed the fee after it, £14,000).
  - F3, levels: a "Postgraduate Diploma" (or "Post Graduate Diploma") is postgraduate, not the Pre-Masters; "MSc Nursing" and the
    like are postgraduate on the card's levels too; a name that starts with its degree's letters ("MSc Foundations in ...") is that
    degree unless a programme is joined to it ("BSc ... with International Foundation Programme" stays the foundation); "Business
    with Foundation Year" is undergraduate.
  - F4, a merge keeps the course page checks: the weekly check's results (`course-watch.json`, a "changed" warning nobody has
    confirmed) and the sitemap reading's courses not found (`course-sitemaps.json`) of the removed page are kept for the page kept
    (`moveUniversity` in both; a check the kept page already has is never replaced; a merge during a run is done again on its write).
  - F5, left for the merge: `cards.js` gained `moveUniversity` (fix round 1) though task D was not to touch `cards.js`; the main
    session keeps it and merges it with the card branch.
  - F6: `/api/readings` answers an account without Admin's rights "nothing to show" (200, no readings), so opening Universities
    leaves no failed request in its console.
  - F7: a page read by the Navitas toolkit has the Sources line too ("Sources: Navitas toolkit (read 4 Dec)"); the toolkit is never
    compared in "Partners differ".

## E. Partners

| # | What | Why | Code | Effect |
|---|---|---|---|---|
| E1 | **Partners as a compact list** (one row each: name, status, city, agreement dates, contacts, actions) instead of large cards. | Owner: more professional, quicker to scan. | `b2b-page.js`, `direct-page.js`, `agents` page, styles | Up. **Done** (4 Dec, branch v16-partners): `partners-list.js` (shared by the three pages) draws one row per partner (name, status, city or campuses, agreement, main contact, students and visas, actions) with a search and status chips; a row opens the full details (the same view and editor as before) in a side panel over the list. Admin and the Manager, light and dark (HAND8 in `build-chrome.js`). Fix round 1: the panel keeps the keyboard focus inside it; the tab counts leave out Past partners (as the list's All); the working and Past tables line up; the old card styles removed; the shared row cells in `partners-list.js`. Fix round 2: the two tables are lined up only while Past partners is open and only when the name keeps its room (never wider than the box); Partner Universities stays a table at 1180px and less (`test/v16-partners-fit.test.js`). |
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

**Built (4 Dec 2026, branch v16-data).** Checked first: no page loads the old finder any more (fact-finder.js is the Shortlist and
Share module, used); no `window.Shortlist` code is left; every file in `scripts/` is run or named by a document, a test or another
script, so none was removed. Removed: about 590 style selectors of pages that no longer exist (the old finder, the old course cards,
the student portal, the Follow-up "send to many", the old task board, the old bookings list), only selectors whose class no page,
script or style-building script names. Pictures on Universities, the list and a university's page are made lazy before their
address is given. Measured in the demo as Admin (bytes as the browser reads them, before = 4da2b1e, after = this branch; over the
wire the server sends them compressed and the browser keeps them):

| Page | Requests | Scripts | Styles |
|---|---|---|---|
| Universities | 119 to 120 | 17 files, 470 KB to 18 files, 490 KB | 1712 KB to 1604 KB |
| A university page | 37 to 38 | 15 files, 468 KB to 16 files, 487 KB | 1712 KB to 1604 KB |
| All Students | 32 to 32 | 549 KB to 549 KB | 1686 KB to 1580 KB |
| The student card | 26 to 26 | 437 KB to 437 KB | 1766 KB to 1660 KB |

The one new request is `levels.js` (12 KB), the one list of course levels. The heaviest part of Universities is its pictures (about
80 on opening the list, about 29 MB as the partners' sites give them): the server keeps each picture at its full size, and no
smaller copy can be made without an image library; left for a later step.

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
| J5 | **Who sees what, enforced by the server:** Admin, the Manager (Admin's rights everywhere, answer 35) and each branch for its own students: all six tabs, edit and upload. Application Team: Profile, Application (edit, upload), Mock (view). Mock Team: Profile, Application (view), Mock (edit mocks, upload only the Pre-CAS Interview Result). Follow-up Team: Profile, Application, Mock (answer 38); it keeps its own Inquiry work, that is Edit profile, Add note, Find course and Shortlist, only on the students it works on (Inquiry, Defer), and every other student's card is view only (fix round 1, the default the main session chose; the owner may still change it). Payment, CAS and Visa data (values, amounts, dates, and the notes, tasks, checks and remarks that carry them) are never sent to the teams that do not see those tabs. | Owner. | `shared/teams.js` teamOf / canEdit, `portal-api.js` cardColumns, `header.js` (the Manager's menu) | The Manager can change data from now on. Up. |

**Status of J (built 4 Dec 2026, branch `v16-card`, not live):** J1 to J5 built and checked on the demo (every account, light and
dark, 1440 and 390 wide, the card in the All Students side panel too) and in `test/v16-card.test.js`. What was decided where the
spec left it open: a tab's badge counts the documents due by the events already recorded (Application's always; the Pre-CAS
Interview Result once the Pre-CAS Interview is recorded; an installment's receipt once it is paid; the CAS Letter once the CAS is
received; E-Visa and Share Code once the visa is received), and Profile's badge counts its missing details; with UKVI Interview No
or empty both the Visa Received and Visa Refused dates are offered (a visa can be refused without an interview), never both kept;
a field hidden by the UKVI answers is emptied only as part of the confirmed change ("(emptied)" on Check before saving); Undo after
Add Payment takes the payment back but keeps an uploaded receipt (it can be replaced); the 4th installment counts in the Remaining
Balance; the Manager may not change, lock or remove an Admin account or Admin's password; the notifications of the live readings
stay for Admin. A library kept as it came (`student-details/vendor/`, pdf.js, used only to make a big PDF smaller) is served
unchanged under the `/niec` folder.

**J, fix round 1 (the review of 4 Dec 2026, branch `v16-card-fix1`, not live).** Thirteen findings; eleven fixed, two kept on purpose.

1. Notes (the Timeline): an account without the Payment, CAS and Visa tabs is sent no note line about those columns (a card change
   keeps only its other lines), no note of a finished payment, CAS or visa task, and no "Payment made on ..." style note; it is sent a
   payment, CAS or visa task only when the task is its own, it gave it or had it, and then without what the task wrote to those columns.
   Read time only (`portal-api.js` cardFor): the stored notes are unchanged, so Admin, the Manager and the branch still see every word.
2. The sheet: `viewFor` and `sheetViewFor` (`shared/teams.js`) leave the Payment, CAS and Visa columns out of every row and out of the
   list of columns for those teams, its own students included; a Remarks line the portal wrote about a payment, CAS or visa says only
   what happened and when it was written ("3 Dec 2026: Payment made."). The checks of a payment, CAS or visa day are Admin's and the
   branch's only. The Follow-up list says "Payment made", "CAS received", "Visa issued" without the day or amount.
3. A visa task answered "Visa refused" writes the day typed and confirmed as the Visa Refused Date (Visa Rejected needs it).
4. A payment task records one installment as Add Payment does: which one (the first not recorded is offered), its day (the Payment
   Date for the 1st, the 2nd to 4th Installment Date for the others), Paid Through and the amount; the 4th installment too. Payment,
   CAS and visa answers come only from an account that sees those tabs; another team closes such a task with a few words.
5. The Follow-up Team: see J5 above (`Teams.cardTabs` shortlist, the options route on the server, `student-page.js` canShort).
6. An amount that is not a number says so ("Tuition Fee: type an amount in numbers."), not "is not a real date".
7. The Remaining Tuition Fee tooltips name the 4th installment.
8. **Kept:** with UKVI Interview No or empty, both the Visa Received and the Visa Refused dates are offered. A visa can be refused
   without an interview, and Visa Rejected needs the Visa Refused Date; hiding it would leave a refused student with nowhere to record
   the day. Only one of the two is ever kept.
9. **Kept:** a tab's badge counts a Payment Receipt, the CAS Letter, the E-Visa, the Share Code or the Pre-CAS Interview Result as
   missing only once its event is recorded (the installment paid, the CAS received, the visa received, the interview recorded). Before
   the event there is nothing to upload, so counting it would show every new student as missing documents that cannot exist yet.
10. Undo after Add Payment says that the receipt stays under Documents and Upload there replaces it.
11. `test/ui.test.js` clicks the card's tabs with the pointer at the place a person clicks (the page drawn at 80%).
12. The Manager's leftovers removed (`team.manager` branches, `hasAdminRights || isManager`, `const manager = false`, old comments).
13. pdf.js moved from 3.11.174 (CVE-2024-4367) to pdfjs-dist 4.10.38, the legacy build, loaded as a module only for a big PDF, with
    `isEvalSupported: false` kept (`student-details/vendor/README.md`).

Tests: `test/v16-card-fix1.test.js` (every route for the Application, Mock and Follow-up Teams and another branch), and the payment and
visa parts of `test/task-finish.test.js` and `test/task-verify.test.js` (the branch and Admin record them; the Application Team is refused).

**J, fix round 2 (the second review of 4 Dec 2026, branch `v16-card-fix1-fix2`, not live).** Nine findings; seven fixed here, one kept
on purpose (4), one already fixed on the data branch (8). Everything is read time only: no stored note, message, check or task changes.

1. Message words: the seven words filled in from the Payment, CAS and Visa columns ({payment_date}, {cas_date}, {visa_date},
   {gross_fee}, {scholarship}, {fee_after_scholarship}, {remaining_fee}; `messages.js` STAGE_WORDS) are not offered by `/api/templates`
   to an account that never sees those tabs (`Teams.seesStageTabsSomewhere`), are refused in plain words in preview and send (and by the
   Claude connector's follow-up) on a student whose tabs the account does not see, and are filled in from the row as that account is sent
   it. A message someone else sent (Admin, the Manager, the branch) whose subject, words or file names hold one of the student's Payment,
   CAS or Visa values (now, or before a change on the card, written as the message words write them or as the sheet holds them) is sent
   to such an account as "Message about Payment, CAS or Visa", with a line saying who can read it, on the card's list and when opened
   (`portal-api.js` messageFor). The person's own messages are always theirs to read.
2. "Details to check": a team ticks off only a check it is shown (`checksFor`), so a right and a wrong guess of a key answer the same; a
   ticked payment, CAS or visa check's "Checked and correct" note and its key in `card.checked` are not sent to such an account.
3. A removed payment, CAS or visa task's note ("Task removed ... Updates: ...") is not sent to an account that would not have been sent
   the task; a task chosen as Payment or Visa whose words do not say so keeps its first line, without updates that speak of payment, CAS
   or visa or hold one of the student's values.
4. **Kept:** the Mock Team's own Dashboard still counts "Payments made" this week. It is a number of the intake only (no student, day or
   amount), it was there before version 1.6, and the Mock Team uses it to see the students it prepared moving on; it is a step, like the
   Follow-up list's "Payment made". Nothing of a single student's payment can be read from it.
5. The Follow-up list says "CAS issued" for CAS Issued and Visa Lodge (answer 38's steps: "Payment made", "CAS issued", "Visa issued");
   Admin's own list keeps "CAS received" and "Visa lodged" with the day.
6. The Application tab's empty-list line names only the buttons the account has (the Follow-up Team: Find course and Assign; a view-only
   card: "Nothing assigned yet.").
7. The "Mark as done?" window no longer suggests the removed document checklist: a payment task suggests "Paid at the bank, receipt sent
   by email.", a visa task "Decision letter received by email.", any other "Called the student; they will bring it on Monday.".
8. Not touched here (Universities asks Apply through only for Admin and the Application Team: fixed on the data branch).
9. The last two Manager conditions (`appReach`, `teamReach`) removed: the Manager has Admin's rights and is answered before them.

Tests: `test/v16-card-fix2.test.js`: the message words per account (the Application, Mock and Follow-up Teams refused; a branch on its
own student, Admin and the Manager filled in), the withheld messages, the checks, the removed tasks, the Follow-up wording, and a walk
of every `/api` route the code names (read from the code at test time, so a new route is walked too) as the Application, Mock and
Follow-up Teams and a branch, searching every answer for the seeded Payment, CAS and Visa values.

### Full check, the student card (findings 1 to 14 of the card check, and teams 5, 6, 7)

1. The Application Team (and every account given the Mock tab) is sent the Mock columns it shows (mock 1 to 4 and the Pre-CAS result),
   view only; still no Payment, CAS or Visa column (`portal-api.js` cardColumns; `Teams.MOCK_COLUMNS` exported).
2. Printing from the All Students side panel prints the whole card, as the card page does: on beforeprint the card's own page is copied
   into the panel's page with its sheets and put back on afterprint (`card-drawer.js`).
3. "Check before saving" warns (it does not block) when the payments add up to more than the Net Fee, and by how much; on the card's
   Edit and on a payment task. Nothing is written before Yes.
4. On paper: no buttons, no note box, no Back / Next bar, and "Skip to content" never prints on any page (`header.css`).
5. The tab strip wraps on A4 and is not cut; the Fee is printed above the Installments so neither is pushed to the next page.
6. The card always prints in the light look on white (`header.js` sets dark mode aside while printing; the saved choice is untouched).
7. A document's line on a phone keeps its name readable beside View, Download and Upload.
8. The Profile badge counts the same fields the Profile box shows; an optional empty field (Gender) says "Not added".
9. "Additional discount (£ or %)", as the other three fee parts.
10. Money always has two decimals, the minus before the £ ("-£95,249.50"), from one function (`card-fields.js` pounds).
11. Timeline changes show dates as "1 Dec 2026".
12. All Students refuses, on the server and in the cell, in plain words: Pass with a Visa Refused Date, Fail with a Visa Received Date
    (`Teams.rowProblem`; a result without UKVI Interview Yes was already refused). No stage moves, no date is filled in.
13. "Details to check" ends with "Wrong? Correct it with Edit on the tab it belongs to, or on All Students."
14. Find course from the card: a student whose intake has passed is no longer shown "Their intake" on another season; the page says
    their intake has passed and suggests the next one.
- Teams 5: the card's journey marks Payment, CAS requested, CAS issued, Visa lodged and Visa issued done only by their recorded date
  (answer 2); a step the stage has passed without its date shows "Day not recorded", with no tick (the card answer's `steps`).
- Teams 6: at 390 wide every tab is readable; when the strip scrolls, its edge fades on the side with more tabs.
- Teams 7: "View only" is a clear note with an eye, spaced from the tab strip, in the Chrome look, light and dark.

Tests: `test/v16-check-card.test.js`.

## Full check, the pages (every page but the student card; 4 Dec 2026)

The full check of version 1.6 (three lists: Admin and the Manager, the branches, the teams) found these faults; each was fixed for every
team where the cause is shared (answer 20) and checked on the demo at 1440 and 390, light and dark.

**Admin and the Manager**
- admin 6 (major, data): opening All Students as Admin wrote the worked-out fee columns (Fee After Scholarship, Remaining Tuition Fee)
  and the grouped row order back to the server, and Activity named them as "Changed". Now opening All Students writes nothing for anyone:
  the page leaves the worked-out columns out of its own copy of a row (`app.js` rowText), an order alone is never sent (Admin too), and
  the server (`server.js` keepStoredCalculated, sameStudents) keeps the stored worked-out fees of a row on which no person changed a fee
  cell and writes nothing when nothing differs. A fee cell a person changes still takes its worked-out fees with it.
- admin 1 (and branches 3): the S.N corner of All Students sits above the other headings and is solid, light and dark.
- admin 2, 3 (answer 35): the Manager gets the intake + and the intake menu on All Students, and Export Excel on Incentive.
- admin 4, 5: the numbers of All Students scroll sideways as groups on a phone; the page frame clips (overflow-x: clip) instead of hiding,
  so nothing scrolls sideways at 390 and sticky parts keep sticking.
- admin 7: the Partners tab counts follow the list at once after Stop working with.
- admin 8: the Manager is not offered Log out on an Admin account's device ("Admin's own"); "Log everyone else out" says Admin stays.
- admin 9: Users says what the Manager is: Admin's rights everywhere, except changing, locking or deleting an Admin account.
- admin 10: Social Media without a platform marks "Which platform" in red with the other needed boxes, in the same press.
- admin 11, 12: a search only closed courses match says so ("No open course matches. 1 closed course matches.", Show closed); Share of a
  closed course says "Closed" for Apply by and leaves the day out of the copied details.
- admin 14: a logo address that answers with a web page is answered 404 by `/api/media` (the page shows the initials), so the browser
  no longer logs ERR_BLOCKED_BY_ORB; a site that only failed to answer the server is still tried by the browser.
- admin 15: Interview guidelines draws in about 60 ms; the 2 s before the network is quiet are the logos fetched once from the partner
  sites through `/api/media` (kept after that: 0.6 s). Its pictures now load lazily.
- admin 16, 17: back to the top is smaller and pale on a phone until touched; the trends chart scrolls sideways at 390 instead of shrinking.

**The branches**
- branches 1 (major, answer 8): a payment, CAS or visa answer from Today now has the same "Check before saving" step as on the card (it
  was saved in one step for a branch's own student), and the saved toast offers Undo (the task reopens and what it wrote is put back).
- branches 2: Edit profile locks the source's detail with the source.
- branches 5: a branch moving its own student keeps its Undo (the page is not reloaded when the student stays in its view as sent).
- branches 6: the tile dots of Today in dark, for every Chrome team. branches 7: the search on a phone says "Search a student".
- branches 9: a branch Dashboard with no students says "No students yet" under CAS received. branches 10: Find course keeps the
  student's level. branches 11: dead Manager code removed; a branch has no Partners link. branches 12: an error toast goes with its window.
- branches 4 and 8 (the Upload window) are the card's and were left to the card session.

**The teams**
- teams 1 (major): All Students opens on an earlier intake only when it holds students the account works on (every team; Admin
  unchanged), not for students it only browses.
- teams 3: a printed course row shows the whole fee and scholarship. teams 4, 5: the Follow-up list names only "Payment made", "CAS
  issued", "Visa issued" (or "Waiting for payment"), and ticks a step only by its saved day, never by the stage alone. teams 8: the list
  is numbered once, across intakes. teams 9: the steps stay on one line. teams 10: a mock task links to a University's guidelines only
  when it has some ("No guideline yet"). teams 11: Bookings shows the student's stage when it is no longer Mock Stage (nothing cancelled).
- teams 2, 6 and 7 are the card's and were left to the card session.
- teams 12, decided by the owner (answer 40, 4 Dec 2026): **the Follow-up Team's own students are Inquiry, Defer, Hold and Withdrawn**
  (`shared/teams.js` DEPARTMENTS.followup.statuses). On them it edits the profile, adds notes, uses Find course and shortlists (answer
  38's rules) and gives tasks. On every other student (Application Stage and later, PCI Failed, Visa Rejected) it does not give tasks:
  the card shows no Assign a task, and the server refuses one (403, "The Application Team, the Mock Team, the branch or Admin give tasks
  on a student past Inquiry."; `teams.js` followupGivesTask). Its list still shows how far the students it sent on have got, by the step
  only. Unchanged: it moves only Inquiry and Defer students, and only Admin brings a student back from Hold or Withdrawn. A Withdrawn
  student of an earlier intake stays view only for it (an ended stage does not keep an old intake open, as PCI Failed for the Mock Team).

Tests: `test/v16-full-check-pages.test.js` (Admin's save of a page that only worked out the fees or grouped the rows writes nothing and
adds no "Changed"; a branch's move keeps its Undo; the Follow-up steps and numbering; the Manager's sessions; the payment answer from a
branch's Today in a browser, with its check step and Undo; the media answer; answer 40), and the old tests brought to the new rules
(`speed-1-4-browser`, `patch-teams`, `v16-card-fix1`).

### Answer 41 (the owner, 4 Dec 2026, after the full check)

- Withdrawn students of every intake are the Follow-up Team's own, as Hold: an earlier intake stays open to the Follow-up Team for its
  Inquiry, Defer, Hold and Withdrawn students (`seesRowOnEarlierOf` in shared/teams.js). The Mock Team's PCI Failed rule is unchanged.
- On a Hold or Withdrawn student the Follow-up Team shortlists, but "Assign to the Application Team" waits until Admin brings the student
  back to Inquiry or Defer: the card shows the button greyed with "(bring back first)", and the server refuses the send with plain words
  (`followupSends`, `FOLLOWUP_SEND_REFUSAL`; `can.sendCourses` on the card). Sending courses still moves only an Inquiry or Defer
  student to Application Stage, as before. Admin, the Manager, the branches and the other teams are as before.
- Effect: no Apply task the Application Team cannot work; the Follow-up Team keeps its old leads. Tests: test/v16-full-check-pages.test.js.
- Before going live (found by the go-live check): the first start of version 1.6 adds the card's new columns to data.json; the recent
  revisions kept by the code before it are now brought to the same shape at start, so a page a few saves behind at that upload still
  saves (`upgradedText` in server.js, test/v16-upload-columns.test.js).

## Order of work

A1, A2 → F1, F2 → B2 → C1 to C5 → D1 to D4 → E1, E2 → F3, F4 → G, with J1 to J5 built beside D and G → the full check (every team,
every page, the new card, light and dark, `npm test`) → screenshots for the owner → go-live by GO-LIVE-DATA-SAFETY.md.
