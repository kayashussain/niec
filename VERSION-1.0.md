# Student Recruit 360, version 1.0: the speed upgrade

29 Nov 2026. The owner: the system is slow, Add student comes up slowly; review the code deeply and upgrade it.

Nothing looks different and no data changes shape. Measured on 3,000 made-up students, in a browser slowed to an office PC
(4 times slower processor, 150 ms network delay, 5 Mbit/s), old code beside new code on the same data:

| What | Before | After |
|---|---|---|
| Add student window opens | 1.1 to 1.7 s | 0.6 to 0.9 s |
| From Save student to "Student saved" | 47 to 59 s | 3.7 to 4.1 s |
| Freeze on a sheet when another desk adds a student | up to 21 to 27 s at a time | under 0.75 s |
| Any window, message or menu opening or closing on All Students (fast PC) | 175 ms | 47 ms |
| Desks that save the sheet order after one new student (3 desks open) | every desk | one |
| Whole-workbook downloads when All Students opens | up to 3 | 1 |

## What was slow, and what changed

1. **Column widths measured the whole page fifty times.** Each redraw of the sheet headings asked the browser for the page font once
   per column while the headings were being rebuilt, so the browser recalculated every style on the page each time. On a long sheet
   and an office PC that was many seconds, and it happened on every Add student, every save merged with someone else's and every
   change from another desk. The font is now read once (app.js, `bodyFont`).
2. **Style rules that asked the whole page a question.** 300 rules began with `body:has(#sheet)`, `body:has(.p-embed-bar)` or
   `body:has(.niec-header[data-page="apply-through"])`, and the Today greeting used `.td-hello:has(.td-bell-wrap)`. Each made the
   browser re-check the page whenever anything was added or removed: every window, message and menu. Each page now carries a mark in
   its own HTML (`sr360-sheet`, `sr360-card`, `sr360-apply-through`) and the rules read `body:is(.mark, original)`, which matches the
   same pages with exactly the same priority. Checked element by element, old and new, on seven pages for Admin, a team and a branch,
   in light and dark: no difference.
3. **After Add student, the whole workbook was downloaded again** (and often three times). Now only what changed is fetched, with
   the whole workbook only if the new row has not arrived after a few tries.
4. **The Add student window waited for the server before opening.** Its choices are fetched ahead (when the pointer reaches the
   button, and once the sheet has settled) and refreshed in the background each time.
5. **Every open sheet saved the new order after each new student.** All Students groups students by partner and stage; a new student
   arrives at the bottom, so every desk regrouped and saved at once. A desk now waits a moment at random and saves only if no other
   desk has saved it meanwhile.
6. **Live updates could run several at once**, and before the sheet had loaded each downloaded the whole workbook. Now one at a time,
   and only after the sheet has loaded.
7. **The tab highlight watcher** re-measured the page on every class change anywhere (each cell picked). It now reacts only to
   changes in or around the tab controls.
8. **Server:** `/healthz` now says when this copy of the server started (`since`) and how long it took to be ready (`startMs`). The
   check for a second copy runs before the rest of the system loads.

## Still to do (not in 1.0)

- ~~The live server seems to stop when idle.~~ Done 29 Nov 2026. Confirmed: the host stopped the app after a few quiet hours
  (it ran from 4:55 PM, had no visit from 6:25 PM, and a new copy was started at 10:13 PM), while short quiet spells cost nothing
  (0.05 to 0.5 s after a minute of quiet). With the owner's yes, a scheduled job in cPanel (Cron Jobs) opens `/niec/healthz` every
  5 minutes, so the app is never idle long enough to be stopped, and writes the time and answer of its last visit to
  `logs/keepalive-last.txt` in the account's home folder. To undo it, delete that job in cPanel.
- University pictures are up to 2.8 MB each (the partner's originals; their host cannot shrink them). Shrinking them once when they
  are cached would make the first visit to Universities much lighter.
- About 45 ms of the remaining cost of opening a window comes from a few more `:has()` rules (`body:has(.ov-card)` on the Dashboard,
  `body:has(.td-tasks)`, `body:has(.up-fact-label)`), whose marks are drawn by code rather than written in the page.

Guarded by `test/speed-1-0.test.js`.
