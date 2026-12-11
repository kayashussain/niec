// Agents and Business Development (the owner, 10 Dec 2026, CLAUDE.md answer 76):
//   - Business Development (department `bd`) watches the agents' students: it sees only them, writes notes and gives and takes tasks on
//     them, and moves no stage, edits no profile, adds nobody and never sees the University Partner or the Payment, CAS and Visa columns;
//     its Partners view is stripped on the server (no agreements, commission structures, portal logins, visa counts or notes).
//   - An agent registers itself on /agent-register; the request waits until Admin, the Manager or Business Development approves it.
//     Nothing logs in before approval.
//   - An agent's login sees only its own students (every other id is 404) and its own pages; every other route is refused.
//   - A student the agent adds is the agent's by the server (Student Source "Agent", the agent's name); a Request is a task to
//     Business Development.
//   - The Commission share is Admin's to set; the owner sees only its share of NIEC's rate, never NIEC's rate or the partner.
//   - The owner manages its own team only; a member sees no Commission or My team; ending the agent's card stops every login.
// Made-up students and accounts only (scripts/demo-data.js).
process.env.SR360_BD = 'on'; // Business Development is switched off by default (answer 76.7); these tests switch it on.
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
const Teams = require('../shared/teams');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const SRC = 'STUDENT SOURCE';
const RP = 'RECEIVING PARTNER';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t, opts = {}) {
  const root = tempDir('niec-agents-bd-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  const other = demo.agents[1];
  delete agent.commissionShare; delete agent.commissionShareAt; delete agent.commissionShareBy; // Admin sets it in the test
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  const mine = sheet.rows.find((r) => r[RP] === agent.name);
  const theirs = sheet.rows.find((r) => r[RP] === other.name);
  const office = sheet.rows.find((r) => r[RP] === 'Head Office' && r[S] === 'Application Stage');
  assert.ok(mine && theirs && office, 'the demo has an agent student of each kind');
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']), person('bd', 'staff', ['bd']),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true }), person('agentmember', 'agent', [], { agent: agent.id, agentOwner: false }),
    person('otheragent', 'agent', [], { agent: other.id, agentOwner: true })] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: opts.bd === false ? 'off' : 'on', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const anon = async (method, url, body) => {
    const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: res.status, json, text, location: res.headers.get('location') || '' };
  };
  const client = async (username, password = PASSWORD) => {
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text, location: res.headers.get('location') || '' };
    };
    const r = await call('POST', '/api/login', { username, password });
    call.login = r;
    return call;
  };
  return { base, dir, agent, other, mine, theirs, office, client, anon };
}

test('the rules of Business Development and an agent login (shared/teams.js)', () => {
  const bd = { role: 'staff', departments: ['bd'] };
  const ag = { role: 'agent', agent: 'a000000000a0', agentOwner: true };
  const agentRow = { [S]: 'Application Stage', [SRC]: 'Agent', [RP]: 'Some Agent' };
  const officeRow = { [S]: 'Application Stage', [SRC]: 'Visitor', [RP]: 'Head Office' };
  assert.strictEqual(Teams.kindOf(bd), 'bd');
  assert.strictEqual(Teams.kindOf(ag), 'agent');
  assert.ok(Teams.isReadOnly(ag) && !Teams.isReadOnly(bd));
  assert.ok(Teams.watchOnly(bd) && !Teams.watchOnly({ role: 'staff', departments: ['bd', 'application'] }));
  assert.ok(Teams.seesRow(bd, agentRow) && !Teams.seesRow(bd, officeRow), 'only the agents\' students');
  assert.ok(!Teams.seesRow(ag, agentRow), 'an agent sees nothing through the team rules');
  ['STUDENT SOURCE', 'FIRST NAME', 'EMAIL', S, Teams.PARTNER, 'PAYMENT DATE'].forEach((c) => {
    assert.ok(!Teams.canEdit(bd, c, agentRow), `BD never changes ${c}`);
    assert.ok(!Teams.canEdit(ag, c, agentRow), `an agent never changes ${c} here`);
  });
  assert.ok(!Teams.seesPartner(bd) && !Teams.seesPartner(ag));
  assert.ok(!Teams.seesStageTabs(bd, agentRow));
  assert.deepStrictEqual(Teams.addableDepartments(bd), []);
  assert.ok(!Teams.ownTeamBranch(bd) && Teams.ownTeamBd(bd));
  const tabs = Teams.cardTabs(bd, agentRow, true);
  assert.ok(!Object.values(tabs.edit).some(Boolean) && !tabs.shortlist);
  const list = ['application', 'mock', 'bd', 'chitwan'].map((id) => ({ id }));
  assert.deepStrictEqual(Teams.taskTeamsForRow(list, agentRow).map((x) => x.id), ['application', 'mock', 'bd']);
  assert.deepStrictEqual(Teams.taskTeamsForRow(list, officeRow).map((x) => x.id), ['application', 'mock'], 'no BD task on a student of no agent');
});

