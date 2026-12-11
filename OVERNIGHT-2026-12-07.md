# Morning summary, 8 Dec 2026, 8 a.m. Nepal (read this first)

**Live is on wave 43 (code 99f033ab), checked at 01:00 UTC:**
- **Pages:** every page draws for Admin, the Application Team, the Mock Team and a branch, at 910, 1366 and 2040 px wide, with nothing spilling.
- **Mock Team:** 30 of its controls pressed with saving blocked gave no 404 and no error.
- **Students:** 383 in 3 intakes, the same as before the night. Nothing was lost.
- **Backups:** made before each of the 19 uploads of the night (waves 25 to 43, in ~/backups), and the daily backup ran.

**What the night did.** About 30 reviews, each with tests, then merged, uploaded and checked live:
- every page and window against the approved canvas boards;
- whole student journeys from inquiry to visa through every team;
- every role's rights by real requests;
- every number against the rows;
- bad input in every window;
- the keyboard;
- the Universities data;
- emails and Nepal time;
- data safety and backups;
- two security reviews;
- speed;
- the Incentive page;
- fresh eyes on everyday jobs;
- a full read-only check of live with the real data.

The test suite grew from 869 to 995 tests.

**The most important fixes:**
1. **The Mock Team:** Missing details and Answer work (no 404), Move to Withdrawn from the card and from All Students, Mock "Other", and its windows in the canvas look.
2. **Saves lost at a restart:** a save made while the host retired the copy holding the data was lost (wave 34); a normal restart now picks up new code (wave 24c).
3. **Security:** a second account with the same name could remove another's notes (wave 27); one crafted upload file could freeze the server for everyone (wave 36).
4. **Wrong figures fixed:** the Dashboard's refused visas (wave 40), the Mock Team's Show numbers (wave 30), and 787 foundation courses shown as Pre-Masters (wave 33).
5. **Windows:** every pop-up has the canvas lines and keeps its buttons in sight, and typed words are never lost without "Leave without saving?".

**For you:**
- **52 questions** below, each with a recommended answer; nothing waiting on them was changed.
- **DATA-TO-CHECK-2026-12-08.md:** the live data to correct by hand, students and universities, read only.
- **Most urgent:** question 24, the host's idle restarts (one line in .htaccess), and questions 30 and 31 (what Restore and the backups do not cover yet).

# Overnight report, 6 to 7 Dec 2026 (the overseer, "Admin View" session)

**State at 01:10 UTC (6:55 a.m. Nepal):** live runs wave 16 (code 7f6ab584 on /healthz), the same as master on GitHub. 382 students in
3 intakes, unchanged all night; a backup zip of the data and of the code was made before every one of the 17 uploads (in ~/backups).
The last live checks found no fault. Two items wait for you below: "Ready but not uploaded" and "Decisions for you".

For the owner, to read in the morning. Everything below is live on https://studentrecruit360.com/niec unless it says otherwise.

## How the night was run
- One session (the overseer) merged, tested, uploaded and checked live. The other sessions each worked on their own branch and
  reported back; none of them touched the live server. This is what kept anyone from overwriting someone else's upload.
- Every upload: a zip of the data and of the code in `~/backups` first, the live files compared with the last upload (nothing changed
  by hand), the changed files uploaded and read back byte for byte, a restart, `/healthz` watched, then a browser check of every Admin
  page at 1366 x 768, 910 and 2040 px wide (browser zoom 150% and 67% on the laptop). Students on live: 382 in 3 intakes, before and after.
- `npm test` before every upload, with the accessibility checker installed (832 tests, all passing at the last upload).

## Live versions tonight (code shown by /healthz)
| Wave | Code | What it brought |
|---|---|---|
| 6 | 83e0bae1 | Current intake by start date (All Students opens on April/May 2027 for Admin); card tab line; menu opens unfolded, fold remembered (answer 57) |
| 7 | 52b8186e | Account menu no longer cut; card tab names whole at 150%; Follow-up list at 150%; Manager/Admin Today fonts; Events warning band with Show them; plus icons on green Add buttons; Escape closes Add a person; an empty target saves nothing |
| 8 | e68b9650 | Teams' Today rows as boards W1-W3; bell list scrolls on a short window; Assign a task from the card in the H3 look; Bookings columns and narrow layout |
| 9 | 844a056d | Users, Activity, Incentive lock as boards S1-S3, V1-V2, I1; code review fixes (Partners column widths) |
| 10 | 31cf6201 | Partners and Events as R1/R2/E1-E3; All Students pills, rows, filter menu in green; Admin Dashboard B1; speed (pages paint one round trip sooner) |
| 10b | 51f0df52 | Users table never spills at 125-150% zoom |
| 11 | e78fd740 | Donut beside its list (it overlapped); branch Dashboard B2; Universities U1, U2 (covers kept, answer 50), U4; Interview guidelines |
| 12 | fbdba18b | Admin's and the Manager's Today as D1 and D2 (rows 80px, opened task within 0.4px); "student cannot be opened" notice in the canvas look |
| 13 | cb4dbb82 | **Admin's and the Manager's Dashboard drew nothing since wave 10** (it stayed grey): a script order, found by live QA round 3 and fixed with a test; Bookings K1-K4 and the public booking page; Universities U3 (All filters), U5/U6 (courses), U7 (Share), U8 (Shortlist), the video tile |
| 13b | c1e6e62a | "What to act on" asks for costs on Events and marketing (the Channels page is gone); no "Mock Team" line above Interview guidelines |
| 14 | dbbf7264 | Every window on the student card in the canvas look for every team (Assign a task, Record offer, Add application, Payment, CAS, Visa, Mock, Upload, Mark as done, Reschedule, Reassign, questions); Incentive I2, Events E2-E4, Restore data V2 (Start fresh now red); a university's page draws its menu and outline before its scripts arrive; Add application opens at once (0.07 s instead of 0.8 s) |
| 15 | c023a3ed | The side menu measured against every menu board for every account (account block, section labels, Fold the menu as a plain row, folded positions, Ctrl K window, Add email); the Follow-up Team: on a Hold or Withdrawn student the send button says why it cannot send (answer 41) instead of opening a window, notes typed in 400, the list whole at 150% |
| 16a | 6f8bedfb | The student card's six tabs fit All Students' side panel at browser zoom 150% (CAS was cut and Visa hidden past the edge) |
| 16 | 7f6ab584 | **The last upload of the night.** Pathway colleges' route and scholarship whole under the level heading (was cut on live); empty, loading and error states in the canvas look on every page (grey loading bars, calm nothing-found boxes, white pages while loading) |

