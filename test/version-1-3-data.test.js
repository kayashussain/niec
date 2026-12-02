// Version 1.3, round 2: backups (Q10) and the open items of 1.1 (B8 fee reading, B9 one branch rule, B11 Start fresh keeps the
// event dates). Made-up data only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { tempDir } = require('./helpers/temp-dir');

const ROOT = path.join(__dirname, '..');

const zlib = require('node:zlib');
const net = require('node:net');
const { spawn } = require('node:child_process');

const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Starts the server on a data folder; returns { base, call } with an Admin logged in.
async function bootAdmin(t, dir) {
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), env: { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(dir, 'incentive'), INCENTIVE_PASSWORD: 'Test Gate Pass 1' }, stdio: 'ignore',
  });
  const stopped = new Promise((r) => server.on('exit', r));
  const stop = async () => { server.kill(); await stopped; };
  t.after(stop);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (e) { /* not json */ }
    return { status: res.status, json };
  };
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.strictEqual((await call('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' })).status, 200);
  assert.strictEqual((await call('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' })).status, 200);
  return { base, call, stop };
}
const workbookWith = (first) => ({ revision: 3, activeSheetId: 's1', sheets: [{ id: 's1', name: 'January 2027', columns: ['FIRST NAME', 'APPLICATION STATUS'], rows: [{ _id: 'k1', 'FIRST NAME': first, 'APPLICATION STATUS': 'Inquiry' }] }] });

// ---- Q10 (a) ----

test('Q10a: the per-file daily copies are compressed, old plain copies are still read, and 60 are kept in all', () => {
  const { snapshotDaily, dailyCopies, readDailyCopy } = require('../shared/server-utils');
  const dir = tempDir('sr360-q10a-');
  const file = path.join(dir, 'cards.json');
  fs.writeFileSync(file, JSON.stringify({ cards: { a: 1 } }));
  fs.mkdirSync(path.join(dir, 'backups'));
  // A copy made before this version: plain JSON.
  fs.writeFileSync(path.join(dir, 'backups', 'cards-2026-11-30.json'), JSON.stringify({ cards: { old: 1 } }));
  snapshotDaily(file, dir, 'cards', new Date('2026-12-02T06:00:00Z'));
  assert.ok(fs.existsSync(path.join(dir, 'backups', 'cards-2026-12-02.json.gz')));
  assert.ok(!fs.existsSync(path.join(dir, 'backups', 'cards-2026-12-02.json')));
  assert.deepEqual(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, 'backups', 'cards-2026-12-02.json.gz')))), { cards: { a: 1 } });
  // Once a day only, whichever form the day's copy has.
  fs.writeFileSync(file, JSON.stringify({ cards: { b: 2 } }));
  snapshotDaily(file, dir, 'cards', new Date('2026-12-02T09:00:00Z'));
  assert.deepEqual(JSON.parse(readDailyCopy(path.join(dir, 'backups', 'cards-2026-12-02.json.gz'))), { cards: { a: 1 } });
  fs.writeFileSync(path.join(dir, 'backups', 'cards-2026-12-03.json'), '{}');
  snapshotDaily(file, dir, 'cards', new Date('2026-12-03T06:00:00Z'));
  assert.ok(!fs.existsSync(path.join(dir, 'backups', 'cards-2026-12-03.json.gz')), 'a plain copy of the day already counts');
  // Newest first, both forms; another file's copies are not mixed in.
  fs.writeFileSync(path.join(dir, 'backups', 'cards-extra-2026-12-04.json'), '{}');
  assert.deepEqual(dailyCopies(dir, 'cards').map((c) => path.basename(c.file)), ['cards-2026-12-03.json', 'cards-2026-12-02.json.gz', 'cards-2026-11-30.json']);
  // The store's recovery copies (what the cards come back from) read both.
  const store = require('../student-details/store').createFileStore(dir);
  assert.deepEqual(store.snapshots('cards').map((s) => s.read()), [{}, { cards: { a: 1 } }, { cards: { old: 1 } }]);
  // 60 kept, old and new together: the oldest go first.
  for (let d = 1; d <= 70; d += 1) snapshotDaily(file, dir, 'cards', new Date(Date.UTC(2027, 0, d, 6)));
  const left = dailyCopies(dir, 'cards');
  assert.equal(left.length, 60);
  assert.ok(left.every((c) => c.file.endsWith('.json.gz')) && left[59].day === '2027-01-11');
});

