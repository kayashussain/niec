// Night review 5 (7 Dec 2026): the Universities data the teams quote to students. Found by reading every university of the live portal
// (read only) and running the pages' own code over it: levels, apply-by dates per intake, and course links.
const test = require('node:test');
const assert = require('node:assert');
const Levels = require('../student-details/levels');
const FP = require('../student-details/fact-present');
const W = require('../student-details/intake-window');
const { bareCourse } = require('../student-details/course-index');

test('a foundation that leads to a master\'s is the IFP, never the Pre-Masters (787 courses at Kaplan, Study Group, INTO)', () => {
  const ifp = [
    '2-Term Pathway - Foundation Certificate for Computing - Continue to Integrated Masters - Master of Engineering (MEng) (Honours) - Mechanical Engineering',
    'International Foundation Year in Engineering (3 Term), Leading to Master of Engineering (Hons) in Civil Engineering',
    'Exeter International Foundation (3 Term) Leading to Master of Physics (Hons) in Physics',
    '2-Term Pathway - Foundation Certificate for Science and Engineering - Transfer to Integrated Masters - Master of Chemistry',
  ];
  ifp.forEach((n) => assert.strictEqual(Levels.levelOf(n), Levels.IFP, n));
  // A Pre-Masters says so, whatever it leads to.
  assert.strictEqual(Levels.levelOf('2-Term Pathway - Pre-Masters in Business, Law and Social Sciences - Continue to LLM General Law'), Levels.PM);
  assert.strictEqual(Levels.levelOf('Graduate Diploma in Business - Leading to MSc Finance'), Levels.PM);
  // A level stored before the fix is read again from the name on the page and in the search (the stored course is not changed).
  const stored = { level: 'Pre-Masters', name: ifp[0] };
  assert.strictEqual(Levels.courseLevel(stored.level, stored.name, true), Levels.IFP);
  assert.strictEqual(Levels.pathwayLevel('Pre-Masters', ifp[2]), Levels.IFP);
});

test('an integrated Masters is undergraduate; a taught Masters stays postgraduate', () => {
  ['Master of Arts (Hons) in Economics', 'MA (Hons) History', 'MEng (Hons) Civil Engineering', 'Master of Engineering in Civil Engineering',
    'Master of Physics in Astrophysics', 'Master of Chemistry with Placement', 'Master of Pharmacy', 'Master of Biological Science in Medical Biosciences (Genetics)']
    .forEach((n) => assert.strictEqual(Levels.levelOf(n), Levels.UG, n));
  ['MSc Data Science', 'Master of Science in Artificial Intelligence', 'MA International Relations', 'MBA', 'Master of Engineering Management', 'LLM Commercial Law']
    .forEach((n) => assert.strictEqual(Levels.levelOf(n), Levels.PG, n));
  // Stored as Postgraduate: read as Undergraduate, unless the course is under three years.
  assert.strictEqual(Levels.courseLevel('Postgraduate', 'Master of Arts (Hons) in Finance', false, '48 months'), Levels.UG);
  assert.strictEqual(Levels.courseLevel('Postgraduate', 'Master of Engineering in Robotics', false, ''), Levels.UG);
  assert.strictEqual(Levels.courseLevel('Postgraduate', 'Master of Arts in (Hons) Film', false, '12 months'), 'Postgraduate');
  assert.strictEqual(Levels.courseLevel('Postgraduate', 'MSc Cyber Security', false, '12 months'), 'Postgraduate');
  // A university's Masters, Postgraduate Diploma or MPhil stored as Pre-Masters is postgraduate.
  assert.strictEqual(Levels.courseLevel('Pre-Masters', 'Master of Science - Foundations of Clinical Psychology'), Levels.PG);
  assert.strictEqual(Levels.courseLevel('Pre-Masters', 'Post-Graduate Diploma - Law - International Law'), Levels.PG);
  // A pathway college's MRes is reached through the Pre-Masters.
  assert.strictEqual(Levels.pathwayLevel('Masters by Research', 'Drug Development MRes'), Levels.PM);
});

test('a course\'s apply-by date of another intake is not shown as this intake\'s', () => {
  const uni = {
    id: 'aaaaaaaaaaaa', name: 'University of West of Scotland', intakes: [],
    profile: { type: 'university', own: false, intake: 'January and September 2027', key: 'uws', levels: [],
      deadlines: ['January 2027: Apply by 21 Nov 2026 (most courses)', 'September 2027: Apply by 31 Aug 2027 (most courses)'],
      courses: [
        { name: 'Master of Science in Cyber Security', level: 'Postgraduate', start: 'January 2027, September 2027', deadline: '31 Aug 2027', fee: '£17,500 a year' },
        { name: 'MSc Data Science', level: 'Postgraduate', start: 'January 2027', deadline: '15 Nov 2026', fee: '£17,500 a year' },
        { name: 'MSc Research by Thesis', level: 'Postgraduate', start: 'January 2027, September 2027', deadline: '29 Aug 2026', fee: '£17,500 a year' },
      ] },
  };
  const jan = FP.pageData(uni, W.byCode('2027-01')).courses;
  const sep = FP.pageData(uni, W.byCode('2027-09')).courses;
  const of = (list, name) => list.find((c) => c.name === name).deadline;
  // September's date on the January page is left out (the row shows January's own line); January's own dates stay.
  assert.strictEqual(of(jan, 'Master of Science in Cyber Security'), '');
  assert.strictEqual(of(jan, 'MSc Data Science'), '15 Nov 2026');
  assert.strictEqual(of(sep, 'Master of Science in Cyber Security'), '31 Aug 2027');
  // A date a year before the September start is January's, not September's ("closed" on the September page was wrong).
  assert.strictEqual(of(jan, 'MSc Research by Thesis'), '29 Aug 2026');
  assert.strictEqual(of(sep, 'MSc Research by Thesis'), '');
  // A course with no start, or a date with no start, keeps its date.
  assert.strictEqual(FP.deadlineFor({ deadline: '1 Dec 2026', start: '' }, [W.byCode('2027-01')]), '1 Dec 2026');
});

test('a top-up\'s course page is never its 3-year degree\'s', () => {
  assert.strictEqual(bareCourse('MBA (London)'), 'MBA');
  assert.strictEqual(bareCourse('BSc Business Management (with IFP)'), 'BSc Business Management');
  assert.strictEqual(bareCourse('BSc Business Management (Top-up)'), 'BSc Business Management (Top-up)');
  assert.strictEqual(bareCourse('MSc Computing (Extended)'), 'MSc Computing (Extended)');
});
