// Round 3 of the agent portal and Business Development (10 to 11 Dec 2026, the owner: "keep improving ... until morning, then
// Business Development"). Made-up students and accounts only (scripts/demo-data.js).
//   1. Admin's card for an agent's student said "Which agent: Missing" when the agent was known only from the Receiving Partner: the
//      card now shows the agent the agent portal itself reads (agentOfRow, one source of truth), to Admin, the Manager, the Application
//      Team and Business Development; never written (decision 3), never sent to the other teams or to an agent's login.
//   2. The agent's bell: one line per event saved on its students (an application submitted, an offer, a refusal, a payment made, the
//      CAS issued, the visa received or refused) and, for the owner, NIEC's answer to a payment request. Payment, CAS and visa come
//      without a day; no partner, NIEC rate or share; read with Mark all as read (the same "read" list as the tasks).
//   3. Business Development's working day: its Today in the teams' look with "This week" and the agents' lines under the heading, no
//      Missing details; the card says what BD may do and has the note box; the health list fits at 1366 and shows this intake against
//      the last; the agent's page has Call / WhatsApp / Email; the onboarding reads "since today", never "0 days"; the first student is
//      never after the first application; BD's Partners opens an agent's page and shows days as people read them.
// Rights unchanged: every "the agent never sees X" and "BD never sees bank details, the share, NIEC's rates or partners" check stays.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const RP = 'RECEIVING PARTNER';
const UP = 'UNIVERSITY PARTNER';
const DAY = 86400000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const dayAgo = (n) => new Date(Date.now() - new Date().getTimezoneOffset() * 60000 - n * DAY).toISOString().slice(0, 10);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const DASHES = new RegExp('[' + String.fromCharCode(0x2013) + String.fromCharCode(0x2014) + ']');