test('Q10a: a damaged data.json comes back from a compressed daily copy, and from an old plain one', { timeout: 120000 }, async (t) => {
  for (const [name, body] of [['data-2026-12-01.json.gz', zlib.gzipSync(JSON.stringify(workbookWith('FromGz')))], ['data-2026-11-01.json', JSON.stringify(workbookWith('FromPlain'))]]) {
    const dir = tempDir('sr360-q10a-rec-', t);
    fs.writeFileSync(path.join(dir, 'data.json'), 'not json at all');
    fs.mkdirSync(path.join(dir, 'backups'));
    fs.writeFileSync(path.join(dir, 'backups', name), body);
    const s = await bootAdmin(t, dir);
    const back = await s.call('GET', '/api/data');
    assert.equal(back.status, 200);
    assert.equal(back.json.sheets[0].rows[0]['FIRST NAME'], name.endsWith('.gz') ? 'FromGz' : 'FromPlain');
    await s.stop();
  }
});

// ---- Q10 (b) ----

test('Q10b: the message log is set aside past its size, and each message is found by a small read in any of its files', (t) => {
  const { createCards } = require('../student-details/cards');
  const dir = tempDir('sr360-q10b-', t);
  const cards = createCards(dir, { messageLogMaxBytes: 2000, now: () => new Date('2026-12-02T06:00:00Z') });
  const sent = [];
  for (let i = 0; i < 30; i += 1) {
    const out = cards.logMessage('row1', { channel: 'email', subject: `S${i}`, text: `Words of message ${i} `.repeat(8) }, 'Asha');
    assert.ok(out.message && out.message.id);
    sent.push(out.message.id);
  }
  const names = fs.readdirSync(dir).filter((n) => /^message-log/.test(n)).sort();
  assert.ok(names.includes('message-log-2026-12-02.jsonl') && names.includes('message-log-2026-12-02-2.jsonl'), names.join());
  names.forEach((n) => assert.ok(fs.statSync(path.join(dir, n)).size < 2000 + 400, n));
  // Every message reads back, from the file it is in now, and only for its own student.
  sent.forEach((id, i) => assert.equal(cards.messageText('row1', id), `Words of message ${i} `.repeat(8)));
  assert.equal(cards.messageText('row2', sent[0]), null);
  assert.equal(cards.messageText('row1', 'nosuchid0000'), null);
  // A second reader of the same folder (the server after a restart) finds them too, old and new.
  const again = createCards(dir);
  assert.equal(again.messageText('row1', sent[0]), `Words of message 0 `.repeat(8));
  assert.equal(again.messageText('row1', sent[29]), `Words of message 29 `.repeat(8));
  // Start fresh sets the current file aside under another name: its messages are still found, and a new file is read anew.
  fs.renameSync(path.join(dir, 'message-log.jsonl'), path.join(dir, 'message-log.before-fresh-1764650000000.jsonl'));
  assert.equal(again.messageText('row1', sent[29]), `Words of message 29 `.repeat(8));
  const late = again.logMessage('row1', { channel: 'email', text: 'After the fresh start' }, 'Asha').message.id;
  assert.equal(again.messageText('row1', late), 'After the fresh start');
  assert.equal(again.messageText('row1', sent[29]), `Words of message 29 `.repeat(8));
  // The daily backup's part: the current file's entries.
  assert.deepEqual(again.messageLogEntries().map((e) => e.id), [late]);
});

