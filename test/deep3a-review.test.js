// Deep review A (10 Dec 2026): faults found in the server code of answers 64 to 70, each proved here. Made-up data only.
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
const SRC = 'STUDENT SOURCE';
const P = 'UNIVERSITY PARTNER';
const ASTON = 'Aston University ONCAMPUS Centre'; // on Apply through, through Apply Board
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// The demo with: a Palpa Branch student (Inquiry), a Chitwan Branch student (Application Stage), and two old tasks given to the Chitwan
// Branch before answer 70: one about the Palpa student, one about a Head Office student.
async function demoServer(t, prep = null) {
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
  if (prep) prep(demo, sheet);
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



test('deep review A: no partner oracle for the teams that do not see it', { timeout: 240000 }, async (t) => {
  const { rows, chitwanRow, client } = await demoServer(t);
  const owner = await client('owner');
  const sunita = await client('sunita');
  const chitwan = await client('chitwan');
  // An application of the Chitwan student that goes through Apply Board (filled from Apply through).
  const made = await chitwan('POST', `/api/cards/${chitwanRow._id}/options`, { university: ASTON, course: 'Pre-Masters Oracle', applied: today() });
  assert.strictEqual(made.status, 200, made.text);
  const opt = made.json.card.options.find((o) => o.course === 'Pre-Masters Oracle');
  const stored = (await owner('GET', `/api/cards/${chitwanRow._id}`)).json.card.options.find((o) => o.id === opt.id);
  assert.strictEqual(stored.partner, 'Apply Board');
  // The branch guesses: the right name and a wrong one must be answered alike (nothing tells which partner it is).
  const right = await chitwan('POST', `/api/cards/${chitwanRow._id}/options/${opt.id}`, { partner: 'Apply Board' });
  const wrong = await chitwan('POST', `/api/cards/${chitwanRow._id}/options/${opt.id}`, { partner: 'Adventus' });
  assert.strictEqual(wrong.status, 403, wrong.text);
  assert.strictEqual(right.status, wrong.status, `the right guess was answered ${right.status}, a wrong one ${wrong.status}: the partner can be guessed`);

  // Assign from the Follow-up Team: a partner sent with the course is refused whether or not it is the route (the route is a partner name).
  const inquiry = rows.find((r) => r[S] === 'Inquiry' && r[SRC] === 'Social Media');
  const o2 = await sunita('POST', `/api/cards/${inquiry._id}/options`, { university: ASTON, course: 'MSc Oracle' });
  assert.strictEqual(o2.status, 200, o2.text);
  const id2 = o2.json.card.options.find((o) => o.course === 'MSc Oracle').id;
  const bad = await sunita('POST', `/api/cards/${inquiry._id}/options/send`, { ids: [id2], partners: { [id2]: 'Adventus' } });
  assert.strictEqual(bad.status, 403, bad.text);
  const good = await sunita('POST', `/api/cards/${inquiry._id}/options/send`, { ids: [id2], partners: { [id2]: 'Apply Board' } });
  assert.strictEqual(good.status, 403, `a guess that is the route was answered ${good.status}: the route can be guessed`);
});

test('deep review A: reopening a task never makes a stage move the account may not make (a visa task Admin finished, reopened by the Application Team)', { timeout: 240000 }, async (t) => {
  let visaRow = null;
  const { client } = await demoServer(t, (demo, sheet) => {
    visaRow = sheet.rows.find((r) => r[S] === 'Visa Issued');
    const c = demo.cards[visaRow._id] || {};
    demo.cards[visaRow._id] = { ...c, tasks: [...(c.tasks || []), { id: 'deepavisa001', team: 'application', tag: 'visa', text: 'Record the visa', priority: 'high', by: 'Owner Demo', at: new Date().toISOString(), done: true, doneBy: 'Owner Demo', doneAt: new Date().toISOString(), comments: [],
      wrote: { columns: { [S]: ['Visa Lodge', 'Visa Issued'], 'VISA RECEIVED DATE': ['', visaRow['VISA RECEIVED DATE']] } } }] };
  });
  const owner = await client('owner');
  const asha = await client('asha');
  const r = await asha('POST', `/api/cards/${visaRow._id}/tasks/deepavisa001`, { done: false, finish: { revert: true } });
  assert.strictEqual(r.status, 200, r.text);
  const now = (await owner('GET', '/api/data')).json.sheets.flatMap((x) => x.rows).find((x) => x._id === visaRow._id);
  assert.strictEqual(now['VISA RECEIVED DATE'], visaRow['VISA RECEIVED DATE'], 'the visa day is Admin\'s: left');
  assert.strictEqual(now[S], 'Visa Issued', `the stage was moved back to ${now[S]} by the Application Team, a move it may not make (answer 1), and now disagrees with the visa day kept`);
});


test('deep review A: a partner changed on an application (Update) writes a line in Notes and history, hidden from the teams that do not see it (answer 68.1)', { timeout: 240000 }, async (t) => {
  const { chitwanRow, client } = await demoServer(t);
  const asha = await client('asha');
  const chitwan = await client('chitwan');
  const made = await chitwan('POST', `/api/cards/${chitwanRow._id}/options`, { university: ASTON, course: 'Pre-Masters History', applied: today() });
  assert.strictEqual(made.status, 200, made.text);
  const id = made.json.card.options.find((o) => o.course === 'Pre-Masters History').id;
  const r = await asha('POST', `/api/cards/${chitwanRow._id}/options/${id}`, { partner: 'Adventus' });
  assert.strictEqual(r.status, 200, r.text);
  const notes = (await asha('GET', `/api/cards/${chitwanRow._id}`)).json.card.notes;
  assert.ok(notes.some((n) => /Apply Board/.test(n.text) && /Adventus/.test(n.text)), `no line in Notes and history says the partner changed: ${JSON.stringify(notes.slice(-3).map((n) => n.text))}`);
  const theirs = await chitwan('GET', `/api/cards/${chitwanRow._id}`);
  assert.ok(!/Apply Board|Adventus/.test(theirs.text), 'the branch never reads either name');
  assert.ok(theirs.json.card.notes.some((n) => /Application details: changed/.test(n.text)), 'the branch reads that the details changed');
});




test('deep review A: the card\'s source route keeps only a source of the list, for Admin and the Manager too (no "Fake Branch", no "chitwan branch")', { timeout: 240000 }, async (t) => {
  const { officeRow, client } = await demoServer(t);
  const chief = await client('chief');
  const owner = await client('owner');
  const fake = await chief('POST', `/api/cards/${officeRow._id}/source`, { source: 'Fake Branch' });
  assert.strictEqual(fake.status, 400, `a branch that does not exist was saved: ${fake.text.slice(0, 120)}`);
  const lower = await owner('POST', `/api/cards/${officeRow._id}/source`, { source: 'chitwan branch' });
  assert.strictEqual(lower.status, 200, lower.text);
  const now = (await owner('GET', '/api/data')).json.sheets.flatMap((x) => x.rows).find((x) => x._id === officeRow._id);
  assert.strictEqual(now[SRC], 'Chitwan Branch', 'kept with the portal\'s own spelling, so the branch finds the student');
});
