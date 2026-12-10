// The review of real daily work under answers 64 to 70 (10 Dec 2026), done in the browser as each person.
//   1. Admin moving a student's source out of a branch (answer 70, point 3) is told about the open tasks still given to that branch:
//      the branch no longer sees them (point 4), so the question says how many and to reassign them in Tasks after saving.
//   2. "Not a partner" on B2B partners asks in plain words (it read "ARUC is not a B2B partner? It is hidden from the list.").
//   3. Mark as done on an application already recorded on the card shows the recorded day (another day was saved as a note).
//   4. The chosen filters under the Universities search ("Selected: Undergraduate ×") were the only Chrome blue on the green page.
// Words and look only; no right, workflow or stored data changes.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const F = require('../student-details/card-fields');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'student-details', f), 'utf8');

test('leaving a branch with open tasks given to it: the question says how many and to reassign them', () => {
  const open = { 'Chitwan Branch': 5 };
  assert.strictEqual(F.sourceChange({ source: 'Chitwan Branch' }, { source: 'Palpa Branch' }, [], open).tasks,
    'Chitwan Branch has 5 open tasks on this student, and will no longer see them: reassign them in Tasks after saving.');
  assert.strictEqual(F.sourceChange({ source: 'Chitwan Branch' }, { source: 'Visitor' }, ['Chitwan Branch'], { 'Chitwan Branch': 1 }).tasks,
    'Your branch has an open task on this student, and will no longer see it: press Cancel and reassign it in Tasks first.', 'the branch loses the card on saving');
  // No line when the branch stays, when the old branch has no open task, or when the student comes into a branch from elsewhere.
  assert.strictEqual(F.sourceChange({ source: 'Chitwan Branch' }, { source: 'Palpa Branch' }, [], {}).tasks, '');
  assert.strictEqual(F.sourceChange({ source: 'Visitor' }, { source: 'Chitwan Branch' }, [], { 'Chitwan Branch': 2 }).tasks, '');
  assert.strictEqual(F.sourceChange({ source: 'Chitwan Branch' }, { source: 'Chitwan Branch', detail: 'x' }, [], open), null);
});

test('the card counts the open tasks of each branch and shows the line in "Change the source?"', () => {
  const page = read('student-page.js');
  assert.match(page, /F\.sourceChange\(before, after, mine, openTasks\)/);
  assert.match(page, /filter\(\(t\) => !t\.done\)/);
  assert.match(page, /sc-source-tasks/);
});

test('"Not a partner" asks in plain words, naming the amber sign', () => {
  const b2b = read('b2b-page.js');
  assert.doesNotMatch(b2b, /is not \$\{KIND === 'agents' \? 'an agent' : 'a B2B partner'\}\? It is hidden from the list/);
  assert.match(b2b, /title: `Mark \$\{x\.name\} as/);
  assert.match(b2b, /show an amber ⚠ until the right partner is chosen/);
});

test('Mark as done on an application already recorded says so, in a line the Application Team sees, choosing nothing', () => {
  const ui = read('portal-ui.js');
  const at = ui.indexOf('Already recorded on the card: applied on');
  assert.ok(at > 0, 'the line is there');
  const line = ui.slice(ui.lastIndexOf('\n', at), ui.indexOf('\n', at));
  assert.match(line, /td-done-known/, 'its own class: td-done-now is hidden in the Application Team\'s window');
  assert.doesNotMatch(line, /td-done-now/);
  // The day box and the answer stay empty (the 16 Nov 2026 rule): nothing in the new lines sets a value.
  const block = ui.slice(ui.indexOf('const known = tc.university'), at + 400);
  assert.doesNotMatch(block, /dayF\.input\.value\s*=|\.choose\(|value: known/);
  const theme = fs.readFileSync(path.join(__dirname, '..', 'shared', 'theme.css'), 'utf8');
  assert.doesNotMatch(theme, /td-done-known[^{]*\{[^}]*display:\s*none/);
});

test('the chosen filters on Universities are in the page\'s green, not the Chrome blue', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'universities-green.css'), 'utf8');
  assert.match(css, /#uvBody#uvBody#uvBody#uvBody#uvBody#uvBody #usChips \.us-chip \{ background: var\(--uv-green-s\) !important; color: var\(--uv-green-t\) !important;/);
  assert.match(css, /#usChips \.us-chip-x \{ background: rgba\(20, 83, 45, \.12\) !important; color: var\(--uv-green-t\) !important; \}/);
});
