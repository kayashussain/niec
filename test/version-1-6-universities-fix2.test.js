// Version 1.6, Universities, fix round 2 (the second review of task C, 4 Dec 2026). What the code does, not how it is written:
//   1 Share of a course at a direct route gives the Apply by date its row shows (the intake's own date), and none of another intake's
//   2 a direct route's course goes by its name ("Accounting BSc (Hons)", not "Accounting BSc (Hons): £19,000"); money read plainly
//   3 the same course says the same scholarship in the course search, on the university's page, in Share and on the student's card
//   4 a course search row with no intake of its own carries the intake chosen, never an empty one
// The universities, courses, fees and dates here are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const W = require('../student-details/intake-window');
const FP = require('../student-details/fact-present');
const { viewFacts } = require('../student-details/facts');
const { createPortalApi } = require('../student-details/portal-api');

const DEC = new Date('2026-12-04T06:00:00Z');
const RealDate = Date;
// Today is 4 December 2026 for everything run inside (the seasons read are January, May and September 2027).
async function atDec(fn) {
  const fixed = DEC.getTime();
  global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } };
  try { return await fn(); } finally { global.Date = RealDate; }
}
const season = (code) => W.byCode(code, DEC);

// A made-up partner page: the same course in January (the level's fee) and in May (a fee of its own), each intake with its date.
const PARTNER = { id: 'abcdefabcdef', name: 'Test Partner University', city: 'Testford', courses: '', intakes: [], programs: [],
  profile: { own: false, intake: 'January 2027', city: 'Testford', photos: [],
    levels: [{ level: 'Undergraduate', tuition: '£14,000 a year', scholarship: '£6,000 ( £2,000 split in 3 Years)' }],
    deadlines: ['January 2027: Apply by 10 January 2027', 'May 2027: Apply by 20 March 2027'],
    courses: [
      { name: 'BA Business', start: 'January 2027', level: 'Undergraduate', fee: '' },
      { name: 'BA Business', start: 'May 2027', level: 'Undergraduate', fee: '£16,500 a year' },
    ] } };
// A made-up direct route: its own page, a date for January only, the course written with its fee after it.
const DIRECT = { id: 'feedfacecafe', name: 'Test Direct University', city: 'Testtown', courses: '',
  profile: { own: true, city: 'Testtown', photos: [], courses: [], levels: [], deadlines: [] },
  programs: [{ name: 'Undergraduate', tuition: '£19,000 a year', scholarship: '- Scholarship session: £4,000 to £6,000 each year.' }],
  intakes: [
    { id: 'i1', name: 'January 2027', deadline: '10 December 2026', courses: '## Undergraduate\n- Accounting BSc (Hons): £19,000' },
    { id: 'i2', name: 'May 2027', deadline: '', courses: '## Undergraduate\n- Accounting BSc (Hons): £19,000' },
  ] };
const LINK = 'https://www.example.ac.uk/demo/accounting';

// fact-finder.js as the browser runs it, with the university's page answered from the made-up records above.
function shareModule() {
  const unis = { [PARTNER.id]: PARTNER, [DIRECT.id]: DIRECT };
  const stub = () => ({ append() {}, addEventListener() {}, setAttribute() {}, classList: { toggle() {}, add() {} }, dataset: {} });
  const root = {
    Portal: { el: stub, h: stub, field: stub, dialog: () => {}, api: async (url) => unis[decodeURIComponent(url.split('/').pop())] || null },
    NiecUI: { toast() {} },
    FactPresent: FP,
    Date: global.Date, // the same "today" as the rest of the test
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'student-details', 'fact-finder.js'), 'utf8'), root);
  return root.ShortlistFor.details;
}

test('fix 1: Share of a direct route\'s course gives its own intake\'s Apply by date, and no other intake\'s', () => atDec(async () => {
  const jan = FP.ownApplyBy(FP.present(DIRECT), season('2027-01'));
  assert.deepStrictEqual(jan.open, { when: '10 Dec 2026', days: 6, intake: 'January 2027' }, 'January\'s date, months written short as the row shows them');
  assert.strictEqual(jan.closed, false);
  const may = FP.ownApplyBy(FP.present(DIRECT), season('2027-05'));
  assert.strictEqual(may.open, null, 'May has no date of its own: January\'s never stands in');
  assert.strictEqual(may.any, false, 'so the page says nothing, not "Closed"');
  assert.strictEqual(FP.ownApplyBy(FP.present(DIRECT)).open.when, '10 Dec 2026', 'no intake chosen: the automatic window (January)');
  const past = { ...DIRECT, intakes: [{ ...DIRECT.intakes[0], deadline: '1 December 2026' }] };
  const shut = FP.ownApplyBy(FP.present(past), season('2027-01'));
  assert.ok(shut.closed && shut.any && !shut.open, 'every date of the intake has passed: closed');

  const details = shareModule();
  const row = { universityId: DIRECT.id, university: DIRECT.name, course: 'Accounting BSc (Hons)', level: 'Undergraduate' };
  const dJan = await details({ ...row, intake: 'January 2027' });
  assert.strictEqual(dJan.deadline, '10 Dec 2026', 'the date its row shows (it said "Not given")');
  assert.strictEqual(dJan.intake, 'January 2027');
  const dMay = await details({ ...row, intake: 'May 2027' });
  assert.strictEqual(dMay.deadline, '', 'a May row: no date, never January\'s');
  assert.strictEqual(dMay.intake, 'May 2027');
  const passed = await details({ ...row, intake: 'January 2027', deadline: '9 Dec 2026' });
  assert.strictEqual(passed.deadline, '9 Dec 2026', 'the date the row passes with the button wins');
}));

