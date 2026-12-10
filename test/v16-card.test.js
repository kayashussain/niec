// Version 1.6, task J (the owner, 4 Dec 2026, answers 34 to 38): the student card in six tabs, each student's documents, Add Payment,
// the UKVI interview and the Visa Refused Date, and the Manager with Admin's rights. Made-up students and accounts only.
//   Which tabs, columns and documents each account is sent, and which uploads and downloads the server refuses.
//   A document is saved as "<Document Type>_<Student Name>.<ext>", replaces the one before (deleted once the new one is safe), is never
//   over 5 MB and is what its kind says (its first bytes); an upload moves no stage and writes no day.
//   Add Payment: shown first, written only once confirmed, one installment not paid yet, the stage never moves.
//   The new choices and the order of the new days; Visa Rejected needs the Visa Refused Date.
//   The Manager changes what Admin changes, except an Admin account; a sheet saved before keeps every cell as it was.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { blankWorkbook, migrateWorkbook, DEFAULT_COLUMNS, TASK_J_COLUMNS } = require('../student-details/workbook');
const Teams = require('../shared/teams');
const Fields = require('../student-details/card-fields');
const { tempDir } = require('./helpers/temp-dir');

const S = 'APPLICATION STATUS';
const PASSWORD = 'Made-Up-Password-2026';
const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ID = { owner: 'a0a0a0a0a0a0a0a0', chief: 'b1b1b1b1b1b1b1b1', chitwan: 'c2c2c2c2c2c2c2c2', asha: 'd3d3d3d3d3d3d3d3', mina: 'e4e4e4e4e4e4e4e4', sunita: 'f5f5f5f5f5f5f5f5' };
// A real PNG (1 x 1) and a real PDF, made here.
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');

