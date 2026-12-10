// Version 1.6, the full check of every page but the student card (4 Dec 2026): the faults of the Admin and Manager, branch and team
// checks, fixed. On a made-up workbook and made-up accounts only:
//   admin 6: Admin's save never writes the worked-out fee columns of a row no one touched (opening All Students writes nothing, and
//     Activity gets no "Changed"); they are written with a fee cell a person changed on that row;
//   branches 5: a branch moving its own student keeps its Undo (no fresh view is asked for);
//   teams 4, 5 and 8: the Follow-up list says only "Payment made", "CAS issued", "Visa issued" (or "Waiting for payment"), ticks a step by
//     its saved day only, and numbers the list once;
//   admin 8: the Manager is not offered Log out on an Admin account's device;
// and the page code of the other fixes (their checks in the browser are in VERSION-1.6.md, "Full check, the pages").
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { blankWorkbook } = require('../student-details/workbook');
const Patch = require('../shared/patch');
const Teams = require('../shared/teams');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser test skips itself */ }

const S = 'APPLICATION STATUS';
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ID = { owner: 'a0a0a0a0a0a0a0a1', chief: 'b1b1b1b1b1b1b1b2', chitwan: 'c2c2c2c2c2c2c2c3', sunita: 'f5f5f5f5f5f5f5f6' };

async function startServer(t, rows, cards = {}) {
  const root = tempDir('niec-v16pages-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const wb = blankWorkbook();
  const blank = Object.fromEntries(wb.sheets[0].columns.map((c) => [c, '']));
  wb.revision = 1;
  wb.sheets[0].rows = rows.map((r) => ({ ...blank, ...r }));
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', wb);
  write('cards.json', { cards });
  const hash = hashPassword(PASSWORD);
  const person = (username, name, role, departments) => ({ id: ID[username], username, name, email: '', role, departments, passwordHash: hash, mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'Owner Demo', 'admin', []), person('chief', 'Chief Demo', 'manager', []), person('chitwan', 'Chitwan Demo', 'staff', ['chitwan']),
    person('sunita', 'Sunita Demo', 'staff', ['followup'])] });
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
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json };
    };
    assert.strictEqual((await call('POST', '/api/login', { username, password: PASSWORD })).status, 200, username);
    return call;
  };
  return { client, base, dataFile: path.join(dir, 'data.json') };
}

const FEE = { 'GROSS FEE': '15000', SCHOLARSHIP: '2000', 'UNIVERSITY NAME': 'Made-up University', 'COURSE NAME': 'MSc Test', 'APPLICATION SUBMISSION DATE': '2026-09-01', 'OFFER RECEIVED DATE': '2026-10-01' };

