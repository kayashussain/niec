# Student Recruit 360: speed and steadiness (3 Dec 2026)

The owner: the system is slow, and the server stops many times; make it very fast. Built beside the Mock Team and Application Team
Chrome-look work (other branches). The server part touches server files only; the browser part (below) changes how style rules find
their page, not what any page looks like. Merging with either branch stops only on generated lines: the style fingerprint line in
`shared/header.js` and the newest entries at the top of CSS-CHANGES.md. Keep both entries, then run `node scripts/build-dark.js`
(and, on the Mock Team branch, `node scripts/build-chrome.js`, so chrome.css is built from the new rules and the speed-up reaches the
Chrome look too).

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
and a real server follows six saves by patches and must end with exactly the sheet sent whole. The whole suite (after every pass, merged with master): 608 tests, 607 pass, 1 skipped
(the accessibility check, which needs `axe-core`), none fail.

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

Not changed: the Application Team's sheet still spends most of its time styling a dropdown in each cell (about 300 dropdowns, 700
choices). Drawing a plain cell until it is clicked would halve that, but it is the sheet the Application Team view work is changing now,
so it is left for after that work is merged.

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
