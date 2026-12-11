// The Study Info Centre reading (answer 99; the owner, 11 Dec 2026: "make the university section more strong"): once a week, and at
// once with Admin's Read now (Universities, Data readings), every UK course of Study Info Centre's course search goes INTO Universities,
// the same pages the Thursday partner refresh fills, by the one name rule (answer 30: compared, gaps filled, nothing overwritten):
//   a page read from another partner      its empty details filled and a season it has no course of added (fillIn, as Adventus does);
//                                         Study Info Centre's own reading kept beside the others ("Partners differ", Sources)
//   a page read from Study Info Centre    read again from it (its courses as listed now; a detail it leaves empty keeps the old one)
//   a page with no partner page, or whose own page has no course list
//                                         given Study Info Centre's courses (fillGaps: a page's typed courses are never replaced)
//   a university not in Universities      added, read from Study Info Centre
// Nothing runs until Admin has connected Study Info Centre (sic-reader.js); a reading that fails tells Admin (readings-health.js,
// answer 31); every reading writes one Activity line with the courses and universities per intake.
'use strict';
const fs = require('fs');
const path = require('path');
const { writeFileAtomic } = require('../shared/server-utils');
const R = require('./partner-refresh');
const Names = require('./uni-names');
const IntakeWindow = require('./intake-window');
const FP = require('./fact-present');

const PARTNER = 'Study Info Centre';
const BY = 'Study Info Centre reading';
const COLLEGE = /college|international study|study centre|pathway|\bisc\b|\bic\b/i;
// Study Info Centre's name of a university as the one name rule reads it: a trailing "Campus" goes ("Northumbria University London
// Campus" is the page "Northumbria University London"); the rest is uni-names.js's ("Brunel University" is "Brunel University of London").
const nameOf = (n) => String(n || '').replace(/[\s,(\-]*\bcampus\)?\s*$/i, '').replace(/\s+/g, ' ').trim();

