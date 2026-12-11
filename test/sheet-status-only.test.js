// The owner, 8 Dec 2026 (CLAUDE.md answer 66): "all the front end should be the same throughout the whole team". All Students changes
// only Application Status, for every account, Admin and the Manager included; a click on any other cell opens the student card in the
// side panel, where the details are changed. The server refuses a sheet save of any other cell for every account; the Application
// Team's and the Mock Team's card has no "Move to Withdrawn" button (Withdrawn is chosen in Application Status). All students are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const { settled, until } = require('./helpers/settle');
const Teams = require('../shared/teams');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const S = 'APPLICATION STATUS';
const PASSWORD = 'Demo-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser part skips itself */ }

// ---- the page and the card, as written ----

test('the page: no cell but Application Status is changed on the sheet, for every account; the card has no Move to Withdrawn', () => {
  const app = read('student-details/app.js');
  assert.ok(app.includes('const sheetOpen = () => false;'), 'no column is open on the sheet, Admin and the Manager included');
  assert.ok(app.includes("const canEditCol = (col, row = null) => (col === 'APPLICATION STATUS' || sheetOpen(col))"), 'only the stage, by the team rules');
  assert.ok(app.includes('const cardOnly = () => !BACKUP;'), 'a click on another cell opens the card, for every account');
  assert.ok(app.includes("const ONLY_STATUS_HERE = 'Only Application Status is changed here. Open the student card to change this.';"));
  assert.ok(/if \(col !== 'APPLICATION STATUS'\) \{ notStatus \+= 1; continue; \}/.test(app), 'paste: only the status column');
  assert.ok(app.includes('if (notStatus) NiecUI.toast(ONLY_STATUS_HERE);'), 'paste elsewhere says so');
  assert.ok(app.includes("if (selectedCells().some(({ rowIdx, col }) => rows[rowIdx] && col !== 'APPLICATION STATUS'"), 'Delete elsewhere says so');
  assert.ok(!app.includes("if (mockOwn() && col !== 'APPLICATION STATUS') { peekCell(td, col, rows[rowIdx]); return; }"), 'Enter opens the card for the Mock Team too');
  const card = read('student-details/student-page.js');
  assert.ok(!card.includes("'Move to Withdrawn'"), 'no Move to Withdrawn button on the card');
  assert.ok(!card.includes('nc-withdraw'));
  assert.ok(read('student-details/portal-ui.js').includes("'Yes, move to Withdrawn'"), 'the reason window stays (All Students\' Status uses it)');
  assert.ok(app.includes('window.Portal.withdrawDialog('), 'Withdrawn is chosen in Application Status, with the reason window');
});

// ---- the server, with the demo's made-up students ----

