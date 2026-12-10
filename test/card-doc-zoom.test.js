// The live review of 10 Dec 2026: at 150% zoom (910px) a document with a file had about 85px for its name beside View, Download and
// Replace, and "Letter of Recommendation" broke inside the word. From 901px to 1040px the three words sit under the name; at a laptop's
// width (1366px) the row keeps its three columns.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

test('a document row puts its words under the name between 901px and 1040px only', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'simple-card.css'), 'utf8');
  const at = css.indexOf('@media (min-width: 901px) and (max-width: 1040px) {');
  assert.ok(at > 0, 'the zoomed rule is there');
  const block = css.slice(at, css.indexOf('\n}\n', at));
  assert.match(block, /\.nc \.nc-doc \{ grid-template-columns: 24px minmax\(0, 1fr\) !important; \}/);
  assert.match(block, /\.nc \.nc-doc-acts \{ grid-column: 2 !important; \}/);
  // the laptop row is unchanged
  assert.match(css, /#view#view#view#view#view\.nc \.nc-doc \{ display: grid !important; grid-template-columns: 28px minmax\(0, 1fr\) auto !important;/);
});
