// Proposed answer 85 (built overnight 10 to 11 Dec 2026 for the owner to approve): Business Development's tools (bd-api.js).
//   - Rights: Business Development, Admin and the Manager only; every other team, every agent login and anyone logged out refused.
//     With Business Development switched off (answer 76.7) Admin and the Manager still use them (Partners > Agents); nobody is in BD.
//   - The health list counts saved events only (decision 2, answer 73): a stage alone is never a payment or a visa.
//   - Attention lines are lines only: nothing is given, sent or emailed by itself (decision 3).
//   - The onboarding steps read from the data tick by themselves; the others are ticked with who and when, once.
//   - The contact log: dated notes, changed or removed by the writer, Admin and the Manager.
//   - Nothing of NIEC's commission, the agent's share, the University Partner or a visa date reaches Business Development here.
//   - Stored in agent-bd.json (daily copy and every backup); no file reads as empty.
// Made-up students and accounts only (scripts/demo-data.js).
process.env.SR360_BD = 'on';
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
const S = 'APPLICATION STATUS';
const RP = 'RECEIVING PARTNER';
const DAY = 86400000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const isoAgo = (n) => new Date(Date.now() - n * DAY).toISOString();

async function demoServer(t, opts = {}) {
  const root = tempDir('niec-bd85-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  const other = demo.agents[1];
  const rows = demo.workbook.sheets.flatMap((s) => s.rows);
  const mine = rows.filter((r) => r[RP] === agent.name);
  // A student at Visa Issued with no Visa Received Date, and one at CAS Stage with no Payment Date: stages, not events.
  const stageOnly = mine.find((r) => !r['VISA RECEIVED DATE'] && !r['PAYMENT DATE']);
  stageOnly[S] = 'Visa Issued';
  // The agent's request (demo task dbd000000000) waits 5 days.
  Object.values(demo.cards).forEach((c) => (c.tasks || []).forEach((x) => { if (x.id === 'dbd000000000') { x.at = isoAgo(5); x.by = 'Agentowner Demo'; } }));
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  if (opts.bdFile !== false) {
    write('agent-bd.json', { agents: { [other.id]: { checks: { registration: { at: isoAgo(20), by: 'Owner Demo', byId: 'x' } }, contacts: [
      { id: 'c00000000001', type: 'Call', date: today(), said: 'Made-up call.', next: 'Send the course list', nextDate: today(), by: 'Owner Demo', byId: 'x', at: isoAgo(0) },
    ] } } });
  }
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']), person('bd', 'staff', ['bd']), person('bdtwo', 'staff', ['bd']),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true, lastLoginAt: isoAgo(40) }), person('agentmember', 'agent', [], { agent: agent.id, agentOwner: false, lastLoginAt: isoAgo(45) })] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: opts.bd === false ? 'off' : 'on', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text, location: res.headers.get('location') || '' };
    };
    if (username) call.login = await call('POST', '/api/login', { username, password: PASSWORD });
    return call;
  };
  return { base, dir, agent, other, mine, stageOnly, client };
}

