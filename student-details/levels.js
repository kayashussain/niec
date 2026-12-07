// The course levels, one vocabulary for every reader and every page (version 1.6, D1; the owner, 4 Dec 2026, answer 29). Before this
// there were four lists (fact-present.js, facts.js, card-fields.js and the university page), each reading a level its own way, so the
// same course could be "Undergraduate" on a page and "Foundation" in the search. Used by the Navitas reading (navitas-toolkit.js), the
// page reading (fact-present.js), the Universities search (facts.js), the course rows and the level filters, in Node and in the browser.
//
// The levels, in the owner's order (20 Nov 2026):
//   International Foundation Year (IFP)   a pathway college's foundation: the foundation year, then a 3-year degree (4 years in all)
//   International Year One (IY1)          a pathway college's first year: year one, then years two and three of the degree (3 in all)
//   Foundation or Year One                a degree a pathway college's students progress to where its sheet does not say through
//                                         which of the two (the IFP or the IY1); shown under both filters
//   Undergraduate, Postgraduate           direct entry to a degree at a university
//   Pre-Masters                           a pathway college's Pre-Masters, then the Masters
//   Extended Masters, Masters by Research, PhD, Other courses
//
// A pathway college (Navitas, INTO, Kaplan, ONCAMPUS, a university's international college or study centre) offers only the IFP, the
// IY1 and the Pre-Masters (with the Masters). The degrees named on its page are the degrees a student progresses to, never direct entry:
// a Bachelor is reached through the IFP or the IY1, a Master through the Pre-Masters (`pathwayLevel`).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Levels = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  const IFP = 'International Foundation Year';
  const IY1 = 'International Year One';
  const EITHER = 'Foundation or Year One';
  const PM = 'Pre-Masters';
  const UG = 'Undergraduate';
  const PG = 'Postgraduate';
  // The levels a stored course or level card may hold (facts.js cleanProfile keeps only these), in the owner's order.
  const ORDER = [IFP, IY1, UG, PG, PM, 'Extended Masters', 'Masters by Research', 'PhD', 'Other courses'];
  // The order of the groups on a university's page and in its level filter.
  const LIST_ORDER = [IFP, IY1, EITHER, UG, 'Top-up', PM, PG, 'Extended Masters', 'Masters by Research', 'PhD', 'Other courses'];
  const PATHWAY_LEVELS = [IFP, IY1, EITHER, PM];
  const SHORT = { [IFP]: 'Foundation', [IY1]: 'Year One', [EITHER]: 'Foundation or Year One' };
  const ABBR = { [IFP]: 'IFP', [IY1]: 'IY1', [EITHER]: 'IFP or IY1', [PM]: 'Pre-Masters' };
  // The Universities search's level filter (facts.js searchFacts, universities-page.js): a pathway programme counts as Foundation, Year
  // One or Pre-Masters, never as Undergraduate or Postgraduate.
  const FILTERS = ['Foundation', 'Year One', 'Top-up', 'Undergraduate', 'Pre-Masters', 'Postgraduate', 'Research or PhD'];
  const FILTER_OF = { [IFP]: ['Foundation'], [IY1]: ['Year One'], [EITHER]: ['Foundation', 'Year One'], [UG]: ['Undergraduate'], 'Top-up': ['Top-up'], [PM]: ['Pre-Masters'],
    [PG]: ['Postgraduate'], 'Extended Masters': ['Postgraduate'], 'Masters by Research': ['Research or PhD'], PhD: ['Research or PhD'] };
  // The student card's study levels (card-fields.js STUDY_LEVELS) as the levels above, and back.
  const CARD_LEVELS = { Foundation: [IFP, EITHER], 'International Year 1': [IY1, EITHER], 'Top-up (final year)': [UG], Undergraduate: [UG], 'Pre-Masters': [PM], Postgraduate: [PG, 'Extended Masters'], 'Masters by Research or PhD': ['Masters by Research', 'PhD'] };
  const CARD_OF = {};
  Object.entries(CARD_LEVELS).forEach(([card, list]) => list.forEach((l) => { if (card !== 'Top-up (final year)') CARD_OF[l] = [...(CARD_OF[l] || []), card]; }));
  // The filter names a level is found under ('' or an unknown level: none).
  const filtersOf = (level) => FILTER_OF[level] || [];

  // The three programmes a pathway college offers, by the words that name them: one set of rules for reading a course's level (levelOf),
  // for telling a programme from a degree (isProgramme) and for the programmes a line of a sheet names (programmesIn; fix round 1: the
  // three were written separately and disagreed, so "IMP students" was no programme and "Integrated Masters" was read as the IY1).
  const PROG_RE = {
    pm: /pre-?\s?masters?\b|\bgraduate diploma(?! in law)|incorporated master|integrated master|\bimm\b|\bpmp\b|\bimp\b/i,
    ifp: /year zero|\biyz\b|\bfoundation\b(?! degree)|\bify\b|\bifp\b/i,
    iy1: /year one|year 1\b|first year|\biy1\b|\biyo\b|international year|stage one|level 4 diploma/i,
  };
  const INTEGRATED = /\b(?:meng|mpharm|mchem|mphys|mmath|mmaths|mbiol|msci|mcomp)\b|\bmaster of (?:engineering(?! management)|pharmacy|chemistry|physics|mathematics|maths|biology|biological sciences?|biochemistry|natural sciences?|earth sciences?|computing)\b/;
  // "Post Graduate" and "Post-graduate" written as one word, so a "Post Graduate Diploma" is never read as a "Graduate Diploma" (a
  // pre-masters; fix round 2 of the review of task D).
  const oneWord = (t) => String(t || '').replace(/\bpost[\s-]+graduate\b/gi, 'postgraduate');
  // A course's level from its name (and the partner's level name, `hint`). A pathway ("Foundation Certificate ... transfer to Master of
  // Science ...") is read by what the student starts with, the part before "leading to", "transfer to" or "continue to".
  function levelOf(name, hint = '') {
    const full = oneWord(name).toLowerCase();
    const parts = full.split(/\b(?:leading to|transfer(?:ring)? to|progress(?:ing|ion)? to|continu(?:e|es|ing) to)\b/);
    const head = `${parts[0]} ${String(hint || '').toLowerCase()}`;
    const tail = parts.slice(1).join(' ');
    if (/\bifp or iy1\b|foundation or (?:international )?year one/.test(head)) return EITHER;
    if (/\bphd\b|doctor|doctorate|\bdba\b|\bmphil\b|\bedd\b/.test(head)) return 'PhD';
    if (/\bmres\b|by research|master of research/.test(head)) return 'Masters by Research';
    if (/extended master|enhanced extended|master'?s?\s*\(extended\)/.test(head) || (/\(extended\)/.test(head) && /\bmaster|\bmsc\b|\bma\b|\bmba\b|\bllm\b/.test(head))) return 'Extended Masters';
    // A name that starts with its degree's letters is that degree (fix round 2 of the review of task D: "MSc Foundations in Clinical
    // Psychology" was read as a foundation): a Masters' letters the postgraduate degree, a Bachelor's the undergraduate one. Not when the
    // name joins a programme to it ("BSc Economics with International Foundation Programme" is the foundation, then the degree).
    const joined = /\b(?:with|via|through|including|plus)\s+(?:an?\s+)?(?:integrated\s+)?(?:international\s+)?(?:foundation|year one|year 1\b|iy1|ifp|pre-?\s?masters?)/.test(head);
    // An integrated Masters is an undergraduate degree, entered from school (night review 5, 7 Dec 2026: 243 such courses were filed
    // under Postgraduate, so a Grade 12 student's search missed them and a graduate's showed them): an MEng, MPharm, MChem, MPhys,
    // MMath, MBiol, MSci or MComp, a "Master of Engineering" (not Engineering Management), Pharmacy, Chemistry, Physics, Mathematics,
    // Biology, Biochemistry, Natural or Earth Sciences or Computing, and any Masters with Honours (a Scottish "MA (Hons)"; a taught
    // postgraduate Masters is never "(Hons)").
    if (!joined && (INTEGRATED.test(head) || (/\bmaster|^\s*m[a-z]{1,5}\b/.test(head) && /\(hons\)|\bhonours\b/.test(head)))) return UG;
    if (!joined && /^\s*(?:msc|ma|mba|llm|mpa|mph|med|mfa|pgcert|pgdip)\b/.test(head)) return PG;
    if (!joined && /^\s*(?:bsc|ba|beng|llb|bba|meng|msci|fda|fdsc)\b/.test(head)) return UG;
    // "Graduate Diploma in Law" is a postgraduate law conversion, not a pathway; a "Postgraduate Diploma" is a postgraduate course.
    if (PROG_RE.pm.test(head)) return PM;
    if (/year zero|\biyz\b/.test(head)) return IFP;
    if (PROG_RE.iy1.test(head)) return IY1;
    // "BA Business with Foundation Year" (or "Business with Foundation Year") is a degree with a first foundation year (undergraduate),
    // not a foundation programme.
    if (/with (an? )?(integrated )?foundation year/.test(head)) return UG;
    // A foundation is for school leavers: one that leads to a master's ("Foundation Certificate ... Continue to Integrated Masters -
    // Master of Engineering", "International Foundation Year ... Leading to Master of Physics") leads to an undergraduate integrated
    // master's (MEng, MPhys, MChem, a Scottish MA), so it is the IFP (night review 5, 7 Dec 2026: 791 such courses were filed under
    // Pre-Masters). A Pre-Masters says so in its own words (PROG_RE.pm, above).
    if (PROG_RE.ifp.test(head)) return IFP;
    if (/post[\s-]?graduate|graduate diploma in law|masters_degree|\bmaster|\bmsc\b|\bma\b|\bmba\b|\bllm\b|\bpg\b|\bpgcert|\bpgdip|\bmed\b|\bmpa\b|\bmph\b|graduate_certificate|post_graduate/.test(head)) return PG;
    if (/undergraduate|bachelors_degree|\bbachelor|\bbsc\b|\bba\b|\bbeng\b|\bllb\b|\bhnd\b|top[- ]?up|\bug\b|foundation degree|\bfda\b|\bfdsc\b|\bmeng\b|\bmsci\b|nursing|associate_degree/.test(head)) return UG;
    return '';
  }
  // A course's or a heading's level as one of the student card's study levels (card-fields.js STUDY_LEVELS: Foundation, International
  // Year 1, Top-up (final year), Undergraduate, Pre-Masters, Postgraduate, Masters by Research or PhD), else ''. Read by levelOf above
  // (fix round 1: the course list of the server, course-index.js, and the eligibility finder, eligibility.js, each had a reader of its
  // own), with the few words only those two read: a top-up, nursing and midwifery (undergraduate unless a programme), the partner's
  // "Pathway" (a foundation), research, and degree letters levelOf leaves out (BBA, BN, "(Hons)", MFA, MPH, PGDip, PGCert, MArch).
  const CARD_NAME = { [IFP]: 'Foundation', [EITHER]: 'Foundation', [IY1]: 'International Year 1', 'Top-up': 'Top-up (final year)', [UG]: 'Undergraduate', [PM]: 'Pre-Masters',
    [PG]: 'Postgraduate', 'Extended Masters': 'Postgraduate', 'Masters by Research': 'Masters by Research or PhD', PhD: 'Masters by Research or PhD' };
  function cardLevelOf(name) {
    const t = String(name || '');
    if (/\btop\s*-?\s*up\b|level 6/i.test(t)) return 'Top-up (final year)';
    const own = levelOf(t);
    // Nursing and midwifery are undergraduate only where the name says no other level (fix round 2: "MSc Nursing" is postgraduate).
    if (/nursing|midwif/i.test(t) && (!own || own === UG)) return 'Undergraduate';
    if (/pathway/i.test(t) && ![IFP, IY1, PM, EITHER].includes(own)) return 'Foundation';
    if (own) return CARD_NAME[own] || '';
    if (/\bphd\b|\bmres\b|research|doctor/i.test(t)) return 'Masters by Research or PhD';
    if (/\bmfa\b|\bmph\b|\bpgdip\b|\bpgcert\b/i.test(t) || /\bMArch\b/.test(t)) return 'Postgraduate'; // MArch only as written: the month March is not a degree
    if (/\bbba\b|\bbn\b|\(hons\)/i.test(t)) return 'Undergraduate';
    return '';
  }
  // A heading of a typed course list ("Undergraduate - London", "IY1/3 years courses", "PRE-MASTERS Courses") as its level, for grouping.
  function groupOf(group) {
    const g = String(group || '');
    if (/\bifp or iy1\b|foundation or (?:international )?year one/i.test(g)) return EITHER;
    if (/pre[- ]?master/i.test(g)) return PM;
    if (/foundation/i.test(g)) return 'Foundation';
    if (/year one|iy1|iyo|integrated year/i.test(g)) return IY1;
    if (/top[- ]?up/i.test(g)) return 'Top-up';
    if (/postgrad|master|\bpg\b|mba|msc/i.test(g)) return PG;
    if (/undergrad|bachelor|\bug\b/i.test(g)) return UG;
    return g.replace(/\s*[-\u2013]\s*(london|[A-Z][a-z]+)$/, '').trim() || 'Courses';
  }
  // A level name as one of the levels above ("Foundation" -> International Foundation Year), else ''.
  const canonical = (level) => (LIST_ORDER.includes(level) ? level : level === 'Foundation' ? IFP : levelOf(level));

  // ---- pathway colleges ----
  // A pathway college by its kind on the page, or by its name (one rule for the server and the page; there were two).
  const PATHWAY_NAME = /international college|\bISC\b|international study centre|study centre|oncampus|pathway|\bINTO\b|\bKaplan\b|\bARU College\b|\bThe College\b|\b(ICD|UKIC|UBIC|UGIC|ENUIC|BUIC|ICAS)\b/i;
  const isPathwayCollege = (u) => Boolean(u && ((u.profile && u.profile.type === 'college') || PATHWAY_NAME.test(String(u.name || ''))));
  // A name that is a degree (BSc, MSc, ...), not one of the college's programmes: on a pathway college's page it is a degree the student
  // progresses to.
  const isProgramme = (name) => { const t = oneWord(name); return Object.values(PROG_RE).some((re) => re.test(t)) || /pathway/i.test(t); };
  // A course of a pathway college, read as the programme the student starts on: a programme stays itself; a Bachelor (an undergraduate
  // or top-up degree) is reached through the IFP or the IY1 (which one, when the page's heading does not say, is "Foundation or Year
  // One"); a Master through the Pre-Masters.
  // The programme the course's own name says wins over the level stored when it was read (night review 5: courses read before the
  // fix of levelOf above are stored as Pre-Masters though their names say "Foundation Certificate"; the stored data is not changed).
  function pathwayLevel(level, name = '') {
    const l = canonical(level) || '';
    const own = levelOf(name);
    if ([IFP, IY1, PM].includes(own)) return own;
    if ([IFP, IY1, EITHER, PM].includes(l)) return l;
    if (l === UG || l === 'Top-up' || own === UG) return EITHER;
    // A research Masters (MRes) at a pathway college is reached through the Pre-Masters too (night review 5: UBIC's "Drug Development
    // MRes" was listed as direct entry).
    if ([PG, 'Extended Masters', 'Masters by Research'].includes(l) || [PG, 'Extended Masters', 'Masters by Research'].includes(own)) return PM;
    return l || level || 'Other courses';
  }
  // A course's level as shown and searched (night review 5, 7 Dec 2026): a pathway college's by pathwayLevel; a university's as stored,
  // unless its own name says otherwise where the stored level is a pathway programme ("Master of Science - Foundations of Clinical
  // Psychology" stored as Pre-Masters is a Masters; a foundation stored as Pre-Masters is the IFP). The stored data is not changed.
  // A Masters stored as Postgraduate whose name says it is an integrated (undergraduate) one is Undergraduate, unless the course is
  // shorter than three years (a one-year "Master of Arts in (Hons) Film" is a taught Masters written oddly).
  function courseLevel(level, name = '', college = false, duration = '') {
    if (college) return pathwayLevel(level, name);
    const l = canonical(level) || '';
    if (l === PG) {
      const months = /^(\d+)(?:\s+to\s+\d+)?\s*(months?|years?)\b/i.exec(String(duration || '').trim());
      const short = months && (/year/i.test(months[2]) ? +months[1] * 12 : +months[1]) < 36;
      return !short && levelOf(name) === UG && /\bmaster|^\s*m[a-z]{1,5}\b/i.test(name) ? UG : level;
    }
    if (![IFP, IY1, PM].includes(l)) return level;
    const own = levelOf(name);
    if (!own || own === l || own === EITHER) return level;
    if (l === PM) return own;
    return [PG, 'Extended Masters', 'Masters by Research', 'PhD', PM].includes(own) ? own : level;
  }
  // How long the route is, all told: the IFP 4 years (the foundation year and a 3-year degree), the IY1 3 years (year one, then years two
  // and three of the degree), the Pre-Masters then the Masters. A length the college gives for the programme ("4 years in Scotland") wins.
  function route(level, duration = '') {
    const d = String(duration || '').trim();
    const all = (x) => (/\bin\b/.test(x) ? x : `${x} in all`);
    if (level === IFP) return all(d || '4 years');
    if (level === IY1) return all(d || '3 years');
    if (level === EITHER) return 'IFP 4 years or IY1 3 years in all';
    if (level === PM) return 'Pre-Masters, then the Masters';
    return d;
  }
  // The length shown in a course's row on a pathway college's page, short so the row stays on one line at 1440 (fix round 1: "3 or 4
  // years in all" took three lines); the whole route is in the group's heading and on hover (`route`).
  function rowLength(level, duration = '') {
    if (level === EITHER) return '3 to 4 yrs';
    if (level === PM) return 'PM + Masters';
    return route(level, duration).replace(/\byears?\b/, 'yrs').replace(/\s+in all$/, '');
  }
  // The words under a course on a pathway college's page: "IY1, then this degree"; a programme by its short name.
  function rowLabel(level, name = '') {
    if (!PATHWAY_LEVELS.includes(level)) return SHORT[level] || level || '';
    if (isProgramme(name)) return SHORT[level] || level;
    return level === PM ? 'Pre-Masters, then this Masters' : `${ABBR[level]}, then this degree`;
  }

  // ---- the programmes a line of a pathway college's sheet is about (navitas-toolkit.js, its scholarships) ----
  // "All IY1 courses: 2000 GBP" is the IY1's; "2000 GBP for Foundation, IY1, and PMP" is all three; "1000 GBP for UG" is both routes to a
  // Bachelor (the IFP and the IY1), never only the IY1; "1000 GBP for PG" is the Pre-Masters (at a pathway college the way to a postgraduate
  // degree). A line that names only a Masters or a Bachelor ("Masters progression: ...") is about the degree, not a programme the
  // student starts on: it is filed under none (`deg`), never on the Pre-Masters unless the line says Pre-Masters.
  // The rules of PROG_RE, with the sheet's own short words: "Fdn" the IFP, "Integrated" alone the IY1 (an "Integrated Masters" is the
  // Pre-Masters with the Masters).
  const SHEET_WORDS = { ifp: /\bfdn\b/i, iy1: /\bintegrated\b(?!\s+master)/i, pm: /$^/ };
  function programmesIn(line) {
    const t = oneWord(line);
    const out = new Set(Object.keys(PROG_RE).filter((k) => PROG_RE[k].test(t) || SHEET_WORDS[k].test(t)));
    // A Masters line ("Foundation leading to a Master's") that names a foundation for it is the Pre-Masters only.
    if (out.has('pm') && out.has('ifp') && /master/i.test(t) && !/\bifp\b|\bify\b|foundation\s*(courses|programme|year|,|and|&|\/)/i.test(t)) out.delete('ifp');
    if (/\bug\b|undergrad/i.test(t)) { out.add('ifp'); out.add('iy1'); }
    if (/\bpg\b|postgrad/i.test(t)) out.add('pm');
    if (!out.size && /\bmasters?\b|\bbachelors?\b|\bdegree\b/i.test(t.replace(/pre[- ]?masters?/gi, ''))) out.add('deg');
    return [...out];
  }
  // The programme a level row is ("Foundation (4 years)" -> ifp, "Int'l Year One (IYO)" -> iy1, "Pre-Master (Pathway)" -> pm), else ''.
  const programmeKey = (level) => ({ [IFP]: 'ifp', [IY1]: 'iy1', [PM]: 'pm' }[canonical(level)] || '');

  return { IFP, IY1, EITHER, PM, UG, PG, ORDER, LIST_ORDER, PATHWAY_LEVELS, SHORT, ABBR, FILTERS, FILTER_OF, filtersOf, CARD_LEVELS, CARD_OF, levelOf, cardLevelOf, groupOf, canonical,
    PATHWAY_NAME, isPathwayCollege, isProgramme, pathwayLevel, courseLevel, route, rowLength, rowLabel, programmesIn, programmeKey };
}));
