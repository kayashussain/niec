// The owner's answer 86 (11 Dec 2026): "whatever my team types and saves anywhere in the portal should follow capitalization rules ...
// clean and organized data rather than mess."
//   - Names and places in proper capitals on every save, server side (shared/text-case.js, student-details/caps.js): All Students,
//     the card's profile, Add student, university options, partners and events; known names keep their list's exact spelling; mixed
//     case typed on purpose, emails, phones, IDs and codes are never changed.
//   - Notes, remarks and task text: up to 4 words every word capital; longer, as sentences (I, countries, months, days, short forms).
//   - scripts/tidy-capitals.js: a dry run lists, --write copies first, writes and leaves a change list; notes are never changed.
// Made-up students and accounts only (scripts/demo-data.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');
const T = require('../shared/text-case');
const caps = require('../student-details/caps');
const tidy = require('../scripts/tidy-capitals');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

test('names: Nepali names, Mc, O\', hyphens, all capitals, mixed case kept', () => {
  const p = (v) => T.proper(v, 'person');
  assert.strictEqual(p('sofi devkota'), 'Sofi Devkota');
  assert.strictEqual(p('RAM BAHADUR'), 'Ram Bahadur');
  assert.strictEqual(p('ram bahadur kc'), 'Ram Bahadur KC');
  assert.strictEqual(p('SITA BK'), 'Sita BK');
  assert.strictEqual(p('anju   SHRESTHA '), 'Anju Shrestha');
  assert.strictEqual(p('mary-jane o\'brien'), 'Mary-Jane O\'Brien');
  assert.strictEqual(p('d\'souza'), 'D\'Souza');
  assert.strictEqual(p('mcdonald'), 'McDonald');
  assert.strictEqual(p('McDonald'), 'McDonald');
  assert.strictEqual(p('LeBron james'), 'LeBron James');
  assert.strictEqual(p('Prakash'), 'Prakash');
  assert.strictEqual(p(''), '');
});

test('places, universities and courses: small joining words, short forms, known spellings', () => {
  const t = (v, known) => T.proper(v, 'title', known);
  assert.strictEqual(T.proper('united kingdom', 'place'), 'United Kingdom');
  assert.strictEqual(T.proper('kathmandu, nepal', 'place'), 'Kathmandu, Nepal');
  assert.strictEqual(T.proper('stratford-upon-avon', 'place'), 'Stratford-upon-Avon');
  assert.strictEqual(T.proper('butwal-11, rupandehi', 'place'), 'Butwal-11, Rupandehi');
  assert.strictEqual(T.proper('PA1234567', 'place'), 'PA1234567');
  assert.strictEqual(t('university of west london'), 'University of West London');
  assert.strictEqual(t('UNIVERSITY OF WEST LONDON'), 'University of West London');
  assert.strictEqual(t('University Of The West Of England'), 'University of the West of England');
  assert.strictEqual(t('ulster university london'), 'Ulster University London');
  assert.strictEqual(t('ravensbourne university london'), 'Ravensbourne University London');
  assert.strictEqual(t("st mary's university"), "St Mary's University");
  assert.strictEqual(t('bsc (hons) computer science'), 'BSc (Hons) Computer Science');
  assert.strictEqual(t('BSC (HONS) COMPUTER SCIENCE'), 'BSc (Hons) Computer Science');
  assert.strictEqual(t('msc data science and artificial intelligence'), 'MSc Data Science and Artificial Intelligence');
  assert.strictEqual(t('ba (hons) accounting and finance'), 'BA (Hons) Accounting and Finance');
  assert.strictEqual(t('ba (hons) business top-up'), 'BA (Hons) Business Top-up');
  assert.strictEqual(t('mba'), 'MBA');
  assert.strictEqual(t('pgcert education'), 'PGCert Education');
  assert.strictEqual(t('international year one (iy1) business'), 'International Year One (IY1) Business');
  assert.strictEqual(t('pre-masters in business'), 'Pre-Masters in Business');
  // A short form among small letters is kept; a value typed properly is untouched.
  assert.strictEqual(t('LSBU business school'), 'LSBU Business School');
  assert.strictEqual(t('BSc (Hons) Nursing Top-up'), 'BSc (Hons) Nursing Top-up');
  assert.strictEqual(t('iPhone'), 'iPhone');
  // A known name wins, whatever the capitals.
  const known = T.knownOf(['UCLan', 'University of the West of England (UWE Bristol)', 'Real Dreams Educational Consultancy']);
  assert.strictEqual(t('uclan', known), 'UCLan');
  assert.strictEqual(t('university of the west of england (uwe bristol)', known), 'University of the West of England (UWE Bristol)');
  assert.strictEqual(t('REAL DREAMS EDUCATIONAL CONSULTANCY', known), 'Real Dreams Educational Consultancy');
  // Emails, links and codes with digits are never changed.
  assert.strictEqual(t('sita@example.com'), 'sita@example.com');
  assert.strictEqual(t('https://www.uwl.ac.uk/course'), 'https://www.uwl.ac.uk/course');
  assert.strictEqual(t('room b12 campus'), 'Room b12 Campus');
});

