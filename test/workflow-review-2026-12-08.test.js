// The workflow review of 8 Dec 2026 (after answers 64 and 66): new students taken from Inquiry to the visa by the real person at each
// step found three faults, fixed here.
//   1. The Application Team or the Mock Team could set Withdrawn with a plain sheet save (a page that was behind, a crafted save), past
//      the reason window of answer 60: the Follow-up Team then read "No reason written". Only the window (POST /api/students/:id/withdraw)
//      moves them to Withdrawn now; their other moves (Hold, Defer, Mock Stage ...) are as before.
//   2. A team's refused stage move said "Please fill these first:" with nothing after it (only the first line of the message was sent).
//   3. Two people on one student's source (answer 64): Edit profile's save overwrote a source someone else had changed meanwhile, without
//      the warning (which named the old source, or none when it had been empty). The source save now carries `seen`, and the server
//      refuses one changed meanwhile to another value (409), as every other window of the card does.
//   4. A team's Undo of its own stage move (Application Stage to Hold, then Undo) sent a move the team may not make: the server refused it
//      and the page stood at "Not saved. Reload to continue", showing a stage the server did not have. Undo and Redo now hold a team's
//      stage to the moves it may make, and say so; the "Reload latest" button of that bar is in All Students' green. All students are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const S = 'APPLICATION STATUS';
const PASSWORD = 'Demo-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser part skips itself */ }

function demoFolder() {
  const dir = tempDir('sr360-workflow-review-');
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
    person('sunita', 'Sunita Demo', 'staff', ['followup'])] });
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
  return { login, base };
}

const rowOf = async (c, id) => (await c('GET', '/api/data')).json.sheets.flatMap((s) => s.rows).find((r) => r._id === id);
async function setStatus(c, id, stage) {
  const wb = (await c('GET', '/api/data')).json;
  wb.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r._id === id) r[S] = stage; }));
  return c('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision });
}

