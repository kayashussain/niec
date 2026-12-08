// No student data may be lost (the night review of 7 Dec 2026): a stop while another copy passes a save on, a passing copy that meets
// a first copy still starting, the restart file that could stop every fresh copy, a restore or Start fresh that fails part-way, a line
// cut short by a full disk, and files removed only after the list that names them is saved.
const { cardSet } = require('./helpers/card-set'); // answer 66: a detail is changed on the card
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { openDoor, passOn, holderStarting } = require('../student-details/one-writer');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const listening = (srv) => new Promise((r) => (srv.listening ? r() : srv.once('listening', r)));

// A request sent by hand, so its body can be held back: { send(rest), answer: Promise<{ status, text }> }.
function slowRequest(port, method, url, body, headers = {}) {
  let resolve;
  const answer = new Promise((r) => { resolve = r; });
  const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), ...headers } }, (res) => {
    let text = ''; res.on('data', (c) => { text += c; }); res.on('end', () => resolve({ status: res.statusCode, text }));
  });
  req.on('error', (e) => resolve({ status: 0, text: e.message }));
  req.write(body.slice(0, 5));
  return { answer, send: () => req.end(body.slice(5)) };
}

test('a stop waits for a save already passed through the private door, and closes the door to new ones', async () => {
  const dir = tempDir('niec-door-');
  let saved = null;
  const first = http.createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { saved = b; res.end('saved'); }); });
  const door = openDoor(dir, first);
  await listening(door);
  const second = passOn(dir, { waitMs: 300, gone: () => {}, starting: () => false }).listen(0, '127.0.0.1');
  await listening(second);
  try {
    const r = slowRequest(second.address().port, 'POST', '/api/save', '{"name":"Asha Gurung"}');
    for (let i = 0; i < 200 && door.openRequests() < 1; i += 1) await wait(50); // up to 10 s on a busy machine (was a fixed 200 ms)
    assert.strictEqual(door.openRequests(), 1, 'the save is on its way through the door');
    let finished = false;
    door.finish(() => { finished = true; });
    await wait(100);
    assert.strictEqual(finished, false, 'the stop waits while the save is still coming');
    r.send();
    const got = await r.answer;
    assert.deepStrictEqual([got.status, got.text], [200, 'saved'], 'the save is answered, not cut off with 502');
    assert.strictEqual(saved, '{"name":"Asha Gurung"}', 'and written whole');
    for (let i = 0; i < 20 && !finished; i += 1) await wait(25);
    assert.ok(finished, 'the stop goes on once it is answered');
    const late = await fetch(`http://127.0.0.1:${second.address().port}/x`).then((x) => x.status);
    assert.strictEqual(late, 503, 'a request after the door closed is told to try again (nothing reached the first copy)');
  } finally { second.close(); first.close(); }
});

test('a passing copy waits once more for a first copy still starting, instead of answering 503', async () => {
  const dir = tempDir('niec-door-');
  const first = http.createServer((req, res) => res.end('hello'));
  const second = passOn(dir, { waitMs: 300, gone: () => {}, starting: () => true }).listen(0, '127.0.0.1');
  await listening(second);
  let door;
  setTimeout(() => { door = openDoor(dir, first); }, 450); // the first copy opens its door after the first wait
  try {
    const r = await fetch(`http://127.0.0.1:${second.address().port}/x`);
    assert.deepStrictEqual([r.status, await r.text()], [200, 'hello']);
  } finally { second.close(); if (door) door.close(); first.close(); }
  // No live copy holds the lock: no second wait.
  const dir2 = tempDir('niec-door-');
  let gone = 0;
  const lone = passOn(dir2, { waitMs: 200, gone: () => { gone += 1; } }).listen(0, '127.0.0.1');
  await listening(lone);
  try {
    const t0 = Date.now();
    assert.strictEqual((await fetch(`http://127.0.0.1:${lone.address().port}/x`)).status, 503);
    assert.ok(Date.now() - t0 < 1500, 'answered after one wait');
    for (let i = 0; i < 20 && !gone; i += 1) await wait(25);
    assert.strictEqual(gone, 1, 'and the passing copy stops, so the host starts a fresh one');
  } finally { lone.close(); }
});

