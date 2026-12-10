// A commission structure as a table with drawn borders (the owner, 10 Dec 2026): "S. N. | Name of Partner Institutions | Program Level |
// Partner Commission", a university's cell spanning its level rows, a level cell naming several levels, tiers on several lines with
// notes in brackets, a pathway provider's universities under a group heading, the table going on over a page with no heading row, a
// letter before it and a promotion after it. The PDF read here (test/fixtures/commission-tiers.pdf, made by
// scripts/make-commission-tiers-fixture.js) is made up: made-up names, rates and words. It is read with the portal's own pdf.js
// (student-details/vendor), as the page reads it (commission-structure-page.js readPdf: linesFromItems, then gridRows, which reads a
// ruled table by its cell rectangles when the PDF is not a grid of logos).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const CP = require('../student-details/commission-parse');

const vendor = path.join(__dirname, '..', 'student-details', 'vendor');
let readerP = null;
function reader() {
  if (!readerP) {
    const quiet = console.log; const warn = console.warn;
    console.log = () => {}; console.warn = () => {};
    readerP = import(pathToFileURL(path.join(vendor, 'pdf.min.mjs')).href).then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(vendor, 'pdf.worker.min.mjs')).href;
      return lib;
    }).finally(() => { console.log = quiet; console.warn = warn; });
  }
  return readerP;
}
// As readPdf in commission-structure-page.js does.
async function readFixture() {
  const lib = await reader();
  const data = new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', 'commission-tiers.pdf')));
  const doc = await lib.getDocument({ data, isEvalSupported: false, verbosity: 0 }).promise;
  const items = []; const boxes = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n);
    (await page.getTextContent()).items.forEach((it) => { if (it && typeof it.str === 'string') items.push({ str: it.str, transform: it.transform, width: it.width, height: it.height, page: n }); });
    const ops = await page.getOperatorList();
    CP.geometryFromOps(ops.fnArray, ops.argsArray, lib.OPS).forEach((b) => boxes.push({ ...b, page: n }));
  }
  await doc.destroy();
  const lines = CP.linesFromItems(items);
  const grid = lines.length ? CP.gridRows(items, boxes) : null;
  return grid || CP.parseRows(lines);
}
const show = (rows) => rows.map((r) => [r.university || '(type)', r.level, r.commission, r.kind, r.notes].join(' | '));
const TIERS = '1-5 students: 17%; 6+ students: 19%';
const GROUP = 'Harbour Pathways - International Study Centres; From 6 students, Including all Centres; 2nd Year Progression: 6%';
const FEN = 'No commission is payable for students enrolled on Medicine courses';
const KEY = 'Key Point: Total student count will be based on the combined enrolments from both universities.';
const QUAY = '1-4 students: 15%; 5+ students: 18%';
const EXPECTED = [
  'Northbridge University | Direct UG | 1-6 students: 21%; 7+ students: 24% | tiers | From 7 students',
  'Northbridge University | Direct PG | 21% | percent | ',
  'Elmstead University | Undergraduate | 19% | percent | ',
  'Elmstead University | Postgraduate | 19% | percent | ',
  'Westmoor University | Undergraduate | 1-9 students: 12%; 10+ students: 15% | tiers | ',
  'Westmoor University | Postgraduate | 1-9 students: 12%; 10+ students: 15% | tiers | ',
  `Fenwick University | Undergraduate | 1st Year Entry: 20%; 2nd Year Entry: 16% | tiers | ${FEN}`,
  `Fenwick University | MRes | 11% | percent | ${FEN}`,
  `Fenwick University | DBA | 11% | percent | ${FEN}`,
  `Fenwick University | PhD | 11% | percent | ${FEN}`,
  ...['Ashgrove University', 'University of Kestrel', 'Royal Lindel University of Teston (RLUT)']
    .flatMap((u) => ['Foundation', 'Year One', 'Pre-Masters'].map((l) => `${u} | ${l} | ${TIERS} | tiers | ${GROUP}`)),
  `University of Corran London | Postgraduate | 1-10 students: 16%; 11-24 students: 18%; 25+ students: 20% | tiers | ${KEY}`,
  `Brayford University London | Postgraduate | 1-10 students: 16%; 11-24 students: 18%; 25+ students: 20% | tiers | ${KEY}`,
  'Millbank College | Undergraduate | £3000 | amount | ',
  'Millbank College | Postgraduate | 14% | percent | ',
  `Quayside University | Undergraduate | ${QUAY} | tiers | `,
  `Quayside University | Pre-Masters | ${QUAY} | tiers | `,
  `Quayside University | Postgraduate | ${QUAY} | tiers | `,
];

