// Review 7 (10 Dec 2026): faults found in answers 81 to 85 and fixed. Made-up students and accounts only.
//   1. Restore (answer 81) after a removal (answer 83): the files of a type moved down when one was removed, so the backup's list named
//      a kept file under its old place too. The restore put that entry back beside the moved one: one file listed twice, and removing
//      the copy deleted the file the other line still named.
//   2. Remove and replace say which file they mean (answer 83): the card sends the day the file was uploaded; when another person
//      removed or replaced a file meanwhile (the files moved down), the request is refused (409) instead of deleting or replacing the
//      file that now sits in that place. Two people adding "file 2" at once: the second is refused, never replacing the first.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { createStudentFiles } = require('../student-details/student-files');
const { tempDir } = require('./helpers/temp-dir');
const { startServer } = require('./helpers/card-files-server');

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
const PDF2 = Buffer.from('%PDF-1.4\n% the second file\n%%EOF\n');
const PDF3 = Buffer.from('%PDF-1.4\n% the third file\n%%EOF\n');

test('restore after a removal: a moved file is never listed twice, and no gap is left', (t) => {
  const dir = tempDir('niec-review7-restore-', t);
  const files = createStudentFiles({ dir });
  files.save('row-a', 'academics', 'Made Up', '.pdf', PDF, 'Owner Demo', 1);
  files.save('row-a', 'academics', 'Made Up', '.pdf', PDF2, 'Owner Demo', 2);
  const saved = files.lists(); // the daily backup
  files.remove('row-a', 'academics', 1, 'Made Up'); // file 2 moves down to file 1
  files.restoreLists(saved);
  const ix = files.index('row-a');
  const stored = Object.values(ix).map((e) => e.stored);
  assert.strictEqual(new Set(stored).size, stored.length, `each file listed once: ${JSON.stringify(ix)}`);
  assert.deepStrictEqual(Object.keys(ix), ['academics']);
  assert.ok(fs.readFileSync(files.file('row-a', 'academics', 1).path).equals(PDF2));
});

test('restore: an entry whose earlier file is gone comes back in the first free place, not after a gap', (t) => {
  const dir = tempDir('niec-review7-gap-', t);
  const files = createStudentFiles({ dir });
  files.save('row-a', 'passport', 'Made Up', '.pdf', PDF, 'Owner Demo', 1);
  files.save('row-a', 'passport', 'Made Up', '.pdf', PDF2, 'Owner Demo', 2);
  const saved = files.lists();
  // Both removed after the backup, and a third file uploaded: the old file 1 is gone, the old file 2 too.
  files.remove('row-a', 'passport', 1, 'Made Up');
  files.remove('row-a', 'passport', 1, 'Made Up');
  assert.deepStrictEqual(files.index('row-a'), {});
  // A backup listing file 2 only (its file 1 gone) must not leave file 2 without a file 1.
  const only2 = { 'row-a': { 'passport#2': saved['row-a']['passport#2'] } };
  fs.writeFileSync(path.join(dir, 'student-files', 'row-a', saved['row-a']['passport#2'].stored), PDF2);
  files.restoreLists(only2);
  const ix = files.index('row-a');
  assert.deepStrictEqual(Object.keys(ix), ['passport'], JSON.stringify(ix));
  assert.strictEqual(ix.passport.slot, 1);
});

test('the files module: remove and replace refuse when the file in that place is not the one the person saw', (t) => {
  const dir = tempDir('niec-review7-at-', t);
  const files = createStudentFiles({ dir });
  const a = files.save('row-a', 'academics', 'Made Up', '.pdf', PDF, 'Owner Demo', 1).entry;
  for (const until = Date.now() + 3; Date.now() < until;) { /* a later millisecond */ }
  const b = files.save('row-a', 'academics', 'Made Up', '.pdf', PDF2, 'Owner Demo', 2).entry;
  assert.notStrictEqual(a.uploadedAt, b.uploadedAt);
  // Person 1 removes file 1 (B moves to 1). Person 2, on an older card, still asks to remove "file 1" = A: refused, B kept.
  assert.ok(files.remove('row-a', 'academics', 1, 'Made Up', a.uploadedAt).removed);
  const again = files.remove('row-a', 'academics', 1, 'Made Up', a.uploadedAt);
  assert.strictEqual(again.status, 409, JSON.stringify(again));
  assert.ok(fs.readFileSync(files.file('row-a', 'academics', 1).path).equals(PDF2), 'file B is kept');
  // Replace file 1 that was A: refused, B kept.
  const rep = files.save('row-a', 'academics', 'Made Up', '.pdf', PDF3, 'Owner Demo', 1, a.uploadedAt);
  assert.strictEqual(rep.status, 409);
  assert.ok(fs.readFileSync(files.file('row-a', 'academics', 1).path).equals(PDF2));
  // "Add as file 2" while someone else added a file 2 meanwhile: refused ("none" = the place was empty).
  files.save('row-a', 'academics', 'Made Up', '.pdf', PDF, 'Owner Demo', 2, 'none');
  const add = files.save('row-a', 'academics', 'Made Up', '.pdf', PDF3, 'Owner Demo', 2, 'none');
  assert.strictEqual(add.status, 409);
  // The right file named: done. Nothing named (an older page): as before.
  const cur = files.index('row-a').academics;
  assert.ok(files.save('row-a', 'academics', 'Made Up', '.pdf', PDF3, 'Owner Demo', 1, cur.uploadedAt).entry);
  assert.ok(files.remove('row-a', 'academics', 2, 'Made Up').removed);
});

