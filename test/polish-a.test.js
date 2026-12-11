// Fresh-eyes polish (account A, 10 Dec 2026): Today, the Dashboards. Each fault found in the demo at 1366 x 768, with what it was:
// 1. Today's search box emptied itself after each letter (the line that put the words back was inside a comment), so the list was
//    filtered by words nobody could see.
// 2. On Today's Missing details tab the four numbers went away and the tabs jumped up from under the pointer.
// 3. A surname such as KC or BK read "Kc" or "Bk" on Today, tasks and notifications.
// 4. A branch's Dashboard: the little bars under "J26 S26 J27" had no numbers anywhere; the "?" showed no focus ring.
// 5. Admin's Dashboard: "No fair comparison: dates missing in Jan 2026" in plain words; a sentence of the advice began in small letters.
// Skips its browser part where Playwright or its browser is not installed (as on a production server).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const { freePort } = require('./helpers/free-port');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* skipped below */ }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('polish: names keep KC and BK, the rest as before', () => {
  const box = {};
  vm.runInNewContext(src('student-details/portal-ui.js'), box);
  const nice = box.Portal.niceName;
  assert.strictEqual(nice('Dipak KC'), 'Dipak KC');
  assert.strictEqual(nice('SITA BK'), 'Sita BK');
  assert.strictEqual(nice('RAM BAHADUR THAPA'), 'Ram Bahadur Thapa');
  assert.strictEqual(nice('gita gurung'), 'Gita Gurung');
  assert.strictEqual(nice('OM Shrestha'), 'Om Shrestha', 'a word with a vowel in capitals is still made calm');
  assert.strictEqual(nice('McDonald'), 'McDonald', 'a name written with care stays as written');
});

test('polish: Today keeps the words typed in its search, and the four numbers on every tab', () => {
  const s = src('student-details/today-page.js');
  const line = s.split('\n').find((l) => /q\.value = searchQ;/.test(l));
  assert.ok(line, 'the search box is given the words typed');
  assert.ok(!line.slice(0, line.indexOf('q.value = searchQ;')).includes('//'), 'and not inside a comment');
  assert.match(s, /if \(view\[0\] === 'missing'\) \{\n\s+if \(teamLook\(todayData\)\) box\.append\(tiles\(\)\);/, 'Missing details shows the four numbers too');
});

test('polish: the Dashboards\' words and the branch Dashboard\'s little bars', () => {
  const d = src('student-details/dashboard.js');
  assert.ok(!/No fair comparison/.test(d));
  assert.match(d, /no dates to compare/);
  assert.ok(!/at once\. you cannot/.test(src('student-details/insights-engine.js')));
  const m = src('student-details/my-dashboard-page.js');
  assert.match(m, /box\.title = names\.map/, 'pointing at the little bars says each intake and its number');
  assert.match(m, /show who`/);
  assert.match(src('shared/canvas-dashboard.css'), /\.bd-q:focus-visible \{ outline: 2px solid #166534 !important;/);
});

test('polish: Today in a real browser (search, Missing details, KC)', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  const dir = tempDir('sr360-polish-a-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(dir, 'incentive') };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(async () => { server.kill(); await browser.close(); });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  const admin = await browser.newContext({ baseURL: base });
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.ok((await admin.request.post('/api/login/first-admin', { data: { setupCode: code, username: 'owner', name: 'Owner Test' } })).ok());
  assert.ok((await admin.request.post('/api/login/new-password', { data: { password: 'Strong-Pass-2026' } })).ok());
  const made = await admin.request.post('/api/users', { data: { username: 'asha', name: 'Asha Test', email: '', departments: ['application'] } });
  const asha = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await asha.request.post('/api/login', { data: { username: 'asha', password: (await made.json()).temporaryPassword } })).ok());
  assert.ok((await asha.request.post('/api/login/new-password', { data: { password: 'Team-Strong-2026' } })).ok());
  for (const [first, last, text] of [['Dipak', 'KC', 'Book the medical report'], ['Gita', 'Gurung', 'Submit the NOC application']]) {
    const s = await (await admin.request.post('/api/students/new', { data: { stage: 'Application Stage', fields: { 'FIRST NAME': first, 'LAST NAME': last, 'CONTACT NUMBER': '98000' + Math.floor(10000 + Math.random() * 89999), 'STUDENT SOURCE': 'Visitor' } } })).json();
    assert.ok((await admin.request.post(`/api/cards/${s.id}/tasks`, { data: { team: 'application', text, tag: 'application' } })).ok());
  }
  const page = await asha.newPage();
  await page.goto('/today');
  await page.waitForSelector('.tda-tile');
  assert.ok(await page.getByText('Dipak KC', { exact: true }).first().isVisible(), 'the name reads Dipak KC');
  assert.strictEqual(await page.getByText('Dipak Kc', { exact: true }).count(), 0);
  const box = page.locator('.td-search-input').first();
  await box.click();
  await page.keyboard.type('Gita', { delay: 40 });
  await wait(700);
  assert.strictEqual(await page.locator('.td-search-input').first().inputValue(), 'Gita', 'the words typed stay in the box');
  assert.match(await page.locator('.td-search-n').innerText(), /1 open task found/);
  await page.keyboard.press('Escape');
  await wait(500);
  const tabY = async () => page.evaluate(() => [...document.querySelectorAll('.tda-view')].find((b) => /Missing details/.test(b.innerText)).getBoundingClientRect().y);
  const before = await tabY();
  await page.locator('.tda-view', { hasText: 'Missing details' }).click();
  await wait(400);
  assert.strictEqual(await page.locator('.tda-view[aria-selected="true"]').innerText().then((x) => /Missing details/.test(x)), true);
  assert.strictEqual(await page.locator('.tda-tile').count(), 4, 'the four numbers stay on Missing details');
  assert.ok(Math.abs((await tabY()) - before) < 2, 'the tabs do not move from under the pointer');
});
