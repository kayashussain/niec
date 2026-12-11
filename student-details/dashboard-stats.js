// The numbers behind the dashboard, worked out on the server from the workbook so a screen gets a few
// kilobytes of totals instead of every student's record.
//
// buildDashboard(workbook, { sheetId, includeHidden, today }) -> plain object, see the end of the file.
// Only rows with a first or last name count as students (blank added rows are ignored), the same rule
// as the cards on the All Students page.
//
// How a student's progress is read. The dates and amounts filled in count, and a later step proves the earlier ones: someone
// with a visa date must have applied, had an offer, done a mock interview and paid, even if nobody typed those dates in.
// Version 1.2 (the owner, 29 Nov 2026: "a stage is not an event"): payment, CAS received, visa lodged and visa issued are counted
// only from their saved dates (or a deposit amount, or a later saved date), never from the stage alone: a student at CAS Stage
// with no Payment Date is not counted as paid. The first three steps (applied, offer, mock) still count from Mock Stage onward,
// because a team cannot move a student there without them (shared/teams.js); old sheets would otherwise read "0 applications".
// `quality.atStageNoDate` counts the students whose stage is past a step whose date is missing: Admin's list to fill in.

const { parseNum, netTuitionFee } = require('./calc');
const { workedSheet, LINE_STAGES, LEFT_STAGES } = require('../shared/teams');
const { localDate } = require('../shared/server-utils');
const { plainPartner } = require('./card-fields');
const { isBranchSource } = require('../counselor-incentive/calc');

// The stages in the order a student moves through them, then the ones that leave the pipeline (version 1.6: the one list in
// shared/teams.js; PCI Failed is among the students who left, never in the pipeline or the active counts).
const PIPELINE = LINE_STAGES.slice();
const LEFT = LEFT_STAGES.slice();
const TOP_N = 8;
const MONTHS = 12;
const DAY = 86400000;

// The steps of the journey, in order. `need` is the earliest pipeline stage that proves the step.
const STEPS = [
  { key: 'applied', label: 'Application submitted', stage: 2, fromStage: true },
  { key: 'offer', label: 'Offer received', stage: 2, fromStage: true },
  { key: 'mock', label: 'Mock interview held', stage: 3, fromStage: true },
  // Payment Stage means waiting for the payment, so payment is only proven by CAS Stage onward (or a payment date or a deposit).
  { key: 'paid', label: 'Payment made', stage: 4 },
  { key: 'cas', label: 'CAS received', stage: 5 },
  { key: 'lodged', label: 'Visa lodged', stage: 6 },
  { key: 'visa', label: 'Visa issued', stage: 7 },
];
const text = (v) => String(v ?? '').trim();
const has = (row, col) => text(row[col]) !== '';
const dated = (row, col) => isoDate(row[col]) !== ''; // version 1.2: an event counts only with a real day
// A refused visa (night review C, 7 Dec 2026): the stage Visa Rejected, or a Visa Refused Date saved on the card's Visa tab while the
// student still waits at Visa Lodge (decision 2: the saved day is the event, the stage is not moved by it). A Visa Received Date wins,
// as on the card. The Dashboard's visa outcomes, its success rate and a branch's figures all count refusals this one way.
const visaRefused = (row, status) => !dated(row, 'VISA RECEIVED DATE') && (String(status ?? '').trim() === 'Visa Rejected' || dated(row, 'VISA REFUSED DATE'));

