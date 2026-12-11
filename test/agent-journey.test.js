// One agent's whole journey (the agent journey, round 12, 11 Dec 2026), walked through the server's own routes as each person does it,
// with what the agent sees checked at every step: a new agency registers (legal name, bank details, logo, certificate), tries to log in
// before approval, Admin approves, the owner logs in for the first time, adds a team member who logs in and sets a password, adds a
// student, shortlists two courses, uploads the documents and requests the submission (confirmed first, answer 8); NIEC applies, saves
// the offer, the payment, the CAS and the visa (each by NIEC's own logins, decision 2: a stage move alone ticks nothing); the agent's
// bell, Today, card steps, Dashboard and All Students follow; a mock is open to book; Your earnings, a payment request with its invoice,
// Admin marks it paid, and the agent's statement.
//
// The second half checks each friction fixed in round 12, every one failing before its fix:
//   1. A registration still waiting is told so at login (not "Wrong username or password"); a wrong password is not.
//   2. My team shows the new person's username and where to log in beside the temporary password, with one Copy.
//   3. Universities' tray: an agent's next step (back to the card, Request application submission) is a visible button.
//   4. The card's Documents count reads as the steps do ("7 of 7 sent", not "7 of 8 added").
//   5. After the request, Universities no longer asks the agent to request the submission again.
//   6. NIEC's part after the agent's four steps (submitted, offer, payment, CAS, visa), each ticked by a saved event, the next one named.
//   7. Closing soon lists only courses still to submit (a submitted one's apply-by date is met).
//   8. The bell tells a day-only event by its day ("Today", "Yesterday"), never "3 h ago".
//   9. A card with the visa sends the agency's owner to Your earnings; Commission has a "Your earnings" button at its top.
//  10. Money with pence is written in full (£1,988.40), and an answered payment request never reads "waiting on NIEC".
//  11. The profile's gaps past the Application Stage are "not on file"; an optional detail reads "Not given yet" like the rest.
//  12. The registration's Thank you names the username and says the login page tells whether it is still waiting.
// Made-up agency, people and student only.
// Round 15: the same made-up PDF under several documents is asked about (answer 85, as for NIEC's teams); &confirm=1 is Upload anyway.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const { REG_EXTRA } = require('./helpers/agent-reg');

