// Version 1.3, the browser side: typed work is never lost or put on the wrong student (the sheet's save after a server restart, Today's
// task updates, the Follow-up note), the Follow-up list has WhatsApp next to Call, removing an event says when it fails, a branch is
// warned like Admin when a stage moves past a missing day, and the cursor boxes are sent only when the cursor moves.
// They start the real server on a spare port with its own empty data folder and drive it in Chromium; where Playwright or its browser
// is not installed (as on a production server) the browser parts skip themselves.
const test = require('node:test');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const { proofFor } = require('./helpers/stage-proof');
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* skipped below */ }
const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('a university page reads its four extra lists together, and the Incentive search waits for a pause', () => {
  const uni = read('student-details/university-page.js');
  const start = uni.slice(uni.indexOf('async function start()'), uni.indexOf('function jumpBar'));
  assert.match(start, /await Promise\.all\(\[[\s\S]*branch-universities[\s\S]*fact-courses[\s\S]*course-watch[\s\S]*apply-through\/find[\s\S]*\]\);/);
  assert.strictEqual((start.match(/await fetch\(/g) || []).length, 4, 'no read is awaited on its own before the next starts');
  const incentive = read('counselor-incentive/index.html');
  assert.ok(!incentive.includes("searchInput.addEventListener('input', render);"));
  assert.ok(incentive.includes("searchInput.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(render, 150); });"));
  const events = read('student-details/events-page.js');
  assert.ok(events.includes("findTimer = setTimeout(() => { find = $('find').value; if (data) draw(); }, 150);"));
});

test('the sheet looks at the cursor when it moves, not every 50 ms, with one cursor request on its way at a time', () => {
  const app = read('student-details/app.js');
  assert.ok(!/setInterval\([^\n]*,\s*50\)/.test(app), 'no 50 ms timer');
  assert.ok(app.includes("if (presenceSending) { presenceAgain = true; return; }"));
  for (const fn of ['function setActiveCell', 'function startEdit', 'function commitEdit', 'function cancelEdit', 'function renderBody()']) {
    const body = app.slice(app.indexOf(fn), app.indexOf('\n  }\n', app.indexOf(fn)));
    assert.ok(body.includes('presenceMoved();'), `${fn} tells the others when the cursor or an edit changes`);
  }
});

test('in the browser: nothing typed is lost or put on the wrong student', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  const dir = tempDir('sr360-v13-');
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

  const admin = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 } });
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.ok((await admin.request.post('/api/login/first-admin', { data: { setupCode: code, username: 'owner', name: 'Owner Test' } })).ok());
  assert.ok((await admin.request.post('/api/login/new-password', { data: { password: 'Strong-Pass-2026' } })).ok());
  const person = async (username, departments) => {
    const made = await admin.request.post('/api/users', { data: { username, name: username + ' Test', email: '', departments } });
    const temp = (await made.json()).temporaryPassword;
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: temp } })).ok());
    assert.ok((await ctx.request.post('/api/login/new-password', { data: { password: 'Team-Strong-2026' } })).ok());
    return ctx;
  };

  await person('asha', ['application']); // a task to the Application Team needs someone in it
  const fiona = await person('fiona', ['followup']);
  const chit = await person('chit', ['chitwan']);

  // Students with names that appear once each, so a row is found by its name wherever the sheet puts it.
  const NAMES = ['Anil', 'Bina', 'Chandra', 'Deepa', 'Ekta', 'Fulmaya'];
  const current = await (await admin.request.get('/api/data')).json();
  const sheet = current.sheets[0];
  sheet.rows = NAMES.map((n, i) => {
    const row = { _id: 'v13-' + n };
    sheet.columns.forEach((c) => { row[c] = ''; });
    // (Version 1.6: Mock Stage needs the application's proof, which proofFor gives.)
    return Object.assign(row, { 'FIRST NAME': n, 'LAST NAME': 'Test', 'APPLICATION STATUS': 'Mock Stage', 'STUDENT SOURCE': i === 5 ? 'Chitwan Branch' : 'Visitor', 'CONTACT NUMBER': `98000001${i}0` }, proofFor('Mock Stage'));
  });
  assert.ok((await admin.request.post('/api/data', { data: { sheets: current.sheets, activeSheetId: current.activeSheetId, baseRevision: current.revision } })).ok());
  const saved = async () => Object.fromEntries((await (await admin.request.get('/api/data')).json()).sheets[0].rows.map((r) => [r._id, r]));
  const open = async (ctx, url) => {
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    await page.goto(url);
    return page;
  };
  const cellOf = async (page, name, col) => {
    const at = await page.$$eval('#headerRow th', (ths, c) => ths.findIndex((th) => th.dataset.col === c), col);
    return page.locator('#body tr:not(.pad-row)', { hasText: name }).first().locator('td').nth(at);
  };

  // Since answer 66 (8 Dec 2026) no cell is typed in on All Students: the stage is what the sheet changes, with its list.
  const chooseStage = async (page, name, value, { confirm = true } = {}) => {
    const cell = await cellOf(page, name, 'APPLICATION STATUS');
    await cell.locator('.sel-face, select').first().click();
    if (await page.evaluate(() => CSS.supports('appearance', 'base-select'))) await cell.locator(`select option[value="${value}"]`).click();
    else await cell.locator('select').selectOption(value);
    if (confirm) { await page.waitForSelector('.eg-box'); await page.click('.eg-ok'); }
  };
  await t.test('a list in use while a refused save is put back on top is left alone, and each change lands on its own student', async () => {
    const page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    // The first save is refused as after a restart; the sheet then fetched to put the change back on top is held until released.
    let refuseOnce = true;
    let hold = false;
    let release;
    const released = new Promise((r) => { release = r; });
    let held;
    const reached = new Promise((r) => { held = r; });
    await page.route('**/api/data', async (route) => {
      const req = route.request();
      if (req.method() === 'POST' && refuseOnce) {
        refuseOnce = false;
        hold = true;
        return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'conflict', revision: 999 }) });
      }
      if (req.method() === 'GET' && hold) { hold = false; held(); await released; }
      return route.continue();
    });
    await chooseStage(page, 'Anil', 'Hold');
    await reached; // the refused save is now fetching the sheet
    const second = await cellOf(page, 'Deepa', 'APPLICATION STATUS');
    await second.locator('.sel-face, select').first().click(); // Deepa's list is open, in use
    await second.locator('select').evaluate((el) => { el.dataset.mine = '1'; });
    release();
    await wait(800);
    assert.strictEqual(await page.evaluate(() => { const s = document.querySelector('select[data-mine]'); return Boolean(s && s.isConnected); }), true, 'the list in use is still there');
    if (await page.evaluate(() => CSS.supports('appearance', 'base-select'))) await second.locator('select option[value="Hold"]').click();
    else await second.locator('select').selectOption('Hold');
    await page.waitForSelector('.eg-box');
    await page.click('.eg-ok');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('All changes saved'), null, { timeout: 15000 });
    await wait(300);
    const rows = await saved();
    assert.strictEqual(rows['v13-Anil']['APPLICATION STATUS'], 'Hold');
    assert.strictEqual(rows['v13-Deepa']['APPLICATION STATUS'], 'Hold');
    assert.deepStrictEqual(Object.values(rows).filter((r) => r['APPLICATION STATUS'] === 'Hold').map((r) => r._id).sort(), ['v13-Anil', 'v13-Deepa'], 'no other student was moved');
    assert.ok(await page.isHidden('#conflictBanner'), 'no "Not saved" banner');
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  });

  await t.test('an update written on a task but not posted comes back when the task is drawn again, and goes once posted', async () => {
    const given = await admin.request.post('/api/cards/v13-Bina/tasks', { data: { team: 'application', text: 'Ask for the bank letter', tag: 'other' } });
    assert.ok(given.ok(), await given.text());
    const task = (await (await admin.request.get('/api/tasks')).json()).tasks.find((x) => x.text === 'Ask for the bank letter');
    const page = await open(admin, '/today');
    await page.waitForFunction(() => window.Portal && window.Portal.taskThread);
    // What Today does every minute: the task's box is made again from the task.
    const draw = (id) => page.evaluate(({ task, id }) => {
      document.querySelectorAll('.v13-thread').forEach((x) => x.remove());
      const box = window.Portal.taskThread(task, { rowId: task.studentId, me: 'Owner Test', canWrite: true, always: true });
      box.classList.add('v13-thread'); box.id = id;
      document.body.append(box);
    }, { task, id });
    await draw('first');
    await page.fill('#first textarea.tk-input', 'Half written, not posted');
    await draw('second');
    assert.strictEqual(await page.inputValue('#second textarea.tk-input'), 'Half written, not posted', 'the words are back');
    assert.ok(await page.isEnabled('#second .tk-send'), 'and can be posted');
    await page.click('#second .tk-send');
    await page.waitForFunction(() => !document.querySelector('#second textarea.tk-input').value);
    await draw('third');
    assert.strictEqual(await page.inputValue('#third textarea.tk-input'), '', 'a posted update is not offered again');
    const card = (await (await admin.request.get('/api/tasks')).json()).tasks.find((x) => x.id === task.id);
    assert.ok((card.comments || []).some((c) => c.text === 'Half written, not posted'), 'it was posted');
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  });

  await t.test('Follow-up: a note being written survives a search, comes back after one hid it, and WhatsApp sits next to Call', async () => {
    for (const [first, phone] of [['Gopal', '9800000201'], ['Hira', '9800000202']]) {
      const made = await admin.request.post('/api/students/new', { data: { stage: 'Inquiry', fields: { 'FIRST NAME': first, 'LAST NAME': 'Lead', 'CONTACT NUMBER': phone, 'STUDENT SOURCE': 'Visitor' } } });
      assert.ok(made.ok(), await made.text());
    }
    const page = await open(fiona, '/students');
    const row = (name) => page.locator('.fu-item', { hasText: name }).first();
    await row('Gopal').waitFor();
    await row('Gopal').locator('button', { hasText: 'Add Note' }).click();
    await page.fill('.fu-strip textarea', 'Will call back after the exams');
    await page.fill('#find', 'Gopal');
    await wait(400);
    assert.strictEqual(await page.inputValue('.fu-strip textarea'), 'Will call back after the exams', 'a search that still shows the row keeps the note open');
    await page.fill('#find', 'Hira');
    await wait(400);
    assert.strictEqual(await page.locator('.fu-strip').count(), 0, 'a search that hides the row closes its note line');
    await page.fill('#find', '');
    await wait(400);
    await row('Gopal').locator('button', { hasText: 'Add Note' }).click();
    assert.strictEqual(await page.inputValue('.fu-strip textarea'), 'Will call back after the exams', 'opened again, the words are still there');
    // The view buttons do the same: the All view has no note lines, and coming back gives the words again.
    await page.locator('#views button', { hasText: 'All' }).click();
    assert.strictEqual(await page.locator('.fu-strip').count(), 0);
    await page.locator('#views button', { hasText: 'Follow Up Pending' }).click();
    await row('Gopal').locator('button', { hasText: 'Add Note' }).click();
    assert.strictEqual(await page.inputValue('.fu-strip textarea'), 'Will call back after the exams');
    // WhatsApp next to Call, with the number cleaned as on the student card (a Nepal mobile gets 977).
    const who = row('Gopal').locator('.fu-who');
    assert.strictEqual(await who.locator('a[href^="tel:"]').getAttribute('href'), 'tel:9800000201');
    assert.strictEqual(await who.locator('a', { hasText: 'WhatsApp' }).getAttribute('href'), 'https://wa.me/9779800000201');
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  });

  await t.test('Events: a remove that fails says so and leaves the window open; the search waits for a pause', async () => {
    const made = await admin.request.post('/api/planning/events', { data: { name: 'Pokhara Fair', channel: 'Another venue (hall or hotel)', date: '2026-10-01', cost: '50000' } });
    assert.ok(made.ok(), await made.text());
    const page = await open(admin, '/events');
    await page.waitForSelector('#intake option[value="all"]', { state: 'attached' });
    await page.selectOption('#intake', 'all');
    await page.locator('#list >> text=Pokhara Fair').first().click();
    await page.locator('#eventView button', { hasText: 'Edit' }).click();
    await page.waitForSelector('dialog.p-dialog[open]');
    let fail = true;
    await page.route('**/api/planning/events/*/delete', (route) => (fail
      ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'The disk is full.' }) })
      : route.continue()));
    const remove = page.locator('dialog.p-dialog[open] button', { hasText: 'Remove' });
    await remove.click();
    await page.click('.ui-dialog .ui-ok');
    await page.waitForSelector('.ui-toast.error');
    assert.match(await page.textContent('.ui-toast.error'), /not removed: The disk is full/);
    assert.ok(await page.isVisible('dialog.p-dialog[open]'), 'the window is still open');
    assert.ok(await remove.isEnabled(), 'and Remove can be pressed again');
    fail = false;
    await remove.click();
    await page.click('.ui-dialog .ui-ok');
    await page.waitForSelector('dialog.p-dialog[open]', { state: 'detached' });
    const left = (await (await admin.request.get('/api/activities')).json()).activities.filter((x) => x.name === 'Pokhara Fair');
    assert.strictEqual(left.length, 0, 'removed the second time');
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  });

  await t.test('the student card: its Close button and Escape ask first when something on the card is not saved', async () => {
    const page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    await (await cellOf(page, 'Chandra', 'FIRST NAME')).dblclick();
    await page.waitForSelector('.p-drawer iframe');
    const frame = page.frameLocator('.p-drawer iframe');
    await frame.locator('.nc-hero h1').waitFor();
    assert.strictEqual(await page.locator('.p-drawer-nav').count(), 0, 'no Previous / Next bar');
    // As with a form open on the card (Edit profile, a detail being typed).
    const card = page.frames().find((f) => /\/student\?embed=1/.test(f.url()));
    await card.evaluate(() => { window.sr360CardBusy = () => true; });
    await card.evaluate(() => document.getElementById('closeEmbed').click()); // the button the card shows at its top
    await page.waitForSelector('.ui-dialog[open]');
    assert.match(await page.textContent('.ui-dialog[open]'), /not saved/);
    await page.locator('.ui-dialog[open] button', { hasText: 'Stay' }).click();
    await page.waitForSelector('.ui-dialog[open]', { state: 'detached' });
    assert.strictEqual(await page.locator('.p-drawer').count(), 1, 'Stay keeps the card open');
    await page.locator('body').press('Escape');
    await page.waitForSelector('.ui-dialog[open]');
    await page.click('.ui-dialog[open] .ui-ok');
    await page.waitForSelector('.p-drawer', { state: 'detached' });
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  });

  await t.test('the cursor boxes: sent when the cursor moves, not twenty times a second, and the others still see them', async () => {
    const mine = await open(admin, '/students');
    const theirs = await open(admin, '/students');
    await mine.waitForSelector('#body tr:not(.pad-row)');
    await theirs.waitForSelector('#body tr:not(.pad-row)');
    const sent = [];
    mine.on('request', (r) => { if (r.url().endsWith('/api/presence') && r.method() === 'POST') sent.push(JSON.parse(r.postData() || '{}')); });
    await (await cellOf(mine, 'Ekta', 'FIRST NAME')).click({ modifiers: ['Control'] }); // the cursor only (a plain click opens the card, answer 66)
    const box = await cellOf(theirs, 'Ekta', 'FIRST NAME');
    await theirs.waitForFunction((td) => td.classList.contains('peer-cell'), await box.elementHandle(), { timeout: 8000 });
    assert.ok(sent.some((x) => x.rowId === 'v13-Ekta' && x.col === 'FIRST NAME'), 'the move was sent');
    // Standing still: nothing more than the 5-second check (at most one in two seconds).
    const before = sent.length;
    await wait(2000);
    assert.ok(sent.length - before <= 1, `sent ${sent.length - before} times while the cursor stood still`);
    // (No cell is typed in on All Students since answer 66, so no box says "editing" there: Enter opens the student card.)
    assert.deepStrictEqual(mine.errors, []);
    await mine.close();
    await theirs.close();
  });

