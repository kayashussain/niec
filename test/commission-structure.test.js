// The commission structure of each intake (answer 72, the owner, 10 Dec 2026): saved only by Admin and the Manager, checked again on the
// server, kept on the partner's record through its other edits, never sent to a team, and offered (never filled in) on Incentive to
// Admin alone. Every name, student and rate here is made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const CS = require('../student-details/commission-structure');

const PASSWORD = 'Made-Up-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

test('intakes: the sheets and the next seasons, each once; the same intake however it is written', () => {
  assert.strictEqual(CS.intakeKey('Sep Intake 2026'), CS.intakeKey('September 2026'));
  assert.strictEqual(CS.intakeKey('Sept 2026'), CS.intakeKey('October 2026 intake'));
  assert.strictEqual(CS.intakeKey('Apr 2027'), CS.intakeKey('May Intake 2027'));
  assert.notStrictEqual(CS.intakeKey('Jan Intake 2027'), CS.intakeKey('Jan Intake 2026'));
  const list = CS.intakeChoices(['Jan Intake 2026', 'September 2026'], new Date('2026-12-10T12:00:00Z'));
  assert.deepStrictEqual(list, ['Jan Intake 2026', 'May Intake 2026', 'September 2026', 'Jan Intake 2027', 'May Intake 2027', 'Sep Intake 2027']);
});

test('a rate for a student: the university by the one-name rule, the level from the course when it is known', () => {
  const entry = { intake: 'Sep Intake 2026', rows: [
    { university: 'University of Exampleton', level: 'Undergraduate', commission: '12%', kind: 'percent', value: 12, notes: '' },
    { university: 'Exampleton University', level: 'Postgraduate', commission: '15%', kind: 'percent', value: 15, notes: '' },
    { university: 'Made Up University', level: 'All', commission: '10% (1-5), 12% (6+)', kind: 'tiers', notes: '' },
  ] };
  assert.deepStrictEqual(CS.ratesFor(entry, { university: 'University of Exampleton', course: 'MSc Data Science' }).map((r) => r.value), [15]);
  assert.deepStrictEqual(CS.ratesFor(entry, { university: 'Exampleton University', course: 'BSc (Hons) Nursing' }).map((r) => r.value), [12]);
  assert.deepStrictEqual(CS.ratesFor(entry, { university: 'University of Exampleton', course: 'Something' }).map((r) => r.value), [12, 15], 'level unknown: both');
  const tiers = CS.ratesFor(entry, { university: 'Made Up University', course: 'MBA' });
  assert.strictEqual(tiers.length, 1);
  assert.strictEqual(tiers[0].value, undefined, 'tiers carry no number to use');
  assert.deepStrictEqual(CS.ratesFor(entry, { university: 'Another University', course: 'MBA' }), []);
});

async function demoServer(t) {
  const root = tempDir('niec-commission-structure-', t);
  const dir = path.join(root, 'student-details');
  const incentiveDir = path.join(root, 'counselor-incentive');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(incentiveDir);
  const demo = buildDemo({ today: today() });
  const sheet = demo.workbook.sheets[0];
  const visa = sheet.rows.filter((r) => String(r['VISA RECEIVED DATE'] || '').trim() && !['Visa Rejected', 'Withdrawn'].includes(r['APPLICATION STATUS']));
  assert.ok(visa.length >= 3, 'the demo has visa students');
  Object.assign(visa[0], { 'UNIVERSITY NAME': 'University of Exampleton', 'COURSE NAME': 'MSc Data Science', 'UNIVERSITY PARTNER': 'Example Partner' });
  Object.assign(visa[1], { 'UNIVERSITY NAME': 'Made Up University', 'COURSE NAME': 'MBA', 'UNIVERSITY PARTNER': 'Example Partner' });
  Object.assign(visa[2], { 'UNIVERSITY NAME': 'Example Direct University', 'COURSE NAME': 'BSc Computing', 'UNIVERSITY PARTNER': 'Direct (Example Direct University)' });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('chitwan', 'staff', ['chitwan']), person('sunita', 'staff', ['followup'])] });
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: incentiveDir, INCENTIVE_PASSWORD: 'Test Gate 1', SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  return { base, dir, visa, sheetName: sheet.name };
}

