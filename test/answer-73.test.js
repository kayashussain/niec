// The owner's answer 73 (10 Dec 2026, CLAUDE.md):
//   1. "Payment made" counts only a saved payment day: a CAS or visa day without a Payment Date is no payment (the Dashboard, the
//      branch figures, Events, the Follow-up step labels and the card agree), and the student is listed as "Payment Date missing".
//   2. Clearing Activity is Admin's only: the server refuses the Manager, whose page has no Clear button.
//   3. The Application Team's Missing details covers every open intake (the season worked now and later), newest first.
//   4. Every page with an intake choice opens on the season worked now (answer 10), not on the newest sheet.
// Made-up students and accounts only (scripts/demo-data.js).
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
const Teams = require('../shared/teams');
const IntakeWindow = require('../student-details/intake-window');
const { buildDashboard, progressOf, paymentDateMissing } = require('../student-details/dashboard-stats');
const { buildInsights } = require('../student-details/insights-engine');
const { syncFromWorkbook } = require('../counselor-incentive/incentive-data');

const ROOT = path.join(__dirname, '..');
const PASSWORD = 'Made-Up-Password-2026';
const S = 'APPLICATION STATUS';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const student = (extra) => ({ _id: `row-${crypto.randomBytes(4).toString('hex')}`, 'FIRST NAME': 'Made', 'LAST NAME': 'Up', ...extra });
// The season worked now and the one after it, named as the sheets name them ("January 2027", "May 2027"), from today's date: the
// test holds on any day.
const [NOW, NEXT] = IntakeWindow.readParts().map((p) => p.label);

test('a CAS or visa day without a Payment Date is no payment, and is a missing Payment Date', () => {
  const casNoPay = { [S]: 'CAS Stage', 'APPLICATION SUBMISSION DATE': '2026-09-01', 'OFFER RECEIVED DATE': '2026-09-10', 'CAS REQUESTED DATE': '2026-11-01', 'CAS RECEIVED DATE': '2026-11-20' };
  const p = progressOf(casNoPay, 'CAS Stage').reached;
  assert.strictEqual(p.paid, false, 'a CAS day is not a payment');
  assert.ok(p.cas && p.mock && p.offer && p.applied, 'the steps before the payment are still carried back');
  assert.strictEqual(paymentDateMissing(casNoPay), true);
  const visaNoPay = { [S]: 'Visa Issued', 'VISA LODGE DATE': '2026-11-25', 'VISA RECEIVED DATE': '2026-12-05' };
  assert.strictEqual(progressOf(visaNoPay, 'Visa Issued').reached.paid, false, 'a visa day is not a payment');
  const paid = { ...casNoPay, 'PAYMENT DATE': '2026-10-15' };
  assert.strictEqual(progressOf(paid, 'CAS Stage').reached.paid, true);
  assert.strictEqual(paymentDateMissing(paid), false);
  const asked = { [S]: 'CAS Stage', 'CAS REQUESTED DATE': '2026-11-01' };
  assert.strictEqual(progressOf(asked, 'CAS Stage').reached.paid, false, 'a CAS requested day is not a payment either');

  const wb = { sheets: [{ id: 'sheet-a', name: NOW, rows: [student(casNoPay), student(paid), student(visaNoPay)] }] };
  const d = buildDashboard(wb, { sheetId: 'sheet-a' });
  assert.strictEqual(d.kpis.paymentsMade, 1, 'the Dashboard counts only the student with a Payment Date');
  assert.strictEqual(d.kpis.casReceived, 3, 'a visa day proves the CAS');
  const ins = buildInsights({ workbook: wb, sheetId: 'sheet-a' });
  assert.strictEqual(ins.summary.paid, 1, 'only the student with a Payment Date has paid');
});

