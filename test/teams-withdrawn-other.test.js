// The owner, 7 Dec 2026: (1) the Application Team and the Mock Team move a student who will not go on to Withdrawn, from any stage
// they can see, with the reason asked and shown before it is written; (2) a task for the Mock Team can be "Other", in the giver's own
// words. All students are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { addAt } = require('./helpers/stage-proof');
const Teams = require('../shared/teams');
const Fields = require('../student-details/card-fields');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const S = 'APPLICATION STATUS';

const APP = { role: 'staff', departments: ['application'] };
const MOCK = { role: 'staff', departments: ['mock'] };
const FOLLOW = { role: 'staff', departments: ['followup'] };
const BRANCH = { role: 'staff', departments: ['chitwan'] };

// ---- the rules (shared/teams.js) ----

test('the Application Team and the Mock Team may move a student at any stage to Withdrawn, and to nothing new besides', () => {
  for (const who of [APP, MOCK]) {
    for (const stage of Teams.ALL_STATUSES.filter((s) => s !== 'Withdrawn')) {
      const row = { [S]: stage, 'FIRST NAME': 'W' };
      assert.ok(Teams.statusChoices(who, stage, Teams.ALL_STATUSES, row).includes('Withdrawn'), `${who.departments[0]}: ${stage} offers Withdrawn`);
      assert.strictEqual(Teams.checkMove(who, row, 'Withdrawn', stage).ok, true, `${who.departments[0]}: ${stage} to Withdrawn`);
    }
    // Stages that were never theirs: Withdrawn is the only way out.
    for (const stage of ['Inquiry', 'Payment Stage', 'CAS Stage', 'Visa Lodge', 'Visa Issued', 'Defer', 'Hold']) {
      assert.deepStrictEqual(Teams.statusChoices(who, stage, Teams.ALL_STATUSES, { [S]: stage }), [stage, 'Withdrawn'], `${who.departments[0]} at ${stage}`);
    }
    // Every other move stays refused.
    assert.strictEqual(Teams.checkMove(who, { [S]: 'Inquiry' }, 'Application Stage', 'Inquiry').ok, false);
    assert.strictEqual(Teams.checkMove(who, { [S]: 'Payment Stage' }, 'CAS Stage', 'Payment Stage').ok, false);
    assert.strictEqual(Teams.checkMove(who, { [S]: 'Visa Lodge' }, 'Visa Issued', 'Visa Lodge').ok, false);
    assert.ok(Teams.withdrawsAny(who));
    assert.ok(!Teams.withdrawsAny(who, { [S]: 'Withdrawn' }), 'not again');
  }
  // The moves they had stay as they were.
  assert.deepStrictEqual(Teams.statusChoices(APP, 'Application Stage', Teams.ALL_STATUSES).sort(), ['Application Stage', 'Defer', 'Hold', 'Mock Stage', 'Withdrawn'].sort());
  assert.deepStrictEqual(Teams.statusChoices(MOCK, 'Mock Stage', Teams.ALL_STATUSES).sort(), ['Defer', 'Hold', 'Mock Stage', 'PCI Failed', 'Payment Stage', 'Withdrawn'].sort());
  // Nobody else gains anything: the Follow-up Team, a branch on a student not its own, Admin's way is the sheet as before.
  assert.ok(!Teams.statusChoices(FOLLOW, 'Payment Stage', Teams.ALL_STATUSES, { [S]: 'Payment Stage' }).includes('Withdrawn'));
  assert.ok(!Teams.statusChoices(BRANCH, 'Payment Stage', Teams.ALL_STATUSES, { [S]: 'Payment Stage', 'STUDENT SOURCE': 'Visitor' }).includes('Withdrawn'));
  for (const who of [FOLLOW, BRANCH, 'admin', { role: 'manager' }]) assert.strictEqual(Teams.withdrawsAny(who), false);
  const both = Teams.MOVES.filter((m) => m.to === 'Withdrawn' && ['application', 'mock'].includes(m.dept));
  assert.strictEqual(both.length, new Set(both.map((m) => `${m.dept}|${m.from}`)).size, 'no move twice');
});

