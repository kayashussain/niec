// The rights and error review of 7 Dec 2026 (night 3, B): every role's rights checked both ways with real requests, and the error states
// of the windows (empty, wrong, too long, two logins, a login that ended, the server down). The faults found, held here:
//   1 A note or a task belongs to whoever wrote or gave it by their name: a second account with the same name removed and changed the
//     first one's notes and tasks. A name is now one account's only (Users refuses a second "Bikram Demo"), and nobody is named as
//     Student Recruit 360's own lines are.
//   2 Update (or Record offer) on an application that was only on All Students answered "That course is already in the list" at every
//     Save: the server had just kept that application in University options itself, then refused the same one again.
//   3 Two logins on one student: a card window saved over a detail someone else had changed while it was open, without a word. The
//     window now sends what it showed (`seen`), and such a save is refused whole, naming the detail and its new value.
//   4 The page: a login that ended while a window was open sent the page to the login at once and what was typed was lost; a server that
//     could not be reached said "Failed to fetch"; and a window's error message showed under the window (half hidden behind it).
// Made-up students and accounts only (scripts/demo-data.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t) {
  const root = tempDir('niec-rights-errors-', t);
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
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']), person('palpa', 'staff', ['palpa'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 160; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username, password = PASSWORD) => {
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
    const r = await call('POST', '/api/login', { username, password });
    assert.strictEqual(r.status, 200, `${username} logs in: ${r.text}`);
    return call;
  };
  const rows = demo.workbook.sheets[demo.workbook.sheets.length - 1].rows;
  return { base, dir, demo, rows, client };
}

test('the server: one name is one account\'s, so nobody removes or changes another person\'s notes and tasks by sharing their name', { timeout: 120000 }, async (t) => {
  const { client, rows } = await demoServer(t);
  const owner = await client('owner');
  const chief = await client('chief');
  const bikram = await client('bikram');
  // A second "Bikram Demo" (a branch person who happens to share the name) is refused, in any spelling of the spaces and capitals.
  for (const [who, c] of [['owner', owner], ['chief', chief]]) {
    const r = await c('POST', '/api/users', { username: `bikram-${who}`, name: '  bikram   DEMO ', role: 'staff', departments: ['chitwan'] });
    assert.strictEqual(r.status, 409, `${who}: ${r.text}`);
    assert.match(r.json.error, /bikram already has the name "Bikram Demo"/);
  }
  assert.strictEqual((await owner('POST', '/api/users', { username: 'sr360', name: 'Student Recruit 360 (automatic)', role: 'staff', departments: ['mock'] })).status, 409, 'nobody is named as the system\'s own lines');
  // Renaming someone to another person's name is refused too; renaming to a new name, or keeping one's own, is not.
  const list = (await owner('GET', '/api/users')).json;
  const asha = list.find((u) => u.username === 'asha');
  let r = await owner('POST', `/api/users/${asha.id}`, { action: 'update-person', name: 'Bikram Demo' });
  assert.strictEqual(r.status, 409, r.text);
  r = await owner('POST', `/api/users/${asha.id}`, { action: 'update-person', name: 'Asha Demo', email: 'asha@example.com' });
  assert.strictEqual(r.status, 200, `keeping one's own name: ${r.text}`);
  r = await owner('POST', '/api/users', { username: 'bikram2', name: 'Bikram Thapa', role: 'staff', departments: ['chitwan'] });
  assert.strictEqual(r.status, 200, `a name of their own is added: ${r.text}`);
  // Whoever wrote a note or gave a task still removes it; another team cannot (answer 61).
  const student = rows.find((x) => x[S] === 'Mock Stage' && x['STUDENT SOURCE'] === 'Chitwan Branch') || rows.find((x) => x[S] === 'Mock Stage');
  const n = await bikram('POST', `/api/cards/${student._id}/notes`, { text: 'A made-up note by Bikram' });
  const note = n.json.card.notes.find((x) => x.text === 'A made-up note by Bikram');
  const chitwan = await client('chitwan');
  if (student['STUDENT SOURCE'] === 'Chitwan Branch') assert.strictEqual((await chitwan('POST', `/api/cards/${student._id}/notes/${note.id}/delete`, {})).status, 403, 'the branch does not remove the Mock Team\'s note');
  assert.strictEqual((await bikram('POST', `/api/cards/${student._id}/notes/${note.id}/delete`, {})).status, 200, 'the writer removes it');
});

