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

test('reading: every UK course, a hundred a page, no intake filter, a pause between pages, the token renewed with the refresh token', async (t) => {
  const { fake, reader, waits } = await setup(t, { tokenSeconds: 1 });
  await reader.connect('Owner Demo');
  await reader.verify('ABC123', 'Owner Demo');
  await new Promise((r) => setTimeout(r, 1100)); // the 1-second token has run out
  const got = await reader.readCourses({ perPage: 5 });
  assert.strictEqual(got.courses.length, COURSES.length);
  assert.deepStrictEqual([got.pages, got.failedPages, got.stopped], [3, [], false]);
  const searches = fake.log.filter((x) => x.path === '/api/sic-proxy/fetch-course/');
  assert.strictEqual(searches.length, 3, 'three pages of five');
  assert.deepStrictEqual(searches[0].filters, { location: 'United Kingdom' }, 'every intake month: no intake filter');
  assert.ok(searches.every((x) => x.auth === 'JWT'), 'each with the token');
  assert.ok(fake.log.some((x) => x.op === 'RefreshToken'), 'renewed with the refresh token, no new sign-in');
  assert.strictEqual(fake.log.filter((x) => x.op === 'tokenAuth').length, 2, 'only the two sign-ins of Connect');
  assert.deepStrictEqual(waits, [1000, 1000], 'a pause between pages');
  // By default a hundred a page, as the portal's own page asks.
  await reader.readCourses();
  assert.match(fake.log.filter((x) => x.path === '/api/sic-proxy/fetch-course/').pop().search, /page=1&per_page=100/);
  assert.ok(!fake.log.some((x) => x.method !== 'POST' || !['/graphql/v1/', '/api/sic-proxy/fetch-course/'].includes(x.path)), 'only the sign-in and the search are asked');
});

test('a page that fails is tried 3 times with a growing wait; one that still fails is passed over; five in a row stop and the next reading goes on from there', async (t) => {
  const { fake, reader, waits, dir } = await setup(t, { failPages: { 2: 2 }, deadPages: [3] });
  await reader.connect('Owner Demo');
  await reader.verify('ABC123', 'Owner Demo');
  const got = await reader.readCourses({ perPage: 3, backoffMs: [10, 20, 40] });
  assert.deepStrictEqual(got.failedPages, [3], 'page 2 read on its third try; page 3 passed over');
  assert.strictEqual(got.courses.length, COURSES.length - 3, 'every course but those of page 3');
  assert.ok(waits.includes(10) && waits.includes(20), 'the waits grow between tries');
  assert.strictEqual(fake.log.filter((x) => x.search === '?page=3&per_page=3').length, 3, 'page 3 tried 3 times');
  assert.ok(!fs.existsSync(path.join(dir, 'sic-progress.json')), 'a finished reading keeps no progress');
  // The site goes down from page 2: the reading stops after pages failing in a row (five by default; three here), keeps what it read,
  // and goes on from page 2.
  fake.state.deadPages = new Set([2, 3, 4, 5, 6, 7]);
  const cut = await reader.readCourses({ perPage: 3, backoffMs: [1, 1, 1], maxPages: 7, stopAfter: 3 });
  assert.strictEqual(cut.stopped, true);
  assert.strictEqual(cut.courses.length, 3, 'page 1 kept');
  const prog = JSON.parse(fs.readFileSync(path.join(dir, 'sic-progress.json'), 'utf8'));
  assert.strictEqual(prog.nextPage, 2);
  fake.state.deadPages = new Set();
  const asked = fake.log.length;
  const rest = await reader.readCourses({ perPage: 3, backoffMs: [1, 1, 1], maxPages: 7 });
  assert.strictEqual(rest.resumedFrom, 2);
  assert.strictEqual(rest.courses.length, COURSES.length, 'page 1 from before, the rest now');
  assert.ok(!fake.log.slice(asked).some((x) => x.search === '?page=1&per_page=3'), 'page 1 not asked again');
});

test('reading asks Admin to connect again when a code is wanted', async (t) => {
  const { fake, reader } = await setup(t);
  await reader.connect('Owner Demo');
  await reader.verify('ABC123', 'Owner Demo');
  // The portal forgets the session and the device: the reading signs in, is asked for a code, and stops.
  fake.state.tokens.clear(); fake.state.refresh.clear(); fake.state.verified.clear();
  await assert.rejects(reader.readCourses({ perPage: 3 }), (e) => e.needsCode && /asks for a new code/.test(e.message));
});

