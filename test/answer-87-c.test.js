// Answer 87 C (the owner, 11 Dec 2026): Apply through compared. Every university and international college on Apply through, one row each,
// one column per B2B partner that offers universities (and "Direct" for a place's own route), each cell that partner's commission for the
// intake chosen from its saved commission table ("12% to 15%", a tier ladder for one level, "No rate saved", "Not offered"), the best
// marked when the rates are in one unit; a star for who we apply through, changed only after a question (Cancel saves nothing) through
// the same save as before (the same rights, Activity line and Last changed). Admin and the Manager only. Every rate here is made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const IntakeWindow = require('../student-details/intake-window');
const { shortName, view, tries } = require('../student-details/apply-through-compare');

const PASSWORD = 'Made-Up-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser part skips itself */ }

test('short column names, and the rate helpers are the commission view\'s own', () => {
  assert.strictEqual(shortName('Real Dreams Educational Consultancy'), 'Real Dreams');
  assert.strictEqual(shortName('Nissus International Education Foundation'), 'Nissus');
  assert.strictEqual(shortName('Apply Board'), 'Apply Board');
  assert.deepStrictEqual(tries('Example University (via The College, Example University)'), ['The College, Example University'], 'a place through a college is that college');
  assert.deepStrictEqual(tries('Example University- Newtown'), ['Example University- Newtown', 'Example University']);
  assert.deepStrictEqual(tries('Heriot-Watt Example'), ['Heriot-Watt Example'], 'a hyphen inside a name stays');
  const V = view();
  assert.strictEqual(V.rateView({ commission: '1-3 students: 12% 4+ students: 15%', kind: 'tiers' }).kind, 'ladder');
  assert.ok(!/[\u2013\u2014]/.test(read('student-details/apply-through-compare.js') + read('student-details/apply-through-page.js') + read('scripts/chrome-apply-compare.js')), 'no long dashes');
  assert.match(read('scripts/build-chrome.js'), /boost\(APPLY_COMPARE\)/, 'the styles are joined into chrome.css');
});

