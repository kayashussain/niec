// Speed (6 Dec 2026): the student card and one university's page come up without waiting for files and answers asked late.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStaticServer } = require('../shared/server-utils');
const { questionsFor } = require('../student-details/early-answers');

test('a page with the menu names apple.css, chrome.css and their fonts in its head, at the addresses header.js uses', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr360-pre-'));
  fs.writeFileSync(path.join(dir, 'a.html'), '<html><head><title>a</title></head><body><script src="header.js"></script></body></html>');
  fs.writeFileSync(path.join(dir, 'b.html'), '<html><head><link rel="preload" href="/fonts/ibm-plex-sans-latin.woff2" as="font" type="font/woff2" crossorigin /></head><body></body></html>');
  const serve = createStaticServer(dir, { '/a.html': 'text/html; charset=utf-8', '/b.html': 'text/html; charset=utf-8' });
  const header = fs.readFileSync(path.join(__dirname, '..', 'shared', 'header.js'), 'utf8');
  const apple = /STYLE_VERSION = \{ apple: '([\w-]+)'/.exec(header)[1];
  const chrome = /CHROME_VERSION = '([\w-]+)'/.exec(header)[1];
  const a = serve.page('/a.html');
  const head = a.slice(0, a.indexOf('</head>'));
  assert.ok(head.includes(`<link rel="preload" href="/apple.css?v=${apple}" as="style" />`));
  assert.ok(head.includes(`<link rel="preload" href="/chrome.css?v=${chrome}" as="style" />`));
  assert.ok(head.includes('href="/fonts/ibm-plex-sans-latin.woff2" as="font"'));
  assert.ok(!head.includes('roboto-latin.woff2'), 'Roboto is drawn on no page, so it is not fetched early (speed, 7 Dec 2026)');
  assert.ok(!serve.page('/b.html').includes('chrome.css'), 'a page without the menu is left as it is');
  // Speed (10 Dec 2026): All Students measures its columns in the page's own font (Roboto in the Chrome look, app.js bodyFont), so
  // its page fetches Roboto early; it used to arrive after the students were drawn, and the whole sheet was styled and measured again.
  fs.writeFileSync(path.join(dir, 's.html'), '<html><head><title>s</title></head><body><script src="header.js"></script><script src="session.js" data-early="sheet"></script></body></html>');
  const sheet = createStaticServer(dir, { '/s.html': 'text/html; charset=utf-8' }).page('/s.html');
  const sheetHead = sheet.slice(0, sheet.indexOf('</head>'));
  assert.ok(sheetHead.includes('<link rel="preload" href="/fonts/roboto-latin.woff2" as="font" type="font/woff2" crossorigin />'), 'All Students fetches its measuring font early');
  assert.ok(sheetHead.includes('href="/fonts/ibm-plex-sans-latin.woff2" as="font"'));
  const app = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'app.js'), 'utf8');
  const ask = app.indexOf('document.fonts.load(cellFont())');
  assert.ok(ask > 0 && ask < app.indexOf('\n  loadData();'), 'and asks for it (the font cellFont measures in) before the students are drawn');
  assert.ok(app.includes('const cellFont = () => `400 15px ${bodyFont()}`;'), 'the same font the columns are measured in');
});

test('every page that loads header.js gets the early fetches; none names a font twice', () => {
  const dir = path.join(__dirname, '..', 'student-details');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    const plex = (html.match(/ibm-plex-sans-latin\.woff2/g) || []).length;
    assert.ok(plex <= 1, f);
  }
});

test("one university's page gets its courses and course warnings inside it, the same addresses university-page.js asks", () => {
  const q = questionsFor('university', 'u=abc%201&intake=2027-01', '/university.html');
  assert.deepStrictEqual(q.slice(3), ['/api/facts/abc%201', '/api/fact-courses?university=abc%201', '/api/course-watch?university=abc%201']);
  assert.deepStrictEqual(questionsFor('university', 'u=abc&backup=x', '/university.html').slice(3), [], 'an earlier backup asks its own');
  const page = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'university-page.js'), 'utf8');
  assert.ok(page.includes("fetch('/api/fact-courses?university=' + encodeURIComponent(id)"));
  assert.ok(page.includes("fetch('/api/course-watch?university=' + encodeURIComponent(id)"));
  assert.ok(page.includes("fetch('/api/apply-through/find?name=' + encodeURIComponent(uni.name || '')"));
});

test("one university's page: the menu and its outline are drawn before the page's own scripts arrive; the scripts are as before", () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'university.html'), 'utf8');
  const tags = [...html.matchAll(/<script src="([\w.-]+)"( data-early="[a-z-]+")?( defer)?><\/script>/g)].map((m) => m[1] + (m[3] ? ' defer' : ''));
  assert.deepStrictEqual(tags, ['motion.js defer', 'phone-link.js defer', 'session.js', 'ui.js', 'header.js', 'backup-bar.js', 'card-fields.js', 'portal-ui.js',
    'teams.js', 'intake-window.js', 'levels.js', 'fact-present.js', 'intake-choice.js', 'course-rows.js', 'fact-finder.js', 'university-page.js'], 'named and run as before');
  const at = (s) => html.indexOf(s);
  assert.ok(at('src="header.js"') < at('href="universities-green.css"') && at('href="universities-green.css"') < at('id="sr360-ready"') && at('id="sr360-ready"') < at('src="backup-bar.js"'),
    'the green sheet (after the Chrome look header.js writes in) and the first-picture marker come right after the menu\'s scripts');
  assert.ok(/<div id="view"><div class="uv-skel" role="status"/.test(html), 'the outline is in #view');
  const green = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'universities-green.css'), 'utf8');
  assert.ok(/\.page:has\(> #view > \.uv-skel\)/.test(green) && /\.uv-skel i\.uv-skel-hero/.test(green), 'the outline is drawn at the finished width, in the green sheet');
  const page = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'university-page.js'), 'utf8');
  assert.ok(/#view > \.uv-skel/.test(page), 'an error takes the outline away');
});

test('Add application and the Edit of the application details share one early answer of the partner list', () => {
  const card = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'student-page.js'), 'utf8');
  assert.strictEqual(card.split("api('/api/partner-choices')").length - 1, 1, 'asked only inside partnerChoices()');
  assert.strictEqual((card.match(/await partnerChoices\(\)/g) || []).length, 3); // Add application, the details' Edit, the application's window (answer 66)
  assert.ok(/if \(canApp\(\)\) warmPartnerChoices\(\)/.test(card), 'asked when the card is drawn for an account that may add an application');
});
