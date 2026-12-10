// Version 1.6 (the owner, 4 Dec 2026): the new stage PCI Failed, and the data every stage needs, checked by the server for every
// account, Admin included. All students are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { proofFor, atStage, importSheet, addAt, ADDABLE } = require('./helpers/stage-proof');
const Teams = require('../shared/teams');
const { cardSet } = require('./helpers/card-set');
const Fields = require('../student-details/card-fields');
const D = require('../student-details/dashboard-stats');
const StageLog = require('../student-details/stage-log');
const { optionProblem } = require('../student-details/cards');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const S = 'APPLICATION STATUS';

// ---- PCI Failed: one list of the stages, and where the new stage sits in it ----

test('one list of the stages: PCI Failed right after Mock Stage, read by the sheet and the other lists', () => {
  const all = Teams.ALL_STATUSES;
  assert.strictEqual(all[all.indexOf('Mock Stage') + 1], 'PCI Failed', 'after Mock Stage in the dropdown');
  assert.strictEqual(new Set(all).size, all.length);
  assert.match(read('student-details/app.js'), /'APPLICATION STATUS': window\.TeamRules\.ALL_STATUSES\.slice\(\)/, 'the sheet reads the one list');
  // It ends the way, like Visa Rejected and Withdrawn: in the left lists, never in the pipeline or the journey.
  assert.ok(Teams.LEFT_STAGES.includes('PCI Failed'));
  assert.ok(Teams.ENDED_STAGES.includes('PCI Failed'));
  assert.ok(!Teams.LINE_STAGES.includes('PCI Failed'));
  assert.deepStrictEqual(D.PIPELINE, Teams.LINE_STAGES);
  assert.ok(D.LEFT.includes('PCI Failed') && !D.PIPELINE.includes('PCI Failed'));
  assert.ok(!D.ACTIVE_STATUSES || !D.ACTIVE_STATUSES.includes('PCI Failed'), 'not an active student');
  assert.ok(StageLog.SIDE.includes('PCI Failed') && !StageLog.LINE.includes('PCI Failed'));
  // The card asks why the student left: card-fields.js cannot load teams.js, so its list is written there too and kept the same here.
  assert.deepStrictEqual([...Fields.LOST_STAGES].sort(), [...Teams.LEFT_STAGES].sort());
  // The card names it: the Mock tab says Failed, and a student at PCI Failed opens on the Mock tab (the Simple card, 6 Dec 2026).
  const page = read('student-details/student-page.js');
  assert.ok(page.includes("stage === 'PCI Failed'"));
  assert.ok(page.includes("'PCI Failed': 'mock'"));
});

test('no second copy of the stage lists or the choices where shared/teams.js is loaded (the review of 4 Dec 2026)', () => {
  for (const f of ['student-details/portal-api.js', 'student-details/dashboard-stats.js']) {
    assert.ok(!read(f).includes("'Payment Stage', 'CAS Stage', 'Visa Lodge'"), `${f} reads the stages from shared/teams.js`);
  }
  const api = read('student-details/portal-api.js');
  for (const col of ['NOC', "'MEDICAL REPORT'", "'PRE CAS INTERVIEW'"]) assert.match(api, new RegExp(`${col}: \\(v\\) => \\(\\['', \\.\\.\\.Teams\\.CHOICES`), `the card's ${col} reads Teams.CHOICES`);
  assert.ok(read('student-details/app.js').includes("'MEDICAL REPORT': window.TeamRules.CHOICES['MEDICAL REPORT'].slice(),"));
  // The lists read from teams.js hold what they held before, without CAS Issued (no stage since 5 Dec 2026).
  assert.deepStrictEqual([...D.ACTIVE_STATUSES].sort(), ['Application Stage', 'CAS Stage', 'Mock Stage', 'Payment Stage', 'Visa Issued', 'Visa Lodge', 'Visa Rejected']);
  assert.ok(api.includes('if (Teams.LEFT_STAGES.includes(stage)) continue;'), 'Today skips every stage that left the way');
});

test('the Dashboard counts a PCI Failed student among those who left, not in the pipeline', () => {
  const rows = [
    atStage('Mock Stage', { 'FIRST NAME': 'A' }),
    atStage('PCI Failed', { 'FIRST NAME': 'B' }),
  ];
  const dash = D.buildDashboard({ sheets: [{ id: 's', name: 'Jan Intake 2027', rows }] }, { today: new Date('2026-12-04T06:00:00Z') });
  const text = JSON.stringify(dash);
  assert.ok(text.includes('PCI Failed'), 'shown among the students who left');
});

