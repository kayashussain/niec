# Version 1.7: All Students in the approved design (6 Dec 2026)

The owner approved the All Students design on the design canvas "Simple card, every stage" (row "Your choice: one intake picker
with + beside it") and answered four questions (CLAUDE.md, answers 46 to 49). See DESIGN.md, "All Students' own look".

## What changes

| Part | Before | Now |
|---|---|---|
| The look of All Students | the team's Chrome look | the approved green look (IBM Plex Sans, ink and green on white), light and dark, every team |
| Intakes | tabs at the foot of the page | one picker at the top (Find an intake, newest first, ⋮ for Admin and the Manager) with + beside it; no Hide button |
| The tools | one long toolbar row | Export Excel and Add student by the title; Search, Source, Show numbers in the row under it; Colour rows, Delete rows, Undo, Redo on the list's own bar |
| What narrows the list | a blue bar above the sheet | a green pill on the list's bar, with Clear all filters; otherwise "N students" |
| Show numbers (Admin, the Manager, a branch) | Working, Head office, Outcome and All students | Total students; Head office, Branches, Agents (from the Student Source) each at Application, Mock, Payment, CAS, Visa Lodge, Visa Issued; each opens to its sources (head office: each source with its details; each branch; each agent); a number filters the list |
| Hold and Withdrawn | amber | purple, as in the design (the owner, 6 Dec 2026) |
| The Application and Mock Teams' numbers | their own four | unchanged, in line with the page |
| The menu | open or folded as left (open on wide screens) | folded each time any page opens; the arrow at the bottom unfolds it |

## Effect on data and workflow

- **Stored data: none.** No new field and no change to any file's shape; the numbers are counted in the browser from the students
  already loaded and the Student Source already saved. Who may do what is unchanged (Export Excel, + and ⋮ stay Admin's and the
  Manager's; Delete rows stays with those who may delete; a view-only account still changes nothing).
- **Workflow:** choosing an intake is one click on the picker (and typing finds one among many); the numbers answer "how many from the
  head office, the branches, the agents, and from which source" without filtering by hand. A branch sees its own box only.
- **Productivity: up.** Fewer clicks to switch intakes and to see where students came from; more rows of the list on the screen with
  the menu folded.

## Checked

Real screenshots of the demo (`node scripts/local-demo.js`) for Admin, the Manager, the Application Team, the Mock Team, the Follow-up
Team (its own page, unchanged but for the folded menu) and a branch, in light and dark, at desktop and phone width: the picker, its ⋮
menu, the numbers (stages and sources), a number filtering the list, the menu unfolded. Faults found and fixed: buttons hidden by role
were shown by the new rules (now repeated with the same weight), the intake ⋮ menu opened behind the list, the Mock Team's labels were
cut, names were cut in the source rows. `npm test` passes; `test/all-students-design.test.js` is new.

## Going live

Follow GO-LIVE-DATA-SAFETY.md as for every upload. New files to upload: `student-details/all-students.css`,
`shared/fonts/ibm-plex-sans-latin.woff2`, `shared/fonts/ibm-plex-sans-latin-ext.woff2`, `shared/fonts/IBMPlexSans-LICENSE.txt`.
Restart the app afterwards (the server reads its file list at start). No data step.

## The tests on GitHub made green again

Eight browser tests had failed on GitHub since version 1.6 (they passed locally). There were two causes, and both are fixed in the
portal itself, not by changing the tests:

- **A sheet's dropdown opened and closed at once in Chromium 153**, the build the GitHub runner downloads. The press began on the
  cell's label, which the dropdown replaces, and that browser took the end of the same press as a click away. The list now opens
  when the mouse button comes up; a touch opens it at once as before (`student-details/app.js`). Anyone using that Chrome version had
  the same fault. **This changes how every team's sheet dropdowns open** (All Students and every sheet with a dropdown cell, for
  every team): the list now appears when the mouse button is released rather than when it is pressed, which on a normal click
  looks the same. Typing into a cell and opening a dropdown from the keyboard are unchanged; the tests for both still pass
  (`test/ui.test.js`: "an edit is confirmed, saved and still there after a reload" and "a dropdown cell is a label until used; the keyboard opens it").
- **"Skip to content" pointed at "#"**, so the accessibility check did not know it was a skip link. It now points at the page's main
  area (`shared/header.js`).

- **A restart in the first seconds after a start took up to four seconds** (the forced exit is at five). At a start, every page file's
  brotli copy was queued at once on Node's worker threads, and a process ends only after every queued job has run. The copies are
  now made one at a time, and a restart stops the queue first (`shared/server-utils.js` brotliLater and stopBackgroundWork,
  `student-details/server.js` shutDown, `student-details/base-path.js`). The stop now takes 0.1 to 0.4 s. The brotli copies are
  ready a little later after a start (gzip is sent until then, as before); nothing else changes. Test: `test/restart-brotli.test.js`.
- Three test races, traced to their causes: a payment needle's digits inside a university's random id; a fit read between a resize
  and its refit; a read sent on a kept-alive connection the server had just closed (Playwright now sends it again, as a browser does).

Checked with the same headless shell (153) and axe-core 4.14.1 as GitHub: `npm test` 786 tests, 786 pass, none skipped. The
newer local Chromium (158) passes too.
