#!/usr/bin/env node
// Do the numbers agree? (the owner's rule: every number the portal shows about the same students is the same everywhere.)
//
// Reads the students once (GET /api/data as Admin), works out the true counts of every intake from the saved days (decision 2: a
// stage is not an event; answer 73 and 77: "Payment made" only from a saved payment; answer 9: incentive only with a Visa Received
// Date), then asks every page's figures and says where one differs. It only reads: GET requests and the login, nothing is saved.
//
//   node scripts/numbers-check.js                          the demo at http://localhost:8080 (node scripts/local-demo.js)
//   node scripts/numbers-check.js http://localhost:8220    another address
//   NUMBERS_USER=owner NUMBERS_PASSWORD=... node scripts/numbers-check.js https://example.com/niec
//
// With the demo, the team logins (chief, asha, bikram, sunita, chitwan, palpa) are checked too; on another address only the one
// login given is used (set NUMBERS_TEAMS=1 and NUMBERS_PASSWORD to try the demo names there). The Incentive page needs its own
// password and writes an Activity line when opened, so it is read only when NUMBERS_INCENTIVE_PASSWORD is set; without it the
// Incentive list is worked out here from the same students by its own code (counselor-incentive/incentive-data.js).
// Exit code 0: every number agrees; 1: at least one differs (each is listed); 2: could not log in or read.

const path = require('path');
const root = path.join(__dirname, '..');
const { syncFromWorkbook } = require(path.join(root, 'counselor-incentive/incentive-data'));