test('every page opens on the season worked now, not on the newest sheet; the open intakes are that season and later', () => {
  const sheets = [
    { id: 'sheet-old', name: 'Jan Intake 2020', rows: [] },
    { id: 'sheet-now', name: NOW, rows: [student({ [S]: 'Inquiry' })] },
    { id: 'sheet-next', name: NEXT, rows: [student({ [S]: 'Inquiry' })] },
  ];
  assert.strictEqual(Teams.newestSheet(sheets).id, 'sheet-next', 'the newest sheet is the next season');
  assert.strictEqual(Teams.workedSheet(sheets).id, 'sheet-now', 'the page opens on the season worked now');
  assert.deepStrictEqual(IntakeWindow.openSheets(sheets).map((s) => s.id), ['sheet-now', 'sheet-next']);
  assert.strictEqual(Teams.workedSheet([sheets[0]]).id, 'sheet-old', 'no sheet for the season: the newest, as before');
  // Fixed days: January 2027 until its last start month ends (March), then April/May.
  const fixed = [{ id: 'j', name: 'Jan Intake 2027', rows: [] }, { id: 'm', name: 'April/May 2027', rows: [] }];
  assert.strictEqual(Teams.workedSheet(fixed, new Date('2026-12-10T06:00:00Z')).id, 'j');
  assert.strictEqual(Teams.workedSheet(fixed, new Date('2027-03-20T06:00:00Z')).id, 'j');
  assert.strictEqual(Teams.workedSheet(fixed, new Date('2027-04-02T06:00:00Z')).id, 'm');
  const wb = { sheets };
  assert.strictEqual(buildDashboard(wb, {}).selected, 'sheet-now', 'the Dashboard');
  assert.strictEqual(buildInsights({ workbook: wb }).selected, 'sheet-now', 'the Dashboard\'s insights');
  assert.strictEqual(syncFromWorkbook(wb).worked, NOW, 'Incentive');
  // The pages: All Students, Events and Incentive read the same choice.
  const app = fs.readFileSync(path.join(ROOT, 'student-details/app.js'), 'utf8');
  assert.match(app, /W\.workedSheet\(shownSheets\(\)\)/, 'All Students opens on the worked season');
  assert.match(fs.readFileSync(path.join(ROOT, 'student-details/index.html'), 'utf8'), /<script src="intake-window\.js"><\/script>\s*<script src="teams\.js">/);
  const events = fs.readFileSync(path.join(ROOT, 'student-details/events-page.js'), 'utf8');
  assert.doesNotMatch(events, /localStorage\.(getItem|setItem)\(INTAKE_KEY/, 'Events no longer opens on the intake chosen last');
  assert.match(fs.readFileSync(path.join(ROOT, 'counselor-incentive/index.html'), 'utf8'), /syncRes\.worked/);
});

// The demo with its newest sheet renamed to the season worked now, a sheet of the next season added after it (newest), a student there
// with details missing, and a CAS Stage student whose payment day and amounts are taken away.
async function demoServer(t) {
  const root = tempDir('niec-answer-73-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  sheet.name = NOW;
  const casRow = sheet.rows.find((r) => r[S] === 'CAS Stage' && r['PAYMENT DATE']);
  ['PAYMENT DATE', 'TUITION FEE DEPOSIT(1st Installment)', 'TUITION FEE DEPOSIT(2nd Installment)', '2ND INSTALLMENT DATE'].forEach((c) => { casRow[c] = ''; });
  casRow['CAS REQUESTED DATE'] = casRow['CAS REQUESTED DATE'] || '2026-11-02';
  const nowApp = sheet.rows.find((r) => r[S] === 'Application Stage');
  nowApp.EMAIL = ''; // a gap on the season worked now
  const nextRow = { _id: 'row-next-0001' };
  sheet.columns.forEach((c) => { nextRow[c] = ''; });
  Object.assign(nextRow, { 'FIRST NAME': 'Nextseason', 'LAST NAME': 'Student', [S]: 'Application Stage', 'STUDENT SOURCE': 'Visitor' });
  demo.workbook.sheets.push({ ...sheet, id: `sheet-${(Date.now() + 1000).toString(36)}next`, name: NEXT, rows: [nextRow] });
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
  return { sheet, casRow, nowApp, nextRow, client };
}

test('the server: Activity cleared by Admin only, Missing details over every open intake, the pages open on the season worked now, a missing Payment Date listed', async (t) => {
  const { sheet, casRow, nowApp, nextRow, client } = await demoServer(t);
  const owner = await client('owner');
  const chief = await client('chief');
  const asha = await client('asha');

  // 2. Activity: the Manager reads it but never clears it.
  const chiefAct = await chief('GET', '/api/activity?limit=5');
  assert.strictEqual(chiefAct.status, 200);
  assert.strictEqual(chiefAct.json.canClear, false, 'the Manager is not offered Clear');
  const refused = await chief('POST', '/api/activity/clear', {});
  assert.strictEqual(refused.status, 403, 'the server refuses the Manager');
  assert.match(refused.json.error, /Only Admin can clear the activity/);
  assert.ok((await owner('GET', '/api/activity?limit=5')).json.canClear, 'Admin is offered Clear');
  assert.strictEqual((await owner('POST', '/api/activity/clear', {})).status, 200, 'Admin clears');
  assert.match(fs.readFileSync(path.join(ROOT, 'student-details/activity.html'), 'utf8'), /id="clear" hidden>/, 'the button starts hidden');

  // 3. The Application Team's Missing details: both open intakes, the newest first.
  const missing = (await asha('GET', '/api/today')).json.missing;
  const ids = missing.map((m) => m.id);
  assert.ok(ids.includes(nextRow._id), 'the next season\'s student');
  assert.ok(ids.includes(nowApp._id), 'the season worked now\'s student');
  const intakes = [...new Set(missing.map((m) => m.intake))];
  assert.deepStrictEqual(intakes, [NEXT, NOW], 'grouped by intake, newest first');

  // 4. The Dashboard and Events open on the season worked now.
  assert.strictEqual((await owner('GET', '/api/dashboard')).json.selected, sheet.id, 'the Dashboard');
  assert.strictEqual((await owner('GET', '/api/activities')).json.currentIntake, sheet.id, 'Events and marketing');

  // 1. A CAS day without a Payment Date: no payment, and Admin's Details to check says "Payment Date missing".
  const work = (await owner('GET', '/api/today')).json.work;
  const check = work.find((w) => w.key === 'check');
  const line = check.students.find((x) => x.id === casRow._id);
  assert.ok(line && /Payment Date missing/.test(line.detail), 'listed as Payment Date missing');
});
