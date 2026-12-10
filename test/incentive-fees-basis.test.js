// Answer 67 (the owner, 8 Dec 2026): on the Incentive page,
//   1. five read-only fee columns copied from All Students (Gross Fee, Scholarship, Early Bird Discount, Additional Discount and the
//      Net Tuition Fee, which was "Total Tuition Fee"), a discount entered as a % shown as pounds with the % in grey;
//   2. the commission on the Net or the Gross fee, per student: typing a Commission % asks which (Cancel first), the answer is saved
//      for the student, and the university's last answer is offered first for its next student; old records read as Net;
//   3. everything that uses the Commission Amount follows the basis (Company Earnings, the branch share, percent incentives, the
//      Payment Summary, the Excel export and the advisor tools).
// The students and accounts are made up (scripts/demo-data.js); every password here is a test value.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const calc = require('../counselor-incentive/calc');
const { feeParts, syncFromWorkbook } = require('../counselor-incentive/incentive-data');
const { createIncentiveTools } = require('../counselor-incentive/advisor-tools');
const { hashPassword } = require('../shared/accounts');
const { buildDemo } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const { freePort } = require('./helpers/free-port');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const PASSWORD = 'Made-Up-Password-2026';
const GATE = 'Test Incentive Gate 1';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const html = fs.readFileSync(path.join(__dirname, '..', 'counselor-incentive', 'index.html'), 'utf8');

test('the five fee columns from rows with pound and percent discounts', () => {
  // Scholarship 10% of the gross; Early Bird £500 and Additional 5%, both of the fee after the scholarship (as All Students works it).
  const a = feeParts({ 'GROSS FEE': '£15,000', SCHOLARSHIP: '10%', 'EARLY BIRD DISCOUNT': '500', 'ADDITIONAL DISCOUNT': '5%' });
  assert.deepStrictEqual(a, {
    grossFee: 15000, scholarship: 1500, scholarshipPct: 10, earlyBirdDiscount: 500, earlyBirdDiscountPct: null,
    additionalDiscount: 675, additionalDiscountPct: 5, tuitionFee: 12325,
  });
  assert.strictEqual(a.grossFee - a.scholarship - a.earlyBirdDiscount - a.additionalDiscount, a.tuitionFee, 'Net = Gross − Scholarship − Early Bird − Additional');
  // All in pounds.
  const b = feeParts({ 'GROSS FEE': '15000', SCHOLARSHIP: '2,500' });
  assert.strictEqual(b.scholarship, 2500);
  assert.strictEqual(b.scholarshipPct, null);
  assert.strictEqual(b.tuitionFee, 12500);
  // A fee that cannot be read for sure is not guessed.
  const c = feeParts({ 'GROSS FEE': '12k', SCHOLARSHIP: '1000' });
  assert.strictEqual(c.grossFee, 0);
  assert.strictEqual(c.tuitionFee, 0);
  // The Incentive list carries them (and names the unclear cell).
  const sync = syncFromWorkbook({ sheets: [{ id: 's', name: 'Jan Intake 2027', rows: [
    { _id: 'r1', 'FIRST NAME': 'Ram', 'VISA RECEIVED DATE': '2026-11-03', 'GROSS FEE': '15000', SCHOLARSHIP: '10%', 'ADDITIONAL DISCOUNT': '1000' },
  ] }] });
  const s = sync.byIntake['Jan Intake 2027'][0];
  assert.deepStrictEqual([s.grossFee, s.scholarship, s.scholarshipPct, s.earlyBirdDiscount, s.additionalDiscount, s.tuitionFee], [15000, 1500, 10, 0, 1000, 12500]);
});

test('the Commission Amount is on the Net or the Gross fee; an old record (no basis) reads as Net with its amount unchanged', () => {
  const st = { tuitionFee: 12500, grossFee: 15000 };
  assert.strictEqual(calc.studentCommission(st, { uniCommissionRate: 10 }), 1250, 'old record: Net');
  assert.strictEqual(calc.studentCommission(st, { uniCommissionRate: 10, uniCommissionBasis: 'net' }), 1250);
  assert.strictEqual(calc.studentCommission(st, { uniCommissionRate: 10, uniCommissionBasis: 'gross' }), 1500);
  assert.strictEqual(calc.studentCommission(st, { uniCommissionRate: 10, uniCommissionBasis: 'GROSS' }), 1250, 'anything but "gross" is Net');
  assert.strictEqual(calc.universityCommission(st.tuitionFee, 10), calc.studentCommission(st, { uniCommissionRate: 10 }), 'the same as before for old data');
  assert.strictEqual(calc.basisOf(undefined), 'net');
  assert.strictEqual(calc.uniKey('  Ulster   University '), 'ulster university');
});

