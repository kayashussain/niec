// Browser tests of the screens people actually use: log in, edit, delete with a confirmation, search, team rules.
// They start the real Student Details server on a spare port with its own empty data folder, and drive it in
// Chromium. Where Playwright (or its browser) isn't installed, as on a production server, they skip themselves,
// so `npm test` in deploy.sh is not held up.
const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const { proofFor } = require('./helpers/stage-proof');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }
let axeSource = null; // the accessibility checker, if installed (npm i -D axe-core)
try { axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { /* the accessibility check skips itself */ }

const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('screens: log in, edit, delete, search, team rules, Universities', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  const dir = tempDir('niec-ui-');
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'),
    env: { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(dir, 'incentive'), INCENTIVE_PASSWORD: 'Test Gate Pass 1' }, stdio: 'ignore',
  });
  t.after(async () => { server.kill(); await browser.close(); });
  const base = `http://127.0.0.1:${port}`;
  const incentiveBase = base + '/incentive'; // inside the same app, behind Admin and the Incentive password
  // Up to 60 seconds for the server to start (15 was sometimes not enough with the whole suite running at once).
  let serverUp = false;
  for (let i = 0; i < 240 && !serverUp; i += 1) { try { serverUp = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!serverUp) await wait(250); }
  assert.ok(serverUp, 'the test server started');

  // ---- an Admin, a team member and some students, made through the same API the login page uses ----
  const admin = await browser.newContext({ baseURL: base });
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.ok((await admin.request.post('/api/login/first-admin', { data: { setupCode: code, username: 'owner', name: 'Owner Test' } })).ok());
  assert.ok((await admin.request.post('/api/login/new-password', { data: { password: 'Strong-Pass-2026' } })).ok());
  const current = await (await admin.request.get('/api/data')).json();
  const sheet = current.sheets[0];
  sheet.rows = Array.from({ length: 12 }, (_, i) => {
    const row = { _id: 'row-ui' + i };
    sheet.columns.forEach((c) => { row[c] = ''; });
    Object.assign(row, { 'FIRST NAME': 'Student' + i, 'LAST NAME': 'Test', 'APPLICATION STATUS': i === 11 ? 'Visa Issued' : i < 4 ? 'Application Stage' : 'Mock Stage', 'STUDENT SOURCE': 'Visitor', 'GROSS FEE': '16000', ...(i === 11 ? { 'VISA RECEIVED DATE': '2026-09-20' } : {}) }); // version 1.1: Incentive counts the visa date
    // The university, course, application day and offer are needed to leave Application Stage (the owner, 18 Nov 2026).
    if (i < 4) Object.assign(row, { 'UNIVERSITY NAME': 'Test University', 'COURSE NAME': 'BSc Test', 'APPLICATION SUBMISSION DATE': '2026-09-01', 'OFFER RECEIVED DATE': '2026-10-01' });
    // Version 1.6: every save checks a stage's proof, Admin's too, so the later students have theirs.
    else Object.assign(row, proofFor(row['APPLICATION STATUS'], row));
    return row;
  });
  assert.ok((await admin.request.post('/api/data', { data: { sheets: current.sheets, activeSheetId: current.activeSheetId, baseRevision: current.revision } })).ok());
  const made = await admin.request.post('/api/users', { data: { username: 'asha', name: 'Asha Team', email: '', departments: ['application'] } });
  const temp = (await made.json()).temporaryPassword;
  const team = await browser.newContext({ baseURL: base });
  assert.ok((await team.request.post('/api/login', { data: { username: 'asha', password: temp } })).ok());
  assert.ok((await team.request.post('/api/login/new-password', { data: { password: 'Team-Strong-2026' } })).ok());
  const rowCount = async () => (await (await admin.request.get('/api/data')).json()).sheets[0].rows.length;
  const open = async (ctx, url) => {
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
    await page.goto(url);
    return page;
  };

  await t.test('the login page shows or hides the password and explains a wrong one', async () => {
    const page = await (await browser.newContext({ baseURL: base })).newPage();
    await page.goto('/login');
    await page.fill('#username', 'owner');
    await page.fill('#password', 'not-the-password');
    await page.click('.pw-toggle');
    assert.strictEqual(await page.getAttribute('#password', 'type'), 'text');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#error:not([hidden])');
    assert.match(await page.textContent('#error'), /Wrong username or password/);
    await page.close();
  });

  await t.test('Student Details lists students and has no script errors', async () => {
    const page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    assert.match(await page.textContent('#rowCount'), /^12 of 12 rows/);
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  });

  await t.test('Incentive asks for its password every time: after visiting Student Details, and after a reload', async () => {
    const pass = 'Test Gate Pass 1';
    assert.ok((await admin.request.post(incentiveBase + '/api/unlock', { data: { password: pass } })).ok());
    const page = await open(admin, incentiveBase + '/');
    await page.waitForSelector('#rows tr');
    await page.goto('/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    await page.goto(incentiveBase + '/');
    await page.waitForSelector('#pw', { timeout: 10000 }); // back to Incentive after Student Details: asked again
    assert.strictEqual(await page.locator('#rows').count(), 0, 'no figures before the password');
    await page.fill('#pw', pass);
    await page.click('#go');
    await page.waitForSelector('#rows tr');
    await page.reload();
    await page.waitForSelector('#pw', { timeout: 10000 }); // a reload asks again too
    await page.close();
  });

  await t.test('a date cell looks the same before it is touched, while the mouse is over it and after it is clicked', async () => {
    const page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    const col = await page.$$eval('#headerRow th', (ths) => ths.findIndex((th) => th.dataset.col === 'CAS REQUESTED DATE'));
    const td = page.locator('#body tr:not(.pad-row)').first().locator('td').nth(col);
    const look = () => td.evaluate((el) => ({ icon: getComputedStyle(el).backgroundImage.startsWith('url('), height: Math.round(el.getBoundingClientRect().height), padding: getComputedStyle(el).padding }));
    const before = await look();
    assert.ok(before.icon, 'a date cell shows its calendar icon');
    await page.mouse.move(5, 5);
    await td.hover();
    assert.deepStrictEqual(await look(), before, 'hovering the row changes nothing about the cell');
    await td.click({ position: { x: 20, y: 10 } });
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    assert.deepStrictEqual(await look(), before, 'clicking the cell by mistake changes nothing about how it looks');
    assert.deepStrictEqual(await page.evaluate(() => (window.__rowsChanged || 0)), 0);
    // An empty date box (Language Test with no date) is one line with its calendar icon: the "nothing here yet" look of the
    // empty panels (a round badge, big padding) must never be drawn inside it.
    const box = await page.locator('#body td.lang-test').first().evaluate((cell) => {
      // Drawn the way the sheet draws a Language Test date that is still empty: the words, with the date box lying over them.
      const wrap = document.createElement('span'); wrap.className = 'lt-date';
      const face = document.createElement('span'); face.className = 'lt-date-face empty'; face.textContent = 'Choose the date';
      const el = document.createElement('input'); el.type = 'date'; el.className = 'date-input empty';
      wrap.append(face, el); cell.append(wrap);
      const out = { height: Math.round(wrap.getBoundingClientRect().height), badge: getComputedStyle(el, '::before').content, padding: getComputedStyle(el).paddingTop };
      wrap.remove();
      return out;
    });
    assert.ok(box.height <= 46 && box.badge === 'none' && box.padding === '0px', `an empty date box is one plain line, got ${JSON.stringify(box)}`);
    await page.close();
  });

  await t.test('the sheet starts at Application Status: Remarks and Student Source are on the student card, and the Dashboard still counts the source', async () => {
    const fresh = await (await admin.request.get('/api/data')).json();
    fresh.sheets[0].rows[1]['STUDENT SOURCE'] = 'Language Classes';
    assert.ok((await admin.request.post('/api/data', { data: { sheets: fresh.sheets, activeSheetId: fresh.activeSheetId, baseRevision: fresh.revision } })).ok());
    const page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    const heads = await page.$$eval('#headerRow th', (ths) => ths.map((th) => th.dataset.col || ''));
    assert.strictEqual(heads[1], 'APPLICATION STATUS', 'the first column after S.N is Application Status');
    assert.ok(!heads.includes('REMARKS') && !heads.includes('STUDENT SOURCE'), 'Remarks and Student Source are not on the sheet');
    await page.close();
    const dash = await (await admin.request.get('/api/dashboard')).json();
    assert.ok(JSON.stringify(dash).includes('Language Classes'), 'the Dashboard counts students whose source is Language Classes');
  });

  await t.test('a double-click on a student name or row number opens that student card; there is no Open button', async () => {
    const page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    const nameIdx = await page.$$eval('#headerRow th', (ths) => ths.findIndex((th) => th.dataset.col === 'FIRST NAME'));
    await page.locator('#body tr:not(.pad-row)').first().locator('td').nth(nameIdx).dblclick();
    await page.waitForSelector('.p-drawer iframe');
    const frame = page.frameLocator('.p-drawer iframe');
    await frame.locator('.nc-hero h1').waitFor();
    assert.match(await frame.locator('.nc-hero h1').textContent(), /Student/);
    // Version 1.6, task J (the owner, 4 Dec 2026, answer 34): the card is in six tabs and always opens on Profile; the profile is a
    // table with one Edit profile button, and the Timeline is a table that shows every event (under every tab).
    assert.deepStrictEqual(await frame.locator('.nc-tabs [role=tab]').evaluateAll((bs) => bs.map((b) => b.id.replace('sc-tab-', ''))), ['profile', 'application', 'mock', 'payment', 'cas', 'visa']);
    assert.strictEqual(await frame.locator('#sc-tab-profile').getAttribute('aria-selected'), 'true', 'opens on Profile');
    await frame.locator('.lg-timeline').waitFor();
    assert.strictEqual(await frame.getByRole('button', { name: 'Edit profile' }).count(), 1, 'one Edit profile for every detail');
    assert.strictEqual(await frame.locator('.sc-row-pen, .sc-name.is-editable').count(), 0, 'no pencil on each line, the name is changed in Edit profile');
    assert.strictEqual(await frame.locator('.sc-tl-all').count(), 0, 'no Show all: the Timeline is never cut short');
    assert.strictEqual(await frame.getByRole('button', { name: 'Send a message' }).count(), 0, 'no Send a message button: Call, WhatsApp and Email are under the name')
    assert.strictEqual(await frame.getByRole('button', { name: 'Copy number' }).count(), 0, 'no Copy number (the owner, 17 Nov 2026)');
    // The card never opens a window asking where the student came from or for missing details (the owner, 20 Nov 2026). The source is
    // rows of the Profile, changed in Edit profile, not a card of its own; under it Application details and Mock interviews (the
    // owner, 22 Nov 2026).
    await frame.locator('.lg-profile .nc-k', { hasText: 'Student source' }).waitFor();
    assert.strictEqual(await frame.locator('.lg-source').count(), 0, 'no Student source card of its own');
    // The applications and their details on the Application tab, the mock interviews on the Mock tab.
    // (A click event, not a pointer at a place: the page around the drawer is drawn at 80%, and Playwright measures a place inside the
    // drawer's frame without that zoom; a person's click lands on the tab, checked by hand on the demo.)
    await frame.locator('#sc-tab-application').dispatchEvent('click');
    await frame.locator('.lg-apps').waitFor();
    await frame.locator('.lg-appdetails').waitFor();
    await frame.locator('#sc-tab-mock').dispatchEvent('click');
    await frame.locator('.lg-mocks').waitFor();
    // Version 1.6, task J, fix round 1 (finding 11): a real pointer click at the place a person clicks. The page around the drawer is
    // drawn smaller (80%), so the place is worked out from the frame's own place on the screen and its scale (its width on the screen
    // over its width inside), not from Playwright's measure inside the frame.
    const realClick = async (id) => {
      const box = await page.locator('.p-drawer iframe').boundingBox();
      const inside = await frame.locator(`#${id}`).evaluate((b) => { const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: document.documentElement.clientWidth }; });
      const scale = box.width / inside.w;
      await page.mouse.click(box.x + inside.x * scale, box.y + inside.y * scale);
    };
    for (const tab of ['application', 'payment', 'profile']) {
      await realClick(`sc-tab-${tab}`);
      await page.waitForTimeout(150);
      assert.strictEqual(await frame.locator(`#sc-tab-${tab}`).getAttribute('aria-selected'), 'true', `a pointer click opens the ${tab} tab`);
    }
    await page.waitForTimeout(500);
    assert.strictEqual(await frame.locator('dialog.p-dialog').count(), 0, 'no pop-up when the card opens');
    assert.strictEqual(await frame.locator('.sc-main .sc-source').count(), 0, 'the source is not repeated beside the work');
    // Click the card's top corner (a big, safe target: the page's zoom can shift a click on a thin line a few pixels).
    await frame.locator('.nc-hero .nc-name').click({ position: { x: 6, y: 6 } });
    // The keyboard is in the card now: typing must not reach the cell of the sheet hidden behind it.
    assert.strictEqual(await page.evaluate(() => document.activeElement && document.activeElement.tagName), 'IFRAME');
    await page.keyboard.type('x');
    await page.waitForTimeout(300);
    assert.strictEqual(await page.locator('.eg-overlay').count(), 0, 'no "Make this change?" question for the sheet underneath');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.p-drawer'));
    assert.strictEqual(await page.locator('#openCard, .row-open').count(), 0, 'no Open card button on top or in a row');
    await page.locator('#body tr:not(.pad-row)').nth(1).locator('td.col-idx').dblclick();
    await page.waitForSelector('.p-drawer iframe');
    await page.close();
  });

  await t.test('columns fit what is in them: a very long email is shown in full, and nothing else in the first rows is cut off', async () => {
    const fresh = await (await admin.request.get('/api/data')).json();
    fresh.sheets[0].rows[0].EMAIL = 'a.very.long.student.email.address.for.testing@gmail.com';
    assert.ok((await admin.request.post('/api/data', { data: { sheets: fresh.sheets, activeSheetId: fresh.activeSheetId, baseRevision: fresh.revision } })).ok());
    const page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    const cut = await page.$$eval('#body tr:not(.pad-row) td.text', (cells) => cells.filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent));
    assert.deepStrictEqual(cut, [], 'no text is cut off');
    await page.close();
  });

  await t.test('a search with no match shows a friendly note, and clearing it brings the students back', async () => {
    const page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    await page.fill('#search', 'zzzzzz');
    await page.waitForSelector('#sheetEmpty:not([hidden])');
    // One button clears it: the bar's Clear all filters (the empty note does not repeat it).
    assert.ok(await page.isHidden('#clearFilters'));
    await page.click('#clearAllFilters');
    await page.waitForSelector('#sheetEmpty', { state: 'hidden' });
    assert.match(await page.textContent('#rowCount'), /^12 of 12/);
    await page.close();
  });

  await t.test('deleting a student asks first, Cancel keeps them, Delete removes them', async () => {
    const page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    await page.click('#body tr:nth-child(3) td.col-idx');
    await page.click('#delRow');
    await page.waitForSelector('dialog.ui-dialog[open]');
    assert.match(await page.textContent('.ui-dialog h2'), /Delete this student/);
    await page.click('.ui-dialog button:has-text("Cancel")');
    await wait(500);
    assert.strictEqual(await rowCount(), 12, 'cancelled: nothing deleted');
    await page.click('#delRow');
    await page.waitForSelector('dialog.ui-dialog[open]');
    await page.click('.ui-dialog .ui-ok');
    // The box closes a moment before the change is made, so wait for the server to have it (not just for "saved").
    for (let i = 0; i < 50 && (await rowCount()) !== 11; i += 1) await wait(200);
    assert.strictEqual(await rowCount(), 11, 'confirmed: one student removed');
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  });

  await t.test('an edit is confirmed, saved and still there after a reload', async () => {
    const page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    const nameCol = await page.$$eval('#headerRow th', (ths) => ths.findIndex((th) => th.dataset.col === 'LAST NAME'));
    await page.locator('#body tr:not(.pad-row)').nth(1).locator('td').nth(nameCol).click();
    await page.keyboard.type('Bank statement is missing');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.eg-box');
    await page.click('.eg-ok');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('All changes saved'), null, { timeout: 10000 });
    await page.reload();
    await page.waitForSelector('#body tr:not(.pad-row)');
    assert.strictEqual(await page.locator('#body tr:not(.pad-row)').nth(1).locator('td').nth(nameCol).textContent(), 'Bank statement is missing');
    await page.close();
  });

  await t.test('if the login runs out with unsaved changes, the page stays and saves once the login is back', async () => {
    const page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    let loginEnded = true;
    await page.route('**/api/data', (route) => (route.request().method() === 'POST' && loginEnded
      ? route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Please log in again.' }) })
      : route.continue()));
    const nameCol = await page.$$eval('#headerRow th', (ths) => ths.findIndex((th) => th.dataset.col === 'FIRST NAME'));
    await page.locator('#body tr:not(.pad-row)').nth(3).locator('td').nth(nameCol).click();
    await page.keyboard.type('Typed while the login had ended');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.eg-box');
    await page.click('.eg-ok');
    await page.waitForFunction(() => /login ended/i.test(document.querySelector('#status').textContent), null, { timeout: 10000 });
    assert.match(new URL(page.url()).pathname, /\/students/, 'not sent to the login page');
    assert.ok(await page.isVisible('.ui-toast.error'), 'the person is told what to do');
    loginEnded = false; // logged in again in another tab
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('All changes saved'), null, { timeout: 15000 });
    const saved = await (await admin.request.get('/api/data')).json();
    assert.ok(saved.sheets[0].rows.some((r) => r['FIRST NAME'] === 'Typed while the login had ended'), 'the change was kept and saved');
    await page.close();
  });

  await t.test('when the server no longer knows the page\'s version, the change is put back on top and saved, not lost', async () => {
    const page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    // The first save is answered as after a restart that forgot the page's version (the owner, 28 Nov 2026: no typed work lost).
    let refuseOnce = true;
    await page.route('**/api/data', (route) => {
      if (route.request().method() === 'POST' && refuseOnce) {
        refuseOnce = false;
        return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'conflict', revision: 999 }) });
      }
      return route.continue();
    });
    const nameCol = await page.$$eval('#headerRow th', (ths) => ths.findIndex((th) => th.dataset.col === 'FIRST NAME'));
    await page.locator('#body tr:not(.pad-row)').nth(4).locator('td').nth(nameCol).click();
    await page.keyboard.type('Typed before a restart');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.eg-box');
    await page.click('.eg-ok');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('All changes saved'), null, { timeout: 15000 });
    assert.ok(!refuseOnce, 'the first save was refused');
    assert.ok(await page.isHidden('#conflictBanner'), 'no "Not saved" banner');
    const saved = await (await admin.request.get('/api/data')).json();
    assert.ok(saved.sheets[0].rows.some((r) => r['FIRST NAME'] === 'Typed before a restart'), 'the change was put back and saved');
    await page.close();
  });

  // The Application Team's All Students lists every student (the owner, 29 Nov 2026); only its own stage's can be moved on.
  await t.test('the Application Team sees every student, moves on only its own, and is asked first', async () => {
    const page = await open(team, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    const shown = await page.textContent('#rowCount');
    const all = Number((/^(\d+) of \1 rows/.exec(shown) || [])[1]);
    assert.ok(all > 4, 'every student is listed, not only the 3 or 4 at Application Stage: ' + shown);
    // A dropdown cell is a light label (its "face") until it is pressed (version 1.4, speed): the press makes the real dropdown.
    // Its own stage's students (Application Stage) move on; since 7 Dec 2026 another stage's offer Withdrawn only (the reason window).
    const LIVE = '#body tr:not(.pad-row) td[data-col="APPLICATION STATUS"] > .sel-face:not([aria-disabled="true"])';
    const OWN = () => [...document.querySelectorAll('#body tr:not(.pad-row) td[data-col="APPLICATION STATUS"] > .sel-face:not([aria-disabled="true"])')].filter((f) => f.textContent.trim() === 'Application Stage').length;
    const mine = () => page.locator(LIVE, { hasText: /^Application Stage$/ });
    const open1 = await page.evaluate(OWN);
    assert.ok(open1 >= 1, 'its Application Stage students can be moved on');
    assert.ok(await page.locator('#body tr:not(.pad-row) td[data-col="APPLICATION STATUS"] > .sel-face[aria-disabled="true"]').count() + await page.locator(LIVE).count() > open1, 'other stages are listed');
    assert.strictEqual(await page.locator('#body td:not(.lang-test) > select').count(), 0, 'no real dropdown is made before a cell is pressed');
    { // another stage's student: Withdrawn and nothing else
      const other = page.locator(LIVE).filter({ hasNotText: /^(Application Stage|Withdrawn)$/ }).first();
      if (await other.count()) {
        const stage = (await other.textContent()).trim();
        await other.click();
        const sel = page.locator('#body td[data-col="APPLICATION STATUS"] > select.status-select');
        await sel.waitFor();
        assert.deepStrictEqual(await sel.evaluate((s) => [...s.options].map((o) => o.value).filter(Boolean)), [stage, 'Withdrawn'], 'another stage offers Withdrawn only');
        await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
        await page.reload(); await page.waitForSelector('#body tr:not(.pad-row)');
      }
    }
    await mine().first().click();
    const select = page.locator('#body td[data-col="APPLICATION STATUS"] > select.status-select');
    await select.waitFor();
    assert.ok(await select.evaluate((s) => s === document.activeElement || s.contains(document.activeElement)), 'the press puts the keyboard in the dropdown');
    assert.ok(await select.evaluate((s) => s.options.length > 2), 'with its whole list of choices');
    await page.keyboard.press('Escape'); // close the list; the dropdown stays
    await select.selectOption('Mock Stage');
    await page.waitForSelector('dialog.ui-dialog[open]');
    assert.match(await page.textContent('.ui-dialog h2'), /Move this student on/);
    await page.click('.ui-dialog .ui-ok');
    await page.waitForFunction(([n, own]) => (0, eval)(own)() === n - 1, [open1, `(${OWN})`], { timeout: 10000 });
    assert.match(await page.textContent('#rowCount'), new RegExp(`^${all} of ${all} rows`), 'the moved student stays on the list, now view only');
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  });

  // Version 1.4 (speed): a dropdown cell of All Students is a light label until it is pressed or opened from the keyboard.
  await t.test('Admin: a dropdown cell is a label until used; the keyboard opens it; a locked one stays an ordinary cell', async () => {
    const page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row) .sel-face');
    const reals = () => page.locator('#body td:not(.lang-test) > select').count();
    assert.strictEqual(await reals(), 0, 'no real dropdown before a cell is used');
    // the label says what the dropdown would: the saved value, or "Select" for an empty one
    const said = await page.$$eval('#body tr:not(.pad-row) td[data-col="APPLICATION STATUS"] > .sel-face', (list) => list.map((f) => [f.textContent, f.classList.contains('sel-empty')]));
    assert.ok(said.length >= 1 && said.every(([text, empty]) => (empty ? text === 'Select' : text.length > 0)));
    // keyboard: the cell cursor on a dropdown cell, then Enter
    const first = page.locator('#body tr:not(.pad-row) td[data-col="FIRST NAME"]').first();
    await first.click();
    const at = await page.$$eval('#headerRow th[data-col]', (ths) => [ths.findIndex((th) => th.dataset.col === 'FIRST NAME'), ths.findIndex((th) => th.dataset.col === 'APPLICATION STATUS')]);
    for (let i = 0; i < Math.abs(at[0] - at[1]); i += 1) await page.keyboard.press(at[1] < at[0] ? 'ArrowLeft' : 'ArrowRight');
    assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.col), 'APPLICATION STATUS', 'the cell cursor is on the dropdown cell');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#body td[data-col="APPLICATION STATUS"] > select.status-select');
    assert.strictEqual(await reals(), 1, 'only the cell that was opened has a real dropdown');
    const select = page.locator('#body td[data-col="APPLICATION STATUS"] > select.status-select');
    assert.ok(await select.evaluate((s) => s.options.length > 2 && (s === document.activeElement || s.contains(document.activeElement))), 'its list is filled and has the keyboard');
    await page.keyboard.press('Escape'); // closes the list
    await page.keyboard.press('Escape'); // back to the cell
    assert.strictEqual(await page.evaluate(() => document.activeElement.tagName), 'TD', 'Escape gives the keyboard back to the cell');
    assert.deepStrictEqual(page.errors, []);
    await page.close();
    // a locked label lets the press through to the cell: the Application Team's press on another stage's student selects the cell, no dropdown
    const page2 = await open(team, '/students');
    await page2.waitForSelector('#body tr:not(.pad-row) .sel-face[aria-disabled="true"]');
    await page2.locator('#body tr:not(.pad-row) td > .sel-face[aria-disabled="true"]').first().click({ force: true }); // (another stage's Status offers Withdrawn since 7 Dec 2026: its other dropdowns stay locked)
    assert.strictEqual(await page2.locator('#body td:not(.lang-test) > select').count(), 0, 'a locked cell makes no dropdown');
    assert.deepStrictEqual(page2.errors, []);
    await page2.close();
  });

  await t.test('Universities finds a course; a page is read only, nobody changes the dates', async () => {
    const page = await open(admin, '/universities');
    // Version 1.6 (the owner, 4 Dec 2026): first "Which intake are you looking for?", the suggested intake marked; one press chooses it.
    await page.waitForSelector('.ic-ask .ic-tile.is-pick');
    assert.strictEqual(await page.locator('.ic-tile').count(), 3, 'January, April/May and September');
    assert.strictEqual(await page.locator('.uni-card').count(), 0, 'no list before the intake is chosen');
    const chosen = await page.locator('.ic-tile.is-pick .ic-tile-name').textContent();
    await page.locator('.ic-tile.is-pick').click();
    await page.waitForSelector('.uni-card:not(.skeleton)');
    assert.match(page.url(), /[?&]intake=\d{4}-\d{2}/, 'the intake is in the address');
    assert.strictEqual(await page.textContent('#usIntakeBar .ic-bar-words b'), chosen, 'the page top names the intake');
    assert.strictEqual(await page.locator('#addForm').count(), 0, 'no university is added by hand');
    await page.fill('#search', 'cyber security');
    // A board: every matching course of every university as compact rows, each with Share and Shortlist side by side, without opening
    // the university (the owner, 17 Nov 2026; version 1.6).
    await page.waitForSelector('.uni-card.is-board .us-crows .cr-row');
    assert.ok((await page.locator('.uni-card.is-board').count()) > 5, 'many universities teach it');
    assert.ok((await page.locator('.us-crows .cr-row .sl-acts .sl-pick:not(.sl-share)').count()) > 5, 'each course can be shortlisted from the search');
    assert.strictEqual(await page.locator('.us-crows .cr-row .sl-acts').count(), await page.locator('.us-crows .cr-row .sl-acts .sl-share').count(), 'Share beside each Shortlist');
    assert.match(await page.textContent('#usBar .us-total'), /^\d+ places?$/, 'how many match, above the cards (the search design of 28 Nov 2026)');
    await page.locator('.uni-card.is-board .ub-name').first().click();
    await page.waitForSelector('.doc');
    assert.strictEqual(await page.locator('.ic-ask').count(), 0, 'the university page keeps the intake chosen, without asking again');
    assert.ok((await page.textContent('#courses h2')).startsWith(`Courses for ${chosen}`), 'the courses of the intake chosen');
    if (await page.locator('#upCourseFind').count()) {
      // the toolbar that stays at the top: a search of the courses and the levels with how many each
      assert.match(await page.getAttribute('#upCourseFind', 'placeholder'), /^Search \d+ courses?$/);
      assert.ok((await page.locator('.up-cchip').count()) >= 2, 'All and at least one level');
      assert.strictEqual(await page.locator('.up-clist .cr-row:not([hidden]).is-closed').count(), 0, 'closed courses are hidden until asked for');
    }
    await admin.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click('button:has-text("Copy summary")');
    await page.waitForSelector('.ui-toast.success');
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^\*.+\*[\s\S]*\S$/, 'a WhatsApp-ready summary was copied');
    assert.strictEqual(await page.locator('button:has-text("Edit"), button:has-text("Delete"), button:has-text("Submit application"), button:has-text("Find the course page"), button:has-text("Change dates")').count(), 0, 'nothing to edit, not even the dates (read automatically)');
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  });

  await t.test('Incentive: a visa-issued student appears, an incentive is confirmed, saved and added up with TDS', async () => {
    // Admin is asked for the Incentive password (and nothing else) before the page opens.
    const gate = await open(admin, incentiveBase + '/');
    await gate.waitForSelector('#pw');
    assert.strictEqual(await gate.locator('#rows').count(), 0, 'the figures are not on the page before the password');
    await gate.fill('#pw', 'not the password');
    await gate.click('#go');
    await gate.waitForFunction(() => document.querySelector('#err').textContent.length > 0);
    assert.match(await gate.textContent('#err'), /not right/);
    await gate.fill('#pw', 'Test Gate Pass 1');
    await gate.click('#go');
    await gate.waitForSelector('#rows tr');
    assert.deepStrictEqual(gate.errors.filter((e) => !/40[13]|502/.test(e)), []); // 502: the exchange rate site cannot be reached from this machine
    const page = gate; // closing the page would lock Incentive again (that is the point), so carry on in it
    await page.waitForSelector('#rows tr');
    assert.strictEqual(await page.locator('#rows tr').count(), 1, 'only the Visa Issued student is listed');
    // The table keeps each cell on one line and scrolls sideways: the wrapping meant for the Users table must not squeeze it.
    // Read in one step on the page: the rows are drawn again when the exchange rate arrives, and a cell found a moment earlier can be gone.
    const cellLook = await page.evaluate(() => { const el = document.querySelectorAll('#rows tr td')[3]; return { wrap: getComputedStyle(el).whiteSpace, wide: el.closest('table').offsetWidth > el.closest('.table-scroll').clientWidth }; });
    assert.deepStrictEqual(cellLook, { wrap: 'nowrap', wide: true }, 'Incentive cells stay on one line and the table scrolls inside its card');
    // The Incentive page has the shared NIEC header, a Student Source column, and no (i) on University Partner.
    assert.strictEqual(await page.locator('.niec-header').count(), 1, 'the shared NIEC header is on the Incentive page');
    const heads = await page.locator('#headRow th').allTextContents();
    assert.ok(heads.some((h) => h.trim() === 'University Partner'), 'University Partner has no (i) button');
    assert.deepStrictEqual(heads.slice(0, 5).map((h) => h.trim()), ['S.N', 'Student Source', 'Student Name', 'Course Name', 'University Name'], 'Student Source comes first, right after S.N');
    assert.match(await page.textContent('#rows tr'), /Student11/);
    // The Enrollment Incentive (NPR) cell, found by its column heading so adding a synced column does not break this.
    const headings = await page.locator('#headRow th').allTextContents();
    const enrollmentCol = headings.findIndex((h) => h.replace(/\s*ⓘ\s*$/, '').trim() === 'Enrollment Incentive') - 1; // minus the S.N column
    assert.ok(enrollmentCol > 0, 'the Enrollment Incentive column is there');
    await page.locator(`#rows tr td[data-ci="${enrollmentCol}"]`).first().click();
    await page.keyboard.type('10000');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.eg-box');
    await page.click('.eg-ok');
    await page.waitForFunction(() => document.querySelector('#sumTotalCommissions').textContent === '10,000.00', null, { timeout: 8000 });
    assert.strictEqual(await page.textContent('#sumTds'), '1,500.00', 'TDS is 15% of the net incentives');
    assert.strictEqual(await page.textContent('#sumNetPayable'), '8,500.00');
    for (let i = 0; i < 50; i += 1) {
      const saved = await (await admin.request.get(incentiveBase + '/api/commissions')).json();
      if (Object.values(saved).some((c) => c.enrollmentCommission === 10000)) break;
      await wait(200);
    }
    const saved = await (await admin.request.get(incentiveBase + '/api/commissions')).json();
    assert.ok(Object.values(saved).some((c) => c.enrollmentCommission === 10000), 'saved on the server');
    assert.deepStrictEqual(page.errors.filter((e) => !/exchange|Failed to load resource|net::/i.test(e)), []);
    await page.close();
  });

  await t.test('Incentive: pounds and percent in the three incentive columns, and a branch student leaves the head office 30%', async () => {
    // A known exchange rate for today (the test has no internet): £1 = Rs 200.
    const { localDate } = require('../shared/server-utils');
    fs.mkdirSync(path.join(dir, 'incentive'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'incentive', 'exchange-rate-cache.json'), JSON.stringify({ date: localDate(), rate: 200, fetchedOn: localDate(), fetchedAt: new Date().toISOString() }));
    assert.ok((await admin.request.post(incentiveBase + '/api/unlock', { data: { password: 'Test Gate Pass 1' } })).ok());
    // Closing the Incentive page locks it (the page sends /api/lock as it goes). That message can arrive after the next unlock when
    // the machine is busy, and lock the page again; so after a close, wait until the lock has arrived (or 5 seconds), then unlock.
    const unlockAfterClose = async () => {
      for (let i = 0; i < 20; i++) {
        if ((await admin.request.get(incentiveBase + '/api/advances')).status() === 403) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      assert.ok((await admin.request.post(incentiveBase + '/api/unlock', { data: { password: 'Test Gate Pass 1' } })).ok());
    };
    const page = await open(admin, incentiveBase + '/');
    await page.waitForSelector('#rows tr');
    const heads = (await page.locator('#headRow th').allTextContents()).map((h) => h.replace(/\s*ⓘ\s*$/, '').trim());
    const col = (label) => heads.indexOf(label) - 1; // minus the S.N column
    const cell = (label) => page.locator(`#rows tr td[data-ci="${col(label)}"]`).first();
    const enter = async (label, text) => {
      await cell(label).click();
      await page.keyboard.press('F2'); // start editing, then replace what is in the cell (the test tool types a pound sign as text, not as a key)
      await page.keyboard.press('Control+A');
      await page.keyboard.type(text);
      await page.keyboard.press('Enter');
      if (label === 'Commission %') { // answer 67: a Commission % asks whether it is on the Net or the Gross fee (that is its confirmation)
        await page.waitForSelector('dialog.ui-choose[open]');
        await page.click('dialog.ui-choose button[data-value="net"]');
      } else {
        await page.waitForSelector('.eg-box');
        await page.click('.eg-ok');
      }
      await page.waitForTimeout(250);
    };
    await enter('Commission %', '10'); // 10% of the £16,000 net tuition: a £1,600 commission
    await enter('Enrollment Incentive', '£100'); // was Rs 10,000 from the earlier test: now pounds
    const unit = (label) => cell(label).locator('select.unit-select').inputValue();
    const amount = async (label) => (await cell(label).locator('.amount').textContent()).trim();
    assert.strictEqual(await unit('Enrollment Incentive'), '1', 'typing a pound sign sets the dropdown to pounds');
    assert.strictEqual(await amount('Enrollment Incentive'), '100.00');
    await enter('Enrollment Incentive from University', '10%'); // 10% of £1,600 = £160
    assert.strictEqual(await unit('Enrollment Incentive from University'), '2', 'percent');
    assert.strictEqual(await amount('Enrollment Incentive from University'), '10');
    await enter('New Partnership Incentive', '5000'); // a plain number in a fresh cell is rupees
    assert.strictEqual(await unit('New Partnership Incentive'), '0', 'rupees');
    assert.strictEqual(await amount('New Partnership Incentive'), '5,000.00');
    // £100 x 200 + 10% of £1,600 (£160) x 200 + Rs 5,000
    await page.waitForFunction(() => document.querySelector('#sumTotalCommissions').textContent === '57,000.00', null, { timeout: 8000 });
    assert.match(await cell('Enrollment Incentive').getAttribute('title'), /20,000\.00/, 'hovering says what it comes to in rupees');

    // A plain number keeps the unit: 600 in the pounds cell is £600.
    await enter('Enrollment Incentive', '600');
    assert.strictEqual(await unit('Enrollment Incentive'), '1');
    assert.strictEqual(await amount('Enrollment Incentive'), '600.00');

    // The unit can also be picked from the dropdown, without typing a symbol: Rs 600 instead of £600.
    await cell('Enrollment Incentive').locator('select.unit-select').selectOption('0');
    await page.waitForSelector('.eg-box');
    await page.click('.eg-ok');
    await page.waitForFunction(() => document.querySelector('#sumTotalCommissions').textContent === '37,600.00', null, { timeout: 8000 }); // Rs 600 + 10% of £1,600 at 200 (32,000) + Rs 5,000
    assert.strictEqual(await unit('Enrollment Incentive'), '0', 'the dropdown now says rupees');
    await cell('Enrollment Incentive').locator('select.unit-select').selectOption('1'); // and back to pounds
    await page.waitForSelector('.eg-box');
    await page.click('.eg-ok');
    await page.waitForFunction(() => document.querySelector('#sumTotalCommissions').textContent === '157,000.00', null, { timeout: 8000 }); // £600 at 200 = 120,000 + 32,000 + 5,000
    // Cancelling the question puts the dropdown back to what is saved, and the total does not move.
    await cell('Enrollment Incentive').locator('select.unit-select').selectOption('2');
    await page.waitForSelector('.eg-box');
    await page.click('.eg-cancel');
    await page.waitForFunction(() => !document.querySelector('.eg-box'));
    assert.strictEqual(await unit('Enrollment Incentive'), '1', 'back to pounds after Cancel');
    assert.strictEqual((await page.textContent('#sumTotalCommissions')).trim(), '157,000.00');

    // The page saves a moment after each change: wait for the last one before reading what is saved.
    for (let i = 0; i < 40; i++) {
      const now = Object.values(await (await admin.request.get(incentiveBase + '/api/commissions')).json())[0] || {};
      if (now.enrollmentCommission === 600 && now.enrollmentCommissionUnit === 1) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    // The saved record has the units.
    const saved = Object.values(await (await admin.request.get(incentiveBase + '/api/commissions')).json())[0];
    assert.strictEqual(saved.enrollmentCommissionUnit, 1);
    assert.strictEqual(saved.enrollmentCommissionUniUnit, 2);
    assert.ok(!saved.newPartnershipCommissionUnit, 'rupees is the default and is not saved as a unit');

    // Company Earnings: Student Source Visitor keeps all of the commission ...
    assert.strictEqual((await page.textContent('#earnGbp')).trim(), '£1,600.00');
    assert.strictEqual((await page.textContent('#earnBranch')).trim(), '£0.00');
    assert.strictEqual((await page.textContent('#earnHead')).trim(), '£1,600.00');
    await page.close();

    // ... and a student who came through a branch leaves the head office 30%.
    const fresh = await (await admin.request.get('/api/data')).json();
    const visa = fresh.sheets[0].rows.find((r) => r['APPLICATION STATUS'] === 'Visa Issued');
    visa['STUDENT SOURCE'] = 'Pokhara Branch';
    assert.ok((await admin.request.post('/api/data', { data: { sheets: fresh.sheets, activeSheetId: fresh.activeSheetId, baseRevision: fresh.revision } })).ok());
    await unlockAfterClose();
    const again = await open(admin, incentiveBase + '/');
    await again.waitForSelector('#rows tr');
    await again.waitForFunction(() => document.querySelector('#earnBranch').textContent.trim() === '£1,120.00', null, { timeout: 8000 });
    assert.strictEqual((await again.textContent('#earnGbp')).trim(), '£1,600.00', 'the total commission is shown as it was');
    assert.strictEqual((await again.textContent('#earnHead')).trim(), '£480.00', '30% of £1,600');
    assert.match(await again.textContent('#earnNpr'), /96,000\.00/, '£480 at Rs 200');
    // The list: who the branch took commission from, which branch, and how much.
    const list = (await again.locator('[data-branch-row]').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim());
    assert.ok(list.some((t) => /Taken by the branches/.test(t)), 'the list has a heading');
    assert.ok(list.some((t) => /- Pokhara Branch/.test(t) && /university commission £1,600\.00/.test(t) && /£1,120\.00/.test(t)), 'the student, the branch, the commission and the 70%: ' + list.join(' | '));
    assert.strictEqual(await again.locator('.branch-table').count(), 0, 'no table, just rows');
    assert.match(await again.textContent('#earnBranchRow'), /Total Branch Share Deducted/);
    // Company Earnings end in pounds, with the time the rate was fetched beside the rupee figure.
    assert.match(await again.textContent('#earnRateHint'), /£1 = 200 NPR, fetched /);

    // Payment Summary: the live rate with the time it was fetched, then the working.
    assert.match(await again.textContent('#sumRate'), /£1 = Rs 200/);
    assert.match(await again.textContent('#sumRateTime'), /fetched .*\d{4}/);
    assert.strictEqual((await again.textContent('#sumNprEntered')).trim(), '5,000.00');
    assert.strictEqual((await again.textContent('#sumGbpEntered')).trim(), '£760.00', '£600 typed in pounds + 10% of £1,600');
    assert.strictEqual((await again.textContent('#sumGbpConverted')).trim(), '152,000.00', '£760 at Rs 200');
    assert.strictEqual((await again.textContent('#sumTotalCommissions')).trim(), '157,000.00', '5,000 + 152,000');
    assert.strictEqual((await again.textContent('#sumNetPayable')).trim(), '133,450.00', '157,000 less 15% TDS (23,550)');

    // Part payments: add one, it is listed and Net Payable follows; add the rest and it reaches zero; remove one and it comes back.
    const addPayment = async (date, amount, note) => {
      if (await again.locator('#payRate').isVisible()) await again.fill('#payRate', '200'); // the first payment is submitted with the rate typed in
      await again.fill('#payDate', date);
      await again.fill('#payAmount', String(amount));
      await again.fill('#payNote', note || '');
      await again.click('#payAdd');
      await again.waitForSelector('.eg-box');
      await again.click('.eg-ok');
    };
    // The first payment needs the rate: without it nothing is added.
    await again.fill('#payDate', '2026-10-19');
    await again.fill('#payAmount', '1');
    await again.fill('#payRate', '');
    await again.click('#payAdd');
    assert.strictEqual(await again.locator('.eg-box').count(), 0, 'no question and no payment while the rate is empty');
    assert.strictEqual(await again.locator('.pay-item').count(), 0);
    await addPayment('2026-10-20', 10000, 'first instalment');
    await again.waitForFunction(() => document.querySelector('#sumNetPayable').textContent.trim() === '123,450.00', null, { timeout: 8000 });
    assert.strictEqual((await again.textContent('#sumPayments')).trim(), '10,000.00');
    assert.match(await again.textContent('#payList'), /20 Oct 2026.*first instalment.*10,000\.00/s);
    await addPayment('2026-11-02', 123450);
    await again.waitForFunction(() => document.querySelector('#sumNetPayable').textContent.trim() === '0.00', null, { timeout: 8000 });
    assert.strictEqual(await again.locator('.pay-item').count(), 2);
    // The page saves a moment after the change; wait until the server has both payments.
    let savedPay = {};
    for (let i = 0; i < 40; i++) {
      savedPay = await (await admin.request.get(incentiveBase + '/api/advances')).json();
      if (Object.values(savedPay).some((e) => e.payments && e.payments.length === 2)) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    const entry = Object.values(savedPay).find((e) => e.payments && e.payments.length);
    assert.deepStrictEqual(entry.payments.map((p) => [p.date, p.amount]), [['2026-10-20', 10000], ['2026-11-02', 123450]], 'saved on the server with their dates');
    await again.locator('.pay-item').first().locator('[data-remove]').click();
    await again.waitForSelector('.eg-box');
    await again.click('.eg-ok');
    await again.waitForFunction(() => document.querySelector('#sumNetPayable').textContent.trim() === '10,000.00', null, { timeout: 8000 });
    assert.strictEqual(await again.locator('.pay-item').count(), 1);
    // The rate is fixed from the first payment: the market moving to Rs 250 changes nothing for this intake.
    for (let i = 0; i < 40; i++) {
      const a = await (await admin.request.get(incentiveBase + '/api/advances')).json();
      if (Object.values(a).some((e) => e.lockedRate && e.lockedRate.rate === 200 && e.payments && e.payments.length === 1)) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    const cacheFile = path.join(dir, 'incentive', 'exchange-rate-cache.json');
    fs.writeFileSync(cacheFile, JSON.stringify({ date: localDate(), rate: 250, fetchedOn: localDate(), fetchedAt: new Date().toISOString() }));
    await again.close();
    await unlockAfterClose();
    const fixedPage = await open(admin, incentiveBase + '/');
    await fixedPage.waitForSelector('#rows tr');
    await fixedPage.waitForFunction(() => /fixed since the first payment/.test(document.querySelector('#sumRateTime').textContent), null, { timeout: 8000 });
    assert.match(await fixedPage.textContent('#sumRate'), /£1 = Rs 200/, 'still Rs 200, not the live Rs 250');
    assert.strictEqual((await fixedPage.textContent('#sumTotalCommissions')).trim(), '157,000.00', 'the amount did not move');
    assert.strictEqual(await fixedPage.locator('#advanceInput').count(), 0, 'there is no Previous Advance box any more');
    // Remove the payment: the rate typed with it stays as the intake's typed rate (not the live Rs 250) until it is cleared.
    await fixedPage.locator('.pay-item').first().locator('[data-remove]').click();
    await fixedPage.waitForSelector('.eg-box');
    await fixedPage.click('.eg-ok');
    await fixedPage.waitForFunction(() => /your OANDA rate, typed in by you/.test(document.querySelector('#sumRateTime').textContent), null, { timeout: 8000 });
    assert.match(await fixedPage.textContent('#sumRate'), /£1 = Rs 200/);
    assert.strictEqual(await fixedPage.locator('#payRate').inputValue(), '200', 'the rate box is filled in again for the next first payment');
    await fixedPage.click('#manualRateClear');
    await fixedPage.waitForSelector('.eg-box');
    await fixedPage.click('.eg-ok');
    await fixedPage.waitForFunction(() => /£1 = Rs 250/.test(document.querySelector('#sumRate').textContent), null, { timeout: 8000 });
    assert.strictEqual((await fixedPage.textContent('#sumTotalCommissions')).trim(), '195,000.00', '£760 at Rs 250 + Rs 5,000');
    // A payment that is not a positive amount is refused by the server.
    const bad = await admin.request.put(incentiveBase + '/api/advances/' + encodeURIComponent(Object.keys(savedPay)[0] || 'x'), { data: { payments: [{ date: 'nope', amount: -5 }] } });
    assert.strictEqual(bad.status(), 400);
    // The owner can type the OANDA rate: the intake uses it instead of the live Rs 250, and the first payment fixes it.
    await fixedPage.fill('#manualRate', '300');
    await fixedPage.press('#manualRate', 'Tab');
    await fixedPage.waitForSelector('.eg-box');
    await fixedPage.click('.eg-ok');
    await fixedPage.waitForFunction(() => /£1 = Rs 300/.test(document.querySelector('#sumRate').textContent), null, { timeout: 8000 });
    assert.match(await fixedPage.textContent('#sumRateTime'), /your OANDA rate/);
    assert.strictEqual((await fixedPage.textContent('#sumTotalCommissions')).trim(), '233,000.00', '£760 at the typed Rs 300 + Rs 5,000');
    assert.match(await fixedPage.textContent('#manualRateHint'), /live rate now: £1 = Rs 250/, 'the live rate is still shown for reference');
    await fixedPage.fill('#payDate', '2026-11-03');
    await fixedPage.fill('#payAmount', '1000');
    await fixedPage.click('#payAdd');
    await fixedPage.waitForSelector('.eg-box');
    await fixedPage.click('.eg-ok');
    await fixedPage.waitForFunction(() => /fixed since the first payment \(your OANDA rate\)/.test(document.querySelector('#sumRateTime').textContent), null, { timeout: 8000 });
    assert.strictEqual(await fixedPage.locator('#manualRate').isDisabled(), true, 'the typed rate cannot be changed once a payment fixes it');
    let fixedEntry = {};
    for (let i = 0; i < 40; i++) {
      const a = await (await admin.request.get(incentiveBase + '/api/advances')).json();
      fixedEntry = Object.values(a).find((e) => e.lockedRate && e.lockedRate.rate === 300) || {};
      if (fixedEntry.lockedRate) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    assert.ok(fixedEntry.lockedRate, 'the server fixed the typed Rs 300');
    assert.strictEqual(fixedEntry.lockedRate.rate, 300);
    assert.strictEqual(fixedEntry.lockedRate.source, 'manual');
    const intakeName = Object.keys(await (await admin.request.get(incentiveBase + '/api/advances')).json())[0];
    const tryChange = await admin.request.put(incentiveBase + '/api/advances/' + encodeURIComponent(intakeName), { data: { manualRate: 310 } });
    assert.ok(tryChange.ok());
    assert.strictEqual((await tryChange.json()).lockedRate.rate, 300, 'the fixed rate does not move, whatever is typed later');
    await admin.request.put(incentiveBase + '/api/advances/' + encodeURIComponent(intakeName), { data: { manualRate: 300 } });
    assert.strictEqual((await admin.request.put(incentiveBase + '/api/advances/' + encodeURIComponent(intakeName), { data: { manualRate: 'abc' } })).status(), 400);
    // Remove the payment and the typed rate: back to the live rate.
    await fixedPage.locator('.pay-item').first().locator('[data-remove]').click();
    await fixedPage.waitForSelector('.eg-box');
    await fixedPage.click('.eg-ok');
    await fixedPage.waitForFunction(() => /your OANDA rate, typed in by you/.test(document.querySelector('#sumRateTime').textContent), null, { timeout: 8000 });
    await fixedPage.click('#manualRateClear');
    await fixedPage.waitForSelector('.eg-box');
    await fixedPage.click('.eg-ok');
    await fixedPage.waitForFunction(() => /£1 = Rs 250/.test(document.querySelector('#sumRate').textContent), null, { timeout: 8000 });
    for (let i = 0; i < 40; i++) {
      const a = await (await admin.request.get(incentiveBase + '/api/advances')).json();
      const e = Object.values(a)[0] || {};
      if (!e.manualRate && !e.lockedRate && !(e.payments || []).length) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    // Undo of "Add payment" takes the payment (and the rate typed with it) off the server too, not only off the page.
    await fixedPage.fill('#payDate', '2026-11-04');
    await fixedPage.fill('#payAmount', '700');
    await fixedPage.fill('#payRate', '320');
    await fixedPage.click('#payAdd');
    await fixedPage.waitForSelector('.eg-box');
    await fixedPage.click('.eg-ok');
    let withPay = {};
    for (let i = 0; i < 40 && !(withPay.payments || []).length; i++) {
      withPay = Object.values(await (await admin.request.get(incentiveBase + '/api/advances')).json())[0] || {};
      await new Promise((r) => setTimeout(r, 250));
    }
    assert.strictEqual(withPay.payments.length, 1, 'the payment was saved');
    await fixedPage.click('#undoBtn');
    let undone = withPay;
    for (let i = 0; i < 40 && ((undone.payments || []).length || undone.manualRate); i++) {
      await new Promise((r) => setTimeout(r, 250));
      undone = Object.values(await (await admin.request.get(incentiveBase + '/api/advances')).json())[0] || {};
    }
    assert.strictEqual((undone.payments || []).length, 0, 'undo removed the payment on the server');
    assert.ok(!undone.manualRate && !undone.lockedRate, 'and the rate typed with it');
    // Each money cell reads only its own sign: 15% in Commission %, £ in the pound column, Rs in the rupee columns.
    const parsed = await fixedPage.evaluate(() => [parseMoney('15%', 'uniCommissionRate'), parseMoney('£500', 'loanCommission'),
      parseMoney('Rs 40,000', 'flywireFeePayment'), parseMoney('£1,250.50', 'flywireFeePayment'), parseMoney('Rs. 1,250', 'loanCommission')]);
    assert.deepStrictEqual(parsed, [15, null, null, 1250.5, 1250]);
    await fixedPage.close();

    // The yellow "rate has not arrived" warning must not flash while the rate is still on its way ...
    await unlockAfterClose();
    const slow = await admin.newPage();
    await slow.route('**/api/exchange-rate', async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
    await slow.goto(incentiveBase + '/');
    await slow.waitForSelector('#rows tr');
    assert.strictEqual((await slow.innerHTML('#needsRateBanner')).trim(), '', 'no warning while the rate is loading');
    await slow.waitForFunction(() => /£1 = Rs 250/.test(document.querySelector('#sumRate').textContent), null, { timeout: 8000 });
    assert.strictEqual((await slow.innerHTML('#needsRateBanner')).trim(), '', 'and none once it has arrived');
    await slow.close();
    // ... but it does appear when the rate really cannot be had.
    await unlockAfterClose();
    const broken = await admin.newPage();
    await broken.route('**/api/exchange-rate', (route) => route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'down' }) }));
    await broken.goto(incentiveBase + '/');
    await broken.waitForSelector('#rows tr');
    await broken.waitForFunction(() => /exchange rate has not arrived/.test(document.querySelector('#needsRateBanner').textContent), null, { timeout: 8000 });
    await broken.close();
  });

  await t.test('a team member colours a student row and Admin sees the colour', async () => {
    const page = await open(team, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    await page.click('#colorRow');
    assert.ok(!(await page.isVisible('.color-menu')), 'asks to pick a row first');
    const row = page.locator('#body tr:not(.pad-row)').first();
    await row.locator('td.col-idx').click();
    await page.click('#colorRow');
    await page.click('.color-menu .sheet-menu-item:has-text("Green")');
    assert.match(await page.locator('#body tr:not(.pad-row)').first().getAttribute('class'), /rc-green/);
    // The row is still picked, and it must already show the colour on every cell, not only on S.N (the
    // selection used to cover it until another row was clicked), with no box round the first cell.
    const first = page.locator('#body tr:not(.pad-row)').first();
    assert.match(await first.getAttribute('class'), /row-picked/);
    const green = await page.evaluate(() => { const d = document.createElement('div'); d.style.background = 'var(--rc-green)'; document.body.appendChild(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; });
    // Read the three cells together from the row as it is drawn now: picking a colour redraws the sheet, and the save can redraw it
    // once more a moment later, so a cell held from the first drawing can be gone by the time it is read (it then reads as '').
    const cellsGreen = (g) => { const tr = document.querySelector('#body tr:not(.pad-row)'); return !!tr && [1, 2, 4].every((n) => getComputedStyle(tr.cells[n]).backgroundColor === g); };
    const ok = await page.waitForFunction(cellsGreen, green, { timeout: 2000 }).then(() => true, () => false);
    const seen = await page.evaluate(() => { const tr = document.querySelector('#body tr:not(.pad-row)'); return [1, 2, 4].map((n) => getComputedStyle(tr.cells[n]).backgroundColor); });
    assert.ok(ok, `cells 1, 2 and 4 of a picked row show the row colour straight away (${green}); they show ${seen.join(', ')}`);
    assert.strictEqual(await page.evaluate(() => { const c = document.querySelector('#body tr:not(.pad-row) td.active-cell'); return c ? getComputedStyle(c).outlineStyle : 'none'; }), 'none', 'no box on the first cell while whole rows are picked');
    await wait(1500);
    const saved = (await (await admin.request.get('/api/data')).json()).sheets[0].rows.filter((r) => r._color === 'green');
    assert.strictEqual(saved.length, 1, 'saved on the server');
    const adminPage = await open(admin, '/students');
    await adminPage.waitForSelector('#body tr.rc-green');
    await adminPage.close();
    // and a colour outside the list is refused by the server
    const cur = await (await team.request.get('/api/data')).json();
    cur.sheets[0].rows[1]._color = 'hotpink';
    assert.strictEqual((await team.request.post('/api/data', { data: { sheets: cur.sheets, activeSheetId: cur.activeSheetId, baseRevision: cur.revision } })).status(), 403);
    await page.close();
  });

  // Version 1.6 (the owner, 4 Dec 2026, answer 35): the Manager has Admin's rights everywhere (before, the Manager could only view).
  await t.test('the Manager sees every student, works as Admin, and lands on Today', async () => {
    const made = await admin.request.post('/api/users', { data: { username: 'mgr', name: 'Manager Test', email: '', manager: true, departments: [] } });
    const manager = await browser.newContext({ baseURL: base });
    assert.ok((await manager.request.post('/api/login', { data: { username: 'mgr', password: (await made.json()).temporaryPassword } })).ok());
    assert.ok((await manager.request.post('/api/login/new-password', { data: { password: 'Manager-Strong-2026' } })).ok());
    const landing = await open(manager, '/');
    await landing.waitForURL('**/today');
    await landing.waitForSelector('.dt-col'); // the two task lists, the same Today as Admin (27 Nov 2026)
    await landing.close();
    const page = await open(manager, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    assert.ok(!(await page.isVisible('#viewOnly')), 'not view only');
    assert.ok(await page.isVisible('#addRow'), 'Add student, as Admin');
    assert.match(await page.textContent('#rowCount'), /^\d+ of \d+ rows/);
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  });

  await t.test('Admin can download a backup of the students and Universities; a team member cannot', async () => {
    const students = await admin.request.get('/api/backup/students.json');
    assert.ok(students.ok());
    assert.match(students.headers()['content-disposition'], /attachment; filename="StudentRecruit360-backup-students-\d{4}-\d{2}-\d{2}\.json"/);
    assert.ok(Array.isArray((await students.json()).sheets), 'the whole workbook is in the file');
    const facts = await (await admin.request.get('/api/backup/fact-file.json')).json();
    assert.ok(facts.universities.length > 50);
    assert.strictEqual((await team.request.get('/api/backup/students.json')).status(), 403);
    const log = await (await admin.request.get('/api/activity?q=backup')).json();
    assert.ok(log.events.some((e) => e.action === 'Downloaded backup'), 'each download is in the Activity record');
    const page = await open(admin, '/activity#restore');
    await page.waitForSelector('#panel-restore:not([hidden])');
    assert.ok(await page.isVisible('#dlStudents'));
    assert.ok(await page.isVisible('#dlFacts'));
    await page.waitForSelector('#restoreNow:not(:empty)');
    assert.match(await page.textContent('#restoreNow'), /\d+ students?/);
    assert.deepStrictEqual(page.errors, []);
    await page.close();
  });

  await t.test('a picked date shows at once, a filter survives a refresh and a new student follows it', async () => {
    const cur = await (await admin.request.get('/api/data')).json();
    const sheet = cur.sheets[0];
    const originalRows = sheet.rows; // put back at the end, the tests after this one use them
    sheet.rows = ['Application Stage', 'Application Stage', 'Mock Stage'].map((status, i) => {
      const row = { _id: 'flt' + i };
      sheet.columns.forEach((c) => { row[c] = ''; });
      Object.assign(row, { 'FIRST NAME': 'Filter' + i, 'APPLICATION STATUS': status, 'STUDENT SOURCE': 'Visitor' }, proofFor(status)); // (version 1.6: a stage's proof)
      return row;
    });
    assert.ok((await admin.request.post('/api/data', { data: { sheets: cur.sheets, activeSheetId: cur.activeSheetId, baseRevision: cur.revision } })).ok());
    let page = await open(admin, '/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    const colIndex = (name) => page.$$eval('#headerRow th', (ths, n) => ths.findIndex((th) => th.dataset.col === n), name);
    const rowsShown = () => page.locator('#body tr:not(.pad-row)').count();

    // A date picked from the calendar is on the cell as soon as it is confirmed (it used to stay blank until a refresh).
    // (Application submitted and Offer received are not on the sheet any more: they are kept per university on the card.)
    const dateIdx = await colIndex('MOCK SCHEDULE 1');
    const cell = page.locator('#body tr:not(.pad-row)').first().locator('td').nth(dateIdx);
    await cell.click({ position: { x: 20, y: 12 } });
    await cell.locator('input').evaluate((el) => { el.value = '2026-11-12'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForSelector('.eg-box');
    await page.locator('.eg-ok').evaluate((b) => b.click()); // the column sits further right: the box can be out of view
    await page.waitForFunction(() => /12 Nov 2026/.test(document.querySelector('#body tr:not(.pad-row) td.date').textContent === '' ? '' : [...document.querySelectorAll('#body tr:not(.pad-row)')][0].innerText), null, { timeout: 5000 });

    // Filter on Application Stage, then refresh: the filter is still on.
    const statusTh = page.locator('#headerRow th[data-col="APPLICATION STATUS"]');
    await statusTh.locator('.filter-btn').click();
    await page.locator('.filter-menu-actions button', { hasText: 'Clear' }).click();
    await page.locator('.filter-menu-item', { hasText: 'Application Stage' }).locator('input').check();
    await page.locator('.filter-menu-footer .btn-primary').click();
    await page.waitForFunction(() => document.querySelectorAll('#body tr:not(.pad-row)').length === 2);
    await page.reload();
    await page.waitForSelector('#body tr:not(.pad-row)');
    assert.strictEqual(await rowsShown(), 2, 'still filtered to the two Application Stage students after a refresh');
    assert.ok(await page.locator('#headerRow th[data-col="APPLICATION STATUS"] .filter-btn.active').count(), 'the filter button shows it is on');

    // A new student added with the filter on gets that status and stays in the filtered list.
    // "+ Add student" opens the form; the student goes on the sheet at the filtered stage, and a "Student saved" notice shows (no second card opens by itself).
    await page.click('#addRow');
    await page.waitForSelector('dialog.p-dialog[open]');
    await page.waitForTimeout(500); // the form settles first (on a slow machine it was filled while still being drawn, and a name went missing)
    await page.fill('.p-dialog-body input >> nth=0', 'Newly');
    await page.fill('.p-dialog-body input >> nth=1', 'Added');
    // Where the student came from is needed (the owner, 18 Nov 2026) and stands at the top of the form, so the line at the foot names it
    // first (the deep review of 7 Dec 2026; reworded on the live copy, 6 Dec 2026).
    await page.click('.p-dialog-foot .btn-primary');
    assert.match(await page.textContent('.p-dialog .p-msg'), /Choose where the student came from/);
    // The Stage, then where the student came from (the owner, 5 Dec 2026: Head Office, a branch or an agent), then the Head Office's source.
    await page.locator('.p-dialog-body select:has(option:text-is("Head Office"))').selectOption({ label: 'Head Office' });
    await page.locator('.p-dialog-body select:has(option:text-is("Visitor"))').selectOption({ label: 'Visitor' });
    // The email is needed too (the owner, 20 Nov 2026); without it, Save says so.
    await page.click('.p-dialog-foot .btn-primary');
    assert.match(await page.textContent('.p-dialog .p-msg'), /Email is needed/);
    await page.fill('.p-dialog-body input[placeholder="student@example.com"]', 'newly.added@example.org');
    // The WhatsApp number is needed (the owner, 18 Nov 2026).
    await page.click('.p-dialog-foot .btn-primary');
    assert.match(await page.textContent('.p-dialog .p-msg'), /WhatsApp number/);
    await page.fill('.p-dialog-body input[placeholder="98XXXXXXXX"]', '9800055501');
    // Name, email, WhatsApp and source are needed (the owner, 20 Nov 2026): the rest is added later on the student card.
    await page.click('.p-dialog-foot .btn-primary');
    await page.waitForFunction(() => document.querySelectorAll('#body tr:not(.pad-row)').length === 3);
    await page.waitForSelector('.ui-toast:has-text("Student saved")');
    assert.strictEqual(await page.locator('.p-drawer').count(), 0, 'no student card opens by itself after saving');
    const added = await page.locator('#body tr:not(.pad-row)').last().locator('td').nth(await colIndex('APPLICATION STATUS')).locator('.status-select').textContent(); // the cell's label (a real dropdown only once pressed, version 1.4)
    assert.strictEqual(added, 'Application Stage', 'the new student starts at the filtered status');

    // The bar says a filter is on and has a button that clears everything; the filter menu lists every status, with counts.
    assert.match(await page.textContent('#filterBarText'), /Filtered by Application Status\. Showing 3 of 4 students/);
    await statusTh.locator('.filter-btn').click();
    const menuItems = (await page.locator('.filter-menu-item').allTextContents()).map((t) => t.trim());
    assert.deepStrictEqual(menuItems, ['Application Stage', 'Mock Stage'], 'the filter menu lists what is in the column, as before');
    await page.keyboard.press('Escape');
    await page.mouse.click(700, 600);
    await page.click('#clearAllFilters');
    await page.waitForFunction(() => document.querySelectorAll('#body tr:not(.pad-row)').length === 4);
    assert.strictEqual(await page.isHidden('#filterBar'), true, 'the bar goes away once nothing is filtered');
    await page.reload();
    await page.waitForSelector('#body tr:not(.pad-row)');
    assert.strictEqual(await rowsShown(), 4, 'all four students after the filter was cleared and the page refreshed');
    assert.deepStrictEqual(page.errors, []);
    await page.close();
    // Back to the students the other tests use.
    await new Promise((r) => setTimeout(r, 1500)); // the page saves a moment after each change
    const after = await (await admin.request.get('/api/data')).json();
    after.sheets[0].rows = originalRows;
    assert.ok((await admin.request.post('/api/data', { data: { sheets: after.sheets, activeSheetId: after.activeSheetId, baseRevision: after.revision } })).ok());
  });

  await t.test('every page opens for Admin without script errors', async () => {
    for (const url of ['/dashboard', '/users', '/activity', '/universities']) {
      const page = await open(admin, url);
      await page.waitForLoadState('networkidle');
      assert.deepStrictEqual(page.errors, [], url);
      await page.close();
    }
  });

  await t.test('no accessibility violations on the main pages, in light and dark', { skip: !axeSource && 'axe-core is not installed' }, async () => {
    for (const scheme of ['light', 'dark']) {
      const ctx = await browser.newContext({ baseURL: base, storageState: await admin.storageState(), colorScheme: scheme, viewport: { width: 1440, height: 900 } });
      for (const url of ['/students', '/dashboard', '/users', '/activity', '/universities', '/universities?intake=' + require('../student-details/intake-window').suggested(), incentiveBase + '/']) {
        if (url === incentiveBase + '/') await ctx.request.post('/incentive/api/unlock', { data: { password: 'Test Gate Pass 1' } }); // every other page locks it again
        const page = await ctx.newPage();
        await page.goto(url);
        // A slow machine (the GitHub runner) needs longer than the 30 seconds a wait gets by default.
        if (url === incentiveBase + '/') await page.waitForSelector('#rows tr', { timeout: 90000 }); // it keeps a live connection open, so the network is never idle
        else await page.waitForLoadState('networkidle', { timeout: 90000 });
        await page.waitForTimeout(300);
        await page.evaluate(axeSource);
        const result = await page.evaluate(() => axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'best-practice'] } }));
        const found = result.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].target.join(' ')}`);
        assert.deepStrictEqual(found, [], `${scheme} ${url}`);
        await page.close();
      }
      await ctx.close();
    }
  });
});
