# Student Recruit 360: speed and steadiness (3 Dec 2026)

The owner: the system is slow, and the server stops many times; make it very fast. Built beside the Mock Team and Application Team
Chrome-look work, which is in `master` now and merged into this branch. The server part touches server files only; the browser part
(below) changes how the page is drawn and how style rules find their place, not what any page looks like. A later merge with `master`
stops only on generated lines: the style fingerprint lines in `shared/header.js` and the newest entries at the top of CSS-CHANGES.md.
Keep both entries, then run `node scripts/build-dark.js` and `node scripts/build-chrome.js`, so both looks are built from the new rules.

**Nothing changes for anyone's work except the waiting.** No stored data changes shape. Nothing new is automatic. Every answer the server
gives is the same as before, word for word; only how it is worked out changed. The 16 Nov rule and the stage-is-not-an-event rule are untouched.

## How it was measured

3,885 made-up students (the demo students copied 15 times; 5.7 MB of students, 2.8 MB of cards). One Admin saving a cell every second
while six desks (Admin, Manager, Application, Mock, Follow-up, Chitwan) keep asking for Today, the sheet, their Dashboard and their
tasks, as fast as the server answers. Old code and new code on the same data, the same machine.

| (middle / slowest 1 in 20) | Before | After |
|---|---|---|
| Today | 165 / 329 ms | 13 / 118 ms |
| All Students (the sheet and its live changes) | 168 / 399 ms | 5 / 47 ms |
| A team's own Dashboard | 172 / 343 ms | 19 / 93 ms |
| Tasks | 98 / 285 ms | 9 / 77 ms |
| Insights (Dashboard) | 158 / 276 ms | 32 / 186 ms |
| A save | 62 / 99 ms | 53 / 73 ms |
| Answers given in 30 seconds, per desk | 191 | 445 |

The live server's processor is slower than the test machine, so every figure there is larger, by the same proportion.

## What was slow, and what changed

Before: after every save, the server worked out each team's Today, each Dashboard and each page's "changes since" again from nothing,
while everyone else waited. Most of that work repeated what it had just done.

| # | Change | Why | Code | Who notices |
|---|---|---|---|---|
| P1 | Each person's team rules are worked out once per list, not once per student. | Building them for each of 3,885 rows was 1.9 s of every 36 s under load. | `shared/teams.js` viewFor, sheetViewFor, inView | Everyone: faster sheet and Today |
| P2 | A date's reading is remembered by its text; a student's progress (paid, CAS, visa) by exactly the columns it reads; "Details to check" per student until that student or card changes. | The same dates and rules were read for every student, on every page, on every request. | `dashboard-stats.js` isoDate, progressOf; `portal-api.js` checksOf | Every team's Today and Dashboard, Admin's work lists |
| P3 | The "changes since" answer after a save reuses what the last round already worked out, and each unchanged student's text. | Each save made every desk's page rebuild two whole copies of the sheet. | `server.js` servedPatch; `shared/patch.js` (an optional helper, the page itself unchanged) | Everyone with All Students open |
| P4 | The Application and Mock teams' shortened copy of a student they only look at is kept per student. | Their sheet holds every student; each save made thousands of new copies. | `shared/teams.js` sheetViewFor (server only) | Application and Mock teams |
| P5 | Large answers (the sheet, Follow-up, Insights, Universities) are compressed on Node's worker threads. | Compressing 4 MB stopped the whole server for everyone each time. | `shared/server-utils.js` send; `server.js` /api/data | Everyone, most at busy times |
| P6 | Insights finds each student's event once (it looked it up again for every event). The last contact and the office day of a time are remembered. The 6 p.m. backup clock no longer builds a date formatter on every request. | Repeated work. | `insights-engine.js`, `portal-api.js`, `backups.js` | Admin, Manager, every team |
| P7 | Tidying a save (phone numbers, renamed values) works on copies, never on the live students. | It could change a live row in place, so remembered answers (and the "before" of the Activity record) could be out of date. | `workbook.js` migrateWorkbook, ensureRowIds | Nobody; data stays exactly right |
| P8 | `/healthz` also shows `heapMb` and `heapLimitMb`. | To tell a memory stop by the host apart from a fault in the code. | `server.js` | The owner |

Guarded by `test/speed-1-4.test.js`: each remembered answer is compared with the old way of working it out (thousands of made-up students),
and a real server follows six saves by patches and must end with exactly the sheet sent whole. The whole suite (after every pass, merged with master): 623 tests, 622 pass, 1 skipped
(the accessibility check, which needs `axe-core`), none fail. With the widths fix and the fifth pass (below): 638 tests, 637 pass, 1 skipped.

## In the browser (the second pass, same day)

Measured in Chromium with the processor slowed four times (an office computer), 3,885 students, each page opened fresh. "Style" is the
time the browser spends working out how every part of the page looks; while it runs, the page cannot be used.

| Page | Before | After |
|---|---|---|
| Follow-up Team, All Students (the list of 1,600 students) | 7.3 s to open (style 3.1 s, layout 2.4 s) | 2.0 s (style 0.27 s, layout 0.15 s) |
| Admin, All Students | style 0.78 s | 0.42 s |
| Admin, Dashboard | style 0.90 s | 0.32 s |
| Application Team, All Students | style 0.94 s | 0.74 s |
| Mock Team, Today | style 0.20 s | 0.16 s |

