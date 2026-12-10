// Deep live check 5 (10 Dec 2026): a Partner University opened in Partners showed "1 visas" (and would show "1 students", "1 offers")
// under its numbers, where a B2B partner's panel says "1 visa". The words under the numbers follow the number.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'direct-page.js'), 'utf8');

function heroWords(st) {
  const m = /const nums = el\('div', 'bp-hero-nums'\);\n(\s*\[\[st\.students[^\n]*)\n/.exec(src);
  assert.ok(m, 'the hero numbers line is found');
  const el = (tag, cls, text) => ({ tag, cls, text, kids: [], append(...k) { this.kids.push(...k); } });
  const nums = el('div', 'bp-hero-nums');
  // eslint-disable-next-line no-new-func
  new Function('st', 'el', 'num', 'nums', m[1])(st, el, String, nums);
  return nums.kids.map((d) => `${d.kids[0].text} ${d.kids[1].text}`);
}

test('one student, one offer, one visa: the words are singular', () => {
  assert.deepStrictEqual(heroWords({ students: 1, applied: 1, offers: 1, visas: 1 }), ['1 student', '1 applied', '1 offer', '1 visa']);
});

test('more than one, or none: the words are plural', () => {
  assert.deepStrictEqual(heroWords({ students: 13, applied: 10, offers: 8, visas: 0 }), ['13 students', '10 applied', '8 offers', '0 visas']);
});
