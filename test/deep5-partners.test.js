// Deep review 5 (10 Dec 2026), Partners as Admin's and the Manager's working day (answer 72):
//   1. A Partner University showed no About at all, though its page in Universities has one: the panel now shows the first sentences
//      of that About, saying where they come from ("From its page in Universities"); the card's own About still comes first.
//   2. Its Website came from its page in Universities even when that address is not the university's (University of West London's
//      page holds a recruiter's client list); a campus run by QA ("Ulster University (QA)") had none. The university's own address
//      (university-websites.js) is used then.
//   3. The commission structure window: "4 universities are not in Universities" when two names were on four rows (each name once now),
//      and a row left with only its level once its commission was cleared was dropped on Save without a word (Save now refuses it:
//      "1 row has no commission. Nothing was saved.").
// Every name, rate and student here is made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { createPartnerProfile } = require('../student-details/partner-profile');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

const PASSWORD = 'Demo-Password-2026';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser part skips itself */ }

const page = (id, name, website, about) => ({ id, name, courseCount: 0, profile: { website, about } });
function profiles(pages) {
  const facts = { all: () => pages, list: () => pages };
  return createPartnerProfile({ facts, applyThrough: { choices: () => [] } });
}

test('a Partner University shows the About of its page in Universities when it has none of its own, and says so', () => {
  const long = 'Exampleton University was founded long ago by made-up people who wanted a place to teach and to learn together. '
    + 'It teaches many made-up courses to many students from many made-up countries, in the day and in the evening. '
    + 'Its campus has a lake, a library, a sports hall and a cafe that opens early for the students who study before work. '
    + 'A fourth sentence that should not be in a short About at all, as the About is meant to be short.';
  const pp = profiles([page('u1', 'University of West London', 'https://www.uwl.ac.uk/', long)]);
  const prof = pp.profile('direct', { name: 'University of West London', campuses: [] });
  assert.strictEqual(prof.aboutFrom, 'page');
  assert.ok(prof.about.startsWith('Exampleton University was founded'), prof.about);
  assert.ok(prof.about.length <= 360 && !/fourth sentence/.test(prof.about), 'only the first sentences');
  assert.ok(/[.!?]$/.test(prof.about), 'never cut inside a sentence');
  const own = pp.profile('direct', { name: 'University of West London', about: 'Our own words.', campuses: [] });
  assert.strictEqual(own.about, 'Our own words.');
  assert.strictEqual(own.aboutFrom, 'own');
  // A known partner's words in the code still come before the page's.
  const oieg = pp.profile('direct', { name: 'OIEG', campuses: [] });
  assert.strictEqual(oieg.aboutFrom, 'site');
  // The panel names where the words come from.
  const panel = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'partner-panel.js'), 'utf8');
  assert.match(panel, /aboutFrom === 'page' \? 'From its page in Universities\. Admin can write its own About in Edit\.'/);
});

test('a Partner University\'s Website is the university\'s own address, not another site its page in Universities holds', () => {
  const pp = profiles([
    page('u1', 'University of West London', 'https://infinitegroup.global/clients', ''),
    page('u2', 'Middlesex University', 'https://www.mdx.ac.uk/', ''),
  ]);
  assert.strictEqual(pp.profile('direct', { name: 'University of West London', campuses: [] }).website, 'https://www.uwl.ac.uk/');
  assert.strictEqual(pp.profile('direct', { name: 'Middlesex University', campuses: [] }).website, 'https://www.mdx.ac.uk/', 'its own page kept');
  assert.strictEqual(pp.profile('direct', { name: 'Ulster University (QA)', campuses: [] }).website, 'https://www.ulster.ac.uk/', 'a QA campus: the university');
  assert.strictEqual(pp.profile('direct', { name: 'OIEG', campuses: [] }).website, 'https://www.oxfordinternational.com/', 'a group: its own site, as before');
});

