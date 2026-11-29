# Student Recruit 360, version 1.1: systemise the work, raise production (FINAL list for approval, nothing built yet)

29 Nov 2026. The owner: no extra work for staff; systemise the work so more students are finished each intake.

**Rule for every item below:** it must take typing, remembering or chasing away from a person. Anything that only adds a screen
to learn is out (no social feed, no leaderboards, no AI extras, no calendar, no e-signature, no multi-company).

**What this is based on.** I read the real rules in `shared/teams.js` and `student-details/workbook.js`, the README and the
roadmap, and the 1.0 notes. I have NOT watched your staff work, so section 0 asks you to confirm what I could not see in code.

## The pipeline as the code has it today

`Inquiry` (Follow-up Team, branches) -> `Application Stage` (Application Team) -> `Mock Stage` (Mock Team) -> `Payment Stage` ->
`CAS Stage` -> `CAS Issued` -> `Visa Lodge` -> `Visa Issued` / `Visa Rejected`. Side exits: `Defer`, `Hold`, `Withdrawn`.

Where work is lost today (from the code):
1. **Handoffs are by hand.** When a student moves to the next team, someone must type a task for that team.
2. **After Payment Stage no team has a stage move in the rules.** Who does Payment, CAS and Visa?  (question 1 below)
3. **Dates are typed** (CAS requested, payment date, visa lodge...) even though the stage move already says when it happened.
4. **Nothing says "this student has been sitting too long".**
5. **Fees:** gross fee, scholarship, discounts, three instalments and remaining fee are separate typed cells.

---

## 0. Please confirm (I cannot see these in code)

1. Who works **Payment, CAS and Visa** stages today (Admin only? the Application Team? a Visa desk)?
2. Which step costs your staff the most time each day? (one sentence is enough; this decides the order)
3. Is the **document list** per student (passport, transcripts, IELTS, bank statement, TB test, ATAS, CAS documents...) tracked in
   the portal, on paper, WhatsApp, or Google Drive?
4. Are agents / partners paid commission **per stage reached** or only at visa?

---

## 1. Automatic handoffs (the biggest saving)

- [ ] **1. Move a stage, the next team's task appears by itself.** Follow-up -> Application: "New student ready to apply"; Application
  -> Mock: "Book mock interview"; Mock -> Payment: "Collect deposit"; and onward. Task shows university, course, intake. Admin edits
  the wording once. (M, med)
- [ ] **2. Stage move fills the matching date by itself** (CAS Stage -> CAS requested date, CAS Issued -> CAS received date, Visa
  Lodge -> visa lodge date, Payment -> payment date). Person can still correct it. (S, low)
- [ ] **3. Blocked-move reasons shown as one checklist** ("to leave Mock Stage: Feedback 2, Pre-CAS missing") with a button that
  jumps to each missing cell. (S, low)
- [ ] **4. Task closes itself** when its job is done (e.g. "Book mock" closes when Mock Schedule 1 is filled). (S, low)

## 2. Nothing falls through the cracks

- [ ] **5. Too long in a stage.** Admin sets days per stage (e.g. Application 14, Mock 10, Payment 7, CAS 10). A student past the
  limit appears on the owning team's Today and Dashboard, and the counsellor gets one task. (S, low)
- [ ] **6. Dates that matter, remembered for you:** language test, mock schedules, offer conditions and deposit deadlines, CAS,
  VFS appointment, visa decision, travel. A reminder task 3 days and 1 day before, to the right team and the counsellor. (M, low)
- [ ] **7. Defer / Hold come back by themselves.** A deferred student is reopened as an Inquiry when the new intake opens, with a task. (S, low)
- [ ] **8. Visa rejected checklist.** A reject creates the standard next-steps tasks (review reason, reapply or refund, new university). (S, low)

## 3. Less typing in the sheet

- [ ] **9. Fee cells calculate themselves.** Fee after scholarship, remaining tuition fee and instalment totals worked out from the
  gross fee, scholarship, discounts and deposits already typed. (Checks that it matches how you calculate today before switching on.) (S, low)
- [ ] **10. Same email / phone / passport warning** when adding a student, with a link to the existing one. Stops double work
  between branches. (M, med)
- [ ] **11. Import a list from Excel with a preview** for events and agent lists (map columns, see mistakes first). (M, med)
- [ ] **12. Pick-lists fill the rest:** choose a university + course once and the partner, route and fee come from Universities. (M, low)
- [ ] **13. Bulk stage and task actions** on selected rows, with undo. (M, med)

## 4. Documents and messages (if you track them elsewhere today; see question 3)

- [ ] **14. Document checklist per student, by stage,** ticked by the counsellor (and optionally uploaded by the student). Shows
  "missing 3" on the sheet and on Today. Storing uploads is a data change, so I stop and ask you first. (M to L, **HIGH** only for uploads)
- [ ] **15. Messages go out on their own at the right moment** (offer received, deposit due, CAS issued, visa lodge reminder), using
  the templates your Follow-up page already has; each is logged on the card and can be switched off per student. (M, med)

## 5. Seeing and deciding (Admin and Manager)

- [ ] **16. One daily "where are we" note** per team: how many moved, how many stuck, how many due. No new screen: it is the
  existing Dashboard and one morning email. (S, low)
- [ ] **17. Conversion by branch, source and intake** (Inquiry -> Application -> Visa Issued), so you see which source and
  branch produce visas. (M, low)
- [ ] **18. Workload per person** (open students, overdue tasks) with one-click reassign. (S, med)

## 6. Safety, so a bigger volume does not break it (invisible)

- [ ] **19. Fix the 3 failing browser tests**, or prove they only fail on a build machine. (S, low)
- [ ] **20. Server never asleep** (first visit after quiet took 8 to 20 s), plus failure emails to Admin and a weekly restore check. (S, low)
- [ ] **21. Off-site backup switched on** (needs your bucket and passphrase). (S, low)
- [ ] **22. The sheet stays fast with many more students** (draw only visible rows; keep typing if the connection drops). (M, med)
- [ ] **23. Database move (SQLite) and splitting the huge files:** only when the volume needs it; your roadmap's careful steps, each
  needs your approval. (L, **HIGH**) Not first.

---

## Build order (each is its own release, tested, uploaded only after your OK)

| Release | Items | What your team feels |
|---|---|---|
| **1.1** | 1, 2, 3, 4, 19, 20 | Handoffs and dates stop being typed; the system stays fast and safe |
| **1.2** | 5, 6, 7, 8, 9 | Nobody forgets a deadline; fees add up on their own |
| **1.3** | 10, 11, 12, 13 | Add and update students in half the clicks |
| **1.4** | 14, 15, 16, 17, 18 | Documents, automatic messages, and the management view |
| **1.5** | 21, 22, then 23 when needed | Ready for many more students |

Dropped from my earlier lists as not helping production: social feed, reactions, stories, leaderboards, celebrations, staff
profiles, AI summaries and drafts, calendar sync, e-signature, payments ledger, multi-company, student progress animations.
Already in your portal, so not repeated: login lockout, Export Excel, phone push, daily backups, saved stage timeline.
The authenticator (two-step login) was removed by you on purpose, so it is not proposed.

## What I need from you

1. Answers to the four questions in section 0 (a line each).
2. Tick the items, or say "approve release 1.1 first" (recommended: after 1.1 you see it working, then decide 1.2).
