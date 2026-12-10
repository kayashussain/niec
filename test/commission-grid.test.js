// A commission structure laid out as a grid of logos and commission cells (answer 72, the owner, 10 Dec 2026): UNIVERSITY | COMMISSION
// STRUCTURE | UNIVERSITY | COMMISSION STRUCTURE, the university cells pictures, the commission cells several lines. The PDF read here
// (test/fixtures/commission-grid.pdf, made by scripts/make-commission-grid-fixture.js) is made up: grey boxes, made-up names and rates.
// It is read with the portal's own pdf.js (student-details/vendor), as the page reads it, then by commission-parse.js gridRows.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const CP = require('../student-details/commission-parse');
const CS = require('../student-details/commission-structure');

const vendor = path.join(__dirname, '..', 'student-details', 'vendor');
let readerP = null;
// pdf.js says in Node that it cannot draw pages (no canvas): only its text and drawing list are used here, so that note is kept quiet.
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
async function readFixture() {
  const lib = await reader();
  const data = new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', 'commission-grid.pdf')));
  const doc = await lib.getDocument({ data, isEvalSupported: false, verbosity: 0 }).promise;
  const items = []; const boxes = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n);
    (await page.getTextContent()).items.forEach((it) => items.push({ str: it.str, transform: it.transform, width: it.width, height: it.height, page: n }));
    const ops = await page.getOperatorList();
    CP.geometryFromOps(ops.fnArray, ops.argsArray, lib.OPS).forEach((b) => boxes.push({ ...b, page: n }));
  }
  await doc.destroy();
  return { items, boxes };
}
const show = (rows) => rows.map((r) => [`p${r.place.page} r${r.place.row} ${r.place.side}`, r.university || '(type)', r.level, r.commission, r.notes].join(' | '));
const BONUS = 'WELCOME BONUS: 5+ enrolments: 13% [Claimable from the 1st student]';
const EXPECTED = [
  'p1 r1 left | (type) | Postgraduate | 14% | North Campus',
  'p1 r1 left | (type) | Postgraduate | 14% | South Campus',
  'p1 r1 left | (type) | MRes | 9% | ',
  `p1 r1 right | (type) | Undergraduate | 11% | ${BONUS}`,
  `p1 r1 right | (type) | Postgraduate | 12% | ${BONUS}`,
  'p1 r2 left | (type) | Nursing | 10% | ',
  'p1 r2 left | (type) | Postgraduate | 15% | ',
  'p1 r2 left | (type) | MRes | 9% | ',
  'p1 r2 right | (type) | Nursing | 10% | ',
  'p1 r2 right | (type) | Postgraduate | 16% | ',
  'p1 r3 left | (type) | Direct UG | 21% | £300/- additional bonus for Direct - UG & PG (per enrolment)',
  'p1 r3 left | (type) | Pathway courses | 19% | £300/- additional bonus for Direct - UG & PG (per enrolment)',
  'p1 r3 left | (type) | Postgraduate | 18% | £300/- additional bonus for Direct - UG & PG (per enrolment)',
  'p1 r3 right | (type) | Undergraduate | 22% | Progression commission: 6%',
  'p1 r3 right | (type) | Postgraduate | 20% | Progression commission: 6%',
  'p1 r3 right | (type) | Pathway UG | 16% | Progression commission: 6%',
  'p1 r3 right | (type) | Pathway PG | 16% | Progression commission: 6%',
  'p1 r4 left | (type) | Undergraduate | 17% | ',
  'p1 r4 left | (type) | Postgraduate | 17% | ',
  'p1 r4 right | (type) | Postgraduate | 17% | ',
  'p1 r5 left | (type) | Undergraduate | 12% | ',
  'p1 r5 left | (type) | Postgraduate | 12% | ',
  'p1 r5 right | (type) | Undergraduate | 17.5% | ',
  'p1 r5 right | (type) | Postgraduate | 17.5% | ',
  'p2 r1 left | (type) | Undergraduate | 13% | 2nd & 3rd Year Progression Commission: 4%',
  'p2 r1 left | (type) | Postgraduate | 13% | 2nd & 3rd Year Progression Commission: 4%',
  'p2 r1 right | (type) | Undergraduate | 14% | ',
  'p2 r1 right | (type) | Postgraduate | 14% | ',
  'p2 r1 right | (type) | DBA | 11% | ',
  'p2 r2 left | (type) |  | TBC | ',
  'p2 r2 right | (type) | Postgraduate | 19% | 10+ Enrolments: 21% [Claimable from the 1st student]',
  'p2 r3 left | Example City University | Foundation | 15% | ',
  'p2 r3 left | Example City University | Year One | 15% | ',
  'p2 r3 left | Sample Metropolitan University | Foundation | 15% | ',
  'p2 r3 left | Sample Metropolitan University | Year One | 15% | ',
  'p2 r3 right | (type) |  | 20% | ',
];

