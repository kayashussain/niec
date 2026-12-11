// The owner's answer 84 (10 Dec 2026, approved as multiple choice, the stored-data change too): a deferral keeps the progress.
//   1. A student with an application (an applied course or an offer on the card, or an application or offer day on All Students) who is
//      deferred moves to the intake Admin or the Manager chooses ("Defer to which intake?", the next intake first) at Application Stage,
//      every cell and the card kept, the row marked `_deferredFrom`; one line in Notes and history and one in Activity. A student with no
//      application keeps the old Defer (the next intake, back at Inquiry, the Follow-up Team's own).
//   2. The card shows "Deferred from <intake> to <intake> on <day>" on top and asks, on the Application tab, for the Defer Offer Requested
//      Date and the Defer Offer Received Date (a real day, not in the future, received not before requested; never filled in by itself)
//      and the "Deferred Offer Letter". Required for a deferred student only.
//   3. "Offer Letter" on the Application tab: optional until an offer is recorded, then needed.
//   4. Who edits: as the other Application-tab days (the Application Team, Admin, the Manager, a branch on its own students).
// Made-up students and accounts only (scripts/demo-data.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { migrateWorkbook } = require('../student-details/workbook');
const F = require('../student-details/card-fields');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const { freePort } = require('./helpers/free-port');
const { eventually } = require('./helpers/settle');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const REQ = 'DEFER OFFER REQUESTED DATE';
const REC = 'DEFER OFFER RECEIVED DATE';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const dayBefore = (n) => new Date(Date.now() - new Date().getTimezoneOffset() * 60000 - n * 86400000).toISOString().slice(0, 10);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

test('the document types: Offer Letter optional until an offer, Deferred Offer Letter for a deferred student only, named as the others', () => {
  const app = F.documentTypesOf('application');
  assert.deepStrictEqual(app.map((d) => d.name), ['Academics', 'Passport', 'English Test Report / Medium Of Instruction', 'Curriculum Vitae', 'Letter Of Recommendation', 'Statement Of Purpose', 'Offer Letter', 'Deferred Offer Letter', 'Additional / Supporting Document']);
  const offer = F.documentType('offer-letter');
  const deferred = F.documentType('deferred-offer-letter');
  // Not needed in general ("Optional" on the card until `when` holds; then "Missing" until a file is kept).
  assert.deepStrictEqual([offer.name, offer.tab, offer.when, offer.required], ['Offer Letter', 'application', 'offer', false]);
  assert.deepStrictEqual([deferred.name, deferred.tab, deferred.when, deferred.required], ['Deferred Offer Letter', 'application', 'deferred', false]);
  assert.strictEqual(F.documentName(offer.name, 'Sarita Adhikari', '.pdf'), 'Offer Letter_Sarita Adhikari.pdf');
  assert.strictEqual(F.documentName(deferred.name, 'Sarita Adhikari', '.pdf', 2), 'Deferred Offer Letter_Sarita Adhikari (2).pdf');
  // Optional, then needed once an offer is recorded (on the card, or an older student's offer day on All Students).
  assert.strictEqual(F.documentWhen(offer, { row: {}, options: [] }), false, 'no offer: optional');
  assert.strictEqual(F.documentWhen(offer, { row: {}, options: [{ university: 'X', applied: '2026-10-01' }] }), false, 'applied only: still optional');
  assert.strictEqual(F.documentWhen(offer, { row: {}, options: [{ university: 'X', applied: '2026-10-01', offer: '2026-11-01' }] }), true, 'an offer: needed');
  assert.strictEqual(F.documentWhen(offer, { row: { 'OFFER RECEIVED DATE': '2026-11-01' }, options: [] }), true, 'an older offer day: needed');
  assert.strictEqual(F.documentWhen(deferred, { row: { 'OFFER RECEIVED DATE': '2026-11-01' }, options: [] }), false, 'not deferred: not needed');
  assert.strictEqual(F.documentWhen(deferred, { row: {}, options: [], deferred: { from: 'Sep Intake 2026', to: 'Jan Intake 2027' } }), true);
  // Every other type as before (documentWhen says nothing about it).
  assert.strictEqual(F.documentWhen(F.documentType('passport'), {}), true);
  assert.deepStrictEqual(F.DOCUMENT_TYPES.filter((d) => !d.required && !d.olderOf && !d.when).map((d) => d.name), ['Additional / Supporting Document']);
});

