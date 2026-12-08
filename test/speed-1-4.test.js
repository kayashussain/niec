// Version 1.4, the speed and steadiness upgrade (3 Dec 2026): every change made the server quicker without changing a single answer.
// These tests hold each one to that: the same dates, the same patches, the same tidied workbook, the same bytes sent.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');
const { tempDir } = require('./helpers/temp-dir');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('a date reads the same whether or not it was read before (dashboard-stats.js isoDate remembers its answers)', () => {
  const { isoDate } = require('../student-details/dashboard-stats');
  // The reader as it was before version 1.4, word for word.
  const before = (v) => {
    const s = String(v ?? '').trim();
    const real = (y, m, d) => {
      const t = new Date(Date.UTC(y, m - 1, d));
      return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
        ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '';
    };
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return real(Number(m[1]), Number(m[2]), Number(m[3]));
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    return m ? real(Number(m[3]), Number(m[1]), Number(m[2])) : '';
  };
  const values = ['2026-03-05', ' 2026-03-05 ', '3/5/2026', '03/05/2026', '2026-02-30', '30/10/2026', '2/29/2028', '2/29/2027', 'pending', '', null, undefined, 0, 20260305, '2026-3-5', 'yes'];
  for (let round = 0; round < 3; round += 1) for (const v of values) assert.strictEqual(isoDate(v), before(v), `round ${round}: ${JSON.stringify(v)}`);
  // Many different dates (past the memory's size, so it is emptied on the way) still read right.
  for (let i = 0; i < 25000; i += 1) {
    const d = new Date(Date.UTC(2000, 0, 1) + i * 86400000).toISOString().slice(0, 10);
    assert.strictEqual(isoDate(d), d);
  }
  assert.strictEqual(isoDate('2026-03-05'), '2026-03-05');
});

test('a patch made with remembered row texts is the very same patch (patch.js snapshot and diff with textOf)', () => {
  const { makePatch, snapshot, diff, applyPatch } = require('../shared/patch');
  const row = (id, v) => ({ _id: id, 'FIRST NAME': 'S' + id, REMARKS: v });
  const base = { revision: 1, activeSheetId: 's1', sheets: [{ id: 's1', name: 'Jan', columns: ['FIRST NAME', 'REMARKS'], rows: [row('a', '1'), row('b', '1'), row('c', '1')] }] };
  const next = applyPatch(base, { sheetOrder: ['s1'], activeSheetId: 's1', sheets: [{ id: 's1', rows: [row('b', '2'), row('d', '1')], rowOrder: ['c', 'a', 'b', 'd'] }] });
  const kept = new WeakMap();
  let written = 0;
  const textOf = (r) => { if (!kept.has(r)) { written += 1; kept.set(r, JSON.stringify(r)); } return kept.get(r); };
  const baseSnap = snapshot(base, textOf);
  const { patch, snapshot: nextSnap } = diff(baseSnap, next, textOf);
  assert.deepStrictEqual(patch, makePatch(base, next));
  assert.strictEqual(written, 5, 'each row object written out once: a, b, c, then the new b and d (a and c are shared)');
  // The record kept for the next round is the one makePatch would have made of it.
  assert.deepStrictEqual(nextSnap, snapshot(next));
  // A workbook that cannot be patched (a row without an id) is still null either way.
  const broken = { ...next, sheets: [{ ...next.sheets[0], rows: [...next.sheets[0].rows, { 'FIRST NAME': 'no id' }] }] };
  assert.strictEqual(diff(baseSnap, broken, textOf).patch, makePatch(base, broken));
});

test('tidying a workbook never changes the workbook it was given (workbook.js migrateWorkbook works on copies)', () => {
  const { migrateWorkbook } = require('../student-details/workbook');
  const live = { id: 's1', name: 'Jan', columns: ['FIRST NAME', 'CONTACT NUMBER', 'STUDENT SOURCE', 'APPLICATION STATUS'], rows: [
    { _id: 'a', 'FIRST NAME': 'Asha', 'CONTACT NUMBER': '982-111-6435', 'STUDENT SOURCE': 'agents', 'APPLICATION STATUS': 'Inquiry' },
    { _id: 'b', 'FIRST NAME': 'Bina', 'CONTACT NUMBER': '9821116436', 'STUDENT SOURCE': 'Agent', 'APPLICATION STATUS': 'Inquiry' },
    { _id: 'b', 'FIRST NAME': 'Twice', 'APPLICATION STATUS': 'Inquiry' },
    { 'FIRST NAME': 'No id', 'APPLICATION STATUS': 'Inquiry' },
  ] };
  const before = JSON.stringify(live);
  const rowsBefore = [...live.rows];
  const out = migrateWorkbook({ sheets: [live], activeSheetId: 's1' });
  assert.strictEqual(JSON.stringify(live), before, 'the sheet and its rows as they were');
  live.rows.forEach((r, i) => assert.strictEqual(r, rowsBefore[i]));
  const [a, b, twice, noId] = out.sheets[0].rows;
  assert.strictEqual(a['CONTACT NUMBER'], '9821116435');
  assert.strictEqual(a['STUDENT SOURCE'], 'Agent');
  assert.notStrictEqual(a, live.rows[0], 'a tidied row is a new row');
  assert.strictEqual(b, live.rows[1], 'a row with nothing to tidy is the same row (so its remembered text stays right)');
  assert.ok(twice._id && twice._id !== 'b', 'a repeated id is replaced');
  assert.ok(noId._id, 'a row without an id gets one');
  assert.ok(out.sheets[0].columns.includes('REMARKS'));
  assert.ok(!live.columns.includes('REMARKS'), 'the columns the sheet came with are untouched');
  // A second load changes nothing, as before.
  const again = JSON.stringify(out);
  assert.strictEqual(JSON.stringify(migrateWorkbook(JSON.parse(again))), again);
});

