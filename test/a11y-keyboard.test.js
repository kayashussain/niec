// The keyboard and screen-reader check of 11 Dec 2026 (every page of every team, at 1366 x 768, light): what was found and fixed.
//   1. The student card: a task's tick, "...", kind and "Write an update", the "..." of Notes and history, and the buttons of the card's
//      windows (Cancel, Save, X) showed no focus from the keyboard; now the page's green ring (keyboard only, :focus-visible).
//   2. The card's "..." menu of Notes and history: Escape left the keyboard nowhere; now back on "...", arrows move in the menu.
//   3. The card's markup: the mocks' lines and Net Fee / Paid / Remaining are in a real list (dt and dd inside a dl), the arrow between
//      "who gave" and "to whom" is an image with a name, the partner box (a combobox) says whether its list is open.
//   4. The windows outside the card (New event or campaign and the others drawn by HAND_WINDOWS): a field showed nothing when reached;
//      its rule was outweighed by the rule that draws the field. Now the approved green line and pale ring.
//   5. All Students: the cells could not be reached without a mouse; an arrow key on the table steps in. Tab on a row's last cell
//      (Shift + Tab on its first) leaves the table, so the keyboard is never held there.
//   6. Events and marketing: opening an event left the keyboard on the hidden list; now on "Events and marketing" (back), and back on
//      the event's name when it is closed.
//   7. A window's message line ("Choose where it ran.") is a live line, read out when written.
// Made-up students and accounts only (scripts/demo-data.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PASSWORD = 'Made-Up-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

