// Events and marketing, the upload of an inquiry list (the design "Upload the inquiry list: every line reviewed first", 6 Dec 2026):
// the review opens in its own window with the counts, the intake for new inquiries, every line in a table and one button that says
// what it does. Nothing is saved before that button is pressed, and a change of intake checks the list again (a preview).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(root, 'student-details/events-page.js'), 'utf8');
const page = fs.readFileSync(path.join(root, 'student-details/events.html'), 'utf8');

test('the main button says what it will do', () => {
  const src = js.match(/function doWords\(c\) \{[\s\S]*?\n  \}/)[0];
  const doWords = new Function(`${src}; return doWords;`)();
  assert.strictEqual(doWords({ new: 41, link: 0, update: 6 }), 'Add 41 and update 6');
  assert.strictEqual(doWords({ new: 2, link: 3, update: 1 }), 'Add 2, link 3 and update 1');
  assert.strictEqual(doWords({ new: 0, link: 4, update: 0 }), 'Link 4');
  assert.strictEqual(doWords({ new: 0, link: 0, update: 0 }), '', 'nothing to do: the button says "Nothing new to add" and is off');
});

test('the review is a window; saving happens only on the button, and a new intake asks for a new preview', () => {
  const review = js.slice(js.indexOf('function review({'), js.indexOf("// The review before a list's enquiries are removed"));
  assert.match(review, /dialog\('Review the inquiry list'/);
  assert.match(review, /intake\.addEventListener\('change', async \(\) => \{[\s\S]*?pre = await preview\(intake\.value\)/);
  const saves = review.match(/save\(/g) || [];
  assert.strictEqual(saves.length, 1, 'one save, inside the button');
  assert.match(review, /ok\.addEventListener\('click', async \(\) => \{[\s\S]*?await save\(intake\.value\)/);
  assert.match(js, /preview: \(sheetId\) => api\(`\/api\/activities\/\$\{a\.id\}\/students`, \{ rows, sheetId, preview: true \}\)/);
  // Every kind of line the server can give has its words, so no line shows a bare code.
  ['new', 'link', 'update', 'already', 'other', 'check', 'removed', 'joined', 'problem'].forEach((k) => assert.match(js, new RegExp(`\\b${k}: '`), k));
});

test('the window has its styles, and the dark and Chrome sheets were built after them', () => {
  assert.match(page, /dialog\.p-dialog:has\(\.ev-rv\)/);
  ['dark.css', 'chrome.css'].forEach((f) => assert.ok(fs.readFileSync(path.join(root, 'shared', f), 'utf8').includes('.ev-rv-count.quiet'), f));
});
