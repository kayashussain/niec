// The agent's step by step (the owner, 10 Dec 2026, CLAUDE.md answer 84): Add student (the details only), then Find course and Shortlist
// on the card, then the Documents, then Request application submission (one task to NIEC with the shortlisted courses, confirmed first).
// The student is the agent's own; no partner, course, source or stage is ever written from the agent; nothing moves by itself.
// Made-up students and accounts only.
// Round 15: the same made-up PDF under several documents is asked about (answer 85, as for NIEC's teams); &confirm=1 is Upload anyway.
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
const UP = 'UNIVERSITY PARTNER';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

async function demoServer(t) {
  const root = tempDir('niec-agent-add-', t);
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


test('answer 84: step by step: Add student writes the details only, then the card shortlists, takes the documents and asks NIEC to submit', async (t) => {
  const { agent, mine, theirs, client } = await demoServer(t);
  const ag = await client('agentowner');
  const member = await client('agentmember');
  const otherAgent = await client('otheragent');
  const owner = await client('owner');
  const count = async () => (await ag('GET', '/api/data')).json.sheets.reduce((n, sh) => n + sh.rows.length, 0);
  const before = await count();

  // The check: the same checks, nothing written, and the duplicate check names nobody.
  const fields = { 'FIRST NAME': 'Stepwise', 'LAST NAME': 'Madeup', EMAIL: 'stepwise.madeup@example.com' };
  const ok = await ag('POST', '/api/agent/students', { fields, check: true });
  assert.strictEqual(ok.status, 200, ok.text);
  assert.deepStrictEqual(ok.json, { ok: true, check: true });
  assert.strictEqual(await count(), before, 'the check writes no student');
  assert.strictEqual((await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Only' }, check: true })).status, 400);
  // Another agent's student is never named (round 5: the agent's own student is, test/agent-round5.test.js).
  const dup = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'X', 'LAST NAME': 'Y', EMAIL: theirs.EMAIL }, check: true });
  assert.strictEqual(dup.status, 409);
  assert.ok(!dup.text.includes(theirs['FIRST NAME']), 'the duplicate is not named');

  // Step 1, Add student: the details only. A university, course, partner, source, stage or receiving partner sent by hand is not written.
  const add = await member('POST', '/api/agent/students', {
    fields: { ...fields, 'UNIVERSITY NAME': 'Sheffield Hallam University', 'COURSE NAME': 'BA (Hons) Business Management', [UP]: 'Adventus', 'STUDENT SOURCE': 'Visitor', [RP]: 'Head Office', [S]: 'CAS Stage' },
    universityPartner: 'Adventus', partner: 'Adventus', intake: 'January 2027',
  });
  assert.strictEqual(add.status, 200, add.text);
  const id = add.json.id;
  assert.strictEqual(await count(), before + 1);
  const card = await owner('GET', `/api/cards/${id}`);
  const row = card.json.student.row;
  assert.strictEqual(row['UNIVERSITY NAME'] || '', '', 'no university from Add student');
  assert.strictEqual(row['COURSE NAME'] || '', '', 'no course from Add student');
  assert.strictEqual(row[UP] || '', '', 'no partner is written from the agent');
  assert.strictEqual(row[RP], agent.name, "the agent's own student");
  assert.strictEqual(card.json.student.source, 'Agent');
  assert.strictEqual(row[S], 'Inquiry');
  const task = card.json.card.tasks.find((x) => /New student from the agent/.test(x.text));
  assert.ok(task && task.team === 'head', 'a task to NIEC (Admin while Business Development is off)');
  assert.ok(!/course the agent chose/.test(task.text));
  // The agent's card shows step 1 done and nothing else ticked by itself (decision 2).
  const c1 = (await ag('GET', `/api/cards/${id}`)).json;
  assert.deepStrictEqual({ ...c1.agentSteps, waiting: undefined }, { added: true, shortlisted: false, documents: false, docsSent: 0, docsNeeded: 6, /* answer 80 (master): English test and MOI are one document */ docsAsked: true, requested: false, applied: false, ended: '', waiting: undefined });
  assert.strictEqual((await otherAgent('GET', `/api/cards/${id}`)).status, 404);

  // Step 2, Find course and Shortlist: a course from Universities, never a partner, a day or an answer.
  const short = await ag('POST', `/api/cards/${id}/options`, { universityId: 'u1', university: 'Sheffield Hallam University', course: 'BA (Hons) Business Management', intake: 'January 2027', partner: 'Adventus', applied: '2026-12-01', sent: '2026-12-01' });
  assert.strictEqual(short.status, 200, short.text);
  const opt = (await owner('GET', `/api/cards/${id}`)).json.card.options.find((o) => o.course === 'BA (Hons) Business Management');
  assert.ok(opt && !opt.partner && !opt.applied && !opt.sent, JSON.stringify(opt));
  assert.strictEqual((await otherAgent('POST', `/api/cards/${id}/options`, { university: 'X University', course: 'BSc X' })).status, 404);
  assert.strictEqual((await ag('GET', `/api/cards/${id}`)).json.agentSteps.shortlisted, true);

  // Step 3, Documents: the owner and the team member upload, another agent never.
  assert.strictEqual((await member('POST', `/api/cards/${id}/files/passport?ext=.pdf&slot=1`, undefined, PDF)).status, 200);
  assert.strictEqual((await ag('POST', `/api/cards/${id}/files/academics?ext=.pdf&slot=1&confirm=1`, undefined, PDF)).status, 200);
  assert.strictEqual((await otherAgent('POST', `/api/cards/${id}/files/english-test-report?ext=.pdf&slot=1`, undefined, PDF)).status, 404);
  const c3 = (await ag('GET', `/api/cards/${id}`)).json;
  assert.deepStrictEqual(c3.documents.map((d) => d.key).sort(), ['academics', 'passport']);
  assert.ok(c3.documents.every((d) => /_Stepwise Madeup\.pdf$/.test(d.name)), 'named Document Type_Student Name');
  // Round 5: two of the seven required types sent is not "Documents uploaded": the step says 2 of 7 until every one is in.
  assert.strictEqual(c3.agentSteps.documents, false);
  assert.strictEqual(c3.agentSteps.docsSent, 2);

  // Step 4, Request application submission: confirmed first (answer 8), the shortlisted courses only, one task to NIEC, not twice.
  const w = c3.agentSteps.waiting;
  assert.strictEqual(w.length, 1);
  assert.strictEqual((await ag('POST', `/api/agent/students/${id}/apply`, { options: [w[0].id] })).status, 400, 'not without the confirmation');
  assert.strictEqual((await ag('POST', `/api/agent/students/${id}/apply`, { options: ['nope'], confirmed: true })).status, 400, 'only a shortlisted course');
  assert.strictEqual((await otherAgent('POST', `/api/agent/students/${id}/apply`, { options: [w[0].id], confirmed: true })).status, 404);
  const asked = await ag('POST', `/api/agent/students/${id}/apply`, { options: [w[0].id], confirmed: true, note: 'He prefers Sheffield.' });
  assert.strictEqual(asked.status, 200, asked.text);
  const niec = (await owner('GET', `/api/cards/${id}`)).json.card.tasks.filter((x) => /Please submit the application for:/.test(x.text));
  assert.strictEqual(niec.length, 1);
  assert.strictEqual(niec[0].team, 'head');
  assert.strictEqual(niec[0].tag, 'application');
  assert.match(niec[0].text, /^Request from the agent .+: Please submit the application for:\n1\. BA \(Hons\) Business Management at Sheffield Hallam University\nThe agent wrote: He prefers Sheffield\.$/);
  assert.ok(!/Adventus/.test(niec[0].text));
  assert.strictEqual((await ag('POST', `/api/agent/students/${id}/apply`, { options: [w[0].id], confirmed: true })).status, 409, 'not asked twice');
  const c4 = (await ag('GET', `/api/cards/${id}`)).json;
  assert.strictEqual(c4.agentSteps.requested, true);
  assert.strictEqual(c4.agentSteps.waiting[0].asked, true);
  // The request is a task the agent gave: "Assigned by you", to NIEC.
  const given = (await ag('GET', '/api/tasks')).json.tasks.find((x) => x.id === niec[0].id);
  assert.ok(given && given.given && given.team === 'niec' && /^Please submit the application for:/.test(given.text), JSON.stringify(given));
  // Nothing moved by itself: the stage stays Inquiry and no course is given to the Application Team.
  const after = (await owner('GET', `/api/cards/${id}`)).json;
  assert.strictEqual(after.student.row[S], 'Inquiry');
  assert.ok(after.card.options.every((o) => !o.sent));
});