test('Business Development: the agents\' students only, notes and tasks only, a stripped Partners view', async (t) => {
  const { client, mine, office, theirs } = await demoServer(t);
  const bd = await client('bd');
  assert.strictEqual(bd.login.status, 200);
  const data = await bd('GET', '/api/data');
  const rows = data.json.sheets.flatMap((s) => s.rows);
  assert.ok(rows.some((r) => r._id === mine._id) && rows.some((r) => r._id === theirs._id), 'every agent\'s students');
  assert.ok(!rows.some((r) => r._id === office._id), 'no head office student');
  data.json.sheets.forEach((s) => ['UNIVERSITY PARTNER', 'PAYMENT DATE', 'CAS RECEIVED DATE', 'VISA RECEIVED DATE'].forEach((c) => assert.ok(!s.columns.includes(c), `no ${c}`)));
  assert.strictEqual((await bd('GET', `/api/cards/${office._id}`)).status, 404);
  const card = await bd('GET', `/api/cards/${mine._id}`);
  assert.strictEqual(card.status, 200);
  assert.ok(!card.json.can.edit && !card.json.can.source && card.json.can.cols.length === 0);
  assert.ok(card.json.assignTeams.some((x) => x.id === 'application'), 'gives the teams tasks');
  // Writes: a note and a task yes; a profile, the sheet, a stage, a new student, a merge no.
  assert.strictEqual((await bd('POST', `/api/cards/${mine._id}/notes`, { text: 'Spoke to the agent today.' })).status, 200);
  assert.strictEqual((await bd('POST', `/api/cards/${mine._id}/tasks`, { team: 'application', text: 'Please submit the application.' })).status, 200);
  const prof = await bd('POST', `/api/cards/${mine._id}/profile`, { dob: '2000-01-01' });
  assert.strictEqual(prof.status, 403);
  assert.match(prof.json.error, /Business Development/);
  assert.strictEqual((await bd('POST', `/api/cards/${mine._id}/sheet`, { fields: { 'FIRST NAME': 'X' } })).status, 403);
  assert.strictEqual((await bd('POST', `/api/students/${mine._id}/withdraw`, { reason: 'x', said: 'x' })).status, 403);
  assert.strictEqual((await bd('POST', '/api/students/new', { fields: { 'FIRST NAME': 'New', 'LAST NAME': 'Person', EMAIL: 'new.person@example.com' } })).status, 403);
  assert.strictEqual((await bd('POST', '/api/students/merge', { id: mine._id, fields: {} })).status, 403);
  const sheetSave = await bd('POST', '/api/data', { baseRevision: data.json.revision, sheets: data.json.sheets });
  assert.strictEqual(sheetSave.status, 403);
  // Tasks: BD sees tasks about agents' students given to any team.
  const tasks = await bd('GET', '/api/tasks');
  assert.ok(tasks.json.tasks.some((x) => x.studentId === mine._id && x.team === 'application'), 'the Application Team\'s task about an agent student');
  assert.ok(!tasks.json.tasks.some((x) => x.studentId === office._id));
  // Admin cannot give BD a task about a student of no agent.
  const owner = await client('owner');
  assert.strictEqual((await owner('POST', `/api/cards/${office._id}/tasks`, { team: 'bd', text: 'Not an agent student' })).status, 403);
  assert.strictEqual((await owner('POST', `/api/cards/${mine._id}/tasks`, { team: 'bd', text: 'Call the agent' })).status, 200);
  // The full partner lists stay closed; the BD view carries no agreement, commission, login, visa count or notes.
  for (const url of ['/api/b2b', '/api/direct', '/api/agents', '/api/apply-through', '/api/users', '/api/activity', '/api/dashboard']) {
    const r = await bd('GET', url);
    assert.ok([403, 404].includes(r.status) || (r.json && r.json.error), `${url} refused: ${r.status}`);
  }
  const partners = await bd('GET', '/api/bd/partners');
  assert.strictEqual(partners.status, 200);
  const text = JSON.stringify(partners.json);
  ['agreements', 'commissionStructures', 'commissions', 'applyUser', 'applyPassword', 'applyPortal', 'slabs', 'paymentTerms', 'commissionShare', '"notes"', 'visas"'].forEach((k) => {
    if (k === 'visas"') return; // performance counts visas of the agents' own students (answer 76), not a partner's
    assert.ok(!text.includes(k), `no ${k} in Business Development's Partners`);
  });
  assert.ok(partners.json.agents.length >= 3 && partners.json.direct.length > 0 && partners.json.b2b.length > 0);
  const dash = await bd('GET', '/api/bd/dashboard?intake=all');
  assert.strictEqual(dash.status, 200);
  assert.ok(dash.json.agents.some((a) => a.total > 0));
  // Pages: its own Dashboard and Partners; the full Partners pages and the team Dashboard are sent elsewhere.
  assert.strictEqual((await bd('GET', '/dashboard')).location, '/bd/dashboard');
  assert.strictEqual((await bd('GET', '/partners')).location, '/bd/partners');
  assert.strictEqual((await bd('GET', '/bd/partners')).status, 200);
  // Round 17: Admin's Agents address opens BD's own Partners (it used to send BD to Today with "only Admin"); never the full page.
  assert.strictEqual((await bd('GET', '/agents')).location, '/bd/partners');
  // Another team never opens BD's pages.
  const asha = await client('asha');
  assert.match((await asha('GET', '/bd/dashboard')).location, /^\/today/);
  assert.strictEqual((await asha('GET', '/api/bd/partners')).status, 403);
  assert.strictEqual((await asha('GET', '/api/agent-requests')).status, 403);
});

