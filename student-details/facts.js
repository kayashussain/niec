// Universities: one page of facts per university (entry requirements, language test, courses, location,
// intakes and the application process) that every team can read and Admin edits. Kept in fact-file.json
// in the data folder, written whole and atomically (it is small), with a one-time starting list.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeFileAtomic, localDate } = require('../shared/server-utils');
const { UWL_DETAILS } = require('./fact-seed-uwl');
const { YSJU_DETAILS } = require('./fact-seed-ysju');
const { BANGOR_DETAILS } = require('./fact-seed-bangor');
// The January 2027 intake sheet: each university's criteria, fees, courses and key dates (see fact-seed-sheet.json).
const SHEET = require('./fact-seed-sheet.json');
// The November 2026 and January 2027 requirement sheets of the Oxford International Education Group (Oxford Direct and
// Pathways), read by seed-tools/build_oieg_seed.py. Added to the pages without overwriting anything (see fact-merge.js).
const OIEG = require('./fact-seed-oieg.json');
const { mergeEntry, newReport, unifyCourses, dedupeCourses } = require('./fact-merge');
// Each university's page as its partner gives it for the January 2027 intake (the owner, 20 Nov 2026): logo, pictures and video, the
// requirements per level, the January 2027 courses only, the deadlines and the documents. Read from the partner the university is
// applied through (Real Dreams through Route2Uni, Adventus or Apply Board; the pictures and video from Apply Board's school page) by
// seed-tools on 20 Nov 2026. Put on the matching page once per version, or a page of its own when Universities has none.
const PARTNERS = require('./fact-seed-partners.json');

// The hand-written pages (from each university's own fact file or flyer). The January 2027 sheet adds an intake to them.
const HAND_DETAILS = { 'university of west london': UWL_DETAILS, 'york st john university': YSJU_DETAILS, 'bangor university': BANGOR_DETAILS };

// Universities that start with their details filled in (matched by name, ignoring case). Where there is a hand-written
// page the sheet only adds its January 2027 intake; every other university takes the whole page from the sheet.
const STARTER_DETAILS = {};
Object.keys(SHEET).forEach((key) => {
  const entry = SHEET[key];
  const hand = HAND_DETAILS[key];
  STARTER_DETAILS[key] = hand ? { ...hand, intakes: [...hand.intakes, ...entry.intakes] } : entry;
});
Object.keys(HAND_DETAILS).forEach((key) => { if (!STARTER_DETAILS[key]) STARTER_DETAILS[key] = HAND_DETAILS[key]; });

// The pages that were written from the university's own fact file already hold the requirements of the January sheet in
// their fees table, so the sheet's repeated requirement blocks are not shown a second time under the intakes.
const REQUIREMENTS_IN_TABLE = new Set(['university of west london', 'york st john university']);
REQUIREMENTS_IN_TABLE.forEach((key) => {
  if (STARTER_DETAILS[key]) STARTER_DETAILS[key] = { ...STARTER_DETAILS[key], intakes: STARTER_DETAILS[key].intakes.map((i) => ({ ...i, requirements: '' })) };
});

// A course listed twice on a page is kept once.
Object.keys(STARTER_DETAILS).forEach((key) => { STARTER_DETAILS[key] = dedupeCourses(JSON.parse(JSON.stringify(STARTER_DETAILS[key]))); });
// A page that kept a course list for each intake shows its courses once, under the levels (see unifyCourses).
['university of west london'].forEach((key) => { if (STARTER_DETAILS[key]) STARTER_DETAILS[key] = unifyCourses(JSON.parse(JSON.stringify(STARTER_DETAILS[key]))); });

// What the OIEG sheets add to each page. A university that is not in Universities yet gets a page of its own.
const OIEG_REPORT = newReport();
// Differences between a page and a sheet that the owner has decided (5 November 2026). The two Excel sheets he gave are the
// updated ones, so a sheet figure wins unless he chose the page figure.
const DECIDED = [
  ['University of Roehampton / Postgraduate', 'deposit', 'Kept the CAS deposit of £8,500.'],
  ['University of Ravensbourne / Postgraduate', 'english', 'Kept IELTS 6.5 overall for postgraduate.'],
  ['University of Ravensbourne / Postgraduate', 'tuition', 'Kept the MBA fee of £19,500.'],
  ['Winchester University / Undergraduate', 'gap', 'Kept the gap of 9 years.'],
];
OIEG_REPORT.decided = [];
Object.keys(OIEG).forEach((key) => {
  const entry = OIEG[key];
  const base = STARTER_DETAILS[key] ? JSON.parse(JSON.stringify(STARTER_DETAILS[key])) : { name: entry.name, city: entry.city || '', programs: [], intakes: [] };
  if (!base.name) base.name = entry.name;
  mergeEntry(base, entry, OIEG_REPORT);
  STARTER_DETAILS[key] = base;
});
OIEG_REPORT.conflicts = OIEG_REPORT.conflicts.filter((c) => {
  const hit = DECIDED.find(([where, field]) => where === c.where && field === c.field);
  if (hit) OIEG_REPORT.decided.push({ ...c, decision: hit[2] });
  return !hit;
});

// Names the list starts with: the first six were there before the sheet, the rest are added once to an existing list.
const ORIGINAL_STARTERS = ['University of West London', 'Bangor University', 'University of Roehampton', 'University of East London', 'University of York'];
const FIRST_ADDITION = 'York St John University';
const STARTER_UNIVERSITIES = [...ORIGINAL_STARTERS, FIRST_ADDITION];
Object.keys(SHEET).forEach((key) => { const n = SHEET[key].name; if (!STARTER_UNIVERSITIES.some((x) => x.toLowerCase() === key)) STARTER_UNIVERSITIES.push(n); });
Object.keys(OIEG).forEach((key) => { if (OIEG[key].isNew && !STARTER_UNIVERSITIES.some((x) => x.toLowerCase() === key)) STARTER_UNIVERSITIES.push(OIEG[key].name); });

// The usual steps for a student, as a starting point for each new university to adjust.
const STARTER_STEPS = [
  'Application submitted', 'Offer letter received', 'Pre-CAS interview', 'Tuition deposit paid', 'CAS issued', 'Visa application',
];

const LIMITS = { name: 120, short: 300, text: 12000, items: 300, intakes: 12, steps: 30, programs: 12 };

const str = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').slice(0, max) : '');
const newId = () => crypto.randomBytes(6).toString('hex');

