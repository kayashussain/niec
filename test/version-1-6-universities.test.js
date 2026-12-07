// Version 1.6, Universities (the owner, 4 Dec 2026, answers 26 to 28; VERSION-1.6.md, task C).
//   C1 the intake first: "Which intake are you looking for?", then that intake only, everywhere; the season logic in one place
//   C2 Find course from a student's card opens Universities for the student (the old finder, finder.js, is gone)
//   C3 a university's courses as a compact list, with a toolbar that stays at the top
//   C4 Share and Shortlist side by side for every account that shortlists
//   C5 each course links to the university's own page for it, when the sitemap reading found one
// The universities here are the starting pages; the courses and dates added to them are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const W = require('../student-details/intake-window');
const FP = require('../student-details/fact-present');
const { createFacts } = require('../student-details/facts');
const { tempDir } = require('./helpers/temp-dir');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const DEC = new Date('2026-12-04T06:00:00Z');

test('C1: the three intakes to choose from, each with its code, title and months, worked out in one place', () => {
  const c = W.choices(DEC);
  assert.deepStrictEqual(c.map((s) => s.code), ['2027-01', '2027-05', '2027-09']);
  assert.deepStrictEqual(c.map((s) => s.title), ['January 2027', 'April/May 2027', 'September 2027']);
  assert.deepStrictEqual(c.map((s) => s.range), ['Courses starting January to March', 'Courses starting April to August', 'Courses starting September to December']);
  assert.strictEqual(W.suggested(DEC), '2027-01', 'the automatic window (answer 10) is the tile marked first');
  assert.strictEqual(W.byCode('2027-05', DEC).label, 'May 2027');
  assert.ok(W.byCode('2027-05', DEC).test('April 2027') && W.byCode('2027-05', DEC).test('August 2027') && !W.byCode('2027-05', DEC).test('September 2027') && !W.byCode('2027-05', DEC).test('January 2027'));
  assert.strictEqual(W.byCode('2026-09', DEC), null, 'a season the system does not read is not offered');
  assert.strictEqual(W.byCode('nonsense', DEC), null);
  // A student's intake, read from their sheet's name
  assert.strictEqual(W.fromSheet('Jan Intake 2027', DEC), '2027-01');
  assert.strictEqual(W.fromSheet('May Intake 2027', DEC), '2027-05');
  assert.strictEqual(W.fromSheet('Sept Intake 2027', DEC), '2027-09');
  assert.strictEqual(W.fromSheet('Sep Intake 2026', DEC), null, 'an intake already past is not marked');
  assert.strictEqual(W.fromSheet('', DEC), null);
  // The dead "next year" choice is gone from the list's filters.
  assert.ok(!/next year/i.test(read('student-details/universities-page.js')));
});

test('C1: a university page for one intake shows that intake only, never another intake in its place', () => {
  const u = { name: 'Test University', profile: { own: false, levels: [], intake: 'January 2027',
    deadlines: ['January 2027: Apply by 4 December 2026', 'May 2027: Apply by 20 March 2027'],
    courses: [{ name: 'Jan Course', start: 'January 2027', level: 'Postgraduate' }, { name: 'Jan and May Course', start: 'January 2027, May 2027', level: 'Postgraduate' }] } };
  const real = Date;
  const fixed = DEC.getTime();
  global.Date = class extends real { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } };
  try {
    const may = W.byCode('2027-05');
    const d = FP.pageData(u, may);
    assert.deepStrictEqual(d.courses.map((c) => c.name), ['Jan and May Course']);
    assert.strictEqual(d.chosen, '2027-05');
    assert.deepStrictEqual(FP.liveDeadlines(u, new Date(), may), ['May 2027: Apply by 20 March 2027']);
    const sep = W.byCode('2027-09');
    assert.deepStrictEqual(FP.pageData(u, sep).courses, [], 'nothing for September: said so, not January instead');
    assert.deepStrictEqual(FP.pageData(u, W.byCode('2027-01')).courses.map((c) => c.name), ['Jan Course', 'Jan and May Course']);
  } finally { global.Date = real; }
});

