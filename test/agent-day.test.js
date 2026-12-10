// A working day in the agent portal (the agent day review, 10 Dec 2026): every fault found while working as the agent's owner, a team
// member, Admin, the Manager and the Application Team in the demo, each with the check that fails without its fix.
//   1. A request the agent made reads in its own words on Today, the student's page and the bell, not in the lines written for NIEC
//      ("Request from the agent ...:", "Please check the details and pass the student on ..."); the task on the card is unchanged.
//   2. A payment request (the owner's, answer 81.4) never shows among the requests of Today, a student's page or the bell, which a team
//      member reads (a member saw the amounts there); the owner reads it on Commission.
//   3. "NIEC already has this student" names no Business Development (switched off, answer 76.7).
//   4. The demo's agent students name, on the card, the agent their row was received through.
//   5. The pages: a member's Commission and My team say whose they are (no refused call, no console error); a link in an empty line is
//      green; "Visa received" for a saved Visa Received Date; Add student names the intake; a Documents task opens the documents;
//      the request box closes with Esc; Admin's registration refusal asks the reason and a confirmation first, an approval refreshes the
//      list of agents; a refused payment request asks its note first, and Paid reminds that the payment is entered under Payments made.
// Made-up students and accounts only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const SD = path.join(ROOT, 'student-details');
const RP = 'RECEIVING PARTNER';
const S = 'APPLICATION STATUS';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const read = (f) => fs.readFileSync(path.join(SD, f), 'utf8');

async function demoServer(t) {
  const root = tempDir('niec-agent-day-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  // The visa of one of the agent's students, for a payment request.
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  const mine = sheet.rows.filter((r) => r[RP] === agent.name);
  const visa = mine[0];
  Object.assign(visa, { [S]: 'Visa Issued', 'VISA RECEIVED DATE': '2026-11-20' });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  write('users.json', { users: [person('owner', 'admin', []), person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true }), person('agentmember', 'agent', [], { agent: agent.id, agentOwner: false })] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: SD, stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: 'off', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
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
      let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in`);
    return call;
  };
  return { agent, visa, mine, client };
}

test('agent day: requests read in the agent\'s own words, and a payment request stays on Commission', async (t) => {
  const { agent, visa, mine, client } = await demoServer(t);
  const owner = await client('agentowner');
  const member = await client('agentmember');
  const admin = await client('owner');
  const other = mine.find((r) => r !== visa);
  // 1. A request in the agent's own words.
  const words = 'Please send the offer letter (agent day test).';
  assert.strictEqual((await owner('POST', `/api/agent/students/${other._id}/request`, { text: words })).status, 200);
  const day = (await owner('GET', '/api/agent/today')).json;
  const mineNow = day.open.find((x) => x.text.includes('agent day test'));
  assert.ok(mineNow, 'the request shows on Today');
  assert.strictEqual(mineNow.text, words, 'Today shows the agent\'s own words');
  const page = (await owner('GET', `/api/agent/students/${other._id}`)).json.student;
  assert.strictEqual(page.requests.find((x) => x.text.includes('agent day test')).text, words, 'the student\'s page too');
  // The task on the card still tells NIEC who asked.
  const card = (await admin('GET', `/api/cards/${other._id}`)).json;
  const task = (card.card || card).tasks.find((x) => String(x.text).includes('agent day test'));
  assert.ok(task && task.text.startsWith(`Request from the agent ${agent.name}: `), 'the card keeps NIEC\'s words');
  // A new student: "New student: ...", "The course you chose", no instruction for NIEC's teams.
  const add = await owner('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Daytest', 'LAST NAME': 'Student', EMAIL: 'daytest.student@example.com', 'UNIVERSITY NAME': 'University of West London', 'COURSE NAME': 'MSc Data Science' }, intake: 'January 2027', note: 'Wants London' });
  assert.strictEqual(add.status, 200, add.text);
  const added = (await owner('GET', '/api/agent/today')).json.open.find((x) => x.studentId === add.json.id);
  assert.ok(added.text.startsWith('New student: Daytest Student.'), added.text);
  assert.ok(added.text.includes('The course you chose: MSc Data Science at University of West London'), added.text);
  assert.ok(added.text.includes('You wrote: Wants London'), added.text);
  assert.ok(!/Please check the details|pass the student on|from the agent/.test(added.text), added.text);
  // 2. A payment request: on Commission for the owner, nowhere among the requests a member reads.
  const pay = await owner('POST', `/api/agent/payment-requests?${new URLSearchParams({ amount: '777', currency: 'GBP', student: visa._id, note: 'agent day pay' })}`, undefined, Buffer.alloc(0));
  assert.strictEqual(pay.status, 200, pay.text);
  for (const [who, call] of [['the owner', owner], ['a member', member]]) {
    const t2 = (await call('GET', '/api/agent/today')).json;
    assert.ok(![...t2.open, ...t2.done].some((x) => /Payment request|777/.test(x.text)), `${who}: no payment request on Today`);
    const s2 = (await call('GET', `/api/agent/students/${visa._id}`)).json.student;
    assert.ok(!s2.requests.some((x) => /Payment request|777/.test(x.text)), `${who}: none on the student's page`);
    const n2 = (await call('GET', '/api/agent/news')).json;
    assert.ok(!n2.events.some((x) => /777/.test(x.text)), `${who}: none in the bell`);
  }
  assert.ok((await owner('GET', '/api/agent/earnings')).json.requests.some((r) => r.amount === 777), 'the owner reads it on Commission');
  // 3. A student NIEC already has: no Business Development (switched off) in the answer.
  const again = await owner('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Daytest', 'LAST NAME': 'Again', EMAIL: 'daytest.student@example.com' } });
  assert.strictEqual(again.status, 409);
  assert.ok(!/Business Development/.test(again.json.error), again.json.error);
  assert.ok(/contact at NIEC/.test(again.json.error), again.json.error);
});