test('the focus rings and markup are in the code', () => {
  const card = read('student-details/simple-card.css');
  assert.ok(card.includes('#view#view#view#view#view.nc :is(.td-check, .td-more-btn, .td-tag, .td-reply, .tk-toggle, .lg-more):focus-visible { outline: 2px solid var(--nc-green2) !important; outline-offset: 2px !important; }'), 'the card\'s task and history buttons');
  const win = 'html body.nc-page dialog.p-dialog:not(#nc0):not(#nc1):not(#nc2):not(#nc3):not(#nc4):not(#nc5) :is(.btn, .p-x):focus-visible { outline: 2px solid #166534 !important; outline-offset: 2px !important; }';
  assert.ok(card.includes(win), 'the card\'s windows');
  assert.ok(card.includes('#view#view#view#view#view.nc dl.lg-mock-list { padding: 0 0 4px !important; }'), 'the mocks\' list keeps its foot');
  const chrome = read('shared/chrome.css');
  assert.ok(chrome.includes('.app-only body:where(:not(.nc-page)):not(#cw0) dialog.p-dialog:where(:not(:has(.ig-win))) :is(.btn, .p-x):focus-visible'), 'the card\'s window ring is copied for the teams\' other pages (CARD_WINDOWS)');
  assert.ok(chrome.includes('dialog.p-dialog :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="range"]), select, textarea):is(:focus, :focus-visible) { border-color: #166534 !important; outline: 0 !important; box-shadow: 0 0 0 3px #e6f2ea !important; }'), 'the windows\' fields show the green line when reached');
  const page = read('student-details/student-page.js');
  assert.match(page, /const list = el\('dl', 'nc-rows lg-mock-list'\)/);
  assert.match(page, /const sum = el\('dl', 'nc-money-sum'\);[\s\S]{0,300}sec\.append\(money, sum\);/);
  assert.match(page, /input\.setAttribute\('aria-controls', pick\.id\);\s+input\.setAttribute\('aria-expanded', 'false'\);/);
  assert.match(page, /m\.opener = b;\s+cell\.append\(m\); openMenu = m;/, 'the history menu gives the keyboard back');
  assert.match(read('student-details/portal-ui.js'), /el\('span', 'td-arrow'\); a\.setAttribute\('role', 'img'\); a\.setAttribute\('aria-label', 'to'\);/);
  assert.match(read('student-details/portal-ui.js'), /\.p-msg:not\(\[aria-live\]\):not\(\[role\]\)'\)\.forEach\(\(m\) => m\.setAttribute\('aria-live', 'polite'\)\)/);
  const app = read('student-details/app.js');
  assert.match(app, /document\.activeElement === tableWrap && [^\n]*\n[^\n]*\(ARROWS\[e\.key\] \|\| e\.key === 'Enter' \|\| e\.key === 'F2'\)/);
  assert.match(read('student-details/events-page.js'), /if \(focus\) back\.focus\(\{ preventScroll: true \}\);/);
});

async function demoServer(t) {
  const root = tempDir('niec-a11y-', t);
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
  write('users.json', { users: [person('owner', 'admin', []), person('asha', 'staff', ['application'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  // A student whose card has a task and notes (the task's tick and the history's "..." are checked).
  const withTask = sheet.rows.find((r) => { const c = demo.cards[r._id]; return c && (c.tasks || []).length && (c.notes || []).length; }) || sheet.rows[0];
  return { base, row: withTask };
}

const ringOf = (page) => page.evaluate(() => { const cs = getComputedStyle(document.activeElement); return { outline: cs.outlineStyle, width: parseFloat(cs.outlineWidth), color: cs.outlineColor, shadow: cs.boxShadow, border: cs.borderTopColor }; });
const GREEN = 'rgb(22, 101, 52)';

test('by keyboard in a browser: rings, Escape, the table and Events', { skip: !playwright && 'playwright is not installed', timeout: 240000 }, async (t) => {
  const { base, row } = await demoServer(t);
  const browser = await playwright.chromium.launch();
  t.after(() => browser.close());
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const tabTo = async (sel, most = 120) => { for (let i = 0; i < most; i += 1) { await page.keyboard.press('Tab'); if (await page.evaluate((s) => document.activeElement.matches(s), sel)) { await wait(350); return true; } } return false; };

  // The card: the task's buttons and the history "..." show the green ring from the keyboard.
  await page.goto('/student?id=' + encodeURIComponent(row._id));
  await page.waitForSelector('.nc-tab');
  await page.mouse.move(1300, 760);
  for (const sel of ['.td-check', '.td-more-btn', '.lg-more']) {
    if (!(await page.locator(sel).count())) continue;
    assert.ok(await tabTo(sel), `${sel} is reached with Tab`);
    const r = await ringOf(page);
    assert.deepStrictEqual([r.outline, r.width > 0, r.color], ['solid', true, GREEN], `${sel} shows the green ring`);
  }
  // The history menu: Escape gives the keyboard back to its "...", the arrows move in it.
  await page.locator('.lg-more').first().focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.lg-menu');
  assert.strictEqual(await page.locator('.lg-more').first().getAttribute('aria-expanded'), 'true');
  const items = await page.locator('.lg-menu [role="menuitem"]').count();
  if (items > 1) { await page.keyboard.press('ArrowDown'); assert.ok(await page.evaluate(() => document.activeElement === document.querySelectorAll('.lg-menu [role="menuitem"]')[1])); }
  await page.keyboard.press('Escape');
  assert.ok(await page.evaluate(() => document.activeElement.classList.contains('lg-more') && !document.querySelector('.lg-menu')), 'Escape: back on "..."');
  // The card's window: Save and Cancel show the ring; Escape closes and gives the keyboard back.
  await page.locator('.nc-btn.is-primary').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('dialog[open]');
  assert.ok(await tabTo('dialog[open] .btn', 30), 'a window button is reached');
  const w = await ringOf(page);
  assert.deepStrictEqual([w.outline, w.color], ['solid', GREEN], 'the window\'s button shows the green ring');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  assert.ok(await page.evaluate(() => document.activeElement.matches('.nc-btn.is-primary')), 'back on Assign a task');
  // The payment tab: a real list (axe's dlitem): every dt and dd sits in a dl.
  await page.click('#sc-tab-payment');
  await page.click('#sc-tab-mock');
  assert.strictEqual(await page.evaluate(() => [...document.querySelectorAll('#view dt, #view dd')].filter((x) => !x.closest('dl')).length), 0, 'no dt or dd outside a list');

  // All Students: from the table's box an arrow steps into the cells; Tab on the last cell leaves the table.
  await page.goto('/students');
  await page.waitForSelector('#body tr:not(.pad-row) td');
  await page.locator('.table-wrap').focus();
  await page.keyboard.press('ArrowDown');
  assert.ok(await page.evaluate(() => document.activeElement.matches('#body td.active-cell')), 'an arrow key on the table reaches a cell');
  await page.keyboard.press('ArrowRight');
  assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.colIndex), '1', 'the arrows move between cells');
  const last = await page.evaluate(() => document.querySelectorAll('#headerRow th').length);
  for (let i = 0; i < last + 2 && await page.evaluate(() => !!document.activeElement.closest('#body')); i += 1) await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => !document.activeElement.closest('#body')), 'Tab on the row\'s last cell leaves the table');
  await page.locator('.table-wrap').focus();
  await page.keyboard.press('ArrowLeft');
  assert.ok(await page.evaluate(() => document.activeElement.matches('#body td.active-cell')), 'back into the table on the cell last used');
  for (let i = 0; i < last + 2 && await page.evaluate(() => document.activeElement.dataset.colIndex !== '0'); i += 1) await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Shift+Tab');
  assert.ok(await page.evaluate(() => document.activeElement.matches('.table-wrap')), 'Shift + Tab on the first cell goes back to the table\'s box');

  // Events and marketing: opening an event moves the keyboard to its page; closing gives it back to the event's name.
  await page.goto('/events');
  await page.waitForSelector('.ev-name');
  await page.locator('.ev-name').first().focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#eventView:not([hidden]) .ev-back');
  await page.waitForFunction(() => document.activeElement && document.activeElement.matches('.ev-back'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement && document.activeElement.matches('.ev-name'));
  // New event or campaign: a field shows the green line when reached; the message line is live.
  await page.locator('button', { hasText: 'New event or campaign' }).focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('dialog[open]');
  assert.ok(await tabTo('dialog[open] input[placeholder="e.g. Hotel Annapurna"]', 10));
  await wait(400);
  const f = await ringOf(page);
  assert.strictEqual(f.border, GREEN, 'the field\'s green line');
  assert.match(f.shadow, /rgb\(230, 242, 234\) 0px 0px 0px 3px/, 'and its pale ring');
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('dialog[open] .p-msg')].every((m) => m.getAttribute('aria-live') || m.getAttribute('role'))), 'the window\'s message line is live');
  assert.deepStrictEqual(errors, []);
});
