// The owner's decision of 8 Dec 2026 (CLAUDE.md answer 64): every team may input or change a student's Student Source, with a
// warning when a source that is already there is changed.
//   - Rights: the Application, Mock and Follow-up Teams and the branches set or change the source of every student whose profile they
//     may change on the card; view-only accounts never; the server allows exactly what the card offers (can.source).
//   - Empty to filled: no question. Filled to different (the source or one of its details): "Change the source?" first, Cancel focused.
//   - Into or out of a branch: one more line saying whose list the student then shows in ("your branch's" for the person's own).
//   - The record: "Student source changed from A to B by Name" in the student's Notes and history and in Activity.
//   - All Students has no source cell, so its saves never change a source.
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
const Teams = require('../shared/teams');
const F = require('../student-details/card-fields');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const SRC = 'STUDENT SOURCE';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t) {
  const root = tempDir('niec-source-change-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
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
  const rows = demo.workbook.sheets[demo.workbook.sheets.length - 1].rows;
  return { base, rows, client };
}

test('the rule: every team changes a student source, a view-only account never; every other right is unchanged', () => {
  const row = { _id: 'a', [SRC]: 'Social Media', [S]: 'Application Stage' };
  ['application', 'mock', 'followup', 'chitwan', 'palpa'].forEach((d) => {
    const x = { role: 'staff', departments: [d] };
    assert.ok(Teams.canEdit(x, SRC, row), `${d} changes a source`);
    assert.ok(Teams.canEdit(x, SRC, { ...row, [SRC]: '' }), `${d} fills in a blank source`);
    assert.ok(Teams.canEdit(x, SRC, { ...row, [SRC]: 'Chitwan Branch' }), `${d} changes a branch student's source`);
  });
  assert.ok(!Teams.canEdit({ role: 'student', departments: [] }, SRC, row), 'a view-only login never');
  // Unchanged: the Mock Team does not change the university; a branch does not change another branch's student's fees.
  assert.ok(!Teams.canEdit({ role: 'staff', departments: ['mock'] }, 'UNIVERSITY NAME', row));
  assert.ok(!Teams.canEdit({ role: 'staff', departments: ['chitwan'] }, 'GROSS FEE', { ...row, [SRC]: 'Pokhara Branch' }));
  assert.ok(Teams.canEdit({ role: 'staff', departments: ['chitwan'] }, 'GROSS FEE', { ...row, [SRC]: 'Chitwan Branch' }));
});

test('the words: no question from empty, the question from filled, and the branch lines', () => {
  assert.strictEqual(F.sourceChange({ source: '' }, { source: 'Visitor', detail: 'Walked in' }), null, 'empty to filled: no question');
  assert.strictEqual(F.sourceChange({ source: 'Visitor', detail: '' }, { source: 'Visitor', detail: 'Walked in' }), null, 'an empty detail filled in: no question');
  assert.strictEqual(F.sourceChange({ source: 'Visitor', detail: 'Walked in' }, { source: 'Visitor', detail: 'Walked in' }), null, 'nothing changed');
  assert.deepStrictEqual(F.sourceChange({ source: 'Visitor', detail: 'Walked in' }, { source: 'Visitor', detail: 'Phone call' }),
    { from: 'Visitor (Walked in)', to: 'Visitor (Phone call)', branch: '', tasks: '' }, 'a detail changed: asked');
  assert.deepStrictEqual(F.sourceChange({ source: 'Social Media', platform: 'Facebook', detail: 'Facebook' }, { source: 'Agent', detail: 'Global Reach' }),
    { from: 'Social Media (Facebook)', to: 'Agent (Global Reach)', branch: '', tasks: '' });
  assert.strictEqual(F.sourceChange({ source: 'Visitor' }, { source: 'Chitwan Branch' }).branch, "The student will then show in Chitwan Branch's list.");
  assert.strictEqual(F.sourceChange({ source: 'Pokhara Branch' }, { source: 'Visitor' }).branch, "The student will no longer show in Pokhara Branch's list.");
  assert.strictEqual(F.sourceChange({ source: 'Chitwan Branch' }, { source: 'Visitor' }, ['Chitwan Branch']).branch, "The student will no longer show in your branch's list.");
  assert.strictEqual(F.sourceChange({ source: 'Pokhara Branch' }, { source: 'Chitwan Branch' }).branch, "The student will then show in Chitwan Branch's list, and no longer in Pokhara Branch's.");
  assert.strictEqual(F.sourceChange({ source: 'Chitwan Branch' }, { source: 'Palpa Branch' }, ['Chitwan Branch']).branch, "The student will then show in Palpa Branch's list, and no longer in your branch's.");
});

test('the server: each team both ways, the card says the same, the history line, and All Students never changes a source', { timeout: 120000 }, async (t) => {
  const { rows, client } = await demoServer(t);
  const owner = await client('owner');
  const at = (stage, src) => rows.find((r) => r[S] === stage && r[SRC] === src);
  const src = (c, row, body) => c('POST', `/api/cards/${row._id}/source`, body);
  const can = async (c, row) => { const r = await c('GET', `/api/cards/${row._id}`); return r.status === 200 ? r.json.can.source : null; };

  // The Application Team: an Application Stage student, to a branch too.
  const asha = await client('asha');
  const app1 = at('Application Stage', 'Social Media');
  assert.strictEqual(await can(asha, app1), true);
  assert.strictEqual((await src(asha, app1, { source: 'Chitwan Branch', detail: '', platform: '', way: '', remarks: '' })).status, 200);
  const notes = (await owner('GET', `/api/cards/${app1._id}`)).json.card.notes.map((n) => n.text);
  assert.ok(notes.some((x) => /^Student source changed from Social Media( \(.+\))? to Chitwan Branch by Asha Demo\.$/.test(x)), notes.join(' | '));
  const log = (await owner('GET', '/api/activity?q=' + encodeURIComponent('Student source changed') + '&limit=20')).json;
  assert.ok(JSON.stringify(log).includes('to Chitwan Branch by Asha Demo'), 'and in Activity');
  // A made-up source never.
  assert.strictEqual((await src(asha, app1, { source: 'Made Up' })).status, 400);

  // The Mock Team: a Mock Stage student, with its detail.
  const bikram = await client('bikram');
  const mock1 = at('Mock Stage', 'Reference');
  assert.strictEqual(await can(bikram, mock1), true);
  assert.strictEqual((await src(bikram, mock1, { source: 'Visitor', detail: 'Walked in' })).status, 200);
  const mc = (await owner('GET', `/api/cards/${mock1._id}`)).json;
  assert.deepStrictEqual([mc.student.source, mc.card.profile.sourceDetail], ['Visitor', 'Walked in']);

  // The Follow-up Team: its own Inquiry student yes; a student past Inquiry it only looks at (or does not see) no.
  const sunita = await client('sunita');
  const inq = at('Inquiry', 'Visitor');
  assert.strictEqual(await can(sunita, inq), true);
  assert.strictEqual((await src(sunita, inq, { source: 'Palpa Branch' })).status, 200);
  const past = at('Payment Stage', 'Visitor');
  assert.notStrictEqual(await can(sunita, past), true, 'not on a student past Inquiry');
  assert.ok([403, 404].includes((await src(sunita, past, { source: 'Events' })).status));

  // A branch: its own student, out of its list (the card is told the student is gone); another branch's student no.
  const chitwan = await client('chitwan');
  const own = at('Inquiry', 'Chitwan Branch');
  assert.strictEqual(await can(chitwan, own), true);
  const out = await src(chitwan, own, { source: 'Visitor', detail: 'Walked in' });
  assert.strictEqual(out.status, 200, out.text);
  assert.strictEqual(out.json.gone, true, 'the student left the branch\'s list');
  assert.strictEqual((await chitwan('GET', `/api/cards/${own._id}`)).status, 404);
  const other = at('Inquiry', 'Pokhara Branch');
  assert.ok([403, 404].includes((await src(chitwan, other, { source: 'Visitor' })).status), 'not another branch\'s student');
  // Palpa now has the Follow-up Team's student, and changes it.
  const palpa = await client('palpa');
  assert.strictEqual(await can(palpa, inq), true);
  assert.strictEqual((await src(palpa, inq, { source: 'Palpa Branch' })).status, 200, 'no change, no line');
  assert.strictEqual((await owner('GET', `/api/cards/${inq._id}`)).json.card.notes.filter((n) => /^Student source changed/.test(n.text)).length, 1);

  // Add student: a team gives a branch as the source of a new student too.
  const added = await asha('POST', '/api/students/new', { fields: { 'FIRST NAME': 'Testa', 'LAST NAME': 'Branchadd', EMAIL: 'testa.branchadd@example.com', 'CONTACT NUMBER': '9800099911', 'STUDENT SOURCE': 'Chitwan Branch' }, profile: {} });
  assert.strictEqual(added.status, 200, added.text);
  assert.strictEqual((await chitwan('GET', `/api/cards/${added.json.id}`)).json.student.source, 'Chitwan Branch', 'and the branch then has the student');

  // Admin and the Manager as before.
  const chief = await client('chief');
  assert.strictEqual((await src(chief, app1, { source: 'Events' })).status, 200);
  assert.strictEqual((await src(owner, app1, { source: 'Agent' })).status, 200);

  // All Students has no source cell: a team's sheet save that changes one is refused, the source unchanged.
  const view = (await asha('GET', '/api/data')).json;
  const target = view.sheets.flatMap((sh) => sh.rows).find((r) => r._id === app1._id) || view.sheets.flatMap((sh) => sh.rows).find((r) => r[S] === 'Application Stage');
  const sheets = view.sheets.map((sh) => ({ ...sh, rows: sh.rows.map((r) => (r._id === target._id ? { ...r, [SRC]: 'Visitor' } : r)) }));
  const saved = await asha('POST', '/api/data', { baseRevision: view.revision, sheets });
  assert.strictEqual(saved.status, 400, saved.text); // answer 66: any cell but the stage is refused from the sheet, named
  assert.match(saved.json.error, /on the student card/);
  assert.notStrictEqual((await owner('GET', `/api/cards/${target._id}`)).json.student.source, 'Visitor');
});

test('the card: no question from empty, "Change the source?" from filled (Cancel first), the branch line, and Cancel saves nothing', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, rows, client } = await demoServer(t);
  const owner = await client('owner');
  const blank = rows.find((r) => r[S] === 'Application Stage' && r[SRC] === 'Reference');
  // A student with no source yet (Admin clears it).
  assert.strictEqual((await owner('POST', `/api/cards/${blank._id}/source`, { source: '', detail: '' })).status, 200);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'asha', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
  const edit = async (row) => {
    await page.goto(`/student?id=${row._id}`);
    await page.getByRole('button', { name: 'Edit profile' }).first().click();
    const win = page.locator('dialog[open]').first();
    await win.getByLabel('Where did the student come from?').waitFor();
    assert.strictEqual(await page.getByText('Only Admin changes the source.').count(), 0, 'the old line is gone');
    return win;
  };
  // Empty to filled: saved at once, no question.
  let win = await edit(blank);
  await win.getByLabel('Where did the student come from?').selectOption('Head Office');
  await win.getByLabel('Student source').selectOption('Visitor');
  await win.getByLabel('How they reached us').selectOption('Walked in');
  await win.getByRole('button', { name: 'Save changes' }).click();
  await page.locator('.ui-toast-text', { hasText: 'Profile saved' }).waitFor();
  assert.strictEqual(await page.locator('dialog.ui-dialog').count(), 0, 'no question');
  assert.strictEqual((await owner('GET', `/api/cards/${blank._id}`)).json.student.source, 'Visitor');

  // Filled to different, into a branch: the question, Cancel first; Cancel saves nothing.
  win = await edit(blank);
  await win.getByLabel('Where did the student come from?').selectOption('Branch');
  await win.getByLabel('Which branch').selectOption('Chitwan');
  await win.getByRole('button', { name: 'Save changes' }).click();
  const ask = page.locator('dialog.ui-dialog[open]');
  await ask.waitFor();
  assert.strictEqual(await ask.locator('h2').textContent(), 'Change the source?');
  const words = (await ask.locator('p').textContent()).replace(/\s+/g, ' ');
  assert.strictEqual(words, "This student's source is now Visitor (Walked in). You are changing it to Chitwan Branch. Are you sure the student really came from Chitwan Branch?The student will then show in Chitwan Branch's list.");
  assert.deepStrictEqual(await ask.locator('p strong').allTextContents(), ['Visitor (Walked in)', 'Chitwan Branch']);
  assert.strictEqual(await page.evaluate(() => document.activeElement.textContent), 'Cancel', 'Cancel is focused first');
  assert.deepStrictEqual(await ask.locator('.ui-actions button').allTextContents(), ['Cancel', 'Yes, change the source']);
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await ask.waitFor({ state: 'detached' });
  assert.strictEqual((await owner('GET', `/api/cards/${blank._id}`)).json.student.source, 'Visitor', 'Cancel saves nothing');
  assert.ok(await win.isVisible(), 'Edit profile stays open with the choice');
  // Yes saves it, and the line is in Notes and history.
  await win.getByRole('button', { name: 'Save changes' }).click();
  await ask.getByRole('button', { name: 'Yes, change the source' }).click();
  await page.locator('.ui-toast-text', { hasText: 'Profile saved' }).waitFor();
  assert.strictEqual((await owner('GET', `/api/cards/${blank._id}`)).json.student.source, 'Chitwan Branch');
  await page.getByText('Student source changed from Visitor (Walked in) to Chitwan Branch by Asha Demo.').first().waitFor();
  assert.deepStrictEqual(errors, []);
});
