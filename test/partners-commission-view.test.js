// The owner (11 Dec 2026): "I want the Partners section to be improved and have a good professional front end ... and how it shows the
// commission structure." The saved commission table of an intake, in a partner's side panel (answer 42's layout, answer 75's details):
//   - a rate drawn by what it is: a percentage plain ("15%"), a fixed amount marked "fixed" ("£1,500"), tiers as a small ladder
//     ("1-6 students 18%", "7+ students 20%"), anything else as written; the commission as written is always kept in .cs-com-text;
//   - the units and the range at a glance ("Rates 10% to 22% · Fixed £1,500 to £3,000 · 3 tiered by students");
//   - a note written on most rates said once above the table ("On every rate ...");
//   - a search in which each word must match ("northfield pg"), a level choice, and the grouping By university or By level;
//   - the tools, the column names and the university's band staying in sight while a long table scrolls (sticky), the panel never
//     jumping when its search takes the focus, and nothing spilling sideways at 1366, 910 and 2040 wide.
// Display only: nothing stored changes. Every name, rate and note here is made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const CP = require('../student-details/commission-parse');

const PASSWORD = 'Demo-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser part skips itself */ }
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function viewHelpers() {
  const before = global.window;
  global.window = {};
  try {
    delete require.cache[require.resolve('../student-details/commission-structure-page.js')];
    require('../student-details/commission-structure-page.js');
    return global.window.CommissionStructure.view;
  } finally { if (before === undefined) delete global.window; else global.window = before; }
}
const rate = (commission, level = '') => ({ commission, level, ...CP.readCommission(commission) });

test('a rate is read for the eye: percent, fixed amount, a ladder of tiers, or as written', () => {
  const V = viewHelpers();
  assert.deepStrictEqual(V.rateView(rate('15%')), { kind: 'percent', main: '15%', rest: '' });
  assert.deepStrictEqual(V.rateView(rate('£1,500')), { kind: 'amount', main: '£1,500', rest: '' });
  assert.deepStrictEqual(V.rateView(rate('12% + £500 bonus')), { kind: 'percent', main: '12%', rest: '+ £500 bonus' }, 'the bonus stays under the rate');
  assert.deepStrictEqual(V.rateView(rate('USD 1,000')), { kind: 'amount', main: '$1,000', rest: '' }, 'the currency is shown');
  assert.deepStrictEqual(V.rateView(rate('1-6 students: 18%; 7+ students: 20%')).steps, [{ who: '1-6 students', rate: '18%' }, { who: '7+ students', rate: '20%' }]);
  assert.deepStrictEqual(V.rateView(rate('1st to 5th student: 10%; 6th student onwards: 12%')).steps.map((s) => s.who), ['1-5 students', '6+ students']);
  assert.deepStrictEqual(V.rateView(rate('10 to 20 students: 12%, 21 students and above: 14%')).steps.map((s) => `${s.who} ${s.rate}`), ['10-20 students 12%', '21+ students 14%']);
  const lead = V.rateView(rate('For the made-up intake: 1-3 students: 12% 4+ students: 15% (from the 1st student)'));
  assert.strictEqual(lead.kind, 'ladder');
  assert.match(lead.rest, /from the 1st student/, 'what the ladder does not cover stays, in grey');
  assert.deepStrictEqual(V.rateView(rate('20% from the 7th student')), { kind: 'text' }, 'one figure with words: as written');
});

