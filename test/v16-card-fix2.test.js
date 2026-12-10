// Version 1.6, task J, fix round 2 (the second review of 4 Dec 2026): three more ways a Payment, CAS or Visa value reached an account
// without those tabs (the Application, Mock and Follow-up Teams, a branch on a student who is not its own), now closed:
//   the message words ({remaining_fee}, {payment_date} ...): not offered, refused in preview and send, and a message someone else sent
//   that holds such a value is shown without its subject and words (read time only; the stored message is unchanged);
//   "Details to check": a team ticks off only the checks it is shown, and is never sent a ticked payment, CAS or visa check or its note;
//   a removed payment, CAS or visa task's note (its updates).
// Then a walk of every /api route the server and its pages name, as the Application, Mock and Follow-up Teams and a branch, searching
// every answer for the seeded values, so a new route cannot send them again unnoticed. Made-up students and accounts only.
const { adminSheet } = require('./helpers/card-set'); // answer 66: details on the card, the stage on the sheet
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { blankWorkbook } = require('../student-details/workbook');
const Teams = require('../shared/teams');
const Fields = require('../student-details/card-fields');
const Messages = require('../student-details/messages');
const { tempDir } = require('./helpers/temp-dir');
const { proofFor } = require('./helpers/stage-proof');

const S = 'APPLICATION STATUS';
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ID = { owner: 'a0a0a0a0a0a0a0a1', chief: 'b1b1b1b1b1b1b1b2', chitwan: 'c2c2c2c2c2c2c2c3', asha: 'd3d3d3d3d3d3d3d4', mina: 'e4e4e4e4e4e4e4e5', sunita: 'f5f5f5f5f5f5f5f6' };