test('the server: Update on an application only on All Students saves, as one option (it answered "already in the list" every time)', { timeout: 120000 }, async (t) => {
  const { client, rows, demo } = await demoServer(t);
  const owner = await client('owner');
  const student = rows.find((x) => x['UNIVERSITY NAME'] && x['APPLICATION SUBMISSION DATE'] && !((demo.cards[x._id] || {}).options || []).length);
  assert.ok(student, 'a made-up student with an application only on All Students');
  const iso = (v) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(v)); return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : String(v); };
  // What the card's Update sends first (student-page.js updateApplication): the application as All Students has it.
  const made = await owner('POST', `/api/cards/${student._id}/options`, { university: student['UNIVERSITY NAME'], course: student['COURSE NAME'], applied: iso(student['APPLICATION SUBMISSION DATE']), offer: iso(student['OFFER RECEIVED DATE'] || '') });
  assert.strictEqual(made.status, 200, made.text);
  assert.ok(made.json.option && made.json.option.id, 'the option is answered, so the window goes on to save the update');
  assert.strictEqual(made.json.card.options.length, 1, 'one option, not two');
  const upd = await owner('POST', `/api/cards/${student._id}/options/${made.json.option.id}`, { university: student['UNIVERSITY NAME'], course: student['COURSE NAME'], applied: made.json.option.applied, offer: today(), offerType: 'Conditional' });
  assert.strictEqual(upd.status, 200, upd.text);
  assert.strictEqual(upd.json.card.options.find((o) => o.id === made.json.option.id).offerType, 'Conditional', 'the offer is recorded');
  // A different course at the same university is still a new option, and the very same one added twice by hand is still refused.
  const again = await owner('POST', `/api/cards/${student._id}/options`, { university: 'Made-up Other University', course: 'MSc Made-up' });
  assert.strictEqual(again.status, 200, again.text);
  assert.strictEqual((await owner('POST', `/api/cards/${student._id}/options`, { university: 'Made-up Other University', course: 'MSc Made-up' })).status, 409);
});

