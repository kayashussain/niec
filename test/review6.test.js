// Review 6 (10 Dec 2026): answers 73 to 75 as every team in the demo. The faults found, each fixed:
//   1. A branch's record of a student lost `hasCas` (a comment added for answer 73 swallowed it), so a deferred student's CAS Stage in
//      the new intake was never seen (branch-insights.js recordOf, journeyOf, episodesOf).
//   2. The card's tab strip ticked Payment ("Paid") for "pending" typed in Payment Date, which the Dashboard does not count and Details
//      to check lists as "Payment Date missing": the tick and the words now count only a real day (or an amount), as the Dashboard.
//   3. On a long commission table (Show all, or a search), editing, adding or removing one rate folded the table back to its first 50
//      rates and cleared the search, so the rate just changed went out of view. Show all and the search now stay.
//   4. The Dashboard's data line counted a student with a payment amount and no Payment Date, but its words named only the CAS or visa day.
// Every student, partner and rate here is made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const { journeyOf } = require('../student-details/branch-insights');
const { buildInsights } = require('../student-details/insights-engine');

const PASSWORD = 'Made-Up-Password-2026';
const S = 'APPLICATION STATUS';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser part skips itself */ }

test('a branch sees a student at Visa Lodge with no CAS day as past the CAS stage (hasCas kept)', () => {
  const row = { [S]: 'Visa Lodge', 'FIRST NAME': 'Made', 'LAST NAME': 'Up', 'APPLICATION SUBMISSION DATE': '2026-09-01', 'OFFER RECEIVED DATE': '2026-09-10' };
  const j = journeyOf({ row, card: {}, apps: [] }, '2026-12-10');
  assert.strictEqual(j.hasCas, true, 'Visa Lodge is past the CAS stage');
  const casDay = journeyOf({ row: { ...row, [S]: 'CAS Stage', 'CAS RECEIVED DATE': '2026-11-20' }, card: {}, apps: [] }, '2026-12-10');
  assert.strictEqual(casDay.hasCas, true, 'a CAS day');
  const before = journeyOf({ row: { ...row, [S]: 'Payment Stage' }, card: {}, apps: [] }, '2026-12-10');
  assert.strictEqual(before.hasCas, false);
});

test('the Dashboard\'s data line names a payment amount with no Payment Date among the missing Payment Dates', () => {
  const student = (extra) => ({ _id: `row-${crypto.randomBytes(4).toString('hex')}`, 'FIRST NAME': 'Made', 'LAST NAME': 'Up', ...extra });
  const wb = { sheets: [{ id: 'sheet-a', name: 'Jan Intake 2027', rows: [student({ [S]: 'Payment Stage', 'OFFER RECEIVED DATE': '2026-10-01', 'TUITION FEE DEPOSIT(1st Installment)': '3000' })] }] };
  const ins = buildInsights({ workbook: wb, sheetId: 'sheet-a' });
  const item = JSON.stringify(ins).match(/1 student with no Payment Date \([^)]*\)/);
  assert.ok(item, 'the student is counted');
  assert.match(item[0], /payment amount/, 'and the words say why');
});

