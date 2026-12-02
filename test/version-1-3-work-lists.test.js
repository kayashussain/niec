// Version 1.3, work lists and the figures behind them (see the commit messages for the why). All students are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('the removed Follow-up addresses answer 410 before any check of who asks', () => {
  const api = read('student-details/portal-api.js');
  const gone = api.indexOf("sendJSON(res, 410, { error: 'Follow-up (messages to many students) was removed.");
  assert.ok(gone > 0);
  // No 403 about /api/bulk/* is left anywhere (it would come first for some teams and hide the 410).
  assert.ok(!/\/api\/bulk\/[a-z-]+'[^\n]*sendJSON\(res, 403/.test(api), 'no 403 for the removed addresses');
});
