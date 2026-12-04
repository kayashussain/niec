// Version 1.6, task J, fix round 1 (the review of 4 Dec 2026): no Payment, CAS or Visa value, amount or date reaches an account that
// does not see those tabs (the Application, Mock and Follow-up Teams, and a branch on a student who is not its own), by any route: the
// sheet, the card's row, its notes, its tasks and what they wrote, Remarks, the checks, the finish window, the Follow-up list. The
// Follow-up Team shortlists only on the students it works on; a payment task records one installment with its day and Paid Through; the
// amount words; pdf.js 4. Made-up students and accounts only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { blankWorkbook } = require('../student-details/workbook');
const Teams = require('../shared/teams');
const { tempDir } = require('./helpers/temp-dir');
const { proofFor } = require('./helpers/stage-proof');

const S = 'APPLICATION STATUS';
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ID = { owner: 'a0a0a0a0a0a0a0a1', chief: 'b1b1b1b1b1b1b1b2', chitwan: 'c2c2c2c2c2c2c2c3', asha: 'd3d3d3d3d3d3d3d4', mina: 'e4e4e4e4e4e4e4e5', sunita: 'f5f5f5f5f5f5f5f6' };

async function startServer(t, rows) {
  const root = tempDir('niec-v16fix1-', t);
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
  for (let i = 0; i < 160; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text, headers: res.headers };
    };
    assert.strictEqual((await call('POST', '/api/login', { username, password: PASSWORD })).status, 200, username);
    return call;
  };
  return { client, base };
}

const SEEN_TOO = { 'APPLICATION SUBMISSION DATE': '2025-09-01', 'OFFER RECEIVED DATE': '2025-10-01', 'PRE CAS INTERVIEW': 'Passed', 'UNIVERSITY NAME': 'Made-up University', 'COURSE NAME': 'MSc Test' };
const ROWS = [
  { _id: 'app1', 'FIRST NAME': 'Sarita', 'LAST NAME': 'Testone', [S]: 'Application Stage', 'STUDENT SOURCE': 'Social Media' },
  { _id: 'pay1', 'FIRST NAME': 'Bina', 'LAST NAME': 'Testtwo', [S]: 'Payment Stage', 'STUDENT SOURCE': 'Social Media', ...SEEN_TOO, 'GROSS FEE': '14000', SCHOLARSHIP: '3000' },
  { _id: 'cas2', 'FIRST NAME': 'Hari', 'LAST NAME': 'Testsix', [S]: 'CAS Stage', 'STUDENT SOURCE': 'Social Media', ...SEEN_TOO },
  { _id: 'br1', 'FIRST NAME': 'Gita', 'LAST NAME': 'Testfour', [S]: 'Payment Stage', 'STUDENT SOURCE': 'Chitwan Branch', 'RECEIVING PARTNER': 'Chitwan Branch', ...SEEN_TOO },
  { _id: 'inq1', 'FIRST NAME': 'Anil', 'LAST NAME': 'Testfive', [S]: 'Inquiry', 'STUDENT SOURCE': 'Social Media' },
  { _id: 'inq2', 'FIRST NAME': 'Maya', 'LAST NAME': 'Testseven', [S]: 'Inquiry', 'STUDENT SOURCE': 'Social Media' },
  { _id: 'hold1', 'FIRST NAME': 'Ram', 'LAST NAME': 'Testeight', [S]: 'Hold', 'STUDENT SOURCE': 'Social Media' },
];