test('All Students columns: only names, places and notes; emails, phones, IDs, dates and dropdowns untouched', () => {
  assert.strictEqual(T.forColumn('FIRST NAME', 'sofi'), 'Sofi');
  assert.strictEqual(T.forColumn('UNIVERSITY NAME', 'university of west london'), 'University of West London');
  assert.strictEqual(T.forColumn('EMAIL', 'Sofi.Devkota@Example.com'), 'Sofi.Devkota@Example.com');
  assert.strictEqual(T.forColumn('CONTACT NUMBER', '9800000001'), '9800000001');
  assert.strictEqual(T.forColumn('STUDENT ID', 'abc123x'), 'abc123x');
  assert.strictEqual(T.forColumn('NOC NUMBER', 'noc-2026-77'), 'noc-2026-77');
  assert.strictEqual(T.forColumn('PAYMENT DATE', '2026-12-01'), '2026-12-01');
  assert.strictEqual(T.forColumn('APPLICATION STATUS', 'Inquiry'), 'Inquiry');
  assert.strictEqual(T.forColumn('STUDENT SOURCE', 'visitor'), 'visitor');
  assert.strictEqual(T.forColumn('GROSS FEE', '15000'), '15000');
  assert.strictEqual(T.forColumn('REMARKS', 'needs loan'), 'Needs Loan');
});

test('notes: short notes every word, long notes as sentences, links, emails and numbers kept', () => {
  const n = T.note;
  assert.strictEqual(n('not interested'), 'Not Interested');
  assert.strictEqual(n('call back tomorrow'), 'Call Back Tomorrow');
  assert.strictEqual(n('NOT INTERESTED'), 'Not Interested');
  assert.strictEqual(n('call after 5 pm'), 'Call After 5 pm');
  assert.strictEqual(n('has uk relative'), 'Has UK Relative');
  assert.strictEqual(n('Strong profile'), 'Strong Profile');
  // A short sentence is written as a sentence.
  assert.strictEqual(n('documents complete.'), 'Documents complete.');
  assert.strictEqual(n('sent. waiting for reply.'), 'Sent. Waiting for reply.');
  assert.strictEqual(n('i called her today. she said ielts is booked for 15 may and she will apply to uk in september.'),
    'I called her today. She said IELTS is booked for 15 May and she will apply to UK in September.');
  assert.strictEqual(n('student will come on monday. i think cas is ok'), 'Student will come on Monday. I think CAS is OK');
  assert.strictEqual(n("i'm sure, e.g. the sop is fine. ok then"), "I'm sure, e.g. the SOP is fine. OK then");
  assert.strictEqual(n('he wants to study in united kingdom or sri lanka next march.'), 'He wants to study in United Kingdom or Sri Lanka next March.');
  assert.strictEqual(n('we may try again in may'), 'We may try again in May');
  assert.strictEqual(n('email sita@gmail.com or see https://uwl.ac.uk/apply, call 9800000001 at 10am'), 'Email sita@gmail.com or see https://uwl.ac.uk/apply, call 9800000001 at 10am');
  assert.strictEqual(n('first line here now\nsecond line it is'), 'First line here now\nSecond line it is');
  assert.strictEqual(n('Spoke to her father, he is happy with the plan.'), 'Spoke to her father, he is happy with the plan.');
  assert.strictEqual(n('It is fine, see the CV.'), 'It is fine, see the CV.');
  assert.strictEqual(n(''), '');
});

