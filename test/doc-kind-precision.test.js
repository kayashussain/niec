// The owner, 11 Dec 2026: a real Offer Letter ("Unconditional Academic Letter", which advises "we strongly recommend that students pay
// their fees in full") was called a Letter of Recommendation. doc-kind.js (answer 85) was rebuilt for precision and measured on the
// documents kept on live (read only, nothing kept): signs with weights, the title zone counted twice, a margin rule, and a warning that
// says why. Made-up documents only.
const test = require('node:test');
const assert = require('node:assert');
const DocKind = require('../student-details/doc-kind');
const Fields = require('../student-details/card-fields');

// One made-up document of every kind, with the slot it belongs in.
const DOCS = {
  offer: ['offer-letter', 'University of Example\nAdmissions Office\nConditional Offer\nDear Made Up,\nWe are pleased to offer you a place on the MSc Project Management starting in January 2027. Applicant ID: 0000. Course start date: 26 January 2027. Tuition fee: 15,000. To secure your place please pay a deposit and accept your offer online. Conditions of your offer: an IELTS overall band of 6.5.'],
  cas: ['cas-letter', 'Confirmation of Acceptance for Studies\nCAS number: X0000000000000\nSponsor licence number: ABC0000\nSponsor name: University of Example\nCourse title: MSc Project Management\nCourse start date: 26 January 2027\nCourse fees for first year: 15,000. Fees paid to date: 5,000.\nEvidence used to obtain an offer: academic transcript.'],
  moi: ['medium-of-instruction', 'Example College\nRef No. 000\nTo whom it may concern\nThis is to certify that Ms Made Up was a regular student of the Bachelor of Business Studies at this college from 2019 to 2023. The medium of instruction of the entire programme was English: all the courses were taught and examined in English.'],
  english: ['english-test-report', 'IELTS Academic\nTest Report Form\nCandidate number 000000\nListening 7.0 Reading 6.5 Writing 6.0 Speaking 6.5\nOverall Band Score 6.5\nCEFR level B2. The test taker sat the test on 1 June 2026 at the Example centre.'],
  sop: ['statement-of-purpose', 'Statement of Purpose\nI am applying for the MSc Project Management at the University of Example. My interest in leading teams grew while I worked for two years at a construction firm, where I planned the work of twelve people. My goal is to manage large public projects in Nepal. I chose the UK because its universities teach the methods I need, and I believe this course will give me the skills I lack. After my studies I will return home, where my family business waits for me and where I can use what I learn.'],
  lor: ['letter-of-recommendation', 'Example Campus\nLetter of Recommendation\nTo whom it may concern\nI have known Ms Made Up for four years as her lecturer in Business Studies. She was one of the best students in my classes, sincere, diligent and punctual. I am confident that she will be an asset to any university, and I strongly recommend her for postgraduate study in the United Kingdom.\nLecturer, Department of Management'],
  cv: ['curriculum-vitae', 'Curriculum Vitae\nMade Up\nCareer objective: to grow as a project manager.\nWork experience: Site assistant, Example Builders, 2023 to 2025.\nEducation: Bachelor of Business Studies, Example College, 2023.\nSkills: planning, Excel, teamwork.\nLanguages: English, Nepali.\nReferences available upon request.'],
  academics: ['academics', 'Example University\nOffice of the Controller of Examinations\nAcademic Transcript\nProgramme: Bachelor of Business Studies\nSubject code, subject, full marks, pass marks, marks obtained\nSemester I to Semester VIII\nCumulative grade point average (CGPA): 3.40'],
  passport: ['passport', 'Passport\nType P Country code NPL Passport No. 00000000\nSurname UP Given names MADE Nationality NEPALI\nDate of birth 01 JAN 2000 Place of birth KATHMANDU\nDate of issue 01 JAN 2020 Date of expiry 01 JAN 2030\nP<NPLUP<<MADE<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<'],
  pci: ['pre-cas-interview-result', 'Pre-CAS Interview Result\nDear Made Up, thank you for attending your pre-CAS interview with the University of Example on 2 December 2026. The interview outcome: pass. We will now go on with the next steps of your application.'],
  receipt: ['payment-receipt-1st-installment', 'Payment Receipt\nReceipt number 000000\nReceived from Made Up\nAmount paid: 5,000.00 GBP\nPayment of tuition fee deposit for MSc Project Management, January 2027.\nTransaction reference 0000000. Thank you, we have received your payment.'],
  medical: ['medical-report', 'IOM Migration Health Assessment Centre\nTuberculosis Test Certificate\nThe applicant was examined on 1 December 2026. Chest X-ray: no evidence of active pulmonary tuberculosis. This certificate is valid for six months from the date of the chest X-ray.'],
  bank: ['education-loan-bank-statement', 'Example Bank Limited\nBank Statement\nStatement of account for the period 1 June 2026 to 30 November 2026\nSavings account number 0000000000\nOpening balance 1,000,000.00. Deposits and withdrawals as listed. Closing balance 3,500,000.00.'],
  visa: ['e-visa', 'UK Visas and Immigration\nView and prove your immigration status\nYour eVisa\nStudent route, valid until 31 January 2029. To prove your status to others, create a share code online.'],
};
const KEYS = Fields.DOCUMENT_TYPES.map((t) => t.key);

