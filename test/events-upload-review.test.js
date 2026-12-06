// Events and marketing, the upload of an inquiry list (the design "Upload the inquiry list: every line reviewed first", 6 Dec 2026):
// the review opens in its own window with the counts, the intake for new inquiries, every line in a table and one button that says
// what it does. Nothing is saved before that button is pressed, and a change of intake checks the list again (a preview).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(root, 'student-details/events-page.js'), 'utf8');
const page = fs.readFileSync(path.join(root, 'student-details/events.html'), 'utf8');

test('the main button says what it will do', () => {
  const src = js.match(/function doWords\(c\) \{[\s\S]*?\n  \}/)[0];
  const doWords = new Function(`${src}; return doWords;`)();
  assert.strictEqual(doWords({ new: 41, link: 0, update: 6 }), 'Add 41 and update 6');
  assert.strictEqual(doWords({ new: 2, link: 3, update: 1 }), 'Add 2, link 3 and update 1');
  assert.strictEqual(doWords({ new: 0, link: 4, update: 0 }), 'Link 4');
  assert.strictEqual(doWords({ new: 0, link: 0, update: 0 }), '', 'nothing to do: the button says "Nothing new to add" and is off');
});

test('the review is a window; saving happens only on the button, and a new intake asks for a new preview', () => {
  const review = js.slice(js.indexOf('function review({'), js.indexOf("// The review before a list's enquiries are removed"));
  assert.match(review, /dialog\('Review the inquiry list'/);
  assert.match(review, /intake\.addEventListener\('change', async \(\) => \{[\s\S]*?pre = await preview\(intake\.value\)/);
  const saves = review.match(/save\(/g) || [];
  assert.strictEqual(saves.length, 1, 'one save, inside the button');
  assert.match(review, /ok\.addEventListener\('click', async \(\) => \{[\s\S]*?await save\(intake\.value\)/);
  assert.match(js, /preview: \(sheetId\) => api\(`\/api\/activities\/\$\{a\.id\}\/students`, \{ rows, sheetId, preview: true \}\)/);
  // Every kind of line the server can give has its words, so no line shows a bare code.
  ['new', 'link', 'update', 'already', 'other', 'check', 'removed', 'joined', 'problem'].forEach((k) => assert.match(js, new RegExp(`\\b${k}: '`), k));
});

test('the window has its styles, and the dark and Chrome sheets were built after them', () => {
  assert.match(page, /dialog\.p-dialog:has\(\.ev-rv\)/);
  ['dark.css', 'chrome.css'].forEach((f) => assert.ok(fs.readFileSync(path.join(root, 'shared', f), 'utf8').includes('.ev-rv-count.quiet'), f));
});

// The rest of the design (6 Dec 2026): the list is one compact table, the opened event has its buttons at the top and takes a
// dropped file anywhere, and the form asks "Where it ran" from one choice list (the kind of entry comes from it).
test('the list is one table with the agreed columns and a follow-up pill', () => {
  for (const col of ['Event or campaign', 'When', 'Cost', 'Inquiries', 'Applied', 'Visas', 'Per visa', 'Follow-up']) assert.ok(js.includes(`'${col}'`), col);
  assert.match(js, /el\('table', 'ev-table'\)|'ev-table'/);
  const pill = js.match(/function followPill\(a\) \{[\s\S]*?\n  \}/)[0];
  const el = (t, c, x) => ({ c, x });
  const followPill = new Function('el', 'number', `${pill}; return followPill;`)(el, String);
  assert.deepStrictEqual(followPill({ follow: { new: 3, due: 1 }, leads: 9 }), { c: 'ev-fu bad', x: '3 not contacted', title: 'And 1 with the follow-up due' });
  assert.strictEqual(followPill({ follow: { new: 0, due: 2 }, leads: 9 }).c, 'ev-fu warn');
  assert.strictEqual(followPill({ follow: {}, leads: 9 }).x, 'All followed up');
  assert.strictEqual(followPill({ follow: {}, leads: 0 }).x, 'No students yet');
  assert.match(page, /id="filter"[^>]*class="ev-chips"|class="ev-chips"[^>]*id="filter"/);
});

test('the opened event: upload at the top, a drop anywhere on the event, the removal in a window', () => {
  assert.match(js, /function uploadTools\(a\)/);
  assert.match(js, /tools\.bindDrop\(v\)/);
  assert.match(js, /dialog\('Remove the inquiries this list added'/);
  for (const ev of ['dragenter', 'dragover', 'dragleave', 'drop']) assert.ok(js.includes(`'${ev}'`), ev);
});

test('the form asks where it ran from one choice list', () => {
  const f = js.slice(js.indexOf('function form(a)'));
  assert.match(f, /Choose where it ran/);
  assert.match(f, /data\.channels/);
});

// The owner's choice (6 Dec 2026): Events and marketing in the canvas look, one look with the side menu (IBM Plex, one green).
test('Events and its windows are in the canvas look', () => {
  const css = fs.readFileSync(path.join(root, 'shared/chrome.css'), 'utf8');
  assert.match(css, /body \.ev-page[^{]*\{[^}]*font-family: "IBM Plex Sans"/);
  assert.match(css, /\.btn\.btn-primary \{ background: #166534 !important;/);
  assert.match(css, /dialog\.p-dialog:has\(\.ev-win\)/);
  assert.strictEqual((js.match(/'ev-win'/g) || []).length, 3, 'the form, the review and the removal windows');
});

// The live check of 6 Dec 2026 (boards E1 and E3). Only the look and the order: what is required and saved is unchanged.
test('the form as drawn: Event | Campaign at the top, stars on what is required, the currency as a select', () => {
  const f = js.slice(js.indexOf('function form(a)'));
  assert.match(f, /'ev-kind p-wide'/);
  assert.match(f, /role', 'radiogroup'|role: 'radiogroup'/);
  assert.match(f, /grid\.append\(kindBox, f\.name\.wrap/);
  assert.match(f, /required: true[\s\S]*required: true/, 'the name and the start date carry the star');
  assert.match(f, /h\('select', \{ class: 'ev-cur'/);
  // The switch only narrows the choices; the server still decides the kind from where it ran.
  const api = fs.readFileSync(path.join(root, 'student-details/portal-api.js'), 'utf8');
  assert.match(api, /marketingChannels: MARKETING_CHANNELS/);
  const css = fs.readFileSync(path.join(root, 'shared/chrome.css'), 'utf8');
  assert.match(css, /\.ev-kind > button\[aria-checked="true"\][^{]*\{[^}]*background: #fff/);
  assert.match(css, /dialog\.p-dialog:has\(\.ev-win\) \.p-req[^{]*\{[^}]*color: #9f1d14/);
  assert.match(css, /appearance: none[^}]*background-image: url\("data:image\/svg\+xml/);
});

test('the list as drawn: one bordered intake box, the search and "Newest first" always in the chip row', () => {
  assert.match(page, /<label class="ev-intake"><span>Intake<\/span><select id="intake"/);
  assert.match(page, /<input class="ev-search" id="find" type="search"(?![^>]*hidden)/);
  assert.doesNotMatch(js, /\$\('find'\)\.hidden =/, 'nothing hides the search');
  assert.match(js, /'Newest first'/);
});
