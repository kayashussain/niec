// Round 5 of the agent portal (11 Dec 2026): every real situation handled. Made-up students and accounts only (scripts/demo-data.js).
//   1a. The card's step strip ticked "Documents uploaded" with 1 of 7 documents sent: it is ticked only when every required document
//       type of the Application tab is sent (answer 34's fixed types; decision 2), else it says "Documents: N of 7 sent".
//   1b. My team: "Your company" touched the team table above it.
//   2.  An agent with no students yet is shown the first step (Add student) on Today, the Dashboard, All Students and Booking.
//   3.  An agency stopped (Ended) or a login turned off while logged in: refused cleanly with plain words; its students stay with NIEC.
//   4.  A student already in the portal: the agent's own is named to it; anyone else's never is, nothing is added or merged, and NIEC is
//       given one task on that student's card (by Student Recruit 360 itself, so no agent sees it).
//   5.  A withdrawn, refused (visa or pre-CAS interview) or visa-received student: the card says where it stands; no application request.
//   6.  A payment request for a student without a saved Visa Received Date is told why; 0, letters and a non-PDF invoice are refused.
//   7.  A save sent after the login ended says nothing was saved; Add team member saves once on a double press; a deferred student is
//       never a red row on an agent's All Students.
// Round 15: the same made-up PDF under several documents is asked about (answer 85, as for NIEC's teams); &confirm=1 is Upload anyway.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const Fields = require('../student-details/card-fields');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const RP = 'RECEIVING PARTNER';
const UP = 'UNIVERSITY PARTNER';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const REQUIRED = Fields.DOCUMENT_TYPES.filter((t) => t.tab === 'application' && t.required).map((t) => t.key);
const DASHES = new RegExp('[' + String.fromCharCode(0x2013) + String.fromCharCode(0x2014) + ']');

async function demoServer(t) {
  const root = tempDir('niec-agent-r5-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  const other = demo.agents[1];
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  const mine = sheet.rows.find((r) => r[RP] === agent.name);
  const theirs = sheet.rows.find((r) => r[RP] === other.name);
  const office = sheet.rows.find((r) => r[RP] === 'Head Office');
  assert.ok(mine && theirs && office, 'the demo has an agent student of each kind');
  mine[UP] = 'Adventus';
  // Edge students of the agent: withdrawn, refused visa, failed pre-CAS interview, and one at Application Stage with no visa.
  const add = (id, first, stage, extra = {}) => {
    const row = { _id: id };
    sheet.columns.forEach((c) => { row[c] = ''; });
    Object.assign(row, { 'FIRST NAME': first, 'LAST NAME': 'Madeup', EMAIL: `${id}@example.com`, [S]: stage, 'STUDENT SOURCE': 'Agent', [RP]: agent.name }, extra);
    sheet.rows.push(row);
    return row;
  };
  const gone = add('row-r5-withdrawn', 'Wendy', 'Withdrawn');
  const refused = add('row-r5-refused', 'Ramesh', 'Visa Rejected', { 'PAYMENT DATE': '2026-10-01', 'VISA REFUSED DATE': '2026-11-20' });
  const pci = add('row-r5-pci', 'Priya', 'PCI Failed', { 'PAYMENT DATE': '2026-11-01' });
  const working = add('row-r5-working', 'Asmita', 'Application Stage');
  add('row-r5-visa', 'Vishal', 'Visa Issued', { 'PAYMENT DATE': '2026-09-01', 'CAS RECEIVED DATE': '2026-09-20', 'VISA RECEIVED DATE': '2026-10-20' });
  Object.values(demo.cards).forEach((c) => { c.tasks = (c.tasks || []).filter((x) => x.team !== 'agent'); });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  // An agent with no students yet (its card only).
  const empty = { ...agent, id: 'e0e0e0e0e0e0', name: 'Empty Start Agency (made up)', contacts: [], agentPayments: undefined, commissionShare: undefined };
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: [...demo.agents, empty] });
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  write('users.json', { users: [person('owner', 'admin', []), person('asha', 'staff', ['application']),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true }), person('agentmember', 'agent', [], { agent: agent.id, agentOwner: false }),
    person('otheragent', 'agent', [], { agent: other.id, agentOwner: true }), person('emptyowner', 'agent', [], { agent: empty.id, agentOwner: true })] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: 'off', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username, password = PASSWORD, expect = 200) => {
    let cookie = '';
    const call = async (method, url, body, raw, headers = {}) => {
      const h = { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...(cookie ? { cookie } : {}), ...headers };
      const res = await fetch(base + url, { method, redirect: 'manual', headers: h, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text, headers: res.headers };
    };
    const r = await call('POST', '/api/login', { username, password });
    call.login = r;
    if (expect) assert.strictEqual(r.status, expect, `${username} logs in: ${r.text}`);
    return call;
  };
  return { agent, other, empty, mine, theirs, office, gone, refused, pci, working, client };
}

