// The overnight live check (11 Dec 2026): the Mock Team's card offered "Next step: Record offer", which only the Application Team (and
// Admin, the Manager, a branch on its own students) may do. The card's Next step offers only what this account may do.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const page = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'student-page.js'), 'utf8');

test('Next step is offered only when the account may do it', () => {
  assert.match(page, /if \(step && step\.apps && ed\.application === false\) step = null;/);
  assert.match(page, /else if \(step && step\.edit && ed\.profile === false\) step = null;/);
  assert.match(page, /else if \(step && step\.col && Array\.isArray\(data\.can\.cols\) && !data\.can\.cols\.includes\(step\.col\)\) step = null;/);
});
