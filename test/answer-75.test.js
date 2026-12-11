// Answer 75 (the owner, 10 Dec 2026): an opened partner reads as details, and is changed one part, or one commission rate, at a time.
// "Don't show me the edit version. Give me the details and give me the option to edit: if I want to edit a particular row, I can edit
// it." One rate is changed on the server without touching the other rows (their kinds), the other intakes or the PDF; a part saved
// alone never clears another (the password, contacts, commissions, About, notes); only Admin and the Manager may. Everything is made up.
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
const Parts = require('../student-details/partner-parts');
const { cleanPartner } = require('../student-details/b2b');
const { clean: cleanDirect } = require('../student-details/direct');

const PASSWORD = 'Made-Up-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const B2B = {
  id: 'abcdefabcdef', name: 'Example Partner', status: 'On hold', city: 'Exampleton', agreementStart: '2025-06-01', agreementEnd: '2027-05-31',
  contacts: [{ name: 'Ann Example (Partner manager)', phone: '+44 7700 900000', email: 'ann@example.org' }],
  commissions: [{ intake: 'Sep Intake 2026', link: 'https://example.org/rates', fileId: '', note: '' }],
  applyPortal: 'https://portal.example.org/', applyEmail: '', applyCc: '', applyUser: 'niec-made-up', applyPassword: 'Made-Up-Secret-1',
  notes: 'Made up notes kept by Admin.', about: 'A made up partner for the test.',
};
const DIRECT = {
  id: 'fedcbafedcba', name: 'Example Direct University', status: 'Active', type: 'Direct', via: '', agreementStart: '1 Sep 2025', agreementEnd: '',
  campuses: [{ name: 'Main Campus', city: 'Exampleton' }], slabs: [{ level: 'UG', students: '1 to 5', commission: '15%' }], paymentTerms: 'Paid after census.',
  contacts: [{ name: 'Bo Example', phone: '', email: 'bo@example.org' }], applyPortal: '', applyEmail: 'admissions@example.org', applyCc: 'cc@example.org',
  applyUser: '', applyPassword: '', notes: 'Made up', about: 'A made up university.',
};
const keptAll = (got, want, except) => Object.keys(want).filter((k) => k !== 'id' && !except.includes(k)).forEach((k) => assert.deepStrictEqual(got[k], want[k], `${k} is kept`));

test('a part saved alone sends the whole card: every other part is kept (B2B partner)', () => {
  const changes = {
    name: { name: 'Example Partner Ltd', status: 'Active', city: 'London' },
    about: { about: 'New made up words.' },
    submit: { apply: 'https://new-portal.example.org/', applyUser: 'someone', applyPassword: 'Another-Made-Up-2', applyCc: '' },
    contacts: { contacts: [{ name: 'Cy Example', phone: '+44 7700 900222', email: 'cy@example.org' }] },
    agreement: { agreementStart: '2025-07-01' },
    notes: { notes: 'Changed notes.' },
  };
  const fields = { name: ['name', 'status', 'city'], about: ['about'], submit: ['applyPortal', 'applyUser', 'applyPassword', 'applyCc', 'applyEmail'], contacts: ['contacts'], agreement: ['agreementStart'], notes: ['notes'] };
  Object.entries(changes).forEach(([part, change]) => {
    const saved = cleanPartner(Parts.bodyFor('b2b', B2B, change), B2B);
    keptAll(saved, B2B, fields[part]);
    assert.deepStrictEqual(saved.commissions, B2B.commissions, `${part}: the old commission list is kept`);
  });
  // Nothing changed: the card comes back the same.
  keptAll(cleanPartner(Parts.bodyOf('b2b', B2B), B2B), B2B, []);
});

