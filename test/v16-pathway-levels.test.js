// Version 1.6, D1 (the owner, 4 Dec 2026, answer 29): pathway colleges offer the IFP, the IY1 and the Pre-Masters; the degrees on
// their pages are the degrees those programmes lead to. One vocabulary of course levels (student-details/levels.js) is used by the
// toolkit's reading, the page's groups, the search filter and the student card's levels. Google is never called here: a made-up
// sheet in the layout of the toolkit of December 2026 (made-up colleges, courses and figures, written by Claude for this test).
const test = require('node:test');
const assert = require('node:assert');
const Levels = require('../student-details/levels');
const FP = require('../student-details/fact-present');
const { gridFromHtml, readToolkit, pageFrom, syncToolkit, scholarshipFor } = require('../student-details/navitas-toolkit');
const { createFacts, clean } = require('../student-details/facts');
const { tempDir } = require('./helpers/temp-dir');

const td = (t, a = '') => `<td class="s1"${a}>${t}</td>`;
const tr = (...cells) => `<tr><th class="row-headers-background">1</th>${cells.join('')}</tr>`;
const grid = (...rows) => gridFromHtml(`<table class="waffle">${rows.join('')}</table>`);

const SCHOLARSHIPS = ['All Foundation courses: 2,000 GBP', 'All IY1 courses: 1,500 GBP', 'Pre-Masters: 2,500 GBP',
  'Masters progression: 3,000 GBP for 70% and above', '1000 GBP for UG', 'OPEN FOR JAN 2027 INTAKE', 'Application Deadline: 20th Nov 2026'].join('<br><br>');

function toolkit() {
  return readToolkit({
    'Overall Requirements': grid(
      tr(td('University Name'), td('Location', ' colspan="2"'), td('Level'), td('Academic Requirements'), td('IELTS Requirements'), td('PTE Requirements'), td('University Test / Duolingo'), td('Waiver Options'), td('GAP accepted'), td('Intake')),
      tr(td('Riverford University International College (RUIC) - UK', ' rowspan="3"'), td('Riverford', ' rowspan="3"'), td('1 hour by train to London', ' rowspan="3"'), td('Foundation (4 years)'), td('GPA 2.0'), td('5.5 / 5.5', ' rowspan="3"'), td('59 / 59', ' rowspan="3"'), td('Duolingo: 100/95', ' rowspan="3"'), td('No Waiver', ' rowspan="3"'), td('3 years', ' rowspan="3"'), td('Jan/Sept', ' rowspan="3"')),
      tr(td("Int'l Year One (IYO) (3 yrs)"), td('GPA 2.4')),
      tr(td('Pre-Master (Pathway)'), td('Bachelor Pass')),
    ),
    'All Course List ': grid(
      tr(td('Colleges (SCROLL DOWN)'), td('Courses for Sept 2027 (yet to update all) | FOR JAN COURSES-->>'), td('Courses for JAN 2027 (SCROLL DOWN for all colleges)')),
      tr(td('RIVERFORD UNIVERSITY INTERNATIONAL COLLEGE<br>(Bachelors course)', ' rowspan="2"'), td('BSc (Hons) Made-up Studies'), td('IY1/3 years Bachelor courses:<br>BSc (Hons) Made-up Studies', ' rowspan="2"')),
      tr(td('BA (Hons) Pretend Business')),
      tr(td('Riverford University International College<br>(Masters Courses)'), td('MSc Sample Science'), td('')),
    ),
    'Deadlines/Fees/Scholarship': grid(
      tr(td('College Name (SCROLL)'), td('Scholarship Details'), td('Fees Range'), td('Fees Link')),
      tr(td('RIVERFORD UNIVERSITY INTERNATIONAL COLLEGE (RUIC)'), td(SCHOLARSHIPS), td('Starts from 15000* GBP'), td('https://ruic.example.org/fees/')),
    ),
  });
}

test('the levels: a programme counts as its own filter, a progression degree under the programme it is reached through', () => {
  assert.deepStrictEqual(Levels.filtersOf(Levels.IFP), ['Foundation']);
  assert.deepStrictEqual(Levels.filtersOf(Levels.IY1), ['Year One']);
  assert.deepStrictEqual(Levels.filtersOf(Levels.EITHER), ['Foundation', 'Year One']);
  assert.deepStrictEqual(Levels.filtersOf(Levels.PM), ['Pre-Masters']);
  assert.strictEqual(Levels.pathwayLevel('Undergraduate', 'BSc (Hons) Made-up Studies'), Levels.EITHER);
  assert.strictEqual(Levels.pathwayLevel('Postgraduate', 'MSc Sample Science'), Levels.PM);
  assert.strictEqual(Levels.pathwayLevel(Levels.IY1, 'BSc (Hons) Made-up Studies'), Levels.IY1);
  assert.strictEqual(Levels.route(Levels.IFP), '4 years in all');
  assert.strictEqual(Levels.route(Levels.IY1), '3 years in all');
  assert.strictEqual(Levels.route(Levels.IY1, '4 years in Scotland'), '4 years in Scotland');
  assert.strictEqual(Levels.route(Levels.PM), 'Pre-Masters, then the Masters');
  assert.strictEqual(Levels.rowLabel(Levels.IY1, 'BSc (Hons) Made-up Studies'), 'IY1, then this degree');
  assert.strictEqual(Levels.rowLabel(Levels.PM, 'MSc Sample Science'), 'Pre-Masters, then this Masters');
  // The student card's levels: a Foundation student and a Year One student both see the "IFP or IY1" degrees.
  assert.ok(Levels.CARD_LEVELS.Foundation.includes(Levels.EITHER));
  assert.ok(Levels.CARD_LEVELS['International Year 1'].includes(Levels.EITHER));
  assert.deepStrictEqual(FP.CARD_LEVELS, Levels.CARD_LEVELS);
});

