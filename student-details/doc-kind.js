// Answer 85 (the owner, 10 Dec 2026): warn when a team uploads the wrong document into a slot (an MOI into Statement Of Purpose or
// Academics). Warn, never block. This file reads the words of a document (the page reads them before sending: the first pages of a PDF,
// a Word .docx's text) and says whether they look like another kind of document than the one chosen. One file for the card page and
// the tests (window.DocKind in the browser, module.exports in Node).
//
// Rebuilt on 11 Dec 2026 (the owner: a real Offer Letter was called a Letter of Recommendation) and measured on the documents kept on
// live (read only; their words were never kept or committed). How it decides:
//   - Every kind has signs, each with a weight: 5 a phrase that names the document ("letter of recommendation", "confirmation of
//     acceptance for studies"), 3 a phrase typical of it ("I recommend", "CAS number"), 1 a word that only hints. A sign found in the
//     title zone (the first lines, and on a PDF the large print of the first page) counts twice: a document says what it is at the top.
//   - Signs against a kind (a reference letter's "I recommend" inside an offer letter that only quotes "recommended reading") are not
//     needed: the chosen document's own signs speak for it, so the rule is a margin.
//   - A warning comes only when another kind clearly wins (8 or more, at least 6 above the chosen one) AND the chosen document's own
//     signs are weak (under 4; 4 or 5 only against overwhelming evidence, 16 or more and three times as much). Anything less is
//     silence: no false alarm first, then as few misses as can be.
//   - Nothing read (a scan, a picture) or very little read: silence. A slot that takes anything (Additional / Supporting Document): silence.
//   - The warning says why, in plain words: at most two of the signs found, as fixed short quotes (never words from the document such
//     as a name or a number).
(function (root) {
  'use strict';
  // A sign: [pattern or test, weight, the words the warning quotes (or '' to quote nothing)].
  // `fits`: the document types (card-fields.js keys) this kind belongs in. `okIn`: types where it may also be kept without a question
  // (a CAS statement shows what was paid, so it is not questioned in a Payment Receipt).
  const RECEIPTS = ['payment-receipt-1st-installment', 'payment-receipt-2nd-installment', 'payment-receipt-3rd-installment', 'payment-receipt-4th-installment'];
  const firstPerson = (n) => (t) => (t.match(/(^|[^a-z])(i|my|me)(?=[^a-z])/g) || []).length >= n;
  const KINDS = [
    { id: 'offer', name: 'Offer Letter', fits: ['offer-letter', 'deferred-offer-letter'], signs: [
      [/\b(un)?conditional offer\b/, 5, '"conditional offer"'],
      [/\b(un)?conditional (academic )?(letter|acceptance)\b|\bacademic (offer|acceptance) letter\b/, 5, '"Unconditional Academic Letter"'],
      [/\bmet all (of )?(your|the) (academic |offer )?conditions\b|\bconditions? (of your offer )?(has|have) been (met|satisfied)\b|\bcondition met\b/, 3, '"you have met your conditions"'],
      [/\bsecure your place\b|\bdeposit to secure\b|\bpay (a|the|your) (tuition )?(fee )?deposit\b|\bdeposit payable\b/, 3, '"pay a deposit to secure your place"'],
      [/\bcas deadline\b|\b(request|issue|assign) (your|a) cas\b|\bbefore (we|the university) can issue\b/, 1, ''],
      [/\b(full )?tuition fees? (for this (programme|course)|is|will be)\b/, 1, ''],
      [/\boffer of (a )?(place|admission|study)\b/, 5, '"offer of a place"'],
      [/\boffer letter\b/, 2, '"offer letter"'],
      [/\boffer you a (place|conditional|unconditional)|\boffer (you )?(a place )?unconditionally\b/, 5, '"we offer you a place"'],
      [/\b(pleased|delighted|happy) to (be able to )?(make you an? (conditional |unconditional )?offer|offer you an? (conditional |unconditional )?(offer|place))/, 5, '"we are pleased to offer you a place"'],
      [/\baccept(ing)? (your|this|the) offer\b/, 3, '"accept your offer"'],
      [/\b(conditions? of (your |this )?offer|offer conditions?)\b/, 3, '"conditions of your offer"'],
      [/\bdefer(red|ral)? (offer|your place|to the)\b|\bdeferred to\b/, 3, '"deferred offer"'],
      [/\boffer\b/, 2, ''],
      [/\b(applicant|student|application) (id|no|number|ref)/, 1, ''],
      [/\b(course|programme|program) (title|start date|name)\b/, 1, ''],
      [/\bdeposit (payable|required|due)\b/, 1, ''],
      [/\byear of entry\b|\bentry requirements?\b/, 1, ''],
    ] },
    { id: 'cas', name: 'CAS Letter', fits: ['cas-letter'], okIn: RECEIPTS, signs: [
      [/confirmation of acceptance for stud(y|ies)/, 5, '"Confirmation of Acceptance for Studies"'],
      [/\bcas (number|no\b|statement|reference|letter)/, 3, '"CAS number"'],
      [/\bsponsor (licence|license) (number|no)/, 3, '"sponsor licence number"'],
      [/\bcas (has been|is) (issued|assigned)\b|\byour cas\b|notification of (your )?cas\b|\bcas (issued|assigned|confirmation)\b/, 3, '"your CAS"'],
    ] },
    { id: 'moi', name: 'Medium of Instruction letter', fits: ['english-test-report', 'medium-of-instruction'], signs: [
      [/medium of\W{0,3}([il1]nstruct[il1]on|teaching|english)/, 5, '"medium of instruction"'],
      [/english (language )?proficiency (certificate|letter)|certificate of english (language )?proficiency/, 5, '"English proficiency certificate"'],
      [/medium of instruction[^.]{0,80}\b(was|is|has been) english\b/, 3, ''],
      [/\benglish (language )?proficiency\b/, 3, '"English proficiency"'],
      [/(language|mode) of (instruction|teaching)/, 5, '"language of instruction"'],
      [/(instruction|taught|teaching|conducted|instructed)[^.]{0,60}\bin (the )?english\b|english as the medium/, 5, '"taught in English"'],
      [/\bin (the )?english (medium|language)\b|\benglish[- ]medium\b/, 3, '"English medium"'],
      [/\bmoi\b/, 3, '"MOI"'],
    ] },
    { id: 'english', name: 'English test report', fits: ['english-test-report', 'medium-of-instruction'], signs: [
      [/test report form/, 5, '"Test Report Form"'],
      [/\bielts (academic|general training|for ukvi|indicator|one skill)\b|\bukvi ielts\b/, 5, '"IELTS Academic"'],
      [/\bielts\b/, 3, '"IELTS"'],
      [/\boet\b|occupational english test|statement of results|\btest taker\b|cambridge (english|assessment)|\bcefr\b/, 3, '"statement of results"'],
      [/\bcandidate (number|no|id)\b|\btest date\b/, 1, ''],
      [/\bpte (academic|score)|pearson test/, 5, '"PTE Academic"'],
      [/\btoefl\b/, 5, '"TOEFL"'],
      [/\bduolingo\b/, 5, '"Duolingo English Test"'],
      [/\blanguagecert\b|\boxford (test of english|english test)\b/, 5, '"LanguageCert"'],
      [/overall band|band score/, 3, '"overall band score"'],
      [/\blistening\b.{0,80}\breading\b.{0,80}\bwriting\b.{0,80}\bspeaking\b/s, 3, '"Listening, Reading, Writing, Speaking"'],
    ] },
    { id: 'sop', name: 'Statement of Purpose', fits: ['statement-of-purpose'], signs: [
      [/statement of purpose/, 5, '"Statement of Purpose"'],
      [/personal statement/, 5, '"personal statement"'],
      [/\bstudy plan\b/, 5, '"study plan"'],
      [/\bi am (applying|writing to apply)\b|\bi wish to (pursue|study|apply)\b|\bmy (interest|motivation|decision) (in|to|for)\b/, 3, '"I am applying"'],
      [/\bmy (goal|dream|passion|career|aspiration|ambition|future)s?\b/, 3, '"my goals"'],
      [/\bwhy (i (chose|choose)|this (course|university)|the uk)\b|\bchoice of (the )?(uk|course|university)\b/, 3, '"why I chose"'],
      [firstPerson(15), 2, ''],
      [/\bthe applicant\b|\bcareer\b|\bfuture (plans?|goals?)\b/, 1, ''],
    ] },
    { id: 'lor', name: 'Letter of Recommendation', fits: ['letter-of-recommendation'], signs: [
      [/letter of (reco(m|rn){1,2}end[ao]t[il]on|reference)|recommendation letter|reference letter/, 5, '"letter of recommendation"'],
      // "I / we (strongly) recommend <a person>", never "we strongly recommend that students pay their fees in full" (an offer letter's
      // advice: the owner's case of 11 Dec 2026) or "we recommend you arrive early".
      [/\b(i|we)( [a-z,]+){0,5} reco(m|rn){1,2}[ae]?n+[dce](?! (that|students|applicants|you|paying|to pay|reading|the following|this course|early|all|booking))/, 5, '"I recommend"'],
      [/\b(strongly|highly|warmly|wholeheartedly|sincerely|gladly|unreservedly) recommend(ing)? (him|her|them|mr|ms|mrs|miss|this (student|candidate|applicant)|the (student|candidate|applicant))\b/, 5, '"I strongly recommend"'],
      [/\b(my|great|immense) (pleasure|privilege) to recommend\b|\bhas requested me to write\b/, 5, '"it is my pleasure to recommend"'],
      [/\bi have known (him|her|them|the (student|applicant|candidate))|\bin my capacity as\b|\bas (his|her|their) (lecturer|teacher|supervisor|professor|manager)\b/, 3, '"I have known him / her"'],
      [/\b(he|she) (was|is) (one of the|among the) (best|brightest|most)/, 3, '"one of the best students"'],
      [/\b(good|excellent|sound|high) moral (character|conduct)|\b(good|excellent) (character|conduct)\b|\b(sincere|diligent|hard-?working|disciplined|punctual), (sincere|diligent|hard-?working|disciplined|punctual|devoted|co-?operative)/, 3, '"good moral character"'],
      [/\bi am confident (enough )?that (he|she)\b|\bwithout (any )?reservations?\b|\b(be )?an asset to\b|\bvaluable addition to\b|\bwrite (this|a) letter in support\b|\bin support of (his|her) application\b/, 3, '"he will be an asset"'],
      [/\bwish (him|her|them)? ?(every|all the) (success|best)\b|\bbona ?-?fide student\b|\bregular student\b/, 1, ''],
      [/to whom it may concern/, 1, ''],
      [/\b(lecturer|professor|head of (the )?department|supervisor|campus chief|faculty)\b/, 1, ''],
    ] },
    { id: 'cv', name: 'CV', fits: ['curriculum-vitae'], signs: [
      [/curriculum vitae/, 5, '"Curriculum Vitae"'],
      [/\br[eé]sum[eé]\b/, 3, '"Résumé"'],
      [/work(ing)? experience|employment history|professional experience/, 3, '"work experience"'],
      [/\b(key |technical |computer |soft )?skills\b/, 1, ''],
      [/\beducation(al)? (background|qualifications?)\b|academic qualifications?|\bqualifications?\b/, 2, ''],
      [/\bcareer objective\b|\bprofessional summary\b|\bprofile summary\b/, 3, '"career objective"'],
      [/personal (details|information|profile)\b/, 2, ''],
      [/\bhobbies\b|\binterests\b|\blanguages? known\b|\blanguages\b/, 1, ''],
      [/\breferences? (available|upon request)\b|\breferees?\b/, 1, ''],
      [/\bexperience\b/, 1, ''],
    ] },
    { id: 'academics', name: 'academic document (transcript or marksheet)', fits: ['academics'], signs: [
      [/\btranscript\b/, 5, '"transcript"'],
      [/mark\s?sheet|grade\s?sheet|statement of marks/, 5, '"marksheet"'],
      [/(provisional|character|migration|equivalence) certificate/, 5, '"provisional certificate"'],
      [/consolidated marks|controller of examinations?|(?<!affiliated to )national examinations? board/, 5, '"examinations board"'],
      [/marks obtained|full marks|pass marks|grade point|subject code|credit hours?/, 3, '"marks obtained"'],
      [/\bc?gpa\b|\bneb\b|\bsemester\b|\b(first|second|third) division\b/, 2, ''],
      [/conferred (up)?on\b|\bin recognition of the fulfil+ment\b|\bhas been awarded the degree\b/, 3, '"conferred the degree"'],
      [/\bawarded\b|\bconferred\b|\bdegree of\b|\bhas (successfully )?(completed|passed)\b/, 2, ''],
    ] },
    { id: 'passport', name: 'Passport', fits: ['passport'], signs: [
      [/\bp<[a-z<]{3}/, 5, 'a passport\'s machine-readable lines'],
      [/date of expiry/, 3, '"date of expiry"'],
      [/date of issue|place of issue|issuing authority/, 1, ''],
      [/\bpassport\s*(no|number)\b/, 2, ''],
      [/\bnationality\b|\bplace of birth\b|\bsurname\b|\bgiven names?\b|\bcountry code\b/, 1, ''],
    ] },
    { id: 'pci', name: 'Pre-CAS Interview Result', fits: ['pre-cas-interview-result'], signs: [
      [/pre[-\s]?cas (interview|assessment)/, 5, '"pre-CAS interview"'],
      [/credibility (interview|assessment|check)/, 5, '"credibility interview"'],
      [/\binterview (result|outcome|feedback)\b/, 3, '"interview result"'],
      [/\binterview\b/, 1, ''],
    ] },
    { id: 'receipt', name: 'Payment Receipt', fits: RECEIPTS, signs: [
      [/payment receipt|\breceipt (no|number)\b|official receipt/, 5, '"payment receipt"'],
      [/amount (paid|received)|payment (confirmation|received|of|id|reference|to)\b|we (have )?received your payment|transaction (id|reference|number)/, 3, '"amount paid"'],
      [/customer ?credit ?transfer|\bswift\b|telegraphic transfer|\bremittance\b|\bbicfi\b|beneficiary/, 3, '"credit transfer"'],
      [/tuition (fee )?deposit/, 3, '"tuition deposit"'],
      [/\breceipt\b|\bpaid\b|\bpayment\b|\binvoice\b/, 1, ''],
    ] },
    { id: 'medical', name: 'Medical Report', fits: ['medical-report'], signs: [
      [/\btuberculosis\b/, 5, '"tuberculosis"'],
      [/\btb (test|screening|certificate|clearance)\b|chest x-?ray/, 5, '"TB test"'],
      [/\biom\b|medical (examination|report|certificate)/, 3, '"medical examination"'],
      [/\bmedical\b|\btb\b|\bclinic\b/, 1, ''],
    ] },
    { id: 'bank', name: 'Bank Statement or Education Loan', fits: ['education-loan-bank-statement'], signs: [
      [/bank statement|statement of account|account statement/, 5, '"bank statement"'],
      [/loan sanction|sanction letter|education loan|balance certificate|bank balance/, 5, '"education loan"'],
      [/savings account|account (no|number)\b|closing (amount|balance)|opening balance|available balance/, 3, '"closing balance"'],
      [/\bborrower\b|credit facility|\bdisburse|loan (request|amount|facility|account)|nepal rastra bank|(educational?|term) loan\b/, 3, '"loan facility"'],
      [/\bbalance\b|\bloan\b|\bbank\b/, 1, ''],
    ] },
    { id: 'visa', name: 'E-Visa or Share Code', fits: ['e-visa', 'share-code'], signs: [
      [/share code/, 5, '"share code"'],
      [/\be-?visa\b|view and prove/, 5, '"eVisa"'],
      [/\bukvi\b|uk visas and immigration/, 3, '"UK Visas and Immigration"'],
      [/\bvisa\b|home office|immigration status/, 1, ''],
    ] },
  ];
  // How the words are cleaned: ligatures and odd letters made plain (NFKC: a PDF's "o\uFB00er" is "offer"), small letters, one space.
  const plain = (s) => String(s || '').normalize('NFKC').replace(/[\u2018\u2019\u201B\u2032]/g, '\'').replace(/[\u00AD\u200B-\u200D\uFEFF]/g, '').toLowerCase();
  const clean = (s) => plain(s).replace(/\s+/g, ' ').trim().slice(0, 6000);
  // The words given: a string (the title zone is its first lines: up to 6 lines or 300 characters), or { text, big } where `big` is the
  // large print of the first page (the PDF reader's text sizes), which joins the title zone.
  function zones(words) {
    const text = typeof words === 'string' ? words : String((words && words.text) || '');
    const big = typeof words === 'object' && words ? String(words.big || '') : '';
    const lines = plain(text).split(/\n+/).map((l) => l.trim()).filter(Boolean);
    let head = lines.length > 1 ? lines.slice(0, 6).join(' ') : '';
    head = (head || plain(text)).replace(/\s+/g, ' ').trim().slice(0, 300);
    return { all: clean(text), head: clean(head + ' ' + big) };
  }
  // A scan read badly by a machine gives letters but few words ("o* t() L() = # io U) o n_ c"): unless at least 8 words of three
  // letters or more make up a third of what was read, the document is taken as not read, and nothing is said.
  const readable = (t) => {
    const parts = t.split(' ').filter(Boolean);
    const words = parts.filter((w) => /^[a-z]{3,}[.,:;)]?$/.test(w)).length;
    return words >= 8 && words >= parts.length / 3;
  };
  const hit = (rule, t) => (typeof rule === 'function' ? rule(t) : rule.test(t));
  // One kind's evidence: { score, found: [quotes, strongest first] }.
  function evidence(kind, z) {
    let score = 0;
    const found = [];
    kind.signs.forEach(([rule, w, quote]) => {
      if (!hit(rule, z.all)) return;
      const inHead = typeof rule !== 'function' && hit(rule, z.head);
      const got = inHead ? w * 2 : w;
      score += got;
      if (quote) found.push({ quote, got });
    });
    return { score, found: found.sort((a, b) => b.got - a.got).map((f) => f.quote) };
  }
  const kindsOf = (key) => KINDS.filter((k) => k.fits.includes(key));
  const fitsIn = (k, key) => k.fits.includes(key) || (k.okIn || []).includes(key);
  const OTHER_MIN = 8; // another kind must have at least this much evidence...
  const OWN_MAX = 4; // ...the chosen kind less than this...
  const MARGIN = 6; // ...and the other at least this much more.
  const OVERWHELMING = 16;

  // The evidence of every kind: { id: score }.
  function scores(words) {
    const z = zones(words);
    const out = {};
    KINDS.forEach((k) => { out[k.id] = evidence(k, z).score; });
    return out;
  }
  // The full verdict for a document chosen as `key`: null, or { kind, name, why: [quotes], own, other }.
  function verdict(words, key) {
    const z = zones(words);
    if (z.all.replace(/[^a-z]/g, '').length < 40 || !readable(z.all)) return null; // nothing (or nothing readable) read: no warning
    const mine = kindsOf(key);
    if (!mine.length) return null; // a slot that takes anything
    const own = Math.max(...mine.map((k) => evidence(k, z).score));
    if (own >= OWN_MAX + 2) return null;
    let best = null;
    KINDS.forEach((k) => {
      if (fitsIn(k, key)) return;
      const e = evidence(k, z);
      if (!best || e.score > best.score) best = { k, ...e };
    });
    if (!best || best.score < OTHER_MIN || best.score - own < MARGIN) return null;
    // A few words of the chosen kind (4 or 5) are outweighed only by overwhelming evidence of another (16 or more, three times as much).
    if (own >= OWN_MAX && (best.score < OVERWHELMING || best.score < own * 3)) return null;
    let name = best.k.name;
    if (best.k.id === 'offer' && /\bdefer(red|ral)\b/.test(z.all)) name = 'Deferred Offer Letter';
    return { kind: best.k.id, name, why: best.found.slice(0, 2), own, other: best.score };
  }
  // As before (answer 85): { kind, name } or null.
  function check(words, key) {
    const v = verdict(words, key);
    return v ? { kind: v.kind, name: v.name } : null;
  }
  const article = (name) => (/^[aeiou]/i.test(name) ? 'an' : 'a');
  // The question the page asks: "This looks like a Letter of Recommendation: it says "I recommend" and "letter of recommendation", not
  // an Offer Letter. Please check the document before you upload."
  function message(v, shownType) {
    const why = (v.why || []).filter(Boolean);
    const quoted = why.filter((q) => q.startsWith('"'));
    const has = why.filter((q) => !q.startsWith('"'));
    const parts = [quoted.length ? `it says ${quoted.join(' and ')}` : '', has.length ? `it has ${has.join(' and ')}` : ''].filter(Boolean);
    const says = parts.length ? `: ${parts.join(' and ')}` : '';
    return `This looks like ${article(v.name)} ${v.name}${says}, not ${article(shownType)} ${shownType}. Please check the document before you upload.`;
  }

  const api = { KINDS, kindsOf, scores, check, verdict, message, article, readable: (w) => readable(zones(w).all) };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DocKind = api;
}(typeof window !== 'undefined' ? window : globalThis));
