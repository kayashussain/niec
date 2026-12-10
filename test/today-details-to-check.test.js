// Proposal for the owner (11 Dec 2026, branch claude/a-today-checks): Admin's and the Manager's Today show "Details to check" again,
// in the canvas look (answer 53), in a box under "Assigned to you": each student once, the name opening the card, each problem in a
// few red words (the server's checks, checksWorkedOut: Payment Date missing (answer 73), the impossible visa data (answer 82), a stage
// past a missing day, days out of order) and "It is correct" as on the card. Nothing is written by itself (decision 2).
// Made-up students and accounts only (scripts/demo-data.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const IntakeWindow = require('../student-details/intake-window');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PASSWORD = 'Made-Up-Password-2026';
const S = 'APPLICATION STATUS';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const [NOW] = IntakeWindow.readParts().map((p) => p.label);

// The short words, taken from the page itself (checkWords and its table), run on the server's own sentences.
function checkWordsOfPage() {
  const src = read('student-details/today-page.js');
  const from = src.indexOf('  const CHECK_STEP = ');
  const to = src.indexOf('  // Pressing "It is correct" can be answered');
  assert.ok(from > 0 && to > from, 'checkWords is in today-page.js');
  const ctx = {};
  vm.runInNewContext(`${src.slice(from, to)}\nthis.checkWords = checkWords;`, ctx);
  return ctx.checkWords;
}

test('the short red words for each kind of check', () => {
  const w = checkWordsOfPage();
  assert.strictEqual(w({ key: 'pay-day-missing:2026-10-01', text: 'Payment Date missing: a CAS or visa day ...' }), 'Payment Date missing');
  assert.strictEqual(w({ key: 'visa-stage:2026-11-01:Withdrawn', text: 'Visa received, but the student is Withdrawn: check the stage or the date.' }), 'Visa received, but Withdrawn');
  assert.strictEqual(w({ key: 'visa-both:2026-11-01:2026-11-05', text: '' }), 'Visa received and refused');
  assert.strictEqual(w({ key: 'visa-no-lodge:2026-11-01', text: '' }), 'No Visa Lodge Date');
  assert.strictEqual(w({ key: 'stage-no-date:paid:CAS Stage', text: '' }), 'No Payment Date at CAS Stage');
  assert.strictEqual(w({ key: 'stage-no-date:visa:Visa Issued', text: '' }), 'No Visa Received Date at Visa Issued');
  assert.strictEqual(w({ key: 'order:VISA LODGE DATE:2026-10-01:2026-10-05', text: 'Visa lodged 1 Oct 2026 is before CAS received (5 Oct 2026).' }), 'Visa lodged before CAS received');
  assert.strictEqual(w({ key: 'order:CAS RECEIVED DATE:x:y', text: 'CAS received 1 Oct 2026 is before offer (5 Oct 2026).' }), 'CAS received before offer');
  assert.strictEqual(w({ key: 'offer-no-app:2026-08-20', text: '' }), 'Offer, no application date');
  assert.strictEqual(w({ key: 'offer-before-app:a:b', text: '' }), 'Offer before the application');
  assert.strictEqual(w({ key: 'pay-no-offer:a', text: '' }), 'Payment, no offer');
  assert.strictEqual(w({ key: 'ended-tasks:Withdrawn:2', text: '' }), '2 open tasks at Withdrawn');
  assert.strictEqual(w({ key: 'ended-tasks:Withdrawn:1', text: '' }), '1 open task at Withdrawn');
  assert.strictEqual(w({ key: 'auto-medical', text: '' }), 'Medical Report to confirm');
  assert.strictEqual(w({ key: 'task-offer:a', text: '' }), 'Offer to confirm');
  assert.strictEqual(w({ key: 'something-new:a', text: 'A short sentence.' }), 'A short sentence.', 'an unknown check keeps its own words');
});

test('the page: the box only on Admin\'s and the Manager\'s Today, under Assigned to you, in the canvas look', () => {
  const src = read('student-details/today-page.js');
  assert.match(src, /const checks = checksCard\(refresh\);\n\s+if \(checks\) \{ const left = el\('div', 'dt-stack'\); left\.append\(toMe, checks\); box\.append\(left, byMe\); \} else box\.append\(toMe, byMe\);/);
  assert.match(src, /h2 = el\('h2', '', 'Details to check'\)/);
  assert.match(src, /'It is correct'/);
  assert.match(src, /api\(`\/api\/cards\/\$\{encodeURIComponent\(st\.id\)\}\/checks`, \{ key: ck\.key \}\)/, 'the same POST as the card');
  assert.match(src, /const may = !\(todayData && todayData\.readOnly\);/, 'no button for a view-only account');
  const chrome = read('scripts/build-chrome.js');
  const hand = chrome.slice(chrome.indexOf('const HAND_TODAY = `'), chrome.indexOf('`;', chrome.indexOf('const HAND_TODAY = `')));
  assert.ok(hand.includes('.dw-page .dc-box .dc-what { color: #b42318; }'), 'the problems in red');
  assert.ok(hand.includes('.dw-page .dc-box .dc-av { background: #e6f2ea; color: #14532d; }'), 'green initials as the task rows');
  assert.ok(!/\.dc-[a-z]+[^\n]*\.dt-col|\.dt-col[^\n]*\.dc-/.test(hand), 'never selected with .dt-col (TEAM_ROWS copies those to the teams)');
  assert.ok(read('shared/chrome.css').includes('.dc-box .dc-what'), 'chrome.css built');
});

