// The deep review of the front-end code (9 Dec 2026, reviewer C): faults proved in the real pages in Chromium, each fixed. Skipped where
// Playwright is not installed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { blankWorkbook } = require('../student-details/workbook');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const { freePort } = require('./helpers/free-port');
const { settled, requestDone, until } = require('./helpers/settle');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }
const PASSWORD = 'Made-Up-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function startServer(t, rows) {
  const root = tempDir('niec-deep2c-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const wb = blankWorkbook();
  wb.revision = 1;
  wb.sheets[0].rows = rows.map((r) => ({ ...Object.fromEntries(wb.sheets[0].columns.map((c) => [c, ''])), ...r }));
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(wb));
  const user = (username, role, departments = []) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: username + ' Demo', email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  fs.writeFileSync(path.join(dir, 'users.json'), JSON.stringify({ users: [user('owner', 'admin'), user('chief', 'manager'), user('asha', 'staff', ['application'])] }));
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  return base;
}

const ROWS = [
  { _id: 'fa1', 'FIRST NAME': 'Asha', 'LAST NAME': 'Focusone', 'APPLICATION STATUS': 'Application Stage', 'UNIVERSITY NAME': 'Coventry University', 'COURSE NAME': 'MSc One' },
  { _id: 'fa2', 'FIRST NAME': 'Bina', 'LAST NAME': 'Focustwo', 'APPLICATION STATUS': 'Application Stage' },
];