test('answer 85: who reaches Business Development\'s tools (BD on)', async (t) => {
  const { client, agent } = await demoServer(t);
  const urls = ['/api/bd/health', '/api/bd/attention', `/api/bd/agents/${agent.id}`];
  for (const who of ['bd', 'owner', 'chief']) {
    const c = await client(who);
    for (const u of urls) assert.strictEqual((await c('GET', u)).status, 200, `${who} ${u}`);
  }
  const anon = await client('');
  for (const u of urls) assert.strictEqual((await anon('GET', u)).status, 401, `logged out ${u}`);
  assert.strictEqual((await anon('POST', `/api/bd/agents/${agent.id}/contacts`, { type: 'Call', date: today(), said: 'x' })).status, 401);
  for (const who of ['asha', 'bikram', 'sunita', 'chitwan', 'agentowner', 'agentmember']) {
    const c = await client(who);
    assert.strictEqual(c.login.status, 200, who);
    for (const u of urls) { const r = await c('GET', u); assert.ok([403, 404].includes(r.status), `${who} ${u}: ${r.status}`); assert.ok(!/onboarding|lastLogin/.test(r.text), `${who} reads nothing`); }
    const w = await c('POST', `/api/bd/agents/${agent.id}/contacts`, { type: 'Call', date: today(), said: 'Not allowed.' });
    assert.ok([403, 404].includes(w.status), `${who} writes nothing`);
    const k = await c('POST', `/api/bd/agents/${agent.id}/checks`, { step: 'training', done: true });
    assert.ok([403, 404].includes(k.status), `${who} ticks nothing`);
  }
  // The pages: BD and Admin open them; a team is sent home.
  const bd = await client('bd');
  for (const p of ['/bd/dashboard', '/bd/agents', `/bd/agent?id=${agent.id}`]) { const r = await bd('GET', p); assert.strictEqual(r.status, 200, p); assert.match(r.text, /id="agp"/); }
  const asha = await client('asha');
  assert.strictEqual((await asha('GET', '/bd/agents')).status, 302);
  // An unknown agent, a bad id, a wrong method.
  assert.strictEqual((await bd('GET', '/api/bd/agents/ffffffffffff')).status, 404);
  assert.strictEqual((await bd('GET', '/api/bd/agents/..%2Fusers')).status, 404);
  assert.strictEqual((await (await client('owner'))('POST', '/api/bd/health', {})).status, 405);
  // The old Business Development pages still answer (agent-portal.js).
  assert.strictEqual((await bd('GET', '/api/bd/dashboard')).status, 200);
  assert.strictEqual((await bd('GET', '/api/bd/partners')).status, 200);
});

test('answer 85 with Business Development switched off: Admin and the Manager still use the tools, nobody in BD does', async (t) => {
  const { client, agent } = await demoServer(t, { bd: false });
  for (const who of ['owner', 'chief']) {
    const c = await client(who);
    assert.strictEqual((await c('GET', '/api/bd/health')).status, 200, who);
    assert.strictEqual((await c('GET', `/api/bd/agents/${agent.id}`)).status, 200, who);
    assert.strictEqual((await c('GET', '/bd/agents')).status, 200, who);
  }
  const bd = await client('bd');
  assert.ok(bd.login.status !== 200 || (await bd('GET', '/api/bd/health')).status !== 200, 'a stored BD member has no BD');
  const owner = await client('owner');
  assert.strictEqual((await owner('GET', '/api/bd/attention')).json.today, false, 'Admin\'s Today is unchanged');
});

