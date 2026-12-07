// Night review round 2 (7 Dec 2026), the student card, the teams' Today, Ctrl K and Bookings against the canvas boards (N1-N6, T1,
// H2, H3, W1-W4, X1-X3, K1-K4): the differences found and fixed, kept fixed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const CARD_WIN = 'html body.nc-page dialog.p-dialog:not(#nc0):not(#nc1):not(#nc2):not(#nc3):not(#nc4):not(#nc5)';

test("a window's grey sentence is the board's 13px, and its questions sit 16px apart", () => {
  const css = read('student-details/simple-card.css');
  assert.ok(css.includes(`${CARD_WIN} p.p-small { font-size: 13px !important; line-height: 18px !important; }`), 'it was 16px, larger than the labels');
  assert.ok(css.includes(`${CARD_WIN} .p-form > .p-field { margin-bottom: 0 !important; }`), 'the form gap alone, not a 12px margin on top');
  // The same lines reach the Application and Mock Teams' other pages (build-chrome.js, CARD_WINDOWS).
  const chrome = read('shared/chrome.css');
  assert.match(chrome, /\.app-only body:where\(:not\(\.nc-page\)\):not\(#cw0\) dialog\.p-dialog:where\(:not\(:has\(\.ig-win\)\)\) p\.p-small \{ font-size: 13px/);
});

test("Mark as done? on the card names the task as a plain title with a hairline, not on Chrome's pale blue", () => {
  const css = read('student-details/simple-card.css');
  const rule = css.split('\n').find((l) => l.startsWith(`${CARD_WIN} .td-done-task {`));
  assert.ok(rule, 'the rule is there');
  assert.match(rule, /background: transparent !important/);
  assert.match(rule, /border-radius: 0 !important/);
  assert.match(rule, /border-bottom: 1px solid #f0f2f5 !important/);
});

test('Ctrl K asks for the wider list (every student the team may open), the other finders do not', () => {
  assert.match(read('shared/header.js'), /fetch\('\/api\/students\/search\?wide=1&q=' \+ encodeURIComponent\(q\)/);
  assert.doesNotMatch(read('student-details/branch-today.js'), /wide=1/);
  const api = read('student-details/portal-api.js');
  assert.match(api, /searchStudents\(req\.user, \(query\(\)\.get\('q'\) \|\| ''\)\.slice\(0, 100\), \{ wide: query\(\)\.get\('wide'\) === '1' \}\)/);
  assert.match(api, /Teams\.sheetViewFor\(user, wb\)/);
});

test("the booking page asks before cancelling in the canvas's own question, not the browser's grey box", () => {
  const js = read('student-details/book-page.js');
  assert.doesNotMatch(js, /window\.confirm/);
  assert.match(js, /if \(!\(await ask\(\)\)\) return;/);
  assert.match(js, /'Keep it'/);
  assert.match(js, /'Cancel the mock'/);
  const css = read('student-details/book.css');
  assert.match(css, /\.bk-ask \{[^}]*border-radius: 14px/);
  assert.match(css, /\.bk-go\.bk-go-danger \{ background: #b42318; \}/);
});