| # | Change | Why | Code | Who notices |
|---|---|---|---|---|
| B1 | The Follow-up list styles and lays out only the students in sight; a row further down is drawn as it scrolls near and keeps its place meanwhile by a typical row height. | Every one of 42,000 parts was worked out before the page could be used. | `student-details/followup.html` (one style rule) | The Follow-up Team: the page opens in a quarter of the time. Ctrl+F still finds every student. |
| B2 | 101 style rules that asked the whole page "do you hold Today's tasks / a Dashboard card / the sheet / a university's facts / the header / the demo band / a portal page?" now read a mark on the page instead. `shared/ui.js` puts each mark on while the page holds the part, looking only at what each change adds or takes away. | The browser had to ask those questions again after every change anywhere on the page (each row drawn, each menu opened), the same lesson as version 1.0's 292 sheet and card rules. | `shared/theme.css`, `apple.css`, `header.css`, `student-details/portal.css`, `student-look.css` (selectors only), `shared/ui.js` (the marks), `shared/dark.css` (rebuilt) | Everyone, most on Admin's sheet and Dashboard. |
| B3 | Two helpers in `shared/ui.js` read every size first and then write, instead of reading and writing in turn: the reveal of new cards and the sliding marker under segmented tabs. | Reading a size right after a write makes the browser lay out the page again each time. | `shared/ui.js` | Pages with many cards or tabs (Today, Dashboard, a student's card). |

Nothing looks different: the old and new code were compared element by element (every computed style of up to 4,000 elements per
page) on 12 pages for Admin, the Manager, the Application, Mock and Follow-up Teams and a branch: no difference except the rows of the
sheet still loading (the same between two loads of the old code) and the Follow-up page's total height, 0.5% shorter while the
rows below are not yet drawn. Guarded by `test/speed-1-4-browser.test.js`: no whole-page `:has()` rule may come back, and in Chromium
400 random changes (parts added, moved, removed, classes put on and off, a mark taken off by other code) must leave every mark exactly
equal to what the old rule would have found, before the next frame is drawn.

### Everyday clicks (the third pass)

Measured as the time from a click to the screen answering (the browser's own Event Timing), office-computer speed. Under 0.2 s feels instant.

| Click | Before | After |
|---|---|---|
| Admin opens a task on Today | 0.50 to 0.55 s | 0.19 to 0.22 s |
| The Application Team opens a task | 0.39 to 0.48 s | 0.17 to 0.19 s |
| The Mock Team opens a task | 0.30 to 0.32 s | 0.18 to 0.22 s |

| # | Change | Why | Code | Who notices |
|---|---|---|---|---|
| B4 | Opening or closing a task draws that task again, not the whole of Today (the task opened from the bell still redraws the page, as its Later days group may close). | The browser worked out the look of every task on the page for one click. | `student-details/today-page.js` rowFor (toggle) | Every team on Today |
| B5 | Dates are written by one kept formatter per style (`Portal.dateText`); the office day of a task is remembered by its text. | `toLocaleDateString` builds a new formatter at every call: 129 ms of opening one task for Admin, and one per row on the Follow-up list. The text is the same, "Invalid Date" included (checked on 24,000 dates). | `portal-ui.js`, `today-page.js`, `followup-page.js`, `student-page.js`, `my-dashboard-page.js` | Today, Follow-up, the card's record, My dashboard |
| B6 | The sliding tab pill's watcher searches each changed part once per batch of changes. | Scrolling All Students removes each row that left the screen on its own, and each removal searched the whole table again. | `shared/ui.js` | Everyone scrolling All Students |

Checked element by element, old and new code, after opening two tasks and after opening and closing one, on Today for Admin, the
Manager, the Application and Mock Teams and a branch: no difference.

### The sheet, long lists and a save nobody asked for (the fourth pass)

Measured the same way (Chromium, processor slowed four times, 3,885 students). "Parts styled again" is the browser's own count of the
parts of the page whose look it works out again after one action: fewer parts, less waiting.

| Action | Before | After |
|---|---|---|
| All Students, scrolling down eight steps (the Application Team) | 3.5 to 4.4 s of style work; 8,100 to 8,500 parts styled again each time rows come into sight | 0.9 to 1.3 s; 1,500 to 2,900 parts |
| The same for Admin | 1.7 to 2.2 s; 9,700 to 9,800 parts | 0.7 to 0.9 s; 2,600 to 4,700 parts |
| The Application Team opens a task on Today | 2,040 to 2,885 parts; 0.22 to 0.57 s from the click to the screen (middle 0.33 s) | about 650 parts; 0.12 to 0.24 s (middle 0.16 s) |
| The Mock Team opens a task | 1,256 to 2,081 parts; 0.22 to 0.40 s (middle 0.24 s) | about 470 parts; 0.10 to 0.18 s (middle 0.12 s) |
| Admin opens a task | 2,031 to 2,397 parts; 0.19 to 0.27 s (middle 0.24 s) | about 710 parts; 0.12 to 0.29 s (middle 0.14 s; the slowest is the first click) |
| A probe: one row put into the middle of the Follow-up Team's list of 1,607 students | 3,232 parts, 0.15 s | 4 parts, 0.02 s |
| The Application or Mock Team opens All Students, or changes the intake tab | the page sends the order of all 885 rows by itself and shows "Unsaved changes…"; the server answers "nothing changed" | nothing is sent |

Measured once more on the final code, after `master` with every branch's Chrome look was merged in (one run each, All Students scrolled
down five steps): the Application Team, 3.1 s of style work on `master` and 0.6 s here; a branch, 1.8 s and 0.7 s.

| # | Change | Why | Code | Who notices |
|---|---|---|---|---|
| B7 | A dropdown cell of All Students is a label that looks like the dropdown. The real dropdown is made at the first press or key on the cell and opens at once, so the click, the keyboard and what each account may change are as before. (Chrome, Edge and Firefox open it at once. A browser that cannot open a dropdown from a page's script, such as an older Safari, makes it at the first press and opens it at the next.) | The sheet drew a real dropdown, with every choice inside it, in each dropdown cell in sight: about 340 dropdowns holding 690 choices for 51 rows, a third to a half of the work of drawing the sheet. | `student-details/app.js` (the cell), `style.css`, `shared/apple.css`, `theme.css`, `scripts/build-chrome.js` (the label takes every dropdown rule) | Everyone on All Students, the Application Team most |
| B8 | Twelve style rules of the kind "the part after any part" (for example "whatever comes after the intake tabs") now name a class, which the page scripts give those parts. | The browser cannot file such a rule under a class, so it tried it everywhere: each row put into, or taken out of, the middle of any list made it style the list again. The sheet does that at every step of scrolling, Today at every task opened. | Selectors in `shared/theme.css`, `apple.css`, `student-look.css`, `student-card.css`, `universities.css`, `phone.css`, `events.html`; one class added in six page scripts | Everyone: scrolling All Students, opening a task on Today |
| B9 | A team's page no longer sends the order of the rows by itself. | The sheet groups its rows when it opens (each partner's students together). Only Admin's save stores an order: a team's save keeps the cells it changed and the students it added or deleted (`server.js` teamSave). So until Admin's own page had stored the grouped order of an intake, every Application or Mock Team page sent the whole order after each open and each change of intake tab, showed "Unsaved changes…" and was answered "nothing changed". | `student-details/app.js` (autoGroupRows, saveData), `shared/patch.js` (orderOnly); the server is unchanged | The Application and Mock Teams: no "Unsaved changes…" for nothing; the server answers one request less per open |

B9 is the only change here to what a page sends. It sends less, never more: a team's change (a Status, a colour, a student added or
deleted) is sent and stored exactly as before; the server ignored a team's order then and ignores it now. Admin's page still stores the
grouped order, as before. Nothing is written that was not written before. The page stands exactly where the answer to the old save
left it (it takes the grouped order as read), which matters for one safety net: when the server no longer has the version a page
started from (a restart), the page puts its own change back on top and saves again (the owner, 28 Nov 2026). The first build of B9
left the page one step short of that state, and the safety net would have shown "Not saved" instead; it was found in review before
anything was pushed, is fixed, and has its own test in the browser against a real server.

Nothing looks different. B7 was compared pixel by pixel with `master`, at 48 places down and across the sheet, for Admin, the Manager,
the Application Team, the Mock Team and a branch, light and dark: no pixel differs. (The first comparison found one column of pixels a
shade apart at the edge of a letter in cells the account cannot change: a locked dropdown cuts a sliver, under one pixel, off the
outer edge of its first and last letter, and the label drew them whole. Nobody could have seen it, but the label now cuts at the same
place.) B8 was compared element by element (every computed value of every part, and of its ::before and ::after) on the University
page, the student card, Events and marketing, Find a university, Today and the phone page, for Admin, the Manager, the Application,
Mock and Follow-up Teams and a branch, in the Apple look and the Chrome look, light and dark: no difference.

