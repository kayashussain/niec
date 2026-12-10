// Version 1.3, work lists and the figures behind them (see the commit messages for the why). All students are made up.
const test = require('node:test');
const { tempDir } = require('./helpers/temp-dir');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('the removed Follow-up addresses answer 410 before any check of who asks', () => {
  const api = read('student-details/portal-api.js');
  const gone = api.indexOf("sendJSON(res, 410, { error: 'Follow-up (messages to many students) was removed.");
  assert.ok(gone > 0);
  // No 403 about /api/bulk/* is left anywhere (it would come first for some teams and hide the 410).
  assert.ok(!/\/api\/bulk\/[a-z-]+'[^\n]*sendJSON\(res, 403/.test(api), 'no 403 for the removed addresses');
});

test('a branch counts paid, applied and mocked by the Dashboard rule', () => {
  const { branchInsights } = require('../student-details/branch-insights');
  const D = require('../student-details/dashboard-stats');
  const row = (stage, extra = {}) => ({ 'FIRST NAME': 'A', 'APPLICATION STATUS': stage, ...extra });
  const rows = [
    row('Payment Stage', { 'TUITION FEE DEPOSIT(1st Installment)': '8000' }), // a deposit amount, no Payment Date
    row('Payment Stage', { 'CAS REQUESTED DATE': '2026-11-02' }), // a CAS requested day is no payment (answer 73, 10 Dec 2026)
    row('Mock Stage'), // applied and offer from Mock Stage onward
    row('Payment Stage', { 'PAYMENT DATE': 'pending' }), // a word is no payment; held a mock by the stage
    row('Application Stage'),
  ];
  const students = rows.map((r, i) => ({ id: `row-b${i}`, name: `S${i}`, row: r, card: {}, apps: [], intake: 'Jan Intake 2027', moved: null }));
  const m = branchInsights(students, '2026-12-02', ['Jan Intake 2027']).intakes[0].m;
  const dash = D.buildDashboard({ sheets: [{ id: 's', name: 'Jan Intake 2027', rows }] }, { today: new Date('2026-12-02T06:00:00Z') });
  assert.strictEqual(m.paid, dash.kpis.paymentsMade, 'paid as on the Dashboard');
  assert.strictEqual(m.paid, 1);
  assert.strictEqual(m.applied, dash.kpis.applicationsSubmitted, 'applied as on the Dashboard');
  assert.strictEqual(m.applied, 4);
  assert.strictEqual(m.offered, dash.kpis.offersReceived);
  assert.strictEqual(m.mocked, dash.kpis.mocksHeld, 'a mock held as on the Dashboard');
  assert.strictEqual(m.applications, 0, 'no application per University is made up from the stage');
});

test('a deferred student paid in the old intake is paid there only', () => {
  const { branchInsights } = require('../student-details/branch-insights');
  const r = { 'FIRST NAME': 'A', 'APPLICATION STATUS': 'Inquiry', 'APPLICATION SUBMISSION DATE': '2026-03-01', 'OFFER RECEIVED DATE': '2026-03-20', 'PAYMENT DATE': '2026-05-01', 'TUITION FEE DEPOSIT(1st Installment)': '8000' };
  const s = [{ id: 'row-d1', name: 'D', row: r, card: {}, apps: [], intake: 'Jan Intake 2027', moved: { from: 'Sep Intake 2026', day: '2026-08-01' } }];
  const d = branchInsights(s, '2026-12-02', ['Sep Intake 2026', 'Jan Intake 2027']);
  const by = Object.fromEntries(d.intakes.map((i) => [i.name, i.m]));
  assert.strictEqual(by['Sep Intake 2026'].paid, 1);
  assert.strictEqual(by['Jan Intake 2027'].paid, 0, 'the deposit amount is not counted again in the new intake');
});

// ---- a real server with made-up students ----
const os = require('node:os');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { importSheet } = require('./helpers/stage-proof');
const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Days in the office's own time (Nepal), as the server counts them: a UTC day was one behind between midnight and 5:45 AM Nepal time.
const day = (n) => require('../shared/server-utils').localDate(new Date(Date.now() + n * 86400000));
async function boot(t) {
  const dir = tempDir('sr360-1-3-lists-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  // Up to 60 seconds for the server to start (15 was sometimes not enough with the whole suite running at once).
  let serverUp = false;
  for (let i = 0; i < 240 && !serverUp; i += 1) { try { serverUp = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!serverUp) await wait(250); }
  assert.ok(serverUp, 'the test server started');
  const person = () => { let cookie = ''; return async (method, url, body) => {
    const res = await fetch(base + url, { method, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const tx = await res.text(); let json = null; try { json = JSON.parse(tx); } catch (e) { /* not JSON */ }
    return { status: res.status, json, text: tx };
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
  let n = 0;
  const add = async (first, stage, extra = {}) => {
    n += 1;
    return (await admin('POST', '/api/students/new', { stage, fields: { 'FIRST NAME': first, 'LAST NAME': 'Demo', 'CONTACT NUMBER': `98000${String(n).padStart(5, '0')}`, 'STUDENT SOURCE': 'Visitor', ...extra } })).json.id;
  };
  // Sets cells straight on the sheet, as Admin does on All Students.
  const setCells = async (changes) => {
    const wb = (await admin('GET', '/api/data')).json;
    wb.sheets.forEach((sh) => sh.rows.forEach((r) => { if (changes[r._id]) Object.assign(r, changes[r._id]); }));
    const out = await admin('POST', '/api/data', { baseRevision: wb.revision, sheets: wb.sheets, activeSheetId: wb.activeSheetId });
    assert.strictEqual(out.status, 200, JSON.stringify(out.json));
  };
  // Version 1.6 (strict data): a save refuses a stage without its proof and days out of order, Admin's too, so the students these
  // tests need at a later stage (some with days out of order on purpose) come in with an imported sheet, as older data would.
  // `list`: [first name, stage, cells]. Returns the ids in the same order.
  const seed = async (list) => {
    const rows = list.map(([first, stage, cells = {}]) => {
      n += 1;
      return { _id: `row-${first.toLowerCase()}-demo`, 'APPLICATION STATUS': stage, 'FIRST NAME': first, 'LAST NAME': 'Demo', 'CONTACT NUMBER': `98000${String(n).padStart(5, '0')}`, 'STUDENT SOURCE': 'Visitor', ...cells };
    });
    await importSheet(admin, rows);
    return rows.map((r) => r._id);
  };
  return { dir, admin, login, add, setCells, person, seed };
}

test('opening WhatsApp after a follow-up note keeps the next follow-up date (the note is the contact)', { timeout: 120000 }, async (t) => {
  const { admin, login, add } = await boot(t);
  const fu = await login('ram', { departments: ['followup'] });
  const a = await add('Aarati', 'Inquiry');
  const of = async () => (await fu('GET', '/api/followup')).json.students.find((s) => s.id === a);
  assert.strictEqual((await fu('POST', `/api/followup/${a}`, { action: 'note', text: 'Likes Business, sends transcripts', next: day(3) })).status, 200);
  assert.strictEqual((await of()).state, 'ok');
  const wa = await fu('POST', `/api/cards/${a}/messages/send`, { channel: 'whatsapp', whatsapp: 'Hello {first_name}' });
  assert.strictEqual(wa.json.status, 'opened', JSON.stringify(wa.json));
  const s = await of();
  assert.strictEqual(s.state, 'ok', 'still waiting for its date, not due again');
  assert.strictEqual(s.next.date, day(3));
  // The opened record itself is kept on the card.
  assert.ok((await admin('GET', `/api/cards/${a}`)).json.card.messages.some((m) => m.channel === 'whatsapp' && m.status === 'opened'));
  // Today's inquiries list agrees: not due.
  assert.ok(!(await admin('GET', '/api/today')).json.sections.find((x) => x.key === 'inquiries').students.some((r) => r.id === a));
});

test('Today\'s "Offers waiting for the deposit" uses the Dashboard\'s paid rule', { timeout: 120000 }, async (t) => {
  const { admin, seed } = await boot(t);
  const [waiting, deposit] = await seed([
    ['Waiting', 'Mock Stage', { 'APPLICATION SUBMISSION DATE': day(-30), 'OFFER RECEIVED DATE': day(-20) }],
    ['Deposit', 'Payment Stage', { 'APPLICATION SUBMISSION DATE': day(-30), 'OFFER RECEIVED DATE': day(-20), 'MOCK SCHEDULE 1': day(-10), 'FEEDBACK 1': 'Good', 'TUITION FEE DEPOSIT(1st Installment)': '8000' }],
  ]);
  const offers = (await admin('GET', '/api/today')).json.sections.find((x) => x.key === 'offers').students.map((r) => r.id);
  assert.ok(offers.includes(waiting));
  assert.ok(!offers.includes(deposit), 'a deposit amount is a payment, as on the Dashboard');
});

test('Admin\'s work lists on Today: read only, the Dashboard\'s rules, hidden intakes left out, the Manager sees the same', { timeout: 120000 }, async (t) => {
  const { admin, login, seed } = await boot(t);
  const manager = await login('chief', { role: 'manager' });
  const app = await login('asha', { departments: ['application'] });
  const early = { 'APPLICATION SUBMISSION DATE': day(-90), 'OFFER RECEIVED DATE': day(-80), 'MOCK SCHEDULE 1': day(-70), 'FEEDBACK 1': 'Good' };
  const id = {};
  [id.noPayDate, id.order, id.offer, id.payment, id.notRequested, id.casWaiting, id.notLodged, id.lodged, id.fresh] = await seed([
    ['Nopay', 'CAS Stage', { ...early }],
    ['Order', 'CAS Stage', { ...early, 'PAYMENT DATE': day(-60), 'CAS REQUESTED DATE': day(-40), 'CAS RECEIVED DATE': day(-50) }],
    ['Offer', 'Mock Stage', { 'APPLICATION SUBMISSION DATE': day(-30), 'OFFER RECEIVED DATE': day(-12) }],
    ['Payment', 'Payment Stage', { ...early }],
    ['Notreq', 'Payment Stage', { ...early, 'PAYMENT DATE': day(-10) }],
    ['Caswait', 'CAS Stage', { ...early, 'PAYMENT DATE': day(-40), 'CAS REQUESTED DATE': day(-20) }],
    ['Notlodged', 'CAS Stage', { ...early, 'PAYMENT DATE': day(-40), 'CAS REQUESTED DATE': day(-35), 'CAS RECEIVED DATE': day(-9) }],
    ['Lodged', 'Visa Lodge', { ...early, 'PAYMENT DATE': day(-60), 'CAS REQUESTED DATE': day(-55), 'CAS RECEIVED DATE': day(-50), 'VISA LODGE DATE': day(-30) }],
    ['Fresh', 'Payment Stage', { ...early, 'PAYMENT DATE': day(-2) }], // paid 2 days ago: not chased yet (the Dashboard's 7 days)
  ]);
  const before = (await admin('GET', '/api/data')).json.revision;
  const got = (await admin('GET', '/api/today')).json;
  assert.ok(Array.isArray(got.work), 'Admin gets the work lists');
  const list = Object.fromEntries(got.work.map((x) => [x.key, x.students.map((r) => r.id)]));
  assert.deepStrictEqual(Object.keys(list), ['check', 'offers', 'payment', 'casNotRequested', 'casWaiting', 'visaNotLodged', 'visaWaiting', 'crossBranch']); // answer 70: tasks given to another branch
  assert.ok(list.check.includes(id.noPayDate), 'a stage past a missing Payment Date');
  assert.ok(list.check.includes(id.order), 'days out of order');
  assert.deepStrictEqual(list.offers, [id.offer]);
  assert.deepStrictEqual(list.payment, [id.payment], 'Payment Stage with no payment (the offer is not listed twice)');
  assert.deepStrictEqual(list.casNotRequested, [id.notRequested]);
  assert.deepStrictEqual(list.casWaiting, [id.casWaiting]);
  assert.deepStrictEqual(list.visaNotLodged, [id.order, id.notLodged], 'longest waiting first (the order student waits 50 days)');
  assert.deepStrictEqual(list.visaWaiting, [id.lodged]);
  // A hidden (old) intake is left out. (A saved workbook shows every sheet again today, so this is read from the code.)
  assert.match(read('student-details/portal-api.js'), /function workListsOf[\s\S]{0,800}\.filter\(\(sh\) => !sh\.hidden\)/);
  assert.ok(!Object.values(list).flat().includes(id.fresh));
  const row = got.work.find((x) => x.key === 'visaWaiting').students[0];
  assert.match(row.detail, /Visa lodged 30 days ago, no decision/);
  assert.strictEqual(row.waited, 30);
  // Reading changes nothing.
  assert.strictEqual((await admin('GET', '/api/data')).json.revision, before);
  assert.ok(!((await admin('GET', `/api/cards/${id.payment}`)).json.card.tasks || []).length, 'no task is created');
  // The Manager sees the same lists; a team does not get them.
  assert.deepStrictEqual((await manager('GET', '/api/today')).json.work, got.work);
  assert.strictEqual((await app('GET', '/api/today')).json.work, undefined);
  // The page no longer draws them (the owner, 5 Dec 2026: "remove"): Today is the two task columns only.
  const page = read('student-details/today-page.js');
  assert.match(page, /page\.append\(head, top, slot, \.\.\.\(needs \? \[attention\(d\.sections\)\] : \[\]\)\);/);
  assert.ok(!/workSlot/.test(page), 'no work lists on the page');
});

test('a branch: its Dashboard draws its Needs attention, and Missing details names days out of order', { timeout: 120000 }, async (t) => {
  const { admin, login, add, seed } = await boot(t);
  const branch = await login('chitwan', { departments: ['chitwan'] });
  const inquiry = await add('Asked', 'Inquiry', { 'STUDENT SOURCE': 'Chitwan Branch' });
  const [cas] = await seed([['Casgap', 'CAS Stage', { 'STUDENT SOURCE': 'Chitwan Branch', 'APPLICATION SUBMISSION DATE': day(-60), 'OFFER RECEIVED DATE': day(-50), 'MOCK SCHEDULE 1': day(-40), 'FEEDBACK 1': 'Good', 'CAS REQUESTED DATE': day(-20), 'CAS RECEIVED DATE': day(-30) }]]);
  const today = (await branch('GET', '/api/today')).json;
  const lines = (today.missing.find((m) => m.id === cas) || { lines: [] }).lines.map((l) => l.text).join(' ');
  assert.match(lines, /CAS received .* is before CAS requested/, 'days out of order, CAS written as CAS');
  const dash = (await branch('GET', '/api/my-dashboard')).json;
  assert.ok(dash.branch, 'the branch Dashboard');
  // The inquiry is on the first sheet; the imported sheet of the CAS student is made later, so it is the current intake.
  const listedIn = dash.branch.intakes.filter((i) => (i.todo || []).some((x) => x.key === 'inquiries' && x.students.some((r) => r.id === inquiry)));
  assert.deepStrictEqual(listedIn.map((i) => i.current), [false], 'its Needs attention lists come with its own intake, once');
  const page = read('student-details/my-dashboard-page.js');
  assert.match(page, /if \(it\.todo && it\.todo\.length\) out\.splice\(2, 0, todoCard\(it\.todo\)\)/, 'and the page draws them');
  // Nothing is written by reading.
  assert.strictEqual(((await admin('GET', `/api/cards/${cas}`)).json.card.tasks || []).length, 0);
});

test('a branch\'s Missing details takes the stage-without-date lines', () => {
  const api = read('student-details/portal-api.js');
  // Answer 73: and the Payment Date missing line.
  assert.match(api, /if \(branchLook\) wrong\.filter\(\(c\) => \/\^\(stage-no-date:\|order:\|pay-day-missing:\)\/\.test\(c\.key\)\)/);
});

test('a matched mock not answered: Missing details opens its Feedback task, or Bookings asks for it (never a dead end)', { timeout: 120000 }, async (t) => {
  const { dir, admin, login, person, seed } = await boot(t);
  const mock = await login('bikram', { departments: ['mock'] });
  const [sita] = await seed([['Sita', 'Mock Stage', { EMAIL: 'sita@example.com', 'UNIVERSITY NAME': 'Test University', 'COURSE NAME': 'MSc Test', 'APPLICATION SUBMISSION DATE': day(-30), 'OFFER RECEIVED DATE': day(-20) }]]);
  assert.strictEqual((await mock('POST', '/api/bookings/setup', { teams: 'https://teams.live.com/meet/9300000000000', slug: 'bikram', shown: 'Bikram, Mock Team', email: '' })).status, 200);
  const every = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [['08:00', '20:00']]]));
  assert.strictEqual((await mock('POST', '/api/bookings/slots', { minutes: 30, ahead: 7, notice: 60, weekly: every, dates: {} })).status, 200);
  const student = person();
  const free = (await student('GET', '/api/book/bikram')).json.days[1];
  const booked = await student('POST', '/api/book/bikram', { day: free.day, time: free.times[0].time, name: 'Sita Demo', email: 'sita@example.com', phone: '' });
  assert.strictEqual(booked.status, 200, JSON.stringify(booked.json));
  // The mock's time passes (moved to an old day in the file, as the Mock Team's own test does).
  const file = path.join(dir, 'mock-bookings.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.bookings[0].day = '2026-01-05';
  fs.writeFileSync(file, JSON.stringify(data));
  const bookingId = data.bookings[0].id;
  const lineOf = async () => {
    const m = (await mock('GET', '/api/today')).json.missing.find((x) => x.id === sita);
    return m && m.lines.find((l) => /Did the student join/.test(l.text));
  };

  // With the Feedback task open: the line opens that task, and Bookings does not ask twice.
  const task = ((await admin('GET', `/api/cards/${sita}`)).json.card.tasks || []).find((x) => !x.done && x.team === 'mock');
  assert.ok(task, 'the booking gave its Feedback task');
  let line = await lineOf();
  assert.strictEqual(line.taskId, task.id);
  assert.strictEqual(line.action, undefined);
  assert.strictEqual((await mock('GET', '/api/bookings')).json.waiting.length, 0);

  // With no Feedback task open (taken off): the line goes to Bookings, and Bookings lists the mock to answer there.
  assert.strictEqual((await admin('POST', `/api/cards/${sita}/tasks/${task.id}/delete`, {})).status, 200);
  line = await lineOf();
  assert.strictEqual(line.action.href, `/bookings#answer-${bookingId}`, 'opens this mock\'s own window on Bookings');
  const waiting = (await mock('GET', '/api/bookings')).json.waiting;
  assert.deepStrictEqual(waiting.map((w) => [w.id, w.rowId]), [[bookingId, sita]], 'the matched mock, with its student');
  const tasksBefore = ((await admin('GET', `/api/cards/${sita}`)).json.card.tasks || []).length;
  // The usual answer route (the window with Save) writes it; nothing else is made by itself.
  const answered = await mock('POST', `/api/bookings/${bookingId}/answer`, { joined: true, feedback: 'Good answers.', result: 'ready' });
  assert.strictEqual(answered.status, 200, JSON.stringify(answered.json));
  assert.strictEqual(answered.json.waiting.length, 0);
  assert.strictEqual(await lineOf(), undefined, 'the line leaves Missing details');
  assert.strictEqual(((await admin('GET', `/api/cards/${sita}`)).json.card.tasks || []).length, tasksBefore, 'no task is created');
});

test('Today\'s kept answer: fresh after every change, never another person\'s', { timeout: 120000 }, async (t) => {
  const { admin, login, add, setCells } = await boot(t);
  const fu = await login('ram', { departments: ['followup'] });
  const branch = await login('chitwan', { departments: ['chitwan'] });
  const manager = await login('chief', { role: 'manager' });
  const head = await add('Head', 'Inquiry');
  const own = await add('Own', 'Inquiry', { 'STUDENT SOURCE': 'Chitwan Branch' });
  const ids = (j, key) => j.sections.find((x) => x.key === key).students.map((r) => r.id);
  const a1 = (await admin('GET', '/api/today')).json;
  assert.deepStrictEqual((await admin('GET', '/api/today')).json, a1, 'the same answer while nothing changed');
  // Another person never gets that answer: a branch sees only its own student, the Manager its own name.
  const b1 = (await branch('GET', '/api/today')).json;
  assert.deepStrictEqual(ids(b1, 'inquiries'), [own]);
  assert.ok(ids(a1, 'inquiries').includes(head));
  assert.strictEqual((await manager('GET', '/api/today')).json.name, 'chief');
  assert.strictEqual((await admin('GET', '/api/today')).json.name, 'Owner');
  // A card change (a follow-up note with its next date) shows at once, on the next ask.
  assert.strictEqual((await fu('POST', `/api/followup/${head}`, { action: 'note', text: 'Will visit with parents', next: day(5) })).status, 200);
  assert.ok(!ids((await admin('GET', '/api/today')).json, 'inquiries').includes(head), 'the card change is seen at once');
  // A sheet change too.
  await setCells({ [own]: { 'APPLICATION STATUS': 'Application Stage' } });
  const b2 = (await branch('GET', '/api/today')).json;
  assert.deepStrictEqual(ids(b2, 'inquiries'), [], 'the sheet change is seen at once');
  assert.deepStrictEqual(ids(b2, 'apply'), [own]);
  // The Dashboard of a team reads the same kept answer, with all its names.
  assert.ok((await fu('GET', '/api/my-dashboard')).json.todo.every((x) => x.students.length === x.count));
});

// The live fault of 6 Dec 2026: a branch's Dashboard tab of 0 students showed "7 offers waiting for the deposit", because the figures
// counted one intake and Needs attention every intake; and the tabs came in the order the sheets were made, not by date.
test('a branch\'s Dashboard: each intake\'s figures and Needs attention are the same students, tabs newest first', { timeout: 120000 }, async (t) => {
  const { admin, login, add, seed } = await boot(t);
  const branch = await login('chitwan', { departments: ['chitwan'] });
  const src = { 'STUDENT SOURCE': 'Chitwan Branch' };
  // On the first sheet (made first, starting later): an inquiry of the branch and an offer waiting for the deposit.
  const first = (await admin('GET', '/api/data')).json.sheets[0].name;
  const asked = await add('Asked', 'Inquiry', src);
  // A sheet made later that starts earlier (Sep 2026 made after the later intake, as on the live portal): it becomes the current one.
  const [offered] = await seed([['Offered', 'Mock Stage', { ...src, 'APPLICATION SUBMISSION DATE': day(-30), 'OFFER RECEIVED DATE': day(-12) }]]);
  const wb = (await admin('GET', '/api/data')).json;
  const sep = wb.sheets.find((sh) => sh.rows.some((r) => r._id === offered));
  sep.name = 'Sep Intake 2026';
  const named = await admin('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision });
  assert.strictEqual(named.status, 200, JSON.stringify(named.json));
  const d = (await branch('GET', '/api/my-dashboard')).json.branch;
  // Tabs newest first by the intake's start.
  const starts = d.intakes.map((i) => require('../student-details/branch-insights').intakeStart(i.name));
  assert.deepStrictEqual(starts, [...starts].sort((a, b) => b - a), `tabs in date order, newest first: ${d.intakes.map((i) => i.name).join(', ')}`);
  // The current intake is the newest sheet, as on Today and All Students, wherever it falls in date order.
  assert.strictEqual(d.current, 'Sep Intake 2026');
  assert.strictEqual(d.intakes.filter((i) => i.current).map((i) => i.name).join(), 'Sep Intake 2026');
  const tab = Object.fromEntries(d.intakes.map((i) => [i.name, i]));
  const ids = (it, key) => ((it.todo || []).find((x) => x.key === key) || { students: [] }).students.map((r) => r.id);
  assert.deepStrictEqual(ids(tab['Sep Intake 2026'], 'offers'), [offered]);
  assert.deepStrictEqual(ids(tab['Sep Intake 2026'], 'inquiries'), [], 'the other intake\'s inquiry is not listed here');
  assert.deepStrictEqual(ids(tab[first], 'inquiries'), [asked]);
  assert.deepStrictEqual(ids(tab[first], 'offers'), [], 'the offer of Sep 2026 is not listed under the other intake');
  // Every list of a tab names only students its figures count, and its count is the students it names.
  d.intakes.forEach((it) => {
    (it.todo || []).forEach((x) => assert.strictEqual(x.count, x.students.length));
    const listed = new Set((it.todo || []).flatMap((x) => x.students.map((r) => r.id)));
    assert.ok(listed.size <= it.m.students, `${it.name}: ${listed.size} listed, ${it.m.students} students`);
    if (!it.m.students) assert.strictEqual(listed.size, 0, `${it.name}: no student, nothing waiting`);
  });
  assert.strictEqual(tab['Sep Intake 2026'].m.offers, 1);
  assert.strictEqual((await branch('GET', '/api/my-dashboard')).json.branch.branchName, 'Chitwan Branch', 'the subtitle names the branch');
});
