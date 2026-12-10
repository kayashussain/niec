// Deep review 5 (10 Dec 2026), the security and logic review of answer 72's partner pages: a commission structure typed in with no
// PDF counts as commission (Delete is refused, so the table is not lost), the PDF of a saved structure cannot be removed from under
// it, a file uploaded as an agreement is never taken as a structure's PDF, an agreement's "valid from" is a real day, and the pages
// never list a commission PDF as an agreement nor leave a refused Save's PDF behind. Every name here is made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

const PASSWORD = 'Made-Up-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

async function server(t) {
  const root = tempDir('niec-deep5-sec-', t);
  const dir = path.join(root, 'student-details');
  const incentiveDir = path.join(root, 'counselor-incentive');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(incentiveDir);
  const demo = buildDemo({ today: today() });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', [])] });
  const port = await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: incentiveDir, INCENTIVE_PASSWORD: 'Test Gate 1', SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { child.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  const jar = {};
  const call = async (method, url, body) => {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(base + url, { method, redirect: 'manual', body: body === undefined ? undefined : (raw ? body : JSON.stringify(body)), headers: { 'Content-Type': raw ? 'application/octet-stream' : 'application/json', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') } });
    res.headers.getSetCookie().forEach((c) => { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: res.status, json, text };
  };
  assert.strictEqual((await call('POST', '/api/login', { username: 'owner', password: PASSWORD })).status, 200);
  return { call, intake: demo.workbook.sheets[0].name };
}

test('commission structures and agreements keep each other whole on the server', { timeout: 120000 }, async (t) => {
  const { call, intake } = await server(t);
  const pdf = Buffer.from('%PDF-1.4\n% made-up file\n');
  for (const kind of ['b2b', 'direct']) {
    const p = (await call('POST', `/api/${kind}`, { name: kind === 'b2b' ? 'Made Up Partner Deep Five' : 'Made Up Deep Five University' })).json;
    assert.ok(p && p.id, `${kind}: made`);
    // 1. A table typed in with no PDF is commission: Delete is refused (it would have been lost with the card).
    const typed = await call('POST', `/api/${kind}/${p.id}/commission-structure`, { intake, fileId: '', rows: [{ university: 'Made Up University', level: 'All', commission: '11%' }] });
    assert.strictEqual(typed.status, 200, typed.text);
    const del = await call('POST', `/api/${kind}/${p.id}/delete`, {});
    assert.notStrictEqual(del.status, 200, `${kind}: a partner with a commission structure is not deleted`);
    assert.ok((await call('GET', `/api/${kind}/${p.id}`)).json.commissionStructures.length === 1, `${kind}: the table is still there`);

    // 2. An agreement's "valid from" is a day on the calendar.
    const bad = await call('POST', `/api/${kind}/${p.id}/files?name=Agreement.pdf&kind=agreement&validFrom=2027-13-45`, pdf);
    assert.strictEqual(bad.status, 200, bad.text);
    const agreement = bad.json.agreements[bad.json.agreements.length - 1];
    assert.strictEqual(agreement.validFrom, undefined, `${kind}: 2027-13-45 is not kept`);
    const good = await call('POST', `/api/${kind}/${p.id}/files?name=Renewal.pdf&kind=agreement&validFrom=2027-01-31`, pdf);
    assert.strictEqual(good.json.agreements[good.json.agreements.length - 1].validFrom, '2027-01-31');

    // 3. A file uploaded as an agreement is never a commission structure's PDF (it would leave the Agreements list).
    const asPdf = await call('POST', `/api/${kind}/${p.id}/commission-structure`, { intake, fileId: agreement.id, rows: [{ university: 'Made Up University', level: 'All', commission: '12%' }] });
    assert.strictEqual(asPdf.status, 400, `${kind}: an agreement is refused as the PDF`);

    // 4. The PDF of a saved structure is not removed from under its table; once the table is removed, the PDF may go.
    const com = await call('POST', `/api/${kind}/${p.id}/files?name=Commission.pdf&kind=commission`, pdf);
    const comId = com.json.agreements[com.json.agreements.length - 1].id;
    assert.strictEqual((await call('POST', `/api/${kind}/${p.id}/commission-structure`, { intake, fileId: comId, rows: [{ university: 'Made Up University', level: 'All', commission: '12%' }] })).status, 200);
    const rm = await call('POST', `/api/${kind}/${p.id}/files/${comId}/delete`, {});
    assert.strictEqual(rm.status, 409, `${kind}: ${rm.text}`);
    assert.match(rm.json.error, /commission structure/);
    assert.ok((await call('GET', `/api/${kind}/${p.id}`)).json.agreements.some((a) => a.id === comId), `${kind}: the PDF is kept`);
    assert.strictEqual((await call('POST', `/api/${kind}/${p.id}/commission-structure/delete`, { intake })).status, 200);
    assert.strictEqual((await call('POST', `/api/${kind}/${p.id}/files/${comId}/delete`, {})).status, 200, `${kind}: free once its table is gone`);
  }
});

test('the pages: no commission PDF among the agreement files, no PDF left by a refused Save, the row limit said before sending', () => {
  const direct = read('student-details/direct-page.js');
  const draw = /function drawFiles\(\) \{([\s\S]*?)\n    \}/.exec(direct)[1];
  assert.match(draw, /filter\(isAgreementFile\)/, 'the Edit window lists the agreements only');
  assert.match(direct, /const isAgreementFile = \(a\) => \(a\.kind \? a\.kind === 'agreement'/);
  const page = read('student-details/commission-structure-page.js');
  assert.match(page, /const MAX_ROWS = 600;/, 'Adventus lists 380 UK rates (10 Dec 2026): 600 a table');
  assert.ok(page.indexOf('out.length > MAX_ROWS') > 0 && page.indexOf('out.length > MAX_ROWS') < page.indexOf('&kind=commission'), 'checked before the PDF is sent');
  assert.match(page, /files\/\$\{uploaded\}\/delete/, 'a refused Save takes its PDF away again');
});