test('the rules: an application, the banner, the two days asked only when deferred, a real day not in the future, received not before requested', () => {
  assert.strictEqual(F.hasApplication({}, []), false);
  assert.strictEqual(F.hasApplication({ 'UNIVERSITY NAME': 'Only shortlisted' }, [{ university: 'A' }]), false, 'a shortlist is no application');
  assert.strictEqual(F.hasApplication({}, [{ university: 'A', applied: '2026-09-01' }]), true);
  assert.strictEqual(F.hasApplication({}, [{ university: 'A', offer: '2026-09-01' }]), true);
  assert.strictEqual(F.hasApplication({ 'APPLICATION SUBMISSION DATE': '2026-09-01' }, []), true);
  assert.strictEqual(F.hasApplication({ 'OFFER RECEIVED DATE': '9/1/2026' }, []), true);
  assert.strictEqual(F.hasApplication({ 'APPLICATION SUBMISSION DATE': 'pending' }, []), false, 'words are not a day');
  const d = { from: 'Sep Intake 2026', to: 'Jan Intake 2027', on: '2026-12-10' };
  assert.strictEqual(F.deferBanner(d), 'Deferred from Sep Intake 2026 to Jan Intake 2027 on 10 Dec 2026');
  assert.strictEqual(F.deferredOf({ _deferredFrom: d }), d);
  assert.strictEqual(F.deferredOf({ _deferredFrom: { from: '' } }), null);
  assert.strictEqual(F.deferredOf({}), null);
  assert.deepStrictEqual(F.deferMissing({}, null), [], 'not deferred: nothing asked');
  assert.deepStrictEqual(F.deferMissing({}, d), [REQ, REC], 'deferred: both asked');
  assert.deepStrictEqual(F.deferMissing({ [REQ]: '2026-12-01' }, d), [REC]);
  const t = '2026-12-10';
  assert.strictEqual(F.deferDatesProblem({}, t), '');
  assert.strictEqual(F.deferDatesProblem({ [REQ]: '2026-12-01', [REC]: '2026-12-10' }, t), '');
  assert.strictEqual(F.deferDatesProblem({ [REQ]: '2026-12-05', [REC]: '2026-12-05' }, t), '', 'the same day is fine');
  assert.match(F.deferDatesProblem({ [REQ]: '2026-12-05', [REC]: '2026-12-01' }, t), /^The deferred offer cannot be received before it was requested: Defer Offer Received Date 1 Dec 2026 is before Defer Offer Requested Date 5 Dec 2026\.$/);
  assert.match(F.deferDatesProblem({ [REC]: '2026-12-11' }, t), /^Defer Offer Received Date 11 Dec 2026 is in the future/);
  assert.match(F.deferDatesProblem({ [REQ]: '2027-01-01' }, t), /^Defer Offer Requested Date 1 Jan 2027 is in the future/);
  assert.match(F.deferDatesProblem({ [REQ]: '2026-02-30' }, t), /choose a real date/);
});

test('stored data: the two columns sit beside the offer day on every sheet, empty; old data without them is fine', () => {
  const wb = migrateWorkbook({ revision: 3, sheets: [{ id: 's1', name: 'Jan Intake 2026', columns: ['APPLICATION STATUS', 'APPLICATION SUBMISSION DATE', 'OFFER RECEIVED DATE', 'FIRST NAME'], rows: [{ _id: 'a', 'FIRST NAME': 'Ram', 'OFFER RECEIVED DATE': '2026-01-02' }] }], activeSheetId: 's1' });
  const cols = wb.sheets[0].columns;
  assert.deepStrictEqual(cols.slice(cols.indexOf('OFFER RECEIVED DATE'), cols.indexOf('OFFER RECEIVED DATE') + 3), ['OFFER RECEIVED DATE', REQ, REC]);
  assert.ok(!wb.sheets[0].rows[0][REQ] && !wb.sheets[0].rows[0][REC], 'nothing written in a row');
  assert.strictEqual(wb.sheets[0].rows[0]['OFFER RECEIVED DATE'], '2026-01-02');
  // All Students draws them as days and the sheet's checks take only a real day in them.
  const app = read('student-details/app.js');
  assert.ok(/const DATE_COLS = new Set\(\[[^\]]*'DEFER OFFER REQUESTED DATE', 'DEFER OFFER RECEIVED DATE'/.test(app));
  assert.ok(/const EVENT_DATE_COLUMNS = new Set\(\[[^\]]*'DEFER OFFER REQUESTED DATE', 'DEFER OFFER RECEIVED DATE'\]\)/.test(read('student-details/server.js')));
});

