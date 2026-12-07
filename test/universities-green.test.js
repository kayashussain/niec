// The Universities pages in the approved green design (the owner, 6 Dec 2026), and the two faults found on the live site that day:
// a search ("nursing") drew its results in three narrow columns with a university's name one letter per line, and a short search
// ("a") built every course row of every matching university at once and froze the page. Checked here without a browser; the
// screenshots of every state, light and dark, desktop and phone, were reviewed by hand.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const CSS = read('student-details/universities-green.css');
const I6 = '#uvBody'.repeat(6);

test('both Universities pages carry the id and link the green sheet last, after the looks header.js adds', () => {
  for (const page of ['student-details/universities.html', 'student-details/university.html']) {
    const html = read(page);
    assert.match(html, /<body id="uvBody"/, `${page}: body id`);
    const link = html.indexOf('href="universities-green.css"');
    assert.ok(link > 0, `${page}: green sheet linked`);
    assert.ok(link > html.indexOf('header.js'), `${page}: after header.js, so after chrome.css and dark.css`);
  }
});

test("the server serves the sheet; the typeface is the menu's IBM Plex Sans, already in chrome.css (answer 43)", () => {
  assert.match(read('student-details/server.js'), /'\/universities-green\.css': 'text\/css/);
  assert.match(read('shared/chrome.css'), /@font-face \{ font-family: "IBM Plex Sans"/);
  assert.match(CSS, /--uv-font: "IBM Plex Sans"/);
});

test('every rule wins over the Chrome look: six ids and !important, except custom properties', () => {
  const body = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/@font-face/.test(body), 'no second copy of the typeface');
  const rules = body.match(/[^{}]+\{[^{}]*\}/g) || [];
  assert.ok(rules.length > 100);
  for (const r of rules) {
    const [sel, decls] = r.split('{');
    for (const s of sel.split(',')) if (s.trim()) assert.ok(s.includes(I6), `six ids: ${s.trim().slice(0, 80)}`);
    for (const d of decls.replace('}', '').split(';').map((x) => x.trim()).filter(Boolean)) {
      if (d.startsWith('--')) continue;
      assert.match(d, /!important$/, `!important: ${sel.trim().slice(0, 60)} { ${d.slice(0, 60)} }`);
    }
  }
});

test('search results stay one column, and a long university name cannot be squeezed to a letter a line', () => {
  assert.ok(CSS.includes(`${I6} #cards.cards:has(> .is-board)`), 'one column when a board card is in the list, even without is-board on the list');
  assert.match(CSS, /#cards\.cards:has\(> \.is-board\)[^{]*\{[^}]*grid-template-columns: minmax\(0, ?1fr\) !important/);
  assert.match(CSS, /\.us-board-words \{[^}]*min-width: 12em !important/);
});

test('a search builds only the course rows it shows; the rest are built on "Show all"', () => {
  const js = read('student-details/universities-page.js');
  assert.match(js, /const rows = \(open \? order : order\.slice\(0, SHOW\)\)\.map\(build\);/);
  assert.match(js, /expanded\.add\(u\.id\);\s+const rest = order\.slice\(SHOW\)\.map\(build\);/);
  assert.doesNotMatch(js, /u\.courses\.map\([^)]*\)\.forEach\([^)]*hidden = true/, 'no hidden rows built up front');
});

test('the frame of boards U1 and U2 on the merged code: full width, the line under the title shown, four cards a row', () => {
  assert.match(CSS, /main\.page\.us-page \{[^}]*max-width: none !important[^}]*margin-left: 0 !important/);
  assert.match(CSS, /main\.page \.page-head > div > p \{ display: block !important/);
  assert.match(CSS, /#usResults #cards\.cards:not\(\.is-board\):not\(:has\(> \.is-board\)\) \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\) !important/);
  assert.match(CSS, /\.ic-ask \{ max-width: 860px !important; margin: 56px auto 0 !important;[^}]*text-align: left !important/);
  assert.match(CSS, /\.ic-tile-note \{[^}]*border-top: 1px solid var\(--uv-hair\) !important/);
});

test('measured against boards U1, U2 and U4 (7 Dec 2026): the 2px borders show, the question has its two lines, the search hides', () => {
  assert.match(CSS, /\.ic-tile\.is-pick \{ border-width: 2\.44px !important/, 'the chosen tile shows a 2px border at the 0.82 zoom');
  const ic = read('student-details/intake-choice.js');
  assert.match(ic, /el\('p', 'ic-help', 'Universities then shows that intake only/, 'the line under the question, for everyone');
  assert.match(ic, /el\('p', 'ic-foot', 'The choice stays until you change it with '\)/, 'the foot note under the tiles');
  assert.match(CSS, /#usSearch:not\(\[hidden\]\) \{ display: flex !important/, 'the search stays hidden while the intake is asked');
  assert.doesNotMatch(CSS, /#usSearch \{ display:/);
  assert.match(CSS, /\.us-card:not\(\.is-board\) > \.us-cover \{ display: flex !important/, 'compact list cards (U2) keep their cover band (answer 50)');
  assert.match(CSS, /\.page:has\(\.up-doc\) \{ max-width: 1160px !important/, 'one university at 1080 + 40px each side (U4)');
  const up = read('student-details/university-page.js');
  assert.match(up, /toolBtn\('copy', 'Copy summary'\)/);
  assert.match(up, /toolBtn\('print', 'Print or save as PDF'\)/);
  assert.match(up, /a\.setAttribute\('aria-current', 'true'\)/, 'the section being read is marked in the links under the head');
});

test('boards U3, U5 to U8 (7 Dec 2026): All filters 920 wide, one courses table with the title and search on one line, Share and Shortlist windows', () => {
  assert.match(CSS, /\.us-modal \{ width: 920px !important;[^}]*height: 600px !important/, 'All filters as drawn (U3)');
  assert.match(CSS, /\.us-modal-body > \.us-tabs, [^{]*\.us-modal-body > \.us-pane \{ height: auto !important/, 'the list of panes never runs under the foot');
  const up = read('student-details/university-page.js');
  assert.match(up, /titleLine\.append\(top\.firstChild, find\)/, 'the title and the search in the toolbar that stays at the top (U5, answer 28)');
  assert.match(up, /if \(college\) sec\.classList\.add\('is-college'\)/);
  assert.match(CSS, /\.up-clist:not\(\.is-college\) \.cr-row \.cr-level \{ display: none !important/, 'a university row does not repeat its level');
  assert.match(CSS, /\.up-clist\.is-college \.cr-row \.cr-level \{ display: inline-flex !important/, 'a pathway college names the programme (U6, answer 29)');
  assert.match(CSS, /\.cr-acts \.sl-pick \{[^}]*height: 30px !important[^}]*border-radius: 15px !important/, 'Share and Shortlist side by side, 30px (U5)');
  const ff = read('student-details/fact-finder.js');
  assert.match(ff, /el\('span', 'sl-mark', on \? '✓ ' : '\+ '\)/, 'the + and the tick stay as words on the other pages');
  assert.match(ff, /'Copy details puts these lines on the clipboard, ready to paste into WhatsApp or an email\.'/, 'the note of U7');
  assert.match(ff, /'Pick a student: the course goes on their shortlist'/, 'the foot of U8');
  assert.match(CSS, /\.p-dialog:has\(\.sl-share-win\) \{ width: 560px !important/);
  assert.match(CSS, /\.p-dialog:has\(\.sl-pick-win\) \{ width: 620px !important/);
});

test('a pathway college route is a line of whole parts under the level heading (the live check of 7 Dec 2026)', () => {
  assert.match(CSS, /\.up-clist \.up-route \{ grid-column: 1 \/ -1 !important; grid-row: 2 !important;[^}]*display: flex !important; flex-wrap: wrap !important/);
  assert.match(CSS, /\.up-clist \.up-route-part \+ \.up-route-part::before \{ content: none !important; \}/, 'no dot at the start of a wrapped line');
});

test('a university\'s course names are whole, never cut at two lines (live check, 8 Dec 2026: 55 rows looked the same)', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'student-details', 'universities-green.css'), 'utf8');
  const rule = css.split('\n').find((l) => l.includes('.up-clist .cr-row .cr-name { display:'));
  assert.ok(rule, 'the course name rule is there');
  assert.doesNotMatch(rule, /line-clamp: 2/);
  assert.match(rule, /overflow: visible/);
  assert.doesNotMatch(css, /\.up-clist \.cr-row \.cr-name \{[^}]*-webkit-line-clamp: 2/);
});

test('a branch\'s "With your students" pill is the canvas pale green when chosen, never Chrome blue', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'student-details', 'universities-green.css'), 'utf8');
  assert.match(css, /#usBar \.us-mine:not\(\.us-open\)\.is-on \{ background: var\(--uv-green-s, #e6f2ea\)/);
});
