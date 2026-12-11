// Round 14 (the owner, 11 Dec 2026, CLAUDE.md answer 87): the agent portal and the Mock Team's bookings.
//  1. The agent sees its own student's mock booking on the card's Mock tab: the day, the time and with whom, as the booking saved them,
//     and its state when the Mock Team (or the student) cancels it or the student moves it. Read only; never the feedback, the result or
//     who answered it. Sent only for the agent's own students: another agent, and a member of another agency, get nothing.
//  2. The agent's Dashboard counts a mock (and the final interview) only when a mock is saved, never because a payment is saved. A
//     branch keeps its count.
//  3. Tasks stay closed by hand (decision 3): nothing here closes or opens a task.
// NIEC's teams are unchanged. Made-up data only. The browser part needs Playwright.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }

const MAYA = 'row-demo0191'; // Himal Education Hub (demo): the agentowner's student
const KOSHI = 'row-demo0208'; // Koshi Career Centre (demo): another agency's student
const SANDIP = 'row-demo0231'; // Himal's student at CAS Stage, with a payment saved
const addDays = (n) => { const t = new Date(); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const id = () => crypto.randomBytes(6).toString('hex');
const token = () => crypto.randomBytes(18).toString('base64url');
const booking = (extra) => ({ id: id(), token: token(), owner: 'mockperson', minutes: 30, phone: '', mock: 1, university: '', course: '', status: 'booked', at: new Date().toISOString(), siteUrl: '', answer: null, sent: { dayBefore: true, hourBefore: true }, ...extra });

// The bookings in the data folder: Maya's mock held (answered with a result and feedback that are the Mock Team's own), one booked to
// come, one the Mock Team cancelled, one moved by the student, one not tied yet (her email); and the Koshi student's booking.
function bookingsFile() {
  const maya = { name: 'Maya Pandey', email: 'maya.pandey191@example.com', rowId: MAYA };
  return {
    people: { mockperson: { slug: 'mockdemo', shown: 'Bikram, Mock Team', teams: 'https://teams.live.com/meet/9300000000000?p=DemoOnly', email: '', minutes: 30, weekly: {}, dates: {}, ahead: 30, notice: 60 } },
    bookings: [
      booking({ ...maya, day: addDays(-3), time: '10:00', answer: { joined: true, feedback: 'SECRET-FEEDBACK made up', result: 'ready', at: new Date().toISOString(), by: 'Bikram Demo' } }),
      booking({ ...maya, day: addDays(4), time: '15:30', mock: 2 }),
      booking({ ...maya, day: addDays(5), time: '11:30', mock: 2, status: 'cancelled', cancelledAt: new Date().toISOString(), cancelledBy: 'Bikram Demo' }),
      booking({ ...maya, day: addDays(2), time: '10:00', mock: 2, status: 'cancelled', cancelledAt: new Date().toISOString(), cancelledBy: 'Maya Pandey (moved to another time)' }),
      booking({ name: 'Maya Pandey', email: 'maya.pandey191@example.com', rowId: '', mock: 0, day: addDays(9), time: '10:00' }),
      booking({ name: 'Rekha Thapa', email: 'rekha.thapa208@example.com', rowId: KOSHI, day: addDays(3), time: '10:00' }),
    ],
  };
}

async function demo(t) {
  const { agentDemo } = require('./helpers/agent-demo');
  const { hashPassword } = require('../shared/accounts');
  return agentDemo(t, {
    bd: false,
    // Sandip (CAS Stage, payment saved) with no mock saved at all: the agent's Dashboard must not count a mock for him.
    mutate: (d) => {
      const row = d.workbook.sheets.flatMap((s) => s.rows).find((r) => r._id === SANDIP);
      [1, 2, 3, 4].forEach((n) => { row[`MOCK SCHEDULE ${n}`] = ''; row[`FEEDBACK ${n}`] = ''; });
      row['PRE CAS INTERVIEW'] = '';
      assert.ok(row['PAYMENT DATE'], 'Sandip has a payment saved');
      if (d.cards[SANDIP]) d.cards[SANDIP].extraMocks = [];
    },
    files: (dir, write) => {
      write('mock-bookings.json', bookingsFile());
      // Another agency's owner (Koshi) and a member of a third agency (Lumbini).
      const users = JSON.parse(fs.readFileSync(path.join(dir, 'users.json'), 'utf8'));
      const agents = JSON.parse(fs.readFileSync(path.join(dir, 'agents.json'), 'utf8')).universities;
      const person = (username, agent, owner) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username} Demo`, email: '', role: 'agent', departments: [], passwordHash: hashPassword('Made-Up-Password-2026'), mustChangePassword: false, disabled: false, agent, agentOwner: owner });
      users.users.push(person('koshiowner', agents.find((a) => /Koshi/.test(a.name)).id, true), person('lumbinimember', agents.find((a) => /Lumbini/.test(a.name)).id, false));
      write('users.json', users);
    },
  });
}

test('round 14: the code carries the three decisions', () => {
  const mt = read('student-details/mock-team-api.js');
  assert.match(mt, /const forAgentRow = \(row\) =>/);
  assert.match(read('student-details/agent-shared.js'), /mt && mt\.forAgentRow \? mt\.forAgentRow\(row\) : \[\]/);
  assert.match(read('student-details/agent-shared.js'), /, \{ agent: true \}\); \/\/ answer 87\.2/);
  assert.match(read('student-details/server.js'), /mockTeam: \(\) => portalBookings, getWorkbook: \(\) => current \}\)/);
  const page = read('student-details/student-page.js');
  assert.match(page, /'Cancelled by the Mock Team'/);
  assert.match(page, /moved: 'Moved to another time'/);
  assert.match(read('CLAUDE.md'), /^87\. \*\*/m);
  for (const f of ['test/round14.test.js', 'student-details/mock-team-api.js', 'student-details/branch-insights.js']) assert.ok(!/[\u2013\u2014]/.test(read(f)), `${f}: no long dashes`);
});

test('round 14 (2): a mock counts on the agent\'s Dashboard only when saved; a branch keeps its count', () => {
  const { branchInsights } = require('../student-details/branch-insights');
  const row = { _id: 'r1', 'FIRST NAME': 'Made', 'LAST NAME': 'Up', 'APPLICATION STATUS': 'CAS Stage', 'PAYMENT DATE': '2026-10-01', 'UNIVERSITY NAME': 'University of West London' };
  const held = { ...row, _id: 'r2', 'MOCK SCHEDULE 1': '2026-09-01', 'FEEDBACK 1': 'Made-up feedback', 'PRE CAS INTERVIEW': 'Pass' };
  const list = [row, held].map((r) => ({ id: r._id, name: 'Made Up', row: r, card: {}, apps: [{ university: 'University of West London', applied: '2026-07-01', offer: '2026-07-20' }], intake: 'Jan Intake 2027', moved: null }));
  const at = (opts) => branchInsights(list, '2026-12-11', ['Jan Intake 2027'], 'Jan Intake 2027', opts).intakes[0];
  const branch = at();
  assert.strictEqual(branch.m.mocked, 2, 'a branch counts the payment as passing the mock');
  assert.strictEqual(branch.m.passed, 2);
  const agent = at({ agent: true });
  assert.strictEqual(agent.m.mocked, 1, 'the agent: only the saved mock');
  assert.strictEqual(agent.m.fin, 1);
  assert.strictEqual(agent.m.passed, 1);
  assert.strictEqual(agent.m.paid, 2, 'the payments still count');
  assert.deepStrictEqual(agent.people.map((p) => p.r.mocked), [false, true]);
});

test('round 14: the agent\'s booking on the card, its Dashboard, and everyone else\'s rights', { timeout: 120000 }, async (t) => {
  const d = await demo(t);
  const ag = await d.client('agentowner');
  const card = (await ag('GET', `/api/cards/${MAYA}`)).json;
  const info = card.mockInfo;
  // Answer 101.2: only the four bookings tied to the student; the one made with her email and not tied yet stays unseen.
  assert.ok(Array.isArray(info) && info.length === 4, `the agent gets the four bookings tied to its student: ${JSON.stringify(info)}`);
  assert.deepStrictEqual(info.map((x) => x.state).sort(), ['booked', 'cancelled-team', 'held', 'moved']);
  const coming = info.find((x) => x.state === 'booked' && x.day === addDays(4));
  assert.deepStrictEqual([coming.time, coming.minutes, coming.by, coming.mock], ['15:30', 30, 'Bikram, Mock Team', 2]);
  assert.ok(!info.some((x) => x.day === addDays(9)), 'a booking not tied yet, made with the student\'s email, is not shown (answer 101.2)');
  const words = JSON.stringify(info);
  for (const secret of ['SECRET-FEEDBACK', 'ready', 'Bikram Demo', 'maya.pandey191', 'token', 'teams.live', 'rekha']) assert.ok(!words.includes(secret), `never ${secret}`);
  // A member of the same agency reads the same; another agency's owner and a member of a third agency get nothing.
  const member = await d.client('agentmember');
  assert.strictEqual((await member('GET', `/api/cards/${MAYA}`)).json.mockInfo.length, 4);
  for (const other of ['koshiowner', 'lumbinimember']) {
    const o = await d.client(other);
    const r = await o('GET', `/api/cards/${MAYA}`);
    assert.strictEqual(r.status, 404, `${other}: not its student`);
    assert.ok(!r.text.includes('mockInfo') && !r.text.includes('Bikram'), other);
  }
  // The agentowner never reads the Koshi student's booking.
  assert.strictEqual((await ag('GET', `/api/cards/${KOSHI}`)).status, 404);
  const koshi = await d.client('koshiowner');
  const kInfo = (await koshi('GET', `/api/cards/${KOSHI}`)).json.mockInfo;
  assert.strictEqual(kInfo.length, 1, 'Koshi reads its own student\'s booking only');
  // NIEC's teams unchanged: Admin and the Mock Team read the bookings as before (no state; cancelled left out; the answer and its result).
  for (const who of ['owner', 'bikram']) {
    const c = (await (await d.client(who))('GET', `/api/cards/${MAYA}`)).json.mockInfo;
    assert.strictEqual(c.length, 2, `${who}: the two bookings tied to the student and not cancelled, as before`);
    assert.ok(c.every((x) => !('state' in x)), who);
    assert.strictEqual(c.find((x) => x.answer).answer.result, 'ready');
  }
  // Decision 2 on the agent's Dashboard: Sandip has a payment and no mock saved.
  const dash = (await ag('GET', '/api/my-dashboard')).json;
  const cur = dash.branch.intakes.find((x) => x.current);
  const sandip = cur.people.find((p) => p.id === SANDIP);
  assert.ok(sandip, 'Sandip on the agent\'s Dashboard');
  assert.strictEqual(sandip.r.paid, true);
  assert.strictEqual(sandip.r.mocked, false, 'no mock saved: not counted as a mock');
  assert.strictEqual(sandip.r.fin, false, 'nor as a final interview');
  assert.strictEqual(sandip.r.passed, false);
  // Decision 3: reading the card and the Dashboard closed no task.
  const tasksBefore = (await ag('GET', '/api/tasks')).json.tasks.filter((x) => x.done).length;
  await ag('GET', `/api/cards/${MAYA}`);
  assert.strictEqual((await ag('GET', '/api/tasks')).json.tasks.filter((x) => x.done).length, tasksBefore);

  if (!playwright) { t.diagnostic('Playwright is not installed: the browser part is skipped'); return; }
  const browser = await playwright.chromium.launch();
  t.after(() => browser.close());
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const login = await fetch(d.base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'agentowner', password: d.PASSWORD }) });
  const [name, value] = login.headers.get('set-cookie').split(';')[0].split('=');
  await ctx.addCookies([{ name, value, url: d.base }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${d.base}/student?id=${MAYA}#mock`);
  await page.waitForSelector('.lg-mocks .lg-mock-list');
  const text = await page.locator('.lg-mocks').innerText();
  assert.match(text, /Mock 1\s+Held/);
  assert.match(text, /Booked .*3:30 PM/);
  assert.match(text, /With Bikram, Mock Team \(30 minutes\)/);
  assert.match(text, /Cancelled by the Mock Team: /);
  assert.match(text, /Moved to another time: /);
  assert.ok(!/SECRET|Ready for the final interview|Needs another mock|feedback not written/i.test(text), text);
  for (const w of [910, 2040]) {
    await page.setViewportSize({ width: w, height: 768 });
    await page.waitForTimeout(200);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `no spill at ${w}`);
  }
  assert.deepStrictEqual(errors, []);
});
