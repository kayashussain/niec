// Night review 7 (7 Dec 2026), the files and lists the portal reads: each is refused or cut calmly and never holds the server.
//   1. A Word guideline made to unpack into millions of elements (a 200 KB file took 2 GB and five seconds on every opening).
//   2. An event's inquiry list with one long cell of symbols in a name (it held the whole server for minutes).
//   3. The list reader in the browser: a huge file, an .xlsx made to unpack without end, and a CSV saved as UTF-16 or Windows-1252.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { docxPreview } = require('../student-details/docx-preview');

// A zip as Word and Excel write them (deflated parts), built here so no test file is kept in git.
function zip(files) {
  const locals = []; const central = []; let off = 0;
  for (const [name, text] of files) {
    const data = Buffer.from(text); const comp = zlib.deflateRawSync(data, { level: 9 }); const nb = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nb, comp); central.push(ch, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
const MB = 1024 * 1024;
const timed = (fn) => { const t = Date.now(); let out; try { out = fn(); } catch (e) { out = { error: e.message }; } return { out, ms: Date.now() - t }; };

test('a Word guideline made to unpack into millions of elements is cut, quickly', () => {
  const body = (inner) => `<w:document><w:body>${inner}</w:body></w:document>`;
  const filler = '<w:style w:styleId="a"/>'.repeat(Math.floor(7.5 * MB / 24));
  const cases = {
    nested: body('<w:tbl>'.repeat(Math.floor(7.5 * MB / 7))),
    repeated: body('<w:p><w:r><w:t>x</w:t></w:r></w:p>'.repeat(Math.floor(7.5 * MB / 34))),
  };
  for (const [kind, doc] of Object.entries(cases)) {
    const file = zip([['word/document.xml', doc], ['word/styles.xml', filler], ['word/numbering.xml', filler], ['word/_rels/document.xml.rels', filler]]);
    assert.ok(file.length < 400 * 1024, `${kind}: a small file`);
    const { out, ms } = timed(() => docxPreview(file));
    assert.ok(ms < 2500, `${kind}: read in ${ms} ms (it took five seconds and 2 GB)`);
    assert.strictEqual(out.truncated, true, `${kind}: said to be cut`);
    assert.ok(out.blocks.length <= 4000);
  }
  // Past the unpacked limit of one part the file is refused (the page then says to download it).
  const huge = zip([['word/document.xml', body('<w:p/>'.repeat(Math.floor(12 * MB / 6)))]]);
  assert.throws(() => docxPreview(huge));
  // An ordinary document still reads whole.
  const plain = zip([['word/document.xml', body('<w:p><w:r><w:t>Interview tips</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>')]]);
  const read = docxPreview(plain);
  assert.strictEqual(read.truncated, false);
  assert.deepStrictEqual(read.blocks.map((b) => b.t), ['p', 'table']);
});

test('the list reader refuses a huge file and an unpacking bomb calmly, and reads UTF-16 and Windows-1252 CSV', async () => {
  let excelAsked = false;
  const ctx = vm.createContext({ TextDecoder, Uint8Array, Blob, DecompressionStream, Response, window: { NiecSession: { loadExcel: async () => { excelAsked = true; throw new Error('Excel library failed to load'); } } } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'student-details', 'student-file.js'), 'utf8'), ctx);
  const { readFile } = ctx.StudentFile;
  const fakeFile = (name, bytes, size) => ({ name, size: size ?? bytes.length, text: async () => Buffer.from(bytes).toString('utf8'), arrayBuffer: async () => { const b = Buffer.from(bytes); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
  await assert.rejects(readFile(fakeFile('big.csv', Buffer.from('a'), 40 * MB)), /40 MB; a list of students is far smaller/);
  // 70 MB of one shared string in a 70 KB .xlsx: refused before it is all unpacked, and not handed to the Excel library.
  const bomb = zip([
    ['xl/workbook.xml', '<workbook><sheets><sheet name="S" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/sharedStrings.xml', '<sst><si><t>' + 'a'.repeat(70 * MB) + '</t></si></sst>'],
    ['xl/worksheets/sheet1.xml', '<worksheet><sheetData><row><c t="s"><v>0</v></c></row></sheetData></worksheet>'],
  ]);
  assert.ok(bomb.length < 1 * MB);
  await assert.rejects(readFile(fakeFile('bomb.xlsx', bomb)), /unpacks to far more than a list of students/);
  assert.strictEqual(excelAsked, false, 'the Excel library is not tried on a file refused for its size');
  // Excel's "Unicode text" (UTF-16 with its mark) and an older Excel's CSV (Windows-1252): the names come out right.
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Name,Email,Phone\r\nJosé Rai,jose@example.com,9801111111\r\n', 'utf16le')]);
  const [a] = await readFile(fakeFile('u.csv', utf16));
  assert.deepStrictEqual([a.first, a.last, a.email], ['José', 'Rai', 'jose@example.com']);
  const ansi = Buffer.from('Name,Email,Phone\nJos\xe9 Rai,jose@example.com,9801111111\n', 'latin1');
  const [b] = await readFile(fakeFile('w.csv', ansi));
  assert.strictEqual(b.first, 'José');
  const [c] = await readFile(fakeFile('ok.csv', Buffer.from('Name,Email,Phone\nRam Bahadur,ram@example.com,9801111111\n')));
  assert.deepStrictEqual([c.first, c.last], ['Ram', 'Bahadur'], 'UTF-8 as before');
});

const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('an inquiry list with one long cell of symbols in a name does not hold the server', { timeout: 120000 }, async (t) => {
  const dir = tempDir('niec-n7a-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: res.status, json };
  };
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  await call('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' });
  await call('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' });
  await call('POST', '/api/planning/events', { name: 'Fair', channel: 'Another venue (hall or hotel)', date: '2026-10-01', cost: '50000' });
  const id = (await call('GET', '/api/activities')).json.activities.find((a) => a.name === 'Fair').id;
  // 200,000 symbols between two letters: about 20 seconds of the server's whole time before the fix (it grows with the square).
  const rows = [{ first: 'a' + '!'.repeat(200000) + 'a', last: 'Rai', phone: '9811122233' }, { first: '  sita ', last: 'rai!!', phone: '9811122244' }];
  const started = Date.now();
  const pre = await call('POST', `/api/activities/${id}/students`, { rows, preview: true });
  const ms = Date.now() - started;
  assert.strictEqual(pre.status, 200);
  assert.ok(ms < 4000, `answered in ${ms} ms`);
  const names = pre.json.rows.map((l) => l.name);
  assert.ok(names.includes('Sita Rai'), 'names are tidied as before');
  assert.ok(names.every((n) => n.length <= 161), 'a name stays a name\'s length');
});
