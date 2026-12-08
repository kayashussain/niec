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

// An additional payment (Incentive, answer 65) is dated with the day in Nepal, never the server's UTC day: one added at 1:45 am on
// 8 Dec 2026 in Kathmandu (20:00 UTC on 7 Dec) was shown, in the Excel file and to the Claude connector, as added on 7 Dec.
test('Incentive: an additional payment added early in the Nepal morning is dated that day, on the page, in Excel and for Claude', () => {
  const calc = require('../counselor-incentive/calc');
  const { createIncentiveTools } = require('../counselor-incentive/advisor-tools');
  const { syncFromWorkbook } = require('../counselor-incentive/incentive-data');
  assert.strictEqual(typeof calc.nepalDay, 'function', 'one rule for the Nepal day of a saved moment');
  assert.strictEqual(calc.nepalDay('2026-12-07T20:00:00.000Z'), '2026-12-08');
  assert.strictEqual(calc.nepalDay('2026-12-07T18:14:59.000Z'), '2026-12-07', 'one second before midnight in Kathmandu');
  assert.strictEqual(calc.nepalDay('2026-12-07T18:15:00.000Z'), '2026-12-08', 'midnight in Kathmandu');
  assert.strictEqual(calc.nepalDay(''), '');
  const tools = createIncentiveTools({
    getSync: () => syncFromWorkbook({ sheets: [{ id: 's1', name: 'Jan Intake 2027', rows: [{ _id: 'r1', 'FIRST NAME': 'Ram', [S]: 'Visa Issued', 'VISA RECEIVED DATE': '2026-11-03' }] }] }),
    getCommissions: () => ({ r1: { enrollmentCommission: 200 } }),
    getAdvances: () => ({ 'Jan Intake 2027': { additionalPayments: [{ id: 'a1', amount: 100, notes: 'Bonus', addedAt: '2026-12-07T20:00:00.000Z', addedBy: 'Owner' }] } }),
    getRate: () => null,
  });
  assert.match(tools.callTool('get_payment_summary', { intake: 'Jan Intake 2027' }).content[0].text, /"addedOn":"2026-12-08"/);
  const page = fs.readFileSync(path.join(ROOT, 'counselor-incentive', 'index.html'), 'utf8');
  assert.ok(!/String\(p\.(?:addedAt|editedAt)[^)]*\)\.slice\(0, 10\)/.test(page), 'the page never cuts the UTC day out of the moment');
  assert.strictEqual((page.match(/IncentiveCalc\.nepalDay\(p\.(?:addedAt|editedAt)\)/g) || []).length, 3, 'the line, its edit and the Excel row');
});

// Remarks are changed on the card since answer 66 (8 Dec 2026), and every card change is written in Notes and history with its values.
// A team without the Payment, CAS and Visa tabs sees a payment remark shortened everywhere; the note of Admin's change showed it whole.
test('Notes and history: Admin\'s change of a payment remark is shown to the Follow-up Team shortened, as the remark itself', { timeout: 120000 }, async (t) => {
  const { login, marked } = await boot(t, withdrawnAfterPayment);
  const owner = await login('owner');
  const sunita = await login('sunita');
  const id = marked.id;
  const own = await owner('POST', `/api/cards/${id}/sheet`, { fields: { REMARKS: `${PAID_REMARK} Called on 2 Dec.` }, seen: { REMARKS: PAID_REMARK } });
  assert.strictEqual(own.status, 200, JSON.stringify(own.json));
  const adminNotes = JSON.stringify((await owner('GET', `/api/cards/${id}`)).json.card.notes);
  assert.ok(adminNotes.includes('5,000'), 'Admin sees the whole remark in the note');
  const card = (await sunita('GET', `/api/cards/${id}`)).json;
  const notes = JSON.stringify(card.card.notes);
  assert.ok(!notes.includes('5,000') && !notes.includes('Flywire'), `the Follow-up Team's notes never show the payment: ${notes.slice(-400)}`);
  assert.ok(/Remarks: \\"1 Dec 2026: Payment made\.\\"/.test(notes), 'the change is still there, shortened as the remark is');
});