test('round 5, 1a: "Documents uploaded" only when every required type is sent; else "N of 7 sent"', { timeout: 120000 }, async (t) => {
  const { working, client } = await demoServer(t);
  const ag = await client('agentowner');
  const steps = async () => (await ag('GET', `/api/cards/${working._id}`)).json.agentSteps;
  let s = await steps();
  assert.strictEqual(s.documents, false);
  assert.strictEqual(s.docsSent, 0);
  assert.strictEqual(s.docsNeeded, REQUIRED.length);
  assert.strictEqual((await ag('POST', `/api/cards/${working._id}/files/passport?ext=.pdf&slot=1`, undefined, PDF)).status, 200);
  // A second file of the same type, and the optional Additional / Supporting Document, add nothing to the count.
  assert.strictEqual((await ag('POST', `/api/cards/${working._id}/files/passport?ext=.pdf&slot=2`, undefined, PDF)).status, 200);
  assert.strictEqual((await ag('POST', `/api/cards/${working._id}/files/additional-supporting-document?ext=.pdf&slot=1&confirm=1`, undefined, PDF)).status, 200);
  s = await steps();
  assert.strictEqual(s.documents, false, 'one required type of seven is not "Documents uploaded"');
  assert.strictEqual(s.docsSent, 1);
  for (const key of REQUIRED.filter((k) => k !== 'passport')) assert.strictEqual((await ag('POST', `/api/cards/${working._id}/files/${key}?ext=.pdf&slot=1&confirm=1`, undefined, PDF)).status, 200, key);
  s = await steps();
  assert.strictEqual(s.documents, true, 'every required type sent');
  assert.strictEqual(s.docsSent, REQUIRED.length);
  // The page draws the count, never a tick for one file.
  const page = read('student-details/student-page.js');
  assert.match(page, /const docs = Boolean\(st\.documents\);/);
  assert.match(page, /`Documents: \$\{Number\(st\.docsSent\) \|\| 0\} of \$\{need\} sent`/);
  assert.doesNotMatch(page, /\(data\.documents \|\| \[\]\)\.length > 0 \|\| Boolean\(st\.documents\)/);
});

