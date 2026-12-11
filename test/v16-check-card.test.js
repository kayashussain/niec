// The full check of version 1.6, the student card (4 Dec 2026): the faults it found, fixed. Made-up students and accounts only.
//   1  The Application Team (and every account given the Mock tab) is sent the Mock columns it shows, view only; no Payment, CAS or Visa.
//   3  "Check before saving" warns (never refuses) when the payments add up to more than the Net Fee, and says by how much.
//   9, 10  Additional Discount is "£ or %"; money always with two decimals and the minus before the pound sign.
//   12 All Students refuses what the card's Visa window never allows: Pass with a Visa Refused Date, Fail with a Visa Received Date.
//   In the browser: 2, 4, 5, 6 (printing from the card page and from the All Students side panel), 7 (a document line on a phone),
//   8 (the Profile badge counts what the table marks Missing), 11 (Timeline days), 13 ("Details to check" words), 14 (Their intake);
//   and from the teams' check: a progress step ticked only by its recorded day, the tabs on a phone, the View only notice.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { blankWorkbook } = require('../student-details/workbook');
const Teams = require('../shared/teams');
const Fields = require('../student-details/card-fields');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test skips itself */ }

const S = 'APPLICATION STATUS';
const PASSWORD = 'Made-Up-Password-2026';
const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ID = { owner: 'a0a0a0a0a0a0a0a0', asha: 'd3d3d3d3d3d3d3d3', mina: 'e4e4e4e4e4e4e4e4', sunita: 'f5f5f5f5f5f5f5f5' };
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');

const ROWS = [
  { _id: 'cas1', 'FIRST NAME': 'Sita', 'LAST NAME': 'Testone', [S]: 'CAS Issued', 'STUDENT SOURCE': 'Social Media', 'APPLICATION SUBMISSION DATE': '2025-07-01', 'OFFER RECEIVED DATE': '2025-07-20', 'NOC NUMBER': 'N-1',
    'MOCK SCHEDULE 1': '2025-08-08', 'FEEDBACK 1': 'Clear answers about the course.', 'MOCK SCHEDULE 2': '2025-08-15', 'FEEDBACK 2': 'Ready for the final interview.', 'PRE CAS INTERVIEW': 'Passed',
    'GROSS FEE': '15000', 'PAYMENT DATE': '2025-08-20', 'TUITION FEE DEPOSIT(1st Installment)': '5000', 'CAS REQUESTED DATE': '2025-08-25', 'CAS RECEIVED DATE': '2025-09-01' },
  { _id: 'pay1', 'FIRST NAME': 'Bina', 'LAST NAME': 'Testtwo', [S]: 'Payment Stage', 'STUDENT SOURCE': 'Social Media', 'APPLICATION SUBMISSION DATE': '2025-09-01', 'OFFER RECEIVED DATE': '2025-10-01', 'PRE CAS INTERVIEW': 'Passed', 'GROSS FEE': '14000', SCHOLARSHIP: '3000' },
  { _id: 'vis1', 'FIRST NAME': 'Rina', 'LAST NAME': 'Testthree', [S]: 'Visa Lodge', 'STUDENT SOURCE': 'Social Media', 'APPLICATION SUBMISSION DATE': '2025-09-01', 'OFFER RECEIVED DATE': '2025-10-01', 'PRE CAS INTERVIEW': 'Passed', 'PAYMENT DATE': '2025-10-10', 'TUITION FEE DEPOSIT(1st Installment)': '5000', 'CAS REQUESTED DATE': '2025-10-12', 'CAS RECEIVED DATE': '2025-10-20', 'VISA LODGE DATE': '2025-10-25' },
  // Withdrawn: the Follow-up Team's own student since answer 40.
  { _id: 'wd1', 'FIRST NAME': 'Sagar', 'LAST NAME': 'Testsix', [S]: 'Withdrawn', 'STUDENT SOURCE': 'Social Media' },
  // Sent on by the Follow-up Team to the Application Team: it looks at it, view only (answer 40).
  { _id: 'sent1', 'FIRST NAME': 'Mohan', 'LAST NAME': 'Testseven', [S]: 'Application Stage', 'STUDENT SOURCE': 'Social Media' },
  // At CAS Stage with no Payment Date and no CAS day: the stage alone ticks no step.
  { _id: 'gap1', 'FIRST NAME': 'Kabita', 'LAST NAME': 'Testfive', [S]: 'CAS Stage', 'STUDENT SOURCE': 'Social Media', 'APPLICATION SUBMISSION DATE': '2025-09-01', 'OFFER RECEIVED DATE': '2025-10-01', 'PRE CAS INTERVIEW': 'Passed', 'GROSS FEE': '12000' },
  // An offer with no application day: one line under "Details to check".
  { _id: 'chk1', 'FIRST NAME': 'Hari', 'LAST NAME': 'Testfour', [S]: 'Payment Stage', 'STUDENT SOURCE': 'Social Media', 'OFFER RECEIVED DATE': '2025-10-01', 'PRE CAS INTERVIEW': 'Passed', 'GROSS FEE': '12000' },
];

