// Fresh eyes on the jobs the first review did not cover (night review of 8 Dec 2026): the Manager's morning, a small branch, Universities
// end to end, and Admin's Users, Partners, Events and marketing, Interview guidelines, Activity and Restore. The small frictions fixed
// then, held here (the browser part with the real server and pages in Chromium, skipped where Playwright or its browser is missing).
// No workflow, approved layout or stored data changed. Made-up students and accounts only.
//   1 Assign a task: once a kind with many questions is chosen the window scrolls, and its row of buttons sits on the window's edge
//     (it stuck 18px above it, the questions showing through the band under Cancel and Assign).
//   2 Partners: a B2B partner or agent just added opens in its editor (as a university added does), not the read view.
//   3 Events and marketing: a new event or campaign opens once saved, where Upload the inquiry list is.
//   4 The card's Universities: with no application listed but an application task open, it says so instead of "Nothing assigned yet".
//   5 Users: when the setup email did not go, the one-time password is also in the Add a person panel (the box behind it is shaded).
//   6 Restore: the backup is named as its row names it (the day in words), not by its file name, whose day is the server's (UTC).
//   7 The menu: a long account name ends in "..." inside the menu, with the whole name on hover.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

test('the code: each friction fixed where it lives', () => {
  const chrome = read('shared/chrome.css');
  assert.match(chrome, /dialog\.p-dialog:has\(\.bt-find-box, \.bt-about, \.p-assign\) \.p-dialog-body > \.p-dialog-foot:last-child \{ bottom: -18px !important; margin-bottom: -18px !important; \}/, '1 the Assign a task foot sits on the edge');
  const b2b = read('student-details/b2b-page.js');
  assert.strictEqual((b2b.match(/await load\(\); if \(made && made\.id\) edit\(made\.id\);/g) || []).length, 2, '2 Add partner and Add as partner open the editor');
  assert.doesNotMatch(b2b, /PL\.open\(\{ title: WORD\.title \}\)/, '2 the editor is titled as the read view ("B2B partner"), not "B2B Partners"');
  const ev = read('student-details/events-page.js');
  assert.match(ev, /close\(!a && made && made\.entry && made\.entry\.id \? \{ opened: made\.entry\.id \} : true\)/, '3 a new event is opened once saved');
  assert.match(ev, /if \(changed\.opened && data\.activities\.some\(\(x\) => x\.id === changed\.opened\)\) openEvent\(changed\.opened\);/);
  const card = read('student-details/student-page.js');
  assert.match(card, /An application task is open for \$\{asked\.join\(', '\)\}: see Tasks\./, '4 the card names the open application task');
  assert.doesNotMatch(card, /Find courses in the Shortlist/, '4 the old unclear words are gone');
  const users = read('student-details/users.js');
  assert.match(users, /Temporary password: \$\{result\.temporaryPassword\} \(give it in person; it works once, for 72 hours\)\./, '5 the password in the panel');
  assert.match(users, /result\.temporaryPassword && !\(result\.email && result\.email\.status === 'sent'\)/, '5 only when the email did not go');
  const act = read('student-details/activity.js');
  assert.match(act, /td\.append\(el\('b', '', `Restore from \$\{named\}`\)\);/, '6 the restore panel names the day');
  assert.match(act, /as they were on \$\{b\.day \|\| named\}\?/, 'the question names the day in words (answer 81 asks "as they were on 9 Dec 2026?")');
  assert.doesNotMatch(act, /Restore from \$\{b\.id\}/);
  assert.match(chrome, /\.niec-header \.niec-account-name \{ max-width: 100%( !important)?; \}/, '7 the account name fits the menu');
  assert.match(read('shared/header.js'), /<span class="niec-account-name" title="\$\{esc\(me\.name\)\}">/, '7 the whole name on hover');
});

