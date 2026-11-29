// Version 1.0, the speed upgrade (29 Nov 2026): guards so the slow patterns found then do not come back.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const CSS = ['shared/theme.css', 'shared/apple.css', 'shared/dark.css', 'shared/header.css', 'shared/ui.css', 'student-details/style.css', 'student-details/portal.css', 'student-details/student-card.css'];

test('no style rule asks the whole page whether it holds the sheet, the card bar or the Apply through header (each made every change on a page slow)', () => {
  for (const file of CSS) {
    const css = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const slow of [':has(#sheet)', ':has(.p-embed-bar)', ':has(.niec-header[data-page="apply-through"])', '.td-hello:has(']) {
      assert.ok(!css.includes(slow), `${file} uses ${slow}: mark the page in its HTML and use :is(.marker, ...) instead`);
    }
  }
});

test('the pages carry the marks those rules use instead', () => {
  assert.match(read('student-details/index.html'), /<html[^>]*class="[^"]*\bsr360-sheet\b/);
  assert.match(read('student-details/index.html'), /<body[^>]*class="[^"]*\bsr360-sheet\b/);
  assert.match(read('student-details/student.html'), /<body[^>]*class="[^"]*\bsr360-card\b/);
  assert.match(read('student-details/apply-through.html'), /<body[^>]*class="[^"]*\bsr360-apply-through\b/);
  assert.ok(read('student-details/today-page.js').includes("classList.add('td-has-bell')"));
});

test('only the sheet page holds #sheet, so its mark stands for it exactly', () => {
  const pages = fs.readdirSync(path.join(ROOT, 'student-details')).filter((f) => f.endsWith('.html'));
  const withSheet = pages.filter((f) => /id="sheet"/.test(read('student-details/' + f)));
  assert.deepStrictEqual(withSheet, ['index.html']);
});

test('the sheet reads the page font once, not once per column (that recalculated the whole page each time)', () => {
  const app = read('student-details/app.js');
  const calls = app.match(/getComputedStyle\(document\.body\)/g) || [];
  assert.strictEqual(calls.length, 1, 'one cached read, in bodyFont()');
});

test('the live check runs one at a time and waits for the sheet to load', () => {
  const app = read('student-details/app.js');
  assert.ok(app.includes('if (!sheets.length) return Promise.resolve();'));
  assert.ok(app.includes('if (checking) { checkAgain = true; return checking; }'));
});
