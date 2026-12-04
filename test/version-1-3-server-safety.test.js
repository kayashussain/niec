const test = require('node:test');
const { tempDir } = require('./helpers/temp-dir');
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { PassThrough } = require('node:stream');

const tmpDir = () => tempDir('sr360-safety-');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((resolve) => { const s = require('node:net').createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });

// A real server on its own data folder, with the timers that reach outside switched off. Ready once it answers at all (/healthz
// may well answer 503 here, which is what some tests look at).
async function startServer(t, dir, env = {}) {
  const { spawn } = require('node:child_process');
  const port = await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'),
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', STUDENT_DETAILS_DATA_DIR: dir, SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off', ...env },
    stdio: 'ignore',
  });
  t.after(() => { try { child.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i += 1) { try { await fetch(base + '/healthz'); break; } catch (e) { /* not up yet */ } await wait(250); }
  // A browser of its own (its own login cookie). A body given as a string is sent as it is.
  const client = () => {
    let jar = '';
    const fn = async (method, url, body) => {
      const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', accept: 'application/json', ...(jar ? { cookie: jar } : {}) }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) jar = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
      return { status: res.status, type: res.headers.get('content-type') || '', text, json };
    };
    fn.cookie = () => jar;
    return fn;
  };
  const call = client();
  const cookie = call.cookie;
  const loginAdmin = async () => {
    const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
    assert.strictEqual((await call('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' })).status, 200);
    assert.strictEqual((await call('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' })).status, 200);
  };
  return { child, base, call, client, loginAdmin, cookie, port };
}
const S = 'APPLICATION STATUS';
// The Activity record as written.
const activityOf = (dir) => fs.readFileSync(path.join(dir, 'activity.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const sheetOf = (name) => ({ id: 's1', name: 'Jan', columns: ['FIRST NAME', S], rows: [{ _id: 'a', 'FIRST NAME': name, [S]: 'Inquiry' }] });

// Runs `fn` with SITE_URL set to `value`, and puts the old value back afterwards.
async function withSiteUrl(value, fn) {
  const before = process.env.SITE_URL;
  if (value === undefined) delete process.env.SITE_URL; else process.env.SITE_URL = value;
  try { return await fn(); } finally { if (before === undefined) delete process.env.SITE_URL; else process.env.SITE_URL = before; }
}

// A request to the accounts handler, as the server would pass it on.
function fakeRequest(method, url, body, headers = {}) {
  const req = new PassThrough();
  Object.assign(req, { method, url, headers: { 'content-type': 'application/json', ...headers }, socket: { remoteAddress: '127.0.0.1' } });
  req.end(body);
  const res = { headers: {}, body: '', req, setHeader(k, v) { this.headers[k] = v; }, writeHead(s, h) { this.status = s; Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); } };
  return { req, res };
}

test('an https SITE_URL marks the login cookie Secure and sends HSTS, even when the proxy says nothing', async () => {
  const { isSecureRequest, send } = require('../shared/server-utils');
  const plainReq = { headers: {}, socket: {} };
  await withSiteUrl(undefined, () => assert.strictEqual(isSecureRequest(plainReq), false));
  await withSiteUrl('http://localhost:4173', () => assert.strictEqual(isSecureRequest(plainReq), false));
  await withSiteUrl('https://studentrecruit360.com/niec', async () => {
    assert.strictEqual(isSecureRequest(plainReq), true);
    const res = { req: plainReq, writeHead(status, headers) { this.headers = headers; }, end() {} };
    send(res, 200, 'ok', { 'Content-Type': 'text/plain' });
    assert.match(res.headers['Strict-Transport-Security'], /max-age=\d+/);
    // The login cookie.
    const { createAccounts } = require('../shared/accounts');
    const dir = tmpDir();
    const accounts = createAccounts({ dir });
    const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
    const { req, res: out } = fakeRequest('POST', '/api/login/first-admin', JSON.stringify({ setupCode: code, name: 'Owner', username: 'owner' }));
    await accounts.handleApi(req, out, '/api/login/first-admin');
    assert.strictEqual(out.status, 200);
    assert.match(out.headers['Set-Cookie'], /; Secure$/);
  });
});

test('a login request too large or not JSON is answered 413 / 400, not "wrong password"', async () => {
  const { createAccounts } = require('../shared/accounts');
  const accounts = createAccounts({ dir: tmpDir() });
  const big = fakeRequest('POST', '/api/login', JSON.stringify({ username: 'owner', password: 'x'.repeat(9000) }));
  await accounts.handleApi(big.req, big.res, '/api/login');
  assert.strictEqual(big.res.status, 413);
  assert.match(JSON.parse(big.res.body).error, /too large/);
  const broken = fakeRequest('POST', '/api/login', '{"username": "owner", ');
  await accounts.handleApi(broken.req, broken.res, '/api/login');
  assert.strictEqual(broken.res.status, 400);
  assert.doesNotMatch(JSON.parse(broken.res.body).error, /Wrong username/);
  const fine = fakeRequest('POST', '/api/login', JSON.stringify({ username: 'owner', password: 'not the password' }));
  await accounts.handleApi(fine.req, fine.res, '/api/login');
  assert.strictEqual(fine.res.status, 401);
});

test('a copy that passes requests on adds the real address to X-Forwarded-For, so a client cannot make up its own', async () => {
  const { forwardedFor, openDoor, passOn } = require('../student-details/one-writer');
  const { clientIp } = require('../shared/server-utils');
  // Straight from the internet: what the client wrote stays, but the last entry is the address it really came from.
  assert.strictEqual(forwardedFor('6.6.6.6', '203.0.113.7'), '6.6.6.6, 203.0.113.7');
  assert.strictEqual(forwardedFor('', '203.0.113.7'), '203.0.113.7');
  // Through a proxy on this machine or a private network: its header is passed on as it is.
  assert.strictEqual(forwardedFor('198.51.100.4', '127.0.0.1'), '198.51.100.4');
  assert.strictEqual(forwardedFor('198.51.100.4', '10.0.0.5'), '198.51.100.4');
  assert.strictEqual(forwardedFor('', '::1'), '::1');
  assert.strictEqual(forwardedFor('198.51.100.4', ''), '198.51.100.4');
  assert.strictEqual(forwardedFor('', undefined), undefined);
  // The first copy then reads the real address.
  const seen = (xff) => clientIp({ headers: { 'x-forwarded-for': xff }, socket: {} });
  assert.strictEqual(seen(forwardedFor('6.6.6.6', '203.0.113.7')), '203.0.113.7');
  // Over the real door: a request through a local proxy keeps the proxy's header.
  const http = require('node:http');
  const dir = tmpDir();
  const first = http.createServer((req, res) => { res.end(String(req.headers['x-forwarded-for'] || '')); });
  const door = openDoor(dir, first);
  await new Promise((r) => door.once('listening', r));
  const second = passOn(dir, { waitMs: 2000, gone: () => {} }).listen(0, '127.0.0.1');
  await new Promise((r) => second.once('listening', r));
  try {
    const got = await fetch(`http://127.0.0.1:${second.address().port}/x`, { headers: { 'X-Forwarded-For': '198.51.100.4' } }).then((r) => r.text());
    assert.strictEqual(got, '198.51.100.4');
    const none = await fetch(`http://127.0.0.1:${second.address().port}/x`).then((r) => r.text());
    assert.strictEqual(none, '127.0.0.1');
  } finally { second.close(); door.close(); first.close(); }
});

test('a data.json that cannot be read and has no good copy: /healthz says so and no save replaces it', { timeout: 90000 }, async (t) => {
  const dir = tmpDir();
  const damaged = '{"sheets":[{"id"';
  fs.writeFileSync(path.join(dir, 'data.json'), damaged);
  const s = await startServer(t, dir);
  const health = await s.call('GET', '/healthz');
  assert.strictEqual(health.status, 503);
  assert.strictEqual(health.json.ok, false);
  assert.match(health.json.reason, /not loaded/);
  assert.ok(health.json.since && 'code' in health.json, 'the usual fields stay');
  await s.loginAdmin(); // Admin can still log in, to restore a backup
  const save = await s.call('POST', '/api/data', { baseRevision: 0, sheets: [sheetOf('Only one')], activeSheetId: 's1' });
  assert.strictEqual(save.status, 503);
  assert.match(save.json.error, /not loaded/);
  assert.strictEqual(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), damaged, 'the file is left as it was');
  // Every API that needs the students says why, as JSON with 503 (it was 500, or each handler failing its own way).
  for (const url of ['/api/data', '/api/revision', '/api/today', '/api/no-such-thing']) {
    const r = await s.call('GET', url);
    assert.strictEqual(r.status, 503, url);
    assert.match(r.type, /application\/json/, url);
    assert.match(r.json.error, /not loaded/, url);
  }
  // Logins and Restore still answer.
  assert.strictEqual((await s.call('GET', '/api/me')).status, 200);
  assert.strictEqual((await s.call('GET', '/api/restore/backups')).status, 200);
  assert.ok(activityOf(dir).some((e) => e.action === 'Backup problem' && /^Check the data: data\.json could not be read and no backup copy reads/.test(e.changes[0])));
});