After `master` was merged in (twice on 3 Dec: the Application Team's and then every branch's Chrome look), the whole branch was
compared with `master` once more in the same way, on 48 pages: Today, the Dashboard, My dashboard, the Follow-up list, the student
card, Universities and a University page, Events and marketing, Bookings, Users, Activity, Partners, My email and the phone page, for
the six kinds of account, light and dark. 44 are the same in every value. Three are the Follow-up list (the Follow-up Team's Today
and its All Students, light and dark): its total height is 0.5% shorter while rows further down are not yet drawn, which is B1 above
and nothing else. The last is the notice "This student cannot be opened", the fault fixed below. All Students itself was compared
pixel by pixel again: no pixel differs for Admin, the Manager, the Application Team, the Mock Team and a branch (now in the Chrome
look), light and dark. (Users and Activity list what each test server has recorded, so they were compared with both servers freshly
started on the same data. In the first of these comparisons Bookings differed at one opening and not at the next, between two
openings of `master` too: the stored width of a tab highlight that the Chrome look does not draw, so nothing anyone sees.)

Guarded by `test/speed-1-4-browser.test.js` (no rule of the B8 kind may come back in any style sheet or page; each rewritten rule must
name a class its page script really gives; in Chromium a row put into a list of 150 must style fewer parts than the list holds, in
every look; a dropdown cell must be drawn as a label, and a real dropdown and its label drawn in the same place must be equal to the pixel,
locked or not, in every look), `test/speed-1-4-team-order.test.js` (a real server and the real page: the
Application Team opens All Students whose stored order is not the grouped one, nothing is sent for 7 seconds, then a Status it changes
is sent and stored without an order, and the stored order is still Admin's; and a change answered "that version is gone" is put back
on top and saved, with no "Not saved" banner) and `test/ui.test.js` (the dropdown opens at the first press and by keyboard).

**A fault found on the way, and fixed.** The notice "This student cannot be opened" (a student who is not in the person's list, or a
link to a student who was deleted) was drawn at two sizes from one opening to the next: at its plain size at most openings, fitted to
the window like the card itself at some, and always fitted after the window changed size. The page fits whatever is on it once as it
opens; the notice was left out when the server's answer came after that moment. It is now fitted as it is shown
(`student-details/student-page.js`, one line), so it has one size, the size the card has. Every account; `master` has the fault too.
Guarded by `test/card-notice-fit.test.js` (the real page against a real server, the answer at once and late). No data is touched.

Left on purpose:

- **The hints under headings** (rules such as "the paragraph after a heading", about 85 headings): they make the browser look again
  only at the paragraphs of a list, not at the list, and naming them would mean a class on every heading of every page.
- **The colour of selected text** is one rule for every part of the page, which costs the browser about a tenth of its style work.
  Narrowing it could change how a selection looks in browsers that do not pass that colour down, so it stays.
- **All Students opened in one of two widths** (45 or 51 rows drawn, the whole table 8,094 or 8,331 px wide), in the old code and
  the new alike. It is not a speed matter and nothing here changed it; it was written down so it was known. **Put right the same
  day, in a piece of work of its own** (the owner's answer 21 in CLAUDE.md; `settleSheet` in `student-details/app.js`;
  `test/all-students-same-open.test.js`). The cause was not the page's font but the list of partners. The page asks for the students
  and for that list together. When the list arrived after the students, the Receiving Partner and University Partner columns had
  been measured without it and stayed as narrow as their headings (237 px less in all, names cut); when it arrived first, they had
  room for the longest name, and six more rows were kept drawn, counted by a guess of their height. A font that arrives late moves
  the widths too: for Admin and the Manager only on a computer that does not have the font itself (measured there: 32 of 41 columns,
  1 to 25 px each), for the teams in the Chrome look on every computer, as that look's font always comes as a file. Now every open
  has the full width and the same rows.

### All Students: an open list stays open, and the rows are drawn once (the fifth pass)