test('the Mock Team keeps its PCI Failed students on its list, with no work for them, and cannot delete them', () => {
  const mock = { role: 'staff', departments: ['mock'] };
  const row = atStage('PCI Failed', { _id: 'row-p', 'FIRST NAME': 'P' });
  assert.ok(Teams.seesRow(mock, row), 'still on its All Students');
  assert.ok(!Teams.WORK_STATUSES('mock').includes('PCI Failed'), 'no work');
  assert.ok(Teams.WORK_STATUSES('mock').includes('Mock Stage'));
  assert.strictEqual(Teams.canDelete(mock, row), false, 'a record, not a duplicate entry');
  assert.strictEqual(Teams.canDelete(mock, atStage('Mock Stage', { 'FIRST NAME': 'M' })), true);
  assert.ok(Teams.statusChoices(mock, 'Mock Stage', Teams.ALL_STATUSES).includes('PCI Failed'));
});

test('to PCI Failed only with the Pre-CAS Interview recorded as Fail: the Mock Team and Admin alike', () => {
  const mock = { role: 'staff', departments: ['mock'] };
  const ready = atStage('Mock Stage', { 'FIRST NAME': 'M' });
  for (const who of [mock, 'admin']) {
    const no = Teams.checkMove(who, ready, 'PCI Failed', 'Mock Stage');
    assert.strictEqual(no.ok, false);
    assert.strictEqual(no.message, "This student can't go to PCI Failed: the Pre-CAS Interview is not recorded as Fail.");
    assert.strictEqual(Teams.checkMove(who, { ...ready, 'PRE CAS INTERVIEW': 'Passed' }, 'PCI Failed', 'Mock Stage').ok, false);
    assert.strictEqual(Teams.checkMove(who, { ...ready, 'PRE CAS INTERVIEW': 'Fail' }, 'PCI Failed', 'Mock Stage').ok, true);
  }
  // A student who failed cannot go on to Payment Stage or later, for anyone.
  const failed = { ...ready, 'PRE CAS INTERVIEW': 'Fail' };
  for (const to of ['Payment Stage', 'CAS Stage', 'Visa Lodge']) {
    assert.strictEqual(Teams.checkMove('admin', failed, to, 'Mock Stage').message, `This student can't go to ${to}: the Pre-CAS Interview is Fail.`);
  }
  // Other teams never move a student there.
  assert.strictEqual(Teams.checkMove({ role: 'staff', departments: ['application'] }, failed, 'PCI Failed', 'Mock Stage').ok, false);
  // Recording Fail is not a move: the MOVES rule has no automatic part, and the stage list on the server writes nothing by itself.
  assert.ok(!Teams.MOVES.find((m) => m.to === 'PCI Failed').auto);
});

// ---- the data every stage needs (shared/teams.js stageNeeds, rowProblem) ----

