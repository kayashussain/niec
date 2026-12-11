// Helpers shared by the server, the gateway and the scripts, so a fix in one place reaches all of them.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { fileableCss } = require('./css-buckets');
const { slimCss } = require('./css-slim');

// Calendar dates (daily backups, "today's" exchange rate) follow the office's clock, not UTC.
const TIME_ZONE = process.env.APP_TIMEZONE || 'Asia/Kathmandu';

// YYYY-MM-DD in TIME_ZONE.
// The formatter is made once per time zone (making one is slow, and Today asks for thousands of days). A date that is not a real moment
// (a hand-edited or damaged value) gives '' instead of stopping the page.
const DAY_FORMATS = new Map();
function localDate(date = new Date(), timeZone = TIME_ZONE) {
  let f = DAY_FORMATS.get(timeZone);
  if (!f) { f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }); DAY_FORMATS.set(timeZone, f); }
  const d = date instanceof Date ? date : new Date(date);
  return Number.isNaN(d.getTime()) ? '' : f.format(d);
}

// Sent with every response: the pages can't be shown inside another site's frame (so no one can trick
// a logged-in user into clicking things there), browsers don't guess file types, and no addresses
// leak to other sites through the Referer header.
// The Content-Security-Policy: no plug-ins, no pages rebased to another site, no forms sent to another site, and scripts only from this
// site, the one spreadsheet library (cdnjs, loaded with its integrity check) and the few inline scripts of our own pages, each allowed by
// its exact hash, read from the pages when the server starts. So a script slipped into a page would not run. Camera, microphone and
// location are never needed.
const INLINE_PAGES = ['login.html', '../counselor-incentive/index.html', '../counselor-incentive/unlock.html'];
function inlineScriptHashes() {
  const out = [];
  INLINE_PAGES.forEach((p) => {
    let html = '';
    try { html = require('fs').readFileSync(require('path').join(__dirname, p), 'utf8'); } catch (e) { return; }
    // A browser reads line ends as \n before it hashes a script.
    const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
    let m;
    const unix = html.replace(/\r\n/g, '\n');
    while ((m = re.exec(unix))) out.push(`'sha256-${require('crypto').createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  });
  return out;
}
const SCRIPT_SRC = ["'self'", 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js', ...inlineScriptHashes()].join(' ');
const SECURITY_HEADERS = {
  'X-Frame-Options': 'SAMEORIGIN',
  // connect-src (security S8, the owner, 5 Dec 2026): a page may send data only to the portal itself (and read files the person chose).
  'Content-Security-Policy': `frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; connect-src 'self' blob: data:; script-src ${SCRIPT_SRC}`,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

// Browsers are told to use https only for this site once they have seen it over https (a login over plain
// http on a public address would send the password in the clear). Not sent over plain http, where it is ignored.
// A site whose own address (SITE_URL) is https counts as https too: a host's proxy does not always say so in X-Forwarded-Proto,
// and then the login cookie went out without its Secure flag.
const isSecureRequest = (req) => Boolean(req && ((req.socket && req.socket.encrypted)
  || String((req.headers || {})['x-forwarded-proto'] || '').split(',')[0].trim() === 'https'
  || /^https:\/\//i.test(String(process.env.SITE_URL || '').trim())));

// Text bigger than this is sent compressed to browsers that accept it (all do): JSON and pages shrink to a fifth or less, which is
// most of the waiting on a slow connection. Brotli where the browser takes it (every browser over https), gzip otherwise.
// Version 1.5 (speed): brotli at quality 5 takes no longer than gzip and its answers are smaller (it finds repeats across the whole
// answer, gzip only within 32 KB): All Students' data, the largest answer, came to less than half the size in the test.
const COMPRESS_FROM_BYTES = 1024;
const COMPRESS_OFF_THREAD_BYTES = 64 * 1024;
const acceptsGzip = (res) => Boolean(res.req && acceptsEncoding(res.req, 'gzip'));
const BROTLI_ANSWER = (size) => ({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: size } });
// The encoding to answer this request in: 'br', 'gzip' or '' (none).
const answerEncoding = (req) => (req && acceptsEncoding(req, 'br') ? 'br' : req && acceptsEncoding(req, 'gzip') ? 'gzip' : '');
const compressNow = (enc, body) => (enc === 'br' ? zlib.brotliCompressSync(body, BROTLI_ANSWER(Buffer.byteLength(body))) : zlib.gzipSync(body, { level: 6 }));
const compressOffThread = (enc, body, done) => (enc === 'br' ? zlib.brotliCompress(body, BROTLI_ANSWER(Buffer.byteLength(body)), done) : zlib.gzip(body, { level: 6 }, done));

// A cached answer ({ json }) compressed once per encoding, on Node's worker threads, for every request that wants it: after a save
// every open page asks for the same changes, and the first one's compressing serves them all. Resolves to what send() takes as `ready`.
function compressedOnce(entry, req) {
  const enc = answerEncoding(req);
  if (!enc || Buffer.byteLength(entry.json) < COMPRESS_FROM_BYTES) return Promise.resolve(null);
  const key = enc === 'br' ? 'br' : 'gz';
  if (entry[key]) return Promise.resolve({ [key]: entry[key] });
  if (!entry.pending) entry.pending = {};
  if (!entry.pending[key]) {
    entry.pending[key] = new Promise((resolve) => compressOffThread(enc, entry.json, (err, out) => { if (!err) entry[key] = out; resolve(); }));
  }
  return entry.pending[key].then(() => (entry[key] ? { [key]: entry[key] } : null));
}

// `ready`: the body already compressed (a cached copy, see compressedOnce): { br, gz } (either), or a gzip Buffer.
function send(res, status, body, headers = {}, ready = null) {
  const out = { ...SECURITY_HEADERS, ...headers };
  if (isSecureRequest(res.req)) out['Strict-Transport-Security'] = 'max-age=15552000';
  const enc = body != null && !out['Content-Encoding'] ? answerEncoding(res.req) : '';
  if (enc) {
    const pre = !ready ? null : Buffer.isBuffer(ready) ? (enc === 'gzip' ? ready : null) : ready[enc === 'br' ? 'br' : 'gz'];
    if (pre) {
      body = pre;
      out['Content-Encoding'] = enc;
    } else if (Buffer.byteLength(body) >= COMPRESS_FROM_BYTES && /json|text|javascript|svg/.test(String(out['Content-Type']))) {
      // Version 1.4 (speed): a large answer (Follow-up, Insights, Universities) is compressed on Node's own worker threads, so the server
      // keeps answering everyone else meanwhile instead of stopping for each one. A small one is quicker to do at once.
      if (Buffer.byteLength(body) >= COMPRESS_OFF_THREAD_BYTES) {
        out['Content-Encoding'] = enc;
        out.Vary = 'Accept-Encoding';
        compressOffThread(enc, body, (err, zipped) => {
          if (res.headersSent || res.destroyed || res.writableEnded) return; // the person left, or an error was already answered
          if (err) { delete out['Content-Encoding']; res.writeHead(status, out); res.end(body); return; }
          res.writeHead(status, out);
          res.end(zipped);
        });
        return;
      }
      body = compressNow(enc, body);
      out['Content-Encoding'] = enc;
    }
    if (out['Content-Encoding']) out.Vary = 'Accept-Encoding';
  }
  res.writeHead(status, out);
  res.end(body);
}

function sendJSON(res, status, obj) {
  send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
}

// Compares hashes rather than the strings themselves, so neither the content nor the length of the
// real value can be worked out from how long the comparison takes.
function safeEqual(a, b) {
  const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
}

// Requests reaching us through a proxy on this machine or a private network (the gateway, Render's
// load balancer, cPanel's Passenger) carry the real client in X-Forwarded-For. The proxy appends the
// address it saw, so the last entry is the one a client can't forge. Direct connections use the socket.
// TRUST_PROXY_HOPS (a whole number, set once checked on the live server, see README): how many proxies stand in front, each
// adding one entry. The client is that many entries from the right; with two proxies the last entry is only the first proxy's
// own address, which would put every person behind one address. Unset: the last entry, as always.
const PRIVATE_ADDRESS = /^(::1$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|f[cd][0-9a-f]{2}:|::ffff:(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/i;
function proxyHops(env = process.env) {
  const v = String(env.TRUST_PROXY_HOPS || '').trim();
  return /^[1-9]\d?$/.test(v) ? Number(v) : 0;
}
function clientIp(req) {
  const remote = (req.socket && req.socket.remoteAddress) || '';
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded && (!remote || PRIVATE_ADDRESS.test(remote))) {
    const parts = String(forwarded).split(',').map((s) => s.trim()).filter(Boolean);
    const hops = proxyHops();
    // Fewer entries than the setting says (a setting too large): the leftmost, the farthest address known.
    if (parts.length) return hops ? parts[Math.max(0, parts.length - hops)] : parts[parts.length - 1];
  }
  return remote;
}

// A short name for the browser and device a request came from, e.g. "Chrome on Windows".
function describeDevice(userAgent) {
  const ua = String(userAgent || '');
  const os = [
    [/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'],
    [/Mac OS X|Macintosh/, 'Mac'], [/CrOS/, 'Chromebook'], [/Linux/, 'Linux'],
  ].find(([re]) => re.test(ua));
  const browser = [
    [/Edg\//, 'Edge'], [/OPR\/|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox\//, 'Firefox'],
    [/Chrome\/|CriOS/, 'Chrome'], [/Safari\//, 'Safari'], [/curl\//, 'curl'],
  ].find(([re]) => re.test(ua));
  if (!os && !browser) return ua ? ua.slice(0, 60) : 'Unknown device';
  return `${browser ? browser[1] : 'Browser'} on ${os ? os[1] : 'unknown system'}`;
}

// The activity record (Activity page): one JSON line per login, logout or change, only ever added to.
// The sheet and the Incentive page write to the same file in the Student Details data folder.
//
// Each entry has a category, used by the page's filter: logins (logged in or out), security (failed
// logins, refused changes, wrong hidden-sheet password, hidden sheets opened), changes (cell and sheet
// edits, student cards, tasks, messages, partners, templates, planning) and accounts (people added, access changed, passwords and settings).
const SECURITY_ACTIONS = new Set(['Failed login', 'Change refused', 'Wrong hidden-sheet password', 'Opened hidden sheets', 'Test email failed', 'Opened Incentive', 'Wrong Incentive password', 'Backup problem']);
// What people do on the student cards and the pages around them counts as changes too.
// Tasks, partner universities, students added in bulk and event lists too (the owner, 15 Nov 2026: they were filed under accounts, and
// "Changes today" on Activity counted only the edits of the sheet).
const CHANGE_ACTIONS = new Set(['Edited student card', 'Sent message', 'Edited templates', 'Edited partners', 'Edited planning', 'Edited partner universities',
  'Task', 'Task comment', 'Gave a task', 'Removed a task', 'Handed a task on', 'Filled in a student', 'Added students', 'Uploaded event students', 'Removed an event list', 'Restored data', 'Started fresh', 'Tidied the data',
  'Booked mock', 'Uploaded guideline']); // the Mock Team's Bookings and Interview guidelines (the owner, 22 Nov 2026)
// A line the Incentive page wrote to Activity: its changes (payments, additional payments, rates, amounts; app "Incentive") and its
// password (opened, wrong). Only Admin sees these (answer 65, the owner, 8 Dec 2026: Incentive is Admin's only, not the Manager's).
function isIncentiveEntry(e) {
  return Boolean(e) && (e.app === 'Incentive' || /\bincentive\b/i.test(String(e.action || '')));
}
function activityCategory(action) {
  if (action === 'Logged in' || action === 'Logged out') return 'logins';
  if (SECURITY_ACTIONS.has(action)) return 'security';
  if (action === 'Changed' || action === 'Edited universities' || CHANGE_ACTIONS.has(action)) return 'changes';
  return 'accounts';
}

// When the record passes this size, the file is set aside as activity-<date>.jsonl and a new one starts, so
// a year of busy use can't fill the disk or slow the Activity page. The set-aside files stay on the server.
const ACTIVITY_ROTATE_BYTES = 20 * 1024 * 1024;

function createActivityLog(dir, { maxBytes = ACTIVITY_ROTATE_BYTES } = {}) {
  const file = path.join(dir, 'activity.jsonl');
  let cache = null; // { mtimeMs, size, events } the whole record, oldest first, parsed once per change

  function record(req, user, action, details = {}) {
    const entry = {
      time: new Date().toISOString(),
      account: (user && (user.label || user.name || user.username)) || 'Unknown',
      accountId: user ? user.id : null,
      device: describeDevice(req.headers['user-agent']),
      ip: clientIp(req),
      action,
      ...details,
    };
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const before = cache ? fs.statSync(file, { throwIfNoEntry: false }) : null;
      appendLine(file, JSON.stringify(entry) + '\n');
      const after = fs.statSync(file);
      // The record kept in memory gets the new entry too, so the Activity page does not read and parse the whole file again.
      if (cache && before && cache.mtimeMs === before.mtimeMs && cache.size === before.size) {
        cache.events.push({ ...entry, category: activityCategory(entry.action) });
        cache.mtimeMs = after.mtimeMs; cache.size = after.size;
      } else cache = null;
      if (after.size > maxBytes) {
        let target = path.join(dir, `activity-${localDate()}.jsonl`);
        for (let n = 2; fs.existsSync(target); n += 1) target = path.join(dir, `activity-${localDate()}-${n}.jsonl`);
        fs.renameSync(file, target);
        cache = null;
      }
    } catch (e) {
      console.error('[activity]', e.message);
    }
  }

  function events() {
    let stat;
    try { stat = fs.statSync(file); } catch (e) { return []; }
    if (cache && cache.mtimeMs === stat.mtimeMs && cache.size === stat.size) return cache.events;
    const parsed = [];
    fs.readFileSync(file, 'utf8').split('\n').forEach((line) => {
      if (!line) return;
      try {
        const e = JSON.parse(line);
        e.category = activityCategory(e.action);
        parsed.push(e);
      } catch (e) { /* a damaged line is skipped */ }
    });
    // Entries written without a name (the reading record of 5 to 7 Dec 2026 saved only the account id) show the name that
    // id has in its other entries, so Activity never shows "?" or a "null" person. Nothing in the file changes.
    const names = new Map();
    parsed.forEach((e) => { if (e.accountId && e.account && e.account !== 'Unknown') names.set(e.accountId, e.account); });
    parsed.forEach((e) => { if (!e.account) e.account = names.get(e.accountId) || 'Unknown'; });
    cache = { mtimeMs: stat.mtimeMs, size: stat.size, events: parsed };
    return parsed;
  }

  // Clears the record; the next entry (who cleared it) starts it again. The old record is set aside next to it, never deleted.
  function clear() {
    try {
      if (fs.existsSync(file)) {
        let target = path.join(dir, `activity-cleared-${localDate()}.jsonl`);
        for (let n = 2; fs.existsSync(target); n += 1) target = path.join(dir, `activity-cleared-${localDate()}-${n}.jsonl`);
        fs.renameSync(file, target);
      }
    } catch (e) { console.error('[activity]', e.message); }
    cache = null;
  }

  // The newest `limit` entries, newest first.
  function latest(limit = 2000) {
    return events().slice(-limit).reverse();
  }

  // Filtered, paged entries (newest first) plus counts for the summary cards.
  //   account  exactly this person's label      category  logins | security | changes | accounts
  //   from, to ISO times (inclusive)            q         words to find anywhere in the entry
  //   hideIncentive  leave out every line the Incentive page wrote (answer 65: only Admin has Incentive, so the Manager's Activity,
  //                  its filters, people, counts and pages, never shows one)
  function query({ account = '', category = '', from = '', to = '', q = '', limit = 100, offset = 0, hideIncentive = false } = {}) {
    const all = hideIncentive ? events().filter((e) => !isIncentiveEntry(e)) : events();
    const lower = String(q).trim().toLowerCase();
    const fromMs = from ? Date.parse(from) : -Infinity;
    const toMs = to ? Date.parse(to) : Infinity;
    const matches = [];
    for (let i = all.length - 1; i >= 0; i -= 1) {
      const e = all[i];
      if (account && e.account !== account) continue;
      if (category && e.category !== category) continue;
      const t = Date.parse(e.time);
      if (t < fromMs || t > toMs) continue;
      if (lower && !`${e.account} ${e.action} ${e.app || ''} ${e.device} ${e.note || ''} ${(e.changes || []).join(' ')}`.toLowerCase().includes(lower)) continue;
      matches.push(e);
    }
    return {
      total: matches.length,
      events: matches.slice(offset, offset + limit),
      people: [...new Set(all.map((e) => e.account))].filter((a) => a && a !== 'Unknown').sort(), // not the failed logins by names nobody has
      summary: summarize(all),
    };
  }

  // Counts for "today" (office time) and the last 7 days, over the whole record.
  function summarize(all) {
    const today = localDate();
    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
    const out = { today: { logins: 0, failedLogins: 0, changes: 0, people: 0 }, week: { logins: 0, failedLogins: 0, changes: 0 } };
    const people = new Set();
    for (let i = all.length - 1; i >= 0; i -= 1) {
      const e = all[i];
      const t = Date.parse(e.time);
      if (t < weekAgo - 24 * 3600 * 1000) break; // the record is in time order: nothing older matters
      const isToday = localDate(new Date(t)) === today;
      const login = e.action === 'Logged in';
      const failed = e.action === 'Failed login';
      // Every change to the data (the sheet, the cards, tasks, partners ...), the same as the Changes filter.
      const change = activityCategory(e.action) === 'changes';
      if (t >= weekAgo) {
        if (login) out.week.logins += 1;
        if (failed) out.week.failedLogins += 1;
        if (change) out.week.changes += 1;
      }
      if (isToday) {
        if (login) out.today.logins += 1;
        if (failed) out.today.failedLogins += 1;
        if (change) out.today.changes += 1;
        if (e.accountId) people.add(e.accountId);
      }
    }
    out.today.people = people.size;
    return out;
  }

  return { record, latest, query, clear };
}

// Serves only the files listed in publicFiles ({ '/name': contentType }), so data files and server
// code sitting next to them are never reachable.
// The files in shared/ that pages load, and their types. One list for every page, so a new shared file
// is added in one place. Public (no login needed): only the login page and the logo.
const SHARED_FILES = {
  '/edit-guard.js': 'text/javascript; charset=utf-8',
  '/session.js': 'text/javascript; charset=utf-8',
  '/patch.js': 'text/javascript; charset=utf-8',
  '/teams.js': 'text/javascript; charset=utf-8',
  '/text-case.js': 'text/javascript; charset=utf-8', // answer 86: proper capitals, the same rules as the server (All Students shows what is saved)
  '/header.js': 'text/javascript; charset=utf-8',
  '/header.css': 'text/css; charset=utf-8',
  '/ui.js': 'text/javascript; charset=utf-8',
  '/motion.js': 'text/javascript; charset=utf-8', // the motion kit every page loads (header.js)
  '/mammoth.js': 'text/javascript; charset=utf-8', // reads a Word (.docx) file for View on the student card (mammoth, BSD-2)
  '/motion-lib.js': 'text/javascript; charset=utf-8', // Motion (motion.dev, MIT), loaded by the motion kit (owner, 6 Dec 2026)
  '/ui.css': 'text/css; charset=utf-8',
  '/theme.css': 'text/css; charset=utf-8',
  '/dark.css': 'text/css; charset=utf-8', // the dark mode, built by scripts/build-dark.js
  '/apple.css': 'text/css; charset=utf-8', // the Application Team's Apple look, loaded only for that team (header.js)
  '/chrome.css': 'text/css; charset=utf-8', // the Mock Team's Chrome look, built by scripts/build-chrome.js, loaded only for that team (header.js)
  // The approved canvas look for Users, Activity, the Dashboards and Incentive (the owner, 6 Dec 2026, answer 54): hand-written,
  // linked last on those pages only, every rule behind the page's own body id six times (see DESIGN.md).
  '/canvas-users.css': 'text/css; charset=utf-8',
  '/canvas-activity.css': 'text/css; charset=utf-8',
  '/canvas-dashboard.css': 'text/css; charset=utf-8',
  '/canvas-incentive.css': 'text/css; charset=utf-8',
  '/login.html': 'text/html; charset=utf-8',
  // The photos that change by themselves on the sign-in page (Unsplash licence, see shared/login-slides/CREDITS.txt).
  '/login-slides/slide-1.jpg': 'image/jpeg',
  '/login-slides/slide-2.jpg': 'image/jpeg',
  '/login-slides/slide-3.jpg': 'image/jpeg',
  '/login-slides/slide-4.jpg': 'image/jpeg',
  '/login-slides/slide-5.jpg': 'image/jpeg',
  '/login-slides/slide-6.jpg': 'image/jpeg',
  // The portal's typeface where the computer has no SF Pro (Inter, SIL Open Font License, see fonts/Inter-LICENSE.txt).
  '/fonts/inter-latin.woff2': 'font/woff2',
  '/fonts/inter-latin-ext.woff2': 'font/woff2',
  // The Chrome look's typefaces (the Mock Team): Google Sans and Roboto, SIL Open Font License (fonts/GoogleSans-LICENSE.txt, fonts/Roboto-LICENSE.txt).
  '/fonts/google-sans-latin.woff2': 'font/woff2',
  '/fonts/google-sans-latin-ext.woff2': 'font/woff2',
  '/fonts/roboto-latin.woff2': 'font/woff2',
  '/fonts/roboto-latin-ext.woff2': 'font/woff2',
  // The side menu's typeface (the approved menu design, 6 Dec 2026): IBM Plex Sans, SIL Open Font License (fonts/IBMPlexSans-LICENSE.txt).
  '/fonts/ibm-plex-sans-latin.woff2': 'font/woff2',
  '/fonts/ibm-plex-sans-latin-ext.woff2': 'font/woff2',
};
const PUBLIC_SHARED = new Set(['/login.html', ...Object.keys(SHARED_FILES).filter((p) => p.startsWith('/login-slides/')), '/fonts/inter-latin.woff2', '/fonts/inter-latin-ext.woff2',
  // The booking page (no login) is in the canvas look with IBM Plex Sans (the owner, 6 Dec 2026, board K4).
  '/fonts/ibm-plex-sans-latin.woff2', '/fonts/ibm-plex-sans-latin-ext.woff2']);

// Does the browser take this content encoding ("br", "gzip")? An encoding it lists with q=0 is one it refuses.
function acceptsEncoding(req, name) {
  const header = String((req && req.headers && req.headers['accept-encoding']) || '').toLowerCase();
  return header.split(',').some((part) => {
    const [token, ...params] = part.split(';').map((s) => s.trim());
    if (token !== name) return false;
    const q = params.map((p) => /^q=([\d.]+)$/.exec(p)).find(Boolean);
    return !q || Number(q[1]) > 0;
  });
}

// Comments are taken out of a stylesheet on its way to the browser (theme.css is a third comments, mostly the change log). Only real
// comments go: "/*" inside a quoted string or an unquoted url(...) is part of that value. A comment between two words becomes a
// space, so the words are never joined. The file on disk keeps every comment.
function stripCssComments(css) {
  const n = css.length;
  const isSpace = (c) => c === 32 || c === 9 || c === 10 || c === 13 || c === 12;
  const isWord = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 45 || c === 95 || c === 92 || c >= 128;
  const parts = [];
  let start = 0;
  let i = 0;
  while (i < n) {
    const c = css.charCodeAt(i);
    if (c === 34 || c === 39) { // a string, to its closing quote (or the end of the line, where CSS ends a broken one)
      let j = i + 1;
      while (j < n) { const d = css.charCodeAt(j); if (d === c || d === 10) break; j += d === 92 ? 2 : 1; }
      i = j + 1;
    } else if (c === 92) { // an escaped character is never the start of anything
      i += 2;
    } else if ((c === 117 || c === 85) && css.substr(i, 4).toLowerCase() === 'url(' && !(i > 0 && isWord(css.charCodeAt(i - 1)))) {
      let j = i + 4;
      while (j < n && isSpace(css.charCodeAt(j))) j += 1;
      const q = css.charCodeAt(j);
      if (q !== 34 && q !== 39) { // unquoted: everything up to ")" is the address
        while (j < n && css.charCodeAt(j) !== 41) j += css.charCodeAt(j) === 92 ? 2 : 1;
        j += 1;
      }
      i = j;
    } else if (isSpace(c) || (c === 47 && css.charCodeAt(i + 1) === 42)) {
      // A gap between two pieces: spaces, line ends and comments. Only a gap with a comment in it is changed.
      let j = i; let space = false; let newline = false; let comment = false;
      while (j < n) {
        const d = css.charCodeAt(j);
        if (d === 47 && css.charCodeAt(j + 1) === 42) {
          const end = css.indexOf('*/', j + 2);
          j = end < 0 ? n : end + 2;
          comment = true;
        } else if (isSpace(d)) {
          space = true;
          if (d === 10) newline = true;
          j += 1;
        } else break;
      }
      if (comment) {
        parts.push(css.slice(start, i));
        // Nothing at the very start or end of the file; one line end or space for a gap that had one; a space between two words.
        if (i > 0 && j < n) {
          if (newline) parts.push('\n');
          else if (space || (isWord(css.charCodeAt(i - 1)) && isWord(css.charCodeAt(j)))) parts.push(' ');
        }
        start = j;
      }
      i = j;
    } else i += 1;
  }
  parts.push(css.slice(start));
  return parts.join('');
}

// Every file served is read, compressed and kept in memory when the server starts, never later: after an upload, a server still
// running the old code keeps handing out the old browser files that match it, not the new ones on disk. A stylesheet is sent without
// its comments. Each file is kept gzip-compressed, and brotli-compressed too (about a sixth smaller again) once that is ready: brotli
// at its best is slow, so it is made in the background and gzip is sent until then.
// A file outside a page (script, style, image) is read once per process, however many servers list it (shared/ is served twice).
// The brotli copies are made one at a time, and none is begun once the server is stopping (stopBackgroundWork, called by a restart).
// A job on Node's worker threads cannot be stopped once queued, and a process waits for every queued job before it ends: all of the
// files queued at once at a start held a restart in the first seconds for up to four seconds (the forced exit is at five).
const brotliQueue = [];
let brotliBusy = false;
let brotliStopped = false;
function nextBrotli() {
  if (brotliBusy || brotliStopped || !brotliQueue.length) return;
  const [data, params, done] = brotliQueue.shift();
  brotliBusy = true;
  zlib.brotliCompress(data, { params }, (err, out) => { brotliBusy = false; if (!err) done(out); nextBrotli(); });
}
function brotliLater(data, params, done) { if (brotliStopped) return; brotliQueue.push([data, params, done]); nextBrotli(); }
function stopBackgroundWork() { brotliStopped = true; brotliQueue.length = 0; }
const STATIC_FILES = new Map(); // absolute path -> entry
const staticHash = (data) => crypto.createHash('sha1').update(data).digest('base64url').slice(0, 20);
function staticEntry(raw, type, data = raw, ready = false) {
  // Version 1.5 (speed): with its rules written so the browser can file them (shared/css-buckets.js): the same look, styled faster.
  // (ready: a page's joined style sheets, made of files already written so; speed, 7 Dec 2026.)
  // Speed (11 Dec 2026): and without what can never be seen (shared/css-slim.js): the same look, a quarter less to read.
  if (/css/.test(type) && !ready) data = Buffer.from(fileableCss(slimCss(stripCssComments(data.toString('utf8')))), 'utf8');
  const text = /text|javascript|svg/.test(type);
  const entry = { data, hash: staticHash(data), fingerprint: staticHash(raw).slice(0, 10), gz: text ? zlib.gzipSync(data, { level: 9 }) : null, br: null };
  if (text) {
    const params = { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length };
    brotliLater(data, params, (out) => { entry.br = out; });
  }
  return entry;
}
function readStaticFile(file, type) {
  if (!STATIC_FILES.has(file)) STATIC_FILES.set(file, staticEntry(fs.readFileSync(file), type));
  return STATIC_FILES.get(file);
}

// The ETag names the content and the encoding it is sent in ("<hash>", "<hash>.gz", "<hash>.br"): one content in three encodings is
// three different bodies. A browser asking again with any of them has the same content, so it is told "not changed".
function etagMatches(header, hash) {
  return String(header || '').split(',').some((t) => {
    const tag = t.trim().replace(/^W\//, '');
    return tag === '*' || tag.replace(/^"|"$/g, '').split('.')[0] === hash;
  });
}

// Speed (6 Dec 2026): a page that loads the menu (header.js) is given, in its head, the addresses of the files header.js adds only
// once it runs: the Apple look and the Chrome look (apple.css, chrome.css), and the font every such page draws its words in
// (IBM Plex Sans; Roboto until 7 Dec 2026, below). header.js writes those style sheets into the page only after every style
// sheet and script before it has arrived and run, so on a first visit chrome.css (105 KB, which the page waits for before its first
// picture) was asked for two or three round trips late, and its fonts after that, the words showing in a stand-in font meanwhile.
// "preload" only fetches a file early; the page uses it exactly as before, at the same place, from the same address (the browser
// keeps the early copy for header.js's own link). A file the page already names in its head is not named twice.
function earlyFetches(html) {
  if (!/\bsrc="header\.js"/.test(html)) return '';
  let src = '';
  try { src = readStaticFile(path.join(__dirname, 'header.js'), SHARED_FILES['/header.js']).data.toString('utf8'); } catch (e) { return ''; }
  const apple = (/STYLE_VERSION = \{ apple: '([\w-]+)'/.exec(src) || [])[1];
  const chrome = (/CHROME_VERSION = '([\w-]+)'/.exec(src) || [])[1];
  const out = [];
  if (apple) out.push(`<link rel="preload" href="/apple.css?v=${apple}" as="style" />`);
  if (chrome) out.push(`<link rel="preload" href="/chrome.css?v=${chrome}" as="style" />`);
  // Roboto is no longer named (speed, 7 Dec 2026): since the canvas look (IBM Plex Sans) no page draws a word in it (checked on every
  // menu page of Admin, the Application, Mock and Follow-up Teams and a branch), yet its 44 KB were fetched beside chrome.css on every
  // first visit. A word that is still set in Roboto anywhere fetches it as before (its @font-face is unchanged).
  // All Students measures its columns in Roboto (app.js bodyFont: the font of the page itself in the Chrome look), so the sheet's page
  // fetches it early again (speed, 10 Dec 2026): it arrived after the students were drawn, and the whole sheet was styled and measured
  // a second time when it came.
  const fonts = ['/fonts/ibm-plex-sans-latin.woff2', ...(/data-early="sheet"/.test(html) ? ['/fonts/roboto-latin.woff2'] : [])];
  fonts.forEach((f) => {
    if (!html.includes(`href="${f}"`)) out.push(`<link rel="preload" href="${f}" as="font" type="font/woff2" crossorigin />`);
  });
  return out.join('\n') + '\n';
}

// Pages are always re-checked, so a deploy shows on a normal reload, but every script, style and image a page names is addressed as
// name?v=<fingerprint of its content>: that address never changes until the file does, so the browser keeps it for a year and a
// repeat visit makes no requests for it at all (a page used to ask the server about every file, every time, which is what made it
// feel slow on a slow connection).
// Speed 3 (7 Dec 2026): a page's scripts in fewer files. On live the portal is reached over HTTP/1.1: the browser fetches six files at a
// time and each takes a whole trip to the server (0.3 to 0.9 s), so All Students' 31 files took five or six trips before its rows
// could be drawn. Scripts the page names one after another, each a plain <script src="x.js"></script>, are now sent as one file
// (b-<fingerprint>.js), kept by the browser for a year like any other: the same files, in the same order, each run on its own (an
// error in one is reported and the next still runs, as with separate files). A group ends after a script that writes into the page
// while it is read (document.write, document.currentScript: header.js writes the Chrome look in just after itself), so whatever it
// writes lands where it did. A script with anything more on its line (data-early, defer) stays on its own line, and so do pages
// without the menu (the login page, the public booking page). The page's HTML on disk is unchanged; this is done as it is served.
const JS_TYPE = 'text/javascript; charset=utf-8';
const CSS_TYPE = 'text/css; charset=utf-8';
// Whether a style sheet, as it is sent, ends with every block, string and comment it opens closed: only such a sheet is joined with the
// next one, so no rule of one can run into the next (each sheet is read on its own by the browser otherwise).
function closedCss(css) {
  let depth = 0;
  for (let i = 0; i < css.length; i += 1) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') { const end = css.indexOf('*/', i + 2); if (end === -1) return false; i = end + 1; }
    else if (c === '"' || c === "'") { let j = i + 1; while (j < css.length && css[j] !== c) { if (css[j] === '\\') j += 1; else if (css[j] === '\n') return false; j += 1; } if (j >= css.length) return false; i = j; }
    else if (c === '\\') i += 1;
    else if (c === '{') depth += 1;
    else if (c === '}') { depth -= 1; if (depth < 0) return false; }
  }
  return depth === 0;
}
function joinedSource(files) {
  return Buffer.from(files.map(([f, code]) => `/* ${f} */\ntry {\n${code}\n} catch (e) { setTimeout(function () { throw e; }); }\n`).join(''), 'utf8');
}

function createStaticServer(root, publicFiles, options = {}) {
  const cache = new Map(); // name -> { data, gz, br, hash, fingerprint }
  const joined = new Map(); // '/b-<fingerprint>.js' -> entry (speed 3)
  const joinedCss = new Map(); // '/c-<fingerprint>.css' -> entry (speed, 7 Dec 2026)
  // A script the page names: its text as it is served, or null when this server does not serve it.
  function scriptText(f) {
    try {
      if (publicFiles['/' + f] && /javascript/.test(publicFiles['/' + f])) return load('/' + f).data.toString('utf8');
      if (SHARED_FILES['/' + f] && /javascript/.test(SHARED_FILES['/' + f])) return readStaticFile(path.join(__dirname, f), SHARED_FILES['/' + f]).data.toString('utf8');
    } catch (e) { /* named as it was */ }
    return null;
  }
  function joinScripts(html) {
    if (!/\bsrc="header\.js\?v=/.test(html)) return html;
    return html.replace(/(?:<script src="[\w.-]+\.js\?v=[\w-]+"><\/script>[ \t]*\r?\n?)+/g, (run) => {
      const tags = run.match(/<script src="[\w.-]+\.js\?v=[\w-]+"><\/script>[ \t]*\r?\n?/g);
      let out = '';
      let group = []; // [file, code, tag]
      const flush = () => {
        if (group.length === 1) out += group[0][2];
        else if (group.length > 1) {
          const entry = staticEntry(joinedSource(group), JS_TYPE);
          joined.set('/b-' + entry.fingerprint + '.js', entry);
          out += `<script src="b-${entry.fingerprint}.js?v=${entry.fingerprint}"></script>\n`;
        }
        group = [];
      };
      for (const tag of tags) {
        const f = /src="([\w.-]+\.js)\?/.exec(tag)[1];
        const code = scriptText(f);
        // A script that declares a name at its top level (activity.js) stays a file of its own: wrapped, the name would not reach the
        // scripts after it.
        if (code == null || /^(?:const|let|class|var|function|async function)\s/m.test(code)) { flush(); out += tag; continue; }
        group.push([f, code, tag]);
        if (/document\.write|document\.currentScript/.test(code)) flush();
      }
      flush();
      return out;
    });
  }
  // Speed (7 Dec 2026, night 3): the same for a page's style sheets. On live every file costs a whole trip over HTTP/1.1 (six at a
  // time), and All Students named six sheets of its own before its scripts could run, the card seven. Style sheets the page links one
  // after another (each a plain <link rel="stylesheet" href="x.css?v=...">, with only comments, a "render after" marker or a preload
  // between them) are sent as one file, c-<fingerprint>.css, kept for a year: the files exactly as each was sent, in the same order,
  // so every rule wins and loses as before (one sheet after another is read as one sheet in that order). data-css names the files in
  // it (card-drawer.js looks for portal.css there). A sheet that does not close everything it opens is never joined.
  function styleText(f) {
    try {
      if (publicFiles['/' + f] && /css/.test(publicFiles['/' + f])) return load('/' + f).data.toString('utf8');
      if (SHARED_FILES['/' + f] && /css/.test(SHARED_FILES['/' + f])) return readStaticFile(path.join(__dirname, f), SHARED_FILES['/' + f]).data.toString('utf8');
    } catch (e) { /* named as it was */ }
    return null;
  }
  // Only where the server says so (options.joinStyles: the portal's own pages). The Incentive page is served behind its own password,
  // and while it is locked only its page and the shared files reach the browser, so its sheets stay as they are.
  function joinStyles(html) {
    if (!options.joinStyles || !/\bsrc="header\.js\?v=/.test(html)) return html;
    const LINK = /^<link rel="stylesheet" href="([\w.-]+\.css)\?v=[\w-]+" \/>$/;
    const ASIDE = /^(?:<!--[\s\S]*?-->|<link rel="(?:expect|preload)" [^>]*>)$/;
    return html.replace(/<link rel="stylesheet" href="[\w.-]+\.css\?v=[\w-]+" \/>(?:\s*(?:<!--[\s\S]*?-->|<link rel="(?:expect|preload|stylesheet)" [^>]*>))*/g, (run) => {
      const parts = run.match(/<!--[\s\S]*?-->|<link [^>]*>/g);
      let out = '';
      let group = []; // [file, css, tag]
      let aside = [];
      const flush = () => {
        if (group.length === 1) out += group[0][2];
        else if (group.length > 1) {
          const css = Buffer.from(group.map(([, text]) => text).join('\n'), 'utf8');
          const entry = staticEntry(css, CSS_TYPE, css, true);
          joinedCss.set('/c-' + entry.fingerprint + '.css', entry);
          out += `<link rel="stylesheet" href="c-${entry.fingerprint}.css?v=${entry.fingerprint}" data-css="${group.map(([f]) => f).join(' ')}" />`;
        }
        if (group.length) out += '\n';
        out += aside.join('\n') + (aside.length ? '\n' : '');
        group = []; aside = [];
      };
      for (const part of parts) {
        const m = LINK.exec(part);
        if (!m) { if (ASIDE.test(part)) aside.push(part); else { flush(); out += part + '\n'; } continue; }
        const css = styleText(m[1]);
        if (css == null || !closedCss(css)) { flush(); out += part + '\n'; continue; }
        group.push([m[1], css, part]);
      }
      flush();
      return out.replace(/\n$/, '');
    });
  }
  // <link rel="prefetch" data-scripts-of="student.html" />: the scripts that page loads, as it loads them (joined or not), fetched
  // early at the lowest priority; those this page loads itself are left out. Since 7 Dec 2026 its joined style sheets too.
  function prefetchScriptsOf(html) {
    return html.replace(/<link rel="prefetch" data-scripts-of="([\w.-]+\.html)" \/>/g, (whole, page) => {
      let other = '';
      try { other = publicFiles['/' + page] ? load('/' + page).data.toString('utf8') : ''; } catch (e) { other = ''; }
      const mine = new Set([...html.matchAll(/<script src="([^"]+)"/g), ...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]));
      const styles = [...other.matchAll(/<link rel="stylesheet" href="(c-[^"]+)"/g)].map((m) => m[1]).filter((href) => !mine.has(href))
        .map((href) => `<link rel="prefetch" href="${href}" as="style" />`);
      return styles.join('') + [...other.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]).filter((src) => !mine.has(src))
        .map((src) => `<link rel="prefetch" href="${src}" as="script" />`).join('');
    });
  }
  function load(name) {
    if (cache.has(name)) return cache.get(name);
    const type = publicFiles[name];
    const file = path.join(root, name.slice(1));
    if (!/html/.test(type)) {
      const entry = readStaticFile(file, type);
      cache.set(name, entry);
      return entry;
    }
    const raw = fs.readFileSync(file);
    // "app.js" becomes "app.js?v=3fa9c2..." for every asset this server serves.
    const data = Buffer.from(raw.toString('utf8').replace(/\b(src|href)="([\w.-]+\.(?:js|css|png))"/g, (whole, attr, f) => {
      if ('/' + f === name) return whole;
      try {
        if (publicFiles['/' + f]) return `${attr}="${f}?v=${load('/' + f).fingerprint}"`;
        if (SHARED_FILES['/' + f]) return `${attr}="${f}?v=${readStaticFile(path.join(__dirname, f), SHARED_FILES['/' + f]).fingerprint}"`; // a file in shared/
      } catch (e) { /* left as it was */ }
      return whole;
    }).replace(/<\/head>/i, (end) => earlyFetches(raw.toString('utf8')) + end), 'utf8');
    const entry = staticEntry(raw, type, Buffer.from(prefetchScriptsOf(joinScripts(joinStyles(data.toString('utf8')))), 'utf8'));
    cache.set(name, entry);
    return entry;
  }
  // A file that cannot be read at the start is "Not found" until the next start: like every other file, it is never taken from a
  // later upload.
  Object.keys(publicFiles).forEach((name) => { try { load(name); } catch (e) { /* answered with 404 */ } });
  function serveStatic(req, res) {
    const [urlPath, query = ''] = req.url.split('?');
    const name = urlPath === '/' ? '/index.html' : urlPath;
    const type = publicFiles[name] || (joined.has(name) ? JS_TYPE : joinedCss.has(name) ? CSS_TYPE : undefined);
    const file = publicFiles[name] ? cache.get(name) : joined.get(name) || joinedCss.get(name) || null;
    if (!file) return send(res, 404, 'Not found');
    // A font never changes under its name (a new font gets a new name), so it is kept for a year too: every page then draws its
    // text in the same font from the first moment, instead of a stand-in font that is swapped a moment later (the menu seemed to
    // shrink and grow on each page change on a slow connection).
    const fingerprinted = (/(^|&)v=/.test(query) || /^font\//.test(type)) && !/html/.test(type);
    let encoding = '';
    if (file.br && acceptsEncoding(req, 'br')) encoding = 'br';
    else if (file.gz && acceptsEncoding(req, 'gzip')) encoding = 'gzip';
    const etag = `"${file.hash}${encoding === 'br' ? '.br' : encoding === 'gzip' ? '.gz' : ''}"`;
    const headers = { 'Content-Type': type, 'Cache-Control': fingerprinted ? 'public, max-age=31536000, immutable' : 'no-cache', ETag: etag, Vary: 'Accept-Encoding' };
    if (etagMatches(req.headers['if-none-match'], file.hash)) return send(res, 304, null, headers);
    if (encoding) headers['Content-Encoding'] = encoding;
    send(res, 200, encoding === 'br' ? file.br : encoding === 'gzip' ? file.gz : file.data, headers);
  }
  // A page's HTML as it is served (with its files' fingerprints), for a page sent with its first answers in it (early-answers.js).
  serveStatic.page = (name) => { const e = /html/.test(publicFiles[name] || '') ? cache.get(name) : null; return e ? e.data.toString('utf8') : null; };
  return serveStatic;
}

// Reads a JSON request body, rejecting with statusCode 413 past maxBytes and 400 for bad JSON.
// The request body as it is (an uploaded file), refused past maxBytes with a 413.
function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let failed = false;
    req.on('data', (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > maxBytes) { failed = true; const err = new Error('Payload too large'); err.statusCode = 413; reject(err); req.resume(); return; } // the rest is drained, not kept
      chunks.push(chunk);
    });
    req.on('end', () => { if (!failed) resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });
}

// The request body as JSON. Every request here sends an object: anything else that is valid JSON (null, a list, a number)
// counts as empty, so no handler has to guard against it (a null body once stopped the whole server).
async function readJSONBody(req, maxBytes) {
  const body = (await readRawBody(req, maxBytes)).toString('utf8');
  try {
    const parsed = body ? JSON.parse(body) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    const err = new Error('invalid JSON');
    err.statusCode = 400;
    throw err;
  }
}

// The twice-a-week reading (the Navitas toolkit): due on a Monday or a Thursday from 2 a.m. office time, once that
// day; never more than 4 days without a good reading; a failed try is not repeated within 3 hours. `runs` is newest first.
function twiceAWeekDue(runs, date = new Date()) {
  const lastGood = ((runs || []).find((r) => r.ok) || {}).at;
  const lastTry = ((runs || [])[0] || {}).at;
  if (lastTry && date.getTime() - Date.parse(lastTry) < 3 * 3600000) return false;
  if (!lastGood) return true;
  if (date.getTime() - Date.parse(lastGood) > 4 * 86400000) return true;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, weekday: 'short', hour: '2-digit', hourCycle: 'h23' }).formatToParts(date).map((x) => [x.type, x.value]));
  return ['Mon', 'Thu'].includes(p.weekday) && Number(p.hour) >= 2 && localDate(new Date(lastGood)) !== localDate(date);
}

// Writes to a temporary file and renames it into place, so a crash mid-write, or another process
// reading the file at that moment, never sees half a file.
// Writes to a temporary file of its own (two writers at once never share one), flushes it to the disk, then
// swaps it in, so a crash or power cut leaves either the old file or the new one, never half of one.
function writeFileAtomic(file, text) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'w', 0o600); // private to the person running the server: other accounts on a shared host cannot read it
    try {
      fs.writeFileSync(fd, text);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (e2) { /* never made */ }
    throw e;
  }
  try { // the rename itself, on disk
    const dirFd = fs.openSync(path.dirname(file), 'r');
    try { fs.fsyncSync(dirFd); } finally { fs.closeSync(dirFd); }
  } catch (e) { /* not supported here (e.g. Windows): the rename has still happened */ }
}

// Adds one line to a record file (activity.jsonl, message-log.jsonl). A line cut short by a full disk is taken off again (7 Dec 2026):
// left there, the next line would be written onto the end of it and be lost as well, as one damaged line.
function appendLine(file, line) {
  let before = 0;
  try { before = fs.statSync(file).size; } catch (e) { before = 0; }
  try {
    fs.appendFileSync(file, line, { mode: 0o600 });
  } catch (e) {
    try { if (fs.statSync(file).size > before) fs.truncateSync(file, before); } catch (e2) { /* nothing written, or cannot be undone */ }
    throw e;
  }
}

// The same, without holding up the server while the data goes to the disk. `stillWanted()` is asked just before the swap: when a
// newer copy was written meanwhile (a stop writes its own at once), this one is thrown away instead of replacing it. The check and
// the swap run in one go, so nothing can be written between them. Resolves true when the file was replaced.
async function writeFileAtomicAsync(file, data, stillWanted = () => true) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    const handle = await fs.promises.open(tmp, 'w', 0o600);
    try {
      await handle.writeFile(data);
      await handle.sync();
    } finally {
      await handle.close();
    }
    if (!stillWanted()) { await fs.promises.unlink(tmp).catch(() => {}); return false; }
    fs.renameSync(tmp, file);
  } catch (e) {
    await fs.promises.unlink(tmp).catch(() => {});
    throw e;
  }
  try {
    const dir = await fs.promises.open(path.dirname(file), 'r');
    try { await dir.sync(); } finally { await dir.close(); }
  } catch (e) { /* not supported here (e.g. Windows): the rename has still happened */ }
  return true;
}

// Once a day, before the first save of that day, copies the file into <dataDir>/backups/<prefix>-YYYY-MM-DD.json.gz
// and keeps the latest 60, so there's something to restore from beyond the last save. The copies are compressed (60 plain
// copies of each file came to some 320 MB at 3,000 students); plain .json copies made before are still read (dailyCopies,
// readDailyCopy) and count towards the 60 until they age out.
const dailyCopyPattern = (prefix) => new RegExp(`^${String(prefix).replace(/[^\w-]/g, '\\$&')}-(\\d{4}-\\d{2}-\\d{2})\\.json(?:\\.gz)?$`);
function snapshotDaily(file, dataDir, prefix, date = new Date()) {
  try {
    if (!fs.existsSync(file)) return;
    const dir = path.join(dataDir, 'backups');
    const target = path.join(dir, `${prefix}-${localDate(date)}.json`);
    if (fs.existsSync(target + '.gz') || fs.existsSync(target)) return;
    fs.mkdirSync(dir, { recursive: true });
    writeFileAtomic(target + '.gz', zlib.gzipSync(fs.readFileSync(file), { level: 6 })); // whole or not at all: a half-made copy never blocks the day's copy
    const re = dailyCopyPattern(prefix);
    fs.readdirSync(dir)
      .filter((f) => re.test(f))
      .sort()
      .slice(0, -60)
      .forEach((f) => fs.unlinkSync(path.join(dir, f)));
  } catch (e) {
    console.error('[backup]', e.message); // never block a save over a backup problem
  }
}

// The daily copies of one file in <dataDir>/backups, newest first: [{ day, file }], compressed and plain ones alike.
function dailyCopies(dataDir, prefix) {
  const dir = path.join(dataDir, 'backups');
  const re = dailyCopyPattern(prefix);
  let names = [];
  try { names = fs.readdirSync(dir).filter((f) => re.test(f)); } catch (e) { return []; }
  return names.map((f) => ({ day: re.exec(f)[1], file: path.join(dir, f) }))
    .sort((a, b) => b.day.localeCompare(a.day) || (b.file.endsWith('.gz') ? 1 : 0) - (a.file.endsWith('.gz') ? 1 : 0));
}

// The text of one daily copy, whichever form it was kept in. Throws when it cannot be read.
function readDailyCopy(file) {
  const raw = fs.readFileSync(file);
  return (file.endsWith('.gz') ? zlib.gunzipSync(raw) : raw).toString('utf8');
}

module.exports = {
  readRawBody,
  brotliLater,
  stopBackgroundWork,
  twiceAWeekDue,
  SECURITY_HEADERS,
  TIME_ZONE,
  localDate,
  send,
  compressedOnce,
  answerEncoding,
  sendJSON,
  safeEqual,
  isSecureRequest,
  clientIp,
  createActivityLog,
  activityCategory,
  describeDevice,
  createStaticServer,
  stripCssComments,
  acceptsEncoding,
  etagMatches,
  SHARED_FILES,
  PUBLIC_SHARED,
  readJSONBody,
  writeFileAtomic,
  writeFileAtomicAsync,
  appendLine,
  snapshotDaily,
  dailyCopies,
  readDailyCopy,
};
