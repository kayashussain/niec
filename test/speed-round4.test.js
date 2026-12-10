// Speed round 4 (10 Dec 2026): round 3's idea (a page names at its top what its scripts will ask, <link rel="preload" as="fetch">, so the
// browser asks it as the page arrives) for the other main pages. Measured on live (read only) and in the demo: Today, the card, the
// Dashboard, Partners and Events ask nothing late (their first answers come inside the page, version 1.5). Still asked only after the
// scripts, on every opening: Universities' data readings line (/api/readings, every account) and a branch's own students per university
// (/api/branch-universities, a branch only: every other account is refused it), and Interview guidelines' first Word guideline
// (/api/guidelines/<id>?view=1). Checked here: where the links go, who gets which, the choice of the guideline (the page's own), and in
// the browser that each is asked once, by the page itself, with no warning, and the page draws as before.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { withEarlyFetches, fetchesFor, firstGuidelineRead } = require('../student-details/early-answers');
const { rewriteText } = require('../student-details/base-path');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser test is skipped */ }
const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const LINK = (u) => `<link rel="preload" href="${u}" as="fetch" crossorigin data-early-fetch />`;
const LINKS = /<link rel="preload" href="([^"]*)" as="fetch" crossorigin data-early-fetch \/>/g;
const linksIn = (html) => [...html.matchAll(LINKS)].map((m) => m[1]);
const PASSWORD = 'Made-Up-Password-2026';
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

