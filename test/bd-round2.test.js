// Business Development, round 2 (11 Dec 2026, proposed with answer 85): a working morning as BD in the demo, its faults fixed, and four
// tools built from data already stored (no new stored field or file):
//   1. per agent, the funnel from saved events (students added, applied, offer, payment made, CAS, visa received), this intake beside
//      the intake before at the same point, and where the agent loses the most (GET /api/bd/funnel);
//   2. the agents ranked by visas received and applications, "no new student in 30 days" flagged (GET /api/bd/ranking), NIEC only;
//   3. BD's All Students: an Agent choice and "Waiting on the agent" (GET /api/bd/students, bd-students.js);
//   4. the universities each agent's students go to, with counts (GET /api/bd/universities), never the partner.
// Faults fixed: the health list's arrows compared an intake still being worked with a finished one (always "down"); agreement dates
// reached Business Development (Partners and the agent's page); BD's Partners showed "Payment" (the stage) beside "Payment made" and
// "(demo) (owner)"; the Source choice on All Students counted 2 students for an agent the Dashboard counts 3 for; the stage chip showed
// an arrow to BD but did nothing on a click. Made-up students and accounts only (scripts/demo-data.js).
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
const SD = path.join(ROOT, 'student-details');
const S = 'APPLICATION STATUS';
const RP = 'RECEIVING PARTNER';
const DAY = 86400000;
const SECRET_PARTNER = 'Zebra Secret Partners Ltd';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const isoAgo = (n) => new Date(Date.now() - n * DAY).toISOString();
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

async function demoServer(t) {
  const root = tempDir('niec-bdr2-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  const rows = demo.workbook.sheets.flatMap((s) => s.rows);
  const mine = rows.filter((r) => r[RP] === agent.name);
  // A University Partner on every agent's student: never sent to Business Development.
  rows.forEach((r) => { if (r[RP]) r['UNIVERSITY PARTNER'] = SECRET_PARTNER; });
  // A stage alone is not an event (decision 2): Visa Issued with no Visa Received Date is no visa.
  const stageOnly = mine.find((r) => !r['VISA RECEIVED DATE'] && !r['PAYMENT DATE']);
  stageOnly[S] = 'Visa Issued';
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']), person('bd', 'staff', ['bd']),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true }), person('agentmember', 'agent', [], { agent: agent.id, agentOwner: false })] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: SD, stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: 'on', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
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
      return { status: res.status, json, text };
    };
    if (username) call.login = await call('POST', '/api/login', { username, password: PASSWORD });
    return call;
  };
  const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  return { dir, agent, demo, stageOnly, client, stored };
}

const NEW = ['/api/bd/funnel', '/api/bd/ranking', '/api/bd/universities', '/api/bd/students'];

test('round 2: the new routes are for Business Development, Admin and the Manager only; every agent and other team is refused', async (t) => {
  const { client } = await demoServer(t);
  for (const who of ['bd', 'owner', 'chief']) {
    const c = await client(who);
    for (const u of NEW) assert.strictEqual((await c('GET', u)).status, 200, `${who} ${u}`);
    for (const u of NEW) assert.ok([403, 405].includes((await c('POST', u, {})).status), `${who} POST ${u}`);
  }
  const anon = await client('');
  for (const u of NEW) assert.strictEqual((await anon('GET', u)).status, 401, `logged out ${u}`);
  for (const who of ['asha', 'bikram', 'sunita', 'chitwan', 'agentowner', 'agentmember']) {
    const c = await client(who);
    assert.strictEqual(c.login.status, 200, who);
    for (const u of NEW) {
      const r = await c('GET', u);
      assert.ok([403, 404].includes(r.status), `${who} ${u}: ${r.status}`);
      assert.ok(!/rank|leak|universities|"waiting"|"tasks"/.test(r.text), `${who} reads nothing of ${u}`);
    }
  }
});

