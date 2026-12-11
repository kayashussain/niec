// The owner's answer 78 (10 Dec 2026): "give me the option to select the intake of the student in the Profile section's edit option."
//   - Edit profile on the card has an Intake (the intakes as All Students lists them, the student's own chosen) for Admin and the
//     Manager only; every team: not shown, and the server refuses the move. (Answer 97, 11 Dec 2026, adds a branch on its own students
//     and the Application Team: test/answer-97.test.js.)
//   - Save with another intake asks first ("Move <name> from <intake> to <intake>? Everything on the student stays ...") and then moves.
//   - POST /api/cards/:id/intake { from, to }: the row taken off its sheet and put at the end of the other, every cell (a column the other
//     intake lacks too) and mark kept, the card intact, the stage unchanged (unlike Defer), the revision bumped; both ways; a stale
//     "from" refused (409) with nothing changed; one line in Notes and history and one in Activity.
//   - A Defer student moved by hand keeps Defer and is marked as arrived there (_deferredInto), so All Students never moves it on by itself.
// Made-up students and accounts only (scripts/demo-data.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const { freePort } = require('./helpers/free-port');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t) {
  const root = tempDir('niec-answer-78-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const [jan26, sep26, jan27] = demo.workbook.sheets;
  // A student with a cell of a column no intake has and a colour mark; a deferred student on Sep 2026 (arrived there by Defer, so
  // still "Defer"); a student with an old Defer mark on another stage.
  const plain = jan27.rows.find((r) => r[S] === 'Application Stage');
  Object.assign(plain, { 'OLD COLUMN': 'kept value', _color: 'yellow' });
  const deferred = sep26.rows.find((r) => r[S] === 'Inquiry');
  Object.assign(deferred, { [S]: 'Defer', _deferredInto: sep26.id });
  const oldMark = jan27.rows.find((r) => r[S] === 'Mock Stage');
  oldMark._deferredInto = jan27.id;
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']), person('palpa', 'staff', ['palpa'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in: ${r.text}`);
    return call;
  };
  const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  const where = (wb, id) => { for (const sh of wb.sheets) { const i = sh.rows.findIndex((r) => r._id === id); if (i !== -1) return { sheet: sh, row: sh.rows[i], index: i }; } return null; };
  return { base, client, stored, where, sheets: { jan26, sep26, jan27 }, plain, deferred, oldMark };
}