test('Q10b: the daily backup holds the message log, and the off-site copy sends each closed log file once', async (t) => {
  const http = require('node:http');
  const { createOffsite, decrypt } = require('../student-details/offsite');
  const dir = tempDir('sr360-q10b-off-', t);
  fs.mkdirSync(path.join(dir, 'daily-backups'));
  fs.writeFileSync(path.join(dir, 'daily-backups', 'niec-daily-2026-12-01.json.gz'), zlib.gzipSync('{}'));
  fs.writeFileSync(path.join(dir, 'message-log-2026-11-20.jsonl'), '{"id":"a","rowId":"r","text":"hello"}\n');
  fs.writeFileSync(path.join(dir, 'message-log.jsonl'), '{"id":"b","rowId":"r","text":"current"}\n'); // still open: in the daily copy, not sent alone
  const store = new Map();
  const server = http.createServer((req, res) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => { store.set(decodeURIComponent(req.url), Buffer.concat(c)); res.end(); }); });
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  const o = createOffsite(dir, { endpoint: `http://127.0.0.1:${server.address().port}`, bucket: 'b', region: 'auto', accessKey: 'AK', secretKey: 'SK', passphrase: 'pass', prefix: 'p' });
  assert.equal(o.status().waiting, 2);
  assert.equal((await o.sync()).sent, 2);
  assert.deepEqual([...store.keys()].sort(), ['/b/p/message-logs/message-log-2026-11-20.jsonl.gz.enc', '/b/p/niec-daily-2026-12-01.json.gz.enc']);
  assert.equal(zlib.gunzipSync(decrypt(store.get('/b/p/message-logs/message-log-2026-11-20.jsonl.gz.enc'), 'pass')).toString(), '{"id":"a","rowId":"r","text":"hello"}\n');
  assert.equal((await o.sync()).sent, 0, 'sent once');
  assert.equal(o.status().waiting, 0);
  // The server puts the current log into every daily copy.
  const src = fs.readFileSync(path.join(ROOT, 'student-details', 'server.js'), 'utf8');
  assert.match(src, /createBackups\(DATA_DIR, \(\) => \(\{[\s\S]*messageLog: cards\.messageLogEntries\(\)/);
});

test('Q10b: a backup made by the server holds the sent messages\' words', { timeout: 120000 }, async (t) => {
  const dir = tempDir('sr360-q10b-srv-', t);
  fs.writeFileSync(path.join(dir, 'message-log.jsonl'), '{"id":"m1","rowId":"k1","at":"2026-12-01T10:00:00Z","text":"Your offer letter"}\n');
  const s = await bootAdmin(t, dir);
  const made = await s.call('POST', '/api/restore/backup-now', {});
  assert.equal(made.status, 200);
  const snap = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, 'daily-backups', `niec-${made.json.id}.json.gz`))));
  assert.deepEqual(snap.messageLog, [{ id: 'm1', rowId: 'k1', at: '2026-12-01T10:00:00Z', text: 'Your offer letter' }]);
});

// ---- Q10 (c) and the sweep at start ----

test('Q10c: a version copy leaves out the closed activity and message log files, and keeps the ones in use', (t) => {
  const guard = require('../student-details/version-guard');
  const dir = tempDir('sr360-q10c-', t);
  const files = ['data.json', 'cards.json', 'activity.jsonl', 'message-log.jsonl', 'activity-2026-11-01.jsonl', 'activity-2026-11-01-2.jsonl',
    'activity-cleared-2026-11-03.jsonl', 'message-log-2026-11-05.jsonl', 'message-log-2026-11-05-2.jsonl', 'message-log.before-fresh-1764000000000.jsonl', 'mail-key'];
  files.forEach((f) => fs.writeFileSync(path.join(dir, f), f.endsWith('.json') ? '{}' : 'x\n'));
  const copied = guard.filesToCopy(dir, null).map((f) => f.to).sort();
  assert.deepEqual(copied, ['activity.jsonl', 'cards.json', 'data.json', 'mail-key', 'message-log.jsonl']);
  const made = guard.copyBeforeNewVersion({ dataDir: dir, fingerprint: 'abcdef0123456789' });
  assert.deepEqual(fs.readdirSync(made.folder).filter((n) => n !== 'counselor-incentive').sort(), copied);
});

test('Q10: crash leftovers (.tmp and half-made version copies) are swept at start, only by this app\'s names and only an hour old', (t) => {
  const guard = require('../student-details/version-guard');
  const dir = tempDir('sr360-sweep-', t);
  const inc = path.join(dir, 'incentive');
  ['backups', 'daily-backups', 'version-backups', 'incentive/backups'].forEach((f) => fs.mkdirSync(path.join(dir, f), { recursive: true }));
  const hoursAgo = (file, h) => { const at = new Date(Date.now() - h * 3600000); fs.utimesSync(file, at, at); };
  const put = (rel, h, isDir) => { const f = path.join(dir, rel); if (isDir) { fs.mkdirSync(f); fs.writeFileSync(path.join(f, 'data.json'), '{}'); } else fs.writeFileSync(f, 'x'); hoursAgo(f, h); return f; };
  const gone = [put('data.json.4242.0a1b2c3d.tmp', 2), put('backups/cards-2026-12-01.json.gz.77.deadbeef.tmp', 3), put('daily-backups/niec-daily-2026-12-01.json.gz.9.0123abcd.tmp', 5),
    put('incentive/commissions.json.12.ffffffff.tmp', 2), put('incentive/backups/advances-2026-12-01.json.5.00000000.tmp', 2),
    put('version-backups/.partial-2026-12-01T101500-123Z-abcdef01', 4, true)];
  const kept = [put('cards.json.4242.0a1b2c3d.tmp', 0.2), put('version-backups/.partial-2026-12-02T101500-123Z-abcdef01', 0.1, true),
    put('notes.tmp', 5), put('my.file.tmp', 5), put('version-backups/2026-12-01T101500-123Z-abcdef01', 5, true), put('data.json', 5), put('version-backups/.partial-other', 5, true)];
  const removed = guard.sweepLeftovers({ dataDir: dir, incentiveDir: inc });
  assert.equal(removed.length, gone.length);
  gone.forEach((f) => assert.ok(!fs.existsSync(f), f));
  kept.forEach((f) => assert.ok(fs.existsSync(f), f));
  // The server sweeps at every start.
  assert.match(fs.readFileSync(path.join(ROOT, 'student-details', 'server.js'), 'utf8'), /versionGuard\.sweepLeftovers\(\{ dataDir: DATA_DIR, incentiveDir: INCENTIVE_DIR \}\)/);
});

