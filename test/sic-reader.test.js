// Study Info Centre (proposed answer 99; the owner, 11 Dec 2026: "we cannot give up ... find an answer how to log in to that system").
// The server signs in from one place with one device id; a code Study Info Centre emails is typed on the partner's page and sent from
// the same server; the token and refresh token are kept sealed; every UK course is read (one request a second) and fills the gaps of
// the pages in Universities as another partner does. No real portal is reached: scripts/sic-fake.js answers as agentsic.com does.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { createSicReader, isSic, said, secondsLeft } = require('../student-details/sic-reader');
const R = require('../student-details/partner-refresh');
const CL = require('../student-details/course-list');
const FP = require('../student-details/fact-present');
const Readings = require('../student-details/readings-health');
const IW = require('../student-details/intake-window');
const { createFacts } = require('../student-details/facts');
const { startSicFake, COURSES } = require('../scripts/sic-fake');
const { tempDir } = require('./helpers/temp-dir');

const EMAIL = 'office@example.com';
const PASS = 'Demo-SIC-password';
const card = (over = {}) => ({ id: 'b2bsic', name: 'Study Info Centre', applyPortal: 'https://agentsic.com', applyUser: EMAIL, applyPassword: PASS, ...over });
const b2bOf = (c = card()) => ({ all: () => [{ name: 'Adventus' }, c] });
const parts = IW.readParts();
const seasonOf = (m) => parts.find((p) => p.months.includes(m));

async function setup(t, fakeOpts = {}, readerOpts = {}) {
  const fake = await startSicFake({ email: EMAIL, password: PASS, ...fakeOpts });
  t.after(() => fake.close());
  const dir = tempDir('sr360-sic-', t);
  const waits = [];
  const reader = createSicReader({ dir, b2b: b2bOf(), base: fake.url, wait: async (ms) => { waits.push(ms); }, ...readerOpts });
  return { fake, dir, reader, waits };
}

test('the Study Info Centre card is found by its name or its portal', () => {
  assert.ok(isSic({ name: 'Study Info Centre' }));
  assert.ok(isSic({ name: 'SIC (Study Info Center)' }));
  assert.ok(isSic({ name: 'Partner X', applyPortal: 'https://agentsic.com/login' }));
  assert.ok(!isSic({ name: 'Adventus', applyPortal: 'https://app.adventus.io' }));
  assert.ok(!isSic({ name: 'Not agentsic.com.evil', applyPortal: 'https://notagentsic.com' }));
});

test('what the portal says is read from its error shapes', () => {
  assert.match(said({ errors: [{ message: { message: 'New Login Detected! Device verification code required!', is_device_verified: false } }] }).text, /New Login Detected/);
  assert.strictEqual(said({ errors: [{ message: { error: 'This code has been expired.' } }] }).text, 'This code has been expired.');
  assert.strictEqual(said({ data: { tokenAuth: { errors: { nonFieldErrors: [{ message: 'Please enter valid credentials' }] } } } }).text, 'Please enter valid credentials');
  const tok = `x.${Buffer.from(JSON.stringify({ exp: 1000 })).toString('base64url')}.y`;
  assert.strictEqual(secondsLeft(tok, new Date(900 * 1000)), 100);
  assert.strictEqual(secondsLeft('not-a-jwt', new Date()), null);
});

