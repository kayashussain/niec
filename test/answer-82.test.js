// The owner's answer 82 (10 Dec 2026, CLAUDE.md):
//   1. Impossible visa data is listed under "Details to check" (the card, Admin's Today, a branch's Missing details), never changed:
//      a Visa Received Date on a student at Withdrawn, Visa Rejected, Hold, Defer or Inquiry, or both a received and a refused day.
//   2. The Application Team's Today tile "Applied" reads "Waiting for an answer"; its Dashboard keeps "Applied".
//   3. Universities counts "109 universities", not "109 places".
//   4. Interview guidelines writes "university" in small letters mid-sentence.
//   5. The suggested intake tile shows its green focus ring only when reached with the keyboard.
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
const { freePort } = require('./helpers/free-port');
const IntakeWindow = require('../student-details/intake-window');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PASSWORD = 'Made-Up-Password-2026';
const S = 'APPLICATION STATUS';
const VISA_FLAG = /Visa received, but the student is|Both a visa received and a visa refused date/;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const [NOW] = IntakeWindow.readParts().map((p) => p.label);

test('the words: Waiting for an answer, universities counted, university in small letters', () => {
  const api = read('student-details/portal-api.js');
  assert.match(api, /application: \{[^\n]*tiles: \['toSubmit', 'waitingOffer', 'applied'\], labels: \{ applied: 'Waiting for an answer' \} \}/, 'the Application Team\'s tile');
  assert.match(api, /label: \(space\.labels \|\| \{\}\)\[k\] \|\| TILE_LABEL\[k\]/);
  assert.match(api, /submitted: \['Applied', 'In this intake'\]/, 'its Dashboard keeps Applied for the whole intake');
  const uni = read('student-details/universities-page.js');
  assert.doesNotMatch(uni, /'place' : 'places'|'places accept'/, 'no count says places');
  assert.match(uni, /el\('span', 'us-total', `\$\{rows\.length\} \$\{rows\.length === 1 \? 'university' : 'universities'\}`\)/);
  assert.match(uni, /el\('span', 'us-modal-n', `\$\{n\} \$\{n === 1 \? 'university' : 'universities'\}`\)/);
  const ig = read('student-details/interview-guidelines-page.js');
  const code = ig.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  for (const w of ['Search a university', 'Choose a university', 'No university has a guideline yet.', 'No university has that name.', 'for this university', "Each university's"]) assert.ok(code.includes(w), w);
  assert.doesNotMatch(code, /'[^']*[a-z ]University[^']*'|"[^"]*[a-z ]University[^"]*"/, 'no capital University mid-sentence in the page\'s words');
  assert.match(read('student-details/mock-guidelines.js'), /'Choose the university first\.'/);
});

