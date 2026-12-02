// Version 1.3 security items: temporary passwords expire, stronger new passwords, the office mailbox password sealed, the booking
// page's limits and the proxy hops for the client's address.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { createAccounts, passwordProblem } = require('../shared/accounts');
const mailer = require('../shared/mailer');
const { tempDir } = require('./helpers/temp-dir');

function browser(accounts, ip = '203.0.113.5') {
  let cookie = '';
  return async function call(method, url, body) {
    const req = new PassThrough();
    req.method = method;
    req.url = url;
    req.headers = { cookie, 'user-agent': 'Mozilla/5.0 Chrome/120.0', accept: 'application/json', 'content-type': 'application/json' };
    req.socket = { remoteAddress: ip };
    req.end(body === undefined ? '' : JSON.stringify(body));
    const res = {
      status: null, headers: {}, body: '',
      setHeader(k, v) { this.headers[k] = v; },
      writeHead(status, headers) { this.status = status; Object.assign(this.headers, headers); },
      end(b) { this.body = String(b || ''); },
    };
    await accounts.handleApi(req, res, url);
    const set = res.headers['Set-Cookie'];
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    res.json = res.body ? JSON.parse(res.body) : null;
    return res;
  };
}

async function withAdmin(dir, clock, extra = {}) {
  const accounts = createAccounts({ dir, now: () => clock.t, ...extra });
  const admin = browser(accounts);
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.strictEqual((await admin('POST', '/api/login/first-admin', { setupCode: code, name: 'Owner', username: 'owner' })).status, 200);
  assert.strictEqual((await admin('POST', '/api/login/new-password', { password: 'a long admin password' })).json.stage, 'done');
  return { accounts, admin };
}

test('a temporary password stops working after 72 hours; a new one from Admin works again', async (t) => {
  const dir = tempDir('sr360-temp-pw-', t);
  const clock = { t: Date.parse('2026-12-02T09:00:00Z') };
  const { accounts, admin } = await withAdmin(dir, clock);
  const made = await admin('POST', '/api/users', { username: 'asha', name: 'Asha', role: 'staff', departments: ['application'] });
  assert.strictEqual(made.status, 200);
  const stored = JSON.parse(fs.readFileSync(path.join(dir, 'users.json'), 'utf8')).users.find((u) => u.username === 'asha');
  assert.strictEqual(stored.tempIssuedAt, '2026-12-02T09:00:00.000Z', 'the age is kept on the account');

  clock.t += 72 * 3600 * 1000 + 60 * 1000;
  const late = await browser(accounts)('POST', '/api/login', { username: 'asha', password: made.json.temporaryPassword });
  assert.strictEqual(late.status, 401);
  assert.strictEqual(late.json.error, 'This temporary password has expired. Ask Admin for a new one.');
  // The Admin logs in again (a login lasts one working day).
  assert.strictEqual((await admin('POST', '/api/login', { username: 'owner', password: 'a long admin password' })).json.stage, 'done');
  assert.strictEqual((await admin('GET', '/api/users')).json.find((u) => u.username === 'asha').tempExpired, true, 'Users shows it');

  const reset = await admin('POST', `/api/users/${stored.id}`, { action: 'reset-password' });
  assert.strictEqual(reset.status, 200);
  const asha = browser(accounts);
  assert.strictEqual((await asha('POST', '/api/login', { username: 'asha', password: reset.json.temporaryPassword })).json.stage, 'new-password');
  assert.strictEqual((await asha('POST', '/api/login/new-password', { password: 'Nepal@2026!!' })).status, 400, 'Nepal and a year');
  assert.strictEqual((await asha('POST', '/api/login/new-password', { password: 'asha-river-stone' })).json.error, 'The password must not contain your username.');
  assert.strictEqual((await asha('POST', '/api/login/new-password', { password: 'short-one' })).json.error, 'The password needs at least 12 characters.');
  assert.strictEqual((await asha('POST', '/api/login/new-password', { password: 'violet tram kettle' })).json.stage, 'done');
  const after = JSON.parse(fs.readFileSync(path.join(dir, 'users.json'), 'utf8')).users.find((u) => u.username === 'asha');
  assert.ok(!('tempIssuedAt' in after), 'nothing left once their own password is set');
  // Long after, their own password still works: only temporary ones expire.
  clock.t += 30 * 86400 * 1000;
  assert.strictEqual((await browser(accounts)('POST', '/api/login', { username: 'asha', password: 'violet tram kettle' })).json.stage, 'done');
});