## Final checks of the night
- **Live QA round 4 (wave 15): no faults.** Admin, Application Team, Mock Team and a branch, at 1366, 910 and 2040 px: every menu page,
  the account menu, fold, Ctrl K, the intake picker and +, Show numbers, column filters, Add student, every card tab and its windows,
  Assign a task, Users, Partners, Events, Bookings, /book, Universities (All filters, courses, Share, Shortlist), the Dashboard drawn in
  full. No sideways spill, no script errors, no failed requests, every window closes with Escape.
- **Code review rounds 2, 3 and 4: nothing to fix** (rights of the early answers, the inline script hashes, generated files in step,
  no rule that matches nothing, no script waiting for one loaded later).
- **The side menu on live**, four logins x three widths, open and folded: equal to the boards.
- A cold first open from the cloud takes about 5 s (distance and old-style connections); from the office it should be quicker, and after
  the first visit the files come from the browser's cache. Speed round 3 (above) is the next step.

## Decisions for you (nothing here was changed without you)
1. **Ctrl K on the menu** is #666d79, one shade darker than the canvas's #69707c: the canvas colour fails the accessibility contrast
   check (4.45:1, needs 4.5:1). Say if you want the canvas colour back regardless.
2. **Decision 56** (every team's view in the canvas look) was approved by the overseer overnight under your authority; please confirm.
3. **Universities filters**: the boards draw Start month and University or college pills; they were removed on 5 Dec and stay removed.
4. **One university's page**: the board has a white head card with the links under it; live keeps the dark cover hero (answer 50 keeps
   the covers). A layout change only you can approve.
