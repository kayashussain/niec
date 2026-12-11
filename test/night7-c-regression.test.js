// The night 7 regression sweep (7 Dec 2026, reviewer C): the faults found after ten night branches were merged together, held here.
//   1 The question boxes (NiecUI.confirm: Restore this backup?, Clear all saved activity?, Remove this task?, Leave without saving? ...)
//     had no line under their title and none over their buttons, where every other window in the canvas look has both.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('every question box has a line under its title and over its buttons, edge to edge', () => {
  const css = read('shared/chrome.css');
  const Q = 'dialog.ui-dialog:not(#uq0):not(#uq1):not(#uq2):not(#uq3):not(#uq4):not(#uq5):not(#uq6)';
  const rule = (part) => css.split('\n').find((l) => l.includes(Q + ' ' + part + ' {'));
  assert.match(rule('h2') || '', /border-bottom: 1px solid #f0f2f5 !important/);
  assert.match(rule('.ui-actions') || '', /border-top: 1px solid #f0f2f5 !important/);
  assert.match(rule('form') || '', /padding: 0 !important/, 'the lines run edge to edge: the padding is on the parts, not the form');
  // Seven ids: more than the page sheets' own question rules (six ids), so the Activity, Users, Incentive and card pages get the lines too.
  for (const f of ['shared/canvas-activity.css', 'shared/canvas-users.css', 'shared/canvas-incentive.css', 'student-details/simple-card.css']) {
    for (const l of read(f).split('\n').filter((x) => /dialog\.ui-dialog/.test(x))) {
      const ids = (l.split('{')[0].match(/#/g) || []).length;
      assert.ok(ids < 7, `${f} has a question rule with ${ids} ids, which would beat the lines`);
    }
  }
});

//   2 The same event twice was refused with the day as the computer keeps it ("starting on 2026-12-07"); it is said as everywhere else.
test('the same event twice is refused in plain words, the day as "7 Dec 2026"', () => {
  const { createPlanning } = require('../student-details/planning');
  const { tempDir } = require('./helpers/temp-dir');
  const planning = createPlanning(tempDir('sr360-night7c-'));
  const ev = { name: 'Regression Sweep Fair', date: '2026-12-07', channel: 'Our office' };
  assert.ok(!planning.save('events', ev, 'Owner').error);
  const again = planning.save('events', ev, 'Owner');
  assert.strictEqual(again.error, '"Regression Sweep Fair" starting on 7 Dec 2026 is already in the list. Open it there to change it.');
});

//   3 The card over a page (All Students' drawer) asked "Are you sure?" before leaving typed words; it is titled as the windows' own
//     question, "Leave without saving?", with Stay first and a red Leave without saving.
test('leaving a card with unsaved changes asks "Leave without saving?", not "Are you sure?"', () => {
  const src = read('student-details/card-drawer.js');
  assert.match(src, /title: 'Leave without saving\?', confirmText: 'Leave without saving', cancelText: 'Stay', danger: true/);
});

//   4 The card's task chips (the university and the course of an Offer request) were Chrome's pale blue; the card's grey and one green.
//   5 Universities' "Possible duplicates" window (Admin) was Chrome blue: the kept page and the names in the canvas green.
test('task chips on the card and the duplicates window are in the canvas green, not Chrome blue', () => {
  const card = read('student-details/simple-card.css');
  assert.match(card, /\.nc-tasks \.td-task-chips span\.is-uni \{ background: var\(--nc-pale\) !important; color: var\(--nc-green\) !important; \}/);
  const css = read('shared/chrome.css');
  const light = (sel) => css.split('}').find((b) => b.includes(':not([data-theme="dark"])') && b.includes(sel + ' {'));
  assert.match(light('body .dup-name') || '', /color: #166534/);
  assert.match(light('body .dup-page.is-kept') || '', /background: #e6f2ea/);
});

//   6 Admin's and the Manager's Today showed a task planned for a later day ("Thu 10 Dec") in Chrome's blue; the teams' Today and the
//     card show it in the one green.
test('a task planned for a later day is green on Admin\'s Today as on the teams\'', () => {
  const css = read('shared/chrome.css');
  const block = css.split('}').find((b) => /:is\(\.app-admin, \.app-manager\)/.test(b) && b.includes('.dt-col .tdx-age.is-later {') && b.includes('background'));
  assert.ok(block, 'the rule is there');
  assert.match(block, /background: #e6f2ea/);
  assert.ok(!/#e8f0fe|#1849a9/.test(block));
});

//   7 Escape (and the ×, and a click on the scrim) closed Users' "Add a person" and "Edit person" and the Partners side panel at once,
//     losing what was typed, where every other window asks "Leave without saving?" first (the keyboard wave met the panels' own
//     Escape of the live QA).
test('Users\' panels and the Partners side panel ask "Leave without saving?" before dropping typed words', () => {
  const users = read('student-details/users.js');
  assert.match(users, /title: 'Leave without saving\?', confirmText: 'Leave without saving', cancelText: 'Stay', danger: true/);
  assert.match(users, /\$\('addX'\)\.addEventListener\('click', async \(\) => \{ if \(await leaveAsked\(/);
  assert.match(users, /\$\('editDialog'\)\.addEventListener\('cancel', \(e\) => \{ e\.preventDefault\(\); editLeave\(\); \}\);/);
  assert.match(users, /if \(await leaveAsked\(addBoxes\(\), \(\) => addTyped\)\) \$\('addClose'\)\.click\(\);/);
  const panel = read('student-details/partners-list.js');
  // Answer 87 (design B): a partner opens as its own page, so the way back (Partners / its list) and the browser's Back are the ways
  // out (no scrim, no ×, no Escape on a page); both ask before typed words are lost.
  for (const way of ["e.preventDefault(); dismiss(); });", "if (isOpen()) dismiss(true);"]) assert.ok(panel.includes(way), way);
  assert.match(panel, /title: 'Leave without saving\?'/);
});