test('a scholarship line is filed under the programmes it names; a plain Masters line is on none', () => {
  assert.deepStrictEqual(Levels.programmesIn('Masters progression: 3,000 GBP'), ['deg']);
  assert.deepStrictEqual(Levels.programmesIn('1000 GBP for UG').sort(), ['ifp', 'iy1']);
  assert.deepStrictEqual(Levels.programmesIn('All IY1 courses: 1,500 GBP'), ['iy1']);
  assert.deepStrictEqual(Levels.programmesIn('Progression Scholarship for Pre Masters:'), ['pm']);
  const text = SCHOLARSHIPS.replace(/<br>/g, '\n');
  const pm = scholarshipFor(text, 'Pre-Master (Pathway)');
  assert.match(pm, /Pre-Masters: 2,500 GBP/);
  assert.doesNotMatch(pm, /Masters progression/, 'a plain Masters line does not land on the Pre-Masters');
  const iy1 = scholarshipFor(text, "Int'l Year One (IYO)");
  assert.match(iy1, /All IY1 courses/);
  assert.doesNotMatch(iy1, /All Foundation courses|Pre-Masters/);
  const ifp = scholarshipFor(text, 'Foundation');
  assert.match(ifp, /All Foundation courses/);
  assert.match(ifp, /1000 GBP for UG/, 'a UG line is both routes to a Bachelor, not the IY1 alone');
  assert.doesNotMatch(ifp, /All IY1 courses/);
  assert.match(scholarshipFor(text, ''), /Masters progression/);
});

test('the January and the September columns are each their own intake, under the programme the student starts on', async () => {
  const kit = toolkit();
  assert.strictEqual(kit.colleges.length, 1);
  const p = pageFrom(kit.colleges[0], kit);
  assert.deepStrictEqual(p.intakes.map((i) => i.name), ['January 2027', 'September 2027']);
  assert.match(p.intakes[0].courses, /## International Year One \(IY1\)\n- BSc \(Hons\) Made-up Studies/);
  assert.match(p.intakes[1].courses, /## IFP or IY1\n- BSc \(Hons\) Made-up Studies\n- BA \(Hons\) Pretend Business\n## Pre-Masters\n- MSc Sample Science/);
  assert.strictEqual(p.courses, '', 'the September courses are no longer the general list (shown for January too)');
  assert.match(p.notes, /## Scholarships on the degree\n- Masters progression/);

  // Into Universities, and as its page shows it.
  const facts = createFacts(tempDir('pathway-'));
  syncToolkit(facts, { pages: [p], fetchedAt: '2026-12-04T00:00:00Z' }, { clean });
  const u = facts.all().find((x) => /Riverford/.test(x.name));
  // The stored page keeps its shape: each intake has the fields every intake has, and nothing is added to the page.
  assert.deepStrictEqual(Object.keys(u.intakes[1]).sort(), Object.keys(u.intakes[0]).sort());
  assert.ok(!('levels' in u) && !('pathway' in u));
  const W = require('../student-details/intake-window');
  const day = new Date('2026-12-04T00:00:00Z');
  const jan = W.byCode('2027-01', day);
  const sep = W.byCode('2027-09', day);
  const dJan = FP.pageData(u, jan);
  assert.deepStrictEqual([...new Set(dJan.courses.map((c) => c.level))], [Levels.IY1]);
  assert.ok(dJan.courses.every((c) => c.progression), 'a degree is reached through the IY1, never direct');
  const dSep = FP.pageData(u, sep);
  assert.deepStrictEqual([...new Set(dSep.courses.map((c) => c.level))].sort(), [Levels.EITHER, Levels.PM].sort());
  assert.ok(!dSep.courses.some((c) => c.level === 'Undergraduate' || c.level === 'Postgraduate'));
  // The search filter: the college's degrees are Foundation, Year One or Pre-Masters, never Undergraduate or Postgraduate.
  const card = facts.list('', sep).find((x) => /Riverford/.test(x.name));
  assert.deepStrictEqual([...card.levels].sort(), ['Foundation', 'Pre-Masters', 'Year One']);
  const cardJan = facts.list('', jan).find((x) => /Riverford/.test(x.name));
  assert.deepStrictEqual(cardJan.levels, ['Year One']);
  // A Foundation level card and a Year One level card join under "IFP or IY1": fees from either, scholarships named.
  const either = FP.levelCard(dJan.levels, Levels.EITHER);
  assert.ok(either && /15000/.test(either.tuition));
  assert.match(either.scholarship, /IFP: |IY1: /);
});