test('answer 85: the health list counts saved events only and shows the attention lines', async (t) => {
  const made = await demoServer(t);
  const { client, agent, other, stageOnly, dir } = made;
  let { mine } = made;
  const bd = await client('bd');
  const h = await bd('GET', '/api/bd/health?intake=all');
  assert.strictEqual(h.status, 200);
  const a = h.json.agents.find((x) => x.id === agent.id);
  const dated = (r, c) => /^\d{4}-\d{2}-\d{2}/.test(String(r[c] || ''));
  // The agent's students as its own login sees them (agent-portal.js ownRows), read from the agent's page.
  const ids = new Set((await bd('GET', `/api/bd/agents/${agent.id}?intake=all`)).json.students.map((x) => x.id));
  assert.ok(mine.every((r) => ids.has(r._id)), 'every student of the agent');
  mine = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8')).sheets.flatMap((x) => x.rows).filter((r) => ids.has(r._id));
  assert.strictEqual(a.students, mine.length);
  assert.strictEqual(a.visas, mine.filter((r) => dated(r, 'VISA RECEIVED DATE')).length, 'a Visa Received Date only');
  assert.ok(stageOnly[S] === 'Visa Issued' && !dated(stageOnly, 'VISA RECEIVED DATE'));
  const { progressOf } = require('../student-details/dashboard-stats');
  assert.strictEqual(a.paid, mine.filter((r) => progressOf(r, r[S]).direct.paid).length, 'a saved payment only (answer 73)');
  assert.strictEqual(a.withdrawn, mine.filter((r) => r[S] === 'Withdrawn').length);
  assert.ok(a.requests >= 1 && a.oldestRequestDays >= 5, 'the agent\'s request waiting on NIEC');
  assert.ok(a.lastLogin && Date.now() - Date.parse(a.lastLogin) > 39 * DAY, 'the newest login of any of its logins');
  const words = a.attention.map((x) => x.words).join(' | ');
  assert.match(words, /No login for 4\d days/);
  assert.match(words, /A request waiting on NIEC for [5-9] days/);
  const o = h.json.agents.find((x) => x.id === other.id);
  assert.match(o.attention.map((x) => x.words).join(' | '), /Onboarding stuck at "Agreement signed" for 2\d days/);
  assert.match(o.attention.map((x) => x.words).join(' | '), /Next step due (today|1 day ago): Send the course list/);
  assert.strictEqual(o.lastContact, today());
  // Agents needing attention come first; filters' lists are sent.
  assert.ok(h.json.agents[0].attention.length >= h.json.agents[h.json.agents.length - 1].attention.length);
  assert.ok(Array.isArray(h.json.managers) && Array.isArray(h.json.intakes));
  // An intake: the student counts follow it.
  const one = h.json.intakes[0];
  const hi = await bd('GET', `/api/bd/health?intake=${encodeURIComponent(one)}`);
  assert.strictEqual(hi.json.intake, one);
  assert.ok(hi.json.agents.find((x) => x.id === agent.id).students <= a.students);
  // Today's lines: for BD, and nothing is given or sent by them.
  const tasksBefore = (await bd('GET', '/api/tasks')).json.tasks.length;
  const att = await bd('GET', '/api/bd/attention');
  assert.strictEqual(att.json.today, true);
  assert.ok(att.json.lines.some((x) => x.kind === 'request' && x.agentId === agent.id));
  assert.ok(att.json.lines.some((x) => x.kind === 'nextstep' && x.agentId === other.id));
  assert.strictEqual((await bd('GET', '/api/tasks')).json.tasks.length, tasksBefore, 'no task made by itself (decision 3)');
  // Nothing of NIEC's commission, the agent's share, the partner or a visa date reaches BD.
  const page = await bd('GET', `/api/bd/agents/${agent.id}`);
  assert.ok(!/commissionShare"|UNIVERSITY PARTNER|"partner"|bank/i.test(page.text + h.text));
  const visaStep = page.json.onboarding.steps.find((s) => s.key === 'visa');
  if (visaStep.done) assert.strictEqual(visaStep.at, '', 'no visa date for Business Development');
  // Admin sees the visa day of the first visa.
  const owner = await client('owner');
  const adminVisa = (await owner('GET', `/api/bd/agents/${agent.id}`)).json.onboarding.steps.find((s) => s.key === 'visa');
  if (adminVisa.done) assert.match(adminVisa.at, /^\d{4}-\d{2}-\d{2}/);
  // Quality signals and the intake review.
  assert.ok('withdrawalRate' in page.json.quality && 'refusalRate' in page.json.quality && Array.isArray(page.json.quality.duplicates));
  assert.ok(page.json.review.pipeline.length && page.json.review.reached.students >= 0);
  assert.ok(page.json.students.every((s) => !('paymentDate' in s) && typeof s.paid === 'boolean'));
});

test('answer 85: the onboarding checklist (facts tick by themselves, the rest ticked once, asked first in the page)', async (t) => {
  const { client, agent, dir } = await demoServer(t);
  const bd = await client('bd');
  const steps = async () => (await bd('GET', `/api/bd/agents/${agent.id}`)).json.onboarding;
  let o = await steps();
  assert.deepStrictEqual(o.steps.map((s) => s.key), ['registration', 'agreement', 'share', 'manager', 'training', 'student', 'application', 'visa']);
  assert.ok(o.steps.find((s) => s.key === 'student').done, 'the agent has students: ticked from the data');
  assert.strictEqual(o.current, 'registration');
  // A fact is never ticked by hand.
  const auto = await bd('POST', `/api/bd/agents/${agent.id}/checks`, { step: 'share', done: true });
  assert.strictEqual(auto.status, 400);
  assert.match(auto.json.error, /ticks by itself/);
  assert.strictEqual((await bd('POST', `/api/bd/agents/${agent.id}/checks`, { step: 'nothing', done: true })).status, 400);
  assert.strictEqual((await bd('POST', `/api/bd/agents/${agent.id}/checks`, { step: 'training' })).status, 400);
  // Ticked once, with who and when.
  assert.strictEqual((await bd('POST', `/api/bd/agents/${agent.id}/checks`, { step: 'registration', done: true })).status, 200);
  assert.strictEqual((await bd('POST', `/api/bd/agents/${agent.id}/checks`, { step: 'registration', done: true })).status, 409);
  o = await steps();
  const reg = o.steps.find((s) => s.key === 'registration');
  assert.ok(reg.done && reg.by === 'Bd Demo' && reg.at.slice(0, 10) === new Date().toISOString().slice(0, 10));
  assert.strictEqual(o.current, 'agreement');
  const stored = JSON.parse(fs.readFileSync(path.join(dir, 'agent-bd.json'), 'utf8'));
  assert.strictEqual(stored.agents[agent.id].checks.registration.by, 'Bd Demo');
  // Untick, then the share set by Admin ticks its step by itself.
  assert.strictEqual((await bd('POST', `/api/bd/agents/${agent.id}/checks`, { step: 'registration', done: false })).status, 200);
  assert.strictEqual((await bd('POST', `/api/bd/agents/${agent.id}/checks`, { step: 'registration', done: false })).status, 409);
  const owner = await client('owner');
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/commission-share`, { share: 75 })).status, 200);
  o = await steps();
  assert.ok(o.steps.find((s) => s.key === 'share').done);
  assert.ok(!JSON.stringify(o).includes('75'), 'BD reads that the share is set, never the share');
  // The page asks first (answer 8).
  const src = fs.readFileSync(path.join(ROOT, 'student-details', 'bd-health.js'), 'utf8');
  assert.match(src, /confirmAsk\(done \? `Tick/);
  // Activity has the line.
  const act = await owner('GET', '/api/activity');
  assert.match(act.text, /onboarding step \\?"Registration checked\\?" ticked/);
});

