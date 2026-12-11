// Agent portal round 6 (AGENT-PORTAL-RESEARCH.md section 2, ideas 7 and 1), built from saved data only:
//   1. Closing soon on the agent's Today and Dashboard: the apply-by dates Universities already knows for the agent's own students'
//      waiting courses (shortlisted, not yet submitted: round 12), for the intake each student is in, within the next 21 days, soonest
//      first. Past dates, dates further away and unknown dates are not shown; nothing when there is nothing.
//   2. Your earnings as one statement with a status per student (Expected, Confirmed by NIEC, Requested, Paid, Refused), the newest
//      request on the row and the totals per currency (Confirmed, Requested, Paid, Balance). The owner only; members and every NIEC team
//      are refused. Never NIEC's rate, the partner or the share.
// Made-up students and accounts only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const { clean } = require('../student-details/facts');
const W = require('../student-details/intake-window');
const FactPresent = require('../student-details/fact-present');

const ROOT = path.join(__dirname, '..');
const PASSWORD = 'Made-Up-Password-2026';
const S = 'APPLICATION STATUS';
const RP = 'RECEIVING PARTNER';
const UP = 'UNIVERSITY PARTNER';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const day = (n) => { const t = new Date(); t.setUTCDate(t.getUTCDate() + n); return `${t.getUTCDate()} ${MON[t.getUTCMonth()]} ${t.getUTCFullYear()}`; };
const left = (text) => FactPresent.daysLeft(FactPresent.parseDate(text).date, new Date());
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

// Three made-up pages of the season worked now: a partner's page with course dates, a page of our own, one far away.
function pages() {
  const [s] = W.readParts(new Date());
  const partner = { ...clean({ name: 'University of Testland', profile: { own: false, courses: [
    { name: 'MSc Digital Marketing', level: 'Postgraduate', start: s.starts[0], deadline: day(8) },
    { name: 'BSc Nursing', level: 'Undergraduate', start: s.starts[0], deadline: day(-2) },
    { name: 'MBA Global', level: 'Postgraduate', start: s.starts[0] },
    { name: 'MSc Late Course', level: 'Postgraduate', start: s.starts[0], deadline: day(30) },
  ], deadlines: [`Application deadline ${day(15)}`] } }), id: 'f00000000001' };
  const own = { ...clean({ name: 'Own Test College', intakes: [{ name: s.starts[0], deadline: day(3) }] }), id: 'f00000000002' };
  const far = { ...clean({ name: 'Far Test University', intakes: [{ name: s.starts[0], deadline: day(40) }] }), id: 'f00000000003' };
  const none = { ...clean({ name: 'Dateless Test University', intakes: [{ name: s.starts[0], deadline: '' }] }), id: 'f00000000004' };
  return { s, sheet: `${MON[s.months[0]]} Intake ${s.year}`, list: [partner, own, far, none] };
}