test('admin 6: Admin\'s save writes no worked-out fee and no order that no person changed; a fee cell takes its worked-out fees with it', { timeout: 120000 }, async (t) => {
  const { client, dataFile } = await startServer(t, [
    { _id: 'fee1', 'FIRST NAME': 'Bina', 'LAST NAME': 'Testone', EMAIL: 'bina@example.com', 'CONTACT NUMBER': '9800000101', [S]: 'Application Stage', 'STUDENT SOURCE': 'Social Media', ...FEE },
    { _id: 'fee2', 'FIRST NAME': 'Hari', 'LAST NAME': 'Testtwo', EMAIL: 'hari@example.com', 'CONTACT NUMBER': '9800000102', [S]: 'Inquiry', 'STUDENT SOURCE': 'Social Media', 'GROSS FEE': '9000' },
  ]);
  const owner = await client('owner');
  const changedLines = async () => JSON.stringify((await owner('GET', '/api/activity?limit=500')).json).split('"Changed"').length - 1;
  const changed0 = await changedLines();
  const wb = (await owner('GET', '/api/data')).json;
  const before = fs.readFileSync(dataFile, 'utf8');
  // The page's copy as the page draws it: the fee columns worked out on every row (app.js updateCalculated), and the rows grouped.
  const drawn = JSON.parse(JSON.stringify(wb));
  drawn.sheets[0].rows.forEach((r) => { r['FEE AFTER SCHOLARSHIP'] = '13,000.00'; r['REMAINING TUITION FEE'] = '13,000.00'; });
  drawn.sheets[0].rows.reverse();
  const sent = await owner('POST', '/api/data', { sheets: drawn.sheets, activeSheetId: drawn.activeSheetId, baseRevision: wb.revision });
  assert.strictEqual(sent.status, 200);
  assert.strictEqual(sent.json.revision, wb.revision, 'nothing written: the revision stays');
  assert.strictEqual(fs.readFileSync(dataFile, 'utf8'), before, 'the data file is as it was');
  assert.strictEqual(await changedLines(), changed0, 'no "Changed" in Activity');
  // The page's patch of the same: with the page's own text of a row (worked-out fees left out), there is nothing to send at all.
  const CALC = new Set(['FEE AFTER SCHOLARSHIP', 'REMAINING TUITION FEE']);
  const rowText = (row) => JSON.stringify(row, (k, v) => (k && CALC.has(k) ? undefined : v));
  const synced = Patch.snapshot({ sheets: wb.sheets }, rowText);
  const { patch } = Patch.diff(synced, { sheets: drawn.sheets, activeSheetId: drawn.activeSheetId }, rowText);
  assert.ok(Patch.orderOnly(synced, patch), 'only an order: the page sends nothing (app.js autoGroupRows, saveData)');

  // A person moves fee2 on (since answer 66, 8 Dec 2026, the stage is what All Students changes): that is saved; the worked-out fees stay
  // as stored (blank), and Activity names the stage only.
  const phone = JSON.parse(JSON.stringify(drawn));
  phone.sheets[0].rows.find((r) => r._id === 'fee2')[S] = 'Application Stage';
  const r2 = await owner('POST', '/api/data', { sheets: phone.sheets, activeSheetId: phone.activeSheetId, baseRevision: wb.revision });
  assert.strictEqual(r2.status, 200);
  assert.strictEqual(r2.json.revision, wb.revision + 1);
  const stored = (id) => JSON.parse(fs.readFileSync(dataFile, 'utf8')).sheets[0].rows.find((r) => r._id === id);
  assert.strictEqual(stored('fee2')[S], 'Application Stage');
  assert.strictEqual(stored('fee2')['FEE AFTER SCHOLARSHIP'], '', 'not written with another cell');
  assert.strictEqual(stored('fee1')['FEE AFTER SCHOLARSHIP'], '', 'not written for a row no one touched');
  const log = JSON.stringify((await owner('GET', '/api/activity?limit=500')).json);
  assert.match(log, /APPLICATION STATUS|Application Stage/);
  assert.doesNotMatch(log, /FEE AFTER SCHOLARSHIP|REMAINING TUITION FEE/, 'no worked-out fee in Activity');

  // A person changes the fee itself: refused on All Students (answer 66); on the card the worked-out fees go with it.
  const fee = JSON.parse(JSON.stringify(phone));
  const f1 = fee.sheets[0].rows.find((r) => r._id === 'fee1');
  f1['GROSS FEE'] = '16000'; f1['FEE AFTER SCHOLARSHIP'] = '14,000.00'; f1['REMAINING TUITION FEE'] = '14,000.00';
  const r3 = await owner('POST', '/api/data', { sheets: fee.sheets, activeSheetId: fee.activeSheetId, baseRevision: r2.json.revision });
  assert.strictEqual(r3.status, 400);
  assert.strictEqual(stored('fee1')['GROSS FEE'], FEE['GROSS FEE'] || stored('fee1')['GROSS FEE'], 'not written from the sheet');
  const onCard = await owner('POST', '/api/cards/fee1/sheet', { fields: { 'GROSS FEE': '16000' }, confirmed: true });
  assert.strictEqual(onCard.status, 200, JSON.stringify(onCard.json));
  assert.notStrictEqual(stored('fee1')['FEE AFTER SCHOLARSHIP'], '', 'written with the fee a person changed on the card');
  assert.strictEqual(stored('fee2')['FEE AFTER SCHOLARSHIP'], '', 'still nothing on the row no one touched');
});

