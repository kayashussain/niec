// The Thursday refresh (the owner, 20 Nov 2026): every Thursday from 2 a.m. office time, the courses, requirements and dates of the intake
// worked on (intake-window.js)
// for each university are read again from the partner it was read from, with the login saved on that partner's B2B card, so the team
// never types them:
//
//   Real Dreams   the Route2Uni portal (its login gives a token; each university's page is read as the portal itself reads it)
//   Adventus      the Adventus course search, as a student from Nepal, for the university's campuses and the quarters of the intake
//                 worked on; only courses starting in that intake are kept
//   Apply Board   not read: its sign-in asks a person to prove they are not a robot. Those pages keep what was read on 20 Nov 2026.
//
// What is kept: a university that now lists no course of the intake worked on keeps its last courses (a portal that answers empty for a moment
// never empties a page). A course that is no longer listed simply leaves the page: a student's shortlist and a task keep the course's
// name as they were given, so nothing breaks. The pictures, the about and anything else on the page stay as they are.
// Every run is written in Activity (how many universities were read, and anything that failed). PARTNER_REFRESH=off switches it off.

const { samePartner } = require('./partner-names');
const Names = require('./uni-names');
const fs = require('fs');
const path = require('path');
const { writeFileAtomic, localDate } = require('../shared/server-utils');

