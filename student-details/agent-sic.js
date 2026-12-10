// The agent portal after Study Info Centre's (the owner, 10 Dec 2026, CLAUDE.md answer 81: "make it as per what looks best as per the
// B2B partners portal"). Kept apart from agent-portal.js so the two are changed separately; it reads the agent's own students through
// agentPortal.ownRows and never sends a University Partner, NIEC's commission, the partner, the commission share or another agent.
//
//   Applications and outcomes   GET /api/agent/applications: each student's outcome (Active, Visa received, Visa refused, Withdrawn)
//                               from saved data only (decision 2), and one row per application for All Students' Applications view.
//   Your earnings (owner only)  GET /api/agent/earnings: the agent's students with a saved Visa Received Date (answer 9), the agent's
//                               rate, the amount NIEC entered (when entered), the payments made, the payment requests and the balance
//                               per currency. POST /api/agent/payment-requests (an invoice PDF as the body, up to 5 MB, optional).
//   Payments to the agent       /api/agents/:id/payments...: Admin and the Manager enter the amount earned per student and the payments
//                               made, and answer a request (Waiting, Paid or Refused, with a note). Every change is written in Activity.
//   The sign-up link            /api/agent/signup-link (owner switches it; members see and copy it), /api/agents/:id/signup-link (Admin
//                               and the Manager), and the public page /apply/<token>: a student who signs up becomes the agent's own
//                               student at Inquiry, exactly as the agent's own Add student makes one, with a task to Admin.
//
// Stored on the agent's card in agents.json (approved by the owner, 10 Dec 2026): agentPayments { earned, paid, requests } and
// signupLink { token, on, at, by, recent }. Invoices are kept in the data folder under agent-invoices/<agent id>/<request id>.pdf.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Teams = require('../shared/teams');
const { sendJSON, send, readJSONBody, readRawBody, clientIp } = require('../shared/server-utils');
const { writeFileAtomic } = require('../shared/server-utils');
const { looksLike } = require('./direct');
const { intakeKey } = require('./commission-structure');
const UniNames = require('./uni-names');
const Levels = require('./levels');
const { progressOf } = require('./dashboard-stats');

const text = (v) => (v == null ? '' : String(v)).trim();
const STATUS = Teams.STATUS || 'APPLICATION STATUS';
const ROW = /^[\w-]{1,64}$/;
const ID = /^[a-f0-9]{12}$/;
const TOKEN = /^[a-f0-9]{24}$/;
const CURRENCIES = ['GBP', 'NPR'];
const REQUEST_STATUSES = ['Waiting', 'Paid', 'Refused'];
const INVOICE_MAX = 5 * 1024 * 1024;
const LIMITS = { earned: 2000, paid: 2000, requests: 500, waiting: 20, recent: 400 };
const DAY = 86400000;
const TWIN_MS = 60000; // the same payment or request again within a minute is a double press, not a second one
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const dated = (row, col) => isDay(text(row && row[col]).slice(0, 10));
const newId = () => crypto.randomBytes(6).toString('hex');
const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max) : '');
const round2 = (n) => Math.round(n * 100) / 100;
// An amount in rupees or pounds: above 0, at most 2 decimals, below a hundred million ("1400o" is refused, as on Incentive).
function amountOf(v) {
  const s = String(v ?? '').replace(/,/g, '').trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n < 1e8 ? n : null;
}

// The outcome of an agent's student, from saved data only (decision 2): Withdrawn is the stage; Visa refused is a saved Visa Refused
// Date or the stage Visa Rejected or PCI Failed; Visa received is a saved Visa Received Date. Active is every student neither
// withdrawn nor refused (a student with the visa is active too, and also under Visa received).
function outcomeOf(row) {
  const stage = text(row && row[STATUS]);
  const visa = dated(row, 'VISA RECEIVED DATE');
  const withdrawn = stage === 'Withdrawn';
  const refused = !visa && (dated(row, 'VISA REFUSED DATE') || stage === 'Visa Rejected' || stage === 'PCI Failed');
  return { active: !withdrawn && !refused, visa, refused, withdrawn };
}

// The intakes a student may ask for on the public form: the next four seasons (January, April/May, September), then "Not sure yet".
function intakeChoices(now) {
  const d = now();
  let y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const seasons = [[1, 'January'], [5, 'April/May'], [9, 'September']];
  let i = seasons.findIndex(([start]) => start > m);
  if (i === -1) { i = 0; y += 1; }
  const out = [];
  for (let k = 0; k < 4; k += 1) {
    const [, name] = seasons[i];
    out.push(`${name} ${y}`);
    i += 1;
    if (i === seasons.length) { i = 0; y += 1; }
  }
  return [...out, 'Not sure yet'];
}

