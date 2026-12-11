// The agent portal, the best of the partners' portals (the owner, 10 Dec 2026, CLAUDE.md answer 80), on the portal's own pages since
// answer 84 (the agent works in the same portal as NIEC's teams):
//   1. NIEC's tasks for the agent: Admin, the Manager and the Application Team give the student's own agent a task (team 'agent' and the
//      agent's id), offered only on that agent's students; the agent's owner and team see it under "Assigned to you" on Today and on the
//      card, reply and mark it done (the "Mark as done?" window first); NIEC sees the replies on the card's task. No other agent, and no
//      other team, reaches it.
//   2. Your account manager: set by Admin and the Manager on the agent; the agent reads it on Today. The menu's count says what is new.
//   4. Documents: the card's Application tab types, the card's storage, the agent's own students only.
//   5. The applications without a partner, and the Dashboard from saved days only.
// No University Partner, NIEC commission or partner name ever reaches an agent. Made-up students and accounts only.
// Round 15: the same made-up PDF under several documents is asked about (answer 85, as for NIEC's teams); &confirm=1 is Upload anyway.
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
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

async function demoServer(t) {
  const root = tempDir('niec-agent-80-', t);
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


test('answer 80.1 (answer 84): NIEC\'s tasks for the agent, given by Admin, the Manager and the Application Team, answered on the portal\'s own Today and card', async (t) => {
  const { agent, mine, theirs, office, client } = await demoServer(t);
  const asha = await client('asha');
  // Offered only on the agent's own student, labelled with the agent's name.
  const card = await asha('GET', `/api/cards/${mine._id}`);
  const choice = card.json.assignTeams.find((x) => x.id === 'agent');
  assert.ok(choice && choice.label === `The agent: ${agent.name}`, JSON.stringify(card.json.assignTeams.map((x) => x.id)));
  assert.ok(choice.members.length === 2, 'it reaches the owner and the team member');
  assert.ok(!(await asha('GET', `/api/cards/${office._id}`)).json.assignTeams.some((x) => x.id === 'agent'), 'no agent on a student of no agent');
  assert.strictEqual((await asha('POST', `/api/cards/${office._id}/tasks`, { team: 'agent', tag: 'documents', text: 'Send the passport.' })).status, 403);
  // The other teams never give the agent a task.
  for (const who of ['bikram', 'chitwan', 'sunita', 'viewer']) {
    const c = await client(who);
    const seen = await c('GET', `/api/cards/${mine._id}`);
    if (seen.status === 200) assert.ok(!(seen.json.assignTeams || []).some((x) => x.id === 'agent'), `${who}: no agent choice`);
    const r = await c('POST', `/api/cards/${mine._id}/tasks`, { team: 'agent', tag: 'documents', text: 'Send the passport.' });
    assert.ok([403, 404].includes(r.status), `${who} cannot give the agent a task: ${r.status}`);
  }
  // A partner's name is never written where the agent reads it.
  const named = await asha('POST', `/api/cards/${mine._id}/tasks`, { team: 'agent', tag: 'documents', text: 'Adventus needs the passport.' });
  assert.strictEqual(named.status, 400);
  assert.match(named.json.error, /without naming Adventus/);
  // An agent id sent by hand is ignored: the server takes the student's own agent.
  const given = await asha('POST', `/api/cards/${mine._id}/tasks`, { team: 'agent', agent: 'a000000001a0', tag: 'documents', text: 'Please upload the passport, all pages.' });
  assert.strictEqual(given.status, 200, given.text);
  const task = given.json.card.tasks.find((x) => x.team === 'agent');
  assert.strictEqual(task.agent, agent.id);
  const chief = await client('chief');
  assert.strictEqual((await chief('POST', `/api/cards/${mine._id}/tasks`, { team: 'agent', tag: 'other', text: 'Please confirm Thursday at 11:30.' })).status, 200);
  const owner = await client('owner');
  // Not reassigned to the agent from another team's task, and the card's other tasks never reach it.
  await owner('POST', `/api/cards/${mine._id}/tasks`, { team: 'application', tag: 'other', text: 'Internal: check the fee.' });
  const other = (await owner('GET', `/api/cards/${mine._id}`)).json.card.tasks.find((x) => x.text === 'Internal: check the fee.');
  assert.strictEqual((await owner('POST', `/api/cards/${mine._id}/tasks/${other.id}`, { handTo: 'agent', reason: 'For the agent' })).status, 400);

  // The owner and the team member see them under "Assigned to you" on the portal's own Today (/api/tasks) and on the card; the other
  // agent never. No "What NIEC needs from you" anywhere (answer 84).
  const ag = await client('agentowner');
  const member = await client('agentmember');
  const theirsAgent = await client('otheragent');
  const forMe = (r) => r.json.tasks.filter((x) => x.forMe && !x.done);
  const t1 = await ag('GET', '/api/tasks');
  assert.strictEqual(forMe(t1).length, 2);
  assert.ok(forMe(t1).some((n) => n.id === task.id && n.tag === 'documents' && n.studentId === mine._id && n.team === 'agent'));
  assert.ok(!JSON.stringify(t1.json).includes('Internal: check the fee.'), 'another team\'s task never reaches the agent');
  assert.ok(!/NIEC needs from you/i.test(t1.text));
  noPartner('tasks', t1);
  assert.strictEqual(forMe(await member('GET', '/api/tasks')).length, 2);
  assert.strictEqual(forMe(await theirsAgent('GET', '/api/tasks')).length, 0);
  const onCard = await ag('GET', `/api/cards/${mine._id}`);
  assert.ok(onCard.json.card.tasks.some((n) => n.id === task.id));
  assert.ok(!onCard.json.card.tasks.some((n) => n.id === other.id), 'the card sends the agent only its own tasks');
  // A reply on the task, as between NIEC's teams; another agent, another student or another task: 404.
  assert.strictEqual((await theirsAgent('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { comment: 'x' })).status, 404);
  assert.strictEqual((await theirsAgent('POST', `/api/cards/${theirs._id}/tasks/${task.id}`, { comment: 'x' })).status, 404);
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/tasks/${other.id}`, { comment: 'x' })).status, 404, 'not a task for the agent');
  const replied = await ag('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { comment: 'The passport is coming tomorrow.' });
  assert.strictEqual(replied.status, 200, replied.text);
  // NIEC sees the reply on the card's task, signed with the person and the agent; its reply goes back to the agent.
  const after = (await asha('GET', `/api/cards/${mine._id}`)).json.card.tasks.find((x) => x.id === task.id);
  assert.deepStrictEqual(after.comments.map((c) => [c.by, c.text]), [[`Agentowner Demo, ${agent.name}`, 'The passport is coming tomorrow.']]);
  assert.strictEqual((await asha('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { comment: 'Adventus needs it by Friday.' })).status, 400, 'no partner name in a reply to the agent');
  assert.strictEqual((await asha('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { comment: 'Thank you, by Friday please.' })).status, 200);
  const bikram = await client('bikram');
  assert.ok([403, 404].includes((await bikram('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { comment: 'Hello agent' })).status), 'the Mock Team does not write to the agent');
  const s2 = await member('GET', `/api/cards/${mine._id}`);
  assert.deepStrictEqual(s2.json.card.tasks.find((n) => n.id === task.id).comments.map((r) => r.text), ['The passport is coming tomorrow.', 'Thank you, by Friday please.']);
  // Mark as done by the team member: the "Mark as done?" window first shows what is written (answer 8); not without it; not twice.
  assert.strictEqual((await member('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { done: true })).status, 400, 'nothing is written without the window\'s answer');
  const preview = await member('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { done: true, preview: true, finish: { note: 'Uploaded under Documents.' } });
  assert.strictEqual(preview.status, 200);
  assert.strictEqual(preview.json.preview.note, 'Uploaded under Documents.');
  assert.strictEqual((await asha('GET', `/api/cards/${mine._id}`)).json.card.tasks.find((x) => x.id === task.id).done, false, 'the preview writes nothing');
  const done = await member('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { done: true, finish: { note: 'Uploaded under Documents.' } });
  assert.strictEqual(done.status, 200, done.text);
  assert.strictEqual((await member('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { done: true, finish: { note: 'x' } })).status, 409);
  const closed = (await asha('GET', `/api/cards/${mine._id}`)).json.card.tasks.find((x) => x.id === task.id);
  assert.ok(closed.done && closed.doneBy === `Agentmember Demo, ${agent.name}` && closed.comments.length === 3);
  assert.strictEqual(forMe(await ag('GET', '/api/tasks')).length, 1);
  // The agent never removes, reopens or reassigns NIEC's task.
  const open = forMe(await ag('GET', '/api/tasks'))[0];
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/tasks/${open.id}/delete`, {})).status, 403);
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/tasks/${open.id}`, { handTo: 'application' })).status, 403);
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { done: false })).status, 403);
});

test('answer 80.2 (answer 84): the account manager (Admin and the Manager) on the agent\'s Today, and the count of what is new', async (t) => {
  const { agent, mine, client } = await demoServer(t);
  const ag = await client('agentowner');
  const today1 = await ag('GET', '/api/today');
  assert.strictEqual(today1.status, 200);
  assert.strictEqual(today1.json.agent, true);
  assert.strictEqual(today1.json.contact, null, 'nothing shown when not set');
  const asha = await client('asha');
  assert.strictEqual((await asha('POST', `/api/agents/${agent.id}/niec-contact`, { contact: { name: 'Asha' } })).status, 403);
  assert.ok([403, 404].includes((await ag('POST', `/api/agents/${agent.id}/niec-contact`, { contact: { name: 'Me' } })).status), 'the agent never changes it');
  const owner = await client('owner');
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/niec-contact`, { contact: { name: 'Asha Demo', email: 'not an email' } })).status, 400);
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/niec-contact`, { contact: { name: 'Asha Demo', phone: 'abc' } })).status, 400);
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/niec-contact`, { contact: {} })).status, 400);
  const chief = await client('chief');
  const set = await chief('POST', `/api/agents/${agent.id}/niec-contact`, { contact: { name: 'Asha Demo', phone: '+977 9800000101', email: 'asha@example.com', whatsapp: '+977 9800000101' } });
  assert.strictEqual(set.status, 200, set.text);
  assert.strictEqual((await owner('GET', `/api/agents/${agent.id}/commission-share`)).json.contact.name, 'Asha Demo');
  assert.deepStrictEqual((await ag('GET', '/api/today')).json.contact, { name: 'Asha Demo', phone: '+977 9800000101', email: 'asha@example.com', whatsapp: '+977 9800000101' });
  assert.deepStrictEqual((await ag('GET', `/api/cards/${mine._id}`)).json.contact.name, 'Asha Demo');
  // Editing the agent's card on Partners keeps it.
  const full = (await owner('GET', `/api/agents/${agent.id}`)).json;
  const record = full.university || full.partner || full;
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}`, { ...record, notes: 'Edited notes' })).status, 200);
  assert.strictEqual((await ag('GET', '/api/today')).json.contact.name, 'Asha Demo');
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/niec-contact`, { contact: null })).status, 200);
  assert.strictEqual((await ag('GET', '/api/today')).json.contact, null);

  // What is new: a task for the agent, NIEC's reply on it and a request done count on the menu's Today (the portal's own count).
  // Round 3: the bell also counts the events saved on the agent's students (the demo has some this month); read them first, so the
  // count below is the tasks' alone.
  const events = ((await ag('GET', '/api/tasks')).json.notices || []).map((n) => n.id);
  if (events.length) assert.strictEqual((await ag('POST', '/api/tasks/seen', { ids: [], notices: events })).status, 200);
  assert.deepStrictEqual((await ag('GET', '/api/tasks/unread')).json, { count: 0 });
  const given = await asha('POST', `/api/cards/${mine._id}/tasks`, { team: 'agent', tag: 'documents', text: 'Please upload the transcript.' });
  const task = given.json.card.tasks.find((x) => x.team === 'agent');
  assert.strictEqual((await ag('GET', '/api/tasks/unread')).json.count, 1, 'the new task');
  await ag('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { comment: 'On it.' });
  assert.strictEqual((await ag('GET', '/api/tasks/unread')).json.count, 0, 'its own reply is no news to it');
  await asha('POST', `/api/cards/${mine._id}/tasks/${task.id}`, { comment: 'Thanks.' });
  assert.strictEqual((await ag('GET', '/api/tasks/unread')).json.count, 1, 'NIEC\'s reply is new');
  const asked = await ag('POST', `/api/cards/${mine._id}/tasks`, { team: 'niec', tag: 'other', text: 'Please send the offer letter.' });
  assert.strictEqual(asked.status, 200, asked.text);
  const req = (await owner('GET', `/api/cards/${mine._id}`)).json.card.tasks.find((x) => /Please send the offer letter\./.test(x.text));
  assert.strictEqual(req.team, 'head', 'Admin gets it while Business Development is off (answer 76.7)');
  assert.strictEqual((await owner('POST', `/api/cards/${mine._id}/tasks/${req.id}`, { done: true, finish: { note: 'Sent the offer letter by email.' } })).status, 200);
  const list = await ag('GET', '/api/tasks');
  const mineReq = list.json.tasks.find((x) => x.id === req.id);
  assert.ok(mineReq && mineReq.given && mineReq.done && mineReq.team === 'niec' && mineReq.teamLabel === 'NIEC team', JSON.stringify(mineReq));
  assert.ok(mineReq.history.some((h) => h.kind === 'done'));
  noPartner('tasks', list);
  // The seen mark: what is read is no longer new.
  await ag('POST', '/api/tasks/seen', { ids: list.json.tasks.map((x) => x.id) });
  assert.strictEqual((await ag('GET', '/api/tasks/unread')).json.count, 0);
});

