// The portal under a folder of a domain (NIEC_BASE_PATH=/niec): addresses move under the folder; with the setting empty nothing changes.
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { wrap, normalize, rewriteText, moveLocation, isAddress } = require('../student-details/base-path');

test('normalize', () => {
  assert.strictEqual(normalize(''), '');
  assert.strictEqual(normalize('/'), '');
  assert.strictEqual(normalize('niec'), '/niec');
  assert.strictEqual(normalize('\\niec\\'), '/niec');
});

test('rewrite moves root addresses, leaves the rest', () => {
  const out = rewriteText("fetch('/api/x'); a = x || '/'; s.split('/'); u = '//cdn.example'; b = '/niec/api/y'; css = url(/f.woff2)", '/niec', 'js');
  assert.ok(out.includes("'/niec/api/x'") && out.includes("|| '/niec/'") && out.includes("split('/')") && out.includes("'//cdn.example'"));
  assert.ok(out.includes("'/niec/api/y'") && !out.includes('/niec/niec') && out.includes('url(/niec/f.woff2)'));
});

test('redirects and next move under the folder', () => {
  assert.strictEqual(moveLocation('/login?next=%2Fstudents', '/niec'), '/niec/login?next=%2Fniec%2Fstudents');
  assert.strictEqual(moveLocation('/today', '/niec'), '/niec/today');
});

test('empty setting returns the handler itself', () => {
  const h = () => {};
  assert.strictEqual(wrap(h, ''), h);
});