test('a part saved alone sends the whole card: every other part is kept (Partner University)', () => {
  const changes = { campuses: { campuses: [{ name: 'City Campus', city: 'London' }] }, payment: { paymentTerms: 'Paid in March.' }, about: { about: '' }, contacts: { contacts: [] } };
  const fields = { campuses: ['campuses'], payment: ['paymentTerms'], about: ['about'], contacts: ['contacts'] };
  Object.entries(changes).forEach(([part, change]) => {
    const saved = cleanDirect(Parts.bodyFor('direct', DIRECT, change), DIRECT);
    keptAll(saved, DIRECT, fields[part]);
    assert.deepStrictEqual(saved.slabs, DIRECT.slabs, `${part}: the typed commission is kept`);
  });
  assert.strictEqual(cleanDirect(Parts.bodyFor('direct', DIRECT, { about: '' }), DIRECT).about, undefined, 'About emptied on purpose is emptied');
});

async function demoServer(t) {
  const root = tempDir('niec-answer-75-', t);
  const dir = path.join(root, 'student-details');
  const incentiveDir = path.join(root, 'counselor-incentive');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(incentiveDir);
  const demo = buildDemo({ today: today() });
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
  return { base, dir };
}
function personAt(base) {
  const jar = {};
  return async (method, url, body) => {
    const res = await fetch(base + url, { method, redirect: 'manual', body: body === undefined ? undefined : (Buffer.isBuffer(body) ? body : JSON.stringify(body)), headers: { 'Content-Type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') } });
    res.headers.getSetCookie().forEach((c) => { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: res.status, json, text };
  };
}

