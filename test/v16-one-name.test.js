// Version 1.6, D2 (the owner, 4 Dec 2026, answer 30): one name per university. One rule (student-details/uni-names.js) decides when
// two names are the same university, for Universities, the partner readers, the Navitas toolkit and Apply through. A new page that is
// the same university written another way is refused, naming the page that exists; two pages already in the list are shown to Admin as
// "Possible duplicates" and put together only by Admin's Merge (after a confirm), which keeps the page added first and fills only its gaps.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Names = require('../student-details/uni-names');
const { createFacts, fillGaps } = require('../student-details/facts');
const { createApplyThrough } = require('../student-details/apply-through');
const { tempDir } = require('./helpers/temp-dir');

test('the same university written in different ways is one name; different places stay apart', () => {
  const same = [
    ['University of Wolverhampton', 'Wolverhampton University'],
    ['Bangor University', 'University of Bangor'],
    ['Queen Mary University of London', 'Queen Mary, University of London'],
    ['QMUL', 'Queen Mary University of London'],
    ['Royal Holloway, University of London', 'Royal Holloway University of London'],
    ['RHUL', 'Royal Holloway, University of London'],
    ['UWE Bristol', 'University of the West of England'],
    ['University of the West of England, Bristol', 'UWE Bristol'],
    ['Ulster', 'Ulster University'],
    ['Ulster University', 'University of Ulster'],
    ["St Mary's University, Twickenham", "St. Mary's University Twickenham"],
  ];
  same.forEach(([a, b]) => assert.ok(Names.same(a, b), `${a} = ${b}`));
  const apart = [
    ['University of Hull', 'University of Hull ONCAMPUS Centre'],
    ['Oxford Brookes University', 'Oxford Brookes University (QA)'],
    ['Ulster University', 'Ulster University London (QA)'],
    ['University of Wolverhampton', 'University of Wolverhampton ISC'],
    ['Bangor University', 'Bangor University International College'],
    ['University of West London', 'University of London'],
    ['University of East London', 'University of East Anglia'],
    ['University of the West of England', 'University of the West of Scotland'],
    ['London Metropolitan University', 'London South Bank University'],
  ];
  apart.forEach(([a, b]) => assert.ok(!Names.same(a, b), `${a} is not ${b}`));
});

test('the starting Universities and the Apply through list have no two names of one university', () => {
  const facts = createFacts(tempDir('one-name-'));
  assert.deepStrictEqual(Names.duplicates(facts.all()), []);
  const seed = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'student-details', 'apply-through-seed.json'), 'utf8'));
  assert.deepStrictEqual(Names.duplicates(seed), []);
  // Apply through finds a place by the rule: the spellings it kept a list of before are found without it.
  const at = createApplyThrough(tempDir('one-name-at-'), { wanted: () => true });
  const uwe = at.find('UWE Bristol');
  assert.ok(uwe && /West of England/.test(uwe.name));
  assert.strictEqual(at.find('University of Roehampton') && at.find('University of Roehampton').name, at.find('Roehampton University') && at.find('Roehampton University').name);
});

test('a new page that is a university already in the list is refused, naming the page that exists', () => {
  const facts = createFacts(tempDir('one-name-new-'));
  const made = facts.create('Riverford University', 'Admin');
  assert.ok(made.university);
  const twin = facts.create('University of Riverford', 'Admin');
  assert.match(twin.error, /already in the list as "Riverford University"/);
  assert.strictEqual(twin.existing.id, made.university.id);
  assert.ok(facts.create('Riverford University International College', 'Admin').university, 'its college is another place');
  // A page renamed to another page's name is refused too; a page that keeps its name always saves.
  const other = facts.create('Lakeside University', 'Admin').university;
  assert.match(facts.update(other.id, { ...other, name: 'The University of Riverford' }, 'Admin').error, /Riverford University/);
  assert.ok(facts.update(other.id, { ...other, overview: 'A made-up page' }, 'Admin').university);
});

