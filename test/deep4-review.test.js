// Deep review 4 (10 Dec 2026): the Follow-up Team, Events and marketing, Users and Activity, and Incentive, at 1366, 910 and 2040 px.
//   1. Users: Last login (and Logged-in devices) read in the computer's own time, while Activity shows the same logins in Nepal time: on a
//      computer set to London time a login was "7:32 am" on Users and "1:17 pm" on Activity, and "Today" was that computer's day.
//      Users now reads Nepal time, as Activity (activity-nepal-time.test.js).
//   2. The Follow-up Team's Applying and In Application lists at 910 px (zoom 150%): a paid student's step "✓ Payment" was cut to
//      "✓ Payme" (the 270px column held "Payment" only without its tick). The column now holds every step whole.
//   3. Universities' shortlist tray, for a student recorded before the days were kept per university: the card shows the course of the
//      university named on All Students as submitted (its Application Submission Date), but the tray counted the same course as
//      "1 shortlisted" and offered "Assign to the Application Team", which would give an Apply task for an application already made.
//      The tray now reads the sheet's days as the card does (nothing is written).
//      The Manager's box said "Admin's rights everywhere", but Incentive is Admin's only (answer 65): it now says so.
//   5. Incentive, Payments Received: the date box had the 140px of the amount boxes, so "10 Dec 2026" showed as "10 Dec 20..." at
//      every width. It now holds any day whole.
//   4. Users, Add a person: a branch's access said "Its own students, every column", but a branch never sees the University Partner
//      (answers 68 and 70). It now says so.
// All students and accounts are made up (scripts/demo-data.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const { launchOffline } = require('./helpers/offline-browser');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PASSWORD = 'Demo-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser part skips itself */ }