test('fix 1: Share of a partner\'s May row reads May\'s course, fee and date (behaviour, not the source text)', () => atDec(async () => {
  const details = shareModule();
  const d = await details({ universityId: PARTNER.id, university: PARTNER.name, course: 'BA Business', level: 'Undergraduate', intake: 'May 2027' });
  assert.strictEqual(d.intake, 'May 2027');
  assert.strictEqual(d.fee, '£16,500 a year');
  assert.strictEqual(d.deadline, '20 Mar 2027');
  const j = await details({ universityId: PARTNER.id, university: PARTNER.name, course: 'BA Business', level: 'Undergraduate', intake: 'January 2027' });
  assert.strictEqual(j.fee, '£14,000 a year', 'January\'s course has no fee of its own: its level\'s');
  assert.strictEqual(j.deadline, '10 Jan 2027');
}));

test('fix 2: a direct route\'s course goes by its name, and its money reads plainly (no list dash, no fee in the name)', () => atDec(async () => {
  assert.strictEqual(FP.plainMoney('- Scholarship session: £4,000 to £6,000 each year.'), 'Scholarship session: £4,000 to £6,000 each year.');
  assert.strictEqual(FP.plainMoney('\n-\n• £3,000'), '£3,000');
  assert.strictEqual(FP.plainMoney('Scholarship of £2,000'), '£2,000', 'the word before an amount still goes');
  assert.strictEqual(FP.plainMoney('Scholarship upto £2,000'), 'Up to £2,000');
  const page = FP.pageData(DIRECT, season('2027-01'));
  const c = page.courses.find((x) => x.name === 'Accounting BSc (Hons)');
  assert.ok(c, 'the page lists the course by its name');
  assert.strictEqual(c.fee, '£19,000');
  const details = shareModule();
  const d = await details({ universityId: DIRECT.id, university: DIRECT.name, course: c.name, level: 'Undergraduate', intake: 'January 2027' });
  assert.strictEqual(d.course, 'Accounting BSc (Hons)');
  assert.strictEqual(d.fee, '£19,000');
  assert.strictEqual(d.scholarship, 'Scholarship session: £4,000 to £6,000 each year.');
}));

test('fix 2 and 3: a shortlisted course keeps its name and gets the fee, scholarship and link its row showed', () => atDec(() => {
  const links = { [`${DIRECT.id}|accounting bsc (hons): £19,000`]: LINK };
  const api = createPortalApi({ facts: { all: () => [PARTNER, DIRECT] }, courseLinks: { all: () => links }, getWorkbook: () => null });
  const own = api.factsForOption({ universityId: DIRECT.id, course: 'Accounting BSc (Hons)', level: 'Undergraduate', intake: 'January 2027' });
  assert.strictEqual(own.fee, '£19,000', 'the course\'s own fee, found by its name');
  assert.strictEqual(own.scholarship, 'Scholarship session: £4,000 to £6,000 each year.');
  assert.strictEqual(own.link, LINK, 'its course page, kept under the line it was written on');
  const before = api.factsForOption({ universityId: DIRECT.id, course: 'Accounting BSc (Hons): £19,000', level: 'Undergraduate', intake: 'January 2027' });
  assert.strictEqual(before.fee, '£19,000', 'a course shortlisted before this fix (by its written line) is still found');
  const may = api.factsForOption({ universityId: PARTNER.id, course: 'BA Business', level: 'Undergraduate', intake: 'May 2027' });
  assert.strictEqual(may.fee, '£16,500 a year');
  assert.strictEqual(may.scholarship, '£6,000 ( £2,000 split in 3 Years)');
  assert.strictEqual(api.factsForOption({ universityId: PARTNER.id, course: 'BA Business', level: 'Undergraduate', intake: 'January 2027' }).fee, '£14,000 a year');
}));

