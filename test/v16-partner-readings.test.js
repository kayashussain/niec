// Version 1.6, D3 (the owner, 4 Dec 2026, answer 30: "the data of every partner portal is compared, not taken from one"). The Thursday
// refresh keeps each partner's own reading of a page beside the page's figures; the page still shows the main partner's figures with
// only its gaps filled, and says where two partners differ (each value with its read date) and which partners it was read from. No real
// portal is reached here: both partners' answers are made up (made-up course, figures and dates, written by Claude for this test).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { createFacts } = require('../student-details/facts');
const { createPartnerRefresh } = require('../student-details/partner-refresh');
const FP = require('../student-details/fact-present');
const W = require('../student-details/intake-window');
const { tempDir } = require('./helpers/temp-dir');

const first = W.readParts()[0]; // the season the refresh reads first (January 2027 in December 2026)
const R2U = {
  entryRequirements: [{ courseLevelName: 'Postgraduate', criteria: ['Bachelor 55%'] }],
  languageTests: [{ courseLevelName: 'Postgraduate', languageTestName: 'IELTS', requiredScore: '6.0 overall' }],
  feeStructures: [{ courseLevelName: 'Postgraduate', tuitionRange: [{ description: 'Gross fee', amount: 16000 }] }],
  scholarships: [], englishProficiency: [],
  intakePeriods: [{ intakeName: first.label, deadlineInfo: `Application deadline - 27 November ${first.year - 1}`, active: true }],
  courses: [{ name: 'MSc Made Up Studies', courseLevelName: 'Postgraduate', intakeName: first.label, cityName: 'London' }],
};
const ADV = [{ _source: {
  course_name: 'MSc Made Up Studies', studylevel_filter_group: 'Postgraduate', cost_amount: 15000, course_cost_currency: 'GBP', scholarship: 'Up to £3,000', entry_requirement: [],
  intakes: [{ name: first.label, term_start: `${first.year}-0${first.months[0] + 1}-20`, application_close: `${first.year - 1}-12-10` }],
} }];

function site() {
  return async (url, opts = {}) => {
    if (/route2unigroup\.com\/api\/auth\/login/.test(url)) return new Response(JSON.stringify({ token: 't', type: 'Bearer' }), { status: 200 });
    if (/route2unigroup\.com\/api\/universities/.test(url)) return new Response(JSON.stringify({ data: R2U }), { status: 200 });
    if (/adventus\.io\/admin\/login/.test(url) && (opts.method || 'GET') === 'GET') return new Response('<form><input type="hidden" name="_token" value="made-up"></form>', { status: 200 });
    if (/adventus\.io\/admin\/login/.test(url)) return new Response('', { status: 302, headers: { Location: 'https://app.adventus.io/admin/dashboard' } });
    if (/adventus\.io\/search/.test(url)) return new Response(JSON.stringify({ data: { results: { data: ADV, last_page: 1 } } }), { status: 200 });
    return new Response('not here', { status: 404 });
  };
}