<<<<<<< HEAD
  await t.test('a branch moving its own student to CAS Stage without the payment day is stopped (answer 77), and no day is written', async () => {
=======
  // Answer 76 (the owner, 10 Dec 2026): the move to CAS Stage asks for the Payment Date (it was a warning only before), for every
  // account, a branch on its own student too. Nothing is written.
  await t.test('a branch moving its own student to CAS Stage without the payment day is stopped (answer 76), and no day is written', async () => {
>>>>>>> origin/claude/a-review6
    const page = await open(chit, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    const cell = await cellOf(page, 'Fulmaya', 'APPLICATION STATUS');
    await cell.locator('.sel-face').click(); // the cell is a light label until pressed (version 1.4); the press makes the dropdown
    const select = cell.locator('select.status-select');
    await select.waitFor();
    await page.keyboard.press('Escape'); // close the list; the dropdown stays
    await select.selectOption('CAS Stage');
    await page.waitForSelector('.ui-dialog[open]');
<<<<<<< HEAD
    assert.match(await page.textContent('.ui-dialog[open] h2'), /can't move yet/);
    assert.match(await page.textContent('.ui-dialog[open]'), /Payment Date/);
    await page.click('.ui-dialog[open] .ui-ok');
    await page.waitForSelector('.ui-dialog[open]', { state: 'detached' });
    assert.strictEqual(await select.inputValue(), 'Mock Stage', 'the stage stays as it was');
    await wait(1000);
    const row = (await saved())['v13-Fulmaya'];
    assert.strictEqual(row['APPLICATION STATUS'], 'Mock Stage', 'no move is saved');
    for (const c of ['PAYMENT DATE', 'CAS REQUESTED DATE', 'CAS RECEIVED DATE', 'VISA LODGE DATE', 'VISA RECEIVED DATE']) assert.strictEqual(row[c] || '', '', `${c} is not filled in`);
=======
    assert.match(await page.textContent('.ui-dialog[open]'), /can't go to CAS Stage yet\. Please fill these first:[\s\S]*Payment Date/);
    await page.click('.ui-dialog[open] .ui-ok');
    await page.waitForSelector('.ui-dialog[open]', { state: 'detached' });
    assert.strictEqual(await select.inputValue(), 'Mock Stage', 'the stage stays as it was');
    await wait(800);
    const row = (await saved())['v13-Fulmaya'];
    assert.strictEqual(row['APPLICATION STATUS'], 'Mock Stage', 'nothing is moved');
    for (const c of ['PAYMENT DATE', 'CAS REQUESTED DATE', 'CAS RECEIVED DATE', 'VISA LODGE DATE', 'VISA RECEIVED DATE']) assert.strictEqual(row[c] || '', '', `${c} is not filled in by the move`);
>>>>>>> origin/claude/a-review6
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  });
});
