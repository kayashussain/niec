// Night review 4, reviewer C (8 Dec 2026): the Follow-up Team's page, the Events upload, Bookings, one university's Courses at 910 px
// and the payment installments, run for real in the demo. Each fault fixed then is held here.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// A file as the browser hands it over: a name, its text and its bytes.
const fakeFile = (name, bytes) => ({ name, text: async () => Buffer.from(bytes).toString('utf8'), arrayBuffer: async () => { const b = Buffer.from(bytes); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
const studentFile = () => {
  const ctx = vm.createContext({ TextDecoder, Uint8Array, DecompressionStream: undefined, window: { NiecSession: { loadExcel: async () => { throw new Error('Excel library failed to load'); } } } });
  ctx.window.window = ctx.window;
  vm.runInContext(read('student-details/student-file.js'), ctx);
  return ctx.StudentFile;
};

test('an inquiry list of another kind, or a false .xlsx, is said plainly (not "Excel library failed to load")', async () => {
  const { readFile } = studentFile();
  await assert.rejects(readFile(fakeFile('notes.txt', 'hello')), /Choose an Excel \(\.xlsx\) or CSV file/);
  await assert.rejects(readFile(fakeFile('list.xls', 'old')), /Choose an Excel \(\.xlsx\) or CSV file/);
  await assert.rejects(readFile(fakeFile('fake.xlsx', 'this is not excel')), /This is not an Excel \(\.xlsx\) file/);
  const rows = await readFile(fakeFile('good.csv', 'Name,Email,Phone\nRam Bahadur,ram@example.com,9801111111\n'));
  assert.strictEqual(rows.length, 1, 'a CSV is still read');
});

test('an inquiry list over 1000 lines: the review says only the first 1000 are read', () => {
  const js = read('student-details/events-page.js');
  assert.match(js, /const MAX_LINES = 1000;/);
  assert.match(js, /readFile\(f, MAX_LINES \+ 1\)/, 'one line more is read, to know the file is longer');
  assert.match(js, /Only the first \$\{MAX_LINES\} are read; upload the rest as a second file\./);
  assert.match(js, /\.\.\.\(tooMany \? \[tooMany\] : \[\]\)/, 'the notice is in the review window');
  assert.match(js, /r\.phone \|\| '\\u2014'/, 'an empty cell is a dash, as board E4');
  assert.doesNotMatch(js, /\['Line', 'Name'/, 'still no Line column (answer 52)');
});

test('a task answer chosen takes away the message that asked for it', () => {
  const js = read('student-details/portal-ui.js');
  const q = js.slice(js.indexOf('const question = (label, choices, onChange) => {'), js.indexOf('const show = (nodes, on)'));
  assert.match(q, /if \(msg\.classList\.contains\('error'\)\) \{ msg\.textContent = ''; msg\.className = 'p-msg';/);
});

test('Your WhatsApp: Save with an empty box and no number says what is missing', () => {
  const js = read('student-details/sender-setup.js');
  assert.match(js, /if \(!phone\.input\.value\.trim\(\) && !d\.phone\) \{ msg\.textContent = 'Write your WhatsApp number\.';/);
});

test('the Follow-up Team\'s Add email window: Upload tonal green, Close outlined; an update\'s avatar pale green', () => {
  const css = read('shared/chrome.css');
  const fu = 'body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog';
  assert.ok(css.includes(`${fu} .ss-row .btn.btn-primary[aria-expanded="false"] { border: 0 !important; background: #e6f2ea !important; color: #14532d !important; }`));
  assert.ok(css.includes(`${fu} .ss-row .btn[aria-expanded="true"]`));
  assert.match(css, /main\.p-page\.fu-page:not\(#fw0\):not\(#fw1\) \.fu-thread \.tk-av\.mine \{ background: #e6f2ea !important; color: #14532d !important; \}/);
});

test('In Application at 910 px: the progress column holds "Payment" whole', () => {
  assert.match(read('scripts/build-chrome.js'), /\.fu-row\.moved \{ grid-template-columns: 49px minmax\(170px, \.9fr\) minmax\(170px, 1\.1fr\) minmax\(270px, 1\.3fr\)/);
});

test('one university\'s Courses below 1100 px: the columns share the room, Share over Shortlist, the list never scrolls sideways', () => {
  const css = read('student-details/universities-green.css');
  const m = css.slice(css.indexOf('/* Night review 4 (8 Dec 2026): one university'));
  assert.match(m, /@media \(max-width: 1100px\)/);
  assert.match(m, /\.cr-row \{ grid-template-columns: minmax\(120px, 1\.9fr\)[^}]*100px !important;/, 'the heading and the rows share one template');
  assert.match(m, /\.cr-acts \.sl-acts \{ display: flex !important; flex-direction: column !important;/);
  assert.doesNotMatch(m, /overflow-x: auto/, 'a sideways scroll would undo the toolbar that stays at the top (answer 28)');
});
