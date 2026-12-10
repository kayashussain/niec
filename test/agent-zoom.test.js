// The agent round 4 (10 Dec 2026): the owner's screen rule ("The screen we build for", CLAUDE.md) on every agent and Business
// Development page. On a 1366 x 768 laptop, browser zoom 67% to 150% gives about 2040 to 910 CSS pixels of width; at both ends nothing
// may spill past the window sideways. Also, in the browser, the faults this round found: a long task on Today ends in "..." inside its
// row (it was cut mid-word under the waiting time), an agent shortlists on one university's page, and (when axe-core is installed:
// npm i --no-save axe-core@4.14.1) no serious or critical accessibility fault on these pages. Made-up data only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { agentDemo, PASSWORD } = require('./helpers/agent-demo');
const IntakeWindow = require('../student-details/intake-window');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }
let axeSource = null;
try { axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { /* the accessibility part skips itself */ }

async function setUp(t) {
  const demo = await agentDemo(t);
  const { launchOffline } = require('./helpers/offline-browser');
  const browser = await launchOffline(playwright);
  t.after(() => browser.close());
  const rows = demo.demo.workbook.sheets.flatMap((s) => s.rows);
  const sid = rows.find((r) => r['RECEIVING PARTNER'] === demo.agent.name)._id;
  const open = async (user, url, width) => {
    const ctx = await browser.newContext({ baseURL: demo.base, viewport: { width, height: 768 }, deviceScaleFactor: 1 });
    if (user) assert.ok((await ctx.request.post('/api/login', { data: { username: user, password: PASSWORD } })).ok(), `${user} logs in`);
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) page.errors.push(e.message); });
    await page.goto(demo.base + url);
    await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => { /* a page that keeps a connection open */ });
    await page.waitForTimeout(400);
    page.ctx = ctx;
    return page;
  };
  return { ...demo, browser, sid, open };
}