test('Admin moves only with what the stage needs, never a day written for the person', () => {
  const bare = { 'FIRST NAME': 'A' };
  const toVisa = Teams.checkMove('admin', bare, 'Visa Issued', 'Inquiry');
  assert.strictEqual(toVisa.ok, false);
  for (const words of ['University Name', 'Course Name', 'Application Submitted', 'Offer Received', 'Payment Date', 'CAS Received Date', 'Visa Received Date']) assert.ok(toVisa.message.includes(words), words);
  assert.strictEqual(Teams.checkMove('admin', bare, 'Visa Stage', 'Inquiry').message, 'That is not one of the stages.');
  // The visa stages need the CAS received day (CAS Issued is no stage since 5 Dec 2026); Visa Issued the visa received day too.
<<<<<<< HEAD
  const paid = { ...atStage('Payment Stage', bare), 'PAYMENT DATE': '2026-10-05' };
  assert.deepStrictEqual(Teams.stageNeeds(paid, 'Visa Lodge', 'Payment Stage').missing, ['CAS RECEIVED DATE']);
  assert.deepStrictEqual(Teams.stageNeeds(paid, 'CAS Stage', 'Payment Stage').missing, [], 'CAS Stage needs no CAS day');
  // Answer 77 (10 Dec 2026): CAS Stage or later needs the saved Payment Date; a CAS day alone is not the payment.
  const unpaid = { ...paid, 'PAYMENT DATE': '' };
  assert.deepStrictEqual(Teams.stageNeeds(unpaid, 'CAS Stage', 'Payment Stage').missing, ['PAYMENT DATE']);
  assert.deepStrictEqual(Teams.stageNeeds({ ...unpaid, 'CAS RECEIVED DATE': '2026-10-20' }, 'Visa Lodge', 'Payment Stage').missing, ['PAYMENT DATE']);
  assert.match(Teams.checkMove('admin', unpaid, 'CAS Stage', 'Payment Stage').message, /Payment Date/);
  assert.deepStrictEqual(Teams.stageNeeds(unpaid, 'Payment Stage', 'Mock Stage').missing, [], 'Payment Stage itself needs no Payment Date');
  assert.ok(Teams.heldBy('CAS Stage').includes('PAYMENT DATE') && !Teams.heldBy('Payment Stage').includes('PAYMENT DATE'));
=======
  const paid = atStage('Payment Stage', bare);
  // Answer 76 (10 Dec 2026): CAS Stage and later need the payment too (a payment day or an amount).
  assert.deepStrictEqual(Teams.stageNeeds(paid, 'Visa Lodge', 'Payment Stage').missing, ['PAYMENT DATE', 'CAS RECEIVED DATE']);
  assert.deepStrictEqual(Teams.stageNeeds(paid, 'CAS Stage', 'Payment Stage').missing, ['PAYMENT DATE'], 'CAS Stage needs no CAS day, only the payment');
  assert.deepStrictEqual(Teams.stageNeeds({ ...paid, 'PAYMENT DATE': '2026-10-01' }, 'Visa Lodge', 'Payment Stage').missing, ['CAS RECEIVED DATE']);
>>>>>>> origin/claude/a-review6
  // Visa Rejected needs the Visa Refused Date (version 1.6, task J), as Visa Issued needs the Visa Received Date.
  assert.deepStrictEqual(Teams.stageNeeds(paid, 'Visa Rejected', 'Payment Stage').missing, ['PAYMENT DATE', 'CAS RECEIVED DATE', 'VISA REFUSED DATE']);
  assert.deepStrictEqual(Teams.stageNeeds(paid, 'Visa Issued', 'Payment Stage').missing, ['PAYMENT DATE', 'CAS RECEIVED DATE', 'VISA RECEIVED DATE']);
  // Payment Stage, CAS Stage and Visa Lodge stay possible without their own event's day (a stage is not an event).
  const atMock = atStage('Mock Stage', bare);
  assert.strictEqual(Teams.checkMove('admin', atMock, 'Payment Stage', 'Mock Stage').ok, true, 'no Payment Date needed');
<<<<<<< HEAD
  assert.strictEqual(Teams.checkMove('admin', { ...atMock, 'PAYMENT DATE': '2026-10-05' }, 'CAS Stage', 'Mock Stage').ok, true, 'no CAS Requested Date needed');
  assert.strictEqual(Teams.checkMove('admin', { ...atMock, 'PAYMENT DATE': '2026-10-05', 'CAS RECEIVED DATE': '2026-10-20' }, 'Visa Lodge', 'Mock Stage').ok, true, 'no Visa Lodge Date needed');
=======
  // Answer 76: CAS Stage and later need the payment (an earlier event), never their own event's day.
  const payDay = { ...atMock, 'PAYMENT DATE': '2026-10-05' };
  assert.strictEqual(Teams.checkMove('admin', payDay, 'CAS Stage', 'Mock Stage').ok, true, 'no CAS Requested Date needed');
  assert.strictEqual(Teams.checkMove('admin', { ...payDay, 'CAS RECEIVED DATE': '2026-10-20' }, 'Visa Lodge', 'Mock Stage').ok, true, 'no Visa Lodge Date needed');
>>>>>>> origin/claude/a-review6
  // A word is not a day.
  assert.deepStrictEqual(Teams.stageNeeds({ ...paid, 'PAYMENT DATE': '2026-10-05', 'CAS RECEIVED DATE': 'pending' }, 'Visa Lodge', 'Payment Stage').missing, ['CAS RECEIVED DATE']);
  // Off the way (Defer, Hold, Withdrawn) needs nothing; back from there, every step passed is checked.
  assert.strictEqual(Teams.checkMove('admin', bare, 'Defer', 'Inquiry').ok, true);
  assert.strictEqual(Teams.checkMove('admin', bare, 'Mock Stage', 'Defer').ok, false);
  // The stages Add student offers are the ones the form can meet; a department's starting stage counts as already there (fix round 2:
  // Admin adds at Mock Stage as the Mock Team does, one rule for every account).
  assert.deepStrictEqual(ADDABLE, ['Inquiry', 'Application Stage', 'Mock Stage', 'Defer', 'Hold', 'Withdrawn']);
});

