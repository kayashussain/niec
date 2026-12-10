// The agent portal after Study Info Centre's (the owner, 10 Dec 2026, CLAUDE.md answer 81):
//   1. The Commission download: built in the page from the owner's own rates (the commission answer is the owner's; members 403).
//   2. All Students' tabs by outcome and 3. the Applications view: /api/agent/applications, from saved data only, the agent's own students.
//   4. Your earnings and Payments to the agent: Admin and the Manager enter the amount earned and the payments, answer a payment request;
//      the agent's owner reads them and sends a request with an invoice; members, other agents and every other team are refused.
//   5. The student sign-up link: the owner switches it, members see it, Admin switches it off; the public page /apply/<token> makes the
//      agent's own student at Inquiry, says "Thank you" to a student NIEC already has, and keeps its limits.
// No partner, NIEC rate, share or other agent ever reaches an agent or the public page. Made-up students and accounts only.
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
const { outcomeOf, cleanPayments, amountOf } = require('../student-details/agent-sic');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const RP = 'RECEIVING PARTNER';
const UP = 'UNIVERSITY PARTNER';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const TOKEN = '5160000000000000000000a1';
const OTHER_TOKEN = '5160000000000000000000b2';

async function demoServer(t) {
  const root = tempDir('niec-agent-81-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  const other = demo.agents[1];
  // This test enters the payments itself; the link starts off.
  delete agent.agentPayments;
  agent.signupLink = { token: TOKEN, on: false, at: new Date().toISOString(), by: 'Hari Agent (demo)', recent: [] };
  // The other agent's link took 50 sign-ups today already.
  other.signupLink = { token: OTHER_TOKEN, on: true, at: new Date().toISOString(), by: 'Other', recent: Array.from({ length: 50 }, (x, i) => ({ id: `row-made${String(i).padStart(3, '0')}`, at: new Date().toISOString() })) };
  // Only the student this test gives the visa has one: the agent's other demo students' visa days are cleared.
  demo.workbook.sheets.forEach((s) => s.rows.forEach((r) => { if (r[RP] === agent.name) Object.assign(r, { 'VISA RECEIVED DATE': '', ...(r[S] === 'Visa Issued' ? { [S]: 'Visa Lodge' } : {}) }); }));
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  // Four students of the agent, one of each outcome, and one of the other agent's with the visa.
  const mineAll = sheet.rows.filter((r) => r[RP] === agent.name);
  const [visa, refused, withdrawn, active] = [0, 1, 2, 3].map((i) => mineAll[i] || null);
  assert.ok(visa && refused && withdrawn, 'the demo has three students of the agent in the newest intake');
  Object.assign(visa, { [S]: 'Visa Issued', 'VISA RECEIVED DATE': '2026-11-20', 'VISA REFUSED DATE': '', [UP]: 'Adventus', 'UNIVERSITY NAME': 'University of West London' });
  Object.assign(refused, { [S]: 'Visa Lodge', 'VISA RECEIVED DATE': '', 'VISA REFUSED DATE': '2026-11-25', [UP]: 'Adventus' });
  Object.assign(withdrawn, { [S]: 'Withdrawn', 'VISA RECEIVED DATE': '', 'VISA REFUSED DATE': '' });
  const theirs = sheet.rows.find((r) => r[RP] === other.name);
  Object.assign(theirs, { [S]: 'Visa Issued', 'VISA RECEIVED DATE': '2026-11-21' });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']), person('viewer', 'viewer', []),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true }), person('agentmember', 'agent', [], { agent: agent.id, agentOwner: false }),
    person('otheragent', 'agent', [], { agent: other.id, agentOwner: true })] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: 'off', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const call0 = async (cookie, method, url, body, raw, headers = {}) => {
    const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...(cookie.value ? { cookie: cookie.value } : {}), ...headers }, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
    const set = res.headers.get('set-cookie');
    if (set) cookie.value = set.split(';')[0];
    const buf = Buffer.from(await res.arrayBuffer());
    const text = buf.toString('utf8');
    let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: res.status, json, text, buf, headers: res.headers };
  };
  const client = async (username) => {
    const cookie = { value: '' };
    const call = (method, url, body, raw, headers) => call0(cookie, method, url, body, raw, headers);
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in`);
    return call;
  };
  const pub = (method, url, body, ip = '10.0.0.1') => call0({ value: '' }, method, url, body, undefined, { 'x-forwarded-for': ip });
  const activity = () => fs.readFileSync(path.join(dir, 'activity.jsonl'), 'utf8');
  return { dir, agent, other, visa, refused, withdrawn, active, theirs, client, pub, activity };
}

const nothingOfNiec = (label, r) => {
  const t = r.text || JSON.stringify(r.json);
  assert.ok(!/Adventus|Awarded|UNIVERSITY PARTNER|universityPartner|commissionShare|"share"/i.test(t), `${label}: no partner, NIEC rate or share reaches the agent`);
};

test('answer 81: the outcome of a student is read from saved data only', () => {
  assert.deepStrictEqual(outcomeOf({ [S]: 'Visa Issued', 'VISA RECEIVED DATE': '2026-11-20' }), { active: true, visa: true, refused: false, withdrawn: false });
  assert.deepStrictEqual(outcomeOf({ [S]: 'Visa Lodge', 'VISA REFUSED DATE': '2026-11-25' }), { active: false, visa: false, refused: true, withdrawn: false });
  assert.strictEqual(outcomeOf({ [S]: 'PCI Failed' }).refused, true);
  assert.strictEqual(outcomeOf({ [S]: 'Visa Rejected' }).refused, true);
  assert.deepStrictEqual(outcomeOf({ [S]: 'Withdrawn' }), { active: false, visa: false, refused: false, withdrawn: true });
  // A stage is not an event (decision 2): Visa Issued with no saved day is not "Visa received".
  assert.strictEqual(outcomeOf({ [S]: 'Visa Issued' }).visa, false);
  assert.strictEqual(outcomeOf({ [S]: 'Inquiry', 'VISA RECEIVED DATE': 'pending' }).visa, false);
  // Amounts: above 0, at most two decimals ("1400o" refused, as on Incentive).
  assert.strictEqual(amountOf('1,250.50'), 1250.5);
  for (const bad of ['1400o', '0', '-5', '1.234', '', null]) assert.strictEqual(amountOf(bad), null, String(bad));
  // A stored record is cleaned as it is read: anything not shaped right is left out.
  const c = cleanPayments({ earned: [{ studentId: 'row-1', amount: 10, currency: 'EUR' }, { studentId: 'row-2', amount: 20, currency: 'GBP' }], paid: [{ id: 'nothex', date: '2026-12-01', amount: 5, currency: 'GBP' }], requests: 'x' });
  assert.deepStrictEqual(c.earned.map((e) => e.studentId), ['row-2']);
  assert.deepStrictEqual([c.paid.length, c.requests.length], [0, 0]);
});

test('answer 81.2 and 81.3: tabs by outcome and the Applications view, for the agent\'s own students only', async (t) => {
  const { visa, refused, withdrawn, theirs, client } = await demoServer(t);
  const owner = await client('agentowner');
  const member = await client('agentmember');
  const r = await owner('GET', '/api/agent/applications');
  assert.strictEqual(r.status, 200, r.text);
  nothingOfNiec('applications', r);
  assert.strictEqual(r.json.outcomes[visa._id].visa, true);
  assert.strictEqual(r.json.outcomes[visa._id].active, true);
  assert.strictEqual(r.json.outcomes[refused._id].refused, true);
  assert.strictEqual(r.json.outcomes[refused._id].active, false);
  assert.strictEqual(r.json.outcomes[withdrawn._id].withdrawn, true);
  assert.ok(!(theirs._id in r.json.outcomes), 'another agent\'s student is never sent');
  assert.ok(r.json.counts.visa >= 1 && r.json.counts.refused >= 1 && r.json.counts.withdrawn >= 1);
  assert.ok(r.json.applications.every((a) => a.studentId in r.json.outcomes), 'every application is of the agent\'s own students');
  assert.ok(r.json.applications.every((a) => !('partner' in a) && !('universityPartner' in a)));
  // A team member sees the same lists.
  assert.strictEqual((await member('GET', '/api/agent/applications')).status, 200);
  // Not an agent: refused; the other agent sees only its own.
  const asha = await client('asha');
  assert.strictEqual((await asha('GET', '/api/agent/applications')).status, 403);
  const otherAgent = await client('otheragent');
  const o = await otherAgent('GET', '/api/agent/applications');
  assert.ok(!(visa._id in o.json.outcomes) && theirs._id in o.json.outcomes);
  // The pages: the tabs, the switch and the download are in the agent's page scripts; the download has the agent's rate only.
  const page = await owner('GET', '/agent-page.js');
  assert.match(page.text, /'Visa received'/);
  assert.match(page.text, /data-mode="applications"/);
  const sic = await owner('GET', '/agent-sic-page.js');
  assert.match(sic.text, /header: 'Your commission'/);
  assert.ok(!/commissionShare|d\.share/.test(sic.text), 'the download never reads the share');
  // The commission the download is built from is the owner's: a member is refused.
  assert.strictEqual((await member('GET', '/api/agent/commission')).status, 403);
});

test('answer 81.4: Your earnings and Payments to the agent', async (t) => {
  const { agent, other, visa, refused, theirs, client, activity, dir } = await demoServer(t);
  const admin = await client('owner');
  const chief = await client('chief');
  const owner = await client('agentowner');
  const member = await client('agentmember');
  const base = `/api/agents/${agent.id}/payments`;
  // Every NIEC team but Admin and the Manager is refused; an agent is answered 404 (its gate).
  for (const who of ['asha', 'bikram', 'sunita', 'chitwan', 'viewer']) {
    const c = await client(who);
    assert.strictEqual((await c('GET', base)).status, 403, `${who} reads no payments`);
    assert.strictEqual((await c('POST', `${base}/paid`, { date: today(), amount: 10, currency: 'GBP' })).status, 403, `${who} writes no payment`);
    assert.strictEqual((await c('POST', `/api/agents/${agent.id}/signup-link`, { on: false })).status, 403, `${who} switches no link`);
  }
  assert.strictEqual((await owner('GET', base)).status, 404);
  // Nothing entered yet: the student with the visa is listed with no amount.
  let e = await owner('GET', '/api/agent/earnings');
  assert.strictEqual(e.status, 200, e.text);
  nothingOfNiec('earnings', e);
  assert.deepStrictEqual(e.json.students.map((s) => s.id), [visa._id], 'only the agent\'s own students with a saved Visa Received Date');
  assert.strictEqual(e.json.students[0].amount, null);
  assert.match(e.json.students[0].rate, /12% of the tuition fee/, 'the agent\'s own rate (its share of NIEC\'s)');
  assert.ok(!/15%/.test(e.json.students[0].rate), 'never NIEC\'s own rate');
  assert.ok(!/;/.test(e.json.students[0].rate), `the student's own level only, not every level: ${e.json.students[0].rate}`);
  assert.strictEqual((await member('GET', '/api/agent/earnings')).status, 403, 'members never see the money');
  // Admin enters the amount earned (GBP) and a payment (NPR); the Manager may too.
  assert.strictEqual((await admin('POST', `${base}/earned`, { studentId: refused._id, amount: 100, currency: 'GBP' })).status, 400, 'only a student with the visa');
  assert.strictEqual((await admin('POST', `${base}/earned`, { studentId: theirs._id, amount: 100, currency: 'GBP' })).status, 400, 'never another agent\'s student');
  assert.strictEqual((await admin('POST', `${base}/earned`, { studentId: visa._id, amount: '1400o', currency: 'GBP' })).status, 400);
  assert.strictEqual((await admin('POST', `${base}/earned`, { studentId: visa._id, amount: 100, currency: 'EUR' })).status, 400);
  let a = await admin('POST', `${base}/earned`, { studentId: visa._id, amount: '1,200', currency: 'GBP' });
  assert.strictEqual(a.status, 200, a.text);
  a = await chief('POST', `${base}/paid`, { date: '2026-12-01', amount: 50000, currency: 'NPR', studentId: visa._id, note: 'Bank transfer' });
  assert.strictEqual(a.status, 200, a.text);
  assert.strictEqual((await admin('POST', `${base}/paid`, { date: '2999-01-01', amount: 5, currency: 'GBP' })).status, 400, 'not a day to come');
  assert.strictEqual((await admin('POST', `${base}/paid`, { date: today(), amount: 5, currency: 'GBP', studentId: theirs._id })).status, 400);
  e = await owner('GET', '/api/agent/earnings');
  assert.strictEqual(e.json.students[0].amount, 1200);
  assert.deepStrictEqual(e.json.balance, { GBP: { earned: 1200, paid: 0, balance: 1200 }, NPR: { earned: 0, paid: 50000, balance: -50000 } });
  assert.strictEqual(e.json.paid[0].student, `${visa['FIRST NAME']} ${visa['LAST NAME']}`.trim());
  assert.ok(!('by' in e.json.paid[0]), 'who at NIEC entered it is Admin\'s to see');
  // A payment request with an invoice (owner only, a PDF of 5 MB or less, for a student with the visa).
  const q = (o) => new URLSearchParams(o).toString();
  assert.strictEqual((await member('POST', `/api/agent/payment-requests?${q({ amount: 100, currency: 'GBP', student: visa._id })}`, undefined, PDF)).status, 403);
  assert.strictEqual((await owner('POST', `/api/agent/payment-requests?${q({ amount: 100, currency: 'GBP', student: refused._id })}`, undefined, PDF)).status, 400, 'a student with the visa only');
  assert.strictEqual((await owner('POST', `/api/agent/payment-requests?${q({ amount: 100, currency: 'GBP', student: visa._id })}`, undefined, Buffer.from('not a pdf at all'))).status, 400, 'a PDF only');
  assert.strictEqual((await owner('POST', `/api/agent/payment-requests?${q({ amount: 100, currency: 'GBP', student: visa._id })}`, undefined, Buffer.alloc(5 * 1024 * 1024 + 10, 0x25))).status, 413, '5 MB at most');
  let p = await owner('POST', `/api/agent/payment-requests?${q({ amount: '600.50', currency: 'GBP', student: visa._id, note: 'Half now, please', name: 'INV-7.pdf' })}`, undefined, PDF);
  assert.strictEqual(p.status, 200, p.text);
  const rq = p.json.earnings.requests[0];
  assert.deepStrictEqual([rq.amount, rq.status, rq.invoice.name], [600.5, 'Waiting', 'INV-7.pdf']);
  // The invoice: the owner and Admin download it; a member and another agent cannot.
  assert.ok((await owner('GET', `/api/agent/payment-requests/${rq.id}/invoice`)).buf.equals(PDF));
  assert.strictEqual((await member('GET', `/api/agent/payment-requests/${rq.id}/invoice`)).status, 403);
  const otherAgent = await client('otheragent');
  assert.strictEqual((await otherAgent('GET', `/api/agent/payment-requests/${rq.id}/invoice`)).status, 404);
  const inv = await admin('GET', `${base}/requests/${rq.id}/invoice`);
  assert.strictEqual(inv.status, 200);
  assert.ok(inv.buf.equals(PDF));
  // A task to Admin (the Head of Recruitment while Business Development is off) on the student's card.
  const card = await admin('GET', `/api/cards/${visa._id}`);
  assert.ok(card.json.card.tasks.some((x) => x.team === 'head' && /Payment request from the agent/.test(x.text) && !x.done), JSON.stringify(card.json.card.tasks.map((x) => [x.team, x.text])));
  // Admin answers: Refused needs a note; Paid with a note; the agent reads it, never who at NIEC decided.
  const one = `${base}/requests/${rq.id}`;
  assert.strictEqual((await admin('POST', one, { status: 'Refused' })).status, 400);
  assert.strictEqual((await admin('POST', one, { status: 'Lost' })).status, 400);
  assert.strictEqual((await admin('POST', one, { status: 'Paid', note: 'Paid on 9 Dec' })).status, 200);
  e = await owner('GET', '/api/agent/earnings');
  assert.deepStrictEqual([e.json.requests[0].status, e.json.requests[0].answer, e.json.requests[0].decidedBy], ['Paid', 'Paid on 9 Dec', 'NIEC']);
  nothingOfNiec('earnings after', e);
  // Removing a payment; an edit of the agent's details keeps every payment and the link.
  const pid = (await admin('GET', base)).json.paid[0].id;
  assert.strictEqual((await admin('POST', `${base}/paid/${pid}/delete`, {})).status, 200);
  const whole = await admin('GET', `/api/agents/${agent.id}`);
  assert.strictEqual(whole.status, 200);
  const saved = await admin('POST', `/api/agents/${agent.id}`, { ...whole.json, notes: 'Edited in the test' });
  assert.strictEqual(saved.status, 200, saved.text);
  const after = await admin('GET', base);
  assert.strictEqual(after.json.students[0].amount, 1200, 'the amount earned is kept when the agent is edited');
  assert.strictEqual(after.json.requests.length, 1);
  assert.ok(after.json.signupLink, 'the link is kept');
  const stored = JSON.parse(fs.readFileSync(path.join(dir, 'agents.json'), 'utf8')).universities.find((x) => x.id === agent.id);
  assert.ok(stored.agentPayments && stored.agentPayments.earned.length === 1, 'kept on the agent\'s card in agents.json');
  // The other agent's money is its own.
  const oe = await otherAgent('GET', '/api/agent/earnings');
  assert.ok(oe.json.students.every((s) => s.id !== visa._id) && !oe.json.requests.length);
  void other;
  // Every change and the request are in Activity.
  const log = activity();
  for (const words of ['amount earned by the agent', 'payment to the agent of Rs 50,000', 'asked NIEC for a payment of £600.5', 'marked Paid', 'removed the payment to the agent']) assert.ok(log.includes(words), words);
});