function demoFolder(t) {
  const root = tempDir('sr360-deep5-', t);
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

test('in the browser, as the Manager: the check window counts each university once and refuses a row with no commission',
  { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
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
    assert.strictEqual((await ctx.request.post(base + '/api/login', { data: { username: 'chief', password: PASSWORD } })).status(), 200);
    const list = await (await ctx.request.get(base + '/api/b2b')).json();
    const partner = (Array.isArray(list) ? list : list.partners || []).find((p) => p.name === 'Adventus');
    assert.ok(partner, 'the demo has Adventus');
    const rows = [
      { university: 'Madeup Polytechnic of Nowhere', level: 'Undergraduate', commission: '10%', notes: '' },
      { university: 'Madeup Polytechnic of Nowhere', level: 'Postgraduate', commission: '12%', notes: '' },
      { university: 'Imaginary Institute of Somewhere', level: 'Undergraduate', commission: '11%', notes: '' },
      { university: 'Imaginary Institute of Somewhere', level: 'Postgraduate', commission: '13%', notes: '' },
      { university: '', level: 'Postgraduate Taught', commission: '9%', notes: '' },
    ];
    const saved = await ctx.request.post(`${base}/api/b2b/${partner.id}/commission-structure`, { data: { intake: 'May Intake 2027', fileId: '', rows } });
    assert.strictEqual(saved.status(), 200, await saved.text());
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base + '/b2b-partners');
    await p.locator('.bp-row-name', { hasText: 'Adventus' }).first().click();
    await p.locator('#pa-tab-commission').click(); // answer 87: the partner's own page, its Commission tab
    await p.waitForSelector('.bp-sheet .cs-block');
    // Answer 75 (10 Dec 2026): the table reads as details, the university once with its levels; each university not in Universities is
    // marked once. Edit on one rate, its commission cleared: Save refuses it and keeps the window; nothing is saved.
    await p.waitForSelector('.bp-sheet .cs-read');
    // The demo's Adventus has tables of its own (answer 76's agent commission): choose this test's intake in the switch, when there is one.
    const sw = p.locator('.bp-sheet .cs-switch-btn', { hasText: 'May Intake 2027' });
    if (await sw.count()) { await sw.first().click(); await p.waitForSelector('.bp-sheet .cs-switch-btn.is-on:has-text("May Intake 2027")'); }
    assert.strictEqual(await p.locator('.bp-sheet .cs-read .cs-group-head .cs-mark').count(), 2, 'each university marked once');
    await p.locator('.bp-sheet .cs-row-edit').nth(4).click();
    await p.waitForSelector('dialog[open].cs-rate-dialog');
    await p.locator('dialog[open].cs-rate-dialog input').nth(2).fill('');
    await p.locator('dialog[open]').getByRole('button', { name: 'Save' }).click();
    await wait(400);
    assert.strictEqual(await p.locator('dialog[open].cs-rate-dialog').count(), 1, 'the window stays open');
    const after = await (await ctx.request.get(`${base}/api/b2b/${partner.id}`)).json();
    const entry = (after.commissionStructures || []).find((e) => e.intake === 'May Intake 2027');
    assert.strictEqual(entry.rows.length, 5, 'nothing was saved: the row is still there');
    assert.strictEqual(entry.rows[4].commission, '9%');
    await p.keyboard.press('Escape');
    // A Partner University with no About of its own: the panel shows its page's, and its Edit window shows the same words in grey.
    await p.goto(base + '/partner-universities');
    await p.locator('.bp-row-name', { hasText: 'Bangor University' }).first().click();
    await p.waitForSelector('.bp-sheet .pp-about');
    assert.strictEqual((await p.locator('.bp-sheet .pp-note').innerText()).trim(), 'From its page in Universities. Admin can write its own About in Edit.');
    const words = (await p.locator('.bp-sheet .pp-about-text').innerText()).trim();
    assert.ok(words.length > 20, words);
    // Answer 75: About has its own Edit; its window shows the same words in grey.
    await p.locator('.bp-sheet').getByRole('button', { name: 'Edit About' }).click();
    await p.waitForSelector('dialog[open].pp-part-dialog textarea');
    assert.strictEqual(await p.locator('dialog[open].pp-part-dialog textarea').getAttribute('placeholder'), words);
    assert.strictEqual(await p.locator('dialog[open].pp-part-dialog textarea').inputValue(), '', 'nothing is filled in');
    assert.deepStrictEqual(errors, []);
  });

test('Activity names an uploaded file by what it is: the commission structure PDF, the agreement, or the file', () => {
  const { fileWords } = require('../student-details/direct');
  assert.strictEqual(fileWords({ kind: 'commission' }), 'the commission structure PDF');
  assert.strictEqual(fileWords({ kind: 'agreement' }), 'the agreement');
  assert.strictEqual(fileWords({}), 'the file');
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'student-details', f), 'utf8');
  for (const f of ['server.js', 'portal-api.js']) {
    assert.doesNotMatch(read(f), /Uploaded the agreement \$\{added/, `${f}: no upload is called an agreement whatever it is`);
    assert.match(read(f), /Uploaded \$\{fileWords\(added\.agreement\)\} \$\{added\.agreement\.name\}/);
  }
});
