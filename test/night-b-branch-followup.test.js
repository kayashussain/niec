// Night review of 7 Dec 2026 (the branches and the Follow-up Team): the faults found and fixed, kept fixed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Reassign task: the team list is as wide as the window (it sat in one third of a three-column form)', () => {
  assert.match(read('student-details/portal-ui.js'), /field\('Reassign to', \{ kind: 'select', choices, wide: true \}\)/);
});

test('Edit the task and Change the tag offer the kinds of the team the task is with, as Assign a task does', () => {
  const src = read('student-details/portal-ui.js');
  const m = /const kindsForTask = \(task\) => \{[\s\S]*?\n  \};/.exec(src);
  assert.ok(m, 'kindsForTask is in portal-ui.js');
  const kindsForTask = new Function(`${m[0]}; return kindsForTask;`)();
  const ids = (t) => (kindsForTask(t) || []).map(([k]) => k);
  assert.deepStrictEqual(ids({ team: 'application' }), ['application', 'documents', 'noc', 'medical', 'other']);
  assert.deepStrictEqual(ids({ team: 'mock' }), ['mock', 'mock-feedback', 'mock-booking', 'mock-precas', 'other']);
  assert.deepStrictEqual(ids({ team: 'chitwan', teamLabel: 'Chitwan Branch' }), ['documents', 'other', 'payment']);
  assert.strictEqual(kindsForTask({ team: 'head' }), undefined, 'an unknown team keeps every kind, as before');
  assert.match(src, /tagPicker\(tagOf\(task, stage\), kindsForTask\(task\)\)/, 'Edit the task uses them');
  assert.match(src, /tagPicker\(tag, kindsForTask\(task\)\)/, 'Change the tag uses them');
  // The picker still offers a task's own older kind (Payment ...) when the team's list does not have it.
  assert.match(src, /const choices = start && !offered\.some\(\(\[k\]\) => k === start\)/);
});

test('Add email (the Follow-up Team): Done sits in the canvas foot, with the line over it', () => {
  assert.match(read('student-details/followup-page.js'), /const foot = el\('div', 'p-dialog-foot'\); foot\.append\(h\('button', \{ class: 'btn btn-primary', type: 'button', onclick: \(\) => done\(\) \}, 'Done'\)\)/);
});

test('the canvas look holds where it was lost', () => {
  const chrome = read('shared/chrome.css');
  // A branch's Assign a task: the student finder's search icon never covers the words (one more id than the window copy).
  assert.ok(chrome.includes('body:not(#tt9):not(#tt8) dialog.p-dialog:has(.bt-find-box) input.bt-find-box { font-weight: 400 !important; width: 100% !important; height: 42px !important; min-height: 42px !important; box-sizing: border-box !important; margin: 0 !important; padding: 0 12px 0 36px !important;'));
  // A chosen item in every list: canvas green, not Chrome blue.
  assert.match(chrome, /body select option:checked \{ background: #e6f2ea( !important)?; color: #14532d( !important)?; \}/);
  assert.ok(!/:not\(\[data-theme="dark"\]\)(:root)?(:not\(#cr\d\))* body select option:checked \{ background: #d3e3fd/.test(chrome));
  // The Follow-up list's windows: the line over the buttons runs the full width.
  assert.ok(chrome.includes('main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .p-dialog-body .p-dialog-foot { margin-left: -20px !important;'));
  const all = read('student-details/all-students.css');
  assert.match(all, /--focus: #166534; --range-tint: rgba\(22, 101, 52, \.08\);/, 'All Students: the cell in focus is green');
  assert.match(all, /select\.status-select option:checked \{ background: #e6f2ea !important; color: #14532d !important;/);
  const card = read('student-details/simple-card.css');
  assert.match(card, /\.nc-shortlist \.p-chosen-tools \.btn \{[^}]*border: 1px solid var\(--nc-line\) !important;[^}]*color: var\(--nc-ink\) !important;/, 'Remove from shortlist is the outlined canvas button');
  assert.match(card, /\.nc-shortlist \.p-chosen-facts > div \{ flex-direction: row !important;/);
  assert.match(card, /:is\(\.oa-assign, \.oa-list\) li::before \{ background: #166534 !important;/, 'the send window numbers are green');
  assert.match(card, /\.lg-form > p\.p-small \{ grid-column: 1 \/ -1 !important;/, 'Edit profile: Only Admin changes the source spans the form');
  assert.match(card, /\.lg-form > \.lg-form-field:empty \{ display: none !important; \}/);
});

test('Follow-up list, In Application and Applying: the progress line is canvas green and View only is never cut off', () => {
  const chrome = read('shared/chrome.css');
  const FU = 'main.p-page.fu-page:not(#fw0):not(#fw1)';
  assert.ok(chrome.includes(`${FU} .fu-track li.d::before { background: #166534 !important; }`));
  assert.ok(chrome.includes(`${FU} .fu-track li.n { color: #14532d !important; font-weight: 600 !important; }`));
  assert.ok(chrome.includes(`${FU} .fu-view { white-space: nowrap !important; }`));
  assert.ok(chrome.includes(`${FU} .fu-panel.fu-list:has(> .fu-row.moved) { overflow-x: auto !important; }`));
});

