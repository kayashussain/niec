// A small server for the card's documents (answers 83 and 85): two made-up students and four made-up accounts (owner, asha of the
// Application Team, mina of the Mock Team, sunita of the Follow-up Team). Made-up data only.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../../shared/accounts');
const { blankWorkbook } = require('../../student-details/workbook');
const { tempDir } = require('./temp-dir');
const { freePort } = require('./free-port');

const S = 'APPLICATION STATUS';
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..', '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ID = { owner: 'a0a0a0a0a0a0a0a0', asha: 'd3d3d3d3d3d3d3d3', mina: 'e4e4e4e4e4e4e4e4', sunita: 'f5f5f5f5f5f5f5f5' };
const ROWS = [
  { _id: 'app1', 'FIRST NAME': 'Sarita', 'LAST NAME': 'Testone', [S]: 'Application Stage', 'STUDENT SOURCE': 'Social Media', 'APPLICATION SUBMISSION DATE': '2025-09-01' },
  { _id: 'inq1', 'FIRST NAME': 'Anil', 'LAST NAME': 'Testfive', [S]: 'Inquiry', 'STUDENT SOURCE': 'Social Media' },
];

async function startServer(t, { sheets: sheetNames, rows: rowsGiven, cards } = {}) {
  const root = tempDir('niec-answer-83-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const wb = blankWorkbook();
  const blank = Object.fromEntries(wb.sheets[0].columns.map((c) => [c, '']));
  wb.revision = 1;
  wb.sheets[0].rows = (rowsGiven || ROWS).map((r) => ({ ...blank, ...r }));
  // Review 7: named intakes (the first holds the students, the others are empty) and cards, when a test gives them.
  if (sheetNames) {
    wb.sheets = sheetNames.map((name, i) => ({ ...wb.sheets[0], id: `sheet-rv7${i}`, name, rows: i ? [] : wb.sheets[0].rows }));
    wb.activeSheetId = wb.sheets[0].id;
  }
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', wb);
  if (cards) write('cards.json', { cards });
  const hash = hashPassword(PASSWORD);
  const person = (username, name, role, departments) => ({ id: ID[username] || crypto.randomBytes(8).toString('hex'), username, name, email: '', role, departments, passwordHash: hash, mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'Owner Demo', 'admin', []), person('asha', 'Asha Demo', 'staff', ['application']), person('mina', 'Mina Demo', 'staff', ['mock']), person('sunita', 'Sunita Demo', 'staff', ['followup'])] });
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const send = async (method, url, body, raw) => {
      const res = await fetch(base + url, { method, headers: { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const buf = Buffer.from(await res.arrayBuffer());
      let json = null;
      if (/json/.test(res.headers.get('content-type') || '')) { try { json = JSON.parse(buf.toString('utf8')); } catch (e) { /* not JSON */ } }
      return { status: res.status, json, buf };
    };
    const call = (method, url, body) => send(method, url, body, false);
    call.upload = (rowId, key, ext, bytes, slot, confirm) => send('POST', `/api/cards/${rowId}/files/${key}?ext=${encodeURIComponent(ext)}${slot ? `&slot=${slot}` : ''}${confirm ? '&confirm=1' : ''}`, bytes, true);
    call.remove = (rowId, key, slot) => send('POST', `/api/cards/${rowId}/files/${key}/remove${slot ? `?slot=${slot}` : ''}`, {}, false);
    call.download = (rowId, key, slot) => send('GET', `/api/cards/${rowId}/files/${key}${slot > 1 ? `?slot=${slot}` : ''}`);
    assert.strictEqual((await call('POST', '/api/login', { username, password: PASSWORD })).status, 200, username);
    return call;
  };
  const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  const rowOf = (id) => stored().sheets.flatMap((sh) => sh.rows).find((r) => r._id === id);
  return { client, rowOf, dir, base };
}

module.exports = { startServer, PASSWORD };
