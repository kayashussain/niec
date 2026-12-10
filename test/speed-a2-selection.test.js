// Speed round 2 (10 Dec 2026, account A): the colours of selected words (::selection).
// Every ::selection rule of the portal named every element under html or body ("html:root body ::selection"), so the browser worked
// out a ::selection style for every element of every page, matching all the style rules a second time for it: about half of All
// Students' styling time. The server now writes each such rule for the children of what it names ("html:root body > *::selection") and
// a bare "::selection" for the page's root; the browser passes a ::selection style down to the children (CSS highlight inheritance,
// Chromium 134 and later), so every element shows the same colours as before (shared/css-buckets.js selectionByInheritance).
// Checked here: the forms written; the list of every ::selection rule of the portal (a new one must be checked against the rule of the
// comment in css-buckets.js before it is added here); and in the browser, every ::selection rule of the portal, as written and as sent,
// on a page of every kind (the Chrome look or not, light or dark, the Incentive page's own colours), element by element.
// The real pages of every team are compared too, every element's ::selection included (test/css-buckets.test.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const { selectionByInheritance, fileableCss } = require('../shared/css-buckets');
const { stripCssComments } = require('../shared/server-utils');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* skipped below */ }
const ROOT = path.join(__dirname, '..');

test('the forms written: the children of what the rule names, the root for a bare ::selection, anything else as it was', () => {
  assert.strictEqual(selectionByInheritance('::selection'), ':where(:root)::selection');
  assert.strictEqual(selectionByInheritance('html:root body ::selection'), 'html:root body > *::selection');
  assert.strictEqual(selectionByInheritance('html.app-chrome:not([data-theme="dark"]) ::selection'), 'html.app-chrome:not([data-theme="dark"]) > *::selection');
  for (const keep of ['a > ::selection', 'x::selection', 'p ::before', '.a ::selection::x', 'x :is(a, b)']) assert.strictEqual(selectionByInheritance(keep), keep);
  assert.strictEqual(fileableCss('::selection{background:red}html body ::selection, .q{color:blue}@media print{x ::selection{color:red}}'),
    ':where(:root)::selection{background:red}html body > *::selection,.q{color:blue}@media print{x > *::selection{color:red}}');
});

// Every style file and page style block of the portal, without comments.
const STYLES = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => /\.(css|html)$/.test(f) && !/^test\//.test(f)).map((f) => {
  let t = fs.readFileSync(path.join(ROOT, f), 'utf8');
  if (f.endsWith('.html')) t = [...t.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
  return [f, stripCssComments(t)];
});
const selectionRules = () => STYLES.flatMap(([f, css]) => [...css.matchAll(/([^{}]*::selection[^{}]*)\{([^{}]*)\}/g)].map((m) => ({ f, sel: m[1].trim().replace(/\s+/g, ' '), body: m[2].trim() })));

test('every ::selection rule of the portal is one checked for highlight inheritance', () => {
  // Each nests as the rule in css-buckets.js needs: the rule for the deeper element (body, the Incentive page) outweighs the one for html
  // on every colour they both set, in every look (the Chrome look's body rule always comes with its html rule).
  const want = [
    'shared/apple.css | html:root body ::selection',
    'shared/canvas-incentive.css | #cvIncentive#cvIncentive#cvIncentive#cvIncentive#cvIncentive#cvIncentive ::selection',
    'shared/chrome.css | .app-chrome:not([data-theme="dark"]) ::selection',
    'shared/chrome.css | html.app-chrome:not([data-theme="dark"]) ::selection',
    'shared/chrome.css | html.app-chrome:not([data-theme="dark"]):root body ::selection',
    'shared/dark.css | html[data-theme="dark"] ::selection',
    'shared/dark.css | html[data-theme="dark"]:root body ::selection',
    'shared/theme.css | ::selection',
    'shared/ui.css | ::selection',
  ];
  const have = [...new Set(selectionRules().flatMap((r) => r.sel.split(',').map((s) => s.trim()).filter((s) => s.includes('::selection')).map((s) => `${r.f} | ${s}`)))].sort();
  assert.deepStrictEqual(have, want.sort());
});

test('in the browser: every element selects in the same colours, in every look', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await playwright.chromium.launch(); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const rules = selectionRules();
  const written = rules.map((r) => `${r.sel}{${r.body}}`).join('\n');
  const sent = rules.map((r) => fileableCss(`${r.sel}{${r.body}}`)).join('\n');
  assert.ok(sent.includes('> *::selection') && sent !== written, 'the rules are sent rewritten');
  // Elements at every depth, a text field, a table and the Incentive page's own block (as a block inside body and as body itself).
  const tree = (bodyId) => `<body${bodyId ? ' id="cvIncentive"' : ''}>words<main class="p-page"><div${bodyId ? '' : ' id="cvIncentive"'}><p>a <b>b <i>c</i></b></p><input value="x"><table><tr><td><span>d</span></td></tr></table></div><section><h1>e</h1><ul><li><a href="#">f</a></li></ul></section></main><dialog open><p>g</p></dialog></body>`;
  const page = await browser.newPage();
  let compared = 0;
  for (const htmlClass of ['', 'app-apple app-chrome app-admin', 'app-chrome']) {
    for (const theme of ['light', 'dark']) {
      for (const bodyId of [false, true]) {
        const read = async (css) => {
          await page.setContent(`<!doctype html><html class="${htmlClass}" data-theme="${theme}"><head><style>${css}</style></head>${tree(bodyId)}</html>`);
          return page.evaluate(() => [document.documentElement, ...document.querySelectorAll('body, body *')].map((e) => {
            const s = getComputedStyle(e, '::selection'); const out = [];
            for (let i = 0; i < s.length; i += 1) out.push(`${s[i]}:${s.getPropertyValue(s[i])}`);
            return `${e.tagName}#${e.id} ${out.sort().join(';')}`;
          }));
        };
        const a = await read(written); const b = await read(sent);
        assert.deepStrictEqual(b, a, `${htmlClass || 'no look'} ${theme} ${bodyId ? 'body#cvIncentive' : ''}`);
        compared += a.length;
      }
    }
  }
  assert.ok(compared > 200, `${compared} elements compared`);
});