async function demoServer(t) {
  const root = tempDir('niec-today-checks-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  sheet.name = NOW;
  const rows = sheet.rows;
  const days = { 'APPLICATION SUBMISSION DATE': '2026-08-01', 'OFFER RECEIVED DATE': '2026-08-20', 'PAYMENT DATE': '2026-09-10', 'CAS REQUESTED DATE': '2026-09-20', 'CAS RECEIVED DATE': '2026-10-01', 'VISA LODGE DATE': '2026-10-10', 'VISA RECEIVED DATE': '2026-11-01', 'VISA REFUSED DATE': '' };
  const free = rows.filter((r) => r[S] === 'Application Stage' && !((demo.cards[r._id] || {}).tasks || []).length); // no task, so no "open task" check too
  const withdrawn = free[0]; Object.assign(withdrawn, days, { [S]: 'Withdrawn', 'PAYMENT DATE': '' }); // two problems
  const hold = free[1]; Object.assign(hold, days, { [S]: 'Hold' });
  const good = free[2]; Object.assign(good, days, { [S]: 'Visa Issued' });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in: ${r.text}`);
    return call;
  };
  return { base, dir, withdrawn, hold, good, client };
}

test('Today sends each check with its key and words; nothing is written by itself; It is correct takes one off', async (t) => {
  const { dir, withdrawn, hold, good, client } = await demoServer(t);
  const owner = await client('owner');
  const chief = await client('chief');
  const asha = await client('asha');
  const before = fs.readFileSync(path.join(dir, 'data.json'), 'utf8');
  const checkOf = async (call) => (await call('GET', '/api/today')).json.sections.find((x) => x.key === 'check');
  const sec = await checkOf(owner);
  const w = sec.students.find((x) => x.id === withdrawn._id);
  assert.ok(w, 'the Withdrawn student is listed');
  assert.deepStrictEqual(w.checks.map((c) => c.key.split(':')[0]).sort(), ['pay-day-missing', 'visa-stage']);
  assert.strictEqual(w.detail, w.checks.map((c) => c.text).join(' '), 'the old joined words stay as they were');
  assert.deepStrictEqual(sec.students.find((x) => x.id === hold._id).checks.map((c) => c.key.split(':')[0]), ['visa-stage']);
  assert.ok(!sec.students.some((x) => x.id === good._id), 'good data is not listed');
  assert.ok((await checkOf(chief)).students.some((x) => x.id === withdrawn._id), 'the Manager sees the same');
  assert.ok(!JSON.stringify((await asha('GET', '/api/today')).json).includes('Visa received, but the student is'), 'a team without the Visa tab is not sent them');
  assert.strictEqual(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), before, 'nothing written by reading Today');
  const key = w.checks.find((c) => /^visa-stage:/.test(c.key)).key;
  const ok = await owner('POST', `/api/cards/${encodeURIComponent(withdrawn._id)}/checks`, { key });
  assert.strictEqual(ok.status, 200, ok.text);
  assert.ok(ok.json.card.notes.some((n) => /^Checked and correct: Visa received, but the student is Withdrawn/.test(n.text)), 'the note, as on the card');
  const after = (await checkOf(owner)).students.find((x) => x.id === withdrawn._id);
  assert.deepStrictEqual(after.checks.map((c) => c.key.split(':')[0]), ['pay-day-missing'], 'only that one left; Payment Date missing stays');
  assert.strictEqual(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), before, 'All Students unchanged: only the card is ticked');
});

test('in the browser: the box on Admin\'s Today, the name opens the card, It is correct takes a problem off, nothing spills at 910 to 2040', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const { base, withdrawn } = await demoServer(t);
  const browser = await playwright.chromium.launch();
  t.after(() => browser.close());
  for (const [width, height] of [[1366, 768], [910, 512], [2040, 1147]]) {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width, height } });
    const r = await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } });
    assert.ok(r.ok());
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/today');
    await page.waitForSelector('.dw-page .dc-box');
    const box = page.locator('.dc-box');
    assert.strictEqual(await box.locator('h2').textContent(), 'Details to check');
    const row = box.locator('.dc-row', { has: page.locator(`a[href="/student?id=${encodeURIComponent(withdrawn._id)}"]`) });
    assert.deepStrictEqual((await row.locator('.dc-what').allTextContents()).sort(), width === 1366 ? ['Payment Date missing', 'Visa received, but Withdrawn'] : ['Payment Date missing'], 'both, until It is correct is pressed at 1366');
    assert.strictEqual(await row.locator('.dc-what').first().evaluate((n) => getComputedStyle(n).color), 'rgb(180, 35, 24)', 'red');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `nothing spills sideways at ${width}`);
    // Under "Assigned to you", the left column (one column below 1100px).
    const toMe = await page.locator('.dt-to').boundingBox(); const b = await box.boundingBox();
    assert.ok(b.y > toMe.y + toMe.height - 1 && Math.abs(b.x - toMe.x) < 2, 'under Assigned to you');
    if (width === 1366) {
      await row.locator('a.dc-name').click();
      await page.waitForSelector('.p-drawer', { timeout: 15000 });
      await page.keyboard.press('Escape');
      await page.waitForSelector('.p-drawer', { state: 'detached', timeout: 15000 });
      await page.waitForLoadState('networkidle'); // closing the card reads Today again (refresh): the box is drawn anew first
      await page.waitForTimeout(300);
      const visa = row.locator('.dc-prob', { hasText: 'Visa received, but Withdrawn' });
      await visa.getByRole('button', { name: 'It is correct' }).click();
      await page.waitForFunction(() => ![...document.querySelectorAll('.dc-what')].some((n) => n.textContent === 'Visa received, but Withdrawn'), null, { timeout: 15000 });
      assert.deepStrictEqual(await row.locator('.dc-what').allTextContents(), ['Payment Date missing'], 'the other problem stays');
    }
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  }
});
