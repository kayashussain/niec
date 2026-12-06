// Version 1.6, item B2 (the owner, 4 Dec 2026, answer 23): the Manager and the Follow-up Team in the same Chrome look as Admin, the
// Mock Team, the Application Team and the branches; a person in more than one team too. One look and one menu for every account.
// The files are checked first; then, in a real browser where Playwright is installed, each account's pages: the Chrome sheet and its
// class from the first page, the Manager's Today drawn exactly as Admin's, the Follow-up Team's All Students drawn as the Application
// and Mock Teams' Today (panels, view tabs, interest chips, search), light and dark. Nothing here writes a student's data.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* skipped below */ }
const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('the rules of Admin\'s review reach the Manager, the Follow-up Team and a person in more than one team, and no other team', () => {
  const script = read('scripts/build-chrome.js');
  assert.ok(script.includes("const OFFICE = ':is(.app-admin, .app-manager, .app-follow, .app-all)';"));
  assert.ok(!/\}\.app-admin\b/.test(script), 'no rule hangs on .app-admin alone any more');
  const css = read('shared/chrome.css');
  const office = css.split(':is(.app-admin, .app-manager, .app-follow, .app-all)').length - 1;
  assert.ok(office >= 70, `the review's rules are written for the four kinds (${office})`);
  assert.ok(!/\.app-admin(?![,)])/.test(css.replace(/:is\(\.app-admin, \.app-manager, \.app-follow, \.app-all\)/g, '')), 'no rule of chrome.css names Admin alone');
  assert.ok(!/app-(mock|only|branch)\b[^{]*:is\(\.app-admin/.test(css), 'none of them is written for a team with touches of its own');
});

test('the Follow-up Team\'s All Students has its own Chrome part (followup.html is converted and matched to the Today parts)', () => {
  const script = read('scripts/build-chrome.js');
  assert.ok(script.includes('boost(HAND6) + boost(HAND7) + boost(HAND8) + '), 'HAND7 is written into the sheet');
  assert.ok(require('../scripts/build-dark').HTML_WITH_STYLE.includes('student-details/followup.html'), 'its style block is read');
  const css = read('shared/chrome.css');
  for (const part of ['.fu-page .fu-panel', '.fu-page .fu-seg button.on::after', '.fu-page .fu-chip.on', '.fu-page input.fu-search', '.fu-page .fu-av', '.fu-page .p-head #lead']) {
    assert.ok(css.includes(part), `a Chrome rule for ${part}`);
  }
});