// ---- the truth, from the students' saved data only ----
const text = (v) => String(v ?? '').trim();
function day(v) {
  const s = text(v);
  const real = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return real(+m[1], +m[2], +m[3]) ? s : '';
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m && real(+m[3], +m[1], +m[2]) ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : '';
}
const amount = (v) => { const n = Number(String(v ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : 0; };
const INSTALLMENTS = ['TUITION FEE DEPOSIT(1st Installment)', 'TUITION FEE DEPOSIT(2nd Installment)', 'TUITION FEE DEPOSIT(3rd Installment)', 'TUITION FEE DEPOSIT(4th Installment)'];
const PAY_DAYS = ['PAYMENT DATE', '2ND INSTALLMENT DATE', '3RD INSTALLMENT DATE', '4TH INSTALLMENT DATE'];
const STAGES = ['Inquiry', 'Application Stage', 'Mock Stage', 'Payment Stage', 'CAS Stage', 'Visa Lodge', 'Visa Issued'];
const LEFT = ['Visa Rejected', 'PCI Failed', 'Defer', 'Hold', 'Withdrawn'];
const isStudent = (r) => text(r['FIRST NAME']) !== '' || text(r['LAST NAME']) !== '';
const officeOf = (src) => (/\S\s+branch$/i.test(text(src)) ? 'branch' : /^agents?$/i.test(text(src)) ? 'agent' : 'ho'); // answer 48

// One student's saved events. `paid`: a saved payment day or an installment amount (answer 73, 77), never a CAS or visa day alone.
function eventsOf(r) {
  const stage = text(r['APPLICATION STATUS']);
  const visa = Boolean(day(r['VISA RECEIVED DATE']));
  const refused = !visa && (stage === 'Visa Rejected' || Boolean(day(r['VISA REFUSED DATE'])));
  const lodged = visa || refused || Boolean(day(r['VISA LODGE DATE']) || day(r['VFS ATTENDED DATE']));
  const cas = lodged || Boolean(day(r['CAS RECEIVED DATE']));
  const paid = PAY_DAYS.some((c) => day(r[c])) || INSTALLMENTS.some((c) => amount(r[c]) > 0);
  const payDayMissing = !PAY_DAYS.some((c) => day(r[c]))
    && (['CAS REQUESTED DATE', 'CAS RECEIVED DATE', 'VISA LODGE DATE', 'VFS ATTENDED DATE', 'VISA RECEIVED DATE', 'VISA REFUSED DATE'].some((c) => day(r[c])) || INSTALLMENTS.some((c) => amount(r[c]) > 0));
  return {
    stage, left: LEFT.includes(stage), appliedDay: Boolean(day(r['APPLICATION SUBMISSION DATE'])), offerDay: Boolean(day(r['OFFER RECEIVED DATE'])),
    paid, cas, lodged, visa, refused, payDayMissing, incentive: visa && !['Visa Rejected', 'Withdrawn'].includes(stage),
    preCas: text(r['PRE CAS INTERVIEW']), source: text(r['STUDENT SOURCE']), office: officeOf(r['STUDENT SOURCE']),
  };
}
function truthOf(sheet) {
  const t = { students: 0, noPayDay: 0, stages: {}, paid: 0, cas: 0, lodged: 0, visa: 0, refused: 0, payDayMissing: 0, incentive: 0, appliedDay: 0, offerDay: 0,
    passed: 0, failed: 0, offices: { ho: 0, branch: 0, agent: 0 }, officeStages: { ho: {}, branch: {}, agent: {} }, sources: {}, branches: {}, ids: [] };
  (sheet.rows || []).filter(isStudent).forEach((r) => {
    const e = eventsOf(r);
    t.students += 1; t.ids.push(r._id);
    t.stages[e.stage] = (t.stages[e.stage] || 0) + 1;
    ['paid', 'cas', 'lodged', 'visa', 'refused', 'payDayMissing', 'incentive', 'appliedDay', 'offerDay'].forEach((k) => { if (e[k]) t[k] += 1; });
    if (e.payDayMissing || (STAGES.indexOf(e.stage) >= STAGES.indexOf('CAS Stage') && !e.paid)) t.noPayDay += 1;
    if (/^pass/i.test(e.preCas)) t.passed += 1;
    if (/^fail/i.test(e.preCas)) t.failed += 1;
    t.offices[e.office] += 1;
    t.officeStages[e.office][e.stage] = (t.officeStages[e.office][e.stage] || 0) + 1;
    if (e.source) {
      const s = t.sources[e.source] || (t.sources[e.source] = { count: 0, paid: 0, visas: 0 });
      s.count += 1; if (e.paid) s.paid += 1; if (e.visa) s.visas += 1;
    }
    if (e.office === 'branch') {
      const b = t.branches[e.source] || (t.branches[e.source] = { students: 0, paid: 0, cas: 0, lodged: 0, visas: 0 });
      b.students += 1; ['paid', 'cas', 'lodged'].forEach((k) => { if (e[k]) b[k] += 1; }); if (e.visa) b.visas += 1;
    }
  });
  return t;
}

// ---- reading the portal ----
let BASE = '';
async function login(user, password) {
  const r = await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: user, password }), redirect: 'manual' });
  const set = r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')].filter(Boolean);
  const cookie = set.map((c) => c.split(';')[0]).join('; ');
  const body = await r.json().catch(() => ({}));
  if (!r.ok || !cookie || (body.stage && body.stage !== 'done')) throw new Error(`could not log in as ${user} (${r.status})`);
  return cookie;
}
function getter(cookie) {
  return async (p, headers = {}) => {
    const r = await fetch(BASE + p, { headers: { cookie, ...headers } });
    if (!r.ok) return { _status: r.status };
    return r.json();
  };
}

let problems = [];
let checked = 0;
function same(where, what, shown, truth) {
  checked += 1;
  if (shown === undefined || shown === null) { problems.push(`${where}: ${what} is missing (true: ${truth})`); return; }
  if (Number(shown) !== Number(truth)) problems.push(`${where}: ${what} shows ${shown}, true ${truth}`);
}

