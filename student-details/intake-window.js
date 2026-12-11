// The intake Universities works on (the owner, 28 Nov 2026: no intake written into the code). UK courses start in three seasons:
//
//   January    courses starting in January, February or March
//   May        courses starting from April to August (the owner, 7 Dec 2026: "April/May: April, May, June, July and August")
//   September  courses starting from September to December (the owner, 7 Dec 2026: "September, October, November and December")
// Until 7 Dec 2026 May held April to June and September July to December; every month of the year still belongs to one season.
//
// The intake shown is the next season whose main month (January, May, September) has not come yet in office time: from September
// to December it is January of the next year, from January to April it is May, from May to August it is September. On 28 Nov 2026
// that is January 2027, exactly what the pages showed before. Every page, the Assign task window, the finder, the eligibility check
// and the Thursday refresh read it from here, so it moves on by itself.
//
// Used by the server (require) and by the pages (window.IntakeWindow).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IntakeWindow = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  const TIME_ZONE = 'Asia/Kathmandu';
  const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const SEASONS = [
    { season: 'January', main: 0, months: [0, 1, 2] },
    { season: 'May', main: 4, months: [3, 4, 5, 6, 7] },
    { season: 'September', main: 8, months: [8, 9, 10, 11] },
  ];
  // How the teams name each season (version 1.6, the owner, 4 Dec 2026: "January, April/May or September of the year"), and the
  // start months it holds, for the question "Which intake are you looking for?" on Universities.
  const PEOPLE = {
    January: { title: 'January', range: 'Courses starting January to March' },
    May: { title: 'April/May', range: 'Courses starting April to August' },
    September: { title: 'September', range: 'Courses starting September to December' },
  };
  // A month written as a word ("jan", "January", "Sept") or as a number in an ISO date ("2027-01").
  const WORDS = ['jan(?:uary)?', 'feb(?:ruary)?', 'mar(?:ch)?', 'apr(?:il)?', 'may', 'june?', 'july?', 'aug(?:ust)?', 'sep(?:t(?:ember)?)?', 'oct(?:ober)?', 'nov(?:ember)?', 'dec(?:ember)?'];

  // The year and month (0 to 11) of a moment in office time.
  function officeMonth(date) {
    const d = date instanceof Date ? date : new Date(date == null ? Date.now() : date);
    try {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, year: 'numeric', month: 'numeric' }).formatToParts(d);
      const get = (t) => Number((parts.find((p) => p.type === t) || {}).value);
      if (get('year') && get('month')) return { year: get('year'), month: get('month') - 1 };
    } catch (e) { /* no time zones here: Nepal is 5 h 45 min ahead of UTC */ }
    const n = new Date(d.getTime() + 345 * 60000);
    return { year: n.getUTCFullYear(), month: n.getUTCMonth() };
  }

  // The intake Universities works on at `date` (now when left out).
  //
  // Version 1.1 (the owner, 29 Nov 2026): a season stays in view until its last start month ends, with the next season beside it.
  // From 1 January to 31 March the window is "January and May" of that year (February and March starts are still applied for);
  // from 1 May to 31 August it is "May and September" (7 Dec 2026: April/May runs to August); from 1 September to 30 November it is
  // "September and January" (October to December starts are still applied for); in December it is January alone.
  function of(date) {
    const { year, month } = officeMonth(date);
    const next = SEASONS.find((s) => s.main > month);
    const s = next || SEASONS[0];
    const y = next ? year : year + 1;
    // The season whose main month has come and whose start months are still running (answer 10): January until the end of March,
    // April/May until the end of August. September (7 Dec 2026, so October, November and December starts are not missed) stays beside
    // January while a start month is still ahead, September to November; in December the team works on January and later.
    const stillRunning = (x) => x.main <= month && (x.season === 'September' ? x.months[x.months.length - 1] > month : x.months[x.months.length - 1] >= month);
    const running = SEASONS.find(stillRunning);
    if (running && running !== s) {
      const parts = [make(running, year), make(s, y)];
      const label = year === y ? `${running.season} and ${s.season} ${year}` : `${running.season} ${year} and ${s.season} ${y}`;
      return { ...combine(parts), label, seasons: [running.season, s.season], parts };
    }
    const one = make(s, y);
    return { ...one, seasons: [s.season], parts: [one] };
  }

  // Two seasons shown together (the one still running and the next), also across a new year (September 2027 and January 2028).
  function combine(parts) {
    const months = parts.flatMap((p) => p.months);
    const starts = parts.flatMap((p) => p.starts);
    const where = (text) => { let at = 0; for (const p of parts) { const k = p.indexOf(text); if (k >= 0) return at + k; at += p.months.length; } return -1; };
    return {
      ...parts[0], months, names: parts.flatMap((p) => p.names), starts,
      quarters: [...new Set(parts.flatMap((p) => p.quarters))],
      test: (text) => parts.some((p) => p.test(text)),
      startsWith: (text) => parts.some((p) => p.startsWith(text)),
      indexOf: where,
      nameOf: (text) => { const k = where(text); return k >= 0 ? starts[k] : ''; },
    };
  }

  // The seasons the Thursday refresh reads and each university keeps (the owner, 2 Dec 2026): the season worked on and the two after it,
  // so a university whose application deadline has passed can show the next intake. From 28 Nov 2026: January, May and September 2027.
  function readParts(date) {
    const first = of(date).parts[0];
    let i = SEASONS.findIndex((s) => s.season === first.season);
    let year = first.year;
    const out = [];
    for (let k = 0; k < 3; k += 1) {
      out.push(k === 0 ? first : make(SEASONS[i], year));
      i = (i + 1) % SEASONS.length;
      if (i === 0) year += 1;
    }
    return out;
  }

  function make(s, year) {
    const months = s.months.slice();
    const main = SEASONS.find((x) => x.season === s.season).main;
    const alt = `(?:${months.map((m) => WORDS[m]).join('|')})`;
    const iso = `${year}-(?:${months.map((m) => String(m + 1).padStart(2, '0')).join('|')})`;
    const anywhere = new RegExp(`\\b${alt}\\.?\\s*${year}\\b|\\b${iso}\\b`, 'i');
    // 11 Dec 2026 (the owner: "make it strong"): a partner may write a start month as "Apr-27", "May-2027", "May '27" or "2027/05"; each
    // is read as the month of that year, so no course is lost for the way its month is written.
    const yy = String(year).slice(2);
    const isoAlt = `${year}[-/](?:${months.map((m) => String(m + 1).padStart(2, '0')).join('|')})`;
    const atStart = new RegExp(`^(?:${alt}\\.?[\\s\\-/,']*(?:${year}|${yy})(?!\\d)|${isoAlt}\\b)`, 'i');
    const quarters = [...new Set(months.map((m) => Math.floor(m / 3) + 1))];
    const starts = months.map((m) => `${NAMES[m]} ${year}`); // "April 2027" ... "August 2027"
    const indexOf = (text) => {
      const t = String(text == null ? '' : text).trim();
      const m = new RegExp(`^(${WORDS.join('|')})\\b`, 'i').exec(t);
      const i = m ? WORDS.findIndex((w) => new RegExp(`^${w}$`, 'i').test(m[1])) : -1;
      // A text that names another year is not this season ("January 2027" in the window "September 2027 and January 2028" is not
      // January 2028; the live check of answer 59, 7 Dec 2026). A month written with no year still counts.
      const y = /\b(\d{4})\b/.exec(t) || /^[a-z]+\.?[\s\-/,']+'?(\d{2})(?!\d)/i.exec(t);
      if (y && (y[1].length === 2 ? 2000 + Number(y[1]) : Number(y[1])) !== year) return -1;
      if (i < 0) { const iso = /^(\d{4})[-/](\d{2})\b/.exec(t); if (iso && Number(iso[1]) === year) return months.indexOf(Number(iso[2]) - 1); }
      return months.indexOf(i);
    };
    return {
      season: s.season, year, months, names: months.map((m) => NAMES[m]), starts,
      // The start month a text names, written as the season has it ("Feb 2027" -> "February 2027"), or '' when it is not one of them.
      nameOf: (text) => { const k = indexOf(text); return k >= 0 ? starts[k] : ''; },
      label: `${s.season} ${year}`, // "January 2027"
      // Version 1.6: the season as a short code for an address (?intake=2027-01) and as the teams name it ("April/May 2027").
      code: `${year}-${String(main + 1).padStart(2, '0')}`,
      title: `${PEOPLE[s.season].title} ${year}`,
      range: PEOPLE[s.season].range,
      quarters, // the calendar quarters the season covers (Adventus filters its intakes by quarter)
      // A text that names a month of this intake, anywhere in it ("Apply by ... for the January 2027 intake").
      test: (text) => anywhere.test(String(text == null ? '' : text)),
      // A text that starts with a month of this intake ("Jan 2027", "February 2027 - Semester 2", "2027-03-01").
      startsWith: (text) => atStart.test(String(text == null ? '' : text).trim()),
      // Where a month of this intake comes in the season (0 for its first month), or -1.
      indexOf,
    };
  }

  // "January and February 2027" from start months such as "January 2027, February 2027" (any months and years; each year once).
  function label(starts) {
    const byYear = new Map();
    (Array.isArray(starts) ? starts : [starts]).forEach((s) => {
      const m = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{4})\b/.exec(String(s || '').trim()) || /^(\d{4})-(\d{2})\b/.exec(String(s || '').trim());
      if (!m) return;
      let month; let year;
      if (/^\d{4}$/.test(m[1])) { year = Number(m[1]); month = Number(m[2]) - 1; } else { year = Number(m[2]); month = NAMES.findIndex((n) => n.slice(0, 3).toLowerCase() === m[1].toLowerCase()); }
      if (month < 0 || month > 11) return;
      if (!byYear.has(year)) byYear.set(year, new Set());
      byYear.get(year).add(month);
    });
    return [...byYear.keys()].sort((a, b) => a - b).map((y) => {
      const ms = [...byYear.get(y)].sort((a, b) => a - b).map((m) => NAMES[m]);
      return `${ms.length > 1 ? `${ms.slice(0, -1).join(', ')} and ${ms[ms.length - 1]}` : ms[0]} ${y}`;
    }).join(', ');
  }

  // "Jan, Feb 2027" from "January 2027, February 2027" (a short line for a course's card).
  function short(starts) {
    const list = String(starts || '').split(/,\s*/).map((x) => x.trim()).filter(Boolean);
    const years = [...new Set(list.map((x) => (/\b(\d{4})\b/.exec(x) || [])[1]).filter(Boolean))];
    const ms = [...new Set(list.map((x) => x.slice(0, 3)))];
    if (!ms.length) return '';
    return years.length === 1 ? `${ms.join(', ')} ${years[0]}` : list.join(', ');
  }

  // ---- the intake chosen on Universities (version 1.6, the owner, 4 Dec 2026, answer 26) ----
  // Universities first asks which intake the person is looking for, one tile per season read (readParts), and then shows that intake
  // only. The season the automatic window gives (answer 10) is the one suggested; the person confirms it or picks another.
  const choices = (date) => readParts(date);
  // The season of a code such as "2027-05", when it is one of the seasons read; otherwise null (an old link shows the question again).
  function byCode(code, date) {
    const c = String(code || '').trim();
    if (!/^\d{4}-\d{2}$/.test(c)) return null;
    return choices(date).find((p) => p.code === c) || null;
  }
  const suggested = (date) => of(date).parts[0].code;
  // The season of a student's intake sheet ("Jan Intake 2027", "May Intake 2027", "Sept 2027"), when it is one of the seasons read.
  function fromSheet(name, date) {
    const t = String(name || '');
    const m = new RegExp(`\\b(${WORDS.join('|')})\\b[^\\d]{0,20}(\\d{4})\\b`, 'i').exec(t);
    if (!m) return null;
    const month = WORDS.findIndex((w) => new RegExp(`^${w}$`, 'i').test(m[1]));
    const s = SEASONS.find((x) => x.months.includes(month));
    if (!s) return null;
    const code = `${m[2]}-${String(s.main + 1).padStart(2, '0')}`;
    return byCode(code, date) ? code : null;
  }

  // ---- the intake sheet a page opens on (the owner, 10 Dec 2026, answer 73) ----
  // Every page with an intake choice opens on the season being worked now (answer 10: January 2027 until its last start month ends,
  // then the next), not on the newest sheet: with April/May 2027 started, the Dashboard and Events opened on it while Universities
  // opened on January 2027. `seasonKey` is the season a sheet's name is for, as a number (year * 12 + its main month), any year; a
  // sheet named another way has none.
  function seasonKey(name) {
    const m = new RegExp(`\\b(${WORDS.join('|')})\\b[^\\d]{0,20}(\\d{4})\\b`, 'i').exec(String(name || ''));
    if (!m) return null;
    const month = WORDS.findIndex((w) => new RegExp(`^${w}$`, 'i').test(m[1]));
    const s = SEASONS.find((x) => x.months.includes(month));
    return s ? Number(m[2]) * 12 + s.main : null;
  }
  const nowKey = (date) => { const p = of(date).parts[0]; return p.year * 12 + SEASONS.find((x) => x.season === p.season).main; };
  // The sheet of the season worked now, among `sheets` (the shown ones); when two are for it, the one further right. Null when none is:
  // the caller then opens its newest sheet, as before.
  function workedSheet(sheets, date) {
    const key = nowKey(date);
    const list = (sheets || []).filter((s) => s && seasonKey(s.name) === key);
    return list.length ? list[list.length - 1] : null;
  }
  // The intakes still being worked: the season worked now and every later one (a sheet with no season in its name is not one).
  function openSheets(sheets, date) {
    const key = nowKey(date);
    return (sheets || []).filter((s) => { const k = s ? seasonKey(s.name) : null; return k !== null && k >= key; });
  }

  // A start month as every page writes it ("Apr-27", "2027-04" or "April 2027" -> "April 2027") when it is a month of a season read;
  // anything else as it was written (11 Dec 2026: the partners' readings are kept in one spelling, so a page finds every course).
  function startName(text, date) {
    const t = String(text == null ? '' : text).trim();
    for (const p of readParts(date)) { if (p.startsWith(t)) { const n = p.nameOf(t); if (n) return n; } }
    return t;
  }

  return { startName, of, readParts, label, short, choices, byCode, suggested, fromSheet, seasonKey, workedSheet, openSheets, NAMES, SEASONS, TIME_ZONE };
}));