async function startServer(t, { sheetName } = {}) {
  const root = tempDir('niec-v16check-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const wb = blankWorkbook();
  if (sheetName) wb.sheets[0].name = sheetName;
  const blank = Object.fromEntries(wb.sheets[0].columns.map((c) => [c, '']));
  wb.revision = 1;
  wb.sheets[0].rows = ROWS.map((r) => ({ ...blank, ...r }));
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', wb);
  write('cards.json', { cards: { sent1: { follow: { via: 'converted', viaBy: 'Sunita Demo', viaAt: '2026-11-01T10:00:00.000Z' } } } });
  const hash = hashPassword(PASSWORD);
  const person = (username, name, role, departments) => ({ id: ID[username], username, name, email: '', role, departments, passwordHash: hash, mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'Owner Demo', 'admin', []), person('asha', 'Asha Demo', 'staff', ['application']), person('mina', 'Mina Demo', 'staff', ['mock']), person('sunita', 'Sunita Demo', 'staff', ['followup'])] });
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const send = async (method, url, body, raw) => {
      const res = await fetch(base + url, { method, headers: { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json };
    };
    const call = (method, url, body) => send(method, url, body, false);
    // The same made-up PDF goes into several documents here: said yes to at once (answer 85 asks first; test/answer-85.test.js).
    call.upload = (rowId, key, ext, bytes) => send('POST', `/api/cards/${rowId}/files/${key}?ext=${encodeURIComponent(ext)}&confirm=1`, bytes, true);
    assert.strictEqual((await call('POST', '/api/login', { username, password: PASSWORD })).status, 200, username);
    return call;
  };
  const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  const rowOf = (id) => stored().sheets[0].rows.find((r) => r._id === id);
  return { client, rowOf, base };
}

test('finding 1: the Mock tab\'s columns go to every account that is given the Mock tab, view only; still no Payment, CAS or Visa', { timeout: 120000 }, async (t) => {
  const { client } = await startServer(t);
  const asha = await client('asha');
  const mina = await client('mina');
  const a = await asha('GET', '/api/cards/cas1');
  const m = await mina('GET', '/api/cards/cas1');
  assert.strictEqual(a.status, 200, JSON.stringify(a.json));
  assert.ok(a.json.tabs.tabs.includes('mock') && !a.json.tabs.edit.mock, 'the Application Team views the Mock tab');
  for (const c of Teams.MOCK_COLUMNS) {
    assert.ok(a.json.student.columns.includes(c), `${c} is sent to the Application Team`);
    assert.strictEqual(a.json.student.row[c], m.json.student.row[c], `${c}: the same as the Mock Team sees`);
  }
  assert.strictEqual(a.json.student.row['PRE CAS INTERVIEW'], 'Passed');
  assert.strictEqual(a.json.student.row['FEEDBACK 1'], 'Clear answers about the course.');
  for (const c of Teams.STAGE_TAB_COLUMNS) assert.ok(!(c in a.json.student.row) && !a.json.student.columns.includes(c), `${c} is not sent`);
  assert.ok(!a.json.fees, 'no fee block');
  assert.ok(!JSON.stringify(a.json.student).includes('2025-09-01'), 'no CAS day anywhere in the student');
  // The progress steps that are events come as whether they happened, never a day (the Follow-up list's "Payment made").
  assert.deepStrictEqual(a.json.steps, { paid: true, casAsked: true, cas: true, lodged: false, visa: false });
  assert.deepStrictEqual((await asha('GET', '/api/cards/gap1')).json.steps, { paid: false, casAsked: false, cas: false, lodged: false, visa: false });
  // View only: a change to a mock column is refused.
  assert.strictEqual((await asha('POST', '/api/cards/cas1/sheet', { fields: { 'FEEDBACK 1': 'Changed' } })).status, 403);
});