test('the card profile: only the details sent and changed; places and titles, remarks as notes', () => {
  const out = T.forProfile({ location: 'london', address: 'ward 4, pokhara', subject: 'msc data science', sourceRemarks: 'ielts free class', grade: '3.2 gpa', passportNo: 'pa1234567' }, { location: 'manchester' });
  assert.deepStrictEqual(out, { location: 'London', address: 'Ward 4, Pokhara', subject: 'MSc Data Science', sourceRemarks: 'IELTS Free Class', grade: '3.2 gpa', passportNo: 'pa1234567' });
  // A value saved again unchanged keeps its words.
  assert.deepStrictEqual(T.forProfile({ location: 'anywhere' }, { location: 'anywhere' }), { location: 'anywhere' });
});

test('on a save only the changed cells are written properly (caps.fixChangedCells), the rows replaced', () => {
  const row = { _id: 'r1', 'FIRST NAME': 'old name', 'LAST NAME': 'kc', REMARKS: 'old note', EMAIL: 'A@B.com' };
  const before = { sheets: [{ id: 's', rows: [row, { _id: 'r2', 'FIRST NAME': 'other' }] }] };
  const changed = { ...row, 'LAST NAME': 'devkota', REMARKS: 'call back tomorrow', EMAIL: 'X@Y.com' };
  const next = { sheets: [{ id: 's', rows: [changed, before.sheets[0].rows[1], { _id: 'r3', 'FIRST NAME': 'RAM', 'COURSE NAME': 'msc cyber security' }] }] };
  const n = caps.fixChangedCells(before, next, null);
  assert.strictEqual(n, 4);
  const [a, b, c] = next.sheets[0].rows;
  assert.strictEqual(a['FIRST NAME'], 'old name', 'a cell nobody changed stays as it was');
  assert.strictEqual(a['LAST NAME'], 'Devkota');
  assert.strictEqual(a.REMARKS, 'Call Back Tomorrow');
  assert.strictEqual(a.EMAIL, 'X@Y.com');
  assert.strictEqual(changed['LAST NAME'], 'devkota', 'the row sent is not changed in place');
  assert.strictEqual(b, before.sheets[0].rows[1]);
  assert.strictEqual(c['FIRST NAME'], 'Ram');
  assert.strictEqual(c['COURSE NAME'], 'MSc Cyber Security');
});

async function demoServer(t) {
  const root = tempDir('niec-answer-86-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('asha', 'staff', ['application'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in: ${r.text}`);
    return call;
  };
  const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  const rowOf = (wb, id) => wb.sheets.flatMap((s) => s.rows).find((r) => r._id === id);
  return { base, client, stored, rowOf, dir };
}