test('on the server: one rate changed, added or removed; the rest kept; Activity says what; only Admin and the Manager', { timeout: 120000 }, async (t) => {
  const { base, dir } = await demoServer(t);
  const people = {};
  for (const name of ['owner', 'chief', 'asha', 'bikram', 'chitwan', 'sunita']) {
    people[name] = personAt(base);
    assert.strictEqual((await people[name]('POST', '/api/login', { username: name, password: PASSWORD })).status, 200, `${name} logs in`);
  }
  const { owner, chief } = people;
  const partner = (await owner('POST', '/api/b2b', { name: 'Real Example Dreams' })).json;
  const up = await owner('POST', `/api/b2b/${partner.id}/files?name=${encodeURIComponent('Commission Jan 2027.pdf')}&kind=commission`, Buffer.from('%PDF-1.4\n% made up\n'));
  const fileId = up.json.agreements[up.json.agreements.length - 1].id;
  const rows = [
    { university: 'York St John University', level: 'MRes', commission: '10%', notes: '' },
    { university: 'York St John University', level: 'Undergraduate', commission: 'GBP 2,000', notes: 'Paid after census' },
    { university: 'Made Up University', level: 'All', commission: '10% (1-5 students), 12% (6+)', notes: '' },
    { university: 'Made Up University', level: 'Postgraduate', commission: '15%', notes: '' },
  ];
  assert.strictEqual((await owner('POST', `/api/b2b/${partner.id}/commission-structure`, { intake: 'Jan Intake 2027', fileId, rows })).status, 200);
  assert.strictEqual((await owner('POST', `/api/b2b/${partner.id}/commission-structure`, { intake: 'Sep Intake 2027', fileId: '', rows: rows.slice(2) })).status, 200);
  const stored = () => (JSON.parse(fs.readFileSync(path.join(dir, 'b2b-partners.json'), 'utf8')).universities.find((p) => p.id === partner.id).commissionStructures);
  const before = stored();
  const jan = before.find((e) => e.intake === 'Jan Intake 2027');
  const rowUrl = `/api/b2b/${partner.id}/commission-structure/row`;
  const was = (r) => ({ university: r.university, level: r.level, commission: r.commission, notes: r.notes });

  // Edit one rate: only that row changes; the kinds of the others, the PDF and the other intake stay as stored.
  const edit = await owner('POST', rowUrl, { intake: 'Jan Intake 2027', action: 'edit', index: 0, was: was(jan.rows[0]), row: { ...was(jan.rows[0]), commission: '11%' } });
  assert.strictEqual(edit.status, 200, edit.text);
  let now = stored();
  const jan2 = now.find((e) => e.intake === 'Jan Intake 2027');
  assert.deepStrictEqual([jan2.rows[0].commission, jan2.rows[0].kind, jan2.rows[0].value], ['11%', 'percent', 11]);
  assert.deepStrictEqual(jan2.rows.slice(1), jan.rows.slice(1), 'the other rows of the intake, their kinds too, are as stored');
  assert.strictEqual(jan2.fileId, fileId, 'the PDF stays');
  assert.deepStrictEqual(now.find((e) => e.intake === 'Sep Intake 2027'), before.find((e) => e.intake === 'Sep Intake 2027'), 'the other intake is untouched');
  assert.match(jan2.savedBy, /owner/);

  // The page's row no longer matches what is stored (someone changed it meanwhile): refused, nothing written.
  const stale = await owner('POST', rowUrl, { intake: 'Jan Intake 2027', action: 'edit', index: 0, was: was(jan.rows[0]), row: { ...was(jan.rows[0]), commission: '12%' } });
  assert.strictEqual(stale.status, 409);
  assert.match(stale.json.error, /Nothing was saved/);
  assert.strictEqual(stored().find((e) => e.intake === 'Jan Intake 2027').rows[0].commission, '11%');
  // A rate with no commission is refused; nothing is written.
  const blank = await owner('POST', rowUrl, { intake: 'Jan Intake 2027', action: 'add', row: { university: 'X University', level: 'MRes', commission: '' } });
  assert.strictEqual(blank.status, 400);
  assert.strictEqual(stored().find((e) => e.intake === 'Jan Intake 2027').rows.length, 4);

  // The Manager adds a rate and removes one (answer 35).
  const add = await chief('POST', rowUrl, { intake: 'Jan Intake 2027', action: 'add', row: { university: 'Northfield University', level: 'Pre-Masters', commission: '8%', notes: 'Made up' } });
  assert.strictEqual(add.status, 200, add.text);
  now = stored().find((e) => e.intake === 'Jan Intake 2027');
  assert.strictEqual(now.rows.length, 5);
  assert.deepStrictEqual([now.rows[4].university, now.rows[4].kind, now.rows[4].value], ['Northfield University', 'percent', 8]);
  const rm = await chief('POST', rowUrl, { intake: 'Jan Intake 2027', action: 'remove', index: 2, was: was(now.rows[2]) });
  assert.strictEqual(rm.status, 200, rm.text);
  now = stored().find((e) => e.intake === 'Jan Intake 2027');
  assert.deepStrictEqual(now.rows.map((r) => r.commission), ['11%', 'GBP 2,000', '15%', '8%']);
  assert.deepStrictEqual(now.rows[1], jan.rows[1], 'an amount row is kept as it was (kind, value, currency)');

  // No team changes a rate (answer 72: the partners are Admin's and the Manager's).
  for (const name of ['asha', 'bikram', 'chitwan', 'sunita']) {
    const r = await people[name]('POST', rowUrl, { intake: 'Jan Intake 2027', action: 'remove', index: 0, was: was(now.rows[0]) });
    assert.strictEqual(r.status, 403, `${name} cannot change a rate`);
  }
  assert.strictEqual(stored().find((e) => e.intake === 'Jan Intake 2027').rows.length, 4);

  // A part saved alone (the panel's small Edit): the whole card as read, with only the contacts changed; the login, About, notes,
  // the old commission list and the commission structures stay.
  const card = (await owner('GET', `/api/b2b/${partner.id}`)).json;
  const full = { ...Parts.bodyOf('b2b', card), apply: 'https://portal.example.org', applyUser: 'niec-made-up', applyPassword: 'Made-Up-Secret-1', about: 'Made up About.', notes: 'Made up notes.', city: 'Exampleton', commissions: [{ intake: 'Sep Intake 2026', link: 'https://example.org/rates' }] };
  assert.strictEqual((await owner('POST', `/api/b2b/${partner.id}`, full)).status, 200);
  const fresh = (await chief('GET', `/api/b2b/${partner.id}`)).json;
  const saved = await chief('POST', `/api/b2b/${partner.id}`, Parts.bodyFor('b2b', fresh, { contacts: [{ name: 'Cy Example', phone: '+44 7700 900333', email: 'cy@example.org' }] }));
  assert.strictEqual(saved.status, 200, saved.text);
  const after = (await owner('GET', `/api/b2b/${partner.id}`)).json;
  assert.deepStrictEqual([after.applyPortal, after.applyUser, after.applyPassword, after.about, after.notes, after.city], ['https://portal.example.org/', 'niec-made-up', 'Made-Up-Secret-1', 'Made up About.', 'Made up notes.', 'Exampleton']);
  assert.strictEqual(after.contacts[0].name, 'Cy Example');
  assert.strictEqual(after.commissions.length, 1, 'the old commission list stays');
  assert.strictEqual(after.commissionStructures.length, 2, 'the commission structures stay');

  await wait(300);
  const log = fs.readFileSync(path.join(dir, 'activity.jsonl'), 'utf8');
  assert.match(log, /Real Example Dreams, Jan Intake 2027: York St John University, MRes 10% to 11%/);
  assert.match(log, /Real Example Dreams, Jan Intake 2027: added Northfield University, Pre-Masters 8%/);
  assert.match(log, /Real Example Dreams, Jan Intake 2027: removed Made Up University, All 10% \(1-5 students\), 12% \(6\+\)/);
});