async function startServer(t, rows) {
  const root = tempDir('niec-v16card-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const wb = blankWorkbook();
  const blank = Object.fromEntries(wb.sheets[0].columns.map((c) => [c, '']));
  wb.revision = 1;
  wb.sheets[0].rows = rows.map((r) => ({ ...blank, ...r }));
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', wb);
  const hash = hashPassword(PASSWORD);
  const person = (username, name, role, departments) => ({ id: ID[username], username, name, email: '', role, departments, passwordHash: hash, mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'Owner Demo', 'admin', []), person('chief', 'Chief Demo', 'manager', []), person('chitwan', 'Chitwan Demo', 'staff', ['chitwan']),
    person('asha', 'Asha Demo', 'staff', ['application']), person('mina', 'Mina Demo', 'staff', ['mock']), person('sunita', 'Sunita Demo', 'staff', ['followup'])] });
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const send = async (method, url, body, raw) => {
      const res = await fetch(base + url, { method, headers: { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const buf = Buffer.from(await res.arrayBuffer());
      let json = null;
      if (/json/.test(res.headers.get('content-type') || '')) { try { json = JSON.parse(buf.toString('utf8')); } catch (e) { /* not JSON */ } }
      return { status: res.status, json, buf, headers: res.headers };
    };
    const call = (method, url, body) => send(method, url, body, false);
    // The same made-up PDF goes into several documents here: said yes to at once (answer 85 asks first; test/answer-85.test.js).
    call.upload = (rowId, key, ext, bytes) => send('POST', `/api/cards/${rowId}/files/${key}?ext=${encodeURIComponent(ext)}&confirm=1`, bytes, true);
    call.download = (rowId, key, open) => send('GET', `/api/cards/${rowId}/files/${key}${open ? '?open=1' : ''}`);
    assert.strictEqual((await call('POST', '/api/login', { username, password: PASSWORD })).status, 200, username);
    return call;
  };
  const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  const rowOf = (id) => stored().sheets[0].rows.find((r) => r._id === id);
  return { client, rowOf, dir };
}

const ROWS = [
  { _id: 'app1', 'FIRST NAME': 'Sarita', 'LAST NAME': 'Testone', [S]: 'Application Stage', 'STUDENT SOURCE': 'Social Media' },
  { _id: 'pay1', 'FIRST NAME': 'Bina', 'LAST NAME': 'Testtwo', [S]: 'Payment Stage', 'STUDENT SOURCE': 'Social Media', 'APPLICATION SUBMISSION DATE': '2025-09-01', 'OFFER RECEIVED DATE': '2025-10-01', 'PRE CAS INTERVIEW': 'Passed', 'GROSS FEE': '14000', SCHOLARSHIP: '3000' },
  { _id: 'vis1', 'FIRST NAME': 'Rina', 'LAST NAME': 'Testthree', [S]: 'Visa Lodge', 'STUDENT SOURCE': 'Social Media', 'APPLICATION SUBMISSION DATE': '2025-09-01', 'OFFER RECEIVED DATE': '2025-10-01', 'PRE CAS INTERVIEW': 'Passed', 'PAYMENT DATE': '2025-10-10', 'TUITION FEE DEPOSIT(1st Installment)': '5000', 'CAS REQUESTED DATE': '2025-10-12', 'CAS RECEIVED DATE': '2025-10-20', 'VISA LODGE DATE': '2025-10-25' },
  { _id: 'br1', 'FIRST NAME': 'Gita', 'LAST NAME': 'Testfour', [S]: 'Payment Stage', 'STUDENT SOURCE': 'Chitwan Branch', 'RECEIVING PARTNER': 'Chitwan Branch', 'APPLICATION SUBMISSION DATE': '2025-09-01', 'OFFER RECEIVED DATE': '2025-10-01', 'PRE CAS INTERVIEW': 'Passed' },
  { _id: 'inq1', 'FIRST NAME': 'Anil', 'LAST NAME': 'Testfive', [S]: 'Inquiry', 'STUDENT SOURCE': 'Social Media' },
];

test('J1: the tabs, columns and fee block each account is sent on the card', { timeout: 120000 }, async (t) => {
  const { client } = await startServer(t, ROWS);
  const six = ['profile', 'application', 'mock', 'payment', 'cas', 'visa'];
  for (const [who, id] of [['owner', 'pay1'], ['chief', 'pay1'], ['chitwan', 'br1']]) {
    const c = await (await client(who))('GET', `/api/cards/${id}`);
    assert.strictEqual(c.status, 200, who);
    assert.deepStrictEqual(c.json.tabs.tabs, six, who);
    six.forEach((tab) => { assert.strictEqual(c.json.tabs.edit[tab], true, `${who} edits ${tab}`); assert.strictEqual(c.json.tabs.upload[tab], true, `${who} uploads on ${tab}`); });
    assert.ok(c.json.student.columns.includes('PAYMENT DATE') && c.json.student.columns.includes('VISA REFUSED DATE'), who);
    assert.ok(c.json.fees, `${who} is sent the fee block`);
    if (id === 'pay1') assert.strictEqual(c.json.fees.net, 11000);
  }
  const expect = {
    asha: { edit: { profile: true, application: true, mock: false }, upload: { profile: false, application: true, mock: false }, id: 'pay1' },
    mina: { edit: { profile: true, application: false, mock: true }, upload: { profile: false, application: false, mock: true }, id: 'pay1' },
    sunita: { edit: { profile: true, application: false, mock: false }, upload: { profile: false, application: false, mock: false }, id: 'inq1' },
  };
  for (const [who, e] of Object.entries(expect)) {
    const c = await (await client(who))('GET', `/api/cards/${e.id}`);
    assert.strictEqual(c.status, 200, who);
    assert.deepStrictEqual(c.json.tabs.tabs, ['profile', 'application', 'mock'], who);
    assert.deepStrictEqual(c.json.tabs.edit, e.edit, who);
    assert.deepStrictEqual(c.json.tabs.upload, e.upload, who);
    assert.strictEqual(c.json.fees, undefined, `${who} is not sent the fee block`);
    Teams.STAGE_TAB_COLUMNS.forEach((col) => {
      assert.ok(!c.json.student.columns.includes(col), `${who} is not sent ${col}`);
      assert.ok(!(col in c.json.student.row), `${who} is not sent the value of ${col}`);
      assert.ok(!c.json.can.cols.includes(col), `${who} cannot change ${col}`);
    });
  }
  // The Application Team cannot change a Payment column through the card either.
  const asha = await client('asha');
  const r = await asha('POST', '/api/cards/pay1/sheet', { fields: { 'PAYMENT DATE': '2025-11-01' }, confirmed: true });
  assert.ok(r.status >= 400, 'refused');
});

test('J1: documents: the automatic name, replace, the 5 MB limit, the first-bytes check, and no stage or day from an upload', { timeout: 120000 }, async (t) => {
  const { client, rowOf, dir } = await startServer(t, ROWS);
  const owner = await client('owner');
  const before = rowOf('app1');
  const up = await owner.upload('app1', 'academics', '.png', PNG);
  assert.strictEqual(up.status, 200, JSON.stringify(up.json));
  assert.strictEqual(up.json.document.name, 'Academics_Sarita Testone.png');
  assert.strictEqual(up.json.replaced, null);
  const folder = path.join(dir, 'student-files', 'app1');
  const filesNow = () => fs.readdirSync(folder).filter((f) => f !== 'index.json');
  assert.strictEqual(filesNow().length, 1);
  const got = await owner.download('app1', 'academics');
  assert.strictEqual(got.status, 200);
  assert.ok(got.buf.equals(PNG), 'the same bytes come back');
  assert.match(got.headers.get('content-disposition'), /^attachment;.*Academics_Sarita%20Testone\.png/);
  assert.match((await owner.download('app1', 'academics', true)).headers.get('content-disposition'), /^inline/);
  // Replace: the old file is deleted once the new one is saved; the answer names the old one.
  const again = await owner.upload('app1', 'academics', '.pdf', PDF);
  assert.strictEqual(again.status, 200);
  assert.strictEqual(again.json.document.name, 'Academics_Sarita Testone.pdf');
  assert.strictEqual(again.json.replaced.name, 'Academics_Sarita Testone.png');
  assert.strictEqual(filesNow().length, 1, 'one file per document type');
  assert.ok((await owner.download('app1', 'academics')).buf.equals(PDF));
  // A slash in the type becomes a dash in the file name.
  assert.strictEqual((await owner.upload('app1', 'additional-supporting-document', '.pdf', PDF)).json.document.name, 'Additional-Supporting Document_Sarita Testone.pdf');
  // Not what its kind says, a kind not taken, over 5 MB, or an unknown type: refused, nothing written.
  assert.strictEqual((await owner.upload('app1', 'passport', '.png', Buffer.from('not really a picture'))).status, 400);
  assert.strictEqual((await owner.upload('app1', 'passport', '.exe', PDF)).status, 400);
  const big = Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]);
  assert.strictEqual((await owner.upload('app1', 'passport', '.pdf', big)).status, 413);
  assert.strictEqual((await owner.upload('app1', 'bank-statement', '.pdf', PDF)).status, 404);
  assert.ok(!fs.readdirSync(folder).some((f) => f.startsWith('passport-')), 'nothing kept for a refused upload');
  // An upload is a file, not an event: the student is exactly as before (no stage moved, no day written).
  const { _rev: r1, ...b } = before; const { _rev: r2, ...a } = rowOf('app1');
  assert.deepStrictEqual(a, b);
  const vis = rowOf('vis1');
  assert.strictEqual((await owner.upload('vis1', 'cas-letter', '.pdf', PDF)).status, 200);
  assert.strictEqual((await owner.upload('vis1', 'e-visa', '.pdf', PDF)).status, 200);
  assert.strictEqual(rowOf('vis1')[S], 'Visa Lodge');
  ['CAS RECEIVED DATE', 'VISA RECEIVED DATE', 'VISA REFUSED DATE'].forEach((c) => assert.strictEqual(rowOf('vis1')[c], vis[c], c));
  // The card lists the documents of the tabs the account sees, never where the file is kept.
  const card = await owner('GET', '/api/cards/vis1');
  assert.deepStrictEqual(card.json.documents.map((d) => d.key).sort(), ['cas-letter', 'e-visa']);
  assert.ok(card.json.documents.every((d) => !('stored' in d)));
});

