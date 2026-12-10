---
name: niec-partner-commission
description: Put a partner's commission structure into Student Recruit 360 from a PDF the owner sends or from the partner's own portal (Real Dreams/Route2Uni, Adventus, Awarded and others), and fix partner data readings. Use when the owner sends a commission PDF, says the reader cannot read one, or asks to fetch commission from a partner portal.
---

# Commission structures (answers 72, 74, 75)

Stored per partner (B2B partner or Partner University) and per intake: `commissionStructures: [{ intake, fileId, rows:
[{ university, level, commission, notes }], savedAt, savedBy }]` (the server works out kind percent/amount/tiers and the
university's page id). Up to 600 rows a table. Intake names: `GET /api/commission-structures` lists them ("Jan Intake 2027",
"April/May 2027", "Sep Intake 2027"...). Incentive shows the rate beside a student's Commission % with "Use this".

## From a PDF
1. Read the PDF yourself first (the Read tool shows its pages). Admin can always upload it in the portal (Partners, the
   partner, Upload commission structure); the page reader (`student-details/commission-parse.js`) handles plain tables,
   grids whose universities are logos (Admin types them from the page pictures) and bordered tables with row-spanning
   universities and tier cells. If it cannot read a layout, improve the reader on a branch, with a made-up fixture PDF in
   `test/fixtures/` (NEVER commit the partner's PDF or its text, rates or contacts).
2. If the owner wants it in now, write the rows yourself (python list of dicts), one row per university and level
   ("UG & PG" becomes two rows; "MRes", "Pathway UG", "IFP / IY1" kept as written), tiers kept whole
   ("1-6 students: 22%; 7+ students: 25%"), bonuses and conditions in notes, pathway providers' universities one row each
   with "Through <provider>" in notes. Check names against live Universities (`GET /api/facts`, `uni-names.js` `same()`):
   unmatched ones stay as typed. Show the owner the table (a small HTML file) or the count, and ask before saving.
3. Save ONLY on the owner's explicit word: as Admin, upload the PDF to the partner's files with `?kind=commission`
   (`POST /api/b2b/<id>/files?name=...&kind=commission`, body the PDF) and save each intake with
   `POST /api/b2b/<id>/commission-structure` `{ intake, fileId, rows }` (`/api/direct/...` for a Partner University).
   Duplicates or doubts (for example a university listed twice with different tiers) go in that row's notes and to the owner.

## From a partner's portal
- The login is on the partner's B2B card (Admin's view of `GET /api/b2b/<id>`): use it inside a script, never print it.
- **Adventus** (app.adventus.io): Help > Estimate Commission. The tool is a frame from help-service.adventus.io; it asks to
  read the commission notes first ("I have read & understood"). The search is `POST /partner` (form fields territory=Nepal,
  country=UK, pathway=Both, institution, tax, partnerResults=true, with the frame's XSRF token), answered with an HTML table
  with merged cells (parse rowspans). Its service sometimes answers 500 ("Server Error"): stop after one retry; it was back
  later the same day. Leave out short courses, summer school, study abroad, online and language pathway rows.
- **Route2Uni / Real Dreams** (portal.route2unigroup.com): `POST /api/auth/login {email,password}` answers 200 with the
  person's details and an HttpOnly `access_token` cookie (since about 2 Dec 2026; no token in the answer). The Thursday
  partner refresh (`student-details/partner-refresh.js`) reads universities with that cookie.
- **Apply Board**: its sign-in has a robot check; it cannot be read by a script.
- Network: the environment may need the partner's host allowed (update the environment; the owner approves a card).