async function demoServer(t) {
  const root = tempDir('niec-answer-87c-', t);
  const dir = path.join(root, 'student-details');
  const incentiveDir = path.join(root, 'counselor-incentive');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(incentiveDir);
  const demo = buildDemo({ today: today() });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('b2b-partners.json', { universities: demo.b2b });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('chitwan', 'staff', ['chitwan']), person('sunita', 'staff', ['followup'])] });
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: incentiveDir, INCENTIVE_PASSWORD: 'Test Gate 1', SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  return { base, dir };
}
function personAt(base) {
  const jar = {};
  return async (method, url, body) => {
    const res = await fetch(base + url, { method, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') } });
    res.headers.getSetCookie().forEach((c) => { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: res.status, json, text };
  };
}

// Made-up tables: Arden (chosen: Apply Board) has a better rate at Adventus; Bath Spa mixes a percentage and a fixed amount (no best);
// Canterbury Christ Church has a tier ladder at Adventus and no row at Apply Board ("No rate saved").
async function setUp(t) {
  const { base, dir } = await demoServer(t);
  const owner = personAt(base);
  assert.strictEqual((await owner('POST', '/api/login', { username: 'owner', password: PASSWORD })).status, 200);
  const intakes = (await owner('GET', '/api/commission-structures')).json.intakes;
  const worked = IntakeWindow.workedSheet(intakes.map((name) => ({ name })));
  const jan = worked ? worked.name : intakes[0];
  const other = intakes.find((n) => n !== jan);
  const list = (await owner('GET', '/api/b2b')).json.partners;
  const make = async (name) => list.find((p) => p.name === name) || (await owner('POST', '/api/b2b', { name })).json;
  const adventus = await make('Adventus');
  const board = await make('Apply Board');
  const dreams = await make('Real Dreams Educational Consultancy');
  const save = async (p, intake, rows) => assert.strictEqual((await owner('POST', `/api/b2b/${p.id}/commission-structure`, { intake, fileId: '', rows })).status, 200);
  await save(adventus, jan, [
    { university: 'Arden University', level: 'Undergraduate', commission: '15%' },
    { university: 'Arden University', level: 'Postgraduate', commission: '12%' },
    { university: 'Bath Spa University', level: 'Undergraduate', commission: '13%' },
    { university: 'Canterbury Christ Church University', level: 'Undergraduate', commission: '1-3 students: 12% 4+ students: 15%' },
    { university: 'A Made Up Place Not Listed', level: 'Undergraduate', commission: '9%' },
  ]);
  await save(board, jan, [{ university: 'Arden University', level: 'UG & PG', commission: '14%' }, { university: 'Bath Spa University', level: 'Undergraduate', commission: '£1,500' }]);
  await save(dreams, jan, [{ university: 'Bath Spa University', level: 'Foundation', commission: '£1,000 + 5% bonus' }]);
  await save(adventus, other, [{ university: 'Arden University', level: 'Undergraduate', commission: '20%' }]);
  return { base, dir, owner, jan, other };
}

test('the route: Admin and the Manager only; one row per place; rates, ranges, ladders, no rate, not offered and the best', { timeout: 120000 }, async (t) => {
  const { base, owner, jan, other } = await setUp(t);
  const intakes0 = (await owner('GET', '/api/commission-structures')).json.intakes;
  const c = await owner('GET', '/api/apply-through/compare');
  assert.strictEqual(c.status, 200);
  const m = c.json;
  assert.strictEqual(m.intake, jan, 'opens on the season worked now');
  // The demo may already hold tables of its own (the agent portal's demo rates); every intake listed has a table, ours included.
  assert.ok(m.intakes.includes(jan) && m.intakes.includes(other), 'the intakes with a table');
  assert.ok(m.intakes.every((n) => intakes0.includes(n)), 'only intakes the portal knows');
  assert.deepStrictEqual(m.levels, ['Undergraduate', 'Postgraduate', 'Foundation']);
  const at = (await owner('GET', '/api/apply-through')).json;
  assert.strictEqual(m.rows.length, at.choices.length, 'every place on Apply through, one row each');
  const key = (name) => m.columns.find((x) => x.name === name).key;
  const [AD, AB, RD] = ['Adventus', 'Apply Board', 'Real Dreams Educational Consultancy'].map(key);
  assert.strictEqual(m.columns.find((x) => x.key === RD).short, 'Real Dreams');
  assert.ok(m.columns.some((x) => x.key === 'direct'), 'a Direct column for the places\' own routes');
  const row = (name) => m.rows.find((r) => r.name === name);

  const arden = row('Arden University');
  assert.strictEqual(arden.chosen, AB);
  assert.deepStrictEqual(arden.cells[AD].v[''], { t: 'range', text: '12% to 15%', parts: ['12% to 15%'], title: 'Undergraduate: 15%\nPostgraduate: 12%', best: true });
  assert.strictEqual(arden.cells[AB].v[''].text, '14%');
  assert.ok(!arden.cells[AB].v[''].best);
  assert.deepStrictEqual(arden.cells[RD].v[''], { t: 'none' }, 'offered but no rate saved');
  assert.strictEqual(arden.better[''], true, 'a better rate than the star\'s exists');
  assert.strictEqual(arden.cells[AD].v.Postgraduate.text, '12%');
  assert.strictEqual(arden.cells[AB].v.Postgraduate.best, true, 'one level: 14% for every level beats 12%');
  assert.ok(!arden.better.Postgraduate, 'the star is on the best Postgraduate rate');
  assert.strictEqual(arden.levels, 2);

  const bath = row('Bath Spa University');
  assert.ok(Object.values(bath.cells).every((cell) => !cell.v[''].best), 'a percentage and a fixed amount: none marked');
  assert.deepStrictEqual(bath.cells[RD].v.Foundation, { t: 'one', shape: 'amount', text: '£1,000', fixed: true, rest: '+ 5% bonus', title: 'Foundation: £1,000 + 5% bonus', best: true }, 'the bonus is not the rate');
  assert.deepStrictEqual(bath.cells[AB].v.Undergraduate.text, '£1,500');
  assert.ok(!bath.cells[AB].v.Undergraduate.best && !bath.cells[AD].v.Undergraduate.best, 'Undergraduate: 13% and £1,500 are not compared');

  const cant = row('Canterbury Christ Church University');
  assert.strictEqual(cant.cells[AD].v[''].text, '12% to 15%', 'tiers as a range of their rates');
  assert.deepStrictEqual(cant.cells[AD].v.Undergraduate.steps, [{ who: '1-3 students', rate: '12%' }, { who: '4+ students', rate: '15%' }]);
  assert.deepStrictEqual(cant.cells[AB].v[''], { t: 'none' });
  assert.strictEqual(cant.cells[RD], undefined, 'not offered: no cell');

  const aber = row('Aberystwyth University');
  assert.strictEqual(aber.offeredBy, 1, 'offered by one partner');
  assert.ok(m.stats.partners.find((p) => p.partner === 'Adventus').matched === 4, 'the made-up place is not matched');

  const may = await owner('GET', `/api/apply-through/compare?intake=${encodeURIComponent(other)}`);
  assert.strictEqual(may.json.intake, other);
  assert.strictEqual(may.json.rows.find((r) => r.name === 'Arden University').cells[AD].v[''].text, '20%');
  assert.strictEqual((await owner('GET', '/api/apply-through/compare?intake=Sep%20Intake%201999')).status, 400);

  for (const name of ['chief']) {
    const p = personAt(base);
    await p('POST', '/api/login', { username: name, password: PASSWORD });
    assert.strictEqual((await p('GET', '/api/apply-through/compare')).status, 200, `${name} sees it`);
  }
  for (const name of ['asha', 'bikram', 'chitwan', 'sunita']) {
    const p = personAt(base);
    assert.strictEqual((await p('POST', '/api/login', { username: name, password: PASSWORD })).status, 200);
    const r = await p('GET', '/api/apply-through/compare');
    assert.strictEqual(r.status, 403, `${name} is refused`);
    assert.ok(!/Adventus|Apply Board|%/.test(r.text), `${name} is sent no partner name or rate`);
  }
});

test('the page: search, level, filters; the star asks first, Cancel saves nothing, Yes saves with Activity and Last changed', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const { base, dir, owner } = await setUp(t);
  let browser;
  try { browser = await playwright.chromium.launch(); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1, baseURL: base });
  assert.strictEqual((await ctx.request.post(base + '/api/login', { data: { username: 'owner', password: PASSWORD } })).status(), 200);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/apply-through');
  await page.locator('.atc-star').first().waitFor();
  const rows = () => page.locator('#rows tr[data-id]');
  const total = await rows().count();
  assert.ok(total > 50, 'every university, one row each');
  assert.strictEqual(await page.locator('#atcAll').innerText(), String(total));

  await page.fill('#atcFind', 'arden univ');
  assert.strictEqual(await rows().count(), 1, 'every word must match');
  await page.fill('#atcFind', 'arden york');
  assert.strictEqual(await rows().count(), 0);
  await page.fill('#atcFind', '');

  const arden = page.locator('#rows tr[data-id="arden-university"]');
  assert.match(await arden.innerText(), /12% to 15%\s*Best/);
  assert.match(await arden.innerText(), /No rate saved/);
  await page.selectOption('#atcLevel', 'Undergraduate');
  assert.match(await page.locator('#rows tr[data-id="canterbury-christ-church-university"]').innerText(), /1-3 students\s*12%\s*4\+ students\s*15%/, 'one level: the tier ladder');
  await page.selectOption('#atcLevel', '');

  await page.click('button[data-show="better"]');
  const better = await rows().evaluateAll((trs) => trs.map((tr) => tr.dataset.id));
  assert.ok(better.includes('arden-university') && !better.includes('aberystwyth-university'));
  await page.click('button[data-show="one"]');
  assert.ok((await rows().evaluateAll((trs) => trs.map((tr) => tr.dataset.id))).includes('aberystwyth-university'));
  await page.click('button[data-show="all"]');

  const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'apply-through.json'), 'utf8')).entries.find((e) => e.id === 'arden-university');
  const before = stored();
  await arden.getByRole('button', { name: 'Apply through Adventus', exact: true }).click();
  const ask = page.locator('dialog.ui-dialog[open]');
  await ask.waitFor();
  assert.match(await ask.innerText(), /Apply to Arden University through Adventus instead of Apply Board\?/);
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await wait(300);
  assert.deepStrictEqual(stored(), before, 'Cancel saves nothing');
  assert.strictEqual(await arden.locator('.atc-star[aria-pressed="true"]').getAttribute('aria-label'), 'Apply through Apply Board (chosen)');

  await arden.getByRole('button', { name: 'Apply through Adventus', exact: true }).click();
  await ask.getByRole('button', { name: 'Yes, change' }).click();
  await page.locator('#msg', { hasText: 'Saved: Arden University is applied through Adventus.' }).waitFor();
  const after = stored();
  assert.strictEqual(after.partner, 'Adventus');
  assert.match(after.changedBy, /^owner Demo/, 'Last changed: who');
  assert.strictEqual(await arden.locator('.atc-star[aria-pressed="true"]').getAttribute('aria-label'), 'Apply through Adventus (chosen)');
  assert.ok(await arden.locator('td.is-chosen.is-best').count() === 1, 'the star is now on the best');
  const act = (await owner('GET', '/api/activity?limit=20&offset=0')).text;
  assert.match(act, /Arden University: apply through Adventus \(was Apply Board\)/, 'the same Activity line as before');
  const spill = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(spill <= 0, 'nothing spills sideways');
  assert.deepStrictEqual(errors, []);
  await ctx.close();
});
