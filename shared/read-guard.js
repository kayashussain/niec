// Security S1 and S2 (the owner, 5 Dec 2026, SECURITY-PROPOSAL.md): reading limits and a record of who read what.
//
// Every request a logged-in person makes for students is counted here, per login:
//   - a student opened: a student card (GET /api/cards/<id>...) or one of its documents (GET /api/cards/<id>/files/...), each
//     student once per 10 minutes however often the card is drawn again;
//   - a list read: the whole sheet (GET /api/data, not the small "since" updates), a search, the applicants and Follow-up lists.
// Limits (LIMITS below; a person at work opens about 5 to 20 cards in 10 minutes, so normal work never meets them):
//   - a team login or a branch: over the soft limit each answer waits a moment (slower, never refused); over the hard limit the login
//     is paused (accounts.pauseUser: disabled with the reason, logged out everywhere), and Admin is told (bell, email, Activity);
//   - Admin and the Manager: never slowed or paused; past their own mark Admin is told once an hour.
// The record (S2): what each person read is written in Activity once an hour, grouped ("Opened 14 student cards, 2 documents, 3
// lists and 5 searches, 09:00 to 10:00"), so the file stays small. The daily counts of the last 14 days are kept in read-guard.json
// in the data folder, for the weekly summary Admin sees on Monday (bell). Nothing here changes a student, a stage or a date.
const fs = require('fs');
const path = require('path');
const { writeFileAtomic, localDate, TIME_ZONE } = require('./server-utils');

const MIN = 60 * 1000;
const WINDOW = 10 * MIN;
const LIMITS = {
  team: { softStudents: 60, hardStudents: 150, dayStudents: 600, softLists: 40, hardLists: 120 },
  office: { alertStudents: 300, alertLists: 200 },
};
const SLOW_MS = 1500;

// What a request reads: { kind: 'student', id, doc } or { kind: 'list', what } or null (not counted).
function classify(method, urlPath, query) {
  if (method !== 'GET') return null;
  const card = /^\/api\/cards\/([\w-]{1,64})(\/files\/[a-z0-9-]+)?$/.exec(urlPath);
  if (card) return { kind: 'student', id: card[1], doc: Boolean(card[2]) };
  // Universities (the owner, 5 Dec 2026: no AI may fetch the Universities section): a university opened counts as one record opened,
  // the same as a student (prefixed, so a university and a student never count as one); the list or a search of it as a list.
  const uni = /^\/api\/facts\/([a-f0-9]{12})(?:\/choices|\/deadlines)?$/.exec(urlPath);
  if (uni) return { kind: 'student', id: 'u:' + uni[1], doc: false };
  if (urlPath === '/api/facts') return { kind: 'list', what: query.get('q') ? 'search' : 'list' };
  if (urlPath === '/api/facts/english') return { kind: 'list', what: 'list' };
  if (urlPath === '/api/data') return query.has('since') ? null : { kind: 'list', what: 'sheet' };
  if (urlPath === '/api/students/search') return { kind: 'list', what: 'search' };
  if (urlPath === '/api/applicants' || urlPath === '/api/followup' || urlPath === '/api/backup/students.json') return { kind: 'list', what: 'list' };
  return null;
}