// The page's width against the window's, and every element that passes the window's right edge (unless a box that scrolls or clips
// it ends inside the window).
const spill = (page) => page.evaluate(() => {
  const W = document.documentElement.clientWidth;
  const past = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('svg') || ['SCRIPT', 'STYLE', 'OPTION'].includes(el.tagName)) continue;
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.right <= W + 1 || r.left >= W) continue;
    let clip = null;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).overflowX !== 'visible') { clip = a; break; }
    if (clip && clip.getBoundingClientRect().right <= W + 1) continue;
    past.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.right)}`);
  }
  return { sw: document.documentElement.scrollWidth, cw: W, past: past.slice(0, 5) };
});

test('agent round 4: every agent and BD page stays inside the window at 910 and 2040 CSS pixels (zoom 150% and 67%)', { timeout: 600000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let s;
  try { s = await setUp(t); } catch (e) { t.skip('no Chromium browser available'); return; }
  const pages = [
    [null, '/agent-register'],
    ['agentowner', '/today'], ['agentowner', '/my-dashboard'], ['agentowner', '/students'], ['agentowner', `/student?id=${s.sid}`],
    ['agentowner', '/agent/booking'], ['agentowner', '/agent/commission'], ['agentowner', '/agent/team'], ['agentowner', '/universities'],
    ['agentmember', '/today'], ['agentmember', '/students'],
    ['owner', '/agents'], ['owner', '/bd/agents'], ['chief', '/agents'],
    ['bd', '/today'], ['bd', '/bd/dashboard'], ['bd', `/bd/agent?id=${s.agent.id}`],
  ];
  for (const [user, url] of pages) {
    for (const width of [910, 2040]) {
      const page = await s.open(user, url, width);
      const m = await spill(page);
      assert.ok(m.sw <= m.cw, `${user || 'logged out'} ${url} at ${width}: the page is not wider than the window (${m.sw} > ${m.cw})`);
      assert.deepStrictEqual(m.past, [], `${user || 'logged out'} ${url} at ${width}: nothing past the right edge`);
      assert.deepStrictEqual(page.errors, [], `${url}: no script error`);
      await page.ctx.close();
    }
  }
});

test('agent round 4: a long task on Today ends in "..." inside its row; an agent shortlists on a university\'s page', { timeout: 300000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let s;
  try { s = await setUp(t); } catch (e) { t.skip('no Chromium browser available'); return; }
  // Business Development's Today at 910 and Admin's at 1366 both hold the agent's long request (scripts/demo-data.js).
  for (const [user, width] of [['bd', 910], ['owner', 1366], ['owner', 910]]) {
    const page = await s.open(user, '/today', width);
    await page.waitForSelector('.tdx-task', { timeout: 30000 });
    const lines = await page.evaluate(() => [...document.querySelectorAll('.tdx-task')].filter((p) => p.offsetParent).map((p) => {
      const words = p.querySelector(':scope > span:not(.tdx-kind)');
      if (!words) return null;
      const a = words.getBoundingClientRect(); const b = p.getBoundingClientRect();
      return { text: words.textContent.slice(0, 40), inside: a.right <= b.right + 1, ellipsis: getComputedStyle(words).textOverflow === 'ellipsis' };
    }).filter(Boolean));
    assert.ok(lines.length, `${user} at ${width}: tasks drawn`);
    for (const l of lines) assert.ok(l.inside && l.ellipsis, `${user} at ${width}: "${l.text}" stays in its row and ends in "..."`);
    await page.ctx.close();
  }
  // Find course from the agent's card: the university's own page has Shortlist (it had none for an agent).
  const page = await s.open('agentowner', `/universities?for=${encodeURIComponent(s.sid)}&intake=${IntakeWindow.suggested()}`, 1366);
  await page.locator('.uni-card').first().click();
  await page.waitForSelector('.sl-pick:not(.sl-share)', { timeout: 30000 });
  assert.ok(await page.locator('.sl-pick:not(.sl-share)').count() > 0, 'Shortlist on the university\'s page');
  await page.ctx.close();
});

test('agent round 4: no serious or critical accessibility fault on the agent and BD pages', { timeout: 600000, skip: (!playwright && 'Playwright is not installed') || (!axeSource && 'axe-core is not installed') }, async (t) => {
  let s;
  try { s = await setUp(t); } catch (e) { t.skip('no Chromium browser available'); return; }
  const run = async (page, label) => {
    await page.evaluate(axeSource);
    const r = await page.evaluate(() => axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'best-practice'] } }));
    const found = r.violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].target.join(' ')}`);
    assert.deepStrictEqual(found, [], label);
  };
  const pages = [
    [null, '/agent-register'],
    ['agentowner', '/today'], ['agentowner', '/my-dashboard'], ['agentowner', `/student?id=${s.sid}`], ['agentowner', '/agent/booking'],
    ['agentowner', '/agent/commission'], ['agentowner', '/agent/team'], ['agentmember', '/my-dashboard'],
    ['owner', '/agents'], ['owner', '/bd/agents'], ['bd', '/today'], ['bd', '/bd/dashboard'], ['bd', `/bd/agent?id=${s.agent.id}`],
  ];
  for (const [user, url] of pages) {
    const page = await s.open(user, url, 1366);
    await run(page, `${user || 'logged out'} ${url}`);
    // The card: every tab the agent has.
    if (url.startsWith('/student?')) {
      const tabs = await page.locator('.nc-tab').count();
      for (let i = 1; i < tabs; i += 1) { await page.locator('.nc-tab').nth(i).click(); await page.waitForTimeout(400); await run(page, `${url} tab ${i}`); }
    }
    await page.ctx.close();
  }
  // All Students with its intake list open.
  const page = await s.open('agentowner', '/students', 1366);
  await page.click('#intakePicker');
  await page.waitForTimeout(300);
  await run(page, 'All Students, the intake list open');
  await page.ctx.close();
});