test('the teams without the stage tabs: the sheet and the rows they are sent (unit)', () => {
  const COLS = ['FIRST NAME', S, 'STUDENT SOURCE', 'REMARKS', 'NOC NUMBER', 'PRE CAS INTERVIEW', ...Teams.STAGE_TAB_COLUMNS];
  const wb = { revision: 1, sheets: [{ id: 'sheet-mzzzzzzz', name: 'Jan 2027', columns: COLS, rows: [
    { _id: 'a', [S]: 'Application Stage', 'FIRST NAME': 'A', 'GROSS FEE': '14000', REMARKS: '3 Dec 2026: Payment made on 1 Dec 2026: 1st Installment, 2,500, Flywire.' },
    { _id: 'p', [S]: 'Payment Stage', 'FIRST NAME': 'P', 'STUDENT SOURCE': 'Chitwan Branch', 'PAYMENT DATE': '2026-12-01', 'TUITION FEE DEPOSIT(1st Installment)': '2500', REMARKS: 'Typed by a person' },
    { _id: 'i', [S]: 'Inquiry', 'FIRST NAME': 'I', 'CAS REQUESTED DATE': '2026-11-21' },
  ] }] };
  const users = { application: { role: 'staff', departments: ['application'] }, mock: { role: 'staff', departments: ['mock'] }, followup: { role: 'staff', departments: ['followup'] } };
  for (const [name, u] of Object.entries(users)) {
    for (const view of [Teams.sheetViewFor(u, wb), Teams.viewFor(u, wb)]) {
      view.sheets.forEach((s) => {
        if (Array.isArray(s.columns)) Teams.STAGE_TAB_COLUMNS.forEach((c) => assert.ok(!s.columns.includes(c), `${name}: no ${c} in the columns`));
        s.rows.forEach((r) => {
          Teams.STAGE_TAB_COLUMNS.forEach((c) => assert.ok(!(c in r), `${name}: no ${c} on ${r._id}`));
          assert.doesNotMatch(String(r.REMARKS || ''), /2,500|Flywire|1 Dec 2026/, `${name}: the remark says only what happened`);
        });
      });
    }
  }
  // A remark the portal wrote keeps its day and what happened; a remark a person typed stays as it is.
  assert.strictEqual(Teams.maskRemark('3 Dec 2026: Payment made on 1 Dec 2026: 1st Installment, 2,500, Flywire.'), '3 Dec 2026: Payment made.');
  assert.strictEqual(Teams.maskRemark('4 Dec 2026: Visa refused on 2 Dec 2026. Refused: funds.'), '4 Dec 2026: Visa refused.');
  assert.strictEqual(Teams.maskRemark('Typed by a person'), 'Typed by a person');
  // The branch sees its own student with every column; not a student of another source.
  const branch = { role: 'staff', departments: ['chitwan'] };
  const rows = Object.fromEntries(Teams.sheetViewFor(branch, wb).sheets.flatMap((s) => s.rows).map((r) => [r._id, r]));
  assert.strictEqual(rows.p['TUITION FEE DEPOSIT(1st Installment)'], '2500', 'its own student, as before');
  // Admin and the Manager are sent everything.
  for (const u of [{ role: 'admin', departments: [] }, { role: 'manager', departments: [] }]) {
    const r = Teams.sheetViewFor(u, wb).sheets[0].rows.find((x) => x._id === 'a');
    assert.strictEqual(r['GROSS FEE'], '14000', u.role);
  }
});

test('the Follow-up Team shortlists only on the students it works on (unit)', () => {
  const fu = { role: 'staff', departments: ['followup'] };
  const inquiry = { _id: 'x', [S]: 'Inquiry' };
  const later = { _id: 'y', [S]: 'Application Stage' };
  assert.strictEqual(Teams.cardTabs(fu, inquiry).shortlist, true);
  assert.strictEqual(Teams.cardTabs(fu, inquiry).edit.profile, true);
  assert.strictEqual(Teams.cardTabs(fu, later).shortlist, false, 'view only on every other student');
  assert.strictEqual(Teams.cardTabs(fu, later).edit.profile, false);
  assert.strictEqual(Teams.cardTabs({ role: 'staff', departments: ['application'] }, later).shortlist, true, 'the Application Team as before');
  assert.strictEqual(Teams.cardTabs({ role: 'admin', departments: [] }, later).shortlist, true);
});

