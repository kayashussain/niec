// Admin's Dashboard drew nothing on live (7 Dec 2026): its first answers came inside the page, small enough to be handed over at once,
// so dashboard.js drew before dashboard-insights.js had run, found no window.DashText and stopped. The words file must come first.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('the Dashboard loads its words (dashboard-insights.js) before dashboard.js', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'dashboard.html'), 'utf8');
  const words = html.indexOf('<script src="dashboard-insights.js"');
  const page = html.indexOf('<script src="dashboard.js"');
  assert.ok(words > 0 && page > 0, 'both scripts are on the page');
  assert.ok(words < page, 'dashboard-insights.js comes before dashboard.js');
});
