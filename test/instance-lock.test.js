const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { acquire, STALE_MS } = require('../student-details/instance-lock');
const { tempDir } = require('./helpers/temp-dir');

const tmp = () => tempDir('sr360-lock-');

test('a second copy on the same data folder refuses; a stopped or stale one is taken over', () => {
  const dir = tmp();
  const a = acquire(dir, { pid: 1001, isAlive: () => true });
  assert.ok(!a.error);
  const b = acquire(dir, { pid: 1002, isAlive: () => true });
  assert.match(b.error, /already running/);
  assert.ok(fs.existsSync(path.join(dir, 'server.lock')), 'the refused copy leaves the first one\'s lock alone');
  a.release();
  assert.ok(!fs.existsSync(path.join(dir, 'server.lock')));
  // the first copy crashed: its process is gone
  const c = acquire(dir, { pid: 1003, isAlive: () => true });
  const d = acquire(dir, { pid: 1004, isAlive: () => false });
  assert.ok(!d.error, 'a lock of a process that is gone is taken over');
  d.release(); c.release();
  // a heartbeat older than a minute
  const t0 = Date.now();
  acquire(dir, { pid: 1005, now: () => t0, isAlive: () => true });
  const e = acquire(dir, { pid: 1006, now: () => t0 + STALE_MS + 1, isAlive: () => true });
  assert.ok(!e.error, 'a lock nobody has refreshed for a minute is taken over');
  // the same process number after a restart (a container that always starts as the same number)
  const f = acquire(dir, { pid: 1006, isAlive: () => true });
  assert.ok(!f.error);
  // an unreadable lock file is treated as left over
  fs.writeFileSync(path.join(dir, 'server.lock'), 'garbage');
  assert.ok(!acquire(dir, { pid: 1007 }).error);
});

test('a copy that stalled and lost its lock stops at its next heartbeat instead of writing over the new holder', () => {
  const dir = tmp();
  const file = path.join(dir, 'server.lock');
  const exits = [];
  const t0 = Date.now();
  const a = acquire(dir, { pid: 2001, now: () => t0, isAlive: () => true, exit: (code) => exits.push(code) });
  a.beat();
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).pid, 2001, 'its own lock is refreshed as before');
  assert.deepStrictEqual(exits, []);
  // A long stall: another copy finds the lock stale and takes it over.
  const b = acquire(dir, { pid: 2002, now: () => t0 + STALE_MS + 1, isAlive: () => true });
  assert.ok(!b.error);
  a.beat();
  assert.deepStrictEqual(exits, [1], 'the stalled copy stops');
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).pid, 2002, 'and writes nothing over the new holder');
  // A holder that is gone, or a lock file that went missing, is simply written again.
  const c = acquire(tmp(), { pid: 2003, isAlive: (p) => p === 2003, exit: (code) => exits.push(code) });
  fs.writeFileSync(c.file, JSON.stringify({ pid: 2004, at: Date.now() }));
  c.beat();
  assert.strictEqual(JSON.parse(fs.readFileSync(c.file, 'utf8')).pid, 2003);
  fs.unlinkSync(c.file);
  c.beat();
  assert.strictEqual(JSON.parse(fs.readFileSync(c.file, 'utf8')).pid, 2003);
  assert.deepStrictEqual(exits, [1]);
});

test('a second real server writes nothing: it passes requests to the first, and stops when the first is gone', { timeout: 90000 }, async (t) => {
  const { spawn } = require('node:child_process');
  const net = require('node:net');
  // Ports the system says are free, and waits that end as soon as the server answers, so the test neither clashes with another
  // run nor depends on how fast this machine starts a server.
  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  const until = async (what, ok, ms = 30000) => {
    const end = Date.now() + ms;
    for (;;) {
      try { if (await ok()) return; } catch (e) { /* not yet */ }
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  };
  const dir = tmp();
  const env = { SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' };
  const run = (port) => spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env: { ...process.env, ...env, PORT: String(port), HOST: '127.0.0.1', STUDENT_DETAILS_DATA_DIR: dir }, stdio: 'ignore' });
  const [portA, portB] = [await freePort(), await freePort()];
  const first = run(portA);
  t.after(() => first.kill());
  await until('the first copy', async () => (await fetch(`http://127.0.0.1:${portA}/healthz`)).ok);
  const second = run(portB);
  t.after(() => second.kill());
  await until('the second copy', async () => (await fetch(`http://127.0.0.1:${portB}/healthz`)).ok);
  const owner = () => JSON.parse(fs.readFileSync(path.join(dir, 'server.lock'), 'utf8')).pid;
  assert.strictEqual(owner(), first.pid, 'the lock stays with the first copy');
  // Many requests at once through the second copy, answered by the first: the same copy (its start time and code) every time. The
  // memory, uptime and free disk in the answer move on between requests, so they are not compared.
  const same = (r) => r.json().then((j) => `${r.status} ${j.ok} ${j.since} ${j.code}`);
  const answers = await Promise.all(Array.from({ length: 40 }, () => fetch(`http://127.0.0.1:${portB}/healthz`).then(same)));
  const distinct = [...new Set(answers)];
  assert.strictEqual(distinct.length, 1, 'every request gets the same answer: ' + distinct.join(' | '));
  assert.strictEqual(distinct[0], await fetch(`http://127.0.0.1:${portA}/healthz`).then(same));
  assert.match(distinct[0], /^200 true /);
  // The same answer as from the first copy, with a refusal staying a refusal and a posted body arriving.
  assert.strictEqual((await fetch(`http://127.0.0.1:${portB}/api/users`)).status, 401);
  const post = (port) => fetch(`http://127.0.0.1:${port}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'nobody', password: 'wrong-password' }) }).then(async (r) => r.status + ' ' + await r.text());
  assert.strictEqual(await post(portB), await post(portA));
  assert.strictEqual(owner(), first.pid);
  // The first copy goes away: the second says so once and stops, so the host can start a fresh one.
  const left = new Promise((r) => second.on('exit', r));
  first.kill('SIGKILL');
  await new Promise((r) => first.on('exit', r));
  const last = await fetch(`http://127.0.0.1:${portB}/healthz`).then((r) => r.status, () => 'closed');
  assert.ok(last === 503 || last === 'closed', String(last));
  assert.strictEqual(await left, 1);
});