test('round 2, point 1: the funnel counts saved events only, this intake beside the intake before at the same point', async (t) => {
  const { client, agent, stageOnly, stored } = await demoServer(t);
  const bd = await client('bd');
  const f = await bd('GET', '/api/bd/funnel');
  assert.strictEqual(f.status, 200);
  const d = f.json;
  assert.ok(d.intake && d.intake !== 'all', 'opens on the season worked now');
  assert.deepStrictEqual(d.steps.map((s) => s.key), ['added', 'applied', 'offer', 'paid', 'cas', 'visa']);
  assert.strictEqual(d.prev, d.intakes[d.intakes.indexOf(d.intake) + 1], 'the intake before');
  // The same point: as far before today as the intake before starts before this one.
  const IW = require('../student-details/intake-window');
  const start = (n) => { const k = IW.seasonKey(n); return Date.UTC(Math.floor(k / 12), k % 12, 1); };
  const expected = new Date(Date.parse(today() + 'T00:00:00Z') + Math.round((start(d.prev) - start(d.intake)) / DAY) * DAY).toISOString().slice(0, 10);
  assert.ok([expected, new Date(Date.parse(expected) + DAY).toISOString().slice(0, 10), new Date(Date.parse(expected) - DAY).toISOString().slice(0, 10)].includes(d.at), `${d.at} near ${expected}`);
  const a = d.agents.find((x) => x.id === agent.id);
  const page = (await bd('GET', `/api/bd/agents/${agent.id}?intake=${encodeURIComponent(d.intake)}`)).json;
  const ids = new Set(page.students.filter((s) => s.intake === d.intake).map((s) => s.id));
  const rows = stored().sheets.flatMap((s) => s.rows).filter((r) => ids.has(r._id));
  const dated = (r, c) => /^\d{4}-\d{2}-\d{2}/.test(String(r[c] || ''));
  assert.strictEqual(a.now.added, rows.length, 'every student of the agent in the intake');
  assert.strictEqual(a.now.visa, rows.filter((r) => dated(r, 'VISA RECEIVED DATE')).length, 'a saved Visa Received Date only');
  assert.strictEqual(a.now.cas, rows.filter((r) => dated(r, 'CAS RECEIVED DATE')).length);
  const { progressOf } = require('../student-details/dashboard-stats');
  assert.strictEqual(a.now.paid, rows.filter((r) => progressOf(r, r[S]).direct.paid).length, 'a saved payment only (answer 73)');
  assert.ok(a.now.added >= a.now.applied && a.now.applied >= a.now.offer, 'a funnel narrows');
  assert.ok(a.before && Number.isInteger(a.before.added), 'the intake before at the same point');
  // The stage-only student never counts as a visa.
  const all = (await bd('GET', '/api/bd/funnel?intake=all')).json;
  assert.strictEqual(all.prev, '');
  assert.ok(all.agents.every((x) => x.before === null), 'no comparison for every intake');
  assert.ok(stageOnly && stageOnly[S] === 'Visa Issued');
  // The biggest fall, once 3 or more reached the step before.
  d.agents.forEach((x) => { if (x.leak) { assert.ok(x.leak.lost > 0 && x.leak.pct > 0 && x.leak.pct <= 100); assert.ok(x.leak.from !== x.leak.to); } });
  // Totals add up.
  assert.strictEqual(d.totals.now.added, d.agents.reduce((n, x) => n + x.now.added, 0));
  // Counts only: no day of a payment, CAS or visa, no partner, no rate.
  assert.ok(!f.text.includes(SECRET_PARTNER) && !/UNIVERSITY PARTNER|commission|share/i.test(f.text));
  const days = f.text.match(/\d{4}-\d{2}-\d{2}/g) || [];
  assert.ok(days.every((x) => x === d.at), 'the only day sent is the same point');
});

test('round 2, point 2: the agents ranked by visas, then applications; no new student in 30 days flagged', async (t) => {
  const { client } = await demoServer(t);
  const bd = await client('bd');
  const r = await bd('GET', '/api/bd/ranking');
  assert.strictEqual(r.status, 200);
  const list = r.json.agents;
  assert.ok(list.length >= 2);
  for (let i = 1; i < list.length; i += 1) {
    const a = list[i - 1]; const b = list[i];
    assert.ok(a.visas > b.visas || (a.visas === b.visas && a.applications >= b.applications), 'visas, then applications');
    assert.ok(a.rank <= b.rank);
  }
  assert.strictEqual(list[0].rank, 1);
  list.forEach((a) => assert.strictEqual(a.quiet, a.quietDays === null || a.quietDays > 30, `${a.name}: quiet ${a.quietDays}`));
  assert.ok(!r.text.includes(SECRET_PARTNER) && !/commission|share/i.test(r.text));
  // The page draws it and says it is NIEC's own.
  assert.match(read('student-details/bd-perform.js'), /For NIEC only: agents never see this/);
  assert.match(read('student-details/bd-perform.js'), /No new student in \$\{a\.quietDays\} days/);
});

