// Every number the portal shows about the same students agrees (account A's numbers round, 10 Dec 2026). The demo with made-up students
// whose saved days disagree with their stage (a CAS day and no payment, an amount and no day, a visa refused while the stage is still
// Visa Lodge, a visa received and then Withdrawn, a branch student at each), checked page by page by scripts/numbers-check.js against
// the counts worked out from the saved days only (decision 2; answers 9, 73, 77).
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
const { buildDashboard, chaseRules, progressOf } = require('../student-details/dashboard-stats');
const { check } = require('../scripts/numbers-check');

const ROOT = path.join(__dirname, '..');
const PASSWORD = 'Made-Up-Password-2026';
const S = 'APPLICATION STATUS';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.parse(today() + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10);

// Students whose saved days are not what their stage suggests (each is a case the numbers must count by the day only).
function edgeRows(columns) {
  const blank = Object.fromEntries(columns.map((c) => [c, '']));
  let n = 0;
  const row = (o) => { n += 1; return { ...blank, 'FIRST NAME': 'Edge', 'LAST NAME': `Case${n}`, 'STUDENT SOURCE': 'Visitor', 'RECEIVING PARTNER': 'Head Office', 'UNIVERSITY NAME': 'University of West London', 'UNIVERSITY PARTNER': 'QA', 'APPLICATION SUBMISSION DATE': daysAgo(130), 'OFFER RECEIVED DATE': daysAgo(120), ...o, _id: `row-edge${n}` }; };
  const paidLodged = { 'PAYMENT DATE': daysAgo(100), 'CAS RECEIVED DATE': daysAgo(80), 'VISA LODGE DATE': daysAgo(75) };
  return [
    row({ [S]: 'CAS Stage', 'CAS REQUESTED DATE': daysAgo(70), 'CAS RECEIVED DATE': daysAgo(50) }), // a CAS day, no payment
    row({ [S]: 'Payment Stage', 'TUITION FEE DEPOSIT(1st Installment)': '2000' }), // an amount, no day
    row({ [S]: 'Withdrawn', ...paidLodged, 'VISA RECEIVED DATE': daysAgo(55) }), // a visa received, then withdrawn
    row({ [S]: 'Visa Lodge', ...paidLodged, 'VISA REFUSED DATE': daysAgo(40) }), // refused on the Visa tab, the stage not moved (answer 37)
    row({ [S]: 'Visa Issued', ...paidLodged }), // the stage, no visa day
    row({ [S]: 'Payment Stage', '2ND INSTALLMENT DATE': daysAgo(30) }), // the second installment's day only
    row({ [S]: 'CAS Stage', 'PAYMENT DATE': 'pending' }), // a word in a date
    row({ [S]: 'CAS Stage', 'STUDENT SOURCE': 'Chitwan Branch', 'RECEIVING PARTNER': 'Chitwan Branch', 'CAS RECEIVED DATE': daysAgo(50) }),
    row({ [S]: 'Visa Rejected', 'STUDENT SOURCE': 'Chitwan Branch', 'RECEIVING PARTNER': 'Chitwan Branch', 'PAYMENT DATE': '10/5/2026', 'CAS RECEIVED DATE': daysAgo(50), 'VISA LODGE DATE': daysAgo(45) }),
    row({ [S]: 'Application Stage', 'STUDENT SOURCE': '' }),
    row({ [S]: 'Visa Rejected', ...paidLodged, 'VISA RECEIVED DATE': daysAgo(55) }), // a visa day wins over the stage, as on the card
    row({ [S]: 'Mock Stage', 'PRE CAS INTERVIEW': 'Passed', 'STUDENT SOURCE': 'Agent', 'RECEIVING PARTNER': 'Koshi Career Centre (demo)' }),
    row({ [S]: 'Visa Lodge', 'STUDENT SOURCE': 'Palpa Branch', 'RECEIVING PARTNER': 'Palpa Branch', 'TUITION FEE DEPOSIT(1st Installment)': '1500', 'CAS RECEIVED DATE': daysAgo(70), 'VISA LODGE DATE': daysAgo(60) }),
    row({ [S]: 'PCI Failed', 'PRE CAS INTERVIEW': 'Fail', 'STUDENT SOURCE': 'Palpa Branch', 'RECEIVING PARTNER': 'Palpa Branch' }),
  ];
}

test('a visa refused on the Visa tab is a decision: never chased as "lodged with no decision"', () => {
  const nowMs = Date.parse(today() + 'T00:00:00Z');
  const refused = { [S]: 'Visa Lodge', 'PAYMENT DATE': daysAgo(100), 'CAS RECEIVED DATE': daysAgo(80), 'VISA LODGE DATE': daysAgo(75), 'VISA REFUSED DATE': daysAgo(40) };
  const keys = chaseRules(refused, 'Visa Lodge', progressOf(refused, 'Visa Lodge'), nowMs).map((r) => r.key);
  assert.ok(!keys.includes('visaWaiting'), 'a refused visa has its decision');
  const waiting = { ...refused, 'VISA REFUSED DATE': '' };
  assert.ok(chaseRules(waiting, 'Visa Lodge', progressOf(waiting, 'Visa Lodge'), nowMs).some((r) => r.key === 'visaWaiting'), 'a lodged visa with no decision still is');
  const wb = { sheets: [{ id: 'a', name: 'Jan Intake 2027', rows: [{ _id: 'r1', 'FIRST NAME': 'A', ...refused }, { _id: 'r2', 'FIRST NAME': 'B', ...waiting }] }] };
  const d = buildDashboard(wb, { sheetId: 'a' });
  assert.strictEqual((d.attention.find((x) => x.key === 'visaWaiting') || {}).count, 1, 'the Dashboard chases the one with no decision');
  assert.strictEqual(d.kpis.rejected, 1, 'and counts the other as refused');
});

test('every page shows the same numbers of the same students, for every account (scripts/numbers-check.js)', { timeout: 240000 }, async (t) => {
  const root = tempDir('niec-numbers-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  sheet.rows.push(...edgeRows(sheet.columns));
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, name, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'Owner Demo', 'admin', []), person('chief', 'Chief Demo', 'manager', []), person('asha', 'Asha Demo', 'staff', ['application']),
    person('bikram', 'Bikram Demo', 'staff', ['mock']), person('sunita', 'Sunita Demo', 'staff', ['followup']), person('chitwan', 'Chitwan Branch Demo', 'staff', ['chitwan']), person('palpa', 'Palpa Branch Demo', 'staff', ['palpa'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const r = await check({ base, user: 'owner', password: PASSWORD, teams: ['chief', 'asha', 'bikram', 'sunita', 'chitwan', 'palpa'] });
  assert.ok(r.checked > 300, `the numbers of every page are compared (${r.checked})`);
  assert.deepStrictEqual(r.problems, [], 'every number agrees');
});
