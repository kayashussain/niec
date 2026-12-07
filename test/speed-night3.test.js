// Speed, night 3 (7 Dec 2026): a page's style sheets in one file, no early fetch of Roboto, and three server answers worked out
// with less repeated work (the same answers).
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStaticServer, SHARED_FILES } = require('../shared/server-utils');
const { eventFor, eventLabel } = require('../student-details/source-options');

function site(files, options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr360-css-'));
  const types = {};
  for (const [name, text] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), text);
    types['/' + name] = name.endsWith('.html') ? 'text/html; charset=utf-8' : name.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8';
  }
  return createStaticServer(dir, types, options);
}
function get(serve, url) {
  return new Promise((resolve) => {
    const res = { headers: {}, writeHead(status, h) { this.status = status; Object.assign(this.headers, h || {}); }, setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, end(body) { resolve({ status: this.status || this.statusCode, headers: this.headers, body: body ? String(body) : '' }); }, write() { return true; } };
    serve({ url, method: 'GET', headers: {} }, res);
  });
}

const FILES = {
  'page.html': `<html><head>
<link rel="stylesheet" href="one.css" />
<link rel="stylesheet" href="two.css" />
<!-- a note -->
<link rel="expect" href="#ready" blocking="render" />
<link rel="stylesheet" href="three.css" />
<link rel="stylesheet" href="open.css" />
<link rel="stylesheet" href="four.css" />
<link rel="stylesheet" href="five.css" media="print" />
</head><body><script src="header.js"></script>
<link rel="prefetch" data-scripts-of="card.html" />
</body></html>`,
  'card.html': '<html><head><link rel="stylesheet" href="one.css" />\n<link rel="stylesheet" href="six.css" />\n</head><body><script src="header.js"></script>\n</body></html>',
  'plain.html': '<html><head><link rel="stylesheet" href="one.css" />\n<link rel="stylesheet" href="two.css" />\n</head><body></body></html>',
  'one.css': '/* one */ .a { color: red; }',
  'two.css': '.b { content: "}"; }\n',
  'three.css': '@media (min-width: 900px) { .c { color: blue; } }',
  'open.css': '.d { color: green;', // never closed: not joined with what follows
  'four.css': '.e { color: black; }',
  'five.css': '.f { color: gray; }',
  'six.css': '.g { color: pink; }',
  'header.js': '(function () {})();',
};

test('style sheets linked one after another are sent as one file, each exactly as it was sent, in the same order', async () => {
  const serve = site(FILES, { joinStyles: true });
  const page = serve.page('/page.html');
  const links = [...page.matchAll(/<link rel="stylesheet" href="([^"]+)"([^>]*)>/g)].map((m) => [m[1], m[2]]);
  assert.strictEqual(links.length, 4, page);
  const [joined, dataCss] = links[0];
  assert.match(joined, /^c-[\w-]+\.css\?v=[\w-]+$/);
  assert.match(dataCss, /data-css="one\.css two\.css three\.css"/);
  // The comment and the render marker that sat between the sheets are kept, after the joined sheet.
  assert.ok(page.indexOf('<!-- a note -->') > page.indexOf(joined) && page.includes('<link rel="expect" href="#ready" blocking="render" />'));
  // A sheet that leaves a block open, the one after it, and a sheet with a media attribute stay files of their own.
  assert.ok(links[1][0].startsWith('open.css?v=') && links[2][0].startsWith('four.css?v=') && links[3][0].startsWith('five.css?v='));
  const one = (await get(serve, '/' + links[0][0].replace(/\?.*/, '') )).body;
  const parts = await Promise.all(['one.css', 'two.css', 'three.css'].map(async (f) => (await get(serve, '/' + f)).body));
  assert.strictEqual(one, parts.join('\n'), 'the joined file is the sheets as each is sent, one after another');
  const res = await get(serve, '/' + joined);
  assert.strictEqual(res.status, 200);
  assert.match(res.headers['Content-Type'], /text\/css/);
  assert.match(res.headers['Cache-Control'], /max-age=31536000/);
});