test('a large answer is compressed off the main thread and arrives whole; a small one as before (server-utils.js send)', async (t) => {
  const { send, sendJSON } = require('../shared/server-utils');
  const big = { rows: Array.from({ length: 4000 }, (_, i) => ({ id: i, name: `Student ${i}`, note: 'x'.repeat(40) })) };
  const server = http.createServer((req, res) => {
    if (req.url === '/big') return sendJSON(res, 200, big);
    if (req.url === '/small') return sendJSON(res, 200, { ok: true, n: 'y'.repeat(2000) });
    if (req.url === '/gone') { req.socket.destroy(); return send(res, 200, JSON.stringify(big), { 'Content-Type': 'application/json' }); }
    return send(res, 404, 'Not found');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const get = (p, gzip) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: server.address().port, path: p, headers: gzip ? { 'accept-encoding': 'gzip' } : {} }, (res) => {
      const parts = []; res.on('data', (c) => parts.push(c)); res.on('end', () => resolve({ res, body: Buffer.concat(parts) }));
    }).on('error', reject);
  });
  const zipped = await get('/big', true);
  assert.strictEqual(zipped.res.statusCode, 200);
  assert.strictEqual(zipped.res.headers['content-encoding'], 'gzip');
  assert.strictEqual(zipped.res.headers.vary, 'Accept-Encoding');
  assert.strictEqual(zipped.res.headers['cache-control'], 'no-store');
  assert.deepStrictEqual(JSON.parse(zlib.gunzipSync(zipped.body).toString()), big);
  const plain = await get('/big', false);
  assert.strictEqual(plain.res.headers['content-encoding'], undefined);
  assert.deepStrictEqual(JSON.parse(plain.body.toString()), big);
  const small = await get('/small', true);
  assert.strictEqual(small.res.headers['content-encoding'], 'gzip');
  assert.strictEqual(JSON.parse(zlib.gunzipSync(small.body).toString()).ok, true);
  // A person who left before the answer was ready stops nothing.
  await get('/gone', true).catch(() => null);
  assert.strictEqual((await get('/small', false)).res.statusCode, 200);
});

test('the slow patterns found on 3 Dec 2026 stay gone', () => {
  const teams = read('shared/teams.js');
  // viewFor and sheetViewFor work out the account's team once, not once per student.
  const viewFor = teams.slice(teams.indexOf('function viewFor('), teams.indexOf('function browseLastColumn('));
  assert.ok(!/seesRow\(x, r\)|seesRowOnEarlier\(x, r\)/.test(viewFor));
  const sheetView = teams.slice(teams.indexOf('function sheetViewFor('), teams.indexOf('function inView('));
  assert.ok(!sheetView.includes('worksOn(x, r)'));
  // Insights finds each student's event once, not once per event.
  assert.ok(read('student-details/insights-engine.js').includes('const eventOfStudent = new Map(all.map((s) => [s, eventFor(plan.events, s.detail)]));'));
  const server = read('student-details/server.js');
  assert.ok(!server.includes("served.set(key, { json, gz: zlib.gzipSync("), 'the whole sheet is compressed off the main thread');
  // Version 1.5: compressed once per encoding (brotli or gzip), still off the main thread (test/speed-1-5-brotli.test.js).
  assert.ok(server.includes('return send(res, 200, full.json, JSON_HEADERS, await compressedOnce(full, req));'));
});

// ---- the real server: every page that keeps up by patches ends with exactly the students the server holds ----
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)