function cleanPayments(p) {
  const src = p && typeof p === 'object' ? p : {};
  const earned = (Array.isArray(src.earned) ? src.earned : []).filter((e) => e && ROW.test(String(e.studentId || '')) && amountOf(e.amount) !== null && CURRENCIES.includes(e.currency))
    .map((e) => ({ studentId: e.studentId, amount: amountOf(e.amount), currency: e.currency, at: str(e.at, 40), by: str(e.by, 120) })).slice(0, LIMITS.earned);
  const paid = (Array.isArray(src.paid) ? src.paid : []).filter((e) => e && ID.test(String(e.id || '')) && isDay(e.date) && amountOf(e.amount) !== null && CURRENCIES.includes(e.currency))
    .map((e) => ({ id: e.id, date: e.date, amount: amountOf(e.amount), currency: e.currency, studentId: ROW.test(String(e.studentId || '')) ? e.studentId : '', note: str(e.note, 500), at: str(e.at, 40), by: str(e.by, 120) })).slice(0, LIMITS.paid);
  const requests = (Array.isArray(src.requests) ? src.requests : []).filter((e) => e && ID.test(String(e.id || '')) && amountOf(e.amount) !== null && CURRENCIES.includes(e.currency))
    .map((e) => ({ id: e.id, amount: amountOf(e.amount), currency: e.currency, studentId: ROW.test(String(e.studentId || '')) ? e.studentId : '', note: str(e.note, 500),
      invoice: e.invoice && typeof e.invoice === 'object' && Number(e.invoice.size) > 0 ? { name: str(e.invoice.name, 160) || 'Invoice.pdf', size: Number(e.invoice.size) } : null,
      at: str(e.at, 40), by: str(e.by, 120), status: REQUEST_STATUSES.includes(e.status) ? e.status : 'Waiting', decidedAt: str(e.decidedAt, 40), decidedBy: str(e.decidedBy, 120), answer: str(e.answer, 500) })).slice(0, LIMITS.requests);
  return { earned, paid, requests };
}
function cleanSignup(s) {
  if (!s || typeof s !== 'object' || !TOKEN.test(String(s.token || ''))) return null;
  return { token: s.token, on: s.on === true, at: str(s.at, 40), by: str(s.by, 120),
    recent: (Array.isArray(s.recent) ? s.recent : []).filter((r) => r && ROW.test(String(r.id || '')) && str(r.at, 40)).map((r) => ({ id: r.id, at: str(r.at, 40) })).slice(-LIMITS.recent) };
}