test('a grid of logos and commission cells: one row per level and rate, the cell\'s other lines in Notes, in page and grid order', async () => {
  const { items, boxes } = await readFixture();
  assert.ok(boxes.some((b) => b.kind === 'image'), 'the grey boxes are pictures in the PDF');
  const read = CP.gridRows(items, boxes);
  assert.ok(read, 'the grid is found');
  assert.deepStrictEqual(show(read.rows), EXPECTED);
  assert.deepStrictEqual(read.grid, { cells: 16, pages: 2 });
  assert.deepStrictEqual(read.extra, [], 'the page header, the headings and the footer are left out');
  const text = JSON.stringify(read.rows);
  for (const word of ['INCENTIVES', 'UPDATED', 'PAGE', 'Tel', 'Email', 'Made-Up Street', 'UNIVERSITY', 'STRUCTURE']) assert.ok(!text.includes(word), `no "${word}" in the rows`);
  // A logo cell leaves the University empty, to be typed from the picture; names written in the cell are used.
  assert.strictEqual(read.rows.filter((r) => r.needsUniversity).length, 32);
  assert.ok(read.rows.filter((r) => r.university).every((r) => !r.needsUniversity));
  // Rows of one cell share it (the check window fills their university from the first), and each knows where it is on the page.
  const cells = new Set(read.rows.map((r) => r.cell));
  assert.strictEqual(cells.size, 16);
  const first = read.rows[0];
  assert.deepStrictEqual([first.place.page, first.place.row, first.place.side], [1, 1, 'left']);
  assert.ok(first.place.box.x1 > first.place.box.x0 && first.place.box.y1 > first.place.box.y0, 'the cell\'s outline on the page');
  // The commission is read as before: a rate, or as written.
  assert.deepStrictEqual([read.rows[22].kind, read.rows[22].value], ['percent', 17.5]);
  assert.deepStrictEqual([read.rows[29].kind, read.rows[29].value], ['tiers', undefined], 'TBC is never a number');
});

test('a grid without ruling lines is read from its pictures, and without either from the gaps, to the same rows', async () => {
  const { items, boxes } = await readFixture();
  assert.deepStrictEqual(show(CP.gridRows(items, boxes.filter((b) => b.kind === 'image')).rows), EXPECTED, 'pictures only');
  assert.deepStrictEqual(show(CP.gridRows(items, []).rows), EXPECTED, 'text only');
});

test('an ordinary table (University | Level | Commission) is not a grid: parseRows reads it as before', () => {
  const at = (str, x, y) => ({ str, transform: [10, 0, 0, 10, x, y], width: str.length * 5, height: 10, page: 1 });
  const items = [
    at('University', 40, 700), at('Level', 260, 700), at('Commission', 360, 700),
    at('University of Exampleton', 40, 680), at('UG', 260, 680), at('15%', 360, 680),
  ];
  assert.strictEqual(CP.gridRows(items, []), null);
  // Two columns only, the university as text and no pictures: a table too.
  assert.strictEqual(CP.gridRows([at('University', 40, 700), at('Commission', 300, 700), at('Made Up University', 40, 680), at('12%', 300, 680)], []), null);
  assert.strictEqual(CP.gridRows([], []), null);
});

test('levels as a partner writes them: a plain level by its name, a qualified one as written', () => {
  assert.strictEqual(CP.levelLabel('UG'), 'Undergraduate');
  assert.strictEqual(CP.levelLabel('PG:'), 'Postgraduate');
  assert.strictEqual(CP.levelLabel('Pathway UG'), 'Pathway UG');
  assert.strictEqual(CP.levelLabel('Direct UG'), 'Direct UG');
  assert.strictEqual(CP.levelLabel('MRES'), 'MRes');
  assert.strictEqual(CP.levelLabel('Nursing'), 'Nursing');
  assert.strictEqual(CP.levelLabel('dba'), 'DBA');
  assert.strictEqual(CP.levelLabel('IY1'), 'Year One');
  assert.strictEqual(CP.levelLabel('North Campus'), '');
  assert.strictEqual(CP.levelLabel('WELCOME BONUS'), '');
  assert.strictEqual(CP.plainLevel('Pathway UG'), '');
  assert.strictEqual(CP.plainLevel('ug'), 'Undergraduate');
});

test('saved: a qualified level stays as written, and counts for a student of the level it names', () => {
  const unis = [{ id: 'a1b2c3d4e5f6', name: 'University of Exampleton' }];
  const keep = (level) => CS.cleanRow({ university: 'University of Exampleton', level, commission: '16%' }, unis).level;
  assert.strictEqual(keep('UG'), 'Undergraduate');
  assert.strictEqual(keep('Pathway UG'), 'Pathway UG');
  assert.strictEqual(keep('MRes'), 'MRes');
  assert.strictEqual(keep('Nursing'), 'Nursing');
  const row = (level, commission) => ({ university: 'University of Exampleton', level, commission, ...CP.readCommission(commission), notes: '' });
  const entry = { intake: 'Jan Intake 2027', rows: [row('Pathway UG', '16%'), row('MRes', '9%'), row('Nursing', '10%')] };
  const rate = (course) => CS.ratesFor(entry, { university: 'University of Exampleton', course }, { universities: unis }).map((r) => r.level);
  assert.deepStrictEqual(rate('BSc Computing'), ['Pathway UG'], 'an undergraduate: the Pathway UG row');
  assert.deepStrictEqual(rate('MSc Data Science'), ['MRes'], 'a postgraduate: the MRes row (a postgraduate level)');
  assert.deepStrictEqual(rate(''), ['Pathway UG', 'MRes', 'Nursing'], 'level unknown: every row');
});
