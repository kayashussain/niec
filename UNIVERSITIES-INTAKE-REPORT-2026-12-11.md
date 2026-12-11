# Universities: the intake, measured (11 Dec 2026)

The owner: "keep working, make it better, go deep on the intake, university section". Measured read only on live (Admin, GET only,
throttled) after wave 85 and the partner Read now that ended at 10:40 UTC, from the portal's own answers: `/api/facts?intake=...`
(each university's courses for the intake), `/api/facts/<id>` (all 234 pages: the partner each is read from and each partner's
own reading, with the start months it gave) and `/api/facts/coverage` (the same numbers, Admin's Coverage window). Branch
`claude/a-intake-deep` (not merged, not uploaded).

## 1. Now on live, per source and per intake

A university counts under the partner its page is read from first; the other partners only fill its gaps. "Named only": its
page names a start month of the intake but no course list was read.

| Read from | Pages | January 2027 | April/May 2027 | September 2027 |
|---|---|---|---|---|
| Adventus | 54 | 54 universities, 2,569 courses | **17, 737** | 46, 5,971 |
| Real Dreams (Route2Uni) | 27 | 27, 958 | **5, 57** (all filled from Adventus) | 8, 704 |
| Apply Board (read 20 Nov, no reader) | 35 | 35, 4,895 | **3, 34** | 3, 268 |
| Navitas toolkit | 9 | 8, 631 | **0** | 9, 1,063 |
| Own page (typed or UCAS) | 109 | 21, 929 (48 named only) | **4, 74 (40 named only)** | 5, 111 (87 named only) |
| **All** | 234 | **145, 9,982** (49 named only) | **29, 902** (40 named only, 165 nothing) | **71, 8,117** (87 named only) |

## 2. What the readings gave

- **Route2Uni:** all 32 Real Dreams readings (27 main pages, 5 filling others) hold **January 2027 only**, after both requests
  (activeIntake=true and the new activeIntake=false). So Route2Uni either ignored the second request or lists only the open intake.
  Its deadline lines carry no April/May heading either. The 5 Real Dreams pages with April/May got their courses from Adventus.
  Of the 22 Real Dreams pages without April/May, 9 also have Adventus (which listed nothing for April/May there) and 13 have no other partner.
- **Adventus:** 66 readings: January at 66, September at 57, **April/May at 25**.
- **Navitas:** last read 9 Dec, before tonight's code. All 9 colleges' Intake column names May or June ("Jan/May/Sept", "Jan/June/Oct").
- **Apply Board:** 35 pages, 30 with no other partner. Their April/May is what was read on 20 Nov (3 universities).

## 3. What this branch adds

1. **Route2Uni reader:** also asks the address with no intake word (as the 17 Nov reader did). For an intake it lists with an id
   but gives no course of, it asks by that id (at most 3 per university). Start months written "May Intake 2027", "Intake: May 2027"
   or "2027 May" now count. After each reading, Activity says which intakes Route2Uni listed and how many courses it gave per intake.
   If it again gives January only, Activity says to ask Real Dreams. Untested against the real Route2Uni (this container cannot
   reach it). At most it can add the 22 Real Dreams pages that lack April/May.
2. **Read now for the Navitas toolkit** (Data readings, Admin, asked first, Activity). After upload, one press names April/May on
   the 9 colleges, without a course list (the sheet gives January and September lists only). Without the press, the next scheduled
   reading is Monday 2 a.m. office time.
3. **Coverage:** each page naming an intake without a course list has its row with: its page, **Check the university's page** (its
   website), **Ask the partner** (opens the person's own email with the question; nothing is sent by itself) and **Copy the
   question** (for WhatsApp). Of the 40 named-only for April/May, 31 have no active partner. For those, the website is the first place to look.
4. **Apply Board reader: not built.** Its sign-in asks a person to prove they are not a robot, and the shape of its program search is
   not known here (no stored answer, not reachable). A reader would be guesswork with made-up fixtures.

## 4. What needs the owner

- Upload this branch. Then press **Read now** on the partners (Route2Uni's Activity lines show whether it has April/May at all) and on the Navitas toolkit.
- If Route2Uni again gives January only: **ask Real Dreams** for its April/May 2027 lists (13 universities have no other partner).
- **Apply Board** (35 pages, 30 with no other partner): ask for the April/May 2027 lists of its pathway colleges (Kaplan, Study
  Group, INTO). Or say whether someone may sign in by hand, so a reader can be studied.
- The 31 named-only universities with no active partner: choose a partner (Apply through) or treat them as direct.