// What is kept for a university, whatever was sent: only the known fields, as text, within limits.
function clean(input, old = {}) {
  const intakes = (Array.isArray(input.intakes) ? input.intakes : []).slice(0, LIMITS.intakes).map((i) => ({
    id: /^[a-f0-9]{12}$/.test(i && i.id) ? i.id : newId(),
    name: str(i && i.name, LIMITS.short).trim(),
    deadline: str(i && i.deadline, LIMITS.short).trim(),
    requirements: str(i && i.requirements, LIMITS.text),
    courses: str(i && i.courses, LIMITS.text),
    notes: str(i && i.notes, LIMITS.text),
    // Every date of the intake as the partner portal writes them (application, deposit, CAS, visa), shown on the page.
    deadlines: str(i && i.deadlines, LIMITS.text),
    // The team may correct the dates (the owner, 17 Nov 2026: the only thing the team edits). Who did and when, and the dates the
    // automatic reading last gave, so a reading keeps the team's dates until the source itself changes them (mergeIntakeDates).
    editedBy: str(i && i.editedBy, 80), editedAt: str(i && i.editedAt, 40),
    ...(i && typeof i.autoDeadline === 'string' ? { autoDeadline: str(i.autoDeadline, LIMITS.short), autoDeadlines: str(i.autoDeadlines, LIMITS.text) } : {}),
  })).filter((i) => i.name);
  const process = (Array.isArray(input.process) ? input.process : []).slice(0, LIMITS.steps).map((s) => ({
    title: str(s && s.title, LIMITS.short).trim(),
    detail: str(s && s.detail, LIMITS.text),
  })).filter((s) => s.title);
  // The fees table: one row per course level (UG, PG, ...), each cell plain text.
  const programs = (Array.isArray(input.programs) ? input.programs : []).slice(0, LIMITS.programs).map((p) => ({
    name: str(p && p.name, LIMITS.short).trim(),
    duration: str(p && p.duration, LIMITS.short).trim(),
    academic: str(p && p.academic, LIMITS.text),
    english: str(p && p.english, LIMITS.text),
    tuition: str(p && p.tuition, LIMITS.text),
    scholarship: str(p && p.scholarship, LIMITS.text),
    deposit: str(p && p.deposit, LIMITS.text),
  })).filter((p) => p.name);
  return {
    id: old.id,
    name: str(input.name, LIMITS.name).trim() || old.name || '',
    city: str(input.city, LIMITS.short).trim(),
    location: str(input.location, LIMITS.text),
    overview: str(input.overview, LIMITS.text),
    website: str(input.website, LIMITS.short).trim(),
    entryRequirements: str(input.entryRequirements, LIMITS.text),
    languageTests: str(input.languageTests, LIMITS.text),
    courses: str(input.courses, LIMITS.text),
    interview: str(input.interview, LIMITS.text),
    notes: str(input.notes, LIMITS.text),
    programs,
    intakes,
    process,
    // Kept automatically (the Navitas toolkit; pages read from the Route2Uni portal before it was removed on 17 Nov 2026 keep theirs): where the page's figures came from and when, and the
    // rules in numbers for the eligibility finder (eligibility.js). A save from the page keeps them as they are.
    source: input.source !== undefined ? cleanSource(input.source) : (old.source || null),
    rules: input.rules !== undefined ? cleanRules(input.rules) : (old.rules || []),
    // The partner's page for January 2027 (fact-seed-partners.json); a save from the page keeps it as it is.
    profile: input.profile !== undefined ? cleanProfile(input.profile) : (old.profile || null),
    // Version 1.6 (D2): the other names of a page two pages were merged into (Admin's Merge), so a reader that writes the university the
    // other way still finds this page. Only on a merged page.
    ...(() => { const a = cleanAliases(input.aliases !== undefined ? input.aliases : old.aliases, str(input.name, LIMITS.name).trim() || old.name || ''); return a.length ? { aliases: a } : {}; })(),
  };
}
const cleanAliases = (list, name) => [...new Set((Array.isArray(list) ? list : []).map((x) => str(x, LIMITS.name).trim()).filter((x) => x && x.toLowerCase() !== String(name).toLowerCase()))].slice(0, 8);
const LEVEL_ORDER = require('./fact-present').LEVEL_ORDER;
const IntakeWindow = require('./intake-window'); // the intake Universities works on (January, May or September, whichever comes next)
const url = (v) => (/^https:\/\/[^\s"'<>]+$/.test(String(v || '')) ? String(v).slice(0, 600) : '');
// A logo can also be a small picture kept in the page itself (data:image/..., at most about 200 KB).
const logoUrl = (v) => (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(v || '')) && String(v).length < 280000 ? String(v) : url(v));
// "Jan 2027, Feb 2027" is written "January 2027, February 2027".
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const fullStarts = (s) => String(s || '').split(/,\s*/).filter(Boolean).map((x) => { const m = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{4})$/.exec(x.trim()); const i = m ? MONTH_NAMES.findIndex((n) => n.slice(0, 3).toLowerCase() === m[1].toLowerCase()) : -1; return i >= 0 ? `${MONTH_NAMES[i]} ${m[2]}` : x.trim(); }).join(', ');
function cleanProfile(p) {
  if (!p || typeof p !== 'object') return null;
  const t = (v, max = LIMITS.short) => str(v == null ? '' : String(v), max).trim();
  const lines = (a, n, max) => (Array.isArray(a) ? a : []).slice(0, n).map((x) => t(x, max)).filter(Boolean);
  return {
    type: p.type === 'college' ? 'college' : 'university',
    // own: the courses, requirements and dates are the page's own (a direct route, or nothing for January 2027 at the partner); the
    // profile then gives only the pictures, the video, the logo and the short about.
    own: Boolean(p.own), intake: t(p.intake, 60) || IntakeWindow.of().label,
    // Which partner record the courses come from, read again every Thursday (partner-refresh.js), and when they were last read.
    key: t(p.key, 160), source: cleanSource2(p.source), readAt: t(p.readAt, 40),
    // The other partners that offer the same university: what the first one does not give is filled in from them (the owner, 20 Nov 2026).
    others: (Array.isArray(p.others) ? p.others : []).slice(0, 4).map(cleanSource2).filter(Boolean),
    logo: logoUrl(p.logo), banner: url(p.banner), photos: (Array.isArray(p.photos) ? p.photos : []).map(url).filter(Boolean).slice(0, 8),
    video: /^https:\/\/www\.youtube(-nocookie)?\.com\/embed\/[\w-]{6,20}/.test(String(p.video || '')) ? url(p.video) : '',
    about: t(p.about, 2000), keyPoints: lines(p.keyPoints, 8, 160), website: url(p.website) || t(p.website, 300), city: t(p.city),
    deadlines: lines(p.deadlines, 14, 400),
    levels: (Array.isArray(p.levels) ? p.levels : []).slice(0, 8).map((L) => ({
      level: LEVEL_ORDER.includes(L && L.level) ? L.level : 'Other courses',
      academic: t(L && L.academic, 2000), english: t(L && L.english, 2000), tuition: t(L && L.tuition, 1000), scholarship: t(L && L.scholarship, 1000), extra: t(L && L.extra, 1000),
    })),
    courses: (Array.isArray(p.courses) ? p.courses : []).slice(0, 1200).map((c) => ({
      name: t(c && c.name, 300), level: LEVEL_ORDER.includes(c && c.level) ? c.level : 'Other courses', start: fullStarts(t(c && c.start, 240)), /* every start month of three seasons (80 cut a course's later months, 11 Dec 2026) */ deadline: t(c && c.deadline, 40),
      fee: t(c && c.fee, 80), duration: t(c && c.duration, 60), campus: t(c && c.campus, 200),
      // the course's own scholarship and requirements, when a partner gives them course by course
      scholarship: t(c && c.scholarship, 600), english: t(c && c.english, 600), academic: t(c && c.academic, 600),
    })).filter((c) => c.name),
    // Version 1.6 (D3): each partner's own last reading (the Thursday refresh), kept so the page can say where partners differ. Only on a
    // page that has one; the figures the page shows are not taken from here.
    ...cleanReadings(p.readings),
  };
}
// Study Info Centre (answer 99) fills gaps as another partner and keeps its reading too; a university only it lists is read from it.
const READING_PARTNERS = ['Real Dreams', 'Adventus', 'Apply Board', 'Study Info Centre'];
function cleanReadings(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return {};
  const t = (v, max) => str(v == null ? '' : String(v), max).trim();
  const out = {};
  READING_PARTNERS.forEach((partner) => {
    const x = r[partner];
    if (!x || typeof x !== 'object') return;
    const one = {
      at: /^\d{4}-\d{2}-\d{2}T/.test(String(x.at || '')) ? t(x.at, 40) : '',
      levels: (Array.isArray(x.levels) ? x.levels : []).slice(0, 8).map((L) => ({ level: LEVEL_ORDER.includes(L && L.level) ? L.level : 'Other courses', tuition: t(L && L.tuition, 400), scholarship: t(L && L.scholarship, 600), academic: t(L && L.academic, 600), english: t(L && L.english, 600) })),
      deadlines: (Array.isArray(x.deadlines) ? x.deadlines : []).slice(0, 14).map((l) => t(l, 300)).filter(Boolean),
      starts: [...new Set((Array.isArray(x.starts) ? x.starts : []).map((l) => t(l, 40)).filter(Boolean))].slice(0, 12),
      // How many courses start in each month (11 Dec 2026, for Coverage per partner); only on readings since then.
      ...(x.counts && typeof x.counts === 'object' && !Array.isArray(x.counts) ? { counts: Object.fromEntries(Object.entries(x.counts).filter(([k, v]) => k && Number.isInteger(v) && v >= 0).slice(0, 24).map(([k, v]) => [t(k, 40), Math.min(v, 5000)])) } : {}),
    };
    if (one.at && (one.levels.length || one.deadlines.length || one.starts.length)) out[partner] = one;
  });
  return Object.keys(out).length ? { readings: out } : {};
}
function cleanSource2(v) {
  if (!v || typeof v !== 'object' || !READING_PARTNERS.includes(v.partner)) return null; // Study Info Centre too (answer 99)
  const out = { partner: v.partner };
  if (Number.isInteger(v.r2u)) out.r2u = v.r2u;
  if (Array.isArray(v.adv)) out.adv = v.adv.slice(0, 10).filter((a) => a && Number.isInteger(a.id)).map((a) => ({ id: a.id, name: str(a.name, 200), institution_address: a.institution_address && typeof a.institution_address === 'object' ? { city: str(a.institution_address.city, 80), country_name: str(a.institution_address.country_name, 120), country_id: Number(a.institution_address.country_id) || 247 } : { country_id: 247 }, is_drive_member: Boolean(a.is_drive_member) }));
  return out;
}
// The page a partner profile belongs to: the same university by the one name rule (uni-names.js, version 1.6, D2; "Bangor University" is
// "University of Bangor", a university is never matched to its international college). The list of names written differently that
// was kept here is no longer needed: the rule finds every one of them.
const Names = require('./uni-names');
const pageFor = (universities, name) => Names.find(universities, name);
// Where the page's figures come from: the Navitas product toolkit (navitas-toolkit.js), or the Route2Uni portal for a page read before it was removed (17 Nov 2026).
function cleanSource(v) {
  if (!v || typeof v !== 'object' || !(v.route2uni || v.navitas)) return null;
  const at = (x) => (/^\d{4}-\d{2}-\d{2}T/.test(String(x)) ? String(x) : '');
  const out = {};
  if (v.route2uni) out.route2uni = { id: Number(v.route2uni.id) || 0, at: at(v.route2uni.at) };
  if (v.navitas) out.navitas = { at: at(v.navitas.at) };
  return out;
}
function cleanRules(list) {
  const n = (x) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? Number(x) : null);
  return (Array.isArray(list) ? list : []).slice(0, 12).map((L) => ({
    level: str(L && L.level, LIMITS.short).trim(),
    minGpa: n(L && L.minGpa), minPercent: n(L && L.minPercent), gap: n(L && L.gap), gapText: str(L && L.gapText, LIMITS.short),
    tests: Object.fromEntries(Object.entries((L && L.tests) || {}).filter(([k, v]) => /^[A-Z]{2,15}$/.test(k) && n(v) !== null).slice(0, 12).map(([k, v]) => [k, n(v)])),
    bands: Object.fromEntries(Object.entries((L && L.bands) || {}).filter(([k, v]) => /^[A-Z]{2,15}$/.test(k) && n(v) !== null).slice(0, 12).map(([k, v]) => [k, n(v)])),
    waiver: Boolean(L && L.waiver), waiverRules: (Array.isArray(L && L.waiverRules) ? L.waiverRules : []).slice(0, 20).map((x) => str(x, 400)).filter(Boolean),
  })).filter((L) => L.level);
}