test('J1: who may upload and download each tab\'s documents (the server refuses the rest)', { timeout: 120000 }, async (t) => {
  const { client } = await startServer(t, ROWS);
  const owner = await client('owner');
  assert.strictEqual((await owner.upload('pay1', 'payment-receipt-1st-installment', '.pdf', PDF)).status, 200);
  assert.strictEqual((await owner.upload('pay1', 'pre-cas-interview-result', '.pdf', PDF)).status, 200);
  assert.strictEqual((await owner.upload('pay1', 'academics', '.pdf', PDF)).status, 200);
  const asha = await client('asha');
  assert.strictEqual((await asha.upload('pay1', 'passport', '.pdf', PDF)).status, 200, 'the Application Team uploads Application documents');
  assert.strictEqual((await asha.upload('pay1', 'pre-cas-interview-result', '.pdf', PDF)).status, 403, 'but not the Mock tab\'s');
  assert.strictEqual((await asha.download('pay1', 'pre-cas-interview-result')).status, 200, 'which it may view and download');
  assert.strictEqual((await asha.upload('pay1', 'payment-receipt-2nd-installment', '.pdf', PDF)).status, 403);
  assert.strictEqual((await asha.download('pay1', 'payment-receipt-1st-installment')).status, 403, 'no Payment documents');
  assert.ok(!(await asha('GET', '/api/cards/pay1')).json.documents.some((d) => d.tab === 'payment'));
  const mina = await client('mina');
  assert.strictEqual((await mina.upload('pay1', 'pre-cas-interview-result', '.pdf', PDF)).status, 200, 'the Mock Team uploads the Pre-CAS Interview Result');
  assert.strictEqual((await mina.upload('pay1', 'academics', '.pdf', PDF)).status, 403, 'but not an Application document');
  assert.strictEqual((await mina.download('pay1', 'academics')).status, 200);
  assert.strictEqual((await mina.download('pay1', 'payment-receipt-1st-installment')).status, 403);
  assert.strictEqual((await mina.upload('pay1', 'cas-letter', '.pdf', PDF)).status, 403);
  const sunita = await client('sunita');
  assert.strictEqual((await owner.upload('inq1', 'academics', '.pdf', PDF)).status, 200);
  assert.strictEqual((await sunita.download('inq1', 'academics')).status, 200, 'the Follow-up Team views and downloads');
  assert.strictEqual((await sunita.upload('inq1', 'passport', '.pdf', PDF)).status, 403, 'but uploads nothing');
  const chitwan = await client('chitwan');
  assert.strictEqual((await chitwan.upload('br1', 'payment-receipt-1st-installment', '.pdf', PDF)).status, 200, 'a branch on its own student: every tab');
  assert.strictEqual((await chitwan.download('pay1', 'academics')).status, 404, 'not another branch\'s or Head Office\'s student');
  const chief = await client('chief');
  assert.strictEqual((await chief.upload('vis1', 'share-code', '.pdf', PDF)).status, 200, 'the Manager, as Admin');
});

