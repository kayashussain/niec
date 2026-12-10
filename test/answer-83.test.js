// The owner's answer 83 (10 Dec 2026, replacing answer 34's "no Remove"): a team put a student's MOI in her SOP and could not take it
// off, and "Replace" alone was confusing.
//   1. Server: POST /api/cards/:id/files/:key/remove?slot=N removes one file, for whoever may upload on that tab (403 otherwise, 404 for
//      a file not kept). The index is written without it, then the file is deleted; the later files move down (2 to 1, 3 to 2) and are
//      renamed by their new number. One Activity line. No stage, no date (decision 2). An older Medium Of Instruction (answer 80) too.
//   2. The card: View opens the viewer (Download and Close at its top); Upload when empty; "Change" with a kept file, opening "Upload a
//      new file (replaces this one)", "Add another file" and "Remove this file" (asked first in the portal's own question window). A
//      Word .doc keeps Download (it cannot be shown). An account without upload rights sees View only.
// Made-up students and accounts only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { blankWorkbook } = require('../student-details/workbook');
const { createStudentFiles } = require('../student-details/student-files');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const S = 'APPLICATION STATUS';
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
const PDF2 = Buffer.from('%PDF-1.4\n% the second file\n%%EOF\n');
const DOC = Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(512)]);

// An older Medium Of Instruction file, kept as version 1.6 kept it.
function keepOldMoi(dir, rowId) {
  const folder = path.join(dir, 'student-files', rowId);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'medium-of-instruction-0a1b2c3d4e5f.pdf'), PDF);
  let files = {};
  try { files = JSON.parse(fs.readFileSync(path.join(folder, 'index.json'), 'utf8')).files; } catch (e) { /* none yet */ }
  files['medium-of-instruction'] = { key: 'medium-of-instruction', slot: 1, type: 'Medium Of Instruction', tab: 'application', name: 'Medium Of Instruction_Sarita Testone.pdf', stored: 'medium-of-instruction-0a1b2c3d4e5f.pdf', ext: '.pdf', size: PDF.length, uploadedAt: '2026-12-01T05:00:00.000Z', uploadedBy: 'Asha Demo' };
  fs.writeFileSync(path.join(folder, 'index.json'), JSON.stringify({ files }));
}

test('the files module: remove writes the index first, moves the later files down and renames them', (t) => {
  const dir = tempDir('niec-answer-83-files-', t);
  const files = createStudentFiles({ dir });
  files.save('row-a', 'academics', 'Made Up', '.pdf', PDF, 'Owner Demo', 1);
  files.save('row-a', 'academics', 'Made Up', '.png', PNG, 'Owner Demo', 2);
  files.save('row-a', 'academics', 'Made Up', '.pdf', PDF2, 'Owner Demo', 3);
  const folder = path.join(dir, 'student-files', 'row-a');
  const before = files.index('row-a');
  const out = files.remove('row-a', 'academics', 1, 'Made Up');
  assert.strictEqual(out.removed.name, 'Academics_Made Up.pdf');
  assert.deepStrictEqual(out.moved.map((m) => [m.from, m.to, m.name]), [[2, 1, 'Academics_Made Up.png'], [3, 2, 'Academics_Made Up (2).pdf']]);
  const ix = files.index('row-a');
  assert.deepStrictEqual(Object.keys(ix).sort(), ['academics', 'academics#2'], 'no gap');
  assert.strictEqual(ix.academics.stored, before['academics#2'].stored, 'file 2 is now file 1, the same bytes');
  assert.strictEqual(ix['academics#2'].stored, before['academics#3'].stored);
  assert.ok(fs.readFileSync(files.file('row-a', 'academics', 1).path).equals(PNG));
  assert.ok(!fs.existsSync(path.join(folder, before.academics.stored)), 'the removed file is deleted');
  assert.strictEqual(fs.readdirSync(folder).filter((f) => f !== 'index.json').length, 2);
  // Nothing to remove, an unknown type, a slot out of range.
  assert.strictEqual(files.remove('row-a', 'academics', 3, 'Made Up').status, 404);
  assert.strictEqual(files.remove('row-a', 'passport', 1, 'Made Up').status, 404);
  assert.strictEqual(files.remove('row-a', 'no-such-type', 1, 'Made Up').status, 404);
  assert.strictEqual(files.remove('row-a', 'academics', 7, 'Made Up').status, 400);
  assert.strictEqual(files.remove('../x', 'academics', 1, 'Made Up').status, 404);
  // The last file of a type: the type is empty again.
  files.remove('row-a', 'academics', 2, 'Made Up');
  files.remove('row-a', 'academics', 1, 'Made Up');
  assert.deepStrictEqual(files.index('row-a'), {});
});

