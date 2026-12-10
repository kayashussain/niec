// The owner's decision of 9 Dec 2026 (CLAUDE.md answer 68), as changed the same day by answer 70: University, Course and University
// Partner on the student card.
//   1. Editing: every team that works on the student changes University name and Course name on the card (Application details, the
//      application windows). The University Partner is changed by Admin only (answer 70: not the Manager, not the Application Team, not
//      any other team; the write-only box of answer 68 is gone). The server allows exactly that; every change writes a line in Notes and
//      history and in Activity.
//   2. Seeing: only Admin, the Manager and the Application Team see the University Partner. The Mock Team, every branch and the
//      Follow-up Team are never sent it (All Students, the card, tasks, Today, search, history lines, counts).
//   3. The amber sign: a University Partner marked "Not a partner" on B2B partners, only for the accounts that see the partner.
//   4. An older student with only All Students' university and course shows that application on the card (written only on Save).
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

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const SRC = 'STUDENT SOURCE';
const P = 'UNIVERSITY PARTNER';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

const who = {
  owner: { role: 'admin', departments: [] }, chief: { role: 'manager', departments: [] },
  asha: { role: 'staff', departments: ['application'] }, bikram: { role: 'staff', departments: ['mock'] },
  sunita: { role: 'staff', departments: ['followup'] }, chitwan: { role: 'staff', departments: ['chitwan'] },
};

