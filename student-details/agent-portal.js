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
const { progressOf, visaRefused } = require('./dashboard-stats');
const Fields = require('./card-fields');
const { readRawBody } = require('../shared/server-utils');
const AgentNames = require('../shared/agent-names');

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

// The steps of the agent's journey line (answer 80.5), in order.
const JOURNEY = [['applied', 'Applied'], ['offer', 'Offer'], ['paid', 'Payment made'], ['cas', 'CAS'], ['visa', 'Visa received']];
// The card's document types an agent uploads and sees (answer 80.4): those of the Application tab (the Profile tab has none). Never a
// payment, CAS or visa document.
const AGENT_DOC_TABS = ['application'];
// What a task for the agent is about (the kinds "Assign a task" offers the agent).
const NEED_KINDS = { documents: 'Documents', other: 'Other' };
// What one agent (all its logins together) may write in a day (the security review, 10 Dec 2026): over it the server answers 429 with
// a plain sentence. Kept in memory per server process and started again each day; enough to stop a script, never in a real day's way.
const AGENT_DAILY_LIMITS = { student: 30, request: 60, note: 200, reply: 100, upload: 100, exists: 20 };
const AGENT_LIMIT_WORDS = {
  student: 'Too many new students today from your agency. Try again tomorrow or contact NIEC.',
  request: 'Too many requests today from your agency. Try again tomorrow or contact NIEC.',
  note: 'Too many notes today from your agency. Try again tomorrow or contact NIEC.',
  reply: 'Too many replies today from your agency. Try again tomorrow or contact NIEC.',
  upload: 'Too many documents uploaded today from your agency. Try again tomorrow or contact NIEC.',
  exists: 'Too many students today that NIEC already has. Try again tomorrow or contact NIEC.',
};
// The registrations taken in an hour from one address and from everyone together (the public page).
const REGISTER_PER_IP_HOUR = 10;
const REGISTER_ALL_HOUR = 300;
// The largest registration form (answer 83): the logo (2 MB) and the certificate (5 MB) as base64, and the boxes.
const REGISTER_BODY_MAX = Math.ceil((7 * 1024 * 1024) / 3) * 4 + 64 * 1024;
// An agent card's name that matches students by name only when it is a real name (shared/agent-names.js): never "Agent" (the source of
// a student of no named agent), a branch, the head office, NIEC, or a name of fewer than 3 letters or digits.
const ownerKey = (name) => { const k = squash(String(name || '').normalize('NFKC')); return k.length >= 3 && !AgentNames.reservedAgentName(name) ? k : ''; };

