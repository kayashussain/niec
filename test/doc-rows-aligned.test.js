// The owner, 10 Dec 2026: a document with two or three files looked untidy ("make it clean, clear, arranged, aligned and
// professional"). Each file is its own line, its View and Change in the same right-hand column as every other document's; a kept
// file never also says "Missing".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const page = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'student-page.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'simple-card.css'), 'utf8');

test('each file of a document is its own line across the words and actions columns', () => {
  assert.match(css, /\.nc-doc-file \{ grid-column: 2 \/ -1 !important; display: grid !important; grid-template-columns: minmax\(0, 1fr\) auto !important;/);
  assert.match(page, /el\('div', 'nc-doc-acts nc-doc-file-acts'\)/);
  assert.match(page, /li\.append\(ic, words, acts, \.\.\.fileLines\)/);
});

test('"Missing" and "Optional" only on a document with no file kept', () => {
  assert.match(page, /if \(!all\.length && docDue\(t\)\) words\.append\(el\('div', 'nc-doc-meta is-missing', 'Missing'\)\)/);
  assert.match(page, /else if \(!all\.length && !t\.required\)/);
});

// The owner, 11 Dec 2026: the viewer "cuts documents, we couldn't see the full document". It fills the screen (sized by the screen,
// allowing for the page's 80% zoom) and opens a PDF fitted to the width with the page list closed.
test('the viewer fills the screen and fits a PDF to its width', () => {
  assert.match(page, /src: `\$\{open\}#navpanes=0&view=FitH`/);
  assert.match(page, /d\.style\.setProperty\('--vz'/);
  assert.match(css, /dialog\.p-dialog\.lg-viewer[^{]*\{ width: calc\(min\(1500px, 100vw - 32px\) \/ var\(--vz, 1\)\) !important;/);
});
