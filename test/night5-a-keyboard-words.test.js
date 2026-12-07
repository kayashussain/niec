// The night review of 8 Dec 2026 (round 5, A): the teams' speed at the keyboard and plain, consistent words. The faults found, held here:
//   1 The focus ring was Chrome's blue on the menu, the sheet's headings, the date boxes and many fields, and missing (outline 0) on the
//     Today views and kinds, the Users and Activity tabs and the Dashboard tabs. It is the canvas green everywhere, on keyboard focus.
//   2 A window lost what was typed to a stray Escape, × or click beside it; it now asks "Leave without saving?" (Stay first), in the
//     words the card over a page already uses.
//   3 Enter in a one-line box of a window did nothing; it presses the window's one main button (never a red one), as a form does.
//   4 "Mark as done?" started the keyboard on the close cross (its answers arrive after it opens); it starts on the first answer.
//   5 Today: ↓ and ↑ go from task to task; Escape closes an opened task, the keyboard staying on its line.
//   6 All Students, the Application Team: Enter on a cell they fill in on the card opens the card, as a click does.
//   7 "Make this change?" said "Do you really want to make this change to the sheet?" for a paste, a Delete and a typed date; it names
//     the cells. Its button says "Yes, change it", as the portal's other questions do.
//   8 Words: "Something went wrong" and "save failed" said plainly;  "capitalization" (American) gone; the log-in page says Log in, as the
//     rest of the portal (Log out, "Log in again"); "Add Payment" in sentence case as Edit payment; an intake is called an intake.
// Made-up students and accounts only (scripts/demo-data.js).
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
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PASSWORD = 'Made-Up-Password-2026';
const S = 'APPLICATION STATUS';
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

