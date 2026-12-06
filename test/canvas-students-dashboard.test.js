// Measured QA of All Students (boards P1, A2) and Admin's Dashboard (board B1), 6 Dec 2026: the look is held to the boards, and the
// Dashboard's intake names and figures are formatted for display only (the stored sheet names are unchanged).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('All Students: no gap from the top bar\'s line break, 44px rows, 28px pills, the stage colours of board P1', () => {
  const css = read('student-details/all-students.css');
  assert.match(css, /#main \.as-top::before[^{]*\{ content: none !important; display: none !important; \}/);
  assert.match(css, /tbody tr:not\(\.pad-row\) > td \{ height: 44px !important; padding-top: 0 !important; padding-bottom: 0 !important; padding-left: 12px !important; padding-right: 12px !important;/);
  assert.match(css, /\.status-select \{ display: inline-block !important; box-sizing: border-box !important; min-width: 0 !important; height: 28px !important;[^}]*border-radius: 14px !important; font: 500 13px\/28px/);
  for (const [tone, bg, fg] of [['gray', 'eef0f3', '3d434d'], ['blue', 'e8effb', '1e429f'], ['amber', 'fdf3e4', '8a4a05'], ['green', 'e6f2ea', '14532d'], ['red', 'fdecea', 'b42318'], ['purple', 'f2eff8', '553c8b']]) {
    assert.ok(css.includes(`.status-select.as-tone-${tone}.as-tone-${tone} { background-color: #${bg} !important; color: #${fg} !important;`), tone);
  }
});

test('All Students: the Status column\'s pill takes its stage tone; other columns and the stored value are untouched', () => {
  const app = read('student-details/app.js');
  const start = app.indexOf('  function badgeClass(value)');
  const end = app.indexOf('  const MONEY');
  const ctx = {};
  vm.runInNewContext(app.slice(start, end) + '\nthis.pillClass = pillClass;', ctx);
  const tone = (v) => (ctx.pillClass('APPLICATION STATUS', v).match(/as-tone-(\w+)/) || [])[1];
  assert.strictEqual(tone('Inquiry'), 'gray');
  assert.strictEqual(tone('Application Stage'), 'blue');
  assert.strictEqual(tone('Mock Stage'), 'blue');
  for (const v of ['Payment Stage', 'CAS Stage', 'Visa Lodge']) assert.strictEqual(tone(v), 'amber', v);
  assert.strictEqual(tone('Visa Issued'), 'green');
  for (const v of ['PCI Failed', 'Visa Rejected']) assert.strictEqual(tone(v), 'red', v);
  for (const v of ['Hold', 'Withdrawn']) assert.strictEqual(tone(v), 'purple', v);
  assert.strictEqual(ctx.pillClass('OFFER STATUS', 'Visa Issued'), 'badge-green', 'another column keeps its badge class only');
});

test('Dashboard: intake names for display, whole percentages, ▲/▼ chips, "as of" in the subtitle (board B1)', () => {
  const js = read('student-details/dashboard.js');
  const start = js.indexOf('  const num = ');
  const end = js.indexOf("  window.DashIntakeName");
  const ctx = { number: String };
  vm.runInNewContext(js.slice(start, end) + '\nthis.f = { pct, longIntake, shortIntake };', ctx);
  assert.strictEqual(ctx.f.pct(57.3), '57%');
  assert.strictEqual(ctx.f.pct(null), 'n/a');
  assert.strictEqual(ctx.f.longIntake('Jan Intake 2027'), 'January 2027');
  assert.strictEqual(ctx.f.shortIntake('Jan Intake 2026'), 'Jan 2026');
  assert.strictEqual(ctx.f.longIntake('Sep Intake 2026'), 'September 2026');
  assert.strictEqual(ctx.f.longIntake('Spring group'), 'Spring group', 'any other name is shown as it is');
  assert.ok(js.includes("`${by > 0 ? '▲' : '▼'} ${num(Math.abs(by))}`"));
  assert.ok(js.includes("const o = el('option', '', longIntake(x.name)); o.title = x.name; o.value = x.id;"), 'the option keeps the stored id as its value');
  assert.ok(js.includes('Applicants, sources and visas · as of '));
  assert.ok(read('student-details/dashboard.html').includes('<p id="dashLead">'));
  const css = read('shared/canvas-dashboard.css');
  assert.ok(css.includes('.ov-ring circle:nth-of-type(2) { display: none !important; }'), 'the ring shows its #f0f2f5 track');
  assert.ok(css.includes('#panel-overview .ov-vs-chip { font-size: 12px !important; }'));
});