test('the pages: details first, Edit on each rate and each part, "Edit name and status"; plain words', () => {
  const cs = read('student-details/commission-structure-page.js');
  assert.doesNotMatch(cs, /'Correct'/, 'no "Correct" button opening the whole table to edit');
  assert.match(cs, /commission-structure\/row/);
  assert.match(cs, /Add a rate/);
  assert.match(cs, /Remove this rate\?/, 'Remove asks first');
  assert.match(cs, /cs-switch/, 'an intake switch');
  assert.match(cs, /const FIRST = 50;/, 'a long table opens with its first rates and Show all');
  assert.match(cs, /'rate', 'rates'/, 'the count ("83 rates, 42 universities")');
  for (const f of ['student-details/b2b-page.js', 'student-details/direct-page.js']) {
    const page = read(f);
    // Answer 87 (design B): the header's Edit opens the window of what is left to it (the name and the status, "Edit name and status").
    assert.match(page, /PL\.button\('btn pa-edit', 'Edit', PT \? \(\) => editPart\('name'\)/, `${f}: the header's Edit opens the name and status`);
    assert.match(page, /PartnerParts/, `${f}: each part has its own Edit`);
  }
  for (const h of ['student-details/b2b.html', 'student-details/direct.html']) assert.match(read(h), /<script src="partner-parts\.js"><\/script>/);
  assert.match(read('student-details/server.js'), /'\/partner-parts\.js': 'text\/javascript/);
  for (const f of ['student-details/partner-parts.js', 'student-details/commission-structure-page.js', 'student-details/commission-structure.js', 'scripts/chrome-commission.js', 'test/answer-75.test.js']) {
    assert.doesNotMatch(read(f), new RegExp('[\u2013\u2014]'), `${f}: no long dashes`);
  }
});

// The owner (10 Dec 2026): a partner's commission tables open on the season worked now (as every page, answer 73), not the newest.
test('the commission switch opens on the season worked now', () => {
  const fs2 = require('node:fs'); const path2 = require('node:path');
  const page = fs2.readFileSync(path2.join(__dirname, '..', 'student-details', 'commission-structure-page.js'), 'utf8');
  assert.match(page, /window\.IntakeWindow\.workedSheet\(entries\.map\(\(e\) => \(\{ name: e\.intake \}\)\)\)/);
  for (const f of ['b2b.html', 'direct.html']) assert.match(fs2.readFileSync(path2.join(__dirname, '..', 'student-details', f), 'utf8'), /<script src="intake-window\.js"><\/script>\n<script src="commission-parse\.js">/);
  const W = require('../student-details/intake-window');
  const pick = W.workedSheet([{ name: 'April/May 2027' }, { name: 'Jan Intake 2027' }], new Date('2026-12-10T06:00:00Z'));
  assert.strictEqual(pick && pick.name, 'Jan Intake 2027');
});
