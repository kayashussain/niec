// Proper capitals for what the teams type and save (the owner, 11 Dec 2026, answer 86: "whatever my team types and saves anywhere in
// the portal should follow capitalization rules ... clean and organized data rather than mess"). One module for the server (every save
// goes through it there, so every page, import and flow gets it) and for the pages (All Students shows in the cell what will be saved).
//
//   Names and places (`proper`): each word starts with a capital ("sofi devkota" -> "Sofi Devkota", "united kingdom" -> "United Kingdom");
//   the small joining words stay small inside a name ("University of West London"); the known short forms are written properly (UK, BSc,
//   (Hons), IELTS, KC ...); Mc, O' and hyphens are handled ("McDonald", "O'Brien", "Mary-Jane"). Only words typed all small, or ALL IN
//   CAPITALS, are changed: a word typed in mixed case on purpose ("McDonald", "iPhone", "LeBron") is kept. In a university, course or
//   partner name a word in capitals among small letters is a short form (LSBU, UWL) and is kept; a whole name typed in capitals is
//   written properly ("RAM BAHADUR" -> "Ram Bahadur"). A value that matches a known name (a university, partner or course of the
//   lists) whatever its capitals takes that name's exact spelling. Emails, links, phone numbers and words with digits are never changed.
//
//   Notes, remarks and task text (`note`): up to 4 words, every word starts with a capital ("not interested" -> "Not Interested"); a
//   longer note, or a short one that ends as a sentence ("documents complete."), is written as sentences: the first letter of each sentence, " i " as " I ", countries, months, days and the known short
//   forms (ielts -> IELTS). No other word is changed; links, emails and numbers stay exactly as typed.
//
// Dropdown values (stages, NOC, Medical ...) come from fixed lists and are never passed here.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NiecTextCase = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  const list = (s) => s.split(/\s+/).filter(Boolean);
  const byLower = (words) => new Map(words.map((w) => [w.toLowerCase(), w]));

  // Short forms written one way in names, places, universities and courses.
  const SHORT = byLower(list(`UK USA PG UG UAE BSc MSc BA MA MBA BBA BBS BIT BCA PhD LLB MBBS Hons IELTS PTE TOEFL NOC CAS UKVI BRP NIEC SOP MOI LOR
    CV IFP IY1 NEB HSEB SEE SLC ID IT HR AI PGCert PGDip MRes MPhil MEng BEng LLM QA ARUC KC BK GC MSW BSW BEd MEd BHM BBM MCA MPH PGCE
    MArch BArch MFA BFA MSci MPharm BPharm MBChB DPhil GCSE UCAS VFS ATAS NHS OIEG LSBU UWL UEL UCLan BPP INTO ISC IOE TU KU PU GPA
    SI-UK B2B HND HNC BTEC OET GRE GMAT TOEIC II III IV UCL LSE SOAS KCL UWE UEA NTU LJMU BCU ARU UCB UPIC QMUL UAL IDP AECC`));
  // In a person's name only these (Nepali surnames written short, and II / III): "Ma" or "It" in a name is not a short form.
  const PERSON_SHORT = byLower(list('KC BK GC BC II III IV'));
  // In notes only short forms that are never an ordinary English word ("it", "see", "id", "ma", "hr" as in 1 hr, "bit" are left alone).
  const NOTE_SHORT = byLower(list(`OK UK USA UAE BSc MSc MBA BBA BBS BCA PhD LLB MBBS IELTS PTE TOEFL NOC CAS UKVI BRP NIEC SOP MOI LOR CV IFP
    IY1 NEB HSEB SLC PGCert PGDip MRes MPhil MEng BEng LLM ARUC KC BK GPA UCAS VFS ATAS NHS OET GRE GMAT TOEIC BTEC HND QA UWL UEL LSBU UCLan
    OIEG UCL LSE SOAS KCL UWE UEA NTU LJMU BCU UCB UPIC QMUL IDP AECC`));
  // Small joining words, small inside a name (never the first or last word).
  const JOIN = new Set(list('of and the for in at on with or to a an by from upon under de la le von van der den du da di y'));
  // In a person's name only the name particles ("Maria de la Cruz", "Ludwig van Beethoven"); "On" or "And" there is a name.
  const JOIN_PERSON = new Set(list('de la le von van der den du da di'));
  // After a hyphen these stay small too ("Top-up", "Full-time", "Stratford-upon-Avon").
  const HYPHEN_SMALL = new Set([...JOIN, ...list('up time based level sessional')]);

  // Countries (and the two languages most notes name), months and days, for notes.
  const COUNTRIES = ['Nepal', 'India', 'Bangladesh', 'Pakistan', 'Sri Lanka', 'Bhutan', 'China', 'Japan', 'South Korea', 'Korea', 'Australia',
    'Canada', 'America', 'United Kingdom', 'United States', 'England', 'Scotland', 'Wales', 'Northern Ireland', 'Ireland', 'Germany', 'France',
    'Italy', 'Spain', 'Portugal', 'Netherlands', 'Belgium', 'Switzerland', 'Austria', 'New Zealand', 'Dubai', 'Qatar', 'Saudi Arabia',
    'Kuwait', 'Oman', 'Bahrain', 'Malaysia', 'Singapore', 'Philippines', 'Thailand', 'Vietnam', 'Cyprus', 'Malta', 'Poland', 'Sweden',
    'Denmark', 'Finland', 'Norway', 'Russia', 'Nigeria', 'Ghana', 'Kenya', 'Nepali', 'English', 'British', 'Indian'];
  const MONTHS = byLower(list('January February April June July August September October November December Jan Feb Apr Jun Jul Aug Sep Sept Oct Nov Dec'));
  const MONTHS_IN_CONTEXT = byLower(list('March May Mar')); // also English words: only beside a number or after "in", "by", "next" ...
  const MONTH_BEFORE = new Set(list('in of by until till from since before after early late mid end this next last'));
  const DAYS = byLower(list('Monday Tuesday Wednesday Thursday Friday Saturday Sunday Mon Tue Tues Thu Thur Thurs Fri'));
  // A full stop after these does not end a sentence.
  const ABBREV = new Set(list('e.g i.e etc vs approx mr mrs ms dr st no sr jr prof'));

  const LOWER = /^[a-zß-ÿ]+$/;
  const UPPER = /^[A-ZÀ-Þ]+$/;
  const LETTERS = /^[A-Za-zÀ-ÿ]+$/;
  const HAS_DIGIT = /\d/;
  const looksLikeLink = (t) => /@|^(https?:|www\.)|\.(com|org|net|edu|ac|uk|np|io|co|gov)\b|\/\//i.test(t);
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  // Typed with Caps Lock on: no small letter except in the short forms ("ielts DONE" is "IELTS Done"). The short forms are left out so
  // that a value written once is the same written again (review 8: "ielts DONE" became "IELTS DONE", then "IELTS Done" on the next pass,
  // and the card's save does both, so the "changed" line and the window said another value than the one saved).
  const capsLock = (s, shorts) => !String(s).split(/\s+/).some((t) => {
    const c = t.replace(/^[^A-Za-zÀ-ÿ0-9]+|[^A-Za-zÀ-ÿ0-9]+$/g, '');
    return c.length > 1 && /[a-zß-ÿ]/.test(c) && !shorts.has(c.toLowerCase()); // one letter ("a", "i") says nothing
  });

  // One word (letters only) as a name: Mc / Mac, O' and the like, or a plain capital.
  function nameWord(w, kind) {
    const lower = w.toLowerCase();
    if (/^mc[a-z]{2,}$/.test(lower)) return 'Mc' + cap(lower.slice(2));
    if (kind === 'person' && lower.length >= 7 && /^mac[b-df-gj-np-tv-z]/.test(lower)) return 'Mac' + cap(lower.slice(3));
    return cap(lower);
  }

  // A known-names list for `proper`: the exact spellings by their lower-case, single-spaced form.
  function knownOf(names) {
    if (names instanceof Map) return names;
    const out = new Map();
    (names || []).forEach((n) => { const s = squash(n); if (s) { const k = s.toLowerCase(); if (!out.has(k)) out.set(k, s); } });
    return out;
  }

  // A name or place written properly. kind: 'person' (a student's or contact's name), 'title' (university, course, partner, event,
  // source), 'place' (city, address, country). known: names whose exact spelling wins (an array or a knownOf map).
  function proper(value, kind = 'title', known = null) {
    if (typeof value !== 'string') return value;
    const s = squash(value);
    if (!s) return value.trim() === value ? value : s;
    if (known) { const hit = knownOf(known).get(s.toLowerCase()); if (hit) return hit; }
    if (/@/.test(s) || /^(https?:|www\.)/i.test(s)) return s; // an email or a link, whole
    // One short word in capitals in a university, course or partner name is a short form ("UCL", "IDP", "KIEC"), never "Ucl" (review 8).
    if (kind === 'title' && /^[A-Z]{2,5}$/.test(s)) return s;
    const shortOf = kind === 'person' ? PERSON_SHORT : SHORT;
    const allCaps = capsLock(s, shortOf); // typed with Caps Lock on
    const tokens = s.split(' ');
    const last = tokens.length - 1;
    let startOfPart = true; // the first word, or the first after "(", ":" or " - "
    return tokens.map((tok, i) => {
      const first = startOfPart;
      startOfPart = /[:(]$/.test(tok) || tok === '-' || tok === '\u2013';
      if (looksLikeLink(tok)) return tok;
      if (HAS_DIGIT.test(tok) && !shortOf.has(tok.replace(/[^A-Za-z0-9-]/g, '').toLowerCase())) {
        // A code ("b12", "PA1234567") is kept; a place with a ward number ("lakeside-6", "butwal-11/2") has its word written properly.
        if (!/[-/]/.test(tok)) return tok;
        return tok.split(/([-/])/).map((part) => (HAS_DIGIT.test(part) || !/[A-Za-z]/.test(part) ? part : proper(part, kind))).join('');
      }
      // Leading and trailing punctuation kept as it is: "(hons)" -> "(Hons)", "london," -> "London,".
      const m = /^([^A-Za-zÀ-ÿ0-9]*)(.*?)([^A-Za-zÀ-ÿ0-9]*)$/.exec(tok);
      const [, lead, core, tail] = m;
      if (!core) return tok;
      if (lead.includes('(')) startOfPart = false;
      const whole = shortOf.get(core.toLowerCase());
      if (whole) return lead + whole + tail;
      // Initials with full stops ("b.k.", "r.k.c") are capitals (review 8).
      if (/^([A-Za-z]\.)+[A-Za-z]?$/.test(core + (tail.startsWith('.') ? '.' : ''))) return lead + core.toUpperCase() + tail;
      const isFirst = first || lead.includes('(');
      const isLast = i === last;
      // Hyphenated and apostrophe words: each part on its own ("Mary-Jane", "Top-up", "O'Brien", "Mary's").
      const parts = core.split(/(-|['’])/);
      const out = parts.map((p, k) => {
        if (p === '-' || p === "'" || p === '’' || !p) return p;
        if (!LETTERS.test(p)) return p;
        const sep = k > 0 ? parts[k - 1] : '';
        const lower = p.toLowerCase();
        const sh = shortOf.get(lower);
        if (sh && parts.length > 1 && sep !== "'" && sep !== '’') return sh;
        if (sep === "'" || sep === '’') {
          // O'Brien, D'Souza: a one-letter start; otherwise ('s, 't) small.
          const before = parts[k - 2] || '';
          if (before.length === 1 && p.length >= 2 && (LOWER.test(p) || (UPPER.test(p) && (allCaps || kind === 'person')))) return cap(p);
          return LOWER.test(p) || UPPER.test(p) ? lower : p;
        }
        const wordIsLower = LOWER.test(p);
        const wordIsUpper = UPPER.test(p);
        const changeable = wordIsLower || (wordIsUpper && (allCaps || kind === 'person'));
        if (k === 0 && parts.length === 1 && (kind === 'person' ? JOIN_PERSON : JOIN).has(lower) && !isFirst && !isLast) {
          // a joining word: small, unless it is a short form typed on purpose in capitals among small letters
          return wordIsUpper && !allCaps && kind !== 'person' && p.length > 1 ? p : lower;
        }
        if (k > 0 && sep === '-' && HYPHEN_SMALL.has(lower)) return changeable ? lower : p;
        if (!changeable) return p;
        return nameWord(p, kind);
      }).join('');
      return lead + out + tail;
    }).join(' ');
  }

  // Notes, remarks and task text.
  function note(value) {
    if (typeof value !== 'string') return value;
    if (!value.trim()) return value;
    const pieces = value.split(/(\s+)/); // words and the spaces between them, so line breaks stay where they are
    const words = pieces.filter((p, i) => i % 2 === 0 && p);
    const allCaps = capsLock(value, NOTE_SHORT);
    const core = (tok) => /^([^A-Za-zÀ-ÿ0-9]*)(.*?)([^A-Za-zÀ-ÿ0-9]*)$/.exec(tok);
    const isNumber = (t) => /^\d/.test(String(t || '').replace(/^[^\w]+/, ''));
    // A short note is a few words ("not interested"); a short sentence ("Documents complete.", "Sent. Waiting.") is written as one.
    if (words.length <= 4 && !/[.!?]["')\]]*$/.test(value.trim())) {
      let prevWord = '';
      let firstWord = true;
      return pieces.map((tok, i) => {
        if (i % 2 === 1 || !tok) return tok;
        const before = prevWord; prevWord = tok;
        const isFirst = firstWord; firstWord = false;
        // A joining word stays small after the first word, as in a name ("Moved to CAS Stage", "Out of Office"; the overnight check of
        // 11 Dec 2026 found the portal's own stage notes turning into "Moved To CAS Stage").
        if (!isFirst && JOIN.has(tok) && !JOIN_PERSON.has(tok)) return tok;
        if (HAS_DIGIT.test(tok) || looksLikeLink(tok)) return tok;
        const [, lead, w, tail] = core(tok);
        if (!w || !LETTERS.test(w.replace(/['’-]/g, ''))) return tok;
        const sh = NOTE_SHORT.get(w.toLowerCase());
        if (sh) return lead + sh + tail;
        if (/^(am|pm)$/i.test(w) && isNumber(before)) return tok;
        if (w.toLowerCase() === 'i') return lead + 'I' + tail;
        if (LOWER.test(w.replace(/['’-]/g, ''))) return lead + w.charAt(0).toUpperCase() + w.slice(1) + tail;
        if (allCaps && UPPER.test(w.replace(/['’-]/g, ''))) return lead + w.split(/(-)/).map((p) => (p === '-' ? p : cap(p))).join('') + tail;
        return tok;
      }).join('');
    }
    // Sentences.
    const out = pieces.slice();
    let sentenceStart = true;
    const wordAt = [];
    out.forEach((p, i) => { if (i % 2 === 0 && p) wordAt.push(i); });
    wordAt.forEach((i, n) => {
      const tok = out[i];
      const space = i > 0 ? out[i - 1] : '';
      if (/\n/.test(space)) sentenceStart = true;
      const startsSentence = sentenceStart;
      const [, lead, w, tail] = core(tok);
      sentenceStart = /[.!?]["')\]]*$/.test(tok) && !ABBREV.has(tok.toLowerCase().replace(/[.]+["')\]]*$/, '')) && !/^\d+(\.\d+)?\.?$/.test(tok);
      if (HAS_DIGIT.test(tok) || looksLikeLink(tok) || !w) return;
      const lower = w.toLowerCase();
      const prev = n > 0 ? out[wordAt[n - 1]] : '';
      const next = n + 1 < wordAt.length ? out[wordAt[n + 1]] : '';
      let fixed = w;
      if (lower === 'i') fixed = 'I';
      else if (/^i['’](m|ve|ll|d)$/.test(lower)) fixed = 'I' + w.slice(1);
      else if (NOTE_SHORT.has(lower)) fixed = NOTE_SHORT.get(lower);
      else if (MONTHS.has(lower) && LOWER.test(w)) fixed = MONTHS.get(lower);
      else if (DAYS.has(lower) && LOWER.test(w)) fixed = DAYS.get(lower);
      else if (MONTHS_IN_CONTEXT.has(lower) && LOWER.test(w)
        && (isNumber(prev) || isNumber(next) || MONTH_BEFORE.has(core(prev)[2].toLowerCase()) || /^intake/i.test(core(next)[2]))) fixed = MONTHS_IN_CONTEXT.get(lower);
      if (fixed === w && startsSentence && LOWER.test(w.replace(/['’-]/g, ''))) fixed = w.charAt(0).toUpperCase() + w.slice(1);
      if (fixed !== w) out[i] = lead + fixed + tail;
    });
    // Countries, also of two words ("sri lanka", "united kingdom"): only words typed all small.
    let text = out.join('');
    COUNTRIES.forEach((c) => {
      const re = new RegExp(`(^|[^A-Za-z@./\\-])(${c.toLowerCase().replace(/ /g, '\\s+')})(?![A-Za-z@])`, 'g');
      text = text.replace(re, (all, pre, word, at, whole) => {
        // never inside a link or an email
        const from = whole.lastIndexOf(' ', at) + 1;
        const tokEnd = whole.indexOf(' ', at + pre.length);
        const token = whole.slice(from, tokEnd < 0 ? whole.length : tokEnd);
        if (looksLikeLink(token)) return all;
        return pre + word.split(/(\s+)/).map((p, k) => (k % 2 ? p : cap(p))).join('');
      });
    });
    return text;
  }

  // The columns of All Students that are names or places, and those that are notes. Every other column (emails, phones, IDs, dates,
  // money, dropdowns, the Student Source) is never changed.
  const COLUMN_KIND = {
    'FIRST NAME': 'person', 'LAST NAME': 'person', 'MIDDLE NAME': 'person',
    'UNIVERSITY NAME': 'title', 'COURSE NAME': 'title', 'RECEIVING PARTNER': 'title', 'UNIVERSITY PARTNER': 'title',
    REMARKS: 'note', 'FEEDBACK 1': 'note', 'FEEDBACK 2': 'note', 'FEEDBACK 3': 'note', 'FEEDBACK 4': 'note',
  };
  // Which known list a column's value is checked against (see `proper`'s known).
  const COLUMN_KNOWN = { 'UNIVERSITY NAME': 'university', 'COURSE NAME': 'course', 'RECEIVING PARTNER': 'partner', 'UNIVERSITY PARTNER': 'partner' };
  // The card's profile details: places and titles, and notes.
  const PROFILE_KIND = { location: 'place', address: 'place', subject: 'title', sourceDetail: 'title', sourcePlatform: 'title', sourceRemarks: 'note', optionRemarks: 'note' };
  const PROFILE_KNOWN = { sourceDetail: 'source', sourcePlatform: 'source', subject: 'course' }; // the platform is a choice of the list too (review 8)

  function fix(kind, value, known) {
    if (kind === 'note') return note(value);
    if (kind) return proper(value, kind, known);
    return value;
  }
  // A value of an All Students column as it will be saved. knownLists: { university, course, partner, source } (arrays or maps).
  function forColumn(col, value, knownLists = null) {
    const kind = COLUMN_KIND[col];
    if (!kind || typeof value !== 'string') return value;
    return fix(kind, value, knownLists && knownLists[COLUMN_KNOWN[col]]);
  }
  // The profile details as they will be saved: only those sent and different from what is kept (`old`) are changed.
  function forProfile(input, old = {}, knownLists = null) {
    if (!input || typeof input !== 'object') return input;
    const out = { ...input };
    Object.keys(PROFILE_KIND).forEach((k) => {
      if (typeof out[k] !== 'string' || out[k] === (old || {})[k]) return;
      out[k] = fix(PROFILE_KIND[k], out[k], knownLists && knownLists[PROFILE_KNOWN[k]]);
    });
    return out;
  }

  return { proper, note, forColumn, forProfile, knownOf, COLUMN_KIND, COLUMN_KNOWN, PROFILE_KIND, SHORT, NOTE_SHORT };
}));