test('Connect: a new device is asked for the emailed code; the code is sent with the same device id; then connected, kept sealed', async (t) => {
  const { fake, dir, reader } = await setup(t);
  assert.strictEqual(reader.status().state, 'off');
  assert.strictEqual(reader.status().login, true);
  const r = await reader.connect('Owner Demo');
  assert.deepStrictEqual([r.state, r.email], ['code', EMAIL]);
  const st = reader.status();
  assert.strictEqual(st.state, 'code');
  assert.strictEqual(st.codeEmail, EMAIL);
  await assert.rejects(reader.verify('12', 'Owner Demo'), /6 letters or numbers/);
  await assert.rejects(reader.verify('ZZZ999', 'Owner Demo'), (e) => e.wrongCode && /did not take the code/.test(e.message));
  const done = await reader.verify('abc 123', 'Owner Demo');
  assert.strictEqual(done.state, 'connected');
  const s2 = reader.status();
  assert.strictEqual(s2.state, 'connected');
  assert.strictEqual(s2.connectedBy, 'Owner Demo');
  // One device for every request: the sign-in, the code and the sign-in after it.
  const devices = new Set(fake.log.filter((x) => x.path === '/graphql/v1/').map((x) => x.device));
  assert.strictEqual(devices.size, 1);
  assert.match([...devices][0], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepStrictEqual(fake.log.map((x) => x.op), ['tokenAuth', 'VerifyDeviceEmailMutation', 'VerifyDeviceEmailMutation', 'tokenAuth']);
  // Kept sealed: the file holds the device id, never the token, the refresh token, the password or the code as they are.
  const kept = fs.readFileSync(path.join(dir, 'sic-connection.json'), 'utf8');
  const j = JSON.parse(kept);
  assert.match(j.token, /^sealed:v1:/);
  assert.match(j.refreshToken, /^sealed:v1:/);
  assert.ok(!kept.includes(PASS) && !kept.includes('ABC123') && !/eyJ/.test(kept), 'no password, code or token as typed');
  // The status sent to the page has no token either.
  assert.ok(!JSON.stringify(s2).includes('sealed') && !('token' in s2));
  // Signed in again later (a device the portal now knows): no code is asked.
  const again = createSicReader({ dir, b2b: b2bOf(), base: fake.url });
  assert.strictEqual(again.deviceId(), [...devices][0], 'the device id is kept for good');
});

test('an expired code: told in plain words, with Ask for a new code; a new sign-in waits a minute', async (t) => {
  let clock = Date.now();
  const { reader, fake } = await setup(t, {}, { now: () => new Date(clock) });
  await reader.connect('Owner Demo');
  await assert.rejects(reader.connect('Owner Demo'), (e) => e.tooSoon && /wait \d+ seconds? before asking/.test(e.message));
  assert.ok(reader.status().askAgainIn > 0);
  clock += 16 * 60 * 1000; // the code lasts 15 minutes
  await assert.rejects(reader.verify('ABC123', 'Owner Demo'), (e) => e.expired && /expired/.test(e.message));
  assert.strictEqual(reader.status().state, 'off', 'no code waits any more');
  const r = await reader.connect('Owner Demo');
  assert.strictEqual(r.state, 'code', 'a new code is asked');
  assert.strictEqual(fake.state.codesSent, 2);
  // The portal itself says expired (the reader's clock still in time): the same plain answer.
  const f2 = await startSicFake({ email: EMAIL, password: PASS, codeSeconds: -1 });
  t.after(() => f2.close());
  const r2 = createSicReader({ dir: tempDir('sr360-sic2-', t), b2b: b2bOf(), base: f2.url });
  await r2.connect('Owner Demo');
  await assert.rejects(r2.verify('ABC123', 'Owner Demo'), (e) => e.expired && /Study Info Centre says this code has expired/.test(e.message));
});

test('a refused login and a card without a login are told as such', async (t) => {
  const fake = await startSicFake({ email: EMAIL, password: 'another' });
  t.after(() => fake.close());
  const r = createSicReader({ dir: tempDir('sr360-sic3-', t), b2b: b2bOf(), base: fake.url });
  await assert.rejects(r.connect('Owner Demo'), (e) => e.loginRefused && /did not accept the login saved on its B2B card \("Please enter valid credentials"\)/.test(e.message));
  const r2 = createSicReader({ dir: tempDir('sr360-sic4-', t), b2b: b2bOf(card({ applyPassword: '' })), base: fake.url });
  assert.strictEqual(r2.status().login, false);
  await assert.rejects(r2.connect('Owner Demo'), (e) => e.noLogin);
  assert.strictEqual(fake.log.filter((x) => x.op === 'tokenAuth').length, 1, 'a card without a login is never tried');
});

test('reading: every page of the course search, one request a second, the token renewed with the refresh token', async (t) => {
  const { fake, reader, waits } = await setup(t, { tokenSeconds: 1 });
  await reader.connect('Owner Demo');
  await reader.verify('ABC123', 'Owner Demo');
  await new Promise((r) => setTimeout(r, 1100)); // the 1-second token has run out
  const list = await reader.readCourses({ perPage: 3 });
  assert.strictEqual(list.length, COURSES.length);
  const searches = fake.log.filter((x) => x.path === '/api/sic-proxy/fetch-course/');
  assert.strictEqual(searches.length, 3, 'three pages of three');
  // The filters as the search takes them: the country and the start months of the seasons read as numbers in text.
  const months = [...new Set(parts.flatMap((p) => p.months.map((m) => String(m + 1))))];
  assert.strictEqual(searches[0].filters.location, 'United Kingdom');
  assert.deepStrictEqual([...searches[0].filters.intakes].sort(), [...months].sort());
  // By default a hundred a page, as the portal's own page asks.
  await reader.readCourses();
  assert.match(fake.log.filter((x) => x.path === '/api/sic-proxy/fetch-course/').pop().search, /per_page=100/);
  assert.ok(searches.every((x) => x.auth === 'JWT'), 'each with the token');
  assert.ok(fake.log.some((x) => x.op === 'RefreshToken'), 'renewed with the refresh token, no new sign-in');
  assert.strictEqual(fake.log.filter((x) => x.op === 'tokenAuth').length, 2, 'only the two sign-ins of Connect');
  assert.deepStrictEqual(waits, [1000, 1000], 'a pause of a second between pages (the second reading had one page)');
  assert.ok(!fake.log.some((x) => x.method !== 'POST' || !['/graphql/v1/', '/api/sic-proxy/fetch-course/'].includes(x.path)), 'only the sign-in and the search are asked');
});

test('reading stops on a fault of the portal, and asks Admin to connect again when a code is wanted', async (t) => {
  const { fake, reader } = await setup(t, { failSearch: 1 });
  await reader.connect('Owner Demo');
  await reader.verify('ABC123', 'Owner Demo');
  await assert.rejects(reader.readCourses({ perPage: 3 }), (e) => e.site && /answered 500/.test(e.message));
  // The portal forgets the session and the device: the reading signs in, is asked for a code, and stops.
  fake.state.tokens.clear(); fake.state.refresh.clear(); fake.state.verified.clear();
  await assert.rejects(reader.readCourses({ perPage: 3 }), (e) => e.needsCode && /asks for a new code/.test(e.message));
});

test('mapping: UK courses only, by university, open months as the next start among the seasons read, fees and dates', () => {
  const groups = R.sicGroups(COURSES);
  assert.deepStrictEqual(groups.map((g) => g.name).sort(), ['Made-up University of Testshire', 'University of Hertfordshire', 'York St John University'], 'Aarhus (Denmark) left out');
  const herts = R.fromSic(groups.find((g) => g.name === 'University of Hertfordshire').courses);
  const jan = seasonOf(0); const may = seasonOf(4); const sep = seasonOf(8);
  const ds = herts.courses.find((c) => c.name === 'MSc Data Science');
  assert.strictEqual(ds.start, `January ${jan.year}, May ${may.year}`, 'the closed September left out');
  assert.strictEqual(ds.fee, '£16,950 a year');
  assert.strictEqual(ds.campus, 'Hatfield');
  assert.strictEqual(ds.deadline, `15 Nov ${jan.year - 1}`, 'a November deadline for January is the year before');
  assert.strictEqual(ds.level, 'Postgraduate');
  const cs = herts.courses.find((c) => c.name === 'BSc (Hons) Computer Science');
  assert.strictEqual(cs.start, `September ${sep.year}`);
  assert.strictEqual(cs.duration, '3 years');
  assert.ok(herts.levels.find((l) => l.level === 'Postgraduate').tuition.includes('£16,950 to £17,500 a year'));
  assert.ok(herts.deadlines.some((l) => /Apply by/.test(l)));
  // The shape a signed-in reading gave (11 Dec 2026): the month as a number, the fee with fee_year (a year, so a yearly fee).
  const ysj = R.fromSic(groups.find((g) => g.name === 'York St John University').courses);
  const cyber = ysj.courses.find((c) => c.name === 'MSc Cyber Security');
  assert.strictEqual(cyber.start, `April ${may.year}`);
  assert.strictEqual(cyber.fee, '£15,500 a year');
  // A course that gives a year is read for that year only.
  const y = R.sicStarts({ intake: [{ month: 'January', status: 'Open', year: String(jan.year + 5) }, { month: 'Jan', status: 'Open', year: String(jan.year) }] });
  assert.deepStrictEqual(y.map((x) => x.start), [`January ${jan.year}`]);
});

test('the Thursday refresh reads Study Info Centre once connected: gaps filled, its reading kept, Activity counts per intake', async (t) => {
  const dir = tempDir('sr360-sic-refresh-', t);
  const facts = createFacts(dir);
  const herts = facts.refreshable().find((p) => p.name === 'University of Hertfordshire');
  assert.ok(herts, 'the starter list has the page');
  // The page's own partners are not read in this test (no logins); Study Info Centre fills it.
  facts.refreshable = ((orig) => () => orig().filter((p) => p.id === herts.id).map((p) => ({ ...p, others: [] })))(facts.refreshable);
  const lines = [];
  const reads = [];
  const sic = { PARTNER: 'Study Info Centre', connected: () => true, readCourses: async () => COURSES, markRead: (x) => reads.push(x), markProblem: () => {} };
  const notConnected = { ...sic, connected: () => false, readCourses: async () => { throw new Error('must not be read'); } };
  const fetchImpl = async () => { throw new Error('no partner portal in this test'); };
  const pr0 = R.createPartnerRefresh({ dir, facts, b2b: { all: () => [] }, fetchImpl, record: () => {}, sic: notConnected });
  await pr0.run('test');
  const pr = R.createPartnerRefresh({ dir, facts, b2b: { all: () => [] }, fetchImpl, record: (l) => lines.push(...l), sic });
  const out = await pr.run('test');
  assert.ok(out.sic && out.sic.courses > 0);
  assert.strictEqual(out.sic.matched, 2 - 1, 'Hertfordshire is a page here; York St John is not in this test list');
  const P = facts.get(herts.id).profile;
  assert.ok(P.readings['Study Info Centre'], 'its reading is kept beside the others');
  assert.ok(P.readings['Study Info Centre'].counts && Object.keys(P.readings['Study Info Centre'].counts).length > 0);
  const line = lines.find((l) => /^Study Info Centre: \d+ UK courses of 3 universities read; courses by intake:/.test(l));
  assert.ok(line, 'Activity says what was read');
  parts.forEach((p) => assert.match(line, new RegExp(`${(p.title || p.label).replace('/', '\\/')} \\d+`)));
  assert.match(line, /Made-up University of Testshire/, 'a university not in Universities is named');
  assert.strictEqual(reads.length, 1);
  // Sources lists it on the page (Admin, the Manager and the teams that see partners), and Coverage counts it as a partner that fills gaps.
  const u = facts.get(herts.id);
  assert.ok(FP.sources(u).some((s) => s.partner === 'Study Info Centre' && !s.main));
  const cov = CL.coverage({ universities: [u], seasons: IW.choices(), list: () => [], pageData: (x, s) => FP.pageData(x, s) });
  const row = cov.partners.find((p) => p.partner === 'Study Info Centre');
  assert.ok(row && row.fills && row.universities === 1);
});

test('a reading that needs the code is told to Admin with what to do', () => {
  const r = Readings.fromPartnerRefresh({ ok: true, sessionFailed: [{ partner: 'Study Info Centre', message: 'Study Info Centre asks for a new code', login: true, code: true }], reads: {}, noLogin: [], shrunk: [] });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.items[0].key, 'code:Study Info Centre');
  assert.match(r.todo, /Contacts and login, press Connect Study Info Centre/);
});

