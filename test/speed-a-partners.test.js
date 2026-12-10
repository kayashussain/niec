// Speed (10 Dec 2026, account A): the pages that list partners (All Students' list of partners, Partners, the Dashboard) used to clean
// every partner's commission tables (up to 600 rows an intake) on every request, most of the server's time on those pages. Now a
// list of partners never works the tables out (no summary shows them), and the clean form of a stored table is worked out once and
// handed out as a copy. Checked here: the answers are exactly what they were, a save is seen at once, and no caller can change what
// another caller gets.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { tempDir } = require('./helpers/temp-dir');
const { createB2b } = require('../student-details/b2b');
const { createDirect } = require('../student-details/direct');
const { cleanStructures } = require('../student-details/commission-structure');

const LEVELS = ['Undergraduate', 'Postgraduate', 'Pathway UG', 'MRes'];
const rows = (n, tag = '') => Array.from({ length: n }, (_, i) => ({
  university: `  University ${i}${tag}\u0007 of  Somewhere `, level: LEVELS[i % 4], commission: i % 5 ? `${10 + (i % 9)}%` : '1-6 students: 20%; 7+ students: 22%',
  kind: i % 5 ? 'percent' : 'tiers', ...(i % 5 ? { value: 10 + (i % 9) } : {}), notes: i % 3 ? '' : 'Bonus  £300\tper enrolment', currency: i % 7 ? undefined : 'GBP',
}));
const tables = () => [
  { intake: 'Jan Intake 2027', fileId: '', rows: rows(380), savedAt: '2026-12-10T10:00:00.000Z', savedBy: 'Owner Demo' },
  { intake: 'May Intake 2027', fileId: 'abcdefabcdef', rows: rows(114, ' B'), savedAt: '2026-12-10T11:00:00.000Z', savedBy: 'Owner Demo' },
];
// The cleaning as it was written before (commission-structure.js), kept here as the reference.
const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const reference = (list) => (Array.isArray(list) ? list : []).slice(0, 40).filter((e) => e && typeof e === 'object' && str(e.intake, 80)).map((e) => ({
  intake: str(e.intake, 80), fileId: /^[a-f0-9]{12}$/.test(String(e.fileId || '')) ? e.fileId : '',
  rows: (Array.isArray(e.rows) ? e.rows : []).slice(0, 600).filter((r) => r && typeof r === 'object').map((r) => ({
    university: str(r.university, 200), ...(/^[a-f0-9]{12}$/.test(String(r.universityId || '')) ? { universityId: r.universityId } : {}),
    level: str(r.level, 60), commission: str(r.commission, 200), kind: ['percent', 'amount', 'tiers'].includes(r.kind) ? r.kind : 'tiers',
    ...(typeof r.value === 'number' && Number.isFinite(r.value) && r.value > 0 ? { value: r.value } : {}),
    ...(/^[A-Z]{3}$/.test(String(r.currency || '')) ? { currency: r.currency } : {}), notes: str(r.notes, 500),
  })),
  savedAt: str(e.savedAt, 40), savedBy: str(e.savedBy, 120),
}));

test('a stored table is cleaned exactly as before, and every caller gets its own copy', () => {
  const stored = tables();
  const first = cleanStructures(stored);
  assert.deepStrictEqual(first, reference(stored));
  first[0].rows[0].commission = 'changed by one caller'; first[0].rows.pop(); first.pop();
  const second = cleanStructures(stored);
  assert.deepStrictEqual(second, reference(stored), 'what one caller did to its copy never reaches the next');
  assert.notStrictEqual(second, cleanStructures(stored));
  assert.deepStrictEqual(cleanStructures(undefined), []);
  assert.deepStrictEqual(cleanStructures([{ intake: '' }, null, 'x']), []);
});

for (const [kind, make] of [['B2B partners', (d) => createB2b(d)], ['Partner Universities', (d) => createDirect(d, { starters: [] })]]) {
  test(`${kind}: the list is the same as before, without working out the tables; a save is seen at once`, (t) => {
    const dir = tempDir('sr360-speed-a-', t);
    const plain = tempDir('sr360-speed-a-plain-', t);
    const withTables = make(dir);
    const without = make(plain);
    const ids = ['Adventus', 'Real Dreams', 'Awarded'].map((name) => {
      const a = withTables.create(name, 'Owner Demo'); const b = without.create(name, 'Owner Demo');
      assert.ok(a.university && b.university, name);
      return [a.university.id, b.university.id];
    });
    ids.forEach(([id], i) => { if (i < 2) assert.ok(!withTables.setCommissionStructures(id, tables(), 'Owner Demo').error); });
    // The same records, one store with tables and one without: the lists differ only in the ids and times the stores gave them.
    const shape = (list) => list.map(({ id, updatedAt, ...rest }) => rest);
    assert.deepStrictEqual(shape(withTables.list()), shape(without.list()), 'a summary never shows the tables');
    // A record read whole still carries its tables, cleaned as before.
    const [id] = ids[0];
    assert.deepStrictEqual(withTables.get(id).commissionStructures, reference(tables()));
    assert.deepStrictEqual(withTables.all().find((p) => p.id === id).commissionStructures, reference(tables()));
    // A change of one rate (answer 75) is seen at once by the next reader, and by a store reading the file afresh.
    const now = withTables.get(id).commissionStructures;
    now[0].rows[3] = { ...now[0].rows[3], commission: '19%' };
    assert.ok(!withTables.setCommissionStructures(id, now, 'Owner Demo').error);
    assert.strictEqual(withTables.get(id).commissionStructures[0].rows[3].commission, '19%');
    assert.strictEqual(make(dir).get(id).commissionStructures[0].rows[3].commission, '19%');
    // A file changed on disk (as by a restore) is read again.
    const file = path.join(dir, kind === 'B2B partners' ? 'b2b-partners.json' : 'direct-universities.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    data.universities.find((u) => u.id === id).commissionStructures[0].rows[3].commission = '21%';
    fs.writeFileSync(file, JSON.stringify(data, null, 1) + '\n\n');
    assert.strictEqual(withTables.get(id).commissionStructures[0].rows[3].commission, '21%');
    // Removing the tables leaves none.
    assert.ok(!withTables.setCommissionStructures(id, [], 'Owner Demo').error);
    assert.strictEqual(withTables.get(id).commissionStructures, undefined);
  });
}
