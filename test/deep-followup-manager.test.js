// Deep review of the Follow-up Team and the Manager (7 Dec 2026). Checked in the source without a browser:
//   - the Follow-up Team's Stopped list offers Add Note on its own Hold and Withdrawn students (answer 41), Bring back stays Admin's
//   - windows opened from the Follow-up list and Bookings (Mark as done?, Add update) are the canvas window, and keep the drawn ×
//   - the Assign window on Universities has no Chrome blue left (order number, Change partner)
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('Stopped rows: Add Note for an account that may write notes; Bring back only with canReturn', () => {
  const src = read('student-details/followup-page.js');
  const stop = src.slice(src.indexOf('function stopRow('), src.indexOf('function allRow('));
  assert.match(stop, /if \(s\.canReturn\)[\s\S]*act\.append\(noteButton\(s\), back\)/, 'Admin: Add Note and Bring back');
  assert.match(stop, /else if \(s\.canNote\) act\.append\(noteButton\(s\)\)/, 'the Follow-up Team: Add Note only');
});

test('Follow-up and Bookings windows are the canvas window and keep the drawn close icon', () => {
  const css = read('shared/chrome.css');
  assert.match(css, /main\.p-page\.fu-page\):not\(#fu0\):not\(#fu1\) dialog\.p-dialog \.btn\.btn-primary \{[^}]*#166534/, 'green main button');
  const x = css.match(/main\.p-page\.fu-page\):not\(#fu0\):not\(#fu1\) dialog\.p-dialog \.p-x \{([^}]*)\}/);
  assert.ok(x, 'the × rule is there');
  assert.doesNotMatch(x[1], /background:/, 'background-color only, so the drawn × (a background image) stays');
});

test('Universities: the Assign window has the page green, not Chrome blue', () => {
  const css = read('student-details/universities-green.css');
  assert.match(css, /\.p-dialog li::before \{ background: var\(--uv-green\)/);
  assert.match(css, /\.p-dialog \.p-link \{ color: var\(--uv-green\)/);
});
