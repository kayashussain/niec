// The pictures of Universities for every team (11 Dec 2026). On live a branch missed 11 of 194 pictures (404 from api/media?k=...):
// every one was a cover over 3 MB that the server read but did not keep ("too large to keep"), so Admin's browser was sent to the
// partner's address and a branch, which gets the server's copy by key only (security review 9), got nothing. And the list was slow for
// everyone (about 3 pictures a second): each card drew the whole 1 to 4 MB picture in a 120 px band, and Chrome's own lazy loading
// asked for 98 of them at once. No real site is reached here: the answers are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { createMediaCache } = require('../student-details/media-cache');
const { tempDir } = require('./helpers/temp-dir');

const keyOf = (u) => crypto.createHash('sha1').update(u).digest('hex').slice(0, 32);
// A real PNG of the given size filled with noise, so it is as large as a photo (it hardly compresses).
function png(w, h) {
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 0;
  const raw = crypto.randomBytes((w + 1) * h); for (let y = 0; y < h; y += 1) raw[y * (w + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 0 })), chunk('IEND', Buffer.alloc(0))]);
}
const PUBLIC = async () => [{ address: '93.184.216.34', family: 4 }];
const answer = async (m, url) => {
  const out = { status: 0, headers: {}, body: null };
  await m.serve({ url }, { writeHead: (s, h) => { out.status = s; out.headers = h || {}; }, end: (b) => { out.body = b; } });
  return out;
};
const picture = (body, type = 'image/png') => new Response(body, { status: 200, headers: { 'content-type': type } });

test('a picture over 3 MB is kept and served by key (the 404s a branch saw on live), and an old "too large to keep" note is asked again', async (t) => {
  const dir = tempDir('sr360-pictures-', t);
  const PIC = 'https://photos.applyboard.com/school_photos/000/014/184/photos/original/College-city.png?1659724043';
  const big = png(1800, 1800); // about 3.2 MB, as Apply Board's covers
  assert.ok(big.length > 3 * 1024 * 1024);
  fs.mkdirSync(path.join(dir, 'media-cache'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'media-cache', `${keyOf(PIC)}.fail`), 'too large to keep'); // as 29 notes on live, 11 Dec 2026
  let calls = 0;
  const m = createMediaCache({ dir, allowed: () => new Set([PIC]), fetchImpl: async () => { calls += 1; return picture(big); }, lookup: PUBLIC, convertBin: '' });
  const r = await answer(m, `/api/media?k=${keyOf(PIC)}`);
  assert.strictEqual(r.status, 200, 'served by key');
  assert.strictEqual(r.body.length, big.length);
  assert.ok(!r.headers.Location, 'never sent on to the partner portal');
  assert.ok(fs.existsSync(path.join(dir, 'media-cache', keyOf(PIC))), 'kept');
  assert.ok(!fs.existsSync(path.join(dir, 'media-cache', `${keyOf(PIC)}.fail`)), 'the old note is gone');
  await answer(m, `/api/media?k=${keyOf(PIC)}`);
  assert.strictEqual(calls, 1, 'read once, then from the kept copy');
});