// ---- B11 ----

test('B11: Start fresh keeps every saved event date with the stage, and still drops the rest', () => {
  const fresh = require('../student-details/fresh-start');
  const { DEFAULT_COLUMNS } = require('../student-details/workbook');
  // Every kept event date is a real column of the sheet (a misspelt name would keep nothing).
  fresh.EVENT_DATES.forEach((c) => assert.ok(DEFAULT_COLUMNS.includes(c), c));
  const row = {
    _id: 'a', 'FIRST NAME': 'Asha', 'LAST NAME': 'Rai', 'CONTACT NUMBER': '9800000001', 'APPLICATION STATUS': 'Visa Issued',
    'APPLICATION SUBMISSION DATE': '2026-03-01', 'OFFER RECEIVED DATE': '2026-03-20', 'PAYMENT DATE': '2026-04-02', 'CAS REQUESTED DATE': '2026-04-03',
    'CAS RECEIVED DATE': '2026-04-10', 'VISA LODGE DATE': '2026-04-15', 'VFS ATTENDED DATE': '2026-04-16', 'VISA RECEIVED DATE': '2026-05-01',
    'UNIVERSITY NAME': 'Demo University', REMARKS: 'gone', 'GROSS FEE': '12500', 'MOCK SCHEDULE 1': '2026-03-25', 'LANGUAGE TEST DATE': '2026-02-01',
  };
  const out = fresh.plan({ sheets: [{ id: 's', name: 'S', columns: [], rows: [row] }] }).sheets[0].rows[0];
  fresh.EVENT_DATES.forEach((c) => assert.equal(out[c], row[c], c));
  ['UNIVERSITY NAME', 'REMARKS', 'GROSS FEE', 'MOCK SCHEDULE 1', 'LANGUAGE TEST DATE'].forEach((c) => assert.equal(out[c], undefined, c));
  // The confirmation text says so.
  const html = fs.readFileSync(path.join(ROOT, 'student-details', 'activity.html'), 'utf8');
  assert.match(html, /Start fresh[\s\S]*saved day of each event[\s\S]*Visa Received Date/);
});

// ---- B8 ----

test('B8: fees are read strictly: "12 500" is 12500, unclear forms are flagged and count as nothing', () => {
  const calc = require('../student-details/calc');
  const clear = { '12 500': 12500, '12 500.00': 12500, '£12,500': 12500, '12,50,000': 1250000, 'Rs.12500/-': 12500, 'NRs.1,25,000': 125000,
    'approx. 500': 500, '3000 (2 parts)': 3000, '£1,250.50': 1250.5, '12.5': 12.5, '12.50': 12.5, '0.500': 0.5, '1234.500': 1234.5, '.5': 0.5, 16750: 16750 };
  Object.entries(clear).forEach(([v, n]) => assert.deepEqual(calc.readAmount(v), { value: n, unclear: false }, v));
  assert.deepEqual(calc.readAmount(16750), { value: 16750, unclear: false });
  ['12k', '12K', '1.2m', '12 lakh', '12.500', '1.250,00', '12,5', '12,000 - 14,000', '12000 to 13000'].forEach((v) => {
    assert.deepEqual(calc.readAmount(v), { value: 0, unclear: true }, v);
    assert.equal(calc.parseNum(v), 0, v);
  });
  ['', 'n/a', null, undefined].forEach((v) => assert.deepEqual(calc.readAmount(v), { value: 0, unclear: false }, String(v)));
  // A percentage discount is always clear; an unclear cell names itself and the net fee is not guessed.
  assert.deepEqual(calc.unclearFees({ 'GROSS FEE': '15000', SCHOLARSHIP: '15%', 'EARLY BIRD DISCOUNT': '50% (£5,000)' }), []);
  assert.deepEqual(calc.unclearFees({ 'GROSS FEE': '12k', SCHOLARSHIP: '2,000', 'ADDITIONAL DISCOUNT': '1.500' }), ['GROSS FEE', 'ADDITIONAL DISCOUNT']);
  assert.equal(calc.netTuitionFee({ 'GROSS FEE': '15000', SCHOLARSHIP: '2k' }), 0);
  assert.equal(calc.netTuitionFee({ 'GROSS FEE': '12 500', SCHOLARSHIP: '2,000' }), 10500); // was 12 - 2000 = 0
});

