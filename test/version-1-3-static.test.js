// Browser files: read once at the start, stylesheets sent without comments, brotli or gzip by what the browser takes, the right ETag.
const test = require('node:test');
const { tempDir } = require('./helpers/temp-dir');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const { createStaticServer, stripCssComments, acceptsEncoding, etagMatches, SHARED_FILES } = require('../shared/server-utils');

const root = path.join(__dirname, '..');

// A stylesheet as a browser's tokenizer sees it, simplified: strings and unquoted url(...) whole, comments dropped (they still end a
// word), every run of spaces one space, words, and single marks.
function tokens(css) {
  const out = [];
  const push = (t) => { if (t === ' ' && (out.length === 0 || out[out.length - 1] === ' ')) return; out.push(t); };
  let i = 0;
  while (i < css.length) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') { const e = css.indexOf('*/', i + 2); i = e < 0 ? css.length : e + 2; out.push('\u0000'); continue; }
    if (/\s/.test(c)) { while (i < css.length && /\s/.test(css[i])) i += 1; push(' '); continue; }
    if (c === '"' || c === "'") { let j = i + 1; while (j < css.length && css[j] !== c && css[j] !== '\n') j += css[j] === '\\' ? 2 : 1; push(css.slice(i, j + 1)); i = j + 1; continue; }
    const url = /^url\(\s*(?!["'])/i.exec(css.slice(i, i + 40));
    if (url && !/[\w-]/.test(css[i - 1] || '')) { let j = i + url[0].length; while (j < css.length && css[j] !== ')') j += css[j] === '\\' ? 2 : 1; push(css.slice(i, j + 1)); i = j + 1; continue; }
    const word = /^(?:[\w\-\u0080-\uffff]|\\.)+/.exec(css.slice(i, i + 200));
    if (word) { push(word[0]); i += word[0].length; continue; }
    push(c); i += 1;
  }
  // A dropped comment ends a word but is no token itself; a space next to one is the same space.
  const clean = [];
  out.forEach((t) => { if (t === '\u0000') return; if (t === ' ' && clean[clean.length - 1] === ' ') return; clean.push(t); });
  while (clean[0] === ' ') clean.shift();
  while (clean[clean.length - 1] === ' ') clean.pop();
  return clean;
}

// Every stylesheet the server sends: student-details' own and shared/'s.
function servedStylesheets() {
  const server = fs.readFileSync(path.join(root, 'student-details', 'server.js'), 'utf8');
  const own = [...server.matchAll(/'\/([\w.-]+\.css)': 'text\/css/g)].map((m) => path.join(root, 'student-details', m[1]));
  const shared = Object.keys(SHARED_FILES).filter((p) => p.endsWith('.css')).map((p) => path.join(root, 'shared', p.slice(1)));
  return [...own, ...shared];
}

test('stripping comments keeps every served stylesheet\'s rules exactly', () => {
  const files = servedStylesheets();
  assert.ok(files.length >= 10 && files.some((f) => f.endsWith('theme.css')), 'the served stylesheets are found');
  for (const file of files) {
    const css = fs.readFileSync(file, 'utf8');
    const out = stripCssComments(css);
    assert.ok(!/\/\*/.test(out.replace(/(["'])(?:\\.|(?!\1)[^\\\n])*\1/g, '').replace(/url\([^)]*\)/gi, '')), `${path.basename(file)}: no comment is left`);
    assert.deepStrictEqual(tokens(out), tokens(css), `${path.basename(file)}: the same tokens in the same order`);
  }
  const theme = fs.readFileSync(path.join(root, 'shared', 'theme.css'), 'utf8');
  assert.ok(stripCssComments(theme).length < theme.length * 0.8, 'theme.css is sent at least a fifth smaller');
});

test('"/*" inside a string or a url() is not a comment', () => {
  const css = 'a::after { content: "/* not a comment */"; }\n/* gone */\nb { background: url(data:image/svg+xml,a/*b*/c) }\nc{x:\'/*\'}/* gone too */d{y:url( "/*x*/" )}';
  const out = stripCssComments(css);
  assert.strictEqual(out, 'a::after { content: "/* not a comment */"; }\nb { background: url(data:image/svg+xml,a/*b*/c) }\nc{x:\'/*\'}d{y:url( "/*x*/" )}');
  assert.strictEqual(stripCssComments('a/**/b{}'), 'a b{}', 'two words are never joined');
  assert.strictEqual(stripCssComments('/* only */'), '');
  assert.deepStrictEqual(tokens(stripCssComments(css)), tokens(css));
});

test('which encoding a browser takes', () => {
  const req = (v) => ({ headers: { 'accept-encoding': v } });
  assert.ok(acceptsEncoding(req('gzip, deflate, br'), 'br'));
  assert.ok(acceptsEncoding(req('gzip, deflate, br'), 'gzip'));
  assert.ok(!acceptsEncoding(req('gzip, br;q=0'), 'br'));
  assert.ok(acceptsEncoding(req('br;q=0.5'), 'br'));
  assert.ok(!acceptsEncoding(req('identity'), 'gzip'));
  assert.ok(!acceptsEncoding({ headers: {} }, 'gzip'));
  assert.ok(etagMatches('"abc.gz"', 'abc') && etagMatches('W/"abc.br"', 'abc') && etagMatches('"x", "abc"', 'abc') && !etagMatches('"abd"', 'abc'));
});

test('files are read at the start, sent as brotli or gzip, and asked again with their ETag are "not changed"', async (t) => {
  const dir = tempDir('niec-static-');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const script = 'console.log("hello");\n'.repeat(200);
  fs.writeFileSync(path.join(dir, 'a.js'), script);
  fs.writeFileSync(path.join(dir, 's.css'), '/* a note */\nbody { color: red; }\n'.repeat(100));
  fs.writeFileSync(path.join(dir, 'index.html'), '<html><head><script src="a.js"></script></head><body></body></html>');
  const serve = createStaticServer(dir, { '/a.js': 'text/javascript; charset=utf-8', '/s.css': 'text/css; charset=utf-8', '/index.html': 'text/html; charset=utf-8', '/gone.js': 'text/javascript' });
  // A later upload: the running server keeps handing out what it started with.
  fs.writeFileSync(path.join(dir, 'a.js'), 'console.log("new");');
  fs.writeFileSync(path.join(dir, 'gone.js'), 'console.log("late");');
  const server = http.createServer(serve);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const { port } = server.address();
  const get = (p, headers = {}) => new Promise((resolve, reject) => http.get({ port, host: '127.0.0.1', path: p, headers }, (r) => { const c = []; r.on('data', (x) => c.push(x)); r.on('end', () => resolve({ r, body: Buffer.concat(c) })); }).on('error', reject));

  const plain = await get('/a.js');
  assert.strictEqual(plain.body.toString(), script, 'the file as it was at the start');
  assert.ok(!plain.r.headers['content-encoding']);
  assert.strictEqual((await get('/gone.js')).r.statusCode, 404, 'a file missing at the start stays missing');

  const gz = await get('/a.js', { 'accept-encoding': 'gzip' });
  assert.strictEqual(gz.r.headers['content-encoding'], 'gzip');
  assert.strictEqual(zlib.gunzipSync(gz.body).toString(), script);
  assert.strictEqual(gz.r.headers.vary, 'Accept-Encoding');
  assert.notStrictEqual(gz.r.headers.etag, plain.r.headers.etag, 'each encoding has its own ETag');

  // Brotli is made in the background: gzip until it is ready.
  let br;
  for (let i = 0; i < 100; i += 1) { br = await get('/a.js', { 'accept-encoding': 'gzip, deflate, br' }); if (br.r.headers['content-encoding'] === 'br') break; await new Promise((r) => setTimeout(r, 50)); }
  assert.strictEqual(br.r.headers['content-encoding'], 'br');
  assert.strictEqual(zlib.brotliDecompressSync(br.body).toString(), script);
  assert.ok(br.body.length <= gz.body.length);
  assert.strictEqual((await get('/a.js', { 'accept-encoding': 'gzip, br;q=0' })).r.headers['content-encoding'], 'gzip');

  for (const tag of [plain.r.headers.etag, gz.r.headers.etag, br.r.headers.etag, 'W/' + gz.r.headers.etag]) {
    const again = await get('/a.js', { 'accept-encoding': 'gzip, br', 'if-none-match': tag });
    assert.strictEqual(again.r.statusCode, 304, `revalidated with ${tag}`);
    assert.strictEqual(again.body.length, 0);
    assert.strictEqual(again.r.headers.etag, br.r.headers.etag);
  }
  assert.strictEqual((await get('/a.js', { 'if-none-match': '"something-else"' })).r.statusCode, 200);

  const css = await get('/s.css');
  assert.ok(!css.body.toString().includes('a note') && css.body.toString().includes('body { color: red; }'), 'the stylesheet is sent without its comments');
  const page = await get('/');
  assert.match(page.body.toString(), /src="a\.js\?v=[\w-]{10}"/, 'the page names the script by its fingerprint');
});

test('serving a file reads nothing from the disk', () => {
  const src = fs.readFileSync(path.join(root, 'shared', 'server-utils.js'), 'utf8');
  const body = src.slice(src.indexOf('return function serveStatic'), src.indexOf('// Reads a JSON request body'));
  assert.ok(!/readFileSync|load\(/.test(body), 'serveStatic only looks in memory');
});
