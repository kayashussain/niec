// Speed (11 Dec 2026): style sheets sent smaller, the same look to the pixel (shared/css-slim.js on the way to the browser, and the
// rules for parts no page has any more left out of chrome.css by scripts/build-chrome.js). Checked here: each step on small examples;
// in Chromium, every selector it trusts is read by the browser and every value it lets overrule another is one the browser takes (for
// a property the browser knows: "-webkit-backdrop-filter" is Safari's, and both values are dropped alike by Chromium); the
// names it uses only for weight are on no element of any page. test/css-buckets.test.js compares every style of every element of nine
// pages (Admin, the Application, Mock and Follow-up Teams, a branch) as sent and as written; the whole tour of every team, every card
// tab and the main windows at 1366, 910 and 2040 wide was compared pixel by pixel with origin/master (VERSION-1.4-SPEED.md).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { launchOffline } = require('./helpers/offline-browser');
const { slimCss, parse, knownSelector, safeValue, PAD_ID } = require('../shared/css-slim');
const { stripCssComments } = require('../shared/server-utils');
const { nameUsed, neededNames } = require('../scripts/build-chrome');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* skipped below */ }
const ROOT = path.join(__dirname, '..');
const CSS_FILES = ['shared', 'student-details'].flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.css')).map((f) => path.join(d, f)));
const source = (rel) => stripCssComments(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

test('a later declaration of the same selector overrules an earlier one; a fallback, @media, !important and unknown forms are kept', () => {
  assert.strictEqual(slimCss('a { color: #f00; }\nb { margin: 0 }\na { color: #00f; }'), 'b{margin:0}a{color:#00f}');
  assert.strictEqual(slimCss('a{color:#f00}a{color:sienna}'), 'a{color:#f00;color:sienna}', 'a word not known here never overrules');
  // the same value again: the first goes
  assert.strictEqual(slimCss('a{width:-webkit-fill-available}a{width:-webkit-fill-available}'), 'a{width:-webkit-fill-available}');
  // a fallback the browser may not read stays
  assert.strictEqual(slimCss('a{height:100vh;height:100dvh}'), 'a{height:100vh;height:100dvh}');
  assert.strictEqual(slimCss('a{display:-webkit-box}a{display:flex}'), 'a{display:-webkit-box;display:flex}');
  // !important wins wherever it stands; a plain later one does not overrule it
  assert.strictEqual(slimCss('a{color:#f00!important}a{color:#00f}'), 'a{color:#f00!important}');
  assert.strictEqual(slimCss('a{color:#f00}a{color:#00f !important}'), 'a{color:#00f!important}');
  // a rule at the top overrules the same rule inside @media, never the other way round
  assert.strictEqual(slimCss('@media (max-width: 900px){a{color:#f00}}a{color:#00f}'), 'a{color:#00f}');
  assert.strictEqual(slimCss('a{color:#f00}@media (max-width: 900px){a{color:#00f}}'), 'a{color:#f00}@media (max-width: 900px){a{color:#00f}}');
  // a selector written differently is another selector
  assert.strictEqual(slimCss('a.b{color:#f00}.b{color:#00f}'), 'a.b{color:#f00}.b{color:#00f}');
  // a list with a form not known here is neither overruled nor trusted to overrule
  assert.strictEqual(slimCss('a,b::-moz-thing{color:#f00}a{color:#00f}'), 'a,b::-moz-thing{color:#f00}a{color:#00f}');
  assert.strictEqual(slimCss('a{color:#f00}a,b::-moz-thing{color:#00f}'), 'a{color:#f00}a,b::-moz-thing{color:#00f}');
});

test('neighbours are joined, empty rules go, white space and weight-only names are written short', () => {
  assert.strictEqual(slimCss('a{color:red}\na{margin:0}'), 'a{color:red;margin:0}');
  assert.strictEqual(slimCss('a{color:red}\nb > c{color:red}'), 'a,b>c{color:red}');
  assert.strictEqual(slimCss('a{color:red}\nb::-moz-thing{color:red}'), 'a{color:red}b::-moz-thing{color:red}', 'never joined with a form a browser may drop');
  assert.strictEqual(slimCss('a{}b{color:red}'), 'b{color:red}');
  assert.strictEqual(slimCss('@media print{a{color:red}}@media print{b{margin:0}}'), '@media print{a{color:red}b{margin:0}}');
  assert.strictEqual(slimCss('html.x:not([data-theme="dark"]):root:not(#cr0):not(#cr1):not(#cr2) .y{color:red}'), 'html.x:not([data-theme=dark]):root:not(#cr0#cr1#cr2) .y{color:red}');
  assert.strictEqual(slimCss('a[title="two words"]{color:red}'), 'a[title="two words"]{color:red}');
  assert.strictEqual(slimCss('a{content:"a  b";--x:  1px  2px}'), 'a{content:"a  b";--x:1px  2px}', 'strings and custom properties keep their insides');
  // kept as written
  const odd = '@font-face{font-family:x;src:url(a.woff2)}@keyframes k{from{opacity:0}to{opacity:1}}.n{&:hover{color:red}}';
  assert.strictEqual(slimCss(odd), odd);
});

test('every style sheet the portal serves: made smaller, and read the same twice (nothing left to take out)', () => {
  let before = 0; let after = 0;
  CSS_FILES.forEach((rel) => {
    const css = source(rel);
    const once = slimCss(css);
    assert.ok(parse(once), `${rel}: read back`);
    assert.strictEqual(slimCss(once), once, `${rel}: a second pass changes nothing`);
    before += css.length; after += once.length;
  });
  assert.ok(after < before * 0.9, `smaller (${before} to ${after})`);
});

test('the names used only for weight inside :not() are on no element of any page, script or template', () => {
  const pads = new Set();
  CSS_FILES.concat(['scripts/build-chrome.js', 'scripts/chrome-commission.js']).forEach((rel) => {
    for (const m of fs.readFileSync(path.join(ROOT, rel), 'utf8').matchAll(/:not\(#([a-z]{2}\d{1,2})\)/g)) pads.add(m[1]);
  });
  assert.ok(pads.size > 20, `${pads.size} names`);
  [...pads].forEach((p) => assert.ok(PAD_ID.test(p)));
  const sources = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!['node_modules', 'fonts', 'login-slides', 'partner-logos'].includes(e.name)) walk(p); } else if (/\.(js|html|json)$/.test(e.name)) sources.push([p, fs.readFileSync(p, 'utf8')]);
  });
  ['student-details', 'shared', 'counselor-incentive', 'gateway'].forEach((d) => walk(path.join(ROOT, d)));
  const found = [];
  pads.forEach((pad) => sources.forEach(([file, text]) => { if (new RegExp(`(?<![\\w#-])${pad}(?![\\w-])`).test(text)) found.push(`${pad} in ${path.relative(ROOT, file)}`); }));
  assert.deepStrictEqual(found, []);
});