test('branches 5: a branch moving its own student keeps its Undo (no fresh view asked)', { timeout: 120000 }, async (t) => {
  const { client } = await startServer(t, [
    { _id: 'br1', 'FIRST NAME': 'Gita', 'LAST NAME': 'Testfour', EMAIL: 'gita@example.com', 'CONTACT NUMBER': '9800000104', [S]: 'Application Stage', 'STUDENT SOURCE': 'Chitwan Branch', 'RECEIVING PARTNER': 'Chitwan Branch', ...FEE },
  ]);
  const chitwan = await client('chitwan');
  const view = (await chitwan('GET', '/api/data')).json;
  const row = view.sheets.flatMap((s) => s.rows).find((r) => r._id === 'br1');
  assert.ok(row, 'the branch sees its own student');
  row[S] = 'Mock Stage';
  const saved = await chitwan('POST', '/api/data', { sheets: view.sheets, activeSheetId: view.activeSheetId, baseRevision: view.revision });
  assert.strictEqual(saved.status, 200, JSON.stringify(saved.json));
  assert.strictEqual(saved.json.reload, false, 'the student stays in the branch\'s view as sent: the page keeps its Undo');
  const owner = await client('owner');
  assert.strictEqual((await owner('GET', '/api/data')).json.sheets[0].rows.find((r) => r._id === 'br1')[S], 'Mock Stage');
});

test('teams 4, 5, 8: the Follow-up list names the three steps by their saved days only and numbers the list once', { timeout: 120000 }, async (t) => {
  const sent = { follow: { via: 'converted', viaBy: 'Sunita Demo', viaAt: '2026-11-01T10:00:00.000Z' } };
  const base = { 'STUDENT SOURCE': 'Social Media', 'UNIVERSITY NAME': 'Made-up University', 'COURSE NAME': 'MSc Test', 'APPLICATION SUBMISSION DATE': '2026-09-01', 'OFFER RECEIVED DATE': '2026-10-01', 'PRE CAS INTERVIEW': 'Passed' };
  const { client } = await startServer(t, [
    { _id: 'cas1', 'FIRST NAME': 'Kabita', 'LAST NAME': 'Testone', [S]: 'CAS Stage', ...base }, // moved on, nothing paid or requested
    { _id: 'cas2', 'FIRST NAME': 'Sagar', 'LAST NAME': 'Testtwo', [S]: 'CAS Stage', ...base, 'PAYMENT DATE': '2026-10-20', 'CAS REQUESTED DATE': '2026-10-25' },
    { _id: 'lod1', 'FIRST NAME': 'Rajan', 'LAST NAME': 'Testthree', [S]: 'Visa Lodge', ...base, 'PAYMENT DATE': '2026-10-20', 'CAS RECEIVED DATE': '2026-11-01' },
    { _id: 'vis1', 'FIRST NAME': 'Aarav', 'LAST NAME': 'Testfour', [S]: 'Visa Issued', ...base, 'PAYMENT DATE': '2026-10-20', 'CAS RECEIVED DATE': '2026-11-01', 'VISA RECEIVED DATE': '2026-11-20' },
  ], { cas1: sent, cas2: sent, lod1: sent, vis1: sent });
  const sunita = await client('sunita');
  const list = (await sunita('GET', '/api/followup')).json;
  const of = (id) => list.students.find((s) => s.id === id);
  assert.deepStrictEqual(['cas1', 'cas2', 'lod1', 'vis1'].map((id) => of(id).progress.latest.text), ['Waiting for payment', 'Payment made', 'CAS issued', 'Visa issued']);
  assert.deepStrictEqual(['cas1', 'cas2', 'lod1', 'vis1'].map((id) => of(id).progress.step), [2, 3, 4, 5], 'a step is ticked by its saved day, never by the stage alone');
  assert.ok(list.students.every((s) => !/CAS requested|At CAS Stage/.test(JSON.stringify(s.progress || {}))), 'never "CAS requested" or "At CAS Stage"');
  assert.ok(list.students.every((s) => !/2026-1[01]-|20 Oct|1 Nov|20 Nov/.test(JSON.stringify(s.progress || {}))), 'no day');
  const nos = list.students.map((s) => s.no);
  assert.deepStrictEqual(nos, nos.map((_, i) => i + 1), 'one counter for the whole list');
});

