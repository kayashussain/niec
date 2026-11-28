// The towns and distances behind the Universities "Where" and "How far" search (council review, 29 Nov 2026: they had no test).
const test = require('node:test');
const assert = require('node:assert');
const P = require('../student-details/uk-places');

test('a typed town or postcode is found, anything else is not', () => {
  assert.strictEqual(P.find('london').name, 'London');
  assert.strictEqual(P.find('  Manchester ').name, 'Manchester');
  const pc = P.find('m1 1ae');
  assert.ok(pc && pc.postcode, 'a whole postcode is a place');
  assert.strictEqual(pc.name, 'M1 1AE');
  assert.ok(P.find('M1') && P.find('M1').postcode, 'the first half of a postcode is a place too');
  assert.strictEqual(P.find(''), null);
  assert.strictEqual(P.find('Kathmandu'), null);
});

test('a city line gives every campus town once, in order', () => {
  const names = P.campuses('London / Manchester, and London again').map((c) => c.name);
  assert.deepStrictEqual(names, ['London', 'Manchester']);
  assert.deepStrictEqual(P.campuses(''), []);
  P.campuses('Birmingham').forEach((c) => assert.ok(typeof c.lat === 'number' && typeof c.lon === 'number' && c.country));
});

test('miles between two towns are right to within a few miles', () => {
  const d = P.miles(P.find('London'), P.find('Manchester'));
  assert.ok(d > 150 && d < 175, `London to Manchester is about 163 miles, got ${d}`);
  assert.strictEqual(P.miles(P.find('Leeds'), P.find('Leeds')), 0);
  const e = P.miles(P.find('Edinburgh'), P.find('Glasgow'));
  assert.ok(e > 35 && e < 50, `Edinburgh to Glasgow is about 42 miles, got ${e}`);
});