test('All Students: the old Defer stays for a student with no application; with one, Admin and the Manager are asked the intake', () => {
  const app = read('student-details/app.js');
  const auto = app.slice(app.indexOf('  function autoMoveDeferredRows() {'), app.indexOf('  // Standing rules, applied together'));
  // Review 7: an application on the card only counts too (the server is asked first: test/review7.test.js).
  assert.ok(auto.includes("if (rows[i]['APPLICATION STATUS'] !== 'Defer' || rows[i]._deferredInto || window.CardFields.hasApplication(rows[i], [])) continue;") && auto.includes('if (!known && tryMoveRowToDeferSheet(i)) moved = true;'), 'only a student with no application is brought back at Inquiry by itself');
  const move = app.slice(app.indexOf('  function tryMoveRowToDeferSheet(rowIdx) {'), app.indexOf('  // Answer 84 (the owner, 10 Dec 2026): Defer on a student'));
  assert.ok(move.includes("movedRow['APPLICATION STATUS'] = 'Inquiry'"), 'the old move: back at Inquiry');
  assert.ok(app.includes("if (isStatus && newVal === 'Defer' && !isTeam() && student._id) {"), 'Admin and the Manager are asked first');
  assert.ok(app.includes('window.Portal.deferDialog('));
  const ui = read('student-details/portal-ui.js');
  assert.ok(ui.includes("dialog('Defer to which intake?'"));
  assert.ok(ui.includes("'Yes, defer'"));
});