test('an account saved before temporary passwords had an age counts from this start, so nobody is shut out by the upload', async (t) => {
  const dir = tempDir('sr360-temp-old-', t);
  const clock = { t: Date.parse('2026-12-02T09:00:00Z') };
  const { admin } = await withAdmin(dir, clock);
  const made = await admin('POST', '/api/users', { username: 'bikram', name: 'Bikram', role: 'staff', departments: ['mock'] });
  // As the older code saved it: no tempIssuedAt, made weeks ago.
  const file = path.join(dir, 'users.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.users.forEach((u) => { if (u.username === 'bikram') { delete u.tempIssuedAt; u.createdAt = '2026-11-01T00:00:00.000Z'; } });
  fs.writeFileSync(file, JSON.stringify(data));
  clock.t = Date.parse('2026-12-10T09:00:00Z'); // the new version starts
  const accounts = createAccounts({ dir, now: () => clock.t });
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).users.find((u) => u.username === 'bikram').tempIssuedAt, '2026-12-10T09:00:00.000Z');
  clock.t += 71 * 3600 * 1000;
  assert.strictEqual((await browser(accounts)('POST', '/api/login', { username: 'bikram', password: made.json.temporaryPassword })).json.stage, 'new-password');
  clock.t += 2 * 3600 * 1000;
  assert.strictEqual((await browser(accounts)('POST', '/api/login', { username: 'bikram', password: made.json.temporaryPassword })).status, 401);
});

test('new passwords: 12 characters, not common, not the username, the company or Nepal with a year', () => {
  for (const pw of ['Password@2026!', 'P@ssw0rd2026!', 'sunshine12345', 'kathmandu123', 'qwertyqwerty', 'iloveyouiloveyou', '980000000123', 'ILoveNepal2026']) {
    assert.ok(passwordProblem(pw), pw);
  }
  assert.match(passwordProblem('Niec-office-2026'), /company/);
  assert.match(passwordProblem('Globaledu-blue-77', { company: 'GlobalEdu Consultancy' }), /company/);
  assert.match(passwordProblem('Nepal@2026'), /12 characters/);
  // A 3-letter username turns up inside ordinary words, so it is not looked for.
  for (const pw of ['ram first password', 'blue mango river', 'Strong-Pass-2026', 'violet tram kettle']) assert.strictEqual(passwordProblem(pw, { username: 'ram' }), null, pw);
  assert.ok(require('../shared/common-passwords').size >= 1000, 'a list of about a thousand common passwords');
});