test('the server writes names, places and notes properly on every save (Add student, All Students, the card, notes, tasks, options)', { timeout: 180000 }, async (t) => {
  const { client, stored, rowOf } = await demoServer(t);
  const owner = await client('owner');

  // Add student: the name, the course and the note.
  const made = await owner('POST', '/api/students/new', { stage: 'Application Stage', fields: { 'FIRST NAME': 'sofi', 'LAST NAME': 'DEVKOTA', 'CONTACT NUMBER': '9800000861', EMAIL: 'sofi.devkota@example.com', 'STUDENT SOURCE': 'Visitor' }, profile: { address: 'lakeside, pokhara' }, note: 'came with her brother' });
  assert.strictEqual(made.status, 200, made.text);
  const id = made.json.id;
  let row = rowOf(stored(), id);
  assert.strictEqual(row['FIRST NAME'], 'Sofi');
  assert.strictEqual(row['LAST NAME'], 'Devkota');
  assert.strictEqual(row.EMAIL, 'sofi.devkota@example.com');
  assert.strictEqual(row['CONTACT NUMBER'], '9800000861');
  let card = (await owner('GET', `/api/cards/${id}`)).json.card;
  assert.strictEqual(card.profile.address, 'Lakeside, Pokhara');
  assert.ok(card.notes.some((x) => x.text === 'Came with Her Brother'), JSON.stringify(card.notes.map((x) => x.text)));

  // The card's own details (All Students changes only the stage; its cells are edited on the card): the changed cells only.
  const wb0 = (await owner('GET', '/api/data')).json;
  const other = wb0.sheets.flatMap((s) => s.rows).find((r) => r._id !== id && r['FIRST NAME']);
  const otherFirst = other['FIRST NAME'];
  let saved = await owner('POST', `/api/cards/${id}/sheet`, { fields: { 'LAST NAME': 'RAI', 'UNIVERSITY NAME': 'UNIVERSITY OF WEST LONDON', 'COURSE NAME': 'bsc (hons) computer science', REMARKS: 'i called her today and she will pay in december.', 'STUDENT ID': 'abc-123' } });
  assert.strictEqual(saved.status, 200, saved.text);
  row = rowOf(stored(), id);
  assert.strictEqual(row['LAST NAME'], 'Rai');
  assert.strictEqual(row['FIRST NAME'], 'Sofi');
  assert.strictEqual(row['UNIVERSITY NAME'], 'University of West London', 'the known spelling');
  assert.strictEqual(row['COURSE NAME'], 'BSc (Hons) Computer Science');
  assert.strictEqual(row.REMARKS, 'I called her today and she will pay in December.');
  assert.strictEqual(row['STUDENT ID'], 'abc-123');
  assert.strictEqual(rowOf(stored(), other._id)['FIRST NAME'], otherFirst);

  // An intake brought in whole (an import from a spreadsheet, sent with All Students' save): its names too.
  const wb = (await owner('GET', '/api/data')).json;
  const cols = wb.sheets[0].columns;
  const blank = Object.fromEntries(cols.map((c) => [c, '']));
  const imported = { id: 'imported-intake', name: 'Imported Intake 2028', columns: cols, rows: [{ ...blank, _id: 'imp-1', 'FIRST NAME': 'GITA', 'LAST NAME': 'kumari shrestha', EMAIL: 'GITA@EXAMPLE.COM', 'APPLICATION STATUS': 'Inquiry' }] };
  saved = await owner('POST', '/api/data', { sheets: [...wb.sheets, imported], activeSheetId: wb.activeSheetId, baseRevision: wb.revision });
  assert.strictEqual(saved.status, 200, saved.text);
  assert.strictEqual(saved.json.reload, true, 'the page fetches what was really saved');
  const imp = rowOf(stored(), 'imp-1');
  assert.strictEqual(imp['FIRST NAME'], 'Gita');
  assert.strictEqual(imp['LAST NAME'], 'Kumari Shrestha');
  assert.strictEqual(imp.EMAIL, 'GITA@EXAMPLE.COM');

  // The card: Edit profile, a note, a task, a comment, a university option.
  let r = await owner('POST', `/api/cards/${id}/profile`, { location: 'london', subject: 'cyber security', sourceRemarks: 'walked in after the fair' });
  assert.strictEqual(r.status, 200, r.text);
  card = (await owner('GET', `/api/cards/${id}`)).json.card;
  assert.strictEqual(card.profile.location, 'London');
  assert.strictEqual(card.profile.subject, 'Cyber Security');
  assert.strictEqual(card.profile.sourceRemarks, 'Walked in after the fair');
  r = await owner('POST', `/api/cards/${id}/notes`, { kind: 'note', text: 'not interested' });
  assert.strictEqual(r.status, 200, r.text);
  r = await owner('POST', `/api/cards/${id}/notes`, { kind: 'note', text: 'she wants ielts first. see https://example.com/Path for the form' });
  r = await owner('POST', `/api/cards/${id}/tasks`, { team: 'application', tag: 'other', text: 'check the passport copy' });
  assert.strictEqual(r.status, 200, r.text);
  const task = r.json.card.tasks.find((x) => x.text === 'Check the Passport Copy');
  assert.ok(task, JSON.stringify(r.json.card.tasks.map((x) => x.text)));
  r = await owner('POST', `/api/cards/${id}/tasks/${task.id}`, { comment: 'the copy is on the drive, i will check it on friday' });
  assert.strictEqual(r.status, 200, r.text);
  r = await owner('POST', `/api/cards/${id}/options`, { university: 'ulster university london', course: 'mba healthcare management', note: 'good fit' });
  assert.strictEqual(r.status, 200, r.text);
  card = (await owner('GET', `/api/cards/${id}`)).json.card;
  const texts = card.notes.map((x) => x.text);
  assert.ok(texts.includes('Not Interested'));
  assert.ok(texts.includes('She wants IELTS first. See https://example.com/Path for the form'), JSON.stringify(texts));
  const comments = card.tasks.find((x) => x.id === task.id).comments.map((x) => x.text);
  assert.ok(comments.includes('The copy is on the drive, I will check it on Friday'), JSON.stringify(comments));
  const option = card.options.find((o) => /ulster/i.test(o.university));
  assert.strictEqual(option.university, 'Ulster University London');
  assert.strictEqual(option.course, 'MBA Healthcare Management');
  assert.strictEqual(option.note, 'Good Fit');
});

