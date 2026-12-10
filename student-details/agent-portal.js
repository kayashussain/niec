// Agents and Business Development (the owner, 10 Dec 2026, CLAUDE.md answer 76).
//
//   Registration (76.1)   an agent company registers itself on the public page /agent-register; the registration waits as a request
//                         (agent-requests.js) until Admin, the Manager or Business Development approves it (the agent's card on
//                         Partners > Agents is made or linked, and the owner's login made) or refuses it with a reason. Nothing logs
//                         in before approval; every step is written in Activity.
//   An agent's login      its own pages only (/agent, server.js agentGate): Today, Dashboard, All Students (its own students only, Add
//                         student, Request), Booking, Commission and My team (the owner's). Any other student answers 404, and nothing
//                         of the University Partner, Partners, NIEC's rates, payment amounts or other teams' notes is ever sent.
//   Its students (76.2)   a student added from the agent's login is saved by the server with the Student Source "Agent" and the agent's
//                         name (portal-api.js addAgentStudent); the agent never sees or changes a source.
//   Requests (76.6)       a new student or a Request is a task to Business Development, which passes it on.
//   Commission (76.5)     the owner sees, per university, its share (set by Admin only on its card) of NIEC's rate of the current
//                         intakes, never NIEC's rate, the partner or the head office's part.
//   Business Development  /api/bd/*: the agents' performance (its Dashboard) and a reduced Partners view, stripped here on the server.

const fs = require('fs');
const path = require('path');
const Teams = require('../shared/teams');
const { sendJSON, send, readJSONBody, clientIp } = require('../shared/server-utils');
const { hashPassword, passwordProblem } = require('../shared/accounts');
const { checkForm } = require('./agent-requests');
const { cleanStructures, intakeKey } = require('./commission-structure');
const { samePartner } = require('./partner-names');
const UniNames = require('./uni-names');
const IntakeWindow = require('./intake-window');
const { progressOf } = require('./dashboard-stats');

const text = (v) => (v == null ? '' : String(v)).trim();
const squash = (v) => text(v).toLowerCase().replace(/[^a-z0-9]+/g, '');
const STATUS = Teams.STATUS;
const ROW = /^[\w-]{1,64}$/;
// The stages an agent's Dashboard counts students by (answer 76: Application, Mock, Payment, CAS, Visa), in order.
const STAGE_GROUPS = [
  ['inquiry', 'Inquiry', ['Inquiry', 'Defer', 'Hold']],
  ['application', 'Application', ['Application Stage']],
  ['mock', 'Mock', ['Mock Stage', 'PCI Failed']],
  ['payment', 'Payment', ['Payment Stage']],
  ['cas', 'CAS', ['CAS Stage', 'CAS Issued']],
  ['visaLodge', 'Visa lodged', ['Visa Lodge']],
  ['visa', 'Visa issued', ['Visa Issued']],
  ['ended', 'Withdrawn or refused', ['Withdrawn', 'Visa Rejected']],
];
const groupOf = (stage) => { const g = STAGE_GROUPS.find(([, , list]) => list.includes(stage)); return g ? g[0] : 'inquiry'; };
const round2 = (n) => Math.round(n * 100) / 100;
const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ''));

