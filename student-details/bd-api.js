// Business Development's tools (proposed answer 85, built overnight 10 to 11 Dec 2026 for the owner to approve; AGENT-PORTAL-RESEARCH.md
// section 3). For Business Development and for Admin and the Manager (answer 35); every other team, every agent login and anyone logged
// out is refused. While Business Development is switched off (answer 76.7) nobody is in it, so only Admin and the Manager reach these.
//
//   GET  /api/bd/health?intake=          the agent health list: one row per agent from saved data only (decision 2, answer 73)
//   GET  /api/bd/funnel?intake=          per agent: students added, applied, offer, payment made, CAS, visa received, this intake and
//                                        the intake before at the same point (round 2, 11 Dec 2026)
//   GET  /api/bd/ranking?intake=         the agents ranked by visas received and applications (internal to NIEC, never an agent)
//   GET  /api/bd/universities?intake=    per agent, the universities its students go to, with counts (never the partner)
//   GET  /api/bd/students                for BD's All Students: each agent's student's agent, and what waits on the agent
//   GET  /api/bd/attention               the lines to act on (Business Development's Today): never a message, task or email (decision 3)
//   GET  /api/bd/agents/:id?intake=      one agent's page: details, logins, students, onboarding, contact log, quality, intake review
//   POST /api/bd/agents/:id/checks       tick or untick a step of the onboarding that is not read from the data ({ step, done })
//   POST /api/bd/agents/:id/contacts     add a call, visit, meeting or message to the contact log
//   POST /api/bd/agents/:id/contacts/:c  change one (its writer, Admin and the Manager); .../:c/delete removes it (the same people)
//
// Stored data (proposed with answer 85): agent-bd.json in the data folder, { agents: { <agent id>: { checks, contacts } } }, written whole
// and atomically, with a daily copy (backups/agent-bd-*.json.gz) and in every daily backup. No file reads as empty: no migration.
// Never sent from here: NIEC's commission, the agent's commission share (only that it is set), the University Partner, bank details, and
// no payment, CAS or visa date of a student (only that the step happened, as Business Development's other pages).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Teams = require('../shared/teams');
const { sendJSON, readJSONBody, writeFileAtomic, snapshotDaily, localDate } = require('../shared/server-utils');
const { progressOf, visaRefused, isoDate } = require('./dashboard-stats');
const IntakeWindow = require('./intake-window');
const TextCase = require('../shared/text-case'); // answer 86 (round 15): what was said and the next step written as a team's notes

const text = (v) => (v == null ? '' : String(v)).trim();
const STATUS = Teams.STATUS;
const DAY = 86400000;
const ID = /^[a-f0-9]{12}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// A real day of the calendar (the security review of 10 Dec 2026: "2026-02-30" was kept, as Date.parse rolls it over to 2 March).
const realDay = (v) => DATE.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const one = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '');
// The kinds of contact the log keeps.
const CONTACT_TYPES = ['Call', 'Visit', 'Meeting', 'Message'];
const LIMITS = { said: 2000, next: 500, contacts: 500 };
// The onboarding steps, in order (AGENT-PORTAL-RESEARCH.md 3.3). `auto` steps are facts read from saved data and tick by themselves;
// the others are ticked by a person (who and when), confirmed first (answer 8).
const STEPS = [
  { key: 'registration', label: 'Registration checked', auto: false },
  { key: 'agreement', label: 'Agreement signed', auto: false },
  { key: 'share', label: 'Commission share set', auto: true, note: 'Admin sets it on Partners > Agents' },
  { key: 'manager', label: 'Account manager named', auto: true, note: 'Admin or the Manager names the account manager on Partners > Agents' },
  { key: 'training', label: 'First training given', auto: false },
  { key: 'student', label: 'First student', auto: true },
  { key: 'application', label: 'First application', auto: true },
  { key: 'visa', label: 'First visa', auto: true },
];
const MANUAL = STEPS.filter((s) => !s.auto).map((s) => s.key);
// The days after which a line asks for attention.
const ATTENTION = { login: 30, student: 60, request: 3, onboarding: 14 };
// The stages of an intake review, in order (the same groups as Business Development's Dashboard).
const PIPELINE = [
  ['Inquiry', ['Inquiry', 'Defer', 'Hold']], ['Application', ['Application Stage']], ['Mock', ['Mock Stage', 'PCI Failed']], ['Payment', ['Payment Stage']],
  ['CAS', ['CAS Stage', 'CAS Issued']], ['Visa lodged', ['Visa Lodge']], ['Visa issued', ['Visa Issued']], ['Withdrawn', ['Withdrawn']], ['Visa refused', ['Visa Rejected']],
];

function createStore(dir, { now = () => new Date() } = {}) {
  const file = path.join(dir, 'agent-bd.json');
  let cache = null;
  function load() {
    let stat;
    try { stat = fs.statSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; return { agents: {} }; }
    if (cache && cache.mtimeMs === stat.mtimeMs && cache.size === stat.size) return cache.data;
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (data && data.agents && typeof data.agents === 'object' && !Array.isArray(data.agents)) { cache = { mtimeMs: stat.mtimeMs, size: stat.size, data }; return data; }
    } catch (e) {
      if (e && e.code) { if (cache) return cache.data; throw e; }
    }
    // A damaged file is kept beside the data (never overwritten), then the record starts again.
    try { fs.renameSync(file, path.join(dir, `agent-bd.damaged-${now().toISOString().replace(/[:.]/g, '-')}.json`)); } catch (e) { /* ignore */ }
    return { agents: {} };
  }
  function write(data) {
    fs.mkdirSync(dir, { recursive: true });
    snapshotDaily(file, dir, 'agent-bd');
    writeFileAtomic(file, JSON.stringify(data, null, 1));
    const stat = fs.statSync(file);
    cache = { mtimeMs: stat.mtimeMs, size: stat.size, data };
  }
  const entryOf = (data, id) => {
    const e = data.agents[id];
    return { checks: e && e.checks && typeof e.checks === 'object' ? e.checks : {}, contacts: e && Array.isArray(e.contacts) ? e.contacts : [] };
  };
  return {
    all: () => load(),
    get: (id) => entryOf(load(), id),
    put(id, entry) {
      const data = load();
      write({ ...data, agents: { ...data.agents, [id]: { checks: entry.checks, contacts: entry.contacts } } });
    },
  };
}

