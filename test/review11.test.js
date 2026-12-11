// Review 11 (11 Dec 2026): round 10 changed the agent's words on the Dashboard, but the Dashboard is a branch's page too (answer 84),
// so every branch read them as well: "Payment date saved" (board B2 and decision 2 say "Payment Date saved", CSS-CHANGES.md of
// 6 Dec 2026) and "One line for each university applied to" (it read "the branch applied to"). NIEC's teams keep their words; only an
// agent's Dashboard reads the agent's words. Made-up data only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'my-dashboard-page.js'), 'utf8');

test('review 11: a branch keeps board B2\'s words on its Dashboard, an agent reads its own', () => {
  assert.match(src, /'Deposits paid', forAgent \? 'Payment date saved' : 'Payment Date saved'\]/);
  assert.match(src, /`One line for each university \$\{forAgent \? '' : 'the branch '\}applied to\. /);
  assert.match(src, /let forAgent = false;/);
  assert.match(src, /const draw = \(\) => \{\n\s+forAgent = !!d\.agent;/);
  assert.ok(!/'Deposits paid', 'Payment date saved'/.test(src), 'never the agent\'s words for every team');
});

test('review 11: the two sentences as each reads them', () => {
  // The two expressions, run for a branch and for an agent.
  const pay = src.match(/'Deposits paid', (forAgent \? '[^']*' : '[^']*')\]/)[1];
  const uni = src.match(/(`One line for each university \$\{forAgent \? '' : 'the branch '\}applied to\. )/)[1] + '`';
  for (const [forAgent, p, u] of [[false, 'Payment Date saved', 'One line for each university the branch applied to. '], [true, 'Payment date saved', 'One line for each university applied to. ']]) {
    assert.strictEqual(vm.runInNewContext(pay, { forAgent }), p);
    assert.strictEqual(vm.runInNewContext(uni, { forAgent }), u);
  }
});
