// The owner's checker (6 Dec 2026): Security S6 refuses every automated browser; one carrying the secret checker key may log in.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { createAccounts, checkerKeyOk } = require('../shared/accounts');
const { tempDir } = require('./helpers/temp-dir');

const KEY = 'a-checker-key-of-thirty-two-chars!';

function browser(accounts, extra = {}) {
  let cookie = '';
  async function call(method, url, body) {
    const req = new PassThrough();
    req.method = method; req.url = url;
    req.headers = { cookie, 'user-agent': 'Mozilla/5.0 HeadlessChrome/120.0', accept: 'application/json', 'content-type': 'application/json', ...extra };
    req.socket = { remoteAddress: '203.0.113.9' };
    req.end(body === undefined ? '' : JSON.stringify(body));
    const res = { status: null, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, writeHead(s, h) { this.status = s; Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); } };
    await accounts.handleApi(req, res, url);
    const set = res.headers['Set-Cookie'];
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    res.json = res.body ? JSON.parse(res.body) : null;
    return res;
  }
  return { call };
}

async function withAdmin(checkerKey) {
  const dir = tempDir('niec-checker-');
  const records = [];
  const accounts = createAccounts({ dir, blockAutomation: () => true, checkerKey: () => checkerKey, activity: { record: (req, user, what, extra) => records.push({ what, extra }) } });
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  const b = browser(accounts);
  let r = await b.call('POST', '/api/login/first-admin', { setupCode: code.toLowerCase(), name: 'Kayas', username: 'kayas' });
  assert.strictEqual(r.status, 200, r.body);
  r = await b.call('POST', '/api/login/new-password', { password: 'a long admin password' });
  assert.strictEqual(r.json.stage, 'done');
  return { accounts, records };
}

test('checkerKeyOk: only the same key, at least 24 characters, in the X-Checker-Key header', () => {
  const req = (v) => ({ headers: v === undefined ? {} : { 'x-checker-key': v } });
  assert.strictEqual(checkerKeyOk(req(KEY), KEY), true);
  assert.strictEqual(checkerKeyOk(req(KEY + 'x'), KEY), false);
  assert.strictEqual(checkerKeyOk(req(''), KEY), false);
  assert.strictEqual(checkerKeyOk(req(undefined), KEY), false);
  assert.strictEqual(checkerKeyOk(req('short-key'), 'short-key'), false, 'a key under 24 characters lets nobody through');
  assert.strictEqual(checkerKeyOk(req(''), ''), false, 'no key set: nobody is let through');
});

test('an automated browser is refused at login; with the checker key it logs in and Activity says so', async () => {
  const { accounts, records } = await withAdmin(KEY);
  const login = { username: 'kayas', password: 'a long admin password', auto: true };
  let r = await browser(accounts).call('POST', '/api/login', login);
  assert.strictEqual(r.status, 403, 'no key: refused');
  r = await browser(accounts, { 'x-checker-key': 'a-wrong-key-of-thirty-two-chars!!' }).call('POST', '/api/login', login);
  assert.strictEqual(r.status, 403, 'a wrong key: refused');
  r = await browser(accounts, { 'x-checker-key': KEY }).call('POST', '/api/login', login);
  assert.strictEqual(r.status, 200, r.body);
  const last = records.filter((x) => x.what === 'Logged in').pop();
  assert.match(String(last.extra && last.extra.note), /checker/);
});

test('with no checker key on the server, the key header lets nobody in', async () => {
  const { accounts } = await withAdmin('');
  const r = await browser(accounts, { 'x-checker-key': KEY }).call('POST', '/api/login', { username: 'kayas', password: 'a long admin password', auto: true });
  assert.strictEqual(r.status, 403);
});