const ID = { owner: 'a0a0a0a0a0a0a0a0', asha: 'd3d3d3d3d3d3d3d3', mina: 'e4e4e4e4e4e4e4e4', sunita: 'f5f5f5f5f5f5f5f5' };
const ROWS = [
  { _id: 'app1', 'FIRST NAME': 'Sarita', 'LAST NAME': 'Testone', [S]: 'Application Stage', 'STUDENT SOURCE': 'Social Media', 'APPLICATION SUBMISSION DATE': '2025-09-01' },
  { _id: 'inq1', 'FIRST NAME': 'Anil', 'LAST NAME': 'Testfive', [S]: 'Inquiry', 'STUDENT SOURCE': 'Social Media' },
];

async function startServer(t) {
  const root = tempDir('niec-answer-83-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const wb = blankWorkbook();
  const blank = Object.fromEntries(wb.sheets[0].columns.map((c) => [c, '']));
  wb.revision = 1;
  wb.sheets[0].rows = ROWS.map((r) => ({ ...blank, ...r }));
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', wb);
  const hash = hashPassword(PASSWORD);
  const person = (username, name, role, departments) => ({ id: ID[username] || crypto.randomBytes(8).toString('hex'), username, name, email: '', role, departments, passwordHash: hash, mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'Owner Demo', 'admin', []), person('asha', 'Asha Demo', 'staff', ['application']), person('mina', 'Mina Demo', 'staff', ['mock']), person('sunita', 'Sunita Demo', 'staff', ['followup'])] });
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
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
      const buf = Buffer.from(await res.arrayBuffer());
      let json = null;
      if (/json/.test(res.headers.get('content-type') || '')) { try { json = JSON.parse(buf.toString('utf8')); } catch (e) { /* not JSON */ } }
      return { status: res.status, json, buf };
    };
    const call = (method, url, body) => send(method, url, body, false);
    call.upload = (rowId, key, ext, bytes, slot) => send('POST', `/api/cards/${rowId}/files/${key}?ext=${encodeURIComponent(ext)}${slot ? `&slot=${slot}` : ''}`, bytes, true);
    call.remove = (rowId, key, slot) => send('POST', `/api/cards/${rowId}/files/${key}/remove${slot ? `?slot=${slot}` : ''}`, {}, false);
    call.download = (rowId, key, slot) => send('GET', `/api/cards/${rowId}/files/${key}${slot > 1 ? `?slot=${slot}` : ''}`);
    assert.strictEqual((await call('POST', '/api/login', { username, password: PASSWORD })).status, 200, username);
    return call;
  };
  const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  const rowOf = (id) => stored().sheets[0].rows.find((r) => r._id === id);
  return { client, rowOf, dir, base };
}

