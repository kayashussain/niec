# Student Recruit 360, version 1.1: the big upgrade (PROPOSAL, nothing built yet)

29 Nov 2026. The owner asked for a deep upgrade, in the spirit of a major Facebook or Instagram release: a portal that feels
alive, fast and personal. This is the **list to verify and approve**. Nothing below has been built. Tick the ones you want
(`[x]`), cross out the ones you do not (`[-]`), and write a note beside any you want changed. I then build only the ticked ones,
in the order of the waves at the end, each with tests, and nothing changes shape in your data without your approval first
(your standing rule).

**Size key:** S = under a day, M = 1 to 3 days, L = a week or more. **Risk:** low = looks/behaves only; med = touches how
people work; HIGH = changes how data is stored (needs your explicit go-ahead at that step).

---

## A. Speed and reliability (finish what 1.0 started)

- [ ] **A1. Never "asleep" on the live server.** The first visit after quiet took 8 to 20 s. Add a built-in keep-warm ping and
  an uptime monitor guide so the first screen is always instant. (S, low)
- [ ] **A2. Smaller university pictures.** Shrink the 2.8 MB partner images once when cached; the Universities page loads in a
  fraction of the time. (S, low)
- [ ] **A3. Remaining `:has()` rules removed** (Dashboard, Today tasks, university facts): about 45 ms off every window opening. (S, low)
- [ ] **A4. Virtual scrolling on All Students.** Only the rows on screen are drawn, so 10,000 students scroll like 100. (M, med)
- [ ] **A5. Offline-tolerant sheet.** If the connection drops, typing is kept and sent when it returns, with a clear "Offline, N
  changes waiting" pill instead of an error. (M, med)
- [ ] **A6. Installable app (PWA).** "Add to home screen" on phone and desktop, full-screen, app icon, fast start from cache. (M, low)
- [ ] **A7. Failure alerts by email to Admin** (backup failed, off-site copy failed, disk nearly full, server restarted). (S, low)

## B. Feed and social feel (the "Facebook / Instagram" layer)

- [ ] **B1. Activity feed on Today.** A scrolling, friendly stream: "Sita moved Ram to Offer", "3 new students from Pokhara",
  with who, when and one tap to the student. Respects every team's visibility rules. (M, med)
- [ ] **B2. Reactions and comments on tasks and student notes.** Quick reactions and short threaded replies instead of long notes. (M, low)
- [ ] **B3. @mentions.** Type @ in a note or task to ping a colleague or a whole team; they get a notification and the card
  opens on that note. (M, med)
- [ ] **B4. Stories-style daily briefing.** A swipeable strip at the top of Today: yesterday's wins, today's deadlines,
  visas due, birthdays. Auto-generated, tap through like stories. (M, low)
- [ ] **B5. Celebrations.** Confetti and a shout-out when a visa is granted or an offer arrives; shown to the team that did the work. (S, low)
- [ ] **B6. Staff profiles.** Photo, role, branch and strengths per person; click a name anywhere to see theirs. (S, low)
- [ ] **B7. Team announcements.** Admin posts a pinned notice to all or to one team, with "seen by" ticks. (S, low)
- [ ] **B8. Leaderboards (opt-in, kind).** Weekly top counsellors by offers, visas and speed of reply, per branch. Incentive
  figures stay Admin only. (S, med)

## C. Notifications and communication

- [ ] **C1. Notification centre.** One bell with everything addressed to me (tasks, mentions, stage changes, replies), read /
  unread, grouped by day. (M, med)
- [ ] **C2. Phone push for the new items** (the push keys already exist), with quiet hours per person. (S, low)
- [ ] **C3. Two-way WhatsApp inbox on the student card.** Replies appear in the card's timeline, not only outgoing messages
  (needs a WhatsApp Business API account; I list what you must supply). (L, med)
- [ ] **C4. Message scheduling.** Write now, send at 9 a.m. Nepal time; cancel any time before. (S, low)
- [ ] **C5. Smart templates.** Suggested template by stage (offer received, CAS issued, visa reminder), editable before sending. (S, low)
- [ ] **C6. Daily email digest** per person: what is due, what changed, what is overdue. Off by default, one click to turn on. (S, low)

## D. Search, speed of work and navigation

- [ ] **D1. Global search (press / or Ctrl K).** One box finds students, universities, courses, partners, tasks and pages, with
  keyboard navigation and recent items. (M, low)
- [ ] **D2. Saved views and filters on All Students.** "My students in Offer stage, intake Jan 2027", saved by name and shareable
  with a team. (M, low)
- [ ] **D3. Bulk actions.** Select many rows: change stage, assign counsellor, send a message, add a task, export. With undo. (M, med)
- [ ] **D4. Undo for the last change** (Ctrl Z in the sheet and a toast "Undo" after stage or counsellor changes), using the
  existing change history. (M, med)
