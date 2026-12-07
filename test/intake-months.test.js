// Answer 59 (the owner, 7 Dec 2026): January = January to March starts, April/May = April to August, September = September to
// December; September stays beside January from September to November, also across a new year. Everything that reads intakes is
// checked here against the new months, with the clock set to days in 2027 and 2028.
const test = require('node:test');
const assert = require('node:assert');

const real = Date;
const at = (iso) => { const fixed = new real(iso).getTime(); global.Date = class extends real { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } }; };
const back = () => { global.Date = real; };
const W = require('../student-details/intake-window');
const FP = require('../student-details/fact-present');
const R = require('../student-details/partner-refresh');
const on = (iso) => new real(iso);

// A partner page whose lines and courses name July and August (they belonged to September until 7 Dec 2026).
const page = () => ({ name: 'Test University', profile: { own: false, levels: [], intake: 'January 2027',
  deadlines: ['January 2027: Apply by 4 December 2026', 'July 2027: Apply by 15 May 2027', 'August 2027: Apply by 1 June 2027', 'September 2027: Apply by 1 August 2027', 'October 2027: Apply by 1 September 2027'],
  courses: [{ name: 'Jan Course', start: 'January 2027', level: 'Postgraduate' }, { name: 'July Course', start: 'July 2027', level: 'Postgraduate' },
    { name: 'Aug Course', start: 'August 2027', level: 'Postgraduate' }, { name: 'Sep Course', start: 'September 2027', level: 'Postgraduate' },
    { name: 'Oct Course', start: 'October 2027', level: 'Postgraduate' }] } });

test('every month belongs to one intake, the months and titles as the owner named them', () => {
  const [jan, may, sep] = W.readParts(on('2026-12-07T06:00:00Z'));
  assert.deepStrictEqual(jan.names, ['January', 'February', 'March']);
  assert.deepStrictEqual(may.names, ['April', 'May', 'June', 'July', 'August']);
  assert.deepStrictEqual(sep.names, ['September', 'October', 'November', 'December']);
  assert.deepStrictEqual([jan.title, may.title, sep.title], ['January 2027', 'April/May 2027', 'September 2027']);
  assert.strictEqual(may.nameOf('Jul 2027'), 'July 2027');
  assert.strictEqual(sep.nameOf('Jul 2027'), '');
  assert.ok(may.test('Apply by 1 June for the August 2027 intake'));
  assert.ok(!sep.test('August 2027'));
});

test('the window on simulated days, also across a new year: the right seasons and the right year', () => {
  const look = (iso) => { const o = W.of(on(iso)); return { label: o.label, parts: o.parts.map((p) => p.title), read: W.readParts(on(iso)).map((p) => p.title), suggested: W.suggested(on(iso)) }; };
  assert.deepStrictEqual(look('2027-09-15T06:00:00Z'), { label: 'September 2027 and January 2028', parts: ['September 2027', 'January 2028'], read: ['September 2027', 'January 2028', 'April/May 2028'], suggested: '2027-09' });
  assert.deepStrictEqual(look('2027-11-20T06:00:00Z'), { label: 'September 2027 and January 2028', parts: ['September 2027', 'January 2028'], read: ['September 2027', 'January 2028', 'April/May 2028'], suggested: '2027-09' });
  assert.deepStrictEqual(look('2027-12-10T06:00:00Z'), { label: 'January 2028', parts: ['January 2028'], read: ['January 2028', 'April/May 2028', 'September 2028'], suggested: '2028-01' });
  assert.deepStrictEqual(look('2028-02-10T06:00:00Z'), { label: 'January and May 2028', parts: ['January 2028', 'April/May 2028'], read: ['January 2028', 'April/May 2028', 'September 2028'], suggested: '2028-01' });
  assert.deepStrictEqual(look('2027-08-20T06:00:00Z').parts, ['April/May 2027', 'September 2027'], 'August is still April/May');
  // The combined window names its start months in the right year ("October 2027", "February 2028").
  const w = W.of(on('2027-11-20T06:00:00Z'));
  assert.strictEqual(w.nameOf('Oct 2027'), 'October 2027');
  assert.strictEqual(w.nameOf('Feb 2028'), 'February 2028');
  assert.ok(w.test('February 2028') && !w.test('February 2027'));
});

test("a student's intake sheet opens Universities on its season (Find course, ?for=)", () => {
  const feb27 = on('2027-02-10T06:00:00Z'); const sep27 = on('2027-09-15T06:00:00Z');
  assert.strictEqual(W.fromSheet('Sept Intake 2027', feb27), '2027-09');
  assert.strictEqual(W.fromSheet('July 2027', feb27), '2027-05', 'July is April/May');
  assert.strictEqual(W.fromSheet('Aug Intake 2027', feb27), '2027-05');
  assert.strictEqual(W.fromSheet('Oct Intake 2027', sep27), '2027-09');
  assert.strictEqual(W.fromSheet('Dec 2027', sep27), '2027-09');
  assert.strictEqual(W.fromSheet('Jan Intake 2028', sep27), '2028-01', 'across the new year');
  assert.strictEqual(W.fromSheet('Jan Intake 2027', sep27), null, 'a season no longer read: the next one is suggested instead');
});

