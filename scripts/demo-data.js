// Made-up data for trying the system on your own computer (see scripts/local-demo.js) and for the tests of the
// Dashboard figures. Nothing here is a real student: the names are put together at random, every email ends in
// example.com and every phone number starts with 98000. The same seed always gives the same data.

const { DEFAULT_COLUMNS } = require('../student-details/workbook');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Aarav', 'Sita', 'Ram', 'Gita', 'Hari', 'Maya', 'Bikash', 'Anju', 'Suresh', 'Puja', 'Nabin', 'Sarita', 'Dipak', 'Rina', 'Kiran', 'Asmita', 'Roshan', 'Bina', 'Sagar', 'Nisha',
  'Prakash', 'Sabina', 'Anil', 'Kabita', 'Rajan', 'Sunita', 'Manoj', 'Laxmi', 'Sandip', 'Pramila', 'Ujjwal', 'Srijana', 'Bishal', 'Alisha', 'Niraj', 'Samjhana', 'Pawan', 'Karuna', 'Sujan', 'Rekha'];
const LAST = ['Sharma', 'Thapa', 'Gurung', 'Shrestha', 'Adhikari', 'Karki', 'Rai', 'Tamang', 'Poudel', 'Bhandari', 'KC', 'Magar', 'Lama', 'Neupane', 'Basnet', 'Khadka', 'Acharya', 'Subedi', 'Maharjan', 'Pandey'];
const COUNSELORS = ['Asha Demo', 'Bikram Demo', 'Sunita Demo'];
const UNIVERSITIES = [
  [['University of West London', 'Official Rep'], 0.42], [['Ulster University', 'QA'], 0.15], [['University of Roehampton', 'OIEG'], 0.11], [['Bangor University', 'Official Rep'], 0.1],
  [['York St John University', 'Adventus'], 0.09], [['Middlesex University', 'Official Rep'], 0.07], [['University of East London', 'Adventus'], 0.06],
];
const COURSES = {
  Postgraduate: ['MSc Cyber Security', 'MSc Data Science', 'MSc International Business', 'MSc Project Management', 'MSc Public Health', 'MSc Digital Marketing', 'MSc Computer Science'],
  MBA: ['MBA', 'MBA Healthcare Management'],
  Undergraduate: ['BSc (Hons) Business Management', 'BSc (Hons) Computer Science', 'BSc (Hons) Nursing - Adult', 'BA (Hons) Accounting and Finance'],
  'Top-up (final year)': ['BSc (Hons) Nursing Top-up', 'BA (Hons) Business Top-up'],
};
const SOURCES = [
  ['Social Media', 0.3, ['Facebook or Instagram advert (Meta Ads)', 'Facebook or Instagram advert (Meta Ads)', 'TikTok', 'Instagram', 'WhatsApp', 'Facebook page', 'Messenger']],
  ['Reference', 0.2, ['Current or past student', 'Friend or family of the student', 'Staff member', 'Teacher or college']],
  ['Visitor', 0.14, ['Walked in', 'Phone call', 'Website form', 'Google search or Maps']],
  ['Events', 0.11, []],
  ['Agent', 0.1, []],
  ['Language Classes', 0.05, ['IELTS class', 'PTE class']],
  ['Chitwan Branch', 0.05, ['Walked in', 'Facebook page', 'Reference']],
  ['Pokhara Branch', 0.05, ['Walked in', 'TikTok', 'Reference']],
];
const SOCIAL_CAMPAIGNS = ['Nepal Bandha awareness campaign', 'UK scholarship video ad', 'Study in the UK reels', 'Partner page share (college)', 'IELTS free class promotion'];
// How likely a student of each source is to go all the way, so the channels differ the way they do in real life.
const SOURCE_STRENGTH = { 'Social Media': 0.75, Reference: 1.35, Visitor: 1.1, Events: 1.0, Agent: 1.15, 'Language Classes': 1.25, 'Chitwan Branch': 0.95, 'Pokhara Branch': 0.95 };
const EVENTS = [
  { name: 'UK Study Seminar, Pokhara (March 2026)', date: '2026-03-14', endDate: '2026-03-14', type: 'Seminar or information session', place: 'Pokhara', cost: 85000, registered: 140, attended: 82, universities: 'University of West London, Bangor University', note: 'Joint session with two university representatives.' },
  { name: 'UK Education Fair, Kathmandu (August 2026)', date: '2026-08-08', endDate: '2026-08-10', type: 'Education fair', place: 'Kathmandu', cost: 240000, registered: 420, attended: 265, universities: 'UWL, Ulster, Roehampton, Middlesex, York St John', note: 'Held one week after the +2 results.' },
  { name: 'Spot Assessment Day (October 2026)', date: '2026-10-03', type: 'University visit or spot assessment', place: 'the head office', cost: 60000, registered: 95, attended: 71, universities: 'University of West London, Ulster University', note: 'Offers given on the day to students with complete documents.' },
];
const PARTNERS = ['Himal Education Hub (demo)', 'Lumbini Study Point (demo)', 'Koshi Career Centre (demo)'];
const CAMPAIGNS = ['Scholarship advert, January 2027 intake', 'Nursing top-up advert', 'MBA without IELTS advert'];
const LOST = [
  ['Chose another consultancy', 0.24], ['Funds or bank balance not ready', 0.2], ['Fees or deposit too high', 0.14], ['Stopped answering', 0.12], ['English score not enough', 0.08],
  ['Course or university not available with us', 0.08], ['Postponed to a later intake', 0.06], ['Family or personal decision', 0.05], ['Chose another country', 0.03],
];
const WANTED = ['MSc Pharmacy with a placement year', 'Nursing degree with no IELTS', 'Aviation management in London under £12,000', 'MSc Physiotherapy (pre-registration)', 'Foundation in medicine pathway', 'Hotel management with paid placement'];
const NOTES = ['Called. Interested, will send documents this week.', 'Visited the office with parents. Explained fees and scholarship.', 'Sent the options on WhatsApp. Waiting for the choice.',
  'Asked about the bank balance needed. Explained the 28-day rule.', 'Did not pick up. Try again in the evening.', 'Documents received except the recommendation letters.', 'IELTS booked for next month. Follow up after the result.'];

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const DAY = 86400000;
const at = (isoDay) => Date.parse(isoDay + 'T00:00:00Z');

