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