test('J1: Add Payment: shown first, written only once confirmed, one installment not paid yet, and the stage never moves', { timeout: 120000 }, async (t) => {
  const { client, rowOf } = await startServer(t, ROWS);
  const owner = await client('owner');
  const url = '/api/cards/pay1/sheet';
  const fields = { 'PAYMENT DATE': '2025-11-20', 'PAID THROUGH (1ST INSTALLMENT)': 'Flywire', 'TUITION FEE DEPOSIT(1st Installment)': '2500' };
  const pre = await owner('POST', url, { fields, addPayment: 1, preview: true });
  assert.strictEqual(pre.status, 200, JSON.stringify(pre.json));
  assert.deepStrictEqual(pre.json.preview.money.after, { paid: 2500, remaining: 8500, net: 11000 });
  assert.deepStrictEqual(pre.json.preview.money.before.paid, 0);
  assert.ok(pre.json.preview.kept.some((k) => /stays Payment Stage/.test(k)));
  assert.strictEqual(rowOf('pay1')['PAYMENT DATE'], '', 'a preview writes nothing');
  assert.strictEqual((await owner('POST', url, { fields, addPayment: 1 })).status, 400, 'not confirmed: refused');
  assert.strictEqual(rowOf('pay1')['PAYMENT DATE'], '');
  const ok = await owner('POST', url, { fields, addPayment: 1, confirmed: true });
  assert.strictEqual(ok.status, 200, JSON.stringify(ok.json));
  const row = rowOf('pay1');
  assert.strictEqual(row['PAYMENT DATE'], '2025-11-20');
  assert.strictEqual(row['PAID THROUGH (1ST INSTALLMENT)'], 'Flywire');
  assert.strictEqual(row['TUITION FEE DEPOSIT(1st Installment)'], '2500');
  assert.strictEqual(row['REMAINING TUITION FEE'], '8,500.00');
  assert.strictEqual(row[S], 'Payment Stage', 'the stage never moves');
  ['CAS REQUESTED DATE', '2ND INSTALLMENT DATE'].forEach((c) => assert.strictEqual(row[c], '', `no other day: ${c}`));
  // The same installment again, another column, or a part missing: refused.
  assert.match((await owner('POST', url, { fields, addPayment: 1, confirmed: true })).json.error, /already recorded/);
  const second = { '2ND INSTALLMENT DATE': '2025-12-01', 'PAID THROUGH (2ND INSTALLMENT)': 'Convera', 'TUITION FEE DEPOSIT(2nd Installment)': '1000' };
  assert.match((await owner('POST', url, { fields: { ...second, 'CAS REQUESTED DATE': '2025-12-02' }, addPayment: 2, confirmed: true })).json.error, /one installment/);
  assert.match((await owner('POST', url, { fields: { ...second, '2ND INSTALLMENT DATE': '' }, addPayment: 2, confirmed: true })).json.error, /Payment Date/);
  assert.match((await owner('POST', url, { fields: { ...second, 'PAID THROUGH (2ND INSTALLMENT)': 'Cash' }, addPayment: 2, confirmed: true })).json.error, /Flywire|Convera|Direct Bank Transfer|choice|PAID THROUGH/i);
  // A 2nd installment before the 1st is refused (the order of the days).
  assert.strictEqual((await owner('POST', url, { fields: { ...second, '2ND INSTALLMENT DATE': '2025-11-01' }, addPayment: 2, confirmed: true })).status, 400);
  assert.strictEqual((await owner('POST', url, { fields: second, addPayment: 2, confirmed: true })).status, 200);
  assert.strictEqual(rowOf('pay1')['REMAINING TUITION FEE'], '7,500.00');
});

