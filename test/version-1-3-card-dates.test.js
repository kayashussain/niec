// Payment, CAS and visa days recorded on the student card (Admin, and a branch for its own students), checked and confirmed before they
// are saved, never moving the stage and never reaching the admin door; and Admin's whole-sheet save checking each cell it changes.
// Made-up students only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { blankWorkbook } = require('../student-details/workbook');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser test skips itself */ }

const S = 'APPLICATION STATUS';
const TOKEN = 'w'.repeat(40);
const PASSWORD = 'Made-Up-Password-2026';
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// A server with its own data: the students given, and Admin, a Chitwan Branch account, the Application Team and the Mock Team.
async function startServer(t, rows) {
  const root = tempDir('niec-carddates-', t);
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
  const person = (username, name, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name, email: '', role, departments, passwordHash: hash, mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'Owner Demo', 'admin', []), person('chitwan', 'Chitwan Demo', 'staff', ['chitwan']), person('asha', 'Asha Demo', 'staff', ['application']), person('mina', 'Mina Demo', 'staff', ['mock'])] });
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off', NIEC_ADVISOR_WRITE_TOKEN: TOKEN, NIEC_ADVISOR_WRITE_AS: 'owner' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const txt = await res.text();
      return { status: res.status, json: txt ? JSON.parse(txt) : null };
    };
    assert.strictEqual((await call('POST', '/api/login', { username, password: PASSWORD })).status, 200);
    return call;
  };
  const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  const rowOf = (id) => stored().sheets[0].rows.find((r) => r._id === id);
  const notesOf = (id) => { try { return ((JSON.parse(fs.readFileSync(path.join(dir, 'cards.json'), 'utf8')).cards || {})[id] || {}).notes || []; } catch (e) { return []; } };
  const rpc = async (name, args) => {
    const res = await fetch(`${base}/advisor-write/${TOKEN}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
    return (await res.json()).result;
  };
  return { client, stored, rowOf, notesOf, rpc, base };
}

const EVENT_COLS = ['PAYMENT DATE', 'CAS REQUESTED DATE', 'CAS RECEIVED DATE', 'VISA LODGE DATE', 'VFS ATTENDED DATE', 'VISA RECEIVED DATE'];

test('Q1: Admin records a payment day on the card: checked, shown, saved only once confirmed, and the stage never moves', { timeout: 120000 }, async (t) => {
  const { client, rowOf, notesOf, rpc } = await startServer(t, [
    { _id: 'pay1', 'FIRST NAME': 'Asha', 'LAST NAME': 'Testone', [S]: 'Payment Stage', 'OFFER RECEIVED DATE': '2025-10-01', 'APPLICATION SUBMISSION DATE': '2025-09-01' },
    { _id: 'mock1', 'FIRST NAME': 'Bina', 'LAST NAME': 'Testtwo', [S]: 'Mock Stage' },
  ]);
  const admin = await client('owner');
  const card = await admin('GET', '/api/cards/pay1');
  assert.strictEqual(card.status, 200);
  EVENT_COLS.forEach((c) => assert.ok(card.json.can.cols.includes(c), `Admin may record ${c} on the card`));

  // Not confirmed: refused, nothing written.
  const plain = await admin('POST', '/api/cards/pay1/sheet', { fields: { 'PAYMENT DATE': '2025-11-20' } });
  assert.strictEqual(plain.status, 400);
  assert.match(plain.json.error, /Check the days before saving/);
  assert.strictEqual(rowOf('pay1')['PAYMENT DATE'], '');

  // The preview shows what changes and that the stage stays, and writes nothing.
  const pre = await admin('POST', '/api/cards/pay1/sheet', { fields: { 'PAYMENT DATE': '2025-11-20' }, preview: true });
  assert.strictEqual(pre.status, 200, JSON.stringify(pre.json));
  assert.deepStrictEqual(pre.json.preview.changes, [{ column: 'PAYMENT DATE', label: 'Payment date (1st installment)', from: '(empty)', to: '20 Nov 2025' }]);
  assert.deepStrictEqual(pre.json.preview.warnings, []);
  assert.match(pre.json.preview.kept[0], /stays Payment Stage/);
  assert.strictEqual(rowOf('pay1')['PAYMENT DATE'], '', 'a preview writes nothing');

  // Not real dates, and a day still to come, are refused even when confirmed.
  for (const bad of ['paid yes', '2025-02-30', '20/11/2025']) {
    const r = await admin('POST', '/api/cards/pay1/sheet', { fields: { 'PAYMENT DATE': bad }, confirmed: true });
    assert.strictEqual(r.status, 400, bad);
  }
  assert.strictEqual((await admin('POST', '/api/cards/pay1/sheet', { fields: { 'PAYMENT DATE': '2099-01-01' }, preview: true })).status, 400, 'a day still to come');

  // Confirmed: only the day is written, the stage and every other date stay, and the card's notes say what changed.
  const saved = await admin('POST', '/api/cards/pay1/sheet', { fields: { 'PAYMENT DATE': '2025-11-20' }, confirmed: true });
  assert.strictEqual(saved.status, 200, JSON.stringify(saved.json));
  assert.deepStrictEqual(saved.json.changed, ['PAYMENT DATE']);
  const row = rowOf('pay1');
  assert.strictEqual(row['PAYMENT DATE'], '2025-11-20');
  assert.strictEqual(row[S], 'Payment Stage', 'a day never moves the stage');
  EVENT_COLS.filter((c) => c !== 'PAYMENT DATE').forEach((c) => assert.strictEqual(row[c], '', `${c} is not filled in`));
  ['TUITION FEE DEPOSIT(1st Installment)', 'REMAINING TUITION FEE'].forEach((c) => assert.strictEqual(row[c], ''));
  assert.ok(notesOf('pay1').some((n) => /^Changed on the student card: Payment date \(1st installment\): \(empty\) → "2025-11-20"/.test(n.text) && /Owner Demo/.test(n.by || '')), 'written in the student\'s notes as every card edit is');

  // The visa steps keep their order: a CAS received after the visa lodge day is refused, before it is fine.
  assert.strictEqual((await admin('POST', '/api/cards/pay1/sheet', { fields: { 'VISA LODGE DATE': '2025-11-25' }, confirmed: true })).status, 200);
  const late = await admin('POST', '/api/cards/pay1/sheet', { fields: { 'CAS RECEIVED DATE': '2025-11-26' }, preview: true });
  assert.strictEqual(late.status, 400);
  assert.match(late.json.error, /^CAS received date 26 Nov 2025 is after Visa lodge date \(25 Nov 2025\): it comes before that/);
  const ok = await admin('POST', '/api/cards/pay1/sheet', { fields: { 'CAS RECEIVED DATE': '2025-11-21' }, preview: true });
  assert.strictEqual(ok.status, 200);
  const early = await admin('POST', '/api/cards/pay1/sheet', { fields: { 'VISA RECEIVED DATE': '2025-11-24' }, preview: true });
  assert.match(early.json.error, /^Visa received date 24 Nov 2025 is before Visa lodge date \(25 Nov 2025\): it comes after that/);
  const visa = await admin('POST', '/api/cards/pay1/sheet', { fields: { 'VISA RECEIVED DATE': '2025-11-28' }, preview: true });
  assert.ok(visa.json.preview.warnings.includes('No CAS received date is recorded.'), 'a step whose earlier one is missing is pointed out');
  assert.strictEqual(rowOf('pay1')[S], 'Payment Stage');

  // Undo puts back what was there a moment ago without asking again (the card's 5-second Undo).
  const undo = await admin('POST', '/api/cards/pay1/sheet', { fields: { 'VISA LODGE DATE': '' }, undo: true });
  assert.strictEqual(undo.status, 200, JSON.stringify(undo.json));
  assert.strictEqual(rowOf('pay1')['VISA LODGE DATE'], '');

  // Admin is warned, not refused, when no offer is recorded (as in the task window).
  const noOffer = await admin('POST', '/api/cards/mock1/sheet', { fields: { 'PAYMENT DATE': '2025-11-20' }, preview: true });
  assert.strictEqual(noOffer.status, 200);
  assert.ok(noOffer.json.preview.warnings.includes('No offer is recorded for this student.'));
  assert.match(noOffer.json.preview.kept[0], /stays Mock Stage/);

  // The admin door for Claude gains nothing: these days are not among the details it may change.
  for (const col of EVENT_COLS) assert.strictEqual((await rpc('preview_student_change', { id: 'pay1', changes: { [col]: '2025-11-22' } })).isError, true, `${col} stays out of the admin door`);
});

test('Q1: a branch records the days of its own students; the Application and Mock teams cannot', { timeout: 120000 }, async (t) => {
  const { client, rowOf } = await startServer(t, [
    { _id: 'br1', 'FIRST NAME': 'Chandra', 'LAST NAME': 'Testthree', [S]: 'CAS Stage', 'STUDENT SOURCE': 'Chitwan Branch', 'OFFER RECEIVED DATE': '2025-10-01' },
    { _id: 'br2', 'FIRST NAME': 'Dipa', 'LAST NAME': 'Testfour', [S]: 'Payment Stage', 'STUDENT SOURCE': 'Chitwan Branch' },
    { _id: 'ho1', 'FIRST NAME': 'Esha', 'LAST NAME': 'Testfive', [S]: 'Payment Stage', 'STUDENT SOURCE': 'Visitor', 'OFFER RECEIVED DATE': '2025-10-01' },
  ]);
  const branch = await client('chitwan');
  const card = await branch('GET', '/api/cards/br1');
  assert.strictEqual(card.status, 200);
  EVENT_COLS.forEach((c) => assert.ok(card.json.can.cols.includes(c)));
  const saved = await branch('POST', '/api/cards/br1/sheet', { fields: { 'CAS REQUESTED DATE': '2025-11-10' }, confirmed: true });
  assert.strictEqual(saved.status, 200, JSON.stringify(saved.json));
  assert.strictEqual(rowOf('br1')['CAS REQUESTED DATE'], '2025-11-10');
  assert.strictEqual(rowOf('br1')[S], 'CAS Stage', 'the stage stays');
  // A branch is refused, as in the task window, until an offer is recorded.
  const noOffer = await branch('POST', '/api/cards/br2/sheet', { fields: { 'PAYMENT DATE': '2025-11-10' }, preview: true });
  assert.strictEqual(noOffer.status, 400);
  assert.match(noOffer.json.error, /Record the offer first/);
  assert.strictEqual(rowOf('br2')['PAYMENT DATE'], '');
  // Another office's student is not the branch's to change.
  assert.notStrictEqual((await branch('POST', '/api/cards/ho1/sheet', { fields: { 'PAYMENT DATE': '2025-11-10' }, confirmed: true })).status, 200);

  for (const who of ['asha', 'mina']) {
    const team = await client(who);
    const c = await team('GET', '/api/cards/ho1');
    if (c.status === 200) EVENT_COLS.forEach((col) => assert.ok(!c.json.can.cols.includes(col), `${who}: ${col} is not offered`));
    for (const mode of [{ preview: true }, { confirmed: true }]) {
      const r = await team('POST', '/api/cards/ho1/sheet', { fields: { 'PAYMENT DATE': '2025-11-10' }, ...mode });
      assert.ok(r.status === 403 || r.status === 404, `${who} is refused (${r.status})`);
    }
  }
  assert.strictEqual(rowOf('ho1')['PAYMENT DATE'], '');
});

test('Q2: Admin\'s whole-sheet save checks each cell it changes, never the ones already stored', { timeout: 120000 }, async (t) => {
  const { client, rowOf } = await startServer(t, [
    // An older value no check would take today: it must never block a save that does not touch it.
    { _id: 'old1', 'FIRST NAME': 'Gita', 'LAST NAME': 'Testsix', [S]: 'Payment Stage', 'PAYMENT DATE': 'paid', 'VISA RECEIVED DATE': 'yes' },
    { _id: 'new1', 'FIRST NAME': 'Hari', 'LAST NAME': 'Testseven', [S]: 'Payment Stage' },
  ]);
  const admin = await client('owner');
  const get = async () => (await admin('GET', '/api/data')).json;
  const save = (wb) => admin('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision });
  const edit = (wb, id, col, value) => { wb.sheets[0].rows.find((r) => r._id === id)[col] = value; return wb; };

  // The three values found on 2 Dec: each refused with the student and the column named, nothing written.
  const cases = [['PAYMENT DATE', 'paid yes', /^Hari Testseven, Payment date \(1st installment\): Payment date \(1st installment\) must be a real date/], ['REMARKS', { note: 'x' }, /^Hari Testseven, Remarks: A cell can only hold text/],
    ['LAST NAME', 'x'.repeat(100000), /^Hari x+, Last name: A cell can hold up to 5000 characters/]];
  for (const [col, value, words] of cases) {
    const r = await save(edit(await get(), 'new1', col, value));
    assert.strictEqual(r.status, 400, col);
    assert.match(r.json.error, words);
    assert.strictEqual(r.json.rowId, 'new1');
    assert.strictEqual(r.json.col, col);
  }
  assert.strictEqual(rowOf('new1')['PAYMENT DATE'], '');
  assert.strictEqual(rowOf('new1').REMARKS, '');
  assert.strictEqual(rowOf('new1')['LAST NAME'], 'Testseven');

  // A good change is saved, and the older "paid" on another student (and on the same one) never blocks it.
  let wb = edit(await get(), 'new1', 'PAYMENT DATE', '2025-11-20');
  edit(wb, 'old1', 'REMARKS', 'Called today');
  assert.strictEqual((await save(wb)).status, 200);
  assert.strictEqual(rowOf('new1')['PAYMENT DATE'], '2025-11-20');
  assert.strictEqual(rowOf('old1').REMARKS, 'Called today');
  assert.strictEqual(rowOf('old1')['PAYMENT DATE'], 'paid', 'the older value is kept as it was');

  // A page a save behind is merged, and its changed cells are checked the same way.
  const stale = await get();
  assert.strictEqual((await save(edit(await get(), 'old1', 'REMARKS', 'Second call'))).status, 200);
  const r = await save(edit(JSON.parse(JSON.stringify(stale)), 'new1', 'VISA LODGE DATE', 'lodged'));
  assert.strictEqual(r.status, 400);
  assert.match(r.json.error, /^Hari Testseven, Visa lodge date: Visa lodge date must be a real date/);
  const merged = await save(edit(JSON.parse(JSON.stringify(stale)), 'new1', 'VISA LODGE DATE', '2025-11-25'));
  assert.strictEqual(merged.status, 200, JSON.stringify(merged.json));
  assert.strictEqual(rowOf('new1')['VISA LODGE DATE'], '2025-11-25');
  assert.strictEqual(rowOf('old1').REMARKS, 'Second call');

  // A new student added on the sheet is checked whole; a correct one goes in.
  wb = await get();
  const blank = Object.fromEntries(wb.sheets[0].columns.map((c) => [c, '']));
  wb.sheets[0].rows.push({ ...blank, _id: 'add1', 'FIRST NAME': 'Indra', [S]: 'Inquiry', 'CAS RECEIVED DATE': 'soon' });
  assert.strictEqual((await save(wb)).status, 400);
  wb.sheets[0].rows[wb.sheets[0].rows.length - 1]['CAS RECEIVED DATE'] = '';
  assert.strictEqual((await save(wb)).status, 200);
  assert.ok(rowOf('add1'));
});

// Version 1.6, task J: the one "Payment, CAS and visa" box became the card's Payment, CAS and Visa tabs, each with its own box.
// The Simple card (6 Dec 2026): the Payment tab's box is headed "Fee", as on the approved board.
test('the card page: the Payment, CAS and Visa tabs with Check before saving, and the days kept out of the admin door', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'student-page.js'), 'utf8');
  ["box('Fee', 'lg-payment'", "box('CAS', 'lg-cas'", "box('Visa', 'lg-visa'"].forEach((b) => assert.ok(page.includes(b), b));
  assert.ok(page.includes("h('button', { class: 'btn btn-primary', type: 'submit' }, 'Check before saving')"));
  assert.ok(page.includes('await api(url, { fields, seen, preview: true })') && page.includes('await api(url, { fields, seen, confirmed: true })'), 'previewed, then saved only once confirmed');
  const api = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'portal-api.js'), 'utf8');
  assert.ok(api.includes("const ADVISOR_COLUMNS = [...Object.keys(CARD_EDITABLE), 'STUDENT SOURCE'];"), 'the door is still built from CARD_EDITABLE only');
  const editable = api.slice(api.indexOf('const CARD_EDITABLE = {'), api.indexOf('const EVENT_DAYS'));
  EVENT_COLS.forEach((c) => assert.ok(!editable.includes(`'${c}'`), `${c} is not in CARD_EDITABLE`));
  assert.ok(api.includes('writeCardColumns') && /if \(!CARD_EDITABLE\[col\]\) return \{ error: 'That detail cannot be changed here.'/.test(api), 'Bookings writes only CARD_EDITABLE columns');
});

test('in the browser: Admin fills in the payment day on the card, checks it, confirms it, and the stage stays', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { rowOf, notesOf, base } = await startServer(t, [
    { _id: 'pay1', 'FIRST NAME': 'Asha', 'LAST NAME': 'Testone', [S]: 'CAS Stage', 'OFFER RECEIVED DATE': '2025-10-01', 'APPLICATION SUBMISSION DATE': '2025-09-01' },
  ]);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/student?id=pay1');
  await page.locator('#sc-tab-payment').waitFor();
  // The check line for the missing day opens the Payment tab and its window (version 1.6, task J).
  // At CAS Stage with no payment day, Details to check says so (folded behind its count when a Next step shares the line).
  if (await page.locator('.sc-checks-chip').count()) await page.locator('.sc-checks-chip').click();
  await page.getByRole('button', { name: 'Fill in the day' }).first().click();
  await page.locator('#te-payment-date').fill('2025-11-20');
  assert.match(await page.locator('dialog .lg-form-note').last().innerText(), /Will change: Payment date \(1st installment\)\. The stage stays as it is\./);
  assert.strictEqual(await page.locator('#sc-tab-payment').getAttribute('aria-selected'), 'true', 'the Payment tab is open');
  await page.getByRole('button', { name: 'Check before saving' }).click();
  const check = page.locator('dialog .td-done-step');
  await check.waitFor();
  const words = await check.innerText();
  // The check lists what will be saved, label then value (Portal.checkSummary, the live copy of 6 Dec 2026).
  assert.match(words, /What will be saved\s*Payment date \(1st installment\)\s*20 Nov 2025/);
  assert.match(words, /Stage: stays CAS Stage/);
  assert.strictEqual(rowOf('pay1')['PAYMENT DATE'], '', 'nothing is saved before Yes');
  await page.getByRole('button', { name: 'Yes, this is correct' }).click();
  await page.locator('dialog').waitFor({ state: 'detached' });
  await page.waitForFunction(() => /20 Nov 2025/.test((document.querySelector('.lg-payment') || {}).innerText || ''));
  assert.strictEqual(await page.getByRole('button', { name: 'Fill in the day' }).count(), 0, 'the check line has gone with the day saved');
  assert.strictEqual(rowOf('pay1')['PAYMENT DATE'], '2025-11-20');
  assert.strictEqual(rowOf('pay1')[S], 'CAS Stage');
  assert.ok(notesOf('pay1').some((n) => /Payment date \(1st installment\): \(empty\) → "2025-11-20"/.test(n.text)));
  assert.deepStrictEqual(errors, []);
});