function createBdApi({ accounts, agents, portal, cards, getWorkbook, agentPortal, requests, activity, dataDir, waitingOn = null, now = () => new Date() }) {
  const store = createStore(dataDir, { now });
  const isBd = (u) => Boolean(u) && !Teams.isReadOnly(u) && Teams.who(u).departments.includes('bd');
  const allowed = (u) => Boolean(u) && u.role !== 'agent' && (Teams.hasAdminRights(u) || isBd(u));
  const today = () => localDate(now());
  const daysSince = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? Math.max(0, Math.floor((now().getTime() - t) / DAY)) : null; };
  // Whole days from a day (YYYY-MM-DD) to today, in the office's time zone.
  const daysFrom = (ymd) => { const a = Date.parse(String(ymd).slice(0, 10) + 'T00:00:00Z'); const b = Date.parse(today() + 'T00:00:00Z'); return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, Math.round((b - a) / DAY)) : null; };
  const intakeOrder = (a, b) => (IntakeWindow.seasonKey(b) ?? -1) - (IntakeWindow.seasonKey(a) ?? -1);
  const studentCard = (row) => (cards.has(row._id) ? cards.get(row._id) : { notes: [], tasks: [], options: [], profile: {} });
  const nameOf = (row) => portal.nameOf(row);

  // The day a student was added: the card's first inquiry day, else the moment kept in a new row's id.
  function addedOf(row, c) {
    const d = isoDate(c && c.profile && c.profile.inquiryDate);
    if (d) return d;
    const m = /^row-([a-z0-9]{8,9})[a-f0-9]{8}$/.exec(String(row._id || ''));
    if (m) { const t = parseInt(m[1], 36); if (t > 1.5e12 && t < 4e12) return localDate(new Date(t)); }
    return '';
  }
  // What a student has reached, from saved days and answers only (decision 2, answer 73).
  function stepsOf(row, c) {
    const d = progressOf(row, text(row[STATUS])).direct;
    const apps = portal.applicationsOf(row, c);
    const applied = Boolean(d.applied || apps.some((a) => a.applied || a.offer));
    const firstApplied = [isoDate(row['APPLICATION SUBMISSION DATE']), ...apps.map((a) => isoDate(a.applied))].filter(Boolean).sort()[0] || '';
    return { applied, firstApplied, applications: apps.filter((a) => a.applied || a.offer).length || (applied ? 1 : 0), offer: Boolean(d.offer || apps.some((a) => a.offer && !a.refused)), paid: Boolean(d.paid), cas: Boolean(d.cas), visa: Boolean(d.visa), visaDay: isoDate(row['VISA RECEIVED DATE']) };
  }
  // The agent's students, of every intake ({ sheet, row }), as its own login sees them (agent-portal.js ownRows).
  const rowsOf = (card) => { try { return agentPortal.ownRows(card); } catch (e) { return []; } };
  // The names the agent's people sign with, so a task they gave reads as a request from the agent.
  function fromAgent(t, card, people) {
    const by = String((t && t.by) || '');
    return people.has(by) || by.endsWith(`, ${card.name}`) || by.endsWith(` (${card.name})`);
  }
  // A request the agent made that waits on NIEC: a task its people gave, not done, never a task for the agent itself nor a payment request.
  function openRequests(card, rows) {
    const people = new Set(accounts.agentLogins(card.id).map((p) => p.name));
    const out = [];
    rows.forEach(({ sheet, row }) => {
      (studentCard(row).tasks || []).forEach((t) => {
        if (!t || t.done || t.team === portal.AGENT_TEAM || /^Payment request from the agent /.test(String(t.text || ''))) return;
        if (!fromAgent(t, card, people)) return;
        out.push({ studentId: row._id, student: nameOf(row), intake: sheet.name, text: portal.partnerFreeWords(String(t.text || '')).slice(0, 300), at: t.at || '', days: daysSince(t.at) });
      });
    });
    return out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  }
  // The tasks NIEC gave the agent that are still open ("What NIEC needs from you", answer 80.1).
  function openNeeds(card, rows) {
    const out = [];
    rows.forEach(({ sheet, row }) => (studentCard(row).tasks || []).forEach((t) => {
      if (t && !t.done && t.team === portal.AGENT_TEAM && t.agent === card.id) out.push({ studentId: row._id, student: nameOf(row), intake: sheet.name, text: portal.partnerFreeWords(String(t.text || '')).slice(0, 300), at: t.at || '', days: daysSince(t.at) });
    }));
    return out;
  }
  // Students of this agent whose email or phone another student has too (a possible duplicate, AGENT-PORTAL-RESEARCH.md 3.6).
  // `full` (Admin and the Manager) names the other student always; Business Development, which sees agents' students only, is told the
  // name only when the other student is an agent's (the security review of 10 Dec 2026: a head office student's name was sent).
  function duplicatesOf(rows, full) {
    const wb = getWorkbook();
    const mine = new Set(rows.map(({ row }) => row._id));
    const emails = new Map(); const phones = new Map();
    const phoneKey = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length >= 7 ? d.slice(-10) : ''; };
    (wb ? wb.sheets : []).forEach((s) => s.rows.forEach((r) => {
      if (!r || !r._id) return;
      const e = text(r.EMAIL).toLowerCase(); if (e) emails.set(e, [...(emails.get(e) || []), r]);
      const p = phoneKey(r['CONTACT NUMBER']); if (p) phones.set(p, [...(phones.get(p) || []), r]);
    }));
    const out = [];
    rows.forEach(({ sheet, row }) => {
      const same = [...(emails.get(text(row.EMAIL).toLowerCase()) || []), ...(phones.get(phoneKey(row['CONTACT NUMBER'])) || [])].filter((r) => r._id !== row._id);
      if (!same.length) return;
      const other = same[0];
      const named = full || Teams.isAgentRow(other);
      out.push({ studentId: row._id, student: nameOf(row), intake: sheet.name, with: named ? nameOf(other) : '', withAgent: mine.has(other._id) });
    });
    return out;
  }
  // The day the agent started with NIEC: its approved registration, else its first login's first sign-in, else unknown.
  function joinedOf(card) {
    try { const r = requests.list().filter((x) => x.status === 'approved' && x.agentId === card.id).map((x) => x.decidedAt).filter(Boolean).sort()[0]; if (r) return r; } catch (e) { /* none */ }
    return '';
  }

  // The onboarding of one agent: each step done or not, with who and when; the current step and how long the agent has waited there.
  function onboardingOf(card, rows, entry, full) {
    const studentDays = []; const appDays = []; const visaDays = []; let anyApp = false; let anyVisa = false;
    rows.forEach(({ row }) => {
      const c = studentCard(row);
      const a = addedOf(row, c); if (a) studentDays.push(a);
      const s = stepsOf(row, c);
      if (s.applied) { anyApp = true; if (s.firstApplied) appDays.push(s.firstApplied); }
      if (s.visa) { anyVisa = true; if (s.visaDay) visaDays.push(s.visaDay); }
    });
    const nc = card.niecContact && (card.niecContact.name || card.niecContact.phone || card.niecContact.email) ? card.niecContact : null;
    const fact = {
      share: card.commissionShare != null ? { at: text(card.commissionShareAt), by: text(card.commissionShareBy) } : null,
      manager: nc ? { at: text(nc.at), by: text(nc.by) } : null,
      // A student was there by its first application at the latest (round 3: "First student 10 Feb 2026" read after "First
      // application 7 Jun 2025" when an inquiry day was written later than the application day). Never a visa day: Business
      // Development is sent none.
      student: rows.length ? { at: [...studentDays, ...appDays].sort()[0] || '', by: '' } : null,
      application: anyApp ? { at: appDays.sort()[0] || '', by: '' } : null,
      visa: anyVisa ? { at: visaDays.sort()[0] || '', by: '' } : null,
    };
    const list = STEPS.map((s) => {
      const got = s.auto ? fact[s.key] : (entry.checks[s.key] && entry.checks[s.key].at ? entry.checks[s.key] : null);
      // A visa day is never sent to Business Development (its pages show no visa date); Admin and the Manager see it.
      const at = got ? (s.key === 'visa' && !full ? '' : text(got.at)) : '';
      return { key: s.key, label: s.label, auto: s.auto, note: s.note || '', done: Boolean(got), at, by: got ? text(got.by) : '', _at: got ? text(got.at) : '' };
    });
    const i = list.findIndex((s) => !s.done);
    const current = i === -1 ? null : list[i];
    // Waiting since: the latest day of a step done before it, else the day the agent started.
    const before = list.slice(0, i === -1 ? list.length : i).map((s) => s._at).filter(Boolean).sort();
    const since = current ? (before[before.length - 1] || joinedOf(card)) : '';
    return { steps: list.map(({ _at, ...s }) => s), done: list.filter((s) => s.done).length, total: list.length, current: current ? current.key : '', currentLabel: current ? current.label : '', since: since || '', waited: since ? daysSince(since) : null };
  }

  // One agent's health (the list's row), for the intake asked ('all' or a sheet name): the student counts follow the intake; the
  // logins, the new students of the last 30 and 90 days, the requests and the contact are of every intake.
  function healthOf(card, intake, full) {
    const all = rowsOf(card);
    const rows = intake && intake !== 'all' ? all.filter((x) => x.sheet.name === intake) : all;
    const logins = accounts.agentLogins(card.id);
    const lastLogin = logins.map((l) => l.lastLoginAt).filter(Boolean).sort().pop() || '';
    let added30 = 0; let added90 = 0; let newest = '';
    all.forEach(({ row }) => {
      const a = addedOf(row, studentCard(row));
      if (!a) return;
      const d = daysFrom(a);
      if (d !== null && d <= 30) added30 += 1;
      if (d !== null && d <= 90) added90 += 1;
      if (a > newest) newest = a;
    });
    let applications = 0; let paid = 0; let visas = 0; let refused = 0; let withdrawn = 0;
    rows.forEach(({ row }) => {
      const s = stepsOf(row, studentCard(row));
      applications += s.applications; if (s.paid) paid += 1; if (s.visa) visas += 1;
      if (visaRefused(row, text(row[STATUS]))) refused += 1;
      if (text(row[STATUS]) === 'Withdrawn') withdrawn += 1;
    });
    const reqs = openRequests(card, all);
    const entry = store.get(card.id);
    const contacts = [...entry.contacts].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.at).localeCompare(String(a.at)));
    const onboarding = onboardingOf(card, all, entry, full);
    const nc = card.niecContact || {};
    const h = {
      id: card.id, name: card.name, status: card.status, city: card.city || '', manager: text(nc.name),
      logins: logins.filter((l) => !l.disabled).length, lastLogin, students: rows.length, added30, added90, newestStudent: newest,
      applications, paid, visas, refused, withdrawn, requests: reqs.length, oldestRequestDays: reqs.length ? reqs[0].days : null,
      lastContact: contacts[0] ? contacts[0].date : '', lastContactType: contacts[0] ? contacts[0].type : '',
      onboarding: { done: onboarding.done, total: onboarding.total, current: onboarding.currentLabel, waited: onboarding.waited },
    };
    h.attention = attentionOf(card, h, all, onboarding, entry, logins);
    return h;
  }

  // The lines to act on for one agent (AGENT-PORTAL-RESEARCH.md 3.2). Only for an agent NIEC works with (not Ended).
  function attentionOf(card, h, rows, onboarding, entry, logins) {
    if (card.status === 'Ended') return [];
    const out = [];
    const joined = joinedOf(card);
    const joinedDays = joined ? daysSince(joined) : null;
    const loginDays = h.lastLogin ? daysSince(h.lastLogin) : null;
    if (logins.length && ((loginDays !== null && loginDays >= ATTENTION.login) || (loginDays === null && (joinedDays === null || joinedDays >= ATTENTION.login)))) {
      out.push({ kind: 'login', days: loginDays, words: loginDays === null ? 'Nobody of this agent has logged in yet' : `No login for ${loginDays} days` });
    }
    const studentDays = h.newestStudent ? daysFrom(h.newestStudent) : null;
    if ((studentDays !== null && studentDays >= ATTENTION.student) || (studentDays === null && joinedDays !== null && joinedDays >= ATTENTION.student)) {
      out.push({ kind: 'student', days: studentDays, words: studentDays === null ? 'No student yet' : `No new student for ${studentDays} days` });
    }
    if (h.oldestRequestDays !== null && h.oldestRequestDays >= ATTENTION.request) {
      out.push({ kind: 'request', days: h.oldestRequestDays, words: `A request waiting on NIEC for ${h.oldestRequestDays} days${h.requests > 1 ? ` (${h.requests} open)` : ''}` });
    }
    if (onboarding.current && onboarding.waited !== null && onboarding.waited >= ATTENTION.onboarding) {
      out.push({ kind: 'onboarding', days: onboarding.waited, words: `Onboarding stuck at "${onboarding.currentLabel}" for ${onboarding.waited} days` });
    }
    // A next step of the contact log whose day has come, until a later contact is written.
    const latest = [...entry.contacts].sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
    if (latest && latest.nextDate && latest.nextDate <= today() && latest.next) {
      const late = daysFrom(latest.nextDate);
      out.push({ kind: 'nextstep', days: late, words: `Next step ${late ? `due ${late} day${late === 1 ? '' : 's'} ago` : 'due today'}: ${latest.next}` });
    }
    return out;
  }

  function intakesList() {
    const wb = getWorkbook();
    return (wb ? wb.sheets.filter((s) => !s.hidden) : []).map((s) => s.name).sort(intakeOrder);
  }
  function intakeAsked(req) {
    const intakes = intakesList();
    const asked = new URL(req.url, 'http://x').searchParams.get('intake');
    if (asked === 'all' || intakes.includes(asked)) return { intake: asked, intakes };
    const worked = portal.workedIntake();
    return { intake: worked && intakes.includes(worked.name) ? worked.name : 'all', intakes };
  }
  // Agents needing attention first (the most lines, the longest wait), then by name.
  const byAttention = (a, b) => b.attention.length - a.attention.length || Math.max(0, ...b.attention.map((x) => x.days || 0)) - Math.max(0, ...a.attention.map((x) => x.days || 0)) || a.name.localeCompare(b.name);

  // The first day of an intake's first start month ("Jan Intake 2027": 2027-01-01; April/May: 1 April; September: 1 September), from
  function health(req) {
    const { intake, intakes } = intakeAsked(req);
    const full = Teams.hasAdminRights(req.user);
    const list = agents.all().map((card) => healthOf(card, intake, full));
    // Per agent, this intake against the one before it (round 3): the students, applications and visas there, so the list says who is
    // growing and who is slowing down. Only when one intake is chosen and an earlier one exists.
    // Round 2 (11 Dec 2026): the intake before as it stood at the same point (as far from its start as today is from this intake's
    // start), not as it ended: an intake still being worked read "down" against a finished one on every agent.
    const prev = intake && intake !== 'all' ? intakes[intakes.indexOf(intake) + 1] || '' : '';
    const at = prev ? samePoint(intake, prev) : '';
    if (prev) list.forEach((h) => { const rows = rowsOf(agents.get(h.id)).filter(inIntake(prev)); const f = at ? funnelOf(rows, at) : funnelOf(rows); h.trend = { intake: prev, at, asOf: at, students: f.added, applications: applicationsAt(rows, at), visas: f.visa }; });
    list.sort((a, b) => (a.status === 'Ended') - (b.status === 'Ended') || byAttention(a, b));
    return { intake, intakes, agents: list, managers: [...new Set(list.map((a) => a.manager).filter(Boolean))].sort(), statuses: [...new Set(list.map((a) => a.status))].sort() };
  }
  function attention(req) {
    const full = Teams.hasAdminRights(req.user);
    const lines = [];
    agents.all().forEach((card) => { const h = healthOf(card, 'all', full); h.attention.forEach((x) => lines.push({ agentId: card.id, agent: card.name, manager: h.manager, ...x })); });
    const order = { request: 0, nextstep: 1, onboarding: 2, login: 3, student: 4 };
    lines.sort((a, b) => order[a.kind] - order[b.kind] || (b.days || 0) - (a.days || 0) || a.agent.localeCompare(b.agent));
    // Shown on Today to a Business Development login only (Admin's and the Manager's Today stay as approved, answer 53).
    return { lines, week: weekOf(), today: isBd(req.user) && !Teams.hasAdminRights(req.user) };
  }
  // "This week" on Business Development's Today (round 3): what the agents' students reached in the last 7 days, from saved days only
  // (decision 2): students added, applications submitted, offers, visas received. Counts only, never a student's payment, CAS or visa day.
  function weekOf() {
    const out = { students: 0, applications: 0, offers: 0, visas: 0, agents: 0 };
    const recent = (d) => { const n = d ? daysFrom(d) : null; return n !== null && n <= 6 && String(d).slice(0, 10) <= today(); };
    agents.all().filter((card) => card.status !== 'Ended').forEach((card) => {
      let any = false;
      rowsOf(card).forEach(({ row }) => {
        const c = studentCard(row);
        const apps = portal.applicationsOf(row, c);
        const hit = (k) => { out[k] += 1; any = true; };
        if (recent(addedOf(row, c))) hit('students');
        const applied = apps.filter((a) => recent(isoDate(a.applied))).length || (!apps.some((a) => a.applied) && recent(isoDate(row['APPLICATION SUBMISSION DATE'])) ? 1 : 0);
        for (let i = 0; i < applied; i += 1) hit('applications');
        const offers = apps.filter((a) => recent(isoDate(a.offer))).length || (!apps.some((a) => a.offer) && recent(isoDate(row['OFFER RECEIVED DATE'])) ? 1 : 0);
        for (let i = 0; i < offers; i += 1) hit('offers');
        if (recent(isoDate(row['VISA RECEIVED DATE']))) hit('visas');
      });
      if (any) out.agents += 1;
    });
    return out;
  }

  // An intake review (AGENT-PORTAL-RESEARCH.md 3.7): one page per agent per intake, printed from the browser.
  function reviewOf(card, all, intake) {
    const rows = all.filter((x) => intake === 'all' || x.sheet.name === intake);
    const pipeline = PIPELINE.map(([label, list]) => ({ label, count: rows.filter(({ row }) => list.includes(text(row[STATUS]))).length }));
    const reached = { students: rows.length, applied: 0, offer: 0, paid: 0, cas: 0, visa: 0 };
    let refused = 0; let withdrawn = 0;
    rows.forEach(({ row }) => {
      const s = stepsOf(row, studentCard(row));
      ['applied', 'offer', 'paid', 'cas', 'visa'].forEach((k) => { if (s[k]) reached[k] += 1; });
      if (visaRefused(row, text(row[STATUS]))) refused += 1;
      if (text(row[STATUS]) === 'Withdrawn') withdrawn += 1;
    });
    const inIntake = (x) => intake === 'all' || x.intake === intake;
    return { intake, pipeline, reached, refused, withdrawn, requests: openRequests(card, all).filter(inIntake), needs: openNeeds(card, all).filter(inIntake) };
  }

  function agentPage(req, card) {
    const { intake, intakes } = intakeAsked(req);
    const full = Teams.hasAdminRights(req.user);
    const all = rowsOf(card);
    const entry = store.get(card.id);
    const h = healthOf(card, intake, full);
    const decided = all.filter(({ row }) => text(row['VISA RECEIVED DATE']) || visaRefused(row, text(row[STATUS]))).length;
    const refusedAll = all.filter(({ row }) => visaRefused(row, text(row[STATUS]))).length;
    const withdrawnAll = all.filter(({ row }) => text(row[STATUS]) === 'Withdrawn').length;
    const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : null);
    const nc = card.niecContact || null;
    return {
      intake, intakes,
      agent: { id: card.id, name: card.name, status: card.status, city: card.city || '', about: card.about || '', contacts: (card.contacts || []).map((c) => ({ name: c.name || '', email: c.email || '', phone: c.phone || '' })), agreementStart: full ? card.agreementStart || '' : '', agreementEnd: full ? card.agreementEnd || '' : '', manager: nc ? { name: nc.name || '', phone: nc.phone || '', email: nc.email || '' } : null },
      logins: accounts.agentLogins(card.id).map((l) => ({ name: l.name, owner: l.owner, disabled: l.disabled, notSetUp: l.notSetUp, lastLoginAt: l.lastLoginAt || '' })),
      health: h,
      students: all.map(({ sheet, row }) => { const c = studentCard(row); const s = stepsOf(row, c); return { id: row._id, name: nameOf(row), intake: sheet.name, stage: text(row[STATUS]), added: addedOf(row, c), university: text(row['UNIVERSITY NAME']), applied: s.applied, offer: s.offer, paid: s.paid, cas: s.cas, visa: s.visa }; })
        .sort((a, b) => intakeOrder(a.intake, b.intake) || a.name.localeCompare(b.name)),
      onboarding: onboardingOf(card, all, entry, full),
      contacts: [...entry.contacts].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.at).localeCompare(String(a.at)))
        .map((c) => ({ id: c.id, type: c.type, date: c.date, said: c.said, next: c.next || '', nextDate: c.nextDate || '', by: c.by, at: c.at, editedAt: c.editedAt || '', editedBy: c.editedBy || '', canChange: c.byId === req.user.id || full })),
      quality: { students: all.length, withdrawn: withdrawnAll, withdrawalRate: pct(withdrawnAll, all.length), decided, refused: refusedAll, refusalRate: pct(refusedAll, decided), duplicates: duplicatesOf(all, full) },
      review: reviewOf(card, all, intake),
      contactTypes: CONTACT_TYPES, today: today(), full,
    };
  }

  // ---- round 2 of Business Development (11 Dec 2026): the funnel, the ranking, the universities, and All Students' filters ----
  // Every figure from saved data only (decision 2); no new stored data. Never a payment, CAS or visa day (counts only), never the
  // University Partner, a partner, NIEC's rate or the agent's share.
  const PAY_DAYS = Teams.INSTALLMENTS.map((n) => Teams.INSTALLMENT_DATE(n));
  const FUNNEL = [['added', 'Students added'], ['applied', 'Applied'], ['offer', 'Offer'], ['paid', 'Payment made'], ['cas', 'CAS received'], ['visa', 'Visa received']];
  // The day each step was reached ('?' when it was reached but no day is saved, '' when it was not reached).
  function daysOf(row, c) {
    const s = stepsOf(row, c);
    const apps = portal.applicationsOf(row, c);
    const first = (list) => list.map((v) => isoDate(v)).filter(Boolean).sort()[0] || '';
    return {
      added: addedOf(row, c) || '?',
      applied: s.applied ? (s.firstApplied || '?') : '',
      offer: s.offer ? (first([row['OFFER RECEIVED DATE'], ...apps.filter((a) => a.offer && !a.refused).map((a) => a.offer)]) || '?') : '',
      paid: s.paid ? (first(PAY_DAYS.map((k) => row[k])) || '?') : '',
      cas: s.cas ? (isoDate(row['CAS RECEIVED DATE']) || '?') : '',
      visa: s.visa ? (s.visaDay || '?') : '',
    };
  }
  // The first day of an intake (its season's main month), as YYYY-MM-DD; '' for a sheet named another way.
  const startOf = (name) => { const k = IntakeWindow.seasonKey(name); return k == null ? '' : `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}-01`; };
  const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  // "The same point" of the intake before: the day that stood as far from its start as today stands from this intake's start.
  function samePoint(intake, prev) {
    const a = startOf(intake); const b = startOf(prev);
    if (!a || !b) return '';
    return addDays(today(), Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY));
  }
  // The intake asked and the one before it (none for "every intake").
  function intakePair(req) {
    const { intake, intakes } = intakeAsked(req);
    const prev = intake && intake !== 'all' ? intakes[intakes.indexOf(intake) + 1] || '' : '';
    return { intake, intakes, prev, at: prev ? samePoint(intake, prev) : '' };
  }
  const inIntake = (intake) => (x) => intake === 'all' || x.sheet.name === intake;
  // One agent's funnel for the rows given: every step now, or (with `at`) only the steps whose saved day is on or before that day.
  function funnelOf(rows, at) {
    const out = { added: 0, applied: 0, offer: 0, paid: 0, cas: 0, visa: 0, withdrawn: 0, refused: 0 };
    rows.forEach(({ row }) => {
      const d = daysOf(row, studentCard(row));
      FUNNEL.forEach(([k]) => { if (d[k] && (!at || (d[k] !== '?' && d[k] <= at))) out[k] += 1; });
      if (!at && text(row[STATUS]) === 'Withdrawn') out.withdrawn += 1;
      if (!at && visaRefused(row, text(row[STATUS]))) out.refused += 1;
    });
    return out;
  }
  // Where the agent loses the most students: the step with the biggest fall from the one before it (only once 3 or more reached it).
  function leakOf(f) {
    let worst = null;
    for (let i = 1; i < FUNNEL.length; i += 1) {
      const from = f[FUNNEL[i - 1][0]]; const to = f[FUNNEL[i][0]];
      if (from < 3 || to >= from) continue;
      const lost = from - to; const share = lost / from;
      if (!worst || share > worst.share) worst = { from: FUNNEL[i - 1][1], to: FUNNEL[i][1], lost, share };
    }
    return worst ? { from: worst.from, to: worst.to, lost: worst.lost, pct: Math.round(worst.share * 100) } : null;
  }
  function funnel(req) {
    const { intake, intakes, prev, at } = intakePair(req);
    const list = agents.all().filter((card) => card.status !== 'Ended').map((card) => {
      const all = rowsOf(card);
      const now = funnelOf(all.filter(inIntake(intake)));
      const before = prev ? funnelOf(all.filter(inIntake(prev)), at) : null;
      return { id: card.id, name: card.name, status: card.status, now, before, leak: leakOf(now) };
    }).sort((a, b) => b.now.added - a.now.added || a.name.localeCompare(b.name));
    const sum = (k, pick) => list.reduce((n, a) => n + (pick(a) ? pick(a)[k] : 0), 0);
    const totals = { now: {}, before: prev ? {} : null };
    [...FUNNEL.map(([k]) => k), 'withdrawn', 'refused'].forEach((k) => { totals.now[k] = sum(k, (a) => a.now); if (prev) totals.before[k] = sum(k, (a) => a.before); });
    return { intake, intakes, prev, at, steps: FUNNEL.map(([key, label]) => ({ key, label })), agents: list, totals };
  }
  // The agents ranked (internal to NIEC): by visas received, then applications, then students, in the intake asked. Never sent to an
  // agent (an agent login is refused on every /api/bd route).
  function ranking(req) {
    const { intake, intakes, prev, at } = intakePair(req);
    const list = agents.all().filter((card) => card.status !== 'Ended').map((card) => {
      const all = rowsOf(card);
      const rows = all.filter(inIntake(intake));
      let newest = '';
      all.forEach(({ row }) => { const a = addedOf(row, studentCard(row)); if (a > newest) newest = a; });
      const quiet = newest ? daysFrom(newest) : null;
      const f = funnelOf(rows);
      let applications = 0;
      rows.forEach(({ row }) => { applications += stepsOf(row, studentCard(row)).applications; });
      const p = prev ? funnelOf(all.filter(inIntake(prev)), at) : null;
      return { id: card.id, name: card.name, status: card.status, city: card.city || '', manager: text((card.niecContact || {}).name), visas: f.visa, applications, students: rows.length, offers: f.offer, newestStudent: newest, quietDays: quiet, quiet: quiet === null || quiet > 30, before: p ? { visas: p.visa, applied: p.applied, students: p.added } : null };
    });
    list.sort((a, b) => b.visas - a.visas || b.applications - a.applications || b.students - a.students || a.name.localeCompare(b.name));
    let rank = 0; let last = null;
    list.forEach((a, i) => { const key = `${a.visas}|${a.applications}`; if (key !== last) { rank = i + 1; last = key; } a.rank = rank; });
    return { intake, intakes, prev, at, agents: list };
  }
  // The universities each agent's students go to (the university of each application with a saved day or answer, else the University
  // Name of All Students), a student counted once per university. Never the partner it goes through.
  function universities(req) {
    const { intake, intakes } = intakeAsked(req);
    const overall = new Map();
    const list = agents.all().filter((card) => card.status !== 'Ended').map((card) => {
      const per = new Map();
      rowsOf(card).filter(inIntake(intake)).forEach(({ row }) => {
        const c = studentCard(row);
        const apps = portal.applicationsOf(row, c).filter((a) => a.university);
        const names = new Map();
        apps.forEach((a) => names.set(squashName(a.university), { name: text(a.university), applied: Boolean(a.applied || a.offer), offer: Boolean(a.offer && !a.refused) }));
        const u = text(row['UNIVERSITY NAME']);
        if (u && !names.has(squashName(u))) names.set(squashName(u), { name: u, applied: false, offer: false });
        const visa = Boolean(stepsOf(row, c).visa);
        names.forEach((x, k) => {
          const e = per.get(k) || { name: x.name, students: 0, applied: 0, offers: 0, visas: 0 };
          e.students += 1; if (x.applied) e.applied += 1; if (x.offer) e.offers += 1;
          if (visa && squashName(u) === k) e.visas += 1;
          per.set(k, e);
          const o = overall.get(k) || { name: x.name, students: 0, agents: new Set() };
          o.students += 1; o.agents.add(card.id); overall.set(k, o);
        });
      });
      const unis = [...per.values()].sort((a, b) => b.students - a.students || a.name.localeCompare(b.name));
      return { id: card.id, name: card.name, status: card.status, universities: unis, students: rowsOf(card).filter(inIntake(intake)).length };
    }).sort((a, b) => b.students - a.students || a.name.localeCompare(b.name));
    const top = [...overall.values()].map((o) => ({ name: o.name, students: o.students, agents: o.agents.size })).sort((a, b) => b.students - a.students || a.name.localeCompare(b.name));
    return { intake, intakes, agents: list, overall: top };
  }
  // The applications with a saved day (or answer) on or before `at` (every one without `at`).
  function applicationsAt(rows, at) {
    let n = 0;
    rows.forEach(({ row }) => portal.applicationsOf(row, studentCard(row)).forEach((a) => {
      if (!(a.applied || a.offer)) return;
      const d = isoDate(a.applied) || isoDate(a.offer);
      if (!at || (d && d <= at)) n += 1;
    }));
    return n;
  }
  const squashName = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  // All Students for Business Development: each agent's student with its agent, and what waits on the agent (an open task NIEC gave the
  // agent, or a required Application document still empty: the agent's own "Waiting on you", agent-shared.js), so BD knows whom to chase.
  function studentsFilter() {
    const rows = {};
    const list = agents.all().map((card) => {
      const mine = rowsOf(card);
      mine.forEach(({ row }) => { rows[row._id] = { agent: card.id, tasks: 0, docs: [] }; });
      let waiting = [];
      try { waiting = waitingOn ? waitingOn(card).students : []; } catch (e) { waiting = []; }
      waiting.forEach((w) => { if (rows[w.id]) { rows[w.id].tasks = w.tasks; rows[w.id].docs = w.docs; } });
      return { id: card.id, name: card.name, status: card.status };
    }).sort((a, b) => (a.status === 'Ended') - (b.status === 'Ended') || a.name.localeCompare(b.name));
    return { agents: list, rows };
  }

  // ---- writing ----
  const record =(req, line) => activity.record(req, req.user, 'Agent business development', { app: 'Agents', changes: [line] });
  async function bodyOf(req, res) {
    try { const b = await readJSONBody(req, 16 * 1024); return b && typeof b === 'object' ? b : {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.statusCode === 413 ? 'That is too long.' : 'The request could not be read. Please try again.' }); return null; }
  }
  function cleanContact(b) {
    const type = CONTACT_TYPES.includes(b.type) ? b.type : '';
    if (!type) return { error: 'Choose what it was: a call, a visit, a meeting or a message.' };
    const date = text(b.date);
    if (!realDay(date)) return { error: 'Choose the day of the contact.' };
    if (date > today()) return { error: 'The day of the contact cannot be in the future.' };
    const said = one(b.said, LIMITS.said + 1);
    if (!said) return { error: 'Write what was said.' };
    if (said.length > LIMITS.said) return { error: `What was said is too long (at most ${LIMITS.said} characters).` };
    const next = one(b.next, LIMITS.next + 1);
    if (next.length > LIMITS.next) return { error: `The next step is too long (at most ${LIMITS.next} characters).` };
    const nextDate = text(b.nextDate);
    if (nextDate && !realDay(nextDate)) return { error: 'The day of the next step does not look right.' };
    if (nextDate && !next) return { error: 'Write the next step for that day, or clear the day.' };
    if (nextDate && nextDate < date) return { error: 'The next step cannot be before the contact.' };
    return { contact: { type, date, said: TextCase.note(said), next: next ? TextCase.note(next) : '', nextDate } };
  }

  async function handle(req, res, urlPath) {
    if (!urlPath.startsWith('/api/bd/')) return false;
    const READS = { '/api/bd/health': health, '/api/bd/attention': attention, '/api/bd/funnel': funnel, '/api/bd/ranking': ranking, '/api/bd/universities': universities, '/api/bd/students': studentsFilter };
    const known = Boolean(READS[urlPath]) || /^\/api\/bd\/agents\/[^/]+(\/.*)?$/.test(urlPath);
    if (!known) return false; // the Dashboard and Partners of agent-portal.js
    const u = req.user;
    if (!u) { sendJSON(res, 401, { error: 'Please log in.' }); return true; }
    if (!allowed(u)) { sendJSON(res, 403, { error: 'This is for Business Development.' }); return true; }
    if (READS[urlPath]) {
      if (req.method !== 'GET') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
      sendJSON(res, 200, READS[urlPath](req));
      return true;
    }
    const m = urlPath.match(/^\/api\/bd\/agents\/([^/]+)(?:\/(checks|contacts)(?:\/([^/]+)(\/delete)?)?)?$/);
    if (!m || !ID.test(m[1])) { sendJSON(res, 404, { error: 'No such agent.' }); return true; }
    const card = agents.get(m[1]);
    if (!card) { sendJSON(res, 404, { error: 'No such agent.' }); return true; }
    if (!m[2]) {
      if (req.method !== 'GET') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
      sendJSON(res, 200, agentPage(req, card));
      return true;
    }
    if (req.method !== 'POST') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
    const body = await bodyOf(req, res);
    if (!body) return true;
    const entry = store.get(card.id);
    if (m[2] === 'checks') {
      if (m[3]) { sendJSON(res, 404, { error: 'Not found' }); return true; }
      const step = STEPS.find((s) => s.key === text(body.step));
      if (!step) { sendJSON(res, 400, { error: 'No such step.' }); return true; }
      if (step.auto) { sendJSON(res, 400, { error: `"${step.label}" ticks by itself from the saved data; it is not ticked by hand.` }); return true; }
      if (typeof body.done !== 'boolean') { sendJSON(res, 400, { error: 'Say whether the step is done.' }); return true; }
      const was = entry.checks[step.key];
      if (body.done && was && was.at) { sendJSON(res, 409, { error: `"${step.label}" was already ticked by ${was.by} on ${String(was.at).slice(0, 10)}.` }); return true; }
      if (!body.done && !(was && was.at)) { sendJSON(res, 409, { error: `"${step.label}" is not ticked.` }); return true; }
      const checks = { ...entry.checks };
      if (body.done) checks[step.key] = { at: now().toISOString(), by: u.name || u.username || '', byId: u.id }; else delete checks[step.key];
      store.put(card.id, { ...entry, checks });
      record(req, `${card.name}: onboarding step "${step.label}" ${body.done ? 'ticked' : 'unticked'}`);
      sendJSON(res, 200, { ok: true });
      return true;
    }
    // The contact log.
    if (!m[3]) {
      const c = cleanContact(body);
      if (c.error) { sendJSON(res, 400, { error: c.error }); return true; }
      if (entry.contacts.length >= LIMITS.contacts) { sendJSON(res, 400, { error: `This agent's contact log is full (${LIMITS.contacts} entries).` }); return true; }
      // Review 8 (11 Dec 2026): the same entry again from the same person within a minute (Save pressed again after a lost answer) is not
      // written twice, as a payment to an agent is not (agent-sic.js).
      const twin = entry.contacts.find((x) => x.byId === u.id && x.type === c.contact.type && x.date === c.contact.date && x.said === c.contact.said && x.next === c.contact.next && x.nextDate === c.contact.nextDate && now().getTime() - Date.parse(x.at) < 60000);
      if (twin) { sendJSON(res, 409, { error: 'This entry was saved a moment ago: it is in the contact log.' }); return true; }
      const item = { id: crypto.randomBytes(6).toString('hex'), ...c.contact, by: u.name || u.username || '', byId: u.id, at: now().toISOString() };
      store.put(card.id, { ...entry, contacts: [...entry.contacts, item] });
      record(req, `${card.name}: ${item.type.toLowerCase()} on ${item.date} written in the contact log${item.nextDate ? ` (next step on ${item.nextDate})` : ''}`);
      sendJSON(res, 200, { ok: true, contact: item });
      return true;
    }
    const i = ID.test(m[3]) ? entry.contacts.findIndex((x) => x.id === m[3]) : -1;
    if (i === -1) { sendJSON(res, 404, { error: 'No such entry in the contact log.' }); return true; }
    const old = entry.contacts[i];
    // Changed and removed by whoever wrote it, Admin and the Manager (answer 61's rule for notes).
    if (old.byId !== u.id && !Teams.hasAdminRights(u)) { sendJSON(res, 403, { error: `Only ${old.by || 'its writer'}, Admin and the Manager change or remove this entry.` }); return true; }
    if (m[4]) {
      store.put(card.id, { ...entry, contacts: entry.contacts.filter((x) => x.id !== old.id) });
      record(req, `${card.name}: removed the ${old.type.toLowerCase()} of ${old.date} from the contact log (written by ${old.by})`);
      sendJSON(res, 200, { ok: true });
      return true;
    }
    const c = cleanContact(body);
    if (c.error) { sendJSON(res, 400, { error: c.error }); return true; }
    const contacts = [...entry.contacts];
    contacts[i] = { ...old, ...c.contact, editedAt: now().toISOString(), editedBy: u.name || u.username || '' };
    store.put(card.id, { ...entry, contacts });
    record(req, `${card.name}: changed the ${old.type.toLowerCase()} of ${old.date} in the contact log`);
    sendJSON(res, 200, { ok: true, contact: contacts[i] });
    return true;
  }

  return { handle, store, allowed };
}

module.exports = { createBdApi, createStore, STEPS, MANUAL, ATTENTION, CONTACT_TYPES };