test('round 5, 1b: My team keeps a gap between the team table and "Your company"', () => {
  const css = read('student-details/agent-portal.css');
  assert.match(css, /#agp#agp#agp#agp#agp#agp \.ag-frame \+ \.ag-card \{ margin-top: 16px !important; \}/);
  assert.match(read('student-details/agent-page.js'), /<\/table><\/div>'\s*\n\s*\+ '<section class="ag-card agp-company" id="agCompany" hidden><\/section>'/);
});

test('round 5, 2: an agent with no students is shown the first step, Add student', { timeout: 120000 }, async (t) => {
  const { client } = await demoServer(t);
  const e = await client('emptyowner');
  const today2 = await e('GET', '/api/today');
  assert.strictEqual(today2.status, 200);
  assert.strictEqual(today2.json.waitingOnYou.total, 0, 'Today knows the agent has no student yet');
  const dash = await e('GET', '/api/my-dashboard');
  assert.strictEqual(dash.status, 200, dash.text);
  assert.strictEqual(dash.json.waitingOnYou.total, 0);
  assert.deepStrictEqual((await e('GET', '/api/agent/booking')).json.students, []);
  const earn = await e('GET', '/api/agent/earnings');
  assert.strictEqual(earn.status, 200);
  assert.deepStrictEqual(earn.json.students, []);
  assert.strictEqual((await e('GET', '/api/agent/commission')).status, 200);
  // An agent with students is told its total too (and gets no first-step box).
  assert.ok((await (await client('agentowner'))('GET', '/api/today')).json.waitingOnYou.total > 0);
  const box = read('student-details/agent-waiting.js');
  assert.match(box, /if \(data\.total === 0\) return firstStep\(opts\);/);
  assert.match(box, /go\.href = '\/students\?add=1';/);
  const app = read('student-details/app.js');
  assert.match(app, /new URLSearchParams\(location\.search\)\.get\('add'\) === '1'/);
  assert.match(app, /agentOwn\(\) \? 'Press "Add student" to add your first student\./);
  assert.match(read('student-details/agent-page.js'), /if \(!d\.students\.length\) \{ view\(\)\.innerHTML = head\('Booking'/);
});

test('round 5, 3: an agency stopped or a login turned off while logged in is refused with plain words; its students stay with NIEC', { timeout: 120000 }, async (t) => {
  const { agent, mine, client } = await demoServer(t);
  const admin = await client('owner');
  const ag = await client('agentowner');
  const member = await client('agentmember');
  assert.strictEqual((await ag('GET', '/api/agent/me')).status, 200);
  // The owner turns its member off while the member is logged in.
  const team = (await ag('GET', '/api/agent/team')).json.team;
  const m = team.find((p) => !p.owner);
  assert.strictEqual((await ag('POST', `/api/agent/team/${m.id}`, { action: 'disable' })).status, 200);
  const late = await member('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Late', 'LAST NAME': 'Madeup', EMAIL: 'late.r5@example.com' } });
  assert.strictEqual(late.status, 401);
  assert.match(late.json.error, /^Not saved: you are logged out\. Please log in again/);
  const again = await client('agentmember', PASSWORD, 401);
  assert.strictEqual(again.login.json.error, "Your login is turned off. Ask your agency's owner (or NIEC) to turn it back on.");
  const wrong = await client('agentmember', 'Wrong-Password-2026', 401);
  assert.strictEqual(wrong.login.json.error, 'Wrong username or password.', 'a wrong password says nothing of the account');
  // Admin stops the agency (Ended on Partners) while the owner is logged in.
  assert.strictEqual((await admin('POST', `/api/agents/${agent.id}/end`, {})).status, 200);
  const api = await ag('GET', '/api/today');
  assert.strictEqual(api.status, 401);
  assert.strictEqual(api.json.closed, true);
  assert.match(api.json.error, /^NIEC has stopped working with your agency for now, so this login is closed\. Your students stay with NIEC\./);
  assert.strictEqual(api.headers.get('x-login-closed'), 'agent');
  const page = await ag('GET', '/today', undefined, undefined, { accept: 'text/html' });
  assert.strictEqual(page.status, 302);
  assert.strictEqual(page.headers.get('location'), '/login?closed=agent');
  const save = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Stop', 'LAST NAME': 'Madeup', EMAIL: 'stop.r5@example.com' } });
  assert.strictEqual(save.status, 401);
  const relog = await client('agentowner', PASSWORD, 401);
  assert.match(relog.login.json.error, /^NIEC has stopped working with your agency/);
  // Its students stay with NIEC, unchanged.
  const data = (await admin('GET', '/api/data')).json;
  const row = data.sheets.flatMap((sh) => sh.rows).find((r) => r._id === mine._id);
  assert.ok(row && row[RP] === agent.name, 'the agent\'s student is still on All Students for Admin');
  assert.match(read('shared/login.html'), /get\('closed'\) === 'agent'\) showError\('NIEC has stopped working with your agency/);
  assert.match(read('shared/session.js'), /res\.headers\.get\('x-login-closed'\) === 'agent'/);
});

test('round 5, 4: a student already in the portal: the agent\'s own is named; anyone else\'s never; NIEC is told once', { timeout: 120000 }, async (t) => {
  const { other, mine, theirs, office, client } = await demoServer(t);
  const ag = await client('agentowner');
  const admin = await client('owner');
  const count = async () => (await admin('GET', '/api/data')).json.sheets.reduce((n, sh) => n + sh.rows.length, 0);
  const before = await count();
  const own = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Again', 'LAST NAME': 'Madeup', EMAIL: mine.EMAIL } });
  assert.strictEqual(own.status, 409);
  assert.match(own.json.error, new RegExp(`^${mine['FIRST NAME']} .*is already one of your students`));
  assert.strictEqual(own.json.own, mine._id);
  for (const twin of [theirs, office]) {
    for (let i = 0; i < 2; i += 1) {
      const r = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Twin', 'LAST NAME': 'Madeup', EMAIL: twin.EMAIL } });
      assert.strictEqual(r.status, 409);
      assert.match(r.json.error, /^NIEC already has a student with this email or phone number, so the student was not added\. NIEC has been told/);
      assert.ok(!r.text.includes(twin['FIRST NAME']) && !r.text.includes(twin._id), 'nothing of the other student');
    }
    const tasks = (await admin('GET', `/api/cards/${twin._id}`)).json.card.tasks.filter((x) => /^An agent tried to add this student again:/.test(x.text));
    assert.strictEqual(tasks.length, 1, 'one task, not one per try');
    assert.strictEqual(tasks[0].team, 'head', 'to Admin while Business Development is off');
    assert.strictEqual(tasks[0].by, 'Student Recruit 360 (automatic)', 'given by Student Recruit 360, so no agent sees it as its own');
    assert.match(tasks[0].text, /Twin Madeup with the same email/);
  }
  assert.strictEqual(await count(), before, 'nothing added, nothing merged');
  // The other agent never sees the task on its own student.
  const oth = await client('otheragent');
  const seen = (await oth('GET', `/api/cards/${theirs._id}`)).json.card.tasks;
  assert.ok(!seen.some((x) => /tried to add/.test(x.text)), JSON.stringify(seen));
  assert.ok(!(await oth('GET', '/api/tasks')).text.includes('tried to add'));
  assert.ok(!(await ag('GET', '/api/tasks')).text.includes('tried to add'));
  assert.ok(other);
});

test('round 5, 5: a withdrawn, refused or visa-received student says where it stands and is not asked for', { timeout: 120000 }, async (t) => {
  const { gone, refused, pci, working, client } = await demoServer(t);
  const ag = await client('agentowner');
  for (const [row, words] of [[gone, /withdrawn/], [refused, /visa was refused/], [pci, /pre-CAS interview was not passed/]]) {
    const c = (await ag('GET', `/api/cards/${row._id}`)).json;
    assert.match(c.agentSteps.ended, words);
    assert.strictEqual(c.student.row['PAYMENT DATE'], undefined, 'never a payment day');
    assert.strictEqual(c.student.row['VISA REFUSED DATE'], undefined, 'never a visa day');
    const r = await ag('POST', `/api/agent/students/${row._id}/apply`, { options: ['x'], confirmed: true });
    assert.strictEqual(r.status, 409);
    assert.match(r.json.error, words);
  }
  assert.strictEqual((await ag('GET', `/api/cards/${working._id}`)).json.agentSteps.ended, '');
  assert.match(read('student-details/student-page.js'), /if \(st\.ended\) \{\s*box2\.classList\.add\('is-ended'\);\s*const p = el\('p', 'sc-agent-ended', st\.ended\);[\s\S]{0,260}box2\.append\(p\);\s*return box2;\s*\}/);
});

test('round 5, 6: a payment request without the visa, with 0 or letters, or a non-PDF invoice is refused with a clear message', { timeout: 120000 }, async (t) => {
  const { working, client } = await demoServer(t);
  const ag = await client('agentowner');
  const ask = (q, body) => ag('POST', `/api/agent/payment-requests?${new URLSearchParams(q)}`, undefined, body || Buffer.alloc(0));
  const noVisa = await ask({ amount: '100', currency: 'GBP', student: working._id });
  assert.strictEqual(noVisa.status, 400);
  assert.strictEqual(noVisa.json.error, "NIEC has not saved this student's visa yet. You can ask for a payment once it is saved.");
  for (const amount of ['0', '12a', '', '-5']) {
    const r = await ask({ amount, currency: 'GBP', student: working._id });
    assert.strictEqual(r.status, 400, amount);
    assert.match(r.json.error, /Write the amount as a number above 0/);
  }
  const notPdf = await ask({ amount: '100', currency: 'GBP', student: 'row-r5-visa', name: 'invoice.pdf' }, Buffer.from('just words, not a PDF'));
  assert.strictEqual(notPdf.status, 400);
  assert.strictEqual(notPdf.json.error, 'The invoice needs to be a PDF.');
  const notMine = await ask({ amount: '100', currency: 'GBP', student: 'row-not-mine' });
  assert.match(notMine.json.error, /^Choose the student the payment is for/);
});

test('round 5, 7: plain words after the login ended, one save on a double press, no red Defer row for an agent, no dashes', () => {
  const acc = read('shared/accounts.js');
  assert.match(acc, /'Not saved: you are logged out\. Please log in again \(reload the page\), then try once more\.'/);
  const page = read('student-details/agent-page.js');
  assert.match(page, /if \(saveBtn\.disabled\) return;/);
  assert.match(page, /saveBtn\.disabled = true;/);
  assert.match(page, /finally \{ saveBtn\.disabled = false; \}/);
  assert.match(read('student-details/app.js'), /val === 'Defer' && !agentOwn\(\) && !getDeferTargetSheet\(\)/);
  for (const f of ['student-details/agent-shared.js', 'student-details/agent-waiting.js', 'student-details/agent-waiting.css', 'student-details/agent-page.js', 'student-details/agent-sic.js', 'student-details/agent-portal.css', 'shared/session.js', 'test/agent-round5.test.js']) {
    assert.ok(!DASHES.test(read(f)), `${f} has no en or em dash`);
  }
});
