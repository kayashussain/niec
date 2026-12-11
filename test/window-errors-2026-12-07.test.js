// The error states of the windows outside the student card (the error-states review of 7 Dec 2026, night 3, C): Users, Partners,
// Events and marketing, Bookings, Today's task windows, Interview guidelines and Universities, tried empty, wrong, twice, logged out
// and with the server stopped. The faults found, held here:
//   1 The browser's own check (a required box, an email) showed Chrome's yellow bubble; it is now a short red line under each box.
//   2 A window's red line at its foot was covered by the row of buttons (stuck 24px too high): Add a partner cut it in half, and on
//     New event or campaign Save seemed to do nothing. Each required box is now also marked on its own.
//   3 Partners: a link, CC or commission link that was not one was dropped while the rest saved ("Saved, but..." or nothing at all);
//     such a save is refused whole, the box named. A contact email or phone that is not one is refused too.
//   4 The same event saved twice counted its cost and students twice: it is refused.
//   5 Bookings: a slot with a time cleared was dropped without a word on Save; it is marked and nothing is sent.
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
const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t) {
  const root = tempDir('niec-window-errors-', t);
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
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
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


test('the server: Partners refuse a save whole that would have dropped a box without a word', { timeout: 120000 }, async (t) => {
  const { client, dir } = await demoServer(t);
  const owner = await client('owner');
  const list = (await owner('GET', '/api/b2b')).json.partners;
  const p = list[0];
  const before = fs.readFileSync(path.join(dir, 'b2b-partners.json'), 'utf8');
  const base = { name: p.name, status: p.status, city: 'Made-up City', contacts: [], commissions: [] };
  for (const [what, extra, words] of [
    ['a portal box that is neither a link nor an email', { apply: 'not a link' }, /portal link or email/],
    ['a CC that is not an email', { apply: 'made.up@example.com', applyCc: 'nobody' }, /CC/],
    ['a contact email that is not one', { contacts: [{ name: 'Made Up', email: 'made@' }] }, /contact email/],
    ['a contact phone with no number', { contacts: [{ name: 'Made Up', phone: 'NA' }] }, /contact phone/],
    ['a commission link without https', { commissions: [{ intake: 'Jan Intake 2027', link: 'www.example.com/list' }] }, /commission link/],
  ]) {
    const r = await owner('POST', `/api/b2b/${p.id}`, { ...base, ...extra });
    assert.strictEqual(r.status, 400, `${what}: ${r.text}`);
    assert.match(r.json.error, words);
    assert.match(r.json.error, /Nothing was saved/);
  }
  assert.strictEqual(fs.readFileSync(path.join(dir, 'b2b-partners.json'), 'utf8'), before, 'nothing written, not even the city');
  const ok = await owner('POST', `/api/b2b/${p.id}`, { ...base, apply: 'portal.example.com', contacts: [{ name: 'Made Up', email: 'made.up@example.com', phone: '+44 (0)20 1234 5678' }], commissions: [{ intake: 'Jan Intake 2027', link: 'https://example.com/list' }] });
  assert.strictEqual(ok.status, 200, ok.text);
  assert.strictEqual(ok.json.city, 'Made-up City');
});

test('the server: the same event saved twice is refused; changing it is not', { timeout: 120000 }, async (t) => {
  const { client } = await demoServer(t);
  const owner = await client('owner');
  const e = { name: 'Made-up Fair', date: '2026-12-20', channel: 'Our office', place: 'Made-up Hall', cost: '1000' };
  const first = await owner('POST', '/api/planning/events', e);
  assert.strictEqual(first.status, 200, first.text);
  const again = await owner('POST', '/api/planning/events', { ...e, name: '  made-up   FAIR ' });
  assert.strictEqual(again.status, 400, again.text);
  assert.match(again.json.error, /already in the list/);
  const id = first.json.entry.id;
  const edit = await owner('POST', '/api/planning/events', { ...e, id, note: 'Changed' });
  assert.strictEqual(edit.status, 200, `the event itself saves again: ${edit.text}`);
  assert.strictEqual((await owner('POST', '/api/planning/events', { ...e, date: '2026-12-21' })).status, 200, 'another day is another event');
});

test('the page: mistakes are short red lines under their boxes, never the browser\'s bubble or a line hidden under the buttons', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base } = await demoServer(t);
  const login = async (username) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: PASSWORD } })).ok());
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
    const posts = [];
    page.on('request', (r) => { if (r.method() === 'POST' && !/presence|seen|security|log/.test(r.url())) posts.push(r.url()); });
    return { ctx, page, errors, posts };
  };
  const lines = (page, scope) => page.locator(`${scope} .ui-field-error`).allTextContents();

  // Users, Add a person: empty and a wrong email, the browser's own check shown in the canvas words.
  const { page, errors, posts } = await login('owner');
  await page.goto('/users');
  await page.locator('#addOpen').click();
  await page.locator('#addForm button[type="submit"]').click();
  assert.deepStrictEqual(await lines(page, '#addForm'), ['Please fill this in.', 'Please fill this in.']);
  await page.fill('#addName', 'Made Up'); await page.fill('#addUsername', 'madeup'); await page.fill('#addEmail', 'made@');
  await page.locator('#addForm button[type="submit"]').click();
  assert.match((await lines(page, '#addForm')).join(' '), /email address does not look right/);
  // A name another person has: the line is under the name box.
  await page.fill('#addEmail', ''); await page.fill('#addName', 'Asha Demo'); await page.locator('#addAccess input[type="checkbox"]').first().check();
  await page.locator('#addForm button[type="submit"]').click();
  await page.locator('#addForm .ui-field-error').first().waitFor();
  assert.match((await lines(page, '#addForm')).join(' '), /already has the name "Asha Demo"/);
  assert.strictEqual(await page.locator('#addName').getAttribute('aria-invalid'), 'true');

  // Events, New event or campaign: every empty required box marked at once, nothing sent; a server refusal is in sight, above the
  // buttons (the row of buttons covered it before).
  await page.goto('/events');
  await page.locator('#add').click();
  const win = page.locator('dialog[open]');
  const sent = posts.length;
  await win.getByRole('button', { name: 'Save' }).click();
  assert.deepStrictEqual(await lines(page, 'dialog[open]'), ['Write the name.', 'Choose where it ran.', 'Choose the day it started.']);
  assert.strictEqual(posts.length, sent, 'nothing sent');
  await win.locator('input').first().fill('Made-up Fair'); await win.locator('select').first().selectOption({ index: 1 });
  await win.locator('input[type="date"]').first().fill('2026-12-20');
  await win.getByRole('button', { name: 'Save' }).click();
  await win.waitFor({ state: 'detached' });
  // A new event opens once saved (fresh eyes, 8 Dec 2026): back to the list for the second try.
  await page.locator('button:has-text("Upload the inquiry list")').waitFor();
  await page.goto('/events');
  await page.locator('#add').click();
  await win.locator('input').first().fill('Made-up Fair'); await win.locator('select').first().selectOption({ index: 1 });
  await win.locator('input[type="date"]').first().fill('2026-12-20');
  await win.getByRole('button', { name: 'Save' }).click();
  const msg = win.locator('.p-msg.error');
  await msg.waitFor();
  assert.match(await msg.textContent(), /already in the list/);
  const box = await page.evaluate(() => { const m = document.querySelector('dialog[open] .p-msg').getBoundingClientRect(); const f = document.querySelector('dialog[open] .p-dialog-foot').getBoundingClientRect(); return { msgBottom: m.bottom, footTop: f.top }; });
  assert.ok(box.msgBottom <= box.footTop + 0.5, `the message is above the buttons, not under them: ${JSON.stringify(box)}`);
  await page.keyboard.press('Escape');

  // Partners, Edit: a portal box that is no link is marked and nothing is sent.
  // Answer 87 (design B): the list's rows have no Edit (a row opens the partner's own page, each part with its own Edit); the whole
  // form opens for a partner just added, in the same place.
  await page.goto('/b2b-partners');
  await page.locator('#addBtn').click();
  await page.locator('dialog[open] input').fill('Madeup Form Partner');
  await page.locator('dialog[open] button', { hasText: /^Add$/ }).click();
  await page.waitForSelector('#editor .p-field:has-text("Portal link or email") input');
  const apply = page.locator('#editor .p-field', { hasText: 'Portal link or email' }).locator('input').first();
  await apply.fill('not a link');
  const before = posts.length;
  await page.locator('#editor button', { hasText: /^Save$/ }).click();
  assert.match((await lines(page, '#editor')).join(' '), /web address/);
  assert.strictEqual(posts.length, before, 'nothing sent');
  assert.deepStrictEqual(errors, []);

  // Bookings, Available slots: a slot whose time was cleared is marked, not dropped on Save.
  const mock = await login('bikram');
  await mock.page.goto('/bookings');
  await mock.page.locator('dialog[open]').evaluateAll((ds) => ds.forEach((d) => d.close()));
  await mock.page.getByRole('tab', { name: 'Available slots' }).click();
  await mock.page.getByRole('button', { name: /^Add a slot on/ }).first().click();
  const times = mock.page.locator('.mt-slot input[type="time"]');
  await times.first().fill('');
  const was = mock.posts.length;
  await mock.page.locator('.mt-week button', { hasText: /^Save$/ }).click();
  assert.deepStrictEqual(await lines(mock.page, '.mt-week'), ['Choose a start and an end, or remove this slot.']);
  assert.strictEqual(mock.posts.length, was, 'nothing sent');
  assert.deepStrictEqual(mock.errors, []);
});