test('chrome.css: rules for parts no page has are left out, those for parts a page has stay', () => {
  ['p-dialog', 'nc-tab', 'niec-nav', 'view', 'tda-page', 'app-chrome', 'sr360-sheet'].forEach((n) => assert.ok(nameUsed(n), n));
  ['uc-card', 'lg-dl', 'sc-tabs', 'finderBox'].forEach((n) => assert.ok(!nameUsed(n), n));
  const needing = [];
  const visit = (nodes) => nodes.forEach((n) => { if (n.t === 'group') visit(n.kids); else if (n.t === 'rule') n.sels.forEach((s) => { if ((neededNames(s) || []).some((x) => ['uc-card', 'lg-dl', 'sc-tabs', 'finderBox'].includes(x))) needing.push(s); }); });
  visit(parse(source('shared/chrome.css')));
  assert.deepStrictEqual(needing, [], 'no rule of chrome.css needs the old card or finder');
});

test('in Chromium: every selector it trusts is read, and every value it lets overrule another is taken', { timeout: 300000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const sels = new Set(); const values = new Set();
  const visit = (nodes) => nodes.forEach((n) => { if (n.t === 'group') visit(n.kids); else if (n.t === 'rule') n.sels.forEach((s) => sels.add(s)); });
  CSS_FILES.forEach((rel) => { const css = source(rel); visit(parse(slimCss(css)) || []); slimCss(css, values); });
  const known = [...sels].filter((s) => knownSelector(s));
  assert.ok(known.length > 3000, `${known.length} selectors`);
  assert.ok(values.size > 100, `${values.size} values`);
  [...values].forEach((v) => assert.ok(safeValue(v.slice(v.indexOf(':') + 1).trim())));
  const page = await browser.newPage();
  await page.setContent('<!doctype html><title>x</title>');
  const bad = await page.evaluate(([list, vals]) => {
    const out = [];
    const sheet = new CSSStyleSheet();
    list.forEach((s) => { sheet.replaceSync(`${s}{color:red}`); if (sheet.cssRules.length !== 1) out.push('selector ' + s); });
    vals.forEach((pv) => { const at = pv.indexOf(':'); const prop = pv.slice(0, at).trim(); const v = pv.slice(at + 1).trim(); if (!prop.startsWith('--') && CSS.supports(prop, 'initial') && !CSS.supports(prop, v)) out.push('value ' + pv); });
    return out;
  }, [known, [...values]]);
  assert.deepStrictEqual(bad.slice(0, 10), [], `${bad.length} not read by Chromium`);
});
