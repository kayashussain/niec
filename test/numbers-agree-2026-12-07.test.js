// Every number agrees (the night review of 7 Dec 2026, reviewer A): the same count in two places must be the same number. Faults held
// here, with the real server and made-up data only:
//   1 The Mock Team's Show numbers on All Students (in the mock interviews, passed, failed, pass ratio) were always the current intake's,
//     also under an earlier intake's name ("Sep Intake 2026 · 84 students" over January's 13 at Mock Stage). Live, where the newest
//     sheet is April/May 2027, the Mock Team read "1 in the mock interviews" on the January list while its Today said 8.
//   2 Partners: a Partner University saved under a short name (the tidy-up adds "OIEG") read 0 students and 0 visas while the same
//     students counted 8 under Oxford International Education Group on B2B partners and the Dashboard.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo } = require('../scripts/demo-data');
const Teams = require('../shared/teams');
const { partnerName } = require('../student-details/partner-names');
const { tempDir } = require('./helpers/temp-dir');

const PASSWORD = 'Made-Up-Password-2026';
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t) {
  const root = tempDir('niec-numbers-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('bikram', 'staff', ['mock']), person('asha', 'staff', ['application'])] });
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const login = async (username) => {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: PASSWORD }) });
    assert.ok(r.ok, `${username} logs in`);
    const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
    return async (url) => { const res = await fetch(base + url, { headers: { cookie } }); return { status: res.status, json: await res.json().catch(() => null) }; };
  };
  return { demo, login };
}

const named = (r) => String(r['FIRST NAME'] || '').trim() || String(r['LAST NAME'] || '').trim();
function mockFour(sheet) {
  const live = sheet.rows.filter(named);
  const passed = live.filter((r) => /^pass/i.test(String(r['PRE CAS INTERVIEW'] || '').trim())).length;
  const failed = live.filter((r) => /^fail/i.test(String(r['PRE CAS INTERVIEW'] || '').trim())).length;
  return { inMock: live.filter((r) => String(r['APPLICATION STATUS'] || '').trim() === 'Mock Stage').length, passed, failed };
}

test('Mock Team numbers count the intake All Students shows, and say which one', { timeout: 120000 }, async (t) => {
  const { demo, login } = await demoServer(t);
  const bikram = await login('bikram');
  const sheets = demo.workbook.sheets.filter((s) => !s.hidden);
  const current = Teams.newestSheet(sheets);
  const first = await bikram('/api/mock-numbers');
  assert.strictEqual(first.status, 200);
  assert.strictEqual(first.json.intake, current.id, 'with no intake named: the current intake, and it says so');
  assert.deepStrictEqual({ inMock: first.json.inMock, passed: first.json.passed, failed: first.json.failed }, mockFour(current));
  const earlier = sheets.filter((s) => s.id !== current.id);
  assert.ok(earlier.length, 'the demo has an earlier intake');
  for (const s of earlier) {
    const got = await bikram('/api/mock-numbers?intake=' + encodeURIComponent(s.id));
    assert.strictEqual(got.status, 200);
    assert.strictEqual(got.json.intake, s.id, `${s.name}: its own numbers`);
    assert.deepStrictEqual({ inMock: got.json.inMock, passed: got.json.passed, failed: got.json.failed }, mockFour(s), `${s.name}: counted from its own students`);
  }
  const unknown = await bikram('/api/mock-numbers?intake=sheet-none');
  assert.strictEqual(unknown.json.intake, current.id, 'an intake that is not there falls back to the current one');
  assert.strictEqual((await (await login('asha'))('/api/mock-numbers')).status, 403, 'still only for Admin, the Manager and the Mock Team');
});

test('All Students asks the Mock Team numbers of the intake on screen', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'app.js'), 'utf8');
  assert.match(src, /'\?intake=' \+ encodeURIComponent\(want\)/, 'an intake other than the current one is asked for by its id');
  assert.match(src, /d\.intake === want/, 'the answer is used only for the intake it was counted for');
});

test('Partners: a Partner University saved as OIEG counts the students of Oxford International Education Group', { timeout: 120000 }, async (t) => {
  const { demo, login } = await demoServer(t);
  const owner = await login('owner');
  const list = (await owner('/api/direct')).json;
  const unis = Array.isArray(list) ? list : (list.universities || list.partners || []);
  const oieg = unis.find((u) => u.name === 'OIEG');
  assert.ok(oieg, 'the tidy-up adds OIEG to the Partner Universities');
  const rows = demo.workbook.sheets.flatMap((s) => s.rows).filter(named);
  const through = rows.filter((r) => partnerName(String(r['UNIVERSITY PARTNER'] || '').trim()) === 'Oxford International Education Group');
  assert.ok(through.length > 0, 'demo students went through Oxford International Education Group');
  const stats = (await owner('/api/direct-stats')).json.stats[oieg.id];
  assert.strictEqual(stats.students, through.length, 'the same students as B2B partners and the Dashboard count');
  const b2b = (await owner('/api/b2b')).json.performance['oxford international education group'];
  assert.strictEqual(stats.students, b2b.students, 'Partner Universities and B2B partners agree');
  assert.strictEqual(stats.visas, b2b.visas, 'and so do their visas');
});
