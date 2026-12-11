// The agent portal after Study Info Centre's (the owner, 10 Dec 2026, CLAUDE.md answer 81: "make it as per what looks best as per the
// B2B partners portal"). Kept apart from agent-portal.js so the two are changed separately; it reads the agent's own students through
// agentPortal.ownRows and never sends a University Partner, NIEC's commission, the partner, the commission share or another agent.
//
//   Outcomes                    outcomeOf: a student's outcome (Active, Visa received, Visa refused, Withdrawn) from saved data only
//                               (decision 2). All Students' own tabs and Applications view of answer 81 gave way to the portal's own All
//                               Students in answer 84.
//   Your earnings (owner only)  GET /api/agent/earnings: the agent's students with a saved Visa Received Date (answer 9), the agent's
//                               rate, the amount NIEC entered (when entered), the payments made, the payment requests and the balance
//                               per currency. POST /api/agent/payment-requests (an invoice PDF as the body, up to 5 MB, optional).
//   Payments to the agent       /api/agents/:id/payments...: Admin and the Manager enter the amount earned per student and the payments
//                               made, and answer a request (Waiting, Paid or Refused, with a note). Every change is written in Activity.
//
// Stored on the agent's card in agents.json (approved by the owner, 10 Dec 2026): agentPayments { earned, paid, requests }. The student
// sign-up link of answer 81 was removed by answer 82 (no student access); an old signupLink on an agent is ignored. Invoices are kept
// in the data folder under agent-invoices/<agent id>/<request id>.pdf.

const fs = require('fs');
const TextCase = require('../shared/text-case'); // answer 86
const path = require('path');
const crypto = require('crypto');
const Teams = require('../shared/teams');
const { sendJSON, send, readJSONBody, readRawBody } = require('../shared/server-utils');
const { writeFileAtomic } = require('../shared/server-utils');
const { looksLike } = require('./direct');
const { intakeKey } = require('./commission-structure');
const UniNames = require('./uni-names');
const Levels = require('./levels');