function createAgentPortal({ accounts, agents, b2b, direct, applyThrough, facts, planning, activity, portal, cards, getWorkbook, mockTeam = () => null, requests, partnerProfile, studentFiles = null, agentDocs = null, now = () => new Date() }) {
  // ---- who is asking ----
  const isAgentUser = (u) => Boolean(u && u.role === 'agent');
  const cardOf = (u) => (isAgentUser(u) && u.agent ? agents.get(u.agent) : null);
  const isBd = (u) => Boolean(u) && !Teams.isReadOnly(u) && Teams.who(u).departments.includes('bd');
  // Who approves a registration and sees the requests: Admin, the Manager and Business Development (answer 76.6).
  const decides = (u) => Teams.hasAdminRights(u) || isBd(u);
  const record = (req, action, app, line) => activity.record(req, req.user, action, { app, changes: [line] });

  // ---- an agent's own students ----
  // The security review (10 Dec 2026): a student whose Agent source names no agent (agentOfRow 'Agent'), and a card with a reserved or
  // empty name, belong to no agent's login (Business Development still counts them, agentsPerformance).
  const sameAgent = (row, card) => { if (!card) return false; const k = ownerKey(card.name); return Boolean(k) && ownerKey(portal.agentOfRow(row)) === k; };
  // Today's count of what this agent wrote, by kind (AGENT_DAILY_LIMITS).
  const written = new Map(); // `${day}|${cardId}|${kind}` -> count
  const dayNow = () => now().toISOString().slice(0, 10);
  function overLimit(card, kind) {
    const day = dayNow();
    for (const k of written.keys()) if (!k.startsWith(`${day}|`)) written.delete(k);
    return (written.get(`${day}|${card.id}|${kind}`) || 0) >= AGENT_DAILY_LIMITS[kind];
  }
  const counted = (card, kind) => { const k = `${dayNow()}|${card.id}|${kind}`; written.set(k, (written.get(k) || 0) + 1); };
  const tooMuch = (res, kind) => { sendJSON(res, 429, { error: AGENT_LIMIT_WORDS[kind] }); return true; };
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
  const studentCard = (row) => (cards.has(row._id) ? cards.get(row._id) : { notes: [], tasks: [], options: [] });
  // Where the student has got to, from saved days and answers only (decision 2, answer 80.5): an application day or answer, an offer,
  // a saved payment (answer 73), the CAS Received and Visa Received days. A later saved step proves the earlier ones, never the payment.
  function stepsOf(row, c = studentCard(row)) {
    const d = progressOf(row, text(row[STATUS])).direct;
    const apps = portal.applicationsOf(row, c);
    const s = {
      applied: Boolean(d.applied || apps.some((a) => a.applied || a.offer)), offer: Boolean(d.offer || apps.some((a) => a.offer && !a.refused && !a.withdrawn)),
      paid: Boolean(d.paid), cas: Boolean(d.cas), visa: Boolean(d.visa),
    };
    if (s.visa) s.cas = true;
    if (s.cas) s.offer = true;
    if (s.offer) s.applied = true;
    return s;
  }
  // The step a student is waiting at: the first step of the journey not reached yet (the last one when every step is reached).
  const waitingAt = (steps) => (JOURNEY.find(([k]) => !steps[k]) || JOURNEY[JOURNEY.length - 1])[0];
  const briefOf = ({ sheet, row }) => {
    const c = studentCard(row);
    const apps = portal.applicationsOf(row, c);
    return {
      id: row._id, name: portal.nameOf(row), intake: sheet.name, stage: text(row[STATUS]), email: text(row.EMAIL), phone: text(row['CONTACT NUMBER']),
      university: text(row['UNIVERSITY NAME']), course: text(row['COURSE NAME']), steps: stepsOf(row, c),
      // Every university the student applied to (for the university filter of All Students) and how many applications there are.
      universities: [...new Set([text(row['UNIVERSITY NAME']), ...apps.map((a) => text(a.university))].filter(Boolean))], applications: apps.length,
    };
  };
  // ---- "What NIEC needs from you" (answer 80.1): the card tasks given to this agent ----
  const isNeed = (t, card) => Boolean(t) && t.team === portal.AGENT_TEAM && t.agent === card.id;
  // A reply written from the agent's login is signed "<person>, <agent>", so NIEC knows who answered (earlier "<person> (<agent>)").
  const signed = (u, card) => `${u.name}, ${card.name}`;
  const fromAgent = (by, card, mine) => mine.has(by) || [`, ${card.name}`, ` (${card.name})`].some((end) => String(by || '').endsWith(end));
  const needOf = ({ sheet, row }, t) => ({
    id: t.id, studentId: row._id, student: portal.nameOf(row), intake: sheet.name, stage: text(row[STATUS]), text: portal.partnerFreeWords(t.text), kind: NEED_KINDS[t.tag] || '',
    by: t.by || '', at: t.at || '', done: Boolean(t.done), doneAt: t.done ? t.doneAt || '' : '', doneBy: t.done ? t.doneBy || '' : '',
    replies: (Array.isArray(t.comments) ? t.comments : []).filter((c) => c && text(c.text) && !c.handoff && !c.schedule).map((c) => ({ by: c.by || '', at: c.at || '', text: portal.partnerFreeWords(c.text) })),
  });
  const needsOf = (card, found) => (studentCard(found.row).tasks || []).filter((t) => isNeed(t, card)).map((t) => needOf(found, t));
  // A payment request (answer 81.4) is the owner's: it is shown on Commission with NIEC's answer, never among the requests of Today, a
  // student's page or the bell, which every team member reads (the agent day review, 10 Dec 2026: a member saw the amounts there).
  const isPaymentRequest = (t) => /^Payment request from the agent /.test(String((t && t.text) || ''));
  const isRequest = (t, mine) => mine.has(t.by) && t.team !== portal.AGENT_TEAM && !isPaymentRequest(t);
  // What the agent reads of a request it made (the agent day review): its own words, not the lines written for NIEC's teams
  // ("Request from the agent ...:", "Please check the details and pass the student on ..."). The task on the card is unchanged.
  const escRe = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function agentWords(words, card) {
    const n = escRe(card.name);
    const own = (lead) => new RegExp(`^${lead} (?:${n}|[^:]*): `);
    return portal.partnerFreeWords(String(words || '')
      .replace(own('Request from the agent'), '')
      .replace(own('New student from the agent'), 'New student: ')
      .replace(' The course the agent chose: ', ' The course you chose: ')
      .replace(' Please check the details and pass the student on to the right team.', '')
      .replace(' The agent wrote: ', ' You wrote: ')).trim();
  }
  const contactFor = (card) => { const c = card.niecContact; return c && (c.name || c.phone || c.email || c.whatsapp) ? { name: c.name || '', phone: c.phone || '', email: c.email || '', whatsapp: c.whatsapp || '' } : null; };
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
    // Each application on its own line (answer 80.5): its own days and answer, and on the application the student goes with (the one
    // named on All Students, or the only one) the saved payment, CAS and visa. Never the University Partner.
    const steps = stepsOf(row, c);
    const apps = portal.applicationsOf(row, c);
    const chosen = apps.find((a) => a.onSheet) || (apps.length === 1 ? apps[0] : null);
    const refused = visaRefused(row, text(row[STATUS]));
    return {
      ...briefOf(found),
      applications: apps.map((a) => {
        const opt = a.id ? (c.options || []).find((o) => o.id === a.id) : null;
        const goes = a === chosen;
        return { university: a.university, course: a.course, intake: text(opt && opt.intake) || found.sheet.name, applied: a.applied || '', offer: a.offer || '', offerType: a.offerType || '', refused: a.refused || '', withdrawn: a.withdrawn || '',
          chosen: goes, paid: goes && steps.paid, cas: goes && steps.cas, visa: goes && steps.visa, visaRefused: goes && refused };
      }),
      needs: needsOf(card, found).reverse(),
      documents: studentFiles ? studentFiles.listFor(row._id, AGENT_DOC_TABS) : [],
      docTypes: Fields.DOCUMENT_TYPES.filter((t) => AGENT_DOC_TABS.includes(t.tab)).map((t) => ({ key: t.key, name: t.name, required: t.required })),
      mocks: (Array.isArray(mocks) ? mocks : []).map((m) => ({ mock: Number(m.mock) || 0, day: text(m.day), time: text(m.time), status: m.answer ? (m.answer.joined ? 'Held' : 'Missed') : 'Booked' })).slice(0, 8),
      notes: (c.notes || []).filter((n) => n && n.kind !== 'stage' && n.kind !== 'try' && fromAgent(n.by, card, mine)).map((n) => ({ id: n.id, text: n.text, by: n.by, at: n.at })).reverse(),
      requests: (c.tasks || []).filter((t) => isRequest(t, mine)).map((t) => ({ id: t.id, text: agentWords(t.text, card), by: t.by, at: t.at, done: Boolean(t.done), doneAt: t.done ? t.doneAt || '' : '' })).reverse(),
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

  // ---- answer 83: the bank details and registration documents ----
  // A logo or certificate sent to a page: a picture or a PDF shown in the browser (?download=1 saves it), in a box where nothing in it
  // can run, under a plain file name (the name the agent chose is only the one offered to save).
  function sendPaper(req, res, f) {
    const download = new URL(req.url, 'http://x').searchParams.get('download') === '1';
    send(res, 200, fs.readFileSync(f.path), {
      'Content-Type': f.type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': download ? "sandbox; default-src 'none'" : "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:",
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="document${f.ext}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    });
    return true;
  }
  // A registration request as a page receives it: the bank details (the account number open) and the two files for Admin and the
  // Manager; for anyone else (Business Development) neither.
  function requestOut(r, u) {
    const { files, ...rest } = r;
    if (!agentDocs || !Teams.hasAdminRights(u)) return rest;
    const bank = agentDocs.shownBank(requests.bankOf(r.id), { open: true });
    const f = {};
    Object.entries(files || {}).forEach(([k, m]) => { if (m && (k === 'logo' || k === 'certificate')) f[k] = { name: m.name || k, size: m.size || 0, type: require('./agent-docs').TYPES[m.ext] || '' }; });
    return { ...rest, ...(bank ? { bank } : {}), files: f };
  }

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
    if (mine.count >= REGISTER_PER_IP_HOUR || allHits.count >= REGISTER_ALL_HOUR) return true;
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
    // Answer 83: the logo (2 MB) and the certificate (5 MB) come with the form, as base64. A body announced larger than both together is
    // refused before anything is read; one that grows past it while being read is cut off (readRawBody).
    const tooLarge = () => sendJSON(res, 413, { error: 'The form is too large: the logo can be at most 2 MB and the certificate at most 5 MB.' });
    if (Number(req.headers['content-length']) > REGISTER_BODY_MAX) { tooLarge(); req.resume(); return true; }
    let body;
    try { body = await readJSONBody(req, REGISTER_BODY_MAX); } catch (e) { if (e.statusCode === 413) { tooLarge(); return true; } sendJSON(res, e.statusCode || 400, { error: 'The form could not be read. Please reload the page and try again.' }); return true; }
    const b = body && typeof body === 'object' ? body : {};
    // A box people never see: only a program filling in every field fills it. It is answered as if sent, and nothing is kept.
    if (text(b.homepage)) { sendJSON(res, 200, { ok: true }); return true; }
    const checked = checkForm(b);
    if (checked.error) { sendJSON(res, 400, { error: checked.error }); return true; }
    const r = checked.request;
    // Answer 83: the bank details and the two files, each checked (the files by what they are, never by their names).
    const bank = agentDocs ? agentDocs.checkBank(b.bank) : { error: 'Registrations are not taken on this server.' };
    if (bank.error) { sendJSON(res, 400, { error: bank.error }); return true; }
    const files = {};
    for (const kind of ['logo', 'certificate']) {
      const f = agentDocs.checkFile(kind, b[kind]);
      if (f.error) { sendJSON(res, 400, { error: f.error }); return true; }
      files[kind] = f;
    }
    if (AgentNames.reservedAgentName(r.company) || !ownerKey(r.company)) { sendJSON(res, 400, { error: AgentNames.AGENT_NAME_REFUSAL(r.company) }); return true; }
    if (AgentNames.reservedPersonName(r.owner)) { sendJSON(res, 400, { error: AgentNames.PERSON_REFUSAL(r.owner) }); return true; }
    const pw = typeof b.password === 'string' ? b.password : '';
    if (pw.length > 200) { sendJSON(res, 400, { error: 'The password is too long.' }); return true; }
    const problem = passwordProblem(pw, { username: r.username, company: r.company });
    if (problem) { sendJSON(res, 400, { error: problem }); return true; }
    if (pw !== (typeof b.password2 === 'string' ? b.password2 : '')) { sendJSON(res, 400, { error: 'The two passwords are not the same.' }); return true; }
    if (accounts.usernameTaken(r.username)) { sendJSON(res, 409, { error: 'That username is taken. Please choose another one.' }); return true; }
    if (requests.waitingWith(r.username, r.email, r.company)) { sendJSON(res, 409, { error: 'A registration with this company, email or username is already waiting. NIEC will contact you.' }); return true; }
    // The security review of 10 Dec 2026: a form refused after its files were written left them on the disk for ever, so a full box is
    // refused before anything is written, and the files of a request that is not kept are removed.
    if (requests.full() || !requests.roomFor(files.logo.size + files.certificate.size)) { sendJSON(res, 429, { error: 'Too many registrations are waiting. Please try again later.' }); return true; }
    const id = requests.newId();
    let meta;
    try { meta = agentDocs.saveRequestFiles(id, files); } catch (e) { sendJSON(res, 500, { error: 'The registration could not be kept. Please try again.' }); return true; }
    const out = requests.add({ ...r, bank: agentDocs.sealBank(bank.bank), files: meta }, hashPassword(pw), id);
    if (out.error) { agentDocs.removeRequestFiles(id); sendJSON(res, 429, { error: out.error }); return true; }
    (out.dropped || []).forEach((x) => agentDocs.removeRequestFiles(x));
    activity.record(req, null, 'Agent registration', { app: 'Agents', changes: [`${r.company} registered as an agent (owner ${r.owner}, username ${r.username}), with bank details, the company logo and the business registration certificate; waiting for approval`] });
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
    // The agent's card (the security review, 10 Dec 2026): only the one Admin chose in the window ("Link to ..."); no agentId makes a new
    // card. Never linked by the company's name: a registration naming an existing agent would otherwise take over its students.
    let card = /^[a-f0-9]{12}$/.test(text(body.agentId)) ? agents.get(text(body.agentId)) : null;
    if (text(body.agentId) && !card) { sendJSON(res, 404, { error: 'That agent is not on Partners > Agents.' }); return true; }
    if (card) {
      // A card that already has an owner's login gets a second owner only when Admin ticked "Add as a second owner".
      const owners = accounts.agentLogins(card.id).filter((l) => l.owner);
      if (owners.length && body.secondOwner !== true) { sendJSON(res, 409, { error: `${card.name} already has an owner's login (${owners.map((l) => l.name).join(', ')}). Tick "Add as a second owner of ${card.name}" only if ${r.owner} really is an owner of ${card.name}; else refuse this request.` }); return true; }
    } else {
      if (!ownerKey(r.company)) { sendJSON(res, 400, { error: AgentNames.AGENT_NAME_REFUSAL(r.company) }); return true; }
      const same = agents.all().find((p) => squash(p.name) === squash(r.company));
      if (same) { sendJSON(res, 409, { error: `${same.name} is already on Partners > Agents. If this registration is from ${same.name}, choose "Link to ${same.name}" in the window; if it is another company, refuse it and ask it to register with its full name.` }); return true; }
    }
    if (AgentNames.reservedPersonName(r.owner)) { sendJSON(res, 400, { error: `${AgentNames.PERSON_REFUSAL(r.owner)} Refuse this request and ask the agent to register again.` }); return true; }
    let made = false;
    if (!card) {
      const c = agents.create(r.company, req.user.name);
      if (c.error) { sendJSON(res, 400, { error: c.error }); return true; }
      const u = agents.update(c.university.id, { ...c.university, city: r.place, status: 'Active', contacts: [{ name: r.owner, email: r.email, phone: r.phone }], notes: [`Registered on ${now().toISOString().slice(0, 10)}.`, `Address: ${r.address}`, r.website ? `Website: ${r.website}` : ''].filter(Boolean).join('\n') }, req.user.name);
      card = u.university || c.university;
      made = true;
    }
    if (card.status === 'Ended') { sendJSON(res, 409, { error: `${card.name} is under Past agents (Ended): start working with it again on Partners first.` }); return true; }
    const owner = accounts.createAgentOwner({ username: r.username, name: r.owner, email: r.email, passwordHash: requests.hashOf(id), agent: card.id, secondOwner: body.secondOwner === true });
    if (owner.error) { sendJSON(res, 400, { error: owner.error }); return true; }
    // Answer 83: the bank details and a copy of the logo and the certificate become the agent's (read before decide, which drops the
    // bank details from the request).
    let papers = '';
    let keepBank = false;
    let bankKept = false;
    if (agentDocs && (r.files || requests.bankOf(id))) {
      try {
        const moved = agentDocs.fromRequest(card.id, { ...r, bank: requests.bankOf(id) }, req.user.name);
        // Bank details the agent already had are kept; the ones sent stay with the request (the security review of 10 Dec 2026).
        if (moved && moved.bankKept) { keepBank = true; bankKept = true; papers = `; its logo and business registration certificate are kept with the agent; ${card.name}'s bank details already saved are kept unchanged (the ones sent stay with this request: change the agent's with Edit if they are right)`; }
        else papers = '; its bank details, logo and business registration certificate are kept with the agent';
      } catch (e) { console.error('[agent papers]', e.message); keepBank = true; papers = '; its bank details and documents could not be moved to the agent (they stay with the request)'; }
    }
    const out = requests.decide(id, { approved: true, by: req.user.name, agentId: card.id, userId: owner.user.id, keepBank });
    record(req, 'Approved agent', 'Agents', `Approved the agent registration of ${r.company}: ${made ? 'added the agent' : 'linked to the agent'} ${card.name} on Partners > Agents and made the owner's login ${r.username} (${owner.user.name})${papers}`);
    sendJSON(res, 200, { ok: true, request: out.request, agent: { id: card.id, name: card.name }, ...(bankKept ? { bankKept: true } : {}) });
    return true;
  }

  async function refuseMany(req, res) {
    let body = {};
    try { body = (await readJSONBody(req, 16 * 1024)) || {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
    const reason = text(body.reason).slice(0, 500);
    if (!reason) { sendJSON(res, 400, { error: 'Write the reason for refusing.' }); return true; }
    const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(text).filter((x) => /^[a-f0-9]{12}$/.test(x)))].slice(0, 500);
    if (!ids.length) { sendJSON(res, 400, { error: 'Tick the requests to refuse.' }); return true; }
    let refused = 0;
    ids.forEach((id) => {
      const r = requests.get(id);
      if (!r || r.status !== 'pending') return;
      const out = requests.decide(id, { approved: false, reason, by: req.user.name });
      if (out.error) return;
      refused += 1;
      record(req, 'Refused agent', 'Agents', `Refused the agent registration of ${r.company} (${r.username}): ${reason}`);
    });
    sendJSON(res, 200, { ok: true, refused });
    return true;
  }

  // ---- the journey line of the agent's Dashboard (answer 80.5) ----
  // For each step, how many of the agent's students have reached it (saved days and answers only), and how many students waiting at
  // that step (the first step not reached yet) have something NIEC needs from the agent.
  function journeyOf(card, rows) {
    const out = JOURNEY.map(([key, label]) => ({ key, label, count: 0, waiting: 0 }));
    rows.forEach(({ row }) => {
      const c = studentCard(row);
      const steps = stepsOf(row, c);
      out.forEach((x) => { if (steps[x.key]) x.count += 1; });
      if ((c.tasks || []).some((t) => isNeed(t, card) && !t.done)) out.find((x) => x.key === waitingAt(steps)).waiting += 1;
    });
    return out;
  }

  // ---- answering what NIEC needs (answer 80.1): a reply and/or done, both shown and confirmed on the page first (answer 8) ----
  async function answerNeed(req, res, card, rowId, taskId, body) {
    const u = req.user;
    const f = ownRow(card, rowId);
    if (!f) { sendJSON(res, 404, { error: 'No such student, or the student is not yours.' }); return true; }
    const task = (studentCard(f.row).tasks || []).find((t) => t.id === taskId);
    if (!task || !isNeed(task, card)) { sendJSON(res, 404, { error: 'No such task.' }); return true; }
    if (body.confirmed !== true) { sendJSON(res, 400, { error: 'Check what will be written and confirm it first.' }); return true; }
    const words = text(body.reply).slice(0, 2000);
    const done = body.done === true;
    if (!words && !done) { sendJSON(res, 400, { error: 'Write your reply.' }); return true; }
    if (done && task.done) { sendJSON(res, 409, { error: 'This is marked as done already.' }); return true; }
    if (words && overLimit(card, 'reply')) return tooMuch(res, 'reply');
    const who = portal.nameOf(f.row) || 'a student';
    const by = signed(u, card);
    if (words) {
      const out = cards.commentTask(f.row._id, task.id, words, by);
      if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
      counted(card, 'reply');
      activity.record(req, u, 'Task comment', { app: 'Agent portal', changes: [`${u.name} (agent ${card.name}) replied on what NIEC needs for ${who}: ${words.slice(0, 120)}`] });
    }
    if (done) {
      const out = cards.setTask(f.row._id, task.id, true, by);
      if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
      activity.record(req, u, 'Task', { app: 'Agent portal', changes: [`${u.name} (agent ${card.name}) marked as done what NIEC needs for ${who}: ${String(task.text).slice(0, 120)}`] });
    }
    sendJSON(res, 200, { ok: true, student: studentFor(card, ownRow(card, rowId)) });
    return true;
  }

  // ---- the agent's documents of its own student (answer 80.4): the card's storage (student-files.js), the Application tab's types ----
  function docTypeFor(key) { const t = Fields.documentType(key); return t && t.key === key && AGENT_DOC_TABS.includes(t.tab) ? t : null; }
  function documentFile(req, res, card, rowId, key) {
    const f = ownRow(card, rowId);
    if (!f) { sendJSON(res, 404, { error: 'No such student, or the student is not yours.' }); return true; }
    const t = docTypeFor(key);
    if (!t) { sendJSON(res, 404, { error: 'No such document type.' }); return true; }
    if (!studentFiles) { sendJSON(res, 503, { error: 'Documents are not kept on this server.' }); return true; }
    const q = new URL(req.url, 'http://x').searchParams;
    const file = studentFiles.file(f.row._id, key, q.get('slot') ? Number(q.get('slot')) : 1);
    if (!file) { sendJSON(res, 404, { error: 'No file of this type yet.' }); return true; }
    const inline = q.get('open') === '1' && /^(application\/pdf|image\/(png|jpeg))$/.test(file.type);
    const ascii = file.name.replace(/[^\x20-\x7e]+/g, '').replace(/["\\]/g, '') || `document${path.extname(file.path)}`;
    send(res, 200, fs.readFileSync(file.path), {
      'Content-Type': file.type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': inline ? (file.type === 'application/pdf' ? "frame-ancestors 'self'; base-uri 'none'; form-action 'none'" : "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:") : "sandbox; default-src 'none'",
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    });
    return true;
  }
  async function documentUpload(req, res, card, rowId, key) {
    const u = req.user;
    const f = ownRow(card, rowId);
    if (!f) { sendJSON(res, 404, { error: 'No such student, or the student is not yours.' }); return true; }
    const t = docTypeFor(key);
    if (!t) { sendJSON(res, 403, { error: 'This document is not open to your account.' }); return true; }
    if (!studentFiles) { sendJSON(res, 503, { error: 'Documents are not kept on this server.' }); return true; }
    const q = new URL(req.url, 'http://x').searchParams;
    // The security review (10 Dec 2026): an agent replaces only a file one of its own logins uploaded, never NIEC's own (the old file is
    // deleted when it is replaced). The 2nd or 3rd file of the type stays open to it.
    const slot = q.get('slot') ? Number(q.get('slot')) || -1 : 0;
    const held = studentFiles.index(f.row._id)[slot > 1 ? `${key}#${slot}` : key];
    if (held && !uploadedByAgent(held.uploadedBy, card)) { sendJSON(res, 409, { error: 'NIEC has already added this document. Add it as another file or ask NIEC.' }); return true; }
    if (overLimit(card, 'upload')) return tooMuch(res, 'upload');
    let bytes;
    try { bytes = await readRawBody(req, studentFilesMax()); } catch (e) {
      sendJSON(res, e.statusCode || 400, { error: e.statusCode === 413 ? 'That file is bigger than 5 MB. Choose it again so it is made smaller first, or save it as a PDF and upload again.' : e.message });
      return true;
    }
    const who = portal.nameOf(f.row) || 'Student';
    const out = studentFiles.save(f.row._id, key, who, text(q.get('ext')).toLowerCase(), bytes, signed(u, card), slot);
    if (out.error) { sendJSON(res, out.status || 400, { error: out.error }); return true; }
    counted(card, 'upload');
    activity.record(req, u, out.replaced ? 'Replaced a document' : 'Uploaded a document', { app: 'Agent portal', changes: [`${u.name} (agent ${card.name}): ${who}: ${out.replaced ? 'replaced' : 'uploaded'} ${t.name}${out.entry.slot > 1 ? ` file ${out.entry.slot}` : ''} (${out.entry.name})`] });
    sendJSON(res, 200, { ok: true, document: out.entry, replaced: Boolean(out.replaced), documents: studentFiles.listFor(f.row._id, AGENT_DOC_TABS) });
    return true;
  }
  const studentFilesMax = () => require('./student-files').MAX_BYTES;
  // A file signed "<person>, <agent>" by one of this agent's own logins (documentUpload signs it so).
  const uploadedByAgent = (by, card) => { const end = `, ${card.name}`; const v = String(by || ''); return v.endsWith(end) && peopleOf(card).has(v.slice(0, -end.length)); };

  // ---- the answers behind the login ----
  async function handle(req, res, urlPath) {
    const u = req.user;
    // Registration requests: Admin, the Manager and Business Development.
    if (urlPath === '/api/agent-requests' || urlPath.startsWith('/api/agent-requests/')) {
      if (!decides(u)) { sendJSON(res, 403, { error: 'Agent registrations are for Admin, the Manager and Business Development.' }); return true; }
      // Each agent with its logins (names and whether each is an owner), so the Approve window shows who already logs in for it.
      // Answer 83: a request's logo or certificate, for Admin and the Manager only (never logged: only changes are).
      const rf = urlPath.match(/^\/api\/agent-requests\/([a-f0-9]{12})\/files\/(logo|certificate)$/);
      if (rf && req.method === 'GET') {
        if (!Teams.hasAdminRights(u)) { sendJSON(res, 403, { error: 'The bank details and documents of a registration are for Admin and the Manager.' }); return true; }
        const r = requests.get(rf[1]);
        const f = r && agentDocs ? agentDocs.requestFile(r, rf[2]) : null;
        if (!f) { sendJSON(res, 404, { error: 'No such file.' }); return true; }
        return sendPaper(req, res, f);
      }
      if (urlPath === '/api/agent-requests' && req.method === 'GET') { sendJSON(res, 200, { requests: requests.list().map((r) => requestOut(r, u)), agents: agents.list().map((p) => ({ id: p.id, name: p.name, status: p.status, logins: accounts.agentLogins(p.id).map((l) => ({ name: l.name, owner: l.owner, disabled: l.disabled })) })) }); return true; }
      // Refuse selected (the security review, 10 Dec 2026): several waiting requests refused at once with one reason, each in Activity.
      if (urlPath === '/api/agent-requests/refuse' && req.method === 'POST') return refuseMany(req, res);
      const m = urlPath.match(/^\/api\/agent-requests\/([a-f0-9]{12})\/(approve|refuse)$/);
      if (m && req.method === 'POST') return decide(req, res, m[1], m[2] === 'approve');
      sendJSON(res, 404, { error: 'Not found' });
      return true;
    }
    // Answer 83: the agents that have a logo (Partners > Agents shows it), and an agent's bank details and registration documents:
    // Admin and the Manager only, who see the account number open and change or add them. Every change is written in Activity (never
    // the account number); looking is not.
    if (urlPath === '/api/agent-papers/logos' || /^\/api\/agents\/[a-f0-9]{12}\/papers(\/|$)/.test(urlPath)) {
      if (!Teams.hasAdminRights(u)) { sendJSON(res, 403, { error: "An agent's bank details and documents are for Admin and the Manager." }); return true; }
      if (req.method !== 'GET' && Teams.isReadOnly(u)) { sendJSON(res, 403, { error: 'Your account is view only.' }); return true; }
      if (!agentDocs) { sendJSON(res, 503, { error: 'Not kept on this server.' }); return true; }
      if (urlPath === '/api/agent-papers/logos') { sendJSON(res, 200, { logos: req.method === 'GET' ? agentDocs.logos() : {} }); return true; }
      const pm = urlPath.match(/^\/api\/agents\/([a-f0-9]{12})\/papers(?:\/(bank|logo|certificate)(?:\/([a-f0-9]{12}))?)?$/);
      const card = pm ? agents.get(pm[1]) : null;
      if (!card) { sendJSON(res, 404, { error: 'No such agent.' }); return true; }
      if (req.method === 'GET' && !pm[2]) { sendJSON(res, 200, agentDocs.view(card.id, { open: true })); return true; }
      if (req.method === 'GET' && pm[2] !== 'bank') { const f = agentDocs.file(card.id, pm[2], pm[3] || ''); if (!f) { sendJSON(res, 404, { error: 'No such file.' }); return true; } return sendPaper(req, res, f); }
      if (req.method !== 'POST' || pm[3]) { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
      if (pm[2] === 'bank') {
        let body = {};
        try { body = (await readJSONBody(req, 4096)) || {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
        const out = agentDocs.setBank(card.id, body.bank, u.name);
        if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
        const o = out.old; const n = out.bank;
        const changed = o ? [['account holder', 'holder'], ['bank', 'bank'], ['branch', 'branch'], ['SWIFT / BIC', 'swift']].filter(([, k]) => (o[k] || '') !== (n[k] || '')).map(([w, k]) => `${w} ${o[k] || '(none)'} to ${n[k] || '(none)'}`) : [];
        if (o && o.account !== n.account) changed.push('the account number');
        record(req, 'Edited partners', 'Agents', o ? `${card.name}: bank details changed${changed.length ? `: ${changed.join('; ')}` : ' (nothing different)'}` : `${card.name}: bank details added (account holder ${n.holder}, ${n.bank}, ${n.branch}${n.swift ? `, SWIFT / BIC ${n.swift}` : ''})`);
        sendJSON(res, 200, { ok: true, ...agentDocs.view(card.id, { open: true }) });
        return true;
      }
      const max = agentDocs.KINDS[pm[2]].max;
      if (Number(req.headers['content-length']) > max) { req.resume(); sendJSON(res, 413, { error: `That file is larger than ${agentDocs.KINDS[pm[2]].limit}.` }); return true; }
      let bytes;
      try { bytes = await readRawBody(req, max); } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.statusCode === 413 ? `That file is larger than ${agentDocs.KINDS[pm[2]].limit}.` : e.message }); return true; }
      const f = agentDocs.checkBytes(pm[2], bytes, new URL(req.url, 'http://x').searchParams.get('name') || '');
      if (f.error) { sendJSON(res, 400, { error: f.error }); return true; }
      const out = agentDocs.addFile(card.id, pm[2], f, u.name);
      if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
      record(req, 'Edited partners', 'Agents', `${card.name}: uploaded a new ${pm[2] === 'logo' ? 'company logo' : 'business registration certificate'} (${f.name}); the earlier one is kept`);
      sendJSON(res, 200, { ok: true, ...agentDocs.view(card.id, { open: true }) });
      return true;
    }
    // Admin's part of an agent's card on Partners > Agents: the Commission share (Admin only sets it; the Manager reads it) and the
    // agent's logins (Admin and the Manager turn one off or on).
    const a = urlPath.match(/^\/api\/agents\/([a-f0-9]{12})\/(commission-share|logins|niec-contact)(?:\/([a-f0-9]{16}))?$/);
    if (a) {
      if (!Teams.hasAdminRights(u)) { sendJSON(res, 403, { error: 'This is for Admin and the Manager.' }); return true; }
      const card = agents.get(a[1]);
      if (!card) { sendJSON(res, 404, { error: 'No such agent.' }); return true; }
      if (a[2] === 'commission-share') {
        if (req.method === 'GET' && !a[3]) { sendJSON(res, 200, { share: card.commissionShare ?? null, at: card.commissionShareAt || '', by: card.commissionShareBy || '', canSet: Teams.isAdmin(u), logins: accounts.agentLogins(card.id), contact: card.niecContact || null, canSetContact: Teams.hasAdminRights(u) }); return true; }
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
      if (a[2] === 'niec-contact') {
        // Answer 80.2: the agent's contact at NIEC, set by Admin and the Manager (answer 35); the agent only reads it.
        if (req.method === 'GET' && !a[3]) { sendJSON(res, 200, { contact: card.niecContact || null }); return true; }
        if (req.method !== 'POST' || a[3]) { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
        let body = {};
        try { body = (await readJSONBody(req, 4096)) || {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
        const c = body.contact === null ? null : (body.contact && typeof body.contact === 'object' ? body.contact : {});
        if (c) {
          const email = text(c.email);
          if (email && !/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(email)) { sendJSON(res, 400, { error: 'The email does not look right.' }); return true; }
          for (const [k, w] of [['phone', 'phone'], ['whatsapp', 'WhatsApp number']]) { const v = text(c[k]); if (v && ((v.match(/\d/g) || []).length < 6 || /[^\d\s+()-]/.test(v))) { sendJSON(res, 400, { error: `The ${w} does not look right: use digits, for example +977 9800000001.` }); return true; } }
          if (!text(c.name) && !text(c.phone) && !email && !text(c.whatsapp)) { sendJSON(res, 400, { error: 'Write at least the name, a phone, an email or a WhatsApp number, or press Clear.' }); return true; }
        }
        const out = agents.setNiecContact(card.id, c, u.name);
        if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
        const nc = out.university.niecContact;
        record(req, 'Edited partners', 'Agents', nc ? `${card.name}: contact at NIEC set to ${[nc.name, nc.phone, nc.email, nc.whatsapp ? `WhatsApp ${nc.whatsapp}` : ''].filter(Boolean).join(', ')}` : `${card.name}: cleared the contact at NIEC`);
        sendJSON(res, 200, { ok: true, contact: nc || null });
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
    // Answer 83: "Your company" on My team, the owner's only and read only: its bank details (the account number masked but for its last
    // 4 characters) and its logo and certificate. A team member is refused; nothing here changes them (the owner asks NIEC).
    if (urlPath === '/api/agent/company' || urlPath.startsWith('/api/agent/company/')) {
      if (!owner) { sendJSON(res, 403, { error: "Your company's bank details and documents are for your agency's owner." }); return true; }
      if (req.method !== 'GET') { sendJSON(res, 405, { error: 'Your company\'s details are changed by NIEC: ask your contact at NIEC.' }); return true; }
      if (!agentDocs) { sendJSON(res, 200, { agent: card.name, bank: null, logo: null, certificate: null }); return true; }
      const cf = urlPath.match(/^\/api\/agent\/company\/(logo|certificate)$/);
      if (cf) { const f = agentDocs.file(card.id, cf[1]); if (!f) { sendJSON(res, 404, { error: 'No such file.' }); return true; } return sendPaper(req, res, f); }
      if (urlPath !== '/api/agent/company') { sendJSON(res, 404, { error: 'Not found' }); return true; }
      const v = agentDocs.view(card.id, { open: false });
      const newest = (list) => (list[0] ? { name: list[0].name, at: list[0].at, type: list[0].type } : null);
      const b = v.bank ? { holder: v.bank.holder, bank: v.bank.bank, branch: v.bank.branch, swift: v.bank.swift, account: v.bank.masked } : null;
      sendJSON(res, 200, { agent: card.name, bank: b, logo: newest(v.logos), certificate: newest(v.certificates) });
      return true;
    }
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
        const needs = []; const needsDone = [];
        rows.forEach(({ sheet, row }) => {
          const c = cards.has(row._id) ? cards.get(row._id) : null;
          ((c && c.tasks) || []).filter((t) => isNeed(t, card)).forEach((t) => {
            const item = needOf({ sheet, row }, t);
            if (!t.done) needs.push(item); else if (today - Date.parse(t.doneAt || t.at) < 14 * 86400000) needsDone.push(item);
          });
          ((c && c.tasks) || []).filter((t) => isRequest(t, mine)).forEach((t) => {
            const item = { id: t.id, studentId: row._id, student: portal.nameOf(row), intake: sheet.name, text: agentWords(t.text, card), by: t.by, at: t.at, done: Boolean(t.done), doneAt: t.done ? t.doneAt || '' : '' };
            if (!t.done) open.push(item); else if (today - Date.parse(t.doneAt || t.at) < 14 * 86400000) done.push(item);
          });
        });
        const recent = (field, days) => rows.filter(({ row }) => { const d = Date.parse(text(row[field])); return Number.isFinite(d) && today - d < days * 86400000 && d <= today + 86400000; }).map(briefOf);
        sendJSON(res, 200, { needs: needs.sort((x, y) => String(y.at).localeCompare(String(x.at))), needsDone: needsDone.sort((x, y) => String(y.doneAt).localeCompare(String(x.doneAt))), contact: contactFor(card),
          open: open.sort((x, y) => String(y.at).localeCompare(String(x.at))), done: done.sort((x, y) => String(y.doneAt).localeCompare(String(x.doneAt))), offers: recent('OFFER RECEIVED DATE', 30), visas: recent('VISA RECEIVED DATE', 60), counts: countsOf(rows) });
        return true;
      }
      if (urlPath === '/api/agent/dashboard') {
        const rows = ownRows(card);
        const intakes = intakesOf(rows);
        sendJSON(res, 200, { stageLabels: STAGE_LABELS, all: countsOf(rows), intakes: intakes.map((name) => ({ name, ...countsOf(rows.filter((x) => x.sheet.name === name)) })), journey: journeyOf(card, rows) });
        return true;
      }
      // The bell (answer 80.3): what NIEC did lately on the agent's students (a task for the agent, a reply on it, a request done) with
      // its time, and where each student is now. The page keeps, in the browser, when it last looked and where each student was then,
      // and counts what is new; nothing about it is stored here.
      if (urlPath === '/api/agent/news') {
        const rows = ownRows(card);
        const mine = peopleOf(card);
        const since = now().getTime() - 30 * 86400000;
        const events = [];
        const add = (e) => { const t = Date.parse(e.at); if (Number.isFinite(t) && t >= since) events.push(e); };
        rows.forEach((found) => {
          const { row } = found;
          const c = studentCard(row);
          const who = portal.nameOf(row);
          (c.tasks || []).forEach((t) => {
            if (isNeed(t, card)) {
              add({ kind: 'need', id: `n:${t.id}`, studentId: row._id, student: who, at: t.at || '', text: `NIEC needs from you: ${portal.partnerFreeWords(t.text).slice(0, 200)}` });
              (t.comments || []).filter((x) => x && text(x.text) && !x.handoff && !x.schedule && !fromAgent(x.by, card, mine)).forEach((x) => add({ kind: 'reply', id: `r:${x.id}`, studentId: row._id, student: who, at: x.at || '', text: `${x.by || 'NIEC'} replied: ${portal.partnerFreeWords(x.text).slice(0, 200)}` }));
              if (t.done && t.doneBy && !fromAgent(t.doneBy, card, mine)) add({ kind: 'closed', id: `c:${t.id}`, studentId: row._id, student: who, at: t.doneAt || '', text: `NIEC closed: ${portal.partnerFreeWords(t.text).slice(0, 160)}` });
            } else if (isRequest(t, mine) && t.done && t.doneAt) add({ kind: 'answer', id: `a:${t.id}`, studentId: row._id, student: who, at: t.doneAt, text: `NIEC has done your request: ${agentWords(t.text, card).slice(0, 200)}` });
          });
        });
        events.sort((x, y) => String(y.at).localeCompare(String(x.at)));
        sendJSON(res, 200, { now: now().toISOString(), events: events.slice(0, 200), students: rows.map((f) => ({ id: f.row._id, name: portal.nameOf(f.row), stage: text(f.row[STATUS]), steps: stepsOf(f.row) })) });
        return true;
      }
      const dg = urlPath.match(/^\/api\/agent\/students\/([\w-]{1,64})\/documents\/([a-z0-9-]{2,48})$/);
      if (dg) return documentFile(req, res, card, dg[1], dg[2]);
      if (urlPath === '/api/agent/booking') {
        let links = [];
        try { const mt = mockTeam(); links = mt && mt.openLinks ? mt.openLinks() : []; } catch (e) { links = []; }
        const rows = ownRows(card).filter(({ row }) => !['Withdrawn', 'Visa Rejected', 'Visa Issued'].includes(text(row[STATUS])));
        sendJSON(res, 200, { links, students: rows.map(briefOf).map((x) => ({ id: x.id, name: x.name, email: x.email, phone: x.phone, stage: x.stage, intake: x.intake })) });
        return true;
      }
      if (urlPath === '/api/agent/commission') {
        if (!owner) { sendJSON(res, 403, { error: "The commission is for the agent's owner." }); return true; }
        // Answer 76.8 (the owner, 10 Dec 2026): only the agent's own rates, never its commission share (with both, NIEC's rate could be
        // worked out). `set` says only whether Admin has set a share yet.
        const share = typeof card.commissionShare === 'number' ? card.commissionShare : null;
        sendJSON(res, 200, { set: share !== null, intakes: share === null ? [] : commissionFor(share), agreements: agreementsOf(card) });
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
    const dp = urlPath.match(/^\/api\/agent\/students\/([\w-]{1,64})\/documents\/([a-z0-9-]{2,48})$/);
    if (dp) return documentUpload(req, res, card, dp[1], dp[2]);
    let body = {};
    try { body = (await readJSONBody(req, 32 * 1024)) || {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
    const nd = urlPath.match(/^\/api\/agent\/students\/([\w-]{1,64})\/needs\/([a-f0-9]{12})$/);
    if (nd) return answerNeed(req, res, card, nd[1], nd[2], body);
    if (urlPath === '/api/agent/students') {
      // The daily limits (the security review): new students, and "NIEC already has this student" answers (each answer tells whether NIEC
      // knows an email or phone, so it is counted too).
      if (overLimit(card, 'exists')) return tooMuch(res, 'exists');
      if (body.check !== true && overLimit(card, 'student')) return tooMuch(res, 'student');
      const out = portal.addAgentStudent(req, card.name, body);
      if (out.status === 409 && out.json && out.json.exists) { counted(card, 'exists'); const json = { ...out.json }; delete json.exists; sendJSON(res, 409, json); return true; }
      if (out.status !== 200 || out.json.check) { sendJSON(res, out.status, out.json); return true; }
      counted(card, 'student');
      const field = (col) => (body.fields && typeof body.fields[col] === 'string' ? text(body.fields[col]) : '').replace(/\s+/g, ' ').slice(0, 300);
      const name = [field('FIRST NAME'), field('LAST NAME')].filter(Boolean).join(' ');
      // The course the agent chose in Add student's steps (answer 80), named in the task to NIEC with the intake it was chosen for.
      const intake = text(body.intake).replace(/[^\w /-]+/g, '').slice(0, 40);
      const uni = field('UNIVERSITY NAME');
      const course = uni ? field('COURSE NAME') : '';
      const wanted = uni ? ` The course the agent chose: ${course ? `${course} at ` : ''}${uni}${intake ? `, ${intake} intake` : ''}.` : '';
      activity.record(req, u, 'Added student', { app: 'Agent portal', changes: [`${u.name} (agent ${card.name}) added ${name} to ${out.json.intake}${uni ? ` (${[uni, course].filter(Boolean).join(', ')})` : ''}`] });
      portal.agentTask(req, out.json.id, `New student from the agent ${card.name}: ${name}.${wanted} Please check the details and pass the student on to the right team.${text(body.note) ? ` The agent wrote: ${text(body.note).slice(0, 600)}` : ''}`);
      sendJSON(res, 200, { ok: true, id: out.json.id });
      return true;
    }
    const p = urlPath.match(/^\/api\/agent\/students\/([\w-]{1,64})\/(request|notes)$/);
    if (p) {
      const f = ownRow(card, p[1]);
      if (!f) { sendJSON(res, 404, { error: 'No such student, or the student is not yours.' }); return true; }
      const words = text(body.text).slice(0, 2000);
      if (!words) { sendJSON(res, 400, { error: p[2] === 'request' ? 'Write what you need.' : 'Write the note.' }); return true; }
      if (overLimit(card, p[2] === 'request' ? 'request' : 'note')) return tooMuch(res, p[2] === 'request' ? 'request' : 'note');
      if (p[2] === 'request') {
        const out = portal.agentTask(req, f.row._id, `Request from the agent ${card.name}: ${words}`);
        if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
        counted(card, 'request');
      } else {
        // Signed "<person>, <agent>" as a reply is (the security review): an agent's note never reads as written by NIEC's staff.
        const out = cards.addNote(f.row._id, { text: words, kind: 'note' }, signed(u, card));
        if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
        counted(card, 'note');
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

module.exports = { createAgentPortal, STAGE_GROUPS, ownerKey };