// check({ base, user, password, teams }) -> { checked, problems }: the numbers compared and every one that differs, in words.
async function check({ base, user: ADMIN = 'owner', password: PASSWORD, teams: TEAMS = [], incentivePassword = '' }) {
  BASE = String(base).replace(/\/+$/, '');
  problems = [];
  checked = 0;
  const admin = getter(await login(ADMIN, PASSWORD));
  const data = await admin('/api/data');
  if (!data || !Array.isArray(data.sheets)) throw new Error(`could not read /api/data as ${ADMIN}`);
  const sheets = data.sheets.filter((s) => !s.hidden);
  const truth = Object.fromEntries(sheets.map((s) => [s.id, truthOf(s)]));
  const all = (key) => sheets.reduce((n, s) => n + truth[s.id][key], 0);
  const tags = await admin('/api/event-tags');

  for (const sh of sheets) {
    const T = truth[sh.id];
    const q = `?intake=${encodeURIComponent(sh.id)}`;
    const W = (page) => `${page} (${sh.name})`;

    // The Dashboard: its figures, stages, sources and the data line.
    const d = await admin('/api/dashboard' + q);
    if (d.selected !== sh.id) problems.push(`${W('Dashboard')}: opened ${d.selected}, asked ${sh.id}`);
    same(W('Dashboard'), 'Students', d.kpis.students, T.students);
    same(W('Dashboard'), 'Payment made', d.kpis.paymentsMade, T.paid);
    same(W('Dashboard'), 'CAS received', d.kpis.casReceived, T.cas);
    same(W('Dashboard'), 'Visa lodged', d.kpis.visaLodged, T.lodged);
    same(W('Dashboard'), 'Visa issued', d.kpis.visaIssued, T.visa);
    same(W('Dashboard'), 'Visa refused', d.kpis.rejected, T.refused);
    [...d.stages, ...d.left].forEach((x) => same(W('Dashboard'), `stage ${x.label}`, x.count, T.stages[x.label] || 0));
    const ms = Object.fromEntries(d.milestones.map((m) => [m.key, m.count]));
    same(W('Dashboard'), 'step Payment made', ms.paid, T.paid);
    same(W('Dashboard'), 'step Visa issued', ms.visa, T.visa);
    d.sources.forEach((s) => {
      const t = T.sources[s.label] || { count: 0, paid: 0, visas: 0 };
      same(W('Dashboard'), `source ${s.label} students`, s.count, t.count);
      same(W('Dashboard'), `source ${s.label} paid`, s.paid, t.paid);
      same(W('Dashboard'), `source ${s.label} visas`, s.visas, t.visas);
    });

    // Insights and trends: the same intake in words, the funnel, every intake side by side, and the data line.
    const ins = await admin('/api/insights' + q);
    if (ins.selected !== sh.id) problems.push(`${W('Insights')}: opened ${ins.selected}, asked ${sh.id}`);
    const sm = ins.summary || {};
    same(W('Insights'), 'Students', sm.students, T.students);
    same(W('Insights'), 'Paid', sm.paid, T.paid);
    same(W('Insights'), 'CAS', sm.cas, T.cas);
    same(W('Insights'), 'Lodged', sm.lodged, T.lodged);
    same(W('Insights'), 'Visas', sm.visas, T.visa);
    same(W('Insights'), 'Refused', sm.refused, T.refused);
    same(W('Insights'), 'Applied (as the Dashboard)', sm.applied, d.kpis.applicationsSubmitted);
    same(W('Insights'), 'Offers (as the Dashboard)', sm.offers, d.kpis.offersReceived);
    const fun = Object.fromEntries((ins.funnel || []).map((f) => [f.label, f.count]));
    same(W('Insights'), 'funnel Paid the deposit', fun['Paid the deposit'], T.paid);
    same(W('Insights'), 'funnel Visa issued', fun['Visa issued'], T.visa);
    (ins.compare || []).forEach((c) => {
      const t = truth[c.id];
      if (!t) return;
      same(W('Insights'), `compare ${c.label} paid`, c.paid, t.paid);
      same(W('Insights'), `compare ${c.label} visas`, c.visas, t.visa);
      same(W('Insights'), `compare ${c.label} students`, c.students, t.students);
    });
    // The data line (What to act on): students with no Payment Date, at CAS Stage or later or with a CAS or visa day or an amount.
    const dataLine = (ins.findings || []).find((f) => f.area === 'Data' && /date/.test(f.title) && /missing/.test(f.title));
    const payLine = dataLine && dataLine.evidence.find((x) => /no Payment Date/.test(x));
    same(W('Dashboard data line'), 'students with no Payment Date', payLine ? Number(payLine.match(/^\d+/)[0]) : 0, T.noPayDay);
    const people = ins.people || [];
    if (people.length) {
      same(W('Dashboard'), 'Paid figure: the students behind it', people.filter((x) => x.p).length, sm.paid);
      same(W('Dashboard'), 'Visas figure: the students behind it', people.filter((x) => x.v).length, sm.visas);
      same(W('Dashboard'), 'Applied figure: the students behind it', people.filter((x) => x.ap).length, sm.applied);
      same(W('Dashboard'), 'Offers figure: the students behind it', people.filter((x) => x.o).length, sm.offers);
    }
    const srcList = (ins.channels && ins.channels.sources) || [];
    srcList.forEach((s) => {
      // The channel groups of Insights join the branches as one; compare the groups the sheet names as they are.
      const t = T.sources[s.label];
      if (!t) return;
      same(W('Insights'), `channel ${s.label} students`, s.students, t.count);
      same(W('Insights'), `channel ${s.label} paid`, s.paid, t.paid);
      same(W('Insights'), `channel ${s.label} visas`, s.visas, t.visas);
    });
    const tr = await admin('/api/trends' + q);
    (tr.intakes || []).forEach((it) => {
      const t = truth[it.id];
      if (!t) return;
      same(W('Trends'), `${it.name} students`, it.students, t.students);
      same(W('Trends'), `${it.name} paid`, it.paid, t.paid);
      same(W('Trends'), `${it.name} visas`, it.visas, t.visa);
    });
    const app = await admin('/api/applicants' + q);
    if (app && !app._status) {
      same(W('Dashboard applicants'), 'applicants (as the Dashboard applied)', app.applicants, d.kpis.applicationsSubmitted);
      // How students found us (by source; the branches as one) and Partners (where applications went), against the sheet.
      (app.sources || []).forEach((g) => {
        const t = g.label === 'Branch' ? { count: T.offices.branch, visas: Object.values(T.branches).reduce((n, b) => n + b.visas, 0) } : (T.sources[g.label] || { count: 0, visas: 0 });
        same(W('Dashboard, how students found us'), `${g.label} students`, g.students, t.count);
        same(W('Dashboard, how students found us'), `${g.label} visas`, g.visas, t.visas);
      });
      (app.partners || []).forEach((g) => {
        const p = (d.partners || []).find((x) => x.label === g.label && !x.other);
        if (!p) return;
        same(W('Dashboard, Partners card'), `${g.label} students`, g.students, p.count);
        same(W('Dashboard, Partners card'), `${g.label} visas`, g.visas, p.visas);
      });
    }

    // The Mock numbers of All Students.
    const mn = await admin('/api/mock-numbers' + q);
    same(W('Mock numbers'), 'In the mock interviews', mn.inMock, T.stages['Mock Stage'] || 0);
    same(W('Mock numbers'), 'Passed', mn.passed, T.passed);
    same(W('Mock numbers'), 'Failed', mn.failed, T.failed);

    // Show numbers on All Students: each office from the Student Source, as the page reads it (the event tags' sources).
    const shown = { ho: 0, branch: 0, agent: 0 };
    (sh.rows || []).filter(isStudent).forEach((r) => {
      const s = tags && tags.sources && tags.sources[r._id];
      const g = s ? s[0] : text(r['STUDENT SOURCE']);
      shown[g === 'Branch' || / Branch$/.test(g) ? 'branch' : g === 'Agent' ? 'agent' : 'ho'] += 1;
    });
    ['ho', 'branch', 'agent'].forEach((o) => same(W('Show numbers'), `office ${o}`, shown[o], T.offices[o]));

    // Incentive: listed only with a Visa Received Date (answer 9), worked out by its own code from the same students.
    const inc = syncFromWorkbook({ sheets: data.sheets });
    const incName = inc.intakes[data.sheets.indexOf(sh)];
    const listed = (inc.byIntake[incName] || []).length;
    same(W('Incentive'), 'students counted', listed, T.incentive);
  }

  // Partners: students and visas per intake (B2B by University Partner, agents), each against the Dashboard and Insights of that intake.
  const b2b = await admin('/api/b2b');
  for (const sh of sheets) {
    const d = await admin('/api/dashboard?intake=' + encodeURIComponent(sh.id));
    (d.partners || []).filter((p) => !p.other).forEach((p) => {
      const perf = b2b.performance && b2b.performance[p.label.toLowerCase()];
      const it = perf && perf.intakes[sh.name];
      if (!it) { problems.push(`Partners (${sh.name}): ${p.label} has ${p.count} students on the Dashboard, none on Partners`); return; }
      same(`Partners (${sh.name})`, `${p.label} students (Dashboard)`, it.students, p.count);
      same(`Partners (${sh.name})`, `${p.label} visas (Dashboard)`, it.visas, p.visas);
    });
  }
  const ag = await admin('/api/agents');
  for (const sh of sheets) {
    // An agent student counts for its agent when the agent is named: the Receiving Partner, else "where exactly" on the card.
    const named = (sh.rows || []).filter(isStudent).filter((r) => {
      const rp = text(r['RECEIVING PARTNER']);
      if (rp && !/^head office$/i.test(rp) && !/\S\s+branch$/i.test(rp)) return true;
      const s = tags && tags.sources && tags.sources[r._id];
      return text(r['STUDENT SOURCE']) === 'Agent' && Boolean(s && s[1]);
    }).length;
    // Each agent: its students on Partners (Agents) against the Dashboard's agents of the same intake.
    const appA = await admin('/api/applicants?intake=' + encodeURIComponent(sh.id));
    ((appA && appA.agents) || []).forEach((g) => {
      const perf = ag.performance && ag.performance[g.label.toLowerCase()];
      same(`Agents (${sh.name})`, `${g.label} students (Dashboard)`, perf && perf.intakes[sh.name] ? perf.intakes[sh.name].students : 0, g.students);
      same(`Agents (${sh.name})`, `${g.label} visas (Dashboard)`, perf && perf.intakes[sh.name] ? perf.intakes[sh.name].visas : 0, g.visas);
    });
    const sum = Object.values((ag && ag.performance) || {}).reduce((n, a) => n + ((a.intakes[sh.name] || {}).students || 0), 0);
    same(`Agents (${sh.name})`, 'students of every named agent', sum, named);
  }

  // Events and marketing: each event's figures (students of every intake) against the Dashboard's insights of the same event.
  const acts = await admin('/api/activities');
  const insNow = await admin('/api/insights');
  for (const e of (acts && acts.activities) || []) {
    const x = (insNow.events || []).find((v) => v.id === e.id);
    if (!x) { problems.push(`Events (${e.name}): not in the Dashboard's insights`); continue; }
    same(`Events (${e.name})`, 'students (Insights)', e.leads, x.students);
    same(`Events (${e.name})`, 'applied (Insights)', e.applied, x.applied);
    same(`Events (${e.name})`, 'paid (Insights)', e.paid, x.paid);
    same(`Events (${e.name})`, 'CAS (Insights)', e.cas, x.cas);
    same(`Events (${e.name})`, 'visas (Insights)', e.visas, x.visas);
  }

  // Today, every intake: visas and students in progress.
  const td = await admin('/api/today');
  const everyone = sheets.flatMap((s) => (s.rows || []).filter(isStudent).map(eventsOf));
  // A visa is the saved Visa Received Date (decision 2), as the Dashboard counts it in each intake, whatever the stage is now.
  same('Today (Admin)', 'Visas (every intake)', td.totals.visas, everyone.filter((e) => e.visa).length);
  // "Lodged with no decision" (Today's work list and the Dashboard's chase): a refusal saved on the Visa tab is a decision.
  const lodgedOpen = (r) => {
    const e = eventsOf(r);
    const lodge = day(r['VISA LODGE DATE']);
    const waited = lodge ? Math.floor((Date.parse(td.today + 'T00:00:00Z') - Date.parse(lodge + 'T00:00:00Z')) / 86400000) : -1;
    return e.stage === 'Visa Lodge' && !e.visa && !e.refused && waited >= 21;
  };
  const wl = (td.work || []).find((w) => w.key === 'visaWaiting');
  if (wl) same('Today (Admin)', 'Lodged with no decision', wl.count, sheets.reduce((n, sh) => n + (sh.rows || []).filter(isStudent).filter(lodgedOpen).length, 0));
  for (const sh of sheets) {
    const d = await admin('/api/dashboard?intake=' + encodeURIComponent(sh.id));
    const a = (d.attention || []).find((x) => x.key === 'visaWaiting');
    same(`Dashboard (${sh.name})`, 'visas lodged over three weeks ago with no decision', a ? a.count : 0, (sh.rows || []).filter(isStudent).filter(lodgedOpen).length);
  }
  // Students in progress: the Dashboard's "still active" of every intake (not left, no visa day, not at Visa Issued).
  same('Today (Admin)', 'Students in progress', td.totals.active, everyone.filter((e) => !e.left && !e.visa && e.stage !== 'Visa Issued').length);
  let stillActive = 0;
  for (const sh of sheets) stillActive += ((await admin('/api/insights?intake=' + encodeURIComponent(sh.id))).summary || {}).active || 0;
  same('Today (Admin)', 'Students in progress (the Dashboard\'s "still active" of every intake)', td.totals.active, stillActive);

  // The Incentive page itself, when its password is given (opening it writes one Activity line).
  if (incentivePassword) {
    const cookie = await login(ADMIN, PASSWORD);
    await fetch(`${BASE}/incentive/api/unlock`, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ password: incentivePassword }) });
    const s = await getter(cookie)('/incentive/api/sync', { 'x-sr360-active': '1' });
    sheets.forEach((sh, i) => {
      const name = (s.intakes || [])[data.sheets.indexOf(sh)];
      const n = ((s.byIntake || {})[name] || []).length;
      same(`Incentive page (${sh.name})`, 'students counted', n, truth[sh.id].incentive);
      void i;
    });
  }

  // Every page opens on the same intake, the season worked now (answer 73, 79).
  const worked = (await admin('/api/dashboard')).selected;
  const workedName = (sheets.find((x) => x.id === worked) || {}).name;
  const opens = (where, got, want) => { checked += 1; if (got !== want) problems.push(`${where} opens on ${got}, the Dashboard on ${want}`); };
  opens('Insights', insNow.selected, worked);
  opens('Mock numbers', (await admin('/api/mock-numbers')).intake, worked);
  opens('Events and marketing', acts.currentIntake, worked);
  opens('Trends', ((await admin('/api/trends')).intake || {}).id, worked);
  opens('Applicants', (await admin('/api/applicants')).intake, workedName);
  opens('Incentive', syncFromWorkbook({ sheets: data.sheets }).worked, workedName);

  // The teams: each sees the same numbers of the same students.
  const W0 = truth[worked];
  for (const u of TEAMS) {
    let get;
    try { get = getter(await login(u, PASSWORD)); } catch (e) { problems.push(`${u}: ${e.message}`); continue; }
    const me = await get('/api/me');
    if (u === 'chief') {
      const d = await get('/api/dashboard');
      same('Dashboard (Manager)', 'Payment made', d.kpis.paymentsMade, W0.paid);
      same('Dashboard (Manager)', 'Visa issued', d.kpis.visaIssued, W0.visa);
      continue;
    }
    const md = await get('/api/my-dashboard');
    if (md._status) continue;
    opens(`My dashboard ${u}`, md.intake, workedName);
    if (md.branch) opens(`My dashboard ${u} (branch)`, md.branch.current, workedName);
    const tdu = await get('/api/today');
    if (md.branch && tdu.totals) {
      const own = md.branch.branchName || '';
      const mine = sheets.flatMap((x) => (x.rows || []).filter(isStudent)).filter((r) => text(r['STUDENT SOURCE']).toLowerCase() === own.toLowerCase()).map(eventsOf);
      same(`Today ${u}`, 'Visas (every intake)', tdu.totals.visas, mine.filter((e) => e.visa).length);
    }
    if (u === 'bikram') {
      const mn = await get('/api/mock-numbers');
      opens('Mock numbers (Mock Team)', mn.intake, worked);
      same('Mock numbers (Mock Team)', 'In the mock interviews', mn.inMock, W0.stages['Mock Stage'] || 0);
      same('Mock numbers (Mock Team)', 'Passed', mn.passed, W0.passed);
    }
    if (md.branch) {
      // A branch's own figures, intake by intake (its students are those whose Student Source is the branch).
      const own = Object.keys(W0.branches).find((b) => md.branch.branchName && b.toLowerCase() === md.branch.branchName.toLowerCase());
      for (const it of md.branch.intakes) {
        const sh = sheets.find((s) => s.name === it.name);
        if (!sh) continue;
        const b = (own && truth[sh.id].branches[own]) || { students: 0, paid: 0, cas: 0, lodged: 0, visas: 0 };
        if (it.m.deferredIn || it.m.deferredOut) continue; // a deferred student is split between two intakes by the day it moved
        same(`My dashboard ${u} (${it.name})`, 'students', it.m.students, b.students);
        same(`My dashboard ${u} (${it.name})`, 'Deposit paid', it.m.paid, b.paid);
        same(`My dashboard ${u} (${it.name})`, 'CAS received', it.m.cas, b.cas);
        same(`My dashboard ${u} (${it.name})`, 'Visa applied', it.m.lodged, b.lodged);
        same(`My dashboard ${u} (${it.name})`, 'Visa received', it.m.visas, b.visas);
      }
    } else {
      const k = Object.fromEntries((md.kpis || []).map((x) => [x.key, x.value]));
      const st = Object.fromEntries((md.stages || []).map((x) => [x.stage, x.count]));
      if (md.stagesNote && /this intake/.test(md.stagesNote)) Object.entries(st).forEach(([stage, n]) => same(`My dashboard ${u}`, `stage ${stage}`, n, W0.stages[stage] || 0));
      if ('submitted' in k) same(`My dashboard ${u}`, 'Applied (in this intake)', k.submitted, W0.appliedDay);
      if ('offers' in k) same(`My dashboard ${u}`, 'Offers (in this intake)', k.offers, W0.offerDay);
      if ('visas' in k) same(`My dashboard ${u}`, 'Visas (in this intake)', k.visas, W0.visa);
      if ('atMock' in k) same(`My dashboard ${u}`, 'At Mock Stage', k.atMock, W0.stages['Mock Stage'] || 0);
    }
    void me;
  }

  return { checked, problems: problems.slice(), intakes: sheets.length };
}

async function main() {
  const base = String(process.argv[2] || process.env.NUMBERS_URL || 'http://localhost:8080');
  const demo = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(base);
  const password = process.env.NUMBERS_PASSWORD || (demo ? 'Demo-Password-2026' : '');
  if (!password) { console.error('Set NUMBERS_PASSWORD (and NUMBERS_USER) for an address other than the demo.'); process.exit(2); }
  const teams = demo || process.env.NUMBERS_TEAMS === '1' ? ['chief', 'asha', 'bikram', 'sunita', 'chitwan', 'palpa'] : [];
  const r = await check({ base, user: process.env.NUMBERS_USER || 'owner', password, teams, incentivePassword: process.env.NUMBERS_INCENTIVE_PASSWORD || '' });
  console.log(`${r.checked} numbers compared across ${r.intakes} intakes${teams.length ? ` and ${teams.length} team logins` : ''}.`);
  if (!r.problems.length) { console.log('Every number agrees.'); return; }
  console.log(`${r.problems.length} differ:`);
  r.problems.forEach((p) => console.log('  ' + p));
  process.exitCode = 1;
}

if (require.main === module) main().catch((e) => { console.error(e.message || e); process.exit(2); });
module.exports = { check, truthOf, eventsOf, day };