test('B8: Incentive shows "Fee unclear" for that student and counts no commission on it', () => {
  const { syncFromWorkbook } = require('../counselor-incentive/incentive-data');
  const row = (id, fee) => ({ _id: id, 'FIRST NAME': id, 'GROSS FEE': fee, 'VISA RECEIVED DATE': '2026-05-01', 'APPLICATION STATUS': 'Visa Issued' });
  const out = syncFromWorkbook({ sheets: [{ name: 'Jan', rows: [row('a', '12 500'), row('b', '12.500'), row('c', '16750')] }] }).byIntake.Jan;
  const by = Object.fromEntries(out.map((s) => [s.id, s]));
  assert.equal(by.a.tuitionFee, 12500); assert.equal(by.a.feeUnclear, undefined);
  assert.equal(by.b.tuitionFee, 0); assert.deepEqual(by.b.feeUnclear, ['GROSS FEE']);
  assert.equal(by.c.tuitionFee, 16750); assert.ok(!('feeUnclear' in by.c), 'a clear fee adds nothing to the student');
  const html = fs.readFileSync(path.join(ROOT, 'counselor-incentive', 'index.html'), 'utf8');
  assert.match(html, /col\.key === 'tuitionFee' && s\.feeUnclear[\s\S]{0,120}Fee unclear/);
  // The demo data's fees are all written plainly: no demo commission changes.
  const { buildDemo } = require('../scripts/demo-data');
  const rows = buildDemo().workbook.sheets.flatMap((s) => s.rows).filter((r) => String(r['GROSS FEE'] || '').trim());
  assert.ok(rows.length > 20);
  rows.forEach((r) => assert.deepEqual(require('../student-details/calc').unclearFees(r), [], r._id));
});

// ---- B9 ----

test('B9: the Dashboard and Incentive read one branch rule, so no student is a branch student on one and head office on the other', () => {
  const { isBranchSource } = require('../counselor-incentive/calc');
  const { isHeadOfficeSource, buildDashboard } = require('../student-details/dashboard-stats');
  const sources = ['Chitwan Branch', 'pokhara branch', 'Branch', 'Butwal Branch ', 'Branch referral', 'Pokhara Branch (walk-in)', 'Visitor', 'Reference', 'Events'];
  sources.forEach((s) => assert.equal(isHeadOfficeSource(s), !isBranchSource(s), s));
  // The cases where the two used to differ: "branch" not at the end. The Dashboard took them off the head office count while
  // Incentive paid them as head office students; now both read them as head office.
  assert.equal(isHeadOfficeSource('Branch referral'), true);
  assert.equal(isHeadOfficeSource('Pokhara Branch (walk-in)'), true);
  const rows = ['Chitwan Branch', 'Branch referral', 'Visitor'].map((src, i) => ({ _id: `r${i}`, 'FIRST NAME': `S${i}`, 'STUDENT SOURCE': src, 'APPLICATION STATUS': 'Application Stage' }));
  const d = buildDashboard({ sheets: [{ id: 's', name: 'January 2027', columns: [], rows }] }, { sheetId: 's' });
  assert.equal(d.kpis.activeHeadOffice, 2);
  // The demo data has only "<name> Branch" sources: nothing there changes.
  const { buildDemo } = require('../scripts/demo-data');
  const before = (s) => s !== '' && !/\bbranch\b/i.test(s) && !/^agents?$/i.test(s);
  const all = buildDemo().workbook.sheets.flatMap((s) => s.rows).map((r) => String(r['STUDENT SOURCE'] || '').trim());
  assert.equal(all.filter((s) => before(s) !== isHeadOfficeSource(s)).length, 0);
});
