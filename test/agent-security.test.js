// The security review of the agent portal (10 Dec 2026). Agents are outside companies; each finding is checked here with real requests
// against a demo server, as the review found it:
//   1. A registration never takes over an agent already on Partners > Agents: no link by the company's name, only the agent Admin chose,
//      and a card with an owner's login gets a second owner only when Admin ticks "Add as a second owner".
//   2. A card named "Agent" (or a branch, the head office, NIEC ...) owns no student: an Agent source naming no agent belongs to no login.
//   3. A task with the agent never names a partner when its words are changed either; the agent's own Request tasks come back to it
//      through the same partner filter.
//   4. An agent's login never passes as NIEC's staff: its notes are signed "<person>, <agent>", and its names are compared after
//      NFKC, without zero-width characters, and never a team's name.
//   5. and 6. Daily limits per agent on what it writes, and on "NIEC already has a student with this email or phone" answers.
//   7. An agent never replaces NIEC's own document (the old file would be deleted).
//   8. Admin refuses several waiting registrations at once with one reason.
// Made-up students and accounts only (scripts/demo-data.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { REG_EXTRA } = require('./helpers/agent-reg');
const { freePort } = require('./helpers/free-port');
const AgentNames = require('../shared/agent-names');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const SRC = 'STUDENT SOURCE';
const RP = 'RECEIVING PARTNER';
const UP = 'UNIVERSITY PARTNER';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t, change = () => {}) {
  const root = tempDir('niec-agent-sec-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  const other = demo.agents[1];
  const free = demo.agents[2]; // no login yet
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  const mine = sheet.rows.find((r) => r[RP] === agent.name);
  const office = sheet.rows.find((r) => r[RP] === 'Head Office' && r[S] === 'Application Stage');
  assert.ok(mine && office, 'the demo has an agent student and an office student');
  mine[UP] = 'Adventus';
  Object.values(demo.cards).forEach((c) => { c.tasks = (c.tasks || []).filter((x) => x.team !== 'agent'); });
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  const users = [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true }), person('agentmember', 'agent', [], { agent: agent.id, agentOwner: false }),
    person('otheragent', 'agent', [], { agent: other.id, agentOwner: true })];
  const ctx = { demo, sheet, users, person, agent, other, free, mine, office };
  change(ctx);
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  write('users.json', { users });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: 'off', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const call = (cookieBox) => async (method, url, body, raw) => {
    const headers = { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...(cookieBox.cookie ? { cookie: cookieBox.cookie } : {}) };
    const res = await fetch(base + url, { method, redirect: 'manual', headers, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
    const set = res.headers.get('set-cookie');
    if (set) cookieBox.cookie = set.split(';')[0];
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: res.status, json, text };
  };
  const anon = call({});
  const client = async (username, password = PASSWORD) => {
    const c = call({});
    c.login = await c('POST', '/api/login', { username, password });
    return c;
  };
  return { ...ctx, anon, client, dir };
}

let formN = 0;
const form = (extra = {}) => {
  formN += 1;
  return { company: `Made Up Agency ${formN} (test)`, owner: `Ram Made Up ${formN}`, email: `ram${formN}@example.com`, phone: '+977 9800012345', place: 'Kathmandu, Nepal', address: 'Street 1, Kathmandu', website: '', username: `madeup${formN}`, password: 'Long-River-Pass-77', password2: 'Long-River-Pass-77', ...REG_EXTRA, ...extra };
};
const requestOf = async (admin, username) => (await admin('GET', '/api/agent-requests')).json.requests.find((r) => r.username === username);

