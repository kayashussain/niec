// Universities as the counsellor's tool for a student's options (the owner, 11 Dec 2026: "please be serious on university section, we
// cannot work, we couldn't give students options, make it strong ... we have to go very aggressive onto the April May intake").
//   1. Each course says its entry requirement in short, its IELTS, its lowest yearly fee and whether it names a scholarship
//      (course-list.js, facts.js); the raw requirement texts are not sent.
//   2. The Courses view: every course of the intake, each university with its own (GET /api/facts?courses=1); the route NIEC applies
//      through only for Admin and the Manager (answers 68 to 71).
//   3. Coverage for Admin and the Manager (GET /api/facts/coverage): per intake and per partner reading, what is still to fill.
//   4. The page: Universities or Courses, Tuition fee, Scholarship and Apply by beside the quick lists; Find course opens on the
//      student's own intake (no question) in the Courses view.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const IW = require('../student-details/intake-window');
const CL = require('../student-details/course-list');
const FP = require('../student-details/fact-present');
const { createFacts } = require('../student-details/facts');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PASSWORD = 'Made-Up-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const parts = IW.readParts();
const may = parts.find((p) => p.season === 'May');

test('the entry requirement, IELTS, fee and scholarship of a course, read in short', () => {
  assert.deepStrictEqual(CL.entryOf('IELTS: 6.0 overall (no band below 5.5)\nPTE: 59 overall', "A 2:2 honours degree in any subject. Work experience may be considered."),
    { entry: 'IELTS 6.0 (5.5) · A 2:2 honours degree in any subject', ielts: [6, 5.5] });
  assert.deepStrictEqual(CL.entryOf('IELTS 6.5 overall', ''), { entry: 'IELTS 6.5', ielts: [6.5, null] });
  assert.deepStrictEqual(CL.entryOf('PTE: 59 overall', ''), { entry: '', ielts: null }, 'no IELTS line: no IELTS number');
  assert.strictEqual(CL.entryOf('Medium of instruction (MOI) accepted', '').entry, 'English waiver possible');
  assert.ok(CL.academicShort('x'.repeat(200)).endsWith('...') || CL.academicShort('word '.repeat(40)).endsWith('...'), 'a long line is cut');
  assert.strictEqual(CL.feeOf('£19,800 a year'), 19800);
  assert.strictEqual(CL.feeOf('Ranges from £16,950 to £18,700'), 16950, 'the lowest of a range');
  assert.strictEqual(CL.feeOf('Starts from 15500* GBP'), 15500);
  assert.strictEqual(CL.feeOf('£8,900 a term'), null, "a term's fee is not a year's");
  assert.strictEqual(CL.feeOf(''), null);
  assert.strictEqual(CL.feeOf('17,520 - 21,430 GBP\n- Term-1: £9,445-£10,075'), 17520, 'the first line, not a term\'s breakdown');
  assert.strictEqual(CL.hasScholarship('£2,000'), true);
  assert.strictEqual(CL.hasScholarship('Up to 20% discount'), true);
  for (const none of ['', 'No', 'None', 'N/A', 'Not available', 'No scholarship']) assert.strictEqual(CL.hasScholarship(none), false, none);
});

// One partner page with April/May courses, one with only a start month, one with nothing.
function sampleFacts() {
  const dir = tempDir('sr360-unis-strong-');
  const f = createFacts(dir);
  f.list();
  const data = JSON.parse(fs.readFileSync(path.join(dir, 'fact-file.json'), 'utf8'));
  const [a, b, c] = data.universities;
  const m1 = may.starts[0]; const m2 = may.starts[1];
  a.name = 'Made Up University'; a.profile = { ...(a.profile || {}), own: false, type: 'university', intake: m1, photos: [], levels: [{ level: 'Postgraduate', tuition: '£16,000 a year', scholarship: '£2,000', academic: 'A 2:2 honours degree', english: 'IELTS: 6.0 overall (no band below 5.5)' }],
    courses: [{ name: 'MSc Data Science', level: 'Postgraduate', start: m1, deadline: '', fee: '£15,500 a year', duration: '12 months', campus: 'London', scholarship: '', english: '', academic: '' },
      { name: 'MSc Nursing', level: 'Postgraduate', start: m2, deadline: '', fee: '', duration: '12 months', campus: 'London', scholarship: 'No', english: 'IELTS: 7.0 overall (no band below 6.5)', academic: '' }],
    deadlines: [], source: { partner: 'Adventus' }, readings: { Adventus: { at: '2026-12-10T08:00:00.000Z', levels: [], deadlines: [], starts: [m1] } } };
  b.name = 'Named Only University'; b.profile = null; b.intakes = [{ name: m1, courses: '', applyBy: '' }]; b.courses = '';
  c.name = 'Nothing University'; c.profile = null; c.intakes = []; c.courses = '';
  data.universities = [a, b, c];
  fs.writeFileSync(path.join(dir, 'fact-file.json'), JSON.stringify(data));
  return createFacts(dir);
}