test('the lock says whether its holder is starting or stopping', () => {
  const dir = tempDir('niec-door-');
  const lock = path.join(dir, 'server.lock');
  assert.strictEqual(holderStarting(dir), false, 'no lock');
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 5000)']);
  try {
    fs.writeFileSync(lock, JSON.stringify({ pid: child.pid, at: Date.now() }));
    assert.strictEqual(holderStarting(dir), true, 'a live holder with a fresh heartbeat');
    fs.writeFileSync(lock, JSON.stringify({ pid: child.pid, at: Date.now(), stopping: true }));
    assert.strictEqual(holderStarting(dir), false, 'one that is stopping is not waited for');
    fs.writeFileSync(lock, JSON.stringify({ pid: child.pid, at: Date.now() - 120000 }));
    assert.strictEqual(holderStarting(dir), false, 'a stale heartbeat');
  } finally { child.kill(); }
  const { acquire } = require('../student-details/instance-lock');
  const mine = acquire(dir, { pid: process.pid });
  assert.ok(mine.stop, 'the holder can say it is stopping');
  mine.stop();
  assert.strictEqual(JSON.parse(fs.readFileSync(lock, 'utf8')).stopping, true);
  mine.release();
});

test('a request that changes nothing is sent once more when the first copy goes away; a save never twice', async () => {
  const dir = tempDir('niec-door-');
  const seen = { GET: 0, POST: 0 };
  const first = http.createServer((req, res) => {
    seen[req.method] += 1;
    if (seen[req.method] === 1) { req.socket.destroy(); return; } // gone before answering
    req.resume(); req.on('end', () => res.end('ok'));
  });
  const door = openDoor(dir, first);
  await listening(door);
  const second = passOn(dir, { waitMs: 300, gone: () => {}, starting: () => false }).listen(0, '127.0.0.1');
  await listening(second);
  try {
    const get = await fetch(`http://127.0.0.1:${second.address().port}/api/data`);
    assert.deepStrictEqual([get.status, await get.text()], [200, 'ok'], 'the GET is answered by the second try');
    assert.strictEqual(seen.GET, 2);
    const post = await fetch(`http://127.0.0.1:${second.address().port}/api/data`, { method: 'POST', body: '{"x":1}', headers: { 'content-type': 'application/json' } });
    assert.strictEqual(post.status, 502, 'a save is not sent again: it may have been written before its answer was lost');
    assert.strictEqual(seen.POST, 1);
  } finally { second.close(); door.close(); first.close(); }
});

// A real server, on its own data folder, with the timers that reach outside off.
async function startServer(t, dir, port, env = {}) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'),
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', STUDENT_DETAILS_DATA_DIR: dir, SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off', ...env },
    stdio: process.env.SHOW_SERVER ? ['ignore', fs.openSync(process.env.SHOW_SERVER, 'a'), fs.openSync(process.env.SHOW_SERVER, 'a')] : 'ignore',
  });
  child.exited = null;
  child.on('exit', (code) => { child.exited = code; });
  t.after(() => { try { child.kill('SIGKILL'); } catch (e) { /* gone */ } });
  return child;
}
async function upAt(port) { for (let i = 0; i < 240; i += 1) { try { await fetch(`http://127.0.0.1:${port}/healthz`); return true; } catch (e) { await wait(250); } } return false; }
function person(port) {
  let jar = '';
  return async (method, url, body) => {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { 'content-type': 'application/json', accept: 'application/json', ...(jar ? { cookie: jar } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) jar = set.split(';')[0];
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: res.status, json, cookie: jar };
  };
}
async function loginAdmin(dir, call) {
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.strictEqual((await call('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' })).status, 200);
  const r = await call('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' });
  assert.strictEqual(r.status, 200);
  return r.cookie;
}

