// Deep live check 5 (10 Dec 2026): a Partner University opened in Partners showed "1 visas" (and would show "1 students", "1 offers")
// under its numbers, where a B2B partner's panel says "1 visa". The words follow the number.
// Answer 87 (11 Dec 2026, design B): a partner's own page names each number above it ("Students, Jan 2027", "Applied", "Offers",
// "Visas"), so no word follows a number there; the list's students-to-visa line does ("1 visa of 13 · 10 offers"), and it is checked here.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'partners-list.js'), 'utf8');
const win = {};
// eslint-disable-next-line no-new-func
new Function('window', 'document', src)(win, {});
const words = win.PartnersList.visaWords;

test('one student, one offer, one visa: the words are singular', () => {
  assert.strictEqual(words(1, 1, 1), '1 visa of 1 · 1 offer');
  assert.strictEqual(words(13, 1, 10), '1 visa of 13 · 10 offers');
});

test('more than one, or none: the words are plural', () => {
  assert.strictEqual(words(2, 2, 0), '2 visas of 2');
  assert.strictEqual(words(8, 0, 3), 'No visa yet · 3 offers');
  assert.strictEqual(words(0, 0, 0), 'No students yet');
});

test('a university\'s page names its numbers above them, in the intake chosen', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'direct-page.js'), 'utf8');
  assert.match(page, /label: season \? `Students, \$\{sLabel\}` : 'Students'/);
  for (const w of ["label: 'Applied'", "label: 'Offers'", "label: 'Visas'"]) assert.ok(page.includes(w), w);
});
