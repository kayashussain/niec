// The Thursday refresh (the owner, 20 Nov 2026): the universities' January 2027 courses are read again from Real Dreams (Route2Uni)
// and Adventus with the logins on their B2B cards. No real portal is reached here: the answers are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFacts } = require('../student-details/facts');
const { createPartnerRefresh, fromRoute2Uni, thursdayDue } = require('../student-details/partner-refresh');
const { tempDir } = require('./helpers/temp-dir');

const tmp = () => tempDir('sr360-refresh-');
const UNI = {
  entryRequirements: [{ courseLevelName: 'Postgraduate', criteria: ['Bachelor 55%'], gapAccepted: true, gapYearsAllowed: 'Up to 5 years' }],
  languageTests: [{ courseLevelName: 'Postgraduate', languageTestName: 'IELTS', requiredScore: '6.0 overall' }],
  feeStructures: [{ courseLevelName: 'Postgraduate', tuitionRange: [{ description: 'Gross fee', amount: 16000 }] }],
  scholarships: [], englishProficiency: [],
  intakePeriods: [{ intakeName: 'January 2027', deadlineInfo: 'Application deadline - 27 November 2026', active: true }],
  courses: [{ name: 'MSc Made Up Studies', courseLevelName: 'Postgraduate', intakeName: 'January 2027', cityName: 'London' }, { name: 'MSc Old Course', courseLevelName: 'Postgraduate', intakeName: 'September 2026' }],
};

test('a Route2Uni page becomes January 2027 courses, a requirement card per level and the dates', () => {
  const d = fromRoute2Uni(UNI);
  assert.deepStrictEqual(d.courses.map((c) => c.name), ['MSc Made Up Studies'], 'only January 2027');
  assert.strictEqual(d.levels[0].level, 'Postgraduate');
  assert.match(d.levels[0].english, /IELTS: 6.0/);
  assert.match(d.levels[0].tuition, /£16,000/);
  assert.deepStrictEqual(d.deadlines, ['Application deadline - 27 November 2026']);
});

test('it runs on Thursday from 2 a.m. office time, once that day', () => {
  const thu = new Date('2026-11-26T00:00:00Z'); // 5:45 a.m. in Kathmandu, a Thursday
  const wed = new Date('2026-11-25T06:00:00Z');
  assert.strictEqual(thursdayDue([{ at: '2026-11-19T01:00:00Z', ok: true }], thu), true);
  assert.strictEqual(thursdayDue([{ at: '2026-11-19T01:00:00Z', ok: true }], wed), false);
  assert.strictEqual(thursdayDue([{ at: '2026-11-25T23:30:00Z', ok: true }], thu), false, 'not twice the same day');
});

test('a refresh puts the fresh courses on the page, and an empty answer keeps the last ones', async () => {
  const dir = tmp();
  const facts = createFacts(dir);
  const pages = facts.refreshable().filter((p) => p.source.partner === 'Real Dreams').slice(0, 2);
  facts.refreshable = () => pages;
  const b2b = { all: () => [{ name: 'Real Dreams', applyUser: 'made-up@example.org', applyPassword: 'made-up' }] };
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push(url);
    if (/auth\/login/.test(url)) return new Response(JSON.stringify({ token: 't', type: 'Bearer' }), { status: 200 });
    const id = Number(/universities\/(\d+)/.exec(url)[1]);
    const empty = id === pages[1].source.r2u;
    return new Response(JSON.stringify({ data: empty ? { ...UNI, courses: [] } : UNI }), { status: 200 });
  };
  const before = facts.get(pages[1].id).profile.courses.length;
  pages[0].courseList = (pages[0].courseList || []).slice(0, 1); // a page with one course: a fresh answer of one course is not a drop
  const lines = [];
  const pr = createPartnerRefresh({ dir, facts, b2b, fetchImpl, record: (l) => lines.push(...l) });
  const out = await pr.run('test');
  assert.deepStrictEqual([out.read, out.kept, out.failed.length], [1, 1, 0]);
  assert.deepStrictEqual(facts.get(pages[0].id).profile.courses.map((c) => c.name), ['MSc Made Up Studies']);
  assert.strictEqual(facts.get(pages[1].id).profile.courses.length, before, 'an empty answer never empties a page');
  assert.ok(facts.get(pages[0].id).profile.logo, 'the pictures and logo stay');
  assert.ok(lines.some((l) => /1 universities updated/.test(l)), 'written in Activity');
  assert.ok(calls.every((u) => u.startsWith('https://portal.route2unigroup.com/')));
  assert.ok(pr.lastRun().ok);
});