test('levels by family, the glance line and the notes written on most rates', () => {
  const V = viewHelpers();
  assert.deepStrictEqual(V.familiesOf('Foundation / Year One / Pre-Masters'), ['Foundation', 'Year One', 'Pre-Masters']);
  assert.deepStrictEqual(V.familiesOf('MRes'), ['Postgraduate']);
  assert.deepStrictEqual(V.familiesOf('Pathway UG'), ['Undergraduate']);
  assert.deepStrictEqual(V.familiesOf('Pre-Masters'), ['Pre-Masters'], 'Pre-Masters is not Postgraduate');
  assert.deepStrictEqual(V.familiesOf(''), ['All']);
  assert.deepStrictEqual(V.familiesOf('UG & PG'), ['All']);
  assert.deepStrictEqual(V.familiesOf('Nursing'), ['Other']);
  const rows = [rate('10%'), rate('22%'), rate('£1,500'), rate('£3,000'), rate('1-5 students: 12%; 6+ students: 15%')];
  assert.deepStrictEqual(V.glanceWords(rows), ['Rates 10% to 22%', 'Fixed £1,500 to £3,000', '1 tiered by students']);
  const noted = Array.from({ length: 10 }, (x, i) => ({ notes: i < 8 ? `From the made-up portal; note ${i}` : '' }));
  assert.deepStrictEqual(V.commonNotes(noted), [], 'on 8 of 10 rates: kept on its rows (review 8)');
  assert.deepStrictEqual(V.commonNotes(noted.map((r) => ({ notes: r.notes || 'From the made-up portal' }))), [{ text: 'From the made-up portal', n: 10 }]);
  assert.deepStrictEqual(V.commonNotes(noted.slice(0, 4)), [], 'a short table keeps its notes on the rows');
});