test('the server: two logins on one student: a window\'s save over a detail changed meanwhile is refused whole, naming it', { timeout: 120000 }, async (t) => {
  const { client, rows } = await demoServer(t);
  const owner = await client('owner');
  const chief = await client('chief');
  const asha = await client('asha');
  const student = rows.find((x) => x[S] === 'Payment Stage');
  const id = student._id;
  const card = async () => (await owner('GET', `/api/cards/${id}`)).json;
  const first = await card();
  const email0 = first.student.email;
  // The Manager changes the email while Admin's Edit profile is open.
  assert.strictEqual((await chief('POST', `/api/cards/${id}/sheet`, { fields: { EMAIL: 'chief.made.up@example.com' } })).status, 200);
  let r = await owner('POST', `/api/cards/${id}/sheet`, { fields: { EMAIL: 'owner.made.up@example.com', 'FIRST NAME': 'Changed' }, seen: { EMAIL: email0, 'FIRST NAME': student['FIRST NAME'] } });
  assert.strictEqual(r.status, 409, r.text);
  assert.match(r.json.error, /^Email was changed to "chief\.made\.up@example\.com" by someone else while this window was open\. Nothing was saved\./);
  let now = await card();
  assert.strictEqual(now.student.email, 'chief.made.up@example.com', 'the other person\'s value stays');
  assert.strictEqual(now.student.row['FIRST NAME'], student['FIRST NAME'], 'nothing of the refused save is written');
  // The same value typed by both is no clash; a detail nobody else changed saves as before; a save without `seen` (Undo) as before.
  assert.strictEqual((await owner('POST', `/api/cards/${id}/sheet`, { fields: { EMAIL: 'chief.made.up@example.com', 'FIRST NAME': 'Changed' }, seen: { EMAIL: email0, 'FIRST NAME': student['FIRST NAME'] } })).status, 200);
  // A day written another way is the same day: no clash. A Payment window's save (preview, then confirmed) with a day changed meanwhile is refused.
  assert.strictEqual((await chief('POST', `/api/cards/${id}/sheet`, { fields: { 'GROSS FEE': '15000' }, confirmed: true })).status, 200);
  r = await owner('POST', `/api/cards/${id}/sheet`, { fields: { 'GROSS FEE': '16000' }, seen: { 'GROSS FEE': '' }, preview: true });
  assert.strictEqual(r.status, 409, `the check before saving already says so: ${r.text}`);
  assert.match(r.json.error, /Tuition Fee|Gross Fee/i);
  assert.strictEqual((await owner('POST', `/api/cards/${id}/sheet`, { fields: { 'GROSS FEE': '16000' }, seen: { 'GROSS FEE': '15,000' }, preview: true })).status, 200, '15,000 is 15000');
  // The profile: a passport number someone else saved meanwhile is not overwritten, and Edit profile's first save (name, email, phone)
  // is refused too, so nothing is half saved.
  assert.strictEqual((await chief('POST', `/api/cards/${id}/profile`, { passportNo: 'PA1111111' })).status, 200);
  r = await owner('POST', `/api/cards/${id}/sheet`, { fields: { 'LAST NAME': 'Madeup' }, seen: { 'LAST NAME': student['LAST NAME'] }, seenProfile: { passportNo: '' }, profileNext: { passportNo: 'PA2222222' } });
  assert.strictEqual(r.status, 409, r.text);
  assert.match(r.json.error, /^Passport number was changed to "PA1111111"/);
  r = await owner('POST', `/api/cards/${id}/profile`, { passportNo: 'PA2222222', seen: { passportNo: '' } });
  assert.strictEqual(r.status, 409, r.text);
  now = await card();
  assert.strictEqual(now.card.profile.passportNo, 'PA1111111');
  assert.strictEqual(now.student.row['LAST NAME'], student['LAST NAME']);
  // An empty nationality is shown as Nepali in the window: no clash with it.
  assert.strictEqual((await owner('POST', `/api/cards/${id}/profile`, { address: 'Made-up Street 1', seen: { address: '' }, nationality: 'Nepali' })).status, 200);
  // Wrong formats say which detail and how, in the person's words: a letter typed into an amount is not read as a smaller amount.
  for (const [fields, words] of [[{ 'GROSS FEE': '1400o' }, /^Tuition Fee: type an amount in numbers\.$/], [{ 'GROSS FEE': '14000l' }, /^Tuition Fee: type an amount/],
    [{ 'PAYMENT DATE': '2026-13-45' }, /^Payment date \(1st installment\): choose a real date\.$/], [{ 'CONTACT NUMBER': 'abc' }, /phone number does not look right/], [{ EMAIL: 'nope' }, /email address does not look right/]]) {
    r = await owner('POST', `/api/cards/${id}/sheet`, { fields, preview: true });
    assert.strictEqual(r.status, 400, `${JSON.stringify(fields)}: ${r.text}`);
    assert.match(r.json.error, words);
  }
  for (const ok of ['14,000', '£14000', '14000 GBP', 'GBP 14000']) assert.strictEqual((await owner('POST', `/api/cards/${id}/sheet`, { fields: { 'GROSS FEE': ok }, preview: true })).status, 200, ok);
  // A team's window: the Application Team's Application details over a Student ID the Manager changed meanwhile.
  const app = rows.find((x) => x[S] === 'Application Stage');
  assert.strictEqual((await chief('POST', `/api/cards/${app._id}/sheet`, { fields: { 'STUDENT ID': 'MADEUP-1' } })).status, 200);
  r = await asha('POST', `/api/cards/${app._id}/sheet`, { fields: { 'STUDENT ID': 'MADEUP-2' }, seen: { 'STUDENT ID': app['STUDENT ID'] || '' } });
  assert.strictEqual(r.status, 409, r.text);
});

