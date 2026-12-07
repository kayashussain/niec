// Night review of the Mock Team and the Application Team (7 Dec 2026): the faults found on their pages and fixed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Export Excel is hidden for the teams on All Students (it exports only for Admin and the Manager)', () => {
  const css = read('student-details/all-students.css');
  // The button's look (#main .as-top .btn.as-btn, display inline-flex !important) has 6 ids and 4 classes: the hiding rule needs one
  // id more, or the button shows and does nothing for the Application and Mock Teams.
  assert.ok(css.includes('body:not([data-role="admin"]):not([data-role="manager"]) #main #exportExcel,'));
  assert.match(read('student-details/app.js'), /if \(!me \|\| \(me\.role !== 'admin' && me\.role !== 'manager'\)\) return; \/\/ Export Excel is for Admin and the Manager/);
});

test('the sheet\'s cell cursor, picked rows and ranges are in the design\'s green on All Students, not Chrome blue', () => {
  const css = read('student-details/all-students.css');
  const m = /html:not\(\[data-theme="dark"\]\)(?::not\(#as\d\)){5} #main \{([^}]*)\}/.exec(css);
  assert.ok(m, 'a light-only block for #main');
  for (const v of ['--focus: #166534', '--focus-dim: #f1f8f3', '--focus-strong: #e6f2ea', '--range-tint: rgba(22, 101, 52, .10)']) assert.ok(m[1].includes(v), v);
  assert.ok(!/#0b57d0|rgba\(11, 87, 208/i.test(m[1]));
});

test('Edit the task offers the kinds of the team the task is with, as Assign a task does', () => {
  const ui = read('student-details/portal-ui.js');
  const k = /const KINDS_OF_TEAM = (\{[^\n]+\});/.exec(ui);
  assert.ok(k, 'KINDS_OF_TEAM is defined');
  const kinds = vm.runInNewContext(`(${k[1]})`);
  const assign = read('student-details/assign-task.js');
  assert.ok(assign.includes(`teamId === 'application' ? ${JSON.stringify(kinds.application).replace(/"/g, "'").replace(/,/g, ', ')}`), 'the Application Team\'s kinds as in Assign a task');
  assert.ok(assign.includes(`teamId === 'mock' ? ${JSON.stringify(kinds.mock).replace(/"/g, "'").replace(/,/g, ', ')}`), 'the Mock Team\'s kinds as in Assign a task');
  const edit = ui.slice(ui.indexOf('function editTask('), ui.indexOf('function scheduleTask('));
  assert.match(edit, /KINDS_OF_TEAM\[task\.team\]/, 'the window reads the task\'s team');
});

test('the quick search lists a name that starts with what was typed first', () => {
  const api = read('student-details/portal-api.js');
  const fn = api.slice(api.indexOf('function searchStudents('), api.indexOf('// ---- every course of Universities'));
  const m = /const byName = (\(x\) => [^\n]+);/.exec(fn);
  assert.ok(m, 'byName is defined');
  const words = ['ram'];
  const byName = vm.runInNewContext(`(words) => ${m[1]}`)(words);
  const list = [{ name: 'Pramila Tamang' }, { name: 'Ram Thapa' }].sort((a, b) => byName(a) - byName(b) || a.name.localeCompare(b.name));
  assert.deepStrictEqual(list.map((x) => x.name), ['Ram Thapa', 'Pramila Tamang']);
  assert.match(fn, /out\.sort\(\(a, b\) => \(byName\(a\) - byName\(b\)\) \|\|/);
});

test('the card writes a mock\'s booked time as Today and Bookings do (3:30 PM, not 15:30)', () => {
  const src = read('student-details/student-page.js');
  const m = /const time12 = (\(t\) => [^\n]+);/.exec(src);
  assert.ok(m, 'time12 is defined');
  const time12 = vm.runInNewContext(m[1]);
  assert.deepStrictEqual(['15:30', '09:05', '12:00', '00:15', ''].map(time12), ['3:30 PM', '9:05 AM', '12:00 PM', '12:15 AM', '']);
  assert.ok(src.includes('`, ${time12(m.b.time)}`'));
});
