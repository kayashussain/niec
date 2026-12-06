'use strict';
// The current intake is the one that starts last, by the month and year in its name, never just the sheet created last
// (6 Dec 2026: "Sep Intake 2026" was added that morning for its finished students and became the current intake for every team).
const test = require('node:test');
const assert = require('node:assert');
const Teams = require('../shared/teams');

const sheet = (name, created) => ({ name, id: 'sheet-' + Date.parse(created).toString(36) + 'abcde', rows: [] });

test('an earlier intake added later never becomes the current intake', () => {
  const list = [sheet('Jan Intake 2027', '2026-06-11T18:57Z'), sheet('April/May 2027', '2026-12-01T04:44Z'), sheet('Sep Intake 2026', '2026-12-06T05:29Z')];
  assert.strictEqual(Teams.newestSheet(list).name, 'April/May 2027');
});

test('the same start, or no date in the names: the sheet created last', () => {
  assert.strictEqual(Teams.newestSheet([sheet('Sheet 1', '2026-01-01T00:00Z'), sheet('Sheet 2', '2026-02-01T00:00Z')]).name, 'Sheet 2');
  assert.strictEqual(Teams.newestSheet([sheet('Jan Intake 2027', '2026-01-01T00:00Z'), sheet('Jan 2027 (branch)', '2026-02-01T00:00Z')]).name, 'Jan 2027 (branch)');
  assert.strictEqual(Teams.newestSheet([]), null);
});

test('the All Students page chooses the same intake as the server', () => {
  const app = require('fs').readFileSync(require('path').join(__dirname, '..', 'student-details', 'app.js'), 'utf8');
  assert.ok(app.includes('const later = (a, b) => (startOf(a) - startOf(b)) || (createdAt(a) - createdAt(b));'));
});
