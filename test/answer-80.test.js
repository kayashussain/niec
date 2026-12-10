// The owner's answer 80 (10 Dec 2026): "All Students looks complete, not half filled"; the UK contact number in the Visa tab's Edit;
// one document "English Test Report / Medium Of Instruction".
//   1. All Students: an empty number cell shows 0, an empty text cell (or one holding only "NA", "N/A" or "-") "Not provided", in
//      grey, drawn by the style sheet from data-ph: the cell's own text stays empty, so a search, a copy or a filter reads the cell as
//      before (nothing is written: decision 2). Dates and dropdowns keep their look. The card's read-only details say the same words.
//   2. The Visa tab's Edit window has the UK contact number (the same column as Edit profile, saved with the window's Check before saving).
//   3. The Application tab lists one document "English Test Report / Medium Of Instruction" (the English Test Report's key); a Medium Of
//      Instruction kept before shows in it and completes it; a new file is kept under the one key; the old key is read, never written.
// Made-up students and accounts only (scripts/demo-data.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const Fields = require('../student-details/card-fields');
const { createStudentFiles } = require('../student-details/student-files');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const { freePort } = require('./helpers/free-port');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// An older Medium Of Instruction file, kept as version 1.6 kept it (index.json and the file).
function keepOldMoi(dir, rowId) {
  const folder = path.join(dir, 'student-files', rowId);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'medium-of-instruction-0a1b2c3d4e5f.pdf'), PDF);
  fs.writeFileSync(path.join(folder, 'index.json'), JSON.stringify({ files: { 'medium-of-instruction': { key: 'medium-of-instruction', slot: 1, type: 'Medium Of Instruction', tab: 'application', name: 'Medium Of Instruction_Made Up.pdf', stored: 'medium-of-instruction-0a1b2c3d4e5f.pdf', ext: '.pdf', size: PDF.length, uploadedAt: '2026-12-01T05:00:00.000Z', uploadedBy: 'Asha Demo' } } }));
}

test('3: one document in the Application tab; an older Medium Of Instruction is read in it, a new file goes under the one key', (t) => {
  assert.deepStrictEqual(Fields.documentTypesOf('application').map((d) => d.name), ['Academics', 'Passport', 'English Test Report / Medium Of Instruction', 'Curriculum Vitae', 'Letter Of Recommendation', 'Statement Of Purpose', 'Offer Letter', 'Deferred Offer Letter', 'Additional / Supporting Document']); // answer 84: the two offer letters
  const one = Fields.documentType('english-test-report');
  assert.strictEqual(one.name, 'English Test Report / Medium Of Instruction', 'the English Test Report\'s key, so its files stay where they are');
  assert.strictEqual(one.required, true);
  const older = Fields.documentType('medium-of-instruction');
  assert.ok(older, 'the older type is still known (its files are read)');
  assert.strictEqual(older.olderOf, 'english-test-report');
  assert.strictEqual(older.required, false, 'never counted as missing by itself');
  assert.deepStrictEqual(Fields.documentKeysOf('english-test-report'), ['english-test-report', 'medium-of-instruction']);
  // Every other tab's list is as before.
  assert.deepStrictEqual(['mock', 'payment', 'cas', 'visa'].map((tab) => Fields.documentTypesOf(tab).length), [1, 4, 3, 2]);

  const dir = tempDir('niec-answer-80-files-', t);
  keepOldMoi(dir, 'row-moi');
  const files = createStudentFiles({ dir });
  const ix = files.index('row-moi');
  assert.deepStrictEqual(Object.keys(ix), ['medium-of-instruction'], 'the older file is still listed');
  assert.ok(files.file('row-moi', 'medium-of-instruction').path.endsWith('.pdf'), 'and served');
  // Nothing new is kept under the older key.
  const refused = files.save('row-moi', 'medium-of-instruction', 'Made Up', '.pdf', PDF, 'Owner Demo');
  assert.strictEqual(refused.status, 400);
  assert.match(refused.error, /English Test Report \/ Medium Of Instruction/);
  // A new upload into the one document: its key, its name; the older file stays.
  const saved = files.save('row-moi', 'english-test-report', 'Made Up', '.pdf', PDF, 'Owner Demo');
  assert.strictEqual(saved.entry.key, 'english-test-report');
  assert.strictEqual(saved.entry.name, 'English Test Report-Medium Of Instruction_Made Up.pdf');
  assert.deepStrictEqual(Object.keys(files.index('row-moi')).sort(), ['english-test-report', 'medium-of-instruction'], 'no file lost');
});

