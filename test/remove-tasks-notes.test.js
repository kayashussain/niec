// The owner, 7 Dec 2026: "give everyone the option to remove their tasks and to remove the notes". Whoever gave a task removes it
// (Admin and the Manager any); the team it was given to does not, unless it gave it. Whoever wrote a note removes it (Admin and the
// Manager any), on any student they still see. Every removed task leaves a line on Notes and history. All students are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { addAt } = require('./helpers/stage-proof');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const S = 'APPLICATION STATUS';

test('the pages: the remove questions in the canvas look, the "..." for whoever gave the task or wrote the note', () => {
  const card = read('student-details/student-page.js');
  const today = read('student-details/today-page.js');
  const TASKQ = "{ title: 'Remove this task?', danger: true, confirmText: 'Remove' }";
  assert.ok(card.includes(TASKQ) && today.split(TASKQ).length === 3, 'the task question on the card and both kinds of Today rows');
  assert.ok(card.includes("{ title: 'Remove this note?', danger: true, confirmText: 'Remove' }"), 'the note question');
  assert.ok(card.includes("if (n && !data.can.readOnly && (n.by === meName || data.can.removeAnyNote)) items.push(['Remove the note'"), 'the writer, whatever the team may change now');
  assert.ok(card.includes("(data.can.removeAnyTask || t.by === me) && ['Remove the task'"), 'whoever gave it, Admin or the Manager');
  assert.ok(today.includes('const menu = (info || mk) && !mayEdit ? null : window.Portal.taskMenu(['), "the Application and Mock Teams' Today rows show the menu for a task they gave");
  assert.ok(!card.includes("confirm('Remove this note?'") && !today.includes("'Remove this task and its updates?'"), 'no old question left');
});

const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function boot(t) {
  const dir = tempDir('sr360-withdraw-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  const person = () => { let cookie = ''; return async (method, url, body) => {
    const res = await fetch(base + url, { method, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const tx = await res.text(); let json = null; try { json = JSON.parse(tx); } catch (e) { /* not JSON */ }
    return { status: res.status, json };
  }; };
  const admin = person();
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  await admin('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' });
  await admin('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' });
  const login = async (username, fields) => {
    const made = (await admin('POST', '/api/users', { username, name: username, email: '', ...fields })).json;
    const p = person();
    await p('POST', '/api/login', { username, password: made.temporaryPassword });
    await p('POST', '/api/login/new-password', { password: 'Team-Strong-2026' });
    return p;
  };
  const rowOf = async (id) => (await admin('GET', '/api/data')).json.sheets.flatMap((sh) => sh.rows).find((r) => r._id === id);
  return { admin, login, rowOf };
}

test('the server: whoever wrote a note removes it; nobody else but Admin and the Manager', { timeout: 180000 }, async (t) => {
  const { admin, login } = await boot(t);
  const asha = await login('asha', { departments: ['application'] });
  const bikram = await login('bikram', { departments: ['mock'] });
  const sunita = await login('sunita', { departments: ['followup'] });
  const chief = await login('chief', { role: 'manager' });
  const id = await addAt(admin, 'Inquiry', { 'FIRST NAME': 'Nora', 'LAST NAME': 'Demo', 'CONTACT NUMBER': '9800012001', 'STUDENT SOURCE': 'Visitor' });
  const write = async (who, words) => { const r = await who('POST', `/api/cards/${id}/notes`, { text: words }); assert.strictEqual(r.status, 200, JSON.stringify(r.json)); return r.json.card.notes.find((n) => n.text === require('../shared/text-case').note(words)).id /* answer 86 */; };
  const remove = (who, nid) => who('POST', `/api/cards/${id}/notes/${nid}/delete`, {});
  const notes = async () => (await admin('GET', `/api/cards/${id}`)).json.card.notes;

  const a1 = await write(asha, 'Asha wrote this');
  assert.strictEqual((await remove(bikram, a1)).status, 403, 'another team');
  assert.strictEqual((await remove(sunita, a1)).status, 403, 'another team');
  assert.ok((await notes()).some((n) => n.id === a1), 'still there');
  assert.strictEqual((await remove(asha, a1)).status, 200, 'the writer');
  assert.ok(!(await notes()).some((n) => n.id === a1), 'gone, no line left');
  assert.strictEqual((await remove(asha, a1)).status, 404);
  // Admin and the Manager remove any note.
  const a2 = await write(asha, 'Another of Asha');
  assert.strictEqual((await remove(chief, a2)).status, 200, 'the Manager');
  const a3 = await write(bikram, 'Bikram wrote this');
  assert.strictEqual((await remove(admin, a3)).status, 200, 'Admin');

  // The Follow-up Team writes on its Inquiry; once the student has moved on, the card is view only for it, and its own note still goes.
  const s1 = await write(sunita, 'Sunita called: interested');
  const wb = (await admin('GET', '/api/data')).json;
  wb.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r._id === id) r[S] = 'Application Stage'; }));
  assert.strictEqual((await admin('POST', '/api/data', { baseRevision: wb.revision, sheets: wb.sheets, activeSheetId: wb.activeSheetId })).status, 200);
  assert.strictEqual((await sunita('POST', `/api/cards/${id}/notes`, { text: 'Not Now' })).status, 403, 'view only now');
  assert.strictEqual((await remove(sunita, s1)).status, 200, 'but its own note it removes');
});

