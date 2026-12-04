// The live readings and whether they still work (version 1.6, D4; the owner, 4 Dec 2026, answer 31: "a live reading that stops
// working is reported to Admin"). Four readings bring data from outside into Universities by themselves:
//   partners  the Thursday partner refresh (partner-refresh.js): Real Dreams (Route2Uni) and Adventus, with the logins on their B2B cards
//   navitas   the Navitas toolkit (navitas-toolkit.js): a shared Google Sheet, Monday and Thursday
//   sitemaps  the course page links (course-sitemap.js): each university's own sitemap, every 4 days
//   watch     the course page check (course-watch.js): each saved course page opened about once a week, a slice every 6 hours
// Each run is reported here (`ran`), and `check` looks every half hour whether a reading is overdue. A problem is a login that was
// refused, an error, an answer that came back empty or far smaller than before, or no good run for more than a day after one was due.
//
// What Admin is told, only when something NEW goes wrong (never at every tick):
//   - one notification on the bell (Today), with what happened, since when and what to do;
//   - one email to the office mailbox (Users, email settings), at most one a day for each reading; with no mailbox set up, only the
//     notification;
//   - a line in Activity.
// When the reading works again: one "working again" notification and a line in Activity (no email).
// Nothing here changes any student, university or partner: it only records and tells. Kept in readings-health.json in the data
// folder: for each reading its last run, last good run and the problem (if any), and the last 40 notifications with who has seen them.

const fs = require('fs');
const path = require('path');
const { writeFileAtomic, localDate, TIME_ZONE } = require('../shared/server-utils');

const DAY = 24 * 3600 * 1000;
// Each reading: its name as Admin reads it, what it brings, and how often it runs (a good run more than a day later than this is overdue).
const READINGS = [
  { id: 'partners', name: 'Thursday partner refresh', what: 'Courses, fees and dates read every Thursday from Real Dreams (Route2Uni) and Adventus, with the logins on their B2B cards.', everyDays: 7 },
  { id: 'navitas', name: 'Navitas toolkit reading', what: 'The Navitas colleges read on Monday and Thursday from the Navitas product toolkit (a shared Google Sheet).', everyDays: 4 },
  { id: 'sitemaps', name: 'Course page links', what: "Each course's page found on the university's own website (its sitemap), every 4 days.", everyDays: 4 },
  { id: 'watch', name: 'Course page check', what: 'Each saved course page opened about once a week, a slice every 6 hours, to see it is still there.', everyDays: 1 },
];
const byId = Object.fromEntries(READINGS.map((r) => [r.id, r]));

// A network failure in plain words (Node says "fetch failed", "ECONNRESET" ...).
const NETWORK = /fetch failed|timeout|timed out|abort|ECONN|ENOTFOUND|EAI_AGAIN|socket|network|could not be reached/i;
const plain = (msg) => {
  const m = String(msg || '').trim();
  if (!m) return 'It stopped without saying why.';
  if (NETWORK.test(m)) return `The website could not be reached (${m.slice(0, 120)}).`;
  return m.slice(0, 400);
};
// Which B2B card holds the login a message is about.
const cardOf = (msg) => (/adventus/i.test(msg) ? 'Adventus' : /route2uni|real dreams/i.test(msg) ? 'Real Dreams' : '');