test('agent day: the demo names, on each agent student\'s card, the agent its row was received through', () => {
  const demo = buildDemo({ today: today() });
  const names = new Set(demo.agents.map((a) => a.name));
  let checked = 0;
  demo.workbook.sheets.forEach((s) => s.rows.forEach((r) => {
    const c = demo.cards[r._id];
    if (!names.has(r[RP]) || !c || !c.profile || !c.profile.sourceDetail || r['STUDENT SOURCE'] !== 'Agent') return;
    checked += 1;
    assert.strictEqual(c.profile.sourceDetail, r[RP], `${r['FIRST NAME']} ${r['LAST NAME']}`);
  }));
  assert.ok(checked > 5, `checked ${checked}`);
});

test('agent day: the pages\' faults stay fixed', () => {
  const page = read('agent-page.js');
  // A member's Commission and My team: said on the page, before any call the server would refuse.
  assert.match(page, /const OWNER_ONLY = \{ commission: .*team: /);
  assert.match(page, /if \(OWNER_ONLY\[PAGE\] && !me\.owner\) \{ failPage\(OWNER_ONLY\[PAGE\]\); return null; \}/);
  // A page that failed keeps its title and a way back.
  assert.match(page, /const fail = \(e\) => failPage\(e\.message\);/);
  assert.match(page, /Back to All Students/);
  // "Visa received" is the saved Visa Received Date, on the student's steps and Today's list.
  assert.ok(!/\['Visa issued', st\.visa\]/.test(page) && /\['Visa received', st\.visa\]/.test(page));
  assert.ok(/stu\(x, 'Visa received'\)/.test(page));
  // Add student names the intake the student is added to.
  assert.match(page, /addStudentWindow\(d\.current\)/);
  assert.match(page, /to \$\{current \? esc\(current\) : 'the newest intake'\}/);
  // A Documents task opens the student's documents; the request box closes with Esc.
  assert.match(page, /n\.kind === 'Documents' \? `<a class="ag-btn ag-plain ag-small" href="[^"]*#agDocs">Upload documents<\/a>`/);
  assert.match(page, /getElementById\('agReqText'\)\.addEventListener\('keydown', \(e\) => \{ if \(e\.key === 'Escape'\)/);
  // A link in an empty line is the canvas green.
  const css = read('agent-portal.css');
  assert.match(css, /\.ag-empty a, #agp#agp#agp#agp#agp#agp \.ag-fail a:not\(\.ag-btn\) \{ color: #14532d !important;/);
  // Admin: a refusal asks the reason and a confirmation before the server is called; an approval refreshes the list of agents.
  const box = read('agent-requests-box.js');
  const refuse = box.slice(box.indexOf("el.querySelector('[data-act=\"refuse\"]')"));
  assert.ok(refuse.indexOf('Write why it is refused first') > 0 && refuse.indexOf('Refuse this registration?') > 0, 'asked first');
  assert.ok(refuse.indexOf('Write why it is refused first') < refuse.indexOf("api(`/api/agent-requests/${id}/refuse`"), 'before the call');
  assert.ok(refuse.indexOf('Refuse this registration?') < refuse.indexOf("api(`/api/agent-requests/${id}/refuse`"), 'confirmed before the call');
  assert.match(box, /mount\(box, \{ onCount, onApproved \}\); onApproved\(\);/);
  assert.match(read('agent-admin.js'), /onApproved: \(\) => \{ if \(window\.PartnersList && window\.PartnersList\.reload\) window\.PartnersList\.reload\(\); \}/);
  assert.match(read('b2b-page.js'), /window\.PartnersList = \{ reload: \(\) => load\(\)\.catch\(\(\) => \{\}\) \};/);
  // Payments to the agent: Refused asks its note first; Paid reminds that the payment is entered under Payments made.
  const pay = read('agent-pay-admin.js');
  const answer = pay.slice(pay.indexOf("form.dataset.form === 'answer'"));
  assert.ok(answer.indexOf("v('status') === 'Refused' && !v('note')") > 0 && answer.indexOf("v('status') === 'Refused' && !v('note')") < answer.indexOf('send(form'), 'the note is asked first');
  assert.match(pay, /data-role="paidHint"/);
  // No em or en dash in what this review touched.
  for (const f of ['agent-page.js', 'agent-portal.css', 'agent-requests-box.js', 'agent-pay-admin.js', 'agent-admin.js']) assert.ok(!/[\u2013\u2014]/.test(read(f)), f);
});
