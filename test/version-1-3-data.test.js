// Version 1.3, round 2: backups (Q10) and the open items of 1.1 (B8 fee reading, B9 one branch rule, B11 Start fresh keeps the
// event dates). Made-up data only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { tempDir } = require('./helpers/temp-dir');

const ROOT = path.join(__dirname, '..');

// ---- B11 ----

test('B11: Start fresh keeps every saved event date with the stage, and still drops the rest', () => {
  const fresh = require('../student-details/fresh-start');
  const { DEFAULT_COLUMNS } = require('../student-details/workbook');
  // Every kept event date is a real column of the sheet (a misspelt name would keep nothing).
  fresh.EVENT_DATES.forEach((c) => assert.ok(DEFAULT_COLUMNS.includes(c), c));
  const row = {
    _id: 'a', 'FIRST NAME': 'Asha', 'LAST NAME': 'Rai', 'CONTACT NUMBER': '9800000001', 'APPLICATION STATUS': 'Visa Issued',
    'APPLICATION SUBMISSION DATE': '2026-03-01', 'OFFER RECEIVED DATE': '2026-03-20', 'PAYMENT DATE': '2026-04-02', 'CAS REQUESTED DATE': '2026-04-03',
    'CAS RECEIVED DATE': '2026-04-10', 'VISA LODGE DATE': '2026-04-15', 'VFS ATTENDED DATE': '2026-04-16', 'VISA RECEIVED DATE': '2026-05-01',
    'UNIVERSITY NAME': 'Demo University', REMARKS: 'gone', 'GROSS FEE': '12500', 'MOCK SCHEDULE 1': '2026-03-25', 'LANGUAGE TEST DATE': '2026-02-01',
  };
  const out = fresh.plan({ sheets: [{ id: 's', name: 'S', columns: [], rows: [row] }] }).sheets[0].rows[0];
  fresh.EVENT_DATES.forEach((c) => assert.equal(out[c], row[c], c));
  ['UNIVERSITY NAME', 'REMARKS', 'GROSS FEE', 'MOCK SCHEDULE 1', 'LANGUAGE TEST DATE'].forEach((c) => assert.equal(out[c], undefined, c));
  // The confirmation text says so.
  const html = fs.readFileSync(path.join(ROOT, 'student-details', 'activity.html'), 'utf8');
  assert.match(html, /Start fresh[\s\S]*saved day of each event[\s\S]*Visa Received Date/);
});

// ---- B8 ----

test('B8: fees are read strictly: "12 500" is 12500, unclear forms are flagged and count as nothing', () => {
  const calc = require('../student-details/calc');
  const clear = { '12 500': 12500, '12 500.00': 12500, '£12,500': 12500, '12,50,000': 1250000, 'Rs.12500/-': 12500, 'NRs.1,25,000': 125000,
    'approx. 500': 500, '3000 (2 parts)': 3000, '£1,250.50': 1250.5, '12.5': 12.5, '12.50': 12.5, '0.500': 0.5, '1234.500': 1234.5, '.5': 0.5, 16750: 16750 };
  Object.entries(clear).forEach(([v, n]) => assert.deepEqual(calc.readAmount(v), { value: n, unclear: false }, v));
  assert.deepEqual(calc.readAmount(16750), { value: 16750, unclear: false });
  ['12k', '12K', '1.2m', '12 lakh', '12.500', '1.250,00', '12,5', '12,000 - 14,000', '12000 to 13000'].forEach((v) => {
    assert.deepEqual(calc.readAmount(v), { value: 0, unclear: true }, v);
    assert.equal(calc.parseNum(v), 0, v);
  });
  ['', 'n/a', null, undefined].forEach((v) => assert.deepEqual(calc.readAmount(v), { value: 0, unclear: false }, String(v)));
  // A percentage discount is always clear; an unclear cell names itself and the net fee is not guessed.
  assert.deepEqual(calc.unclearFees({ 'GROSS FEE': '15000', SCHOLARSHIP: '15%', 'EARLY BIRD DISCOUNT': '50% (£5,000)' }), []);
  assert.deepEqual(calc.unclearFees({ 'GROSS FEE': '12k', SCHOLARSHIP: '2,000', 'ADDITIONAL DISCOUNT': '1.500' }), ['GROSS FEE', 'ADDITIONAL DISCOUNT']);
  assert.equal(calc.netTuitionFee({ 'GROSS FEE': '15000', SCHOLARSHIP: '2k' }), 0);
  assert.equal(calc.netTuitionFee({ 'GROSS FEE': '12 500', SCHOLARSHIP: '2,000' }), 10500); // was 12 - 2000 = 0
});

