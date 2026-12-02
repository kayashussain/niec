// Version 1.3, work lists and the figures behind them (see the commit messages for the why). All students are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('the removed Follow-up addresses answer 410 before any check of who asks', () => {
  const api = read('student-details/portal-api.js');
  const gone = api.indexOf("sendJSON(res, 410, { error: 'Follow-up (messages to many students) was removed.");
  assert.ok(gone > 0);
  // No 403 about /api/bulk/* is left anywhere (it would come first for some teams and hide the 410).
  assert.ok(!/\/api\/bulk\/[a-z-]+'[^\n]*sendJSON\(res, 403/.test(api), 'no 403 for the removed addresses');
});

// ---- a real server with made-up students ----
const os = require('node:os');
const net = require('node:net');
const { spawn } = require('node:child_process');
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
async function boot(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr360-1-3-lists-'));
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const person = () => { let cookie = ''; return async (method, url, body) => {
    const res = await fetch(base + url, { method, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const tx = await res.text(); let json = null; try { json = JSON.parse(tx); } catch (e) { /* not JSON */ }
    return { status: res.status, json, text: tx };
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
  let n = 0;
  const add = async (first, stage, extra = {}) => {
    n += 1;
    return (await admin('POST', '/api/students/new', { stage, fields: { 'FIRST NAME': first, 'LAST NAME': 'Demo', 'CONTACT NUMBER': `98000${String(n).padStart(5, '0')}`, 'STUDENT SOURCE': 'Visitor', ...extra } })).json.id;
  };
  // Sets cells straight on the sheet, as Admin does on All Students.
  const setCells = async (changes) => {
    const wb = (await admin('GET', '/api/data')).json;
    wb.sheets.forEach((sh) => sh.rows.forEach((r) => { if (changes[r._id]) Object.assign(r, changes[r._id]); }));
    const out = await admin('POST', '/api/data', { baseRevision: wb.revision, sheets: wb.sheets, activeSheetId: wb.activeSheetId });
    assert.strictEqual(out.status, 200, JSON.stringify(out.json));
  };
  return { dir, admin, login, add, setCells, person };
}

test('opening WhatsApp after a follow-up note keeps the next follow-up date (the note is the contact)', { timeout: 120000 }, async (t) => {
  const { admin, login, add } = await boot(t);
  const fu = await login('ram', { departments: ['followup'] });
  const a = await add('Aarati', 'Inquiry');
  const of = async () => (await fu('GET', '/api/followup')).json.students.find((s) => s.id === a);
  assert.strictEqual((await fu('POST', `/api/followup/${a}`, { action: 'note', text: 'Likes Business, sends transcripts', next: day(3) })).status, 200);
  assert.strictEqual((await of()).state, 'ok');
  const wa = await fu('POST', `/api/cards/${a}/messages/send`, { channel: 'whatsapp', whatsapp: 'Hello {first_name}' });
  assert.strictEqual(wa.json.status, 'opened', JSON.stringify(wa.json));
  const s = await of();
  assert.strictEqual(s.state, 'ok', 'still waiting for its date, not due again');
  assert.strictEqual(s.next.date, day(3));
  // The opened record itself is kept on the card.
  assert.ok((await admin('GET', `/api/cards/${a}`)).json.card.messages.some((m) => m.channel === 'whatsapp' && m.status === 'opened'));
  // Today's inquiries list agrees: not due.
  assert.ok(!(await admin('GET', '/api/today')).json.sections.find((x) => x.key === 'inquiries').students.some((r) => r.id === a));
});
