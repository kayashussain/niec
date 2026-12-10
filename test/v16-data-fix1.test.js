// Version 1.6, fix round 1 of the review of task D (pathway colleges, one name per university, the partners' readings compared). Each
// test is one finding of the review: a merge moves the students' references, the toolkit reading with two pages of one college, pounds
// written "15500* GBP", an "IFP or IY1" degree's two scholarships, London campuses, the short row of a pathway college, the money of the
// "Partners differ" note, and one reader of course levels. Made-up universities and figures only (written by Claude for these tests).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Names = require('../student-details/uni-names');
const Levels = require('../student-details/levels');
const FP = require('../student-details/fact-present');
const NT = require('../student-details/navitas-toolkit');
const R = require('../student-details/readings-health');
const { createFacts, clean } = require('../student-details/facts');
const { createCards } = require('../student-details/cards');
const { createMockGuidelines } = require('../student-details/mock-guidelines');
const { universityStudents } = require('../student-details/branch-insights');
const E = require('../student-details/eligibility');
const CI = require('../student-details/course-index');
const { tempDir } = require('./helpers/temp-dir');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// Two pages of one made-up college in a fresh Universities: the team's (added first) and the toolkit's own.
function twoPages() {
  const dir = tempDir('fix1-two-');
  const facts = createFacts(dir);
  facts.all();
  const file = path.join(dir, 'fact-file.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.universities.unshift({ ...clean({ name: 'Riverford International College', overview: 'Written by the team.', city: 'Riverford' }), id: 'aaaaaaaaaaaa', updatedAt: '2026-01-01T00:00:00Z', updatedBy: 'Admin' });
  data.universities.push({ ...clean({ name: 'Riverford University International College (RUIC)', overview: 'From the toolkit.', city: 'Riverford', programs: [{ name: 'Foundation', tuition: '15000 GBP' }] }), id: 'bbbbbbbbbbbb', updatedAt: '2026-02-01T00:00:00Z', updatedBy: 'Navitas toolkit (automatic)', source: { navitas: { at: '2026-02-01T00:00:00Z' } } });
  fs.writeFileSync(file, JSON.stringify(data));
  return { dir, facts };
}
const fresh = (overview) => ({ name: 'Riverford University International College (RUIC)', overview, city: 'Riverford', website: '', location: '', programs: [{ name: 'Foundation', tuition: '16000 GBP' }], entryRequirements: '', languageTests: '', courses: '', interview: '', notes: '', process: [], rules: [], intakes: [] });

test('finding 1: a merge moves the students\' options, application tasks and guideline files to the page kept', () => {
  const dir = tempDir('fix1-move-');
  const cards = createCards(dir);
  const row = 'r'.padEnd(12, '1');
  cards.addOption(row, { universityId: 'bbbbbbbbbbbb', university: 'University of Riverford', course: 'BSc Made-up Studies' }, 'Asha');
  cards.addOption(row, { universityId: 'cccccccccccc', university: 'Lakeside University', course: 'MSc Sample Science' }, 'Asha');
  cards.addTask(row, { team: 'application', text: 'Apply', tag: 'application', app: { university: 'University of Riverford', universityId: 'bbbbbbbbbbbb', course: 'BSc Made-up Studies' } }, 'Admin');
  const moved = cards.moveUniversity('bbbbbbbbbbbb', 'aaaaaaaaaaaa');
  assert.deepStrictEqual(moved, { options: 1, tasks: 1 });
  const card = createCards(dir).get(row);
  assert.deepStrictEqual(card.options.map((o) => o.universityId), ['aaaaaaaaaaaa', 'cccccccccccc']);
  assert.strictEqual(card.options[0].university, 'University of Riverford', 'the name saved on the option stays');
  assert.strictEqual(card.tasks[0].app.universityId, 'aaaaaaaaaaaa');
  assert.deepStrictEqual(cards.moveUniversity('bbbbbbbbbbbb', 'aaaaaaaaaaaa'), { options: 0, tasks: 0 }, 'nothing left to move');
  assert.deepStrictEqual(cards.moveUniversity('not an id', 'aaaaaaaaaaaa'), { options: 0, tasks: 0 });

  const g = createMockGuidelines(dir);
  const pdf = Buffer.from('%PDF-1.4 made-up');
  g.add({ university: 'University of Riverford', universityId: 'bbbbbbbbbbbb', kind: 'Interview questions', title: 'Q', name: 'q.pdf', bytes: pdf, by: 'Mock' });
  g.add({ university: 'University of Riverford', kind: 'Interview questions', title: 'Older', name: 'o.pdf', bytes: pdf, by: 'Mock' });
  assert.deepStrictEqual(g.moveUniversity('bbbbbbbbbbbb', 'aaaaaaaaaaaa', 'University of Riverford', 'Riverford University'), { files: 2 });
  assert.ok(g.list().every((f) => f.universityId === 'aaaaaaaaaaaa' && f.university === 'Riverford University'), 'listed under the page kept');

  // The server's Merge calls both, and every reader of a saved university id reads it through facts.resolve.
  const server = read('student-details/server.js');
  const merge = server.slice(server.indexOf("urlPath === '/api/facts/merge'"), server.indexOf("urlPath.endsWith('/deadlines')) return sendJSON(res, 405"));
  assert.match(merge, /cards\.moveUniversity\(goneId, keptId\)/);
  assert.match(merge, /mockGuidelines\.moveUniversity\(goneId, keptId/);
  const api = read('student-details/portal-api.js');
  assert.match(api, /const uniById = \(id\) => \{ const now = id && facts\.resolve \? facts\.resolve\(id\)/);
  assert.match(api, /function factsForOption\(o\) \{\n    const uni = uniById\(o\.universityId\);/);
  assert.match(api, /const uni = uniById\(text\(new URL\(req\.url, 'http:\/\/x'\)\.searchParams\.get\('university'\)\)\);/, '/api/fact-courses');
  assert.match(api, /universityStudents\([^\n]*facts && facts\.resolve\)/);
});

test('finding 1: the kept page lists the students of the removed page (an option saved before the merge)', () => {
  const { facts } = twoPages();
  facts.merge('aaaaaaaaaaaa', 'bbbbbbbbbbbb', 'Admin');
  const student = { id: 's1', name: 'Made-up Student', row: { 'APPLICATION STATUS': 'Application Stage' }, apps: [], card: { options: [{ id: 'o1', universityId: 'bbbbbbbbbbbb', university: 'Riverford University International College (RUIC)', course: 'Foundation' }] } };
  const out = universityStudents([student], facts.all(), facts.resolve);
  assert.deepStrictEqual(Object.keys(out), ['aaaaaaaaaaaa']);
  assert.strictEqual(out.aaaaaaaaaaaa.students[0].id, 's1');
  // A name written another way finds the page by the one name rule.
  const byName = universityStudents([{ ...student, card: { options: [] }, row: { 'APPLICATION STATUS': 'Inquiry', 'UNIVERSITY NAME': 'riverford international college' } }], facts.all());
  assert.deepStrictEqual(Object.keys(byName), ['aaaaaaaaaaaa']);
});

test('finding 2: with two pages of one college the toolkit writes its own page, and after a merge it keeps the kept page\'s name and other names', () => {
  const { facts } = twoPages();
  // The exact name wins over a page that is the same college written another way.
  assert.strictEqual(Names.find(facts.all(), 'Riverford University International College (RUIC)').id, 'bbbbbbbbbbbb');
  assert.strictEqual(Names.find(facts.all(), 'riverford international college').id, 'aaaaaaaaaaaa');
  const first = NT.syncToolkit(facts, { pages: [fresh('From the toolkit, read again.')], fetchedAt: '2026-12-04T00:00:00Z' }, { clean });
  assert.deepStrictEqual([first.updated, first.added, first.refused], [1, 0, []]);
  assert.strictEqual(facts.get('bbbbbbbbbbbb').overview, 'From the toolkit, read again.');
  assert.strictEqual(facts.get('aaaaaaaaaaaa').overview, 'Written by the team.', 'the other page is left alone');

  facts.merge('aaaaaaaaaaaa', 'bbbbbbbbbbbb', 'Admin');
  const next = NT.syncToolkit(facts, { pages: [fresh('Read after the merge.')], fetchedAt: '2026-12-07T00:00:00Z' }, { clean });
  // Fix round 2 (F1): nothing on the kept page is empty that the sheet fills, so nothing changes.
  assert.deepStrictEqual([next.updated, next.unchanged, next.added, next.refused], [0, 1, 0, []]);
  const kept = facts.get('aaaaaaaaaaaa');
  assert.strictEqual(kept.name, 'Riverford International College', 'never renamed');
  assert.deepStrictEqual(kept.aliases, ['Riverford University International College (RUIC)']);
  // Fix round 2 (F1): the kept page is the team's, so the reading only fills its empty places; the figure filled in by the merge stays.
  assert.ok(/16,?000/.test(kept.programs.find((p) => p.name === 'Foundation').tuition), 'the figure the merge filled in (the toolkit page\'s) stays');
  assert.strictEqual(kept.overview, 'Written by the team.');
  assert.strictEqual(facts.all().filter((u) => /Riverford/.test(u.name)).length, 1, 'no new page');
  const again = NT.syncToolkit(facts, { pages: [fresh('Read after the merge.')], fetchedAt: '2026-12-10T00:00:00Z' }, { clean });
  assert.strictEqual(again.unchanged, 1);
});

test('finding 2: a college the reading could not write is counted and told to Admin', () => {
  const dir = tempDir('fix1-refused-');
  const facts = createFacts(dir);
  facts.all();
  const file = path.join(dir, 'fact-file.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  // The toolkit's own page under the sheet's old name, and a team page that already holds the sheet's new name.
  data.universities.push({ ...clean({ name: 'Riverford College', city: 'Riverford' }), id: 'cccccccccccc', updatedAt: '2026-01-01T00:00:00Z', updatedBy: 'Admin' });
  data.universities.push({ ...clean({ name: 'Riverford International College (RIC)', city: 'Riverford' }), id: 'dddddddddddd', updatedAt: '2026-02-01T00:00:00Z', updatedBy: 'Navitas toolkit (automatic)', source: { navitas: { at: '2026-02-01T00:00:00Z' } } });
  fs.writeFileSync(file, JSON.stringify(data));
  const r = NT.syncToolkit({ ...facts, update: () => ({ error: 'Another university already has that name.' }) }, { pages: [{ ...fresh('x'), name: 'Riverford International College (RIC)' }], fetchedAt: '2026-12-04T00:00:00Z' }, { clean });
  assert.strictEqual(r.updated, 0);
  assert.deepStrictEqual(r.refused, [{ name: 'Riverford International College (RIC)', error: 'Another university already has that name.' }]);
  const told = R.fromNavitas({ colleges: 1, refused: r.refused }, 1);
  assert.strictEqual(told.ok, false);
  assert.match(told.text, /Riverford International College \(RIC\) could not be written/);
  assert.match(told.todo, /Possible duplicates/);
  assert.strictEqual(told.items[0].key, 'refused:riverford international college (ric)');
  assert.deepStrictEqual(R.fromNavitas({ colleges: 9, refused: [] }, 9), { ok: true });
  // The Merge window says what happens to a toolkit page before Admin decides.
  assert.match(read('student-details/readings-line.js'), /The Navitas toolkit reads this college/);
});

test('finding 3 and 10: pounds written the toolkit\'s and the partners\' ways are read and written one way', () => {
  const cases = [
    ['Starts from 15500* GBP', 'From £15,500'],
    ['All IY1 courses: 1,500 GBP', 'All IY1 courses: £1,500'],
    ['GBP 4,000', '£4,000'],
    ['17,520 - 21,430 GBP', '£17,520 to £21,430'],
    ['Fee Range From: 17950 £22,450', '£17,950 to £22,450'],
    ['Fee Ranges From £16,620\nTo £19,500', '£16,620 to £19,500'],
    ['£18,500 to £22,950', '£18,500 to £22,950'],
    ['Gross Fee £16,020', '£16,020'],
  ];
  cases.forEach(([given, want]) => assert.strictEqual(FP.plainMoney(given), want, given));
  assert.match(read('student-details/university-page.js'), /const s = P\.pounds\(t\);/, 'the page\'s amounts read GBP too ("Tuition from")');
  assert.match(read('student-details/universities.css'), /\.up-differ-at \{ white-space: nowrap; \}/);
});

test('finding 4: an "IFP or IY1" degree shows and stores both scholarships, short', () => {
  const levels = [{ level: Levels.IFP, tuition: 'Starts from 15500* GBP', scholarship: 'All Foundation courses: 2,000 GBP' }, { level: Levels.IY1, tuition: 'Starts from 15500* GBP', scholarship: 'All IY1 courses: 1,500 GBP' }];
  const card = FP.levelCard(levels, Levels.EITHER);
  assert.strictEqual(FP.plainMoney(card.scholarship), 'IFP £2,000 · IY1 £1,500');
  assert.strictEqual(FP.plainMoney(card.tuition), 'From £15,500');
});

test('finding 6: a London campus of a university is the university; a London in the name is kept', () => {
  [['University of Sunderland in London', 'University of Sunderland'], ['University of Cumbria in London', 'University of Cumbria'], ['University of Sunderland London Campus', 'University of Sunderland'],
    ['Brunel University London', 'Brunel University']].forEach(([a, b]) => assert.ok(Names.same(a, b), `${a} = ${b}`));
  [['University of West London', 'University of East London'], ['University of West London', 'University of London'], ['University College London', 'University College'],
    ['London Metropolitan University', 'Metropolitan University'], ['Ulster University London, Birmingham and Manchester (QA)', 'Ulster University'], ['University of Sunderland in London (QA)', 'University of Sunderland']]
    .forEach(([a, b]) => assert.ok(!Names.same(a, b), `${a} is not ${b}`));
  assert.deepStrictEqual(Names.duplicates(createFacts(tempDir('fix1-london-')).all()), [], 'no new duplicates among the starting pages');
});

test('finding 7 and 9: the IFP and IY1 cards count the "IFP or IY1" degrees; a pathway row stays short', () => {
  const page = read('student-details/university-page.js');
  assert.match(page, /const viaEither = \(lv\) =>/);
  assert.match(page, /through IFP or IY1/);
  assert.strictEqual(Levels.rowLength(Levels.EITHER), '3 to 4 yrs');
  assert.strictEqual(Levels.rowLength(Levels.PM), 'PM + Masters');
  assert.strictEqual(Levels.rowLength(Levels.IFP), '4 yrs');
  assert.strictEqual(Levels.rowLength(Levels.IY1), '3 yrs');
  assert.match(read('student-details/course-rows.js'), /const label = \/\^\(\[\^£\\n\]\{2,60\}\?\):\\s\*\(\?=£\)\/\.exec\(sch\);/, 'a scholarship row shows its amount');
});

test('finding 8 and 11: a college with no logo shows its initials in blue (light); Merge keeps the page added first', () => {
  assert.match(read('shared/chrome.css'), /html\.app-chrome:not\(\[data-theme="dark"\]\):root[^{]*body \.up-hero :is\(\.up-logo, \.up-logo span\) \{\s*color: #0b57d0 !important;/);
  const line = read('student-details/readings-line.js');
  assert.match(line, /Kept \(added first\)/);
  // A branch or the Follow-up Team opening a university's page is told "no Apply through entry", not refused (no 403 in the console).
  // Answer 72 (10 Dec 2026): who is answered is partner-access.js applyNow, not the list's level.
  assert.match(read('student-details/server.js'), /if \(urlPath === '\/api\/apply-through\/find' && req\.method === 'GET' && !applyNow\(req\.user\)\) return sendJSON\(res, 200, \{ entry: null \}\);/);
  assert.doesNotMatch(line, /Kept \(older\)/);
});

test('finding 12: one reader of programmes and levels; no dead course search', () => {
  assert.deepStrictEqual(Levels.programmesIn('IMP students: 1500 GBP'), ['pm']);
  assert.deepStrictEqual(Levels.programmesIn('Integrated Masters Programme: 1,000 GBP'), ['pm']);
  assert.deepStrictEqual(Levels.programmesIn('Integrated: 1,000 GBP'), ['iy1']);
  assert.ok(Levels.isProgramme('IMP Business') && Levels.isProgramme('Integrated Masters Programme') && !Levels.isProgramme('BSc Business'));
  ['International Year One', 'Foundation (4 years)', 'Pre-Master (Pathway)', 'MBA Healthcare Management', 'BSc Nursing Studies - Top Up', 'Upper Tier UG Course'].forEach((n) => {
    assert.strictEqual(E.ourLevel(n), Levels.cardLevelOf(n), n);
    assert.strictEqual(CI.levelOf(n), Levels.cardLevelOf(n), n);
  });
  assert.ok(!('searchCourses' in CI), 'the course search of /api/courses is gone');
  assert.doesNotMatch(read('student-details/portal-api.js'), /urlPath === '\/api\/courses'/);
  assert.ok(!('pageFor' in require('../student-details/facts')) && !('readCourses' in NT), 'unused exports removed');
  assert.match(read('student-details/branch-insights.js'), /UniNames\.find\(universities, name\)/);
  assert.match(read('student-details/uni-logos.js'), /UniNames\.keys\(name\)/);
  const { logoFinder } = require('../student-details/uni-logos');
  assert.strictEqual(logoFinder([{ name: 'Bangor University', logo: 'b.png' }])('University of Bangor'), 'b.png');
});
