// Live check of 11 Dec 2026 (read only, Admin, 1366 x 768): on Universities, January 2027, pressing Courses drew the university cards
// again under "0 courses at 0 universities · 154 more without a course list" for the 5 to 8 seconds the courses answer (4.7 MB) takes.
// Until the courses arrive the bar says "Loading courses…" and the skeletons stay; then the courses are drawn as before.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const IW = require('../student-details/intake-window');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PASSWORD = 'Made-Up-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

test('the page waits for the courses before drawing the Courses view', () => {
  const page = read('student-details/universities-page.js');
  assert.match(page, /const waitingCourses = \(\) => S\.view === 'courses' && !BACKUP && !listCourses;/);
  assert.match(page, /if \(waitingCourses\(\)\) items\.push\(el\('span', 'us-total', 'Loading courses…'\)\);/);
  assert.match(page, /if \(waitingCourses\(\)\) \{ if \(!\$\('cards'\)\.querySelector\('\.skeleton'\)\) skeletons\(\); \} else drawResults\(rows\);/);
  assert.match(page, /listCourses = withList;/, 'set only when the answer arrives');
});

test('in the browser: Courses shows "Loading courses…" and skeletons until the courses arrive, never "0 courses"', { skip: !playwright, timeout: 180000 }, async (t) => {
  const root = tempDir('niec-rv-live-', t);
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
  write('users.json', { users: [{ id: crypto.randomBytes(8).toString('hex'), username: 'owner', name: 'Owner Demo', email: '', role: 'admin', departments: [], passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false }] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }

  const { launchOffline } = require('./helpers/offline-browser');
  const browser = await launchOffline(playwright, {});
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  assert.ok((await page.request.post(base + '/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  // The courses answer held back, as January's large answer is on live.
  let release;
  const held = new Promise((r) => { release = r; });
  await page.route(/\/api\/facts\?.*courses=1/, async (route) => { await held; await route.continue(); });
  const code = IW.choices()[0].code;
  await page.goto(`${base}/universities?intake=${code}`);
  await page.waitForSelector('#usBar .us-view');
  await page.waitForSelector('.us-card:not(.skeleton)');
  await page.click('#usBar .us-view >> text=Courses');
  await page.waitForTimeout(400);
  assert.strictEqual((await page.locator('#usBar .us-total').textContent()).trim(), 'Loading courses…');
  assert.strictEqual(await page.locator('#cards .us-card:not(.skeleton)').count(), 0, 'no university card drawn while waiting');
  assert.ok(await page.locator('#cards .skeleton').count() > 0, 'the skeletons stay');
  release();
  await page.waitForSelector('.cr-row');
  assert.match(await page.locator('#usBar .us-total').textContent(), /\d courses? at \d+ universit/);
  // Back to Universities and to Courses again: the same wait, then the courses.
  await page.click('#usBar .us-view >> text=Universities');
  await page.waitForFunction(() => /universit/.test((document.querySelector('#usBar .us-total') || {}).textContent || '') && !/courses? at/.test(document.querySelector('#usBar .us-total').textContent));
  await page.click('#usBar .us-view >> text=Courses');
  await page.waitForSelector('.cr-row');
  assert.doesNotMatch(await page.locator('#usBar .us-total').textContent(), /^0 courses/);
  assert.deepStrictEqual(errors, []);
  await context.close();
});
