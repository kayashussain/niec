// Version 1.4 (speed): a team's page no longer sends an order of the rows by itself. The sheet groups its rows (partner blocks, then
// the students without one); only Admin's save stores an order, so until Admin's own page had stored the grouped order of an intake,
// every Application or Mock Team page that opened it sent the whole order, showed "Unsaved changes…" and was answered "nothing
// changed", on every open and on every change of intake tab. This test drives the real server and the real page in Chromium; where
// Playwright or its browser is not installed it skips itself.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// A real server with eight students stored in an order that is NOT the grouped one (the partners alternate, and the sheet puts each
// partner's students together), and an Application Team member's page on All Students. Admin's own page is never opened, so the stored
// order stays as it is (as on an intake Admin has not opened since a student was added).
async function start(t) {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return null; }
  const dir = tempDir('niec-order-');
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'),
    env: { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(dir, 'incentive'), INCENTIVE_PASSWORD: 'Test Gate Pass 1' }, stdio: 'ignore',
  });
  t.after(async () => { server.kill(); await browser.close(); });
  const base = `http://127.0.0.1:${port}`;
  // Up to 60 seconds for the server to start (15 was sometimes not enough with the whole suite running at once).
  let serverUp = false;
  for (let i = 0; i < 240 && !serverUp; i += 1) { try { serverUp = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!serverUp) await wait(250); }
  assert.ok(serverUp, 'the test server started');

  const admin = await browser.newContext({ baseURL: base });
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.ok((await admin.request.post('/api/login/first-admin', { data: { setupCode: code, username: 'owner', name: 'Owner Test' } })).ok());
  assert.ok((await admin.request.post('/api/login/new-password', { data: { password: 'Strong-Pass-2026' } })).ok());
  const current = await (await admin.request.get('/api/data')).json();
  const sheet = current.sheets[0];
  sheet.rows = Array.from({ length: 8 }, (_, i) => {
    const row = { _id: 'row-ord' + i };
    sheet.columns.forEach((c) => { row[c] = ''; });
    return Object.assign(row, { 'FIRST NAME': 'Student' + i, 'LAST NAME': 'Test', 'APPLICATION STATUS': 'Application Stage', 'STUDENT SOURCE': 'Visitor', 'UNIVERSITY PARTNER': i % 2 ? 'QA' : 'OIEG',
      'UNIVERSITY NAME': 'Test University', 'COURSE NAME': 'BSc Test', 'APPLICATION SUBMISSION DATE': '2026-09-01', 'OFFER RECEIVED DATE': '2026-10-01' });
  });
  assert.ok((await admin.request.post('/api/data', { data: { sheets: current.sheets, activeSheetId: current.activeSheetId, baseRevision: current.revision } })).ok());
  const stored = async () => (await (await admin.request.get('/api/data')).json());
  const before = await stored();
  assert.deepStrictEqual(before.sheets[0].rows.map((r) => r._id), sheet.rows.map((r) => r._id), 'the stored order alternates the partners');

  const made = await admin.request.post('/api/users', { data: { username: 'asha', name: 'Asha Team', email: '', departments: ['application'] } });
  const team = await browser.newContext({ baseURL: base });
  assert.ok((await team.request.post('/api/login', { data: { username: 'asha', password: (await made.json()).temporaryPassword } })).ok());
  assert.ok((await team.request.post('/api/login/new-password', { data: { password: 'Team-Strong-2026' } })).ok());

  const page = await team.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const saves = [];
  page.on('request', (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/data') saves.push(JSON.parse(r.postData() || '{}')); });
  return { page, saves, errors, stored, before };
}

// The page did group the rows (so the old page had an order to send): the partners no longer alternate on the screen.
async function openGrouped({ page, before }) {
  await page.goto('/students');
  await page.waitForSelector('#body tr[data-row-idx]');
  const shown = await page.evaluate(() => [...document.querySelectorAll('#body tr[data-row-idx] td[data-col="UNIVERSITY PARTNER"]')].map((td) => td.textContent.trim()));
  assert.strictEqual(shown.length, 8);
  assert.deepStrictEqual(shown, [...shown].sort((a, b) => shown.indexOf(a) - shown.indexOf(b)), 'each partner\'s students stand together');
  assert.notDeepStrictEqual(shown, before.sheets[0].rows.map((r) => r['UNIVERSITY PARTNER']), 'which is not the stored order');
}

// The Application Team moves the first student it may change to Mock Stage: the press makes the real dropdown, the answer is confirmed.
const LIVE = '#body tr:not(.pad-row) td[data-col="APPLICATION STATUS"] > .status-select:not([disabled]):not([aria-disabled="true"])';
async function moveOneToMock(page) {
  await page.locator(LIVE).first().click();
  const select = page.locator('#body td[data-col="APPLICATION STATUS"] > select.status-select');
  await select.waitFor();
  await page.keyboard.press('Escape');
  await select.selectOption('Mock Stage');
  await page.waitForSelector('dialog.ui-dialog[open]');
  await page.click('.ui-dialog .ui-ok');
}

test('the Application Team opens All Students: no save goes out by itself, and its own change still saves', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const s = await start(t);
  if (!s) return;
  const { page, saves, errors, stored, before } = s;
  await openGrouped(s);
  // The old page waited 1.5 to 5.5 seconds, then marked itself unsaved and sent the order. Nothing goes out now.
  let unsavedSeen = false;
  for (let i = 0; i < 14; i += 1) { await wait(500); if (/Unsaved/.test(await page.textContent('.save-status'))) unsavedSeen = true; }
  assert.deepStrictEqual(saves, [], 'no save by itself after opening');
  assert.strictEqual(unsavedSeen, false, 'and the page never says "Unsaved changes…" for it');
  assert.strictEqual((await stored()).revision, before.revision, 'the server holds what it held');

  // A change the team does make is saved as before: the one changed student, and no order with it (the page took the grouped order as
  // read, exactly as the answer to the old save left it, so its saves stay small).
  await moveOneToMock(page);
  for (let i = 0; i < 40 && !saves.length; i += 1) await wait(250);
  assert.strictEqual(saves.length, 1, 'the change is sent');
  const sent = saves[0].patch.sheets[0];
  assert.strictEqual((sent.rows || []).length, 1, 'with the one changed student');
  assert.strictEqual(sent.rows[0]['APPLICATION STATUS'], 'Mock Stage');
  assert.strictEqual(sent.rowOrder, undefined, 'and no order of the rows');
  for (let i = 0; i < 40 && (await stored()).revision === before.revision; i += 1) await wait(250);
  const after = await stored();
  assert.strictEqual(after.sheets[0].rows.find((r) => r._id === sent.rows[0]._id)['APPLICATION STATUS'], 'Mock Stage', 'and stored');
  assert.deepStrictEqual(after.sheets[0].rows.map((r) => r._id), before.sheets[0].rows.map((r) => r._id), 'the stored order is still Admin\'s (a team\'s save keeps none)');
  assert.deepStrictEqual(errors, []);
});

