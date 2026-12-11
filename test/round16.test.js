// Round 16 (11 Dec 2026): a fresh reviewer's pass on the agent portal (answers 76, 88 to 96) as a busy agency owner and a team member,
// at 1366 x 768 (then 910 and 2040 wide). Each fault found, fixed, with its check here:
//  1. Commission, "Your earnings": the page has <base href="/">, so the button's bare "#agEarn" left for the home page (Today). It now
//     stays on Commission and scrolls to Your earnings.
//  2. Your earnings, a part payment: NIEC had paid £600 of Nabin's £1,200, yet his row read "Confirmed by NIEC" with "-" and Request
//     offered the whole £1,200 again. The row now says "£600 paid of £1,200, £600 to come" (`paidSoFar` from the server, the agent's
//     own payments only) and Request offers the £600 left. "Your rate: Ask NIEC" beside an amount NIEC already entered (a rate of an
//     intake no longer listed) is gone: "-" there, "Not set yet" where no amount is entered either. A row with Request shows no "-".
//  3. The card's Profile: three lines read "Not given yet" under a tab saying "2 details to send"; the optional one (Gender) now reads
//     "Not given yet (optional)", so the count and the lines agree.
//  4. The card's Mock tab: "0 of 4 done" stood over "Mock 1, Held" (the agent is never sent the feedback the count read); the agent's
//     count is of the mocks its lines call Held.
//  5. The card's Mock tab with no mock booked: no next step. "No mock interview booked. Book one with the Mock Team" opens Booking
//     with the student chosen (`?student=`), for a student Booking lists.
//  6. The Offer Letter read "Not added yet: NIEC adds this" beside an Upload button; now "... NIEC adds this, or upload it if you have it".
//  7. "No agreement uploaded yet." said nothing of what comes next; it now says NIEC puts the signed agreement there and the account
//     manager can send a copy meanwhile.
// Nothing the agent may see changes (never the University Partner, NIEC's rate, the share or payment, CAS and visa dates; answers 94,
// 95); no stored data changes. Made-up demo data only. The browser part needs Playwright.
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

const MAYA = 'row-demo0191'; // Himal Education Hub (demo): Jan 2027, Application Stage, no mock booked
const NABIN = 'row-demo0116'; // Himal's, Sep 2026, Visa Issued, Mock 1 held, £1,200 confirmed and £600 paid (made up)

test('round 16 (2): the earnings statement carries what NIEC paid for each student, the agent\'s own figures only', { timeout: 180000 }, async (t) => {
  const d = await agentDemo(t, { bd: false });
  const ao = await d.client('agentowner');
  const e = (await ao('GET', '/api/agent/earnings')).json;
  const nabin = e.students.find((s) => s.id === NABIN);
  assert.ok(nabin, 'Nabin is on the statement');
  assert.strictEqual(nabin.amount, 1200);
  assert.strictEqual(nabin.paidSoFar, 600, 'the part NIEC paid for him');
  assert.strictEqual(nabin.status, 'Confirmed by NIEC');
  e.students.forEach((s) => assert.strictEqual(typeof s.paidSoFar, 'number'));
  // Still nothing of NIEC's: no partner, no share, no NIEC rate.
  assert.doesNotMatch(JSON.stringify(e), /commissionShare|universityPartner|UNIVERSITY PARTNER|niecRate/i);
  // A team member is still refused (answer 89.4).
  const am = await d.client('agentmember');
  assert.strictEqual((await am('GET', '/api/agent/earnings')).status, 403);
});

// The Mock Team's booking page open (as the demo has it), so Booking lists the agent's students.
const bookingOpen = (dir, write) => {
  const users = JSON.parse(fs.readFileSync(path.join(dir, 'users.json'), 'utf8')).users;
  const bikram = users.find((u) => u.username === 'bikram');
  const slots = [['10:00', '10:30'], ['15:30', '16:00']];
  write('mock-bookings.json', { people: { [bikram.id]: { slug: 'bikram', shown: 'Bikram, Mock Team', teams: 'https://teams.live.com/meet/9300000000000?p=DemoOnly', email: '', minutes: 30, weekly: { 1: slots, 2: slots, 3: slots, 4: slots }, dates: {}, ahead: 30, notice: 60 } }, bookings: [] });
};