test('Company Earnings, the branch share and percent incentives follow the basis (the advisor tools work them out as the page does)', () => {
  const rows = [
    { _id: 'r1', 'FIRST NAME': 'Net', 'UNIVERSITY NAME': 'Ulster University', 'VISA RECEIVED DATE': '2026-11-03', 'GROSS FEE': '15000', SCHOLARSHIP: '2500', 'STUDENT SOURCE': 'Visitor' },
    { _id: 'r2', 'FIRST NAME': 'Gross', 'UNIVERSITY NAME': 'Ulster University', 'VISA RECEIVED DATE': '2026-11-03', 'GROSS FEE': '15000', SCHOLARSHIP: '2500', 'STUDENT SOURCE': 'Chitwan Branch' },
    { _id: 'r3', 'FIRST NAME': 'Old', 'UNIVERSITY NAME': 'Ulster University', 'VISA RECEIVED DATE': '2026-11-03', 'GROSS FEE': '15000', SCHOLARSHIP: '2500', 'STUDENT SOURCE': 'Visitor' },
  ];
  const commissions = {
    r1: { uniCommissionRate: 10, uniCommissionBasis: 'net', enrollmentCommission: 10, enrollmentCommissionUnit: 2 },
    r2: { uniCommissionRate: 10, uniCommissionBasis: 'gross', enrollmentCommission: 10, enrollmentCommissionUnit: 2 },
    r3: { uniCommissionRate: 10 }, // saved before the basis existed
    _universityBasis: { 'ulster university': 'gross' },
  };
  const tools = createIncentiveTools({
    getSync: () => syncFromWorkbook({ sheets: [{ id: 's', name: 'Jan Intake 2027', rows }] }),
    getCommissions: () => commissions,
    getAdvances: () => ({ 'Jan Intake 2027': { manualRate: { rate: 100 } } }),
    getRate: () => null,
  });
  const list = JSON.parse(tools.callTool('get_incentives', { intake: 'Jan Intake 2027' }).content[0].text).students;
  const by = Object.fromEntries(list.map((s) => [s.student, s]));
  assert.strictEqual(by.Net.uniCommissionAmountGbp, 1250);
  assert.strictEqual(by.Net.commissionOn, 'net fee');
  assert.strictEqual(by.Gross.uniCommissionAmountGbp, 1500);
  assert.strictEqual(by.Gross.commissionOn, 'gross fee');
  assert.strictEqual(by.Old.uniCommissionAmountGbp, 1250, 'an old record keeps its amount (Net)');
  assert.strictEqual(by.Old.commissionOn, 'net fee');
  assert.deepStrictEqual([by.Net.grossFeeGbp, by.Net.scholarshipGbp, by.Net.earlyBirdDiscountGbp, by.Net.additionalDiscountGbp, by.Net.tuitionFeeGbp], [15000, 2500, 0, 0, 12500]);
  // Percent incentives: 10% of the commission, at Rs 100 to the pound.
  assert.strictEqual(by.Net.enrollmentIncentiveNpr, 12500);
  assert.strictEqual(by.Gross.enrollmentIncentiveNpr, 15000);
  const sum = JSON.parse(tools.callTool('get_payment_summary', { intake: 'Jan Intake 2027' }).content[0].text).intakes[0];
  assert.strictEqual(sum.paymentSummaryNpr.totalIncentives, 27500, 'the Payment Summary follows the basis');
  assert.strictEqual(sum.companyEarnings.universityCommissionGbp, 4000, '1,250 + 1,500 + 1,250');
  assert.strictEqual(sum.companyEarnings.branchShareGbp, 1050, '70% of the branch student\'s Gross commission (£1,500)');
  assert.strictEqual(sum.companyEarnings.headOfficeCommissionGbp, 2950);
  assert.ok(!list.some((s) => s.student === undefined), 'the university basis key is not a student');
});