test('1. a registration never takes over an existing agent; linking is Admin\'s explicit choice, a second owner explicitly too', async (t) => {
  const { anon, client, agent, free } = await demoServer(t);
  const owner = await client('owner');
  // The same name as an agent with an owner's login, approved without choosing: refused, nobody logs in.
  const same = form({ company: agent.name });
  assert.strictEqual((await anon('POST', '/api/agent-register', same)).status, 200);
  const r1 = await requestOf(owner, same.username);
  const taken = await owner('POST', `/api/agent-requests/${r1.id}/approve`, {});
  assert.strictEqual(taken.status, 409, 'never linked by the company name');
  assert.match(taken.json.error, /Link to/);
  assert.strictEqual((await client(same.username, same.password)).login.status, 401, 'nobody logs in for the existing agent');
  // Linked by Admin's choice to a card that has an owner: only with secondOwner.
  const linkNo = await owner('POST', `/api/agent-requests/${r1.id}/approve`, { agentId: agent.id });
  assert.strictEqual(linkNo.status, 409);
  assert.match(linkNo.json.error, /second owner/);
  const list = await owner('GET', '/api/agent-requests');
  const card = list.json.agents.find((a) => a.id === agent.id);
  assert.ok(card.logins.some((l) => l.owner && l.name === 'Agentowner Demo'), 'the window is told who already logs in');
  const linkYes = await owner('POST', `/api/agent-requests/${r1.id}/approve`, { agentId: agent.id, secondOwner: true });
  assert.strictEqual(linkYes.status, 200, linkYes.text);
  assert.strictEqual((await client(same.username, same.password)).login.status, 200);
  // A spelling that squashes to the same name is no new agent either.
  const spelt = form({ company: agent.name.toUpperCase().replace(/ /g, '  ') });
  assert.strictEqual((await anon('POST', '/api/agent-register', spelt)).status, 200);
  assert.strictEqual((await owner('POST', `/api/agent-requests/${(await requestOf(owner, spelt.username)).id}/approve`, {})).status, 409);
  // A card with no owner is linked by the choice alone; a new company makes a new card.
  const toFree = form();
  await anon('POST', '/api/agent-register', toFree);
  assert.strictEqual((await owner('POST', `/api/agent-requests/${(await requestOf(owner, toFree.username)).id}/approve`, { agentId: free.id })).status, 200);
  const fresh = form();
  await anon('POST', '/api/agent-register', fresh);
  const made = await owner('POST', `/api/agent-requests/${(await requestOf(owner, fresh.username)).id}/approve`, {});
  assert.strictEqual(made.status, 200, made.text);
  assert.strictEqual(made.json.agent.name.toLowerCase(), fresh.company.toLowerCase()); // answer 86: the name in proper capitals
});

test('2. an agent card named "Agent" sees no student of no named agent; reserved and short names are refused', async (t) => {
  const reserved = { id: 'a0000000aaa0', name: 'Agent', status: 'Active', city: '', contacts: [], agreements: [], notes: '' };
  const { anon, client, sheet, demo, other } = await demoServer(t, (ctx) => {
    ctx.demo.agents.push(reserved);
    ctx.users.push(ctx.person('agentword', 'agent', [], { agent: reserved.id, agentOwner: true }));
    ctx.unnamed = ctx.sheet.rows.filter((r) => r[SRC] === 'Agent' && !r[RP]);
    ctx.unnamed.forEach((r) => { const c = ctx.demo.cards[r._id]; if (c && c.profile) c.profile.sourceDetail = ''; });
  });
  const unnamed = sheet.rows.filter((r) => r[SRC] === 'Agent' && !r[RP]);
  assert.ok(unnamed.length > 0 && demo.agents.length);
  const word = await client('agentword');
  assert.strictEqual(word.login.status, 200);
  const rowsOf = (r) => r.json.sheets.flatMap((sh) => sh.rows);
  const list = await word('GET', '/api/data');
  assert.deepStrictEqual(rowsOf(list), [], 'no student reaches the card named "Agent"');
  for (const r of unnamed) assert.strictEqual((await word('GET', `/api/cards/${r._id}`)).status, 404);
  assert.deepStrictEqual((await word('GET', '/api/tasks')).json.tasks, []);
  assert.deepStrictEqual((await word('GET', '/api/students/search?q=')).json.students, []);
  // The other agents still see their own.
  assert.ok(rowsOf(await (await client('otheragent'))('GET', '/api/data')).length > 0, `${other.name} keeps its students`);
  // Registration and Partners > Agents refuse the reserved words and too short names.
  for (const company of ['Agent', 'agents', 'Head Office', 'NIEC', 'Admin', 'Visitor', 'Chitwan', 'Pokhara Branch', 'AB', '\uff21\uff47\uff45\uff4e\uff54']) {
    const r = await anon('POST', '/api/agent-register', form({ company }));
    assert.strictEqual(r.status, 400, `registration as "${company}" is refused`);
  }
  const owner = await client('owner');
  assert.strictEqual((await owner('POST', '/api/agents', { name: 'Head Office' })).status, 400);
  assert.strictEqual((await owner('POST', '/api/agents', { name: 'Agent' })).status, 400);
  assert.strictEqual((await owner('POST', '/api/agents', { name: 'Made Up Real Agency (test)' })).status, 200);
  assert.ok(AgentNames.reservedAgentName('Butwal') && AgentNames.reservedAgentName('x1') && !AgentNames.reservedAgentName('Agent Nepal Pvt Ltd'));
});