test('J1: the Visa tab: the UKVI interview, its result, and the Visa Refused Date', { timeout: 120000 }, async (t) => {
  const { client, rowOf } = await startServer(t, ROWS);
  const owner = await client('owner');
  const url = '/api/cards/vis1/sheet';
  assert.match((await owner('POST', url, { fields: { 'UKVI INTERVIEW RESULT': 'Pass' }, confirmed: true })).json.error, /UKVI Interview is Yes/);
  assert.strictEqual((await owner('POST', url, { fields: { 'UKVI INTERVIEW': 'Maybe' }, confirmed: true })).status, 400);
  // A result of Fail is written and moves nothing.
  const fail = await owner('POST', url, { fields: { 'UKVI INTERVIEW': 'Yes', 'UKVI INTERVIEW RESULT': 'Fail', 'VISA REFUSED DATE': '2025-11-10' }, confirmed: true });
  assert.strictEqual(fail.status, 200, JSON.stringify(fail.json));
  assert.strictEqual(rowOf('vis1')[S], 'Visa Lodge');
  assert.strictEqual(rowOf('vis1')['VISA REFUSED DATE'], '2025-11-10');
  // Received and refused, both: refused.
  assert.match((await owner('POST', url, { fields: { 'VISA RECEIVED DATE': '2025-11-12' }, confirmed: true })).json.error, /not both/);
  // Refused before it was lodged: refused.
  assert.strictEqual((await owner('POST', url, { fields: { 'VISA REFUSED DATE': '2025-10-01' }, confirmed: true })).status, 400);
});

