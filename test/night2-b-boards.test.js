// Night review 2 (7 Dec 2026), reviewer B: the real pages compared with the canvas boards A1-A4, P1-P4, U1-U8, G1-G4, F1-F3, H1, B2.
// Each difference fixed is held here (the screenshots of 1366, 910 and 2040 wide were checked by hand).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const I6 = '#uvBody'.repeat(6);

test('U2: a closing date is red up to 5 days, amber up to 14 (the "Closing in 14 days" chip), grey after', () => {
  const js = read('student-details/universities-page.js');
  const m = js.match(/const urgency = \(days\) => \((.*)\);/);
  assert.ok(m, 'urgency rule');
  const urgency = new Function('days', `return (${m[1]});`);
  assert.strictEqual(urgency(0), 'is-urgent');
  assert.strictEqual(urgency(5), 'is-urgent');
  assert.strictEqual(urgency(6), 'is-soon');
  assert.strictEqual(urgency(14), 'is-soon');
  assert.strictEqual(urgency(18), '');
});

test('U3, U7, U8, G2: window closes are the drawn 16px cross, not the small "×" letter', () => {
  const js = read('student-details/universities-page.js');
  assert.match(js, /close: '<svg viewBox="0 0 24 24" width="16" height="16"[^']*M6 6l12 12M18 6L6 18/);
  assert.match(js, /x\.append\(svg\(ICON\.close\)\)/);
  const css = read('student-details/universities-green.css');
  assert.ok(css.includes(`${I6} dialog.p-dialog:not(#uv0) .p-x { font-size: 0 !important; color: transparent !important;`));
  assert.match(read('scripts/build-chrome.js'), /\$\{IG_DLG\}:has\(\.ig-win\) \.p-dialog-head \.p-x \{[^}]*M6 6l12 12M18 6L6 18[^}]*font-size: 0;/);
});

test('U4: Entry requirements are the levels side by side, each a table of name | words rows', () => {
  const css = read('student-details/universities-green.css');
  assert.ok(css.includes(`${I6} .up-section:has(> .up-level) { display: grid !important; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr))`));
  assert.ok(css.includes(`${I6} .up-level .up-money-tile, ${I6} .up-level .up-req { display: grid !important; grid-template-columns: 150px minmax(0, 1fr)`));
  assert.ok(css.includes(`${I6} .up-level .up-req li::before { display: none !important; }`));
});

test('P4: the intake list in regular weight, the chosen intake 600 in green; A2: Hide numbers stays green under the pointer', () => {
  const css = read('student-details/all-students.css');
  assert.match(css, /\.as-intake-row \.sheet-tab-label \{ font-weight: inherit !important; color: inherit !important;/);
  assert.match(css, /\.as-intake-row\[aria-selected="true"\] \{ background: var\(--as-pale\); color: var\(--as-green\); font-weight: 600; \}/);
  assert.match(css, /\.btn\.as-btn\.on:hover:not\(:disabled\) \{ border-color: var\(--as-btn\) !important; background: var\(--as-pale\) !important;/);
});

test("F1: the Follow-up list's phone and WhatsApp links are regular weight in green", () => {
  assert.match(read('scripts/build-chrome.js'), /\.fu-phone a, \$\{A\} \$\{FU\} a\.fu-phone \{ color: #166534; font-weight: 400;/);
});