const TIME_ZONE = 'Asia/Kathmandu';
const FP = require('./fact-present');
const LEVELS = FP.LEVEL_ORDER.filter((l) => l !== 'Other courses');
const OTHER = 'Other courses';
const tidy = (s) => String(s == null ? '' : s).replace(/[\u2013\u2014]/g, '-').replace(/ /g, ' ').replace(/[\t ]+/g, ' ').replace(/ *\n */g, '\n').trim();
const strip = (html) => tidy(String(html || '').replace(/<\/(p|div|li|h\d)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&[a-z]+;/g, ' ')).replace(/\n{2,}/g, '\n');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${Number(m[3])} ${MON[m[2] - 1]} ${m[1]}` : ''; };
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const month = (iso) => { const m = /^(\d{4})-(\d{2})/.exec(iso || ''); return m ? `${FULL[m[2] - 1]} ${m[1]}` : ''; };
const money = (n, cur = 'GBP') => (n ? `${cur === 'GBP' ? '£' : `${cur} `}${Number(n).toLocaleString('en-GB', { maximumFractionDigits: 0 })}` : '');
// The intakes kept: those of the intake worked on (intake-window.js: January, May or September, whichever comes next; it was January,
// February and March 2027, the owner, 20 Nov 2026). Worked out at each reading, so the refresh moves on to the next intake by itself.
const IntakeWindow = require('./intake-window');
// Version 1.3 (the owner, 2 Dec 2026): the seasons READ are the one worked on and the two after it (January, May and September 2027 from
// 28 Nov 2026), so a university whose deadline has passed can show the next intake. Which one a page shows is decided on the page (fact-present.js liveSeason).
const isJan = (s) => { const parts = IntakeWindow.readParts(); return parts.some((p) => p.startsWith(s)) || parts.some((p) => p.startsWith(intakeWords(s))); };
// A start month in the one spelling every page reads ("Apr-27" -> "April 2027"; 11 Dec 2026). A portal may also write the intake around
// the month ("May Intake 2027", "Intake: May 2027", "2027 May", "May 2027 intake"): the word "intake" goes and the year moves after the
// month, so such a course is not lost for its spelling (11 Dec 2026, the April/May measure: every Route2Uni course read was January).
const intakeWords = (s) => {
  const t = tidy(s).replace(/\bintakes?\b\s*:?/gi, ' ').replace(/\s+/g, ' ').trim();
  const m = /^(\d{4})[\s\-/,]+([A-Za-z]{3,9})\.?$/.exec(t);
  return m ? `${m[2]} ${m[1]}` : t;
};
const startName = (s) => IntakeWindow.startName(intakeWords(s));
// Adventus filters its intakes by calendar quarter ("2027 Q1: Jan, Feb, Mar"): the quarters of the intake worked on.
const QUARTER_MONTHS = ['Jan, Feb, Mar', 'Apr, May, Jun', 'Jul, Aug, Sep', 'Oct, Nov, Dec'];
const adventusIntakes = (w = IntakeWindow.readParts()) => {
  const seen = new Set();
  return (Array.isArray(w) ? w : [w]).flatMap((x) => x.quarters.map((q) => ({ name: `${x.year} Q${q}: ${QUARTER_MONTHS[q - 1]}`, id: `intakes-${x.year}-Q${q}` }))).filter((i) => !seen.has(i.id) && seen.add(i.id));
};
const mode = (list) => { const c = {}; list.filter(Boolean).forEach((x) => { c[x] = (c[x] || 0) + 1; }); return (Object.entries(c).sort((a, b) => b[1] - a[1])[0] || [''])[0]; };
const range = (nums, cur) => { const v = nums.filter((x) => x > 0); if (!v.length) return ''; const lo = Math.min(...v); const hi = Math.max(...v); return lo === hi ? `${money(lo, cur)} a year` : `${money(lo, cur)} to ${money(hi, cur)} a year`; };
// The level of a course: the same reading as the page (fact-present.js), in the owner's order (20 Nov 2026).
const levelOf = (name, hint = '') => FP.levelOf(name, hint) || OTHER;
const order = (l) => { const i = LEVELS.indexOf(l); return i < 0 ? 99 : i; };
const finish = (levels, courses, deadlines) => {
  // One line per course: the same course at two campuses or two intakes is one course with both.
  const byName = new Map();
  courses.filter((c) => c.name).forEach((c) => {
    const k = c.name.toLowerCase();
    const was = byName.get(k);
    if (!was) { byName.set(k, { ...c }); return; }
    const join = (a, b) => [...new Set([...String(a || '').split(/,\s*/), ...String(b || '').split(/,\s*/)].filter(Boolean))].join(', ');
    was.campus = join(was.campus, c.campus);
    was.start = sortStarts(join(was.start, c.start));
    Object.keys(c).forEach((f) => { if (!was[f] && c[f]) was[f] = c[f]; });
  });
  const list = [...byName.values()].sort((x, y) => order(x.level) - order(y.level) || x.name.localeCompare(y.name));
  const lv = Object.values(levels).filter((x) => list.some((c) => c.level === x.level) || LEVELS.includes(x.level)).sort((x, y) => order(x.level) - order(y.level))
    .map((x) => ({ level: x.level, academic: x.academic || '', english: x.english || '', tuition: x.tuition || '', scholarship: x.scholarship || '', extra: x.extra || '' }));
  return { levels: lv, courses: list, deadlines: deadlines.slice(0, 12) };
};
const monthKey = (x) => { const m = /^([A-Za-z]+)\s+(\d{4})/.exec(String(x).trim()); return m ? Number(m[2]) * 12 + FULL.indexOf(m[1]) : FULL.indexOf(String(x).split(' ')[0]); };
// How many courses start in each month (kept with a partner's reading, so Coverage can count a partner that fills in other pages).
const startCounts = (courses) => { const o = {}; (courses || []).forEach((c) => new Set(String(c.start || '').split(/,\s*/).map((x) => x.trim()).filter(Boolean)).forEach((x) => { o[x] = (o[x] || 0) + 1; })); return o; };
const sortStarts = (s) => String(s || '').split(/,\s*/).filter(Boolean).sort((a, b) => monthKey(a) - monthKey(b)).join(', ');

// ---- filling in from another partner (the owner, 20 Nov 2026) ----
// What a counsellor needs to decide must never be missing: where the partner a university is read from does not give an entry
// requirement, an English test, a fee or a scholarship, another partner that offers the same university fills the gap. The courses
// stay those of the first partner; only empty places are filled, nothing written is replaced.
const DEGREE = [[/bachelor of arts/g, 'ba'], [/bachelor of science/g, 'bsc'], [/bachelor of engineering/g, 'beng'], [/bachelor of laws/g, 'llb'], [/master of science/g, 'msc'], [/master of arts/g, 'ma'], [/master of business administration/g, 'mba'], [/master of laws/g, 'llm'], [/master of engineering/g, 'meng'], [/master of research/g, 'mres'], [/master of public health/g, 'mph']];
// "Bachelor of Arts (Honours) - Accounting and Finance (NN41)" and "BA (Hons) Accounting and Finance" are the same course.
function courseKey(name) {
  // Only brackets that carry no meaning go: "(Hons)", a partner's code such as "(NN41)" or "(CID921)". "(Extended)", "(Distance
  // Learning)", "(2 Term)" or "(Top-up)" make another course and stay.
  let t = String(name || '').replace(/\((?:hons|honours)\)/gi, ' ').replace(/\((?:[A-Z]{1,4}\d{2,4}|[A-Z0-9]{3,6})\)/g, ' ').toLowerCase().replace(/top\s*-?\s*up/g, ' top up ').replace(/[()]/g, ' ');
  DEGREE.forEach(([re, to]) => { t = t.replace(re, to); });
  return t.replace(/\bhonours\b|\bhons\b|&/g, ' ').replace(/\b(and|in|of)\b/g, ' ').replace(/[^a-z0-9]+/g, '');
}
const FIELDS_L = ['academic', 'english', 'tuition', 'scholarship', 'extra'];
// A deadline is the partner's own, so it is never taken from another partner.
const FIELDS_C = ['fee', 'duration', 'campus', 'scholarship', 'english', 'academic'];
function fillIn(base, extra) {
  if (!extra) return base;
  const levels = (base.levels || []).map((L) => ({ ...L }));
  const used = new Set(levels.map((L) => L.level));
  (extra.levels || []).forEach((E) => {
    const L = levels.find((x) => x.level === E.level);
    if (L) FIELDS_L.forEach((f) => { if (!String(L[f] || '').trim() && String(E[f] || '').trim()) L[f] = E[f]; });
    else if ((base.courses || []).some((c) => c.level === E.level) && !used.has(E.level)) levels.push({ ...E });
  });
  levels.sort((x, y) => order(x.level) - order(y.level));
  const index = new Map();
  (extra.courses || []).forEach((c) => { const k = courseKey(c.name); if (k && !index.has(k)) index.set(k, c); });
  const courses = (base.courses || []).map((c) => {
    const e = index.get(courseKey(c.name));
    if (!e) return c;
    const out = { ...c };
    FIELDS_C.forEach((f) => { if (!String(out[f] || '').trim() && String(e[f] || '').trim()) out[f] = e[f]; });
    return out;
  });
  const deadlines = (base.deadlines || []).length ? base.deadlines : (extra.deadlines || []);
  return addSeasons({ ...base, levels, courses, deadlines }, extra);
}
// A season the page lists no course for, filled from another partner (11 Dec 2026, the owner: "I cannot see any university for April
// May"; answer 30: gaps filled, nothing overwritten). Route2Uni listed only January for a university whose Adventus reading had May
// 2027 courses, and the page showed none for April/May. Where the page has no course starting in a season read (January, April/May,
// September) and the other partner has some, the other partner's courses of that season are added: a course the page already has
// (by its name, however each partner writes it) gains that season's start months; any other comes in with only those months. Its
// dates for that season come with them ("May 2027: Apply by ..."), as that partner gives them. Nothing the page has is changed.
function addSeasons(base, extra) {
  if (!extra || !(extra.courses || []).length) return base;
  const parts = IntakeWindow.readParts();
  const has = (list, p) => (list || []).some((c) => String(c.start || '').split(/,\s*/).some((x) => p.startsWith(x.trim())));
  const missing = parts.filter((p) => !has(base.courses, p) && has(extra.courses, p));
  if (!missing.length) return base;
  const inMissing = (x) => missing.some((p) => p.startsWith(x.trim()));
  const courses = (base.courses || []).map((c) => ({ ...c }));
  const byKey = new Map(courses.map((c) => [courseKey(c.name), c]));
  (extra.courses || []).forEach((e) => {
    const add = String(e.start || '').split(/,\s*/).filter((x) => x.trim() && inMissing(x));
    if (!add.length) return;
    const mine = byKey.get(courseKey(e.name));
    if (mine) { mine.start = sortStarts([...new Set([...String(mine.start || '').split(/,\s*/).filter(Boolean), ...add])].join(', ')); return; }
    const c = { ...e, start: sortStarts(add.join(', ')) };
    // The other partner's date is of the first intake it lists: kept only when that intake is one of the seasons added.
    if (c.deadline && !String(e.start || '').split(/,\s*/).slice(0, 1).some((x) => inMissing(x))) delete c.deadline;
    courses.push(c);
    byKey.set(courseKey(e.name), c);
  });
  const HEAD = /^([A-Za-z]+\.?\s+\d{4})\s*:/;
  const headed = (l, p) => { const h = HEAD.exec(String(l).trim()); return Boolean(h && p.startsWith(h[1])); };
  const lines = (base.deadlines || []).slice();
  missing.forEach((p) => {
    if (lines.some((l) => headed(l, p))) return;
    // A line with no heading belongs to the first season read; written with its season when it comes from another partner.
    (extra.deadlines || []).forEach((l) => {
      if (headed(l, p)) lines.push(l);
      else if (!HEAD.test(String(l).trim()) && p === parts[0] && !lines.length) lines.push(`${p.label}: ${l}`);
    });
  });
  courses.sort((x, y) => order(x.level) - order(y.level) || x.name.localeCompare(y.name));
  return { ...base, courses, deadlines: lines.slice(0, 12) };
}

// ---- Route2Uni (Real Dreams): one university's page, as the portal gives it ----
// Two answers for one university (the open intake, then every intake) as one: the first answer's details, the courses and intake
// periods of both, each once (a course by its name, level, intake and city; a period by its intake).
function joinRoute2Uni(a, b) {
  if (!a || typeof a !== 'object') return b && typeof b === 'object' ? b : a;
  if (!b || typeof b !== 'object') return a;
  const once = (list, key) => { const seen = new Set(); return list.filter((x) => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; }); };
  const courses = once([...(a.courses || []), ...(b.courses || [])], (c) => [c.name, c.courseLevelName, startName(c.intakeName), c.cityName || c.campusLocation || ''].map((x) => String(x || '').toLowerCase()).join('|'));
  const intakePeriods = once([...(a.intakePeriods || []), ...(b.intakePeriods || [])], (p) => startName(p.intakeName).toLowerCase());
  const out = { ...a, courses, intakePeriods };
  ['entryRequirements', 'languageTests', 'englishProficiency', 'feeStructures', 'scholarships'].forEach((k) => { if (!(a[k] || []).length && (b[k] || []).length) out[k] = b[k]; });
  return out;
}
const r2uLevel = (n) => ({ "Enhanced Extended Master's": 'Extended Masters', 'Doctor of Business Administration (DBA)': 'PhD', Nursing: 'Undergraduate' }[n] || (LEVELS.includes(n) ? n : levelOf(n)));
function fromRoute2Uni(u) {
  const per = {};
  const L = (n) => { const k = r2uLevel(n); per[k] = per[k] || { level: k }; return per[k]; };
  (u.entryRequirements || []).forEach((e) => { const x = L(e.courseLevelName); x.academic = tidy((e.criteria || []).join('\n')); if (e.gapYearsAllowed) x.extra = tidy(`Study gap: ${e.gapAccepted ? e.gapYearsAllowed : 'not accepted'}`); });
  (u.languageTests || []).forEach((t) => { const x = L(t.courseLevelName); x.english = tidy([x.english, `${t.languageTestName}: ${tidy(t.requiredScore)}`].filter(Boolean).join('\n')); });
  (u.englishProficiency || []).forEach((e) => { const x = L(e.courseLevelName); x.english = tidy([x.english, `Waiver: ${tidy((e.criteria || []).join('\n'))}`].filter(Boolean).join('\n')); });
  (u.feeStructures || []).forEach((f) => { const x = L(f.courseLevelName); x.tuition = tidy((f.tuitionRange || []).map((t) => `${tidy(t.description).replace(/:$/, '')} ${money(t.amount)}`).join('\n')); });
  (u.scholarships || []).forEach((s) => { const x = L(s.courseLevelName); x.scholarship = tidy((s.amounts || []).join(' ')); });
  // Version 1.1: the window can hold two seasons (January and May from 1 January), so the dates of every intake in it are kept, each
  // line headed by its intake when there is more than one.
  const periods = (u.intakePeriods || []).filter((i) => isJan(i.intakeName) && i.deadlineInfo);
  const deadlines = periods.flatMap((p) => tidy(p.deadlineInfo).split('\n').map((l) => l.replace(/^[•\-\s]+/, '').trim()).filter(Boolean)
    .map((l) => (periods.length > 1 || !IntakeWindow.readParts()[0].startsWith(startName(p.intakeName)) ? `${startName(p.intakeName)}: ${l}` : l)));
  const courses = (u.courses || []).filter((c) => isJan(c.intakeName)).map((c) => ({ name: tidy(c.name), level: r2uLevel(c.courseLevelName), start: startName(c.intakeName), campus: tidy(c.cityName || c.campusLocation || '') }));
  return finish(per, courses, deadlines);
}

// ---- Adventus: the courses of the intake worked on at the university's campuses ----
const advEnglish = (reqs) => {
  const lang = (reqs || []).find((r) => r.type === 'language'); if (!lang) return '';
  return (lang.meta || []).map((m) => {
    const [k, v] = Object.entries(m)[0] || []; if (!v || !v.overall_score) return '';
    const name = { ielts_academic: 'IELTS', ielts_ukvi: 'IELTS UKVI', toefl: 'TOEFL', pte: 'PTE', duolingo: 'Duolingo' }[k] || String(k).toUpperCase();
    const c = v.language_score_conditions || v.score_conditions;
    // The lowest part: the condition when written, else the lowest of the four parts when each is given.
    const parts = ['reading', 'writing', 'speaking', 'listening'].map((x) => Number(v[x] && v[x].score)).filter((x) => x > 0);
    const low = c && c.score ? c.score : parts.length === 4 ? String(Math.min(...parts)) : '';
    return `${name}: ${v.overall_score.score} overall${low ? ` (no band below ${low})` : ''}`;
  }).filter(Boolean).join('\n');
};
const advAcademic = (reqs) => {
  const ed = (reqs || []).find((r) => r.type === 'education'); if (!ed) return '';
  return (ed.meta || []).map((m) => { const [k, v] = Object.entries(m)[0] || []; const g = v && v.grade_requirements && v.grade_requirements.grade; if (!g) return ''; return `${{ pg: "Bachelor's degree", ug: 'Grade 12', grade_12th: 'Grade 12', diploma: 'Diploma' }[k] || String(k).replace(/_/g, ' ')}: ${g}%`; }).filter(Boolean).join('\n');
};
function fromAdventus(list) {
  const rows = list.map((c) => ({ c, lvl: levelOf(c.course_name, c.studylevel_filter_group === 'Other' ? '' : c.studylevel_filter_group), ik: (c.intakes || []).find((i) => isJan(i.name)) || {}, iks: (c.intakes || []).filter((i) => isJan(i.name)) })).filter((x) => x.ik.name);
  const per = {};
  rows.forEach(({ c, lvl }) => { (per[lvl] = per[lvl] || { level: lvl, cs: [] }).cs.push(c); });
  Object.values(per).forEach((x) => {
    const cs = x.cs; delete x.cs;
    x.academic = mode(cs.map((c) => advAcademic(c.entry_requirement)));
    x.english = mode(cs.map((c) => advEnglish(c.entry_requirement)));
    x.tuition = range(cs.map((c) => c.cost_amount), cs[0].course_cost_currency || 'GBP');
    x.scholarship = mode(cs.map((c) => tidy(typeof c.scholarship === 'string' ? strip(c.scholarship) : '')));
    const dep = mode(cs.map((c) => (c.cas_amount_value ? money(c.cas_amount_value, c.cas_amount_currency || 'GBP') : '')));
    if (dep) x.extra = `Deposit for CAS: ${dep}`;
  });
  // Each season read has its own closing day (the most common among its courses); a line is headed by its season unless it is the first read.
  const seasons = IntakeWindow.readParts();
  const closes = seasons.map((p, k) => ({ p, k, close: mode(rows.map(({ iks }) => (iks.find((i) => p.startsWith(i.name)) || {}).application_close).filter(Boolean)) })).filter((x) => x.close);
  const deadlines = closes.map(({ p, k, close }) => `${k === 0 && closes.length === 1 ? '' : p.label + ': '}Apply by ${day(close)} (most courses)`);
  const courses = rows.map(({ c, lvl, ik, iks }) => ({ name: tidy(c.course_name), level: lvl, start: sortStarts([...new Set(iks.map((i) => month(i.term_start) || startName(String(i.name || '').replace(/ - .*$/, ''))))].join(', ')), deadline: day(ik.application_close), fee: c.cost_amount ? `${money(c.cost_amount, c.course_cost_currency)} a ${c.course_cost_unit || 'year'}` : '', duration: c.course_duration ? `${c.course_duration} ${c.course_duration_unit}` : '', campus: tidy((c.campuses || []).map((x) => x.name).join(', ')),
    scholarship: tidy(typeof c.scholarship === 'string' ? strip(c.scholarship) : ''), english: advEnglish(c.entry_requirement), academic: advAcademic(c.entry_requirement) }));
  return finish(per, courses, deadlines);
}

// ---- Study Info Centre (agentsic.com, proposed answer 99): every UK course of its course search, by university ----
// Its intakes are months with no year ("January", Open or Closed; the year is chosen when applying), each with its own "apply by" day
// and month. An open month is read as the next start of that month among the seasons read (January, April/May, September), so
// "January" is January 2027 today; a closed month is left out. A year, if a course gives one, is taken as given. To check on the first
// live reading: whether an intake carries a year, and the exact names of the fee, level and address fields (sic-reader.js).
const SIC_UK = /united kingdom|^uk$|great britain|england|scotland|wales|northern ireland/i;
// A month as a word ("April") or as its number ("4", as the search's own filter writes it).
const monthIndex = (w) => { const t = String(w == null ? '' : w).trim(); if (/^\d{1,2}$/.test(t)) return Number(t) >= 1 && Number(t) <= 12 ? Number(t) - 1 : -1; const m = /^([A-Za-z]{3})/.exec(t); return m ? MON.findIndex((x) => x.toLowerCase() === m[1].toLowerCase()) : -1; };
const sicPlace = (a) => { const x = (a && a.address) || a || {}; const c = (x.continent && x.continent.country) || {}; return { city: tidy((c.state && c.state.city && c.state.city.name) || x.city_name || x.city__name || x.city || ''), country: tidy(c.name || x.country_name || x.country__name || x.country || '') }; };
const sicCurrency = (c) => { const t = String(c || '').trim(); return /gbp|pound|£/i.test(t) || !t ? 'GBP' : /^[A-Za-z]{3}$/.test(t) ? t.toUpperCase() : t; };
function sicStarts(c, parts = IntakeWindow.readParts()) {
  return (Array.isArray(c.intake) ? c.intake : []).filter((i) => i && !/closed/i.test(String(i.status || ''))).map((i) => {
    const m = monthIndex(i.month);
    if (m < 0) return null;
    const y = Number(i.year) || 0;
    const part = parts.find((p) => p.months.includes(m) && (!y || p.year === y));
    if (!part) return null;
    const am = monthIndex(i.apply_month);
    const dd = Number(String(i.apply_date || '').replace(/\D/g, '')) || 0;
    const deadline = am >= 0 && dd >= 1 && dd <= 31 ? `${dd} ${MON[am]} ${am > m ? part.year - 1 : part.year}` : '';
    return { start: `${FULL[m]} ${part.year}`, part, deadline };
  }).filter(Boolean);
}
// The UK courses grouped by their university: [{ name, courses }] (one university may come under two records; they are joined by name).
function sicGroups(list) {
  const by = new Map();
  (list || []).forEach((c) => {
    if (!c || !c.name || !c.institute) return;
    const places = (Array.isArray(c.address) ? c.address : []).map(sicPlace);
    if (places.length && places.every((x) => x.country && !SIC_UK.test(x.country))) return; // a course outside the UK
    const k = tidy(c.institute).toLowerCase();
    const g = by.get(k) || { name: tidy(c.institute), courses: [] };
    g.courses.push(c);
    by.set(k, g);
  });
  return [...by.values()];
}
function fromSic(list) {
  const parts = IntakeWindow.readParts();
  const rows = list.map((c) => {
    const lv = c.degree_level && typeof c.degree_level === 'object' ? c.degree_level.name : c.degree_level || c.program_level || c.level || '';
    return { c, lvl: levelOf(c.name, String(lv || '')), st: sicStarts(c, parts) };
  }).filter((x) => x.st.length);
  const feeOf = (c) => { const f = (Array.isArray(c.fees) ? c.fees : Array.isArray(c.course_fee) ? c.course_fee : [])[0] || {}; const n = Number(String(f.international == null ? '' : f.international).replace(/[^\d.]/g, '')) || 0; const term = String(f.fee_term || f.per_fee || (f.fee_year && !/^\d{4}/.test(String(f.fee_year)) ? f.fee_year : '') || 'Year'); return { n, cur: sicCurrency(f.currency || f.currency__name), term }; };
  const per = {};
  rows.forEach(({ c, lvl }) => { (per[lvl] = per[lvl] || { level: lvl, cs: [] }).cs.push(c); });
  Object.values(per).forEach((x) => {
    const yearly = x.cs.map(feeOf).filter((f) => f.n && /year|annum|annual/i.test(f.term));
    delete x.cs;
    x.tuition = range(yearly.map((f) => f.n), (yearly[0] || {}).cur || 'GBP');
  });
  const closes = parts.map((p, k) => ({ p, k, close: mode(rows.flatMap(({ st }) => st.filter((s) => s.part === p).map((s) => s.deadline)).filter(Boolean)) })).filter((x) => x.close);
  const deadlines = closes.map(({ p, k, close }) => `${k === 0 && closes.length === 1 ? '' : p.label + ': '}Apply by ${close} (most courses)`);
  const courses = rows.map(({ c, lvl, st }) => {
    const f = feeOf(c);
    const term = /year|annum|annual/i.test(f.term) ? 'a year' : /full/i.test(f.term) ? 'for the full course' : `a ${f.term.toLowerCase()}`;
    const d = Number(c.duration) || 0;
    return { name: tidy(c.name), level: lvl, start: sortStarts([...new Set(st.map((s) => s.start))].join(', ')), deadline: st[0].deadline || '',
      fee: f.n ? `${money(f.n, f.cur)} ${term}` : '', duration: d ? `${d} ${String(c.per_duration || 'year').toLowerCase()}${d > 1 && !/s$/i.test(String(c.per_duration || '')) ? 's' : ''}` : '',
      campus: tidy([...new Set((Array.isArray(c.address) ? c.address : []).map((a) => sicPlace(a).city).filter(Boolean))].join(', ')) };
  });
  return finish(per, courses, deadlines);
}
// What one reading of Study Info Centre gave, in plain words for Activity: the courses per intake, and the universities found in
// Universities (gaps filled there) and not (named, for Admin).
function sicLines(st) {
  if (!st) return [];
  const per = IntakeWindow.readParts().map((p) => `${p.title || p.label} ${st.byIntake[p.title || p.label] || 0}`).join(', ');
  const miss = st.unmatched.slice(0, 8).join('; ');
  return [`Study Info Centre: ${st.courses} UK courses of ${st.universities} universities read; courses by intake: ${per}. ${st.matched} of these universities ${st.matched === 1 ? 'is' : 'are'} in Universities (their missing details filled in), ${st.unmatched.length} ${st.unmatched.length === 1 ? 'is' : 'are'} not${miss ? ` (${miss}${st.unmatched.length > 8 ? ' ...' : ''})` : ''}.`];
}

// ---- signing in ----
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
async function route2uniSession(fetchImpl, user, pass) {
  const r = await fetchImpl('https://portal.route2unigroup.com/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA }, body: JSON.stringify({ email: user, password: pass }) });
  const j = await r.json().catch(() => ({}));
  // Version 1.6 (fix round 1): only an answer that turns the login down is marked as refused; a fault of the website (500 and up) is not,
  // so Admin is not told to check a password that was never the cause.
  if (r.status >= 500) throw new Error(`Route2Uni answered ${r.status} at its sign-in (a fault on its website).`);
  // 10 Dec 2026: Route2Uni changed its sign-in. It now answers 200 with the person's details and sends the session as a cookie
  // (access_token, HttpOnly) in place of a token in the answer, so the refresh said "refused" every Thursday although the login was
  // right. Both ways are taken: a token in the answer (as before), or the session cookies it sets.
  const list = r.headers && r.headers.getSetCookie ? r.headers.getSetCookie() : String((r.headers && r.headers.get && r.headers.get('set-cookie')) || '').split(/,(?=\s*[A-Za-z0-9_.-]+=)/).filter(Boolean);
  const jar = list.map((c) => String(c).split(';')[0].trim()).filter((kv) => kv.includes('=') && !/=(deleted)?$/i.test(kv)).join('; ');
  const token = j.token || (j.data && j.data.token) || '';
  if (r.status === 401 || r.status === 403 || r.status === 422 || (!r.ok)) {
    const said = String(j.message || j.error || j.msg || (j.errors && JSON.stringify(j.errors)) || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    throw Object.assign(new Error(`Route2Uni did not accept the login saved on the Real Dreams card (it answered ${r.status}${said ? `: "${said}"` : ''}).`), { loginRefused: true });
  }
  // Taken (200) but with neither a token nor a session cookie: the sign-in changed again; the login on the card is not the cause.
  if (!token && !jar) throw Object.assign(new Error('Route2Uni took the login but gave no session (its sign-in has changed).'), { pageChanged: true });
  const headers = { Accept: 'application/json', 'User-Agent': UA, ...(token ? { Authorization: `${j.type || 'Bearer'} ${token}` } : {}), ...(jar ? { Cookie: jar } : {}) };
  // 11 Dec 2026 (the owner: "I cannot see any university for April May"): `activeIntake=true` gives the intake Route2Uni has open now
  // only (January 2027: every Real Dreams page had January courses and nothing else). The university is read as before, then once more
  // with every intake (`activeIntake=false`); the courses and dates of both are put together, each once. When the second answer fails
  // or adds nothing, the reading is exactly what it was.
  // The same evening (the measure after the Read now of 10:40 UTC): all 32 Real Dreams readings still held January 2027 only, so the
  // second request added nothing (a portal that reads "false" as a word that is there, or one that lists the open intake only). Two
  // more ways are tried, each a read only, each joined once: the address with no intake word at all (as the reader of 17 Nov 2026 asked
  // it), and, for an intake Route2Uni lists among the university's intake periods with an id but gives no course of, the address
  // naming that intake's id (`intakeId`, at most 3 a university). What came back is counted (`stats`) and written in Activity after the
  // reading, so the next look tells whether Route2Uni has later intakes at all. Untested against the real portal (not reachable from
  // where this was written): a way it does not know is answered with an error or the same courses, and changes nothing.
  const stats = { universities: 0, periods: {}, courses: {}, added: { all: 0, plain: 0, byId: 0 }, byIdAsked: 0, byIdFailed: 0 };
  const count = (where, list, key) => { (list || []).forEach((x) => { const k = startName(key(x)) || '(no intake given)'; where[k] = (where[k] || 0) + 1; }); };
  const ask = async (url) => {
    try { const r = await fetchImpl(url, { headers }); if (!r.ok) return null; const j = await r.json(); return j && j.data && typeof j.data === 'object' ? j.data : null; } catch (e) { return null; }
  };
  const readOne = async (id) => {
    const base = `https://portal.route2unigroup.com/api/universities/${id}`;
    const res = await fetchImpl(`${base}?activeIntake=true`, { headers });
    if (!res.ok) throw new Error(`Route2Uni answered ${res.status}`);
    const first = (await res.json()).data;
    stats.universities += 1;
    let joined = first;
    const add = (more, kind) => {
      if (!more) return;
      const was = ((joined && joined.courses) || []).length;
      joined = joinRoute2Uni(joined, more);
      stats.added[kind] += Math.max(0, ((joined && joined.courses) || []).length - was);
    };
    add(await ask(`${base}?activeIntake=false`), 'all');
    add(await ask(base), 'plain');
    // An intake period with an id and no course yet: asked by its id (only the seasons read: January, April/May, September).
    const withCourses = new Set(((joined && joined.courses) || []).map((c) => startName(c.intakeName).toLowerCase()));
    const idOf = (p) => p && (p.intakeId != null ? p.intakeId : p.intakePeriodId != null ? p.intakePeriodId : p.id);
    const missing = ((joined && joined.intakePeriods) || []).filter((p) => idOf(p) != null && isJan(p.intakeName) && !withCourses.has(startName(p.intakeName).toLowerCase())).slice(0, 3);
    for (const p of missing) {
      stats.byIdAsked += 1;
      const more = await ask(`${base}?activeIntake=false&intakeId=${encodeURIComponent(idOf(p))}`);
      if (!more) stats.byIdFailed += 1;
      add(more, 'byId');
    }
    count(stats.courses, joined && joined.courses, (c) => c.intakeName);
    (((joined && joined.intakePeriods) || [])).forEach((p) => { const k = startName(p.intakeName) || '(no name)'; const s = stats.periods[k] || (stats.periods[k] = { n: 0, open: 0 }); s.n += 1; if (p.active) s.open += 1; });
    return joined;
  };
  readOne.stats = stats;
  return readOne;
}
// What Route2Uni gave in one reading, in plain words for Activity (11 Dec 2026): the intakes it lists and the courses per intake.
function route2uniLines(stats) {
  if (!stats || !stats.universities) return [];
  const months = (o) => Object.keys(o).sort((a, b) => monthKey(a) - monthKey(b));
  const periods = months(stats.periods).map((k) => `${k} at ${stats.periods[k].n}${stats.periods[k].open ? ` (open at ${stats.periods[k].open})` : ''}`).join(', ');
  const courses = months(stats.courses).map((k) => `${k} ${stats.courses[k]}`).join(', ');
  const later = Object.keys(stats.courses).filter((k) => IntakeWindow.readParts().slice(1).some((p) => p.startsWith(k)));
  return [
    `Route2Uni (Real Dreams), ${stats.universities} universities: intakes listed: ${periods || 'none'}; courses by intake: ${courses || 'none'}.`,
    `Route2Uni: the readings for every intake added ${stats.added.all + stats.added.plain + stats.added.byId} courses (every intake ${stats.added.all}, the address with no intake word ${stats.added.plain}, by intake id ${stats.added.byId}${stats.byIdAsked ? `; ${stats.byIdAsked} intake ids asked, ${stats.byIdFailed} not answered` : ''}).${later.length ? '' : ' It gave no course of a later intake: ask Real Dreams for its April/May and September lists.'}`,
  ];
}
// Adventus signs in with its own form; the session is kept in a small cookie jar (only the app.adventus.io cookies: the same login
// also clears older adventus.io ones, which must not clear the new session).
async function adventusSession(fetchImpl, user, pass) {
  const jar = {};
  const take = (res) => {
    // Node 19.7 and later list each cookie; older ones join them with commas (split where a new "name=" starts).
    const list = res.headers.getSetCookie ? res.headers.getSetCookie() : String(res.headers.get('set-cookie') || '').split(/,(?=\s*[A-Za-z0-9_.-]+=)/).filter(Boolean);
    list.forEach((c) => {
      const kv = c.split(';')[0]; const i = kv.indexOf('='); const k = kv.slice(0, i).trim();
      const dom = (/;\s*domain=([^;]+)/i.exec(c) || [])[1];
      if (dom && dom.trim().replace(/^\./, '') !== 'app.adventus.io') return;
      if (/max-age=0(;|$)/i.test(c) || /=deleted/i.test(kv)) delete jar[k]; else jar[k] = kv.slice(i + 1);
    });
  };
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  let r = await fetchImpl('https://app.adventus.io/admin/login', { headers: { 'User-Agent': UA } });
  take(r);
  if (r.status >= 400) throw new Error(`Adventus answered ${r.status} at its sign-in page.`);
  const token = ((await r.text()).match(/name="_token"\s+value="([^"]+)"/) || [])[1];
  // The form the login goes into is not there: the login was never tried (marked, so Admin is not told to check the password).
  if (!token) throw Object.assign(new Error('Adventus sign-in page has changed.'), { pageChanged: true });
  r = await fetchImpl('https://app.adventus.io/admin/login', { method: 'POST', redirect: 'manual', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie(), Referer: 'https://app.adventus.io/admin/login', Origin: 'https://app.adventus.io' }, body: new URLSearchParams({ _token: token, email: user, password: pass }).toString() });
  take(r);
  if (r.status >= 500) throw new Error(`Adventus answered ${r.status} at its sign-in (a fault on its website).`);
  // Fix round 2: whether the login was taken is read from the answer to the form, not from a cookie (the sign-in page itself already
  // gives the session cookie, so a cookie proves nothing). A login turned down goes back to the sign-in page (or answers 401 or 422);
  // one taken goes on to another page. Anything else is told as it is, not as a wrong password.
  const refused = () => Object.assign(new Error('Adventus did not accept the login saved on the Adventus card.'), { loginRefused: true });
  if (r.status === 401 || r.status === 422) throw refused();
  if (r.status >= 300 && r.status < 400) {
    const to = String(r.headers.get('location') || '');
    let where = '';
    try { where = new URL(to, 'https://app.adventus.io/admin/login').pathname; } catch (e) { where = to; }
    if (!to) throw new Error(`Adventus answered ${r.status} at its sign-in without saying where to go next.`);
    if (/\/login\/?$/i.test(where)) throw refused();
  } else if (r.status >= 200 && r.status < 300) {
    // Shown the sign-in form again (some sites answer 200 with the form and its message instead of going back to it).
    if (/name="_token"/.test(await r.text().catch(() => ''))) throw refused();
  } else throw new Error(`Adventus answered ${r.status} at its sign-in.`);
  return async (institutions) => {
    const settings = { selected_nationality: 'Nepal', countryOfResidence: null, languageRequirements: null, levels: null, grading_system: null, grading_country_id: null, grading_system_id: null, institutions, cities: [], region: null, campuses: [], disciplines: [], durations: [], delivery: [], prerequisites: null, grade_match: null, education_levels: [], nationality: [], value: null, countries: [{ name: 'United Kingdom (Inc Channel Islands and Isle of Man)', id: 'countries-247', cca3: 'GBR' }], intakes: adventusIntakes() };
    const all = [];
    for (let page = 1; page <= 40; page += 1) {
      const res = await fetchImpl(`https://app.adventus.io/search/course/results?page=${page}`, { method: 'POST', headers: { 'User-Agent': UA, Cookie: cookie(), 'Content-Type': 'application/json', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-XSRF-TOKEN': decodeURIComponent(jar['XSRF-TOKEN'] || ''), Referer: 'https://app.adventus.io/course-search' }, body: JSON.stringify({ searchOptions: { pagination: 20, view: 'course', order: 'relevance', keywords: '', seedId: '', previousPage: '', region: null, nationality: 'Nepal', residence: null }, settings, gradeMatchValues: { grading_system_id: null, grading_score: null }, gradeMatchData: [] }) });
      take(res);
      if (!res.ok) throw new Error(`Adventus answered ${res.status}`);
      const R = ((await res.json()).data || {}).results;
      if (!R || !Array.isArray(R.data)) break;
      all.push(...R.data.map((d) => d._source));
      if (page >= (R.last_page || 1)) break;
    }
    return all;
  };
}

// Thursday from 2 a.m. office time, once that day; at most 8 days without a good reading; a failed try is not repeated within 3 hours.
function thursdayDue(runs, date = new Date()) {
  const lastGood = ((runs || []).find((r) => r.ok) || {}).at;
  const lastTry = ((runs || [])[0] || {}).at;
  if (lastTry && date.getTime() - Date.parse(lastTry) < 3 * 3600000) return false;
  const p0 = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, weekday: 'short', hour: '2-digit', hourCycle: 'h23' }).formatToParts(date).map((x) => [x.type, x.value]));
  // Version 1.1: after a partner refused the sign-in, the next try is the next Thursday from 2 a.m., not every 3 hours (repeated wrong
  // sign-ins can lock the account). A network failure is still tried again after 3 hours.
  if (lastTry && (runs || [])[0].loginFailed) return p0.weekday === 'Thu' && Number(p0.hour) >= 2 && localDate(new Date(lastTry)) !== localDate(date);
  if (!lastGood) return true;
  if (date.getTime() - Date.parse(lastGood) > 8 * 86400000) return true;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, weekday: 'short', hour: '2-digit', hourCycle: 'h23' }).formatToParts(date).map((x) => [x.type, x.value]));
  return p.weekday === 'Thu' && Number(p.hour) >= 2 && localDate(new Date(lastGood)) !== localDate(date);
}