test('the host retiring the copy that holds the data in the middle of a save passed on by another copy: the save is made', { timeout: 120000 }, async (t) => {
  const dir = tempDir('niec-retire-');
  const port1 = await freePort();
  const primary = await startServer(t, dir, port1);
  assert.ok(await upAt(port1), 'the first copy started');
  const cookie = await loginAdmin(dir, person(port1));
  const port2 = await freePort();
  await startServer(t, dir, port2); // finds the lock held: only passes requests on
  assert.ok(await upAt(port2), 'the second copy started');
  const r = slowRequest(port2, 'POST', '/api/restore/backup-now', '{"note":"made while the host retires the first copy"}', { cookie });
  await wait(300);
  primary.kill('SIGTERM'); // the host retires it while the save is still coming in
  await wait(400);
  r.send();
  const got = await r.answer;
  assert.strictEqual(got.status, 200, `the save is answered (was 502 before the fix): ${got.text}`);
  const id = JSON.parse(got.text).id;
  assert.ok(fs.existsSync(path.join(dir, 'daily-backups', `niec-${id}.json.gz`)), 'and it was made');
  for (let i = 0; i < 300 && primary.exited === null; i += 1) await wait(100); // up to 30 s on a busy machine
  assert.strictEqual(primary.exited, 0, 'then the first copy stopped cleanly');
  assert.ok(!fs.existsSync(path.join(dir, 'server.lock')), 'and gave the lock back');
});

test('a restart file dated in the future does not stop every fresh copy; a real touch still does', { timeout: 120000 }, async (t) => {
  const dir = tempDir('niec-restart-');
  const restartFile = path.join(dir, 'restart.txt');
  fs.writeFileSync(restartFile, '');
  const ahead = new Date(Date.now() + 60 * 60 * 1000); // a clock an hour ahead
  fs.utimesSync(restartFile, ahead, ahead);
  const port = await freePort();
  const server = await startServer(t, path.join(dir, 'data'), port, { RESTART_FILE: restartFile, RESTART_CHECK_MS: '200' });
  assert.ok(await upAt(port), 'started');
  await wait(1500);
  assert.strictEqual(server.exited, null, 'a copy started after the touch keeps running, however the file is dated (no stop, restart, stop loop)');
  const later = new Date(Date.now() + 2 * 60 * 60 * 1000);
  fs.utimesSync(restartFile, later, later);
  for (let i = 0; i < 150 && server.exited === null; i += 1) await wait(200); // up to 30 s on a busy machine
  assert.strictEqual(server.exited, 0, 'touched again after the start: it stops cleanly');
});