test('round 6: Closing soon reads the apply-by dates Universities knows, within 21 days, soonest first', () => {
  const { closingSoon, WITHIN_DAYS } = require('../student-details/agent-closing');
  assert.strictEqual(WITHIN_DAYS, 21);
  const { sheet, list } = pages();
  const row = (id, first, stage, extra = {}) => ({ sheet: { name: sheet }, row: { _id: id, 'FIRST NAME': first, 'LAST NAME': 'Demo', [S]: stage, [UP]: 'Adventus', ...extra } });
  const rows = [
    row('r1', 'Maya', 'Application Stage'),
    row('r2', 'Ram', 'Inquiry', { 'UNIVERSITY NAME': 'Own Test College' }), // an older student's application on All Students only
    row('r3', 'Sita', 'Withdrawn'), // an ended journey is not chased
    { sheet: { name: 'Sept 2031' }, row: { _id: 'r4', 'FIRST NAME': 'Hari', [S]: 'Application Stage' } }, // an intake not read
    row('r5', 'Gita', 'Application Stage'),
    row('r6', 'Hira', 'Inquiry'), // shortlisted, not submitted: the page's date
  ];
  const cards = {
    r1: { options: [
      { university: 'University of Testland', course: 'MSc Digital Marketing' }, // its own date, in 8 days
      { university: 'University of Testland', course: 'BSc Nursing' }, // its own date has passed: not shown
      { university: 'University of Testland', course: 'MBA Global', applied: '2026-12-01' }, // submitted: its date is met, not shown (round 12)
      { university: 'University of Testland', course: 'MSc Late Course' }, // 30 days away: not shown
      { university: 'Far Test University', course: 'BA Far' }, // 40 days away: not shown
      { university: 'Dateless Test University', course: 'BA None' }, // no date known: not shown
      { university: 'Nowhere University', course: 'BA Unknown' }, // no page: not shown
    ] },
    r3: { options: [{ university: 'University of Testland', course: 'MSc Digital Marketing' }] },
    r4: { options: [{ university: 'University of Testland', course: 'MSc Digital Marketing' }] },
    r5: { options: [{ university: 'University of Testland', course: 'MSc Digital Marketing', applied: '2026-12-01', offer: '2026-12-05' }] }, // answered
    r6: { options: [{ university: 'University of Testland', course: 'MBA Global' }] },
  };
  const out = closingSoon({ rows, cardOf: (r) => cards[r._id], universities: list });
  assert.deepStrictEqual(out.map((x) => [x.student, x.university, x.course, x.days]), [
    ['Ram Demo', 'Own Test College', '', left(day(3))],
    ['Maya Demo', 'University of Testland', 'MSc Digital Marketing', left(day(8))],
    ['Hira Demo', 'University of Testland', 'MBA Global', left(day(15))],
  ]);
  out.forEach((x) => {
    assert.deepStrictEqual(Object.keys(x).sort(), ['applyBy', 'course', 'days', 'id', 'intake', 'student', 'university'], 'nothing else leaves: no partner, no payment');
    assert.match(x.applyBy, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(x.days >= 0 && x.days <= 21);
  });
  assert.deepStrictEqual(closingSoon({ rows: [], cardOf: () => null, universities: list }), [], 'nothing when there is nothing');
});

test('round 6: the Closing soon box draws one line per date and nothing when the list is empty', () => {
  const made = [];
  const node = (tag) => { const n = { tag, className: '', textContent: '', href: '', attrs: {}, kids: [], append(...k) { this.kids.push(...k); }, setAttribute(k, v) { this.attrs[k] = v; } }; made.push(n); return n; };
  const window = {};
  const document = { createElement: node, createTextNode: (t) => ({ tag: '#text', textContent: t, kids: [] }) };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'student-details', 'agent-waiting.js'), 'utf8'), { window, document, encodeURIComponent });
  assert.strictEqual(typeof window.AgentWaiting.closing, 'function');
  assert.strictEqual(window.AgentWaiting.closing([]), null);
  assert.strictEqual(window.AgentWaiting.closing(undefined), null);
  const textOf = (n) => (n.kids && n.kids.length ? n.kids.map(textOf).join('') : n.textContent || '');
  const box = window.AgentWaiting.closing([{ id: 'row-1', student: 'Maya Pandey', university: 'University of West London', course: 'MSc Digital Marketing', applyBy: '2026-12-18', days: 8 }, { id: 'row-2', student: 'Ram K', university: 'Own College', course: '', applyBy: '2026-12-10', days: 0 }]);
  assert.ok(box && /aw-closing/.test(box.className));
  const lines = made.filter((n) => n.className.split(' ').includes('aw-close'));
  assert.strictEqual(lines.length, 2);
  assert.strictEqual(textOf(lines[0]), 'University of West London, MSc Digital Marketing: apply by 18 Dec (8 days). Maya Pandey');
  assert.strictEqual(textOf(lines[1]), 'Own College: apply by 10 Dec (today). Ram K');
  assert.ok(made.some((n) => n.tag === 'a' && n.href === '/student?id=row-1'), 'the name opens the student card');
  // Today and the Dashboard draw it for an agent's login.
  assert.match(fs.readFileSync(path.join(ROOT, 'student-details', 'today-page.js'), 'utf8'), /AgentWaiting\.closing\(d\.closingSoon\)/);
  assert.match(fs.readFileSync(path.join(ROOT, 'student-details', 'my-dashboard-page.js'), 'utf8'), /AgentWaiting\.closing\(d\.closingSoon, \{ wide: true \}\)/);
});