function createReadGuard({ dir, isOffice, pause = () => false, alert = () => {}, record = () => {}, now = () => new Date(), enabled = () => true }) {
  const file = path.join(dir, 'read-guard.json');
  const people = new Map(); // user id -> { name, username, seen: Map(student id -> last time), lists: [times], hour, counts, reqLike, alerted }
  let store = null;
  const load = () => {
    if (store) return store;
    try { store = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { store = {}; }
    if (!store.days || typeof store.days !== 'object') store.days = {};
    return store;
  };
  let dirty = false;
  const save = () => { if (!dirty) return; dirty = false; try { fs.mkdirSync(dir, { recursive: true }); writeFileAtomic(file, JSON.stringify(load())); } catch (e) { console.error('[read-guard]', e.message); } };
  setInterval(save, MIN).unref();

  const hourOf = (t) => { const d = new Date(t); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours())).getTime(); };
  const clock = (t) => new Date(t).toLocaleTimeString('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' });
  const blank = () => ({ students: new Set(), docs: 0, lists: 0, searches: 0 });

  // The hour that ended, written in Activity (only when something was read).
  function flush(p, t = now().getTime()) {
    const c = p.counts;
    if (!c || (!c.students.size && !c.docs && !c.lists && !c.searches)) { p.counts = blank(); p.hour = hourOf(t); return; }
    const bits = [
      c.students.size ? `${c.students.size} student card${c.students.size === 1 ? '' : 's'}` : '',
      c.docs ? `${c.docs} document${c.docs === 1 ? '' : 's'}` : '',
      c.lists ? `${c.lists} list${c.lists === 1 ? '' : 's'}` : '',
      c.searches ? `${c.searches} search${c.searches === 1 ? '' : 'es'}` : '',
    ].filter(Boolean);
    try { record(p.reqLike, p.user, 'Read', { app: 'Reading record', changes: [`Opened ${bits.join(', ')}, ${clock(p.hour)} to ${clock(p.hour + 60 * MIN)}`] }); } catch (e) { /* the record is not essential */ }
    p.counts = blank(); p.hour = hourOf(t);
  }
  setInterval(() => { const t = now().getTime(); people.forEach((p) => { if (p.hour < hourOf(t)) flush(p, t); }); }, 5 * MIN).unref();

  // Counts a request; resolves { wait } (milliseconds to hold the answer) or { stop: message } (the login was paused).
  function check(req, urlPath, query) {
    if (!enabled()) return { wait: 0 };
    const user = req.user;
    const what = classify(req.method, urlPath, query);
    if (!user || !what) return { wait: 0 };
    const t = now().getTime();
    let p = people.get(user.id);
    if (!p) { p = { seen: new Map(), lists: [], hour: hourOf(t), counts: blank(), alerted: 0 }; people.set(user.id, p); }
    p.user = { id: user.id, name: user.name, username: user.username, role: user.role, label: user.label || user.name || user.username }; // Activity shows the label (it showed "?" and a "null" person without it)
    p.reqLike = { headers: { 'user-agent': req.headers['user-agent'] || '', 'x-forwarded-for': req.headers['x-forwarded-for'] || '' }, socket: { remoteAddress: req.socket && req.socket.remoteAddress } };
    if (p.hour < hourOf(t)) flush(p, t);
    // The day's count (kept 14 days) for the weekly summary.
    const day = localDate(now());
    const days = load().days;
    days[day] = days[day] || {};
    const today = days[day][user.username] = days[day][user.username] || { name: user.name, students: 0, lists: 0 };
    Object.keys(days).sort().slice(0, -14).forEach((d) => { delete days[d]; });
    // This window's students and lists.
    p.seen.forEach((at, id) => { if (t - at > WINDOW) p.seen.delete(id); });
    p.lists = p.lists.filter((at) => t - at <= WINDOW);
    if (what.kind === 'student') {
      if (!p.seen.has(what.id)) { today.students += 1; dirty = true; }
      p.seen.set(what.id, t);
      p.counts.students.add(what.id);
      if (what.doc) p.counts.docs += 1;
    } else {
      p.lists.push(t);
      today.lists += 1; dirty = true;
      if (what.what === 'search') p.counts.searches += 1; else p.counts.lists += 1;
    }
    const students = p.seen.size; const lists = p.lists.length;
    if (isOffice(user)) {
      const L = LIMITS.office;
      if ((students > L.alertStudents || lists > L.alertLists) && t - p.alerted > 60 * MIN) {
        p.alerted = t;
        alert({ key: `office:${user.username}`, title: `${user.name} is reading a lot`, text: `${user.name} (${user.username}) opened ${students} students and ${lists} lists in the last 10 minutes.`, todo: 'If this was not them, change their password on Users and log them out everywhere.' });
      }
      return { wait: 0 };
    }
    const L = LIMITS.team;
    const over = students > L.hardStudents ? `opened ${students} students in 10 minutes` : today.students > L.dayStudents ? `opened ${today.students} students today` : lists > L.hardLists ? `read ${lists} lists in 10 minutes` : '';
    if (over) {
      const paused = pause(user, `the reading limit: ${over}`);
      if (paused) {
        flush(p, t);
        alert({ key: `pause:${user.username}`, title: `${user.name}'s login was paused`, text: `${user.name} (${user.username}) ${over}, far more than a person reads at work. The login is paused and logged out everywhere.`, todo: 'Check with them. If it was their own work, turn the login back on (Users, Enable). If not, change their password first.' });
      }
      return { stop: 'Your login is paused because it opened far more students than usual. Ask Admin to turn it back on.' };
    }
    return { wait: students > L.softStudents || lists > L.softLists ? SLOW_MS : 0 };
  }

  // The last 7 days, most read first (Admin's weekly summary).
  function week() {
    const days = load().days;
    const keys = Object.keys(days).sort().slice(-7);
    const by = new Map();
    keys.forEach((d) => Object.entries(days[d]).forEach(([u, c]) => { const x = by.get(u) || { username: u, name: c.name, students: 0, lists: 0 }; x.students += c.students; x.lists += c.lists; by.set(u, x); }));
    return [...by.values()].sort((a, b) => b.students - a.students);
  }
  return { check, week, flushAll: () => { people.forEach((p) => flush(p)); save(); }, LIMITS };
}

module.exports = { createReadGuard, classify, LIMITS };