test('fix 3: the course search row, the university\'s page and Share say the same fee and scholarship for one course', () => atDec(async () => {
  const may = season('2027-05');
  const hit = viewFacts([PARTNER, DIRECT]).list('business', may).find((u) => u.id === PARTNER.id);
  const row = hit.courses.find((c) => c.course === 'BA Business');
  const page = FP.pageData(PARTNER, may);
  const c = page.courses.find((x) => x.name === 'BA Business');
  const L = FP.levelCard(page.levels, c.level) || {};
  assert.strictEqual(FP.plainMoney(row.scholarship), FP.plainMoney(c.scholarship || L.scholarship), 'the search row and the page');
  assert.strictEqual(FP.plainMoney(row.scholarship), '£6,000 ( £2,000 split in 3 Years)');
  assert.strictEqual(FP.plainMoney(row.fee), FP.plainMoney(c.fee || L.tuition));
  const d = await shareModule()({ universityId: PARTNER.id, university: PARTNER.name, course: 'BA Business', level: 'Undergraduate', intake: 'May 2027' });
  assert.strictEqual(d.scholarship, FP.plainMoney(row.scholarship), 'and Share');
  // A direct route's search row: the course by its name, with its fee and its level's scholarship, as on its page.
  const own = viewFacts([PARTNER, DIRECT]).list('accounting', season('2027-01')).find((u) => u.id === DIRECT.id);
  const ownRow = own.courses[0];
  assert.strictEqual(ownRow.course, 'Accounting BSc (Hons)');
  assert.strictEqual(ownRow.full, 'Accounting BSc (Hons): £19,000', 'the written line kept, to find its course page');
  assert.strictEqual(FP.plainMoney(ownRow.fee), '£19,000');
  assert.strictEqual(FP.plainMoney(ownRow.scholarship), 'Scholarship session: £4,000 to £6,000 each year.');
}));

test('fix 4: a course search row with no intake of its own carries the intake chosen, so Share and the card read that intake', () => atDec(() => {
  const may = season('2027-05');
  const two = FP.rowIntake([], ['April 2027', 'May 2027'], may);
  assert.strictEqual(two, 'April and May 2027');
  assert.strictEqual(FP.seasonOf(two).code, '2027-05', 'read back as April/May, not the automatic window');
  assert.strictEqual(FP.rowIntake([], [], may), 'May 2027', 'no start month known: the intake chosen');
  assert.strictEqual(FP.rowIntake([], ['January 2027', 'February 2027'], season('2027-01')), 'January and February 2027');
  assert.strictEqual(FP.rowIntake(['June 2027'], ['April 2027', 'May 2027'], may), 'June 2027', 'the course\'s own start month first');
  assert.strictEqual(FP.rowIntake([], ['April 2027', 'May 2027'], null), '', 'no intake chosen and two months: none, as before');
  assert.strictEqual(FP.rowIntake([], ['May 2027'], null), 'May 2027');
}));

test('fix 3: a long fee in a row is shown by its amount, the whole of it on hover (now that a level\'s fee fills a course)', () => {
  // A small stand-in for the page's elements: enough for CourseRows.row.
  class Node0 {
    constructor(tag) { this.tag = tag; this.children = []; this.className = ''; this.textContent = ''; this.title = ''; this.dataset = {}; this.attrs = {}; this.classList = { add: (c) => { this.className += ` ${c}`; } }; }
    append(...k) { this.children.push(...k); }
    setAttribute(k, v) { this.attrs[k] = v; }
  }
  const sandbox = { window: { FactPresent: FP }, document: { createElement: (t) => new Node0(t) }, Node: Node0 };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'student-details', 'course-rows.js'), 'utf8'), sandbox);
  const R = sandbox.window.CourseRows;
  const cellOf = (r, k) => r.children.find((c) => c.className === `cr-c cr-${k}`);
  const r = R.row({ name: 'Accounting MSc', fee: '£21,000 (the flyer figure). £19,000 to £22,500 depending on the course', scholarship: '- Scholarship session: £5,000.' });
  assert.strictEqual(cellOf(r, 'fee').textContent, '£21,000...');
  assert.strictEqual(cellOf(r, 'fee').title, '£21,000 (the flyer figure). £19,000 to £22,500 depending on the course');
  // Version 1.6, fix round 1 of the review of task D: a scholarship row shows its amount; what names it is on hover.
  // Fix round 2 of the review of task D: the amount as scholarshipAmount reads it (the full stop of the sentence is on hover).
  assert.strictEqual(cellOf(r, 'sch').textContent, '£5,000', 'no list dash, the amount only');
  assert.strictEqual(cellOf(r, 'sch').title, 'Scholarship session: £5,000.');
  const plain = R.row({ name: 'BA Business', fee: '£16,500 a year' });
  assert.strictEqual(cellOf(plain, 'fee').textContent, '£16,500 a year', 'a short fee as it is');
  assert.strictEqual(cellOf(plain, 'fee').title, '');
});
