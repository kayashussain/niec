// The deep review of the branches' and the Application Team's day (7 Dec 2026): what was found broken or confusing, walked end to
// end in the demo (with writes) and on the live site (read-only), and fixed. Checked here without a browser; every window was
// looked at by hand at 1366 x 768, 910 and 2040 px wide, at the root and under /niec.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test("Today's own windows (Mark as done, Reschedule, Reassign, Edit, Reopen, Change the tag) are the canvas window, not Chrome's", () => {
  const css = read('shared/chrome.css');
  const scope = 'body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog';
  assert.ok(css.includes(`${scope} .btn.btn-primary { border: 0 !important; background: #166534 !important;`), 'green main button on Today');
  assert.ok(css.includes(`${scope} :is(h2, h3, p, span, b, a, button, input, select, textarea, label, div, li, small) { font-family: "IBM Plex Sans"`), 'IBM Plex Sans');
  assert.ok(css.includes(`${scope} .p-link { color: #166534 !important; }`), 'links in the one green');
  // Every Today page (Admin, the Manager, the teams, the branches) draws its view in .td-page inside <main>.
  assert.match(read('student-details/today-page.js'), /td-page/);
});

test('the Today tile says how many of its tasks are late, so "Late 5" and "Today 5" no longer read as ten', () => {
  assert.match(read('student-details/today-page.js'), /\['Today', VIEWS\[0\]\[2\]\.length, nLate \? `Tasks for today, \$\{nLate\} of them late` : 'Tasks for today'/);
});

test('the card opened over a page names that page on its way back (Today, Dashboard, Universities ...), and All Students otherwise', () => {
  const src = read('student-details/student-page.js');
  assert.match(src, /let backTo = 'All Students';/);
  assert.match(src, /\['\/today', 'Today'\]/);
  assert.match(src, /\['\/my-dashboard', 'Dashboard'\]/);
  assert.match(src, /\['\/universities', 'Universities'\]/);
  assert.match(src, /back\.append\(icon\('back'\), backTo\);/);
  // Under /niec the parent's path is "/niec/today": the page is found by the end of the path.
  assert.match(src, /path === p2 \|\| path\.endsWith\(p2\)/);
});

test('Add student: with the source missing, the line at the foot names the source first, as the boxes are marked top to bottom', () => {
  const src = read('student-details/new-student.js');
  assert.match(src, /const sourceMissing = picker \? picker\.check\(\) : '';/);
  assert.match(src, /msg\.textContent = sourceMissing \|\| wrong\[0\]\[1\];/);
});

test('"+ Add a missing choice" under the source is green in Add student and on the card, not Chrome blue', () => {
  assert.match(read('shared/chrome.css'), /dialog\.p-dialog:has\(\.ns-form\):not\(#fw0\):not\(#fw1\) \.p-link \{ color: #166534 !important; \}/);
  assert.match(read('student-details/simple-card.css'), /dialog\.p-dialog:not\(#nc0\)[^{]*\.p-link \{ color: #166534 !important; \}/);
});

test("the Universities shortlist tray is in the page's green look: IBM Plex Sans and a green number, six ids and !important", () => {
  const css = read('student-details/universities-green.css');
  const I6 = '#uvBody'.repeat(6);
  assert.ok(css.includes(`${I6} .sl-tray * { font-family: var(--uv-font) !important;`));
  assert.ok(css.includes(`${I6} .sl-tray-list li::before {`) && /sl-tray-list li::before \{[^}]*background: var\(--uv-green-s\) !important/.test(css));
});