test('1: no light focus rule of chrome.css draws Chrome blue; the Today views, kinds and the tabs have the green ring', () => {
  const css = read('shared/chrome.css');
  const blue = /#(?:0b57d0|2f6feb|0071e3)\b|rgba\(\s*(?:11,\s*87,\s*208|0,\s*113,\s*227|47,\s*111,\s*235)\s*,/i;
  const bad = [];
  css.replace(/([^{}]+)\{([^{}]*)\}/g, (m, sel, body) => {
    const bare = sel.replace(/\/\*[\s\S]*?\*\//g, '');
    if (/:focus/.test(bare) && !/(?<!:not\()\[data-theme="dark"\]/.test(bare) && blue.test(body)) bad.push(bare.trim().slice(-120));
    return m;
  });
  assert.deepStrictEqual(bad.slice(0, 5), []);
  assert.match(css, /:is\(\.tda-pill, \.tda-view, \.tabs > :is\(button, a\), \.bd-tab, \.bd-view\):focus-visible \{ outline: 2px solid #166534 !important;/);
});

test('2 to 4: every window asks before typed words are lost, takes Enter for its main button, and starts on its first box', () => {
  const ui = read('student-details/portal-ui.js');
  assert.match(ui, /title: 'Leave without saving\?', confirmText: 'Leave without saving', cancelText: 'Stay', danger: true/);
  assert.match(ui, /d\.addEventListener\('cancel', \(e\) => \{ e\.preventDefault\(\); dismiss\(\); \}\)/);
  assert.match(ui, /onclick: \(\) => dismiss\(\)/);
  assert.match(ui, /!b\.matches\('\.btn-danger, \.danger'\)/, 'a red button is never pressed by Enter');
  assert.match(ui, /\.td-answer:not\(\[disabled\]\)/);
  assert.match(ui, /new MutationObserver\(\(\) => \{\n\s+if \(moved \|\| !d\.open\)/);
});

test('8: plain words: no "Something went wrong", no "save failed", British spelling, Log in, Add payment, intakes', () => {
  for (const f of ['student-details/portal-ui.js', 'student-details/book-page.js', 'student-details/direct-page.js', 'student-details/phone-link.js', 'shared/login.html']) {
    assert.ok(!/['"`]Something went wrong/.test(read(f)), f);
  }
  for (const f of ['student-details/portal-api.js', 'student-details/server.js']) assert.ok(!/error: 'save failed'/.test(read(f)), f);
  assert.ok(!/capitalization/.test(read('student-details/app.js')));
  const login = read('shared/login.html');
  assert.ok(!/>Sign in</.test(login) && /<h1>Log in<\/h1>/.test(login) && /<button type="submit">Log in<\/button>/.test(login));
  const card = read('student-details/student-page.js');
  assert.ok(!/'Add Payment'/.test(card) && /dialog\('Add payment'/.test(card));
  const app = read('student-details/app.js');
  assert.match(app, /title: 'Delete this intake\?', confirmText: 'Delete intake'/);
  assert.match(read('shared/edit-guard.js'), /<button type="button" class="eg-ok">Yes, change it<\/button>/);
});

async function demoServer(t) {
  const root = tempDir('niec-night5-a-', t);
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
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 160; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const rows = demo.workbook.sheets[demo.workbook.sheets.length - 1].rows;
  return { base, rows };
}

test('the keyboard in the browser: windows, Today, All Students and the green ring', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, rows } = await demoServer(t);
  const student = rows.find((x) => x[S] === 'Application Stage');
  const pageAs = async (username, url) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: PASSWORD } })).ok());
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => { if (!/Transition was aborted|already revealed/.test(e.message)) page.errors.push(e.message); });
    await page.goto(url);
    return page;
  };
  const openDialogs = (page) => page.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => (d.querySelector('h2') || {}).textContent));

  // 2: Edit profile on the card. Nothing typed: Escape closes at once and the keyboard is back on the button.
  const card = await pageAs('asha', `/student?id=${student._id}`);
  const edit = card.getByRole('button', { name: 'Edit profile' }).first();
  await edit.waitFor();
  await edit.focus();
  await card.keyboard.press('Enter');
  await card.locator('dialog[open]').waitFor();
  await card.keyboard.press('Escape');
  await card.waitForFunction(() => !document.querySelector('dialog[open]'));
  assert.ok(await edit.evaluate((b) => document.activeElement === b), 'the keyboard is back on Edit profile');
  // Words typed: Escape asks first, Stay keeps them, the × asks again, Leave without saving closes.
  await edit.click();
  const win = card.locator('dialog[open]').first();
  await win.getByLabel(/Address/).fill('');
  await win.getByLabel(/Address/).pressSequentially('A made-up address');
  await card.keyboard.press('Escape');
  await card.locator('dialog[open]', { hasText: 'Leave without saving?' }).waitFor();
  assert.strictEqual(await card.evaluate(() => document.activeElement.textContent), 'Stay', 'the question starts on Stay');
  await card.keyboard.press('Enter');
  await card.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 1);
  assert.strictEqual(await win.getByLabel(/Address/).inputValue(), 'A made-up address');
  await win.locator('.p-x').click();
  await card.getByRole('button', { name: 'Leave without saving' }).click();
  await card.waitForFunction(() => !document.querySelector('dialog[open]'));
  assert.deepStrictEqual(card.errors, []);

  // 3: Enter in a one-line box presses Save student (which says what is missing); 4 is the same start rule for a late window.
  const sheet = await pageAs('owner', '/students');
  await sheet.locator('#addRow').click();
  await sheet.locator('dialog[open]').waitFor();
  await sheet.keyboard.press('Tab');
  await sheet.keyboard.type('Tester');
  await sheet.keyboard.press('Enter');
  await sheet.locator('dialog[open]', { hasText: 'Choose where the student came from.' }).waitFor();
  const left = await openDialogs(sheet);
  assert.ok(left.length === 1 && /^New student for /.test(left[0]), `the window stays open with its message: ${left}`);

  // 5: Today, the Application Team: ↓ and ↑ between tasks, Escape closes the opened one.
  const day = await pageAs('asha', '/today');
  const heads = day.locator('.tdx-head');
  await heads.first().waitFor();
  const label = () => day.evaluate(() => document.activeElement.textContent);
  const second = await heads.nth(1).textContent();
  await heads.first().focus();
  await day.keyboard.press('ArrowDown');
  assert.strictEqual(await label(), second);
  await day.keyboard.press('Enter');
  await day.locator('.tdx.is-open').waitFor();
  await day.waitForFunction(() => document.activeElement && document.activeElement.matches('.tdx.is-open > .tdx-head'));
  await day.keyboard.press('Tab');
  assert.ok(await day.evaluate(() => Boolean(document.activeElement.closest('.tdx.is-open'))), 'Tab goes into the opened task');
  await day.keyboard.press('Escape');
  await day.waitForFunction(() => !document.querySelector('.tdx.is-open'));
  await day.waitForFunction((want) => document.activeElement && document.activeElement.matches('.tdx-head') && document.activeElement.textContent === want, second, { timeout: 5000 });
  assert.strictEqual(await label(), second, 'the keyboard stays on the closed task');
  // 1: the green ring on a Today kind reached with Tab.
  await day.locator('.tda-pill').nth(1).focus();
  await day.keyboard.press('Shift+Tab');
  await day.keyboard.press('Tab');
  assert.strictEqual(await day.evaluate(() => getComputedStyle(document.activeElement).outlineColor), 'rgb(22, 101, 52)');

  // 6: All Students, the Application Team: Enter on a cell opens the student card.
  const list = await pageAs('asha', '/students');
  const cell = list.locator('#body tr:not(.pad-row)').first().locator('td').nth(3);
  await cell.click();
  await list.locator('.p-drawer').waitFor();
  await list.frameLocator('.p-drawer iframe').locator('.nc-tabs').waitFor(); // the card has arrived: its Escape is listening
  await list.keyboard.press('Escape');
  await list.waitForFunction(() => !document.querySelector('.p-drawer'));
  await list.keyboard.press('ArrowDown');
  await list.keyboard.press('Enter');
  await list.locator('.p-drawer').waitFor();
  assert.deepStrictEqual([...day.errors, ...list.errors, ...sheet.errors], []);
});

test('the University partner list of Add an application works by keyboard and shows the chosen partner in the canvas green', () => {
  const card = read('student-details/student-page.js');
  assert.match(card, /partnerF\.input\.setAttribute\('role', 'combobox'\)/);
  assert.match(card, /e\.key === 'Escape' && !pick\.hidden\) \{\n\s+e\.preventDefault\(\); e\.stopPropagation\(\); pick\.hidden = true;/);
  assert.match(read('student-details/simple-card.css'), /\.p-pick-i\.is-on \{ background: #e6f2ea !important; color: #14532d !important; \}/);
});
