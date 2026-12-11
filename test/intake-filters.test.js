// The owner, 7 Dec 2026: the intakes hold every start month (January: Jan to Mar; April/May: Apr to Aug; September: Sep to Dec), the
// Universities pages filter by start month, and a search shows only the places still open for applications unless that is turned off.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const W = require('../student-details/intake-window');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const DEC = new Date('2026-12-07T06:00:00Z');

test('every month of the year belongs to exactly one intake', () => {
  const all = W.SEASONS.flatMap((s) => s.months).sort((a, b) => a - b);
  assert.deepStrictEqual(all, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepStrictEqual(W.byCode('2027-01', DEC).names, ['January', 'February', 'March']);
  assert.deepStrictEqual(W.byCode('2027-05', DEC).names, ['April', 'May', 'June', 'July', 'August']);
  assert.deepStrictEqual(W.byCode('2027-09', DEC).names, ['September', 'October', 'November', 'December']);
  assert.deepStrictEqual(W.byCode('2027-05', DEC).starts, ['April 2027', 'May 2027', 'June 2027', 'July 2027', 'August 2027']);
});

test('Universities: a Start month filter and an Open for applications toggle, on by default and remembered', () => {
  const page = read('student-details/universities-page.js');
  // 11 Dec 2026 (the owner: "make it strong"): Qualification, Tuition fee, Scholarship and Apply by joined Start month and Study mode.
  assert.match(page, /QUICK = \[\['intake', 'Start month'\], \['level', 'Qualification'\], \['mode', 'Study mode'\], \['fee', 'Tuition fee'\], \['sch', 'Scholarship'\], \['closing', 'Apply by'\]\]/);
  assert.match(page, /\['intake', 'Start month', /, 'Start month is a tab in All filters too');
  assert.match(page, /openOnly: true/);
  assert.match(page, /localStorage\.getItem\('sr360UnisOpenOnly'\) !== '0'/);
  assert.match(page, /\(skip === 'open' \|\| !S\.openOnly \|\| !u\.closed\)/, 'only a place closed for the intake is left out; no date known stays');
  assert.match(page, /'Open for applications'/);
  assert.match(page, /closed \$\{closedHidden === 1 \? 'university' : 'universities'\} too/, 'an empty list offers the closed universities (answer 82.3)');
  assert.match(read('student-details/universities-green.css'), /\.us-open\.is-on \{ background: var\(--uv-green-s/);
});
