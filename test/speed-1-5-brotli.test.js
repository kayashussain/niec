// Version 1.5 (speed): the server's answers are sent brotli-compressed to a browser that takes brotli (every browser over https), gzip to
// one that takes only gzip, and plain to one that takes neither. A cached answer (All Students' data, the changes since a revision) is
// compressed once per encoding, off the main thread, however many desks ask for it at once.
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const zlib = require('node:zlib');

const get = (port, p, encoding) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: p, headers: encoding ? { 'accept-encoding': encoding } : {} }, (res) => {
    const parts = []; res.on('data', (c) => parts.push(c)); res.on('end', () => resolve({ res, body: Buffer.concat(parts) }));
  }).on('error', reject);
});
const plain = (r) => {
  const enc = r.res.headers['content-encoding'];
  return JSON.parse((enc === 'br' ? zlib.brotliDecompressSync(r.body) : enc === 'gzip' ? zlib.gunzipSync(r.body) : r.body).toString());
};

test('an answer goes out in brotli, gzip or plain, as the browser takes it, and reads the same', async (t) => {
  const { send, sendJSON, compressedOnce } = require('../shared/server-utils');
  const big = { rows: Array.from({ length: 4000 }, (_, i) => ({ id: i, name: `Student ${i}`, note: 'x'.repeat(40) })) };
  const mid = { rows: Array.from({ length: 60 }, (_, i) => ({ id: i, name: `Student ${i}` })) };
  const cached = { json: JSON.stringify(big) };
  const server = http.createServer(async (req, res) => {
    if (req.url === '/big') return sendJSON(res, 200, big);
    if (req.url === '/mid') return sendJSON(res, 200, mid);
    if (req.url === '/tiny') return sendJSON(res, 200, { ok: true });
    if (req.url === '/cached') return send(res, 200, cached.json, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, await compressedOnce(cached, req));
    return send(res, 404, 'Not found');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const port = server.address().port;
  for (const p of ['/big', '/mid', '/cached']) {
    const br = await get(port, p, 'gzip, deflate, br');
    assert.strictEqual(br.res.headers['content-encoding'], 'br', `${p}: brotli for a browser that takes it`);
    assert.strictEqual(br.res.headers.vary, 'Accept-Encoding');
    const gz = await get(port, p, 'gzip, deflate');
    assert.strictEqual(gz.res.headers['content-encoding'], 'gzip', `${p}: gzip for one that takes only gzip`);
    const none = await get(port, p, '');
    assert.strictEqual(none.res.headers['content-encoding'], undefined, `${p}: plain for one that takes neither`);
    const refused = await get(port, p, 'br;q=0, gzip');
    assert.strictEqual(refused.res.headers['content-encoding'], 'gzip', `${p}: an encoding refused with q=0 is not used`);
    assert.deepStrictEqual(plain(br), plain(none));
    assert.deepStrictEqual(plain(gz), plain(none));
    assert.ok(br.body.length < gz.body.length, `${p}: brotli is the smaller`);
  }
  assert.strictEqual((await get(port, '/tiny', 'br')).res.headers['content-encoding'], undefined, 'a tiny answer is sent as it is');
  // The cached answer: compressed once per encoding, and the same bytes for every request.
  const a = await get(port, '/cached', 'br');
  const b = await get(port, '/cached', 'br');
  assert.ok(Buffer.isBuffer(cached.br) && Buffer.isBuffer(cached.gz), 'both encodings kept once made');
  assert.ok(a.body.equals(b.body) && a.body.equals(cached.br));
  // Ten desks at once: one compressing.
  const entry = { json: JSON.stringify(big) };
  const req = { headers: { 'accept-encoding': 'br' } };
  const all = await Promise.all(Array.from({ length: 10 }, () => compressedOnce(entry, req)));
  assert.ok(all.every((x) => x.br === all[0].br), 'every desk gets the one copy');
});

test('the server sends All Students and its changes through compressedOnce, never compressing on the main thread', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'student-details', 'server.js'), 'utf8');
  assert.ok(src.includes('if (patch) return send(res, 200, patch.json, JSON_HEADERS, await compressedOnce(patch, req));'));
  assert.ok(src.includes('return send(res, 200, full.json, JSON_HEADERS, await compressedOnce(full, req));'));
  assert.ok(!/zlib\.gzipSync\(json\)/.test(src), 'a patch is no longer gzipped on the main thread');
});
