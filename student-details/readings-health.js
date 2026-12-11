// The live readings and whether they still work (version 1.6, D4; the owner, 4 Dec 2026, answer 31: "a live reading that stops
// working is reported to Admin"). Four readings bring data from outside into Universities by themselves:
//   partners  the Thursday partner refresh (partner-refresh.js): Real Dreams (Route2Uni) and Adventus, with the logins on their B2B cards
//   navitas   the Navitas toolkit (navitas-toolkit.js): a shared Google Sheet, Monday and Thursday
//   sitemaps  the course page links (course-sitemap.js): each university's own sitemap, every 4 days
//   watch     the course page check (course-watch.js): each saved course page opened about once a week, a slice every 6 hours
// Each run is reported here (`ran`), and `check` looks every half hour whether a reading is overdue. A problem is a login that was
// refused, an error, an answer that came back empty or far smaller than before, or no good run for more than a day after one was due
// (judged only once the server has been awake long enough for the reading to have had its chance: see MARGIN_MIN).
//
// What Admin is told, only when something NEW goes wrong (never at every tick). A problem is new when it was not there at the last
// run: another kind, or the same kind about another partner or university (each problem has its own key, see `items`):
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
// Each reading: its name as Admin reads it, what it brings, how often it runs (a good run more than a day later than this is
// overdue) and how many minutes after the server starts it first tries (server.js: 5, 3, 15 and 10).
const READINGS = [
  { id: 'partners', name: 'Thursday partner refresh', what: 'Courses, fees and dates read every Thursday from Real Dreams (Route2Uni) and Adventus, with the logins on their B2B cards.', everyDays: 7, firstTryMin: 5 },
  { id: 'sic', name: 'Study Info Centre reading', what: 'Every UK course of Study Info Centre\'s course search, read once a week with the login on its B2B card, once Admin has connected it (Partners, Study Info Centre, Contacts and login).', everyDays: 7, firstTryMin: 20, optIn: true /* off unless the server says it is on: Admin connects it first */ },
  { id: 'navitas', name: 'Navitas toolkit reading', what: 'The Navitas colleges read on Monday and Thursday from the Navitas product toolkit (a shared Google Sheet).', everyDays: 4, firstTryMin: 3 },
  { id: 'sitemaps', name: 'Course page links', what: "Each course's page found on the university's own website (its sitemap), every 4 days.", everyDays: 4, firstTryMin: 15 },
  { id: 'watch', name: 'Course page check', what: 'Each saved course page opened about once a week, a slice every 6 hours, to see it is still there.', everyDays: 1, firstTryMin: 10 },
];
// Overdue is only judged once a reading has had its chance since the server started or woke up: its first try plus this margin (a
// run of many pages takes a while). The host stops or pauses the server when nobody uses it; that time is not the reading's fault.
const MARGIN_MIN = 45;
// The overdue check runs every half hour while the server is awake; a longer gap between two checks means it was asleep.
const ASLEEP_MIN = 75;
const byId = Object.fromEntries(READINGS.map((r) => [r.id, r]));

// A network failure in plain words (Node says "fetch failed", "ECONNRESET" ...). Used here only (plain and keyOf): the partner
// refresh marks its own sign-in errors and does not need it.
const NETWORK = /fetch failed|timeout|timed out|abort|ECONN|ENOTFOUND|EAI_AGAIN|socket|network|could not be reached/i;
const plain = (msg) => {
  const m = String(msg || '').trim();
  if (!m) return 'It stopped without saying why.';
  if (NETWORK.test(m)) return `The website could not be reached (${m.slice(0, 120)}).`;
  return m.slice(0, 400);
};
// Which B2B card holds the login a message is about.
const cardOf = (msg) => (/adventus/i.test(msg) ? 'Adventus' : /route2uni|real dreams/i.test(msg) ? 'Real Dreams' : /study info cent|agentsic/i.test(msg) ? 'Study Info Centre' : '');

