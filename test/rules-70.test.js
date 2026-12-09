// The owner's decisions of 9 Dec 2026 (CLAUDE.md answer 70), replacing parts of answers 68 and 69:
//   1. (As the owner clarified it, 9 Dec 2026) The University Partner is changed by Admin, the Manager and the Application Team only,
//      from the partners that represent the university (or any other); refused on the server for every other team, which never sees it.
//      Add application fills it from Apply through for every team. Apply through is changed by those three.
//   2. "Assign to the Application Team" sends the university and the course only; the course goes through the route Admin set on
//      Apply through, which the Application Team reads on the task. Admin may still choose the partner.
//   3. A Student Source is never moved from one branch to another branch, except by Admin.
//   4. Tasks never cross branches: "Who should do it?" offers only the student's own branch; the server refuses a new task, a reassign
//      or an edit that gives a task to another branch; a branch never opens another branch's student, an old task notwithstanding; the
//      old tasks given across branches are counted for Admin (Today's work list "Tasks given to another branch").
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
const { launchOffline } = require('./helpers/offline-browser');
const { freePort } = require('./helpers/free-port');
const Teams = require('../shared/teams');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const SRC = 'STUDENT SOURCE';
const P = 'UNIVERSITY PARTNER';
const ASTON = 'Aston University ONCAMPUS Centre'; // on Apply through, through Apply Board
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// The demo with: a Palpa Branch student (Inquiry), a Chitwan Branch student (Application Stage), and two old tasks given to the Chitwan
// Branch before answer 70: one about the Palpa student, one about a Head Office student.
async function demoServer(t) {
  const root = tempDir('niec-rules-70-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  const palpaRow = sheet.rows.find((r) => r[S] === 'Inquiry' && r[SRC] === 'Pokhara Branch');
  palpaRow[SRC] = 'Palpa Branch';
  const chitwanRow = sheet.rows.find((r) => r[S] === 'Application Stage' && r[SRC] === 'Chitwan Branch');
  const officeRow = sheet.rows.find((r) => r[S] === 'Application Stage' && r[SRC] === 'Social Media');
  const oldTask = (text) => ({ id: crypto.randomBytes(6).toString('hex'), team: 'chitwan', text, priority: 'high', by: 'Owner Demo', at: new Date().toISOString(), done: false, doneBy: '', doneAt: '', comments: [] });
  [[palpaRow, 'Old task about a Palpa student'], [officeRow, 'Old task about a Head Office student']].forEach(([row, text]) => {
    const c = demo.cards[row._id] || {};
    demo.cards[row._id] = { ...c, tasks: [...(c.tasks || []), oldTask(text)] };
  });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']), person('palpa', 'staff', ['palpa'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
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
  return { base, rows: sheet.rows, palpaRow, chitwanRow, officeRow, client };
}

test('the rules: the partner is Admin\'s, the Manager\'s and the Application Team\'s, branch-to-branch source moves are Admin\'s, and a task\'s teams per student', () => {
  const owner = { role: 'admin' }; const chief = { role: 'manager' };
  const team = (d) => ({ role: 'staff', departments: [d] });
  assert.ok(Teams.setsPartner(owner) && Teams.setsPartner(chief) && Teams.setsPartner(team('application')));
  assert.ok(Teams.canEdit(team('application'), P, { [S]: 'Application Stage', [SRC]: 'Chitwan Branch' }));
  ['mock', 'followup', 'chitwan', 'palpa'].forEach((d) => {
    assert.ok(!Teams.setsPartner(team(d)), d);
    assert.ok(!Teams.canEdit(team(d), P, { [S]: 'Application Stage', [SRC]: 'Chitwan Branch' }), d);
  });
  assert.ok(!Teams.setsPartner({ role: 'student' }), 'a student login never');
  // The source: branch to branch Admin only; into or out of a branch as answer 64.
  [chief, team('application'), team('mock'), team('followup'), team('chitwan')].forEach((x) => assert.match(Teams.branchMoveRefusal(x, 'Palpa Branch', 'Chitwan Branch'), /not moved from one branch to another branch/));
  assert.strictEqual(Teams.branchMoveRefusal(owner, 'Palpa Branch', 'Chitwan Branch'), '');
  assert.strictEqual(Teams.branchMoveRefusal(team('application'), 'Visitor', 'Chitwan Branch'), '');
  assert.strictEqual(Teams.branchMoveRefusal(team('chitwan'), 'Chitwan Branch', 'Visitor'), '');
  // The teams of a task, per student.
  const list = ['application', 'mock', 'followup', 'chitwan', 'pokhara', 'palpa', 'butwal'].map((id) => ({ id })).concat({ id: 'head' });
  const ids = (row) => Teams.taskTeamsForRow(list, row).map((x) => x.id);
  assert.deepStrictEqual(ids({ [SRC]: 'Palpa Branch' }), ['application', 'mock', 'followup', 'palpa', 'head']);
  assert.deepStrictEqual(ids({ [SRC]: 'Social Media' }), ['application', 'mock', 'followup', 'head']);
  assert.deepStrictEqual(ids({}), ['application', 'mock', 'followup', 'head']);
  assert.ok(Teams.taskCrossesBranch('chitwan', { [SRC]: 'Palpa Branch' }) && Teams.taskCrossesBranch('chitwan', { [SRC]: 'Visitor' }) && !Teams.taskCrossesBranch('chitwan', { [SRC]: 'Chitwan Branch' }) && !Teams.taskCrossesBranch('application', { [SRC]: 'Palpa Branch' }));
});

test('the server: the partner, Assign with no partner, the source between branches and tasks across branches', { timeout: 240000 }, async (t) => {
  const { rows, palpaRow, chitwanRow, officeRow, client } = await demoServer(t);
  const owner = await client('owner');
  const chief = await client('chief');
  const asha = await client('asha');
  const bikram = await client('bikram');
  const sunita = await client('sunita');
  const chitwan = await client('chitwan');
  const palpa = await client('palpa');
  const card = (call, id) => call('GET', `/api/cards/${id}`);

  // ---- 1. The University Partner: changed by owner, chief and asha; refused for bikram, sunita, chitwan and palpa ----
  const mockRow = rows.find((r) => r[S] === 'Mock Stage' && r[SRC] === 'Reference');
  const inquiry = rows.find((r) => r[S] === 'Inquiry' && r[SRC] === 'Social Media');
  for (const [name, call, row] of [['bikram', bikram, mockRow], ['sunita', sunita, inquiry], ['chitwan', chitwan, chitwanRow], ['palpa', palpa, palpaRow]]) {
    const r = await call('POST', `/api/cards/${row._id}/sheet`, { fields: { [P]: 'Navitas' } });
    assert.strictEqual(r.status, 403, `${name}: ${r.text}`);
    assert.match(r.json.error, /Only Admin, the Manager and the Application Team change the University Partner/);
    // Add application with a partner, too.
    const a = await call('POST', `/api/cards/${row._id}/options`, { university: 'University of Made Up', course: 'MSc Test', partner: 'Navitas' });
    assert.strictEqual(a.status, 403, `${name} add application with a partner: ${a.text}`);
  }
  for (const [name, call, partner] of [['chief', chief, 'Adventus'], ['asha', asha, 'Apply Board'], ['owner', owner, 'Navitas']]) {
    const r = await call('POST', `/api/cards/${officeRow._id}/sheet`, { fields: { [P]: partner } });
    assert.strictEqual(r.status, 200, `${name}: ${r.text}`);
    assert.strictEqual((await card(owner, officeRow._id)).json.student.row[P], partner, name);
  }
  // Add application without a partner, at a university with no Apply through entry: nothing to fill in.
  const added = await asha('POST', `/api/cards/${officeRow._id}/options`, { university: 'University of Made Up', course: 'MSc Test', applied: today(), note: 'Added by hand: applied outside the portal' });
  assert.strictEqual(added.status, 200, added.text);
  const addedOpt = added.json.card.options.find((o) => o.university === 'University of Made Up');
  assert.strictEqual(addedOpt.partner || '', '');
  // Changing an application's partner: Admin, the Manager and the Application Team; never the other teams.
  assert.strictEqual((await asha('POST', `/api/cards/${officeRow._id}/options/${addedOpt.id}`, { partner: 'Adventus' })).status, 200);
  assert.strictEqual((await chief('POST', `/api/cards/${officeRow._id}/options/${addedOpt.id}`, { partner: 'Apply Board' })).status, 200);
  assert.strictEqual((await owner('POST', `/api/cards/${officeRow._id}/options/${addedOpt.id}`, { partner: 'Navitas' })).status, 200);
  // A branch adds applications on its own students, but never gives or changes their partner.
  const branchAdd = await chitwan('POST', `/api/cards/${chitwanRow._id}/options`, { university: 'University of Made Up Too', course: 'MSc Test', applied: today() });
  assert.strictEqual(branchAdd.status, 200, branchAdd.text);
  const branchOpt = branchAdd.json.card.options.find((o) => o.university === 'University of Made Up Too');
  const branchChange = await chitwan('POST', `/api/cards/${chitwanRow._id}/options/${branchOpt.id}`, { partner: 'Navitas' });
  assert.strictEqual(branchChange.status, 403, 'a branch');
  assert.match(branchChange.json.error, /Only Admin, the Manager and the Application Team/);

  // ---- 1b. The partners that represent a university, for the box (Admin, the Manager, the Application Team only) ----
  const rep = async (call, uni) => ((await call('GET', `/api/application-partners?u=${encodeURIComponent(uni)}`)).json.universities || {})[uni];
  for (const call of [owner, chief, asha]) {
    const x = await rep(call, ASTON);
    assert.deepStrictEqual(x.represents, ['Apply Board', 'Adventus'], 'Apply through\'s own partner first, then the other that lists it');
    assert.strictEqual(x.preferred, 'Apply Board');
  }
  for (const call of [bikram, sunita, chitwan, palpa]) assert.strictEqual(await rep(call, ASTON), undefined, 'nothing for the other teams');

  // ---- 1c. Add application fills the partner from Apply through, for every team; the team that does not see it is never sent it ----
  const byBranch = await chitwan('POST', `/api/cards/${chitwanRow._id}/options`, { university: ASTON, course: 'Pre-Masters Test', applied: today(), note: 'Added by hand: applied outside the portal' });
  assert.strictEqual(byBranch.status, 200, byBranch.text);
  assert.ok(!/Apply Board|Adventus/.test(byBranch.text), 'the branch\'s answer names no partner');
  assert.ok(!/Apply Board|Adventus/.test((await card(chitwan, chitwanRow._id)).text), 'nor its card');
  const filled = (await card(owner, chitwanRow._id)).json.card.options.find((o) => o.course === 'Pre-Masters Test');
  assert.strictEqual(filled.partner, 'Apply Board', 'filled from Apply through');
  const byAsha = await asha('POST', `/api/cards/${officeRow._id}/options`, { university: ASTON, course: 'Foundation Test', applied: today(), partner: 'Adventus' });
  assert.strictEqual(byAsha.json.card.options.find((o) => o.course === 'Foundation Test').partner, 'Adventus', 'the Application Team may choose another');
  // A shortlisted course (no application day or answer) is not given one: Assign gives it its route.
  const shortOnly = await chitwan('POST', `/api/cards/${chitwanRow._id}/options`, { university: ASTON, course: 'Shortlist Only' });
  assert.strictEqual(shortOnly.status, 200, shortOnly.text);
  assert.strictEqual(((await card(owner, chitwanRow._id)).json.card.options.find((o) => o.course === 'Shortlist Only').partner || ''), '');

  // ---- 1d. Partners, Apply through: changed by Admin, the Manager and the Application Team; nobody else ----
  const AT = 'aston-university';
  const atList = async (call) => (await call('GET', '/api/apply-through')).json;
  for (const [name, call] of [['owner', owner], ['chief', chief], ['asha', asha]]) {
    assert.strictEqual((await atList(call)).canChange, true, name);
    const r = await call('POST', `/api/apply-through/${AT}`, { partner: 'Adventus' });
    assert.strictEqual(r.status, 200, `${name}: ${r.text}`);
    assert.strictEqual((await call('POST', `/api/apply-through/${AT}`, { partner: 'Real Dreams Educational Consultancy' })).status, 200, name);
  }
  assert.strictEqual((await atList(bikram)).canChange, false, 'the Mock Team looks');
  for (const [name, call] of [['bikram', bikram], ['sunita', sunita], ['chitwan', chitwan], ['palpa', palpa]]) {
    const r = await call('POST', `/api/apply-through/${AT}`, { partner: 'Adventus' });
    assert.strictEqual(r.status, 403, `${name}: ${r.text}`);
  }
  assert.strictEqual((await asha('GET', '/apply-through')).status, 200, 'the Application Team opens the page');
  assert.strictEqual((await asha('GET', '/b2b-partners')).status, 302, 'but not the other Partners pages');
  assert.deepStrictEqual((await asha('GET', '/api/partner-access')).json.pages, ['applyThrough']);
  for (const call of [sunita, chitwan]) assert.strictEqual((await call('GET', '/apply-through')).status, 302);
  // A team that does not change the partner still changes the University and the Course: the partner then follows the new university's
  // application (the partner it was given).
  const uniChange = await chitwan('POST', `/api/cards/${chitwanRow._id}/sheet`, { fields: { 'UNIVERSITY NAME': ASTON, 'COURSE NAME': 'Pre-Masters Test' } });
  assert.strictEqual(uniChange.status, 200, uniChange.text);
  assert.ok(!/Apply Board/.test(uniChange.text), 'never told the partner');
  const afterUni = (await card(owner, chitwanRow._id)).json.student.row;
  assert.deepStrictEqual([afterUni['UNIVERSITY NAME'], afterUni[P]], [ASTON, 'Apply Board'], 'the partner that application was given');

  // ---- 2. Assign to the Application Team with no partner ----
  const shortlist = async (call, row, course) => {
    const r = await call('POST', `/api/cards/${row._id}/options`, { university: ASTON, course });
    assert.strictEqual(r.status, 200, r.text);
    return r.json.card.options.find((o) => o.course === course);
  };
  // What the window is told: Admin chooses; the Application Team and the Manager read the route; the others nothing.
  const ap = async (call) => (await call('GET', `/api/application-partners?u=${encodeURIComponent(ASTON)}`)).json;
  assert.strictEqual((await ap(owner)).choose, true);
  assert.strictEqual((await ap(asha)).choose, false);
  assert.strictEqual((await ap(asha)).universities[ASTON].suggested, 'Apply Board');
  assert.strictEqual((await ap(chief)).choose, false);
  for (const call of [sunita, chitwan, bikram]) assert.deepStrictEqual(await ap(call), { choose: false, b2b: [], universities: {} });
  // Sunita sends with no partner: one Apply task, the course goes through Apply Board (Admin's route).
  const o1 = await shortlist(sunita, inquiry, 'Foundation in Business');
  const sent = await sunita('POST', `/api/cards/${inquiry._id}/options/send`, { ids: [o1.id], note: '' });
  assert.strictEqual(sent.status, 200, sent.text);
  const opt1 = (await card(owner, inquiry._id)).json.card.options.find((o) => o.id === o1.id);
  assert.strictEqual(opt1.partner, 'Apply Board');
  const appTask = (await asha('GET', '/api/tasks')).json.tasks.find((x) => x.studentId === inquiry._id && /^Apply to/.test(x.text));
  assert.ok(appTask, 'the Application Team has the task');
  assert.match(JSON.stringify(appTask.comments), /through Apply Board/, 'and reads the partner Admin set');
  // A branch sends for its own student with no partner; a university not on Apply through goes with "no partner yet".
  const own = rows.find((r) => r[S] === 'Inquiry' && r[SRC] === 'Chitwan Branch');
  const o2 = (await chitwan('POST', `/api/cards/${own._id}/options`, { university: 'University of Nowhere Real', course: 'BA Test' })).json.card.options.find((o) => o.course === 'BA Test');
  const sent2 = await chitwan('POST', `/api/cards/${own._id}/options/send`, { ids: [o2.id] });
  assert.strictEqual(sent2.status, 200, sent2.text);
  const t2 = (await asha('GET', '/api/tasks')).json.tasks.find((x) => x.studentId === own._id && /^Apply to/.test(x.text));
  assert.match(JSON.stringify(t2.comments), /through no partner yet \(set it on Partners, Apply through\)/);
  assert.ok(!/through/.test(JSON.stringify((await chitwan('GET', '/api/tasks')).json.tasks.filter((x) => x.studentId === own._id))), 'the branch reads no partner');
  // A partner of their own is refused (asha, chief); Admin's choice is kept.
  const o3 = await shortlist(asha, officeRow, 'Pre-Masters Business');
  assert.strictEqual((await asha('POST', `/api/cards/${officeRow._id}/options/send`, { ids: [o3.id], partners: { [o3.id]: 'Adventus' } })).status, 403);
  assert.strictEqual((await chief('POST', `/api/cards/${officeRow._id}/options/send`, { ids: [o3.id], partners: { [o3.id]: 'Adventus' } })).status, 403);
  const byOwner = await owner('POST', `/api/cards/${officeRow._id}/options/send`, { ids: [o3.id], partners: { [o3.id]: 'Adventus' } });
  assert.strictEqual(byOwner.status, 200, byOwner.text);
  assert.strictEqual((await card(owner, officeRow._id)).json.card.options.find((o) => o.id === o3.id).partner, 'Adventus');

  // ---- 3. The Student Source between branches ----
  const src = (call, row, source) => call('POST', `/api/cards/${row._id}/source`, { source, detail: '', platform: '', way: '', remarks: '' });
  const moved = await src(palpa, palpaRow, 'Chitwan Branch');
  assert.strictEqual(moved.status, 403, moved.text);
  assert.match(moved.json.error, /not moved from one branch to another branch/);
  assert.strictEqual((await src(chief, palpaRow, 'Chitwan Branch')).status, 403, 'not the Manager');
  assert.strictEqual((await src(chitwan, chitwanRow, 'Palpa Branch')).status, 403, 'not the branch with its own student');
  assert.strictEqual((await src(asha, chitwanRow, 'Palpa Branch')).status, 403, 'not the Application Team');
  assert.strictEqual((await card(owner, palpaRow._id)).json.student.source, 'Palpa Branch', 'nothing moved');
  // Into a branch and out of one stay allowed (answer 64).
  const into = rows.find((r) => r[S] === 'Application Stage' && r[SRC] === 'Events');
  assert.strictEqual((await src(asha, into, 'Palpa Branch')).status, 200, 'into a branch');
  assert.strictEqual((await src(asha, into, 'Events')).status, 200, 'out of a branch');
  // Admin, for a real mistake.
  const fix = await src(owner, into, 'Chitwan Branch');
  assert.strictEqual(fix.status, 200);
  assert.strictEqual((await src(owner, into, 'Palpa Branch')).status, 200, 'Admin moves between branches');
  assert.strictEqual((await card(owner, into._id)).json.student.source, 'Palpa Branch');

  // ---- 4. Tasks never cross branches ----
  // The team list per student, as the card sends it.
  const teamsOn = async (call, row) => (await card(call, row._id)).json.assignTeams.map((x) => x.id);
  const isBranch = (id) => Teams.isBranchTeam(id);
  assert.deepStrictEqual((await teamsOn(owner, palpaRow)).filter(isBranch), ['palpa'], 'Admin: only the Palpa student\'s own branch');
  assert.deepStrictEqual((await teamsOn(chief, palpaRow)).filter(isBranch), ['palpa'], 'the Manager too');
  assert.deepStrictEqual((await teamsOn(asha, chitwanRow)).filter(isBranch), ['chitwan'], 'a team: the Chitwan student\'s branch');
  assert.deepStrictEqual((await teamsOn(owner, officeRow)).filter(isBranch), [], 'a Head Office student: no branch');
  assert.ok((await teamsOn(owner, officeRow)).includes('application') && (await teamsOn(owner, officeRow)).includes('mock'), 'the teams as before');
  // The server refuses a new task, a reassign and an edit to another branch.
  const give = (call, row, team) => call('POST', `/api/cards/${row._id}/tasks`, { team, text: 'Please call the student' });
  const refusedNew = await give(owner, palpaRow, 'chitwan');
  assert.strictEqual(refusedNew.status, 403, refusedNew.text);
  assert.match(refusedNew.json.error, /never go to another branch/);
  assert.strictEqual((await give(asha, officeRow, 'chitwan')).status, 403, 'a Head Office student: no branch');
  assert.strictEqual((await give(owner, palpaRow, 'palpa')).status, 200, 'the student\'s own branch');
  const appT = await give(owner, palpaRow, 'application');
  assert.strictEqual(appT.status, 200);
  const tid = appT.json.card.tasks[appT.json.card.tasks.length - 1].id;
  const hand = await owner('POST', `/api/cards/${palpaRow._id}/tasks/${tid}`, { handTo: 'chitwan', reason: 'Wrong branch on purpose' });
  assert.strictEqual(hand.status, 403, 'no reassign to another branch');
  assert.strictEqual((await owner('POST', `/api/cards/${palpaRow._id}/tasks/${tid}`, { handTo: 'palpa', reason: 'Their own student' })).status, 200, 'to its own branch');
  const oldOne = (await card(owner, palpaRow._id)).json.card.tasks.find((x) => x.text === 'Old task about a Palpa student');
  assert.strictEqual((await owner('POST', `/api/cards/${palpaRow._id}/tasks/${oldOne.id}`, { text: 'Edited words' })).status, 403, 'an old cross-branch task is reassigned, not edited');

  // ---- A branch never opens another branch's student, an old task notwithstanding ----
  assert.strictEqual((await card(chitwan, palpaRow._id)).status, 404, 'the Palpa student');
  assert.strictEqual((await card(chitwan, officeRow._id)).status, 404, 'the Head Office student');
  const ct = (await chitwan('GET', '/api/tasks')).json.tasks;
  assert.ok(!ct.some((x) => [palpaRow._id, officeRow._id].includes(x.studentId)), 'nor its tasks on Today and the bell');
  const search = (await chitwan('GET', `/api/students/search?q=${encodeURIComponent(palpaRow['FIRST NAME'])}&wide=1`)).json.students;
  assert.ok(!search.some((s) => s.id === palpaRow._id), 'nor in search');
  assert.strictEqual((await chitwan('POST', `/api/cards/${palpaRow._id}/tasks/${oldOne.id}`, { comment: 'Hello' })).status, 404, 'nor comments on it');
  // Palpa sees its own student and the old task's student is Palpa's (the task itself stays stored, for Admin to reassign).
  assert.strictEqual((await card(palpa, palpaRow._id)).status, 200);

  // ---- Admin's count of the old tasks given across branches ----
  const work = (await owner('GET', '/api/today')).json.work;
  const cross = work.find((w) => w.key === 'crossBranch');
  assert.ok(cross, 'Admin has the list');
  assert.strictEqual(cross.count, 2, JSON.stringify(cross));
  assert.deepStrictEqual(cross.students.map((s) => s.id).sort(), [palpaRow._id, officeRow._id].sort());
  assert.ok(cross.students.every((s) => /given to Chitwan Branch \(1 open\)/.test(s.detail)), JSON.stringify(cross.students));
  // And on the card's Details to check, for Admin and the Manager only.
  const isCross = (c) => /^task-branch:/.test(c.key);
  assert.match((await card(owner, officeRow._id)).json.checks.find(isCross).text, /given to Chitwan Branch, but this student is of no branch/);
  assert.ok((await card(chief, officeRow._id)).json.checks.some(isCross));
  assert.ok(!(await card(asha, officeRow._id)).json.checks.some(isCross), 'not for a team');
  // Reassigned, it leaves the list.
  assert.strictEqual((await owner('POST', `/api/cards/${palpaRow._id}/tasks/${oldOne.id}`, { handTo: 'palpa', reason: 'The student is Palpa\'s' })).status, 200);
  assert.strictEqual((await owner('GET', '/api/today')).json.work.find((w) => w.key === 'crossBranch').count, 1);
});

test('the windows: Assign with no partner, Admin still chooses, and the source between branches refused on the card', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, rows, palpaRow, client } = await demoServer(t);
  const open = async (username) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: PASSWORD } })).ok());
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
    return { page, errors };
  };
  const inquiry = rows.find((r) => r[S] === 'Inquiry' && r[SRC] === 'Social Media');
  const sunitaApi = await client('sunita');
  assert.strictEqual((await sunitaApi('POST', `/api/cards/${inquiry._id}/options`, { university: ASTON, course: 'Foundation in Business' })).status, 200);
  // The Follow-up Team: no partner box, the button ready at once; the task is given.
  {
    const { page, errors } = await open('sunita');
    await page.goto(`/student?id=${inquiry._id}#options`);
    await page.getByRole('button', { name: 'Assign to the Application Team' }).first().click();
    const win = page.locator('dialog[open]').first();
    const go = win.getByRole('button', { name: /Assign 1 course to the Application Team/ });
    await go.waitFor();
    await page.waitForFunction(() => { const b = [...document.querySelectorAll('dialog[open] button')].find((x) => /Assign 1 course/.test(x.textContent)); return b && !b.disabled; });
    assert.strictEqual(await win.locator('select.oa-partner').count(), 0, 'no partner to choose');
    assert.ok(!/Applying through|Choose the partner|Apply Board/.test(await win.innerText()), 'and no partner shown');
    await go.click();
    await page.locator('.ui-toast-text', { hasText: 'Assigned to the Application Team' }).waitFor();
    assert.deepStrictEqual(errors, []);
    await page.context().close();
  }
  // The Manager, who sees the partner but does not set it, reads the route Admin set (the Application Team shares rather than shortlists,
  // and reads the route on the task: see the server test).
  const office = rows.find((r) => r[S] === 'Application Stage' && r[SRC] === 'Reference');
  const chiefApi = await client('chief');
  assert.strictEqual((await chiefApi('POST', `/api/cards/${office._id}/options`, { university: ASTON, course: 'Pre-Masters Business' })).status, 200);
  {
    const { page, errors } = await open('chief');
    await page.goto(`/student?id=${office._id}#options`);
    await page.getByRole('button', { name: 'Assign to the Application Team' }).first().click();
    const win = page.locator('dialog[open]').first();
    await win.getByText('Applying through: Apply Board to Aston University ONCAMPUS Centre (set on Apply through)').waitFor();
    assert.strictEqual(await win.locator('select.oa-partner').count(), 0);
    await win.getByRole('button', { name: 'Cancel' }).click();
    assert.deepStrictEqual(errors, []);
    await page.context().close();
  }
  // Admin still chooses (Change partner).
  {
    const { page, errors } = await open('owner');
    await page.goto(`/student?id=${office._id}#options`);
    await page.getByRole('button', { name: 'Assign to the Application Team' }).first().click();
    const win = page.locator('dialog[open]').first();
    await win.getByText(/Applying through: Apply Board/).waitFor();
    assert.strictEqual(await win.locator('select.oa-partner').count(), 1, 'Admin has the partner list');
    await win.getByRole('button', { name: 'Cancel' }).click();
    assert.deepStrictEqual(errors, []);
    await page.context().close();
  }
  // The Palpa branch cannot move its student to Chitwan on Edit profile: said in the window, nothing saved.
  {
    const { page, errors } = await open('palpa');
    await page.goto(`/student?id=${palpaRow._id}`);
    const edit = page.locator('.lg-profile, .nc-profile, #view').getByRole('button', { name: /^Edit( profile)?$/ }).first();
    await edit.click();
    const win = page.locator('dialog[open]').first();
    await win.locator('select').first().waitFor();
    // The picker: Branch, then Chitwan.
    const where = win.locator('select').filter({ has: page.locator('option', { hasText: 'Head Office' }) }).first();
    await where.selectOption('Branch');
    const which = win.locator('select').filter({ has: page.locator('option', { hasText: 'Chitwan' }) }).first();
    await which.selectOption('Chitwan');
    await win.getByRole('button', { name: 'Save changes' }).click();
    await page.locator('.ui-toast-text', { hasText: 'not moved from one branch to another branch' }).waitFor();
    assert.strictEqual(await page.locator('dialog[open]').filter({ hasText: 'Change the source?' }).count(), 0, 'not even asked');
    assert.deepStrictEqual(errors, []);
    await page.context().close();
  }
  const owner = await client('owner');
  assert.strictEqual((await owner('GET', `/api/cards/${palpaRow._id}`)).json.student.source, 'Palpa Branch');
});

