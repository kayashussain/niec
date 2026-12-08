// All Students for the Application Team and the Mock Team (the owner, 29 Nov 2026): every student is listed, with the same columns as
// before (the Application Team up to NOC Number, the Mock Team up to the Pre-CAS Interview); another stage's students hold nothing past
// that column and are view only on the sheet. Today and tasks keep their own rules (viewFor is unchanged). Since 1 Dec 2026 the student
// card opens for every one of those students, where the team changes its own columns at any stage (portal-api teamReach).
const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const Teams = require('../shared/teams.js');
const { tempDir } = require('./helpers/temp-dir');
const { atStage } = require('./helpers/stage-proof');

const S = 'APPLICATION STATUS';
const COLUMNS = ['REMARKS', 'STUDENT SOURCE', S, 'FIRST NAME', 'NOC NUMBER', 'MOCK SCHEDULE 1', 'PRE CAS INTERVIEW', 'MEDICAL REPORT', 'GROSS FEE', 'VISA RECEIVED DATE'];
const wb = () => ({
  revision: 1,
  sheets: [
    { id: 'sheet-old', name: 'Sep 2026', columns: COLUMNS, rows: [{ _id: 'o1', [S]: 'Visa Issued', 'FIRST NAME': 'Old', 'GROSS FEE': '15000' }] },
    { id: 'sheet-hidden', name: 'Hidden', hidden: true, columns: COLUMNS, rows: [{ _id: 'h1', [S]: 'Application Stage', 'FIRST NAME': 'Hid' }] },
    { id: 'sheet-mzzzzzzz', name: 'Jan 2027', columns: COLUMNS, rows: [
      { _id: 'a1', [S]: 'Application Stage', 'FIRST NAME': 'Asha', 'NOC NUMBER': 'N1', 'GROSS FEE': '14000', _color: 'green' },
      { _id: 'm1', [S]: 'Mock Stage', 'FIRST NAME': 'Mina', 'NOC NUMBER': 'N2', 'MOCK SCHEDULE 1': '2026-12-01', 'PRE CAS INTERVIEW': 'Pass', 'MEDICAL REPORT': 'Done', 'GROSS FEE': '13000' },
      { _id: 'p1', [S]: 'Payment Stage', 'FIRST NAME': 'Pema', 'NOC NUMBER': 'N3', 'MOCK SCHEDULE 1': '2026-11-01', 'PRE CAS INTERVIEW': 'Pass', 'GROSS FEE': '12000', 'VISA RECEIVED DATE': '' },
      { _id: 'i1', [S]: 'Inquiry', 'FIRST NAME': 'Indra' },
    ] },
  ],
});
const app = { id: 'u1', role: 'staff', departments: ['application'] };
const mock = { id: 'u2', role: 'staff', departments: ['mock'] };
const followup = { id: 'u3', role: 'staff', departments: ['followup'] };
const rowsOf = (view) => Object.fromEntries(view.sheets.flatMap((s) => s.rows.map((r) => [r._id, r])));

test('the Application Team lists every student on every open intake, the others only up to NOC Number', () => {
  const view = Teams.sheetViewFor(app, wb());
  assert.deepStrictEqual(view.sheets.map((s) => s.id), ['sheet-old', 'sheet-mzzzzzzz'], 'hidden intakes stay hidden');
  const r = rowsOf(view);
  assert.deepStrictEqual(Object.keys(r).sort(), ['a1', 'i1', 'm1', 'o1', 'p1']);
  // Version 1.6, task J (the owner, 4 Dec 2026, answer 34; fix round 1): its own stage too comes without the Payment, CAS and Visa
  // columns, and the sheet does not list them.
  assert.strictEqual(r.a1['NOC NUMBER'], 'N1', 'its own stage is sent as before');
  assert.ok(!('GROSS FEE' in r.a1), 'but never a Payment, CAS or Visa column');
  assert.ok(view.sheets.every((s) => !s.columns.includes('GROSS FEE') && !s.columns.includes('VISA RECEIVED DATE')), 'nor in the list of columns');
  assert.strictEqual(r.p1['NOC NUMBER'], 'N3');
  for (const col of ['MOCK SCHEDULE 1', 'PRE CAS INTERVIEW', 'MEDICAL REPORT', 'GROSS FEE', 'VISA RECEIVED DATE']) assert.ok(!(col in r.p1), `${col} is not sent`);
  assert.strictEqual(r.p1[S], 'Payment Stage');
  assert.ok(!('GROSS FEE' in r.o1));
});

test('the Mock Team lists every student, the others only up to the Pre-CAS Interview', () => {
  const r = rowsOf(Teams.sheetViewFor(mock, wb()));
  assert.deepStrictEqual(Object.keys(r).sort(), ['a1', 'i1', 'm1', 'o1', 'p1']);
  assert.strictEqual(r.m1['PRE CAS INTERVIEW'], 'Pass', 'its own stage is sent as before');
  assert.ok(!('GROSS FEE' in r.m1), 'without the Payment, CAS and Visa columns (version 1.6, task J)');
  assert.strictEqual(r.p1['PRE CAS INTERVIEW'], 'Pass');
  assert.strictEqual(r.p1['MOCK SCHEDULE 1'], '2026-11-01');
  for (const col of ['MEDICAL REPORT', 'GROSS FEE', 'VISA RECEIVED DATE']) assert.ok(!(col in r.p1), `${col} is not sent`);
  assert.strictEqual(r.a1._color, 'green', 'the row colour still shows');
});