test('answer 85: the contact log (writer, Admin and the Manager change it; checked words)', async (t) => {
  const { client, agent } = await demoServer(t);
  const bd = await client('bd');
  const bdtwo = await client('bdtwo');
  const owner = await client('owner');
  const add = (c, body) => c('POST', `/api/bd/agents/${agent.id}/contacts`, body);
  const tomorrow = new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10);
  assert.strictEqual((await add(bd, { type: 'Lunch', date: today(), said: 'x' })).status, 400);
  assert.match((await add(bd, { type: 'Call', date: today(), said: '' })).json.error, /what was said/);
  assert.match((await add(bd, { type: 'Call', date: tomorrow, said: 'x' })).json.error, /future/);
  assert.match((await add(bd, { type: 'Call', date: today(), said: 'x', nextDate: tomorrow })).json.error, /next step/);
  assert.strictEqual((await add(bd, { type: 'Call', date: today(), said: 'x'.repeat(2001) })).status, 400);
  const ok = await add(bd, { type: 'Visit', date: today(), said: 'Visited the office (made up).', next: 'Training', nextDate: tomorrow });
  assert.strictEqual(ok.status, 200, ok.text);
  const id = ok.json.contact.id;
  let page = (await bd('GET', `/api/bd/agents/${agent.id}`)).json;
  assert.strictEqual(page.contacts[0].id, id);
  assert.strictEqual(page.contacts[0].canChange, true);
  assert.strictEqual(page.health.lastContact, today());
  assert.strictEqual((await bdtwo('GET', `/api/bd/agents/${agent.id}`)).json.contacts[0].canChange, false);
  // Another BD member neither changes nor removes it; the writer and Admin do.
  assert.strictEqual((await bdtwo('POST', `/api/bd/agents/${agent.id}/contacts/${id}`, { type: 'Call', date: today(), said: 'changed' })).status, 403);
  assert.strictEqual((await bdtwo('POST', `/api/bd/agents/${agent.id}/contacts/${id}/delete`, {})).status, 403);
  const ed = await bd('POST', `/api/bd/agents/${agent.id}/contacts/${id}`, { type: 'Meeting', date: today(), said: 'Met at the office (made up).' });
  assert.strictEqual(ed.status, 200);
  page = (await owner('GET', `/api/bd/agents/${agent.id}`)).json;
  assert.ok(page.contacts[0].canChange && page.contacts[0].type === 'Meeting' && page.contacts[0].editedBy === 'Bd Demo');
  assert.strictEqual((await owner('POST', `/api/bd/agents/${agent.id}/contacts/${id}/delete`, {})).status, 200);
  assert.strictEqual((await owner('POST', `/api/bd/agents/${agent.id}/contacts/${id}/delete`, {})).status, 404);
  assert.strictEqual((await bd('GET', `/api/bd/agents/${agent.id}`)).json.contacts.length, 0);
  // The page asks before removing and before saving.
  const src = fs.readFileSync(path.join(ROOT, 'student-details', 'bd-health.js'), 'utf8');
  assert.match(src, /title: 'Remove this entry\?'/);
  assert.match(src, /Save to the contact log\?/);
});

