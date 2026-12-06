// All Students: an open list stays open, and the rows are drawn once (version 1.4, found in the review of 3 Dec 2026).
// 1. A dropdown whose list is open used to close in the person's hand whenever another desk saved anything: the rows were drawn
//    again under it. Now another desk's change waits while a list is open, and only then: a dropdown that merely has the focus
//    (after a choice, or closed with Escape) holds nothing back.
// 2. When the list of partners arrived after the students, every row was built and styled a second time. A row shows nothing that
//    is read from that list, so now only the columns are measured again.
// 3. The Application Team's sheet has ended at NOC Number since 25 Nov 2026, but its All Students still asked the server for the
//    medical booking days on every opening and drew every row a second time when they arrived. Now they are read only for a sheet
//    that shows them, and then only their own cells are filled in.
// The browser parts start the real server on a spare port with its own empty data folder and drive it in Chromium; where Playwright
// or its browser is not installed (as on a production server) they skip themselves.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const heldAnswers = require('./helpers/held-answers');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* skipped below */ }
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('an open list counts as being in the middle of something, and nothing that arrives late draws the rows again', () => {
  const app = read('student-details/app.js');
  // Another desk's change, this page's own merged save and the measuring all ask busyEditing() first.
  const busy = app.slice(app.indexOf('  function busyEditing() {'), app.indexOf('  // One check at a time'));
  assert.ok(busy.includes('|| listOpen()'), 'an open list is in the middle of something');
  const open = app.slice(app.indexOf('  function listOpen() {'), app.indexOf('  // Keeps an open tab current when someone else saves'));
  assert.ok(open.includes("body.contains(active) ? active.closest('select')"), 'a dropdown of the sheet, or a choice inside its open list');
  assert.ok(open.includes("try { return select.matches(':open'); } catch (e) { return Date.now() - listPressed < 20000; }"), 'only while its list is open; a browser that cannot say is believed for 20 seconds after the press');
  // The list of partners, the font and a look ask for one more measuring. The measuring never draws the rows again.
  const list = app.slice(app.indexOf('async function loadPartnerChoices()'), app.indexOf("  // The page's font, or a team's look, arriving after the first drawing"));
  assert.ok(list.includes('if (sheetDrawn()) settleSoon(true);') && !list.includes('renderBody'), 'the list of partners asks for the measuring only');
  const settle = app.slice(app.indexOf('  function settleSoon(listsToo = false) {'), app.indexOf("  // Redraws one student's row in place"));
  assert.ok(settle.includes('function settleSheet() {') && !settle.includes('renderBody'), 'measuring again never draws the rows again');
  // Only a dropdown of the two partner columns made before the list arrived is made anew, and only once nobody is in the middle of a cell.
  const at = (text) => { const i = settle.indexOf(text); assert.ok(i !== -1, `settleSheet has: ${text}`); return i; };
  assert.ok(at('if (midCell()) {') < at('if (settleLists) { settleLists = false; staleLists(); }'), 'looked at first');
  assert.ok(settle.includes("if ((col !== PARTNER_COL && col !== 'RECEIVING PARTNER') || !rows[rowIdx]) return;") && settle.includes("select.replaceWith(selectFace(rowIdx, col, rows[rowIdx][col] || ''));"));
  // The medical booking days: asked for in one place, only for a sheet that shows them, and they fill in their own cells.
  assert.ok(app.includes('if (appOwn() && !medicalDays.size && shownSheets().some((s) => visibleColumns(s).includes(MEDICAL_DAY_COL))) setTimeout(loadMedicalDays, 600);'));
  assert.strictEqual(app.split('setTimeout(loadMedicalDays').length - 1, 1, 'asked for in one place');
  const days = app.slice(app.indexOf('  function showMedicalDays() {'));
  assert.ok(days.includes('showMedicalDays();') && !days.includes('renderBody'), 'the days fill in their own cells');
});