// today: 'YYYY-MM-DD'. Returns { workbook, cards, planning, b2b } ready to write to the data folder.
function buildDemo({ today = '2026-11-11', seed = 20261111 } = {}) {
  const rnd = mulberry32(seed);
  // A second sequence for the details added later (where a student lives, their age), so every older made-up value stays the same.
  const rnd2 = mulberry32(seed + 7919);
  const between2 = (a, b) => a + Math.floor(rnd2() * (b - a + 1));
  const weighted2 = (pairs) => { let r = rnd2() * pairs.reduce((n, p) => n + p[1], 0); for (const p of pairs) { r -= p[1]; if (r <= 0) return p; } return pairs[pairs.length - 1]; };
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const weighted = (pairs) => { let r = rnd() * pairs.reduce((n, p) => n + p[1], 0); for (const p of pairs) { r -= p[1]; if (r <= 0) return p; } return pairs[pairs.length - 1]; };
  const now = at(today);
  let counter = 0;
  const cards = {};
  const usedNames = new Set();

  // The furthest step each student of an intake reached, by plan: [step, how many]. Steps: 0 inquiry only, 1 applied,
  // F failed the pre-CAS interview (PCI Failed, version 1.6; last, so the students before it stay the same).
  // 2 offer and mock, 3 waiting to pay, 4 paid (CAS stage), 5 CAS issued, 6 visa lodged, 7 visa issued, R refused, W/H/D left.
  const INTAKES = [
    { id: 'sheet-mf0k2a00demo1', name: 'Jan Intake 2026', start: '2026-01-20', filled: 0.25, plan: { 0: 20, 7: 24, R: 3, W: 9, H: 3, D: 0 } },
    { id: 'sheet-mk5q7c00demo2', name: 'Sep Intake 2026', start: '2026-09-20', filled: 0.55, plan: { 0: 30, 7: 34, R: 4, W: 12, H: 4, D: 0 } },
    { id: 'sheet-mq9v1e00demo3', name: 'Jan Intake 2027', start: '2027-01-20', filled: 0.82, plan: { 0: 42, 1: 19, 2: 14, 3: 10, 4: 8, 5: 6, 6: 5, 7: 3, R: 1, W: 6, H: 2, D: 0, F: 1 } },
  ];

  const sheets = INTAKES.map((intake, intakeIndex) => {
    const rows = [];
    const current = intakeIndex === INTAKES.length - 1;
    const start = at(intake.start);
    Object.entries(intake.plan).forEach(([step, howMany]) => {
      for (let i = 0; i < howMany; i += 1) {
        counter += 1;
        let first; let last;
        do { first = pick(FIRST); last = pick(LAST); } while (usedNames.has(`${first} ${last}`) && usedNames.size < FIRST.length * LAST.length);
        usedNames.add(`${first} ${last}`);
        const id = `row-demo${String(counter).padStart(4, '0')}`;
        const row = { _id: id };
        DEFAULT_COLUMNS.forEach((c) => { row[c] = ''; });
        const [source, , details] = weighted(SOURCES);
        const strength = SOURCE_STRENGTH[source];
        // A weak channel keeps more of its students at the inquiry step; a strong one moves them on.
        let reached = step;
        if (step !== '0' && step !== 'F' && rnd() > strength / 1.35 && rnd() < 0.35) reached = '0';
        if (step === '0' && rnd() < (strength - 1) * 0.5) reached = current ? '1' : 'W';
        const leftKind = ['W', 'H', 'D', 'R', 'F'].includes(reached) ? reached : null;
        const furthest = leftKind === 'R' ? 6 : leftKind === 'F' ? 3 : (leftKind ? between(0, 3) : Number(reached));
        const level = weighted([['Postgraduate', 0.55], ['MBA', 0.1], ['Undergraduate', 0.28], ['Top-up (final year)', 0.07]])[0];
        const [university, partner] = weighted(UNIVERSITIES)[0];
        row['FIRST NAME'] = first;
        row['LAST NAME'] = last;
        row.EMAIL = `${first}.${last}${counter}@example.com`.toLowerCase();
        row['CONTACT NUMBER'] = `98000${String(10000 + counter).slice(-5)}`;
        row['STUDENT SOURCE'] = source;
        // The dates, forward from the first inquiry; a current student's dates never lie in the future.
        let t = start - between(140, 250) * DAY;
        const dates = { inquiry: t };
        const stepDays = [[7, 40], [5, 24], [6, 16], [14, 40], [8, 21], [3, 12], [12, 28]];
        const keys = ['applied', 'offer', 'mock', 'paid', 'cas', 'lodged', 'visa'];
        for (let k = 0; k < furthest; k += 1) { t += between(stepDays[k][0], stepDays[k][1]) * DAY; dates[keys[k]] = t; }
        const lastDate = Math.max(...Object.values(dates));
        const limit = current ? now - between(0, 9) * DAY : start - between(5, 20) * DAY;
        if (lastDate > limit) { const shift = lastDate - limit; Object.keys(dates).forEach((k) => { dates[k] -= shift; }); }
        if (furthest >= 1) {
          row['UNIVERSITY NAME'] = university;
          row['COURSE NAME'] = pick(COURSES[level]);
          row['UNIVERSITY PARTNER'] = partner;
          // Where the application was received (made up): mostly the head office, then the branch the student came through, sometimes a demo agent.
          row['RECEIVING PARTNER'] = /Branch$/.test(source) ? source : source === 'Agent' ? pick(PARTNERS) : (rnd() < 0.85 ? 'Head Office' : pick(['Chitwan Branch', 'Pokhara Branch']));
          row['APPLICATION SUBMISSION DATE'] = iso(dates.applied);
          row['LANGUAGE TEST DATE'] = rnd() < 0.2 ? 'Waiver' : iso(dates.applied - between(20, 300) * DAY);
        }
        if (furthest >= 2) { row['OFFER RECEIVED DATE'] = iso(dates.offer); row['STUDENT ID'] = String(21000000 + counter * 37); }
        if (furthest >= 3) {
          row['MOCK SCHEDULE 1'] = iso(dates.mock);
          row['FEEDBACK 1'] = pick(['Good. Needs to know the modules better.', 'Confident. Clear about funding.', 'Weak on career plan. Second mock needed.']);
          if (rnd() < 0.5) { row['MOCK SCHEDULE 2'] = iso(dates.mock + between(2, 6) * DAY); row['FEEDBACK 2'] = 'Much better. Ready for the university interview.'; }
          row['PRE CAS INTERVIEW'] = leftKind === 'F' ? 'Fail' : 'Passed';
          const gross = pick([16750, 17250, 16200, 18980, 15500, 19000]);
          row['GROSS FEE'] = String(gross);
          row.SCHOLARSHIP = pick(['3500', '2000', '15%', '4000']);
        }
        if (furthest >= 4) {
          row['TUITION FEE DEPOSIT(1st Installment)'] = pick(['8000', '10000', '9750', '6000']);
          row['PAYMENT DATE'] = iso(dates.paid);
          row.NOC = 'Submitted';
          row['NOC NUMBER'] = `NOC-${between(100000, 999999)}`;
          row['CAS REQUESTED DATE'] = iso(dates.paid + between(1, 6) * DAY);
        }
        if (furthest >= 5) { row['CAS RECEIVED DATE'] = iso(dates.cas); row['MEDICAL REPORT'] = 'Received'; }
        if (furthest >= 6) { row['VISA LODGE DATE'] = iso(dates.lodged); row['VFS ATTENDED DATE'] = iso(dates.lodged + between(1, 5) * DAY); }
        if (furthest >= 7) { row['VISA RECEIVED DATE'] = iso(dates.visa); row['E-VISA'] = 'Received'; }
        // Version 1.6, task J: a refused visa has the day it was refused (Visa Rejected needs it), a fortnight after it was lodged (no
        // random number is drawn here, so every other made-up student stays as it was).
        if (leftKind === 'R' && row['VISA LODGE DATE'] && !row['VISA RECEIVED DATE']) row['VISA REFUSED DATE'] = iso(Math.min(dates.lodged + 14 * DAY, now - DAY));
        const stage = leftKind === 'F' ? 'PCI Failed' : leftKind === 'R' ? 'Visa Rejected' : leftKind === 'W' ? 'Withdrawn' : leftKind === 'H' ? 'Hold' : leftKind === 'D' ? 'Defer'
          : ['Inquiry', 'Application Stage', 'Mock Stage', 'Payment Stage', 'CAS Stage', 'CAS Issued', 'Visa Lodge', 'Visa Issued'][furthest];
        row['APPLICATION STATUS'] = stage;
        if (rnd() < 0.3) row.REMARKS = pick(['Parents involved', 'Needs loan', 'Strong profile', 'Call after 5 pm', 'Has UK relative']);
        rows.push(row);

        // The card. Older intakes have fewer details filled in, as they would in real use.
        const know = () => rnd() < intake.filled;
        const profile = {};
        if (know()) {
          if (source === 'Events') profile.sourceDetail = pick(EVENTS).name;
          // The agent named on the card is the one the row was received through, as on live (the agent day review, 10 Dec 2026: a
          // student of one demo agent named another on its card). The pick still happens, so every other made-up value stays the same.
          else if (source === 'Agent') { const other = pick(PARTNERS); profile.sourceDetail = PARTNERS.includes(row['RECEIVING PARTNER']) ? row['RECEIVING PARTNER'] : other; }
          else profile.sourceDetail = pick(details);
          if (source === 'Social Media') profile.sourceRemarks = SOCIAL_CAMPAIGNS[profile.sourceDetail.length % SOCIAL_CAMPAIGNS.length];
        }
        if (know()) profile.inquiryDate = iso(dates.inquiry);
        if (know()) profile.studyLevel = level === 'MBA' ? 'Postgraduate' : level; // MBA is a Postgraduate course (the owner, 14 Nov 2026)
        if (know()) profile.subject = pick(COURSES[level]).replace(/^(MSc|BSc \(Hons\)|BA \(Hons\)|MBA)\s*/, '') || 'Business';
        if (know()) { profile.gapYears = String(pick([0, 0, 1, 2, 3])); profile.location = pick(['', 'London', 'Manchester', 'Scotland', 'Birmingham', 'anywhere']); profile.budget = pick(['14000', '16000', '18000', '20000']); }
        if (know()) { profile.qualification = level === 'Undergraduate' ? '+2 or Grade 12' : (level === 'Top-up (final year)' ? 'Diploma or PCL' : 'Bachelor (4 years)'); profile.grade = pick(['2.6 GPA', '2.9 GPA', '3.2 GPA', '58%', '64%', '71%']); profile.passedYear = String(between(2019, 2026)); }
        if (know()) { profile.englishTest = pick(['IELTS Academic', 'PTE Academic', 'Not Taken Yet', 'MOI or Waiver']); if (profile.englishTest.startsWith('IELTS')) profile.englishScore = pick(['6.0', '6.5', '5.5']); if (profile.englishTest.startsWith('PTE')) profile.englishScore = pick(['56', '59', '62']); }
        if (leftKind && !['R', 'F'].includes(leftKind) && know()) { profile.lostReason = weighted(LOST)[0]; if (profile.lostReason === 'Course or university not available with us') profile.subject = pick(WANTED); }
        if (leftKind === 'R' && know()) profile.lostReason = 'Visa refused';
        if (leftKind === 'F') profile.lostReason = 'Failed the credibility or Pre-CAS interview';
        // Where the made-up student lives, their home district and age (for the Dashboard's map and age groups).
        const PLACES = [['Kathmandu', 30], ['Chitwan', 12], ['Rupandehi', 10], ['Kaski', 9], ['Lalitpur', 7], ['Morang', 5], ['Sunsari', 4], ['Palpa', 4], ['Dang', 3], ['Jhapa', 3], ['Banke', 2], ['Kailali', 2], ['Parsa', 2], ['Bhaktapur', 3], ['Dhanusha', 1], ['Syangja', 1], ['Tanahun', 1]];
        if (rnd2() < intake.filled) profile.livesIn = weighted2(PLACES)[0];
        if (furthest >= 1 && rnd2() < intake.filled) { profile.homeDistrict = rnd2() < 0.5 && profile.livesIn ? profile.livesIn : weighted2(PLACES.slice(1))[0]; if (rnd2() < 0.04) profile.nationality = rnd2() < 0.8 ? 'Indian' : 'Chinese'; profile.dob = `${between2(1996, 2007)}-${String(between2(1, 12)).padStart(2, '0')}-${String(between2(1, 28)).padStart(2, '0')}`; }
        const card = { profile, notes: [], options: [], messages: [], createdAt: new Date(dates.inquiry).toISOString(), createdBy: 'Demo Admin' };
        const noteCount = current ? between(0, 3) : (rnd() < 0.3 ? 1 : 0);
        for (let k = 0; k < noteCount; k += 1) {
          const when = Math.min(now - between(0, 20) * DAY, lastDate + between(1, 30) * DAY);
          card.notes.push({ id: `demo${String(counter).padStart(4, '0')}n${k}`.padEnd(12, '0').slice(0, 12), at: new Date(when + between(9, 16) * 3600000).toISOString(), by: COUNSELORS[0], kind: pick(['note', 'call', 'meeting']), text: pick(NOTES) });
        }
        card.notes.sort((a, b) => a.at.localeCompare(b.at));
        if (Object.keys(profile).length || card.notes.length) cards[id] = card;
        if (furthest >= 1 && rnd() < 0.4) card.options.push({ id: `demo${String(counter).padStart(4, '0')}o0`.padEnd(12, '0').slice(0, 12), universityId: '', university: row['UNIVERSITY NAME'] || 'Demo University', course: row['COURSE NAME'] || 'Demo course', level: '', intake: '', fee: '', deposit: '', scholarship: '', link: '', note: '', addedAt: new Date(dates.inquiry).toISOString(), addedBy: 'Demo Admin' });
      }
    });
    return { id: intake.id, name: intake.name, columns: [...DEFAULT_COLUMNS], rows, hidden: false, leadColumnsApplied: true, columnOrderVersion: 2 };
  });

  const spend = [];
  // A spend line keeps no campaign of its own (planning.js keeps month, intake, source, detail, amount, leads and note): the campaign's
  // name goes in the note. A field the server does not keep was dropped at the demo's first save, and the version check at the start
  // then reported it as "emptied or missing" (spend › a10000000000 › campaign, 7 Dec 2026).
  const line = (month, intake, source, detail, campaign, amount, leads, note = '') => spend.push({ id: `a1${String(spend.length).padStart(10, '0')}`, month, intake, source, detail, amount, leads, note: note || campaign });
  ['2026-03', '2026-04', '2026-05', '2026-06', '2026-07'].forEach((m, i) => line(m, INTAKES[1].id, 'Social Media', 'Facebook or Instagram advert (Meta Ads)', 'Scholarship advert, September 2026 intake', 38000 + i * 4000, 60 + i * 9));
  ['2026-08', '2026-09', '2026-10', '2026-11'].forEach((m, i) => line(m, INTAKES[2].id, 'Social Media', 'Facebook or Instagram advert (Meta Ads)', CAMPAIGNS[i % 3], 52000 + i * 6000, 85 + i * 12));
  ['2026-08', '2026-09', '2026-10'].forEach((m, i) => line(m, INTAKES[2].id, 'Social Media', 'TikTok', '', 18000 + i * 2000, 40 + i * 5, 'Boosted videos'));
  line('2026-03', INTAKES[1].id, 'Events', EVENTS[0].name, '', EVENTS[0].cost, EVENTS[0].attended);
  line('2026-08', INTAKES[2].id, 'Events', EVENTS[1].name, '', EVENTS[1].cost, EVENTS[1].attended);
  line('2026-10', INTAKES[2].id, 'Events', EVENTS[2].name, '', EVENTS[2].cost, EVENTS[2].attended);
  line('2026-09', INTAKES[2].id, 'Visitor', 'Signboard or hoarding', '', 45000, 0, 'New hoarding at the office junction');
  const planning = {
    targets: {
      [INTAKES[2].id]: { visas: 45, applications: 0, byDate: '2027-01-10', startDate: INTAKES[2].start, note: 'Agreed with the CEO in September.' },
      [INTAKES[1].id]: { visas: 35, applications: 0, byDate: '2026-09-10', startDate: INTAKES[1].start, note: '' },
    },
    spend,
    events: EVENTS.map((e, i) => ({ ...e, id: `e0${String(i).padStart(10, '0')}` })),
    decisions: [
      { id: 'de0000000001', date: '2026-08-15', title: 'Move 30% of the advert budget from general posts to the scholarship advert', problem: 'General adverts brought many inquiries but few applications.', evidence: 'September intake: adverts gave the most inquiries and the lowest share of applications.', decision: 'Run one advert built around fees and scholarships, aimed at Bachelor graduates.', expected: '25 qualified inquiries a month at a lower cost per inquiry.', measure: 'Qualified inquiries and cost per inquiry from Meta Ads', reviewDate: '2026-11-01', outcome: '', lesson: '', status: 'Under way' },
      { id: 'de0000000002', date: '2026-09-28', title: 'Hold a spot assessment day with two universities', problem: 'Offers took three weeks, and students went elsewhere while waiting.', evidence: 'Typical time from application to offer was 16 days.', decision: 'Invite UWL and Ulster for one day of on-the-spot offers.', expected: '20 offers on the day.', measure: 'Offers given on the day, and how many paid', reviewDate: '2026-12-15', outcome: '', lesson: '', status: 'Under way' },
    ],
    market: [],
    settings: { valuePerVisa: 150000, maxCostPerLead: 0 },
  };
  const stamp = new Date(now).toISOString();
  const common = { status: 'Active', agreementStart: '2026-01-01', commissions: [{ intake: 'Jan Intake 2027', link: 'https://example.org/commission-demo', note: 'Demo link' }], notes: '', agreements: [], updatedAt: stamp, updatedBy: 'Demo Admin' };
  // Agents send you their students; B2B partners are the ones you send applications to.
  const agents = PARTNERS.map((name, i) => ({ ...common, id: `a00000000${i}a0`, name, city: ['Pokhara', 'Butwal', 'Biratnagar'][i], agreementEnd: ['2026-12-31', '2027-06-30', ''][i], contacts: [{ name: `${pick(FIRST)} ${pick(LAST)} (demo)`, email: `agent${i}@example.com`, phone: `98000990${i}0` }] }));
  // Answer 76.5: the first agent's Commission share (80% to the agent, 20% to the head office), set by Admin on its card.
  agents[0].commissionShare = 80;
  agents[0].commissionShareAt = stamp;
  agents[0].commissionShareBy = 'Owner Demo';
  // Answers 80.2 and 84: the first agent's account manager at NIEC, set by Admin on its card (made up).
  agents[0].niecContact = { name: 'Bimal Demo', phone: '+977 9800000105', email: 'bimal.demo@example.com', whatsapp: '+977 9800000105', at: stamp, by: 'Owner Demo' };
  // Made-up commission structures (answer 72), so an agent's Commission page shows its share of them (numbers invented for the demo).
  const rate = (university, level, value, kind = 'percent') => ({ university, level, commission: kind === 'percent' ? `${value}% of the first year tuition fee` : `£${value} per student`, kind, value, notes: '' });
  const structures = (rows) => ['Jan Intake 2027', 'May Intake 2027'].map((intake) => ({ intake, fileId: '', rows, savedAt: stamp, savedBy: 'Owner Demo' }));
  const b2b = [
    { ...common, id: 'b2b000000009', name: 'Adventus', city: 'Online', agreementStart: '2025-06-01', agreementEnd: '2027-01-31', contacts: [{ name: 'Partner manager (demo)', email: 'manager@example.com', phone: '9800099999' }],
      commissionStructures: structures([rate('University of West London', 'Undergraduate', 15), rate('University of West London', 'Postgraduate', 15), rate('University of Greenwich', 'Undergraduate', 18), rate('Ulster University', 'Postgraduate', 1500, 'amount')]) },
    { ...common, id: 'b2b000000008', name: 'Awarded', city: 'Online', agreementStart: '2025-09-01', agreementEnd: '2027-08-31', contacts: [{ name: 'Partner desk (demo)', email: 'desk@example.com', phone: '9800099998' }],
      commissionStructures: structures([rate('University of Greenwich', 'Undergraduate', 20), rate('University of Greenwich', 'Postgraduate', 20)]) },
  ];
  // A few made-up tasks Admin gave the teams about students of the current intake (some late, some for today, some done), so
  // Today and each team's Dashboard show what a task list looks like. Only students that already have a card get one.
  const TASK_PLAN = [
    ['Application Stage', 'application', ['Submit the application on the university portal', 'Ask the student for the missing transcript', 'Chase the university for the offer letter', 'Submit the NOC application', 'Book the medical report'], [-2, 0, 2, 1, 3]],
    ['Mock Stage', 'mock', ['Book the first mock interview', 'Write the feedback of yesterday\'s mock', 'Prepare the student for the Pre-CAS interview'], [-1, 0, 3]],
    ['Inquiry', 'followup', ['Call back about the scholarship question', 'Send the fee list on WhatsApp', 'Invite the student to the office with the parents'], [0, 1, null]],
  ];
  const dayIso = (n) => iso(now + n * DAY);
  const current = sheets[sheets.length - 1];
  TASK_PLAN.forEach(([stage, team, texts, dues], k) => {
    current.rows.filter((r) => r['APPLICATION STATUS'] === stage && cards[r._id]).slice(0, texts.length + 1).forEach((r, i) => {
      const done = i === texts.length;
      const at = new Date(now - (3 + i) * DAY + 10 * 3600000).toISOString();
      cards[r._id].tasks = [{
        id: `d${'abc'[k]}${String(i).padStart(10, '0')}`, team, text: done ? texts[0] : texts[i], due: done ? dayIso(-3) : (dues[i] === null ? '' : dayIso(dues[i])),
        by: 'Owner Demo', at, done, doneBy: done ? COUNSELORS[0] : '', doneAt: done ? new Date(now - DAY).toISOString() : '',
      }];
    });
  });
  // Answer 76: Business Development's tasks about agents' students, an agent owner's request and a note from the agent (all made up).
  // While Business Development is switched off (answer 76.7) the agent's requests go to Admin (the Head of Recruitment, team 'head').
  const BD = process.env.SR360_BD === 'on' ? 'bd' : 'head';
  const agentRows = current.rows.filter((r) => r['RECEIVING PARTNER'] === PARTNERS[0] && cards[r._id]);
  agentRows.slice(0, 3).forEach((r, i) => {
    const at = new Date(now - (2 + i) * DAY + 9 * 3600000).toISOString();
    cards[r._id].tasks = [...(cards[r._id].tasks || []), i === 0
      ? { id: `dbd${String(i).padStart(9, '0')}`, team: BD, text: `Request from the agent ${PARTNERS[0]}: please tell us when the offer letter is expected.`, by: 'Hari Agent (demo)', at, done: false, doneBy: '', doneAt: '', comments: [] }
      : { id: `dbd${String(i).padStart(9, '0')}`, team: i === 1 ? BD : 'application', text: i === 1 ? 'Call the agent about the missing transcript' : 'Submit the application the agent asked for', by: 'Owner Demo', at, done: false, doneBy: '', doneAt: '', comments: [] }];
    if (i === 0) cards[r._id].notes = [...(cards[r._id].notes || []), { id: `nag${String(i).padStart(9, '0')}`, text: 'The student prefers a January start in London.', by: 'Hari Agent (demo)', at, kind: 'note' }];
  });
  // Answers 80.1 and 84: NIEC's tasks for the first agent (made up): two open tasks for the agent, one with a reply each way, and one done.
  const needs = [
    { tag: 'documents', text: 'Please upload the passport (all pages) and the latest academic transcript.', by: 'Asha Demo', reply: [['Hari Agent (demo), ' + PARTNERS[0], 'The passport is coming tomorrow; the transcript is with the college.'], ['Asha Demo', 'Thank you. The transcript is needed before Friday.']] },
    { tag: 'other', text: 'Please confirm the student can attend the mock interview on Thursday at 11:30.', by: 'Owner Demo', reply: [] },
    { tag: 'documents', text: 'Please send the English test report.', by: 'Asha Demo', reply: [['Gita Agent Team (demo) (' + PARTNERS[0] + ')', 'Uploaded under Documents.']], done: true },
  ];
  agentRows.slice(0, 3).forEach((r, i) => {
    const n = needs[i];
    const at = new Date(now - (1 + i) * DAY + 10 * 3600000).toISOString();
    const comments = n.reply.map(([by, text], k) => ({ id: `dec${i}${k}0000000`.slice(0, 12), by, at: new Date(Date.parse(at) + (k + 1) * 3 * 3600000).toISOString(), text }));
    cards[r._id].tasks = [...(cards[r._id].tasks || []), { id: `dae${String(i).padStart(9, '0')}`, team: 'agent', agent: agents[0].id, text: n.text, tag: n.tag, priority: 'high', by: n.by, at,
      done: Boolean(n.done), doneBy: n.done ? 'Gita Agent Team (demo) (' + PARTNERS[0] + ')' : '', doneAt: n.done ? new Date(Date.parse(at) + 8 * 3600000).toISOString() : '', comments }];
  });
  // Answer 81: the first agent's earnings (made up): the amount earned for two of its students with the visa, one payment NIEC made and
  // one payment request waiting.
  const visaRows = sheets.flatMap((s) => s.rows).filter((r) => r['RECEIVING PARTNER'] === PARTNERS[0] && r['VISA RECEIVED DATE']);
  const earnedAt = new Date(now - 5 * DAY).toISOString();
  agents[0].agentPayments = {
    earned: visaRows.slice(0, 2).map((r, i) => ({ studentId: r._id, amount: [1200, 950][i], currency: 'GBP', at: earnedAt, by: 'Owner Demo' })),
    paid: visaRows.length ? [{ id: 'da0000000001', date: dayIso(-3), amount: 600, currency: 'GBP', studentId: visaRows[0]._id, note: 'Bank transfer (demo), half of the first student', at: new Date(now - 3 * DAY).toISOString(), by: 'Owner Demo' }] : [],
    requests: visaRows.length > 1 ? [{ id: 'db0000000001', amount: 950, currency: 'GBP', studentId: visaRows[1]._id, note: 'The commission of the second student (demo)', invoice: null, at: new Date(now - DAY).toISOString(), by: `Hari Agent (demo), ${PARTNERS[0]}`, status: 'Waiting', decidedAt: '', decidedBy: '', answer: '' }] : [],
  };
  return { workbook: { revision: 1, sheets, activeSheetId: sheets[sheets.length - 1].id }, cards, planning, b2b, agents, counselors: COUNSELORS, agentName: PARTNERS[0] };
}