test('every kind reads as itself: silent in its own slot, named in a slot of another kind', () => {
  Object.entries(DOCS).forEach(([kind, [key, words]]) => {
    assert.ok(KEYS.includes(key), key);
    assert.strictEqual(DocKind.check(words, key), null, `${kind} in its own slot: ${JSON.stringify(DocKind.verdict(words, key))}`);
    const s = DocKind.scores(words);
    const best = Object.keys(s).sort((a, b) => s[b] - s[a])[0];
    assert.strictEqual(best, kind, `${kind} scores highest: ${JSON.stringify(s)}`);
    // In a slot of a kind it shares nothing with, it is named for what it is.
    const elsewhere = kind === 'academics' ? 'passport' : 'academics';
    const v = DocKind.verdict(words, elsewhere);
    assert.ok(v, `${kind} in ${elsewhere} is warned about`);
    assert.strictEqual(v.kind, kind);
    assert.ok(v.why.length >= 1 && v.why.length <= 2, `${kind}: one or two reasons ${JSON.stringify(v.why)}`);
  });
  // The slot that takes anything never asks.
  Object.values(DOCS).forEach(([, words]) => assert.strictEqual(DocKind.check(words, 'additional-supporting-document'), null));
});

test('the owner\'s case: an offer letter that advises "we strongly recommend" is an offer letter, not a reference', () => {
  const ucb = 'Made Up\nUCB ID: X000000\nUnconditional Academic Letter\nCourse Duration: September 2026 to January 2028\nDear Made Up,\nMSc Engineering Management Year 1 starting in September 2026. We can confirm you have met all your academic conditions. The full tuition fee for this programme is 15,000.00. Securing Your Place\nIf you have not done so already, you need to pay a deposit of at least 5,000 to secure your place. CAS Deadline: you need to pay at least 50% of your tuition fee before we can issue a CAS.\nPaying your fees in full\nAlthough you can enrol after paying 50% of your fee, we strongly recommend that students pay their fees in full at the earliest opportunity.';
  assert.strictEqual(DocKind.check(ucb, 'offer-letter'), null);
  assert.strictEqual(DocKind.check(ucb, 'deferred-offer-letter'), null);
  assert.strictEqual(DocKind.scores(ucb).lor, 0, '"we strongly recommend that students pay" is advice, not a recommendation of a person');
  const v = DocKind.verdict(ucb, 'letter-of-recommendation');
  assert.strictEqual(v && v.kind, 'offer', 'in the Letter of Recommendation it is named as an offer letter');
  assert.match(DocKind.message(v, 'Letter of Recommendation'), /^This looks like an Offer Letter: it says "Unconditional Academic Letter"( and "[^"]+")?, not a Letter of Recommendation\. Please check the document before you upload\.$/);
  // An offer letter with "to whom it may concern" and travel advice ("we recommend you arrive early"): still silent.
  const offer2 = 'To whom it may concern\nOffer of a place\nWe are delighted to make you an unconditional offer for BSc (Hons) Nursing. We recommend you arrive early for the welcome week. Please accept this offer within 14 days.';
  assert.strictEqual(DocKind.check(offer2, 'offer-letter'), null);
  assert.strictEqual(DocKind.scores(offer2).lor, 2, 'only "to whom it may concern" (a weak hint, at the top: twice)');
});

test('a reference that mentions an offer is a reference; the warning says why in its own words', () => {
  const lor = 'Letter of Recommendation\nI have known Mr Made Up for three years as his supervisor. He has received an offer from a university in the United Kingdom, and I am pleased to recommend him for the course. He was among the best students of his batch and bears a good moral character.\nHead of Department';
  assert.strictEqual(DocKind.check(lor, 'letter-of-recommendation'), null);
  const v = DocKind.verdict(lor, 'offer-letter');
  assert.strictEqual(v.kind, 'lor');
  const msg = DocKind.message(v, 'Offer Letter');
  assert.strictEqual(msg, 'This looks like a Letter of Recommendation: it says "letter of recommendation" and "I recommend", not an Offer Letter. Please check the document before you upload.');
  // The quotes are fixed short words of the checker, never words of the document (names, numbers).
  DocKind.KINDS.forEach((k) => k.signs.forEach(([, , quote]) => assert.ok(!/\d/.test(quote) && quote.length <= 48, `${k.id}: ${quote}`)));
});

test('a CAS letter and an offer letter are told apart, both ways', () => {
  const [, cas] = DOCS.cas;
  const [, offer] = DOCS.offer;
  assert.strictEqual(DocKind.check(cas, 'offer-letter').kind, 'cas', 'course facts alone are no offer letter');
  // An offer letter that explains the CAS ("your Confirmation of Acceptance for Studies will be issued after the deposit") is still an
  // offer letter: in the CAS slot it is named.
  const offerCas = `${offer}\nOnce you have paid your deposit and met all conditions, we will issue your Confirmation of Acceptance for Studies (CAS).`;
  assert.strictEqual(DocKind.check(offerCas, 'offer-letter'), null);
  assert.strictEqual(DocKind.check(offerCas, 'cas-letter').kind, 'offer');
  // A CAS cover letter (it names the CAS number and the visa) is silent in the CAS slot.
  const casCover = 'Admissions Office\nDear Made Up\nPlease find enclosed your Confirmation of Acceptance for Studies (CAS) statement which includes your CAS number that you must quote when applying for a visa through UK Visas and Immigration.';
  assert.strictEqual(DocKind.check(casCover, 'cas-letter'), null);
  // A CAS statement shows what was paid: silent in a Payment Receipt (as before).
  assert.strictEqual(DocKind.check(cas, 'payment-receipt-2nd-installment'), null);
});

test('a deferred offer letter and an offer letter', () => {
  const deferred = 'Deferral of your offer\nDear Made Up, following your request we have deferred your place to the September 2027 intake. The conditions of your offer stay the same. Please accept your offer again online.';
  assert.strictEqual(DocKind.check(deferred, 'deferred-offer-letter'), null);
  assert.strictEqual(DocKind.check(deferred, 'offer-letter'), null, 'a deferred offer is an offer: no false alarm in the Offer Letter');
  assert.strictEqual(DocKind.check(DOCS.offer[1], 'deferred-offer-letter'), null);
  assert.deepStrictEqual(DocKind.check(deferred, 'cas-letter'), { kind: 'offer', name: 'Deferred Offer Letter' });
});

test('an MOI letter and an English test report share one slot; elsewhere each is named', () => {
  const [, moi] = DOCS.moi;
  const [, ielts] = DOCS.english;
  ['english-test-report', 'medium-of-instruction'].forEach((key) => {
    assert.strictEqual(DocKind.check(moi, key), null);
    assert.strictEqual(DocKind.check(ielts, key), null);
  });
  assert.strictEqual(DocKind.check(moi, 'statement-of-purpose').kind, 'moi');
  assert.strictEqual(DocKind.check(ielts, 'statement-of-purpose').kind, 'english');
  // A degree certificate that says the medium of instruction is still a degree certificate in Academics.
  const degree = 'Example University\nThis is to certify that Made Up, having passed the examination of Bachelor of Business Studies, has been awarded the degree in First Division. The medium of instruction was English.';
  assert.strictEqual(DocKind.check(degree, 'academics'), null);
  // A statement of purpose that names its IELTS score and its medium of instruction stays a statement of purpose.
  const sop = `${DOCS.sop[1]} My IELTS overall band is 6.5 and the medium of instruction of my bachelor was English.`;
  assert.strictEqual(DocKind.check(sop, 'statement-of-purpose'), null);
});

test('the title zone counts twice; a PDF\'s large print joins it; nothing readable says nothing', () => {
  const body = 'Dear Sir or Madam, this letter is written for the file. ';
  const top = 'Letter of Recommendation\n' + body.repeat(8);
  const bottom = body.repeat(8) + '\nLetter of Recommendation';
  assert.ok(DocKind.scores(top).lor > DocKind.scores(bottom).lor);
  assert.strictEqual(DocKind.scores({ text: bottom, big: 'Letter of Recommendation' }).lor, DocKind.scores(top).lor);
  // A scan read badly by a machine (letters, no words) and a short reading: silence.
  const garbage = 'o* t() L() = # #) io U) o n_ c o E o J = () o C # F q) C J c a r N .C c) o M N o c a L T] ! Y f E q, #> o o_ L o- C tuberculosis';
  assert.strictEqual(DocKind.check(garbage, 'passport'), null);
  assert.strictEqual(DocKind.check({ text: '', big: '' }, 'passport'), null);
  // Ligatures from a PDF ("oﬀer", "ofﬁce") are read as plain letters.
  assert.strictEqual(DocKind.check('Conditional Oﬀer\nWe are pleased to oﬀer you a place on the course. Please accept your oﬀer and pay the deposit to secure your place at the university this month.', 'cas-letter').kind, 'offer');
});
