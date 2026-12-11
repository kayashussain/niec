// Universities as the counsellor's tool for a student's options (the owner, 11 Dec 2026: "please be serious on university section, we
// cannot work, we couldn't give students options, make it strong ... we have to go very aggressive onto the April May intake").
//
// What each course row says beyond its name, worked out once on the server from what the partners and the pages give (nothing stored
// changes; nothing is filled in by itself):
//   entryOf(english, academic)   { entry: "IELTS 6.0 (5.5) · 2:2 degree...", ielts: [6, 5.5] | null } the requirement in short
//   feeOf(text)                  the lowest yearly amount in pounds a fee line gives (19800), else null
//   hasScholarship(text)         whether a scholarship line names one ("£2,000", "20%", "Available"), not "No" or "Not given"
//
// Coverage (Admin and the Manager, the "Coverage" line beside Data readings): for each intake, the universities with courses, with a
// page naming the intake only and with nothing; the courses, open, and without a fee, an entry requirement or an apply-by date; for each
// partner reading (the main partner of a page), its last reading and its courses per intake, and how that changed since the daily
// backup taken before the last partner reading.
//   coverage({ universities, seasons, list, pageData, sinceUniversities, since, runs, duplicates })
const { testOf, overallOf, bandOf } = require('./eligibility');
const FP = require('./fact-present');
const IntakeWindow = require('./intake-window');

const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
// The IELTS line of an English requirement: its overall score and lowest band ("IELTS: 6.0 overall (no band below 5.5)" is [6, 5.5]).
function ieltsOf(english) {
  const lines = String(english || '').split(/\n|;\s*/).map((x) => x.trim()).filter(Boolean);
  for (const line of lines) {
    if (testOf(line) !== 'IELTS') continue;
    const score = line.replace(/^[^\d]*?(?=\d)/, '');
    const o = overallOf(score);
    if (o === null || o > 9) continue;
    const b = bandOf(score);
    return [o, b !== null && b <= o ? b : null];
  }
  return null;
}
const num1 = (n) => (Number.isInteger(n) ? n.toFixed(1) : String(n));
// The academic requirement in a few words: its first sentence or line, cut at about 70 letters.
function academicShort(academic) {
  const first = String(academic || '').split('\n').map((x) => x.replace(/^[\s•*-]+/, '').trim()).find((x) => x && !/^(n\/?a|none|not given|-)$/i.test(x)) || '';
  const one = tidy(first.split(/(?<=[a-z0-9)])\.\s/i)[0]).replace(/\.$/, '');
  return one.length <= 72 ? one : `${one.slice(0, 70).replace(/\s+\S*$/, '')}...`;
}
function entryOf(english, academic) {
  const ielts = ieltsOf(english);
  const eng = ielts ? `IELTS ${num1(ielts[0])}${ielts[1] !== null ? ` (${num1(ielts[1])})` : ''}` : (/waiver|\bmoi\b|medium of instruction/i.test(String(english || '')) ? 'English waiver possible' : '');
  const acad = academicShort(academic);
  return { entry: [eng, acad].filter(Boolean).join(' · '), ielts };
}
// The lowest yearly fee in pounds a line gives ("£19,800 a year", "£16,950 to £18,700", "Starts from 15500* GBP"); null when none.
// A fee given for a term, a semester, a module or a credit is not a year's: none is taken (the filter leaves the course out). A fee of
// several lines is read by its first line with an amount (the course's own figure; the lines under it break it down by term or route).
function feeOf(text) {
  const t = FP.pounds(String(text || '')).split('\n').map((x) => x.trim()).find((x) => /£\s?\d/.test(x)) || '';
  if (/\b(?:a|per|each|every|\/)\s*(?:term|semester|trimester|module|credit|month)s?\b|\bterm[- ]?\d/i.test(t) && !/\b(?:a|per)\s*(?:year|annum)\b|annual|yearly/i.test(t)) return null;
  const amounts = [...t.matchAll(/£\s?(\d[\d,]*)(?:\.\d+)?/g)].map((m) => Number(m[1].replace(/,/g, ''))).filter((n) => n >= 1000 && n <= 90000);
  return amounts.length ? Math.min(...amounts) : null;
}
function hasScholarship(text) {
  const t = tidy(text);
  if (!t || /^(no|none|nil|n\/?a|not (given|available|offered|applicable)|no scholarships?( available)?)\.?$/i.test(t)) return false;
  return Boolean(FP.scholarshipAmount(t)) || /scholarship|bursar|discount|waiver|available|£|%/i.test(t);
}

