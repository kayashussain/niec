# Student Recruit 360, version 1.2: every figure from the day the event happened

30 Nov 2026. The owner's rule (29 Nov 2026, `CLAUDE.md` decision 2): **a stage is not an event**. Moving a student to CAS Stage is
not a payment; CAS Issued is not a CAS received; Visa Issued is not a visa received. Only the saved day of the event counts.
Built after the owner said "keep going" on release 1.1; items of `VERSION-1.1-PROPOSAL.md` section B that change Incentive payouts or
what data is kept (B8 stricter fee reading, B9 one branch rule, B11 Start fresh) are **not** in 1.2 and wait for the owner's yes.
No stored data changes shape; nothing is filled in by itself (the 16 Nov 2026 rule is kept).

## What changed

| # | Change | Before | Effect |
|---|---|---|---|
| B1 | **Payments, CAS received, visa lodged and visas are counted from their saved days** on the Dashboard, the Decisions pages, Trends, team dashboards, branch dashboards, Events, Partners and university figures and the Claude connector (all read `dashboard-stats.js` now). A deposit amount still proves a payment, and a later saved day still proves the earlier steps (a visa day proves the payment). Application, offer and mock still count from Mock Stage onward (a team cannot move a student there without them). | A student at CAS Stage with no Payment Date was counted as paid; Visa Issued with no date as a visa. | **The headline Payments, CAS, Lodged and Visa figures go down** to what is proven. |
| B1 | **The students whose day is missing are counted** (`quality.atStageNoDate`) and shown as a "Data" finding on the Dashboard's Decisions page: "N students at CAS Stage or later with no Payment Date", and so on. | Hidden inside the figures. | Admin gets one list to fill in; then the figures come back, correct. |
| B2 | **One rule for each figure on every page** (Paid, Visas, Applied). Events and the drill-down count "applied" as an application submitted, not "any stage after Inquiry". | Up to four rules: the pages disagreed. | Events show fewer "applied" (students at Application Stage have not submitted yet). |
| B3 | **The day of an event holds only a real date.** A pasted word ("pending") in Application Submitted, Offer Received, Payment Date, CAS Requested or Received, Visa Lodge, VFS Attended or Visa Received is left out with a message; the server refuses it too. Partner and university counters read a real day, not any text. | "pending" in Payment Date counted as paid. | Bad data cannot get in. Old cells are left as they are. |
| B4 | **Words that say what is counted.** Follow-up's line says "At CAS Stage" (not "CAS requested") when the day is missing; "At Visa Issued (date missing)"; the Mock dashboard's "Moved on to payment" is "Payments made". | Said the event for a stage. | Teams read progress correctly. |
| B5 | **"Details to check" says when a stage is past a missing day** ("At CAS Issued, but no CAS Received Date is recorded: fill in the day it really happened"). Report only. | Nothing checked stage against date. | Admin and branches see the gap on the card and in their lists. |
| B7 | **Admin is warned (not stopped) when moving a student past a missing day** (to CAS Stage, CAS Issued, Visa Lodge or Visa Issued), with the days missing named. That one question replaces "Make this change?". | No warning. | One question, the same number of clicks. |
| Partners | **Application by email has To and CC** (the owner, 30 Nov 2026), on B2B Partners, Agents and Partner Universities: the Application box takes one or more emails (the To), and a **CC** box (one or more) appears; a portal link still asks for its username and password, and CC hides. The card, the Apply window on a university page and the Apply through route show To and CC, and **Write email** opens the email with both filled in. Stored as `applyCc` next to the existing `applyEmail` (a new field the owner asked for; a stored single address reads as before). | One email address only, no CC. | Admin and the Application Team: CC people are never forgotten. |
| B12 | **A deferred student moved to the next intake keeps every cell**, also of a column the next sheet does not have. | Such cells were lost. | No data lost. |

Not changed on purpose: the date order of pasted dates (still the computer's own: many office computers in Nepal are set to the US
order, and so is the Excel they copy from), the fee discount order (the owner's answer 12), and who is listed on Incentive (1.1 rule:
the Visa Received Date).

## What the owner should do

1. After the upload, open **Today, Work lists** (since version 1.3; the Dashboard's Decisions page is no longer offered): "Details to check" lists
   the students at a stage whose day is missing.
   Fill in their real days on All Students (or on the card); the figures come back as each is filled in.
2. Tell the teams: Events "applied" now means an application submitted.

## Checked

481 automated tests on 30 Nov 2026: all pass except the same two browser tests as before (`test/ui.test.js`: Universities course search
and "every page opens without script errors"), which fail only because the build machine cannot reach outside websites. New:
`test/version-1-2.test.js`. Updated to the new rule: `test/access.test.js` (two dashboard tests), `test/events-figures.test.js`.
