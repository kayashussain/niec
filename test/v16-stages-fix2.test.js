// Version 1.6, task A, fix round 2 (the review of 4 Dec 2026): the strict data rules hold on every way a change can reach the server.
//   1. Admin's Undo and Redo on All Students get the same check as every other change: a student the step would put back into a state
//      the server refuses (an older row with gaps) stays as they are now and is named; a student the server still refuses is put back
//      as saved, so one refused student never holds back every later save.
//   2. Admin's save from a page that is behind is checked on what will really be written (the merge), not on the page's older copy.
//   3. The card's Undo is never a way round what the stage needs (only the list and the order of the days are not asked again).
//   4. The card's "Check before saving" says the refusal before anything is confirmed (the 16 Nov rule).
//   5. Adding a student follows one rule for every account: a department's starting stage (Mock Stage too) counts as already there.
// All students are made up. The browser part starts the real server on a spare port with its own empty data folder and drives it in
// Chromium; where Playwright or its browser is not installed it skips itself.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { addAt, importSheet, ADDABLE, MADE_UP } = require('./helpers/stage-proof');
const Teams = require('../shared/teams');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser part is skipped */ }
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const S = 'APPLICATION STATUS';

test('rowProblem `kept`: an Undo spares a value put back as it was the list and the day order, never what the stage needs', () => {
  const cas = { [S]: 'Visa Lodge', 'CAS RECEIVED DATE': '2026-11-30', NOC: '' };
  // An older NOC word put back by the card's Undo: not asked again.
  assert.match(Teams.rowProblem(cas, { ...cas, NOC: 'Applied' }), /^NOC must be one of/);
  assert.strictEqual(Teams.rowProblem(cas, { ...cas, NOC: 'Applied' }, { kept: ['NOC'] }), '');
  // Days put back out of order: not asked again.
  const days = { ...cas, 'CAS REQUESTED DATE': '2026-12-01' };
  assert.match(Teams.rowProblem(cas, days), /^The CAS cannot be received before it was requested/);
  assert.strictEqual(Teams.rowProblem(cas, days, { kept: ['CAS REQUESTED DATE'] }), '');
  // What the stage needs: always asked (the review: an Undo cleared the CAS day of a student moved on to Visa Lodge).
  assert.match(Teams.rowProblem(cas, { ...cas, 'CAS RECEIVED DATE': '' }, { kept: ['CAS RECEIVED DATE'] }), /the CAS Received Date is needed there/);
  const pci = { [S]: 'PCI Failed', 'PRE CAS INTERVIEW': 'Fail' };
  assert.match(Teams.rowProblem(pci, { ...pci, 'PRE CAS INTERVIEW': 'Passed' }, { kept: ['PRE CAS INTERVIEW'] }), /stays Fail/);
  // The server and the card use it so.
  assert.ok(read('student-details/portal-api.js').includes('const refused = Teams.rowProblem(found.row, { ...found.row, ...changes }, { kept: restored });'));
  assert.ok(read('student-details/server.js').includes('const refused = rowProblem(row, { ...row, ...u }, { kept });'));
});

