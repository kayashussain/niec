// The agent's Add student in four steps (the owner, 10 Dec 2026, CLAUDE.md answer 80): Student details, Course, Documents, Review.
// The server side: the first step's check writes nothing; the student is the agent's own; the university and course chosen are written
// as the student's University and Course (no partner ever from the agent; NIEC's rules for the partner unchanged) and named in the task
// to NIEC; the documents go up through the agent's own documents route: the owner and a team member may, another agent never.
// Made-up students and accounts only.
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


test('answer 80: Add student in steps: the check writes nothing, the course is written and named, no partner from the agent, documents by the owner and a member only', async (t) => {
  const { agent, mine, client } = await demoServer(t);
  const ag = await client('agentowner');
  const member = await client('agentmember');
  const otherAgent = await client('otheragent');
  const owner = await client('owner');
  const count = async () => (await ag('GET', '/api/agent/students')).json.students.length;
  const before = await count();

  // Step 1's check: the same checks, nothing written, and the duplicate check names nobody.
  const fields = { 'FIRST NAME': 'Stepwise', 'LAST NAME': 'Madeup', EMAIL: 'stepwise.madeup@example.com' };
  const ok = await ag('POST', '/api/agent/students', { fields, check: true });
  assert.strictEqual(ok.status, 200, ok.text);
  assert.deepStrictEqual(ok.json, { ok: true, check: true });
  assert.strictEqual(await count(), before, 'the check writes no student');
  assert.strictEqual((await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Only' }, check: true })).status, 400);
  const dup = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'X', 'LAST NAME': 'Y', EMAIL: mine.EMAIL }, check: true });
  assert.strictEqual(dup.status, 409);
  assert.ok(!dup.text.includes(mine['FIRST NAME']), 'the duplicate is not named');
  // A course needs its university.
  assert.strictEqual((await ag('POST', '/api/agent/students', { fields: { ...fields, 'COURSE NAME': 'MSc Data Science' } })).status, 400);
  assert.strictEqual(await count(), before);

  // Send: the university and course chosen are written; a partner, a source, a stage or a receiving partner sent by hand are not.
  const add = await member('POST', '/api/agent/students', {
    fields: { ...fields, 'UNIVERSITY NAME': 'Sheffield Hallam University', 'COURSE NAME': 'BA (Hons) Business Management', [UP]: 'Adventus', 'STUDENT SOURCE': 'Visitor', [RP]: 'Head Office', [S]: 'CAS Stage' },
    universityPartner: 'Adventus', partner: 'Adventus', intake: 'January 2027', note: 'Wants Sheffield.',
  });
  assert.strictEqual(add.status, 200, add.text);
  const id = add.json.id;
  assert.strictEqual(await count(), before + 1);
  const card = await owner('GET', `/api/cards/${id}`);
  const row = card.json.student.row;
  assert.strictEqual(row['UNIVERSITY NAME'], 'Sheffield Hallam University');
  assert.strictEqual(row['COURSE NAME'], 'BA (Hons) Business Management');
  assert.strictEqual(row[UP] || '', '', 'no partner is written from the agent');
  assert.strictEqual(row[RP], agent.name, "the agent's own student");
  assert.strictEqual(card.json.student.source, 'Agent');
  assert.strictEqual(row[S], 'Inquiry');
  // The task to NIEC (Admin while Business Development is off) names the course chosen and the intake.
  const task = card.json.card.tasks.find((x) => /New student from the agent/.test(x.text));
  assert.ok(task, 'a task to NIEC');
  assert.strictEqual(task.team, 'head');
  assert.match(task.text, /The course the agent chose: BA \(Hons\) Business Management at Sheffield Hallam University, January 2027 intake\./);
  assert.match(task.text, /The agent wrote: Wants Sheffield\./);
  // The agent sees the university and course on its student, never a partner.
  const seen = await ag('GET', `/api/agent/students/${id}`);
  assert.strictEqual(seen.json.student.university, 'Sheffield Hallam University');
  assert.strictEqual(seen.json.student.course, 'BA (Hons) Business Management');
  assert.ok(!/Adventus/.test(seen.text));
  // Details only, as before: no university written and no course line in the task.
  const plain = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Plain', 'LAST NAME': 'Madeup', 'CONTACT NUMBER': '9800000777' } });
  assert.strictEqual(plain.status, 200, plain.text);
  const plainCard = await owner('GET', `/api/cards/${plain.json.id}`);
  assert.strictEqual(plainCard.json.student.row['UNIVERSITY NAME'] || '', '');
  assert.ok(!/course the agent chose/.test(plainCard.json.card.tasks.map((x) => x.text).join(' ')));

  // The documents of the new student: the owner and the team member upload, another agent never.
  assert.strictEqual((await member('POST', `/api/agent/students/${id}/documents/passport?ext=.pdf&slot=1`, undefined, PDF)).status, 200);
  assert.strictEqual((await ag('POST', `/api/agent/students/${id}/documents/academics?ext=.pdf&slot=1`, undefined, PDF)).status, 200);
  assert.strictEqual((await otherAgent('POST', `/api/agent/students/${id}/documents/english-test-report?ext=.pdf&slot=1`, undefined, PDF)).status, 404);
  assert.strictEqual((await otherAgent('GET', `/api/agent/students/${id}`)).status, 404);
  const docs = (await ag('GET', `/api/agent/students/${id}`)).json.student.documents;
  assert.deepStrictEqual(docs.map((d) => d.key).sort(), ['academics', 'passport']);
  assert.ok(docs.every((d) => /_Stepwise Madeup\.pdf$/.test(d.name)), 'named Document Type_Student Name');
  assert.ok(!docs.some((d) => d.key === 'english-test-report'));
});