// ---- what each reading's result means: { ok: true } or { ok: false, kind, text, todo, items } ----
// kind: 'login' (a sign-in refused or no login saved), 'changed' (a partner's sign-in page changed), 'error', 'empty' (nothing came
// back), 'shrunk' (far less than before), 'overdue'. `items`: each problem on its own with a `key` that says which problem it is (its
// kind and what it is about: the partner, the university), so a new problem is never taken for an old one of the same kind (fix
// round 1: a missing Real Dreams login hid a refused Adventus login). A reading with one problem may leave `items` out.
const partnerWord = (p) => (p === 'Real Dreams' ? 'Route2Uni (Real Dreams)' : p);
const joinWords = (list) => [...new Set(list.filter(Boolean))].join(' ');
// The items of a run put together for Admin: the first item's kind, every text, and each different "what to do" once.
function together(items) {
  if (!items.length) return { ok: true };
  return { ok: false, kind: items[0].kind, text: joinWords(items.map((x) => x.text)), todo: joinWords(items.map((x) => x.todo)), items };
}
function fromPartnerRefresh(out) {
  if (!out) return { ok: false, kind: 'error', text: 'The refresh stopped without a result.', todo: 'Look at Activity for the Thursday refresh; it is tried again within a few hours.' };
  const items = [];
  // Every partner's problem is an item of its own: one partner with no login saved never hides another partner's refused login.
  (out.sessionFailed || []).forEach((s) => {
    const who = partnerWord(s.partner);
    const card = cardOf(s.message) || s.partner;
    if (s.code) {
      // Study Info Centre (proposed answer 99) signs in from a device it knows only after a code from its email.
      items.push({ key: `code:${s.partner}`, kind: 'login', text: `${who} asks for the code it emailed before it can be read again.`, todo: `Open Partners, ${s.partner}, Contacts and login, press Connect ${s.partner} and enter the code from the email. Until then Universities keeps what it read last.` });
    } else if (s.login) {
      items.push({ key: `login:${s.partner}`, kind: 'login', text: `The ${who} login on the ${card} B2B card was refused: ${s.message}`, todo: `Check the username and password on the ${card} card (Partners, B2B partners). After correcting it, press Try again now in Universities, Data readings, or the refresh tries again next Thursday; until then Universities keeps what it read last.` });
    } else if (s.changed) {
      items.push({ key: `changed:${s.partner}`, kind: 'changed', text: `The ${who} sign-in page has changed, so the refresh could not sign in.`, todo: `The login on the ${card} card is not the cause: the partner changed its website, and the refresh needs updating by whoever looks after the portal's code. Until then Universities keeps what it read last.` });
    } else {
      items.push({ key: `error:${s.partner}`, kind: 'error', text: `${who} could not be read: ${plain(s.message)}`, todo: 'Usually the partner\'s website was down for a while. It is tried again in about 3 hours; if it keeps failing, check that the portal opens in a browser.' });
    }
  });
  // Fix round 2: a partner that signed in but whose universities could not be read (half of them or more) is a problem of its own,
  // even when another partner read well (a session no longer accepted, a search answering 4xx or 5xx, a web page sent back in place
  // of the data). One university out of many failing stays a line in Activity only (a university the partner took off its list).
  Object.entries(out.reads || {}).forEach(([partner, t]) => {
    if (!t || !t.failed || t.failed * 2 < t.asked) return;
    const who = partnerWord(partner);
    const page = /unexpected token|not valid json|<html|<!doctype/i.test(t.error) || /answered (401|403|419)\b/.test(t.error);
    items.push({
      key: `read:${partner}`, kind: 'error',
      text: `${who} took the login, but ${t.failed === t.asked ? (t.asked === 1 ? 'the university' : `all ${t.asked} universities`) : `${t.failed} of the ${t.asked} universities`} asked could not be read: ${page ? 'it sent back a page in place of the data (the signed-in session was not accepted).' : plain(t.error)}`,
      todo: page
        ? `The login on the ${partner} card is not the cause (it was accepted). If it happens again next Thursday, the partner changed its website and the refresh needs updating by whoever looks after the portal's code. Until then Universities keeps what it read last.`
        : 'Usually the partner\'s website had a fault for a while. It is tried again next Thursday; until then Universities keeps what it read last. If it keeps failing, check that the partner\'s portal opens and searches in a browser.',
    });
  });
  (out.noLogin || []).forEach((p) => items.push({ key: `nologin:${p}`, kind: 'login', text: `No login is saved on the ${p} B2B card, so its universities were not read.`, todo: `Open the ${p} card (Partners, B2B partners) and enter its portal username and password.` }));
  // 11 Dec 2026 (the owner got "Thursday partner refresh stopped working" for a reading that worked): a university whose partner now
  // lists far fewer courses is a thing to CHECK, not a stopped reading. Its page is merged course by course (partner-refresh.js
  // mergeKeep: the new courses come in, the ones no longer listed stay), so nothing is lost. One warning item per university: a new one
  // is told (a notification, no email), one told before is not.
  const warnings = [];
  const merged = Array.isArray(out.merged) && out.merged.length ? out.merged
    : (out.shrunk || []).map((x) => { const [name, ...rest] = String(x).split(':'); return { name: name.trim(), counts: rest.join(':').trim() }; });
  merged.forEach((m) => {
    const counts = m.counts || (m.before != null ? `${m.before} courses before, ${m.now} listed now${m.kept ? `; ${m.kept} kept from before` : ''}` : '');
    warnings.push({ key: `shrunk:${String(m.name).toLowerCase()}`, kind: 'shrunk', text: `${m.partner ? `${partnerWord(m.partner)} now lists` : 'A partner now lists'} far fewer courses for ${m.name}${counts ? ` (${counts})` : ''}. The new courses were taken and the ones no longer listed were kept, so nothing was lost.`, todo: 'Open the university in Universities and compare with the partner\'s portal: a course the partner really took off can then be left out.' });
  });
  if (!items.length && out.ok === false) items.push({ key: 'error:nothing', kind: 'error', text: `Nothing could be read: ${plain((out.failed || [])[0])}`, todo: 'Look at Activity for the Thursday refresh; it is tried again in about 3 hours.' });
  const res = together(items);
  return warnings.length ? { ...res, warnings } : res;
}
// Study Info Centre's weekly reading (answer 99, sic-refresh.js).
function fromSicRefresh(out, before = 0) {
  if (!out) return { ok: false, kind: 'error', text: 'The reading stopped without a result.', todo: 'It is tried again in about 3 hours.' };
  const items = [];
  if (out.needsCode) items.push({ key: 'code', kind: 'login', text: 'Study Info Centre asks for the code it emailed before it can be read again.', todo: 'Open Partners, Study Info Centre, Contacts and login, press Connect Study Info Centre and enter the code from the email. Until then Universities keeps what it read last.' });
  else if (out.login) items.push({ key: 'login', kind: 'login', text: plain(out.error), todo: 'Check the username and password on the Study Info Centre card (Partners, B2B partners, Contacts and login), then press Read now in Universities, Data readings.' });
  else if (!out.ok) items.push({ key: NETWORK.test(out.error || '') ? 'error:network' : 'error', kind: 'error', text: `Study Info Centre could not be read: ${plain(out.error)}`, todo: 'Usually its website had a fault for a while. It is tried again in about 3 hours; until then Universities keeps what it read last.' });
  if (items.length) return together(items);
  // A reading that worked in part is a warning with its numbers ("to check"), not "stopped working" (the coordinator, 11 Dec 2026, as the
  // other readings, `warnings`): pages passed over after 3 tries, a reading cut off (it goes on next time), far fewer courses than before.
  // Nothing is lost: Universities keeps what it has.
  const warnings = [];
  const failed = (out.failedPages || []).length;
  const said = `Study Info Centre was read in part: ${out.courses} courses of ${out.universities || 0} universities.`;
  if (out.stopped) warnings.push({ key: 'stopped', kind: 'pages', text: `${said} The reading stopped after ${failed} pages failing in a row; the next reading goes on from there.`, todo: 'Nothing to do unless it happens every week; then check its course search in a browser.' });
  else if (failed) warnings.push({ key: 'pages', kind: 'pages', text: `${said} ${failed} of the ${out.pages} pages of its course search could not be read after 3 tries each; they are read again next time.`, todo: 'Nothing to do unless it happens every week; then check its course search in a browser.' });
  if (before >= 100 && out.courses < before / 2) warnings.push({ key: 'shrunk', kind: 'shrunk', text: `Study Info Centre listed ${out.courses} UK courses, ${before} at the reading before; Universities kept what it had.`, todo: 'Open its course search in a browser and compare.' });
  return warnings.length ? { ok: true, warnings } : { ok: true };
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
  const items = [];
  if (before >= 4 && r.colleges < before * 0.7) items.push({ key: 'shrunk', kind: 'shrunk', text: `The toolkit lists ${r.colleges} UK colleges now, ${before} before.`, todo: 'Open the toolkit sheet in a browser and check it. No college page was removed.' });
  // Version 1.6 (fix round 1): a college the reading could not write into Universities (its page refused the save, for example because
  // another page holds the same college under the sheet's name). Each college is a problem of its own; nothing was written for it.
  (r.refused || []).forEach((x) => items.push({
    key: `refused:${String(x.name || '').toLowerCase()}`, kind: 'error',
    text: `The toolkit's figures for ${x.name} could not be written into Universities: ${plain(x.error)}`,
    todo: 'Open Universities: if Possible duplicates lists two pages of this college, Merge them, and the next reading writes into the page kept. Until then its page stays as it was read last.',
  }));
  return together(items);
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
  const isOn = (id) => (enabled[id] === undefined ? !(byId[id] && byId[id].optIn) : null) ?? (typeof enabled[id] === 'function' ? Boolean(enabled[id]()) : Boolean(enabled[id]));
  // "7 Dec 2026, 2:30 pm Nepal time": the server's clock is UTC, so the email and the notification say which time it is (night review 8,
  // 7 Dec 2026); a moment that is not known gives '' (never "Invalid Date").
  const when = (iso) => {
    const d = new Date(iso);
    if (!iso || Number.isNaN(d.getTime())) return '';
    try { return `${d.toLocaleString('en-GB', { timeZone: TIME_ZONE, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\bSept\b/, 'Sep').replace(/\b(am|pm)\b/i, (x) => x.toLowerCase())} Nepal time`; } catch (e) { return String(iso || ''); }
  };
  const newId = () => require('crypto').randomBytes(6).toString('hex');

  // Tells Admin: the notification, the line in Activity and (for a problem) the email, at most one a day for this reading.
  // kind: 'failing' (it stopped working), 'more' (it was failing and a new problem came on top) or 'working' (it works again).
  // `news`: what is new ({ text, todo, since }); for 'more' only the new problem, not the ones already told.
  async function tell(d, id, kind, news) {
    const r = byId[id];
    const at = now().toISOString();
    const title = kind === 'working' ? `${r.name} is working again` : kind === 'more' ? `${r.name}: a new problem` : `${r.name} stopped working`;
    const text = kind === 'working' ? `It ran well again on ${when(at)}.` : news.text;
    d.notices = [{ id: newId(), at, reading: id, kind: kind === 'working' ? 'working' : 'failing', title, text, ...(kind === 'working' ? {} : { since: news.since, todo: news.todo }), seenBy: [] }, ...d.notices].slice(0, 40);
    const st = d.readings[id];
    let mailed = '';
    if (kind !== 'working' && st.emailedOn !== localDate(now())) {
      st.emailedOn = localDate(now()); // written before the email goes: a second problem the same day never sends a second email
      write(d);
      const site = String(siteUrl() || '').replace(/\/+$/, '');
      const body = [
        kind === 'more' ? `${r.name} has a new problem.` : `${r.name} stopped working.`, '',
        ...(when(news.since) ? [`Since: ${when(news.since)}`] : []),
        `What happened: ${news.text}`,
        `What to do: ${news.todo}`, '',
        'Until it works again, Universities keeps what was read last; nothing is lost or changed. Student Recruit 360 tells you once when it works again.',
        site ? `Universities, Data readings: ${site}/universities?readings=1` : 'Open Universities and press Data readings for the details.',
      ].join('\n');
      try { mailed = await mail({ subject: `Student Recruit 360: ${title}`, text: body }); } catch (e) { mailed = 'failed'; }
    } else write(d);
    try {
      record(kind === 'working' ? [`${r.name}: working again`] : [`${title}: ${news.text}`, `What to do: ${news.todo}`, ...(mailed === 'sent' ? ['Emailed to the office mailbox'] : [])]);
    } catch (e) { /* Activity is not essential here */ }
    return mailed || 'not-sent';
  }

  // Which problem an item is: its own key; else an empty, a shrunk or an overdue reading is one problem whatever the words (fix round 2:
  // the kind is looked at first, so the last error quoted in the words, "ECONNRESET" one run and "answered 404" the next, never makes
  // it a new problem); else a network fault is one problem whatever the words (the website named in them changes from run to run);
  // else its kind and its words without numbers (so "answered 403" and "answered 404" are the same problem, and "the sheet has no
  // tabs" and "the sheet answered 404" are not).
  const keyOf = (x) => x.key || (['empty', 'shrunk', 'overdue'].includes(x.kind) ? x.kind
    : NETWORK.test(String(x.text || '')) ? `${x.kind}:network`
      : `${x.kind}:${String(x.text || '').toLowerCase().replace(/[0-9]+/g, '#').replace(/\s+/g, ' ').trim()}`);
  // The problems held for a reading (one written before `items` existed is one item).
  const itemsOf = (p) => (!p ? [] : Array.isArray(p.items) && p.items.length ? p.items : [{ key: p.key || keyOf(p), kind: p.kind, text: p.text, todo: p.todo, since: p.since }]);

  // A run has ended. `result` is what one of the from... functions above made of it. Resolves when Admin has been told (if needed).
  async function ran(id, result, { at = now().toISOString() } = {}) {
    if (!byId[id]) return null;
    const d = read();
    const st = d.readings[id] || (d.readings[id] = {});
    st.lastRun = at;
    // Things to check after a run that worked (11 Dec 2026): kept beside the state, told once each (a notification and Activity, no
    // email: the reading did not stop).
    const warned = st.warning;
    const wItems = (result && Array.isArray(result.warnings) ? result.warnings : []);
    const oldW = new Set(((warned && warned.items) || []).map((x) => x.key));
    if (wItems.length) st.warning = { at, items: wItems.map((x) => ({ key: x.key, kind: x.kind, text: x.text, todo: x.todo })) };
    else delete st.warning;
    const newW = wItems.filter((x) => !oldW.has(x.key));
    const tellCheck = () => {
      if (!newW.length) return null;
      const r = byId[id];
      const title = `${r.name}: read, ${wItems.length} ${wItems.length === 1 ? 'university' : 'universities'} to check`;
      d.notices = [{ id: newId(), at, reading: id, kind: 'check', title, text: joinWords(newW.map((x) => x.text)), todo: joinWords(newW.map((x) => x.todo)), seenBy: [] }, ...d.notices].slice(0, 40);
      write(d);
      try { record([`${title}: ${joinWords(newW.map((x) => x.text))}`]); } catch (e) { /* Activity is not essential here */ }
      return 'not-sent';
    };
    if (result && result.ok) {
      st.lastGood = at;
      delete st.lastError;
      const was = st.problem;
      delete st.problem;
      if (was) { const told = await tell(d, id, 'working', null); tellCheck(); return told; }
      write(d);
      return tellCheck();
    }
    const checked = tellCheck();
    const p = result || { kind: 'error', text: 'Unknown', todo: '' };
    st.lastError = p.text;
    const was = st.problem;
    const before = new Map(itemsOf(was).map((x) => [keyOf(x), x]));
    // Each problem keeps the time it was first seen; one not seen before is new.
    const items = itemsOf({ ...p, since: at }).map((x) => {
      const key = keyOf(x);
      const old = before.get(key);
      return { key, kind: x.kind, text: x.text, todo: x.todo, since: old ? old.since || at : at, isNew: !old };
    });
    const fresh = items.filter((x) => x.isNew);
    items.forEach((x) => { delete x.isNew; });
    // A problem already told is not told again (its words are brought up to date quietly); one that went away is dropped.
    st.problem = { kind: p.kind, text: p.text, todo: p.todo, since: was ? was.since : at, items };
    if (!fresh.length) { write(d); return checked; }
    const news = fresh.length === items.length ? { text: p.text, todo: p.todo, since: st.problem.since } : { text: joinWords(fresh.map((x) => x.text)), todo: joinWords(fresh.map((x) => x.todo)), since: at };
    return tell(d, id, was ? 'more' : 'failing', news);
  }

  // Whether the server has been awake long enough for a reading to have had its chance (see MARGIN_MIN): from the start of this
  // process, or from the first check after a gap (the host paused it). Kept in memory only: a restart starts it again.
  let awakeSince = now().getTime();
  let lastCheck = 0;
  // Every half hour: a reading that has had no good run for more than a day after one was due (and has no other problem) is overdue.
  async function check(date = now()) {
    const d = read();
    const t = date.getTime();
    if (lastCheck && t - lastCheck > ASLEEP_MIN * 60000) awakeSince = t;
    lastCheck = t;
    const told = [];
    for (const r of READINGS) {
      if (!isOn(r.id)) continue;
      const st = d.readings[r.id] || {};
      if (st.problem) continue;
      if (t - awakeSince < (r.firstTryMin + MARGIN_MIN) * 60000) continue; // it has not had its chance since the server woke
      const last = st.lastGood || d.since;
      if (t - Date.parse(last) <= (r.everyDays + 1) * DAY) continue;
      d.readings[r.id] = st;
      st.problem = {
        kind: 'overdue', key: 'overdue', since: date.toISOString(),
        text: st.lastGood ? `No good run since ${when(st.lastGood)}; it should run every ${r.everyDays === 1 ? 'day' : `${r.everyDays} days`}.` : `It has not run well since ${when(d.since)}.`,
        todo: st.lastError ? `The last try said: ${st.lastError} It is tried again by itself; if this goes on, look at the reading's last error here and in Activity.` : 'The server has been running for a while and the reading did not run well. Look at Activity for its last try; if nothing is there, ask the host whether the server keeps stopping.',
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

  const stateOf = (r, st) => (!isOn(r.id) ? 'off' : st.problem ? 'failing' : st.warning ? 'check' : st.lastGood ? 'ok' : 'waiting');
  // Admin's view (Universities, Data readings): each reading with what it brings, its state, its last runs and the problem.
  function list() {
    const d = read();
    return READINGS.map((r) => {
      const st = d.readings[r.id] || {};
      return { id: r.id, name: r.name, what: r.what, everyDays: r.everyDays, state: stateOf(r, st), lastRun: st.lastRun || '', lastGood: st.lastGood || '', lastError: st.lastError || '', problem: st.problem || null, warning: st.warning || null };
    });
  }
  // For /healthz (no login): names, ok or failing, and the last good run. No error text: that stays behind the login.
  const summary = () => list().map((x) => ({ name: x.name, state: x.state, lastGood: x.lastGood || null }));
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
  // Security (the owner, 5 Dec 2026, SECURITY-PROPOSAL.md S1 and S6): a notice to Admin on the same bell, a line in Activity and an
  // email to the office mailbox at most once a day for the same `key` (a login paused, an automated browser refused, the weekly
  // reading summary). Nothing here changes a student or a login.
  async function alert({ key, title, text, todo = '', email = true }) {
    const d = read();
    const at = now().toISOString();
    d.notices = [{ id: newId(), at, reading: 'security', kind: 'failing', title: String(title), text: String(text), ...(todo ? { todo: String(todo) } : {}), seenBy: [] }, ...d.notices].slice(0, 40);
    d.mailed = d.mailed && typeof d.mailed === 'object' ? d.mailed : {};
    let mailed = '';
    const k = String(key || title);
    if (email && d.mailed[k] !== localDate(now())) {
      d.mailed[k] = localDate(now());
      Object.keys(d.mailed).forEach((x) => { if (d.mailed[x] < localDate(new Date(now().getTime() - 14 * DAY))) delete d.mailed[x]; });
      write(d);
      const site = String(siteUrl() || '').replace(/\/+$/, '');
      try { mailed = await mail({ subject: `Student Recruit 360: ${title}`, text: [text, '', todo ? `What to do: ${todo}` : '', site ? `Users: ${site}/users` : ''].filter(Boolean).join('\n') }); } catch (e) { mailed = 'failed'; }
    } else write(d);
    try { record([`${title}: ${text}`, ...(mailed === 'sent' ? ['Emailed to the office mailbox'] : [])]); } catch (e) { /* not essential */ }
    return mailed || 'not-sent';
  }
  return { ran, check, seed, list, summary, notices, unseen, markSeen, alert, READINGS };
}

module.exports = { createReadingsHealth, fromPartnerRefresh, fromSicRefresh, fromNavitas, fromSitemaps, fromWatch, READINGS };
