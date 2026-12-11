// The agent works in the same portal as NIEC's teams (the owner, 10 Dec 2026, CLAUDE.md answer 84). An agent's login opens the portal's
// own Today, Dashboard, All Students and student card, as a branch has them, scoped to the agent's own students. The pages are the
// teams' pages; the answers they read are made here for an agent's login (server.js agentGate sends the shared addresses here), each
// one from an allow-list, so nothing an agent must never see can slip through a shared route:
//
//   GET  /api/today, /api/tasks, /api/tasks/unread    Today: "Assigned to you" (NIEC's tasks for the agent) and "Assigned by you" (the
//   POST /api/tasks/seen                               tasks the agent gave NIEC), with the account manager beside them.
//   GET  /api/my-dashboard                             The branch's Dashboard (branch-insights.js) of the agent's own students, the
//                                                      days of payment, CAS and visa left out (only that each step happened).
//   GET  /api/cards/:id                                The Simple card: Profile, Application and Mock to look at, its tasks with NIEC,
//                                                      its own notes and the stage lines, the Application tab's documents, the shortlist.
//   POST /api/cards/:id/notes                          A note (signed "<person>, <agent>").
//   POST /api/cards/:id/tasks                          A task to NIEC (Admin while Business Development is off, answer 76.7).
//   POST /api/cards/:id/tasks/:task                    A reply, Mark as done (on a task NIEC gave it), read, or remove its own task.
//   POST /api/cards/:id/options[/:o/delete]            Find course: shortlist a course, or take one it shortlisted off again.
//   GET|POST /api/cards/:id/files/:key                 Its documents (agent-portal.js: never replaces NIEC's file).
//   POST /api/agent/students/:id/apply                 Request application submission: one task to NIEC naming the shortlisted courses
//                                                      (university and course only, answer 70.2), confirmed on the page first (answer 8).
//
// Never sent: the University Partner, a partner's name, NIEC's rate or the agent's share, the Payment, CAS and Visa columns and days,
// the Student Source, Remarks, NIEC's own notes and messages, another team's tasks, or any other student (answers 68, 70, 71, 76, 84).
// Nothing stored changes shape: a request is an ordinary task, a shortlisted course an ordinary option.

const Teams = require('../shared/teams');
const Fields = require('./card-fields');
const { sendJSON, readJSONBody } = require('../shared/server-utils');
const { branchInsights } = require('./branch-insights');
const { progressOf, isoDate } = require('./dashboard-stats');
const crypto = require('crypto');
const IntakeWindow = require('./intake-window');
const { closingSoon } = require('./agent-closing');
// Answer 86 (master's, 11 Dec 2026): what an agent types is written in proper capitals as a team's words are (the same rules).
const TextCase = require('../shared/text-case');

const text = (v) => (v == null ? '' : String(v)).trim();
const STATUS = Teams.STATUS;
const TASK_ID = /^[a-f0-9]{12}$/;
// What an agent's task to NIEC may be about (the Assign a task window offers these two; an application is asked for with its own button).
const AGENT_KINDS = ['documents', 'other'];
const NIEC = 'niec'; // the team id the agent's page shows for NIEC (Admin, or Business Development once it is on)
const APPLY_LEAD = 'Please submit the application for:';
const OPTION_ANSWERS = ['sent', 'applied', 'offer', 'refused', 'withdrawn', 'skipped'];
// The agent's documents a student still needs (round 2, AGENT-PORTAL-RESEARCH.md idea 3): the Application tab's required types, counted
// only while the application is being made (Inquiry, Application Stage) and only in the intakes still being worked.
const AGENT_DOC_TYPES = Fields.DOCUMENT_TYPES.filter((t) => t.tab === 'application' && t.required);
const DOC_STAGES = new Set(['Inquiry', 'Application Stage']);
// Round 5: a student whose journey has ended (Withdrawn, a refused visa, a failed pre-CAS interview) or who has the visa is not asked for
// again: the card says where the student stands, and Request application submission is refused with what to do instead.
const ENDED_WORDS = {
  Withdrawn: 'This student is withdrawn. If the student wants to start again, give NIEC a task: NIEC brings the student back.',
  'Visa Rejected': 'The visa was refused. If the student wants to apply again, give NIEC a task: NIEC decides the next step.',
  'PCI Failed': 'The pre-CAS interview was not passed. If the student wants to try another university, give NIEC a task.',
  'Visa Issued': 'The visa is received: nothing more to ask for this student.',
};

