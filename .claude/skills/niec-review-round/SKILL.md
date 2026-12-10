---
name: niec-review-round
description: Run a deep review round of Student Recruit 360 with several parallel agents (code and security, daily work in the demo, careful live read-only), then merge their fixes and release. Use when the owner says "keep reviewing deeply", "make it better", "use multiple sessions", or after a large change.
---

# A deep review round

The owner wants the system checked deeply and repeatedly, with several agents at once, every fault fixed (never "left").

## Set up
- Each agent gets its own git worktree (for example `git worktree add ../rv-x origin/master`, with `node_modules` linked)
  and its own branch (`claude/a-<topic>` or `claude/b-<topic>` per TEAM-WORKING.md), and its own demo port
  (`PORT=82xx node scripts/local-demo.js`). Agents stop only their own processes, by PID (never `pkill` a pattern: it kills
  the other agents' demos).
- Give each agent a full brief: read CLAUDE.md fully; the exact area; the rules (no live writes, stored data shape unchanged,
  owner decisions kept, laptop 1366 x 768 light only, words plain, no dashes); fix every fault with a test that fails before
  the fix; run the full `npm test`; push the branch; report under ~400 words with owner questions as multiple choice with a
  (Recommended) option.

## Usual three angles
1. **Code and security**: rights on every route (server side), stored XSS (textContent, never innerHTML with data), uploads
   (type, size, names, ids), limits, error messages, logic faults (deleting, merging, ended partners), the /niec/ base path.
2. **Daily work in the demo**: one person per team doing a real day (owner Admin, chief Manager, asha Application, bikram
   Mock, sunita Follow-up, chitwan and palpa branches), every page, window, side panel, at 1366 then 910 and 2040 wide.
3. **Live, read only**: the niec-live-check skill, within the read guard limits.
Add a fourth for anything new that week (for example a new page, a new partner feature).

## Afterwards
- Merge each branch (niec-release skill), resolve conflicts keeping both sides, run the full tests once on the whole, upload.
- Owner questions from all agents go to the owner together, as multiple choice (AskUserQuestion, at most 4 per call).
- Record answers as the next numbered answer in CLAUDE.md, then build them the same way.
- If the session or container restarts, stopped agents can be resumed (SendMessage to their id); check what each pushed.