test('a recovery from a backup copy at start-up is written in Activity for Admin', { timeout: 90000 }, async (t) => {
  // A damaged data.json: set aside, students back from the rolling copy.
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.backup.json'), JSON.stringify({ revision: 7, activeSheetId: 's1', sheets: [sheetOf('Kept')] }));
  fs.writeFileSync(path.join(dir, 'data.json'), '{"sheets":[{"id"');
  const s = await startServer(t, dir);
  assert.strictEqual((await s.call('GET', '/healthz')).status, 200);
  const entry = activityOf(dir).find((e) => e.action === 'Backup problem');
  assert.ok(entry, 'an Activity entry');
  assert.match(entry.changes[0], /^Check the data: data\.json could not be read, so it was set aside as data\.corrupt-\d+\.json and the students \(1\) were recovered from data\.backup\.json\./);
  assert.strictEqual(entry.account, 'Student Recruit 360 (automatic)');
  s.child.kill('SIGKILL');
  // A missing data.json with a copy left.
  const dir2 = tmpDir();
  fs.writeFileSync(path.join(dir2, 'data.backup.json'), JSON.stringify({ revision: 3, activeSheetId: 's1', sheets: [sheetOf('Back')] }));
  await startServer(t, dir2);
  assert.ok(activityOf(dir2).some((e) => /^Check the data: data\.json was missing, so the students \(1\) were recovered from data\.backup\.json\./.test(e.changes[0])));
});

