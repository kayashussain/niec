# Project notes for Claude (Student Recruit 360, NIEC)

Read this before proposing or building any change. README.md explains the system; this file holds the owner's standing decisions.

## The owner's decisions (29 Nov 2026)

1. **Payment Stage, CAS Stage, CAS Issued, Visa Lodge and Visa Issued / Rejected are worked by Admin.** No team owns them.
2. **A stage is not an event.** Moving a student to Payment Stage is not the same as the student paying; moving to CAS Stage is not
   the same as requesting the CAS; moving to Visa Lodge / Visa stage is not the same as receiving the visa. A stage move must never
   write or assume a date (Payment Date, CAS Requested / Received Date, Visa Lodge / Received Date). The date is what was actually
   saved for the event, and only that counts as proper data.
3. **No automatic handoffs for now.** The system already has some automatic behaviour; adding more would complicate the work.
   Do not propose auto-created tasks, auto stage moves or auto-filled dates unless the owner asks.
4. **No documents list.** NIEC does not keep a documents list; any documents list found (for example in Follow-up or in the
   document-checklist email) is to be removed. Done in version 1.1, with the whole Follow-up section (answer 7).
5. **No student access for now.** The student's own view (student login, student portal) is to be removed completely. Done in
   version 1.1 (see VERSION-1.1.md); the Mock Team's no-login booking page stays (answer 11).
6. **The goal of every upgrade:** higher productivity and efficiency of the teams, and proper (correct, complete) data. Before
   proposing an upgrade, review what in the code triggers what and why, and state for each upgrade: why it is needed, what existing
   code it touches, the consequences for the portal, for each team's workflow, and whether productivity goes up or down. No blind upgrades.

## The owner's answers (29 Nov 2026, approving release 1.1)

7. **Remove the Follow-up section** (the "send to many" Follow-up page and its documents list). Read as the page, not the
   Follow-up Team: the team keeps its own All Students list and the card's Call / WhatsApp / Email.
8. **Keep the 16 Nov 2026 rule** (task answers are shown and confirmed before they are written).
9. **Incentive requires the Visa Received Date:** a student counts for incentive only with a Visa Received Date.
10. January intake: keep the current season shown until its last start month ends, with the next season beside it.
11. The Mock Team's no-login booking page stays (it is not a login to the system).
12. Fee discount order: no change for now.

## The owner's answers (2 Dec 2026, version 1.3)

13. **Build the items of VERSION-1.3.md "Waiting for the owner's yes"** (Q1 to Q11 and Q13). For those items only, the stored-data
    changes they name are approved (for example `tempIssuedAt` on accounts, the encrypted office mailbox password, gzipped daily
    copies). Q8 (own sub-domain) and Q9 (proxy check) need work on the live host; the code may get ready for them.
14. **Keep the page size at 80%** (the zoom of 21 to 23 Nov stays).

## Standing rules from earlier work
- Nothing changes the shape of stored data without the owner's approval at that step (see SYSTEM-ROADMAP.md).
- Before every upload follow GO-LIVE-DATA-SAFETY.md: no live data may be lost.
- The authenticator (two-step login) and the Mock interview guides were removed on purpose; do not bring them back.
- The rule of 16 Nov 2026 ("nothing is filled in by itself; every task answer is confirmed before it is written") is KEPT (answer 8).