// Version 1.6: Universities asks for the intake first and shows that intake only (the owner, 4 Dec 2026). The partner pages the code
// starts with hold January courses only, so the demo adds made-up courses and dates to three pages after the list has been built, so
// every state can be seen: open, closing soon, closed by its date, a season closed by its CAS date, an intake with no courses, a pathway
// college with its progression degrees, a course with its own page (made-up example.ac.uk links) and one without, and a course that
// asks more than its level. Only the demo folder is changed; nothing here is real.
function seedDemoUniversities(dir, today) {
  const fs = require('fs');
  const path = require('path');
  const { createFacts } = require('../student-details/facts');
  const { writeFileAtomic } = require('../shared/server-utils');
  const W = require('../student-details/intake-window');
  createFacts(dir).list(''); // builds fact-file.json from the starting details, as the server would
  const file = path.join(dir, 'fact-file.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (n) => { const t = new Date(`${today}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return `${t.getUTCDate()} ${MON[t.getUTCMonth()]} ${t.getUTCFullYear()}`; };
  const [, may, sep] = W.readParts(new Date(`${today}T06:00:00Z`));
  const find = (name) => data.universities.find((u) => u.name === name && u.profile);
  const links = {};
  const slug = (t) => t.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  // A university: some of its courses also start in April/May and September, with fees, lengths, scholarships and dates of each kind.
  const herts = find('University of Hertfordshire');
  if (herts) {
    const P = herts.profile;
    const base = P.courses.slice(0, 8);
    const at = (c, i, start, deadline) => ({ ...c, start, deadline, fee: `£${(16500 + i * 250).toLocaleString('en-GB')} a year`, duration: i % 2 ? '12 months' : '36 months', scholarship: i % 3 ? '£2,000 for the first year' : '' });
    P.courses.push(...base.slice(0, 6).map((c, i) => at(c, i, `${may.names[1]} ${may.year}`, [day(5), day(-3), day(40), day(40), day(12), day(60)][i])));
    P.courses.push(...base.slice(2, 7).map((c, i) => at(c, i, `${sep.names[2]} ${sep.year}`, day(120 + i))));
    // one course asks more English than its level's general requirement
    P.courses[P.courses.length - 1] = { ...P.courses[P.courses.length - 1], english: 'IELTS: 7.0 overall (6.5 in each component)' };
    P.deadlines.push(`${may.label}: Application deadline ${day(40)}`, `${sep.label}: Application deadline ${day(120)}`);
    base.slice(0, 4).forEach((c) => { links[`${herts.id}|${c.name.toLowerCase()}`] = `https://www.example.ac.uk/demo/${slug(c.name)}`; });
  }
  // A pathway college: April/May courses of each pathway level, and the degrees its students progress to.
  const essex = find('University of Essex International College');
  if (essex) {
    const P = essex.profile;
    const add = ['International Foundation Year', 'International Year One', 'Pre-Masters'].flatMap((lv) => P.courses.filter((c) => c.level === lv).slice(0, 3))
      .map((c, i) => ({ ...c, start: `${may.names[1]} ${may.year}`, deadline: day(i % 4 === 0 ? 9 : 45) }));
    if (add.length) {
      add.push({ ...add[0], name: 'BSc (Hons) Business Management (progression degree)', level: 'Undergraduate', fee: '£21,450 a year', duration: '36 months' });
      add.push({ ...add[0], name: 'MSc Data Science (progression degree)', level: 'Postgraduate', fee: '£22,900 a year', duration: '12 months' });
    }
    P.courses.push(...add);
    P.deadlines.push(`${may.label}: Apply by ${day(45)} (most courses)`);
    add.slice(0, 2).forEach((c) => { links[`${essex.id}|${c.name.toLowerCase()}`] = `https://www.example.ac.uk/demo/${slug(c.name)}`; });
  }
  // A university whose January intake is closed by its CAS date.
  const beds = find('University of Bedfordshire');
  if (beds) beds.profile.deadlines.push(`Latest CAS issuance: ${day(-2)}`);
  // Version 1.6, D3: Hertfordshire is read by Real Dreams and Adventus, and the two differ on the postgraduate fee and the apply-by date.
  if (herts) {
    const at = (n) => { const t = new Date(`${today}T06:00:00Z`); t.setUTCDate(t.getUTCDate() - n); return t.toISOString(); };
    const lv = (L, tuition) => ({ level: L.level, tuition, scholarship: L.scholarship, academic: L.academic, english: L.english });
    const levels = herts.profile.levels;
    const jan = W.readParts(new Date(`${today}T06:00:00Z`))[0];
    herts.profile.readings = {
      'Real Dreams': { at: at(0), levels: levels.map((L) => lv(L, L.tuition)), deadlines: [`Application deadline ${day(20)}`], starts: [jan.label] },
      Adventus: { at: at(3), levels: levels.map((L) => lv(L, L.level === 'Postgraduate' ? '£18,500 to £22,950' : L.tuition)), deadlines: [`Apply by ${day(27)} (most courses)`], starts: [jan.label] },
    };
    herts.profile.deadlines.push(`Application deadline ${day(20)}`);
  }
  // Version 1.6, D1: a made-up pathway college read from the Navitas toolkit, with its IFP, IY1 and Pre-Masters, its January list (through
  // the IY1) and its September list (through the IFP or IY1, and the Pre-Masters), made through the toolkit's own reader.
  {
    const NT = require('../student-details/navitas-toolkit');
    const { clean } = require('../student-details/facts');
    const jan = W.readParts(new Date(`${today}T06:00:00Z`))[0];
    const td = (t, a = '') => `<td${a}>${t}</td>`;
    const tr = (...c) => `<tr><th>1</th>${c.join('')}</tr>`;
    const grid = (...rows) => NT.gridFromHtml(`<table>${rows.join('')}</table>`);
    const kit = NT.readToolkit({
      'Overall Requirements': grid(
        tr(td('University Name'), td('Location', ' colspan="2"'), td('Level'), td('Academic Requirements'), td('IELTS Requirements'), td('PTE Requirements'), td('University Test / Duolingo'), td('Waiver Options'), td('GAP accepted'), td('Intake')),
        tr(td('Northgate University International College (NUIC) - UK', ' rowspan="3"'), td('Northgate', ' rowspan="3"'), td('1 hour by train to London', ' rowspan="3"'), td('Foundation (4 years)'), td('50% or GPA 2.0'), td('5.5 / 5.5', ' rowspan="3"'), td('59 / 59', ' rowspan="3"'), td('Duolingo: 100/95', ' rowspan="3"'), td('English waiver with B in Grade 12 English', ' rowspan="3"'), td('3 years', ' rowspan="3"'), td('Jan/Sept', ' rowspan="3"')),
        tr(td("Int'l Year One (IYO) (3 yrs)"), td('GPA 2.4')),
        tr(td('Pre-Master (Pathway)'), td('Bachelor 50%')),
      ),
      'All Course List ': grid(
        tr(td('Colleges (SCROLL DOWN)'), td(`Courses for Sept ${jan.year} (yet to update all) | FOR JAN COURSES-->>`), td(`Courses for JAN ${jan.year} (SCROLL DOWN for all colleges)`)),
        tr(td('NORTHGATE UNIVERSITY INTERNATIONAL COLLEGE<br>(Bachelors course)', ' rowspan="4"'), td('BSc (Hons) Business Management'), td('IY1/3 years Bachelor courses:<br>BSc (Hons) Business Management<br>BSc (Hons) Computer Science', ' rowspan="4"')),
        tr(td('BSc (Hons) Computer Science')), tr(td('BA (Hons) Accounting and Finance')), tr(td('LLB (Hons) Law')),
        tr(td('Northgate University International College<br>(Masters Courses)', ' rowspan="2"'), td('MSc Data Science'), td('', ' rowspan="2"')),
        tr(td('MBA Global Business')),
      ),
      'Deadlines/Fees/Scholarship': grid(
        tr(td('College Name (SCROLL)'), td('Scholarship Details'), td('Fees Range'), td('Fees Link')),
        tr(td('NORTHGATE UNIVERSITY INTERNATIONAL COLLEGE (NUIC)'), td(['All Foundation courses: 2,000 GBP', 'All IY1 courses: 1,500 GBP', 'Pre-Masters: 2,500 GBP', 'Masters progression: 3,000 GBP for 70% and above', `OPEN FOR JAN ${jan.year} INTAKE`, `Application Deadline: ${day(30)}`].join('<br><br>')), td('Starts from 15500* GBP'), td('https://www.example.ac.uk/demo/northgate-fees')),
      ),
    });
    const pages = kit.colleges.map((c) => NT.pageFrom(c, kit));
    const stamp = `${today}T06:00:00.000Z`;
    const fake = { all: () => data.universities, create: (name) => { const u = { ...clean({ name }), id: 'd16a00000001', updatedAt: stamp, updatedBy: '' }; data.universities.push(u); return { university: u }; },
      update: (id, input) => { const i = data.universities.findIndex((u) => u.id === id); data.universities[i] = { ...clean(input, data.universities[i]), id, updatedAt: stamp, updatedBy: '' }; return { university: data.universities[i] }; } };
    try { NT.syncToolkit(fake, { pages, fetchedAt: stamp }, { clean }); } catch (e) { console.log(`[demo] the pathway college was not added: ${e.message}`); }
  }
  // Version 1.6, D2: a second page of a university already in the list, written another way (as two readers could have written it
  // before the one name rule), for Admin's "Possible duplicates" and Merge.
  if (herts) {
    const { clean } = require('../student-details/facts');
    data.universities.push({ ...clean({ name: 'Hertfordshire University', city: 'Hatfield', overview: 'A second page of the same university, written another way (demo).', website: 'https://www.example.ac.uk/demo/hertfordshire' }), id: 'd16a00000002', updatedAt: `${today}T06:00:00.000Z`, updatedBy: '' });
  }
  writeFileAtomic(file, JSON.stringify(data, null, 1));
  writeFileAtomic(path.join(dir, 'course-links.json'), JSON.stringify(links, null, 1));
}

// Answer 83: made-up company papers for the demo (never real): a small logo drawn here as a PNG, a one-page certificate PDF that says it
// is a demo, and made-up bank details. Kept with the first demo agent and with the waiting registration request.
function demoLogoPng(rgb = [20, 83, 45], size = 96) {
  const zlib = require('zlib');
  const crc = (buf) => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return (~c) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type, 'latin1'); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2; head[10] = 0; head[11] = 0; head[12] = 0;
  const rows = [];
  for (let y = 0; y < size; y += 1) {
    const line = Buffer.alloc(1 + size * 3);
    for (let x = 0; x < size; x += 1) {
      // A green square with a white ring and a white bar: a plain made-up mark.
      const dx = x - size / 2; const dy = y - size / 2; const r = Math.sqrt(dx * dx + dy * dy);
      const white = (r > size * 0.26 && r < size * 0.36) || (Math.abs(dy) < size * 0.05 && Math.abs(dx) < size * 0.2);
      const px = white ? [255, 255, 255] : rgb;
      line[1 + x * 3] = px[0]; line[2 + x * 3] = px[1]; line[3 + x * 3] = px[2];
    }
    rows.push(line);
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}
function demoCertificatePdf(company) {
  const words = `DEMO ONLY: made-up business registration certificate of ${String(company).replace(/[()\\]/g, '')}`;
  const stream = `BT /F1 12 Tf 40 120 Td (${words}) Tj ET`;
  const objs = [
    '<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 260]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${stream.length}>>stream\n${stream}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ];
  let out = '%PDF-1.4\n';
  const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj${o}endobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
// Writes the papers of the first demo agent and the files of the waiting request; returns what the request keeps (bank sealed, files).
function seedAgentPapers(dir, { agentId, agentName, requestId, requestCompany }) {
  const docs = require('../student-details/agent-docs').createAgentDocs({ dir });
  const file = (kind, bytes, name) => docs.checkBytes(kind, bytes, name);
  if (agentId) {
    docs.setBank(agentId, { holder: `${agentName} Pvt Ltd (demo)`, bank: 'Made Up Bank (demo)', branch: 'Lakeside, Pokhara (demo)', account: '0012 3456 7890 1234', swift: 'DEMONPKA' }, 'Owner Demo');
    docs.addFile(agentId, 'logo', file('logo', demoLogoPng([20, 83, 45]), 'demo-logo.png'), 'Owner Demo');
    docs.addFile(agentId, 'certificate', file('certificate', demoCertificatePdf(agentName), 'demo-registration-certificate.pdf'), 'Owner Demo');
  }
  if (!requestId) return null;
  const bank = docs.checkBank({ holder: `${requestCompany} (demo)`, bank: 'Another Made Up Bank (demo)', branch: 'Putalisadak, Kathmandu (demo)', account: '9876 5432 1000', swift: '' }).bank;
  const files = docs.saveRequestFiles(requestId, {
    logo: file('logo', demoLogoPng([30, 64, 120]), 'everest-demo-logo.png'),
    certificate: file('certificate', demoCertificatePdf(requestCompany), 'everest-demo-certificate.pdf'),
  });
  return { bank: docs.sealBank(bank), files };
}

module.exports = { buildDemo, seedDemoUniversities, seedAgentPapers, demoLogoPng, demoCertificatePdf };
