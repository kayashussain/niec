// The Follow-up Team's view, the full pass of 7 Dec 2026 (boards F1-F3, X3; answers 38, 40, 41). Checked without a browser; the
// pages were measured against the boards in the demo as sunita at 910, 1366 and 2040 px.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('Universities: a Hold or Withdrawn student is shortlisted, but the tray says why the courses cannot go on yet (answer 41)', () => {
  const ff = read('student-details/fact-finder.js');
  assert.match(ff, /state\.canSend = !\(r\.can && r\.can\.sendCourses === false\);/, 'the card says whether the courses may be sent');
  assert.match(ff, /state\.canSend === false \? \['Assign to the Application Team: Admin brings the student back first', \(\) => say\(\(root\.TeamRules && root\.TeamRules\.FOLLOWUP_SEND_REFUSAL\)/);
  assert.match(ff, /state\.canSend !== false \? \['Assign to the Application Team', \(\) => assign\(/, 'everyone else assigns as before');
  assert.match(read('shared/teams.js'), /const FOLLOWUP_SEND_REFUSAL = 'This student is on Hold or Withdrawn\./);
});

test('All Students of the Follow-up Team: typed notes regular, headings wrap, the narrow grid has no auto column', () => {
  const chrome = read('scripts/build-chrome.js');
  assert.match(chrome, /\$\{A\} \$\{FU\} :is\(\.fu-strip textarea, \.fu-thread \.tk-input\) \{ font-weight: 400; \}/);
  assert.match(chrome, /\$\{A\} \$\{FU\} \.fu-row\.head > \* \{ white-space: normal; line-height: 1\.3; \}/);
  assert.doesNotMatch(chrome, /\.fu-row\.live \{ grid-template-columns: [^}]*minmax\(0, 2fr\) auto; \}/, 'an auto column puts the headings out of line with the rows');
});