test('in the browser: every account is in the Chrome look, the Manager as Admin, the Follow-up Team as the Today of the teams', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  const dir = tempDir('sr360-v16-looks-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(dir, 'incentive') };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(ROOT, 'student-details'), env, stdio: 'ignore' });
  t.after(async () => { server.kill(); await browser.close(); });
  const base = `http://127.0.0.1:${port}`;
  let serverUp = false;
  for (let i = 0; i < 240 && !serverUp; i += 1) { try { serverUp = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!serverUp) await wait(250); }
  assert.ok(serverUp, 'the test server started');

  const admin = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 } });
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.ok((await admin.request.post('/api/login/first-admin', { data: { setupCode: code, username: 'owner', name: 'Owner Test' } })).ok());
  assert.ok((await admin.request.post('/api/login/new-password', { data: { password: 'Strong-Pass-2026' } })).ok());
  const person = async (username, data, dark) => {
    const made = await admin.request.post('/api/users', { data: { username, name: username + ' Test', email: '', ...data } });
    assert.ok(made.ok(), `${username} was made`);
    const temp = (await made.json()).temporaryPassword;
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 } });
    if (dark) await ctx.addInitScript(() => { try { localStorage.setItem('sr360Theme', 'dark'); } catch (e) { /* light */ } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: temp } })).ok());
    assert.ok((await ctx.request.post('/api/login/new-password', { data: { password: 'Team-Strong-2026' } })).ok());
    return ctx;
  };
  // A student to follow up, so the Follow-up list has a row.
  const made = await admin.request.post('/api/students/new', { data: { stage: 'Inquiry', fields: { 'FIRST NAME': 'Gita', 'LAST NAME': 'Demo', 'CONTACT NUMBER': '9800000555', EMAIL: 'gita.demo@example.com', 'STUDENT SOURCE': 'Walk-in' } } });
  assert.ok(made.ok());
  const chief = await person('chief', { role: 'manager' });
  const sunita = await person('sunita', { departments: ['followup'] });
  const sunitaDark = await person('sunita2', { departments: ['followup'] }, true);
  const duo = await person('duo', { departments: ['application', 'mock'] });
  // A task given to the Application Team, so a person in that team and another one has a task to open on Today.
  assert.ok((await admin.request.post(`/api/cards/${(await made.json()).id}/tasks`, { data: { team: 'application', text: 'Book the medical test', tag: 'medical' } })).ok());

  const look = async (ctx, p, kind) => {
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(p);
    await page.waitForSelector('.niec-nav a');
    await page.waitForTimeout(400);
    assert.strictEqual(await page.locator('link[data-chrome]').count(), 1, `${kind} on ${p}: the Chrome sheet once`);
    const cls = await page.evaluate(() => document.documentElement.className);
    assert.match(cls, /\bapp-chrome\b/, `${kind} on ${p}: marked app-chrome`);
    assert.match(cls, new RegExp(`\\bapp-${kind}\\b`), `${kind} on ${p}: marked app-${kind}`);
    assert.doesNotMatch(cls, /\bapp-only\b|\bapp-mock\b/, `${kind} on ${p}: none of the teams' own touches`);
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('niecApple')), kind, `${kind}: remembered, so the next page draws in its look from the first picture`);
    // One menu: the menu canvas's icon for All Students (two people, 6 Dec 2026), as every other team.
    assert.match(await page.locator('.niec-nav a[href="/students"] .niec-ico').innerHTML(), /M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z/, `${kind}: the Chrome menu icons`);
    assert.deepStrictEqual(errors, [], `${kind} on ${p}: no page errors`);
    return page;
  };

  // The Manager: Admin's order in the menu, Admin's Today.
  const mToday = await look(chief, '/today', 'manager');
  // Version 1.6 (answer 35): the Manager has Admin's rights, so its menu is Admin's, Users and Activity included.
  assert.deepStrictEqual(await mToday.locator('.niec-nav a .niec-lbl').allInnerTexts(), ['Today', 'Dashboard', 'All Students', 'Partners', 'Events and marketing', 'Universities', 'Interview guidelines', 'Users', 'Activity']);
  // Today of Admin and the Manager is on a white page (the approved design "Admin's Today in the same look", 6 Dec 2026).
  assert.strictEqual(await mToday.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)', 'the white page of the approved Today');
  const aToday = await admin.newPage();
  await aToday.goto('/today'); await aToday.waitForSelector('.dw-page .dt-col');
  await mToday.waitForSelector('.dw-page .dt-col');
  const col = (p) => p.locator('.dw-page .dt-col').first().evaluate((e) => { const c = getComputedStyle(e); return [c.borderRadius, c.backgroundColor, c.boxShadow].join(' | '); });
  assert.strictEqual(await col(mToday), await col(aToday), 'the Manager\'s task columns as Admin\'s');
  if (!(await mToday.locator('.dt-to .tdx').count())) assert.strictEqual((await mToday.locator('.dt-to .dt-none-t').textContent()).trim(), 'Nothing is waiting for you', 'nothing assigned: the green tick and its title');
  for (const p of ['/dashboard', '/students', '/partners', '/events', '/universities', '/interview-guidelines']) await (await look(chief, p, 'manager')).close();

  // The Follow-up Team: its own All Students in the parts of the teams' Today.
  const fu = await look(sunita, '/students', 'follow');
  await fu.waitForSelector('#list .fu-row:not(.head)');
  const st = (sel, props) => fu.locator(sel).first().evaluate((e, props) => { const c = getComputedStyle(e); return props.map((p) => c.getPropertyValue(p)); }, props);
  const [radius, border, shadow, bg] = await st('#list', ['border-radius', 'border-top-style', 'box-shadow', 'background-color']);
  assert.strictEqual(radius, '12px', 'the list a card with 12px corners');
  assert.strictEqual(border, 'none', 'and no frame');
  assert.match(shadow, /rgba\(60, 64, 67, 0\.3\)/, "and Google's first shadow");
  assert.strictEqual(bg, 'rgb(255, 255, 255)');
  const [tabColor, tabBg, tabFont] = await st('#views button.on', ['color', 'background-color', 'font-family']);
  assert.strictEqual(tabColor, 'rgb(11, 87, 208)', 'the chosen view is a blue underlined tab');
  assert.strictEqual(tabBg, 'rgba(0, 0, 0, 0)');
  assert.match(tabFont, /Google Sans/);
  // (the page scales its contents to the width beside the menu, followup-page.js, so the line is about 3px)
  assert.strictEqual(Math.round(parseFloat(await fu.locator('#views button.on').evaluate((e) => getComputedStyle(e, '::after').height))), 3, 'with a 3px line under it');
  const [chipRadius, chipBorder] = await st('.fu-chip', ['border-radius', 'border-top-color']);
  assert.strictEqual(chipRadius, '8px', 'interest chips are 32px filter chips with 8px corners');
  assert.strictEqual(chipBorder, 'rgb(196, 199, 197)');
  const [findBg, findImg] = await st('#find', ['background-color', 'background-image']);
  assert.strictEqual(findBg, 'rgb(233, 238, 246)', 'the search in the Today search tint');
  assert.match(findImg, /^url\("data:image\/svg\+xml/, 'with its magnifier');
  for (const p of ['/universities', '/interview-guidelines']) await (await look(sunita, p, 'follow')).close();

  // Light mode only (the owner, 5 Dec 2026): a Dark mode chosen before is forgotten, so the page is the light one.
  const fuDark = await look(sunitaDark, '/students', 'follow');
  await fuDark.waitForSelector('#list .fu-row:not(.head)');
  assert.strictEqual(await fuDark.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light', 'a Dark mode chosen before is forgotten');
  assert.strictEqual(await fuDark.locator('#views button.on').evaluate((e) => getComputedStyle(e).color), 'rgb(11, 87, 208)', 'the chosen tab in the light blue');

  // A person in more than one team: the Chrome look too ('all').
  await (await look(duo, '/students', 'all')).close();
  // Their Today (review of 4 Dec 2026): the count and its "something new" dot sit as on the Application Team's Today tabs, the
  // open and close arrow is dark grey on no tint (it was pale grey on a pale tint), and the opened task's details are one flat tinted
  // part with no frame and no hairlines, as the teams' opened task. Light and dark.
  const duoDark = await person('duo2', { departments: ['application', 'mock'] }, true);
  for (const [ctx, dark] of [[duo, false], [duoDark, true]]) {
    const td = await look(ctx, '/today', 'all');
    await td.waitForSelector('.tdx .tdx-chev');
    const tab = await td.locator('.td-views .td-view').first().evaluate((e) => { const n = e.querySelector('.td-view-n'); const c = getComputedStyle(n); return [c.paddingLeft, c.paddingRight, c.backgroundColor]; });
    assert.deepStrictEqual(tab, ['0px', '0px', 'rgba(0, 0, 0, 0)'], `${dark ? 'dark' : 'light'}: the count plain, as the teams' Today tabs`);
    const dotRule = await td.locator('.td-views .td-view').first().evaluate((e) => { const d = document.createElement('span'); d.className = 'td-view-dot'; e.append(d); const c = getComputedStyle(d); const r = [c.top, c.right].map((v) => Math.round(parseFloat(v))); d.remove(); return r; });
    assert.deepStrictEqual(dotRule, [6, 8], 'the dot just after the count (top 6px, right 8px), as on the teams\' Today tabs');
    const chev = () => td.locator('.tdx .tdx-chev').first().evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e, '::before').borderRightColor]);
    const [chevBg, arrow] = await chev();
    assert.strictEqual(chevBg, 'rgba(0, 0, 0, 0)', 'the arrow on no tint');
    assert.strictEqual(arrow, 'rgb(68, 71, 70)', 'the arrow dark grey (light mode only since 5 Dec 2026, so the same for a Dark mode chosen before)');
    await td.locator('.tdx .tdx-head').first().click();
    await td.waitForSelector('.tdx.is-open .tdx-facts');
    const facts = await td.locator('.tdx.is-open .tdx-facts').evaluate((f) => { const c = getComputedStyle(f); return { bg: c.backgroundColor, frame: c.borderTopStyle, radius: c.borderRadius, lines: [...f.querySelectorAll('.tdx-fact')].map((x) => getComputedStyle(x).borderTopStyle).filter((v) => v !== 'none').length }; });
    assert.deepStrictEqual(facts, { bg: 'rgb(248, 250, 253)', frame: 'none', radius: '12px', lines: 0 }, 'the opened task\'s details one flat tinted part');
    await td.close();
  }
});
