// The deep review of the front-end code (9 Dec 2026, reviewer C): faults proved in the real pages in Chromium, each fixed. Skipped where
// Playwright is not installed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { blankWorkbook } = require('../student-details/workbook');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const { freePort } = require('./helpers/free-port');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }
const PASSWORD = 'Made-Up-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function startServer(t, rows) {
  const root = tempDir('niec-deep2c-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const wb = blankWorkbook();
  wb.revision = 1;
  wb.sheets[0].rows = rows.map((r) => ({ ...Object.fromEntries(wb.sheets[0].columns.map((c) => [c, ''])), ...r }));
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(wb));
  const user = (username, role) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: username + ' Demo', email: '', role, departments: [], passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  fs.writeFileSync(path.join(dir, 'users.json'), JSON.stringify({ users: [user('owner', 'admin'), user('chief', 'manager')] }));
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  return base;
}

const ROWS = [
  { _id: 'fa1', 'FIRST NAME': 'Asha', 'LAST NAME': 'Focusone', 'APPLICATION STATUS': 'Application Stage', 'UNIVERSITY NAME': 'Coventry University', 'COURSE NAME': 'MSc One' },
  { _id: 'fa2', 'FIRST NAME': 'Bina', 'LAST NAME': 'Focustwo', 'APPLICATION STATUS': 'Application Stage' },
];

test('in the browser: closing the side panel gives the keyboard back to the sheet even when the sheet was drawn again meanwhile', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const base = await startServer(t, ROWS);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const other = await browser.newContext({ baseURL: base });
  assert.ok((await other.request.post('/api/login', { data: { username: 'chief', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/students');
  const cell = page.locator('#body tr[data-row-idx] td[data-col="LAST NAME"]').first();
  await cell.waitFor({ timeout: 20000 });
  await cell.click();
  await page.waitForFunction(() => { const f = document.querySelector('.p-drawer iframe'); try { return Boolean(f && f.contentDocument && f.contentDocument.querySelector('#view .nc-tab')); } catch (e) { return false; } }, null, { timeout: 20000 });
  // Another desk changes the student while the card is open: the sheet takes it and draws its rows again under the panel.
  assert.ok((await other.request.post('/api/cards/fa1/sheet', { data: { fields: { 'COURSE NAME': 'MSc Two' } } })).ok());
  await page.waitForFunction(() => [...document.querySelectorAll('#body td[data-col="COURSE NAME"]')].some((td) => /MSc Two/.test(td.textContent)), null, { timeout: 20000 });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.p-drawer'), null, { timeout: 5000 });
  await page.waitForFunction(() => document.activeElement && document.activeElement.tagName === 'TD', null, { timeout: 4000 }).catch(() => {});
  const active = await page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName} ${a.dataset.col || ''}` : ''; });
  assert.strictEqual(active, 'TD LAST NAME', 'the keyboard is back on the cell the card was opened from, not on the page body');
  assert.deepStrictEqual(errors.filter((m) => !/Transition was aborted/.test(m)), []);
  await ctx.close(); await other.close();
});

test('in the browser: Assign a task shows the courses of the university chosen last, not of one whose answer came late', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const base = await startServer(t, ROWS);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  const course = (name) => ({ name, level: 'Postgraduate', start: ['January 2027'], campus: '' });
  await page.route(/\/api\/facts$/, (r) => json(r, [{ id: 'uniA', name: 'Alpha University' }, { id: 'uniB', name: 'Beta University' }]));
  // Alpha's courses take 2.5 s to arrive; Beta's come at once.
  await page.route(/\/api\/facts\/uniA\/choices/, async (r) => { await wait(2500); await json(r, { intakes: ['January 2027'], levels: ['Postgraduate'], campuses: [], courses: [course('Alpha Only MSc')] }); });
  await page.route(/\/api\/facts\/uniB\/choices/, (r) => json(r, { intakes: ['January 2027'], levels: ['Postgraduate'], campuses: [], courses: [course('Beta MSc')] }));
  await page.goto('/student?id=fa1');
  await page.getByRole('button', { name: /Assign a task/ }).first().click();
  await page.waitForSelector('dialog[open] .p-assign');
  await page.locator('dialog[open] select').first().selectOption('application');
  await page.locator('dialog[open] .td-prio, dialog[open] [class*="tag"] button').filter({ hasText: /^Application$/ }).first().click();
  const uni = page.locator('dialog[open] .p-assign-app select').first();
  await page.waitForFunction(() => document.querySelectorAll('dialog[open] .p-assign-app select')[0].options.length > 2);
  await uni.selectOption('uniA');
  await wait(150);
  await uni.selectOption('uniB');
  await wait(3500); // Alpha's late answer has arrived meanwhile
  const shown = await page.evaluate(() => [...document.querySelectorAll('dialog[open] .p-assign-app select')[4].options].map((o) => o.value).filter(Boolean));
  assert.deepStrictEqual(shown, ['Beta MSc'], 'the course list is Beta\'s, the university chosen');
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});