function demoFolder(t) {
  const root = tempDir('sr360-review6-', t);
  const students = path.join(root, 'student-details');
  fs.mkdirSync(students, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'), { recursive: true });
  const { buildDemo } = require('../scripts/demo-data');
  const { hashPassword } = require('../shared/accounts');
  const { localDate } = require('../shared/server-utils');
  const demo = buildDemo({ today: localDate() });
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  // A CAS Stage student with "pending" typed in Payment Date and no amount, and one with a real payment day.
  const pending = sheet.rows.find((r) => r[S] === 'Payment Stage');
  Object.assign(pending, { [S]: 'CAS Stage', 'PAYMENT DATE': 'pending', 'CAS RECEIVED DATE': '2026-12-02', 'TUITION FEE DEPOSIT(1st Installment)': '' });
  const paid = sheet.rows.find((r) => r !== pending && isoDay(r['PAYMENT DATE']));
  const write = (name, data) => fs.writeFileSync(path.join(students, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  const hash = hashPassword(PASSWORD);
  const person = (username, name, role) => ({ id: crypto.randomBytes(8).toString('hex'), username, name, email: '', role, departments: [], passwordHash: hash, mustChangePassword: false, disabled: false, createdAt: new Date().toISOString() });
  write('users.json', { users: [person('owner', 'Owner Demo', 'admin'), person('chief', 'Chief Demo', 'manager')] });
  return { students, root, pending, paid };
}
function isoDay(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); }

test('in the browser: the card ticks Payment only for a real day; a long commission table keeps Show all and its search after a rate is edited',
  { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
    const { students, root, pending, paid } = demoFolder(t);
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
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));

    // 2. The card: "pending" is no payment (the Dashboard's rule); a real day is.
    const payTab = async (id) => {
      await p.goto(`${base}/student?id=${encodeURIComponent(id)}`);
      await p.waitForSelector('#sc-tab-payment');
      return { done: await p.locator('#sc-tab-payment .nc-tab-dot.is-done').count(), label: await p.locator('#sc-tab-payment').getAttribute('aria-label') };
    };
    const pend = await payTab(pending._id);
    assert.strictEqual(pend.done, 0, `no tick for "pending": ${pend.label}`);
    assert.doesNotMatch(pend.label, /, done,/);
    assert.ok(paid, 'the demo has a student with a payment day');
    assert.strictEqual((await payTab(paid._id)).done, 1, 'a real payment day is ticked');

    // 3. A long table: 72 made-up rates (12 universities, 6 levels), more than the first 50.
    const list = await (await ctx.request.get(base + '/api/b2b')).json();
    const partner = (Array.isArray(list) ? list : list.partners || []).find((x) => x.name === 'Adventus');
    const rows = [];
    for (let u = 1; u <= 12; u += 1) ['UG', 'PG', 'MRes', 'Top-up', 'IFP', 'Pre-Masters'].forEach((l, k) => rows.push({ university: `Madeup University ${String(u).padStart(2, '0')}`, level: l, commission: `${10 + k}%`, notes: '' }));
    const saved = await ctx.request.post(`${base}/api/b2b/${partner.id}/commission-structure`, { data: { intake: 'Jan Intake 2027', fileId: '', rows } });
    assert.strictEqual(saved.status(), 200, await saved.text());
    await p.goto(base + '/b2b-partners');
    await p.locator('.bp-row-name', { hasText: 'Adventus' }).first().click();
    await p.waitForSelector('.bp-sheet .cs-read');
    const later = p.locator('.bp-sheet .cs-group', { hasText: 'Madeup University 12' });
    assert.strictEqual(await later.isVisible(), false, 'the last university waits for Show all');
    await p.locator('.bp-sheet .cs-show-all').click();
    await later.locator('.cs-row-edit').first().click();
    await p.waitForSelector('dialog[open].cs-rate-dialog');
    await p.locator('dialog[open].cs-rate-dialog').getByLabel('Commission').fill('19%');
    await p.locator('dialog[open].cs-rate-dialog').getByRole('button', { name: 'Save' }).click();
    await p.waitForSelector('dialog[open].cs-rate-dialog', { state: 'detached' });
    await p.waitForFunction(() => [...document.querySelectorAll('.bp-sheet .cs-com-text')].some((e) => e.textContent === '19%'));
    assert.strictEqual(await p.locator('.bp-sheet .cs-group', { hasText: 'Madeup University 12' }).isVisible(), true, 'the rate just edited stays in view');
    assert.strictEqual(await p.locator('.bp-sheet .cs-show-all').isVisible(), false, 'Show all stays open');
    // The search stays too.
    await p.locator('.bp-sheet .cs-find').fill('University 07');
    await p.locator('.bp-sheet .cs-group', { hasText: 'Madeup University 07' }).locator('.cs-row-edit').first().click();
    await p.waitForSelector('dialog[open].cs-rate-dialog');
    await p.locator('dialog[open].cs-rate-dialog').getByLabel('Notes').fill('Made up note');
    await p.locator('dialog[open].cs-rate-dialog').getByRole('button', { name: 'Save' }).click();
    await p.waitForSelector('dialog[open].cs-rate-dialog', { state: 'detached' });
    await p.waitForFunction(() => [...document.querySelectorAll('.bp-sheet .cs-n')].some((e) => e.textContent === 'Made up note'));
    assert.strictEqual(await p.locator('.bp-sheet .cs-find').inputValue(), 'University 07', 'the search is kept');
    assert.strictEqual(await p.locator('.bp-sheet .cs-group:visible').count(), 1, 'and still filters the table');
    const entry = (await (await ctx.request.get(`${base}/api/b2b/${partner.id}`)).json()).commissionStructures.find((e) => e.intake === 'Jan Intake 2027');
    assert.strictEqual(entry.rows.filter((r) => r.commission === '19%').length, 1, 'one rate changed');
    assert.strictEqual(entry.rows.length, 72);
    assert.deepStrictEqual(errors, []);
  });

// Answer 76 (the owner, 10 Dec 2026, through the coordinator): a move to CAS Stage or later asks for the payment too (a real day of an
// installment, or an amount, as answer 73 counts one); a CAS or visa day is no longer taken as the payment. Every account, Admin too
// (stageNeeds holds for everyone since version 1.6); the page's warning (app.js missingDaysFor) says the same.
test('answer 76: moving to CAS Stage or later needs a saved payment; a CAS day is not one', () => {
  const Teams = require('../shared/teams');
  const admin = { role: 'admin', departments: [] };
  const casOnly = { [S]: 'Payment Stage', 'FIRST NAME': 'Made', 'CAS REQUESTED DATE': '2026-11-20', 'CAS RECEIVED DATE': '2026-12-01', 'VISA LODGE DATE': '2026-12-05' };
  for (const to of ['CAS Stage', 'Visa Lodge', 'Visa Rejected']) {
    const m = Teams.checkMove(admin, casOnly, to);
    assert.strictEqual(m.ok, false, `${to} without a payment`);
    assert.match(m.message, new RegExp(`can't go to ${to} yet\\. Please fill these first:\\n\\n• Payment Date`));
  }
  assert.ok(Teams.checkMove(admin, { ...casOnly, 'PAYMENT DATE': '2026-11-10' }, 'Visa Lodge').ok, 'a Payment Date');
  assert.ok(Teams.checkMove(admin, { ...casOnly, '3RD INSTALLMENT DATE': '2026-11-10' }, 'CAS Stage').ok, 'a later installment day');
  assert.ok(Teams.checkMove(admin, { ...casOnly, 'TUITION FEE DEPOSIT(1st Installment)': '2,500' }, 'CAS Stage').ok, 'an amount');
  assert.strictEqual(Teams.checkMove(admin, { ...casOnly, 'PAYMENT DATE': 'pending' }, 'CAS Stage').ok, false, '"pending" is no day');
  assert.strictEqual(Teams.rowProblem(casOnly, { ...casOnly, [S]: 'CAS Stage' }).startsWith("This student can't go to CAS Stage yet"), true, 'the server refuses the save');
  const app = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'app.js'), 'utf8');
  const paidLine = app.split('\n').find((l) => /const paid = has\('PAYMENT DATE'\)/.test(l));
  assert.doesNotMatch(paidLine, /CAS REQUESTED DATE|\|\| cas \|\|/, 'the page\'s warning takes no CAS day as the payment');
});
