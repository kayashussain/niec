// Answer 65 (the owner, 8 Dec 2026): "Additional payments still to receive" on the Incentive page, and Incentive for Admin only.
//   - Money still owed beyond the incentives, per intake, many lines (amount, notes, date added, who), each editable and removable.
//   - Net Payable = Net Incentives − TDS (15% of Net Incentives only) + additional payments − previous advance − payments received.
//   - Stored in the intake's entry of advances.json (the same file, backups and Restore as the payments received); old data reads 0.
//   - Only Admin has the Incentive page; the Manager is refused on every route and has no menu link (an exception to answer 35).
// The students and accounts are made up (scripts/demo-data.js); every password here is a test value.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const calc = require('../counselor-incentive/calc');
const { createIncentiveTools } = require('../counselor-incentive/advisor-tools');
const { syncFromWorkbook } = require('../counselor-incentive/incentive-data');
const { hashPassword } = require('../shared/accounts');
const { buildDemo } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const { freePort } = require('./helpers/free-port');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const PASSWORD = 'Made-Up-Password-2026';
const GATE = 'Test Incentive Gate 1';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const html = fs.readFileSync(path.join(__dirname, '..', 'counselor-incentive', 'index.html'), 'utf8');

test('the owner\'s example: 200 net incentive − 30 TDS + 100 additional = 270; no TDS on the additional payment', () => {
  const s = calc.computeSummary([{ enrollmentCommission: 200 }], 0, { additional: [{ amount: 100, notes: 'Bonus' }] });
  assert.strictEqual(s.netCommissions, 200);
  assert.strictEqual(s.tds, 30, 'TDS is 15% of Net Incentives only');
  assert.strictEqual(s.additionalPayments, 100);
  assert.strictEqual(s.netPayable, 270);
});

test('with payments received and an earlier advance, they are taken off after the additional payments are added', () => {
  const s = calc.computeSummary([{ enrollmentCommission: 200 }], 20, {
    additional: [{ amount: 100 }, { amount: '50.25' }],
    payments: [{ date: '2026-12-01', amount: 40 }],
  });
  assert.strictEqual(s.additionalPayments, 150.25);
  assert.strictEqual(s.paymentsReceived, 40, 'an additional payment is never counted as a payment received');
  assert.strictEqual(s.netPayable, 200 - 30 + 150.25 - 20 - 40);
});

test('old data with no additional payments reads zero, and nothing else moves', () => {
  const before = calc.computeSummary([{ enrollmentCommission: 200 }], 0, { payments: [{ date: '2026-12-01', amount: 50 }] });
  assert.strictEqual(before.additionalPayments, 0);
  assert.strictEqual(before.netPayable, 120);
  assert.strictEqual(calc.additionalTotal(undefined), 0);
  assert.strictEqual(calc.additionalTotal([null, { amount: -5 }, { amount: 'x' }]), 0);
});

test('the advisor tools report the additional payments in the Payment Summary', () => {
  const tools = createIncentiveTools({
    getSync: () => syncFromWorkbook({ sheets: [{ id: 's1', name: 'Jan Intake 2027', rows: [{ _id: 'r1', 'FIRST NAME': 'Ram', 'APPLICATION STATUS': 'Visa Issued', 'VISA RECEIVED DATE': '2026-11-03' }] }] }),
    getCommissions: () => ({ r1: { enrollmentCommission: 200 } }),
    getAdvances: () => ({ 'Jan Intake 2027': { additionalPayments: [{ id: 'a1', amount: 100, notes: 'Bonus from Kaplan', addedAt: '2026-12-08T05:00:00Z', addedBy: 'Owner' }] } }),
    getRate: () => null,
  });
  const out = tools.callTool('get_payment_summary', { intake: 'Jan Intake 2027' });
  const text = out.content[0].text;
  assert.match(text, /"additionalPaymentsStillToReceive":100/);
  assert.match(text, /"netPayable":270/);
  assert.match(text, /"notes":"Bonus from Kaplan"/);
});

