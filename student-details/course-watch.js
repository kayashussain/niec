// The weekly check of the course pages. About a seventh of the courses is looked at every day, so each course is visited about once a
// week, always on the university's own website (university-websites.js) and nowhere else:
//   - a course with no page written down is searched for (course-finder.js), and the page found is remembered;
//   - a course with a page is opened: if the page is gone (404 or 410), or no longer says anything about the course, or the fees or intake
//     months written on it are not the ones seen last week, the course gets a WARNING for a person to confirm;
//   - a page that moved to a new address on the same website is followed, and the new address is remembered.
// Nothing in Universities is changed by the check itself: the warning says what was found, and a person confirms it (Confirm), or
// corrects Universities. The results are kept in course-watch.json in the data folder (never in git).

const fs = require('fs');
const path = require('path');
const { writeFileAtomic } = require('../shared/server-utils');
const { linkKey } = require('./course-index');
const { hostsOf, onHosts } = require('./university-websites');
const { retrying } = require('./fetch-retry');

const DAY = 24 * 60 * 60 * 1000;
const WARN = new Set(['inactive', 'unclear', 'changed']);
const STOP = new Set(['the', 'of', 'and', 'in', 'for', 'with', 'a', 'an', 'at', 'university', 'hons', 'msc', 'ma', 'ba', 'bsc', 'mba', 'top', 'up', 'placement', 'year', 'full', 'time', 'part', 'london', 'campus']);
const words = (t) => String(t || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));

// What is read from a course page: the title, the fees (pounds, 1,000 or more) and the intake months.
function readPage(html) {
  const raw = String(html || '');
  const title = ((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw) || [])[1] || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const body = raw.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&pound;/g, '£').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ');
  const fees = [...new Set((body.match(/£\s?\d{1,3}(?:,\d{3})+|£\s?\d{4,6}/g) || []).map((m) => Number(m.replace(/[^\d]/g, ''))).filter((n) => n >= 1000 && n < 100000))].sort((a, b) => a - b).slice(0, FEE_CAP);
  const intakes = [...new Set((body.match(/\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d\d\b/g) || []))].slice(0, INTAKE_CAP);
  return { title, text: body.toLowerCase().slice(0, 200000), fees, intakes };
}
const FEE_CAP = 20; // up to 8 before 10 Dec 2026
const INTAKE_CAP = 20; // up to 8 before 10 Dec 2026 (in the page's order)