test('Possible duplicates and Merge: the page added first is kept, only its gaps are filled, both names stay, the old id still opens it', () => {
  const dir = tempDir('one-name-merge-');
  const facts = createFacts(dir);
  facts.create('Placeholder University', 'Admin'); // the file is written at the first change
  // Two pages of one made-up university already in the file (as two readers could have written them before the rule).
  const file = path.join(dir, 'fact-file.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const base = { location: '', entryRequirements: '', languageTests: '', interview: '', notes: '', rules: [], process: [] };
  data.universities.push(
    { ...base, id: 'aaaaaaaaaaa1', name: 'Hillcrest University', city: 'Hillcrest', overview: 'The older page.', website: '', courses: '## Undergraduate\n- BSc Made-up Studies', programs: [{ name: 'Undergraduate', duration: '3 years', academic: '', english: 'IELTS 6.0', tuition: '£15,000', scholarship: '', deposit: '' }], intakes: [{ id: 'i1', name: 'January 2027', deadline: '', deadlines: '', requirements: '', courses: '', notes: '' }], updatedAt: '2026-11-01T00:00:00Z', updatedBy: '' },
    { ...base, id: 'bbbbbbbbbbb2', name: 'University of Hillcrest', city: 'Elsewhere', overview: 'The newer page.', website: 'https://hillcrest.example.org', courses: '', programs: [{ name: 'Undergraduate', duration: '4 years', academic: '60%', english: 'IELTS 5.5', tuition: '£14,000', scholarship: '£2,000', deposit: '' }], intakes: [{ id: 'i2', name: 'January 2027', deadline: '15 December 2026', deadlines: '', requirements: '', courses: '', notes: '' }, { id: 'i3', name: 'September 2027', deadline: '', deadlines: '', requirements: '', courses: '- MSc Sample Science', notes: '' }], updatedAt: '2026-11-02T00:00:00Z', updatedBy: '' },
  );
  fs.writeFileSync(file, JSON.stringify(data));
  const pairs = facts.duplicates();
  assert.strictEqual(pairs.length, 1);
  assert.strictEqual(pairs[0].keep.id, 'aaaaaaaaaaa1', 'the older page (listed first) is the one kept');
  assert.strictEqual(pairs[0].drop.id, 'bbbbbbbbbbb2');
  // Nothing is merged by itself: the list is only a list.
  assert.strictEqual(facts.all().length, data.universities.length);

  assert.match(facts.merge('aaaaaaaaaaa1', facts.all().find((x) => x.name === 'Placeholder University').id, 'Admin').error || '', /not the same university/);
  // The Apply through place of the Oxford Brookes QA campus is its own place (it was taken for the main university before).
  const at = createApplyThrough(tempDir('one-name-at2-'), { wanted: () => true });
  if (at.all().some((e) => e.name === 'Oxford Brookes University (QA)')) assert.strictEqual(at.find('Oxford Brookes University (QA)').name, 'Oxford Brookes University (QA)');
  const done = facts.merge('bbbbbbbbbbb2', 'aaaaaaaaaaa1', 'Admin');
  assert.ok(done.university);
  const u = facts.get('aaaaaaaaaaa1');
  assert.strictEqual(u.name, 'Hillcrest University');
  assert.deepStrictEqual(u.aliases, ['University of Hillcrest']);
  // Nothing the kept page has is replaced; its empty places are filled.
  assert.strictEqual(u.city, 'Hillcrest');
  assert.strictEqual(u.overview, 'The older page.');
  assert.strictEqual(u.website, 'https://hillcrest.example.org');
  const ug = u.programs.find((p) => p.name === 'Undergraduate');
  assert.deepStrictEqual([ug.duration, ug.english, ug.tuition, ug.academic, ug.scholarship], ['3 years', 'IELTS 6.0', '£15,000', '60%', '£2,000']);
  assert.strictEqual(u.intakes.find((i) => i.name === 'January 2027').deadline, '15 December 2026');
  assert.ok(u.intakes.some((i) => i.name === 'September 2027' && /MSc Sample Science/.test(i.courses)));
  // The other page is gone, its id still opens the page kept, and both names find it.
  assert.ok(!facts.all().some((x) => x.id === 'bbbbbbbbbbb2'));
  assert.strictEqual(facts.get('bbbbbbbbbbb2').id, 'aaaaaaaaaaa1');
  assert.strictEqual(facts.resolve('bbbbbbbbbbb2'), 'aaaaaaaaaaa1');
  assert.strictEqual(Names.find(facts.all(), 'University of Hillcrest').id, 'aaaaaaaaaaa1');
  assert.deepStrictEqual(facts.duplicates(), []);
  // A new page under the other name is refused now.
  assert.match(facts.create('University of Hillcrest', 'Admin').error, /Hillcrest University/);
  // The stored file keeps every other page as it was.
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.strictEqual(after.universities.length, data.universities.length - 1);
  assert.deepStrictEqual(after.merged, { bbbbbbbbbbb2: 'aaaaaaaaaaa1' });
});

test('fillGaps never replaces a value and adds the other page\'s partner as one more partner', () => {
  const keep = { name: 'A', overview: 'kept', programs: [], intakes: [], profile: { source: { partner: 'Real Dreams' }, others: [], levels: [{ level: 'Undergraduate', tuition: '£1' }], courses: [], photos: [], keyPoints: [], deadlines: [] } };
  const other = { name: 'B', overview: 'other', programs: [], intakes: [], profile: { source: { partner: 'Adventus' }, others: [], levels: [{ level: 'Postgraduate', tuition: '£2' }], courses: [], photos: ['x'], keyPoints: [], deadlines: [], readings: { Adventus: { at: '2026-12-01T00:00:00Z' } } } };
  const out = fillGaps(keep, other);
  assert.strictEqual(out.overview, 'kept');
  assert.deepStrictEqual(out.profile.levels, [{ level: 'Undergraduate', tuition: '£1' }]);
  assert.deepStrictEqual(out.profile.photos, ['x']);
  assert.deepStrictEqual(out.profile.others, [{ partner: 'Adventus' }]);
  assert.ok(out.profile.readings.Adventus);
  assert.strictEqual(keep.overview, 'kept', 'the page given is not changed');
});
