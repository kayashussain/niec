// The pictures of the university pages, kept on our own server (the owner, 20 Nov 2026: no black, white or empty slides, a system
// that lasts for years). A cover picture, a gallery picture or a logo comes from a partner or a university's website; such a site
// can be slow, limit how often it answers, block other sites from showing its pictures, or remove a picture. So each picture is
// fetched once by the server, checked (a real picture of a sensible size, not a page or a tiny icon) and kept in the data folder
// (media-cache/), then served from there to every browser. A picture the server cannot fetch is left to the browser at its own
// address, and the page leaves that slide out if it fails there too; the server tries it again a day later.
//
// Only the pictures written on the university pages are fetched (never any address a browser asks for), so this is not an open
// door to the internet. The folder is a cache: deleting it only means each picture is fetched again the next time it is shown.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dns = require('dns');
const net = require('net');
const { execFile } = require('child_process');

const MAX = 8 * 1024 * 1024; // larger than any sensible web picture
// Every picture the server reads is kept, up to MAX (11 Dec 2026). Until then a picture over 3 MB was not kept and the browser was sent
// to its own address; a team that gets the server's copy by key (security review 9) cannot be sent there, so it got 404: on live all
// 29 pictures the server would not keep (photos.applyboard.com covers of 3 to 4 MB) were missing for a branch. The list shows a small
// copy of each (thumbnail below), so a big original costs only disk. An old "too large to keep" note is asked again at once.
const TRY_MS = 15000; // one try at a site, the picture's bytes included
const OUT_AT_ONCE = 6; // sites asked at the same time: 197 pictures at once made Apply Board answer 429 (busy)
// The small copies for the Universities list (thumbnails): a cover is drawn 120 px high and about 300 px wide, a logo 34 px; twice that
// for a sharp picture on a Mac. Made by ImageMagick when the server has it (`convert`); without it the original is sent as before.
const SIZES = [128, 640];
const RETRY_MS = 24 * 3600 * 1000;
const BUSY_RETRY_MS = 3600 * 1000; // a site that was busy (429, 5xx) is asked again after an hour
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'image/svg+xml': 'svg' };
// An address on our own network or this computer is never fetched (a page's picture can only be on the public internet).
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:|\[?fe80:)/i;
// Every address a name points to is checked too (a public name can point inside, and an address can be written many ways).
const BLOCK = new net.BlockList();
[['10.0.0.0', 8], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['100.64.0.0', 10], ['0.0.0.0', 8], ['224.0.0.0', 4], ['240.0.0.0', 4]].forEach(([a, n]) => BLOCK.addSubnet(a, n, 'ipv4'));
[['::1', 128], ['::', 128], ['fc00::', 7], ['fe80::', 10]].forEach(([a, n]) => BLOCK.addSubnet(a, n, 'ipv6'));
async function reachable(u, lookup) {
  let host;
  try { host = new URL(u).hostname.replace(/^\[|\]$/g, ''); } catch (e) { return false; }
  if (/^\d+$/.test(host) || /^0x/i.test(host) || /(^|\.)0x[0-9a-f]+/i.test(host)) return false; // 2130706433, 0x7f.0.0.1
  let addrs;
  try { addrs = net.isIP(host) ? [{ address: host, family: net.isIP(host) }] : await lookup(host, { all: true, verbatim: true }); } catch (e) { return false; }
  // An IPv4 address written inside IPv6 (::ffff:127.0.0.1) is checked as the IPv4 address it is.
  const plain = (a) => { const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(a.address); return m ? { address: m[1], family: 4 } : a; };
  return addrs.length > 0 && addrs.map(plain).every((a) => !BLOCK.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4'));
}
const publicHttps = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !PRIVATE.test(x.hostname) && !/\.(local|internal|lan)$/i.test(x.hostname); } catch (e) { return false; } };