test('a ruled table: spanning university cells, several levels in a cell, tiers kept whole, notes from brackets, group headings', async () => {
  const read = await readFixture();
  assert.deepStrictEqual(show(read.rows), EXPECTED);
  // Its universities are words, not logos: no grid (the check window shows the plain table, nothing to type from pictures).
  assert.strictEqual(read.grid, undefined);
  assert.ok(read.rows.every((r) => r.university && !r.needsUniversity));
  // A single rate is a number; tiers are kept as written, never offered as one number.
  const north = read.rows.filter((r) => r.university === 'Northbridge University');
  assert.deepStrictEqual(north.map((r) => [r.kind, r.value]), [['tiers', undefined], ['percent', 21]]);
  assert.deepStrictEqual(read.rows.find((r) => r.university === 'Millbank College' && r.kind === 'amount').currency, 'GBP');
});

test('the S. N. column, the heading row and the letter are left out; the lines after the table are lines not in the table', async () => {
  const read = await readFixture();
  const all = JSON.stringify(read.rows);
  ['S. N.', 'Program Level', 'Partner Commission', 'Dear Partner', 'Yours sincerely'].forEach((t) => assert.ok(!all.includes(t), t));
  assert.ok(!read.rows.some((r) => /^\d+\.$/.test(r.university) || /^\d+\.$/.test(r.level)));
  assert.deepStrictEqual(read.extra, ['SCHEDULE 1', 'WIN A MADE-UP TRIP!', 'Terms & Conditions: the made-up trip cannot be exchanged for cash.']);
});

test('a level cell naming several levels gives one row per level', () => {
  const cases = {
    'UG & PG': ['Undergraduate', 'Postgraduate'],
    'UG& PG': ['Undergraduate', 'Postgraduate'],
    'UG, PG': ['Undergraduate', 'Postgraduate'],
    'DirectUG & PG': ['Direct UG', 'Direct PG'],
    'Direct PGT': ['Direct PG'],
    'MRes DBA PhD/Doctorate': ['MRes', 'DBA', 'PhD'],
    'MRes, PhD': ['MRes', 'PhD'],
    'Foundation, Int Year one & Pre Master': ['Foundation', 'Year One', 'Pre-Masters'],
    'UG, Pre Master & PG': ['Undergraduate', 'Pre-Masters', 'Postgraduate'],
    PG: ['Postgraduate'],
    MBBS: ['MBBS'],
    'Nursing and Midwifery': ['Nursing and Midwifery'],
    '': [''],
  };
  Object.entries(cases).forEach(([text, want]) => assert.deepStrictEqual(CP.splitLevels(text), want, text));
});

test('a tier line is tidied, its words kept', () => {
  const cases = {
    '1- 6 students enrolled: 22%': '1-6 students: 22%',
    '7 + students enrolled: 25%': '7+ students: 25%',
    '1-5 students enrolled :13 %': '1-5 students: 13%',
    '1 to 9 Students 13%': '1-9 students: 13%',
    '10 +Students 16%': '10+ students: 16%',
    '1-4Studentsenrolled:16%': '1-4 students: 16%',
    '1st Year Entry: 22%': '1st Year Entry: 22%',
    '13 %': '13%',
  };
  Object.entries(cases).forEach(([text, want]) => assert.strictEqual(CP.tidyTier(text), want, text));
});
