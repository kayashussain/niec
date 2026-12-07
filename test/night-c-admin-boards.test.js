// Night review C (7 Dec 2026): Admin's pages held to the canvas boards E1, E2, E4, R1, R2, S1, S3, V2 and D2.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const events = read('student-details/events-page.js');
const chrome = read('shared/chrome.css');

test('E1: the picture of an event says where it ran; "Show them" is underlined', () => {
  const src = events.match(/const iconOf = \(a\) => \{[\s\S]*?\n  \};/)[0];
  const iconOf = new Function(`${src}; return iconOf;`)();
  assert.strictEqual(iconOf({ kind: 'Event', channel: 'Another venue (hall or hotel)' }), 'Venue');
  assert.strictEqual(iconOf({ kind: 'Event', channel: 'Our office' }), 'Talk');
  assert.strictEqual(iconOf({ kind: 'Event', channel: 'A college or school' }), 'Talk');
  assert.strictEqual(iconOf({ kind: 'Event', channel: 'Other' }), 'Sign');
  assert.strictEqual(iconOf({ kind: 'Marketing', channel: 'Social media' }), 'Marketing');
  assert.match(chrome, /\.ev-note-row \.ev-note-show \{ color: #8a4b00 !important; text-decoration: underline/);
});

test('E2: six steps from inquiry to visa, the phone in its own column, "No remark"', () => {
  assert.match(events, /\['Offer', a\.offers\], \['Payment made', a\.paid\], \['CAS issued', a\.cas\], \['Visa issued', a\.visas\]/);
  assert.match(events, /counted from their saved dates, not from the stage/);
  assert.match(events, /\['Student', 'Phone', 'Stage', 'Last contact', 'Remark', ''\]/);
  assert.match(events, /r\.append\(name, phone, stageCell, last, remark, act\)/);
  assert.match(events, /'No remark'/);
  assert.match(read('student-details/events.html'), /\.ev-person \{ display: grid; grid-template-columns: (?:[^;]*?\s){5}[^;]*;/, 'six columns');
});

test('E3, E4: the windows\' × on no grey; the removal review has its foot line, Cancel then the red button at the right', () => {
  assert.match(chrome, /dialog\.p-dialog:has\(\.ev-win\) > \.p-dialog-head \.p-x \{ background: transparent !important; \}/);
  const removal = events.slice(events.indexOf('function removal('), events.indexOf('// ---- add or change one ----'));
  assert.match(removal, /el\('div', 'ev-actions ev-rv-foot ev-rm-foot'\); actions\.append\(el\('span', 'p-muted'[^)]*\), el\('span', 'ev-rv-gap'\), h\('button', \{ class: 'btn'[^)]*\}, 'Cancel'\), ok\)/);
});

test('R1, R2: "42 · 15 visas" on one line; "working together since"', () => {
  assert.match(chrome, /\.bp-num-cell small::before \{ content: "\\00a0\\00b7\\00a0" !important; \}/);
  assert.match(read('student-details/b2b-page.js'), /working together since/);
});

test('S1, S3: "Never" grey; "This device" where the other rows have Log out', () => {
  const users = read('student-details/users.js');
  assert.match(users, /<span class="us-never">Never<\/span>/);
  assert.match(users, /<span class="us-this">This device<\/span>/);
  const css = read('shared/canvas-users.css');
  assert.match(css, /\.us-never \{ color: #69707c !important; \}/);
});

test('V2: a backup is its day in words, its kind and time under it, then what it holds, its size and the buttons', () => {
  assert.match(read('student-details/activity.html'), /<thead><tr><th>Backup<\/th><th>Holds<\/th><th>Size<\/th>/);
  const js = read('student-details/activity.js');
  assert.match(js, /tr\.append\(name, holds, el\('td', '', size\(b\.bytes\)\), act\)/);
  assert.match(js, /students \\u00b7 \$\{num\(c\.facts\)\} universities \\u00b7/);
  assert.doesNotMatch(js.slice(js.indexOf('// ---- Restore data'), js.indexOf('// The off-site copy')), /colSpan = 6/);
});

test('D2: an opened task\'s "..." menu opens upwards so Remove the task is never cut off, and it is red', () => {
  assert.match(chrome, /body :is\(\.dt-col, \.tda-panel\) \.tdx-actions \.td-menu \{ top: auto !important; bottom: calc\(100% \+ 6px\) !important; \}/);
  assert.match(chrome, /body \.td-menu \.td-menu-item\.danger \{ color: #b42318 !important; \}/);
});
