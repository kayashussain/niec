// The Universities readers made strong (the owner, 11 Dec 2026: "make that fetching system very strong ... the Thursday fetching
// shouldn't skip any details, it should work like hell"). No real portal or website is reached: every answer is made up here.
//   - every request tried up to 3 times (fetch-retry.js), never a refused login;
//   - Adventus read to its true last page; a page that breaks fails the university (it keeps what it has), never a cut list;
//   - a university whose partner lists far fewer courses is merged course by course (nothing lost), a WARNING to check, never
//     "stopped working" (the 6 universities of the 11:44 reading: Chester 181 -> 57 ...);
//   - a run cut off goes on from its resume point; Universities written once for the whole reading;
//   - Route2Uni's own dates (applicationDeadline, casDeadline ...) taken, and a 2026 intake never read as 2027;
//   - a report per partner in Activity; course pages and sitemaps that do not answer never wipe what was found;
//   - a pathway college's own page gives its routes' fee and entry where the card names the route (Bradford's college).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { retrying } = require('../student-details/fetch-retry');
const PR = require('../student-details/partner-refresh');
const R = require('../student-details/readings-health');
const IW = require('../student-details/intake-window');
const FP = require('../student-details/fact-present');
const { tempDir } = require('./helpers/temp-dir');

const parts = IW.readParts();
const [jan, may, sep] = [parts[0], parts.find((p) => p.season === 'May'), parts.find((p) => p.season === 'September')];
const first = jan.starts[0]; // "January 2027"
const sepStart = sep.starts[0];
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const tmp = () => tempDir('sr360-readers-');

test('a request is tried 3 times on no answer, busy or a fault of the website; never on a refusal or a page that is gone', async () => {
  let n = 0;
  const flaky = retrying(async () => { n += 1; if (n === 1) throw new Error('fetch failed'); if (n === 2) return new Response('busy', { status: 503 }); return new Response('ok'); }, { waits: [0, 0] });
  assert.strictEqual(await (await flaky('https://example.org/')).text(), 'ok');
  assert.strictEqual(n, 3);
  for (const status of [401, 403, 404, 422]) {
    let k = 0;
    const once = retrying(async () => { k += 1; return new Response('', { status }); }, { waits: [0, 0] });
    assert.strictEqual((await once('https://example.org/')).status, status);
    assert.strictEqual(k, 1, `${status} is not tried again`);
  }
  let m = 0;
  const down = retrying(async () => { m += 1; throw new Error('ECONNRESET'); }, { waits: [0, 0] });
  await assert.rejects(down('https://example.org/'), /ECONNRESET/);
  assert.strictEqual(m, 3, 'the error after the third try is what the reader gets');
});

