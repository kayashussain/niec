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
const { checkForm, properRequest } = require('./agent-requests');
const { cleanStructures, intakeKey } = require('./commission-structure');
const { samePartner } = require('./partner-names');
const UniNames = require('./uni-names');
const IntakeWindow = require('./intake-window');
const TextCase = require('../shared/text-case'); // answer 86 (master's)
const { progressOf } = require('./dashboard-stats');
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

// The card's document types an agent uploads and sees (answer 80.4): those of the Application tab (the Profile tab has none). Never a
// payment, CAS or visa document.
const AGENT_DOC_TABS = ['application'];
// What one agent (all its logins together) may write in a day (the security review, 10 Dec 2026): over it the server answers 429 with
// a plain sentence. Kept in memory per server process and started again each day; enough to stop a script, never in a real day's way.
const AGENT_DAILY_LIMITS = { student: 30, request: 60, note: 200, reply: 100, upload: 100, exists: 20, shortlist: 150 };
const AGENT_LIMIT_WORDS = {
  student: 'Too many new students today from your agency. Try again tomorrow or contact NIEC.',
  request: 'Too many requests today from your agency. Try again tomorrow or contact NIEC.',
  note: 'Too many notes today from your agency. Try again tomorrow or contact NIEC.',
  reply: 'Too many replies today from your agency. Try again tomorrow or contact NIEC.',
  upload: 'Too many documents uploaded today from your agency. Try again tomorrow or contact NIEC.',
  exists: 'Too many students today that NIEC already has. Try again tomorrow or contact NIEC.',
  shortlist: 'Too many courses shortlisted today from your agency. Try again tomorrow or contact NIEC.',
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
  // ---- the tasks between NIEC and the agent (answer 84: tasks, as between NIEC's own teams; agent-shared.js draws them) ----
  const isNeed = (t, card) => Boolean(t) && t.team === portal.AGENT_TEAM && t.agent === card.id;
  // A reply written from the agent's login is signed "<person>, <agent>", so NIEC knows who answered (earlier "<person> (<agent>)").
  const signed = (u, card) => `${u.name}, ${card.name}`;
  const fromAgent = (by, card, mine) => mine.has(by) || [`, ${card.name}`, ` (${card.name})`].some((end) => String(by || '').endsWith(end));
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
      .replace(/(\s)The agent wrote: /, '$1You wrote: ')).trim();
  }
  const contactFor = (card) => { const c = card.niecContact; return c && (c.name || c.phone || c.email || c.whatsapp) ? { name: c.name || '', phone: c.phone || '', email: c.email || '', whatsapp: c.whatsapp || '' } : null; };
  const intakeOrder = (a, b) => (IntakeWindow.seasonKey(b) ?? -1) - (IntakeWindow.seasonKey(a) ?? -1);
  // How many students at each stage, and how many with a saved payment and a saved Visa Received Date (decision 2, answer 73): Business
  // Development's Dashboard of the agents.
  function countsOf(rows) {
    const c = Object.fromEntries(STAGE_GROUPS.map(([k]) => [k, 0]));
    let paid = 0; let visas = 0;
    rows.forEach(({ row }) => { const stage = text(row[STATUS]); c[groupOf(stage)] += 1; const d = progressOf(row, stage).direct; if (d.paid) paid += 1; if (d.visa) visas += 1; });
    return { total: rows.length, stages: c, paid, visas };
  }
  const STAGE_LABELS = STAGE_GROUPS.map(([key, label]) => ({ key, label }));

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
          else if (r.kind === 'amount' && typeof r.value === 'number') shown = `${r.currency === 'GBP' || !r.currency ? '£' : r.currency + ' '}${round2((r.value * share) / 100).toLocaleString('en-GB', { maximumFractionDigits: 2 })} per student`; // "£1,200", as Your earnings writes money (round 2)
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
  function requestOut(r0, u, counts = null) {
    // Round 18: a waiting request says how many students already name its company as their agent, so the Approve window asks first.
    const r = r0 && r0.status === 'pending' ? { ...r0, named: namedStudents(r0.company, counts || namedCounts()) } : r0;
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
    // Answer 96.2: the company's legal name, the owner, the city and the address in proper capitals; a company already on Partners keeps
    // its spelling there.
    const checked = checkForm(b, { known: knownPartners() });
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
    // Round 18: a company holding NIEC's own name ("NIEC Kathmandu") would sign its notes and tasks as NIEC ("Ram, NIEC Kathmandu").
    if (AgentNames.niecLikeName(r.company)) { sendJSON(res, 400, { error: AgentNames.NIEC_NAME_REFUSAL(r.company) }); return true; }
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
        // No agreement (its dates included) for Business Development (round 2, 11 Dec 2026): agreements stay with Admin and the Manager.
        return { id: p.id, name: p.name, status: p.status, city: p.city || '', about: p.about || '', contacts: p.contacts || [], endedAt: p.endedAt || '',
          logins: accounts.agentLogins(p.id).map((l) => ({ name: l.name, owner: l.owner, disabled: l.disabled })), total: f.total, stages: f.stages, paid: f.paid, visas: f.visas };
      }).sort((a, b) => a.name.localeCompare(b.name)),
      stageLabels: STAGE_LABELS,
    };
  }

  // ---- approving and refusing a registration ----
  // Round 18: how many students already name a company as their agent (by the key an agent's students are matched with, ownerKey) while
  // no agent card has that name; they would be the agent's once a card of that name is made.
  function namedCounts() {
    const cardKeys = new Set(agents.all().map((p) => ownerKey(p.name)).filter(Boolean));
    const out = new Map();
    for (const { row } of portal.rowIndex().values()) {
      if (!row || !row._id || !(text(row['FIRST NAME']) || text(row['LAST NAME']))) continue;
      const k = ownerKey(portal.agentOfRow(row));
      if (k && !cardKeys.has(k)) out.set(k, (out.get(k) || 0) + 1);
    }
    return out;
  }
  const namedStudents = (company, counts = namedCounts()) => counts.get(ownerKey(company)) || 0;
  // The partners' names whose spelling a registering company takes (answer 86: a known name keeps its list's spelling).
  const knownPartners = () => [...agents.all(), ...b2b.all()].map((p) => p && p.name).filter((n) => typeof n === 'string' && /[A-Z]/.test(n));
  async function decide(req, res, id, approve) {
    let body = {};
    try { body = (await readJSONBody(req, 8 * 1024)) || {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
    // Answer 96.2: a request sent before the capitals were built is written properly here, so the agent, its city, its notes and the
    // owner's login name made from it are in proper capitals too (the request's username and email are never changed).
    const kept = requests.get(id);
    const r = kept ? properRequest(kept, knownPartners()) : kept;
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
      // Answer 101.1 (11 Dec 2026): only Admin and the Manager add a second owner (it gets the agent's owner login and its commission
      // rates); Business Development approves ordinary registrations only and is refused the link to an agent that has an owner.
      if ((owners.length || body.secondOwner === true) && !Teams.hasAdminRights(req.user)) { sendJSON(res, 403, { error: `Only Admin and the Manager add a second owner to an agent.${owners.length ? ` ${card.name} already has an owner's login (${owners.map((l) => l.name).join(', ')}).` : ''} Ask Admin or the Manager to decide this request, or refuse it.` }); return true; }
      if (owners.length && body.secondOwner !== true) { sendJSON(res, 409, { error: `${card.name} already has an owner's login (${owners.map((l) => l.name).join(', ')}). Tick "Add as a second owner of ${card.name}" only if ${r.owner} really is an owner of ${card.name}; else refuse this request.` }); return true; }
    } else {
      if (!ownerKey(r.company)) { sendJSON(res, 400, { error: AgentNames.AGENT_NAME_REFUSAL(r.company) }); return true; }
      if (AgentNames.niecLikeName(r.company)) { sendJSON(res, 400, { error: `${AgentNames.NIEC_NAME_REFUSAL(r.company)} Refuse this request and ask the agent to register with its own name.` }); return true; }
      const same = agents.all().find((p) => squash(p.name) === squash(r.company));
      if (same) { sendJSON(res, 409, { error: `${same.name} is already on Partners > Agents. If this registration is from ${same.name}, choose "Link to ${same.name}" in the window; if it is another company, refuse it and ask it to register with its full name.` }); return true; }
      // Round 18 (11 Dec 2026): students already in the portal that name this company as their agent (in the Receiving Partner or the
      // Agent source's "Where exactly", with no agent card yet) become the new agent's on Approve: a self-registration with that name
      // would otherwise get them without Admin being told. Approve then needs Admin's explicit yes (`takeStudents`), as a second owner does.
      const named = namedStudents(r.company);
      if (named && body.takeStudents !== true) { sendJSON(res, 409, { error: `${named} student${named === 1 ? '' : 's'} in the portal already name${named === 1 ? 's' : ''} ${r.company} as ${named === 1 ? 'its' : 'their'} agent. Approving gives ${r.company}'s logins ${named === 1 ? 'this student' : 'these students'}. Approve only if this registration really is from that agent; else refuse it.`, named }); return true; }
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
        const moved = agentDocs.fromRequest(card.id, { ...r, bank: agentDocs.properBank(requests.bankOf(id)) }, req.user.name);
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

  // ---- the agent's documents of its own student (answer 80.4): the card's storage (student-files.js), the Application tab's types ----
  function docTypeFor(key) { const t = Fields.documentType(key); return t && t.key === key && AGENT_DOC_TABS.includes(t.tab) ? t : null; }
  function documentFile(req, res, card, rowId, key) {
    const f = ownRow(card, rowId);
    if (!f) { sendJSON(res, 404, { error: 'This student is not in your list.' }); return true; }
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
    if (!f) { sendJSON(res, 404, { error: 'This student is not in your list.' }); return true; }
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
    // Review 8 (11 Dec 2026): checked again once the file has arrived. An upload takes seconds; a file NIEC added meanwhile to the same
    // place was replaced (and deleted) by the agent's, and a student moved away from the agent meanwhile still took the agent's file.
    const fresh = agents.get(card.id);
    if (!fresh || fresh.status === 'Ended') { sendJSON(res, 403, { error: 'Your company is not set up yet. Please contact your account manager at NIEC.' }); return true; }
    if (!ownRow(fresh, rowId)) { sendJSON(res, 404, { error: 'This student is not in your list.' }); return true; }
    const heldNow = studentFiles.index(f.row._id)[slot > 1 ? `${key}#${slot}` : key];
    if (heldNow && !uploadedByAgent(heldNow.uploadedBy, card)) { sendJSON(res, 409, { error: 'NIEC has just added this document. Add it as another file or ask NIEC.' }); return true; }
    // Round 15 (answer 85 for an agent): the same file as one kept under another of the student's documents the agent sees is not saved
    // until the agent says so (&confirm=1), as for NIEC's teams: a warning, never a block. Only the Application tab's documents are
    // compared, so the answer never tells the agent of a Payment, CAS or Visa document (answer 94.3).
    const same = studentFiles.sameAs(f.row._id, key, bytes, AGENT_DOC_TABS);
    if (same && q.get('confirm') !== '1') { sendJSON(res, 409, { error: `This is the same file as the ${same.type} (${same.name}).`, warning: 'same-file', other: same.type, otherName: same.name }); return true; }
    const who = portal.nameOf(f.row) || 'Student';
    // Review 7's `at` (round 15): the upload time of the file the agent's card showed in that place ("none": empty), so a file another
    // login of the agency changed meanwhile is never replaced by mistake (409); not sent (an older page): as before.
    const out = studentFiles.save(f.row._id, key, who, text(q.get('ext')).toLowerCase(), bytes, signed(u, card), slot, q.get('at') || null);
    if (out.error) { sendJSON(res, out.status || 400, { error: out.error }); return true; }
    counted(card, 'upload');
    activity.record(req, u, out.replaced ? 'Replaced a document' : 'Uploaded a document', { app: 'Agent portal', changes: [`${u.name} (agent ${card.name}): ${who}: ${out.replaced ? 'replaced' : 'uploaded'} ${t.name}${out.entry.slot > 1 ? ` file ${out.entry.slot}` : ''} (${out.entry.name})${same ? `; uploaded although it matched ${same.type} (${same.name})` : ''}`] });
    sendJSON(res, 200, { ok: true, document: out.entry, replaced: Boolean(out.replaced), documents: agentDocList(f.row._id, card) });
    return true;
  }
  const studentFilesMax = () => require('./student-files').MAX_BYTES;
  // A file signed "<person>, <agent>" by one of this agent's own logins (documentUpload signs it so).
  const uploadedByAgent = (by, card) => { const end = `, ${card.name}`; const v = String(by || ''); return v.endsWith(end) && peopleOf(card).has(v.slice(0, -end.length)); };
  // The student's documents as the agent's card reads them (round 2, the upload receipt): each says whether one of the agent's own logins
  // sent it (fromYou), so the card says "Received by NIEC on ..., sent by ..." or "Added by NIEC on ...".
  const agentDocList = (rowId, card) => (studentFiles ? studentFiles.listFor(rowId, AGENT_DOC_TABS) : []).map((d) => ({ ...d, fromYou: uploadedByAgent(d.uploadedBy, card) }));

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
      if (urlPath === '/api/agent-requests' && req.method === 'GET') { const counts = namedCounts(); sendJSON(res, 200, { requests: requests.list().map((r) => requestOut(r, u, counts)), agents: agents.list().map((p) => ({ id: p.id, name: p.name, status: p.status, logins: accounts.agentLogins(p.id).map((l) => ({ name: l.name, owner: l.owner, disabled: l.disabled })) })), secondOwner: Teams.hasAdminRights(u) }); return true; } // answer 101.1: who may add a second owner
      // Round 13 (11 Dec 2026): how many registrations wait, for the line on Today and the Agents tab (no bank details, no files).
      if (urlPath === '/api/agent-requests/waiting' && req.method === 'GET') {
        const waiting = requests.list().filter((r) => r.status === 'pending').sort((a, b) => String(a.at).localeCompare(String(b.at)));
        sendJSON(res, 200, { waiting: waiting.length, companies: waiting.slice(0, 3).map((r) => r.company), oldest: waiting.length ? waiting[0].at : '' });
        return true;
      }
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
        // Answers 80.2 and 84: the agent's account manager at NIEC, set by Admin and the Manager (answer 35); the agent only reads it.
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
        record(req, 'Edited partners', 'Agents', nc ? `${card.name}: account manager set to ${[nc.name, nc.phone, nc.email, nc.whatsapp ? `WhatsApp ${nc.whatsapp}` : ''].filter(Boolean).join(', ')}` : `${card.name}: cleared the account manager`);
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
    if (!card || card.status === 'Ended') { sendJSON(res, 403, { error: 'Your company is not set up yet. Please contact your account manager at NIEC.' }); return true; }
    const owner = u.agentOwner === true;
    if (urlPath === '/api/agent/team' || urlPath.startsWith('/api/agent/team/')) return accounts.handleAgentTeam(req, res, urlPath);
    // Answer 83: "Your company" on My team, the owner's only and read only: its bank details (the account number masked but for its last
    // 4 characters) and its logo and certificate. A team member is refused; nothing here changes them (the owner asks NIEC).
    if (urlPath === '/api/agent/company' || urlPath.startsWith('/api/agent/company/')) {
      if (!owner) { sendJSON(res, 403, { error: "Your company's bank details and documents are for your agency's owner." }); return true; }
      if (req.method !== 'GET') { sendJSON(res, 405, { error: 'Your company\'s details are changed by NIEC: ask your account manager.' }); return true; }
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
      if (urlPath === '/api/agent/booking') {
        let links = [];
        try { const mt = mockTeam(); links = mt && mt.openLinks ? mt.openLinks() : []; } catch (e) { links = []; }
        const rows = ownRows(card).filter(({ row }) => !['Withdrawn', 'Visa Rejected', 'Visa Issued'].includes(text(row[STATUS])));
        sendJSON(res, 200, { links, students: rows.map(({ sheet, row }) => ({ id: row._id, name: portal.nameOf(row), email: text(row.EMAIL), phone: text(row['CONTACT NUMBER']), stage: text(row[STATUS]), intake: sheet.name })) });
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
    let body = {};
    try { body = (await readJSONBody(req, 32 * 1024)) || {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
    if (urlPath === '/api/agent/students') {
      // The daily limits (the security review): new students, and "NIEC already has this student" answers (each answer tells whether NIEC
      // knows an email or phone, so it is counted too).
      if (overLimit(card, 'exists')) return tooMuch(res, 'exists');
      if (body.check !== true && overLimit(card, 'student')) return tooMuch(res, 'student');
      const out = portal.addAgentStudent(req, card.name, body, { isOwn: (row) => sameAgent(row, card) });
      if (out.status === 409 && out.json && out.json.exists) { counted(card, 'exists'); const json = { ...out.json }; delete json.exists; sendJSON(res, 409, json); return true; }
      if (out.status !== 200 || out.json.check) { sendJSON(res, out.status, out.json); return true; }
      counted(card, 'student');
      const field = (col) => (body.fields && typeof body.fields[col] === 'string' ? text(body.fields[col]) : '').replace(/\s+/g, ' ').slice(0, 300);
      // Answer 86 (master's): the name as the save wrote it (proper capitals), and the agent's words as a team's note.
      const name = [TextCase.forColumn('FIRST NAME', field('FIRST NAME')), TextCase.forColumn('LAST NAME', field('LAST NAME'))].filter(Boolean).join(' ');
      activity.record(req, u, 'Added student', { app: 'Agent portal', changes: [`${u.name} (agent ${card.name}) added ${name} to ${out.json.intake}`] });
      portal.agentTask(req, out.json.id, `New student from the agent ${card.name}: ${name}. Please check the details and pass the student on to the right team.${text(body.note) ? ` The agent wrote: ${TextCase.note(text(body.note).slice(0, 600))}` : ''}`);
      sendJSON(res, 200, { ok: true, id: out.json.id });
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
    // An empty search (Assign a task on Today opens with one) lists the agent's own students, as a branch's does (answer 84).
    if (words.length === 1) return [];
    return ownRows(card).filter(({ row }) => !words || squash(portal.nameOf(row)).includes(words) || squash(row.EMAIL).includes(words) || squash(row['CONTACT NUMBER']).includes(words))
      .slice(0, 12).map(({ sheet, row }) => ({ id: row._id, name: portal.nameOf(row), intake: sheet.name, stage: text(row[STATUS]) }));
  }
  const openRequests = () => requests.pending().length;

  // The portal's own pages read an agent's own students through the team rules (answer 84): the login's own agent, working, and its
  // students by the same name rule as everywhere here (sameAgent).
  Teams.setAgentLogin((user, row) => { const card = cardOf(user); return Boolean(card && card.status !== 'Ended') && sameAgent(row, card); });

  return {
    handle, handlePublic, search, openRequests, isAgentUser, commissionFor, ownRows,
    // For agent-shared.js (the shared pages' answers for an agent's login).
    cardOf, ownRow, peopleOf, signed, fromAgent, isNeed, isRequest, agentWords, contactFor, overLimit, counted, tooMuch: (res, kind) => tooMuch(res, kind), documentFile, documentUpload, agentDocList,
  };
}

module.exports = { createAgentPortal, STAGE_GROUPS, ownerKey };