test('the page: the five columns in order where Total Tuition Fee stood, "From All Students", the question and the Excel columns', () => {
  const labels = [...html.matchAll(/\{ key: '(\w+)', label: '([^']+)'/g)].map((m) => m[2]);
  const at = labels.indexOf('Gross Fee (£)');
  assert.deepStrictEqual(labels.slice(at, at + 7), ['Gross Fee (£)', 'Scholarship (£)', 'Early Bird Discount (£)', 'Additional Discount (£)', 'Net Tuition Fee (£)', 'Commission %', 'Commission Amount (£)']);
  assert.strictEqual(labels[at - 1], 'Student ID');
  assert.ok(!labels.includes('Total Tuition Fee (£)'), 'renamed');
  for (const key of ['grossFee', 'scholarship', 'earlyBirdDiscount', 'additionalDiscount', 'tuitionFee']) {
    const line = html.slice(html.indexOf(`{ key: '${key}'`), html.indexOf('}', html.indexOf(`{ key: '${key}'`)) + 1);
    assert.match(line, /amount: true, fee: true/, `${key} is read-only (an amount, never money typed in)`);
    assert.match(line, /title: 'From All Students/, `${key}'s tooltip`);
    assert.doesNotMatch(line, /money: true/);
  }
  assert.match(html, /td\.insertAdjacentHTML\('beforeend', ` <span class="pct-hint">\(/, 'a % discount shows its % in grey');
  assert.match(html, /message: `Is this commission on the Net fee \(\$\{net\}: tuition − scholarship − early bird − additional discount\) or on the Gross fee \(\$\{gross\}\)\?`/);
  assert.match(html, /choices: \[\{ value: BASIS\.NET, text: `On the Net fee \(\$\{net\}\)` \}, \{ value: BASIS\.GROSS, text: `On the Gross fee \(\$\{gross\}\)` \}\]/);
  assert.match(html, /hint\.textContent = gross \? 'on gross' : 'on net';/);
  assert.match(html, /EXCEL_FIELDS = COLUMNS\.flatMap\(\(c\) => \(c\.key === 'uniCommissionAmount' \? \[c, \{ key: 'commissionOn', label: 'Commission on', width: 14 \}\] : \[c\]\)\)/);
  // The shared question: Cancel first, then each answer; the offered one is green and focused.
  const ui = fs.readFileSync(path.join(__dirname, '..', 'shared', 'ui.js'), 'utf8');
  assert.match(ui, /function choose\(\{ title, message, choices, focus, cancelText = 'Cancel' \}\)/);
  assert.match(ui, /actions\.appendChild\(cancel\);\s*let answer = null;/);
});

async function demoServer(t, commissions) {
  const root = tempDir('niec-inc-basis-', t);
  const dir = path.join(root, 'student-details');
  const incentiveDir = path.join(root, 'counselor-incentive');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(incentiveDir);
  const demo = buildDemo({ today: today() });
  // Two visa-issued students of one university at the top of the first intake, with known fees (one discount a percentage).
  const sheet = demo.workbook.sheets[0];
  const visa = sheet.rows.filter((r) => String(r['VISA RECEIVED DATE'] || '').trim());
  assert.ok(visa.length >= 3, 'the demo has visa-issued students');
  visa.slice(0, 3).forEach((r, i) => Object.assign(r, {
    'UNIVERSITY NAME': i < 2 ? 'Test Basis University' : 'Other Test University', 'GROSS FEE': '15000', SCHOLARSHIP: '10%', 'EARLY BIRD DISCOUNT': '500', 'ADDITIONAL DISCOUNT': '1000', 'STUDENT SOURCE': 'Visitor',
  }));
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', [])] });
  if (commissions) fs.writeFileSync(path.join(incentiveDir, 'commissions.json'), JSON.stringify(commissions(visa)));
  fs.writeFileSync(path.join(incentiveDir, 'exchange-rate-cache.json'), JSON.stringify({ date: today(), rate: 200, fetchedOn: today(), fetchedAt: new Date().toISOString() }));
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: incentiveDir, INCENTIVE_PASSWORD: GATE, SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  return { base, dir, incentiveDir, visa, sheetName: sheet.name };
}

function personAt(base) {
  const jar = {};
  const call = async (url, opts = {}) => {
    const res = await fetch(base + url, { redirect: 'manual', ...opts, headers: { 'Content-Type': 'application/json', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(opts.headers || {}) } });
    res.headers.getSetCookie().forEach((c) => { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); });
    return res;
  };
  return { call, put: (url, data) => call(url, { method: 'PUT', body: JSON.stringify(data) }), post: (url, data) => call(url, { method: 'POST', body: JSON.stringify(data) }) };
}

test('on the server: the basis is saved per student, the university remembers its last answer, bad values are refused, old records stay Net', { timeout: 90000 }, async (t) => {
  const { base, dir, incentiveDir, visa } = await demoServer(t, (v) => ({ [v[2]._id]: { uniCommissionRate: 12, updatedAt: '2026-11-01T00:00:00.000Z' } }));
  const owner = personAt(base);
  assert.ok((await owner.post('/api/login', { username: 'owner', password: PASSWORD })).ok);
  assert.strictEqual((await owner.post('/incentive/api/unlock', { password: GATE })).status, 200);
  const [a, , old] = visa;
  const url = (id) => `/incentive/api/commissions/${encodeURIComponent(id)}`;

  assert.strictEqual((await owner.put(url(a._id), { uniCommissionRate: 10, uniCommissionBasis: 'half' })).status, 400, 'only net or gross');
  assert.strictEqual((await owner.put(url('_universityBasis'), { uniCommissionRate: 10 })).status, 400, 'the university key is not a student');
  const r = await owner.put(url(a._id), { uniCommissionRate: 10, uniCommissionBasis: 'gross' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual((await r.json()).uniCommissionBasis, 'gross');
  let saved = JSON.parse(fs.readFileSync(path.join(incentiveDir, 'commissions.json'), 'utf8'));
  assert.deepStrictEqual(saved._universityBasis, { 'test basis university': 'gross' }, 'kept in commissions.json, by the university');
  assert.ok(fs.existsSync(path.join(incentiveDir, 'commissions.backup.json')), 'the same rolling backup');
  // A later save of another field keeps the basis.
  assert.ok((await owner.put(url(a._id), { loanCommission: 100 })).ok);
  saved = JSON.parse(fs.readFileSync(path.join(incentiveDir, 'commissions.json'), 'utf8'));
  assert.strictEqual(saved[a._id].uniCommissionBasis, 'gross');
  // An old record saved again without a basis keeps none (it reads as Net), and its amount does not move.
  assert.ok((await owner.put(url(old._id), { loanCommission: 5 })).ok);
  saved = JSON.parse(fs.readFileSync(path.join(incentiveDir, 'commissions.json'), 'utf8'));
  assert.strictEqual(saved[old._id].uniCommissionBasis, undefined);
  assert.strictEqual(saved[old._id].uniCommissionRate, 12);
  // Activity says it in words.
  await wait(300);
  const log = fs.readdirSync(dir).filter((f) => /activity/i.test(f)).map((f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch (e) { return ''; } }).join('\n');
  assert.match(log, /Commission on: Net fee → Gross fee/);
  // Each field by the page's own words (8 Dec 2026 review): "Commission %" and "Loan Incentive to Share (NPR)", never the stored names.
  assert.match(log, /› Commission %: 0 → 10/);
  assert.match(log, /› Loan Incentive to Share \(NPR\): 0 → 100/);
  assert.doesNotMatch(log, /Uni Commission Rate|Loan Commission/);
});

test('in the browser: typing a % asks Net or Gross, the university\'s answer is offered next, the hint changes it, the Excel export has it', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, visa } = await demoServer(t, (v) => ({ [v[2]._id]: { uniCommissionRate: 12 } }));
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  assert.ok((await ctx.request.post('/incentive/api/unlock', { data: { password: GATE } })).ok());
  // A stand-in for the Excel library (the test has no internet): it keeps the rows the export writes.
  await ctx.addInitScript(() => {
    const rows = [];
    const rowOf = (n) => { rows[n] = rows[n] || { number: n, cells: {}, getCell(i) { this.cells[i] = this.cells[i] || {}; return this.cells[i]; }, eachCell(fn) { Object.values(this.cells).forEach(fn); } }; return rows[n]; };
    window.__excelRows = rows;
    window.ExcelJS = { Workbook: function Workbook() {
      this.xlsx = { writeBuffer: async () => new ArrayBuffer(0) };
      this.addWorksheet = () => ({
        set columns(cols) { const r = rowOf(1); cols.forEach((c, i) => { r.getCell(i + 1).value = c.header; }); },
        get lastRow() { return rows[rows.length - 1]; },
        getRow: rowOf, mergeCells() {},
        addRow(values) { const r = rowOf(rows.length || 1); (values || []).forEach((v, i) => { r.getCell(i + 1).value = v; }); return r; },
      });
    } };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/incentive/');
  await page.waitForSelector('#rows tr');
  // The page opens on the season worked now (answer 73); these students are on the first intake.
  await page.locator('#tabs .tab, .tab').first().click();
  await page.waitForSelector(`#rows tr[data-id="${visa[0]._id}"]`);
  const heads = (await page.locator('#headRow th').allTextContents()).map((h) => h.replace(/\s*ⓘ\s*$/, '').trim());
  const col = (label) => heads.indexOf(label) - 1;
  const row = (st) => page.locator(`#rows tr[data-id="${st._id}"]`);
  const cell = (st, label) => row(st).locator(`td[data-ci="${col(label)}"]`);
  const [a, b, old] = visa;

  // The five fee columns: £ values, a % discount with its % in grey, the tooltips.
  assert.strictEqual((await cell(a, 'Gross Fee (£)').textContent()).trim(), '15,000.00');
  assert.strictEqual((await cell(a, 'Scholarship (£)').textContent()).replace(/\s+/g, ' ').trim(), '1,500.00 (10%)');
  assert.strictEqual(await cell(a, 'Scholarship (£)').locator('.pct-hint').count(), 1);
  assert.strictEqual((await cell(a, 'Early Bird Discount (£)').textContent()).trim(), '500.00');
  assert.strictEqual((await cell(a, 'Additional Discount (£)').textContent()).trim(), '1,000.00');
  assert.strictEqual((await cell(a, 'Net Tuition Fee (£)').textContent()).trim(), '12,000.00');
  assert.match(await page.locator('#headRow th', { hasText: 'Gross Fee (£)' }).getAttribute('title'), /^From All Students/);
  // Nothing is typed in a fee column.
  await cell(a, 'Gross Fee (£)').dblclick();
  assert.strictEqual(await cell(a, 'Gross Fee (£)').getAttribute('contenteditable'), null);

  // The old record (12%, no basis saved) reads Net, its amount unchanged: 12% of £12,000.
  assert.strictEqual((await cell(old, 'Commission Amount (£)').textContent()).replace(/\s+/g, ' ').trim(), 'on net 1,440.00');

  // Typing a % asks; Cancel first; Net is offered first for a university with no answer yet.
  const type = async (st, text) => {
    await cell(st, 'Commission %').click();
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await page.waitForSelector('dialog.ui-choose[open]');
  };
  await type(a, '10');
  const buttons = await page.locator('dialog.ui-choose .ui-actions button').allTextContents();
  assert.deepStrictEqual(buttons, ['Cancel', 'On the Net fee (£12,000)', 'On the Gross fee (£15,000)']);
  assert.match(await page.textContent('dialog.ui-choose p'), /^Is this commission on the Net fee \(£12,000: tuition − scholarship − early bird − additional discount\) or on the Gross fee \(£15,000\)\?$/);
  assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.value), 'net');
  const look = await page.evaluate(() => {
    const d = document.querySelector('dialog.ui-choose');
    return { font: getComputedStyle(d).fontFamily, foot: getComputedStyle(d.querySelector('.ui-actions')).borderTopWidth, w: d.getBoundingClientRect().width,
      rows: new Set([...d.querySelectorAll('.ui-actions button')].map((x) => Math.round(x.getBoundingClientRect().top))).size };
  });
  assert.match(look.font, /IBM Plex Sans/);
  assert.ok(parseFloat(look.foot) >= 1, 'a line over the buttons');
  assert.strictEqual(look.rows, 1, 'the three buttons on one row');
  // Cancel keeps the rate as it was.
  await page.click('dialog.ui-choose .ui-actions button:first-child');
  await page.waitForFunction(() => !document.querySelector('dialog.ui-choose'));
  assert.strictEqual((await cell(a, 'Commission %').textContent()).trim(), '');
  // Gross: 10% of £15,000.
  await type(a, '10');
  await page.click('dialog.ui-choose button[data-value="gross"]');
  await page.waitForFunction((id) => document.querySelector(`#rows tr[data-id="${id}"] .basis-hint`), a._id);
  assert.strictEqual((await cell(a, 'Commission Amount (£)').textContent()).replace(/\s+/g, ' ').trim(), 'on gross 1,500.00');
  assert.match(await cell(a, 'Commission Amount (£)').getAttribute('title'), /10% of the Gross Fee \(£15,000\)/);

  // The next student of the same university is offered Gross first; the other answer can still be chosen.
  await type(b, '8');
  assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.value), 'gross', 'the university\'s last answer is the focused button');
  assert.match(await page.getAttribute('dialog.ui-choose button[data-value="gross"]', 'class'), /ui-ok/);
  await page.click('dialog.ui-choose button[data-value="net"]');
  await page.waitForFunction((id) => document.querySelector(`#rows tr[data-id="${id}"] .basis-hint`), b._id);
  assert.strictEqual((await cell(b, 'Commission Amount (£)').textContent()).replace(/\s+/g, ' ').trim(), 'on net 960.00');

  // The hint changes it later; Company Earnings follow (£1,500 + £960 + £1,440).
  await page.waitForFunction(() => document.querySelector('#earnGbp').textContent.trim() === '£3,900.00');
  await cell(b, 'Commission Amount (£)').locator('.basis-hint').click();
  await page.waitForSelector('dialog.ui-choose[open]');
  assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.value), 'net', 'the student\'s own answer first');
  await page.click('dialog.ui-choose button[data-value="gross"]');
  await page.waitForFunction(() => document.querySelector('#earnGbp').textContent.trim() === '£4,140.00');
  assert.strictEqual((await cell(b, 'Commission Amount (£)').textContent()).replace(/\s+/g, ' ').trim(), 'on gross 1,200.00');
  // Undo puts the basis back with one Ctrl+Z.
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => document.querySelector('#earnGbp').textContent.trim() === '£3,900.00');
  await page.keyboard.press('Control+y');
  await page.waitForFunction(() => document.querySelector('#earnGbp').textContent.trim() === '£4,140.00');

  // A percent incentive follows the basis: 10% of £1,500 at Rs 200 = Rs 30,000 on student a.
  await cell(a, 'Enrollment Incentive').click();
  await page.keyboard.type('10%');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.eg-box');
  await page.click('.eg-ok');
  await page.waitForFunction(() => document.querySelector('#sumTotalCommissions').textContent === '30,000.00');

  // Saved: the basis per student and the university's last answer.
  let saved;
  for (let i = 0; i < 40; i++) {
    saved = await (await ctx.request.get('/incentive/api/commissions')).json();
    if ((saved[b._id] || {}).uniCommissionBasis === 'gross' && (saved[a._id] || {}).enrollmentCommission === 10) break;
    await wait(250);
  }
  assert.strictEqual(saved[a._id].uniCommissionBasis, 'gross');
  assert.strictEqual(saved[b._id].uniCommissionBasis, 'gross');
  assert.strictEqual(saved[old._id].uniCommissionBasis, undefined, 'the old record was never changed');
  assert.strictEqual(saved._universityBasis['test basis university'], 'gross');

  // The Excel export: the five fee columns and "Commission on".
  await page.click('#exportExcelBtn');
  await page.waitForFunction(() => window.__excelRows.length > 3);
  const sheet = await page.evaluate(() => window.__excelRows.filter(Boolean).map((r) => Object.keys(r.cells).sort((x, y) => x - y).map((k) => r.cells[k].value)));
  const header = sheet[0];
  const at = header.indexOf('Gross Fee (£)');
  assert.deepStrictEqual(header.slice(at, at + 8), ['Gross Fee (£)', 'Scholarship (£)', 'Early Bird Discount (£)', 'Additional Discount (£)', 'Net Tuition Fee (£)', 'Commission %', 'Commission Amount (£)', 'Commission on']);
  const nameAt = header.indexOf('Student Name');
  const line = (st) => sheet.find((r) => r[nameAt] === [st['FIRST NAME'], st['LAST NAME']].filter(Boolean).join(' ').trim());
  assert.deepStrictEqual(line(a).slice(at, at + 8), [15000, 1500, 500, 1000, 12000, 10, 1500, 'Gross fee']);
  assert.deepStrictEqual(line(old).slice(at, at + 8), [15000, 1500, 500, 1000, 12000, 12, 1440, 'Net fee']);

  // Nothing spills at 1366, 910 or 2040 (the grid scrolls sideways inside its frame).
  for (const w of [1366, 910, 2040]) {
    await page.setViewportSize({ width: w, height: Math.round(w * 768 / 1366) });
    await page.waitForTimeout(150);
    assert.ok(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), `nothing spills sideways at ${w}`);
  }
  assert.deepStrictEqual(errors, []);
});

