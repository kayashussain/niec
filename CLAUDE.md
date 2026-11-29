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
   document-checklist email) is to be removed. (Confirm with the owner whether this means only the list, or the whole Follow-up section.)
5. **No student access for now.** The student's own view (student login, student portal) is to be removed completely.
6. **The goal of every upgrade:** higher productivity and efficiency of the teams, and proper (correct, complete) data. Before
   proposing an upgrade, review what in the code triggers what and why, and state for each upgrade: why it is needed, what existing
   code it touches, the consequences for the portal, for each team's workflow, and whether productivity goes up or down. No blind upgrades.

## Standing rules from earlier work
- Nothing changes the shape of stored data without the owner's approval at that step (see SYSTEM-ROADMAP.md).
- Before every upload follow GO-LIVE-DATA-SAFETY.md: no live data may be lost.
- The authenticator (two-step login) and the Mock interview guides were removed on purpose; do not bring them back.
- The rule of 16 Nov 2026 ("nothing is filled in by itself; every task answer is confirmed before it is written"): on 29 Nov the
  owner first said "remove nov 16 rule", then decided against new automatic behaviour (decision 3). Status: to be confirmed by the owner.
