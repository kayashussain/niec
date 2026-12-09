// Deep review E (9 Dec 2026): the Manager's Users and Restore data pages at the laptop sizes (1366 px, and 910 px for zoom 150%).
//   1. Users, as the Manager: the Admin row's "Only Admin changes this account" ran over the Devices number ("2Only Admin...") at 1366 and
//      910 px; it now wraps inside its own column.
//   2. Activity > Restore data: at 910 px the backup's day took the spare room and "Holds" and "Size" broke letter by letter
//      ("stud / ents", "35 / 5 KB"); the size never wraps now and the holds keep room for their words.
// All students are made up (scripts/demo-data.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PASSWORD = 'Demo-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser part skips itself */ }

test('the styles: the Admin row note wraps in its column; the backup size never wraps and its holds keep room', () => {
  const users = read('shared/canvas-users.css');
  assert.match(users, /main\.us-page \.actions > \.muted:only-child \{\s*margin-right: 0 !important;\s*min-width: 0 !important;\s*white-space: normal !important;\s*text-align: right !important;\s*\}/);
  const activity = read('shared/canvas-activity.css');
  assert.match(activity, /#panel-restore th:nth-child\(3\),\n#cvActivity(?:#cvActivity){5} #panel-restore td:nth-child\(3\) \{\s*white-space: nowrap !important;\s*\}/);
  assert.match(activity, /#panel-restore td:nth-child\(2\) \{\s*min-width: 14em !important;\s*\}/);
});

function demoFolder() {
  const dir = tempDir('sr360-deep2e-');
  const students = path.join(dir, 'student-details');
  fs.mkdirSync(students, { recursive: true });
  fs.mkdirSync(path.join(dir, 'counselor-incentive'), { recursive: true });
  const { buildDemo } = require('../scripts/demo-data');
  const { hashPassword } = require('../shared/accounts');
  const { localDate } = require('../shared/server-utils');
  const demo = buildDemo({ today: localDate() });
  const write = (name, data) => fs.writeFileSync(path.join(students, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  const hash = hashPassword(PASSWORD);
  const person = (username, name, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name, email: '', role, departments, passwordHash: hash, mustChangePassword: false, disabled: false, createdAt: new Date().toISOString() });
  write('users.json', { users: [person('owner', 'Owner Demo', 'admin', []), person('chief', 'Chief Demo', 'manager', []),
    person('asha', 'Asha Demo', 'staff', ['application'])] });
  return { students, dir };
}

test('in the browser, as the Manager at 1366 and 910 px: nothing runs over on Users or Restore data',
  { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
    const { students, dir } = demoFolder();
    const port = await freePort();
    const env = { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: students, COUNSELOR_DATA_DIR: path.join(dir, 'counselor-incentive') };
    delete env.ANTHROPIC_API_KEY;
    const server = spawn(process.execPath, ['server.js'], { cwd: path.join(ROOT, 'student-details'), env, stdio: 'ignore' });
    t.after(() => server.kill());
    const base = `http://127.0.0.1:${port}`;
    let up = false;
    for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
    assert.ok(up, 'the test server started');
    let browser;
    try { browser = await playwright.chromium.launch(); } catch (e) { t.skip('no Chromium browser available'); return; }
    t.after(() => browser.close());
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
    // Admin makes a backup first, so the Restore list has a row.
    const owner = await browser.newContext();
    assert.strictEqual((await owner.request.post(base + '/api/login', { data: { username: 'owner', password: PASSWORD } })).status(), 200);
    await owner.request.post(base + '/api/restore/backup-now', { data: {} });
    assert.strictEqual((await ctx.request.post(base + '/api/login', { data: { username: 'chief', password: PASSWORD } })).status(), 200);
    const page = await ctx.newPage();
    for (const width of [1366, 910]) {
      await page.setViewportSize({ width, height: 768 });
      await page.goto(base + '/users');
      await page.waitForSelector('#panel-people tbody tr .actions');
      const users = await page.evaluate(() => {
        const row = [...document.querySelectorAll('#panel-people tbody tr')].find((tr) => /Only Admin changes this account/.test(tr.textContent));
        if (!row) return null;
        const devices = row.children[4].getBoundingClientRect();
        const note = row.querySelector('.actions > .muted').getBoundingClientRect();
        const cell = row.children[5].getBoundingClientRect();
        return { noteLeft: note.left, noteRight: note.right, devicesRight: devices.right, cellLeft: cell.left, cellRight: cell.right };
      });
      assert.ok(users, `${width}: the Manager sees the Admin row's note`);
      assert.ok(users.noteLeft >= users.devicesRight - 0.5, `${width}: the note starts after the Devices column (${users.noteLeft} >= ${users.devicesRight})`);
      assert.ok(users.noteLeft >= users.cellLeft - 0.5 && users.noteRight <= users.cellRight + 0.5, `${width}: the note stays in its own cell`);

      await page.goto(base + '/activity');
      await page.locator('button:has-text("Restore data")').first().click();
      await page.waitForSelector('#backupRows tr td .btn');
      const restore = await page.evaluate(() => {
        const tr = [...document.querySelectorAll('#backupRows tr')].find((r) => r.children.length === 4);
        const holds = tr.children[1];
        const size = tr.children[2];
        const line = parseFloat(getComputedStyle(size).lineHeight) || 19;
        // The longest word of the holds is wider than its cell when the words break letter by letter.
        const probe = document.createElement('span');
        probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:inherit';
        probe.textContent = 'universities';
        holds.append(probe);
        const word = probe.getBoundingClientRect().width;
        probe.remove();
        const pad = parseFloat(getComputedStyle(holds).paddingLeft) + parseFloat(getComputedStyle(holds).paddingRight);
        return { sizeLines: Math.round((size.getBoundingClientRect().height - parseFloat(getComputedStyle(size).paddingTop) - parseFloat(getComputedStyle(size).paddingBottom)) / line), holdsInner: holds.getBoundingClientRect().width - pad, word };
      });
      assert.strictEqual(restore.sizeLines, 1, `${width}: the backup size is on one line`);
      assert.ok(restore.holdsInner >= restore.word, `${width}: "universities" fits whole in Holds (${restore.holdsInner} >= ${restore.word})`);
    }
  });
