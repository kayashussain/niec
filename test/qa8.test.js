// QA round 8 (10 Dec 2026): a read-only sweep of live as Admin, the Application Team, the Mock Team and a branch at 1366 x 768,
// 910 and 2040 wide. The faults found that are logic are held here, each fixed.
// Every student here is made up.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const { buildInsights } = require('../student-details/insights-engine');

const S = 'APPLICATION STATUS';
const student = (extra) => ({ _id: `row-${crypto.randomBytes(4).toString('hex')}`, 'FIRST NAME': 'Made', 'LAST NAME': 'Up', ...extra });

test('the Dashboard says "1 visa so far", not "1 visas" (live Admin Dashboard, What to act on)', () => {
  const rows = [student({ [S]: 'Visa Issued', 'APPLICATION SUBMISSION DATE': '2026-09-01', 'OFFER RECEIVED DATE': '2026-09-10', 'PAYMENT DATE': '2026-09-20', 'CAS RECEIVED DATE': '2026-10-01', 'VISA LODGE DATE': '2026-10-05', 'VISA RECEIVED DATE': '2026-10-20' }), student({ [S]: 'Inquiry' })];
  const ins = buildInsights({ workbook: { sheets: [{ id: 'sheet-a', name: 'Jan Intake 2027', rows }] }, sheetId: 'sheet-a', today: '2026-11-11' });
  const all = JSON.stringify(ins);
  assert.doesNotMatch(all, /\b1 visas\b/, 'one visa is "1 visa"');
  assert.match(all, /1 visa so far from 2 students/);
});

// 2. A partner's logo box was empty while its picture was still on its way (live: the server's copy of a university logo answered in
//    about 8 seconds when many arrived at once) or when a picture came back empty, and stayed empty if the request never ended. The
//    initials now show until a real picture has loaded, on Partners (Universities and B2B partners) and on Interview guidelines.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const PASSWORD = 'Made-Up-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser part skips itself */ }

test('in the browser: a logo that has not arrived (or never does) shows the initials, never an empty box',
  { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
    const root = tempDir('sr360-qa8-', t);
    const students = path.join(root, 'student-details');
    fs.mkdirSync(students, { recursive: true });
    fs.mkdirSync(path.join(root, 'counselor-incentive'), { recursive: true });
    const { buildDemo } = require('../scripts/demo-data');
    const { hashPassword } = require('../shared/accounts');
    const { localDate } = require('../shared/server-utils');
    const demo = buildDemo({ today: localDate() });
    const write = (name, data) => fs.writeFileSync(path.join(students, name), JSON.stringify(data));
    write('data.json', demo.workbook);
    write('cards.json', { cards: demo.cards });
    write('planning.json', demo.planning);
    write('b2b-partners.json', { universities: demo.b2b });
    write('users.json', { users: [{ id: crypto.randomBytes(8).toString('hex'), username: 'owner', name: 'Owner Demo', email: '', role: 'admin', departments: [], passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, createdAt: new Date().toISOString() }] });
    const port = await freePort();
    const env = { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: students, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'),
      SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' };
    delete env.ANTHROPIC_API_KEY;
    const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
    t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
    const base = `http://127.0.0.1:${port}`;
    let up = false;
    for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
    assert.ok(up, 'the test server started');
    let browser;
    try { browser = await playwright.chromium.launch(); } catch (e) { t.skip('no Chromium browser available'); return; }
    t.after(() => browser.close());
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
    assert.strictEqual((await ctx.request.post(base + '/api/login', { data: { username: 'owner', password: PASSWORD } })).status(), 200);
    // Every logo request hangs (never answered), as a slow or stuck picture host.
    await ctx.route(/\/(api\/media\?|partner-logos\/)/, () => { /* never answered */ });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const emptyBoxes = (sel) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((m) => m.offsetParent && !m.textContent.trim()
      && ![...m.querySelectorAll('img')].some((i) => i.complete && i.naturalWidth > 1)).length, sel);
    await p.goto(base + '/partners', { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.bp-avatar');
    await wait(800);
    assert.ok(await p.locator('.bp-avatar').count() > 0);
    assert.strictEqual(await emptyBoxes('.bp-avatar'), 0, 'Partners, Universities: initials while the logo is on its way');
    const mark = p.locator('.bp-avatar').filter({ hasText: /^NU/ }).first();
    assert.ok(await mark.count(), 'Northumbria University London shows NU');
    await p.goto(base + '/b2b-partners', { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.bp-avatar');
    await wait(800);
    assert.strictEqual(await emptyBoxes('.bp-avatar'), 0, 'Partners, B2B partners: initials while the logo is on its way');
    await p.goto(base + '/interview-guidelines', { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.ig-mark');
    await wait(800);
    assert.strictEqual(await emptyBoxes('.ig-mark'), 0, 'Interview guidelines: initials while the logo is on its way');
    // When the pictures do arrive, they show in place of the initials.
    await ctx.unroute(/\/(api\/media\?|partner-logos\/)/);
    await p.goto(base + '/partners', { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => [...document.querySelectorAll('.bp-avatar.has-logo img')].some((i) => i.complete && i.naturalWidth > 1), null, { timeout: 15000 });
    const shown = await p.evaluate(() => [...document.querySelectorAll('.bp-avatar.has-logo')].filter((m) => m.offsetParent).map((m) => m.textContent.trim()));
    assert.ok(shown.length > 0 && shown.every((x) => x === ''), 'a loaded logo replaces the initials');
    assert.deepStrictEqual(errors, []);
  });