test('in the browser: closing the side panel gives the keyboard back to the sheet even when the sheet was drawn again meanwhile', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const base = await startServer(t, ROWS);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const other = await browser.newContext({ baseURL: base });
  assert.ok((await other.request.post('/api/login', { data: { username: 'chief', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/students');
  const cell = page.locator('#body tr[data-row-idx] td[data-col="LAST NAME"]').first();
  await cell.waitFor({ timeout: 20000 });
  await cell.click();
  await page.waitForFunction(() => { const f = document.querySelector('.p-drawer iframe'); try { return Boolean(f && f.contentDocument && f.contentDocument.querySelector('#view .nc-tab')); } catch (e) { return false; } }, null, { timeout: 20000 });
  // Another desk changes the student while the card is open: the sheet takes it and draws its rows again under the panel.
  assert.ok((await other.request.post('/api/cards/fa1/sheet', { data: { fields: { 'COURSE NAME': 'MSc Two' } } })).ok());
  await page.waitForFunction(() => [...document.querySelectorAll('#body td[data-col="COURSE NAME"]')].some((td) => /MSc Two/.test(td.textContent)), null, { timeout: 20000 });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.p-drawer'), null, { timeout: 5000 });
  await page.waitForFunction(() => document.activeElement && document.activeElement.tagName === 'TD', null, { timeout: 4000 }).catch(() => {});
  const active = await page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName} ${a.dataset.col || ''}` : ''; });
  assert.strictEqual(active, 'TD LAST NAME', 'the keyboard is back on the cell the card was opened from, not on the page body');
  assert.deepStrictEqual(errors.filter((m) => !/Transition was aborted/.test(m)), []);
  await ctx.close(); await other.close();
});

test('in the browser: Assign a task shows the courses of the university chosen last, not of one whose answer came late', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const base = await startServer(t, ROWS);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  const course = (name) => ({ name, level: 'Postgraduate', start: ['January 2027'], campus: '' });
  await page.route(/\/api\/facts$/, (r) => json(r, [{ id: 'uniA', name: 'Alpha University' }, { id: 'uniB', name: 'Beta University' }]));
  // Alpha's courses take 2.5 s to arrive; Beta's come at once.
  await page.route(/\/api\/facts\/uniA\/choices/, async (r) => { await wait(2500); await json(r, { intakes: ['January 2027'], levels: ['Postgraduate'], campuses: [], courses: [course('Alpha Only MSc')] }); });
  await page.route(/\/api\/facts\/uniB\/choices/, (r) => json(r, { intakes: ['January 2027'], levels: ['Postgraduate'], campuses: [], courses: [course('Beta MSc')] }));
  await page.goto('/student?id=fa1');
  await page.getByRole('button', { name: /Assign a task/ }).first().click();
  await page.waitForSelector('dialog[open] .p-assign');
  await page.locator('dialog[open] select').first().selectOption('application');
  await page.locator('dialog[open] .td-prio, dialog[open] [class*="tag"] button').filter({ hasText: /^Application$/ }).first().click();
  const uni = page.locator('dialog[open] .p-assign-app select').first();
  await page.waitForFunction(() => document.querySelectorAll('dialog[open] .p-assign-app select')[0].options.length > 2);
  const alphaDone = requestDone(page, /\/api\/facts\/uniA\/choices/);
  const alphaAsked = page.waitForRequest(/\/api\/facts\/uniA\/choices/);
  await uni.selectOption('uniA');
  await alphaAsked; // Alpha is asked
  await uni.selectOption('uniB');
  await alphaDone; // Alpha's late answer has arrived meanwhile (or was let go)
  await until(page, () => [...document.querySelectorAll('dialog[open] .p-assign-app select')[4].options].some((o) => o.value === 'Beta MSc'));
  await settled(page);
  const shown = await page.evaluate(() => [...document.querySelectorAll('dialog[open] .p-assign-app select')[4].options].map((o) => o.value).filter(Boolean));
  assert.deepStrictEqual(shown, ['Beta MSc'], 'the course list is Beta\'s, the university chosen');
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});

test('in the browser: a double click on Shortlist shortlists once, with no "Not found" beside "Shortlisted"', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const base = await startServer(t, ROWS);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  const asked = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // The shortlist's answer takes a moment, as on the live server, so the second press of a double click comes before it.
  await page.route(/\/api\/cards\/fa1\/options(\/.*)?$/, async (r) => { if (r.request().method() === 'POST') { asked.push(new URL(r.request().url()).pathname); await wait(600); } await r.continue(); });
  await page.goto('/universities?for=fa1');
  await page.waitForFunction(() => window.ShortlistFor && window.ShortlistFor.current() && window.ShortlistFor.current().id === 'fa1', null, { timeout: 20000 });
  await page.evaluate(() => {
    const b = window.ShortlistFor.button({ universityId: 'uniA', university: 'Alpha University', course: 'Alpha MSc', intake: 'January 2027', level: 'Postgraduate' });
    b.id = 'probe-shortlist'; document.body.append(b);
  });
  const shortlisted = requestDone(page, (r) => r.method() === 'POST' && /\/api\/cards\/fa1\/options/.test(r.url()));
  await page.locator('#probe-shortlist button.sl-pick[aria-pressed]').dblclick();
  await shortlisted; // the first press's answer has come; a second press would have asked before it
  await settled(page);
  const toasts = await page.evaluate(() => [...document.querySelectorAll('.ui-toast')].map((x) => x.className + ': ' + x.textContent));
  assert.ok(!toasts.some((x) => /error/.test(x)), `no error message after a double click: ${toasts.join(' | ')}`);
  assert.deepStrictEqual(asked, ['/api/cards/fa1/options'], 'one shortlist request, no request to take off a course not kept yet');
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});

test('in the browser: choosing the student to shortlist for, a late answer to an earlier search never replaces the list', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const base = await startServer(t, ROWS);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // The first search (the empty box, every student) is slow; the search for "Bina" answers at once.
  await page.route(/\/api\/students\/search/, async (r) => { const q = new URL(r.request().url()).searchParams.get('q') || ''; if (!q) await wait(1500); await r.continue(); });
  await page.goto('/universities');
  await page.waitForFunction(() => window.ShortlistFor && window.Portal, null, { timeout: 20000 });
  await page.evaluate(() => {
    const b = window.ShortlistFor.button({ universityId: 'uniA', university: 'Alpha University', course: 'Alpha MSc', intake: 'January 2027', level: 'Postgraduate' });
    b.id = 'probe-shortlist'; document.body.append(b);
  });
  await page.locator('#probe-shortlist button.sl-pick[aria-pressed]').click();
  const box = page.locator('dialog[open] input').first();
  const slowDone = requestDone(page, (r) => /\/api\/students\/search/.test(r.url()) && !new URL(r.url()).searchParams.get('q'));
  await box.waitFor();
  await box.type('Bina');
  await slowDone; // the slow first answer has arrived meanwhile
  await until(page, () => [...document.querySelectorAll('dialog[open] .p-pick b')].some((b) => b.textContent === 'Bina Focustwo'));
  await settled(page);
  const names = await page.evaluate(() => [...document.querySelectorAll('dialog[open] .p-pick b')].map((b) => b.textContent));
  assert.deepStrictEqual(names, ['Bina Focustwo'], 'the list is the answer to "Bina", the search on screen');
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});

test('All Students\' keyboard help says what the sheet does since answer 66 (no typing over cells, no emptying of other cells)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'app.js'), 'utf8');
  const help = src.slice(src.indexOf('const SHORTCUTS = ['), src.indexOf("].map((l) => '• ' + l)", src.indexOf('const SHORTCUTS = [')));
  assert.ok(help.length > 50);
  assert.doesNotMatch(help, /Just start typing/);
  assert.doesNotMatch(help, /Delete: clear the selected cells/);
  assert.match(help, /Application Status only/);
});

test('in the browser: Ctrl+Z in the intake picker\'s search box undoes the typing, not the sheet\'s last change', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const base = await startServer(t, ROWS);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/students');
  const idx = page.locator('#body tr[data-row-idx] td.col-idx').first();
  await idx.waitFor({ timeout: 20000 });
  await idx.click();
  await page.click('#colorRow');
  await page.locator('.color-menu .sheet-menu-item', { hasText: 'Green' }).click();
  const green = () => page.evaluate(() => /rc-green/.test(document.querySelector('#body tr[data-row-idx]').className));
  await page.waitForFunction(() => /rc-green/.test(document.querySelector('#body tr[data-row-idx]').className));
  await page.click('#intakePicker');
  const find = page.locator('#intakeFind');
  await find.waitFor();
  await find.type('Jan');
  await page.keyboard.press('Control+z');
  await settled(page);
  assert.strictEqual(await green(), true, 'the row keeps its colour: Ctrl+Z in a box is that box\'s undo');
  await page.keyboard.press('Escape');
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});

test('in the browser: the quick search (Ctrl K) shows the latest search only, and Escape gives the keyboard back', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const base = await startServer(t, ROWS);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // "fo" (both students) answers late; "focust" (Bina only) at once.
  await page.route(/\/api\/students\/search\?wide=1/, async (r) => { const q = new URL(r.request().url()).searchParams.get('q') || ''; if (q === 'fo') await wait(1500); await r.continue(); });
  await page.goto('/today');
  const btn = page.locator('.niec-search');
  await btn.waitFor({ timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('.niec-nav a').length > 0);
  await btn.focus();
  await page.keyboard.press('Control+k');
  const input = page.locator('.fly-pal-input');
  await input.waitFor();
  const foDone = requestDone(page, (r) => /\/api\/students\/search\?wide=1/.test(r.url()) && new URL(r.url()).searchParams.get('q') === 'fo');
  const foAsked = page.waitForRequest((r) => /\/api\/students\/search\?wide=1/.test(r.url()) && new URL(r.url()).searchParams.get('q') === 'fo');
  await input.type('fo');
  await foAsked; // "fo" is asked
  await input.type('cust');
  await foDone; // its late answer has come
  await until(page, () => [...document.querySelectorAll('.fly-pal-item b')].some((b) => b.textContent === 'Bina Focustwo'));
  await settled(page);
  const students = await page.evaluate(() => [...document.querySelectorAll('.fly-pal-item b')].map((b) => b.textContent).filter((x) => /Focus/.test(x)));
  assert.deepStrictEqual(students, ['Bina Focustwo'], 'the students of "focust", the search on screen');
  await page.keyboard.press('Escape');
  await until(page, () => document.activeElement && document.activeElement.classList.contains('niec-search'));
  assert.strictEqual(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('niec-search')), true, 'the keyboard is back on the Search button');
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});

test('in the browser: the card\'s "..." menu gives the keyboard back on Cancel, and a refused removal is no uncaught error', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const base = await startServer(t, ROWS);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  assert.ok((await ctx.request.post('/api/cards/fa1/notes', { data: { text: 'A note to remove', kind: 'note' } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/student?id=fa1');
  const more = page.locator('.nc-history .lg-more').first();
  await more.waitFor({ timeout: 20000 });
  await more.click();
  await page.locator('.lg-menu-item', { hasText: 'Remove the note' }).click();
  await page.waitForSelector('dialog[open]');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  await until(page, () => document.activeElement.classList.contains('lg-more'));
  assert.strictEqual(await page.evaluate(() => document.activeElement.classList.contains('lg-more')), true, 'the keyboard is back on "..."');
  // Someone removed the note meanwhile: the server refuses; the message is shown, and nothing is left as an uncaught error.
  await page.route(/\/notes\/[^/]+\/delete/, (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'This note is no longer there.' }) }));
  await more.click();
  await page.locator('.lg-menu-item', { hasText: 'Remove the note' }).click();
  await page.waitForSelector('dialog[open]');
  await page.locator('dialog[open] button', { hasText: 'Remove' }).last().click();
  await until(page, () => [...document.querySelectorAll('.ui-toast')].some((x) => /no longer there/.test(x.textContent)));
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('.ui-toast')].some((x) => /no longer there/.test(x.textContent))), 'the refusal is said');
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});

test('in the browser: Show numbers, a number pressed with the keyboard keeps the keyboard on it after the list is filtered', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const base = await startServer(t, ROWS);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/students');
  await page.locator('#body tr[data-row-idx]').first().waitFor({ timeout: 20000 });
  await page.locator('button', { hasText: 'Show numbers' }).first().click();
  const row = page.locator('.as-num-card .as-num-row', { hasText: 'Application Stage' }).first();
  await row.waitFor();
  await row.focus();
  await page.keyboard.press('Enter');
  const pressedIs = (v) => until(page, (want) => { const a = document.activeElement; return a && a.classList.contains('as-num-row') && a.getAttribute('aria-pressed') === want; }, v);
  await pressedIs('true');
  await settled(page);
  const active = () => page.evaluate(() => { const a = document.activeElement; return a && a.classList.contains('as-num-row') ? `${a.getAttribute('aria-pressed')} ${a.querySelector('.as-num-name').textContent}` : (a ? a.tagName : ''); });
  assert.strictEqual(await active(), 'true Application Stage', 'the keyboard stays on the number, now pressed');
  await page.keyboard.press('Enter');
  await pressedIs('false');
  await settled(page);
  assert.strictEqual(await active(), 'false Application Stage', 'and stays there when it is pressed again');
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});

test('in the browser: Today, a switch pressed from the keyboard keeps the keyboard on it after the tasks are drawn again', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const base = await startServer(t, ROWS);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'asha', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/today');
  const tabs = page.locator('#view [role="tab"]');
  await tabs.first().waitFor({ timeout: 20000 });
  const second = tabs.nth(1);
  const label = (await second.textContent()).replace(/\d+/g, '').trim();
  await second.focus();
  await page.keyboard.press('Enter');
  await until(page, () => { const a = document.activeElement; return a && a.getAttribute('role') === 'tab' && a.getAttribute('aria-selected') === 'true'; });
  await settled(page);
  const active = await page.evaluate(() => { const a = document.activeElement; return a && a.getAttribute('role') === 'tab' ? `${a.getAttribute('aria-selected')} ${a.textContent.replace(/\d+/g, '').trim()}` : (a ? a.tagName : ''); });
  assert.strictEqual(active, `true ${label}`, 'the keyboard is on the switch just pressed, now chosen');
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});

test('in the browser: a double click on Mark as done leaves its window open (the second press is not a click beside it)', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const base = await startServer(t, ROWS);
  const admin = await browser.newContext({ baseURL: base });
  assert.ok((await admin.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const given = await admin.request.post('/api/cards/fa1/tasks', { data: { team: 'application', text: 'Ask for the bank statement', tag: 'documents' } });
  assert.ok(given.ok(), await given.text());
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'asha', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/today');
  await page.locator('.tdx-head').first().waitFor({ timeout: 20000 });
  await page.locator('.tdx-head').first().click();
  const done = page.locator('.tdx-done').first();
  await done.waitFor();
  await done.dblclick();
  await until(page, () => Boolean(document.querySelector('dialog[open]')));
  await settled(page);
  assert.strictEqual(await page.evaluate(() => Boolean(document.querySelector('dialog[open]'))), true, 'Mark as done? is still open');
  // A single click beside the window still closes it.
  await page.mouse.click(20, 700);
  await until(page, () => !document.querySelector('dialog[open]'));
  assert.strictEqual(await page.evaluate(() => Boolean(document.querySelector('dialog[open]'))), false, 'a click beside it closes it');
  assert.deepStrictEqual(errors, []);
  await ctx.close(); await admin.close();
});

test('in the browser: a save from another desk keeps the words selected in All Students\' search box, so typing replaces them', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  // Flaky tests, 11 Dec 2026 (answer-84's browser test): the sheet empties and refills the search box when it takes another desk's
  // save, which dropped the selection in it. Playwright's fill (select all, then type) then typed after the old words: "PrakashHari".
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const base = await startServer(t, ROWS);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const other = await browser.newContext({ baseURL: base });
  assert.ok((await other.request.post('/api/login', { data: { username: 'chief', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/students');
  await page.locator('#body tr[data-row-idx]').first().waitFor({ timeout: 20000 });
  await page.fill('#search', 'Focus');
  await page.evaluate(() => { const s = document.querySelector('#search'); s.focus(); s.select(); });
  assert.ok((await other.request.post('/api/cards/fa1/sheet', { data: { fields: { 'COURSE NAME': 'MSc Two' } } })).ok());
  await page.waitForFunction(() => [...document.querySelectorAll('#body td[data-col="COURSE NAME"]')].some((td) => /MSc Two/.test(td.textContent)), null, { timeout: 30000 });
  assert.deepStrictEqual(await page.evaluate(() => { const s = document.querySelector('#search'); return [document.activeElement === s, s.value, s.selectionStart, s.selectionEnd]; }), [true, 'Focus', 0, 5], 'the words still selected');
  await page.keyboard.type('Bina');
  assert.strictEqual(await page.inputValue('#search'), 'Bina', 'typing replaced them');
  assert.deepStrictEqual(errors, []);
  await ctx.close(); await other.close();
});