test('the server: rights, a file not kept, the later files move down, Activity, nothing else changes, the older MOI', { timeout: 120000 }, async (t) => {
  const { client, rowOf, dir } = await startServer(t);
  const owner = await client('owner');
  const asha = await client('asha');
  const mina = await client('mina');
  const sunita = await client('sunita');
  assert.strictEqual((await asha.upload('app1', 'statement-of-purpose', '.pdf', PDF, 1)).status, 200);
  assert.strictEqual((await asha.upload('app1', 'statement-of-purpose', '.png', PNG, 2)).status, 200);
  assert.strictEqual((await asha.upload('app1', 'statement-of-purpose', '.pdf', PDF2, 3)).status, 200);
  assert.strictEqual((await owner.upload('app1', 'pre-cas-interview-result', '.pdf', PDF)).status, 200);
  const before = rowOf('app1');

  // Rights: only whoever may upload on the tab.
  assert.strictEqual((await mina.remove('app1', 'statement-of-purpose', 1)).status, 403, 'the Mock Team cannot remove an Application document');
  assert.strictEqual((await asha.remove('app1', 'pre-cas-interview-result', 1)).status, 403, 'the Application Team cannot remove the Mock tab\'s');
  assert.strictEqual((await owner.upload('inq1', 'academics', '.pdf', PDF)).status, 200);
  assert.strictEqual((await sunita.remove('inq1', 'academics', 1)).status, 403, 'the Follow-up Team views only');
  assert.strictEqual((await owner('GET', '/api/cards/app1/files/statement-of-purpose/remove')).status, 405, 'never by a GET');
  // A file not kept, a type not known.
  assert.strictEqual((await asha.remove('app1', 'passport', 1)).status, 404);
  assert.strictEqual((await asha.remove('app1', 'statement-of-purpose', 4)).status, 400);
  assert.strictEqual((await asha.remove('app1', 'no-such-type', 1)).status, 404);
  assert.strictEqual((await asha.download('app1', 'statement-of-purpose', 3)).status, 200, 'nothing refused was removed');

  // File 1 of 3: 2 becomes 1, 3 becomes 2, renamed.
  const r = await asha.remove('app1', 'statement-of-purpose', 1);
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.removed.name, 'Statement Of Purpose_Sarita Testone.pdf');
  const sop = r.json.documents.filter((d) => d.key === 'statement-of-purpose').sort((a, b) => a.slot - b.slot);
  assert.deepStrictEqual(sop.map((d) => [d.slot, d.name]), [[1, 'Statement Of Purpose_Sarita Testone.png'], [2, 'Statement Of Purpose_Sarita Testone (2).pdf']]);
  assert.ok((await asha.download('app1', 'statement-of-purpose', 1)).buf.equals(PNG));
  assert.ok((await asha.download('app1', 'statement-of-purpose', 2)).buf.equals(PDF2));
  assert.strictEqual((await asha.download('app1', 'statement-of-purpose', 3)).status, 404);
  assert.ok(r.json.documents.every((d) => !('stored' in d)), 'never where it is kept');

  // Activity: one line naming what went.
  const log = JSON.stringify((await owner('GET', '/api/activity?q=' + encodeURIComponent('removed Statement') + '&limit=50')).json);
  assert.match(log, /Sarita Testone: removed Statement Of Purpose \(Statement Of Purpose_Sarita Testone\.pdf, 1 KB, uploaded by Asha Demo on \d{1,2} [A-Z][a-z]{2} \d{4}\); file 2 is now file 1, file 3 is now file 2/);
  assert.match(log, /Removed a document/);

  // The older Medium Of Instruction (answer 80) can be removed too, under its own key.
  keepOldMoi(dir, 'app1');
  assert.strictEqual((await asha.download('app1', 'medium-of-instruction')).status, 200);
  const moi = await asha.remove('app1', 'medium-of-instruction');
  assert.strictEqual(moi.status, 200, JSON.stringify(moi.json));
  assert.strictEqual((await asha.download('app1', 'medium-of-instruction')).status, 404);
  assert.ok(!fs.existsSync(path.join(dir, 'student-files', 'app1', 'medium-of-instruction-0a1b2c3d4e5f.pdf')));

  // A file, not an event: the student is exactly as before (no stage, no day).
  const { _rev: r1, ...b } = before; const { _rev: r2, ...a } = rowOf('app1');
  assert.deepStrictEqual(a, b);
});