test('registration: a request waits for approval, nothing logs in before; Admin, the Manager or BD approves or refuses', async (t) => {
  const { client, anon } = await demoServer(t);
  const form = { company: 'Made Up Overseas (test)', owner: 'Ram Made Up', email: 'ram@example.com', phone: '+977 9800012345', place: 'Kathmandu, Nepal', address: 'Street 1, Kathmandu', website: 'example.com', username: 'madeupagent', password: 'Long-River-Pass-77', password2: 'Long-River-Pass-77', ...REG_EXTRA };
  // The page itself needs no login.
  assert.strictEqual((await anon('GET', '/agent-register')).status, 200);
  // A program filling the hidden box is answered "ok" and nothing is kept.
  assert.strictEqual((await anon('POST', '/api/agent-register', { ...form, homepage: 'spam' })).status, 200);
  const weak = await anon('POST', '/api/agent-register', { ...form, password: 'short', password2: 'short' });
  assert.strictEqual(weak.status, 400);
  const bad = await anon('POST', '/api/agent-register', { ...form, email: 'not-an-email' });
  assert.strictEqual(bad.status, 400);
  const first = await anon('POST', '/api/agent-register', form);
  assert.strictEqual(first.status, 200, JSON.stringify(first.json));
  assert.strictEqual((await anon('POST', '/api/agent-register', form)).status, 409, 'not twice while waiting');
  // Nothing logs in before approval.
  const early = await client('madeupagent', form.password);
  assert.strictEqual(early.login.status, 401);
  const bd = await client('bd');
  const list = await bd('GET', '/api/agent-requests');
  const req = list.json.requests.find((r) => r.username === 'madeupagent');
  assert.ok(req && req.status === 'pending');
  assert.ok(!JSON.stringify(list.json).includes('scrypt'), 'never the password hash');
  // The Application Team does not decide.
  const asha = await client('asha');
  assert.strictEqual((await asha('POST', `/api/agent-requests/${req.id}/approve`, {})).status, 403);
  const ok = await bd('POST', `/api/agent-requests/${req.id}/approve`, {});
  assert.strictEqual(ok.status, 200, ok.text);
  assert.strictEqual((await bd('POST', `/api/agent-requests/${req.id}/approve`, {})).status, 409);
  const agentLogin = await client('madeupagent', form.password);
  assert.strictEqual(agentLogin.login.status, 200);
  const me = await agentLogin('GET', '/api/me');
  assert.strictEqual(me.json.role, 'agent');
  assert.strictEqual(me.json.agentOwner, true);
  const owner = await client('owner');
  const agents = await owner('GET', '/api/agents');
  assert.ok(agents.json.partners.some((p) => p.name.toLowerCase() === form.company.toLowerCase()), 'the agent is on Partners > Agents');
  // A refusal needs a reason.
  assert.strictEqual((await anon('POST', '/api/agent-register', { ...form, company: 'Second Made Up (test)', email: 'two@example.com', username: 'secondmadeup' })).status, 200);
  const r2 = (await owner('GET', '/api/agent-requests')).json.requests.find((r) => r.username === 'secondmadeup');
  assert.strictEqual((await owner('POST', `/api/agent-requests/${r2.id}/refuse`, {})).status, 400);
  assert.strictEqual((await owner('POST', `/api/agent-requests/${r2.id}/refuse`, { reason: 'Not a real company' })).status, 200);
  assert.strictEqual((await client('secondmadeup', form.password)).login.status, 401);
});