const text = (v) => (v == null ? '' : String(v)).trim();
const STATUS = Teams.STATUS || 'APPLICATION STATUS';
const ROW = /^[\w-]{1,64}$/;
const ID = /^[a-f0-9]{12}$/;
const CURRENCIES = ['GBP', 'NPR'];
const REQUEST_STATUSES = ['Waiting', 'Paid', 'Refused'];
const INVOICE_MAX = 5 * 1024 * 1024;
const LIMITS = { earned: 2000, paid: 2000, requests: 500, waiting: 20 };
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
function createAgentSic({ agents, activity, portal, cards, agentPortal, dataDir, now = () => new Date() }) {
  const isAgentUser = (u) => Boolean(u && u.role === 'agent');
  const cardOf = (u) => (isAgentUser(u) && u.agent ? agents.get(u.agent) : null);
  const paymentsOf = (card) => cleanPayments(card && card.agentPayments);
  const ownRows = (card) => agentPortal.ownRows(card);
  const record = (req, user, action, line) => activity.record(req, user, action, { app: 'Agents', changes: [line] });
  const money = (n, c) => `${c === 'GBP' ? '£' : 'Rs '}${round2(n).toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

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
  // A student's status on the statement (round 6), from saved data only, the first that holds:
  //   Paid               NIEC's payments for this student cover the amount entered (or, with no amount entered, NIEC paid something
  //                      for the student), or NIEC marked the newest request for the student Paid;
  //   Requested          a payment request for the student waits on NIEC;
  //   Refused            the newest request for the student was refused (with NIEC's note);
  //   Confirmed by NIEC  NIEC entered the amount;
  //   Expected           the visa is received and NIEC has not entered the amount yet.
  // The row carries the newest request (its amount, status, invoice and NIEC's answer), so the request is read on the student's line.
  function statusOf(s, pay) {
    if (!s.id) return { status: s.amount != null ? 'Confirmed by NIEC' : 'Expected', statusNote: '', request: null, paidSoFar: 0 };
    const mine = pay.requests.filter((r) => r.studentId === s.id).sort((a, b) => b.at.localeCompare(a.at));
    const newest = mine[0] || null;
    const waiting = mine.find((r) => r.status === 'Waiting') || null;
    const paidFor = pay.paid.filter((p) => p.studentId === s.id && (s.amount == null || p.currency === s.currency)).reduce((n, p) => n + p.amount, 0);
    // decidedAt (the agent journey, round 12): the row's "Answered in ..." needs it; without it an answered request read "waiting on NIEC".
    const shown = (r) => (r ? { id: r.id, amount: r.amount, currency: r.currency, status: r.status, at: r.at, decidedAt: r.decidedAt || '', answer: r.answer, invoice: r.invoice ? { name: r.invoice.name, size: r.invoice.size } : null } : null);
    // Round 16: what NIEC has paid for the student so far (its payments in the amount's currency), so a part payment reads on the row
    // ("£600 paid of £1,200") and Request offers what is left, never the whole amount again.
    const paidSoFar = round2(paidFor);
    if ((paidFor > 0 && (s.amount == null || round2(paidFor) >= s.amount)) || (newest && newest.status === 'Paid')) return { status: 'Paid', statusNote: '', request: shown(newest), paidSoFar };
    if (waiting) return { status: 'Requested', statusNote: '', request: shown(waiting), paidSoFar };
    if (newest && newest.status === 'Refused') return { status: 'Refused', statusNote: newest.answer || '', request: shown(newest), paidSoFar };
    return { status: s.amount != null ? 'Confirmed by NIEC' : 'Expected', statusNote: '', request: shown(newest), paidSoFar };
  }
  // The totals at the top, per currency: Confirmed (the amounts NIEC entered), Requested (the requests waiting), Paid (NIEC's payments)
  // and Balance (confirmed less paid). A currency with nothing in it is left out.
  function totalsOf(pay) {
    const out = {};
    CURRENCIES.forEach((c) => {
      const sum = (list) => round2(list.filter((e) => e.currency === c).reduce((n, e) => n + e.amount, 0));
      const confirmed = sum(pay.earned); const paid = sum(pay.paid); const requested = sum(pay.requests.filter((r) => r.status === 'Waiting'));
      if (confirmed || paid || requested) out[c] = { confirmed, requested, paid, balance: round2(confirmed - paid) };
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
    // Round 6 (research idea 1): one statement, a status per student worked out from what is saved, and the totals per currency.
    students.forEach((s) => Object.assign(s, statusOf(s, pay)));
    return { students, paid, requests, balance: balanceOf(pay), totals: totalsOf(pay), currencies: CURRENCIES };
  }
  function savePayments(card, pay, by) {
    const out = agents.setAgentExtra(card.id, 'agentPayments', cleanPayments(pay), by);
    return out.error ? out : { ok: true, card: out.university };
  }
  const invoiceDir = (agentId) => path.join(dataDir, 'agent-invoices', agentId);
  const invoicePath = (agentId, rid) => path.join(invoiceDir(agentId), `${rid}.pdf`);
  // Round 13 (11 Dec 2026): `open` shows the PDF in the browser (Admin's View on Payments to the agent), in a box where nothing can run,
  // as the registration certificate is shown (agent-portal.js sendPaper); else it is saved (Download).
  function sendInvoice(res, card, r, open = false) {
    const file = invoicePath(card.id, r.id);
    if (!r.invoice || !fs.existsSync(file)) { sendJSON(res, 404, { error: 'No invoice was sent with this request.' }); return true; }
    const shown = r.invoice.name || 'Invoice.pdf';
    send(res, 200, fs.readFileSync(file), { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': open ? "default-src 'none'; style-src 'unsafe-inline'" : "sandbox; default-src 'none'",
      'Content-Disposition': `${open ? 'inline' : 'attachment'}; filename="invoice.pdf"; filename*=UTF-8''${encodeURIComponent(shown)}` });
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
    if (!card || card.status === 'Ended') { sendJSON(res, 403, { error: 'Your company is not set up yet. Please contact your account manager at NIEC.' }); return true; }
    const amount = amountOf(q.get('amount'));
    if (amount === null) { sendJSON(res, 400, { error: 'Write the amount as a number above 0, for example 1250 or 1250.50.' }); return true; }
    const currency = text(q.get('currency')).toUpperCase();
    if (!CURRENCIES.includes(currency)) { sendJSON(res, 400, { error: 'Choose the currency: GBP or NPR.' }); return true; }
    const studentId = text(q.get('student'));
    const f = studentId && ROW.test(studentId) ? visaRows(card).find((x) => x.row._id === studentId) : null;
    // Round 5: one of the agent's own students without a saved Visa Received Date is told why (answer 9: a student earns with the visa).
    if (!f && studentId && ownRows(card).some((x) => x.row._id === studentId)) { sendJSON(res, 400, { error: 'NIEC has not saved this student\'s visa yet. You can ask for a payment once it is saved.' }); return true; }
    if (!f) { sendJSON(res, 400, { error: 'Choose the student the payment is for (one of your students with the visa).' }); return true; }
    const note = TextCase.note(str(q.get('note') || '', 500)); // answer 86: as a team's note
    let invoice = null;
    if (bytes && bytes.length) {
      if (!looksLike('.pdf', bytes)) { sendJSON(res, 400, { error: 'The invoice needs to be a PDF.' }); return true; }
      invoice = { name: (str(q.get('name') || '', 160).replace(/[\\/]+/g, ' ') || 'Invoice.pdf').replace(/(\.pdf)?$/i, '.pdf'), size: bytes.length };
    }
    const pay = paymentsOf(card);
    if (pay.requests.filter((r) => r.status === 'Waiting').length >= LIMITS.waiting) { sendJSON(res, 409, { error: `You have ${LIMITS.waiting} requests waiting already. NIEC answers them first.` }); return true; }
    // A full list is refused (the review): a request past it was answered "sent" and then left out when the record was cleaned.
    if (pay.requests.length >= LIMITS.requests) { sendJSON(res, 409, { error: 'Your list of payment requests is full. Please contact NIEC.' }); return true; }
    // The same request again within a minute (a double press, or Send pressed again after a lost answer) is not sent twice.
    const twin = pay.requests.find((r) => r.status === 'Waiting' && r.amount === amount && r.currency === currency && r.studentId === f.row._id && r.note === note && now().getTime() - Date.parse(r.at) < TWIN_MS);
    if (twin) { sendJSON(res, 409, { error: 'This payment request was sent a moment ago. NIEC has it: see Your earnings.' }); return true; }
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
      sendJSON(res, 200, earningsFor(card, true));
      return true;
    }
    const inv = rest.match(/^\/requests\/([a-f0-9]{12})\/invoice$/);
    if (inv && req.method === 'GET') {
      const r = paymentsOf(card).requests.find((x) => x.id === inv[1]);
      if (!r) { sendJSON(res, 404, { error: 'No such request.' }); return true; }
      const open = new URL(req.url, 'http://x').searchParams.get('open') === '1';
      record(req, u, open ? 'Opened' : 'Downloaded', `${card.name}: ${open ? 'opened' : 'downloaded'} the invoice of the payment request of ${money(r.amount, r.currency)}`);
      return sendInvoice(res, card, r, open);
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

  // ---- the answers behind the login ----
  async function handle(req, res, urlPath) {
    const u = req.user;
    const a = urlPath.match(/^\/api\/agents\/([a-f0-9]{12})\/(payments)(\/.*)?$/);
    if (a) {
      if (!Teams.hasAdminRights(u)) { sendJSON(res, 403, { error: 'This is for Admin and the Manager.' }); return true; }
      const card = agents.get(a[1]);
      if (!card) { sendJSON(res, 404, { error: 'No such agent.' }); return true; }
      return adminPayments(req, res, card, a[3] || '');
    }
    const mine = urlPath === '/api/agent/earnings' || /^\/api\/agent\/payment-requests(\/[a-f0-9]{12}\/invoice)?$/.test(urlPath);
    if (!mine) return false;
    if (!isAgentUser(u)) { sendJSON(res, 403, { error: "This is for an agent's own login." }); return true; }
    const card = cardOf(u);
    if (!card || card.status === 'Ended') { sendJSON(res, 403, { error: 'Your company is not set up yet. Please contact your account manager at NIEC.' }); return true; }
    const owner = u.agentOwner === true;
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

  return { handle, outcomeOf };
}

module.exports = { createAgentSic, outcomeOf, cleanPayments, amountOf };