test('the office mailbox password is sealed once with mail-key, read in both forms, and never lost', (t) => {
  const dir = tempDir('sr360-office-mail-', t);
  const file = path.join(dir, 'mail.json');
  fs.writeFileSync(file, JSON.stringify({ host: 'mail.example.com', port: 465, user: 'office@example.com', pass: 'office secret', from: 'office@example.com' }));
  assert.strictEqual(mailer.loadConfig(dir, {}).pass, 'office secret', 'the older plain form is read');
  createAccounts({ dir }); // the server's start
  const sealed = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.match(sealed.pass, /^sealed:v1:/);
  assert.ok(!fs.readFileSync(file, 'utf8').includes('office secret'));
  assert.strictEqual(sealed.host, 'mail.example.com', 'nothing else changes');
  assert.strictEqual(mailer.loadConfig(dir, {}).pass, 'office secret');
  assert.strictEqual(mailer.sealStoredPassword(dir), 'already');
  assert.strictEqual(mailer.loadConfig(dir, { MAIL_PASSWORD: 'from env' }).pass, 'from env');

  // Without its key the sealed password is not sent and is never written over.
  const key = fs.readFileSync(path.join(dir, 'mail-key'));
  fs.rmSync(path.join(dir, 'mail-key'));
  const cfg = mailer.loadConfig(dir, {});
  assert.strictEqual(cfg.pass, '');
  assert.strictEqual(cfg.passUnreadable, true);
  createAccounts({ dir });
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).pass, sealed.pass, 'left exactly as it was');
  fs.rmSync(path.join(dir, 'mail-key'), { force: true });
  fs.writeFileSync(path.join(dir, 'mail-key'), key);
  assert.strictEqual(mailer.loadConfig(dir, {}).pass, 'office secret', 'the key put back opens it again');

  // A key file that cannot be used: a plain password stays as typed.
  const dir2 = tempDir('sr360-office-mail2-', t);
  fs.writeFileSync(path.join(dir2, 'mail.json'), JSON.stringify({ user: 'o@example.com', pass: 'plain one', from: 'o@example.com' }));
  fs.writeFileSync(path.join(dir2, 'mail-key'), 'too short');
  assert.strictEqual(mailer.sealStoredPassword(dir2), 'no-key');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir2, 'mail.json'), 'utf8')).pass, 'plain one');
  assert.strictEqual(fs.readFileSync(path.join(dir2, 'mail-key'), 'utf8'), 'too short', 'a key file is never replaced');
});

// ---- the booking page's limits ----

function bookingPage(t) {
  const { createMockBookings } = require('../student-details/mock-bookings');
  const { createMockTeamApi } = require('../student-details/mock-team-api');
  const dir = tempDir('sr360-book-limits-', t);
  const clock = { t: Date.parse('2026-11-22T04:15:00Z') };
  const now = () => new Date(clock.t);
  const bookings = createMockBookings(dir, { now, timeZone: 'Asia/Kathmandu' });
  assert.ok(bookings.saveSetup('u1', { teams: 'https://teams.live.com/meet/1', slug: 'bikram', shown: 'Bikram', email: '' }).person);
  const all = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [['08:00', '20:00']]]));
  assert.ok(bookings.saveSlots('u1', { minutes: 30, ahead: 7, notice: 60, weekly: all, dates: {} }).person);
  const api = createMockTeamApi({
    bookings, guidelines: null, portal: { rowIndex: () => new Map() }, cards: { get: () => null }, facts: null,
    accounts: { emailConfig: () => null }, activity: { record() {} }, mailer: null, company: () => '', siteUrlOf: () => '', now,
  });
  let n = 0;
  async function call(method, url, body, ip = `198.51.100.${(n += 1) % 250}`) {
    const req = new PassThrough();
    Object.assign(req, { method, url, headers: { 'content-type': 'application/json' }, socket: { remoteAddress: ip } });
    req.end(body === undefined ? '' : JSON.stringify(body));
    const res = { status: 0, body: '', writeHead(s) { this.status = s; }, setHeader() {}, end(b) { this.body = String(b || ''); } };
    await api.handlePublic(req, res, url, () => {});
    res.json = res.body ? JSON.parse(res.body) : null;
    return res;
  }
  const slots = () => bookings.freeSlots('u1').days.flatMap((d) => d.times.map((x) => ({ day: d.day, time: x.time })));
  const book = (email, extra = {}) => call('POST', '/api/book/bikram', { ...slots()[0], name: 'Test Student', email, ...extra });
  return { bookings, call, book, slots, clock };
}

test('the booking page: a hidden box filled in by a program books nothing, without saying so', async (t) => {
  const { bookings, book } = bookingPage(t);
  const r = await book('bot@example.com', { website: 'http://spam.example' });
  assert.strictEqual(r.status, 200);
  assert.ok(!r.json.token, 'no booking code');
  assert.strictEqual(bookings.all().bookings.length, 0, 'nothing booked');
  assert.ok((await book('real@example.com', { website: '' })).json.token, 'an empty box books as before');
  const page = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'book-page.js'), 'utf8');
  assert.match(page, /website: trap\.value/);
  assert.match(page, /tabindex: '-1'/);
});