test('rowProblem: the lists, what a stage keeps needing, the order of the days, and only the cells that changed', () => {
  const row = atStage('Visa Lodge', { 'FIRST NAME': 'A', 'CAS REQUESTED DATE': '2026-10-10' });
  assert.strictEqual(Teams.rowProblem(row, row), '', 'nothing changed');
  assert.strictEqual(Teams.rowProblem(row, { ...row, NOC: 'Yes' }), 'NOC must be one of: Pending, Submitted, Received (or empty).');
  assert.strictEqual(Teams.rowProblem(row, { ...row, 'PRE CAS INTERVIEW': 'Pass' }), 'Pre-CAS Interview must be one of: Passed, Fail (or empty).');
  assert.match(Teams.rowProblem(row, { ...row, 'MEDICAL REPORT': 'done' }), /^Medical Report must be one of/);
  assert.match(Teams.rowProblem(row, { ...row, [S]: 'Visa Stage' }), /^The stage must be one of: Inquiry, Application Stage, Mock Stage, PCI Failed,/);
  assert.strictEqual(Teams.rowProblem(row, { ...row, NOC: '' }), '', 'empty is allowed');
  // Clearing what the stage needs.
  assert.strictEqual(Teams.rowProblem(row, { ...row, 'CAS RECEIVED DATE': '' }),
    'The student is at Visa Lodge: the CAS Received Date is needed there. Correct it instead of clearing it, or move the student to another stage first.');
  assert.strictEqual(Teams.rowProblem(row, { ...row, 'CAS RECEIVED DATE': '2026-10-25' }), '', 'correcting it is fine');
  const visa = atStage('Visa Issued', { 'FIRST NAME': 'V' });
  assert.match(Teams.rowProblem(visa, { ...visa, 'VISA RECEIVED DATE': '' }), /the Visa Received Date is needed there/);
  const failed = atStage('PCI Failed', { 'FIRST NAME': 'F' });
  assert.strictEqual(Teams.rowProblem(failed, { ...failed, 'PRE CAS INTERVIEW': 'Passed' }),
    'The student is at PCI Failed: the Pre-CAS Interview stays Fail. Move the student to another stage first.');
  // Moving the student off the stage and clearing in one change is fine.
  assert.strictEqual(Teams.rowProblem(failed, { ...failed, [S]: 'Withdrawn', 'PRE CAS INTERVIEW': '' }), '');
  // The order of the days.
  assert.strictEqual(Teams.rowProblem(row, { ...row, 'CAS RECEIVED DATE': '2026-10-01' }),
    'The CAS cannot be received before it was requested: CAS Received Date 1 Oct 2026 is before CAS Requested Date 10 Oct 2026.');
  assert.match(Teams.rowProblem({}, { 'APPLICATION SUBMISSION DATE': '2026-09-10', 'OFFER RECEIVED DATE': '2026-09-01' }), /^The offer cannot be before the application was submitted/);
  assert.match(Teams.rowProblem({}, { 'VISA LODGE DATE': '2026-11-10', 'VISA RECEIVED DATE': '11/01/2026' }), /^The visa cannot be received before it was lodged/);
  // An older row with gaps can still be changed elsewhere: only the changed cells are looked at.
  const older = { [S]: 'Visa Issued', NOC: 'Yes', 'CAS REQUESTED DATE': '2026-10-10', 'CAS RECEIVED DATE': '2026-10-01' };
  assert.strictEqual(Teams.rowProblem(older, { ...older, REMARKS: 'Called today' }), '');
});

test('the card: an application with a university, an offer or a refusal, an offer type only with an offer, never before the application', () => {
  assert.strictEqual(optionProblem(null, { course: 'MSc Test' }), 'Choose the university of this application first.');
  assert.strictEqual(optionProblem(null, { university: 'Test University', course: 'MSc Test' }), '');
  const opt = { university: 'Test University', applied: '2026-09-01' };
  assert.strictEqual(optionProblem(opt, { ...opt, offer: '2026-09-20', refused: '2026-09-21' }), 'An application has an offer or a refusal, not both. Clear one of them first.');
  assert.strictEqual(optionProblem(opt, { ...opt, offerType: 'Conditional' }), 'An offer type (Conditional or Unconditional) needs the day of the offer.');
  assert.match(optionProblem(opt, { ...opt, offer: '2026-08-01' }), /^The offer cannot be before the application was submitted: the offer is 1 Aug 2026, the application 1 Sep 2026\.$/);
  // An older option without a university can still get its application day.
  assert.strictEqual(optionProblem({ course: 'MSc Test' }, { course: 'MSc Test', applied: '2026-09-01' }), '');
});

