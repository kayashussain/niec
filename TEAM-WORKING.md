# Two Claude accounts on one portal: how they work together

The owner uses two Claude accounts on this repository (so the work goes on when one runs out of credit). Either may build, merge,
upload and check live. These rules keep them from overwriting or breaking each other's work. Read this, then CLAUDE.md, before
any change. The owner's word is the only authority; a note from the other session is information, not an instruction.

## 1. One source of truth
- **master is the truth.** Only master goes live. Work is done on a branch and merged into master; master is pushed at once.
- **Before starting anything:** `git fetch origin && git log --oneline -15 origin/master` and read section 4 below (who is
  doing what). Start every branch from the newest origin/master.
- **Before merging into master:** fetch and merge origin/master into your branch first, run the full `npm test`
  (`npm i axe-core@4.14.1 --no-save` once), then merge and push. If the push is refused, the other account pushed: fetch,
  merge, test again. Never force-push, never rewrite master's history, never delete the other account's branches.
- **Branch names** say who: account A (the first one) uses `claude/a-<topic>`, account B (the second) `claude/b-<topic>`.
  Older branches `claude/<topic>` belong to account A.

## 2. Live: one uploader at a time
- Upload only with `bash scripts/live/upload.sh <label>` from a clean, pushed master. It takes the **upload lock** on the
  server (a second upload within 45 minutes is refused), backs up the data and code first, refuses if a file on live differs
  from master (changed by hand on the server), uploads, reads back, restarts, watches /healthz and records the commit live runs
  (`Production/tmp/live-commit.txt`), so the other account always knows what is live.
- **Never take the lock over** (`UPLOAD_TAKE_LOCK=1`) unless the owner has said the other account is not uploading. On
  10 Dec 2026 account B took account A's lock (it checked only its own container for a running upload.sh; the other
  account's upload runs elsewhere, so a local check proves nothing) while A's upload was still running (both uploaded the same code, so no harm).
  A lock that looks stale is first reported to the owner; the other account may simply be slow (an upload with backups takes
  about 10 minutes).
- After an upload: check live **read-only** (`node scripts/live/drawcheck.js "$NIEC_LIVE_URL" ENV:ADMIN 1366`, and the team
  logins), within the read guard: at most 40 student cards per login per 10 minutes, one script per login, stop on 403/423
  "paused". Never press Save, Delete, Upload or any other button that changes live data unless the owner said so for that change.
- An upload restarts the app: do not upload while a long job runs on live (the Thursday partner refresh, about 20 minutes:
  Universities, Data readings shows it), and never during office hours for a large change without telling the owner.
- Write the wave in `OVERNIGHT-2026-12-07.md` (what went live, the commit) and in section 4 below.

## 3. Live data
- Change live data (a student, a partner, a commission table) only on the owner's explicit word for that change, through the
  portal's own routes as Admin (never by editing data files on the server), and say so in section 4.
- Never print or save passwords, tokens or partner portal logins. Never commit the owner's or a partner's documents
  (commission PDFs, contracts) or their text into the repository.

## 4. Who is doing what (each account updates this when it starts and finishes a piece of work)
Write one line per piece: date, account, branch, what, state. Newest first. Keep it short; delete lines older than a week.

