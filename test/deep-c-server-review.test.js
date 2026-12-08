// The server-side review of 8 Dec 2026 (deep review C): faults found line by line, each proved here on a real server with the demo's
// made-up students. Nothing here is a real student.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const PASSWORD = 'Demo-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// A remark Student Recruit 360 wrote when a payment task was finished: the teams that do not see the Payment tab see it shortened.
const PAID_REMARK = '1 Dec 2026: Payment made on 1 Dec 2026, £5,000 through Flywire (1st Installment).';
const PAID_MASKED = '1 Dec 2026: Payment made.';

async function boot(t, change = () => {}) {
  const dir = tempDir('sr360-deep-c-');
  const students = path.join(dir, 'student-details');
  fs.mkdirSync(students, { recursive: true });
  fs.mkdirSync(path.join(dir, 'counselor-incentive'), { recursive: true });
  const { buildDemo } = require('../scripts/demo-data');
  const { hashPassword } = require('../shared/accounts');
  const { localDate } = require('../shared/server-utils');
  const demo = buildDemo({ today: localDate() });
  const marked = change(demo) || {};
  const write = (name, data) => fs.writeFileSync(path.join(students, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  const hash = hashPassword(PASSWORD);
  const person = (username, name, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name, email: '', role, departments, passwordHash: hash, mustChangePassword: false, disabled: false, createdAt: new Date().toISOString() });
  write('users.json', { users: [person('owner', 'Owner Demo', 'admin', []), person('sunita', 'Sunita Demo', 'staff', ['followup']),
    person('asha', 'Asha Demo', 'staff', ['application']), person('chitwan', 'Chitwan Branch Demo', 'staff', ['chitwan'])] });
  const port = await freePort();
  const env = { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: students, COUNSELOR_DATA_DIR: path.join(dir, 'counselor-incentive') };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(ROOT, 'student-details'), env, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  const login = async (username) => {
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } });
      const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      const tx = await res.text(); let json = null; try { json = JSON.parse(tx); } catch (e) { /* not JSON */ }
      return { status: res.status, json };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in`);
    return call;
  };
  return { login, marked };
}

// A Withdrawn student of the newest intake (the Follow-up Team's own, answer 41) whose Remarks Student Recruit 360 wrote at a payment.
function withdrawnAfterPayment(demo) {
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  const row = sheet.rows.find((r) => r._id && String(r[S]).trim() === 'Inquiry' && !/Branch$/.test(String(r['STUDENT SOURCE'] || '')));
  row[S] = 'Withdrawn';
  row.REMARKS = PAID_REMARK;
  return { id: row._id };
}

test('Follow-up Team, Remarks it sees shortened: not offered, refused without showing the payment, never written over', { timeout: 120000 }, async (t) => {
  const { login, marked } = await boot(t, (demo) => { const m = withdrawnAfterPayment(demo); demo.workbook.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r._id === m.id) r['PAYMENT DATE'] = '2026-12-01'; })); return m; });
  const owner = await login('owner');
  const sunita = await login('sunita');
  const id = marked.id;
  const card = await sunita('GET', `/api/cards/${id}`);
  assert.strictEqual(card.status, 200);
  assert.strictEqual(card.json.student.row.REMARKS, PAID_MASKED, 'the Follow-up Team sees the remark shortened');
  assert.ok(!card.json.can.cols.includes('REMARKS'), 'the card does not offer Remarks it cannot see whole');
  // Edit profile, as the page sends it: what the window said (`seen`) and the new words. Before the fix: 409, the whole remark in the message.
  const r = await sunita('POST', `/api/cards/${id}/sheet`, { fields: { REMARKS: `${PAID_MASKED} Called again.` }, seen: { REMARKS: PAID_MASKED }, seenProfile: {}, profileNext: {} });
  assert.ok(!JSON.stringify(r.json).includes('5,000'), `the answer never shows the payment the team does not see: ${JSON.stringify(r.json)}`);
  assert.strictEqual(r.status, 403, JSON.stringify(r.json));
  // Undo as putState sends it (no `seen`): before the fix, the short words were written over the whole remark.
  const undo = await sunita('POST', `/api/cards/${id}/sheet`, { fields: { REMARKS: PAID_MASKED }, undo: true });
  assert.strictEqual(undo.status, 403, JSON.stringify(undo.json));
  assert.strictEqual((await owner('GET', `/api/cards/${id}`)).json.student.row.REMARKS, PAID_REMARK, 'the whole remark is kept');
  // Admin still changes the whole remark on the card.
  const own = await owner('POST', `/api/cards/${id}/sheet`, { fields: { REMARKS: `${PAID_REMARK} Admin.` }, seen: { REMARKS: PAID_REMARK } });
  assert.strictEqual(own.status, 200, JSON.stringify(own.json));
});

test('a team never reads a payment day it does not see through the card\'s "changed meanwhile" message', { timeout: 120000 }, async (t) => {
  const { login, marked } = await boot(t, (demo) => { const m = withdrawnAfterPayment(demo); demo.workbook.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r._id === m.id) r['PAYMENT DATE'] = '2026-12-01'; })); return m; });
  const sunita = await login('sunita');
  const id = marked.id;
  // A payment day the team does not see is not read back through the "changed meanwhile" message.
  const probe = await sunita('POST', `/api/cards/${id}/sheet`, { fields: { 'PAYMENT DATE': '2026-12-05' }, seen: { 'PAYMENT DATE': '' }, confirmed: true });
  assert.ok(!JSON.stringify(probe.json).includes('2026-12-01') && !JSON.stringify(probe.json).includes('1 Dec 2026'), `no payment day in the answer: ${JSON.stringify(probe.json)}`);
  assert.strictEqual(probe.status, 403);
});