// The width and height written in a picture's first bytes (PNG, JPEG, GIF, WebP), or null.
function sizeOf(buf) {
  try {
    if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (buf.length > 10 && buf.toString('ascii', 0, 3) === 'GIF') return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
    if (buf.length > 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
      const kind = buf.toString('ascii', 12, 16);
      if (kind === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
      if (kind === 'VP8L') { const b = buf.readUInt32LE(21); return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 }; }
      if (kind === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    }
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i += 1; continue; }
        const m = buf[i + 1];
        if ((m >= 0xc0 && m <= 0xc3) || (m >= 0xc5 && m <= 0xc7) || (m >= 0xc9 && m <= 0xcb) || (m >= 0xcd && m <= 0xcf)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
  } catch (e) { /* not readable: no size */ }
  return null;
}

// `allowed()`: the picture addresses on the university pages (a Set). `fetchImpl`: fetch, replaced in tests.
// `convertBin`: ImageMagick's convert for the list's small copies ('' for none).
function createMediaCache({ dir, allowed, fetchImpl = (...a) => fetch(...a), now = () => Date.now(), lookup = dns.promises.lookup, convertBin = 'convert' }) {
  const folder = path.join(dir, 'media-cache');
  const keyOf = (u) => crypto.createHash('sha1').update(u).digest('hex').slice(0, 32);
  const busy = new Map();
  // At most OUT_AT_ONCE sites are asked at the same time; the rest wait their turn.
  let out = 0; const waiting = [];
  const turn = () => (out < OUT_AT_ONCE ? (out += 1, Promise.resolve()) : new Promise((r) => waiting.push(r)));
  const done = () => { const next = waiting.shift(); if (next) next(); else out -= 1; };
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  let allowCache = { at: 0, set: new Set() };
  const isAllowed = (u) => {
    if (now() - allowCache.at > 60000) allowCache = { at: now(), set: allowed() };
    return allowCache.set.has(u);
  };
  async function fetchOne(u, key) {
    const failFile = path.join(folder, `${key}.fail`);
    try {
      const f = fs.statSync(failFile); const why = fs.readFileSync(failFile, 'utf8');
      // "too large to keep" was the old 3 MB rule, not the picture's fault: asked again at once.
      const busyFail = /^(429|5\d\d) |^timeout$|^fetch failed/.test(why);
      if (why !== 'too large to keep' && now() - f.mtimeMs < (busyFail ? BUSY_RETRY_MS : RETRY_MS)) return null;
    } catch (e) { /* never failed */ }
    const fail = (why) => { try { fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(failFile, why); } catch (e) { /* the next try asks again */ } return null; };
    // One try at the site, redirects followed by hand (each new address checked again, never to our own network). Answers
    // { res, buf } or { why } (a reason written to the .fail note), or { again } when it is worth asking once more.
    async function once() {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TRY_MS);
      try {
        let at = u; let res = null;
        for (let hop = 0; hop < 5; hop += 1) {
          if (!publicHttps(at) || !(await reachable(at, lookup))) return { why: 'not a public address' };
          res = await fetchImpl(at, { headers: { 'User-Agent': UA, Accept: 'image/avif,image/webp,image/png,image/jpeg,image/svg+xml,image/*' }, redirect: 'manual', signal: ctrl.signal });
          if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
            try { if (res.body) await res.body.cancel(); } catch (e) { /* nothing to read */ }
            at = new URL(res.headers.get('location'), at).href; res = null; continue;
          }
          break;
        }
        if (!res) return { why: 'too many redirects' };
        const type = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (res.status === 429 || res.status >= 500) return { again: true, why: `${res.status} ${type}` };
        if (!res.ok || !TYPES[type]) return { why: `${res.status} ${type}` };
        const declared = Number(res.headers.get('content-length') || 0);
        if (declared > MAX) return { why: `size ${declared}` };
        return { res, type, buf: Buffer.from(await res.arrayBuffer()) };
      } catch (e) {
        return { again: true, why: e.name === 'AbortError' ? 'timeout' : String(e.message || e) };
      } finally { clearTimeout(timer); }
    }
    await turn();
    let got;
    try {
      got = await once();
      // A site that was busy, slow or dropped the line is asked once more, a moment later.
      if (got.again) { await pause(1500); got = await once(); }
    } finally { done(); }
    if (!got.buf) return fail(got.why);
    const { buf, type } = got;
    if (buf.length < 300 || buf.length > MAX) return fail(`size ${buf.length}`);
    const size = type === 'image/svg+xml' ? null : sizeOf(buf);
    // A picture smaller than an icon is not a picture to show (a tracking pixel, a broken image); a wide logo (262 x 45) is fine.
    if (size && (size.w * size.h < 48 * 48 || Math.max(size.w, size.h) < 64)) return fail(`tiny ${size.w}x${size.h}`);
    try {
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, key), buf);
      fs.writeFileSync(path.join(folder, `${key}.json`), JSON.stringify({ url: u, type, w: size && size.w, h: size && size.h, at: new Date(now()).toISOString() }));
      try { fs.unlinkSync(failFile); } catch (e) { /* none */ }
    } catch (e) { /* not kept: shown this time, fetched again next time */ }
    return { buf, type };
  }
  // ---------- the small copies (thumbnails) for the Universities list ----------
  // Made once per picture and size with ImageMagick, kept beside the picture as `<key>.w640` (its type in `<key>.w640.json`), and
  // served under the same key with &w=640. Only JPEG, PNG, WebP and GIF are made small (an SVG is small already); the format is named
  // to ImageMagick (`jpeg:file`), so a file can never be read as anything else. A copy that is not smaller is not kept: the original
  // is sent. No ImageMagick on the server: the original is sent, as before.
  let magick = null; // null: not asked yet; then a Promise of { webp } or false
  const hasMagick = () => {
    if (magick === null) {
      magick = new Promise((resolve) => {
        if (!convertBin) return resolve(false);
        execFile(convertBin, ['-list', 'format'], { timeout: 8000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => resolve(err ? false : { webp: /^\s*WEBP\*?\s+\S+\s+rw/m.test(String(stdout)) }));
      });
    }
    return magick;
  };
  const making = new Map(); const cannot = new Set(); let makingNow = 0; const makeWait = [];
  const IN = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
  async function thumb(key, got, w) {
    if (!SIZES.includes(w) || !IN[got.type] || got.buf.length < 40 * 1024) return null; // small already
    const file = path.join(folder, `${key}.w${w}`);
    try { const meta = JSON.parse(fs.readFileSync(`${file}.json`, 'utf8')); return meta.none ? null : { buf: fs.readFileSync(file), type: meta.type }; } catch (e) { /* not made yet */ }
    const id = `${key}.w${w}`;
    if (cannot.has(id)) return null;
    if (making.has(id)) return making.get(id);
    const job = (async () => {
      const tools = await hasMagick();
      if (!tools) return null;
      if (makingNow >= 2) await new Promise((r) => makeWait.push(r)); else makingNow += 1;
      try {
        const asJpeg = got.type === 'image/jpeg';
        const outType = asJpeg ? 'image/jpeg' : (tools.webp ? 'image/webp' : 'image/png');
        const outFmt = { 'image/jpeg': 'jpeg', 'image/webp': 'webp', 'image/png': 'png' }[outType];
        const tmpOut = `${file}.tmp`;
        const src = path.join(folder, key);
        if (!fs.existsSync(src)) return null;
        await new Promise((resolve, reject) => execFile(convertBin, [
          '-limit', 'memory', '96MiB', '-limit', 'map', '192MiB', '-limit', 'disk', '256MiB', '-limit', 'time', '20',
          `${IN[got.type]}:${src}[0]`, '-auto-orient', '-strip', '-thumbnail', `${w}x${w}>`, '-quality', asJpeg ? '80' : '82',
          ...(asJpeg ? ['-interlace', 'Plane'] : []), `${outFmt}:${tmpOut}`,
        ], { timeout: 25000 }, (err) => (err ? reject(err) : resolve())));
        const buf = fs.readFileSync(tmpOut);
        const ok = buf.length > 200 && buf.length < got.buf.length * 0.8;
        if (!ok) { try { fs.unlinkSync(tmpOut); } catch (e) { /* gone */ } fs.writeFileSync(`${file}.json`, JSON.stringify({ none: true })); return null; }
        fs.renameSync(tmpOut, file);
        fs.writeFileSync(`${file}.json`, JSON.stringify({ type: outType, w }));
        return { buf, type: outType };
      } catch (e) {
        try { fs.unlinkSync(`${file}.tmp`); } catch (x) { /* none */ }
        cannot.add(id);
        return null; // the original is sent; tried again on the next start
      } finally { const next = makeWait.shift(); if (next) next(); else makingNow -= 1; }
    })().finally(() => making.delete(id));
    making.set(id, job);
    return job;
  }
  // Takes away the kept pictures no page uses any more (run now and then; the folder never grows without end).
  function prune() {
    let names = [];
    try { names = fs.readdirSync(folder); } catch (e) { return 0; }
    const list = [...allowed()];
    if (!list.length) return 0; // the pages could not be read: keep everything rather than empty the folder
    const keep = new Set(list.map(keyOf));
    let removed = 0;
    names.forEach((name) => { const key = name.replace(/\.(json|fail|tmp)$/, '').replace(/\.w\d+(\.json|\.tmp)?$/, ''); if (!keep.has(key)) { try { fs.unlinkSync(path.join(folder, name)); removed += 1; } catch (e) { /* already gone */ } } });
    return removed;
  }
  // The picture for an address of a university page: { buf, type } or null.
  async function get(u) {
    if (!/^https:\/\/[^\s"'<>]+$/.test(String(u || '')) || !isAllowed(u) || !publicHttps(u)) return null;
    const key = keyOf(u);
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(folder, `${key}.json`), 'utf8'));
      return { buf: fs.readFileSync(path.join(folder, key)), type: meta.type };
    } catch (e) { /* not kept yet */ }
    if (!busy.has(key)) busy.set(key, fetchOne(u, key).finally(() => busy.delete(key)));
    return busy.get(key);
  }
  // Whether the last try got an answer that is not a picture at all ("200 text/html"): see fetchOne's fail().
  const notAPicture = (key) => {
    try { return /^2\d\d (?!image\/)\S/.test(fs.readFileSync(path.join(folder, `${key}.fail`), 'utf8')); } catch (e) { return false; }
  };
  // Security review 9 (answer 71): for an account that does not see the University Partner, every picture address of the pages in an
  // answer becomes its key ("api/media?k=...", relative so it works under the live folder too), so no partner portal is named by the
  // address ("photos.applyboard.com"). Anything that is not a picture address on the pages is left as it is.
  const byKey = () => {
    if (now() - allowCache.at > 60000) allowCache = { at: now(), set: allowed() };
    if (allowCache.keys !== allowCache.set) { allowCache.map = new Map([...allowCache.set].map((u) => [keyOf(u), u])); allowCache.keys = allowCache.set; }
    return allowCache.map;
  };
  function hide(value) {
    byKey();
    const set = allowCache.set;
    const walk = (v, depth) => {
      if (typeof v === 'string') return /^https:\/\//.test(v) && set.has(v) ? `api/media?k=${keyOf(v)}` : v;
      if (!v || typeof v !== 'object' || depth > 16) return v;
      if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
      const out = {};
      Object.keys(v).forEach((k) => { out[k] = walk(v[k], depth + 1); });
      return out;
    };
    return walk(value, 0);
  }
  // GET /api/media?u=<address>, or ?k=<key> (above): a key is answered from the kept copy (fetched first when it is not kept), never by
  // sending the browser on to the address it stands for.
  async function serve(req, res) {
    const q = new URL(req.url, 'http://x').searchParams;
    // &w=128 or &w=640: the list's small copy (thumbnail), when one can be made; the whole picture otherwise.
    const w = Number(q.get('w') || 0);
    const send = async (u, got) => {
      const small = w && got.type !== 'image/svg+xml' ? await thumb(keyOf(u), got, w) : null;
      const out = small || got;
      // An SVG logo is a picture only: no script of it may run, opened on its own or not.
      const svg = out.type === 'image/svg+xml' ? { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox", 'Content-Disposition': 'inline' } : {};
      // A key stands for one address, and a partner's picture address changes when the picture does (Apply Board's ?1659724043):
      // the browser keeps it for 30 days without asking again.
      res.writeHead(200, { 'Content-Type': out.type, 'Content-Length': out.buf.length, 'Cache-Control': 'private, max-age=2592000, immutable', 'X-Content-Type-Options': 'nosniff', ...svg });
      res.end(out.buf);
    };
    const k = q.get('k');
    if (k !== null) {
      const u = /^[a-f0-9]{32}$/.test(k) ? byKey().get(k) : null;
      const got = u ? await get(u) : null;
      if (!got) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end('No such picture'); return; }
      await send(u, got);
      return;
    }
    const u = q.get('u') || '';
    const got = await get(u);
    if (!got) {
      // Not kept: an address that is not on a page is refused; a picture the server could not fetch is left to the browser at its own
      // address (some sites answer browsers but not servers), and the page drops the slide if that fails too.
      // Version 1.6 (full check, admin 14): a site that answered with something that is not a picture (a web page where the logo was)
      // is not sent on: the browser would refuse it too, with an error in the console (ERR_BLOCKED_BY_ORB). The page shows the initials.
      if (u && notAPicture(keyOf(u))) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end('Not a picture'); return; }
      if (/^https:\/\/[^\s"'<>]+$/.test(u) && isAllowed(u) && publicHttps(u)) { res.writeHead(302, { Location: u, 'Cache-Control': 'no-store' }); res.end(); return; }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end('No such picture'); return;
    }
    await send(u, got);
  }
  return { get, serve, prune, sizeOf, hide, thumbsReady: async () => Boolean(await hasMagick()) };
}