test('the Thursday refresh asks Adventus for the quarters of the seasons read, each in its own year', () => {
  const ids = (iso) => R.adventusIntakes(W.readParts(on(iso))).map((x) => x.id);
  assert.deepStrictEqual(ids('2027-09-15T06:00:00Z'), ['intakes-2027-Q3', 'intakes-2027-Q4', 'intakes-2028-Q1', 'intakes-2028-Q2', 'intakes-2028-Q3']);
  assert.deepStrictEqual(ids('2027-11-20T06:00:00Z'), ['intakes-2027-Q3', 'intakes-2027-Q4', 'intakes-2028-Q1', 'intakes-2028-Q2', 'intakes-2028-Q3']);
  assert.deepStrictEqual(ids('2028-02-10T06:00:00Z'), ['intakes-2028-Q1', 'intakes-2028-Q2', 'intakes-2028-Q3', 'intakes-2028-Q4']);
});

test('a partner page naming July and August: those lines and courses are April/May, not September', () => {
  try {
    at('2027-02-10T06:00:00Z');
    const [, may, sep] = W.readParts();
    const u = page();
    assert.deepStrictEqual(FP.liveDeadlines(u, new Date(), may), ['July 2027: Apply by 15 May 2027', 'August 2027: Apply by 1 June 2027']);
    assert.deepStrictEqual(FP.liveDeadlines(u, new Date(), sep), ['September 2027: Apply by 1 August 2027', 'October 2027: Apply by 1 September 2027']);
    assert.deepStrictEqual(FP.pageData(u, may).courses.map((c) => c.name), ['July Course', 'Aug Course']);
    assert.deepStrictEqual(FP.pageData(u, sep).courses.map((c) => c.name), ['Sep Course', 'Oct Course']);
    assert.strictEqual(FP.pageData(u, may).intake, 'July and August 2027');
    // closed for April/May once its last apply-by has passed (16 June 2027), September still open
    at('2027-06-16T06:00:00Z');
    const [may2, sep2] = W.readParts();
    assert.ok(FP.liveSeason(u, new Date(), may2).shut, 'April/May closed');
    assert.strictEqual(FP.liveSeason(u, new Date(), sep2).shut, null, 'September open');
  } finally { back(); }
});

test('simulated days: a page with no season chosen shows the season of the window, in the right year', () => {
  try {
    const u = { name: 'Next Year University', profile: { own: false, levels: [], intake: '', deadlines: ['September 2027: Apply by 1 August 2027', 'January 2028: Apply by 1 December 2027', 'May 2028: Apply by 1 March 2028'],
      courses: [{ name: 'Sep', start: 'September 2027', level: 'Postgraduate' }, { name: 'Jan', start: 'January 2028', level: 'Postgraduate' }, { name: 'May', start: 'May 2028', level: 'Postgraduate' }] } };
    at('2027-09-15T06:00:00Z');
    assert.strictEqual(FP.liveSeason(u).part.label, 'January 2028', 'September 2027 has closed (1 Aug), so the page moves on to January 2028');
    at('2027-11-20T06:00:00Z');
    assert.strictEqual(FP.liveSeason(u).part.label, 'January 2028');
    at('2028-02-10T06:00:00Z');
    assert.strictEqual(FP.liveSeason(u).part.label, 'May 2028', 'January 2028 closed on 1 Dec 2027');
    assert.deepStrictEqual(FP.pageData(u).courses.map((c) => c.name), ['May']);
  } finally { back(); }
});

test('a start month of another year is never named as this season (the window across a new year)', () => {
  const w = W.of(on('2027-11-20T06:00:00Z')); // September 2027 and January 2028
  assert.strictEqual(w.nameOf('Jan 2027'), '', 'January 2027 is not January 2028');
  assert.strictEqual(w.nameOf('Jan 2028'), 'January 2028');
  assert.strictEqual(w.nameOf('Oct 2027'), 'October 2027');
  assert.strictEqual(w.indexOf('September 2028'), -1);
  const [jan] = W.readParts(on('2026-12-07T06:00:00Z'));
  assert.strictEqual(jan.nameOf('Feb'), 'February 2027', 'a month with no year still counts');
  assert.strictEqual(jan.nameOf('February 2028'), '');
});

test("one university's page says plainly when it is closed for the intake chosen, with Change intake (display only)", () => {
  const fs = require('node:fs'); const path = require('node:path');
  const js = fs.readFileSync(path.join(__dirname, '..', 'student-details/university-page.js'), 'utf8');
  assert.match(js, /if \(season && closedNow\) \{/);
  assert.match(js, /el\('b', '', `Applications closed for \$\{season\.title\}`\)/);
  assert.match(js, /other\.addEventListener\('click', changeIntake\);/);
  assert.match(js, /const allClosed = closedNow;/, 'the courses list and the note read the same "closed"');
  const css = fs.readFileSync(path.join(__dirname, '..', 'student-details/universities-green.css'), 'utf8');
  assert.match(css, /\.up-closed-note \{ display: flex !important;/);
});
