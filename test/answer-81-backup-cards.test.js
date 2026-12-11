// Answer 81 (the owner, 10 Dec 2026): "Yes, back up and restore the cards too." The daily backup holds the student cards with the course
// links and each student's documents list; Admin (and the Manager, as Admin) brings back a chosen day's cards with All Students or alone,
// asked first in plain words; today's data is kept aside first (a "before restore" copy, as the workbook restore); an Activity line; the
// teams are refused.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const { createStudentFiles } = require('../student-details/student-files');
const { createCourseLinks } = require('../student-details/course-index');
const { createBackups } = require('../student-details/backups');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ROOT = path.join(__dirname, '..');
const readCopy = (dir, id) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, 'daily-backups', `niec-${id}.json.gz`))).toString('utf8'));

test('course links: stored() is what was kept, restoreAll() puts it back whole and refuses nonsense', () => {
  const dir = tempDir('niec-a81-');
  const links = createCourseLinks(dir);
  assert.deepStrictEqual(links.stored(), {});
  links.remember('aaaaaaaaaaaa', 'MSc Data Science', 'https://example.ac.uk/msc-data');
  const kept = links.stored();
  links.remember('bbbbbbbbbbbb', 'BA Business', 'https://example.ac.uk/ba');
  assert.strictEqual(Object.keys(links.stored()).length, 2);
  assert.strictEqual(links.restoreAll('x'), false);
  assert.strictEqual(links.restoreAll(['x']), false);
  assert.strictEqual(Object.keys(links.stored()).length, 2, 'nonsense leaves the file as it is');
  assert.strictEqual(links.restoreAll({ ...kept, bad: 'javascript:alert(1)' }), true);
  assert.deepStrictEqual(links.stored(), kept, 'back as it was, and a link that is not a web address is not written');
  assert.deepStrictEqual(createCourseLinks(dir).stored(), kept, 'on disk too');
});

test('documents lists: kept for the backup; a restore only gains back entries whose file is still there, never loses one', () => {
  const dir = tempDir('niec-a81-');
  const files = createStudentFiles({ dir });
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
  assert.ok(files.save('row-a', 'passport', 'Sita Sharma', '.pdf', pdf, 'Owner').entry);
  const saved = files.lists();
  assert.deepStrictEqual(Object.keys(saved), ['row-a']);
  assert.ok(saved['row-a'].passport.stored, 'the list names the stored file');
  // The list is lost (a damaged or removed index.json); the file stays.
  fs.rmSync(path.join(dir, 'student-files', 'row-a', 'index.json'));
  assert.deepStrictEqual(files.index('row-a'), {});
  assert.strictEqual(files.restoreLists(saved), 1);
  assert.strictEqual(files.index('row-a').passport.stored, saved['row-a'].passport.stored, 'back');
  // A newer upload replaced the file (and deleted the old one): the old entry names nothing, so the newer one stays.
  assert.ok(files.save('row-a', 'passport', 'Sita Sharma', '.pdf', pdf, 'Owner').entry);
  const newer = files.index('row-a').passport.stored;
  assert.strictEqual(files.restoreLists(saved), 0);
  assert.strictEqual(files.index('row-a').passport.stored, newer, 'a file kept now is never dropped by a restore');
  assert.strictEqual(files.restoreLists(null), 0);
});

test('compare names what a restore of the cards would bring back, lose or change', () => {
  const b = createBackups(tempDir('niec-a81-'), () => ({}));
  const students = { sheets: [{ id: 's', rows: [{ _id: 'row-a', 'FIRST NAME': 'Sita', 'LAST NAME': 'Sharma' }, { _id: 'row-b', 'FIRST NAME': 'Hari' }] }] };
  const c = b.compare({ students, cards: { 'row-a': { notes: [1] }, 'row-b': { notes: [] } } }, { students, cards: { 'row-a': { notes: [1, 2] }, 'row-c': { notes: [] } } });
  assert.deepStrictEqual([c.cards.backup, c.cards.now, c.cards.comeBack, c.cards.lost, c.cards.changed], [2, 2, 1, 1, 1]);
  assert.deepStrictEqual(c.cards.comeBackNames, ['Hari']);
  assert.deepStrictEqual(c.cards.lostNames, ['A card without a student']);
  assert.strictEqual(b.compare({ students }, { students }).cards, null, 'an old copy without cards says so');
});

