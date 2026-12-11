---
name: niec-study-info-centre
description: Sign in to the B2B partner Study Info Centre (agentsic.com) and read its course search, read only. Use whenever the owner asks to log in to Study Info Centre / studyinfo centre / agentsic, or to read its courses or intakes.
---
Read `STUDY-INFO-CENTRE-LOGIN.md` at the repository root and follow it exactly.

In short:
- The login is in the portal (Partners > B2B partners > Study Info Centre, Apply login), never in the repository.
- A new device needs a code emailed to the owner, and the code only works from the same internet address. Cloud sessions
  change address with every connection, so use `scripts/partners/sic-signin.js <scratch folder>`, which holds ONE connection
  from sign-in to code. Run it once in the background, ask the owner for the code when it says WAITING FOR CODE, and write
  the code into `<scratch folder>/code.txt`.
- Then `scripts/partners/sic-courses.js <scratch folder> "United Kingdom" 4,5` reads courses.
- Read only. Never print or commit passwords, codes or tokens. Delete the session file when done.
