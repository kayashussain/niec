// The owner's answer 97 (11 Dec 2026): who changes a student's intake from the card's Edit profile (answer 78): Admin and the Manager
// on every student, a branch on its own students and the Application Team on the students it may edit. Not the Follow-up Team, not
// the Mock Team, never an agent, never a read-only account.
//   - GET /api/cards/:id: can.intake and the intakes list only for those.
//   - POST /api/cards/:id/intake: allowed for those (the move as answer 78: every cell kept, the history line and Activity naming who),
//     403 with a plain sentence for everyone else; a branch on another branch's student never.
//   - The Edit profile window shows the Intake only for them.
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
const SRC = 'STUDENT SOURCE';
const RP = 'RECEIVING PARTNER';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t) {
  const root = tempDir('niec-answer-97-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const sheets = demo.workbook.sheets;
  const newest = sheets[sheets.length - 1];
  const agent = demo.agents[0];
  // On the newest intake: a Head Office student at Application Stage (the Application Team's), a Chitwan Branch and a Palpa Branch
  // student, and the agent's own student.
  const office = newest.rows.find((r) => r[RP] === 'Head Office' && r[S] === 'Application Stage' && r[SRC] !== 'Chitwan Branch' && r[SRC] !== 'Palpa Branch');
  const rest = newest.rows.filter((r) => r !== office && r[RP] === 'Head Office' && r[S] === 'Application Stage');
  const chitwanOwn = rest[0];
  const palpaOwn = rest[1];
  Object.assign(chitwanOwn, { [SRC]: 'Chitwan Branch' });
  Object.assign(palpaOwn, { [SRC]: 'Palpa Branch' });
  const mine = newest.rows.find((r) => r[RP] === agent.name);
  const plainOf = (stage) => newest.rows.find((r) => r[S] === stage && r[RP] === 'Head Office') || newest.rows.find((r) => r[S] === stage && !/Branch$/.test(r[SRC] || '') && r[RP] !== agent.name);
  const mockRow = plainOf('Mock Stage');
  const inquiry = plainOf('Inquiry');
  assert.ok(office && chitwanOwn && palpaOwn && mine && mockRow && inquiry, 'the demo has every kind of student');
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']), person('palpa', 'staff', ['palpa']), person('viewer', 'viewer', []),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true })] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: 'off', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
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
  const sheetOf = (id) => stored().sheets.find((sh) => sh.rows.some((r) => r._id === id));
  return { base, client, stored, sheetOf, sheets, newest, office, chitwanOwn, palpaOwn, mine, mockRow, inquiry };
}

test('answer 97: can.intake and the move for Admin, the Manager, a branch on its own students and the Application Team only', { timeout: 180000 }, async (t) => {
  const { client, sheetOf, sheets, newest, office, chitwanOwn, palpaOwn, mine, mockRow, inquiry } = await demoServer(t);
  const earlier = sheets[sheets.length - 2];
  const move = (c, row, from, to) => c('POST', `/api/cards/${row._id}/intake`, { from, to });
  const all = [...sheets].reverse().map((s) => s.name);
  // [user, student, allowed]
  const cases = [
    ['owner', office, true], ['chief', office, true],
    ['asha', office, true], ['chitwan', chitwanOwn, true], ['palpa', palpaOwn, true],
    ['chitwan', palpaOwn, false], ['palpa', chitwanOwn, false], ['chitwan', office, false],
    ['bikram', office, false], ['bikram', mockRow, false], ['sunita', office, false], ['sunita', inquiry, false], ['viewer', office, false], ['agentowner', mine, false],
  ];
  for (const [u, row, yes] of cases) {
    const c = await client(u);
    const seen = await c('GET', `/api/cards/${row._id}`);
    if (yes) {
      assert.strictEqual(seen.status, 200, `${u} opens the card`);
      assert.strictEqual(seen.json.can.intake, true, `${u}: can.intake`);
      assert.deepStrictEqual(seen.json.intakes.map((x) => x.name), all, `${u}: the intakes as All Students lists them, newest first`);
    } else if (seen.status === 200) {
      assert.strictEqual(seen.json.can.intake, false, `${u}: no Intake`);
      assert.strictEqual(seen.json.intakes, undefined, `${u}: no intakes list`);
    }
    const r = await move(c, row, newest.id, earlier.id);
    if (!yes) {
      assert.ok([403, 404].includes(r.status), `${u} is refused: ${r.status}`);
      if (seen.status === 200 && u !== 'agentowner') assert.strictEqual(r.status, 403, `${u}: 403`);
      if (r.status === 403 && u !== 'agentowner') assert.strictEqual(r.json.error, "Only Admin, the Manager, the student's own branch and the Application Team move a student to another intake.");
      assert.strictEqual(sheetOf(row._id).id, newest.id, `${u}: nothing moved`);
      continue;
    }
    assert.strictEqual(r.status, 200, `${u} moves: ${r.text}`);
    assert.strictEqual(sheetOf(row._id).id, earlier.id);
    // The history line names who moved it; the stage stays; and back again.
    const card = (await c('GET', `/api/cards/${row._id}`)).json;
    const line = card.card.notes[card.card.notes.length - 1];
    assert.deepStrictEqual([line.kind, line.text, line.by], ['stage', `Moved from ${newest.name} to ${earlier.name}`, `${u[0].toUpperCase()}${u.slice(1)} Demo`]);
    assert.strictEqual(card.student.stage, 'Application Stage');
    assert.strictEqual((await move(c, row, earlier.id, newest.id)).status, 200, `${u} moves it back`);
    assert.strictEqual(sheetOf(row._id).id, newest.id);
  }
  // Activity names who moved it.
  const owner = await client('owner');
  const log = (await owner('GET', '/api/activity?q=' + encodeURIComponent('moved from') + '&limit=100')).json;
  const text = JSON.stringify(log);
  for (const who of ['Asha Demo', 'Chitwan Demo', 'Palpa Demo']) assert.ok(text.includes(who), `Activity names ${who}`);
});

test('answer 97: the Edit profile window shows the Intake for the Application Team and a branch on its own student, not for the Mock Team', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { base, office, chitwanOwn, newest, mockRow, inquiry } = await demoServer(t);
  const errors = [];
  const editWindow = async (username, row) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    assert.ok((await ctx.request.post('/api/login', { data: { username, password: PASSWORD } })).ok());
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(`${username}: ${e.message}`); });
    await page.goto(`/student?id=${row._id}`);
    const btn = page.getByRole('button', { name: 'Edit profile' }).first();
    await page.waitForLoadState('networkidle').catch(() => {});
    if (!(await btn.count())) return { page, win: null };
    await btn.click();
    const win = page.locator('dialog[open]').first();
    await win.getByLabel('First name').waitFor();
    return { page, win };
  };
  for (const [u, row] of [['asha', office], ['chitwan', chitwanOwn]]) {
    const { win } = await editWindow(u, row);
    assert.ok(win, `${u} has Edit profile`);
    const box = win.getByLabel('Intake', { exact: true });
    assert.strictEqual(await box.count(), 1, `${u} sees the Intake`);
    assert.strictEqual(await box.inputValue(), newest.id);
  }
  const { win: bw } = await editWindow('bikram', mockRow);
  assert.ok(bw, 'the Mock Team has Edit profile on its own student');
  assert.strictEqual(await bw.getByLabel('Intake', { exact: true }).count(), 0, 'no Intake for the Mock Team');
  const { win: sw } = await editWindow('sunita', inquiry);
  assert.ok(sw, 'the Follow-up Team has Edit profile on its own student');
  assert.strictEqual(await sw.getByLabel('Intake', { exact: true }).count(), 0, 'no Intake for the Follow-up Team');
  assert.deepStrictEqual(errors, []);
});