test('the prefetch of another page names its joined style sheet; without the option, or without the menu, nothing is joined', () => {
  const serve = site(FILES, { joinStyles: true });
  const card = serve.page('/card.html');
  const cardCss = /<link rel="stylesheet" href="(c-[^"]+)"/.exec(card)[1];
  assert.ok(serve.page('/page.html').includes(`<link rel="prefetch" href="${cardCss}" as="style" />`));
  assert.ok(!serve.page('/plain.html').includes('c-'), 'a page without the menu keeps its files');
  assert.ok(!site(FILES).page('/page.html').includes('href="c-'), 'only a server that asks joins');
});

test('the real pages: each names its own style sheets in one file, in the order of its HTML; the card drawer still finds portal.css', () => {
  const root = path.join(__dirname, '..', 'student-details');
  const types = {};
  for (const f of fs.readdirSync(root)) {
    if (/\.html$/.test(f)) types['/' + f] = 'text/html; charset=utf-8';
    else if (/\.js$/.test(f)) types['/' + f] = 'text/javascript; charset=utf-8';
    else if (/\.css$/.test(f)) types['/' + f] = 'text/css; charset=utf-8';
  }
  Object.keys(SHARED_FILES).forEach((k) => { delete types[k]; });
  const serve = createStaticServer(root, types, { joinStyles: true });
  for (const name of ['/index.html', '/student.html', '/today.html', '/dashboard.html', '/universities.html', '/users.html']) {
    const raw = fs.readFileSync(path.join(root, name), 'utf8');
    const want = [...raw.slice(0, raw.indexOf('</head>')).matchAll(/<link rel="stylesheet" href="([\w.-]+\.css)" \/>/g)].map((m) => m[1]);
    const served = serve.page(name);
    const named = [...served.matchAll(/<link rel="stylesheet" href="([^"?]+)[^"]*"(?: data-css="([^"]+)")?/g)]
      .filter((m) => served.indexOf(m[0]) < served.indexOf('</head>')).flatMap((m) => (m[2] ? m[2].split(' ') : [m[1]]));
    assert.deepStrictEqual(named, want, name);
    assert.ok((served.slice(0, served.indexOf('</head>')).match(/rel="stylesheet"/g) || []).length <= 2, name + ': at most two style sheet files');
  }
  // The All Students page prefetches the card's joined sheet, not the card's own files one by one.
  const sheet = serve.page('/index.html');
  const cardCss = /<link rel="stylesheet" href="(c-[^"]+)"/.exec(serve.page('/student.html'))[1];
  assert.ok(sheet.includes(`<link rel="prefetch" href="${cardCss}" as="style" />`));
  assert.ok(!/rel="prefetch" href="student-card\.css/.test(sheet));
  assert.match(fs.readFileSync(path.join(root, 'card-drawer.js'), 'utf8'), /link\[data-css~="portal\.css"\]/);
  assert.match(fs.readFileSync(path.join(root, 'server.js'), 'utf8'), /createStaticServer\(ROOT, STATIC_FILES, \{ joinStyles: true \}\)/);
});

test('an event\'s label is kept with the event and worked out again when its name or date changes: the same answers', () => {
  const events = [
    { name: 'UK Study Fair', date: '2026-11-21' },
    { name: 'UK Study Fair', date: '2026-12-05' },
    { name: 'Open Day', date: 'not a date' },
  ];
  assert.strictEqual(eventFor(events, 'UK Study Fair, 5 Dec 2026'), events[1]);
  assert.strictEqual(eventFor(events, 'uk study fair'), events[0]);
  assert.strictEqual(eventFor(events, 'Open Day'), events[2]);
  assert.strictEqual(eventFor(events, ''), null);
  events[1].date = '2026-12-06'; // changed in place: the kept label is not used
  assert.strictEqual(eventFor(events, 'UK Study Fair, 5 Dec 2026'), events[0], 'falls to the first of that name, as a fresh label would');
  assert.strictEqual(eventFor(events, eventLabel('UK Study Fair', '2026-12-06')), events[1]);
  events[0].name = 'Fair';
  assert.strictEqual(eventFor(events, 'uk study fair'), events[1]);
});