test('a new installation still starts with an empty workbook and takes its first save', { timeout: 90000 }, async (t) => {
  const dir = tmpDir();
  const s = await startServer(t, dir);
  const health = await s.call('GET', '/healthz');
  assert.strictEqual(health.status, 200);
  assert.strictEqual(health.json.ok, true);
  // What a monitor needs to tell a slow server apart, and nothing secret.
  assert.ok(health.json.since && health.json.code !== undefined && 'startMs' in health.json, 'the fields of before stay');
  assert.strictEqual(health.json.node, process.version);
  assert.ok(Number.isInteger(health.json.rssMb) && health.json.rssMb > 0);
  assert.ok(Number.isInteger(health.json.uptimeS) && health.json.uptimeS >= 0);
  assert.ok(typeof health.json.eventLoopP99Ms === 'number' && health.json.eventLoopP99Ms >= 0, String(health.json.eventLoopP99Ms));
  assert.ok('lastDailyBackup' in health.json);
  assert.ok(health.json.lastDailyBackup === null || !Number.isNaN(Date.parse(health.json.lastDailyBackup)));
  assert.deepStrictEqual(Object.keys(health.json).sort(), ['code', 'eventLoopP99Ms', 'freeDiskMb', 'heapLimitMb', 'heapMb', 'lastDailyBackup', 'node', 'ok', 'readings', 'rssMb', 'since', 'startMs', 'uptimeS'].filter((k) => k !== 'freeDiskMb' || 'freeDiskMb' in health.json).sort());
  await s.loginAdmin();
  const { revision } = (await s.call('GET', '/api/revision')).json;
  const save = await s.call('POST', '/api/data', { baseRevision: revision, sheets: [sheetOf('First')], activeSheetId: 's1' });
  assert.strictEqual(save.status, 200, save.text);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8')).sheets[0].rows[0]['FIRST NAME'], 'First');
  // Every /api/ address answers JSON: an unknown one 404, a wrong method 405 (they were plain text from the page server).
  const unknown = await s.call('GET', '/api/no-such-thing');
  assert.strictEqual(unknown.status, 404);
  assert.match(unknown.type, /application\/json/);
  assert.deepStrictEqual(unknown.json, { error: 'Not found' });
  const wrongMethod = await s.call('GET', '/api/presence');
  assert.strictEqual(wrongMethod.status, 405);
  assert.match(wrongMethod.type, /application\/json/);
  const restoreUnknown = await s.call('GET', '/api/restore/nothing-here');
  assert.ok(restoreUnknown.type.includes('application/json'), restoreUnknown.text);
  const noTab = await s.call('GET', '/api/events');
  assert.strictEqual(noTab.status, 400);
  assert.match(noTab.type, /application\/json/);
});