test('each partner\'s reading is kept; the page shows the main partner\'s figures and says where the partners differ', async () => {
  const dir = tempDir('readings-');
  const facts = createFacts(dir);
  facts.create('Placeholder University', 'Admin'); // the file is written at the first change
  // A Real Dreams page that Adventus offers too.
  const page = facts.refreshable().find((p) => p.source.partner === 'Real Dreams' && (p.courseList || []).length < 4);
  const file = path.join(dir, 'fact-file.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const stored = data.universities.find((u) => u.id === page.id);
  stored.profile.others = [{ partner: 'Adventus', adv: [{ id: 7, name: 'Made-up campus' }] }];
  fs.writeFileSync(file, JSON.stringify(data));
  const others = data.universities.filter((u) => u.id !== page.id).map((u) => JSON.stringify(u));
  const pages = facts.refreshable().filter((p) => p.id === page.id);
  facts.refreshable = () => pages;
  const b2b = { all: () => [{ name: 'Real Dreams', applyUser: 'made-up@example.org', applyPassword: 'made-up' }, { name: 'Adventus', applyUser: 'made-up@example.org', applyPassword: 'made-up' }] };
  const out = await createPartnerRefresh({ dir, facts, b2b, fetchImpl: site() }).run('test');
  assert.strictEqual(out.read, 1);

  const u = facts.get(page.id);
  const R = u.profile.readings;
  assert.deepStrictEqual(Object.keys(R).sort(), ['Adventus', 'Real Dreams']);
  assert.match(R['Real Dreams'].levels.find((L) => L.level === 'Postgraduate').tuition, /16,000/);
  assert.match(R.Adventus.levels.find((L) => L.level === 'Postgraduate').tuition, /15,000/);
  assert.ok(R['Real Dreams'].at && R.Adventus.at);
  // The page's figures: the main partner's, a gap filled from the other, nothing overwritten.
  const pg = u.profile.levels.find((L) => L.level === 'Postgraduate');
  assert.match(pg.tuition, /16,000/);
  assert.doesNotMatch(pg.tuition, /15,000/);
  // Real Dreams gave no scholarship this time: the page keeps the one it had (a blank never empties a figure), else Adventus's fills it.
  assert.ok(String(pg.scholarship || '').trim(), 'the scholarship is never emptied');
  if (!String((page.levels.find((L) => L.level === 'Postgraduate') || {}).scholarship || '').trim()) assert.match(pg.scholarship, /3,000/);

  // Where the figures come from, and where the partners differ (with each value and its read date).
  const src = FP.sources(u);
  assert.deepStrictEqual(src.map((x) => [x.partner, x.main, Boolean(x.at)]), [['Real Dreams', true, true], ['Adventus', false, true]]);
  const d = FP.differences(u, null, new Date(`${first.year - 1}-11-20T00:00:00Z`));
  const fee = d.levels.Postgraduate.tuition;
  assert.deepStrictEqual(fee.map((x) => x.partner), ['Real Dreams', 'Adventus']);
  assert.ok(fee.every((x) => x.at && x.value));
  assert.ok(!d.levels.Postgraduate.scholarship, 'one partner only gives a scholarship: nothing to compare');
  assert.deepStrictEqual(d.deadline.map((x) => x.partner), ['Real Dreams', 'Adventus'], 'the apply-by dates differ');
  assert.ok(!d.intake.length, 'both read the same start month');

  // No other page changed, and a page without readings has nothing to compare.
  const after = JSON.parse(fs.readFileSync(file, 'utf8')).universities.filter((x) => x.id !== page.id).map((x) => JSON.stringify(x));
  assert.deepStrictEqual(after, others);
  const plain = facts.all().find((x) => x.profile && !x.profile.own && x.id !== page.id);
  assert.ok(!('readings' in plain.profile));
  assert.deepStrictEqual(FP.differences(plain), { levels: {}, deadline: [], intake: [] });

  // A refresh that changes nothing the page shows still keeps the partners' new readings (and writes nothing when they are the same).
  const again = await createPartnerRefresh({ dir, facts, b2b, fetchImpl: site() }).run('test');
  assert.ok(again.read === 1 || again.kept === 1);
  assert.ok(facts.get(page.id).profile.readings.Adventus.at >= R.Adventus.at);
});

test('the readings keep their shape: only the three partners, only what is read, nothing else', () => {
  const dir = tempDir('readings-shape-');
  const facts = createFacts(dir);
  const page = facts.all().find((x) => x.profile && !x.profile.own);
  const kept = facts.keepReadings(page.id, { 'Real Dreams': { at: '2026-12-03T20:00:00.000Z', levels: [{ level: 'Postgraduate', tuition: '£1', secret: 'x' }], deadlines: ['Apply by 1 Jan'], starts: ['January 2027', 'January 2027'], extra: 'x' }, Elsewhere: { at: '2026-12-03T20:00:00.000Z', levels: [] } });
  const R = kept.university.profile.readings;
  assert.deepStrictEqual(Object.keys(R), ['Real Dreams']);
  assert.deepStrictEqual(Object.keys(R['Real Dreams']).sort(), ['at', 'deadlines', 'levels', 'starts']);
  assert.deepStrictEqual(Object.keys(R['Real Dreams'].levels[0]).sort(), ['academic', 'english', 'level', 'scholarship', 'tuition']);
  assert.deepStrictEqual(R['Real Dreams'].starts, ['January 2027']);
  assert.strictEqual(facts.keepReadings(page.id, { 'Real Dreams': R['Real Dreams'] }).unchanged, true);
});
