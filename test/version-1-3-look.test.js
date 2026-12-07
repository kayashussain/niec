// Version 1.3, look and feel: one consistent, polished front end on the approved look (apple.css). Guards for each fix, read from
// the files themselves, so a later change that brings a weak focus ring, a text-character icon or a stale dark.css back is caught.
const { launchOffline } = require('./helpers/offline-browser');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* the browser checks skip themselves */ }

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const noComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

// Runs `check` in a blank Chromium page that has loaded the given shared scripts and styles (no server needed).
async function inBrowser(t, { scripts = [], styles = [], html = '' }, check) {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return null; }
  try {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><html><head>${styles.map((f) => `<style>${read(f)}</style>`).join('')}</head><body>${html}</body></html>`);
    for (const f of scripts) await page.addScriptTag({ content: read(f) });
    return await page.evaluate(check);
  } finally { await browser.close(); }
}

test('the keyboard focus ring is solid #0071e3 (3:1 or more), never the pale 2:1 glow', () => {
  const apple = noComments(read('shared/apple.css'));
  const rings = apple.split('\n').filter((l) => /:focus(-visible)?\b/.test(l) && /(outline|box-shadow)\s*:[^;]*rgba\(0, 113, 227, \.(3|35|4|45|5)\)/.test(l));
  assert.deepStrictEqual(rings, [], 'a focus ring still uses a pale rgba blue');
  // two screen pixels at the page zoom (a plain 2px line is drawn one pixel wide at zoom .82)
  assert.match(apple, /html:root \{ --sr360-ring: calc\(2\.5px \/ var\(--sr360-z, 1\)\); \}/);
  assert.match(apple, /html:root body :focus-visible \{ outline: var\(--sr360-ring\) solid #0071e3; outline-offset: 2px;/);
  assert.match(apple, /\[tabindex\]\):focus-visible \{ outline: var\(--sr360-ring\) solid #0071e3; outline-offset: 2px; \}/);
  // a text field gets the same ring just inside its edge, whatever its own box-shadow does
  assert.match(apple, /select, textarea\):focus-visible \{ outline-offset: calc\(-1 \* var\(--sr360-ring\)\); \}/);
});

test('every page with the menu gets a "Skip to content" link that is hidden until it has focus', () => {
  const header = read('shared/header.js');
  assert.ok(header.includes("skip.className = 'niec-skip'"));
  assert.ok(header.includes("textContent = 'Skip to content'"));
  assert.ok(header.includes('document.body.prepend(skip)'));
  const css = read('shared/header.css');
  assert.match(css, /\.niec-skip \{[^}]*position: fixed;[^}]*transform: translateY\(-300%\);/);
  assert.match(css, /\.niec-skip:focus, \.niec-skip:focus-visible \{ transform: none;/);
});

test('an empty field looks empty: the example words are a lighter regular grey that still passes AA', () => {
  const theme = noComments(read('shared/theme.css'));
  assert.match(theme, /input::placeholder, textarea::placeholder \{ color: #767676; font-weight: 400; opacity: 1; \}/);
  assert.ok(!/input::placeholder, textarea::placeholder \{ color: #555;/.test(theme));
});

test('NiecUI.fieldError marks one field (red ring, a line under it, aria-invalid, aria-describedby) and the mark goes when it is changed', { skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const r = await inBrowser(t, { scripts: ['shared/ui.js'], styles: ['shared/ui.css'], html: '<style>* { transition: none !important; }</style><label>Email <input id="e" aria-describedby="hint"></label><span id="hint">x</span>' }, () => {
    const input = document.getElementById('e');
    window.NiecUI.fieldError(input, 'Email is needed.');
    const note = input.nextElementSibling;
    const marked = { invalid: input.getAttribute('aria-invalid'), described: input.getAttribute('aria-describedby'), noteId: note.id, noteText: note.textContent, ring: getComputedStyle(input).boxShadow };
    window.NiecUI.fieldError(input, 'That email does not look right.'); // a second mistake replaces the first, never two lines
    const lines = document.querySelectorAll('.ui-field-error').length;
    input.value = 'a';
    input.dispatchEvent(new Event('input'));
    return { marked, lines, after: { invalid: input.getAttribute('aria-invalid'), described: input.getAttribute('aria-describedby'), lines: document.querySelectorAll('.ui-field-error').length, value: input.value } };
  });
  if (!r) return;
  assert.strictEqual(r.marked.invalid, 'true');
  assert.strictEqual(r.marked.described, `hint ${r.marked.noteId}`);
  assert.strictEqual(r.marked.noteText, 'Email is needed.');
  assert.match(r.marked.ring, /rgb\(197, 34, 31\)/);
  assert.strictEqual(r.lines, 1);
  assert.deepStrictEqual(r.after, { invalid: null, described: 'hint', lines: 0, value: 'a' }, 'the mark goes, the earlier description and what was typed stay');
});

test('Add student marks every wrong required box and keeps the first message at the foot', () => {
  const js = read('student-details/new-student.js');
  assert.ok(js.includes("wrong.forEach(([k, text]) => window.NiecUI.fieldError(inputs[k], text));"));
  // The first message: the source's when it is missing (it stands at the top of the form, deep review of 7 Dec 2026), else the first name box's.
  assert.ok(js.includes("msg.textContent = sourceMissing || wrong[0][1]; msg.className = 'p-msg error';"));
  assert.ok(js.includes("else inputs[wrong[0][0]].focus();"));
  for (const words of ['First name', 'Last name', 'Email', 'WhatsApp number', 'That email does not look right.']) assert.ok(js.includes(words));
});

test('one icon set for every page (window.Sr360Icons), used in place of the text characters in the shared files', { skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const r = await inBrowser(t, { scripts: ['shared/header.js', 'shared/ui.js'] }, () => {
    const names = Object.keys(window.Sr360Icons);
    window.NiecUI.toast('Saved');
    const close = document.querySelector('.ui-toast button[aria-label="Dismiss"]');
    return { names, frozen: Object.isFrozen(window.Sr360Icons), x: window.Sr360Icons.x, closeHtml: close.innerHTML, closeText: close.textContent };
  });
  if (!r) return;
  for (const name of ['today', 'dashboard', 'sheet', 'partners', 'users', 'activity', 'chevron-down', 'chevron-up', 'more', 'x', 'undo', 'redo', 'arrow-up']) assert.ok(r.names.includes(name), name);
  assert.ok(r.frozen, 'no page can change the shared icons by accident');
  assert.match(r.x, /^<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor"[^>]*aria-hidden="true"/);
  assert.strictEqual(r.closeHtml.replace(/><\/path>/g, '/>'), r.x, 'the message closes with the shared cross');
  assert.strictEqual(r.closeText, '', 'no text character left in the button (its name is its aria-label)');
});

test('the shared files draw no icon with a text character any more', () => {
  const header = read('shared/header.js');
  assert.ok(!header.includes('>▾<'), 'the account button arrow');
  assert.ok(header.includes("<span class=\"niec-caret\" aria-hidden=\"true\">${ICONS['chevron-up']}</span>"));
  const ui = read('shared/ui.js');
  assert.ok(!ui.includes("textContent = '×'"), 'the message close cross');
  assert.ok(!ui.includes("textContent = '\\u2191'"), 'the back to the top arrow');
  assert.ok(!noComments(read('shared/theme.css')).includes('.niec-caret { font-size: 0 !important'), 'no picture drawn over a hidden character');
});

test('header.js adds apple.css (every account) and dark.css with their fingerprint, and apple.css at once on every page', () => {
  const header = read('shared/header.js');
  // (and, since 3 Dec 2026, chrome.css for the Mock Team, with its own fingerprint: test/chrome-css-sync.test.js)
  assert.ok(header.includes("window.Sr360StyleHref = { apple: '/apple.css?v=' + STYLE_VERSION.apple, dark: '/dark.css?v=' + STYLE_VERSION.dark, chrome: '/chrome.css?v=' + CHROME_VERSION };"));
  assert.ok(!/href="\/(apple|dark|chrome)\.css"|href = '\/(apple|dark|chrome)\.css'/.test(header), 'no address without a fingerprint');
  // Nothing remembered (a new browser): the look is still added at once, not after the server has named the account (since 4 Dec
  // 2026 the Chrome look too: 'all' is in it, as every kind; the Manager's own kind is remembered as the others).
  assert.ok(header.includes("if (kept === '1') window.NiecApple.on(); else window.NiecApple.on(KINDS.includes(kept) ? kept : 'all');"));
  // render() turns it on for every kind of account, so loading it early never gives it to someone who should not have it (since 4
  // Dec 2026 the Manager has a kind of its own, 'manager').
  assert.ok(header.includes("if (window.NiecApple) { if (appOwn) window.NiecApple.on(); else if (mockOwn) window.NiecApple.on('mock'); else if (fuOwn) window.NiecApple.on('follow'); else if (me.role === 'admin') window.NiecApple.on('admin'); else if (me.role === 'manager') window.NiecApple.on('manager'); else window.NiecApple.on("));
  assert.ok(!/NiecApple\.off\(\)/.test(header.replace(/off\(\) \{/, '')), 'header.js never takes the look away again');
});

test('login page: no glow round the logo, and only the first photo comes with the page (the slideshow stays)', () => {
  const html = read('shared/login.html');
  assert.ok(!/drop-shadow/.test(noComments(html)), 'no glow');
  assert.strictEqual((html.match(/class="slide[^"]*" src="\/login-slides\//g) || []).length, 1, 'only slide 1 has a src in the page');
  for (let n = 2; n <= 6; n += 1) assert.ok(html.includes('data-src="/login-slides/slide-' + n + '.jpg"'), 'slide ' + n + ' waits');
  assert.ok(!html.includes('loading="eager"'));
  assert.ok(html.includes('const show = (n) => { fetchPhoto(slides[n]); fetchPhoto(slides[(n + 1) % slides.length]);'), 'each photo is fetched one step ahead');
  assert.ok(html.includes("setInterval(() => show((at + 1) % slides.length), 3000)"), 'the slideshow still runs');
});

test('the Universities Search button is a normal button on a phone, and the Work lists card on Admin\'s Today has room above it', () => {
  const apple = noComments(read('shared/apple.css'));
  assert.match(apple, /@media \(max-width: 760px\) \{\s*html:root body #usSearch \.us-fields \.us-go \{ flex: none; min-height: 50px; height: auto; \}/);
  assert.match(apple, /html:root body \.dw-page \.td-work \{ margin-top: 20px; \}/);
});

// Version 1.6 (E1): the cards became one row each in a compact list, so the card's "Not entered yet: ... Add details" line went with
// them. A row leaves a cell empty for what is not entered, and the partner's panel still says "Not entered yet" in each part.
test('a B2B partner or agent row leaves what is missing empty, and its panel says what is not entered yet', () => {
  const js = read('student-details/b2b-page.js');
  assert.ok(!js.includes('Not entered yet: ${what}'), 'no "Not entered yet" line in the list');
  assert.ok(js.includes("const none = (t = 'Not entered yet') => el('p', 'bp-none', t);"), 'the panel says it in each part');
  const list = read('student-details/partners-list.js');
  assert.ok(list.includes('else if (v) td.textContent = v; // nothing entered: the cell stays empty'));
  // Board R1 (answer 55, 6 Dec 2026): the row's button says Edit for the accounts that may edit (straight to the form) and Open for the
  // others; the row itself opens the partner (board R2) for everyone.
  assert.ok(js.includes("actions.push(btn('btn btn-sm bp-open', canEdit ? 'Edit' : 'Open', () => (canEdit ? edit(p.id) : open(p.id))));"), 'Edit for those who edit, Open for the others');
  assert.ok(js.includes('actions, open: () => open(p.id),'), 'the row opens the partner');
});

test('one stat tile: grey label, near-black value in equal-width digits, colour only in a small dot (no bar, no blue box)', () => {
  const apple = noComments(read('shared/apple.css'));
  assert.match(apple, /html:root body :is\(\.ov-kpi-label, \.md-kpi-label, main\.ac-page \.tile-label, \.ev-page \.ev-band > div > span\) \{ color: #636366; font-size: 13px; font-weight: 600;/);
  assert.match(apple, /html:root body :is\(\.ov-kpi-value, \.md-kpi > b, main\.ac-page \.tile-value, \.ev-page \.ev-band > div > b\) \{ color: #1d1d1f; font-weight: 600; letter-spacing: -\.02em; font-variant-numeric: tabular-nums; \}/);
  // the Dashboard bar across the top (theme.css forces it back with !important) and the Activity bar down the left are gone
  assert.match(apple, /html:root body \.ov-kpi\.ov-kpi::before \{ content: none !important; \}/);
  assert.match(apple, /html:root body main\.ac-page \.tile\.tile::before \{ content: none; \}/);
  // the colour stays, as a dot: the Dashboard figure's own colour, and red on Activity when a login failed
  assert.match(apple, /\.ov-kpi \.ov-kpi-label::before \{ content: ""; display: inline-block; width: 8px; height: 8px;[^}]*background: var\(--accent, #0071e3\);/);
  assert.match(apple, /main\.ac-page \.tile\.alert \.tile-label::before \{ background: #d70015; \}/);
  // the white Events tile comes after the rule that made it blue, so it wins
  const white = apple.lastIndexOf('div.ev-band > div:first-child { background: #fff !important; }');
  assert.ok(white > apple.indexOf('.ev-band > div:first-child { background: #0071e3 !important; }'));
});

test('one page frame: every page title 34px 600, and the main "+ Add" button on the title line', { skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const head = (main, h, action) => `<main class="${main}"><div id="listView"><div class="${h}"><div><h1>Title</h1><p>The line under the title, which is long enough.</p></div>${action}</div></div></main>`;
  const html = '<style>* { transition: none !important; }</style>'
    + head('p-page ev-page', 'p-head', '<div class="p-actions"><label>Intake <select><option>Jan</option></select></label><button class="btn btn-primary">+ New event</button></div>')
    + head('p-page bp-page', 'p-head', '<button class="btn btn-primary bp-add">+ Add agent</button>')
    + head('page us-page', 'page-head', '<button class="btn btn-primary">+ Add a person</button>')
    + '<main class="wrap"><div class="top"><div class="brand"><h1>Incentive History</h1></div></div></main>';
  const r = await inBrowser(t, { styles: ['student-details/portal.css', 'student-details/admin.css', 'shared/theme.css', 'shared/apple.css'], html }, () => [...document.querySelectorAll('h1')].map((h1) => {
    const cs = getComputedStyle(h1); const btn = h1.closest('main').querySelector('.btn-primary');
    const a = h1.getBoundingClientRect(); const b = btn && btn.getBoundingClientRect();
    return { size: cs.fontSize, weight: cs.fontWeight, offset: b ? Math.abs((b.top + b.height / 2) - (a.top + a.height / 2)) : 0 };
  }));
  if (!r) return;
  for (const one of r) {
    assert.strictEqual(one.size, '34px');
    assert.strictEqual(one.weight, '600');
    assert.ok(one.offset < 8, `the button's middle is ${one.offset}px from the title's middle`);
  }
});