function createSicRefresh({ dir, facts, sic, record = () => {}, onRun = () => {}, now = () => new Date(), enabled = true }) {
  const file = path.join(dir, 'sic-refresh.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || { runs: [] }; } catch (e) { return { runs: [] }; } };
  let running = null;

  // A university's page from Study Info Centre's courses of it.
  const profileOf = (name, got) => {
    const campus = (got.courses.find((c) => c.campus) || {}).campus || '';
    return { type: COLLEGE.test(name) ? 'college' : 'university', own: false, source: { partner: PARTNER }, key: name, levels: got.levels, courses: got.courses, deadlines: got.deadlines, city: String(campus).split(',')[0].trim(), readAt: now().toISOString() };
  };
  const readingOf = (got) => ({ [PARTNER]: { at: now().toISOString(), levels: got.levels, deadlines: got.deadlines, starts: [...new Set(got.courses.flatMap((c) => String(c.start || '').split(/,\s*/)).map((x) => x.trim()).filter(Boolean))], counts: R.startCounts(got.courses) } });
  const pageOf = (u) => ({ levels: u.profile.levels || [], courses: u.profile.courses || [], deadlines: u.profile.deadlines || [] });

  async function run(by = 'schedule') {
    if (running) return running;
    running = (async () => {
      const started = now().toISOString();
      const parts = IntakeWindow.readParts(now());
      const out = { ok: false, courses: 0, universities: 0, pages: 0, failedPages: [], stopped: false, added: [], filled: [], read: [], same: 0, ownKept: [], refused: [], perIntake: {}, error: '' };
      try {
        if (!sic || !sic.connected()) throw Object.assign(new Error('Study Info Centre is not connected (Partners, Study Info Centre, Contacts and login).'), { notConnected: true });
        const got = await sic.readCourses();
        out.pages = got.pages; out.failedPages = got.failedPages || []; out.stopped = Boolean(got.stopped); out.resumedFrom = got.resumedFrom || 0;
        if (got.stopped && got.error) out.error = got.error;
        const groups = R.sicGroups(got.courses);
        parts.forEach((p) => { out.perIntake[p.title || p.label] = { courses: 0, universities: 0 }; });
        // The pages of a partner (the most of them) are written together at the end, in one write (refreshMany: the list is large).
        const batch = [];
        const readingsOnly = [];
        for (const g0 of groups) {
          const g = { ...g0, name: nameOf(g0.name) || g0.name };
          const fresh = R.fromSic(g.courses, now());
          if (!fresh.courses.length) continue;
          out.universities += 1;
          out.courses += fresh.courses.length;
          parts.forEach((p) => {
            const n = fresh.courses.filter((c) => String(c.start).split(/,\s*/).some((x) => p.startsWith(x))).length;
            const k = p.title || p.label;
            out.perIntake[k].courses += n;
            if (n) out.perIntake[k].universities += 1;
          });
          try {
            const u = Names.find(facts.all(), g.name);
            const reading = readingOf(fresh);
            if (!u) {
              const made = facts.create(g.name, BY);
              if (made.error) { out.refused.push(`${g.name}: ${made.error}`); continue; }
              facts.fillFromPartner(made.university.id, profileOf(g.name, fresh), reading);
              out.added.push(g.name);
            } else if (u.profile && !u.profile.own && u.profile.source && u.profile.source.partner === PARTNER) {
              // Read from Study Info Centre: its courses as listed now, a detail it leaves empty keeping the page's old one.
              batch.push({ id: u.id, page: R.fillIn(fresh, pageOf(u)), readings: reading });
              out.read.push(u.name);
            } else if (u.profile && !u.profile.own && u.profile.source) {
              // Read from another partner: only gaps (details and seasons with no course) are filled.
              const before = pageOf(u);
              const page = before.courses.length ? R.fillIn(before, fresh) : R.fillIn(fresh, before);
              const more = R.filledCount(page) > R.filledCount(before) || page.courses.length > before.courses.length || JSON.stringify(page.courses.map((c) => c.start)) !== JSON.stringify(before.courses.map((c) => c.start));
              if (more) { batch.push({ id: u.id, page, readings: reading, keepReadAt: true }); out.filled.push(u.name); } else { readingsOnly.push({ id: u.id, readings: reading }); out.same += 1; }
            } else if (u.profile && u.profile.own) {
              // A page the team typed: Study Info Centre's courses only for the seasons it lists no course of (shown for those seasons).
              const typed = { ...u, profile: { ...u.profile, courses: [] } };
              const lacking = parts.filter((p) => { try { return !FP.pageData(typed, p).courses.length; } catch (e) { return false; } });
              const courses = fresh.courses.map((c) => ({ ...c, start: String(c.start || '').split(/,\s*/).filter((x) => lacking.some((p) => p.startsWith(x))).join(', ') })).filter((c) => c.start);
              const lines = fresh.deadlines.filter((l) => lacking.some((p) => String(l).startsWith(p.label) || String(l).startsWith(p.title || '')) || (!/^[A-Za-z/]+ \d{4}:/.test(String(l)) && lacking.includes(parts[0])));
              const r = facts.partnerSeasons(u.id, { courses, levels: fresh.levels, deadlines: courses.length ? lines : [] }, reading);
              if (courses.length && !r.unchanged) out.filled.push(u.name); else if (courses.length) out.same += 1; else out.ownKept.push(u.name);
            } else {
              // No partner page: given Study Info Centre's page.
              const r = facts.fillFromPartner(u.id, profileOf(g.name, fresh), reading);
              const after = r.university && r.university.profile;
              if (!r.unchanged && after && !after.own && (after.courses || []).length) out.filled.push(u.name); else out.ownKept.push(u.name);
            }
          } catch (e) { out.refused.push(`${g.name}: ${e.message}`); }
        }
        if (batch.length || readingsOnly.length) facts.refreshMany(batch, readingsOnly);
        out.ok = out.courses > 0;
        if (!out.ok && !out.error) out.error = 'Study Info Centre listed no UK course.';
      } catch (e) {
        out.error = String((e && e.message) || e);
        out.needsCode = Boolean(e && e.needsCode);
        out.login = Boolean(e && (e.loginRefused || e.noLogin));
        out.notConnected = Boolean(e && e.notConnected);
        try { if (sic && !out.notConnected) sic.markProblem(out.error, out.needsCode); } catch (err) { /* told below */ }
      }
      const d = read();
      writeFileAtomic(file, JSON.stringify({ runs: [{ at: now().toISOString(), started, by, ok: out.ok, courses: out.courses, universities: out.universities, failedPages: out.failedPages.length, ...(out.error ? { error: out.error.slice(0, 300) } : {}) }, ...(d.runs || [])].slice(0, 20) }, null, 1));
      if (out.ok) { try { sic.markRead({ courses: out.courses, universities: out.universities, matched: out.universities - out.added.length, unmatched: out.added.length, byIntake: Object.fromEntries(Object.entries(out.perIntake).map(([k, v]) => [k, v.courses])) }); } catch (e) { /* the reading is written */ } }
      try { record(linesOf(out)); } catch (e) { /* Activity is not essential */ }
      try { await onRun(out); } catch (e) { /* telling Admin never stops the reading */ }
      return out;
    })().finally(() => { running = null; });
    return running;
  }
  const lastRun = () => (read().runs || [])[0] || null;
  const lastGood = () => (((read().runs || []).find((r) => r.ok)) || {}).at || '';
  // Weekly: due when connected and no good reading for 7 days; a failed try is not repeated within 3 hours.
  const due = (date = now()) => {
    if (!enabled || running || !sic || !sic.connected()) return false;
    const l = lastRun();
    if (l && date.getTime() - Date.parse(l.at) < 3 * 3600000) return false;
    const g = lastGood();
    return !g || date.getTime() - Date.parse(g) >= 7 * 86400000;
  };
  const tick = () => { if (due()) run('schedule').catch(() => {}); };
  return { run, due, tick, isRunning: () => Boolean(running), enabled: () => enabled, lastRun, lastGood };
}

// The reading in plain words for Activity: the courses and universities per intake, and what it did in Universities.
function linesOf(out) {
  if (!out.ok) return [`Study Info Centre could not be read: ${out.error || 'no course came back'}`];
  const per = Object.entries(out.perIntake).map(([k, v]) => `${k}: ${v.courses} courses at ${v.universities} universities`).join('; ');
  const names = (list) => (list.length ? ` (${list.slice(0, 12).join(', ')}${list.length > 12 ? ', ...' : ''})` : '');
  return [
    `Study Info Centre read: ${out.courses} UK courses of ${out.universities} universities. ${per}.`,
    `In Universities: ${out.added.length} added${names(out.added)}, ${out.filled.length} filled in${names(out.filled)}, ${out.read.length} read again from Study Info Centre, ${out.same} already complete${out.ownKept.length ? `, ${out.ownKept.length} kept as the team wrote them${names(out.ownKept)}` : ''}${out.refused.length ? `; not written: ${out.refused.slice(0, 5).join('; ')}` : ''}.`,
    ...(out.failedPages.length || out.stopped ? [`Study Info Centre: ${out.failedPages.length} of ${out.pages} pages of its course search could not be read${out.stopped ? '; the reading stopped there and goes on from that page next time' : ' and are read again next time'}.`] : []),
  ];
}

module.exports = { createSicRefresh, linesOf, PARTNER };