test('a partner and an event are named properly when typed; a name typed with care is kept', { timeout: 120000 }, async (t) => {
  const { client } = await demoServer(t);
  const owner = await client('owner');
  const made = await owner('POST', '/api/b2b', { name: 'global reach education' });
  assert.ok(made.status === 200 || made.status === 201, made.text);
  const p = made.json.university || made.json.partner || made.json;
  assert.strictEqual(p.name, 'Global Reach Education');
  const kept = await owner('POST', '/api/b2b', { name: 'SI-UK ApplyHub' });
  assert.strictEqual((kept.json.university || kept.json.partner || kept.json).name, 'SI-UK ApplyHub');
  const ev = await owner('POST', '/api/planning/events', { name: 'uk education fair', place: 'hotel yak and yeti, kathmandu', type: 'Education fair', date: '2026-12-20', cost: 1000 });
  assert.strictEqual(ev.status, 200, ev.text);
  const entry = ev.json.entry || ev.json;
  assert.strictEqual(entry.name, 'UK Education Fair');
  assert.strictEqual(entry.place, 'Hotel Yak and Yeti, Kathmandu');
});

test('scripts/tidy-capitals.js: a dry run writes nothing; --write copies first, writes and lists the changes; notes are kept', (t) => {
  const dir = tempDir('niec-answer-86-tidy-', t);
  const demo = buildDemo({ today: '2026-12-10' });
  const rows = demo.workbook.sheets[0].rows;
  Object.assign(rows[0], { 'FIRST NAME': 'ram bahadur', 'LAST NAME': 'THAPA', 'UNIVERSITY NAME': 'university of west london', REMARKS: 'call back tomorrow', EMAIL: 'Ram@Example.com' });
  Object.assign(rows[1], { 'COURSE NAME': 'bsc (hons) computer science', 'RECEIVING PARTNER': 'head office' });
  const firstCard = rows[2]._id;
  demo.cards[firstCard] = { ...(demo.cards[firstCard] || {}), profile: { location: 'birmingham', sourceDetail: 'Facebook or Instagram advert (Meta Ads)', sourceRemarks: 'old remark' }, notes: [{ id: 'n1', at: '2026-01-01', by: 'x', kind: 'note', text: 'old note in small letters' }] };
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(demo.workbook));
  fs.writeFileSync(path.join(dir, 'cards.json'), JSON.stringify({ cards: demo.cards }));
  const dataBefore = fs.readFileSync(path.join(dir, 'data.json'), 'utf8');
  const lines = [];
  const dry = tidy.run(dir, { log: (s) => lines.push(s) });
  assert.strictEqual(dry.written, false);
  assert.strictEqual(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), dataBefore, 'the dry run wrote nothing');
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['cards.json', 'data.json']);
  const fields = dry.changes.map((c) => `${c.field}:${c.to}`);
  for (const f of ['FIRST NAME:Ram Bahadur', 'LAST NAME:Thapa', 'UNIVERSITY NAME:University of West London', 'COURSE NAME:BSc (Hons) Computer Science', 'RECEIVING PARTNER:Head Office', 'profile.location:Birmingham']) assert.ok(fields.includes(f), `${f} in ${fields.join(' | ')}`);
  assert.ok(!dry.changes.some((c) => /REMARKS|EMAIL|sourceDetail|sourceRemarks/.test(c.field)), 'notes, emails and the source are not changed');
  assert.ok(lines.some((l) => /Nothing was written/.test(l)));

  const done = tidy.run(dir, { write: true, now: new Date(2026, 11, 11, 9, 30, 0), log: () => {} });
  assert.strictEqual(done.written, true);
  const files = fs.readdirSync(dir).sort();
  assert.ok(files.includes('data.before-capitals-2026-12-11-093000.json.gz'), files.join(' '));
  assert.ok(files.includes('cards.before-capitals-2026-12-11-093000.json.gz'));
  assert.ok(files.includes('capitals-changes-2026-12-11-093000.csv'));
  assert.strictEqual(zlib.gunzipSync(fs.readFileSync(path.join(dir, 'data.before-capitals-2026-12-11-093000.json.gz'))).toString('utf8'), dataBefore, 'the copy is the data as it was');
  const after = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  assert.strictEqual(after.revision, demo.workbook.revision + 1);
  assert.strictEqual(after.sheets[0].rows[0]['FIRST NAME'], 'Ram Bahadur');
  assert.strictEqual(after.sheets[0].rows[0].REMARKS, 'call back tomorrow');
  assert.strictEqual(after.sheets[0].rows[0].EMAIL, 'Ram@Example.com');
  const cardsAfter = JSON.parse(fs.readFileSync(path.join(dir, 'cards.json'), 'utf8')).cards[firstCard];
  assert.strictEqual(cardsAfter.profile.location, 'Birmingham');
  assert.strictEqual(cardsAfter.profile.sourceDetail, 'Facebook or Instagram advert (Meta Ads)');
  assert.strictEqual(cardsAfter.notes[0].text, 'old note in small letters');
  const csv = fs.readFileSync(path.join(dir, 'capitals-changes-2026-12-11-093000.csv'), 'utf8').trim().split('\n');
  assert.strictEqual(csv[0], 'file,intake,student id,student,field,from,to');
  assert.strictEqual(csv.length, done.changes.length + 1);
  // Run again: nothing left to change.
  assert.strictEqual(tidy.run(dir, { log: () => {} }).changes.length, 0);
});

