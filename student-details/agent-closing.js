// "Closing soon" on an agent's Today and Dashboard (round 6, AGENT-PORTAL-RESEARCH.md idea 7, built from saved data only). For the
// universities and courses on the agent's own students that still wait to be submitted (shortlisted; since the agent journey of round 12,
// an application already submitted is not listed: its apply-by date is met, and "apply by" read as something still to do), and for the
// intake each student is in, the apply-by dates Universities already knows that fall within the next 21 days, soonest first:
// "University of West London, MSc Digital Marketing: apply by 18 Dec (8 days). Maya Pandey".
//
// Where a date comes from (the same reading as Universities, answer 59 "Open for applications"):
//   a partner's page  the course's own apply-by date for that intake (fact-present.js deadlineFor), else the page's first apply-by
//                     date of that intake still to come (nextApplyBy of liveDeadlines);
//   a page of our own the intake's "apply by" (present().deadlines) still to come.
// A date passed, or more than 21 days away, or not known at all, is not shown. Nothing is written; nothing stored changes shape.
// Only the university, the course, the student's name and id, the intake and the day leave here: never a University Partner, a
// partner's name, NIEC's rate or anything about payment, CAS or visa.

const FactPresent = require('./fact-present');
const IntakeWindow = require('./intake-window');
const UniNames = require('./uni-names');

const text = (v) => (v == null ? '' : String(v)).trim();
const squash = (v) => text(v).toLowerCase().replace(/[^a-z0-9]+/g, '');
const STATUS = 'APPLICATION STATUS';
const WITHIN_DAYS = 21;
// A student whose application is still being made or waits for an answer (the stages before an offer is taken up).
const OPEN_STAGES = new Set(['Inquiry', 'Defer', 'Hold', 'Application Stage']);
// Submitted (applied) or answered: nothing is left to apply for by a date (round 12).
const ANSWERED = ['applied', 'offer', 'refused', 'withdrawn', 'skipped'];
const isoOf = (d) => (d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : '');

// The same course by its name: equal letters and digits, or one name holding the other (a partner writes "MSc Digital Marketing
// (with Placement)", the shortlist "MSc Digital Marketing").
function sameCourse(a, b) {
  const x = squash(a); const y = squash(b);
  if (!x || !y) return false;
  if (x === y) return true;
  return Math.min(x.length, y.length) >= 10 && (x.includes(y) || y.includes(x));
}

// The apply-by day of one university (and course) for one season: { iso, days } or null.
function applyByOf(page, course, season, now, memo) {
  if (!page) return null;
  const key = `${page.id}|${season.code}`;
  if (!memo.has(key)) {
    let data = null;
    try {
      if (page.profile && !page.profile.own) {
        const pd = FactPresent.pageData(page, season);
        const n = FactPresent.nextApplyBy(FactPresent.liveDeadlines(page, now, season) || [], now);
        data = { courses: pd.courses || [], next: n ? { iso: isoOf(n.date), days: n.days } : null };
      } else {
        const view = FactPresent.present(page, { now });
        const open = (view.deadlines || []).filter((d) => season.test(d.name) && d.applyBy && !d.applyBy.closed && typeof d.applyBy.days === 'number' && d.applyBy.days >= 0)
          .sort((a, b) => a.applyBy.days - b.applyBy.days)[0];
        const read = open ? FactPresent.parseDate(open.applyBy.when, open.name) : null;
        data = { courses: [], next: open && read && read.date ? { iso: isoOf(read.date), days: open.applyBy.days } : null };
      }
    } catch (e) { data = null; }
    memo.set(key, data);
  }
  const data = memo.get(key);
  if (!data) return null;
  const c = course ? data.courses.find((x) => sameCourse(x.name, course)) : null;
  if (c && text(c.deadline)) {
    const d = FactPresent.parseDate(c.deadline, season.label);
    if (d && d.date) return { iso: isoOf(d.date), days: FactPresent.daysLeft(d.date, now) };
  }
  return data.next;
}

// `rows`: the agent's own students ({ sheet, row }); `cardOf(row)`: the student's card (its shortlist and applications);
// `universities`: Universities' pages (facts.all()). Returns the lines, soonest first, then by student and university.
function closingSoon({ rows, cardOf, universities, now = new Date(), within = WITHIN_DAYS, nameOf = (r) => [text(r['FIRST NAME']), text(r['LAST NAME'])].filter(Boolean).join(' ') }) {
  const out = [];
  const memo = new Map();
  const pageMemo = new Map();
  const pageOf = (name) => { const k = squash(name); if (!pageMemo.has(k)) pageMemo.set(k, UniNames.find(universities || [], name) || null); return pageMemo.get(k); };
  (rows || []).forEach(({ sheet, row }) => {
    if (!row || !row._id || !OPEN_STAGES.has(text(row[STATUS]))) return;
    const code = IntakeWindow.fromSheet(sheet && sheet.name, now);
    const season = code ? IntakeWindow.byCode(code, now) : null;
    if (!season) return;
    const card = (cardOf && cardOf(row)) || {};
    const options = (Array.isArray(card.options) ? card.options : []).filter((o) => o && text(o.university));
    const wanted = options.filter((o) => !ANSWERED.some((k) => text(o[k]))).map((o) => ({ university: text(o.university), course: text(o.course) }));
    // An older student whose application is on All Students only (answer 68.4), with no answer saved there.
    const rowUni = text(row['UNIVERSITY NAME']);
    if (rowUni && !options.some((o) => UniNames.same(o.university, rowUni)) && !text(row['OFFER RECEIVED DATE']) && !text(row['APPLICATION SUBMISSION DATE'])) wanted.push({ university: rowUni, course: text(row['COURSE NAME']) });
    const seen = new Set();
    wanted.forEach((w) => {
      const page = pageOf(w.university);
      const k = `${page ? page.id : squash(w.university)}|${squash(w.course)}`;
      if (seen.has(k)) return;
      seen.add(k);
      const by = applyByOf(page, w.course, season, now, memo);
      if (!by || !by.iso || typeof by.days !== 'number' || by.days < 0 || by.days > within) return;
      out.push({ id: row._id, student: nameOf(row) || 'Student', university: page ? page.name : w.university, course: w.course, intake: text(sheet.name), applyBy: by.iso, days: by.days });
    });
  });
  return out.sort((a, b) => a.days - b.days || a.student.localeCompare(b.student) || a.university.localeCompare(b.university)).slice(0, 60);
}

module.exports = { closingSoon, sameCourse, WITHIN_DAYS };
