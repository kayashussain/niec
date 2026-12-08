// Activity shows every time, day heading and date filter in Nepal time (UTC+5:45), whatever the computer's own clock is set to
// (8 Dec 2026 review: a laptop set to UK time showed each line 5 h 45 min early, under the wrong day, and "Today" missed the
// morning's lines). The record itself keeps UTC; only the screen changes. The students and accounts are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const { freePort } = require('./helpers/free-port');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const PASSWORD = 'Made-Up-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('Activity reads in Nepal time on a computer set to London time', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const root = tempDir('niec-activity-npt-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  const demo = buildDemo({ today: new Date().toISOString().slice(0, 10) });
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(demo.workbook));
  fs.writeFileSync(path.join(dir, 'cards.json'), JSON.stringify({ cards: demo.cards }));
  fs.writeFileSync(path.join(dir, 'users.json'), JSON.stringify({ users: [{ id: crypto.randomBytes(8).toString('hex'), username: 'owner', name: 'Owner Demo', email: '', role: 'admin', departments: [], passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false }] }));
  // 20:30 UTC on 3 Dec 2026 is 2:15 am on 4 Dec 2026 in Nepal (in London it is still 3 Dec, 8:30 pm).
  fs.writeFileSync(path.join(dir, 'activity.jsonl'), JSON.stringify({ time: '2026-12-03T20:30:05.000Z', account: 'Test Person (Admin)', accountId: 'x1', device: 'Chrome on Windows', ip: '127.0.0.1', action: 'Changed', app: 'Student Details', changes: ['A made-up change for the time test'] }) + '\n');
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');

  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 }, timezoneId: 'Europe/London' });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const asked = [];
  page.on('request', (r) => { if (r.url().includes('/api/activity?')) asked.push(new URL(r.url()).searchParams); });
  await page.goto('/activity');
  const line = page.locator('.activity-entry', { hasText: 'A made-up change for the time test' });
  await line.waitFor({ timeout: 20000 });
  assert.strictEqual((await line.locator('.activity-time').textContent()).trim(), '2:15 am', 'the Nepal clock, not London\'s 8:30 pm');
  assert.strictEqual(await line.locator('.activity-time').getAttribute('title'), '4 Dec 2026, 2:15:05 am');
  const heads = await page.locator('.ac-day').allTextContents();
  assert.ok(heads.some((h) => /Fri 4 Dec/.test(h)), `the line is under Nepal's day, Fri 4 Dec (${heads.join(' | ')})`);
  assert.ok(!heads.some((h) => /Thu 3 Dec/.test(h)), 'not under London\'s 3 Dec');
  // A date filter is the Nepal day: 4 Dec runs from 18:15 UTC on 3 Dec to 18:14:59.999 UTC on 4 Dec.
  await page.fill('#fFrom', '2026-12-04');
  await page.fill('#fTo', '2026-12-04');
  await page.dispatchEvent('#fTo', 'change');
  await wait(800);
  const last = asked[asked.length - 1];
  assert.strictEqual(last.get('from'), '2026-12-03T18:15:00.000Z');
  assert.strictEqual(last.get('to'), '2026-12-04T18:14:59.999Z');
  await line.waitFor({ timeout: 5000 });
});