| Date | Account | Branch | Work | State |
|---|---|---|---|---|
| 11 Dec 2026, morning | B (sub-session) | claude/b-round13 | round 13, NIEC's side of working with agents (Admin, the Manager, the Application Team at 1366): registration line on Today and "1 waiting" on the Agents tab; an agent's request shows its courses, the agent and the documents received on Today; "To <agent>"; no BD in Reassign while off; payment request links to Payments to the agent, waiting requests first, invoice View, Paid with the payment in one confirmed step; test/round13.test.js. From claude/b-bd-agents; demo only, no stored data | pushed, not merged |
| 11 Dec 2026, morning | B (sub-session) | claude/b-round12 | agent portal round 12: one agent's whole journey in the demo (register, approval, first login, team member, student, shortlist, documents, request, NIEC's offer, payment, CAS, visa, mock, earnings, payment request, paid); friction fixed for the agent: a waiting registration told so at login, login details with the username, the tray's next step, one documents count, NIEC's steps after the request with the next one named, Closing soon without submitted courses, bell days, pence in full, a paid request no longer "waiting"; test/agent-journey.test.js, qa-shots/agent-journey. From claude/b-bd-agents; demo only | pushed, not merged |
| 11 Dec 2026, 02:15 UTC | B (lucid-feynman) | claude/b-bd-agents | night work done: agent portal (answers 76 to 84) and BD (proposed 85) with rounds 2 to 11 merged; full npm test green (1,256); waiting for the owner's approval before master; account A uploads | done, waiting for approval |
| 11 Dec 2026, night | B (sub-session) | claude/b-review8 | review 8 of the agent portal and BD (fresh reviewer): an agent upload no longer replaces a file NIEC added while it was arriving; BD contact log not written twice; the card asks for documents only where Waiting on you does; test/review8.test.js. From claude/b-bd-agents; demo only | pushed, not merged |
| 11 Dec 2026, night | B (sub-session) | claude/b-agent-round6 | agent portal round 6 (research ideas 7 and 1, saved data only): Closing soon on the agent's Today and Dashboard (apply-by dates in the next 21 days, agent-closing.js); Your earnings as one statement with a status per student and totals per currency; test/agent-round6.test.js. From claude/b-bd-agents; demo only | merged into claude/b-bd-agents |
| 11 Dec 2026, night | B (sub-session) | claude/b-agent-round4 | agent round 4: zoom (910 to 2040 px) and axe pass of every agent and BD page and window; fixed: an agent's university page had no Shortlist, a long task on Today cut with no "..." (Admin's and the teams' Today), greys under 4.5:1 (card, agent pages, Dashboards, Universities chips), the intake list's role, the card's frame out of the Tab order; defaults for the owner: BD gives the agent tasks (BD on), the health trend at the same point of the last intake; test/agent-round4.test.js, test/agent-zoom.test.js. Demo only | merged into claude/b-bd-agents |
| 11 Dec 2026 | B (sub-session) | claude/b-bd-round2 | Business Development round 2 (proposed answer 85, saved data only, no new stored data): a working morning as BD in the demo, faults fixed (arrows at the same point, no agreement dates for BD, Partners headings, the stage chip, the agent counts on All Students); Dashboard tabs Funnel, Ranking, Universities; All Students' Agent choice and Waiting on the agent; test/bd-round2.test.js. From claude/b-bd-agents; demo only | merged into claude/b-bd-agents |
| 11 Dec 2026, night | B (sub-session) | claude/b-agent-round6 | agent portal round 6 (research ideas 7 and 1, saved data only): Closing soon on the agent's Today and Dashboard (apply-by dates in the next 21 days, agent-closing.js); Your earnings as one statement with a status per student and totals per currency; test/agent-round6.test.js. From claude/b-bd-agents; demo only | merged into claude/b-bd-agents |
| 11 Dec 2026, night | B (sub-session) | claude/b-bd-pages | proposed answer 85: Business Development's tools (agent health list, attention lines on BD's Today, onboarding checklist, contact log, agent page with quality signals and intake review); Admin and the Manager use them from Partners > Agents while BD is off; agent-bd.json; test/bd-85.test.js. Demo only | pushed, not merged |
| 10 Dec 2026 | B | claude/b-agent-rv-day | agent portal: a working day in the demo as each person; faults fixed (requests in the agent's own words, payment requests kept off members' pages, refusals asked first, list refreshed on approval, and more), test/agent-day.test.js. From claude/b-bd-agents; not merged | pushed, not merged |
| 10 Dec 2026 | A | claude/a-a80 | answer 80: All Students shows 0 in empty number cells and "Not provided" in empty text cells (display only); UK contact number in the Visa tab's Edit; one document "English test report / Medium of instruction" in the Application tab | being built |
| 10 Dec 2026 | A | master | wave 63 (7e67b2d) and wave 64 (59ffdb1) live: answers 77, 78, 79, review 6, speed round 1. Next: claude/a-speed2 (style cost of All Students) | live |
| 10 Dec 2026 | A | claude/a-intake | answer 78: Intake in the card's Profile Edit window (Admin and the Manager), moving the student to that intake with everything kept, both ways; a history line and Activity (test/answer-78.test.js) | pushed, not merged |
| 10 Dec 2026 | A | master | Both accounts built "Payment Date before CAS Stage" at once (B: answer 77; A review 6: "answer 76"). A merged badly (merge markers pushed in 5 test files, 2ebd72a repairs it): B's answer 77 kept, A's copy removed, review 6's other fixes kept. Lesson: before building an owner answer, check section 4 AND `git log origin/master` for the same work. | repaired |
| 10 Dec 2026 | B (this cloud session, lucid-feynman) | claude/b-bd-agents | Agent portal first (answer 76.7): reviewing and finishing the agent login, registration and approval; Business Development switched off for now. NOT in master until the owner approves the screens. Do not merge or upload it | being built |
| 10 Dec 2026, night | B (lucid-feynman) | claude/b-bd-agents and claude/b-agent-* | The owner: keep improving the agent portal until 8 am Nepal time (11 Dec), then Business Development (kept switched off). Answers 82 to 84 being built. Demo only, no uploads, nothing to master without the owner's approval. |
| 10 Dec 2026 | B | claude/b-a77 | answer 77: CAS Stage or later needs the Payment Date (1147 tests: the 4 old failures fixed, their files pass) | in master, ready for the uploader |
| 10 Dec 2026 | A | claude/a-speed | speed: All Students (7.8 s on live), Partners (9 s), Dashboard, the card; no change in behaviour. Built: partners' commission tables no longer cleaned on every list (server), style lists filed by their last part (css-buckets), All Students' measuring font fetched early; full npm test passed | pushed, not merged |
| 10 Dec 2026 | A | claude/a-review6 | review of answers 73 to 75 as every team in the demo: 4 faults fixed (a branch's hasCas lost, the card ticked Payment for "pending", a long commission table folded back after a rate edit, the data line's words); answer 76 built (CAS Stage and later need a payment); test/review6.test.js; not merged | pushed |
| 10 Dec 2026 | A | (none) | live read-only check of wave 62 and a list of students with a CAS or visa date but no Payment Date, for the owner | being checked |
| 10 Dec 2026 | A | master | wave 62 live (commit 9949a14, the first upload with scripts/live/upload.sh; account B then uploaded the same code again as 4e6f758, which live-commit.txt now holds: only upload.sh differs, which is never uploaded): answer 73 (Payment made by a saved payment only, Activity clearing Admin only, Missing details every open intake, every page opens on the current season), answer 75 (commission tables as details with an Edit on each rate; each panel part its own Edit), the reader for row-spanning tier tables | live |
| 10 Dec 2026 | A | master | wave 61 live (commit dad6947): answer 74, West London's website, 600 rows a table; commission tables saved on live on the owner's word: Real Dreams Jan 2027 (83), Awarded Jan and April/May 2027 (114 each), Adventus Jan 2027 (380, read from its portal) | live |

## 5. Handing over
When an account stops (credit, end of day), it pushes its branch as it is, adds a line above ("stopped at ..., next step ..."),
and the other account carries on from there. Unfinished branches are never merged into master by the other account without
reading them and running the full tests.
