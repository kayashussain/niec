// Reading a commission structure (answer 72, the owner, 10 Dec 2026): student-details/commission-parse.js turns the text of a partner's
// PDF into University, Level, Commission and Notes for Admin to check before saving. Every table here is made up.
const test = require('node:test');
const assert = require('node:assert');
const { linesFromItems, parseRows, readCommission, levelOf } = require('../student-details/commission-parse');

const pick = (rows) => rows.map((r) => [r.university, r.level, r.commission, r.kind, r.value === undefined ? null : r.value].join(' | '));

test('one commission as written: a percentage, an amount, tiers, a range, words', () => {
  assert.deepStrictEqual(readCommission('15%'), { kind: 'percent', value: 15 });
  assert.deepStrictEqual(readCommission('12.5 %'), { kind: 'percent', value: 12.5 });
  assert.deepStrictEqual(readCommission('GBP 2,000'), { kind: 'amount', value: 2000, currency: 'GBP' });
  assert.deepStrictEqual(readCommission('£1,500 per student'), { kind: 'amount', value: 1500, currency: 'GBP' });
  assert.deepStrictEqual(readCommission('£1,500 for 1-5 students'), { kind: 'tiers' }, 'a band of students makes it text');
  assert.deepStrictEqual(readCommission('£1,500'), { kind: 'amount', value: 1500, currency: 'GBP' });
  assert.deepStrictEqual(readCommission('2000 GBP'), { kind: 'amount', value: 2000, currency: 'GBP' });
  assert.deepStrictEqual(readCommission('10% (1-5 students), 12% (6+)'), { kind: 'tiers' });
  assert.deepStrictEqual(readCommission('10-15%'), { kind: 'tiers' });
  assert.deepStrictEqual(readCommission('15% + £500 bonus'), { kind: 'percent', value: 15 });
  assert.deepStrictEqual(readCommission('As per agreement'), { kind: 'tiers' });
  assert.strictEqual(readCommission('150%').kind, 'tiers', 'no percentage above 100 is read as a rate');
});

test('levels: UG, PG, Foundation, Pre-Masters and All', () => {
  assert.strictEqual(levelOf('UG'), 'Undergraduate');
  assert.strictEqual(levelOf('Postgraduate Taught'), 'Postgraduate');
  assert.strictEqual(levelOf('International Foundation Year'), 'Foundation');
  assert.strictEqual(levelOf('Pre-Masters Programme'), 'Pre-Masters');
  assert.strictEqual(levelOf('All programmes'), 'All');
  assert.strictEqual(levelOf('UG & PG'), 'All');
  assert.strictEqual(levelOf('Notes'), '');
});

test('layout 1: one university per row with a percentage, and a title and a footer outside the table', () => {
  const { rows, extra } = parseRows([
    'Example Partner Ltd · Commission structure · September 2026',
    ['University', 'Commission', 'Notes'],
    ['University of Exampleton', '15%', 'Paid after census'],
    ['Made Up Metropolitan University', '12.5%', ''],
    ['Sample College London', '10%', 'Minimum 3 students'],
    'All rates are of the first year tuition fee after scholarship.',
  ]);
  assert.deepStrictEqual(pick(rows), [
    'University of Exampleton |  | 15% | percent | 15',
    'Made Up Metropolitan University |  | 12.5% | percent | 12.5',
    'Sample College London |  | 10% | percent | 10',
  ]);
  assert.strictEqual(rows[0].notes, 'Paid after census');
  assert.strictEqual(rows[2].notes, 'Minimum 3 students');
  assert.deepStrictEqual(extra, ['Example Partner Ltd · Commission structure · September 2026', 'All rates are of the first year tuition fee after scholarship.']);
});

test('layout 2: a university with several levels (the name once, then one line per level)', () => {
  const { rows } = parseRows([
    ['Institution', 'Level', 'Rate', 'Remarks'],
    ['University of Exampleton', 'Undergraduate', '15%', ''],
    ['', 'Postgraduate', '12%', 'Excluding MBA'],
    ['', 'Pre-Masters', '£1,000', ''],
    ['Fictional University', 'All programmes', '14%', 'Bonus £300 after 10 students'],
  ]); // a blank university cell is the one above it (a merged cell in the PDF)
  assert.deepStrictEqual(pick(rows), [
    'University of Exampleton | Undergraduate | 15% | percent | 15',
    'University of Exampleton | Postgraduate | 12% | percent | 12',
    'University of Exampleton | Pre-Masters | £1,000 | amount | 1000',
    'Fictional University | All | 14% | percent | 14',
  ]);
  assert.strictEqual(rows[1].notes, 'Excluding MBA');
  assert.strictEqual(rows[3].notes, 'Bonus £300 after 10 students');
});