// An intake as an automatic reading gives it (`fresh`), over what the page has (`was`): the reading's dates, unless the team changed
// the dates since and the reading still gives what it gave then (its source has not changed them).
function mergeIntakeDates(was = {}, fresh = {}) {
  const auto = { autoDeadline: fresh.deadline || '', autoDeadlines: fresh.deadlines || '' };
  const teamKept = was.editedAt && (was.autoDeadline === undefined || (was.autoDeadline === auto.autoDeadline && was.autoDeadlines === auto.autoDeadlines));
  if (teamKept) return { ...was, ...fresh, deadline: was.deadline || '', deadlines: was.deadlines || '', editedBy: was.editedBy, editedAt: was.editedAt, ...auto };
  return { ...was, ...fresh, editedBy: '', editedAt: '', ...auto };
}

const startKey = (name) => String(name || '').trim().toLowerCase();
const hasStarter = (name) => Object.prototype.hasOwnProperty.call(STARTER_DETAILS, startKey(name));
// A page nobody has filled in yet (only its name and the starter steps).
const isBlank = (u) => !(u.city || u.website || u.overview || u.entryRequirements || u.languageTests || u.courses || u.interview || u.notes || u.location
  || (u.programs && u.programs.length) || (u.intakes && u.intakes.length)
  || (u.process || []).some((s, i) => s.detail || s.title !== STARTER_STEPS[i]) || (u.process || []).length > STARTER_STEPS.length);
const starterFields = (u) => JSON.stringify([u.city, u.location, u.overview, u.website, u.entryRequirements, u.languageTests, u.courses, u.interview, u.notes, u.programs || [], u.intakes || [], u.process || []]);
// The starter details give no application steps: the page keeps its own, or the usual steps when it has none (review, 28 Nov 2026: a
// starter page refreshed from its details lost its steps).
const stepsOf = (d, u) => (Array.isArray(d.process) && d.process.length ? d.process : (u.process || []).length ? u.process : STARTER_STEPS.map((title) => ({ title })));
const withStarterDetails = (u) => (hasStarter(u.name) ? { ...u, ...clean({ ...STARTER_DETAILS[startKey(u.name)], name: u.name, website: u.website || STARTER_DETAILS[startKey(u.name)].website || '', process: stepsOf(STARTER_DETAILS[startKey(u.name)], u) }, u) } : u);

