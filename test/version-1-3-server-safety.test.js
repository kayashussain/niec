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