test('J1: the new choices, the order of the new days, and Visa Rejected needs the Visa Refused Date', () => {
  for (const n of [1, 2, 3, 4]) assert.deepStrictEqual(Teams.CHOICES[Teams.PAID_THROUGH(n)], ['Flywire', 'Convera', 'Direct Bank Transfer']);
  assert.deepStrictEqual(Teams.CHOICES['UKVI INTERVIEW'], ['Yes', 'No']);
  assert.deepStrictEqual(Teams.CHOICES['UKVI INTERVIEW RESULT'], ['Pass', 'Fail']);
  assert.strictEqual(Teams.INSTALLMENT_DATE(1), 'PAYMENT DATE');
  assert.strictEqual(Teams.INSTALLMENT_DATE(3), '3RD INSTALLMENT DATE');
  assert.strictEqual(Teams.INSTALLMENT_AMOUNT(4), 'TUITION FEE DEPOSIT(4th Installment)');
  const pairs = Teams.DATE_ORDER.map((p) => p.slice(0, 2).join(' < '));
  ['PAYMENT DATE < 2ND INSTALLMENT DATE', '2ND INSTALLMENT DATE < 3RD INSTALLMENT DATE', '3RD INSTALLMENT DATE < 4TH INSTALLMENT DATE', 'VISA LODGE DATE < VISA REFUSED DATE']
    .forEach((p) => assert.ok(pairs.includes(p), p));
  const lodged = { [S]: 'Visa Lodge', 'PAYMENT DATE': '2025-10-10', 'CAS RECEIVED DATE': '2025-10-20', 'VISA LODGE DATE': '2025-10-25' };
  assert.ok(Teams.stageNeeds(lodged, 'Visa Rejected', 'Visa Lodge').missing.includes('VISA REFUSED DATE'), 'Visa Rejected needs the Visa Refused Date');
  assert.ok(!Teams.stageNeeds({ ...lodged, 'VISA REFUSED DATE': '2025-11-10' }, 'Visa Rejected', 'Visa Lodge').missing.length);
  assert.ok(!Teams.stageNeeds(lodged, 'Visa Lodge', 'CAS Issued').missing.includes('VISA REFUSED DATE'), 'only Visa Rejected');
  assert.ok(Teams.heldBy('Visa Rejected').includes('VISA REFUSED DATE'), 'and keeps needing it');
  assert.match(Teams.rowProblem(lodged, { ...lodged, 'VISA RECEIVED DATE': '2025-11-12', 'VISA REFUSED DATE': '2025-11-10' }), /not both/);
  assert.match(Teams.rowProblem(lodged, { ...lodged, 'VISA REFUSED DATE': '2025-10-01' }), /refused before it was lodged/);
  assert.match(Teams.rowProblem(lodged, { ...lodged, 'UKVI INTERVIEW': 'No', 'UKVI INTERVIEW RESULT': 'Pass' }), /UKVI Interview is Yes/);
  assert.strictEqual(Teams.rowProblem(lodged, { ...lodged, 'UKVI INTERVIEW': 'Yes', 'UKVI INTERVIEW RESULT': 'Fail' }), '');
  // The documents' fixed names, and the name a file is saved under.
  // (Answer 80: English Test Report and Medium Of Instruction are one document; test/answer-80.test.js.)
  assert.deepStrictEqual(Fields.documentTypesOf('application').map((d) => d.name), ['Academics', 'Passport', 'English Test Report / Medium Of Instruction', 'Curriculum Vitae', 'Letter Of Recommendation', 'Statement Of Purpose', 'Offer Letter', 'Deferred Offer Letter', 'Additional / Supporting Document']); // answer 84: the two offer letters
  assert.deepStrictEqual(Fields.DOCUMENT_TYPES.filter((d) => !d.required && !d.olderOf && !d.when).map((d) => d.name), ['Additional / Supporting Document']); // answer 84: the offer letters are needed by `when`
  assert.strictEqual(Fields.documentName('Academics', 'Sarita Adhikari', '.pdf'), 'Academics_Sarita Adhikari.pdf');
  assert.strictEqual(Fields.documentName('Passport', 'Ram_Bahadur  Thapa', '.JPG'), 'Passport_Ram Bahadur Thapa.jpg');
});