function demoFolder() {
  const dir = tempDir('sr360-status-only-');
  const students = path.join(dir, 'student-details');
  fs.mkdirSync(students, { recursive: true });
  fs.mkdirSync(path.join(dir, 'counselor-incentive'), { recursive: true });
  const { buildDemo } = require('../scripts/demo-data');
  const { hashPassword } = require('../shared/accounts');
  const { localDate } = require('../shared/server-utils');
  const demo = buildDemo({ today: localDate() });
  const write = (name, data) => fs.writeFileSync(path.join(students, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  const hash = hashPassword(PASSWORD);
  const person = (username, name, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name, email: '', role, departments, passwordHash: hash, mustChangePassword: false, disabled: false, createdAt: new Date().toISOString() });
  write('users.json', { users: [person('owner', 'Owner Demo', 'admin', []), person('chief', 'Chief Demo', 'manager', []),
    person('asha', 'Asha Demo', 'staff', ['application']), person('bikram', 'Bikram Demo', 'staff', ['mock']),
    person('sunita', 'Sunita Demo', 'staff', ['followup']), person('chitwan', 'Chitwan Branch Demo', 'staff', ['chitwan'])] });
  return { dir, students };
}

async function boot(t) {
  const { dir, students } = demoFolder();
  const port = await freePort();
  const env = { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: students, COUNSELOR_DATA_DIR: path.join(dir, 'counselor-incentive') };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(ROOT, 'student-details'), env, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  const login = async (username) => {
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } });
      const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      const tx = await res.text(); let json = null; try { json = JSON.parse(tx); } catch (e) { /* not JSON */ }
      return { status: res.status, json };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in`);
    return call;
  };
  return { base, login };
}

const WHO = { owner: 'admin', chief: { role: 'manager' }, asha: { role: 'staff', departments: ['application'] }, bikram: { role: 'staff', departments: ['mock'] },
  sunita: { role: 'staff', departments: ['followup'] }, chitwan: { role: 'staff', departments: ['chitwan'] } };

// A student this account works on, with a stage move the sheet allows it without a question, and a filled cell of another column.
function pick(user, wb) {
  for (const sheet of wb.sheets) {
    for (const row of sheet.rows) {
      const from = String(row[S] || '').trim();
      if (!from || (Teams.teamOf(user) && !Teams.worksOn(user, row))) continue;
      const to = Teams.statusChoices(user, from, Teams.ALL_STATUSES, row).find((c) => c !== from && c !== 'Withdrawn' && c !== 'Defer'
        && (() => { const ck = Teams.checkMove(user, row, c, from); return ck.ok && !ck.confirm; })() && !Teams.rowProblem(row, { ...row, [S]: c }));
      const other = ['LAST NAME', 'FIRST NAME', 'EMAIL', 'CONTACT NUMBER'].find((c) => sheet.columns.includes(c) && String(row[c] || '').trim());
      if (to && other) return { sheet, row, to, other };
    }
  }
  return null;
}

test('the server: a sheet save of any other cell is refused for every account; the allowed stage moves and colours are kept', { timeout: 240000 }, async (t) => {
  const { login } = await boot(t);
  const owner = await login('owner');
  const rowNow = async (id) => (await owner('GET', '/api/data')).json.sheets.flatMap((sh) => sh.rows).find((r) => r._id === id);
  for (const name of Object.keys(WHO)) {
    const call = await login(name);
    const save = async (change) => {
      const wb = (await call('GET', '/api/data')).json;
      change(wb);
      return call('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision });
    };
    const first = (await call('GET', '/api/data')).json;
    const chosen = pick(WHO[name], first);
    assert.ok(chosen, `${name}: a student to try`);
    const id = chosen.row._id;
    const find = (wb) => wb.sheets.flatMap((sh) => sh.rows).find((r) => r._id === id);

    // Another cell alone: refused, with the plain words, and nothing written.
    const was = await rowNow(id);
    const typed = await save((wb) => { find(wb)[chosen.other] = 'Changed On Sheet'; });
    assert.strictEqual(typed.status, 400, `${name}: ${chosen.other} from the sheet is refused`);
    assert.match(typed.json.error, /Change this on the student card\./, `${name}: says where to change it`);
    assert.strictEqual(typed.json.rowId, id);
    assert.strictEqual(typed.json.col, chosen.other);
    assert.deepStrictEqual(await rowNow(id), was, `${name}: nothing written`);

    // The stage with another cell in the same save: refused whole.
    const both = await save((wb) => { const r = find(wb); r[S] = chosen.to; r[chosen.other] = 'Changed On Sheet'; });
    assert.strictEqual(both.status, 400, `${name}: the stage and another cell together are refused`);
    assert.strictEqual((await rowNow(id))[S], was[S], `${name}: the stage stays`);

    // A source from the sheet (answer 64: on the card only), Admin's and the Manager's too.
    if (chosen.sheet.columns.includes('STUDENT SOURCE')) {
      const src = await save((wb) => { find(wb)['STUDENT SOURCE'] = String(find(wb)['STUDENT SOURCE'] || '') === 'Visitor' ? 'Social Media' : 'Visitor'; });
      assert.strictEqual(src.status, 400, `${name}: the source from the sheet is refused`);
    }

    // The stage alone, by the team's own rules: kept.
    const moved = await save((wb) => { find(wb)[S] = chosen.to; });
    assert.strictEqual(moved.status, 200, `${name}: ${chosen.row[S]} to ${chosen.to} is kept (${JSON.stringify(moved.json)})`);
    assert.ok(!(moved.json.notSaved || []).length, `${name}: nothing left out (${JSON.stringify(moved.json.notSaved)})`);
    assert.strictEqual((await rowNow(id))[S], chosen.to, `${name}: the stage was written`);
    const after = await rowNow(id);
    for (const col of Object.keys(was)) if (col !== S && !col.startsWith('_')) assert.strictEqual(String(after[col] ?? ''), String(was[col] ?? ''), `${name}: ${col} untouched`);
  }

  // Colour rows stays Admin's tool on the sheet (a row's colour is not a cell).
  const wb = (await owner('GET', '/api/data')).json;
  const row = wb.sheets[0].rows[0];
  row._color = row._color === 'green' ? 'yellow' : 'green';
  const colour = await owner('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision });
  assert.strictEqual(colour.status, 200, 'Admin colours a row');
  assert.strictEqual((await rowNow(row._id))._color, row._color);

  // A page that is behind (another save came first): what this page changed is still looked at, and refused the same.
  const stale = (await owner('GET', '/api/data')).json;
  const other = (await owner('GET', '/api/data')).json;
  other.sheets[0].rows[1]._color = other.sheets[0].rows[1]._color === 'blue' ? 'grey' : 'blue';
  assert.strictEqual((await owner('POST', '/api/data', { sheets: other.sheets, activeSheetId: other.activeSheetId, baseRevision: other.revision })).status, 200);
  stale.sheets[0].rows[2]['LAST NAME'] = 'Typed Behind';
  const behind = await owner('POST', '/api/data', { sheets: stale.sheets, activeSheetId: stale.activeSheetId, baseRevision: stale.revision });
  assert.strictEqual(behind.status, 400, 'refused on the merge path too');
  assert.notStrictEqual((await rowNow(stale.sheets[0].rows[2]._id))['LAST NAME'], 'Typed Behind');

  // The card's own save of the same detail works as before (Admin; no check step is added or taken away).
  const id = stale.sheets[0].rows[2]._id;
  const card = await owner('POST', `/api/cards/${id}/sheet`, { fields: { 'LAST NAME': 'Changed On Card' } });
  assert.strictEqual(card.status, 200, `the card saves (${JSON.stringify(card.json)})`);
  assert.strictEqual((await rowNow(id))['LAST NAME'], 'Changed On Card');
});

// ---- every column All Students changed before has a place on the card (the overseer, 8 Dec 2026) ----

test('the card: E-Visa, UK contact number, Remarks and a typed University partner have their windows; no "edit on the card" note', () => {
  const card = read('student-details/student-page.js');
  assert.ok(card.includes("{ col: 'E-VISA', label: 'E-Visa', kind: 'text', max: 120 },"), 'E-Visa in the Visa window (Check before saving)');
  assert.ok(card.includes("if (mayEdit('UK CONTACT NUMBER')) fieldBox('UK CONTACT NUMBER', 'UK contact number'"), 'UK contact number in Edit profile, Contact');
  assert.ok(card.includes("if (mayEdit('REMARKS')) { group('Remarks');"), 'Remarks in Edit profile');
  assert.ok(card.includes("const SHEET = ['FIRST NAME', 'LAST NAME', 'EMAIL', 'CONTACT NUMBER', 'UK CONTACT NUMBER', 'REMARKS'];"), 'saved with the profile\'s other details');
  // Answer 70 (as clarified, 9 Dec 2026): the partner box in the application windows is Admin's, the Manager's and the Application
  // Team's (mayEdit, from can.cols); Add application fills it from Apply through.
  assert.ok(card.includes("const partnerF = partnerHere ? partnerField(pc, partnerWas, { typed: true, uniOf: () => uniF.input.value }) : null;"), 'University partner in the application window');
  assert.ok(card.includes("if (onSheet) await save('sheet', { fields: { 'UNIVERSITY PARTNER': partnerNow } });"));
  assert.ok(card.includes("const partnerF = mayEdit('UNIVERSITY PARTNER') ? partnerField(pc, '', { typed: true, uniOf: () => uniF.input.value }) : null;"), 'Add application: the box for those who change the partner only');
  assert.ok(!read('student-details/app.js').includes("NiecUI.toast('You can edit this on the student card.')"), 'no note on a cell click');
});

test('the server: every column All Students changed has a card editor, with the same rights; the four new fields save from the card', { timeout: 240000 }, async (t) => {
  const { login } = await boot(t);
  const owner = await login('owner');
  const wb = (await owner('GET', '/api/data')).json;
  const rows = wb.sheets.flatMap((sh) => sh.rows);
  const columns = [...new Set(wb.sheets.flatMap((sh) => sh.columns))];
  const any = rows.find((r) => r[S] === 'Visa Lodge') || rows[0];
  // Admin could change every column on All Students: each one now has a card editor (can.cols), the source its own window (can.source).
  const NOT_TYPED = new Set([S, 'FEE AFTER SCHOLARSHIP', 'REMAINING TUITION FEE', 'STUDENT SOURCE',
    // Answer 84: never All Students' cells; their card editor is the Deferred offer window, on a deferred student only (can.deferDates).
    'DEFER OFFER REQUESTED DATE', 'DEFER OFFER RECEIVED DATE']);
  const adminCard = (await owner('GET', `/api/cards/${any._id}`)).json;
  const missing = columns.filter((c) => !NOT_TYPED.has(c) && !adminCard.can.cols.includes(c));
  assert.deepStrictEqual(missing, [], 'every column has a card editor for Admin');
  assert.strictEqual(adminCard.can.source, true, 'the Student Source has its own window');
  // ... and a window on the card page holds each of them: named there, or one of the four mocks (the Mock window) or the four installments
  // (the Payment window), which the page names by their number.
  const page = read('student-details/student-page.js');
  assert.ok(page.includes("[1, 2, 3, 4].flatMap((n) => [`MOCK SCHEDULE ${n}`, `FEEDBACK ${n}`])") && page.includes('{ col: i.date, label: \'Payment Date\', kind: \'date\' }, { col: i.via,'), 'the mock and installment windows');
  const byNumber = (c) => /^(MOCK SCHEDULE|FEEDBACK) [1-4]$/.test(c) || /INSTALLMENT|^PAYMENT DATE$/i.test(c);
  assert.deepStrictEqual(columns.filter((c) => !NOT_TYPED.has(c) && !byNumber(c) && !page.includes(`'${c}'`)), [], 'every other column is named in a card window');
  const chief = await login('chief');
  const chiefCols = (await chief('GET', `/api/cards/${any._id}`)).json.can.cols || [];
  // (Answer 70 as clarified: the Manager changes the University Partner too; a branch has every editor but that one.)
  assert.deepStrictEqual(columns.filter((c) => !NOT_TYPED.has(c) && !chiefCols.includes(c)), [], 'and for the Manager');
  // A branch could change every column of its own students: the same on the card.
  const chitwan = await login('chitwan');
  const own = rows.find((r) => r['STUDENT SOURCE'] === 'Chitwan Branch');
  assert.ok(own, 'a Chitwan Branch student');
  const ownCols = (await chitwan('GET', `/api/cards/${own._id}`)).json.can.cols;
  assert.deepStrictEqual(columns.filter((c) => !NOT_TYPED.has(c) && !ownCols.includes(c)), ['UNIVERSITY PARTNER'], 'every column of its own student');

  const rowNow = async (id) => (await owner('GET', '/api/data')).json.sheets.flatMap((sh) => sh.rows).find((r) => r._id === id);
  const set = (who, id, fields, confirmed) => who('POST', `/api/cards/${id}/sheet`, { fields, ...(confirmed ? { confirmed: true } : {}) });
  const FOUR = { 'UK CONTACT NUMBER': '+44 7700 900123', REMARKS: 'Called on the card', 'UNIVERSITY PARTNER': 'Typed Partner Ltd', 'E-VISA': 'Shared code W1234' };
  for (const [who, name, id] of [[owner, 'owner', any._id], [chief, 'chief', any._id], [chitwan, 'chitwan', own._id]]) {
    for (const [col, value] of Object.entries(FOUR)) {
      const v = `${value} (${name})`;
      if (col === 'UNIVERSITY PARTNER' && name === 'chitwan') { assert.strictEqual((await set(who, id, { [col]: v })).status, 403, `${name}: a branch never changes the partner (answer 70)`); continue; }
      // The E-Visa is in the Visa window, saved only once confirmed (Check before saving), as before for its window's other details.
      if (col === 'E-VISA') assert.strictEqual((await set(who, id, { [col]: v })).status, 400, `${name}: ${col} asks to be checked first`);
      const out = await set(who, id, { [col]: v }, col === 'E-VISA');
      assert.strictEqual(out.status, 200, `${name}: ${col} saves from the card (${JSON.stringify(out.json)})`);
      assert.strictEqual((await rowNow(id))[col], require('../shared/text-case').forColumn(col, v), `${name}: ${col} written (answer 86: in proper capitals)`);
    }
  }
  // The history line, as for the profile's other details.
  const notes = (await owner('GET', `/api/cards/${any._id}`)).json.card.notes.map((n) => n.text).join('\n');
  assert.match(notes, /Remarks/);
  // The Application Team and the Mock Team never kept a cell typed on All Students: none of the four on the card either, but the
  // University partner, which every team changes on its students since answer 68 (the owner, 9 Dec 2026).
  for (const name of ['asha', 'bikram']) {
    const who = await login(name);
    const view = (await who('GET', '/api/data')).json;
    const mineRow = view.sheets.flatMap((sh) => sh.rows).find((r) => Teams.worksOn(WHO[name], r)) || view.sheets[0].rows[0];
    const can = (await who('GET', `/api/cards/${mineRow._id}`)).json.can || {};
    for (const col of Object.keys(FOUR)) {
      if (col === 'UNIVERSITY PARTNER') {
        // Answer 70 as clarified (9 Dec 2026): the Application Team changes it; the Mock Team never.
        if (name === 'asha') {
          assert.ok((can.cols || []).includes(col), `${name}: the ${col} editor`);
          assert.strictEqual((await set(who, mineRow._id, { [col]: `Typed by ${name}` }, true)).status, 200, `${name}: ${col} saved`);
        } else {
          assert.ok(!(can.cols || []).includes(col), `${name}: no ${col} editor (answer 70)`);
          assert.strictEqual((await set(who, mineRow._id, { [col]: `Typed by ${name}` }, true)).status, 403, `${name}: ${col} refused`);
        }
        continue;
      }
      assert.ok(!(can.cols || []).includes(col), `${name}: no ${col} editor`);
      assert.strictEqual((await set(who, mineRow._id, { [col]: 'x' }, true)).status, 403, `${name}: ${col} refused`);
    }
  }
  // The Follow-up Team kept Remarks on its own students (its column); the visa's E-Visa is not its.
  const sunita = await login('sunita');
  const fu = (await sunita('GET', '/api/data')).json.sheets.flatMap((sh) => sh.rows).find((r) => Teams.worksOn(WHO.sunita, r));
  if (fu) {
    assert.strictEqual((await set(sunita, fu._id, { REMARKS: 'Follow-up remark' })).status, 200);
    assert.ok([403, 400].includes((await set(sunita, fu._id, { 'E-VISA': 'x' }, true)).status));
  }
});

// ---- in the browser ----

test('in the browser: a cell opens the card in the side panel, typing and pasting change nothing, the status cell works, no Move to Withdrawn',
  { timeout: 300000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
    let browser;
    try { browser = await playwright.chromium.launch(); } catch (e) { t.skip('no Chromium browser available'); return; }
    t.after(() => browser.close());
    const { base } = await boot(t);
    // How long a page may take to get somewhere under a full `npm test` (three files at once, each with a server and Chromium): these
    // waits end as soon as the page is there, so a long limit costs nothing on a quiet machine (11 Dec 2026).
    const WAIT = 60000;
    for (const name of ['owner', 'chief', 'asha', 'bikram', 'chitwan']) {
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
      const errors = [];
      try {
        const r = await ctx.request.post(base + '/api/login', { data: { username: name, password: PASSWORD } });
        assert.strictEqual(r.status(), 200, `${name} logs in`);
        const page = await ctx.newPage();
        page.on('pageerror', (e) => errors.push(e.message));
        const posts = [];
        page.on('request', (q) => { if (q.method() === 'POST' && new URL(q.url()).pathname === '/api/data') posts.push(q.postData()); });
        await page.goto(base + '/students');
        await page.waitForSelector('#body tr[data-row-idx] td[data-col="LAST NAME"]', { timeout: WAIT });
        await page.waitForTimeout(800);
        const cell = page.locator('#body tr[data-row-idx] td[data-col="LAST NAME"]').first();
        const before = (await cell.textContent()).trim();

        // A click opens the student card in the side panel.
        await cell.click();
        await page.waitForSelector('.p-drawer iframe', { timeout: WAIT });
        const frame = page.frameLocator('.p-drawer iframe');
        await frame.locator('.nc-actions').first().waitFor({ timeout: WAIT });
        assert.strictEqual(await frame.locator('button', { hasText: 'Move to Withdrawn' }).count(), 0, `${name}: no Move to Withdrawn on the card`);
        assert.strictEqual(await page.locator('.ui-toast', { hasText: 'You can edit this on the student card.' }).count(), 0, `${name}: no note on the click`);
        // Edit profile: the UK contact number and the Remarks for whoever could change them on All Students (not the Application or Mock Team).
        await frame.locator('button[aria-label="Edit profile"]').first().dispatchEvent('click');
        await frame.locator('dialog[open] form').first().waitFor({ timeout: WAIT });
        const sheetKept = !['asha', 'bikram'].includes(name);
        assert.strictEqual(await frame.locator('#ep-uk-contact-number').count(), sheetKept ? 1 : 0, `${name}: UK contact number in Edit profile`);
        assert.strictEqual(await frame.locator('#ep-remarks').count(), sheetKept ? 1 : 0, `${name}: Remarks in Edit profile`);
        await frame.locator('dialog[open] .p-dialog-foot button', { hasText: 'Cancel' }).first().dispatchEvent('click');
        await frame.locator('dialog[open]').first().waitFor({ state: 'detached', timeout: WAIT });
        await page.locator('.p-drawer-back').dispatchEvent('mousedown'); // a press beside the card closes it (card-drawer.js)
        await page.waitForSelector('.p-drawer', { state: 'detached', timeout: WAIT });

        // Typing over the cell changes nothing; Enter opens the card.
        // (the cell is still the sheet's cursor after the card closed)
        await page.keyboard.type('Zed');
        await settled(page);
        assert.strictEqual((await cell.textContent()).trim(), before, `${name}: typing does nothing`);
        assert.strictEqual(await cell.getAttribute('contenteditable'), null, `${name}: the cell never becomes a text box`);
        await page.keyboard.press('Escape');
        await page.keyboard.press('Enter');
        await page.waitForSelector('.p-drawer iframe', { timeout: WAIT });
        await page.locator('.p-drawer-back').dispatchEvent('mousedown');
        await page.waitForSelector('.p-drawer', { state: 'detached', timeout: WAIT });

        // A paste outside Application Status is refused with the words; Delete there too.
        await page.evaluate(() => {
          const td = document.querySelector('#body tr[data-row-idx] td[data-col="LAST NAME"]');
          const dt = new DataTransfer();
          dt.setData('text/plain', 'Pasted');
          td.focus();
          document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
        });
        await page.getByText('Only Application Status is changed here. Open the student card to change this.').first().waitFor({ timeout: WAIT });
        assert.strictEqual((await cell.textContent()).trim(), before, `${name}: paste does nothing`);
        assert.ok(await page.getByText('Only Application Status is changed here. Open the student card to change this.').first().isVisible(), `${name}: the paste message`);
        await page.keyboard.press('Delete');
        await settled(page);
        assert.strictEqual((await cell.textContent()).trim(), before, `${name}: Delete does nothing`);

        // Application Status still opens its list (a real drop-down) for a student the account works on.
        const status = page.locator('#body tr[data-row-idx] td[data-col="APPLICATION STATUS"] .sel-face:not([aria-disabled="true"])').first();
        if (await status.count()) {
          await status.click();
          await until(page, () => document.querySelectorAll('#body td[data-col="APPLICATION STATUS"] select:not([disabled])').length > 0);
          assert.ok(await page.locator('#body td[data-col="APPLICATION STATUS"] select:not([disabled])').count() > 0, `${name}: the status list opens`);
          assert.strictEqual(await page.locator('.p-drawer').count(), 0, `${name}: the status cell does not open the card`);
          await page.keyboard.press('Escape');
        } else assert.ok(['bikram'].includes(name), `${name}: a status the account may change is on the first screen`);
        await page.waitForTimeout(1500);
        assert.ok(posts.every((p) => !/Zed|Pasted/.test(p || '')), `${name}: nothing typed or pasted was sent`);
        assert.deepStrictEqual(errors, [], `${name}: no script error`);
      } finally { await ctx.close(); }
    }
  });
