// Version 1.6, fix round 2 of the review of task D (findings F1 to F7). Each test is one finding: after a merge the Navitas toolkit
// only fills the kept team page's gaps, the scholarship of an "IFP or IY1" degree is the scholarship's own amount, the course levels
// read a "Postgraduate Diploma", nursing Masters and "Foundations" rightly, a merge keeps the course page checks, the Data readings
// answer for a team without Admin's rights, and a toolkit page says where it is read from. Made-up universities and figures only
// (written by Claude for these tests).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Levels = require('../student-details/levels');
const FP = require('../student-details/fact-present');
const NT = require('../student-details/navitas-toolkit');
const { createFacts, clean } = require('../student-details/facts');
const { createCourseWatch } = require('../student-details/course-watch');
const { createCourseSitemaps } = require('../student-details/course-sitemap');
const { tempDir } = require('./helpers/temp-dir');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// The team's page of a made-up college (added first, with its own text and figures) and the toolkit's own page of it.
function teamAndToolkit() {
  const dir = tempDir('fix2-merge-');
  const facts = createFacts(dir);
  facts.all();
  const file = path.join(dir, 'fact-file.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.universities.unshift({ ...clean({ name: 'Riverford International College', overview: 'Written by the team.', courses: 'Team course list', notes: 'Team note', city: 'Riverford',
    programs: [{ name: 'Foundation', tuition: '£14,000', scholarship: 'Team scholarship £3,000' }], intakes: [{ name: 'January 2027', deadline: '1 December 2026', courses: '' }] }),
  id: 'aaaaaaaaaaaa', updatedAt: '2026-01-01T00:00:00Z', updatedBy: 'Admin' });
  data.universities.push({ ...clean({ name: 'Riverford University International College (RUIC)', overview: 'From the toolkit.', city: 'Riverford', programs: [{ name: 'Foundation', tuition: '15000 GBP' }] }),
    id: 'bbbbbbbbbbbb', updatedAt: '2026-02-01T00:00:00Z', updatedBy: 'Navitas toolkit (automatic)', source: { navitas: { at: '2026-02-01T00:00:00Z' } } });
  fs.writeFileSync(file, JSON.stringify(data));
  return { dir, facts };
}
const sheet = (name) => ({ name, overview: 'Sheet overview.', city: 'Riverford', website: '', location: 'Sheet location', interview: 'Sheet interview tips',
  programs: [{ name: 'Foundation', tuition: '16000 GBP', scholarship: 'All Foundation courses: 2,000 GBP' }, { name: 'Pre-Master', tuition: '17000 GBP', scholarship: '' }],
  entryRequirements: '', languageTests: '', courses: 'Sheet courses', notes: 'Sheet notes', process: [], rules: [],
  intakes: [{ name: 'January 2027', deadline: '15 November 2026', courses: 'Sheet January courses' }, { name: 'September 2027', deadline: '1 July 2027', courses: 'Sheet September courses' }] });

test('F1: after a merge the toolkit only fills the kept team page\'s gaps; its text, courses and figures survive', () => {
  const { facts } = teamAndToolkit();
  facts.merge('aaaaaaaaaaaa', 'bbbbbbbbbbbb', 'Admin');
  const r = NT.syncToolkit(facts, { pages: [sheet('Riverford University International College (RUIC)')], fetchedAt: '2026-12-07T00:00:00Z' }, { clean });
  assert.deepStrictEqual([r.updated, r.added, r.refused], [1, 0, []]);
  const k = facts.get('aaaaaaaaaaaa');
  assert.strictEqual(k.name, 'Riverford International College', 'never renamed');
  assert.deepStrictEqual([k.overview, k.courses, k.notes], ['Written by the team.', 'Team course list', 'Team note'], 'the team\'s text stays');
  const fdn = k.programs.find((p) => p.name === 'Foundation');
  assert.deepStrictEqual([fdn.tuition, fdn.scholarship], ['£14,000', 'Team scholarship £3,000'], 'the team\'s programme figures stay');
  assert.ok(k.programs.some((p) => p.name === 'Pre-Master' && /17,?000/.test(p.tuition)), 'a programme the page did not have is added');
  assert.deepStrictEqual([k.location, k.interview], ['Sheet location', 'Sheet interview tips'], 'empty places are filled');
  const jan = k.intakes.find((i) => i.name === 'January 2027');
  assert.strictEqual(jan.courses, 'Sheet January courses', 'an intake\'s empty courses are filled');
  assert.strictEqual(jan.deadline, '15 November 2026', 'the intake\'s date is read as every reading reads it (not corrected by the team)');
  assert.ok(k.intakes.some((i) => i.name === 'September 2027' && i.courses === 'Sheet September courses'), 'a new intake is added');
  assert.strictEqual(k.updatedBy, 'Navitas toolkit (automatic)');
  // A date the team corrected stays, and a second reading changes nothing.
  const again = NT.syncToolkit(facts, { pages: [sheet('Riverford University International College (RUIC)')], fetchedAt: '2026-12-10T00:00:00Z' }, { clean });
  assert.strictEqual(again.unchanged, 1);
});