test('without a login on the B2B card nothing is read and Activity says why', async () => {
  const dir = tmp();
  const facts = createFacts(dir);
  const lines = [];
  const pr = createPartnerRefresh({ dir, facts, b2b: { all: () => [] }, fetchImpl: async () => { throw new Error('no call expected'); }, record: (l) => lines.push(...l) });
  const out = await pr.run('test');
  assert.strictEqual(out.read, 0);
  assert.ok(lines.some((l) => /Real Dreams: no login/.test(l)) && lines.some((l) => /Adventus: no login/.test(l)) && lines.some((l) => /Apply Board/.test(l)));
});

test('a course is the same course at every partner, however its name is written (20 Nov 2026)', () => {
  const { courseKey } = require('../student-details/partner-refresh');
  assert.strictEqual(courseKey('Bachelor of Arts (Honours) - Accounting and Finance (NN41)'), courseKey('BA (Hons) Accounting and Finance'));
  assert.strictEqual(courseKey('Bachelor of Science (Hons) in Accounting and Financial Systems'), courseKey('BSc (Hons) Accounting and Financial Systems'));
  assert.notStrictEqual(courseKey('BSc (Hons) Nursing (Top-up)'), courseKey('BSc (Hons) Nursing'), 'a top-up is another course');
});

test('what one partner does not give is filled in from another, and nothing written is replaced', () => {
  const { fillIn } = require('../student-details/partner-refresh');
  const base = { levels: [{ level: 'Undergraduate', tuition: '£14,000 a year', academic: '', english: '', scholarship: '' }], courses: [{ name: 'Bachelor of Arts (Honours) - Accounting and Finance (NN41)', level: 'Undergraduate', fee: '£17,500 a year' }], deadlines: [] };
  const extra = { levels: [{ level: 'Undergraduate', tuition: '£99 a year', academic: 'Grade 12: 60%', english: 'IELTS: 6.0 overall', scholarship: 'Up to £6,000' }], courses: [{ name: 'BA (Hons) Accounting and Finance', level: 'Undergraduate', fee: '£1 a year', english: 'IELTS: 7 overall (no band below 7)', scholarship: '£2,000' }], deadlines: ['Apply by 4 Dec 2026'] };
  const out = fillIn(base, extra);
  assert.strictEqual(out.levels[0].tuition, '£14,000 a year', 'kept');
  assert.strictEqual(out.levels[0].academic, 'Grade 12: 60%');
  assert.strictEqual(out.levels[0].scholarship, 'Up to £6,000');
  assert.strictEqual(out.courses[0].fee, '£17,500 a year', 'kept');
  assert.strictEqual(out.courses[0].english, 'IELTS: 7 overall (no band below 7)');
  assert.strictEqual(out.courses[0].scholarship, '£2,000');
  assert.deepStrictEqual(out.deadlines, ['Apply by 4 Dec 2026']);
});