// Every picture address written on the university pages.
function pictureAddresses(universities) {
  const set = new Set();
  (universities || []).forEach((u) => {
    const p = u && u.profile;
    if (!p) return;
    [p.logo, p.banner, ...(p.photos || [])].forEach((x) => { if (/^https:\/\//.test(String(x || ''))) set.add(x); });
    // the still picture of its YouTube video, shown before the video is played
    const vid = (/embed\/([\w-]{11})/.exec(String(p.video || '')) || [])[1];
    if (vid) set.add(`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`);
  });
  return set;
}

// A server name that points inside (this computer, the office network, the cloud's own addresses), so nothing set up by a person may
// make the server connect there. A name that cannot be looked up is not called inside: connecting to it fails by itself.
async function pointsInside(host, lookup = dns.promises.lookup) {
  const h = String(host || '').trim();
  if (!h) return false;
  if (net.isIP(h)) return !(await reachable(`https://${h.includes(':') ? `[${h}]` : h}/`, lookup));
  let addrs;
  try { addrs = await lookup(h, { all: true, verbatim: true }); } catch (e) { return false; }
  return addrs.length > 0 && !(await reachable(`https://${h}/`, async () => addrs));
}

module.exports = { createMediaCache, pictureAddresses, sizeOf, pointsInside };
