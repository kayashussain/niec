// Universities list (the owner approved the design on 28 Nov 2026, built the same day): a search like UCAS's, What (a university, a
// city or a course: "cyber security" shows who teaches it), Where (a town or postcode) and How far; All filters (type, year and intake,
// study mode, qualification, subject, location and distance, university or college, application deadline) with three of them also as
// quick lists; every filter chosen shown under the search with a cross, and Clear all; every university as one card, nearest deadline
// first; with a place, a UK map that zooms to the distance circle with a numbered red pin for each place inside it.
// The list is kept by the automatic readings only (the owner, 17 Nov 2026): nobody adds a university here.
//
// Version 1.6 (the owner, 4 Dec 2026, answers 26 to 28): the page first asks which intake the person is looking for (intake-choice.js)
// and then shows that intake only: each card's courses, nearest deadline and open or closed are those of the intake. "Find course" on
// a student's card opens this page for that student (?for=ID): the intake question with the student's own intake marked, then the list
// with "Finding courses for ..." at the top, the card's level and subject chosen as filters, each university's eligibility answer for
// the student (POST /api/eligibility) and Shortlist going to that student. The old finder (finder.js) is gone. A course search shows
// each university's matching courses as compact rows (course-rows.js), with Share and Shortlist side by side (fact-finder.js).
(function () {
  const $ = (id) => document.getElementById(id);
  const Places = window.UkPlaces;
  // ?backup=ID: this is an earlier daily backup, read only (see backup-bar.js).
  const BACKUP = new URLSearchParams(location.search).get('backup') || '';
  const API = BACKUP ? '/api/restore/snapshot/' + encodeURIComponent(BACKUP) + '/facts' : '/api/facts';
  const media = (u) => (/^https:\/\//.test(String(u || '')) ? `/api/media?u=${encodeURIComponent(u)}` : u); // the server's kept copy (media-cache.js)
  // A picture is made lazy before its address is given (version 1.6, G), so a browser never starts it before it knows it may wait
  // until the card comes near the screen.
  // The list's pictures (11 Dec 2026): the server's small copy (&w=640 a cover, &w=128 a logo; media-cache.js thumb), asked only when
  // the card is on the screen or the next one. Chrome's own lazy loading asked for 98 of the 194 pictures of January 2027 at once on
  // live (24 MB in 30 s, about 3 a second), so the ones scrolled to waited behind them.
  const small = (u, w) => { const s = media(u); return /(^|\/)api\/media\?/.test(String(s)) ? `${s}&w=${w}` : s; };
  const near = typeof IntersectionObserver === 'function' ? new IntersectionObserver((seen) => seen.forEach((e) => {
    const img = e.target;
    if (!img.isConnected) { near.unobserve(img); return; } // a card drawn again by a search or filter
    if (e.isIntersecting && img.dataset.src) { near.unobserve(img); img.src = img.dataset.src; delete img.dataset.src; }
  }), { rootMargin: '600px 0px' }) : null;
  const later = (img, src) => { img.loading = 'lazy'; img.decoding = 'async'; if (near) { img.dataset.src = src; near.observe(img); } else img.src = src; };
  // Find course from a card carries the student's level to the university's page too (full check, branches 10), as it carries the intake.
  const uniHref = (u) => '/universities?u=' + encodeURIComponent(u.id) + (BACKUP ? '&backup=' + encodeURIComponent(BACKUP) : '') + (season ? '&intake=' + encodeURIComponent(season.code) : '')
    + (forStudent && forStudent.level ? '&level=' + encodeURIComponent(forStudent.level) : '');
  const kindOf = (u) => (u.kind === 'pathway' ? 'Pathway colleges' : 'Universities');
  const LEVELS = window.Levels.FILTERS; // one vocabulary of course levels (levels.js, version 1.6, D1)
  const SUBJECTS = ['Nursing', 'Health', 'Business', 'Accounting and finance', 'Computing', 'Data science and AI', 'Engineering', 'Law', 'Psychology', 'Art, design and media', 'Education', 'Pharmacy', 'Science'];
  // A student visa needs full-time study on campus (the owner, 5 Dec 2026): no Part-time or Online choice, and such courses are left out.
  const MODES = ['Full-time', 'With a placement year'];
  // The intake chosen (version 1.6, intake-choice.js) and its start months, the first one listed even when no university has a course in
  // it. A backup (read only) shows the automatic window as before. The Year list of the old "Year and intake" filter is gone: its second
  // year never had a university in it, and the year is the intake's.
  const IC = window.IntakeChoice;
  let season = null;
  let MONTHS = [];
  const setSeason = (s) => { season = s; const w = s || window.IntakeWindow.of(); MONTHS = w.starts.slice(); }; // each start month with its own year (a season beside the next can cross a new year)
  setSeason(null);
  // A student's card, "Find course" (?for=ID): the student, the card's level, and each university's eligibility answer for them.
  // A refresh of the page starts clean, with no student (the owner, 17 Nov 2026; fact-finder.js takes ?for= off the address then).
  const reloaded = (() => { try { const n = performance.getEntriesByType('navigation')[0]; return Boolean(n && n.type === 'reload'); } catch (e) { return false; } })();
  const forId = BACKUP || reloaded ? '' : (new URLSearchParams(location.search).get('for') || '').replace(/[^\w-]/g, '').slice(0, 64);
  let forStudent = null; // { id, name, sheet, level, subject, profile }
  let elig = null; // { status: { universityId: 'yes' | 'check' | 'no' }, why: { universityId: text } }
  const STATUS = { yes: ['Eligible', 'is-yes'], check: ['To check', 'is-check'], no: ['Not eligible', 'is-no'] };
  // The student card's study levels as the filter's, and as the levels of the courses (fact-present.js).
  const LEVEL_FILTER = { Foundation: 'Foundation', 'International Year 1': 'Year One', 'Top-up (final year)': 'Top-up', Undergraduate: 'Undergraduate', 'Pre-Masters': 'Pre-Masters', Postgraduate: 'Postgraduate', 'Masters by Research or PhD': 'Research or PhD' };
  const { CARD_LEVELS: LEVEL_CATS, SHORT_LEVEL } = window.FactPresent; // written once, in fact-present.js

  let list = []; // what the server answered (every university, or those matching the search)
  let query = '';
  let loadedOnce = false;
  // The list in hand holds each university's courses (asked with courses=1). Live check of 11 Dec 2026: switching to Courses drew the
  // university cards again under "0 courses at 0 universities" for the 5 to 8 seconds January's 4.7 MB answer takes; until the
  // courses arrive the bar says "Loading courses…" and the skeletons stay.
  let listCourses = false;
  const waitingCourses = () => S.view === 'courses' && !BACKUP && !listCourses;
  let searchTimer = null;
  let searchSeq = 0; // answers arriving out of order: only the latest search is shown
  let team = false; // whether this account shortlists for students
  let mine = null; // a branch's own students at each University (the owner, 27 Nov 2026)
  const expanded = new Set(); // universities whose whole matching course list is open

  // Everything chosen. Lists can hold several choices; a place applies when Search (or Use) is pressed.
  const S = { place: '', here: null, radius: '', types: [], intakes: [], modes: [], levels: [], subjects: [], countries: [], regions: [], unis: [], closing: '', eng: { test: '', overall: '', band: '' },
    soon: false, onlyMine: false, eligible: false, noCourses: false, openOnly: true, sort: 'deadline', sortPicked: false, pop: '', modal: false, tab: 'type', zoom: 1, uniFind: '', subjectFind: '',
    // 11 Dec 2026 (the owner: "we couldn't give students options, make it strong"): Universities or Courses (every course of the intake,
    // each university with its own), the yearly fee at most, with a scholarship only, and apply by within some days.
    view: 'unis', fee: '', sch: false };
  try { if (!BACKUP && localStorage.getItem('sr360UnisView') === 'courses') S.view = 'courses'; } catch (e) { /* Universities first */ }
  // "Open for applications" (the owner, 7 Dec 2026: "only show the universities whose application is open, so I do not waste time"): on
  // unless the person turned it off on this computer. A university whose every apply-by date for the intake chosen has passed (or whose
  // CAS date has) is left out; one with an open date, or no date known, stays.
  try { S.openOnly = localStorage.getItem('sr360UnisOpenOnly') !== '0'; } catch (e) { /* on by default */ }
  const blank = () => Object.assign(S, { place: '', here: null, radius: '', types: [], intakes: [], modes: [], levels: [], subjects: [], countries: [], regions: [], unis: [], closing: '', eng: { test: '', overall: '', band: '' }, sort: 'deadline', sortPicked: false, zoom: 1, fee: '', sch: false });

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  const svg = (markup) => { const s = el('span', 'us-ico'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = markup; return s; }; // fixed drawings written here, never data
  const ICON = {
    x: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg>',
    // The window's close (board U3): 16px, stroke 2.
    close: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    down: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    tick: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    sliders: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/></svg>',
    pin: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    campus: '<svg viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"><path d="M8 26L32 12l24 14z"/><path d="M12 26v22M22 26v22M32 26v22M42 26v22M52 26v22M6 52h52M10 48h44"/></svg>',
    fit: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>'
  };
  // As drawn on board U2: red up to 5 days, amber up to 14 (the "Closing in 14 days" chip), grey after that.
  const urgency = (days) => (days <= 5 ? 'is-urgent' : days <= 14 ? 'is-soon' : '');
  const left = (days) => (days === 0 ? 'Closes today' : days === 1 ? '1 day left' : `${days} days left`);
  const milesText = (m) => (m < 1 ? 'Under 1 mile' : Math.round(m) === 1 ? '1 mile' : `${Math.round(m)} miles`);
  const when = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\bSept\b/, 'Sep');

  // Two letters from the university's name ("University of West London" -> "WL"), for its badge when there is no logo.
  function monogram(name) {
    const words = String(name || '').replace(/\(.*?\)/g, ' ').split(/[^A-Za-z]+/).filter((w) => w && !/^(of|the|and|for|in)$/i.test(w) && !/^university$/i.test(w));
    const pick = words.length ? words : String(name || '?').split(/\s+/);
    return (pick.length > 1 ? pick[0][0] + pick[pick.length - 1][0] : String(pick[0] || '?').slice(0, 2)).toUpperCase();
  }
  function mono(u) {
    const m = el('span', 'us-logo' + (u.logo ? ' has-logo' : ''), u.logo ? '' : monogram(u.name));
    if (u.logo) { const i = el('img'); i.alt = ''; i.referrerPolicy = 'no-referrer'; later(i, small(u.logo, 128)); i.addEventListener('error', () => { i.remove(); m.classList.remove('has-logo'); m.textContent = monogram(u.name); }); m.append(i); }
    return m;
  }

  // ---------- where each place is, and the filters ----------
  const placeMemo = new Map();
  function campusesOf(u) {
    const k = u.id + '|' + u.city + '|' + (u.profileCity || '');
    if (!placeMemo.has(k)) { const c = Places.campuses([u.city, u.profileCity].join(' / ')); placeMemo.set(k, c.length ? c : Places.campuses(u.name)); }
    return placeMemo.get(k);
  }
  const awayOf = (u) => { const c = campusesOf(u); return S.here && c.length ? Math.min(...c.map((t) => Places.miles(S.here, t))) : null; };
  const anyOf = (picked, f) => !picked.length || picked.some(f);
  // A university with no course for the intake chosen is left out until "Show them" (a search by its name still finds it).
  // 11 Dec 2026 (the owner: "I cannot see any university for April May"): a university whose own page names a start month of the intake
  // (BPP "April 2027", a Navitas college "May 2027") is an option for it even when no course list was read: it is shown, after the
  // universities with courses, and its card says the course list is not given.
  const namesIntake = (u) => Boolean(season && !(u.courseCount > 0) && (u.intakes || []).length);
  const hasCourses = (u) => !season || u.courseCount > 0 || namesIntake(u) || Boolean(query && u.nameHit);
  // A course search (the owner, 5 Dec 2026: Postgraduate and "engineering" listed a Foundation course): the level, subject, study mode
  // and start month are each course's own (the server says them in `f`), and a university is shown when one of its courses meets every
  // filter chosen; only those courses are listed. Without a search the university's own levels, subjects, modes and months count.
  const tagsOf = (co) => co.f || { levels: [], subjects: [], modes: [] };
  const monthsOf = (u, co) => {
    const w = season || window.IntakeWindow.of();
    const named = (co.intakes || []).map((n) => w.nameOf(String(n))).filter(Boolean);
    return named.length ? named : (u.intakes || []);
  };
  const withCourses = () => Boolean(query) || S.view === 'courses'; // the answer holds each university's courses
  const inSearch = (u) => withCourses() && Array.isArray(u.courses) && u.courses.length > 0;
  // A course's own apply-by date (else its university's nearest), in days from today; null when none is given.
  const daysTo = (d) => { const P = window.FactPresent; const x = d ? P.parseDate(d) : null; return x ? P.daysLeft(x.date) : null; };
  // Worked out once per course and list read (a date is read with the calendar of Nepal, too slow to repeat for thousands of courses on
  // every press of a filter).
  let daysMemo = new WeakMap();
  const courseDays = (u, co) => {
    if (!co.deadline) return u.next ? u.next.days : null;
    if (!daysMemo.has(co)) daysMemo.set(co, daysTo(co.deadline));
    return daysMemo.get(co);
  };
  const courseClosed = (u, co) => Boolean(u.closed) || window.CourseRows.stateOf(courseDays(u, co)) === 'closed';
  // "Closing in 14 days" judges each course when the courses are shown (the review of the working day, 11 Dec 2026: two courses read
  // "Closing soon" on 16 and 23 Dec while the button said 0, its university's own date being 20 Jan); else the university's nearest.
  const closingSoon = (u, co) => !u.closed && window.CourseRows.stateOf(courseDays(u, co)) === 'soon';
  const soonOf = (u) => (inSearch(u) ? u.courses.some((co) => closingSoon(u, co) && courseOk('page')(u, co)) : Boolean(u.next && u.next.days <= 14));
  // The student's IELTS against the course's own requirement (when the course gives one; else the university's, engOk below).
  const courseEngOk = (co) => {
    if (S.eng.test !== 'IELTS' || !(Number(S.eng.overall) > 0) || !Array.isArray(co.ielts)) return true;
    const o = Number(S.eng.overall); const b = Number(S.eng.band);
    return o >= co.ielts[0] && (!(b > 0) || co.ielts[1] === null || b >= co.ielts[1]);
  };
  const courseOk = (skip) => (u, co) => (!co.f || tagsOf(co).modes.includes('Full-time'))
    && (skip === 'level' || anyOf(S.levels, (x) => tagsOf(co).levels.includes(x)))
    && (skip === 'mode' || anyOf(S.modes, (x) => tagsOf(co).modes.includes(x)))
    && (skip === 'subject' || anyOf(S.subjects, (x) => tagsOf(co).subjects.includes(x)))
    && (skip === 'intake' || anyOf(S.intakes, (x) => monthsOf(u, co).includes(x)))
    && (skip === 'fee' || !S.fee || (co.feeN > 0 && co.feeN <= +S.fee))
    && (skip === 'sch' || !S.sch || Boolean(co.sch))
    && (skip === 'closing' || !S.closing || (() => { const d = courseDays(u, co); return d !== null && d >= 0 && d <= +S.closing; })())
    && (skip === 'open' || !S.openOnly || !courseClosed(u, co))
    && (skip === 'page' || !S.soon || closingSoon(u, co))
    && (skip === 'english' || courseEngOk(co));
  const courseFiltersOn = () => S.levels.length + S.modes.length + S.subjects.length + S.intakes.length > 0 || Boolean(S.fee || S.sch);
  // A university found by its name only (no course matched the words) is judged by its own levels, subjects, modes and months.
  const coursesPass = (skip) => (u) => (inSearch(u) ? u.courses.some((co) => courseOk(skip)(u, co)) : uniPass(skip)(u));
  // A fee or scholarship is a course's own: a university whose courses are not known (a page naming the intake only) does not meet it.
  const uniPass = (skip) => (u) => (skip === 'fee' || !S.fee) && (skip === 'sch' || !S.sch)
    && (skip === 'intake' || anyOf(S.intakes, (x) => (u.intakes || []).includes(x)))
    && (skip === 'mode' || anyOf(S.modes, (x) => (u.modes || []).includes(x)))
    && (skip === 'level' || anyOf(S.levels, (x) => (u.levels || []).includes(x)))
    && (skip === 'subject' || anyOf(S.subjects, (x) => (u.subjects || []).includes(x)));
  // How many places a filter's choice would show: a course search counts the universities with a course of that choice that meets the
  // other filters too.
  const hasChoice = (key, test) => (u, x) => (inSearch(u) ? u.courses.some((co) => courseOk(key)(u, co) && test(u, co, x)) : true);
  // The English test filter (the owner, 5 Dec 2026): the student's test, overall score and lowest band against each university's
  // requirement for the levels chosen (any level when none is). A place that gives no requirement for that test is left out and
  // counted, so the team knows to check its page.
  const ENG_TESTS = [['IELTS', 'IELTS'], ['PTE', 'PTE'], ['DUOLINGO', 'Duolingo']];
  const CARD_OF_FILTER = { Foundation: 'Foundation', 'Year One': 'International Year 1', 'Top-up': 'Top-up (final year)', Undergraduate: 'Undergraduate', 'Pre-Masters': 'Pre-Masters', Postgraduate: 'Postgraduate', 'Research or PhD': 'Masters by Research or PhD' };
  let ENG = null; let engFor = ''; let engFocus = '';
  function loadEnglish() {
    const code = season ? season.code : '';
    if (ENG && engFor === code) return;
    engFor = code; ENG = null;
    fetch('/api/facts/english' + (code ? '?intake=' + encodeURIComponent(code) : ''), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).then((d) => { if (engFor === code) { ENG = d || {}; render(); } }).catch(() => { ENG = {}; render(); });
  }
  const engNeed = (u) => {
    const r = ENG && ENG[u.id];
    if (!r) return null;
    const want = S.levels.length ? S.levels.map((x) => CARD_OF_FILTER[x]).filter(Boolean) : Object.keys(r);
    const needs = want.map((l) => r[l] && r[l][S.eng.test]).filter(Boolean);
    return needs.length ? needs : null;
  };
  const engOk = (u) => {
    if (!S.eng.test || !(Number(S.eng.overall) > 0)) return true;
    loadEnglish(); // read once per intake chosen (nothing happens when it is already read)
    if (!ENG) return true; // still being read: nothing is left out meanwhile
    const needs = engNeed(u);
    if (!needs) return false;
    const o = Number(S.eng.overall); const b = Number(S.eng.band);
    return needs.some(([need, band]) => o >= need && (!(b > 0) || band === null || b >= band));
  };
  const passes = (skip) => (u) => (skip === 'type' || anyOf(S.types, (x) => x === kindOf(u)))
    && (skip === 'english' || engOk(u))
    && (skip === 'empty' || S.noCourses || hasCourses(u))
    && coursesPass(skip)(u)
    && (skip === 'country' || anyOf(S.countries, (x) => campusesOf(u).some((c) => c.country === x)))
    && (skip === 'region' || anyOf(S.regions, (x) => campusesOf(u).some((c) => c.region === x)))
    && (skip === 'uni' || anyOf(S.unis, (x) => x === u.name))
    && (skip === 'radius' || !S.here || !S.radius || (awayOf(u) !== null && awayOf(u) <= +S.radius))
    && (skip === 'closing' || !S.closing || inSearch(u) || (u.next && u.next.days >= 0 && u.next.days <= +S.closing))
    && (skip === 'open' || !S.openOnly || !u.closed)
    && (skip === 'page' || ((!S.soon || soonOf(u)) && (!S.onlyMine || (mine && mine[u.id])) && (!S.eligible || (elig && elig.status[u.id] === 'yes'))));
  // A search is shown best match first until the person picks another order; "Closing date" then really sorts by the deadline.
  const order = () => (S.sort === 'match' ? (query ? 'match' : 'deadline') : (query && !S.sortPicked && S.sort === 'deadline' ? 'match' : S.sort));
  function shown() {
    const out = list.filter(passes('')).map((u) => (inSearch(u) ? { ...u, courses: u.courses.filter((co) => courseOk('')(u, co)) } : u));
    const byDeadline = (a, b) => (a.next ? a.next.days : 1e6) - (b.next ? b.next.days : 1e6) || (namesIntake(a) - namesIntake(b)) || a.name.localeCompare(b.name);
    const by = order();
    if (by === 'near' && S.here) return out.sort((a, b) => (awayOf(a) ?? 1e6) - (awayOf(b) ?? 1e6) || byDeadline(a, b));
    if (by === 'az') return out.sort((a, b) => a.name.localeCompare(b.name));
    return by === 'match' ? out : out.sort(byDeadline); // best match is the server's order
  }
  const inside = (u) => Boolean(S.here && S.radius) && awayOf(u) !== null && awayOf(u) <= +S.radius;

  // The options of a filter, each with how many places it would show with the other filters as they are.
  function options(key, values, skip, test, note) {
    const base = list.filter(passes(skip));
    return values.map((x) => ({ label: x, n: base.filter((u) => test(u, x)).length, note: note ? note(x) : null, on: S[key].includes(x), toggle: () => { S[key] = S[key].includes(x) ? S[key].filter((y) => y !== x) : S[key].concat(x); render(); } }));
  }
  const OPTS = {
    type: () => options('types', ['Universities', 'Pathway colleges'], 'type', (u, x) => kindOf(u) === x),
    intake: () => options('intakes', MONTHS, 'intake', (u, x) => (inSearch(u) ? hasChoice('intake', (v, co, y) => monthsOf(v, co).includes(y))(u, x) : (u.intakes || []).includes(x))), // every month of the intake, also with 0 (the owner, 7 Dec 2026: no month missed)
    mode: () => options('modes', MODES, 'mode', (u, x) => (inSearch(u) ? hasChoice('mode', (v, co, y) => tagsOf(co).modes.includes(y))(u, x) : (u.modes || []).includes(x))),
    level: () => options('levels', LEVELS, 'level', (u, x) => (inSearch(u) ? hasChoice('level', (v, co, y) => tagsOf(co).levels.includes(y))(u, x) : (u.levels || []).includes(x))),
    subject: () => options('subjects', SUBJECTS.filter((x) => !S.subjectFind || x.toLowerCase().includes(S.subjectFind.toLowerCase())), 'subject', (u, x) => (inSearch(u) ? hasChoice('subject', (v, co, y) => tagsOf(co).subjects.includes(y))(u, x) : (u.subjects || []).includes(x))),
    country: () => options('countries', Places.COUNTRIES, 'country', (u, x) => campusesOf(u).some((c) => c.country === x)),
    region: () => options('regions', Places.REGIONS, 'region', (u, x) => campusesOf(u).some((c) => c.region === x)),
    uni: () => options('unis', [...new Set(list.map((u) => u.name))].sort((a, b) => a.localeCompare(b)).filter((x) => !S.uniFind || x.toLowerCase().includes(S.uniFind.toLowerCase())), 'uni', (u, x) => u.name === x,
      (x) => { const u = list.find((v) => v.name === x); return u ? (campusesOf(u)[0] || {}).name || u.city || '' : ''; }),
    // 11 Dec 2026: one choice each. A fee is a course's own, so its counts are known once the courses are shown (choosing one shows them).
    fee: () => single('fee', feeChoices(), (u, co, v) => co.feeN > 0 && co.feeN <= +v, null),
    closing: () => single('closing', CLOSING, (u, co, v) => { const d = courseDays(u, co); return d !== null && d >= 0 && d <= +v; }, (u, v) => Boolean(u.next) && u.next.days >= 0 && u.next.days <= +v)
  };
  const FEES = [['', 'Any fee'], ['12000', 'Up to £12,000 a year'], ['14000', 'Up to £14,000 a year'], ['16000', 'Up to £16,000 a year'], ['18000', 'Up to £18,000 a year'], ['20000', 'Up to £20,000 a year']];
  // Finding courses for a student: the budget on the card as one more choice (never chosen by itself).
  const budgetOf = () => { const n = forStudent ? Number(String((forStudent.profile || {}).budget || '').replace(/[^\d.]/g, '')) : 0; return n >= 3000 && n <= 90000 ? String(Math.round(n)) : ''; };
  const feeChoices = () => {
    const b = budgetOf();
    if (!b) return FEES;
    const mine = `${firstName(forStudent.name)}'s budget`;
    return FEES.some(([v]) => v === b) ? FEES.map(([v, t]) => [v, v === b ? `${t} (${mine})` : t]) : [FEES[0], [b, `Up to £${Number(b).toLocaleString('en-GB')} (${mine})`], ...FEES.slice(1)];
  };
  const feeLabel = (v) => { const f = feeChoices().find(([x]) => x === v) || FEES.find(([x]) => x === v); return f ? f[1] : `Up to £${Number(v).toLocaleString('en-GB')}`; };
  const CLOSING = [['', 'Any time'], ['14', 'Within 14 days'], ['30', 'Within 30 days'], ['60', 'Within 60 days']];
  // A one-choice list: each choice with how many universities it would show (with a course of it, when the courses are shown).
  function single(key, values, courseTest, uniTest) {
    const base = list.filter(passes(key));
    const count = (v) => {
      if (!v) return base.length;
      if (!withCourses()) return uniTest ? base.filter((u) => uniTest(u, v)).length : null;
      return base.filter((u) => (inSearch(u) ? u.courses.some((co) => courseOk(key)(u, co) && courseTest(u, co, v)) : Boolean(uniTest) && uniTest(u, v))).length;
    };
    return values.map(([v, label]) => ({ label, n: count(v), on: S[key] === v, toggle: () => setCourseFilter(key, v) }));
  }
  // A fee or a scholarship is a course's own: choosing one shows the courses (the Courses view), so every count is the courses' own.
  function setCourseFilter(key, v) {
    S[key] = v;
    if (v && (key === 'fee' || key === 'sch') && S.view !== 'courses') { setView('courses'); return; }
    render();
  }
  function setView(v) {
    if (S.view === v) return;
    S.view = v;
    try { localStorage.setItem('sr360UnisView', v); } catch (e) { /* this visit only */ }
    expanded.clear();
    skeletons();
    render();
    load();
  }
  const picks = () => ({ type: S.types.length, intake: S.intakes.length, mode: S.modes.length, level: S.levels.length, subject: S.subjects.length, where: S.countries.length + S.regions.length + (S.here ? 1 : 0), english: S.eng.test && Number(S.eng.overall) > 0 ? 1 : 0,
    fee: (S.fee ? 1 : 0) + (S.sch ? 1 : 0), closing: S.closing ? 1 : 0 });
  // The English test panel: the test, the overall score and the lowest band (in the quick list and in All filters).
  // The English test panel (the owner, 5 Dec 2026: clearer): 1. the test, as three cards with their score ranges; 2. the student's
  // overall score and lowest part, each with a hint; 3. one plain line saying how many places accept it, and a Clear.
  const ENG_INFO = { IELTS: { range: '0 to 9', step: '0.5', ph: ['6.5', '6.0'], part: 'band' }, PTE: { range: '10 to 90', step: '1', ph: ['58', '50'], part: 'score' }, DUOLINGO: { range: '10 to 160', step: '5', ph: ['110', '95'], part: 'subscore' } };
  function englishPanel() {
    const box = el('div', 'us-eng');
    const info = ENG_INFO[S.eng.test] || null;
    const testName = info ? ENG_TESTS.find(([k]) => k === S.eng.test)[1] : '';
    box.append(el('p', 'us-eng-step', 'Test'));
    const cards = el('div', 'us-eng-tests');
    cards.setAttribute('role', 'radiogroup');
    cards.setAttribute('aria-label', 'English test');
    ENG_TESTS.forEach(([k, label]) => {
      const b = el('button', 'us-eng-test' + (S.eng.test === k ? ' is-on' : ''));
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(S.eng.test === k));
      b.append(el('span', 'us-eng-test-name', label), el('span', 'us-eng-test-range', 'Scores ' + ENG_INFO[k].range));
      b.addEventListener('click', () => { S.eng.test = S.eng.test === k ? '' : k; if (S.eng.test) loadEnglish(); render(); });
      cards.append(b);
    });
    box.append(cards);
    box.append(el('p', 'us-eng-step' + (info ? '' : ' is-off'), 'Score'));
    const field = (label, key, ph, hint) => {
      const w = el('label', 'us-eng-field');
      const i = el('input');
      i.type = 'number'; i.inputMode = 'decimal'; i.min = '0'; i.step = info ? info.step : '1';
      i.placeholder = ph ? 'e.g. ' + ph : ''; i.value = S.eng[key];
      i.disabled = !info;
      i.dataset.engKey = key;
      // Saved when the box is left or Enter is pressed; the cursor goes on to the box it moved to (the page is drawn again in between).
      // The page is drawn again at once and the cursor put straight into the box it moved to, so no key typed meanwhile is lost.
      const save = (next) => { if (i.value.trim() === S.eng[key]) return; S.eng[key] = i.value.trim(); engFocus = ''; render(); const to = next && document.querySelector(`[data-eng-key="${next}"]`); if (to) { to.focus(); } };
      i.addEventListener('focusout', (e) => save(e.relatedTarget && e.relatedTarget.dataset ? e.relatedTarget.dataset.engKey : ''));
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(key); } });
      w.append(el('span', 'us-eng-label', label), i, el('span', 'us-eng-hint', hint));
      return w;
    };
    const row = el('div', 'us-eng-row');
    row.append(field('Overall score', 'overall', info && info.ph[0], ''),
      field(info ? `Lowest ${info.part}` : 'Lowest band', 'band', info && info.ph[1], 'Lowest of the four parts'));
    box.append(row);
    // 3. The answer, in one line.
    const o = Number(S.eng.overall);
    if (info && o > 0) {
      const res = el('div', 'us-eng-result');
      if (!ENG) res.append(el('span', '', 'Reading the English requirements...'));
      else {
        const ok = list.filter(passes('')).length;
        const silent = list.filter(passes('english')).filter((u) => !engNeed(u)).length;
        const b = Number(S.eng.band);
        res.append(el('b', '', `${ok} ${ok === 1 ? 'university accepts' : 'universities accept'} ${testName} ${S.eng.overall}${b > 0 ? ` with no ${info.part} below ${S.eng.band}` : ''}.`));
        if (silent) res.append(el('span', '', `${silent} more ${silent === 1 ? 'does' : 'do'} not state a ${testName} score: check their pages.`));
      }
      box.append(res);
    } else box.append(el('p', 'us-eng-note', info ? 'Type the overall score to see the places that accept it.' : ''));
    if (S.eng.test) {
      const clear = el('button', 'us-link us-eng-clear', 'Clear English test');
      clear.type = 'button';
      clear.addEventListener('click', () => { S.eng = { test: '', overall: '', band: '' }; render(); });
      box.append(clear);
    }
    return box;
  }

  // A list of options, Apple style: the name, how many places, a blue tick when chosen.
  function optionList(opts, cls) {
    const box = el('div', 'us-list' + (cls ? ' ' + cls : ''));
    opts.forEach((o) => {
      const b = el('button', 'us-row' + (o.on ? ' is-on' : '') + (o.n === 0 && !o.on ? ' is-none' : ''));
      b.type = 'button';
      b.setAttribute('role', 'checkbox');
      b.setAttribute('aria-checked', String(o.on));
      b.append(el('span', 'us-row-label', o.label), el('span', 'us-row-n', o.note != null ? o.note : o.n === null || o.n === undefined ? '' : String(o.n)));
      const t = svg(o.on ? ICON.tick : ''); t.classList.add('us-row-tick'); b.append(t);
      b.addEventListener('click', o.toggle);
      box.append(b);
    });
    return box;
  }
  function seg(values, current, pick) {
    const g = el('div', 'us-seg');
    g.setAttribute('role', 'radiogroup');
    values.forEach(([v, label]) => { const b = el('button', 'us-seg-b' + (current === v ? ' is-on' : ''), label); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(current === v)); b.addEventListener('click', () => pick(v)); g.append(b); });
    return g;
  }

  // ---------- the quick lists under the search ----------
  // The owner, 5 Dec 2026: no University or college (the main search finds it). Start month is back (the owner, 7 Dec 2026): the months
  // of the intake chosen at the top (January: January to March; April/May: April to August; September: September to December).
  // 11 Dec 2026 (the owner: "make it strong"): Qualification, Tuition fee, Scholarship (one press) and Apply by beside them, so a
  // counsellor narrows a student's options without opening All filters.
  const QUICK = [['intake', 'Start month'], ['level', 'Qualification'], ['mode', 'Study mode'], ['fee', 'Tuition fee'], ['sch', 'Scholarship'], ['closing', 'Apply by']]; // English test only inside All filters (the owner, 5 Dec 2026)
  function drawQuick() {
    const box = $('usQuick');
    const p = picks();
    const all = el('button', 'us-all');
    all.type = 'button';
    all.append(svg(ICON.sliders), el('span', '', 'All filters'));
    const total = Object.values(p).reduce((a, b) => a + b, 0);
    if (total) all.append(el('span', 'us-all-n', String(total)));
    all.addEventListener('click', () => { S.pop = ''; openModal('type'); });
    const items = [all];
    QUICK.forEach(([key, label]) => {
      if (key === 'sch') {
        const t = el('button', 'us-pill' + (S.sch ? ' is-on' : ''), S.sch ? 'With a scholarship' : 'Scholarship');
        t.type = 'button';
        t.setAttribute('aria-pressed', String(S.sch));
        t.title = 'Only courses that name a scholarship';
        t.addEventListener('click', (e) => { e.stopPropagation(); setCourseFilter('sch', !S.sch); });
        items.push(t);
        return;
      }
      const wrap = el('span', 'us-pop-wrap');
      const b = el('button', 'us-pill' + (p[key] || S.pop === key ? ' is-on' : ''));
      b.type = 'button';
      b.setAttribute('aria-expanded', String(S.pop === key));
      const chosen = key === 'fee' && S.fee ? feeLabel(S.fee).replace(' a year', '').replace(/ \(.*\)$/, '') : key === 'closing' && S.closing ? `Apply by ${CLOSING.find(([v]) => v === S.closing)[1].toLowerCase()}` : '';
      b.append(el('span', '', chosen || (p[key] && key !== 'fee' && key !== 'closing' ? `${label} · ${p[key]}` : label)), svg(ICON.down));
      b.addEventListener('click', (e) => { e.stopPropagation(); S.pop = S.pop === key ? '' : key; drawQuick(); });
      wrap.append(b);
      if (S.pop === key) wrap.append(popover(key, label));
      items.push(wrap);
    });
    box.replaceChildren(...items);
  }
  function popover(key, label) {
    const pop = el('div', 'us-pop');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', label);
    pop.addEventListener('click', (e) => e.stopPropagation());
    pop.append(el('p', 'us-pop-title', label));
    const body = el('div', 'us-pop-body');
    const fill = () => {
      if (key === 'english') body.replaceChildren(englishPanel());
      else body.replaceChildren(optionList(OPTS[key](), key === 'uni' ? 'is-scroll' : ''));
      if (key === 'fee') body.append(el('p', 'us-pop-note', withCourses() ? 'The lowest yearly fee each course gives; a course with no fee given is left out.' : 'Choosing a fee shows the courses, each with its fee.'));
    };
    if (key === 'uni') {
      const f = findBox(ICON.search, 'Type a name', S.uniFind, (v) => { S.uniFind = v; fill(); });
      pop.append(f);
    }
    fill();
    pop.append(body);
    const foot = el('div', 'us-pop-foot');
    const clear = el('button', 'us-link', 'Clear');
    clear.type = 'button';
    clear.addEventListener('click', () => { if (key === 'english') S.eng = { test: '', overall: '', band: '' }; else if (key === 'fee' || key === 'closing') S[key] = ''; else S[{ mode: 'modes', uni: 'unis', intake: 'intakes', level: 'levels' }[key]] = []; render(); });
    const done = el('button', 'us-done', 'Done');
    done.type = 'button';
    done.addEventListener('click', () => { S.pop = ''; drawQuick(); });
    foot.append(clear, done);
    pop.append(foot);
    return pop;
  }
  function findBox(icon, placeholder, value, onInput, extra) {
    const l = el('label', 'us-find');
    l.append(svg(icon));
    const i = el('input');
    i.value = value;
    i.placeholder = placeholder;
    i.setAttribute('aria-label', placeholder);
    i.autocomplete = 'off';
    i.addEventListener('input', () => onInput(i.value));
    l.append(i);
    if (extra) l.append(extra);
    return l;
  }
  document.addEventListener('click', () => { if (S.pop) { S.pop = ''; drawQuick(); } });

  // ---------- the chosen filters ----------
  function drawChips() {
    const chips = [];
    const add = (label, remove) => chips.push([label, remove]);
    const drop = (key, v) => () => { S[key] = S[key].filter((x) => x !== v); render(); };
    [['types'], ['intakes'], ['modes'], ['levels'], ['subjects'], ['countries'], ['regions', ', England'], ['unis']].forEach(([key, tail]) => S[key].forEach((v) => add(v + (tail || ''), drop(key, v))));
    if (S.here) add((S.radius ? `Within ${S.radius} miles of ` : 'Near ') + S.here.name, () => { S.here = null; S.place = ''; S.radius = ''; $('usPlace').value = ''; $('usRadius').value = ''; if (S.sort === 'near') S.sort = 'deadline'; render(); });
    if (S.fee) add(feeLabel(S.fee), () => { S.fee = ''; render(); });
    if (S.sch) add('With a scholarship', () => { S.sch = false; render(); });
    if (S.closing) add(`Apply by ${CLOSING.find(([v]) => v === S.closing)[1].toLowerCase()}`, () => { S.closing = ''; render(); });
    if (S.eng.test && Number(S.eng.overall) > 0) add(`${ENG_TESTS.find(([k]) => k === S.eng.test)[1]} ${S.eng.overall} overall${Number(S.eng.band) > 0 ? `, lowest band ${S.eng.band}` : ''}`, () => { S.eng = { test: '', overall: '', band: '' }; render(); });
    const box = $('usChips');
    box.hidden = !chips.length;
    if (!chips.length) { box.replaceChildren(); return; }
    const out = [el('span', 'us-chips-label', 'Selected')];
    chips.forEach(([label, remove]) => {
      const c = el('span', 'us-chip', label);
      const x = el('button', 'us-chip-x');
      x.type = 'button';
      x.setAttribute('aria-label', 'Remove ' + label);
      x.append(svg(ICON.x));
      x.addEventListener('click', remove);
      c.append(x);
      out.push(c);
    });
    const clear = el('button', 'us-link', 'Clear all');
    clear.type = 'button';
    clear.addEventListener('click', clearAll);
    out.push(clear);
    box.replaceChildren(...out);
  }
  function clearAll() { blank(); $('usPlace').value = ''; $('usRadius').value = ''; $('usBad').hidden = true; render(); }

  // ---------- the bar above the cards ----------
  function drawBar(rows) {
    const bar = $('usBar');
    bar.hidden = !loadedOnce || !list.length;
    if (bar.hidden) return;
    const items = [];
    // Universities or Courses (11 Dec 2026): the same filters; Courses lists every course of the intake under its university.
    const view = el('div', 'us-seg us-view');
    view.setAttribute('role', 'radiogroup');
    view.setAttribute('aria-label', 'Show');
    [['unis', 'Universities'], ['courses', 'Courses']].forEach(([v, label]) => {
      const b = el('button', 'us-seg-b' + (S.view === v ? ' is-on' : ''), label);
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(S.view === v));
      b.addEventListener('click', () => setView(v));
      view.append(b);
    });
    if (!BACKUP) items.push(view); // a backup is read as it was kept: its universities only
    const openN = list.filter(passes('open')).filter((u) => !u.closed).length;
    const open = el('button', 'us-mine us-open' + (S.openOnly ? ' is-on' : ''));
    open.type = 'button';
    open.setAttribute('aria-pressed', String(S.openOnly));
    open.title = S.openOnly ? 'Showing only places still open for applications. Press to show the closed ones too.' : 'Press to show only places still open for applications.';
    open.append(svg(ICON.tick), el('span', '', 'Open for applications'), el('span', 'us-mine-n', String(openN)));
    open.addEventListener('click', () => { S.openOnly = !S.openOnly; try { localStorage.setItem('sr360UnisOpenOnly', S.openOnly ? '1' : '0'); } catch (e) { /* this visit only */ } render(); });
    items.push(open);
    const soonN = list.filter(passes('page')).filter(soonOf).length;
    const soon = el('button', 'us-soon' + (S.soon ? ' is-on' : ''));
    soon.type = 'button';
    soon.setAttribute('aria-pressed', String(S.soon));
    soon.append(el('span', 'us-soon-dot'), el('span', '', 'Closing in 14 days'), el('span', 'us-soon-n', String(soonN)));
    soon.addEventListener('click', () => { S.soon = !S.soon; render(); });
    items.push(soon);
    if (mine) {
      const n = list.filter((u) => mine[u.id]).length;
      if (n || S.onlyMine) {
        const b = el('button', 'us-mine' + (S.onlyMine ? ' is-on' : ''));
        b.type = 'button';
        b.setAttribute('aria-pressed', String(S.onlyMine));
        b.append(el('span', '', 'With your students'), el('span', 'us-mine-n', String(n)));
        b.addEventListener('click', () => { S.onlyMine = !S.onlyMine; render(); });
        items.push(b);
      }
    }
    if (elig && forStudent) {
      const n = list.filter(passes('page')).filter((u) => elig.status[u.id] === 'yes').length;
      const b = el('button', 'us-mine us-elig' + (S.eligible ? ' is-on' : ''));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(S.eligible));
      b.append(el('span', '', `Eligible for ${firstName(forStudent.name)}`), el('span', 'us-mine-n', String(n)));
      b.addEventListener('click', () => { S.eligible = !S.eligible; render(); });
      items.push(b);
    }
    items.push(el('span', 'us-grow'));
    // Courses: how many courses at how many universities (a university naming the intake with no course list is counted apart).
    const teach = S.view === 'courses' ? rows.filter(inSearch) : [];
    const nCourses = teach.reduce((n, u) => n + u.courses.length, 0);
    const plural = (n, one, many) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
    if (waitingCourses()) items.push(el('span', 'us-total', 'Loading courses…'));
    else if (S.view === 'courses') items.push(el('span', 'us-total', `${plural(nCourses, 'course', 'courses')} at ${plural(teach.length, 'university', 'universities')}${rows.length > teach.length ? ` · ${rows.length - teach.length} more without a course list` : ''}`));
    else items.push(el('span', 'us-total', `${rows.length} ${rows.length === 1 ? 'university' : 'universities'}`));
    const sl = el('label', 'us-sort', 'Sort:');
    const sel = el('select');
    (query ? [['match', 'Best match']] : []).concat([['deadline', 'Closing date']]).concat(S.here ? [['near', 'Nearest first']] : []).concat([['az', 'A to Z']]).forEach(([v, t]) => { const o = el('option', '', t); o.value = v; sel.append(o); });
    sel.value = order() === 'near' && !S.here ? 'deadline' : order();
    sel.addEventListener('change', () => { S.sort = sel.value; S.sortPicked = true; render(); });
    sl.append(sel);
    items.push(sl);
    bar.replaceChildren(...items);
  }

  // ---------- the cards ----------
  function nextLine(u) {
    const n = el('div', 'us-foot');
    if (u.next) {
      const t = el('span', 'us-by');
      t.append('Apply by ', el('b', '', u.next.when));
      n.append(t, el('span', `us-days ${urgency(u.next.days)}`.trim(), left(u.next.days)));
      // 11 Dec 2026: a place with no deadline given is open (the owner: "courses with no deadline shown as open"), not "No open deadline".
    } else n.append(el('span', u.closed ? 'us-none' : 'us-none is-open', u.closed ? `Applications closed${season ? ` for ${season.title}` : ''}` : 'Open · no deadline given'));
    return n;
  }
  const firstName = (name) => String(name || '').split(/\s+/)[0] || 'the student';
  // The student's eligibility answer at this university (version 1.6, from the old finder): Eligible, To check or Not eligible.
  function eligTag(u) {
    const st = elig && elig.status[u.id];
    if (!st) return null;
    const t = el('span', `us-tag us-elig-tag ${STATUS[st][1]}`, STATUS[st][0]);
    if (elig.why[u.id]) t.title = elig.why[u.id];
    return t;
  }
  function mineWords(m) {
    if (m.applications) return `${m.applications} applied, ${m.offers} offer${m.offers === 1 ? '' : 's'}`;
    const n = m.students.filter((x) => x.state === 'chosen').length;
    return n ? `${n} chose it, not applied yet` : `${m.students.length} on record`;
  }
  const TINTS = ['is-t0', 'is-t1', 'is-t2', 'is-t3', 'is-t4'];
  function tags(u) {
    const t = el('div', 'us-tags');
    const e = eligTag(u);
    if (e) t.append(e);
    if (u.kind === 'pathway') t.append(el('span', 'us-tag is-path', 'Pathway college'));
    // No partner to apply through yet (the owner, 5 Dec 2026): NIEC finds a representative before applying there.
    if (u.noPartner) t.append(el('span', 'us-tag is-nopartner', 'No active partner'));
    const a = awayOf(u);
    if (a !== null) t.append(el('span', 'us-tag' + (inside(u) ? ' is-in' : ''), milesText(a) + ' away'));
    if (mine && mine[u.id]) t.append(el('span', 'us-tag is-mine', 'Your students: ' + mineWords(mine[u.id])));
    return t.childNodes.length ? t : null;
  }
  function cover(u, i) {
    const c = el('div', 'us-cover ' + TINTS[i % TINTS.length] + (u.cover ? '' : ' is-blank'));
    const blankArt = () => { c.classList.add('is-blank'); c.append(svg(ICON.campus)); };
    if (u.cover) { const img = el('img'); img.alt = ''; img.referrerPolicy = 'no-referrer'; later(img, small(u.cover, 640)); img.addEventListener('error', () => { img.remove(); blankArt(); }); c.append(img); } else blankArt();
    return c;
  }
  function card(u, i) {
    const a = el('a', 'uni-card us-card');
    a.href = uniHref(u);
    a.append(cover(u, i));
    const body = el('div', 'us-body');
    body.append(mono(u), el('h2', 'us-name', u.name));
    const where = (campusesOf(u)[0] || {}).name;
    body.append(el('div', 'us-meta', [u.city || u.profileCity || where || 'Place not given', u.courseCount ? `${u.courseCount} course${u.courseCount === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ')));
    if (namesIntake(u)) body.append(el('div', 'us-meta us-nocourse', `Starts ${u.intakes.join(' and ')} · course list not given: see the university's website`));
    else if (season && !u.courseCount) body.append(el('div', 'us-meta us-nocourse', `No courses listed for ${season.title} yet`));
    else if (u.intakes && u.intakes.length) body.append(el('div', 'us-meta', 'Starts ' + u.intakes.join(' and ')));
    const t = tags(u);
    if (t) body.append(t);
    if (u.updatedAt && (Date.now() - new Date(u.updatedAt).getTime()) > 90 * 86400000) body.append(el('div', 'updated', 'Last updated ' + when(u.updatedAt) + ', check it'));
    a.append(body, nextLine(u));
    return a;
  }
  // A course search ("nursing"): each place lists its matching courses, so nobody opens university after university (the owner, 17 Nov
  // 2026). Version 1.6: as compact rows across the page (course-rows.js), the same rows as on a university's page: the course (a link to
  // its own page when found), its start months of the intake chosen, length, campus, fee, scholarship, apply by, Share and Shortlist.
  function boardCard(u, i) {
    const R = window.CourseRows;
    const c = el('article', 'uni-card is-board us-card');
    const body = el('div', 'us-body');
    const headRow = el('div', 'us-board-head');
    headRow.append(mono(u));
    const words = el('div', 'us-board-words');
    const name = el('a', 'ub-name us-name', u.name);
    name.href = uniHref(u);
    words.append(name, el('div', 'us-meta', [u.city || u.profileCity, `${u.courses.length} ${query ? 'matching ' : ''}course${u.courses.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')));
    const t = tags(u);
    if (t) words.append(t);
    headRow.append(words, nextLine(u));
    body.append(headRow);
    const SHOW = 3;
    const catOf = (co) => { const P = window.FactPresent; return P.LEVEL_ORDER.includes(co.level) ? co.level : (P.levelOf(co.course, co.level) || ''); };
    const wanted = forStudent ? LEVEL_CATS[forStudent.level] || [] : [];
    // A course is built as a row only when it is in sight: the first three, and the rest when "Show all" is pressed. A short search
    // ("a", "nursing") matches thousands of courses; building every row at once (about 98,000 elements for "a") froze the page for
    // seconds and, on an ordinary laptop, drew it without its styles (the owner, 6 Dec 2026).
    const order = u.courses.map((co, n) => ({ co, n, closed: courseClosed(u, co), days: courseDays(u, co) }));
    // Closed courses last; in the Courses view the nearest apply-by first (a course with no date after those with one).
    order.sort((a, b) => a.closed - b.closed || (S.view === 'courses' && !query ? ((a.days === null || a.days < 0 ? 1e6 : a.days) - (b.days === null || b.days < 0 ? 1e6 : b.days)) : 0) || a.n - b.n);
    const build = ({ co }) => {
      const cat = catOf(co);
      // A pathway college's degree is reached through its programme: "IY1, then this degree" (version 1.6, D1).
      const level = SHORT_LEVEL[cat] || cat || co.level || '';
      const shown = co.progression && window.Levels.PATHWAY_LEVELS.includes(cat) ? window.Levels.rowLabel(cat, co.course) : level;
      const days = courseDays(u, co);
      const extra = [];
      const st = elig && elig.status[u.id];
      if (st && wanted.includes(cat)) extra.push({ text: STATUS[st][0], cls: `us-elig-tag ${STATUS[st][1]}`, title: elig.why[u.id] || '' });
      const intake = window.FactPresent.rowIntake(co.intakes, u.intakes, season);
      // The date the row shows is the date Share gives (version 1.6, fix round 2).
      const applyBy = co.deadline || (u.next ? u.next.when : '');
      const P = window.FactPresent;
      const sch = P.plainMoney(co.scholarship);
      const actions = team ? window.ShortlistFor.button({ universityId: u.id, university: u.name, course: co.course, full: co.full || '', intake, level: level || '', fee: P.plainMoney(co.fee), scholarship: sch, duration: P.courseYears(co.duration), location: co.campus || '', deadline: applyBy, link: co.link || '' }) : null;
      // 11 Dec 2026: the entry requirement in short (IELTS and the academic line) and, for Admin and the Manager, the route NIEC applies
      // through (u.route, given by the server to them only); a course with no date reads "Open · no deadline given".
      return R.row({ name: co.course, link: co.link || '', level: shown, starts: window.IntakeWindow.short((co.intakes || []).join(', ')) || window.IntakeWindow.short(intake), length: co.duration, campus: co.campus || u.city || u.profileCity || '', fee: co.fee, scholarship: sch, scholarshipFull: sch && sch !== String(co.scholarship || '').trim() ? co.scholarship : '', applyBy, byNote: 'Open · no deadline given', state: u.closed ? 'closed' : R.stateOf(days), tags: extra, entry: co.entry || '', route: u.route || '', actions });
    };
    const open = expanded.has(u.id);
    const rows = (open ? order : order.slice(0, SHOW)).map(build);
    const list = el('div', 'us-crows');
    const tbl = R.table(`Courses at ${u.name}`, rows);
    list.append(R.head(), tbl);
    body.append(list);
    if (u.courses.length > SHOW && !open) {
      const more = el('button', 'us-link ub-more', `Show all ${u.courses.length}`);
      more.type = 'button';
      more.addEventListener('click', () => {
        expanded.add(u.id);
        const rest = order.slice(SHOW).map(build);
        tbl.append(...rest);
        more.remove();
      });
      body.append(more);
    }
    c.append(body);
    c.dataset.i = String(i);
    return c;
  }
  function skeletons() {
    $('cards').replaceChildren(...Array.from({ length: 8 }, () => {
      const c = el('div', 'uni-card skeleton us-card');
      c.setAttribute('aria-hidden', 'true');
      c.append(el('span', 'ui-skeleton line-lg'), el('span', 'ui-skeleton line-sm'), el('span', 'ui-skeleton line-chip'));
      return c;
    }));
  }

  // ---------- the UK map ----------
  const K = 60, COS = Math.cos(54.5 * Math.PI / 180), LON0 = -8.6, LAT0 = 59.4;
  const base = (lat, lon) => [(lon - LON0) * COS * K, (LAT0 - lat) * K];
  const BW = (2.0 - LON0) * COS * K, BH = (LAT0 - 49.8) * K;
  let mapSeq = 0;
  function drawMap(W, H) {
    const id = 'usMap' + (++mapSeq);
    const fit = Math.min(W / BW, H / BH) * 0.96;
    const R = S.here && S.radius ? (+S.radius / 69.05) * K : 0;
    let z = fit, c = [BW / 2, BH / 2];
    if (S.here) { c = base(S.here.lat, S.here.lon); z = R ? Math.min(W, H) / (R * 2 * 1.75) : fit * 2.4; }
    z = Math.max(fit, Math.min(fit * 9, z * S.zoom));
    if (z <= fit * 1.001) c = [BW / 2, BH / 2];
    const P = (lat, lon) => { const b = base(lat, lon); return [(b[0] - c[0]) * z + W / 2, (b[1] - c[1]) * z + H / 2]; };
    const ring = (pts) => pts.map((p, i) => { const xy = P(p[1], p[0]); return (i ? 'L' : 'M') + xy[0].toFixed(1) + ' ' + xy[1].toFixed(1); }).join(' ') + 'Z';
    const hx = S.here ? P(S.here.lat, S.here.lon) : [0, 0];
    const rpx = R * z;
    const box = el('div', 'us-map');
    box.style.width = W + 'px';
    box.style.height = H + 'px';
    const art = `<svg width="${W}" height="${H}" class="us-map-art" aria-hidden="true"><defs><filter id="${id}l" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="1.5" stdDeviation="2.5" flood-color="#4a6a8a" flood-opacity=".22"/></filter><radialGradient id="${id}r"><stop offset="0%" stop-color="#0071e3" stop-opacity=".04"/><stop offset="100%" stop-color="#0071e3" stop-opacity=".16"/></radialGradient></defs>`
      + `<path class="us-map-ie" d="${ring(Places.OUTLINE.ireland)}"/><path class="us-map-land" d="${Places.OUTLINE.land.map(ring).join(' ')}" filter="url(#${id}l)"/>`
      + (rpx ? `<circle cx="${hx[0].toFixed(1)}" cy="${hx[1].toFixed(1)}" r="${rpx.toFixed(1)}" fill="url(#${id}r)" stroke="#0071e3" stroke-width="2"/>` : '') + '</svg>';
    box.insertAdjacentHTML('beforeend', art); // numbers worked out here and the fixed outline, no data from outside
    const at = (cls, x, y) => { const s = el('span', cls); s.style.left = x + 'px'; s.style.top = y + 'px'; return s; };
    // One mark for each town: a red pin with how many places are there when the town is inside the circle, a small dot when it is
    // not. A town on top of the student's place sits just above the blue dot, so neither hides the other.
    const marks = [];
    towns(list.filter(passes('radius'))).forEach((g) => {
      const xy = P(g.town.lat, g.town.lon);
      let x = xy[0], y = xy[1];
      if (S.here && Math.hypot(x - hx[0], y - hx[1]) < 18) { x = hx[0]; y = hx[1] - 26; }
      if (x < -20 || y < -20 || x > W + 20 || y > H + 20) return;
      const m = at(g.inside ? 'us-pin' + (g.places.length > 9 ? ' is-wide' : '') : 'us-dot' + (S.here && S.radius ? '' : ' is-red'), x, y);
      m.title = `${g.town.name}: ${g.places.map((u) => u.name).join(', ')}` + (S.here ? ` (${milesText(g.away)})` : '');
      if (g.inside) { m.textContent = String(g.places.length); m.style.zIndex = String(10 + Math.min(40, g.places.length)); }
      marks.push({ x, y, m });
    });
    // Big cities, where they do not sit on a pin or the student's place.
    Places.OUTLINE.cities.forEach((t) => {
      const [x, y] = P(t.lat, t.lon);
      if (x < 10 || x > W - 90 || y < 16 || y > H - 56) return;
      if (S.here && Math.hypot(x - hx[0], y - hx[1]) < 40) return;
      if (marks.some((p) => p.y > y - 16 && p.y < y + 16 && p.x > x - 14 && p.x < x + 80)) return;
      const name = at('us-city', x, y);
      name.textContent = t.name;
      box.append(name);
    });
    if (rpx) { const l = at('us-ring', hx[0], hx[1] - rpx); l.textContent = `${S.radius} miles`; box.append(l); }
    marks.forEach((p) => box.append(p.m));
    if (S.here) { box.append(at('us-halo', hx[0], hx[1]), at('us-here', hx[0], hx[1])); const l = at('us-here-name', hx[0], hx[1]); l.textContent = S.here.name; box.append(l); }
    const zoom = el('div', 'us-zoom');
    [['+', 'Zoom in', () => { S.zoom = Math.min(6, S.zoom * 1.6); }], ['−', 'Zoom out', () => { S.zoom = Math.max(0.01, S.zoom / 1.6); }], [ICON.fit, 'Show all of the UK', () => { S.zoom = 0.01; }]].forEach(([t, label, f]) => {
      const b = el('button', 'us-zoom-b');
      b.type = 'button';
      b.setAttribute('aria-label', label);
      if (t.startsWith('<')) b.append(svg(t)); else b.textContent = t;
      b.addEventListener('click', () => { f(); drawResults(shown()); if (S.modal) drawModal(); });
      zoom.append(b);
    });
    box.append(zoom);
    const perMile = (K / 69.05) * z;
    const step = [5, 10, 20, 25, 50, 100, 200].find((m) => m * perMile >= 60) || 200;
    const scale = el('div', 'us-scale');
    const bar = el('span', 'us-scale-bar');
    bar.style.width = Math.round(step * perMile) + 'px';
    scale.append(el('span', '', `${step} miles`), bar);
    box.append(scale);
    return box;
  }
  // The places grouped by town: a place with several campuses under the one nearest the student (else its first). Nearest town first.
  function towns(rows) {
    const by = new Map();
    rows.forEach((u) => { const all = campusesOf(u); const t = S.here && all.length > 1 ? all.slice().sort((p, q) => Places.miles(S.here, p) - Places.miles(S.here, q))[0] : all[0]; if (!t) return; if (!by.has(t.name)) by.set(t.name, { town: t, places: [], away: S.here ? Places.miles(S.here, t) : 0 }); by.get(t.name).places.push(u); });
    return [...by.values()].map((g) => Object.assign(g, { inside: g.places.some(inside) })).sort((a, b) => a.away - b.away);
  }
  function mapTitle() {
    if (!S.here) return 'Choose a town or postcode';
    const n = list.filter(passes('')).filter(inside).length;
    return S.radius ? `${n} ${n === 1 ? 'university' : 'universities'} within ${S.radius} miles` : `Near ${S.here.name}`;
  }
  function mapPanel(W, H, withChange) {
    const out = el('div', 'us-mappanel');
    const head = el('div', 'us-map-head');
    head.append(el('b', '', mapTitle()));
    if (withChange) { const ch = el('button', 'us-link', 'Change'); ch.type = 'button'; ch.addEventListener('click', () => openModal('where')); head.append(ch); }
    out.append(head, drawMap(W, H));
    // Under the map: the towns inside the circle, with how many places each and how far.
    const near = towns(list.filter(passes('')).filter(inside));
    if (near.length) {
      const ol = el('ol', 'us-near');
      near.slice(0, 6).forEach((g) => { const li = el('li'); li.append(el('span', 'us-near-n', String(g.places.length)), el('span', 'us-near-name', g.town.name), el('span', 'us-near-mi', milesText(g.away))); ol.append(li); });
      out.append(ol);
      if (near.length > 6) out.append(el('p', 'us-near-more', `and ${near.length - 6} more ${near.length - 6 === 1 ? 'town' : 'towns'}`));
    }
    return out;
  }

  // ---------- the results ----------
  function drawResults(rows) {
    const box = $('cards');
    const board = withCourses() && rows.some((u) => u.courses && u.courses.length);
    const withMap = Boolean(S.here) && loadedOnce;
    $('usResults').classList.toggle('has-map', withMap);
    const mc = $('usMapCard');
    mc.hidden = !withMap;
    if (withMap) mc.replaceChildren(mapPanel(348, 470, true));
    box.classList.toggle('is-board', board);
    if (!rows.length) {
      const empty = el('div', 'ui-empty us-empty');
      empty.append(el('strong', '', list.length ? 'No university matches' : query ? 'No university matches' : 'No universities yet'),
        el('span', '', season && list.length && !list.some(hasCourses) ? `No university has courses listed for ${season.title} yet. Change the intake at the top.` : list.length ? 'Remove a filter, choose a longer distance, or try another course.' : query ? 'Try a university name, a city or a course such as "data science".' : 'The universities appear here after the first automatic reading.'));
      const closedHidden = S.openOnly ? list.filter(passes('open')).filter((u) => u.closed).length : 0;
      if (closedHidden) { const c = el('button', 'us-done', `Show ${closedHidden} closed ${closedHidden === 1 ? 'university' : 'universities'} too`); c.type = 'button'; c.addEventListener('click', () => { S.openOnly = false; try { localStorage.setItem('sr360UnisOpenOnly', '0'); } catch (e) { /* this visit only */ } render(); }); empty.append(c); }
      if (Object.values(picks()).some(Boolean) || S.soon || S.onlyMine || S.eligible) { const b = el('button', 'us-done', 'Clear all filters'); b.type = 'button'; b.addEventListener('click', () => { S.soon = false; S.onlyMine = false; S.eligible = false; clearAll(); }); empty.append(b); }
      box.replaceChildren(empty);
      return;
    }
    box.replaceChildren(...rows.map((u, i) => (board && u.courses && u.courses.length ? boardCard(u, i) : card(u, i))));
    // The universities with no course for the intake chosen: said once, under the cards, with a press to show them too.
    const empty = season ? list.filter(passes('empty')).filter((u) => !hasCourses(u)).length : 0;
    if (empty) {
      const line = el('div', 'us-hidden-line');
      line.append(el('span', '', S.noCourses ? `${empty} ${empty === 1 ? 'university has' : 'universities have'} no courses listed for ${season.title} yet (shown above).`
        : `${empty} more ${empty === 1 ? 'university has' : 'universities have'} no courses listed for ${season.title} yet.`));
      const b = el('button', 'us-link', S.noCourses ? 'Hide them' : 'Show them');
      b.type = 'button';
      b.addEventListener('click', () => { S.noCourses = !S.noCourses; render(); });
      line.append(b);
      box.append(line);
    }
  }

  // ---------- All filters ----------
  // The owner, 5 Dec 2026: no Start month, University or college or Application deadline; an English test filter instead.
  const TABS = [['type', 'Type', 'Universities, pathway colleges, or both.'], ['intake', 'Start month', 'Courses starting in the months chosen, within the intake at the top.'], ['mode', 'Study mode', 'Full-time study, as a student visa needs.'],
    ['level', 'Qualification', 'The level the student will study at.'], ['subject', 'Subject', 'Places that teach any of the subjects chosen.'],
    ['english', 'English test', ''],
    ['where', 'Location and distance', 'Country, region, and how far the student can travel.']];
  let modalLast = null;
  function openModal(tab) { modalLast = document.activeElement; S.modal = true; S.tab = tab; drawModal(); const first = $('usModal').querySelector('.us-tab.is-on'); if (first) first.focus(); }
  function closeModal() { S.modal = false; $('usModal').hidden = true; $('usModal').replaceChildren(); document.body.classList.remove('us-locked'); if (modalLast && modalLast.focus) modalLast.focus(); }
  function drawModal() {
    const wrap = $('usModal');
    wrap.hidden = false;
    document.body.classList.add('us-locked');
    const p = picks();
    const shade = el('div', 'us-shade');
    shade.addEventListener('click', closeModal);
    const dlg = el('div', 'us-modal');
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-label', 'All filters');
    const head = el('div', 'us-modal-head');
    const x = el('button', 'us-modal-x');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close');
    x.append(svg(ICON.close));
    x.addEventListener('click', closeModal);
    const n = shown().length;
    head.append(el('h2', '', 'All filters'), el('span', 'us-modal-n', `${n} ${n === 1 ? 'university' : 'universities'}`), x);
    const nav = el('nav', 'us-tabs');
    nav.setAttribute('aria-label', 'Filter groups');
    TABS.forEach(([key, label]) => {
      const b = el('button', 'us-tab' + (S.tab === key ? ' is-on' : ''));
      b.type = 'button';
      if (S.tab === key) b.setAttribute('aria-current', 'true');
      b.append(el('span', '', label));
      if (p[key]) b.append(el('span', 'us-tab-n', String(p[key])));
      b.addEventListener('click', () => { S.tab = key; drawModal(); });
      nav.append(b);
    });
    const pane = el('div', 'us-pane');
    const [, title, help] = TABS.find(([k]) => k === S.tab);
    const intro = [el('h3', '', title), el('p', 'us-pane-help', help)];
    const label = (t) => el('p', 'us-pane-label', t);
    const lists = el('div');
    if (S.tab === 'type') lists.append(optionList(OPTS.type()));
    if (S.tab === 'intake') lists.append(optionList(OPTS.intake()));
    if (S.tab === 'mode') lists.append(optionList(OPTS.mode()));
    if (S.tab === 'level') lists.append(optionList(OPTS.level()));
    if (S.tab === 'english') lists.append(englishPanel());
    if (S.tab === 'deadline') {
      const base = list.filter(passes('closing'));
      lists.append(optionList([['', 'Any time'], ['7', 'Within 7 days'], ['14', 'Within 14 days'], ['30', 'Within 30 days']].map(([v, t]) => ({ label: t, n: base.filter((u) => !v || (u.next && u.next.days <= +v)).length, on: S.closing === v, toggle: () => { S.closing = v; render(); } }))));
    }
    if (S.tab === 'subject' || S.tab === 'uni') {
      const two = el('div', 'us-two');
      const fill = () => { const o = OPTS[S.tab](); const k = Math.ceil(o.length / 2); two.replaceChildren(optionList(o.slice(0, k)), optionList(o.slice(k))); };
      lists.append(findBox(ICON.search, S.tab === 'subject' ? 'Type a subject' : 'Type a university or college', S.tab === 'subject' ? S.subjectFind : S.uniFind, (v) => { if (S.tab === 'subject') S.subjectFind = v; else S.uniFind = v; fill(); }), two);
      fill();
    }
    if (S.tab === 'where') {
      const cols = el('div', 'us-where');
      const leftCol = el('div');
      const use = el('button', 'us-use', 'Use');
      use.type = 'button';
      let typed = S.place;
      const bad = el('p', 'us-bad', 'Town or postcode not found.');
      bad.hidden = true;
      use.addEventListener('click', () => { const f = Places.find(typed); if (typed.trim() && !f) { bad.hidden = false; return; } S.place = typed; S.here = f; S.zoom = 1; $('usPlace').value = typed; if (f) S.sort = 'near'; else if (S.sort === 'near') S.sort = 'deadline'; render(); });
      const fb = findBox(ICON.pin, 'From a town or postcode', S.place, (v) => { typed = v; bad.hidden = true; }, use);
      fb.querySelector('input').setAttribute('list', 'usTowns');
      fb.querySelector('input').addEventListener('keydown', (e) => { if (e.key === 'Enter') use.click(); });
      leftCol.append(label('How far can the student travel?'), fb, bad,
        seg([['', 'Any'], ['10', '10 mi'], ['25', '25 mi'], ['50', '50 mi'], ['100', '100 mi']], S.radius, (v) => { S.radius = v; S.zoom = 1; $('usRadius').value = v; if (v && S.here) S.sort = 'near'; render(); }),
        label('Country'), optionList(OPTS.country()), label('Region in England'), optionList(OPTS.region()));
      const right = el('div', 'us-where-map');
      right.append(mapPanel(372, 450, false));
      cols.append(leftCol, right);
      lists.append(cols);
      intro.length = 0;
      leftCol.prepend(el('h3', '', title), el('p', 'us-pane-help', help));
    }
    pane.append(...intro, lists);
    const body = el('div', 'us-modal-body');
    body.append(nav, pane);
    const foot = el('div', 'us-modal-foot');
    const clear = el('button', 'us-link', 'Clear all');
    clear.type = 'button';
    clear.addEventListener('click', clearAll);
    const show = el('button', 'us-go', `Show ${n} ${n === 1 ? 'result' : 'results'}`);
    show.type = 'button';
    show.addEventListener('click', closeModal);
    foot.append(clear, el('span', 'us-grow'), show);
    dlg.append(head, body, foot);
    const focusedFind = document.activeElement && document.activeElement.closest && document.activeElement.closest('.us-modal .us-find') ? true : false;
    wrap.replaceChildren(shade, dlg);
    if (focusedFind) { const i = dlg.querySelector('.us-find input'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (S.modal) { closeModal(); return; }
    if (S.pop) { S.pop = ''; drawQuick(); }
  });

  // ---------- everything ----------
  function render() {
    const rows = shown();
    drawIntake();
    drawQuick();
    drawChips();
    drawBar(rows);
    $('count').textContent = '';
    if (waitingCourses()) { if (!$('cards').querySelector('.skeleton')) skeletons(); } else drawResults(rows);
    if (S.modal) drawModal();
  }

  async function load() {
    const seq = ++searchSeq;
    try {
      const qs = [query ? 'q=' + encodeURIComponent(query) : '', season ? 'intake=' + encodeURIComponent(season.code) : '', S.view === 'courses' && !BACKUP ? 'courses=1' : ''].filter(Boolean).join('&');
      const withList = S.view === 'courses' && !BACKUP;
      const res = await fetch(API + (qs ? '?' + qs : ''), { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (seq !== searchSeq) return;
      list = data;
      listCourses = withList;
      daysMemo = new WeakMap();
      loadedOnce = true;
      $('msg').textContent = '';
      render();
    } catch (e) {
      if (seq !== searchSeq) return;
      $('msg').textContent = 'Could not load Universities. Please reload the page.';
      $('msg').className = 'msg error';
      if (!loadedOnce) $('cards').replaceChildren();
    }
  }

  // What, Where, How far.
  const search = $('search');
  search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    query = search.value.trim().slice(0, 100);
    $('searchClear').hidden = !search.value;
    searchTimer = setTimeout(load, 180);
  });
  $('searchClear').addEventListener('click', () => { search.value = ''; query = ''; $('searchClear').hidden = true; load(); search.focus(); });
  // Esc in the search box clears it.
  search.addEventListener('keydown', (e) => { if (e.key === 'Escape' && search.value) { e.stopPropagation(); search.value = ''; query = ''; $('searchClear').hidden = true; load(); } });
  const go = () => {
    const typed = $('usPlace').value;
    const f = Places.find(typed);
    $('usBad').hidden = !(typed.trim() && !f);
    if (typed.trim() && !f) return;
    S.place = typed; S.here = f; S.zoom = 1;
    if (f) S.sort = 'near'; else if (S.sort === 'near') S.sort = 'deadline';
    render();
  };
  $('usGo').addEventListener('click', go);
  $('usPlace').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  $('usPlace').addEventListener('input', () => { $('usBad').hidden = true; });
  $('usRadius').addEventListener('change', () => { S.radius = $('usRadius').value; S.zoom = 1; if (S.radius && S.here) S.sort = 'near'; render(); });
  $('usTowns').replaceChildren(...Places.suggestions().map((t) => { const o = el('option'); o.value = t; return o; }));
  // "/" jumps to the search box, like on most sites.
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
      e.preventDefault();
      search.focus();
    }
  });

  // ---------- the intake (version 1.6) ----------
  // The question is drawn in the page in place of the search and the cards; the page top says the intake with Change intake.
  const parts = () => [$('usSearch'), $('usBar'), $('count'), $('usResults'), $('usFor')].filter(Boolean);
  async function chooseIntake(highlight) {
    parts().forEach((x) => { x.dataset.wasHidden = x.hidden ? '1' : ''; x.hidden = true; });
    $('usIntakeBar').replaceChildren();
    const code = await IC.ask($('usIntake'), { highlight, student: forStudent ? { name: forStudent.name, sheet: forStudent.sheet } : null });
    $('usIntake').hidden = true;
    $('usIntake').replaceChildren();
    parts().forEach((x) => { x.hidden = x.dataset.wasHidden === '1'; });
    if (!season || season.code !== code) { S.intakes = []; S.noCourses = false; expanded.clear(); }
    setSeason(IC.season(code));
    window.scrollTo(0, 0);
    return code;
  }
  function drawIntake() {
    const bar = $('usIntakeBar');
    if (!season) { bar.replaceChildren(); return; }
    bar.replaceChildren(IC.bar(season, async () => { await chooseIntake(season.code); skeletons(); if (forStudent) runEligibility(); load(); }));
  }

  // ---------- a student's card, "Find course" (version 1.6) ----------
  // The student, their intake (the sheet's name), level, subject and the details the eligibility check reads, from the card.
  async function readStudent() {
    try {
      const r = await fetch('/api/cards/' + encodeURIComponent(forId), { cache: 'no-store' });
      if (!r.ok) return null;
      const c = await r.json();
      const pp = (c.card && c.card.profile) || {};
      const F = window.CardFields || {};
      const level = (F.OLDER_STUDY_LEVELS && F.OLDER_STUDY_LEVELS[pp.studyLevel]) || pp.studyLevel || '';
      return { id: forId, name: (c.student && c.student.name) || 'the student', sheet: (c.student && c.student.intake) || '', level: LEVEL_FILTER[level] ? level : '', subject: pp.subject || '', profile: pp };
    } catch (e) { return null; }
  }
  // Each university's answer for the student at their level (the old finder's check, eligibility.js): Eligible, To check, Not eligible.
  async function runEligibility() {
    elig = null;
    if (!forStudent || !forStudent.level) return;
    const pp = forStudent.profile;
    try {
      const r = await fetch('/api/eligibility', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level: forStudent.level, grade: pp.grade || '', gap: pp.gapYears || '', test: pp.englishTest || '', score: pp.englishScore || '', band: pp.englishBand || '', subject: '', intake: season ? season.code : '' }) });
      if (!r.ok) return;
      const d = await r.json();
      elig = { status: {}, why: {} };
      (d.results || []).forEach((x) => { elig.status[x.id] = x.status; elig.why[x.id] = (x.reasons || []).map((y) => y.text).join('\n'); });
      if (loadedOnce) render();
    } catch (e) { elig = null; }
  }
  function drawFor() {
    let bar = $('usFor');
    if (!forStudent) { if (bar) bar.remove(); return; }
    if (!bar) { bar = el('section', 'us-for no-print'); bar.id = 'usFor'; bar.setAttribute('aria-label', 'The student'); $('usSearch').before(bar); }
    const words = el('div', 'us-for-words');
    words.append('Finding courses for ', el('b', '', forStudent.name));
    const bits = [season ? season.title : '', forStudent.level || 'No study level on the card'].filter(Boolean);
    words.append(el('span', 'us-for-bits', ` · ${bits.join(' · ')}`));
    const open = el('a', 'us-link us-for-card', 'Open the card');
    open.href = '/student?id=' + encodeURIComponent(forStudent.id);
    open.target = '_blank'; open.rel = 'noopener';
    const stop = el('button', 'us-for-stop', 'Stop');
    stop.type = 'button';
    stop.title = 'Stop finding courses for this student';
    stop.addEventListener('click', async () => {
      // The shortlist's own Stop (fact-finder.js) asks what to do with courses not yet given to the Application Team.
      if (window.ShortlistFor && window.ShortlistFor.current && window.ShortlistFor.current()) {
        await window.ShortlistFor.stop();
        if (window.ShortlistFor.current()) return; // the person pressed Cancel
      }
      forStudent = null; elig = null; S.eligible = false;
      try { const u = new URL(location.href); u.searchParams.delete('for'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (e) { /* the address stays */ }
      drawFor();
      render();
    });
    bar.replaceChildren(svg('<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>'), words, el('span', 'us-grow'), open, stop);
  }

  async function begin() {
    if (BACKUP) { skeletons(); drawQuick(); load(); return; }
    if (forId) {
      forStudent = await readStudent();
      if (forStudent) {
        // The card's level and subject, chosen as filters (they can be taken off like any other).
        if (forStudent.level) S.levels = [LEVEL_FILTER[forStudent.level]];
        if (forStudent.subject) S.subjects = window.FactPresent.subjectsOf(forStudent.subject).slice(0, 2);
      }
    }
    // The intake: from the address, else the student's own intake (11 Dec 2026: Find course opens on the intake the student is in, with
    // Change intake at the top; the question only when the card's intake is not one read), else the one chosen in this tab, else the
    // question. Find course shows the courses (the Courses view), each with its fee, date and entry requirement.
    let code = new URLSearchParams(location.search).get('intake');
    const own = forStudent ? window.IntakeWindow.fromSheet(forStudent.sheet) : '';
    if (forStudent) { S.view = 'courses'; }
    code = IC.season(code) ? code : (forStudent ? (own && IC.season(own) ? own : '') : IC.current());
    if (code) { IC.remember(code); setSeason(IC.season(code)); } else await chooseIntake(forStudent ? window.IntakeWindow.fromSheet(forStudent.sheet) : '');
    drawFor();
    skeletons();
    drawQuick();
    if (forStudent) runEligibility();
    load();
  }
  begin();
  // Who is signed in, asked once for both uses below.
  const meP = BACKUP ? Promise.resolve(null) : fetch('/api/me', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!BACKUP && window.TeamRules) {
    meP.then(async (me) => {
      if (!me || !window.TeamRules.ownTeamBranch(me)) return;
      const r = await fetch('/api/branch-universities', { cache: 'no-store' });
      if (!r.ok) return;
      mine = (await r.json()).universities;
      if (loadedOnce) render();
    }).catch(() => {});
  }
  // Shortlisting from a course search, and for a student from their card (?for=ID: fact-finder.js reads the student from the address).
  if (!BACKUP) {
    meP.then(async (me) => {
      if (!me) return;
      if (window.ShortlistFor && window.ShortlistFor.useMe) window.ShortlistFor.useMe(me);
      // An agent shortlists for its own students (answer 84); every other read-only account only looks.
      if (window.ShortlistFor && (me.role === 'agent' || !(window.TeamRules && window.TeamRules.isReadOnly(me)))) {
        await window.ShortlistFor.ready();
        team = true;
        window.ShortlistFor.tray();
        window.ShortlistFor.onChange(render);
        if (loadedOnce) render();
      }
    }).catch(() => {});
  }
})();

// A line under the search when the weekly check of the course pages has warnings (the details are on each university's page).
fetch('/api/course-watch', { cache: 'no-store' }).then((r) => r.json()).then((r) => {
  if (!r.summary || !r.summary.warnings) return;
  const count = document.getElementById('count');
  const note = document.createElement('div');
  note.className = 'p-notice warn';
  note.textContent = `${r.summary.warnings} course page${r.summary.warnings === 1 ? '' : 's'} need${r.summary.warnings === 1 ? 's' : ''} a look (gone, renamed or changed).`;
  count.parentNode.insertBefore(note, count);
}).catch(() => {});
