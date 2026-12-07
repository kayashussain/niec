// Night review of 7 Dec 2026 (Admin and the Manager): the faults found on the demo at 1366 x 768 and fixed for every team where the
// cause is shared (answer 20). Each test reads the generated style sheet or the page script that carries the fix.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const chrome = read('shared/chrome.css');
const rule = (re) => chrome.split('\n').filter((l) => re.test(l));

test('windows: the line over the buttons runs edge to edge, as boards X1 and H3 (Today, Partners and the other windows)', () => {
  const foot = rule(/dialog\.p-dialog:not\(:has\(\.ev-win\)\) \.p-dialog-body > \.p-dialog-foot \{/);
  assert.strictEqual(foot.length, 1);
  assert.match(foot[0], /margin: 12px -20px -24px !important; padding: 14px 20px 18px !important; box-shadow: none !important;/);
  const body = rule(/dialog\.p-dialog:not\(:has\(\.ev-win\)\) \.p-dialog-body:has\(> \.p-dialog-foot\) \{/);
  assert.match(body[0], /padding-right: 20px !important; padding-bottom: 24px !important; padding-left: 20px !important;/);
});

test('Edit the task: the chosen "What is it about?" is the canvas pale green, not Chrome blue', () => {
  const on = rule(/dialog\.p-dialog \.td-tag-pick \.td-tag\[aria-checked="true"\] \{ background: #e6f2ea/);
  assert.ok(on.length >= 1, 'the chosen tag green in every window');
  assert.ok(!rule(/^html\.app-chrome:not\(\[data-theme="dark"\]\).*\.td-tag-pick \.td-tag\[aria-checked="true"\] \{ background: #d3e3fd/).length);
});

test('every dropdown list: the chosen item in the canvas green; All Students\' chosen cell and rows green', () => {
  assert.ok(rule(/body select option:checked \{ background: #e6f2ea !important; color: #14532d !important; \}/).length === 1);
  assert.ok(!rule(/^html\.app-chrome:not\(\[data-theme="dark"\]\).* body select option:checked \{ background: #d3e3fd/).length);
  const css = read('student-details/all-students.css');
  assert.match(css, /--focus: #166534; --focus-dim: #f1f8f3; --focus-strong: #e6f2ea; --range-tint: rgba\(22, 101, 52, \.10\);/); // one light-only block (night A and C merged)
});

test('a message\'s action (Undo, Open) is the canvas green on every page, outweighing the old Chrome rule', () => {
  const old = rule(/body:not\(#qa10\):not\(#qa11\) \.ui-toast \.btn\.ui-toast-action \{/);
  const fix = rule(/body:not\(#qa10\):not\(#qa11\):not\(#qa12\) \.ui-toast \.btn\.ui-toast-action \{ color: #86d3a0 !important; \}/);
  assert.strictEqual(fix.length, 1);
  assert.ok(chrome.indexOf(fix[0]) > chrome.indexOf(old[0]), 'the fix comes after and weighs more');
});

test('Partners: the panel\'s figures and the Edit panel\'s dates in IBM Plex; Stop working with asks in red; Apply through counts in IBM Plex', () => {
  assert.ok(rule(/\.bp-sheet-wrap \.bp-hero-nums b \{ font-family: "IBM Plex Sans"/).length === 1);
  assert.ok(rule(/body:not\(#pt0\) \.bp-sheet-wrap \.p-date \.p-date-text \{ font-family: "IBM Plex Sans"/).length === 1);
  assert.ok(rule(/body\.sr360-apply-through main\.p-page #tabs \.p-count \{ font-family: "IBM Plex Sans"/).length === 1);
  assert.match(read('student-details/partners-list.js'), /confirmText: 'Stop working with', danger: true/);
});

test('the backup view\'s bar in the canvas look: IBM Plex, the chosen page pale green, no Chrome blue', () => {
  const bar = rule(/^html\.app-chrome:not\(\[data-theme="dark"\]\):root.* body \.backup-bar /);
  assert.ok(bar.length > 5);
  assert.ok(!bar.some((l) => /#d3e3fd|#0b57d0|#041e49/.test(l)), 'no Chrome blue in the light bar');
  assert.ok(rule(/body \.backup-bar a\.tab\[aria-current="page"\] \{ border-color: transparent !important; background: #e6f2ea/).length === 1);
  assert.ok(rule(/body \.backup-bar \{ font-family: "IBM Plex Sans"/).length === 1);
});

test('All Students: Delete rows stays red when the pointer is on it', () => {
  assert.match(read('student-details/all-students.css'), /\.btn\.btn-danger\.as-tool:hover:not\(:disabled\) \{ color: var\(--as-red\) !important; \}/);
});
