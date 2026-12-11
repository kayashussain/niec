// Study Info Centre (agentsic.com), a B2B partner, read with the login saved on its B2B card (the owner, 11 Dec 2026: "we cannot give
// up ... find an answer how to log in to that system"; proposed answer 99, CLAUDE.md).
//
// How Study Info Centre's portal signs in (read from its own page script, 11 Dec 2026): GraphQL at /graphql/v1/.
//   tokenAuth(email, password)          gives a token (JWT, a few minutes) and a refresh token. From a device it has not seen it gives
//                                       no token but "New Login Detected! Device verification code required!" and emails a 6-character
//                                       code to the login's own inbox, valid 15 minutes.
//   mfaEmail(email, code)               the code; the same device, from the same address, must send it (a code sent from another
//                                       address was answered "expired" and then "No pending verification found").
//   refreshToken(refreshToken)          a new token from the refresh token.
// Every request names the device (X-Client-Device-Id, a uuid v4 the portal keeps in the browser), and once signed in carries
// "Authorization: JWT <token>". The course search is POST /api/sic-proxy/fetch-course/?page=N&per_page=M with the filters as JSON
// ({ location: "United Kingdom" }), answered { data: [course...], meta: { total, last_pages } }.
//
// So the portal signs in from this server (one fixed address) with one device id kept here, and only when Admin starts it:
//   1. Admin presses "Connect Study Info Centre" on the partner's page (Contacts and login). The server calls tokenAuth.
//   2. If a code is asked, the page shows "Enter the 6-character code Study Info Centre emailed to <the card's email>"; Admin types it,
//      the server sends it with mfaEmail (same device id, same server), then calls tokenAuth again.
//   3. The token and the refresh token are kept sealed (secret-box.js, as the portal passwords), with the device id, in
//      sic-connection.json in the data folder. Nothing is read on a schedule until this has been done.
// The Thursday partner refresh and Read now then read every UK course (partner-refresh.js maps them into Universities). Only
// searches are sent: nothing is applied for, changed or sent at Study Info Centre. One request a second; a fault stops the reading.
//
// Nothing here prints or keeps a password, a token or a code anywhere but sealed in that file.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createSecretBox } = require('./secret-box');
const { writeFileAtomic } = require('../shared/server-utils');

const BASE = 'https://agentsic.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
const PARTNER = 'Study Info Centre';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const CODE = /^[A-Za-z0-9]{6}$/;
const ASK_EVERY_MS = 60 * 1000; // a new sign-in (which emails a new code) at most once a minute

// The documents as the portal's own page sends them (only the fields used are asked for).
const Q = {
  signIn: 'mutation tokenAuth($email: String!, $password: String!) {\n  tokenAuth(email: $email, password: $password) {\n    success\n    errors\n    token\n    refreshToken\n    isTerminatedAgent\n  }\n}',
  verify: 'mutation VerifyDeviceEmailMutation($email: String!, $code: String!) {\n  mfaEmail(email: $email, code: $code) {\n    success\n    __typename\n  }\n}',
  refresh: 'mutation RefreshToken($refreshToken: String!) {\n  refreshToken(refreshToken: $refreshToken) {\n    token\n    refreshToken\n  }\n}',
};

// The Study Info Centre card: by its name, or by its portal's address.
const isSic = (card) => Boolean(card && (/study\s*info\s*cent(re|er)/i.test(String(card.name || '')) || /(^|\/\/|\.)agentsic\.com/i.test(String(card.applyPortal || ''))));

// What the portal said, in one sentence: its errors come as a text, or an object with a message or an error.
function said(json) {
  const errs = [...((json && json.errors) || []), ...(((json && json.data && json.data.tokenAuth) || {}).errors ? [].concat(json.data.tokenAuth.errors) : [])];
  for (const e of errs) {
    const m = e && typeof e === 'object' && 'message' in e ? e.message : e;
    if (typeof m === 'string' && m.trim()) return { text: m.trim(), raw: e };
    if (m && typeof m === 'object') {
      const t = m.message || m.error || (Array.isArray(m.nonFieldErrors) && m.nonFieldErrors[0] && m.nonFieldErrors[0].message) || '';
      if (t) return { text: String(t).trim(), raw: m };
      const first = Object.values(m).flat().find((x) => typeof x === 'string' || (x && x.message));
      if (first) return { text: String(first.message || first).trim(), raw: m };
    }
  }
  return { text: '', raw: null };
}
const cut = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 200);
const marked = (message, mark) => Object.assign(new Error(message), mark);
// The seconds a JWT has left (its "exp"), or null when it cannot be read.
function secondsLeft(token, now) {
  try {
    const p = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8'));
    return Number.isFinite(p.exp) ? p.exp - Math.floor(now.getTime() / 1000) : null;
  } catch (e) { return null; }
}