test('round 2, point 3: All Students for BD: each student\'s agent and what waits on the agent', async (t) => {
  const { client, agent, demo } = await demoServer(t);
  const bd = await client('bd');
  const s = await bd('GET', '/api/bd/students');
  assert.strictEqual(s.status, 200);
  assert.ok(s.json.agents.some((a) => a.id === agent.id));
  const page = (await bd('GET', `/api/bd/agents/${agent.id}?intake=all`)).json;
  page.students.forEach((x) => assert.strictEqual(s.json.rows[x.id] && s.json.rows[x.id].agent, agent.id, `${x.name} is the agent's`));
  // An open task NIEC gave the agent makes the student wait on the agent; marked done, it no longer does.
  const open = Object.entries(demo.cards).find(([, c]) => (c.tasks || []).some((x) => x.team === 'agent' && x.agent === agent.id && !x.done));
  assert.ok(open, 'the demo has a task for the agent');
  assert.ok(s.json.rows[open[0]].tasks >= 1, 'waiting on the agent');
  // A student of no agent is never listed.
  const wbRows = demo.workbook.sheets.flatMap((x) => x.rows);
  const office = wbRows.find((r) => !r[RP] && r._id);
  assert.ok(!s.json.rows[office._id], 'a head office student is not BD\'s');
  assert.ok(!s.text.includes(SECRET_PARTNER));
  // The page: the Agent choice replaces the Source choice for BD, and the sheet filters through bd-students.js.
  const app = read('student-details/app.js');
  assert.match(app, /window\.BdStudents\.keep\(rows\[i\]\)/);
  assert.match(app, /cameFromEl\.hidden = sheetLocked\(\) \|\| branchOwn\(\) \|\| agentOwn\(\) \|\| bdOwn\(\)/);
  assert.match(read('student-details/index.html'), /<script src="bd-students\.js"><\/script>\s*<script src="app\.js">/);
  const js = read('student-details/bd-students.js');
  assert.match(js, /Waiting on the agent/);
  assert.match(js, /fetch\('\/api\/bd\/students'/);
});

test('round 2, point 4: the universities each agent\'s students go to, never the partner', async (t) => {
  const { client, agent } = await demoServer(t);
  const bd = await client('bd');
  const u = await bd('GET', '/api/bd/universities?intake=all');
  assert.strictEqual(u.status, 200);
  const a = u.json.agents.find((x) => x.id === agent.id);
  const page = (await bd('GET', `/api/bd/agents/${agent.id}?intake=all`)).json;
  const named = new Set(page.students.map((x) => x.university).filter(Boolean));
  named.forEach((n) => assert.ok(a.universities.some((x) => x.name === n), `${n} listed`));
  a.universities.forEach((x) => { assert.ok(x.students >= 1 && x.applied <= x.students && x.visas <= x.students); });
  for (let i = 1; i < a.universities.length; i += 1) assert.ok(a.universities[i - 1].students >= a.universities[i].students, 'most students first');
  assert.ok(u.json.overall.every((x) => x.agents >= 1 && x.students >= 1));
  assert.ok(!u.text.includes(SECRET_PARTNER) && !/partner/i.test(u.text), 'never a partner');
});

test('round 2, faults: the arrows compare at the same point; agreements stay with Admin and the Manager', async (t) => {
  const { client, agent } = await demoServer(t);
  const bd = await client('bd');
  const h = (await bd('GET', '/api/bd/health')).json;
  const f = (await bd('GET', '/api/bd/funnel')).json;
  const row = h.agents.find((x) => x.id === agent.id);
  assert.ok(row.trend, 'a trend for one intake');
  assert.strictEqual(row.trend.at, f.at, 'the same point as the funnel');
  assert.strictEqual(row.trend.students, f.agents.find((x) => x.id === agent.id).before.added, 'students added by then, not the whole intake');
  assert.match(read('student-details/bd-health.js'), /the same point/);
  // Agreement dates: never to Business Development (Partners or the agent's page); Admin still sees them.
  const parts = await bd('GET', '/api/bd/partners');
  assert.ok(!/agreementStart|agreementEnd/.test(parts.text), 'no agreement on BD\'s Partners');
  const p = (await bd('GET', `/api/bd/agents/${agent.id}`)).json;
  assert.strictEqual(p.agent.agreementEnd, '');
  assert.strictEqual(p.agent.agreementStart, '');
  const owner = await client('owner');
  const po = (await owner('GET', `/api/bd/agents/${agent.id}`)).json;
  assert.ok(po.agent.agreementEnd || po.agent.agreementStart, 'Admin sees the agreement');
  assert.match(read('student-details/bd-health.js'), /\(d\.full \? `<dt>Agreement<\/dt>/);
});

test('round 2, faults: the pages (tabs, words, the stage chip for BD, no dashes)', () => {
  const page = read('student-details/bd-page.js');
  assert.match(page, /\['funnel', 'Funnel'\], \['ranking', 'Ranking'\], \['universities', 'Universities'\]/);
  assert.match(page, /window\.BdPerform\[tab\]/);
  assert.ok(!/ \(owner\)'/.test(page), 'no "(demo) (owner)"');
  assert.match(page, /At \$\{esc\(s\.label\)\}/, '"At Payment" beside "Payment made"');
  assert.ok(!/Agreement until/.test(page), 'no agreement date on BD\'s Partners');
  assert.match(read('student-details/bd.html'), /<script src="bd-perform\.js"><\/script>/);
  assert.match(read('student-details/server.js'), /'\/bd-perform\.js': 'text\/javascript/);
  assert.match(read('student-details/server.js'), /'\/bd-students\.js': 'text\/javascript/);
  const app = read('student-details/app.js');
  assert.match(app, /c === 'APPLICATION STATUS' && !agentOwn\(\) && !bdOwn\(\)/, 'a click on the stage opens the card for BD');
  assert.match(read('student-details/all-students.css'), /body\[data-bd\] #main \.as-list #sheet \.status-select\[aria-disabled="true"\] \{ background-image: none/);
  assert.match(read('student-details/bd.css'), /p\.bd-note \{[^}]*font-size: 13px/);
  for (const f of ['student-details/bd-perform.js', 'student-details/bd-students.js', 'student-details/bd-api.js', 'student-details/bd-page.js', 'student-details/bd-health.js', 'student-details/bd.css', 'test/bd-round2.test.js']) {
    assert.ok(!new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`).test(read(f)), `no em or en dash in ${f}`);
  }
});
