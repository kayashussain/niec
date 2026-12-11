// The intake, deeper (the owner, 11 Dec 2026: "keep working, make it better, go deep on the intake, university section").
// Measured on live after the Read now of 10:40 UTC: every one of the 32 Route2Uni (Real Dreams) readings held January 2027 only, so
// the second request (activeIntake=false) added nothing. Here:
//   1. a start month written around the word "intake" ("May Intake 2027", "Intake: May 2027", "2027 May") is read as the month;
//   2. Route2Uni is also asked with no intake word and, for an intake it lists with an id but gives no course of, by that id; what it
//      gave is written in Activity (intakes listed, courses by intake), so the next reading tells whether it has later intakes at all;
//   3. Read now for the Navitas toolkit (Admin, asked first, Activity);
//   4. Coverage: a page naming an intake with no course list offers its own page, the university's website and the question for the
//      partner (the person's own email or a copy; nothing is sent by itself).
// No real portal is reached: the answers are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const IW = require('../student-details/intake-window');
const R = require('../student-details/partner-refresh');
const CL = require('../student-details/course-list');
const { createFacts } = require('../student-details/facts');
const { tempDir } = require('./helpers/temp-dir');

const parts = IW.readParts();
const first = parts[0];
const may = parts.find((p) => p.season === 'May');
const mayY = may.year;
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const R2U = (courses, periods) => ({ entryRequirements: [], languageTests: [], feeStructures: [], scholarships: [], englishProficiency: [], intakePeriods: periods, courses });
const C = (name, intakeName) => ({ name, courseLevelName: 'Postgraduate', intakeName, cityName: 'London' });

test('a start month written around the word "intake" is read as the month', () => {
  assert.strictEqual(R.intakeWords(`May Intake ${mayY}`), `May ${mayY}`);
  assert.strictEqual(R.intakeWords(`Intake: May ${mayY}`), `May ${mayY}`);
  assert.strictEqual(R.intakeWords(`${mayY} May`), `May ${mayY}`);
  assert.strictEqual(R.intakeWords(`${mayY}-June`), `June ${mayY}`);
  assert.strictEqual(R.intakeWords('January 2027'), 'January 2027', 'a plain month stays as it is');
  const d = R.fromRoute2Uni(R2U([C('MSc Spring', `May Intake ${mayY}`), C('MSc Summer', `${mayY} June`), C('MSc Old', 'September 2020')],
    [{ intakeName: `Intake: May ${mayY}`, deadlineInfo: 'Apply by 31 March' }]));
  assert.deepStrictEqual(d.courses.map((c) => [c.name, c.start]), [['MSc Spring', `May ${mayY}`], ['MSc Summer', `June ${mayY}`]]);
  assert.ok(d.deadlines.some((l) => l.startsWith(`May ${mayY}:`)), 'the period is headed by its month');
});

// One Real Dreams page from the starter list, read by a made-up Route2Uni that answers as `answer(url)` says.
async function readWith(t, answer) {
  const dir = tempDir('sr360-intake-deep-', t);
  const facts = createFacts(dir);
  const page = facts.refreshable().find((p) => p.source.partner === 'Real Dreams');
  facts.refreshable = () => [{ ...page, courseList: [], others: [] }];
  const b2b = { all: () => [{ name: 'Real Dreams', applyUser: 'made-up@example.org', applyPassword: 'made-up' }] };
  const asked = [];
  const fetchImpl = async (url) => {
    asked.push(url);
    if (/auth\/login/.test(url)) return new Response(JSON.stringify({ token: 't', type: 'Bearer' }), { status: 200 });
    const body = answer(url);
    return body ? new Response(JSON.stringify({ data: body }), { status: 200 }) : new Response('{}', { status: 404 });
  };
  const lines = [];
  const pr = R.createPartnerRefresh({ dir, facts, b2b, fetchImpl, record: (l) => lines.push(...l) });
  const out = await pr.run('test');
  return { out, lines, asked, P: facts.get(page.id).profile, facts, page };
}

test('Route2Uni that ignores activeIntake=false: the address with no intake word gives April/May, and Activity says what came', async (t) => {
  const jan = R2U([C('MSc Made Up Studies', first.starts[0])], [{ intakeName: first.starts[0], active: true, deadlineInfo: 'Application deadline - 27 November 2026' }]);
  const every = R2U([C('MSc Made Up Studies', first.starts[0]), C('MSc Made Up Studies', `May ${mayY}`), C('MSc Spring Studies', `May Intake ${mayY}`)],
    [{ intakeName: first.starts[0], active: true }, { intakeName: `May ${mayY}`, active: false, deadlineInfo: `Application deadline - 31 March ${mayY}` }]);
  const { out, lines, asked, P, facts, page } = await readWith(t, (url) => (/\?/.test(url) ? jan : every));
  assert.strictEqual(out.read, 1);
  assert.ok(asked.some((u) => /\/universities\/\d+$/.test(u)), 'the address with no intake word is asked');
  assert.ok(P.courses.some((c) => c.name === 'MSc Spring Studies' && c.start === `May ${mayY}`));
  assert.ok(P.courses.some((c) => c.name === 'MSc Made Up Studies' && c.start === `${first.starts[0]}, May ${mayY}`), 'one course, both seasons');
  assert.ok(facts.list('', may).some((u) => u.id === page.id && u.courseCount > 0), 'counted for April/May');
  const said = lines.find((l) => /^Route2Uni \(Real Dreams\), 1 universities: intakes listed:/.test(l));
  assert.ok(said, 'Activity names the intakes Route2Uni listed');
  assert.match(said, new RegExp(`May ${mayY} at 1`));
  assert.match(said, new RegExp(`courses by intake: ${first.starts[0]} 1, May ${mayY} 2`));
  const added = lines.find((l) => /^Route2Uni: the readings for every intake added/.test(l));
  assert.match(added, /added 2 courses \(every intake 0, the address with no intake word 2, by intake id 0\)/);
  assert.doesNotMatch(added, /ask Real Dreams/, 'later intakes came: nothing to ask');
  assert.ok(out.route2uni && out.route2uni.universities === 1);
});

