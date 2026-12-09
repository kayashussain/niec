// All Students' side panel: Escape closes it while the student card is still arriving. On the live server the card takes 2.5 to 4.3 s
// to arrive in the panel (deep review A, 8 Dec 2026); the keyboard went into the frame's empty first page at once, where nothing heard
// Escape, so the panel stayed open and a second Escape was needed after the card had come. Now that empty page hears Escape too
// (card-drawer.js); the card's own page closes the panel on Escape as before.
// The real server in Chromium, with the card's page held back 2.5 s; skipped where Playwright is not installed.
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

test('in the browser: Escape closes the side panel while its card is still arriving, and after it has arrived', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  const root = tempDir('niec-drawer-esc-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const wb = blankWorkbook();
  wb.revision = 1;
  wb.sheets[0].rows = [{ ...Object.fromEntries(wb.sheets[0].columns.map((c) => [c, ''])), _id: 'esc1', 'FIRST NAME': 'Asha', 'LAST NAME': 'Testone', 'APPLICATION STATUS': 'Application Stage' }];
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(wb));
  fs.writeFileSync(path.join(dir, 'users.json'), JSON.stringify({ users: [{ id: crypto.randomBytes(8).toString('hex'), username: 'owner', name: 'Owner Demo', email: '', role: 'admin', departments: [], passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false }] }));
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(async () => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } await browser.close(); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }

  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // The card's page arrives 2.5 s late, as on the live server.
  await page.route(/\/student\?embed=1/, async (route) => { await wait(2500); await route.continue(); });
  await page.goto('/students');
  const cell = page.locator('#body tr[data-row-idx] td[data-col="LAST NAME"]').first();
  await cell.waitFor({ timeout: 20000 });
  const open = () => page.evaluate(() => Boolean(document.querySelector('.p-drawer')));
  const cardIn = () => page.evaluate(() => { const f = document.querySelector('.p-drawer iframe'); try { return Boolean(f && f.contentDocument && f.contentDocument.querySelector('#view .nc-tab')); } catch (e) { return false; } });

  // 1. Escape before the card has arrived closes the panel.
  await cell.click();
  await page.waitForSelector('.p-drawer');
  await wait(400);
  assert.strictEqual(await cardIn(), false, 'the card has not arrived yet');
  await page.keyboard.press('Escape');
  await wait(600);
  assert.strictEqual(await open(), false, 'Escape closed the panel before its card arrived');

  // 2. Once the card has arrived, the card has the keyboard and Escape still closes the panel.
  await cell.click();
  await page.waitForFunction(() => { const f = document.querySelector('.p-drawer iframe'); try { return Boolean(f && f.contentDocument && f.contentDocument.querySelector('#view .nc-tab')); } catch (e) { return false; } }, null, { timeout: 20000 });
  await wait(500);
  assert.strictEqual(await page.evaluate(() => document.activeElement && document.activeElement.tagName), 'IFRAME', 'the card has the keyboard once it has arrived');
  await page.keyboard.press('Escape');
  await wait(600);
  assert.strictEqual(await open(), false, 'Escape closed the panel after its card arrived');
  assert.deepStrictEqual(errors.filter((m) => !/Transition was aborted/.test(m)), []);
  await ctx.close();
});
