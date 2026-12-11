'use strict';
// Live check of 11 Dec 2026: Partners > Agents' "No registration is waiting" line opened /niec/agent-register but its words read
// https://studentrecruit360.com/agent-register (without /niec), so a copied address was wrong. The words now show the link's real address.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const B = require('../student-details/base-path');

const src = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'agent-requests-box.js'), 'utf8');

test('the registration link shows the address it opens, on live under /niec/ too', () => {
  const live = B.rewriteText(src, '/niec');
  assert.match(live, /href="\/niec\/agent-register"[^>]*data-role="regLink"/, 'on live the link goes under /niec/');
  assert.match(src, /regLink\.textContent = regLink\.href/, 'the words are the link\'s own address');
});
