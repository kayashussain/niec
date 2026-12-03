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

test('dates on Today, Follow-up, the card and My dashboard: one kept formatter per style writes exactly what toLocaleDateString wrote', () => {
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
      const before = options.hour ? d.toLocaleTimeString(locale, options) : d.toLocaleDateString(locale, options);
      assert.strictEqual(dateText(d, locale, options), before);
      checked++;
    }
  }
  assert.strictEqual(dateText(new Date('not a date'), 'en-GB', { day: 'numeric' }), new Date('not a date').toLocaleDateString('en-GB', { day: 'numeric' }));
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
