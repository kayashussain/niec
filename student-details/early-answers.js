// Version 1.5 (speed): a page arrives with the answers to its first questions already inside it.
//
// A page used to arrive, then ask the server its first questions (who is logged in, the badge, Today's list and tasks, the student's
// card ...), and wait a second time for the answers to cross the internet: on an office connection that second wait is as long as the
// first. Now the server answers those questions while it sends the page, and writes the answers into the page, each as it would have
// been sent: the same address, asked with the same login, answered by the same code (the server's own request handler), word for word.
// The page's session.js hands each answer to the page's own script when it asks (shared/session.js, data-early), so nothing in any page
// reads its answers differently.
//
// Only an answer the server gives with "200 OK" is written in; anything else (a login that has run out, an error) is left for the page
// to ask, and to meet, as before. All Students' own data (several megabytes) and its Source list are not written in: the page asks for
// them the moment it arrives, as before. An answer the page does not take within 20 seconds is not used (the page asks the server).
// A page with answers in it is never stored by the browser or anything between (Cache-Control: no-store), the same as the answers.
'use strict';

const IntakeWindow = require('./intake-window');

// Pages that name no list of their own (data-early="page"): their first questions, by the page's file. They are kept for the page by
// session.js like the others (any answer that came inside the page is).
const BY_FILE = {
  '/users.html': ['/api/users', '/api/sessions'],
  '/activity.html': ['/api/activity?limit=100&offset=0'],
  '/events.html': ['/api/activities'],
  '/b2b.html': ['/api/partner-access', '/api/b2b', '/api/direct', '/api/agents', '/api/apply-through', '/api/partners-glance'],
  '/agents.html': ['/api/partner-access', '/api/agents', '/api/direct', '/api/b2b', '/api/apply-through', '/api/partners-glance'],
  '/direct.html': ['/api/partner-access', '/api/direct', '/api/b2b', '/api/agents', '/api/apply-through', '/api/direct-stats', '/api/partners-glance'],
  '/apply-through.html': ['/api/partner-access', '/api/apply-through', '/api/apply-through/compare', '/api/direct', '/api/b2b', '/api/agents'],
  '/interview-guidelines.html': ['/api/guidelines'],
  '/bulk.html': ['/api/my-mail', '/api/templates'],
  '/bulk-add.html': ['/api/card-lists'],
};

// The first questions of each page, by the name the page gives its session.js line (data-early): the same list as shared/session.js
// (askEarly), less All Students' data and Source list. test/speed-1-5-inside.test.js checks each page takes every answer written in.
function questionsFor(page, search, file) {
  if (page === 'page') return ['/api/me', '/api/demo', '/api/tasks/unread', ...(BY_FILE[file] || [])];
  const q = new URLSearchParams(search || '');
  const backup = q.get('backup') || '';
  const id = q.get('id') || '';
  const out = ['/api/me', '/api/demo', '/api/tasks/unread'];
  if (page === 'today') out.push('/api/today', '/api/tasks');
  // All Students: the list of partners, so its columns are measured once; not its Source list, which takes the server longest to work
  // out (it reads every student's card) and only fills a dropdown: written in, it would hold back the page and so the students.
  else if (page === 'sheet') out.push('/api/partner-choices');
  else if (page === 'followup') out.push('/api/followup', '/api/tasks');
  else if (page === 'card') { if (id) out.push('/api/cards/' + encodeURIComponent(id), '/api/card-lists'); }
  // Admin's and the Manager's Dashboard opens on the intake named after "#" in its address, which never reaches the server; the page
  // takes it out of the address as soon as an intake is picked, so it opens with none almost always, and that is the one answered here.
  // (Opened from an old link with an intake in it, the page asks for that intake itself, as before.)
  else if (page === 'dashboard') out.push('/api/dashboard?intake=', '/api/insights?intake=');
  else if (page === 'my-dashboard') out.push('/api/my-dashboard');
  else if (page === 'bookings') out.push('/api/bookings');
  // Universities (version 1.6): the list of the intake named in the address; with none the page first asks which intake.
  else if (page === 'universities') { const code = q.get('intake') || ''; if (!backup && IntakeWindow.byCode(code)) out.push('/api/facts?intake=' + code); out.push('/api/course-watch'); }
  // One university (speed, 6 Dec 2026): its facts, and the courses and course-page warnings the page waits for before it draws
  // (university-page.js start(), the same addresses); where it is applied through is added once the facts name the university (below).
  else if (page === 'university') { const u = q.get('u'); if (u && !backup) out.push('/api/facts/' + encodeURIComponent(u), '/api/fact-courses?university=' + encodeURIComponent(u), '/api/course-watch?university=' + encodeURIComponent(u)); }
  return out;
}