// ---- a stand-in Universities with the pages the test chooses ----
function fakeFacts(pages) {
  const store = new Map(pages.map((p) => [p.id, { ...p }]));
  const calls = { many: 0 };
  return {
    calls,
    refreshable: () => [...store.values()].map((p) => ({ ...p, courses: p.courseList.length })),
    refreshMany(writes, readingsOnly) {
      calls.many += 1;
      writes.forEach((w) => { const p = store.get(w.id); store.set(w.id, { ...p, courseList: w.page.courses, levels: w.page.levels, deadlines: w.page.deadlines, readings: w.readings }); });
      calls.readingsOnly = readingsOnly.length;
      return { updated: writes.length };
    },
    refreshProfile() { throw new Error('Universities is written once, with refreshMany'); },
    get: (id) => store.get(id),
  };
}
const courses = (n, start, prefix = 'MSc Course') => Array.from({ length: n }, (_, i) => ({ name: `${prefix} ${i + 1}`, level: 'Postgraduate', start }));
const b2b = { all: () => [{ name: 'Real Dreams', applyUser: 'made-up@example.org', applyPassword: 'made-up' }, { name: 'Adventus', applyUser: 'made-up@example.org', applyPassword: 'made-up' }] };
const r2uUni = (list) => ({ entryRequirements: [], languageTests: [], feeStructures: [{ courseLevelName: 'Postgraduate', tuitionRange: [{ description: 'Gross fee', amount: 16000 }] }], scholarships: [], englishProficiency: [], intakePeriods: [{ intakeName: first, applicationDeadline: '2026-12-20', casDeadline: '2027-01-05' }], courses: list.map((c) => ({ name: c.name, courseLevelName: 'Postgraduate', intakeName: c.start, cityName: 'Chester' })) });
const advCourse = (name, start) => ({ course_name: name, studylevel_filter_group: 'Postgraduate', cost_amount: 15000, course_cost_currency: 'GBP', course_duration: 12, course_duration_unit: 'months', entry_requirement: [{ type: 'language', meta: [{ ielts_academic: { overall_score: 6.5 } }] }], intakes: [{ name: start, term_start: '', application_close: '2027-07-31' }], campuses: [{ name: 'Main' }] });
// A made-up partner world: Route2Uni and the Adventus search, each answer built by the test.
function partners({ r2u, adventusPages, onAdventus = () => {} }) {
  return async (url, opts = {}) => {
    if (/route2unigroup\.com\/api\/auth\/login/.test(url)) return json({ token: 't', type: 'Bearer' });
    if (/route2unigroup\.com\/api\/universities\/(\d+)/.test(url)) return r2u(url);
    if (/adventus\.io\/admin\/login/.test(url) && (opts.method || 'GET') === 'GET') return new Response('<input type="hidden" name="_token" value="t">', { status: 200 });
    if (/adventus\.io\/admin\/login/.test(url)) return new Response('', { status: 302, headers: { Location: 'https://app.adventus.io/admin/dashboard' } });
    if (/adventus\.io\/search\/course\/results\?page=(\d+)/.test(url)) { const page = Number(/page=(\d+)/.exec(url)[1]); onAdventus(page); return adventusPages(page); }
    return new Response('not here', { status: 404 });
  };
}

test('the Chester case: Route2Uni lists January only, Adventus the later seasons: nothing kept back, nothing lost, no warning', async () => {
  const dir = tmp();
  const old = [...courses(57, first, 'MSc January'), ...courses(124, sepStart, 'MSc September')];
  const facts = fakeFacts([{ id: 'chester', name: 'University of Chester', source: { partner: 'Real Dreams', r2u: 1 }, others: [{ partner: 'Adventus', adv: [{ id: 9 }] }], courseList: old, levels: [], deadlines: [] }]);
  const fetchImpl = partners({
    r2u: () => json({ data: r2uUni(courses(57, first, 'MSc January')) }),
    adventusPages: () => json({ data: { results: { last_page: 1, data: courses(124, sepStart, 'MSc September').map((c) => ({ _source: advCourse(c.name, sepStart) })) } } }),
  });
  const out = await PR.createPartnerRefresh({ dir, facts, b2b, fetchImpl }).run('test');
  assert.strictEqual(out.merged.length, 0, 'the page with the other partner\'s seasons is as large as before: not a drop');
  assert.strictEqual(facts.get('chester').courseList.length, 181);
  assert.strictEqual(facts.calls.many, 1, 'Universities written once for the whole reading');
  const said = R.fromPartnerRefresh(out);
  assert.strictEqual(said.ok, true);
  assert.ok(!said.warnings);
});