test('a restore that cannot be finished puts back what it had changed: never half done', { timeout: 120000 }, async (t) => {
  const dir = tempDir('niec-restore-');
  fs.writeFileSync(path.join(dir, 'cards.json'), JSON.stringify({ cards: {} })); // read once by the server, then kept in memory
  const port = await freePort();
  await startServer(t, dir, port);
  assert.ok(await upAt(port));
  const admin = person(port);
  await loginAdmin(dir, admin);
  const nameNow = async () => (await admin('GET', '/api/data')).json.sheets[0].rows.find((r) => r._id === 'kept-one')['FIRST NAME'];
  const saveName = async (name) => {
    const wb = (await admin('GET', '/api/data')).json;
    const row = wb.sheets[0].rows.find((r) => r._id === 'kept-one');
    if (row) { assert.strictEqual((await cardSet(admin, 'kept-one', { 'FIRST NAME': name })).status, 200); return; } // on the card (answer 66)
    wb.sheets[0].rows.push({ _id: 'kept-one', 'FIRST NAME': name, 'LAST NAME': 'Thapa', 'CONTACT NUMBER': '9800000000' });
    assert.strictEqual((await admin('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision })).status, 200);
  };
  await saveName('Before');
  const copy = (await admin('POST', '/api/restore/backup-now', {})).json.id;
  await saveName('After');
  // The student cards cannot be written (as on a full disk): a folder where cards.json should be.
  const cardsFile = path.join(dir, 'cards.json');
  fs.rmSync(cardsFile, { force: true });
  fs.mkdirSync(cardsFile);
  const failed = await admin('POST', '/api/restore', { id: copy, parts: ['students', 'cards'] });
  assert.strictEqual(failed.status, 500);
  assert.match(failed.json.error, /put back as it was\. Nothing was restored/);
  assert.strictEqual(await nameNow(), 'After', 'the students were put back too, so the data is not half from the backup');
  // Start fresh the same way: nothing deleted.
  const fresh = await admin('POST', '/api/restore/fresh-start', { confirm: 'START FRESH' });
  assert.strictEqual(fresh.status, 500);
  assert.match(fresh.json.error, /Nothing was deleted/);
  assert.strictEqual(await nameNow(), 'After', 'Start fresh left the students as they were');
  const activity = fs.readFileSync(path.join(dir, 'activity.jsonl'), 'utf8');
  assert.match(activity, /could not be finished/, 'Admin sees it in Activity');
  // Once the cards can be written, the same restore goes through.
  fs.rmdirSync(cardsFile);
  const done = await admin('POST', '/api/restore', { id: copy, parts: ['students', 'cards'] });
  assert.strictEqual(done.status, 200);
  assert.strictEqual(await nameNow(), 'Before');
});

test('a record line cut short by a full disk is taken off again, so the next line is not lost with it', () => {
  const { appendLine } = require('../shared/server-utils');
  const dir = tempDir('niec-append-');
  const file = path.join(dir, 'activity.jsonl');
  appendLine(file, '{"a":1}\n');
  const realAppend = fs.appendFileSync;
  fs.appendFileSync = (f, text) => { realAppend(f, String(text).slice(0, 4)); throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' }); };
  try { assert.throws(() => appendLine(file, '{"b":2}\n'), /no space/); } finally { fs.appendFileSync = realAppend; }
  appendLine(file, '{"c":3}\n');
  assert.deepStrictEqual(fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)), [{ a: 1 }, { c: 3 }]);
});

test('an agreement or guideline file is removed only once the list that names it is saved', () => {
  const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'student-details', f), 'utf8');
  const direct = src('direct.js');
  const remove = direct.slice(direct.indexOf('removeAgreement('));
  assert.ok(remove.indexOf('write({ ...data, universities })') < remove.indexOf('fs.rmSync'), 'direct.js: list first');
  const guide = src('mock-guidelines.js');
  const gRemove = guide.slice(guide.indexOf('    remove(id) {'));
  assert.ok(gRemove.indexOf('write({ files') < gRemove.indexOf('fs.rmSync'), 'mock-guidelines.js: list first');
  // A new signature picture replaces the old one only once it is written.
  const { createUserMail } = require('../student-details/user-mail');
  const dir = tempDir('niec-sig-');
  const mail = createUserMail(dir);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
  assert.ok(mail.savePicture('u1', png).ok);
  assert.ok(mail.savePicture('u1', jpg).ok);
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'user-signatures')), ['u1.jpg'], 'the new one kept, the old kind removed');
});

test('the demo writes no spend field the server drops, so the version check at its start is quiet about it', () => {
  const { buildDemo } = require('../scripts/demo-data');
  const { createPlanning } = require('../student-details/planning');
  const demo = buildDemo({ today: '2026-12-07' });
  const dir = tempDir('niec-demo-');
  fs.writeFileSync(path.join(dir, 'planning.json'), JSON.stringify(demo.planning));
  const kept = createPlanning(dir).all().spend;
  demo.planning.spend.forEach((line) => {
    const k = kept.find((x) => x.id === line.id);
    assert.ok(k, line.id);
    Object.keys(line).forEach((key) => assert.ok(key in k, `${line.id} › ${key} is kept by the server`));
  });
  assert.ok(demo.planning.spend.some((l) => /Scholarship advert/.test(l.note)), 'the campaign name is in the note');
});

test('a long start renews the lock, and checks it is still its own before it opens its doors', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'server.js'), 'utf8');
  const at = (text) => src.indexOf(text);
  const beats = [...src.matchAll(/instanceLock\.beat\(\);/g)].map((m) => m.index);
  assert.ok(beats.length >= 4, 'beats during the start');
  assert.ok(beats.some((i) => i > at('copyBeforeNewVersion({') && i < at('current = loadWorkbook()')), 'after the copy made before a new version');
  assert.ok(beats.some((i) => i < at("require('./one-writer').openDoor(DATA_DIR, server)") && i > at('current = loadWorkbook()')), 'just before the doors open');
});