test('no Payment, CAS or Visa value reaches the teams that do not see those tabs, by any route', { timeout: 180000 }, async (t) => {
  const { client } = await startServer(t, ROWS);
  const owner = await client('owner');
  const chief = await client('chief');
  // Admin's own work on pay1: the fee changed on the card, Add Payment, a payment task the Application Team was given and Admin finished,
  // and a task to Admin about a later installment.
  let r = await owner('POST', '/api/cards/pay1/sheet', { fields: { 'GROSS FEE': '15500' }, confirmed: true });
  assert.strictEqual(r.status, 200, r.text);
  r = await owner('POST', '/api/cards/pay1/sheet', { fields: { 'PAYMENT DATE': '2026-11-20', 'PAID THROUGH (1ST INSTALLMENT)': 'Flywire', 'TUITION FEE DEPOSIT(1st Installment)': '2750' }, addPayment: 1, confirmed: true });
  assert.strictEqual(r.status, 200, r.text);
  r = await owner('POST', '/api/cards/pay1/tasks', { team: 'application', text: 'Record the second payment', tag: 'payment', priority: 'high' });
  const task = r.json.card.tasks.find((x) => x.text === 'Record the second payment');
  const asha = await client('asha');
  // The Application Team is not asked for the payment: its finish window has no payment block and no Payment labels.
  const st = (await asha('POST', `/api/cards/pay1/tasks/${task.id}`, { finishState: true })).json.state;
  assert.strictEqual(st.recordsStage, false);
  assert.strictEqual(st.payment, undefined);
  Teams.STAGE_TAB_COLUMNS.forEach((c) => assert.ok(!(c in (st.sheet || {})) && !(c in (st.labels || {})), `finish window: no ${c}`));
  const refused = await asha('POST', `/api/cards/pay1/tasks/${task.id}`, { done: true, finish: { next: 'none', paid: true, installment: 2, date: '2026-11-25', through: 'Convera', amount: '3175', confirmed: true } });
  assert.strictEqual(refused.status, 400);
  assert.match(refused.json.error, /recorded by Admin on the student card/);
  // Admin records it: the 2nd installment's own day, Paid Through and amount (before, a later payment wrote only its amount).
  r = await owner('POST', `/api/cards/pay1/tasks/${task.id}`, { done: true, finish: { next: 'none', paid: true, installment: 2, date: '2026-11-25', through: 'Convera', amount: '3175', note: 'Second payment 3175 by Convera.', confirmed: true } });
  assert.strictEqual(r.status, 200, r.text);
  const row = (await owner('GET', '/api/cards/pay1')).json.student.row;
  assert.deepStrictEqual([row['2ND INSTALLMENT DATE'], row['PAID THROUGH (2ND INSTALLMENT)'], row['TUITION FEE DEPOSIT(2nd Installment)']], ['2026-11-25', 'Convera', '3175']);
  r = await chief('POST', '/api/cards/pay1/tasks', { team: 'head', text: 'Check the 3rd installment of 4,850', tag: 'payment', priority: 'high' });
  assert.strictEqual(r.status, 200, r.text);
  // A CAS Stage student with no CAS Requested Date: Admin's checks say so; the teams' do not.
  const ownerChecks = (await owner('GET', '/api/cards/cas2')).json.checks.map((c) => c.key);
  assert.ok(ownerChecks.some((k) => /^stage-no-date:/.test(k)), `Admin is told: ${ownerChecks}`);

  const NEEDLES = ['15500', '15,500', '14000', '14,000', '2750', '2,750', '3175', '3,175', '4,850', 'Flywire', 'Convera', '2026-11-20', '20 Nov 2026', '2026-11-25', '25 Nov 2026', 'Tuition Fee', 'Installment'];
  for (const who of ['asha', 'mina', 'sunita', 'chitwan']) {
    const c = await client(who);
    const sent = [];
    for (const url of ['/api/data', '/api/today', '/api/tasks', '/api/followup', '/api/my-dashboard', '/api/cards/pay1', '/api/cards/cas2', '/api/cards/app1']) {
      const got = await c('GET', url);
      if (got.status === 200) sent.push([url, got.text]);
      if (url.startsWith('/api/cards/') && got.status === 200) {
        assert.ok(!(got.json.checks || []).some((k) => /^(stage-no-date|order|visa-no-lodge|pay-no-offer)/.test(k.key)), `${who}: no Payment, CAS or Visa check on ${url}`);
        for (const tk of got.json.card.tasks || []) {
          const f = await c('POST', `${url}/tasks/${tk.id}`, { finishState: true });
          if (f.status === 200) sent.push([`${url} finish ${tk.id}`, f.text]);
        }
      }
    }
    if (who === 'asha' || who === 'mina') assert.ok(sent.some(([u]) => u === '/api/cards/pay1'), `${who} opens pay1`); // (the Follow-up Team and another branch do not open it at all)
    // (A branch is sent the names of the Payment columns, for its own students; never another student's values.)
    for (const [url, text] of sent) NEEDLES.filter((n) => who !== 'chitwan' || !/^[A-Z][a-z]/.test(n) || ['Flywire', 'Convera'].includes(n)).forEach((n) => assert.ok(!text.includes(n), `${who}: "${n}" is in ${url}: ${text.slice(Math.max(0, text.indexOf(n) - 120), text.indexOf(n) + 60)}`));
  }
  // The branch on its own student, Admin and the Manager see it all.
  for (const who of ['owner', 'chief']) {
    const text = (await (await client(who))('GET', '/api/cards/pay1')).text;
    ['15500', '2750', '3175', 'Flywire', 'Convera'].forEach((n) => assert.ok(text.includes(n), `${who} sees ${n}`));
  }
});