test('the windows (answer 70 as clarified): the Application Team chooses among the university\'s partners, Add application fills it, a branch has no box, and Apply through for the Application Team', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, chitwanRow, officeRow, client } = await demoServer(t);
  const owner = await client('owner');
  const open = async (username) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: PASSWORD } })).ok());
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
    return { page, errors };
  };
  // The Application Team: Add application fills Apply Board for Aston (Apply through), lists the university's partners first, and saves
  // another one chosen by hand.
  {
    const { page, errors } = await open('asha');
    await page.goto(`/student?id=${officeRow._id}#options`);
    await page.getByRole('button', { name: /Add application/ }).first().click();
    const win = page.locator('dialog[open]').first();
    await win.getByLabel('University').first().fill(ASTON);
    await win.getByLabel('Course').first().fill('Foundation Window Test');
    const box = win.locator('input[role="combobox"]');
    await page.waitForFunction(() => { const b = document.querySelector('dialog[open] input[role="combobox"]'); return b && b.value === 'Apply Board'; });
    await box.click();
    await win.locator('.p-pick-g', { hasText: `Represents ${ASTON}` }).waitFor();
    const names = await win.locator('.p-pick .p-pick-i').allInnerTexts();
    assert.match(names[0], /^Apply Board \(set on Apply through\)/);
    assert.match(names[1], /^Adventus/);
    await win.locator('.p-pick .p-pick-i', { hasText: 'Adventus' }).first().click();
    assert.strictEqual(await box.inputValue(), 'Adventus');
    await win.getByLabel('Application submitted on').fill(today());
    await win.getByRole('button', { name: 'Save' }).click();
    await page.locator('.ui-toast-text', { hasText: 'Application added' }).waitFor();
    assert.deepStrictEqual(errors, []);
    await page.context().close();
  }
  assert.strictEqual((await owner('GET', `/api/cards/${officeRow._id}`)).json.card.options.find((o) => o.course === 'Foundation Window Test').partner, 'Adventus');
  // A branch on its own student: no partner box; the partner is filled by Student Recruit 360 and never shown to the branch.
  {
    const { page, errors } = await open('chitwan');
    await page.goto(`/student?id=${chitwanRow._id}#options`);
    await page.getByRole('button', { name: /Add application/ }).first().click();
    const win = page.locator('dialog[open]').first();
    await win.getByLabel('University').first().fill(ASTON);
    await win.getByLabel('Course').first().fill('Branch Window Test');
    await win.getByLabel('Application submitted on').fill(today());
    assert.strictEqual(await win.locator('input[role="combobox"]').count(), 0, 'no partner box');
    assert.ok(!/University partner|Apply Board/.test(await win.innerText()));
    await win.getByRole('button', { name: 'Save' }).click();
    await page.locator('.ui-toast-text', { hasText: 'Application added' }).waitFor();
    await page.waitForTimeout(500);
    assert.ok(!/Apply Board|Adventus/.test(await page.locator('#view').innerText()), 'the card shows no partner');
    assert.deepStrictEqual(errors, []);
    await page.context().close();
  }
  assert.strictEqual((await owner('GET', `/api/cards/${chitwanRow._id}`)).json.card.options.find((o) => o.course === 'Branch Window Test').partner, 'Apply Board');
  // Apply through for the Application Team: the page opens, each place has its dropdown, no other Partners list is offered.
  {
    const { page, errors } = await open('asha');
    await page.goto('/apply-through');
    await page.locator('#rows select').first().waitFor();
    assert.strictEqual(await page.locator('#chip').isVisible(), false, 'not view only');
    await page.waitForTimeout(500);
    assert.strictEqual(await page.locator('.pt-switch a').count(), 0, 'no switch to pages the team does not open');
    assert.deepStrictEqual(errors, []);
    await page.context().close();
  }
});