function personAt(base) {
  const jar = {};
  const call = async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, { method, redirect: 'manual', body: body === undefined ? undefined : (Buffer.isBuffer(body) ? body : JSON.stringify(body)), headers: { 'Content-Type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers } });
    res.headers.getSetCookie().forEach((c) => { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: res.status, json, text };
  };
  return call;
}

test('on the server: Admin and the Manager save and correct; the server reads the kind again; no team receives it; Incentive suggests to Admin only', { timeout: 120000 }, async (t) => {
  const { base, dir, visa, sheetName } = await demoServer(t);
  const people = {};
  for (const name of ['owner', 'chief', 'asha', 'bikram', 'chitwan', 'sunita']) {
    people[name] = personAt(base);
    assert.strictEqual((await people[name]('POST', '/api/login', { username: name, password: PASSWORD })).status, 200, `${name} logs in`);
  }
  const { owner, chief } = people;
  const partner = (await owner('POST', '/api/b2b', { name: 'Example Partner' })).json;
  const uni = (await owner('POST', '/api/direct', { name: 'Example Direct University' })).json;
  assert.ok(partner.id && uni.id);
  const pdf = Buffer.from('%PDF-1.4\n% made-up commission structure\n');
  const up = await owner('POST', `/api/b2b/${partner.id}/files?name=${encodeURIComponent('Commission Jan 2026.pdf')}`, pdf);
  assert.strictEqual(up.status, 200, up.text);
  const fileId = up.json.agreements[up.json.agreements.length - 1].id;

  // The intakes and the Universities names, for Admin and the Manager only.
  const choices = await owner('GET', '/api/commission-structures');
  assert.strictEqual(choices.status, 200);
  assert.ok(choices.json.intakes.includes(sheetName), 'the sheet names are intakes');
  assert.ok(choices.json.intakes.some((n) => /^(Jan|May|Sep) Intake \d{4}$/.test(n)));
  assert.strictEqual((await chief('GET', '/api/commission-structures')).status, 200, 'the Manager too (answer 35)');

  // Saved only as Save sends it; the kind and the number are read again on the server, whatever the page said.
  const rows = [
    { university: 'University of Exampleton', level: 'Postgraduate', commission: '15%', kind: 'amount', value: 99, notes: 'Paid after census' },
    { university: 'University of Exampleton', level: 'UG', commission: '12%' },
    { university: 'Made Up University', level: 'All', commission: '10% (1-5 students), 12% (6+)', kind: 'percent', value: 10, notes: '' },
    { university: 'Not In Universities College', level: '', commission: 'GBP 2,000', notes: 'Minimum 3 students' },
  ];
  assert.strictEqual((await owner('POST', `/api/b2b/${partner.id}/commission-structure`, { intake: 'Not an intake', fileId, rows })).status, 400, 'an intake the portal does not have is refused');
  const blank = await owner('POST', `/api/b2b/${partner.id}/commission-structure`, { intake: sheetName, fileId, rows: [{ university: 'X University', commission: '' }] });
  assert.strictEqual(blank.status, 400, 'a row with no commission is refused');
  assert.match(blank.json.error, /Nothing was saved/);
  assert.strictEqual((await owner('POST', `/api/b2b/${partner.id}/commission-structure`, { intake: sheetName, fileId: 'abcdefabcdef', rows })).status, 400, 'a PDF that is not the partner\'s is refused');
  const saved = await owner('POST', `/api/b2b/${partner.id}/commission-structure`, { intake: sheetName, fileId, rows });
  assert.strictEqual(saved.status, 200, saved.text);
  const kept = saved.json.commissionStructures[0];
  assert.strictEqual(kept.intake, sheetName);
  assert.strictEqual(kept.fileId, fileId);
  assert.ok(kept.savedAt && kept.savedBy);
  assert.deepStrictEqual(kept.rows.map((r) => [r.level, r.kind, r.value === undefined ? null : r.value, r.currency || null]), [
    ['Postgraduate', 'percent', 15, null], ['Undergraduate', 'percent', 12, null], ['All', 'tiers', null, null], ['', 'amount', 2000, 'GBP'],
  ]);
  // A normal edit of the partner (contacts, notes) keeps the table.
  assert.strictEqual((await owner('POST', `/api/b2b/${partner.id}`, { name: 'Example Partner', status: 'Active', contacts: [{ name: 'Ann Example', email: 'ann@example.org' }], commissions: [], notes: 'Made up' })).status, 200);
  const again = (await owner('GET', `/api/b2b/${partner.id}`)).json;
  assert.strictEqual(again.commissionStructures.length, 1, 'kept through an edit of the partner');
  assert.strictEqual(again.notes, 'Made up');
  // The Manager corrects a Partner University's own table (answer 35).
  const direct = await chief('POST', `/api/direct/${uni.id}/commission-structure`, { intake: sheetName, fileId: '', rows: [{ university: '', level: 'All', commission: '13%' }] });
  assert.strictEqual(direct.status, 200, direct.text);
  assert.strictEqual((await owner('POST', `/api/direct/${uni.id}`, { name: 'Example Direct University', campuses: [{ name: 'Main', city: 'Exampleton' }] })).status, 200);
  assert.strictEqual((await owner('GET', `/api/direct/${uni.id}`)).json.commissionStructures[0].rows[0].value, 13, 'kept through an edit of the university');
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir, 'b2b-partners.json'), 'utf8')).universities.find((p) => p.id === partner.id);
  assert.strictEqual(onDisk.commissionStructures[0].rows.length, 4, 'kept on the partner\'s own record');

  // No team receives a commission structure, and none may save or remove one.
  for (const name of ['asha', 'bikram', 'chitwan', 'sunita']) {
    const p = people[name];
    for (const url of ['/api/b2b', `/api/b2b/${partner.id}`, '/api/direct', `/api/direct/${uni.id}`]) {
      const r = await p('GET', url);
      assert.ok(!/commissionStructures|Paid after census|10% \(1-5|"13%"/.test(r.text), `${name} gets no commission structure from ${url}`);
    }
    assert.strictEqual((await p('GET', '/api/commission-structures')).status, 403, `${name}: no intakes list`);
    assert.strictEqual((await p('GET', '/api/commission-structures/suggestions')).status, 403, `${name}: no suggestions`);
    assert.strictEqual((await p('POST', `/api/b2b/${partner.id}/commission-structure`, { intake: sheetName, rows })).status, 403, `${name} cannot save one`);
    assert.strictEqual((await p('POST', `/api/direct/${uni.id}/commission-structure/delete`, { intake: sheetName })).status, 403, `${name} cannot remove one`);
  }

  // Incentive: Admin alone gets each visa student's partner rate (answer 65: not the Manager); nothing is written to Incentive.
  assert.strictEqual((await chief('GET', '/api/commission-structures/suggestions')).status, 403, 'the Manager is kept out of Incentive');
  const sug = (await owner('GET', '/api/commission-structures/suggestions')).json.byStudent;
  assert.deepStrictEqual(sug[visa[0]._id].rates.map((r) => [r.kind, r.value, r.intake]), [['percent', 15, sheetName]], 'the PG rate for an MSc');
  assert.strictEqual(sug[visa[0]._id].partner, 'Example Partner');
  assert.deepStrictEqual(sug[visa[1]._id].rates.map((r) => [r.kind, r.value]), [['tiers', undefined]], 'tiers: text only');
  assert.deepStrictEqual(sug[visa[2]._id].rates.map((r) => [r.kind, r.value]), [['percent', 13]], 'a direct student: the Partner University\'s own rate');
  assert.ok(!fs.existsSync(path.join(path.dirname(dir), 'counselor-incentive', 'commissions.json')), 'nothing filled in on Incentive');

  // Removing an intake's table keeps the PDF among the partner's files.
  const gone = await owner('POST', `/api/b2b/${partner.id}/commission-structure/delete`, { intake: sheetName });
  assert.strictEqual(gone.status, 200);
  const after = (await owner('GET', `/api/b2b/${partner.id}`)).json;
  assert.strictEqual(after.commissionStructures, undefined);
  assert.ok(after.agreements.some((a) => a.id === fileId), 'the PDF stays');
  await wait(300);
  const log = fs.readFileSync(path.join(dir, 'activity.jsonl'), 'utf8');
  assert.match(log, /Saved the commission structure of .* for Example Partner \(B2B Partners\): 4 rows with its PDF/);
  assert.match(log, /Removed the commission structure of/);
});