async function demoServer(t, opts = {}) {
  const root = tempDir('niec-agent-r3-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  const rows = demo.workbook.sheets.flatMap((sh) => sh.rows).filter((r) => r[RP] === agent.name);
  // A: an Agent source with no "Which agent": the agent is known from the Receiving Partner only.
  const a = rows.find((r) => r[S] === 'Application Stage');
  a['STUDENT SOURCE'] = 'Agent';
  a[UP] = 'Adventus';
  if (demo.cards[a._id]) demo.cards[a._id].profile = { ...(demo.cards[a._id].profile || {}), sourceDetail: '' };
  // B: events saved in the last days: a payment, the CAS and the visa (only that they happened reaches the agent), and an offer.
  const b = rows.find((r) => r !== a);
  b[UP] = 'Adventus';
  b['PAYMENT DATE'] = dayAgo(2); b['CAS RECEIVED DATE'] = dayAgo(1); b['VISA RECEIVED DATE'] = today();
  const card = demo.cards[b._id] || (demo.cards[b._id] = { profile: {}, notes: [], tasks: [], options: [], messages: [] });
  card.options = [...(card.options || []), { id: 'b0b0b0b0b0b1', university: 'University of West London', course: 'MSc Made Up Studies', applied: dayAgo(5), offer: dayAgo(3), offerType: 'Conditional', partner: 'Adventus' }];
  // C: an old payment (40 days ago): out of the bell's 30 days.
  const c = rows.find((r) => r !== a && r !== b);
  c['PAYMENT DATE'] = dayAgo(40); c['CAS RECEIVED DATE'] = ''; c['VISA RECEIVED DATE'] = ''; c['VISA REFUSED DATE'] = '';
  // NIEC answered one of the owner's payment requests today.
  agent.agentPayments = { earned: [], paid: [], requests: [{ id: 'abcabcabc001', amount: 777, currency: 'GBP', studentId: b._id, note: '', at: new Date(Date.now() - 3 * DAY).toISOString(), by: 'Agentowner Demo', status: 'Paid', decidedAt: new Date().toISOString(), decidedBy: 'Owner Demo', answer: 'Paid by bank transfer' }] };
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('bd', 'staff', ['bd']),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true }), person('agentmember', 'agent', [], { agent: agent.id, agentOwner: false })] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: opts.bd === false ? 'off' : 'on', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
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
      let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in`);
    return call;
  };
  return { base, agent, a, b, c, client };
}

test('round 3, point 1: the card shows the agent known from the Receiving Partner, to Admin, the Manager, the Application Team and BD only', { timeout: 120000 }, async (t) => {
  const { agent, a, client } = await demoServer(t);
  for (const who of ['owner', 'chief', 'asha', 'bd']) {
    const r = await (await client(who))('GET', `/api/cards/${a._id}`);
    assert.strictEqual(r.status, 200, who);
    assert.strictEqual(r.json.student.agent, agent.name, `${who} is told the agent`);
    assert.ok(!r.json.card.profile.sourceDetail, `${who}: nothing is written by itself (decision 3)`);
  }
  const mock = await (await client('bikram'))('GET', `/api/cards/${a._id}`);
  if (mock.status === 200) assert.strictEqual(mock.json.student.agent, undefined, 'the Mock Team is not sent the agent');
  const ag = await (await client('agentowner'))('GET', `/api/cards/${a._id}`);
  assert.strictEqual(ag.status, 200);
  assert.strictEqual(ag.json.student.agent, undefined, 'the agent is not sent it either (its students are its own, answer 76.2)');
  // The page uses it for "Which agent" only when the source's own detail is empty, marked as read from the Receiving Partner.
  const page = read('student-details/student-page.js');
  assert.match(page, /g === 'Agent' && !plain\(p\.sourceDetail\) && s\.agent\) out\.push\(\{ label: F\.SOURCE_DETAIL_LABEL\[g\], value: s\.agent, hint: 'From the Receiving Partner' \}\)/);
  assert.match(read('student-details/simple-card.css'), /\.nc-hint \{/);
});

test('round 3, point 2: the agent\'s bell has a line for each saved event, payment, CAS and visa without their days', { timeout: 120000 }, async (t) => {
  const { b, c, client } = await demoServer(t);
  const owner = await client('agentowner');
  const r = await owner('GET', '/api/tasks');
  assert.strictEqual(r.status, 200);
  const ev = r.json.notices.filter((n) => n.kind === 'event');
  const of = (k, id) => ev.find((n) => n.event === k && (id === undefined || n.studentId === id));
  for (const k of ['paid', 'cas', 'visa']) {
    const n = of(k, b._id);
    assert.ok(n, `${k} is in the bell`);
    assert.strictEqual(n.at, '', `${k}: never its day`);
    assert.ok(n.isNew, `${k} is new`);
  }
  assert.ok(of('applied', b._id) && of('applied', b._id).at === dayAgo(5), 'the application submitted, with its day (the card shows it)');
  assert.ok(/Offer received \(conditional\): MSc Made Up Studies at University of West London/.test(of('offer', b._id).title));
  assert.ok(!of('paid', c._id), 'a payment of 40 days ago is out of the bell');
  const pay = of('payment-request');
  assert.ok(pay && /NIEC answered your payment request: paid/.test(pay.title), 'the owner hears NIEC answered its payment request');
  // Never a day of payment, CAS or visa, a partner, an amount or a rate in the bell.
  const said = JSON.stringify(r.json.notices);
  const events = JSON.stringify(ev.filter((n) => n.event !== 'payment-request')); // NIEC's answer to a request has its own time
  for (const day of [b['PAYMENT DATE'], b['CAS RECEIVED DATE'], b['VISA RECEIVED DATE']]) assert.ok(!events.includes(day), `no ${day}`);
  assert.ok(!/Adventus|777|commission|share/i.test(said), 'no partner, amount, rate or share');
  // The member does not hear about payment requests (the owner's, on Commission).
  const member = await client('agentmember');
  const m = await member('GET', '/api/tasks');
  assert.ok(!m.json.notices.some((n) => n.event === 'payment-request'), 'a team member never hears of payment requests');
  assert.ok(m.json.notices.some((n) => n.event === 'visa'), 'but hears the visa was received');
  // The menu's number counts them; Mark all as read clears them (the same read list as the tasks; nothing new is stored in shape).
  const before = (await owner('GET', '/api/tasks/unread')).json.count;
  assert.ok(before >= ev.length, 'the count includes the event lines');
  const ids = ev.map((n) => n.id);
  assert.strictEqual((await owner('POST', '/api/tasks/seen', { ids: [], notices: [...ids, 'ffffffffffff', '../../x'] })).status, 200);
  const after = await owner('GET', '/api/tasks');
  assert.ok(after.json.notices.every((n) => !n.isNew), 'all read');
  assert.strictEqual((await owner('GET', '/api/tasks/unread')).json.count, before - ev.length);
  // The member's lines are its own: the owner reading them leaves the member's new.
  assert.ok((await member('GET', '/api/tasks')).json.notices.some((n) => n.isNew));
  // NIEC's own bell is unchanged: Admin gets no event lines.
  const admin = await (await client('owner'))('GET', '/api/tasks');
  assert.ok(!(admin.json.notices || []).some((n) => n.kind === 'event'));
  // The page draws them with the same bell, and a press opens the student's card.
  const page = read('student-details/today-page.js');
  assert.match(page, /n\.notice\.kind === 'event' \? eventNote\(n\.notice, refresh\) : readingNote\(n\.notice\)/);
  assert.match(page, /if \(n\.at\) side\.append/);
});

test('round 3, point 3: Business Development\'s day: This week, trends, the card, rights unchanged', { timeout: 120000 }, async (t) => {
  const { agent, a, client } = await demoServer(t);
  const bd = await client('bd');
  const att = await bd('GET', '/api/bd/attention');
  assert.strictEqual(att.status, 200);
  assert.ok(att.json.today);
  const w = att.json.week;
  assert.ok(w && ['students', 'applications', 'offers', 'visas', 'agents'].every((k) => Number.isInteger(w[k])), 'This week: counts only');
  assert.ok(w.visas >= 1 && w.offers >= 1 && w.applications >= 1, 'the visa, the offer and the application of this week are counted');
  // The health list: this intake against the one before, for each agent.
  const h = await bd('GET', '/api/bd/health');
  const row = h.json.agents.find((x) => x.id === agent.id);
  assert.ok(row.trend && row.trend.intake && h.json.intakes.indexOf(row.trend.intake) === h.json.intakes.indexOf(h.json.intake) + 1, 'the intake before the one chosen');
  assert.ok(['students', 'applications', 'visas'].every((k) => Number.isInteger(row.trend[k])));
  const all = await bd('GET', '/api/bd/health?intake=all');
  assert.ok(all.json.agents.every((x) => !x.trend), 'no trend for every intake');
  // The agent's page: never bank details, the share value, NIEC's rates or partners.
  const page = await bd('GET', `/api/bd/agents/${agent.id}`);
  assert.strictEqual(page.status, 200);
  assert.ok(!/Adventus|commissionShare"\s*:\s*\d|bank|swift/i.test(page.text), 'nothing of the share, bank or partner');
  const steps = page.json.onboarding.steps;
  const first = (k) => steps.find((s) => s.key === k).at;
  if (first('student') && first('application')) assert.ok(first('student') <= first('application'), 'the first student is never after the first application');
  assert.strictEqual(steps.find((s) => s.key === 'visa').at, '', 'no visa day for BD');
  // The card: BD writes notes and gives tasks, changes nothing else; the page says so.
  const card = await bd('GET', `/api/cards/${a._id}`);
  assert.strictEqual(card.json.can.edit, false);
  assert.strictEqual(card.json.can.note, true);
  assert.strictEqual(card.json.can.watch, true);
  assert.strictEqual(card.json.student.row && card.json.student.row[UP], undefined, 'no University Partner');
  assert.strictEqual((await bd('POST', `/api/cards/${a._id}/notes`, { text: 'Made-up note from BD.', kind: 'note' })).status, 200);
  const prof = await bd('POST', `/api/cards/${a._id}/profile`, { address: 'Nowhere' });
  assert.strictEqual(prof.status, 403, `no profile edit (answer 76.4): ${prof.text}`);
  assert.match(read('student-details/student-page.js'), /data\.can\.watch\) \{ const vo = el\('div', 'nc-note sc-viewonly'\)/);
  // Another team's login gets neither flag.
  const mockCard = await (await client('bikram'))('GET', `/api/cards/${a._id}`);
  if (mockCard.status === 200) assert.ok(!mockCard.json.can.watch);
  // The agent never sees a BD contact log or the trend.
  const ag = await client('agentowner');
  const no = await ag('GET', '/api/bd/health');
  assert.ok([403, 404].includes(no.status) && !/trend/.test(no.text), 'refused');
});

test('round 3: the pages\' words and look (static)', () => {
  const health = read('student-details/bd-health.js');
  assert.match(health, /const waitWords = \(n\) => \(n == null \? '' : n === 0 \? 'since today'/, 'never "0 days"');
  assert.match(health, /function reachHtml\(a\)/);
  assert.match(health, /`tel:\$\{/);
  assert.match(health, /https:\/\/wa\.me\/\$\{wa\}/);
  assert.match(health, /`mailto:\$\{c\.email\}`/);
  assert.match(health, /const trend = \(a, k\) =>/);
  assert.match(health, /plainAsk\(x\.text, a\.name\)/, 'the open issues without the lead written for NIEC\'s teams');
  assert.match(health, /printed \$\{esc\(day\(todayIso/, 'the review is printed with the office\'s day');
  const css = read('student-details/bd.css');
  assert.match(css, /bd-print-review \.ui-toasts \{ display: none !important; \}/, 'no toasts on the printed review');
  assert.match(css, /\.bd-health table\.ag-table \{ width: 100% !important; \}/);
  assert.match(css, /\.p-head > #bdHealthLink#bdHealthLink/);
  const bdPage = read('student-details/bd-page.js');
  // BD round 2 (11 Dec 2026): no agreement date on BD's Partners (agreements stay with Admin and the Manager); days read as people read them.
  assert.doesNotMatch(bdPage, /Agreement until/);
  assert.match(bdPage, /<a class="bd-name" href="\/bd\/agent\?id=/);
  const today = read('student-details/today-page.js');
  assert.match(today, /d\.kind === 'bd'\)\); \/\/ Business Development: the teams' look/);
  assert.match(today, /const noMissing = Boolean\(todayData && todayData\.kind === 'bd'\)/);
  assert.match(read('shared/header.js'), /kindOf\(me\) === 'bd' && location\.pathname === '\/today'\) window\.NiecApple\.on\('today'\)/);
  assert.match(read('scripts/build-chrome.js'), /\.tda-tiles\.is-three \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); \}/);
  assert.match(read('shared/chrome.css'), /\.tda-tiles\.is-three/, 'chrome.css rebuilt');
  const bdToday = read('student-details/bd-today.js');
  assert.match(bdToday, /function weekHtml\(w\)/);
  assert.match(bdToday, /\.tda-top, \.td-hello/, 'under Today\'s heading');
  for (const f of ['student-details/bd-health.js', 'student-details/bd-today.js', 'student-details/bd-page.js', 'student-details/bd.css', 'student-details/bd-api.js', 'student-details/agent-shared.js', 'student-details/agent-waiting.css', 'test/agent-round3.test.js']) {
    assert.ok(!DASHES.test(read(f)), `no en or em dash in ${f}`);
  }
});