async function demoServer(t, edit) {
  const root = tempDir('niec-fresh-jobs-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  edit(demo);
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('asha', 'staff', ['application']), person('chitwan', 'staff', ['chitwan'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  return { base, demo };
}

test('in the browser: the frictions found on the uncovered jobs stay fixed', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  // A Chitwan student at Inquiry with nothing assigned on the card, and an application task open for them (given by "Assign a task").
  let walkIn = null;
  const { base } = await demoServer(t, (demo) => {
    const newest = demo.workbook.sheets[demo.workbook.sheets.length - 1];
    walkIn = newest.rows.find((r) => r['APPLICATION STATUS'] === 'Inquiry' && /Chitwan/.test(r['STUDENT SOURCE'] || '') && !((demo.cards[r._id] || {}).options || []).length);
    const card = demo.cards[walkIn._id] || (demo.cards[walkIn._id] = { notes: [], options: [], tasks: [] });
    card.tasks = [...(card.tasks || []), { id: 'madeup0task1', team: 'application', tag: 'application', text: 'Submit the application: Made Up University', app: { university: 'Made Up University', intake: 'January 2027', level: 'Undergraduate', location: '', course: 'BSc Made Up' }, by: 'chitwan Demo', at: new Date().toISOString(), done: false, doneBy: '', doneAt: '', comments: [] }];
  });
  const login = async (username) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: PASSWORD } })).ok(), `${username} logs in`);
    return ctx;
  };
  const errors = [];
  const watch = (p) => { p.on('pageerror', (e) => errors.push(e.message)); return p; };

  // 4 and 1, as the branch.
  const branch = watch(await (await login('chitwan')).newPage());
  await branch.goto(`/student?id=${walkIn._id}`);
  await branch.waitForSelector('.nc-apps', { state: 'attached' }).catch(() => {});
  await branch.click('text=Application >> nth=0');
  await branch.waitForSelector('.nc-apps .nc-empty');
  assert.match(await branch.textContent('.nc-apps .nc-empty'), /An application task is open for Made Up University: see Tasks\./);
  await branch.goto('/today');
  await branch.click('button:has-text("Assign a task")');
  await branch.waitForSelector('dialog[open] input');
  await branch.fill('dialog[open] input', `${walkIn['FIRST NAME']} ${walkIn['LAST NAME']}`);
  await branch.locator(`dialog[open] >> text=${walkIn['FIRST NAME']} ${walkIn['LAST NAME']}`).first().click();
  await branch.locator('dialog[open] select').first().selectOption({ label: 'Application Team' });
  await branch.locator('dialog[open] >> text=/^Application$/').first().click();
  await branch.waitForSelector('dialog[open] .p-assign-app select');
  const gap = await branch.evaluate(() => {
    const b = document.querySelector('dialog[open] .p-dialog-body');
    const f = b.querySelector('.p-dialog-foot');
    if (b.scrollHeight <= b.clientHeight) return null;
    b.scrollTop = Math.floor((b.scrollHeight - b.clientHeight) / 2);
    return Math.round(b.getBoundingClientRect().bottom - f.getBoundingClientRect().bottom);
  });
  if (gap !== null) assert.strictEqual(gap, 0, 'the buttons sit on the window\'s edge while it scrolls');
  await branch.click('dialog[open] button:has-text("Cancel")');

  // 2, 3 and 5, as Admin.
  const owner = watch(await (await login('owner')).newPage());
  await owner.goto('/b2b-partners');
  await owner.click('main button:has-text("Add partner")');
  await owner.fill('dialog[open] input', 'Madeup Pathways Partner');
  await owner.click('dialog[open] button:has-text("Add")');
  // Answer 87 (design B): the new partner's form opens on its own page (.bp-sheet in the page's flow), not in a side panel (<aside>).
  await owner.waitForSelector('.bp-sheet input[placeholder^="e.g. https://portal"]', { timeout: 15000 });
  assert.match(await owner.textContent('body'), /B2B partner/);
  assert.ok(await owner.isVisible('.bp-sheet button:has-text("Save")'), 'the editor is open with Save');

  await owner.goto('/events');
  await owner.click('main button:has-text("New event")');
  await owner.waitForSelector('dialog[open]');
  await owner.getByLabel('Name').fill('Madeup College Visit (December 2026)');
  await owner.locator('dialog[open] select').first().selectOption({ index: 2 });
  await owner.locator('dialog[open] input[type=date]').first().fill(today());
  await owner.click('dialog[open] button:has-text("Save")');
  await owner.waitForSelector('button:has-text("Upload the inquiry list")', { timeout: 15000 });
  assert.match(await owner.textContent('main'), /Madeup College Visit \(December 2026\)/, 'the new event is the one opened');

  await owner.goto('/users');
  await owner.click('button:has-text("Add a person")');
  await owner.fill('#addName', 'Madeup Person');
  await owner.fill('#addUsername', 'madeupperson');
  await owner.check('input[name=add-dept][value=chitwan]');
  await owner.click('button:has-text("Add person")');
  await owner.waitForFunction(() => /Temporary password: \S+ \(give it in person/.test(document.getElementById('addMsg').textContent));
  const shown = await owner.textContent('#tempBox code');
  assert.ok((await owner.textContent('#addMsg')).includes(shown), 'the same password as the box on the page');

  assert.deepStrictEqual(errors, [], 'no script error');
});