test('Incentive: the partner rate is offered, never filled in; the pages load the reader and the hooks', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const html = read('counselor-incentive/index.html');
  assert.match(html, /<script src="partner-rate\.js"><\/script>/);
  // Use this only starts typing in the cell (Enter saves as usual, and asks Net or Gross); it calls no save of its own.
  const use = /function usePartnerRate\(id, value\) \{([\s\S]*?)\n\}/.exec(html)[1];
  assert.match(use, /startEdit\(\{ replaceWith: String\(value\) \}\)/);
  assert.doesNotMatch(use, /applyChanges|fetch|PUT/);
  const rate = read('counselor-incentive/partner-rate.js');
  assert.doesNotMatch(rate, /method:\s*'(PUT|POST)'/, 'partner-rate.js only reads');
  assert.match(rate, /r\.kind === 'percent'/, 'Use this only for a percentage');
  assert.match(read('counselor-incentive/incentive.js'), /'\/partner-rate\.js': 'text\/javascript; charset=utf-8'/);
  for (const page of ['student-details/b2b.html', 'student-details/direct.html']) {
    const h = read(page);
    assert.ok(h.indexOf('commission-structure-page.js') > 0 && h.indexOf('commission-parse.js') < h.indexOf('commission-structure-page.js'), `${page} loads the reader`);
  }
  const page = read('student-details/commission-structure-page.js');
  assert.match(page, /This PDF has no text the portal can read: it is kept as the PDF/);
  assert.match(page, /isEvalSupported: false/, 'pdf.js never runs code from a PDF');
});
