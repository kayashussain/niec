// Security review 9 (11 Dec 2026): the pictures of Universities named the partner portals they were read from.
// Answer 71: an account that does not see the University Partner (the Mock Team, the branches, the Follow-up Team) is never told which
// partner portal a university's page was read from. The page's "Sources" line was taken away, but every logo, cover and campus picture
// still came as its own address ("https://photos.applyboard.com/...", "https://app.adventus.io/..."), in the list, a university's page,
// the course finder and Interview guidelines. Those accounts now get the server's own copy under a key ("api/media?k=..."), which names
// nothing; Admin, the Manager and the Application Team are sent the addresses as before. A key is answered only from the server's copy
// (never by sending the browser on to the partner's address). Made-up students and accounts only (scripts/demo-data.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { createMediaCache } = require('../student-details/media-cache');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const PORTAL_PICTURE = /https?:\/\/[^"\s]*(applyboard|adventus)/i;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const keyOf = (u) => crypto.createHash('sha1').update(u).digest('hex').slice(0, 32);

async function demoServer(t) {
  const root = tempDir('niec-security9-', t);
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
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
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
      return { status: res.status, json, text, location: res.headers.get('location') || '' };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in: ${r.text}`);
    return call;
  };
  return { dir, client };
}

test('the media cache gives a key in place of a picture address, and answers a key from its own copy only', async () => {
  const dir = tempDir('sr360-security9-media-');
  const PIC = 'https://photos.applyboard.com/schools/1/logo.png';
  const OTHER = 'https://www.example.ac.uk/not-on-a-page.png';
  let fetched = 0;
  const m = createMediaCache({ dir, allowed: () => new Set([PIC]), fetchImpl: async () => { fetched += 1; throw new Error('no network in the test'); }, lookup: async () => [{ address: '93.184.216.34', family: 4 }] });
  const hidden = m.hide({ list: [{ name: 'A', logo: PIC, cover: OTHER, note: `see ${PIC}` }], n: 3 });
  assert.deepStrictEqual(hidden, { list: [{ name: 'A', logo: `api/media?k=${keyOf(PIC)}`, cover: OTHER, note: `see ${PIC}` }], n: 3 },
    'an address on the pages becomes a key (relative, so it works under the live folder too); anything else is left as it is');
  // Served by its key from the kept copy; a key the server cannot answer is "not found", never a redirect to the partner's address.
  const folder = path.join(dir, 'media-cache');
  const answer = async (url) => {
    const out = { status: 0, headers: {}, body: null };
    const res = { writeHead: (s, h) => { out.status = s; out.headers = h || {}; }, end: (b) => { out.body = b; } };
    await m.serve({ url }, res);
    return out;
  };
  let r = await answer(`/api/media?k=${keyOf(PIC)}`);
  assert.strictEqual(r.status, 404, 'not kept and not fetchable: not found');
  assert.ok(!r.headers.Location, 'never sent on to the partner portal');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, keyOf(PIC)), Buffer.from('a kept picture'));
  fs.writeFileSync(path.join(folder, `${keyOf(PIC)}.json`), JSON.stringify({ url: PIC, type: 'image/png' }));
  r = await answer(`/api/media?k=${keyOf(PIC)}`);
  assert.deepStrictEqual([r.status, r.headers['Content-Type'], String(r.body)], [200, 'image/png', 'a kept picture']);
  r = await answer(`/api/media?k=${keyOf(OTHER)}`);
  assert.strictEqual(r.status, 404, 'a key of an address on no page is refused');
  r = await answer('/api/media?k=../../users');
  assert.strictEqual(r.status, 404, 'only a key, never a path');
  assert.ok(fetched <= 2, 'nothing else is fetched (the one picture is tried twice: a dropped line is asked once more, 11 Dec 2026)');
});

test('answer 71: Universities never names a partner portal in a picture address to the teams that do not see the partner', { timeout: 240000 }, async (t) => {
  const { client } = await demoServer(t);
  const owner = await client('owner');
  const asha = await client('asha');
  const list = (await owner('GET', '/api/facts')).json;
  const fromPortal = list.filter((u) => PORTAL_PICTURE.test(JSON.stringify(u)));
  assert.ok(fromPortal.length, 'the demo has university pictures from a partner portal');
  const one = fromPortal[0];
  const askEligibility = (call) => call('POST', '/api/eligibility', { level: 'Postgraduate', grade: '60', subject: '' });
  // Admin and the Application Team, who see the partner: the addresses as before.
  assert.ok(PORTAL_PICTURE.test((await owner('GET', `/api/facts/${one.id}`)).text), 'Admin: as before');
  assert.ok(PORTAL_PICTURE.test((await asha('GET', '/api/facts')).text), 'the Application Team: as before');
  for (const name of ['bikram', 'sunita', 'chitwan']) {
    const call = await client(name);
    for (const [what, r] of [
      ['the list', await call('GET', '/api/facts')],
      ['a search', await call('GET', '/api/facts?q=business')],
      ['one university', await call('GET', `/api/facts/${one.id}`)],
      ['the course finder', await askEligibility(call)],
      ['Interview guidelines', await call('GET', '/api/guidelines')],
      ['the Universities page', await call('GET', '/universities')],
    ]) {
      assert.strictEqual(r.status, 200, `${name}, ${what}: ${r.status}`);
      const m = PORTAL_PICTURE.exec(r.text);
      assert.ok(!m, `${name}, ${what}: names a partner portal (${m && m[0]})`);
    }
    // The picture is still there, as the server's own copy.
    const page = (await call('GET', `/api/facts/${one.id}`)).json;
    const logo = (page.profile && page.profile.logo) || page.logo;
    assert.match(String(logo), /^api\/media\?k=[a-f0-9]{32}$/, `${name}: the logo is the server's copy`);
    const pic = await call('GET', '/' + logo);
    assert.ok(!PORTAL_PICTURE.test(pic.location), `${name}: the picture never sends the browser on to the partner portal`);
  }
});