test('in the browser: an open list stays open while another desk saves, and the rows are built once', { timeout: 420000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  const dir = tempDir('sr360-undisturbed-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(dir, 'incentive') };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(async () => { server.kill(); await browser.close(); });
  const base = `http://127.0.0.1:${port}`;
  let serverUp = false;
  for (let i = 0; i < 240 && !serverUp; i += 1) { try { serverUp = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!serverUp) await wait(250); }
  assert.ok(serverUp, 'the test server started');

  const VIEW = { width: 1440, height: 900 };
  const admin = await browser.newContext({ baseURL: base, viewport: VIEW });
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.ok((await admin.request.post('/api/login/first-admin', { data: { setupCode: code, username: 'owner', name: 'Owner Test' } })).ok());
  assert.ok((await admin.request.post('/api/login/new-password', { data: { password: 'Strong-Pass-2026' } })).ok());
  const made = await admin.request.post('/api/users', { data: { username: 'asha', name: 'Asha Team', email: '', departments: ['application'] } });
  const firstLogin = await browser.newContext({ baseURL: base, viewport: VIEW });
  assert.ok((await firstLogin.request.post('/api/login', { data: { username: 'asha', password: (await made.json()).temporaryPassword } })).ok());
  assert.ok((await firstLogin.request.post('/api/login/new-password', { data: { password: 'Team-Strong-2026' } })).ok());
  await firstLogin.close();
  const OWNER = { username: 'owner', password: 'Strong-Pass-2026' };
  const ASHA = { username: 'asha', password: 'Team-Strong-2026' };

  // 200 students, more than fit on a screen. The long partner names are only on the students' rows: a name found there is a choice
  // of its column, so the two partner columns need far more room once the list of partners has arrived.
  const LONG_PARTNER = 'Global Study Partners International Recruitment Network';
  const LONG_AGENT = 'Everest Overseas Education Consultancy Pokhara Office';
  const writeStudents = async (columns = null) => {
    const current = await (await admin.request.get('/api/data')).json();
    const sheet = current.sheets[0];
    if (columns) sheet.columns = columns(sheet.columns);
    sheet.rows = Array.from({ length: 200 }, (_, i) => {
      const row = { _id: 'undisturbed-' + i };
      sheet.columns.forEach((c) => { row[c] = ''; });
      return Object.assign(row, {
        'FIRST NAME': 'Student' + i, 'LAST NAME': 'Test', 'EMAIL': `student${i}@example.com`, 'CONTACT NUMBER': '98' + String(10000000 + i),
        'APPLICATION STATUS': 'Application Stage', 'STUDENT SOURCE': 'Visitor', 'UNIVERSITY NAME': 'Test University', 'COURSE NAME': 'BSc Test ' + (i % 7),
        'UNIVERSITY PARTNER': i % 3 ? LONG_PARTNER : 'Short Partner', 'RECEIVING PARTNER': i % 4 ? 'Head Office' : LONG_AGENT, 'MEDICAL REPORT': 'Pending',
      });
    });
    const res = await admin.request.post('/api/data', { data: { sheets: current.sheets, activeSheetId: current.activeSheetId, baseRevision: current.revision } });
    assert.ok(res.ok(), 'the students are written');
  };
  await writeStudents();
  // A student is named by its email (student17@example.com is the student with the id undisturbed-17, "Student17 Test").
  const numberOf = (email) => /^student(\d+)@/.exec(email)[1];
  // maxRetries: a read sent on a kept-alive connection the server closed at that moment is reset (ECONNRESET, seen on GitHub's
  // runner); Playwright sends it again, as a browser does. An answer that comes back is checked as before.
  const onServer = async (email, col) => { const wb = await (await admin.request.get('/api/data', { maxRetries: 2 })).json(); return wb.sheets[0].rows.find((r) => r._id === 'undisturbed-' + numberOf(email))[col]; };

  // Holds the chosen requests of one page until release(). Only those: the rest of the page is never touched.
  const holdBack = async (context, page, patterns) => {
    const cdp = await context.newCDPSession(page);
    const waiting = [];
    let released = false;
    cdp.on('Fetch.requestPaused', async (e) => {
      if (await heldAnswers.fulfilWithout(cdp, e, patterns).catch(() => false)) return; // the held answers are taken out of the page
      const go = () => cdp.send('Fetch.continueRequest', { requestId: e.requestId }).catch(() => { /* the page closed meanwhile */ });
      if (released) go(); else waiting.push(go);
    });
    if (patterns.length) await cdp.send('Fetch.enable', { patterns: [heldAnswers.PAGE_PATTERN, ...patterns.map((urlPattern) => ({ urlPattern, requestStage: 'Request' }))] });
    return {
      held: () => waiting.length,
      release() { released = true; waiting.splice(0).forEach((go) => go()); },
      off: () => cdp.send('Fetch.disable').catch(() => { /* already gone */ }),
    };
  };
  // One desk: All Students in a new browser. before: a script run in the page before its own (a browser that lacks something).
  const opened = async (who, held = [], { before = null } = {}) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: VIEW });
    assert.ok((await ctx.request.post('/api/login', { data: who })).ok());
    if (before) await ctx.addInitScript(before);
    const page = await ctx.newPage();
    page.errors = [];
    page.asked = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    page.on('request', (r) => page.asked.push(new URL(r.url()).pathname));
    const hold = await holdBack(ctx, page, held);
    await page.goto('/students', { waitUntil: 'commit' });
    return { ctx, page, hold, close: async () => { assert.deepStrictEqual(page.errors, [], 'no script errors'); await hold.off(); await ctx.close(); } };
  };
  const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const drawn = async (page) => { await page.waitForSelector('#body tr:not(.pad-row)'); await frames(page); };
  const answered = (page, part) => page.waitForResponse((r) => r.url().includes(part)).then((r) => r.finished());
  const widths = (page) => page.evaluate(() => [...document.querySelectorAll('#headerRow th')].map((th) => `${th.dataset.col || 'S.N'} ${th.style.width}`));
  // The sheet at rest: the fonts asked for have arrived, and no width has changed for half a second.
  const atRest = async (page) => {
    await page.waitForFunction(() => document.fonts.status === 'loaded');
    let last = '';
    for (let same = 0, looks = 0; same < 4 && looks < 100; looks += 1) {
      await page.waitForTimeout(125);
      const now = JSON.stringify(await widths(page));
      same = now === last ? same + 1 : 0;
      last = now;
    }
    return JSON.parse(last);
  };
  // The rows built from now on (a row taken away and built again counts; the empty rows that keep the space do not).
  const countRowsBuilt = (page) => page.evaluate(() => {
    window.__built = 0;
    new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((n) => { if (n.tagName === 'TR' && !n.classList.contains('pad-row')) window.__built += 1; })))
      .observe(document.getElementById('body'), { childList: true });
  });
  const rowsBuilt = (page) => page.evaluate(() => window.__built);
  // The students of the rows drawn, from the top (the sheet keeps only the rows around the screen drawn, in its own order).
  const drawnStudents = (page) => page.evaluate(() => [...document.querySelectorAll('#body tr:not(.pad-row) td[data-col="EMAIL"]')].map((td) => td.textContent.trim()));
  const cell = (page, email, col) => page.locator(`#body tr:not(.pad-row):has(td[data-col="EMAIL"]:text-is("${email}"))`).locator(`td[data-col="${col}"]`);
  // What a cell shows: its dropdown's value once the dropdown has been made, else its words (an empty dropdown cell reads "Select").
  const shows = (page, i, col) => cell(page, i, col).evaluate((td) => { const s = td.querySelector('select'); return s ? s.value : td.textContent.trim(); });
  const press = async (page, i, col) => { const c = cell(page, i, col); await c.scrollIntoViewIfNeeded(); await c.locator('.sel-face, select').click(); };
  // The dropdown of a cell as this desk has it now: still the one marked, its list open, the focus inside it.
  const mark = (page, i, col) => cell(page, i, col).locator('select').evaluate((el) => { el.dataset.mine = '1'; });
  const mine = (page) => page.evaluate(() => {
    const s = document.querySelector('select[data-mine]');
    let listOpen = null;
    try { listOpen = Boolean(s && s.matches(':open')); } catch (e) { /* this browser cannot say */ }
    return { there: Boolean(s && s.isConnected), listOpen, focusInside: Boolean(s && document.activeElement && document.activeElement.closest('select') === s) };
  });
  // A choice made the way a person makes it: the cell, the choice in its open list, OK to "Make this change?". Where the browser
  // does not draw the open list inside the page there is no choice to press, so the dropdown is set as a keyboard would set it.
  const pick = async (page, i, col, value) => {
    const inPage = await page.evaluate(() => CSS.supports('appearance', 'base-select'));
    const option = cell(page, i, col).locator(`select option[value="${value}"]`);
    if (inPage) await option.click(); else await cell(page, i, col).locator('select').selectOption(value);
    await page.locator('.eg-box .eg-ok').click();
  };
  const choose = async (page, i, col, value) => { await press(page, i, col); await pick(page, i, col, value); };
  const until = async (what, read, want, ms = 10000) => {
    let got;
    for (const end = Date.now() + ms; Date.now() < end;) { got = await read(); if (got === want) return; await wait(150); }
    assert.strictEqual(got, want, what);
  };

  const COL = 'MEDICAL REPORT'; // its choices: Pending, Booked, Received. Every student starts at Pending.
  await t.test('a list that is open stays open while another desk saves; the change shows once a choice is made or the list is closed', async () => {
    const a = await opened(OWNER);
    const b = await opened(OWNER);
    await drawn(a.page); await drawn(b.page);
    await atRest(a.page); await atRest(b.page);
    const s = await drawnStudents(a.page);
    assert.deepStrictEqual((await drawnStudents(b.page)).slice(0, 12), s.slice(0, 12), 'both desks show the same students');

    // Desk A opens the NOC list of one student. Desk B changes another student and its page saves.
    await press(a.page, s[3], COL);
    await mark(a.page, s[3], COL);
    assert.deepStrictEqual(await mine(a.page), { there: true, listOpen: true, focusInside: true }, 'the list is open at desk A');
    await choose(b.page, s[8], COL, 'Booked');
    await until('desk B saved', () => onServer(s[8], COL), 'Booked');
    await a.page.waitForTimeout(2500); // the server tells every desk within a moment; before, the list was gone within a second
    assert.deepStrictEqual(await mine(a.page), { there: true, listOpen: true, focusInside: true }, 'the same list is still open at desk A');
    assert.strictEqual(await shows(a.page, s[8], COL), 'Pending', "desk B's change waits while the list is open");
    // The cell desk A is on cannot be opened at desk B meanwhile (the rule the sheet has always had): no two choices for one cell.
    await press(b.page, s[3], COL);
    await b.page.waitForFunction(() => /is on this cell right now/.test(document.getElementById('status').textContent));
    assert.strictEqual(await cell(b.page, s[3], COL).locator('select').count(), 0, 'no dropdown is made at desk B for that cell');
    // Desk A makes its choice in that same list: both changes are kept, and desk A now shows desk B's too.
    await pick(a.page, s[3], COL, 'Received');
    await until('desk A saved', () => onServer(s[3], COL), 'Received');
    assert.strictEqual(await onServer(s[8], COL), 'Booked', "desk B's change is kept");
    await until("desk A shows desk B's change", () => shows(a.page, s[8], COL), 'Booked');
    assert.strictEqual(await shows(a.page, s[3], COL), 'Received');

    // A list closed without a choice (Escape): what waited is shown within a few seconds.
    await press(a.page, s[4], COL);
    await mark(a.page, s[4], COL);
    await choose(b.page, s[9], COL, 'Received');
    await until('desk B saved again', () => onServer(s[9], COL), 'Received');
    await a.page.waitForTimeout(1500);
    assert.strictEqual((await mine(a.page)).listOpen, true, 'still open');
    assert.strictEqual(await shows(a.page, s[9], COL), 'Pending');
    await a.page.keyboard.press('Escape');
    await until('shown once the list is closed', () => shows(a.page, s[9], COL), 'Received', 12000);
    assert.strictEqual(await shows(a.page, s[4], COL), 'Pending', 'nothing was chosen, so nothing changed');

    // A dropdown that only has the focus, its list closed, holds nothing back: another desk's change is shown at once.
    await press(a.page, s[5], COL);
    await a.page.keyboard.press('Escape');
    assert.strictEqual(await a.page.evaluate(() => { const ae = document.activeElement; let open = false; try { open = ae.matches(':open'); } catch (e) { /* cannot say */ } return ae.tagName === 'SELECT' && !open; }), true, 'the focus is on the dropdown, its list closed');
    await choose(b.page, s[10], COL, 'Booked');
    await until('desk B saved a third time', () => onServer(s[10], COL), 'Booked');
    await until('shown at once', () => shows(a.page, s[10], COL), 'Booked', 4000);
    assert.strictEqual(await a.page.locator('.eg-overlay').count(), 0, 'desk A changed nothing, so nothing is asked');
    await a.close();
    await b.close();
  });

  await t.test('a browser that cannot say whether a list is open: believed for 20 seconds after the press, unless Escape came first', async () => {
    const cannotSay = () => { const real = Element.prototype.matches; Element.prototype.matches = function matches(sel) { if (sel === ':open') throw new SyntaxError('":open" is not known here'); return real.call(this, sel); }; };
    const a = await opened(OWNER, [], { before: cannotSay });
    const b = await opened(OWNER);
    await drawn(a.page); await drawn(b.page);
    await atRest(a.page); await atRest(b.page);
    const s = await drawnStudents(a.page);
    await press(a.page, s[7], COL);
    await mark(a.page, s[7], COL);
    assert.strictEqual((await mine(a.page)).listOpen, null, 'this browser cannot say');
    await choose(b.page, s[11], COL, 'Booked');
    await until('desk B saved', () => onServer(s[11], COL), 'Booked');
    await a.page.waitForTimeout(2500);
    assert.strictEqual((await mine(a.page)).there, true, 'the dropdown pressed a moment ago is still there');
    assert.strictEqual(await shows(a.page, s[11], COL), 'Pending');
    // 21 seconds later (the page's clock is moved on): the dropdown is no longer believed to be open.
    await a.page.evaluate(() => { const real = Date.now; Date.now = () => real() + 21000; });
    await until('shown after the 20 seconds', () => shows(a.page, s[11], COL), 'Booked', 12000);
    // Escape ends it at once.
    await press(a.page, s[12], COL);
    await a.page.keyboard.press('Escape');
    await choose(b.page, s[13], COL, 'Received');
    await until('desk B saved again', () => onServer(s[13], COL), 'Received');
    await until('shown at once after Escape', () => shows(a.page, s[13], COL), 'Received', 4000);
    await a.close();
    await b.close();
  });

  await t.test('the list of partners arriving after the students: the columns are measured again and no row is built again', async () => {
    const plain = await opened(OWNER);
    await drawn(plain.page);
    const usual = await atRest(plain.page);
    await plain.close();

    const late = await opened(OWNER, ['*/api/partner-choices*']);
    const { page } = late;
    await drawn(page);
    const narrow = await atRest(page);
    assert.notDeepStrictEqual(narrow, usual, 'without the list of partners the two partner columns are narrower');
    // A dropdown made before the list arrived, and left again.
    const s = await drawnStudents(page);
    await press(page, s[2], 'RECEIVING PARTNER');
    await mark(page, s[2], 'RECEIVING PARTNER');
    const offered = () => page.locator('select[data-mine] option').allTextContents();
    assert.ok(!(await offered()).includes('Chitwan Branch'), 'the list of partners is not here yet');
    await page.keyboard.press('Escape');
    await cell(page, s[6], 'FIRST NAME').click();
    await countRowsBuilt(page);
    const list = answered(page, '/api/partner-choices');
    late.hold.release();
    await list;
    assert.deepStrictEqual(await atRest(page), usual, 'measured again: the same widths as an opening with the list in time');
    assert.strictEqual(await rowsBuilt(page), 0, 'no row was built a second time');
    // The dropdown made before the list arrived went back to being a label (it offered only its own value). Pressed again, it is
    // made anew and offers the list that arrived.
    assert.strictEqual((await mine(page)).there, false, 'the dropdown made before the list arrived is given up');
    assert.strictEqual(await cell(page, s[2], 'RECEIVING PARTNER').locator('.sel-face').count(), 1, 'its cell shows the label again');
    await press(page, s[2], 'RECEIVING PARTNER');
    assert.ok((await cell(page, s[2], 'RECEIVING PARTNER').locator('select option').allTextContents()).includes('Chitwan Branch'), 'it offers the list that arrived');
    await page.keyboard.press('Escape');
    assert.strictEqual(await page.locator('.eg-overlay').count(), 0, 'nothing was changed, so nothing is asked');
    await late.close();
  });

  await t.test('the Application Team: the medical booking days are not asked for, and no row is built again, on a sheet that does not show them', async () => {
    const team = await opened(ASHA);
    const { page } = team;
    await drawn(page);
    await countRowsBuilt(page);
    assert.ok(!(await widths(page)).some((w) => w.startsWith('MEDICAL BOOKING DATE ')), "the Application Team's sheet ends at NOC Number");
    await page.waitForTimeout(5500); // the days used to be asked for 0.6 seconds after the opening; the Add student form asks for its lists after 4
    const lists = page.asked.filter((p) => p === '/api/card-lists').length;
    assert.ok(lists <= 1, `only the Add student form asks for its lists (asked ${lists} times)`);
    assert.strictEqual(await rowsBuilt(page), 0, 'no row was built a second time');
    await team.close();
  });

  await t.test('a sheet that shows the medical booking day: only its own cells are filled in, under an open list too', async () => {
    // The column is put on the sheet before NOC Number (where the Application Team's sheet ends), and two students get a day.
    await writeStudents((columns) => { const at = columns.indexOf('NOC NUMBER'); return [...columns.slice(0, at), 'MEDICAL BOOKING DATE', ...columns.slice(at)]; });
    // Which students the team has at the top and at the very end of its sheet (one look, then that page is closed).
    const look = await opened(ASHA);
    await drawn(look.page);
    const s = await drawnStudents(look.page);
    await look.page.evaluate(() => { const w = document.querySelector('.table-wrap'); w.scrollTop = w.scrollHeight; });
    await look.page.waitForFunction((top) => { const first = document.querySelector('#body tr:not(.pad-row) td[data-col="EMAIL"]'); return first && first.textContent.trim() !== top; }, s[0]);
    const lastStudent = (await drawnStudents(look.page)).pop();
    assert.ok(!s.includes(lastStudent), 'the last student is not among the rows drawn at the top');
    await look.close();
    for (const [email, day] of [[s[1], '2026-12-20'], [lastStudent, '2027-01-05']]) {
      const res = await admin.request.post(`/api/cards/undisturbed-${numberOf(email)}/sheet`, { data: { fields: { 'MEDICAL BOOKING DATE': day } } });
      assert.ok(res.ok(), `the booking day of ${email} is saved (${res.status()})`);
    }
    const team = await opened(ASHA, ['*/api/card-lists*']);
    const { page } = team;
    await drawn(page);
    assert.ok((await widths(page)).some((w) => w.startsWith('MEDICAL BOOKING DATE ')), 'this sheet shows the column');
    const day = cell(page, s[1], 'MEDICAL BOOKING DATE');
    assert.strictEqual((await day.textContent()).trim(), '', 'the days are not here yet');
    // Someone has a list open when the days arrive (this team works its sheet with the Stage dropdown; it types on the card).
    await press(page, s[3], 'APPLICATION STATUS');
    await mark(page, s[3], 'APPLICATION STATUS');
    assert.deepStrictEqual(await mine(page), { there: true, listOpen: true, focusInside: true }, 'the Stage list is open');
    await countRowsBuilt(page);
    for (let i = 0; i < 150 && !team.hold.held(); i += 1) await wait(100);
    assert.ok(team.hold.held() > 0, 'the days are asked for, for a sheet that shows them');
    const days = answered(page, '/api/card-lists');
    team.hold.release();
    await days;
    await until('the day is filled in', async () => /2026/.test((await day.textContent()).trim()), true);
    assert.strictEqual(await day.getAttribute('title'), (await day.textContent()).trim(), 'with its hint, as a row built now would have it');
    assert.strictEqual((await cell(page, s[2], 'MEDICAL BOOKING DATE').textContent()).trim(), '', 'a student without a booking stays empty');
    assert.strictEqual(await rowsBuilt(page), 0, 'no row was built again');
    assert.deepStrictEqual(await mine(page), { there: true, listOpen: true, focusInside: true }, 'the same list is still open');
    await page.keyboard.press('Escape');
    assert.strictEqual(await page.locator('.eg-overlay').count(), 0, 'nothing was changed, so nothing is asked');
    // A row built later (scrolled to) reads its day as it is built.
    await page.evaluate(() => { const w = document.querySelector('.table-wrap'); w.scrollTop = w.scrollHeight; });
    await page.waitForSelector(`#body td[data-col="EMAIL"]:text-is("${lastStudent}")`);
    assert.match((await cell(page, lastStudent, 'MEDICAL BOOKING DATE').textContent()).trim(), /2027/);
    await team.close();
  });
  await admin.close();
});