const PASSWORD = 'Made-Up-Password-2026';
const OWNER_PW = 'Blue-River-Mango-2027';
const MEMBER_PW = 'Green-Tea-Window-4411';
const ROOT = path.join(__dirname, '..');
const SD = path.join(ROOT, 'student-details');
const S = 'APPLICATION STATUS';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const dayBefore = (iso, n = 1) => new Date(Date.parse(`${iso}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10);
const read = (f) => fs.readFileSync(path.join(SD, f), 'utf8');

async function journeyServer(t) {
  const root = tempDir('niec-agent-journey-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('asha', 'staff', ['application'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: SD, stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: 'off', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  // A browser of its own: the cookie it was given is sent back.
  const browser = () => {
    let cookie = '';
    return async (method, url, body, raw) => {
      const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...(cookie ? { cookie } : {}) }, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
  };
  const login = async (username, password = PASSWORD) => {
    const call = browser();
    const r = await call('POST', '/api/login', { username, password });
    assert.strictEqual(r.status, 200, `${username} logs in: ${r.text}`);
    return call;
  };
  return { dir, browser, login };
}

test('the agent journey: from registration to the statement, what the agent sees at each step', async (t) => {
  const { browser, login } = await journeyServer(t);
  const anon = browser();
  // ---- 1. A new agency registers (answer 83) ----
  assert.strictEqual((await anon('GET', '/agent-register')).status, 200, 'the registration page opens without a login');
  const reg = await anon('POST', '/api/agent-register', { company: 'Himal Study Link Pvt Ltd (Test)', owner: 'Ramesh Thapa', email: 'ramesh@example.org', phone: '+977 9811122233', place: 'Butwal, Nepal', address: 'Traffic Chowk, Butwal', website: '', username: 'himalstudy', password: OWNER_PW, password2: OWNER_PW, ...REG_EXTRA });
  assert.strictEqual(reg.status, 200, reg.text);
  // ---- 2. Before approval: the owner is told the registration waits (fix 1); a wrong password is not told anything more ----
  const early = await browser()('POST', '/api/login', { username: 'himalstudy', password: OWNER_PW });
  assert.strictEqual(early.status, 401);
  assert.match(early.json.error, /Your registration of Himal Study Link Pvt Ltd \(Test\) is waiting for NIEC's approval/);
  const guess = await browser()('POST', '/api/login', { username: 'himalstudy', password: 'Not-The-Password-99' });
  assert.strictEqual(guess.json.error, 'Wrong username or password.', 'a stranger learns nothing about the registration');
  // ---- 3. Admin approves ----
  const admin = await login('owner');
  const asha = await login('asha');
  const waiting = (await admin('GET', '/api/agent-requests')).json.requests.find((r) => r.username === 'himalstudy');
  assert.strictEqual(waiting.status, 'pending');
  assert.strictEqual((await admin('POST', `/api/agent-requests/${waiting.id}/approve`, {})).status, 200);
  const agentId = (await admin('GET', '/api/agent-requests')).json.agents.find((a) => a.name === 'Himal Study Link Pvt Ltd (Test)').id;
  // ---- 4. The owner's first login: Today shows the first step, no student yet, no account manager named yet ----
  const owner = await login('himalstudy', OWNER_PW);
  const me = (await owner('GET', '/api/agent/me')).json;
  assert.deepStrictEqual([me.owner, me.agent.name], [true, 'Himal Study Link Pvt Ltd (Test)']);
  let day0 = (await owner('GET', '/api/today')).json;
  assert.strictEqual(day0.waitingOnYou.total, 0, 'no students yet: Today shows Add student as the first step');
  assert.deepStrictEqual(day0.closingSoon, []);
  // ---- 5. The owner adds a team member, who logs in with the temporary password and chooses their own ----
  const added = await owner('POST', '/api/agent/team', { name: 'Sita Karki', username: 'sitahimal', email: '' });
  assert.strictEqual(added.status, 200, added.text);
  assert.ok(added.json.temporaryPassword, 'no email: the temporary password is shown to the owner');
  assert.ok(added.json.team.some((p) => p.username === 'sitahimal' && !p.owner), 'the username the page shows beside it (fix 2)');
  const member = browser();
  const first = await member('POST', '/api/login', { username: 'sitahimal', password: added.json.temporaryPassword });
  assert.strictEqual(first.json.stage, 'new-password');
  assert.strictEqual((await member('POST', '/api/login/new-password', { password: MEMBER_PW })).status, 200);
  assert.strictEqual((await member('GET', '/api/agent/me')).json.owner, false);
  assert.strictEqual((await member('GET', '/api/agent/earnings')).status, 403, 'a member never sees the money');
  // ---- 6. The member adds a student: details only, at Inquiry; NIEC gets a task ----
  const add = await member('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Anisha', 'LAST NAME': 'Gurung', EMAIL: 'anisha.gurung@example.org', 'CONTACT NUMBER': '9800011177' } });
  assert.strictEqual(add.status, 200, add.text);
  const id = add.json.id;
  const rowOf = async (call) => (await call('GET', '/api/data')).json.sheets.flatMap((s) => s.rows).find((r) => r._id === id);
  assert.strictEqual((await rowOf(owner))[S], 'Inquiry', 'the owner sees the member\'s student on All Students');
  let card = (await member('GET', `/api/cards/${id}`)).json;
  assert.deepStrictEqual([card.agentSteps.added, card.agentSteps.shortlisted, card.agentSteps.requested], [true, false, false]);
  assert.strictEqual(card.agentSteps.docsNeeded, 6); // answer 80 (master): English test and MOI are one document
  // ---- 7. Find course and Shortlist (two courses) ----
  // Two courses whose pages carry apply-by dates in the next 21 days (Universities' demo data), as the agent finds them.
  for (const [university, course] of [['University of Hertfordshire', 'MSc Data Science'], ['University of Surrey', 'MSc Business Analytics']]) {
    assert.strictEqual((await member('POST', `/api/cards/${id}/options`, { university, course, intake: 'January 2027' })).status, 200);
  }
  card = (await member('GET', `/api/cards/${id}`)).json;
  assert.strictEqual(card.agentSteps.shortlisted, true);
  assert.strictEqual(card.agentSteps.waiting.length, 2);
  // ---- 8. The documents (every required type of the Application tab) ----
  const types = ['academics', 'passport', 'english-test-report', 'curriculum-vitae', 'letter-of-recommendation', 'statement-of-purpose']; // answer 80 (master): no Medium Of Instruction of its own
  for (const k of types) assert.strictEqual((await member('POST', `/api/cards/${id}/files/${k}?ext=.pdf&slot=1&confirm=1`, undefined, PDF)).status, 200, k);
  card = (await member('GET', `/api/cards/${id}`)).json;
  assert.deepStrictEqual([card.agentSteps.documents, card.agentSteps.docsSent], [true, 6]);
  assert.strictEqual((await member('GET', '/api/today')).json.waitingOnYou.count, 0, 'nothing waits on the agent now');
  // ---- 9. Request application submission: refused unconfirmed (answer 8), then one task to NIEC ----
  const ids = card.agentSteps.waiting.map((w) => w.id);
  assert.strictEqual((await member('POST', `/api/agent/students/${id}/apply`, { options: ids })).status, 400);
  assert.strictEqual((await member('POST', `/api/agent/students/${id}/apply`, { options: ids, confirmed: true, note: 'She prefers Data Science.' })).status, 200);
  card = (await member('GET', `/api/cards/${id}`)).json;
  assert.strictEqual(card.agentSteps.requested, true);
  const given = (await owner('GET', '/api/tasks')).json.tasks.find((x) => x.given && /Please submit the application for:/.test(x.text));
  assert.ok(given, 'the request is on the owner\'s Today too, under Assigned by you');
  // Closing soon lists both courses while neither is submitted.
  const before = (await owner('GET', '/api/today')).json.closingSoon.filter((c) => c.id === id).map((c) => c.course);
  assert.deepStrictEqual(before.sort(), ['MSc Business Analytics', 'MSc Data Science'], 'both shortlisted courses close soon');
  // ---- 10. NIEC applies for the first course and saves the offer ----
  const niecCard = (await admin('GET', `/api/cards/${id}`)).json.card;
  const req = niecCard.tasks.find((x) => /Please submit the application for:/.test(x.text));
  assert.ok(req.text.startsWith('Request from the agent Himal Study Link Pvt Ltd (Test): '), 'NIEC reads who asked');
  const opt = niecCard.options.find((o) => o.course === 'MSc Data Science');
  const t0 = today();
  assert.strictEqual((await asha('POST', `/api/cards/${id}/options/${opt.id}`, { applied: dayBefore(t0) })).status, 200);
  assert.strictEqual((await admin('POST', `/api/cards/${id}/tasks/${req.id}`, { done: true, finish: { note: 'Submitted.' } })).status, 200);
  // Fix 7: the submitted course is no longer "closing soon" (its apply-by date is met); the other one may still be.
  const after = (await owner('GET', '/api/today')).json.closingSoon.filter((c) => c.id === id).map((c) => c.course);
  assert.deepStrictEqual(after, ['MSc Business Analytics'], 'a submitted course is not listed; the one still to submit is');
  assert.strictEqual((await asha('POST', `/api/cards/${id}/options/${opt.id}`, { offer: t0, offerType: 'Conditional' })).status, 200);
  // What the agent sees: the bell (each event with its day), the card's application line and its steps.
  let bell = (await member('GET', '/api/tasks')).json.notices;
  const sub = bell.find((n) => n.event === 'applied');
  const off = bell.find((n) => n.event === 'offer');
  assert.deepStrictEqual([sub.at, off.at], [dayBefore(t0), t0], 'day-only events: the bell tells them by their day (fix 8)');
  assert.match(off.title, /^Offer received \(conditional\): MSc Data Science at University of Hertfordshire$/);
  card = (await member('GET', `/api/cards/${id}`)).json;
  const app = card.card.options.find((o) => o.course === 'MSc Data Science');
  assert.deepStrictEqual([app.applied, app.offer], [dayBefore(t0), t0]);
  assert.ok(!('partner' in app) || !app.partner, 'never the University Partner');
  assert.deepStrictEqual([card.steps.paid, card.steps.cas, card.steps.visa], [false, false, false], 'nothing past the offer yet');
  // ---- 11. NIEC moves the stage and saves the payment, then the CAS: a stage alone ticks nothing (decision 2) ----
  const stage = async (s) => {
    const wb = (await admin('GET', '/api/data')).json;
    const r = await admin('POST', '/api/data', { baseRevision: wb.revision, activeSheetId: wb.activeSheetId, sheets: wb.sheets.map((sh) => ({ ...sh, rows: sh.rows.map((x) => (x._id === id ? { ...x, [S]: s } : x)) })) });
    assert.strictEqual(r.status, 200, `${s}: ${r.text}`);
  };
  const save = async (fields) => { const r = await admin('POST', `/api/cards/${id}/sheet`, { fields, confirmed: true }); assert.strictEqual(r.status, 200, r.text); };
  await stage('Application Stage');
  await stage('Payment Stage');
  card = (await member('GET', `/api/cards/${id}`)).json;
  assert.strictEqual(card.steps.paid, false, 'Payment Stage is not a payment');
  await save({ 'PAYMENT DATE': t0 });
  card = (await member('GET', `/api/cards/${id}`)).json;
  assert.strictEqual(card.steps.paid, true);
  assert.ok(!JSON.stringify(card).includes('PAYMENT DATE":"' + t0), 'never the payment day');
  await stage('CAS Stage');
  await save({ 'CAS REQUESTED DATE': t0 });
  await save({ 'CAS RECEIVED DATE': t0 });
  card = (await member('GET', `/api/cards/${id}`)).json;
  assert.deepStrictEqual([card.steps.cas, card.steps.visa], [true, false]);
  bell = (await member('GET', '/api/tasks')).json.notices;
  assert.ok(bell.some((n) => n.event === 'paid' && n.at === '') && bell.some((n) => n.event === 'cas' && n.at === ''), 'payment and CAS: that they happened, never the day');
  const dash = (await owner('GET', '/api/my-dashboard')).json;
  assert.ok(!/University Partner|commission/i.test(JSON.stringify(dash)), 'the Dashboard holds no partner or commission');
  // ---- 12. A mock interview: the student is open to book ----
  const book = await member('GET', '/api/agent/booking');
  assert.strictEqual(book.status, 200);
  assert.ok(book.json.students.some((s) => s.id === id), 'the student is in the Booking list');
  // ---- 13. The visa ----
  await stage('Visa Lodge');
  await save({ 'VISA LODGE DATE': t0 });
  await save({ 'VISA RECEIVED DATE': t0 });
  await stage('Visa Issued');
  card = (await owner('GET', `/api/cards/${id}`)).json;
  assert.strictEqual(card.steps.visa, true);
  assert.match(card.agentSteps.ended, /visa is received/i);
  assert.strictEqual(card.can.owner, true, 'the owner\'s card: the link to Your earnings (fix 9)');
  assert.ok((await member('GET', '/api/tasks')).json.notices.some((n) => n.event === 'visa'));
  assert.strictEqual((await rowOf(member))[S], 'Visa Issued');
  // ---- 14. Your earnings: the student with the visa, the amount NIEC enters, a payment request with its invoice ----
  let earn = (await owner('GET', '/api/agent/earnings')).json;
  assert.deepStrictEqual(earn.students.map((s) => [s.id, s.status]), [[id, 'Expected']]);
  assert.strictEqual((await admin('POST', `/api/agents/${agentId}/payments/earned`, { studentId: id, amount: '1988.40', currency: 'GBP' })).status, 200);
  earn = (await owner('GET', '/api/agent/earnings')).json;
  assert.deepStrictEqual([earn.students[0].amount, earn.students[0].status], [1988.4, 'Confirmed by NIEC']);
  const q = new URLSearchParams({ amount: '1988.40', currency: 'GBP', student: id, note: 'For Anisha Gurung', name: 'INV-HSL-1.pdf' });
  assert.strictEqual((await member('POST', `/api/agent/payment-requests?${q}`, undefined, PDF)).status, 403, 'the owner asks, not a member');
  const asked = await owner('POST', `/api/agent/payment-requests?${q}`, undefined, PDF);
  assert.strictEqual(asked.status, 200, asked.text);
  earn = asked.json.earnings;
  assert.strictEqual(earn.students[0].status, 'Requested');
  assert.strictEqual(earn.students[0].request.decidedAt, '', 'waiting: no answer day yet');
  // ---- 15. Admin pays and marks the request Paid; the agent's statement ----
  const rid = earn.requests[0].id;
  assert.strictEqual((await admin('POST', `/api/agents/${agentId}/payments/paid`, { date: t0, amount: '1988.40', currency: 'GBP', studentId: id, note: 'Bank transfer (test)' })).status, 200);
  assert.strictEqual((await admin('POST', `/api/agents/${agentId}/payments/requests/${rid}`, { status: 'Paid', note: 'Paid today.' })).status, 200);
  earn = (await owner('GET', '/api/agent/earnings')).json;
  assert.strictEqual(earn.students[0].status, 'Paid');
  assert.ok(earn.students[0].request.decidedAt, 'the row knows when NIEC answered, so it never reads "waiting on NIEC" (fix 10)');
  assert.deepStrictEqual(earn.balance.GBP, { earned: 1988.4, paid: 1988.4, balance: 0 });
  assert.deepStrictEqual([earn.paid.length, earn.requests[0].status, earn.requests[0].answer], [1, 'Paid', 'Paid today.']);
  assert.ok((await owner('GET', '/api/tasks')).json.notices.some((n) => n.event === 'payment-request' && /paid/.test(n.title)), 'the owner\'s bell hears the answer');
  assert.ok(!(await member('GET', '/api/tasks')).json.notices.some((n) => n.event === 'payment-request'), 'a member never does');
  // Nothing of NIEC's own reaches the agent at any step: no partner, NIEC's rate or the share.
  const everything = JSON.stringify([await owner('GET', `/api/cards/${id}`), await owner('GET', '/api/agent/earnings'), await owner('GET', '/api/data'), await owner('GET', '/api/tasks')].map((r) => r.json));
  assert.ok(!/"UNIVERSITY PARTNER"\s*:\s*"[^"]+"|"share"\s*:\s*\d/.test(everything), 'no University Partner or commission share');
});

// ---- the fixes on the pages (each fails before its fix) ----
test('round 12 fix 2: My team shows the username and where to log in beside the temporary password, with Copy', () => {
  const src = read('agent-page.js');
  assert.match(src, /Login details for <b>\$\{esc\(temp\.who\)\}<\/b>/);
  assert.match(src, /<dt>Username<\/dt><dd><code>\$\{esc\(temp\.username/);
  assert.match(src, /<dt>Log in at<\/dt>/);
  assert.match(src, /id="agTCopy">Copy the login details</);
  assert.match(src, /username: made \? made\.username : username/, 'the username as the server saved it');
  assert.match(src, /\{ who: p\.name, username: p\.username, password: out\.temporaryPassword \}/, 'a new temporary password names the username too');
});

test('round 12 fix 3: the Universities tray shows an agent\'s next step as a visible button', () => {
  const src = read('fact-finder.js');
  assert.match(src, /list\.length && state\.agent \? el\('a', 'sl-tray-next', 'Back to the card: Request application submission'\)/);
  assert.match(src, /next\.href = `\/student\?id=\$\{sid\}#application`/);
  assert.match(src, /head\.append\(who, next \|\| '', menu \|\| ''\)/);
  const css = read('universities-green.css');
  assert.match(css, /\.sl-tray-head \{ flex-wrap: nowrap !important; \}/, 'the ⋯ stays on the line');
  assert.match(css, /\.sl-tray-next \{[^}]*background: #14532d !important/);
});

test('round 12 fixes 4, 5, 6, 9 and 11: the agent\'s card says one count, what happens next and where the visa leads', () => {
  const src = read('student-page.js');
  // 4: one count, as the steps.
  assert.match(src, /data\.can\.agent && up \? `\$\{need\.filter\(\(t\) => docOf\(t\.key\)\)\.length\} of \$\{need\.length\} sent`/);
  // 5: after the request.
  assert.match(src, /\(data\.agentSteps \|\| \{\}\)\.requested \? 'No application submitted yet\. NIEC has your request \(see Tasks\); each application shows here once NIEC submits it\.'/);
  // 6: NIEC's part, ticked by saved events only, the next one named.
  assert.match(src, /if \(st\.requested\) box2\.append\(niecSteps\(\)\);/);
  assert.match(src, /\['Application submitted', opts\.some\(\(o\) => o\.applied\) \|\| opts\.some\(\(o\) => o\.offer\)/);
  assert.match(src, /\['Payment made', Boolean\(st\.paid\)/);
  assert.match(src, /\['CAS issued', Boolean\(st\.cas\)/);
  assert.match(src, /\['Visa received', Boolean\(st\.visa\)/);
  assert.match(src, /el\('p', 'sc-agent-niec-next', `Next: \$\{next\}`\)/);
  assert.ok(!/niecSteps[\s\S]{0,1600}(STATUS|stage)/.test(src.slice(src.indexOf('function niecSteps'), src.indexOf('function niecSteps') + 1600)), 'never read from the stage (decision 2)');
  assert.match(read('simple-card.css'), /\.sc-agent-niec-next \{/);
  // 9: the visa leads the owner to Your earnings.
  assert.match(src, /data\.can\.owner && data\.steps && data\.steps\.visa[\s\S]{0,200}'\/agent\/commission#agEarn'[\s\S]{0,60}'See Your earnings'/);
  // 11: gaps past the Application Stage, and an optional detail.
  assert.match(src, /\$\{agentDocsDue\(\) \? 'to send' : 'not on file'\}/);
  assert.match(src, /if \(data\.can\.agent\) \{ dd\.classList\.add\('is-none', 'is-ask'\); dd\.textContent = missing \? 'Not given yet' : 'Not given yet \(optional\)'; return; \}/);
});

test('round 12 fix 8: the bell tells a day-only event by its day', () => {
  const src = read('today-page.js');
  const at = src.indexOf('const ago = (iso) => {');
  const body = src.slice(at, at + 1500);
  assert.match(body, /\/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\/\.test\(String\(iso \|\| ''\)\)/);
  assert.match(body, /return 'Today';/);
  assert.match(body, /return 'Yesterday';/);
  assert.ok(body.indexOf("return 'Today'") < body.indexOf('} h ago`'), 'before the hours are counted');
});

test('round 12 fixes 9 and 10: Commission\'s Your earnings button, pence in full, an answered request is never "waiting"', () => {
  const src = read('agent-sic-page.js');
  assert.match(src, /go\.href = `\$\{location\.pathname\}#agEarn`;[\s\S]{0,80}go\.textContent = 'Your earnings';/);
  // Run the page's own statement drawing on a made-up answer.
  const window = {};
  vm.runInNewContext(src, { window, document: { readyState: 'complete', getElementById: () => null, createElement: () => ({}) }, location: { hash: '' }, console, URLSearchParams });
  const html = window.AgentSic.earningsHtml({
    totals: { GBP: { confirmed: 1988.4, requested: 0, paid: 1988.4, balance: 0 }, NPR: { confirmed: 1200, requested: 0, paid: 0, balance: 1200 } },
    students: [{ id: 'row-1', name: 'Made Up Student', university: 'University of West London', intake: 'Jan Intake 2027', rate: '12% of the tuition fee', amount: 1988.4, currency: 'GBP', status: 'Paid', request: { id: 'aaaaaaaaaaaa', amount: 1988.4, currency: 'GBP', status: 'Paid', at: '2026-12-11T02:00:00.000Z', answer: 'Paid today.' } }],
    paid: [], requests: [],
  });
  assert.ok(html.includes('£1,988.40'), 'pence in full');
  assert.ok(!html.includes('£1,988.4<') && !html.includes('£1,988.4 '), 'never £1,988.4');
  assert.ok(html.includes('Rs 1,200<'), 'a whole amount stays whole');
  assert.ok(!/waiting on NIEC/.test(html), 'a Paid request never reads "waiting on NIEC"');
  assert.match(read('agent-sic.js'), /decidedAt: r\.decidedAt \|\| ''/);
});

test('round 12 fix 12: the registration\'s Thank you names the username and what the login page says meanwhile', () => {
  const src = read('agent-register.js');
  assert.match(src, /Your username: <b>\$\{String\(data\.username/);
  assert.match(src, /Until NIEC approves the registration, the login page tells you it is still waiting\./);
});
