// The April/May intake in Universities (the owner, 11 Dec 2026: "In the university section I cannot see any university for April May
// ... make it strong"). Live had 20 universities with April/May 2027 courses. Where the rest were lost, each fixed here:
//   1. Route2Uni (Real Dreams) was read with activeIntake=true: its open intake only (January), never April/May. Now every intake too.
//   2. A season the main partner lists no course for was never filled from another partner (Adventus had May courses for 8 of them).
//   3. A course of January and April carried January's date ("3 Nov 2026") on the April/May page: shown closed.
//   4. A university whose own page names an April/May start month but lists no course was hidden behind "Show them".
//   5. The Navitas colleges' May/June intakes (the toolkit's Intake column) were never read.
//   6. A start month written "Apr-27" or "2027-05" is read as April / May 2027.
// No real portal or website is reached: the answers are made up, in the shapes live's readings have. Dates follow today's seasons.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const IW = require('../student-details/intake-window');
const FP = require('../student-details/fact-present');
const R = require('../student-details/partner-refresh');
const N = require('../student-details/navitas-toolkit');
const { createFacts } = require('../student-details/facts');
const { createCourseSitemaps } = require('../student-details/course-sitemap');
const { createCourseWatch } = require('../student-details/course-watch');
const { tempDir } = require('./helpers/temp-dir');

const parts = IW.readParts();
const first = parts[0];
const may = parts.find((p) => p.season === 'May');
const sep = parts.find((p) => p.season === 'September');
const [mayY] = [may.year];
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('a start month written any common way is read as that month (Apr-27, May-2027, 2027-05)', () => {
  const y = String(mayY); const yy = y.slice(2);
  for (const [text, want] of [[`Apr-${yy}`, `April ${y}`], [`May-${y}`, `May ${y}`], [`May '${yy}`, `May ${y}`], [`${y}-05`, `May ${y}`], [`${y}/06/01`, `June ${y}`], [`June ${y} - Term 3`, `June ${y}`], [`May ${y}`, `May ${y}`]]) {
    assert.ok(may.startsWith(text), `${text} starts the April/May season`);
    assert.strictEqual(IW.startName(text), want, text);
  }
  assert.strictEqual(may.startsWith(`May ${mayY + 1}`), false, 'another year is not this season');
  assert.strictEqual(may.startsWith(`Apr-${String(mayY + 1).slice(2)}`), false, 'nor in two figures');
  assert.strictEqual(IW.startName('Spring intake'), 'Spring intake', 'anything else stays as written');
});

const R2U = (courses, periods) => ({ entryRequirements: [], languageTests: [], feeStructures: [], scholarships: [], englishProficiency: [], intakePeriods: periods, courses });
const C = (name, intakeName) => ({ name, courseLevelName: 'Postgraduate', intakeName, cityName: 'London' });

test('Route2Uni: every intake is read, the open one and the others together, each course once', () => {
  const active = R2U([C('MSc A', first.starts[0])], [{ intakeName: first.starts[0], deadlineInfo: 'Apply by the first date' }]);
  const all = R2U([C('MSc A', first.starts[0]), C('MSc A', `${may.names[1].slice(0, 3)}-${String(mayY).slice(2)}`), C('MSc B', may.starts[1])],
    [{ intakeName: first.starts[0], deadlineInfo: 'Apply by the first date' }, { intakeName: may.starts[1], deadlineInfo: 'Apply by the May date' }]);
  const joined = R.joinRoute2Uni(active, all);
  assert.strictEqual(joined.courses.length, 3, 'MSc A of the first season is not doubled');
  const d = R.fromRoute2Uni(joined);
  const a = d.courses.find((c) => c.name === 'MSc A');
  assert.strictEqual(a.start, `${first.starts[0]}, ${may.starts[1]}`, 'one course, both seasons, months written in full');
  assert.ok(d.courses.some((c) => c.name === 'MSc B' && c.start === may.starts[1]));
  assert.ok(d.deadlines.includes(`${may.starts[1]}: Apply by the May date`), 'the May date is headed by its month');
  assert.deepStrictEqual(R.joinRoute2Uni(active, null), active, 'a second answer that fails leaves the reading as it was');
});

