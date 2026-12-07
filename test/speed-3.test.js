// Speed 3 (7 Dec 2026): a page's scripts in fewer files, and no preload of a font no page uses.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { createStaticServer } = require('../shared/server-utils');

function site(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr360-join-'));
  const types = {};
  for (const [name, text] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), text);
    types['/' + name] = name.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8';
  }
  return createStaticServer(dir, types);
}
function get(serve, url) {
  return new Promise((resolve) => {
    const res = { headers: {}, writeHead(status, h) { this.status = status; Object.assign(this.headers, h || {}); }, setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, end(body) { resolve({ status: this.status || this.statusCode, headers: this.headers, body: body ? String(body) : '' }); }, write() { return true; } };
    serve({ url, method: 'GET', headers: {} }, res);
  });
}

const PAGE = `<html><head></head><body>
<script src="a.js"></script>
<script src="b.js"></script>
<script src="d.js" defer></script>
<script src="s.js" data-early="x"></script>
<script src="header.js"></script>
<script src="w.js"></script>
<script src="after.js"></script>
<link rel="stylesheet" href="x.css" />
<script src="top.js"></script>
<script src="c.js"></script>
<script src="boom.js"></script>
<script src="e.js"></script>
</body></html>`;
const FILES = {
  'page.html': PAGE,
  'other.html': '<html><head></head><body><script src="header.js"></script>\n<script src="c.js"></script>\n<script src="e.js"></script>\n</body></html>',
  'plain.html': '<html><head></head><body><script src="a.js"></script>\n<script src="b.js"></script>\n</body></html>',
  'pre.html': '<html><head></head><body><script src="header.js"></script>\n<script src="a.js"></script>\n<link rel="prefetch" data-scripts-of="other.html" />\n</body></html>',
  'a.js': '(function () { (window.ran = window.ran || []).push("a"); })();',
  'b.js': '(function () { window.ran.push("b"); })()', // no semicolon at the end
  'd.js': '(function () { window.ran.push("d"); })();',
  's.js': '(function () { window.ran.push("s"); })();',
  'header.js': '(function () { if (document.currentScript) window.ran.push("header"); })();',
  'w.js': '(function () { document.write("x"); window.ran.push("w"); })();',
  'after.js': '(function () { window.ran.push("after"); })();',
  'top.js': 'const kept = 1;\n(function () { window.ran.push("top"); })();',
  'c.js': '(function () { window.ran.push("c"); })();',
  'boom.js': '(function () { window.ran.push("boom"); throw new Error("boom"); })();',
  'e.js': '(function () { window.ran.push("e"); })();',
};

test('scripts named one after another are sent as one file, in the same order; a group ends after a script that writes into the page', () => {
  const serve = site(FILES);
  const html = serve.page('/page.html');
  const srcs = [...html.matchAll(/<script src="([^"?]+)[^"]*"([^>]*)>/g)].map((m) => m[1] + m[2]);
  // a+b joined; d (defer) and s (data-early) as they were; header alone (it reads currentScript); w alone (document.write); after alone
  // (the link after it ends the run); top alone (a name at its top level); c+boom+e joined.
  assert.strictEqual(srcs.length, 8, srcs.join(' '));
  assert.match(srcs[0], /^b-[\w-]{10}\.js$/);
  assert.deepStrictEqual(srcs.slice(1, 7), ['d.js defer', 's.js data-early="x"', 'header.js', 'w.js', 'after.js', 'top.js']);
  assert.match(srcs[7], /^b-[\w-]{10}\.js$/);
  assert.ok(html.indexOf('after.js') < html.indexOf('x.css') && html.indexOf('x.css') < html.indexOf('top.js'), 'nothing moves across a style sheet');
  assert.ok(!serve.page('/plain.html').includes('b-'), 'a page without the menu (login, booking) is sent as it is');
});

test('a joined file is kept for a year, runs every file in order, and an error in one does not stop the next', async () => {
  const serve = site(FILES);
  const html = serve.page('/page.html');
  const joined = [...html.matchAll(/<script src="(b-[\w-]+\.js)\?v=([\w-]+)"/g)];
  assert.strictEqual(joined.length, 2);
  const ran = [];
  const thrown = [];
  const sandbox = { window: { ran }, document: {}, setTimeout: (fn) => { try { fn(); } catch (e) { thrown.push(e.message); } } };
  sandbox.window.ran = ran;
  vm.createContext(sandbox);
  sandbox.window = sandbox; sandbox.ran = ran;
  for (const [, name, v] of joined) {
    const r = await get(serve, '/' + name + '?v=' + v);
    assert.strictEqual(r.status, 200);
    assert.match(String(r.headers['Content-Type']), /javascript/);
    assert.match(String(r.headers['Cache-Control']), /max-age=31536000, immutable/);
    vm.runInContext(r.body, sandbox);
  }
  assert.deepStrictEqual(ran, ['a', 'b', 'c', 'boom', 'e']);
  assert.deepStrictEqual(thrown, ['boom'], 'the error is still reported');
  assert.strictEqual((await get(serve, '/b-nothing.js')).status, 404);
});

test('a prefetch of another page\'s scripts names them as that page loads them, less what this page loads itself', () => {
  const serve = site(FILES);
  const pre = serve.page('/pre.html');
  const other = serve.page('/other.html');
  const otherJoined = /<script src="(b-[^"]+)"/.exec(other)[1];
  assert.ok(pre.includes(`<link rel="prefetch" href="${otherJoined}" as="script" />`), pre);
  assert.ok(!/rel="prefetch" href="header\.js/.test(pre), 'header.js is loaded by this page already');
  assert.ok(!pre.includes('data-scripts-of'));
});

test('the real pages: All Students and Today load their scripts in a few files; the card prefetch names the card\'s files', () => {
  const { SHARED_FILES } = require('../shared/server-utils');
  const root = path.join(__dirname, '..', 'student-details');
  const types = {};
  for (const f of fs.readdirSync(root)) {
    if (/\.html$/.test(f)) types['/' + f] = 'text/html; charset=utf-8';
    else if (/\.js$/.test(f)) types['/' + f] = 'text/javascript; charset=utf-8';
    else if (/\.css$/.test(f)) types['/' + f] = 'text/css; charset=utf-8';
  }
  Object.keys(SHARED_FILES).forEach((k) => { delete types[k]; });
  const serve = createStaticServer(root, types);
  const count = (h) => (h.match(/<script src=/g) || []).length;
  const sheet = serve.page('/index.html');
  assert.ok(count(sheet) <= 7, `All Students names ${count(sheet)} scripts`);
  assert.ok(count(serve.page('/today.html')) <= 7, `Today names ${count(serve.page('/today.html'))} scripts`);
  const card = serve.page('/student.html');
  for (const [, src] of card.matchAll(/<script src="(b-[^"]+)"/g)) {
    assert.ok(sheet.includes(`rel="prefetch" href="${src}"`) || sheet.includes(`<script src="${src}"`), 'All Students prefetches or loads ' + src);
  }
});

test('no page preloads Inter: no page drew in it (document.fonts, every account); the login page, which does, keeps it', () => {
  const dir = path.join(__dirname, '..', 'student-details');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
    assert.ok(!fs.readFileSync(path.join(dir, f), 'utf8').includes('inter-latin.woff2'), f);
  }
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'shared', 'login.html'), 'utf8').includes('inter-latin.woff2'));
});