test('far fewer courses at the partner: merged course by course (every new course in, every old one kept), told as a WARNING, not "stopped working"', async () => {
  const dir = tmp();
  const old = courses(90, first, 'BA Old'); // the same season as the fresh answer (another season it does not list would be filled from the page)
  const facts = fakeFacts([{ id: 'bath', name: 'Bath Spa University', source: { partner: 'Real Dreams', r2u: 2 }, others: [], courseList: old, levels: [], deadlines: [] }]);
  const fresh = [{ name: 'BA Brand New', start: first }];
  const fetchImpl = partners({ r2u: () => json({ data: r2uUni(fresh) }), adventusPages: () => json({}) });
  const lines = [];
  const out = await PR.createPartnerRefresh({ dir, facts, b2b, fetchImpl, record: (l) => lines.push(...l) }).run('test');
  assert.strictEqual(out.merged.length, 1);
  const names = facts.get('bath').courseList.map((c) => c.name);
  assert.strictEqual(names.length, 91, 'the 90 courses stay and the new one comes in');
  assert.ok(names.includes('BA Brand New'));
  assert.ok(lines.some((l) => /Merged course by course/.test(l) && /Bath Spa University/.test(l)));
  // Readings health: a warning to check, never a stopped reading; a notification, no email.
  const said = R.fromPartnerRefresh(out);
  assert.strictEqual(said.ok, true, 'the reading worked');
  assert.strictEqual(said.warnings.length, 1);
  const mails = [];
  const h = R.createReadingsHealth({ dir, mail: async (m) => { mails.push(m); return 'sent'; } });
  await h.ran('partners', said);
  const st = h.list().find((r) => r.id === 'partners');
  assert.strictEqual(st.state, 'check');
  assert.ok(st.lastGood, 'a good run');
  const [n] = h.notices('owner');
  assert.match(n.title, /Thursday partner refresh: read, 1 university to check/);
  assert.doesNotMatch(n.title, /stopped working/);
  assert.match(n.text, /nothing was lost/);
  assert.strictEqual(mails.length, 0, 'no email: the reading did not stop');
  await h.ran('partners', said);
  assert.strictEqual(h.notices('owner').length, 1, 'the same warning is not told twice');
  await h.ran('partners', { ok: true });
  assert.strictEqual(h.list().find((r) => r.id === 'partners').state, 'ok');
});

test('Adventus is read to its true last page (past the old 40-page stop); a page that breaks fails the university, never a cut list', async () => {
  const dir = tmp();
  const old = courses(10, first, 'MSc Old');
  const page = { id: 'big', name: 'Big University', source: { partner: 'Adventus', adv: [{ id: 1 }] }, others: [], courseList: old, levels: [], deadlines: [] };
  const LAST = 45;
  const seen = [];
  const site = (bad) => partners({ r2u: () => json({}), onAdventus: (p) => seen.push(p), adventusPages: (p) => (p === bad ? new Response('<html>oops</html>', { status: 200 }) : json({ data: { results: { last_page: LAST, data: [{ _source: advCourse(`MSc Page ${p}`, first) }] } } })) });
  const facts = fakeFacts([page]);
  const out = await PR.createPartnerRefresh({ dir, facts, b2b, fetchImpl: site(0) }).run('test');
  assert.strictEqual(Math.max(...seen), LAST, 'every page to the last');
  assert.strictEqual(out.report.Adventus.courses, LAST);
  assert.ok(facts.get('big').courseList.some((c) => c.name === 'MSc Page 45'));
  const facts2 = fakeFacts([page]);
  const out2 = await PR.createPartnerRefresh({ dir: tmp(), facts: facts2, b2b, fetchImpl: site(20) }).run('test');
  assert.strictEqual(facts2.get('big').courseList.length, 10, 'the page keeps what it had');
  assert.ok(out2.failed.some((x) => /Big University/.test(x)), 'and says so');
  assert.strictEqual(out2.report.Adventus.failed, 1);
});

