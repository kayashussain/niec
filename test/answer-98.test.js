// Answer 98 (the owner, 11 Dec 2026): the Application Team and the Mock Team move a student to every stage, forward or back, on every
// student they may change, with the rules every account has (shared/teams.js stageNeeds: CAS Stage needs the Payment Date, answer 77;
// Visa Issued the Visa Received Date; nothing filled in by itself, decision 2). The Follow-up Team stays as it is (answers 40 and 41);
// Business Development, agents and read-only accounts move nothing. All students are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { addAt } = require('./helpers/stage-proof');
const { freePort } = require('./helpers/free-port');
const Teams = require('../shared/teams');
const S = 'APPLICATION STATUS';
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const ASHA = { role: 'staff', departments: ['application'], username: 'asha' };
const BIKRAM = { role: 'staff', departments: ['mock'], username: 'bikram' };
const FOLLOW = { role: 'staff', departments: ['followup'] };

test('the rules: every stage offered to the Application and Mock Teams; the Follow-up Team, BD and read-only accounts unchanged', () => {
  for (const who of [ASHA, BIKRAM]) {
    for (const stage of Teams.ALL_STATUSES) {
      assert.deepStrictEqual(Teams.statusChoices(who, stage, Teams.ALL_STATUSES, { [S]: stage }), Teams.ALL_STATUSES, `${who.username} at ${stage}`);
    }
    assert.ok(Teams.movesEveryStage(who));
    // Forward with the needed days: allowed; without: refused in the plain words every account gets.
    const proof = { 'UNIVERSITY NAME': 'Test University', 'COURSE NAME': 'MSc Test', 'APPLICATION SUBMISSION DATE': '2026-09-01', 'OFFER RECEIVED DATE': '2026-09-20' };
    const noPay = Teams.checkMove(who, { [S]: 'Payment Stage', ...proof }, 'CAS Stage');
    assert.strictEqual(noPay.ok, false);
    // The same words as Admin, then who saves the day the team does not change (the review of the working day, 11 Dec 2026).
    assert.ok(noPay.message.startsWith(Teams.checkMove('admin', { [S]: 'Payment Stage', ...proof }, 'CAS Stage').message), 'the same words as Admin');
    assert.match(noPay.message, /Your team does not change this: Admin or the Manager saves it on the student card\.$/);
    assert.match(noPay.message, /can't go to CAS Stage yet[\s\S]*Payment Date/);
    assert.strictEqual(Teams.checkMove(who, { [S]: 'Payment Stage', ...proof, 'PAYMENT DATE': '2026-10-05' }, 'CAS Stage').ok, true);
    const full = { ...proof, 'PAYMENT DATE': '2026-10-05', 'CAS RECEIVED DATE': '2026-10-20' };
    assert.match(Teams.checkMove(who, { [S]: 'Visa Lodge', ...full }, 'Visa Issued').message, /Visa Received Date/);
    assert.strictEqual(Teams.checkMove(who, { [S]: 'Visa Lodge', ...full, 'VISA RECEIVED DATE': '2026-11-20' }, 'Visa Issued').ok, true);
    // Back: allowed (nothing to prove going back).
    for (const to of ['Inquiry', 'Application Stage', 'Mock Stage', 'Payment Stage']) {
      assert.strictEqual(Teams.checkMove(who, { [S]: 'CAS Stage', ...full }, to).ok, true, `${who.username}: CAS Stage back to ${to}`);
    }
    assert.strictEqual(Teams.checkMove(who, { [S]: 'Mock Stage' }, 'Not a stage').ok, false);
    // A failed Pre-CAS never goes to Payment Stage, for anyone.
    assert.match(Teams.checkMove(who, { [S]: 'Mock Stage', ...proof, 'PRE CAS INTERVIEW': 'Fail' }, 'Payment Stage').message, /Pre-CAS Interview is Fail/);
    // What the team cannot see on its All Students (the Payment, CAS and Visa days) is left to the server, never refused wrongly.
    assert.strictEqual(Teams.checkMove(who, { [S]: 'Payment Stage', ...proof }, 'CAS Stage', undefined, { unseen: true }).ok, true);
    assert.strictEqual(Teams.checkMove(who, { [S]: 'Payment Stage', ...proof, 'PAYMENT DATE': '' }, 'CAS Stage', undefined, { unseen: true }).ok, false, 'a blank it does see is refused');
  }
  // The Follow-up Team keeps its own moves (answers 40 and 41).
  assert.deepStrictEqual(Teams.statusChoices(FOLLOW, 'Inquiry', Teams.ALL_STATUSES, { [S]: 'Inquiry' }), ['Inquiry', 'Application Stage', 'Defer', 'Withdrawn']);
  assert.deepStrictEqual(Teams.statusChoices(FOLLOW, 'Payment Stage', Teams.ALL_STATUSES, { [S]: 'Payment Stage' }), ['Payment Stage']);
  assert.strictEqual(Teams.checkMove(FOLLOW, { [S]: 'Inquiry' }, 'Hold').ok, false);
  assert.ok(!Teams.movesEveryStage(FOLLOW));
  // Read-only accounts and Business Development never.
  for (const who of [{ role: 'agent', agentId: 'a1' }, { role: 'student' }]) {
    assert.ok(!Teams.movesEveryStage(who));
    assert.strictEqual(Teams.checkMove(who, { [S]: 'Inquiry' }, 'Application Stage').message, 'Your account can only view students.');
  }
  const bd = { role: 'staff', departments: ['bd'] };
  assert.ok(!Teams.movesEveryStage(bd));
  assert.strictEqual(Teams.checkMove(bd, { [S]: 'Inquiry' }, 'Application Stage').ok, false);
});

test('the page offers every stage to these teams, also on a student at another stage, and checks what it can see', () => {
  const app = read('student-details/app.js');
  assert.ok(app.includes('const everyStage = (r) => Boolean(r && isTeam() && !branchStudent(r) && Teams.movesEveryStage(me));'));
  assert.ok(app.includes('return stageLookOnly(row) ?'), 'the list of a student the team only looks at is the whole list for these teams');
  assert.ok(app.includes('Teams.checkMove(me, student, newVal, undefined, { unseen: true })'), 'the drop-down leaves unseen days to the server');
  const server = read('student-details/server.js');
  assert.ok(server.includes('if (!everyStage && !inViewNow(c.sheetId, row))'), 'the server takes a stage move on any student of an open intake');
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function boot(t) {
  const dir = tempDir('sr360-a98-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  const person = () => { let cookie = ''; return async (method, url, body) => {
    const res = await fetch(base + url, { method, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const tx = await res.text(); let json = null; try { json = JSON.parse(tx); } catch (e) { /* not JSON */ }
    return { status: res.status, json };
  }; };
  const admin = person();
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  await admin('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' });
  await admin('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' });
  const login = async (username, fields) => {
    const made = (await admin('POST', '/api/users', { username, name: username, email: '', ...fields })).json;
    const p = person();
    await p('POST', '/api/login', { username, password: made.temporaryPassword });
    await p('POST', '/api/login/new-password', { password: 'Team-Strong-2026' });
    return p;
  };
  const rowOf = async (id) => (await admin('GET', '/api/data')).json.sheets.flatMap((sh) => sh.rows).find((r) => r._id === id);
  // A stage move on All Students, as the page saves it (the person's own view, the stage changed).
  const move = async (who, id, to) => {
    const wb = (await who('GET', '/api/data')).json;
    wb.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r._id === id) r[S] = to; }));
    return who('POST', '/api/data', { baseRevision: wb.revision, sheets: wb.sheets, activeSheetId: wb.activeSheetId });
  };
  const fill = async (id, fields) => {
    const r = await admin('POST', `/api/cards/${encodeURIComponent(id)}/sheet`, { fields, confirmed: true });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  };
  return { admin, login, rowOf, move, fill };
}

