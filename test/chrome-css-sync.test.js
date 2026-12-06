// shared/chrome.css, the Chrome look of every team (the Mock Team and the Application Team from 3 Dec 2026, every team from 4 Dec), is
// written by scripts/build-chrome.js from every light style file, and its fingerprint is written into shared/header.js by the same
// run. A change to a light style without running the script leaves a corner of the pages in the old look, so the committed files are
// checked here. Every rule in it hangs on html.app-chrome, which header.js sets for every account, so the login page and the student's
// booking page (which do not load header.js) keep their own look.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { buildChrome, chromeVersion, stampHeader, STAMP_RE, mapColor } = require('../scripts/build-chrome');
const { parseColor, splitTop } = require('../scripts/build-dark');

const ROOT = path.join(__dirname, '..');
const FIX = 'run "node scripts/build-chrome.js" and commit shared/chrome.css and shared/header.js';
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('shared/chrome.css is exactly what scripts/build-chrome.js writes from the light style files', () => {
  const built = buildChrome();
  const committed = read('shared/chrome.css');
  if (built !== committed) {
    const a = built.split('\n'); const b = committed.split('\n');
    const at = a.findIndex((line, i) => line !== b[i]);
    assert.fail(`shared/chrome.css is out of date (first difference at line ${at + 1}: "${(b[at] || '').slice(0, 120)}" should be "${(a[at] || '').slice(0, 120)}"): ${FIX}`);
  }
});

test('header.js carries the current fingerprint of chrome.css', () => {
  const header = read('shared/header.js');
  assert.ok(STAMP_RE.test(header), 'header.js has its CHROME_VERSION line');
  assert.strictEqual(stampHeader(header, chromeVersion()), header, `the fingerprint in header.js is stale: ${FIX}`);
});