test('a page answering 503 twice is read on the third try, and the report counts the tries again (0 universities failed)', async () => {
  const dir = tmp();
  const facts = fakeFacts([{ id: 'u', name: 'Retry University', source: { partner: 'Real Dreams', r2u: 3 }, others: [], courseList: [], levels: [], deadlines: [] }]);
  let k = 0;
  const fetchImpl = partners({ r2u: (url) => { if (/activeIntake=true/.test(url)) { k += 1; if (k < 3) return new Response('busy', { status: 503 }); } return json({ data: r2uUni([{ name: 'MSc Third Time', start: first }]) }); }, adventusPages: () => json({}) });
  const lines = [];
  const out = await PR.createPartnerRefresh({ dir, facts, b2b, fetchImpl, record: (l) => lines.push(...l) }).run('test');
  assert.strictEqual(out.read, 1);
  assert.deepStrictEqual([out.report['Real Dreams'].universities, out.report['Real Dreams'].retried, out.report['Real Dreams'].failed], [1, 2, 0]);
  assert.ok(lines.some((l) => /Route2Uni \(Real Dreams\): 1 universities read, 1 courses read, 0 details filled in from it, 2 requests tried again, 0 universities not read after 3 tries/.test(l)), 'the report per partner in Activity');
});

test('a run cut off by a restart goes on from its resume point: the universities already read are not asked again', async () => {
  const dir = tmp();
  const pages = ['a', 'b', 'c'].map((id) => ({ id, name: `University ${id}`, source: { partner: 'Real Dreams', r2u: id.charCodeAt(0) }, others: [], courseList: [], levels: [], deadlines: [] }));
  const runId = '2026-12-10T07:00:00.000Z';
  fs.writeFileSync(path.join(dir, 'partner-refresh.json'), JSON.stringify({ runs: [], inProgress: { started: runId, by: 'schedule', tries: 1, runId } }));
  const done = { id: 'a', name: 'University a', partner: 'Real Dreams', fresh: { levels: [], courses: [{ name: 'MSc From Before', level: 'Postgraduate', start: first }], deadlines: [] }, extras: [], failed: [], tally: { 'Real Dreams': { asked: 1, failed: 0, error: '' } } };
  fs.writeFileSync(path.join(dir, 'partner-refresh-progress.jsonl'), `${JSON.stringify({ runId })}\n${JSON.stringify({ page: done })}\n`);
  const facts = fakeFacts(pages);
  const asked = [];
  const fetchImpl = partners({ r2u: (url) => { asked.push(Number(/universities\/(\d+)/.exec(url)[1])); return json({ data: r2uUni([{ name: 'MSc Fresh', start: first }]) }); }, adventusPages: () => json({}) });
  const out = await PR.createPartnerRefresh({ dir, facts, b2b, fetchImpl, now: () => new Date('2026-12-10T08:00:00Z') }).run('resume');
  assert.ok(!asked.includes('a'.charCodeAt(0)), 'University a is not asked again');
  assert.ok(asked.includes('b'.charCodeAt(0)) && asked.includes('c'.charCodeAt(0)));
  assert.strictEqual(out.resumed, 1);
  assert.strictEqual(facts.get('a').courseList[0].name, 'MSc From Before', 'its reading from before the restart is written');
  assert.strictEqual(out.read, 3);
  assert.ok(!fs.existsSync(path.join(dir, 'partner-refresh-progress.jsonl')), 'the resume point goes when the run is written');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'partner-refresh.json'), 'utf8')).inProgress, undefined);
});

test("Route2Uni: an intake's own dates are taken (each course its application deadline); a 2026 intake is never read as 2027", () => {
  const u = {
    intakePeriods: [
      { intakeName: first, applicationDeadline: '2026-12-20T23:59:59Z', casDeadline: '2027-01-05', interviewDeadline: '2026-12-28' },
      { intakeName: 'September 2026', applicationDeadline: '2026-08-01' },
      { intakeName: 'May 2026', applicationDeadline: '2026-04-01' },
    ],
    courses: [
      { programName: 'MSc Named As Program', courseLevelName: 'Postgraduate', intakeName: first, cityName: 'London', duration: 12 },
      { name: 'MSc Past September', courseLevelName: 'Postgraduate', intakeName: 'September 2026' },
      { name: 'MSc Past May', courseLevelName: 'Postgraduate', intakeName: 'May 2026' },
    ],
  };
  const d = PR.fromRoute2Uni(u);
  assert.deepStrictEqual(d.courses.map((c) => c.name), ['MSc Named As Program'], 'September 2026 and May 2026 are not 2027 intakes');
  assert.strictEqual(d.courses[0].deadline, '20 Dec 2026');
  assert.strictEqual(d.courses[0].duration, '12 months');
  assert.ok(d.deadlines.includes('Application deadline: 20 Dec 2026') && d.deadlines.includes('CAS deadline: 5 Jan 2027') && d.deadlines.includes('Interview deadline: 28 Dec 2026'));
  assert.ok(!d.deadlines.some((l) => /2026: |Aug 2026|Apr 2026/.test(l) && !/Dec 2026/.test(l)), 'no date of a past intake');
});

