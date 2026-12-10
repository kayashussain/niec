// The owner's answer 71 (10 Dec 2026, CLAUDE.md):
//   1. The partner lists are closed to every account that does not see the University Partner (Teams.seesPartner false: the Mock Team,
//      the branches, the Follow-up Team): no Partner Universities, B2B Partners, Agents, Apply through or partner choices, no "Apply now"
//      on Universities for the Mock Team, and no partner portal named as a university page's source. Pages that ask on opening are
//      answered with empty lists (no failed request); direct calls nothing on their pages makes are refused (403).
//   2. A shortlisted course that first records an application day or an answer (Update / Record offer, or finishing a task) and has no
//      partner takes the one set on Apply through, as Add application does; a partner already set is never written over; the teams
//      that do not see the partner are never sent it.
//   3. "Apply Board" and "Applyboard" are one B2B partner (partner-names.js): the partner box lists one name; nothing stored is rewritten.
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
const { partnerAccess } = require('../student-details/partner-access');
const PN = require('../student-details/partner-names');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const SRC = 'STUDENT SOURCE';
const ASTON = 'Aston University ONCAMPUS Centre'; // on Apply through, through Apply Board
const PARTNER_NAMES = /Apply ?Board|Adventus|Real Dreams|Nissus|Navitas|Oxford International Education Group|Applyboard/i;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function demoServer(t) {
  const root = tempDir('niec-answer-71-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  const chitwanRow = sheet.rows.find((r) => r[S] === 'Application Stage' && r[SRC] === 'Chitwan Branch');
  const officeRow = sheet.rows.find((r) => r[S] === 'Application Stage' && r[SRC] === 'Social Media');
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
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text, location: res.headers.get('location') };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in: ${r.text}`);
    return call;
  };
  return { dir, rows: sheet.rows, chitwanRow, officeRow, client };
}

test('answer 71: who may read the partner lists, and "Applyboard" is Apply Board', () => {
  const staff = (...departments) => ({ role: 'staff', departments });
  const closed = { direct: null, b2b: null, agents: null, applyThrough: null };
  for (const d of ['mock', 'followup', 'chitwan', 'palpa']) assert.deepStrictEqual(partnerAccess(staff(d)), closed, d);
  assert.deepStrictEqual(partnerAccess({ role: 'student' }), closed, 'a student login');
  // Changed by answer 72 (10 Dec 2026): Partners is for Admin and the Manager only, so the Application Team is sent no partner list either
  // (it keeps the card's partner box and Apply now on a university's page: test/answer-72.test.js).
  assert.deepStrictEqual(partnerAccess(staff('application')), closed, 'the Application Team: no partner lists (answer 72)');
  for (const role of ['admin', 'manager']) assert.deepStrictEqual(partnerAccess({ role }), { direct: 'full', b2b: 'full', agents: 'full', applyThrough: 'full' }, role);
  // A Mock Team person who is also in the Application Team sees the University Partner (answer 68): no lists since answer 72, but Apply
  // now on a university's page stays.
  assert.strictEqual(partnerAccess({ ...staff('mock', 'application'), taskTeam: 'mock' }).applyThrough, null, 'answer 72');
  assert.strictEqual(require('../student-details/partner-access').applyNow({ ...staff('mock', 'application'), taskTeam: 'mock' }), true);
  // One partner, two spellings: read as one, nothing in RENAMES (the one-time renaming of stored values never sees it).
  for (const n of ['Applyboard', 'ApplyBoard', 'apply board', 'Apply Board']) assert.strictEqual(PN.partnerName(n), 'Apply Board', n);
  assert.ok(PN.samePartner('Applyboard', 'Apply Board'));
  assert.ok(!PN.RENAMES.some(([name]) => name === 'Apply Board'), 'stored values are not rewritten by the tidy-up');
  assert.strictEqual(PN.partnerName('Adventus'), 'Adventus');
  assert.strictEqual(PN.partnerName('Real Dreams'), 'Real Dreams Educational Consultancy', 'the older renames unchanged');
});

test('answer 71 on the server: the lists closed, the partner filled on Update, one Apply Board', { timeout: 240000 }, async (t) => {
  const { rows, chitwanRow, officeRow, client } = await demoServer(t);
  const owner = await client('owner');
  const chief = await client('chief');
  const asha = await client('asha');
  const bikram = await client('bikram');
  const sunita = await client('sunita');
  const chitwan = await client('chitwan');
  const card = (call, id) => call('GET', `/api/cards/${id}`);
  const directId = ((await owner('GET', '/api/direct')).json || [])[0];
  const b2bId = ((await owner('GET', '/api/b2b')).json.partners || [])[0];
  assert.ok(directId && b2bId, 'the demo has a Partner University and a B2B partner');
  const facts = (await owner('GET', '/api/facts')).json;
  const sourced = await Promise.all(facts.slice(0, 40).map((u) => owner('GET', `/api/facts/${u.id}`)));
  const read = sourced.map((r) => r.json).find((u) => u && u.profile && u.profile.source);
  assert.ok(read, 'a university page read from a partner portal');

  // ---- 1. Closed to the Mock Team, the branch and the Follow-up Team ----
  for (const [name, call] of [['bikram', bikram], ['chitwan', chitwan], ['sunita', sunita]]) {
    for (const url of ['/api/partner-access']) assert.deepStrictEqual((await call('GET', url)).json, { direct: null, b2b: null, agents: null, applyThrough: null }, `${name} ${url}`);
    for (const url of ['/api/direct', `/api/direct/${directId.id}`, '/api/direct-stats', '/api/b2b', `/api/b2b/${b2bId.id}`, '/api/agents', '/api/apply-through']) {
      const r = await call('GET', url);
      assert.strictEqual(r.status, 403, `${name} ${url}: ${r.status}`);
      assert.ok(!PARTNER_NAMES.test(r.text), `${name} ${url} names no partner`);
    }
    // Asked on opening a university's page: "no entry" (no Apply now, no failed request).
    const find = await call('GET', `/api/apply-through/find?name=${encodeURIComponent(ASTON)}`);
    assert.deepStrictEqual([find.status, find.json], [200, { entry: null }], `${name}: no Apply now`);
    // Asked on opening All Students and the card: 200, with no partner name; the Receiving Partner's choices stay.
    const pc = await call('GET', '/api/partner-choices');
    assert.strictEqual(pc.status, 200, name);
    assert.deepStrictEqual([pc.json.universities, pc.json.partners, pc.json.allPartners, pc.json.endedPartners, pc.json.notPartners], [[], [], [], [], []], name);
    assert.ok(pc.json.offices.includes('Head Office') && Array.isArray(pc.json.agents), `${name} keeps the Receiving Partner's choices`);
    assert.ok(!PARTNER_NAMES.test(pc.text), `${name}: partner-choices names no partner`);
    assert.deepStrictEqual((await call('GET', `/api/application-partners?u=${encodeURIComponent(ASTON)}`)).json, { choose: false, b2b: [], universities: {} }, name);
    // A university page read from a partner's portal: the figures stay, the partner portals it was read from are not named.
    const page = await call('GET', `/api/facts/${read.id}`);
    assert.strictEqual(page.status, 200, name);
    assert.ok(!page.json.profile.source && !page.json.profile.others && !page.json.profile.readings, `${name}: no Sources and no Partners differ`);
    assert.ok(page.json.profile.courses.length === read.profile.courses.length, `${name}: the courses stay`);
    assert.ok(!/"partner":/.test(page.text), `${name}: no partner in the page's data`);
    // The Partners pages send them home.
    assert.ok(!String((await call('GET', '/partners')).location || '').startsWith('/partner'), `${name}: no Partners`);
  }
  // Admin, the Manager and the Application Team keep the partner box and Apply now; the lists themselves are Admin's and the Manager's
  // only since answer 72 (10 Dec 2026).
  assert.strictEqual((await asha('GET', '/api/b2b')).status, 403, 'answer 72: no B2B list for the Application Team');
  assert.strictEqual((await asha('GET', '/api/direct')).status, 403, 'answer 72: no Partner Universities list for the Application Team');
  for (const [name, call] of [['owner', owner], ['chief', chief], ['asha', asha]]) {
    if (name !== 'asha') assert.strictEqual((await call('GET', '/api/b2b')).status, 200, name);
    if (name !== 'asha') assert.strictEqual((await call('GET', '/api/direct')).status, 200, name);
    const pc = (await call('GET', '/api/partner-choices')).json;
    assert.ok(pc.allPartners.includes('Apply Board') && pc.allPartners.includes('Adventus'), `${name} lists the partners`);
    assert.ok((await call('GET', `/api/facts/${read.id}`)).json.profile.source, `${name} reads the page's source`);
    assert.ok((await call('GET', `/api/apply-through/find?name=${encodeURIComponent(ASTON)}`)).json.entry, `${name}: Apply through's entry`);
  }

  // ---- 2. Update / Record offer fills the partner of a shortlisted course from Apply through ----
  const shortlist = async (call, row, course) => {
    const r = await call('POST', `/api/cards/${row._id}/options`, { university: ASTON, course });
    assert.strictEqual(r.status, 200, r.text);
    const o = r.json.card.options.find((x) => x.course === course);
    assert.strictEqual(o.partner || '', '', 'a shortlisted course has no partner');
    return o;
  };
  const optionOf = async (row, id) => (await card(owner, row._id)).json.card.options.find((o) => o.id === id);
  // The branch records the application on its own student: filled, and never told.
  const b1 = await shortlist(chitwan, chitwanRow, 'Update Fill Branch');
  const upd = await chitwan('POST', `/api/cards/${chitwanRow._id}/options/${b1.id}`, { applied: today() });
  assert.strictEqual(upd.status, 200, upd.text);
  assert.ok(!PARTNER_NAMES.test(upd.text), 'the branch\'s answer names no partner');
  assert.ok(!PARTNER_NAMES.test((await card(chitwan, chitwanRow._id)).text), 'nor its card');
  assert.strictEqual((await optionOf(chitwanRow, b1.id)).partner, 'Apply Board', 'filled from Apply through');
  // No line says the branch changed the partner.
  const notes = (await card(owner, chitwanRow._id)).json.card.notes || [];
  assert.ok(!notes.some((n) => /University partner/i.test(String(n.text)) && /Update Fill Branch/.test(String(n.text))), 'no "changed" line for the partner filled in');
  // The Application Team records an offer straight away: filled as well.
  const a1 = await shortlist(asha, officeRow, 'Update Fill Offer');
  assert.strictEqual((await asha('POST', `/api/cards/${officeRow._id}/options/${a1.id}`, { applied: today(), offer: today(), offerType: 'Conditional' })).status, 200);
  assert.strictEqual((await optionOf(officeRow, a1.id)).partner, 'Apply Board');
  // A partner already set is never written over.
  const a2 = await shortlist(asha, officeRow, 'Update Keep Partner');
  assert.strictEqual((await asha('POST', `/api/cards/${officeRow._id}/options/${a2.id}`, { partner: 'Adventus' })).status, 200);
  assert.strictEqual((await asha('POST', `/api/cards/${officeRow._id}/options/${a2.id}`, { applied: today() })).status, 200);
  assert.strictEqual((await optionOf(officeRow, a2.id)).partner, 'Adventus', 'kept');
  // A change that records no application leaves the shortlist without a partner.
  const a3 = await shortlist(asha, officeRow, 'Update No Answer');
  assert.strictEqual((await asha('POST', `/api/cards/${officeRow._id}/options/${a3.id}`, { note: 'Just a note' })).status, 200);
  assert.strictEqual((await optionOf(officeRow, a3.id)).partner || '', '', 'nothing recorded, nothing filled');
  // Finishing a task that records the application fills it too; reopening the task puts it back.
  const t1 = await shortlist(owner, officeRow, 'Task Fill Course');
  const given = (await owner('POST', `/api/cards/${officeRow._id}/tasks`, { team: 'application', text: 'Apply to Aston for the test', tag: 'application' })).json.card.tasks.find((x) => x.text === 'Apply to Aston for the test');
  const done = await asha('POST', `/api/cards/${officeRow._id}/tasks/${given.id}`, { done: true, finish: { app: 'record', date: today(), unis: [{ university: ASTON, course: 'Task Fill Course', what: 'submitted', date: today() }], confirmed: true, next: 'none' } });
  assert.strictEqual(done.status, 200, done.text);
  assert.strictEqual((await optionOf(officeRow, t1.id)).partner, 'Apply Board', 'filled when the task records the application');

  // ---- 3. "Applyboard" is Apply Board: one name in the partner box ----
  const made = await owner('POST', '/api/b2b', { name: 'Applyboard' });
  assert.strictEqual(made.status, 200, made.text);
  for (const [name, call] of [['owner', owner], ['asha', asha]]) {
    const pc = (await call('GET', '/api/partner-choices')).json;
    const boards = pc.allPartners.filter((n) => /apply ?board/i.test(n));
    assert.deepStrictEqual(boards, ['Apply Board'], `${name}: one Apply Board in the box`);
    const ap = (await call('GET', `/api/application-partners?u=${encodeURIComponent(ASTON)}`)).json;
    assert.deepStrictEqual(ap.universities[ASTON].represents.filter((n) => /apply ?board/i.test(n)), ['Apply Board'], name);
    if (ap.b2b.length) assert.ok(!ap.b2b.includes('Applyboard'), name);
  }
  // Stored values are not rewritten: the card keeps the spelling Admin saved.
  assert.strictEqual((await owner('GET', `/api/b2b/${made.json.id}`)).json.name, 'Applyboard');
  void rows;
});