function createAgentSic({ agents, activity, portal, cards, agentPortal, dataDir, now = () => new Date() }) {
  const isAgentUser = (u) => Boolean(u && u.role === 'agent');
  const cardOf = (u) => (isAgentUser(u) && u.agent ? agents.get(u.agent) : null);
  const studentCard = (row) => (cards.has(row._id) ? cards.get(row._id) : { notes: [], tasks: [], options: [] });
  const paymentsOf = (card) => cleanPayments(card && card.agentPayments);
  const signupOf = (card) => cleanSignup(card && card.signupLink);
  const ownRows = (card) => agentPortal.ownRows(card);
  const record = (req, user, action, line) => activity.record(req, user, action, { app: 'Agents', changes: [line] });
  const money = (n, c) => `${c === 'GBP' ? '£' : 'Rs '}${round2(n).toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

  // ---- Applications and outcomes (All Students' tabs and its Applications view) ----
  function applicationsFor(card) {
    const outcomes = {};
    const counts = { active: 0, visa: 0, refused: 0, withdrawn: 0, all: 0 };
    const applications = [];
    ownRows(card).forEach(({ sheet, row }) => {
      const o = outcomeOf(row);
      outcomes[row._id] = o;
      counts.all += 1;
      ['active', 'visa', 'refused', 'withdrawn'].forEach((k) => { if (o[k]) counts[k] += 1; });
      const c = studentCard(row);
      const d = progressOf(row, text(row[STATUS])).direct;
      const apps = portal.applicationsOf(row, c);
      const chosen = apps.find((a) => a.onSheet) || (apps.length === 1 ? apps[0] : null);
      apps.forEach((a) => {
        const opt = a.id ? (c.options || []).find((x) => x.id === a.id) : null;
        const goes = a === chosen;
        applications.push({
          studentId: row._id, student: portal.nameOf(row), stage: text(row[STATUS]), intake: text(opt && opt.intake) || sheet.name, studentIntake: sheet.name,
          university: text(a.university), course: text(a.course), applied: a.applied || '', offer: a.offer || '', offerType: a.offerType || '',
          refused: a.refused ? true : false, withdrawn: a.withdrawn ? true : false,
          // The payment, CAS and visa are saved for the student, so they show on the application the student goes with; yes or no only.
          chosen: goes, paid: goes && Boolean(d.paid), cas: goes && Boolean(d.cas || d.visa), visa: goes && Boolean(d.visa), visaRefused: goes && o.refused,
        });
      });
    });
    applications.sort((x, y) => String(y.applied || y.offer).localeCompare(String(x.applied || x.offer)) || x.student.localeCompare(y.student));
    return { outcomes, counts, applications };
  }

  // ---- the agent's earnings (owner only) ----
  // The agent's own rate of each university and intake: what agentPortal.commissionFor already works out for the agent (its share of
  // NIEC's rate). Only the agent's figure leaves here; the share and NIEC's rate never do.
  function ratesFor(card) {
    try { return typeof card.commissionShare === 'number' ? agentPortal.commissionFor(card.commissionShare) : []; } catch (e) { return []; }
  }
  // The student's own level only (review of 10 Dec 2026: "Undergraduate: 12%; Postgraduate: 12%" on a Masters student): the course's
  // level from its name (levels.js); every level's rate only when the level cannot be read or has no rate of its own.
  function rateOf(rates, intake, university, course) {
    if (!university) return '';
    const k = intakeKey(intake);
    const it = rates.find((x) => intakeKey(x.intake) === k);
    const u = it && it.universities.find((x) => UniNames.same(x.university, university));
    if (!u) return '';
    let level = '';
    try { level = String(Levels.levelOf(course || '') || '').toLowerCase(); } catch (e) { level = ''; }
    const pg = /postgrad|master|pre-?masters|phd/.test(level); const ug = /undergrad|foundation|ifp|iy1|year one/.test(level);
    const mine = (pg || ug) ? u.rates.filter((r) => { const l = String(r.level || '').toLowerCase(); return pg ? /post|master|pg\b/.test(l) : /under|bachelor|ug\b/.test(l); }) : [];
    const any = u.rates.filter((r) => /every level|^all/i.test(String(r.level || '')));
    const list = mine.length ? mine : any.length ? any : u.rates;
    return list.map((r) => (list.length > 1 ? `${r.level}: ${r.rate}` : r.rate)).join('; ');
  }
  // The agent's students with a saved Visa Received Date (answer 9: only they earn).
  const visaRows = (card) => ownRows(card).filter(({ row }) => dated(row, 'VISA RECEIVED DATE'));
  function balanceOf(pay) {
    const out = {};
    CURRENCIES.forEach((c) => {
      const earned = pay.earned.filter((e) => e.currency === c).reduce((s, e) => s + e.amount, 0);
      const paid = pay.paid.filter((e) => e.currency === c).reduce((s, e) => s + e.amount, 0);
      if (earned || paid) out[c] = { earned: round2(earned), paid: round2(paid), balance: round2(earned - paid) };
    });
    return out;
  }
  // `forAdmin`: Admin's and the Manager's view adds who entered what; both views hold only the agent's own figures.
  function earningsFor(card, forAdmin) {
    const pay = paymentsOf(card);
    const rates = ratesFor(card);
    const own = new Map(ownRows(card).map((f) => [f.row._id, f]));
    const nameOf = (id) => { const f = own.get(id); return f ? portal.nameOf(f.row) : ''; };
    // The agent is sent the id of its own students only (the review): one no longer its own (moved, deleted) goes without it.
    const ownId = (id) => (forAdmin || own.has(id) ? id : '');
    const students = visaRows(card).map(({ sheet, row }) => {
      const e = pay.earned.find((x) => x.studentId === row._id);
      return { id: row._id, name: portal.nameOf(row), university: text(row['UNIVERSITY NAME']), course: text(row['COURSE NAME']), intake: sheet.name,
        rate: rateOf(rates, sheet.name, text(row['UNIVERSITY NAME']), text(row['COURSE NAME'])),
        amount: e ? e.amount : null, currency: e ? e.currency : '', ...(forAdmin && e ? { at: e.at, by: e.by } : {}) };
    }).sort((a, b) => a.name.localeCompare(b.name));
    // An amount entered for a student who is no longer the agent's (or lost the visa date) still counts: it stays listed.
    pay.earned.filter((e) => !students.some((s) => s.id === e.studentId)).forEach((e) => students.push({ id: ownId(e.studentId), name: nameOf(e.studentId) || 'A student no longer in your list', university: '', course: '', intake: '', rate: '', amount: e.amount, currency: e.currency, gone: true, ...(forAdmin ? { at: e.at, by: e.by } : {}) }));
    const paid = pay.paid.map((p) => ({ id: p.id, date: p.date, amount: p.amount, currency: p.currency, studentId: ownId(p.studentId), student: p.studentId ? nameOf(p.studentId) : '', note: p.note, ...(forAdmin ? { at: p.at, by: p.by } : {}) }))
      .sort((a, b) => b.date.localeCompare(a.date));
    const requests = pay.requests.map((r) => ({ id: r.id, amount: r.amount, currency: r.currency, studentId: ownId(r.studentId), student: r.studentId ? nameOf(r.studentId) : '', note: r.note, invoice: r.invoice ? { name: r.invoice.name, size: r.invoice.size } : null,
      at: r.at, by: r.by, status: r.status, decidedAt: r.decidedAt, decidedBy: forAdmin ? r.decidedBy : (r.decidedBy ? 'NIEC' : ''), answer: r.answer })).sort((a, b) => b.at.localeCompare(a.at));
    return { students, paid, requests, balance: balanceOf(pay), currencies: CURRENCIES };
  }
  function savePayments(card, pay, by) {
    const out = agents.setAgentExtra(card.id, 'agentPayments', cleanPayments(pay), by);
    return out.error ? out : { ok: true, card: out.university };
  }
  const invoiceDir = (agentId) => path.join(dataDir, 'agent-invoices', agentId);
  const invoicePath = (agentId, rid) => path.join(invoiceDir(agentId), `${rid}.pdf`);
  function sendInvoice(res, card, r) {
    const file = invoicePath(card.id, r.id);
    if (!r.invoice || !fs.existsSync(file)) { sendJSON(res, 404, { error: 'No invoice was sent with this request.' }); return true; }
    const shown = r.invoice.name || 'Invoice.pdf';
    send(res, 200, fs.readFileSync(file), { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'",
      'Content-Disposition': `attachment; filename="invoice.pdf"; filename*=UTF-8''${encodeURIComponent(shown)}` });
    return true;
  }

  // ---- the agent's payment request (owner only): amount, currency, the student, a note, an invoice PDF as the body ----
  async function paymentRequest(req, res, cardAsked) {
    let card = cardAsked;
    const u = req.user;
    const q = new URL(req.url, 'http://x').searchParams;
    let bytes;
    try { bytes = await readRawBody(req, INVOICE_MAX); } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.statusCode === 413 ? 'The invoice is bigger than 5 MB. Save it as a smaller PDF and try again.' : e.message }); return true; }
    // The security review (10 Dec 2026, second round): the agent's card is read again once the invoice has arrived. An upload takes
    // seconds; a payment Admin saved meanwhile was lost when the card read before it was written back.
    card = agents.get(card.id);
    if (!card || card.status === 'Ended') { sendJSON(res, 403, { error: 'Your agent is not set up. Please contact NIEC.' }); return true; }
    const amount = amountOf(q.get('amount'));
    if (amount === null) { sendJSON(res, 400, { error: 'Write the amount as a number above 0, for example 1250 or 1250.50.' }); return true; }
    const currency = text(q.get('currency')).toUpperCase();
    if (!CURRENCIES.includes(currency)) { sendJSON(res, 400, { error: 'Choose the currency: GBP or NPR.' }); return true; }
    const studentId = text(q.get('student'));
    const f = studentId && ROW.test(studentId) ? visaRows(card).find((x) => x.row._id === studentId) : null;
    if (!f) { sendJSON(res, 400, { error: 'Choose the student the payment is for (one of your students with the visa).' }); return true; }
    const note = str(q.get('note') || '', 500);
    let invoice = null;
    if (bytes && bytes.length) {
      if (!looksLike('.pdf', bytes)) { sendJSON(res, 400, { error: 'The invoice must be a PDF.' }); return true; }
      invoice = { name: (str(q.get('name') || '', 160).replace(/[\\/]+/g, ' ') || 'Invoice.pdf').replace(/(\.pdf)?$/i, '.pdf'), size: bytes.length };
    }
    const pay = paymentsOf(card);
    if (pay.requests.filter((r) => r.status === 'Waiting').length >= LIMITS.waiting) { sendJSON(res, 409, { error: `You have ${LIMITS.waiting} requests waiting already. NIEC answers them first.` }); return true; }
    // A full list is refused (the review): a request past it was answered "sent" and then left out when the record was cleaned.
    if (pay.requests.length >= LIMITS.requests) { sendJSON(res, 409, { error: 'Your list of payment requests is full. Please contact NIEC.' }); return true; }
    // The same request again within a minute (a double press, or Send pressed again after a lost answer) is not sent twice.
    const twin = pay.requests.find((r) => r.status === 'Waiting' && r.amount === amount && r.currency === currency && r.studentId === f.row._id && r.note === note && now().getTime() - Date.parse(r.at) < TWIN_MS);
    if (twin) { sendJSON(res, 409, { error: 'This payment request was sent a moment ago. NIEC has it: see Your payment requests.' }); return true; }
    const rid = newId();
    if (invoice) { fs.mkdirSync(invoiceDir(card.id), { recursive: true }); writeFileAtomic(invoicePath(card.id, rid), bytes); }
    pay.requests.push({ id: rid, amount, currency, studentId: f.row._id, note, invoice, at: now().toISOString(), by: `${u.name}, ${card.name}`, status: 'Waiting', decidedAt: '', decidedBy: '', answer: '' });
    const saved = savePayments(card, pay, u.name);
    if (saved.error) { try { fs.rmSync(invoicePath(card.id, rid), { force: true }); } catch (e) { /* not written */ } sendJSON(res, 400, { error: saved.error }); return true; }
    const who = portal.nameOf(f.row) || 'a student';
    record(req, u, 'Payment request', `${u.name} (agent ${card.name}) asked NIEC for a payment of ${money(amount, currency)} for ${who}${invoice ? ', with an invoice' : ''}${note ? `: ${note.slice(0, 120)}` : ''}`);
    // A task to Admin (the Head of Recruitment, while Business Development is off, answer 76.7) on the student's card.
    try { portal.agentTask(req, f.row._id, `Payment request from the agent ${card.name}: ${money(amount, currency)} for ${who}.${note ? ` The agent wrote: ${note}` : ''} Answer it on Partners > Agents > ${card.name}, Payments to the agent.`); } catch (e) { /* the request is kept and shown on the agent */ }
    sendJSON(res, 200, { ok: true, earnings: earningsFor(agents.get(card.id), false) });
    return true;
  }

  // ---- Admin's and the Manager's part on Partners > Agents ----
  async function adminPayments(req, res, cardAsked, rest) {
    let card = cardAsked;
    const u = req.user;
    if (req.method === 'GET' && !rest) {
      const link = signupOf(card);
      sendJSON(res, 200, { ...earningsFor(card, true), signupLink: link ? { url: `/apply/${link.token}`, on: link.on, at: link.at, by: link.by } : null });
      return true;
    }
    const inv = rest.match(/^\/requests\/([a-f0-9]{12})\/invoice$/);
    if (inv && req.method === 'GET') {
      const r = paymentsOf(card).requests.find((x) => x.id === inv[1]);
      if (!r) { sendJSON(res, 404, { error: 'No such request.' }); return true; }
      record(req, u, 'Downloaded', `${card.name}: downloaded the invoice of the payment request of ${money(r.amount, r.currency)}`);
      return sendInvoice(res, card, r);
    }
    if (req.method !== 'POST') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
    let body = {};
    try { body = (await readJSONBody(req, 8 * 1024)) || {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
    // Read again after the body (the review): another save meanwhile (the agent's request, the Manager) is never written over.
    card = agents.get(card.id);
    if (!card) { sendJSON(res, 404, { error: 'No such agent.' }); return true; }
    const pay = paymentsOf(card);
    const own = new Map(ownRows(card).map((f) => [f.row._id, f]));
    const nameOf = (id) => { const f = own.get(id); return f ? portal.nameOf(f.row) : 'a student'; };
    let line = '';
    if (rest === '/earned') {
      const sid = text(body.studentId);
      if (!ROW.test(sid) || !(visaRows(card).some((f) => f.row._id === sid) || pay.earned.some((e) => e.studentId === sid))) { sendJSON(res, 400, { error: 'Choose one of the agent\'s students with a saved Visa Received Date.' }); return true; }
      const was = pay.earned.find((e) => e.studentId === sid);
      if (body.amount === null || body.amount === '') {
        if (!was) { sendJSON(res, 400, { error: 'Nothing is entered for this student.' }); return true; }
        pay.earned = pay.earned.filter((e) => e.studentId !== sid);
        line = `${card.name}: cleared the amount earned for ${nameOf(sid)} (was ${money(was.amount, was.currency)})`;
      } else {
        const amount = amountOf(body.amount);
        const currency = text(body.currency).toUpperCase();
        if (amount === null) { sendJSON(res, 400, { error: 'Write the amount as a number above 0, for example 1250 or 1250.50.' }); return true; }
        if (!CURRENCIES.includes(currency)) { sendJSON(res, 400, { error: 'Choose the currency: GBP or NPR.' }); return true; }
        if (!was && pay.earned.length >= LIMITS.earned) { sendJSON(res, 409, { error: 'The list of amounts earned is full.' }); return true; }
        pay.earned = [...pay.earned.filter((e) => e.studentId !== sid), { studentId: sid, amount, currency, at: now().toISOString(), by: u.name }];
        line = `${card.name}: amount earned by the agent for ${nameOf(sid)} set to ${money(amount, currency)}${was ? ` (was ${money(was.amount, was.currency)})` : ''}`;
      }
    } else if (rest === '/paid') {
      const date = text(body.date);
      const amount = amountOf(body.amount);
      const currency = text(body.currency).toUpperCase();
      const sid = text(body.studentId);
      if (!isDay(date) || date > new Date(now().getTime() + DAY).toISOString().slice(0, 10)) { sendJSON(res, 400, { error: 'Choose the day the payment was made (not a day to come).' }); return true; }
      if (amount === null) { sendJSON(res, 400, { error: 'Write the amount as a number above 0, for example 1250 or 1250.50.' }); return true; }
      if (!CURRENCIES.includes(currency)) { sendJSON(res, 400, { error: 'Choose the currency: GBP or NPR.' }); return true; }
      if (sid && !(ROW.test(sid) && own.has(sid))) { sendJSON(res, 400, { error: 'That student is not this agent\'s.' }); return true; }
      if (pay.paid.length >= LIMITS.paid) { sendJSON(res, 409, { error: 'The list of payments is full.' }); return true; }
      // A double press is not a second payment (the review): the same payment saved less than a minute ago is refused with the reason.
      const twinPaid = pay.paid.find((p) => p.date === date && p.amount === amount && p.currency === currency && p.studentId === sid && p.note === str(body.note, 500) && now().getTime() - Date.parse(p.at) < TWIN_MS);
      if (twinPaid) { sendJSON(res, 409, { error: `The same payment (${money(amount, currency)} on ${date}) was saved less than a minute ago. If this really is a second payment, save it again in a minute.` }); return true; }
      pay.paid.push({ id: newId(), date, amount, currency, studentId: sid, note: str(body.note, 500), at: now().toISOString(), by: u.name });
      line = `${card.name}: payment to the agent of ${money(amount, currency)} on ${date}${sid ? ` for ${nameOf(sid)}` : ''}${str(body.note, 500) ? ` (${str(body.note, 120)})` : ''}`;
    } else if (/^\/paid\/[a-f0-9]{12}\/delete$/.test(rest)) {
      const pid = rest.split('/')[2];
      const was = pay.paid.find((p) => p.id === pid);
      if (!was) { sendJSON(res, 404, { error: 'No such payment.' }); return true; }
      pay.paid = pay.paid.filter((p) => p.id !== pid);
      line = `${card.name}: removed the payment to the agent of ${money(was.amount, was.currency)} on ${was.date}`;
    } else if (/^\/requests\/[a-f0-9]{12}$/.test(rest)) {
      const rid = rest.split('/')[2];
      const r = pay.requests.find((x) => x.id === rid);
      if (!r) { sendJSON(res, 404, { error: 'No such request.' }); return true; }
      const status = text(body.status);
      if (!REQUEST_STATUSES.includes(status)) { sendJSON(res, 400, { error: 'Choose Waiting, Paid or Refused.' }); return true; }
      const answer = str(body.note, 500);
      if (status === 'Refused' && !answer) { sendJSON(res, 400, { error: 'Write why the request is refused: the agent reads it.' }); return true; }
      Object.assign(r, { status, answer, decidedAt: status === 'Waiting' ? '' : now().toISOString(), decidedBy: status === 'Waiting' ? '' : u.name });
      line = `${card.name}: payment request of ${money(r.amount, r.currency)} marked ${status}${answer ? `: ${answer.slice(0, 120)}` : ''}`;
    } else { sendJSON(res, 404, { error: 'Not found' }); return true; }
    const saved = savePayments(card, pay, u.name);
    if (saved.error) { sendJSON(res, 400, { error: saved.error }); return true; }
    record(req, u, 'Edited partners', line);
    sendJSON(res, 200, { ok: true, ...earningsFor(saved.card, true) });
    return true;
  }

  // ---- the sign-up link ----
  function setSignup(card, on, by) {
    const old = signupOf(card);
    const link = { token: old ? old.token : crypto.randomBytes(12).toString('hex'), on, at: now().toISOString(), by: str(by, 120), recent: old ? old.recent : [] };
    const out = agents.setAgentExtra(card.id, 'signupLink', link, by);
    return out.error ? out : { link: cleanSignup(out.university.signupLink) };
  }
  const todayCount = (link) => { const d = now().toISOString().slice(0, 10); return link ? link.recent.filter((r) => r.at.slice(0, 10) === d).length : 0; };
  const linkView = (link, owner) => ({ url: link ? `/apply/${link.token}` : '', on: Boolean(link && link.on), made: Boolean(link), owner, today: todayCount(link), limit: 50 });

  // ---- the public sign-up page (/apply/<token>) ----
  const ipHits = new Map(); // ip -> { day, count }
  function ipTooMany(ip) {
    const d = now().toISOString().slice(0, 10);
    const h = ipHits.get(ip);
    const mine = h && h.day === d ? h : { day: d, count: 0 };
    if (mine.count >= 5) return true;
    mine.count += 1;
    ipHits.set(ip, mine);
    if (ipHits.size > 5000) ipHits.clear();
    return false;
  }
  const cardOfToken = (token) => (TOKEN.test(token) ? agents.all().find((a) => { const l = signupOf(a); return l && l.token === token; }) || null : null);
  const openCard = (card) => { const l = card && signupOf(card); return Boolean(l && l.on && card.status !== 'Ended'); };
  async function handlePublic(req, res, urlPath, serveStatic) {
    if (req.method === 'GET' && /^\/apply\/[a-f0-9]{24}\/?$/.test(urlPath)) { req.url = '/apply.html'; serveStatic(req, res); return true; }
    if (req.method === 'GET' && ['/agent-apply.js', '/agent-apply.css'].includes(urlPath)) { serveStatic(req, res); return true; }
    const m = urlPath.match(/^\/api\/apply\/([a-f0-9]{24})$/);
    if (!m && !urlPath.startsWith('/api/apply/')) return false;
    if (!m) { sendJSON(res, 404, { error: 'This form is closed.' }); return true; }
    const card = cardOfToken(m[1]);
    // A link that is unknown, off or of an agent NIEC stopped working with reads the same: closed, naming nobody.
    if (req.method === 'GET') {
      if (!openCard(card)) { sendJSON(res, 200, { closed: true }); return true; }
      sendJSON(res, 200, { closed: false, agent: card.name, intakes: intakeChoices(now) });
      return true;
    }
    if (req.method !== 'POST') { send(res, 405, 'Method not allowed'); return true; }
    if (ipTooMany(clientIp(req) || 'unknown')) { sendJSON(res, 429, { error: 'Too many sign-ups from this connection today. Please try again tomorrow.' }); return true; }
    let body;
    try { body = await readJSONBody(req, 16 * 1024); } catch (e) { sendJSON(res, e.statusCode || 400, { error: 'The form could not be read. Please reload the page and try again.' }); return true; }
    const b = body && typeof body === 'object' ? body : {};
    if (!openCard(card)) { sendJSON(res, 410, { closed: true, error: 'This form is closed.' }); return true; }
    // A box people never see: only a program filling in every field fills it. It is answered as if sent, and nothing is kept.
    if (text(b.website)) { sendJSON(res, 200, { ok: true }); return true; }
    const link = signupOf(card);
    if (todayCount(link) >= 50) { sendJSON(res, 429, { error: 'This form takes no more sign-ups today. Please try again tomorrow.' }); return true; }
    const first = str(b.first, 120);
    const last = str(b.last, 120);
    const email = str(b.email, 160);
    const phone = str(b.phone, 40);
    if (!first || !last) { sendJSON(res, 400, { error: 'Please enter your first and last name.' }); return true; }
    if (!email) { sendJSON(res, 400, { error: 'Please enter your email.' }); return true; }
    if (!phone) { sendJSON(res, 400, { error: 'Please enter your phone number.' }); return true; }
    if (b.consent !== true) { sendJSON(res, 400, { error: 'Please tick the box to agree that we may contact you.' }); return true; }
    const intakes = intakeChoices(now);
    const intake = intakes.includes(text(b.intake)) ? text(b.intake) : '';
    const course = str(b.course, 200);
    // The student is made exactly as the agent's own Add student makes one (portal.addAgentStudent): the agent's own, at Inquiry, on the
    // newest intake, with the same checks. Signed as the agent's sign-up link.
    const fake = Object.create(req);
    fake.user = { id: '', name: `${card.name}, student sign-up link`, label: `${card.name}, student sign-up link`, role: 'agent', agent: card.id };
    const wanted = [intake && intake !== 'Not sure yet' ? `the ${intake} intake` : '', course ? `to study ${course}` : ''].filter(Boolean).join(', ');
    const note = `Signed up through the agent's student sign-up link${wanted ? `: wants ${wanted}` : ''}.`;
    const out = portal.addAgentStudent(fake, card.name, { fields: { 'FIRST NAME': first, 'LAST NAME': last, EMAIL: email, 'CONTACT NUMBER': phone }, note });
    if (out.status === 409 && /already has a student/.test(String(out.json && out.json.error))) {
      // Already in Student Recruit 360 (another agent's, NIEC's own, or this agent's): nothing is said to the public, nothing is added.
      activity.record(req, fake.user, 'Agent sign-up', { app: 'Agent portal', changes: [`A sign-up through ${card.name}'s student sign-up link matched a student already in Student Recruit 360; nothing was added`] });
      sendJSON(res, 200, { ok: true });
      return true;
    }
    if (out.status !== 200) { sendJSON(res, out.status === 409 ? 503 : out.status, { error: out.status === 400 ? out.json.error : 'The form could not be sent just now. Please try again later.' }); return true; }
    const id = out.json.id;
    const fresh = signupOf(agents.get(card.id)) || link;
    agents.setAgentExtra(card.id, 'signupLink', { ...fresh, recent: [...fresh.recent, { id, at: now().toISOString() }].slice(-LIMITS.recent) }, fake.user.name, { quiet: true });
    activity.record(req, fake.user, 'Added student', { app: 'Agent portal', changes: [`${first} ${last} signed up through ${card.name}'s student sign-up link (added to ${out.json.intake})`] });
    try { portal.agentTask(fake, id, `New student from the agent ${card.name}'s sign-up link: ${first} ${last}.${wanted ? ` Wants ${wanted}.` : ''} Please check the details and pass the student on to the right team.`); } catch (e) { /* the student is kept */ }
    sendJSON(res, 200, { ok: true });
    return true;
  }

  // ---- the answers behind the login ----
  async function handle(req, res, urlPath) {
    const u = req.user;
    const a = urlPath.match(/^\/api\/agents\/([a-f0-9]{12})\/(payments|signup-link)(\/.*)?$/);
    if (a) {
      if (!Teams.hasAdminRights(u)) { sendJSON(res, 403, { error: 'This is for Admin and the Manager.' }); return true; }
      const card = agents.get(a[1]);
      if (!card) { sendJSON(res, 404, { error: 'No such agent.' }); return true; }
      if (a[2] === 'payments') return adminPayments(req, res, card, a[3] || '');
      if (a[3]) { sendJSON(res, 404, { error: 'Not found' }); return true; }
      if (req.method === 'GET') { const l = signupOf(card); sendJSON(res, 200, linkView(l, false)); return true; }
      if (req.method !== 'POST') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
      let body = {};
      try { body = (await readJSONBody(req, 1024)) || {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
      const fresh = agents.get(card.id);
      if (!fresh || !signupOf(fresh)) { sendJSON(res, 409, { error: `${card.name} has not made its sign-up link yet.` }); return true; }
      const out = setSignup(fresh, body.on === true, u.name);
      if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
      record(req, u, 'Edited partners', `${card.name}: student sign-up link switched ${out.link.on ? 'on' : 'off'}`);
      sendJSON(res, 200, { ok: true, signupLink: { url: `/apply/${out.link.token}`, on: out.link.on, at: out.link.at, by: out.link.by } });
      return true;
    }
    const mine = ['/api/agent/applications', '/api/agent/earnings', '/api/agent/signup-link', '/api/agent/signups'].includes(urlPath) || /^\/api\/agent\/payment-requests(\/[a-f0-9]{12}\/invoice)?$/.test(urlPath);
    if (!mine) return false;
    if (!isAgentUser(u)) { sendJSON(res, 403, { error: "This is for an agent's own login." }); return true; }
    const card = cardOf(u);
    if (!card || card.status === 'Ended') { sendJSON(res, 403, { error: 'Your agent is not set up. Please contact NIEC.' }); return true; }
    const owner = u.agentOwner === true;
    if (urlPath === '/api/agent/applications') {
      if (req.method !== 'GET') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
      sendJSON(res, 200, applicationsFor(card));
      return true;
    }
    if (urlPath === '/api/agent/signups') {
      // The agent's What's new: the students who signed up through its link in the last 30 days (still its own).
      if (req.method !== 'GET') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
      const link = signupOf(card);
      const own = new Map(ownRows(card).map((f) => [f.row._id, f]));
      const since = now().getTime() - 30 * DAY;
      const events = (link ? link.recent : []).filter((r) => own.has(r.id) && Date.parse(r.at) >= since)
        .map((r) => ({ kind: 'signup', id: `su:${r.id}`, studentId: r.id, student: portal.nameOf(own.get(r.id).row), at: r.at, text: 'Signed up through your student sign-up link' }));
      sendJSON(res, 200, { events });
      return true;
    }
    if (urlPath === '/api/agent/signup-link') {
      if (req.method === 'GET') { sendJSON(res, 200, linkView(signupOf(card), owner)); return true; }
      if (req.method !== 'POST') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
      if (!owner) { sendJSON(res, 403, { error: "Only your agent's owner switches the sign-up link on or off." }); return true; }
      let body = {};
      try { body = (await readJSONBody(req, 1024)) || {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
      const fresh = agents.get(card.id); // read again after the body: a sign-up meanwhile stays counted
      if (!fresh || fresh.status === 'Ended') { sendJSON(res, 403, { error: 'Your agent is not set up. Please contact NIEC.' }); return true; }
      const out = setSignup(fresh, body.on === true, u.name);
      if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
      record(req, u, 'Agent sign-up link', `${u.name} (agent ${card.name}) switched the student sign-up link ${out.link.on ? 'on' : 'off'}`);
      sendJSON(res, 200, { ok: true, ...linkView(out.link, owner) });
      return true;
    }
    // Everything about money is the owner's (members 403).
    if (!owner) { sendJSON(res, 403, { error: "Your earnings and payments are for your agent's owner." }); return true; }
    if (urlPath === '/api/agent/earnings') {
      if (req.method !== 'GET') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
      sendJSON(res, 200, earningsFor(card, false));
      return true;
    }
    const inv = urlPath.match(/^\/api\/agent\/payment-requests\/([a-f0-9]{12})\/invoice$/);
    if (inv) {
      if (req.method !== 'GET') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
      const r = paymentsOf(card).requests.find((x) => x.id === inv[1]);
      if (!r) { sendJSON(res, 404, { error: 'No such request.' }); return true; }
      return sendInvoice(res, card, r);
    }
    if (req.method !== 'POST') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
    return paymentRequest(req, res, card);
  }

  return { handle, handlePublic, outcomeOf, intakeChoices: () => intakeChoices(now) };
}

module.exports = { createAgentSic, outcomeOf, cleanPayments, cleanSignup, amountOf };