test('answer 85: no agent-bd.json reads as empty; the stored data is backed up', async (t) => {
  const { client, agent, dir } = await demoServer(t, { bdFile: false });
  const owner = await client('owner');
  const p = (await owner('GET', `/api/bd/agents/${agent.id}`)).json;
  assert.deepStrictEqual(p.contacts, []);
  assert.ok(['registration', 'agreement', 'training'].every((k) => !p.onboarding.steps.find((s) => s.key === k).done));
  assert.ok(!fs.existsSync(path.join(dir, 'agent-bd.json')), 'reading writes nothing');
  const server = fs.readFileSync(path.join(ROOT, 'student-details', 'server.js'), 'utf8');
  assert.match(server, /createBackups\(DATA_DIR, \(\) => \(\{[\s\S]*agentBd: /, 'in every daily backup');
  const api = fs.readFileSync(path.join(ROOT, 'student-details', 'bd-api.js'), 'utf8');
  assert.match(api, /snapshotDaily\(file, dir, 'agent-bd'\)/, 'a daily copy');
});

test('answer 85: the pages are wired (BD Dashboard, Today, Partners > Agents) and BD stays off by default', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  // Round 2 (11 Dec 2026): bd-perform.js (Funnel, Ranking, Universities) between them.
  assert.match(read('student-details/bd.html'), /<script src="bd-health\.js"><\/script>\s*<script src="bd-perform\.js"><\/script>\s*<script src="bd-page\.js">/);
  assert.match(read('student-details/bd.html'), /href="bd\.css"/);
  assert.match(read('student-details/today.html'), /bd-today\.js/);
  assert.match(read('student-details/agents.html'), /bd-agent-panel\.js/);
  // Answer 87 (design B): the agent's own page mounts it on its Overview tab.
  assert.match(read('student-details/b2b-page.js'), /window\.BdAgentPanel\.mount\(agentOnboard, p\)/);
  assert.match(read('student-details/bd-today.js'), /!\(me\.departments \|\| \[\]\)\.includes\('bd'\)/, 'Today\'s lines for a BD login only');
  assert.ok(require('../student-details/base-path').ROUTES ? require('../student-details/base-path').ROUTES.has('bd') : /'bd'/.test(read('student-details/base-path.js')));
  assert.doesNotMatch(read('shared/accounts.js'), /SR360_BD !== 'off'/, 'switched on only by SR360_BD=on');
  assert.match(read('shared/accounts.js'), /process\.env\.SR360_BD === 'on'/);
});
