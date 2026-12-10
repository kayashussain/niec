// The security review of 10 Dec 2026 of answer 83 (an agent's registration papers) and proposed answer 85 (Business Development's
// tools). Each test failed before its fix:
//   1. A short account number showed 4 of its 6 characters to the agent's owner: now at most a third of it (and never more than 4).
//   2. A registration refused because the requests box was full left its logo and certificate on the disk for ever (anyone, logged out,
//      could fill the disk): now refused before anything is written, and nothing stays.
//   3. Approving a registration as a second owner (or linked to an agent) overwrote the bank account NIEC pays the agent to, the old one
//      lost: the agent's saved bank details are kept, the ones sent stay with the request.
//   4. The contact log kept a day that does not exist ("2026-02-30").
//   5. Business Development, which sees only agents' students, was sent the name of a head office student with the same phone as an
//      agent's student (Possible duplicates): now only "a student who is not an agent's"; Admin and the Manager still see the name.
// Made-up companies, people, banks and files only.
'use strict';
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
const { REG_EXTRA } = require('./helpers/agent-reg');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t, { pending = 0 } = {}) {
  const root = tempDir('niec-sec-83-85-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  const users = [person('owner', 'admin', []), person('chief', 'manager', []), person('bd', 'staff', ['bd']),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true }), person('agentmember', 'agent', [], { agent: agent.id, agentOwner: false })];
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  write('users.json', { users });
  if (pending) {
    const at = new Date().toISOString();
    write('agent-requests.json', { requests: Array.from({ length: pending }, (_, i) => ({ id: crypto.randomBytes(6).toString('hex'), company: `Waiting Agency ${i} (test)`, owner: `Waiting Person ${i}`, email: `waiting${i}@example.com`, phone: '+977 9800012345', place: 'Kathmandu', address: 'Street 1', website: '', username: `waiting${i}`, passwordHash: 'x', status: 'pending', at })) });
  }
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: 'on', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  let ip = 0;
  const call = (box) => async (method, url, body) => {
    ip += 1;
    const headers = { 'content-type': 'application/json', 'x-forwarded-for': `10.85.${Math.floor(ip / 250)}.${ip % 250}`, ...(box.cookie ? { cookie: box.cookie } : {}) };
    const res = await fetch(base + url, { method, redirect: 'manual', headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) box.cookie = set.split(';')[0];
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: res.status, json, text };
  };
  const anon = call({});
  const client = async (username) => { const c = call({}); const l = await c('POST', '/api/login', { username, password: PASSWORD }); assert.strictEqual(l.status, 200, username); return c; };
  return { anon, client, dir, agent, demo };
}

let n = 0;
const form = (extra = {}) => {
  n += 1;
  return { company: `Review Agency ${n} Pvt Ltd (test)`, owner: `Hari Review ${n}`, email: `review${n}@example.com`, phone: '+977 9800012345', place: 'Kathmandu, Nepal', address: 'Street 1, Kathmandu', website: '', username: `review85x${n}`, password: 'Long-River-Pass-77', password2: 'Long-River-Pass-77', ...REG_EXTRA, ...extra };
};
const bank = (account) => ({ holder: 'Made Up Holder (test)', bank: 'Made Up Bank (test)', branch: 'Main (test)', account, swift: '' });

test('1. a short account number is masked to at most a third of it for the agent\'s owner', async (t) => {
  const { client, agent } = await demoServer(t);
  const owner = await client('owner');
  const ao = await client('agentowner');
  for (const [account, shown] of [['123456', '•••• 56'], ['1234567', '•••• 67'], ['123456789', '•••• 789'], ['0011 2233 4455', '•••• 4455']]) {
    assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/papers/bank`, { bank: bank(account) })).status, 200);
    const mine = await ao('GET', '/api/agent/company');
    assert.strictEqual(mine.status, 200, mine.text);
    assert.strictEqual(mine.json.bank.account, shown, account);
  }
});

test('2. a registration refused because the box is full leaves no file on the disk', async (t) => {
  const { anon, dir } = await demoServer(t, { pending: 200 });
  const folder = path.join(dir, 'agent-registrations');
  const before = fs.existsSync(folder) ? fs.readdirSync(folder).length : 0;
  for (let i = 0; i < 3; i += 1) {
    const r = await anon('POST', '/api/agent-register', form());
    assert.strictEqual(r.status, 429, r.text);
    assert.match(r.json.error, /Too many registrations are waiting/);
  }
  const after = fs.existsSync(folder) ? fs.readdirSync(folder).length : 0;
  assert.strictEqual(after, before, 'no folder of files is left by a refused registration');
});

test('3. approving a second owner keeps the agent\'s saved bank details; the ones sent stay with the request', async (t) => {
  const { anon, client, agent } = await demoServer(t);
  const owner = await client('owner');
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/papers/bank`, { bank: bank('5555 0000 1111') })).status, 200);
  const sent = form({ bank: { ...REG_EXTRA.bank, account: '7777 8888 9999' } });
  assert.strictEqual((await anon('POST', '/api/agent-register', sent)).status, 200);
  const r = (await owner('GET', '/api/agent-requests')).json.requests.find((x) => x.username === sent.username);
  const ok = await owner('POST', `/api/agent-requests/${r.id}/approve`, { agentId: agent.id, secondOwner: true });
  assert.strictEqual(ok.status, 200, ok.text);
  assert.strictEqual(ok.json.bankKept, true);
  const papers = await owner('GET', `/api/agents/${agent.id}/papers`);
  assert.strictEqual(papers.json.bank.account, '5555 0000 1111', 'the account NIEC pays to is not replaced');
  assert.strictEqual(papers.json.logos.length, 1, 'the logo sent is kept with the agent');
  const after = (await owner('GET', '/api/agent-requests')).json.requests.find((x) => x.id === r.id);
  assert.strictEqual(after.status, 'approved');
  assert.strictEqual(after.bank.account, '7777 8888 9999', 'the bank details sent stay with the request for Admin to see');
  // An agent with no bank details yet still takes the ones sent (as before).
  const fresh = form({ bank: { ...REG_EXTRA.bank, account: '4444 3333 2222' } });
  assert.strictEqual((await anon('POST', '/api/agent-register', fresh)).status, 200);
  const r2 = (await owner('GET', '/api/agent-requests')).json.requests.find((x) => x.username === fresh.username);
  const ok2 = await owner('POST', `/api/agent-requests/${r2.id}/approve`, {});
  assert.strictEqual(ok2.status, 200, ok2.text);
  assert.ok(!ok2.json.bankKept);
  assert.strictEqual((await owner('GET', `/api/agents/${ok2.json.agent.id}/papers`)).json.bank.account, '4444 3333 2222');
});