test('a restart stops at once: the live streams of the sheet and of Incentive, and idle connections, do not hold it', { timeout: 90000 }, async (t) => {
  const http = require('node:http');
  const s = await startServer(t, tmpDir(), { INCENTIVE_PASSWORD: 'Test Gate Pass 1' });
  await s.loginAdmin();
  assert.strictEqual((await s.call('POST', '/incentive/api/unlock', { password: 'Test Gate Pass 1' })).status, 200);
  const agent = new http.Agent({ keepAlive: true });
  t.after(() => agent.destroy());
  // Opens a live stream and resolves once its first bytes have come (the stream itself stays open).
  const openStream = (url) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: s.port, path: url, agent, headers: { cookie: s.cookie(), accept: 'text/event-stream' } }, (res) => {
      assert.strictEqual(res.statusCode, 200, url);
      res.once('data', () => resolve(res));
      res.on('error', () => {});
    }).on('error', reject);
  });
  await openStream('/api/events?id=tab1');
  await openStream('/incentive/api/live');
  // And an idle keep-alive connection.
  await new Promise((resolve) => http.get({ host: '127.0.0.1', port: s.port, path: '/healthz', agent }, (res) => { res.resume(); res.on('end', resolve); }));
  const t0 = Date.now();
  const exited = new Promise((r) => s.child.once('exit', r));
  s.child.kill('SIGTERM');
  await exited;
  assert.ok(Date.now() - t0 < 3000, `stopped in ${Date.now() - t0} ms (the forced exit is at 5 s)`);
});

// Version 1.6 (the owner, 4 Dec 2026, answer 35): the Manager has Admin's rights, so its broken body is answered 400 as Admin's is.
// No account the owner can make is view only any more; the refusal before reading stays for a team's save of a column it may not touch.
test('the Manager\'s save is read as Admin\'s is', { timeout: 90000 }, async (t) => {
  const s = await startServer(t, tmpDir());
  await s.loginAdmin();
  const made = await s.call('POST', '/api/users', { username: 'boss', name: 'Boss', role: 'manager' });
  assert.strictEqual(made.status, 200, made.text);
  const manager = s.client();
  assert.strictEqual((await manager('POST', '/api/login', { username: 'boss', password: made.json.temporaryPassword })).status, 200);
  assert.strictEqual((await manager('POST', '/api/login/new-password', { password: 'Manager-Pass-2026' })).status, 200);
  // A body that is not even JSON: the Manager is not refused for the account, only for the body.
  const r = await manager('POST', '/api/data', '{"sheets": [');
  assert.strictEqual(r.status, 400);
  // Admin's own broken body is still answered 400 as before.
  assert.strictEqual((await s.call('POST', '/api/data', '{"sheets": [')).status, 400);
});