test('the route: Admin and the Manager move a student both ways with everything kept; teams refused; a stale "from" refused', { timeout: 120000 }, async (t) => {
  const { client, stored, where, sheets: { jan26, sep26, jan27 }, plain, deferred, oldMark } = await demoServer(t);
  const owner = await client('owner');
  const move = (c, row, from, to) => c('POST', `/api/cards/${row._id}/intake`, { from, to });

  // The card offers it to Admin and the Manager only, with the intakes newest first.
  const card0 = (await owner('GET', `/api/cards/${plain._id}`)).json;
  assert.strictEqual(card0.can.intake, true);
  assert.deepStrictEqual(card0.intakes.map((x) => x.name), ['Jan Intake 2027', 'Sep Intake 2026', 'Jan Intake 2026']);
  assert.strictEqual(card0.student.sheetId, jan27.id);
  const notesBefore = card0.card.notes.length;
  const optionsBefore = JSON.stringify(card0.card.options);
  const tasksBefore = JSON.stringify(card0.card.tasks);

  // A team that may not edit this student: no field, and the server refuses. (Answer 97 and its widening, "everyone can change it",
  // opened it to everyone who edits the student: test/answer-97.test.js.)
  for (const u of ['sunita']) {
    const c = await client(u);
    const seen = await c('GET', `/api/cards/${plain._id}`);
    if (seen.status === 200) { assert.notStrictEqual(seen.json.can.intake, true, `${u}: no Intake`); assert.strictEqual(seen.json.intakes, undefined, `${u}: no intakes list`); }
    const r = await move(c, plain, jan27.id, sep26.id);
    assert.ok([403, 404].includes(r.status), `${u} is refused: ${r.status}`);
  }
  assert.strictEqual(where(stored(), plain._id).sheet.id, jan27.id, 'nothing moved');

  // Admin: back to an earlier intake. Every cell and mark the same, at the end of the other sheet, the revision bumped.
  const wb0 = stored();
  const was = where(wb0, plain._id).row;
  const r1 = await move(owner, plain, jan27.id, sep26.id);
  assert.strictEqual(r1.status, 200, r1.text);
  const wb1 = stored();
  assert.strictEqual(wb1.revision, wb0.revision + 1, 'the revision is bumped so open pages reload');
  const now1 = where(wb1, plain._id);
  assert.strictEqual(now1.sheet.id, sep26.id);
  assert.strictEqual(now1.index, now1.sheet.rows.length - 1, 'appended at the end');
  assert.deepStrictEqual(now1.row, was, 'every cell and mark the same, the stage and the old column too');
  assert.strictEqual(wb1.sheets.find((s) => s.id === jan27.id).rows.length, wb0.sheets.find((s) => s.id === jan27.id).rows.length - 1);
  assert.strictEqual(wb1.sheets.find((s) => s.id === sep26.id).rows.length, wb0.sheets.find((s) => s.id === sep26.id).rows.length + 1);
  assert.strictEqual(wb1.sheets.find((s) => s.id === jan26.id).rows.length, wb0.sheets.find((s) => s.id === jan26.id).rows.length);
  // The card, kept by the row's id: intact, with one more line.
  const card1 = (await owner('GET', `/api/cards/${plain._id}`)).json;
  assert.strictEqual(card1.student.intake, 'Sep Intake 2026');
  assert.strictEqual(card1.student.stage, 'Application Stage');
  assert.strictEqual(JSON.stringify(card1.card.options), optionsBefore);
  assert.strictEqual(JSON.stringify(card1.card.tasks), tasksBefore);
  assert.strictEqual(card1.card.notes.length, notesBefore + 1, 'one line only');
  const line = card1.card.notes[card1.card.notes.length - 1];
  assert.deepStrictEqual([line.kind, line.text, line.by], ['stage', 'Moved from Jan Intake 2027 to Sep Intake 2026', 'Owner Demo']);

  // A stale "from" (the window showed Jan 2027): refused, nothing changed.
  const stale = await move(owner, plain, jan27.id, jan26.id);
  assert.strictEqual(stale.status, 409, stale.text);
  assert.match(stale.json.error, /no longer on Jan Intake 2027/);
  assert.strictEqual(stored().revision, wb1.revision, 'nothing written');
  // The same intake, or an intake that does not exist: refused.
  assert.strictEqual((await move(owner, plain, sep26.id, sep26.id)).status, 400);
  assert.strictEqual((await move(owner, plain, sep26.id, 'sheet-nope')).status, 400);

  // The Manager: forward again, to the later intake.
  const chief = await client('chief');
  assert.strictEqual((await chief('GET', `/api/cards/${plain._id}`)).json.can.intake, true);
  const r2 = await move(chief, plain, sep26.id, jan27.id);
  assert.strictEqual(r2.status, 200, r2.text);
  assert.deepStrictEqual(where(stored(), plain._id).row, was);
  assert.strictEqual(where(stored(), plain._id).sheet.id, jan27.id);
  const notes2 = (await owner('GET', `/api/cards/${plain._id}`)).json.card.notes;
  assert.deepStrictEqual(notes2.slice(-1).map((n) => [n.text, n.by]), [['Moved from Sep Intake 2026 to Jan Intake 2027', 'Chief Demo']]);

  // Activity: one line each.
  const log = JSON.stringify((await owner('GET', '/api/activity?q=' + encodeURIComponent('moved from') + '&limit=50')).json);
  assert.ok(log.includes('moved from Jan Intake 2027 to Sep Intake 2026'), log.slice(0, 400));
  assert.ok(log.includes('moved from Sep Intake 2026 to Jan Intake 2027'));
  assert.ok(log.includes('Moved to another intake'));

  // A deferred student moved by hand to an earlier intake keeps Defer and is marked as arrived there (not moved on by All Students).
  const d0 = where(stored(), deferred._id).row;
  assert.strictEqual((await move(owner, deferred, sep26.id, jan26.id)).status, 200);
  const d1 = where(stored(), deferred._id);
  assert.strictEqual(d1.sheet.id, jan26.id);
  assert.strictEqual(d1.row[S], 'Defer', 'the stage stays');
  assert.strictEqual(d1.row._deferredInto, jan26.id);
  assert.deepStrictEqual({ ...d1.row, _deferredInto: undefined }, { ...d0, _deferredInto: undefined }, 'nothing else changed');
  const dn = (await owner('GET', `/api/cards/${deferred._id}`)).json.card.notes.filter((n) => n.kind === 'stage');
  assert.deepStrictEqual(dn.map((n) => n.text), ['Moved from Sep Intake 2026 to Jan Intake 2026'], 'no Defer line written by the move');
  // An old Defer mark on another stage has no use after a move: cleared, the stage kept.
  assert.strictEqual((await move(owner, oldMark, jan27.id, sep26.id)).status, 200);
  const o1 = where(stored(), oldMark._id).row;
  assert.strictEqual(o1._deferredInto, undefined);
  assert.strictEqual(o1[S], 'Mock Stage');
});