// What each card of the list shows at a glance (the owner, 17 Nov 2026: less opening of pages): the next "Apply by" still open, how many
// courses, and whether it is a pathway college. Worked out once per page and day (the stored page object is kept while the file is unchanged).
const FactPresent = require('./fact-present');
const CourseList = require('./course-list');
const glanceMemo = new WeakMap();
// ARU College (Anglia Ruskin) and The College, Swansea University are pathway colleges too (the owner, 17 Nov 2026). One rule for the
// server and the page (levels.js, version 1.6).
const Levels = require('./levels');
const PATHWAY = Levels.PATHWAY_NAME;
// Version 1.6 (the owner, 4 Dec 2026, answer 26): with an intake chosen on Universities (`season`, intake-window.js) a card says what
// the university has for that intake only: its courses, its nearest deadline, open or closed. Without one, the automatic window.
function glance(u, season = null) {
  const day = localDate(); // the day in Nepal
  const key = season ? season.code : '';
  const hit = glanceMemo.get(u);
  if (hit && hit.day === day && hit.values.has(key)) return hit.values.get(key);
  const value = season ? glanceOf(u, season) : glanceAuto(u);
  if (hit && hit.day === day) hit.values.set(key, value); else glanceMemo.set(u, { day, values: new Map([[key, value]]) });
  return value;
}
// One chosen intake: the courses of that season, the first apply-by still open of it, and whether it is closed (every date of it has
// passed, or its last CAS date has).
function glanceOf(u, season) {
  let value = { next: null, courseCount: 0, closed: false };
  try {
    const data = FactPresent.pageData(u, season);
    const partner = u.profile && !u.profile.own;
    let next = null; let closed = false;
    if (partner) {
      const lines = FactPresent.liveDeadlines(u, new Date(), season) || [];
      const n = FactPresent.nextApplyBy(lines);
      next = n ? { intake: season.label, when: n.when, days: n.days } : null;
      closed = Boolean(data.casClosed) || (lines.length > 0 && !n);
    } else {
      const view = FactPresent.present(u);
      const mine = view.deadlines.filter((d) => season.test(d.name) && d.applyBy);
      const open = mine.filter((d) => !d.applyBy.closed && typeof d.applyBy.days === 'number' && d.applyBy.days >= 0).sort((a, b) => a.applyBy.days - b.applyBy.days)[0];
      // The date written short, as a direct route's page, its rows and Share write it ("4 Dec 2026"; version 1.6, fix round 2).
      // A date read from a partner's own wording ("7th DEC") is written the same way as the rest ("7 Dec 2026").
      const read = open ? FactPresent.parseDate(open.applyBy.when, open.name) : null;
      const day = read && read.date instanceof Date ? read.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(/\bSept\b/, 'Sep') : '';
      next = open ? { intake: open.name, when: day || FactPresent.shortMonths(open.applyBy.when), days: open.applyBy.days } : null;
      closed = mine.length > 0 && !open;
    }
    value = { next, closed, courseCount: data.courses.length, ...searchFacts(data.courses.map((c) => ({ name: c.name, level: c.level }))) };
  } catch (e) { /* the card shows without it */ }
  return value;
}
function glanceAuto(u) {
  let value = { next: null, courseCount: 0 };
  try {
    const view = FactPresent.present(u);
    // Only the intakes of the season worked on count (intake-window.js; January, February and March 2027 until 31 Dec 2026).
    const w = IntakeWindow.of();
    const open = view.deadlines.filter((d) => w.test(d.name) && d.applyBy && !d.applyBy.closed && typeof d.applyBy.days === 'number' && d.applyBy.days >= 0)
      .sort((a, b) => a.applyBy.days - b.applyBy.days)[0];
    let next = open ? { intake: open.name, when: open.applyBy.when, days: open.applyBy.days } : null;
    // A partner's page: its first "Apply by" date.
    if (u.profile && !u.profile.own) {
      const n = FactPresent.nextApplyBy(FactPresent.liveDeadlines(u));
      next = n ? { intake: u.profile.intake || w.label, when: n.when, days: n.days } : null;
    }
    const college = Levels.isPathwayCollege(u);
    const asRead = (name, level, duration = '') => ({ name, level: Levels.courseLevel(level, name, college, duration) });
    value = { next, courseCount: view.courses.length, ...searchFacts(u.profile && !u.profile.own ? u.profile.courses.map((c) => asRead(c.name, c.level, c.duration)) : view.courses.map((c) => asRead(c.course, c.group))) };
  } catch (e) { /* the card shows without it */ }
  return value;
}
// What the Universities search filters on (the owner, 28 Nov 2026: Qualification, Subject and Study mode, like UCAS), worked out from
// the course names and their level headings, so nothing has to be typed in by hand: the levels taught, the subject groups, and the
// study modes a course name states (a placement year, part-time, online). Full-time is every course that does not say otherwise.
// The levels by levels.js (version 1.6, D1): a pathway college's programme counts as Foundation, Year One or Pre-Masters, never as
// Undergraduate or Postgraduate; "Foundation or Year One" (a progression degree whose route is not given) counts under both.
const SUBJECT_RULES = FactPresent.SUBJECT_RULES; // one list for the server and the page (fact-present.js, version 1.6)
// A course name that says Top-up or Pre-Masters wins over its heading ("BSc Nursing Studies (Top Up)" under Undergraduate is a top-up).
const levelsOfCourse = (c) => {
  const name = String(c.name || '');
  if (/top[- ]?up/i.test(name) && !Levels.PATHWAY_LEVELS.includes(c.level)) return ['Top-up'];
  if (/pre[- ]?master/i.test(name)) return ['Pre-Masters'];
  const byLevel = Levels.filtersOf(Levels.canonical(c.level || '') || (/top[- ]?up/i.test(c.level || '') ? 'Top-up' : ''));
  return byLevel.length ? byLevel : Levels.filtersOf(Levels.levelOf(name));
};
function searchFacts(courses) {
  const levels = new Set(); const subjects = new Set(); const modes = new Set();
  courses.forEach((c) => {
    const name = String(c.name || '');
    levelsOfCourse(c).forEach((l) => levels.add(l));
    SUBJECT_RULES.forEach(([s, re]) => { if (re.test(name)) subjects.add(s); });
    if (/placement|sandwich|industr(y|ial) (year|experience)|work experience/i.test(name)) modes.add('With a placement year');
    if (/part[- ]time/i.test(name)) modes.add('Part-time');
    if (/\bonline\b|distance learning/i.test(name)) modes.add('Online or distance');
    if (!/part[- ]time|\bonline\b|distance learning/i.test(name)) modes.add('Full-time');
  });
  return { levels: [...levels], subjects: [...subjects], modes: [...modes] };
}
// The intakes a card offers: only those of the season worked on (intake-window.js), or of the season chosen (version 1.6), from a
// partner's courses or the page's own.
const q1Intakes = (u, season = null) => {
  const w = season || IntakeWindow.of();
  // Version 1.1: a partner page's courses as the page shows them (a season closed by its CAS deadline is left out).
  const names = u.profile && !u.profile.own ? FactPresent.pageData(u, season).courses.flatMap((c) => String(c.start || '').split(/,\s*/)) : u.intakes.map((i) => i.name);
  return [...new Set(names.map((n) => String(n).trim()).filter((n) => w.test(n) && w.indexOf(n) >= 0).map((n) => w.nameOf(n)))].sort((a, b) => w.indexOf(a) - w.indexOf(b));
};
// A University whose own page has no logo shows the one the partners' pages in the code give for the same name (the owner, 27 Nov
// 2026: every University has a logo; three pathway colleges had none). Names are compared without brackets and punctuation.
const logoKey = (n) => String(n || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const PARTNER_LOGOS = new Map(Object.values(PARTNERS.profiles || {}).map((p) => [logoKey(p.name), logoUrl(p.logo)]).filter(([k, logo]) => k && logo));
const logoFor = (u) => (u.profile && u.profile.logo) || PARTNER_LOGOS.get(logoKey(u.name)) || '';
const partnerLogos = () => [...PARTNER_LOGOS.values()];
// With an intake chosen (version 1.6) the card's courses, deadline and "closed" are those of that intake (glanceOf).
const summary = (u, season = null) => (season ? { id: u.id, name: u.name, city: u.city, intakes: q1Intakes(u, season), updatedAt: u.updatedAt, kind: (u.profile && u.profile.type === 'college') || PATHWAY.test(u.name) ? 'pathway' : 'university', ...glance(u, season),
  ...(u.profile ? { cover: u.profile.banner || u.profile.photos[0] || '', profileCity: u.profile.city || '' } : {}), ...(logoFor(u) ? { logo: logoFor(u) } : {}) } : summaryAuto(u));
const summaryAuto = (u) => ({ id: u.id, name: u.name, city: u.city, intakes: q1Intakes(u), updatedAt: u.updatedAt, kind: (u.profile && u.profile.type === 'college') || PATHWAY.test(u.name) ? 'pathway' : 'university', ...glance(u),
  // A page with the partner's January 2027 details counts only those courses, and shows the university's logo on its card.
  ...(u.profile ? { ...(u.profile.own ? {} : { courseCount: u.profile.courses.length, closed: ((FactPresent.liveDeadlines(u) || []).length > 0 && !FactPresent.nextApplyBy(FactPresent.liveDeadlines(u))) || Boolean(FactPresent.casClosedOf(u)) }), cover: u.profile.banner || u.profile.photos[0] || '', profileCity: u.profile.city || '' } : {}), ...(logoFor(u) ? { logo: logoFor(u) } : {}) });

// Course lines of a page: the course list and each intake's, without the "## " sub-headings (with an intake chosen, only its courses).
const inSeason = (season) => (c) => !season || (String(c.start || '').trim() ? season.test(c.start) : season.code === IntakeWindow.readParts()[0].code);
const courseLines = (u, season = null) => (u.profile && !u.profile.own ? u.profile.courses.filter(inSeason(season)).map((c) => c.name) : [u.courses, ...u.intakes.filter((i) => !season || season.test(i.name)).map((i) => i.courses)])
  .join('\n').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('##') && !/^The course list is under/.test(l));