test('the Restore page offers the student cards and asks in plain words before anything is replaced', () => {
  const page = fs.readFileSync(path.join(ROOT, 'student-details', 'activity.js'), 'utf8');
  assert.match(page, /parts\.push\(\['cards', `Student cards \(\$\{b\.counts\.cards\}\): notes, applications, tasks, documents list, course links`\]\)/);
  assert.match(page, /c\.checked = key !== 'cards'/, 'the cards are chosen on purpose, not ticked at first');
  assert.match(page, /Bring back \$\{list\} as they were on \$\{b\.day \|\| named\}\? Today’s \$\{onlyCards \? 'cards are' : 'data is'\} kept aside as a copy first\./);
  assert.match(page, /cards: 'the student cards'/);
});

test('on the real server: the backup holds the cards, course links and documents lists; a restore brings a card back exactly', { timeout: 120000 }, async (t) => {
  const dir = tempDir('niec-a81-srv-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', STUDENT_DETAILS_DATA_DIR: dir, SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(ROOT, 'student-details'), env, stdio: 'ignore' });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  const person = () => {
    let cookie = '';
    return async (method, url, body) => {
      const res = await fetch(base + url, { method, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json };
    };
  };
  const admin = person();
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  await admin('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' });
  await admin('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' });
  const login = async (username, access) => {
    const made = (await admin('POST', '/api/users', { username, name: username[0].toUpperCase() + username.slice(1), email: '', ...access })).json;
    const p = person();
    await p('POST', '/api/login', { username, password: made.temporaryPassword });
    await p('POST', '/api/login/new-password', { password: 'Team-Strong-2026' });
    return p;
  };
  const app = await login('asha', { departments: ['application'] });
  const manager = await login('chief', { role: 'manager' });

  const made = await admin('POST', '/api/students/new', { stage: 'Application Stage', fields: { 'FIRST NAME': 'Sita', 'LAST NAME': 'Sharma', 'CONTACT NUMBER': '9800000001', 'STUDENT SOURCE': 'Visitor' }, note: 'Came with her brother.' });
  assert.strictEqual(made.status, 200, JSON.stringify(made.json));
  const id = made.json.id;
  assert.strictEqual((await admin('POST', `/api/cards/${id}/notes`, { text: 'Asked about the September intake.' })).status, 200);
  const opt = await admin('POST', `/api/cards/${id}/options`, { university: 'Bangor University', course: 'MSc Data Science', intake: 'Sep Intake 2027' });
  assert.strictEqual(opt.status, 200, JSON.stringify(opt.json));
  const task = await admin('POST', `/api/cards/${id}/tasks`, { team: 'application', tag: 'other', text: 'Check the passport copy' });
  assert.strictEqual(task.status, 200, JSON.stringify(task.json));
  // A course link found for a course, and a document kept on the card (written as the server writes them).
  createCourseLinks(dir).remember('aaaaaaaaaaaa', 'MSc Data Science', 'https://example.ac.uk/msc-data');
  const docs = createStudentFiles({ dir });
  assert.ok(docs.save(id, 'passport', 'Sita Sharma', '.pdf', Buffer.from('%PDF-1.4\n%%EOF\n'), 'Owner').entry);
  const before = (await admin('GET', `/api/cards/${id}`)).json.card;

  // 1. The backup holds them.
  const copy = (await admin('POST', '/api/restore/backup-now', {})).json.id;
  const snap = readCopy(dir, copy);
  assert.deepStrictEqual(snap.cards[id].notes, before.notes, 'the notes are in the backup');
  assert.deepStrictEqual(snap.cards[id].options, before.options, 'the applications');
  assert.deepStrictEqual(snap.cards[id].tasks, before.tasks, 'the tasks');
  assert.deepStrictEqual(snap.courseLinks, { 'aaaaaaaaaaaa|msc data science': 'https://example.ac.uk/msc-data' }, 'the course links');
  assert.ok(snap.studentDocuments[id].passport, 'the documents list');
  assert.ok(!('users' in snap) && !('sessions' in snap) && !('mail' in snap) && !('userMail' in snap), 'never accounts, sessions or mailbox passwords');
  const listed = (await admin('GET', '/api/restore/backups')).json;
  assert.strictEqual(listed.backups.find((b) => b.id === copy).counts.cards, 1, 'the Restore page sees how many cards a copy holds');
  assert.strictEqual(listed.now.cards, 1);

  // Work done after the backup.
  assert.strictEqual((await admin('POST', `/api/cards/${id}/notes`, { text: 'Written after the backup.' })).status, 200);
  assert.strictEqual((await admin('POST', `/api/cards/${id}/tasks`, { team: 'application', tag: 'other', text: 'A task given after the backup' })).status, 200);
  const del = await admin('POST', `/api/cards/${id}/options/${before.options[0].id}`, { delete: true });
  assert.ok([200, 400, 404].includes(del.status));
  createCourseLinks(dir).restoreAll({}); // the links are lost
  fs.rmSync(path.join(dir, 'student-files', id, 'index.json')); // and the documents list
  const after = (await admin('GET', `/api/cards/${id}`)).json.card;
  assert.notDeepStrictEqual(after.notes, before.notes);

  // 2. The teams are refused; the Manager has Admin's rights here.
  assert.strictEqual((await app('POST', '/api/restore', { id: copy, parts: ['cards'] })).status, 403, 'a team cannot restore');
  assert.strictEqual((await app('GET', '/api/restore/backups')).status, 403);
  assert.strictEqual((await manager('GET', '/api/restore/backups')).status, 200, 'the Manager sees the backups, as Admin');
  assert.deepStrictEqual((await admin('GET', `/api/cards/${id}`)).json.card.notes, after.notes, 'nothing changed by the refused restore');

  // 3. The compare names the card that would change.
  const cmp = (await admin('GET', `/api/restore/compare?id=${copy}`)).json;
  assert.strictEqual(cmp.cards.changed, 1);

  // 4. The cards alone: back exactly; today's cards kept aside first; All Students untouched.
  const r = await admin('POST', '/api/restore', { id: copy, parts: ['cards'] });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.deepStrictEqual(r.json.restored, ['the student cards and the course links']);
  const back = (await admin('GET', `/api/cards/${id}`)).json.card;
  assert.deepStrictEqual(back.notes, before.notes, 'the notes exactly as they were');
  assert.deepStrictEqual(back.options, before.options, 'the applications exactly as they were');
  assert.deepStrictEqual(back.tasks, before.tasks, 'the tasks exactly as they were');
  assert.deepStrictEqual(createCourseLinks(dir).stored(), snap.courseLinks, 'the course links are back');
  assert.ok(createStudentFiles({ dir }).index(id).passport, 'the documents list is back (its file was still there)');
  const aside = readCopy(dir, r.json.safety);
  assert.match(r.json.safety, /^before-restore-/);
  assert.deepStrictEqual(aside.cards[id].notes, after.notes, "today's cards were kept aside as a copy first");
  assert.deepStrictEqual(aside.cards[id].tasks, after.tasks);
  const activity = fs.readFileSync(path.join(dir, 'activity.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const line = activity.reverse().find((e) => e.action === 'Restored data');
  assert.ok(line && line.changes.some((c) => c.includes(`Restored the student cards and the course links from the backup ${copy}`) && c.includes(r.json.safety)), 'an Activity line');

  // 5. With All Students, by the Manager (Admin's rights): both come back together.
  assert.strictEqual((await admin('POST', `/api/cards/${id}/notes`, { text: 'Once more after the backup.' })).status, 200);
  const both = await manager('POST', '/api/restore', { id: copy, parts: ['students', 'cards'] });
  assert.strictEqual(both.status, 200, JSON.stringify(both.json));
  assert.deepStrictEqual(both.json.restored, ['the students', 'the student cards and the course links']);
  assert.deepStrictEqual((await admin('GET', `/api/cards/${id}`)).json.card.notes, before.notes);
});
