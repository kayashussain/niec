---
name: niec-live-check
description: Check the live Student Recruit 360 portal safely (read only) after an upload or when the owner reports a fault: pages drawn, errors, team rights, data shown. Use before saying anything works on live, or to investigate an alert or a screenshot the owner sends.
---

# Checking live without hurting anyone

Live: `$NIEC_LIVE_URL` (https://studentrecruit360.com/niec). Logins in the environment: `NIEC_ADMIN_*`, `NIEC_APPLICATION_*`,
`NIEC_MOCK_*`, `NIEC_BRANCH_*` (USERNAME / PASSWORD). Never print them. These are REAL people's accounts (Kevika, Rashmita,
Rina...): what a script does is recorded against them.

## Hard rules
- READ ONLY: GET requests only, plus `POST /api/login` and `POST /api/logout`. In Playwright install a guard that aborts any
  other method. Never press Save, Delete, Upload, Yes, Remove, Merge, Send, Assign, Use this, Try again now.
  The guard must let through `POST /api/security/automation` and `POST /api/presence`: every page sends them and All Students
  waits for the first one before drawing (blocking it leaves the loading bars on for ever; it writes no student data).
- The read guard pauses a team login after 150 students in 10 minutes (a real person is then locked out; this happened once).
  Stay under 40 student cards and 30 list loads per login per 10 minutes, 150 cards per login a day; one script per login at
  a time; never loop over every student; stop at once on a 403/423 or "paused". Log out at the end.
- Change live data only on the owner's explicit word for that exact change, through the portal's own routes as Admin.
- Never screenshot a page with a revealed password; never save or print a partner portal login.

## Tools
- `node scripts/live/drawcheck.js "$NIEC_LIVE_URL" ENV:ADMIN 1366` opens every page of that login's menu and one card and
  prints whether each drew, its time and errors. Also ENV:APPLICATION, ENV:MOCK, ENV:BRANCH, and widths 910 and 2040.
- `curl -s "$NIEC_LIVE_URL/healthz"`: code id, start time, readings. The code id is NOT a git commit; the commit live runs
  is in `python3 scripts/live/cpanel.py read tmp/live-commit.txt`.
- As Admin with curl: `curl -c ck -H 'Content-Type: application/json' -d '{"username":...,"password":...}' $NIEC_LIVE_URL/api/login`
  then `curl -b ck $NIEC_LIVE_URL/api/...` (data, readings, activity?q=..., b2b, direct, facts, commission-structures, users).
- Activity answers who changed what and when (Nepal time); use it first when the owner asks "why did X happen".

## What to look at
- Every page draws with no console errors and no failed requests (pictures from outside hosts excepted).
- Team rights: the Mock Team, branches and Follow-up Team never see partner names, commission, Partners, Incentive; a branch
  never opens another branch's student; the Application Team has no Partners page but its card's partner box lists partners.
- The laptop screen: 1366 x 768 first; at 910 and 2040 wide nothing spills sideways or is cut.
- Words: plain, right numbers ("1 visa", not "1 visas").

## Known live behaviour (not faults)
- The host restarts an idle app; a request in that second can fail. Retry once after /healthz answers.
- The login page waits at most 6 seconds for the server before showing the form.
- Route2Uni (Real Dreams) signs in with a session cookie (access_token); Apply Board's sign-in has a robot check, so its 35
  universities keep the courses read on 20 Nov 2026.