test('finding 3: payments above the Net Fee are named at "Check before saving", as a warning; nothing is written before Yes', { timeout: 120000 }, async (t) => {
  const { client, rowOf } = await startServer(t);
  const owner = await client('owner');
  const url = '/api/cards/pay1/sheet';
  const fields = { 'PAYMENT DATE': '2025-10-20', 'PAID THROUGH (1ST INSTALLMENT)': 'Flywire', 'TUITION FEE DEPOSIT(1st Installment)': '99999' };
  const before = rowOf('pay1');
  const look = await owner('POST', url, { fields, addPayment: 1, preview: true });
  assert.strictEqual(look.status, 200, JSON.stringify(look.json));
  const warn = (look.json.preview.warnings || []).find((w) => /more than the Net Fee/.test(w));
  assert.ok(warn, JSON.stringify(look.json.preview));
  assert.match(warn, /£99,999\.00/);
  assert.match(warn, /Net Fee \(£11,000\.00\) by £88,999\.00/);
  assert.deepStrictEqual(rowOf('pay1'), before, 'nothing is written by the check');
  // An amount within the Net Fee: no such warning.
  const fine = await owner('POST', url, { fields: { ...fields, 'TUITION FEE DEPOSIT(1st Installment)': '4000' }, addPayment: 1, preview: true });
  assert.ok(!(fine.json.preview.warnings || []).some((w) => /Net Fee/.test(w)));
  // A warning, not a refusal: confirmed, it is saved, and the stage stays.
  const saved = await owner('POST', url, { fields, addPayment: 1, confirmed: true });
  assert.strictEqual(saved.status, 200, JSON.stringify(saved.json));
  assert.strictEqual(rowOf('pay1')['TUITION FEE DEPOSIT(1st Installment)'], '99999');
  assert.strictEqual(rowOf('pay1')[S], 'Payment Stage');
});

test('findings 9 and 10: Additional Discount takes £ or %; money with two decimals and the minus before the pound sign', () => {
  assert.strictEqual(Fields.columnLabel('ADDITIONAL DISCOUNT'), 'Additional discount (£ or %)');
  assert.strictEqual(Fields.pounds(11750), '£11,750.00');
  assert.strictEqual(Fields.pounds(1500.5), '£1,500.50');
  assert.strictEqual(Fields.pounds(-95249.5), '-£95,249.50');
  assert.strictEqual(Fields.pounds(98765432.1), '£98,765,432.10');
  assert.strictEqual(Fields.pounds(0), '£0.00');
  assert.strictEqual(Fields.pounds('x'), '£0.00');
});