// The matching courses of a page, each with its level (the "## " heading above it) and the intake it is listed under, so a course
// can be shortlisted straight from the search (the owner, 17 Nov 2026).
// Each matching course says what the filters read from it (`f`: its levels, subjects and study modes, by the same rules as the
// university's own), so the search shows only the courses that meet every filter chosen (the owner, 5 Dec 2026: Postgraduate and
// "engineering" showed a Foundation course).
// 11 Dec 2026 (the owner: "make it strong"): each course also says its entry requirement in short and its IELTS (`entry`, `ielts`),
// its lowest yearly fee in pounds (`feeN`) and whether it names a scholarship (`sch`), so the list can be filtered by them
// (course-list.js). `english` and `academic` are read here only and not sent.
function matchingCourses(u, words, season = null) {
  return matchingCoursesOf(u, words, season).map(({ english, academic, ...c }) => {
    const e = CourseList.entryOf(english, academic);
    const feeN = CourseList.feeOf(c.fee);
    return { ...c, f: searchFacts([{ name: c.full || c.course, level: c.level }]), ...(e.entry ? { entry: e.entry } : {}), ...(e.ielts ? { ielts: e.ielts } : {}), ...(feeN ? { feeN } : {}), ...(CourseList.hasScholarship(c.scholarship) ? { sch: true } : {}) };
  });
}
// Every course of the intake chosen, each university with its own (the Courses view of Universities, 11 Dec 2026), as a search's
// answer is shaped, so the page filters and draws them the same way.
const allCoursesIn = (universities, season = null) => universities.map((u) => ({ ...summary(u, season), courses: matchingCourses(u, [], season).slice(0, 400) })).sort(byDeadline);
function matchingCoursesOf(u, words, season = null) {
  const out = [];
  const seen = new Set();
  // A direct route's course as its own page shows it (FactPresent.pageData): its name without the fee written after it, its level,
  // its fee and its level's scholarship (version 1.6, fix round 2: the search row read "Accounting and Finance BSc (Hons): £19,000"
  // as the name, with no fee, where the page and Share read the name and £19,000). `full` keeps the line as written (its course page
  // is found by it).
  let shown = null;
  const asShown = (line) => {
    if (!shown) {
      let d = null;
      try { d = FactPresent.pageData(u, season); } catch (e) { d = { courses: [], levels: [] }; }
      shown = { levels: d.levels || [], byLine: new Map((d.courses || []).map((c) => [String(c.full || c.name).toLowerCase(), c])) };
    }
    const c = shown.byLine.get(line.toLowerCase());
    const m = /^(.*?):\s*(£[\d,]+.*)$/.exec(line);
    const name = c ? c.name : m ? m[1].trim() : line;
    const L = (c && FactPresent.levelCard(shown.levels, c.level)) || {};
    const starts = c ? String(c.start || '').split(/,\s*/).filter(Boolean) : [];
    return { course: name, ...(name !== line ? { full: line } : {}), ...(c ? { level: c.level } : {}), ...(c && c.progression ? { progression: true } : {}), fee: (c && c.fee) || (m ? m[2] : '') || L.tuition || '', scholarship: L.scholarship || '', campus: (c && c.campus) || '', starts, english: L.english || '', academic: L.academic || '' };
  };
  const read = (text, intake) => {
    let level = '';
    String(text || '').split('\n').forEach((raw) => {
      const l = raw.trim().replace(/^[-*\u2022]\s+/, '');
      if (!l) return;
      const head = /^##\s+(.*)$/.exec(l);
      if (head) { level = head[1].trim(); return; }
      if (/^The course list is under/.test(l) || /:$/.test(l)) return;
      const t = l.toLowerCase();
      if (!words.every((w) => t.includes(w))) return;
      const key = t;
      if (seen.has(key)) { if (intake) { const was = out.find((c) => (c.full || c.course).toLowerCase() === key); if (was && !was.intakes.includes(intake)) was.intakes.push(intake); } return; }
      seen.add(key);
      // A course of the page's general list starts in the page's intakes of the season, as its page row says.
      const { starts, ...shownRow } = asShown(l);
      out.push({ level, ...shownRow, intakes: intake ? [intake] : starts });
    });
  };
  // A page with the partner's details lists only those courses (the owner, 20 Nov 2026). Each course says its own start months (version
  // 1.6: every course was labelled with the page's intake, so a May course read "January 2027"), only those of the intake chosen, and
  // what a compact row of the search shows: its fee, scholarship, length, campus and apply-by date.
  const college = Levels.isPathwayCollege(u);
  if (u.profile && !u.profile.own) {
    u.profile.courses.filter(inSeason(season)).forEach((c) => {
      const t = c.name.toLowerCase();
      if (!words.every((w) => t.includes(w)) || seen.has(t)) return;
      seen.add(t);
      const starts = String(c.start || '').split(/,\s*/).map((x) => x.trim()).filter((x) => x && (!season || season.test(x)));
      // A course with no fee or scholarship of its own shows its level's, as on the university's page and in Share (version 1.6, fix
      // round 2: the search row said no scholarship where the page said £6,000 for the same course).
      const L = FactPresent.levelCard(u.profile.levels, c.level) || {};
      // A pathway college's degree is filed under the programme the student starts on (version 1.6, D1), as on its page.
      const level = Levels.courseLevel(c.level, c.name, college, c.duration);
      out.push({ course: c.name, level, ...(college && !Levels.isProgramme(c.name) ? { progression: true } : {}), intakes: starts.length ? starts : (season ? [season.label] : []), fee: c.fee || L.tuition || '', scholarship: c.scholarship || L.scholarship || '', duration: c.duration || '', campus: c.campus || '', deadline: FactPresent.deadlineFor(c, [season || IntakeWindow.of()]), english: c.english || L.english || '', academic: c.academic || L.academic || '' });
    });
    return out;
  }
  read(u.courses, '');
  (u.intakes || []).filter((i) => !season || season.test(i.name)).forEach((i) => read(i.courses, i.name));
  return out;
}

// Universities matching every word typed, by name, city or any course, so "cyber security" finds who
// teaches it. `matches` holds up to four of the courses that matched; `matchCount` is how many.
function searchIn(universities, q, season = null) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  if (!words.length) return universities.map((u) => summary(u, season));
  const hits = [];
  universities.forEach((u) => {
    const head = `${u.name} ${u.city}`.toLowerCase();
    const nameHit = words.every((w) => head.includes(w));
    const lines = courseLines(u, season).filter((l) => { const t = l.toLowerCase(); return words.every((w) => t.includes(w)); });
    if (nameHit || lines.length) hits.push({ ...summary(u, season), matches: [...new Set(lines)].slice(0, 4), matchCount: new Set(lines).size, nameHit, courses: matchingCourses(u, words, season).slice(0, 80) });
  });
  return hits.sort((a, b) => (b.nameHit - a.nameHit) || (b.matchCount - a.matchCount) || a.name.localeCompare(b.name));
}


// The list is ordered by the nearest open deadline, then A to Z (the owner, 20 Nov 2026: no Sort menu).
const byDeadline = (a, b) => (a.next ? a.next.days : 1e6) - (b.next ? b.next.days : 1e6) || a.name.localeCompare(b.name);
const listIn = (universities, q = '', season = null) => (String(q).trim() ? searchIn(universities, q, season) : universities.map((u) => summary(u, season)).sort(byDeadline));
// Pages saved before the overview and fees table existed come back with those empty.
const getIn = (universities, id) => { const u = universities.find((x) => x.id === id); return u ? { overview: '', programs: [], ...u, logo: logoFor(u) } : null; };
// Read only list and pages of a given set of universities (a backup), with the same shape and search as the live Universities.
const viewFacts = (universities) => ({ list: (q, season) => listIn(universities, q, season), get: (id) => getIn(universities, id) });

// A page in short, for the list of possible duplicates: its name, city, how many courses and intakes, who changed it last.
const brief = (u) => ({ id: u.id, name: u.name, city: u.city || (u.profile && u.profile.city) || '', courses: u.profile && !u.profile.own ? u.profile.courses.length : courseLines(u).length,
  intakes: (u.intakes || []).map((i) => i.name), source: u.profile && u.profile.source ? u.profile.source.partner : (u.source && u.source.navitas ? 'Navitas toolkit' : ''), toolkit: Boolean(u.source && u.source.navitas),
  updatedAt: u.updatedAt || '', updatedBy: u.updatedBy || '' });