// The demo, with one student set up as in the owner's case: a Chitwan Branch student at Mock Stage of the newest intake whose
// University Partner is "ARUC" (a university, marked Not a partner), with All Students' university and course only (no application
// on the card, no days), and Navitas as a working B2B partner.
async function demoServer(t) {
  const root = tempDir('niec-uni-partner-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  const aruc = sheet.rows.find((r) => r[S] === 'Mock Stage' && r[SRC] === 'Chitwan Branch');
  Object.assign(aruc, { 'UNIVERSITY NAME': 'Anglia Ruskin University College', 'COURSE NAME': 'BSc (Hons) Business Management', [P]: 'ARUC', 'APPLICATION SUBMISSION DATE': '', 'OFFER RECEIVED DATE': '' });
  if (demo.cards[aruc._id]) demo.cards[aruc._id] = { ...demo.cards[aruc._id], options: [] };
  // As on live: the one-time partner tidy-ups of November ran long ago (they would turn a fresh ARUC into Navitas at the start).
  demo.planning.settings = { ...(demo.planning.settings || {}), notPartners: ['ARUC', 'Adventus'], tidied: ['partners-2026-11-15', 'partners-2026-11-15-b', 'partners-2026-11-20', 'partners-2026-11-20-names'] }; // Adventus works with NIEC: never a sign
  demo.b2b.push({ ...demo.b2b[0], id: crypto.randomBytes(6).toString('hex'), name: 'Navitas', status: 'Active' });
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
  return { base, rows: sheet.rows, aruc, client };
}

test('the rules: who sees the University Partner, and who changes University, Course and Partner on which student', () => {
  assert.deepStrictEqual(Object.fromEntries(Object.entries(who).map(([k, x]) => [k, Teams.seesPartner(x)])),
    { owner: true, chief: true, asha: true, bikram: false, sunita: false, chitwan: false });
  const row = (stage, source = 'Social Media') => ({ _id: 'x', [S]: stage, [SRC]: source });
  const UNI = Teams.UNI_COLUMNS.filter((c) => c !== P); // University and Course; the partner is answer 70's three only
  const may = (x, r) => UNI.every((c) => Teams.canEdit(x, c, r));
  const none = (x, r) => UNI.every((c) => !Teams.canEdit(x, c, r));
  assert.ok(may(who.owner, row('Visa Issued')) && may(who.chief, row('Inquiry')), 'Admin and the Manager, any student');
  assert.ok(may(who.asha, row('Application Stage')) && may(who.asha, row('Mock Stage')), 'the Application Team, as before');
  assert.ok(may(who.bikram, row('Mock Stage')), 'the Mock Team on its students');
  assert.ok(none(who.bikram, row('Application Stage')) && none(who.bikram, row('Inquiry')), 'not on another team\'s student');
  ['Inquiry', 'Defer', 'Hold', 'Withdrawn'].forEach((st) => assert.ok(may(who.sunita, row(st)), `the Follow-up Team on its own ${st} student`));
  assert.ok(none(who.sunita, row('Application Stage')), 'not past Inquiry');
  assert.ok(may(who.chitwan, row('Payment Stage', 'Chitwan Branch')), 'a branch on its own student');
  assert.ok(none(who.chitwan, row('Mock Stage', 'Palpa Branch')), 'not on another branch\'s');
  assert.ok(none({ role: 'student' }, row('Inquiry')), 'a view-only login never');
  // Answer 70 (as clarified, 9 Dec 2026): the University Partner, exactly those who see it: Admin, the Manager and the Application Team.
  ['owner', 'chief', 'asha'].forEach((k) => assert.ok(Teams.canEdit(who[k], P, row('Application Stage')), `${k} changes the partner`));
  Object.entries(who).filter(([k]) => !['owner', 'chief', 'asha'].includes(k)).forEach(([k, x]) => ['Application Stage', 'Mock Stage', 'Inquiry'].forEach((st) =>
    assert.ok(!Teams.canEdit(x, P, row(st, k === 'chitwan' ? 'Chitwan Branch' : 'Social Media')), `${k} never changes the partner (${st})`)));
});

test('the sheet a team is sent: no University Partner column or value for the Mock Team, the branches and the Follow-up Team', () => {
  const cols = [S, SRC, 'FIRST NAME', 'UNIVERSITY NAME', 'COURSE NAME', P, 'NOC NUMBER', 'MOCK SCHEDULE 1', 'PRE CAS INTERVIEW', 'PAYMENT DATE'];
  const r = (id, stage, source) => ({ _id: id, [S]: stage, [SRC]: source, 'FIRST NAME': id, 'UNIVERSITY NAME': 'Uni', 'COURSE NAME': 'BSc', [P]: 'ARUC' });
  const wb = { revision: 1, sheets: [{ id: 'sheet-a', name: 'Jan 2027', columns: cols, rows: [r('a', 'Inquiry', 'Social Media'), r('b', 'Application Stage', 'Chitwan Branch'), r('c', 'Mock Stage', 'Chitwan Branch'), r('d', 'Payment Stage', 'Visitor')] }] };
  Object.entries(who).forEach(([name, x]) => {
    [Teams.viewFor(x, wb), Teams.sheetViewFor(x, wb)].forEach((view, i) => {
      const json = JSON.stringify(view);
      if (Teams.seesPartner(x)) assert.ok(json.includes('ARUC') && view.sheets[0].columns.includes(P), `${name} (${i}) sees it`);
      else {
        assert.ok(!json.includes('ARUC') && !json.includes(P), `${name} (${i}) is sent no partner: ${json.slice(0, 200)}`);
        assert.ok(view.sheets[0].rows.every((row) => row['UNIVERSITY NAME'] === 'Uni'), `${name} (${i}) keeps the university`);
      }
    });
  });
  assert.ok(!JSON.stringify(Teams.stageRowFor(who.chitwan, wb.sheets[0].rows[1])).includes('ARUC'), 'a branch, on its own student too');
  assert.strictEqual(Teams.stageRowFor(who.asha, wb.sheets[0].rows[1])[P], 'ARUC');
});

test('the server: rights to change, what each account is sent, the history lines and the amber sign', { timeout: 180000 }, async (t) => {
  const { rows, aruc, client } = await demoServer(t);
  const owner = await client('owner');
  const asha = await client('asha');
  const bikram = await client('bikram');
  const chitwan = await client('chitwan');
  const sunita = await client('sunita');
  const palpa = await client('palpa');
  const card = (call, id) => call('GET', `/api/cards/${id}`);
  const sheetSave = (call, id, fields) => call('POST', `/api/cards/${id}/sheet`, { fields });

  // The amber sign's names: to those who see the partner only, and never a working partner (Adventus).
  const pc = await owner('GET', '/api/partner-choices');
  assert.deepStrictEqual(pc.json.notPartners, ['ARUC']);
  assert.deepStrictEqual((await asha('GET', '/api/partner-choices')).json.notPartners, ['ARUC']);
  for (const call of [bikram, chitwan, sunita]) assert.deepStrictEqual((await call('GET', '/api/partner-choices')).json.notPartners, []);
  const oc = await card(owner, aruc._id);
  assert.strictEqual(oc.json.student.row[P], 'ARUC');
  assert.deepStrictEqual(oc.json.notPartners, ['ARUC']);
  assert.ok(oc.json.can.cols.includes(P) && oc.json.can.cols.includes('UNIVERSITY NAME'));

  // What the Mock Team, the branch and the Follow-up Team are sent: no partner anywhere.
  for (const [name, call] of [['bikram', bikram], ['chitwan', chitwan], ['sunita', sunita]]) {
    for (const url of ['/api/data', '/api/today', '/api/tasks', '/api/students/search?q=anglia&wide=1', '/api/students/search?q=aruc&wide=1', '/api/followup']) {
      const r = await call('GET', url);
      if (r.status === 200) assert.ok(!/ARUC/.test(r.text) && !r.text.includes(P), `${name} ${url} holds no partner: ${r.text.slice(0, 300)}`);
    }
  }
  for (const [name, call] of [['bikram', bikram], ['chitwan', chitwan]]) {
    const c = await card(call, aruc._id);
    assert.strictEqual(c.status, 200, `${name} opens the card`);
    assert.ok(!/ARUC/.test(c.text) && !(P in c.json.student.row) && !c.json.student.columns.includes(P), `${name}'s card holds no partner: ${(c.text.match(/.{120}ARUC.{120}/) || [''])[0]}`);
    assert.ok(c.json.card.options.every((o) => !('partner' in o)));
    assert.ok(!('partnerSaved' in c.json), 'answer 70: no write-only box, so not even whether one is saved');
    assert.ok(!('notPartners' in c.json));
    assert.ok(['UNIVERSITY NAME', 'COURSE NAME'].every((col) => c.json.can.cols.includes(col)) && !c.json.can.cols.includes(P), `${name} changes University and Course, not the partner`);
  }

  // Rights to change, on the server: exactly the students each team works on.
  const appStage = rows.find((r) => r[S] === 'Application Stage' && r[SRC] === 'Social Media');
  const inquiry = rows.find((r) => r[S] === 'Inquiry' && r[SRC] === 'Social Media');
  const mockOther = rows.find((r) => r[S] === 'Mock Stage' && r[SRC] === 'Reference');
  assert.strictEqual((await sheetSave(bikram, appStage._id, { 'COURSE NAME': 'MSc Data' })).status, 403, 'the Mock Team: not an Application Stage student');
  assert.strictEqual((await sheetSave(bikram, mockOther._id, { 'UNIVERSITY NAME': 'University of Bedfordshire', 'COURSE NAME': 'MSc Data' })).status, 200, 'the Mock Team on its own');
  assert.strictEqual((await sheetSave(sunita, inquiry._id, { 'UNIVERSITY NAME': 'Ulster University', 'COURSE NAME': 'MBA' })).status, 200, 'the Follow-up Team on an Inquiry');
  assert.notStrictEqual((await sheetSave(sunita, appStage._id, { 'COURSE NAME': 'MBA' })).status, 200, 'not past Inquiry');
  assert.notStrictEqual((await sheetSave(palpa, aruc._id, { 'COURSE NAME': 'MBA' })).status, 200, 'not another branch\'s student');
  const after = (await card(owner, inquiry._id)).json.student.row;
  assert.deepStrictEqual([after['UNIVERSITY NAME'], after['COURSE NAME']], ['Ulster University', 'MBA']);

  // Answer 70 (as clarified, 9 Dec 2026): the University Partner is changed by Admin, the Manager and the Application Team; refused from
  // every other account, with the same words, never naming the partner saved.
  for (const [name, call, partner] of [['chief', await client('chief'), 'Adventus'], ['asha', asha, 'Apply Board']]) {
    const r = await sheetSave(call, appStage._id, { [P]: partner });
    assert.strictEqual(r.status, 200, `${name}: ${r.text}`);
    assert.strictEqual((await card(owner, appStage._id)).json.student.row[P], partner, name);
  }
  for (const [name, call] of [['bikram', bikram], ['chitwan', chitwan], ['sunita', sunita]]) {
    const r = await sheetSave(call, name === 'sunita' ? inquiry._id : aruc._id, { [P]: 'Navitas' });
    assert.strictEqual(r.status, 403, `${name}: ${r.text}`);
    assert.match(r.json.error, /Only Admin, the Manager and the Application Team change the University Partner/);
    assert.ok(!/ARUC/.test(r.text));
    // An empty box (the old write-only box) or an Undo is refused too.
    assert.strictEqual((await call('POST', `/api/cards/${aruc._id}/sheet`, { fields: { [P]: '' }, undo: true })).status === 200, false, `${name}: no Undo way round`);
  }
  assert.strictEqual((await card(owner, aruc._id)).json.student.row[P], 'ARUC', 'nothing changed');
  // Admin changes it: the history line names both for Admin, and says "Application details: changed" to the branch.
  const wrote = await sheetSave(owner, aruc._id, { [P]: 'Navitas' });
  assert.strictEqual(wrote.status, 200, wrote.text);
  const oc2 = await card(owner, aruc._id);
  assert.strictEqual(oc2.json.student.row[P], 'Navitas');
  const line = (c) => c.json.card.notes.find((n) => Array.isArray(n.changes) && n.changes.some((x) => /University partner|Application details/.test(x.label)));
  assert.match(line(oc2).text, /University partner: "ARUC" → "Navitas"/);
  const cc = await card(chitwan, aruc._id);
  assert.ok(!/ARUC|Navitas/.test(cc.text), 'the branch never reads either name');
  assert.match(line(cc).text, /Application details: changed/);
  const act = await owner('GET', '/api/activity?limit=50');
  assert.ok(/ARUC/.test(act.text) && /Navitas/.test(act.text), 'Activity names the change');
  assert.ok(!(oc2.json.notPartners || []).includes('Navitas'));
  // Admin's Undo puts ARUC back.
  assert.strictEqual((await owner('POST', `/api/cards/${aruc._id}/sheet`, { fields: { [P]: 'ARUC' }, undo: true })).status, 200);
  assert.strictEqual((await card(owner, aruc._id)).json.student.row[P], 'ARUC', 'Undo put ARUC back');
  // The owner corrects it to Navitas; University and Course change in the same save.
  assert.strictEqual((await sheetSave(owner, aruc._id, { 'UNIVERSITY NAME': 'Anglia Ruskin University', 'COURSE NAME': 'BSc Business', [P]: 'Navitas' })).status, 200);
  const fixed = (await card(owner, aruc._id)).json.student.row;
  assert.deepStrictEqual([fixed['UNIVERSITY NAME'], fixed['COURSE NAME'], fixed[P]], ['Anglia Ruskin University', 'BSc Business', 'Navitas'], 'the partner written is kept with the new university');

  // A task's "through <partner>" line (answer 70): the Follow-up Team sends a course with no partner; it goes through the route Admin set.
  // Its own task list and the card say the course, not the partner; the Application Team reads the route.
  const made = await sunita('POST', `/api/cards/${inquiry._id}/options`, { university: 'Ulster University', course: 'MBA Global Business' });
  assert.strictEqual(made.status, 200, made.text);
  const opt = made.json.card.options.find((o) => o.course === 'MBA Global Business');
  assert.ok(!('partner' in opt));
  assert.strictEqual((await sunita('POST', `/api/cards/${inquiry._id}/options/send`, { ids: [opt.id], partners: { [opt.id]: 'Made Up Partner' } })).status, 403, 'a partner of her own is refused');
  const sent = await sunita('POST', `/api/cards/${inquiry._id}/options/send`, { ids: [opt.id] });
  assert.strictEqual(sent.status, 200, sent.text);
  const tasksS = await sunita('GET', '/api/tasks');
  assert.ok(!/through /.test(JSON.stringify(tasksS.json.tasks.filter((x) => x.studentId === inquiry._id))), 'no partner in the task Sunita gave');
  const tasksA = await asha('GET', '/api/tasks');
  assert.ok(/(through |, direct)/.test(JSON.stringify(tasksA.json.tasks.filter((x) => x.studentId === inquiry._id))), 'the Application Team reads the route');
  // The B2B list's student counts and the Partner Universities' counts by partner: only for those who see the partner.
  const b2bMock = await bikram('GET', '/api/b2b');
  if (b2bMock.status === 200) assert.deepStrictEqual(b2bMock.json.performance, {});
});

test('the card: the amber sign for those who see the partner, the write-only box, and an older student\'s application from All Students', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, aruc, client } = await demoServer(t);
  const owner = await client('owner');
  const open = async (username) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: PASSWORD } })).ok());
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
    return { page, errors };
  };
  // Admin: the sign beside ARUC, in Application details and in the Universities list, which shows the university from All Students.
  {
    const { page, errors } = await open('owner');
    await page.goto(`/student?id=${aruc._id}#options`);
    const apps = page.locator('.nc-app-list');
    await apps.waitFor();
    assert.match(await apps.innerText(), /Anglia Ruskin University College/);
    assert.match(await apps.innerText(), /BSc \(Hons\) Business Management, through ARUC, on All Students/);
    const flag = page.locator('.lg-appdetails .np-flag');
    assert.strictEqual(await flag.count(), 1);
    assert.strictEqual(await flag.getAttribute('title'), 'Not a partner. Choose the right University Partner.');
    assert.strictEqual(await page.locator('.nc-app-list .np-flag').count(), 1);
    // Correct it to Navitas in Application details: the sign goes.
    await page.locator('.lg-appdetails').getByRole('button', { name: 'Edit' }).click();
    const win = page.locator('dialog[open]').first();
    await win.locator('#ad-university-partner').fill('Navitas');
    await win.getByRole('button', { name: 'Save changes' }).click();
    await page.locator('.ui-toast-text', { hasText: 'Application details saved' }).waitFor();
    await page.waitForFunction(() => !document.querySelector('.lg-appdetails .np-flag'));
    assert.match(await page.locator('.lg-appdetails').innerText(), /Navitas/);
    assert.deepStrictEqual(errors, []);
    await page.context().close();
  }
  // Nothing was written by opening the card: the application is still only on All Students until Save in its own window.
  assert.strictEqual((await owner('GET', `/api/cards/${aruc._id}`)).json.card.options.length, 0);
  // The branch: no partner shown, and no partner box at all (answer 70: only Admin, the Manager and the Application Team change it).
  {
    const { page, errors } = await open('chitwan');
    await page.goto(`/student?id=${aruc._id}#options`);
    await page.locator('.nc-app-list').waitFor();
    assert.match(await page.locator('.nc-app-list').innerText(), /Anglia Ruskin University College/, 'the branch sees the application too');
    assert.ok(!/Navitas|ARUC/.test(await page.locator('#view').innerText()), 'and never the partner');
    assert.strictEqual(await page.locator('.np-flag').count(), 0);
    await page.locator('.lg-appdetails').getByRole('button', { name: 'Edit' }).click();
    const win = page.locator('dialog[open]').first();
    await win.locator('#ad-university-name').waitFor();
    assert.strictEqual(await win.locator('#ad-university-partner').isVisible(), false, 'no partner box');
    assert.ok(!/Hidden from your team|University partner/.test(await win.innerText()));
    await win.getByRole('button', { name: 'Cancel' }).click();
    assert.deepStrictEqual(errors, []);
    await page.context().close();
  }
  // The Application Team (answer 70 as clarified): the partner shown and changed, from a list, without a link to Apply through (Admin's and the Manager's).
  {
    const { page, errors } = await open('asha');
    await page.goto(`/student?id=${aruc._id}#options`);
    await page.locator('.lg-appdetails').waitFor();
    await page.locator('.lg-appdetails').getByRole('button', { name: 'Edit' }).click();
    const win = page.locator('dialog[open]').first();
    const box = win.locator('#ad-university-partner');
    await box.waitFor();
    assert.strictEqual(await box.isDisabled(), false);
    await box.click();
    await win.locator('.p-pick .p-pick-i').first().waitFor();
    assert.ok(await win.locator('.p-pick .p-pick-i').count() > 1, 'every partner offered, not only the one written');
    assert.strictEqual(await win.getByRole('link', { name: 'Apply through' }).count(), 0, 'Apply through is Admin\'s and the Manager\'s (the owner, 10 Dec 2026)');
    await win.getByRole('button', { name: 'Cancel' }).click();
    assert.deepStrictEqual(errors, []);
    await page.context().close();
  }
});
