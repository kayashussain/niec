// The owner's answer 85 (10 Dec 2026): warn when a team uploads the wrong document into a slot (an MOI into Statement Of Purpose or
// Academics). Warn, never block.
//   1. The same file twice: the server compares the bytes with the student's other kept files (size, then SHA-256); the same as a file
//      kept under another document is not saved (409, warning "same-file") unless the request says &confirm=1; Activity notes it.
//   2. The words: doc-kind.js says when a document's words clearly belong to another kind (a strong phrase of it and nothing of the
//      chosen one); nothing read, nothing said.
//   3. The page: the portal's own question window, "Choose another file" or "Upload anyway", for both.
// Made-up students, accounts and documents only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const DocKind = require('../student-details/doc-kind');
const Fields = require('../student-details/card-fields');
const { startServer, PASSWORD } = require('./helpers/card-files-server');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const ROOT = path.join(__dirname, '..');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
const PDF2 = Buffer.from('%PDF-1.4\n% another made-up file\n%%EOF\n');

// A real one-page PDF whose page says `words` (Helvetica), with a correct cross-reference table, so the PDF reader reads its text.
function pdfSaying(words) {
  const esc = (s) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const lines = words.match(/.{1,80}(\s|$)/g).map((l, i) => `BT /F1 11 Tf 40 ${780 - i * 16} Td (${esc(l.trim())}) Tj ET`).join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(lines)} >>\nstream\n${lines}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const at = [];
  objs.forEach((o, i) => { at.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const SAMPLES = {
  moi: 'To whom it may concern. This is to certify that Ms Made Up was a regular student of Bachelor of Business Studies at Example Campus, Example University, from 2019 to 2023. The medium of instruction for the entire programme was English.',
  sop: 'Statement of Purpose. I am applying for the MSc Project Management because my interest in leading teams grew during my two years at a construction firm. I believe the course will help me reach my goal of managing large projects in Nepal.',
  academics: 'Example University, Office of the Controller of Examinations. Academic Transcript. Name: Made Up. Programme: BBS. Subject code, full marks, pass marks, marks obtained. Grade point average 3.4. Semester I to VIII.',
  passport: 'Government of Nepal Passport. Type P. Country code NPL. Passport No 01234567. Surname UP. Given names MADE. Nationality Nepalese. Date of birth 01 JAN 2000. Date of expiry 01 JAN 2030. P<NPLUP<<MADE<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<',
  english: 'IELTS Test Report Form. Academic. Candidate: Made Up. Listening 7.0 Reading 6.5 Writing 6.0 Speaking 6.5 Overall Band Score 6.5. Test date 01 Jun 2026.',
  cv: 'Curriculum Vitae. Made Up. Education: BBS, Example University, 2023. Work experience: Assistant, Example Firm, 2023 to 2025. Skills: Excel, communication, project planning. Languages: English, Nepali.',
  lor: 'Letter of Recommendation. I have known Made Up for four years as her lecturer at Example Campus. She was among the best students in my classes and I strongly recommend her for postgraduate study in the United Kingdom.',
  offer: 'Dear Made Up, we are pleased to make you an unconditional offer of a place on the MSc Project Management starting January 2027 at the University of Example. Please accept your offer online.',
  cas: 'Confirmation of Acceptance for Studies. CAS number E4G1234567. Sponsor: University of Example. Course: MSc Project Management. Course start date 26 January 2027. Tuition fee 15,000.00, paid 5,000.00.',
  receipt: 'Payment receipt. University of Example. Received from Made Up. Amount paid 5,000.00 GBP, tuition fee deposit for MSc Project Management, January 2027. Reference 123456.',
  medical: 'IOM Kathmandu. Tuberculosis test certificate. Chest X-ray examined, no active pulmonary tuberculosis found. Applicant Made Up, passport no 01234567. Valid for six months.',
  bank: 'Example Bank Limited. Bank statement of account for Made Up from 01 Jun 2026 to 30 Nov 2026. Opening balance, deposits, withdrawals, closing balance NPR 3,500,000.00. Education loan sanction letter attached.',
  visa: 'UK Visas and Immigration. Your eVisa. View and prove your immigration status online. Share code W12 345 678. Student route, valid until 31 January 2029. UKVI account details.',
};

test('doc-kind: each document reads as itself and as nothing else in its own slot', () => {
  const own = { moi: 'english-test-report', sop: 'statement-of-purpose', academics: 'academics', passport: 'passport', english: 'english-test-report', cv: 'curriculum-vitae', lor: 'letter-of-recommendation', cas: 'cas-letter', receipt: 'payment-receipt-1st-installment', medical: 'medical-report', bank: 'education-loan-bank-statement', visa: 'e-visa' };
  Object.entries(own).forEach(([kind, key]) => {
    assert.ok(Fields.documentType(key), key);
    assert.strictEqual(DocKind.check(SAMPLES[kind], key), null, `${kind} in its own slot says nothing`);
    const s = DocKind.scores(SAMPLES[kind]);
    const best = Object.entries(s).sort((a, b) => b[1] - a[1])[0][0];
    assert.strictEqual(best, kind, `${kind} reads as ${kind}: ${JSON.stringify(s)}`);
  });
  // The owner's example: an MOI in Statement Of Purpose or in Academics.
  assert.deepStrictEqual(DocKind.check(SAMPLES.moi, 'statement-of-purpose'), { kind: 'moi', name: 'Medium of Instruction letter' });
  assert.deepStrictEqual(DocKind.check(SAMPLES.moi, 'academics'), { kind: 'moi', name: 'Medium of Instruction letter' });
  assert.strictEqual(DocKind.check(SAMPLES.passport, 'academics').kind, 'passport');
  assert.strictEqual(DocKind.check(SAMPLES.offer, 'cas-letter').kind, 'offer');
  assert.strictEqual(DocKind.check(SAMPLES.cas, 'medical-report').kind, 'cas');
  // A CAS statement names what was paid: in a Payment Receipt slot that is given the benefit of the doubt (no warning).
  assert.strictEqual(DocKind.check(SAMPLES.cas, 'payment-receipt-1st-installment'), null);
  assert.strictEqual(DocKind.check(SAMPLES.english, 'passport').kind, 'english');
  // The English test and the MOI share one slot (answer 80): either says nothing there, and a letter with both stays quiet.
  assert.strictEqual(DocKind.check(SAMPLES.english, 'english-test-report'), null);
  assert.strictEqual(DocKind.check(`${SAMPLES.moi} Her IELTS overall band was 6.5 in English.`, 'english-test-report'), null);
  // Mixed: a statement of purpose that names an English test and the medium of instruction is still a statement of purpose.
  assert.strictEqual(DocKind.check(`${SAMPLES.sop} The medium of instruction of my bachelor was English and my IELTS overall band is 6.5.`, 'statement-of-purpose'), null);
  // Nothing read (a scan or a picture), very little read, or the slot that takes anything: no warning.
  assert.strictEqual(DocKind.check('', 'statement-of-purpose'), null);
  assert.strictEqual(DocKind.check('   \n  ', 'academics'), null);
  assert.strictEqual(DocKind.check('IELTS', 'academics'), null);
  assert.strictEqual(DocKind.check(SAMPLES.moi, 'additional-supporting-document'), null);
  // Words of no known kind: no warning.
  assert.strictEqual(DocKind.check('Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.', 'passport'), null);
  assert.strictEqual(DocKind.article('English test report'), 'an');
  assert.strictEqual(DocKind.article('Statement of Purpose'), 'a');
});

test('the server: the same file as another document is not saved until confirmed, and Activity says so', { timeout: 120000 }, async (t) => {
  const { client, dir } = await startServer(t);
  const owner = await client('owner');
  const asha = await client('asha');
  assert.strictEqual((await asha.upload('app1', 'english-test-report', '.pdf', PDF)).status, 200);
  const folder = path.join(dir, 'student-files', 'app1');
  const count = () => fs.readdirSync(folder).filter((f) => f !== 'index.json').length;
  // The same bytes into Statement Of Purpose: 409, nothing saved.
  const r = await asha.upload('app1', 'statement-of-purpose', '.pdf', PDF);
  assert.strictEqual(r.status, 409);
  assert.strictEqual(r.json.warning, 'same-file');
  assert.strictEqual(r.json.other, 'English Test Report / Medium Of Instruction');
  assert.strictEqual(r.json.otherName, 'English Test Report-Medium Of Instruction_Sarita Testone.pdf');
  assert.strictEqual(count(), 1, 'nothing saved');
  assert.ok(!(await asha('GET', '/api/cards/app1')).json.documents.some((d) => d.key === 'statement-of-purpose'));
  // Another file: saved as before. The same file again in its own type (a second copy, or a replace) is not "another document".
  assert.strictEqual((await asha.upload('app1', 'statement-of-purpose', '.pdf', PDF2)).status, 200);
  assert.strictEqual((await asha.upload('app1', 'english-test-report', '.pdf', PDF, 1)).status, 200, 'the same file put back in its own place');
  // Upload anyway: &confirm=1 saves it, and Activity notes what it matched.
  const yes = await asha.upload('app1', 'academics', '.pdf', PDF, 0, true);
  assert.strictEqual(yes.status, 200, JSON.stringify(yes.json));
  const log = JSON.stringify((await owner('GET', '/api/activity?q=' + encodeURIComponent('uploaded although') + '&limit=50')).json);
  assert.match(log, /Sarita Testone: uploaded Academics \(Academics_Sarita Testone\.pdf, 1 KB\); uploaded although it matched English Test Report \/ Medium Of Instruction \(English Test Report-Medium Of Instruction_Sarita Testone\.pdf\)/);
  // Rights first: an account that may not upload there is refused as before, never asked.
  const mina = await client('mina');
  assert.strictEqual((await mina.upload('app1', 'passport', '.pdf', PDF)).status, 403);
});

test('the page: a wrong-looking document and the same file twice are asked about in the portal\'s own question window', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { client, base, dir } = await startServer(t);
  const owner = await client('owner');
  assert.strictEqual((await owner.upload('app1', 'passport', '.pdf', PDF)).status, 200);
  const tmp = fs.mkdtempSync(path.join(dir, 'up-'));
  const moiFile = path.join(tmp, 'moi.pdf');
  fs.writeFileSync(moiFile, pdfSaying(SAMPLES.moi));
  const sameFile = path.join(tmp, 'same.pdf');
  fs.writeFileSync(sameFile, PDF);
  const sopFile = path.join(tmp, 'sop.pdf');
  fs.writeFileSync(sopFile, pdfSaying(SAMPLES.sop));

  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'asha', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
  await page.goto('/student?id=app1');
  await page.getByRole('tab', { name: /^Application/ }).click();
  const row = (name) => page.locator('.lg-docs .nc-doc', { hasText: name });
  const kept = async (key) => (await (await client('asha'))('GET', '/api/cards/app1')).json.documents.filter((d) => d.key === key).length;
  const openUpload = async (name, file) => {
    await row(name).getByRole('button', { name: 'Upload' }).click();
    const win = page.locator('dialog.p-dialog[open]').first();
    await win.locator('input[type="file"]').setInputFiles(file);
    await win.locator('.lg-file-size', { hasText: /KB|MB/ }).waitFor();
    return win;
  };

  // 1. An MOI chosen as the Statement of Purpose: the words say otherwise.
  let win = await openUpload('Statement of Purpose', moiFile);
  await win.getByRole('button', { name: 'Upload', exact: true }).click();
  const q = page.locator('dialog.ui-dialog[open]');
  await q.waitFor();
  assert.strictEqual((await q.locator('#ui-dialog-title').textContent()).trim(), 'Check the document');
  assert.strictEqual((await q.locator('#ui-dialog-text').textContent()).trim(), 'This looks like a Medium of Instruction letter: it says "medium of instruction", not a Statement of Purpose. Please check the document before you upload.');
  assert.deepStrictEqual((await q.getByRole('button').allTextContents()).map((x) => x.trim()), ['Choose another file', 'Upload anyway']);
  // Choose another file: the question closes, the upload window stays, nothing is saved.
  await q.getByRole('button', { name: 'Choose another file' }).click();
  await q.waitFor({ state: 'detached' });
  assert.ok(await win.isVisible(), 'the upload window stays');
  assert.strictEqual(await kept('statement-of-purpose'), 0);
  // The right file: no question, saved.
  await win.locator('input[type="file"]').setInputFiles(sopFile);
  await win.locator('.lg-file-size', { hasText: /KB|MB/ }).waitFor();
  await win.getByRole('button', { name: 'Upload', exact: true }).click();
  await page.locator('.ui-toast-text', { hasText: 'Statement Of Purpose uploaded' }).waitFor();
  assert.strictEqual(await page.locator('dialog.ui-dialog[open]').count(), 0);
  assert.strictEqual(await kept('statement-of-purpose'), 1);

  // 2. Upload anyway: an MOI as Academics is saved when the person says so.
  win = await openUpload('Academics', moiFile);
  await win.getByRole('button', { name: 'Upload', exact: true }).click();
  await q.waitFor();
  assert.match(await q.locator('#ui-dialog-text').textContent(), /not an Academics\./);
  await q.getByRole('button', { name: 'Upload anyway' }).click();
  await page.locator('.ui-toast-text', { hasText: 'Academics uploaded' }).waitFor();
  assert.strictEqual(await kept('academics'), 1);

  // 3. The same file as the Passport, as the Curriculum Vitae: the server asks (no words in it, so the page says nothing first).
  win = await openUpload('Curriculum Vitae', sameFile);
  await win.getByRole('button', { name: 'Upload', exact: true }).click();
  await q.waitFor();
  assert.strictEqual((await q.locator('#ui-dialog-text').textContent()).trim(), "This is the same file as Sarita Testone's Passport (Passport_Sarita Testone.pdf). Check that you chose the right document.");
  await q.getByRole('button', { name: 'Choose another file' }).click();
  await q.waitFor({ state: 'detached' });
  assert.strictEqual(await kept('curriculum-vitae'), 0);
  // The day run (11 Dec 2026): "Choose another file" lets go of the file, so Upload cannot send the same wrong file again.
  assert.strictEqual(await win.locator('input[type="file"]').evaluate((i) => i.files.length), 0, 'the file is let go');
  assert.ok(await win.getByRole('button', { name: 'Upload', exact: true }).isDisabled(), 'nothing to upload until a file is chosen');
  await win.locator('input[type="file"]').setInputFiles(sameFile);
  await win.locator('.lg-file-size', { hasText: /KB|MB/ }).or(win.locator('.lg-file-size:empty')).first().waitFor();
  await win.getByRole('button', { name: 'Upload', exact: true }).waitFor({ state: 'visible' });
  await page.waitForFunction(() => { const b = [...document.querySelectorAll('dialog[open] button')].find((x) => x.textContent.trim() === 'Upload'); return b && !b.disabled; });
  await win.getByRole('button', { name: 'Upload', exact: true }).click();
  await q.waitFor();
  await q.getByRole('button', { name: 'Upload anyway' }).click();
  await page.locator('.ui-toast-text', { hasText: 'Curriculum Vitae uploaded' }).waitFor();
  assert.strictEqual(await kept('curriculum-vitae'), 1);
  assert.deepStrictEqual(errors, []);
});

test('the words: CLAUDE.md answer 85, doc-kind.js served and loaded by the card', () => {
  assert.match(fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8'), /^85\. \*\*Warn when the wrong document is uploaded\b/m);
  assert.match(fs.readFileSync(path.join(ROOT, 'student-details', 'server.js'), 'utf8'), /'\/doc-kind\.js': 'text\/javascript/);
  assert.match(fs.readFileSync(path.join(ROOT, 'student-details', 'student.html'), 'utf8'), /<script src="doc-kind\.js"><\/script>\n<script src="student-page\.js">/);
});