async function startServer(t, rows) {
  const root = tempDir('niec-v16fix2-', t);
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
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const send = async (method, url, body, raw) => {
      let res;
      try {
        res = await fetch(base + url, { method, signal: AbortSignal.timeout(8000), headers: { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
      } catch (e) { return { status: 0, json: null, text: '' }; } // a stream that does not end (the live updates)
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      let text = '';
      try { text = Buffer.from(await res.arrayBuffer()).toString('utf8'); } catch (e) { return { status: 0, json: null, text: '' }; }
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
    const call = (method, url, body) => send(method, url, body, false);
    // The same made-up PDF goes into several documents here: said yes to at once (answer 85 asks first; test/answer-85.test.js).
    call.upload = (rowId, key, ext, bytes) => send('POST', `/api/cards/${rowId}/files/${key}?ext=${encodeURIComponent(ext)}&confirm=1`, bytes, true);
    assert.strictEqual((await call('POST', '/api/login', { username, password: PASSWORD })).status, 200, username);
    return call;
  };
  return { client };
}

const SEEN_TOO = { 'APPLICATION SUBMISSION DATE': '2025-09-01', 'OFFER RECEIVED DATE': '2025-10-01', 'PRE CAS INTERVIEW': 'Passed', 'UNIVERSITY NAME': 'Made-up University', 'COURSE NAME': 'MSc Test' };
const ROWS = [
  { _id: 'app1', 'FIRST NAME': 'Sarita', 'LAST NAME': 'Testone', EMAIL: 'sarita@example.com', 'CONTACT NUMBER': '9800000001', [S]: 'Application Stage', 'STUDENT SOURCE': 'Social Media' },
  { _id: 'pay1', 'FIRST NAME': 'Bina', 'LAST NAME': 'Testtwo', EMAIL: 'bina@example.com', 'CONTACT NUMBER': '9800000002', [S]: 'Payment Stage', 'STUDENT SOURCE': 'Social Media', ...SEEN_TOO },
  { _id: 'cas2', 'FIRST NAME': 'Hari', 'LAST NAME': 'Testsix', [S]: 'CAS Stage', 'STUDENT SOURCE': 'Social Media', ...SEEN_TOO },
  { _id: 'br1', 'FIRST NAME': 'Gita', 'LAST NAME': 'Testfour', EMAIL: 'gita@example.com', 'CONTACT NUMBER': '9800000004', [S]: 'Payment Stage', 'STUDENT SOURCE': 'Chitwan Branch', 'RECEIVING PARTNER': 'Chitwan Branch', ...SEEN_TOO, 'GROSS FEE': '16543' },
  { _id: 'inq1', 'FIRST NAME': 'Anil', 'LAST NAME': 'Testfive', EMAIL: 'anil@example.com', 'CONTACT NUMBER': '9800000005', [S]: 'Inquiry', 'STUDENT SOURCE': 'Social Media' },
  { _id: 'inq2', 'FIRST NAME': 'Maya', 'LAST NAME': 'Testseven', [S]: 'Inquiry', 'STUDENT SOURCE': 'Social Media' },
  { _id: 'mock1', 'FIRST NAME': 'Ram', 'LAST NAME': 'Testeight', [S]: 'Mock Stage', 'STUDENT SOURCE': 'Social Media', ...SEEN_TOO, 'PRE CAS INTERVIEW': '' },
];
const STAGE_BODY = { subject: 'Balance due: {remaining_fee}', body: 'Dear {first_name}, fee {gross_fee}, scholarship {scholarship}, after it {fee_after_scholarship}, remaining {remaining_fee}, paid on {payment_date}, CAS {cas_date}, visa {visa_date}.', whatsapp: 'Remaining {remaining_fee}, paid {payment_date}' };
const PLAIN_BODY = { subject: 'Hello {first_name}', body: 'Dear {first_name},\n\nYour course is {course} at {university}.\n\n{options_table}', whatsapp: 'Hello {first_name}, see you on Monday at {company_name}.' };

test('the message words of Payment, CAS and Visa: only for an account that sees those tabs (unit)', () => {
  assert.deepStrictEqual([...Messages.STAGE_WORDS].sort(), ['cas_date', 'fee_after_scholarship', 'gross_fee', 'payment_date', 'remaining_fee', 'scholarship', 'visa_date']);
  // Every one of them is filled in from a Payment, CAS or Visa column, and no other word is.
  const row = Object.fromEntries(Teams.STAGE_TAB_COLUMNS.map((c) => [c, /DATE/.test(c) ? '2025-10-17' : '4321']));
  const all = Messages.valuesFor({ row: { ...row, 'FIRST NAME': 'A' } });
  const none = Messages.valuesFor({ row: { 'FIRST NAME': 'A' } });
  const filled = Object.keys(all).filter((k) => all[k] && all[k] !== none[k] && !/_phrase$/.test(k));
  assert.deepStrictEqual(filled.sort(), [...Messages.STAGE_WORDS].sort());
  assert.strictEqual(Messages.stageWordIn('Hello {first_name}', 'x {remaining_fee}'), 'remaining_fee');
  assert.strictEqual(Messages.stageWordIn('Hello {first_name} {options_table}'), '');
  // Who sees the tabs somewhere (the words list, /api/templates): Admin, the Manager, a branch; never the three teams.
  assert.strictEqual(Teams.seesStageTabsSomewhere({ role: 'admin', departments: [] }), true);
  assert.strictEqual(Teams.seesStageTabsSomewhere({ role: 'manager', departments: [] }), true);
  assert.strictEqual(Teams.seesStageTabsSomewhere({ role: 'staff', departments: ['chitwan'] }), true);
  for (const d of ['application', 'mock', 'followup']) assert.strictEqual(Teams.seesStageTabsSomewhere({ role: 'staff', departments: [d] }), false, d);
});

test('messages, checks and removed tasks: no Payment, CAS or Visa value for the teams; then every /api route walked', { timeout: 300000 }, async (t) => {
  const { client } = await startServer(t, ROWS);
  const owner = await client('owner');
  const chief = await client('chief');
  const asha = await client('asha');
  const mina = await client('mina');
  const sunita = await client('sunita');
  const chitwan = await client('chitwan');
  const ok = (r, what) => assert.strictEqual(r.status, 200, `${what}: ${r.status} ${r.text}`);

  // The Follow-up Team sends inq2 on (its shortlist, given to the Application Team), so it keeps the student on its list later.
  let r = await sunita('POST', '/api/cards/inq2/options', { university: 'North Made-up University', course: 'BSc Computing' });
  ok(r, 'sunita shortlists');
  const opt = r.json.option || r.json.card.options.slice(-1)[0];
  ok(await sunita('POST', '/api/cards/inq2/options/send', { ids: [opt.id] }), 'sunita sends on'); // answer 70: no partner

  // ---- Admin's own work, with values found nowhere else ----
  ok(await owner('POST', '/api/cards/pay1/sheet', { fields: { 'GROSS FEE': '17321', SCHOLARSHIP: '1913' }, confirmed: true }), 'fees');
  ok(await owner('POST', '/api/cards/pay1/sheet', { fields: { 'PAYMENT DATE': '2025-10-17', 'PAID THROUGH (1ST INSTALLMENT)': 'Flywire', 'TUITION FEE DEPOSIT(1st Installment)': '2741' }, addPayment: 1, confirmed: true }), '1st installment');
  ok(await owner('POST', '/api/cards/pay1/sheet', { fields: { '2ND INSTALLMENT DATE': '2025-10-26', 'PAID THROUGH (2ND INSTALLMENT)': 'Convera', 'TUITION FEE DEPOSIT(2nd Installment)': '3163' }, addPayment: 2, confirmed: true }), '2nd installment');
  ok(await owner.upload('pay1', 'payment-receipt-1st-installment', '.pdf', Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n')), 'receipt');
  const ownerRow = (await owner('GET', '/api/cards/pay1')).json.student.row;
  const remaining = String(ownerRow['REMAINING TUITION FEE'] || '');
  assert.ok(remaining, 'the Remaining Tuition Fee is worked out');
  // A Payment Date typed on students with no offer: Admin's "Details to check" names the day; Admin ticks both off.
  ok(await owner('POST', '/api/cards/app1/sheet', { fields: { 'PAYMENT DATE': '2025-10-19' }, confirmed: true }), 'payment day on app1');
  ok(await owner('POST', '/api/cards/inq1/sheet', { fields: { 'PAYMENT DATE': '2025-10-23', 'CAS REQUESTED DATE': '2025-10-21' }, confirmed: true }), 'days on inq1');
  ok(await owner('POST', '/api/cards/inq1/checks', { key: 'pay-no-offer:2025-10-23' }), 'Admin ticks off inq1');
  const appChecks = (await owner('GET', '/api/cards/app1')).json.checks.map((c) => c.key);
  assert.ok(appChecks.includes('pay-no-offer:2025-10-19'), `Admin is told: ${appChecks}`);

  // ---- 1. Messages ----
  // /api/templates: the words list without the Payment, CAS and Visa words for the teams.
  for (const [who, c, has] of [['owner', owner, true], ['chief', chief, true], ['chitwan', chitwan, true], ['asha', asha, false], ['mina', mina, false], ['sunita', sunita, false]]) {
    const keys = (await c('GET', '/api/templates')).json.fields.map(([k]) => k);
    Messages.STAGE_WORDS.forEach((w) => assert.strictEqual(keys.includes(w), has, `${who}: {${w}} ${has ? 'offered' : 'not offered'}`));
    assert.ok(keys.includes('first_name') && keys.includes('options_table'), `${who}: the other words stay`);
  }
  // Preview and send: refused in plain words to the teams, on any student they may change.
  for (const [who, c, id] of [['asha', asha, 'pay1'], ['mina', mina, 'pay1'], ['asha', asha, 'mock1'], ['sunita', sunita, 'inq1']]) {
    for (const [route, body] of [['preview', STAGE_BODY], ['send', { ...STAGE_BODY, channel: 'whatsapp' }], ['send', { ...STAGE_BODY, channel: 'email' }]]) {
      const out = await c('POST', `/api/cards/${id}/messages/${route}`, body);
      assert.strictEqual(out.status, 400, `${who} ${route} ${body.channel || ''} on ${id}: ${out.status} ${out.text}`);
      assert.match(out.json.error, /^\{[a-z_]+\} is one of the student's Payment, CAS or Visa details, which your account does not see\./);
    }
    // Without those words the message works as before.
    ok(await c('POST', `/api/cards/${id}/messages/preview`, PLAIN_BODY), `${who} plain preview on ${id}`);
  }
  // A branch on another branch's (or the office's) student does not reach it at all; on its own student it uses the words.
  assert.strictEqual((await chitwan('POST', '/api/cards/pay1/messages/preview', STAGE_BODY)).status, 404);
  r = await chitwan('POST', '/api/cards/br1/messages/preview', STAGE_BODY);
  ok(r, 'the branch on its own student');
  assert.match(r.json.text, /16543/);
  // Admin and the Manager: the values are filled in.
  for (const [who, c] of [['owner', owner], ['chief', chief]]) {
    r = await c('POST', '/api/cards/pay1/messages/preview', STAGE_BODY);
    ok(r, `${who} preview`);
    assert.match(r.json.text, /17321/, who);
    assert.match(r.json.text, /17 October 2025/, who);
  }
  // Admin opens WhatsApp and prepares an email (no mailbox in a test: kept as a preview, nothing leaves) with the values, and one
  // email without any.
  ok(await owner('POST', '/api/cards/pay1/messages/send', { channel: 'whatsapp', whatsapp: 'Hello {first_name}, your remaining tuition fee is {remaining_fee}; we got {gross_fee} on {payment_date}.' }), 'Admin WhatsApp');
  ok(await owner('POST', '/api/cards/pay1/messages/send', { channel: 'email', subject: 'Balance due: {remaining_fee}', body: 'Dear {first_name}, your remaining fee is {remaining_fee}.' }), 'Admin email');
  ok(await owner('POST', '/api/cards/pay1/messages/send', { channel: 'email', subject: 'Your mock interview', body: 'Dear {first_name}, see you on Monday.' }), 'Admin plain email');
  ok(await asha('POST', '/api/cards/pay1/messages/send', { channel: 'whatsapp', whatsapp: 'Hello {first_name}, your documents look fine.' }), 'asha WhatsApp');
  const ownMessages = (await owner('GET', '/api/cards/pay1')).json.card.messages;
  assert.strictEqual(ownMessages.length, 4);
  for (const [who, c] of [['asha', asha], ['mina', mina]]) {
    const list = (await c('GET', '/api/cards/pay1')).json.card.messages;
    assert.strictEqual(list.length, 4, `${who}: every message is listed`);
    const withheld = list.filter((m) => m.withheld);
    assert.strictEqual(withheld.length, 2, `${who}: the two with values are withheld: ${JSON.stringify(list)}`);
    withheld.forEach((m) => assert.strictEqual(m.subject, 'Message about Payment, CAS or Visa'));
    assert.ok(list.some((m) => m.subject === 'Your mock interview' && !m.withheld), `${who}: a message without values is shown as it is`);
    for (const m of list) {
      const one = await c('GET', `/api/cards/pay1/messages/${m.id}`);
      ok(one, `${who} reads ${m.id}`);
      if (m.withheld) { assert.strictEqual(one.json.message.withheld, true); assert.match(one.json.text, /shown only to Admin, the Manager and the student's branch/); }
      assert.doesNotMatch(one.text, /17321|17,321|2025|October|Balance due/, `${who}: ${one.text}`);
    }
  }
  // Admin and the Manager read them all; the stored messages are unchanged.
  for (const c of [owner, chief]) {
    const list = (await c('GET', '/api/cards/pay1')).json.card.messages;
    assert.ok(list.every((m) => !m.withheld));
    assert.ok(list.some((m) => /^Balance due: £/.test(m.subject)));
    const wa = list.find((m) => m.channel === 'whatsapp' && m.by === 'Owner Demo');
    assert.match((await c('GET', `/api/cards/pay1/messages/${wa.id}`)).json.text, /17321 on 17 October 2025/);
  }
  // Asha's own message stays hers to read.
  const ashaOwn = (await asha('GET', '/api/cards/pay1')).json.card.messages.find((m) => m.by === 'Asha Demo');
  assert.match((await asha('GET', `/api/cards/pay1/messages/${ashaOwn.id}`)).json.text, /your documents look fine/);

  // ---- 2. Details to check ----
  // The Application Team may change app1, but is not shown its payment check: a right and a wrong day answer the same, and nothing
  // is ticked off or written.
  const wrong = await asha('POST', '/api/cards/app1/checks', { key: 'pay-no-offer:2025-10-18' });
  const right = await asha('POST', '/api/cards/app1/checks', { key: 'pay-no-offer:2025-10-19' });
  const unknown = await asha('POST', '/api/cards/app1/checks', { key: 'no-such-check' });
  assert.deepStrictEqual([wrong.status, wrong.json], [unknown.status, unknown.json]);
  assert.deepStrictEqual([right.status, right.json], [unknown.status, unknown.json]);
  assert.ok((await owner('GET', '/api/cards/app1')).json.checks.some((c) => c.key === 'pay-no-offer:2025-10-19'), 'Admin\'s check is still on the list');
  // Admin ticks it off: Admin sees the note; the teams get neither the note nor the key.
  ok(await owner('POST', '/api/cards/app1/checks', { key: 'pay-no-offer:2025-10-19' }), 'Admin ticks off app1');
  const ownerApp = (await owner('GET', '/api/cards/app1')).json.card;
  assert.ok(ownerApp.notes.some((n) => n.text === 'Checked and correct: Payment made 19 Oct 2025, but no offer is recorded.'));
  assert.ok(ownerApp.checked['pay-no-offer:2025-10-19']);
  for (const [who, c, id] of [['asha', asha, 'app1'], ['mina', mina, 'app1'], ['sunita', sunita, 'inq1']]) {
    const got = await c('GET', `/api/cards/${id}`);
    ok(got, `${who} opens ${id}`);
    assert.ok(!got.json.card.notes.some((n) => /^Checked and correct: Payment made/.test(n.text)), `${who}: no "Checked and correct" of a payment on ${id}`);
    assert.ok(!Object.keys(got.json.card.checked || {}).some((k) => /^(pay-no-offer|order|visa-no-lodge|stage-no-date):/.test(k)), `${who}: no stage check key on ${id}`);
  }

  // ---- 3. A removed payment task ----
  // Admin gives the Mock Team a task chosen as Payment, in words that do not say so, and the Manager gives one to Admin's own list;
  // both get an update with an amount and are removed.
  const give = async (c, team, text) => { const g = await c('POST', '/api/cards/pay1/tasks', { team, text, tag: 'payment', priority: 'high' }); ok(g, `give ${text}`); return g.json.card.tasks.find((x) => x.text === require('../shared/text-case').note(text)) /* answer 86: saved as a note is */; };
  const t1 = await give(owner, 'mock', 'Call the student about the next step');
  const t2 = await give(chief, 'head', 'Check The 4th Installment');
  // (The Mock Team's own task is the Mock Team's to read, as when it was open; its amount is not searched for in the Mock Team's walk.)
  for (const [tk, words] of [[t1, 'The student paid 4,391 at the bank.'], [t2, 'The student paid 4,517 by Convera.']]) {
    ok(await owner('POST', `/api/cards/pay1/tasks/${tk.id}`, { comment: words }), 'update');
    ok(await owner('POST', `/api/cards/pay1/tasks/${tk.id}/delete`, {}), 'remove');
  }
  const ownerNotes = (await owner('GET', '/api/cards/pay1')).json.card.notes.map((n) => n.text);
  assert.ok(ownerNotes.some((x) => /^Task removed by Owner Demo \(given by Owner Demo to Mock Team\): Call the student about the next step\nUpdates: .*4,391 at the bank/.test(x)), 'Admin keeps every word');
  assert.ok(ownerNotes.some((x) => /^Task removed by Owner Demo \(given by Chief Demo to .*\): Check The 4th Installment\nUpdates: .*4,517 by Convera/.test(x)), 'Admin keeps every word');
  const ashaNotes = (await asha('GET', '/api/cards/pay1')).json.card.notes.map((n) => n.text);
  assert.ok(!ashaNotes.some((x) => /installment|4,391|4,517|Convera|bank/.test(x)), `asha: ${JSON.stringify(ashaNotes)}`);
  assert.ok(ashaNotes.includes('Task removed by Owner Demo (given by Owner Demo to Mock Team): Call the student about the next step'), 'asha: the first line only of a task its words do not show as payment');
  const minaNotes = (await mina('GET', '/api/cards/pay1')).json.card.notes.map((n) => n.text);
  assert.ok(minaNotes.some((x) => /Call the student about the next step\nUpdates: .*4,391/.test(x)), 'the Mock Team had that task: it keeps its updates');
  assert.ok(!minaNotes.some((x) => /4th installment/.test(x)), 'not Admin\'s own payment task');

  // ---- 4. The Follow-up list: the steps of answer 38 ----
  for (const [id, stage, extra] of [['inq2', 'CAS Stage', { ...SEEN_TOO, 'PAYMENT DATE': '2025-10-11', 'TUITION FEE DEPOSIT(1st Installment)': '2500', 'CAS REQUESTED DATE': '2025-10-12', 'CAS RECEIVED DATE': '2025-10-14' }]]) {
    ok(await adminSheet(owner, (wb) => { wb.sheets.forEach((sh) => sh.rows.forEach((x) => { if (x._id === id) Object.assign(x, extra, proofFor(stage, { ...x, ...extra }), { [S]: stage }); })); }), `move ${id}`);
  }
  const fu = (await sunita('GET', '/api/followup')).json.students.find((x) => x.id === 'inq2');
  assert.deepStrictEqual([fu.progress.latest.text, fu.progress.latest.sub], ['CAS issued', '']);
  assert.strictEqual((await owner('GET', '/api/followup')).json.students.find((x) => x.id === 'inq2').progress.latest.text, 'CAS received', 'Admin\'s own words stay');

  // ---- 5. Every /api route, walked as each team ----
  const nice = (iso) => { const [y, m, d] = iso.split('-').map(Number); const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]; const long = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]; return [iso, `${d} ${mon} ${y}`, `${d} ${long} ${y}`]; };
  const money = (v) => { const n = Number(String(v).replace(/,/g, '')); return [String(v), n.toLocaleString('en-GB'), n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })]; };
  const NEEDLES = [...new Set([
    ...['2025-10-17', '2025-10-26', '2025-10-19', '2025-10-23', '2025-10-21', '2025-10-11', '2025-10-14'].flatMap(nice),
    ...['17321', '1913', '2741', '3163', '4517', remaining].flatMap(money),
    'Flywire', 'Convera', 'Balance due', 'Payment Receipt 1st Installment_',
  ].filter((n) => n.length >= 4))];
  // The routes: every '/api/...' the server and its pages name (read from the code now, so a new route is walked too), less the ones
  // that end the session or start work (log out, sign in, the live stream, phone pairing, backups, locks).
  const SKIP = /^\/api\/(logout|login|live|push|lock|unlock|restore|demo|sync|sessions\/end-others|activity\/clear|my-mail\/(delete|signature\/delete)|course-watch\/(run|confirm))/;
  const sources = [path.join(ROOT, 'student-details'), path.join(ROOT, 'shared')].flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.js')).map((f) => path.join(d, f)));
  const named = new Set();
  sources.forEach((f) => {
    const code = fs.readFileSync(f, 'utf8');
    for (const m of code.matchAll(/['`](\/api\/[A-Za-z0-9_./-]*)/g)) named.add(m[1].replace(/\/+$/, ''));
    // A route matched by a pattern (/^\/api\/followup\/([\w-]{1,64})$/): its fixed beginning.
    for (const m of code.matchAll(/\/\^\\\/api((?:\\\/[A-Za-z0-9_-]+)*)/g)) named.add(`/api${m[1].replace(/\\\//g, '/')}`);
  });
  // The patterns with a fixed end: Admin's backup files.
  ['/api/backup/students.json', '/api/backup/fact-file.json'].forEach((p) => named.add(p));
  const routes = [...named].filter((p) => p !== '/api' && !SKIP.test(p)).sort();
  assert.ok(routes.length > 60, `the routes were read from the code (${routes.length})`);
  ['/api/templates', '/api/followup', '/api/today', '/api/tasks', '/api/my-dashboard', '/api/data', '/api/students/search', '/api/card-lists'].forEach((p) => assert.ok(routes.includes(p), `${p} is walked`));
  const PARTS = ['profile', 'notes', 'options', 'messages', 'source', 'sheet', 'tasks', 'checks'];
  const ids = ROWS.map((x) => x._id);
  for (const [who, c] of [['asha', asha], ['mina', mina], ['sunita', sunita], ['chitwan', chitwan]]) {
    const sent = [];
    const keep = (url, got) => { if (got.status === 200) sent.push([url, got.text]); return got; };
    for (const p of routes) keep(p, await c('GET', p));
    for (const q of ['Test', 'Bina', 'Anil', 'a', '9800']) keep(`/api/students/search?q=${q}`, await c('GET', `/api/students/search?q=${q}`));
    keep('/api/students/check', await c('POST', '/api/students/check', { rows: ROWS.map((x) => ({ email: x.EMAIL || '', phone: x['CONTACT NUMBER'] || '' })) }));
    let opened = 0;
    for (const id of ids) {
      const card = keep(`/api/cards/${id}`, await c('GET', `/api/cards/${id}`));
      if (card.status !== 200) continue;
      opened += 1;
      for (const part of PARTS) keep(`/api/cards/${id}/${part}`, await c('GET', `/api/cards/${id}/${part}`));
      for (const d of Fields.DOCUMENT_TYPES) {
        const f = await c('GET', `/api/cards/${id}/files/${d.key}`);
        if (['payment', 'cas', 'visa'].includes(d.tab) && id !== 'br1') assert.notStrictEqual(f.status, 200, `${who}: ${d.key} of ${id} is not served`);
        if (d.tab === 'application' || d.tab === 'mock') keep(`/api/cards/${id}/files/${d.key}`, f);
      }
      for (const m of card.json.card.messages || []) keep(`/api/cards/${id}/messages/${m.id}`, await c('GET', `/api/cards/${id}/messages/${m.id}`));
      for (const tk of card.json.card.tasks || []) {
        keep(`/api/cards/${id}/tasks/${tk.id} finishState`, await c('POST', `/api/cards/${id}/tasks/${tk.id}`, { finishState: true }));
      }
      keep(`/api/cards/${id}/messages/preview`, await c('POST', `/api/cards/${id}/messages/preview`, PLAIN_BODY));
      const stageWords = await c('POST', `/api/cards/${id}/messages/preview`, STAGE_BODY);
      if (id !== 'br1') assert.notStrictEqual(stageWords.status, 200, `${who}: the Payment words on ${id}`);
      if (id !== 'br1') keep(`/api/cards/${id}/messages/preview (words)`, stageWords); // (the branch's own student: its own words back)
      // Guessing a check's key answers as for any unknown key.
      for (const key of ['pay-no-offer:2025-10-19', 'pay-no-offer:2025-10-23', 'stage-no-date:paid:Payment Stage', 'stage-no-date:cas:CAS Stage']) {
        const g = await c('POST', `/api/cards/${id}/checks`, { key });
        const u = await c('POST', `/api/cards/${id}/checks`, { key: 'no-such-check' });
        if (id !== 'br1') assert.deepStrictEqual([g.status, g.json && g.json.error], [u.status, u.json && u.json.error], `${who}: ${key} on ${id}`);
      }
    }
    assert.ok(opened >= (who === 'chitwan' ? 1 : 2), `${who} opened ${opened} cards`);
    assert.strictEqual((await c('GET', '/api/me')).status, 200, `${who} is still signed in after the walk`);
    // A branch is sent its own student's values (br1 holds none of these) and the names of the Payment columns.
    for (const [url, text] of sent) {
      // A number is found as a number: not inside a longer run of letters and digits, such as a university's random id
      // ("d43163af334c" holds 3163; with 300 random ids in /api/facts that happened on about one run in ten).
      NEEDLES.concat(who === 'mina' ? [] : money('4391')).forEach((n) => {
        const at = /^[\d,.]+$/.test(n) ? text.search(new RegExp(`(?<![0-9A-Za-z])${n.replace(/[.]/g, '\\.')}(?![0-9A-Za-z])`)) : text.indexOf(n);
        assert.ok(at < 0, `${who}: "${n}" is in ${url}: ...${text.slice(Math.max(0, at - 160), at + 60)}...`);
      });
    }
    assert.ok(sent.length > routes.length / 4, `${who}: ${sent.length} answers searched`);
  }
});
