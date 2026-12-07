// Night review 9 (a), 7 Dec 2026: the Incentive page (counselor-incentive/), reviewed for the first time behind its own password.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { syncFromWorkbook } = require('../counselor-incentive/incentive-data');

const html = fs.readFileSync(path.join(__dirname, '..', 'counselor-incentive', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'shared', 'canvas-incentive.css'), 'utf8');

// One top-level function of the page's script, by name (it ends at the first line that is just "}").
function pageFunction(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} is on the page`);
  return html.slice(start, html.indexOf('\n}\n', start) + 2);
}

test('a student counts only with a Visa Received Date, never at Withdrawn or Visa Rejected, and in the intake of its sheet', () => {
  const sync = syncFromWorkbook({ sheets: [
    { id: 'a', name: 'Jan Intake 2027', rows: [
      { _id: '1', 'FIRST NAME': 'Has', 'APPLICATION STATUS': 'Visa Issued', 'VISA RECEIVED DATE': '2026-11-03' },
      { _id: '2', 'FIRST NAME': 'Stage only', 'APPLICATION STATUS': 'Visa Issued' },
      { _id: '3', 'FIRST NAME': 'Withdrawn', 'APPLICATION STATUS': 'Withdrawn', 'VISA RECEIVED DATE': '2026-11-03' },
      { _id: '4', 'FIRST NAME': 'Rejected', 'APPLICATION STATUS': 'Visa Rejected', 'VISA RECEIVED DATE': '2026-11-03' },
      { _id: '5', 'FIRST NAME': 'Not a day', 'APPLICATION STATUS': 'Visa Issued', 'VISA RECEIVED DATE': 'soon' },
    ] },
    { id: 'b', name: 'Sep Intake 2026', rows: [{ _id: '6', 'FIRST NAME': 'Other', 'APPLICATION STATUS': 'CAS Stage', 'VISA RECEIVED DATE': '2026-08-01' }] },
  ] });
  assert.deepStrictEqual(sync.byIntake['Jan Intake 2027'].map((s) => s.id), ['1']);
  assert.deepStrictEqual(sync.byIntake['Sep Intake 2026'].map((s) => s.id), ['6']);
});

test('the Visa Issue Date reads as the board I2 shows it ("22 Nov 2025"), September as "Sep", and odd text is left alone', () => {
  const ctx = { MONTHS_LONG: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] };
  vm.runInNewContext(pageFunction('visaDay') + '; this.visaDay = visaDay;', ctx);
  assert.strictEqual(ctx.visaDay('11/22/2025'), '22 Nov 2025');
  assert.strictEqual(ctx.visaDay('9/18/2025'), '18 Sep 2025');
  assert.strictEqual(ctx.visaDay('2026-01-05'), '5 Jan 2026');
  assert.strictEqual(ctx.visaDay('soon'), 'soon');
  assert.match(html, /c\.key === 'visaIssuedDate' \? visaDay\(s\[c\.key\]\)/, 'the Excel export writes the same day');
});

test('an empty list says why (it was a blank box): no match for a search, or no Visa Received Date yet in the intake', () => {
  const ctx = { state: { activeIntake: 'Jan Intake 2027' }, searchInput: { value: '' }, intakeStudents: () => [{}], intakeLabel: (n) => n };
  vm.runInNewContext(pageFunction('emptyText') + '; this.emptyText = emptyText;', ctx);
  ctx.searchInput.value = '<img src=x>';
  assert.strictEqual(ctx.emptyText(), 'No student in Jan Intake 2027 matches "<img src=x>".');
  ctx.searchInput.value = '';
  ctx.intakeStudents = () => [];
  assert.match(ctx.emptyText(), /^No student in Jan Intake 2027 has a Visa Received Date yet/);
  ctx.state.activeIntake = null;
  assert.match(ctx.emptyText(), /^No intake yet/);
  assert.match(html, /emptyStateEl\.textContent = visible\.length \? '' : emptyText\(\);/, 'set as text, never as HTML');
});

test('a long heading in a number column takes two lines instead of being cut off', () => {
  const last = css.lastIndexOf('thead th.num {');
  assert.ok(last > css.lastIndexOf('white-space: nowrap'), 'the two-line rule comes after the one-line rule');
  assert.match(css.slice(last), /white-space: normal !important; height: auto !important/);
});

test('a server that stops answering is shown as "sync failed", and the rate note says hourly', () => {
  assert.match(pageFunction('loadAll'), /signal: AbortSignal\.timeout\(15000\)/);
  assert.match(html, /It is fetched again every hour\./);
  assert.doesNotMatch(html, /fetched once a day/);
  assert.doesNotMatch(html, /Company Earnings \(NPR, £1 = \$\{earningsRate\.rate\}, fetched \$\{fetchedText/, 'the Excel line never reads "fetched typed in by you"');
});
