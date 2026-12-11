# Signing in to Study Info Centre (agentsic.com): how it works

Written 11 Dec 2026 after the first sign-in that worked from a cloud session (11:31 UTC, with a code from the owner).
For any Claude or other AI working on this portal, from any account, any membership, any new session. Read it all before trying:
every failed attempt emails the owner another code.

## The rules (the owner's)
- **Read only** on Study Info Centre: never apply, change, upload or send anything there.
- **Never print, log, commit or save in the repository** the password, an emailed code, a token or a refresh token.
  Session files live only in a scratch folder outside the repository and are deleted when the work is done.
- Partner course data read from it (course lists) is not committed either.
- Ask the owner for a code only when the script says WAITING FOR CODE, and **run the sign-in once**. Never loop.

## Where the login is
- Not in this repository. It is saved in the portal itself: **Partners > B2B partners > Study Info Centre**, Apply login
  (email and password). The script reads it there as Admin, using the cloud environment's `NIEC_LIVE_URL`,
  `NIEC_ADMIN_USERNAME` and `NIEC_ADMIN_PASSWORD` (see CLAUDE.md, "Live server and cPanel access").
- Or give it directly as environment variables `SIC_EMAIL` and `SIC_PASSWORD` (for example a new environment's secrets).
- If the account is deleted and made again, or the password changes: update the Apply login on that partner in the portal.
  Nothing in this repository changes.

## Why the obvious ways fail (learnt the hard way, 11 Dec 2026)
1. **A new device asks for an emailed code.** Signing in answers "New Login Detected! Device verification code required";
   agentsic.com emails a 6-character code (valid 900 s = 15 minutes) to the account's email (the owner's).
   A "device" is the header `X-Client-Device-Id` (a random UUID; the website keeps it in localStorage as
   `agentsic-client-device-id`). Every new browser or session is a new device.
2. **The code is tied to the internet address that asked for it.** A cloud container's outgoing address changes with every
   new connection, so a code asked from one connection and typed from another answers "This code has been expired" or
   "No pending verification found". Five codes were wasted this way.
3. **Browser automation is no better** (Playwright): each request may leave from another address; and the page's
   header "Login" is not the form's "Sign In" button; the code page has 6 one-letter boxes.

## The way that works
Hold **one TLS connection** (through the session's HTTPS proxy, `CONNECT agentsic.com:443`) from the first sign-in,
through the code, to the second sign-in. `scripts/partners/sic-signin.js` does exactly this:

```bash
mkdir -p /tmp/sic-work
```
```bash
node scripts/partners/sic-signin.js /tmp/sic-work
```
1. It reads the login from the portal and signs in. The log says `WAITING FOR CODE`.
2. Tell the owner: "Study Info Centre has emailed you a 6-character code; please send it to me." Run the script in the
   background so the connection stays open (it waits about 14 minutes and keeps the connection alive).
3. Write the code alone into `/tmp/sic-work/code.txt`. The script verifies the device (`mfaEmail` answers success),
   signs in again and writes `/tmp/sic-work/session.json` (device, token, refreshToken). Never print that file.

Once signed in, plain HTTPS requests work (no held connection needed), with two headers:
`Authorization: JWT <token>` and `X-Client-Device-Id: <the same device id>`.

## Reading courses (read only)
```bash
node scripts/partners/sic-courses.js /tmp/sic-work "United Kingdom" 4,5
```
- Endpoint: `POST https://agentsic.com/api/sic-proxy/fetch-course/?page=N&per_page=100`, JSON body of filters:
  `location` (country name), `intakes` (month numbers as strings, "1" January ... "12" December, "13" Anytime),
  also `degree_level`, `course`, `tuition_fee`, `english`, `overall_score`, `fee_type`, `nationality`, `program_level`.
- Answer: `data` (courses: name, institute, institute_id, degree_level, duration, intake[{month}], fees[{currency,
  international, fee_year}], url) and `meta` (total, last_pages).
- 11 Dec 2026: UK, April or May: 532 courses at 38 universities; UK in all 11,458.
- Other API (found in the site's bundle, `/assets/index-*.js`): GraphQL at `/graphql/v1/` (sign-in `tokenAuth`, device
  code `mfaEmail`), `/api/sic-proxy/institute-details/<id>`, `/api/v1/course-details/<inst>/<course>`.

## When it goes wrong
- `proxy refused`: agentsic.com is not an allowed host in this cloud environment; ask the owner to add it (environment network settings).
- No device-code message, but `success: false`: wrong email or password; fix the Apply login in the portal. Do not retry in a loop.
- "This code has been expired" / "No pending verification found": the connection was not held (or 15 minutes passed). Run once more, one code.
- 401/403 on course search: the token expired; sign in again (one new code).

## For the future
A sealed device id and refresh token stored on the portal's server would let the portal read Study Info Centre every week
with no code (Admin presses Connect and types the code once). That is new stored data: proposed to the owner as answer 99,
built on branch `claude/a-sic-reader`, **not live until the owner approves**.
