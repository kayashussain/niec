// The owner's answer 74 (10 Dec 2026, CLAUDE.md):
//   1. A partner keeps up to 60 files (agreements and commission PDFs together), not 20, on B2B partners and Partner Universities.
//   2. Partner Universities' agreement upload is PDF only everywhere, the Edit window's "Agreement files" step too, marked kind
//      'agreement' and dated like the panel's Upload agreement (Valid from optional); files uploaded before stay and still show.
//   3. One commission part on a partner: only "Commission structure by intake" shows. An old B2B commission link or PDF and Partner
//      Universities' typed slabs show inside it until a structure is saved; the Edit window no longer offers the old commission step.
//      The stored data and the server's reading of it stay (a save without the old lists keeps them).
// Made-up partners only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { tempDir } = require('./helpers/temp-dir');
const { createDirect, MAX_FILES } = require('../student-details/direct');
const { createB2b } = require('../student-details/b2b');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

test('answer 74.1: a partner keeps up to 60 files, on Partner Universities and B2B partners', (t) => {
  assert.strictEqual(MAX_FILES, 60);
  for (const make of [(d) => createDirect(d, { starters: [] }), (d) => createB2b(d)]) {
    const store = make(tempDir('niec-a74-files-', t));
    const id = store.create('Example Partner', 'Owner').university.id;
    for (let i = 1; i <= 60; i += 1) assert.ok(store.addAgreement(id, `File ${i}.pdf`, PDF, 'Owner', { kind: i % 2 ? 'agreement' : 'commission' }).agreement, `file ${i} is kept`);
    const more = store.addAgreement(id, 'File 61.pdf', PDF, 'Owner', { kind: 'agreement' });
    assert.ok(more.error && /60/.test(more.error), 'the 61st is refused, naming the limit');
    assert.strictEqual(store.get(id).agreements.length, 60);
  }
  assert.ok(!/20 at most/.test(read('student-details/commission-structure-page.js')), 'no page text names 20 files');
});

test('answer 74.2: Partner Universities take only PDFs; files uploaded before stay', (t) => {
  const dir = tempDir('niec-a74-pdf-', t);
  const direct = createDirect(dir, { starters: [] });
  const id = direct.create('Example University', 'Owner').university.id;
  for (const kind of ['', 'agreement', 'commission']) {
    const png = direct.addAgreement(id, 'scan.png', PNG, 'Owner', { kind });
    assert.ok(png.error && /PDF/.test(png.error), `a picture is refused (kind "${kind}")`);
  }
  // A Word file kept before answer 74 stays on the record and still shows.
  const file = path.join(dir, 'direct-universities.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.universities[0].agreements = [{ id: 'aaaaaaaaaaaa', name: 'Old agreement.docx', size: 10, uploadedAt: '2026-01-01T00:00:00Z', ext: '.docx' }];
  fs.mkdirSync(path.join(dir, 'direct-files', id), { recursive: true });
  fs.writeFileSync(path.join(dir, 'direct-files', id, 'aaaaaaaaaaaa.docx'), 'PK');
  fs.writeFileSync(file, JSON.stringify(data));
  assert.strictEqual(direct.get(id).agreements[0].name, 'Old agreement.docx');
  assert.ok(direct.agreementFile(id, 'aaaaaaaaaaaa'), 'still opens');
  // The Edit window's upload: PDF only, marked as an agreement, with the optional Valid from.
  const page = read('student-details/direct-page.js');
  assert.ok(!/accept = '\.pdf,\.doc/.test(page), 'the Edit window no longer offers Word or pictures');
  assert.match(page, /kind=agreement/);
  assert.match(page, /Valid from \(optional\)/);
  assert.match(page, /validFrom=/);
});

test('answer 74.3: a save without the old commission lists keeps them (nothing stored is lost)', (t) => {
  const direct = createDirect(tempDir('niec-a74-keep-', t), { starters: [] });
  const u = direct.create('Example University', 'Owner').university;
  direct.update(u.id, { name: u.name, slabs: [{ level: 'UG', students: '1 to 5', commission: '15%' }] }, 'Owner');
  direct.update(u.id, { name: u.name, paymentTerms: 'Paid in March' }, 'Owner');
  assert.strictEqual(direct.get(u.id).slabs[0].commission, '15%', 'the typed slabs stay');
  assert.strictEqual(direct.get(u.id).paymentTerms, 'Paid in March');
  const b2b = createB2b(tempDir('niec-a74-keepb-', t));
  const p = b2b.create('Example Partner', 'Owner').university;
  b2b.update(p.id, { name: p.name, commissions: [{ intake: 'Jan Intake 2027', link: 'https://example.com/jan.pdf' }] }, 'Owner');
  b2b.update(p.id, { name: p.name, city: 'Kathmandu' }, 'Owner');
  assert.strictEqual(b2b.get(p.id).commissions[0].link, 'https://example.com/jan.pdf', 'the old commission link stays');
  assert.strictEqual(b2b.get(p.id).city, 'Kathmandu');
  // Sent on purpose (an older page), the lists are still read.
  b2b.update(p.id, { name: p.name, commissions: [] }, 'Owner');
  assert.strictEqual(b2b.get(p.id).commissions.length, 0);
});

test('answer 74.3: one commission part on the page; the old entries read inside it; the Edit windows drop the old step', () => {
  const cs = read('student-details/commission-structure-page.js');
  assert.match(cs, /partner\.commissions/, 'the old commission entries are read in the structure part');
  assert.match(cs, /Earlier commission \(typed\)/);
  assert.match(cs, /'Link ↗'/);
  assert.match(cs, /'PDF ↗'/);
  assert.match(cs, /upload\(\{ kind, partner, intake: /, 'an old intake offers Upload commission structure for that intake');
  const b2b = read('student-details/b2b-page.js');
  assert.match(b2b, /KIND === 'agents'[^\n]*'Commission list by intake'|const oldCommission = KIND === 'agents'/, 'the old step stays for Agents only');
  assert.doesNotMatch(b2b, /section\('Commission by intake'[^\n]*\n?[^\n]*KIND === 'b2b'/);
  const direct = read('student-details/direct-page.js');
  assert.doesNotMatch(direct, /Add a commission band/, 'the typed slabs are no longer asked');
  assert.doesNotMatch(direct, /section\('Commission', l\)/, 'no separate Commission part');
  assert.doesNotMatch(direct, /slabs: slabs\.values\(\)/);
});