// What is worth a person's look (10 Dec 2026, the owner's alert "46 course pages need a look"): only what was written on the page and
// is gone now. A page that ADDS a later intake (January 2028) or another fee has not made Universities wrong, so it is remembered
// quietly; an intake month already past that drops off the page is normal too. A fee missing only because the list was cut at its
// size (8 before 10 Dec 2026) is not a change either.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthNo = (t) => { const m = /^(\w+) (\d{4})$/.exec(String(t).trim()); return m && MONTHS.includes(m[1]) ? Number(m[2]) * 12 + MONTHS.indexOf(m[1]) : null; };
const pounds = (list) => list.map((n) => '£' + n.toLocaleString('en-GB')).join(', ') || 'none';
function changesOf(before, after, today, cap = FEE_CAP, intakeCap = INTAKE_CAP) {
  if (!before) return [];
  const out = [];
  const bf = before.fees || []; const af = after.fees || [];
  const top = af.length ? Math.max(...af) : 0;
  const goneFees = bf.filter((n) => !af.includes(n) && !(af.length >= cap && n > top));
  if (goneFees.length) out.push(`Fees written on the page were ${pounds(bf)} and are now ${pounds(af)}.`);
  const nowNo = today.getUTCFullYear() * 12 + today.getUTCMonth();
  const ai = after.intakes || [];
  // A list that was full (cut at its size) may have pushed an old month past the cut: only a month still in the list's range counts.
  const goneIntakes = (before.intakes || []).filter((t) => !ai.includes(t) && !(monthNo(t) !== null && monthNo(t) < nowNo) && !(ai.length >= intakeCap));
  if (goneIntakes.length) out.push(`Intakes written on the page were ${(before.intakes || []).join(', ') || 'none'} and are now ${ai.join(', ') || 'none'}.`);
  return out;
}
// A "changed" warning written before 10 Dec 2026 is judged again by the same rule from its own words (the lists it names), so the
// warnings that only told of an added intake or a cut fee list stop counting at once; nothing stored is rewritten.
function stillChanged(c, today) {
  // Judged at the day the warning was raised, so a real removal is not forgotten only because its month has since passed.
  if (c && (c.changedAt || c.checkedAt)) today = new Date(c.changedAt || c.checkedAt);
  if (!c || c.status !== 'changed') return true;
  const parts = String(c.note || '').match(/(Fees|Intakes) written on the page were (.*?) and are now (.*?)\.(?= Fees| Intakes|$)/g);
  if (!parts || parts.join(' ').length < String(c.note || '').trim().length) return true; // not a note of these two kinds: kept
  const before = { fees: [], intakes: [] }; const after = { fees: [], intakes: [] };
  const list = (t, fees) => (t === 'none' ? [] : t.split(', ').map((x) => (fees ? Number(x.replace(/[^\d]/g, '')) : x)));
  parts.forEach((x) => {
    const m = /(Fees|Intakes) written on the page were (.*?) and are now (.*?)\.$/.exec(x);
    const fees = m[1] === 'Fees';
    before[fees ? 'fees' : 'intakes'] = list(m[2], fees); after[fees ? 'fees' : 'intakes'] = list(m[3], fees);
  });
  // Only the kinds the note named are compared (the other kind was unchanged).
  const named = (k) => parts.some((x) => x.startsWith(k));
  return changesOf({ fees: named('Fees') ? before.fees : [], intakes: named('Intakes') ? before.intakes : [] }, after, today, 8, 8).length > 0; // notes before 10 Dec 2026 were read with lists cut at 8
}