test('mapping: UK courses only, by university, open months as the next start among the seasons read, fees and dates', () => {
  const groups = R.sicGroups(COURSES);
  assert.ok(!groups.some((g) => g.name === 'Aarhus University'), 'Aarhus (Denmark) left out');
  assert.ok(groups.some((g) => g.name === 'Made-up University of Testshire'));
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
  // fee_year: a fee of the year before last is no fee (2021); last year's is shown with its year.
  const old = herts.courses.find((c) => c.name === 'MSc Old Fee Studies');
  assert.strictEqual(old.fee, '', 'a 2021 fee is left out');
  const thisYear = new Date().getFullYear();
  const last = R.fromSic([{ name: 'MSc Last Year', institute: 'X', intake: [{ month: 'May' }], fees: [{ currency: 'GBP', international: 15000, fee_year: String(thisYear - 1) }] }]);
  assert.strictEqual(last.courses[0].fee, `£15,000 a year (fee ${thisYear - 1})`);
  // A course that gives a year is read for that year only.
  const y = R.sicStarts({ intake: [{ month: 'January', status: 'Open', year: String(jan.year + 5) }, { month: 'Jan', status: 'Open', year: String(jan.year) }] });
  assert.deepStrictEqual(y.map((x) => x.start), [`January ${jan.year}`]);
});

// The coverage of an intake (universities with courses) in a facts folder.
const withCourses = (facts, season) => facts.list('', season).filter((u) => u.courseCount > 0).map((u) => u.name);

test('the weekly reading puts Study Info Centre INTO Universities: gaps filled, new universities added, typed pages kept, Activity per intake', async (t) => {
  const { createSicRefresh, linesOf } = require('../student-details/sic-refresh');
  const dir = tempDir('sr360-sic-refresh-', t);
  const facts = createFacts(dir);
  const may = IW.choices().find((p) => p.season === 'May');
  const before = withCourses(facts, may);
  const herts0 = facts.all().find((u) => u.name === 'University of Hertfordshire');
  const hertsCourses0 = herts0.profile.courses.map((c) => c.name);
  const lines = [];
  const reads = [];
  const ran = [];
  const sic = { connected: () => true, readCourses: async () => ({ courses: COURSES, pages: 2, failedPages: [], stopped: false }), markRead: (x) => reads.push(x), markProblem: () => {} };
  // Not connected: nothing read, nothing due.
  const off = createSicRefresh({ dir, facts, sic: { ...sic, connected: () => false } });
  assert.strictEqual(off.due(), false);
  const sr = createSicRefresh({ dir, facts, sic, record: (l) => lines.push(...l), onRun: (o) => ran.push(o) });
  assert.strictEqual(sr.due(), true, 'connected and never read: due');
  const out = await sr.run('test');
  assert.strictEqual(out.ok, true);
  assert.strictEqual(sr.due(), false, 'read: not due for a week');
  // A page of another partner: filled, its own courses kept, Study Info Centre's reading beside them.
  const herts = facts.all().find((u) => u.name === 'University of Hertfordshire');
  hertsCourses0.forEach((n) => assert.ok(herts.profile.courses.some((c) => c.name === n), `kept: ${n}`));
  assert.strictEqual(herts.profile.source.partner, herts0.profile.source.partner, 'its main partner unchanged');
  assert.ok(herts.profile.readings['Study Info Centre']);
  assert.ok(out.filled.includes('University of Hertfordshire') || out.same > 0);
  // A university not in Universities: added, read from Study Info Centre.
  const added = facts.all().find((u) => u.name === 'Made-up University of Testshire');
  assert.ok(added && added.profile && added.profile.source.partner === 'Study Info Centre');
  assert.ok(out.added.includes('Made-up University of Testshire'));
  // "Brunel University" is the page of that university (a new one here: the starter list has none), never a second page later.
  const brunel = facts.all().filter((u) => /brunel/i.test(u.name));
  assert.strictEqual(brunel.length, 1);
  // "Northumbria University London Campus" is read as "Northumbria University London" (one name rule; the starter list's nearest page).
  assert.ok(!facts.all().some((u) => /campus$/i.test(u.name)), 'no page named "... Campus"');
  // A page the team typed (own) keeps its own courses and stays its own; a season it lists no course of shows Study Info Centre's.
  const ulster0 = createFacts(tempDir('sr360-sic-own-', t)).all().find((u) => u.name === 'Ulster University');
  const ulster = facts.all().find((u) => u.name === 'Ulster University');
  assert.strictEqual(ulster.profile.own, true, 'still the team\'s own page');
  const jan = IW.choices()[0];
  assert.deepStrictEqual(FP.pageData(ulster, jan).courses.map((c) => c.name), FP.pageData(ulster0, jan).courses.map((c) => c.name), 'its January courses as typed');
  assert.deepStrictEqual(FP.pageData(ulster, may).courses.map((c) => c.name), ['MSc Made-up Computing'], 'April/May from Study Info Centre');
  assert.ok(out.filled.includes('Ulster University') && out.filled.includes('University of Roehampton'));
  // April/May: the universities with courses now, and the ones Study Info Centre added.
  const after = withCourses(facts, may);
  const gained = after.filter((n) => !before.includes(n)).sort();
  assert.ok(gained.length >= 3, `April/May gained ${gained.join(', ')}`);
  assert.ok(gained.some((n) => /brunel/i.test(n)), 'Brunel, added with its April/May course');
  // Activity: courses and universities per intake, and what was done in Universities.
  assert.match(lines[0], /^Study Info Centre read: \d+ UK courses of \d+ universities\. /);
  IW.readParts().forEach((p) => assert.match(lines[0], new RegExp(`${(p.title || p.label).replace('/', '\\/')}: \\d+ courses at \\d+ universities`)));
  assert.match(lines[1], /^In Universities: \d+ added \(.*Made-up University of Testshire.*\), \d+ filled in/);
  assert.strictEqual(reads.length, 1);
  assert.strictEqual(ran.length, 1);
  assert.strictEqual(Readings.fromSicRefresh(out).ok, true);
  // Read again: nothing doubled (the same pages found again by name).
  const n1 = facts.all().length;
  await sr.run('test');
  assert.strictEqual(facts.all().length, n1, 'no university added twice');
  // Sources lists it on a filled page; Coverage counts it as the main partner of its own pages and as "fills gaps" on others'.
  assert.ok(FP.sources(facts.get(herts.id)).some((s) => s.partner === 'Study Info Centre' && !s.main));
  const cov = CL.coverage({ universities: facts.all(), seasons: IW.choices(), list: (s) => facts.list('', s), pageData: (x, s) => FP.pageData(x, s) });
  assert.ok(cov.partners.some((p) => p.partner === 'Study Info Centre' && !p.fills && p.universities >= 1));
  assert.ok(cov.partners.some((p) => p.partner === 'Study Info Centre' && p.fills && p.universities >= 1));
  // The numbers this fixture adds per intake (for the report): universities with courses before and after.
  const report = IW.choices().map((s) => `${s.title}: ${withCourses(createFacts(tempDir('sr360-sic-base-', t)), s).length} -> ${withCourses(facts, s).length}`);
  console.log(`# fixture coverage (universities with courses) ${report.join('; ')}; added ${out.added.join(', ')}`);
  assert.strictEqual(typeof linesOf, 'function');
});