test('nothing else changes: the other teams, the card rules and the cache keys', () => {
  assert.deepStrictEqual(Teams.sheetViewFor(followup, wb()), Teams.viewFor(followup, wb()));
  assert.deepStrictEqual(Object.keys(rowsOf(Teams.viewFor(app, wb()))), ['a1'], 'viewFor (card, Today, tasks) still has only its own stage');
  assert.ok(Teams.canEdit(app, 'NOC NUMBER', wb().sheets[2].rows[1]), 'the Application Team still completes a Mock Stage student on the card');
  assert.notStrictEqual(Teams.viewKey(app), Teams.viewKey({ ...app, departments: ['application', 'mock'], taskTeam: 'mock' }));
  assert.notStrictEqual(Teams.viewKey(app), Teams.viewKey({ id: 'x', role: 'staff', departments: ['application', 'followup'], taskTeam: 'followup' }));
  assert.ok(!Teams.browsesAll({ id: 'm', role: 'manager', departments: ['application'] }), 'the Manager already sees everyone');
  assert.ok(!Teams.browsesAll('application'), 'a bare role is not a person');
});

test('the sheet page lists those students and locks them', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'app.js'), 'utf8');
  assert.ok(page.includes('const listed = (r) => !isTeam() || Teams.browsesAll(me) || Teams.seesRow(me, r);'));
  assert.ok(!/Teams\.seesRow\(me, r(ows\[i\])?\)\)/.test(page.replace('|| Teams.seesRow(me, r);', '')), 'every list on the page goes through listed()');
  assert.ok(page.includes("(col === 'APPLICATION STATUS' || sheetOpen(col)) && !lookOnly(row) && Teams.canEdit(me, col, row)")); // answer 66: only the stage on the sheet
  assert.ok(page.includes('Teams.canColor(me, r) && !lookOnly(r)'));
  assert.ok(page.includes('if (cardClosed(row)) {'));
  const server = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'server.js'), 'utf8');
  assert.ok(server.includes('JSON.stringify(sheetViewFor(user, current))'));
  // Version 1.4: the patch is made from the same two views, the older one's record kept from the last round (server.js servedPatch).
  assert.ok(server.includes('snapshotOf(sheetViewFor(user, base), rowTextOf)'));
  assert.ok(server.includes('diffOf(baseSnap, sheetViewFor(user, current), rowTextOf)'));
  assert.ok(server.includes('const baseView = fromSheet ? sheetViewFor(req.user, base) : viewFor(req.user, base);'), 'only the sheet\'s own saves use it; the card builds its saves on viewFor');
});

