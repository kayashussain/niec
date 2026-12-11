// Round 9 (10 Dec 2026): three faults of the Follow-up Team's list and the side menu, found by an earlier review.
// 1. The Follow-up Team's own page (its home, /students) at 910 px wide (zoom 150% on the 1366 x 768 laptop): the row number ("107")
//    and the stage ("Inquiry") ran past their cells into the next one; widening them, the intake chip must not run out either.
// 2. The side menu's home link (#niecHome), the Search button and the account button: what the eye reads ("SR", "Ctrl K", the
//    initials, the team) was not inside the accessible name (axe label-content-name-mismatch, WCAG 2.5.3). The marks are drawn from
//    data-glyph now, so nothing on screen changes; Today's four tiles read "Late 6 Waiting ...", inside "Late: 6. Waiting ...".
// 3. A count on the grey switch (Today's tabs, the Follow-up tabs) was #69707c on #f0f2f5, 4.4 to 1: now #636a76.
// Made-up data only. The browser parts need Playwright (and axe-core: npm i --no-save axe-core@4.14.1).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }
let axeSource = null;
try { axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { /* the accessibility part skips itself */ }

test('round 9: the styles and the menu markup carry the fixes', () => {
  const build = read('scripts/build-chrome.js');
  const chrome = read('shared/chrome.css');
  for (const css of [build, chrome]) {
    assert.match(css, /\.fu-row\.live \{ grid-template-columns: 40px minmax\(176px, 2fr\) minmax\(72px, \.6fr\) minmax\(140px, 1fr\) minmax\(70px, \.7fr\) minmax\(0, 2fr\) 118px(?: !important)?; \}/, 'the narrow Follow-up columns');
    assert.match(css, /\.fu-row\.live > \.fu-num, [^;\n]*?\.fu-row\.live\.head > :first-child \{ padding-right: 0(?: !important)?; \}/, 'the number keeps its place');
    assert.match(css, /\.tda-view-n, [^;\n]*?\{ color: #636a76(?: !important)?; background: none(?: !important)?; \}/, 'the Today tab count');
    assert.match(css, /\.fu-seg button i \{ margin: 0(?: !important)?; font-style: normal(?: !important)?; font-size: 12px(?: !important)?; font-weight: 500(?: !important)?; color: #636a76(?: !important)?; \}/, 'the Follow-up tab count');
  }
  const header = read('shared/header.js');
  assert.match(header, /<span class="niec-sr" aria-hidden="true" data-glyph="SR"><\/span><span class="niec-brand-name">Student Recruit 360<\/span>/);
  assert.match(header, /aria-label="Student Recruit 360 home"/);
  assert.match(header, /<kbd class="niec-kbd" aria-hidden="true" data-glyph="Ctrl K"><\/kbd>/);
  assert.match(header, /\.niec-kbd'\)\.dataset\.glyph = '⌘K'/);
  assert.match(header, /<span class="niec-avatar" aria-hidden="true" data-glyph="\$\{esc\(initials\)\}"><\/span>/);
  assert.match(header, /aria-label="Account menu for \$\{esc\(me\.name\)\}\$\{me\.roleLabel \? `, \$\{esc\(me\.roleLabel\)\}` : ''\}"/);
  assert.match(read('shared/header.css'), /\.niec-header \[data-glyph\]::before \{ content: attr\(data-glyph\); \}/);
  assert.match(read('student-details/today-page.js'), /el\('span', 'tda-tile-k', label\), ' ', el\('span', 'tda-tile-n', String\(n\)\), ' ', el\('span', 'tda-tile-s', line\)/);
});

async function setUp(t) {
  const { agentDemo, PASSWORD } = require('./helpers/agent-demo');
  const demo = await agentDemo(t);
  const { launchOffline } = require('./helpers/offline-browser');
  const browser = await launchOffline(playwright);
  t.after(() => browser.close());
  const open = async (user, url, width) => {
    const ctx = await browser.newContext({ baseURL: demo.base, viewport: { width, height: 768 }, deviceScaleFactor: 1 });
    assert.ok((await ctx.request.post('/api/login', { data: { username: user, password: PASSWORD } })).ok(), `${user} logs in`);
    const page = await ctx.newPage();
    await page.goto(demo.base + url);
    await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => { /* a page that keeps a connection open */ });
    await page.waitForTimeout(600);
    page.ctx = ctx;
    return page;
  };
  return { open };
}

test('round 9: on the Follow-up Team\'s list no number, stage or intake runs past its cell, at 910, 1366 and 2040 px', { timeout: 300000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let s;
  try { s = await setUp(t); } catch (e) { t.skip('no Chromium browser available'); return; }
  for (const width of [910, 1366, 2040]) {
    const page = await s.open('sunita', '/students', width);
    await page.waitForSelector('.fu-row.live:not(.head)');
    // Every row drawn (the rows far down are skipped until scrolled to), then each word's own box against its cell's.
    await page.addStyleTag({ content: '* { content-visibility: visible !important; }' });
    await page.waitForTimeout(300);
    const out = await page.evaluate(() => {
      const bad = [];
      for (const row of [...document.querySelectorAll('.fu-row.live:not(.head)')]) {
        for (const cell of row.children) {
          const c = cell.getBoundingClientRect();
          for (const word of [...(cell.matches('.fu-num') ? [cell] : []), ...cell.querySelectorAll('.fu-stage, .fu-from, .fu-name')]) {
            const range = document.createRange();
            range.selectNodeContents(word);
            const r = range.getBoundingClientRect();
            const box = word.getBoundingClientRect();
            const right = Math.max(r.right, word.classList.contains('fu-from') ? box.right : 0);
            if (r.width && right > c.right + 0.5) bad.push(`${word.className} "${word.textContent.trim()}" ends at ${right.toFixed(1)}, its cell at ${c.right.toFixed(1)}`);
          }
        }
      }
      return { rows: document.querySelectorAll('.fu-row.live:not(.head)').length, bad: bad.slice(0, 6) };
    });
    assert.ok(out.rows > 100, `the demo's list is drawn at ${width}`);
    assert.deepStrictEqual(out.bad, [], `at ${width} px`);
    // The page itself stays inside the window.
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `no sideways scroll at ${width}`);
    await page.ctx.close();
  }
});

test('round 9: the menu marks look as before, and Today and All Students have no label-in-name or contrast fault', { timeout: 600000, skip: (!playwright && 'Playwright is not installed') || (!axeSource && 'axe-core is not installed') }, async (t) => {
  let s;
  try { s = await setUp(t); } catch (e) { t.skip('no Chromium browser available'); return; }
  const look = await s.open('asha', '/today', 1366);
  const marks = await look.evaluate(() => ['.niec-sr', '.niec-kbd', '.niec-avatar'].map((sel) => {
    const e = document.querySelector(sel);
    return [sel, getComputedStyle(e, '::before').content, Math.round(e.getBoundingClientRect().width) > 0];
  }));
  assert.deepStrictEqual(marks, [['.niec-sr', '"SR"', true], ['.niec-kbd', '"Ctrl K"', true], ['.niec-avatar', '"AD"', true]], 'the marks are drawn');
  await look.ctx.close();
  const users = ['owner', 'chief', 'asha', 'bikram', 'sunita', 'chitwan', 'agentowner', 'agentmember', 'bd'];
  for (const user of users) {
    for (const url of ['/today', '/students']) {
      const page = await s.open(user, url, 1366);
      await page.evaluate(axeSource);
      const r = await page.evaluate(() => axe.run({ runOnly: { type: 'rule', values: ['label-content-name-mismatch', 'color-contrast'] } }));
      const found = r.violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].target.join(' ')}`);
      assert.deepStrictEqual(found, [], `${user} ${url}`);
      await page.ctx.close();
    }
  }
});