// ---- what each reading's result means: { ok: true } or { ok: false, kind, text, todo } ----
// kind: 'login' (a sign-in refused or no login saved), 'error', 'empty' (nothing came back), 'shrunk' (far less than before), 'overdue'.
function fromPartnerRefresh(out) {
  if (!out) return { ok: false, kind: 'error', text: 'The refresh stopped without a result.', todo: 'Look at Activity for the Thursday refresh; it is tried again within a few hours.' };
  const sessions = out.sessionFailed || [];
  const login = sessions.find((x) => x.login);
  if (login) {
    const card = cardOf(login.message) || login.partner;
    return { ok: false, kind: 'login', text: `The ${login.partner === 'Real Dreams' ? 'Route2Uni (Real Dreams)' : login.partner} login on the ${card} B2B card was refused: ${login.message}`, todo: `Check the username and password on the ${card} card (Partners, B2B partners). The refresh tries again next Thursday; until then Universities keeps what it read last.` };
  }
  if ((out.noLogin || []).length) {
    const p = out.noLogin[0];
    return { ok: false, kind: 'login', text: `No login is saved on the ${p} B2B card, so its universities were not read.`, todo: `Open the ${p} card (Partners, B2B partners) and enter its portal username and password.` };
  }
  if (sessions.length) {
    const s = sessions[0];
    return { ok: false, kind: 'error', text: `${s.partner === 'Real Dreams' ? 'Route2Uni (Real Dreams)' : s.partner} could not be read: ${plain(s.message)}`, todo: 'Usually the partner\'s website was down for a while. It is tried again in about 3 hours; if it keeps failing, check that the portal opens in a browser.' };
  }
  if ((out.shrunk || []).length) return { ok: false, kind: 'shrunk', text: `A partner now lists far fewer courses than before, so those pages were kept as they were: ${out.shrunk.slice(0, 3).join('; ')}.`, todo: 'Open the university in Universities and compare with the partner\'s portal. Nothing was overwritten.' };
  if (out.ok === false) return { ok: false, kind: 'error', text: `Nothing could be read: ${plain((out.failed || [])[0])}`, todo: 'Look at Activity for the Thursday refresh; it is tried again in about 3 hours.' };
  return { ok: true };
}
function fromNavitas(r, before = 0) {
  if (!r) return { ok: false, kind: 'error', text: 'The reading stopped without a result.', todo: 'It is tried again in about 3 hours.' };
  if (r.error) {
    const empty = /no tabs|no uk college/i.test(r.error);
    const shared = /answered (401|403)/.test(r.error);
    return {
      ok: false, kind: empty ? 'empty' : 'error', text: plain(r.error),
      todo: shared ? 'Ask Navitas to share the toolkit sheet as "Anyone with the link can view", or set its new address (NAVITAS_SHEET_ID).'
        : empty ? 'The toolkit sheet came back empty or its layout changed. Open it in a browser; if Navitas moved it, set its new address (NAVITAS_SHEET_ID).'
          : 'It is tried again in about 3 hours. Until then Universities keeps the Navitas colleges as they are.',
    };
  }
  if (before >= 4 && r.colleges < before / 2) return { ok: false, kind: 'shrunk', text: `The toolkit lists ${r.colleges} UK colleges now, ${before} before.`, todo: 'Open the toolkit sheet in a browser and check it. No college page was removed.' };
  return { ok: true };
}
function fromSitemaps(r) {
  if (!r) return { ok: false, kind: 'error', text: 'The reading stopped without a result.', todo: 'It is tried again within 6 hours.' };
  if (r.error) return { ok: false, kind: 'error', text: plain(r.error), todo: 'It is tried again within 6 hours.' };
  if ((r.visited || 0) > 0 && !(r.reached || 0)) return { ok: false, kind: 'empty', text: `None of the ${r.visited} university websites it tried answered with its list of pages${r.lastError ? ` (${r.lastError})` : ''}.`, todo: 'Usually the server could not reach the internet for a while. If it keeps failing, ask the host whether outgoing connections are blocked.' };
  return { ok: true };
}
function fromWatch(r) {
  if (!r) return { ok: false, kind: 'error', text: 'The check stopped without a result.', todo: 'It is tried again within 6 hours.' };
  if (r.error) return { ok: false, kind: 'error', text: plain(r.error), todo: 'It is tried again within 6 hours.' };
  if ((r.checked || 0) >= 3 && r.unreachable === r.checked) return { ok: false, kind: 'empty', text: `None of the ${r.checked} course pages it opened answered.`, todo: 'Usually the server could not reach the internet for a while. If it keeps failing, ask the host whether outgoing connections are blocked.' };
  return { ok: true };
}

