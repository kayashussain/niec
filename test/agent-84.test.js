// Answer 84 (the owner, 10 Dec 2026, on the design board): agents are partners and use the same pages as NIEC's teams. No "What NIEC
// needs from you" (tasks are tasks, "Assigned to you" / "Assigned by you" on the portal's own Today); "Your account manager"; Today,
// Dashboard and All Students are the portal's own pages as a branch has them, and the agent opens the same student card, all scoped to its
// own students, with no University Partner, partner, NIEC rate or share. The agent changes no cell; on the card it writes notes, uploads
// its documents, gives and answers tasks, finds courses and shortlists; step by step: Add student, Shortlist, Documents, Request
// application submission (one task to NIEC, confirmed first). Made-up students and accounts only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const Teams = require('../shared/teams');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const RP = 'RECEIVING PARTNER';
const UP = 'UNIVERSITY PARTNER';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t) {
  const root = tempDir('niec-agent-84-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  const other = demo.agents[1];
  delete agent.niecContact; // set by Admin in the test
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  const mine = sheet.rows.find((r) => r[RP] === agent.name);
  const theirs = sheet.rows.find((r) => r[RP] === other.name);
  const office = sheet.rows.find((r) => r[RP] === 'Head Office' && r[S] === 'Application Stage');
  assert.ok(mine && theirs && office, 'the demo has an agent student of each kind');
  // The agent's student goes through a B2B partner: its name must never reach the agent.
  mine[UP] = 'Adventus';
  theirs[UP] = 'Adventus';
  // Only the tasks this test gives: the demo's own tasks for the agent are taken off.
  Object.values(demo.cards).forEach((c) => { c.tasks = (c.tasks || []).filter((x) => x.team !== 'agent'); });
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
  const client = async (username) => {
    let cookie = '';
    const call = async (method, url, body, raw) => {
      const headers = { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...(cookie ? { cookie } : {}) };
      const res = await fetch(base + url, { method, redirect: 'manual', headers, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const buf = Buffer.from(await res.arrayBuffer());
      const text = buf.toString('utf8');
      let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text, buf, headers: res.headers };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in`);
    return call;
  };
  return { agent, other, mine, theirs, office, client };
}

const noPartner = (label, r) => {
  const t = r.text || JSON.stringify(r.json);
  assert.ok(!/Adventus|Awarded|UNIVERSITY PARTNER|universityPartner/i.test(t), `${label}: no partner reaches the agent`);
};

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('answer 84: no "What NIEC needs from you"; "Your account manager"; the agent menu is the teams\' own pages', () => {
  const files = ['student-details/agent-page.js', 'student-details/today-page.js', 'student-details/student-page.js', 'student-details/agent-admin.js', 'student-details/agent-shared.js', 'student-details/agent-portal.js', 'student-details/app.js', 'shared/header.js', 'student-details/agent.html'];
  for (const f of files) {
    const s = read(f);
    assert.ok(!/NIEC needs from you/i.test(s), `${f}: no "What NIEC needs from you"`);
    assert.ok(!/contact at NIEC/i.test(s), `${f}: "Your account manager", not "contact at NIEC"`);
  }
  assert.ok(!fs.existsSync(path.join(ROOT, 'student-details', 'agent-news.js')), 'the agent page\'s own bell is gone');
  assert.match(read('student-details/today-page.js'), /'Your account manager'/);
  assert.match(read('student-details/today-page.js'), /'Business Development, NIEC'/);
  const admin = read('student-details/agent-admin.js');
  assert.match(admin, /<h3>Account manager<\/h3>/);
  assert.match(admin, /The person at NIEC \(Business Development\) who looks after this agent/);
  // The menu: Today, Dashboard, All Students, Booking, Universities, Commission, My team; the teams' own addresses and icons.
  const header = read('shared/header.js');
  assert.match(header, /agent: \[\['today', '\/today', 'Today'\], \['dashboard', '\/my-dashboard', 'Dashboard'\], \['sheet', '\/students', 'All Students'\], \['bookings', '\/agent\/booking', 'Booking'\], \['factfile', '\/universities', 'Universities'\], \['commission', '\/agent\/commission', 'Commission'\], \['team', '\/agent\/team', 'My team'\]\]/);
  // The agent's own page keeps only Booking, Commission and My team.
  const page = read('student-details/agent-page.js');
  assert.match(page, /const PAGES = \{ bookings: booking, commission, team \};/);
  assert.ok(!/addStudentWindow|function today\(|function dashboard\(|function students\(|function student\(/.test(page));
  // No em or en dash in the files of this change.
  for (const f of [...files, 'student-details/fact-finder.js', 'student-details/universities-page.js', 'student-details/my-dashboard-page.js', 'student-details/simple-card.css', 'student-details/all-students.css', 'student-details/agent-sic.js', 'shared/teams.js']) assert.ok(!/[\u2013\u2014]/.test(read(f)), f);
});

test('answer 84: the team rules: an agent reads like a branch of its own students, one view per agent, no partner, source or remarks', () => {
  const a1 = { role: 'agent', agent: 'a00000000001', username: 'x1' };
  const a2 = { role: 'agent', agent: 'a00000000002', username: 'x2' };
  assert.notStrictEqual(Teams.viewKey(a1), Teams.viewKey(a2), 'the served sheet is never shared between two agents');
  assert.strictEqual(Teams.viewKey(a1), Teams.viewKey({ ...a1, username: 'x3' }), 'one view for the logins of one agent');
  const team = Teams.teamOf(a1);
  assert.ok(team && team.agent && team.readOnly);
  assert.ok(Teams.isReadOnly(a1));
  const tabs = Teams.cardTabs(a1, {}, false);
  assert.deepStrictEqual(tabs.tabs, ['profile', 'application', 'mock']);
  assert.deepStrictEqual(tabs.edit, { profile: false, application: false, mock: false });
  assert.strictEqual(tabs.upload.application, true);
  assert.strictEqual(tabs.shortlist, true);
  ['RECEIVING PARTNER', 'STUDENT SOURCE', 'REMARKS'].forEach((c) => assert.ok(Teams.AGENT_HIDDEN.has(c), c));
  // With no agent login rule set (a test of the rules alone), the server side sees no row.
  assert.strictEqual(Teams.seesRow(a1, { _id: 'r1', 'RECEIVING PARTNER': 'Somebody' }), false);
});

test('answer 84: the agent works on the portal\'s own pages, scoped to its own students, and changes no cell', async (t) => {
  const { agent, mine, theirs, office, client } = await demoServer(t);
  const ag = await client('agentowner');
  const other = await client('otheragent');
  // Pages: Today, Dashboard, All Students and the card are the portal's own; the old agent pages go to them.
  const pages = { '/today': 'today.html', '/my-dashboard': 'my-dashboard.html', '/students': 'index.html', [`/student?id=${mine._id}`]: 'student.html' };
  for (const [url, file] of Object.entries(pages)) {
    const r = await ag('GET', url);
    assert.strictEqual(r.status, 200, url);
    const want = fs.readFileSync(path.join(ROOT, 'student-details', file), 'utf8').match(/<title>[^<]*<\/title>/)[0];
    assert.ok(r.text.includes(want), `${url} is ${file}`);
  }
  for (const [from, to] of [['/agent/today', '/today'], ['/agent', '/today'], ['/', '/today']]) assert.ok(String((await ag('GET', from)).headers.get('location') || '').endsWith(to), from);
  assert.notStrictEqual((await ag('GET', '/agent-news.js')).status, 200, 'the old bell script is not served');
  // All Students: the agent's rows only, never another agent's or NIEC's, no partner, source, remarks or stage-tab columns; no save.
  const data = await ag('GET', '/api/data');
  const rows = data.json.sheets.flatMap((s) => s.rows);
  assert.ok(rows.some((r) => r._id === mine._id) && !rows.some((r) => r._id === theirs._id || r._id === office._id));
  data.json.sheets.forEach((s) => ['UNIVERSITY PARTNER', 'RECEIVING PARTNER', 'STUDENT SOURCE', 'REMARKS', 'PAYMENT DATE', 'CAS RECEIVED DATE', 'VISA RECEIVED DATE'].forEach((c) => assert.ok(!s.columns.includes(c), c)));
  noPartner('sheet', data);
  const otherRows = (await other('GET', '/api/data')).json.sheets.flatMap((s) => s.rows);
  assert.ok(!otherRows.some((r) => r._id === mine._id), 'the other agent\'s sheet never has this agent\'s student');
  const save = await ag('POST', '/api/data', { revision: data.json.revision, sheets: data.json.sheets.map((s) => ({ ...s, rows: s.rows.map((r) => (r._id === mine._id ? { ...r, [S]: 'CAS Stage' } : r)) })) });
  assert.strictEqual(save.status, 403, 'no cell is changed from an agent\'s All Students');
  // Presence and live events never name NIEC's people to an agent.
  const pres = await ag('POST', '/api/presence', { sheetId: data.json.sheets[0].id });
  assert.deepStrictEqual(pres.json.peers, []);
  // The card: the Simple card's answer, its own student only, what the agent may do.
  const c = await ag('GET', `/api/cards/${mine._id}`);
  assert.strictEqual(c.status, 200);
  assert.strictEqual(c.json.can.agent, true);
  assert.strictEqual(c.json.can.edit, false);
  assert.strictEqual(c.json.can.source, false);
  assert.strictEqual(c.json.can.intake, false);
  assert.deepStrictEqual(c.json.assignTeams.map((x) => x.id), ['niec'], 'the agent gives tasks to NIEC only');
  assert.ok(!Object.keys(c.json.card.profile).some((k) => /^source/i.test(k)), 'no Student Source');
  assert.strictEqual(c.json.student.source, '');
  noPartner('card', c);
  assert.strictEqual((await other('GET', `/api/cards/${mine._id}`)).status, 404);
  // Nothing else on the card is changed by an agent: stage, dates, profile, source, intake.
  for (const [url, body] of [[`/api/cards/${mine._id}/sheet`, { fields: { 'PAYMENT DATE': '2026-12-01' } }], [`/api/cards/${mine._id}/profile`, { dob: '2000-01-01' }], [`/api/cards/${mine._id}/source`, { source: 'Visitor' }], [`/api/cards/${mine._id}/intake`, { sheetId: 'x' }], [`/api/cards/${mine._id}/payments`, { amount: 1 }]]) {
    const r = await ag('POST', url, body);
    assert.strictEqual(r.status, 403, url);
  }
  // Notes: its own; another's note is never removed by it.
  const n = await ag('POST', `/api/cards/${mine._id}/notes`, { text: 'Spoke to the student today.' });
  assert.strictEqual(n.status, 200, n.text);
  const asha = await client('asha');
  await asha('POST', `/api/cards/${mine._id}/notes`, { text: 'NIEC internal note.' });
  const niecNote = (await asha('GET', `/api/cards/${mine._id}`)).json.card.notes.find((x) => x.text === 'NIEC internal note.');
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/notes/${niecNote.id}/delete`, {})).status, 403);
  assert.ok(!JSON.stringify((await ag('GET', `/api/cards/${mine._id}`)).json).includes('NIEC internal note.'), 'NIEC\'s own notes never reach the agent');
  const ownNote = (await ag('GET', `/api/cards/${mine._id}`)).json.card.notes.find((x) => x.text === 'Spoke to the student today.');
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/notes/${ownNote.id}/delete`, {})).status, 200);
  // Shortlist: an agent takes off only a course its own people shortlisted, with nothing recorded on it.
  await asha('POST', `/api/cards/${mine._id}/options`, { universityId: 'u9', university: 'Made Up University', course: 'MSc Made Up', intake: 'January 2027' });
  const niecOpt = (await asha('GET', `/api/cards/${mine._id}`)).json.card.options.find((o) => o.course === 'MSc Made Up');
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/options/${niecOpt.id}/delete`, {})).status, 403);
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/options/${niecOpt.id}`, { applied: '2026-12-01' })).status, 403, 'NIEC records the applications');
  const added = await ag('POST', `/api/cards/${mine._id}/options`, { universityId: 'u8', university: 'Another Made Up University', course: 'BSc Made Up', intake: 'January 2027' });
  assert.strictEqual(added.status, 200, added.text);
  const own = added.json.card.options.find((o) => o.course === 'BSc Made Up');
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/options/${own.id}/delete`, {})).status, 200);
  // Today: the branch's Today, with the account manager and no "Needs attention".
  const today1 = (await ag('GET', '/api/today')).json;
  assert.strictEqual(today1.agent, true);
  assert.strictEqual(today1.branchTeam, 'agent');
  assert.deepStrictEqual(today1.sections, []);
  void agent;
});