test('the page loads the same rules (All Students shows what is saved)', () => {
  const html = fs.readFileSync(path.join(ROOT, 'student-details', 'index.html'), 'utf8');
  assert.ok(html.indexOf('<script src="text-case.js"></script>') !== -1 && html.indexOf('text-case.js') < html.indexOf('app.js'));
  assert.ok(require('../shared/server-utils').SHARED_FILES['/text-case.js']);
  assert.match(fs.readFileSync(path.join(ROOT, 'student-details', 'app.js'), 'utf8'), /NiecTextCase\.forColumn\(col, val\)/);
});

// The overnight check of 11 Dec 2026 ran the note rule over the 630 notes on live: the portal's own stage notes ("Moved to CAS Stage")
// came out as "Moved To CAS Stage". A joining word stays small after the first word of a short note, as in a name.
test('a short note keeps its joining words small after the first word', () => {
  const TC = require('../shared/text-case.js');
  assert.strictEqual(TC.note('Moved to CAS Stage'), 'Moved to CAS Stage');
  assert.strictEqual(TC.note('moved to mock stage'), 'Moved to Mock Stage');
  assert.strictEqual(TC.note('out of office'), 'Out of Office');
  assert.strictEqual(TC.note('to be called'), 'To Be Called');
  assert.strictEqual(TC.note('not interested'), 'Not Interested');
  assert.strictEqual(TC.note('on hold'), 'On Hold');
});

// Review 8's small leftovers (11 Dec 2026): "pg dip" is "PG Dip", initials with full stops are capitals, "ok" in a note is "OK".
test('PG and UG, initials with full stops, and OK in a note', () => {
  const TC = require('../shared/text-case.js');
  assert.strictEqual(TC.proper('pg dip international business', 'title'), 'PG Dip International Business');
  assert.strictEqual(TC.proper('ram b.k.', 'person'), 'Ram B.K.');
  assert.strictEqual(TC.proper('Pg Sharma', 'person'), 'Pg Sharma', 'a person named Pg keeps the name');
  assert.strictEqual(TC.note('ok'), 'OK');
  assert.strictEqual(TC.note('ok done'), 'OK Done');
});