test('layout 2b: a university heading over its levels, no table heading, levels and rates in one cell', () => {
  const { rows } = parseRows([
    'University of Exampleton',
    ['UG', '15%'],
    ['PG', '12%'],
    'Sample University',
    ['Undergraduate: 13%, Postgraduate: 11%'],
  ]);
  assert.deepStrictEqual(pick(rows), [
    'University of Exampleton | Undergraduate | 15% | percent | 15',
    'University of Exampleton | Postgraduate | 12% | percent | 12',
    'Sample University | Undergraduate | 13% | percent | 13',
    'Sample University | Postgraduate | 11% | percent | 11',
  ]);
});

test('layout 3: tiers by student count, in one cell and on separate lines', () => {
  const { rows } = parseRows([
    ['University', 'Students', 'Commission'],
    ['University of Exampleton', '1-5 students', '10%'],
    ['', '6+ students', '12%'],
    ['Made Up University', '', '10% (1-5 students), 12% (6+)'],
  ]);
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[0].university, 'University of Exampleton');
  assert.strictEqual(rows[0].commission, '10% (1-5 students), 12% (6+ students)');
  assert.strictEqual(rows[0].kind, 'tiers');
  assert.strictEqual(rows[0].value, undefined, 'tiers are never one number');
  assert.strictEqual(rows[1].kind, 'tiers');
});

test('layout 4: fixed amounts in GBP', () => {
  const { rows } = parseRows([
    ['Partner institution', 'Programme', 'Commission payable (GBP)'],
    ['Exampleton International College', 'Foundation', 'GBP 1,500'],
    ['Exampleton International College', 'Pre-Masters', '£2,000'],
    ['Sample University', 'UG', '2,250 GBP'],
  ]);
  assert.deepStrictEqual(rows.map((r) => [r.level, r.kind, r.value, r.currency]), [
    ['Foundation', 'amount', 1500, 'GBP'], ['Pre-Masters', 'amount', 2000, 'GBP'], ['Undergraduate', 'amount', 2250, 'GBP'],
  ]);
});

test('layout 5: a heading per country, then rows', () => {
  const { rows, extra } = parseRows([
    ['Institution', 'Level', 'Commission'],
    'United Kingdom',
    ['University of Exampleton', 'UG', '15%'],
    ['Made Up University', 'PG', '13%'],
    'Australia',
    ['Fictional Institute of Technology', 'All', '20%'],
  ]);
  assert.deepStrictEqual(pick(rows), [
    'University of Exampleton | Undergraduate | 15% | percent | 15',
    'Made Up University | Postgraduate | 13% | percent | 13',
    'Fictional Institute of Technology | All | 20% | percent | 20',
  ]);
  assert.deepStrictEqual(extra, [], 'the country headings are not rows and not notes');
});

test('pdf.js pieces -> lines and cells by position, a wrapped university name joined to its row', () => {
  const at = (str, x, y, w) => ({ str, transform: [10, 0, 0, 10, x, y], width: w === undefined ? str.length * 5 : w, height: 10, page: 1 });
  const items = [
    at('University', 40, 700), at('Level', 260, 700), at('Commission', 360, 700), at('Notes', 470, 700),
    at('University of the West of', 40, 680), at('UG', 260, 680), at('15%', 360, 680), at('Paid in March', 470, 680),
    at('Exampleton', 40, 669),
    at('Sample', 40, 650), at('University', 75, 650), at('PG', 260, 650), at('12%', 360, 650),
  ];
  const lines = linesFromItems(items);
  assert.deepStrictEqual(lines[0].cells.map((c) => c.text), ['University', 'Level', 'Commission', 'Notes']);
  assert.deepStrictEqual(lines[3].cells.map((c) => c.text), ['Sample University', 'PG', '12%'], 'two pieces close together are one cell');
  const { rows } = parseRows(lines);
  assert.deepStrictEqual(pick(rows), [
    'University of the West of Exampleton | Undergraduate | 15% | percent | 15',
    'Sample University | Postgraduate | 12% | percent | 12',
  ]);
  assert.strictEqual(rows[0].notes, 'Paid in March');
});

test('a PDF with no text gives no lines and no rows', () => {
  assert.deepStrictEqual(linesFromItems([]), []);
  assert.deepStrictEqual(linesFromItems([{ str: '   ', transform: [1, 0, 0, 1, 0, 0] }]), []);
  assert.deepStrictEqual(parseRows([]), { rows: [], extra: [] });
});

test('a commission cell wrapped onto a second line stays one commission', () => {
  const at = (str, x, y) => ({ str, transform: [10, 0, 0, 10, x, y], width: str.length * 5, height: 10, page: 1 });
  const lines = linesFromItems([
    at('University', 40, 700), at('Level', 260, 700), at('Commission', 360, 700),
    at('Made Up University', 40, 680), at('UG', 260, 680), at('10% (1-5 students),', 360, 680),
    at('12% (6+)', 360, 668),
    at('Sample University', 40, 645), at('PG', 260, 645), at('12%', 360, 645),
  ]);
  const { rows } = parseRows(lines);
  assert.deepStrictEqual(rows.map((r) => [r.university, r.commission, r.kind]), [
    ['Made Up University', '10% (1-5 students), 12% (6+)', 'tiers'], ['Sample University', '12%', 'percent'],
  ]);
});
