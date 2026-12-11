// Round 10 (11 Dec 2026): three accessibility faults found by the last round, and the agent's words.
// 1. Universities: the intake buttons (.ic-tile, the chosen one .is-pick) were named "January 2027. Courses starting ..." while
//    "Suggested now" (or "Their intake") is drawn on them, and the words had no space between them: axe label-content-name-mismatch.
//    The name now holds every word drawn on the tile, in order, and a space stands between the words (flex boxes: nothing moves).
// 2. The agent's Dashboard (and a branch's): the figures (.bd-fig-*) were named "Students: 3. Show who" while "In this intake" and
//    the intake names under the little bars are drawn on them. The name holds the note; the intake names are drawn from data-glyph.
// 3. The owner's Dashboard: the count of a hidden line in "Ups and downs over time" (.tr-key.off small) was #69707c at .7 opacity
//    (#969ba3, 2.8 to 1); it is #71767e at full opacity (4.6 to 1), the nearest darker grey.
// 4. The agent's words: no "What NIEC needs from you" (answer 84), no "sheet", "row" or "must" in a sentence an agent reads on its own
//    pages, no column name in capitals in its messages.
// Made-up data only. The browser part needs Playwright and axe-core (npm i --no-save axe-core@4.14.1).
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

test('round 10: the code carries the three accessibility fixes', () => {
  const ic = read('student-details/intake-choice.js');
  assert.match(ic, /const tileName = \(b\) => \[\.\.\.b\.querySelectorAll\('\.ic-tag, \.ic-tile-name, \.ic-tile-range, \.ic-tile-note'\)\]/);
  assert.match(ic, /b\.append\(top, ' ', el\('span', 'ic-tile-name', s\.title\), ' ', el\('span', 'ic-tile-range', s\.range\), ' ', note\);/);
  assert.match(ic, /top\.append\(' ', el\('span', 'ic-tag', 'Suggested now'\)\)/);
  const md = read('student-details/my-dashboard-page.js');
  assert.match(md, /'aria-label': `\$\{label\}: \$\{num\(value\)\}\. \$\{note\}\. Show who`/);
  assert.match(md, /w\.dataset\.glyph = l;/);
  const cd = read('shared/canvas-dashboard.css');
  assert.match(cd, /\.bd-mini em span\[data-glyph\]::before \{ content: attr\(data-glyph\); \}/);
  assert.match(cd, /\.tr-key\.off small, [^{]*\.tr-key\.line\.off small \{ color: #71767e !important; opacity: 1 !important; \}/);
});

// Every quoted sentence of a file (a capital, a space, words), with the comments taken out first.
function sentences(src) {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1').replace(/<!--[\s\S]*?-->/g, '');
  const out = [];
  for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`|"((?:[^"\\\n]|\\.)*)"|>([^<>{}\n]+)</g)) {
    const s = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? '').replace(/\$\{[^}]*\}/g, 'X').replace(/<[^>]+>/g, ' ');
    if (/[A-Z][a-z]+ [a-z]+/.test(s)) out.push(s.trim());
  }
  return out;
}

test('round 10: the agent\'s own pages speak plainly, as to a partner', () => {
  const pages = ['student-details/agent-sic-page.js', 'student-details/agent-page.js', 'student-details/agent-waiting.js', 'student-details/agent-register.js',
    'student-details/agent-register.html', 'student-details/agent.html'];
  for (const f of pages) {
    const src = read(f);
    assert.ok(!src.includes('What NIEC needs from you'), `${f}: tasks are tasks (answer 84)`);
    assert.ok(!/[\u2013\u2014]/.test(src), `${f}: no long dashes`);
    for (const s of sentences(src)) {
      assert.ok(!/\b(sheet|sheets|row|rows)\b/i.test(s), `${f}: "${s}" names the sheet or a row`);
      assert.ok(!/\b(you|it) must\b|\bmust be\b/i.test(s), `${f}: "${s}" gives an order`);
      assert.ok(!/\b[A-Z]{3,} [A-Z]{3,}\b/.test(s.replace(/\b(NIEC|GBP|NPR|PDF|PNG|JPG|WEBP|SWIFT|BIC|CAS|UKVI|CSV)\b/g, '')), `${f}: "${s}" holds a column name in capitals`);
    }
  }
  // The messages the server sends an agent: no column names, no "must", the same words for the same thing.
  const server = ['student-details/agent-sic.js', 'student-details/agent-shared.js', 'student-details/agent-portal.js', 'student-details/agent-docs.js'].map(read).join('\n');
  const errors = [...server.matchAll(/error: (['`])((?:(?!\1)[^\\]|\\.)*)\1/g)].map((m) => m[2]);
  assert.ok(errors.length > 50, 'the messages are read');
  for (const e of errors) {
    // (Admin's and the Manager's own messages about an agent, on Partners, may name NIEC's columns.)
    if (!/\bthe agent\b|agent\\?'s\b/.test(e)) assert.ok(!/Visa Received Date|Payment Date|\bmust\b/.test(e), `"${e}"`);
    assert.ok(!/the student is not yours|Your agent is not set up/.test(e), `"${e}": one way to say it`);
  }
  assert.ok(!/What NIEC needs from you/.test(read('shared/header.js') + read('student-details/today-page.js') + read('student-details/student-page.js')), 'answer 84');
  // The All Students line of an agent: "3 of 3 students", and the numbers' "from your students" (it read "from the your students").
  const app = read('student-details/app.js');
  assert.match(app, /\$\{agentOwn\(\) \? 'students' : 'rows'\}/);
  assert.match(app, /\(\/\^Your \/\.test\(OFFICE_NAMES\[o\]\) \? '' : 'the '\)/);
});