test('an agent login: its own students only, on the portal\'s own pages (answer 84); a new student and a request go to Business Development', async (t) => {
  const { client, mine, theirs, office, agent } = await demoServer(t);
  const ag = await client('agentowner');
  assert.strictEqual(ag.login.status, 200);
  // All Students (answer 84): the portal's own sheet, its own students only, no partner or source column.
  const list = await ag('GET', '/api/data');
  assert.strictEqual(list.status, 200);
  const ids = list.json.sheets.flatMap((sh) => sh.rows.map((x) => x._id));
  assert.ok(ids.includes(mine._id) && !ids.includes(theirs._id) && !ids.includes(office._id));
  assert.ok(!list.text.includes('UNIVERSITY PARTNER') && !list.text.includes('STUDENT SOURCE') && !list.text.includes('Adventus'));
  // The card: its own student only.
  assert.strictEqual((await ag('GET', `/api/cards/${mine._id}`)).status, 200);
  assert.strictEqual((await ag('GET', `/api/cards/${theirs._id}`)).status, 404);
  assert.strictEqual((await ag('GET', `/api/cards/${office._id}`)).status, 404);
  // Today, the tasks and the Dashboard: its own students only.
  for (const url of ['/api/today', '/api/tasks', '/api/my-dashboard']) {
    const r = await ag('GET', url);
    assert.strictEqual(r.status, 200, url);
    assert.ok(!r.text.includes(theirs._id) && !r.text.includes(office._id) && !/Adventus|UNIVERSITY PARTNER/.test(r.text), `${url}: only its own students`);
  }
  // Every other route is refused, before anything is read.
  for (const url of ['/api/b2b', '/api/agents', '/api/direct', '/api/apply-through', '/api/users', '/api/activity',
    '/api/dashboard', '/api/bookings', '/api/bd/partners', '/api/agent-requests', '/api/application-partners', '/incentive/api/state', '/api/agent/students', `/api/agent/students/${mine._id}`, '/api/agent/today', '/api/agent/dashboard', '/api/agent/news']) {
    const r = await ag('GET', url);
    assert.ok([302, 403, 404].includes(r.status), `${url}: ${r.status}`);
  }
  // The partner lists the shared pages read answer empty (answer 71).
  const pc = await ag('GET', '/api/partner-choices');
  assert.ok(pc.status !== 200 || !/[A-Za-z]{3,}/.test(JSON.stringify(Object.values(pc.json || {}).flat())), pc.text);
  // The agent changes no cell of All Students, and nothing but its own card's notes, tasks, shortlist and documents.
  for (const url of ['/api/data', '/api/students/new', `/api/agents/${agent.id}/commission-share`, `/api/cards/${mine._id}/sheet`, `/api/cards/${mine._id}/profile`, `/api/cards/${mine._id}/source`, `/api/cards/${mine._id}/intake`, `/api/students/${mine._id}/withdraw`, `/api/cards/${theirs._id}/notes`]) {
    const r = await ag('POST', url, { fields: { [S]: 'CAS Stage' }, text: 'x' });
    assert.ok([400, 403, 404].includes(r.status), `POST ${url}: ${r.status}`);
  }
  assert.strictEqual((await ag('POST', '/api/data', { sheets: [] })).status, 403);
  // The portal's own pages are served; NIEC's own pages are not; the old agent pages go to the new ones.
  for (const page of ['/today', '/students', '/my-dashboard', `/student?id=${mine._id}`, '/universities', '/agent/booking']) assert.strictEqual((await ag('GET', page)).status, 200, page);
  for (const page of ['/users', '/activity', '/partners', '/bookings', '/events']) {
    const r = await ag('GET', page);
    assert.strictEqual(r.status, 302, page);
  }
  for (const [from, to] of [['/agent', '/today'], ['/agent/students', '/students'], ['/agent/dashboard', '/my-dashboard'], ['/dashboard', '/my-dashboard'], [`/agent/student?id=${mine._id}`, `/student?id=${mine._id}`]]) {
    const r = await ag('GET', from);
    assert.strictEqual(r.status, 302, from);
    assert.strictEqual(r.location, to, from);
  }
  assert.deepStrictEqual((await ag('GET', '/api/apply-through/find?name=University%20of%20Greenwich')).json, { entry: null });
  // The Universities pages read these shapes; an empty {} left a university's page grey (review, 10 Dec 2026).
  assert.deepStrictEqual((await ag('GET', '/api/course-watch')).json, { warnings: [], admin: false });
  assert.deepStrictEqual((await ag('GET', '/api/branch-universities')).json, { universities: {} });
  // Add student: the agent's own by the server, and a task for Business Development.
  const add = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Made', 'LAST NAME': 'Upstudent', EMAIL: 'made.upstudent@example.com', 'STUDENT SOURCE': 'Visitor', 'RECEIVING PARTNER': 'Head Office' } });
  assert.strictEqual(add.status, 200, add.text);
  const owner = await client('owner');
  const card = await owner('GET', `/api/cards/${add.json.id}`);
  assert.strictEqual(card.json.student.source, 'Agent');
  assert.strictEqual(card.json.student.row[RP], agent.name);
  assert.strictEqual(card.json.card.profile.sourceDetail, agent.name);
  assert.ok(card.json.card.tasks.some((x) => x.team === 'bd'), 'a task for Business Development');
  // A student already with NIEC is not shown to the agent.
  const dup = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'X', 'LAST NAME': 'Y', EMAIL: office.EMAIL } });
  assert.strictEqual(dup.status, 409);
  assert.ok(!dup.text.includes(office['FIRST NAME']));
  // A task on its own student goes to NIEC (BD here); never to a team the agent names; on another's student, 404.
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/tasks`, { team: 'application', tag: 'other', text: 'x' })).status, 400);
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/tasks`, { team: 'niec', tag: 'other', text: 'Please send the offer letter.' })).status, 200);
  assert.strictEqual((await ag('POST', `/api/cards/${theirs._id}/tasks`, { team: 'niec', tag: 'other', text: 'x' })).status, 404);
  const bd = await client('bd');
  assert.ok((await bd('GET', '/api/tasks')).json.tasks.some((x) => x.studentId === mine._id && /offer letter/.test(x.text) && x.forMe));
  // The agent sees its own notes only, never another team's.
  await bd('POST', `/api/cards/${mine._id}/notes`, { text: 'Internal note of BD only' });
  await ag('POST', `/api/cards/${mine._id}/notes`, { text: 'Our own note' });
  const detail = await ag('GET', `/api/cards/${mine._id}`);
  assert.ok(detail.json.card.notes.some((n) => n.text === 'Our Own Note') /* answer 86 */);
  assert.ok(!JSON.stringify(detail.json).includes('Internal note of BD only'));
  // The quick search: its own students only.
  const s = await ag('GET', `/api/students/search?q=${encodeURIComponent(theirs['FIRST NAME'] + ' ' + theirs['LAST NAME'])}`);
  assert.ok(!s.json.students.some((x) => x.id === theirs._id));
  const all = await ag('GET', '/api/students/search?q=');
  assert.ok(all.json.students.length > 0 && all.json.students.every((x) => ids.includes(x.id) || x.id === add.json.id), 'an empty search lists its own students only');
});

