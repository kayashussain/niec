// The student card in All Students' side panel at browser zoom 125% to 150% on the laptop (the panel's page is about 814 to 900px wide at 150%):
// the six stage tabs all fit, each whole, above the next-step bar, and a click on each opens it. They used to scroll sideways as on a
// phone (140px each), so CAS was cut and Visa hidden past the panel's edge (the overseer's QA, 7 Dec 2026). A phone keeps the scroller.
// The real server and the card as the side panel loads it (/student?embed=1) in Chromium; skipped where Playwright is not installed.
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

test('in the browser: the card\'s six tabs fit the side panel at browser zoom 125% to 150%, a phone keeps the scroller', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  const root = tempDir('niec-drawer-narrow-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const wb = blankWorkbook();
  wb.revision = 1;
  wb.sheets[0].rows = [{ ...Object.fromEntries(wb.sheets[0].columns.map((c) => [c, ''])), _id: 'late1', 'FIRST NAME': 'Asha', 'LAST NAME': 'Testone', 'APPLICATION STATUS': 'Visa Lodge' }];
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

  // The side panel's page at browser zoom 150% (814px) and a little wider; 1100px is the strip of the board (N1 to N6).
  for (const width of [814, 860, 900, 1100]) {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width, height: 700 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/student?embed=1&id=late1');
    await page.waitForSelector('#view .nc-tab');
    await wait(300);
    const tabs = page.locator('#view .nc-tab');
    const n = await tabs.count();
    assert.strictEqual(n, 6, `${width}px: the six stage tabs`);
    const shape = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const strip = document.querySelector('#view .nc-tabs');
      const s = strip.getBoundingClientRect();
      const next = document.querySelector('#view .sc-next');
      return {
        sideways: strip.scrollWidth > strip.clientWidth + 1 || document.documentElement.scrollWidth > vw + 1,
        outside: [...strip.querySelectorAll('.nc-tab')].filter((t) => { const b = t.getBoundingClientRect(); return b.left < s.left - 1 || b.right > Math.min(s.right, vw) + 1; }).map((t) => t.id),
        cutWords: [...strip.querySelectorAll('.nc-tab-label')].filter((l) => l.scrollWidth > l.clientWidth + 1).map((l) => l.textContent),
        overlap: Boolean(next) && next.getBoundingClientRect().top < s.bottom - 1,
      };
    });
    assert.strictEqual(shape.sideways, false, `${width}px: the tabs do not scroll sideways`);
    assert.deepStrictEqual(shape.outside, [], `${width}px: every tab whole inside the panel`);
    assert.deepStrictEqual(shape.cutWords, [], `${width}px: every tab's name whole`);
    assert.strictEqual(shape.overlap, false, `${width}px: the strip above the next-step bar`);
    for (let i = 0; i < n; i += 1) {
      await tabs.nth(i).click();
      assert.strictEqual(await tabs.nth(i).getAttribute('aria-selected'), 'true', `${width}px: a click on tab ${i + 1} opens it`);
    }
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  }

  // A phone keeps the strip that scrolls sideways.
  const phone = await browser.newContext({ baseURL: base, viewport: { width: 390, height: 800 } });
  assert.ok((await phone.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const pp = await phone.newPage();
  await pp.goto('/student?embed=1&id=late1');
  await pp.waitForSelector('#view .nc-tab');
  assert.strictEqual(await pp.evaluate(() => getComputedStyle(document.querySelector('#view .nc-tabs')).overflowX), 'auto', 'a phone: the tabs scroll sideways');
  await phone.close();
});
