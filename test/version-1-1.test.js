// Version 1.1 (the owner, 29 Nov 2026): guards for the changes of the release. See VERSION-1.1.md.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { tempDir } = require('./helpers/temp-dir');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('1.1: the mailbox key is never written over an existing one', () => {
  const dir = tempDir('sr360-mailkey-');
  const { createUserMail } = require('../student-details/user-mail');
  fs.writeFileSync(path.join(dir, 'mail-key'), Buffer.alloc(10, 1)); // a key file of the wrong size
  const box = createUserMail(dir);
  const before = fs.readFileSync(path.join(dir, 'mail-key'));
  assert.throws(() => box.save ? box.save('u1', { from: 'a@example.org', user: 'a', pass: 'p', host: 'h', port: 465 }) : (() => { throw new Error('x'); })());
  assert.deepStrictEqual(fs.readFileSync(path.join(dir, 'mail-key')), before, 'the old key file is left as it is');
});

test('1.1: Documents tasks are no longer turned into Application tasks at every start', () => {
  assert.ok(!/retagTasks\('documents', 'application'\)/.test(read('student-details/server.js')));
});

test('1.1: no search engine for course pages unless switched on', async () => {
  const { createCourseFinder } = require('../student-details/course-finder');
  let asked = 0;
  const off = createCourseFinder({ enabled: false, fetchFn: async () => { asked += 1; return new Response(''); } });
  const r = await off.lookup({ university: 'X', course: 'MSc Y', hosts: ['x.ac.uk'] });
  assert.strictEqual(r.link, '');
  assert.strictEqual(asked, 0, 'nothing asked of a search engine');
  assert.match(read('student-details/server.js'), /createCourseFinder\(\{ enabled: process\.env\.COURSE_SEARCH === 'on' \}\)/);
});

test('1.1: no documents list, no student portal, no Follow-up page', () => {
  const Fields = require('../student-details/card-fields');
  assert.strictEqual(Fields.DOCUMENTS, undefined);
  assert.strictEqual(Fields.documentsFor, undefined);
  for (const f of ['student-details/mock-api.js', 'student-details/my-portal.html', 'student-details/my-portal-page.js', 'student-details/shortlist.js']) {
    assert.ok(!fs.existsSync(path.join(__dirname, '..', f)), `${f} is gone`);
  }
  assert.ok(!read('shared/header.js').includes("['bulk', '/bulk', 'Follow-up']"), 'no Follow-up in the menu');
  assert.match(read('shared/header.js'), /Your email and signature/, 'the own setup stays in the account menu');
});

test('1.1: a CAS deadline that has passed closes that intake for the university', () => {
  const real = Date;
  const at = (iso) => { const fixed = new real(iso).getTime(); global.Date = class extends real { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } }; };
  try {
    const FP = require('../student-details/fact-present');
    const u = { name: 'Test', profile: { own: false, levels: [], deadlines: ['Pre-CAS interview recorded - Wednesday 16 December 2026', 'Latest CAS issuance - priority visa service - Thursday 7 January 2027'],
      courses: [{ name: 'A', start: 'Jan 2027', level: 'Foundation' }, { name: 'B', start: 'May 2027', level: 'Foundation' }] } };
    at('2027-01-05T06:00:00Z');
    assert.strictEqual(FP.casClosedOf(u), null, 'before the last CAS deadline: open');
    assert.deepStrictEqual(FP.pageData(u).courses.map((c) => c.name), ['A', 'B'], 'January and May side by side');
    at('2027-01-08T06:00:00Z');
    assert.strictEqual(FP.casClosedOf(u).season, 'January 2027');
    assert.deepStrictEqual(FP.pageData(u).courses.map((c) => c.name), ['B'], 'January closed: only May');
  } finally { global.Date = real; }
});

test('1.1: Incentive counts a student by the Visa Received Date, not the stage', () => {
  const { syncFromWorkbook } = require('../counselor-incentive/incentive-data');
  const out = syncFromWorkbook({ sheets: [{ name: 'Jan', rows: [
    { _id: 'a', 'APPLICATION STATUS': 'Visa Issued' },
    { _id: 'b', 'APPLICATION STATUS': 'Visa Issued', 'VISA RECEIVED DATE': '2026-11-02' },
    { _id: 'c', 'APPLICATION STATUS': 'CAS Issued', 'VISA RECEIVED DATE': '2026-11-03' },
    { _id: 'd', 'APPLICATION STATUS': 'Visa Rejected', 'VISA RECEIVED DATE': '2026-11-03' },
    { _id: 'e', 'APPLICATION STATUS': 'Visa Issued', 'VISA RECEIVED DATE': 'pending' },
  ] }] });
  assert.deepStrictEqual(out.byIntake.Jan.map((x) => x.id).sort(), ['b', 'c']);
});