test('the server: every /api route posted to as each team never answers what only Admin and the Manager may do', { timeout: 240000 }, async (t) => {
  const { client } = await demoServer(t);
  // Every '/api/...' the server and its pages name (as the walk of test/v16-card-fix2.test.js reads them), less the ones that end the
  // session or start work.
  const sources = [path.join(ROOT, 'student-details'), path.join(ROOT, 'shared')].flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.js')).map((f) => path.join(d, f)));
  const named = new Set();
  sources.forEach((f) => {
    const code = fs.readFileSync(f, 'utf8');
    for (const m of code.matchAll(/['`](\/api\/[A-Za-z0-9_./-]*)/g)) named.add(m[1].replace(/\/+$/, ''));
    for (const m of code.matchAll(/\/\^\\\/api((?:\\\/[A-Za-z0-9_-]+)*)/g)) named.add(`/api${m[1].replace(/\\\//g, '/')}`);
  });
  const SKIP = /^\/api\/(logout|login|live|events$|presence|lock|unlock|restore|demo|sessions\/end-others|activity\/clear|my-mail\/(delete|signature\/delete)|course-watch\/(run|confirm)|data$|security)/;
  const routes = [...named].filter((p) => p !== '/api' && !SKIP.test(p)).sort();
  assert.ok(routes.length > 60, `the routes were read from the code (${routes.length})`);
  // What a team may be answered 200 to with an empty body: its own things only (its phone pairing, its read tasks, the duplicate check).
  const OWN = new Set(['/api/my-mail/phone', '/api/push/disconnect', '/api/push/pair-code', '/api/students/check', '/api/tasks/seen']);
  const owner = await client('owner');
  const chief = await client('chief');
  const adminAnswers = {};
  for (const p of routes) adminAnswers[p] = (await owner('POST', p, {})).status;
  const chiefDiffers = [];
  for (const p of routes) { const s = (await chief('POST', p, {})).status; if (s !== adminAnswers[p] && !(s < 500 && adminAnswers[p] < 500 && s !== 403 && adminAnswers[p] !== 403)) chiefDiffers.push(`${p}: Admin ${adminAnswers[p]}, Manager ${s}`); }
  assert.deepStrictEqual(chiefDiffers, [], 'the Manager is answered as Admin is (answer 35)');
  for (const who of ['asha', 'bikram', 'sunita', 'chitwan', 'palpa']) {
    const c = await client(who);
    const wrong = [];
    for (const p of routes) {
      const r = await c('POST', p, {});
      if (r.status >= 500) wrong.push(`${p}: ${r.status}`);
      if (r.status === 200 && !OWN.has(p)) wrong.push(`${p}: 200`);
    }
    assert.deepStrictEqual(wrong, [], `${who}: nothing of Admin's is done, and no server error`);
    assert.strictEqual((await c('GET', '/api/me')).status, 200, `${who} is still signed in`);
  }
});

test('the page: a login that ended keeps an open window with what was typed; the server down is said plainly; messages show over windows', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, rows, client } = await demoServer(t);
  const student = rows.find((x) => x[S] === 'Application Stage');
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'asha', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
  await page.goto(`/student?id=${student._id}`);
  await page.getByRole('button', { name: 'Edit profile' }).first().click();
  const win = page.locator('dialog[open]');
  await win.getByLabel(/Address/).fill('A made-up address typed before the login ended');
  // The server cannot be reached for a moment: the window stays, with plain words over it.
  await page.route('**/api/cards/**', (r) => (r.request().method() === 'POST' ? r.abort('connectionrefused') : r.continue()));
  await win.getByRole('button', { name: 'Save changes' }).click();
  const toast = page.locator('.ui-toast-text', { hasText: 'Could not reach Student Recruit 360' });
  await toast.waitFor();
  assert.strictEqual(await page.locator('.ui-toast-text', { hasText: 'Failed to fetch' }).count(), 0);
  // Over the window: the messages box is in the top layer (a popover shown after the window), at the top, not on the window's buttons.
  const box = await page.evaluate(() => { const b = document.querySelector('.ui-toasts'); return { popover: b.matches(':popover-open'), over: b.classList.contains('ui-toasts-over'), top: b.getBoundingClientRect().top }; });
  assert.deepStrictEqual([box.popover, box.over, box.top < 100], [true, true, true], JSON.stringify(box));
  await page.unroute('**/api/cards/**');
  // The login ends in another tab: the page stays, the window keeps what was typed and says what to do.
  const other = await ctx.newPage();
  await other.goto('/today');
  await other.evaluate(() => fetch('/api/logout', { method: 'POST' }));
  await other.close();
  await win.getByRole('button', { name: 'Save changes' }).click();
  await page.locator('.ui-toast-text', { hasText: 'Your login has ended' }).waitFor();
  assert.ok(page.url().includes('/student?id='), `still on the card: ${page.url()}`);
  assert.strictEqual(await win.getByLabel(/Address/).inputValue(), 'A made-up address typed before the login ended');
  // Logged in again (in another tab), Save goes through.
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'asha', password: PASSWORD } })).ok());
  await win.getByRole('button', { name: 'Save changes' }).click();
  await page.locator('dialog[open]').waitFor({ state: 'detached' }).catch(() => {});
  await wait(500);
  const owner = await client('owner');
  assert.strictEqual((await owner('GET', `/api/cards/${student._id}`)).json.card.profile.address, 'A made-up address typed before the login ended');
  // With no window open, an ended login goes to the login page as before.
  await ctx.request.post('/api/logout');
  await page.reload().catch(() => {});
  await page.waitForURL(/\/login/, { timeout: 15000 });
  assert.deepStrictEqual(errors, []);
});