// A stand-in for the answer the handler writes, kept in memory.
function captured(req) {
  let finish;
  const finished = new Promise((resolve) => { finish = resolve; });
  const headers = {};
  const chunks = [];
  const res = {
    req, statusCode: 200, headersSent: false, writableEnded: false, destroyed: false,
    setHeader(k, v) { headers[String(k).toLowerCase()] = v; return res; },
    getHeader(k) { return headers[String(k).toLowerCase()]; },
    getHeaders() { return { ...headers }; },
    hasHeader(k) { return String(k).toLowerCase() in headers; },
    removeHeader(k) { delete headers[String(k).toLowerCase()]; },
    writeHead(status, a, b) {
      const h = typeof a === 'string' ? b : a;
      res.statusCode = status;
      if (h && !Array.isArray(h)) Object.entries(h).forEach(([k, v]) => { headers[k.toLowerCase()] = v; });
      res.headersSent = true;
      return res;
    },
    write(c) { if (c != null && typeof c !== 'function') chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c))); return true; },
    end(c) {
      if (c != null && typeof c !== 'function') chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c)));
      res.writableEnded = true; res.headersSent = true; finish();
      return res;
    },
    on() { return res; }, once() { return res; }, off() { return res; }, removeListener() { return res; }, emit() { return false; },
    flushHeaders() {}, setTimeout() { return res; },
  };
  return { res, headers, chunks, finished };
}

const WAIT_MS = 3000; // an answer not ready by then is left for the page to ask
// One question, asked of the server's own handler with the person's own request (their login cookie, their address), as the browser
// would have asked it. Resolves to the answer's text, or null when it is not a plain "200 OK" JSON answer.
async function askInside(handle, req, url) {
  const sub = Object.create(req);
  sub.method = 'GET';
  sub.url = url;
  const headers = { ...req.headers, accept: 'application/json', 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' };
  delete headers['accept-encoding']; delete headers['if-none-match']; delete headers['if-modified-since']; delete headers.range;
  sub.headers = headers;
  sub.user = undefined; sub.sessionId = undefined; sub.sessionKey = undefined; // found again from the cookie, as for any request
  const out = captured(sub);
  let timer = null;
  try {
    await Promise.race([
      Promise.resolve(handle(sub, out.res)).then(() => out.finished),
      new Promise((resolve) => { timer = setTimeout(resolve, WAIT_MS); }),
    ]);
  } catch (e) { return null; } finally { clearTimeout(timer); }
  if (!out.res.writableEnded || out.res.statusCode !== 200) return null;
  if (!/json/i.test(String(out.headers['content-type'] || '')) || out.headers['content-encoding'] || out.headers['set-cookie']) return null;
  const text = Buffer.concat(out.chunks).toString('utf8');
  return text || null;
}

// The answers written into the page, each in a block the browser never runs (type="application/json"), just before session.js.
// "<" and "/" are written with JSON's own escapes (<, \/), which read back as the same answer: the page's text can then never end
// the block early, and an address inside an answer is never taken for one of the page's own (base-path.js moves those under the folder).
function withAnswers(html, answers) {
  const blocks = answers.filter(([, text]) => text != null)
    .map(([url, text]) => `<script type="application/json" data-early-url="${url.replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`)}">${text.replace(/</g, '\\u003c').replace(/\//g, '\\/')}</script>`)
    .join('');
  if (!blocks) return html;
  const at = html.search(/<script src="session\.js[?"]/);
  return at < 0 ? html : html.slice(0, at) + blocks + html.slice(at);
}

