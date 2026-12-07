// The style sweep of 7 Dec 2026 (the owner: "every pop-up, every section, every corner must be in the new design, for every team").
// The Application Team's windows on Today were still in the Chrome look (Google Sans, Roboto, Chrome's blue, 28px corners), and so were
// the date picker and the messages at the bottom on every page. Real server, real page, Chromium; skipped without Playwright.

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
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t) {
  const root = tempDir('niec-crash-hunt-', t);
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
  write('users.json', { users: [person('owner', 'admin', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']), person('chitwan', 'staff', ['chitwan'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  return { base, dir, demo };
}

test('in the browser: the Application Team\'s Today windows, the date picker and the messages are in the canvas look', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base } = await demoServer(t);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'asha', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/today');
  await page.locator('.tdx-head').first().click();
  await page.getByRole('button', { name: 'Reschedule' }).first().click();
  const dlg = page.locator('dialog.p-dialog[open]');
  await dlg.waitFor();
  const look = await dlg.evaluate((d) => {
    const cs = (e) => getComputedStyle(e);
    const primary = d.querySelector('.p-dialog-foot .btn-primary');
    const other = d.querySelector('.p-dialog-foot .btn:not(.btn-primary)');
    return { radius: cs(d).borderTopLeftRadius, title: cs(d.querySelector('.p-dialog-head h2')).fontFamily, label: cs(d.querySelector('.p-label')).fontFamily,
      primary: cs(primary).backgroundColor, primaryRadius: cs(primary).borderTopLeftRadius, other: cs(other).color, otherRing: cs(other).boxShadow };
  });
  assert.strictEqual(look.radius, '14px', 'the window has the canvas corners');
  assert.match(look.title, /IBM Plex Sans/);
  assert.match(look.label, /IBM Plex Sans/);
  assert.strictEqual(look.primary, 'rgb(22, 101, 52)', 'the main button is the canvas green');
  assert.strictEqual(look.primaryRadius, '10px');
  assert.strictEqual(look.other, 'rgb(22, 24, 29)', 'Cancel in ink, not Chrome blue');
  assert.ok(!/116, 119, 117/.test(look.otherRing), 'no Chrome grey ring');
  // The date picker in that window.
  await dlg.locator('input').first().click();
  const cal = page.locator('.sr360-cal');
  await cal.waitFor();
  const pick = await cal.evaluate((c) => {
    const on = c.querySelector('.sr360-cal-day.is-on, .sr360-cal-day.is-today') || c.querySelector('.sr360-cal-day');
    const day = c.querySelector('.sr360-cal-day');
    return { font: getComputedStyle(day).fontFamily, on: getComputedStyle(on).backgroundColor + ' ' + getComputedStyle(on).color, today: getComputedStyle(c.querySelector('.sr360-cal-foot button')).color };
  });
  assert.match(pick.font, /IBM Plex Sans/, 'the days in IBM Plex');
  assert.ok(!/11, 87, 208/.test(pick.on), `no Chrome blue on the chosen day (${pick.on})`);
  assert.strictEqual(pick.today, 'rgb(20, 83, 45)', 'Clear and Today in the canvas green');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // A message at the bottom.
  await page.evaluate(() => window.NiecUI.toast('Made-up message'));
  const toast = await page.locator('.ui-toast').first().evaluate((x) => ({ font: getComputedStyle(x.querySelector('.ui-toast-text')).fontFamily, bg: getComputedStyle(x).backgroundColor, radius: getComputedStyle(x).borderTopLeftRadius }));
  assert.match(toast.font, /IBM Plex Sans/);
  assert.strictEqual(toast.bg, 'rgb(22, 24, 29)');
  assert.strictEqual(toast.radius, '10px');
  assert.deepStrictEqual(errors, [], 'no script error');
});
