// How a university's university page is shown (the owner, 17 Nov 2026: "put the correct information in the correct section, nothing
// twice, not an extra word"). The page is kept as it was read (the Navitas toolkit, the starting sheets, or Route2Uni before it was removed); this file turns
// any stored page into one clean view, whatever its source:
//
//   deadlines     every intake's dates, first on the page: "Apply by" and each key date with how many days are left. Dates written in
//                 an intake's notes or the page's notes ("## Key Dates ...") are moved here, never shown twice.
//   table         one row per course level: entry (with the study gap), English, fees, scholarship, deposit. A column empty for every
//                 level is left out.
//   more          what the table does not already say: a sentence pointing at "the table above" is dropped.
//   courses       one list, grouped by level, each course with the intakes it runs in (only when the intakes differ).
//   overview      without lines that only repeat the intakes, levels or city.
//   process       only when it says more than the empty starting steps.
//
// The words are tidied the same way everywhere: "University Internal Test", "MOI", "Waiver", and a line written in capitals only is
// written in normal case (abbreviations such as IELTS or CAS stay).
//
// Used by the page (university-page.js, in the browser) and by the tests (in Node).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FactPresent = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  // The course levels: one vocabulary for the server and every page (levels.js, version 1.6, D1).
  const L = () => (typeof module === 'object' && module.exports ? require('./levels') : self.Levels);
  const has = (s) => String(s || '').trim() !== '';
  const lines = (t) => String(t || '').replace(/\r/g, '').split('\n').map((l) => l.trim());
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  // A month word only when the whole word is a month or its usual short form ("separate", "marks" and "maybe" are not months).
  const MONTH_WORD = /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)$/;
  const monthOf = (w) => { const t = String(w).toLowerCase(); return MONTH_WORD.test(t) ? MONTHS.findIndex((m) => m.startsWith(t.slice(0, 3))) : -1; };

  // ---- words ----
  const KEEP_CAPS = new Set(['IELTS', 'UKVI', 'PTE', 'TOEFL', 'OET', 'CAS', 'MOI', 'GPA', 'UK', 'EU', 'USA', 'UG', 'PG', 'IY1', 'IYO', 'PMP', 'FDN', 'BSC', 'MSC', 'MBA', 'BA', 'MA', 'LLM',
    'ELPT', 'KUDA', 'SWELT', 'PVT', 'ELLT', 'BCU', 'ARU', 'ARUC', 'BCUIC', 'KUIC', 'HIC', 'BPC', 'UPIC', 'ICRGU', 'ICP', 'TCSU', 'NEB', 'CV', 'SOP', 'TB', 'UOL', 'GBP', 'NPR', 'STEAM', 'TEF',
    'II', 'III', 'L', 'S', 'R', 'W', 'BTEC', 'CTEVT', 'GCSE', 'SELT', 'ATAS', 'NHS', 'STEM', 'IELTS', 'LLB', 'BENG', 'MENG', 'MRES', 'PHD', 'HND', 'HNC', 'IB']);
  // A line in capitals only ("FREE INTERNAL ENGLISH TEST (ELPT)") in normal case ("Free internal English test (ELPT)").
  function calmCaps(line) {
    const letters = line.replace(/[^A-Za-z]/g, '');
    if (letters.length < 12 || letters !== letters.toUpperCase()) return line;
    let first = true;
    return line.replace(/[A-Za-z][A-Za-z']*/g, (w) => {
      const keepIt = KEEP_CAPS.has(w.toUpperCase()) && w.length <= 5 && !(first && w.length > 3);
      let out = keepIt ? w.toUpperCase() : w.toLowerCase();
      if (/^(english|nepal|nepalese|london|uk|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/i.test(w)) out = w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
      if (first) { out = out.charAt(0).toUpperCase() + out.slice(1); first = false; }
      return out;
    });
  }
  // The owner's spelling of the English terms (17 Nov 2026).
  function tidyTerms(text) {
    // Web addresses are left exactly as written (their paths are case sensitive); only the words around them are tidied.
    return lines(text).map((line) => line.split(/(https?:\/\/\S+)/).map((part, i) => (i % 2 ? part : tidyPart(part))).join('')).join('\n');
  }
  function tidyPart(l) {
    return [l].map((l) => calmCaps(l)
      .replace(/\buniversity\s+(?:internal\s+)?(?:english\s+)?test\b/gi, 'University Internal Test')
      .replace(/\binternal\s+english\s+test\b/gi, 'University Internal Test')
      .replace(/\bm\.?o\.?i\b\.?/gi, 'MOI')
      .replace(/\bwaivers?\b/gi, (w) => (w.toLowerCase() === 'waivers' ? 'Waivers' : 'Waiver'))
      .replace(/\bduolingo\b/gi, 'Duolingo')
      // Shouting inside a normal line ("FREE", "NOT ACCEPTED FOR HEALTH") in normal case; abbreviations ("IFP", "UKVI") stay.
      .replace(/\b[A-Z]{2,}(?:\s+[A-Z]{2,})+\b|\b(?:FREE|NOT|ONLY|BUT|ALL|NEW|OPEN|HOLD|ALSO|MUST|NOTE|PLEASE)\b/g, (run, at) => {
        const out = run.split(/(\s+)/).map((w) => (KEEP_CAPS.has(w) ? w : w.toLowerCase())).join('');
        return at === 0 ? out.charAt(0).toUpperCase() + out.slice(1) : out;
      })
      // "English Waiver: English Waiver if ..." says its label once; "Duolingo:100/100" gets its space.
      .replace(/^((?:[-*•]\s+)?)([A-Za-z][A-Za-z ]{2,30}):\s*\2\b\s*/i, '$1$2 ')
      .replace(/([A-Za-z]):(?=\d)/g, '$1: ')
      .replace(/\bfree\b(?=\s+(university|english|duolingo|pvt|test|one))/gi, 'Free')
      // Months and days always start with a capital ("jan 2027" becomes "Jan 2027").
      .replace(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|english|nepal)\b/g, (w) => w.charAt(0).toUpperCase() + w.slice(1))
      .replace(/\s{2,}/g, ' '))[0];
  }
  // Blank lines and repeated lines out; bullets kept as "- ".
  function compact(text) {
    const seen = new Set();
    return lines(tidyTerms(text)).filter((l) => {
      if (!l) return false;
      const k = l.replace(/^[-*•]\s+/, '').toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).join('\n');
  }
  // A sentence that only points at the table ("... are in the fees table above.") says nothing on its own.
  const POINTER = /\b(in|see)\s+the\s+(fees\s+)?table\s+above\b|\bare\s+in\s+the\s+table\b|course list is under\b/i;
  const dropPointers = (text) => lines(text).filter((l) => !POINTER.test(l)).join('\n').trim();

  // ---- dates ----
  // A date in a line: "30 October 2026", "27th Nov 2026", "Friday 27 November 2026", "Nov 27, 2026", "2026-11-27", "1st Dec" (the
  // year then comes from the intake: a December date before a January intake is the year before).
  function parseDate(text, intakeName = '') {
    const t = String(text || '');
    let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(t);
    if (m) return { date: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])), text: m[0] };
    // "12/18/2026" (month first, as some sheets write it) or "18/12/2026" (day first): whichever is a real date, day first if both.
    m = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(t);
    if (m) {
      const [a, b] = [+m[1], +m[2]];
      const [dd, mm] = a > 12 ? [a, b] : b > 12 ? [b, a] : [a, b];
      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) { const date = new Date(Date.UTC(+m[3], mm - 1, dd)); return { date, text: date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(/\bSept\b/, 'Sep'), raw: m[0] }; }
    }
    let day; let month; let year; let found;
    m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([A-Za-z]{3,9})\.?,?(?:\s+(\d{4}))?\b/.exec(t);
    if (m && monthOf(m[2]) >= 0) { day = +m[1]; month = monthOf(m[2]); year = m[3] ? +m[3] : null; found = m[0]; }
    if (found === undefined) {
      m = /\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?(?:\s+(\d{4}))?\b/.exec(t);
      if (m && monthOf(m[1]) >= 0) { day = +m[2]; month = monthOf(m[1]); year = m[3] ? +m[3] : null; found = m[0]; }
    }
    if (found === undefined || day < 1 || day > 31) return null;
    if (year === null) {
      const im = /([A-Za-z]{3,9})\s+(\d{4})/.exec(intakeName);
      if (!im || monthOf(im[1]) < 0) return null;
      const iMonth = monthOf(im[1]);
      year = +im[2] - (month > iMonth + 2 ? 1 : 0);
    }
    const real = new Date(Date.UTC(year, month, day));
    if (real.getUTCDate() !== day) return null; // "31 February" is not a day: the typed text is kept as it is
    return { date: real, text: found };
  }
  const DATE_WORDS = /deadline|apply by|application|deposit|cas\b|visa|interview|arrival|arrive|start|enrol|booking|payment|offer|close|open/i;
  // "CAS submission deadline: 27 November 2026" as { label: 'CAS submission deadline', when: '27 November 2026', date }.
  function dateLine(line, intakeName) {
    const l = String(line || '').replace(/^[\s•*-]+/, '').trim();
    const d = parseDate(l, intakeName);
    if (!d) return null;
    let label = l.replace(d.raw || d.text, '').replace(/[\s:,(\u2013-]+$/, '').replace(/^[\s:,\u2013-]+/, '').replace(/\s*[-:]\s*$/, '').trim();
    label = label.replace(/^(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,?\s*)$/i, '').replace(/[\s.:;,(]+$/, '').replace(/\s+(?:on|by)$/i, '').trim();
    // A long sentence that holds a date ("£500 off if the fee is paid by ...") is a note, not a date; nor is the day a page was checked.
    if (label.length > 70 || /\bchecked\b/i.test(label)) return null;
    return { label: tidyTerms(label) || 'Date', when: d.text.replace(/,$/, ''), date: d.date };
  }
  // A line with several dates ("IY1: starts 11 Jan 2027, ends 24 Aug 2029, standard CAS request by 17 Dec 2026") as one date each,
  // named after what comes before the colon ("IY1, standard CAS request"); when a course ends is not a deadline and is left out.
  function datesOf(line, intakeName) {
    const l = String(line || '').replace(/^[\s•*-]+/, '').trim();
    const colon = l.indexOf(':');
    const who = colon > 0 && colon < 70 && !parseDate(l.slice(0, colon), intakeName) ? l.slice(0, colon).trim() : '';
    const parts = (who ? l.slice(colon + 1) : l).split(/,\s+(?=[a-z])|;\s*/i).map((x) => x.trim()).filter((x) => parseDate(x, intakeName));
    if (parts.length < 2) { const d = dateLine(l, intakeName); return d ? [d] : []; }
    return parts.filter((x) => !/\bends?\b|university starts/i.test(x)).map((x) => { const d = dateLine(x, intakeName); return d && { ...d, label: who ? `${tidyTerms(who)}, ${d.label.charAt(0).toLowerCase()}${d.label.slice(1)}` : d.label }; }).filter(Boolean);
  }
  const isDateNote = (line, intakeName) => DATE_WORDS.test(line) && datesOf(line, intakeName).length > 0;
  // Lines of a note that are dates go to the deadlines; the rest stays (a "## Key dates" heading left with nothing under it goes).
  function splitDates(text, intakeName) {
    const dates = []; const rest = [];
    lines(text).forEach((l) => { if (isDateNote(l, intakeName)) dates.push(...datesOf(l, intakeName)); else rest.push(l); });
    // A heading with nothing under it before the next heading (its dates have moved) goes too.
    const kept = rest.filter((l, i) => {
      if (!/^##\s+/.test(l)) return true;
      const next = rest.slice(i + 1).find((x) => x);
      return next !== undefined && !/^##\s+/.test(next);
    });
    return { dates, rest: kept.join('\n').trim() };
  }
  // Days from today to a date (negative once past), by the calendar day.
  // Days from today to a date. "Today" is the day in Nepal (where the team works), whatever clock the server or the computer has:
  // a deadline of today says 0 days left at 1 am in Kathmandu, not 1.
  function daysLeft(date, now = new Date()) {
    let today;
    try {
      const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now).split('-').map(Number);
      today = Date.UTC(y, m - 1, d);
    } catch (e) { today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()); }
    return Math.round((date.getTime() - today) / 86400000);
  }
  // A partner's deadline line that is about applying (not "Deposit payment received 9 Dec" or a CAS or enrolment date): only these
  // say "Apply by". A line with just a date counts.
  const OTHER_DATE = /deposit|payment|\bfees?\b|\bcas\b|enrol|induction|arriv|orientation|\bvisa\b|starts?\b|begins?/i;
  const isApplyLine = (line) => /appl|deadline/i.test(String(line)) || !OTHER_DATE.test(String(line));
  // The first application deadline still to come among a partner's lines: { date, days, when }, or null when every one has passed.
  function nextApplyBy(lines, now = new Date()) {
    for (const line of lines || []) {
      if (!isApplyLine(line)) continue;
      const d = parseDate(line);
      if (!d) continue;
      const days = daysLeft(d.date, now);
      if (days >= 0) return { date: d.date, days, when: d.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(/\bSept\b/, 'Sep') };
    }
    return null;
  }

  // ---- courses ----
  // A course list as it is typed: "## Group" headings and one course per line (bullets or not).
  function parseCourseText(text) {
    const out = []; let group = '';
    lines(text).forEach((l) => {
      if (!l || POINTER.test(l)) return;
      const h = /^##\s+(.*)$/.exec(l);
      if (h) { group = h[1].trim(); return; }
      const name = l.replace(/^[-*•]\s+/, '').trim();
      if (name && !/:$/.test(name)) out.push({ course: name, group });
    });
    return out;
  }
  // A heading such as "Undergraduate - London" or "IY1/3 years courses" as its level, for grouping (levels.js, one vocabulary).
  const levelGroup = (group) => L().groupOf(group);

  // ---- the page ----
  const STARTER_STEPS = ['Application submitted', 'Offer letter received', 'Pre-CAS interview', 'Tuition deposit paid', 'CAS issued', 'Visa application'];
  const COLUMNS = [['academic', 'Entry requirements'], ['english', 'English'], ['tuition', 'Tuition fee'], ['scholarship', 'Scholarship'], ['deposit', 'Deposit']];

  // Lines about where a figure came from or that it was checked ("Checked on the official website on ...", "Source: ...", "(here
  // 2.5+)") are for whoever typed the page, not for the team reading it.
  const SOURCE_NOTE = /^(?:[-*•]\s+)?(?:checked on\b|sources?\s*:|taken from\b|to confirm with\b|this page keeps\b|added on\b)|\(here\b|not checked against/i;
  const noSources = (text) => lines(text).filter((l) => !SOURCE_NOTE.test(l)).join('\n');
  const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  // An intake's "apply by" as it is written: a date ("4 December 2026"), "Application deadline: 4 December 2026", "Closed", or a date
  // of something else ("Standard CAS request by 17 Dec 2026", then listed with the other dates, not as "Apply by").
  function applyByOf(text, intakeName) {
    const t = String(text || '').trim();
    if (!t) return null;
    if (/^closed\b/i.test(t)) return { closed: true, when: 'Closed', note: tidyTerms(t.replace(/^closed[\s:.,-]*/i, '')) };
    const d = parseDate(t, intakeName);
    if (!d) return { when: tidyTerms(t), date: null };
    const before = t.slice(0, t.indexOf(d.raw || d.text)).replace(/[\s:,-]+$/, '').trim();
    const after = t.slice(t.indexOf(d.raw || d.text) + (d.raw || d.text).length).replace(/^[\s:,.-]+/, '').replace(/^\((.*)\)\.?$/, '$1').trim();
    if (before && !/apply|application|deadline/i.test(before)) return { other: { label: tidyTerms(before.replace(/\s+(?:by|on)$/i, '')), when: d.text, date: d.date } };
    return { when: d.text, date: d.date, note: tidyTerms(after) };
  }

  function present(u, { now = new Date() } = {}) {
    const intakes = u.intakes || [];
    // Deadlines: each intake's "apply by", its key dates, and the dates found in its notes and requirements (and, with one intake, the
    // page's notes), each date once, soonest first.
    let pageNotes = noSources(u.notes);
    const deadlines = intakes.map((i) => {
      const fromNotes = splitDates(noSources(i.notes), i.name);
      const fromReq = splitDates(noSources(i.requirements), i.name);
      const listed = lines(i.deadlines).filter(Boolean).flatMap((l) => { const ds = datesOf(l, i.name); return ds.length ? ds : [{ label: tidyTerms(l.replace(/^[\s•*-]+/, '')), when: '', date: null }]; });
      let all = [...listed, ...fromNotes.dates, ...fromReq.dates];
      if (intakes.length === 1) { const p = splitDates(pageNotes, i.name); all = [...all, ...p.dates]; pageNotes = p.rest; }
      let main = applyByOf(i.deadline, i.name);
      if (main && main.other) { all.push(main.other); main = null; }
      // The same thing on the same day for several levels ("IY1, standard CAS request" and "Postgraduate, standard CAS request" on
      // 17 Dec) is one line ("Standard CAS request"); the same date said twice is shown once.
      const what = (d) => norm(d.label.includes(', ') ? d.label.slice(d.label.lastIndexOf(', ') + 2) : d.label).replace(/\b(deadline|date|course|the|for|intake|by)\b|\s/g, '');
      const groups = new Map();
      all.filter((d) => d && (d.label || d.when) && !(/^(open|opens|applications? open|open for)/i.test(d.label) && !d.date)).forEach((d) => {
        const k = d.date ? `${d.date.toISOString().slice(0, 10)}|${what(d)}` : norm(d.label);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(d);
      });
      const dates = [...groups.values()].map((g) => {
        if (g.length === 1) return g[0];
        const plain = g[0].label.includes(', ') ? g[0].label.slice(g[0].label.lastIndexOf(', ') + 2) : g[0].label;
        return { ...g[0], label: plain.charAt(0).toUpperCase() + plain.slice(1) };
      }).sort((a, b) => (a.date && b.date ? a.date - b.date : a.date ? -1 : b.date ? 1 : 0));
      // With no "apply by" written, the first application deadline among the dates is the one.
      if (!main) { const first = dates.find((d) => /application|apply/i.test(d.label) && d.date); if (first) main = { when: first.when, date: first.date }; }
      const rest = dates.filter((d) => !(main && main.date && d.date && d.date.getTime() === main.date.getTime() && /application|apply|deadline/i.test(d.label)));
      return {
        id: i.id, name: i.name,
        applyBy: main ? { when: main.when, days: main.date ? daysLeft(main.date, now) : null, closed: Boolean(main.closed), note: main.note || '' } : null,
        dates: rest.map((d) => ({ label: d.label, when: d.when, days: d.date ? daysLeft(d.date, now) : null })),
        notes: compact(fromNotes.rest.split('\n').filter((l) => !/^(?:[-*•]\s+)?closed\b/i.test(l)).join('\n')),
        requirements: compact(dropPointers(fromReq.rest)),
        edited: i.editedAt ? { by: i.editedBy || '', at: i.editedAt } : null,
      };
    });

    // The table: one row per level, a column only when some level has it.
    const programs = (u.programs || []).map((p) => {
      const row = { name: tidyTerms(p.name).replace(/\s*\(pathway\)\s*$/i, ''), duration: p.duration || '' };
      COLUMNS.forEach(([k]) => { row[k] = compact(p[k]); });
      return row;
    });
    const columns = COLUMNS.filter(([k]) => programs.some((p) => has(p[k])));
    const inTable = norm(programs.map((p) => COLUMNS.map(([k]) => p[k]).join(' ')).join(' '));

    // English lines written in the notes ("English Waiver: ...") belong with the English, not the notes.
    const englishNotes = []; const otherNotes = [];
    lines(pageNotes).forEach((l) => { if (/^(?:[-*•]\s+)?english\b/i.test(l)) englishNotes.push(l); else otherNotes.push(l); });
    pageNotes = otherNotes.join('\n');

    // What the table does not already say: a line the table holds word for word is not said again.
    // "Undergraduate: possible" under "English Waiver" says less than the table's English column, which gives the Waiver rules.
    const waiverInTable = /waiver/.test(inTable);
    const notInTable = (t) => lines(t).filter((l) => !(programs.length && l && !/^##\s/.test(l) && (inTable.includes(norm(l.replace(/^[-*•]\s+/, ''))) || (waiverInTable && /^(?:[-*•]\s+)?[\w\s'-]{2,40}:\s*(possible|accepted|available|yes)\.?$/i.test(l))))).join('\n');
    const more = [
      ['Entry requirements', compact(notInTable(dropPointers(noSources(u.entryRequirements))))],
      ['English', compact(notInTable([dropPointers(noSources(u.languageTests)), ...englishNotes].join('\n')))],
    ].map(([k, t]) => [k, lines(t).filter((l, i, arr) => !(/^##\s/.test(l) && (!arr[i + 1] || /^##\s/.test(arr[i + 1])))).join('\n')]).filter(([, t]) => has(t));

    // Courses: the page's list and every intake's, once each, with the intakes it runs in when they differ.
    const byKey = new Map();
    // On a pathway college's page every course is filed under the programme the student starts on (the owner, 4 Dec 2026, answer 29):
    // a Bachelor under "Foundation or Year One" (or the IFP or IY1 its heading names), a Master under the Pre-Masters.
    const college = L().isPathwayCollege(u);
    const groupFor = (c) => { const g = levelGroup(c.group); return college ? L().pathwayLevel(g, c.course) : g; };
    // At a pathway college the same degree can be reached through the IY1 in January and through the IFP or IY1 in September: one line
    // for each programme (a course is kept once per programme, not once per name).
    const addCourses = (text, intake) => parseCourseText(text).forEach((c) => {
      const group = groupFor(c);
      const k = college ? `${group}|${c.course.toLowerCase()}` : c.course.toLowerCase();
      if (!byKey.has(k)) byKey.set(k, { course: c.course, group, intakes: new Set() });
      if (intake) byKey.get(k).intakes.add(intake);
    });
    addCourses(u.courses, '');
    const listed = intakes.filter((i) => parseCourseText(i.courses).length);
    listed.forEach((i) => addCourses(i.courses, i.name));
    const general = parseCourseText(u.courses).length > 0;
    const showIntakes = listed.length > 1 || (general && listed.length === 1);
    // `listedIn`: the intakes a course is listed under, always (a pathway college's page reads its intakes by it, version 1.6, D1).
    let courses = [...byKey.values()].map((c) => ({ course: c.course, group: c.group, intakes: showIntakes ? [...c.intakes] : [], ...(college ? { listedIn: [...c.intakes] } : {}) }));
    // The campus written after every course ("MBA (London)") when it is the same for all of them is said once, by the city.
    const campusOf = (c) => (/\(([^()]+)\)\s*$/.exec(c.course) || [])[1] || '';
    const campus = courses.length > 1 ? campusOf(courses[0]) : '';
    if (campus && !/\d|ielts|level|top|hons|mba|msc|ma\b/i.test(campus) && courses.every((c) => campusOf(c) === campus)) {
      courses = courses.map((c) => ({ ...c, course: c.course.replace(/\s*\([^()]+\)\s*$/, ''), full: c.course }));
    }
    const order = ['Foundation', ...L().LIST_ORDER];
    const groups = [...new Set(courses.map((c) => c.group))].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));

    // The overview and location without lines that repeat another section: "Intake: January 2027" (the deadlines), "Levels: ..."
    // and "Tuition: ..." (the table), "Campuses: London." (the city or the location).
    const location = compact(noSources(lines(u.location).filter((l) => norm(l) !== norm(u.city)).join('\n'))
      .split('\n').filter((l) => !/^(?:[-*•]\s+)?campus(?:es)?\s*:\s*/i.test(l) || norm(l.replace(/^.*?:/, '')) !== norm(u.city)).join('\n'));
    const said = norm([u.city, location, ...intakes.map((i) => i.name), ...programs.map((p) => p.name)].join(' '));
    const tableSays = programs.length > 0 || more.length > 0;
    const repeats = (l) => {
      const m = /^(intakes?|levels?|campus(?:es)?|locations?(?: and campuses)?|city|entry|english|gap|study gap|tuition|fees?|scholarships?|deposit)\s*:\s*(.*)$/i.exec(l.replace(/^[-*•]\s+/, ''));
      if (!m) return false;
      if (/^(intakes?)$/i.test(m[1])) return /closed/i.test(m[2]) || norm(m[2]).split(' ').filter((w) => w && !/^(and|entry|undergraduate|postgraduate)$/.test(w)).every((w) => said.includes(w));
      if (/^(entry|english|gap|study gap|tuition|fees?|scholarships?|deposit|levels?)$/i.test(m[1])) return tableSays;
      return norm(m[2]).split(' ').filter((w) => w && w !== 'and').every((w) => said.includes(w));
    };
    const overview = compact(noSources(lines(u.overview).filter((l) => !repeats(l)).join('\n')));
    // The steps without the dates (they are at the top); the empty starting steps are not shown.
    const process = (u.process || []).filter((st) => has(st.title)).map((st) => ({ title: tidyTerms(st.title), detail: compact(splitDates(noSources(st.detail), intakes[0] ? intakes[0].name : '').rest) }));
    const starterOnly = process.every((st, i) => !has(st.detail) && st.title === STARTER_STEPS[i]) || process.every((st) => !has(st.detail) && STARTER_STEPS.includes(st.title));

    // Nothing said twice across sections (the owner, 17 Nov 2026): in the order the page shows them, a line that says what an earlier
    // one already said (the same figures about the same thing: "Early bird discount: £500" and "£500 early bird discount") is left out,
    // and a heading left with nothing under it goes too.
    const seen = [];
    const fingerprint = (line, heading) => {
      const t = `${heading} ${line}`.toLowerCase();
      return { line: norm(line), nums: (t.replace(/(\d),(\d)/g, '$1$2').match(/\d+(?:\.\d+)?/g) || []).sort().join(' '), words: new Set((t.match(/[a-z]{5,}/g) || []).filter((w) => !/^(about|after|their|there|which|would|these|those|every|other|where|while)$/.test(w))) };
    };
    // The same line, or the same figures about the same thing, or figures already all said in one line with two of its words
    // ("IELTS Waiver: B or 75% in Grade 12" inside the table's "IELTS 6.0/5.5 or PTE 56/51. IELTS Waiver: B or 75% in Grade 12.").
    const within = (f, x) => { if (!f.nums) return false; const xs = x.nums.split(' '); return f.nums.split(' ').every((n) => xs.includes(n)) && [...f.words].filter((w) => x.words.has(w)).length >= Math.min(2, f.words.size); };
    const said2 = (f) => seen.some((x) => (f.line && x.line === f.line) || (f.nums && x.nums === f.nums && [...f.words].some((w) => x.words.has(w))) || within(f, x));
    const once = (text) => {
      let heading = '';
      const out = lines(text).filter((l) => {
        const h = /^##\s+(.*)$/.exec(l);
        if (h) { heading = h[1]; return true; }
        if (!l) return false;
        const f = fingerprint(l.replace(/^[-*•]\s+/, ''), heading);
        if (said2(f)) return false;
        seen.push(f);
        return true;
      });
      return out.filter((l, i) => !(/^##\s/.test(l) && (!out[i + 1] || /^##\s/.test(out[i + 1])))).join('\n');
    };
    programs.forEach((p) => COLUMNS.forEach(([k]) => lines(p[k]).forEach((l) => l && seen.push(fingerprint(l.replace(/^[-*•]\s+/, ''), p.name)))));
    const moreOnce = more.map(([k, t]) => [k, once(t)]).filter(([, t]) => has(t));
    deadlines.forEach((d) => { d.requirements = once(d.requirements); d.notes = once(d.notes); });
    const overviewOnce = once(overview);
    const processOnce = (starterOnly ? [] : process).map((st) => ({ ...st, detail: once(st.detail) }));
    const interviewOnce = once(compact(noSources(u.interview)));
    const locationOnce = once(location);
    const notesOnce = once(compact(pageNotes));

    return {
      name: u.name, city: u.city || '', website: u.website || '',
      deadlines: deadlines.filter((d) => d.applyBy || d.dates.length || d.requirements || d.notes),
      intakeNames: intakes.map((i) => i.name),
      programs, columns, more: moreOnce, courses, groups, overview: overviewOnce, location: locationOnce,
      process: processOnce, interview: interviewOnce, notes: notesOnce,
      updatedAt: u.updatedAt || '',
    };
  }

  // ---- a university's courses and requirements of the intake worked on, in one shape (the owner, 20 Nov 2026) ----
  // The page, Assign task (university, intake, level, location, course) and the server all read a university the same way: the
  // partner's profile for that intake, or, for a direct route (`own`), the page's own figures, with each course's level and campus.
  // The levels in the owner's order (20 Nov 2026): foundation, year one, undergraduate, postgraduate, pre-masters (and pre-masters with
  // masters), extended masters (and enhanced extended masters, a category of its own), masters by research, PhD.
  const LEVEL_ORDER = L().ORDER;
  // A course's level from its name (and the partner's level name, `hint`): levels.js, one reading for every page and the server.
  const levelOf = (name, hint = '') => L().levelOf(name, hint);
  // The student card's study levels (Foundation, Postgraduate, ...) as the levels above, and the short names of the long ones, written
  // once for Universities, a university's page and the course search (version 1.6, fix round 1: they were written twice).
  // Version 1.6, D1: from levels.js ("Foundation or Year One", a pathway college's progression degree, is found under both).
  const CARD_LEVELS = L().CARD_LEVELS;
  const SHORT_LEVEL = L().SHORT;
  // A course's details written plainly, the same on every page and in Share (version 1.6, fix round 1: one place, not three):
  //   courseYears("36 months") -> "3 years", "42 months" -> "3 years 6 months"
  //   cleanCourseName("BSc Nursing (NN41)") -> "BSc Nursing" (the partner's code at the end left out)
  //   plainMoney("Gross Fee £16,020") -> "£16,020" (the first line only, without "Gross fee", "Scholarship of" or a slash and dash at the end)
  //   plainMoney("- Scholarship session: £4,000") -> "Scholarship session: £4,000" (a list dash before it left out, and the word
  //   "Scholarship" kept when it names something, not the amount; fix round 2)
  const courseYears = (d) => {
    const m = /^(\d+)\s*months?$/i.exec(String(d || '').trim());
    if (!m || +m[1] < 12) return String(d || '');
    const y = Math.floor(+m[1] / 12); const r = +m[1] % 12;
    return `${y} year${y === 1 ? '' : 's'}${r ? ` ${r} month${r === 1 ? '' : 's'}` : ''}`;
  };
  const cleanCourseName = (n) => String(n || '').replace(/\s*\((?:CID)?[A-Z]{1,4}\d{1,4}[A-Z]{0,2}\)/g, '').replace(/\s{2,}/g, ' ').trim();
  // Version 1.6, fix round 1: pounds written the toolkit's and the partners' other ways are read as pounds, and written one way:
  //   "Starts from 15500* GBP" -> "From £15,500" (the star's condition is in the whole text, shown when the pointer rests on it)
  //   "All IY1 courses: 1,500 GBP" -> "All IY1 courses: £1,500"; "GBP 4,000" -> "£4,000"; "17,520 - 21,430 GBP" -> "£17,520 to £21,430"
  //   "Fee Range From: 17950 £22,450" -> "£17,950 to £22,450"; "Fee Ranges From £16,620" then "To £19,500" -> "£16,620 to £19,500"
  const NUM = '(\\d[\\d,]*(?:\\.\\d+)?)';
  const comma = (n) => { const x = Number(String(n).replace(/,/g, '')); return Number.isFinite(x) ? x.toLocaleString('en-GB', { maximumFractionDigits: 2 }) : String(n); };
  const RANGE_GBP = new RegExp(`${NUM}\\*?\\s*(?:-|to)\\s*${NUM}\\*?\\s*GBP\\b`, 'gi');
  const GBP_BEFORE = new RegExp(`\\bGBP\\s*${NUM}\\*?`, 'gi');
  const GBP_AFTER = new RegExp(`${NUM}\\*?\\s*GBP\\b`, 'gi');
  const pounds = (t) => String(t || '')
    .replace(RANGE_GBP, (m, a, b) => `£${comma(a)} to £${comma(b)}`)
    .replace(GBP_BEFORE, (m, a) => `£${comma(a)}`)
    .replace(GBP_AFTER, (m, a) => `£${comma(a)}`)
    .replace(/£\s?(\d{4,}(?:\.\d+)?)\*?(?![\d,])/g, (m, a) => `£${comma(a)}`)
    .replace(/\bfrom:?\s*(\d[\d,]{3,})\*?\s+(?:to:?\s*)?£\s?(\d[\d,]*)/gi, (m, a, b) => `from £${comma(a)} to £${b}`);
  // The amount of a scholarship line, short ("£3,000", "Up to £2,000", "20%"), else '' (fix round 2 of the review of task D: the first
  // pound of the line was taken, which on the toolkit's lines is often the fee left to pay, not the scholarship). The amount tied to a
  // scholarship word is taken first ("3,000 discount", "Scholarship: 1000", "£500 off"), then "2000 GBP for UG", then a lone pound
  // amount. What the line says the student pays after it ("Fees after schl: 13000", "Net Tuition Fee after scholarship: £14,000") is
  // never the scholarship and is left out. "Up to" before the amount is kept.
  const NET_FEE = /\(?\s*(?:net\s+tuition(?:\s+fees?)?|(?:tuition\s+)?fe+s*\s+after|after\s+sch(?:l|olarships?)\b)[^)\n]*\)?/gi;
  const AMT = '(\\d{1,3}(?:,\\d{3})+|\\d{3,6})(?:\\.\\d+)?';
  const UPTO = '(up\\s*to:?\\s*)?';
  const SCH_WORD = '(?:discount|scholarships?|bursary|off|reduction|waiver)';
  const SCH_AFTER = new RegExp(`${UPTO}£?\\s?${AMT}\\*?\\s*${SCH_WORD}\\b`, 'i');
  const SCH_BEFORE = new RegExp(`\\b(?:discount|scholarships?|bursary|reduction)\\s*(?:of|:|-)?\\s*${UPTO}£?\\s?${AMT}(?![\\d,]|\\s*%)`, 'i');
  const SCH_FOR = new RegExp(`${UPTO}£\\s?${AMT}\\*?\\s+(?:for|per|on|towards)\\b`, 'i');
  const SCH_POUND = new RegExp(`${UPTO}£\\s?${AMT}`, 'i');
  const SCH_PCT = /(up\s*to:?\s*)?\b(\d{1,2}(?:\.\d+)?)\s*%\s*(?:discount|scholarships?|off|reduction)?/i;
  function scholarshipAmount(v) {
    const t = pounds(String(v || '').replace(NET_FEE, ' '));
    const write = (m) => (m ? `${m[1] ? 'Up to ' : ''}£${comma(m[2])}` : '');
    const pick = (re) => { const m = re.exec(t); return m && Number(m[2].replace(/,/g, '')) >= 100 ? m : null; };
    const pct = SCH_PCT.exec(t);
    return write(pick(SCH_AFTER) || pick(SCH_BEFORE) || pick(SCH_FOR) || pick(SCH_POUND)) || (pct && /%\s*(?:discount|scholarships?|off|reduction)|scholarships?|discount/i.test(t) ? `${pct[1] ? 'Up to ' : ''}${pct[2]}%` : '');
  }
  function plainMoney(v) {
    const lines = String(v || '').split('\n').map((x) => x.trim().replace(/^[-*\u2022](?:\s+|$)/, '').trim()).filter(Boolean);
    // A pathway college's degree reached through the IFP or the IY1 (levelCard's "IFP: ..." and "IY1: ..." lines): each route's amount,
    // short, so neither is lost on the page, in Share or on the student's card ("IFP £2,000 · IY1 £1,500"; fix round 1). The amount is
    // the scholarship's own (scholarshipAmount, fix round 2): a route whose lines give none is written in full ("IY1: Net Tuition Fee
    // after scholarship: £14,950"), shortened on the row with the whole on hover, so no other figure is ever shown as the scholarship.
    if (lines.length > 1 && lines.every((x) => /^(IFP|IY1):\s/.test(x))) {
      const routes = [];
      lines.forEach((x) => { const [, k, rest] = /^(IFP|IY1):\s*(.*)$/.exec(x); let r = routes.find((y) => y.k === k); if (!r) { r = { k, lines: [] }; routes.push(r); } r.lines.push(rest); });
      const amounts = routes.map(({ lines: own }) => own.map(scholarshipAmount).find(Boolean) || '');
      // The same amount on both routes is written once ("Up to £2,000"): nothing is lost, and the row stays short.
      if (amounts.every(Boolean) && new Set(amounts).size === 1) return amounts[0];
      return routes.map(({ k, lines: own }, i) => (amounts[i] ? `${k} ${amounts[i]}` : `${k}: ${plainMoney(own[0])}`)).join(' · ');
    }
    let first = lines[0] || '';
    // A range written over two lines ("From £16,620", then "To £19,500") is one figure.
    if (/\bfrom:?\s*(£\s?)?[\d,]+\s*$/i.test(pounds(first)) && /^to:?\s*(£|\d)/i.test(lines[1] || '')) first = `${first} to ${lines[1].replace(/^to:?\s*/i, '')}`;
    return pounds(first).replace(/\/-/g, '').replace(/\bupto\b/gi, 'Up to').replace(/^gross fee:?\s*/i, '').replace(/^scholarships?\s*(?:(?:of\b|:|-)\s*|(?=[£$€\d]|up to\b))/i, '')
      .replace(/^fee ranges?\s*(?:from:?\s*)?(?=£)/i, '').replace(/^fee ranges?\s+from:?\s*/i, '').replace(/^starts?\s+from\b/i, 'From').replace(/^from\s+(£[\d,.]+ to £)/i, '$1')
      .replace(/\s{2,}/g, ' ').trim();
  }
  // The general card of a level (its fee, scholarship and requirements) for a course of that level, the same on a university's page,
  // in its course search rows, in Share and in a shortlisted course (version 1.6, fix round 2: each read it its own way, so the same
  // course could show a scholarship in one place and none in another). By the level's own name, else by what its name says.
  function levelCard(levels, level) {
    const list = Array.isArray(levels) ? levels : [];
    const want = String(level || '').trim();
    if (!want) return null;
    // A pathway college's degree whose route is not given (IFP or IY1, version 1.6, D1): the fee of either route (one starting fee) and
    // each route's scholarship, named.
    if (want === L().EITHER) {
      const a = levelCard(list, L().IFP); const b = levelCard(list, L().IY1);
      if (!a && !b) return null;
      if (!a || !b) return a || b;
      const named = (k, x) => (String(x[k] || '').trim() ? String(x[k]).split('\n').map((line) => (line.trim() ? `${x === a ? 'IFP' : 'IY1'}: ${line.replace(/^[-*•]\s+/, '')}` : '')).filter(Boolean).join('\n') : '');
      return { level: L().EITHER, academic: '', english: '', tuition: a.tuition || b.tuition || '', scholarship: [named('scholarship', a), named('scholarship', b)].filter(Boolean).join('\n'), extra: '' };
    }
    return list.find((l) => l.level === want) || list.find((l) => (levelOf(l.level) || '') === want)
      || list.find((l) => levelOf(l.level) && levelOf(l.level) === levelOf(want)) || routeCard(list, want);
  }
  // A pathway route's card where the page has none under the route's own name (11 Dec 2026, the coverage measure: 478 courses of
  // pathway colleges' own pages showed no fee and no entry requirement although the page gives them). Bradford's college writes its
  // Year Zero and Year One under "Undergraduate" ("Grade 12th 50% overall (IYZ)", "Pathway: £15,955 - £16,475"), Dundee's under
  // "Undergraduate - International Year Zero/One", Edinburgh Napier's as "International Stage 1/2". Only a card that names the route
  // itself (its short name or its words) is taken, and only of the same family (a foundation or year one route from an undergraduate
  // card, a pre-master's route from a postgraduate one): nothing is guessed for a page that does not say it.
  const ROUTE_WORDS = {
    'International Foundation Year': /\b(?:iyz|iy0|ifp|ify|is1)\b|year zero|foundation|international stage 1\b/i,
    'International Year One': /\b(?:iy1|is2)\b|year one|zero\s*\/\s*one|international stage 2\b/i,
    'Pre-Masters': /\b(?:iim|pre-?masters?)\b|incorporated master|pre-?master/i,
  };
  function routeCard(list, want) {
    const words = ROUTE_WORDS[want];
    if (!words) return null;
    const family = want === 'Pre-Masters' ? ['Pre-Masters', 'Postgraduate'] : ['International Foundation Year', 'International Year One', 'Foundation or Year One', 'Undergraduate'];
    const text = (l) => [l.level, l.academic, l.english, l.tuition, l.scholarship, l.extra].map((x) => String(x || '')).join('\n');
    return list.find((l) => family.includes(levelOf(l.level) || '') && words.test(String(l.level || '')))
      || list.find((l) => family.includes(levelOf(l.level) || '') && words.test(text(l))) || null;
  }
  // A direct route's "apply by" for an intake, from its own page's dates (present(u).deadlines), the same on its page, in its rows and
  // in Share (version 1.6, fix round 2: Share read a partner's dates, which a direct route has none of, and said "Not given").
  //   open:   the first date of the season chosen still to come ({ when, days }, months written short), else null
  //   any:    some date is written for that season (so "Closed" can be said when none is still open)
  //   closed: the season has dates and every one has passed
  // With no season chosen the automatic window's intakes are read, and any intake's date stands in when none of them has one.
  const shortMonths = (t) => String(t || '').replace(/\b(January|February|March|April|June|July|August|September|October|November|December)\b/g, (m) => m.slice(0, 3));
  function ownApplyBy(view, season = null) {
    const w = season || focus();
    const all = ((view && view.deadlines) || []).filter((d) => d && d.applyBy);
    const mine = all.filter((d) => w.test(d.name));
    const first = mine[0] || (season ? null : all[0]) || null;
    const stillOpen = (d) => !d.applyBy.closed && (d.applyBy.days === null || d.applyBy.days >= 0);
    const open = first && !first.applyBy.closed && typeof first.applyBy.days === 'number' && first.applyBy.days >= 0 ? first : mine.find(stillOpen) || null;
    return {
      open: open ? { when: shortMonths(open.applyBy.when), days: open.applyBy.days, intake: open.name } : null,
      any: season ? mine.length > 0 : all.length > 0,
      closed: mine.length > 0 && !open,
    };
  }
  // The intake a course search row's Share and Shortlist carry (version 1.6, fix round 2): the course's own first start month, else the
  // university's start months of the intake chosen ("January and February 2027"), else the intake chosen itself. Never empty while an
  // intake is chosen, so Share and the student's card read that intake's course, fee and dates, not the automatic window's.
  function rowIntake(courseIntakes, uniIntakes, season = null) {
    const own = (courseIntakes || []).find((x) => String(x || '').trim());
    if (own) return own;
    const starts = (uniIntakes || []).filter((x) => String(x || '').trim() && (!season || season.test(x)));
    if (season) return starts.length ? intakeLabel(starts) : season.label;
    return starts.length === 1 ? starts[0] : '';
  }
  // The season of a course's intake ("May 2027", "January and February 2027") among the seasons read, else null: Share and the
  // shortlisted course read the course of that intake, not the automatic window's (version 1.6, fix round 1).
  const seasonOf = (intake) => (String(intake || '').trim() ? Window().readParts().find((p) => p.test(intake)) || null : null);
  // The intake Universities works on (intake-window.js): January (Jan to Mar starts), April/May (Apr to Aug) or September (Sep to Dec; 7 Dec 2026),
  // whichever comes next; it was fixed to January, February and March 2027 before (the owner, 20 Nov 2026, and 28 Nov 2026).
  const Window = () => (typeof module === 'object' && module.exports ? require('./intake-window') : self.IntakeWindow);
  const focus = () => Window().of();
  const sortIntakes = (list, w = focus()) => [...new Set(list.map((x) => String(x).trim()).filter(Boolean))].sort((a, b) => w.indexOf(a) - w.indexOf(b));
  // "January and February 2027" from the courses' intakes.
  function intakeLabel(starts) {
    return Window().label(starts);
  }
  // Version 1.1 (the owner, 29 Nov 2026): "once the CAS deadline is reached the intake has been closed". The CAS dates of a partner's
  // page ("Latest CAS issuance - priority visa service - Thursday 7 January 2027"; not the Pre-CAS interview) belong to the first season
  // of the window, unless the line is headed by an intake of another season. When the last of them has passed, that season is closed
  // for this university: { season, when }, else null. A page with no CAS date written closes by the calendar (intake-window.js).
  const HEAD = /^([A-Za-z]+\.?\s+\d{4})\s*:/;
  const fmtDay = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(/\bSept\b/, 'Sep');
  // The lines of a partner page that belong to one season: those headed by a month of it ("May 2027: Apply by ..."); a line with no
  // heading belongs to the first season read (the page as it was before more seasons were kept).
  const linesOfSeason = (lines, part, isFirst) => (lines || []).filter((l) => { const h = HEAD.exec(String(l).trim()); return h ? part.startsWith(h[1]) : isFirst; });
  // Whether a season is closed for a university (the owner, 29 Nov and 2 Dec 2026): its last CAS date has passed, or it has application
  // dates and every one has passed. { by: 'CAS' | 'application', when } or null. A season with no date written is not closed.
  function seasonClosedBy(lines, now = new Date()) {
    let lastCas = null; let lastApply = null; let anyApply = false; let openApply = false;
    (lines || []).forEach((line) => {
      const l = String(line || '');
      const head = HEAD.exec(l.trim());
      const body = head ? l.trim().slice(head[0].length) : l;
      if (/\bcas\b/i.test(l)) {
        if (/pre[- ]?cas/i.test(l)) return;
        const d = parseDate(body);
        if (d && (!lastCas || d.date > lastCas.date)) lastCas = d;
        return;
      }
      if (!isApplyLine(l)) return;
      const d = parseDate(body);
      if (!d) return;
      anyApply = true;
      if (daysLeft(d.date, now) >= 0) openApply = true;
      if (!lastApply || d.date > lastApply.date) lastApply = d;
    });
    if (lastCas && daysLeft(lastCas.date, now) < 0) return { by: 'CAS', when: fmtDay(lastCas.date) };
    if (anyApply && !openApply && !(lastCas && daysLeft(lastCas.date, now) >= 0)) return { by: 'application', when: fmtDay(lastApply.date) };
    return null;
  }
  // The season a partner's page shows (the owner, 2 Dec 2026): the first of the seasons read whose application deadline has not
  // passed. While January is open, April/May and September are not mentioned; once January has closed the page moves on to the next
  // season, if that season is on the page (its courses or dates). { part, lines, closed, shut } (closed: every season is closed).
  //
  // Version 1.6 (the owner, 4 Dec 2026, answer 26): Universities asks which intake the person is looking for. With a season chosen
  // (`chosen`, a season of intake-window.js) the page shows that season only, its dates and whether it is closed, and never moves on.
  function liveSeason(u, now = new Date(), chosen = null) {
    const P = u && u.profile;
    if (!P || P.own) return null;
    const parts = Window().readParts(now);
    if (chosen) {
      const k = parts.findIndex((p) => p.code === chosen.code);
      const lines = linesOfSeason(P.deadlines, chosen, k === 0);
      return { part: chosen, lines, index: Math.max(0, k), chosen: true, shut: seasonClosedBy(lines, now), before: null };
    }
    const seasons = parts.map((part, k) => ({ part, lines: linesOfSeason(P.deadlines, part, k === 0) }));
    const here = (s) => s.lines.length > 0 || (P.courses || []).some((c) => s.part.test(c.start));
    let pick = 0;
    for (let k = 0; k < seasons.length; k += 1) {
      const shut = seasonClosedBy(seasons[k].lines, now);
      if (!shut) { pick = k; break; }
      if (k === seasons.length - 1 || !here(seasons[k + 1])) { pick = k; break; }
      pick = k + 1;
    }
    const s = seasons[pick];
    const before = pick > 0 ? seasons[pick - 1] : null;
    return { part: s.part, lines: s.lines, index: pick, shut: seasonClosedBy(s.lines, now), before: before ? { part: before.part, shut: seasonClosedBy(before.lines, now) } : null };
  }
  // The dates a partner's page shows now: those of the season shown.
  function liveDeadlines(u, now = new Date(), chosen = null) {
    const s = liveSeason(u, now, chosen);
    return s ? s.lines : ((u && u.profile && u.profile.deadlines) || []);
  }
  function casClosedOf(u, now = new Date(), chosen = null) {
    const s = liveSeason(u, now, chosen);
    if (!s) return null;
    // The season shown has closed, or the one before it did (the page moved on to the next season).
    const c = s.shut ? { part: s.part, shut: s.shut } : (s.before && s.before.shut ? s.before : null);
    return c ? { season: c.part.label, when: c.shut.when, by: c.shut.by } : null;
  }
  // A course's own apply-by date for the intake shown (night review 5, 7 Dec 2026). A partner keeps one date per course, the one of the
  // first of its intakes it lists, so a course that starts in January and September can carry September's date ("31 Aug 2027") on the
  // January page, open for 266 days when January had closed; or January's on the September page, "closed". A date more than 10 months
  // before the course's first start of that intake, or more than 40 days after its last, is not that intake's: the row then shows the
  // intake's own date, as a course with no date does. The stored course is not changed.
  function deadlineFor(c, parts) {
    const due = c && c.deadline ? parseDate(c.deadline) : null;
    if (!due || !String(c.start || '').trim()) return (c && c.deadline) || '';
    const starts = String(c.start).split(/,\s*/).filter((x) => (parts || []).some((p) => p && p.test(x)))
      .map((x) => /^([a-z]+)\s+(\d{4})$/i.exec(x.trim())).filter((m) => m && MONTHS.includes(m[1].toLowerCase()))
      .map((m) => Date.UTC(+m[2], MONTHS.indexOf(m[1].toLowerCase()), 1));
    if (!starts.length) return c.deadline;
    const t = due.date.getTime();
    // 11 Dec 2026: a course that starts in January and in April showed January's date ("3 Nov 2026", closed) on the April/May page. A
    // date no later than 40 days after an earlier start of the same course is that earlier intake's: the row shows the season's own.
    const earlier = String(c.start).split(/,\s*/).map((x) => /^([a-z]+)\s+(\d{4})$/i.exec(x.trim())).filter((m) => m && MONTHS.includes(m[1].toLowerCase()))
      .map((m) => Date.UTC(+m[2], MONTHS.indexOf(m[1].toLowerCase()), 1)).filter((d) => d < Math.min(...starts));
    if (earlier.some((d) => t <= d + 40 * 86400000)) return '';
    return t < Math.min(...starts) - 305 * 86400000 || t > Math.max(...starts) + 40 * 86400000 ? '' : c.deadline;
  }
  const withSeasonDeadline = (courses, parts) => courses.map((c) => { const d = deadlineFor(c, parts); return d === (c.deadline || '') ? c : { ...c, deadline: d }; });
  // Version 1.6: `season` is the intake chosen on Universities (intake-window.js); left out, the automatic window as before.
  // A pathway college's courses filed under the programme the student starts on, each degree marked as one the student progresses to
  // (version 1.6, D1; the stored courses are not changed, only how they are read).
  const asPathway = (u, courses) => (L().isPathwayCollege(u) ? courses.map((c) => ({ ...c, level: L().pathwayLevel(c.level, c.name), ...(L().isProgramme(c.name) ? {} : { progression: true }) }))
    : courses.map((c) => { const level = L().courseLevel(c.level, c.name, false, c.duration); return level === c.level ? c : { ...c, level }; }));
  function pageData(u, season = null) {
    const P = u.profile;
    const w = season || focus();
    if (P && !P.own && season) {
      // The chosen season only (the owner, 4 Dec 2026): its courses, its dates, closed or open for it. A course with no start written
      // belongs to the first season read, as a date line with no intake before it does. Nothing of another season is shown instead.
      const live = liveSeason(u, new Date(), season);
      const first = Window().readParts()[0];
      const courses = withSeasonDeadline(asPathway(u, (P.courses || []).filter((c) => (String(c.start || '').trim() ? season.test(c.start) : season.code === first.code))), [season]);
      const starts = courses.flatMap((c) => String(c.start || '').split(/,\s*/)).filter((x) => season.test(x));
      const shut = live.shut ? { season: season.label, when: live.shut.when, by: live.shut.by } : null;
      return { intake: intakeLabel(starts) || season.label, levels: P.levels || [], courses, deadlines: live.lines, season: season.label, chosen: season.code, ...(shut ? { casClosed: shut } : {}) };
    }
    if (P && !P.own) {
      // The season whose CAS deadline has passed is closed: from 1 January (two seasons in view) its courses go and the next season's
      // stay; with one season in view the courses stay, and the page and its card say the intake is closed.
      // Version 1.3 (the owner, 2 Dec 2026): the page shows one season, the first whose application deadline has not passed (liveSeason);
      // the later ones (April/May, September) are kept on the page but not shown while the earlier one is open. A course with no
      // start written stays.
      const shut = casClosedOf(u);
      const live = liveSeason(u);
      const all = P.courses || [];
      // From 1 January to 31 March the window still holds two seasons side by side (29 Nov 2026, kept): the courses of the next season
      // stay beside the one shown while it is open; its dates are not shown until the first has closed.
      const shown = [live.part, ...(live.index === 0 && (w.parts || []).length > 1 ? [Window().readParts()[1]] : [])];
      const inSeason = all.filter((c) => !String(c.start || '').trim() || shown.some((p) => p.test(c.start)));
      const courses = withSeasonDeadline(asPathway(u, inSeason.some((c) => String(c.start || '').trim()) ? inSeason : all), shown);
      const starts = courses.flatMap((c) => String(c.start || '').split(/,\s*/)).filter((x) => live.part.test(x));
      return { intake: intakeLabel(starts) || (live.index === 0 && P.intake) || live.part.label || w.label, levels: P.levels || [], courses, deadlines: live.lines, season: live.part.label, ...(shut ? { casClosed: shut } : {}) };
    }
    // A page the team typed (own) that lists no course of the season chosen: the courses a partner gave for that season (answer 99,
    // Study Info Centre; kept on the page's profile beside its own, sic-refresh.js) are shown for that season only, read as a partner's.
    // The page's own courses always come first: a season it lists is never replaced.
    if (P && P.own && season && (P.courses || []).some((c) => season.test(c.start))) {
      const mine = pageData({ ...u, profile: { ...P, courses: [] } }, season);
      if (!mine.courses.length) return { ...pageData({ ...u, profile: { ...P, own: false } }, season), fromPartner: true };
      return mine;
    }
    const view = present(u);
    const levels = view.programs.map((p) => ({ level: p.name, academic: p.academic, english: p.english, tuition: p.tuition, scholarship: p.scholarship, extra: [p.duration && `Duration: ${p.duration}`, p.deposit && `Deposit: ${p.deposit}`].filter(Boolean).join('\n') }));
    // A course with no intake written beside it belongs to the page's intakes: kept when the page has an intake of the season worked
    // on, and shown with those intakes. A course with no campus is taught in the page's city.
    const pageIntakes = sortIntakes(view.intakeNames.filter((n) => w.test(n)), w);
    const town = String((P && P.city) || u.city || '').split(/,|\/| and /)[0].trim();
    const SPECIAL = ['International Foundation Year', 'International Year One', 'Pre-Masters', 'Extended Masters', 'Masters by Research', 'PhD'];
    // A pathway college's course belongs to the intakes it is listed under (its January list is not its September list; version 1.6,
    // D1), even when only one intake lists courses.
    const inOf = (c) => c.listedIn || c.intakes;
    let courses = view.courses.filter((c) => !/course list and fees are under|^the .* list/i.test(c.course) && !/:$/.test(c.course))
      .filter((c) => (inOf(c).length ? inOf(c).some((x) => w.test(x)) : pageIntakes.length))
      .map((c) => {
        const m = /^(.*?):\s*(£[\d,]+.*)$/.exec(c.course);
        const name = m ? m[1].trim() : c.course;
        const byName = levelOf(name);
        // The heading's level as present() read it ("Foundation or Year One" is a level of its own), else what the name says.
        const level = SPECIAL.includes(byName) ? byName : ((c.group !== 'Top-up' && L().LIST_ORDER.includes(c.group) ? c.group : levelOf(c.group)) || byName || 'Other courses');
        // "BSc ... (February 2027 intake only)": that intake only.
        const only = /\(([a-z]+ \d{4}) intake only\)/i.exec(name);
        const onlyStart = only && w.startsWith(only[1]) ? only[1].toLowerCase().replace(/^\w/, (x) => x.toUpperCase()) : '';
        const starts = onlyStart ? [onlyStart] : inOf(c).length ? sortIntakes(inOf(c).filter((x) => w.test(x)), w) : pageIntakes;
        return { name, level, start: starts.join(', '), fee: m ? m[2] : '', full: c.full || c.course, campus: town };
      });
    // (present() has already filed a pathway college's courses under its programmes; asPathway marks the progression degrees.)
    courses = asPathway(u, courses);
    return { intake: intakeLabel(courses.flatMap((c) => c.start.split(', '))) || w.label, levels, courses };
  }
  // The places a university teaches (a course's campus, else the page's city written as "London, Birmingham" or "York and London").
  function campusesOf(u, courses) {
    const fromCourses = [...new Set(courses.map((c) => String(c.campus || '').trim()).filter(Boolean))];
    if (fromCourses.length) return fromCourses;
    const city = (u.profile && u.profile.city) || u.city || '';
    return [...new Set(String(city).split(/,|\/| and /).map((x) => x.trim()).filter((x) => x && x.length < 40))];
  }

  // ---- the partners' readings compared (version 1.6, D3; the owner, answer 30: "the data of every partner portal is compared, not
  // taken from one") ----
  // A page read from partners keeps each partner's own last reading (profile.readings, written by the Thursday refresh,
  // partner-refresh.js). The page still shows the main partner's figures, with gaps filled from the others; nothing is overwritten.
  // These say where the figures come from and where the partners do not agree, so the team checks before telling a student.
  //   sources(u)              [{ partner, at, main, readable }]: the main partner first, then the others, each with its last reading's date
  //   differences(u, season)  { levels: { level: { tuition|scholarship|academic|english: [{ partner, value, at }] } }, deadline, intake }:
  //                           only where two or more partners give a value and the values differ
  const READABLE = new Set(['Real Dreams', 'Adventus', 'Study Info Centre']); // Apply Board's sign-in asks a person to prove they are not a robot
  // A page the Navitas toolkit reads (u.source.navitas) says so too, last (fix round 2 of the review of task D: a toolkit page had no
  // Sources line). It is never compared in "Partners differ": the toolkit is the college's own sheet, not a partner's portal.
  function sources(u) {
    const P = u && u.profile;
    const N = u && u.source && u.source.navitas;
    const kit = N && N.at ? [{ partner: 'Navitas toolkit', at: N.at, main: false, readable: true, toolkit: true }] : [];
    if (!P || P.own || !P.source) return kit.map((x) => ({ ...x, main: true }));
    const R = P.readings || {};
    // A partner that fills gaps without being one of the page's partners (Study Info Centre, proposed answer 99) is listed by its reading.
    const listed = [P.source, ...(P.others || [])].filter(Boolean).map((x) => x.partner);
    const extra = Object.keys(R).filter((p) => !listed.includes(p) && R[p] && R[p].at).map((p) => ({ partner: p }));
    return [...[P.source, ...(P.others || []), ...extra].filter(Boolean).map((x, k) => ({ partner: x.partner, at: (R[x.partner] && R[x.partner].at) || (k === 0 ? P.readAt || '' : ''), main: k === 0, readable: READABLE.has(x.partner) })), ...kit]
      .filter((x, k, all) => all.findIndex((y) => y.partner === x.partner) === k);
  }
  const sameText = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9£$€.%/]+/g, ' ').replace(/\.(?=\s|$)/g, '').trim();
  const sameMoney = (v) => { const t = plainMoney(v); const n = (t.match(/[\d][\d,]*(?:\.\d+)?/g) || []).map((x) => Number(x.replace(/,/g, ''))).filter((x) => x >= 100); return n.length ? n.sort((a, b) => a - b).join('-') : sameText(t); };
  function differences(u, season = null, now = new Date()) {
    const out = { levels: {}, deadline: [], intake: [] };
    const P = u && u.profile;
    if (!P || P.own || !P.readings) return out;
    const order = sources(u).filter((x) => !x.toolkit).map((x) => x.partner);
    const read = order.filter((p) => P.readings[p]).map((p) => ({ partner: p, r: P.readings[p] }));
    if (read.length < 2) return out;
    const differ = (list, key) => { const got = list.filter((x) => String(x.value || '').trim()); return new Set(got.map((x) => key(x.value))).size > 1 ? got : []; };
    const levels = [...new Set(read.flatMap(({ r }) => (r.levels || []).map((L) => L.level)))];
    levels.forEach((level) => {
      const row = {};
      [['tuition', sameMoney], ['scholarship', sameMoney], ['academic', sameText], ['english', sameText]].forEach(([k, key]) => {
        const d = differ(read.map(({ partner, r }) => ({ partner, at: r.at || '', value: ((r.levels || []).find((L) => L.level === level) || {})[k] || '' })), key);
        if (d.length) row[k] = d;
      });
      if (Object.keys(row).length) out.levels[level] = row;
    });
    const live = liveSeason(u, now, season);
    if (live) {
      out.deadline = differ(read.map(({ partner, r }) => { const n = nextApplyBy(linesOfSeason(r.deadlines, live.part, live.index === 0), now); return { partner, at: r.at || '', value: n ? n.when : '' }; }), sameText);
      out.intake = differ(read.map(({ partner, r }) => ({ partner, at: r.at || '', value: intakeLabel((r.starts || []).filter((x) => live.part.test(x))) || '' })), sameText);
    }
    return out;
  }

  // What a course name says of its subject (the Universities filters, the owner, 28 Nov 2026), read the same on the server (facts.js)
  // and on the page (a student's "Subject or course wanted", version 1.6).
  const SUBJECT_RULES = [['Nursing', /nurs|midwif/i], ['Health', /health|social care|biomedical|physio|paramedic|occupational therap|public health/i],
    ['Business', /business|management|marketing|\bmba\b|economics|enterprise|hospitality|tourism|human resource|logistics|supply chain/i], ['Accounting and finance', /account|banking|financ/i],
    ['Computing', /comput|software|cyber|information technology|\bit\b|games|network/i], ['Data science and AI', /\bdata\b|analytics|artificial intelligence|machine learning/i],
    ['Engineering', /engineer|mechanical|electrical|civil|robot|aerospace|construction|automotive/i], ['Law', /\blaw\b|\bllb\b|\bllm\b|legal|criminolog/i],
    ['Psychology', /psycholog|counsel/i], ['Art, design and media', /design|\bart\b|\barts\b|fashion|film|media|music|photograph|architecture|animation|journalism/i],
    ['Education', /education|teaching|tesol|\bpgce\b/i], ['Pharmacy', /pharm/i], ['Science', /biolog|chemi|physics|biotech|biomedical|environment|life science|natural science|forensic|zoolog|geolog|mathemat/i]];
  const subjectsOf = (text) => SUBJECT_RULES.filter(([, re]) => re.test(String(text || ''))).map(([name]) => name);

  return { deadlineFor, pounds, scholarshipAmount, sources, differences, CARD_LEVELS, SHORT_LEVEL, courseYears, cleanCourseName, plainMoney, levelCard, ownApplyBy, shortMonths, rowIntake, seasonOf, present, pageData, subjectsOf, SUBJECT_RULES, casClosedOf, liveSeason, liveDeadlines, seasonClosedBy, campusesOf, levelOf, intakeLabel, focus, LEVEL_ORDER, tidyTerms, calmCaps, parseDate, dateLine, splitDates, daysLeft, nextApplyBy, isApplyLine, parseCourseText, levelGroup, compact };
}));
