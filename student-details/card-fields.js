// What a student card holds besides the sheet: the choices of every dropdown on the card, the documents a
// student is asked for, and the names of the details. Kept in one place so the card page, the server and the
// Dashboard all read the same lists (a choice added here appears everywhere at once).
// Loaded by the pages as window.CardFields and by the server and the tests with require.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CardFields = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  // "Where exactly": the second step of each Student Source. Each list is only the starting choices: anyone can add a choice
  // that is missing (a new platform, a new event with its date) and it is then offered to everyone, so every student of the
  // same platform or event is tagged with the very same words (see source-options.js). Events and B2B partners have no
  // starting choices: an event is added with its date, a B2B partner comes from the B2B Partners page.
  // The branches. To add a branch, add its name here and in the Users page list of branch teams (shared/teams.js reads this list):
  // the Student Source is then "<name> Branch" (for example "Chitwan Branch"), which is how the incentive sums and the branch
  // accounts have always recognised a branch student.
  const BRANCHES = ['Chitwan', 'Pokhara', 'Palpa', 'Butwal'];
  const branchValue = (name) => `${name} Branch`;
  const isBranchValue = (v) => /\S\s+branch$/i.test(String(v || '').trim());
  // The Student Source as the forms show it (Branch is one choice with a second dropdown) and as the sheet keeps it ("Chitwan Branch").
  // University Partner of a direct application is written "Direct (<university>)" (the owner, 22 Nov 2026). Counted as before, by the
  // university's own name, so the Dashboard, Partners and B2B Partners see a direct application as they always did.
  const plainPartner = (v) => { const t = String(v || '').trim(); const m = /^direct\s*\((.+)\)$/i.exec(t); return m ? m[1].trim() : t; };
  const sourceGroup = (stored) => (isBranchValue(stored) ? 'Branch' : String(stored || '').trim());
  const branchName = (stored) => String(stored || '').trim().replace(/\s+branch$/i, '');
  const storedSource = (group, detail) => (group === 'Branch' ? (detail ? branchValue(detail) : '') : group);
  // Where the student came from, with its details, in a few words: "Chitwan Branch", "Social Media (Facebook)", "Agent (Global Reach)",
  // "Visitor (Walked in)"; '' for no source. `s`: { source, detail, platform } as the card keeps them (the owner, 8 Dec 2026, answer 64).
  function sourceWords(s) {
    const src = String((s && s.source) || '').trim();
    const g = sourceGroup(src);
    if (!g) return '';
    if (g === 'Branch') return src;
    const plain = (v) => String(v || '').replace(/^(Marketing|Event)\s*:\s*/i, '').trim();
    const platform = String((s && s.platform) || '').trim();
    const detail = plain(s && s.detail);
    const parts = g === 'Social Media' ? [platform, detail && detail !== platform ? detail : ''] : [detail];
    const more = parts.filter(Boolean).join(', ');
    return more ? `${g} (${more})` : g;
  }
  // Whether saving `after` over `before` changes a source that is already there (the owner, 8 Dec 2026, answer 64): an empty source or
  // an empty detail being filled in is not asked about; a source, or a detail, already filled in and changed to another is. Returns null
  // when nothing needs asking, else { from, to, branch } in words; `branch` is the line about the branches' lists when the change moves
  // the student into or out of a branch (a branch finds its students by its source). `mine`: the branch sources of the person asking.
  // `openTasks` (the review of 10 Dec 2026): the open tasks given to each branch on this student, by the branch's source value
  // ({ 'Chitwan Branch': 5 }). When the student leaves that branch, the branch no longer sees them (answer 70, point 4), so the question
  // says so (`tasks`): otherwise they would wait unseen until someone found them under "Details to check".
  function sourceChange(before, after, mine = [], openTasks = {}) {
    const b = before || {}; const a = after || {};
    const v = (o, k) => String((o && o[k]) || '').trim();
    const changed = v(b, 'source') && (v(a, 'source') !== v(b, 'source')
      || ['detail', 'platform'].some((k) => v(b, k) && v(a, k) !== v(b, k)));
    if (!changed) return null;
    const from = sourceWords(b) || 'no source';
    const to = sourceWords(a) || 'no source';
    const bFrom = isBranchValue(v(b, 'source')) ? v(b, 'source') : '';
    const bTo = isBranchValue(v(a, 'source')) ? v(a, 'source') : '';
    const own = (x) => (mine || []).includes(x);
    const whose = (x) => (own(x) ? "your branch's" : `${x}'s`);
    let branch = '';
    if (bFrom !== bTo) {
      if (bTo && bFrom) branch = `The student will then show in ${whose(bTo)} list, and no longer in ${whose(bFrom)}.`;
      else if (bTo) branch = `The student will then show in ${whose(bTo)} list.`;
      else branch = `The student will no longer show in ${whose(bFrom)} list.`;
    }
    const left = bFrom && bFrom !== bTo ? Number((openTasks || {})[bFrom]) || 0 : 0;
    // The branch itself loses the card on saving, so it reassigns first; Admin still sees the card, so after saving is fine.
    const it = left === 1 ? 'it' : 'them';
    const tasks = !left ? '' : own(bFrom)
      ? `Your branch has ${left === 1 ? 'an open task' : `${left} open tasks`} on this student, and will no longer see ${it}: press Cancel and reassign ${it} in Tasks first.`
      : `${bFrom} has ${left === 1 ? 'an open task' : `${left} open tasks`} on this student, and will no longer see ${it}: reassign ${it} in Tasks after saving.`;
    return { from, to, branch, tasks };
  }
  const SOURCE_DETAILS = {
    // The platforms students really come from (the owner, 14 Nov 2026: Messenger is Facebook; no leads from YouTube, LinkedIn or Viber).
    // Then the form asks whether it was organic or an advert, and an advert is one of the campaigns on Events and marketing.
    'Social Media': ['Facebook', 'Instagram', 'TikTok', 'WhatsApp'],
    Visitor: ['Walked in', 'Phone call', 'Website form', 'Google search or Maps', 'Signboard or hoarding', 'Newspaper, radio or TV'],
    Reference: [], // typed: who referred the student (the owner, 14 Nov 2026)
    'Language Classes': ['IELTS class', 'PTE class', 'Duolingo class'],
    Events: [],
    Agent: [],
    Branch: BRANCHES,
  };
  // What the "where exactly" box is called for each source, and the sources a new choice can be added to.
  // The values the sheet's Student Source column holds: the sources, and one "<name> Branch" for each branch.
  const STORED_SOURCES = [...Object.keys(SOURCE_DETAILS).filter((k) => k !== 'Branch'), ...BRANCHES.map(branchValue)];
  const SOURCE_DETAIL_LABEL = {
    'Social Media': 'Which platform or page', Visitor: 'How they reached us', Reference: 'Who referred them', 'Language Classes': 'Which class',
    Events: 'Which event or marketing', Agent: 'Which agent', Branch: 'Which branch',
  };
  const SOURCE_CAN_ADD = ['Social Media', 'Visitor', 'Language Classes']; // Events are added by Admin under Events and marketing, not here (the owner, 25 Nov 2026)

  // Nepal's 77 districts, for where a student lives (the owner, 14 Nov 2026: the Dashboard's map of where students come from).
  const DISTRICTS = ["Achham", "Arghakhanchi", "Baglung", "Baitadi", "Bajhang", "Bajura", "Banke", "Bara", "Bardiya", "Bhaktapur", "Bhojpur", "Chitwan", "Dadeldhura", "Dailekh", "Dang", "Darchula", "Dhading", "Dhankuta", "Dhanusha", "Dolakha", "Dolpa", "Doti", "Gorkha", "Gulmi", "Humla", "Ilam", "Jajarkot", "Jhapa", "Jumla", "Kailali", "Kalikot", "Kanchanpur", "Kapilvastu", "Kaski", "Kathmandu", "Kavrepalanchok", "Khotang", "Lalitpur", "Lamjung", "Mahottari", "Makwanpur", "Manang", "Morang", "Mugu", "Mustang", "Myagdi", "Nawalpur (Nawalparasi East)", "Nuwakot", "Okhaldhunga", "Palpa", "Panchthar", "Parasi (Nawalparasi West)", "Parbat", "Parsa", "Pyuthan", "Ramechhap", "Rasuwa", "Rautahat", "Rolpa", "Rukum East", "Rukum West", "Rupandehi", "Salyan", "Sankhuwasabha", "Saptari", "Sarlahi", "Sindhuli", "Sindhupalchok", "Siraha", "Solukhumbu", "Sunsari", "Surkhet", "Syangja", "Tanahun", "Taplejung", "Terhathum", "Udayapur"];
  // The district of a place as people write it ("Butwal", "Pokhara-8, Kaski", "kathmandu"): a district named in it, or the district of
  // a big town. '' when it cannot be told.
  const TOWNS = { butwal: 'Rupandehi', bhairahawa: 'Rupandehi', siddharthanagar: 'Rupandehi', pokhara: 'Kaski', bharatpur: 'Chitwan', narayangarh: 'Chitwan', biratnagar: 'Morang', birgunj: 'Parsa', dharan: 'Sunsari', itahari: 'Sunsari', nepalgunj: 'Banke', dhangadhi: 'Kailali', hetauda: 'Makwanpur', janakpur: 'Dhanusha', damak: 'Jhapa', birtamod: 'Jhapa', tansen: 'Palpa', ghorahi: 'Dang', tulsipur: 'Dang', patan: 'Lalitpur', kirtipur: 'Kathmandu', banepa: 'Kavrepalanchok', dhulikhel: 'Kavrepalanchok', kavre: 'Kavrepalanchok', mahendranagar: 'Kanchanpur', birendranagar: 'Surkhet', gaur: 'Rautahat', kalaiya: 'Bara', lahan: 'Siraha', rajbiraj: 'Saptari', waling: 'Syangja', damauli: 'Tanahun', baglung: 'Baglung', besisahar: 'Lamjung', gorkha: 'Gorkha', bidur: 'Nuwakot', ilam: 'Ilam', nawalparasi: 'Nawalpur (Nawalparasi East)', kawasoti: 'Nawalpur (Nawalparasi East)', parasi: 'Parasi (Nawalparasi West)', ktm: 'Kathmandu' };
  function districtOf(place) {
    const t = String(place || '').toLowerCase();
    if (!t.trim()) return '';
    const named = DISTRICTS.find((d) => t.includes(d.toLowerCase().replace(/\s*\(.*\)$/, '')));
    if (named) return named;
    const town = Object.keys(TOWNS).find((k) => new RegExp(`\\b${k}\\b`).test(t));
    return town ? TOWNS[town] : '';
  }
  // As written in the passport (the owner, 21 Nov 2026: as Route2Uni keeps it); optional.
  const GENDERS = ['Female', 'Male', 'Other'];
  const NATIONALITIES = ['Nepali', 'Indian', 'Chinese', 'Bangladeshi', 'Bhutanese', 'Sri Lankan', 'Pakistani', 'Other'];
  const SOURCE_WAYS = ['Organic', 'Advert'];
  // The study levels offered (the owner, 14 Nov 2026: an MBA is postgraduate). The two older ones a card may still hold stay readable.
  const STUDY_LEVELS = ['Foundation', 'International Year 1', 'Top-up (final year)', 'Undergraduate', 'Pre-Masters', 'Postgraduate', 'Masters by Research or PhD'];
  const OLDER_STUDY_LEVELS = { MBA: 'Postgraduate', 'MRes or PhD': 'Masters by Research or PhD' };
  const QUALIFICATIONS = ['SEE (Grade 10)', '+2 or Grade 12', 'A Levels', 'Diploma or PCL', 'Bachelor (3 years)', 'Bachelor (4 years)', 'Masters'];
  const ENGLISH_TESTS = ['IELTS Academic', 'IELTS UKVI', 'PTE Academic', 'PTE UKVI', 'Duolingo', 'TOEFL iBT', 'OET', 'University Internal Test', 'MOI or Waiver', 'Not Taken Yet'];
  // Why a student did not go on. Fixed choices, so the Dashboard can count them (free typing would give ten spellings of one reason).
  const LOST_REASONS = [
    'Chose another consultancy', 'Applied by themselves', 'Chose another country', 'Fees or deposit too high',
    'Funds or bank balance not ready', 'English score not enough', 'Grades or study gap not accepted',
    'Course or university not available with us', 'University rejected the application', 'Failed the credibility or Pre-CAS interview',
    'Visa refused', 'Family or personal decision', 'Postponed to a later intake', 'Stopped answering', 'Duplicate or wrong entry', 'Other',
  ];
  // The stages at which a lost reason is asked for: the stages off the way (shared/teams.js LEFT_STAGES; this file is loaded before
  // teams.js, so the list is written here too, and test/v16-stages.test.js keeps the two the same). Version 1.6: PCI Failed.
  const LOST_STAGES = ['Withdrawn', 'Hold', 'Defer', 'Visa Rejected', 'PCI Failed'];
  // The kinds notes were once kept with. A new note is always a plain note (the owner, 14 Nov 2026); the others stay readable.
  const NOTE_KINDS = [
    { key: 'note', text: 'Note' }, { key: 'call', text: 'Phone call' }, { key: 'meeting', text: 'Office visit' }, { key: 'message', text: 'Message' },
    // Written by Student Recruit 360 itself: a stage moved on ("Moved to Mock Stage"), and a call from the follow-up list that nobody answered. Neither
    // counts as speaking to the student (the owner, 21 Nov 2026).
    { key: 'stage', text: 'Stage' }, { key: 'try', text: 'Called, no answer' },
  ];
  // The Follow-up Team's tags (the owner, 21 Nov 2026): how warm a student is, one at a time, changed with one press in the follow-up
  // list. The table shows the short form.
  const FOLLOW_TAGS = [
    { key: 'Interested', short: 'INT' }, { key: 'Decision Making', short: 'DM' }, { key: 'Cold', short: 'COLD' },
  ];

  // Version 1.1 (the owner, 29 Nov 2026): NIEC keeps no documents list, so the checklist of documents (and its {documents_list}
  // word in messages) was removed.

  // The details kept on the card, with the name shown and how each is typed. `list` names one of the lists above.
  const PROFILE_FIELDS = [
    { key: 'sourceDetail', label: 'Where exactly', max: 120 },
    { key: 'sourceRemarks', label: 'Campaign or remarks', max: 160 },
    { key: 'inquiryDate', label: 'First inquiry day', type: 'date' },
    { key: 'inquiryTime', label: 'First inquiry time', max: 12 }, // "9:21 pm", from a lead list
    { key: 'studyLevel', label: 'Study level', list: 'STUDY_LEVELS' },
    { key: 'qualification', label: 'Highest qualification', list: 'QUALIFICATIONS' },
    { key: 'grade', label: 'GPA or percentage', max: 40 },
    { key: 'passedYear', label: 'Year passed', max: 10 },
    { key: 'gapYears', label: 'Study gap (years)', max: 4 },
    { key: 'englishTest', label: 'English test', list: 'ENGLISH_TESTS' },
    { key: 'englishScore', label: 'English score', max: 60 },
    { key: 'englishBand', label: 'Lowest English band', max: 10 }, // the lowest of the four parts (the eligibility finder)
    { key: 'budget', label: 'Budget for the first year (GBP)', max: 60 },
    { key: 'location', label: 'Where in the UK', max: 120 },
    { key: 'subject', label: 'Subject or course wanted', max: 160 },
    { key: 'optionRemarks', label: 'Remarks for the university options', max: 1500 },
    // The phone (last 10 digits), email and name a lead list gave, kept so a student removed from the sheet is not added back by a list.
    { key: 'leadContact', label: 'Phone and email from a lead list', max: 300 },
    // The event or campaign whose uploaded list added this student (so its students can be removed again to upload a better list).
    { key: 'fromList', label: 'Added by the list of', max: 20 },
    { key: 'lostReason', label: 'Why the student did not go on', list: 'LOST_REASONS' },
    // From the passport (the owner, 14 Nov 2026): the date of birth, the passport number, the address as written in it and the
    // nationality. The address gives the district for the Dashboard's map; the nationality counts the students from outside Nepal.
    // Who last saved the profile with Edit profile, and when (the owner, 21 Nov 2026: every change shows who saved it and when). Set
    // by the server only, never typed.
    { key: 'savedAt', label: 'Profile last saved', max: 40 },
    { key: 'savedBy', label: 'Profile saved by', max: 80 },
    { key: 'dob', label: 'Date of birth', type: 'date' },
    { key: 'passportNo', label: 'Passport number', max: 20 },
    { key: 'address', label: 'Address (as in the passport)', max: 200 },
    { key: 'nationality', label: 'Nationality', list: 'NATIONALITIES' },
    // Also from the passport (the owner, 21 Nov 2026): when it runs out (a visa needs six months or more left), and the gender. Optional.
    { key: 'passportExpiry', label: 'Passport expiry', type: 'date' },
    { key: 'gender', label: 'Gender', list: 'GENDERS' },
    // How a Social Media student came: the platform, and whether by itself or from an advert (the advert is the campaign in
    // sourceDetail, so it is counted in its cost).
    { key: 'sourcePlatform', label: 'Platform', max: 40 },
    { key: 'sourceWay', label: 'Organic or advert', list: 'SOURCE_WAYS' },
    // Kept only so the few values saved on 14 Nov 2026 are not lost; no longer asked (the address replaces them).
    { key: 'livesIn', label: 'Lived in (district)', list: 'DISTRICTS' },
    { key: 'homeDistrict', label: 'Home district', list: 'DISTRICTS' },
  ];

  // The sheet's columns in the groups the card shows them in (the card never changes them: the sheet does).
  const SHEET_SECTIONS = [
    { title: 'Application', columns: ['APPLICATION STATUS', 'APPLICATION SUBMISSION DATE', 'OFFER RECEIVED DATE', 'DEFER OFFER REQUESTED DATE', 'DEFER OFFER RECEIVED DATE', 'UNIVERSITY NAME', 'COURSE NAME', 'RECEIVING PARTNER', 'UNIVERSITY PARTNER', 'LANGUAGE TEST DATE', 'STUDENT ID'] },
    { title: 'Interviews and documents', columns: ['NOC', 'NOC NUMBER', 'MOCK SCHEDULE 1', 'FEEDBACK 1', 'MOCK SCHEDULE 2', 'FEEDBACK 2', 'MOCK SCHEDULE 3', 'FEEDBACK 3', 'MOCK SCHEDULE 4', 'FEEDBACK 4', 'PRE CAS INTERVIEW', 'MEDICAL REPORT'] },
    // Version 1.6, task J: four installments, each with its day and how it was paid; the UKVI interview and the visa refused day.
    { title: 'Fees and payment', columns: ['GROSS FEE', 'SCHOLARSHIP', 'FEE AFTER SCHOLARSHIP', 'EARLY BIRD DISCOUNT', 'ADDITIONAL DISCOUNT', 'TUITION FEE DEPOSIT(1st Installment)', 'TUITION FEE DEPOSIT(2nd Installment)', 'TUITION FEE DEPOSIT(3rd Installment)', 'TUITION FEE DEPOSIT(4th Installment)', 'REMAINING TUITION FEE', 'PAYMENT DATE', 'PAID THROUGH (1ST INSTALLMENT)', '2ND INSTALLMENT DATE', 'PAID THROUGH (2ND INSTALLMENT)', '3RD INSTALLMENT DATE', 'PAID THROUGH (3RD INSTALLMENT)', '4TH INSTALLMENT DATE', 'PAID THROUGH (4TH INSTALLMENT)'] },
    { title: 'CAS and visa', columns: ['CAS REQUESTED DATE', 'CAS RECEIVED DATE', 'VISA LODGE DATE', 'VFS ATTENDED DATE', 'UKVI INTERVIEW', 'UKVI INTERVIEW RESULT', 'VISA RECEIVED DATE', 'VISA REFUSED DATE', 'E-VISA', 'UK CONTACT NUMBER'] },
  ];
  const COLUMN_LABELS = {
    'APPLICATION STATUS': 'Stage', 'APPLICATION SUBMISSION DATE': 'Application submitted', 'OFFER RECEIVED DATE': 'Offer received',
    'CONTACT NUMBER': 'Contact number (WhatsApp)', 'LANGUAGE TEST DATE': 'Language test', 'GROSS FEE': 'Gross fee (£)', SCHOLARSHIP: 'Scholarship (£ or %)',
    'FEE AFTER SCHOLARSHIP': 'Fee after scholarship (£)', 'EARLY BIRD DISCOUNT': 'Early bird discount (£ or %)', 'ADDITIONAL DISCOUNT': 'Additional discount (£ or %)',
    'TUITION FEE DEPOSIT(1st Installment)': '1st installment paid (£)', 'TUITION FEE DEPOSIT(2nd Installment)': '2nd installment paid (£)',
    'TUITION FEE DEPOSIT(3rd Installment)': '3rd installment paid (£)', 'TUITION FEE DEPOSIT(4th Installment)': '4th installment paid (£)',
    'REMAINING TUITION FEE': 'Remaining tuition fee (£)', 'PRE CAS INTERVIEW': 'Pre-CAS interview', 'E-VISA': 'E-Visa',
    'PAYMENT DATE': 'Payment date (1st installment)', '2ND INSTALLMENT DATE': '2nd installment date', '3RD INSTALLMENT DATE': '3rd installment date',
    '4TH INSTALLMENT DATE': '4th installment date', 'PAID THROUGH (1ST INSTALLMENT)': 'Paid through (1st installment)',
    'PAID THROUGH (2ND INSTALLMENT)': 'Paid through (2nd installment)', 'PAID THROUGH (3RD INSTALLMENT)': 'Paid through (3rd installment)',
    'PAID THROUGH (4TH INSTALLMENT)': 'Paid through (4th installment)', 'UKVI INTERVIEW': 'UKVI interview', 'UKVI INTERVIEW RESULT': 'UKVI interview result',
    'VISA REFUSED DATE': 'Visa refused date', 'DEFER OFFER REQUESTED DATE': 'Defer offer requested', 'DEFER OFFER RECEIVED DATE': 'Defer offer received',
  };
  const KEEP_CAPS = new Set(['CAS', 'NOC', 'UK', 'VFS', 'ID', 'UKVI']);
  const columnLabel = (col) => COLUMN_LABELS[col] || String(col).split(' ')
    .map((w, i) => (KEEP_CAPS.has(w) ? w : (i === 0 ? w.charAt(0) + w.slice(1).toLowerCase() : w.toLowerCase()))).join(' ');

  // The contact number as it is saved (the owner, 30 Nov 2026): digits only, no spaces, dashes (of any kind), dots or brackets.
  // A Nepal number is kept as its own 10 digits ("+977 981-2345678" and "977 9812345678" become "9812345678"); a number of another
  // country keeps its code with a + in front ("+44 7911 123456" and "0044 7911 123456" become "+447911123456").
  function cleanPhone(raw) {
    const t = String(raw ?? '').trim();
    if (!t) return '';
    let d = t.replace(/\D/g, '');
    let abroad = t.startsWith('+');
    if (!abroad && d.startsWith('00')) { d = d.slice(2); abroad = true; }
    if (d.length === 13 && d.startsWith('977')) return d.slice(3);
    return abroad && d ? '+' + d : d;
  }
  // Whether what was typed is a phone number at all (digits, with spaces, dashes, dots or brackets between them).
  const phoneLooksRight = (raw) => {
    const t = String(raw ?? '').trim();
    return t === '' || (/^\+?[\d\s().\u2010-\u2015\u2212-]{6,40}$/.test(t) && t.replace(/\D/g, '').length >= 6 && t.replace(/\D/g, '').length <= 15);
  };

  // A Nepal mobile number as WhatsApp wants it (country code, digits only): "9801234567" and "+977 980-1234567"
  // both become "9779801234567". A number that already carries another country code is kept. '' when it is not a number.
  function whatsappNumber(raw) {
    let d = String(raw ?? '').replace(/[^\d+]/g, '');
    if (d.startsWith('+')) d = d.slice(1);
    else if (d.startsWith('00')) d = d.slice(2);
    else if (/^9[678]\d{8}$/.test(d)) d = '977' + d; // a Nepal mobile typed without the country code
    else if (/^0\d{9,10}$/.test(d)) d = '977' + d.slice(1);
    d = d.replace(/\D/g, '');
    return d.length >= 8 && d.length <= 15 ? d : '';
  }

  // What a task is about (the owner, 15 Nov 2026): a tag, so Today can show the tasks in calm groups. NOC and Medical are tags of
  // their own (the owner, 15 Nov 2026), as each is its own piece of work for the team.
  const TASK_TAGS = [['application', 'Application'], ['offer', 'Offer request'], ['mock', 'Mock interview'], ['mock-feedback', 'Feedback'], ['mock-booking', 'Date booking'], ['mock-precas', 'Pre-CAS result'], ['payment', 'Payment'], ['documents', 'Documents'], ['noc', 'NOC'], ['medical', 'Medical'], ['visa', 'Visa and CAS'], ['other', 'Other']];
  const TASK_TAG_IDS = TASK_TAGS.map(([k]) => k);
  // The tags a person chooses from when giving or editing a task (the owner, 20 Nov 2026): Application, Mock interview, Documents, NOC,
  // Medical and Other. Offer request, Payment and Visa and CAS are no longer offered; tasks that already carry one keep it and still show
  // it (Student Recruit 360's own "Offer request" task after a submission keeps its tag), so stored tasks keep their meaning.
  // Documents is no longer a kind of its own (the owner, 21 Nov 2026): documents are part of the application, so the five kinds a person
  // chooses from are Application, Mock interview, NOC, Medical and Other. Offer request is made by Student Recruit 360 only, after an application is
  // submitted. The Documents tasks already saved were moved to Application once at start-up (see server.js).
  const TASK_TAGS_CHOOSABLE = TASK_TAGS.filter(([k]) => ['application', 'documents', 'mock', 'mock-feedback', 'mock-booking', 'mock-precas', 'noc', 'medical', 'other'].includes(k)); // Documents is a kind a person can choose again (the owner, 25 Nov 2026): for example the Application Team asking a branch for an additional document
  // A course leaves the Shortlist for good once it has gone to the Application Team (the owner, 18 Nov 2026): given to the team, applied
  // to, answered (offer, refused, withdrawn) or decided not to be submitted. The Shortlist holds only courses still to be assigned.
  const WITH_TEAM = (o) => Boolean(o && (o.sent || o.applied || o.offer || o.refused || o.withdrawn || o.skipped));
  const onShortlist = (o) => !WITH_TEAM(o);
  // The tag a task gets when none was chosen (older tasks, or a quick assign): from the words, then the team, then the student's stage.
  // The Mock Team's four kinds of work (the owner, 25 Nov 2026): Mock interview (a mock to book), Feedback (of a mock held), Date booking (the Pre-CAS or final
  // interview to book) and Pre-CAS result. A task typed by hand is read from its words; the Mock interview is the kind left over.
  function mockSub(t, team) {
    const mockish = team === 'mock' || /\b(mock|interview|pre-?cas|final)\b/.test(t);
    if (!mockish) return '';
    if (/\bfeedback\b/.test(t)) return 'mock-feedback';
    if (/\bpre-?cas\b[^.]*\b(results?|passed|fail(ed)?)\b|\bresults?\b[^.]*\bpre-?cas\b/.test(t)) return 'mock-precas';
    if (/\b(book|booking|booked|date)\b[^.]*\b(pre-?cas|final)\b|\b(pre-?cas|final)\b[^.]*\b(book|booking|booked|date)\b/.test(t)) return 'mock-booking';
    return '';
  }
  // A "Mock interview" task saved before the four kinds existed carried its kind in its first words.
  const legacyMock = (text) => { const t = String(text || '').trim().toLowerCase(); return /^feedback\b|^write the feedback of mock/.test(t) ? 'mock-feedback' : /^final interview booking/.test(t) ? 'mock-booking' : /^pre-?cas interview result/.test(t) ? 'mock-precas' : ''; };
  function guessTaskTag(text, team, stage) {
    const t = String(text || '').toLowerCase();
    if (/^offer request\b/.test(t)) return 'offer'; // the task made when an application is submitted
    if (/\boffer (letter|request)\b|\b(chase|follow up|check)\b.*\boffer\b/.test(t)) return 'offer'; // asking a university for the offer letter is an Offer request (the owner, 25 Nov 2026)
    // The Follow-up Team calls and talks: a task for it is never read as payment, visa or application work from its words (a word like
    // "deposit" once made the "Mark as done?" window ask the team about a payment). A kind chosen by the giver still counts.
    if (team === 'followup') return 'other';
    if (/\bnoc\b|no objection/.test(t)) return 'noc';
    // "medicals", "medical test", "IOM", "TB test", "chest x-ray", "health check" (the owner, 15 Nov 2026: medical tasks were tagged
    // Other or Payment). The health surcharge (IHS) is a payment, not a medical.
    if (/\b(medicals?|health ?check|iom|tb|tuberculosis|x-?ray|clinic|hospital|doctor)\b/.test(t)) return 'medical';
    if (/\b(pay|payment|deposit|fee|fees|invoice|receipt|tuition|refund)\b/.test(t)) return 'payment';
    { const sub = mockSub(t, team); if (sub) return sub; }
    if (/\bpre-?cas\b/.test(t)) return 'mock'; // the Pre-CAS interview is the last mock, not the visa
    if (/\b(visa|cas|vfs|biometric|e-?visa|brp|lodge)\b/.test(t)) return 'visa';
    if (/\b(mock|interview|pre-?cas)\b/.test(t)) return 'mock';
    // Asking the student for a document (a missing transcript, a passport copy) is a Documents task: finishing it asks nothing about a university (the owner, 25 Nov 2026).
    if (/\b(ask|request|collect|remind|chase|get)\b.*\b(document|documents|passport|transcript|certificate|bank statement|sop|cv|ielts|pte|toefl|moi)\b/.test(t)) return 'documents';
    // Documents are part of the application (the owner, 21 Nov 2026).
    if (/\b(document|documents|passport|transcript|certificate|bank statement|sop|cv|ielts|pte|toefl|moi)\b/.test(t)) return 'application';
    if (/\b(apply|application|submit|offer|portal|university|course)\b/.test(t)) return 'application';
    if (team === 'mock') return 'mock';
    if (team === 'application') return 'application';
    const st = String(stage || '');
    if (/Payment/.test(st)) return 'payment';
    if (/CAS|Visa/.test(st)) return 'visa';
    if (/Mock/.test(st)) return 'mock';
    if (/Application/.test(st)) return 'application';
    return 'other';
  }
  const taskTag = (task, stage) => (TASK_TAG_IDS.includes(task && task.tag) ? (task.tag === 'mock' ? legacyMock(task.text) || 'mock' : task.tag) : guessTaskTag(task && task.text, task && task.team, stage));
  const isMockTag = (k) => k === 'mock' || k === 'mock-feedback' || k === 'mock-booking' || k === 'mock-precas';
  // The task Student Recruit 360 gives by itself on the day of a medical test ("Medical test of 19 Nov 2026 at Norvic: is the report received?").
  // It is about the report, not about booking, so finishing it never asks for a booking again (see finishPlan in portal-api.js).
  const isReportCheck = (task) => /^Medical test of .+: is the report received\?$/i.test(String((task && task.text) || '').trim());
  // How important a task is, chosen by whoever gives it (the owner, 15 Nov 2026): every task is Priority unless it is marked Super
  // priority or Medium. Older tasks with nothing chosen count as Priority.
  const TASK_PRIORITIES = [['super', 'Super priority'], ['high', 'Priority'], ['medium', 'Medium']];
  const TASK_PRIORITY_IDS = TASK_PRIORITIES.map(([k]) => k);
  const taskPriorityOf = (task) => (TASK_PRIORITY_IDS.includes(task && task.priority) ? task.priority : 'high');

  // ---- Each student's documents (version 1.6, task J; the owner, 4 Dec 2026, answer 34) ----
  // A fixed list of types per tab of the student card, in the owner's words and capitals; nothing is typed. Each type holds one
  // file; a new upload replaces it, and a file can be removed (answer 83: View, Change, Upload). Every type but Additional / Supporting Document counts as
  // needed, so a tab's badge shows how many of its documents are still missing.
  // Answer 80 (the owner, 10 Dec 2026): one document "English Test Report / Medium Of Instruction" in place of the two (a student who
  // applied with an MOI showed "English Test Report" missing). Either kind of file completes it. It keeps the English Test Report's key,
  // so every file kept under it stays where it is; a Medium Of Instruction kept before stays readable under its own key (`olderOf`:
  // shown in the one slot, never listed or uploaded on its own). A new upload is kept under the one key.
  // Answer 84 (the owner, 10 Dec 2026): "Offer Letter" (needed once an offer is recorded on the card, optional before) and "Deferred
  // Offer Letter" (listed and needed only for a deferred student, `when: 'deferred'`), named "Offer Letter_<Student Name>" as the others.
  // Not `required` in general: `when` says when each counts as missing (documentWhen), so the card says "Optional" until then.
  const DOCUMENT_TYPES = Object.freeze([
    ...['Academics', 'Passport', ['English Test Report / Medium Of Instruction', 'english-test-report'], 'Curriculum Vitae', 'Letter Of Recommendation',
      ['Medium Of Instruction', 'medium-of-instruction', 'english-test-report'], 'Statement Of Purpose', { name: 'Offer Letter', when: 'offer' },
      { name: 'Deferred Offer Letter', when: 'deferred' }, 'Additional / Supporting Document']
      .map((x) => (Array.isArray(x) ? { name: x[0], key: x[1], tab: 'application', ...(x[2] ? { olderOf: x[2] } : {}) } : typeof x === 'object' ? { ...x, tab: 'application' } : { name: x, tab: 'application' })),
    { name: 'Pre-CAS Interview Result', tab: 'mock' },
    ...['1st', '2nd', '3rd', '4th'].map((n) => ({ name: `Payment Receipt ${n} Installment`, tab: 'payment' })),
    // The CAS tab also holds what the university asks for before the CAS (the owner, 5 Dec 2026): the medical report and the
    // education loan or bank statement.
    { name: 'CAS Letter', tab: 'cas' }, { name: 'Medical Report', tab: 'cas' }, { name: 'Education Loan / Bank Statement', tab: 'cas' },
    { name: 'E-Visa', tab: 'visa' }, { name: 'Share Code', tab: 'visa' },
  ].map((d) => Object.freeze({ ...d, key: d.key || d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), required: d.name !== 'Additional / Supporting Document' && !d.olderOf && !d.when })));
  const documentType = (key) => DOCUMENT_TYPES.find((d) => d.key === key || d.name === key) || null;
  // The document types a tab lists (an older type kept only to be read, `olderOf`, is shown inside the type it was joined into).
  const documentTypesOf = (tab) => DOCUMENT_TYPES.filter((d) => d.tab === tab && !d.olderOf);
  // The keys whose files fill one listed type: its own, then the older ones joined into it (answer 80).
  const documentKeysOf = (key) => [key, ...DOCUMENT_TYPES.filter((d) => d.olderOf === key).map((d) => d.key)];
  // The name a document is saved under: "<Document Type>_<Student Name>.<ext>" (the owner: "Academics_Sarita Adhikari.pdf"), the
  // student's name with its own spaces and no underscore in it. A character no file name may hold (a slash, a colon ...) becomes a dash.
  // Up to three files of one type (the owner, 5 Dec 2026): the 2nd and 3rd are "<Type>_<Name> (2).pdf" and "(3)".
  const MAX_DOCUMENT_FILES = 3;
  function documentName(type, studentName, ext, slot = 1) {
    const clean = (v) => String(v || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' - ').replace(/_/g, ' ').replace(/\s+/g, ' ').replace(/(\s-\s)+/g, ' - ').trim();
    const t = String(type || '').replace(/\s*\/\s*/g, '-');
    const n = Number(slot) > 1 ? ` (${Number(slot)})` : '';
    return `${clean(t)}_${clean(studentName) || 'Student'}${n}${String(ext || '').toLowerCase()}`;
  }

  // ---- A deferred student keeps its progress (answer 84, the owner, 10 Dec 2026) ----
  // A student with an application (a course applied to or an offer on the card, or an application or offer day on All Students) who is
  // deferred moves to the intake Admin or the Manager chooses (the next one first) at Application Stage, everything kept; the row holds
  // where from and when (`_deferredFrom`), and the card asks for the two days below and the Deferred Offer Letter. Nothing is filled in by
  // itself: a day is what was saved for the event (decision 2). A student with no application is deferred as before (Inquiry, next intake).
  const DEFER_REQUESTED = 'DEFER OFFER REQUESTED DATE';
  const DEFER_RECEIVED = 'DEFER OFFER RECEIVED DATE';
  const DEFER_COLUMNS = Object.freeze([DEFER_REQUESTED, DEFER_RECEIVED]);
  const DEFER_LABELS = Object.freeze({ [DEFER_REQUESTED]: 'Defer Offer Requested Date', [DEFER_RECEIVED]: 'Defer Offer Received Date' });
  const isoDay = (v) => {
    const t = String(v ?? '').trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t); let y; let mo; let d;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) { y = +m[3]; mo = +m[1]; d = +m[2]; } else return '';
    const x = new Date(Date.UTC(y, mo - 1, d));
    return x.getUTCFullYear() === y && x.getUTCMonth() === mo - 1 && x.getUTCDate() === d ? `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '';
  };
  const optionList = (options) => (Array.isArray(options) ? options.filter(Boolean) : []);
  // Whether the student has an application: a course applied to or an offer on the card, or an application or offer day on All Students.
  const hasApplication = (row, options) => optionList(options).some((o) => o.applied || o.offer)
    || Boolean(isoDay(row && row['APPLICATION SUBMISSION DATE'])) || Boolean(isoDay(row && row['OFFER RECEIVED DATE']));
  // Whether an offer is recorded (an application with an offer on the card, or the offer day of an older student on All Students).
  const hasOffer = (row, options) => optionList(options).some((o) => o.offer) || Boolean(isoDay(row && row['OFFER RECEIVED DATE']));
  // The deferral kept on the row, or null: { from, to, on, by } (intake names, the office day, who chose it).
  const deferredOf = (row) => {
    const d = row && row._deferredFrom;
    return d && typeof d === 'object' && String(d.from || '').trim() && String(d.to || '').trim() ? d : null;
  };
  const MONTH_WORDS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayInWords = (v) => { const d = isoDay(v); if (!d) return String(v ?? '').trim(); const [y, m, x] = d.split('-').map(Number); return `${x} ${MONTH_WORDS[m - 1]} ${y}`; };
  // The card's banner: "Deferred from Sep Intake 2026 to Jan Intake 2027 on 10 Dec 2026".
  const deferBanner = (d) => (d ? `Deferred from ${d.from} to ${d.to}${isoDay(d.on) ? ` on ${dayInWords(d.on)}` : ''}` : '');
  // The two days still missing on a deferred student (none on any other student).
  const deferMissing = (row, deferred) => (deferred ? DEFER_COLUMNS.filter((c) => !isoDay(row && row[c])) : []);
  // Why the two days as they will be saved (`after`) are refused, or '': a real day, not after `today`, received not before requested.
  function deferDatesProblem(after, today) {
    const a = after || {};
    for (const c of DEFER_COLUMNS) {
      const v = String(a[c] ?? '').trim();
      if (v && !isoDay(v)) return `${DEFER_LABELS[c]}: choose a real date.`;
      if (v && today && isoDay(v) > today) return `${DEFER_LABELS[c]} ${dayInWords(v)} is in the future. Save the day it really happened.`;
    }
    const req = isoDay(a[DEFER_REQUESTED]); const rec = isoDay(a[DEFER_RECEIVED]);
    if (req && rec && rec < req) return `The deferred offer cannot be received before it was requested: Defer Offer Received Date ${dayInWords(rec)} is before Defer Offer Requested Date ${dayInWords(req)}.`;
    return '';
  }
  // Whether a document of the Application tab counts as missing now (only those with `when`; every other type as before).
  //   Offer Letter: once an offer is recorded. Deferred Offer Letter: on a deferred student only (and listed only for one).
  const documentWhen = (t, { row, options, deferred } = {}) => {
    if (!t || !t.when) return true;
    if (t.when === 'offer') return hasOffer(row, options);
    if (t.when === 'deferred') return Boolean(deferred);
    return true;
  };

  // Money on the student card (the full check of version 1.6, finding 10): always two decimals, the minus before the pound sign
  // ("£11,750.00", "-£95,249.50"). One function for the card page and for the server's "Check before saving" words.
  function pounds(n) {
    const v = Math.round((Number(n) || 0) * 100) / 100;
    return `${v < 0 ? '-' : ''}£${Math.abs(v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  // NIEC's response time on what an agent sent it (round 2, AGENT-PORTAL-RESEARCH.md idea 5), said honestly from the saved dates:
  // "Answered in 5 hours" once NIEC answered, else "Sent 2 days ago, waiting on NIEC". `reply`: { sentAt, answeredAt } (ISO times).
  function spanWords(ms) {
    const m = Math.max(0, Math.round(ms / 60000));
    if (m < 60) return m <= 1 ? '1 minute' : `${m} minutes`;
    const h = Math.round(m / 60);
    if (h < 24) return h === 1 ? '1 hour' : `${h} hours`;
    const d = Math.round(h / 24);
    return d === 1 ? '1 day' : `${d} days`;
  }
  function agentReply(reply, nowMs) {
    const sent = Date.parse((reply && reply.sentAt) || '');
    if (!Number.isFinite(sent)) return null;
    const answered = Date.parse((reply && reply.answeredAt) || '');
    if (Number.isFinite(answered)) return { waiting: false, text: `Answered in ${spanWords(answered - sent)}` };
    const ago = (Number.isFinite(nowMs) ? nowMs : Date.now()) - sent;
    return { waiting: true, text: `Sent ${ago < 60000 ? 'just now' : `${spanWords(ago)} ago`}, waiting on NIEC` };
  }

  return {
    pounds, agentReply, TASK_TAGS, TASK_TAG_IDS, TASK_TAGS_CHOOSABLE, isMockTag, guessTaskTag, WITH_TEAM, onShortlist, taskTag, isReportCheck, TASK_PRIORITIES, TASK_PRIORITY_IDS, taskPriorityOf, BRANCHES, STORED_SOURCES, branchValue, isBranchValue, plainPartner, sourceGroup, branchName, storedSource, sourceWords, sourceChange,
    SOURCE_DETAILS, SOURCE_DETAIL_LABEL, SOURCE_CAN_ADD, STUDY_LEVELS, QUALIFICATIONS, ENGLISH_TESTS, LOST_REASONS, LOST_STAGES,
    DOCUMENT_TYPES, documentType, documentTypesOf, documentKeysOf, documentName, MAX_DOCUMENT_FILES, documentWhen,
    DEFER_REQUESTED, DEFER_RECEIVED, DEFER_COLUMNS, DEFER_LABELS, hasApplication, hasOffer, deferredOf, deferBanner, deferMissing, deferDatesProblem,
    OLDER_STUDY_LEVELS, DISTRICTS, districtOf, NATIONALITIES, SOURCE_WAYS, NOTE_KINDS, FOLLOW_TAGS, PROFILE_FIELDS, GENDERS, SHEET_SECTIONS, columnLabel, whatsappNumber, cleanPhone, phoneLooksRight,
  };
});