test('adding a student: one rule for every account, a department\'s starting stage counts as already there', () => {
  assert.deepStrictEqual([...Teams.START_STAGES], ['Inquiry', 'Application Stage', 'Mock Stage']);
  assert.deepStrictEqual(Teams.ADD_STAGES, ['Inquiry', 'Application Stage', 'Mock Stage', 'Defer', 'Hold', 'Withdrawn']);
  assert.deepStrictEqual(ADDABLE, Teams.ADD_STAGES);
  assert.strictEqual(Teams.addProblem({ [S]: 'Mock Stage', 'FIRST NAME': 'Maya' }), '', 'no application details asked at Mock Stage');
  assert.match(Teams.addProblem({ [S]: 'Mock Stage', NOC: 'Maybe' }), /^NOC must be one of/, 'the lists are still checked');
  assert.match(Teams.addProblem({ [S]: 'Visa Lodge' }), /can't go to Visa Lodge yet/);
  assert.match(Teams.addProblem({ [S]: 'PCI Failed' }), /not recorded as Fail/);
  assert.match(Teams.addProblem({ [S]: 'Payment Stage' }), /can't go to Payment Stage yet/, 'past the starting stage, the details are needed');
  // Admin's Add student and a team's Add student read the same rule.
  assert.ok(read('student-details/portal-api.js').includes('const refused = Teams.addProblem(row);'));
  assert.ok(read('student-details/portal-api.js').includes('stages: Teams.ADD_STAGES.slice(),'));
  assert.ok(read('student-details/server.js').includes('const addRefused = adds.map((a) => addProblem(a.row)).find(Boolean);'));
});

test('the page: Undo and Redo are checked, and a student the server refuses is put back as saved (app.js)', () => {
  const app = read('student-details/app.js');
  const steps = app.slice(app.indexOf('  function checkedStep(snap) {'), app.indexOf('  // A YYYY-MM-DD date the way'));
  assert.ok(steps.includes('refusedChange(cur, changes)'), 'each student a step changes gets the same check as any change');
  for (const fn of ['undo', 'redo']) {
    const body = steps.slice(steps.indexOf(`  function ${fn}() {`));
    assert.ok(body.indexOf('checkedStep(') < body.indexOf('applySnapshot(step.snap)'), `${fn} checks before it changes anything`);
  }
  const save = app.slice(app.indexOf('  async function saveData() {'), app.indexOf('  function showRefused(message) {'));
  assert.ok(save.includes("if (why.rule && !busyEditing() && putBackAsSaved(String(why.rowId || ''))) {"));
  assert.ok(save.includes('saveQueued = true;'), 'the other changes are saved again at once');
});

// ---- the server, with made-up students ----

const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function boot(t) {
  const dir = tempDir('sr360-v16fix2-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(dir, 'incentive') };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  let serverUp = false;
  for (let i = 0; i < 240 && !serverUp; i += 1) { try { serverUp = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!serverUp) await wait(250); }
  assert.ok(serverUp, 'the test server started');
  const person = () => { let cookie = ''; return async (method, url, body) => {
    const res = await fetch(base + url, { method, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const tx = await res.text(); let json = null; try { json = JSON.parse(tx); } catch (e) { /* not JSON */ }
    return { status: res.status, json };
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
  const rowOf = async (id) => (await admin('GET', '/api/data')).json.sheets.flatMap((sh) => sh.rows).find((r) => r._id === id);
  // One save of the sheet as Admin's page sends it: `wb` (a copy taken earlier, or now) with `cells` on one student.
  const adminSave = async (who, id, cells, wb = null) => {
    const copy = wb || (await who('GET', '/api/data')).json;
    copy.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r._id === id) Object.assign(r, cells); }));
    return who('POST', '/api/data', { baseRevision: copy.revision, sheets: copy.sheets, activeSheetId: copy.activeSheetId });
  };
  return { base, admin, login, rowOf, adminSave, person };
}

test('the server: a merged save, the card\'s Undo, the card\'s check and adding at Mock Stage', { timeout: 120000 }, async (t) => {
  const { admin, login, rowOf, adminSave, person } = await boot(t);
  const mock = await login('bikram', { departments: ['mock'] });
  const fields = (first, phone) => ({ 'FIRST NAME': first, 'LAST NAME': 'Demo', 'CONTACT NUMBER': phone, 'STUDENT SOURCE': 'Visitor' });

  // 5. Admin adds at Mock Stage as the Mock Team does: nothing filled in for the person; never at PCI Failed or later.
  assert.deepStrictEqual((await admin('GET', '/api/card-lists')).json.stages, Teams.ADD_STAGES);
  const added = await admin('POST', '/api/students/new', { stage: 'Mock Stage', fields: fields('Rekha', '9800000201') });
  assert.strictEqual(added.status, 200, JSON.stringify(added.json));
  const rekha = added.json.id;
  const r0 = await rowOf(rekha);
  assert.strictEqual(r0[S], 'Mock Stage');
  assert.deepStrictEqual([r0['UNIVERSITY NAME'], r0['OFFER RECEIVED DATE']], ['', ''], 'nothing written for the person');
  const pci = await admin('POST', '/api/students/new', { stage: 'PCI Failed', fields: fields('Prem', '9800000202') });
  assert.strictEqual(pci.status, 400);
  assert.match(pci.json.error, /not recorded as Fail/);
  const mockAdd = await mock('POST', '/api/students/new', { fields: fields('Mohan', '9800000203') });
  assert.strictEqual(mockAdd.status, 200, 'the Mock Team adds at Mock Stage as before');

  // 2. Admin's page is behind: the Mock Team records Fail and moves the student to PCI Failed meanwhile; Admin's older copy says
  //    Passed. Refused, nothing written (since answer 66, 8 Dec 2026, because All Students changes only the stage; the card holds the
  //    PCI Failed rule, part 3 and 4 below).
  assert.strictEqual((await mock('POST', `/api/cards/${rekha}/sheet`, { fields: { 'PRE CAS INTERVIEW': 'Fail' } })).status, 200);
  const stale = (await admin('GET', '/api/data')).json;
  const mwb = (await mock('GET', '/api/data')).json;
  mwb.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r._id === rekha) r[S] = 'PCI Failed'; }));
  assert.strictEqual((await mock('POST', '/api/data', { baseRevision: mwb.revision, sheets: mwb.sheets, activeSheetId: mwb.activeSheetId })).status, 200);
  const revision = (await admin('GET', '/api/data')).json.revision;
  const merged = await adminSave(admin, rekha, { 'PRE CAS INTERVIEW': 'Passed' }, stale);
  assert.strictEqual(merged.status, 400, JSON.stringify(merged.json));
  assert.strictEqual(merged.json.rule, true);
  assert.strictEqual(merged.json.rowId, rekha);
  assert.strictEqual(merged.json.error, 'Rekha Demo, Pre-CAS interview: Only Application Status is changed on All Students. Change this on the student card.');
  const onCard = await admin('POST', `/api/cards/${rekha}/sheet`, { fields: { 'PRE CAS INTERVIEW': 'Passed' }, confirmed: true });
  assert.strictEqual(onCard.status, 400);
  assert.match(onCard.json.error, /The student is at PCI Failed: the Pre-CAS Interview stays Fail\. Move the student to another stage first\./);
  assert.strictEqual((await admin('GET', '/api/data')).json.revision, revision, 'nothing written');
  assert.deepStrictEqual(await rowOf(rekha).then((r) => [r[S], r['PRE CAS INTERVIEW']]), ['PCI Failed', 'Fail']);
  // The same older copy with another student's change only: merged and saved (the refused student does not hold it back).
  const other = await addAt(admin, 'Application Stage', fields('Sarita', '9800000204'));
  const stale2 = (await admin('GET', '/api/data')).json;
  const desk2 = person();
  assert.strictEqual((await desk2('POST', '/api/login', { username: 'owner', password: 'Strong-Pass-2026' })).status, 200);
  assert.strictEqual((await adminSave(desk2, rekha, { _color: 'green' })).status, 200, 'another desk saves meanwhile');
  const ok = await adminSave(admin, other, { [S]: 'Hold' }, stale2);
  assert.strictEqual(ok.status, 200, JSON.stringify(ok.json));
  assert.strictEqual(ok.json.merged, true);
  assert.strictEqual((await rowOf(other))[S], 'Hold');
  // A clearing behind a move: the page saw CAS Stage with the CAS day; meanwhile the student moved on to Visa Lodge.
  const cas = await addAt(admin, 'CAS Stage', fields('Pawan', '9800000205'), { 'CAS RECEIVED DATE': '2026-11-28' });
  const stale3 = (await admin('GET', '/api/data')).json;
  assert.strictEqual((await adminSave(admin, cas, { [S]: 'Visa Lodge' })).status, 200);
  const cleared = await adminSave(admin, cas, { 'CAS RECEIVED DATE': '' }, stale3);
  assert.strictEqual(cleared.status, 400);
  assert.match(cleared.json.error, /^Pawan Demo, CAS received date: Only Application Status is changed on All Students/);
  assert.strictEqual((await rowOf(cas))['CAS RECEIVED DATE'], '2026-11-28');

  // 3 and 4. The card: clearing the CAS day at Visa Lodge is refused at "Check before saving" (preview) and when confirmed; an Undo
  //    of a day saved before the move on is refused too (Undo is never a way round what the stage needs).
  const card = await addAt(admin, 'CAS Stage', fields('Hari', '9800000206'));
  assert.strictEqual((await admin('POST', `/api/cards/${card}/sheet`, { fields: { 'CAS RECEIVED DATE': '2026-11-30' }, confirmed: true })).status, 200);
  assert.strictEqual((await adminSave(admin, card, { [S]: 'Visa Lodge' })).status, 200);
  const words = 'The student is at Visa Lodge: the CAS Received Date is needed there. Correct it instead of clearing it, or move the student to another stage first.';
  const preview = await admin('POST', `/api/cards/${card}/sheet`, { fields: { 'CAS RECEIVED DATE': '' }, preview: true });
  assert.deepStrictEqual([preview.status, preview.json.error], [400, words], 'said before the person confirms');
  const confirmed = await admin('POST', `/api/cards/${card}/sheet`, { fields: { 'CAS RECEIVED DATE': '' }, confirmed: true });
  assert.deepStrictEqual([confirmed.status, confirmed.json.error], [400, words]);
  const undo = await admin('POST', `/api/cards/${card}/sheet`, { fields: { 'CAS RECEIVED DATE': '' }, undo: true });
  assert.deepStrictEqual([undo.status, undo.json.error], [400, words], 'the Undo is refused too');
  assert.deepStrictEqual(await rowOf(card).then((r) => [r[S], r['CAS RECEIVED DATE']]), ['Visa Lodge', '2026-11-30']);
  // An Undo that only puts back a day while the stage still allows it: saved as before.
  const day = await addAt(admin, 'CAS Stage', fields('Gita', '9800000207'));
  assert.strictEqual((await admin('POST', `/api/cards/${day}/sheet`, { fields: { 'CAS RECEIVED DATE': '2026-11-30' }, confirmed: true })).status, 200);
  assert.strictEqual((await admin('POST', `/api/cards/${day}/sheet`, { fields: { 'CAS RECEIVED DATE': '' }, undo: true })).status, 200);
  assert.strictEqual((await rowOf(day))['CAS RECEIVED DATE'], '');
});