// The kept page with its empty places filled from the other (version 1.6, D2): a text, a level row, an intake (or an intake's empty
// detail), the steps, the rules, the partner's page and each of its empty details. Nothing the kept page has is replaced.
const blankText = (v) => !String(v || '').trim();
function fillGaps(keep, other) {
  const out = JSON.parse(JSON.stringify(keep));
  ['city', 'location', 'overview', 'website', 'entryRequirements', 'languageTests', 'courses', 'interview', 'notes'].forEach((k) => { if (blankText(out[k]) && !blankText(other[k])) out[k] = other[k]; });
  const progKey = (p) => String(p.name || '').toLowerCase().trim();
  out.programs = out.programs || [];
  (other.programs || []).forEach((p) => {
    const mine = out.programs.find((x) => progKey(x) === progKey(p));
    if (!mine) out.programs.push({ ...p });
    else ['duration', 'academic', 'english', 'tuition', 'scholarship', 'deposit'].forEach((k) => { if (blankText(mine[k]) && !blankText(p[k])) mine[k] = p[k]; });
  });
  out.intakes = out.intakes || [];
  (other.intakes || []).forEach((i) => {
    const mine = out.intakes.find((x) => x.name.toLowerCase() === String(i.name || '').toLowerCase());
    if (!mine) { const { id, ...rest } = i; out.intakes.push(rest); } else ['deadline', 'deadlines', 'requirements', 'courses', 'notes'].forEach((k) => { if (blankText(mine[k]) && !blankText(i[k])) mine[k] = i[k]; });
  });
  if (!(out.process || []).some((st) => !blankText(st.detail)) && (other.process || []).some((st) => !blankText(st.detail))) out.process = other.process;
  if (!(out.rules || []).length && (other.rules || []).length) out.rules = other.rules;
  if (other.source) out.source = { ...other.source, ...(out.source || {}) };
  if (!out.profile && other.profile) out.profile = other.profile;
  else if (out.profile && other.profile) {
    const P = out.profile; const O = other.profile;
    ['logo', 'banner', 'video', 'about', 'website', 'city', 'key', 'readAt'].forEach((k) => { if (blankText(P[k]) && !blankText(O[k])) P[k] = O[k]; });
    ['photos', 'keyPoints', 'deadlines', 'levels', 'courses'].forEach((k) => { if (!(P[k] || []).length && (O[k] || []).length) P[k] = O[k]; });
    if (!P.source && O.source) P.source = O.source;
    // The other page's partner is kept as one more partner of this page (its readings fill gaps on Thursdays, fact-merge D3).
    const partners = [P.source, ...(P.others || [])].filter(Boolean).map((x) => x.partner);
    [O.source, ...(O.others || [])].filter(Boolean).forEach((x) => { if (!partners.includes(x.partner)) { P.others = [...(P.others || []), x]; partners.push(x.partner); } });
    if (O.readings) P.readings = { ...O.readings, ...(P.readings || {}) };
    if (P.own && !O.own && !(P.courses || []).length && (O.courses || []).length) P.own = false;
  }
  return out;
}

