// Speed round 3 (10 Dec 2026): All Students opened in 4 to 8 s on live for Admin. Measured on live (read only) and in the demo at 342
// students of one intake: the students (/api/data) were asked only once the page's style sheets and the scripts above session.js had
// come (on a first visit over the office line 1.4 to 1.8 s after the page), then took their own trip. The page now names them at its top
// (<link rel="preload" as="fetch">) so the browser asks them as the page arrives, alongside the style sheets and scripts; session.js and
// the page take that same answer (one request, the same address, the same login). Checked here: where the links go, when they are left
// out, and in the browser that All Students asks /api/data and /api/event-tags once, from the top of the page, with no warning.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { withEarlyFetches, fetchesFor } = require('../student-details/early-answers');
const { rewriteText } = require('../student-details/base-path');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const { freePort } = require('./helpers/free-port');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* skipped below */ }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const INDEX = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'index.html'), 'utf8');
const LINK = (u) => `<link rel="preload" href="${u}" as="fetch" crossorigin data-early-fetch />`;

test('All Students names its students and Source list at the top of the page, before every style sheet', () => {
  const html = withEarlyFetches(INDEX, 'sheet', '');
  const at = (s) => html.indexOf(s);
  for (const u of ['/api/data', '/api/event-tags']) {
    assert.ok(at(LINK(u)) > at('<meta charset="UTF-8" />'), `${u} after the charset`);
    assert.ok(at(LINK(u)) < at('<link rel="stylesheet"'), `${u} before the first style sheet`);
  }
  // The same addresses session.js asks for this page (shared/session.js askEarly), so the browser hands over the one answer.
  const session = fs.readFileSync(path.join(__dirname, '..', 'shared', 'session.js'), 'utf8');
  assert.ok(session.includes("else if (page === 'sheet') { if (!backup) ask('/api/data'); ask('/api/event-tags');"));
  assert.ok(INDEX.includes('<script src="session.js" data-early="sheet"></script>'));
  // Nothing else in the page changes.
  assert.strictEqual(html.replace(/<link rel="preload" href="[^"]*" as="fetch" crossorigin data-early-fetch \/>\n/g, ''), INDEX);
});

test('left out with ?backup=, on other pages, and for an answer already inside the page; moved under the folder on live', () => {
  assert.deepStrictEqual(fetchesFor('sheet', 'backup=2026-12-01'), []);
  assert.strictEqual(withEarlyFetches(INDEX, 'sheet', 'backup=2026-12-01'), INDEX);
  assert.strictEqual(withEarlyFetches(INDEX, 'today', ''), INDEX);
  const inside = INDEX.replace('<script src="session.js"', '<script type="application/json" data-early-url="/api/event-tags">[]</script><script src="session.js"');
  const html = withEarlyFetches(inside, 'sheet', '');
  assert.ok(html.includes(LINK('/api/data')) && !html.includes(LINK('/api/event-tags')));
  assert.ok(rewriteText(LINK('/api/data'), '/niec', 'html').includes('href="/niec/api/data"'), 'the address is under /niec on live');
});

test('in the browser: All Students asks its students once, from the top of the page, with no warning', { timeout: 300000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  const dir = tempDir('sr360-speed3-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(dir, 'incentive') };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(async () => { server.kill(); await browser.close(); });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.ok((await ctx.request.post('/api/login/first-admin', { data: { setupCode: code, username: 'owner', name: 'Owner Test' } })).ok());
  assert.ok((await ctx.request.post('/api/login/new-password', { data: { password: 'Strong-Pass-2026' } })).ok());
  const current = await (await ctx.request.get('/api/data')).json();
  const sheet = current.sheets[0];
  sheet.rows = Array.from({ length: 40 }, (_, i) => {
    const row = { _id: 's3-' + i };
    sheet.columns.forEach((c) => { row[c] = ''; });
    return Object.assign(row, { 'FIRST NAME': 'Student' + i, 'LAST NAME': 'Test', 'CONTACT NUMBER': '98' + String(10000000 + i), 'APPLICATION STATUS': 'Application Stage', 'STUDENT SOURCE': 'Visitor' });
  });
  assert.ok((await ctx.request.post('/api/data', { data: { sheets: current.sheets, activeSheetId: current.activeSheetId, baseRevision: current.revision } })).ok());

  const page = await ctx.newPage();
  const notes = []; const errors = [];
  page.on('console', (m) => { if (/preload/i.test(m.text())) notes.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  const asked = [];
  cdp.on('Network.requestWillBeSent', (e) => { const u = new URL(e.request.url); if (e.request.method === 'GET' && /^\/api\/(data|event-tags)$/.test(u.pathname)) asked.push([u.pathname, e.initiator && e.initiator.type]); });
  await page.goto('/students');
  await page.locator('#sheet td', { hasText: 'Student7' }).first().waitFor({ timeout: 30000 });
  await wait(3500); // Chrome warns about a preload not used within a few seconds
  assert.deepStrictEqual(asked.sort(), [['/api/data', 'parser'], ['/api/event-tags', 'parser']], 'each asked once, by the page itself');
  assert.deepStrictEqual(await page.evaluate(() => window.NiecSession.unusedEarly()), []);
  assert.deepStrictEqual(notes, [], 'no preload warning');
  assert.deepStrictEqual(errors, []);
});