test('the focus ring of the intake tiles: keyboard only, never for the focus the page gives on opening', () => {
  const css = read('student-details/universities-green.css');
  const I6 = '#uvBody'.repeat(6);
  assert.ok(css.includes(`${I6} .ic-tile:focus, ${I6} .ic-tile[data-quiet]:focus-visible { outline: none !important; box-shadow: none !important; }`), 'no ring on a mouse focus or the opening focus');
  assert.ok(css.includes(`${I6} .ic-tile:focus-visible:not([data-quiet]) { outline: 2px solid var(--uv-green) !important; outline-offset: 2px !important;`), 'the green ring from the keyboard, the suggested tile too');
  assert.doesNotMatch(css, /\.ic-tile\.is-pick:focus-visible \{ outline: none/, 'the suggested tile is no longer kept without a ring');
  const ic = read('student-details/intake-choice.js');
  assert.match(ic, /first\.dataset\.quiet = '1';/);
  assert.match(ic, /first\.addEventListener\('keydown', loud\);\s+first\.addEventListener\('blur', loud\);/);
});

// The demo, its newest sheet named as the season worked now, with three students whose visa data cannot be true and one good visa.
async function demoServer(t) {
  const root = tempDir('niec-answer-82-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  sheet.name = NOW;
  const rows = sheet.rows;
  // Good data first: the demo as it is has no such student.
  const visaDays = { 'APPLICATION SUBMISSION DATE': '2026-08-01', 'OFFER RECEIVED DATE': '2026-08-20', 'PAYMENT DATE': '2026-09-10', 'CAS REQUESTED DATE': '2026-09-20', 'CAS RECEIVED DATE': '2026-10-01', 'VISA LODGE DATE': '2026-10-10', 'VISA RECEIVED DATE': '2026-11-01', 'VISA REFUSED DATE': '' };
  const pick = (fn, taken) => rows.find((r) => fn(r) && !taken.includes(r));
  const taken = [];
  const branchRow = pick((r) => r['STUDENT SOURCE'] === 'Chitwan Branch', taken); taken.push(branchRow);
  Object.assign(branchRow, visaDays, { [S]: 'Withdrawn' });
  const rejected = pick((r) => r['STUDENT SOURCE'] !== 'Chitwan Branch' && r[S] === 'Application Stage', taken); taken.push(rejected);
  Object.assign(rejected, visaDays, { [S]: 'Visa Rejected' });
  const both = pick((r) => r['STUDENT SOURCE'] !== 'Chitwan Branch' && r[S] === 'Application Stage', taken); taken.push(both);
  Object.assign(both, visaDays, { [S]: 'Visa Issued', 'VISA REFUSED DATE': '2026-11-05' });
  const inquiry = pick((r) => r['STUDENT SOURCE'] !== 'Chitwan Branch' && r[S] === 'Inquiry', taken); taken.push(inquiry);
  Object.assign(inquiry, visaDays, { [S]: 'Inquiry' });
  const good = pick((r) => r['STUDENT SOURCE'] !== 'Chitwan Branch' && r[S] === 'Application Stage', taken); taken.push(good);
  Object.assign(good, visaDays, { [S]: 'Visa Issued' });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('chitwan', 'staff', ['chitwan'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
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
  return { base, dir, branchRow, rejected, both, inquiry, good, client };
}

test('impossible visa data is listed under Details to check (card, Admin\'s Today, a branch\'s Missing details), nothing changed; none on good data', async (t) => {
  const { dir, branchRow, rejected, both, inquiry, good, client } = await demoServer(t);
  const owner = await client('owner');
  const chief = await client('chief');
  const asha = await client('asha');
  const chitwan = await client('chitwan');
  const before = fs.readFileSync(path.join(dir, 'data.json'), 'utf8');

  // The card's Details to check, for Admin.
  const checks = async (call, row) => ((await call('GET', `/api/cards/${encodeURIComponent(row._id)}`)).json.checks || []);
  const flags = async (call, row) => (await checks(call, row)).filter((c) => VISA_FLAG.test(c.text)).map((c) => c.text);
  assert.deepStrictEqual(await flags(owner, branchRow), ['Visa received, but the student is Withdrawn: check the stage or the date.']);
  assert.deepStrictEqual(await flags(owner, rejected), ['Visa received, but the student is Visa Rejected: check the stage or the date.']);
  assert.deepStrictEqual(await flags(owner, inquiry), ['Visa received, but the student is Inquiry: check the stage or the date.']);
  assert.deepStrictEqual(await flags(owner, both), ['Both a visa received and a visa refused date: check which is right.']);
  assert.deepStrictEqual(await flags(owner, good), [], 'a visa received at Visa Issued with no refusal is good data');
  assert.deepStrictEqual(await flags(chief, rejected), ['Visa received, but the student is Visa Rejected: check the stage or the date.'], 'the Manager too');

  // Admin's Today: the work list "Details to check" names each, and nobody else.
  const work = (await owner('GET', '/api/today')).json.work.find((w) => w.key === 'check');
  const flagged = work.students.filter((x) => VISA_FLAG.test(x.detail)).map((x) => x.id).sort();
  assert.deepStrictEqual(flagged, [branchRow._id, rejected._id, both._id, inquiry._id].sort(), 'the four students only: the rest of the demo is good data');
  assert.match(work.students.find((x) => x.id === both._id).detail, /Both a visa received and a visa refused date: check which is right\./);

  // The branch's own student, on its Missing details and its card.
  const miss = (await chitwan('GET', '/api/today')).json.missing || [];
  const line = miss.find((m) => m.id === branchRow._id);
  assert.ok(line && line.lines.some((l) => l.text === 'Visa received, but the student is Withdrawn: check the stage or the date.'), 'on the branch\'s Missing details');
  assert.ok(!miss.some((m) => m.id !== branchRow._id && m.lines.some((l) => VISA_FLAG.test(l.text))), 'only its own student');
  assert.deepStrictEqual(await flags(chitwan, branchRow), ['Visa received, but the student is Withdrawn: check the stage or the date.']);

  // A team without the Visa tab is not told (the check speaks of the visa).
  const ashaToday = (await asha('GET', '/api/today')).json;
  assert.ok(!JSON.stringify(ashaToday).match(VISA_FLAG), 'the Application Team is not sent visa checks');
  assert.strictEqual(ashaToday.tiles.find((x) => x.key === 'applied').label, 'Waiting for an answer', 'the Application Team\'s tile');
  assert.strictEqual((await owner('GET', '/api/today')).json.tiles.find((x) => x.key === 'applied').label, 'Applied', 'Admin\'s tile keeps Applied');

  // Nothing is changed by itself.
  assert.strictEqual(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), before, 'the data stay as they were');

  // "It is correct" takes the line off, as every check.
  const key = (await checks(owner, both)).find((c) => VISA_FLAG.test(c.text)).key;
  assert.match(key, /^visa-both:2026-11-01:2026-11-05$/);
  const ok = await owner('POST', `/api/cards/${encodeURIComponent(both._id)}/checks`, { key });
  assert.strictEqual(ok.status, 200, ok.text);
  assert.deepStrictEqual(await flags(owner, both), [], 'checked and correct: off the list');
});

test('in the browser: the suggested intake tile has no ring when the page opens or on a mouse press, the green ring from the keyboard', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const { base } = await demoServer(t);
  const browser = await playwright.chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  await page.goto(base + '/login');
  await page.fill('input[name=username], #username', 'owner');
  await page.fill('input[type=password]', PASSWORD);
  await Promise.all([page.waitForNavigation(), page.keyboard.press('Enter')]);
  await page.goto(base + '/universities');
  await page.waitForSelector('.ic-ask .ic-tile.is-pick');
  await page.waitForTimeout(300);
  const ring = (sel) => page.$eval(sel, (b) => { const s = getComputedStyle(b); return { focused: document.activeElement === b, style: s.outlineStyle, width: s.outlineWidth, color: s.outlineColor }; });
  const opened = await ring('.ic-tile.is-pick');
  assert.ok(opened.focused, 'the suggested tile has the keyboard');
  assert.strictEqual(opened.style, 'none', 'no ring when the page opens');
  // From the keyboard: away and back.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  const keyed = await ring('.ic-tile.is-pick');
  assert.ok(keyed.focused);
  assert.strictEqual(keyed.style, 'solid', 'the ring from the keyboard');
  assert.ok(parseFloat(keyed.width) > 1, 'as wide as the page\'s other green rings (2px, drawn at the page zoom)');
  assert.strictEqual(keyed.color, 'rgb(22, 101, 52)', 'the page\'s green (--uv-green)');
  await page.screenshot({ path: path.join(tempDir('niec-answer-82-shot-', t), 'ring.png') });
  // The mouse: pressed (not let go, which would choose the intake) on another tile: no ring.
  const other = page.locator('.ic-tile:not(.is-pick)').first();
  const box = await other.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const pressed = await ring('.ic-tile:not(.is-pick)');
  assert.ok(pressed.focused, 'the pressed tile has the focus');
  assert.strictEqual(pressed.style, 'none', 'no ring on a mouse press');
});
