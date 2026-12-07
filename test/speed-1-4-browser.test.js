// Version 1.4 (speed), the browser side: the page marks that replace the whole-page :has() style rules, and the Follow-up list
// that draws only the students in sight. The marks must stand for the old rules exactly, or a page would look different.
// The browser part runs shared/ui.js in Chromium; where Playwright or its browser is not installed it skips itself.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const CSS = ['shared/theme.css', 'shared/apple.css', 'shared/dark.css', 'shared/header.css', 'shared/ui.css', 'student-details/style.css',
  'student-details/portal.css', 'student-details/student-card.css', 'student-details/student-look.css', 'student-details/universities.css'];
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* skipped below */ }

// [mark, what the old rule asked for, where the mark goes]
const MARKS = [
  ['sr360-has-tasks', ':has(.td-tasks)', 'body'], ['sr360-has-ov', ':has(.ov-card)', 'body'], ['sr360-has-fact', ':has(.up-fact-label)', 'body'],
  ['sr360-has-demo', ':has(.niec-demo)', 'body'], ['sr360-has-header', ':has(> .niec-header)', 'body'], ['sr360-p-body', ':has(body.p-body)', 'html'],
];

test('no style rule asks the whole page a question (body:has or html:has made every change on a page slow)', () => {
  for (const file of CSS) {
    const css = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/(^|[\s,{>~+(])(html|body)(:root)?:has\(/.test(css), `${file} has a body:has( or html:has( rule: use a mark set by shared/ui.js and body:is(.mark, ...) instead`);
  }
});

test('every mark the style rules use is set by shared/ui.js', () => {
  const ui = read('shared/ui.js');
  const used = new Set();
  for (const file of CSS) for (const m of read(file).matchAll(/\bsr360-(has-[a-z]+|p-body)\b/g)) used.add('sr360-' + m[1]);
  assert.ok(used.size >= 6, 'the rules use the marks');
  for (const mark of used) assert.ok(ui.includes(`'${mark}'`), `${mark} is used in a style rule but shared/ui.js never sets it`);
});

test('the Follow-up list skips the rows out of sight until they scroll near', () => {
  const page = read('student-details/followup.html');
  assert.match(page, /#list > \.fu-item, #list > \.fu-row:not\(\.head\) \{ content-visibility: auto; contain-intrinsic-size: auto \d+px; \}/);
});

test('in the browser: each mark is on exactly while the page holds the part, after every kind of change, before the next paint', { timeout: 60000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await playwright.chromium.launch(); } catch (e) { t.skip('no Chromium browser available'); return; }
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setContent('<!DOCTYPE html><html><head><script>' + read('shared/ui.js').replace(/<\/script/g, '<\\/script') + '</script></head>'
      + '<body><header class="niec-header"></header><main id="main"></main></body></html>');
    const report = await page.evaluate(async (marks) => {
      const bad = [];
      const compare = (step) => {
        for (const [mark, has, where] of marks) {
          const el = where === 'html' ? document.documentElement : document.body;
          const truth = el.matches(has);
          if (el.classList.contains(mark) !== truth) bad.push(`${step}: ${mark} is ${!truth} but the page ${truth ? 'holds' : 'does not hold'} the part`);
        }
      };
      // MutationObserver answers run before the page's next frame is drawn, so the marks are checked in the next animation frame.
      const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
      const parts = ['td-tasks', 'ov-card', 'up-fact-label', 'niec-demo', 'niec-header', 'other'];
      const main = document.getElementById('main');
      compare('start');
      let seed = 7;
      const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
      for (let i = 0; i < 400; i++) {
        const all = [...document.body.querySelectorAll('*')];
        const pick = all[rnd(all.length)];
        const cls = parts[rnd(parts.length)];
        const op = rnd(7);
        if (op === 0) { const d = document.createElement('div'); d.className = cls; (rnd(3) ? pick : document.body).appendChild(d); }
        else if (op === 1) { const w = document.createElement('section'); w.innerHTML = `<div><span class="${cls}"></span></div>`; (rnd(2) ? main : document.body).appendChild(w); }
        else if (op === 2 && pick !== main) pick.remove();
        else if (op === 3) pick.classList.toggle(cls);
        else if (op === 4) document.body.classList.toggle('p-body');
        else if (op === 5 && !pick.contains(main)) { (rnd(2) ? document.body : main).appendChild(pick); }
        else if (op === 6) { document.body.classList.remove(marks[rnd(marks.length)][0]); } // other code taking a mark off
        await frame();
        compare(`step ${i} (op ${op}, ${cls})`);
      }
      return bad;
    }, MARKS);
    assert.deepStrictEqual(errors, []);
    assert.deepStrictEqual(report.slice(0, 5), []);
  } finally {
    await browser.close();
  }
});

test('dates on Today, Follow-up, the card and My dashboard: one kept formatter per style writes exactly what toLocaleDateString wrote, with September as "Sep"', () => {
  const vm = require('node:vm');
  const box = { console };
  vm.runInNewContext(read('student-details/portal-ui.js'), box);
  const { dateText } = box.Portal;
  const STYLES = [
    ['en-GB', { day: 'numeric', month: 'short' }], ['en-CA', { timeZone: 'Asia/Kathmandu' }],
    ['en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }], ['en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }],
    ['en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }], ['en-GB', { weekday: 'short', day: 'numeric', month: 'short' }],
    ['en-GB', { day: 'numeric', month: 'short', year: 'numeric' }], [undefined, { hour: 'numeric', minute: '2-digit' }],
  ];
  let checked = 0;
  for (let i = 0; i < 3000; i++) {
    const d = new Date(Date.UTC(2024, 0, 1) + i * 37 * 3600000 + (i % 60) * 60000);
    for (const [locale, options] of STYLES) {
      // The browser's own words, except September short, which the portal writes "Sep" as every other short month (7 Dec 2026).
      const before = (options.hour ? d.toLocaleTimeString(locale, options) : d.toLocaleDateString(locale, options)).replace(/\bSept\b/, 'Sep');
      assert.strictEqual(dateText(d, locale, options), before);
      checked++;
    }
  }
  assert.strictEqual(dateText(new Date('not a date'), 'en-GB', { day: 'numeric' }), new Date('not a date').toLocaleDateString('en-GB', { day: 'numeric' }));
  assert.strictEqual(dateText(new Date(Date.UTC(2026, 8, 19, 12)), 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }), '19 Sep 2026');
  assert.ok(checked === 24000);
  for (const file of ['student-details/portal-ui.js', 'student-details/followup-page.js', 'student-details/my-dashboard-page.js']) {
    assert.ok(!/\.toLocale(Date|Time)String\(/.test(read(file)), `${file}: write dates with Portal.dateText (a kept formatter)`);
  }
  // Today writes a date per task (shortDay, isoDay, dayShort, longDay); only the page heading (once per draw) still uses toLocaleDateString.
  const today = read('student-details/today-page.js');
  for (const name of ['shortDay', 'dayShort', 'longDay']) assert.match(today, new RegExp(`const ${name} = \\(iso\\) => [^\\n]*dateText\\(`), `${name} uses dateText`);
  assert.ok(today.includes("day = dateText(d, 'en-CA', { timeZone: 'Asia/Kathmandu' })"), 'isoDay uses dateText');
  assert.strictEqual((today.match(/toLocaleDateString/g) || []).length, 2, 'only the two page headings');
});

test('opening a task on Today draws only that task again (the bell\'s task still redraws the page), and the tab pill watcher answers once per change', () => {
  const today = read('student-details/today-page.js');
  assert.ok(today.includes('if (focusTask === x.id) { focusTask = null; refresh(); } else if (r.isConnected) r.replaceWith(rowFor(x, refresh)); else refresh();'));
  const ui = read('shared/ui.js');
  assert.ok(ui.includes('if (!near.has(t)) near.set(t, Boolean(t.closest(BOXES) || t.querySelector(BOXES)));'), 'each changed part is searched once per batch');
  assert.ok(ui.includes('new MutationObserver((list) => { const near = new Map(); if (list.some((m) => touches(m, near))) later(); })'));
});

// ---- The third pass: rules the browser can tie to one place, the sheet's dropdown labels, a team's save without a row order ----

// The compounds of one selector at its top level, with the sign that follows each: "a > b + c" gives [a, '>'], [b, '+'], [c, null].
function compoundsOf(selector) {
  const out = []; let depth = 0; let cur = ''; let quote = null;
  const s = selector.trim();
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (quote) { cur += c; if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; cur += c; continue; }
    if (c === '(' || c === '[') depth += 1;
    if (c === ')' || c === ']') depth -= 1;
    if (depth === 0 && (c === '+' || c === '~' || c === '>')) { out.push([cur.trim(), c]); cur = ''; continue; }
    if (depth === 0 && /\s/.test(c)) {
      let j = i; while (j < s.length && /\s/.test(s[j])) j += 1;
      if (j < s.length && !'+~>'.includes(s[j]) && cur.trim()) { out.push([cur.trim(), ' ']); cur = ''; }
      i = j - 1; continue;
    }
    cur += c;
  }
  out.push([cur.trim(), null]);
  return out;
}
const splitTop = (text, sign) => { const out = []; let depth = 0; let cur = ''; for (const c of text) { if (c === '(' || c === '[') depth += 1; if (c === ')' || c === ']') depth -= 1; if (c === sign && depth === 0) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
// Can the browser tie this compound to elements by a class, an id or an attribute? What stands inside :not() never counts, and
// :is() / :where() count only when every one of their choices does (the browser's own bookkeeping works this way).
function keyed(compound) {
  let top = ''; let i = 0;
  while (i < compound.length) {
    const m = compound[i] === ':' && /^::?([a-z-]+)\(/i.exec(compound.slice(i));
    if (m) {
      let j = i + m[0].length; let depth = 1;
      while (j < compound.length && depth) { if (compound[j] === '(') depth += 1; if (compound[j] === ')') depth -= 1; j += 1; }
      const body = compound.slice(i + m[0].length, j - 1);
      if (/^(is|where)$/i.test(m[1]) && splitTop(body, ',').every((choice) => { const cs = compoundsOf(choice); return keyed(cs[cs.length - 1][0]); })) return true;
      i = j; continue;
    }
    top += compound[i]; i += 1;
  }
  return /[.#[]/.test(top);
}
// The element names a compound holds the browser to: [] when a class, id or attribute does it, ['span'] for "span", the names inside
// :is() / :where() when each choice has one, null when the compound can be any element ("*", ":not(.x)").
function tagsOf(compound) {
  if (keyed(compound)) return [];
  const lead = /^[a-z][a-z0-9]*/i.exec(compound);
  if (lead) return [lead[0].toLowerCase()];
  const m = /^:(?:is|where)\(/i.exec(compound);
  if (!m) return null;
  let j = m[0].length; let depth = 1;
  while (j < compound.length && depth) { if (compound[j] === '(') depth += 1; if (compound[j] === ')') depth -= 1; j += 1; }
  const each = splitTop(compound.slice(m[0].length, j - 1), ',').map((choice) => { const cs = compoundsOf(choice); return tagsOf(cs[cs.length - 1][0]); });
  return each.some((t) => t === null) ? null : each.flat();
}
// Every selector of every rule in a piece of CSS text (the words before each "{", at-rules left out).
function selectorsOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
  const out = [];
  for (const m of text.matchAll(/([^{}]+)\{/g)) {
    const head = m[1].trim();
    if (!head || head.startsWith('@') || !/[+~]/.test(head)) continue;
    splitTop(head, ',').forEach((s) => { if (/[+~]/.test(s)) out.push(s.trim()); });
  }
  return out;
}
const SHEETS_AND_PAGES = () => {
  const list = [];
  for (const dir of ['shared', 'student-details']) {
    for (const name of fs.readdirSync(path.join(ROOT, dir))) {
      if (name.endsWith('.css')) list.push([`${dir}/${name}`, read(`${dir}/${name}`)]);
      else if (name.endsWith('.html')) list.push([`${dir}/${name}`, [...read(`${dir}/${name}`).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n')]);
    }
  }
  return list;
};

test('the scanner of "next to" rules reads selectors the way the browser keeps them', () => {
  assert.deepStrictEqual(compoundsOf('.a > b + c::before'), [['.a', '>'], ['b', '+'], ['c::before', null]]);
  assert.deepStrictEqual(compoundsOf('li:nth-child(5n+2) span').map((x) => x[1]), [' ', null], 'a plus inside brackets is not a "next to"');
  assert.ok(keyed('.a') && keyed('b[type]') && keyed('span:where(.x)') && keyed(':is(.a, .b)'));
  assert.ok(!keyed('b') && !keyed('*') && !keyed('') && !keyed('h1:not(.x)') && !keyed(':is(h1, .x)') && !keyed('dt:first-of-type'));
  assert.deepStrictEqual([tagsOf('.x'), tagsOf('span'), tagsOf(':is(button, a, label)'), tagsOf(':is(button, .x)'), tagsOf('*'), tagsOf(':not(.x)'), tagsOf('')], [[], ['span'], ['button', 'a', 'label'], ['button'], null, null, null]);
});

test('no style rule makes the browser style a whole list again when one row is added to or taken from it', () => {
  // A rule "A + B" (or "A ~ B") is tried by the browser on every element that is put in or taken out, unless A names a class, an id or an
  // attribute. What it then styles again, in the whole list around the change, is every element that looks like B: all of them when
  // B is "anything" (the two rules that made each scroll step of All Students style the whole sheet), every span or div when B is one.
  // Kept: the small words under a heading (h1 + p, h2 + p), which only ever restyle the paragraphs of a list.
  const bad = [];
  for (const [file, css] of SHEETS_AND_PAGES()) {
    for (const selector of selectorsOf(css)) {
      const cs = compoundsOf(selector);
      for (let i = 0; i < cs.length - 1; i += 1) {
        if (cs[i][1] !== '+' && cs[i][1] !== '~') continue;
        const right = cs[i + 1][0].replace(/::[a-z-]+$/i, '');
        const tags = tagsOf(right); // [] when the right side is keyed by a class, null when it can be anything
        if (tags === null) bad.push(`${file}: "${selector}" styles ANYTHING that comes after: name what comes after`);
        else if (!keyed(cs[i][0]) && tags.some((t) => t !== 'p')) bad.push(`${file}: "${selector}": give the left side a class (:where(.name) keeps the weight of the rule), or every <${tags.join('>, <')}> of a list is styled again on each change`);
      }
    }
  }
  assert.deepStrictEqual(bad, []);
});

test('the rewritten "next to" rules name the class their page script gives the elements', () => {
  const pairs = [
    ['shared/theme.css', 'html body .doc-sub > :where(.doc-sub-part) + :where(.doc-sub-part)::before', 'student-details/university-page.js', "'doc-sub-part'", 3],
    ['shared/theme.css', 'html body dialog.td-done-app .td-app-chips span:where(.td-app-chip) + span::before', 'student-details/portal-ui.js', "el('span', 'td-app-chip', x)", 2],
    ['student-details/events.html', '.ev-band > div:where(.ev-band-cell) + div', 'student-details/events-page.js', "el('div', 'ev-band-cell')", 1],
    ['student-details/phone.css', '.ph-steps b:where(.ph-step-b) + span', 'student-details/pair-page.js', "bb.className = 'ph-step-b'", 1],
  ];
  // The card's lists (.lg-dl with .lg-dt) gave way to the Simple card's rows (.nc-row, owner 6 Dec 2026), which use no "next to" rule.
  assert.ok(!read('student-details/student-page.js').includes("el('dt', 'lg-dt', "));
  // The old course finder (finder.js, whose list the apple.css rule above it named) is gone in version 1.6: Find course from a card
  // opens Universities (universities-page.js).
  assert.ok(!fs.existsSync(path.join(__dirname, '..', 'student-details', 'finder.js')));
  for (const [cssFile, selector, jsFile, made, times] of pairs) {
    assert.ok(read(cssFile).includes(selector), `${cssFile} has "${selector}"`);
    assert.strictEqual(read(jsFile).split(made).length - 1, times, `${jsFile} gives the class in ${times} place(s): ${made}`);
  }
  // Every label of the card's Profile, Application details and visa days list carries the class (the rule would miss one without it).
  // (The card's .lg-dl lists are gone with the Simple card; its money rows have no "next to" rule.)
  assert.ok(!read('student-details/student-page.js').includes("'lg-dl'"));
  assert.ok(read('student-details/student-look.css').includes('html:root body.p-student #view > :where(:not(:first-child)) { margin-top: 0 !important; }'));
  assert.ok(read('shared/theme.css').includes('.legend, :where(.sheet-tabs) + .footbar, #rowCount { color: var(--text-dim); }'));
  // The generated looks carry the same rules (build-dark.js and build-chrome.js were run after the change).
  assert.ok(read('shared/chrome.css').includes(':where(.doc-sub-part) + :where(.doc-sub-part)::before') && !/\.doc-sub > \* \+ \*/.test(read('shared/chrome.css') + read('shared/dark.css')));
});

test('a team\'s save never carries only an order of the rows (the server keeps none from a team)', () => {
  const Patch = require('../shared/patch.js');
  const rows = [{ _id: 'r1', A: '1' }, { _id: 'r2', A: '2' }, { _id: 'r3', A: '3' }];
  const book = { sheets: [{ id: 's1', name: 'Jan', columns: ['A'], rows }, { id: 's2', name: 'Sep', columns: ['A'], rows: [{ _id: 'q1', A: 'x' }] }], activeSheetId: 's1' };
  const snap = Patch.snapshot(book);
  const withRows = (list, more = {}) => ({ ...book, ...more, sheets: [{ ...book.sheets[0], rows: list }, book.sheets[1]] });
  const patchTo = (next) => Patch.diff(snap, next).patch;
  assert.strictEqual(Patch.orderOnly(snap, patchTo(withRows([rows[2], rows[0], rows[1]]))), true, 'the same rows in another order');
  assert.strictEqual(Patch.orderOnly(snap, patchTo(withRows([rows[2], rows[0], rows[1]], { activeSheetId: 's2' }))), true, 'and another intake tab open (a team\'s tab is not stored)');
  assert.strictEqual(Patch.orderOnly(snap, patchTo(withRows([rows[2], rows[0]]))), false, 'a deleted student is a shorter order: it must be sent');
  assert.strictEqual(Patch.orderOnly(snap, patchTo(withRows([rows[0], rows[1], rows[2], { _id: 'r4', A: '4' }]))), false, 'a new student');
  assert.strictEqual(Patch.orderOnly(snap, patchTo(withRows([rows[1], { _id: 'r1', A: 'changed' }, rows[2]]))), false, 'a changed cell, moved or not');
  assert.strictEqual(Patch.orderOnly(snap, patchTo({ ...book, sheets: [{ ...book.sheets[0], name: 'January' }, book.sheets[1]] })), false, 'a change to the intake itself');
  assert.strictEqual(Patch.orderOnly(snap, patchTo({ ...book, sheets: [book.sheets[1], book.sheets[0]] })), false, 'the intakes in another order');
  assert.strictEqual(Patch.orderOnly(snap, { sheetOrder: ['s1', 's2'], sheets: [{ id: 's1', rowOrder: ['r1', 'r2', 'zz'] }] }), false, 'a row the server does not have');
  assert.strictEqual(Patch.orderOnly(null, patchTo(withRows([rows[2], rows[0], rows[1]]))), false, 'nothing to compare with: send');
  // The page asks before it marks itself unsaved (opening All Students) and before it sends (any other change, a change of intake tab).
  const app = read('student-details/app.js');
  // Each time it also takes the order as read (synced), which is where the answer to the old save left the page: its next saves carry
  // no order, and putMyChangesOnTop (the rescue after a restart, which stops when the page has an order of its own) works as before.
  // In the browser, with a real server: test/speed-1-4-team-order.test.js.
  // Since the full check of version 1.6 (admin 6) the same holds for Admin: opening All Students writes nothing for anyone.
  assert.ok(app.includes('if (patch && Patch.orderOnly(synced, patch)) { synced = grouped; return; }'), 'the regroup after opening does not mark a page unsaved');
  assert.ok(app.includes('const orderAlone = Boolean(patch && synced && !Patch.isEmpty(patch, { sheets }) && Patch.orderOnly(synced, patch));'));
  assert.ok(app.includes('if (patch && synced && (orderAlone || Patch.isEmpty(patch, { sheets }))) {\n        if (orderAlone) synced = sentSnap;'), 'saveData sends nothing for it');
  assert.ok(app.includes('if (meNow.meta !== was.meta || meNow.order !== was.order) return false;'), 'the rescue is as it was: plain cell changes only');
  // The server is as it was: a team's save goes through teamSave, which works out cells, new and deleted students and no order.
  const server = read('student-details/server.js');
  assert.ok(server.includes('if (teamOf(req.user)) return handleTeamSave(req, res, parsed || {});'));
  assert.ok(server.includes('if (!changes.length && !adds.length && !deletes.length && !dropped) return { status: 200, body: { ok: true, revision: current.revision, reload: behind } };'));
});

test('the sheet draws a dropdown cell as a label; the real dropdown is made when the cell is used', () => {
  const app = read('student-details/app.js');
  assert.ok(app.includes('td.appendChild(selectFace(rowIdx, col, val));'), 'a row is built with labels');
  assert.match(app, /function openSelectCell\(td\) \{[\s\S]{0,700}const select = buildSelect\(rowIdx, col, rows\[rowIdx\]\[col\] \|\| ''\);\s*face\.replaceWith\(select\);/);
  assert.ok(app.includes("const control = td.querySelector('select, input') || (td.classList.contains('date') ? openDateCell(td) : openSelectCell(td));"), 'the keyboard opens it too');
  // The label takes every rule the dropdown took: no rule is left that is written for "select.status-select" alone and gives it a look.
  for (const file of ['student-details/style.css', 'shared/theme.css', 'shared/apple.css']) {
    // Left out: the parts only a real dropdown has (its list, its tick, its choices, open or with the keyboard on it), and the rule
    // that turns on the browser's own drawing of the list (appearance: base-select), which means nothing for a label.
    const left = rulesOfAll(read(file)).filter(([, block]) => !/^\s*appearance:\s*base-select;?\s*$/.test(block)).flatMap(([sels]) => sels)
      .filter((s) => /(^|[\s>+~(,])select\.status-select(?![\w-])/.test(s) && !/::picker|::checkmark|:open|:focus|option|optgroup/.test(s));
    assert.deepStrictEqual(left, [], `${file}: write ":is(select, span).status-select" so the label looks the same`);
  }
});
// [[selectors], declarations] of every rule (the innermost blocks, so rules inside @media are read too).
function rulesOfAll(css) {
  const out = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, ' ').matchAll(/([^{}]+)\{([^{}]*)\}/g)) { const head = m[1].trim(); if (head && !head.startsWith('@')) out.push([splitTop(head, ',').map((s) => s.trim()), m[2]]); }
  return out;
}

test('in the browser: one row put into a long list styles a few parts again, not the whole list (every look)', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await playwright.chromium.launch(); } catch (e) { t.skip('no Chromium browser available'); return; }
  try {
    // The real style sheets on a bare page, with a list like Today's: 150 task rows, 9 parts each. The browser itself says how many
    // parts it styled again (its timeline record of each style pass). With the two "any part after any other part" rules it was the
    // whole list, each part twice (2,720); with a span, div or button rule of that kind it would be most of it.
    const sheet = (rel) => `<style>${read(rel).replace(/<\/style/g, '<\\/style')}</style>`;
    const BASE = ['shared/ui.css', 'student-details/portal.css', 'shared/theme.css', 'shared/apple.css'];
    const LOOKS = [
      ['the Apple look', 'class="app-apple"', BASE],
      ['the Chrome look', 'class="app-apple app-chrome"', [...BASE, 'shared/chrome.css']],
      ['the Chrome look, dark', 'class="app-apple app-chrome" data-theme="dark"', [...BASE, 'shared/dark.css', 'shared/chrome.css']],
    ];
    const row = (i) => `<article class="tdx tda-row"><div class="tdx-head"><span class="tdx-av">A</span><div class="tdx-main"><div class="tdx-name-line"><span class="tdx-name">Student ${i}</span><span class="badge">Stage</span></div><p class="tdx-task">Call the student</p></div><button type="button" class="btn">Open</button></div></article>`;
    for (const [name, attrs, sheets] of LOOKS) {
      const page = await browser.newPage();
      await page.setContent(`<!DOCTYPE html><html ${attrs}><head>${sheets.map(sheet).join('')}</head><body class="p-body"><main class="p-main"><div class="p-card"><div class="tdx-list" id="list">${Array.from({ length: 150 }, (_, i) => row(i)).join('')}</div></div></main></body></html>`);
      const styled = async (change) => {
        await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] });
        await page.evaluate(change);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const events = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
        return events.filter((e) => e.name === 'UpdateLayoutTree').reduce((sum, e) => sum + ((e.args && e.args.elementCount) || 0), 0);
      };
      const parts = await page.evaluate(() => document.querySelectorAll('#list *').length);
      assert.strictEqual(parts, 1350);
      const added = await styled(() => { const list = document.getElementById('list'); const copy = list.children[70].cloneNode(true); copy.id = 'new'; list.children[70].before(copy); });
      const removed = await styled(() => { document.getElementById('new').remove(); });
      assert.ok(added > 0, `${name}: the browser reported its style pass`);
      assert.ok(added < parts && removed < parts, `${name}: a row put into the list styled ${added} parts again and taking it out ${removed}, of a list of ${parts}: some rule makes the browser style the whole list (see the test of "next to" rules above)`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

// The label of a dropdown cell must be the dropdown, to the pixel: the real dropdown is drawn in a cell, a picture is taken, the
// dropdown is swapped for its label (built as app.js builds it) in the very same place, and a second picture is taken. The cells
// stand at uneven places (widths with fractions, the page at 80%), since a letter's edge can differ only there. A cell this account
// cannot change is drawn plain and cut at its words' own box (style.css, overflow-clip-margin), which is what this caught.
test('in the browser: the label of a dropdown cell is the dropdown to the pixel, locked or not (every look)', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await playwright.chromium.launch(); } catch (e) { t.skip('no Chromium browser available'); return; }
  try {
    const sheet = (rel) => `<style>${read(rel).replace(/<\/style/g, '<\\/style')}</style>`;
    const BASE = ['shared/header.css', 'shared/ui.css', 'student-details/style.css', 'student-details/portal.css', 'shared/theme.css', 'shared/apple.css'];
    const LOOKS = [
      ['the Apple look', 'class="sr360-sheet app-apple" data-size="medium"', BASE],
      ['the Apple look, dark', 'class="sr360-sheet app-apple" data-size="medium" data-theme="dark"', [...BASE, 'shared/dark.css']],
      ['the Chrome look', 'class="sr360-sheet app-apple app-only app-chrome" data-size="medium"', [...BASE, 'shared/chrome.css']],
      ['the Chrome look, dark', 'class="sr360-sheet app-apple app-only app-chrome" data-size="medium" data-theme="dark"', [...BASE, 'shared/dark.css', 'shared/chrome.css']],
    ];
    // What a cell can say: nothing yet, each badge colour, and a name too long for a narrow column (cut with "...").
    const VALUES = ['', 'Application Stage', 'Offer Received', 'Visa Rejected', 'Defer', 'Head Office', 'Oxford International Education Group'];
    const WIDTHS = [150, 163.3, 171.7, 188.45, 96.5, 240.15];
    const badge = (v) => { const x = v.toLowerCase(); return !x ? 'badge-gray' : /(reject|fail)/.test(x) ? 'badge-red' : /(issued|passed|received|done|submitted)/.test(x) ? 'badge-green' : /(lodge|requested|pending|waiting|inquiry|stage|booked)/.test(x) ? 'badge-blue' : /(not|no|fail|reject|hold|defer|withdrawn)/.test(x) ? 'badge-amber' : 'badge-gray'; };
    // The label and the dropdown take the same classes (pillClass: the badge colour, and on the Status column the stage tone that
    // all-students.css reads; this test's sheets do not hold that file, so the badge class is what draws them here).
    const appJs = read('student-details/app.js');
    assert.ok(appJs.includes("face.className = 'status-select sel-face ' + pillClass(col, val) + (val ? '' : ' sel-empty');"), 'the label is built as this test builds it');
    assert.ok(appJs.includes("select.className = 'status-select ' + pillClass(col, val);"), 'the dropdown takes the same classes as its label');
    assert.ok(/function pillClass\(col, val\) \{[\s\S]{0,200}return badgeClass\(val\) \+/.test(appJs), 'pillClass starts from the badge class');
    const cell = (v, locked, w) => `<td data-col="APPLICATION STATUS" class="${locked ? 'locked' : ''}" style="width:${w}px"><select class="status-select ${badge(v)}" data-v="${v}"${locked ? ' disabled' : ''}>${v ? `<option value="">Select</option><option selected>${v}</option>` : '<option value="" selected>Select</option>'}</select></td>`;
    const rowsHtml = VALUES.flatMap((v, i) => [false, true].map((locked) => `<tr data-row-idx="${i * 2 + (locked ? 1 : 0)}" class="${i % 2 ? 'alt' : ''}"><td class="col-idx">${i + 1}</td>${WIDTHS.map((w) => cell(v, locked, w)).join('')}</tr>`)).join('');
    for (const [name, attrs, sheets] of LOOKS) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.setContent(`<!DOCTYPE html><html ${attrs}><head>${sheets.map(sheet).join('')}</head><body class="sr360-sheet"><main class="app-main"><div class="table-wrap"><table id="sheet" style="width:${56 + WIDTHS.reduce((a, b) => a + b, 0)}px;min-width:0"><thead><tr id="headerRow"><th class="col-idx" style="width:56px">S.N</th>${WIDTHS.map((w) => `<th data-col="APPLICATION STATUS" style="width:${w}px">Status</th>`).join('')}</tr></thead><tbody id="body">${rowsHtml}</tbody></table></div></main></body></html>`);
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(2, 2);
      const picture = () => page.locator('#sheet').screenshot();
      const withDropdowns = await picture();
      const swapped = await page.evaluate(() => {
        let n = 0;
        document.querySelectorAll('#body select.status-select').forEach((select) => {
          const v = select.dataset.v; const face = document.createElement('span');
          face.className = 'status-select sel-face ' + [...select.classList].find((c) => c.startsWith('badge-')) + (v ? '' : ' sel-empty');
          face.textContent = v || 'Select';
          if (select.disabled) face.setAttribute('aria-disabled', 'true');
          select.replaceWith(face); n += 1;
        });
        return n;
      });
      assert.strictEqual(swapped, VALUES.length * 2 * WIDTHS.length);
      // The narrow column really cuts the long name (so the "..." of a dropdown and of its label are compared too), locked or not.
      const cut = await page.evaluate(() => [...document.querySelectorAll('#body td:nth-child(6) > .sel-face')].filter((face) => { const r = document.createRange(); r.selectNodeContents(face); return r.getBoundingClientRect().width > face.getBoundingClientRect().width; }).map((face) => face.textContent + (face.getAttribute('aria-disabled') ? ' (locked)' : '')));
      assert.deepStrictEqual(cut.filter((x) => x.startsWith('Oxford')), ['Oxford International Education Group', 'Oxford International Education Group (locked)'], `${name}: the long name is cut in the narrow column`);
      const withLabels = await picture();
      const differ = await page.evaluate(async ([a, b]) => {
        const load = (b64) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + b64; });
        const [ia, ib] = await Promise.all([load(a), load(b)]);
        if (ia.width !== ib.width || ia.height !== ib.height) return { size: [ia.width, ia.height, ib.width, ib.height] };
        const data = (i) => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
        const da = data(ia), db = data(ib); let n = 0; const at = [];
        for (let j = 0; j < da.length; j += 4) if (da[j] !== db[j] || da[j + 1] !== db[j + 1] || da[j + 2] !== db[j + 2]) { n += 1; if (at.length < 5) at.push([(j / 4) % ia.width, Math.floor(j / 4 / ia.width)]); }
        return { n, at, size: [ia.width, ia.height] };
      }, [withDropdowns.toString('base64'), withLabels.toString('base64')]);
      assert.ok(differ.size[0] > 800 && differ.size[1] > 300, `${name}: the sheet was drawn (${differ.size})`);
      assert.strictEqual(differ.n, 0, `${name}: ${differ.n} pixel(s) differ between the dropdowns and their labels, first at ${JSON.stringify(differ.at)}`);
      await page.close();
    }
  } finally { await browser.close(); }
});