test('finding 12: the Interview Result and the visa decision must agree, on All Students as on the card', { timeout: 120000 }, async (t) => {
  const lodged = { [S]: 'Visa Lodge', 'PAYMENT DATE': '2025-10-10', 'CAS RECEIVED DATE': '2025-10-20', 'VISA LODGE DATE': '2025-10-25' };
  const yes = { ...lodged, 'UKVI INTERVIEW': 'Yes' };
  assert.match(Teams.rowProblem(lodged, { ...yes, 'UKVI INTERVIEW RESULT': 'Pass', 'VISA REFUSED DATE': '2025-11-20' }), /Result is Pass, so the visa cannot have a Visa Refused Date/);
  assert.match(Teams.rowProblem(lodged, { ...yes, 'UKVI INTERVIEW RESULT': 'Pass', 'VISA REFUSED DATE': '2025-11-20', [S]: 'Visa Rejected' }), /Result is Pass/);
  assert.match(Teams.rowProblem(lodged, { ...yes, 'UKVI INTERVIEW RESULT': 'Fail', 'VISA RECEIVED DATE': '2025-11-20' }), /Result is Fail, so the visa cannot have a Visa Received Date/);
  assert.match(Teams.rowProblem(lodged, { ...lodged, 'UKVI INTERVIEW RESULT': 'Fail' }), /UKVI Interview is Yes/);
  // What the card allows stays allowed.
  assert.strictEqual(Teams.rowProblem(lodged, { ...yes, 'UKVI INTERVIEW RESULT': 'Pass', 'VISA RECEIVED DATE': '2025-11-20' }), '');
  assert.strictEqual(Teams.rowProblem(lodged, { ...yes, 'UKVI INTERVIEW RESULT': 'Fail', 'VISA REFUSED DATE': '2025-11-20' }), '');
  assert.strictEqual(Teams.rowProblem(lodged, { ...lodged, 'UKVI INTERVIEW': 'No', 'VISA REFUSED DATE': '2025-11-20' }), '');
  // An older row with the contradiction is not blocked by a change elsewhere.
  const old = { ...yes, 'UKVI INTERVIEW RESULT': 'Pass', 'VISA REFUSED DATE': '2025-11-20' };
  assert.strictEqual(Teams.rowProblem(old, { ...old, 'VFS ATTENDED DATE': '2025-10-28' }), '');

  // Admin's save of All Students: refused with plain words, nothing written, no stage moved, no day filled in (since answer 66, 8 Dec
  // 2026, any cell but the stage is refused there, named).
  const { client, rowOf } = await startServer(t);
  const owner = await client('owner');
  const book = (await owner('GET', '/api/data')).json;
  const row = book.sheets[0].rows.find((r) => r._id === 'vis1');
  Object.assign(row, { 'UKVI INTERVIEW': 'Yes', 'UKVI INTERVIEW RESULT': 'Pass', 'VISA REFUSED DATE': '2025-11-20', [S]: 'Visa Rejected' });
  const saved = await owner('POST', '/api/data', { sheets: book.sheets, activeSheetId: book.activeSheetId, baseRevision: book.revision });
  assert.strictEqual(saved.status, 400, JSON.stringify(saved.json));
  assert.match(saved.json.error, /^Rina Testthree, UKVI interview: Only Application Status is changed on All Students\. Change this on the student card\.$/);
  // On the card, the contradiction is refused with the same plain words as before.
  const onCard = await owner('POST', '/api/cards/vis1/sheet', { fields: { 'UKVI INTERVIEW': 'Yes', 'UKVI INTERVIEW RESULT': 'Pass', 'VISA REFUSED DATE': '2025-11-20' }, confirmed: true });
  assert.strictEqual(onCard.status, 400);
  assert.match(onCard.json.error, /The UKVI Interview Result is Pass/);
  const now = rowOf('vis1');
  assert.strictEqual(now[S], 'Visa Lodge');
  assert.strictEqual(now['VISA REFUSED DATE'], '');
  assert.strictEqual(now['UKVI INTERVIEW RESULT'], '');
  // The card's own save says the same.
  const card = await owner('POST', '/api/cards/vis1/sheet', { fields: { 'UKVI INTERVIEW': 'Yes', 'UKVI INTERVIEW RESULT': 'Fail', 'VISA RECEIVED DATE': '2025-11-20' }, confirmed: true });
  assert.strictEqual(card.status, 400);
  assert.match(card.json.error, /Result is Fail/);
});

