// Answer 85 (the owner, 10 Dec 2026): warn when a team uploads the wrong document into a slot (an MOI into Statement Of Purpose or
// Academics). Warn, never block. This file reads the words of a document (the page reads them before sending: the first pages of a PDF,
// a Word .docx's text) and says whether they look like another kind of document than the one chosen. One file for the card page and
// the tests (window.DocKind in the browser, module.exports in Node).
//
// Each kind has strong phrases (enough on their own) and weak cues (only enough to say "this could be the chosen one"). A warning comes
// only when a strong phrase of another kind is found and nothing at all (strong or weak) of the chosen document: a document that names
// both is given the benefit of the doubt, and a document with no words read (a scan, a picture) never warns. No false alarms first.
(function (root) {
  'use strict';
  const S = (...xs) => xs; // readability only
  // `fits`: the document types (card-fields.js keys) this kind belongs in (the offer letter: the Offer Letter and the Deferred Offer
  // Letter of answer 84, review 7).
  const KINDS = [
    { id: 'cas', name: 'CAS Letter', fits: ['cas-letter'], strong: S(/confirmation of acceptance for studies/), weak: S(/\bcas\s*(number|no\b|statement)/) },
    { id: 'offer', name: 'Offer Letter', fits: ['offer-letter', 'deferred-offer-letter'], strong: S(/\bunconditional offer\b/, /\bconditional offer\b/, /\boffer of (a )?(place|admission)\b/, /\boffer letter\b/), weak: S(/\boffer\b/) },
    { id: 'moi', name: 'Medium of Instruction letter', fits: ['english-test-report', 'medium-of-instruction'], strong: S(/medium of (instruction|teaching)/, /language of (instruction|teaching)/, /medium of english/), weak: S(/\bmoi\b/) },
    { id: 'english', name: 'English test report', fits: ['english-test-report', 'medium-of-instruction'], strong: S(/\bielts\b/, /test report form/, /\bpte (academic|score)/, /pearson test/, /\btoefl\b/, /\bduolingo\b/, /overall band/, /\blanguagecert\b/), weak: S(/\blistening\b.*\breading\b/s, /\boverall\b/) },
    { id: 'sop', name: 'Statement of Purpose', fits: ['statement-of-purpose'], strong: S(/statement of purpose/, /personal statement/, /\bi am applying\b/, /\bmy interest\b/, /\bi wish to (pursue|study)\b/), weak: S((t) => (t.match(/(^|[^a-z])i ([a-z])/g) || []).length >= 8, /\bmy (goal|dream|passion|career)\b/, /\bstudy plan\b/, /\bthe applicant\b/, /\bcareer\b/, /\bfuture (plans?|goals?)\b/) },
    { id: 'lor', name: 'Letter of Recommendation', fits: ['letter-of-recommendation'], strong: S(/letter of recommendation/, /recommendation letter/, /\b(strongly|highly|warmly) recommend/, /\bi recommend\b/), weak: S(/to whom it may concern/, /\brecommend/) },
    { id: 'cv', name: 'CV', fits: ['curriculum-vitae'], strong: S(/curriculum vitae/, /\br[eé]sum[eé]\b/), weak: S(/work experience/, /\bskills\b/, /\beducation\b/, /\bexperience\b/, /academic qualifications?/, /\breferences?\b/, /\bcareer objective\b/, /personal (details|information|profile)/) },
    { id: 'academics', name: 'academic document (transcript or marksheet)', fits: ['academics'], strong: S(/\btranscript\b/, /mark\s?sheet/, /grade\s?sheet/, /provisional certificate/, /character certificate/, /migration certificate/, /national examinations? board/, /consolidated marks/), weak: S(/\bc?gpa\b/, /\bneb\b/, /grade point/, /marks obtained/, /\bsemester\b/, /subject code/, /full marks/, /\bawarded\b/, /\bconferred\b/, /\b(first|second|third) division\b/) },
    { id: 'passport', name: 'Passport', fits: ['passport'], strong: S(/\bp<[a-z<]{3}/, /date of expiry/, /passport\s*(no|number)\b/), weak: S(/\bpassport\b/, /\bnationality\b/) },
    { id: 'pci', name: 'Pre-CAS Interview Result', fits: ['pre-cas-interview-result'], strong: S(/pre[-\s]?cas interview/, /credibility interview/), weak: S(/\binterview\b/) },
    { id: 'receipt', name: 'Payment Receipt', fits: ['payment-receipt-1st-installment', 'payment-receipt-2nd-installment', 'payment-receipt-3rd-installment', 'payment-receipt-4th-installment'], strong: S(/amount paid/, /payment receipt/, /tuition (fee )?deposit/, /payment (confirmation|received)/), weak: S(/\breceipt\b/, /\bpaid\b/, /\bpayment\b/) },
    { id: 'medical', name: 'Medical Report', fits: ['medical-report'], strong: S(/\btuberculosis\b/, /\btb test\b/, /chest x-?ray/), weak: S(/\bmedical\b/, /\btb\b/) },
    { id: 'bank', name: 'Bank Statement or Education Loan', fits: ['education-loan-bank-statement'], strong: S(/bank statement/, /loan sanction/, /sanction letter/, /balance certificate/, /education loan/), weak: S(/\bbalance\b/, /\bloan\b/, /\bbank\b/, /savings account/, /account (no|number)\b/, /closing amount/) },
    { id: 'visa', name: 'E-Visa or Share Code', fits: ['e-visa', 'share-code'], strong: S(/share code/, /\bukvi\b/, /\be-?visa\b/, /view and prove/), weak: S(/\bvisa\b/, /home office/) },
  ];
  // Review 7 (10 Dec 2026): more weak cues of a document's own kind (never words an MOI letter holds), so a real CV ("Passport No." in
  // its personal details), a degree certificate ("awarded", "First Division"), a study plan about "the applicant" or a balance letter
  // ("savings account") is not taken for another document in its own slot.
  // Academics' weak cues are only words of a marksheet (not "university" or "certificate", which an MOI letter holds too), so an MOI
  // put in Academics is still warned about.
  // A type with no kind (Additional / Supporting Document) takes anything: it never warns.
  const kindsOf = (key) => KINDS.filter((k) => k.fits.includes(key));
  const hit = (rule, t) => (typeof rule === 'function' ? rule(t) : rule.test(t));
  const clean = (text) => String(text || '').toLowerCase().replace(/\s+/g, ' ').slice(0, 6000);

  // How many strong phrases of each kind the words hold: { id: n }.
  function scores(text) {
    const t = clean(text);
    const out = {};
    KINDS.forEach((k) => { out[k.id] = k.strong.filter((r) => hit(r, t)).length; });
    return out;
  }
  // The warning for a document chosen as `key` whose words are `text`: null, or { kind, name } of the kind it looks like.
  function check(text, key) {
    const t = clean(text);
    if (t.replace(/[^a-z]/g, '').length < 40) return null; // nothing (or almost nothing) read: no warning
    const mine = kindsOf(key);
    if (!mine.length) return null;
    // Anything of the chosen document, strong or weak: no warning.
    if (mine.some((k) => k.strong.some((r) => hit(r, t)) || k.weak.some((r) => hit(r, t)))) return null;
    const s = scores(t);
    const best = KINDS.filter((k) => !k.fits.includes(key) && s[k.id] > 0).sort((a, b) => s[b.id] - s[a.id])[0];
    return best ? { kind: best.id, name: best.name } : null;
  }
  const article = (name) => (/^[aeiou]/i.test(name) ? 'an' : 'a');

  const api = { KINDS, kindsOf, scores, check, article };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DocKind = api;
}(typeof window !== 'undefined' ? window : globalThis));