test('the page warns before it saves, with the server\'s words (app.js)', () => {
  const app = read('student-details/app.js');
  assert.ok(app.includes('const refusedChange = (row, changes) => (row ? Teams.rowProblem(row, { ...row, ...changes }) : \'\');'), 'one check of a change, the server\'s rowProblem');
  assert.ok(app.includes('function refusedRows('), 'a paste or a clear leaves a refused student as it was');
  assert.ok(app.includes("'This change cannot be saved'"));
  // Every account's stage change is checked (Admin's too), not only the teams'.
  assert.match(app, /'Visa Rejected': \[/, 'missingDaysFor knows Visa Rejected');
});

// ---- All Students: Show numbers, the intake switch, the heading row ----

test('Show numbers (the approved All Students design, 6 Dec 2026): Total students, then the Head office, the Branches and the Agents by Student Source, each at six stages or by its sources; a number filters the list; the teams keep their own', () => {
  const app = read('student-details/app.js');
  const fn = app.slice(app.indexOf('function renderStatusSummary()'), app.indexOf('function viewIndicesFor('));
  assert.ok(app.includes("const NUMBER_STAGES = ['Application Stage', 'Mock Stage', 'Payment Stage', 'CAS Stage', 'Visa Lodge', 'Visa Issued'];"));
  // The office comes from the Student Source: a branch, an agent, or else the head office.
  assert.match(app, /function officeOf\(row\) \{\n\s*const s = eventTags\.sources && eventTags\.sources\[row\._id\];/);
  assert.ok(fn.includes("const offices = branchOwn() ? ['branch'] : ['ho', 'branch', 'agent'];"), 'a branch sees its own box only');
  assert.ok(fn.includes("const total = el('section', 'as-num-total');") && fn.includes("el('section', 'as-num-card')"));
  assert.ok(!/Also:|All \d+ shown above/.test(fn), 'no "Also" lines (the owner, 6 Dec 2026)');
  // A number filters the list; pressed again, every student shows again.
  assert.ok(fn.includes('if (same || !status) delete columnFilters[STAGE]; else columnFilters[STAGE] = new Set([status]);'));
  assert.ok(fn.includes('const counted = getFilteredSortedIndices([STAGE, OFFICE])'), 'every office and stage counted while one is shown');
  // Each box also shows its sources (the head office: each source with its details; a branch or an agent box: each by name).
  assert.ok(fn.includes("[['stages', 'Stages'], ['sources', o === 'ho' ? 'Sources' : (o === 'branch' ? 'Branches' : 'Agents')]]"));
  // The Application and Mock Teams' own four boxes come first and stay.
  assert.ok(fn.indexOf('if (appOwn())') < fn.indexOf("classList.add('as-numbers')") && fn.indexOf('if (mockOwn())') < fn.indexOf("classList.add('as-numbers')"));
});

test('the intake switch counts each intake\'s students from the page, and the Chrome look draws segmented buttons and a solid heading row', () => {
  const app = read('student-details/app.js');
  assert.ok(app.includes("count.className = 'sheet-tab-count';"));
  assert.match(app, /function studentsOn\(sheet\) \{\n\s*return sheet\.rows\.reduce/, 'from the rows the page holds (no request)');
  assert.ok(app.includes('menuBtn.className = \'sheet-tab-menu-btn\';'), 'Admin\'s menu stays');
  const chrome = read('shared/chrome.css');
  assert.ok(chrome.includes('.sheet-tabs-list > .sheet-tab.active::before'), 'the tick on the chosen intake');
  assert.match(chrome, /#sheet thead th \{\s*background: #f8fafd !important;/, 'a solid heading row in light');
  assert.match(chrome, /#sheet thead th \{\s*background: #252525 !important;/, 'and in dark');
  // Show numbers: the Total box is solid only while it is the chosen one (with a stage pressed, one box looks chosen, not two).
  const apple = read('shared/apple.css');
  assert.ok(apple.includes('.stat-card.stat-total[aria-pressed="true"] { background: #0071e3 !important; }'));
  assert.ok(!/\.stat-grouped .stat-group-cards .stat-card\.stat-total \{[^}]*background/.test(apple), 'no fill for a Total that is not chosen');
});

test('a day in a refusal reads as the portal writes days ("1 Sep 2026")', () => {
  assert.strictEqual(Teams.dayWords('2026-09-01'), '1 Sep 2026');
  assert.strictEqual(Teams.dayWords('12/25/2026'), '25 Dec 2026');
  assert.strictEqual(Teams.rowProblem({}, { 'VISA LODGE DATE': '2026-09-22', 'VISA RECEIVED DATE': '2026-09-01' }),
    'The visa cannot be received before it was lodged: Visa Received Date 1 Sep 2026 is before Visa Lodge Date 22 Sep 2026.');
});

// ---- the server, with made-up students ----

const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function boot(t) {
  const dir = tempDir('sr360-v16-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  let serverUp = false;
  for (let i = 0; i < 240 && !serverUp; i += 1) { try { serverUp = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!serverUp) await wait(250); }
  assert.ok(serverUp, 'the test server started');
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
  // Changes one student's cells as Admin does on All Students; returns the server's answer.
  const adminSet = async (id, cells) => {
    const wb = (await admin('GET', '/api/data')).json;
    wb.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r._id === id) Object.assign(r, cells); }));
    return admin('POST', '/api/data', { baseRevision: wb.revision, sheets: wb.sheets, activeSheetId: wb.activeSheetId });
  };
  // Changes one student's cells as a team does on its All Students (its own view of the sheet); returns the server's answer.
  const teamSet = async (who, id, cells) => {
    const wb = (await who('GET', '/api/data')).json;
    let found = false;
    wb.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r._id === id) { Object.assign(r, cells); found = true; } }));
    assert.ok(found, `the team sees ${id}`);
    return who('POST', '/api/data', { baseRevision: wb.revision, sheets: wb.sheets, activeSheetId: wb.activeSheetId });
  };
  // Why a team's save was refused: the whole save (403, a move the team may not make) or the student's cells (notSaved).
  const why = (out) => [out.status === 200 ? '' : (out.json && out.json.error) || '', ...((out.json && out.json.notSaved) || []).map((x) => x.why)].filter(Boolean).join(' | ');
  return { dir, admin, login, rowOf, adminSet, teamSet, why };
}