test('1: the words are drawn from data-ph, never written into a cell, and every other page reads the cell as before', () => {
  const app = read('student-details/app.js');
  assert.match(app, /function cellPlaceholder\(col, val\)/);
  assert.match(app, /return NUM_COLS\.has\(col\) \? '0' : 'Not provided';/);
  const plain = app.slice(app.indexOf('  function showPlain('), app.indexOf('  function moneyText('));
  assert.ok(plain.includes("td.textContent = ph ? '' : moneyText(col, val);"), 'the cell\'s own text stays empty');
  assert.ok(plain.includes('td.dataset.ph = ph'), 'the words are kept apart');
  assert.ok(!/rows\[[^\]]+\]\[col\] = .*(Not provided|'0')/.test(app), 'nothing is written into a row');
  const css = read('student-details/all-students.css');
  assert.match(css, /#sheet td\.ph:not\(\.editing\)::before \{ content: attr\(data-ph\); color: var\(--as-mute\);[^}]*user-select: none;/);
});

async function demoServer(t) {
  const root = tempDir('niec-answer-80-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const jan27 = demo.workbook.sheets[2];
  // Kept in the cells as people typed them: "NA" and "-" in text columns, "NA" in a number column.
  const na = jan27.rows.find((r) => r[S] === 'Application Stage');
  Object.assign(na, { 'NOC NUMBER': 'NA', 'UK CONTACT NUMBER': '-', 'EARLY BIRD DISCOUNT': 'NA' });
  const visa = jan27.rows.find((r) => r[S] === 'Visa Lodge');
  visa['UK CONTACT NUMBER'] = '';
  const moi = jan27.rows.find((r) => r[S] === 'Application Stage' && r !== na);
  keepOldMoi(dir, moi._id);
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('asha', 'staff', ['application'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  const rowOf = (id) => stored().sheets.flatMap((s) => s.rows).find((r) => r._id === id);
  return { base, stored, rowOf, na, visa, moi };
}

test('in the browser: All Students, the Visa tab\'s Edit and the one document', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, stored, rowOf, na, visa, moi } = await demoServer(t);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
  const before = JSON.stringify(stored().sheets);

  // ---- 1. All Students ----
  await page.goto('/students');
  await page.waitForSelector('#sheet tbody td[data-col]');
  await wait(800);
  const look = await page.evaluate(() => {
    const out = { blank: [], wrong: [], na: null, numZero: 0, textNone: 0 };
    document.querySelectorAll('#sheet tbody td[data-col]').forEach((td) => {
      const col = td.dataset.col; const t = td.textContent.trim();
      const shown = getComputedStyle(td, '::before').content.replace(/^"|"$/g, '');
      if (td.dataset.ph) {
        if (t) out.wrong.push(`${col}: text "${t}" beside the placeholder`);
        if (shown !== td.dataset.ph) out.wrong.push(`${col}: drawn "${shown}"`);
        if (td.classList.contains('num')) { if (td.dataset.ph !== '0') out.wrong.push(`${col}: number shows ${td.dataset.ph}`); else out.numZero += 1; }
        else if (td.dataset.ph !== 'Not provided') out.wrong.push(`${col}: text shows ${td.dataset.ph}`); else out.textNone += 1;
      } else if (!t && !td.querySelector('select, .sel-face, input') && !td.classList.contains('date') && !td.classList.contains('lang-test')) out.blank.push(col);
      if (/^(NA|N\/A|-)$/i.test(t)) out.wrong.push(`${col}: shows "${t}"`);
    });
    return out;
  });
  assert.deepStrictEqual(look.blank, [], 'no blank number or text cell');
  assert.deepStrictEqual(look.wrong, []);
  assert.ok(look.numZero > 20 && look.textNone > 20, JSON.stringify(look));
  // The row with "NA" and "-": the words, and the cell keeps what it holds.
  const naRow = await page.evaluate((id) => {
    const name = (c) => [...document.querySelectorAll(`#sheet tbody td[data-col="${c}"]`)];
    const tr = [...document.querySelectorAll('#sheet tbody tr')].find((r) => r.querySelector('td[data-col="EMAIL"]') && r.querySelector('td[data-col="EMAIL"]').textContent.trim() === id);
    if (!tr) return null;
    return ['NOC NUMBER', 'UK CONTACT NUMBER', 'EARLY BIRD DISCOUNT'].map((c) => { const td = tr.querySelector(`td[data-col="${c}"]`); return td ? [td.textContent, td.dataset.ph] : null; });
  }, na.EMAIL);
  assert.deepStrictEqual(naRow, [['', 'Not provided'], ['', 'Not provided'], ['', '0']]);
  // A search for the words finds nothing they stand for; the cell is copied as what it holds (empty).
  const count = () => page.evaluate(() => document.querySelectorAll('#sheet tbody tr[data-row-idx]').length);
  const all = await count();
  await page.fill('#search', 'Not provided');
  await wait(600);
  assert.strictEqual(await count(), 0, 'a search for "Not provided" matches no placeholder');
  await page.fill('#search', '');
  await wait(600);
  assert.strictEqual(await count(), all);
  const ukTd = page.locator('#sheet tbody td.ph[data-col="UK CONTACT NUMBER"]').first();
  await ukTd.click();
  const copied = await page.evaluate(() => { const dt = new DataTransfer(); document.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true })); return dt.getData('text/plain'); });
  assert.strictEqual(copied, '', 'copying an empty cell gives nothing');
  // The words are not selectable text.
  assert.strictEqual(await ukTd.evaluate((td) => getComputedStyle(td, '::before').userSelect), 'none');
  assert.strictEqual(JSON.stringify(stored().sheets), before, 'opening All Students wrote nothing');

  // ---- 2. The Visa tab: the UK contact number line, and its box in Edit ----
  await page.goto(`/student?id=${visa._id}`);
  await page.getByRole('tab', { name: /^Visa/ }).click();
  const ukLine = page.locator('.lg-visa .nc-row', { hasText: 'UK contact number' });
  assert.strictEqual((await ukLine.locator('dd').textContent()).trim(), 'Not provided');
  await page.locator('.lg-visa').getByRole('button', { name: 'Edit' }).click();
  const win = page.locator('dialog[open]').first();
  const box = win.getByLabel('UK contact number', { exact: true });
  await box.waitFor();
  assert.strictEqual(await box.getAttribute('type'), 'tel');
  assert.strictEqual(await box.getAttribute('maxlength'), '40');
  assert.strictEqual(await box.isDisabled(), false, 'Admin may change it');
  await box.fill('+44 7700 900123');
  await win.getByText(/Will change: UK contact number\./).waitFor();
  await win.getByRole('button', { name: 'Check before saving' }).click();
  await win.getByRole('button', { name: 'Yes, this is correct' }).click();
  await page.locator('.ui-toast-text', { hasText: 'Visa saved' }).waitFor();
  assert.strictEqual(rowOf(visa._id)['UK CONTACT NUMBER'], '+44 7700 900123');
  assert.strictEqual(rowOf(visa._id)[S], 'Visa Lodge', 'the stage stays');
  assert.strictEqual((await page.locator('.lg-visa .nc-row', { hasText: 'UK contact number' }).locator('dd').textContent()).trim(), '+44 7700 900123');

  // The Application details: "NA" kept in the NOC number reads "Not provided".
  await page.goto(`/student?id=${na._id}`);
  await page.getByRole('tab', { name: /^Application/ }).click();
  assert.strictEqual((await page.locator('.lg-appdetails .nc-row', { hasText: 'NOC number' }).locator('dd').textContent()).trim(), 'Not provided');

  // ---- 3. The one document, completed by an older Medium Of Instruction ----
  await page.goto(`/student?id=${moi._id}`);
  await page.getByRole('tab', { name: /^Application/ }).click();
  const docs = page.locator('.lg-docs');
  const names = (await docs.locator('.nc-doc-name').allTextContents()).map((x) => x.trim());
  assert.deepStrictEqual(names, ['Academics', 'Passport', 'English Test Report / Medium of Instruction', 'Curriculum Vitae', 'Letter of Recommendation', 'Statement of Purpose', 'Offer Letter', 'Additional / Supporting Document']); // answer 84: the Offer Letter (the Deferred Offer Letter only on a deferred student)
  const one = docs.locator('.nc-doc', { hasText: 'English Test Report / Medium of Instruction' });
  assert.match(await one.getAttribute('class'), /is-up/, 'complete');
  assert.strictEqual(await one.locator('.is-missing').count(), 0, 'not missing');
  // Answer 83: View opens the viewer, whose Download fetches the older file by its own key.
  await one.getByRole('button', { name: 'View' }).click();
  const viewer = page.locator('dialog.lg-viewer[open]');
  assert.match(await viewer.getByRole('link', { name: 'Download' }).getAttribute('href'), /\/files\/medium-of-instruction$/, 'the older file, by its own key');
  await viewer.getByRole('button', { name: 'Close' }).click();
  await viewer.waitFor({ state: 'detached' });
  const got = await ctx.request.get(`/api/cards/${moi._id}/files/medium-of-instruction`);
  assert.strictEqual(got.status(), 200);
  // The upload window offers the one document, and a new file goes under its key.
  await one.getByRole('button', { name: 'Change' }).click();
  await one.getByRole('menuitem', { name: 'Add another file' }).click();
  const up = page.locator('dialog[open]').first();
  const typeBox = up.getByLabel('Document type');
  assert.strictEqual(await typeBox.inputValue(), 'english-test-report');
  assert.ok(!(await typeBox.locator('option').allTextContents()).includes('Medium of Instruction'), 'never offered alone');
  assert.deepStrictEqual(errors, []);
});