function createReadingsHealth({ dir, now = () => new Date(), enabled = {}, mail = async () => 'not-configured', record = () => {}, siteUrl = () => '' } = {}) {
  const file = path.join(dir, 'readings-health.json');
  let cache = null;
  const read = () => {
    if (cache) return cache;
    let d = null;
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { d = null; }
    if (!d || typeof d !== 'object') d = {};
    cache = { since: d.since || now().toISOString(), readings: d.readings && typeof d.readings === 'object' ? d.readings : {}, notices: Array.isArray(d.notices) ? d.notices : [] };
    return cache;
  };
  const write = (d) => { cache = d; fs.mkdirSync(dir, { recursive: true }); writeFileAtomic(file, JSON.stringify(d, null, 1)); };
  const isOn = (id) => enabled[id] === undefined || (typeof enabled[id] === 'function' ? Boolean(enabled[id]()) : Boolean(enabled[id]));
  const when = (iso) => { try { return new Date(iso).toLocaleString('en-GB', { timeZone: TIME_ZONE, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(iso || ''); } };
  const newId = () => require('crypto').randomBytes(6).toString('hex');

  // Tells Admin: the notification, the line in Activity and (for a problem) the email, at most one a day for this reading.
  async function tell(d, id, kind, problem) {
    const r = byId[id];
    const at = now().toISOString();
    const title = kind === 'working' ? `${r.name} is working again` : `${r.name} stopped working`;
    const text = kind === 'working' ? `It ran well again on ${when(at)}.` : problem.text;
    d.notices = [{ id: newId(), at, reading: id, kind, title, text, ...(kind === 'working' ? {} : { since: problem.since, todo: problem.todo }), seenBy: [] }, ...d.notices].slice(0, 40);
    const st = d.readings[id];
    let mailed = '';
    if (kind !== 'working' && st.emailedOn !== localDate(now())) {
      st.emailedOn = localDate(now()); // written before the email goes: a second problem the same day never sends a second email
      write(d);
      const site = String(siteUrl() || '').replace(/\/+$/, '');
      const body = [
        `${r.name} stopped working.`, '',
        `Since: ${when(problem.since)}`,
        `What happened: ${problem.text}`,
        `What to do: ${problem.todo}`, '',
        'Until it works again, Universities keeps what was read last; nothing is lost or changed. Student Recruit 360 tells you once when it works again.',
        site ? `Universities, Data readings: ${site}/universities?readings=1` : 'Open Universities and press Data readings for the details.',
      ].join('\n');
      try { mailed = await mail({ subject: `Student Recruit 360: ${r.name} stopped working`, text: body }); } catch (e) { mailed = 'failed'; }
    } else write(d);
    try {
      record(kind === 'working' ? [`${r.name}: working again`] : [`${r.name} stopped working: ${problem.text}`, `What to do: ${problem.todo}`, ...(mailed === 'sent' ? ['Emailed to the office mailbox'] : [])]);
    } catch (e) { /* Activity is not essential here */ }
    return mailed || 'not-sent';
  }

  // A run has ended. `result` is what one of the from... functions above made of it. Resolves when Admin has been told (if needed).
  async function ran(id, result, { at = now().toISOString() } = {}) {
    if (!byId[id]) return null;
    const d = read();
    const st = d.readings[id] || (d.readings[id] = {});
    st.lastRun = at;
    if (result && result.ok) {
      st.lastGood = at;
      delete st.lastError;
      const was = st.problem;
      delete st.problem;
      if (was) return tell(d, id, 'working', null);
      write(d);
      return null;
    }
    const p = result || { kind: 'error', text: 'Unknown', todo: '' };
    st.lastError = p.text;
    const was = st.problem;
    // The same kind of problem as before is not new: no second notification, no second email.
    if (was && was.kind === p.kind) { st.problem = { ...was, text: p.text, todo: p.todo }; write(d); return null; }
    st.problem = { kind: p.kind, text: p.text, todo: p.todo, since: was ? was.since : at };
    return tell(d, id, 'failing', st.problem);
  }

  // Every half hour: a reading that has had no good run for more than a day after one was due (and has no other problem) is overdue.
  async function check(date = now()) {
    const d = read();
    const told = [];
    for (const r of READINGS) {
      if (!isOn(r.id)) continue;
      const st = d.readings[r.id] || {};
      if (st.problem) continue;
      const last = st.lastGood || d.since;
      if (date.getTime() - Date.parse(last) <= (r.everyDays + 1) * DAY) continue;
      d.readings[r.id] = st;
      st.problem = {
        kind: 'overdue', since: date.toISOString(),
        text: st.lastGood ? `No good run since ${when(st.lastGood)}; it should run every ${r.everyDays === 1 ? 'day' : `${r.everyDays} days`}.` : `It has not run well since ${when(d.since)}.`,
        todo: st.lastError ? `The last try said: ${st.lastError} It is tried again by itself; if this goes on, look at the reading's last error here and in Activity.` : 'The server may have been asleep or stopped (the host can pause it). Open the portal once; the reading starts within the hour. If it does not, ask the host.',
      };
      told.push(tell(d, r.id, 'failing', st.problem));
    }
    await Promise.all(told);
    return told.length;
  }

  // The last run and last good run of a reading kept elsewhere before this record existed (its own file): read once, so an
  // installation that upgrades is not told every reading is overdue.
  function seed(id, { lastRun = '', lastGood = '' } = {}) {
    const d = read();
    const st = d.readings[id] || (d.readings[id] = {});
    let changed = false;
    if (!st.lastRun && lastRun) { st.lastRun = lastRun; changed = true; }
    if (!st.lastGood && lastGood) { st.lastGood = lastGood; changed = true; }
    if (changed) write(d);
  }

  const stateOf = (r, st) => (!isOn(r.id) ? 'off' : st.problem ? 'failing' : st.lastGood ? 'ok' : 'waiting');
  // Admin's view (Universities, Data readings): each reading with what it brings, its state, its last runs and the problem.
  function list() {
    const d = read();
    return READINGS.map((r) => {
      const st = d.readings[r.id] || {};
      return { id: r.id, name: r.name, what: r.what, everyDays: r.everyDays, state: stateOf(r, st), lastRun: st.lastRun || '', lastGood: st.lastGood || '', lastError: st.lastError || '', problem: st.problem || null };
    });
  }
  // For /healthz (no login): names, ok or failing, and the last good run. No error text: that stays behind the login.
  const summary = () => list().map((x) => ({ name: x.name, state: x.state === 'failing' ? 'failing' : x.state, lastGood: x.lastGood || null }));
  // The notifications of the last 30 days for one Admin account, each saying whether it is new for them.
  function notices(username, days = 30) {
    const since = now().getTime() - days * DAY;
    return read().notices.filter((n) => Date.parse(n.at) >= since).map(({ seenBy, ...n }) => ({ ...n, isNew: !(seenBy || []).includes(username) }));
  }
  const unseen = (username) => notices(username).filter((n) => n.isNew).length;
  function markSeen(username, ids) {
    const d = read();
    const want = ids === true ? null : new Set((Array.isArray(ids) ? ids : []).map(String));
    let n = 0;
    d.notices.forEach((x) => { if ((!want || want.has(x.id)) && !(x.seenBy || []).includes(username)) { x.seenBy = [...(x.seenBy || []), username].slice(-50); n += 1; } });
    if (n) write(d);
    return n;
  }
  return { ran, check, seed, list, summary, notices, unseen, markSeen, READINGS };
}

module.exports = { createReadingsHealth, fromPartnerRefresh, fromNavitas, fromSitemaps, fromWatch, READINGS };