// "2026-03-05" or "3/5/2026" (month first, as the sheet shows it) -> "2026-03-05", else ''.
// Version 1.4 (speed): the same few thousand dates are read again for every student on every Today, Dashboard and work list, so each
// answer is remembered by its text (the answer depends on the text only). The memory is emptied when it grows large.
const ISO_SEEN = new Map();
function isoDate(v) {
  const s = text(v);
  if (s === '') return '';
  const hit = ISO_SEEN.get(s);
  if (hit !== undefined) return hit;
  const out = readIsoDate(s);
  if (ISO_SEEN.size >= 20000) ISO_SEEN.clear();
  ISO_SEEN.set(s, out);
  return out;
}
function readIsoDate(s) {
  // A real calendar day only: "2026-02-30" or "30/10/2026" read as month 30 are no date (they would count in a month chart
  // while their waiting time came out as nothing).
  const real = (y, m, d) => {
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
      ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '';
  };
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return real(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? real(Number(m[3]), Number(m[1]), Number(m[2])) : '';
}
const monthOf = (v) => isoDate(v).slice(0, 7);
const dayNumber = (v) => {
  const iso = isoDate(v);
  return iso ? Date.parse(iso + 'T00:00:00Z') / DAY : NaN;
};

// A student is a head office student when the Student Source says so: Visitor, Reference, Events, Social Media,
// Language Classes and the like. A student who came through a branch (Chitwan Branch, Pokhara Branch, Butwal Branch ...)
// or through an agent is not, and neither is a student with no source filled in yet. Who is a branch student is the Incentive
// page's own rule (isBranchSource), so a student the branch is paid 70% for is never also counted here as the head office's.
// An active head office applicant: a head office student who is at one of the steps from the application to the visa decision.
// Inquiries, deferred, on hold and withdrawn students are not counted, nor is a student with no status.
// (Version 1.6: read from the one list of the stages, shared/teams.js: the way from Application Stage to Visa Issued, and Visa Rejected.)
const ACTIVE_STATUSES = [...LINE_STAGES.slice(LINE_STAGES.indexOf('Application Stage')), 'Visa Rejected'];
function isActiveHeadOfficeApplicant(source, status) {
  return isHeadOfficeSource(source) && ACTIVE_STATUSES.includes(text(status));
}
function isHeadOfficeSource(source) {
  const s = text(source);
  return s !== '' && !isBranchSource(s) && !/^agents?$/i.test(s);
}

const isStudent = (row) => has(row, 'FIRST NAME') || has(row, 'LAST NAME');
// Version 1.6, task J: four installments.
const INSTALLMENTS = ['TUITION FEE DEPOSIT(1st Installment)', 'TUITION FEE DEPOSIT(2nd Installment)', 'TUITION FEE DEPOSIT(3rd Installment)', 'TUITION FEE DEPOSIT(4th Installment)'];
const deposits = (row) => INSTALLMENTS.reduce((sum, c) => sum + parseNum(row[c]), 0);

// The last `n` calendar months up to and including the month of `today`, as "YYYY-MM".
function lastMonths(today, n) {
  const out = [];
  let y = today.year;
  let m = today.month - 1; // 0-based
  for (let i = 0; i < n; i += 1) {
    out.unshift(`${y}-${String(m + 1).padStart(2, '0')}`);
    m -= 1;
    if (m < 0) { m = 11; y -= 1; }
  }
  return out;
}

const median = (list) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const round1 = (n) => Math.round(n * 10) / 10;

// What one student has reached. `direct` is the evidence typed in; the rest is carried back from later steps.
// Version 1.4 (speed): Today, the work lists, each team's Dashboard and Insights ask this for every student on every request, so the
// answer is remembered by exactly what it reads (the stage and these columns). An empty cell, null and a missing one read the same
// everywhere below; a number is marked, as an amount reads it differently from its text. The answer is shared: nothing changes it.
const PROGRESS_COLUMNS = ['MOCK SCHEDULE 1', 'MOCK SCHEDULE 2', 'MOCK SCHEDULE 3', 'MOCK SCHEDULE 4', 'APPLICATION SUBMISSION DATE', 'OFFER RECEIVED DATE',
  'PAYMENT DATE', '2ND INSTALLMENT DATE', '3RD INSTALLMENT DATE', '4TH INSTALLMENT DATE', ...INSTALLMENTS, 'CAS RECEIVED DATE', 'VISA LODGE DATE', 'VFS ATTENDED DATE', 'VISA RECEIVED DATE', 'CAS REQUESTED DATE', 'VISA REFUSED DATE'];
const PROGRESS_SEEN = new Map();
const progressKeyPart = (v) => (typeof v === 'number' ? `\u0002${v}` : String(v ?? ''));
function progressOf(row, status) {
  let key = String(status);
  for (const c of PROGRESS_COLUMNS) key += '\u0001' + progressKeyPart(row[c]);
  const hit = PROGRESS_SEEN.get(key);
  if (hit) return hit;
  const out = progressWorkedOut(row, status);
  if (PROGRESS_SEEN.size >= 20000) PROGRESS_SEEN.clear();
  PROGRESS_SEEN.set(key, out);
  return out;
}
function progressWorkedOut(row, status) {
  const rank = PIPELINE.indexOf(status);
  const mockEntered = [1, 2, 3, 4].some((n) => has(row, `MOCK SCHEDULE ${n}`));
  const direct = {
    applied: has(row, 'APPLICATION SUBMISSION DATE'),
    offer: has(row, 'OFFER RECEIVED DATE'),
    mock: mockEntered,
    // Version 1.2: a real day, not any text ("pending" in Payment Date is no payment).
    // Version 1.6, task J: a later installment's day is a payment too.
    paid: dated(row, 'PAYMENT DATE') || ['2ND INSTALLMENT DATE', '3RD INSTALLMENT DATE', '4TH INSTALLMENT DATE'].some((c) => dated(row, c)) || deposits(row) > 0,
    cas: dated(row, 'CAS RECEIVED DATE'),
    lodged: dated(row, 'VISA LODGE DATE') || dated(row, 'VFS ATTENDED DATE') || status === 'Visa Rejected' || dated(row, 'VISA REFUSED DATE'), // a refusal answers a lodged visa
    visa: dated(row, 'VISA RECEIVED DATE'),
  };
  const reached = {};
  STEPS.forEach((s) => { reached[s.key] = direct[s.key] || Boolean(s.fromStage && rank >= s.stage); });
  // A later step proves every earlier one, except the payment (the owner, 10 Dec 2026, answer 73): "Payment made" counts only a saved
  // payment day, as the card's Payment tab ("Not paid yet" until one is saved). A CAS or visa day without it is not a payment; that
  // student is listed under "Payment Date missing" (paymentDateMissing) for the day to be filled in.
  let later = false;
  for (let i = STEPS.length - 1; i >= 0; i -= 1) {
    if (later && STEPS[i].key !== 'paid') reached[STEPS[i].key] = true;
    later = later || reached[STEPS[i].key];
  }
  // The CAS requested date shows the offer and the mock were there (not the payment: answer 73).
  if (dated(row, 'CAS REQUESTED DATE')) { reached.mock = true; reached.offer = true; reached.applied = true; }
  const filledIn = STEPS.some((s) => reached[s.key] && !direct[s.key]);
  const furthest = STEPS.reduce((n, s, i) => (reached[s.key] ? i + 1 : n), 0); // 0 = none yet
  return { reached, direct, filledIn, furthest };
}

// Answer 73 (the owner, 10 Dec 2026): a CAS or visa day is saved (or a payment amount), but no payment day: the payment is not counted
// (progressOf) and the student shows under Missing details as "Payment Date missing". Reported only; nothing is filled in.
const AFTER_PAYMENT = ['CAS REQUESTED DATE', 'CAS RECEIVED DATE', 'VISA LODGE DATE', 'VFS ATTENDED DATE', 'VISA RECEIVED DATE', 'VISA REFUSED DATE'];
const PAY_DAYS = ['PAYMENT DATE', '2ND INSTALLMENT DATE', '3RD INSTALLMENT DATE', '4TH INSTALLMENT DATE'];
function paymentDateMissing(row) {
  if (PAY_DAYS.some((c) => dated(row, c))) return false;
  return AFTER_PAYMENT.some((c) => dated(row, c)) || deposits(row) > 0;
}

// Version 1.2: which steps a student's stage is past while the step's own date is missing (so the step is not counted).
const STAGE_OF = { paid: 'CAS Stage', cas: 'Visa Lodge', lodged: 'Visa Lodge', visa: 'Visa Issued' };
function stageGaps(status, p) {
  const rank = PIPELINE.indexOf(status);
  const out = {};
  Object.entries(STAGE_OF).forEach(([key, stage]) => { out[key] = rank >= PIPELINE.indexOf(stage) && !p.reached[key]; });
  return out;
}

function newGroup() {
  return { count: 0, paid: 0, visas: 0, left: 0 };
}
function bump(map, label, p, isLeft) {
  const g = map.get(label) || map.set(label, newGroup()).get(label);
  g.count += 1;
  if (p.reached.paid) g.paid += 1;
  if (p.reached.visa) g.visas += 1;
  if (isLeft) g.left += 1;
}
// The biggest `n` groups by count, the rest folded into "Other".
function topGroups(map, n) {
  const list = [...map.entries()].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  if (list.length <= n) return list;
  const rest = list.slice(n);
  const sum = (key) => rest.reduce((s, g) => s + g[key], 0);
  return [...list.slice(0, n), { label: 'Other', count: sum('count'), paid: sum('paid'), visas: sum('visas'), left: sum('left'), other: true }];
}

// What needs chasing, with the days it has waited. Each rule: who, why, since which date.
function chaseRules(row, status, p, today) {
  const out = [];
  const waited = (col) => { const d = dayNumber(row[col]); return Number.isNaN(d) ? null : Math.floor(today / DAY - d); };
  const rule = (key, reason, days) => out.push({ key, reason, days: days ?? null }); // null: no date to count from
  if (status === 'Mock Stage' && !p.direct.mock) rule('mockUnscheduled', 'At Mock Stage, no mock interview scheduled', waited('OFFER RECEIVED DATE'));
  if (text(row['PRE CAS INTERVIEW']) === 'Fail' && !p.reached.paid) rule('preCasFailed', 'Failed the Pre-CAS interview', null);
  const payDays = waited('PAYMENT DATE');
  if (['Payment Stage', 'CAS Stage'].includes(status) && !has(row, 'CAS REQUESTED DATE') && payDays !== null && payDays >= 7) rule('casNotRequested', `Paid ${payDays} days ago, CAS not requested`, payDays);
  const casReqDays = waited('CAS REQUESTED DATE');
  if (status === 'CAS Stage' && !has(row, 'CAS RECEIVED DATE') && casReqDays !== null && casReqDays >= 14) rule('casWaiting', `CAS requested ${casReqDays} days ago, not received`, casReqDays);
  const casDays = waited('CAS RECEIVED DATE');
  if (status === 'CAS Stage' && !has(row, 'VISA LODGE DATE') && casDays !== null && casDays >= 7) rule('visaNotLodged', `CAS received ${casDays} days ago, visa not lodged`, casDays);
  const lodgeDays = waited('VISA LODGE DATE');
  // A Visa Refused Date saved on the Visa tab is the decision, while the stage waits to be moved by hand (answer 37): the Dashboard
  // counts that student as refused, so it is never also chased as "no decision" (account A's numbers round, 10 Dec 2026).
  if (status === 'Visa Lodge' && lodgeDays !== null && lodgeDays >= 21 && !visaRefused(row, status)) rule('visaWaiting', `Visa lodged ${lodgeDays} days ago, no decision`, lodgeDays);
  return out;
}
const CHASE_LABELS = {
  mockUnscheduled: 'students at Mock Stage with no mock interview scheduled',
  preCasFailed: 'students who failed the Pre-CAS interview',
  casNotRequested: 'paid over a week ago, CAS not requested yet',
  casWaiting: 'CAS requested over two weeks ago, not received',
  visaNotLodged: 'CAS received over a week ago, visa not lodged',
  visaWaiting: 'visas lodged over three weeks ago with no decision',
};

// Days between two dates on the same student, for the speed table. Wrong-way or silly gaps are ignored.
const GAPS = [
  { key: 'appToOffer', label: 'Application to offer', from: 'APPLICATION SUBMISSION DATE', to: 'OFFER RECEIVED DATE' },
  { key: 'offerToPay', label: 'Offer to payment', from: 'OFFER RECEIVED DATE', to: 'PAYMENT DATE' },
  { key: 'mockToPay', label: 'First mock interview to payment', from: 'MOCK SCHEDULE 1', to: 'PAYMENT DATE' },
  { key: 'payToCas', label: 'Payment to CAS received', from: 'PAYMENT DATE', to: 'CAS RECEIVED DATE' },
  { key: 'casToLodge', label: 'CAS received to visa lodged', from: 'CAS RECEIVED DATE', to: 'VISA LODGE DATE' },
  { key: 'lodgeToVisa', label: 'Visa lodged to visa issued', from: 'VISA LODGE DATE', to: 'VISA RECEIVED DATE' },
  { key: 'whole', label: 'Application to visa issued', from: 'APPLICATION SUBMISSION DATE', to: 'VISA RECEIVED DATE' },
];

// One intake at a time: the one asked for, else the newest.
function buildDashboard(workbook, { sheetId = '', includeHidden = false, today: now = new Date() } = {}) {
  // Today in the office's time zone (Nepal), whatever the server's own clock is set to: between midnight and 05:45
  // in Nepal a UTC server is still on the day before, which left the new month out and counted waits a day short.
  const [year, month, day] = localDate(now).split('-').map(Number);
  const today = { year, month, day };
  const shown = (workbook.sheets || []).filter((s) => includeHidden || !s.hidden);
  // Answer 73 (10 Dec 2026): with no intake asked for, the season worked now (Teams.workedSheet), as every page opens.
  const selected = (shown.find((s) => s.id === sheetId) || workedSheet(shown.filter((s) => !s.hidden), now) || workedSheet(shown, now) || { id: '' }).id;
  const nowMs = Date.UTC(year, month - 1, day);

  // Every student of every shown intake, read once.
  const everyone = [];
  shown.forEach((sheet) => {
    sheet.rows.forEach((row) => {
      if (!isStudent(row)) return;
      const status = text(row['APPLICATION STATUS']);
      const p = progressOf(row, status);
      const left = LEFT.includes(status);
      everyone.push({
        row, status, p, left, sheet,
        active: !left && !p.reached.visa && status !== 'Visa Issued', // version 1.2: a visa with its date missing is not chased as open work
        deposited: deposits(row),
      });
    });
  });
  const students = everyone.filter((s) => s.sheet.id === selected);

  const months = lastMonths(today, MONTHS);
  const monthly = { applications: new Map(), payments: new Map(), visas: new Map() };
  Object.values(monthly).forEach((m) => months.forEach((mo) => m.set(mo, 0)));
  const stageCounts = new Map([...PIPELINE, ...LEFT].map((s) => [s, 0]));
  const sources = new Map();
  const partners = new Map();
  const universities = new Map();
  const courses = new Map();
  const reachedCount = Object.fromEntries(STEPS.map((s) => [s.key, 0]));
  const gaps = Object.fromEntries(GAPS.map((g) => [g.key, []]));
  const k = {
    students: students.length, mockInterviews: 0, noStatus: 0, active: 0, left: 0, rejected: 0, activeHeadOffice: 0,
  };
  const pay = { full: 0, partly: 0, unknown: 0 }; // students who have paid: the whole fee, part of it, or no fee entered to compare with
  const quality = {
    filledFromStage: 0, paymentsWithoutDate: 0, visasWithoutDate: 0, applicationsWithoutDate: 0,
    // Version 1.2: at a stage past the step, with the step's date missing (counted as not done).
    atStageNoDate: { paid: 0, cas: 0, lodged: 0, visa: 0 },
  };
  const chase = [];
  const chaseCounts = new Map();

  for (const s of students) {
    const { row, status, p } = s;
    const name = `${text(row['FIRST NAME'])} ${text(row['LAST NAME'])}`.trim();
    if (stageCounts.has(status)) stageCounts.set(status, stageCounts.get(status) + 1);
    else k.noStatus += 1;
    STEPS.forEach((step) => { if (p.reached[step.key]) reachedCount[step.key] += 1; });
    if (p.filledIn) quality.filledFromStage += 1;
    if (p.reached.paid && !isoDate(row['PAYMENT DATE'])) quality.paymentsWithoutDate += 1; // blank or not a real day
    if (p.reached.visa && !isoDate(row['VISA RECEIVED DATE'])) quality.visasWithoutDate += 1; // blank or not a real day
    if (p.reached.applied && !isoDate(row['APPLICATION SUBMISSION DATE'])) quality.applicationsWithoutDate += 1; // blank or not a real day
    const nos = stageGaps(status, p);
    Object.keys(nos).forEach((key) => { if (nos[key]) quality.atStageNoDate[key] += 1; });

    for (let n = 1; n <= 4; n += 1) if (has(row, `MOCK SCHEDULE ${n}`)) k.mockInterviews += 1;
    if (visaRefused(row, status)) k.rejected += 1;
    if (s.left) k.left += 1;
    if (s.active) k.active += 1;

    // Paid in full or part? Only for students who have paid and still have a fee to compare with.
    if (p.reached.paid && !s.left) {
      const net = has(row, 'GROSS FEE') ? netTuitionFee(row) : 0;
      if (net > 0) { if (s.deposited >= net - 0.5) pay.full += 1; else pay.partly += 1; } else pay.unknown += 1;
    }

    // Only what has been recorded is counted; a student with nothing there is simply not in that chart.
    // The source column is not shown on the Sep Intake 2026 sheet, so nothing in it is counted either.
    const source = text(row['STUDENT SOURCE']);
    if (isActiveHeadOfficeApplicant(source, status)) k.activeHeadOffice += 1;
    [[sources, source], [partners, plainPartner(row['UNIVERSITY PARTNER'])], [universities, text(row['UNIVERSITY NAME'])], [courses, text(row['COURSE NAME'])]]
      .forEach(([map, label]) => { if (label) bump(map, label, p, s.left); });

    const addTo = (map, month, by = 1) => { if (map.has(month)) map.set(month, map.get(month) + by); };
    addTo(monthly.applications, monthOf(row['APPLICATION SUBMISSION DATE']));
    addTo(monthly.payments, monthOf(row['PAYMENT DATE']));
    addTo(monthly.visas, monthOf(row['VISA RECEIVED DATE']));

    GAPS.forEach((g) => {
      const d = dayNumber(row[g.to]) - dayNumber(row[g.from]);
      if (d >= 0 && d <= 730) gaps[g.key].push(d);
    });

    if (s.active) {
      chaseRules(row, status, p, nowMs).forEach((r) => {
        chaseCounts.set(r.key, (chaseCounts.get(r.key) || 0) + 1);
        chase.push({ name: name || 'Unnamed student', stage: status || 'No status', reason: r.reason, days: r.days, intake: s.sheet.name });
      });
    }
  }

  const total = k.students;
  const pct = (n, of = total) => (of ? round1((n / of) * 100) : 0);
  const steps = [{ key: 'students', label: 'Students', count: total }, ...STEPS.map((s) => ({ key: s.key, label: s.label, count: reachedCount[s.key] }))];
  steps.forEach((st, i) => {
    st.percent = pct(st.count);
    st.fromPrevious = i ? pct(st.count, steps[i - 1].count) : 100;
  });
  const decided = reachedCount.visa + k.rejected;
  const sourceList = [...sources.entries()].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  chase.sort((a, b) => (b.days ?? -1) - (a.days ?? -1));

  return {
    asOf: new Date().toISOString(),
    intakes: shown.map((s) => ({ id: s.id, name: s.name })),
    selected,
    kpis: {
      ...k,
      applicationsSubmitted: reachedCount.applied, offersReceived: reachedCount.offer, mocksHeld: reachedCount.mock,
      // Version 1.2: visas counted from the Visa Received Date, like every other figure of the page (the success rate agreed already).
      paymentsMade: reachedCount.paid, casReceived: reachedCount.cas, visaLodged: reachedCount.lodged, visaIssued: reachedCount.visa,
      conversionRate: pct(reachedCount.visa),
      paymentRate: pct(reachedCount.paid),
      visaSuccessRate: decided ? round1((reachedCount.visa / decided) * 100) : null,
      inquiries: stageCounts.get('Inquiry'),
    },
    stages: PIPELINE.map((label) => ({ label, count: stageCounts.get(label) })),
    left: LEFT.map((label) => ({ label, count: stageCounts.get(label) })),
    milestones: steps,
    paidInFull: pay.full, partlyPaid: pay.partly,
    speed: GAPS.map((g) => ({
      key: g.key, label: g.label, samples: gaps[g.key].length, median: median(gaps[g.key]),
    })),
    attention: [...chaseCounts.entries()].map(([key, count]) => ({ key, count, text: CHASE_LABELS[key] })).sort((a, b) => b.count - a.count),
    chase: chase.slice(0, 8),
    monthly: {
      months,
      series: [
        { key: 'applications', label: 'Applications submitted', values: months.map((m) => monthly.applications.get(m)) },
        { key: 'payments', label: 'Payments made', values: months.map((m) => monthly.payments.get(m)) },
        { key: 'visas', label: 'Visas issued', values: months.map((m) => monthly.visas.get(m)) },
      ],
    },
    sources: sourceList,
    partners: topGroups(partners, TOP_N),
    universities: topGroups(universities, TOP_N),
    courses: topGroups(courses, TOP_N),
    quality,
  };
}

module.exports = { buildDashboard, stageGaps, paymentDateMissing, isoDate, visaRefused, isHeadOfficeSource, isActiveHeadOfficeApplicant, ACTIVE_STATUSES, PIPELINE, LEFT, STEPS, progressOf, progressWorkedOut, PROGRESS_COLUMNS, median, deposits, chaseRules, CHASE_LABELS };