// `onRun(out)`: told after every run, with what it found (version 1.6, D4: readings-health.js tells Admin when it stops working).
function createPartnerRefresh({ dir, facts, b2b, record = () => {}, onRun = () => {}, fetchImpl = (url, opts = {}) => fetch(url, { signal: AbortSignal.timeout(30000), ...opts }) /* a stalled portal never holds the refresh */, enabled = true, now = () => new Date(), sic = null }) {
  const file = path.join(dir, 'partner-refresh.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return { runs: [] }; } };
  const write = (d) => writeFileAtomic(file, JSON.stringify(d, null, 1));
  // A card is found by any spelling of the partner (Real Dreams is Real Dreams Educational Consultancy, partner-names.js).
  const login = (name) => { const c = b2b.all().find((p) => samePartner(p.name, name)); return c && c.applyUser && c.applyPassword ? { user: c.applyUser, pass: c.applyPassword } : null; };
  let running = null;
  async function run(by = 'schedule') {
    if (running) return running;
    running = (async () => {
      const started = now().toISOString();
      // 10 Dec 2026: a run takes about 20 minutes, and the host restarts an idle server (at 2 a.m. nobody is using the portal), which cut
      // a run off with nothing written. The run is marked as going; a server that starts and finds the mark runs it again (at most
      // 3 times in a row, so a run that always breaks the server is not tried for ever). The finished run's write removes the mark.
      // Deep review 5: any run but Admin's Try again now counts on from a mark left behind (the schedule too), so "at most 3" holds.
      { const d0 = read(); const was = d0.inProgress; write({ ...d0, inProgress: { started, by, tries: (was && by !== 'admin' ? (Number(was.tries) || 1) : 0) + 1 } }); }
      const pages = facts.refreshable();
      // Version 1.6 (D4): which partners could not be opened at all (a refused login, or the website not reached) and which have no
      // login saved, so readings-health.js can tell Admin in plain words which card to check.
      // Fix round 2: `reads` counts, for each partner that signed in, the universities asked for and how many of them failed (with the
      // first error), so a partner whose every reading fails after its sign-in is told even when another partner read well.
      const out = { read: 0, kept: 0, filled: 0, failed: [], skipped: [], shrunk: [], loginFailed: false, sessionFailed: [], noLogin: [], reads: {} };
      // One session per partner, opened the first time it is needed; a partner without a login or that refuses it is not asked again.
      const sessions = {};
      const OPEN = {
        'Real Dreams': (l) => route2uniSession(fetchImpl, l.user, l.pass),
        Adventus: (l) => adventusSession(fetchImpl, l.user, l.pass),
      };
      const READ = {
        'Real Dreams': async (sess, src) => (src.r2u ? fromRoute2Uni(await sess(src.r2u)) : null),
        Adventus: async (sess, src) => ((src.adv || []).length ? fromAdventus(await sess(src.adv)) : null),
      };
      const notes = new Set();
      async function readFrom(src) {
        if (!src || !READ[src.partner]) return null; // Apply Board cannot be read (its sign-in asks a person to prove they are not a robot)
        if (!(src.partner in sessions)) {
          const l = login(src.partner);
          if (!l) { sessions[src.partner] = null; notes.add(`${src.partner}: no login saved on its B2B card`); out.noLogin.push(src.partner); }
          else {
            try { sessions[src.partner] = await OPEN[src.partner](l); } catch (e) {
              sessions[src.partner] = null; out.failed.push(e.message);
              // Fix round 1: what went wrong is told by the sign-in itself (marked errors), not guessed from the words. A refused login
              // and a changed sign-in page wait for the next Thursday (repeated wrong sign-ins can lock the account; a changed page does
              // not change back in 3 hours); a network fault or a fault of the website is tried again after 3 hours.
              const refused = Boolean(e && e.loginRefused);
              const changed = Boolean(e && e.pageChanged);
              if (refused || changed) out.loginFailed = true;
              out.sessionFailed.push({ partner: src.partner, message: String(e.message || ''), login: refused, ...(changed ? { changed: true } : {}) });
            }
          }
        }
        if (!sessions[src.partner]) return null;
        const tally = out.reads[src.partner] || (out.reads[src.partner] = { asked: 0, failed: 0, error: '' });
        try {
          const got = await READ[src.partner](sessions[src.partner], src);
          if (got) tally.asked += 1; // a university this partner has no reference for is not a try
          return got;
        } catch (e) {
          tally.asked += 1;
          tally.failed += 1;
          if (!tally.error) tally.error = String((e && e.message) || '');
          throw e;
        }
      }
      // Study Info Centre (proposed answer 99): read once, only when Admin has connected it (sic-reader.js); every UK course, by
      // university, matched to the pages by the one-name rule (answer 30). It fills what the page lacks, as another partner does.
      const sicPages = new Map();
      let sicStats = null;
      if (sic && sic.connected()) {
        try {
          const groups = sicGroups(await sic.readCourses());
          sicStats = { courses: 0, universities: groups.length, matched: 0, unmatched: [], byIntake: {} };
          groups.forEach((g) => {
            const got = fromSic(g.courses);
            sicStats.courses += got.courses.length;
            IntakeWindow.readParts().forEach((part) => { const n = got.courses.filter((c) => String(c.start).split(/,\s*/).some((x) => part.startsWith(x))).length; const k = part.title || part.label; sicStats.byIntake[k] = (sicStats.byIntake[k] || 0) + n; });
            const page = Names.find(pages, g.name);
            if (!page) { if (got.courses.length) sicStats.unmatched.push(g.name); return; }
            sicStats.matched += 1;
            sicPages.set(page.id, [...(sicPages.get(page.id) || []), ...g.courses]);
          });
          sicStats.unmatched.sort((a, b) => a.localeCompare(b));
          out.reads[sic.PARTNER] = { asked: 1, failed: 0, error: '' };
        } catch (e) {
          out.failed.push(`${sic.PARTNER}: ${e.message}`);
          const login = Boolean(e.loginRefused || e.noLogin || e.needsCode);
          out.sessionFailed.push({ partner: sic.PARTNER, message: String(e.message || ''), login, ...(e.needsCode ? { code: true } : {}), ...(e.pageChanged ? { changed: true } : {}) });
          try { sic.markProblem(e.message, Boolean(e.needsCode)); } catch (err) { /* the refresh goes on */ }
        }
      }
      const filled = (x) => x.levels.reduce((n, L) => n + ['academic', 'english', 'tuition', 'scholarship'].filter((f) => String(L[f] || '').trim()).length, 0)
        + x.courses.reduce((n, c) => n + ['fee', 'duration', 'scholarship', 'english', 'academic'].filter((f) => String(c[f] || '').trim()).length, 0);
      for (const p of pages) {
        try {
          // Version 1.6 (D3): each partner's own answer is kept as it was read (its levels, dates and start months), so the page can say
          // where the partners differ. The page's figures are still the main partner's, gaps filled from the others.
          const readings = {};
          const keep = (partner, got) => { if (got && ((got.levels || []).length || (got.courses || []).length || (got.deadlines || []).length)) readings[partner] = { at: now().toISOString(), levels: got.levels || [], deadlines: got.deadlines || [], starts: [...new Set((got.courses || []).flatMap((c) => String(c.start || '').split(/,\s*/)).map((x) => x.trim()).filter(Boolean))], counts: startCounts(got.courses) }; };
          // The partner the page is read from first; when it has nothing (or cannot be read), the page keeps what it has.
          let fresh = null;
          try { fresh = await readFrom(p.source); } catch (e) { out.failed.push(`${p.name} (${p.source.partner}): ${e.message}`); }
          keep(p.source.partner, fresh);
          let usedPrimary = Boolean(fresh && fresh.courses.length);
          const oldPage = { levels: p.levels || [], courses: p.courseList || [], deadlines: p.deadlines || [] };
          // Version 1.1: a fresh answer with less than half the courses the page has (of four or more) looks partial: the page keeps
          // what it has and the drop is written in Activity for Admin. A fresh answer that leaves a detail blank keeps the page's old one.
          if (usedPrimary && oldPage.courses.length >= 4 && fresh.courses.length < oldPage.courses.length / 2) {
            out.shrunk.push(`${p.name}: ${oldPage.courses.length} courses before, ${fresh.courses.length} now`);
            usedPrimary = false;
          }
          let page = usedPrimary ? fillIn(fresh, oldPage) : oldPage;
          const before = filled(page);
          // Then every other partner that offers the same university fills what is still empty (and gives the courses when the page
          // has none at all).
          for (const src of p.others || []) {
            let extra = null;
            try { extra = await readFrom(src); } catch (e) { out.failed.push(`${p.name} (${src.partner}): ${e.message}`); }
            if (!extra) continue;
            keep(src.partner, extra);
            page = page.courses.length ? fillIn(page, extra) : fillIn(extra, page);
          }
          if (sicPages.has(p.id)) {
            const extra = fromSic(sicPages.get(p.id));
            keep(sic.PARTNER, extra);
            if (extra.courses.length) page = page.courses.length ? fillIn(page, extra) : fillIn(extra, page);
          }
          const gained = filled(page) - before;
          const anyReading = Object.keys(readings).length > 0;
          if (!usedPrimary && gained <= 0) { if (anyReading && facts.keepReadings) facts.keepReadings(p.id, readings); if (p.courses) out.kept += 1; continue; }
          facts.refreshProfile(p.id, page, anyReading ? readings : null);
          if (usedPrimary) out.read += 1;
          if (gained > 0 && ((p.others || []).length || sicPages.has(p.id))) out.filled += 1;
        } catch (e) { out.failed.push(`${p.name}: ${e.message}`); }
      }
      out.skipped.push(...notes);
      const ab = pages.filter((p) => p.source.partner === 'Apply Board').length;
      if (ab) out.skipped.push(`Apply Board: ${ab} universities keep the courses read on 20 Nov 2026 (its sign-in asks a person to prove they are not a robot); their missing details come from the other partners`);
      const r2uPages = pages.filter((p) => p.source.partner === 'Real Dreams');
      const advPages = pages.filter((p) => p.source.partner === 'Adventus');
      const ok = out.read > 0 || out.filled > 0 || Boolean(sicStats && sicStats.courses) || (!out.failed.length && !r2uPages.length && !advPages.length);
      out.ok = ok;
      const d = read();
      write({ runs: [{ at: now().toISOString(), started, by, ok, read: out.read, kept: out.kept, failed: out.failed.slice(0, 20), ...(out.loginFailed ? { loginFailed: true } : {}), ...(out.shrunk.length ? { shrunk: out.shrunk.slice(0, 20) } : {}) }, ...(d.runs || [])].slice(0, 20) });
      if (out.shrunk.length) record([`Kept as they were, because the partner now lists far fewer courses (please check): ${out.shrunk.slice(0, 10).join('; ')}`]);
      const r2u = sessions['Real Dreams'] && sessions['Real Dreams'].stats;
      if (r2u && r2u.universities) out.route2uni = r2u;
      if (sicStats) { out.sic = sicStats; try { sic.markRead({ courses: sicStats.courses, universities: sicStats.universities, matched: sicStats.matched, unmatched: sicStats.unmatched.length, byIntake: sicStats.byIntake }); } catch (e) { /* the refresh goes on */ } }
      record([`Read again from the partners: ${out.read} universities updated${out.filled ? `, ${out.filled} with missing details filled in from another partner` : ''}${out.kept ? `, ${out.kept} kept as they were (nothing new listed now)` : ''}`, ...out.failed.slice(0, 10).map((x) => `Could not read: ${x}`), ...out.skipped, ...route2uniLines(r2u), ...sicLines(sicStats)]);
      console.log(`[partner refresh] ${out.read} updated, ${out.kept} kept, ${out.failed.length} failed`);
      try { await onRun(out); } catch (e) { /* telling Admin never stops the refresh */ }
      return out;
    })().finally(() => { running = null; });
    return running;
  }
  // Deep review 5 (10 Dec 2026): while the last 3 tries in a row broke (the mark says 3 or more, within a week), the schedule waits too;
  // before, it started the run again every half hour, each time counting from 1. Admin's Try again now is not held back.
  const broken = (date) => { const m = read().inProgress; return Boolean(m && (Number(m.tries) || 1) >= 3 && date.getTime() - Date.parse(m.started) < 7 * 86400000); };
  const due = (date = now()) => enabled && !running && !broken(date) && thursdayDue(read().runs, date);
  // A run cut off by a restart (its mark is still there, and no run of this server is going): run again, at most 3 tries.
  // Only a mark older than 40 minutes counts (a whole run takes about 20), so another copy of the server still reading is never doubled.
  const interrupted = (date = now()) => { const m = read().inProgress; return Boolean(enabled && !running && m && (Number(m.tries) || 1) < 3 && date.getTime() - Date.parse(m.started) > 40 * 60000); };
  const tick = () => { if (interrupted()) run('resume').catch(() => {}); else if (due()) run('schedule').catch(() => {}); };
  return { run, due, tick, interrupted, isRunning: () => Boolean(running), enabled: () => enabled, lastRun: () => (read().runs || [])[0] || null, lastGood: () => (((read().runs || []).find((r) => r.ok)) || {}).at || '' };
}

module.exports = { fromSic, sicGroups, sicStarts, sicLines, route2uniLines, intakeWords, adventusIntakes, createPartnerRefresh, fromRoute2Uni, fromAdventus, thursdayDue, levelOf, fillIn, addSeasons, joinRoute2Uni, courseKey, sortStarts };
