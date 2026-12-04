// One name per university (version 1.6, D2; the owner, 4 Dec 2026, answer 30). Every reader and every lookup of a university by its
// name uses this one rule: Universities (facts.js: a partner's page, a new page, a renamed page), Apply through (apply-through.js), the
// Navitas reading (navitas-toolkit.js) and the partner names (partner-names.js, `plain`). There were five rules before, each a little
// different, so one university could get two pages and its data was split between them.
//
// Two names are the same university when their words are the same, whatever:
//   the order ("Bangor University" = "University of Bangor"), "the", "of", "at", "in", "&" or "and", punctuation and capitals;
//   "Uni" for University and its usual misspellings ("Univeristy");
//   ", University of London" after a member ("Queen Mary, University of London" = "Queen Mary University of London" = "Queen Mary");
//   a short name everyone uses ("UWE Bristol" = "University of the West of England"; "QMUL", "UEL", "LSBU", ...);
//   a bracket that only shortens or places it ("(BCUIC)", "(Newcastle)", "(Belfast, Derry, Coleraine)");
//   "London" as a campus after the name ("Brunel University London" = "Brunel University"; "Regent College London" = "Regent College";
//   "University of Sunderland in London" and "University of Sunderland London Campus" = "University of Sunderland"),
//   and a town after a comma ("University of the West of England, Bristol").
// They stay apart when the data says they are different places:
//   a university and its own pathway college ("University of Greenwich" and "University of Greenwich International College (UGIC)",
//   "Royal Holloway" and its International Study Centre): "college", "international", "pathway", "ONCAMPUS" and "ISC" are kept;
//   a campus run by another provider ("Ulster University London, Birmingham and Manchester (QA)" and "Ulster University"): the
//   provider's mark (QA, INTO, Kaplan, Navitas) is kept even inside a bracket, and so are the other towns it names.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.UniNames = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  // Lower case, no accents, no apostrophes, "&" as "and", no brackets and no punctuation, without spaces: the plain spelling (the
  // partner names of partner-names.js are compared this way; they are organisations, not universities).
  const fold = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’`]/g, '').replace(/&/g, ' and ');
  const plain = (s) => fold(s).replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, '');

  // A provider's mark, kept even inside a bracket: its campus is another place to apply.
  const MARKS = new Set(['qa', 'into', 'kaplan', 'navitas', 'oncampus', 'isc']);
  // Short names written for a whole university (the word on its own).
  const SHORT = [
    [/\buwe(?:\s+bristol)?\b/g, 'west of england'], [/\bqmul\b/g, 'queen mary'], [/\blsbu\b/g, 'london south bank'], [/\buea\b/g, 'east anglia'],
    [/\buel\b/g, 'east london'], [/\buwl\b/g, 'west london'], [/\buclan\b/g, 'central lancashire'], [/\bntu\b/g, 'nottingham trent'], [/\bmmu\b/g, 'manchester metropolitan'],
    [/\bljmu\b/g, 'liverpool john moores'], [/\buws\b/g, 'west of scotland'], [/\brhul\b/g, 'royal holloway'], [/\bgcu\b/g, 'glasgow caledonian'], [/\baru\b/g, 'anglia ruskin'],
    [/\bysju\b/g, 'york st john'], [/\bucl\b/g, 'university college london'], [/\bkcl\b/g, 'kings college london'],
  ];
  const STOP = new Set(['the', 'of', 'at', 'in', 'and', 'for', 'university', 'campus', 'uk']);
  // Words that alone do not tell one place from another ("University College London" keeps its "London").
  const GENERIC = new Set(['college', 'international', 'london', 'centre', 'school', 'institute']);
  // A compass word before "London" makes it part of the name ("University of West London" is not a London campus of a "West" university).
  const COMPASS = new Set(['east', 'west', 'north', 'south', 'central', 'greater', 'inner', 'outer']);
  const stem = (w) => (w.length > 4 && /s$/.test(w) && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w);

  // The words that make a university's name, in the order written (before the order is put aside).
  function tokens(name, keepTown = false) {
    let s = fold(name);
    // Brackets: only a provider's mark stays ("(QA)"); a short form or a place goes ("(BCUIC)", "(Newcastle)").
    s = s.replace(/[([]([^)\]]*)[)\]]/g, (m, inner) => ` ${(inner.match(/[a-z0-9]+/g) || []).filter((w) => MARKS.has(w)).join(' ')} `);
    // A country after a dash at the end ("International College of Dundee (ICD)-Scotland", "... College - UK").
    s = s.replace(/\s*-\s*(uk|scotland|wales|england|northern ireland)\s*$/, '');
    // A member of the University of London: the member is the university.
    if (!/^\W*(the\s+)?university of london\b/.test(s)) s = s.replace(/,?\s*university of london\b/g, ' ');
    // A town after the last comma ("..., Bristol"): one or two words that are not a university, a college or a centre.
    const parts = s.split(',');
    if (parts.length > 1 && !keepTown) {
      const last = parts[parts.length - 1].trim();
      const w = last.split(/\s+/).filter(Boolean);
      if (w.length && w.length <= 2 && !/universit|college|centre|center|institute|school/.test(last) && !w.some((x) => MARKS.has(x))) s = parts.slice(0, -1).join(',');
    }
    s = s.replace(/\buni\b|\bunivers?i?t?y\b|\buniveristy\b|\bunivercity\b|\buniversty\b|\bunivesity\b/g, 'university').replace(/\bsaint\b|\bst\./g, 'st')
      .replace(/\binternational study cent(?:re|er)\b|\bstudy cent(?:re|er)\b/g, 'isc').replace(/\boncampus(?:\s+[a-z]+)?\s+cent(?:re|er)\b/g, 'oncampus').replace(/\bon campus\b/g, 'oncampus');
    SHORT.forEach(([re, to]) => { s = s.replace(re, to); });
    return s.match(/[a-z0-9]+/g) || [];
  }
  // The words of a university's identity, sorted ("University of Bangor" -> ["bangor"]).
  function words(name, keepTown = false) {
    const t = tokens(name, keepTown);
    // "London" as a campus: at the end (or before a provider's mark or "campus"), right after "University" or "College", or after a word
    // of the university's own name, with or without "in" ("University of Sunderland in London", "University of Cumbria London Campus";
    // fix round 1). It stays where it is part of the name: "University of West London" and "University of East London" (a compass word
    // before it), "University College London", "London Metropolitan University" and "University of London" itself.
    const out = t.filter((w, i) => {
      if (w !== 'london') return true;
      const j = t[i - 1] === 'in' ? i - 2 : i - 1;
      const before = t[j];
      const after = t.slice(i + 1).filter((x) => !MARKS.has(x) && x !== 'campus');
      if (after.length || !before) return true;
      if (before === 'university' || before === 'college') {
        const rest = t.filter((x, k) => k !== i && !STOP.has(x));
        return !rest.some((x) => !GENERIC.has(x)); // only "college" left ("University College London"): London is its name
      }
      return STOP.has(before) || GENERIC.has(before) || COMPASS.has(before) || MARKS.has(before);
    }).filter((w) => !STOP.has(w)).map(stem);
    return [...new Set(out)].sort();
  }
  // The one key of a university's name: two names with the same key are the same university.
  const key = (name) => words(name).join(' ') || plain(name);
  // A name's keys: its key, and its key with the town after its last comma kept, so "St Mary's University, Twickenham" is also
  // "St Mary's University Twickenham" (written without the comma, the town cannot be told from the name).
  const keys = (name) => [...new Set([key(name), words(name, true).join(' ')].filter(Boolean))];
  const meets = (a, b) => { const k = keys(a); return keys(b).some((x) => k.includes(x)); };
  const same = (a, b) => Boolean(String(a || '').trim() && String(b || '').trim()) && meets(a, b);
  // Every name a page is known by: its own and its other names (`aliases`, kept when two pages were merged).
  const namesOf = (u) => [u && u.name, ...((u && Array.isArray(u.aliases)) ? u.aliases : [])].filter(Boolean);
  // The page in `list` that is the university named, else null. The page with exactly that name (whatever its capitals) first, then one
  // with that name among its other names, and only then one whose name is the same university written another way (fix round 1: with
  // two pages of one college in the list, the page a reader wrote under its own name is the one it finds again).
  function find(list, name) {
    const k = keys(name);
    if (!k.length) return null;
    const all = list || [];
    const exact = String(name || '').trim().toLowerCase();
    const isExact = (n) => String(n || '').trim().toLowerCase() === exact;
    const hit = (n) => keys(n).some((x) => k.includes(x));
    return all.find((u) => isExact(u.name)) || all.find((u) => namesOf(u).some(isExact)) || all.find((u) => key(u.name) === k[0])
      || all.find((u) => hit(u.name)) || all.find((u) => namesOf(u).some(hit)) || null;
  }
  // Pairs of pages that are the same university by name (or one's other name): [[a, b]], each pair once, the page listed first first.
  function duplicates(list) {
    const seen = new Map();
    const pairs = [];
    (list || []).forEach((u) => {
      const mine = [...new Set(namesOf(u).flatMap(keys))];
      const hit = mine.map((k) => seen.get(k)).find(Boolean);
      if (hit && hit !== u) pairs.push([hit, u]);
      mine.forEach((k) => { if (!seen.has(k)) seen.set(k, u); });
    });
    return pairs;
  }

  return { plain, words, key, keys, same, find, namesOf, duplicates };
}));