test('Universities names its readings line (and a branch its own students) at the top, before every style sheet; not with ?backup=', () => {
  const page = read('student-details/universities.html');
  const html = withEarlyFetches(page, 'universities', 'intake=2027-01', ['/api/branch-universities']);
  const at = (s) => html.indexOf(s);
  for (const u of ['/api/readings', '/api/branch-universities']) {
    assert.ok(at(LINK(u)) > at('<meta charset="utf-8" />'), `${u} after the charset`);
    assert.ok(at(LINK(u)) < at('<link rel="stylesheet"'), `${u} before the first style sheet`);
  }
  assert.strictEqual(html.replace(/<link rel="preload" href="[^"]*" as="fetch" crossorigin data-early-fetch \/>\n/g, ''), page, 'nothing else changes');
  assert.deepStrictEqual(linksIn(withEarlyFetches(page, 'universities', '')), ['/api/readings'], 'every account: the readings line');
  assert.deepStrictEqual(fetchesFor('universities', 'intake=2027-01&backup=2026-12-01', ['/api/branch-universities']), [], 'an old copy asks neither');
  // The same addresses the scripts ask, asked once on every opening (not with ?backup=).
  const line = read('student-details/readings-line.js');
  assert.match(line, /if \(new URLSearchParams\(location\.search\)\.get\('backup'\)\) return;/);
  assert.match(line, /\n {2}fetch\('\/api\/readings', \{ cache: 'no-store' \}\)\.then/, 'asked at the top of readings-line.js, on every opening');
  assert.ok(page.includes('<script src="readings-line.js" defer></script>'));
  assert.match(read('student-details/universities-page.js'), /if \(!me \|\| !window\.TeamRules\.ownTeamBranch\(me\)\) return;\n\s+const r = await fetch\('\/api\/branch-universities', \{ cache: 'no-store' \}\);/);
  assert.match(read('student-details/server.js'), /const early = \(page\) => \(page === 'universities' && ownTeamBranch\(req\.user\) \? \['\/api\/branch-universities'\] : \[\]\);/, 'a branch only');
  // Other pages: nothing new.
  for (const p of ['today', 'card', 'dashboard', 'page', 'university', 'my-dashboard']) assert.deepStrictEqual(fetchesFor(p, ''), [], p);
});

test('Interview guidelines: the Word guideline the page opens first, chosen as the page chooses it', () => {
  const file = (id, university, kind, type) => ({ id, university, kind, type, title: id, name: id, size: 1, by: 'x', at: '' });
  const kinds = ['Credibility interview guidelines', 'UKVI interview guidelines', 'Interview questions', 'Other'];
  const data = (files) => JSON.stringify({ canUpload: true, kinds, universities: [{ name: 'Aston University' }, { name: 'Bangor University' }, { name: 'Coventry University' }], files });
  const A = 'aaaaaaaaaaaa'; const B = 'bbbbbbbbbbbb'; const C = 'cccccccccccc';
  // The first University of the list with a file; its first file in the order of the kinds.
  assert.strictEqual(firstGuidelineRead(data([file(A, 'bangor university', 'Interview questions', 'DOCX'), file(B, 'Bangor University', 'UKVI interview guidelines', 'DOCX')]), ''), `/api/guidelines/${B}?view=1`);
  assert.strictEqual(firstGuidelineRead(data([file(A, 'Coventry University', 'Other', 'DOC')]), ''), `/api/guidelines/${A}?view=1`, 'an old .doc is asked too');
  // A PDF or a picture is not asked by a script.
  assert.strictEqual(firstGuidelineRead(data([file(A, 'Bangor University', 'Credibility interview guidelines', 'PDF'), file(B, 'Bangor University', 'Other', 'DOCX')]), ''), null);
  assert.strictEqual(firstGuidelineRead(data([file(A, 'Bangor University', 'Credibility interview guidelines', 'PNG')]), ''), null);
  // A link from a task on Today names the University; one with no file opens no reader.
  const two = data([file(A, 'Aston University', 'Other', 'DOCX'), file(C, 'Coventry University', 'Other', 'DOCX')]);
  assert.strictEqual(firstGuidelineRead(two, 'university=%20coventry%20university'), `/api/guidelines/${C}?view=1`);
  assert.strictEqual(firstGuidelineRead(two, 'university=Bangor%20University'), null, 'the University named has no file');
  assert.strictEqual(firstGuidelineRead(two, 'university=Nowhere'), `/api/guidelines/${A}?view=1`, 'a name not in the list: the first with a file');
  assert.strictEqual(firstGuidelineRead(data([]), ''), null);
  assert.strictEqual(firstGuidelineRead(null, ''), null);
  assert.strictEqual(firstGuidelineRead('{ broken', ''), null);
  // The page's own choice, as copied (interview-guidelines-page.js).
  const ig = read('student-details/interview-guidelines-page.js');
  assert.ok(ig.includes("if (!chosen && asked) chosen = (data.universities.find((u) => u.name.toLowerCase() === asked) || {}).name || '';"));
  assert.ok(ig.includes("if (!chosen) chosen = (data.universities.find((u) => filesOf(u.name).length) || {}).name || '';"));
  assert.ok(ig.includes('const ordered = [...data.kinds.flatMap((kind) => files.filter((f) => f.kind === kind)), ...files.filter((f) => !data.kinds.includes(f.kind))];'));
  assert.ok(ig.includes("const src = `/api/guidelines/${f.id}?view=1`;") && ig.includes("} else if (type === 'DOC' || type === 'DOCX') {"));
  // Moved under the folder on live.
  assert.ok(rewriteText(LINK(`/api/guidelines/${A}?view=1`), '/niec', 'html').includes(`href="/niec/api/guidelines/${A}?view=1"`));
});

// A small real .docx (stored zip of the one part the reader needs).
function wordFile() {
  const xml = `<?xml version="1.0"?><w:document><w:body>${Array.from({ length: 20 }, (_, i) => `<w:p><w:r><w:t>Question ${i + 1}: why this course?</w:t></w:r></w:p>`).join('')}</w:body></w:document>`;
  const n = Buffer.from('word/document.xml'); const data = Buffer.from(xml);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
  const head = Buffer.alloc(46); head.writeUInt32LE(0x02014b50, 0); head.writeUInt32LE(data.length, 20); head.writeUInt32LE(data.length, 24); head.writeUInt16LE(n.length, 28);
  const dir = Buffer.concat([head, n]);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(30 + n.length + data.length, 16);
  return Buffer.concat([local, n, data, dir, end]);
}

async function demoServer(t) {
  const root = tempDir('niec-speed4-', t);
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
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']), person('chitwan', 'staff', ['chitwan'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  const client = async (username) => {
    let cookie = '';
    const call = async (method, url, body, raw) => {
      const res = await fetch(base + url, { method, redirect: 'manual', headers: { ...(raw ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* a page */ }
      return { status: res.status, json, text };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in: ${r.text}`);
    call.cookie = () => cookie;
    return call;
  };
  return { base, client };
}

test('who is sent which: each named answer is one this account is given (200), never one it is refused; then in the browser', { timeout: 300000 }, async (t) => {
  const { base, client } = await demoServer(t);
  const owner = await client('owner');
  const people = { owner, asha: await client('asha'), bikram: await client('bikram'), chitwan: await client('chitwan') };
  const unis = (await owner('GET', '/api/guidelines')).json.universities;
  const [first, second] = [unis[2].name, unis[5].name];
  const up = async (university, name, bytes) => {
    const q = new URLSearchParams({ university, kind: 'Credibility interview guidelines', source: 'From the University', title: 'Guide', name });
    const r = await owner('POST', `/api/guidelines?${q}`, bytes, true);
    assert.strictEqual(r.status, 200, r.text);
    return r.json.file.id;
  };
  // Nothing uploaded yet: no guideline is named.
  assert.deepStrictEqual(linksIn((await owner('GET', '/interview-guidelines')).text), []);
  const pdfId = await up(second, 'g.pdf', Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(100, 32)]));
  assert.deepStrictEqual(linksIn((await owner('GET', '/interview-guidelines')).text), [], 'a PDF opens in a frame: not named');
  const wordId = await up(first, 'g.docx', wordFile());
  for (const [who, call] of Object.entries(people)) {
    const uni = linksIn((await call('GET', '/universities?intake=2027-01')).text);
    assert.deepStrictEqual(uni, who === 'chitwan' ? ['/api/readings', '/api/branch-universities'] : ['/api/readings'], `${who}: Universities`);
    assert.deepStrictEqual(linksIn((await call('GET', '/universities?intake=2027-01&backup=2026-12-01')).text), [], `${who}: an old copy`);
    const ig = (await call('GET', '/interview-guidelines')).text;
    assert.deepStrictEqual(linksIn(ig), [`/api/guidelines/${wordId}?view=1`], `${who}: Interview guidelines`);
    for (const u of [...uni, ...linksIn(ig)]) assert.strictEqual((await call('GET', u)).status, 200, `${who} is given ${u}`);
    for (const p of ['/today', '/students']) assert.deepStrictEqual(linksIn((await call('GET', p)).text).filter((u) => !/^\/api\/(data|event-tags)$/.test(u)), [], `${who}: nothing new on ${p}`);
  }
  assert.strictEqual((await people.asha('GET', '/api/branch-universities')).status, 403, 'refused to any other account, so never named for it');
  assert.deepStrictEqual(linksIn((await owner('GET', `/interview-guidelines?university=${encodeURIComponent(second)}`)).text), [], 'a link to the University with the PDF');
  assert.ok(pdfId);

  if (!playwright) { t.skip('Playwright is not installed'); return; }
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const open = async (who, address, ready, watch) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
    await ctx.addCookies([{ name: people[who].cookie().split('=')[0], value: people[who].cookie().split('=').slice(1).join('='), url: base }]);
    const page = await ctx.newPage();
    const notes = []; const errors = []; const asked = [];
    page.on('console', (m) => { if (/preload/i.test(m.text())) notes.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    cdp.on('Network.requestWillBeSent', (e) => { const u = new URL(e.request.url); if (e.request.method === 'GET' && watch.test(u.pathname)) asked.push([u.pathname, e.initiator && e.initiator.type]); });
    await page.goto(address);
    await page.locator(ready).first().waitFor({ timeout: 30000 });
    await wait(3500); // Chrome warns about a preload not used within a few seconds
    await ctx.close();
    return { asked: asked.sort(), notes, errors };
  };
  const ig = await open('owner', '/interview-guidelines', '.ig-page-sheet', /^\/api\/guidelines\/[a-f0-9]{12}$/);
  assert.deepStrictEqual(ig, { asked: [[`/api/guidelines/${wordId}`, 'parser']], notes: [], errors: [] }, 'the Word guideline: asked once, by the page, read on screen');
  const branch = await open('chitwan', '/universities?intake=2027-01', '.us-tags', /^\/api\/(readings|branch-universities)$/);
  assert.deepStrictEqual(branch, { asked: [['/api/branch-universities', 'parser'], ['/api/readings', 'parser']], notes: [], errors: [] }, 'a branch: each asked once, no warning');
  const admin = await open('owner', '/universities?intake=2027-01', '.us-tags', /^\/api\/(readings|branch-universities)$/);
  assert.deepStrictEqual(admin, { asked: [['/api/readings', 'parser']], notes: [], errors: [] }, 'Admin: the readings line once, no branch list');
});
