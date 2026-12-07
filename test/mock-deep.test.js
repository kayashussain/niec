// The Mock Team's deep check (the owner, 7 Dec 2026: "so many pop-ups still in the old Chrome look", and a Today "Answer" that led
// nowhere). Every window the Mock and Application Teams open outside the student card is the card's own canvas window (generated from
// student-details/simple-card.css into shared/chrome.css), the Answer window of Bookings is the board H3 window, the toast is in the
// canvas type, and Today's Answer to a mock opens that mock's own window on Bookings.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('every window rule of the card is also written for the teams\' other pages, so the two windows never differ', () => {
  const card = read('student-details/simple-card.css').split('\n').filter((l) => /^html body\.nc-page dialog\.(?:p|ui)-dialog:not\(#nc0\)/.test(l));
  const chrome = read('shared/chrome.css');
  const PRE = 'html.app-chrome:root:not(#cr0):not(#cr1):not(#cr2).app-only body:where(:not(.nc-page)):not(#cw0) ';
  assert.ok(card.length >= 70, 'the card has its window rules');
  for (const line of card) {
    const rest = line.replace(/^html body\.nc-page (dialog\.(?:p|ui)-dialog)(?::not\(#nc\d\))+/, '$1:where(:not(:has(.ig-win)))');
    assert.ok(chrome.includes(PRE + rest.split(' {')[0] + ' {'), `missing in chrome.css: ${line.slice(0, 120)}`);
  }
  // the Mark as done? window's Cancel was Chrome blue (#0b57d0) through a rule of four classes: the shared window carries one id more
  assert.ok(chrome.includes(`${PRE}dialog.p-dialog:where(:not(:has(.ig-win))) .btn {`));
});

test('the Answer window and the toast are drawn in the canvas look, not Chrome\'s', () => {
  const chrome = read('shared/chrome.css');
  assert.match(chrome, /body:not\(#mw0\) dialog\.p-dialog \.mt-ask \.mt-seg > button\[aria-checked="true"\][^{]*\{[^}]*background: #e6f2ea/);
  assert.match(chrome, /body:not\(#mw0\) dialog\.p-dialog \.mt-ask \.p-bar\.mt-ask-bar \{[^}]*border-top: 1px solid #f0f2f5/);
  assert.match(chrome, /\.app-only body:not\(#cw0\) \.ui-toast \{[^}]*font-family: "IBM Plex Sans"/);
  assert.match(read('student-details/all-students.css'), /\.stat-card :is\(\.stat-value, \.stat-label, \.stat-group-title\) \{ font-family: var\(--as-font\) !important/);
});

test('Today\'s Answer to a mock goes to that mock\'s own window, matched to a student or not', () => {
  const api = read('student-details/portal-api.js');
  assert.ok(!/href: '\/bookings' \}/.test(api), 'no Answer button leads to Bookings without opening the window');
  assert.strictEqual((api.match(/href: `\/bookings#answer-\$\{b\.id\}`/g) || []).length, 2);
  // bookings-page.js reads #answer and #answer-<id>, and opens the window of that mock
  const src = read('student-details/bookings-page.js');
  const m = /const answerOf = (\(k\) => [^\n]+);/.exec(src);
  assert.ok(m, 'answerOf is defined');
  const answerOf = vm.runInNewContext(m[1]);
  assert.ok(answerOf('answer'));
  assert.strictEqual(answerOf('answer-dd44ee55ff66')[1], 'dd44ee55ff66');
  assert.strictEqual(answerOf('slots'), null);
  assert.match(src, /askNext\(answerAt\(answerOf\(k\)\)\)/);
  assert.match(src, /const i = answerAt\(openAnswer\);/);
});

test('the Answer window after a mock: Later shows the next mock, but × and Escape close the window (live check, 8 Dec 2026)', () => {
  const src = read('student-details/bookings-page.js');
  assert.match(src, /later\.addEventListener\('click', \(\) => close\('later'\)\)/);
  assert.match(src, /else if \(r === 'later' && data\.waiting\[i \+ 1\]\) askNext\(i \+ 1\);/);
  assert.doesNotMatch(src, /else if \(data\.waiting\[i \+ 1\]\) askNext\(i \+ 1\);/, 'a plain close (× or Escape) must not open the next mock');
});