test('round 6: Your earnings statement draws a status per student and the totals, never NIEC\'s figures', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'student-details', 'agent-sic-page.js'), 'utf8'), { window, document: {}, URLSearchParams, fetch: () => null });
  const html = window.AgentSic.earningsHtml({
    students: [
      { id: 'r1', name: 'Maya Demo', university: 'University of West London', intake: 'Jan Intake 2027', rate: '12% of the tuition fee', amount: null, currency: '', status: 'Expected', request: null },
      { id: 'r2', name: 'Ram Demo', university: 'University of Greenwich', intake: 'Jan Intake 2027', rate: '16% of the tuition fee', amount: 1200, currency: 'GBP', status: 'Refused', statusNote: 'Invoice name wrong', request: { id: 'abcabcabcabc', amount: 1200, currency: 'GBP', status: 'Refused', at: '2026-12-02T10:00:00Z', invoice: { name: 'a.pdf', size: 9 } } },
      { id: 'r3', name: 'Sita Demo', university: 'University of Greenwich', intake: 'Jan Intake 2027', rate: '16%', amount: 900, currency: 'GBP', status: 'Paid', request: null },
    ],
    paid: [], requests: [], totals: { GBP: { confirmed: 2100, requested: 0, paid: 900, balance: 1200 } }, balance: {},
  });
  for (const words of ['Expected', 'Refused', 'NIEC: Invoice name wrong', 'Paid', 'Confirmed', 'Requested', 'Balance', '£1,200', '£2,100', '/api/agent/payment-requests/abcabcabcabc/invoice', 'Ask again', 'Not entered yet']) assert.ok(html.includes(words), words);
  assert.strictEqual((html.match(/class="ag-btn ag-plain ag-st-ask"/g) || []).length, 2, 'Request on the rows not paid or waiting');
  assert.ok(!/share|Adventus|NIEC's rate/i.test(html));
});