test('on the server: patches after many saves, from one save behind and from several, rebuild exactly the sheet sent whole', async (t) => {
  const { applyPatch, makePatch } = require('../shared/patch');
  const dir = tempDir('sr360-speed14-');
  const S = 'APPLICATION STATUS';
  const rows = Array.from({ length: 40 }, (_, i) => ({ _id: `r${i}`, 'FIRST NAME': `Student${i}`, 'CONTACT NUMBER': `98000${String(10000 + i)}`, [S]: i % 2 ? 'Inquiry' : 'Application Stage' }));
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ revision: 1, activeSheetId: 's1', sheets: [{ id: 's1', name: 'Jan Intake 2027', columns: ['FIRST NAME', 'CONTACT NUMBER', S, 'REMARKS'], rows }] }));
  const { spawn } = require('node:child_process');
  const port = await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'),
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', STUDENT_DETAILS_DATA_DIR: dir, SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
    stdio: 'ignore',
  });
  t.after(() => { try { child.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { await fetch(base + '/healthz'); break; } catch (e) { /* not up yet */ } await wait(250); }
  let jar = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', 'accept-encoding': 'gzip', ...(jar ? { cookie: jar } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie'); if (set) jar = set.split(';')[0];
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.strictEqual((await call('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' })).status, 200);
  assert.strictEqual((await call('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' })).status, 200);

  const health = (await call('GET', '/healthz')).json;
  assert.ok(Number.isInteger(health.heapMb) && health.heapMb > 0 && health.heapLimitMb >= health.heapMb, 'healthz shows the heap and its limit');

  let mine = (await call('GET', '/api/data')).json;
  const behind = JSON.parse(JSON.stringify(mine)); // a page that stops following for a while
  let follower = JSON.parse(JSON.stringify(mine)); // a page that follows every save
  for (let n = 0; n < 6; n += 1) {
    const edited = JSON.parse(JSON.stringify(mine));
    const sh = edited.sheets[0];
    sh.rows[n]._color = ['green', 'yellow', 'orange', 'red', 'blue', 'purple'][n]; // the sheet changes only the stage and colours (answer 66)
    if (n === 2) sh.rows.push({ _id: 'new1', 'FIRST NAME': 'Added', 'CONTACT NUMBER': '982-111-6435', [S]: 'Inquiry' }); // tidied by the server
    if (n === 4) sh.rows.splice(7, 1);
    if (n === 5) sh.rows.reverse();
    const saved = await call('POST', '/api/data', { patch: makePatch(mine, edited), baseRevision: mine.revision });
    assert.strictEqual(saved.status, 200, JSON.stringify(saved.json));
    const whole = (await call('GET', '/api/data')).json;
    const step = (await call('GET', `/api/data?since=${follower.revision}`)).json;
    follower = { ...applyPatch(follower, step.patch), revision: step.revision };
    assert.deepStrictEqual(follower, whole, `after save ${n + 1}: the page that follows has exactly the sheet`);
    // Asked twice (another desk with the same view), the same answer.
    assert.deepStrictEqual((await call('GET', `/api/data?since=${whole.revision - 1}`)).json, step);
    mine = whole;
  }
  assert.strictEqual(mine.sheets[0].rows.find((r) => r._id === 'new1')['CONTACT NUMBER'], '9821116435', 'the phone number was tidied, and the patch carried the tidied one');
  const catchUp = (await call('GET', `/api/data?since=${behind.revision}`)).json;
  assert.deepStrictEqual({ ...applyPatch(behind, catchUp.patch), revision: catchUp.revision }, mine, 'a page six saves behind catches up exactly');
});

test("a student's progress is the same whether or not it was worked out before, and the memory reads every column the rule reads", () => {
  const { progressOf, progressWorkedOut, PROGRESS_COLUMNS, PIPELINE } = require('../student-details/dashboard-stats');
  // Every column the rule reads is part of what the answer is remembered by.
  const read = new Set();
  const spy = new Proxy({ 'PAYMENT DATE': '2026-01-02', 'MOCK SCHEDULE 3': 'x' }, { get(t, k) { if (typeof k === 'string') read.add(k); return t[k]; } });
  for (const st of [...PIPELINE, 'Visa Rejected', 'Withdrawn', '']) progressWorkedOut(spy, st);
  for (const c of read) assert.ok(PROGRESS_COLUMNS.includes(c), `the rule reads ${c}: add it to PROGRESS_COLUMNS`);
  // Many made-up students, each asked twice and as a copy: the very answer the rule gives.
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const values = ['', ' ', '2026-03-05', '3/5/2026', '2026-02-30', 'pending', '500', 500, 0, '0', 'Rs. 12,500/-', null, undefined, 1e21, '1e+21'];
  for (let i = 0; i < 3000; i += 1) {
    const row = {};
    PROGRESS_COLUMNS.forEach((c) => { if (rnd() < 0.3) row[c] = values[Math.floor(rnd() * values.length)]; });
    const st = [...PIPELINE, 'Visa Rejected', 'Withdrawn'][Math.floor(rnd() * (PIPELINE.length + 2))];
    const want = progressWorkedOut(row, st);
    assert.deepStrictEqual(progressOf(row, st), want);
    assert.deepStrictEqual(progressOf({ ...row }, st), want);
  }
});
