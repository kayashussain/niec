// Version 1.1 (the owner, 29 Nov 2026: no student access for now). A student login made before (stored in users.json) can no
// longer log in or reach any page or data; Admin can no longer make one; the student portal and the student shortlist are gone.
// The stored account itself is kept (nothing is deleted), shown on Users as switched off. The Follow-up section (messages to many)
// is gone; the person's own email and signature page stays. All people here are made up.
const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');

const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const hash = (pw) => { const salt = crypto.randomBytes(16); return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(pw, salt, 32).toString('hex')}`; };

test('a stored student login cannot log in, and nothing of the student view is left', { timeout: 120000 }, async (t) => {
  const dir = tempDir('sr360-nostudent-');
  fs.writeFileSync(path.join(dir, 'users.json'), JSON.stringify({ users: [{ id: 'u-student-old', username: 'sita', name: 'Sita Demo', email: '', role: 'student', departments: [], studentRow: 'row-old', passwordHash: hash('Student-Strong-2026'), mustChangePassword: false, createdAt: new Date().toISOString() }] }));
  // As on the live server: the one-time removal of student logins (20 Nov 2026) has already run, so later student logins are stored.
  fs.writeFileSync(path.join(dir, 'planning.json'), JSON.stringify({ targets: {}, spend: [], events: [], decisions: [], market: [], settings: { tidied: ['student-logins-2026-11-20'] } }));
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env: { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir }, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const person = () => { let cookie = ''; return async (method, url, body) => {
    const res = await fetch(base + url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, redirect: 'manual' });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const tx = await res.text(); let json = null; try { json = JSON.parse(tx); } catch (e) { /* not JSON */ }
    return { status: res.status, json, location: res.headers.get('location'), text: tx };
  }; };

  // The old student login is refused like a wrong password, and gets no session.
  const stu = person();
  assert.strictEqual((await stu('POST', '/api/login', { username: 'sita', password: 'Student-Strong-2026' })).status, 401, 'a student login cannot log in');
  assert.strictEqual((await stu('GET', '/api/data')).status, 401);

  // Admin: no student login can be made; the old one shows as switched off (kept, not deleted).
  const admin = person();
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  await admin('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' });
  await admin('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' });
  assert.match((await admin('POST', '/api/users', { username: 'hari', name: 'Hari', email: '', role: 'student', studentRow: 'row-x' })).json.error, /Student logins are switched off/);
  const listed = (await admin('GET', '/api/users')).json;
  const old = (listed.users || listed).find((u) => u.username === 'sita');
  assert.ok(old, 'the stored account is kept');
  assert.strictEqual(old.accessLabel, 'Student login (switched off)');

  // The student portal, its data and the student shortlist are gone.
  for (const url of ['/my-portal', '/my-portal-page.js', '/shortlist.js']) assert.strictEqual((await admin('GET', url)).status, 404, url);
  for (const url of ['/api/my-portal', '/api/shortlist']) assert.notStrictEqual((await admin('GET', url)).status, 200, url);
  // The Follow-up section (messages to many) is gone; the person's own email and signature page stays.
  assert.strictEqual((await admin('POST', '/api/bulk/preview', { ids: [] })).status, 410);
  assert.strictEqual((await admin('GET', '/api/bulk/students')).status, 410);
  const page = await admin('GET', '/bulk');
  assert.strictEqual(page.status, 200);
  assert.match(page.text, /Your email and signature/);
});
