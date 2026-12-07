// Whole student journeys across the teams (the night review of 7 Dec 2026, round 3): a walk-in taken from the Follow-up Team through
// the Application Team, the Mock Team and Admin to Visa Issued, a branch student end to end, PCI Failed, a refused visa and a student
// Withdrawn by the Mock Team and brought back by Admin. Four faults were found and are held here, with the real server (and, for the
// last one, the real All Students page in Chromium; skipped where Playwright or its browser is not installed). Made-up data only.
//   1 Today told the Application Team "Nationality: Missing, Add" for every student whose card shows the default Nepali, so the line
//     could never be cleared ("5 details missing" on Today, "4 details missing" on the card).
//   2 A task made for a later day from the start (a booked mock's Feedback task, a medical or Pre-CAS reminder) rang the bell twice:
//     "gave your team a new task" and "moved a task to Tomorrow", for one task.
//   3 A mock answered from its Feedback task on Today has no result; Bookings listed the student under Next mock to book with words
//     saying the last mock said "Needs another mock". The list now says no result was written.
//   4 All Students' Source choice counted the students of every intake ("Chitwan (14)" opened 6 students of the intake on screen).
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
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const PASSWORD = 'Made-Up-Password-2026';
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const addDays = (iso, n) => { const t = new Date(iso + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

async function demoServer(t, { bookings } = {}) {
  const root = tempDir('niec-journeys-', t);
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
  const users = [person('owner', 'admin', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock'])];
  write('users.json', { users });
  if (bookings) write('mock-bookings.json', bookings(demo, users.find((u) => u.username === 'bikram')));
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const login = async (username) => {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: PASSWORD }) });
    assert.ok(r.ok, `${username} logs in`);
    const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
    return async (method, url, body) => {
      const res = await fetch(base + url, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const text = await res.text();
      let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
  };
  const newest = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  return { base, dir, demo, newest, login };
}

test('Today: Nationality is Nepali as on the card, and a task given for a later day rings the bell once', { timeout: 120000 }, async (t) => {
  const { newest, demo, login } = await demoServer(t);
  const owner = await login('owner');
  const asha = await login('asha');
  // A student at Application Stage whose card has no nationality saved (the card shows Nepali).
  const student = newest.rows.find((r) => r['APPLICATION STATUS'] === 'Application Stage' && !((demo.cards[r._id] || {}).profile || {}).nationality);
  assert.ok(student, 'a demo student with no nationality saved');
  const given = await owner('POST', `/api/cards/${student._id}/tasks`, { team: 'application', text: 'Made-up task: submit the application', tag: 'application' });
  assert.strictEqual(given.status, 200, given.text);
  const task = given.json.card.tasks.find((x) => x.text === 'Made-up task: submit the application');
  // 1: the details Today shows with the task.
  const mine = (await asha('GET', '/api/tasks')).json.tasks.find((x) => x.id === task.id);
  assert.ok(mine, 'the Application Team has the task');
  assert.strictEqual(mine.details.nationality, 'Nepali', 'Today reads the nationality as the card shows it, never as Missing');
  // 2: the same task moved to a later day at once by whoever gave it (as a booked mock's Feedback task is made): one notification.
  const moved = await owner('POST', `/api/cards/${student._id}/tasks/${task.id}`, { schedule: addDays(today(), 2), reason: 'On the day of the mock interview' });
  assert.strictEqual(moved.status, 200, moved.text);
  const after = (await asha('GET', '/api/tasks')).json.tasks.find((x) => x.id === task.id);
  assert.deepStrictEqual(after.news.map((n) => n.kind), ['task'], 'only "gave your team a new task", not also "moved a task"');
  assert.ok(!after.history.some((n) => n.kind === 'scheduled'), 'the move made with the task is not a notification of its own');
});

test('Bookings: a mock answered from Today with no result says so under Next mock to book', { timeout: 120000 }, async (t) => {
  let rowId = '';
  const { login } = await demoServer(t, {
    bookings: (demo, bikram) => {
      const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
      const row = sheet.rows.find((r) => r['APPLICATION STATUS'] === 'Mock Stage' && r.EMAIL && ![1, 2, 3, 4].some((n) => r[`MOCK SCHEDULE ${n}`]));
      rowId = row._id;
      row['MOCK SCHEDULE 1'] = addDays(today(), -1);
      row['FEEDBACK 1'] = 'Made-up feedback written from the Feedback task.';
      const day = addDays(today(), -1);
      return {
        people: { [bikram.id]: { slug: 'bikram', shown: 'Bikram, Mock Team', teams: 'https://teams.live.com/meet/9300000000000?p=DemoOnly', email: '', minutes: 30, weekly: {}, dates: {}, ahead: 30, notice: 60 } },
        bookings: [{ id: 'a1b2c3d4e5f6', token: 'made-up-token-000000000', owner: bikram.id, day, time: '10:00', minutes: 30, name: `${row['FIRST NAME']} ${row['LAST NAME']}`, email: String(row.EMAIL).toLowerCase(), phone: '', rowId: row._id, mock: 1, university: '', course: '', status: 'booked', at: new Date().toISOString(), siteUrl: '', answer: { joined: true, feedback: 'Made-up feedback written from the Feedback task.', result: '', at: new Date().toISOString(), by: 'bikram Demo' }, sent: { dayBefore: true, hourBefore: true } }],
      };
    },
  });
  const bikram = await login('bikram');
  const page = await bikram('GET', '/api/bookings');
  assert.strictEqual(page.status, 200, page.text);
  const item = (page.json.next || []).find((x) => x.rowId === rowId);
  assert.ok(item, 'the student is under Next mock to book');
  assert.strictEqual(item.noResult, true, 'marked as having no result');
  assert.strictEqual(item.noShow, false);
  const words = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'bookings-page.js'), 'utf8');
  assert.match(words, /no result written last time/, 'the line under the name says so');
  assert.match(words, /had no result written, or they did not join/, 'and the list says who is in it');
});

test('in the browser: All Students\' Source choice counts the students of the intake on screen', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base } = await demoServer(t);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/students');
  await page.waitForFunction(() => document.querySelector('#cameFrom') && document.querySelector('#cameFrom').options.length > 1);
  // Every choice's count, then the number of students the list shows when it is chosen.
  const choices = await page.$$eval('#cameFrom option', (os) => os.map((o) => ({ value: o.value, label: o.textContent })).filter((o) => o.value));
  assert.ok(choices.length > 2, 'the choice has sources');
  for (const c of choices.slice(0, 6)) {
    const said = Number((c.label.match(/\((\d+)\)\s*$/) || [])[1]);
    await page.selectOption('#cameFrom', c.value);
    await page.waitForTimeout(300);
    const shown = Number(((await page.textContent('body')).match(/Showing (\d+) of \d+ students/) || [])[1]);
    assert.strictEqual(shown, said, `"${c.label}" opens ${said} students`);
  }
  assert.deepStrictEqual(errors, [], 'no script error');
});