test('every course of the intake, each with its entry, IELTS, fee and scholarship; the requirement texts stay on the server', () => {
  const facts = sampleFacts();
  const season = IW.byCode(may.code);
  const list = facts.courseList('', season);
  const uni = list.find((u) => u.name === 'Made Up University');
  assert.ok(uni, 'the university is listed');
  const ds = uni.courses.find((c) => c.course === 'MSc Data Science');
  assert.strictEqual(ds.entry, 'IELTS 6.0 (5.5) · A 2:2 honours degree', "the level's requirement where the course gives none");
  assert.deepStrictEqual(ds.ielts, [6, 5.5]);
  assert.strictEqual(ds.feeN, 15500);
  assert.strictEqual(ds.sch, true, "the level's scholarship");
  const nu = uni.courses.find((c) => c.course === 'MSc Nursing');
  assert.deepStrictEqual(nu.ielts, [7, 6.5], "the course's own requirement first");
  assert.strictEqual(nu.feeN, 16000, "the level's fee where the course gives none");
  for (const c of list.flatMap((u) => u.courses || [])) { assert.ok(!('english' in c) && !('academic' in c), 'not sent'); assert.ok(c.f && Array.isArray(c.f.levels)); }
  assert.strictEqual(facts.courseList('', season), list, 'kept for the day');
  const search = facts.list('nursing', season).find((u) => u.name === 'Made Up University');
  assert.ok(search.courses.every((c) => c.course === 'MSc Nursing' && c.entry), 'a search gives the same details');
});

test('coverage: per intake with courses, naming it only and nothing, what is missing; per partner reading and its change', () => {
  const facts = sampleFacts();
  const universities = facts.all();
  const seasons = IW.choices();
  const c = CL.coverage({ universities, seasons, list: (s) => facts.list('', s), pageData: FP.pageData, runs: [{ at: '2026-12-10T08:14:02.238Z', started: '2026-12-10T07:53:39.262Z', by: 'admin', ok: true, read: 1, kept: 0 }],
    sinceUniversities: universities.map((u) => (u.profile && !u.profile.own ? { ...u, profile: { ...u.profile, courses: u.profile.courses.slice(0, 1) } } : u)), since: '2026-12-09T12:15:00.000Z', duplicates: 2 });
  const m = c.intakes.find((i) => i.code === may.code);
  assert.strictEqual(m.withCourses, 1);
  assert.strictEqual(m.named, 1);
  assert.strictEqual(m.none, 1);
  assert.deepStrictEqual(m.namedList.map((u) => u.name), ['Named Only University']);
  assert.deepStrictEqual(m.noneList.map((u) => u.name), ['Nothing University']);
  assert.strictEqual(m.courses, 2);
  assert.strictEqual(m.noFee, 0, 'a course with no fee of its own has its level\'s');
  assert.strictEqual(m.noEntry, 0);
  const adv = c.partners.find((p) => p.partner === 'Adventus');
  assert.strictEqual(adv.universities, 1);
  assert.strictEqual(adv.lastRead, '2026-12-10T08:00:00.000Z');
  assert.strictEqual(adv.courses[may.code], 2);
  assert.strictEqual(adv.change[may.code], 1, 'one course more than in the backup');
  assert.ok(c.partners.some((p) => p.partner === 'Own page' && p.universities === 2));
  assert.strictEqual(c.duplicates, 2);
  assert.deepStrictEqual(c.lastRun, { at: '2026-12-10T08:14:02.238Z', by: 'admin', ok: true, read: 1, kept: 0 });
  // The backup compared with: the newest before the last partner reading started.
  const pick = CL.backupBefore([{ id: 'a', createdAt: '2026-12-08T12:00:00Z' }, { id: 'b', createdAt: '2026-12-09T12:00:00Z' }, { id: 'c', createdAt: '2026-12-10T12:00:00Z' }], '2026-12-10T07:53:39Z');
  assert.strictEqual(pick.id, 'b');
});

