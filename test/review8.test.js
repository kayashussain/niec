// Review 8 (11 Dec 2026): answer 86 (proper capitals on every save) and the Partners commission view of the same night, read again
// with fresh eyes. Each test below failed before its fix. Every name, rate and note here is made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const T = require('../shared/text-case');
const caps = require('../student-details/caps');
const CP = require('../student-details/commission-parse');
const { tempDir } = require('./helpers/temp-dir');

test('answer 86: a short form typed alone in capitals is kept (UCL, LSE, IDP), never "Ucl"', () => {
  for (const v of ['UCL', 'LSE', 'SOAS', 'IDP', 'AECC', 'NTU', 'LJMU']) assert.strictEqual(T.proper(v, 'title'), v, v);
  assert.strictEqual(T.proper('ucl', 'title'), 'UCL', 'the known short forms of universities');
  assert.strictEqual(T.proper('soas university of london', 'title'), 'SOAS University of London');
  assert.strictEqual(T.proper('university of east anglia (uea)', 'title'), 'University of East Anglia (UEA)');
  // A whole name in capitals is still written properly, and a person's one name too.
  assert.strictEqual(T.proper('UNIVERSITY OF KENT', 'title'), 'University of Kent');
  assert.strictEqual(T.proper('KENT', 'place'), 'Kent');
  assert.strictEqual(T.proper('RAM', 'person'), 'Ram');
  assert.strictEqual(T.proper('BIKASH', 'title'), 'Bikash', 'a longer word in capitals is a name, not a short form');
});

test('answer 86: a list spelling in capitals or in small letters keeps its exact spelling where the words are a key', () => {
  const dir = tempDir('review8-caps');
  fs.writeFileSync(path.join(dir, 'b2b-partners.json'), JSON.stringify({ universities: [{ name: 'KIEC' }, { name: 'Made Up Education' }] }));
  // A choice added to "Where exactly" in small letters, and a spend line of Events and marketing in small letters: a student's
  // "Where exactly" is found by these very words (the Dashboard, the cost per student), so the choice is saved as the list has it.
  fs.writeFileSync(path.join(dir, 'source-options.json'), JSON.stringify({ added: { 'Social Media': ['OLX'], Reference: ['college fair'] } }));
  fs.writeFileSync(path.join(dir, 'planning.json'), JSON.stringify({ events: [], spend: [{ detail: 'facebook boost', amount: 100 }] }));
  const lists = caps.knownLists(dir, { sheets: [] });
  assert.strictEqual(T.forColumn('RECEIVING PARTNER', 'kiec', lists), 'KIEC');
  assert.strictEqual(T.forColumn('RECEIVING PARTNER', 'KIEC', lists), 'KIEC');
  assert.strictEqual(T.forProfile({ sourceDetail: 'college fair' }, {}, lists).sourceDetail, 'college fair');
  assert.strictEqual(T.forProfile({ sourceDetail: 'facebook boost' }, {}, lists).sourceDetail, 'facebook boost');
  assert.strictEqual(T.forProfile({ sourcePlatform: 'OLX' }, {}, lists).sourcePlatform, 'OLX', 'a platform is a choice of the list');
  // Not a list's: written properly as before.
  assert.strictEqual(T.forProfile({ sourceDetail: 'new year fair' }, {}, lists).sourceDetail, 'New Year Fair');
  fs.rmSync(dir, { recursive: true, force: true });
});

function viewHelpers() {
  const before = global.window;
  global.window = {};
  try {
    delete require.cache[require.resolve('../student-details/commission-structure-page.js')];
    require('../student-details/commission-structure-page.js');
    return global.window.CommissionStructure.view;
  } finally { if (before === undefined) delete global.window; else global.window = before; }
}
const rate = (commission, level = '') => ({ commission, level, ...CP.readCommission(commission) });

test('commission: a fixed amount with a percentage bonus is the fixed amount, not the bonus', () => {
  assert.deepStrictEqual(CP.readCommission('£1,000 + 5% bonus'), { kind: 'amount', value: 1000, currency: 'GBP' });
  assert.deepStrictEqual(CP.readCommission('12% + £500 bonus'), { kind: 'percent', value: 12 }, 'as before');
  const V = viewHelpers();
  assert.deepStrictEqual(V.rateView(rate('£1,000 + 5% bonus')), { kind: 'amount', main: '£1,000', rest: '+ 5% bonus' });
  // A row saved before this fix (kind percent, value 5) is still shown by its fixed amount, and the glance line never says "Rate 5%".
  const old = { commission: '£1,000 + 5% bonus', kind: 'percent', value: 5 };
  assert.deepStrictEqual(V.rateView(old), { kind: 'amount', main: '£1,000', rest: '+ 5% bonus' });
  assert.deepStrictEqual(V.glanceWords([old, rate('£2,000')]), ['Fixed £1,000 to £2,000']);
});

test('commission: a ladder of amounts reads "£500", not "£500,"', () => {
  const V = viewHelpers();
  assert.deepStrictEqual(V.rateView(rate('1 - 5 students £500, 6+ students £1,750')).steps, [{ who: '1-5 students', rate: '£500' }, { who: '6+ students', rate: '£1,750' }]);
});

test('commission: a note is said once above the table only when every rate has it (none is hidden from the rates without it)', () => {
  const V = viewHelpers();
  const all = Array.from({ length: 10 }, (x, i) => ({ notes: `From the made-up portal; note ${i}` }));
  assert.deepStrictEqual(V.commonNotes(all), [{ text: 'From the made-up portal', n: 10 }]);
  const most = Array.from({ length: 10 }, (x, i) => ({ notes: i < 8 ? 'Bonus after 10 students' : '' }));
  assert.deepStrictEqual(V.commonNotes(most), [], 'on 8 of 10: kept on its 8 rows, so the 2 without it are told apart');
});

test('answer 86: a value written once is the same written again (the card cases it, then the save does, so both must agree)', () => {
  const cases = ['ielts DONE', 'i DONE', 'a ARU', 'ucl uk DONE', '(qa) DONE', 'msc it management', 'ram kc', 'Visa refused. reapply in may', 'not interested'];
  for (const v of cases) {
    for (const k of ['person', 'title', 'place']) { const once = T.proper(v, k); assert.strictEqual(T.proper(once, k), once, `${k}: ${v}`); }
    const once = T.note(v);
    assert.strictEqual(T.note(once), once, `note: ${v}`);
  }
  assert.strictEqual(T.note('ielts DONE'), 'IELTS Done', 'the words in capitals among short forms were typed with Caps Lock on');
});
