// Version 1.3 (the owner, 2 Dec 2026): a university whose application deadline has passed shows the next intake (April/May, then
// September); while the earlier deadline is open the later intakes are not mentioned. The Thursday refresh reads all three seasons.
const test = require('node:test');
const assert = require('node:assert');

const real = Date;
const at = (iso) => { const fixed = new real(iso).getTime(); global.Date = class extends real { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } }; };
const W = require('../student-details/intake-window');
const FP = require('../student-details/fact-present');
const R = require('../student-details/partner-refresh');

const page = (over = {}) => ({ name: 'Test University', profile: { own: false, levels: [], intake: 'January 2027',
  deadlines: ['January 2027: Apply by 4 December 2026', 'May 2027: Apply by 20 March 2027', 'September 2027: Apply by 1 August 2027'],
  courses: [{ name: 'Jan Course', start: 'January 2027', level: 'Postgraduate' }, { name: 'May Course', start: 'May 2027', level: 'Postgraduate' }, { name: 'Sep Course', start: 'September 2027', level: 'Postgraduate' }], ...over } });

test('the seasons read are the one worked on and the two after it', () => {
  assert.deepStrictEqual(W.readParts(new real('2026-12-07T06:00:00Z')).map((p) => p.label), ['January 2027', 'May 2027', 'September 2027']);
  assert.deepStrictEqual(W.readParts(new real('2027-01-05T06:00:00Z')).map((p) => p.label), ['January 2027', 'May 2027', 'September 2027']);
  assert.deepStrictEqual(W.readParts(new real('2027-05-10T06:00:00Z')).map((p) => p.label), ['May 2027', 'September 2027', 'January 2028']);
  assert.deepStrictEqual(W.readParts(new real('2027-07-10T06:00:00Z')).map((p) => p.label), ['May 2027', 'September 2027', 'January 2028'], 'July is April/May now (7 Dec 2026)');
  assert.deepStrictEqual(W.readParts(new real('2027-09-10T06:00:00Z')).map((p) => p.label), ['September 2027', 'January 2028', 'May 2028']);
  assert.deepStrictEqual(R.adventusIntakes().map((x) => x.id).length > 0, true);
  assert.deepStrictEqual(R.adventusIntakes(W.readParts(new real('2026-12-07T06:00:00Z'))).map((x) => x.id), ['intakes-2027-Q1', 'intakes-2027-Q2', 'intakes-2027-Q3', 'intakes-2027-Q4']);
});

test('while the January deadline is open only January is shown; once it has passed the page moves on to May', () => {
  try {
    const u = page();
    at('2026-12-02T06:00:00Z');
    assert.deepStrictEqual(FP.liveDeadlines(u), ['January 2027: Apply by 4 December 2026'], 'April/May and September are not mentioned');
    assert.deepStrictEqual(FP.pageData(u).courses.map((c) => c.name), ['Jan Course']);
    assert.strictEqual(FP.casClosedOf(u), null);
    at('2026-12-10T06:00:00Z');
    assert.deepStrictEqual(FP.liveDeadlines(u), ['May 2027: Apply by 20 March 2027'], 'January has passed: May 2027');
    assert.deepStrictEqual(FP.pageData(u).courses.map((c) => c.name), ['May Course']);
    assert.strictEqual(FP.pageData(u).intake, 'May 2027');
    assert.deepStrictEqual({ season: FP.casClosedOf(u).season, by: FP.casClosedOf(u).by }, { season: 'January 2027', by: 'application' });
    at('2027-04-02T06:00:00Z');
    assert.deepStrictEqual(FP.liveDeadlines(u), ['September 2027: Apply by 1 August 2027'], 'May has passed too: September 2027');
    assert.deepStrictEqual(FP.pageData(u).courses.map((c) => c.name), ['Sep Course']);
  } finally { global.Date = real; }
});

test('a page that has no later intake read stays on its closed season and says so', () => {
  try {
    at('2026-12-10T06:00:00Z');
    const u = page({ deadlines: ['January 2027: Apply by 4 December 2026'], courses: [{ name: 'Jan Course', start: 'January 2027', level: 'Postgraduate' }] });
    assert.deepStrictEqual(FP.liveDeadlines(u), ['January 2027: Apply by 4 December 2026']);
    assert.strictEqual(FP.casClosedOf(u).season, 'January 2027');
    assert.deepStrictEqual(FP.pageData(u).courses.map((c) => c.name), ['Jan Course']);
  } finally { global.Date = real; }
});

test('Route2Uni: the dates of every season read are kept, each headed by its intake', () => {
  at('2026-12-02T06:00:00Z');
  try {
    const out = R.fromRoute2Uni({ intakePeriods: [{ intakeName: 'January 2027', deadlineInfo: 'Apply by 4 December 2026' }, { intakeName: 'May 2027', deadlineInfo: 'Apply by 20 March 2027' }, { intakeName: 'September 2026', deadlineInfo: 'Apply by 1 Aug 2026' }],
      courses: [{ name: 'MSc A', intakeName: 'January 2027', courseLevelName: 'Postgraduate' }, { name: 'MSc A', intakeName: 'May 2027', courseLevelName: 'Postgraduate' }] });
    assert.deepStrictEqual(out.deadlines, ['January 2027: Apply by 4 December 2026', 'May 2027: Apply by 20 March 2027']);
    assert.strictEqual(out.courses.length, 1);
    assert.match(out.courses[0].start, /January 2027/);
    assert.match(out.courses[0].start, /May 2027/);
  } finally { global.Date = real; }
});