test('F1: a date the team corrected on a kept page stays; the toolkit\'s own page is written as before', () => {
  const { facts, dir } = teamAndToolkit();
  facts.merge('aaaaaaaaaaaa', 'bbbbbbbbbbbb', 'Admin');
  const file = path.join(dir, 'fact-file.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const page = data.universities.find((u) => u.id === 'aaaaaaaaaaaa');
  page.intakes[0] = { ...page.intakes[0], deadline: '20 November 2026', editedBy: 'Admin', editedAt: '2026-11-01T00:00:00Z' };
  fs.writeFileSync(file, JSON.stringify(data));
  NT.syncToolkit(facts, { pages: [sheet('Riverford University International College (RUIC)')], fetchedAt: '2026-12-07T00:00:00Z' }, { clean });
  assert.strictEqual(facts.get('aaaaaaaaaaaa').intakes.find((i) => i.name === 'January 2027').deadline, '20 November 2026');

  // With no merge, the toolkit's own page takes the sheet as before (nobody edits it by hand, the owner, 17 Nov 2026).
  const two = teamAndToolkit();
  NT.syncToolkit(two.facts, { pages: [sheet('Riverford University International College (RUIC)')], fetchedAt: '2026-12-07T00:00:00Z' }, { clean });
  const own = two.facts.get('bbbbbbbbbbbb');
  assert.deepStrictEqual([own.overview, own.courses], ['Sheet overview.', 'Sheet courses']);
  assert.strictEqual(two.facts.get('aaaaaaaaaaaa').overview, 'Written by the team.', 'the other page is left alone');

  // The Merge window says which of the two happens.
  const line = read('student-details/readings-line.js');
  assert.match(line, /it only fills what "\$\{pair\.keep\.name\}" leaves empty/);
  assert.match(line, /its readings keep writing the figures, courses and dates of "\$\{pair\.keep\.name\}", as before/);
  assert.doesNotMatch(line, /it writes its figures, courses and dates into/);
});

test('F2: the scholarship of an "IFP or IY1" degree is the scholarship\'s own amount, never the fee left to pay', () => {
  const card = (ifp, iy1) => FP.plainMoney(FP.levelCard([{ level: Levels.IFP, tuition: 'Starts from 15500* GBP', scholarship: ifp }, { level: Levels.IY1, tuition: 'Starts from 15500* GBP', scholarship: iy1 }], Levels.EITHER).scholarship);
  // "Net Tuition Fee after scholarship": no scholarship amount, so the line is written in full (shortened on the row, whole on hover).
  const net = card('Foundation in Business | Law: Net Tuition Fee after scholarship: £14,000', 'International Year One (IY1) | Business: Net Tuition Fee after scholarship: £14,950');
  assert.doesNotMatch(net, /^IFP £14,000|IY1 £14,950/);
  assert.match(net, /^IFP: Foundation in Business \| Law: Net Tuition Fee after scholarship: £14,000 · IY1: /);
  // "3,000 discount (Fees after schl: 13000)" is £3,000; the fee after it is never taken.
  assert.strictEqual(card('All Foundation courses: 3,000 discount (Fees after schl: 13000)\nProgression scholarship: 1000', 'All IY1/3 years courses: 2,200 discount (Fess after schl.: £14,000)'), 'IFP £3,000 · IY1 £2,200');
  // "Up to" is kept; the same amount on both routes is written once.
  assert.strictEqual(card('UP To 2000 GBP for UG\n2000 GBP Progression Scholarship for UG (per each years)', 'UP To 2000 GBP for UG'), 'Up to £2,000');
  assert.strictEqual(card('Up to 2,500 GBP for UG', '1500 GBP for UG'), 'IFP Up to £2,500 · IY1 £1,500');
  assert.strictEqual(card('All Foundation courses: 2,000 GBP', 'All IY1 courses: 1,500 GBP'), 'IFP £2,000 · IY1 £1,500', 'fix round 1 stays');
  [['Scholarship of up to £4,000', 'Up to £4,000'], ['Tuition £16,000, scholarship £2,000', '£2,000'], ['£500 off for early payment', '£500'], ['Progression scholarship: 1000', '£1,000'],
    ['First Year - Non-Business: 1,500 (Fess after schl.: £14,000)', ''], ['Up to 20% scholarship', 'Up to 20%'], ['3 years', '']]
    .forEach(([line, want]) => assert.strictEqual(FP.scholarshipAmount(line), want, line));
  // The page, the course search and Shortlist all read it through plainMoney; a course row shows a level's scholarship by its amount and
  // never strips a "fee after" label down to the fee.
  const rows = read('student-details/course-rows.js');
  assert.match(rows, /const amount = \/\^\(\?:IFP\|IY1\)\\b\/\.test\(sch\) \? '' : F\.scholarshipAmount\(sch\);/);
  assert.match(rows, /!\/\\b\(\?:after\|net\|fees\?\)\\b\|\^\(\?:IFP\|IY1\)\\b\/i\.test\(label\[1\]\)/);
  // The row itself, in a small stand-in for the page's elements (as test/version-1-6-universities-fix2.test.js).
  class Node0 {
    constructor(tag) { this.tag = tag; this.children = []; this.className = ''; this.textContent = ''; this.title = ''; this.dataset = {}; this.attrs = {}; this.classList = { add: (c) => { this.className += ` ${c}`; } }; }
    append(...k) { this.children.push(...k); }
    setAttribute(k, v) { this.attrs[k] = v; }
  }
  const sandbox = { window: { FactPresent: FP }, document: { createElement: (t) => new Node0(t) }, Node: Node0 };
  require('node:vm').runInNewContext(rows, sandbox);
  const schOf = (scholarship, scholarshipFull = '') => sandbox.window.CourseRows.row({ name: 'BSc Made-up Studies', fee: '£15,500', scholarship, scholarshipFull }).children.find((c) => c.className === 'cr-c cr-sch');
  const netRow = schOf(net);
  assert.ok(!/£14/.test(netRow.textContent), `the net fee is not shown as the scholarship: ${netRow.textContent}`);
  assert.strictEqual(netRow.title, net, 'the whole on hover');
  assert.strictEqual(schOf('IFP: Net Tuition Fee after scholarship: £14,000\nIFP: x').textContent.startsWith('£14'), false);
  assert.strictEqual(schOf('Net Tuition Fee after scholarship: £14,000').textContent, 'Net Tuition Fee after schola...', 'never stripped down to the fee');
  assert.strictEqual(schOf('All Foundation courses: 3,000 discount (Fees after schl: 13000)').textContent, '£3,000', 'a level\'s scholarship by its amount, not cut');
  assert.strictEqual(schOf('IFP £3,000 · IY1 £2,200').textContent, 'IFP £3,000 · IY1 £2,200');
  assert.match(read('student-details/university-page.js'), /const sch = P\.plainMoney\(c\.scholarship \|\| L\.scholarship\);/);
  // A level card's scholarship figure is its own amount too (it showed "£14,000", the fee after it, as the IY1's scholarship).
  const page = read('student-details/university-page.js');
  assert.match(page, /const got = String\(v \|\| ''\)\.split\('\\n'\)\.map\(P\.scholarshipAmount\)\.filter\(Boolean\);/);
  assert.match(page, /const own = k === 'Scholarship' \? schFigure\(v\) : '';/);
  assert.match(read('student-details/universities-page.js'), /const sch = P\.plainMoney\(co\.scholarship\);/);
});

test('F3: a Postgraduate Diploma, nursing Masters, "Foundations" and "with Foundation Year" are read at their level', () => {
  const cases = [
    ['Postgraduate Diploma in Management', 'Postgraduate', 'Postgraduate'],
    ['Post Graduate Diploma in Law', 'Postgraduate', 'Postgraduate'],
    ['Post-Graduate Diploma - Law', 'Postgraduate', 'Postgraduate'],
    ['Graduate Diploma in Business', Levels.PM, 'Pre-Masters'],
    ['Graduate Diploma in Law', 'Postgraduate', 'Postgraduate'],
    ['MSc Nursing', 'Postgraduate', 'Postgraduate'],
    ['MSc Nursing (Adult)', 'Postgraduate', 'Postgraduate'],
    ['Master of Science in Nursing', 'Postgraduate', 'Postgraduate'],
    ['PG Diploma Nursing', 'Postgraduate', 'Postgraduate'],
    ['PhD Nursing', 'PhD', 'Masters by Research or PhD'],
    ['BSc Nursing', 'Undergraduate', 'Undergraduate'],
    ['Nursing Studies', 'Undergraduate', 'Undergraduate'],
    ['MSc Foundations in Clinical Psychology', 'Postgraduate', 'Postgraduate'],
    ['Master of Science - Foundations of Clinical Psychology', 'Postgraduate', 'Postgraduate'],
    ['Business with Foundation Year', 'Undergraduate', 'Undergraduate'],
    ['BA (Hons) Business with Foundation Year', 'Undergraduate', 'Undergraduate'],
    ['BSc (Hons) Economics with International Foundation Programme', Levels.IFP, 'Foundation'],
    ['International Foundation Programme', Levels.IFP, 'Foundation'],
    ['International Year One in Business', Levels.IY1, 'International Year 1'],
    ['Pre-Masters Programme', Levels.PM, 'Pre-Masters'],
    ['MSci Physics with Integrated Master\'s', 'Undergraduate', 'Undergraduate'],
  ];
  cases.forEach(([name, level, card]) => {
    assert.strictEqual(Levels.levelOf(name), level, `levelOf ${name}`);
    assert.strictEqual(Levels.cardLevelOf(name), card, `cardLevelOf ${name}`);
  });
  assert.ok(!Levels.isProgramme('Postgraduate Diploma in Management') && !Levels.isProgramme('MSc Foundations in Clinical Psychology'));
  // On a pathway college's page an "MSc Foundations ..." is a Masters reached through the Pre-Masters, not a foundation.
  assert.strictEqual(Levels.pathwayLevel('', 'MSc Foundations in Clinical Psychology'), Levels.PM);
  // No lookbehind (older Safari cannot read it, and levels.js runs in the browser).
  assert.doesNotMatch(read('student-details/levels.js'), /\(\?<[!=]/);
});

test('F4: a merge keeps the course page checks and the sitemap reading of the removed page for the page kept', () => {
  const dir = tempDir('fix2-watch-');
  const gone = 'bbbbbbbbbbbb'; const kept = 'aaaaaaaaaaaa';
  fs.writeFileSync(path.join(dir, 'course-watch.json'), JSON.stringify({ lastRun: '', checks: {
    [`${gone}|bsc made-up studies`]: { status: 'changed', confirmed: false, note: 'Fees written on the page were £15,000 and are now £16,000.', course: 'BSc Made-up Studies', checkedAt: '2026-12-01T00:00:00Z' },
    [`${gone}|msc sample science`]: { status: 'active', confirmed: false, note: 'old', course: 'MSc Sample Science', checkedAt: '2026-12-01T00:00:00Z' },
    [`${kept}|msc sample science`]: { status: 'inactive', confirmed: false, note: 'kept', course: 'MSc Sample Science', checkedAt: '2026-12-02T00:00:00Z' },
  } }));
  const watch = createCourseWatch({ dir, getIndex: () => [], facts: { all: () => [] }, finder: null, courseLinks: null, fetchFn: null });
  assert.strictEqual(watch.moveUniversity(gone, kept), 2);
  const w = watch.warnings(kept);
  assert.deepStrictEqual(w.map((x) => [x.key, x.status, x.note]).sort(), [[`${kept}|bsc made-up studies`, 'changed', 'Fees written on the page were £15,000 and are now £16,000.'], [`${kept}|msc sample science`, 'inactive', 'kept']], 'the warning moved; the kept page\'s own check is never replaced');
  assert.deepStrictEqual(watch.warnings(gone), [], 'nothing left under the removed id');
  assert.strictEqual(watch.moveUniversity(gone, kept), 0);

  const sm = createCourseSitemaps({ dir, facts: { all: () => [] }, courseLinks: null });
  fs.writeFileSync(path.join(dir, 'course-sitemaps.json'), JSON.stringify({ runs: [], universities: {
    [gone]: { name: 'Gone', at: '2026-12-01T00:00:00Z', missing: ['BSc Made-up Studies', 'MSc Sample Science'], error: '' },
    [kept]: { name: 'Kept', at: '2026-12-02T00:00:00Z', missing: ['msc sample science', 'BA Other'], error: '' },
  } }));
  assert.strictEqual(sm.moveUniversity(gone, kept), true);
  assert.deepStrictEqual([...sm.missingFor(kept).courses].sort(), ['ba other', 'bsc made-up studies', 'msc sample science']);
  assert.strictEqual(sm.missingFor(gone), null);
  const only = tempDir('fix2-sm-');
  const sm2 = createCourseSitemaps({ dir: only, facts: { all: () => [] }, courseLinks: null });
  fs.writeFileSync(path.join(only, 'course-sitemaps.json'), JSON.stringify({ runs: [], universities: { [gone]: { name: 'Gone', at: '2026-12-01T00:00:00Z', missing: ['BSc Made-up Studies'], error: '' } } }));
  sm2.moveUniversity(gone, kept);
  assert.deepStrictEqual([...sm2.missingFor(kept).courses], ['bsc made-up studies'], 'a kept page with no reading of its own takes the removed page\'s');

  // The server's Merge moves both, beside the course links.
  const server = read('student-details/server.js');
  const merge = server.slice(server.indexOf("urlPath === '/api/facts/merge'"), server.indexOf("urlPath.endsWith('/deadlines')) return sendJSON(res, 405"));
  assert.match(merge, /courseWatch\.moveUniversity\(goneId, keptId\);\n {4}courseSitemaps\.moveUniversity\(goneId, keptId\);/);
});

test('F6: Data readings answer an account without Admin\'s rights with nothing to show, not a refusal', () => {
  const server = read('student-details/server.js');
  assert.match(server, /if \(urlPath === '\/api\/readings' && req\.method === 'GET'\) \{[\s\S]{0,400}if \(!hasAdminRights\(req\.user\)\) return sendJSON\(res, 200, \{ readings: null \}\);/);
  assert.match(read('student-details/readings-line.js'), /if \(!data \|\| !Array\.isArray\(data\.readings\)\) return;/, 'the page draws no line for it');
});

test('F7: a page read by the Navitas toolkit says so in its Sources line, and is never compared', () => {
  const kit = { id: 'k', name: 'Riverford International College', source: { navitas: { at: '2026-12-04T02:00:00Z' } }, profile: { own: true } };
  assert.deepStrictEqual(FP.sources(kit), [{ partner: 'Navitas toolkit', at: '2026-12-04T02:00:00Z', main: true, readable: true, toolkit: true }]);
  assert.deepStrictEqual(FP.sources({ ...kit, profile: undefined }).map((x) => x.partner), ['Navitas toolkit']);
  assert.deepStrictEqual(FP.sources({ name: 'Lakeside University', profile: { own: true } }), [], 'a page with no reading has no line');
  // A partner's page that also has the toolkit's reading (after a merge): the partners first, the toolkit last, and only the partners
  // in "Partners differ".
  const both = { name: 'Riverford International College', source: { navitas: { at: '2026-12-04T02:00:00Z' } },
    profile: { own: false, source: { partner: 'Real Dreams' }, others: [{ partner: 'Adventus' }], readAt: '2026-12-04T00:00:00Z',
      readings: { 'Real Dreams': { at: '2026-12-04T00:00:00Z', levels: [{ level: 'Undergraduate', tuition: '£15,000' }] }, Adventus: { at: '2026-12-01T00:00:00Z', levels: [{ level: 'Undergraduate', tuition: '£16,000' }] } } } };
  assert.deepStrictEqual(FP.sources(both).map((x) => [x.partner, x.main]), [['Real Dreams', true], ['Adventus', false], ['Navitas toolkit', false]]);
  assert.deepStrictEqual(FP.differences(both).levels.Undergraduate.tuition.map((x) => x.partner), ['Real Dreams', 'Adventus']);
  assert.match(read('student-details/university-page.js'), /sources\[0\]\.toolkit \? 'Read by itself from the Navitas toolkit sheet, on Mondays and Thursdays\.'/);
});