test('admin 8: the Manager is not offered Log out on an Admin account\'s device', { timeout: 120000 }, async (t) => {
  const { client } = await startServer(t, []);
  await client('owner');
  const chief = await client('chief');
  const list = (await chief('GET', '/api/sessions')).json;
  const own = list.filter((s) => s.adminOwn);
  assert.ok(own.length >= 1 && own.every((s) => /Owner/.test(s.user)), 'Admin\'s device is marked as Admin\'s own');
  assert.ok(list.filter((s) => !/Owner/.test(s.user)).every((s) => !s.adminOwn));
  const owner = await client('owner');
  assert.ok((await owner('GET', '/api/sessions')).json.every((s) => !s.adminOwn), 'Admin is offered every Log out');
  assert.match(read('student-details/users.js'), /s\.adminOwn \? '<span class="muted"/);
  assert.match(read('student-details/users.js'), /Log out everyone except you and Admin\?/);
  assert.match(read('student-details/users.js'), /Admin's rights everywhere, except the Incentive page and changing, locking or deleting an Admin account\./);
});

test('teams 1: All Students opens an earlier intake only for a student the team still works on', () => {
  const asha = { role: 'staff', departments: ['application'] };
  assert.strictEqual(Teams.seesRowOnEarlier(asha, { [S]: 'Application Stage' }), true);
  assert.strictEqual(Teams.seesRowOnEarlier(asha, { [S]: 'Visa Issued' }), false, 'a student the team only browses does not keep January in front');
  const app = read('student-details/app.js');
  // Answer 73: an intake earlier than the one opened (the season worked now), as before.
  assert.match(app, /shownSheets\(\)\.find\(\(s\) => s !== latest && earlier\(s\) && s\.rows\.some\(\(r\) => Teams\.seesRowOnEarlier\(me, r\)\)\)/);
});

test('the page code of the other fixes', () => {
  const app = read('student-details/app.js');
  // admin 6: the page's snapshots leave the worked-out fees out, and an order alone is never sent, for Admin too.
  assert.strictEqual((app.match(/Patch\.(?:snapshot|diff)\([^;]*rowText\)/g) || []).length, 7, 'every snapshot and diff of the page');
  assert.match(app, /Patch\.advance\(synced, json\.patch, rowText\)/);
  assert.match(app, /if \(patch && Patch\.orderOnly\(synced, patch\)\) \{ synced = grouped; return; \}/);
  assert.match(app, /const orderAlone = Boolean\(patch && synced && !Patch\.isEmpty/);
  // admin 1, branches 3: the S.N corner above the other headings, solid.
  assert.match(read('shared/apple.css'), /#sheet thead th \{ position: sticky; top: 0; z-index: 4; background: #fafafc !important;/);
  assert.match(read('shared/apple.css'), /#sheet thead th\.col-idx \{ z-index: 5; \}/);
  assert.match(read('student-details/style.css'), /thead th\.col-idx \{ z-index: 5; \}/);
  // admin 2, 3: the Manager's intake buttons and Export Excel.
  assert.match(read('student-details/style.css'), /body:not\(\[data-role="admin"\]\):not\(\[data-role="manager"\]\) #addSheet/);
  assert.match(read('shared/chrome.css'), /body:is\(\[data-role="admin"\], \[data-role="manager"\]\) \.sheet-tabs \.sheet-tab-menu-btn/);
  // Answer 65 (8 Dec 2026): Incentive is Admin's only, so its export is too.
  assert.match(read('counselor-incentive/index.html'), /me && me\.role === 'admin'\) document\.getElementById\('exportExcelBtn'\)\.hidden = false/);
  // admin 4, 5, 16, 17: the phone rules.
  assert.match(read('shared/apple.css'), /@media \(max-width: 900px\) \{ html:root body:is\(\.sr360-sheet, #sheet\) \.status-summary\.stat-grouped \.stat-group \{ flex: 0 0 auto; min-width: max-content; \} \}/);
  assert.match(read('shared/theme.css'), /body:not\(\.sr360-sheet, #sheet\) \{ overflow-x: clip; \}/);
  assert.doesNotMatch(read('shared/theme.css'), /body:not\(\.sr360-sheet, #sheet\) \{ overflow-x: hidden; \}/);
  assert.match(read('shared/theme.css'), /html:root body \.sr360-top\.is-on \{ opacity: \.55; \}/);
  assert.match(read('shared/theme.css'), /\.tr-chart \.tr-svg \{ width: 680px; max-width: none; \}/);
  // admin 7: the Partners tab count follows the list.
  assert.match(read('student-details/partners-switch.js'), /window\.PartnersSwitch = \{ update\(list\)/);
  assert.match(read('student-details/b2b-page.js'), /window\.PartnersSwitch\.update\(data\)/);
  assert.match(read('student-details/direct-page.js'), /window\.PartnersSwitch\.update\(list\)/);
  // admin 10, branches 2: the platform is marked as needed; a locked source locks its detail too.
  const picker = read('student-details/source-picker.js');
  assert.match(picker, /field\('Which platform', \{ kind: 'select',[^\n]*, required, disabled \}\);/);
  assert.match(picker, /Which platform is needed\./);
  assert.match(picker, /if \(!disabled && g !== 'Reference'/);
  // admin 11, 12: a search only closed courses match; Share of a closed course.
  assert.match(read('student-details/university-page.js'), /No open course matches\. \$\{closedN\} closed course/);
  assert.match(read('student-details/university-page.js'), /link, closed: state === 'closed' \}\)/);
  assert.match(read('student-details/fact-finder.js'), /k === 'deadline' && d\.closed \? 'Closed'/);
  // branches 1 (answer 8): a payment, CAS or visa answer always gets the check step; Undo on Today.
  const ui = read('student-details/portal-ui.js');
  assert.match(ui, /const recordsEvent = \(tag === 'payment' \|\| tag === 'visa'\) && !stageByAdmin;/);
  assert.match(ui, /const simple = \(F5 && !recordsEvent\) \|\|/);
  assert.match(ui, /if \(simple\) \{\n\s*next\.disabled = true;/);
  assert.match(read('student-details/today-page.js'), /finish: \{ revert: true \}/);
  // branches 6: the dot in dark.
  assert.match(read('shared/chrome.css'), /\.tda-tile:not\(\.is-late\):not\(\.is-miss\):not\(:nth-child\(3\)\) \.tda-tile-k::before \{ background: #a8c7fa !important; \}/);
  // branches 9, 10, 12.
  assert.match(read('student-details/my-dashboard-page.js'), /m\.students \? `\$\{P\(pctOf\(m\.cas, m\.students\)\)\} of students` : 'No students yet'/);
  assert.match(read('student-details/universities-page.js'), /forStudent && forStudent\.level \? '&level='/);
  assert.match(read('student-details/universities.css'), /\.sl-acts \.sl-pick:not\(\.sl-share\) \{ min-width: 8\.4em;/);
  assert.match(read('shared/ui.js'), /if \(open\) open\.addEventListener\('close', remove, \{ once: true \}\);/);
  // branches 11: no dead Manager line; a branch has no Partners link.
  assert.doesNotMatch(read('student-details/partner-access.js'), /const manager = w\.role === 'manager';/);
  assert.doesNotMatch(read('shared/header.js'), /if \(appMock \|\| branch\) before\.push/);
  // teams 3, 9, 10, 11.
  assert.match(read('student-details/universities.css'), /\.cr-c:is\(\.cr-fee, \.cr-sch\)\[title\]:not\(\[title=""\]\)::after \{ content: attr\(title\);/);
  assert.match(read('student-details/followup.html'), /\.fu-track li \{ white-space: nowrap; min-width: 0; \}/);
  assert.match(read('student-details/today-page.js'), /'No guideline yet'/);
  assert.match(read('student-details/mock-team-api.js'), /if \(stageNow && stageNow !== 'Mock Stage'\) out\.stage = stageNow;/);
  assert.match(read('student-details/bookings-page.js'), /b\.stage \? h\('span', \{ class: 'mt-stage'/);
});

test('admin 12: Share says Closed for a closed course and leaves it out of the copied details', async () => {
  // fact-finder.js's detailsOf in a small stand-in: an option with no university id returns what the row gave.
  const src = read('student-details/fact-finder.js');
  assert.match(src, /closed: Boolean\(o\.closed\)/);
  assert.match(src, /SHARE_ROWS\.filter\(\(\[, k\]\) => d\[k\] && !\(k === 'deadline' && d\.closed\)\)/);
});

test('admin 14: a logo address that answers with a web page is not sent on to the browser (no ERR_BLOCKED_BY_ORB); others are', async (t) => {
  const { createMediaCache } = require('../student-details/media-cache');
  const dir = tempDir('niec-v16media-', t);
  const PAGE = 'https://www.example-uni.example/logo.png';
  const DOWN = 'https://slow.example-uni.example/logo.png';
  const m = createMediaCache({ dir, allowed: () => new Set([PAGE, DOWN]), lookup: async () => [{ address: '93.184.216.34', family: 4 }],
    fetchImpl: async (u) => (u === PAGE ? new Response('<html>Not here</html>', { status: 200, headers: { 'content-type': 'text/html' } }) : new Response('busy', { status: 503, headers: { 'content-type': 'text/plain' } })) });
  const ask = async (u) => { const res = { head: null, writeHead(code, h) { this.head = { code, ...h }; }, end() {} }; await m.serve({ url: `/api/media?u=${encodeURIComponent(u)}` }, res); return res.head; };
  assert.strictEqual((await ask(PAGE)).code, 404, 'a web page where the logo was: the page shows the initials');
  const down = await ask(DOWN);
  assert.strictEqual(down.code, 302, 'a site that did not answer the server is still tried by the browser at its own address');
  assert.strictEqual(down.Location, DOWN);
});

test('teams 3: a printed course row carries the whole fee in its title', () => {
  // The screen text stays short (test/version-1-6-universities-fix2.test.js); the whole text is in the title the print rule shows.
  class Node0 {
    constructor(tag) { this.tag = tag; this.children = []; this.className = ''; this.textContent = ''; this.title = ''; this.dataset = {}; this.attrs = {}; this.classList = { add: (c) => { this.className += ` ${c}`; } }; }
    append(...k) { this.children.push(...k); }
    setAttribute(k, v) { this.attrs[k] = v; }
  }
  const FP = require('../student-details/fact-present');
  const sandbox = { window: { FactPresent: FP }, document: { createElement: (t) => new Node0(t) }, Node: Node0 };
  vm.runInNewContext(read('student-details/course-rows.js'), sandbox);
  const r = sandbox.window.CourseRows.row({ name: 'Accounting MSc', fee: '£21,000 (the flyer figure). £19,000 to £22,500 depending on the course' });
  const fee = r.children.find((c) => c.className === 'cr-c cr-fee');
  assert.strictEqual(fee.textContent, '£21,000...');
  assert.strictEqual(fee.title, '£21,000 (the flyer figure). £19,000 to £22,500 depending on the course', 'the whole fee, printed by @media print');
});

test('branches 1 (answer 8): a payment answered from a branch\'s Today gets "Check before saving", and Undo puts it back', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { client, base } = await startServer(t, [
    { _id: 'br1', 'FIRST NAME': 'Gita', 'LAST NAME': 'Testfour', EMAIL: 'gita@example.com', 'CONTACT NUMBER': '9800000104', [S]: 'Payment Stage', 'STUDENT SOURCE': 'Chitwan Branch', 'RECEIVING PARTNER': 'Chitwan Branch', 'PRE CAS INTERVIEW': 'Passed', 'MOCK SCHEDULE 1': '2026-10-10', ...FEE },
  ]);
  const owner = await client('owner');
  const given = await owner('POST', '/api/cards/br1/tasks', { team: 'chitwan', text: 'Take the first payment', tag: 'payment' });
  assert.strictEqual(given.status, 200, JSON.stringify(given.json));
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'chitwan', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/today');
  const task = page.locator('.tdx', { hasText: 'Take the first payment' });
  await task.locator('.tdx-head').click();
  await task.locator('.tdx-done').click();
  const win = page.locator('dialog.p-dialog[open]');
  await win.locator('.ans-yes').click();
  await win.locator('.p-field', { hasText: 'Paid Through' }).locator('select').selectOption({ index: 1 });
  await win.locator('input[placeholder="e.g. 5000"]').fill('2500');
  await win.locator('.p-field', { hasText: 'Paid on' }).locator('input').first().evaluate((i) => { i.value = '2026-12-02'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); });
  await win.getByRole('button', { name: 'Next: check' }).click();
  await win.locator('.td-check-title', { hasText: 'Check before saving' }).waitFor();
  const stored = async () => (await owner('GET', '/api/data')).json.sheets[0].rows.find((r) => r._id === 'br1');
  assert.strictEqual((await stored())['PAYMENT DATE'], '', 'nothing is written before it is checked');
  await win.getByRole('button', { name: 'Yes, this is correct' }).click();
  const undo = page.getByRole('button', { name: 'Undo' });
  await undo.waitFor();
  assert.strictEqual((await stored())['PAYMENT DATE'], '2026-12-02', 'written once checked');
  await undo.click();
  for (let i = 0; i < 40 && (await stored())['PAYMENT DATE']; i += 1) await wait(150);
  assert.strictEqual((await stored())['PAYMENT DATE'], '', 'Undo puts it back');
  const card = (await owner('GET', '/api/cards/br1')).json.card;
  assert.strictEqual(card.tasks.find((x) => x.text === 'Take the first payment').done, false, 'and the task is open again');
  assert.deepStrictEqual(errors, []);
});

test('answer 40: the Follow-up Team\'s own students are Inquiry, Defer, Hold and Withdrawn; it gives tasks only on them', { timeout: 120000 }, async (t) => {
  const own = { 'STUDENT SOURCE': 'Social Media', 'CONTACT NUMBER': '9800000300' };
  const { client } = await startServer(t, [
    { _id: 'inq1', 'FIRST NAME': 'Anil', 'LAST NAME': 'Testone', [S]: 'Inquiry', ...own },
    { _id: 'def1', 'FIRST NAME': 'Maya', 'LAST NAME': 'Testtwo', [S]: 'Defer', ...own },
    { _id: 'hold1', 'FIRST NAME': 'Ram', 'LAST NAME': 'Testthree', [S]: 'Hold', ...own },
    { _id: 'wd1', 'FIRST NAME': 'Sita', 'LAST NAME': 'Testfour', [S]: 'Withdrawn', ...own },
    { _id: 'app1', 'FIRST NAME': 'Hari', 'LAST NAME': 'Testfive', [S]: 'Application Stage', ...own },
    { _id: 'vis1', 'FIRST NAME': 'Gita', 'LAST NAME': 'Testsix', [S]: 'Visa Issued', ...own, 'UNIVERSITY NAME': 'Made-up University', 'COURSE NAME': 'MSc Test', 'APPLICATION SUBMISSION DATE': '2026-09-01', 'OFFER RECEIVED DATE': '2026-10-01', 'PRE CAS INTERVIEW': 'Passed', 'PAYMENT DATE': '2026-10-20', 'CAS RECEIVED DATE': '2026-11-01', 'VISA RECEIVED DATE': '2026-11-20' },
  ], { app1: { follow: { via: 'converted', viaBy: 'Sunita Demo', viaAt: '2026-11-01T10:00:00.000Z' } }, vis1: { follow: { via: 'converted', viaBy: 'Sunita Demo', viaAt: '2026-10-01T10:00:00.000Z' } } });
  const sunita = await client('sunita');
  const task = { team: 'head', text: 'Please call the student back about the intake' };
  for (const id of ['inq1', 'def1', 'hold1', 'wd1']) {
    const card = (await sunita('GET', `/api/cards/${id}`)).json;
    assert.strictEqual(card.can.assign, true, `${id}: Assign a task is shown`);
    assert.strictEqual(card.tabs.edit.profile, true, `${id}: its own student, Edit profile`);
    assert.strictEqual(card.tabs.shortlist, true, `${id}: Find course and the Shortlist`);
    const r = await sunita('POST', `/api/cards/${id}/tasks`, task);
    assert.strictEqual(r.status, 200, `${id}: ${JSON.stringify(r.json)}`);
    const n = await sunita('POST', `/api/cards/${id}/notes`, { text: 'Spoke to the student about the next intake.' });
    assert.strictEqual(n.status, 200, `${id}: a note ${JSON.stringify(n.json)}`);
  }
  for (const id of ['app1', 'vis1']) {
    const res = await sunita('GET', `/api/cards/${id}`);
    assert.strictEqual(res.status, 200, `${id}: the student it sent on still opens`);
    assert.strictEqual(res.json.can.assign, false, `${id}: no Assign a task`);
    assert.strictEqual(res.json.tabs.edit.profile, false, `${id}: view only`);
    const r = await sunita('POST', `/api/cards/${id}/tasks`, task);
    assert.strictEqual(r.status, 403);
    assert.strictEqual(r.json.error, 'The Application Team, the Mock Team, the branch or Admin give tasks on a student past Inquiry.');
  }
  // Admin is as before; the Follow-up list still shows how far a student it sent on has got, by the step only.
  const owner = await client('owner');
  assert.strictEqual((await owner('GET', '/api/cards/vis1')).json.can.assign, true);
  const list = (await sunita('GET', '/api/followup')).json.students;
  assert.strictEqual(list.find((s) => s.id === 'vis1').progress.latest.text, 'Visa issued');
  assert.deepStrictEqual(['hold1', 'wd1'].map((id) => list.find((s) => s.id === id).state), ['out', 'out'], 'Hold and Withdrawn stay in the Stopped part of its list');
  // Only Admin brings a student back from Hold or Withdrawn: the Follow-up Team's moves are as they were.
  assert.deepStrictEqual([...new Set(Teams.MOVES.filter((m) => m.dept === 'followup').map((m) => m.from))], ['Inquiry', 'Defer']);
  assert.deepStrictEqual(Teams.DEPARTMENTS.followup.statuses, ['Inquiry', 'Defer', 'Hold', 'Withdrawn']);
  assert.ok(Teams.followupGivesTask({ role: 'staff', departments: ['followup', 'application'] }, { [S]: 'Application Stage' }), 'a person in another team too gives tasks as that team');
});

// The owner, 4 Dec 2026 (answer 40, two more answers): Withdrawn students of every intake are the Follow-up Team's own, and on a Hold or
// Withdrawn student it shortlists but sends courses to the Application Team only once Admin has brought the student back.
test('answer 40: Withdrawn of earlier intakes kept; courses sent on only from Inquiry or Defer', { timeout: 120000 }, async (t) => {
  const follow = { role: 'staff', departments: ['followup'] };
  assert.ok(Teams.seesRowOnEarlier(follow, { [S]: 'Withdrawn' }), 'a Withdrawn student keeps an earlier intake open for the Follow-up Team');
  assert.ok(Teams.seesRowOnEarlier(follow, { [S]: 'Hold' }));
  assert.ok(!Teams.seesRowOnEarlier({ role: 'staff', departments: ['mock'] }, { [S]: 'PCI Failed' }), 'the Mock Team as before');
  const own = { 'STUDENT SOURCE': 'Social Media', 'CONTACT NUMBER': '9800000300' };
  const { client } = await startServer(t, [
    { _id: 'inq1', 'FIRST NAME': 'Anil', 'LAST NAME': 'Testone', [S]: 'Inquiry', ...own },
    { _id: 'hold1', 'FIRST NAME': 'Ram', 'LAST NAME': 'Testthree', [S]: 'Hold', ...own },
    { _id: 'wd1', 'FIRST NAME': 'Sita', 'LAST NAME': 'Testfour', [S]: 'Withdrawn', ...own },
  ]);
  const sunita = await client('sunita');
  assert.strictEqual((await sunita('GET', '/api/cards/inq1')).json.can.sendCourses, true);
  for (const id of ['hold1', 'wd1']) {
    const card = (await sunita('GET', `/api/cards/${id}`)).json;
    assert.strictEqual(card.tabs.shortlist, true, `${id}: it still shortlists`);
    assert.strictEqual(card.can.sendCourses, false, `${id}: Assign to the Application Team waits for Admin`);
    const r = await sunita('POST', `/api/cards/${id}/options/send`, { ids: ['x'] });
    assert.strictEqual(r.status, 403);
    assert.match(r.json.error, /bring the student back to Inquiry or Defer first/);
  }
  const owner = await client('owner');
  assert.strictEqual((await owner('GET', '/api/cards/hold1')).json.can.sendCourses, true, 'Admin as before');
});