test('the Thursday refresh asks the other partners of a university for what is missing', async () => {
  const dir = tmp();
  const facts = createFacts(dir);
  const page = facts.refreshable().find((p) => p.source.partner === 'Apply Board' && p.others.some((o) => o.partner === 'Real Dreams'));
  assert.ok(page, 'an Apply Board page with Real Dreams beside it');
  facts.refreshable = () => [{ ...page, levels: page.levels.map((L) => ({ ...L, scholarship: '' })) }];
  const b2b = { all: () => [{ name: 'Real Dreams', applyUser: 'made-up@example.org', applyPassword: 'made-up' }] };
  const fetchImpl = async (url) => {
    if (/auth\/login/.test(url)) return new Response(JSON.stringify({ token: 't', type: 'Bearer' }), { status: 200 });
    return new Response(JSON.stringify({ data: { ...UNI, entryRequirements: [{ courseLevelName: 'Undergraduate', criteria: ['Made-up 60%'] }], scholarships: [{ courseLevelName: 'Undergraduate', amounts: ['Made-up £1,000'] }] } }), { status: 200 });
  };
  const out = await createPartnerRefresh({ dir, facts, b2b, fetchImpl }).run('test');
  assert.strictEqual(out.filled, 1);
  const ug = facts.get(page.id).profile.levels.find((L) => L.level === 'Undergraduate');
  assert.match(ug.scholarship, /Made-up £1,000/);
  assert.strictEqual(facts.get(page.id).profile.courses.length, page.courses, 'the courses stay those of the first partner');
});

// 11 Dec 2026 (the owner: "the Thursday fetching shouldn't skip any details"): no longer the whole page kept: merged course by course,
// every course the page had stays and the fresh course comes in.
test('version 1.1, per course since 11 Dec 2026: a partner answer with far fewer courses is merged, nothing lost, and Activity says so', async () => {
  const dir = tmp();
  const facts = createFacts(dir);
  const page = facts.refreshable().find((p) => p.source.partner === 'Real Dreams' && (p.courseList || []).length >= 4);
  facts.refreshable = () => [page];
  const before = facts.get(page.id).profile.courses.map((c) => c.name);
  const b2b = { all: () => [{ name: 'Real Dreams', applyUser: 'made-up@example.org', applyPassword: 'made-up' }] };
  const fetchImpl = async (url) => (/auth\/login/.test(url) ? new Response(JSON.stringify({ token: 't', type: 'Bearer' }), { status: 200 }) : new Response(JSON.stringify({ data: UNI }), { status: 200 }));
  const lines = [];
  const out = await createPartnerRefresh({ dir, facts, b2b, fetchImpl, record: (l) => lines.push(...l) }).run('test');
  assert.strictEqual(out.merged.length, 1);
  const names = facts.get(page.id).profile.courses.map((c) => c.name);
  before.forEach((n) => assert.ok(names.includes(n), `${n} stays`));
  assert.ok(names.includes('MSc Made Up Studies'), 'the fresh course comes in');
  assert.ok(lines.some((l) => /far fewer courses/.test(l)), 'written in Activity');
});

test('version 1.1: after a refused sign-in the next try is next Thursday, not in 3 hours', () => {
  const failed = [{ at: '2026-11-26T00:00:00Z', ok: false, loginFailed: true }]; // Thursday 26 Nov, 5:45 a.m. in Nepal
  assert.strictEqual(thursdayDue(failed, new Date('2026-11-26T06:00:00Z')), false, 'not again the same Thursday');
  assert.strictEqual(thursdayDue(failed, new Date('2026-11-29T06:00:00Z')), false, 'not on Sunday');
  assert.strictEqual(thursdayDue(failed, new Date('2026-12-03T00:00:00Z')), true, 'next Thursday from 2 a.m.');
  assert.strictEqual(thursdayDue([{ at: '2026-11-26T00:00:00Z', ok: false }], new Date('2026-11-26T04:00:00Z')), true, 'a network failure is tried again after 3 hours');
});

