// All Students opens the same every time (the owner, 3 Dec 2026).
// The sheet used to open in one of two states, by chance, for the same account and the same students: the Receiving Partner and
// University Partner columns as narrow as their headings (names cut) when the list of partners arrived after the students, and
// six more rows kept drawn when it arrived before. A font or a team's look that arrived after the first drawing left the columns
// measured for another font. Now the columns are measured once more when one of these arrives (settleSheet in
// student-details/app.js), never while someone is in the middle of a cell, and the first drawing waits for nothing.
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

test('the first drawing of the sheet waits for nothing, and nothing is measured again while someone is in the middle of a cell', () => {
  const app = read('student-details/app.js');
  // The page must stay as fast to open as it is: the sheet is asked for at once, and no drawing waits for the fonts.
  assert.ok(!app.includes('fonts.ready'), 'nothing waits for the fonts');
  assert.match(app, /\n {2}loadData\(\);\n {2}loadEventTags\(\);\n {2}loadPartnerChoices\(\);\n/, 'the students and the list of partners are asked for together, at once');
  // What can arrive after the first drawing asks for one more measuring, and never draws by itself.
  const list = app.slice(app.indexOf('async function loadPartnerChoices()'), app.indexOf('loadData();\n  loadEventTags();'));
  assert.ok(list.includes('if (sheetDrawn()) settleSoon(true);'), 'the list of partners');
  assert.ok(!list.includes('renderBody()'), 'the list of partners never draws the rows again (see all-students-undisturbed.test.js)');
  assert.ok(list.includes("document.fonts.addEventListener('loadingdone', arrivedLate);") && list.includes('const arrivedLate = () => { if (sheetDrawn()) settleSoon(); };'), "the page's font");
  assert.ok(list.includes("if (now !== look) { look = now; arrivedLate(); }") && list.includes("attributeFilter: ['class']"), "a team's look, and nothing else that changes on the page");
  // The rule above measureColumn: columns never jump under the cursor. The look at "is someone in the middle of a cell" comes
  // before anything is measured or drawn, and the measuring is done once nobody is.
  const settle = app.slice(app.indexOf('  function settleSheet() {'), app.indexOf('  // Redraws one student\'s row in place'));
  const at = (text) => { const i = settle.indexOf(text); assert.ok(i !== -1, `settleSheet has: ${text}`); return i; };
  assert.ok(at('if (midCell()) {') < at('measureColumn(col)'), 'looked at before measuring');
  assert.ok(at('if (midCell()) {') < at('renderHeader()') && at('if (midCell()) {') < at('staleLists()'), 'looked at before drawing');
  assert.ok(!settle.includes('renderBody()'), 'the rows themselves are never drawn again for this');
  const mid = app.slice(app.indexOf('  function midCell() {'), app.indexOf('  // Where a column starts inside the table'));
  assert.ok(mid.includes('busyEditing()') && mid.includes("ae.closest('select, input')"), 'a cell being typed in, an open dropdown (or a choice inside it), date, filter, menu or question');
  // Something typed that made a column wider is not taken back by measuring again.
  assert.ok(settle.includes('Math.max(measureColumn(col), typedWider[col] || 0)'));
});