test('Adventus: an English score written as a plain number is taken, not dropped', () => {
  const d = PR.fromAdventus([advCourse('MSc Plain Score', first)]);
  assert.match(d.courses[0].english, /IELTS: 6.5 overall/);
  assert.match(d.levels[0].english, /IELTS: 6.5 overall/);
});

test("a pathway college's own page: a route's fee and entry come from the card that names the route; nothing guessed where none does", () => {
  const ubic = [{ level: 'Undergraduate', academic: 'Grade 12th 50% overall or GPA 2.0 (IYZ)\nGrade 12th 55% overall or GPA 2.2 (IY1)', english: 'Academic IELTS 5.5/5.5', tuition: 'Pathway: £15,955 - £16,475\nUniversity: £16,100 - £16,890' },
    { level: 'Postgraduate', academic: 'Pass Bachelor Degree for IIM Term 1 & 2', english: 'Term 1: Academic IELTS 6.0/5.5', tuition: 'IIM Term 1: £9,025' }];
  assert.match(FP.levelCard(ubic, 'International Foundation Year').tuition, /Pathway: £15,955/);
  assert.match(FP.levelCard(ubic, 'International Year One').academic, /IY1/);
  assert.match(FP.levelCard(ubic, 'Pre-Masters').tuition, /IIM Term 1/);
  const dundee = [{ level: 'Undergraduate - International Year Zero/One', tuition: 'IS1 : £18995' }];
  assert.ok(FP.levelCard(dundee, 'International Year One'), 'Zero/One covers Year One');
  // Sheffield Hallam's own page: undergraduate degrees, cards for the pathway routes only: no card is taken for them.
  const shu = [{ level: 'International Foundation Program (IFP)', english: 'UKVI IELTS 4.5' }, { level: 'International Year One (IY1)', english: 'IELTS 5.5' }];
  assert.strictEqual(FP.levelCard(shu, 'Undergraduate'), null);
  // A university card that does not name the route gives nothing.
  assert.strictEqual(FP.levelCard([{ level: 'Undergraduate', tuition: '£17,000', academic: 'Grade 12 60%' }], 'International Foundation Year'), null);
});

test('a course page that does not answer keeps the warning it had (it does not drop off the list until next week)', async () => {
  const { createCourseWatch } = require('../student-details/course-watch');
  const dir = tmp();
  const uni = { id: 'a02ac3cf82dd', name: 'University of West London' };
  const key = `${uni.id}|msc finance`;
  fs.writeFileSync(path.join(dir, 'course-watch.json'), JSON.stringify({ lastRun: '', checks: { [key]: { university: uni.name, course: 'MSc Finance', link: 'https://www.uwl.ac.uk/b', status: 'inactive', confirmed: false, note: 'The page is gone (the website answered 404).', checkedAt: '2026-11-01T00:00:00.000Z' } } }));
  let tries = 0;
  const fetchFn = async () => { tries += 1; throw new Error('fetch failed'); };
  const watch = createCourseWatch({ dir, getIndex: () => [{ universityId: uni.id, university: uni.name, course: 'MSc Finance', link: 'https://www.uwl.ac.uk/b', linkIsCourse: true }], facts: { all: () => [uni] }, finder: null, courseLinks: { remember() {} }, fetchFn, pauseMs: 0 });
  const r = await watch.run();
  assert.strictEqual(tries, 3, 'tried 3 times');
  assert.strictEqual(r.unreachable, 1);
  assert.deepStrictEqual(watch.warnings().map((w) => w.status), ['inactive'], 'the warning stays');
});

