// Fresh eyes on everyday work (night review of 8 Dec 2026): a new staff member did each team's most common jobs in the demo and
// counted the clicks. The small frictions fixed then, held here with the real server and the real pages in Chromium (skipped where
// Playwright or its browser is not installed). No workflow, layout or stored data changed. Made-up students and accounts only.
//   1 A phone number typed as a phone shows it ("+977 980-0010188") finds the student: the quick search, All Students, Follow-up.
//   2 All Students: a search that finds nobody in this intake names the other intakes where the student is; a click opens that intake.
//   3 The card's Next step "Record the offer" opens the offer window at once when the one application is only on All Students.
//   4 Add student: the "Student saved" message has "Open card" (nothing opens by itself).
//   5 Mark as done on a mock's feedback: Joined puts the cursor in Feedback, Did not join in the note.
//   6 Follow-up: a search with nobody on this tab says on which tab the student is, with "Show <tab>"; the number calls through the
//     person's phone as the card's Call does.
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
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

test('the code: phone numbers are matched by their digits, without +977, in the three searches', () => {
  const api = fs.readFileSync(path.join(ROOT, 'student-details/portal-api.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'student-details/app.js'), 'utf8');
  const fu = fs.readFileSync(path.join(ROOT, 'student-details/followup-page.js'), 'utf8');
  [api, app, fu].forEach((src) => assert.match(src, /phoneKey = \(v\) => String\(v \|\| ''\)\.replace\(\/\\D\/g, ''\)\.replace\(\/\^977\(\?=\\d\{10\}\$\)\/, ''\)/));
  const phoneKey = (v) => String(v || '').replace(/\D/g, '').replace(/^977(?=\d{10}$)/, '');
  assert.strictEqual(phoneKey('+977 980-0010188'), '9800010188');
  assert.strictEqual(phoneKey('9800010188'), '9800010188');
  assert.strictEqual(phoneKey('977'), '977', 'a short number is kept as typed');
});

async function demoServer(t) {
  const root = tempDir('niec-fresh-eyes-', t);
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
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']), person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  return { base, demo };
}

test('in the browser: the everyday frictions found with fresh eyes stay fixed', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, demo } = await demoServer(t);
  const login = async (username) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: PASSWORD } })).ok(), `${username} logs in`);
    return ctx;
  };
  const sheets = demo.workbook.sheets;
  const newest = sheets[sheets.length - 1];
  const rowOf = (id) => sheets.flatMap((s) => s.rows).find((r) => r._id === id);

  // 1 and 2, as the Application Team.
  const asha = await login('asha');
  const withPhone = newest.rows.find((r) => /^98\d{8}$/.test(String(r['CONTACT NUMBER'] || '')) && r['APPLICATION STATUS'] === 'Application Stage');
  const typed = `+977 ${withPhone['CONTACT NUMBER'].slice(0, 3)}-${withPhone['CONTACT NUMBER'].slice(3)}`;
  const found = await (await asha.request.get('/api/students/search?wide=1&q=' + encodeURIComponent(typed))).json();
  assert.ok(found.students.some((s) => s.id === withPhone._id), `the quick search finds ${typed}`);
  const page = await asha.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/students');
  await page.waitForSelector('#sheet tbody tr[data-row-idx]');
  await page.fill('#search', typed);
  await page.waitForFunction(() => document.querySelectorAll('#sheet tbody tr[data-row-idx]').length === 1);
  // A student of an older intake, searched on the newest one.
  const older = sheets.slice(0, -1).flatMap((s) => s.rows.map((r) => ({ r, s }))).find(({ r }) => {
    const n = `${r['FIRST NAME'] || ''} ${r['LAST NAME'] || ''}`.trim();
    return r['FIRST NAME'] && r['LAST NAME'] && !newest.rows.some((x) => `${x['FIRST NAME'] || ''} ${x['LAST NAME'] || ''}`.trim() === n);
  });
  const name = `${older.r['FIRST NAME']} ${older.r['LAST NAME']}`;
  await page.fill('#search', name);
  await page.waitForSelector('.sheet-elsewhere-row', { timeout: 10000 });
  const offered = await page.$$eval('.sheet-elsewhere-row', (bs) => bs.map((b) => b.textContent));
  assert.ok(offered.some((x) => x.includes(name) && x.includes(older.s.name)), `the other intake is named: ${offered.join(' | ')}`);
  await page.click(`.sheet-elsewhere-row:has-text("${older.s.name}")`);
  await page.waitForFunction(() => document.querySelectorAll('#sheet tbody tr[data-row-idx]').length >= 1);
  assert.strictEqual(await page.inputValue('#search'), name, 'the search is kept');
  assert.match(await page.textContent('body'), new RegExp(older.s.name), 'the intake is the student\'s');

  // 3: one application, only on All Students, waiting for its answer.
  const iso = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(String(v || ''));
  const waiting = newest.rows.find((r) => r['APPLICATION STATUS'] === 'Application Stage' && r['UNIVERSITY NAME'] && iso(r['APPLICATION SUBMISSION DATE']) && !r['OFFER RECEIVED DATE']
    && !((demo.cards[r._id] || {}).options || []).length);
  assert.ok(waiting, 'the demo has a student with the application only on All Students');
  await page.goto(`/student?id=${waiting._id}`);
  await page.waitForSelector('.sc-next button');
  assert.strictEqual((await page.textContent('.sc-next button')).trim(), 'Record offer');
  await page.click('.sc-next button');
  await page.waitForSelector('dialog[open]');
  assert.match(await page.textContent('dialog[open]'), new RegExp(String(rowOf(waiting._id)['UNIVERSITY NAME']).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(await page.textContent('dialog[open]'), /Update on the application/);
  await page.click('dialog[open] button:has-text("Cancel")');
  assert.deepStrictEqual(errors, [], 'no script error (Application Team)');

  // 4: a branch adds a walk-in student; the message offers the card.
  const branch = await (await login('chitwan')).newPage();
  await branch.goto('/students');
  await branch.waitForSelector('button:has-text("Add student")');
  await branch.click('button:has-text("Add student")');
  await branch.waitForSelector('dialog[open] input');
  await branch.keyboard.type('Madeup'); await branch.keyboard.press('Tab'); await branch.keyboard.type('Walkin');
  await branch.keyboard.press('Tab'); await branch.keyboard.type('madeup.walkin@example.com');
  await branch.keyboard.press('Tab'); await branch.keyboard.type('9811100099');
  await branch.click('dialog[open] button:has-text("Save student")');
  await branch.waitForSelector('.ui-toast-action:has-text("Open card")', { timeout: 15000 });
  await branch.click('.ui-toast-action:has-text("Open card")');
  await branch.waitForSelector('.p-drawer iframe');

  // 5: the Mock Team's feedback task.
  const mock = await (await login('bikram')).newPage();
  await mock.goto('/today');
  const fbTask = mock.locator('text=/Write the feedback of/').first();
  await fbTask.waitFor();
  await fbTask.click();
  await mock.click('button:has-text("Mark as done")');
  await mock.waitForSelector('dialog[open] button:has-text("Joined")');
  await mock.click('dialog[open] button:has-text("Joined")');
  await mock.waitForFunction(() => document.activeElement && document.activeElement.tagName === 'TEXTAREA' && document.activeElement.closest('dialog[open]'));
  assert.match(await mock.evaluate(() => document.activeElement.closest('.p-field').textContent), /Feedback/);
  await mock.click('dialog[open] button:has-text("Did not join")');
  await mock.waitForFunction(() => /not join/.test((document.activeElement.closest('.p-field') || {}).textContent || ''));

  // 6: the Follow-up Team.
  const fu = await (await login('sunita')).newPage();
  await fu.goto('/students');
  await fu.waitForSelector('#views button');
  await fu.click('#views button:has-text("Stopped")');
  await fu.waitForSelector('.fu-row:not(.head) .fu-name');
  const stopped = (await fu.textContent('.fu-row:not(.head) .fu-name')).trim();
  await fu.click('#views button:has-text("Follow Up Pending")');
  await fu.fill('#find', stopped);
  await fu.waitForSelector('.fu-empty-go');
  assert.match(await fu.textContent('.fu-empty'), /Found on Stopped/);
  await fu.click('.fu-empty-go');
  await fu.waitForFunction((n) => [...document.querySelectorAll('.fu-row:not(.head) .fu-name')].some((x) => x.textContent.trim() === n), stopped);
  await fu.fill('#find', '');
  await fu.waitForSelector('.fu-phone a');
  await fu.evaluate(() => { window.__call = null; window.PhoneLink = { ...window.PhoneLink, call: (x) => { window.__call = x; } }; });
  await fu.click('.fu-phone a >> nth=0');
  const call = await fu.evaluate(() => window.__call);
  assert.ok(call && /^977\d{10}$/.test(call.number) && call.id, `the number rings through the person's phone: ${JSON.stringify(call)}`);
});