// Version 1.6, fix round 1 of the review: what the sign-in itself says decides the plain words Admin gets (readings-health.js). A
// refused login is marked as refused; a changed sign-in page and a fault of the partner's website are not, so Admin is not told to
// check a password that was never the cause. Made-up answers only.
test('a refused login, a changed sign-in page and a website fault are told apart', async () => {
  const R = require('../student-details/readings-health');
  const run = async (answer) => {
    const dir = tmp();
    const facts = createFacts(dir);
    const pages = facts.refreshable().filter((p) => p.source.partner === 'Real Dreams').slice(0, 1);
    facts.refreshable = () => pages;
    const b2b = { all: () => [{ name: 'Real Dreams', applyUser: 'made-up@example.org', applyPassword: 'made-up' }] };
    const out = await createPartnerRefresh({ dir, facts, b2b, fetchImpl: async () => answer() }).run('test');
    return { out, said: R.fromPartnerRefresh(out) };
  };
  const refused = await run(() => new Response(JSON.stringify({ message: 'Bad credentials' }), { status: 401 }));
  assert.deepStrictEqual([refused.out.sessionFailed[0].login, refused.out.loginFailed], [true, true]);
  const r2u = (said) => said.items.find((x) => /Real Dreams/.test(x.key)); // the page may also name another partner (no login here)
  assert.match(r2u(refused.said).todo, /Check the username and password on the Real Dreams card/);
  // 10 Dec 2026: Route2Uni's own answer is kept (its status and words, never the login), and Try again now is named.
  assert.match(r2u(refused.said).text, /answered 401: "Bad credentials"/);
  assert.doesNotMatch(r2u(refused.said).text, /made-up/);
  assert.match(r2u(refused.said).todo, /Try again now/);
  const fault = await run(() => new Response('oops', { status: 500 }));
  assert.deepStrictEqual([fault.out.sessionFailed[0].login, fault.out.loginFailed], [false, false], 'a fault of the website is tried again in 3 hours');
  assert.strictEqual(r2u(fault.said).kind, 'error');
  assert.doesNotMatch(r2u(fault.said).text + r2u(fault.said).todo, /refused|username and password/);
  const down = await run(() => { throw new TypeError('fetch failed'); });
  assert.deepStrictEqual([down.out.sessionFailed[0].login, down.out.loginFailed], [false, false]);
  assert.match(r2u(down.said).text, /could not be reached/);
});

test('an Adventus sign-in page without its form is "changed", not a refused login', async () => {
  const R = require('../student-details/readings-health');
  const dir = tmp();
  const facts = createFacts(dir);
  const pages = facts.refreshable().filter((p) => p.source.partner === 'Adventus').slice(0, 1);
  if (!pages.length) return; // no Adventus page in the starting data
  facts.refreshable = () => pages;
  const b2b = { all: () => [{ name: 'Adventus', applyUser: 'made-up@example.org', applyPassword: 'made-up' }] };
  const out = await createPartnerRefresh({ dir, facts, b2b, fetchImpl: async () => new Response('<html>a new page</html>', { status: 200 }) }).run('test');
  assert.deepStrictEqual([out.sessionFailed[0].login, out.sessionFailed[0].changed, out.loginFailed], [false, true, true]);
  const said = R.fromPartnerRefresh(out);
  assert.strictEqual(said.kind, 'changed');
  assert.doesNotMatch(said.text, /refused/);
});

// Fix round 2 of the review. Made-up answers only; the Adventus sign-in page gives its session cookie (as a real one does, to keep
// the form's token), so a cookie in the jar proves nothing: the answer to the form decides.
const adventusSite = ({ post, search }) => async (url, opts = {}) => {
  if (/auth\/login/.test(url)) return new Response(JSON.stringify({ token: 't', type: 'Bearer' }), { status: 200 });
  if (/portal\.route2unigroup\.com\/api\/universities/.test(url)) return new Response(JSON.stringify({ data: UNI }), { status: 200 });
  if (/adventus\.io\/admin\/login/.test(url) && (opts.method || 'GET') === 'GET') {
    return new Response('<form><input type="hidden" name="_token" value="made-up-token"></form>', { status: 200, headers: { 'Set-Cookie': 'laravel_session=made-up-session; path=/; domain=app.adventus.io; httponly' } });
  }
  if (/adventus\.io\/admin\/login/.test(url)) return post();
  if (/adventus\.io\/search/.test(url)) return search();
  return new Response('not here', { status: 404 });
};
const adventusPages = () => {
  const dir = tmp();
  const facts = createFacts(dir);
  // A Real Dreams page with fewer than 4 courses (a fresh answer of one course is then taken, not kept as "far fewer").
  const pages = [facts.refreshable().find((p) => p.source.partner === 'Real Dreams' && (p.courseList || []).length < 4), facts.refreshable().find((p) => p.source.partner === 'Adventus')];
  facts.refreshable = () => pages;
  const b2b = { all: () => [{ name: 'Real Dreams', applyUser: 'made-up@example.org', applyPassword: 'made-up' }, { name: 'Adventus', applyUser: 'made-up@example.org', applyPassword: 'made-up' }] };
  return { dir, facts, b2b };
};
const neverAsked = () => { throw new Error('never asked'); };