test('a season the main partner lists nothing for is filled from another partner; nothing the page has changes', () => {
  const base = { levels: [], courses: [{ name: 'MSc Business', level: 'Postgraduate', start: first.starts[0], deadline: '1 Dec 2026', fee: '£15,000 a year' }], deadlines: ['Application deadline - 27 November 2026'] };
  const extra = { levels: [], courses: [
    { name: 'Master of Science in Business', level: 'Postgraduate', start: `${first.starts[0]}, ${may.starts[1]}`, deadline: '1 Dec 2026', fee: '£16,000 a year' },
    { name: 'MSc Data Science', level: 'Postgraduate', start: may.starts[1], deadline: `30 Apr ${mayY}`, fee: '£17,000 a year' },
    { name: 'MSc Only January', level: 'Postgraduate', start: first.starts[0] },
  ], deadlines: [`${first.label}: Apply by 1 Dec 2026 (most courses)`, `${may.label}: Apply by 30 Apr ${mayY} (most courses)`] };
  const out = R.fillIn(base, extra);
  const biz = out.courses.find((c) => c.name === 'MSc Business');
  assert.strictEqual(biz.start, `${first.starts[0]}, ${may.starts[1]}`, 'the same course gains the May start');
  assert.strictEqual(biz.fee, '£15,000 a year', 'its own figures stay');
  assert.ok(out.courses.some((c) => c.name === 'MSc Data Science' && c.start === may.starts[1] && c.deadline === `30 Apr ${mayY}`), 'a May course comes with its date');
  assert.ok(!out.courses.some((c) => c.name === 'MSc Only January'), 'a season the page has is never filled from another partner');
  assert.deepStrictEqual(out.deadlines, ['Application deadline - 27 November 2026', `${may.label}: Apply by 30 Apr ${mayY} (most courses)`]);
  // A page that already lists that season is left as it was.
  const full = { ...base, courses: [...base.courses, { name: 'MSc Late', level: 'Postgraduate', start: may.starts[0] }] };
  assert.strictEqual(R.fillIn(full, extra).courses.length, 2);
});

test('the Thursday refresh reads Route2Uni with every intake, and the page gets its April/May courses', async (t) => {
  const dir = tempDir('sr360-unis-may-', t);
  const facts = createFacts(dir);
  const page = facts.refreshable().find((p) => p.source.partner === 'Real Dreams');
  assert.ok(page, 'a Real Dreams page in the starter list');
  facts.refreshable = () => [{ ...page, courseList: [] }];
  const b2b = { all: () => [{ name: 'Real Dreams', applyUser: 'made-up@example.org', applyPassword: 'made-up' }] };
  const asked = [];
  const fetchImpl = async (url) => {
    asked.push(url);
    if (/auth\/login/.test(url)) return new Response(JSON.stringify({ token: 't', type: 'Bearer' }), { status: 200 });
    const active = /activeIntake=true/.test(url);
    const body = active ? R2U([C('MSc Made Up Studies', first.starts[0])], [{ intakeName: first.starts[0], deadlineInfo: 'Application deadline - 27 November 2026' }])
      : R2U([C('MSc Made Up Studies', first.starts[0]), C('MSc Made Up Studies', may.starts[1]), C('MSc Summer Studies', may.starts[2])], [{ intakeName: may.starts[1], deadlineInfo: `Application deadline - 31 March ${mayY}` }]);
    return new Response(JSON.stringify({ data: body }), { status: 200 });
  };
  const pr = R.createPartnerRefresh({ dir, facts, b2b, fetchImpl, record: () => {} });
  const out = await pr.run('test');
  assert.strictEqual(out.read, 1);
  assert.ok(asked.some((u) => /activeIntake=true/.test(u)) && asked.some((u) => /activeIntake=false/.test(u)), 'both readings asked');
  const P = facts.get(page.id).profile;
  assert.ok(P.courses.some((c) => c.name === 'MSc Summer Studies' && c.start === may.starts[2]));
  assert.ok(P.deadlines.some((l) => l.startsWith(`${may.starts[1]}:`)));
  const list = facts.list('', may).filter((u) => u.courseCount > 0).map((u) => u.id);
  assert.ok(list.includes(page.id), 'the university is counted for April/May');
});