// The owner, 28 Nov 2026: when the server no longer has the version a page started from (a restart, or many saves meanwhile), the page
// puts its own change back on top of the sheet as it is now and saves again, instead of losing it at a reload. That rescue carries plain
// cell changes only: it stops when the page's order of the rows is not the one it last agreed with the server. The old page had agreed
// its grouped order by the save it sent after opening; the page that sends none must stand exactly where that save left it.
test('the Application Team\'s change is still put back and saved when the server no longer has the page\'s version', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const s = await start(t);
  if (!s) return;
  const { page, saves, errors, stored, before } = s;
  await openGrouped(s);
  await wait(6500); // past the moment the old page sent its order
  // The server's answer to the first real save: "I no longer have that version" (as after a restart).
  let refused = 0;
  await page.route('**/api/data', async (route) => {
    if (route.request().method() === 'POST' && !refused) { refused += 1; return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'conflict', revision: before.revision }) }); }
    return route.continue();
  });
  await moveOneToMock(page);
  for (let i = 0; i < 60 && (await stored()).revision === before.revision; i += 1) await wait(250);
  assert.strictEqual(refused, 1, 'the first save was answered "that version is gone"');
  assert.strictEqual(await page.locator('#conflictBanner').isHidden(), true, 'no "Not saved" banner: the change was put back on top');
  const after = await stored();
  const moved = after.sheets[0].rows.filter((r) => r['APPLICATION STATUS'] === 'Mock Stage');
  assert.strictEqual(moved.length, 1, 'and saved again: the student is at Mock Stage on the server');
  assert.ok(saves.length >= 2, 'by a second save');
  assert.deepStrictEqual(errors, []);
});