test('fix round 2: an Adventus login sent back to its sign-in page is a refused login, even with a session cookie', async () => {
  const R = require('../student-details/readings-health');
  const { dir, facts, b2b } = adventusPages();
  const fetchImpl = adventusSite({ post: () => new Response('', { status: 302, headers: { Location: 'https://app.adventus.io/admin/login', 'Set-Cookie': 'laravel_session=another-made-up; path=/; domain=app.adventus.io' } }), search: neverAsked });
  const out = await createPartnerRefresh({ dir, facts, b2b, fetchImpl }).run('test');
  const adv = out.sessionFailed.find((s) => s.partner === 'Adventus');
  assert.deepStrictEqual([adv && adv.login, out.loginFailed], [true, true], 'marked refused: the next try waits for next Thursday');
  const said = R.fromPartnerRefresh(out);
  assert.strictEqual(said.ok, false, 'Real Dreams read well, the refused Adventus login is still told');
  const item = said.items.find((x) => x.key === 'login:Adventus');
  assert.match(item.text, /Adventus login on the Adventus B2B card was refused/);
  assert.match(item.todo, /check the username and password on the Adventus card/i);
  // A 422 (the form's own "these details are wrong") is refused too.
  const again = adventusPages();
  const out2 = await createPartnerRefresh({ ...again, fetchImpl: adventusSite({ post: () => new Response('{}', { status: 422 }), search: neverAsked }) }).run('test');
  assert.strictEqual(out2.sessionFailed.find((s) => s.partner === 'Adventus').login, true);
});

test('fix round 2: an Adventus login taken (sent on to its own page) is not refused', async () => {
  const { dir, facts, b2b } = adventusPages();
  const fetchImpl = adventusSite({ post: () => new Response('', { status: 302, headers: { Location: 'https://app.adventus.io/admin/dashboard' } }), search: () => new Response(JSON.stringify({ data: { results: { data: [], last_page: 1 } } }), { status: 200 }) });
  const out = await createPartnerRefresh({ dir, facts, b2b, fetchImpl }).run('test');
  assert.deepStrictEqual([out.sessionFailed, out.loginFailed], [[], false]);
  assert.ok(out.reads.Adventus.asked >= 1 && out.reads.Adventus.failed === 0, 'asked, none failed');
});

test('fix round 2: a partner that signs in but whose every reading fails is told, even when another partner read well', async () => {
  const R = require('../student-details/readings-health');
  const { dir, facts, b2b } = adventusPages();
  // Adventus takes the login, then sends its sign-in page back in place of each search answer (the session was not accepted).
  const fetchImpl = adventusSite({ post: () => new Response('', { status: 302, headers: { Location: '/admin' } }), search: () => new Response('<!DOCTYPE html><html>sign in</html>', { status: 200 }) });
  const out = await createPartnerRefresh({ dir, facts, b2b, fetchImpl }).run('test');
  assert.strictEqual(out.read, 1, 'Real Dreams read well');
  assert.ok(out.reads.Adventus.asked >= 1 && out.reads.Adventus.failed === out.reads.Adventus.asked, 'every Adventus reading failed');
  const said = R.fromPartnerRefresh(out);
  assert.strictEqual(said.ok, false, 'not a good run');
  const item = said.items.find((x) => x.key === 'read:Adventus');
  assert.ok(item, 'one problem for Adventus');
  assert.strictEqual(item.kind, 'error');
  assert.match(item.text, /Adventus took the login, but (the university|all \d+ universities) asked could not be read: it sent back a page in place of the data/);
  assert.match(item.todo, /login on the Adventus card is not the cause/);
  // A search answering 500 is a fault of the website, in plain words.
  const again = adventusPages();
  const out2 = await createPartnerRefresh({ ...again, fetchImpl: adventusSite({ post: () => new Response('', { status: 302, headers: { Location: '/admin' } }), search: () => new Response('oops', { status: 500 }) }) }).run('test');
  const item2 = R.fromPartnerRefresh(out2).items.find((x) => x.key === 'read:Adventus');
  assert.match(item2.text, /Adventus answered 500/);
  assert.match(item2.todo, /tried again next Thursday/);
});

