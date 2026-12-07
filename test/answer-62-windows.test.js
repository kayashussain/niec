// The owner, 7 Dec 2026 (answer 62): "Mark as done?" has the close cross as every window, and a long window keeps its buttons in sight
// while its body scrolls (Edit profile, Payment, Mock).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('Mark as done? no longer hides its close cross', () => {
  assert.ok(!/dialog\.td-done-app \.p-dialog-head \.p-x \{ display: none; \}/.test(read('shared/theme.css')));
});

test('a window\'s buttons stick to the foot of its scrolling body, on the card and on every other page', () => {
  const card = read('student-details/simple-card.css');
  assert.match(card, /\.p-dialog-body \.p-dialog-foot \{ position: sticky !important; bottom: 0 !important;/);
  assert.ok(!/\.p-dialog-body \.p-dialog-foot \{ position: static/.test(card), 'no rule sets it back to static');
  assert.match(read('shared/chrome.css'), /dialog\.p-dialog \.p-dialog-body \.p-dialog-foot \{ position: sticky !important; bottom: 0 !important;/);
});
