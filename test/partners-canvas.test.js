// Answer 42 (the owner, 6 Dec 2026): the Partners pages in the approved canvas look ("Simple card, every stage", row "Partners (Admin)
// in the same look"). The title says Partners; the switch sits beside the search in one row under it; the status chips and the count
// sit in the top bar of the list's own box, with Past partners closed at the bottom of the same box; the look is HAND10 in
// scripts/build-chrome.js (IBM Plex Sans, green Add, a grey segmented switch). Contents and workflow are unchanged (answer 32).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('the switch: in the row under the title, beside the search, and the title says Partners', () => {
  const sw = read('student-details/partners-switch.js');
  assert.ok(sw.includes("row.classList.add('pt-tools')") && sw.includes('row.prepend(nav)'), 'the switch goes into the row under the title');
  assert.ok(sw.includes("words.textContent = 'Partners '"), 'the title says Partners while the switch is shown');
  assert.ok(sw.includes("document.getElementById('q')"), 'Apply through: its search moves into the same row');
  assert.ok(!sw.includes('pt-eyebrow'), 'no small "Partners" heading over the switch any more');
});

test('the list: the chips and the count in the top bar of one box, Past partners inside the same box', () => {
  const list = read('student-details/partners-list.js');
  assert.ok(list.includes("const top = el('div', 'bp-cardbar');") && list.includes('top.append(chips, count);'), 'chips and count in the box');
  assert.ok(list.includes("bar.append(searchBox);"), 'only the search stays in the row under the title');
  assert.ok(list.includes("const card = el('div', 'bp-card');") && list.includes('card.append(top, ...parts);'), 'one box for the list and Past');
});

test('the look: HAND10, light, with the canvas values', () => {
  const build = read('scripts/build-chrome.js');
  assert.ok(/boost\(HAND9\)[^;]*boost\(HAND10\)/.test(build), 'HAND10 is written after the menu');
  const css = read('shared/chrome.css');
  const L = 'html.app-chrome:not([data-theme="dark"]):root:not(#cr0):not(#cr1):not(#cr2)';
  for (const part of ['.pt-switch { background: #f0f2f5', '.p-head .bp-add { background: #166534', '.bp-chip.is-on, ', ':is(.bp-card, .p-card) { background: #fff !important; border: 1px solid #e7e9ee', '.bp-sheet { background: #fff']) {
    assert.ok(css.split('\n').some((l) => l.startsWith(L) && l.includes(part)), part);
  }
  assert.ok(css.includes('"IBM Plex Sans"'), 'IBM Plex Sans');
  assert.match(read('CSS-CHANGES.md'), /answer 55/);
});

test('board R1 over the live list: Status, the board columns with How to apply kept, Edit on the row, the line under the title', () => {
  const list = read('student-details/partners-list.js');
  assert.ok(list.includes("['Status', 'bp-c-status']"), 'the Status column after the name');
  assert.ok(list.includes("'Busiest first'") && list.includes('agreementText'), 'Busiest first and the agreement as months');
  const direct = read('student-details/direct-page.js');
  for (const k of ["key: 'login', label: 'How to apply'", "key: 'place', label: 'Campuses'", "key: 'agreement'", "key: 'contact'", "key: 'students'"]) assert.ok(direct.includes(k), k);
  const b2b = read('student-details/b2b-page.js');
  assert.ok(b2b.includes("...(KIND === 'b2b' ? [{ key: 'login', label: 'How to apply' }] : [])") && b2b.includes("key: 'place', label: 'City or country'"));
  assert.ok(direct.includes("canEdit ? 'Edit' : 'Open'") && b2b.includes("canEdit ? 'Edit' : 'Open'"), 'Edit on the row for those who edit');
  assert.ok(read('student-details/partners-switch.js').includes('Who NIEC works with · '), 'the line under the title');
  const build = read('scripts/build-chrome.js');
  assert.ok(build.includes('${A} body:not(.p-student):not(#pt0) ${PT} { width: auto; max-width: none;'), 'full width over the live 1200px column');
  assert.ok(build.includes(':is(h1, h2) ~ p, ${A} body:not(#pt0) ${PT} :is(.page-head, .p-head) :is(.pu-intro, #intro) { display: block; }'), 'the line under the title shown');
  assert.ok(build.includes('a.bp-portal { background: #fff; border: 1px solid #e7e9ee; color: #14532d;'), 'Open portal readable in the panel');
});

test('the live check of wave 4: green Open portal and Write email, and a tight window never cuts the row off', () => {
  const build = read('scripts/build-chrome.js');
  assert.ok(build.includes('.pl-login.is-line .pl-login-open { background: #fff; border: 1px solid #e7e9ee; color: #14532d; }'), 'the pills in the one green');
  assert.ok(build.includes('.bp-card.is-tight .bp-table :is(col, th, td).bp-narrow-hide { display: none; }') && build.includes('.bp-card.is-tighter .bp-table :is(col, th, td).bp-narrow-hide2 { display: none; }'), 'columns give way step by step');
  const list = read('student-details/partners-list.js');
  assert.ok(list.includes("const STEPS = ['is-tight', 'is-tighter', 'is-tightest'];") && list.includes('fit(); align();'), 'fit runs after each drawing and on resize');
});
