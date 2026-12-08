// Version 1.6 (go-live check, 4 Dec 2026): the first start of version 1.6 adds the student card's new columns to data.json. The recent
// revisions kept by the code before it are brought to the same shape, so a page a few saves behind at that upload still saves.
const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');

const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const S = 'APPLICATION STATUS';

test('version 1.6: the upload that adds the card columns still merges a page a few saves behind', { timeout: 120000 }, async (t) => {
  const dir = tempDir('niec-restart-');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  let server = null;
  const start = async () => {
    server = spawn(process.execPath, ['server.js'], {
      cwd: path.join(__dirname, '..', 'student-details'), env: { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' }, stdio: 'ignore',
    });
    for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/healthz')).ok) return; } catch (e) { /* not up yet */ } await wait(250); }
    throw new Error('the server did not start');
  };
  // On Windows a stop cannot be caught, so the server's own write a second after the last save is waited for.
  const stop = async () => { if (process.platform === 'win32') await wait(2500); await new Promise((resolve) => { server.once('exit', resolve); server.kill('SIGTERM'); }); };
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  await start();

  let cookie = '';
  const admin = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    return { status: res.status, json: text ? JSON.parse(text) : null };
  };
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.strictEqual((await admin('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' })).status, 200);
  assert.strictEqual((await admin('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' })).status, 200);

  let wb = (await admin('GET', '/api/data')).json;
  const blank = Object.fromEntries(wb.sheets[0].columns.map((c) => [c, '']));
  wb.sheets[0].rows = [{ ...blank, _id: 'r1', 'FIRST NAME': 'Asha', [S]: 'Inquiry' }, { ...blank, _id: 'r2', 'FIRST NAME': 'Bina', [S]: 'Inquiry' }];
  assert.strictEqual((await admin('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision })).status, 200);

  const behind = (await admin('GET', '/api/data')).json; // a page that then waits with an unsaved edit
  // Three more saves from another tab, so the waiting page is several revisions behind.
  // (Since answer 66, 8 Dec 2026, All Students changes only Application Status, so the saves move a stage.)
  for (const stage of ['Hold', 'Inquiry', 'Application Stage']) {
    wb = (await admin('GET', '/api/data')).json;
    wb.sheets[0].rows[0][S] = stage;
    assert.strictEqual((await admin('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision })).status, 200);
  }

  await stop(); // the upload
  // The data as the code before version 1.6 left it: no card columns of task J in data.json, the kept revisions or the rolling backup.
  const NEW = ['TUITION FEE DEPOSIT(4th Installment)', 'PAID THROUGH (1ST INSTALLMENT)', '2ND INSTALLMENT DATE', 'PAID THROUGH (2ND INSTALLMENT)', '3RD INSTALLMENT DATE', 'PAID THROUGH (3RD INSTALLMENT)', '4TH INSTALLMENT DATE', 'PAID THROUGH (4TH INSTALLMENT)', 'UKVI INTERVIEW', 'UKVI INTERVIEW RESULT', 'VISA REFUSED DATE'];
  const old = (w) => { w.sheets.forEach((s) => { s.columns = s.columns.filter((c) => !NEW.includes(c)); s.rows.forEach((r) => NEW.forEach((c) => { delete r[c]; })); }); return w; };
  const zlib = require('node:zlib');
  const dataFile = path.join(dir, 'data.json');
  fs.writeFileSync(dataFile, JSON.stringify(old(JSON.parse(fs.readFileSync(dataFile, 'utf8')))));
  const histFile = path.join(dir, 'recent-revisions.json.gz');
  const hist = JSON.parse(zlib.gunzipSync(fs.readFileSync(histFile)).toString('utf8'));
  hist.list.forEach((x) => { x.text = JSON.stringify(old(JSON.parse(x.text))); });
  fs.writeFileSync(histFile, zlib.gzipSync(JSON.stringify(hist)));
  const backupFile = path.join(dir, 'data.backup.json');
  if (fs.existsSync(backupFile)) fs.writeFileSync(backupFile, JSON.stringify(old(JSON.parse(fs.readFileSync(backupFile, 'utf8')))));
  old(behind);
  assert.ok(fs.existsSync(path.join(dir, 'recent-revisions.json.gz')), 'the recent revisions are kept when the server stops');
  await start();
  // (the login survives the restart: sessions are kept on disk)

  // The waiting page saves its edit of the other student, based on the revision from before the three saves.
  const mine = JSON.parse(JSON.stringify(behind));
  mine.sheets[0].rows[1][S] = 'Hold';
  const saved = await admin('POST', '/api/data', { sheets: mine.sheets, activeSheetId: mine.activeSheetId, baseRevision: behind.revision });
  assert.strictEqual(saved.status, 200, JSON.stringify(saved.json));
  const now = (await admin('GET', '/api/data')).json.sheets[0].rows;
  assert.strictEqual(now[1][S], 'Hold', 'the waiting edit is saved');
  assert.strictEqual(now[0][S], 'Application Stage', 'the other tab\'s saves stay');
  const cols = (await admin('GET', '/api/data')).json.sheets[0].columns;
  assert.ok(NEW.every((c) => cols.includes(c)), 'the new columns are there after the start');
});