test('in the browser: All Students opens at the same widths and with the same rows drawn, whatever arrives last', { timeout: 300000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  const dir = tempDir('sr360-same-open-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(dir, 'incentive') };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(async () => { server.kill(); await browser.close(); });
  const base = `http://127.0.0.1:${port}`;
  // Up to 60 seconds for the server to start (15 was sometimes not enough with the whole suite running at once).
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

  // 200 students, more than fit on a screen, so "the rows kept drawn" is a part of the sheet and not all of it. The partners are
  // only on the students' rows: a name found there is a choice of its column, so the list of partners holds these long names and
  // the two columns need far more room for them than for their headings.
  const LONG_PARTNER = 'Global Study Partners International Recruitment Network';
  const LONG_AGENT = 'Everest Overseas Education Consultancy Pokhara Office';
  const current = await (await admin.request.get('/api/data')).json();
  const sheet = current.sheets[0];
  sheet.rows = Array.from({ length: 200 }, (_, i) => {
    const row = { _id: 'same-open-' + i };
    sheet.columns.forEach((c) => { row[c] = ''; });
    return Object.assign(row, {
      'FIRST NAME': 'Student' + i, 'LAST NAME': 'Test', 'EMAIL': `student${i}@example.com`, 'CONTACT NUMBER': '98' + String(10000000 + i),
      'APPLICATION STATUS': 'Application Stage', 'STUDENT SOURCE': 'Visitor', 'UNIVERSITY NAME': 'Test University', 'COURSE NAME': 'BSc Test ' + (i % 7),
      'UNIVERSITY PARTNER': i % 3 ? LONG_PARTNER : 'Short Partner', 'RECEIVING PARTNER': i % 4 ? 'Head Office' : LONG_AGENT,
    });
  });
  assert.ok((await admin.request.post('/api/data', { data: { sheets: current.sheets, activeSheetId: current.activeSheetId, baseRevision: current.revision } })).ok());
  const choices = await (await admin.request.get('/api/partner-choices')).json();
  assert.ok(choices.partners.includes(LONG_PARTNER) && choices.agents.includes(LONG_AGENT), 'the long names are choices of the two partner columns');
  await admin.close();

  // Holds the chosen requests of one page until release(). Only those: the rest of the page is never touched (a Playwright route
  // holds every request of the page for a moment, and here the order the answers arrive in is the very thing looked at).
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
  // One open of All Students in a new browser: nothing is kept from an earlier open, so every file and every list is asked for.
  // "commit": the page has started to arrive. Waiting for the whole page would wait for the very requests that are held back.
  // remembered: the look this browser has kept from an earlier visit of the same account (the page reads it before its first drawing).
  const opened = async (who, held = [], { remembered = '' } = {}) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: VIEW });
    assert.ok((await ctx.request.post('/api/login', { data: who })).ok());
    if (remembered) await ctx.addInitScript((look) => { try { localStorage.setItem('niecApple', look); } catch (e) { /* not kept */ } }, remembered);
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    const hold = await holdBack(ctx, page, held);
    await page.goto('/students', { waitUntil: 'commit' });
    return { ctx, page, hold, close: async () => { assert.deepStrictEqual(page.errors, [], 'no script errors'); await hold.off(); await ctx.close(); } };
  };
  const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  // The sheet's first drawing is on the screen.
  const drawn = async (page) => { await page.waitForSelector('#body tr:not(.pad-row)'); await frames(page); };
  const answered = (page, part) => page.waitForResponse((r) => r.url().includes(part)).then((r) => r.finished());
  // A request the page has made is being held back (the page asks for some files only once it knows the account).
  const holding = async (hold) => { for (let i = 0; i < 150 && !hold.held(); i += 1) await wait(100); return hold.held() > 0; };
  // What the sheet looks like: every column's width, the table's, the rows kept drawn, their height, the space kept above and below.
  const measure = (page) => page.evaluate(() => {
    const rows = [...document.querySelectorAll('#body tr:not(.pad-row)')];
    return {
      table: document.querySelector('#sheet').offsetWidth,
      columns: [...document.querySelectorAll('#headerRow th')].map((th) => `${th.dataset.col || 'S.N'} ${th.style.width}`),
      rows: rows.length,
      rowHeight: rows.length ? Math.round(((rows[rows.length - 1].getBoundingClientRect().bottom - rows[0].getBoundingClientRect().top) / rows.length) * 100) / 100 : 0,
      pads: [...document.querySelectorAll('#body tr.pad-row td')].map((td) => td.style.height),
    };
  });
  // The sheet at rest: the fonts asked for have arrived, and nothing has changed for half a second.
  const atRest = async (page) => {
    await page.waitForFunction(() => document.fonts.status === 'loaded');
    let last = '';
    for (let same = 0, looks = 0; same < 4 && looks < 100; looks += 1) {
      await page.waitForTimeout(125);
      const now = JSON.stringify(await measure(page));
      same = now === last ? same + 1 : 0;
      last = now;
    }
    return JSON.parse(last);
  };
  const widthOf = (m, col) => parseInt(m.columns.find((c) => c.startsWith(col + ' ')).slice(col.length + 1), 10);

  // Admin's sheet at rest with nothing held back (the font in time, the lists in whatever order they come): what every other
  // open is held against.
  const plain = await opened(OWNER);
  await drawn(plain.page);
  const usual = await atRest(plain.page);
  await plain.close();

  await t.test('the font in time or late, the list of partners first or last: the same widths, row height and rows drawn', async () => {
    assert.ok(usual.rows > 20 && usual.rows < 100, `a part of the 200 students is kept drawn (${usual.rows})`);
    assert.ok(widthOf(usual, 'UNIVERSITY PARTNER') > 300 && widthOf(usual, 'RECEIVING PARTNER') > 300, 'the two partner columns have room for the longest partner name');

    // The font file is held back until the sheet is on the screen: the first drawing does not wait for it.
    const fontLate = await opened(OWNER, ['*/fonts/*']);
    await drawn(fontLate.page);
    assert.ok(await holding(fontLate.hold), 'the sheet is drawn while the font file is still on its way');
    const font = answered(fontLate.page, '/fonts/ibm-plex-sans-latin.woff2'); // the page's own font (Inter is no longer preloaded: no page used it, speed 3)
    fontLate.hold.release();
    await font;
    assert.deepStrictEqual(await atRest(fontLate.page), usual, 'the font arriving after the first drawing');
    await fontLate.close();

    // The list of partners after the students: this used to leave the two columns as narrow as their headings.
    const listLast = await opened(OWNER, ['*/api/partner-choices*']);
    await drawn(listLast.page);
    const before = await measure(listLast.page);
    assert.ok(widthOf(before, 'UNIVERSITY PARTNER') < widthOf(usual, 'UNIVERSITY PARTNER'), 'drawn before the list of partners arrived');
    const list = answered(listLast.page, '/api/partner-choices');
    listLast.hold.release();
    await list;
    assert.deepStrictEqual(await atRest(listLast.page), usual, 'the list of partners arriving after the students');
    await listLast.close();

    // The students after the list of partners: this used to keep six more rows drawn (they were counted by a guess of their height).
    // (The list of partners comes inside the page, version 1.5: it is there before the students.)
    const listFirst = await opened(OWNER, ['*/api/data']);
    await listFirst.page.waitForLoadState('domcontentloaded');
    await listFirst.page.waitForTimeout(200);
    assert.strictEqual(await listFirst.page.locator('#body tr:not(.pad-row)').count(), 0, 'no students yet');
    listFirst.hold.release();
    await drawn(listFirst.page);
    assert.deepStrictEqual(await atRest(listFirst.page), usual, 'the students arriving after the list of partners');
    await listFirst.close();
  });

  await t.test('a font that arrives late is measured again', async () => {
    // On the Application Team's sheet, in a browser that remembers the team's look: that look's own font is the first one it asks
    // for, so the sheet is drawn in it on every computer (Admin's look asks for the computer's own font first, and where that is
    // there, a late file changes nothing and the part above looks at nothing).
    const look = { remembered: '1' };
    const inTime = await opened(ASHA, [], look);
    await drawn(inTime.page);
    const wanted = await atRest(inTime.page);
    assert.match(await inTime.page.evaluate(() => getComputedStyle(document.body).fontFamily), /^Roboto/, "the team's look is there from the start");
    await inTime.close();

    const late = await opened(ASHA, ['*/fonts/roboto-*'], look);
    await drawn(late.page);
    assert.ok(await holding(late.hold), 'the sheet is drawn while the font file is still on its way');
    const before = await measure(late.page);
    late.hold.release();
    await late.page.waitForFunction(() => document.fonts.status === 'loaded' && [...document.fonts].some((f) => f.family.includes('Roboto') && f.status === 'loaded'));
    assert.deepStrictEqual(await atRest(late.page), wanted, 'measured again with the font that arrived');
    await late.close();
    assert.notDeepStrictEqual(before.columns, wanted.columns, 'the first drawing was measured without the font, or this part looked at nothing');
  });

  await t.test("a team's look in a new browser: there before the first drawing, and the first open is as wide as the next", async () => {
    // A new browser does not know the account's team yet. Until 4 Dec 2026 the Chrome look (its own style file and font) was added
    // only once the server had named the account, and a sheet drawn before it arrived was measured for the other look's font until
    // the next open. Since every account is in the Chrome look (the owner, 4 Dec 2026, answers 22 and 23), header.js writes the
    // Chrome style file into the page before its first picture in a browser that knows nothing yet (kind 'all'): the sheet is never
    // drawn without it. Only the team's own touches (app-only) follow once the account is named, and are measured again if late.
    const team = await opened(ASHA);
    await drawn(team.page);
    assert.strictEqual(await team.page.locator('link[data-chrome]').count(), 1, 'the Chrome look is in the page at the first drawing');
    assert.ok(await team.page.evaluate(() => document.documentElement.classList.contains('app-chrome')), 'and its class');
    await team.page.waitForFunction(() => getComputedStyle(document.body).fontFamily.startsWith('Roboto') && [...document.fonts].some((f) => f.family.includes('Roboto') && f.status === 'loaded'));
    const firstOpen = await atRest(team.page);
    // The next open in the same browser: the look is remembered and there from the start.
    await team.page.goto('/students', { waitUntil: 'commit' });
    await drawn(team.page);
    const nextOpen = await atRest(team.page);
    assert.deepStrictEqual(firstOpen.columns, nextOpen.columns);
    assert.strictEqual(firstOpen.table, nextOpen.table);
    assert.strictEqual(firstOpen.rowHeight, nextOpen.rowHeight);
    assert.strictEqual(firstOpen.rows, nextOpen.rows);
    await team.close();
  });

  await t.test('nothing moves under a cell being typed in or a dropdown in use: the measuring waits until the person has finished', async () => {
    const typing = await opened(OWNER, ['*/api/partner-choices*']);
    const { page } = typing;
    await drawn(page);
    const before = await measure(page);
    const row = page.locator('#body tr:not(.pad-row)').nth(4);
    const student = (await row.locator('td[data-col="FIRST NAME"]').textContent()).trim();
    const cell = row.locator('td[data-col="NOC NUMBER"]');
    await cell.scrollIntoViewIfNeeded();
    await cell.click();
    await page.keyboard.press('F2');
    await page.keyboard.type('NOC-123');
    const scrolled = await page.evaluate(() => document.querySelector('.table-wrap').scrollLeft);
    const list = answered(page, '/api/partner-choices');
    typing.hold.release();
    await list;
    await page.waitForTimeout(900); // the list has been taken in, and the measuring has looked more than once whether it may go ahead
    assert.strictEqual(await page.locator('#body td.editing').count(), 1, 'the cell is still being typed in');
    assert.strictEqual(await page.locator('#body td.editing').textContent(), 'NOC-123');
    assert.strictEqual(await page.locator('.eg-overlay').count(), 0, 'no "Make this change?" question in the middle of typing');
    assert.deepStrictEqual((await measure(page)).columns, before.columns, 'no column moved under the cell being typed in');
    await page.keyboard.type('4');
    assert.strictEqual(await page.locator('#body td.editing').textContent(), 'NOC-1234', 'typing goes on in the same cell');
    await page.keyboard.press('Escape'); // the typing is given up: nothing is saved, and nothing is asked
    const after = await atRest(page);
    assert.deepStrictEqual(after.columns, usual.columns, 'measured once the typing has ended');
    assert.strictEqual(await page.locator('.eg-overlay').count(), 0);
    assert.strictEqual((await cell.textContent()).trim(), '', 'the cell is as it was');
    // The cell cursor is on the same cell, and that cell is where it was on the screen (the columns left of it grew).
    assert.strictEqual(await page.evaluate(() => { const td = document.querySelector('#body td.active-cell'); return td && `${td.dataset.col} of ${td.parentElement.querySelector('td[data-col="FIRST NAME"]').textContent.trim()}`; }), `NOC NUMBER of ${student}`);
    assert.ok(await page.evaluate(() => document.querySelector('.table-wrap').scrollLeft) >= scrolled);
    await typing.close();

    // A dropdown in use: the rows are not drawn again under it, and no choice is taken away under the pointer or the keys.
    const choosing = await opened(OWNER, ['*/api/partner-choices*']);
    const p2 = choosing.page;
    await drawn(p2);
    const narrow = await measure(p2);
    const partnerCell = p2.locator('#body tr:not(.pad-row)').nth(2).locator('td[data-col="RECEIVING PARTNER"]');
    await partnerCell.scrollIntoViewIfNeeded();
    await partnerCell.locator('.sel-face').click(); // a light label until pressed (version 1.4): the press makes the dropdown and opens it
    const select = partnerCell.locator('select');
    await select.evaluate((el) => { el.dataset.mine = '1'; });
    // The focus is on the dropdown, or (where the browser draws the open list inside the page) on a choice inside it.
    const inMine = () => p2.evaluate(() => { const ae = document.activeElement; const own = ae && ae.closest && ae.closest('select'); return Boolean(own && own.dataset.mine); });
    const offered = () => select.locator('option').allTextContents();
    assert.ok(await inMine(), 'the dropdown is in use');
    assert.ok(!(await offered()).includes('Chitwan Branch'), 'the list of partners is not here yet');
    const list2 = answered(p2, '/api/partner-choices');
    choosing.hold.release();
    await list2;
    await p2.waitForTimeout(900);
    assert.ok(await inMine(), 'the dropdown is the same one and still in use');
    assert.deepStrictEqual((await measure(p2)).columns, narrow.columns, 'no column moved under the dropdown');
    // A key while a choice inside the open list has the keys: the choices stay as they are (the one in use is never taken away).
    if (await p2.evaluate(() => document.activeElement.tagName === 'OPTION')) {
      await p2.evaluate(() => { document.activeElement.dataset.inUse = '1'; });
      await p2.keyboard.press('Shift');
      assert.strictEqual(await p2.evaluate(() => { const o = document.querySelector('option[data-in-use]'); return Boolean(o && o.isConnected && document.activeElement === o); }), true, 'the choice in use is still there, with the keys');
      assert.ok(!(await offered()).includes('Chitwan Branch'));
    }
    // Back on the dropdown itself (its list closed), without leaving the cell: it now offers the list that arrived meanwhile.
    await select.focus();
    await select.dispatchEvent('mousedown');
    assert.ok(await inMine(), 'still the same dropdown');
    assert.ok((await offered()).includes('Chitwan Branch'), 'the dropdown offers the list that arrived');
    assert.deepStrictEqual((await measure(p2)).columns, narrow.columns, 'and still no column has moved');
    // The dropdown is left (a press on another cell): now the columns are measured.
    await p2.locator('#body tr:not(.pad-row)').nth(6).locator('td[data-col="FIRST NAME"]').click();
    assert.deepStrictEqual((await atRest(p2)).columns, usual.columns, 'measured once the dropdown is left');
    assert.strictEqual(await p2.locator('.eg-overlay').count(), 0, 'nothing was changed, so nothing is asked');
    await choosing.close();
  });

  await t.test('the scroll position and the cell cursor stay where they are when the columns are measured again', async () => {
    const kept = await opened(OWNER, ['*/api/partner-choices*']);
    const { page } = kept;
    await drawn(page);
    // Down to the middle of the sheet and across, past the two partner columns, with the cursor on a cell right of them.
    await page.evaluate(() => { const wrap = document.querySelector('.table-wrap'); wrap.scrollTop = wrap.scrollHeight / 2; });
    await frames(page);
    const cell = page.locator('#body tr:not(.pad-row)').nth(30).locator('td[data-col="STUDENT ID"]');
    await cell.scrollIntoViewIfNeeded();
    await page.evaluate(() => { const wrap = document.querySelector('.table-wrap'); wrap.scrollLeft += 400; });
    await frames(page);
    await cell.click();
    const where = () => page.evaluate(() => {
      const td = document.querySelector('#body td.active-cell');
      const wrap = document.querySelector('.table-wrap');
      const box = td.getBoundingClientRect();
      return { student: td.parentElement.querySelector('td[data-col="FIRST NAME"]').textContent.trim(), col: td.dataset.col, left: box.left, top: box.top, scrollTop: wrap.scrollTop, scrollLeft: wrap.scrollLeft, focus: document.activeElement === td };
    });
    const before = await where();
    assert.ok(before.scrollTop > 1000 && before.scrollLeft > 400 && before.focus, 'scrolled down and across, the cursor on a cell');
    const list = answered(page, '/api/partner-choices');
    kept.hold.release();
    await list;
    assert.deepStrictEqual((await atRest(page)).columns, usual.columns, 'the columns were measured again');
    const after = await where();
    assert.strictEqual(`${after.student} ${after.col}`, `${before.student} ${before.col}`, 'the cursor is on the same cell');
    assert.ok(after.focus, 'and the keyboard is still on it');
    assert.strictEqual(after.scrollTop, before.scrollTop, 'not scrolled up or down');
    assert.ok(Math.abs(after.left - before.left) <= 2 && Math.abs(after.top - before.top) <= 2, `the cell is where it was on the screen (${before.left}, ${before.top} then ${after.left}, ${after.top})`);
    assert.ok(after.scrollLeft > before.scrollLeft + 100, 'the columns left of it grew, so the sheet moved along under them');
    await kept.close();
  });

  await t.test('a row height that changes after the first drawing is taken again, with the rows kept drawn and the space around them', async () => {
    const tall = await opened(OWNER);
    const { page } = tall;
    await drawn(page);
    const before = await atRest(page);
    assert.deepStrictEqual(before, usual);
    // The rows become taller (as another font or look can make them), and a font arrives: the sheet looks at itself once more.
    // (heavy enough to pass all-students.css's 44px rows, which carry seven ids and !important)
    await page.addStyleTag({ content: ':root:not(#t0):not(#t1):not(#t2):not(#t3):not(#t4):not(#t5):not(#t6):not(#t7) #body tr:not(.pad-row) td { height: 90px !important; }' });
    await page.evaluate(() => document.fonts.dispatchEvent(new Event('loadingdone')));
    const after = await atRest(page);
    assert.ok(after.rowHeight > before.rowHeight * 1.5, `the rows are taller (${before.rowHeight} then ${after.rowHeight})`);
    assert.ok(after.rows < before.rows, `fewer rows are kept drawn (${before.rows} then ${after.rows})`);
    // The space kept under the rows drawn stands for the students below them: it has grown as the rows have.
    const below = (m) => parseFloat(m.pads[1]) / (200 - m.rows);
    assert.ok(Math.abs(below(after) / below(before) - after.rowHeight / before.rowHeight) < 0.02, `the space below is worked out with the new height (${below(before)} then ${below(after)} for each student; rows of ${before.rowHeight} then ${after.rowHeight})`);
    assert.deepStrictEqual(after.columns, usual.columns, 'the widths are as they were');
    await tall.close();
  });
});