test('the server: whoever gave a task removes it, the team it went to does not, and Notes and history says so', { timeout: 180000 }, async (t) => {
  const { admin, login } = await boot(t);
  const asha = await login('asha', { departments: ['application'] });
  const bikram = await login('bikram', { departments: ['mock'] });
  const chitwan = await login('chitwan', { departments: ['chitwan'] });
  const chief = await login('chief', { role: 'manager' });
  const id = await addAt(admin, 'Mock Stage', { 'FIRST NAME': 'Tika', 'LAST NAME': 'Demo', 'CONTACT NUMBER': '9800012002', 'STUDENT SOURCE': 'Chitwan Branch' });
  const give = async (who, team, words) => { const r = await who('POST', `/api/cards/${id}/tasks`, { team, tag: 'other', text: words }); assert.strictEqual(r.status, 200, `${words}: ${JSON.stringify(r.json)}`); return r.json.card.tasks.find((x) => x.text === require('../shared/text-case').note(words)).id; /* answer 86 */ };
  const remove = (who, tid) => who('POST', `/api/cards/${id}/tasks/${tid}/delete`, {});
  const card = async () => (await admin('GET', `/api/cards/${id}`)).json.card;

  // A branch's test task for the Mock Team: the Mock Team cannot remove it (it marks it done or hands it on); the branch can.
  const b1 = await give(chitwan, 'mock', 'Test task from the branch');
  assert.strictEqual((await remove(bikram, b1)).status, 403, 'the team it was given to');
  assert.strictEqual((await remove(asha, b1)).status, 403, 'another team');
  assert.strictEqual((await remove(chitwan, b1)).status, 200, 'whoever gave it');
  const c1 = await card();
  assert.ok(!c1.tasks.some((x) => x.id === b1));
  const line = c1.notes.find((n) => /^Task removed by chitwan \(given by chitwan to Mock Team\): Test task from the branch$/.test(n.text));
  assert.ok(line, 'the line on Notes and history');
  assert.strictEqual(line.by, 'Student Recruit 360 (automatic)', 'written by Student Recruit 360, so the remover cannot remove it as a note of their own');
  assert.ok(!Number.isNaN(Date.parse(line.at)), 'when');
  assert.strictEqual((await chitwan('POST', `/api/cards/${id}/notes/${line.id}/delete`, {})).status, 403);

  // The Mock Team removes a task it gave; the Application Team, which got it, does not.
  const m1 = await give(bikram, 'application', 'Mock Team asks for the CAS letter copy');
  assert.strictEqual((await remove(asha, m1)).status, 403);
  assert.strictEqual((await remove(bikram, m1)).status, 200);
  // Admin and the Manager remove any task.
  const m2 = await give(bikram, 'application', 'Another from the Mock Team');
  assert.strictEqual((await remove(chief, m2)).status, 200, 'the Manager');
  const m3 = await give(chitwan, 'application', 'Another from the branch');
  assert.strictEqual((await remove(admin, m3)).status, 200, 'Admin');
  assert.strictEqual((await card()).notes.filter((n) => /^Task removed by /.test(n.text)).length, 4, 'a line for every removal');
});