test('the Follow-up list says what happened, without its day; the Follow-up Team shortlists only on its own students', { timeout: 180000 }, async (t) => {
  const { client } = await startServer(t, ROWS);
  const owner = await client('owner');
  const sunita = await client('sunita');
  // The Follow-up Team shortlists on an Inquiry and gives the course to the Application Team (version 1.6 C4).
  let r = await sunita('POST', '/api/cards/inq1/options', { university: 'North Made-up University', course: 'BSc Computing' });
  assert.strictEqual(r.status, 200, r.text);
  const opt = r.json.option || r.json.card.options.slice(-1)[0];
  assert.strictEqual((await sunita('POST', '/api/cards/inq1/options/send', { ids: [opt.id], partners: { [opt.id]: 'Direct' } })).status, 200);
  // It never records an application or an offer.
  r = await sunita('POST', '/api/cards/inq2/options', { university: 'South Made-up University', course: 'BSc Nursing', applied: '2026-11-01' });
  assert.strictEqual(r.status, 403);
  assert.match(r.json.error, /Your team shortlists courses; the Application Team records applications and offers\./);
  // On a student it does not work on (inq1, now at Application Stage: it sent the student on), the card is view only.
  const card = (await sunita('GET', '/api/cards/inq1')).json;
  assert.strictEqual(card.tabs.shortlist, false);
  assert.strictEqual(card.tabs.edit.profile, false);
  r = await sunita('POST', '/api/cards/inq1/options', { university: 'South Made-up University', course: 'BSc Nursing' });
  assert.ok(r.status === 403, `${r.status} ${r.text}`);
  // A student on Hold is its own student since answer 40 (the owner, 4 Dec 2026): it edits the profile and shortlists there.
  const held = (await sunita('GET', '/api/cards/hold1')).json;
  assert.strictEqual(held.tabs.shortlist, true);
  assert.strictEqual(held.tabs.edit.profile, true);
  // The student goes on to Payment Stage with the payment made (Admin, on All Students).
  const wb = (await owner('GET', '/api/data')).json;
  wb.sheets.forEach((sh) => sh.rows.forEach((x) => { if (x._id === 'inq1') Object.assign(x, SEEN_TOO, { 'PAYMENT DATE': '2026-11-22', 'TUITION FEE DEPOSIT(1st Installment)': '2500' }, proofFor('Payment Stage', { ...x, ...SEEN_TOO }), { [S]: 'Payment Stage' }); }));
  r = await owner('POST', '/api/data', { baseRevision: wb.revision, sheets: wb.sheets, activeSheetId: wb.activeSheetId });
  assert.strictEqual(r.status, 200, r.text);
  const mine = (await sunita('GET', '/api/followup'));
  const s = mine.json.students.find((x) => x.id === 'inq1');
  assert.ok(s && s.progress, 'still on the Follow-up list, with its progress');
  assert.strictEqual(s.progress.latest.text, 'Payment made');
  assert.strictEqual(s.progress.latest.sub, '', 'without the day');
  assert.ok(!mine.text.includes('22 Nov 2026') && !mine.text.includes('2026-11-22') && !mine.text.includes('2500'), 'no day or amount of the payment anywhere in the list');
  const fuCard = await sunita('GET', '/api/cards/inq1');
  assert.strictEqual(fuCard.status, 200, 'the student it sent on still opens');
  assert.ok(!fuCard.text.includes('2500') && !fuCard.text.includes('2026-11-22'), 'and its card has no day or amount of the payment');
  const adminSees = (await owner('GET', '/api/followup')).json.students.find((x) => x.id === 'inq1');
  assert.match(adminSees.progress.latest.sub, /22 Nov 2026/, 'Admin sees the day');
});

test('an amount that is not a number is named in plain words', { timeout: 120000 }, async (t) => {
  const { client } = await startServer(t, ROWS);
  const owner = await client('owner');
  let r = await owner('POST', '/api/cards/pay1/sheet', { fields: { 'GROSS FEE': 'fifteen thousand' }, confirmed: true });
  assert.strictEqual(r.status, 400);
  assert.strictEqual(r.json.error, 'Tuition Fee: type an amount in numbers.');
  r = await owner('POST', '/api/cards/pay1/sheet', { fields: { SCHOLARSHIP: 'some' }, confirmed: true });
  assert.strictEqual(r.json.error, 'Scholarship: type an amount in numbers (or a percentage, for example 10%).');
});

test('pdf.js 4 (legacy build) is served as a module, with eval still off', async () => {
  const vendor = path.join(ROOT, 'student-details', 'vendor');
  assert.ok(fs.existsSync(path.join(vendor, 'pdf.min.mjs')) && fs.existsSync(path.join(vendor, 'pdf.worker.min.mjs')));
  assert.ok(!fs.existsSync(path.join(vendor, 'pdf.min.js')) && !fs.existsSync(path.join(vendor, 'pdf.worker.min.js')), 'the old 3.11 build is gone');
  assert.match(fs.readFileSync(path.join(vendor, 'README.md'), 'utf8'), /4\.10\.38/);
  const shrink = fs.readFileSync(path.join(ROOT, 'student-details', 'doc-shrink.js'), 'utf8');
  assert.match(shrink, /isEvalSupported: false/);
  assert.match(shrink, /vendor\/pdf\.min\.mjs/);
  assert.match(shrink, /pdf\.worker\.min\.mjs/);
  const server = fs.readFileSync(path.join(ROOT, 'student-details', 'server.js'), 'utf8');
  assert.match(server, /'\/vendor\/pdf\.min\.mjs': 'text\/javascript/);
  assert.match(server, /'\/vendor\/pdf\.worker\.min\.mjs': 'text\/javascript/);
});