test('the page sends the source as it was when Edit profile opened, and looks again before saving anything', () => {
  const page = read('student-details/student-page.js');
  assert.ok(page.includes('await api(`/api/cards/${id}/source`, { ...sv, seen: { ...srcStart } })'), 'the source save carries seen');
  assert.ok(/if \(srcC\) \{\s*const fresh = await api\('\/api\/cards\/' \+ encodeURIComponent\(id\)\);/.test(page), 'a fresh look at the card before any save');
  assert.ok(page.indexOf('const fresh = await api(') < page.indexOf('await api(`/api/cards/${id}/sheet`, { fields: sheet'), 'looked at before the name, email and phone are saved');
});

test('Withdrawn only through its reason window, refusals name what is missing, and the source is never overwritten unseen', { timeout: 240000 }, async (t) => {
  const { login } = await boot(t);
  const owner = await login('owner'); const asha = await login('asha'); const bikram = await login('bikram'); const chief = await login('chief');
  const add = async (first, phone, stage) => {
    const r = await owner('POST', '/api/students/new', { fields: { 'FIRST NAME': first, 'LAST NAME': 'Review', EMAIL: `${first.toLowerCase()}.review@example.com`, 'CONTACT NUMBER': phone, 'STUDENT SOURCE': 'Visitor' }, profile: {}, stage, strict: true });
    assert.strictEqual(r.status, 200, JSON.stringify(r.json));
    return r.json.id;
  };

  // 2. The refusal names what is missing.
  const a = await add('Anil', '9800077001', 'Application Stage');
  let r = await setStatus(asha, a, 'Mock Stage');
  assert.strictEqual(r.status, 403);
  assert.match(r.json.error, /Please fill these first: University Name, Course Name, Application Submitted, Offer Received$/, r.json.error);

  // 1. A sheet save to Withdrawn is refused for the Application Team and the Mock Team; the reason window moves the student.
  r = await setStatus(asha, a, 'Withdrawn');
  assert.strictEqual(r.status, 403, 'the Application Team: no Withdrawn by a sheet save');
  assert.match(r.json.error, /Choose Withdrawn in Application Status/);
  assert.strictEqual((await rowOf(owner, a))[S], 'Application Stage', 'the stage is as it was');
  r = await setStatus(asha, a, 'Hold');
  assert.strictEqual(r.status, 200, 'their other moves are as before');
  assert.strictEqual((await rowOf(owner, a))[S], 'Hold');

  const m = await add('Mina', '9800077002', 'Application Stage');
  r = await asha('POST', `/api/cards/${m}/options`, { university: 'Test University', course: 'MSc Test', applied: '2026-09-01', offer: '2026-09-20', offerType: 'Unconditional' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual((await setStatus(asha, m, 'Mock Stage')).status, 200);
  r = await setStatus(bikram, m, 'Withdrawn');
  assert.strictEqual(r.status, 403, 'the Mock Team: no Withdrawn by a sheet save');
  const reasons = (await bikram('GET', `/api/cards/${m}`)).json.can.reasons;
  r = await bikram('POST', `/api/students/${m}/withdraw`, { reason: reasons[0], text: 'The student said they will study elsewhere.', from: 'Mock Stage' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  const after = await rowOf(owner, m);
  assert.strictEqual(after[S], 'Withdrawn', 'the window moves the student');
  ['MOCK SCHEDULE 1', 'PAYMENT DATE', 'CAS REQUESTED DATE', 'VISA LODGE DATE'].forEach((c) => assert.ok(!String(after[c] || '').trim(), `no ${c} written by the move (decision 2)`));
  // Admin still moves to Withdrawn on the sheet, and brings the student back.
  assert.strictEqual((await setStatus(owner, a, 'Withdrawn')).status, 200, 'Admin moves to Withdrawn on the sheet');
  assert.strictEqual((await setStatus(owner, a, 'Inquiry')).status, 200, 'Admin brings the student back');

  // 3. The source: two people at once.
  const s = await add('Sara', '9800077003', 'Application Stage');
  const opened = { source: 'Visitor', detail: '', remarks: '', platform: '', way: '' };
  r = await asha('POST', `/api/cards/${s}/source`, { source: 'Social Media', platform: 'Facebook', seen: opened });
  assert.strictEqual(r.status, 200, 'a source changed from what the window showed saves');
  r = await chief('POST', `/api/cards/${s}/source`, { source: 'Reference', remarks: 'A friend', seen: opened });
  assert.strictEqual(r.status, 409, 'a window opened before that change is refused');
  assert.match(r.json.error, /changed to Social Media \(Facebook\) by someone else while this window was open/);
  assert.strictEqual((await rowOf(owner, s))['STUDENT SOURCE'], 'Social Media', 'nothing of it was written');
  const card = (await owner('GET', `/api/cards/${s}`)).json.card;
  assert.strictEqual(card.profile.sourceRemarks || '', '', 'not even a part of it');
  r = await chief('POST', `/api/cards/${s}/source`, { source: 'Social Media', platform: 'Facebook', seen: opened });
  assert.strictEqual(r.status, 200, 'the same source as was saved meanwhile is no clash');
  r = await chief('POST', `/api/cards/${s}/source`, { source: 'Visitor', undo: true });
  assert.strictEqual(r.status, 200, 'Undo sends no seen and puts the source back');
  assert.strictEqual((await rowOf(owner, s))['STUDENT SOURCE'], 'Visitor');
});

test('the page: a team\'s Undo and Redo hold its stage to the moves it may make; Reload latest is green', () => {
  const app = read('student-details/app.js');
  const step = app.slice(app.indexOf('function checkedStep(snap)'), app.indexOf('function tellStepRefused'));
  assert.ok(step.includes("if (!why && isTeam() && 'APPLICATION STATUS' in changes)"), 'a team\'s stage in an Undo or Redo step is checked');
  assert.ok(step.includes('Teams.checkMove(me, cur, to, undefined, { unseen: true })'), 'by the team\'s own moves (answer 98: the days it cannot see, by the server)');
  assert.ok(step.includes("to === 'Withdrawn' && withdrawsHere(cur)"), 'Withdrawn never by Undo or Redo');
  const css = read('student-details/all-students.css');
  assert.ok(/#main \.conflict-banner \.btn\.btn-primary \{[^}]*background: var\(--as-btn\) !important/.test(css), 'Reload latest in the green');
});

// Answer 98 (11 Dec 2026): the Application Team now moves Hold back to Application Stage, so its Undo is saved; a move the rules refuse
// is still never sent by Undo (the check above).
test('in the browser: the Application Team moves a student to Hold and presses Undo: the move back is saved, nothing is refused',
  { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
    let browser;
    try { browser = await playwright.chromium.launch(); } catch (e) { t.skip('no Chromium browser available'); return; }
    t.after(() => browser.close());
    const { login, base } = await boot(t);
    const owner = await login('owner');
    const made = await owner('POST', '/api/students/new', { fields: { 'FIRST NAME': 'Udo', 'LAST NAME': 'Teamundo', EMAIL: 'udo.teamundo@example.com', 'CONTACT NUMBER': '9800077009', 'STUDENT SOURCE': 'Visitor' }, profile: {}, stage: 'Application Stage', strict: true });
    assert.strictEqual(made.status, 200);
    const id = made.json.id;
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
    t.after(() => ctx.close());
    assert.strictEqual((await ctx.request.post(base + '/api/login', { data: { username: 'asha', password: PASSWORD } })).status(), 200);
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    const refused = []; page.on('response', (x) => { if (x.request().method() === 'POST' && new URL(x.url()).pathname === '/api/data' && x.status() !== 200) refused.push(x.status()); });
    await page.goto(base + '/students');
    await page.waitForSelector('#body tr[data-row-idx]', { timeout: 20000 });
    await page.waitForTimeout(800);
    await page.fill('#search', 'Teamundo');
    await page.waitForTimeout(800);
    const tr = page.locator('#body tr[data-row-idx]', { has: page.locator('td[data-col="LAST NAME"]', { hasText: 'Teamundo' }) }).first();
    await tr.locator('td[data-col="APPLICATION STATUS"] .sel-face').click();
    await tr.locator('td[data-col="APPLICATION STATUS"] select').selectOption('Hold');
    const yes = page.getByRole('button', { name: /^Yes/ });
    await yes.first().waitFor({ timeout: 5000 }).then(() => yes.first().click(), () => {});
    for (let i = 0; i < 40 && (await rowOf(owner, id))[S] !== 'Hold'; i += 1) await wait(250);
    assert.strictEqual((await rowOf(owner, id))[S], 'Hold', 'the move to Hold is saved');
    await page.getByRole('button', { name: 'Undo' }).click();
    for (let i = 0; i < 40 && (await rowOf(owner, id))[S] !== 'Application Stage'; i += 1) await wait(250);
    await page.waitForTimeout(1500);
    assert.deepStrictEqual(refused, [], 'no save the server refuses');
    assert.strictEqual(await page.locator('#conflictBanner:not([hidden])').count(), 0, 'no "Reload to continue" bar');
    assert.strictEqual((await rowOf(owner, id))[S], 'Application Stage', 'the Undo is saved (answer 98)');
    assert.deepStrictEqual(errors, [], 'no script error');
  });