The work that makes All Students open the same every time (the owner's answer 21, done in a session of its own) was handed to this
session before it goes to `master`. Checking it showed three more things. All three are in `student-details/app.js`: no style file, no
server file, no stored data, nothing new is automatic, and nothing anyone sees on the sheet changes except what is said here.

1. **A list that is open stays open while another desk saves.** Whenever anyone at another desk saved anything, the page drew every row
   again, and a dropdown whose list was open here closed in the person's hand within a second; they had to press it again. It is as old
   as the sheet: the code before the speed work does the same (checked with two desks on `65b8802` and on `master`). Now another desk's
   change waits while a list is open at this desk, and shows as soon as the list closes: at the choice (both changes are kept), or with
   Escape or a click elsewhere (within five seconds). Only an open list holds anything back. A dropdown that merely has the focus, after
   a choice or after Escape, does not, so no screen falls behind. A browser that cannot tell whether a list is open (one that does not
   know `:open`) counts it as open for at most 20 seconds after the press. Two desks still never have the same cell open at once.
2. **The rows are not drawn a second time when the list of partners arrives after the students.** Nothing in a row is read from that
   list (a dropdown cell is a light label since B7), so only the column widths are measured again. A Receiving Partner or University
   Partner dropdown pressed before the list arrived goes back to being a label once it is left (it looks the same) and offers the whole
   list at the next press. The other session had found this and left it for the owner; it is the same work as an opening where the list
   comes first.
3. **The Application Team's All Students no longer asks for the medical booking days.** Its sheet has ended at NOC Number since
   25 Nov 2026, so the Medical Booking Date column is not shown; yet every opening still asked the server for the days and then drew
   every row a second time, which also closed a list just opened. Now the days are asked for only for a sheet that shows the column, and
   then only those cells are filled in.

Measured (Chromium, processor slowed four times as on an office PC, 3,885 made-up students, openings of `master` and of this code taken in
turn, six of each, the middle value; times vary from one opening to the next, the counts are exact):

| All Students opens | `master` | Now (the widths fix and these three) |
|---|---|---|
| The Application Team | 92 rows built, 7,407 parts styled, 2.13 s of work | 49 rows, 4,357 parts, 1.66 s, one request fewer |
| Admin, the list of partners 0.8 s late | 92 rows, 11,571 parts, 2.67 s | 49 rows, 6,738 parts, 2.28 s |
| Admin, the list in time | 49 rows, 6,500 parts, 2.44 s | 49 rows, 6,500 parts, 2.20 s |

A branch with the list late builds 92 rows in `master` and 49 now, like Admin.

Guarded by `test/all-students-undisturbed.test.js` (new; a real server and two desks in Chromium: a list stays open while the other desk
saves and both changes are kept; the change shows after the choice, after Escape, and at once when a dropdown only has the focus; a
browser without `:open`; a late list builds no row again and the dropdown pressed before it offers the whole list; the Application Team
asks for nothing and builds no row again; a sheet that shows the booking day fills in only those cells, under an open list). All its
parts fail on the code as it was handed over. `test/all-students-same-open.test.js` follows the change (the list of partners no longer
draws the rows again).

All Students was compared pixel by pixel with the code as handed over, for Admin, the Manager, the Application Team, the Mock Team and a
branch, light and dark: these three changes alter no pixel. Against `master` the only differences come from the widths fix, in the frozen
S.N column at one scroll position, and nothing moves: every row, space and width is in the same place (checked to a thousandth of a pixel).
A row number is drawn a fraction of a pixel differently, because that row is now drawn at the first scroll and not at the opening, and
for the Mock Team `master` drew a doubled line between two rows of that column and none between the next two; the widths fix draws
every line evenly. The Follow-up Team's list is a page of its own and is not touched.

### Opening a page: the first answers are asked at once, nothing waits for anything it does not need (the sixth pass, 4 Dec 2026)

The owner, 4 Dec 2026: make it as fast as it can be. Measured on the earlier passes, the server answers in a few milliseconds; what was
left was the waiting in the browser. A page asked the server its first questions only once every script on it had been read and run (on
an office computer, 0.1 to 0.35 s, with the server idle), several questions waited for another's answer first, and the browser stopped to
lay out the whole page three or four times before the first picture. All of it is changed here. Nothing anyone sees changes, no stored
data changes, nothing new is automatic, every answer is the same word for word.

1. **The first questions are asked the moment the page arrives** (`shared/session.js`, `data-early` on each page's session.js line). Each
   page names the questions its own scripts ask first (who is logged in, the badge, and Today's list and tasks; All Students' data; a
   student's card; the Dashboard; Bookings; Universities). When the page's script then asks the same question, it is handed the answer
   already on its way. Only a plain read is answered this way, once, within 20 seconds; anything else goes to the server as before. Checked
   at the root and under `/niec`, as on the live host.
2. **No question waits for another it does not need.** The badge no longer waits for the account, Today's tasks no longer wait for the
   day's list, the Follow-up Team's tasks no longer wait for its list, and the Dashboard asks for the partners and the chart at the same
   time as the numbers.
3. **The browser lays the page out once before the first picture, not three or four times** (`shared/header.js`, `shared/ui.js`,
   `student-details/student-page.js`): the window's width is asked of the media query; the menu's edge and the card reveal are measured by
   the browser's own observers after its drawing; the student's card is measured before it is drawn, at its zoom; a page at the top is not
   scrolled to the top.
4. **All Students draws the rows on the screen first** and the rows just above and below it (kept ready for scrolling) one moment later
   (`student-details/app.js`): the same rows, the same widths; a cell being typed in is always drawn at once.
5. **Answers are sent in brotli** (`shared/server-utils.js`, `student-details/server.js`), smaller than gzip (All Students' data less than
   half), to every browser that takes it; gzip or plain to one that does not. A cached answer (All Students, the changes since a save) is
   compressed once per kind, off the main thread, for every desk that asks: the changes were compressed on the main thread before.
6. `motion.js` and `phone-link.js` are named in each page with their fingerprint, so the browser keeps them and never asks again.

Measured (Chromium, processor slowed four times as on an office PC, 0.2 s to the server and back, 3,885 made-up students, openings of
`master` and of this code taken in turn, the middle of five): the time from opening the address to the page drawn with its content.

| Page opened (drawn with its content) | `master` | Now |
|---|---|---|
| Admin: Today | 1.27 s | 0.92 s |
| Admin: All Students | 1.81 s | 1.28 s |
| Admin: Dashboard | 1.61 s | 1.05 s |
| Admin: a student's card | 1.01 s | 0.79 s |
| Admin: Universities | 1.03 s | 0.91 s |
| The Application Team: Today | 1.37 s | 0.97 s |
| The Application Team: All Students | 1.65 s | 1.18 s |
| The Mock Team: Today | 1.11 s | 0.73 s |
| The Mock Team: Bookings | 0.89 s | 0.74 s |
| A branch: its Dashboard | 1.03 s | 0.90 s |
| A branch: All Students | 1.56 s | 1.31 s |
| The Follow-up Team: All Students | 1.49 s | 1.23 s |

Every page above was also photographed in `master` and in this code, light and dark, for each team: the pictures are the same, pixel for
pixel.

Saving is unchanged on purpose: a save still waits until the students file is safely on the disk (the owner: saving in the background
after go-live; GO-LIVE-DATA-SAFETY.md).

Guarded by `test/speed-1-5-early.test.js` (Admin, the Application, Mock and Follow-up Teams and a branch, page by page in Chromium: each
first question goes to the server once, is asked as the page arrives and is used; no script errors) and `test/speed-1-5-brotli.test.js`
(brotli, gzip or plain as the browser takes it, the same answer each way; a cached answer compressed once for ten desks at once).

### A page arrives with its first answers inside it, and every style rule is filed (the seventh pass, 4 Dec 2026)

The owner, 4 Dec 2026: the fastest portal, with no room left. After the sixth pass a page still crossed the internet twice before it
could draw anything: once for the page, and once more for its first answers. And the browser still tried several hundred style rules on
every part of every page. Both are changed here. Nothing anyone sees changes, no stored data changes, nothing new is automatic, every
answer is the same word for word.

1. **The first answers come inside the page** (`student-details/early-answers.js`, `student-details/server.js`, `shared/session.js`).
   While it sends a page, the server answers the page's first questions itself, with the person's own login, through its own request
   handler, and writes each answer into the page (who is logged in, the badge, Today's list and tasks, a student's card, the Dashboard and
   its partners and chart, Bookings, My Dashboard, the Follow-up Team's list, Universities, Users, Activity, Events, the Partners lists,
   Your email, Interview guidelines). The page's own script is handed each when it asks, so no page reads anything differently. Only an
   answer the server gives with "200 OK" is written in; an error or a login that has run out is left for the page to meet as before, and
   an answer not ready within 3 seconds is left for the page to ask. A page with answers in it is never kept by the browser or anything
   between (no-store). All Students' own list of students is not written in: tried and measured, a page holding megabytes of students
   arrives later than the page and the list asked for separately (Admin's All Students 1.22 s became 1.68 s), so it is asked the moment
   the page arrives, as in the sixth pass.
   A large answer (a list the page builds row by row: Today, the Follow-up Team's list, the Dashboard, Universities) is handed to the
   page just after its frame is on the screen, as when it came over the network: the menu and the frame show as early as before, and the
   list follows sooner. (Handed over at once, the page stayed blank until the whole list was built: the Follow-up Team's frame at 1.21 s
   instead of 0.50 s. Found in the measuring below and fixed before release.)
2. **The Partners switch reads its own page's list without using it up** (`student-details/partners-switch.js`), so the list on Partner
   Universities, B2B partners, Agents and Apply through is never asked of the server a second time while the page opens.
3. **Every style rule can be filed** (`shared/css-buckets.js`, `shared/server-utils.js`). A rule that ends in a list, such as
   `.app-chrome body :is(p, .btn, a)`, cannot be filed by the browser under a name, so it was tried on every part of every page. The server
   now sends each such rule as one selector per name, each with exactly the weight it had, so every rule wins and loses as before. The
   style files in the repository are unchanged. The browser's style work on opening a page is 20 to 33% less for every team.
4. **Each style sheet once, in one order** (`shared/header.js`): in dark mode the first page after logging in loaded apple.css twice and
   could put the Chrome look's sheet before it; now every page loads theme, dark, apple and chrome once each, in that order.

Every team's pages now make no request at all for their first answers, except All Students (its list of students and its Source list,
asked the moment the page arrives) and a Dashboard opened on an intake named in its address. Checked at the root and under `/niec`.

Measured (Chromium, processor slowed four times as on an office PC, 0.2 s to the server and back, 3,885 made-up students, openings of
`master` (the sixth pass) and of this code taken in turn, the middle of six): the time from opening the address to the page drawn with its
content. The first picture (the menu and the page's frame) comes as early as in `master` on every page.

| Page opened (drawn with its content) | `master` | Now |
|---|---|---|
| Admin: Today | 0.91 s | 0.75 s |
| Admin: All Students | 1.36 s | 1.32 s |
| Admin: Dashboard | 0.99 s | 0.76 s |
| Admin: a student's card | 0.79 s | 0.74 s |
| Admin: Universities | 1.04 s | 0.95 s |
| Admin: B2B partners | 0.71 s | 0.57 s |
| Admin: Users | 0.87 s | 0.56 s |
| The Application Team: Today | 0.82 s | 0.74 s |
| The Application Team: All Students | 1.14 s | 1.08 s |
| The Mock Team: Today | 0.78 s | 0.75 s |
| The Mock Team: Bookings | 0.70 s | 0.68 s |
| A branch: its Dashboard | 0.81 s | 0.79 s |
| A branch: All Students | 1.25 s | 1.21 s |
| The Follow-up Team: All Students | 1.20 s | 1.20 s |

What is left on each page is the browser drawing the page's own content on the office PC's processor; the network now carries one trip
for the page and, on All Students, one for its students.

Guarded by `test/speed-1-5-inside.test.js` (an answer reads back word for word whatever it holds, a `</script>` in a note cannot end it;
only a plain "200 OK" JSON answer is written in; every page's answers are questions session.js asks), `test/speed-1-5-early.test.js`
(page by page in Chromium for Admin, the Application, Mock and Follow-up Teams and a branch: each answer written in is used and never
asked of the server, the rest asked once as the page arrives, no script errors) and `test/css-buckets.test.js` (every selector written
weighs what the one it replaces weighed, in every style file; in Chromium on real pages, light and dark, every rule kept, every part matched
by the same rules, every computed value of every part and of its ::before and ::after the same, each sheet once and in order).

## The server stopping by itself

The code catches its own errors and keeps running (`server.js`, since version 1.0), so a stop with nothing in the log is almost always
the host: on cPanel an app that passes the account's memory limit (or its limit of open connections, "Entry processes") is stopped
silently and started again at the next visit. To check, on the live server:

1. cPanel › **Resource Usage**: look for "Physical memory" or "Entry processes" faults on the days of the stops.
2. Open `/niec/healthz`: `since` changes at every restart; `heapLimitMb` above the account's memory limit means Node may grow past it.
3. If so, set `NODE_OPTIONS=--max-old-space-size=512` in the app's environment variables (README, "When the server stops by itself").
   The busiest test above ran within a 256 MB heap.

This changes no file and no data, so it is the owner's choice on the live host. The faster answers above already mean fewer requests
waiting at once, so less memory in use at busy times.

## Proposed next (not built: each needs the owner's yes)

- **Saves written to disk without stopping the server.** Each save still writes the whole students file twice and waits for the disk
  (about 13 ms here; on a busy shared disk it can be much longer, and everyone waits). Writing in the background, one save after
  another, keeps every safety rule, but it touches the save path that GO-LIVE-DATA-SAFETY.md protects, so it is offered, not done.
  Productivity: up for everyone at busy times. Risk: the save path; it would get its own crash tests first.
- **The database (SYSTEM-ROADMAP.md step 2)** removes the whole-file write for good.

## The student card and one university's page (6 Dec 2026, evening)

Measured on live, read-only (a branch login), from the cloud: every trip to the server takes about 0.9 s from there.

| Live, before | |
|---|---|
| Student card, first visit (nothing kept) | tabs at 6.3 s |
| Student card, again | tabs at 2.2 s: 0.9 s for the page, then 0.9 s more for `__base-path.js`, the one file the browser may never keep |
| One university, opened from the list | 3.0 s: the page, then `__base-path.js`, then four questions asked only after every script had run |

What was slow:

1. **`__base-path.js`** (565 bytes; the live portal runs under /niec) was its own file, sent "no-cache" with no ETag, at the top of
   every page's head, so every page on every visit waited one whole extra trip before its first picture.
2. **apple.css and chrome.css** (chrome.css 105 KB, the page waits for it) are written in by header.js, which runs only after every
   style sheet and script before it has arrived: on a first visit they were asked for 3 s late, Roboto after that.
3. **One university's page** asked its courses, course-page warnings, where it is applied through and (for a branch) its own students
   only after all its scripts had run: a second trip after the page.
4. **All Students' side panel** loaded the card's eight files of its own the first time a card was opened.

| # | Change | Code |
|---|---|---|
| C1 | The base-path safety net is written into the page (the same code; the page's policy allows it by its hash, found like any other script in the page). `/__base-path.js` still answers for pages opened before. | `student-details/base-path.js`, `test/base-path.test.js` |
| C2 | Every page with the menu names apple.css, chrome.css (the exact addresses header.js uses, read from header.js) and the Roboto and IBM Plex fonts as `preload` in its head. Only fetched early; used exactly as before. The unused Inter preload is dropped on the card and Universities pages (neither draws in Inter). | `shared/server-utils.js` earlyFetches; `student.html`, `university.html`, `universities.html` |
| C3 | One university's page arrives with its courses, course warnings, apply-through entry and (a branch only) the branch's students inside it, the same addresses, asked by the same code (early-answers.js); session.js also asks the first two early when they are not inside. | `early-answers.js`, `server.js` servePage, `shared/session.js` |
| C4 | All Students prefetches (lowest priority, after the page) the card's own files; the Universities list prefetches `university-page.js`. Nothing runs from them. | `index.html`, `universities.html` |

Local demo under /niec, Chromium, network slowed to 400 ms per trip and 6 Mbit/s, median of 3:

| | Before | After |
|---|---|---|
| Card, first visit (tabs and fonts) | 2.92 s | 2.47 s |
| Card, again | 0.88 s | 0.47 s |
| One university, first visit | 1.80 s | 1.48 s |
| One university, again | 1.31 s | 0.53 s |
| All Students side panel, first card | 1.36 s | 0.50 s |
| All Students side panel, next card | 0.87 s | 0.47 s |

Nothing looks different: every computed value and box of every element compared, old and new, on the card, one university, the
Universities list and All Students, for Admin, a branch and the Application Team: no difference. No stored data, no answer and no
behaviour changes. Guarded by `test/speed-card-unis.test.js`.

Left: opening a university from the list is still a page load (an in-page switch would change how the page works); with C1 to C4 it is
one trip, not three.

## One university's first picture, and Add application (6 Dec 2026, night: speed 2)

Live, read-only (a branch login, a fresh browser each time, three runs): one university's page named its 16 scripts at once, but they
arrived one after another between 3.7 and 6.5 s, and nothing was drawn until the last had run (the marker of the first picture came
after them): menu, frame and content all at about 6.0 s. Add application asked for the list of partners only when pressed (about
0.32 s per ask on live, from the cloud; 0.3 to 2.3 s seen by the live QA).

| # | Change | Code |
|---|---|---|
| D1 | The green sheet and the marker of the first picture come right after the menu's scripts (header.js), not after the page's own 11. The browser draws the menu and the page's outline while the rest arrive. Every script is named, fetched and run exactly as before; the green sheet is still the last style sheet (after the Chrome look header.js writes in). | `student-details/university.html` |
| D2 | The outline of one university (the cover, the four facts, the first section) in the green sheet's greys, at the finished page's width, in `#view`; the page or the intake question takes its place, an error takes it away. | `university.html`, `universities-green.css` (six ids, !important), `university-page.js` say() |
| D3 | The card asks for the list of partners as it is drawn for an account that may add an application; Add application and the application's Edit use that answer for a minute, then ask again as before. | `student-details/student-page.js` partnerChoices() |

Not used: making the page's scripts `defer`. header.js adds its own copy of motion.js and phone-link.js when the page has not named them
before it (test/speed-1-5-early.test.js), so they must stay first, and deferring the rest would have run motion.js before the page's
scripts instead of after.

Local demo under /niec, Chromium, 400 ms per trip and 6 Mbit/s, a fresh browser each time, median of 3:

| | Before (master d046cd5) | After |
|---|---|---|
| One university: menu and frame (outline) on screen | 2.61 s (nothing before) | 1.85 s |
| One university: content | 2.77 s | 2.72 s |
| Add application: click to window | 0.82 s | 0.07 s |

The finished pages are the same: every computed value and box of every element on the card, one university, the Universities list
and All Students, for Admin, a branch and the Application Team, equal to master's, except the order of four invisible tags (the moved
link and marker). Guarded by `test/speed-card-unis.test.js`.

Left: the content of one university still waits for all its scripts (11 files after the menu's). On a connection that fetches six
files at a time that is about three rounds. Joining the page's own scripts into one file would save two of them; it changes how the
files are served, so it is left for the owner to decide.

## All Students and Today, first visit: fewer files (7 Dec 2026: speed 3)

Live, read-only (Admin, a fresh browser each time): All Students names 31 files (8 style sheets, 3 fonts, 17 scripts, 3 answers).
They are fetched over HTTP/1.1 (as seen from the cloud), six at a time, each taking a whole trip of about 0.85 s, so they came in five or
six rounds: `app.js` at 6.5 s, the rows and the first picture at 6.4 to 7.0 s (median 6.4 s), warm 0.9 s. `/api/data` is asked for by
`session.js` and waited for a free line from 4.1 to 5.3 s. Inter (47 KB) was fetched first on 16 pages and drawn on none.

| # | Change | Code |
|---|---|---|
| E1 | Scripts a page names one after another (each a plain `<script src="x.js"></script>`) are sent as one file, `b-<fingerprint>.js`, kept for a year. The same files in the same order, each in its own `try`: an error in one is reported (as an uncaught error, a moment later) and the next still runs. A group ends after a script that uses `document.write` or `document.currentScript` (header.js writes the Chrome look in right after itself, so it lands where it did); a script with more on its line (`data-early`, `defer`), one with a name declared at its top level (activity.js), and pages without the menu (login, booking) are left as they are. Done as the page is served; the HTML on disk is unchanged. All Students: 17 scripts in 6 files; Today and the card the same way. | `shared/server-utils.js` (joinScripts) |
| E2 | `<link rel="prefetch" data-scripts-of="student.html" />`: the server names that page's scripts as it loads them (joined), so All Students' and Universities' prefetches stay useful. | `server-utils.js` (prefetchScriptsOf), `index.html`, `universities.html` |
| E3 | The Inter preload is gone from the 16 pages that never draw in it (checked with `document.fonts` on every page for Admin, the Manager, the Application, Mock and Follow-up Teams and a branch). Roboto stays: every page draws in it (the "Skip to content" link, laid out off screen, and the toasts), so its file is fetched anyway. The login page draws in Inter and keeps it. | 16 `student-details/*.html`; `test/all-students-same-open.test.js` now holds back the page's own font (IBM Plex) instead of Inter |

Local demo under /niec (HTTP/1.1, six lines, 600 ms per trip, 6 Mbit/s, Admin, a fresh browser, median of 3):

| | Before (master 8c8847f) | After |
|---|---|---|
| All Students: rows on screen | 4.19 s | 3.12 s |
| All Students: DOMContentLoaded | 4.32 s | 2.91 s |
| Today: tasks on screen | 3.38 s | 2.38 s |

Nothing looks or works differently: every computed value and box of every visible element on Today, the Dashboard, All Students,
the card, Universities and one university, for Admin, a branch and the Application Team, equals master's (only the script and link
tags at the end differ); no script error. `settleSheet` and `test/all-students-same-open.test.js` pass. Guarded by `test/speed-3.test.js`.

To know: between two scripts inside one joined file the browser no longer finishes pending promise steps (microtasks) as it does
between separate files; nothing in these scripts relies on that (all are self-contained modules, and the whole suite passes). The
first visit to each kind of page fetches its own joined file, which repeats some shared code (portal-ui.js and others) that separate
files would have shared; after that everything is kept. If the office's browsers reach the portal over HTTP/2, the gain is smaller.

## Style sheets in one file, no Roboto fetched early, three answers with less repeated work (7 Dec 2026, night 3)

Measured first (Chromium, the demo's 260 students and a copy of 3,900, every menu page of owner, asha, bikram, sunita and chitwan, cold
and warm, two profiles: an office line of 10 Mbit/s and 150 ms with the processor slowed four times, and a live-like line of 6 Mbit/s
and 600 ms). What was left after the earlier passes: on a first visit each page still named 4 to 7 style sheets of its own; over
HTTP/1.1 (six files at a time, a whole trip each) those, the menu's sheets, the fonts and the scripts came in three rounds before the
first answer could be asked. Roboto (44 KB) was fetched early on every page, yet no page draws a word in it any more (checked on every
page and window of every team with the browser's own font record). The server answers were already quick; the Follow-up list, the
Dashboard and the menu's badge did some work again for every student.

| # | Change | Code |
|---|---|---|
| N1 | A page's own style sheets linked one after another are sent as one file, `c-<fingerprint>.css`, kept for a year: each sheet exactly as it was sent before, in the same order (comments, the "render after" marker and preloads between them are kept, after it). A sheet that leaves a block, string or comment open is never joined. Only the portal's pages (the Incentive page, behind its own password, is left as it was). `data-css` names the files in it; the card drawer looks there for portal.css. All Students prefetches the card's joined sheet instead of the card's three own files. | `shared/server-utils.js` joinStyles, closedCss, prefetchScriptsOf; `student-details/server.js`; `card-drawer.js`; `index.html` |
| N2 | Roboto is no longer fetched early (IBM Plex Sans still is). A word set in Roboto anywhere would fetch it as before. | `shared/server-utils.js` earlyFetches |
| N3 | An event's label is kept with the event until its name or date changes (the Follow-up list, the Dashboard, Insights and Events ask it for every student). The Follow-up list passes over a student who is not on it before making the card ready for the account, and asks "may change" once per student. The badge asks "sees every task" once, not once per student. Every answer is the same, byte for byte (91 addresses compared for seven accounts on 3,900 students). | `source-options.js` eventFor; `portal-api.js` followList, /api/tasks/unread |

Requests on a first visit: the card 20 → 14, All Students 26 → 19, Today 16 → 13, the Dashboard 18 → 13. Time to the first useful
content (the card's name, the list's rows, Today's tasks), the middle of the runs, before → after:

| Page (cold, first visit) | Live-like line | Office line, CPU ÷4 |
|---|---|---|
| Admin: a student's card | 2.76 → 2.18 s | 1.33 → 1.15 s |
| Admin: All Students | 2.95 → 2.32 s | 1.83 → 1.76 s |
| Admin: Today | 2.34 → 2.19 s | 1.15 → 1.02 s |
| Admin: Dashboard | 2.80 → 2.26 s | 1.81 → 1.45 s |
| Admin: Universities | 2.88 → 2.23 s | 1.14 → 1.12 s |
| Admin: Activity | 2.72 → 2.24 s | 1.33 → 1.26 s |

A second visit was the same before and after (every file is already kept). Server, 3,900 students, the middle of 15: the Follow-up
Team's All Students 130 → 99 ms, Admin's Dashboard 97 → 80 ms, the badge 5 to 7 → 3 ms.

Nothing looks different: every computed value and box of every element compared, before and after, on 39 pages (Admin, the Manager,
the Application, Mock and Follow-up Teams and a branch) and in the All Students side panel: the same, except two invisible prefetch
tags. The screenshots at 1366 x 768 are the same pixel for pixel once each page is drawn afresh; without that, a few corner pixels of
the menu differ by a shade between two openings, as the browser's partial redraw blends them, and they vary with the timing of the
fonts. Guarded by `test/speed-night3.test.js` and `test/css-buckets.test.js` (a joined sheet drawn the same as its files as written).

Tried and not kept: asking for the card's prefetched files only after All Students had drawn. Chrome already holds a prefetch back
until the page's own files are in (seen in its own request log), so it gained nothing.

Needs the owner (not built):
- **chrome.css is 1.7 MB (112 KB sent) and every page reads all of it**: about 75 ms to read and 60 ms to file its rules on an office
  PC on every first page of a visit (a page opened from a link reuses it). About a fifth of it is dark-mode rules and most of the rest
  is for other pages. Splitting it per page, or leaving the dark rules out of the light look, would cut that, but changes how the look
  is built (scripts/build-chrome.js) and every page would need checking again. Recommended: leave it until the look is settled.
- **theme.css and apple.css under chrome.css**: chrome.css repeats most of their rules under html.app-chrome; whether the two can go
  is a look question page by page, not a speed change.
- **A first visit in a new browser draws Today in Google Sans for a moment** (and fetches it, 37 KB) until the account's kind is known;
  the account comes inside the page, so it could be set before the first picture. A look change for one moment; left as it is.

## All Students: the students asked for as the page arrives (10 Dec 2026: speed round 3)

Live, read only (Admin, 1366 x 768, 383 students, Jan Intake 2027 342): All Students drew in 4.0 to 5.3 s in three openings tonight
(drawcheck had printed 8.0 s on waves 66 and 67, 4.9 s on wave 65; waves 66 and 67 changed nothing on this page's path, and the CPU
work is 0.3 s, so the 8 s was the line and the host). The waterfall: the page at 0.9 s; then its own style sheet and scripts (first
visit 1.4 to 1.8 s); only then could session.js run and ask for the students (`/api/data`, 1.2 s more); the drawing 0.3 to 0.4 s.
The display placeholders (answer 80), settleSheet, presence and the security post were each a few ms or ran beside the list.

| # | Change | Code |
|---|---|---|
| S1 | All Students names `/api/data` and `/api/event-tags` at the top of the page (`<link rel="preload" as="fetch" crossorigin>`), so the browser asks them as the page arrives, beside the style sheets and scripts. session.js asks the same addresses and is handed that one answer (one request each; Chrome's own log shows no unused preload). Not with `?backup=`, not for an answer already inside the page; the Follow-up Team's page is not touched. | `student-details/early-answers.js` (withEarlyFetches) |

Demo at 342 students of one intake, live-like line (850 ms a trip, 6 Mbit/s), first visit after Today, median of 5 alternating runs:
3.05 s before, 2.54 s after; processor slowed four times, median of 3: 3.71 s before, 3.63 s after. Nothing on the page changes.
Guarded by `test/speed-round3.test.js`; `test/speed-1-5-early.test.js` accepts a question asked from the top of the page.

## The other main pages: what they still asked late (10 Dec 2026: speed round 4)

Round 3's idea (the page names at its top what its scripts will ask) tried on Today, the student card, the Dashboard, Partners (each
tab), Universities, Interview guidelines and Events. First measured where each page's questions start. Live, read only (one Admin
login, GET only plus login, logout, the security post and presence; 9 page loads), office line, first visit after Today:

| Page | Asked only after the scripts (start, answer) | Drawing waits for it? |
|---|---|---|
| Today, Dashboard, Partners (Partner Universities, B2B, Agents, Apply through), Events | nothing (their first answers come inside the page, version 1.5) | no change needed |
| Student card | `/api/partner-choices` (3.68 s, 4.59 s) | no: asked only so Add application or the application's Edit opens at once, and only when the card offers either; not named (the server would have to copy the card's rights and tabs to know) |
| Universities, no intake in the address | `/api/facts/intakes` (3.87 s, 4.91 s), `/api/readings` (3.89 s, 5.13 s) | the counts on the intake tiles; asked only when this tab has no intake chosen, which the server cannot know: not named (it would often go unused) |
| Universities, intake in the address | `/api/readings` (4.84 s, 5.78 s) | Admin's line when a data reading fails |
| Universities, a branch (demo) | `/api/branch-universities` | "Your students" on the list |
| Interview guidelines | `/api/guidelines/<id>?view=1` (4.27 s, 5.23 s) | yes: the Word guideline the page opens on |

| # | Change | Code |
|---|---|---|
| S4a | Universities names `/api/readings` at its top (every account, every opening; not with `?backup=`, where readings-line.js asks nothing). | `early-answers.js` (FETCH_EARLY) |
| S4b | A branch's Universities names `/api/branch-universities` too. Every other account is refused it (403), so it is named for a branch only. | `server.js` (servePage, `early`) |
| S4c | Interview guidelines names the Word guideline it opens first: the University named in the address (from a task on Today), else the first University with a file; its first file in the order of the kinds; only a Word file (.docx, .doc), which the page asks by script. A PDF (a frame) or a picture is not named. Worked out from the list already inside the page, exactly as the page chooses. | `early-answers.js` (firstGuidelineRead) |

Each is asked once, by the page itself (Chrome's log shows the parser, never a second request, never an unused preload), with the same
login, the same address and the same way of asking. Demo, live-like line (850 ms a trip, 6 Mbit/s), first visit after Today, median of
5 alternating runs of the old and the new code:

| Page (account) | Measured | Before | After |
|---|---|---|---|
| Interview guidelines (Admin) | the Word guideline on screen | 3.20 s | 2.19 s |
| Universities, January 2027 (a branch) | "Your students" on the list | 3.20 s | 2.69 s |
| Universities, January 2027 (a branch) | the list first drawn | 2.22 s | 2.26 s (the answer now shares the line with the scripts) |
| Universities, January 2027 (Admin) | the readings answer in | 2.93 s | 1.73 s |
| Universities, January 2027 (Admin) | the list first drawn | 2.20 s | 2.19 s |
| Universities, no intake (Admin) | the intake question drawn | 2.19 s | 2.20 s |

Nothing on any page changes. Guarded by `test/speed-round4.test.js` (who is sent which, only answers the account is given, and in the
browser each asked once with no warning).

## The style sheets: lighter, not a pixel changed (11 Dec 2026: CSS weight)

The live measure "chrome.css 1,888,942 bytes gzipped" is the size the browser reads after unpacking. On the line it travels as
115,868 bytes (brotli; 162,668 gzip), measured on live read-only the same night; apple.css 24,857, All Students' two joined sheets
54,785 and 65,820 (the second is the card's, fetched ahead). What costs is reading 2.5 MB of rules before the first picture.

Where chrome.css's bytes were: the light files written again for the Chrome look (theme.css 294 KB, apple.css 220 KB), the live
hand file (133 KB) and the review rounds; the selectors (974 KB) more than the declarations (671 KB). About a tenth of it was for parts
no page has any more (the old card's tabs and journey line, the old finder and its boxes), a tenth declarations a later round
overrules with the same selector, and much of the rest white space and weight-only names written three times.

| # | Change | Code |
|---|---|---|
| W1 | chrome.css leaves out a selector that needs a class or id that no page, script, template or data file of the portal has, and that no script builds ("lg-" + x, x + "-chip", `lg-${x}`); a rule whose selectors are all such goes whole. A selector is taken out of a list only when the list is of forms every browser reads. | `scripts/build-chrome.js` dropUnused (generator, last step) |
| W2 | Every style sheet, as the server sends it: a declaration always overruled by a later one (same selector, same property, same or weaker strength, in a place that holds whenever it does; the later value word for word the same or a plain value every browser reads) left out; empty rules out; neighbours with the same selector or the same declarations joined; white space squeezed; `[data-theme="dark"]` without quotes; `:not(#cr0):not(#cr1):not(#cr2)` written `:not(#cr0#cr1#cr2)` (the same weight, matches every element). The files on disk are unchanged. | `shared/css-slim.js` (new), `shared/server-utils.js` staticEntry |

Not done, and why: rules taken out because a tour did not see them used (a hover, an error state, a window not opened would lose its
look); the dark rules and the phone rules (they stay, answer 44); a page's own share of chrome.css (the server has no per-page sheets,
only the joined ones; css-buckets.js files selectors, it does not split by page).

Bytes each page's style sheets cost, before (origin/master) and after, demo (raw = what the browser reads):

| Page | Sheet | Before raw / gzip / brotli | After raw / gzip / brotli |
|---|---|---|---|
| All Students | chrome.css | 1,888,902 / 162,551 / 115,792 | 1,459,208 / 137,821 / 100,934 |
| every page | apple.css | 213,425 / 30,524 / 24,857 | 190,211 / 28,803 / 24,020 |
| All Students | its joined sheet (header, ui, style, portal, theme, all-students) | 435,254 / 70,372 / 54,796 | 374,009 / 65,953 / 52,866 |
| Today | its joined sheet (header, ui, portal, theme) | 350,876 / 59,091 / 46,766 | 303,897 / 55,458 / 45,230 |
| The card | its joined sheet (header, ui, portal, theme, student-card, student-look, simple-card) | 563,081 / 84,449 / 65,860 | 486,265 / 79,140 / 63,424 |
| All Students | all its sheets | 2,537,581 / 263,447 / 195,445 | 2,023,428 / 232,577 / 177,820 (raw 20% less) |
| Today | all its sheets | 2,453,203 / 252,166 / 187,415 | 1,953,316 / 222,082 / 170,184 |
| The card | all its sheets | 2,665,408 / 277,524 / 206,509 | 2,135,684 / 245,764 / 188,378 |

First visit (empty cache) on a live-like line (850 ms a trip, 6 Mbit/s down), Admin, median of 5 alternating runs, until the page's
content is drawn: All Students 3.32 s before, 3.30 s after; Today 2.84 s, 2.84 s; the card 2.94 s, 2.93 s. With the processor slowed
four times: All Students 4.12 / 4.21 s, Today 3.19 / 3.13 s, the card 3.20 / 3.18 s (within the spread of the runs). So the style
sheets are not what makes a first visit slow on this line: 17 KB less on the wire is 25 ms at 6 Mbit/s, and the browser reads 0.5 MB
of rules in a few milliseconds. The time is the round trips (three or four of 850 ms before the first picture). The next gain is there.

Proof that nothing looks different: one server (this branch), two browsers side by side; one takes the style sheets as this branch sends
them, the other every sheet as origin/master sends it (joined sheets rebuilt from their parts, 301 sheets, 243 MB). Every step in both,
then both photographed whole: every menu page of owner (Admin), chief (Manager), asha (Application), bikram (Mock), chitwan (a branch)
and sunita (Follow-up); Ctrl K, Add student and Show numbers on All Students; Partners with a partner opened in the side panel and its
commission part; one university's page; the card and each of its tabs and its Edit window; Today, All Students and the card also at
910 and 2040 wide. 136 pairs: 135 identical to the pixel; one (the Follow-up Team's list behind Ctrl K) differs in which rows below the
screen were already drawn, and the same pair differs in the same way between two runs of the same sheets, while a second run against
origin/master was identical. In npm test: test/css-buckets.test.js compares every computed style of every element (and ::before,
::after) of nine pages as sent and as written; test/css-slim.test.js checks each step, that Chromium reads every selector css-slim
trusts and takes every value it lets overrule another, and that no page has an element with a weight-only id. build-dark.js still
builds (dark.css unchanged).
