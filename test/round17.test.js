// Round 17 (11 Dec 2026, answer 96.3): every agent part checked on Partners after account A's redesign (answer 87 A2 + B + C), as Admin,
// the Manager, the Application Team, Business Development (SR360_BD on) and the agent's own logins, at 1366 x 768 (then 910 and 2040).
// The registration requests, Agent health, the logos, an agent's own page (share, account manager, bank details with Show number,
// papers, Payments to the agent with its waiting button and answer, Onboarding, the students) and the links from Admin's Today were
// all there and working. Faults found, fixed, each checked here:
//  1. Business Development's Agent health has "Partners > Agents" (/agents), and an old bookmark may too: for BD it sent them to Today
//     with "only Admin" (302 /today?notice=admin). BD's Partners addresses now open BD's own Partners at the same tab.
//  2. The registration requests stood between the figures and the Partners tabs, so on Agents the tabs stood lower than on the other
//     three tabs. They now sit under the tabs, over the list.
//  3. Refuse's reason box did not close with Escape (every other box of the agent parts does since round 15). Escape now closes it and
//     gives the keyboard back to Refuse.
//  4. BD's Partners (/bd/partners) was still in the older look (a grey segmented switch on a white page). It now follows design A2:
//     the #f7f8fa page, the 30px title, underlined tabs with their counts and the lists in white boxes. What BD sees is unchanged.
// Nothing stored changes. Made-up demo data only. The browser parts need Playwright.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { agentDemo } = require('./helpers/agent-demo');

const ROOT = path.join(__dirname, '..');
const DASHES = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }

const REQUEST = { id: 'a9e000000017', company: 'Everest Pathways (made up)', owner: 'Mina Demo', email: 'mina@example.com', phone: '+977 9800011122', place: 'Kathmandu, Nepal',
  address: 'Made-up street', website: '', username: 'everestmadeup17', passwordHash: 'x', status: 'pending', at: new Date(Date.now() - 2 * 3600000).toISOString() };
const withRequest = (dir, write) => write('agent-requests.json', { requests: [REQUEST] });

test('round 17 (1): Business Development\'s Partners addresses open its own Partners, never Today with "only Admin"', { timeout: 180000 }, async (t) => {
  const d = await agentDemo(t, { bd: true });
  const bd = await d.client('bd');
  const go = async (url) => {
    const res = await fetch(d.base + url, { redirect: 'manual', headers: { cookie: await cookieOf(d, 'bd') } });
    return { status: res.status, to: res.headers.get('location') };
  };
  assert.deepStrictEqual(await go('/agents'), { status: 302, to: '/bd/partners' });
  assert.deepStrictEqual(await go('/agents.html'), { status: 302, to: '/bd/partners' });
  assert.deepStrictEqual(await go('/b2b-partners'), { status: 302, to: '/bd/partners#b2b' });
  assert.deepStrictEqual(await go('/partner-universities'), { status: 302, to: '/bd/partners#direct' });
  assert.deepStrictEqual(await go('/partners'), { status: 302, to: '/bd/partners' });
  // Its rights are unchanged: Admin's lists stay closed to it.
  assert.strictEqual((await bd('GET', '/api/agents')).status, 403);
  // Admin still opens its own Partners; the Application Team and an agent still get none.
  const owner = await cookieOf(d, 'owner');
  assert.strictEqual((await fetch(d.base + '/agents', { redirect: 'manual', headers: { cookie: owner } })).status, 200);
  for (const u of ['asha', 'agentowner', 'agentmember']) {
    const res = await fetch(d.base + '/agents', { redirect: 'manual', headers: { cookie: await cookieOf(d, u) } });
    assert.strictEqual(res.status, 302, `${u} has no Partners`);
    assert.doesNotMatch(String(res.headers.get('location')), /partners|agents/, `${u} is not sent to a Partners page`);
  }
});

async function cookieOf(d, username) {
  const res = await fetch(d.base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: d.PASSWORD }) });
  assert.strictEqual(res.status, 200, `${username} logs in`);
  return String(res.headers.get('set-cookie')).split(';')[0];
}

