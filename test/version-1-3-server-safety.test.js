const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { PassThrough } = require('node:stream');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sr360-safety-'));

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