test('4. the contact log refuses a day that does not exist', async (t) => {
  const { client, agent } = await demoServer(t);
  const bd = await client('bd');
  for (const [date, nextDate] of [['2026-02-30', ''], ['2026-04-31', ''], ['2026-12-01', '2027-02-29']]) {
    const r = await bd('POST', `/api/bd/agents/${agent.id}/contacts`, { type: 'Call', date, said: 'Made up call (test)', next: nextDate ? 'Call again' : '', nextDate });
    assert.strictEqual(r.status, 400, `${date} ${nextDate}: ${r.text}`);
  }
  assert.strictEqual((await bd('POST', `/api/bd/agents/${agent.id}/contacts`, { type: 'Call', date: '2024-02-29', said: 'A leap day (test)' })).status, 200);
});

test('5. Business Development is not sent the name of a student who is not an agent\'s (Possible duplicates)', async (t) => {
  const { client, agent } = await demoServer(t);
  const owner = await client('owner');
  const bd = await client('bd');
  const page = await bd('GET', `/api/bd/agents/${agent.id}`);
  assert.strictEqual(page.status, 200, page.text);
  const s = page.json.students[0];
  assert.ok(s, 'the demo agent has a student');
  const data = (await owner('GET', '/api/data')).json;
  const row = data.sheets.flatMap((x) => x.rows).find((x) => x._id === s.id);
  const add = await owner('POST', '/api/students/new', { fields: { 'FIRST NAME': 'Zedhidden', 'LAST NAME': 'Headoffice', 'CONTACT NUMBER': row['CONTACT NUMBER'] }, allowDuplicate: true });
  assert.strictEqual(add.status, 200, add.text);
  const seen = await bd('GET', `/api/bd/agents/${agent.id}`);
  const dup = seen.json.quality.duplicates.find((x) => x.studentId === s.id);
  assert.ok(dup, 'the duplicate is still flagged');
  assert.strictEqual(dup.with, '');
  assert.ok(!seen.text.includes('Zedhidden'), 'never the head office student\'s name');
  const admin = await owner('GET', `/api/bd/agents/${agent.id}`);
  assert.strictEqual(admin.json.quality.duplicates.find((x) => x.studentId === s.id).with, 'Zedhidden Headoffice', 'Admin sees the name');
});