test('the fee columns show 0.00 for a scholarship or discount of 0 or left empty, never a blank (the owner, 8 Dec 2026)', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'counselor-incentive', 'index.html'), 'utf8');
  assert.ok(html.includes("td.textContent = value ? fmt(value) : (col.fee ? fmt(0) : '');"));
});

test('the Net or Gross question names the fee with its pence: £14,237.50, never £14,237.5 (8 Dec 2026 review)', () => {
  const src = html.match(/function poundsText\(n\) \{[^\n]*\}/);
  assert.ok(src, 'poundsText is on the page');
  const poundsText = new Function('round2', `${src[0]}; return poundsText;`)(calc.round2);
  assert.strictEqual(poundsText(14237.5), '£14,237.50');
  assert.strictEqual(poundsText(15000), '£15,000');
  assert.strictEqual(poundsText(12500.456), '£12,500.46');
  assert.strictEqual(poundsText(0), '£0');
});

test('in the browser: a Commission % above 100 is refused with its reason, and a save the server refuses is not retried for ever (8 Dec 2026 review)', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, visa } = await demoServer(t);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  assert.ok((await ctx.request.post('/incentive/api/unlock', { data: { password: GATE } })).ok());
  const page = await ctx.newPage();
  const refused = [];
  page.on('response', (r) => { if (r.status() === 400 && /\/api\/commissions\//.test(r.url())) refused.push(r.url()); });
  await page.goto('/incentive/');
  await page.waitForSelector('#rows tr');
  // The page opens on the season worked now (answer 73); these students are on the first intake.
  await page.locator('#tabs .tab, .tab').first().click();
  await page.waitForSelector(`#rows tr[data-id="${visa[0]._id}"]`);
  const heads = (await page.locator('#headRow th').allTextContents()).map((h) => h.replace(/\s*ⓘ\s*$/, '').trim());
  const cell = (st, label) => page.locator(`#rows tr[data-id="${st._id}"] td[data-ci="${heads.indexOf(label) - 1}"]`);
  const st = visa[0];
  // 150%: refused on the page, with the reason; no question is asked and nothing is sent.
  await cell(st, 'Commission %').click();
  await page.keyboard.type('150');
  await page.keyboard.press('Enter');
  assert.strictEqual(await page.locator('#gridHint').textContent(), 'A Commission % can be at most 100.');
  assert.strictEqual(await page.locator('dialog.ui-choose[open]').count(), 0, 'no Net or Gross question for a rate that cannot be');
  assert.strictEqual((await cell(st, 'Commission %').textContent()).trim(), '');
  // An amount the server refuses (a million crore): one request, the reason shown, the saved value back, never "retrying" for ever.
  await cell(st, 'Loan Incentive to Share (NPR)').click();
  await page.keyboard.type('5000000000000');
  await page.keyboard.press('Enter');
  assert.strictEqual(await page.locator('#gridHint').textContent(), 'That amount is too large.', 'refused on the page too');
  await cell(st, 'Enrollment Incentive').click();
  await page.keyboard.type('5000000000000');
  await page.keyboard.press('Enter');
  if (await page.locator('.eg-overlay').count()) await page.click('.eg-ok');
  await page.waitForFunction(() => /Not saved: That amount is too large\./.test(document.body.textContent), null, { timeout: 10000 });
  await wait(4500); // longer than the 3-second retry
  assert.strictEqual(refused.length, 1, 'the refused save was sent once, not retried');
  assert.doesNotMatch(await page.locator('#liveText').textContent(), /retrying/);
  assert.doesNotMatch(await cell(st, 'Enrollment Incentive').textContent(), /5,000,000,000,000/, 'the saved value is back');
});