test('round 17 (2 to 4): Partners in the browser, Admin and Business Development', { timeout: 300000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const d = await agentDemo(t, { bd: true, files: withRequest });
  const { launchOffline } = require('./helpers/offline-browser');
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const open = async (user, url, width = 1366) => {
    const ctx = await browser.newContext({ baseURL: d.base, viewport: { width, height: 768 }, deviceScaleFactor: 1 });
    assert.ok((await ctx.request.post('/api/login', { data: { username: user, password: d.PASSWORD } })).ok(), `${user} logs in`);
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) page.errors.push(e.message); });
    await page.goto(url);
    return page;
  };

  // 2: the requests under the tabs, over the list.
  let page = await open('owner', '/agents');
  await page.waitForSelector('#agReqs:not([hidden]) .ag-request');
  const order = await page.evaluate(() => {
    const tools = document.querySelector('#listView .bp-tools');
    const box = document.getElementById('agReqs');
    return Boolean(tools.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING) && tools.querySelector('.pt-switch') !== null;
  });
  assert.ok(order, 'the registration requests come after the Partners tabs');
  // 3: Refuse, then Escape: the reason box closes and Refuse has the keyboard again.
  const req = page.locator('#agReqs .ag-request').first();
  await req.locator('[data-act="refuse"]').click();
  const reason = req.locator('[data-role="reason"]');
  await reason.waitFor();
  assert.strictEqual(await reason.evaluate((x) => x === document.activeElement), true, 'the reason has the keyboard');
  await page.keyboard.press('Escape');
  assert.strictEqual(await req.locator('[data-role="refuse"]').isHidden(), true, 'Escape closes the reason');
  assert.strictEqual((await req.locator('[data-act="refuse"]').innerText()).trim(), 'Refuse');
  assert.strictEqual(await req.locator('[data-act="refuse"]').evaluate((x) => x === document.activeElement), true, 'Refuse has the keyboard');
  assert.strictEqual(await page.locator('#listView').isVisible(), true, 'the page around it stays');
  assert.deepStrictEqual(page.errors, []);
  await page.context().close();

  // 4: BD's Partners in design A2, at 1366, 910 and 2040 wide, nothing sideways.
  for (const width of [1366, 910, 2040]) {
    page = await open('bd', '/bd/partners', width);
    await page.waitForSelector('.bd-pa-tabs [role="tab"]');
    const look = await page.evaluate(() => {
      const on = document.querySelector('.bd-pa-tabs [aria-selected="true"]');
      const cs = getComputedStyle(on);
      return {
        body: document.body.classList.contains('bd-pa'), html: getComputedStyle(document.documentElement).backgroundColor,
        line: `${parseFloat(cs.borderBottomWidth) > 1 ? 'thick' : 'thin'} ${cs.borderBottomStyle} ${cs.borderBottomColor}`, radius: cs.borderTopLeftRadius, oldSwitch: document.querySelectorAll('#view .ag-tabs').length,
        title: getComputedStyle(document.querySelector('.ag-head h1')).fontSize, frame: getComputedStyle(document.querySelector('.ag-frame')).borderTopLeftRadius,
        wide: document.documentElement.scrollWidth <= innerWidth,
      };
    });
    assert.deepStrictEqual(look, { body: true, html: 'rgb(247, 248, 250)', line: 'thick solid rgb(20, 83, 45)', radius: '0px', oldSwitch: 0, title: '30px', frame: '16px', wide: true }, `BD's Partners at ${width}`);
    // Same tabs and rights as before.
    assert.deepStrictEqual((await page.locator('.bd-pa-tabs [role="tab"]').allInnerTexts()).map((x) => x.replace(/\s*\d+$/, '').trim()), ['Agents', 'Registration requests', 'Partner Universities', 'B2B partners']);
    assert.doesNotMatch(await page.locator('#view').innerText(), /Commission|Agreement started|Password|Username/);
    assert.deepStrictEqual(page.errors, []);
    await page.context().close();
  }
});

test('round 17: no long dashes in what this round touched', () => {
  for (const f of ['test/round17.test.js', 'student-details/agent-requests-box.js', 'student-details/agent-admin.js', 'student-details/bd-page.js', 'student-details/bd.css']) {
    assert.ok(!DASHES.test(read(f)), `${f}: no long dashes`);
  }
});
