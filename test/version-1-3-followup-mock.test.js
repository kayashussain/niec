// Version 1.3, round 2: the Follow-up list keeps the leads of earlier intakes, Bookings lists the Mock Stage students with no mock
// booked yet (to look at only), and the sheet tidies its rows only when the data changed, not on every search keystroke.
// All students are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const Teams = require('../shared/teams');
const { atStage, proofFor } = require('./helpers/stage-proof');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser part skips itself */ }
const S = 'APPLICATION STATUS';
const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
// A sheet id made now, so the sheet counts as the newest intake (shared/teams.js newestSheet).
const newSheetId = () => `sheet-${Date.now().toString(36)}abcde`;

async function boot(t) {
  const dir = tempDir('sr360-1-3-fm-', t);
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COURSE_WATCH: 'off', PARTNER_REFRESH: 'off' };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  // Up to 60 seconds for the server to start (15 was sometimes not enough with the whole suite running at once).
  let serverUp = false;
  for (let i = 0; i < 240 && !serverUp; i += 1) { try { serverUp = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!serverUp) await wait(250); }
  assert.ok(serverUp, 'the test server started');
  const person = () => { let cookie = ''; return async (method, url, body) => {
    const res = await fetch(base + url, { method, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const tx = await res.text(); let json = null; try { json = JSON.parse(tx); } catch (e) { /* not JSON */ }
    return { status: res.status, json, text: tx };
  }; };
  const admin = person();
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  await admin('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' });
  await admin('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' });
  const login = async (username, fields) => {
    const made = (await admin('POST', '/api/users', { username, name: username, email: '', ...fields })).json;
    const p = person();
    await p('POST', '/api/login', { username, password: made.temporaryPassword });
    await p('POST', '/api/login/new-password', { password: 'Team-Strong-2026' });
    return p;
  };
  let n = 0;
  const add = async (first, stage = 'Inquiry') => {
    n += 1;
    return (await admin('POST', '/api/students/new', { stage, fields: { 'FIRST NAME': first, 'LAST NAME': 'Demo', 'CONTACT NUMBER': `98000${String(n).padStart(5, '0')}`, 'STUDENT SOURCE': 'Visitor' } })).json.id;
  };
  // Changes the workbook as Admin does on All Students.
  const editBook = async (fn) => {
    const wb = (await admin('GET', '/api/data')).json;
    fn(wb);
    const out = await admin('POST', '/api/data', { baseRevision: wb.revision, sheets: wb.sheets, activeSheetId: wb.activeSheetId });
    assert.strictEqual(out.status, 200, JSON.stringify(out.json));
  };
  const setCells = (changes) => editBook((wb) => wb.sheets.forEach((sh) => sh.rows.forEach((r) => { if (changes[r._id]) Object.assign(r, changes[r._id]); })));
  return { dir, admin, login, add, editBook, setCells, person, base };
}

// ---- Q3: the Follow-up Team keeps the Inquiry and Defer students of earlier intakes ----