test('a key whose source redirects is followed (each address checked) and served by key; the browser is never redirected', async (t) => {
  const dir = tempDir('sr360-pictures-', t);
  const PIC = 'https://app.adventus.io/logos/uni.png';
  const asked = [];
  const answers = {
    [PIC]: () => new Response(null, { status: 301, headers: { location: '/cdn/uni-v2.png' } }),
    'https://app.adventus.io/cdn/uni-v2.png': () => new Response(null, { status: 302, headers: { location: 'https://cdn.example.net/x/uni.png' } }),
    'https://cdn.example.net/x/uni.png': () => picture(png(300, 200)),
  };
  const m = createMediaCache({ dir, allowed: () => new Set([PIC]), fetchImpl: async (u, o) => { asked.push(u); assert.strictEqual(o.redirect, 'manual'); return answers[u](); }, lookup: PUBLIC, convertBin: '' });
  const r = await answer(m, `/api/media?k=${keyOf(PIC)}`);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.headers['Content-Type'], 'image/png');
  assert.ok(!r.headers.Location);
  assert.deepStrictEqual(asked, [PIC, 'https://app.adventus.io/cdn/uni-v2.png', 'https://cdn.example.net/x/uni.png']);
  // A redirect into our own network is still refused (media-cache.test.js), and an endless one stops.
  const LOOP = 'https://loop.example.org/a.png';
  const m2 = createMediaCache({ dir: tempDir('sr360-pictures-', t), allowed: () => new Set([LOOP]), fetchImpl: async () => new Response(null, { status: 302, headers: { location: LOOP } }), lookup: PUBLIC, convertBin: '' });
  assert.strictEqual((await answer(m2, `/api/media?k=${keyOf(LOOP)}`)).status, 404);
});

test('a failed fetch (a dropped line, a timeout, a busy site) is tried once more; a refusal is not', async (t) => {
  const PIC = 'https://photos.applyboard.com/a.png';
  const tries = (first) => {
    let n = 0;
    return { fetchImpl: async () => { n += 1; if (n === 1) return first(); return picture(png(400, 300)); }, count: () => n };
  };
  for (const [what, first] of [
    ['dropped line', () => { throw new TypeError('fetch failed'); }],
    ['busy', () => new Response('slow down', { status: 429, headers: { 'content-type': 'text/plain' } })],
    ['server error', () => new Response('oops', { status: 503, headers: { 'content-type': 'text/html' } })],
  ]) {
    const f = tries(first);
    const m = createMediaCache({ dir: tempDir('sr360-pictures-', t), allowed: () => new Set([PIC]), fetchImpl: f.fetchImpl, lookup: PUBLIC, convertBin: '' });
    const r = await answer(m, `/api/media?k=${keyOf(PIC)}`);
    assert.strictEqual(r.status, 200, `${what}: the second try is served`);
    assert.strictEqual(f.count(), 2, `${what}: tried twice`);
  }
  const f = tries(() => new Response('gone', { status: 404, headers: { 'content-type': 'text/html' } }));
  const m = createMediaCache({ dir: tempDir('sr360-pictures-', t), allowed: () => new Set([PIC]), fetchImpl: f.fetchImpl, lookup: PUBLIC, convertBin: '' });
  assert.strictEqual((await answer(m, `/api/media?k=${keyOf(PIC)}`)).status, 404);
  assert.strictEqual(f.count(), 1, 'a picture that is not there is not asked twice');
});

test('at most 6 sites are asked at once, so 197 pictures do not make the partner answer "busy"', async (t) => {
  const urls = Array.from({ length: 20 }, (_, i) => `https://photos.applyboard.com/p${i}.png`);
  let now = 0; let most = 0;
  const body = png(200, 150);
  const fetchImpl = async () => { now += 1; most = Math.max(most, now); await new Promise((r) => setTimeout(r, 15)); now -= 1; return picture(body); };
  const m = createMediaCache({ dir: tempDir('sr360-pictures-', t), allowed: () => new Set(urls), fetchImpl, lookup: PUBLIC, convertBin: '' });
  const got = await Promise.all(urls.map((u) => m.get(u)));
  assert.ok(got.every(Boolean), 'every picture arrives');
  assert.ok(most <= 6 && most >= 2, `asked at once: ${most}`);
});