test('a request under /niec is answered as /, and the answer is moved', async () => {
  const seen = [];
  const server = http.createServer(wrap((req, res) => {
    seen.push(req.url);
    if (req.url === '/go') { res.writeHead(302, { Location: '/today' }); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': 'sid=1; Path=/; HttpOnly' });
    res.end('<html><head></head><body><a href="/students">x</a></body></html>');
  }, '/niec'));
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const get = (p) => new Promise((resolve) => http.get({ port, path: p }, (r) => { let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => resolve({ r, b })); }));
  const page = await get('/niec/');
  assert.deepStrictEqual(seen, ['/']);
  assert.ok(page.b.includes('href="/niec/students"') && /<head[^>]*><script>\(function\(\)\{var B="\/niec"/.test(page.b), 'the safety net is written into the page (speed: no trip of its own)');
  assert.ok(!page.b.includes('__base-path.js'));
  assert.ok(/Path=\/niec\//.test(page.r.headers['set-cookie'][0]));
  assert.strictEqual(page.r.headers['content-length'], String(Buffer.byteLength(page.b)));
  const go = await get('/niec/go');
  assert.strictEqual(go.r.headers.location, '/niec/today');
  const patch = await get('/niec/__base-path.js');
  assert.ok(patch.b.includes('"/niec"'));
  server.close();
});

// Every file a browser loads, as it is on disk.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
function browserFiles() {
  const server = fs.readFileSync(path.join(root, 'student-details', 'server.js'), 'utf8').replace(/\r\n/g, '\n');
  const { SHARED_FILES } = require('../shared/server-utils');
  const from = server.indexOf('const STATIC_FILES = {');
  const mine = [...server.slice(from, server.indexOf('};', from)).matchAll(/^\s*'\/([^']+)'\s*:/gm)].map((m) => 'student-details/' + m[1]);
  return [...mine, ...Object.keys(SHARED_FILES).map((k) => 'shared' + k), 'shared/login.html', 'counselor-incentive/index.html', 'counselor-incentive/unlock.html']
    // vendor/: libraries kept as they came, sent unchanged under the folder (base-path.js), so not looked at here.
    .filter((f) => /\.(js|html|css)$/.test(f) && !f.startsWith('student-details/vendor/') && fs.existsSync(path.join(root, f))).map((f) => [f, fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n')]);
}
const scripts = (f, text) => (f.endsWith('.js') ? [text] : f.endsWith('.html') ? [...text.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]) : []);

test('every browser script still loads after its addresses are moved', () => {
  const files = browserFiles();
  assert.ok(files.length > 60, 'found the browser files');
  for (const [f, text] of files) {
    // A page also gets the safety net written in at the top of its head (speed, 6 Dec 2026): checked on its own, then set aside.
    let moved = scripts(f, rewriteText(text, '/niec', f.split('.').pop()));
    if (f.endsWith('.html')) { assert.ok(moved[0].startsWith('(function(){var B="/niec"'), f + ': the safety net first'); new vm.Script(moved[0]); moved = moved.slice(1); }
    const before = scripts(f, text);
    assert.strictEqual(moved.length, before.length, f);
    before.forEach((code, i) => {
      try { new vm.Script(code); } catch (e) { return; } // not a plain script (nothing the move could break)
      assert.doesNotThrow(() => new vm.Script(moved[i]), f + ' after the move');
    });
  }
});

// The booking page's files did not load on the live site (26 Nov 2026): its <base> tag was written in a form the move did not
// know, so book.css and book-page.js were asked for outside the folder.
test('every page with a base address has it moved under the folder', () => {
  const based = browserFiles().filter(([f, text]) => f.endsWith('.html') && /<base\b/i.test(text));
  assert.ok(based.some(([f]) => f === 'student-details/book.html'), 'the booking page is checked');
  for (const [f, text] of based) assert.ok(rewriteText(text, '/niec', 'html').includes('<base href="/niec/">'), f);
});

test('the booking link shown in Setup includes the folder', () => {
  const [, text] = browserFiles().find(([f]) => f === 'student-details/bookings-page.js');
  assert.ok(rewriteText(text, '/niec', 'js').includes('`${location.origin}/niec/book/`'));
  assert.ok(!text.includes('${location.host}/'), 'an address made from location.host is not moved');
});

test('text that is not an address is never changed', () => {
  const kept = ['s.replace(/"/g, \'&quot;\')', '(/<sheet\\b[^>]*\\br:id="([^"]+)"/.exec(x))', "save('notes/' + n.id + '/delete')",
    "y + '/data'", "x + '/partners'", "const ME = '/__device';"];
  for (const k of kept) assert.strictEqual(rewriteText(k, '/niec', 'js'), k);
  const own = "const BASE = location.pathname; fetch(BASE + p); p = '/api/data'";
  assert.strictEqual(rewriteText(own, '/niec', 'js'), own);
  assert.strictEqual(rewriteText('`${location.origin}/book/${slug}`', '/niec', 'js'), '`${location.origin}/niec/book/${slug}`');
  assert.strictEqual(rewriteText("location.origin + '/today'", '/niec', 'js'), "location.origin + '/niec/today'");
});

test('every address in the browser files is one the move knows', () => {
  // Starts that are not addresses: ends joined onto an address, a pattern, and a name kept inside the phone.
  const notAddresses = new Set(['data', 'delete', 'facts', 'g', '.exec', '__sr360-device']);
  const unknown = new Set();
  for (const [f, text] of browserFiles()) {
    for (const m of text.matchAll(/(["'`])\/(?=[A-Za-z_.-])/g)) {
      const rest = text.slice(m.index + 2, m.index + 82);
      const first = /^[A-Za-z0-9_.-]*/.exec(rest)[0];
      if (!isAddress(rest) && !notAddresses.has(first)) unknown.add(f + ': /' + first);
    }
  }
  assert.deepStrictEqual([...unknown], [], 'add a new page to ROUTES in student-details/base-path.js');
});

// Under the folder a browser file used to be un-gzipped, moved and sent raw on every request, without an ETag (app.js went out as
// 179 KB instead of about 40 KB, and was fetched whole on every reload). It is moved, compressed and tagged once per version now.
test('under the folder browser files are sent compressed, with an ETag, and "not changed" works', async (t) => {
  const zlib = require('zlib');
  const { createStaticServer } = require('../shared/server-utils');
  const sd = path.join(root, 'student-details');
  const serve = createStaticServer(sd, { '/app.js': 'text/javascript; charset=utf-8', '/index.html': 'text/html; charset=utf-8', '/style.css': 'text/css; charset=utf-8' });
  const serveLogin = createStaticServer(path.join(root, 'shared'), { '/login.html': 'text/html; charset=utf-8' });
  const server = http.createServer(wrap((req, res) => {
    if (req.url === '/made') { // a page made per request (no ETag): moved, and still compressed the way it came
      res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip' });
      return res.end(zlib.gzipSync('<html><head></head><body><a href="/students">x</a>' + ' '.repeat(2000) + '</body></html>'));
    }
    if (req.url === '/login') { req.url = '/login.html'; return serveLogin(req, res); }
    return serve(req, res);
  }, '/niec'));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const { port } = server.address();
  const get = (p, headers = {}) => new Promise((resolve, reject) => http.get({ port, host: '127.0.0.1', path: p, headers }, (r) => { const c = []; r.on('data', (x) => c.push(x)); r.on('end', () => resolve({ r, body: Buffer.concat(c) })); }).on('error', reject));
  const want = rewriteText(fs.readFileSync(path.join(sd, 'app.js'), 'utf8'), '/niec', 'js');

  const plain = await get('/niec/app.js');
  assert.strictEqual(plain.body.toString(), want, 'the addresses are moved');
  assert.ok(plain.r.headers.etag, 'an ETag is sent');
  const gz = await get('/niec/app.js', { 'accept-encoding': 'gzip' });
  assert.strictEqual(gz.r.headers['content-encoding'], 'gzip');
  assert.strictEqual(zlib.gunzipSync(gz.body).toString(), want);
  assert.strictEqual(gz.r.headers['content-length'], String(gz.body.length));
  assert.ok(gz.body.length < want.length / 3, 'sent compressed');
  assert.strictEqual(gz.r.headers.vary, 'Accept-Encoding');
  let br;
  // The brotli copy is made in the background, one file at a time at the best (slowest) quality: waited for until it is there, up to
  // two minutes on a busy machine (5 s, then 20 s counted in tries, were sometimes too short with several suites running at once).
  for (const end = Date.now() + 120000; ;) {
    br = await get('/niec/app.js', { 'accept-encoding': 'gzip, br' });
    if (br.r.headers['content-encoding'] === 'br' || Date.now() > end) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.strictEqual(br.r.headers['content-encoding'], 'br');
  assert.strictEqual(zlib.brotliDecompressSync(br.body).toString(), want);

  for (const tag of [plain.r.headers.etag, gz.r.headers.etag, br.r.headers.etag]) {
    const again = await get('/niec/app.js', { 'accept-encoding': 'gzip, br', 'if-none-match': tag });
    assert.strictEqual(again.r.statusCode, 304, 'not changed: ' + tag);
    assert.strictEqual(again.body.length, 0);
    assert.strictEqual(again.r.headers.etag, br.r.headers.etag);
  }
  // The file's own ETag at the domain's root names a copy without the move: never "not changed" here.
  const rootTag = '"' + plain.r.headers.etag.slice(1, -1).split('.')[0] + '.gz"';
  assert.strictEqual((await get('/niec/app.js', { 'accept-encoding': 'gzip', 'if-none-match': rootTag })).r.statusCode, 200);

  const css = await get('/niec/style.css', { 'accept-encoding': 'gzip' });
  assert.strictEqual(css.r.headers['content-encoding'], 'gzip');
  assert.ok(!zlib.gunzipSync(css.body).toString().includes('/*'), 'a stylesheet still goes without comments');

  const page = await get('/niec/', { 'accept-encoding': 'gzip' });
  const html = zlib.gunzipSync(page.body).toString();
  assert.ok(html.includes('<script>(function(){var B="/niec"'), 'the page is moved');
  const mark = page.r.headers.etag.slice(1, -1).split('.').pop();
  assert.match(html, new RegExp(`src="app\\.js\\?v=[\\w-]{10}\\.${mark}"`), 'the fingerprint of each file names the move too');
  // The login page's own scripts are moved too, so the policy allows them by their new hashes (asked twice: made, then kept).
  for (let i = 0; i < 2; i += 1) {
    const login = await get('/niec/login', { 'accept-encoding': 'gzip' });
    const inline = [...zlib.gunzipSync(login.body).toString().matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].filter((m) => m[1].trim());
    assert.ok(inline.length > 0, 'the login page has scripts of its own');
    for (const m of inline) assert.ok(login.r.headers['content-security-policy'].includes(require('crypto').createHash('sha256').update(m[1].replace(/\r\n?/g, '\n')).digest('base64')), 'each inline script is allowed');
  }

  const made = await get('/niec/made', { 'accept-encoding': 'gzip' });
  assert.strictEqual(made.r.headers['content-encoding'], 'gzip');
  assert.ok(zlib.gunzipSync(made.body).toString().includes('href="/niec/students"'));
});

test('under the folder a page saved with Windows line ends still has its scripts allowed', async (t) => {
  const page = '<!doctype html>\r\n<script>\r\n  fetch("/api/login/state");\r\n</script>\r\n';
  const server = http.createServer(wrap((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Security-Policy': "script-src 'self'" });
    res.end(page);
  }, '/niec'));
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  const res = await fetch(`http://127.0.0.1:${server.address().port}/niec/login`);
  const html = await res.text();
  // As the browser does it: line ends become \n, then the script is hashed.
  const code = html.replace(/\r\n?/g, '\n').match(/<script>([\s\S]*?)<\/script>/)[1];
  const hash = require('crypto').createHash('sha256').update(code).digest('base64');
  assert.ok(res.headers.get('content-security-policy').includes(hash), 'the script is allowed');
});