// Speed round 3 (10 Dec 2026): the questions All Students asks the server the moment session.js runs (its students and its Source list)
// are named at the top of the page as well (<link rel="preload" as="fetch">), so the browser asks them as soon as the page arrives. Before,
// session.js could only run once the style sheets and the scripts above it had come: on a first visit over the office line that held the
// students back 1 to 1.5 s, while the server sat idle (live, 10 Dec 2026: the list asked for at 2.4 s, the page at 0.9 s). The answers are
// the same, asked with the same login; session.js hands the page the one the browser asked (the same address, asked the same way).
// Not with ?backup= (an old copy is read from elsewhere) and not for an answer already written into the page.
// Speed round 4 (10 Dec 2026): the same for the other main pages, measured on live (read only) and in the demo. Today, the card, the
// Dashboard, Partners and Events ask nothing late: their first answers already come inside the page (version 1.5). What was still
// asked only after the scripts, and is asked once on every opening, is named here too:
//   Universities (the list): the data readings line (readings-line.js asks /api/readings on every opening, every account: Admin sees a
//     line when a reading fails, the others are told "nothing to show"), and for a branch its own students per university
//     (/api/branch-universities, universities-page.js; 403 for every other account, so named only for a branch: `extra`, server.js).
//   Interview guidelines: the Word guideline the page opens first (the first file of the University it opens on, read as words:
//     /api/guidelines/<id>?view=1), worked out from the list that came inside the page exactly as interview-guidelines-page.js does.
//     A PDF or a picture is shown by the browser in a frame or a picture, not asked by a script, so it is not named.
// Not named, though asked late: the card's list of partners (asked only when the card offers Add application or the application's Edit,
// and only so that window opens at once; the card draws without it), and Universities' intake counts (the question is asked only when
// this tab has no intake chosen, which the server cannot know).
const FETCH_EARLY = { sheet: ['/api/data', '/api/event-tags'], universities: ['/api/readings'] };
function fetchesFor(page, search, extra) {
  const q = new URLSearchParams(search || '');
  if (q.get('backup')) return [];
  return [...(FETCH_EARLY[page] || []), ...(extra || [])];
}
function withEarlyFetches(html, page, search, extra) {
  const urls = fetchesFor(page, search, extra).filter((u) => !html.includes(`data-early-url="${u}"`));
  if (!urls.length) return html;
  const attr = (u) => u.replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`);
  const links = urls.map((u) => `<link rel="preload" href="${attr(u)}" as="fetch" crossorigin data-early-fetch />`).join('\n');
  const m = /<meta charset="[^"]*" \/>\n?/i.exec(html);
  if (!m) return html;
  const at = m.index + m[0].length;
  return html.slice(0, at) + links + '\n' + html.slice(at);
}

// Interview guidelines: the address of the Word guideline the page reads first, or null. The same choice as
// interview-guidelines-page.js (load, uniCard, reader): the University named in the address (?university=, from a task on Today), else
// the first University of the list with a file; its first file in the order of the kinds; read by a script only when it is a Word file.
function firstGuidelineRead(text, search) {
  let data = null;
  try { data = JSON.parse(text || 'null'); } catch (e) { return null; }
  if (!data || !Array.isArray(data.universities) || !Array.isArray(data.files) || !Array.isArray(data.kinds)) return null;
  const filesOf = (name) => data.files.filter((f) => String(f.university).toLowerCase() === String(name).toLowerCase());
  const asked = String(new URLSearchParams(search || '').get('university') || '').trim().toLowerCase();
  let chosen = '';
  if (asked) chosen = (data.universities.find((u) => String(u.name).toLowerCase() === asked) || {}).name || '';
  if (!chosen) chosen = (data.universities.find((u) => filesOf(u.name).length) || {}).name || '';
  if (!chosen) return null;
  const files = filesOf(chosen);
  const ordered = [...data.kinds.flatMap((kind) => files.filter((f) => f.kind === kind)), ...files.filter((f) => !data.kinds.includes(f.kind))];
  const file = ordered[0];
  if (!file || !/^[a-f0-9]{12}$/.test(String(file.id))) return null;
  const type = String(file.type).toUpperCase();
  return type === 'DOC' || type === 'DOCX' ? `/api/guidelines/${file.id}?view=1` : null;
}

// The page's HTML with its first answers in it, or null to send it as it is.
// `more(page)`: questions this person's page asks too (the Mock Team's All Students asks for its four numbers).
async function pageWithAnswers(handle, req, html, search, file, more, early) {
  const page = (/<script src="session\.js[^"]*" data-early="([a-z-]+)"/.exec(html) || [])[1];
  if (!page) return null;
  const urls = [...questionsFor(page, search, file), ...((more && more(page)) || [])];
  const texts = await Promise.all(urls.map((u) => askInside(handle, req, u).catch(() => null)));
  // The Dashboard's partners and chart are for the intake its figures name (dashboard.js: insights' "selected", else the figures').
  if (page === 'dashboard') {
    let selected = '';
    try { const d = JSON.parse(texts[urls.indexOf('/api/dashboard?intake=')] || 'null'); const i = JSON.parse(texts[urls.indexOf('/api/insights?intake=')] || 'null'); selected = (i && i.selected) || (d && d.selected) || ''; } catch (e) { selected = ''; }
    if (selected) {
      const more = ['/api/applicants?intake=' + encodeURIComponent(selected), '/api/trends?intake=' + encodeURIComponent(selected)];
      const got = await Promise.all(more.map((u) => askInside(handle, req, u).catch(() => null)));
      urls.push(...more); texts.push(...got);
    }
  }
  // One university: where it is applied through is asked by its name, as the page asks it (university-page.js), once the facts are read.
  if (page === 'university') {
    const at = urls.findIndex((u) => u.startsWith('/api/facts/'));
    let name = null;
    try { const f = at >= 0 ? JSON.parse(texts[at] || 'null') : null; if (f && typeof f === 'object') name = f.name || ''; } catch (e) { name = null; }
    if (name != null) {
      const u = '/api/apply-through/find?name=' + encodeURIComponent(name);
      urls.push(u); texts.push(await askInside(handle, req, u).catch(() => null));
    }
  }
  if (!texts.some((t) => t != null)) return null;
  // Speed round 4: what this person's page asks late (`early(page)`, server.js), and Interview guidelines' first Word guideline.
  const extra = [...((early && early(page)) || [])];
  if (file === '/interview-guidelines.html') { const read = firstGuidelineRead(texts[urls.indexOf('/api/guidelines')], search); if (read) extra.push(read); }
  return withEarlyFetches(withAnswers(html, urls.map((u, i) => [u, texts[i]])), page, search, extra);
}

module.exports = { questionsFor, pageWithAnswers, withAnswers, askInside, withEarlyFetches, fetchesFor, firstGuidelineRead };