test('the booking page: two bookings to come for one email address, however the address is typed', async (t) => {
  const { book } = bookingPage(t);
  assert.ok((await book('sita@example.com')).json.token);
  assert.ok((await book('  SITA@example.com ')).json.token);
  const third = await book('Sita@Example.com');
  assert.strictEqual(third.status, 400);
  assert.match(third.json.error, /already have two mock interviews booked/);
  assert.ok((await book('ram@example.com')).json.token, 'another student is not held back');
});

test('the booking page: a daily limit of new bookings for each Mock person; a move is not a new booking', async (t) => {
  const was = process.env.MOCK_BOOKINGS_PER_DAY;
  t.after(() => { if (was === undefined) delete process.env.MOCK_BOOKINGS_PER_DAY; else process.env.MOCK_BOOKINGS_PER_DAY = was; });
  process.env.MOCK_BOOKINGS_PER_DAY = '3';
  const { call, book, slots, clock } = bookingPage(t);
  const a = await book('a@example.com');
  assert.ok((await book('b@example.com')).json.token);
  const moved = await call('POST', `/api/booking/${a.json.token}/move`, slots()[3]);
  assert.strictEqual(moved.status, 200, moved.body);
  assert.ok((await book('c@example.com')).json.token, 'the move did not use up a place');
  const full = await book('d@example.com');
  assert.strictEqual(full.status, 429);
  assert.strictEqual(full.json.error, 'This booking page is full for today. Please try again tomorrow, or contact the consultancy to book.');
  clock.t += 24 * 3600 * 1000 + 60 * 1000;
  assert.ok((await book('d@example.com')).json.token, 'the next day it is open again');

  process.env.MOCK_BOOKINGS_PER_DAY = 'many'; // not a number: the usual 12
  const other = bookingPage(t);
  for (let i = 0; i < 12; i += 1) assert.ok((await other.book(`s${i}@example.com`)).json.token, `booking ${i + 1}`);
  assert.strictEqual((await other.book('s12@example.com')).status, 429);
});

test('the client address: TRUST_PROXY_HOPS takes that many entries from the right; unset, the last entry as before', (t) => {
  const { clientIp } = require('../shared/server-utils');
  const was = process.env.TRUST_PROXY_HOPS;
  t.after(() => { if (was === undefined) delete process.env.TRUST_PROXY_HOPS; else process.env.TRUST_PROXY_HOPS = was; });
  const req = (remote, xff) => ({ socket: { remoteAddress: remote }, headers: xff === undefined ? {} : { 'x-forwarded-for': xff } });
  const forged = '1.2.3.4, 203.0.113.9, 10.0.0.7'; // a made-up entry, the client seen by the outer proxy, the outer proxy seen by the inner
  delete process.env.TRUST_PROXY_HOPS;
  assert.strictEqual(clientIp(req('127.0.0.1', forged)), '10.0.0.7', 'unchanged: the last entry');
  assert.strictEqual(clientIp(req('198.51.100.1', forged)), '198.51.100.1', 'unchanged: a public socket ignores the header');
  process.env.TRUST_PROXY_HOPS = '1';
  assert.strictEqual(clientIp(req('127.0.0.1', '1.2.3.4, 203.0.113.9')), '203.0.113.9', 'one proxy: its own entry');
  process.env.TRUST_PROXY_HOPS = '2';
  assert.strictEqual(clientIp(req('127.0.0.1', forged)), '203.0.113.9', "two proxies: the outer one's entry");
  assert.strictEqual(clientIp(req(undefined, forged)), '203.0.113.9', 'through the private door (no socket address)');
  assert.strictEqual(clientIp(req('127.0.0.1', '203.0.113.9')), '203.0.113.9', 'fewer entries than the setting');
  assert.strictEqual(clientIp(req('198.51.100.1', forged)), '198.51.100.1', 'still never from a public socket');
  assert.strictEqual(clientIp(req('127.0.0.1')), '127.0.0.1');
  for (const bad of ['0', '-1', 'one', '1.5', '']) {
    process.env.TRUST_PROXY_HOPS = bad;
    assert.strictEqual(clientIp(req('127.0.0.1', forged)), '10.0.0.7', `"${bad}" is treated as unset`);
  }
});