test('the server: asha and bikram move forward with the needed days, are refused without them in plain words, and move back', { timeout: 180000 }, async (t) => {
  const { admin, login, rowOf, move, fill } = await boot(t);
  const asha = await login('asha', { departments: ['application'] });
  const bikram = await login('bikram', { departments: ['mock'] });
  const sunita = await login('sunita', { departments: ['followup'] });
  const at = async (stage, first) => addAt(admin, stage, { 'FIRST NAME': first, 'LAST NAME': 'Demo', 'CONTACT NUMBER': `98000${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`, 'STUDENT SOURCE': 'Visitor' });

  for (const [who, name] of [[bikram, 'bikram'], [asha, 'asha']]) {
    const id = await at('Mock Stage', name === 'asha' ? 'Anu' : 'Bina');
    // Mock Stage to Payment Stage: nothing more needed (moving there is not the payment, decision 2).
    let r = await move(who, id, 'Payment Stage');
    assert.strictEqual(r.status, 200, `${name}: ${JSON.stringify(r.json)}`);
    assert.strictEqual((await rowOf(id))[S], 'Payment Stage', `${name}: to Payment Stage`);
    assert.strictEqual((await rowOf(id))['PAYMENT DATE'] || '', '', 'no day written by the move');
    // CAS Stage without the Payment Date: refused, named, in the plain words.
    r = await move(who, id, 'CAS Stage');
    assert.strictEqual((await rowOf(id))[S], 'Payment Stage', `${name}: not to CAS Stage without the Payment Date`);
    const why = JSON.stringify(r.json);
    assert.ok(/can't go to CAS Stage yet/.test(why) && /Payment Date/.test(why), `${name}: the words: ${why}`);
    // With the Payment Date saved (by Admin, on the card's Payment tab): allowed.
    await fill(id, { 'PAYMENT DATE': '2026-10-05' });
    r = await move(who, id, 'CAS Stage');
    assert.strictEqual((await rowOf(id))[S], 'CAS Stage', `${name}: to CAS Stage with the Payment Date (${JSON.stringify(r.json)})`);
    // Visa Issued without the CAS and visa days: refused.
    await move(who, id, 'Visa Issued');
    assert.strictEqual((await rowOf(id))[S], 'CAS Stage', `${name}: not to Visa Issued without the days`);
    await fill(id, { 'CAS RECEIVED DATE': '2026-10-20', 'VISA RECEIVED DATE': '2026-11-20' });
    await move(who, id, 'Visa Issued');
    assert.strictEqual((await rowOf(id))[S], 'Visa Issued', `${name}: to Visa Issued with the days`);
    // Back: Visa Issued to Mock Stage, then Hold, then Inquiry.
    for (const to of ['Mock Stage', 'Hold', 'Inquiry']) {
      r = await move(who, id, to);
      assert.strictEqual((await rowOf(id))[S], to, `${name}: back to ${to} (${JSON.stringify(r.json)})`);
    }
    // The days saved stay as they were (a stage is not an event).
    assert.strictEqual((await rowOf(id))['PAYMENT DATE'], '2026-10-05');
  }

  // The Follow-up Team stays as it is: no move of a Payment Stage student.
  const pay = await at('Payment Stage', 'Pia');
  await move(sunita, pay, 'CAS Stage');
  assert.strictEqual((await rowOf(pay))[S], 'Payment Stage', 'the Follow-up Team does not move a Payment Stage student');
});