test('the card: Intake in Edit profile for Admin only, the question first, the move, the student on the other intake and the history line', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, client, stored, where, sheets: { sep26, jan27 }, plain } = await demoServer(t);
  const login = async (username) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: PASSWORD } })).ok());
    return ctx.newPage();
  };
  const errors = [];
  const edit = async (page) => {
    page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
    await page.goto(`/student?id=${plain._id}`);
    await page.getByRole('button', { name: 'Edit profile' }).first().click();
    const win = page.locator('dialog[open]').first();
    await win.getByLabel('First name').waitFor();
    return win;
  };
  // Which teams see it since answer 97: test/answer-97.test.js.
  // Admin: the Intake, the student's own chosen, newest first.
  const page = await login('owner');
  const win = await edit(page);
  const box = win.getByLabel('Intake', { exact: true });
  assert.strictEqual(await box.inputValue(), jan27.id);
  assert.deepStrictEqual(await box.locator('option').allTextContents(), ['Jan Intake 2027', 'Sep Intake 2026', 'Jan Intake 2026']);
  await box.selectOption(sep26.id);
  await win.getByText('Will change: Intake.').waitFor();
  await win.getByRole('button', { name: 'Save changes' }).click();
  const ask = page.locator('dialog.ui-dialog[open]');
  await ask.waitFor();
  assert.strictEqual(await ask.locator('h2').textContent(), 'Move to another intake?');
  const name = [plain['FIRST NAME'], plain['LAST NAME']].filter(Boolean).join(' ');
  assert.strictEqual((await ask.locator('p').textContent()).replace(/\s+/g, ' ').trim(), `Move ${name} from Jan Intake 2027 to Sep Intake 2026? Everything on the student stays: stage, details, applications, tasks and notes.`);
  // Cancel moves nothing.
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await ask.waitFor({ state: 'detached' });
  assert.strictEqual(where(stored(), plain._id).sheet.id, jan27.id, 'Cancel moves nothing');
  await win.getByRole('button', { name: 'Save changes' }).click();
  await ask.getByRole('button', { name: 'Yes, move' }).click();
  await page.locator('.ui-toast-text', { hasText: 'Moved to Sep Intake 2026' }).waitFor();
  assert.strictEqual(where(stored(), plain._id).sheet.id, sep26.id);
  await page.getByText('Moved from Jan Intake 2027 to Sep Intake 2026').first().waitFor();
  const owner = await client('owner');
  assert.strictEqual((await owner('GET', `/api/cards/${plain._id}`)).json.student.stage, 'Application Stage', 'the stage stays');
  assert.deepStrictEqual(errors, []);
});