function createCourseWatch({ dir, getIndex, facts, finder, courseLinks, fetchFn = (typeof fetch === 'function' ? fetch : null), now = () => Date.now(), pauseMs = 1500, perRun = 320, everyDays = 7 }) {
  const file = path.join(dir, 'course-watch.json');
  const read = () => { try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return d && typeof d === 'object' && d.checks ? d : { checks: {}, lastRun: '' }; } catch (e) { return { checks: {}, lastRun: '' }; } };
  const write = (d) => { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); writeFileAtomic(file, JSON.stringify(d, null, 1)); };
  let running = false;
  // 11 Dec 2026 (the readers made strong): a page is asked up to 3 times (no answer, busy or a fault of the website), each try with its
  // own time limit, before it counts as not reachable.
  const asked = fetchFn ? retrying(fetchFn, { tries: 3, timeoutMs: 20000 }) : null;

  async function openPage(url, hosts) {
    // Redirects are followed one by one, and only while they stay on the university's own website.
    let at = url; let res;
    for (let hop = 0; hop < 5; hop += 1) {
      res = await asked(at, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StudentRecruit360-portal)' } });
      const to = res.status >= 300 && res.status < 400 && res.headers && res.headers.get ? res.headers.get('location') : '';
      if (!to) break;
      let next; try { next = new URL(to, at).href; } catch (e) { return { status: res.status, ok: false, finalUrl: at, html: '' }; }
      if (hosts && hosts.length && !onHosts(next, hosts)) return { status: res.status, ok: false, finalUrl: next, html: '' };
      at = next;
    }
    const html = res.ok ? (await res.text()).slice(0, 600000) : '';
    return { status: res.status, ok: res.ok, finalUrl: res.url || at, html };
  }

  // Checks one course; returns its new record.
  async function checkOne(entry, old, hosts) {
    const at = new Date(now()).toISOString();
    const rec = { ...(old || {}), checkedAt: at, university: entry.university, course: entry.course };
    let link = entry.linkIsCourse ? entry.link : '';
    if (!link) {
      const found = await finder.lookup({ university: entry.university, course: entry.course, hosts });
      if (!found.link) return { ...rec, status: 'nolink', link: '', note: found.error || 'No course page found.' };
      link = found.link;
      courseLinks.remember(entry.universityId, entry.course, link);
    }
    rec.link = link;
    if (hosts && hosts.length && !onHosts(link, hosts)) return { ...rec, status: 'unreachable', note: 'The saved link is not on the university website.' };
    let page;
    try { page = await openPage(link, hosts); } catch (e) { return { ...rec, status: 'unreachable', note: `The page could not be opened (${e.message}).` }; }
    if (page.status === 404 || page.status === 410) return { ...rec, status: 'inactive', confirmed: false, note: `The page is gone (the website answered ${page.status}).` };
    if (!page.ok) return { ...rec, status: 'unreachable', note: `The website answered ${page.status}.` };
    if (page.finalUrl && page.finalUrl !== link && onHosts(page.finalUrl, hosts) && new URL(page.finalUrl).pathname.length > 1) { link = page.finalUrl; rec.link = link; courseLinks.remember(entry.universityId, entry.course, link); rec.movedTo = link; }
    const read1 = readPage(page.html);
    const need = words(entry.course);
    const hits = need.filter((w) => read1.text.includes(w)).length;
    if (need.length && hits < Math.max(1, Math.ceil(need.length / 2))) return { ...rec, status: 'unclear', confirmed: false, facts: { fees: read1.fees, intakes: read1.intakes, title: read1.title }, note: 'The page no longer seems to be about this course (its words are not on the page). The course may have been renamed, archived or replaced.' };
    const before = rec.facts;
    rec.facts = { fees: read1.fees, intakes: read1.intakes, title: read1.title };
    const changes = changesOf(before, read1, new Date(now()));
    if (changes.length) return { ...rec, status: 'changed', confirmed: false, changedAt: at, note: changes.join(' ') };
    // A change nobody has confirmed yet stays a warning: the new fees are now the page's, so a later look finds no difference, but
    // Universities was never updated by a person.
    if (old && old.status === 'changed' && !old.confirmed && stillChanged(old, new Date(now()))) return { ...rec, status: 'changed', confirmed: false, changedAt: old.changedAt, note: old.note };
    return { ...rec, status: 'active', confirmed: false, note: '' };
  }

  // Admin's Merge of two pages of one university (version 1.6, fix round 2 of the review of task D): each course's check kept under the
  // removed page's id (<id>|course) is moved to the page kept, where that page has no check of the same course, so a "changed" warning
  // nobody has confirmed yet is not lost. A merge made while a round runs is done again on the round's next write (`moves`).
  const moves = [];
  function applyMoves(data) {
    moves.forEach(([from, to]) => {
      Object.keys(data.checks).filter((k) => k.startsWith(`${from}|`)).forEach((k) => {
        const there = `${to}|${k.slice(from.length + 1)}`;
        if (!data.checks[there]) data.checks[there] = data.checks[k];
        delete data.checks[k];
      });
    });
  }
  function moveUniversity(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return 0;
    const d = read();
    const n = Object.keys(d.checks).filter((k) => k.startsWith(`${fromId}|`)).length;
    moves.push([fromId, toId]);
    if (n) { applyMoves(d); write(d); }
    if (!running) moves.length = 0;
    return n;
  }
  // A person may press Confirm while a round is running: that file is read again before each write, and a confirmation made meanwhile
  // (for the same finding) is kept.
  function keepNewConfirmations(data) {
    applyMoves(data);
    const latest = read();
    Object.keys(latest.checks).forEach((k) => {
      const a = latest.checks[k]; const b = data.checks[k];
      if (a && b && a.confirmed && !b.confirmed && a.status === b.status && a.note === b.note) b.confirmed = true;
    });
  }

  // One round: the courses that are due (never looked at, or looked at more than `everyDays` ago), oldest first, up to `perRun`.
  async function run({ limit = perRun } = {}) {
    if (running || !fetchFn) return { skipped: true };
    running = true;
    try {
      const data = read();
      const universities = new Map(facts.all().map((u) => [u.id, u]));
      const due = getIndex().filter((e) => hostsOf(universities.get(e.universityId) || {}).length)
        .map((e) => ({ e, key: linkKey(e.universityId, e.course) }))
        .filter(({ key }) => !data.checks[key] || now() - Date.parse(data.checks[key].checkedAt) >= everyDays * DAY)
        .sort((a, b) => Date.parse((data.checks[a.key] || {}).checkedAt || 0) - Date.parse((data.checks[b.key] || {}).checkedAt || 0))
        .slice(0, limit);
      let n = 0; let unreachable = 0;
      for (const { e, key } of due) {
        const hosts = hostsOf(universities.get(e.universityId));
        const prev = data.checks[key];
        let result = await checkOne(e, prev, hosts).catch((err) => ({ ...(prev || {}), checkedAt: new Date(now()).toISOString(), status: 'unreachable', note: err.message }));
        // A page that did not answer this time says nothing new: a warning nobody has confirmed yet (gone, unclear, changed) stays as it
        // was, with when it was last tried, instead of being replaced by "not reachable" and dropping off the list until next week.
        if (result.status === 'unreachable') {
          unreachable += 1;
          if (prev && WARN.has(prev.status) && !prev.confirmed) result = { ...prev, checkedAt: result.checkedAt };
        }
        // A warning a person has confirmed stays quiet until the page changes again.
        if (prev && prev.confirmed && (result.status === prev.status) && result.note === prev.note) result.confirmed = true;
        data.checks[key] = result;
        n += 1;
        if (n % 20 === 0) { keepNewConfirmations(data); write({ ...data, lastRun: new Date(now()).toISOString() }); }
        await new Promise((r) => setTimeout(r, pauseMs));
      }
      keepNewConfirmations(data);
      write({ ...data, lastRun: new Date(now()).toISOString() });
      moves.length = 0;
      // Version 1.6 (D4): how many of the pages opened did not answer, so a round that reaches none is reported to Admin.
      return { checked: n, unreachable, left: Math.max(0, getIndex().length - n) };
    } finally { running = false; }
  }

  return {
    run,
    moveUniversity,
    isRunning: () => running,
    // The warnings: each with what was found, for a person to confirm. `universityId` narrows them to one university.
    warnings(universityId = '') {
      const d = read();
      return Object.entries(d.checks).filter(([key, c]) => WARN.has(c.status) && !c.confirmed && stillChanged(c, new Date(now())) && (!universityId || key.startsWith(universityId))).map(([key, c]) => ({ key, university: c.university, course: c.course, link: c.link, status: c.status, note: c.note, checkedAt: c.checkedAt }));
    },
    summary() {
      const d = read();
      const all = Object.values(d.checks);
      return { lastRun: d.lastRun, checked: all.length, active: all.filter((c) => c.status === 'active').length, noLink: all.filter((c) => c.status === 'nolink').length, warnings: all.filter((c) => WARN.has(c.status) && !c.confirmed && stillChanged(c, new Date(now()))).length };
    },
    // Admin chose a new address for a course whose page is gone (11 Dec 2026): the check keeps the new address and is looked at again
    // in the next round (its warning goes; the old address and what was found are kept in `was`).
    relink(key, link) {
      const d = read();
      const c = d.checks[key];
      if (!c || !/^https?:\/\/[^\s<>"']+$/i.test(String(link || ''))) return false;
      d.checks[key] = { university: c.university, course: c.course, link: String(link).slice(0, 500), status: 'relinked', confirmed: false, checkedAt: new Date(0).toISOString(), note: '', was: { link: c.link || '', status: c.status, note: c.note || '', at: c.checkedAt || '' } };
      write(d);
      return true;
    },
    // A person has looked at the warning and accepted what the page says now.
    confirm(key) {
      const d = read();
      if (!d.checks[key]) return false;
      d.checks[key] = { ...d.checks[key], confirmed: true };
      write(d);
      return true;
    },
  };
}

module.exports = { createCourseWatch, readPage, changesOf, stillChanged };
