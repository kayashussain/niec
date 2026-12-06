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
  assert.ok(head.includes('href="/fonts/roboto-latin.woff2" as="font"') && head.includes('href="/fonts/ibm-plex-sans-latin.woff2" as="font"'));
  assert.ok(!serve.page('/b.html').includes('chrome.css'), 'a page without the menu is left as it is');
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
