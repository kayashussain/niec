// Night review 9 C (7 Dec 2026): the Visa window saved every way, the Follow-up Team's note line, and the dates on the screen.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const D = require('../student-details/dashboard-stats');
const { readStudents } = require('../student-details/insights-engine');
const Incentive = require('../counselor-incentive/incentive-data');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const S = 'APPLICATION STATUS';
const base = { 'FIRST NAME': 'Asha', 'LAST NAME': 'Rai', 'APPLICATION SUBMISSION DATE': '2026-07-01', 'OFFER RECEIVED DATE': '2026-07-10', 'PAYMENT DATE': '2026-08-01', 'CAS RECEIVED DATE': '2026-09-01', 'VISA LODGE DATE': '2026-09-10' };
// The five ways the Visa window can be saved (answers 37 and 39); the stage stays Visa Lodge every time (decision 2).
const ROWS = [
  { _id: 'yes-pass', ...base, [S]: 'Visa Lodge', 'UKVI INTERVIEW': 'Yes', 'UKVI INTERVIEW RESULT': 'Pass', 'VISA RECEIVED DATE': '2026-12-03' },
  { _id: 'yes-fail', ...base, [S]: 'Visa Lodge', 'UKVI INTERVIEW': 'Yes', 'UKVI INTERVIEW RESULT': 'Fail', 'VISA REFUSED DATE': '2026-12-04' },
  { _id: 'no-received', ...base, [S]: 'Visa Lodge', 'UKVI INTERVIEW': 'No', 'VISA RECEIVED DATE': '2026-12-05' },
  { _id: 'no-refused', ...base, [S]: 'Visa Lodge', 'UKVI INTERVIEW': 'No', 'VISA REFUSED DATE': '2026-12-07' },
  { _id: 'waiting', ...base, [S]: 'Visa Lodge' },
  { _id: 'old-rejected', ...base, [S]: 'Visa Rejected', 'VISA REFUSED DATE': '2026-10-03' },
];
const workbook = { sheets: [{ id: 's', name: 'Jan Intake 2027', rows: ROWS }] };

test('a Visa Refused Date saved at Visa Lodge counts as refused on the Dashboard, as a received date counts as issued', () => {
  assert.strictEqual(D.visaRefused(ROWS[1], 'Visa Lodge'), true);
  assert.strictEqual(D.visaRefused(ROWS[3], 'Visa Lodge'), true);
  assert.strictEqual(D.visaRefused(ROWS[0], 'Visa Lodge'), false);
  assert.strictEqual(D.visaRefused(ROWS[4], 'Visa Lodge'), false);
  assert.strictEqual(D.visaRefused(ROWS[5], 'Visa Rejected'), true);
  assert.strictEqual(D.visaRefused({ 'VISA REFUSED DATE': 'pending' }, 'Visa Lodge'), false, 'only a real day counts');
  const dash = D.buildDashboard(workbook, { today: new Date('2026-12-07T06:00:00Z') });
  assert.strictEqual(dash.kpis.rejected, 3);
  assert.strictEqual(dash.kpis.visaIssued, 2);
  assert.strictEqual(dash.kpis.visaLodged, 6);
  // Visa outcomes by intake (insights): issued 2, refused 3, so 1 still waiting, never the two refusals.
  const list = readStudents(workbook, {});
  assert.deepStrictEqual(list.filter((s) => s.refused).map((s) => s.id), ['yes-fail', 'no-refused', 'old-rejected']);
  assert.deepStrictEqual(list.filter((s) => s.visa).map((s) => s.id), ['yes-pass', 'no-received']);
  const lodged = list.filter((s) => s.p.reached.lodged).length;
  assert.strictEqual(lodged - 2 - 3, 1);
});

test('Incentive counts the same two visas as the Dashboard (answer 9: the Visa Received Date)', () => {
  const r = Incentive.syncFromWorkbook(workbook);
  assert.deepStrictEqual(r.byIntake['Jan Intake 2027'].map((s) => s.id).sort(), ['no-received', 'yes-pass']);
});

