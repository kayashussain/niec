// 10 Dec 2026 (the owner's alert "46 course pages need a look"): the weekly course page check warns only about what was written on a
// page and is gone now. An added later intake, an intake month already past dropping off, or a fee missing only because the list was cut
// at its size is remembered quietly. Warnings written before are judged again by the same rule. Made-up figures.
const test = require('node:test');
const assert = require('node:assert');
const { changesOf, stillChanged } = require('../student-details/course-watch');

const today = new Date('2026-12-10T00:00:00Z');

test('an added intake or fee is no warning; a removed future intake or a removed fee is', () => {
  const before = { fees: [3000, 15000], intakes: ['January 2027', 'September 2027'] };
  assert.deepStrictEqual(changesOf(before, { fees: [3000, 15000, 16000], intakes: ['January 2027', 'September 2027', 'January 2028'] }, today), []);
  assert.deepStrictEqual(changesOf({ ...before, intakes: ['August 2023', 'January 2027'] }, { ...before, intakes: ['January 2027'] }, today), [], 'a past month dropping off');
  assert.match(changesOf(before, { fees: [3000, 16000], intakes: before.intakes }, today).join(' '), /^Fees written on the page were £3,000, £15,000 and are now £3,000, £16,000\.$/);
  assert.match(changesOf(before, { fees: before.fees, intakes: ['September 2027'] }, today).join(' '), /^Intakes written/);
});

test('a fee missing only because the list of 8 was cut is no warning', () => {
  const old8 = [1529, 3000, 6000, 11640, 11940, 13761, 17220, 17700];
  const new8 = [1529, 1940, 1990, 3000, 6000, 11640, 11940, 13761];
  assert.deepStrictEqual(changesOf({ fees: old8, intakes: [] }, { fees: new8, intakes: [] }, today, 8), [], 'lists read before 10 Dec 2026 were cut at 8');
});

test('warnings written before are judged again from their own words', () => {
  const added = { status: 'changed', note: 'Intakes written on the page were January 2027, September 2027 and are now January 2027, September 2027, January 2028.' };
  const removed = { status: 'changed', note: 'Intakes written on the page were January 2027, September 2027 and are now January 2027.' };
  const fee = { status: 'changed', note: 'Fees written on the page were £15,000 and are now £16,000. Intakes written on the page were January 2027 and are now January 2027, January 2028.' };
  assert.strictEqual(stillChanged(added, today), false);
  assert.strictEqual(stillChanged(removed, today), true);
  assert.strictEqual(stillChanged(fee, today), true);
  assert.strictEqual(stillChanged({ status: 'inactive', note: 'The page is gone (the website answered 404).' }, today), true);
  assert.strictEqual(stillChanged({ status: 'changed', note: 'Something else.' }, today), true, 'a note of another kind is kept');
});

test('review: a short list losing its top fee, or a list replaced, is a warning; an old warning is judged at its own day', () => {
  const nine = [1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000];
  assert.notDeepStrictEqual(changesOf({ fees: nine, intakes: [] }, { fees: nine.slice(0, 8), intakes: [] }, today), []);
  const high = [11000, 12000, 13000, 14000, 15000, 16000, 17000, 18000];
  assert.notDeepStrictEqual(changesOf({ fees: high, intakes: [] }, { fees: high.map((n) => n - 10000), intakes: [] }, today), []);
  const june = { status: 'changed', changedAt: '2026-06-01T00:00:00Z', note: 'Intakes written on the page were September 2026, January 2027 and are now January 2027.' };
  assert.strictEqual(stillChanged(june, today), true, 'September 2026 was still ahead when it was removed');
});
