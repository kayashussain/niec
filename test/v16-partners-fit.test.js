// Version 1.6, fix round 2 of the Partners review: the Partners list is never wider than its box. The working list and Past partners
// are lined up only while Past partners is open, and only when the name keeps its room; with Past partners closed the working list
// keeps its own widths (a table in a closed part still has a box in Chrome, which once lined the list up with a table nobody saw and
// cut off its Edit buttons). Partner Universities stays a table on a narrow window (admin.css once turned it into stacked blocks).
// The real server and the real pages in Chromium; where Playwright or its browser is not installed the test skips itself. All names
// are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { blankWorkbook } = require('../student-details/workbook');
const { createB2b } = require('../student-details/b2b');
const { createDirect } = require('../student-details/direct');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }
const PASSWORD = 'Made-Up-Password-2026';
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('in the browser: the Partners lists fit their box, Past partners closed or open, wide or narrow', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  const root = tempDir('niec-pfit-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const wb = blankWorkbook();
  wb.revision = 1;
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(wb));
  fs.writeFileSync(path.join(dir, 'users.json'), JSON.stringify({ users: [{ id: crypto.randomBytes(8).toString('hex'), username: 'owner', name: 'Owner Example', email: '', role: 'admin', departments: [], passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false }] }));
  // Agents as on the review's page: long contacts and agreements, one of them stopped (its row has Start again beside Edit).
  const agents = createB2b(dir, { file: 'agents.json', filesFolder: 'agent-files', what: 'agent' });
  const people = [['Example Education Hub', 'Pokhara', 'Example Person One'], ['Example Career Centre', 'Biratnagar', 'Example Person Two'], ['Example Study Point', 'Butwal', 'Example Person Three']];
  people.forEach(([name, city, who], i) => {
    const id = agents.create(name, 'Owner').university.id;
    agents.update(id, { name, status: 'Active', city, agreementStart: '2026-01-01', contacts: [{ name: `${who} (example)`, phone: `98000990${i}0`, email: `person${i}@example.org` }] }, 'Owner');
    if (i === 2) agents.setStatus(id, true, 'Owner Example (Admin)');
  });
  const direct = createDirect(dir);
  ['Example University of London', 'Example University Belfast', 'Example Metropolitan University'].forEach((name, i) => {
    const id = direct.create(name, 'Owner').university.id;
    direct.update(id, { ...direct.get(id), status: 'Active', contacts: [{ name: `Example Contact ${i} (example)`, email: `contact${i}@example.org`, phone: '' }] }, 'Owner');
    if (i === 2) direct.setStatus(id, true, 'Owner Example (Admin)');
  });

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
  // Each table: whether it is in a closed part, lined up, how far it runs past its box, its column lefts and the name's width in
  // CSS pixels (the page is zoomed, so a 100px probe gives the scale).
  const measure = (page) => page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;width:100px;height:0';
    document.body.append(probe);
    const scale = probe.getBoundingClientRect().width / 100 || 1;
    probe.remove();
    return [...document.querySelectorAll('.bp-table')].map((tb) => {
      const wrap = tb.parentElement;
      const ths = [...tb.querySelectorAll('thead th')];
      const right = wrap.getBoundingClientRect().right;
      return {
        shown: !tb.closest('details:not([open])'),
        aligned: tb.classList.contains('is-aligned'),
        over: wrap.scrollWidth - wrap.clientWidth,
        cut: [...tb.querySelectorAll('.bp-row-actions button')].some((b) => b.getBoundingClientRect().right > right + 1),
        cells: getComputedStyle(tb.querySelector('tbody td')).display,
        lefts: ths.map((th) => Math.round(th.getBoundingClientRect().left)).join(','),
        name: ths[0] ? ths[0].getBoundingClientRect().width / scale : 0,
      };
    });
  });

  for (const width of [1440, 1180]) {
    for (const where of ['/agents', '/partner-universities']) {
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.setViewportSize({ width, height: 900 });
      await page.goto(where);
      await page.waitForSelector('.bp-past summary');
      await wait(400);
      const closed = await measure(page);
      const label = `${where} at ${width}`;
      assert.strictEqual(closed.length, 2, `${label}: the working list and Past partners`);
      assert.strictEqual(closed[1].shown, false, `${label}: Past partners starts closed`);
      assert.strictEqual(closed[0].aligned, false, `${label}: with Past partners closed the working list keeps its own widths`);
      assert.ok(closed[0].over <= 1 && !closed[0].cut, `${label}: the working list fits its box, Past partners closed (${JSON.stringify(closed[0])})`);
      assert.strictEqual(closed[0].cells, 'table-cell', `${label}: still a table, not stacked blocks`);
      await page.click('.bp-past summary');
      await wait(400);
      const open = await measure(page);
      open.forEach((x, i) => {
        assert.ok(x.over <= 1 && !x.cut, `${label}: table ${i} fits its box, Past partners open (${JSON.stringify(x)})`);
        assert.strictEqual(x.cells, 'table-cell', `${label}: table ${i} is still a table`);
      });
      if (open[0].aligned) {
        assert.strictEqual(open[1].aligned, true);
        assert.strictEqual(open[0].lefts, open[1].lefts, `${label}: lined up, each column at the same place`);
        assert.ok(open[0].name >= 239, `${label}: the name keeps its 240px (${open[0].name})`);
      }
      // Closed again: the working list goes back to its own widths.
      await page.click('.bp-past summary');
      await wait(300);
      const again = await measure(page);
      assert.strictEqual(again[0].aligned, false, `${label}: closed again, its own widths`);
      assert.ok(again[0].over <= 1, `${label}: closed again, it fits`);
      assert.deepStrictEqual(errors, [], `${label}: no script error`);
      await page.close();
    }
  }
  await ctx.close();
});