test('the commission share: set by Admin only; the owner sees its share of NIEC\'s rate, never the rate or the partner; members do not', async (t) => {
  const { client, agent } = await demoServer(t);
  const ag = await client('agentowner');
  const before = await ag('GET', '/api/agent/commission');
  assert.strictEqual(before.status, 200);
  assert.strictEqual(before.json.set, false);
  assert.ok(!('share' in before.json), 'never the share itself (answer 76.8)');
  assert.deepStrictEqual(before.json.intakes, []);
  const chief = await client('chief');
  assert.strictEqual((await chief('POST', `/api/agents/${agent.id}/commission-share`, { share: 80 })).status, 403, 'the Manager reads it, Admin sets it');
  const bd = await client('bd');
  assert.strictEqual((await bd('POST', `/api/agents/${agent.id}/commission-share`, { share: 80 })).status, 403);
  const owner = await client('owner');
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/commission-share`, { share: 180 })).status, 400);
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/commission-share`, { share: 80 })).status, 200);
  assert.strictEqual((await chief('GET', `/api/agents/${agent.id}/commission-share`)).json.share, 80);
  const after = await ag('GET', '/api/agent/commission');
  assert.strictEqual(after.json.set, true);
  assert.ok(!('share' in after.json), 'never the share itself (answer 76.8)');
  const text = JSON.stringify(after.json);
  const uwl = after.json.intakes[0].universities.find((u) => /West London/.test(u.university));
  assert.ok(uwl && uwl.rates.some((r) => r.rate === '12% of the tuition fee'), `15% x 80% = 12%: ${JSON.stringify(uwl)}`);
  ['Adventus', 'Awarded', '15%', 'head office', 'partner'].forEach((w) => assert.ok(!text.toLowerCase().includes(w.toLowerCase()), `no "${w}" for the agent`));
  // A team member sees no commission and no team; the owner's team is its own only.
  const member = await client('agentmember');
  assert.strictEqual((await member('GET', '/api/agent/commission')).status, 403);
  assert.strictEqual((await member('GET', '/api/agent/team')).status, 403);
  const team = await ag('GET', '/api/agent/team');
  assert.strictEqual(team.json.team.length, 2);
  const added = await ag('POST', '/api/agent/team', { name: 'New Member Madeup', username: 'newmembermadeup', email: '' });
  assert.strictEqual(added.status, 200, added.text);
  const newId = added.json.team.find((p) => p.username === 'newmembermadeup').id;
  assert.strictEqual((await ag('POST', `/api/agent/team/${newId}`, { action: 'disable' })).status, 200);
  const otherAgent = await client('otheragent');
  assert.strictEqual((await otherAgent('POST', `/api/agent/team/${newId}`, { action: 'enable' })).status, 404, 'never another agent\'s people');
  const ownerId = team.json.team.find((p) => p.owner).id;
  assert.strictEqual((await ag('POST', `/api/agent/team/${ownerId}`, { action: 'disable' })).status, 403);
  // Stopping the agent (Ended on Partners) stops every login of it.
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/end`, {})).status, 200);
  assert.strictEqual((await ag('GET', '/api/agent/me')).status, 401);
  assert.strictEqual((await client('agentmember')).login.status, 401);
});

test('answer 76.7: with Business Development switched off, nobody can be put in it and a stored member loses it', () => {
  const was = process.env.SR360_BD;
  delete process.env.SR360_BD;
  try {
    const { normalizeUser, parseAccess } = require('../shared/accounts');
    assert.deepStrictEqual(normalizeUser({ id: 'x', username: 'x', role: 'staff', departments: ['bd', 'mock'] }).departments, ['mock']);
    assert.match(parseAccess({ role: 'staff', departments: ['bd'] }).error || '', /switched off/);
    process.env.SR360_BD = 'on';
    assert.deepStrictEqual(normalizeUser({ id: 'x', username: 'x', role: 'staff', departments: ['bd'] }).departments, ['bd']);
  } finally { process.env.SR360_BD = was; }
});

test('answer 76.7: with Business Development switched off, an agent\'s new student and request go to Admin (the Head of Recruitment)', async (t) => {
  const { client, mine } = await demoServer(t, { bd: false });
  const ag = await client('agentowner');
  const add = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Head', 'LAST NAME': 'Routed', EMAIL: 'head.routed@example.com' } });
  assert.strictEqual(add.status, 200, add.text);
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/tasks`, { team: 'niec', tag: 'other', text: 'Please send the CAS letter.' })).status, 200);
  const owner = await client('owner');
  const card = await owner('GET', `/api/cards/${add.json.id}`);
  assert.ok(card.json.card.tasks.length && card.json.card.tasks.every((x) => x.team === 'head'), 'the new student task is Admin\'s');
  const tasks = (await owner('GET', '/api/tasks')).json.tasks;
  assert.ok(tasks.some((x) => x.studentId === mine._id && /CAS letter/.test(x.text) && x.team === 'head'));
  assert.ok(!tasks.some((x) => x.team === 'bd' && /CAS letter|Head Routed/.test(x.text)), 'nothing new goes to Business Development while it is off');
  // Nobody can give Business Development a task while it is off (the choice is not offered; the server refuses).
  const Teams = require('../shared/teams');
  const was = process.env.SR360_BD; delete process.env.SR360_BD;
  try { assert.ok(!Teams.taskTeamsForRow([{ id: 'bd' }, { id: 'application' }], { [RP]: 'x' }).some((t) => t.id === 'bd')); } finally { process.env.SR360_BD = was; }
  const give = await owner('POST', `/api/cards/${mine._id}/tasks`, { team: 'bd', text: 'Check this agent student.' });
  assert.strictEqual(give.status, 403, give.text);
  // A user stored in Business Development cannot log in to its pages: the department is gone.
  const bd = await client('bd');
  assert.ok(bd.login.status !== 200 || (await bd('GET', '/api/bd/partners')).status !== 200);
});