test('in the browser: printing the card, the Profile badge, Timeline days, Details to check, a document line on a phone, Their intake', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { client, base } = await startServer(t, { sheetName: 'Jan Intake 2025' });
  const owner = await client('owner');
  // A saved day, so the Timeline has a "Details changed" line with a day in it; an uploaded receipt for the phone check.
  assert.strictEqual((await owner('POST', '/api/cards/cas1/sheet', { fields: { 'VISA LODGE DATE': '2025-09-10' }, confirmed: true })).status, 200);
  assert.strictEqual((await owner.upload('cas1', 'payment-receipt-1st-installment', '.png', PNG)).status, 200);

  const ctxFor = async (opts = {}) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 }, ...opts });
    assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
    return ctx;
  };
  const ctx = await ctxFor();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const openTab = async (p, root, name) => { await root.locator(`#sc-tab-${name}`).evaluate((b) => b.click()); await p.waitForTimeout(300); };

  // 8: the Profile badge counts exactly what the table marks "Missing"; Gender, which is optional, says "Not added".
  await page.goto('/student?id=chk1');
  await page.waitForSelector('#sc-tab-profile');
  const prof = await page.evaluate(() => ({
    badge: Number(document.querySelector('#sc-tab-profile').dataset.missing || 0),
    missing: document.querySelectorAll('.lg-profile .nc-v.is-missing').length,
    gender: [...document.querySelectorAll('.lg-profile .nc-k')].find((d) => d.textContent === 'Gender').nextElementSibling.textContent,
  }));
  assert.ok(prof.missing > 0);
  assert.strictEqual(prof.badge, prof.missing, JSON.stringify(prof));
  assert.strictEqual(prof.gender, 'Not added');
  // 13: "Details to check" names the buttons the card has.
  const foot = await page.locator('.sc-checks-foot').textContent();
  assert.strictEqual(foot, 'Wrong? Correct it with Edit on the tab it belongs to, or on All Students.');

  // Teams 5: at CAS Stage with no payment recorded, the Payment tab is not ticked (a stage is not an event), and the stage is named.
  await page.goto('/student?id=gap1');
  await page.waitForSelector('#sc-tab-payment');
  const steps = await page.evaluate(() => ({ head: document.querySelector('.nc-pill').textContent, ticked: document.querySelector('#sc-tab-payment .nc-tab-dot').classList.contains('is-done') }));
  assert.deepStrictEqual(steps, { head: 'CAS Stage', ticked: false });

  // 10 and 11: money with two decimals; a day in "Details changed" as the card writes days.
  await page.goto('/student?id=cas1');
  await page.waitForSelector('#sc-tab-payment');
  await openTab(page, page, 'payment');
  const money = await page.locator('.lg-payment').textContent(); // the four parts, then Net Fee, Paid and Remaining (their own list since 11 Dec 2026)
  assert.ok(money.includes('£15,000.00') && money.includes('£5,000.00') && money.includes('£10,000.00'), money);
  await openTab(page, page, 'visa');
  const diff = await page.locator('.nc-diff').first().textContent();
  assert.match(diff, /10 Sept? 2025/);
  assert.ok(!/2025-09-10/.test(diff), diff);

  // 2, 4, 5: the card page on paper: every amount, no button, note box, contact buttons or "Skip to content"; the tab strip fits A4.
  await openTab(page, page, 'payment');
  const printedText = async (p) => {
    const pdf = await p.pdf({ format: 'A4' });
    return pdf.length;
  };
  assert.ok(await printedText(page) > 1000);
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 794, height: 1123 });
  const paper = await page.evaluate(() => {
    const shown = (sel) => [...document.querySelectorAll(sel)].some((n) => n.getClientRects().length > 0);
    const strip = document.querySelector('.nc-tabs').getBoundingClientRect();
    return {
      buttons: shown('#view .btn') || shown('#view .nc-btn') || shown('#view .nc-link'), note: shown('.nc-compose'), foot: false, skip: shown('.niec-skip'), reach: shown('.nc-reach'),
      tabsInside: [...document.querySelectorAll('.nc-tab')].every((b) => b.getBoundingClientRect().right <= strip.right + 1 && b.getClientRects().length > 0),
      remaining: document.querySelector('.lg-payment .nc-money-sum').textContent.includes('Remaining'),
    };
  });
  assert.deepStrictEqual(paper, { buttons: false, note: false, foot: false, skip: false, reach: false, tabsInside: true, remaining: true });
  await page.emulateMedia({ media: 'screen' });
  await page.setViewportSize({ width: 1440, height: 900 });

  // 2: from the All Students side panel the page prints the whole card in place of everything else, and is put back after.
  await page.goto('/students');
  await page.waitForFunction(() => window.CardDrawer);
  await page.evaluate(() => window.CardDrawer.open('cas1'));
  const frame = page.frameLocator('aside.p-drawer iframe');
  await frame.locator('#sc-tab-payment').waitFor();
  await openTab(page, frame, 'payment');
  const during = await page.evaluate(() => {
    const before = [...document.styleSheets].filter((s) => s.disabled).length;
    window.dispatchEvent(new Event('beforeprint'));
    const copy = document.querySelector('.p-drawer-print');
    const out = {
      copy: Boolean(copy), fees: copy ? copy.textContent.includes('Remaining') && copy.textContent.includes('£10,000.00') : false,
      drawerShown: document.querySelector('aside.p-drawer').getClientRects().length > 0, student: document.body.classList.contains('p-student'),
    };
    window.dispatchEvent(new Event('afterprint'));
    out.after = { copy: Boolean(document.querySelector('.p-drawer-print')), added: document.querySelectorAll('style[data-card-print]').length, disabled: [...document.styleSheets].filter((s) => s.disabled).length - before, student: document.body.classList.contains('p-student'), drawer: document.querySelector('aside.p-drawer').getClientRects().length > 0 };
    return out;
  });
  assert.deepStrictEqual(during, { copy: true, fees: true, drawerShown: false, student: true, after: { copy: false, added: 0, disabled: 0, student: false, drawer: true } });
  assert.ok((await page.pdf({ format: 'A4' })).length > 1000, 'and a real print of the page runs through the same steps');
  assert.strictEqual(await page.evaluate(() => Boolean(document.querySelector('.p-drawer-print'))), false);

  // 6: a Dark mode chosen before the light-only change (5 Dec 2026) is forgotten; paper is light.
  const darkCtx = await ctxFor();
  await darkCtx.addInitScript(() => { try { localStorage.setItem('sr360Theme', 'dark'); } catch (e) { /* light */ } });
  const dark = await darkCtx.newPage();
  await dark.goto('/student?id=cas1');
  await dark.waitForSelector('#sc-tab-payment');
  const themes = await dark.evaluate(() => {
    const t0 = document.documentElement.getAttribute('data-theme');
    window.dispatchEvent(new Event('beforeprint'));
    const t1 = document.documentElement.getAttribute('data-theme');
    window.dispatchEvent(new Event('afterprint'));
    return [t0, t1, document.documentElement.getAttribute('data-theme'), localStorage.getItem('sr360Theme')];
  });
  // Light mode only (the owner, 5 Dec 2026): a Dark mode chosen before is forgotten, and printing stays light.
  assert.deepStrictEqual(themes, ['light', 'light', 'light', null]);
  await darkCtx.close();

  // 7, Teams 6 and 7 on the owner's screen (desktop only, 1366 x 768, the owner 6 Dec 2026): an uploaded document keeps its icon and
  // words on one line; the Follow-up Team's three tabs fit, and View only is a note apart from them.
  const laptop = await ctxFor({ viewport: { width: 1366, height: 768 } });
  const lp = await laptop.newPage();
  await lp.goto('/student?id=cas1');
  await lp.waitForSelector('#sc-tab-payment');
  await openTab(lp, lp, 'payment');
  const line = await lp.evaluate(() => {
    const li = document.querySelector('li.nc-doc.is-up');
    const ico = li.querySelector('.nc-doc-ico').getBoundingClientRect();
    const words = li.querySelector('.nc-doc-words').getBoundingClientRect();
    return { beside: words.left >= ico.right, sameLine: Math.abs(words.top - ico.top) < ico.height };
  });
  assert.deepStrictEqual(line, { beside: true, sameLine: true });
  await laptop.close();
  const appLaptop = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await appLaptop.request.post('/api/login', { data: { username: 'sunita', password: PASSWORD } })).ok());
  const ap = await appLaptop.newPage();
  await ap.goto('/student?id=sent1');
  await ap.waitForSelector('#sc-tab-mock');
  await openTab(ap, ap, 'application');
  const strip = await ap.evaluate(() => {
    const s = document.querySelector('.nc-tabs'); const r = s.getBoundingClientRect();
    const vo = document.querySelector('.sc-viewonly');
    return { fits: s.scrollWidth <= s.clientWidth + 1 && [...s.querySelectorAll('.nc-tab')].every((b) => b.getBoundingClientRect().left >= r.left - 1 && b.getBoundingClientRect().right <= r.right + 1), apart: vo ? vo.getBoundingClientRect().top - r.bottom : null };
  });
  assert.strictEqual(strip.fits, true);
  assert.ok(strip.apart >= 10, JSON.stringify(strip));
  await appLaptop.close();

  // 14: Find course for a student whose intake has passed: no tile is called "Their intake", and the words say it has passed.
  await page.goto('/universities?for=cas1');
  await page.waitForSelector('.ic-ask');
  const ask = await page.evaluate(() => ({ tag: document.querySelectorAll('.ic-tag.is-student').length, help: document.querySelector('.ic-help.ic-for').textContent }));
  assert.strictEqual(ask.tag, 0);
  assert.match(ask.help, /their intake \(Jan Intake 2025\) has passed: the next intake is suggested/);
  assert.deepStrictEqual(errors, []);
});
