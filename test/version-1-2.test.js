// Version 1.2 (the owner, 29 Nov 2026: "a stage is not an event"): guards for the release. See VERSION-1.2.md.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const D = require('../student-details/dashboard-stats');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const row = (stage, extra = {}) => ({ 'FIRST NAME': 'A', 'APPLICATION STATUS': stage, ...extra });

test('1.2: payments, CAS, lodging and visas are counted from their saved days, never from the stage alone', () => {
  const wb = { sheets: [{ id: 's', name: 'Jan', rows: [
    row('CAS Stage'), // no Payment Date: not paid
    row('CAS Stage', { 'PAYMENT DATE': '2026-11-01' }), // paid
    row('Visa Issued'), // no dates at all: nothing after the mock counted
    row('Visa Issued', { 'VISA RECEIVED DATE': '2026-11-02' }), // the visa proves every earlier step but the payment (answer 73)
    row('Payment Stage', { 'PAYMENT DATE': 'pending' }), // a word is not a day
  ] }] };
  const d = D.buildDashboard(wb, {});
  assert.strictEqual(d.kpis.paymentsMade, 1, 'answer 73: only the saved Payment Date');
  assert.strictEqual(d.kpis.visaIssued, 1, 'the visa date counts, the stage alone does not');
  assert.strictEqual(d.kpis.conversionRate, 20);
  assert.deepStrictEqual(d.quality.atStageNoDate, { paid: 3, cas: 1, lodged: 1, visa: 1 }, 'the students to fill in (answer 73: the visa without a Payment Date too)');
  // The first steps still count from Mock Stage onward (a team cannot move a student there without them).
  assert.strictEqual(D.buildDashboard({ sheets: [{ id: 's', name: 'Jan', rows: [row('Mock Stage')] }] }, {}).kpis.applicationsSubmitted, 1);
});

test('1.2: one rule on every page (team and branch figures use the Dashboard rule)', () => {
  const api = read('student-details/portal-api.js');
  assert.ok(!/stage === 'Visa Issued' \|\| (?:\(!again && )?text\(row\['VISA RECEIVED DATE'\]\)/.test(api), 'no visa counted from the stage or any text');
  assert.ok(!/\['CAS Stage', 'CAS Issued', 'Visa Lodge', 'Visa Issued'\]\.includes\(st\)\) v\.paid/.test(api), 'no payment counted from the stage');
  assert.match(api, /'Payments made'\]\]/, 'the Mock dashboard says what it counts');
  const branch = read('student-details/branch-insights.js');
  assert.match(branch, /r\.visa = Boolean\(e\.visa\);/);
});

test('1.2: the day of an event holds only a real date, on the server too', () => {
  assert.match(read('student-details/server.js'), /EVENT_DATE_COLUMNS\.has\(col\) && String\(value \?\? ''\)\.trim\(\) && !require\('\.\/dashboard-stats'\)\.isoDate\(value\)/);
  assert.match(read('student-details/app.js'), /EVENT_DATE_COLS\.has\(col\) && val && !toISODate\(val\)\) \{ notDates \+= 1; continue; \}/);
});

test('1.2: stageGaps says which step a stage is past while its day is missing', () => {
  const p = (st, x) => D.progressOf(row(st, x), st);
  assert.deepStrictEqual(D.stageGaps('Visa Lodge', p('Visa Lodge', { 'PAYMENT DATE': '2026-10-01', 'CAS RECEIVED DATE': '2026-10-20' })), { paid: false, cas: false, lodged: true, visa: false });
  assert.deepStrictEqual(D.stageGaps('Payment Stage', p('Payment Stage')), { paid: false, cas: false, lodged: false, visa: false }, 'Payment Stage waits for the payment');
});

test('1.2: Partners: an email route has To and CC (each one or more addresses); a link has its username and password', () => {
  const { applyRoute } = require('../student-details/direct');
  const email = applyRoute({ apply: 'apply@uni.ac.uk; intl@uni.ac.uk', applyCc: 'me@niec.com, boss@niec.com', applyUser: 'u', applyPassword: 'p' });
  assert.deepStrictEqual(email, { applyPortal: '', applyEmail: 'apply@uni.ac.uk, intl@uni.ac.uk', applyCc: 'me@niec.com, boss@niec.com', applyUser: '', applyPassword: '' });
  const link = applyRoute({ apply: 'portal.partner.com', applyCc: 'me@niec.com', applyUser: 'u', applyPassword: 'p' });
  assert.deepStrictEqual([link.applyPortal, link.applyEmail, link.applyCc, link.applyUser, link.applyPassword], ['https://portal.partner.com/', '', '', 'u', 'p']);
  assert.strictEqual(applyRoute({ apply: 'apply@uni.ac.uk', applyCc: 'not an email' }).applyCc, '', 'a CC that is not email addresses is not kept');
  assert.strictEqual(applyRoute({ apply: 'apply@uni.ac.uk, oops' }).applyEmail, '', 'one wrong address: not an email route');
  assert.strictEqual(applyRoute({ applyEmail: 'old@uni.ac.uk' }).applyEmail, 'old@uni.ac.uk', 'a stored single address reads as before');
});
