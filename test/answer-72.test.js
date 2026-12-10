// The owner's answer 72, part 1 (10 Dec 2026, CLAUDE.md):
//   1. Partners is for Admin and the Manager only: no team (the Application Team included) has a Partners menu entry, page or partner
//      list API. The Application Team keeps what the student card needs (its University partner box: /api/partner-choices,
//      /api/application-partners) and Apply now on a university's page.
//   2. Each partner (B2B partners and Partner Universities) shows its logo, Website, About (the card's own, else the words kept in the
//      code from the partner's own website), How to submit, Campuses (a B2B partner's offices) and Current intakes, each university
//      opening its page in Universities at that intake.
//   3. Agreements: Upload agreement (PDF, 10 MB) on every partner, each kept with its upload day (and the day it is valid from), newest
//      first, View and Download; a B2B commission PDF is never listed as an agreement.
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
const { partnerAccess, applyNow } = require('../student-details/partner-access');
const Brands = require('../student-details/partner-brands');
const { isAgreement, agreementsOf } = require('../student-details/partner-profile');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

async function demoServer(t) {
  const root = tempDir('niec-answer-72-', t);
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
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan'])] });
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
    const call = async (method, url, body, raw) => {
      const headers = { ...(cookie ? { cookie } : {}), 'content-type': raw ? 'application/octet-stream' : 'application/json' };
      const res = await fetch(base + url, { method, redirect: 'manual', headers, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text, location: res.headers.get('location'), type: res.headers.get('content-type'), disposition: res.headers.get('content-disposition') };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in: ${r.text}`);
    return call;
  };
  return { client };
}

test('answer 72: Partners is for Admin and the Manager only; the Application Team keeps Apply now', () => {
  const closed = { direct: null, b2b: null, agents: null, applyThrough: null };
  const staff = (...departments) => ({ role: 'staff', departments });
  for (const d of ['application', 'mock', 'followup', 'chitwan', 'palpa']) assert.deepStrictEqual(partnerAccess(staff(d)), closed, d);
  assert.deepStrictEqual(partnerAccess({ ...staff('mock', 'application'), taskTeam: 'application' }), closed, 'in the Application Team and the Mock Team');
  for (const role of ['admin', 'manager']) assert.deepStrictEqual(partnerAccess({ role }), { direct: 'full', b2b: 'full', agents: 'full', applyThrough: 'full' }, role);
  // Apply now on a university's page (one university, not a list): Admin, the Manager and those who see the University Partner.
  assert.strictEqual(applyNow(staff('application')), true);
  for (const d of ['mock', 'followup', 'chitwan']) assert.strictEqual(applyNow(staff(d)), false, d);
  // No Partners entry in any team's menu (shared/header.js): only Admin's and the Manager's own menus name /partners.
  const header = read('shared/header.js');
  assert.doesNotMatch(header, /before\.push\(\['partners'/, 'no team is given the Partners entry');
  assert.strictEqual((header.match(/\['partners', '\/partners', 'Partners'\]/g) || []).length, 2, 'Admin\'s and the Manager\'s menus only');
});

test('answer 72: the known partners\' logo, website and About are kept in one module', () => {
  const names = ['Real Dreams Educational Consultancy', 'Adventus', 'The Official Representative', 'Apply Board', 'Applyboard', 'NISSUS International Education Foundation', 'Nissus International Education Foundation', 'Awarded International Education', 'Oxford International Education Group', 'OIEG', 'Navitas'];
  for (const n of names) {
    const b = Brands.brandOf(n);
    assert.ok(b, n);
    assert.match(b.website, /^https:\/\//, n);
    assert.ok(fs.existsSync(path.join(ROOT, 'student-details', 'partner-logos', b.logo)), `${n}: its logo file`);
    assert.ok(b.about.length > 80 && b.about.length <= Brands.ABOUT_MAX, `${n}: two or three sentences`);
    assert.ok(b.about.split(/\.\s/).length <= 4, `${n}: short`);
  }
  assert.strictEqual(Brands.brandOf('University of West London'), null);
  // b2b-page.js reads them from partner-brands.js, not from a copy of its own.
  const page = read('student-details/b2b-page.js');
  assert.match(page, /window\.PartnerBrands/);
  assert.doesNotMatch(page, /'realdreams-mark\.png'/, 'no second copy of the list');
  for (const html of ['b2b.html', 'direct.html', 'agents.html']) assert.match(read('student-details/' + html), /<script src="partner-brands\.js"><\/script>\s*<script src="partner-panel\.js"><\/script>/, html);
  // Each university of Current intakes opens its page in Universities at that intake (intake-choice.js reads ?intake=).
  assert.match(read('student-details/partner-panel.js'), /\/universities\?u=\$\{encodeURIComponent\(u\.id\)\}&intake=\$\{encodeURIComponent\(code\)\}/);
  assert.match(read('student-details/intake-choice.js'), /searchParams\)\.get\('intake'\)|get\('intake'\)/);
});

test('answer 72: an agreement is a file uploaded as one; a B2B commission PDF never is', () => {
  const card = { agreements: [{ id: 'a1', kind: 'agreement', uploadedAt: '2026-12-01T00:00:00Z' }, { id: 'c1', uploadedAt: '2026-11-01T00:00:00Z' }, { id: 'c2', kind: 'commission', uploadedAt: '2026-12-05T00:00:00Z' }, { id: 'a2', kind: 'agreement', uploadedAt: '2026-12-09T00:00:00Z', validFrom: '2027-01-01' }, { id: 'old', uploadedAt: '2026-10-01T00:00:00Z' }], commissions: [{ intake: 'Jan Intake 2027', fileId: 'c1' }] };
  assert.deepStrictEqual(agreementsOf(card, 'b2b').map((a) => a.id), ['a2', 'a1'], 'B2B: only those uploaded as agreements, newest first');
  assert.deepStrictEqual(agreementsOf(card, 'direct').map((a) => a.id), ['a2', 'a1', 'old'], 'a Partner University\'s older files are its agreements, never a commission\'s');
  assert.strictEqual(agreementsOf(card, 'b2b')[0].validFrom, '2027-01-01');
  assert.strictEqual(isAgreement({ id: 'x', kind: 'commission' }, card, 'direct'), false);
});

test('answer 72 on the server: no team reaches Partners, the card\'s partner box works, About, Website, intakes and agreements', { timeout: 240000 }, async (t) => {
  const { client } = await demoServer(t);
  const owner = await client('owner');
  const chief = await client('chief');
  const asha = await client('asha');
  const bikram = await client('bikram');
  const sunita = await client('sunita');
  const chitwan = await client('chitwan');
  const b2bList = (await owner('GET', '/api/b2b')).json.partners;
  const adventus = b2bList.find((p) => p.name === 'Adventus');
  const directList = (await owner('GET', '/api/direct')).json;
  const mdx = directList.find((u) => /Middlesex/.test(u.name));
  const oieg = directList.find((u) => /^OIEG$|Oxford International/i.test(u.name));
  assert.ok(adventus && mdx, 'the demo has Adventus and Middlesex');

  // ---- 1. No team reaches any Partners page or partner list ----
  for (const [name, call] of [['asha', asha], ['bikram', bikram], ['sunita', sunita], ['chitwan', chitwan]]) {
    for (const page of ['/partners', '/b2b-partners', '/partner-universities', '/agents', '/apply-through', '/b2b.html', '/direct.html', '/agents.html', '/apply-through.html']) {
      const r = await call('GET', page);
      assert.strictEqual(r.status, 302, `${name} ${page}`);
      assert.ok(!/partner|b2b|agents|apply-through|direct/.test(String(r.location || '').replace(/^https?:\/\/[^/]+/, '')), `${name} ${page} goes home: ${r.location}`);
    }
    for (const url of ['/api/direct', `/api/direct/${mdx.id}`, '/api/direct-stats', '/api/b2b', `/api/b2b/${adventus.id}`, '/api/agents', '/api/apply-through',
      `/api/partner-profile/b2b/${adventus.id}`, `/api/partner-profile/direct/${mdx.id}`]) {
      const r = await call('GET', url);
      assert.strictEqual(r.status, 403, `${name} ${url}: ${r.status}`);
    }
    assert.deepStrictEqual((await call('GET', '/api/partner-access')).json, { direct: null, b2b: null, agents: null, applyThrough: null }, name);
    assert.strictEqual((await call('POST', `/api/b2b/${adventus.id}`, { apply: 'https://example.org' })).status, 403, `${name} changes no B2B partner`);
  }
  // The Application Team's card partner box still lists the partners, with those that represent the university first.
  const pc = (await asha('GET', '/api/partner-choices')).json;
  assert.ok(pc.allPartners.includes('Adventus') && pc.partners.length > 0, 'asha\'s partner box lists the partners');
  const ap = (await asha('GET', `/api/application-partners?u=${encodeURIComponent(mdx.name)}`)).json;
  assert.ok(ap.universities[mdx.name].represents.length > 0, 'and those that represent the university');
  assert.ok((await asha('GET', `/api/apply-through/find?name=${encodeURIComponent(mdx.name)}`)).json.entry, 'Apply now on a university\'s page stays');
  assert.deepStrictEqual((await bikram('GET', `/api/apply-through/find?name=${encodeURIComponent(mdx.name)}`)).json, { entry: null }, 'not for the Mock Team');

  // ---- 2. A partner's own page: logo, Website, About, offices or campuses, current intakes ----
  for (const call of [owner, chief]) {
    const p = (await call('GET', `/api/partner-profile/b2b/${adventus.id}`)).json;
    assert.strictEqual(p.logo, 'partner-logos/adventus-mark.svg');
    assert.strictEqual(p.website, 'https://adventus.io/');
    assert.strictEqual(p.about, Brands.brandOf('Adventus').about, 'the About kept in the code');
    assert.strictEqual(p.aboutOwn, false);
    assert.deepStrictEqual(p.offices, ['Online'], 'its offices from the card\'s City or country');
    assert.ok(p.intakes.length > 0, 'the universities it represents with courses open now');
    for (const s of p.intakes) {
      assert.match(s.code, /^\d{4}-\d{2}$/);
      assert.ok(s.universities.length > 0, s.label);
      assert.ok(s.universities.every((u) => /^[a-f0-9]{12}$/.test(u.id) && u.name), s.label);
    }
    const u0 = p.intakes[0].universities[0];
    assert.strictEqual((await call('GET', `/api/facts/${u0.id}`)).status, 200, 'each university is a page in Universities');
  }
  const m = (await owner('GET', `/api/partner-profile/direct/${mdx.id}`)).json;
  assert.ok(m.campuses.length > 0, 'a Partner University\'s campuses');
  assert.match(m.website, /^https?:\/\//, 'its website from its page in Universities');
  assert.match(m.website, /mdx\.ac\.uk/, 'the university\'s own website, never another company\'s (10 Dec 2026: West London showed infinitegroup.global)');
  assert.ok(m.intakes.every((s) => s.universities.length === 1 && /Middlesex/.test(s.universities[0].name)), 'its own intakes');
  if (oieg) {
    const o = (await owner('GET', `/api/partner-profile/direct/${oieg.id}`)).json;
    assert.strictEqual(o.logo, 'partner-logos/oieg-mark.svg', 'relative, so it loads under /niec/ on live (10 Dec 2026); OIEG (no page of its own in Universities) shows the mark in the code');
    assert.strictEqual(o.website, 'https://www.oxfordinternational.com/');
  }
  // About written on the card (Admin, and the Manager with Admin's rights) replaces the default; emptied, the default comes back.
  const card = (await owner('GET', `/api/b2b/${adventus.id}`)).json;
  const saved = await chief('POST', `/api/b2b/${adventus.id}`, { ...card, about: '  Our own words about Adventus.   Two sentences. ' });
  assert.strictEqual(saved.status, 200, saved.text);
  assert.strictEqual(saved.json.about, 'Our own words about Adventus. Two sentences.');
  const own = (await owner('GET', `/api/partner-profile/b2b/${adventus.id}`)).json;
  assert.deepStrictEqual([own.about, own.aboutOwn], ['Our own words about Adventus. Two sentences.', true]);
  const long = await owner('POST', `/api/b2b/${adventus.id}`, { ...saved.json, about: 'x'.repeat(900) });
  assert.strictEqual(long.json.about.length, 600, 'kept to 600 characters');
  await owner('POST', `/api/b2b/${adventus.id}`, { ...long.json, about: '' });
  assert.strictEqual((await owner('GET', `/api/partner-profile/b2b/${adventus.id}`)).json.aboutOwn, false);
  const um = (await owner('GET', `/api/direct/${mdx.id}`)).json;
  assert.strictEqual((await owner('POST', `/api/direct/${mdx.id}`, { ...um, about: 'Middlesex, in our words.' })).json.about, 'Middlesex, in our words.');

  // ---- 3. Agreements ----
  const up = (call, kind, id, name, q = '') => call('POST', `/api/${kind}/${id}/files?name=${encodeURIComponent(name)}${q}`, undefined, PDF);
  // A commission PDF (uploaded from the commission list, no kind) is not an agreement.
  assert.strictEqual((await up(owner, 'b2b', adventus.id, 'Commission Jan 2027.pdf')).status, 200);
  assert.deepStrictEqual((await owner('GET', `/api/partner-profile/b2b/${adventus.id}`)).json.agreements, []);
  // An agreement must be a PDF.
  const word = await owner('POST', `/api/b2b/${adventus.id}/files?name=agreement.docx&kind=agreement`, undefined, Buffer.from('PK\u0003\u0004 not a pdf'));
  assert.strictEqual(word.status, 400);
  assert.strictEqual((await up(owner, 'b2b', adventus.id, 'Agreement 2025.pdf', '&kind=agreement')).status, 200);
  await wait(15);
  assert.strictEqual((await up(chief, 'b2b', adventus.id, 'Renewal 2027.pdf', '&kind=agreement&validFrom=2027-01-01')).status, 200, 'the Manager uploads too');
  const list = (await owner('GET', `/api/partner-profile/b2b/${adventus.id}`)).json.agreements;
  assert.deepStrictEqual(list.map((a) => a.name), ['Renewal 2027.pdf', 'Agreement 2025.pdf'], 'newest first, no commission PDF');
  assert.strictEqual(list[0].validFrom, '2027-01-01');
  assert.ok(list.every((a) => a.uploadedAt && a.uploadedBy), 'each with its day and who');
  // View (in the browser) and Download.
  const view = await owner('GET', `/api/b2b/${adventus.id}/files/${list[0].id}?open=1`);
  assert.deepStrictEqual([view.status, view.type, /^inline/.test(view.disposition)], [200, 'application/pdf', true]);
  const down = await owner('GET', `/api/b2b/${adventus.id}/files/${list[0].id}`);
  assert.ok(/^attachment/.test(down.disposition), 'Download');
  // A Partner University: the same part; its file opens in the browser too.
  assert.strictEqual((await up(owner, 'direct', mdx.id, 'Middlesex agreement.pdf', '&kind=agreement&validFrom=2026-09-01')).status, 200);
  const ml = (await owner('GET', `/api/partner-profile/direct/${mdx.id}`)).json.agreements;
  assert.deepStrictEqual(ml.map((a) => [a.name, a.validFrom]), [['Middlesex agreement.pdf', '2026-09-01']]);
  const mv = await chief('GET', `/api/direct/${mdx.id}/files/${ml[0].id}?open=1`);
  assert.deepStrictEqual([mv.status, mv.type, /^inline/.test(mv.disposition)], [200, 'application/pdf', true]);
  // No team opens a partner's file.
  assert.strictEqual((await asha('GET', `/api/b2b/${adventus.id}/files/${list[0].id}?open=1`)).status, 403);
  assert.strictEqual((await asha('GET', `/api/direct/${mdx.id}/files/${ml[0].id}`)).status, 403);
  assert.strictEqual((await asha('POST', `/api/b2b/${adventus.id}/files?name=x.pdf&kind=agreement`, undefined, PDF)).status, 403);
});

// The merge of the two halves of answer 72 (10 Dec 2026): a commission structure's PDF is never listed as an agreement, whether it
// was uploaded marked as a commission or before marks existed (a Partner University's older file named by a structure).
test('answer 72 merge: commission structure PDFs are not agreements', () => {
  const { isAgreement } = require('../student-details/partner-profile');
  const card = { commissionStructures: [{ intake: 'Sep Intake 2027', fileId: 'f2', rows: [] }], commissions: [{ fileId: 'f3' }] };
  assert.strictEqual(isAgreement({ id: 'f1', kind: 'agreement' }, card, 'direct'), true);
  assert.strictEqual(isAgreement({ id: 'f4', kind: 'commission' }, card, 'direct'), false);
  assert.strictEqual(isAgreement({ id: 'f2' }, card, 'direct'), false);
  assert.strictEqual(isAgreement({ id: 'f3' }, card, 'direct'), false);
  assert.strictEqual(isAgreement({ id: 'f5' }, card, 'direct'), true, 'an older Partner University file is an agreement');
  assert.match(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'student-details', 'commission-structure-page.js'), 'utf8'), /&kind=commission`/);
});