async function demoServer(t) {
  const root = tempDir('niec-answer-84-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const [, sep26, jan27] = demo.workbook.sheets;
  // Two later intakes, empty: the next (Sep 2027) is offered first, the one after it may be chosen.
  const sep27 = { id: 'sheet-mz00000demo4', name: 'Sep Intake 2027', columns: [...jan27.columns], rows: [] };
  const jan28 = { id: 'sheet-mz10000demo5', name: 'Jan Intake 2028', columns: [...jan27.columns], rows: [] };
  demo.workbook.sheets.push(sep27, jan28);
  const opts = (r) => ((demo.cards[r._id] || {}).options) || [];
  // A Payment Stage student with an offer (on the card), and an Inquiry student with no application, on Jan 2027.
  const withApp = jan27.rows.find((r) => r[S] === 'Payment Stage' && F.hasApplication(r, opts(r)));
  Object.assign(withApp, { 'OLD COLUMN': 'kept value', _color: 'yellow' });
  const noApp = jan27.rows.find((r) => r[S] === 'Inquiry' && !F.hasApplication(r, opts(r)));
  // A Chitwan Branch student with an application, for the branch's rights.
  const branchApp = jan27.rows.find((r) => r[S] === 'Application Stage' && r['STUDENT SOURCE'] === 'Chitwan Branch' && F.hasApplication(r, opts(r)));
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']), person('palpa', 'staff', ['palpa'])] });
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
    const call = async (method, url, body, raw) => {
      const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...(cookie ? { cookie } : {}) }, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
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
  const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  const where = (wb, id) => { for (const sh of wb.sheets) { const i = sh.rows.findIndex((r) => r._id === id); if (i !== -1) return { sheet: sh, row: sh.rows[i], index: i }; } return null; };
  return { base, client, stored, where, sheets: { sep26, jan27, sep27, jan28 }, withApp, noApp, branchApp };
}

test('the server: the intake asked of Admin and the Manager only, the move with everything kept at Application Stage, the history and Activity', { timeout: 120000 }, async (t) => {
  const { client, stored, where, sheets: { jan27, sep27, jan28 }, withApp, noApp } = await demoServer(t);
  assert.ok(withApp && noApp, 'the demo has both students');
  const owner = await client('owner');
  // What Defer asks: the later intakes, the next first.
  const q = await owner('GET', `/api/cards/${withApp._id}/defer`);
  assert.strictEqual(q.status, 200, q.text);
  assert.strictEqual(q.json.application, true);
  assert.deepStrictEqual(q.json.intakes.map((x) => x.name), ['Sep Intake 2027', 'Jan Intake 2028']);
  assert.strictEqual(q.json.next, sep27.id);
  assert.deepStrictEqual(q.json.from, { id: jan27.id, name: 'Jan Intake 2027' });
  assert.strictEqual((await owner('GET', `/api/cards/${noApp._id}/defer`)).json.application, false, 'no application: the old Defer');

  // Every team is refused (also the Application Team and the student's own branch).
  for (const u of ['asha', 'bikram', 'sunita', 'chitwan', 'palpa']) {
    const c = await client(u);
    const g = await c('GET', `/api/cards/${withApp._id}/defer`);
    assert.ok([403, 404].includes(g.status), `${u}: no question (${g.status})`);
    const p = await c('POST', `/api/cards/${withApp._id}/defer`, { from: jan27.id, to: sep27.id });
    assert.ok([403, 404].includes(p.status), `${u}: refused (${p.status})`);
  }
  // No application: refused here (All Students defers it as before). An earlier intake, the same one, an unknown one: refused.
  assert.strictEqual((await owner('POST', `/api/cards/${noApp._id}/defer`, { from: jan27.id, to: sep27.id })).status, 400);
  const sep26Id = stored().sheets[1].id;
  for (const to of [sep26Id, jan27.id, 'sheet-nope']) assert.strictEqual((await owner('POST', `/api/cards/${withApp._id}/defer`, { from: jan27.id, to })).status, 400, `to ${to}`);
  // A stale "from": refused, nothing written.
  const rev0 = stored().revision;
  assert.strictEqual((await owner('POST', `/api/cards/${withApp._id}/defer`, { from: sep27.id, to: jan28.id })).status, 409);
  assert.strictEqual(stored().revision, rev0);

  // The Manager chooses the intake after the next one: moved there at Application Stage, every cell and mark kept, the card untouched.
  const card0 = (await owner('GET', `/api/cards/${withApp._id}`)).json;
  assert.strictEqual(card0.deferral, null);
  const was = where(stored(), withApp._id).row;
  const chief = await client('chief');
  const r = await chief('POST', `/api/cards/${withApp._id}/defer`, { from: jan27.id, to: jan28.id });
  assert.strictEqual(r.status, 200, r.text);
  const wb = stored();
  assert.strictEqual(wb.revision, rev0 + 1);
  const now = where(wb, withApp._id);
  assert.strictEqual(now.sheet.id, jan28.id);
  assert.strictEqual(now.index, now.sheet.rows.length - 1, 'at the end of the intake');
  assert.strictEqual(now.row[S], 'Application Stage');
  assert.deepStrictEqual(now.row._deferredFrom, { from: 'Jan Intake 2027', fromId: jan27.id, to: 'Jan Intake 2028', toId: jan28.id, on: (await owner('GET', `/api/cards/${noApp._id}`)).json.today, by: 'Chief Demo' }); // the office's own day (Nepal), as the server writes it
  const { [S]: s1, _deferredFrom: d1, ...rest1 } = now.row;
  const { [S]: s0, ...rest0 } = was;
  assert.deepStrictEqual(rest1, rest0, 'every other cell and mark the same (the offer and payment days, the old column, the colour)');
  assert.strictEqual(s0, 'Payment Stage');
  assert.ok(!now.row[REQ] && !now.row[REC], 'no Defer Offer day filled in by itself');
  const card1 = (await owner('GET', `/api/cards/${withApp._id}`)).json;
  assert.strictEqual(JSON.stringify(card1.card.options), JSON.stringify(card0.card.options), 'the applications kept');
  assert.strictEqual(JSON.stringify(card1.card.tasks), JSON.stringify(card0.card.tasks), 'the tasks kept');
  assert.strictEqual(card1.card.notes.length, card0.card.notes.length + 1, 'one line');
  const line = card1.card.notes[card1.card.notes.length - 1];
  assert.deepStrictEqual([line.kind, line.by], ['stage', 'Chief Demo']);
  assert.match(line.text, /^Deferred from Jan Intake 2027 to Jan Intake 2028, kept at Application Stage \(was Payment Stage\)\./);
  assert.strictEqual(card1.card.follow.from, 'Jan Intake 2027', 'the figures tell the two intakes apart');
  // The banner's words and what the card asks.
  assert.deepStrictEqual(card1.deferral, { from: 'Jan Intake 2027', to: 'Jan Intake 2028', on: card1.today }); // the office's own day
  assert.match(F.deferBanner(card1.deferral), /^Deferred from Jan Intake 2027 to Jan Intake 2028 on \d{1,2} [A-Z][a-z]{2} \d{4}$/);
  assert.strictEqual(card1.student.row[REQ], '', 'the column reaches the card');
  // Activity: one line.
  const log = JSON.stringify((await owner('GET', '/api/activity?q=' + encodeURIComponent('deferred from') + '&limit=50')).json);
  assert.ok(log.includes('deferred from Jan Intake 2027 to Jan Intake 2028 with the application kept (stage Payment Stage to Application Stage)'), log.slice(0, 400));
  assert.ok(log.includes('Deferred a student'));
});

test('the card: the Defer Offer days by those who change the Application tab, checked and confirmed; the documents', { timeout: 120000 }, async (t) => {
  const { client, stored, where, sheets: { jan27, sep27 }, withApp, noApp, branchApp } = await demoServer(t);
  const owner = await client('owner');
  assert.strictEqual((await owner('POST', `/api/cards/${withApp._id}/defer`, { from: jan27.id, to: sep27.id })).status, 200);
  assert.strictEqual((await owner('POST', `/api/cards/${branchApp._id}/defer`, { from: jan27.id, to: sep27.id })).status, 200);
  const days = (c, row, fields, extra = {}) => c('POST', `/api/cards/${row._id}/deferral`, { fields, ...extra });

  // Who may: Admin, the Manager, the Application Team, the student's own branch. Not the Mock or Follow-up Team, nor another branch.
  for (const [u, row, yes] of [['owner', withApp, true], ['chief', withApp, true], ['asha', withApp, true], ['chitwan', branchApp, true], ['bikram', withApp, false], ['sunita', withApp, false], ['palpa', branchApp, false]]) {
    const c = await client(u);
    const card = await c('GET', `/api/cards/${row._id}`);
    if (card.status === 200) {
      assert.strictEqual(card.json.can.deferDates, yes, `${u}: Edit of the Defer Offer days`);
      assert.ok(card.json.deferral, `${u} sees the banner`);
    } else assert.strictEqual(yes, false, `${u} opens the card`);
    const p = await days(c, row, { [REQ]: dayBefore(3) }, { preview: true });
    if (yes) assert.strictEqual(p.status, 200, `${u}: ${p.text}`);
    else assert.ok([403, 404].includes(p.status), `${u} refused: ${p.status}`);
  }
  const asha = await client('asha');
  // Shown first, written only once confirmed (the rule of 16 Nov 2026).
  const rev0 = stored().revision;
  const pre = await days(asha, withApp, { [REQ]: dayBefore(3) }, { preview: true });
  assert.deepStrictEqual(pre.json.preview.changes.map((c) => [c.label, c.to]), [['Defer Offer Requested Date', pre.json.preview.changes[0].to]]);
  assert.match(pre.json.preview.kept[0], /^Stage: stays Application Stage\. Saving never moves the stage\.$/);
  assert.strictEqual(stored().revision, rev0, 'a preview writes nothing');
  assert.strictEqual((await days(asha, withApp, { [REQ]: dayBefore(3) })).status, 400, 'not without confirming');
  // The checks: a real day, not in the future, received not before requested.
  const future = await days(asha, withApp, { [REC]: dayBefore(-2) }, { preview: true });
  assert.strictEqual(future.status, 400); assert.match(future.json.error, /is in the future/);
  const order = await days(asha, withApp, { [REQ]: dayBefore(3), [REC]: dayBefore(5) }, { preview: true });
  assert.strictEqual(order.status, 400); assert.match(order.json.error, /cannot be received before it was requested/);
  assert.strictEqual((await days(asha, withApp, { [REQ]: '2026-02-30' }, { preview: true })).status, 400);
  assert.strictEqual((await days(asha, withApp, { 'OFFER RECEIVED DATE': dayBefore(1) }, { preview: true })).status, 400, 'nothing else through this door');
  // Saved once confirmed: the days only, the stage stays, one line in Notes and history.
  const ok = await days(asha, withApp, { [REQ]: dayBefore(5), [REC]: dayBefore(1) }, { confirmed: true, seen: { [REQ]: '', [REC]: '' } });
  assert.strictEqual(ok.status, 200, ok.text);
  const row = where(stored(), withApp._id).row;
  assert.deepStrictEqual([row[REQ], row[REC], row[S]], [dayBefore(5), dayBefore(1), 'Application Stage']);
  const card = (await owner('GET', `/api/cards/${withApp._id}`)).json;
  assert.match(card.card.notes[card.card.notes.length - 1].text, /^Changed on the student card: Defer Offer Requested Date: \(empty\) → "\d{4}-\d{2}-\d{2}"; Defer Offer Received Date: \(empty\) → "\d{4}-\d{2}-\d{2}"\.$/);
  assert.deepStrictEqual(F.deferMissing(card.student.row, card.deferral), [], 'nothing missing now');
  // Changed meanwhile by someone else: refused.
  const clash = await days(owner, withApp, { [REC]: dayBefore(2) }, { confirmed: true, seen: { [REC]: '' } });
  assert.strictEqual(clash.status, 409);
  // A student who was not deferred has no Defer Offer days.
  const plain = await days(owner, noApp, { [REQ]: dayBefore(2) }, { preview: true });
  assert.strictEqual(plain.status, 400); assert.match(plain.json.error, /Only a deferred student/);
  assert.strictEqual((await owner('GET', `/api/cards/${noApp._id}`)).json.can.deferDates, false);

  // The two documents are kept as the others: "Offer Letter_<name>.pdf", "Deferred Offer Letter_<name>.pdf".
  for (const key of ['offer-letter', 'deferred-offer-letter']) {
    const up = await asha('POST', `/api/cards/${withApp._id}/files/${key}?ext=.pdf&confirm=1`, undefined, PDF); // the same test file twice: answer 85 asks first
    assert.strictEqual(up.status, 200, `${key}: ${up.text}`);
    const name = [withApp['FIRST NAME'], withApp['LAST NAME']].filter(Boolean).join(' ');
    assert.strictEqual(up.json.document.name, `${F.documentType(key).name}_${name}.pdf`);
  }
  // The Mock Team does not upload on the Application tab.
  const bik = await client('bikram');
  assert.ok([403, 404].includes((await bik('POST', `/api/cards/${withApp._id}/files/offer-letter?ext=.pdf`, undefined, PDF)).status));
});

test('the card page: the banner on top, the Deferred offer box with the days in red until saved, the documents counted only when due', () => {
  const page = read('student-details/student-page.js');
  assert.ok(page.includes("if (data.deferral) { const b = el('div', 'nc-note sc-deferred'); b.setAttribute('role', 'note'); b.append(icon('calendar', 'sc-deferred-ico'), el('span', '', F.deferBanner(data.deferral))); frag.append(b); }"));
  // Round 15: the agent's card shows the line on top but not the Deferred offer box (its days are NIEC's).
  assert.ok(page.includes("return [apps, ...(data.deferral && !data.can.agent ? [deferralBox()] : []), pair(applicationDetails(), documentsBox('application')), ...under];"));
  const due = page.slice(page.indexOf('  function docDue(t) {'), page.indexOf('  // What the tab\'s badge counts'));
  assert.ok(due.indexOf('if (t.when) return F.documentWhen(t, deferCtx());') < due.indexOf('if (!t.required) return false;'), 'Offer Letter and Deferred Offer Letter missing only when due, "Optional" before');
  assert.ok(page.includes("const typesOf = (tab) => F.documentTypesOf(tab).filter((t) => t.when !== 'deferred' || data.deferral || docOf(t.key));"), 'the Deferred Offer Letter is listed for a deferred student only');
  assert.ok(page.includes("['Defer offer requested', r[F.DEFER_REQUESTED] ? day(r[F.DEFER_REQUESTED]) : '']"), 'an empty day is "Missing" in red (detailsList)');
  assert.ok(page.includes("url: `/api/cards/${encodeURIComponent(id)}/deferral`, undo: false"));
  const css = read('student-details/simple-card.css');
  assert.ok(css.includes('#view#view#view#view#view.nc .nc-note.sc-deferred {'));
});

test('in the browser: Admin defers a student with an application to the chosen intake; a student with none goes back to Inquiry as before', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, stored, where, sheets: { sep27 }, withApp, noApp } = await demoServer(t);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
  await page.goto('/students');
  await page.waitForSelector('#body tr:not(.pad-row)');
  const rowOf = (r) => page.locator('#body tr:not(.pad-row)', { hasText: r['FIRST NAME'] }).filter({ hasText: r['LAST NAME'] }).first();
  const choose = async (r, value) => {
    await page.fill('#search', r['FIRST NAME']); // the long sheet draws the rows in view only
    await rowOf(r).waitFor();
    const at = await page.$$eval('#headerRow th', (ths, c) => ths.findIndex((th) => th.dataset.col === c), S);
    const cell = rowOf(r).locator('td').nth(at);
    await cell.locator('.sel-face, select').first().click();
    // The first click may only select the cell; a second opens the list.
    if (!(await cell.locator('select').count())) await cell.locator('.sel-face').first().click();
    if (await page.evaluate(() => CSS.supports('appearance', 'base-select'))) await cell.locator(`select option[value="${value}"]`).click();
    else await cell.locator('select').selectOption(value);
  };
  // With an application: "Defer to which intake?", the next intake chosen first; Next, then what will be saved, then Yes, defer.
  await choose(withApp, 'Defer');
  const win = page.locator('dialog.p-defer[open]');
  await win.waitFor();
  assert.strictEqual(await win.locator('select').inputValue(), sep27.id);
  assert.deepStrictEqual(await win.locator('select option').allTextContents(), ['Sep Intake 2027', 'Jan Intake 2028']);
  await win.getByRole('button', { name: 'Next' }).click();
  await win.getByText('What will be saved').waitFor();
  await win.getByRole('button', { name: 'Yes, defer' }).click();
  await page.locator('.ui-toast-text', { hasText: 'deferred to Sep Intake 2027, at Application Stage' }).waitFor();
  const moved = where(stored(), withApp._id);
  assert.strictEqual(moved.sheet.id, sep27.id);
  assert.strictEqual(moved.row[S], 'Application Stage');
  // With none: as before, no question; the student goes to the next intake at Inquiry once the sheet saves.
  await choose(noApp, 'Defer');
  await page.waitForSelector('.eg-box');
  await page.click('.eg-ok');
  await eventually(() => where(stored(), noApp._id).sheet.id === sep27.id, { every: 250 }); // the sheet's save, however long it takes
  const back = where(stored(), noApp._id);
  assert.strictEqual(back.sheet.id, sep27.id, 'the next intake');
  assert.strictEqual(back.row[S], 'Inquiry', 'back at Inquiry');
  assert.strictEqual(back.row._deferredFrom, undefined);
  assert.strictEqual(await page.locator('dialog.p-defer[open]').count(), 0, 'no intake asked');
  assert.deepStrictEqual(errors, []);
});