test('the page: Withdrawn on All Students goes through the reason window (no card button since answer 66); Other for the Mock Team', () => {
  const app = read('student-details/app.js');
  assert.ok(app.includes("if (isStatus && newVal === 'Withdrawn' && withdrawsHere(student))"), 'the Status drop-down opens the window');
  assert.ok(app.includes('window.Portal.withdrawDialog('), 'the reason window');
  assert.ok(app.includes("val === 'Withdrawn' && withdrawsHere(rows[rowIdx])) continue;"), 'never pasted without a reason');
  assert.ok(/lookOnly\(row\) \? \(withdrawsHere\(row\) \? \[\.\.\.new Set\(\[val, 'Withdrawn'\]\)\]/.test(app), 'a student the team only looks at offers Withdrawn alone');
  const card = read('student-details/student-page.js');
  // The owner, 8 Dec 2026 (answer 66): the card is the same for every team; Withdrawn is chosen in All Students' Application Status.
  assert.ok(!card.includes("'Move to Withdrawn'") && !card.includes('nc-withdraw'), 'no Move to Withdrawn button on the card');
  const ui = read('student-details/portal-ui.js');
  assert.ok(ui.includes("'Yes, move to Withdrawn'") && ui.includes('checkSummary(sure,'), 'shown and confirmed before it is written (answer 8)');
  assert.ok(ui.includes('/withdraw`, { reason: why, text: words, from:'), 'the window sends to the server, not the sheet');
  const assign = read('student-details/assign-task.js');
  assert.ok(assign.includes("teamId === 'mock' ? ['mock', 'mock-feedback', 'mock-booking', 'mock-precas', 'other']"), 'Other for the Mock Team');
  assert.ok(assign.includes("if (!words && tag.value() === 'other') return stop('Write what should be done.', text.wrap);"), 'Other needs the words, for every team');
  assert.ok(Fields.TASK_TAG_IDS.includes('other'));
});

// ---- the server, with made-up students ----

const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function boot(t) {
  const dir = tempDir('sr360-withdraw-');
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
  return { admin, login, rowOf };
}

test('the server: Withdrawn from any stage for both teams, with the reason and the words, written on Notes and history', { timeout: 180000 }, async (t) => {
  const { admin, login, rowOf } = await boot(t);
  const asha = await login('asha', { departments: ['application'] });
  const bikram = await login('bikram', { departments: ['mock'] });
  const sunita = await login('sunita', { departments: ['followup'] });
  const at = async (stage, first) => addAt(admin, stage, { 'FIRST NAME': first, 'LAST NAME': 'Demo', 'CONTACT NUMBER': `98000${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`, 'STUDENT SOURCE': 'Visitor' });
  const inquiry = await at('Inquiry', 'Ina');
  const application = await at('Application Stage', 'Abi');
  const mockStage = await at('Mock Stage', 'Mona');
  const payment = await at('Payment Stage', 'Pia');
  const visaLodge = await at('Visa Lodge', 'Vic');
  const withdraw = (who, id, body) => who('POST', `/api/students/${id}/withdraw`, body);
  const REASON = Fields.LOST_REASONS[0];

  // The card says where the button is shown.
  assert.strictEqual((await asha('GET', `/api/cards/${inquiry}`)).json.can.withdraw, true, 'the Application Team, on an Inquiry');
  assert.strictEqual((await bikram('GET', `/api/cards/${payment}`)).json.can.withdraw, true, 'the Mock Team, on a Payment Stage student');
  assert.notStrictEqual((await sunita('GET', `/api/cards/${inquiry}`)).json.can.withdraw, true, 'not the Follow-up Team (it has its own Withdrawn)');
  assert.notStrictEqual((await admin('GET', `/api/cards/${inquiry}`)).json.can.withdraw, true, 'Admin moves on All Students as before');

  // Both are asked for: the reason (from the fixed list) and what the student said. Nothing is written without them.
  assert.strictEqual((await withdraw(asha, inquiry, { text: 'Going with another agent.' })).status, 400);
  assert.strictEqual((await withdraw(asha, inquiry, { reason: 'Because', text: 'Going with another agent.' })).json.field, 'reason');
  assert.strictEqual((await withdraw(asha, inquiry, { reason: REASON, text: '  ' })).json.field, 'text');
  assert.strictEqual((await withdraw(asha, inquiry, { reason: REASON, text: 'x', from: 'Application Stage' })).status, 409, 'the page was out of date');
  assert.strictEqual((await rowOf(inquiry))[S], 'Inquiry', 'nothing written');
  // Not the Follow-up Team's way, not another team's.
  assert.strictEqual((await withdraw(sunita, inquiry, { reason: REASON, text: 'x' })).status, 403);

  // Inquiry to Withdrawn by the Application Team.
  const ok = await withdraw(asha, inquiry, { reason: REASON, text: 'Going with another agent this year.', from: 'Inquiry' });
  assert.strictEqual(ok.status, 200, JSON.stringify(ok.json));
  assert.strictEqual((await rowOf(inquiry))[S], 'Withdrawn');
  const card = (await admin('GET', `/api/cards/${inquiry}`)).json.card;
  const line = card.notes.find((n) => n.kind === 'stage' && n.text === `Moved to Withdrawn · Why: ${REASON}`);
  assert.ok(line, 'the line on Notes and history');
  assert.strictEqual(line.by, 'asha', 'who');
  assert.ok(!Number.isNaN(Date.parse(line.at)), 'when');
  assert.ok(card.notes.some((n) => n.text === 'Going with another agent this year.' && n.by === 'asha'), 'what the student said');
  assert.strictEqual(card.profile.lostReason, REASON);
  assert.strictEqual((await withdraw(asha, inquiry, { reason: REASON, text: 'again' })).status, 400, 'already at Withdrawn');
  // It is the Follow-up Team's own now (answer 41), as any Withdrawn student.
  assert.ok((await sunita('GET', '/api/followup')).json.students.some((s) => s.id === inquiry), 'on the Follow-up list');

  // Application Stage by the Application Team; Mock Stage, Payment Stage, Visa Lodge and Application Stage by the Mock Team.
  for (const [who, id, name] of [[asha, application, 'asha'], [bikram, mockStage, 'bikram'], [bikram, payment, 'bikram'], [bikram, visaLodge, 'bikram']]) {
    const before = (await rowOf(id))[S];
    const r = await withdraw(who, id, { reason: 'Family or personal decision', text: 'Will not go this intake.', from: before });
    assert.strictEqual(r.status, 200, `${name} from ${before}: ${JSON.stringify(r.json)}`);
    const after = await rowOf(id);
    assert.strictEqual(after[S], 'Withdrawn');
    assert.ok((await admin('GET', `/api/cards/${id}`)).json.card.notes.some((n) => n.kind === 'stage' && n.by === name && /^Moved to Withdrawn · Why: Family or personal decision$/.test(n.text)), `the line, by ${name}`);
  }
  const visaRow = await rowOf(visaLodge);
  assert.strictEqual(visaRow['VISA RECEIVED DATE'], '', 'a stage is not an event: no day written');

  // Any other stage they try is refused by the server: on the sheet, a student they only look at is not changed.
  const other = await at('Payment Stage', 'Oli');
  const wb = (await bikram('GET', '/api/data')).json;
  wb.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r._id === other) r[S] = 'CAS Stage'; }));
  await bikram('POST', '/api/data', { baseRevision: wb.revision, sheets: wb.sheets, activeSheetId: wb.activeSheetId });
  assert.strictEqual((await rowOf(other))[S], 'Payment Stage', 'the Mock Team cannot move a Payment Stage student on');
  const inq2 = await at('Inquiry', 'Ian');
  const wb2 = (await asha('GET', '/api/data')).json;
  wb2.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r._id === inq2) r[S] = 'Application Stage'; }));
  await asha('POST', '/api/data', { baseRevision: wb2.revision, sheets: wb2.sheets, activeSheetId: wb2.activeSheetId });
  assert.strictEqual((await rowOf(inq2))[S], 'Inquiry', 'the Application Team cannot move an Inquiry on');
});

