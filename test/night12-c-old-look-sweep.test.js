// Night review 12 C (8 Dec 2026): a measured sweep for leftover old looks. For a few pages of the portal (light look, 1366 x 768),
// every visible element's computed colour, background, border and outline colours and font family are read; none may be Chrome
// blue or the old Apple blue, and no text may start with Roboto or Google Sans. The Universities pages' "Pathway college" tag is
// blue on purpose (DESIGN.md, "The Universities pages' green look") and the red DEMO strip is the demo's only; both are left out.
// Also: the Partners editor's drop-downs end in the canvas's green line chevron, not Chrome's black arrow.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

const OLD = ['#0b57d0', '#d3e3fd', '#c2e7ff', '#e8f0fe', '#a8c7fa', '#0071e3', '#1a73e8', '#e8f1fd', '#0058b8'];

// Runs in the page: the old-look values among the visible elements.
function sweep(old) {
  const hex = (c) => {
    const m = c && c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
    if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
    return '#' + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('');
  };
  const name = (e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${[...e.classList].slice(0, 3).map((c) => '.' + c).join('')}`;
  const hits = [];
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('.niec-demo, .us-tag.is-path, .up-chip, .cr-level') || ['SCRIPT', 'STYLE', 'LINK', 'BR', 'TEMPLATE'].includes(e.tagName)) continue;
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    if (!r.width || !r.height || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    const text = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const side = (s) => (cs[`border${s}Width`] !== '0px' && cs[`border${s}Style`] !== 'none' ? cs[`border${s}Color`] : null);
    const props = { color: text ? cs.color : null, background: cs.backgroundColor, borderTop: side('Top'), borderBottom: side('Bottom'), borderLeft: side('Left'), borderRight: side('Right'), outline: cs.outlineStyle !== 'none' && cs.outlineWidth !== '0px' ? cs.outlineColor : null };
    for (const [k, v] of Object.entries(props)) { const h = hex(v); if (h && old.includes(h)) hits.push(`${name(e)} ${k} ${h}`); }
    const first = cs.fontFamily.split(',')[0].trim().replace(/["']/g, '').toLowerCase();
    if (text && /^(roboto|google sans)/.test(first)) hits.push(`${name(e)} font ${first}`);
  }
  return [...new Set(hits)];
}

test('the code: the Partners editor\'s drop-downs end in the canvas\'s green chevron', () => {
  const chrome = read('shared/chrome.css');
  assert.match(chrome, /body:not\(#pt0\) \.bp-sheet-wrap select \{ -webkit-appearance: none !important; appearance: none !important; padding-right: 36px !important; background-image: url\("data:image\/svg\+xml,%3Csvg xmlns='http:\/\/www\.w3\.org\/2000\/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2314532d'/);
  assert.match(chrome, /body:not\(#pt0\) \.bp-sheet-wrap select::picker-icon \{ display: none !important; content: none !important; \}/);
});

test('in the browser: no Chrome blue, old Apple blue or Roboto left on the swept pages', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const root = tempDir('niec-old-look-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('asha', 'staff', ['application']), person('chitwan', 'staff', ['chitwan'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }

  const found = [];
  const look = async (page, where) => { for (const h of await page.evaluate(sweep, OLD)) found.push(`${where}: ${h}`); };
  for (const [user, pages] of [['owner', ['/today', '/students', '/b2b-partners', '/events', '/users']], ['asha', ['/today', '/universities']], ['chitwan', ['/today', '/dashboard']]]) {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 }, colorScheme: 'light' });
    assert.ok((await ctx.request.post('/api/login', { data: { username: user, password: PASSWORD } })).ok(), `${user} logs in`);
    const page = await ctx.newPage();
    for (const p of pages) { await page.goto(p); await page.waitForTimeout(1500); await look(page, `${user} ${p}`); }
    if (user === 'owner') {
      // The partner editor: its Status drop-down with the green chevron, and nothing blue in it. Answer 87 (design B): the row opens the
      // partner's own page, whose Edit opens the form (an agent's; a B2B partner's Edit opens "Name and status" in a window, answer 75).
      await page.goto('/agents'); await page.waitForTimeout(1200);
      await page.locator('main tbody tr.is-link').first().click();
      await page.waitForSelector('.pa-head button:has-text("Edit")');
      await page.locator('.pa-head button:has-text("Edit")').click();
      await page.waitForSelector('.bp-sheet-wrap select');
      const sel = await page.$eval('.bp-sheet-wrap select', (s) => { const c = getComputedStyle(s); return { appearance: c.appearance, image: c.backgroundImage }; });
      assert.strictEqual(sel.appearance, 'none', 'Chrome\'s own arrow is gone');
      assert.match(sel.image, /14532d/, 'the green chevron');
      await look(page, 'owner partner editor');
    }
    await ctx.close();
  }
  assert.deepStrictEqual(found, [], 'old-look values found');
});
