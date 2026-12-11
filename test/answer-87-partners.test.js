// Answer 87 (the owner, 11 Dec 2026): Partners, design A2 (the list) and B (one partner as a full page) of the canvas "Partners, a
// professional redesign". A2: the intake over the title and a switch of the intakes (opening on the season worked now), one panel at a
// glance with a chart of students by university partner, underlined tabs with a search, one quiet row per partner (logo, name with an
// active dot, the place, students large, a students-to-visa bar with "1 visa of 13 · 10 offers", what is still missing in amber, one
// link), logins off the list. B: a row opens the partner as its own page (?partner=ID; the browser's Back goes back to the list), with
// its header and numbers, the tabs Overview, Commission, Students, Contacts and login, Agreement, How to apply, To complete and Stop
// working with. Partners stays Admin's and the Manager's (answer 72): the new server answers refuse every other account.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const G = require('../student-details/partners-glance');

const PASSWORD = 'Demo-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser part skips itself */ }

test('what a working partner still lacks, from its own data', () => {
  const full = { status: 'Active', agreements: [{ id: 'a1', kind: 'agreement' }], applyPortal: 'https://p.example.org', applyUser: 'u', applyPassword: 'p', campuses: [{ name: 'Main', city: 'Exampleton' }], contacts: [{ name: 'Ann' }] };
  assert.deepStrictEqual(G.missingOf('direct', full), []);
  assert.deepStrictEqual(G.missingOf('direct', { status: 'Active' }), ['Agreement', 'Login', 'Campuses', 'Contacts']);
  assert.deepStrictEqual(G.missingOf('b2b', { ...full, applyPassword: '' }), ['Login'], 'a portal with no password');
  assert.deepStrictEqual(G.missingOf('b2b', { ...full, applyPortal: '', applyEmail: 'apply@example.org' }), [], 'an email route needs no login');
  assert.deepStrictEqual(G.missingOf('b2b', { ...full, agreements: [{ id: 'c1', kind: 'commission' }] }), ['Agreement'], 'a commission PDF is not an agreement');
  assert.deepStrictEqual(G.missingOf('agents', { status: 'Active', contacts: [] }), ['Agreement', 'Contacts'], 'an agent: the day it started, and no login asked');
  assert.deepStrictEqual(G.missingOf('agents', { status: 'Active', agreementStart: '2025-06-01', contacts: [{ email: 'x@example.org' }] }), []);
  assert.deepStrictEqual(G.missingOf('direct', { status: 'Ended' }), [], 'a past partner lacks nothing');
});

test('an intake at a glance: students with a university partner, their visas, busiest partner first', () => {
  const rows = [{ p: 'Apply Board', v: true }, { p: 'Apply Board', v: false }, { p: 'Navitas', v: false }, { p: '', v: true }];
  const s = G.seasonOf(rows, { partnerOf: (r) => r.p, visaOf: (r) => r.v });
  assert.deepStrictEqual(s, { placed: 3, visas: 1, partners: [{ name: 'Apply Board', students: 2 }, { name: 'Navitas', students: 1 }] });
  const one = G.studentOf({ _id: 'r1', 'UNIVERSITY NAME': 'Exampleton University', 'COURSE NAME': 'MSc Made Up' }, { name: 'Jan Intake 2027' }, { nameOf: () => 'Ann Example', stageOf: () => 'Mock Stage', offerOf: () => '2026-11-01', visaOf: () => false });
  assert.deepStrictEqual(one, { id: 'r1', name: 'Ann Example', intake: 'Jan Intake 2027', stage: 'Mock Stage', university: 'Exampleton University', course: 'MSc Made Up', offer: true, visa: false });
});