// ---- coverage ----
// The partner a page is read from (its main partner), else the Navitas toolkit, else the university's own page (typed or read from
// its website).
function readFrom(u) {
  const P = u && u.profile;
  if (P && !P.own && P.source && P.source.partner) return P.source.partner;
  if (u && u.source && u.source.navitas) return 'Navitas toolkit';
  return 'Own page';
}
const APPLY_BOARD_READ = '2026-11-20T00:00:00.000Z';
function lastReadOf(u, partner) {
  const P = u && u.profile;
  if (partner === 'Navitas toolkit') return (u.source && u.source.navitas && u.source.navitas.at) || '';
  if (!P || P.own) return '';
  // Apply Board cannot be read (its sign-in asks a person to prove they are not a robot): its courses are those read on 20 Nov 2026,
  // whatever date another partner's filling put on the page (11 Dec 2026: "keep them, show their age").
  if (partner === 'Apply Board') return (P.readings && P.readings['Apply Board'] && P.readings['Apply Board'].at) || APPLY_BOARD_READ;
  return (P.readings && P.readings[partner] && P.readings[partner].at) || P.readAt || '';
}
// Per intake: how many courses each partner's pages give (the pages read from it first).
function perPartner(universities, seasons, pageData) {
  const out = {};
  universities.forEach((u) => {
    const partner = readFrom(u);
    const row = out[partner] || (out[partner] = { partner, universities: 0, lastRead: '', courses: {} });
    row.universities += 1;
    const at = lastReadOf(u, partner);
    if (at > row.lastRead) row.lastRead = at;
    seasons.forEach((s) => {
      let n = 0;
      try { n = (pageData(u, s).courses || []).length; } catch (e) { n = 0; }
      row.courses[s.code] = (row.courses[s.code] || 0) + n;
    });
    // A partner that also fills other partners' pages (Study Info Centre, answer 99): those pages, and its own courses per intake there.
    FILLERS.forEach((f) => {
      const R = u.profile && u.profile.readings && u.profile.readings[f];
      if (!R || f === partner) return;
      const r = out[`${f}|fills`] || (out[`${f}|fills`] = { partner: f, universities: 0, lastRead: '', courses: {}, fills: true });
      r.universities += 1;
      if ((R.at || '') > r.lastRead) r.lastRead = R.at;
      seasons.forEach((s) => { r.courses[s.code] = (r.courses[s.code] || 0) + Object.entries(R.counts || {}).filter(([m]) => s.startsWith(m)).reduce((n, [, v]) => n + v, 0); });
    });
  });
  return out;
}
const FILLERS = ['Study Info Centre'];
const ORDER = ['Real Dreams', 'Adventus', 'Apply Board', 'Study Info Centre', 'Navitas toolkit', 'Own page'];
// `askOf(u)` (Admin and the Manager): for a page naming an intake with no course list, who to ask and where to look ({ partner, email,
// website }), so the Coverage window can offer "Ask the partner" (the person's own email, written for them; nothing is sent by itself)
// and "Check the university's page" (11 Dec 2026, the owner: "go deep on the intake").
function coverage({ universities, seasons, list, pageData, sinceUniversities = null, since = null, runs = [], duplicates = 0, now = new Date(), askOf = null }) {
  const intakes = seasons.map((s) => {
    const rows = list(s);
    const withCourses = rows.filter((u) => u.courseCount > 0);
    const named = rows.filter((u) => !(u.courseCount > 0) && (u.intakes || []).length);
    const none = rows.filter((u) => !(u.courseCount > 0) && !(u.intakes || []).length);
    let courses = 0; let open = 0; let noFee = 0; let noEntry = 0; let noDate = 0;
    const gaps = []; // the universities with the most courses lacking a fee or an entry requirement, for Admin to fill first
    const byId = new Map(rows.map((x) => [x.id, x]));
    universities.forEach((u) => {
      const g = byId.get(u.id);
      if (!g || !(g.courseCount > 0)) return;
      let d;
      try { d = pageData(u, s); } catch (e) { return; }
      let f = 0; let e = 0; let nd = 0;
      (d.courses || []).forEach((c) => {
        courses += 1;
        const L = FP.levelCard(d.levels, c.level) || {};
        const fee = c.fee || L.tuition || '';
        const english = c.english || L.english || ''; const academic = c.academic || L.academic || '';
        if (!/\d/.test(String(fee))) { noFee += 1; f += 1; } // no amount at all (a term's fee is a fee given)
        if (!tidy(english) && !tidy(academic)) { noEntry += 1; e += 1; }
        const due = FP.deadlineFor(c, [s]) || (g.next ? g.next.when : '');
        if (!due) { noDate += 1; nd += 1; }
        const parsed = due ? FP.parseDate(due) : null;
        const days = parsed ? FP.daysLeft(parsed.date, now) : null;
        if (!g.closed && !(typeof days === 'number' && days < 0)) open += 1;
      });
      // 11 Dec 2026 (the owner: "list what is still missing per university"): every university with a gap after every partner was read,
      // with its courses lacking a fee, an entry requirement or an apply-by date, and the partner it is read from.
      if (f || e || nd) gaps.push({ id: u.id, name: u.name, noFee: f, noEntry: e, noDate: nd, courses: (d.courses || []).length, from: readFrom(u) });
    });
    gaps.sort((a, b) => (b.noFee + b.noEntry + b.noDate) - (a.noFee + a.noEntry + a.noDate) || a.name.localeCompare(b.name));
    const names = (xs) => xs.map((u) => ({ id: u.id, name: u.name })).sort((a, b) => a.name.localeCompare(b.name));
    const byUni = new Map(universities.map((u) => [u.id, u]));
    const asked = (xs) => names(xs).map((x) => { let a = null; try { a = askOf ? askOf(byUni.get(x.id) || x) : null; } catch (e) { a = null; } return a ? { ...x, ...a } : x; });
    return { code: s.code, title: s.title, range: s.range, withCourses: withCourses.length, named: named.length, none: none.length, courses, open, noFee, noEntry, noDate,
      namedList: asked(named), noneList: names(none), gaps: gaps.slice(0, 400) };
  });
  const nowBy = perPartner(universities, seasons, pageData);
  const thenBy = sinceUniversities ? perPartner(sinceUniversities, seasons, pageData) : null;
  const partners = Object.values(nowBy).sort((a, b) => (ORDER.indexOf(a.partner) + 1 || 99) - (ORDER.indexOf(b.partner) + 1 || 99)).map((r) => ({
    ...r,
    ...(thenBy ? { change: Object.fromEntries(seasons.map((s) => [s.code, (r.courses[s.code] || 0) - ((thenBy[r.partner + (r.fills ? '|fills' : '')] && thenBy[r.partner + (r.fills ? '|fills' : '')].courses[s.code]) || 0)])) } : {}),
  }));
  const last = (runs || [])[0] || null;
  return { intakes, partners, since, duplicates, universities: universities.length, lastRun: last ? { at: last.at, by: last.by, ok: Boolean(last.ok), read: last.read || 0, kept: last.kept || 0 } : null };
}
// The daily backup to compare with: the newest one taken before the last partner reading started (else the newest before now).
function backupBefore(list, startedAt) {
  const t = startedAt ? Date.parse(startedAt) : Date.now();
  return (list || []).filter((b) => b && b.createdAt && Date.parse(b.createdAt) < t).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] || null;
}

module.exports = { entryOf, ieltsOf, feeOf, hasScholarship, academicShort, coverage, readFrom, backupBefore, seasons: () => IntakeWindow.choices() };
