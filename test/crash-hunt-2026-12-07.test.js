// The crash hunt of 7 Dec 2026: every write each team can do, done in the local demo, with the page checked after each one. Two faults
// were found and fixed; this test holds them, with the real server and the real pages in Chromium (skipped where Playwright or its
// browser is not installed). The students, universities and accounts are made up (scripts/demo-data.js).
//   1 A task reassigned to another team: the card's "Notes and history" said the task was "Given to" the team it is with now. It is
//     given to the team it was first given to; the hand-on has its own line ("Mock Team to Application Team").
//   2 A branch on a University's page: "Your students here" was read once, when the page opened, so a course shortlisted there did not
//     show in it, and one taken off stayed there as "Chosen, not applied" until the page was opened again. It follows the shortlist now.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const W = require('../student-details/intake-window');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }
const PASSWORD = 'Made-Up-Password-2026';
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t) {
  const root = tempDir('niec-crash-hunt-', t);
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
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']), person('chitwan', 'staff', ['chitwan'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  return { base, dir, demo };
}

test('in the browser: a reassigned task is "Given to" the team it was given to, and a branch\'s "Your students here" follows the shortlist', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, dir, demo } = await demoServer(t);
  const login = async (username) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: PASSWORD } })).ok(), `${username} logs in`);
    return ctx;
  };

  // 1: Admin gives the Mock Team a task on a student and hands it on to the Application Team.
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  const student = sheet.rows.find((r) => r['APPLICATION STATUS'] === 'Application Stage');
  const owner = await login('owner');
  const given = await owner.request.post(`/api/cards/${student._id}/tasks`, { data: { team: 'mock', text: 'Made-up task to hand on', tag: 'mock-feedback' } });
  assert.ok(given.ok(), `the task is given (${given.status()} ${await given.text()})`);
  const card = await given.json();
  const task = card.card.tasks.find((x) => x.text === 'Made-up task to hand on');
  const handed = await owner.request.post(`/api/cards/${student._id}/tasks/${task.id}`, { data: { handTo: 'application', reason: 'Please check the documents' } });
  assert.ok(handed.ok(), `the task is handed on (${handed.status()} ${await handed.text()})`);
  const page = await owner.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/student?id=${student._id}`);
  await page.waitForSelector('#view.nc .nc-tl-item');
  const lines = await page.evaluate(() => [...document.querySelectorAll('.nc-tl-item')].map((li) => li.innerText.replace(/\s+/g, ' ')).filter((x) => x.includes('Made-up task to hand on')));
  const givenLine = lines.find((x) => /Task given/.test(x));
  const handLine = lines.find((x) => /Reassigned/.test(x));
  assert.ok(givenLine && /Given to Mock Team/.test(givenLine), `the task was given to the Mock Team: ${givenLine}`);
  assert.ok(handLine && /Mock Team to Application Team/.test(handLine), `the hand-on has its own line: ${handLine}`);
  assert.deepStrictEqual(errors, [], 'no script error');

  // 2: a branch shortlists a course for its own student on a University's page, then takes it off.
  const facts = JSON.parse(fs.readFileSync(path.join(dir, 'fact-file.json'), 'utf8'));
  const mine = sheet.rows.find((r) => /Chitwan/i.test(String(r['RECEIVING PARTNER'] || '') + String(r['STUDENT SOURCE'] || '') + String(r.BRANCH || '')) && r['APPLICATION STATUS'] === 'Inquiry')
    || sheet.rows.find((r) => /Chitwan/i.test(JSON.stringify(r)));
  assert.ok(mine, 'a made-up student of the Chitwan Branch');
  const branch = await login('chitwan');
  const bp = await branch.newPage();
  bp.on('pageerror', (e) => errors.push(e.message));
  const intake = W.suggested(new Date());
  const box = () => bp.evaluate(() => { const s = document.querySelector('.up-doc .up-mine'); return s ? s.innerText.replace(/\s+/g, ' ') : ''; });
  let tried = 0;
  let done = false;
  for (const uni of facts.universities.filter((u) => u.profile && Array.isArray(u.profile.courses) && u.profile.courses.length)) {
    if (tried >= 12) break;
    tried += 1;
    await bp.goto(`/universities?for=${encodeURIComponent(mine._id)}`);
    await bp.waitForLoadState('networkidle').catch(() => {});
    await bp.goto(`/universities?u=${uni.id}&intake=${intake}`);
    const pick = bp.locator('button.sl-pick:not(.sl-share)').first();
    try { await pick.waitFor({ timeout: 6000 }); } catch (e) { continue; }
    if ((await box()).includes(mine['FIRST NAME'])) continue; // already chosen here: try another University
    await pick.click();
    await bp.waitForFunction((name) => { const s = document.querySelector('.up-doc .up-mine'); return Boolean(s && s.innerText.includes(name)); }, mine['FIRST NAME'], { timeout: 8000 });
    assert.match(await box(), /Chosen, not applied/, 'the course just shortlisted shows in "Your students here" at once');
    await pick.click();
    await bp.waitForFunction((name) => { const s = document.querySelector('.up-doc .up-mine'); return !s || !s.innerText.includes(name); }, mine['FIRST NAME'], { timeout: 8000 });
    assert.ok(await bp.evaluate(() => Boolean(document.querySelector('.up-doc .up-mine-spot'))), 'taken off: the box goes, and its place is kept for the next one');
    done = true;
    break;
  }
  assert.ok(done, 'a University with a course to shortlist was found');
  assert.deepStrictEqual(errors, [], 'no script error');
});