test('B8: Incentive shows "Fee unclear" for that student and counts no commission on it', () => {
  const { syncFromWorkbook } = require('../counselor-incentive/incentive-data');
  const row = (id, fee) => ({ _id: id, 'FIRST NAME': id, 'GROSS FEE': fee, 'VISA RECEIVED DATE': '2026-05-01', 'APPLICATION STATUS': 'Visa Issued' });
  const out = syncFromWorkbook({ sheets: [{ name: 'Jan', rows: [row('a', '12 500'), row('b', '12.500'), row('c', '16750')] }] }).byIntake.Jan;
  const by = Object.fromEntries(out.map((s) => [s.id, s]));
  assert.equal(by.a.tuitionFee, 12500); assert.equal(by.a.feeUnclear, undefined);
  assert.equal(by.b.tuitionFee, 0); assert.deepEqual(by.b.feeUnclear, ['GROSS FEE']);
  assert.equal(by.c.tuitionFee, 16750); assert.ok(!('feeUnclear' in by.c), 'a clear fee adds nothing to the student');
  const html = fs.readFileSync(path.join(ROOT, 'counselor-incentive', 'index.html'), 'utf8');
  assert.match(html, /col\.key === 'tuitionFee' && s\.feeUnclear[\s\S]{0,120}Fee unclear/);
  // The demo data's fees are all written plainly: no demo commission changes.
  const { buildDemo } = require('../scripts/demo-data');
  const rows = buildDemo().workbook.sheets.flatMap((s) => s.rows).filter((r) => String(r['GROSS FEE'] || '').trim());
  assert.ok(rows.length > 20);
  rows.forEach((r) => assert.deepEqual(require('../student-details/calc').unclearFees(r), [], r._id));
});

// ---- B9 ----

test('B9: the Dashboard and Incentive read one branch rule, so no student is a branch student on one and head office on the other', () => {
  const { isBranchSource } = require('../counselor-incentive/calc');
  const { isHeadOfficeSource, buildDashboard } = require('../student-details/dashboard-stats');
  const sources = ['Chitwan Branch', 'pokhara branch', 'Branch', 'Butwal Branch ', 'Branch referral', 'Pokhara Branch (walk-in)', 'Visitor', 'Reference', 'Events'];
  sources.forEach((s) => assert.equal(isHeadOfficeSource(s), !isBranchSource(s), s));
  // The cases where the two used to differ: "branch" not at the end. The Dashboard took them off the head office count while
  // Incentive paid them as head office students; now both read them as head office.
  assert.equal(isHeadOfficeSource('Branch referral'), true);
  assert.equal(isHeadOfficeSource('Pokhara Branch (walk-in)'), true);
  const rows = ['Chitwan Branch', 'Branch referral', 'Visitor'].map((src, i) => ({ _id: `r${i}`, 'FIRST NAME': `S${i}`, 'STUDENT SOURCE': src, 'APPLICATION STATUS': 'Application Stage' }));
  const d = buildDashboard({ sheets: [{ id: 's', name: 'January 2027', columns: [], rows }] }, { sheetId: 's' });
  assert.equal(d.kpis.activeHeadOffice, 2);
  // The demo data has only "<name> Branch" sources: nothing there changes.
  const { buildDemo } = require('../scripts/demo-data');
  const before = (s) => s !== '' && !/\bbranch\b/i.test(s) && !/^agents?$/i.test(s);
  const all = buildDemo().workbook.sheets.flatMap((s) => s.rows).map((r) => String(r['STUDENT SOURCE'] || '').trim());
  assert.equal(all.filter((s) => before(s) !== isHeadOfficeSource(s)).length, 0);
});