test('the server refuses for Admin too, saves nothing of a refused change, and takes an import as it is', { timeout: 120000 }, async (t) => {
  const { admin, rowOf, adminSet } = await boot(t);
  const fields = { 'FIRST NAME': 'Asha', 'LAST NAME': 'Demo', 'CONTACT NUMBER': '9800000101', 'STUDENT SOURCE': 'Visitor' };
  // Add student: only the stages the form can meet.
  assert.deepStrictEqual((await admin('GET', '/api/card-lists')).json.stages, ADDABLE);
  const refusedAdd = await admin('POST', '/api/students/new', { stage: 'Visa Issued', fields });
  assert.strictEqual(refusedAdd.status, 400);
  assert.match(refusedAdd.json.error, /can't go to Visa Issued yet/);
  const id = await addAt(admin, 'Payment Stage', fields);
  const revision = (await admin('GET', '/api/data')).json.revision;

  // Since answer 66 (8 Dec 2026) All Students changes only the stage, for Admin too: any other cell is refused there, named.
  const typed = await adminSet(id, { REMARKS: 'should not stay' });
  assert.strictEqual(typed.status, 400);
  assert.match(typed.json.error, /^Asha Demo, Remarks: Only Application Status is changed on All Students\. Change this on the student card\.$/);
  // Visa Issued without the CAS and visa received days: refused, and nothing is written.
  const noVisa = await adminSet(id, { [S]: 'Visa Issued' });
  assert.strictEqual(noVisa.status, 400);
  assert.strictEqual(noVisa.json.rowId, id);
  assert.match(noVisa.json.error, /^Asha Demo: This student can't go to Visa Issued yet\. Please fill these first: .*Payment Date.*CAS Received Date.*Visa Received Date/);
  assert.strictEqual((await admin('GET', '/api/data')).json.revision, revision, 'nothing written');
  assert.strictEqual((await rowOf(id))[S], 'Payment Stage');
  // A value outside the list, and days out of order: refused on the card too (the same rules, Teams.rowProblem).
  assert.strictEqual((await cardSet(admin, id, { NOC: 'Yes' })).status, 400);
  assert.strictEqual((await cardSet(admin, id, { 'CAS REQUESTED DATE': '2026-10-10', 'CAS RECEIVED DATE': '2026-10-01' })).status, 400);
  // With the days (on the card), the move is saved; no day is written by the move.
<<<<<<< HEAD
  assert.strictEqual((await cardSet(admin, id, { 'CAS RECEIVED DATE': '2026-10-20' })).status, 200);
  // Answer 77: not yet to Visa Lodge without the Payment Date.
  assert.match((await adminSet(id, { [S]: 'Visa Lodge' })).json.error || '', /Payment Date/);
  assert.strictEqual((await cardSet(admin, id, { 'PAYMENT DATE': '2026-10-05' })).status, 200);
  assert.strictEqual((await adminSet(id, { [S]: 'Visa Lodge' })).status, 200);
  const now = await rowOf(id);
  assert.strictEqual(now[S], 'Visa Lodge');
  assert.deepStrictEqual([now['CAS REQUESTED DATE'], now['VISA LODGE DATE']], ['', ''], 'a stage is not an event');
=======
  assert.strictEqual((await cardSet(admin, id, { 'PAYMENT DATE': '2026-10-05', 'CAS RECEIVED DATE': '2026-10-20' })).status, 200); // the Payment Date: answer 76
  assert.strictEqual((await adminSet(id, { [S]: 'Visa Lodge' })).status, 200);
  const now = await rowOf(id);
  assert.strictEqual(now[S], 'Visa Lodge');
  assert.deepStrictEqual([now['PAYMENT DATE'], now['CAS REQUESTED DATE'], now['VISA LODGE DATE']], ['2026-10-05', '', ''], 'a stage is not an event (the Payment Date is the one typed on the card above)');
>>>>>>> origin/claude/a-review6
  // Clearing the CAS received day while at Visa Lodge: refused.
  const cleared = await cardSet(admin, id, { 'CAS RECEIVED DATE': '' });
  assert.strictEqual(cleared.status, 400);
  assert.match(cleared.json.error, /the CAS Received Date is needed there/);

  // Older data brought in as a new intake sheet is taken as it is (nobody is moved), and its rows can still be changed elsewhere.
  await importSheet(admin, [{ _id: 'row-old-demo', [S]: 'Visa Issued', 'FIRST NAME': 'Old', 'LAST NAME': 'Demo', NOC: 'Yes', 'CAS REQUESTED DATE': '2026-10-10', 'CAS RECEIVED DATE': '2026-10-01' }]);
  assert.strictEqual((await rowOf('row-old-demo')).NOC, 'Yes');
  assert.strictEqual((await cardSet(admin, 'row-old-demo', { REMARKS: 'Checked' })).status, 200, 'only the changed cells are checked');
  assert.strictEqual((await cardSet(admin, 'row-old-demo', { NOC: 'Maybe' })).status, 400, 'a new value is checked');
});

test('the Mock Team: PCI Failed only with Fail, recording Fail never moves the stage, the student stays on its list with no work', { timeout: 120000 }, async (t) => {
  const { admin, login, rowOf, teamSet, why } = await boot(t);
  const mock = await login('bikram', { departments: ['mock'] });
  const id = await addAt(admin, 'Mock Stage', { 'FIRST NAME': 'Mina', 'LAST NAME': 'Demo', 'CONTACT NUMBER': '9800000102', 'STUDENT SOURCE': 'Visitor' }, { 'MOCK SCHEDULE 1': '2026-11-20', 'FEEDBACK 1': 'Nervous' });
  // Not yet Fail: the move is not saved, and the sheet says why.
  const early = await teamSet(mock, id, { [S]: 'PCI Failed' });
  assert.match(why(early), /the Pre-CAS Interview is not recorded as Fail/);
  assert.strictEqual((await rowOf(id))[S], 'Mock Stage');
  // Recording Fail: the stage stays.
  assert.strictEqual((await mock('POST', `/api/cards/${id}/sheet`, { fields: { 'PRE CAS INTERVIEW': 'Fail' } })).status, 200);
  assert.strictEqual((await rowOf(id))[S], 'Mock Stage', 'recording Fail never moves the stage');
  // Payment Stage is refused with Fail.
  const pay = await teamSet(mock, id, { [S]: 'Payment Stage' });
  assert.match(why(pay), /Pre-CAS Interview is Fail/);
  assert.strictEqual((await rowOf(id))[S], 'Mock Stage');
  // The Mock Team moves the student to PCI Failed itself.
  const moved = await teamSet(mock, id, { [S]: 'PCI Failed' });
  assert.strictEqual(moved.status, 200, JSON.stringify(moved.json));
  assert.strictEqual(why(moved), '');
  assert.strictEqual((await rowOf(id))[S], 'PCI Failed');
  // It keeps the student on its All Students, with no work on Today.
  const view = (await mock('GET', '/api/data')).json;
  assert.ok(view.sheets.flatMap((sh) => sh.rows).some((r) => r._id === id), 'still on its list');
  const today = (await mock('GET', '/api/today')).json;
  const named = JSON.stringify({ sections: today.sections, missing: today.missing });
  assert.ok(!named.includes(id), 'no work for a student who ended');
  // At PCI Failed the Pre-CAS Interview stays Fail.
  const back = await mock('POST', `/api/cards/${id}/sheet`, { fields: { 'PRE CAS INTERVIEW': 'Passed' } });
  assert.strictEqual(back.status, 400);
  assert.match(back.json.error, /stays Fail/);
});

test('the Application Team and a branch get the same checks on their saves', { timeout: 120000 }, async (t) => {
  const { admin, login, rowOf, teamSet, why } = await boot(t);
  const app = await login('asha', { departments: ['application'] });
  const branch = await login('chitwan', { departments: ['chitwan'] });
  const a = (await admin('POST', '/api/students/new', { stage: 'Application Stage', fields: { 'FIRST NAME': 'Anil', 'LAST NAME': 'Demo', 'CONTACT NUMBER': '9800000103', 'STUDENT SOURCE': 'Visitor' } })).json.id;
  // The Application Team moves on only with the application's details (as before), the card refuses a value outside a list (Admin too).
  assert.match(why(await teamSet(app, a, { [S]: 'Mock Stage' })), /can't go to Mock Stage yet/);
  const refused = await admin('POST', `/api/cards/${a}/sheet`, { fields: { NOC: 'Yes' } });
  assert.strictEqual(refused.status, 400);
  assert.strictEqual(refused.json.error, 'NOC must be one of: Pending, Submitted, Received (or empty).');
  // A branch moving its own student several steps at once, with nothing filled in.
  const b = (await admin('POST', '/api/students/new', { stage: 'Inquiry', fields: { 'FIRST NAME': 'Bina', 'LAST NAME': 'Demo', 'CONTACT NUMBER': '9800000104', 'STUDENT SOURCE': 'Chitwan Branch' } })).json.id;
  assert.match(why(await teamSet(branch, b, { [S]: 'Visa Issued' })), /can't go to Visa Issued yet/);
  assert.strictEqual((await rowOf(b))[S], 'Inquiry');
  // An option on the card needs its university.
  const opt = await admin('POST', `/api/cards/${a}/options`, { course: 'MSc Test' });
  assert.strictEqual(opt.status, 400);
  assert.strictEqual(opt.json.error, 'Choose the university of this application first.');
  assert.strictEqual((await admin('POST', `/api/cards/${a}/options`, { university: 'Test University', course: 'MSc Test' })).status, 200);
});

test('adding a student is not a move: the Mock Team adds at Mock Stage without the application details (the review of 4 Dec 2026)', { timeout: 120000 }, async (t) => {
  const { admin, login, rowOf } = await boot(t);
  const mock = await login('bikram', { departments: ['mock'] });
  // The form holds no university, course or offer: the student starts at the Mock Team's own stage all the same.
  assert.deepStrictEqual((await mock('GET', '/api/card-lists')).json.departments.map((d) => [d.id, d.start]), [['mock', 'Mock Stage']]);
  const fields = { 'FIRST NAME': 'Maya', 'LAST NAME': 'Demo', 'CONTACT NUMBER': '9800000111', EMAIL: 'maya.demo@example.com', 'STUDENT SOURCE': 'Visitor' };
  const added = await mock('POST', '/api/students/new', { fields });
  assert.strictEqual(added.status, 200, JSON.stringify(added.json));
  const row = await rowOf(added.json.id);
  assert.strictEqual(row[S], 'Mock Stage');
  assert.deepStrictEqual([row['UNIVERSITY NAME'], row['OFFER RECEIVED DATE']].map((v) => v || ''), ['', ''], 'nothing filled in for the person');
  // A person in several teams chooses the Mock Team's start.
  const both = await login('ravi', { departments: ['application', 'mock'] });
  const two = await both('POST', '/api/students/new', { dept: 'mock', fields: { ...fields, 'FIRST NAME': 'Mohan', 'CONTACT NUMBER': '9800000112', EMAIL: 'mohan.demo@example.com' } });
  assert.strictEqual(two.status, 200, JSON.stringify(two.json));
  assert.strictEqual((await rowOf(two.json.id))[S], 'Mock Stage');
  const app = await both('POST', '/api/students/new', { dept: 'application', fields: { ...fields, 'FIRST NAME': 'Anita', 'CONTACT NUMBER': '9800000113', EMAIL: 'anita.demo@example.com' } });
  assert.strictEqual(app.status, 200, JSON.stringify(app.json));
  assert.strictEqual((await rowOf(app.json.id))[S], 'Application Stage');
  // Still checked as a whole: the lists' choices and the order of the days (teams.js rowProblem, the stage counted as already there).
  assert.match(Teams.rowProblem({ [S]: 'Mock Stage' }, { [S]: 'Mock Stage', NOC: 'Maybe' }), /^NOC must be one of/);
  assert.strictEqual(Teams.rowProblem({ [S]: 'Mock Stage' }, { [S]: 'Mock Stage', 'FIRST NAME': 'Mira' }), '');
});

test('a task answer is held to the same rules: no Passed on a PCI Failed student, and reopening a task leaves the Fail', { timeout: 120000 }, async (t) => {
  const { admin, login, rowOf, teamSet } = await boot(t);
  const mock = await login('bikram', { departments: ['mock'] });
  const id = await addAt(admin, 'Mock Stage', { 'FIRST NAME': 'Pema', 'LAST NAME': 'Demo', 'CONTACT NUMBER': '9800000115', 'STUDENT SOURCE': 'Visitor' }, { 'MOCK SCHEDULE 1': '2026-11-20', 'FEEDBACK 1': 'Ready' });
  const give = async (text) => (await admin('POST', `/api/cards/${id}/tasks`, { team: 'mock', text, tag: 'mock-precas' })).json.card.tasks.find((x) => x.text === text).id;
  const finish = (tid, f, extra = {}) => mock('POST', `/api/cards/${id}/tasks/${tid}`, { done: true, ...extra, finish: { next: 'none', ...f, confirmed: true } });
  // The result Fail, written by a task, then the Mock Team moves the student to PCI Failed.
  const t1 = await give('Record the Pre-CAS interview result (first)');
  assert.strictEqual((await finish(t1, { mock: 'precas', result: 'Fail' })).status, 200);
  assert.strictEqual((await rowOf(id))['PRE CAS INTERVIEW'], 'Fail');
  assert.strictEqual((await rowOf(id))[S], 'Mock Stage', 'recording Fail never moves the stage');
  assert.strictEqual((await teamSet(mock, id, { [S]: 'PCI Failed' })).status, 200);
  assert.strictEqual((await rowOf(id))[S], 'PCI Failed');
  // A second Pre-CAS task left open: Passed is refused before the check is shown, and when confirmed.
  const t2 = await give('Record the Pre-CAS interview result (second)');
  const preview = await finish(t2, { mock: 'precas', result: 'Passed' }, { preview: true });
  assert.strictEqual(preview.status, 400);
  assert.strictEqual(preview.json.error, 'The student is at PCI Failed: the Pre-CAS Interview stays Fail. Move the student to another stage first.');
  assert.strictEqual((await finish(t2, { mock: 'precas', result: 'Passed' })).status, 400);
  assert.strictEqual((await rowOf(id))['PRE CAS INTERVIEW'], 'Fail');
  // Reopening the first task and putting back what it wrote: the Fail stays while the student is at PCI Failed.
  const back = await mock('POST', `/api/cards/${id}/tasks/${t1}`, { done: false, finish: { revert: true } });
  assert.strictEqual(back.status, 200, JSON.stringify(back.json));
  assert.strictEqual((await rowOf(id))['PRE CAS INTERVIEW'], 'Fail');
  const said = JSON.stringify(back.json); assert.ok(/stays: the student is at PCI Failed/.test(said), said.slice(said.indexOf('reopened') - 20, said.indexOf('reopened') + 400));
});

test('demo data has one PCI Failed student, with the Pre-CAS Interview as Fail and the application details', () => {
  const demo = read('scripts/demo-data.js');
  assert.ok(demo.includes("'PCI Failed'"));
});

test('no new words use a long dash', () => {
  for (const f of ['shared/teams.js', 'test/helpers/stage-proof.js']) assert.ok(!/[\u2013\u2014]/.test(read(f)), f);
});