test('answer 84: Request application submission: one task to NIEC with the shortlisted courses, confirmed first, never twice', async (t) => {
  const { mine, client } = await demoServer(t);
  const ag = await client('agentowner');
  const owner = await client('owner');
  // Not before a course is shortlisted.
  const none = await ag('POST', `/api/agent/students/${mine._id}/apply`, { options: [], confirmed: true });
  const before = (await ag('GET', `/api/cards/${mine._id}`)).json.agentSteps;
  if (!before.waiting.length) assert.strictEqual(none.status, 400);
  await ag('POST', `/api/cards/${mine._id}/options`, { universityId: 'u7', university: 'First Made Up University', course: 'MA One', intake: 'January 2027' });
  await ag('POST', `/api/cards/${mine._id}/options`, { universityId: 'u6', university: 'Second Made Up University', course: 'MA Two', intake: 'January 2027' });
  const steps = (await ag('GET', `/api/cards/${mine._id}`)).json.agentSteps;
  const pick = steps.waiting.filter((w) => /MA (One|Two)/.test(w.line));
  assert.strictEqual(pick.length, 2);
  assert.strictEqual((await ag('POST', `/api/agent/students/${mine._id}/apply`, { options: pick.map((w) => w.id) })).status, 400, 'confirmed first (answer 8)');
  const sent = await ag('POST', `/api/agent/students/${mine._id}/apply`, { options: pick.map((w) => w.id), confirmed: true });
  assert.strictEqual(sent.status, 200, sent.text);
  const tasks = (await owner('GET', `/api/cards/${mine._id}`)).json.card.tasks.filter((x) => /Please submit the application for:/.test(x.text));
  assert.strictEqual(tasks.length, 1, 'one task');
  assert.strictEqual(tasks[0].team, 'head');
  assert.match(tasks[0].text, /\n1\. MA One at First Made Up University\n2\. MA Two at Second Made Up University$/);
  assert.strictEqual((await ag('POST', `/api/agent/students/${mine._id}/apply`, { options: [pick[0].id], confirmed: true })).status, 409, 'not asked twice while open');
  // Nothing is filled in by itself: the courses are not given to the Application Team, the stage does not move.
  const after = (await owner('GET', `/api/cards/${mine._id}`)).json;
  assert.ok(after.card.options.filter((o) => /MA (One|Two)/.test(o.course)).every((o) => !o.sent && !o.partner));
  assert.strictEqual(after.student.row[S], mine[S]);
  // Once NIEC has done it, the courses may be asked for again.
  assert.strictEqual((await owner('POST', `/api/cards/${mine._id}/tasks/${tasks[0].id}`, { done: true, finish: { note: 'Submitted.' } })).status, 200);
  assert.strictEqual((await ag('GET', `/api/cards/${mine._id}`)).json.agentSteps.requested, true, 'the step stays ticked');
});