test('the page: the row, the section, its empty state, the window and the Excel rows say "still to receive", never "received"', () => {
  assert.match(html, /<div class="summary-row add" id="sumAdditionalRow">\s*<span class="label">Additional payments still to receive /);
  // The row sits after TDS and before Payments received; Net Payable stays the last line.
  const tds = html.indexOf('id="sumTds"'); const add = html.indexOf('id="sumAdditional"'); const paid = html.indexOf('id="sumPayments"'); const net = html.indexOf('id="sumNetPayable"');
  assert.ok(tds < add && add < paid && paid < net);
  assert.match(html, /What is still to be paid to you: Net Incentives − TDS \(15% of Net Incentives only\) \+ Additional payments still to receive − Previous advance − Payments received\./);
  assert.match(html, />Additional Payments Still to Receive</);
  assert.match(html, /No additional payments\. Add one when you are owed more than the incentives, with what it is for\./);
  assert.match(html, /<h2 id="additionalDialogTitle">Add a payment still to receive<\/h2>/);
  assert.match(html, /Money you are still owed beyond the incentives \(not a payment you have received\)\./);
  assert.match(html, /maxlength="500"/);
  // Excel: the summary row (an addition) and the list with amount, notes, date added and who.
  assert.match(html, /addExcelSummaryRow\(ws, 'Additional payments still to receive \(\+\)', s\.additionalPayments/);
  assert.match(html, /`Additional Payments Still to Receive · \$\{state\.activeIntake \|\| ''\}`/);
  assert.match(html, /extra\.forEach\(\(p\) => addExcelSummaryRow\(ws, `\$\{p\.notes\} \(added \$\{niceDate\(String\(p\.addedAt \|\| ''\)\.slice\(0, 10\)\)\}\$\{p\.addedBy \? ' by ' \+ p\.addedBy : ''\}\)`, p\.amount\)\)/);
  const tdsRow = html.indexOf("'TDS 15% (-)'"); const addRow = html.indexOf("'Additional payments still to receive (+)'"); const paidRow = html.indexOf("'Payments received (-)'");
  assert.ok(tdsRow < addRow && addRow < paidRow);
  // Remove asks first, in the shared question window (red Remove, Cancel focused first).
  assert.match(html, /NiecUI\.confirm\([^;]*title: 'Remove this payment still to receive\?', confirmText: 'Remove', danger: true/);
});

test('the Manager has no Incentive link (account menu and Ctrl K both read ACCOUNT_LINKS); Admin keeps it', () => {
  const header = fs.readFileSync(path.join(__dirname, '..', 'shared', 'header.js'), 'utf8');
  assert.match(header, /admin: \[\['incentive', '\/incentive\/', 'Incentive'\]\],/);
  assert.match(header, /manager: \[\], \/\/ no Incentive for the Manager/);
  assert.match(header, /paletteLinks = \[\.\.\.links, \.\.\.\(MENU_LINKS\[me\.role\] \|\| \[\]\), \.\.\.\(ACCOUNT_LINKS\[me\.role\] \|\| \[\]\)\]/);
});

async function demoServer(t) {
  const root = tempDir('niec-inc-additional-', t);
  const dir = path.join(root, 'student-details');
  const incentiveDir = path.join(root, 'counselor-incentive');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(incentiveDir);
  const demo = buildDemo({ today: today() });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application'])] });
  // Old data: an intake entry saved before additional payments existed.
  const firstSheet = demo.workbook.sheets[0];
  fs.writeFileSync(path.join(incentiveDir, 'advances.json'), JSON.stringify({ [firstSheet.id]: { previousAdvance: 0, payments: [{ id: 'p1', date: '2026-11-01', amount: 50, note: '' }] } }));
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: incentiveDir, INCENTIVE_PASSWORD: GATE, SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  return { base, dir, incentiveDir, intake: firstSheet.name, sheetId: firstSheet.id };
}

function personAt(base) {
  const jar = {};
  const call = async (url, opts = {}) => {
    const res = await fetch(base + url, { redirect: 'manual', ...opts, headers: { 'Content-Type': 'application/json', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(opts.headers || {}) } });
    res.headers.getSetCookie().forEach((c) => { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); });
    return res;
  };
  const send = (method) => (url, data) => call(url, { method, body: data === undefined ? undefined : JSON.stringify(data) });
  return { call, post: send('POST'), put: send('PUT'), del: send('DELETE') };
}

test('on the server: Admin adds, edits and removes; the checks; Activity; the backup file; the Manager is refused everywhere', { timeout: 90000 }, async (t) => {
  const { base, dir, incentiveDir, intake, sheetId } = await demoServer(t);
  const owner = personAt(base);
  const chief = personAt(base);
  assert.ok((await owner.post('/api/login', { username: 'owner', password: PASSWORD })).ok);
  assert.ok((await chief.post('/api/login', { username: 'chief', password: PASSWORD })).ok);
  const I = encodeURIComponent(intake);
  const url = `/incentive/api/advances/${I}/additional`;

  await t.test('before the password, even Admin is refused', async () => {
    assert.strictEqual((await owner.post(url, { amount: '100', notes: 'x' })).status, 403);
  });
  assert.strictEqual((await owner.post('/incentive/api/unlock', { password: GATE })).status, 200);

  await t.test('old data reads zero: no list in the saved entry, and the payments are untouched', async () => {
    const adv = await (await owner.call('/incentive/api/advances')).json();
    assert.strictEqual(adv[intake].additionalPayments, undefined);
    assert.deepStrictEqual(await (await owner.call(url)).json(), { additionalPayments: [] });
  });

  await t.test('the checks: a bad amount and missing notes are refused, with the box they belong to', async () => {
    for (const amount of ['1400o', '-5', '0', '1e3', '12.345', 'abc', '', '0.00']) {
      const r = await owner.post(url, { amount, notes: 'Bonus' });
      assert.strictEqual(r.status, 400, `"${amount}" is refused`);
      assert.strictEqual((await r.json()).field, 'amount');
    }
    for (const notes of ['', '   ', 'x'.repeat(501)]) {
      const r = await owner.post(url, { amount: '100', notes });
      assert.strictEqual(r.status, 400);
      assert.strictEqual((await r.json()).field, 'notes');
    }
    assert.deepStrictEqual(await (await owner.call(url)).json(), { additionalPayments: [] }, 'nothing was saved');
  });

  let id;
  await t.test('Admin adds one: the date and the name are the server\'s', async () => {
    const r = await owner.post(url, { amount: '1,400.50', notes: '  Bonus from Kaplan for 5 Jan students ', addedBy: 'Someone else', addedAt: '2000-01-01' });
    assert.strictEqual(r.status, 200);
    const { line } = await r.json();
    id = line.id;
    assert.strictEqual(line.amount, 1400.5);
    assert.strictEqual(line.notes, 'Bonus from Kaplan for 5 Jan students');
    assert.strictEqual(line.addedBy, 'owner Demo');
    assert.strictEqual(line.addedAt.slice(0, 4), String(new Date().getFullYear()));
    assert.ok((await owner.post(url, { amount: 100, notes: 'Second' })).ok);
    const saved = JSON.parse(fs.readFileSync(path.join(incentiveDir, 'advances.json'), 'utf8'))[sheetId];
    assert.strictEqual(saved.additionalPayments.length, 2, 'kept in the intake\'s entry of advances.json, by the sheet id');
    assert.strictEqual(saved.payments.length, 1, 'the payments received are untouched');
    assert.ok(fs.existsSync(path.join(incentiveDir, 'advances.backup.json')), 'the rolling backup of advances.json was written first');
  });

  await t.test('a save of the intake\'s other settings keeps the additional payments', async () => {
    assert.ok((await owner.put(`/incentive/api/advances/${I}`, { basicSalary: 80000 })).ok);
    assert.strictEqual((await (await owner.call(url)).json()).additionalPayments.length, 2);
    // The salary never set was the page's default of 70,000: Activity says so, not "0 → 80000" (8 Dec 2026 review).
    await new Promise((r) => setTimeout(r, 300));
    const log = fs.readdirSync(dir).filter((f) => /activity/i.test(f)).map((f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch (e) { return ''; } }).join('\n');
    assert.match(log, /advances › Basic Salary \(per month, NPR\): 70000 → 80000/);
    // A payment received is written in rupees as the page writes it (Rs 20,000.00), like the additional payments' lines.
    assert.ok((await owner.put(`/incentive/api/advances/${I}`, { payments: [{ id: 'p1', date: '2026-11-01', amount: 50, note: '' }, { id: 'p2', date: '2026-11-20', amount: 20000, note: 'second' }], removedPaymentIds: [], lockedRate: { rate: 170, date: '2026-11-20' } })).ok);
    await new Promise((r) => setTimeout(r, 300));
    const log2 = fs.readdirSync(dir).filter((f) => /activity/i.test(f)).map((f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch (e) { return ''; } }).join('\n');
    assert.match(log2, /Payment received: 2026-11-20 · Rs 20,000\.00 · second/);
    assert.strictEqual((await (await owner.call(url)).json()).additionalPayments.length, 2, 'a payments save keeps the additional payments too');
  });

  await t.test('Admin edits and removes; a line that is gone is a 404', async () => {
    const e = await owner.put(`${url}/${id}`, { amount: '1500', notes: 'Bonus from Kaplan, corrected' });
    assert.strictEqual(e.status, 200);
    const edited = (await e.json()).line;
    assert.strictEqual(edited.amount, 1500);
    assert.strictEqual(edited.editedBy, 'owner Demo');
    assert.strictEqual((await owner.put(`${url}/${id}`, { amount: '15x', notes: 'x' })).status, 400);
    assert.strictEqual((await owner.del(`${url}/${id}`)).status, 200);
    assert.strictEqual((await owner.del(`${url}/${id}`)).status, 404);
    const left = (await (await owner.call(url)).json()).additionalPayments;
    assert.deepStrictEqual(left.map((p) => p.notes), ['Second']);
    assert.strictEqual((await owner.post(`/incentive/api/advances/${encodeURIComponent('No such intake')}/additional`, { amount: 1, notes: 'x' })).status, 404);
  });

  await t.test('each add, edit and remove is in Activity', async () => {
    await wait(300);
    const log = fs.readdirSync(dir).filter((f) => /activity/i.test(f)).map((f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch (e) { return ''; } }).join('\n');
    assert.match(log, /Additional payment still to receive added: Rs 1,400\.50 · Bonus from Kaplan for 5 Jan students/);
    assert.match(log, /Additional payment still to receive changed: amount Rs 1,400\.50 → Rs 1,500\.00, notes/);
    assert.match(log, /Additional payment still to receive removed: Rs 1,500\.00 · Bonus from Kaplan, corrected/);
  });

  await t.test('the Manager is refused on every Incentive route, the password and the lock included', async () => {
    assert.strictEqual((await chief.call('/incentive/')).status, 302, 'the page sends the Manager away, as other teams');
    assert.strictEqual((await chief.post('/incentive/api/unlock', { password: GATE })).status, 403, 'even with the right password');
    const routes = [
      ['GET', '/incentive/api/sync'], ['GET', '/incentive/api/commissions'], ['PUT', '/incentive/api/commissions/x'],
      ['GET', '/incentive/api/advances'], ['PUT', `/incentive/api/advances/${I}`], ['GET', '/incentive/api/exchange-rate'],
      ['GET', '/incentive/api/live'], ['POST', '/incentive/api/lock'],
      ['GET', url], ['POST', url], ['PUT', `${url}/any`], ['DELETE', `${url}/any`],
    ];
    for (const [method, route] of routes) {
      const r = await chief.call(route, { method, body: method === 'GET' ? undefined : JSON.stringify({ amount: '1', notes: 'x', basicSalary: 1 }) });
      assert.strictEqual(r.status, 403, `${method} ${route} refuses the Manager`);
      const text = await r.text();
      assert.ok(!/Second/.test(text), 'no line is ever sent to the Manager');
    }
    assert.strictEqual((await (await owner.call(url)).json()).additionalPayments.length, 1, 'nothing the Manager sent was saved');
  });

  await t.test('Activity: Admin sees every Incentive line; the Manager none, in the list, a search, the people, the counts and the pages', async () => {
    const all = await (await owner.call('/api/activity?limit=500')).json();
    const chiefAll = await (await chief.call('/api/activity?limit=500')).json();
    const incentiveLines = all.events.filter((e) => e.app === 'Incentive' || /incentive/i.test(e.action));
    assert.ok(incentiveLines.some((e) => /Additional payment still to receive added/.test((e.changes || []).join(' '))), 'Admin sees the additional payments');
    assert.ok(incentiveLines.some((e) => e.action === 'Opened Incentive'), 'Admin sees the unlock');
    assert.ok(!chiefAll.events.some((e) => e.app === 'Incentive' || /incentive/i.test(e.action)), 'the Manager sees no Incentive line');
    assert.strictEqual(chiefAll.total, all.total - incentiveLines.length, 'the Manager\'s total leaves them out');
    assert.ok(chiefAll.summary.today.changes < all.summary.today.changes, 'the Manager\'s counts leave them out');
    for (const q of ['Additional payment', 'Incentive', 'Kaplan']) {
      assert.strictEqual((await (await chief.call(`/api/activity?q=${encodeURIComponent(q)}`)).json()).total, 0, `a search for "${q}" finds nothing for the Manager`);
    }
    assert.ok((await (await owner.call('/api/activity?q=Kaplan')).json()).total >= 1);
    const changes = await (await chief.call('/api/activity?category=changes&limit=500')).json();
    assert.ok(!changes.events.some((e) => e.app === 'Incentive'), 'nor under the Changes filter');
    const security = await (await chief.call('/api/activity?category=security&limit=500')).json();
    assert.ok(!security.events.some((e) => /incentive/i.test(e.action)), 'nor under Security (the password lines)');
    const paged = await (await chief.call('/api/activity?limit=1&offset=0')).json();
    assert.strictEqual(paged.total, chiefAll.total, 'the pages count the same lines');
  });

  await t.test('Admin still has everything', async () => {
    for (const route of ['/incentive/api/sync', '/incentive/api/commissions', '/incentive/api/advances', url]) {
      assert.strictEqual((await owner.call(route)).status, 200, route);
    }
    assert.strictEqual((await owner.call('/incentive/')).status, 200);
  });
});

test('in the browser: Admin adds, edits and removes in the window; the Manager has no Incentive in the menu', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base } = await demoServer(t);
  const errors = [];
  const login = async (username) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: PASSWORD } })).ok(), `${username} logs in`);
    return ctx;
  };

  const owner = await login('owner');
  assert.ok((await owner.request.post('/incentive/api/unlock', { data: { password: GATE } })).ok());
  const page = await owner.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/incentive/');
  await page.waitForSelector('#additionalAdd');
  await page.waitForFunction(() => document.querySelector('#additionalList').textContent.includes('No additional payments.'));
  const net0 = await page.textContent('#sumNetPayable');

  // The window: title, hint, lines under the title and over the buttons; errors as a short red line under the box.
  await page.click('#additionalAdd');
  const dialog = page.locator('#additionalDialog');
  assert.ok(await dialog.evaluate((d) => d.open));
  assert.strictEqual(await page.textContent('#additionalDialogTitle'), 'Add a payment still to receive');
  const look = await dialog.evaluate((d) => ({
    font: getComputedStyle(d).fontFamily,
    head: getComputedStyle(d.querySelector('.apd-head')).borderBottomWidth,
    foot: getComputedStyle(d.querySelector('.apd-foot')).borderTopWidth,
    save: getComputedStyle(d.querySelector('.apd-save')).backgroundColor,
  }));
  assert.match(look.font, /IBM Plex Sans/);
  assert.ok(parseFloat(look.head) >= 1, 'a line under the title');
  assert.ok(parseFloat(look.foot) >= 1, 'a line over the buttons');
  assert.strictEqual(look.save, 'rgb(22, 101, 52)');
  await page.fill('#additionalAmount', '1400o');
  await page.click('#additionalSave');
  assert.match(await page.locator('#additionalDialog .ui-field-error').first().textContent(), /digits only/);
  assert.strictEqual(await page.locator('#additionalDialog .ui-field-error').count(), 2, 'the notes are required too');
  assert.ok(await dialog.evaluate((d) => d.open), 'nothing is saved with a mistake');
  await page.fill('#additionalAmount', '100');
  await page.fill('#additionalNotes', 'Bonus from Kaplan for 5 Jan students');
  await page.click('#additionalSave');
  await page.waitForFunction(() => !document.querySelector('#additionalDialog').open);
  await page.waitForSelector('[data-additional]');
  assert.match(await page.textContent('#additionalList'), /Bonus from Kaplan for 5 Jan students\s*Added .* by owner Demo/);
  assert.strictEqual(await page.textContent('#sumAdditional'), '100.00');
  const money = (s) => Number(String(s).replace(/,/g, ''));
  assert.strictEqual(money(await page.textContent('#sumNetPayable')), money(net0) + 100, 'Net Payable goes up by the amount, with no TDS taken');

  // Edit opens the same window with the line in it; × and Escape close it.
  await page.click('[data-edit-additional]');
  assert.strictEqual(await page.textContent('#additionalDialogTitle'), 'Edit a payment still to receive');
  assert.strictEqual(await page.inputValue('#additionalAmount'), '100');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#additionalDialog').open);
  await page.click('[data-edit-additional]');
  await page.fill('#additionalAmount', '250.5');
  await page.click('#additionalSave');
  await page.waitForFunction(() => document.querySelector('#sumAdditional').textContent === '250.50');
  await page.click('[data-edit-additional]');
  await page.click('#additionalClose');
  await page.waitForFunction(() => !document.querySelector('#additionalDialog').open);

  // Remove asks first; Cancel keeps it, Remove takes it away.
  await page.click('[data-remove-additional]');
  await page.waitForSelector('dialog.ui-dialog[open]');
  assert.strictEqual(await page.textContent('dialog.ui-dialog h2'), 'Remove this payment still to receive?');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog.ui-dialog'));
  assert.strictEqual(await page.locator('[data-additional]').count(), 1);
  await page.click('[data-remove-additional]');
  await page.click('dialog.ui-dialog .ui-ok');
  await page.waitForFunction(() => document.querySelector('#additionalList').textContent.includes('No additional payments.'));
  assert.strictEqual(await page.textContent('#sumAdditional'), '0.00');
  assert.ok(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'nothing spills sideways at 1366');

  // The Manager: no Incentive in the account menu, and /incentive/ sends them away.
  const chief = await login('chief');
  const cp = await chief.newPage();
  await cp.goto('/today');
  await cp.waitForFunction(() => window.Sr360Header !== undefined || document.querySelector('.niec-account, [class*="account"]'), null, { timeout: 15000 }).catch(() => {});
  await cp.waitForTimeout(800);
  assert.strictEqual(await cp.locator('a[href$="/incentive/"]').count(), 0, 'no Incentive link for the Manager');
  await cp.goto('/incentive/');
  assert.ok(!/\/incentive\//.test(new URL(cp.url()).pathname), 'the Manager is sent away from Incentive');
  const ownerToday = await owner.newPage();
  await ownerToday.goto('/today');
  await ownerToday.waitForTimeout(800);
  assert.ok(await ownerToday.locator('a[href$="/incentive/"]').count() >= 1, 'Admin keeps the Incentive link');
  assert.deepStrictEqual(errors, []);
});

test('the Remove question names the amount in rupees ("Rs 100.00 for …"), as the rest of the page does (8 Dec 2026 review)', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'counselor-incentive', 'index.html'), 'utf8');
  assert.match(page, /NiecUI\.confirm\(`Rs \$\{fmt\(line\.amount\)\} for "/);
});

test('Students Enrolled says which students it counts: a Visa Received Date, not at Withdrawn or Visa Rejected (8 Dec 2026 review)', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'counselor-incentive', 'index.html'), 'utf8');
  assert.match(page, /Students Enrolled <span class="info" title="Students in this intake with a Visa Received Date, leaving out any now at Withdrawn or Visa Rejected/);
  const { visaReceived } = require('../counselor-incentive/incentive-data');
  assert.strictEqual(visaReceived({ 'VISA RECEIVED DATE': '2026-11-02', 'APPLICATION STATUS': 'Withdrawn' }), false);
  assert.strictEqual(visaReceived({ 'VISA RECEIVED DATE': '2026-11-02', 'APPLICATION STATUS': 'Visa Issued' }), true);
});