test('Users, Add a person: a branch is told it does not see the University Partner, the Manager that Incentive is not theirs', () => {
  const users = read('student-details/users.js');
  assert.doesNotMatch(users, /every column/, 'a branch does not see every column (answers 68 and 70)');
  // The Manager has Admin's rights everywhere but Incentive (answer 65); the box said "everywhere".
  assert.match(users, /<b>Manager<\/b><small>Admin's rights everywhere, except the Incentive page and changing, locking or deleting an Admin account\.<\/small>/);
  assert.match(users, /help: `Its own students \(Student Source: \$\{name\} Branch\): the whole card except the University Partner\. Adds students\.`/);
});

function demoFolder() {
  const dir = tempDir('sr360-deep4-');
  const students = path.join(dir, 'student-details');
  fs.mkdirSync(students, { recursive: true });
  fs.mkdirSync(path.join(dir, 'counselor-incentive'), { recursive: true });
  const { buildDemo } = require('../scripts/demo-data');
  const { hashPassword } = require('../shared/accounts');
  const { localDate } = require('../shared/server-utils');
  const demo = buildDemo({ today: localDate() });
  const sheet = demo.workbook.sheets.find((s) => s.rows.some((r) => r && r['APPLICATION STATUS'] === 'Inquiry'));
  const inquiries = sheet.rows.filter((r) => r && r['APPLICATION STATUS'] === 'Inquiry');
  // (2) A student the Follow-up Team sent on, paid and at CAS Stage, with the CAS and the visa to come.
  const paid = inquiries[0];
  Object.assign(paid, { 'APPLICATION STATUS': 'CAS Stage', 'APPLICATION SUBMISSION DATE': '2026-11-20', 'OFFER RECEIVED DATE': '2026-11-28', 'PAYMENT DATE': '2026-12-05' });
  demo.cards[paid._id] = { ...(demo.cards[paid._id] || {}), follow: { via: 'converted', viaBy: 'Sunita Demo', viaAt: '2026-11-15T07:00:00.000Z' },
    options: [{ id: 'deep4paid01', universityId: '', university: 'University of Surrey', course: 'MSc Data Science', applied: '2026-11-20', offer: '2026-11-28', sent: '2026-11-15' }] };
  // (3) A student recorded before the days were kept per university: the course is on the card, its days only on All Students.
  const legacy = inquiries[1];
  Object.assign(legacy, { 'UNIVERSITY NAME': 'University of West London', 'COURSE NAME': 'BSc (Hons) Business Management', 'APPLICATION SUBMISSION DATE': '2025-07-29' });
  demo.cards[legacy._id] = { ...(demo.cards[legacy._id] || {}), options: [{ id: 'deep4legacy1', universityId: '', university: 'University of West London', course: 'BSc (Hons) Business Management', addedAt: '2025-07-07T00:00:00.000Z', addedBy: 'Demo Admin' }] };
  const write = (name, data) => fs.writeFileSync(path.join(students, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  const hash = hashPassword(PASSWORD);
  // (1) 20:30 UTC on 3 Mar 2025 is 2:15 am on 4 Mar 2025 in Nepal (in London it is still 3 Mar, 8:30 pm).
  const person = (username, name, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name, email: '', role, departments, passwordHash: hash, mustChangePassword: false, disabled: false, createdAt: '2025-01-01T00:00:00.000Z', ...extra });
  write('users.json', { users: [person('owner', 'Owner Demo', 'admin', []), person('sunita', 'Sunita Demo', 'staff', ['followup']),
    person('asha', 'Asha Demo', 'staff', ['application'], { lastLoginAt: '2025-03-03T20:30:05.000Z' })] });
  return { students, dir, paid, legacy };
}

test('in the browser: Users in Nepal time, the Follow-up progress whole at 910 px, the tray reads a submitted course as the card does, the payment day whole',
  { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
    const { students, dir, paid, legacy } = demoFolder();
    const port = await freePort();
    const env = { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: students, COUNSELOR_DATA_DIR: path.join(dir, 'counselor-incentive'), INCENTIVE_PASSWORD: 'Made Up Incentive 1', SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' };
    delete env.ANTHROPIC_API_KEY;
    const server = spawn(process.execPath, ['server.js'], { cwd: path.join(ROOT, 'student-details'), env, stdio: 'ignore' });
    t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
    const base = `http://127.0.0.1:${port}`;
    let up = false;
    for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
    assert.ok(up, 'the test server started');
    let browser;
    try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
    t.after(() => browser.close());
    const errors = [];
    const watch = (page) => { page.on('pageerror', (e) => errors.push(e.message)); return page; };

    // 1. Users, on a computer set to London time.
    const owner = await browser.newContext({ viewport: { width: 1366, height: 768 }, timezoneId: 'Europe/London' });
    assert.strictEqual((await owner.request.post(base + '/api/login', { data: { username: 'owner', password: PASSWORD } })).status(), 200);
    const users = watch(await owner.newPage());
    await users.goto(base + '/users');
    const row = users.locator('#panel-people tr', { hasText: 'Asha Demo' }).first();
    await row.waitFor({ timeout: 20000 });
    const login = (await row.locator('td[data-label="Last login"]').textContent()).trim();
    assert.strictEqual(login, '4 Mar 2025, 2:15 am', `Nepal's day and clock, not London's 3 Mar, 8:30 pm (${login})`);

    // 3. Universities' tray for the student whose course the card shows as submitted.
    const unis = watch(await owner.newPage());
    await unis.goto(`${base}/universities?for=${encodeURIComponent(legacy._id)}`);
    const tray = unis.locator('.sl-tray-head');
    await tray.waitFor({ timeout: 30000 });
    await unis.waitForFunction(() => /with the Application Team|shortlisted|Nothing shortlisted/.test((document.querySelector('.sl-tray-head') || {}).textContent || ''), null, { timeout: 20000 });
    const words = (await tray.textContent()).replace(/\s+/g, ' ');
    assert.doesNotMatch(words, /1 shortlisted/, `the submitted course is not on the shortlist (${words})`);
    assert.match(words, /1 with the Application Team/);
    await unis.locator('[aria-label="More for this shortlist"]').evaluate((b) => b.click());
    const menu = (await unis.locator('.sl-tray-head').textContent()).replace(/\s+/g, ' ');
    assert.doesNotMatch(menu, /Assign to the Application Team/, 'nothing to assign: the only course is already submitted');

    // 2. The Follow-up Team's Applying list at 910 px.
    const sunita = await browser.newContext({ viewport: { width: 910, height: 768 } });
    assert.strictEqual((await sunita.request.post(base + '/api/login', { data: { username: 'sunita', password: PASSWORD } })).status(), 200);
    const list = watch(await sunita.newPage());
    await list.goto(base + '/students');
    await list.waitForSelector('#list .fu-row');
    await list.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Applying')).click());
    const track = list.locator('.fu-row.moved', { hasText: paid['FIRST NAME'] || '' }).locator('.fu-track').first();
    await track.waitFor({ timeout: 20000 });
    const steps = await track.evaluate((ol) => [...ol.children].map((li) => ({ text: li.textContent.trim(), cut: li.scrollWidth > li.clientWidth + 0.5 })));
    assert.strictEqual(steps.find((s) => /Payment/.test(s.text)).text.replace(/\s+/g, ' '), '✓ Payment', 'the payment is made: Payment is ticked');
    assert.deepStrictEqual(steps.filter((s) => s.cut).map((s) => s.text), [], 'every step is whole at 910 px');

    // 5. Incentive, Payments Received, at 1366 and 910 px: the day in the date box is whole.
    let inc = null;
    for (const width of [1366, 910]) {
      // (Leaving the page locks Incentive again: the last page is closed and its lock has arrived before the password is given.)
      if (inc) { await inc.close({ runBeforeUnload: true }); await wait(800); }
      assert.strictEqual((await owner.request.post(base + '/incentive/api/unlock', { data: { password: 'Made Up Incentive 1' } })).status(), 200);
      inc = watch(await owner.newPage());
      await inc.setViewportSize({ width, height: 768 });
      await inc.goto(base + '/incentive/');
      await inc.waitForSelector('#payForm .p-date .p-date-text', { state: 'attached', timeout: 20000 });
      for (const day of ['2026-09-28', '2026-11-30', '']) {
        const fit = await inc.evaluate((v) => {
          const input = document.getElementById('payDate');
          input.value = v;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          const text = input.parentElement.querySelector('.p-date-text');
          return { words: text.textContent, need: text.scrollWidth, room: text.clientWidth };
        }, day);
        assert.ok(fit.words, `${width}: the date box says something (${day || 'empty'})`);
        assert.ok(fit.need <= fit.room, `${width}: "${fit.words}" is whole in the date box (${fit.need} <= ${fit.room})`);
      }
    }
    assert.deepStrictEqual(errors, []);
  });
