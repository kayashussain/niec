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

  // A course's level from its name (and the partner's level name, `hint`). A pathway ("Foundation Certificate ... transfer to Master of
  // Science ...") is read by what the student starts with, the part before "leading to" or "transfer to"; a foundation that leads to a
  // master's degree is a pre-masters.
  function levelOf(name, hint = '') {
    const full = String(name || '').toLowerCase();
    const parts = full.split(/\b(?:leading to|transfer(?:ring)? to|progress(?:ing|ion)? to)\b/);
    const head = `${parts[0]} ${String(hint || '').toLowerCase()}`;
    const tail = parts.slice(1).join(' ');
    if (/\bifp or iy1\b|foundation or (?:international )?year one/.test(head)) return EITHER;
    if (/\bphd\b|doctor|doctorate|\bdba\b|\bmphil\b|\bedd\b/.test(head)) return 'PhD';
    if (/\bmres\b|by research|master of research/.test(head)) return 'Masters by Research';
    if (/extended master|enhanced extended|master'?s?\s*\(extended\)/.test(head) || (/\(extended\)/.test(head) && /\bmaster|\bmsc\b|\bma\b|\bmba\b|\bllm\b/.test(head))) return 'Extended Masters';
    // "Graduate Diploma in Law" is a postgraduate law conversion, not a pathway.
    if (/pre-?\s?master|graduate diploma(?! in law)|incorporated master|\bimm\b|\bpmp\b|\bimp\b/.test(head)) return PM;
    if (/year zero|\biyz\b/.test(head)) return IFP;
    if (/year one|year 1\b|first year|\biy1\b|\biyo\b|international year|stage one|level 4 diploma/.test(head)) return IY1;
    // "BA Business with Foundation Year" is a degree with a first foundation year (undergraduate), not a foundation programme.
    if (/foundation(?! degree)|\bify\b|\bifp\b|year zero|\biyz\b/.test(head) && !/with (an? )?(integrated )?foundation year/.test(head)) return /master/.test(tail) || /master/.test(head) ? PM : IFP;
    if (/postgraduate|graduate diploma in law|masters_degree|\bmaster|\bmsc\b|\bma\b|\bmba\b|\bllm\b|\bpg\b|\bpgcert|\bpgdip|\bmed\b|\bmpa\b|\bmph\b|graduate_certificate|post_graduate/.test(head)) return PG;
    if (/undergraduate|bachelors_degree|\bbachelor|\bbsc\b|\bba\b|\bbeng\b|\bllb\b|\bhnd\b|top[- ]?up|\bug\b|foundation degree|\bfda\b|\bfdsc\b|\bmeng\b|\bmsci\b|nursing|associate_degree/.test(head)) return UG;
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
  const isProgramme = (name) => /foundation|year one|year 1\b|\biy1\b|\biyo\b|international year|pre-?\s?master|\bpmp\b|graduate diploma|pathway|\bifp\b|\bify\b/i.test(String(name || ''));
  // A course of a pathway college, read as the programme the student starts on: a programme stays itself; a Bachelor (an undergraduate
  // or top-up degree) is reached through the IFP or the IY1 (which one, when the page's heading does not say, is "Foundation or Year
  // One"); a Master through the Pre-Masters.
  function pathwayLevel(level, name = '') {
    const l = canonical(level) || '';
    if ([IFP, IY1, EITHER, PM].includes(l)) return l;
    const own = levelOf(name);
    if ([IFP, IY1, PM].includes(own)) return own;
    if (l === UG || l === 'Top-up' || own === UG) return EITHER;
    if (l === PG || l === 'Extended Masters' || own === PG || own === 'Extended Masters') return PM;
    return l || level || 'Other courses';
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
  // The length shown in a course's row on a pathway college's page (short: the group's heading gives the whole route).
  function rowLength(level, duration = '') {
    if (level === EITHER) return '3 or 4 years in all';
    if (level === PM) return 'Pre-Masters + Masters';
    return route(level, duration);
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
  const PROGRAMME_RES = { ifp: /\bfoundation\b|\bfdn\b|\bifp\b|\bify\b/i, iy1: /year one|\byear 1\b|\biy1\b|\biyo\b|international year|\bintegrated\b|first year/i, pm: /pre[- ]?masters?\b|\bpmp\b/i };
  function programmesIn(line) {
    const t = String(line || '');
    const out = new Set(Object.keys(PROGRAMME_RES).filter((k) => PROGRAMME_RES[k].test(t)));
    if (/\bug\b|undergrad/i.test(t)) { out.add('ifp'); out.add('iy1'); }
    if (/\bpg\b|postgrad/i.test(t)) out.add('pm');
    if (!out.size && /\bmasters?\b|\bbachelors?\b|\bdegree\b/i.test(t.replace(/pre[- ]?masters?/gi, ''))) out.add('deg');
    return [...out];
  }
  // The programme a level row is ("Foundation (4 years)" -> ifp, "Int'l Year One (IYO)" -> iy1, "Pre-Master (Pathway)" -> pm), else ''.
  const programmeKey = (level) => ({ [IFP]: 'ifp', [IY1]: 'iy1', [PM]: 'pm' }[canonical(level)] || '');

  return { IFP, IY1, EITHER, PM, UG, PG, ORDER, LIST_ORDER, PATHWAY_LEVELS, SHORT, ABBR, FILTERS, FILTER_OF, filtersOf, CARD_LEVELS, CARD_OF, levelOf, groupOf, canonical,
    PATHWAY_NAME, isPathwayCollege, isProgramme, pathwayLevel, route, rowLength, rowLabel, programmesIn, programmeKey };
}));