function createAgentShared({ agentPortal: A, portal, cards, activity, b2b, studentFiles = null, getWorkbook, facts = null, mockTeam = () => null, caseLists = () => null, now = () => new Date() }) {
  const today = () => cards.today();
  // The agent's card on Partners > Agents for this login, or null (agent-portal.js checks the same before every answer).
  const cardFor = (u) => { const c = A.cardOf(u); return c && c.status !== 'Ended' ? c : null; };
  const studentCard = (row) => (cards.has(row._id) ? cards.get(row._id) : { notes: [], tasks: [], options: [], profile: {} });
  const nameOf = (row) => portal.nameOf(row) || 'Student';

  // Words NIEC wrote that an agent reads (a reply on a task): a partner's name is never passed on. A line that names one is replaced
  // as a whole, so not even its shape tells the agent anything (answers 70, 71, 76).
  function partnerFree(words, row) {
    const said = portal.partnerFreeWords(String(words || ''));
    const plain = ` ${said.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
    const names = [text(row && row['UNIVERSITY PARTNER']), ...(b2b ? b2b.list().map((p) => p.name) : [])]
      .filter((n) => n && n.length >= 3 && !/^direct$/i.test(n) && n.toLowerCase() !== text(row && row['UNIVERSITY NAME']).toLowerCase());
    const hit = names.some((n) => { const k = n.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); return k.length >= 3 && plain.includes(` ${k} `); });
    return hit ? 'A note for NIEC\'s own teams.' : said;
  }

  // ---- the tasks between NIEC and this agent ----
  // NIEC's task for the agent (team 'agent' and this agent's id), and a task one of the agent's own logins gave NIEC (never a payment
  // request, which is the owner's and lives on Commission).
  const isFor = (t, card) => A.isNeed(t, card);
  const isFrom = (t, mine) => A.isRequest(t, mine);
  function agentTasks(card, row) {
    const mine = A.peopleOf(card);
    return (studentCard(row).tasks || []).filter((t) => t && (isFor(t, card) || isFrom(t, mine)));
  }
  // Everything new on a task for this person: NIEC's words since they last read it, the task NIEC gave (in its first 3 days), and their own
  // task done by NIEC (in its first 7 days). Kept 30 days, newest first; `isNew` marks what came since they last read it.
  function historyOf(u, card, t, seen) {
    const mine = A.peopleOf(card);
    const row = (portal.rowIndex().get(t._row) || {}).row || null;
    const comments = (t.comments || []).filter((c) => c && text(c.text) && !c.handoff && !c.schedule);
    const ownLast = comments.filter((c) => A.fromAgent(c.by, card, mine)).map((c) => c.at).sort().pop() || '';
    const since = [seen[t.id] || '', ownLast].sort().pop();
    const out = comments.filter((c) => !A.fromAgent(c.by, card, mine))
      .map((c) => ({ kind: 'update', by: c.by || 'NIEC', at: c.at, text: partnerFree(c.text, row).slice(0, 160), isNew: String(c.at) > since }));
    if (isFor(t, card)) out.push({ kind: 'task', by: t.by || 'NIEC', at: t.at, text: '', isNew: !t.done && !seen[t.id] && now().getTime() - Date.parse(t.at) < 3 * 86400000 });
    if (t.done && t.doneAt && t.doneBy && !A.fromAgent(t.doneBy, card, mine)) out.push({ kind: 'done', by: t.doneBy, at: t.doneAt, text: '', isNew: String(t.doneAt) > since && now().getTime() - Date.parse(t.doneAt) < 7 * 86400000 });
    const from = now().getTime() - 30 * 86400000;
    return out.filter((n) => n.isNew || Date.parse(n.at) >= from).sort((x, y) => String(y.at).localeCompare(String(x.at)));
  }
  // NIEC's response time on a task the agent gave it (round 2, research idea 5), from saved dates only: when it was sent, and when NIEC
  // first answered it (its first update by someone not of the agent, or Mark as done, whichever came first). Nothing is written.
  function replyOf(t, card, mine) {
    const firsts = (t.comments || []).filter((c) => c && text(c.text) && !c.handoff && !c.schedule && !A.fromAgent(c.by, card, mine)).map((c) => String(c.at || '')).filter(Boolean);
    if (t.done && t.doneAt && !A.fromAgent(t.doneBy, card, mine)) firsts.push(String(t.doneAt));
    const answeredAt = firsts.filter((x) => x >= String(t.at || '')).sort()[0] || '';
    return { sentAt: String(t.at || ''), answeredAt };
  }
  // One task as the agent's pages read it: its words (NIEC's for the agent, or the agent's own without the lines written for NIEC's
  // teams), its replies, and the team as the agent sees it ('agent' for the agent, 'niec' for NIEC). Nothing else of the stored task.
  const capital = (v) => String(v || '').replace(/^\s*[a-z]/, (c) => c.toUpperCase());
  function shapeTask(u, card, found, t, seen) {
    const { sheet, row } = found;
    const mine = A.peopleOf(card);
    const forAgent = isFor(t, card);
    const history = historyOf(u, card, { ...t, _row: row._id }, seen);
    const stage = text(row[STATUS]);
    return {
      ...(forAgent ? {} : { reply: replyOf(t, card, mine) }),
      id: t.id, text: forAgent ? partnerFree(t.text, row) : capital(A.agentWords(t.text, card)), tag: Fields.taskTag(t, stage), priority: Fields.taskPriorityOf(t),
      by: t.by || '', at: t.at || '', done: Boolean(t.done), doneAt: t.done ? t.doneAt || '' : '', doneBy: t.done ? t.doneBy || '' : '',
      ...(t.doOn && forAgent ? { doOn: t.doOn } : {}),
      team: forAgent ? 'agent' : NIEC, route: [],
      comments: (t.comments || []).filter((c) => c && text(c.text) && !c.handoff && !c.schedule)
        .map((c) => ({ id: c.id, by: c.by || '', at: c.at || '', text: A.fromAgent(c.by, card, mine) ? c.text : partnerFree(c.text, row) })),
      forMe: forAgent, given: !forAgent, had: false, mayHand: false, mine: !forAgent,
      unread: history.filter((n) => n.isNew).length, news: history.filter((n) => n.isNew).map(({ isNew, ...n }) => n), history,
      teamLabel: forAgent ? card.name : 'NIEC team', routeLabels: [], studentId: row._id, studentBranch: '', student: nameOf(row), stage, intake: sheet.name,
      course: null, contact: { phone: text(row['CONTACT NUMBER']), email: text(row.EMAIL) },
      studies: { university: text(row['UNIVERSITY NAME']), course: text(row['COURSE NAME']) },
    };
  }
  function allTasks(u, card) {
    const seen = cards.seenBy(u.username);
    const out = [];
    A.ownRows(card).forEach((found) => agentTasks(card, found.row).forEach((t) => out.push(shapeTask(u, card, found, t, seen))));
    const last = (t) => { const c = t.comments.length ? t.comments[t.comments.length - 1].at : ''; return String(c > t.at ? c : t.at); };
    return out.sort((a, b) => (a.done - b.done) || last(b).localeCompare(last(a)));
  }
  // NIEC as the agent gives it a task: "Who should do it?" offers NIEC only (answer 76.7: Admin while Business Development is off).
  const niecTeam = (card) => { const c = A.contactFor(card); return { id: NIEC, label: 'NIEC', members: [c && c.name ? `NIEC (your account manager ${c.name})` : 'NIEC'] }; };
  const teamsFor = (card) => [niecTeam(card), { id: 'agent', label: card.name, members: [] }];

  // "Waiting on you" (round 2, research idea 3): the agent's students that wait on the agent itself, from what is saved: an open task NIEC
  // gave the agent, or a required Application document type still empty while the application is being made. Nothing is written.
  // The intakes still being worked (IntakeWindow.openSheets): the Application documents are asked for only there, and only while the
  // application is being made (DOC_STAGES). Review 8 (11 Dec 2026): the card's steps ask by the same rule as "Waiting on you".
  const openSheetIds = () => { const wb = getWorkbook(); return new Set(wb ? IntakeWindow.openSheets(wb.sheets.filter((sh) => !sh.hidden), now()).map((sh) => sh.id) : []); };
  // Round 15 (answer 84 on an agent's student): a student deferred with its application kept (`_deferredFrom`) stands at Application Stage
  // only because the deferral keeps it there: its application was made already, so its documents are not asked of the agent again (a
  // student at CAS Stage or with the visa, deferred, was suddenly asked for 7 documents). The card's steps and "Waiting on you" alike.
  const docsAskedOf = (sheet, row, open) => DOC_STAGES.has(text(row[STATUS])) && open.has(sheet.id) && !Fields.deferredOf(row);
  function waitingOnYou(card) {
    const open = openSheetIds();
    const out = [];
    A.ownRows(card).forEach(({ sheet, row }) => {
      const stage = text(row[STATUS]);
      const tasks = agentTasks(card, row).filter((t) => isFor(t, card) && !t.done).length;
      let docs = [];
      if (studentFiles && docsAskedOf(sheet, row, open)) {
        const have = new Set(studentFiles.listFor(row._id, ['application']).map((d) => d.key));
        docs = AGENT_DOC_TYPES.filter((t) => !have.has(t.key)).map((t) => t.name.replace(/ Of /g, ' of '));
      }
      if (tasks || docs.length) out.push({ id: row._id, name: nameOf(row), intake: text(sheet.name), stage, tasks, docs });
    });
    out.sort((a, b) => (b.tasks - a.tasks) || (b.docs.length - a.docs.length) || a.name.localeCompare(b.name));
    // `total`: how many students the agent has at all (round 5), so an agent with none yet is shown the first step, Add student.
    return { count: out.length, tasks: out.reduce((n, x) => n + x.tasks, 0), students: out, total: A.ownRows(card).length };
  }

  // ---- the agent's bell (round 3, 10 Dec 2026; answer 80.2: a bell counting what changed on the agent's students) ----
  // One line per event saved on one of the agent's students in the last 30 days: an application submitted, an offer, a refusal (each
  // with its day, which the agent's card already shows), and that a payment was made, the CAS issued, the visa received or refused (only
  // that it happened: never their days, answer 38's rule, decision 2). The owner's login also hears that NIEC answered one of its payment
  // requests (its status only; the amounts stay on Commission, which members never see). Only saved events count, never a stage move
  // (decision 2). A line is read as the tasks are (cards.markSeen, the same "read" list keyed by a 12 character id made from the student,
  // the event and the application), so nothing stored changes shape. Never a partner, NIEC's rate or the share.
  const EVENT_DAYS = 30;
  const eventId = (...parts) => crypto.createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 12);
  const firstDay = (row, cols) => cols.map((c) => isoDate(row[c])).filter(Boolean).sort()[0] || '';
  function bellEvents(u, card) {
    const seen = cards.seenBy(u.username);
    const from = new Date(now().getTime() - EVENT_DAYS * 86400000).toISOString().slice(0, 10);
    const todayIso = today();
    const recent = (d) => Boolean(d) && d >= from && d <= todayIso;
    const out = [];
    const add = (id, kind, title, student, row, at) => out.push({ id, kind: 'event', event: kind, title, student, studentId: row ? row._id : '', at, isNew: !seen[id] });
    A.ownRows(card).forEach(({ row }) => {
      const c = studentCard(row);
      const who = nameOf(row);
      const opts = (c.options || []).filter((o) => o && o.university);
      const line = (o) => [o.course, o.university].filter(Boolean).join(' at ');
      opts.forEach((o) => {
        if (recent(o.applied)) add(eventId(row._id, 'applied', o.id || line(o)), 'applied', `Application submitted: ${line(o)}`, who, row, o.applied);
        if (recent(o.offer)) add(eventId(row._id, 'offer', o.id || line(o)), 'offer', `Offer received${o.offerType ? ` (${String(o.offerType).toLowerCase()})` : ''}: ${line(o)}`, who, row, o.offer);
        if (recent(o.refused)) add(eventId(row._id, 'refused', o.id || line(o)), 'refused', `Application refused: ${line(o)}`, who, row, o.refused);
      });
      // An older student whose application is on All Students only (answer 68.4): its submission and offer days there.
      const rowLine = [text(row['COURSE NAME']), text(row['UNIVERSITY NAME'])].filter(Boolean).join(' at ') || 'the application';
      const sub = isoDate(row['APPLICATION SUBMISSION DATE']);
      if (!opts.some((o) => o.applied) && recent(sub)) add(eventId(row._id, 'applied', 'row'), 'applied', `Application submitted: ${rowLine}`, who, row, sub);
      const off = isoDate(row['OFFER RECEIVED DATE']);
      if (!opts.some((o) => o.offer) && recent(off)) add(eventId(row._id, 'offer', 'row'), 'offer', `Offer received: ${rowLine}`, who, row, off);
      // Payment, CAS and visa: that it happened, never the day (at is empty, so the bell shows no "when").
      if (recent(firstDay(row, ['PAYMENT DATE', '2ND INSTALLMENT DATE', '3RD INSTALLMENT DATE', '4TH INSTALLMENT DATE']))) add(eventId(row._id, 'paid'), 'paid', 'Payment made', who, row, '');
      if (recent(isoDate(row['CAS RECEIVED DATE']))) add(eventId(row._id, 'cas'), 'cas', 'CAS issued', who, row, '');
      if (recent(isoDate(row['VISA RECEIVED DATE']))) add(eventId(row._id, 'visa'), 'visa', 'Visa received', who, row, '');
      else if (recent(isoDate(row['VISA REFUSED DATE']))) add(eventId(row._id, 'visa-refused'), 'visa-refused', 'Visa refused', who, row, '');
    });
    if (u.agentOwner === true) {
      const reqs = (card.agentPayments && Array.isArray(card.agentPayments.requests)) ? card.agentPayments.requests : [];
      reqs.forEach((r) => {
        if (!r || !TASK_ID.test(String(r.id || '')) || !r.decidedAt || !['Paid', 'Refused', 'Waiting'].includes(r.status)) return;
        if (!recent(String(r.decidedAt).slice(0, 10))) return;
        add(eventId('pay', r.id, r.decidedAt), 'payment-request', `NIEC answered your payment request: ${r.status === 'Waiting' ? 'still waiting' : r.status.toLowerCase()}`, '', null, String(r.decidedAt));
      });
    }
    // Newest first: the events with a day by that day; those without (payment, CAS, visa) after the new ones of the same read state.
    return out.sort((a, b) => (b.isNew - a.isNew) || String(b.at).localeCompare(String(a.at))).slice(0, 200);
  }

  // "Closing soon" (round 6, research idea 7): the apply-by dates Universities knows for the agent's own students' waiting courses, in
  // the next 21 days, soonest first (agent-closing.js). Every team member reads it: it holds no money, partner or payment, CAS or visa.
  function closingOf(card) {
    if (!facts) return [];
    try {
      const all = cards.all();
      return closingSoon({ rows: A.ownRows(card), cardOf: (row) => all[row._id] || null, universities: facts.all(), now: now(), nameOf });
    } catch (e) { return []; }
  }

  function todayAnswer(u, card) {
    return {
      today: today(), name: u.name, totals: {}, kind: 'agent', title: card.name, tagline: '', mockTeam: false, appTeam: false,
      branchTeam: 'agent', agent: true, agentName: card.name, tiles: [], missing: null, waiting: 0, sections: [], readOnly: false,
      contact: A.contactFor(card), waitingOnYou: waitingOnYou(card), closingSoon: closingOf(card),
    };
  }
  function tasksAnswer(u, card) {
    const list = allTasks(u, card);
    const keep = list.filter((t) => !t.done || t.unread > 0);
    const rest = list.filter((t) => !keep.includes(t)).slice(0, Math.max(0, 300 - keep.length));
    return { tasks: [...keep, ...rest], notices: bellEvents(u, card), today: today(), mineFrom: { teams: [card.name], allTeams: 0, ownChosen: false, choices: [] }, noOwnTeam: [], canAssign: false, seesAll: false, me: u.name, headLabel: 'NIEC', isHead: false, teams: teamsFor(card), handTeams: [] };
  }

  // ---- the Dashboard: a branch's, of the agent's own students (branch-insights.js) ----
  function dashboardAnswer(u, card) {
    const wb = getWorkbook();
    const all = cards.all();
    const sheets = wb ? wb.sheets.filter((s) => !s.hidden) : [];
    // Round 15 (answer 84): a deferred student's work is split between its two intakes by the day it moved, as on a branch's Dashboard
    // (portal-api.js movedOf); with `moved: null` the old intake's offer and visa were counted in the new one and the old lost them.
    const list = A.ownRows(card).map(({ sheet, row }) => { const c = all[row._id] || {}; return { id: row._id, name: nameOf(row), row, card: c, apps: portal.applicationsOf(row, c), intake: text(sheet.name), moved: portal.movedOf(c) }; });
    let cur = portal.workedIntake();
    if (cur && !list.some((s) => s.intake === text(cur.name))) { const held = sheets.filter((sh) => list.some((s) => s.intake === text(sh.name))); if (held.length) cur = Teams.newestSheet(held); }
    const made = branchInsights(list, today(), [...new Set(sheets.map((sh) => text(sh.name)))], cur ? text(cur.name) : undefined, { agent: true }); // answer 87.2: a mock counts only when saved
    // Only that each step happened (answer 38's rule, decision 2): never the day of a payment, a CAS or a visa.
    const hidden = { paid: '', cas: '', lodged: '', visa: '' };
    made.intakes.forEach((it) => { it.todo = []; if (Array.isArray(it.people)) it.people = it.people.map((p) => ({ ...p, ...hidden })); });
    return { branch: { ...made, branchName: card.name }, kind: 'branch', agent: true, title: card.name, lead: '', name: u.name, today: today(), intake: cur ? cur.name : '', kpis: [], week: [], stages: [], tasks: { open: 0, doneWeek: 0 }, todo: [], upcoming: [], wins: [], waitingOnYou: waitingOnYou(card), closingSoon: closingOf(card) };
  }

  // ---- the student card ----
  const isAnswered = (o) => OPTION_ANSWERS.some((k) => text(o && o[k]));
  const shortlisted = (card) => (card.options || []).filter((o) => o && !isAnswered(o));
  // An open request this agent made to submit applications, and the courses it named.
  const applyRequests = (card, c) => { const mine = A.peopleOf(card); return (c.tasks || []).filter((t) => isFrom(t, mine) && String(t.text || '').includes(APPLY_LEAD)); };
  const courseLine = (o) => [o.course, o.university].filter(Boolean).join(' at ');
  function cardAnswer(u, card, found) {
    const { sheet, row } = found;
    const c = studentCard(row);
    const mine = A.peopleOf(card);
    const seen = cards.seenBy(u.username);
    const tasks = agentTasks(card, row).map((t) => shapeTask(u, card, found, t, seen));
    const shown = Teams.stageRowFor(u, row);
    const columns = (sheet.columns || []).filter((col) => Object.prototype.hasOwnProperty.call(shown, col) && !Teams.STAGE_TAB_COLUMNS.includes(col) && col !== Teams.PARTNER && !Teams.AGENT_HIDDEN.has(col));
    const profile = Object.fromEntries(Object.entries(c.profile || {}).filter(([k]) => !/^source/i.test(k)));
    const notes = (c.notes || []).filter((n) => n && (A.fromAgent(n.by, card, mine) || n.kind === 'stage') && n.kind !== 'try')
      .map((n) => ({ id: n.id, at: n.at, by: n.by, kind: n.kind, text: A.fromAgent(n.by, card, mine) ? n.text : partnerFree(n.text, row) }));
    const options = (c.options || []).map((o) => { const { partner, ...rest } = o || {}; return rest; });
    const prog = progressOf(row, text(row[STATUS]));
    const r = prog.reached;
    const d = prog.direct;
    const docs = A.agentDocList(row._id, card);
    // Round 5 (Maya Pandey's card read "Documents uploaded" with 1 of 7 sent): the step is ticked only when every required type of the
    // Application tab holds a file (answer 34's fixed types; decision 2, only what is saved). Each type counts once, however many files.
    const docsHave = new Set(docs.map((x) => x.key).filter((k) => AGENT_DOC_TYPES.some((t) => t.key === k))).size;
    const requests = applyRequests(card, c);
    const asked = new Set(requests.filter((t) => !t.done).flatMap((t) => String(t.text).split('\n').map((l) => l.replace(/^\d+\.\s*/, '').trim())));
    const waiting = shortlisted(c);
    const applied = Boolean(d.applied) || (c.options || []).some((o) => text(o && o.applied));
    return {
      student: { id: row._id, sheetId: sheet.id, intake: sheet.name, name: portal.nameOf(row) || 'Student with no name yet', stage: text(row[STATUS]), university: text(row['UNIVERSITY NAME']), course: text(row['COURSE NAME']), email: text(row.EMAIL), phone: text(row['CONTACT NUMBER']), source: '', color: '', remarks: '', columns, row: Object.fromEntries(columns.map((col) => [col, shown[col] ?? ''])) },
      card: { profile, notes, tasks, options, messages: [], extraMocks: [], medical: {} },
      // Answer 87.1 (11 Dec 2026): the student's mock bookings as the booking saved them (day, time, with whom) and their state, read only;
      // only for this agent's own student (the caller found it with A.ownRow). No feedback, result or who answered.
      checks: [], mockInfo: (() => { try { const mt = mockTeam(); return mt && mt.forAgentRow ? mt.forAgentRow(row) : []; } catch (e) { return []; } })(),
      steps: { paid: Boolean(r.paid), casAsked: Boolean(r.cas), cas: Boolean(r.cas), lodged: Boolean(r.lodged), visa: Boolean(r.visa) },
      // Each application's status history (round 2, research idea 6): only the events saved (decision 2), and for payment, CAS and visa
      // only that they happened, never their days (as the agent's Dashboard, answer 38's rule).
      saved: { paid: Boolean(d.paid), cas: Boolean(d.cas), visa: Boolean(d.visa), refused: !d.visa && Boolean(text(row['VISA REFUSED DATE']) || text(row[STATUS]) === 'Visa Rejected') },
      tabs: Teams.cardTabs(u, row, false),
      // Round 15 (answer 84): where a deferred student came from and when, for the card's line on top ("Deferred from ... to ... on ..."),
      // as every team's card shows it; null for every other student. Only the intakes and the day: no Defer Offer day.
      deferral: (() => { const d = Fields.deferredOf(row); return d ? { from: text(d.from), to: text(d.to), on: text(d.on) } : null; })(),
      documents: docs,
      can: { edit: false, agent: true, owner: u.agentOwner === true, note: true, removeAnyNote: false, source: false, cols: [], assign: true, sendCourses: true, withdraw: false, reasons: [], removeAnyTask: false, myTeams: ['agent'], readOnly: false, intake: false },
      // The agent's steps (answer 84): each ticked only by what is saved (decision 2): the student added, a course shortlisted, every required document
      // type of the Application tab sent (docsSent of docsNeeded), the application submission asked for.
      // A student NIEC has already applied for (a saved submission day, on the card or on All Students) has had both steps done.
      agentSteps: { added: true, shortlisted: (c.options || []).length > 0 || applied, documents: docsHave === AGENT_DOC_TYPES.length, docsSent: docsHave, docsNeeded: AGENT_DOC_TYPES.length, docsAsked: docsAskedOf(sheet, row, openSheetIds()), requested: requests.length > 0 || applied, applied, ended: ENDED_WORDS[text(row[STATUS])] || '', waiting: waiting.map((o) => ({ id: o.id, line: courseLine(o), asked: asked.has(courseLine(o)) })) },
      taskTeams: teamsFor(card), handTeams: [], assignTeams: [niecTeam(card)],
      taskUnread: Object.fromEntries(tasks.filter((t) => t.unread > 0).map((t) => [t.id, t.unread])),
      me: { name: u.name, role: 'agent', branches: [] }, event: null, mail: null, today: today(), contact: A.contactFor(card),
    };
  }

  // ---- writing on the card ----
  async function bodyOf(req, res, max = 32 * 1024) {
    try { return (await readJSONBody(req, max)) || {}; } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return null; }
  }
  const record = (req, u, card, action, line) => activity.record(req, u, action, { app: 'Agent portal', changes: [`${u.name} (agent ${card.name}): ${line}`] });
  async function cardWrite(req, res, u, card, found, part, sub, del) {
    const rowId = found.row._id;
    const who = nameOf(found.row);
    const answer = () => sendJSON(res, 200, { ok: true, card: cardAnswer(u, card, A.ownRow(card, rowId)).card });
    if (part === 'notes' && !sub) {
      const body = await bodyOf(req, res); if (!body) return true;
      const words = TextCase.note(text(body.text).slice(0, 2000));
      if (!words) { sendJSON(res, 400, { error: 'Write the note.' }); return true; }
      if (A.overLimit(card, 'note')) return A.tooMuch(res, 'note');
      const out = cards.addNote(rowId, { text: words, kind: 'note' }, A.signed(u, card));
      if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
      A.counted(card, 'note');
      record(req, u, card, 'Edited student card', `${who}: added a note`);
      answer();
      return true;
    }
    if (part === 'notes' && sub && del) {
      // A note by whoever wrote it (answer 61): the agent removes its own person's note only.
      const n = (studentCard(found.row).notes || []).find((x) => x.id === sub);
      if (!n || n.by !== A.signed(u, card)) { sendJSON(res, 403, { error: 'Only the person who wrote a note removes it.' }); return true; }
      const out = cards.removeNote(rowId, sub, n.by);
      if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
      record(req, u, card, 'Edited student card', `${who}: removed a note`);
      answer();
      return true;
    }
    if (part === 'tasks' && !sub) {
      // A task to NIEC (answer 76.7: Admin while Business Development is off). Never to a team the agent names.
      const body = await bodyOf(req, res); if (!body) return true;
      if (text(body.team) !== NIEC) { sendJSON(res, 400, { error: 'Your tasks go to NIEC.' }); return true; }
      const tag = AGENT_KINDS.includes(text(body.tag)) ? text(body.tag) : 'other';
      const words = TextCase.note(text(body.text).slice(0, 2000));
      if (!words) { sendJSON(res, 400, { error: 'Write what you need.' }); return true; }
      if (A.overLimit(card, 'request')) return A.tooMuch(res, 'request');
      const out = portal.agentTask(req, rowId, `Request from the agent ${card.name}: ${words}`, tag);
      if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
      A.counted(card, 'request');
      answer();
      return true;
    }
    if (part === 'tasks' && sub) {
      const task = agentTasks(card, found.row).find((t) => t.id === sub);
      if (!task) { sendJSON(res, 404, { error: 'No such task.' }); return true; }
      const body = await bodyOf(req, res); if (!body) return true;
      const forAgent = isFor(task, card);
      const by = A.signed(u, card);
      if (del) {
        // Whoever gave a task removes it (answer 61): the agent its own logins' tasks to NIEC, never NIEC's task for it.
        if (forAgent) { sendJSON(res, 403, { error: 'Only NIEC removes a task it gave you.' }); return true; }
        const said = (task.comments || []).filter((c) => text(c.text)).map((c) => `${c.by || 'Someone'}: ${text(c.text)}`);
        cards.addNote(rowId, { kind: 'note', text: `Task removed by ${by} (given by ${task.by || 'someone'} to NIEC${task.done ? ', it was done' : ''}): ${task.text}${said.length ? `\nUpdates: ${said.join(' | ')}` : ''}`.slice(0, 3900) }, 'Student Recruit 360 (automatic)');
        const out = cards.removeTask(rowId, sub, by);
        if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
        record(req, u, card, 'Removed a task', `${who}: removed the task for NIEC`);
        answer();
        return true;
      }
      if (body.seen) { cards.markSeen(u.username, [task.id]); sendJSON(res, 200, { ok: true }); return true; }
      if (body.comment !== undefined) {
        const words = TextCase.note(text(body.comment).slice(0, 2000));
        if (!words) { sendJSON(res, 400, { error: 'Write your reply.' }); return true; }
        if (A.overLimit(card, 'reply')) return A.tooMuch(res, 'reply');
        const out = cards.commentTask(rowId, task.id, words, by);
        if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
        A.counted(card, 'reply');
        cards.markSeen(u.username, [task.id]);
        record(req, u, card, 'Task comment', `${who}: replied on the task: ${words.slice(0, 120)}`);
        answer();
        return true;
      }
      if (body.done !== undefined || body.finishState) {
        // Mark as done (answer 8: the "Mark as done?" window shows what is written; only words are, as a reply): a task NIEC gave the agent.
        if (!forAgent) { sendJSON(res, 403, { error: 'NIEC marks your task as done when it is done.' }); return true; }
        if (body.finishState) { sendJSON(res, 200, { state: { today: today(), sheet: {} } }); return true; }
        if (!body.done) { sendJSON(res, 403, { error: 'Ask NIEC to open the task again.' }); return true; }
        if (task.done) { sendJSON(res, 409, { error: 'This is marked as done already.' }); return true; }
        const f = body.finish && typeof body.finish === 'object' ? body.finish : null;
        if (!f) { sendJSON(res, 400, { error: 'Say what was done first.' }); return true; }
        const words = TextCase.note(text(f.note).slice(0, 2000));
        if (body.preview) { sendJSON(res, 200, { preview: { changes: [], options: [], warnings: [], kept: [], note: words } }); return true; }
        if (words) {
          if (A.overLimit(card, 'reply')) return A.tooMuch(res, 'reply');
          const c = cards.commentTask(rowId, task.id, words, by);
          if (c.error) { sendJSON(res, 400, { error: c.error }); return true; }
          A.counted(card, 'reply');
        }
        const out = cards.setTask(rowId, task.id, true, by);
        if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
        record(req, u, card, 'Task', `${who}: marked as done: ${String(task.text).slice(0, 120)}`);
        answer();
        return true;
      }
      sendJSON(res, 403, { error: 'Your account cannot change this task.' });
      return true;
    }
    if (part === 'options') {
      if (sub && del) {
        // A course the agent's own logins shortlisted, with nothing given or recorded on it yet.
        const o = (studentCard(found.row).options || []).find((x) => x.id === sub);
        if (!o) { sendJSON(res, 404, { error: 'No such course on the list.' }); return true; }
        if (isAnswered(o)) { sendJSON(res, 400, { error: 'NIEC is working on this course already: ask NIEC with a task.' }); return true; }
        if (!A.fromAgent(o.addedBy, card, A.peopleOf(card))) { sendJSON(res, 403, { error: 'NIEC shortlisted this course: ask NIEC with a task.' }); return true; }
        const out = cards.removeOption(rowId, sub, A.signed(u, card));
        if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
        record(req, u, card, 'Edited student card', `${who}: took ${courseLine(o)} off the shortlist`);
        answer();
        return true;
      }
      if (sub) { sendJSON(res, 403, { error: 'NIEC records the applications and offers.' }); return true; }
      const body = await bodyOf(req, res); if (!body) return true;
      // A course from Universities: the university, the course, its level and intake. Never a partner, a day or an answer.
      const lists = caseLists();
      const pick = { universityId: text(body.universityId).slice(0, 40), university: TextCase.proper(text(body.university).slice(0, 200), 'title', lists && lists.university), course: TextCase.proper(text(body.course).slice(0, 300), 'title', lists && lists.course), level: text(body.level).slice(0, 60), intake: text(body.intake).slice(0, 60) };
      if (!pick.university) { sendJSON(res, 400, { error: 'Choose the university first.' }); return true; }
      if (A.overLimit(card, 'shortlist')) return A.tooMuch(res, 'shortlist');
      const auto = portal.factsForOption(pick);
      const out = cards.addOption(rowId, { ...pick, fee: auto.fee || '', scholarship: auto.scholarship || '', deposit: auto.deposit || '', link: auto.link || '' }, A.signed(u, card));
      if (out.error) { sendJSON(res, out.duplicate ? 409 : 400, { error: out.error }); return true; }
      A.counted(card, 'shortlist');
      record(req, u, card, 'Edited student card', `${who}: shortlisted ${courseLine(out.option)}`);
      sendJSON(res, 200, { ok: true, card: cardAnswer(u, card, A.ownRow(card, rowId)).card, option: (({ partner, ...rest }) => rest)(out.option) });
      return true;
    }
    sendJSON(res, 403, { error: 'NIEC changes this. Ask NIEC with a task.' });
    return true;
  }

  // ---- Request application submission (answer 84): one task to NIEC with the courses chosen from the shortlist ----
  async function applyRequest(req, res, u, card, found) {
    const body = await bodyOf(req, res); if (!body) return true;
    const c = studentCard(found.row);
    const ended = ENDED_WORDS[text(found.row[STATUS])];
    if (ended) { sendJSON(res, 409, { error: ended }); return true; }
    const waiting = shortlisted(c);
    if (!waiting.length) { sendJSON(res, 400, { error: 'Shortlist a course first: press Find course.' }); return true; }
    const ids = Array.isArray(body.options) ? body.options.map(String) : [];
    const chosen = waiting.filter((o) => ids.includes(String(o.id)));
    if (!chosen.length) { sendJSON(res, 400, { error: 'Choose at least one shortlisted course.' }); return true; }
    if (body.confirmed !== true) { sendJSON(res, 400, { error: 'Check the courses and confirm first.' }); return true; }
    const lines = chosen.map((o) => courseLine(o));
    const open = new Set(applyRequests(card, c).filter((t) => !t.done).flatMap((t) => String(t.text).split('\n').map((l) => l.replace(/^\d+\.\s*/, '').trim())));
    const again = lines.filter((l) => open.has(l));
    if (again.length) { sendJSON(res, 409, { error: `You have asked for ${again.join(', ')} already: NIEC is on it.` }); return true; }
    if (A.overLimit(card, 'request')) return A.tooMuch(res, 'request');
    const words = `${APPLY_LEAD}\n${lines.map((l, i) => `${i + 1}. ${l}`).join('\n')}${text(body.note) ? `\nThe agent wrote: ${TextCase.note(text(body.note).slice(0, 600))}` : ''}`;
    const out = portal.agentTask(req, found.row._id, `Request from the agent ${card.name}: ${words}`, 'application');
    if (out.error) { sendJSON(res, 400, { error: out.error }); return true; }
    A.counted(card, 'request');
    record(req, u, card, 'Gave a task', `${nameOf(found.row)}: asked NIEC to submit the application for ${lines.join('; ')}`);
    sendJSON(res, 200, { ok: true, card: cardAnswer(u, card, A.ownRow(card, found.row._id)).card });
    return true;
  }

  // ---- the shared addresses, for an agent's login (server.js agentGate) ----
  // Returns true when it answered.
  async function handle(req, res, urlPath) {
    const u = req.user;
    const card = cardFor(u);
    const shared = urlPath === '/api/today' || urlPath === '/api/tasks' || urlPath === '/api/tasks/unread' || urlPath === '/api/tasks/seen' || urlPath === '/api/my-dashboard'
      || /^\/api\/cards\//.test(urlPath) || /^\/api\/agent\/students\/[\w-]{1,64}\/apply$/.test(urlPath);
    if (!shared) return false;
    if (!card) { sendJSON(res, 403, { error: 'Your company is not set up yet. Please contact your account manager at NIEC.' }); return true; }
    if (req.method === 'GET') {
      if (urlPath === '/api/today') { sendJSON(res, 200, todayAnswer(u, card)); return true; }
      if (urlPath === '/api/tasks') { sendJSON(res, 200, tasksAnswer(u, card)); return true; }
      if (urlPath === '/api/tasks/unread') { sendJSON(res, 200, { count: allTasks(u, card).reduce((n, t) => n + t.unread, 0) + bellEvents(u, card).filter((n) => n.isNew).length }); return true; }
      if (urlPath === '/api/my-dashboard') { sendJSON(res, 200, dashboardAnswer(u, card)); return true; }
      const f = urlPath.match(/^\/api\/cards\/([\w-]{1,64})\/files\/([a-z0-9-]{2,48})$/);
      if (f) return A.documentFile(req, res, card, f[1], f[2]);
      const m = urlPath.match(/^\/api\/cards\/([\w-]{1,64})$/);
      if (m) {
        const found = A.ownRow(card, m[1]);
        if (!found) { sendJSON(res, 404, { error: 'This student is not in your list.' }); return true; }
        sendJSON(res, 200, cardAnswer(u, card, found));
        return true;
      }
      sendJSON(res, 404, { error: 'Not found' });
      return true;
    }
    if (req.method !== 'POST') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
    if (urlPath === '/api/tasks/seen') {
      const body = await bodyOf(req, res, 64 * 1024); if (!body) return true;
      const own = new Set(allTasks(u, card).map((t) => t.id));
      const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).filter((x) => TASK_ID.test(x) && own.has(x));
      // The bell's event lines (round 3) are read the same way, only those of this login's own bell.
      const ownEvents = new Set(bellEvents(u, card).map((n) => n.id));
      const events = (Array.isArray(body.notices) ? body.notices.slice(0, 500) : []).map(String).filter((x) => TASK_ID.test(x) && ownEvents.has(x));
      if (ids.length || events.length) cards.markSeen(u.username, [...ids, ...events]);
      sendJSON(res, 200, { ok: true });
      return true;
    }
    const ap = urlPath.match(/^\/api\/agent\/students\/([\w-]{1,64})\/apply$/);
    if (ap) {
      const found = A.ownRow(card, ap[1]);
      if (!found) { sendJSON(res, 404, { error: 'This student is not in your list.' }); return true; }
      return applyRequest(req, res, u, card, found);
    }
    const f = urlPath.match(/^\/api\/cards\/([\w-]{1,64})\/files\/([a-z0-9-]{2,48})$/);
    if (f) return A.documentUpload(req, res, card, f[1], f[2]);
    const m = /^\/api\/cards\/([\w-]{1,64})\/(notes|tasks|options)(?:\/([a-z0-9]{6,32}))?(\/delete)?$/.exec(urlPath);
    if (!m) { sendJSON(res, 403, { error: 'NIEC changes this. Ask NIEC with a task.' }); return true; }
    const found = A.ownRow(card, m[1]);
    if (!found) { sendJSON(res, 404, { error: 'This student is not in your list.' }); return true; }
    return cardWrite(req, res, u, card, found, m[2], m[3], m[4]);
  }

  return { handle, cardAnswer, tasksAnswer, dashboardAnswer, waitingOnYou, APPLY_LEAD };
}

module.exports = { createAgentShared, APPLY_LEAD };