test('fix round 2: one university out of many failing at a partner stays in Activity only', () => {
  const R = require('../student-details/readings-health');
  const said = R.fromPartnerRefresh({ ok: true, read: 9, failed: ['Made-up University (Real Dreams): Route2Uni answered 404'], sessionFailed: [], noLogin: [], shrunk: [], reads: { 'Real Dreams': { asked: 10, failed: 1, error: 'Route2Uni answered 404' } } });
  assert.deepStrictEqual(said, { ok: true });
  const half = R.fromPartnerRefresh({ ok: true, read: 2, failed: [], sessionFailed: [], noLogin: [], shrunk: [], reads: { 'Real Dreams': { asked: 4, failed: 2, error: 'Route2Uni answered 404' } } });
  assert.match(half.items[0].text, /2 of the 4 universities asked could not be read/);
});

// 10 Dec 2026: Route2Uni's new sign-in answers 200 with the person's details and sets the session as an HttpOnly cookie
// (access_token), with no token in the answer. The refresh reads with that cookie; a 200 with neither is "changed", not "refused".
test('Route2Uni: the session cookie of the new sign-in is used; no session at all is a changed sign-in', async () => {
  const R = require('../student-details/readings-health');
  const seen = [];
  const run = async (login) => {
    const dir = tmp();
    const facts = createFacts(dir);
    const pages = facts.refreshable().filter((p) => p.source.partner === 'Real Dreams').slice(0, 1);
    facts.refreshable = () => pages;
    const b2b = { all: () => [{ name: 'Real Dreams', applyUser: 'made-up@example.org', applyPassword: 'made-up' }] };
    const fetchImpl = async (url, opts = {}) => {
      if (/auth\/login/.test(url)) return login();
      seen.push((opts.headers || {}).Cookie || (opts.headers || {}).Authorization || '');
      return new Response(JSON.stringify({ status: 'success', data: { courses: [], intakePeriods: [] } }), { status: 200 });
    };
    const out = await createPartnerRefresh({ dir, facts, b2b, fetchImpl }).run('test');
    return { out, said: R.fromPartnerRefresh(out) };
  };
  const cookie = await run(() => new Response(JSON.stringify({ id: 1, email: 'made-up@example.org', role: 'agent', name: 'Made Up', mustChangePassword: false }), { status: 200, headers: { 'Set-Cookie': 'access_token=made-up-session; Path=/; HttpOnly' } }));
  assert.strictEqual(cookie.out.loginFailed, false, 'not refused');
  assert.deepStrictEqual(cookie.out.sessionFailed, []);
  assert.ok(seen.some((h) => h === 'access_token=made-up-session'), 'the university is read with the session cookie');
  const none = await run(() => new Response(JSON.stringify({ id: 1, email: 'made-up@example.org' }), { status: 200 }));
  const s = none.out.sessionFailed[0];
  assert.deepStrictEqual([s.login, s.changed], [false, true], 'a 200 with no session is a changed sign-in, never a refused login');
});

