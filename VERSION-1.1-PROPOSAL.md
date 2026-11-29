# Student Recruit 360, version 1.1: FINAL list for approval (nothing built yet)

29 Nov 2026. The owner asked for a deep upgrade of the real system (the Facebook / Instagram idea was only an example, so no
social features). This list is built from the code as it is today and from the owner's own roadmap and 1.0 notes. Things the
portal already does (login lockout after wrong tries, Export Excel, phone push, daily backups) and things the owner removed on
purpose (the authenticator / two-step login, Mock guides) are NOT in it.

**How to approve:** write `[x]` to build, `[-]` to skip, or a note to change. Or reply "approve all", or "approve all but 7, 12".
**Size:** S under a day, M 1 to 3 days, L a week or more. **Risk:** low = no data change; med = changes how people work;
**HIGH = changes how data is stored (I stop and ask you again before that step; your standing rule).**

Check done on 29 Nov 2026: the automated tests pass (468 of 472). The 3 failures are in browser-screen tests
(`test/ui.test.js`) that I ran in this build machine's browser; I have not yet shown they are real faults on your live site. Item 1 finds out.

---

## 1. Safety and reliability (the first priority)

- [ ] **1. Fix the 3 failing browser tests, or prove they only fail on a build machine.** Universities course search, "every page
  opens without script errors", and the screens test. (S, low)
- [ ] **2. Server never "asleep".** First visit after quiet took 8 to 20 s (1.0 notes). Built-in keep-warm check and a short guide to
  set an uptime monitor on `/healthz`. (S, low)
- [ ] **3. Email alerts to Admin** when a backup fails, the off-site copy fails, the disk is nearly full or the server restarted
  (roadmap step 4). (S, low)
- [ ] **4. Restore drill.** One command, run weekly, proves a backup really restores and writes the result in Activity. (S, low)
- [ ] **5. Off-site backup switched on** (needs you: bucket and passphrase; I give the 15-minute steps and a check page). (S, low)
- [ ] **6. Sign-in safety.** Admin sees "last sign-ins" and can sign any device out; alert on a sign-in from a new device. (S, low)

## 2. Speed (finish 1.0)

- [ ] **7. Smaller university pictures** (up to 2.8 MB each today): shrink once when cached. (S, low)
- [ ] **8. Last `:has()` style rules removed** (Dashboard, Today tasks, university facts): about 45 ms off each window. (S, low)
- [ ] **9. All Students draws only the rows on screen** so a very long sheet stays smooth. (M, med)
- [ ] **10. If the connection drops, typing is kept** and sent when it returns, with a visible "N changes waiting" note. (M, med)

## 3. Daily work for counsellors

- [ ] **11. Search everything from one box** (press `/`): students, universities, courses, partners, tasks. (M, low)
- [ ] **12. Saved filters on All Students** ("my Offer-stage students, Jan intake"), named, per person. (M, low)
- [ ] **13. Duplicate warning in Add student** (same email, phone or passport as an existing student). (M, med)
- [ ] **14. Undo the last change** with a toast (stage, counsellor, cell edit), using the existing change history. (M, med)
- [ ] **15. Bulk actions** on selected rows: stage, counsellor, add a task, send a Follow-up. With undo. (M, med)
- [ ] **16. Import students from Excel / CSV with a preview** (column matching, errors shown before anything is saved). (M, med)
- [ ] **17. Keyboard shortcuts** (N new student, / search, J / K between students) with a cheat-sheet. (S, low)
- [ ] **18. Scheduled Follow-up messages** (write now, send at 9 a.m. Nepal time, cancel before). (S, low)

## 4. Tasks, Today and notifications

- [ ] **19. One bell for everything addressed to me** (tasks given, task replies, stage changes on my students). (M, med)
- [ ] **20. Overdue and stuck students on Today:** students with no movement for N days in a stage, per team. (S, low)
- [ ] **21. Daily email digest** per person (due today, overdue, new). Off by default, one click to turn on. (S, low)

## 5. Dashboard and reports (Admin and Manager)

- [ ] **22. Conversion funnel** from enquiry to enrolled, by branch, source and intake, with the drop-off points marked. (M, low)
- [ ] **23. Counsellor workload:** open students and overdue tasks per person, with a one-click reassign. (S, med)
- [ ] **24. Source results:** which events, partners and agents produce enrolled students. (M, low)
- [ ] **25. Weekly report by email** (pipeline, offers, visas, tasks) to Admin and Managers. (M, low)

## 6. Student's own portal

- [ ] **26. Progress journey:** a simple timeline from enquiry to travel with the next step in plain words. (M, low)
- [ ] **27. Document upload and checklist** (passport, transcripts, IELTS); counsellor approves or asks for a new copy.
  (L, **HIGH**: new stored files)