test('round 16 (1 to 7): the agent\'s pages and card in the browser', { timeout: 300000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const d = await agentDemo(t, { bd: false, files: bookingOpen });
  const { launchOffline } = require('./helpers/offline-browser');
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const open = async (user, url) => {
    const ctx = await browser.newContext({ baseURL: d.base, viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
    assert.ok((await ctx.request.post('/api/login', { data: { username: user, password: d.PASSWORD } })).ok(), `${user} logs in`);
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) page.errors.push(e.message); });
    await page.goto(url);
    return page;
  };

  // 1, 2 and 7: Commission.
  let page = await open('agentowner', '/agent/commission');
  await page.waitForSelector('#agEarnGo');
  await page.waitForSelector('.ag-st-table');
  await page.click('#agEarnGo');
  await page.waitForTimeout(500);
  assert.match(new URL(page.url()).pathname, /^\/agent\/commission$/, 'Your earnings stays on Commission');
  const at = await page.evaluate(() => ({ y: (document.scrollingElement || document.documentElement).scrollTop + (document.querySelector('main, #view') ? document.querySelector('main, #view').scrollTop : 0), top: document.getElementById('agEarn').getBoundingClientRect().top, h: innerHeight }));
  assert.ok(at.top >= 0 && at.top < at.h / 2, `Your earnings is scrolled to (${JSON.stringify(at)})`);
  const row = page.locator(`.ag-st-table tr[data-id="${NABIN}"]`);
  assert.match(await row.innerText(), /£600 paid of £1,200, £600 to come/);
  assert.doesNotMatch(await page.locator('.ag-st-table').innerText(), /Ask NIEC/);
  assert.strictEqual((await row.locator('td').nth(6).innerText()).trim(), 'Request', 'Request alone, no "-" beside it');
  await row.getByRole('button', { name: 'Request' }).click();
  const win = page.locator('#agPayWin[open]');
  await win.waitFor();
  assert.strictEqual(await win.locator('input[name="amount"]').inputValue(), '600', 'the part still to come');
  assert.match(await win.locator('select[name="student"]').innerText(), /Nabin Karki, Ulster University \(£600 to come\)/);
  await page.keyboard.press('Escape');
  await win.waitFor({ state: 'detached' }).catch(() => win.waitFor({ state: 'hidden' }));
  assert.match(await page.locator('#view').innerText(), /No agreement uploaded yet\. NIEC puts your signed agreement here to download; until then your account manager can send you a copy\./);
  assert.deepStrictEqual(page.errors, []);
  await page.context().close();

  // 3 and 5: Maya's card.
  page = await open('agentowner', `/student?id=${MAYA}`);
  await page.waitForSelector('#sc-tab-profile');
  const tabWords = await page.locator('#sc-tab-profile').innerText();
  const count = Number((/(\d+) details? to send/.exec(tabWords) || [])[1]);
  const plain = await page.locator('.lg-profile dd', { hasText: /^Not given yet$/ }).count();
  assert.strictEqual(plain, count, `"${count} details to send" and ${plain} lines "Not given yet"`);
  assert.strictEqual(await page.locator('.lg-profile dd', { hasText: /^Not given yet \(optional\)$/ }).count(), 1, 'Gender, optional');
  await page.locator('#sc-tab-mock').click();
  const book = page.getByRole('link', { name: 'Book one with the Mock Team' });
  await book.waitFor();
  assert.strictEqual(await book.getAttribute('href'), `/agent/booking?student=${MAYA}`);
  await book.click();
  await page.waitForURL(/\/agent\/booking\?student=/);
  await page.waitForSelector('#agBStu');
  await page.waitForFunction(() => document.getElementById('agBStu').value !== '');
  assert.strictEqual(await page.locator('#agBStu').inputValue(), MAYA, 'Booking opens with the student chosen');
  assert.ok(!(await page.locator('#agBWho').isHidden()), 'with her details shown');
  assert.notStrictEqual(await page.locator('#agBGo').getAttribute('aria-disabled'), 'true');
  assert.deepStrictEqual(page.errors, []);
  await page.context().close();

  // 4 and 6: Nabin's card (the visa received: no booking link).
  page = await open('agentmember', `/student?id=${NABIN}`);
  await page.waitForSelector('#sc-tab-mock');
  await page.locator('#sc-tab-mock').click();
  await page.waitForSelector('.lg-mock-list');
  assert.match(await page.locator('.lg-mock-list').innerText(), /Held/);
  assert.match(await page.locator('#sc-panel').innerText(), /1 of 4 done/, 'the count agrees with the Held line');
  assert.strictEqual(await page.getByRole('link', { name: 'Book one with the Mock Team' }).count(), 0, 'no booking for a student with the visa');
  await page.locator('#sc-tab-application').click();
  const offer = page.locator('.lg-docs .nc-doc', { hasText: 'Offer Letter' }).first();
  await offer.waitFor();
  assert.match(await offer.innerText(), /Not added yet: NIEC adds this, or upload it if you have it/);
  assert.deepStrictEqual(page.errors, []);
  await page.context().close();
});

test('round 16: no long dashes in what this round touched', () => {
  for (const f of ['test/round16.test.js', 'student-details/agent-sic-page.js', 'student-details/agent-sic.js', 'student-details/agent-page.js', 'student-details/student-page.js']) {
    assert.ok(!DASHES.test(read(f)), `${f}: no long dashes`);
  }
});