test('J: a sheet saved before version 1.6 gets the new columns, empty, beside their own, and no cell changes', () => {
  const old = DEFAULT_COLUMNS.filter((c) => !TASK_J_COLUMNS.some(([n]) => n === c));
  const row = { _id: 'old1', 'FIRST NAME': 'Hari', 'LAST NAME': 'Testsix', [S]: 'Visa Issued', 'STUDENT SOURCE': 'Social Media', 'PAYMENT DATE': '2025-10-10',
    'TUITION FEE DEPOSIT(1st Installment)': '5000', 'TUITION FEE DEPOSIT(2nd Installment)': '2000', 'CAS RECEIVED DATE': '2025-10-20', 'VISA LODGE DATE': '2025-10-25',
    'VISA RECEIVED DATE': '2025-11-15', REMARKS: 'kept as it was' };
  const raw = { revision: 3, activeSheetId: 's1', sheets: [{ id: 's1', name: 'Jan Intake 2026', columns: old.slice(), rows: [{ ...row }] }] };
  const wb = migrateWorkbook(JSON.parse(JSON.stringify(raw)));
  const sh = wb.sheets[0];
  TASK_J_COLUMNS.forEach(([name, after]) => {
    assert.ok(sh.columns.includes(name), name);
    if (after && sh.columns.includes(after)) assert.ok(sh.columns.indexOf(name) > sh.columns.indexOf(after), `${name} after ${after}`);
  });
  assert.deepStrictEqual(sh.columns.filter((c) => old.includes(c)), old, 'the old columns keep their order');
  Object.entries(row).forEach(([k, v]) => assert.strictEqual(sh.rows[0][k], v, k));
  assert.strictEqual(sh.rows.length, 1);
  TASK_J_COLUMNS.forEach(([name]) => assert.ok(!sh.rows[0][name], `${name} stays empty`));
});

test('J: the Manager has Admin\'s rights, except over an Admin account', { timeout: 120000 }, async (t) => {
  const { client, rowOf } = await startServer(t, ROWS);
  const chief = await client('chief');
  const card = await chief('GET', '/api/cards/pay1');
  assert.strictEqual(card.json.can.edit, true, 'the Manager changes students');
  const day = await chief('POST', '/api/cards/pay1/sheet', { fields: { 'CAS REQUESTED DATE': '2025-11-01' }, confirmed: true });
  assert.strictEqual(day.status, 200, JSON.stringify(day.json));
  assert.strictEqual(rowOf('pay1')['CAS REQUESTED DATE'], '2025-11-01');
  const users = await chief('GET', '/api/users');
  assert.strictEqual(users.status, 200, 'the Manager sees Users');
  const onAdmin = await chief('POST', `/api/users/${ID.owner}`, { action: 'disable' });
  assert.strictEqual(onAdmin.status, 403);
  assert.match(onAdmin.json.error, /Only Admin/);
  const onStaff = await chief('POST', `/api/users/${ID.sunita}`, { action: 'disable' });
  assert.strictEqual(onStaff.status, 200, JSON.stringify(onStaff.json));
  assert.strictEqual(Teams.isReadOnly({ role: 'manager', departments: [] }), false);
  assert.strictEqual(Teams.hasAdminRights({ role: 'manager', departments: [] }), true);
});