test('a picture by key is cached by the browser for 30 days (immutable); a missing one is never cached', async (t) => {
  const PIC = 'https://photos.applyboard.com/c.png';
  const m = createMediaCache({ dir: tempDir('sr360-pictures-', t), allowed: () => new Set([PIC]), fetchImpl: async () => picture(png(400, 300)), lookup: PUBLIC, convertBin: '' });
  for (const url of [`/api/media?k=${keyOf(PIC)}`, `/api/media?k=${keyOf(PIC)}&w=640`, `/api/media?u=${encodeURIComponent(PIC)}&w=128`]) {
    const r = await answer(m, url);
    assert.strictEqual(r.status, 200, url);
    assert.match(r.headers['Cache-Control'], /max-age=2592000/);
    assert.match(r.headers['Cache-Control'], /immutable/);
    assert.strictEqual(r.headers['X-Content-Type-Options'], 'nosniff');
  }
  assert.strictEqual((await answer(m, `/api/media?k=${'0'.repeat(32)}`)).headers['Cache-Control'], 'no-store');
});

let hasConvert = false;
try { execFileSync('convert', ['-version'], { stdio: 'ignore' }); hasConvert = true; } catch (e) { /* no ImageMagick here */ }

test('the list gets a small copy (&w=640 a cover, &w=128 a logo), kept beside the picture; without ImageMagick the original is sent', async (t) => {
  const PIC = 'https://photos.applyboard.com/cover.png';
  const body = png(1600, 1000);
  const plain = createMediaCache({ dir: tempDir('sr360-pictures-', t), allowed: () => new Set([PIC]), fetchImpl: async () => picture(body), lookup: PUBLIC, convertBin: '' });
  const r0 = await answer(plain, `/api/media?k=${keyOf(PIC)}&w=640`);
  assert.deepStrictEqual([r0.status, r0.body.length], [200, body.length], 'no ImageMagick: the whole picture');
  if (!hasConvert) { t.diagnostic('ImageMagick is not installed here: the small copy itself is not tried'); return; }
  const dir = tempDir('sr360-pictures-', t);
  const m = createMediaCache({ dir, allowed: () => new Set([PIC]), fetchImpl: async () => picture(body), lookup: PUBLIC });
  const r = await answer(m, `/api/media?k=${keyOf(PIC)}&w=640`);
  assert.strictEqual(r.status, 200);
  assert.ok(r.body.length < body.length / 4, `small: ${r.body.length} of ${body.length} bytes`);
  assert.ok(/^image\/(webp|png)$/.test(r.headers['Content-Type']));
  const folder = path.join(dir, 'media-cache');
  assert.ok(fs.existsSync(path.join(folder, `${keyOf(PIC)}.w640`)), 'kept');
  const again = await answer(m, `/api/media?k=${keyOf(PIC)}&w=640`);
  assert.strictEqual(again.body.length, r.body.length, 'served from the kept copy');
  const full = await answer(m, `/api/media?k=${keyOf(PIC)}`);
  assert.strictEqual(full.body.length, body.length, 'the university page still gets the whole picture');
  const odd = await answer(m, `/api/media?k=${keyOf(PIC)}&w=5000`);
  assert.strictEqual(odd.body.length, body.length, 'only the two list sizes are made');
  assert.strictEqual(m.prune(), 0, 'the small copy is kept while its picture is on a page');
  assert.ok(fs.existsSync(path.join(folder, `${keyOf(PIC)}.w640.json`)));
});

test('Universities asks for the small copies, and only for the cards on or near the screen', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'universities-page.js'), 'utf8');
  assert.match(src, /later\(img, small\(u\.cover, 640\)\)/, 'a cover asks for the 640 px copy');
  assert.match(src, /later\(i, small\(u\.logo, 128\)\)/, 'a logo asks for the 128 px copy');
  assert.match(src, /img\.loading = 'lazy'; img\.decoding = 'async';/, 'lazy and decoded off the main thread');
  assert.match(src, /new IntersectionObserver\(/, 'asked when the card comes near the screen');
  assert.match(src, /rootMargin: '600px 0px'/);
  assert.ok(!/\.src = media\(u\.(cover|logo)\)/.test(src), 'no list picture asks for the whole picture at once');
});