function createFacts(dir, { now = () => new Date() } = {}) {
  const file = path.join(dir, 'fact-file.json');
  // A page with the partner's fresh courses, requirements and dates (refreshProfile and refreshMany).
  function refreshed(u, fresh, readings, keepReadAt = false) {
    const starts = (fresh.courses || []).flatMap((c) => String(c.start || '').split(/,\s*/));
    // The page's intake is the first season read that has courses ("January and February 2027"), never every season at once (version
    // 1.6: three seasons are read since 2 Dec 2026, and the page read "January, February, May and September 2027").
    const season = IntakeWindow.readParts(now()).find((p) => starts.some((x) => p.test(x)));
    const profile = cleanProfile({ ...u.profile, ...(readings ? { readings: { ...(u.profile.readings || {}), ...readings } } : {}), levels: fresh.levels, courses: fresh.courses, deadlines: fresh.deadlines, intake: (season && FactPresent.intakeLabel(starts.filter((x) => season.test(x)))) || u.profile.intake, readAt: keepReadAt ? u.profile.readAt : now().toISOString() });
    return { ...u, profile, updatedAt: now().toISOString() };
  }

  // The list is kept in memory and only re-read if the file changed on disk, so opening a page doesn't
  // parse (and check) the whole Universities every time.
  let cache = null; // { mtimeMs, size, data }
  let listMemo = null; // { universities, day, lists: Map(season code -> list) }
  function read() {
    let stat;
    try { stat = fs.statSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; return null; } // first time: start the list (any other error is not a missing file, so the list is never started over a real one)
    if (cache && cache.mtimeMs === stat.mtimeMs && cache.size === stat.size) return cache.data;
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(data.universities)) {
        cache = { mtimeMs: stat.mtimeMs, size: stat.size, data };
        return data;
      }
    } catch (e) {
      if (e && e.code) { if (cache) return cache.data; throw e; } // a lock or a busy disk is not a damaged file: it is never moved or copied aside
    }
    // A damaged file is kept next to the data (not overwritten), then the list starts again.
    try { fs.renameSync(file, path.join(dir, `fact-file.damaged-${now().toISOString().replace(/[:.]/g, '-')}.json`)); } catch (e) { /* ignore */ }
    return null;
  }
  function write(data) {
    fs.mkdirSync(dir, { recursive: true });
    writeFileAtomic(file, JSON.stringify(data, null, 2));
    const stat = fs.statSync(file);
    cache = { mtimeMs: stat.mtimeMs, size: stat.size, data };
  }
  // The checks below run once per version of the file: the same list from the cache is returned as it is, so callers (and the caches
  // built on it, such as the course links) get the same array each time instead of a fresh copy.
  const settled = new WeakSet();
  function load() {
    let data = read();
    if (data && settled.has(data)) return data;
    if (!data) {
      data = {
        universities: STARTER_UNIVERSITIES.map((name) => ({
          ...withStarterDetails(clean({ name, process: STARTER_STEPS.map((title) => ({ title })) })), id: newId(), updatedAt: now().toISOString(), updatedBy: '',
        })),
        starterAdded: [...STARTER_UNIVERSITIES],
        oiegApplied: true, // a new list is built from the starter details, which already hold the OIEG facts
      };
      // Only an installation that works with these partners (it holds their universities) gets their pages (see applyProfiles).
      applyProfiles(data);
      removeNotPromoted(data);
      write(data);
    } else {
      // A university with starter details is refreshed from them only while nobody has edited its page (still
      // empty, or still exactly as it was seeded). Once Admin saves it, their version is kept.
      let changed = false;
      // Universities added to the starter list after this file was created are added once (not again if Admin deletes them).
      const seen = new Set(data.starterAdded || ORIGINAL_STARTERS);
      STARTER_UNIVERSITIES.filter((n) => !seen.has(n)).forEach((name) => {
        if (!data.universities.some((u) => startKey(u.name) === startKey(name))) {
          data.universities.push({ ...withStarterDetails(clean({ name, process: STARTER_STEPS.map((title) => ({ title })) })), id: newId(), updatedAt: now().toISOString(), updatedBy: '' });
        }
        seen.add(name);
        changed = true;
      });
      data.starterAdded = [...seen];
      // A page an Admin has already saved keeps its text; what the OIEG sheets add is put into it once, and nothing is
      // overwritten (a page nobody has edited is rebuilt from the starter details below, which include the same facts).
      if (!data.oiegApplied) {
        data.universities = data.universities.map((u) => {
          const entry = OIEG[startKey(u.name)];
          if (!u.updatedBy || !entry) return u;
          const copy = JSON.parse(JSON.stringify(u));
          const report = newReport();
          mergeEntry(copy, entry, report);
          if (!report.added.length && !report.addedPrograms.length) return u;
          return { ...copy, updatedAt: now().toISOString() };
        });
        data.oiegApplied = true;
        changed = true;
      }
      if (data.partnersApplied !== PARTNERS.version) { applyProfiles(data); changed = true; }
      if (removeNotPromoted(data)) changed = true;
      data.universities = data.universities.map((u) => {
        if (!hasStarter(u.name) || !(isBlank(u) || !u.updatedBy)) return u;
        const fresh = { ...withStarterDetails(u), id: u.id, updatedAt: u.updatedAt, updatedBy: u.updatedBy || '' };
        if (starterFields(fresh) === starterFields(u)) return u;
        changed = true;
        return { ...fresh, updatedAt: now().toISOString() };
      });
      if (changed) write(data);
    }
    settled.add(data);
    return data;
  }

  // Universities the consultancy does not promote are taken off once (the owner, 20 Nov 2026: Buckinghamshire New University, BNU).
  // Removed once: if Admin adds one back later, it stays.
  function removeNotPromoted(data) {
    const done = data.removedOnce || [];
    if (done.includes('bnu-2026-11-20')) return false;
    data.universities = data.universities.filter((u) => !/^(buckinghamshire new university|bnu)\b/i.test(String(u.name).trim()));
    data.removedOnce = [...done, 'bnu-2026-11-20'];
    return true;
  }
  // A reading made on this server (the weekly refresh) on or after the day these details were put in the code stays: its courses,
  // requirements and dates are never replaced by older ones from an upload (the owner, 27 Nov 2026: no data may be lost).
  function keepNewerReading(mine, given) {
    const readOn = String((mine && mine.readAt) || '').slice(0, 10);
    if (!readOn || readOn < String(PARTNERS.version).slice(0, 10) || given.readAt > mine.readAt) return given;
    const { own, intake, levels, courses, deadlines, readAt } = mine;
    return { ...given, own, intake, levels, courses, deadlines, readAt };
  }
  // The partners' January 2027 pages, once per version: each on its own page (matched by name), or a new page when there is none.
  // Only on an installation whose Universities already holds several of these universities, so another consultancy gets nothing added.
  function applyProfiles(data) {
    const entries = Object.values(PARTNERS.profiles || {});
    const known = entries.filter((p) => pageFor(data.universities, p.name)).length;
    if (known >= 5) {
      entries.forEach((p) => {
        const profile = cleanProfile(p);
        const hit = pageFor(data.universities, p.name);
        if (hit) { hit.profile = keepNewerReading(hit.profile, profile); return; }
        if (profile.own || (!profile.courses.length && !profile.levels.length)) return; // only pictures: no page of its own
        data.universities.push({ ...clean({ name: p.name, city: profile.city, website: profile.website, intakes: [{ name: profile.intake }], process: STARTER_STEPS.map((title) => ({ title })), profile }), id: newId(), updatedAt: now().toISOString(), updatedBy: '' });
      });
    }
    data.partnersApplied = PARTNERS.version;
  }

  return {
    // The whole list (no search) is worked out once per version of the file and per day (each card's days left change at midnight).
    // Version 1.6: `season` is the intake chosen on Universities (intake-window.js); each season's list is kept the same way.
    list: (q = '', season = null) => {
      const universities = load().universities;
      if (String(q).trim()) return listIn(universities, q, season);
      const day = localDate(now()); // the day in Nepal: the days left change at Nepal's midnight, not 5:45 am (night review 8)
      if (!listMemo || listMemo.universities !== universities || listMemo.day !== day) listMemo = { universities, day, lists: new Map() };
      const key = season ? season.code : '';
      if (!listMemo.lists.has(key)) listMemo.lists.set(key, listIn(universities, '', season));
      return listMemo.lists.get(key);
    },
    // The Courses view (11 Dec 2026): every university with every course of the intake (a search: the matching ones), kept as the list.
    courseList: (q = '', season = null) => {
      const universities = load().universities;
      if (String(q).trim()) return listIn(universities, q, season);
      const day = localDate(now());
      if (!listMemo || listMemo.universities !== universities || listMemo.day !== day) listMemo = { universities, day, lists: new Map() };
      const key = 'courses:' + (season ? season.code : '');
      if (!listMemo.lists.has(key)) listMemo.lists.set(key, allCoursesIn(universities, season));
      return listMemo.lists.get(key);
    },
    // The tiles of the question "Which intake are you looking for?" (version 1.6): for each season read, how many universities have
    // courses for it, how many of those are still open, and whether it is closed everywhere. One request, from the lists kept above.
    intakes() {
      return IntakeWindow.choices().map((season) => {
        const all = this.list('', season);
        const list = all.filter((u) => u.courseCount > 0);
        const open = list.filter((u) => !u.closed).length;
        // 11 Dec 2026: the universities whose own page names a start month of this intake but lists no course for it (shown on the page
        // with "course list not given"), counted apart so the tile's number stays "with courses".
        const named = all.filter((u) => !(u.courseCount > 0) && (u.intakes || []).length).length;
        return { code: season.code, label: season.label, title: season.title, range: season.range, universities: list.length, open, named, closedEverywhere: list.length > 0 && open === 0 };
      });
    },
    // Pages saved before the overview and fees table existed come back with those empty.
    // Every university with all its details (for Admin's backup copy).
    all: () => load().universities,
    // A page merged into another (Admin's Merge, version 1.6) is found by its old id too: a student's option, a task or a link saved
    // before the merge still opens the page that holds its data.
    get: (id) => { const data = load(); return getIn(data.universities, id) || (data.merged && data.merged[id] ? getIn(data.universities, data.merged[id]) : null); },
    // The id a page is kept under now (its own, or the page it was merged into), else ''.
    resolve: (id) => { const data = load(); if (data.universities.some((u) => u.id === id)) return id; const to = data.merged && data.merged[id]; return to && data.universities.some((u) => u.id === to) ? to : ''; },
    // Version 1.6 (D2): pairs of pages that look like the same university (the one name rule, uni-names.js), for Admin's "Possible
    // duplicates": the page listed first (added first) is the one Merge keeps. Nothing is merged by itself.
    duplicates() {
      return Names.duplicates(load().universities).map(([keep, drop]) => ({ keep: brief(keep), drop: brief(drop) }));
    },
    // Admin's Merge of two pages of one university (after a confirm): the page added first (listed first) is kept, its empty places are filled from the other
    // (nothing written is replaced), both names stay known (the other as an alias), and the other page goes. The removed id is kept as
    // pointing to the kept page (`merged`), so whatever saved it still finds the page. { university, removed } or { error }.
    merge(aId, bId, by) {
      const data = load();
      const ia = data.universities.findIndex((u) => u.id === aId);
      const ib = data.universities.findIndex((u) => u.id === bId);
      if (ia < 0 || ib < 0 || ia === ib) return { error: 'Those two pages are not both in Universities any more.' };
      const [ik, id2] = ia < ib ? [ia, ib] : [ib, ia];
      const keep = data.universities[ik];
      const drop = data.universities[id2];
      if (!Names.namesOf(keep).some((n) => Names.namesOf(drop).some((m) => Names.same(n, m)))) return { error: 'Those two pages are not the same university by their names.' };
      const filled = fillGaps(keep, drop);
      const merged = clean({ ...filled, aliases: [...(keep.aliases || []), drop.name, ...(drop.aliases || [])] }, keep);
      const university = { ...merged, id: keep.id, updatedAt: now().toISOString(), updatedBy: by };
      const pointers = Object.fromEntries(Object.entries(data.merged || {}).map(([from, to]) => [from, to === drop.id ? keep.id : to]));
      pointers[drop.id] = keep.id;
      const universities = data.universities.filter((u) => u.id !== drop.id).map((u) => (u.id === keep.id ? university : u));
      write({ ...data, universities, merged: pointers });
      return { university, removed: drop };
    },
    // Adds a university (just its name; the rest is filled in on its page).
    create(name, by) {
      const data = load();
      const cleaned = clean({ name, process: STARTER_STEPS.map((title) => ({ title })) });
      if (!cleaned.name) return { error: 'Please enter the university name.' };
      // Version 1.6 (D2): the same university written another way ("University of Bangor" when "Bangor University" exists) is refused too,
      // naming the page that exists.
      const twin = pageFor(data.universities, cleaned.name);
      if (twin) return { error: twin.name.toLowerCase() === cleaned.name.toLowerCase() ? 'That university is already in the list.' : `That university is already in the list as "${twin.name}".`, existing: { id: twin.id, name: twin.name } };
      const uni = { ...cleaned, id: newId(), updatedAt: now().toISOString(), updatedBy: by };
      write({ ...data, universities: [...data.universities, uni] }); // write a copy: a failed write must not leave the change in memory
      return { university: uni };
    },
    update(id, input, by) {
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      if (i === -1) return { error: 'No such university.' };
      const cleaned = clean(input, data.universities[i]);
      // Only a new name is checked: a page that keeps its name can always be saved (two pages of one university that are already in the
      // list are put together by Admin's Merge, never by refusing their saves).
      const twin = cleaned.name !== data.universities[i].name ? Names.find(data.universities.filter((u, k) => k !== i), cleaned.name) : null;
      if (twin) return { error: twin.name.toLowerCase() === cleaned.name.toLowerCase() ? 'Another university already has that name.' : `That name is the university already in the list as "${twin.name}".`, existing: { id: twin.id, name: twin.name } };
      const universities = [...data.universities];
      universities[i] = { ...cleaned, id, updatedAt: now().toISOString(), updatedBy: by };
      write({ ...data, universities });
      return { university: universities[i] };
    },
    // The team's change to the dates of the intakes (the only change to a page anyone makes by hand): [{ id or name, deadline,
    // deadlines }]. An intake not on the page is added with its name.
    setDeadlines(id, list, by) {
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      if (i === -1) return { error: 'No such university.' };
      const uni = data.universities[i];
      const intakes = uni.intakes.map((x) => ({ ...x }));
      const at = now().toISOString();
      for (const given of (Array.isArray(list) ? list : []).slice(0, LIMITS.intakes)) {
        const name = str(given && given.name, LIMITS.short).trim();
        let target = intakes.find((x) => (given && given.id && x.id === given.id) || (name && x.name.toLowerCase() === name.toLowerCase()));
        if (!target) {
          if (!name) continue;
          if (intakes.length >= LIMITS.intakes) return { error: 'This university already has the most intakes a page can hold.' };
          target = { name, deadline: '', deadlines: '', requirements: '', courses: '', notes: '' };
          intakes.push(target);
        }
        const deadline = str(given.deadline, LIMITS.short).trim();
        const deadlines = str(given.deadlines, LIMITS.text).trim();
        if (deadline === (target.deadline || '') && deadlines === (target.deadlines || '')) continue;
        Object.assign(target, { deadline, deadlines, editedBy: str(by, 80), editedAt: at });
      }
      const cleaned = clean({ ...uni, intakes }, uni);
      const universities = [...data.universities];
      // Marked as changed by the person, so the page is no longer rebuilt from the starting sheets over the team's dates.
      universities[i] = { ...cleaned, id, updatedAt: at, updatedBy: str(by, 80) };
      write({ ...data, universities });
      return { university: universities[i] };
    },
    remove(id) {
      const data = load();
      const uni = data.universities.find((u) => u.id === id);
      if (!uni) return { error: 'No such university.' };
      write({ ...data, universities: data.universities.filter((u) => u.id !== id) });
      return { removed: uni };
    },
    // The pages read from partners, for the Thursday refresh: [{ id, key, source }].
    refreshable: () => load().universities.filter((u) => u.profile && !u.profile.own && u.profile.source).map((u) => ({ id: u.id, name: u.name, key: u.profile.key, source: u.profile.source, others: u.profile.others || [], courses: u.profile.courses.length, courseList: u.profile.courses, levels: u.profile.levels, deadlines: u.profile.deadlines })),
    // The partner's fresh January 2027 courses, requirements and dates for one page (partner-refresh.js). The pictures, the about and
    // everything the team wrote stay as they are.
    // `readings` (version 1.6, D3): each partner's own reading of this time, kept beside the page's figures (a partner not read this time
    // keeps its last one).
    refreshProfile(id, fresh, readings = null, { keepReadAt = false } = {}) {
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      if (i === -1 || !data.universities[i].profile) return { error: 'No such page.' };
      const universities = [...data.universities];
      universities[i] = refreshed(data.universities[i], fresh, readings, keepReadAt);
      write({ ...data, universities });
      return { university: universities[i] };
    },
    // Answer 99 (11 Dec 2026): a partner's page (`profile`, with its source) given to a university that has no partner page, or whose own
    // page has no course list: only its empty places are filled (fillGaps, answer 30: nothing written is replaced; an own page with no
    // courses takes the partner's). `readings`: that partner's reading, kept beside the others.
    fillFromPartner(id, profile, readings = null) {
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      if (i === -1) return { error: 'No such page.' };
      const u = data.universities[i];
      const filled = fillGaps(u, { profile: cleanProfile(profile) });
      if (readings && filled.profile) filled.profile = { ...filled.profile, readings: { ...(filled.profile.readings || {}), ...readings } };
      const cleaned = { ...u, profile: cleanProfile(filled.profile) };
      if (JSON.stringify(cleaned.profile) === JSON.stringify(u.profile)) return { university: u, unchanged: true };
      const universities = [...data.universities];
      universities[i] = { ...cleaned, updatedAt: now().toISOString() };
      write({ ...data, universities });
      return { university: universities[i] };
    },
    // Answer 99: the courses a partner gives for the seasons a typed (own) page lists no course of, kept on its profile (they are shown for
    // those seasons only, fact-present.js pageData; the page's own courses and everything typed stay). Each reading replaces the last.
    partnerSeasons(id, { courses = [], levels = [], deadlines = [] }, readings = null) {
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      if (i === -1 || !data.universities[i].profile || !data.universities[i].profile.own) return { error: 'No such page.' };
      const u = data.universities[i];
      const P = u.profile;
      const profile = cleanProfile({ ...P, courses, levels: (P.levels || []).length ? P.levels : levels, deadlines, ...(readings ? { readings: { ...(P.readings || {}), ...readings } } : {}) });
      if (JSON.stringify(profile) === JSON.stringify(P)) return { university: u, unchanged: true };
      const universities = [...data.universities];
      universities[i] = { ...u, profile, updatedAt: now().toISOString() };
      write({ ...data, universities });
      return { university: universities[i] };
    },
    // The whole Thursday refresh in one write (11 Dec 2026, the readers made strong): the list is about 9 MB, and writing it once per
    // university (about 120 times a reading) held the live server for seconds at a time. `pages`: [{ id, page, readings }] (a page's
    // fresh figures, as refreshProfile); `readingsOnly`: [{ id, readings }] (as keepReadings). A page that is gone (merged meanwhile)
    // is skipped. Returns { updated, readings, missing }.
    refreshMany(pages = [], readingsOnly = []) {
      const data = load();
      const at = new Map(data.universities.map((u, i) => [u.id, i]));
      const universities = [...data.universities];
      const out = { updated: 0, readings: 0, missing: 0 };
      pages.forEach(({ id, page, readings, keepReadAt = false }) => {
        const i = at.get(id);
        if (i === undefined || !universities[i].profile || !page) { out.missing += 1; return; }
        universities[i] = refreshed(universities[i], page, readings || null, keepReadAt);
        out.updated += 1;
      });
      readingsOnly.forEach(({ id, readings }) => {
        const i = at.get(id);
        if (i === undefined || !universities[i].profile || !readings) return;
        const u = universities[i];
        const profile = cleanProfile({ ...u.profile, readings: { ...(u.profile.readings || {}), ...readings } });
        if (JSON.stringify(profile.readings || {}) === JSON.stringify(u.profile.readings || {})) return;
        universities[i] = { ...u, profile };
        out.readings += 1;
      });
      if (out.updated || out.readings) write({ ...data, universities });
      return out;
    },
    // Version 1.6 (D3): only the partners' readings of a page, when the refresh changed nothing the page shows. Written only when a
    // reading is new (a partner not read this time keeps its last one).
    keepReadings(id, readings) {
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      if (i === -1 || !data.universities[i].profile || !readings) return { error: 'No such page.' };
      const u = data.universities[i];
      const profile = cleanProfile({ ...u.profile, readings: { ...(u.profile.readings || {}), ...readings } });
      if (JSON.stringify(profile.readings || {}) === JSON.stringify(u.profile.readings || {})) return { university: u, unchanged: true };
      const universities = [...data.universities];
      universities[i] = { ...u, profile };
      write({ ...data, universities });
      return { university: universities[i] };
    },
    // Puts back a whole list from a backup (each page checked and cleaned like any save).
    restoreAll(universities) {
      if (!Array.isArray(universities)) return { error: 'The backup has no Universities in it.' };
      const data = load();
      const restored = universities.filter((u) => u && /^[a-f0-9]{12}$/.test(u.id) && u.name).map((u) => ({
        ...clean(u, { id: u.id, name: u.name }), id: u.id, updatedAt: u.updatedAt || now().toISOString(), updatedBy: typeof u.updatedBy === 'string' ? u.updatedBy : '',
      }));
      write({ ...data, universities: restored });
      return { count: restored.length };
    },
  };
}

module.exports = { createFacts, viewFacts, partnerLogos, clean, PATHWAY, mergeIntakeDates, fillGaps, STARTER_UNIVERSITIES, STARTER_STEPS, OIEG_REPORT };