async function demoServer(t) {
  const root = tempDir('niec-agent-r6-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  delete agent.agentPayments;
  const { sheet: sheetName, list } = pages();
  // The agent's students: two with the visa (statuses), one in Application Stage with courses shortlisted (Closing soon).
  demo.workbook.sheets.forEach((s) => s.rows.forEach((r) => { if (r[RP] === agent.name) Object.assign(r, { 'VISA RECEIVED DATE': '', ...(r[S] === 'Visa Issued' ? { [S]: 'Visa Lodge' } : {}) }); }));
  const mine = demo.workbook.sheets.flatMap((s) => s.rows.filter((r) => r[RP] === agent.name));
  const [v1, v2, active] = mine;
  assert.ok(v1 && v2 && active, 'the demo has three students of the agent');
  Object.assign(v1, { [S]: 'Visa Issued', 'VISA RECEIVED DATE': '2026-11-20', [UP]: 'Adventus', 'UNIVERSITY NAME': 'University of West London' });
  Object.assign(v2, { [S]: 'Visa Issued', 'VISA RECEIVED DATE': '2026-11-22', [UP]: 'Adventus', 'UNIVERSITY NAME': 'University of West London' });
  Object.assign(active, { [S]: 'Application Stage', [UP]: 'Adventus', 'UNIVERSITY NAME': '', 'OFFER RECEIVED DATE': '' });
  // The active student is moved to the sheet of the season worked now, with two courses of the made-up partner page shortlisted.
  const from = demo.workbook.sheets.find((s) => s.rows.includes(active));
  let to = demo.workbook.sheets.find((s) => s.name === sheetName);
  if (!to) { to = { ...from, name: sheetName, rows: [] }; demo.workbook.sheets.push(to); }
  if (from !== to) { from.rows.splice(from.rows.indexOf(active), 1); to.rows.push(active); }
  demo.cards[active._id] = { ...(demo.cards[active._id] || { notes: [], tasks: [], messages: [], profile: {} }), options: [
    { id: 'c00000000001', university: 'University of Testland', course: 'MSc Digital Marketing', partner: 'Adventus' },
    { id: 'c00000000002', university: 'University of Testland', course: 'BSc Nursing', partner: 'Adventus' },
  ] };
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']), person('viewer', 'viewer', []),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true }), person('agentmember', 'agent', [], { agent: agent.id, agentOwner: false })] });
  seedDemoUniversities(dir, today());
  const ff = path.join(dir, 'fact-file.json');
  const facts = JSON.parse(fs.readFileSync(ff, 'utf8'));
  facts.universities.push(...list);
  fs.writeFileSync(ff, JSON.stringify(facts));
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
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
  return { agent, v1, v2, active, client };
}

test('round 6: the agent\'s Today and Dashboard carry Closing soon, its own students only, nothing of NIEC\'s', async (t) => {
  const { active, client } = await demoServer(t);
  for (const who of ['agentowner', 'agentmember']) {
    const c = await client(who);
    for (const url of ['/api/today', '/api/my-dashboard']) {
      const r = await c('GET', url);
      assert.strictEqual(r.status, 200, `${who} ${url}: ${r.text.slice(0, 200)}`);
      const soon = r.json.closingSoon;
      assert.ok(Array.isArray(soon), `${who} ${url} has Closing soon`);
      assert.deepStrictEqual(soon.map((x) => [x.id, x.university, x.course, x.days]), [[active._id, 'University of Testland', 'MSc Digital Marketing', left(day(8))]], `${who} ${url}`);
      assert.ok(!/Adventus|commissionShare|VISA RECEIVED|PAYMENT DATE/.test(JSON.stringify(soon)), 'no partner, no payment or visa day');
    }
  }
});

test('round 6: Your earnings statement, a status per student from saved data, the owner only', async (t) => {
  const { agent, v1, v2, client } = await demoServer(t);
  const admin = await client('owner');
  const owner = await client('agentowner');
  const member = await client('agentmember');
  // Members and every NIEC team are refused the statement.
  assert.strictEqual((await member('GET', '/api/agent/earnings')).status, 403);
  for (const who of ['owner', 'chief', 'asha', 'bikram', 'sunita', 'chitwan', 'viewer']) {
    const c = who === 'owner' ? admin : await client(who);
    assert.strictEqual((await c('GET', '/api/agent/earnings')).status, 403, `${who} reads no agent's earnings`);
  }
  const statusOf = async () => { const e = await owner('GET', '/api/agent/earnings'); assert.strictEqual(e.status, 200, e.text); return e.json; };
  const of = (e, row) => e.students.find((s) => s.id === row._id);
  let e = await statusOf();
  assert.deepStrictEqual([of(e, v1).status, of(e, v2).status], ['Expected', 'Expected'], 'the visa is received, no amount yet');
  assert.deepStrictEqual(e.totals, {});
  const base = `/api/agents/${agent.id}/payments`;
  assert.strictEqual((await admin('POST', `${base}/earned`, { studentId: v1._id, amount: 1200, currency: 'GBP' })).status, 200);
  assert.strictEqual((await admin('POST', `${base}/earned`, { studentId: v2._id, amount: 800, currency: 'GBP' })).status, 200);
  e = await statusOf();
  assert.deepStrictEqual([of(e, v1).status, of(e, v2).status], ['Confirmed by NIEC', 'Confirmed by NIEC']);
  // A request waiting: Requested, with the request on the row.
  const q = (o) => new URLSearchParams(o).toString();
  const sent = await owner('POST', `/api/agent/payment-requests?${q({ amount: 1200, currency: 'GBP', student: v1._id, name: 'INV-1.pdf' })}`, undefined, PDF);
  assert.strictEqual(sent.status, 200, sent.text);
  e = await statusOf();
  assert.strictEqual(of(e, v1).status, 'Requested');
  assert.deepStrictEqual([of(e, v1).request.amount, of(e, v1).request.status, of(e, v1).request.invoice.name], [1200, 'Waiting', 'INV-1.pdf']);
  assert.deepStrictEqual(e.totals, { GBP: { confirmed: 2000, requested: 1200, paid: 0, balance: 2000 } });
  // NIEC refuses it: Refused, with NIEC's note.
  const rid = of(e, v1).request.id;
  assert.strictEqual((await admin('POST', `${base}/requests/${rid}`, { status: 'Refused', note: 'The invoice names another student' })).status, 200);
  e = await statusOf();
  assert.deepStrictEqual([of(e, v1).status, of(e, v1).statusNote], ['Refused', 'The invoice names another student']);
  // NIEC pays v2 in full: Paid; the totals follow.
  assert.strictEqual((await admin('POST', `${base}/paid`, { date: '2026-12-01', amount: 800, currency: 'GBP', studentId: v2._id })).status, 200);
  e = await statusOf();
  assert.strictEqual(of(e, v2).status, 'Paid');
  assert.deepStrictEqual(e.totals, { GBP: { confirmed: 2000, requested: 0, paid: 800, balance: 1200 } });
  assert.ok(!/Adventus|commissionShare|"share"|15%/.test(JSON.stringify(e)), 'never the partner, the share or NIEC\'s rate');
});