test('the server: a task for the Mock Team can be Other, in the giver\'s words, and is done with what was done', { timeout: 120000 }, async (t) => {
  const { admin, login } = await boot(t);
  const bikram = await login('bikram', { departments: ['mock'] });
  const id = await addAt(admin, 'Mock Stage', { 'FIRST NAME': 'Tara', 'LAST NAME': 'Demo', 'CONTACT NUMBER': '9800012345', 'STUDENT SOURCE': 'Visitor' });
  const given = await admin('POST', `/api/cards/${id}/tasks`, { team: 'mock', tag: 'other', text: 'Ask the student to bring the original transcript' });
  assert.strictEqual(given.status, 200, JSON.stringify(given.json));
  const task = given.json.card.tasks.find((x) => x.text === 'Ask the student to bring the original transcript');
  assert.ok(task && task.tag === 'other' && task.team === 'mock');
  const today = (await bikram('GET', '/api/tasks')).json;
  assert.ok(JSON.stringify(today).includes('Ask the student to bring the original transcript'), 'on the Mock Team\'s Today');
  const done = await bikram('POST', `/api/cards/${id}/tasks/${task.id}`, { done: true, finish: { note: 'Asked on the phone; bringing it Monday.', next: 'none' } });
  assert.strictEqual(done.status, 200, JSON.stringify(done.json));
  assert.ok(done.json.card.tasks.find((x) => x.id === task.id).done, 'done');
});