// 10 Dec 2026: a run cut off by a host restart (its mark left, nothing written) is run again by the next server, once the mark is
// older than 40 minutes, at most 3 tries in a row; a finished run removes the mark.
test('a refresh cut off by a restart is run again, at most 3 times', async () => {
  const dir = tmp();
  const facts = createFacts(dir);
  facts.refreshable = () => [];
  const b2b = { all: () => [] };
  let t = Date.parse('2026-12-10T08:00:00Z');
  const mk = () => createPartnerRefresh({ dir, facts, b2b, fetchImpl: async () => new Response('{}', { status: 200 }), now: () => new Date(t) });
  const file = path.join(dir, 'partner-refresh.json');
  fs.writeFileSync(file, JSON.stringify({ runs: [], inProgress: { started: '2026-12-10T07:41:00Z', by: 'admin', tries: 1 } }));
  const a = mk();
  t = Date.parse('2026-12-10T08:00:00Z');
  assert.strictEqual(a.interrupted(), false, 'not yet 40 minutes: another copy may still be reading');
  t = Date.parse('2026-12-10T08:30:00Z');
  assert.strictEqual(a.interrupted(), true);
  await a.run('resume');
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.strictEqual(after.inProgress, undefined, 'the finished run removes the mark');
  assert.strictEqual(after.runs[0].by, 'resume');
  fs.writeFileSync(file, JSON.stringify({ runs: [], inProgress: { started: '2026-12-10T07:00:00Z', by: 'resume', tries: 3 } }));
  assert.strictEqual(mk().interrupted(), false, 'three tries in a row: not tried again');
});

// Deep review 5 (10 Dec 2026): "at most 3 tries" holds for the Thursday schedule too. A run that breaks the server every time left its
// mark at 3 tries, and the schedule (no good reading for 8 days, nothing written by a run that never ends) started it again every half
// hour, each start counting from 1. Now the schedule counts on from the mark and waits while 3 tries in a row broke (a week at most);
// Admin's Try again now still starts it at once.
test('a run that breaks the server 3 times is not started again by the schedule every half hour', async () => {
  const dir = tmp();
  const facts = createFacts(dir);
  facts.refreshable = () => [];
  const b2b = { all: () => [] };
  let t = Date.parse('2026-12-10T09:00:00Z');
  const mk = () => createPartnerRefresh({ dir, facts, b2b, fetchImpl: async () => new Response('{}', { status: 200 }), now: () => new Date(t) });
  const file = path.join(dir, 'partner-refresh.json');
  fs.writeFileSync(file, JSON.stringify({ runs: [], inProgress: { started: '2026-12-10T07:00:00Z', by: 'resume', tries: 3 } }));
  assert.strictEqual(mk().due(), false, 'three broken tries in a row: the schedule waits');
  t = Date.parse('2026-12-18T09:00:00Z');
  assert.strictEqual(mk().due(), true, 'a week later it is tried once more');
  // A scheduled run over a mark counts on from it (it is the next try), so a crash then leaves 4, not 1.
  fs.writeFileSync(file, JSON.stringify({ runs: [], inProgress: { started: '2026-12-10T07:00:00Z', by: 'resume', tries: 2 } }));
  let seen = null;
  const facts2 = { ...facts, refreshable: () => { seen = JSON.parse(fs.readFileSync(file, 'utf8')).inProgress; return []; } };
  await createPartnerRefresh({ dir, facts: facts2, b2b, fetchImpl: async () => new Response('{}', { status: 200 }), now: () => new Date(t) }).run('schedule');
  assert.strictEqual(seen.tries, 3, 'the schedule counts on from the mark');
  fs.writeFileSync(file, JSON.stringify({ runs: [], inProgress: { started: '2026-12-10T07:00:00Z', by: 'resume', tries: 3 } }));
  await createPartnerRefresh({ dir, facts: facts2, b2b, fetchImpl: async () => new Response('{}', { status: 200 }), now: () => new Date(t) }).run('admin');
  assert.strictEqual(seen.tries, 1, "Admin's Try again now starts afresh");
});
