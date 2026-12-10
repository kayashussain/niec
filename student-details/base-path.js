// Runs the portal under a folder of a domain (for example https://studentrecruit360.com/niec) when the host setting
// NIEC_BASE_PATH=/niec is set. With the setting empty (the default) nothing here does anything: wrap() returns the handler as it is.
// The server answers /niec/x as /x, and every address that starts at the domain root ("/api/...", "/login") in pages, scripts and
// styles, in redirects and in the cookie's path is moved under the folder on its way out. Nothing is changed on disk.
'use strict';
const zlib = require('zlib');
const crypto = require('crypto');
const fs = require('fs');
const { acceptsEncoding, brotliLater } = require('../shared/server-utils');

function normalize(raw) {
  let b = String(raw || '').trim().replace(/\\/g, '/');
  if (!b || b === '/') return '';
  if (!b.startsWith('/')) b = '/' + b;
  return b.replace(/\/+$/, '').replace(/[^A-Za-z0-9_\-./]/g, '');
}

// The portal's own first words after the domain. Only text that starts with one of these (or with a file the browser loads) is an
// address. Everything else that starts with a slash is left alone: a pattern such as /"/g, a name inside the phone, and the end of an
// address that is joined on ('.../' + id + '/delete'). A new page is added here (test/base-path.test.js fails until it is).
const ROUTES = new Set(['activity', 'agent', 'agent-register', 'agents', 'api', 'bd', 'apply', 'apply-through', 'b2b-partners', 'partner-logos', 'book', 'booking', 'bookings', 'bulk', 'bulk-add', 'dashboard',
  'events', 'fact-file', 'fonts', 'followup', 'healthz', 'incentive', 'interview-guidelines', 'login', 'login-slides',
  'my', 'my-dashboard', 'my-email', 'pair', 'partner-universities', 'partners', 'student', 'students', 'today', 'universities', 'users', 'wa']);
const FILE = /\.(?:js|css|png|jpg|svg|html|json|woff2|webmanifest|ico)$/;

// Is the text after a slash the start of one of the portal's addresses?
function isAddress(rest) {
  const first = (/^[A-Za-z0-9_.-]*/.exec(rest) || [''])[0];
  return ROUTES.has(first) || FILE.test(first);
}

