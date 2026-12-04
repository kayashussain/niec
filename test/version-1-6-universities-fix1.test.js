// Version 1.6, Universities, fix round 1 (the review of task C, 4 Dec 2026): one intake everywhere, also in Share, in a shortlisted
// course and on a direct route's page; the level chips when every course is closed; the intake line on a phone; one place for the
// helpers. The universities here are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const W = require('../student-details/intake-window');
const FP = require('../student-details/fact-present');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const DEC = new Date('2026-12-04T06:00:00Z');
function atDec(fn) {
  const real = Date;
  const fixed = DEC.getTime();
  global.Date = class extends real { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } };
  try { return fn(); } finally { global.Date = real; }
}
// A made-up partner page with the same course in January and in May, each with its own fee.
const UNI = { id: 'abcdefabcdef', name: 'Test University', profile: { own: false, intake: 'January 2027', levels: [{ level: 'Undergraduate', tuition: '£14,000 a year' }],
  deadlines: ['January 2027: Apply by 10 January 2027', 'May 2027: Apply by 20 March 2027'],
  courses: [
    { name: 'BA Business', start: 'January 2027', level: 'Undergraduate', fee: '' },
    { name: 'BA Business', start: 'May 2027', level: 'Undergraduate', fee: '£16,500 a year' },
  ] } };

test('fix 1 and 3: the intake a course was shown for is read back from its intake, never the automatic window\'s course', () => atDec(() => {
  const may = FP.seasonOf('May 2027');
  assert.strictEqual(may && may.code, '2027-05');
  assert.strictEqual(FP.seasonOf('January and February 2027').code, '2027-01');
  assert.strictEqual(FP.seasonOf(''), null, 'no intake: the automatic window, as before');
  assert.strictEqual(FP.seasonOf('September 2019'), null, 'an intake not read: the automatic window');
  const auto = FP.pageData(UNI).courses.find((c) => c.name === 'BA Business');
  assert.strictEqual(auto.start, 'January 2027', 'the automatic window gives January');
  const mine = FP.pageData(UNI, may).courses.find((c) => c.name === 'BA Business');
  assert.strictEqual(mine.start, 'May 2027');
  assert.strictEqual(mine.fee, '£16,500 a year', 'the fee the May row showed');
  assert.deepStrictEqual(FP.liveDeadlines(UNI, new Date(), may), ['May 2027: Apply by 20 March 2027'], 'May\'s apply-by date, not January\'s');
}));

test('fix 1: Share reads the row\'s own intake (a May row says May)', () => {
  const ff = read('student-details/fact-finder.js');
  assert.ok(ff.includes('const season = P.seasonOf(o.intake);') && ff.includes('const data = P.pageData(uni, season);'), 'the course of the row\'s intake');
  assert.ok(ff.includes('P.nextApplyBy(P.liveDeadlines(uni, new Date(), season))'), 'the apply-by date of that intake');
  assert.ok(ff.includes("intake: (startsHere.length ? P.intakeLabel(startsHere) : '') || out.intake"), 'the row\'s intake wins over another season\'s start');
  assert.ok(!/intake: c\.start \|\| out\.intake/.test(ff));
});

test('fix 3: a course shortlisted from April/May gets May\'s fee (the option\'s own intake is read)', () => {
  const api = read('student-details/portal-api.js');
  assert.ok(api.includes('FactPresent.pageData(uni, FactPresent.seasonOf(o.intake))'));
  assert.ok(api.includes('factsForOption({ universityId: text(body.universityId), course: text(body.course), level: text(body.level), intake: text(body.intake) })'), 'the Shortlist POST passes its intake on');
});

test('fix 2: a direct route\'s page opened for an intake with no date of its own shows no other intake\'s Apply by', () => {
  const uni = read('student-details/university-page.js');
  assert.ok(uni.includes("view.deadlines.find((d) => d.applyBy && Q1.test(d.name)) || (season ? null : view.deadlines.find((d) => d.applyBy))"), 'any intake\'s date only with no intake chosen');
  assert.ok(uni.includes('view.deadlines.some((d) => d.applyBy && (!season || Q1.test(d.name)))'), '"Closed" only from the chosen intake\'s own dates');
});

test('fix 6: when every course of the intake is closed, the level chips count them (never "All 0" beside "Show closed 97")', () => {
  const uni = read('student-details/university-page.js');
  assert.ok(uni.includes("const noneOpen = rows.every((r) => r.dataset.closed === '1');"));
  assert.ok(uni.includes('(showClosed || !closed || noneOpen)'));
});

test('fix 5: the intake line on a phone keeps "April/May 2027" and "Change intake" on one line each', () => {
  const css = read('student-details/universities.css');
  const phone = css.slice(css.indexOf('.ic-tiles { grid-template-columns: minmax(0, 1fr); gap: 12px; }'));
  assert.ok(!/\.ic-bar \{ white-space: normal; \}/.test(css), 'the words no longer break inside the pill');
  assert.ok(phone.includes('.ic-bar { display: flex; width: 100%;') && phone.includes('html body .ic-change { flex: none; white-space: nowrap; }'));
  assert.ok(phone.includes('.ic-bar-words { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }'));
  assert.ok(read('CSS-CHANGES.md').split('\n').slice(0, 4).join('\n').includes('fix round 1 of the review of task C'), 'logged at the top');
});

test('fix 4: the helpers are written once (fact-present.js), and nothing unused is exported', () => {
  assert.strictEqual(FP.courseYears('42 months'), '3 years 6 months');
  assert.deepStrictEqual(FP.CARD_LEVELS.Postgraduate, ['Postgraduate', 'Extended Masters']);
  assert.strictEqual(FP.SHORT_LEVEL['International Year One'], 'Year One');
  const uni = read('student-details/university-page.js');
  const list = read('student-details/universities-page.js');
  const ff = read('student-details/fact-finder.js');
  const rows = read('student-details/course-rows.js');
  assert.ok(!/const years = /.test(uni) && !/const cleanName = /.test(uni) && !/const LEVEL_MAP = /.test(uni) && !/const SHORT_LEVEL = \{/.test(uni), 'the page reads them from fact-present.js');
  assert.ok(!/const LEVEL_CATS = \{/.test(list) && !/const SHORT_LEVEL = \{/.test(list), 'so does the list');
  assert.ok(!/asYears|const plainMoney/.test(ff), 'and Share');
  assert.ok(!/=> \{\s*const m = \/\^\(\\d\+\)/.test(rows) && rows.includes('const years = F.courseYears;'), 'and the rows');
  assert.ok(!/shareOnly: \(\) =>/.test(ff), 'ShortlistFor.shareOnly was used nowhere');
  assert.ok(!/suggested: \(\) =>/.test(read('student-details/intake-choice.js')), 'IntakeChoice.suggested was used nowhere');
  assert.strictEqual(W.suggested(DEC), '2027-01', 'the server\'s own suggested intake stays (the tiles\' request)');
});