// Every rule, inside @media too, with its selectors and declarations.
function rules(css) {
  const out = [];
  const walk = (text) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const prelude = text.slice(i, open).replace(/\/\*[\s\S]*?\*\//g, '').trim();
      let depth = 1; let j = open + 1;
      for (; j < text.length && depth; j += 1) { if (text[j] === '{') depth += 1; else if (text[j] === '}') depth -= 1; }
      const body = text.slice(open + 1, j - 1);
      if (/^@(media|supports)/.test(prelude)) walk(body);
      else if (!prelude.startsWith('@')) out.push({ prelude, body });
      i = j;
    }
  };
  walk(css.replace(/\/\*[\s\S]*?\*\//g, ''));
  return out;
}

test('every rule of chrome.css hangs on html.app-chrome, so no other team or page changes', () => {
  const stray = [];
  rules(read('shared/chrome.css')).forEach(({ prelude }) => {
    splitTop(prelude, ',').map((s) => s.trim()).forEach((sel) => {
      if (!/^(html|:root)?\.app-chrome\b/.test(sel)) stray.push(sel);
    });
  });
  assert.deepStrictEqual(stray.slice(0, 5), [], `${stray.length} selectors do not start with .app-chrome`);
});

test('every declaration of chrome.css is whole (a cut value would stop the browser reading the rest of the sheet)', () => {
  const broken = [];
  rules(read('shared/chrome.css')).forEach(({ prelude, body }) => {
    splitTop(body, ';').forEach((d) => {
      const v = d.replace(/"[^"]*"|'[^']*'/g, '');
      const opens = (v.match(/\(/g) || []).length; const closes = (v.match(/\)/g) || []).length;
      if (opens !== closes) broken.push(`${prelude.slice(0, 60)} { ${d.trim().slice(0, 80)} }`);
    });
  });
  assert.deepStrictEqual(broken, []);
});

test('the Chrome look is added for every account (the owner, 4 Dec 2026, answers 22 and 23), with a class for each kind without team touches', () => {
  const header = read('shared/header.js');
  // on() adds the sheet and the class for every kind, with no kind left out and no branch that takes the sheet away again (only off() does).
  const on = header.slice(header.indexOf('    on(kind) {'), header.indexOf('    off() {'));
  assert.ok(on.length > 0, 'on() is found');
  assert.ok(on.includes("if (!has('chrome')) {"), 'the sheet is added whenever it is not there yet');
  assert.ok(on.includes("document.documentElement.classList.add('app-chrome');"), 'the class is set for every kind');
  assert.ok(!/const chrome\b|!chrome|chromeLink\.remove\(\)|classList\.toggle\('app-chrome'/.test(on), 'no kind decides against the Chrome look');
  for (const k of ['admin', 'manager', 'follow', 'all']) {
    assert.ok(header.includes(`document.documentElement.classList.toggle('app-${k}', kind === '${k}');`), `app-${k} marks the kind '${k}'`);
  }
  assert.ok(header.includes("const branch = kind === 'branch' || kind === 'today';"), "a branch is 'branch', or 'today' on its Today page");
  assert.ok(header.includes("else if (me.role === 'admin') window.NiecApple.on('admin'); else if (me.role === 'manager') window.NiecApple.on('manager'); else window.NiecApple.on(branchOwn ? (location.pathname === '/today' ? 'today' : 'branch') : 'all'); }"), 'render() names Admin, the Manager and a branch; a person in more than one team is all');
  // Every kind is remembered, so the next page draws in its own look (and its own class) from the first picture. One list of kinds is
  // used both to remember and to read back, so the two cannot drift apart.
  assert.ok(header.includes("const KINDS = ['mock', 'follow', 'branch', 'admin', 'manager', 'all'];"));
  assert.ok(header.includes("localStorage.setItem('niecApple', branch ? 'branch' : KINDS.includes(kind) ? kind : '1')"));
  assert.ok(header.includes("window.NiecApple.on(KINDS.includes(kept) ? kept : 'all')"));
  assert.strictEqual((header.match(/\['mock', 'follow', 'branch', 'admin', 'manager'/g) || []).length, 1, 'the kinds are listed once');
  assert.ok(header.includes("classList.remove('app-apple', 'app-mock', 'app-only', 'app-chrome', 'app-admin', 'app-manager', 'app-follow', 'app-all')"), 'off() takes every mark away');
  assert.ok(/off\(\) \{[\s\S]{0,200}link\[data-chrome\][\s\S]{0,40}c\.remove\(\)/.test(header), 'only off() takes the sheet away');
  assert.ok(/'\/chrome\.css': 'text\/css; charset=utf-8'/.test(read('shared/server-utils.js')), 'the server serves chrome.css');
  ['google-sans-latin', 'google-sans-latin-ext', 'roboto-latin', 'roboto-latin-ext', 'ibm-plex-sans-latin', 'ibm-plex-sans-latin-ext'].forEach((f) => {
    assert.ok(read('shared/server-utils.js').includes(`'/fonts/${f}.woff2': 'font/woff2'`), `the server serves ${f}.woff2`);
    assert.ok(fs.existsSync(path.join(ROOT, 'shared', 'fonts', `${f}.woff2`)), `${f}.woff2 is in shared/fonts`);
  });
});

test('the old look\'s colours become Chrome\'s: Apple blue to Google blue, grey panels to the frame, black words to Chrome\'s ink', () => {
  const m = (hex, kind) => mapColor(parseColor(hex), kind);
  assert.strictEqual(m('#0071e3', 'bg'), '#0b57d0');
  assert.strictEqual(m('#0071e3', 'text'), '#0b57d0');
  assert.strictEqual(m('#f5f5f7', 'bg'), '#f8fafd');
  assert.strictEqual(m('#e6e6e6', 'bg'), '#f8fafd');
  assert.strictEqual(m('#ffffff', 'bg'), '#ffffff');
  assert.strictEqual(m('#000000', 'text'), '#1f1f1f');
  assert.strictEqual(m('#636366', 'text'), '#444746');
  assert.strictEqual(m('#e5e5ea', 'border'), '#e1e3e1');
  // no Apple colour is left in the colour layer of the sheet
  const left = rules(read('shared/chrome.css')).filter((r) => r.prelude.includes(':not([data-theme="dark"])'))
    .filter((r) => /#0071e3|#1d1d1f|#f5f5f7|#e8e8ed|#636366|#6e6e73|#0066cc/i.test(r.body));
  assert.deepStrictEqual(left.map((r) => r.prelude.slice(0, 80)).slice(0, 5), []);
});

test('the fixes of the review (3 Dec 2026): scrims are neutral, a dark tooltip is Chrome\'s grey, pale variables stay fills', () => {
  const m = (c, kind) => mapColor(parseColor(c), kind);
  assert.strictEqual(m('rgba(8, 18, 45, .45)', 'bg'), 'rgba(0, 0, 0, 0.45)', 'the quick search scrim is neutral, not blue');
  assert.strictEqual(m('rgba(29, 29, 31, .94)', 'bg'), 'rgba(48, 48, 48, 0.94)', 'a near-black tooltip is Chrome\'s #303030');
  assert.notStrictEqual(m('#a1c9f5', 'text'), '#0b57d0', 'pale words made for a dark tooltip stay light');
  assert.strictEqual(m('#f0f6fd', 'auto'), m('#f0f6fd', 'bg'), 'a pale variable (a row hover) is a fill');
});

test('in the dark look the Mock Team gets Chrome\'s dark blues instead of the bright blue of dark.css', () => {
  const css = read('shared/chrome.css');
  assert.ok(css.includes("/* ---- the dark look's blue, in Chrome's dark blues ---- */"));
  assert.ok(/html\.app-chrome\[data-theme="dark"\] \.btn-primary,[\s\S]{0,400}?background: #a8c7fa;\s*color: #062e6f;/.test(css), 'the primary button is #a8c7fa with dark words');
  assert.ok(!/#007bf7|#0d85ff|#0281ff|#0070e0/i.test(css), 'no bright blue of dark.css is left in chrome.css');
});

test('a login never starts in the previous person\'s look: Log out and the login page forget it (the owner, 3 Dec 2026)', () => {
  assert.ok(/async function logout\(\) \{[\s\S]{0,300}localStorage\.removeItem\('niecApple'\)/.test(read('shared/session.js')), 'Log out forgets the look');
  const login = read('shared/login.html');
  assert.ok(login.includes("localStorage.removeItem('niecApple')"), 'the login page forgets it too (a login ended by Admin)');
  assert.ok(login.includes("taskTeam: me.taskTeam || ''"), 'the first page after the login is drawn from the person\'s own team');
});

test('the Chrome look keeps words readable in dark mode (the review of 3 Dec 2026: every pair 4.5 to 1 or more)', () => {
  const css = read('shared/chrome.css');
  // the hand-written part is written with the build's own strength (:not(#cr..) and !important), so the selector's end and the values are checked
  [
    [':is(.niec-badge, .td-bell-count, .td-inbox-count)', 'background: #b3261e !important; color: #fff !important;'],
    ['.lg-more', 'color: #c4c7c5 !important;'],
    [':is(#usQuick, #usModal) .us-row.is-none', 'color: #9aa0a6 !important;'],
    ['#page .ig-tabs > [aria-pressed="true"] .ig-tab-n', 'color: #c2e7ff !important;'],
    ['.ss-copy-ico', 'background: #6dd58c !important; color: #0a3818 !important;'],
    ['.tda-row .tdx-age:not(.is-late)', 'color: #e3e3e3 !important;'],
  ].forEach(([sel, decls]) => {
    const line = css.split('\n').find((l) => l.startsWith('html.app-chrome[data-theme="dark"]') && l.includes(` body ${sel} { ${decls} }`));
    assert.ok(line, `${sel} in the dark Chrome look`);
  });
});

test('the Manager\'s menu is in Admin\'s order: Partners before Events and marketing (the owner, 3 Dec 2026)', () => {
  const header = read('shared/header.js');
  assert.ok(header.includes("const atEvents = own.findIndex(([id]) => id === 'events');"));
  assert.ok(header.includes("const at = atEvents !== -1 ? atEvents : own.findIndex(([id]) => id === 'factfile');"));
});

test('one menu for every team in the Chrome look: the same design icons for the Mock Team, the Application Team and the branches', () => {
  const header = read('shared/header.js');
  assert.ok(header.includes("const chromeOn = document.documentElement.classList.contains('app-chrome');"), 'the icons follow the Chrome look');
  assert.ok(header.includes("const navIcon = (id) => (chromeOn && CHROME_ICONS[id]) || ICONS[id] || '';"));
  assert.ok(header.indexOf("const chromeOn") > header.indexOf("if (window.NiecApple) { if (appOwn)"), 'read after NiecApple.on() has set the class');
  const icons = header.slice(header.indexOf('const CHROME_ICONS'), header.indexOf('});', header.indexOf('const CHROME_ICONS')));
  ['today', 'bookings', 'sheet', 'factfile', 'dashboard', 'guidelines'].forEach((id) => assert.ok(new RegExp(`\\n\\s+${id}: chromeSvg\\(`).test(icons), `a Chrome icon for ${id}`));
});

test('dark mode: the waiting time beside a task has no box (the light look takes it away; build-dark.js does not carry background: none)', () => {
  const dark = read('shared/dark.css');
  assert.ok(dark.includes('html[data-theme="dark"] body .tda-row .tdx-age:not(.is-late) { background: none; }'));
});