5. **Logged-in devices**: many old logins of the Admin account are listed (190+, mostly tonight's checks from the cloud). "Log everyone
   else out" on Users clears them; it was not pressed.
6. **Data to look at** (not code): "University Of West London" and "University of West London" both appear; a 2-term Pathway course
   shows "68 to 72 months"; Kusum Gurung has no Receiving Partner; the Sep Intake 2026 sheet created on 6 Dec morning (all 18 rows
   Visa Issued, nothing misfiled).
7. **Follow-up Team and Manager** have no login in the cloud environment, so they were checked on the demo only (both look and work
   like the boards). Add `NIEC_FOLLOWUP_*` and `NIEC_MANAGER_*` to the environment to have them checked live too.

## Uploaded in the morning (on the owner's word)
- **Wave 17, code bc7c796a: speed round 3** (branch `claude/speed-3`). The server joins each page's scripts into one cached file as it
  sends the page; the Inter font is no longer fetched on pages that never use it. Checked on live after the upload, read-only: every
  menu page of Admin, the Application Team, the Mock Team and a branch draws in full (the Dashboard too) at 1366, 910 and 2040 px, with
  no script errors; Ctrl K, column filters, Show numbers, the card drawer, every card tab, Assign a task, the Application windows,
  Today's task rows, Universities and one university, the account menu and fold all work for those four logins. 837 tests pass.
- Measured on live from the cloud (Admin, fresh browser, two runs each, before / after):
  All Students rows, first open 8.3 s and 6.6 s / 4.9 s and 4.8 s; already opened 3.0 s and 2.9 s / 2.9 s and 2.4 s.
  Today, first open 2.0 s and 2.2 s / 2.5 s and 2.4 s (no gain); the card 1.2 s and 2.4 s / 1.0 s and 1.1 s; the Dashboard about the same.
- Roboto stays preloaded: the hidden "Skip to content" link and the toasts are drawn in Roboto. Moving them to IBM Plex is a look change
  for you to decide.

## Not a fault (checked)
- A team's new student goes into the newest intake and the page switches there to show the row (the window says which intake).
- "Delete rows" for the Application Team only deletes students at its own stages; the server refuses the rest.
- The first open of a page after an upload is slower once (every file has a new version mark); after that the files come from the cache.

## Morning of 7 Dec (on the owner's word)
| Wave | Code | What it brought |
|---|---|---|
| 18 | 3cdf8d0f | The side menu at 0.9 of the canvas size (209px; answer 58), to balance the pages |
| 19a | b198bba7 | Live polish, Admin: "Not added" in Partners' empty cells, emails whole, Apply through's box in the canvas look, Users status whole, one clock on Restore; amount headings over their figures; Activity's device on one line; university names on two lines; the off-site note in plain words; Today's two empty boxes one height |
| 19b | b3fb1366 | Live polish, All Students and the card: fees in one format (14,200.00), a calm grey row under the pointer, long courses and universities wrap on the card, one clock (11:11 am); teams: the branch Dashboard's figures in line at 150%, "Running" for an intake still running, Skip to content in the canvas look, the booking link ends with dots |
| 24c | 4313c8b1 | (12:54 UTC, by the lock restart on the owner's word) Removing notes and tasks (answer 61); Move to Withdrawn for the Application and Mock Teams and the Mock "Other" task (answer 60); the Mock Team's Today, card and windows in the canvas look (Missing details' Answer opens Bookings' answer window); deep fixes for the Follow-up Team, the Manager, the branches and the Application Team; a held mock not answered says so on the task; restart.txt now restarts the server. Checked on live, read-only: every page of Admin, the Application Team, the Mock Team and a branch at 1366, 910 and 2040 px, no script errors; 383 students in 3 intakes (one added today) |
| 25 | cd6a599b | (15:22 UTC; the first restart by restart.txt alone, the old-process trap fixed) Night review round 1 of every team: 25 faults fixed (window foot lines edge to edge, Edit the task offers only the team's kinds, every dropdown's chosen item and All Students' cell cursor in green, toast action green, Partners fonts and a red Stop working with, Restore view bar, Export Excel hidden for the teams, Ctrl K names that start with the letters first, the card's mock time 3:30 PM, the branch Assign finder icon, Reassign full width, Follow-up windows' feet, shortlist look, the In Application line green and whole at 910). Checked on live: every page of the four logins, no 404, Mock Team's 30 controls pressed read-only |
| 26 | ea6cd33a | (16:27 UTC) Answer 62 (a close cross on Mark as done?; long windows keep their buttons in sight) and night review round 2, every page against its canvas board: Ctrl K finds every student a team's All Students shows; /book's cancel question in the canvas look; card windows' help lines 13px; Admin's Today "…" menu opens upwards (Remove the task could not be pressed); Events icons by venue, the inquiry-to-visa chart with Offer/Payment/CAS/Visa counted from saved dates, Phone and Remark columns; Partners one-line counts; Users "This device"; Restore rows; Incentive time without seconds; a university's entry requirements as board U4; days-left colours as U2; window crosses as U3/U7/U8/G2; the intake list's chosen name green. Checked on live: every page of the four logins, no 404 |
| 27 | d6bd48b5 | (17:12 UTC) Rights and error states, every role by real requests: **security**, Users refuses a display name another account has (a second "Bikram Demo" could remove the real one's notes and tasks; live had no shared names); Update / Record offer on an All Students-only application saves; two people on one student: a window no longer silently writes over a detail changed meanwhile (the save is refused and names it); a login that ended keeps the window and its words; "Could not reach Student Recruit 360 … Nothing was saved" instead of "Failed to fetch"; messages show over the open window; "1400o" is refused, not saved as 1400; Withdrawn writes the stage first. Checked: one person saving twice is never refused |
| 28 | 2b8eddce | (17:47 UTC; the host restarted it twice more in the first two minutes, then it held) Whole journeys from inquiry to visa through every team (a walk-in, a branch student, PCI Failed, a refused visa, Withdrawn and back): decisions 2, 3, answers 8, 9, 38 held. Fixed: the Application Team's Today said "Nationality: Missing" for the card's default Nepali (and a count one higher than the card); the bell rang twice for one automatic task; Bookings called a mock answered from Today "Needs another mock"; All Students' Source counts were for every intake instead of the one on screen |
| 29 | 87747a17 | (18:09 UTC) The windows outside the card, tried with empty, wrong, too-long and duplicate input, an ended login and the server stopped: every wrong box gets a short red line (no more browser bubbles inside the portal); the error line no longer hides under the buttons on Admin's pages (Add a partner, New event); Partners refuses a bad portal, CC or commission link, contact email or phone instead of half saving (live's 6 B2B partners all pass); the same event twice is refused; Bookings marks a slot with no time; Users' refusals show under their box in red; Today's windows mark the box at fault and keep an update being typed when the login ends; Interview guidelines refuses a wrong, empty or >10 MB file as soon as it is chosen. Widths 910/1366/2040 for Today, Dashboard, Universities, all logins: nothing spills |
| 30 | 46d70363 | (18:24 UTC) Every number checked against the rows for every login and intake. Fixed: the Mock Team's Show numbers counted the current intake whatever intake was on screen (January showed 1 in mocks where Today said 8); a Partner University saved by its short name counted 0; the Application Team's Show numbers counted any text in a date cell. The live data to correct by hand is in **DATA-TO-CHECK-2026-12-08.md** |
| 31 | 64a449bf | (19:08 UTC) The places not yet run for real: the Follow-up Team's Add email (Upload tonal, Close outlined as board X3; an empty WhatsApp no longer says "Removed"), its own avatar green, In Application whole at 910; Events' list upload says what is wrong with a bad file (not "Excel library failed to load"), says when only the first 1000 lines are read, shows a dash in empty cells; a task window's "Choose Joined or Did not join" goes once answered; one university's courses whole at 910. Run and fine: the Bookings answer window every way, the Manager equal to Admin, payment installments 1-4 with receipts |
| 32 | 142bc442 | (19:39 UTC) Keyboard and words: the focus ring green everywhere (it was Chrome blue or missing on Today, Users, Activity and the Dashboard tabs); Escape, the cross or a click beside a window with typed words asks "Leave without saving?" (Stay first); Enter in a one-line box presses the window's main button (never a red one); Today's tasks by the arrow keys; Enter on a cell opens the card for the Application Team; "Make this change?" names the cells; plain words for every vague failure ("Something went wrong", "Not found", "Server error"); the log-in page says "Log in"; questions have their own titles instead of "Are you sure?" |
| 33 | a0cfa395 | (19:52 UTC) Universities data the teams quote: 787 foundation courses listed as Pre-Masters are now the IFP (graduates were shown them); 241 integrated Masters (MEng, MPharm, Scottish MA) are Undergraduate; 20 university Masters stored as Pre-Masters read as Postgraduate; 205 course rows no longer show another intake's apply-by date (e.g. January showing "31 Aug 2027, 266 days left"); a Top-up course links to its own page. Stored data unchanged (worked out from the course names). Checked on live: intakes 145/15/59, open-only 110 of 145, start months, search |
| 34 | ca6380aa | (20:26 UTC) No student data lost: **a save in flight when the host retired the copy holding the data came back as an error and was never made** (the cause of the evening's "could not reach" moments); the stopping copy now finishes every request passing through it first. A copy still starting is waited for once more instead of a 503; a request that changes nothing is sent once more; a save never twice. Two copies can no longer both write after a slow start; a restart file dated in the future cannot make every copy stop; a restore or Start fresh that fails part way puts everything back; a half-written log line on a full disk is taken off. The "version check" warning of the old log was the demo's made-up spend lines (live's Events and marketing has none, read-only) |
| 35 | b4111c3c | (20:37 UTC) Speed: each page's own style files are sent as one file (first visit: card 20 to 14 requests, All Students 26 to 19, Today 16 to 13, Dashboard 18 to 13); Roboto no longer fetched early; the Follow-up list, Dashboard and menu count do less repeated work (same answers). Measured first visit on a live-like line: card 2.76 to 2.18 s, All Students 2.95 to 2.32 s, Dashboard 2.80 to 2.26 s, Universities 2.88 to 2.23 s; looks unchanged (every element's style and place compared). Security review of the server: one low fault fixed (a save sent with "Origin: null" passed the cross-site check); uploads, paths, sessions, login limits, each role's answers and stored scripts in names all found safe |
| 36 | 97aad55d | (21:20 UTC) Security pass two: **an Events inquiry-list file with one crafted name cell could hold the whole server for seconds (up to a dropped connection)**; the cell is now cut before tidying. A Word guideline built to unpack without end took 2 GB and 5 s on every view; now refused or cut calmly. A huge or endless list file no longer freezes the person's tab, and a CSV saved in UTF-16 or Windows-1252 reads right (José, not garbled). 1,067 stored texts with scripts in them opened as six logins in every window: nothing ran |
| 37 | 729060fc | (21:46 UTC) Messages and Nepal time (checked with the clock faked to just after midnight Nepal and just before midnight UTC): **the Mock emails' "Change or cancel" link had no website address** (a saved address with /niec was refused); the day-before reminder said "Tomorrow" when sent late on the day itself; a closed university deadline showed open until 5:45 am Nepal (UTC day); the bell's "Yesterday" and the card's fallback "today" are Nepal days; calendar invites fold Nepali names safely; readings alerts say "8 Dec 2026, 12:05 am Nepal time"; a partner file's upload date reads 7 Dec 2026 (it was 12/7/2026) |
| 38 | 3c843cfb | (22:01 UTC) Regression sweep after tonight's merges, every login and window: every question box (Restore this backup?, Remove this note?, Leave without saving?, Cancel this mock? ...) has its lines under the title and over the buttons; Users' Add a person and Edit person and the Partners side panel ask "Leave without saving?" instead of dropping typed words on Escape; the card over All Students asks the same words; the card's task chips, Universities' Possible duplicates and a planned task on Admin's Today are green, not Chrome blue; the same-event refusal names the day "7 Dec 2026". The two-person refusal and the long windows' buttons checked again |
| 39 | 090c0799 | (22:16 UTC) The Incentive page, reviewed for the first time (its own password): only Admin and the Manager open it (every other login refused by the server), its figures are exactly the students with a Visa Received Date, a missing exchange rate leaves the pound and percent incentives out with a note (no wrong amount). Fixed: long column headings cut off (now two lines, columns unchanged, answer 63); an empty list now says why; the Visa Issue Date reads 22 Nov 2025 (was 11/22/2025), in Excel too; "Synced" no longer shows for ever when the server stops answering; the rate note's words. "Make this change?" has the canvas window lines on All Students and Incentive |
| 40 | 65af99b3 | (22:47 UTC) **The Dashboard counted a refused visa only from the stage, not from a saved Visa Refused Date** (January read 2 "waiting" who were refused; now 8 lodged / 5 issued / 3 refused); the success rate and a branch's figures follow. The Visa window saved all five ways (answers 37, 39: the stage never moves; both dates refused); a refusal without an interview no longer shows an empty "Visa received" line. The Follow-up Team's Note and Bring back lines ask "Leave without saving?" on Escape; a refusal names the new stage. Dates: the Upload window, Activity ("3 Dec 2026", was 2026-12-03) and Bookings use Nepal's day |
| 41 | 3ab97d07 | (22:58 UTC) Fresh eyes on everyday work: a phone typed "+977 98..." is found in every search; All Students' search with nobody in this intake lists the matches in other intakes (a click opens that intake); the card's "Record the offer" opens the offer window directly; "Student saved" offers "Open card" for 8 seconds (nothing opens by itself); Joined puts the cursor in Feedback; the Follow-up list's phone rings through the connected phone and a search finds students on another tab ("Show Stopped"); "Finding courses for ..." in the canvas pale green |
| 42 | e6825b21 | (23:58 UTC) A full read-only check of live with the real data (four logins, every page and window, 14 real cards, three widths, every save blocked) and fresh eyes on the Manager, Palpa, Universities to the Application Team, Users, Partners and Events. Fixed: Activity's hourly "Reading record" rows showed "?" and a "null" filter; the Mock Team's Answer window took 7 presses to close (x and Escape now close it); a branch's "With your students" pill and links inside guidelines were Chrome blue; course names were cut at two lines (55 Royal Holloway courses looked the same); Assign a task's buttons stay on the window's edge; a new partner opens in its editor and a new event opens with its list upload in view; the temporary password shows when the setup email did not go; Restore names a backup by its day in words; a long account name ends in ... |
| 43 | 99f033ab | (00:52 UTC 8 Dec, the last upload) A measured sweep of every element's colour and font on every page and window for seven logins: no Chrome blue, Roboto or Google Sans left (the card's back link hover, the Universities intake tiles and the Partners editor's drop-down arrows fixed). The test suite made trustworthy: 75 test files used ports that other tests could take; now each takes its own (995 tests, every run since passing) |
| 44 | a488559b | (06:46 UTC 8 Dec, on the owner's word, answer 64) Every team (Application, Mock, Follow-up, the branches) may fill in or change a student's Student Source on the card's Edit profile. Empty to filled saves with no question; a filled source changed asks "Change the source?" (the source now and the new one, Cancel first), adding a line when the student moves into or out of a branch's list; every change is written in Notes and history and Activity. Checked on live (read only): the Application and Mock Teams see the source fields, no "Only Admin" line |
| 45 | 5f11b547 | (07:36 UTC 8 Dec, on the owner's word, answer 65) Incentive is Admin's alone: the Manager has no menu link and every Incentive route refuses the Manager; the Manager's Activity leaves Incentive lines out. New for Admin: "Additional Payments Still to Receive" per intake (amount and notes required, edit and remove), added to Net Payable without TDS: Net Incentives - TDS (15% of Net Incentives) + additional still to receive - previous advance - payments received (200 - 30 + 100 = 270); in the Excel export too |
| 46 | 88a2624b | (08:16 UTC 8 Dec, on the owner's word, answer 67) Incentive: five fee columns copied from All Students (Gross Fee, Scholarship, Early Bird Discount, Additional Discount, Net Tuition Fee, renamed from Total Tuition Fee; a % discount shows its pound value with the %); typing a Commission % asks whether it is on the Net or the Gross fee (amounts shown), saved per student with the university's last answer offered first; Commission Amount and everything built on it follow the choice; commissions already entered stay on the Net fee |
| 47 | 4c96ec9a | (08:55 UTC 8 Dec, answer 66) All Students changes only Application Status, for every account; any other cell opens the card in the side panel and the server refuses other sheet changes; one card for every team (no "Move to Withdrawn" button; Withdrawn from the status column); E-Visa, UK contact number, Remarks and a typed University Partner moved onto the card; Incentive fee cells show 0.00 for nothing |
| 48 | 6b46f216 | (09:50 UTC 8 Dec) Deep review, whole journeys: a team's plain sheet save to Withdrawn (skipping the reason) refused; a refused move names what is missing; two people changing the source cannot overwrite each other; a team's Undo of a stage move no longer gets stuck |
| 49 | f9ba4b06 | (10:15 UTC 8 Dec) Deep review, Incentive and data, and the server code: **the Follow-up Team could read full payment remarks (and a payment day) through the card's save and history, and an Undo could overwrite a payment remark with its short form**: fixed; a Commission % over 100 no longer shows a figure that was never saved; Activity in Nepal time with the page's own words; additional payments dated by Nepal's day; Admin's Defer into the next intake leaves a history line; Edit profile no longer offers boxes the server refuses |
| 50 | 76d8bae5 | (05:16 UTC 9 Dec, answer 68) University, Course and University Partner editable on the card's Application details by every team on the students it works on; the University Partner seen only by Admin, the Manager and the Application Team (the server leaves it out for the Mock Team, branches and the Follow-up Team: checked on live, 0 of 383 and 0 of 12 rows carry it, 67 for Admin and the Application Team); an amber warning beside a partner marked Not a partner; older students (Sep 2026) show their university and course on the card as January students do; the side panel closes on Escape while a card loads |
| 51 | e47a4068 | (06:15 UTC 9 Dec) Every server answer checked for every role (60 routes and every save, on demo students carrying traceable payment, CAS, visa, partner and Incentive values). Fixed: **a team's "put back" on a reopened task could clear Admin's Payment Date and amount** it can neither see nor change (now those columns are left as they are, and it says so); the put-back words named hidden values; two partner lists sent the students' University Partner names to the Mock Team, branches and Follow-up Team. A shared masking step now passes every answer |
| 52 | fc042308 | (09:44 UTC 9 Dec) Front-end code review: Assign a task no longer lists one university's courses under another chosen quickly after it; Ctrl Z inside a search box no longer undoes and saves a sheet change; Ctrl K and Shortlist's student search no longer show a late answer for an earlier search (the wrong student could be opened or shortlisted); a double click no longer opens and shuts a window at once; a refused removal shows its words without a script error; the keyboard stays where it was after the side panel, a Show numbers number and Today's switches; All Students' keyboard help says only the status is changed. Note: a live check paused the Mock Team's real login (read guard); live checks now stay under 60 cards per 10 minutes |
| 53 | d8ce4785 | (10:10 UTC 9 Dec) The Manager's Users page (the Admin row's note ran over the devices number) and Restore data at 910 (Holds and Size broke letter by letter). Kevika Ghimire's login, paused by the read guard during a check, enabled again on the owner's word |
| 54 | f0119c35 | (03:17 UTC 10 Dec, answer 70) The University Partner is changed by Admin, the Manager and the Application Team, from the partners that represent that university, and filled by itself from Apply through when an application is added; the other teams neither see nor change it. Apply through (each university's usual partner) stays Admin's and the Manager's. Assign to the Application Team sends only the university and course. A source cannot move from one branch to another except by Admin. Tasks never cross branches: only the student's own branch is offered, the server refuses others, and a branch cannot open another branch's student (answer 69 reversed). Checked on live: Apply through opens for Admin only of the four logins; 68 rows show a partner to Admin and the Application Team, 0 to the Mock Team and the branch |

Note: between 03:58 and 04:09 UTC wave 19b's files were on the server before the restart (two screenshots in the repository stopped the
upload script after the upload and before the restart). Pages could be drawn without their styles in those minutes. The upload script now
leaves pictures out, and live was restarted and checked: every page, four logins, no errors.

### Data for the owner to correct (found on live, nothing edited)
- Universities spelled two ways or in small letters: "University Of West London" / "University of West London", "university of staffordshire",
  "university of Gloucestershire" / "University of Gloucestershire".
- Course names in mixed forms: "Msc.International Project Management" / "MSc International Project Management", "Bsc Hons Nursing (Adult)",
  "Msc Biology", "BSc (Hons) Nursing Studies(Top Up)".
- Application Stage students with no University Partner (Utsav Pokharel, Saroj Magar, Jan 2027) or no Receiving Partner (e.g. Aasha Kumari Jaiswal).
- Nine Jan 2027 students without a last name; some first names are not real names ("LUFFY", "Barsha_.", "Feminist").
- Mock feedback pasted without its line breaks (e.g. Shruti Limbu: name, student ID and text run together).
- Manisha Khawas (Sep 2026, Visa Issued): a Payment Date but no offer recorded. Kusum Gurung (CAS Stage): no Payment Date.
- 7 contact numbers in Jan 2027 are not 10-digit 98/97 numbers.
- Partners: Oxford International Education Group and Northumbria University London have "NA" as the portal username; "Applyboard" and
  "Apply Board" are one partner written two ways; "Suva Consultancy" and "Suva Education Consultancy" look like one agent.
- No partner has an agreement file uploaded; no university has an interview guideline uploaded yet (0 of 234).
- Users: the test user "Test" (Chitwan Branch) is still active; Swagat K C's temporary password has expired; 300+ old logins from
  checks are listed under Logged-in devices ("Log everyone else out" clears them).


### Waiting for the owner (from the night reviews)
1. "Mark as done?" is the only window without an × (the 24 Nov design hid it; Cancel and Escape close it). Recommended: show the × like every canvas window.
2. Long windows (Edit profile, Payment, Mock) open with Save below the fold until scrolled. Recommended: keep the buttons fixed at the bottom of the window.
3. The browser's own Application Status list marks the chosen line blue (the system's list, not the portal's). Recommended: leave it.
4. The Application Team has Share but no Shortlist on Universities (21 Nov decision). Recommended: no change.
5. Notes and tasks are owned by the writer's name. Recommended: also store the account's id on new notes and tasks (a stored-data change, needs your yes), so a renamed person keeps the right to remove their older notes.
6. One name per person (built tonight): Admin adds a word when two people share a name, e.g. "Sita Sharma (Chitwan)". Recommended: keep.
7. The Follow-up Team can work on the branches' Inquiry students (edit, note, task). Recommended: decide whether that is wanted, or limit it to head-office inquiries.
8. A scholarship or discount over 100% ("150%") is accepted. Recommended: refuse anything over 100%.
9. All Students' boards show a bottom line "Showing 14 of 117 · 41 more columns"; never built. Recommended: leave it out (it takes a row on the 768-high screen).
10. The Profile tab shows a tick while saying "4 details missing" (the tick comes from being past Inquiry). Recommended: tick only when nothing is missing.
11. The Mock Feedback window on Today asks Joined and the feedback only; Bookings also asks Ready / Needs another mock. Recommended: ask the result on Today too (no automatic next-mock task).
12. The Mock and Application Teams move a student to PCI Failed or Payment Stage from All Students without a question (Admin gets "Make this change?"). Recommended: a question for PCI Failed, as Withdrawn has.
13. A student just added lands at the end of a list of 100+. Recommended: scroll to the new row and mark it for a moment.
14. The Follow-up Team's Ctrl K cannot find students it sent on (its list and the card show them). Recommended: let it find them, view only.
15. The offer-request task has three wordings (Today, the card, history). Recommended: one wording, "Ask for the offer letter from X".
16. The Follow-up tab "Applying" also holds Visa Issued students. Recommended: rename it "Sent on".
17. Partners: a contact phone with fewer than 6 digits ("NA") is now refused; an old partner with one must be corrected before it saves again (none on live today). Recommended: keep.
18. The same event twice is refused only when name, start day, where and venue all match. Recommended: keep.
19. Events under a chosen intake count an event's students from every intake (Spot Assessment Day: 6 on Events, 5 on All Students' Source for Jan 2027). Recommended: under a chosen intake count only that intake, with "All intakes" for totals.
20. The Agents page counts by Receiving Partner, All Students by the Student Source's agent; they can differ (none on live today). Recommended: the Agents page reads the Student Source first (answer 48).
21. Incentive leaves out Withdrawn and Visa Rejected students even with a Visa Received Date; the Dashboard counts them as visas (none on live today). Recommended: the Dashboard leaves them out too.
22. On live the "current" intake is April/May 2027, so the Dashboard opens on it while most work is in January 2027. Recommended: open on the intake whose students are being worked (January until its last start month ends, decision 10).
23. "Replace" on a document opens on "Add as file 2", so saving at once adds a second file. Recommended: open on "Replace file 1" (adding stays one click away).
24. **Live restarts by itself now and then** (18:29 and 19:05 with no upload; each costs a person saving at that second one "could not reach" message). The host's web server can run two copies; the one holding the data gets no requests of its own and looks idle, so the host retires it. Recommended: add `PassengerMinInstances 2` to the app's .htaccess (outside the CloudLinux block), or ask the host to raise the idle time; the overseer will not change the live host's settings without your yes.
25. "View student profile" on Today versus "student card" everywhere else (board D2 and a test pin it). Recommended: "Open the student card".
26. "Enrollment Incentive" is American spelling (label and Excel export). Recommended: "Enrolment Incentive" (label only; stored names unchanged).
27. Users' Edit person still drops typed changes on Escape without asking (its own code). Recommended: move it onto the shared window.
28. The partner reading keeps one apply-by date per course, so a course in two intakes loses one date (tonight's fix hides the wrong one). Recommended: keep one date per intake (a stored-data change, needs your yes).
29. The Universities source data to correct is in DATA-TO-CHECK-2026-12-08.md, part 2.
30. Restore data on the page cannot bring back the student cards (notes, tasks) or bookings and records (the server can). Recommended: two boxes, unticked: "Student cards" and "Partners, records, bookings".
31. Students' documents, course links, mailbox settings and Activity are in no daily or off-site backup (the documents only in the monthly ZIP). Recommended: send each document off-site once, as the message logs are.
32. The proxy check (Q9): a forged forwarded address stepped round the per-address login limit in the demo (the per-account limit held). Recommended: check on the host and set TRUST_PROXY_HOPS.
33. The Manager can clear Activity (answer 35). Recommended: only Admin may clear it.
34. Cells starting with = or @ copied from All Students become formulas when pasted into Excel. Recommended: copy them with a ' in front.
35. chrome.css is 1.7 MB and read on every page (about 135 ms each fresh read). Recommended: split it per page once the look is settled.
36. The student's mock and marketing emails use Apple blue buttons, not the canvas green. Recommended: keep (emails are outside the portal design).
37. The booking limit counts the last 24 hours but says "full for today, try again tomorrow". Recommended: reword to "in the last 24 hours".
38. Emails write "6:00 AM", the portal "6:00 pm". Recommended: the portal's small am/pm in emails too.
39. Incentive accepts a figure saved against a student who does not exist (kept as an unused record). Recommended: the server refuses it.
40. The Excel files' headings are old blue (Incentive) and orange (All Students). Recommended: the canvas green in both files.
41. P1: open the card on the student's stage tab (Payment for Payment Stage...), one click less on every card for Application, Mock and Admin (decided before as "every card opens on Profile"). Recommended: yes.
42. P2: move the stage from the card (a small menu on the stage pill, the same window as All Students). Recommended: yes (no date written, decision 2).
43. P4: "Send link" (WhatsApp with the booking link) on each row of Bookings' "No mock booked yet" and "Next mock to book", about 4 steps less per student. Recommended: yes.
44. P5: the Dashboard's "What to act on" cards open the matching students. Recommended: yes.
45. P6: an Inquiry student's application details and documents read "Not needed yet" instead of red "Missing". Recommended: yes.
46. P3: "Ask on WhatsApp" beside a missing document. Recommended: no (close to the removed checklist, decisions 4 and 34).
47. The Manager's Today shows no open work of the teams. Recommended: a third list "Given by others" for the Manager only.
48. "Assign N to the Application Team" sits in the Universities tray's ... menu. Recommended: a visible button.
49. Find course from a card asks the intake each time in a new tab. Recommended: use the student's intake (Change intake stays).
50. Two roads send an application to the Application Team (Assign a task: Application, and Shortlist: Assign to the Application Team); only the second fills the card's Universities list. Recommended: one road (a workflow choice for you).
51. Incentive is reached only from the account menu. Recommended: a row in the side menu for Admin and the Manager (menu boards M1/M2 would change).
52. Today's server still builds Admin's removed "Work lists". Recommended: drop it (faster Today).

### From the deep review of 8 Dec (nothing changed without you)
53. A payment counts as "Payment made" on the Dashboard when a CAS date exists without a Payment Date (the card says "Not paid yet"). Recommended: count a payment only with a saved payment day (decision 2).
54. Net Tuition Fee is worked out unrounded while the discounts are shown rounded (1 paisa gaps). Recommended: round each discount, then subtract (some commissions move by up to 1p).
55. Stage and "Details changed" lines can be removed by whoever made them (the 7 Dec removal rule). Recommended: only typed notes are removed by their writer; stage and change lines only by Admin.
56. The Manager can clear Activity, including Incentive lines only Admin may see. Recommended: clearing Activity is Admin only.
57. The Follow-up Team cannot correct the name, email or phone of inquiries it did not add (e.g. Meta lists). Recommended: allow it on its Inquiry and Defer students.
58. The Application Team's Missing details covers only the newest intake (14 January students with gaps do not show). Recommended: every open intake.
59. Pages open on different intakes (Dashboard and Events on April/May 2027, Universities on January). Recommended: open on the current season (January until March ends).
60. Restore cannot bring back student cards or records; course-links.json is in no daily backup. Recommended: add both (as questions 30 and 31).
61. Saving a partner in Application details also sets it on the student's priority application, so the "through ..." line agrees. Recommended: keep.
62. Teams that cannot see the partner can replace it but not clear it. Recommended: keep.
63. A task given to a branch about another branch's student lets that branch open the student (still without payment or partner). Recommended: keep (an explicit share by whoever gave the task).

## 10 Dec 2026 (answers 64 to 72, on the owner's word)
- Wave 55: Try again now for the Thursday refresh; the course page check warns only about what is gone (46 warnings became 7); deep reviews 3A, 3C, 3E.
- Wave 56: answer 71 (partner lists closed to teams that do not see the partner; Update fills the partner; one Apply Board); the login form shows after 6 seconds when the server is slow (Rina's empty box); B2B partner logos and websites.
- Wave 57: answer 72 (Partners for Admin and the Manager only; About, Website, How to submit, Campuses, Current intakes; agreements with dates; commission structure per intake read from a PDF and checked before Save; Incentive's partner rate with Use this); Suva Consultancy read as Suva Education Consultancy; partner logos relative under /niec/.
- Wave 58: the Thursday refresh takes Route2Uni's new sign-in (a session cookie, no token): the Real Dreams login was never wrong. The refresh ran on live: 81 universities read.
- Wave 59: commission PDFs whose universities are logos (grid reader, page pictures, type the university); levels kept as written; an interrupted refresh resumes after a restart; deep review 4 (six fixes).
- Live data changed on the owner's word: Pabina Gurung's University Partner ARUC to Navitas; Real Dreams Jan Intake 2027 commission structure (83 rows, read by Claude from the logos of the owner's PDF) saved with the PDF.
- Adventus: Help, Estimate Commission was opened with the card's login; its service answered Server Error (on Adventus's side); the commission notes are recorded in the session report.
- Wave 60: deep review 5 (security and logic of the commission and partner work, the partner flows in the demo, a careful live check).
- Wave 61: answer 74 (60 files a partner, PDF-only Partner University agreements, one commission part), a university's own website, 600 rows a table. On the owner's word: Awarded's commission (Jan and April/May 2027, 114 rates) and Adventus's (Jan 2027, 380 rates, read from its portal's Estimate Commission) saved; the B2B card Applyboard renamed Apply Board.
- Wave 62 (commit 9949a14, the first with scripts/live/upload.sh): answer 73, answer 75, the reader for bordered tables with row-spanning universities and tier cells. TEAM-WORKING.md, scripts/live and the project skills (.claude/skills) added for the owner's second Claude account.
- Wave 63 (commit 7e67b2d): account B's answer 77 (Payment Date before CAS Stage), review 6's fixes, the speed round (All Students a third faster on the demo; Partners 9 s to 4.2 s on live), answer 79 (commission tables open on the season worked now). On the owner's word: Priyanka Mahat moved from April/May 2027 to Jan Intake 2027 (every cell kept); Adventus's notes shortened.
- Wave 64 (commit 59ffdb1): answer 78, Intake in the card's Profile Edit window (Admin and the Manager), moving a student to any intake with everything kept.
- Wave 65 (commit 8ef0dd3): answer 80 (All Students shows 0 and "Not provided" in empty cells, display only; UK contact number in the Visa Edit; one document "English Test Report / Medium of Instruction"). On live: 394 empty number cells show 0, 290 empty text cells "Not provided"; All Students drew in 4.9 s.
- Wave 66 (commit f62f8b9, code 53b11fd1): the numbers check (Today and Dashboard counts agree), the polish round (Today search, Missing details tabs, names, tooltips). The restart write failed once (a 308 from cPanel) and the old code kept running; restarted by hand, and upload.sh now retries the restart and stops unless /healthz shows a new start. Every Admin page drawn on live.
- Wave 67 (commit 695c913, code a95efbb4): answer 82 (impossible visa data under Details to check, "Waiting for an answer", "109 universities", small "university", keyboard-only ring), answer 83 (Remove a document; View / Change / Upload; Download in the viewer), answer 84 (deferral keeps progress; Defer Offer dates; Offer Letter and Deferred Offer Letter), answer 85 (wrong-document warning). On the owner's word: Sofi Devkota's Statement Of Purpose file (the same 109,733-byte file as her MOI) removed with the new Remove; her MOI kept. Admin and Application Team pages drawn on live.
- Wave 68 (commit 428bd55, code 3b6d5cee): answer 81 (daily backup also holds documents lists and course links; Restore brings back student cards on their own), documents with two or three files on aligned lines, the viewer filling the screen with PDFs fitted to the width. On the owner's word: the duplicate MOI copies removed from Milan Ghale's and Anup Adhikari's cards (same bytes as their English Test Report). Admin, Branch and Mock pages drawn on live (Admin's first try timed out just after the restart; the second drew every page, All Students 3.8 s).
- Wave 69 (commit a04c907, code b7d5fa09): All Students asks for its students as the page arrives (preload of /api/data and /api/event-tags). Live, warm: Admin All Students 3.7 s (was 3.8 to 5.3 s), Application Team 3.2 s (was 3.6 s); the first opening after a restart was 9.5 s while the server warmed up.
- Wave 70 (commit 677b021, code c7abd3cc): review 7, four bugs fixed (restore never lists a file twice; Remove/Replace refused with 409 when the file shown has moved, two people at once; a deferred student whose application is only on the card waits for Admin; false wrong-document warnings on CVs, degree certificates, study plans, bank letters; offer letters recognised). The host starts the app twice about 20 s apart after a restart: the first live check landed in the second start and timed out; upload.sh now waits until one start has held 40 s. Admin and Application pages drawn on live.
- Wave 71 (commit 5063233, code a9abc911): Partners commission view (rates as 15% / £1,500 FIXED / tier ladders, range chips, a note found on most rates shown once, sticky search + level + grouping, every word of a search must match; checked on live with Adventus 380 rates) and answer 86 (capital letters on every save). The host started the app three times over three minutes; upload.sh now waits for one start to hold 150 s. On the owner's word (answer 86, "tidy fields once"): the dry run on a copy of the live data found 9 changes, made through the portal as Admin (each student's card, so each is in Activity): University Of West London (Khusbu Thapa Magar, Pranish Tamang), University Of Roehampton (Priyanka Mahat), university of Gloucestershire (Sandhya Basnet), university of staffordshire (Manoj Kumar Kohar) in proper capitals; LUFFY -> Luffy; Gc -> GC (Chhatra); Kc -> KC (Dipesh); "lalitpur" -> "Lalitpur" in Man Kumar Nagarkoti's address.
- Wave 72 (commit 79c5196, code 7c8b60cb): a picture fits the viewer whole (click for actual size), the Change menu by keyboard (arrows, Home/End, Escape back to Change). Admin pages drawn on live.
- Wave 73 (commit 4d186e0, code d0f2d960): the live QA sweep of every team (no console errors, no failed requests, nothing spilling): a logo keeps its initials until the picture has loaded (Partners, Interview guidelines), each partner login line on its own line, "1 visa" not "1 visas" on the Dashboard. Admin pages drawn on live. Found for the owner: Admin's Dashboard counts Applied/Offers by stage too (40/32 for Jan 2027) while the Application Team's counts saved dates only (39/30); the gap is Srijana Pandey (no dates, a mock booked not held) and Trisha Manandhar (no Offer date).
- Wave 74 (commit 643144b, code 9cb0509d): answer 86, a short note keeps its joining words small after the first word ("Moved to CAS Stage", not "Moved To"); found by running the note rule over the 630 notes on live (read-only copy). No note saved on live in between had been affected (only the 9 tidy history lines). Admin pages drawn on live.
- Wave 75 (commit cbdf3a1, code d528b7d7): the card's Next step offers only what the account may do (the Mock Team was offered "Record offer"), and review 8: UCL/LSE/SOAS/IDP and partner names in capitals kept; "Where exactly" and the platform keep their list's exact spelling (one source never splits in two on the Dashboard); casing gives the same result twice; "£1,000 + 5% bonus" read as the fixed £1,000 with the bonus beside it; ladder amounts without a stray comma; a note lifted above a commission table only when every rate has it. Admin and Mock pages drawn on live.
- Wave 76 (commit 95f289c, code 12eae4d7): answer 86 leftovers from review 8: "pg dip" is "PG Dip", initials with full stops are capitals ("Ram B.K."), "ok" in a note is "OK". Admin pages drawn on live.
- Wave 77 (commit 44e2573, code 29bf223a): speed round 4: Universities asks for its readings (and a branch its own students) and Interview guidelines its first Word guideline while the page loads (guideline on screen 3.2 s to 2.2 s, readings 2.9 s to 1.7 s on a live-like line). Admin and Branch pages drawn on live. A builder's copy (git worktree) made with a relative path landed inside w2 and node --test ran every test twice; removed. Worktrees go outside w2, by an absolute path.
- Wave 78 (commit 74a282e, code 2684caa1): the working-day run-through in the demo (every team): Record offer keeps the partner All Students names for that university (the card said Oxford International beside University partner QA); the note written when ticking a task done is capitalised (answer 86); Restore's preview no longer lists deferred or moved students as lost. Admin and Application pages drawn on live. Read-only check of live: 3 applications (Sep Intake 2026) name another partner on the card than on All Students (Siddhila Malepati, Pasang Tamang, Samina Kumal), for the owner.
- Wave 79 (commit c870ac0, code c6dc90f7): answer 85, "Choose another file" lets go of the file shown, so Upload cannot send the same wrong file again (found in the day run). Admin and Application pages drawn on live.
- Wave 80 (commit e85c227, code after 03:15 UTC): security review 9 found one low issue: the Universities pictures named the partner portal (photos.applyboard.com, app.adventus.io) to the Mock Team, branches and Follow-up; they now get the portal's own copy by key (api/media). Everything else checked sound (rights, CSRF: SameSite=Strict and origin check, paths, uploads, XSS, sessions, rate limits). Branch and Admin pages drawn on live. Follow-up: on live 11 of 194 pictures failed for the branch (0 for Admin), and pictures load slowly for everyone (about 100 of 197 after 30 s); being fixed on claude/a-pictures.
