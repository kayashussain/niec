# Student Recruit 360, version 1.1: bugs fixed, January intake kept, Follow-up and student access removed

29 Nov 2026. Approved by the owner from `VERSION-1.1-PROPOSAL.md` (release 1.1), with the owner's answers recorded in `CLAUDE.md`.
Nothing changes the shape of stored data: no column, file or field was added, renamed or deleted, and every stored student,
card, task, message and account is kept. **Before uploading, follow GO-LIVE-DATA-SAFETY.md.**

## What changed, and what each team notices

| # | Change | Why (what the code did before) | Who notices |
|---|---|---|---|
| A1 | **January intake kept until it ends.** From 1 Jan to 31 Mar the portal works on "January and May"; from 1 May to 30 Jun "May and September". A university whose last **CAS deadline** for the first season has passed shows that intake closed ("January 2027 closed (CAS deadline 7 Jan 2027)"); from 1 Jan its January courses go and May stays. A page with no CAS date closes by the calendar. | On 1 Jan 2027 the portal would have switched to May only: February and March courses would have gone from Universities and Assign task while still being applied for. | Application, Follow-up, branches: no gap in January. Nothing changes before 1 Jan. |
| A2 | **Documents tasks stay Documents.** | Every restart turned every Documents task into an Application task (`server.js`). | Application and branches get the right window. |
| A3 | **A task can be closed for a student who has ended** (Withdrawn, Visa Rejected, Visa Issued) with a few words. | Such a task could not be closed at all. | Application and branches: no stuck tasks. |
| A4 | **No answer or day chosen in advance** in the application and offer windows (the 16 Nov rule, kept). | "Applied" and today's date were pre-filled: one click saved a wrong application date. | Application, Manager: one more click per answer; correct dates. |
| A5 | **Warnings shown before a quick window closes.** | The server's "it stays as it is" and similar lines were thrown away. | Application and Mock see the problem at once. |
| A6 | **Correct fee on a shortlisted course** (the fee the university page shows: the course's own, else its level's). | Only the page's old table was read: most partner pages gave no fee, some another level's. Already shortlisted courses keep their saved fee. | Follow-up emails and the Application Team. |
| A7 | **The mailbox key is never written over.** | One failed read wrote a new key, and every saved mailbox password could no longer be opened. | Nobody (prevents a silent loss). |
| A8 | **Safer Thursday refresh and Navitas reading:** a blank new value keeps the old one; a partner answer with under half the courses (of 4 or more) keeps the page and says so in Activity; after a refused partner sign-in the next try is next Thursday (not every 3 hours); Navitas never writes a blank over a field. | Partial answers replaced pages; repeated wrong sign-ins could lock a partner account; a moved sheet column blanked every Navitas page. | Universities stays complete; Admin gets a short list in Activity. |
| A9 | **No search engine for course pages** (`COURSE_SEARCH=on` switches it back on). | It searched DuckDuckGo, against the README's "only the universities' own websites". | Fewer guessed links; links come from sitemaps and from people. |
| A10 | **Course-link job runs 15 minutes after a start** and covers the courses partner pages show. | On a host that restarts often it never ran; it saw only the page's own course list. | More course links on most pages. |
| C1 | **Follow-up section removed** (messages to many students, step by step) with its `{documents_list}` and the document checklist. The person's own email, signature and WhatsApp setup stays, at `/bulk` and in the account menu as **Your email and signature**. | The owner: no documents list; remove the section. | Admin and branches: no Follow-up page; the card's Email and WhatsApp work as before. The Claude connector's `send_followup_email` is untouched (off unless `NIEC_ADVISOR_SEND_AS` is set). |
| C2 | **No student access.** A stored student login cannot log in or keep a session, and none can be made; it shows on Users as "Student login (switched off)" (kept, not deleted). The student portal (`mock-api.js`, `my-portal.html`, `my-portal-page.js`) and the student shortlist (`shortlist.js`, `/api/shortlist`) were removed. A second lock (`studentGate`) refuses everything to such an account. The Mock Team's no-login booking page stays. | The owner: no student access for now. The login is locked first, because deleting only the code would have given an old student login the Manager's view. | Admin: a simpler Users page. Courses students chose before stay on their cards. |
| D1 | **Warm-up after a start** (Universities read at once). Uptime monitor: see below. | The first person after a restart waited for 5 MB of university pages. | Everyone: a faster first page. |
| D2 | **Due jobs also run from requests** (mock reminders, Thursday refresh, Navitas), at most once a minute, like the daily backup. | When the host stops an idle server, the timers do not fire: reminders ran late or never. Nothing new is done; each job still decides whether it is due. | Mock Team: reminders on time. |
| D3 | **`/healthz` shows the running code** (`code`, 8 characters) and **free disk** (`freeDiskMb`); an Activity warning once a day under 500 MB free. | An upload could leave old code serving unnoticed; a full disk was found only when saves failed. | Admin. |
| Incentive | **A student counts for incentive when the Visa Received Date is saved** (never at Visa Rejected or Withdrawn), not when the stage says Visa Issued. | The owner: a stage is not an event. | **Admin: a Visa Issued student with no Visa Received Date no longer shows on Incentive until the date is filled in.** Entered incentives are kept and come back with the date. |

## What the owner should do with the upload

1. **Before uploading:** look on Incentive for students at Visa Issued and fill in their Visa Received Date on All Students, so no payout
   disappears from the page after the upload.
2. **Keep-alive:** already in place since 29 Nov 2026 (a cPanel Cron Job opens `/niec/healthz` every 5 minutes, see VERSION-1.0.md). After an
   upload, `/niec/healthz` must show the new `code` and a new `since` (then the old process is not still serving).
3. Old student logins: on Users they show as switched off; remove them when convenient (nothing else uses them).

## Checked

- 477 automated tests run on 29 Nov 2026: all pass except two browser tests in `test/ui.test.js` (Universities course search and "every
  page opens without script errors"), which fail only because the build machine cannot reach outside websites
  (`ERR_TUNNEL_CONNECTION_FAILED`), as before 1.1. One other browser test (Incentive pounds and percent) failed once under load and passed on
  the next two runs.
- New and updated tests: `test/version-1-1.test.js`, `test/student-access-off.test.js` (replaces `student-login` and `mock-portal`),
  `test/intake-window.test.js`, `test/partner-refresh.test.js`, `test/today-application-ui.test.js`, `test/portal.test.js`,
  `test/finish-required.test.js`, `test/eligibility.test.js`, `test/incentive-advisor-mcp.test.js`, `test/ui.test.js`.
- January intake and CAS closing checked by running the code on 29 Nov 2026, 2 Jan, 5 Jan and 8 Jan 2027: all 137 starting university
  pages keep their courses on 2 Jan 2027.

## Not in 1.1 (next releases, see VERSION-1.1-PROPOSAL.md)

Release 1.2 (numbers from the event dates, one rule per figure on every page), 1.3 (speed and small time-savers), 2.0 (foundation).