test('answer 81.5: the student sign-up link and its public page', async (t) => {
  const { agent, client, pub, activity, dir } = await demoServer(t);
  const owner = await client('agentowner');
  const member = await client('agentmember');
  const admin = await client('owner');
  const url = `/api/apply/${TOKEN}`;
  // Off: the public page says closed and names nobody; an unknown link reads the same.
  assert.deepStrictEqual((await pub('GET', url)).json, { closed: true });
  assert.deepStrictEqual((await pub('GET', '/api/apply/000000000000000000000000')).json, { closed: true });
  assert.strictEqual((await pub('GET', `/apply/${TOKEN}`)).status, 200, 'the page itself has no login');
  // A member sees and copies the link but cannot switch it; the owner switches it on.
  const ml = await member('GET', '/api/agent/signup-link');
  assert.deepStrictEqual([ml.json.url, ml.json.on, ml.json.owner], [`/apply/${TOKEN}`, false, false]);
  assert.strictEqual((await member('POST', '/api/agent/signup-link', { on: true })).status, 403);
  assert.strictEqual((await owner('POST', '/api/agent/signup-link', { on: true })).json.on, true);
  const open = await pub('GET', url);
  assert.deepStrictEqual(Object.keys(open.json).sort(), ['agent', 'closed', 'intakes']);
  assert.strictEqual(open.json.agent, agent.name);
  assert.ok(!/Adventus|Awarded|share|commission/i.test(open.text));
  // 1: a real sign-up: the agent's own student at Inquiry, with a task to Admin and a line in What's new.
  const form = (first, extra = {}) => ({ first, last: 'Signup', email: `${first.toLowerCase()}.signup@example.com`, phone: `98000${String(first.length).padStart(5, '0')}`, intake: 'September 2027', course: 'Nursing', consent: true, ...extra });
  let r = await pub('POST', url, form('Anita'));
  assert.deepStrictEqual([r.status, r.json], [200, { ok: true }]);
  const list = (await owner('GET', '/api/agent/students')).json.students;
  const made = list.find((s) => s.name === 'Anita Signup');
  assert.ok(made, 'the student is the agent\'s own');
  assert.strictEqual(made.stage, 'Inquiry');
  const card = await admin('GET', `/api/cards/${made.id}`);
  assert.ok(card.json.card.tasks.some((x) => x.team === 'head' && /sign-up link: Anita Signup/.test(x.text)));
  const news = await member('GET', '/api/agent/signups');
  assert.ok(news.json.events.some((x) => x.studentId === made.id && /sign-up link/.test(x.text)), 'in What\'s new, for the team too');
  const sheet = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8')).sheets.flatMap((s) => s.rows).find((x) => x._id === made.id);
  assert.deepStrictEqual([sheet['STUDENT SOURCE'], sheet[RP]], ['Agent', agent.name]);
  // 2: the same student again: "Thank you", nothing added, nothing said.
  r = await pub('POST', url, form('Anita'));
  assert.deepStrictEqual([r.status, r.json], [200, { ok: true }]);
  assert.strictEqual((await owner('GET', '/api/agent/students')).json.students.filter((s) => s.name === 'Anita Signup').length, 1);
  assert.ok(activity().includes('matched a student already in Student Recruit 360'));
  // 3: the hidden box filled (a program): answered as sent, nothing kept. 4: no consent: refused.
  r = await pub('POST', url, form('Robot', { website: 'http://spam.example' }));
  assert.strictEqual(r.status, 200);
  assert.ok(!(await owner('GET', '/api/agent/students')).json.students.some((s) => s.name === 'Robot Signup'));
  r = await pub('POST', url, form('Nocons', { consent: false }));
  assert.strictEqual(r.status, 400);
  // 5 is the last allowed from one connection today; the sixth is refused.
  assert.strictEqual((await pub('POST', url, form('Binita'))).status, 200);
  assert.strictEqual((await pub('POST', url, form('Chandra'))).status, 429);
  // Another connection still signs up; the other agent's link took its 50 today and refuses the 51st.
  assert.strictEqual((await pub('POST', url, form('Dipa'), '10.0.0.2')).status, 200);
  assert.strictEqual((await pub('POST', `/api/apply/${OTHER_TOKEN}`, form('Eklal'), '10.0.0.3')).status, 429);
  // Admin and the Manager switch any agent's link off; the page is closed.
  assert.strictEqual((await admin('POST', `/api/agents/${agent.id}/signup-link`, { on: false })).status, 200);
  assert.deepStrictEqual((await pub('GET', url)).json, { closed: true });
  const closed = await pub('POST', url, form('Fulmaya'), '10.0.0.4');
  assert.deepStrictEqual([closed.status, closed.json.closed], [410, true]);
  assert.strictEqual((await owner('GET', '/api/agent/signup-link')).json.on, false);
  const log = activity();
  assert.ok(log.includes('switched the student sign-up link on') && log.includes('student sign-up link switched off') && log.includes('signed up through'));
});