test('the code: the list rows, the page, the tabs, the address, the look; no long dashes', () => {
  const list = read('student-details/partners-list.js');
  assert.match(list, /history\.pushState\(\{ plPartner: id \}, '', urlFor\(id, ''\)\)/, 'opening a partner is a step in the history');
  assert.match(list, /window\.addEventListener\('popstate'/, 'the browser\'s Back and Forward');
  assert.match(list, /b\.setAttribute\('role', 'tab'\)/, 'real tabs');
  assert.match(list, /\/api\/partner-students\/\$\{kind\}\/\$\{id\}/, 'the Students tab asks the server');
  assert.ok(!/loginCell\(/.test(read('student-details/direct-page.js')) && !/loginCell\(/.test(read('student-details/b2b-page.js')), 'no login on the list');
  for (const f of ['direct.html', 'b2b.html', 'agents.html']) assert.match(read(`student-details/${f}`), /<script src="partners-list\.js"><\/script>\n<script src="partners-overview\.js"><\/script>/, f);
  assert.ok(!read('student-details/apply-through.html').includes('partners-overview.js'), 'Apply through keeps its own page');
  assert.match(read('student-details/server.js'), /'\/partners-overview\.js': 'text\/javascript/);
  const build = read('scripts/build-chrome.js');
  assert.match(build, /boost\(COMMISSION\) \+ boost\(APPLY_COMPARE\) \+ boost\(PARTNERS_AB\)/, "the look is written after the commission look (and Apply through compared, answer 87 C)");
  const css = read('shared/chrome.css');
  for (const part of ['.pa-season-btn[aria-pressed="true"]', '.pa-fill { background: #14532d', '.pa-missing { color: #b45309', '.bp-sheet-wrap.is-page .pa-head', '.pa-dot { background: #16a34a']) assert.ok(css.includes(part), part);
  for (const f of ['student-details/partners-list.js', 'student-details/partners-overview.js', 'student-details/partners-glance.js', 'student-details/direct-page.js', 'student-details/b2b-page.js', 'scripts/chrome-partners-ab.js', 'test/answer-87-partners.test.js']) {
    assert.doesNotMatch(read(f), /[\u2013\u2014]/, `${f}: no long dashes`);
  }
});

function demoFolder(t) {
  const root = tempDir('sr360-a87-', t);
  const students = path.join(root, 'student-details');
  fs.mkdirSync(students, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'), { recursive: true });
  const { buildDemo } = require('../scripts/demo-data');
  const { hashPassword } = require('../shared/accounts');
  const { localDate } = require('../shared/server-utils');
  const demo = buildDemo({ today: localDate() });
  const write = (name, data) => fs.writeFileSync(path.join(students, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  const hash = hashPassword(PASSWORD);
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username} Demo`, email: '', role, departments, passwordHash: hash, mustChangePassword: false, disabled: false, createdAt: new Date().toISOString() });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']), person('chitwan', 'staff', ['chitwan']), person('sunita', 'staff', ['followup'])] });
  return { students, root };
}
async function startServer(t) {
  const { students, root } = demoFolder(t);
  const port = await freePort();
  const env = { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: students, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'),
    SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  return { base, students };
}
function personAt(base) {
  const jar = {};
  return async (url, body) => {
    const res = await fetch(base + url, { method: body ? 'POST' : 'GET', redirect: 'manual', body: body ? JSON.stringify(body) : undefined, headers: { 'Content-Type': 'application/json', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') } });
    res.headers.getSetCookie().forEach((c) => { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: res.status, json };
  };
}

test('on the server: the glance and a partner\'s students for Admin and the Manager only; the figures by intake', { timeout: 120000 }, async (t) => {
  const { base } = await startServer(t);
  const people = {};
  for (const name of ['owner', 'chief', 'asha', 'bikram', 'chitwan', 'sunita']) {
    people[name] = personAt(base);
    assert.strictEqual((await people[name]('/api/login', { username: name, password: PASSWORD })).status, 200, `${name} logs in`);
  }
  const b2b = (await people.owner('/api/b2b')).json;
  const adv = b2b.partners.find((p) => p.name === 'Adventus');
  assert.ok(adv, 'the demo has Adventus');
  const uni = (await people.owner('/api/direct')).json[0];
  for (const who of ['owner', 'chief']) {
    const g = await people[who]('/api/partners-glance');
    assert.strictEqual(g.status, 200, `${who} reads the glance`);
    assert.ok(g.json.seasons.length && g.json.seasons.some((s) => s.name === g.json.worked), 'the intakes and the season worked now');
    assert.ok(g.json.seasons.every((s) => s.placed >= s.visas && Array.isArray(s.partners)));
    assert.ok(Array.isArray(g.json.missing.b2b[adv.id]), 'what each partner lacks');
    const st = await people[who](`/api/partner-students/b2b/${adv.id}`);
    assert.strictEqual(st.status, 200);
    assert.strictEqual(st.json.students.length, b2b.performance.adventus.students, 'the page lists as many students as the list counts');
    assert.ok(st.json.students.every((s) => s.id && s.intake && typeof s.visa === 'boolean'));
    assert.strictEqual((await people[who](`/api/partner-students/direct/${uni.id}`)).status, 200);
  }
  for (const who of ['asha', 'bikram', 'chitwan', 'sunita']) {
    assert.strictEqual((await people[who]('/api/partners-glance')).status, 403, `${who}: no glance`);
    for (const k of [['b2b', adv.id], ['direct', uni.id], ['agents', 'a000000000a0']]) assert.strictEqual((await people[who](`/api/partner-students/${k[0]}/${k[1]}`)).status, 403, `${who}: no ${k[0]} students`);
  }
  const ds = (await people.owner('/api/direct-stats')).json;
  const one = Object.values(ds.stats).find((s) => s.students);
  assert.strictEqual(Object.values(one.intakes).reduce((a, x) => a + x.students, 0), one.students, 'a university\'s students by intake add up');
  const perf = b2b.performance.adventus;
  assert.strictEqual(Object.values(perf.intakes).reduce((a, x) => a + x.offers, 0), perf.offers, 'a partner\'s offers by intake add up');
});

test('in the browser, as Admin at 1366 x 768: the list rows, the season switch, the partner\'s own page, its tabs and the browser\'s Back',
  { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
    const { base, students } = await startServer(t);
    let browser;
    try { browser = await playwright.chromium.launch(); } catch (e) { t.skip('no Chromium browser available'); return; }
    t.after(() => browser.close());
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    assert.ok((await ctx.request.post(base + '/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const before = fs.readFileSync(path.join(students, 'b2b-partners.json'), 'utf8');

    await p.goto(base + '/b2b-partners');
    await p.waitForSelector('.pa-glance .pa-fig');
    // A2: the intake shown over the title, the switch on the season worked now, four figures and the chart.
    const worked = await p.locator('.pa-season-btn[aria-pressed="true"]').getAttribute('title');
    assert.strictEqual(await p.locator('.pa-eyebrow').textContent(), worked);
    assert.deepStrictEqual(await p.locator('.pa-fig-label').allTextContents(), ['Active partners', 'Students placed', 'Visas', 'To complete']);
    assert.ok(await p.locator('.pa-chart-row').count() >= 1, 'the chart of students by university partner');
    assert.deepStrictEqual(await p.locator('.pa-table thead th').allTextContents(), ['Partner', 'Students', 'Students to visa', 'To complete', 'Apply']);
    assert.strictEqual(await p.locator('.pa-table .pl-login, .pa-table code').count(), 0, 'no login on the list');
    const row = p.locator('.pa-table tbody tr', { hasText: 'Adventus' });
    assert.strictEqual(await row.locator('.pa-dot').count(), 1, 'the active dot');
    assert.match(await row.locator('.pa-visa-words').textContent(), /^(No students yet|No visa yet|\d+ visas? of \d+)( · \d+ offers?)?$/);
    // The switch: another intake changes the figures' intake and the rows' students.
    const first = await p.locator('.pa-season-btn').first().getAttribute('title');
    const n1 = await row.locator('.pa-big').textContent();
    await p.locator('.pa-season-btn').first().click();
    assert.strictEqual(await p.locator('.pa-eyebrow').textContent(), first);
    const n2 = await p.locator('.pa-table tbody tr', { hasText: 'Adventus' }).locator('.pa-big').textContent();
    assert.ok(/^\d+$/.test(n1) && /^\d+$/.test(n2));
    await p.locator('.pa-season-btn', { hasText: worked.replace(/\s*Intake\s*/, ' ') }).click();
    // B: a row opens the partner as its own page; the address names it; the list is hidden.
    await p.locator('.pa-table tbody tr', { hasText: 'Adventus' }).click();
    await p.waitForSelector('.pa-head .pa-name');
    assert.match(p.url(), /\?partner=[a-f0-9]{12}$/);
    assert.strictEqual(await p.locator('#listView').isVisible(), false);
    assert.strictEqual(await p.locator('.pa-back').textContent(), 'Partners / B2B partners');
    assert.deepStrictEqual((await p.locator('.pa-tab').allTextContents()).map((x) => x.replace(/\d+$/, '').trim()), ['Overview', 'Commission', 'Students', 'Contacts and login', 'Agreement']);
    assert.ok(await p.locator('.pa-num').count() >= 3, 'its numbers');
    assert.ok(await p.locator('.pa-side .pa-stop', { hasText: 'Stop working with Adventus' }).isVisible(), 'Stop working with at the foot');
    // The Students tab lists the students, each opening its card; the tab is kept in the address.
    await p.locator('#pa-tab-students').click();
    await p.waitForSelector('.pa-st-table tbody tr');
    assert.match(p.url(), /&tab=students$/);
    assert.match(await p.locator('.pa-st-link').first().getAttribute('href'), /\/student\?id=/);
    // Contacts and login: the login, with its eye and copy, is here (never on the list).
    await p.locator('#pa-tab-contacts').click();
    assert.ok(await p.locator('#pa-panel-contacts .bp-submit').isVisible());
    // The browser's Back goes back to the list; Forward opens the partner again.
    await p.goBack();
    await p.waitForSelector('#listView:not([hidden]) .pa-table');
    assert.strictEqual(await p.locator('.bp-sheet-wrap.is-page').isVisible(), false);
    await p.goForward();
    await p.waitForSelector('.bp-sheet-wrap.is-page:not([hidden]) .pa-head');
    // The way back on the page goes back to the list too.
    await p.locator('.pa-back').click();
    await p.waitForSelector('#listView:not([hidden]) .pa-table');
    assert.doesNotMatch(p.url(), /partner=/);
    // A link to a partner's tab opens it there.
    const id = await (await ctx.request.get(base + '/api/b2b')).json().then((j) => j.partners.find((x) => x.name === 'Adventus').id);
    await p.goto(`${base}/b2b-partners?partner=${id}&tab=commission`);
    await p.waitForSelector('#pa-panel-commission:not([hidden]) .cs-panel');
    // A university's page: students, applied, offers and visas of the intake.
    await p.goto(base + '/partner-universities');
    await p.locator('.pa-table tbody tr.is-link').first().click();
    await p.waitForSelector('.pa-head .pa-name');
    assert.deepStrictEqual((await p.locator('.pa-num-label').allTextContents()).slice(1), ['Applied', 'Offers', 'Visas']);
    // Nothing spills sideways at the laptop's width or the zoom widths.
    for (const width of [1366, 910, 2040]) {
      await p.setViewportSize({ width, height: 768 });
      await wait(300);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `the page fits at ${width}`);
    }
    assert.deepStrictEqual(errors, []);
    assert.strictEqual(fs.readFileSync(path.join(students, 'b2b-partners.json'), 'utf8'), before, 'looking writes nothing');
  });

test('in the browser: the teams that do not open Partners still do not (answer 72)', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const { base } = await startServer(t);
  for (const who of ['asha', 'bikram', 'chitwan', 'sunita']) {
    const ask = personAt(base);
    assert.strictEqual((await ask('/api/login', { username: who, password: PASSWORD })).status, 200);
    for (const page of ['/b2b-partners', '/partner-universities', '/agents']) {
      const r = await ask(`${page}?partner=b2b000000009`);
      assert.notStrictEqual(r.status, 200, `${who}: ${page} is not opened`);
    }
  }
});