test('the server: a stale remove or replace is refused with 409 and nothing is deleted', { timeout: 120000 }, async (t) => {
  const { client } = await startServer(t);
  const asha = await client('asha');
  assert.strictEqual((await asha.upload('app1', 'statement-of-purpose', '.pdf', PDF, 1)).status, 200);
  assert.strictEqual((await asha.upload('app1', 'statement-of-purpose', '.pdf', PDF2, 2)).status, 200);
  const list = (await asha('GET', '/api/cards/app1')).json.documents.filter((d) => d.key === 'statement-of-purpose').sort((x, y) => x.slot - y.slot);
  const at1 = encodeURIComponent(list[0].uploadedAt);
  assert.strictEqual((await asha('POST', `/api/cards/app1/files/statement-of-purpose/remove?slot=1&at=${at1}`, {})).status, 200);
  const twice = await asha('POST', `/api/cards/app1/files/statement-of-purpose/remove?slot=1&at=${at1}`, {});
  assert.strictEqual(twice.status, 409, JSON.stringify(twice.json));
  assert.match(twice.json.error, /changed/);
  assert.ok((await asha.download('app1', 'statement-of-purpose', 1)).buf.equals(PDF2), 'the moved file is kept');
  // The page sends the day it saw.
  const page = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'student-page.js'), 'utf8');
  assert.match(page, /\/remove\?slot=\$\{f\.slot \|\| 1\}&at=\$\{encodeURIComponent\(f\.uploadedAt \|\| ''\)\}/);
  assert.match(page, /&at=\$\{encodeURIComponent\(at\)\}/);
});

// 3. Answer 84: "A Defer set by a team on such a student waits." A student whose application is kept on the card only (applied to
//    another university than the one on All Students, so the sheet's application day is empty) was moved by Admin's All Students to
//    the next intake at Inquiry by itself. It now waits (the server is asked), with the ⚠ for Admin; a student with none moves as before.
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const { launchOffline } = require('./helpers/offline-browser');

test('All Students: a Defer student whose application is on the card only is not moved to Inquiry by itself', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const S = 'APPLICATION STATUS';
  const { base, rowOf, dir } = await startServer(t, {
    sheets: ['Jan Intake 2027', 'Sep Intake 2027'],
    rows: [
      { _id: 'defcard', 'FIRST NAME': 'Kamala', 'LAST NAME': 'Testcard', [S]: 'Defer', 'STUDENT SOURCE': 'Social Media', 'UNIVERSITY NAME': 'Made Up University A' },
      { _id: 'defnone', 'FIRST NAME': 'Bimal', 'LAST NAME': 'Testnone', [S]: 'Defer', 'STUDENT SOURCE': 'Social Media' },
    ],
    cards: { defcard: { profile: {}, notes: [], messages: [], options: [{ id: 'opt000000001', university: 'Made Up University B', course: 'MSc Made Up', applied: '2026-11-02', addedAt: '2026-11-01T05:00:00.000Z', addedBy: 'Owner Demo' }] } },
  });
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: 'Made-Up-Password-2026' } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/students');
  await page.waitForSelector('#headerRow th');
  // The student with none goes on as before; then the one with an application on the card must still be in Jan 2027 at Defer.
  const sheetOf = (id) => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8')).sheets.find((sh) => sh.rows.some((r) => r._id === id));
  for (let i = 0; i < 60 && sheetOf('defnone').name !== 'Sep Intake 2027'; i += 1) await new Promise((r) => setTimeout(r, 250));
  assert.strictEqual(sheetOf('defnone').name, 'Sep Intake 2027', 'no application: the next intake, as before');
  assert.strictEqual(rowOf('defnone')[S], 'Inquiry');
  await new Promise((r) => setTimeout(r, 1500));
  assert.strictEqual(sheetOf('defcard').name, 'Jan Intake 2027', 'the application on the card keeps the student where it is');
  assert.strictEqual(rowOf('defcard')[S], 'Defer');
  // Admin sees the ⚠ button to choose its intake.
  await page.fill('#search', 'Kamala');
  await page.locator('#body tr', { hasText: 'Testcard' }).locator('button.defer-choose').waitFor();
  assert.deepStrictEqual(errors, []);
});

