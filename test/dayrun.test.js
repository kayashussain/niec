// A working day in the demo (11 Dec 2026, after answers 81 to 86 went live): every team played as it works, at 1366 x 768. The faults
// found, each fixed:
//   1. Record offer (or Update) on the application All Students names, kept on the card as a course with no partner, gave that course
//      Apply through's partner (answer 71) although All Students already named one for it: the card read "through Oxford International
//      Education Group" while its Application details (and All Students) said "QA", a partner the window had shown and the person kept.
//      The partner All Students names for that university is the partner already set; it is the one kept on the card too.
//   2. The few words written when a task is marked as done ("Notes (optional)") were saved as typed, in small letters, in Notes and
//      history and in REMARKS (answer 86: notes and task words are written as sentences).
//   3. Restore's preview named a student deferred (or moved, answer 78) to another intake since the backup as "would be lost" and as
//      "comes back" at once: the students were counted per intake. A student is one student wherever it is; moved, it "would go back to
//      how it was" (its old intake).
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
const { createBackups } = require('../student-details/backups');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t) {
  const root = tempDir('niec-dayrun-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  // An application All Students names (a day, a university and its partner), kept on the card as a course with no partner and no day.
  const row = sheet.rows.find((r) => r[S] === 'Application Stage' && r['UNIVERSITY NAME'] && r['APPLICATION SUBMISSION DATE'] && !r['OFFER RECEIVED DATE']);
  row['UNIVERSITY PARTNER'] = 'QA';
  demo.cards[row._id] = { ...(demo.cards[row._id] || {}), options: [{ id: 'dayrunopt001', university: row['UNIVERSITY NAME'], course: row['COURSE NAME'] || '', addedAt: '2026-07-28T00:00:00.000Z', addedBy: 'Demo Admin' }] };
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock'])] });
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
    assert.strictEqual((await call('POST', '/api/login', { username, password: PASSWORD })).status, 200);
    return call;
  };
  const mockRow = sheet.rows.find((r) => r[S] === 'Mock Stage' && ![1, 2, 3, 4].some((n) => r[`MOCK SCHEDULE ${n}`]));
  return { row, mockRow, client };
}

test('Record offer on the application All Students names keeps the partner All Students names (never Apply through\'s over it)', { timeout: 240000 }, async (t) => {
  const { row, mockRow, client } = await demoServer(t);
  const asha = await client('asha');
  // What the card's window sends for an application "On All Students" whose partner is left as shown: the answer, not the partner.
  const r = await asha('POST', `/api/cards/${row._id}/options/dayrunopt001`, { university: row['UNIVERSITY NAME'], course: row['COURSE NAME'] || '', applied: row['APPLICATION SUBMISSION DATE'], offer: today(), offerType: 'Unconditional' });
  assert.strictEqual(r.status, 200, r.text);
  const card = (await asha('GET', `/api/cards/${row._id}`)).json;
  const option = card.card.options.find((o) => o.id === 'dayrunopt001');
  assert.strictEqual(option.offer, today(), 'the offer is saved');
  assert.strictEqual(option.partner, 'QA', 'the card names the partner All Students names');
  const sheetRow = card.student && card.student.row;
  if (sheetRow) assert.strictEqual(sheetRow['UNIVERSITY PARTNER'], 'QA', 'All Students keeps its partner');
});

test('the words written when a task is marked as done are saved in proper capitals (answer 86), shown so before saving', { timeout: 240000 }, async (t) => {
  const { mockRow, client } = await demoServer(t);
  assert.ok(mockRow, 'a Mock Stage student with no mock set');
  const owner = await client('owner');
  const bikram = await client('bikram');
  const given = await owner('POST', `/api/cards/${mockRow._id}/tasks`, { team: 'mock', text: 'Book the first mock interview', tag: 'mock' });
  assert.strictEqual(given.status, 200, given.text);
  const task = given.json.card.tasks.find((x) => x.text === 'Book the first mock interview');
  const day = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const finish = { mock: 'set', date: day, note: 'student asked for a morning slot' };
  const preview = await bikram('POST', `/api/cards/${mockRow._id}/tasks/${task.id}`, { done: true, preview: true, finish });
  assert.strictEqual(preview.status, 200, preview.text);
  assert.match(preview.text, /Student asked for a morning slot/, 'Check before saving shows the words as they will be saved');
  const done = await bikram('POST', `/api/cards/${mockRow._id}/tasks/${task.id}`, { done: true, finish: { ...finish, confirmed: true } });
  assert.strictEqual(done.status, 200, done.text);
  const card = (await owner('GET', `/api/cards/${mockRow._id}`)).json;
  const last = card.card.notes[card.card.notes.length - 1];
  assert.match(last.text, /Student asked for a morning slot\.$/, last.text);
  assert.doesNotMatch(JSON.stringify(card.student.row.REMARKS || ''), /student asked/);
});

test('Restore\'s preview counts a student moved to another intake since the backup as changed, never as lost and back', () => {
  const b = createBackups(tempDir('niec-dayrun-backup-'), () => ({}));
  const row = (id, first) => ({ _id: id, 'FIRST NAME': first, 'LAST NAME': 'Madeup', 'APPLICATION STATUS': 'Application Stage' });
  const snap = { students: { sheets: [{ id: 'jan', rows: [row('1', 'Sita'), row('2', 'Ram')] }, { id: 'may', rows: [] }] } };
  const live = { students: { sheets: [{ id: 'jan', rows: [row('1', 'Sita')] }, { id: 'may', rows: [row('2', 'Ram'), row('9', 'Newer')] }] } };
  const c = b.compare(snap, live).students;
  assert.deepStrictEqual([c.backup, c.now, c.comeBack, c.lost, c.changed], [2, 3, 0, 1, 1], JSON.stringify(c));
  assert.deepStrictEqual(c.lostNames, ['Newer Madeup']);
});