test('answer 80.4 (answer 84): documents of the agent\'s own students on the card, applications without a partner, the Dashboard from saved days', async (t) => {
  const { mine, theirs, client } = await demoServer(t);
  const ag = await client('agentowner');
  const member = await client('agentmember');
  const otherAgent = await client('otheragent');
  const st = await ag('GET', `/api/cards/${mine._id}`);
  assert.deepStrictEqual(st.json.tabs.tabs, ['profile', 'application', 'mock']);
  assert.deepStrictEqual(Object.keys(st.json.tabs.upload).filter((k) => st.json.tabs.upload[k]), ['application'], 'documents on the Application tab only');
  // Upload, the card's name, and NIEC sees it on the card.
  const up = await ag('POST', `/api/cards/${mine._id}/files/passport?ext=.pdf`, undefined, PDF);
  assert.strictEqual(up.status, 200, up.text);
  const name = `Passport_${mine['FIRST NAME']} ${mine['LAST NAME']}.pdf`;
  assert.strictEqual(up.json.document.name, name);
  const asha = await client('asha');
  assert.ok((await asha('GET', `/api/cards/${mine._id}`)).json.documents.some((d) => d.key === 'passport' && d.name === name));
  // A new upload replaces the first file; the team member uploads too; another slot is added only next to the one before.
  const again = await member('POST', `/api/cards/${mine._id}/files/passport?ext=.pdf&slot=1`, undefined, PDF);
  assert.strictEqual(again.status, 200, again.text);
  assert.strictEqual(again.json.replaced, true);
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/files/academics?ext=.pdf&slot=3&confirm=1`, undefined, PDF)).status, 400);
  const got = await ag('GET', `/api/cards/${mine._id}/files/passport`);
  assert.strictEqual(got.status, 200);
  assert.ok(got.buf.equals(PDF));
  assert.match(got.headers.get('content-disposition'), /attachment/);
  // Never another agent's student, never a payment, CAS or visa document, never a file that is not what it says, never over 5 MB.
  assert.strictEqual((await otherAgent('GET', `/api/cards/${mine._id}/files/passport`)).status, 404);
  assert.strictEqual((await otherAgent('POST', `/api/cards/${mine._id}/files/passport?ext=.pdf`, undefined, PDF)).status, 404);
  assert.strictEqual((await ag('POST', `/api/cards/${theirs._id}/files/passport?ext=.pdf`, undefined, PDF)).status, 404);
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/files/cas-letter?ext=.pdf`, undefined, PDF)).status, 403);
  assert.strictEqual((await ag('GET', `/api/cards/${mine._id}/files/payment-receipt-1st-installment`)).status, 404);
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/files/academics?ext=.pdf`, undefined, Buffer.from('not a pdf'))).status, 400);
  assert.strictEqual((await ag('POST', `/api/cards/${mine._id}/files/academics?ext=.pdf`, undefined, Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]))).status, 413);
  // A NIEC CAS letter on the card never shows to the agent.
  const owner = await client('owner');
  assert.strictEqual((await owner('POST', `/api/cards/${mine._id}/files/cas-letter?ext=.pdf&confirm=1`, undefined, PDF)).status, 200); // answer 85: the same file as the passport, so confirmed
  const st2 = await ag('GET', `/api/cards/${mine._id}`);
  assert.deepStrictEqual(st2.json.documents.map((d) => d.key), ['passport']);
  // The applications without a partner; no Payment, CAS or Visa column or day; the card's stage steps are what was saved only.
  st2.json.card.options.forEach((o) => assert.ok(!('partner' in o)));
  Teams.STAGE_TAB_COLUMNS.forEach((col) => assert.ok(!(col in st2.json.student.row), `no ${col}`));
  noPartner('card', st2);
  // The Dashboard is a branch's, of its own students only: "Payment made" from a saved payment only, and no day of a payment, CAS or visa.
  const dash = await ag('GET', '/api/my-dashboard');
  assert.strictEqual(dash.status, 200);
  assert.strictEqual(dash.json.kind, 'branch');
  const people = dash.json.branch.intakes.flatMap((it) => it.people || []);
  assert.ok(people.every((p) => !p.paid && !p.cas && !p.lodged && !p.visa), 'no day of a payment, CAS or visa');
  assert.ok(!people.some((p) => p.id === theirs._id), 'never another agent\'s student');
  noPartner('dashboard', dash);
});
