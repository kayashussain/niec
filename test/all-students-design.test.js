// The approved All Students design (the owner, 6 Dec 2026; design canvas "Simple card, every stage", row "Your choice: one intake
// picker with + beside it"): one intake picker with + beside it and no Hide button, the list's own bar, the numbers by Student Source,
// the menu folded on every page open, and All Students' own green look in all-students.css (not recoloured by chrome.css).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('All Students: one intake picker with + beside it, no Hide button, the tools on the list\'s own bar', () => {
  const html = read('student-details/index.html');
  assert.ok(html.includes('id="intakePicker" class="as-picker" aria-haspopup="listbox"'));
  assert.ok(html.includes('id="addSheet" class="sheet-add-btn as-add"'), 'the + beside the picker');
  // The agent round 4 (axe): the list opens from the picker; the listbox is its rows only, the search box sits outside it.
  assert.ok(html.includes('id="intakeList" hidden>') && html.includes('id="sheetTabsList" role="listbox" aria-label="Intakes"'), 'the list of intakes opens from the picker');
  assert.ok(!/>\s*(Hide|Unhide)\s*</.test(html), 'no Hide or Unhide (the owner: "just give me the sheet drop down")');
  const bar = html.slice(html.indexOf('class="as-listbar"'), html.indexOf('class="table-wrap"'));
  for (const id of ['colorRow', 'delRow', 'undoBtn', 'redoBtn', 'filterBar', 'listCount']) assert.ok(bar.includes(`id="${id}"`), `${id} on the list's bar`);
  assert.ok(!/id="sheetTabs"[^>]*class="sheet-tabs"/.test(html), 'no intake tabs at the foot any more');
  const app = read('student-details/app.js');
  assert.ok(app.includes('[...shownSheets()].reverse()'), 'the newest intake first in the list');
  assert.ok(!/\.hidden = true;[^\n]*sheet/i.test(app.slice(app.indexOf('function renderSheetTabs'), app.indexOf('function filterIntakes'))), 'the picker hides no intake');
});

test('the menu opens as the person left it, open when nothing is saved (the owner, 6 Dec 2026, evening)', () => {
  const header = read('shared/header.js');
  assert.ok(header.includes("document.documentElement.setAttribute('data-nav', navSaved === 'closed' ? 'closed' : 'open');"), 'open unless folded before');
  assert.ok(/localStorage\.setItem\('niecNav'/.test(header), 'Fold the menu / Unfold the menu is kept for every page');
  assert.ok(!header.includes("document.documentElement.setAttribute('data-nav', 'closed');"), 'never folded by itself');
});

test('All Students\' own look: its own file, out of the Chrome build, heavier than chrome.css, the same buttons hidden for the same people', () => {
  const css = read('student-details/all-students.css');
  const build = read('scripts/build-dark.js');
  assert.ok(!build.includes('all-students.css'), 'chrome.css and dark.css must not recolour it');
  assert.ok(read('student-details/index.html').includes('<link rel="stylesheet" href="all-students.css" />'));
  assert.ok(read('student-details/server.js').includes("'/all-students.css': 'text/css; charset=utf-8'"));
  assert.ok(read('shared/server-utils.js').includes("'/fonts/ibm-plex-sans-latin.woff2': 'font/woff2'"), 'the font is served from the portal');
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'shared/fonts/IBMPlexSans-LICENSE.txt')));
  // Every rule outweighs chrome.css's three id tests (:root:not(#cr0):not(#cr1):not(#cr2)).
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}@]+\{/g).map((r) => r.trim()).filter((r) => r.includes('#main'));
  const split = (list) => { const out = ['']; let depth = 0; for (const ch of list) { if (ch === '(') depth += 1; if (ch === ')') depth -= 1; if (ch === ',' && !depth) out.push(''); else out[out.length - 1] += ch; } return out; };
  rules.forEach((r) => split(r.slice(0, -1)).map((x) => x.trim()).filter(Boolean).forEach((sel) => {
    assert.ok(/:not\(#as0\):not\(#as1\):not\(#as2\):not\(#as3\):not\(#as4\)/.test(sel), `heavier than chrome.css: ${sel}`);
  }));
  // style.css hides some buttons by role; this file repeats each of those with its own weight.
  for (const sel of ['#exportExcel', '#delRow', '#addSheet', '.sheet-tab-menu-btn', 'body[data-viewonly] #undoBtn']) assert.ok(css.includes(sel), `${sel} stays hidden where it was`);
  assert.ok(css.includes('html[data-theme="dark"]:not(#as0)'), 'its own dark colours');
});

test('Hold and Withdrawn are purple on All Students, as in the approved design', () => {
  const app = read('student-details/app.js');
  assert.ok(app.includes("if (v === 'hold' || v === 'withdrawn') return 'badge-purple';"));
  const css = read('student-details/all-students.css');
  assert.ok(css.includes('#main .badge-purple { background-color: var(--purple-bg) !important;'), 'background-color, so the arrow stays');
  assert.ok(css.includes('--purple-bg: #f2eff8; --purple-fg: #553c8b;'));
});