test('a reading that fails is told to Admin with what to do (answer 31)', async (t) => {
  const code = Readings.fromSicRefresh({ ok: false, needsCode: true, error: 'asks for a new code' });
  assert.strictEqual(code.ok, false);
  assert.match(code.todo, /Contacts and login, press Connect Study Info Centre/);
  const down = Readings.fromSicRefresh({ ok: false, error: 'Study Info Centre could not be reached (fetch failed).' });
  assert.strictEqual(down.kind, 'error');
  // Read in part: a warning with the numbers, not a failure (no notification).
  const pages = Readings.fromSicRefresh({ ok: true, courses: 500, universities: 40, pages: 10, failedPages: [1, 2, 3], stopped: false });
  assert.strictEqual(pages.ok, true);
  assert.match(pages.warnings[0].text, /read in part: 500 courses of 40 universities\. 3 of the 10 pages/);
  assert.match(Readings.fromSicRefresh({ ok: true, courses: 40, universities: 3, pages: 1, failedPages: [] }, 1000).warnings[0].text, /40 UK courses, 1000 at the reading before/);
  assert.match(Readings.fromSicRefresh({ ok: true, courses: 40, universities: 3, pages: 6, failedPages: [5, 6], stopped: true }).warnings[0].text, /stopped/);
  assert.strictEqual(Readings.fromSicRefresh({ ok: false, error: 'Study Info Centre listed no UK course.' }).ok, false, 'no course at all is a failure');
  assert.strictEqual(Readings.fromSicRefresh({ ok: false, login: true, error: 'Study Info Centre did not accept the login' }).kind, 'login');
  // The reading line is there for Admin (off until connected), and its Read now is Admin's only.
  const dir = tempDir('sr360-sic-health-', t);
  let on = false;
  const h = Readings.createReadingsHealth({ dir, enabled: { sic: () => on }, mail: async () => 'not-configured' });
  assert.strictEqual(h.list().find((r) => r.id === 'sic').state, 'off');
  on = true;
  assert.strictEqual(h.list().find((r) => r.id === 'sic').state, 'waiting');
  await h.ran('sic', pages);
  const row = h.list().find((r) => r.id === 'sic');
  assert.strictEqual(row.state, 'check', 'worked in part: to check, not failing');
  assert.match(row.warning.items[0].text, /read in part/);
  assert.deepStrictEqual(h.notices('owner').map((n) => n.kind), ['check'], 'told once as a thing to check, not as stopped working');
  await h.ran('sic', Readings.fromSicRefresh({ ok: false, error: 'Study Info Centre could not be reached (fetch failed).' }));
  assert.strictEqual(h.list().find((r) => r.id === 'sic').state, 'failing');
  assert.deepStrictEqual(h.notices('owner').map((n) => n.kind), ['failing', 'check'], 'a real failure tells Admin');
  const server = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'server.js'), 'utf8');
  assert.match(server, /urlPath === '\/api\/readings\/sic\/run'[\s\S]{0,120}if \(!hasAdminRights\(req\.user\)\) return sendJSON\(res, 403/);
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
