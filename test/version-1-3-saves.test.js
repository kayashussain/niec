// Saves at 3,000 students: the recent revisions are written at most once a minute and in the background, the rolling backup comes from
// memory when that is provably the file on disk, and a page a few saves behind is still merged cell by cell.
const test = require('node:test');
const { tempDir } = require('./helpers/temp-dir');
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');

const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const S = 'APPLICATION STATUS';

async function startServer(t) {
  const dir = tempDir('niec-saves-');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), env: { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' }, stdio: 'ignore',
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/healthz')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    return { status: res.status, json: text ? JSON.parse(text) : null };
  };
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.strictEqual((await call('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' })).status, 200);
  assert.strictEqual((await call('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' })).status, 200);
  const stop = () => new Promise((resolve) => { server.once('exit', resolve); server.kill('SIGTERM'); });
  const save = async (wb) => call('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision });
  return { dir, call, save, stop };
}

const readHistory = (dir) => zlib.gunzipSync(fs.readFileSync(path.join(dir, 'recent-revisions.json.gz'))).toString('utf8');

test('the recent revisions are written a second after a quiet save, then at most once a minute, and whole at a stop', { timeout: 120000 }, async (t) => {
  const { dir, call, save, stop } = await startServer(t);
  let wb = (await call('GET', '/api/data')).json;
  const blank = Object.fromEntries(wb.sheets[0].columns.map((c) => [c, '']));
  wb.sheets[0].rows = [{ ...blank, _id: 'r1', 'FIRST NAME': 'Asha', [S]: 'Inquiry' }];
  assert.strictEqual((await save(wb)).status, 200);
  const file = path.join(dir, 'recent-revisions.json.gz');
  for (let i = 0; i < 40 && !fs.existsSync(file); i += 1) await wait(100);
  assert.ok(fs.existsSync(file), 'written about a second after the first save');
  const first = readHistory(dir);
  const parsed = JSON.parse(first);
  assert.strictEqual(first, JSON.stringify(parsed), 'the same text as before: { current, list: [{ revision, by, text }] }');
  assert.deepStrictEqual(Object.keys(parsed), ['current', 'list']);
  parsed.list.forEach((x) => assert.deepStrictEqual(Object.keys(x), ['revision', 'by', 'text']));
  const savedRevision = parsed.current;
  assert.strictEqual(parsed.list[parsed.list.length - 1].text, fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  const mtime = fs.statSync(file).mtimeMs;

  // (Since answer 66, 8 Dec 2026, All Students changes only Application Status, so the saves move a stage.)
  for (const stage of ['Hold', 'Inquiry']) {
    wb = (await call('GET', '/api/data')).json;
    wb.sheets[0].rows[0][S] = stage;
    assert.strictEqual((await save(wb)).status, 200);
  }
  await wait(2500);
  assert.strictEqual(fs.statSync(file).mtimeMs, mtime, 'not written again within the minute');
  assert.strictEqual(JSON.parse(readHistory(dir)).current, savedRevision);

  await stop();
  const last = JSON.parse(readHistory(dir));
  assert.strictEqual(last.current, savedRevision + 2, 'the stop writes the newest revisions at once');
  assert.strictEqual(last.list[last.list.length - 1].text, fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  assert.deepStrictEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), [], 'no half-written copy is left behind');
});

test('the rolling backup is the version before each save, also when data.json was changed by hand meanwhile', { timeout: 120000 }, async (t) => {
  const { dir, call, save } = await startServer(t);
  const dataFile = path.join(dir, 'data.json');
  const backupFile = path.join(dir, 'data.backup.json');
  let wb = (await call('GET', '/api/data')).json;
  const blank = Object.fromEntries(wb.sheets[0].columns.map((c) => [c, '']));
  wb.sheets[0].rows = [{ ...blank, _id: 'r1', 'FIRST NAME': 'Asha', [S]: 'Inquiry' }];
  assert.strictEqual((await save(wb)).status, 200);
  for (const stage of ['Hold', 'Inquiry']) { // (answer 66: the sheet's saves move a stage)
    const before = fs.readFileSync(dataFile, 'utf8');
    wb = (await call('GET', '/api/data')).json;
    wb.sheets[0].rows[0][S] = stage;
    assert.strictEqual((await save(wb)).status, 200);
    assert.strictEqual(fs.readFileSync(backupFile, 'utf8'), before, 'the backup is data.json as it was before the save');
  }
  // Someone puts another copy in place by hand: the backup is what is on the disk, not what the server wrote last.
  const byHand = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  byHand.sheets[0].rows[0][S] = 'Defer';
  fs.writeFileSync(dataFile, JSON.stringify(byHand));
  wb = (await call('GET', '/api/data')).json;
  wb.sheets[0].rows[0][S] = 'Application Stage';
  assert.strictEqual((await save(wb)).status, 200);
  assert.strictEqual(JSON.parse(fs.readFileSync(backupFile, 'utf8')).sheets[0].rows[0][S], 'Defer');
});

// Each cell changed both on an old page and meanwhile is checked against every revision in between. That check used to read a whole
// workbook from history per cell and per revision: 500 such cells at 3,000 students took seconds. Now each revision is read once.
test('a page a few saves behind, with hundreds of cells changed meanwhile, is merged quickly and correctly', { timeout: 120000 }, async (t) => {
  const { call, save } = await startServer(t);
  let wb = (await call('GET', '/api/data')).json;
  const blank = Object.fromEntries(wb.sheets[0].columns.map((c) => [c, '']));
  wb.sheets[0].rows = Array.from({ length: 3000 }, (_, i) => ({ ...blank, _id: `r${i}`, 'FIRST NAME': `Student ${i}`, 'COURSE NAME': 'MSc Data Science', [S]: 'Inquiry' }));
  assert.strictEqual((await save(wb)).status, 200);
  const oldPage = (await call('GET', '/api/data')).json;
  // Three saves from another tab of the same person: 500 stages, then two row colours (answer 66: the sheet changes only those).
  wb = JSON.parse(JSON.stringify(oldPage));
  for (let i = 0; i < 500; i += 1) wb.sheets[0].rows[i][S] = 'Hold';
  assert.strictEqual((await save(wb)).status, 200);
  for (const colour of ['green', 'blue']) {
    wb = (await call('GET', '/api/data')).json;
    wb.sheets[0].rows[2999]._color = colour;
    assert.strictEqual((await save(wb)).status, 200);
  }
  // The old page changes the same 500 stages again, and one stage nobody else touched.
  const mine = JSON.parse(JSON.stringify(oldPage));
  for (let i = 0; i < 500; i += 1) mine.sheets[0].rows[i][S] = 'Defer';
  mine.sheets[0].rows[1000][S] = 'Application Stage';
  const started = Date.now();
  const r = await save(mine);
  const took = Date.now() - started;
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  const now = (await call('GET', '/api/data')).json.sheets[0].rows;
  assert.strictEqual(now[0][S], 'Defer', 'the person\'s own earlier edit is no clash: the newer change is kept');
  assert.strictEqual(now[499][S], 'Defer');
  assert.strictEqual(now[1000][S], 'Application Stage');
  assert.strictEqual(now[2999]._color, 'blue', 'the other tab\'s later save stays');
  assert.ok(took < 3000, `merged in ${took} ms`);
});