test('the card: a refused visa shows no empty "Visa received" line; Pass and No show it', () => {
  const page = read('student-details/student-page.js');
  assert.match(page, /if \(!\(\(ukvi === 'Yes' && res === 'Fail'\) \|\| cell\('VISA REFUSED DATE'\)\) \|\| cell\('VISA RECEIVED DATE'\)\) rows\.push\(\['Visa received'/);
});

test('Follow-up: Escape on a typed note line asks "Leave without saving?" (Stay first); empty, it closes; Cancel stays plain', () => {
  const fu = read('student-details/followup-page.js');
  assert.doesNotMatch(fu, /area\.addEventListener\('keydown', \(e\) => \{ if \(e\.key === 'Escape'\)/, 'no Escape on the box that drops the words');
  const esc = fu.match(/document\.addEventListener\('keydown', \(e\) => \{\n    if \(e\.key !== 'Escape'[\s\S]*?\n  \}\);/);
  assert.ok(esc, 'one Escape listener for the line');
  assert.match(esc[0], /if \(!String\(draft\.text \|\| ''\)\.trim\(\) \|\| !\(window\.NiecUI && window\.NiecUI\.confirm\)\) \{ close\(\); draw\(\); return; \}/);
  assert.match(esc[0], /title: 'Leave without saving\?', confirmText: 'Leave without saving', cancelText: 'Stay', danger: true/);
  assert.match(esc[0], /document\.querySelector\('dialog\[open\]'\)/, 'a window open above (the question itself) keeps its own Escape');
  assert.match(fu, /cancel\.addEventListener\('click', \(\) => \{ close\(\); draw\(\); \}\);/);
});

test('Follow-up: a note on a student Admin stopped meanwhile names the new stage and keeps the words', () => {
  const api = read('student-details/portal-api.js');
  assert.match(api, /\$\{name\} is now at \$\{item\.stage\}: a stopped student takes a note only, with no next follow-up date\. Only Admin can bring the student back\. Your words are still in the box\./);
});

test('Activity shows a stored day as "3 Dec 2026"; a moment and a day that does not exist stay as they are', () => {
  const src = read('student-details/activity.js').split('\n(function () {')[0];
  const plainLine = new Function(`${src}\nreturn plainLine;`)();
  assert.strictEqual(plainLine('Jan Intake 2027 › Rina Subedi › VISA RECEIVED DATE: (blank) → "2026-12-03"'), 'Jan Intake 2027 › Rina Subedi › VISA RECEIVED DATE: (blank) → "3 Dec 2026"');
  assert.strictEqual(plainLine('Asha: finished the task; PAYMENT DATE: 2026-09-01'), 'Asha: finished the task; PAYMENT DATE: 1 Sep 2026');
  assert.strictEqual(plainLine('Saved in version-backups/2026-12-05T180000Z. Restored'), 'Restored');
  assert.strictEqual(plainLine('at 2026-12-07T10:00:00Z and 2026-02-30'), 'at 2026-12-07T10:00:00Z and 2026-02-30');
});

test('the card: the Upload window names a file\'s day as the Documents list does (the reader\'s day, not the UTC day)', () => {
  const page = read('student-details/student-page.js');
  assert.doesNotMatch(page, /uploadedAt \|\| ''\)\.slice\(0, 10\)/);
  assert.match(page, /`Replace file \$\{k\.slot \|\| 1\} \(\$\{fileDay\(k\.uploadedAt\)\}\)`/);
  assert.match(page, /uploaded \$\{fileDay\(d\.uploadedAt\)\}\./);
  assert.match(page, /Added \$\{fileDay\(d\.uploadedAt\)\}/);
  const src = page.match(/const fileDay = \(iso\) => \{[^\n]*\};/)[0];
  const Portal = { dateText: (d, l, o) => new Intl.DateTimeFormat(l, { ...o, timeZone: 'Asia/Kathmandu' }).format(d).replace(/\bSept\b/, 'Sep') };
  const fileDay = new Function('window', 'day', `${src}; return fileDay;`)({ Portal }, (v) => v);
  assert.strictEqual(fileDay('2026-12-07T22:30:00.000Z'), '8 Dec 2026', 'uploaded at 4:15 am in Nepal on 8 Dec');
  assert.strictEqual(fileDay(''), '');
});

test('Bookings reads today in Nepal; All Students says September as "Sep"', () => {
  const bk = read('student-details/bookings-page.js');
  assert.doesNotMatch(bk, /toLocaleDateString\('en-CA'\)/);
  assert.strictEqual((bk.match(/toLocaleDateString\('en-CA', \{ timeZone: 'Asia\/Kathmandu' \}\)/g) || []).length, 2);
  assert.match(read('student-details/app.js'), /timeZone: 'UTC' \}\)\.replace\(\/\\bSept\\b\/, 'Sep'\) : v \|\| 'empty'/);
});
