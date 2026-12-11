// The second security review of the agent portal (10 Dec 2026): what answer 81 added after the first review (agent-sic.js: earnings,
// payments, payment requests with invoices). Each test here failed before its fix:
//   1. A payment Admin saved while the agent's invoice was still uploading was lost (the card was read before the upload and written
//      back after it). The card is read again once the body has arrived.
//   2. A double press sent the same payment request twice (two tasks to Admin), and saved the same payment to the agent twice.
//   3. A request past the full list (500) was answered "sent", gave Admin a task, and was then left out when the record was cleaned.
//   4. Admin could rename (or add) an agent so like another ("everest pathways demo") that its logins saw the other agent's students.
//   5. The agent was sent the id of a student no longer its own (in its earnings, payments and requests).
// Made-up students and accounts only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const RP = 'RECEIVING PARTNER';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

async function demoServer(t, { requests = 0 } = {}) {
  const root = tempDir('niec-agent-sec2-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  const other = demo.agents[1];
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  const visa = sheet.rows.find((r) => r[RP] === agent.name);
  Object.assign(visa, { [S]: 'Visa Issued', 'VISA RECEIVED DATE': '2026-11-20' });
  const theirs = sheet.rows.find((r) => r[RP] === other.name);
  // The agent's record: an amount earned on a student who is not (or no longer) its own, and (test 3) a full list of answered requests.
  agent.agentPayments = {
    earned: [{ studentId: theirs._id, amount: 100, currency: 'GBP', at: new Date().toISOString(), by: 'Owner Demo' }],
    paid: [{ id: 'da00000000a1', date: '2026-12-01', amount: 50, currency: 'GBP', studentId: theirs._id, note: 'Made up', at: new Date().toISOString(), by: 'Owner Demo' }],
    requests: Array.from({ length: requests }, (x, i) => ({ id: (0xe00000000000 + i).toString(16), amount: 1, currency: 'GBP', studentId: visa._id, note: 'old', invoice: null, at: '2026-01-01T00:00:00.000Z', by: 'x', status: 'Paid', decidedAt: '2026-01-02T00:00:00.000Z', decidedBy: 'Owner Demo', answer: '' })),
  };
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true }), person('otheragent', 'agent', [], { agent: other.id, agentOwner: true })] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: 'off', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    const cookie = { value: '' };
    const call = async (method, url, body, raw) => {
      const res = await fetch(base + url, { method, headers: { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...(cookie.value ? { cookie: cookie.value } : {}) }, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
      const set = res.headers.get('set-cookie');
      if (set) cookie.value = set.split(';')[0];
      const text = await res.text();
      let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in`);
    call.cookie = () => cookie.value;
    return call;
  };
  return { port, dir, agent, other, visa, theirs, client };
}

test('a payment Admin saves while the agent\'s invoice is still uploading is kept', async (t) => {
  const { port, agent, visa, client } = await demoServer(t);
  const owner = await client('agentowner');
  const admin = await client('owner');
  // The agent starts a payment request with an invoice and sends only half of it.
  let answer = '';
  const done = new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: `/api/agent/payment-requests?amount=77&currency=GBP&student=${visa._id}`, headers: { cookie: owner.cookie(), 'content-type': 'application/octet-stream', 'transfer-encoding': 'chunked' } }, (res) => {
      res.setEncoding('utf8'); res.on('data', (c) => { answer += c; }); res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.write(PDF.subarray(0, 20));
    t.halfSent = req;
  });
  await wait(300);
  // Meanwhile Admin saves a payment to the agent.
  const paid = await admin('POST', `/api/agents/${agent.id}/payments/paid`, { date: today(), amount: '333', currency: 'GBP', note: 'Made-up transfer' });
  assert.strictEqual(paid.status, 200, paid.text);
  t.halfSent.end(PDF.subarray(20));
  assert.strictEqual(await done, 200, answer);
  const after = await admin('GET', `/api/agents/${agent.id}/payments`);
  assert.ok(after.json.paid.some((p) => p.amount === 333), `Admin's payment is still there: ${JSON.stringify(after.json.paid.map((p) => p.amount))}`);
  assert.ok(after.json.requests.some((r) => r.amount === 77 && r.invoice), 'and the agent\'s request too');
});

test('a double press sends one payment request and saves one payment', async (t) => {
  const { agent, visa, client } = await demoServer(t);
  const owner = await client('agentowner');
  const admin = await client('owner');
  const url = `/api/agent/payment-requests?amount=55&currency=GBP&student=${visa._id}&note=${encodeURIComponent('Made-up commission')}`;
  const [a, b] = await Promise.all([owner('POST', url, undefined, Buffer.alloc(0)), owner('POST', url, undefined, Buffer.alloc(0))]);
  assert.deepStrictEqual([a.status, b.status].sort(), [200, 409], `${a.text} | ${b.text}`);
  const e = await owner('GET', '/api/agent/earnings');
  assert.strictEqual(e.json.requests.filter((r) => r.amount === 55).length, 1);
  const card = await admin('GET', `/api/cards/${visa._id}`);
  assert.strictEqual(card.json.card.tasks.filter((x) => /Payment request from the agent .*£55/.test(x.text)).length, 1, 'one task to Admin');
  // Another amount is a new request.
  assert.strictEqual((await owner('POST', url.replace('amount=55', 'amount=56'), undefined, Buffer.alloc(0))).status, 200);
  // Admin's payment: the same one again within a minute is refused with the reason; another is saved.
  const body = { date: today(), amount: '44', currency: 'GBP', note: 'Made-up transfer' };
  const [p1, p2] = await Promise.all([admin('POST', `/api/agents/${agent.id}/payments/paid`, body), admin('POST', `/api/agents/${agent.id}/payments/paid`, body)]);
  assert.deepStrictEqual([p1.status, p2.status].sort(), [200, 409], `${p1.text} | ${p2.text}`);
  assert.match([p1, p2].find((x) => x.status === 409).json.error, /less than a minute ago/);
  const d = await admin('GET', `/api/agents/${agent.id}/payments`);
  assert.strictEqual(d.json.paid.filter((p) => p.amount === 44).length, 1);
  assert.strictEqual((await admin('POST', `/api/agents/${agent.id}/payments/paid`, { ...body, amount: '45' })).status, 200);
});

test('a payment request past the full list is refused, not answered "sent" and dropped', async (t) => {
  const { visa, client } = await demoServer(t, { requests: 500 });
  const owner = await client('agentowner');
  const admin = await client('owner');
  const r = await owner('POST', `/api/agent/payment-requests?amount=66&currency=GBP&student=${visa._id}`, undefined, PDF);
  assert.strictEqual(r.status, 409, r.text);
  assert.match(r.json.error, /full/);
  const card = await admin('GET', `/api/cards/${visa._id}`);
  assert.ok(!card.json.card.tasks.some((x) => /£66/.test(x.text)), 'no task to Admin for a request that is not kept');
});

test('an agent is never named so like another that its logins see the other agent\'s students', async (t) => {
  const { agent, other, theirs, client } = await demoServer(t);
  const admin = await client('owner');
  const card = (await admin('GET', `/api/agents/${agent.id}`)).json;
  const lookAlike = other.name.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); // "Annapurna Abroad (demo)" -> "ANNAPURNA ABROAD DEMO"
  const r = await admin('POST', `/api/agents/${agent.id}`, { ...card, name: lookAlike });
  assert.strictEqual(r.status, 400, r.text);
  assert.match(r.json.error, /reads as/);
  const owner = await client('agentowner');
  const list = await owner('GET', '/api/data');
  assert.ok(!list.json.sheets.some((sh) => sh.rows.some((x) => x._id === theirs._id)), 'the other agent\'s student never reaches this agent');
  assert.strictEqual((await owner('GET', `/api/cards/${theirs._id}`)).status, 404);
  // A new agent with such a name is refused too; a clearly different name and a change of its own spelling are fine.
  assert.strictEqual((await admin('POST', '/api/agents', { name: `${lookAlike}.` })).status, 400);
  assert.strictEqual((await admin('POST', `/api/agents/${agent.id}`, { ...card, name: agent.name.toLowerCase() })).status, 200);
  assert.strictEqual((await admin('POST', '/api/agents', { name: 'Clearly Another Agency (made up)' })).status, 200);
});

test('the agent is sent the id of its own students only', async (t) => {
  const { agent, theirs, client } = await demoServer(t);
  const owner = await client('agentowner');
  const e = await owner('GET', '/api/agent/earnings');
  assert.strictEqual(e.status, 200, e.text);
  assert.ok(!e.text.includes(theirs._id), 'no id of a student who is not the agent\'s own');
  assert.ok(e.json.students.some((s) => s.gone && s.amount === 100), 'the amount entered still shows, with no name or id');
  assert.ok(e.json.paid.some((p) => p.amount === 50 && p.studentId === ''), 'the payment still shows');
  // Admin and the Manager still see which student each line is for.
  const admin = await client('owner');
  const a = await admin('GET', `/api/agents/${agent.id}/payments`);
  assert.ok(a.json.students.some((s) => s.id === theirs._id) && a.json.paid.some((p) => p.studentId === theirs._id));
});