// "/x" inside quotes, brackets or url() becomes "/niec/x"; a lone "/" and "//" (comments, protocol-less links) are left alone.
function rewriteText(text, base, kind) {
  const already = base.slice(1);
  // The Incentive page starts every request with its own address (BASE, which already has the folder): its "/api/..." stay as written.
  const ownBase = /const BASE = location\.pathname/.test(text);
  let out = text.replace(/(["'`])\/(?=[A-Za-z_.-])/g, (m, q, off, s) => {
    const rest = s.slice(off + 2, off + 82);
    if (!isAddress(rest) || rest.startsWith(already + '/') || (ownBase && rest.startsWith('api/'))) return m;
    // Joined onto what is before it, it is the end of an address, unless what is before is the site itself.
    const before = s.slice(Math.max(0, off - 40), off);
    if (/\+\s*$/.test(before) && !/\.origin\s*\+\s*$/.test(before)) return m;
    return q + base + '/';
  });
  // A link built from location.origin inside a template has no quote before its slash.
  out = out.replace(/(\.origin\})\/(?=[A-Za-z_.-])/g, (m, o, off, s) => (isAddress(s.slice(off + m.length, off + m.length + 80)) ? o + base + '/' : m));
  out = out.replace(/\burl\(\s*(["']?)\/(?=[A-Za-z_.-])/g, (m, q, off, s) => (s.startsWith(already + '/', off + m.length) ? m : 'url(' + q + base + '/'));
  // The page's own start ("|| '/'", "return '/'", <base href="/">) is the folder itself.
  out = out.replace(/(\|\||\breturn|\?|:)(\s*)(["'])\/\3/g, (m, a, sp, q) => a + sp + q + base + '/' + q);
  out = out.replace(/<base href="\/">/i, '<base href="' + base + '/">');
  if (kind === 'html') {
    // A safety net for addresses a script builds by joining pieces: fetch, XMLHttpRequest and EventSource get the folder added.
    // Written into the page itself (speed, 6 Dec 2026): as its own file (/__base-path.js, kept below for pages opened before) it held
    // back every page's first picture by one more trip to the server, on every page and every visit, as it could not be kept.
    // The page's security policy lets it run by its hash (inlineHashes below finds it like any other script in the page).
    const patch = '<script>' + patchSource(base) + '</script>';
    out = /<head[^>]*>/i.test(out) ? out.replace(/<head[^>]*>/i, (h) => h + patch) : patch + out;
  }
  return out;
}

function patchSource(base) {
  return '(function(){var B=' + JSON.stringify(base) + ';function f(u){return typeof u==="string"&&u.charAt(0)==="/"&&u.charAt(1)!=="/"&&u.indexOf(B+"/")!==0&&u!==B?B+u:u}' +
    'var F=window.fetch;if(F)window.fetch=function(u,o){return F.call(this,typeof u==="string"?f(u):u,o)};' +
    'var O=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=f(u);return O.apply(this,arguments)};' +
    'if(window.EventSource){var E=window.EventSource;window.EventSource=function(u,o){return new E(f(u),o)};window.EventSource.prototype=E.prototype}' +
    // A link whose address came in an answer from the server (not written in a script, so not moved here), e.g. Today's "Answer" to a
    // booking (/bookings): moved under the folder the moment it is used, by any button of the mouse (the owner, 7 Dec 2026: Mock Team 404).
    'function L(e){var a=e.target&&e.target.closest&&e.target.closest("a[href]");if(a){var h=a.getAttribute("href"),g=f(h);if(g!==h)a.setAttribute("href",g)}}' +
    'document.addEventListener("click",L,true);document.addEventListener("auxclick",L,true);document.addEventListener("contextmenu",L,true)})();';
}

// The page's security policy only runs inline scripts it has a hash for; the moved addresses change those hashes, so the new ones are added.
// A browser reads Windows line ends as \n before it hashes a script, so the hash is taken the same way.
function inlineHashes(html) {
  const hashes = [];
  html.replace(/\r\n?/g, '\n').replace(/<script(?![^>]*\bsrc=)(?![^>]*\btype="application\/json")[^>]*>([\s\S]*?)<\/script>/gi, (m, code) => { if (code.trim()) hashes.push("'sha256-" + crypto.createHash('sha256').update(code).digest('base64') + "'"); return m; });
  return hashes;
}
function withHashes(csp, hashes) {
  if (!hashes.length) return csp;
  return csp.replace(/script-src([^;]*)/, (m, rest) => 'script-src' + rest + ' ' + hashes.join(' '));
}
function addInlineHashes(csp, html) { return withHashes(csp, inlineHashes(html)); }

// A redirect's address and the page it should return to after the login ("?next=%2Fstudents") both move under the folder.
function moveLocation(loc, base) {
  const moved = base + loc;
  return moved.replace(/([?&]next=)(%2F|\/)(?!%2F|\/)/i, (m, k, sl) => k + encodeURIComponent(base + '/').replace(/%2F$/i, '') + sl);
}

function kindOf(type) {
  const t = String(type || '').toLowerCase();
  if (t.startsWith('text/html')) return 'html';
  if (t.startsWith('text/css')) return 'css';
  if (t.startsWith('application/javascript') || t.startsWith('text/javascript')) return 'js';
  return null;
}

const headerKey = (headers, name) => Object.keys(headers).find((k) => k.toLowerCase() === name);
const BROTLI = (size) => ({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: size } });

function wrap(handler, rawBase) {
  const base = normalize(rawBase);
  if (!base) return handler;
  // A browser file (it has an ETag) is moved, compressed and given its ETag once per version of the file, not once per request:
  // its ETag is the file's own with this mark added, so "not changed" still works under the folder. The mark changes with the
  // folder and with this code, so a browser never keeps a copy moved by older rules.
  const mark = '.n' + crypto.createHash('sha1').update(base + '\n' + fs.readFileSync(__filename)).digest('base64url').slice(0, 8);
  const moved = new Map(); // "<kind>|<file's ETag without quotes and encoding>" -> { raw, gz, br, hashes }
  // A script or style a page names as "app.js?v=<fingerprint>" is kept by the browser for a year; the mark is added to the
  // fingerprint, so a change to these rules reaches the browser as a new address.
  const markFingerprints = (html) => html.replace(/(\b(?:src|href)="[\w.-]+\?v=[\w-]+)"/g, (m, a) => a + mark + '"');
  const tagOf = (etag) => String(etag).replace(/^W\//, '').replace(/^"|"$/g, '').split('.')[0];
  function movedFile(key, body, encoding, kind) {
    if (moved.has(key)) return moved.get(key);
    if (/gzip/i.test(encoding)) body = zlib.gunzipSync(body);
    else if (/br/i.test(encoding)) body = zlib.brotliDecompressSync(body);
    let text = rewriteText(body.toString('utf8'), base, kind);
    if (kind === 'html') text = markFingerprints(text);
    const raw = Buffer.from(text, 'utf8');
    const entry = { raw, gz: zlib.gzipSync(raw, { level: 9 }), br: null, hashes: kind === 'html' ? inlineHashes(text) : [] };
    brotliLater(raw, BROTLI(raw.length).params, (out) => { entry.br = out; }); // one at a time (shared/server-utils.js)
    if (moved.size > 1000) moved.clear(); // only a fixed set of files ever has an ETag; this is a safety net
    moved.set(key, entry);
    return entry;
  }
  return function (req, res) {
    const u = req.url || '/';
    if (u === base || u.startsWith(base + '/') || u.startsWith(base + '?')) req.url = u.slice(base.length) || '/';
    // A library kept as it came (vendor/, the PDF reader of version 1.6) holds no portal address: it is sent exactly as it is, never moved.
    if (/^\/vendor\//.test(req.url)) return handler(req, res);
    if (req.url === '/__base-path.js') {
      const code = Buffer.from(patchSource(base), 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Content-Length': code.length, 'Cache-Control': 'no-cache' });
      return res.end(code);
    }
    // Only an ETag this folder gave out (with the mark) is passed on, without the mark, to be checked against the file.
    if (req.headers['if-none-match']) {
      const ours = String(req.headers['if-none-match']).split(',').map((t) => t.trim().replace(/^W\//, ''))
        .filter((t) => t.endsWith(mark + '"')).map((t) => t.slice(0, -(mark.length + 1)) + '"');
      if (ours.length) req.headers['if-none-match'] = ours.join(', '); else delete req.headers['if-none-match'];
    }
    const origWriteHead = res.writeHead.bind(res);
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    let pending = null; // { status, message, headers, kind, chunks }
    res.writeHead = function (status, ...rest) {
      let message; let headers = {};
      if (typeof rest[0] === 'string') message = rest.shift();
      if (rest[0] && typeof rest[0] === 'object') headers = Array.isArray(rest[0]) ? Object.fromEntries(rest[0].reduce((a, v, i, arr) => (i % 2 ? a : a.concat([[v, arr[i + 1]]])), [])) : { ...rest[0] };
      const all = { ...res.getHeaders(), ...headers };
      for (const k of Object.keys(all)) {
        const l = k.toLowerCase();
        if (l === 'location' && typeof all[k] === 'string' && all[k].startsWith('/') && !all[k].startsWith('//') && !all[k].startsWith(base + '/')) all[k] = moveLocation(all[k], base);
        if (l === 'set-cookie') all[k] = [].concat(all[k]).map((c) => c.replace(/;\s*Path=\/(?=;|$)/i, '; Path=' + base + '/'));
      }
      const typeKey = headerKey(all, 'content-type');
      const kind = typeKey ? kindOf(all[typeKey]) : null;
      for (const k of Object.keys(res.getHeaders())) res.removeHeader(k);
      if (!kind) { return message ? origWriteHead(status, message, all) : origWriteHead(status, all); }
      pending = { status, message, headers: all, kind, chunks: [] };
      return res;
    };
    res.write = function (chunk, enc, cb) {
      if (!pending) return origWrite(chunk, enc, cb);
      if (chunk != null) pending.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof enc === 'string' ? enc : 'utf8'));
      if (typeof enc === 'function') enc(); else if (typeof cb === 'function') cb();
      return true;
    };
    res.end = function (chunk, enc, cb) {
      if (!pending) {
        // writeHead was never called: the headers set with setHeader are the ones to look at.
        const h = res.getHeaders();
        const kind = kindOf(h['content-type']);
        if (kind && !res.headersSent) {
          const loc = h.location; if (typeof loc === 'string' && loc.startsWith('/') && !loc.startsWith('//')) res.setHeader('Location', moveLocation(loc, base));
          res.writeHead(res.statusCode);
        } else if (!res.headersSent && typeof h.location === 'string' && h.location.startsWith('/') && !h.location.startsWith('//')) {
          res.setHeader('Location', moveLocation(h.location, base));
        }
        if (!pending) return origEnd(chunk, enc, cb);
      }
      if (chunk != null && typeof chunk !== 'function') pending.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof enc === 'string' ? enc : 'utf8'));
      const p = pending; pending = null;
      const h = p.headers;
      const encKey = headerKey(h, 'content-encoding');
      const etagKey = headerKey(h, 'etag');
      const cspKey = headerKey(h, 'content-security-policy');
      const encoding = encKey ? String(h[encKey]) : '';
      const fileTag = etagKey ? tagOf(h[etagKey]) : '';
      for (const k of Object.keys(h)) { const l = k.toLowerCase(); if (l === 'content-length' || l === 'content-encoding' || l === 'etag') delete h[k]; }
      const done = typeof chunk === 'function' ? chunk : typeof enc === 'function' ? enc : cb;
      const send = (body) => {
        if (body) h['Content-Length'] = body.length;
        if (p.message) origWriteHead(p.status, p.message, h); else origWriteHead(p.status, h);
        return origEnd(body || undefined, undefined, done);
      };
      // Which copy the browser takes, and the ETag of that copy (the file's own, with the mark).
      const pick = (entry) => {
        if (entry.br && acceptsEncoding(req, 'br')) return { body: entry.br, encoding: 'br', tag: '.br' };
        if (entry.gz && acceptsEncoding(req, 'gzip')) return { body: entry.gz, encoding: 'gzip', tag: '.gz' };
        return { body: entry.raw, encoding: '', tag: '' };
      };
      if (fileTag && p.status === 304) {
        const entry = moved.get(p.kind + '|' + fileTag);
        h.ETag = '"' + fileTag + (entry ? pick(entry).tag : acceptsEncoding(req, 'gzip') ? '.gz' : '') + mark + '"';
        if (cspKey && entry) h[cspKey] = withHashes(String(h[cspKey]), entry.hashes);
        return send(null);
      }
      const body = Buffer.concat(p.chunks);
      if (fileTag && p.status === 200) {
        let entry = null;
        try { entry = movedFile(p.kind + '|' + fileTag, body, encoding, p.kind); } catch (e) { /* sent as it was, below */ }
        if (entry) {
          const out = pick(entry);
          if (out.encoding) h['Content-Encoding'] = out.encoding;
          h.ETag = '"' + fileTag + out.tag + mark + '"';
          if (cspKey) h[cspKey] = withHashes(String(h[cspKey]), entry.hashes);
          return send(out.body);
        }
        if (encoding) h['Content-Encoding'] = encoding;
        return send(body);
      }
      // Anything else (made per request): moved now, and compressed again the way it came.
      let out = body;
      try {
        let plain = body;
        if (/gzip/i.test(encoding)) plain = zlib.gunzipSync(body);
        else if (/br/i.test(encoding)) plain = zlib.brotliDecompressSync(body);
        let text = rewriteText(plain.toString('utf8'), base, p.kind);
        // A page made per request (one sent with its first answers in it, early-answers.js) names its files with the same marked
        // fingerprints as a stored page, so the browser keeps one copy of each file.
        if (p.kind === 'html') text = markFingerprints(text);
        if (p.kind === 'html' && cspKey) h[cspKey] = addInlineHashes(String(h[cspKey]), text);
        out = Buffer.from(text, 'utf8');
        // A large one is compressed on Node's worker threads, so the server keeps answering everyone else meanwhile.
        if (encoding && out.length >= 64 * 1024 && /gzip|br/i.test(encoding)) {
          const plainOut = out;
          const done2 = (err, z) => {
            if (err) return send(plainOut); // sent plain
            h['Content-Encoding'] = /br/i.test(encoding) ? 'br' : 'gzip';
            return send(z);
          };
          if (/br/i.test(encoding)) zlib.brotliCompress(plainOut, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }, done2);
          else zlib.gzip(plainOut, { level: 6 }, done2);
          return res;
        }
        if (/gzip/i.test(encoding)) { out = zlib.gzipSync(out, { level: 6 }); h['Content-Encoding'] = 'gzip'; } else if (/br/i.test(encoding)) {
          out = zlib.brotliCompressSync(out, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } });
          h['Content-Encoding'] = 'br';
        }
      } catch (e) {
        out = body; // sent as it was
        if (encoding) h['Content-Encoding'] = encoding;
      }
      return send(out);
    };
    return handler(req, res);
  };
}
// The site's address for a link in an email (night review 8, 7 Dec 2026): an address that is only the site ("https://example.com", read
// from the request when no site address is set) gets the folder the portal runs under (NIEC_BASE_PATH, "/niec" on the live server), so
// the link in a setup email or a mock booking email opens the portal, not the domain's root. An address that already names a folder is
// left as it is (the address set in the email settings is used as written).
function siteWithBase(url, rawBase = process.env.NIEC_BASE_PATH) {
  const s = String(url || '').trim().replace(/\/+$/, '');
  const base = normalize(rawBase);
  if (!s || !base || !/^https?:\/\/[^/?#]+$/i.test(s)) return s;
  return s + base;
}

module.exports = { wrap, normalize, rewriteText, moveLocation, isAddress, siteWithBase };