- [ ] **28. Status messages to the student** by email or WhatsApp when their stage changes (counsellor can switch off per student). (M, med)

## 7. Phone and screen

- [ ] **29. Phone-first student card:** bottom bar with Call, WhatsApp, Note, Task; swipe between students. (M, low)
- [ ] **30. Accessibility pass:** contrast, focus rings, screen-reader labels, larger-text option, checked by the existing axe test. (M, low)
- [ ] **31. Installable app:** icon and full screen on phone and desktop (builds on the phone service worker already there). (S, low)

## 8. Foundation (invisible, makes the rest safe)

- [ ] **32. Full change history on the student card** (every field, who, when), Admin can export it. (M, med)
- [ ] **33. Split `portal-api.js` (4,100 lines) and `app.js` (3,400 lines)** into smaller files. No change on screen; 468 tests are the safety net (roadmap step 3). (L, low)
- [ ] **34. Database (SQLite first), in your roadmap's four careful steps:** per-record saves, history, years of data. Run beside the
  files, compare student by student, switch only after you have seen the real data match. Needs the live host's Node version
  checked first (SQLite needs Node 22.5 or newer; this build machine has 22). (L, **HIGH**, you approve each step)
- [ ] **35. Standby server**, only after 34. (L, med)

## 9. Bigger bets (optional: more work, more cost or more privacy care; approve only the ones you want)

- [ ] **36. Public enquiry form and landing pages.** A form on the website (and a QR code for events) that creates the student in the
  right branch with the Source filled in, so no one retypes leads. (M, med)
- [ ] **37. Lead capture from Facebook / Instagram / TikTok ads and Google Sheets** straight into Add student, with the ad
  campaign saved as the Source. Needs your ad-account access. (M, med)
- [ ] **38. Automatic rules ("if this, then that").** e.g. offer received -> task for the Application Team + message to the student;
  no reply in 5 days -> task for the counsellor. Admin builds rules on one page. (L, med)
- [ ] **39. Visa, CAS and deadline tracker.** Dates per student (offer expiry, CAS, visa appointment, travel), with reminders
  to the counsellor and the student before each one. (M, low)
- [ ] **40. AI summary of a student's file** on the card: where they are, what is missing, the next step (builds on the Claude
  connector you already have). Student details are sent to Claude only for that button; off by default. (M, med)
- [ ] **41. AI draft of a Follow-up message** in the student's stage and language, always edited and sent by a person. (S, med)
- [ ] **42. Read a passport or transcript photo** and fill the card's fields for the counsellor to confirm (needs item 27). (L, HIGH)
- [ ] **43. Better course matching.** Rank universities for a student by fit, fees, entry rules and intake, with the reason shown. (L, low)
- [ ] **44. Calendar for counsellors.** Appointments, mock interviews and deadlines in one calendar, with Google Calendar sync. (M, med)
- [ ] **45. Agreements and e-signature** (service agreement, offer acceptance) with a signed copy kept on the card. (L, HIGH)
- [ ] **46. Student payments and receipts** (service fees, deposits) with a ledger per student and Incentive linked. (L, HIGH)
- [ ] **47. Many consultancies in one portal** (the README already calls it "a portal any consultancy can use"): separate data,
  logins and branding per company. (L, HIGH)
- [ ] **48. Nepali language and Nepali (Bikram Sambat) dates** across the staff pages and messages. (M, low)
- [ ] **49. Staff mobile app shell** (installable, push, offline list of today's tasks) beyond item 31. (L, med)
- [ ] **50. Customer-feedback and review requests** after a visa: a short form to the student and a report for Admin. (S, low)

I can go further still, but I would rather you choose than have me stuff the portal: more features means more to learn for the
team and more to keep safe. 36, 38, 39 and 40 are the four I would pick first from this section.

---

## Order I would build in (each wave is its own release, tested, uploaded only after your OK)

| Release | Items | Why |
|---|---|---|
| **1.1** | 1, 2, 3, 4, 5, 6, 7, 8 | Safety and speed first; no data change |
| **1.2** | 11, 12, 13, 14, 17, 20 | The counsellor's day gets faster |
| **1.3** | 15, 16, 18, 19, 21, 29, 31 | Bulk work, notifications, phone |
| **1.4** | 22, 23, 24, 25, 32 | Management reports and history |
| **1.5** | 9, 10, 26, 28, 30 | Bigger front-end work and the student side |
| **2.0** | 27, 33, 34, 35 | Storage and structure; each step needs your go-ahead |

## What I need from you

1. Your answer on the list (all, or which to skip).
2. Item 5: the off-site bucket and passphrase, when you are ready.
3. Item 34: which Node version the live host (Nest Nepal, cPanel) runs.
4. Confirm: one release per row above (recommended), not everything at once.