test('the page: Universities or Courses, the new quick lists, course-level checks, Find course on the student\'s intake', () => {
  const page = read('student-details/universities-page.js');
  assert.match(page, /\[\['unis', 'Universities'\], \['courses', 'Courses'\]\]/, 'the switch');
  assert.match(page, /S\.view === 'courses' && !BACKUP \? 'courses=1' : ''/, 'the Courses view asks for every course');
  assert.match(page, /\['fee', 'Tuition fee'\], \['sch', 'Scholarship'\], \['closing', 'Apply by'\]/);
  assert.match(page, /\(skip === 'fee' \|\| !S\.fee \|\| \(co\.feeN > 0 && co\.feeN <= \+S\.fee\)\)/);
  assert.match(page, /\(skip === 'open' \|\| !S\.openOnly \|\| !courseClosed\(u, co\)\)/, 'a closed course is left out with Open for applications');
  assert.match(page, /code = IC\.season\(code\) \? code : \(forStudent \? \(own && IC\.season\(own\) \? own : ''\) : IC\.current\(\)\);/, "the student's intake, no question");
  assert.match(page, /byNote: 'Open · no deadline given'/);
  const rows = read('student-details/course-rows.js');
  assert.match(rows, /el\('span', 'cr-route', `Via \$\{c\.route\}`\)/);
  assert.match(rows, /else if \(c\.byNote && c\.state !== 'closed'\)/);
  const css = read('student-details/universities-green.css');
  const I6 = '#uvBody'.repeat(6);
  for (const sel of ['#usBar .us-view {', '.cr-row .cr-entry {', '.cr-row .cr-route {', '.cv-table {']) assert.ok(css.includes(`${I6} ${sel}`), sel);
  const line = read('student-details/readings-line.js');
  assert.match(line, /fetch\('\/api\/facts\/coverage'/);
});

async function demoServer(t) {
  const root = tempDir('niec-unis-strong-', t);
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
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('chitwan', 'staff', ['chitwan'])] });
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
      return { status: res.status, json, text, cookie };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in: ${r.text}`);
    return call;
  };
  return { base, dir, demo, client };
}

test('on the server: the Courses view, the route for Admin and the Manager only, Coverage for them only', { timeout: 120000 }, async (t) => {
  const { client } = await demoServer(t);
  const [owner, chief, asha, chitwan] = [await client('owner'), await client('chief'), await client('asha'), await client('chitwan')];
  const code = IW.choices()[0].code;
  const all = await owner('GET', `/api/facts?intake=${code}&courses=1`);
  assert.strictEqual(all.status, 200);
  const courses = all.json.flatMap((u) => u.courses || []);
  assert.ok(courses.length > 10, 'every course of the intake');
  assert.ok(courses.some((c) => c.entry), 'with entry requirements');
  assert.ok(courses.every((c) => typeof c.link === 'string'), 'each with its course page or none');
  assert.ok(all.json.some((u) => u.route), 'Admin sees the route');
  assert.ok((await chief('GET', `/api/facts?intake=${code}&courses=1`)).json.some((u) => u.route), 'the Manager too');
  for (const [who, call] of [['the Application Team', asha], ['a branch', chitwan]]) {
    const r = await call('GET', `/api/facts?intake=${code}&courses=1`);
    assert.strictEqual(r.status, 200, who);
    assert.ok(r.json.every((u) => !u.route), `${who} is not told the route`);
    assert.strictEqual((await call('GET', '/api/facts/coverage')).status, 403, `${who}: no Coverage`);
  }
  const plain = await owner('GET', `/api/facts?intake=${code}`);
  assert.ok(plain.json.every((u) => !u.courses), 'the Universities view stays as it was (no courses sent)');
  const cov = await owner('GET', '/api/facts/coverage');
  assert.strictEqual(cov.status, 200);
  assert.deepStrictEqual(cov.json.intakes.map((i) => i.code), IW.choices().map((s) => s.code));
  for (const i of cov.json.intakes) assert.strictEqual(i.withCourses + i.named + i.none, cov.json.universities, `${i.title}: every university counted once`);
  assert.strictEqual((await chief('GET', '/api/facts/coverage')).status, 200, 'the Manager has Admin\'s rights');
});

test('in the browser: Courses with entry and route, a fee filter, Find course on the student\'s intake, Coverage', { skip: !playwright, timeout: 240000 }, async (t) => {
  const { base, demo, client } = await demoServer(t);
  const { launchOffline } = require('./helpers/offline-browser');
  const browser = await launchOffline(playwright, {});
  t.after(() => browser.close());
  const open = async (who, url) => {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const r = await page.request.post(base + '/api/login', { data: { username: who, password: PASSWORD } });
    assert.ok(r.ok(), `${who} logs in`);
    await page.goto(base + url);
    return { page, errors, context };
  };
  const code = IW.choices()[0].code;
  const { page, errors, context } = await open('owner', `/universities?intake=${code}`);
  await page.waitForSelector('#usBar .us-view');
  await page.click('#usBar .us-view >> text=Courses');
  await page.waitForSelector('.cr-row');
  assert.ok(await page.locator('.cr-row .cr-entry').count() > 0, 'the entry requirement under the course');
  assert.ok(await page.locator('.cr-row .cr-route').count() > 0, 'Admin sees the route');
  assert.match(await page.locator('#usBar .us-total').textContent(), /\d courses? at \d+ universit/);
  const before = await page.locator('.us-card.is-board').count();
  await page.click('#usQuick >> text=Tuition fee');
  await page.click('.us-pop >> text=Up to £14,000 a year');
  await page.waitForTimeout(300);
  const fees = await page.$$eval('.cr-row .cr-fee', (cells) => cells.map((c) => (/£/.test(c.textContent) ? c.textContent : c.title || c.textContent)));
  const over = fees.filter((f) => { const n = (f.match(/£([\d,]+)/) || [])[1]; return !n || Number(n.replace(/,/g, '')) > 14000; });
  assert.deepStrictEqual(over, [], 'every fee shown is £14,000 or less');
  assert.ok(await page.locator('.us-card.is-board').count() <= before);
  assert.ok(await page.locator('#usChips >> text=Up to £14,000 a year').count() === 1, 'the chip');
  // Coverage, for Admin.
  await page.click('.cv-line');
  await page.waitForSelector('.cv-table');
  assert.strictEqual(await page.locator('.cv-table').count(), 2);
  assert.deepStrictEqual(errors, []);
  await context.close();
  // Find course: the student's own intake, no question, the Courses view.
  const sheet = demo.workbook.sheets.find((s) => IW.fromSheet(s.name) && IW.byCode(IW.fromSheet(s.name)) && s.rows.length);
  if (sheet) {
    const row = sheet.rows[0];
    const owner = await client('owner');
    const card = await owner('GET', `/api/cards/${encodeURIComponent(row._id)}`);
    assert.strictEqual(card.status, 200);
    const s = await open('owner', `/universities?for=${encodeURIComponent(row._id)}`);
    await s.page.waitForSelector('#usFor');
    await s.page.waitForFunction(() => document.getElementById('usIntakeBar').textContent.trim() && document.querySelector('#usBar .us-view'));
    assert.strictEqual(await s.page.locator('#usIntake').isHidden(), true, 'no intake question');
    assert.match(await s.page.locator('#usIntakeBar').textContent(), new RegExp(IW.byCode(IW.fromSheet(sheet.name)).title.replace('/', '\\/')));
    assert.strictEqual(await s.page.locator('#usBar .us-view .is-on').textContent(), 'Courses');
    assert.deepStrictEqual(s.errors, []);
    await s.context.close();
  }
  // A branch: the courses without the route.
  const b = await open('chitwan', `/universities?intake=${code}`);
  await b.page.waitForSelector('#usBar .us-view');
  await b.page.click('#usBar .us-view >> text=Courses');
  await b.page.waitForSelector('.cr-row');
  assert.strictEqual(await b.page.locator('.cr-route').count(), 0, 'a branch is not told the route');
  assert.strictEqual(await b.page.locator('.cv-line').count(), 0, 'no Coverage for a branch');
  await b.context.close();
});