function createAgentPortal({ accounts, agents, b2b, direct, applyThrough, facts, planning, activity, portal, cards, getWorkbook, mockTeam = () => null, requests, partnerProfile, now = () => new Date() }) {
  // ---- who is asking ----
  const isAgentUser = (u) => Boolean(u && u.role === 'agent');
  const cardOf = (u) => (isAgentUser(u) && u.agent ? agents.get(u.agent) : null);
  const isBd = (u) => Boolean(u) && !Teams.isReadOnly(u) && Teams.who(u).departments.includes('bd');
  // Who approves a registration and sees the requests: Admin, the Manager and Business Development (answer 76.6).
  const decides = (u) => Teams.hasAdminRights(u) || isBd(u);
  const record = (req, action, app, line) => activity.record(req, req.user, action, { app, changes: [line] });

  // ---- an agent's own students ----
  const sameAgent = (row, card) => Boolean(card) && squash(portal.agentOfRow(row)) === squash(card.name);
  function ownRows(card) {
    const out = [];
    for (const { sheet, row } of portal.rowIndex().values()) {
      if (!row || !row._id || !(text(row['FIRST NAME']) || text(row['LAST NAME']))) continue;
      if (sameAgent(row, card)) out.push({ sheet, row });
    }
    return out;
  }
  const ownRow = (card, id) => { const f = ROW.test(String(id || '')) ? portal.rowIndex().get(id) : null; return f && sameAgent(f.row, card) ? f : null; };
  // The names of the agent's own people (its logins): only their notes and tasks are shown to the agent.
  const peopleOf = (card) => new Set(accounts.agentLogins(card.id).map((p) => p.name));
  const stepsOf = (row) => { const r = progressOf(row, text(row[STATUS])).reached; return { applied: Boolean(r.applied), offer: Boolean(r.offer), paid: Boolean(r.paid), cas: Boolean(r.cas), visa: Boolean(r.visa) }; };
  const briefOf = ({ sheet, row }) => ({
    id: row._id, name: portal.nameOf(row), intake: sheet.name, stage: text(row[STATUS]), email: text(row.EMAIL), phone: text(row['CONTACT NUMBER']),
    university: text(row['UNIVERSITY NAME']), course: text(row['COURSE NAME']), steps: stepsOf(row),
  });
  const intakeOrder = (a, b) => (IntakeWindow.seasonKey(b) ?? -1) - (IntakeWindow.seasonKey(a) ?? -1);
  function intakesOf(rows) { return [...new Set(rows.map((x) => x.sheet.name))].sort(intakeOrder); }
  function countsOf(rows) {
    const c = Object.fromEntries(STAGE_GROUPS.map(([k]) => [k, 0]));
    let paid = 0; let visas = 0;
    rows.forEach(({ row }) => { c[groupOf(text(row[STATUS]))] += 1; const s = stepsOf(row); if (s.paid) paid += 1; if (s.visa) visas += 1; });
    return { total: rows.length, stages: c, paid, visas };
  }
  const STAGE_LABELS = STAGE_GROUPS.map(([key, label]) => ({ key, label }));

  // What an agent sees of one of its students: never the University Partner, the source, a payment amount, a date of payment, CAS or
  // visa, or another team's notes; only that the step happened (as the Follow-up Team's list, answer 38).
  function studentFor(card, found) {
    const { row } = found;
    const c = cards.has(row._id) ? cards.get(row._id) : { notes: [], tasks: [], options: [] };
    const mine = peopleOf(card);
    let mocks = [];
    try { const mt = mockTeam(); mocks = mt && mt.forRow ? mt.forRow(row._id) : []; } catch (e) { mocks = []; }
    return {
      ...briefOf(found),
      applications: portal.applicationsOf(row, c).map((a) => ({ university: a.university, course: a.course, applied: a.applied || '', offer: a.offer || '', offerType: a.offerType || '', refused: a.refused || '', withdrawn: a.withdrawn || '' })),
      mocks: (Array.isArray(mocks) ? mocks : []).map((m) => ({ mock: Number(m.mock) || 0, day: text(m.day), time: text(m.time), status: m.answer ? (m.answer.joined ? 'Held' : 'Missed') : 'Booked' })).slice(0, 8),
      notes: (c.notes || []).filter((n) => n && n.kind !== 'stage' && n.kind !== 'try' && mine.has(n.by)).map((n) => ({ id: n.id, text: n.text, by: n.by, at: n.at })).reverse(),
      requests: (c.tasks || []).filter((t) => mine.has(t.by)).map((t) => ({ id: t.id, text: t.text, by: t.by, at: t.at, done: Boolean(t.done), doneAt: t.done ? t.doneAt || '' : '' })).reverse(),
    };
  }

  // ---- the commission (answer 76.5) ----
  // NIEC's rate of each university for the intakes being worked now and later, from the commission structures on Partners (answer 72),
  // preferring the partner the university goes through on Apply through (answer 70); with no route known, the lowest rate offered (the
  // safe choice: the agent is never promised more than NIEC gets). Only the agent's figure leaves this function.
  function commissionFor(share) {
    const wb = getWorkbook();
    const worked = portal.workedIntake();
    const from = worked ? intakeKey(worked.name) : '';
    const sources = [
      ...b2b.all().map((p) => ({ name: p.name, direct: false, list: cleanStructures(p.commissionStructures) })),
      ...direct.all().map((u) => ({ name: u.name, direct: true, list: cleanStructures(u.commissionStructures) })),
    ].filter((s) => s.list.length);
    const keys = new Set();
    sources.forEach((s) => s.list.forEach((e) => { const k = intakeKey(e.intake); if (/^\d{4}-\d{2}$/.test(k) && (!from || k >= from)) keys.add(k); }));
    const unis = (() => { try { return facts.list().map((x) => ({ id: x.id, name: x.name, aliases: x.aliases || [] })); } catch (e) { return []; } })();
    const out = [];
    [...keys].sort().slice(0, 4).forEach((k) => {
      const byUni = new Map();
      let label = '';
      sources.forEach((s) => s.list.filter((e) => intakeKey(e.intake) === k).forEach((e) => {
        label = label || e.intake;
        e.rows.forEach((r) => {
          const uni = text(r.university) || (s.direct ? s.name : '');
          if (!uni) return;
          const page = UniNames.find(unis, uni);
          const key = page ? `id:${page.id}` : `n:${UniNames.key(uni)}`;
          const e2 = byUni.get(key) || { university: page ? page.name : uni, offers: [] };
          e2.offers.push({ partner: s.name, direct: s.direct, row: r });
          byUni.set(key, e2);
        });
      }));
      const universities = [];
      byUni.forEach((u) => {
        const route = applyThrough ? applyThrough.find(u.university) : null;
        let offers = route && route.partner ? u.offers.filter((o) => samePartner(o.partner, route.partner) || (o.direct && route.direct && UniNames.same(o.partner, u.university))) : [];
        const partners = [...new Set(u.offers.map((o) => squash(o.partner)))];
        if (!offers.length) offers = partners.length === 1 ? u.offers : lowestOf(u.offers);
        const rates = [];
        offers.forEach((o) => {
          const r = o.row;
          const level = text(r.level) || 'Every level';
          let shown;
          if (r.kind === 'percent' && typeof r.value === 'number') shown = `${fmt(round2((r.value * share) / 100))}% of the tuition fee`;
          else if (r.kind === 'amount' && typeof r.value === 'number') shown = `${r.currency === 'GBP' || !r.currency ? '£' : r.currency + ' '}${fmt(round2((r.value * share) / 100))} per student`;
          else shown = 'Depends on the number of students: ask NIEC';
          if (!rates.some((x) => x.level === level && x.rate === shown)) rates.push({ level, rate: shown });
        });
        if (rates.length) universities.push({ university: u.university, rates: rates.slice(0, 6) });
      });
      universities.sort((a, b) => a.university.localeCompare(b.university));
      if (universities.length) out.push({ intake: label || k, universities });
    });
    void wb;
    return out;
  }
  // Of several partners' rates for one university, the lowest percent (or amount) per level; one that cannot be compared (tiers) is
  // kept only when nothing else is there.
  function lowestOf(offers) {
    const byLevel = new Map();
    offers.forEach((o) => { const l = squash(o.row.level) || 'all'; if (!byLevel.has(l)) byLevel.set(l, []); byLevel.get(l).push(o); });
    const out = [];
    byLevel.forEach((list) => {
      const num = list.filter((o) => typeof o.row.value === 'number' && (o.row.kind === 'percent' || o.row.kind === 'amount'));
      if (!num.length) { out.push(list[0]); return; }
      const kind = num.some((o) => o.row.kind === 'percent') ? 'percent' : 'amount';
      out.push(num.filter((o) => o.row.kind === kind).sort((a, b) => a.row.value - b.row.value)[0]);
    });
    return out;
  }
  // The agreement files Admin uploaded on the agent's card (owner only): every file but a commission list.
  const agreementsOf = (card) => (card.agreements || []).filter((a) => a.kind !== 'commission').map((a) => ({ id: a.id, name: a.name, uploadedAt: a.uploadedAt || '', validFrom: a.validFrom || '' }));

  // ---- the registration page (public) ----
  const hits = new Map(); // ip -> { since, count }
  let allHits = { since: 0, count: 0 };
  const HOUR = 3600 * 1000;
  function tooMany(ip) {
    const t = now().getTime();
    if (t - allHits.since > HOUR) allHits = { since: t, count: 0 };
    const h = hits.get(ip);
    if (h && t - h.since > HOUR) hits.delete(ip);
    const mine = hits.get(ip) || { since: t, count: 0 };
    if (mine.count >= 10 || allHits.count >= 60) return true;
    mine.count += 1; allHits.count += 1; hits.set(ip, mine);
    if (hits.size > 5000) hits.clear();
    return false;
  }
  async function handlePublic(req, res, urlPath, serveStatic) {
    if (req.method === 'GET' && (urlPath === '/agent-register' || urlPath === '/agent-register/')) { req.url = '/agent-register.html'; serveStatic(req, res); return true; }
    if (req.method === 'GET' && ['/agent-register.js', '/agent-register.css'].includes(urlPath)) { serveStatic(req, res); return true; }
    if (urlPath !== '/api/agent-register') return false;
    if (req.method !== 'POST') { send(res, 405, 'Method not allowed'); return true; }
    if (tooMany(clientIp(req) || 'unknown')) { sendJSON(res, 429, { error: 'Too many tries. Please wait an hour and try again.' }); return true; }
    let body;
    try { body = await readJSONBody(req, 16 * 1024); } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.statusCode === 413 ? 'The form is too large.' : 'The form could not be read. Please reload the page and try again.' }); return true; }
    const b = body && typeof body === 'object' ? body : {};
    // A box people never see: only a program filling in every field fills it. It is answered as if sent, and nothing is kept.
    if (text(b.homepage)) { sendJSON(res, 200, { ok: true }); return true; }
    const checked = checkForm(b);
    if (checked.error) { sendJSON(res, 400, { error: checked.error }); return true; }
    const r = checked.request;
    const pw = typeof b.password === 'string' ? b.password : '';
    if (pw.length > 200) { sendJSON(res, 400, { error: 'The password is too long.' }); return true; }
    const problem = passwordProblem(pw, { username: r.username, company: r.company });
    if (problem) { sendJSON(res, 400, { error: problem }); return true; }
    if (pw !== (typeof b.password2 === 'string' ? b.password2 : '')) { sendJSON(res, 400, { error: 'The two passwords are not the same.' }); return true; }
    if (accounts.usernameTaken(r.username)) { sendJSON(res, 409, { error: 'That username is taken. Please choose another one.' }); return true; }
    if (requests.waitingWith(r.username, r.email, r.company)) { sendJSON(res, 409, { error: 'A registration with this company, email or username is already waiting. NIEC will contact you.' }); return true; }
    const out = requests.add(r, hashPassword(pw));
    if (out.error) { sendJSON(res, 429, { error: out.error }); return true; }
    activity.record(req, null, 'Agent registration', { app: 'Agents', changes: [`${r.company} registered as an agent (owner ${r.owner}, username ${r.username}); waiting for approval`] });
    sendJSON(res, 200, { ok: true });
    return true;
  }

  // ---- Business Development's own answers ----
  function agentsPerformance(intake) {
    const wb = getWorkbook();
    const cardsList = agents.list();
    const per = new Map();
    const add = (name, row, sheet) => {
      const key = squash(name);
      const e = per.get(key) || { name, rows: [] };
      e.rows.push({ row, sheet });
      per.set(key, e);
    };
    (wb ? wb.sheets : []).forEach((sheet) => {
      if (intake && intake !== 'all' && sheet.name !== intake) return;
      sheet.rows.forEach((row) => { if (!row || !row._id || !(text(row['FIRST NAME']) || text(row['LAST NAME']))) return; const a = portal.agentOfRow(row); if (a) add(a, row, sheet); });
    });
    cardsList.forEach((c) => { if (!per.has(squash(c.name))) per.set(squash(c.name), { name: c.name, rows: [] }); });
    const status = new Map(cardsList.map((c) => [squash(c.name), c]));
    const list = [...per.values()].map((e) => {
      const c = status.get(squash(e.name));
      return { name: e.name, id: c ? c.id : '', status: c ? c.status : 'Not on Agents', ...countsOf(e.rows) };
    }).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    const totals = countsOf([...per.values()].flatMap((e) => e.rows));
    return { agents: list, totals, count: cardsList.filter((c) => c.status !== 'Ended').length };
  }
  function bdPartners() {
    const perf = agentsPerformance('all');
    const perfOf = new Map(perf.agents.map((a) => [squash(a.name), a]));
    const profileOf = (kind, card) => { try { const p = partnerProfile.profile(kind, card); return { logo: p.logo || '', website: p.website || '' }; } catch (e) { return { logo: '', website: '' }; } };
    return {
      // Partner Universities: the name, the status and the campuses, nothing else (no agreements, commission, visas or logins).
      direct: direct.list().map((u) => ({ id: u.id, name: u.name, status: u.status, campuses: (u.campuses || []).slice(0, 20) })),
      // B2B partners: the name, the status, the website and About.
      b2b: b2b.all().map((p) => ({ id: p.id, name: p.name, status: p.status, about: p.about || '', ...profileOf('b2b', p) })).sort((a, b) => a.name.localeCompare(b.name)),
      // Agents: every detail but the commission, the agreement files and the notes, with each agent's students and performance.
      agents: agents.all().map((p) => {
        const f = perfOf.get(squash(p.name)) || { total: 0, stages: {}, paid: 0, visas: 0 };
        return { id: p.id, name: p.name, status: p.status, city: p.city || '', about: p.about || '', contacts: p.contacts || [], agreementStart: p.agreementStart || '', agreementEnd: p.agreementEnd || '', endedAt: p.endedAt || '',
          logins: accounts.agentLogins(p.id).map((l) => ({ name: l.name, owner: l.owner, disabled: l.disabled })), total: f.total, stages: f.stages, paid: f.paid, visas: f.visas };
      }).sort((a, b) => a.name.localeCompare(b.name)),
      stageLabels: STAGE_LABELS,
    };
  }

  // ---- approving and refusing a registration ----
  async function decide(req, res, id, approve) {
    let body = {};
    try { body = (await readJSONBody(req, 8 * 1024)) || {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
    const r = requests.get(id);
    if (!r) { sendJSON(res, 404, { error: 'No such request.' }); return true; }
    if (r.status !== 'pending') { sendJSON(res, 409, { error: 'This request was already decided.' }); return true; }
    if (!approve) {
      const reason = text(body.reason).slice(0, 500);
      if (!reason) { sendJSON(res, 400, { error: 'Write the reason for refusing.' }); return true; }
      const out = requests.decide(id, { approved: false, reason, by: req.user.name });
      if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
      record(req, 'Refused agent', 'Agents', `Refused the agent registration of ${r.company} (${r.username}): ${reason}`);
      sendJSON(res, 200, { ok: true, request: out.request });
      return true;
    }
    if (accounts.usernameTaken(r.username)) { sendJSON(res, 409, { error: `The username "${r.username}" was taken meanwhile. Refuse this request and ask the agent to register again with another username.` }); return true; }
    // The agent's card: the one chosen (an agent already on Partners > Agents), else the one with the company's name, else a new one.
    let card = /^[a-f0-9]{12}$/.test(text(body.agentId)) ? agents.get(text(body.agentId)) : null;
    if (text(body.agentId) && !card) { sendJSON(res, 404, { error: 'That agent is not on Partners > Agents.' }); return true; }
    if (!card) card = agents.all().find((p) => squash(p.name) === squash(r.company)) || null;
    let made = false;
    if (!card) {
      const c = agents.create(r.company, req.user.name);
      if (c.error) { sendJSON(res, 400, { error: c.error }); return true; }
      const u = agents.update(c.university.id, { ...c.university, city: r.place, status: 'Active', contacts: [{ name: r.owner, email: r.email, phone: r.phone }], notes: [`Registered on ${now().toISOString().slice(0, 10)}.`, `Address: ${r.address}`, r.website ? `Website: ${r.website}` : ''].filter(Boolean).join('\n') }, req.user.name);
      card = u.university || c.university;
      made = true;
    }
    if (card.status === 'Ended') { sendJSON(res, 409, { error: `${card.name} is under Past agents (Ended): start working with it again on Partners first.` }); return true; }
    const owner = accounts.createAgentOwner({ username: r.username, name: r.owner, email: r.email, passwordHash: requests.hashOf(id), agent: card.id });
    if (owner.error) { sendJSON(res, 400, { error: owner.error }); return true; }
    const out = requests.decide(id, { approved: true, by: req.user.name, agentId: card.id, userId: owner.user.id });
    record(req, 'Approved agent', 'Agents', `Approved the agent registration of ${r.company}: ${made ? 'added the agent' : 'linked to the agent'} ${card.name} on Partners > Agents and made the owner's login ${r.username} (${owner.user.name})`);
    sendJSON(res, 200, { ok: true, request: out.request, agent: { id: card.id, name: card.name } });
    return true;
  }

  // ---- the answers behind the login ----
  async function handle(req, res, urlPath) {
    const u = req.user;
    // Registration requests: Admin, the Manager and Business Development.
    if (urlPath === '/api/agent-requests' || urlPath.startsWith('/api/agent-requests/')) {
      if (!decides(u)) { sendJSON(res, 403, { error: 'Agent registrations are for Admin, the Manager and Business Development.' }); return true; }
      if (urlPath === '/api/agent-requests' && req.method === 'GET') { sendJSON(res, 200, { requests: requests.list(), agents: agents.list().map((p) => ({ id: p.id, name: p.name, status: p.status })) }); return true; }
      const m = urlPath.match(/^\/api\/agent-requests\/([a-f0-9]{12})\/(approve|refuse)$/);
      if (m && req.method === 'POST') return decide(req, res, m[1], m[2] === 'approve');
      sendJSON(res, 404, { error: 'Not found' });
      return true;
    }
    // Admin's part of an agent's card on Partners > Agents: the Commission share (Admin only sets it; the Manager reads it) and the
    // agent's logins (Admin and the Manager turn one off or on).
    const a = urlPath.match(/^\/api\/agents\/([a-f0-9]{12})\/(commission-share|logins)(?:\/([a-f0-9]{16}))?$/);
    if (a) {
      if (!Teams.hasAdminRights(u)) { sendJSON(res, 403, { error: 'This is for Admin and the Manager.' }); return true; }
      const card = agents.get(a[1]);
      if (!card) { sendJSON(res, 404, { error: 'No such agent.' }); return true; }
      if (a[2] === 'commission-share') {
        if (req.method === 'GET' && !a[3]) { sendJSON(res, 200, { share: card.commissionShare ?? null, at: card.commissionShareAt || '', by: card.commissionShareBy || '', canSet: Teams.isAdmin(u), logins: accounts.agentLogins(card.id) }); return true; }
        if (req.method !== 'POST' || a[3]) { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
        if (!Teams.isAdmin(u)) { sendJSON(res, 403, { error: 'Only Admin sets the commission share.' }); return true; }
        let body = {};
        try { body = (await readJSONBody(req, 2048)) || {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
        const raw = body.share === null || body.share === '' ? null : Number(String(body.share).replace(/%/g, '').trim());
        if (raw !== null && !Number.isFinite(raw)) { sendJSON(res, 400, { error: 'Write the share as a percent, for example 80.' }); return true; }
        const out = agents.setCommissionShare(card.id, raw, u.name);
        if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
        record(req, 'Edited partners', 'Agents', raw === null ? `${card.name}: cleared the commission share` : `${card.name}: commission share ${fmt(raw)}% to the agent, ${fmt(round2(100 - raw))}% to the head office${card.commissionShare != null ? ` (was ${fmt(card.commissionShare)}%)` : ''}`);
        sendJSON(res, 200, { ok: true, share: out.university.commissionShare ?? null });
        return true;
      }
      if (req.method === 'GET' && !a[3]) { sendJSON(res, 200, { logins: accounts.agentLogins(card.id) }); return true; }
      sendJSON(res, 405, { error: 'Method not allowed' });
      return true;
    }
    // Business Development's Dashboard and Partners (Admin and the Manager may look too).
    if (urlPath.startsWith('/api/bd/')) {
      if (!(Teams.hasAdminRights(u) || isBd(u))) { sendJSON(res, 403, { error: 'This is for Business Development.' }); return true; }
      if (req.method !== 'GET') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
      if (urlPath === '/api/bd/dashboard') {
        const wb = getWorkbook();
        const intakes = (wb ? wb.sheets.filter((s) => !s.hidden) : []).map((s) => s.name).sort(intakeOrder);
        const worked = portal.workedIntake();
        const asked = new URL(req.url, 'http://x').searchParams.get('intake');
        const intake = asked === 'all' || intakes.includes(asked) ? asked : (worked ? worked.name : 'all');
        sendJSON(res, 200, { intake, intakes, stageLabels: STAGE_LABELS, ...agentsPerformance(intake) });
        return true;
      }
      if (urlPath === '/api/bd/partners') { sendJSON(res, 200, bdPartners()); return true; }
      sendJSON(res, 404, { error: 'Not found' });
      return true;
    }
    if (!urlPath.startsWith('/api/agent/')) return false;
    // ---- the agent's own login ----
    if (!isAgentUser(u)) { sendJSON(res, 403, { error: "This is for an agent's own login." }); return true; }
    const card = cardOf(u);
    if (!card || card.status === 'Ended') { sendJSON(res, 403, { error: 'Your agent is not set up. Please contact NIEC.' }); return true; }
    const owner = u.agentOwner === true;
    if (urlPath === '/api/agent/team' || urlPath.startsWith('/api/agent/team/')) return accounts.handleAgentTeam(req, res, urlPath);
    if (req.method === 'GET') {
      if (urlPath === '/api/agent/me') { sendJSON(res, 200, { name: u.name, owner, agent: { name: card.name, status: card.status } }); return true; }
      if (urlPath === '/api/agent/students') {
        const rows = ownRows(card);
        sendJSON(res, 200, { students: rows.map(briefOf).sort((x, y) => intakeOrder(x.intake, y.intake) || x.name.localeCompare(y.name)), intakes: intakesOf(rows), current: (portal.currentIntake() || {}).name || '' });
        return true;
      }
      const s = urlPath.match(/^\/api\/agent\/students\/([\w-]{1,64})$/);
      if (s) { const f = ownRow(card, s[1]); if (!f) { sendJSON(res, 404, { error: 'No such student, or the student is not yours.' }); return true; } sendJSON(res, 200, { student: studentFor(card, f) }); return true; }
      if (urlPath === '/api/agent/today') {
        const rows = ownRows(card);
        const mine = peopleOf(card);
        const open = []; const done = [];
        const today = now().getTime();
        rows.forEach(({ sheet, row }) => {
          const c = cards.has(row._id) ? cards.get(row._id) : null;
          ((c && c.tasks) || []).filter((t) => mine.has(t.by)).forEach((t) => {
            const item = { id: t.id, studentId: row._id, student: portal.nameOf(row), intake: sheet.name, text: t.text, by: t.by, at: t.at, done: Boolean(t.done), doneAt: t.done ? t.doneAt || '' : '' };
            if (!t.done) open.push(item); else if (today - Date.parse(t.doneAt || t.at) < 14 * 86400000) done.push(item);
          });
        });
        const recent = (field, days) => rows.filter(({ row }) => { const d = Date.parse(text(row[field])); return Number.isFinite(d) && today - d < days * 86400000 && d <= today + 86400000; }).map(briefOf);
        sendJSON(res, 200, { open: open.sort((x, y) => String(y.at).localeCompare(String(x.at))), done: done.sort((x, y) => String(y.doneAt).localeCompare(String(x.doneAt))), offers: recent('OFFER RECEIVED DATE', 30), visas: recent('VISA RECEIVED DATE', 60), counts: countsOf(rows) });
        return true;
      }
      if (urlPath === '/api/agent/dashboard') {
        const rows = ownRows(card);
        const intakes = intakesOf(rows);
        sendJSON(res, 200, { stageLabels: STAGE_LABELS, all: countsOf(rows), intakes: intakes.map((name) => ({ name, ...countsOf(rows.filter((x) => x.sheet.name === name)) })) });
        return true;
      }
      if (urlPath === '/api/agent/booking') {
        let links = [];
        try { const mt = mockTeam(); links = mt && mt.openLinks ? mt.openLinks() : []; } catch (e) { links = []; }
        const rows = ownRows(card).filter(({ row }) => !['Withdrawn', 'Visa Rejected', 'Visa Issued'].includes(text(row[STATUS])));
        sendJSON(res, 200, { links, students: rows.map(briefOf).map((x) => ({ id: x.id, name: x.name, email: x.email, phone: x.phone, stage: x.stage, intake: x.intake })) });
        return true;
      }
      if (urlPath === '/api/agent/commission') {
        if (!owner) { sendJSON(res, 403, { error: "The commission is for the agent's owner." }); return true; }
        const share = typeof card.commissionShare === 'number' ? card.commissionShare : null;
        sendJSON(res, 200, { share, intakes: share === null ? [] : commissionFor(share), agreements: agreementsOf(card) });
        return true;
      }
      const g = urlPath.match(/^\/api\/agent\/agreements\/([a-f0-9]{12})$/);
      if (g) {
        if (!owner) { sendJSON(res, 403, { error: "The agreement is for the agent's owner." }); return true; }
        if (!agreementsOf(card).some((x) => x.id === g[1])) { sendJSON(res, 404, { error: 'No such file.' }); return true; }
        const file = agents.agreementFile(card.id, g[1]);
        if (!file) { sendJSON(res, 404, { error: 'No such file.' }); return true; }
        record(req, 'Downloaded', 'Agent portal', `${u.name} (${card.name}) downloaded the agreement ${file.name}`);
        send(res, 200, fs.readFileSync(file.path), {
          'Content-Type': file.type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'",
          'Content-Disposition': `attachment; filename="agreement${path.extname(file.path)}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        });
        return true;
      }
      sendJSON(res, 404, { error: 'Not found' });
      return true;
    }
    if (req.method !== 'POST') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
    let body = {};
    try { body = (await readJSONBody(req, 32 * 1024)) || {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
    if (urlPath === '/api/agent/students') {
      const out = portal.addAgentStudent(req, card.name, body);
      if (out.status !== 200) { sendJSON(res, out.status, out.json); return true; }
      const name = [text(body.fields && body.fields['FIRST NAME']), text(body.fields && body.fields['LAST NAME'])].filter(Boolean).join(' ');
      activity.record(req, u, 'Added student', { app: 'Agent portal', changes: [`${u.name} (agent ${card.name}) added ${name} to ${out.json.intake}`] });
      portal.agentTask(req, out.json.id, `New student from the agent ${card.name}: ${name}. Please check the details and pass the student on to the right team.${text(body.note) ? ` The agent wrote: ${text(body.note).slice(0, 600)}` : ''}`);
      sendJSON(res, 200, { ok: true, id: out.json.id });
      return true;
    }
    const p = urlPath.match(/^\/api\/agent\/students\/([\w-]{1,64})\/(request|notes)$/);
    if (p) {
      const f = ownRow(card, p[1]);
      if (!f) { sendJSON(res, 404, { error: 'No such student, or the student is not yours.' }); return true; }
      const words = text(body.text).slice(0, 2000);
      if (!words) { sendJSON(res, 400, { error: p[2] === 'request' ? 'Write what you need.' : 'Write the note.' }); return true; }
      if (p[2] === 'request') {
        const out = portal.agentTask(req, f.row._id, `Request from the agent ${card.name}: ${words}`);
        if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
      } else {
        const out = cards.addNote(f.row._id, { text: words, kind: 'note' }, u.name);
        if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
        activity.record(req, u, 'Edited student card', { app: 'Agent portal', changes: [`${portal.nameOf(f.row) || 'a student'}: added a note`] });
      }
      sendJSON(res, 200, { ok: true, student: studentFor(card, ownRow(card, p[1])) });
      return true;
    }
    sendJSON(res, 404, { error: 'Not found' });
    return true;
  }

  // The quick search of the menu (Ctrl K) for an agent: its own students only, opened on its own card.
  function search(user, q) {
    const card = cardOf(user);
    if (!card) return [];
    const words = squash(q);
    if (words.length < 2) return [];
    return ownRows(card).filter(({ row }) => squash(portal.nameOf(row)).includes(words) || squash(row.EMAIL).includes(words) || squash(row['CONTACT NUMBER']).includes(words))
      .slice(0, 12).map(({ sheet, row }) => ({ id: row._id, name: portal.nameOf(row), intake: sheet.name, stage: text(row[STATUS]) }));
  }
  const openRequests = () => requests.pending().length;

  return { handle, handlePublic, search, openRequests, isAgentUser, commissionFor, ownRows };
}

module.exports = { createAgentPortal, STAGE_GROUPS };