test('the server: Admin\'s Undo of Delete rows brings an older student back as they were; a made-up row at Visa Lodge is refused', { timeout: 120000 }, async (t) => {
  const { admin } = await boot(t);
  await addAt(admin, 'Inquiry', { 'FIRST NAME': 'Anil', 'LAST NAME': 'Demo', 'CONTACT NUMBER': '9800000211', 'STUDENT SOURCE': 'Visitor' });
  const sheetId = await importSheet(admin, [{ _id: 'row-older-gap', [S]: 'Visa Lodge', 'FIRST NAME': 'Older', 'LAST NAME': 'Gap' }], 'Older intake');
  // The older student is now on a sheet the server holds. Delete rows, then Undo (the page sends the row back exactly as it was).
  const before = (await admin('GET', '/api/data')).json;
  const kept = before.sheets.find((s) => s.id === sheetId).rows.find((r) => r._id === 'row-older-gap');
  const gone = JSON.parse(JSON.stringify(before));
  gone.sheets.find((s) => s.id === sheetId).rows = [];
  assert.strictEqual((await admin('POST', '/api/data', { baseRevision: gone.revision, sheets: gone.sheets, activeSheetId: gone.activeSheetId })).status, 200);
  const now = (await admin('GET', '/api/data')).json;
  now.sheets.find((s) => s.id === sheetId).rows = [kept];
  const back = await admin('POST', '/api/data', { baseRevision: now.revision, sheets: now.sheets, activeSheetId: now.activeSheetId });
  assert.strictEqual(back.status, 200, JSON.stringify(back.json));
  // A new row typed straight in at Visa Lodge (never on the server): refused, as Add student refuses it.
  const wb = (await admin('GET', '/api/data')).json;
  const sheet = wb.sheets.find((s) => s.id === sheetId);
  sheet.rows.push({ ...Object.fromEntries(sheet.columns.map((c) => [c, ''])), _id: 'row-made-up', [S]: 'Visa Lodge', 'FIRST NAME': 'Made', 'LAST NAME': 'Up' });
  const made = await admin('POST', '/api/data', { baseRevision: wb.revision, sheets: wb.sheets, activeSheetId: wb.activeSheetId });
  assert.strictEqual(made.status, 400);
  assert.match(made.json.error, /^Made Up: This student can't go to Visa Lodge yet/);
  assert.ok(MADE_UP['CAS RECEIVED DATE'], 'the helper still gives proof to the tests that move students on');
});

// ---- in the browser ----

test('in the browser: Undo of an older student is checked, and a student the server refuses never holds back the other saves', { timeout: 300000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const { launchOffline } = require('./helpers/offline-browser');
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, admin, rowOf, adminSave, login } = await boot(t);
  const VIEW = { width: 1440, height: 900 };
  const blank = (cols) => Object.fromEntries(cols.map((c) => [c, '']));
  await addAt(admin, 'Inquiry', { 'FIRST NAME': 'Anil', 'LAST NAME': 'Demo', 'CONTACT NUMBER': '9800000221', 'STUDENT SOURCE': 'Visitor' });
  const cols = (await admin('GET', '/api/data')).json.sheets[0].columns;
  // An intake as it came before version 1.6: one student at Visa Lodge with no CAS Received Date, and two students as they should be.
  await importSheet(admin, [
    { ...blank(cols), _id: 'row-gap', [S]: 'Visa Lodge', 'FIRST NAME': 'Legacy', 'LAST NAME': 'Gap' },
    { ...blank(cols), _id: 'row-fail', [S]: 'Mock Stage', 'FIRST NAME': 'Rekha', 'LAST NAME': 'Fail', ...MADE_UP, 'CAS RECEIVED DATE': '', 'VISA RECEIVED DATE': '', 'PRE CAS INTERVIEW': 'Fail' },
    { ...blank(cols), _id: 'row-other', [S]: 'Application Stage', 'FIRST NAME': 'Sarita', 'LAST NAME': 'Other' },
  ], 'Older intake');

  const opened = async ({ behind = false } = {}) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: VIEW });
    assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: 'Strong-Pass-2026' } })).ok());
    // A desk that is behind hears nothing from the server after it opens.
    if (behind) { await ctx.route('**/api/events*', (r) => r.abort()); await ctx.route('**/api/revision*', (r) => r.fulfill({ status: 500, body: '{}' })); }
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    await page.goto('/students');
    await page.waitForSelector('#body tr:not(.pad-row)');
    await page.locator('#intakePicker').click(); // the intake picker (the approved All Students design, 6 Dec 2026)
    await page.locator('.as-intake-row', { hasText: 'Older intake' }).first().click();
    await page.waitForSelector('#body td[data-col="FIRST NAME"]:text-is("Legacy")');
    return { ctx, page };
  };
  const cell = (page, first, col) => page.locator(`#body tr:not(.pad-row):has(td[data-col="FIRST NAME"]:text-is("${first}"))`).locator(`td[data-col="${col}"]`);
  const choose = async (page, first, col, value) => {
    const c = cell(page, first, col);
    await c.scrollIntoViewIfNeeded();
    await c.locator('.sel-face, select').first().click();
    if (await page.evaluate(() => CSS.supports('appearance', 'base-select'))) await c.locator(`select option[value="${value}"]`).click();
    else await c.locator('select').selectOption(value);
    await page.locator('.eg-box .eg-ok').click();
  };
  const saved = (page) => page.waitForFunction(() => document.querySelector('.save-status').textContent === 'All changes saved');
  const told = async (page) => {
    await page.waitForSelector('dialog.ui-dialog[open]');
    const text = await page.locator('dialog.ui-dialog[open] #ui-dialog-text').textContent();
    await page.locator('dialog.ui-dialog[open] .ui-ok').click();
    await page.waitForSelector('dialog.ui-dialog[open]', { state: 'detached' });
    return text;
  };
  const shows = (page, first, col) => cell(page, first, col).evaluate((td) => { const s = td.querySelector('select'); return s ? s.value : td.textContent.trim(); });

  // 1. The older student moved to Hold (allowed), then Undo: Visa Lodge would need the CAS day, so the student stays at Hold and
  //    is named; nothing else changed, so the step is passed over. The page and the server agree, and the page still saves.
  {
    const { ctx, page } = await opened();
    await choose(page, 'Legacy', S, 'Hold');
    await saved(page);
    assert.strictEqual((await rowOf('row-gap'))[S], 'Hold');
    await page.locator('#undoBtn').click();
    const said = await told(page);
    assert.match(said, /^Undo left this student as they are now:\n\nLegacy Gap: This student can't go to Visa Lodge yet\. Please fill these first: .*CAS Received Date/);
    assert.strictEqual(await shows(page, 'Legacy', S), 'Hold', 'the page shows what the server has');
    assert.strictEqual(await page.locator('#undoBtn').isDisabled(), true, 'the step was passed over');
    assert.strictEqual((await rowOf('row-gap'))[S], 'Hold');
    // (Since answer 66, 8 Dec 2026, the stage is what All Students changes.)
    await choose(page, 'Sarita', S, 'Hold');
    await saved(page);
    assert.strictEqual((await rowOf('row-other'))[S], 'Hold', 'a later change of another student is saved');
    // Undo of that change, then Redo: allowed, saved each time.
    await page.locator('#undoBtn').click();
    await saved(page);
    assert.strictEqual((await rowOf('row-other'))[S], 'Application Stage');
    await page.locator('#redoBtn').click();
    await saved(page);
    assert.strictEqual((await rowOf('row-other'))[S], 'Hold');
    assert.deepStrictEqual(page.errors, []);
    await ctx.close();
  }

  // 2. A desk that is behind: another desk moves Rekha to PCI Failed; this desk (still showing Mock Stage) moves her to Hold. The server
  //    keeps the other desk's stage and names it, and the next change of another student is saved (not held back).
  {
    const { ctx, page } = await opened({ behind: true });
    const chief = await login('chief', { role: 'manager' }); // another person (the same person's own earlier change is no clash)
    assert.strictEqual((await adminSave(chief, 'row-fail', { [S]: 'PCI Failed' })).status, 200);
    await choose(page, 'Rekha', S, 'Hold');
    await page.waitForSelector('text=/someone else changed it to "PCI Failed" meanwhile/');
    await saved(page);
    assert.deepStrictEqual(await rowOf('row-fail').then((r) => [r[S], r['PRE CAS INTERVIEW']]), ['PCI Failed', 'Fail']);
    await choose(page, 'Sarita', S, 'Application Stage');
    await saved(page);
    assert.strictEqual((await rowOf('row-other'))[S], 'Application Stage', 'not held back');
    assert.deepStrictEqual(page.errors, []);
    await ctx.close();
  }
});