test('answer 84: the front end: All Students for an agent, the card\'s steps and the request window', () => {
  const app = read('student-details/app.js');
  assert.match(app, /const agentOwn = \(\) => Boolean\(me && me\.role === 'agent'\);/);
  assert.match(app, /if \(agentOwn\(\)\) \{ addAgentStudent\(\); return; \}/);
  assert.match(app, /if \(agentOwn\(\)\) offices\.splice\(0, offices\.length, 'agent'\)/);
  // BD round 2 (11 Dec 2026): for Business Development too.
  assert.match(app, /\(c === 'APPLICATION STATUS' && !agentOwn\(\) && !bdOwn\(\)\)/, 'a click on the stage opens the card for an agent');
  const card = read('student-details/student-page.js');
  assert.match(card, /function agentSteps\(\)/);
  assert.match(card, /\['Student added', true, null\]/);
  assert.match(card, /'Request application submission'/);
  assert.match(card, /'Check before sending'/);
  assert.match(card, /Shortlist a course first: press "Find course"\./);
  assert.match(card, /if \(data\.can\.agent\) return \[\]; \/\/ an agent's students are its own/);
  const ff = read('student-details/fact-finder.js');
  assert.match(ff, /state\.agent = Boolean\(me && me\.role === 'agent'\)/);
  assert.match(ff, /list\.length && !state\.agent \? \['Share options with the student'/);
});