test('rights: only Admin and the Manager reach the Connect routes', async (t) => {
  const { reader } = await setup(t);
  const sent = [];
  const res = {};
  const ctx = (ok) => ({ allowed: () => ok, sendJSON: (r, code, body) => sent.push([code, body]), readJSONBody: async () => ({ code: 'ABC123' }), record: () => {} });
  assert.strictEqual(await reader.handle({ user: { role: 'staff' }, method: 'GET' }, res, '/api/sic/status', ctx(false)), true);
  assert.strictEqual(sent.pop()[0], 403);
  assert.strictEqual(await reader.handle({ user: { role: 'staff' }, method: 'POST' }, res, '/api/sic/connect', ctx(false)), true);
  assert.strictEqual(sent.pop()[0], 403);
  assert.strictEqual(await reader.handle({ user: { role: 'admin' }, method: 'GET' }, res, '/api/other', ctx(true)), false);
  await reader.handle({ user: { role: 'admin', name: 'Owner Demo' }, method: 'POST' }, res, '/api/sic/connect', ctx(true));
  const [code, body] = sent.pop();
  assert.strictEqual(code, 200);
  assert.strictEqual(body.state, 'code');
  await reader.handle({ user: { role: 'admin', name: 'Owner Demo' }, method: 'POST' }, res, '/api/sic/verify', ctx(true));
  assert.strictEqual(sent.pop()[1].state, 'connected');
  await reader.handle({ user: { role: 'admin', name: 'Owner Demo' }, method: 'POST' }, res, '/api/sic/disconnect', ctx(true));
  assert.strictEqual(sent.pop()[1].state, 'off');
  // The server refuses every other account (hasAdminRights: Admin and the Manager, answer 35).
  const server = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'server.js'), 'utf8');
  assert.match(server, /sicReader\.handle\(req, res, urlPath, \{ allowed: hasAdminRights,/);
  // The page shows the window only on the Study Info Centre card, to Admin and the Manager (access 'full').
  const page = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'b2b-page.js'), 'utf8');
  assert.match(page, /data\.access === 'full' && window\.SicConnect && window\.SicConnect\.isSic\(p\)/);
});