test("a course of January and April shows April/May's own date on the April/May page, never January's (closed)", () => {
  const c = { name: 'PhD Art', start: `${first.starts[0]}, ${may.starts[0]}`, deadline: '3 Nov 2026' };
  assert.strictEqual(FP.deadlineFor(c, [may]), '', "January's date is not April's");
  assert.strictEqual(FP.deadlineFor(c, [first]), '3 Nov 2026', "it stays January's");
  assert.strictEqual(FP.deadlineFor({ name: 'MSc', start: may.starts[0], deadline: `31 Mar ${mayY}` }, [may]), `31 Mar ${mayY}`, 'a course of April alone keeps its date');
});

test('Navitas: the toolkit\'s Intake column gives the college its April/May intake (no course list is guessed)', () => {
  assert.deepStrictEqual(N.laterIntakes('Jan/May/Sept', 'January 2031'), [{ name: 'May 2031', deadline: '', deadlines: '', courses: '' }]);
  assert.deepStrictEqual(N.laterIntakes('Jan/June/Oct', '').map((i) => i.name), [`June ${may.year}`]);
  assert.deepStrictEqual(N.laterIntakes('Jan/Sept', 'January 2031'), []);
});

// A data folder shaped like live's fact-file: a partner page with January only, one with April/May courses and no date for them, a
// university whose own page names April 2027 with no course list, and a Navitas college with its May intake.
function liveShaped(dir) {
  const PARTNERS = JSON.parse(read('student-details/fact-seed-partners.json'));
  const { STARTER_UNIVERSITIES } = require('../student-details/facts');
  const id = (n) => String(n).padStart(12, 'a');
  const profile = (courses, deadlines) => ({ own: false, source: { partner: 'Adventus', adv: [{ id: 1 }] }, intake: '', levels: [], courses, deadlines, photos: [], keyPoints: [] });
  const universities = [
    { id: id(1), name: 'Made Up January University', city: 'London', intakes: [], profile: profile([{ name: 'MSc A', level: 'Postgraduate', start: first.starts[0], deadline: '' }], []) },
    { id: id(2), name: 'Made Up May University', city: 'Leeds', intakes: [], profile: profile([{ name: 'MSc B', level: 'Postgraduate', start: `${first.starts[0]}, ${may.starts[1]}`, deadline: '1 Dec 2026' }, { name: 'MSc C', level: 'Postgraduate', start: may.starts[2], deadline: '' }], [`${first.label}: Apply by 1 Dec 2026 (most courses)`]) },
    { id: id(3), name: 'Made Up Own University', city: 'York', courses: '', intakes: [{ id: id(30), name: may.starts[0], deadline: '', courses: '' }, { id: id(31), name: sep.starts[0], deadline: '', courses: '' }] },
    { id: id(4), name: 'Made Up International College', city: 'Bath', courses: '', source: { navitas: { at: new Date().toISOString() } }, intakes: [{ id: id(40), name: first.starts[0], deadline: '', courses: '## International Foundation Year\n- Business' }, ...N.laterIntakes('Jan/May/Sept', first.starts[0].replace(/^\w+/, 'January')).map((i, k) => ({ id: id(41 + k), ...i }))] },
  ].map((u) => ({ overview: '', programs: [], process: [], updatedAt: new Date().toISOString(), updatedBy: 'test', ...u }));
  fs.writeFileSync(path.join(dir, 'fact-file.json'), JSON.stringify({ universities, starterAdded: STARTER_UNIVERSITIES, oiegApplied: true, partnersApplied: PARTNERS.version, removedOnce: ['bnu-2026-11-20'] }));
}

test('the counts of the intake question, from a folder shaped like live: courses, open with no date, and pages that name the intake', (t) => {
  const dir = tempDir('sr360-unis-may-', t);
  liveShaped(dir);
  const facts = createFacts(dir);
  const tile = facts.intakes().find((x) => x.code === may.code);
  assert.strictEqual(tile.universities, 1, 'one university with April/May courses');
  assert.strictEqual(tile.open, 1, 'a university with no date for the season is open, not closed');
  assert.strictEqual(tile.named, 2, 'two more name an April/May start month with no course list (the own page and the Navitas college)');
  const shown = facts.list('', may);
  const mayUni = shown.find((u) => u.name === 'Made Up May University');
  assert.strictEqual(mayUni.courseCount, 2, 'both its April/May courses, January\'s date not counted against them');
  assert.strictEqual(mayUni.closed, false);
  assert.deepStrictEqual(shown.find((u) => u.name === 'Made Up Own University').intakes, [may.starts[0]]);
  assert.deepStrictEqual(shown.find((u) => u.name === 'Made Up International College').intakes, [`May ${may.year}`]);
  assert.ok(!shown.find((u) => u.name === 'Made Up January University').courseCount, 'January only: nothing for April/May');
});