test("a sitemap the website named that does not answer: its links are kept and no course is called missing; a run reaches many universities", async () => {
  const { createCourseSitemaps } = require('../student-details/course-sitemap');
  const dir = tmp();
  const unis = Array.from({ length: 5 }, (_, i) => ({ id: `u${i}`, name: `U${i}`, website: `https://www.u${i}.ac.uk/`, courses: 'MSc Finance\nMSc Law' }));
  fs.writeFileSync(path.join(dir, 'course-sitemaps.json'), JSON.stringify({ runs: [], universities: { u0: { name: 'U0', at: '', missing: ['MSc Old Missing'] } } }));
  const fetchImpl = async (url) => {
    if (/robots\.txt/.test(url)) return new Response('', { status: 404 });
    if (/www\.u0\.ac\.uk\/sitemap\.xml/.test(url)) return new Response('<sitemapindex><sitemap><loc>https://www.u0.ac.uk/courses-sitemap.xml</loc></sitemap><sitemap><loc>https://www.u0.ac.uk/pages.xml</loc></sitemap></sitemapindex>');
    if (/u0\.ac\.uk\/courses-sitemap\.xml/.test(url)) return new Response('down', { status: 500 });
    if (/u0\.ac\.uk\/pages\.xml/.test(url)) return new Response('<urlset><url><loc>https://www.u0.ac.uk/courses/msc-finance</loc></url></urlset>');
    if (/www\.u\d\.ac\.uk\/sitemap\.xml/.test(url)) return new Response('<urlset><url><loc>https://www.u1.ac.uk/courses/msc-finance</loc></url></urlset>'.replace('u1', /u(\d)/.exec(url)[0]));
    return new Response('', { status: 404 });
  };
  const links = { all: () => ({}), rememberMany() {} };
  const sm = createCourseSitemaps({ dir, facts: { all: () => unis }, courseLinks: links, fetchImpl, pause: 0, universitiesPerRun: 5 });
  const r = await sm.run({ atLeast: 1 });
  assert.strictEqual(r.visited, 5, 'not stopped after the first few courses');
  const st = sm.status().universities;
  assert.deepStrictEqual(st.u0.missing, ['MSc Old Missing'], 'a partial list calls nothing new missing');
  assert.match(st.u0.error, /did not answer/);
  assert.deepStrictEqual(st.u1.missing, ['MSc Law'], 'a whole list does');
});

test('Coverage lists every university still missing something, with its dates and the partner it is read from; Apply Board shows its own age', () => {
  const CL = require('../student-details/course-list');
  const s = IW.choices()[0];
  const u = { id: 'x1', name: 'Gap University', profile: { own: false, source: { partner: 'Apply Board' }, readAt: new Date().toISOString(), levels: [{ level: 'Postgraduate', tuition: '£15,000' }], courses: [{ name: 'MSc A', level: 'Postgraduate', start: s.starts[0] }] }, intakes: [] };
  const cov = CL.coverage({ universities: [u], seasons: [s], list: () => [{ id: 'x1', courseCount: 1, intakes: [s.label] }], pageData: (x, season) => FP.pageData(x, season) });
  const g = cov.intakes[0].gaps[0];
  assert.deepStrictEqual([g.name, g.noFee, g.noEntry, g.from], ['Gap University', 0, 1, 'Apply Board']);
  assert.ok('noDate' in g);
  assert.strictEqual(cov.partners.find((p) => p.partner === 'Apply Board').lastRead.slice(0, 10), '2026-11-20', 'Apply Board: the 20 Nov 2026 reading, not the day another partner filled a gap');
});