function createSicReader({ dir, b2b, fetchImpl = (url, opts = {}) => fetch(url, { signal: AbortSignal.timeout(30000), ...opts }), now = () => new Date(), base = BASE, wait = (ms) => new Promise((r) => setTimeout(r, ms)), pauseMs = 1000 }) {
  const file = path.join(dir, 'sic-connection.json');
  const box = createSecretBox(dir);
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e) { return {}; } };
  const write = (d) => writeFileAtomic(file, JSON.stringify(d, null, 1));
  const update = (fn) => { const d = read(); const n = fn({ ...d }) || d; write(n); return n; };
  const card = () => { try { return (b2b.all() || []).find(isSic) || null; } catch (e) { return null; } };
  const loginOf = () => { const c = card(); return c && c.applyUser && c.applyPassword ? { email: String(c.applyUser).trim(), pass: String(c.applyPassword) } : null; };
  // One device for good: made the first time it is needed, kept with the connection (a new one would ask for a new code).
  function deviceId() {
    const d = read();
    if (UUID.test(String(d.deviceId || ''))) return d.deviceId;
    const id = crypto.randomUUID();
    update((x) => ({ ...x, deviceId: id }));
    return id;
  }
  const open = (v) => { const t = box.open(v || ''); return t === null ? '' : t; };

  async function gql(operationName, query, variables, token = '') {
    let r;
    try {
      r = await fetchImpl(`${base}/graphql/v1/`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA, Origin: base, Referer: `${base}/`, 'X-Client-Device-Id': deviceId(), ...(token ? { authorization: `JWT ${token}` } : {}) }, body: JSON.stringify({ operationName, variables, query }) });
    } catch (e) { throw marked(`Study Info Centre could not be reached (${cut(e && e.message)}).`, { network: true }); }
    if (r.status >= 500) throw marked(`Study Info Centre answered ${r.status} (a fault on its website).`, { site: true });
    const json = await r.json().catch(() => null);
    if (!json || typeof json !== 'object') throw marked(`Study Info Centre answered ${r.status} with a page in place of the data (its sign-in may have changed).`, { pageChanged: true });
    return { status: r.status, json };
  }
  const keepTokens = (token, refreshToken, by) => update((x) => ({ ...x, token: box.seal(token), refreshToken: refreshToken ? box.seal(refreshToken) : (x.refreshToken || ''), tokenAt: now().toISOString(), ...(by ? { connectedAt: now().toISOString(), connectedBy: by } : {}), pending: null, needsCode: false, problem: '' }));

  // Sign in with the login on the card. { state: 'connected' } or { state: 'code', email, expiresIn }; a refused login, a terminated
  // account or a changed sign-in throws, marked (loginRefused, pageChanged, network, site).
  async function signIn(by = '') {
    const l = loginOf();
    if (!l) throw marked('No login is saved on the Study Info Centre B2B card (its username and password).', { noLogin: true });
    const { json } = await gql('tokenAuth', Q.signIn, { email: l.email, password: l.pass });
    const t = (json.data && json.data.tokenAuth) || null;
    if (t && t.token) { keepTokens(t.token, t.refreshToken, by || 'Study Info Centre reading'); return { state: 'connected' }; }
    const s = said(json);
    const raw = s.raw && typeof s.raw === 'object' ? s.raw : {};
    if (raw.is_device_verified === false || /verification code|device verification|new login detected/i.test(s.text)) {
      const secs = Number(raw.expires_in_seconds) > 0 ? Number(raw.expires_in_seconds) : 900;
      update((x) => ({ ...x, pending: { email: l.email, at: now().toISOString(), expiresAt: new Date(now().getTime() + secs * 1000).toISOString() }, needsCode: true }));
      return { state: 'code', email: l.email, expiresIn: secs };
    }
    if (t && t.isTerminatedAgent) throw marked('Study Info Centre says this agent account has been ended (terminated). Ask Study Info Centre about the account.', { loginRefused: true });
    if (/credential|password|invalid|incorrect|not (found|exist)|inactive|disabled|locked/i.test(s.text)) throw marked(`Study Info Centre did not accept the login saved on its B2B card ("${cut(s.text)}").`, { loginRefused: true });
    throw marked(`Study Info Centre did not sign in${s.text ? ` ("${cut(s.text)}")` : ''}.`, { pageChanged: !s.text });
  }

  // Admin's Connect: sign in now (at most once a minute, as each sign-in from a new device emails a code).
  async function connect(by) {
    const d = read();
    const last = Date.parse(d.lastAsk || '') || 0;
    const left = Math.ceil((last + ASK_EVERY_MS - now().getTime()) / 1000);
    if (left > 0) throw marked(`Please wait ${left} second${left === 1 ? '' : 's'} before asking Study Info Centre again (a new code is sent each time).`, { tooSoon: true, wait: left });
    update((x) => ({ ...x, lastAsk: now().toISOString() }));
    return signIn(by);
  }

  // The code from the email: sent with the same device id from this server, then the sign-in again.
  async function verify(code, by) {
    const c = String(code || '').replace(/[\s-]/g, '').toUpperCase();
    if (!CODE.test(c)) throw marked('The code is 6 letters or numbers, as in the email from Study Info Centre.', { badCode: true });
    const d = read();
    const p = d.pending;
    if (!p || !p.email) throw marked('No code is waiting. Press Connect Study Info Centre first; it emails a new code.', { expired: true });
    if (Date.parse(p.expiresAt || '') < now().getTime()) throw marked('This code has expired (a code lasts 15 minutes). Ask for a new code.', { expired: true });
    const { json } = await gql('VerifyDeviceEmailMutation', Q.verify, { email: p.email, code: c });
    const ok = json.data && json.data.mfaEmail && json.data.mfaEmail.success;
    if (!ok) {
      const s = said(json);
      if (/expired|no pending|resend/i.test(s.text)) { update((x) => ({ ...x, pending: null })); throw marked('Study Info Centre says this code has expired. Ask for a new code.', { expired: true }); }
      throw marked(`Study Info Centre did not take the code${s.text ? ` ("${cut(s.text)}")` : ''}. Check it and try again.`, { wrongCode: true });
    }
    update((x) => ({ ...x, pending: null, verifiedAt: now().toISOString() }));
    const again = await signIn(by);
    if (again.state !== 'connected') throw marked('Study Info Centre took the code but asked for another one. Ask for a new code; if it happens again, the portal needs a look.', { expired: true });
    return again;
  }

  // A token good for at least a minute: the kept one, a refreshed one, or a new sign-in (a device verified before needs no code). A
  // sign-in that asks for a code stops the reading (needsCode): Admin connects again from the partner's page.
  async function token({ force = false } = {}) {
    const d = read();
    const kept = open(d.token);
    const left = kept ? secondsLeft(kept, now()) : null;
    if (kept && !force && (left === null ? now().getTime() - (Date.parse(d.tokenAt || '') || 0) < 4 * 60000 : left > 60)) return kept;
    const rt = open(d.refreshToken);
    if (rt) {
      try {
        const { json } = await gql('RefreshToken', Q.refresh, { refreshToken: rt });
        const r = json.data && json.data.refreshToken;
        if (r && r.token) { keepTokens(r.token, r.refreshToken || rt); return r.token; }
      } catch (e) { if (e.network || e.site) throw e; }
    }
    const s = await signIn();
    if (s.state === 'connected') return open(read().token);
    throw marked(`Study Info Centre asks for a new code (sent to ${s.email}). Open Partners, Study Info Centre, Contacts and login, and press Connect Study Info Centre.`, { needsCode: true });
  }

  // Every UK course of every intake month, page by page (the owner, 11 Dec 2026: "make the university section more strong"): the country
  // only, no intake filter, a hundred a page (about 115 pages), a pause between pages. Each page is tried 3 times with a growing wait;
  // a page that still fails is noted and passed over (it never fails the reading). Five pages failing in a row stop the reading for
  // now: what was read is kept in sic-progress.json in the data folder and the next reading (within 3 days) goes on from there. A
  // session no longer accepted is renewed (a code asked for stops it: Admin connects again).
  // Returns { courses, pages, lastPage, failedPages, stopped, resumedFrom }.
  const progressFile = path.join(dir, 'sic-progress.json');
  async function readCourses({ perPage = 100, maxPages = 400, filters = { location: 'United Kingdom' }, tries = 3, backoffMs = [2000, 5000, 10000], stopAfter = 5 } = {}) {
    let t = await token();
    let prog = null;
    try { prog = JSON.parse(fs.readFileSync(progressFile, 'utf8')); } catch (e) { prog = null; }
    const fresh = prog && prog.perPage === perPage && JSON.stringify(prog.filters) === JSON.stringify(filters) && now().getTime() - Date.parse(prog.startedAt || '') < 3 * 86400000 && Array.isArray(prog.courses);
    const st = fresh ? prog : { startedAt: now().toISOString(), perPage, filters, nextPage: 1, lastPage: 0, courses: [], failedPages: [] };
    const resumedFrom = fresh ? st.nextPage : 0;
    const save = () => { try { writeFileAtomic(progressFile, JSON.stringify(st)); } catch (e) { /* the reading goes on */ } };
    let inRow = 0;
    let stopped = false;
    let first = true;
    for (let page = st.nextPage; page <= maxPages && (!st.lastPage || page <= st.lastPage); page += 1) {
      let got = null;
      let lastErr = null;
      for (let k = 0; k < tries && !got; k += 1) {
        if (!first) await wait(k ? backoffMs[Math.min(k - 1, backoffMs.length - 1)] : pauseMs);
        first = false;
        try {
          let r = await fetchImpl(`${base}/api/sic-proxy/fetch-course/?page=${page}&per_page=${perPage}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA, Origin: base, Referer: `${base}/dashboard/course-search`, 'X-Client-Device-Id': deviceId(), Authorization: `JWT ${t}` }, body: JSON.stringify(filters) });
          let json = await r.json().catch(() => null);
          if (r.status === 401 || r.status === 403 || /authenticat/i.test(String((json && (json.error || json.detail)) || ''))) {
            t = await token({ force: true }); // a code asked for throws (needsCode) and stops the reading, progress kept
            r = await fetchImpl(`${base}/api/sic-proxy/fetch-course/?page=${page}&per_page=${perPage}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA, Origin: base, Referer: `${base}/dashboard/course-search`, 'X-Client-Device-Id': deviceId(), Authorization: `JWT ${t}` }, body: JSON.stringify(filters) });
            json = await r.json().catch(() => null);
          }
          if (!r.ok) throw marked(`Study Info Centre answered ${r.status} to the course search${json && (json.error || json.detail) ? ` ("${cut(json.error || json.detail)}")` : ''}.`, { site: r.status >= 500 });
          if (!json || !Array.isArray(json.data)) throw marked('Study Info Centre sent back a page in place of the course list (its course search may have changed).', { pageChanged: true });
          got = json;
        } catch (e) {
          if (e.needsCode || e.noLogin || e.loginRefused) { st.nextPage = page; save(); throw e; }
          lastErr = e;
        }
      }
      if (!got) {
        st.failedPages = [...new Set([...st.failedPages, page])];
        inRow += 1;
        if (inRow >= stopAfter) { st.nextPage = page - inRow + 1; st.failedPages = st.failedPages.filter((x) => x < st.nextPage); st.lastError = String((lastErr && lastErr.message) || ''); save(); stopped = true; break; }
        continue;
      }
      inRow = 0;
      st.courses.push(...got.data);
      st.lastPage = Number(got.meta && (got.meta.last_pages || got.meta.last_page)) || st.lastPage || 0;
      st.nextPage = page + 1;
      if (page % 10 === 0) save();
      if (!got.data.length) break;
    }
    const out = { courses: st.courses, pages: st.lastPage || st.nextPage - 1, lastPage: st.lastPage, failedPages: st.failedPages, stopped, resumedFrom, ...(stopped ? { error: st.lastError } : {}) };
    if (!stopped) { try { fs.unlinkSync(progressFile); } catch (e) { /* none kept */ } }
    if (stopped && !st.courses.length) throw marked(`Study Info Centre's course search could not be read (${cut(st.lastError)}).`, { site: true });
    return out;
  }

  // What the page shows (never a token, a password or a code).
  function status() {
    const d = read();
    const c = card();
    const connected = Boolean(open(d.token) || open(d.refreshToken)) && !d.needsCode;
    const p = d.pending && Date.parse(d.pending.expiresAt || '') > now().getTime() ? d.pending : null;
    const last = Date.parse(d.lastAsk || '') || 0;
    return {
      partner: Boolean(c), partnerId: c ? c.id : '', login: Boolean(loginOf()), email: (loginOf() || {}).email || '',
      state: connected ? 'connected' : p ? 'code' : 'off', codeEmail: p ? p.email : '', codeExpiresAt: p ? p.expiresAt : '',
      connectedAt: d.connectedAt || '', connectedBy: d.connectedBy || '', lastRead: d.lastRead || null, problem: d.problem || '',
      askAgainIn: Math.max(0, Math.ceil((last + ASK_EVERY_MS - now().getTime()) / 1000)),
    };
  }
  const connected = () => status().state === 'connected';
  // The connection given up by Admin: the tokens go, the device id stays (so the portal still knows this server).
  const disconnect = () => update((x) => ({ ...x, token: '', refreshToken: '', pending: null, needsCode: false, connectedAt: '', connectedBy: '' }));
  const markRead = (summary) => update((x) => ({ ...x, lastRead: { at: now().toISOString(), ...summary }, problem: '' }));
  const markProblem = (text, needsCode = false) => update((x) => ({ ...x, problem: cut(text), ...(needsCode ? { needsCode: true } : {}) }));

  // The routes of the Connect window (Admin and the Manager only). Returns true when the request was one of them.
  async function handle(req, res, urlPath, { allowed, sendJSON, readJSONBody, record }) {
    if (!/^\/api\/sic\/(status|connect|verify|disconnect)$/.test(urlPath)) return false;
    if (!allowed(req.user)) { sendJSON(res, 403, { error: 'Only Admin and the Manager connect Study Info Centre.' }); return true; }
    const what = urlPath.split('/').pop();
    if (what === 'status') { if (req.method !== 'GET') { sendJSON(res, 405, { error: 'Not allowed.' }); return true; } sendJSON(res, 200, status()); return true; }
    if (req.method !== 'POST') { sendJSON(res, 405, { error: 'Not allowed.' }); return true; }
    const by = (req.user && (req.user.name || req.user.username)) || 'Admin';
    try {
      if (what === 'connect') {
        const r = await connect(by);
        record(req, r.state === 'connected' ? ['Connected Study Info Centre (signed in with the login on its B2B card)'] : [`Asked Study Info Centre to sign in; it emailed a code to ${r.email}`]);
        sendJSON(res, 200, { ...status(), ...(r.state === 'code' ? { codeEmail: r.email } : {}) });
      } else if (what === 'verify') {
        let body;
        try { body = await readJSONBody(req, 1024); } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
        await verify(body && body.code, by);
        record(req, ['Connected Study Info Centre (the code from its email entered)']);
        sendJSON(res, 200, status());
      } else {
        disconnect();
        record(req, ['Disconnected Study Info Centre (its sign-in kept on this server removed)']);
        sendJSON(res, 200, status());
      }
    } catch (e) {
      const code = e.tooSoon ? 429 : e.noLogin || e.badCode || e.wrongCode || e.expired ? 400 : e.loginRefused ? 400 : 502;
      sendJSON(res, code, { error: e.message, ...(e.expired ? { expired: true } : {}), ...(e.tooSoon ? { wait: e.wait } : {}), ...(e.loginRefused ? { refused: true } : {}), state: status().state });
    }
    return true;
  }

  return { PARTNER, isSic, status, connected, connect, verify, token, readCourses, disconnect, markRead, markProblem, deviceId, handle, card };
}

module.exports = { createSicReader, isSic, said, secondsLeft, PARTNER, QUERIES: Q };
