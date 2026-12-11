// A real working day in the demo (the review of 11 Dec 2026): the Application Team and the Mock Team moving students on All Students
// (answer 98), the Intake in Edit profile (answer 97) and the Universities pages (Universities or Courses, the April/May intake,
// Coverage). Each fault found has a check here that failed before its fix. All universities and students are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { tempDir } = require('./helpers/temp-dir');
const IW = require('../student-details/intake-window');
const { createFacts } = require('../student-details/facts');
const Teams = require('../shared/teams');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const S = 'APPLICATION STATUS';
const parts = IW.readParts();
const may = parts.find((p) => p.season === 'May');
const jan = parts.find((p) => p.season === 'January') || parts[0];

// Two pages of their own (a university's own website or a direct route): one lists its courses under its January intake only and also
// names a May start; one keeps a course list with no intake and names January only.
function ownPages() {
  const dir = tempDir('sr360-rv-day-');
  const f = createFacts(dir);
  f.list();
  const data = JSON.parse(fs.readFileSync(path.join(dir, 'fact-file.json'), 'utf8'));
  const [a, b] = data.universities;
  a.name = 'One List University'; a.profile = null; a.courses = '';
  a.intakes = [{ name: jan.starts[0], courses: '## Undergraduate\nBA (Hons) Business Management\nBSc (Hons) Computer Science', applyBy: '' }, { name: may.starts[0], courses: '', applyBy: '' }];
  b.name = 'January Only University'; b.profile = null; b.courses = '## Undergraduate\nBA Business Studies';
  b.intakes = [{ name: jan.starts[0], courses: '', applyBy: '' }];
  data.universities = [a, b];
  fs.writeFileSync(path.join(dir, 'fact-file.json'), JSON.stringify(data));
  return createFacts(dir);
}

test('Universities, Courses view and search: a page of its own shows for an intake exactly the courses its card counts', () => {
  const facts = ownPages();
  const season = IW.byCode(may.code);
  const byName = (list, n) => list.find((u) => u.name === n);
  const one = byName(facts.courseList('', season), 'One List University');
  assert.strictEqual(one.courseCount, 2, 'the card counts the page\'s list for its May start');
  assert.strictEqual((one.courses || []).length, 2, 'and the Courses view lists them (was none: "without a course list")');
  assert.ok(one.courses.every((c) => c.intakes.includes(may.starts[0])), 'each course starts in the May month the page names');
  const searched = byName(facts.list('business', season), 'One List University');
  assert.ok(searched && searched.courses.length === 1 && searched.courses[0].course === 'BA (Hons) Business Management', 'a search finds it too');
  const janOnly = byName(facts.courseList('', season), 'January Only University');
  assert.strictEqual(janOnly.courseCount, 0);
  assert.deepStrictEqual(janOnly.courses, [], 'a page that does not name the intake has no course in it (it was listed with its January courses)');
  assert.ok(!byName(facts.list('business', season), 'January Only University'), 'nor in a search of that intake');
  // With no intake chosen, nothing changes: every list of the page.
  assert.strictEqual(byName(facts.list('business'), 'January Only University').courses.length, 1);
});

test('Universities: "Closing in 14 days" judges each course when the courses are shown, as each row\'s "Closing soon" does', () => {
  const page = read('student-details/universities-page.js');
  assert.ok(page.includes("const closingSoon = (u, co) => !u.closed && window.CourseRows.stateOf(courseDays(u, co)) === 'soon';"));
  assert.ok(page.includes('const soonN = list.filter(passes(\'page\')).filter(soonOf).length;'), 'the count');
  assert.ok(page.includes("&& (skip === 'page' || ((!S.soon || soonOf(u)) &&"), 'the filter keeps a university with a course closing soon');
  assert.ok(page.includes("&& (skip === 'page' || !S.soon || closingSoon(u, co))"), 'and shows those courses');
  assert.ok(!page.includes('filter((u) => u.next && u.next.days <= 14).length'), 'never the university\'s own date alone');
});

test('Coverage says "1 pair of pages looks", not "1 pairs of pages look"', () => {
  const line = read('student-details/readings-line.js');
  assert.ok(line.includes("c.duplicates === 1 ? '1 pair of pages looks'"));
});

test('answer 98: a refused move tells the Application and Mock Teams who saves the day they cannot change; Admin\'s words unchanged', () => {
  const ASHA = { role: 'staff', departments: ['application'], username: 'asha' };
  const BIKRAM = { role: 'staff', departments: ['mock'], username: 'bikram' };
  const proof = { 'UNIVERSITY NAME': 'Test University', 'COURSE NAME': 'MSc Test', 'APPLICATION SUBMISSION DATE': '2026-09-01', 'OFFER RECEIVED DATE': '2026-09-20' };
  const admin = Teams.checkMove('admin', { [S]: 'Payment Stage', ...proof }, 'CAS Stage').message;
  assert.ok(!/Your team/.test(admin), 'Admin changes the day: told only what to fill');
  const asha = Teams.checkMove(ASHA, { [S]: 'Payment Stage', ...proof }, 'CAS Stage').message;
  assert.ok(asha.startsWith(admin), 'the same rule and words first');
  assert.match(asha, /Your team does not change this: Admin or the Manager saves it on the student card\.$/);
  const offer = Teams.checkMove(BIKRAM, { [S]: 'Application Stage', ...proof, 'OFFER RECEIVED DATE': '' }, 'Payment Stage').message;
  assert.match(offer, /Offer Received[\s\S]*Your team does not change this: Admin, the Manager or the Application Team saves it/);
  // What the team does change is not said to be someone else's.
  const ok = Teams.checkMove(ASHA, { [S]: 'Application Stage', ...proof, 'OFFER RECEIVED DATE': '' }, 'Payment Stage').message;
  assert.ok(!/Your team/.test(ok), 'the Application Team records the offer itself');
  // The sheet's one line (server.js and teams.js teamChanges) keeps the sentence apart.
  assert.ok(read('student-details/app.js').includes("(${String(x.why || '').replace(/\\.$/, '')})`);"), 'the toast ends the reason once (was "card.).")');
  for (const f of ['student-details/server.js', 'shared/teams.js']) assert.ok(read(f).includes(".replace(/\\n• /g, ', ').replace(/\\n\\n/g, '. ')"), f);
});

test('answer 98: the Withdrawn window no longer says only Admin brings the student back (these teams move them back too)', () => {
  const ui = read('student-details/portal-ui.js');
  assert.ok(!ui.includes('only Admin brings them back'));
  assert.ok(ui.includes('the Follow-up Team then keeps them and tries to win them back.'));
  const ASHA = { role: 'staff', departments: ['application'] };
  assert.strictEqual(Teams.checkMove(ASHA, { [S]: 'Withdrawn' }, 'Inquiry').ok, true, 'the Application Team brings a Withdrawn student back');
});