test('the Universities page shows the pages that name the intake, and "Open" where no deadline is given', () => {
  const src = read('student-details/universities-page.js');
  assert.match(src, /const hasCourses = \(u\) => !season \|\| u\.courseCount > 0 \|\| namesIntake\(u\)/);
  assert.match(src, /course list not given: see the university's website/);
  assert.match(src, /'Open · no deadline given'/);
  assert.doesNotMatch(src, /'No open deadline'/);
  assert.match(read('student-details/intake-choice.js'), /more take\$\{x\.named === 1 \? 's' : ''\} students \(no course list\)/);
});

test('Read now on Data readings for Admin, asked first, and Activity says who started it', () => {
  const line = read('student-details/readings-line.js');
  // One button for each reading that can be read at once (the partners, and the Navitas toolkit since the intake work of 11 Dec 2026).
  assert.match(line, /partners: \{ path: '\/api\/readings\/partners\/run'/);
  assert.match(line, /if \(RUN && r\.state !== 'off'\)/);
  assert.match(line, /failing \? 'Try again now' : 'Read now'/);
  assert.match(line, /confirmText: failing \? 'Try again now' : 'Read now'/);
  const server = read('student-details/server.js');
  assert.match(server, /Started the partner reading now/);
});

test('a course page that is gone: the sitemap is read again and Admin can keep the new address', async (t) => {
  const dir = tempDir('sr360-unis-may-', t);
  const uni = { id: 'abcdefabcdef', name: 'York St John University', website: 'https://www.yorksj.ac.uk' };
  const sitemap = `<urlset><url><loc>https://www.yorksj.ac.uk/courses/postgraduate/business--management/msc-marketing/</loc></url>
    <url><loc>https://www.yorksj.ac.uk/courses/postgraduate/business-and-management/marketing-msc/</loc></url>
    <url><loc>https://www.yorksj.ac.uk/news/marketing-award/</loc></url></urlset>`;
  const fetchImpl = async (url) => (/sitemap\.xml$/.test(url) ? new Response(sitemap, { status: 200 }) : new Response('', { status: 404 }));
  const links = {};
  const courseLinks = { all: () => links, rememberMany: () => 0, remember: (u, c, l) => { links[`${u}|${c.toLowerCase()}`] = l; return true; } };
  const sm = createCourseSitemaps({ dir, facts: { all: () => [uni] }, courseLinks, fetchImpl, pause: 0 });
  const dead = 'https://www.yorksj.ac.uk/courses/postgraduate/business--management/msc-marketing/';
  const found = await sm.findFor(uni, 'MSc Marketing (York)', dead);
  assert.strictEqual(found.link, 'https://www.yorksj.ac.uk/courses/postgraduate/business-and-management/marketing-msc/', 'the new address, never the dead one');
  const key = `${uni.id}|msc marketing (york)`;
  fs.writeFileSync(path.join(dir, 'course-watch.json'), JSON.stringify({ lastRun: '', checks: { [key]: { university: uni.name, course: 'MSc Marketing (York)', link: dead, status: 'inactive', confirmed: false, note: 'The page is gone (the website answered 404).', checkedAt: new Date().toISOString() } } }));
  const cw = createCourseWatch({ dir, getIndex: () => [], facts: { all: () => [uni] }, finder: null, courseLinks });
  assert.strictEqual(cw.warnings().length, 1);
  assert.ok(cw.relink(key, found.link));
  assert.strictEqual(cw.warnings().length, 0, 'the warning goes');
  const kept = JSON.parse(fs.readFileSync(path.join(dir, 'course-watch.json'), 'utf8')).checks[key];
  assert.strictEqual(kept.link, found.link);
  assert.strictEqual(kept.was.link, dead, 'the old address is kept beside it');
  const server = read('student-details/server.js');
  assert.match(server, /'\/api\/course-watch\/find'[\s\S]{0,120}hasAdminRights/);
  assert.match(server, /'\/api\/course-watch\/relink'[\s\S]{0,700}body\.confirmed !== true/);
  assert.match(read('student-details/university-page.js'), /'Find the new page'/);
});
