// Security review of 11 Dec 2026 (answers 97 and 98, the Universities work since wave 84). No fault was found; this file keeps what was
// checked on the server so a later change cannot quietly undo it:
//   - answer 98: the Application Team and the Mock Team move a student of an earlier intake too, by stageNeeds; a move writes no day (decision 2); Withdrawn only through its reason window; an agent and a view-only account move nothing.
//   - the Universities routes: /api/facts?courses=1 gives the route NIEC applies through (a partner name) to Admin and the Manager only
//     (answers 68, 70, 71); Coverage, Read now (Navitas) and the course-page routes are Admin's and the Manager's only.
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
const { freePort } = require('./helpers/free-port');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t) {
  const root = tempDir('niec-rv-sec-11dec-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const sheets = demo.workbook.sheets;
  // On the earlier, visible intake: a student at Mock Stage with no Payment Date.
  const earlier = sheets[sheets.length - 2];
  const visibleRow = earlier.rows.find((r) => r['FIRST NAME'] && r['UNIVERSITY NAME'] && r['APPLICATION SUBMISSION DATE'] && r['OFFER RECEIVED DATE'] && !/Branch$/.test(r['STUDENT SOURCE'] || ''));
  assert.ok(visibleRow, 'the demo has the students');
  Object.assign(visibleRow, { [S]: 'Mock Stage', 'PRE CAS INTERVIEW': '', 'PAYMENT DATE': '', 'CAS REQUESTED DATE': '', 'CAS RECEIVED DATE': '', 'VISA LODGE DATE': '', 'VISA RECEIVED DATE': '', 'VISA REFUSED DATE': '' });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']), person('agentowner', 'agent', [], { agent: demo.agents[0].id, agentOwner: true })] });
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
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in: ${r.text}`);
    return call;
  };
  const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  const rowOf = (id) => stored().sheets.flatMap((sh) => sh.rows).find((r) => r._id === id);
  return { client, stored, rowOf, earlier, visibleRow };
}

// A stage move on All Students, as the page saves it: the person's own view, the stage changed.
async function move(call, sheetId, rowId, to) {
  const wb = (await call('GET', '/api/data')).json;
  const sheets = (wb && wb.sheets) || [];
  sheets.forEach((sh) => sh.id === sheetId && sh.rows.forEach((r) => { if (r._id === rowId) r[S] = to; }));
  return call('POST', '/api/data', { baseRevision: wb && wb.revision, sheets, activeSheetId: wb && wb.activeSheetId });
}

test('answer 98 on the server: an earlier intake too, stageNeeds kept, no day written, Withdrawn by its window only', { timeout: 180000 }, async (t) => {
  const { client, rowOf, earlier, visibleRow } = await demoServer(t);
  const asha = await client('asha');
  const bikram = await client('bikram');
  const agent = await client('agentowner');

  // A student of an earlier visible intake: moved forward to Payment Stage (nothing to prove), refused at CAS Stage without the
  // Payment Date, and no day is written by either.
  let r = await move(bikram, earlier.id, visibleRow._id, 'Payment Stage');
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(rowOf(visibleRow._id)[S], 'Payment Stage');
  r = await move(asha, earlier.id, visibleRow._id, 'CAS Stage');
  assert.strictEqual(rowOf(visibleRow._id)[S], 'Payment Stage', 'CAS Stage needs the Payment Date (answer 77)');
  assert.match(JSON.stringify(r.json), /Payment Date/);
  for (const c of ['PAYMENT DATE', 'CAS REQUESTED DATE', 'CAS RECEIVED DATE', 'VISA LODGE DATE', 'VISA RECEIVED DATE']) {
    assert.strictEqual(String(rowOf(visibleRow._id)[c] || ''), '', `${c}: no day written by a stage move (decision 2)`);
  }
  // Withdrawn only through the reason window.
  r = await move(asha, earlier.id, visibleRow._id, 'Withdrawn');
  assert.strictEqual(r.status, 403);
  assert.strictEqual(rowOf(visibleRow._id)[S], 'Payment Stage');
  // An agent moves nothing on All Students.
  const before = rowOf(visibleRow._id)[S];
  await move(agent, earlier.id, visibleRow._id, 'Inquiry');
  assert.strictEqual(rowOf(visibleRow._id)[S], before, 'an agent never moves a stage');
});

test('the Universities routes: the route NIEC applies through and the readings are Admin and the Manager only', { timeout: 180000 }, async (t) => {
  const { client } = await demoServer(t);
  const owner = await client('owner');
  const others = { asha: await client('asha'), bikram: await client('bikram'), sunita: await client('sunita'), chitwan: await client('chitwan'), agentowner: await client('agentowner') };
  // Apply through set for one university, so a route exists to leak.
  const all = (await owner('GET', '/api/facts?courses=1')).json;
  assert.ok(Array.isArray(all) && all.length > 0, 'the Courses view answers');
  for (const [name, call] of Object.entries(others)) {
    const list = (await call('GET', '/api/facts?courses=1')).json;
    if (!Array.isArray(list)) continue; // an account without Universities
    assert.ok(list.every((u) => !('route' in u)), `${name}: no route (partner) on the Courses view`);
    const words = JSON.stringify(list);
    assert.ok(!/"(partner|source|readings)"\s*:/.test(words), `${name}: no partner field in the Courses view`);
    for (const [method, url, body] of [['GET', '/api/facts/coverage'], ['POST', '/api/readings/navitas/run', {}], ['POST', '/api/readings/partners/run', {}],
      ['POST', '/api/course-watch/find', { key: 'x' }], ['POST', '/api/course-watch/relink', { key: 'x', link: 'https://example.ac.uk/c', confirmed: true }]]) {
      const r = await call(method, url, body);
      assert.ok([403, 404, 302].includes(r.status), `${name}: ${method} ${url} refused (${r.status})`);
    }
  }
  const cov = await owner('GET', '/api/facts/coverage');
  assert.strictEqual(cov.status, 200);
  assert.ok(Array.isArray(cov.json.intakes));
});