test('round 3: the health list fits at 1366 and the pages never spill sideways at 1366 and 910', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const { base, client } = await demoServer(t);
  await client('bd');
  const { launchOffline } = require('./helpers/offline-browser');
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  for (const [user, url] of [['bd', '/bd/dashboard'], ['owner', '/bd/agents'], ['bd', '/today']]) {
    for (const width of [1366, 910]) {
      const ctx = await browser.newContext({ baseURL: base, viewport: { width, height: 768 } });
      assert.ok((await ctx.request.post('/api/login', { data: { username: user, password: PASSWORD } })).ok());
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
      await page.goto(base + url);
      await page.waitForSelector(url === '/today' ? '#bdAttn' : '.bd-health table', { timeout: 30000 });
      const m = await page.evaluate(() => {
        const f = document.querySelector('.bd-health');
        return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, fsw: f ? f.scrollWidth : 0, fcw: f ? f.clientWidth : 0 };
      });
      assert.ok(m.sw <= m.cw, `${url} at ${width}: the page is never wider than the window (${m.sw} > ${m.cw})`);
      if (width === 1366 && url !== '/today') assert.ok(m.fsw <= m.fcw + 1, `${url} at 1366: the health table fits its card (${m.fsw} > ${m.fcw})`);
      if (url === '/today') {
        const t2 = await page.evaluate(() => ({ week: Boolean(document.querySelector('#bdAttn .bd-week')), after: Boolean(document.querySelector('.tda-top + #bdAttn')), missing: [...document.querySelectorAll('.tda-tile')].some((x) => /Missing details/.test(x.textContent)) }));
        assert.ok(t2.week && t2.after, 'This week, under Today\'s heading');
        assert.strictEqual(t2.missing, false, 'no Missing details for BD');
      }
      assert.deepStrictEqual(errors, []);
      await ctx.close();
    }
  }
});