async function setUp(t) {
  const { agentDemo, PASSWORD } = require('./helpers/agent-demo');
  const demo = await agentDemo(t);
  const { launchOffline } = require('./helpers/offline-browser');
  const browser = await launchOffline(playwright);
  t.after(() => browser.close());
  const open = async (user, url) => {
    const ctx = await browser.newContext({ baseURL: demo.base, viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
    assert.ok((await ctx.request.post('/api/login', { data: { username: user, password: PASSWORD } })).ok(), `${user} logs in`);
    const page = await ctx.newPage();
    await page.goto(demo.base + url);
    await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => { /* a page that keeps a connection open */ });
    await page.waitForTimeout(800);
    page.ctx = ctx;
    return page;
  };
  return { open };
}

test('round 10: Universities\' intake buttons, the agent\'s Dashboard and the owner\'s Dashboard pass axe at 1366 x 768', { timeout: 300000, skip: (!playwright && 'Playwright is not installed') || (!axeSource && 'axe-core is not installed') }, async (t) => {
  let s;
  try { s = await setUp(t); } catch (e) { t.skip('no Chromium browser available'); return; }
  const cases = [['owner', '/universities', '.ic-tile'], ['agentowner', '/universities', '.ic-tile'], ['agentowner', '/my-dashboard', '.bd-fig'],
    ['agentmember', '/my-dashboard', '.bd-fig'], ['chitwan', '/my-dashboard', '.bd-fig'], ['owner', '/dashboard', '.tr-key']];
  for (const [user, url, sel] of cases) {
    const page = await s.open(user, url);
    await page.waitForSelector(sel, { timeout: 20000 });
    await page.evaluate(axeSource);
    const r = await page.evaluate(() => axe.run({ runOnly: { type: 'rule', values: ['label-content-name-mismatch', 'color-contrast'] } }));
    const found = r.violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].target.join(' ')}`);
    assert.deepStrictEqual(found, [], `${user} ${url}`);
    if (sel === '.bd-fig') {
      // The intake names under the bars are still drawn.
      const glyph = await page.evaluate(() => { const e = document.querySelector('.bd-mini em span'); return e ? getComputedStyle(e, '::before').content : 'none'; });
      assert.match(glyph, /^"[A-Z]\d\d"$/, 'the intake names under the bars');
    }
    if (url === '/dashboard') {
      const off = await page.evaluate(() => { const e = document.querySelector('.tr-key.off small'); return e ? [getComputedStyle(e).color, getComputedStyle(e).opacity] : null; });
      if (off) assert.deepStrictEqual(off, ['rgb(113, 118, 126)', '1']);
    }
    await page.ctx.close();
  }
});
