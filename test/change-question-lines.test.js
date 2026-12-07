// "Make this change?" (All Students and Incentive) in the canvas window look: a hairline under the title and over the buttons (7 Dec 2026).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
test('the change question has its lines on All Students and on Incentive', () => {
  for (const f of ['student-details/all-students.css', 'shared/canvas-incentive.css']) {
    const s = read(f);
    assert.match(s, /\.eg-box :is\(h2, h3\) \{ margin: 0 !important; padding: 18px 20px 14px !important; border-bottom: 1px solid #f0f2f5 !important;/, f);
    assert.match(s, /\.eg-box \.eg-actions \{ margin: 0 !important; padding: 14px 20px 18px !important; border-top: 1px solid #f0f2f5 !important;/, f);
  }
});