// Admin sets a student to Defer on All Students while a later intake exists: the page moves the student at once into the next intake,
// back at Inquiry (app.js tryMoveRowToDeferSheet, marked _deferredInto), and that is what one save sends. The server never saw "Defer",
// so Notes and history had no line at all, and the card did not say which intake the student was deferred from.
test('Admin\'s Defer into the next intake, sent in one save, is written in Notes and history with where the student came from', { timeout: 120000 }, async (t) => {
  const { login } = await boot(t);
  const owner = await login('owner');
  const wb = (await owner('GET', '/api/data')).json;
  const [from, to] = wb.sheets;
  const i = from.rows.findIndex((r) => r._id && String(r[S]).trim() === 'Inquiry');
  const row = from.rows[i];
  // As the page does it: out of this intake, into the next, at Inquiry, every cell and mark kept.
  from.rows.splice(i, 1);
  to.rows.push({ ...row, _deferredInto: to.id, [S]: 'Inquiry' });
  const r = await owner('POST', '/api/data', { sheets: wb.sheets, activeSheetId: from.id, baseRevision: wb.revision });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  const card = (await owner('GET', `/api/cards/${row._id}`)).json;
  const lines = (card.card.notes || []).filter((n) => n.kind === 'stage').map((n) => n.text);
  assert.ok(lines.some((l) => l === `Moved to ${to.name}, back at Inquiry (deferred from ${from.name})`), `the timeline says it: ${JSON.stringify(lines)}`);
  assert.strictEqual((card.card.follow || {}).from, from.name, 'the card says which intake the student came from');
});

// Edit profile showed the name, email and WhatsApp number as boxes to type in for every account that opens it; the server (rightly, by
// Teams.canEdit) refuses them for an account without those columns, such as the Follow-up Team on an inquiry it did not add, so Save
// ended in "Your team can't change Last name." The window now shows those details without offering them, as the other windows do.
test('Edit profile offers the name, email and phone only to an account the server lets change them', { timeout: 120000 }, async (t) => {
  const page = fs.readFileSync(path.join(ROOT, 'student-details', 'student-page.js'), 'utf8');
  const box = page.slice(page.indexOf("dialog('Edit profile'"), page.indexOf("group('Name');"));
  assert.ok(/if \(\/\^\[A-Z\]\/\.test\(key\) && !mayEdit\(key\)\) \{ input\.disabled = true;/.test(box), 'a sheet detail not in can.cols is not offered');
  const { login } = await boot(t);
  const sunita = await login('sunita');
  const list = (await sunita('GET', '/api/data')).json;
  const row = list.sheets.flatMap((s) => s.rows).find((r) => String(r[S]).trim() === 'Inquiry' && !r._addedByTeam);
  const card = (await sunita('GET', `/api/cards/${row._id}`)).json;
  assert.ok(card.can.edit && card.tabs.edit.profile, 'the Follow-up Team edits this inquiry\'s profile');
  assert.ok(!card.can.cols.includes('LAST NAME'), 'but not the name');
  const r = await sunita('POST', `/api/cards/${row._id}/sheet`, { fields: { 'LAST NAME': 'Typed' } });
  assert.strictEqual(r.status, 403, 'which the server refuses, so the window must not offer it');
});

// A save whose words are not words (an object whose toString is not a function, as only a hand-made request sends) was answered
// "The server could not finish this" (500) by the card's sheet, source, notes and options saves; it is refused as any wrong value is.
test('the card\'s saves answer a value that is not text with a refusal, never a server error', { timeout: 120000 }, async (t) => {
  const { login } = await boot(t);
  const owner = await login('owner');
  const id = (await owner('GET', '/api/data')).json.sheets.flatMap((s) => s.rows)[5]._id;
  const odd = { toString: 1 };
  for (const [part, body] of [['sheet', { fields: { REMARKS: odd } }], ['sheet', { addPayment: odd, fields: { 'PAYMENT DATE': odd } }], ['source', { source: odd }], ['notes', { text: odd, next: odd }], ['options', { university: odd, course: odd }]]) {
    const r = await owner('POST', `/api/cards/${id}/${part}`, body);
    assert.ok(r.status < 500, `${part}: ${r.status} ${JSON.stringify(r.json)}`);
  }
});