- [ ] **D5. Keyboard shortcuts and a cheat-sheet** (N new student, / search, G then T for Today, J / K between students). (S, low)
- [ ] **D6. Duplicate guard.** Warn when a new student matches an existing email, phone or passport, with a one-click merge. (M, med)
- [ ] **D7. Import from Excel / CSV with preview** (map columns, see errors before anything is saved) and **export** of any view. (M, med)

## E. Student experience (the student's own portal)

- [ ] **E1. Progress journey.** A visual timeline: enquiry, documents, application, offer, CAS, visa, travel, with the next step in plain words. (M, low)
- [ ] **E2. Document upload and checklist.** Students upload passport, transcripts, IELTS; counsellors tick approved, request
  re-upload with a reason. (L, HIGH, new stored files)
- [ ] **E3. Book a counsellor / mock interview** from the student's phone, with reminders. (M, med)
- [ ] **E4. Student notifications** (WhatsApp / email / push) when their status changes. (M, med)
- [ ] **E5. Nepali language option** for the student portal and messages. (M, low)

## F. Insight and decisions

- [ ] **F1. Conversion funnel.** Enquiry to enrolled, per branch, source and intake, with drop-off points highlighted. (M, low)
- [ ] **F2. Counsellor workload view.** Who has too many open students or overdue tasks, with one-click reassign. (S, med)
- [ ] **F3. Stuck-student radar.** Students with no movement for N days per stage, listed on Today and the Dashboard. (S, low)
- [ ] **F4. Forecast.** Expected enrolments and revenue by intake from the current pipeline and past conversion rates. (M, low)
- [ ] **F5. Source ROI.** Which marketing events, partners and agents actually produce enrolled students. (M, low)
- [ ] **F6. Scheduled reports.** Weekly PDF to Admin and Managers (pipeline, offers, visas, tasks) by email. (M, low)

## G. Design and feel

- [ ] **G1. Motion polish pass.** Shared transitions between list and card, skeleton loaders in place of spinners, pull to
  refresh on phone (per DESIGN.md: calm at rest, alive in use). (M, low)
- [ ] **G2. Dark mode by schedule or device setting**, and a per-person accent colour. (S, low)
- [ ] **G3. Phone-first card.** Bottom action bar (Call, WhatsApp, Note, Task), swipe between students. (M, low)
- [ ] **G4. Empty states and onboarding tour** for a new account (3 short steps per role). (S, low)
- [ ] **G5. Accessibility pass** (contrast, focus rings, screen-reader labels, larger text option). (M, low)

## H. Security and control

- [ ] **H1. Two-step login (authenticator app or email code)** for Admin and Manager, optional for others. (M, med)
- [ ] **H2. Sessions page.** See and sign out your other devices; Admin can sign out anyone. (S, low)
- [ ] **H3. Full audit trail on the student card.** Every field change, who and when, with Admin export. (M, med)
- [ ] **H4. Per-field permissions** (e.g. passport number visible to Application Team only). (M, HIGH, rules change)
- [ ] **H5. Login protection.** Slow down repeated wrong passwords, alert Admin on unusual sign-ins. (S, low)

## I. Foundation (invisible, makes everything else safe)

- [ ] **I1. Database (SQLite, later PostgreSQL)** per the roadmap: per-record saves, history, years of data. Never big-bang:
  run side by side, compare student by student, switch only when you have seen it match. (L, **HIGH**, needs your go-ahead at each step)
- [ ] **I2. Split `app.js` (3,400 lines) and `portal-api.js`** into smaller modules with the 380+ tests as the safety net. No change on screen. (L, low)
- [ ] **I3. Standby server** that can take over (only after I1). (L, med)
- [ ] **I4. One-command restore drill** that proves a backup really restores, run weekly and reported in Activity. (S, low)

---

## Suggested order (if you approve everything)

| Wave | Contents | Why first |
|---|---|---|
| 1. Make it instant and safe | A1, A2, A3, A7, I4, H5 | Removes the biggest complaints; tiny risk |
| 2. Daily work, faster | D1, D2, D4, D5, D6, G4 | Every counsellor feels it the same day |
| 3. Alive and social | B1, B3, B4, B5, B7, C1, C2, G1 | The "Instagram" feel |
| 4. Bulk and insight | D3, D7, F1, F2, F3, F6 | Managers and Admin |
| 5. Student side | E1, E3, E4, E5, G3 | Needs wave 3 notifications |
| 6. Big builds | A4, A5, A6, C3, E2, H1, H3, H4 | Larger; each separately approved |
| 7. Foundation | I1, I2, I3 | Only with your step-by-step go-ahead |

## Things I need from you

1. Tick or cross each item above (a reply like "approve all of waves 1 to 3, skip E2, H4" is enough).
2. For C3 (WhatsApp inbox): do you have, or will you open, a WhatsApp Business API account?
3. For A1/A7/F6/C6: the live host's Node version and whether it allows a scheduled job or an outside uptime monitor.
4. Release number: ship as **1.1 in one go**, or **1.1, 1.2, 1.3 wave by wave** (safer, recommended)?