test('C1: the list and the course search for one intake; each course carries its own start months (the "every season" label fixed)', () => {
  const dir = tempDir('sr360-v16-');
  createFacts(dir).list();
  const file = path.join(dir, 'fact-file.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const page = data.universities.find((u) => u.profile && !u.profile.own && u.profile.courses.length > 2);
  assert.ok(page, 'a partner page to add to');
  page.profile.courses.push({ ...page.profile.courses[0], name: 'MSc Zebrafish Studies', start: 'May 2027', level: 'Postgraduate', fee: '£15,000 a year', duration: '12 months', deadline: '20 March 2027' });
  page.profile.courses.push({ ...page.profile.courses[0], name: 'MSc Zebrafish Care', start: 'January 2027', level: 'Postgraduate' });
  fs.writeFileSync(file, JSON.stringify(data, null, 1));
  const facts = createFacts(dir);
  const may = W.choices().find((s) => s.label === 'May 2027') || W.choices()[1];
  const jan = W.choices().find((s) => s.label === 'January 2027') || W.choices()[0];
  const mayHits = facts.list('zebrafish', may);
  const hit = mayHits.find((u) => u.id === page.id);
  assert.ok(hit, 'found for May');
  assert.deepStrictEqual(hit.courses.map((c) => [c.course, c.intakes.join(',')]), [['MSc Zebrafish Studies', 'May 2027']], 'only the May course, labelled May');
  assert.strictEqual(hit.courses[0].fee, '£15,000 a year', 'what the compact row shows comes with it');
  const janHit = facts.list('zebrafish', jan).find((u) => u.id === page.id);
  assert.deepStrictEqual(janHit.courses.map((c) => [c.course, c.intakes.join(',')]), [['MSc Zebrafish Care', 'January 2027']]);
  // Without an intake (the old way, kept for the Assign task and backups) both, each with its own start month, not all seasons.
  const both = facts.list('zebrafish').find((u) => u.id === page.id);
  assert.deepStrictEqual(both.courses.map((c) => c.intakes.join(',')).sort(), ['January 2027', 'May 2027']);
  // The tiles: per intake, how many universities have courses for it and how many are still open.
  const tiles = facts.intakes();
  assert.deepStrictEqual(tiles.map((x) => x.code), W.choices().map((s) => s.code));
  tiles.forEach((x) => { assert.ok(x.open <= x.universities); assert.strictEqual(x.closedEverywhere, x.universities > 0 && x.open === 0); });
  assert.ok(tiles.find((x) => x.code === may.code).universities >= 1, 'the May course counts for May');
});

test('C1: the page\'s own intake label is the first season read with courses, never every season at once', () => {
  const dir = tempDir('sr360-v16-');
  const facts = createFacts(dir);
  const page = facts.all().find((u) => u.profile && !u.profile.own);
  const starts = W.choices();
  const fresh = { levels: page.profile.levels, deadlines: [], courses: [{ name: 'MSc A', start: `${starts[1].label}`, level: 'Postgraduate' }, { name: 'MSc B', start: `${starts[2].label}`, level: 'Postgraduate' }] };
  const done = facts.refreshProfile(page.id, fresh);
  assert.strictEqual(done.university.profile.intake, starts[1].label);
});

test('C1: the address keeps the intake; a page opened with it does not ask again; links carry it', () => {
  const ic = read('student-details/intake-choice.js');
  assert.ok(ic.includes("const KEY = 'sr360Intake';") && ic.includes('sessionStorage.setItem(KEY, code)'), 'kept for the tab');
  assert.ok(ic.includes("u.searchParams.set('intake', code)"), 'and in the address');
  assert.ok(ic.includes('Which intake are you looking for?'));
  assert.ok(ic.includes("fetch('/api/facts/intakes'"), 'the tiles\' numbers in one request');
  const list = read('student-details/universities-page.js');
  assert.ok(list.includes("(season ? '&intake=' + encodeURIComponent(season.code) : '')"), 'a university\'s link carries the intake');
  const uni = read('student-details/university-page.js');
  assert.ok(uni.includes("let code = IC.current();\n      if (!code) code = await IC.ask($('view'), {});"), 'a university page asks only when no intake is known');
  // Nothing about the intake is stored on the server.
  assert.ok(!/sr360Intake/.test(read('student-details/server.js')));
});

test('C2: Find course from a card opens Universities for the student; the old finder is gone', () => {
  assert.ok(!fs.existsSync(path.join(__dirname, '..', 'student-details', 'finder.js')));
  ['student-details/universities.html', 'student-details/university.html'].forEach((f) => assert.ok(!/src="finder\.js"/.test(read(f)), f));
  assert.ok(!/window\.Shortlist\b/.test(read('student-details/university-page.js')), 'the dead window.Shortlist is gone');
  assert.ok(!read('student-details/server.js').includes("'/finder.js'"), 'nor served');
  const list = read('student-details/universities-page.js');
  assert.ok(list.includes("'Finding courses for '") || list.includes('Finding courses for'), 'the bar names the student');
  assert.ok(list.includes("fetch('/api/eligibility'"), 'eligibility from the server');
  assert.ok(list.includes('window.IntakeWindow.fromSheet(forStudent.sheet)'), "the student's intake is marked");
  assert.ok(read('student-details/student-page.js').includes("'/universities?for=' + encodeURIComponent(id)"));
});

test('C3: the compact rows: closed, closing soon, plain money, short scholarship, years', () => {
  const sandbox = { window: { FactPresent: FP }, document: {} };
  vm.runInNewContext(read('student-details/course-rows.js'), sandbox);
  const R = sandbox.window.CourseRows;
  assert.strictEqual(R.stateOf(-1), 'closed');
  assert.strictEqual(R.stateOf(0), 'soon');
  assert.strictEqual(R.stateOf(14), 'soon');
  assert.strictEqual(R.stateOf(15), '');
  assert.strictEqual(R.stateOf(null), '');
  // Written once, in fact-present.js, for the rows, the page, the course search and Share (fix round 1: not two or three copies).
  assert.strictEqual(FP.courseYears('36 months'), '3 years');
  assert.strictEqual(FP.courseYears('42 months'), '3 years 6 months');
  assert.strictEqual(FP.courseYears('12 months'), '1 year');
  assert.strictEqual(FP.courseYears('9 months'), '9 months');
  assert.strictEqual(FP.cleanCourseName('MSc Data Science (CID921)'), 'MSc Data Science');
  assert.strictEqual(FP.plainMoney('upto £5,000/-'), 'Up to £5,000');
  assert.strictEqual(FP.plainMoney('Gross Fee £16,020'), '£16,020');
  assert.strictEqual(FP.plainMoney('Scholarship of £2,000\nfor the first year'), '£2,000');
  const uni = read('student-details/university-page.js');
  assert.ok(uni.includes('Show closed') && uni.includes("'Asks more'") === false && read('student-details/course-rows.js').includes("'Asks more'"));
  assert.ok(uni.includes('degrees you progress to'), 'a pathway college names the degrees its students progress to');
  assert.ok(uni.includes("No courses listed for ${intakeName} yet."), 'a university with nothing for the intake says so');
  // The jump bar's own nav is found (the bug: the first <nav> of the page was taken) and the toolbar sits under it.
  assert.ok(uni.includes("main.querySelector('nav.up-jump')") && uni.includes("'--up-jump-h'"));
  const css = read('student-details/universities.css');
  assert.ok(css.includes('html body .up-clist .up-ctool { position: sticky; top: var(--up-jump-h, 0px);'));
  assert.ok(css.includes('html body .doc.up-doc { overflow: clip; }'), 'the page does not scroll by itself, so the toolbar can stay');
  assert.ok(read('shared/chrome.css').includes('.cr-row'), 'build-chrome.js was run');
});

test('C4 and C5: Share and Shortlist side by side, the Application and Mock Teams Share only; Share copies the course page', () => {
  const ff = read('student-details/fact-finder.js');
  assert.ok(ff.includes('if (state.shareOnly) return shareButton(o);'));
  assert.ok(ff.includes("'sl-acts no-print'") || ff.includes('sl-acts'), 'the two buttons in one group');
  assert.ok(ff.includes("['Course page', 'link']"), 'the copied text has the link');
  const api = read('student-details/portal-api.js');
  assert.ok(api.includes('profile.courses') || api.includes('uni.profile.courses'), '/api/fact-courses answers for a partner\'s courses too');
});

test('on the server: the intakes, the list of one intake, eligibility for it, and course links of a partner page', { timeout: 120000 }, async (t) => {
  const net = require('node:net');
  const { spawn } = require('node:child_process');
  const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  const dir = tempDir('sr360-v16s-');
  createFacts(dir).list();
  const data = JSON.parse(fs.readFileSync(path.join(dir, 'fact-file.json'), 'utf8'));
  const page = data.universities.find((u) => u.profile && !u.profile.own && u.profile.courses.length > 1);
  const linked = page.profile.courses[0].name;
  fs.writeFileSync(path.join(dir, 'course-links.json'), JSON.stringify({ [`${page.id}|${linked.toLowerCase()}`]: 'https://www.example.ac.uk/demo/course' }));
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env: { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir }, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await new Promise((r) => setTimeout(r, 250)); }
  let cookie = '';
  const admin = async (method, url, body) => {
    const res = await fetch(base + url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, redirect: 'manual' });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const tx = await res.text(); let json = null; try { json = JSON.parse(tx); } catch (e) { /* not JSON */ }
    return { status: res.status, json };
  };
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  await admin('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' });
  await admin('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' });
  const tiles = await admin('GET', '/api/facts/intakes');
  assert.strictEqual(tiles.status, 200);
  assert.deepStrictEqual(tiles.json.intakes.map((x) => x.code), W.choices().map((s) => s.code));
  assert.strictEqual(tiles.json.suggested, W.suggested());
  const season = W.choices()[1];
  const one = await admin('GET', '/api/facts?intake=' + season.code);
  assert.strictEqual(one.status, 200);
  assert.ok(Array.isArray(one.json));
  const bad = await admin('GET', '/api/facts?intake=1999-01');
  assert.strictEqual(bad.status, 200, 'an intake not read is the list as before');
  const elig = await admin('POST', '/api/eligibility', { level: 'Postgraduate', grade: '62%', test: 'IELTS Academic', score: '6.5', intake: season.code });
  assert.strictEqual(elig.status, 200);
  const links = await admin('GET', '/api/fact-courses?university=' + page.id);
  assert.strictEqual(links.status, 200);
  assert.strictEqual(links.json.profile.find((c) => c.course === linked).link, 'https://www.example.ac.uk/demo/course', 'a partner course links to its page');
  assert.ok(links.json.profile.filter((c) => c.course !== linked).every((c) => typeof c.link === 'string'));
});