test('the card in the browser: View, Change, Remove asked first, Download for a .doc, View only without upload rights', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { client, base } = await startServer(t);
  const owner = await client('owner');
  assert.strictEqual((await owner.upload('app1', 'academics', '.pdf', PDF, 1)).status, 200);
  assert.strictEqual((await owner.upload('app1', 'statement-of-purpose', '.png', PNG, 1)).status, 200);
  assert.strictEqual((await owner.upload('app1', 'statement-of-purpose', '.pdf', PDF2, 2)).status, 200);
  assert.strictEqual((await owner.upload('app1', 'curriculum-vitae', '.doc', DOC)).status, 200);
  assert.strictEqual((await owner.upload('app1', 'pre-cas-interview-result', '.pdf', PDF)).status, 200);

  const open = async (username, tab) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: PASSWORD } })).ok());
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
    await page.goto('/student?id=app1');
    await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
    await page.locator('.lg-docs').waitFor();
    return { page, errors };
  };
  const { page, errors } = await open('asha', 'Application');
  const docs = page.locator('.lg-docs');
  const row = (name) => docs.locator('.nc-doc', { hasText: name });
  // One file: View and Change; no Download and no Replace on the line.
  const acad = row('Academics');
  assert.deepStrictEqual((await acad.locator('.nc-doc-acts button, .nc-doc-acts a').allTextContents()).map((x) => x.trim()), ['View', 'Change']);
  assert.strictEqual(await docs.getByRole('button', { name: 'Replace' }).count(), 0);
  // Empty: Upload.
  assert.deepStrictEqual((await row('Passport').locator('.nc-doc-acts button').allTextContents()).map((x) => x.trim()), ['Upload']);
  // A Word .doc cannot be shown: Download stays on its line.
  assert.deepStrictEqual((await row('Curriculum Vitae').locator('.nc-doc-acts button, .nc-doc-acts a').allTextContents()).map((x) => x.trim()), ['Download', 'Change']);

  // View: the viewer with Download and Close at its top.
  await acad.getByRole('button', { name: 'View' }).click();
  const viewer = page.locator('dialog.lg-viewer[open]');
  await viewer.waitFor();
  assert.strictEqual((await viewer.locator('.p-dialog-head h2').textContent()).trim(), 'Academics_Sarita Testone.pdf');
  assert.match(await viewer.locator('.p-dialog-head').getByRole('link', { name: 'Download' }).getAttribute('href'), /\/files\/academics$/);
  assert.match(await viewer.locator('iframe.lg-file-view').getAttribute('src'), /\/files\/academics\?open=1$/);
  await viewer.locator('.p-dialog-head').getByRole('button', { name: 'Close' }).click();
  await viewer.waitFor({ state: 'detached' });

  // Change: the small menu, in these words.
  await acad.getByRole('button', { name: 'Change' }).click();
  const menu = acad.locator('[role="menu"]');
  assert.deepStrictEqual((await menu.getByRole('menuitem').allTextContents()).map((x) => x.trim()), ['Upload a new file (replaces this one)', 'Add another file', 'Remove this file']);
  assert.match(await menu.getByRole('menuitem', { name: 'Remove this file' }).getAttribute('class'), /is-danger/);
  // Upload a new file opens the upload window on this file.
  await menu.getByRole('menuitem', { name: 'Upload a new file (replaces this one)' }).click();
  const up = page.locator('dialog[open]').first();
  assert.strictEqual(await up.getByLabel('Document type').inputValue(), 'academics');
  assert.ok(await up.getByLabel(/Replace file 1/).isChecked(), 'the window replaces this file');
  await up.getByRole('button', { name: 'Cancel' }).click();
  await up.waitFor({ state: 'detached' });

  // Remove is asked first in the portal's own question window; Cancel keeps the file.
  const sop = row('Statement of Purpose');
  const files = sop.locator('.nc-doc-file');
  assert.strictEqual(await files.count(), 2);
  await files.nth(0).getByRole('button', { name: 'Change' }).click();
  await sop.getByRole('menuitem', { name: 'Remove this file' }).click();
  const q = page.locator('dialog.ui-dialog[open]');
  await q.waitFor();
  assert.strictEqual((await q.locator('#ui-dialog-text').textContent()).trim(), "Remove Statement Of Purpose_Sarita Testone.png from Sarita Testone's Statement of Purpose? It is deleted and cannot be brought back.");
  assert.deepStrictEqual((await q.getByRole('button').allTextContents()).map((x) => x.trim()), ['Cancel', 'Remove']);
  await q.getByRole('button', { name: 'Cancel' }).click();
  await q.waitFor({ state: 'detached' });
  assert.strictEqual(await files.count(), 2, 'Cancel removes nothing');
  await files.nth(0).getByRole('button', { name: 'Change' }).click();
  await sop.getByRole('menuitem', { name: 'Remove this file' }).click();
  await q.getByRole('button', { name: 'Remove' }).click();
  await page.locator('.ui-toast-text', { hasText: 'removed' }).waitFor();
  // One file left: it is file 1 now, one line with View and Change.
  const left = row('Statement of Purpose');
  assert.strictEqual(await left.locator('.nc-doc-file').count(), 0);
  assert.deepStrictEqual((await left.locator('.nc-doc-acts button').allTextContents()).map((x) => x.trim()), ['View', 'Change']);
  const card = await (await client('asha'))('GET', '/api/cards/app1');
  assert.deepStrictEqual(card.json.documents.filter((d) => d.key === 'statement-of-purpose').map((d) => [d.slot, d.name]), [[1, 'Statement Of Purpose_Sarita Testone.pdf']]);

  // The Mock tab, where the Application Team may not upload: View only (Download in the viewer).
  await page.getByRole('tab', { name: /^Mock/ }).click();
  const mock = page.locator('.lg-docs .nc-doc', { hasText: 'Pre-CAS Interview Result' });
  await mock.waitFor();
  assert.deepStrictEqual((await mock.locator('.nc-doc-acts button, .nc-doc-acts a').allTextContents()).map((x) => x.trim()), ['View']);
  assert.match(await page.locator('.lg-docs').textContent(), /view only/);
  assert.deepStrictEqual(errors, []);
});

test('the words: CLAUDE.md answer 83, and no Replace word on the card\'s document row', () => {
  const md = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
  assert.match(md, /^83\. \*\*Remove a document\b/m);
  const page = fs.readFileSync(path.join(ROOT, 'student-details', 'student-page.js'), 'utf8');
  const box = page.slice(page.indexOf('  function documentsBox(tab)'), page.indexOf('  const ACCEPT ='));
  assert.ok(!/'Replace'/.test(box));
  assert.ok(box.includes("'Upload a new file (replaces this one)'") && box.includes("'Remove this file'") && box.includes("'Change'"));
});
