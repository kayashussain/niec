// The notice "This student cannot be opened" on the student card page is fitted to the space like the card itself, at every opening.
// It used to be drawn at two sizes: fitted when the server's answer came before the page's first fit, at its plain size when it came
// after (the fit had gone to the grey placeholder the notice replaces, and nothing fitted again until the window changed size).
// The real server and the real page in Chromium; where Playwright or its browser is not installed the test skips itself.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { blankWorkbook } = require('../student-details/workbook');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }
const PASSWORD = 'Made-Up-Password-2026';
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('in the browser: the notice for a student that cannot be opened is fitted like the card, however late the answer comes', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  const root = tempDir('niec-notice-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const wb = blankWorkbook();
  wb.revision = 1;
  wb.sheets[0].rows = [{ ...Object.fromEntries(wb.sheets[0].columns.map((c) => [c, ''])), _id: 'real1', 'FIRST NAME': 'Asha', 'LAST NAME': 'Testone', 'APPLICATION STATUS': 'Application Stage' }];
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(wb));
  fs.writeFileSync(path.join(dir, 'users.json'), JSON.stringify({ users: [{ id: crypto.randomBytes(8).toString('hex'), username: 'owner', name: 'Owner Demo', email: '', role: 'admin', departments: [], passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false }] }));
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(async () => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } await browser.close(); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }

  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  // What the page's own fit gives for the space there is (student-page.js, fitCard), and what the first part of the page was given.
  const fit = (page) => page.evaluate(() => {
    const view = document.getElementById('view');
    const z = Math.min(1.5, Math.max(0.85, view.clientWidth / 1480));
    return { notice: Boolean(view.querySelector(':scope > .p-card > .p-error-title')), given: view.firstElementChild.style.zoom, wanted: String(Math.round(z * 1000) / 1000) };
  });

  for (const late of [0, 600]) {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // The answer for the student comes at once, or late: after the page's first fit, which is when the notice was left at its plain size.
    if (late) await page.route(/\/api\/cards\//, async (route) => { await wait(late); await route.continue(); });
    await page.goto('/student?id=no-such-student');
    await page.waitForSelector('#view > .p-card > .p-error-title');
    const first = await fit(page);
    assert.ok(first.notice && Number(first.wanted) > 0.84 && first.wanted !== '1', `the notice is shown and the space asks for a fit (${JSON.stringify(first)})`);
    assert.strictEqual(first.given, first.wanted, `the notice is fitted as soon as it is shown (answer ${late ? 'late' : 'at once'})`);
    // A window made narrower fits it again, as before; so the first size and the size after a change of window follow one rule.
    await page.setViewportSize({ width: 1180, height: 900 });
    await page.waitForFunction(() => { const v = document.getElementById('view'); return v.firstElementChild.style.zoom === String(Math.round(Math.min(1.5, Math.max(0.85, v.clientWidth / 1480)) * 1000) / 1000); });
    const narrow = await fit(page);
    assert.notStrictEqual(narrow.wanted, first.wanted, 'the narrower window asks for another fit');
    assert.deepStrictEqual(errors, [], 'no script error');
    await page.close();
  }

  // The card of a student who can be opened is fitted by the same rule, as before.
  const page = await ctx.newPage();
  await page.goto('/student?id=real1');
  await page.waitForSelector('#view .sc-hero, #view .lg-hero, #view h1');
  // The page refits on the frame after its space changes (a ResizeObserver, student-page.js); the space can still change by a pixel
  // while the card loads, so the fit is read once that frame has come (it was read in between on one run: 1.082 for 1.081).
  await page.waitForFunction(() => { const v = document.getElementById('view'); return v.firstElementChild.style.zoom === String(Math.round(Math.min(1.5, Math.max(0.85, v.clientWidth / 1480)) * 1000) / 1000); }, null, { timeout: 5000 }).catch(() => { /* the assertion below says what was given */ });
  const card = await fit(page);
  assert.strictEqual(card.notice, false);
  assert.strictEqual(card.given, card.wanted, 'the card is fitted');
  await ctx.close();
});