test('Route2Uni listing an April/May intake with an id but no course: asked by that id (at most 3), joined once', async (t) => {
  const jan = R2U([C('MSc Made Up Studies', first.starts[0])], [{ intakeName: first.starts[0], active: true }, { intakeName: `May ${mayY}`, id: 77, active: false }, { intakeName: 'September 2020', id: 5 }]);
  const byId = R2U([C('MSc Made Up Studies', `May ${mayY}`), C('MSc By Id', `April ${mayY}`)], []);
  const { lines, asked, P } = await readWith(t, (url) => (/intakeId=77/.test(url) ? byId : /intakeId=/.test(url) ? null : jan));
  assert.ok(asked.some((u) => /activeIntake=false&intakeId=77$/.test(u)), 'the May period asked by its id');
  assert.ok(!asked.some((u) => /intakeId=5\b/.test(u)), 'a period outside the seasons read is not asked');
  assert.ok(P.courses.some((c) => c.name === 'MSc By Id' && c.start === `April ${mayY}`));
  assert.match(lines.find((l) => /^Route2Uni: the readings/.test(l)), /by intake id 2; 1 intake ids asked, 0 not answered/);
});

test('Route2Uni giving January only, every way: the reading is as before and Activity says to ask Real Dreams', async (t) => {
  const jan = R2U([C('MSc Made Up Studies', first.starts[0])], [{ intakeName: first.starts[0], active: true }]);
  const { out, lines, P } = await readWith(t, () => jan);
  assert.strictEqual(out.read, 1);
  assert.deepStrictEqual(P.courses.map((c) => [c.name, c.start]), [['MSc Made Up Studies', first.starts[0]]]);
  assert.match(lines.find((l) => /^Route2Uni: the readings/.test(l)), /added 0 courses .*It gave no course of a later intake: ask Real Dreams for its April\/May and September lists\./);
});

test('a refused extra request never stops the reading (the open intake alone, as before)', async (t) => {
  const jan = R2U([C('MSc Made Up Studies', first.starts[0])], [{ intakeName: first.starts[0], active: true }]);
  const { out, P } = await readWith(t, (url) => (/activeIntake=true/.test(url) ? jan : null));
  assert.deepStrictEqual([out.read, out.failed.length], [1, 0]);
  assert.strictEqual(P.courses.length, 1);
});

test('coverage: a page naming the intake with no course list carries who to ask and where to look', () => {
  const seasons = IW.choices();
  const universities = [{ id: 'aaaaaaaaaaa1', name: 'Named Only University', website: 'https://example.org', intakes: [{ name: may.starts[0] }] }];
  const list = () => [{ id: 'aaaaaaaaaaa1', name: 'Named Only University', courseCount: 0, intakes: [may.starts[0]] }];
  const askOf = (u) => ({ partner: 'Made Up Partner', email: 'office@example.org', website: u.website });
  const c = CL.coverage({ universities, seasons, list, pageData: () => ({ courses: [], levels: [] }), askOf });
  const m = c.intakes.find((i) => i.code === may.code);
  assert.deepStrictEqual(m.namedList, [{ id: 'aaaaaaaaaaa1', name: 'Named Only University', partner: 'Made Up Partner', email: 'office@example.org', website: 'https://example.org' }]);
  const plain = CL.coverage({ universities, seasons, list, pageData: () => ({ courses: [], levels: [] }) });
  assert.deepStrictEqual(plain.intakes.find((i) => i.code === may.code).namedList, [{ id: 'aaaaaaaaaaa1', name: 'Named Only University' }], 'without askOf, as before');
});

test('the Coverage window offers the actions; nothing is sent by itself; Read now for the Navitas toolkit asks first', () => {
  const js = read('student-details/readings-line.js');
  assert.match(js, /Check the university's page/);
  assert.match(js, /mailto:/, 'the person\'s own email opens with the question');
  assert.match(js, /navigator\.clipboard\.writeText\(question\(u, i\)\)/);
  assert.doesNotMatch(js, /fetch\([^)]*mail/i, 'no email is sent by the server');
  assert.match(js, /navitas: \{ path: '\/api\/readings\/navitas\/run'/);
  assert.match(js, /window\.NiecUI\.confirm\(RUN\.text/, 'asked first');
  const server = read('student-details/server.js');
  assert.match(server, /urlPath === '\/api\/readings\/navitas\/run' && req\.method === 'POST'/);
  assert.match(server, /Started the Navitas toolkit reading now/, 'Activity says who started it');
  assert.match(server, /askOf: askPartnerOf/);
});