test('3. an agent task\'s new words never name a partner; the agent\'s own requests come back through the partner filter', async (t) => {
  const { client, mine } = await demoServer(t);
  const asha = await client('asha');
  const owner = await client('owner');
  const given = await asha('POST', `/api/cards/${mine._id}/tasks`, { team: 'agent', tag: 'documents', text: 'Please send the passport.' });
  assert.strictEqual(given.status, 200, given.text);
  const task = (await asha('GET', `/api/cards/${mine._id}`)).json.card.tasks.find((x) => x.team === 'agent');
  const edit = await asha('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { text: 'Adventus needs the passport.' });
  assert.strictEqual(edit.status, 400, 'no partner name when the words change');
  assert.strictEqual((await owner('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { text: 'Adventus needs the passport.' })).status, 400, 'Admin neither');
  assert.strictEqual((await asha('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { text: 'Please send the passport, all pages.' })).status, 200);
  // The agent's own Request, its words changed at NIEC with a course line naming the partner.
  const ag = await client('agentowner');
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/tasks`, { team: 'niec', tag: 'other', text: 'Please apply here' })).status, 200);
  const req = (await owner('GET', `/api/cards/${mine._id}`)).json.card.tasks.find((x) => /^Request from the agent .*Please apply here$/i.test(x.text)); // answer 86 writes it "Please Apply Here"
  const changed = await owner('POST', `/api/cards/${mine._id}/tasks/${req.id}`, { text: `${req.text}\n1. BSc Nursing at Made Up University, through Adventus` });
  assert.strictEqual(changed.status, 200, changed.text);
  const shown = [await ag('GET', '/api/tasks'), await ag('GET', `/api/cards/${mine._id}`)];
  shown.forEach((r) => assert.ok(!/Adventus/.test(r.text), 'the partner never reaches the agent'));
  assert.ok(/BSc Nursing at Made Up University/.test(shown[0].text), 'the rest of the words still reach it');
  const closed = await owner('POST', `/api/cards/${mine._id}/tasks/${req.id}`, { done: true, finish: { note: 'Sent the details by email.' } });
  assert.strictEqual(closed.status, 200, closed.text);
  const news = await ag('GET', '/api/tasks');
  assert.ok(news.json.tasks.find((x) => x.id === req.id).history.some((e) => e.kind === 'done') && !/Adventus/.test(news.text));
});

test('4. an agent\'s login never passes as NIEC: signed notes, normalised names, no team names', async (t) => {
  const { anon, client, mine, agent } = await demoServer(t);
  const ag = await client('agentowner');
  const note = await ag('POST', `/api/cards/${mine._id}/notes`, { text: 'The student will call on Monday.' });
  assert.strictEqual(note.status, 200, note.text);
  assert.ok(note.json.card.notes.some((n) => n.text === 'The student will call on Monday.'), 'the agent still sees its own note');
  const asha = await client('asha');
  const card = (await asha('GET', `/api/cards/${mine._id}`)).json.card;
  const written = card.notes.find((n) => n.text === 'The student will call on Monday.');
  assert.strictEqual(written.by, `Agentowner Demo, ${agent.name}`, 'signed with the agent');
  for (const name of ['Admin', 'Application Team', 'Head of Recruitment', 'Chitwan Branch', 'Student Recruit 360', 'Ad\u00a0min', 'Mock\u200b Team', 'Asha\u200b Demo', 'ASHA  DEMO', 'Follow-up Team', 'Manager']) {
    const r = await ag('POST', '/api/agent/team', { name, username: `x${crypto.randomBytes(3).toString('hex')}`, email: '' });
    assert.strictEqual(r.status, 409, `"${name}" is refused`);
  }
  assert.strictEqual((await ag('POST', '/api/agent/team', { name: 'Sita Made Up', username: 'sitamadeup', email: '' })).status, 200);
  const reg = await anon('POST', '/api/agent-register', form({ owner: 'Application\u200b Team' }));
  assert.strictEqual(reg.status, 400, 'nor as the owner of a registration');
});

test('5 and 6. daily limits per agent: new students, and "NIEC already has this student" answers', async (t) => {
  const { client, mine } = await demoServer(t);
  const ag = await client('agentowner');
  for (let i = 0; i < 30; i += 1) {
    const r = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Made', 'LAST NAME': `Up ${i}`, EMAIL: `madeup.limit${i}@example.com` } });
    assert.strictEqual(r.status, 200, r.text);
  }
  const over = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Made', 'LAST NAME': 'Up 31', EMAIL: 'madeup.limit31@example.com' } });
  assert.strictEqual(over.status, 429);
  assert.strictEqual(over.json.error, 'Too many new students today from your agency. Try again tomorrow or contact NIEC.');
  // The same team's other login shares the agent's count.
  assert.strictEqual((await (await client('agentmember'))('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Made', 'LAST NAME': 'Up 32', EMAIL: 'madeup.limit32@example.com' } })).status, 429);
  // Another agent is not held up.
  const other = await client('otheragent');
  for (let i = 0; i < 20; i += 1) {
    const r = await other('POST', '/api/agent/students', { check: true, fields: { 'FIRST NAME': 'Probe', 'LAST NAME': 'Made Up', EMAIL: mine.EMAIL } });
    assert.strictEqual(r.status, 409);
    assert.match(r.json.error, /NIEC already has a student/);
    assert.ok(!('exists' in r.json));
  }
  const probe = await other('POST', '/api/agent/students', { check: true, fields: { 'FIRST NAME': 'Probe', 'LAST NAME': 'Made Up', EMAIL: 'someone.new@example.com' } });
  assert.strictEqual(probe.status, 429, 'over 20 such answers the agent is stopped for the day');
});

test('7. an agent never replaces NIEC\'s own document; its own files it replaces', async (t) => {
  const { client, mine } = await demoServer(t);
  const asha = await client('asha');
  const niec = await asha('POST', `/api/cards/${mine._id}/files/passport?ext=.pdf`, undefined, PDF);
  assert.strictEqual(niec.status, 200, niec.text);
  const ag = await client('agentowner');
  const over = await ag('POST', `/api/cards/${mine._id}/files/passport?ext=.pdf&slot=1`, undefined, PDF);
  assert.strictEqual(over.status, 409);
  assert.strictEqual(over.json.error, 'NIEC has already added this document. Add it as another file or ask NIEC.');
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/files/passport?ext=.pdf`, undefined, PDF)).status, 409, 'no slot named is file 1');
  const second = await ag('POST', `/api/cards/${mine._id}/files/passport?ext=.pdf&slot=2`, undefined, PDF);
  assert.strictEqual(second.status, 200, second.text);
  const member = await client('agentmember');
  const again = await member('POST', `/api/cards/${mine._id}/files/passport?ext=.pdf&slot=2`, undefined, PDF);
  assert.strictEqual(again.status, 200, 'a file of its own agent is replaced');
  const docs = (await asha('GET', `/api/cards/${mine._id}`)).json.documents.filter((d) => d.key === 'passport');
  assert.ok(docs.some((d) => d.slot === 1 && d.uploadedBy === 'Asha Demo'), 'NIEC\'s file stays');
});

test('8. Admin refuses several waiting registrations at once with one reason', async (t) => {
  const { anon, client } = await demoServer(t);
  const forms = [form(), form(), form()];
  for (const f of forms) assert.strictEqual((await anon('POST', '/api/agent-register', f)).status, 200);
  const owner = await client('owner');
  const ids = await Promise.all(forms.slice(0, 2).map(async (f) => (await requestOf(owner, f.username)).id));
  assert.strictEqual((await owner('POST', '/api/agent-requests/refuse', { ids })).status, 400, 'a reason is needed');
  const asha = await client('asha');
  assert.strictEqual((await asha('POST', '/api/agent-requests/refuse', { ids, reason: 'Not real' })).status, 403);
  const out = await owner('POST', '/api/agent-requests/refuse', { ids, reason: 'Not real companies' });
  assert.strictEqual(out.status, 200, out.text);
  assert.strictEqual(out.json.refused, 2);
  const after = (await owner('GET', '/api/agent-requests')).json.requests;
  forms.slice(0, 2).forEach((f) => { const r = after.find((x) => x.username === f.username); assert.strictEqual(r.status, 'refused'); assert.strictEqual(r.reason, 'Not real companies'); });
  assert.strictEqual(after.find((x) => x.username === forms[2].username).status, 'pending', 'the one not ticked still waits');
});

test('answer 76.8: the agent sees only its own rates, never its commission share', async (t) => {
  const { client, agent } = await demoServer(t);
  const owner = await client('owner');
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/commission-share`, { share: 73 })).status, 200);
  assert.strictEqual((await owner('GET', `/api/agents/${agent.id}/commission-share`)).json.share, 73, 'Admin still sees and sets it');
  const ag = await client('agentowner');
  const c = await ag('GET', '/api/agent/commission');
  assert.strictEqual(c.status, 200);
  assert.ok(!('share' in c.json) && c.json.set === true);
  assert.ok(!/\b73\b|\b27\b/.test(c.text), `no share number and no head office part: ${c.text.slice(0, 300)}`);
  assert.ok(c.json.intakes.length > 0, 'the rates themselves still come');
  // The page draws no share either (it is drawn from that answer in the browser).
  const page = fs.readFileSync(path.join(ROOT, 'student-details', 'agent-page.js'), 'utf8');
  assert.ok(!/d\.share\b|Your commission share<\/span>/.test(page), 'the Commission page shows no share');
  assert.ok(page.includes('These are your rates for each university, by intake.'));
  const html = await ag('GET', '/agent');
  assert.ok(!/\b73\s*%/.test(html.text));
});