// 4. Answer 85, "no false alarms first": real documents in their own slot were warned about. A CV with "Passport No." among the
//    personal details and "Academic Qualification" / "Experience" headings (no "Education" or "Skills"); a degree certificate that says
//    the medium of instruction; a study plan written about "the applicant" that names IELTS; a bank balance letter whose bank is named
//    "Limited" and that mentions the tuition fee deposit. The owner's own case (an MOI letter in Statement Of Purpose or Academics) still warns.
test('doc-kind: real documents in their own slot are not warned about; an MOI in the SOP or Academics still is', () => {
  const DocKind = require('../student-details/doc-kind');
  const own = {
    'curriculum-vitae': 'RAM BAHADUR THAPA. Kathmandu, Nepal. Phone 9800000000. Passport No: PA1234567. Date of birth 1 Jan 2000. Experience: Sales officer, ABC Pvt Ltd 2021-2023. Academic Qualification: BBS Tribhuvan University 2022. Languages: English, Nepali. References available on request.',
    academics: 'Tribhuvan University. This is to certify that Ram Thapa having passed the examination of Bachelor of Business Studies held in 2022 has been awarded the degree in First Division. The medium of instruction was English.',
    'statement-of-purpose': 'Study plan. The applicant completed the Bachelor of Business Studies from Tribhuvan University in 2023, transcript attached. The applicant scored overall band 6.5 in IELTS and wishes to pursue an MBA in the United Kingdom to build a career in finance and return to Nepal afterwards.',
    'education-loan-bank-statement': 'To whom it may concern. This is to certify that Mr Ram Thapa holds a savings account no 0123456 with Nabil Limited, Kathmandu. The closing amount as of 1 Dec 2026 is NPR 3,500,000, sufficient for the tuition fee deposit and living costs in the UK.',
  };
  Object.entries(own).forEach(([key, words]) => assert.strictEqual(DocKind.check(words, key), null, `${key}: ${JSON.stringify(DocKind.check(words, key))}`));
  const moi = 'This is to certify that Ram Thapa studied Bachelor of Business Studies at our college from 2018 to 2022 and the medium of instruction throughout the programme was English.';
  assert.strictEqual(DocKind.check(moi, 'statement-of-purpose').kind, 'moi');
  assert.strictEqual(DocKind.check(moi, 'academics').kind, 'moi');
  assert.strictEqual(DocKind.check(moi, 'curriculum-vitae').kind, 'moi');
});

// 5. Answer 84 added the "Offer Letter" and "Deferred Offer Letter" documents after doc-kind.js was written, where the offer letter fitted
//    no slot: a passport or a CAS letter chosen for the Offer Letter was never asked about. The offer letter is now the one that fits them;
//    an offer (or deferred offer) letter in its own slot says nothing.
test('doc-kind: the Offer Letter and Deferred Offer Letter slots know an offer letter', () => {
  const DocKind = require('../student-details/doc-kind');
  const offer = 'Dear Made Up, we are pleased to make you an unconditional offer of a place on the MSc Project Management starting January 2027 at the University of Example. Please accept your offer online.';
  const deferred = 'Dear Made Up, following your request we have deferred your place to the September 2027 intake. Your offer conditions stay the same. Please accept the deferred offer online.';
  const cas = 'Confirmation of Acceptance for Studies. CAS number E4G1234567. Sponsor licence number ABC. Course start date 20 Jan 2027.';
  assert.strictEqual(DocKind.check(offer, 'offer-letter'), null);
  assert.strictEqual(DocKind.check(deferred, 'deferred-offer-letter'), null);
  assert.strictEqual(DocKind.check(offer, 'deferred-offer-letter'), null, 'an offer letter in the deferred slot is not called wrong');
  assert.strictEqual(DocKind.check(cas, 'offer-letter').kind, 'cas');
  assert.strictEqual(DocKind.check(offer, 'cas-letter').kind, 'offer', 'as before');
});

test('the card: Remove on a file another person removed meanwhile removes nothing and shows the documents as they are now', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { client, base } = await startServer(t);
  const owner = await client('owner');
  assert.strictEqual((await owner.upload('app1', 'academics', '.pdf', PDF, 1)).status, 200);
  await new Promise((r) => setTimeout(r, 5));
  assert.strictEqual((await owner.upload('app1', 'academics', '.pdf', PDF2, 2)).status, 200);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'asha', password: 'Made-Up-Password-2026' } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/student?id=app1');
  await page.getByRole('tab', { name: /^Application/ }).click();
  const row = page.locator('.lg-docs .nc-doc', { hasText: 'Academics' });
  await row.locator('.nc-doc-file').nth(1).waitFor();
  // Meanwhile the owner removes file 1: file 2 (PDF2) becomes file 1.
  assert.strictEqual((await owner.remove('app1', 'academics', 1)).status, 200);
  await row.locator('.nc-doc-file').nth(0).getByRole('button', { name: 'Change' }).click();
  await row.getByRole('menuitem', { name: 'Remove this file' }).click();
  await page.locator('dialog.ui-dialog[open]').getByRole('button', { name: 'Remove' }).click();
  await page.locator('.ui-toast-text', { hasText: 'changed by someone else' }).waitFor();
  assert.ok((await owner.download('app1', 'academics', 1)).buf.equals(PDF2), 'the other file is kept');
  assert.strictEqual(await row.locator('.nc-doc-file').count(), 0, 'the card shows one file now');
  assert.deepStrictEqual(errors, []);
});