test('on an earlier intake the Follow-up Team has exactly what it has on the newest: its stages, Remarks, the colour, its own moves', () => {
  const fu = { role: 'staff', departments: ['followup'] };
  const cols = ['REMARKS', 'FIRST NAME', 'EMAIL', 'CONTACT NUMBER', 'STUDENT SOURCE', 'UNIVERSITY NAME', 'MOCK SCHEDULE 1', 'PAYMENT DATE', 'VISA RECEIVED DATE'];
  const row = (id, stage, sheet) => Object.assign({ _id: id, [S]: stage, 'FIRST NAME': id }, Object.fromEntries(cols.slice(1).map((c) => [c, sheet === 'old' && c === 'FIRST NAME' ? id : ''])));
  const book = () => ({ sheets: [
    { id: 'sheet-hidden', name: 'Sep 2026', hidden: true, columns: [S, ...cols], rows: [row('hid', 'Inquiry')] },
    { id: 'sheet-1', name: 'Jan 2027', columns: [S, ...cols], rows: [row('oInq', 'Inquiry', 'old'), row('oDef', 'Defer', 'old'), row('oMock', 'Mock Stage', 'old'), row('oWd', 'Withdrawn', 'old')] },
    { id: newSheetId(), name: 'May 2027', columns: [S, ...cols], rows: [row('nInq', 'Inquiry'), row('nDef', 'Defer'), row('nApp', 'Application Stage')] },
  ] });
  const wb = book();
  const view = Teams.viewFor(fu, wb);
  assert.deepStrictEqual(view.sheets.map((s) => [s.name, s.rows.map((r) => r._id)]), [['Jan 2027', ['oInq', 'oDef', 'oWd']], ['May 2027', ['nInq', 'nDef']]], 'only its own stages (Withdrawn of every intake too, answer 41), and never a hidden intake');
  const [oldSheet, newSheet] = [wb.sheets[1], wb.sheets[2]];
  // The same answers for a student of the earlier intake as for one of the newest, column by column and move by move.
  const answers = (sheet, r) => ({
    inView: Teams.inView(fu, wb, sheet.id, r), color: Teams.canColor(fu, r), del: Teams.canDelete(fu, r),
    edit: cols.map((c) => Teams.canEdit(fu, c, r)),
    moves: Teams.ALL_STATUSES.map((to) => Teams.checkMove(fu, r, to).ok),
  });
  assert.deepStrictEqual(answers(oldSheet, oldSheet.rows[0]), answers(newSheet, newSheet.rows[0]), 'an Inquiry student');
  assert.deepStrictEqual(answers(oldSheet, oldSheet.rows[1]), answers(newSheet, newSheet.rows[1]), 'a Defer student');
  assert.deepStrictEqual(answers(oldSheet, oldSheet.rows[0]).edit, cols.map((c) => c === 'REMARKS' || c === 'STUDENT SOURCE' || c === 'UNIVERSITY NAME'), 'Remarks, the Student Source (answer 64) and University and Course (answer 68), on the card only');
  assert.strictEqual(Teams.inView(fu, wb, oldSheet.id, oldSheet.rows[2]), false, 'a Mock Stage student of the earlier intake is not theirs');
  assert.strictEqual(Teams.inView(fu, wb, 'sheet-hidden', wb.sheets[0].rows[0]), false, 'a hidden intake stays closed');

  // A save of the earlier intake: Remarks and the colour are kept; any other column is refused; a new student there is refused by the
  // server (new students go on the newest intake only), and the team still deletes nobody.
  const mine = JSON.parse(JSON.stringify(view));
  mine.sheets[0].rows[0].REMARKS = 'Wants to start in May';
  mine.sheets[0].rows[1]._color = 'green';
  const ok = Teams.teamChanges(fu, view, mine);
  assert.deepStrictEqual(ok.errors, []);
  assert.deepStrictEqual(ok.changes.map((c) => [c.rowId, c.col]), [['oInq', 'REMARKS'], ['oDef', '_color']]);
  const bad = JSON.parse(JSON.stringify(view));
  bad.sheets[0].rows[0].EMAIL = 'someone@example.com';
  bad.sheets[0].rows[0][S] = 'Mock Stage';
  bad.sheets[0].rows.pop();
  const refused = Teams.teamChanges(fu, view, bad);
  assert.ok(refused.errors.some((e) => /can't change Email/.test(e)), refused.errors.join(' | '));
  assert.ok(refused.errors.some((e) => /can't move a student from Inquiry to Mock Stage/.test(e)), refused.errors.join(' | '));
  assert.ok(refused.errors.some((e) => /Only Admin can delete/.test(e)), refused.errors.join(' | '));
  assert.ok(read('student-details/server.js').includes('New students go on the newest only.'));
});

test('the follow-up list: the leads of every visible intake, each with its intake, and the card opens', { timeout: 120000 }, async (t) => {
  const { admin, login, add, editBook, setCells } = await boot(t);
  const fu = await login('ram', { departments: ['followup'] });
  const janInq = await add('Janaki');
  const janDef = await add('Dipak');
  const janWd = await add('Withdrew');
  const janMock = await add('Mohan', 'Mock Stage');
  await setCells({ [janDef]: { [S]: 'Defer' } });
  assert.strictEqual((await fu('POST', `/api/followup/${janWd}`, { action: 'withdraw', text: 'Joined another office', reason: 'Chose another consultancy' })).status, 200);
  // Admin starts the next intake. (A sheet can no longer be hidden on the server, workbook.js; the hidden case is tested above.)
  await editBook((wb) => { wb.sheets.push({ id: newSheetId(), name: 'May 2099', columns: wb.sheets[0].columns, rows: [] }); });
  const mayInq = await add('Maya');
  const data = (await fu('GET', '/api/followup')).json;
  assert.strictEqual(data.intake, 'May 2099', 'the newest intake is still named first');
  const by = Object.fromEntries(data.students.map((s) => [s.id, s]));
  assert.deepStrictEqual(Object.keys(by).sort(), [janInq, janDef, janWd, mayInq].sort(), 'the leads of the earlier intake stay; Mock Stage does not');
  assert.strictEqual(by[janInq].intake, 'Sheet1'); assert.strictEqual(by[janInq].current, false);
  assert.strictEqual(by[mayInq].intake, 'May 2099'); assert.strictEqual(by[mayInq].current, true);
  assert.strictEqual(by[janDef].state, 'defer');
  assert.strictEqual(by[janWd].state, 'out', 'the Stopped list keeps its earlier intake too');
  assert.ok(!by[janMock]);
  // Worked as on the newest intake: a note with the next date, the tag, and the card.
  assert.strictEqual(by[janInq].canNote, true); assert.strictEqual(by[janInq].canTag, true);
  assert.strictEqual((await fu('POST', `/api/followup/${janInq}`, { action: 'note', text: 'Will start in May', next: day(3) })).status, 200);
  assert.strictEqual((await fu('POST', `/api/followup/${janInq}`, { action: 'tag', tag: 'Interested' })).status, 200);
  const after = (await fu('GET', '/api/followup')).json.students.find((s) => s.id === janInq);
  assert.strictEqual(after.state, 'ok'); assert.strictEqual(after.tag, 'Interested');
  for (const id of [janInq, janDef, janWd]) assert.strictEqual((await fu('GET', `/api/cards/${id}`)).status, 200, id);
  assert.ok([403, 404].includes((await fu('GET', `/api/cards/${janMock}`)).status), 'a student at another stage stays closed');
  // Their sheet holds the same students: the earlier intake with only its own students (Inquiry, Defer, Hold, Withdrawn: answers 40, 41).
  const sheets = (await fu('GET', '/api/data')).json.sheets;
  assert.deepStrictEqual(sheets.map((s) => [s.name, s.rows.map((r) => r._id).sort()]), [['Sheet1', [janInq, janDef, janWd].sort()], ['May 2099', [mayInq]]]);
  // The page names each row's intake.
  assert.match(read('student-details/followup-page.js'), /if \(s\.intake\) who\.append\(el\('span', 'fu-from'/);
});

// ---- Q4: Bookings lists the Mock Stage students with no mock booked yet ----

test('Bookings: "No mock booked yet" lists the Mock Stage students with nothing booked or held, oldest first, and writes nothing', { timeout: 120000 }, async (t) => {
  const { dir, admin, login, editBook, setCells, person } = await boot(t);
  const blankOf = (wb) => Object.fromEntries(wb.sheets[0].columns.map((c) => [c, '']));
  await editBook((wb) => {
    const blank = blankOf(wb);
    // (Version 1.6: past Application Stage a student needs the university, course, application day and offer; atStage gives them.)
    const r = (id, first, stage, extra = {}) => ({ ...blank, ...atStage(stage, { _id: id, 'FIRST NAME': first, 'LAST NAME': 'Example', EMAIL: `${id}@example.com`, ...extra }) });
    const ready = proofFor('Mock Stage');
    wb.sheets[0].rows = [
      r('row-early', 'Bina', 'Mock Stage'), // at Mock Stage before any timeline: counts as the longest waiting
      r('row-anil', 'Anil', 'Application Stage', { ...ready, 'UNIVERSITY NAME': 'Made-up University', 'COURSE NAME': 'MSc Test' }),
      r('row-zara', 'Zara', 'Application Stage', ready),
      r('row-held', 'Hari', 'Mock Stage', { 'MOCK SCHEDULE 1': '2026-11-20' }), // a mock held: not this list
      r('row-mina', 'Mina', 'Mock Stage'), // booked below: not this list
      r('row-app', 'Asha', 'Application Stage'), // not at Mock Stage
    ];
  });
  // Zara comes to Mock Stage first, Anil later: Zara has waited longer, whatever the names' order.
  await setCells({ 'row-zara': { [S]: 'Mock Stage' } });
  await wait(20);
  await setCells({ 'row-anil': { [S]: 'Mock Stage' } });
  const mock = await login('bikram', { departments: ['mock'] });
  assert.strictEqual((await mock('POST', '/api/bookings/setup', { teams: 'https://teams.live.com/meet/9300000000000', slug: 'bikram', shown: 'Bikram, Mock Team', email: '' })).status, 200);
  const all = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [['08:00', '20:00']]]));
  assert.strictEqual((await mock('POST', '/api/bookings/slots', { minutes: 30, ahead: 7, notice: 60, weekly: all, dates: {} })).status, 200);
  const student = person();
  const d = (await student('GET', '/api/book/bikram')).json.days[1];
  assert.strictEqual((await student('POST', '/api/book/bikram', { day: d.day, time: d.times[0].time, name: 'Mina Example', email: 'row-mina@example.com', phone: '' })).status, 200);

  const before = { data: fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), bookings: fs.readFileSync(path.join(dir, 'mock-bookings.json'), 'utf8') };
  const page = (await mock('GET', '/api/bookings')).json;
  assert.deepStrictEqual(page.unbooked.map((s) => s.rowId), ['row-early', 'row-zara', 'row-anil'], 'oldest first');
  assert.strictEqual(page.unbooked[2].university, 'Made-up University');
  assert.ok(page.unbooked[1].since && page.unbooked[1].since <= page.unbooked[2].since);
  assert.strictEqual(page.unbooked[0].since, '');
  // Read only: no task, no email, nothing written.
  assert.strictEqual(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), before.data);
  assert.strictEqual(fs.readFileSync(path.join(dir, 'mock-bookings.json'), 'utf8'), before.bookings);
  for (const id of ['row-early', 'row-zara', 'row-anil']) {
    const card = (await admin('GET', `/api/cards/${id}`)).json.card;
    assert.deepStrictEqual(card.tasks || [], [], `no task for ${id}`);
  }
  // Admin sees the same students; once a mock is booked the student leaves the list.
  assert.deepStrictEqual((await admin('GET', '/api/bookings')).json.unbooked.map((s) => s.rowId), ['row-early', 'row-zara', 'row-anil']);
  assert.strictEqual((await student('POST', '/api/book/bikram', { day: d.day, time: d.times[1].time, name: 'Zara Example', email: 'row-zara@example.com', phone: '' })).status, 200);
  assert.deepStrictEqual((await mock('GET', '/api/bookings')).json.unbooked.map((s) => s.rowId), ['row-early', 'row-anil']);
  // The page draws it as one more list card, each name opening the student card.
  const js = read('student-details/bookings-page.js');
  assert.ok(js.includes("listCard('No mock booked yet'"));
  assert.ok(js.includes("h('a', { href: `/student?id=${encodeURIComponent(s.rowId)}` }, s.name)"));
});

// ---- Q11: the sheet tidies only when the data changed ----

test('the sheet skips its tidying on a search or filter redraw, and runs it on every other redraw', () => {
  const app = read('student-details/app.js');
  const body = app.slice(app.indexOf('function renderBody()'), app.indexOf('\n  }\n', app.indexOf('function renderBody()')));
  assert.match(body, /const tidy = !viewOnlyRedraw \|\| !tidyIsCurrent\(\);\n\s*if \(tidy\) \{\n\s*autoMoveDeferredRows\(\);\n\s*autoGroupRows\(\);\n\s*updateCalculated\(\);/);
  assert.match(body, /if \(tidy\) \{\n\s*viewDupPhones = duplicatePhones\(rows, WHATSAPP_COL\);[^\n]*\n\s*tidiedOn = tidyState\(\);/);
  assert.ok(app.includes('searchTimer = setTimeout(renderView, 150);'), 'the search');
  assert.ok(app.includes("cameFromEl.addEventListener('change', () => { cameFrom = cameFromEl.value; renderView(); });"), 'came from');
  // Every change to the data counts, also on a view-only account (which never saves).
  for (const fn of ['function markDirty()', 'function markDirtyAndSaveNow()']) {
    const f = app.slice(app.indexOf(fn), app.indexOf('\n  }\n', app.indexOf(fn)));
    assert.ok(f.indexOf('dataGen += 1;') > 0 && f.indexOf('dataGen += 1;') < f.indexOf('if (isViewOnly()) return;'), fn);
  }
});

test('in the browser: a search does not tidy the sheet again, an edit does, and the result is the same', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(async () => { await browser.close(); });
  const { base, admin } = await boot(t);
  const wb = (await admin('GET', '/api/data')).json;
  const sheet = wb.sheets[0];
  const blank = Object.fromEntries(sheet.columns.map((c) => [c, '']));
  // 600 students; two share a phone number, so the duplicate mark shows.
  sheet.rows = Array.from({ length: 600 }, (_, i) => ({ ...blank, ...atStage(i % 3 ? 'Mock Stage' : 'Inquiry', { _id: `row-q11-${i}`, 'FIRST NAME': `Student${i}`, 'LAST NAME': 'Test', 'CONTACT NUMBER': `98${String(10000000 + i).padStart(8, '0')}`, 'UNIVERSITY PARTNER': i % 5 ? '' : 'Partner A' }) }));
  sheet.rows[1]['CONTACT NUMBER'] = sheet.rows[2]['CONTACT NUMBER'];
  assert.strictEqual((await admin('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision })).status, 200);

  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 } });
  const code = await ctx.request.post('/api/login', { data: { username: 'owner', password: 'Strong-Pass-2026' } });
  assert.ok(code.ok());
  // Counts the tidy: duplicatePhones runs once in each tidy and nowhere else on the sheet.
  await ctx.addInitScript(() => {
    let held;
    window.tidyRuns = 0;
    Object.defineProperty(window, 'NiecCalc', {
      configurable: true,
      get: () => held,
      set: (v) => { const real = v.duplicatePhones; held = { ...v, duplicatePhones: (...a) => { window.tidyRuns += 1; return real(...a); } }; },
    });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/students');
  await page.waitForSelector('#body tr:not(.pad-row)');
  await page.waitForFunction(() => window.tidyRuns > 0);
  const runs = () => page.evaluate(() => window.tidyRuns);
  const search = async (q) => { await page.fill('#search', q); await wait(400); };
  const shown = () => page.$$eval('#body tr:not(.pad-row)', (trs) => trs.map((tr) => tr.textContent));
  const order = () => page.$$eval('#body tr:not(.pad-row)', (trs) => trs.slice(0, 40).map((tr) => tr.dataset.rowIdx));
  const firstOrder = await order();

  let n = await runs();
  await search('Student12');
  assert.ok((await shown()).length > 0 && (await shown()).every((x) => x.includes('Student12')), 'the search works');
  await search('Student1');
  await search('');
  assert.strictEqual(await runs(), n, 'three searches, no tidy');
  assert.deepStrictEqual(await order(), firstOrder, 'the same rows in the same order');

  // An edit (since answer 66, 8 Dec 2026, a stage: the one cell All Students changes) redraws only its row; the next search then tidies
  // once, because the data changed.
  const colAt = (col) => page.$$eval('#headerRow th', (ths, c) => ths.findIndex((th) => th.dataset.col === c), col);
  const edit = async (cell, value) => {
    await cell.locator('.sel-face, select').first().click();
    if (await page.evaluate(() => CSS.supports('appearance', 'base-select'))) await cell.locator(`select option[value="${value}"]`).click();
    else await cell.locator('select').selectOption(value);
    await page.waitForSelector('.eg-box');
    await page.click('.eg-ok');
    await wait(300);
  };
  const editedId = await page.locator('#body tr:not(.pad-row)').first().evaluate((tr) => tr.dataset.rowIdx);
  const editedName = (await page.locator('#body tr:not(.pad-row)').first().locator('td').nth(await colAt('FIRST NAME')).textContent()).trim();
  n = await runs();
  await edit(page.locator('#body tr:not(.pad-row)').first().locator('td').nth(await colAt('APPLICATION STATUS')), 'Hold');
  await search('Student3');
  const afterEdit = await runs();
  assert.ok(afterEdit >= n + 1, 'the data changed, so the sheet was tidied (a stage move regroups the rows at once)');
  await search('Student');
  await search('Student1');
  assert.strictEqual(await runs(), afterEdit, 'and the next searches do not tidy again');

  // The same result: after the edit and the searches, the sheet shows the students in the order a freshly opened sheet (a full tidy
  // of the same saved data) shows them.
  await search('');
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('All changes saved'), null, { timeout: 15000 });
  const names = (p) => p.$$eval('#body tr:not(.pad-row)', (trs) => trs.slice(0, 40).map((tr) => tr.textContent));
  const fresh = await ctx.newPage();
  await fresh.goto('/students');
  await fresh.waitForSelector('#body tr:not(.pad-row)');
  assert.deepStrictEqual(await names(page), await names(fresh));
  assert.ok(editedId !== undefined);
  assert.strictEqual((await admin('GET', '/api/data')).json.sheets[0].rows.find((r) => r['FIRST NAME'] === editedName)[S], 'Hold', 'the edit was saved');
  await fresh.close();
  assert.deepStrictEqual(errors, []);
  await page.close();
  await ctx.close();
});

// ---- A save the server refuses with 400 ----

test('in the browser: a save refused for a value says why, keeps the edit and stops retrying; the next change saves', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(async () => { await browser.close(); });
  const { base, admin } = await boot(t);
  const wb = (await admin('GET', '/api/data')).json;
  const blank = Object.fromEntries(wb.sheets[0].columns.map((c) => [c, '']));
  wb.sheets[0].rows = ['Asha', 'Bimal'].map((n) => ({ ...blank, _id: `row-r400-${n}`, 'FIRST NAME': n, 'LAST NAME': 'Test', [S]: 'Inquiry' }));
  assert.strictEqual((await admin('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision })).status, 200);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: 'Strong-Pass-2026' } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let posts = 0;
  let refuse = true;
  await page.route('**/api/data', (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    posts += 1;
    if (refuse) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'Payment Date takes a date, such as 25 Aug 2026.' }) });
    return route.continue();
  });
  await page.goto('/students');
  await page.waitForSelector('#body tr:not(.pad-row)');
  // (Since answer 66, 8 Dec 2026, the stage is what All Students changes.)
  const at = await page.$$eval('#headerRow th', (ths) => ths.findIndex((th) => th.dataset.col === 'APPLICATION STATUS'));
  const cell = () => page.locator('#body tr:not(.pad-row)', { hasText: 'Asha' }).first().locator('td').nth(at);
  const edit = async (value) => {
    await cell().locator('.sel-face, select').first().click();
    if (await page.evaluate(() => CSS.supports('appearance', 'base-select'))) await cell().locator(`select option[value="${value}"]`).click();
    else await cell().locator('select').selectOption(value);
    await page.waitForSelector('.eg-box');
    await page.click('.eg-ok');
  };
  await edit('Hold');
  await page.waitForSelector('.ui-toast.error');
  assert.match(await page.textContent('.ui-toast.error'), /Not saved: Payment Date takes a date, such as 25 Aug 2026\. Correct it/);
  await wait(7000); // longer than the old 3 s retry, twice
  assert.strictEqual(posts, 1, 'not sent again and again');
  assert.match(await page.textContent('#status'), /Not saved/);
  assert.strictEqual(await cell().evaluate((td) => { const s = td.querySelector('select'); return s ? s.value : td.textContent.trim(); }), 'Hold', 'the edit stays to be corrected');
  assert.ok(await page.locator('#conflictBanner').isHidden(), 'the page is not locked');
  // Corrected: the next change saves.
  refuse = false;
  await edit('Application Stage');
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('All changes saved'), null, { timeout: 15000 });
  const row = (await admin('GET', '/api/data')).json.sheets[0].rows.find((r) => r._id === 'row-r400-Asha');
  assert.strictEqual(row[S], 'Application Stage');
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});