const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('on the server: the teams get every student, and a save to another stage\'s student is not kept', { timeout: 120000 }, async (t) => {
  const dir = tempDir('niec-allstudents-');
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), env: { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir }, stdio: 'ignore',
  });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  // Up to 60 seconds for the server to start (15 was sometimes not enough with the whole suite running at once).
  let serverUp = false;
  for (let i = 0; i < 240 && !serverUp; i += 1) { try { serverUp = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!serverUp) await wait(250); }
  assert.ok(serverUp, 'the test server started');
  const client = () => {
    let cookie = '';
    return async (method, url, body) => {
      const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      return { status: res.status, json: text ? JSON.parse(text) : null };
    };
  };
  const admin = client();
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.strictEqual((await admin('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' })).status, 200);
  assert.strictEqual((await admin('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' })).status, 200);
  const person = async (username, departments) => {
    const made = await admin('POST', '/api/users', { username, name: username + ' Test', role: 'staff', departments });
    assert.strictEqual(made.status, 200, JSON.stringify(made.json));
    const c = client();
    assert.strictEqual((await c('POST', '/api/login', { username, password: made.json.temporaryPassword })).status, 200);
    assert.strictEqual((await c('POST', '/api/login/new-password', { password: 'Team-Strong-2026!' })).status, 200);
    return c;
  };

  let book = (await admin('GET', '/api/data')).json;
  const sheet = book.sheets[0];
  const blank = Object.fromEntries(sheet.columns.map((c) => [c, '']));
  sheet.rows = [
    { ...blank, _id: 'a1', 'FIRST NAME': 'Asha', [S]: 'Application Stage', 'GROSS FEE': '14000' },
    // (Version 1.6: Admin's save holds what each stage needs, and the Pre-CAS result is one of its choices: stage-proof.js.)
    atStage('Mock Stage', { ...blank, _id: 'm1', 'FIRST NAME': 'Mina', 'MOCK SCHEDULE 1': '2026-12-01', 'GROSS FEE': '13000' }),
    atStage('Payment Stage', { ...blank, _id: 'p1', 'FIRST NAME': 'Pema', 'NOC NUMBER': 'N3', 'PRE CAS INTERVIEW': 'Passed', 'GROSS FEE': '12000' }),
  ];
  assert.strictEqual((await admin('POST', '/api/data', { sheets: book.sheets, activeSheetId: book.activeSheetId, baseRevision: book.revision })).status, 200);

  const appUser = await person('apptest', ['application']);
  const mockUser = await person('mocktest', ['mock']);
  const fu = await person('futest', ['followup']);

  const appView = (await appUser('GET', '/api/data')).json;
  const ar = Object.fromEntries(appView.sheets[0].rows.map((r) => [r._id, r]));
  assert.deepStrictEqual(Object.keys(ar).sort(), ['a1', 'm1', 'p1']);
  assert.strictEqual(ar.p1['NOC NUMBER'], 'N3');
  assert.ok(!('GROSS FEE' in ar.p1) && !('PRE CAS INTERVIEW' in ar.p1));
  assert.ok(!('GROSS FEE' in ar.a1), 'its own student without the fee too (version 1.6, task J)');
  assert.ok(!appView.sheets[0].columns.includes('GROSS FEE'));

  const mr = Object.fromEntries((await mockUser('GET', '/api/data')).json.sheets[0].rows.map((r) => [r._id, r]));
  assert.deepStrictEqual(Object.keys(mr).sort(), ['a1', 'm1', 'p1']);
  assert.strictEqual(mr.p1['PRE CAS INTERVIEW'], 'Passed');
  assert.ok(!('GROSS FEE' in mr.p1));

  assert.deepStrictEqual((await fu('GET', '/api/data')).json.sheets[0].rows.map((r) => r._id), [], 'the Follow-up Team still sees only its stage');

  // The owner, 1 Dec 2026: the teams fill in their own details at any stage, on the student card.
  const appCard = await appUser('GET', '/api/cards/p1');
  assert.strictEqual(appCard.status, 200, JSON.stringify(appCard.json));
  assert.ok(appCard.json.can.edit && appCard.json.can.cols.includes('NOC NUMBER'));
  assert.ok(!appCard.json.can.cols.includes('PRE CAS INTERVIEW'), 'only its own columns');
  assert.ok(!('GROSS FEE' in appCard.json.student.row), 'the card holds nothing past NOC Number either');
  assert.strictEqual((await appUser('POST', '/api/cards/p1/sheet', { fields: { 'NOC NUMBER': 'N3-B' } })).status, 200);
  assert.strictEqual((await appUser('POST', '/api/cards/p1/sheet', { fields: { 'PRE CAS INTERVIEW': 'Fail' } })).status, 403);
  const mockCard = await mockUser('GET', '/api/cards/p1');
  assert.strictEqual(mockCard.status, 200);
  assert.ok(mockCard.json.can.cols.includes('MOCK SCHEDULE 2') && !mockCard.json.can.cols.includes('NOC NUMBER'));
  const ms = await mockUser('POST', '/api/cards/p1/sheet', { fields: { 'MOCK SCHEDULE 2': '2026-11-20' } });
  assert.strictEqual(ms.status, 200, JSON.stringify(ms.json));
  assert.strictEqual((await fu('GET', '/api/cards/p1')).status, 404, 'the Follow-up Team is unchanged');
  let p1 = (await admin('GET', '/api/data')).json.sheets[0].rows.find((r) => r._id === 'p1');
  assert.strictEqual(p1['NOC NUMBER'], 'N3-B');
  assert.strictEqual(p1['MOCK SCHEDULE 2'], '2026-11-20');
  assert.strictEqual(p1[S], 'Payment Stage', 'the stage is not moved');
  assert.strictEqual(p1['GROSS FEE'], '12000');

  // The Application Team colours its own student and (by a tampered page) the Payment Stage one: only its own is kept.
  const mine = JSON.parse(JSON.stringify(appView));
  mine.sheets[0].rows.find((r) => r._id === 'a1')._color = 'yellow';
  mine.sheets[0].rows.find((r) => r._id === 'p1')._color = 'red';
  const saved = await appUser('POST', '/api/data', { sheets: mine.sheets, baseRevision: appView.revision });
  assert.strictEqual(saved.status, 200, JSON.stringify(saved.json));
  assert.ok((saved.json.notSaved || []).some((x) => x.rowId === 'p1'), 'the other stage\'s student is named as not saved');
  book = (await admin('GET', '/api/data')).json;
  const now = Object.fromEntries(book.sheets[0].rows.map((r) => [r._id, r]));
  assert.strictEqual(now.a1._color, 'yellow');
  assert.ok(!now.p1._color);
  assert.strictEqual(now.p1['GROSS FEE'], '12000', 'the columns the team never got are kept');

  // A tampered page can't delete another stage's student either.
  const gone = JSON.parse(JSON.stringify((await appUser('GET', '/api/data')).json));
  gone.sheets[0].rows = gone.sheets[0].rows.filter((r) => r._id !== 'p1');
  assert.strictEqual((await appUser('POST', '/api/data', { sheets: gone.sheets, baseRevision: gone.revision })).status, 403);
  assert.ok((await admin('GET', '/api/data')).json.sheets[0].rows.some((r) => r._id === 'p1'));
});
