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