test('the code: plain words, no long dashes, styles in the canvas look', () => {
  const page = read('student-details/commission-structure-page.js');
  const css = read('scripts/chrome-commission.js');
  for (const [f, src] of [['commission-structure-page.js', page], ['chrome-commission.js', css], ['this test', read('test/partners-commission-view.test.js')]]) {
    assert.doesNotMatch(src, /[\u2013\u2014]/, `${f}: no long dashes`);
  }
  assert.match(page, /'Search a university or level'/);
  assert.match(page, /'By university'/);
  assert.match(page, /'By level'/);
  assert.match(css, /\.cs-read thead th \{ position: sticky; top: var\(--cs-top, 0px\)/, 'the column names stay on top');
  assert.match(css, /tbody\.cs-group\.is-current tr\.cs-group-head th \{ position: sticky; top: calc\(var\(--cs-top, 0px\) \+ var\(--cs-th, 0px\)\)/, 'and the university being read under them');
  assert.match(css, /font-variant-numeric: tabular-nums/, 'figures in tabular numbers');
  assert.match(css, /\.bp-sheet \{ overflow: clip; \}/, 'the panel clips: a focused field never scrolls it away');
  assert.match(read('shared/chrome.css'), /cs-tools-bar/, 'shared/chrome.css is built (node scripts/build-chrome.js)');
});

function demoFolder(t) {
  const root = tempDir('sr360-csview-', t);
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
  const person = (username, name, role) => ({ id: crypto.randomBytes(8).toString('hex'), username, name, email: '', role, departments: [], passwordHash: hash, mustChangePassword: false, disabled: false, createdAt: new Date().toISOString() });
  write('users.json', { users: [person('owner', 'Owner Demo', 'admin'), person('chief', 'Chief Demo', 'manager')] });
  return { students, root };
}

// 90 made-up rates over 30 made-up universities: percentages, fixed amounts and tiers; the same portal note on every rate.
function madeUpRows() {
  const levels = ['Undergraduate', 'Postgraduate', 'Foundation'];
  const rows = [];
  for (let u = 0; u < 30; u += 1) {
    const name = u === 7 ? 'Northfield Made-up University' : `Madeup University ${String(u + 1).padStart(2, '0')}`;
    levels.forEach((level, k) => {
      const i = u * 3 + k;
      const commission = i % 3 === 0 ? `${10 + (i % 9)}%` : i % 3 === 1 ? `£${(1500 + (i % 4) * 500).toLocaleString('en-GB')}` : '1-5 students: 12%; 6+ students: 15%';
      rows.push({ university: name, level, commission, notes: `From the made-up portal${i % 5 === 0 ? '; Paid after the census date' : ''}` });
    });
  }
  return rows;
}

test('in the browser, as Admin at 1366 x 768 (and 910 and 2040 wide): the commission table reads, searches, filters, groups and stays in sight',
  { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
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
    let browser;
    try { browser = await playwright.chromium.launch(); } catch (e) { t.skip('no Chromium browser available'); return; }
    t.after(() => browser.close());
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
    assert.strictEqual((await ctx.request.post(base + '/api/login', { data: { username: 'owner', password: PASSWORD } })).status(), 200);
    const list = await (await ctx.request.get(base + '/api/b2b')).json();
    const partner = (Array.isArray(list) ? list : list.partners || list.universities || []).find((p) => p.name === 'Adventus');
    assert.ok(partner, 'the demo has Adventus');
    const intakes = (await (await ctx.request.get(base + '/api/commission-structures')).json()).intakes;
    const intake = intakes[intakes.length - 1];
    const saved = await ctx.request.post(`${base}/api/b2b/${partner.id}/commission-structure`, { data: { intake, fileId: '', rows: madeUpRows() } });
    assert.strictEqual(saved.status(), 200, await saved.text());
    const before = fs.readFileSync(path.join(students, 'b2b-partners.json'), 'utf8');

    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base + '/b2b-partners');
    await p.locator('.bp-row-name', { hasText: 'Adventus' }).first().click();
    await p.locator('#pa-tab-commission').click(); // answer 87: the partner's own page, its Commission tab, the table full width
    await p.waitForSelector('.bp-sheet .cs-read');
    const sheet = '.bp-sheet';
    if (await p.locator(`${sheet} .cs-switch-btn`, { hasText: intake }).count()) await p.locator(`${sheet} .cs-switch-btn`, { hasText: intake }).click();
    await p.waitForFunction(() => /90 rates/.test(document.querySelector('.bp-sheet .cs-saved .cs-meta').textContent));

    // Units and figures.
    assert.deepStrictEqual(await p.locator(`${sheet} .cs-glance-part`).allTextContents(), ['Rates 10% to 16%', 'Fixed £1,500 to £3,000', '30 tiered by students']);
    assert.match(await p.locator(`${sheet} .cs-common`).textContent(), /On every rate\s*From the made-up portal/, 'the portal note said once');
    assert.strictEqual(await p.locator(`${sheet} .cs-read .cs-n`, { hasText: 'From the made-up portal' }).count(), 0, 'and not on every row');
    assert.ok(await p.locator(`${sheet} .cs-read .cs-n`, { hasText: 'Paid after the census date' }).count() > 0, 'a row keeps its own note');
    const first = p.locator(`${sheet} .cs-read tbody.cs-group`).first();
    assert.strictEqual(await first.locator('.cs-val').first().textContent(), '10%');
    assert.strictEqual(await first.locator('td.cs-c').first().evaluate((e) => getComputedStyle(e).textAlign), 'right', 'figures right-aligned');
    assert.strictEqual(await first.locator('.cs-unit').first().textContent(), 'fixed', 'a fixed amount says so');
    assert.deepStrictEqual(await first.locator('.cs-step').allTextContents(), ['1-5 students12%', '6+ students15%'], 'tiers as a ladder');
    assert.strictEqual(await first.locator('.cs-com-text').nth(2).textContent(), '1-5 students: 12%; 6+ students: 15%', 'the commission as written is kept');

    // Search: every word must match.
    await p.locator(`${sheet} .cs-find`).fill('northfield pg');
    assert.strictEqual(await p.locator(`${sheet} .cs-read tr.cs-rate:visible`).count(), 1);
    assert.strictEqual(await p.locator(`${sheet} .cs-shown`).textContent(), '1 rate of 90 match.');
    assert.match(await p.locator(`${sheet} .cs-read tr.cs-rate:visible`).textContent(), /Postgraduate/);
    await p.locator(`${sheet} .cs-find`).fill('nowhere at all');
    assert.strictEqual(await p.locator(`${sheet} .cs-none:visible`).count(), 1, 'No rate matches.');
    await p.locator(`${sheet} .cs-find`).fill('');

    // The level, then By level.
    await p.locator(`${sheet} .cs-level-pick`).selectOption('Foundation');
    assert.strictEqual(await p.locator(`${sheet} .cs-read tr.cs-rate:visible`).count(), 30);
    assert.strictEqual(await p.locator(`${sheet} .cs-shown`).textContent(), '30 rates of 90 match.');
    await p.locator(`${sheet} .cs-level-pick`).selectOption('');
    await p.locator(`${sheet} .cs-by-pick`).selectOption('level');
    assert.deepStrictEqual(await p.locator(`${sheet} .cs-read .cs-group-head .cs-u-name`).allTextContents(), ['Undergraduate', 'Postgraduate', 'Foundation']);
    assert.strictEqual(await p.locator(`${sheet} .cs-read thead th`).first().textContent(), 'University');
    await p.locator(`${sheet} .cs-by-pick`).selectOption('university');
    assert.strictEqual(await p.locator(`${sheet} .cs-read thead th`).first().textContent(), 'Level');

    // The page does not jump when the search takes the focus; the tools, the column names and the band stay in sight on scrolling.
    // Answer 87: the partner is its own page, so the window scrolls (the side panel's body did before).
    await p.locator(`${sheet} .cs-find`).focus();
    assert.strictEqual(await p.locator(sheet).evaluate((e) => e.scrollTop), 0, 'the sheet itself never scrolls');
    await p.locator(`${sheet} .cs-show-all`).click().catch(() => {});
    const stuck = await p.evaluate(async () => {
      const table = document.querySelector('.bp-sheet .cs-read');
      window.scrollBy(0, table.getBoundingClientRect().top + 1200);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const top = 0;
      const bar = document.querySelector('.bp-sheet .cs-tools-bar').getBoundingClientRect();
      const th = table.tHead.rows[0].cells[0].getBoundingClientRect(); // the cells stick, not the row group
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const bands = [...table.querySelectorAll('tbody.cs-group:not([hidden]) tr.cs-group-head th')].map((r) => r.getBoundingClientRect()).filter((r) => r.bottom > th.bottom - 1 && r.top < th.bottom + 2);
      return { bar: Math.round(bar.top - top), gap: Math.round(th.top - bar.bottom), band: bands.length };
    });
    assert.ok(stuck.bar <= 0 && stuck.bar > -30, `the tools stay at the top (${stuck.bar})`);
    assert.ok(Math.abs(stuck.gap) <= 1, `the column names right under them (${stuck.gap})`);
    assert.strictEqual(stuck.band, 1, 'a university band under the column names');

    // Nothing spills sideways, at the laptop's width and at the zoom widths.
    for (const width of [1366, 910, 2040]) {
      await p.setViewportSize({ width, height: width === 910 ? 512 : width === 2040 ? 1146 : 768 });
      await wait(300);
      const spill = await p.evaluate(() => {
        const body = document.querySelector('.bp-sheet .bp-sheet-body');
        const wide = [...document.querySelectorAll('.bp-sheet .cs-panel *')].filter((e) => e.offsetParent && e.getBoundingClientRect().right > body.getBoundingClientRect().right + 1).length;
        return { body: body.scrollWidth > body.clientWidth + 1, page: document.documentElement.scrollWidth > document.documentElement.clientWidth, wide };
      });
      assert.deepStrictEqual(spill, { body: false, page: false, wide: 0 }, `nothing spills at ${width}`);
    }
    assert.deepStrictEqual(errors, []);
    assert.strictEqual(fs.readFileSync(path.join(students, 'b2b-partners.json'), 'utf8'), before, 'looking writes nothing');
  });
