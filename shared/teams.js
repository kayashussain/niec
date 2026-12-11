// What each account sees and may change on Student Details.
//
//   Admin  sees and changes everything (the owner; nobody else can be given the Admin role).
//   Manager has Admin's rights everywhere (the owner, 4 Dec 2026, answer 35): every student on every sheet, every change, every stage
//          move, the partners and the settings pages Admin sees. One limit: the Manager never changes, locks or removes an Admin
//          account or Admin's password (shared/accounts.js). Before version 1.6 the Manager could only view.
//   Branch (Chitwan, Pokhara) sees and changes every column of the students whose Student Source is that branch.
//   Staff  work in one or more departments (Application, Mock, Follow-up, any mix), in the current (newest)
//          intake, and in an earlier visible one while it still has students at their stage (CARRY_DEPARTMENTS). A person gets the students, the editable columns and the stage moves of every department they hold.
//
// The page uses these rules to show the right students and lock the other cells; the server uses the
// same rules to send each account only its students and to refuse any other change. Used by the page
// (window.TeamRules) and the Student Details server (require).
//
// "who" is { role, departments } (the shape /api/me returns). A plain department name such as
// 'application' is accepted too and means a staff member in that one department.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TeamRules = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  // The branches come from the one list in student-details/card-fields.js (a page loads card-fields.js before this file).
  const BRANCH_LIST = (typeof module === 'object' && module.exports ? require('../student-details/card-fields.js') : self.CardFields).BRANCHES;
  const STATUS = 'APPLICATION STATUS';
  // A row can be coloured (stored on the row as `_color`) so the Follow-up team can flag interested students
  // for Admin. Anyone who can see a student and isn't view only may colour it; it changes no student detail.
  const COLOR = '_color';
  const ROW_COLORS = ['green', 'yellow', 'orange', 'red', 'blue', 'purple', 'grey'];

  // Everything up to NOC Number (the Application Team's part of the sheet), and the Medical Report, which the Application Team books
  // and records too (the owner, 15 Nov 2026).
  const APPLICATION_COLUMNS = [
    'REMARKS', 'STUDENT SOURCE', 'APPLICATION SUBMISSION DATE', 'OFFER RECEIVED DATE',
    'FIRST NAME', 'LAST NAME', 'EMAIL', 'CONTACT NUMBER',
    'UNIVERSITY NAME', 'COURSE NAME', 'RECEIVING PARTNER', 'UNIVERSITY PARTNER',
    'LANGUAGE TEST DATE', 'STUDENT ID', 'NOC', 'NOC NUMBER', 'MEDICAL REPORT',
  ];
  // The mock interviews up to Pre-CAS Interview (the Mock Team's part).
  const MOCK_COLUMNS = [
    'MOCK SCHEDULE 1', 'FEEDBACK 1', 'MOCK SCHEDULE 2', 'FEEDBACK 2',
    'MOCK SCHEDULE 3', 'FEEDBACK 3', 'MOCK SCHEDULE 4', 'FEEDBACK 4', 'PRE CAS INTERVIEW',
  ];

  // The basics of a new student. A person can fill these in on the students their department added
  // (the server marks those rows with `_addedByTeam`), on top of the department's usual columns.
  const NEW_STUDENT_COLUMNS = ['FIRST NAME', 'LAST NAME', 'EMAIL', 'CONTACT NUMBER', 'STUDENT SOURCE', 'REMARKS'];

  // No prototype, so a name like "constructor" or "toString" is never taken for a team.
  const DEPARTMENTS = Object.assign(Object.create(null), {
    application: {
      label: 'Application Team',
      start: 'Application Stage', // the stage a student this department adds starts at
      statuses: ['Application Stage'],
      editable: new Set(APPLICATION_COLUMNS),
    },
    mock: {
      label: 'Mock Team',
      start: 'Mock Stage',
      // Version 1.6 (the owner, 4 Dec 2026): a student the Mock Team moved to PCI Failed stays on its list and its card stays open to it,
      // but makes no work for it: Today (portal-api.js todayFor) skips every stage that left the way (LEFT_STAGES below), and
      // WORK_STATUSES below keeps such a student from holding an earlier intake open for the team.
      statuses: ['Mock Stage', 'PCI Failed'],
      editable: new Set(['REMARKS', ...MOCK_COLUMNS]),
    },
    followup: {
      label: 'Follow-up Team',
      start: 'Inquiry',
      // Its own students (the owner, 4 Dec 2026, answer 40): Inquiry, Defer, Hold and Withdrawn. It moves only Inquiry and Defer students
      // (MOVES below); only Admin brings a student back from Hold or Withdrawn (portal-api.js followAction "return"). It gives tasks only
      // on its own students (followupGivesTask below).
      statuses: ['Inquiry', 'Defer', 'Hold', 'Withdrawn'],
      editable: new Set(['REMARKS']),
    },
    // Business Development (the owner, 10 Dec 2026, CLAUDE.md answer 76): an internal team that grows and follows NIEC's agents. It
    // watches the agents' students (isAgentRow below) on every intake: it sees them, writes notes and gives and takes tasks on them, but
    // moves no stage, edits no profile, adds nobody and never sees the University Partner (answers 68 and 70) or the Payment, CAS and
    // Visa columns. `watch` marks such a team; a person only in watching teams is `watchOnly` (teamOf).
    bd: {
      label: 'Business Development',
      start: '',
      statuses: [],
      editable: new Set(),
      watch: 'agents',
    },
    // A branch works on its own students, whatever their stage: the ones whose Student Source is the branch.
    // They can fill in and change every column (except the Student Source itself, which is what makes the
    // student theirs), and the students they add are tagged with the branch.
  });
  // One branch team for each branch in the list: chitwan, pokhara, palpa, butwal ...
  BRANCH_LIST.forEach((name) => {
    DEPARTMENTS[name.toLowerCase().replace(/[^a-z0-9]+/g, '')] = { label: `${name} Branch`, start: 'Inquiry', statuses: [], editable: new Set(), source: `${name} Branch` };
  });
  DEPARTMENTS.chitwan.deletesOwnInquiry = true; // see canDelete
  const SOURCE = 'STUDENT SOURCE';
  // ---- The University Partner (the owner, 9 Dec 2026, CLAUDE.md answer 68) ----
  // Only Admin, the Manager and the Application Team see a student's University Partner. The Mock Team, every branch (its own students
  // too) and the Follow-up Team are never sent it: not on All Students, the card, a task, Today, a note or a count (withoutStageTabs below
  // strips the column; portal-api.js partnerFree strips the rest). They may still write one on the card (write-only: never shown back).
  const PARTNER = 'UNIVERSITY PARTNER';
  const UNI_COLUMNS = ['UNIVERSITY NAME', 'COURSE NAME', PARTNER];
  const seesPartnerOf = (team) => !team || (!team.readOnly && team.departments.includes('application'));
  const seesPartner = (x) => seesPartnerOf(teamOf(x));
  // Answer 70, point 1 as the owner clarified it (9 Dec 2026: "the admin, the manager and the application team will only know. But we
  // will need to change the university partners ... Don't make it a hard rule"): exactly the accounts that see a student's University
  // Partner change it, Admin, the Manager and the Application Team (canEdit below; the server refuses everyone else). The Mock Team, the
  // branches and the Follow-up Team neither see nor change it.
  const PARTNER_REFUSAL = 'Only Admin, the Manager and the Application Team change the University Partner.';
  const setsPartner = (x) => seesPartner(x);

  // ---- The branches and tasks (answer 70, the owner, 9 Dec 2026: tasks never cross branches) ----
  // The branch team (chitwan, palpa ...) whose student this is: its Student Source is "<Branch> Branch". '' for a student of no branch.
  const isBranchTeam = (id) => Boolean(DEPARTMENTS[id] && DEPARTMENTS[id].source);
  function branchTeamOf(row) {
    const src = String((row && row[SOURCE]) || '').trim();
    if (!src) return '';
    return Object.keys(DEPARTMENTS).find((d) => DEPARTMENTS[d].source && DEPARTMENTS[d].source.toLowerCase() === src.toLowerCase()) || '';
  }
  // A task given to a branch about a student that is not that branch's own (another branch's, or a student of no branch).
  const taskCrossesBranch = (teamId, row) => isBranchTeam(teamId) && branchTeamOf(row) !== teamId;
  // The teams offered in "Who should do it?" (and Reassign) for this student: every team as before, and of the branches only the
  // student's own branch (none for a student of no branch).
  // Business Development is offered only on an agent's student, the only students it works with (answer 76).
  // Business Development is offered only while it is switched on (answer 76.7) and only on agents' students (answer 76).
  const taskTeamsForRow = (list, row) => (list || []).filter((t) => (!isBranchTeam(t.id) || t.id === branchTeamOf(row)) && (!isWatchTeam(t.id) || (process.env.SR360_BD === 'on' && isAgentRow(row))));
  // ---- The agents' students (answer 76, 10 Dec 2026) ----
  // An agent's student is one whose Receiving Partner names an agent (any name that is not the head office or a branch), or whose
  // Student Source is "Agent" (its "Where exactly" names the agent): the recognition the Agents page has always counted by (portal-api.js
  // partnerPerformance). The server replaces the test below with the full one (setAgentOf: the other spellings of an agent card, the
  // names marked "Not an agent", the card's Where exactly); a page only ever receives the rows the server chose. The answer is the
  // agent's name ('' for a student of no agent; 'Agent' for an Agent source with no name yet).
  const OFFICE_NAMES = new Set(['head office', ...BRANCH_LIST.flatMap((b) => [b.toLowerCase(), `${b.toLowerCase()} branch`])]);
  function defaultAgentOf(row) {
    const rp = String((row && row['RECEIVING PARTNER']) || '').replace(/\s+/g, ' ').trim();
    if (rp && !OFFICE_NAMES.has(rp.toLowerCase())) return rp;
    return String((row && row[SOURCE]) || '').trim().toLowerCase() === 'agent' ? 'Agent' : '';
  }
  let agentOfRow = defaultAgentOf;
  const setAgentOf = (fn) => { agentOfRow = typeof fn === 'function' ? fn : defaultAgentOf; };
  const agentOf = (row) => { try { return String(agentOfRow(row) || ''); } catch (e) { return ''; } };
  const isAgentRow = (row) => Boolean(row) && agentOf(row) !== '';
  // ---- An agent's own login on the portal's own pages (the owner, 10 Dec 2026, CLAUDE.md answer 84) ----
  // The agent's Today, Dashboard, All Students and student card are the pages a branch has, scoped to the agent's own students. The
  // server tells these rules which students are the login's own (setAgentLogin, agent-portal.js sameAgent); until it does, a server
  // shows an agent no student at all. A page only ever receives the rows the server chose, so in the browser every row it holds is shown.
  const IN_BROWSER = !(typeof module === 'object' && module.exports);
  let agentLoginSees = null;
  const setAgentLogin = (fn) => { agentLoginSees = typeof fn === 'function' ? fn : null; };
  const agentSeesRow = (user, row) => { if (!row) return false; if (!agentLoginSees) return IN_BROWSER; try { return Boolean(agentLoginSees(user, row)); } catch (e) { return false; } };
  // The columns an agent is never sent, besides the Payment, CAS and Visa columns and the University Partner (answers 68, 70, 76, 84):
  // who received the student, the Student Source, NIEC's Remarks and the Mock Team's feedback.
  const AGENT_HIDDEN = new Set(['RECEIVING PARTNER', 'STUDENT SOURCE', 'REMARKS', 'FEEDBACK 1', 'FEEDBACK 2', 'FEEDBACK 3', 'FEEDBACK 4']);
  const isWatchTeam = (id) => Boolean(DEPARTMENTS[id] && DEPARTMENTS[id].watch);
  const BRANCH_TASK_REFUSAL = "A task about a student goes only to the student's own branch: tasks never go to another branch.";
  // A student's Student Source moved from one branch to another branch (Palpa Branch to Chitwan Branch): only Admin, for a real mistake.
  // Into a branch from a source that is not a branch, or out of a branch to one that is not, stays as answer 64 allows.
  const isBranchSource = (v) => /\S\s+branch$/i.test(String(v || '').trim());
  function branchMoveRefusal(x, from, to) {
    const a = String(from || '').trim(); const b = String(to || '').trim();
    if (!isBranchSource(a) || !isBranchSource(b) || a.toLowerCase() === b.toLowerCase() || isAdmin(x)) return '';
    return `This student is ${a}'s. A student is not moved from one branch to another branch (${a} to ${b}): only Admin does that, for a real mistake. Ask Admin.`;
  }

  // The stage moves a department may make. Follow-up can't move students on.
  const MOVES = [
    // Moving on with any of these blank asks "are you sure?" first.
    // A student cannot leave Application without the university and course, the day it was applied and the offer: otherwise nobody can
    // tell where the student is going (the owner, 18 Nov 2026). The other application columns still ask "are you sure?".
    { dept: 'application', from: 'Application Stage', to: 'Mock Stage', mustFill: ['UNIVERSITY NAME', 'COURSE NAME', 'APPLICATION SUBMISSION DATE', 'OFFER RECEIVED DATE'],
      warnIfBlank: APPLICATION_COLUMNS.filter((c) => c !== 'REMARKS' && !['UNIVERSITY NAME', 'COURSE NAME', 'APPLICATION SUBMISSION DATE', 'OFFER RECEIVED DATE'].includes(c)) },
    // Moving on is refused until the mocks held are written up (see mockReady): one mock is enough when the Pre-CAS is done (the owner,
    // 15 Nov 2026: a student who passed after one mock waited for four dates and four feedbacks).
    { dept: 'mock', from: 'Mock Stage', to: 'Payment Stage', ready: (row) => mockReady(row) },
    // Version 1.6 (the owner, 4 Dec 2026): a student who failed the pre-CAS interview ends at PCI Failed, only with the Pre-CAS
    // Interview recorded as Fail (stageNeeds, the same for everyone). Recording Fail never moves the stage by itself.
    { dept: 'mock', from: 'Mock Stage', to: 'PCI Failed' },
    // (No move back: the Application Team moves a student to Mock Stage, Defer, Withdrawn or Hold, the Mock Team to Payment Stage, Defer, Withdrawn or Hold: the owner, 25 Nov 2026.
    // Replaced by answer 98 (11 Dec 2026): these two teams move to every stage, forward or back (movesEveryStage below); their entries
    // here now only give the "are you sure?" question of the move.)
    // The Follow-up Team moves its own students on: an inquiry who decides goes to the Application Team; a student who waits goes to
    // Defer and comes back; one who stops goes to Withdrawn (the owner, 15 Nov 2026: every move waited for Admin).
    // A student who stops, waits or is put on hold can be moved by the team that has them (the owner, 18 Nov 2026: a student whose
    // universities all refused had no way out of Application Stage, and one who withdrew after Mock stayed there with open tasks).
    ...['application', 'mock'].flatMap((dept) => ['Application Stage', 'Mock Stage'].filter((from) => dept === 'application' ? true : from === 'Mock Stage').flatMap((from) => ['Defer', 'Withdrawn', 'Hold'].map((to) => ({ dept, from, to })))),
    { dept: 'followup', from: 'Inquiry', to: 'Application Stage' },
    { dept: 'followup', from: 'Inquiry', to: 'Defer' },
    { dept: 'followup', from: 'Inquiry', to: 'Withdrawn' },
    { dept: 'followup', from: 'Defer', to: 'Inquiry' },
    { dept: 'followup', from: 'Defer', to: 'Application Stage' },
    { dept: 'followup', from: 'Defer', to: 'Withdrawn' },
  ];
  // What is still missing before a Mock Stage student goes to Payment: at least one mock with its feedback, a feedback for every
  // mock held, and the Pre-CAS interview passed.
  function mockReady(row) {
    const missing = [];
    const held = [1, 2, 3, 4].filter((n) => !isBlank(row[`MOCK SCHEDULE ${n}`]));
    if (!held.length) missing.push('MOCK SCHEDULE 1', 'FEEDBACK 1');
    held.forEach((n) => { if (isBlank(row[`FEEDBACK ${n}`])) missing.push(`FEEDBACK ${n}`); });
    if (isBlank(row['PRE CAS INTERVIEW'])) missing.push('PRE CAS INTERVIEW');
    return { missing, failed: String(row['PRE CAS INTERVIEW'] || '').trim().toLowerCase() === 'fail' };
  }

  // Every stage a student can be at, in the order of the Application Status dropdown. Version 1.6: this is the one list of the stages;
  // the page (app.js), the server and the other lists below read it, so they can no longer drift apart (the owner, 4 Dec 2026).
  // PCI Failed (the pre-CAS interview failed) sits after Mock Stage, where it happens.
  const ALL_STATUSES = ['Inquiry', 'Application Stage', 'Mock Stage', 'PCI Failed', 'Payment Stage', 'CAS Stage', 'Visa Lodge', 'Visa Issued', 'Visa Rejected', 'Defer', 'Hold', 'Withdrawn'];
  // The Application Team and the Mock Team also follow students up: a student at any stage they can see may say they will not go on
  // (the owner, 7 Dec 2026: "from Inquiry to Withdrawn, from Application Stage to Withdrawn"). They move any such student to Withdrawn,
  // and to nothing else they could not move before; the page asks why and what the student said and shows it before it is written
  // (portal-api.js teamWithdraw). Afterwards the student is the Follow-up Team's own (answer 41), as for any Withdrawn student.
  const WITHDRAW_DEPARTMENTS = ['application', 'mock'];
  WITHDRAW_DEPARTMENTS.forEach((dept) => ALL_STATUSES.filter((from) => from !== 'Withdrawn').forEach((from) => {
    if (!MOVES.some((m) => m.dept === dept && m.from === from && m.to === 'Withdrawn')) MOVES.push({ dept, from, to: 'Withdrawn' });
  }));
  // Whether this account moves students to Withdrawn from All Students and the card with the reason window (not Admin, a branch alone
  // or the Follow-up Team, which keep their own ways). `row` (optional): a student already at Withdrawn cannot be moved there again.
  const WITHDRAW_BY_WINDOW = 'Choose Withdrawn in Application Status: it asks the reason and what the student said before the move is saved.';
  function withdrawsAny(x, row = null) {
    const team = teamOf(x);
    if (!team || team.readOnly || !team.departments.some((d) => WITHDRAW_DEPARTMENTS.includes(d))) return false;
    return !row || String(row[STATUS] || '').trim() !== 'Withdrawn';
  }
  // The way through, in order (the Dashboard's pipeline, the card's journey).
  const LINE_STAGES = ['Inquiry', 'Application Stage', 'Mock Stage', 'Payment Stage', 'CAS Stage', 'Visa Lodge', 'Visa Issued'];
  // Off the way: the student left it, for good or for now (the Dashboard's "left" list; the card asks why).
  const LEFT_STAGES = ['Visa Rejected', 'PCI Failed', 'Defer', 'Hold', 'Withdrawn'];
  // Ended for good: nothing more is recorded for the student (no application, no offer). Visa Issued is the good end.
  const ENDED_STAGES = ['Withdrawn', 'Visa Rejected', 'PCI Failed'];
  // A team's stages that make work for it: its stages but the ended ones (the Mock Team keeps its PCI Failed students on its list,
  // with nothing to do for them).
  const WORK_STATUSES = (dept) => (DEPARTMENTS[dept] ? DEPARTMENTS[dept].statuses.filter((s) => !ENDED_STAGES.includes(s)) : []);

  // Version 1.6 (strict data, the owner, 4 Dec 2026: "mandatory points so data won't mismatch"): the columns that hold one of a few
  // choices. Anything else is refused by the server, for every account; an empty cell is allowed. (An older NOC "Submitted" stays.)
  // Version 1.6, task J (the owner, 4 Dec 2026, answers 34 to 37): the installments, how each was paid, and the UKVI interview.
  const ORDINALS = ['1st', '2nd', '3rd', '4th'];
  const INSTALLMENTS = [1, 2, 3, 4];
  // The day of each installment: the 1st is the sheet's own Payment Date (no day copied or invented), the others are new columns.
  const INSTALLMENT_DATE = (n) => (n === 1 ? 'PAYMENT DATE' : `${ORDINALS[n - 1].toUpperCase()} INSTALLMENT DATE`);
  const INSTALLMENT_AMOUNT = (n) => `TUITION FEE DEPOSIT(${ORDINALS[n - 1]} Installment)`;
  const PAID_THROUGH = (n) => `PAID THROUGH (${ORDINALS[n - 1].toUpperCase()} INSTALLMENT)`;
  const PAID_THROUGH_CHOICES = ['Flywire', 'Convera', 'Direct Bank Transfer'];
  const CHOICES = {
    [STATUS]: ALL_STATUSES,
    'PRE CAS INTERVIEW': ['Passed', 'Fail'],
    NOC: ['Pending', 'Submitted', 'Received'],
    'MEDICAL REPORT': ['Pending', 'Booked', 'Received'],
    ...Object.fromEntries(INSTALLMENTS.map((n) => [PAID_THROUGH(n), PAID_THROUGH_CHOICES])),
    'UKVI INTERVIEW': ['Yes', 'No'],
    'UKVI INTERVIEW RESULT': ['Pass', 'Fail'],
  };
  // A day that cannot be before another one: [the earlier, the later, the words].
  const DATE_ORDER = [
    ['APPLICATION SUBMISSION DATE', 'OFFER RECEIVED DATE', 'The offer cannot be before the application was submitted'],
    ['CAS REQUESTED DATE', 'CAS RECEIVED DATE', 'The CAS cannot be received before it was requested'],
    ['VISA LODGE DATE', 'VISA RECEIVED DATE', 'The visa cannot be received before it was lodged'],
    // Version 1.6, task J: an installment is not paid before the one before it; a visa is not refused before it was lodged.
    ['PAYMENT DATE', '2ND INSTALLMENT DATE', 'The 2nd Installment cannot be paid before the 1st'],
    ['2ND INSTALLMENT DATE', '3RD INSTALLMENT DATE', 'The 3rd Installment cannot be paid before the 2nd'],
    ['3RD INSTALLMENT DATE', '4TH INSTALLMENT DATE', 'The 4th Installment cannot be paid before the 3rd'],
    ['VISA LODGE DATE', 'VISA REFUSED DATE', 'The visa cannot be refused before it was lodged'],
  ];
  // A real calendar day as YYYY-MM-DD ('' if none): "2026-03-15", or the sheet's older "3/15/2026" (as dashboard-stats.js isoDate).
  function isoDay(v) {
    const s = String(v ?? '').trim();
    const real = (y, m, d) => {
      const t = new Date(Date.UTC(y, m - 1, d));
      return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '';
    };
    let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) return real(+m[1], +m[2], +m[3]);
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
    return m ? real(+m[3], +m[1], +m[2]) : '';
  }
  // A day in the words the portal writes every date in ("1 Sep 2026": the day first, the month in words, so it is never read the
  // wrong way round; app.js displayDate). Used in the refusals here and on the card (cards.js optionProblem), so the page and the
  // server say the same.
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dayWords(v) {
    const d = isoDay(v);
    if (!d) return String(v ?? '').trim();
    const [y, m, day] = d.split('-').map(Number);
    return `${day} ${MONTHS[m - 1]} ${y}`;
  }
  const APPLICATION_PROOF = ['UNIVERSITY NAME', 'COURSE NAME', 'APPLICATION SUBMISSION DATE', 'OFFER RECEIVED DATE'];
  // Where a stage sits on the way: PCI Failed happens at Mock Stage, Visa Rejected after the visa was lodged; -1 off the way (Defer,
  // Hold, Withdrawn, none: a student there may have stopped at any step, so every step a move passes is checked).
  const placeOf = (st) => LINE_STAGES.indexOf({ 'PCI Failed': 'Mock Stage', 'Visa Rejected': 'Visa Lodge' }[st] || st);
  const failedPreCas = (row) => String((row && row['PRE CAS INTERVIEW']) || '').trim().toLowerCase() === 'fail';
  // What a student needs before the stage `to` (from `from`), with their details as they will be saved: the same for every account,
  // Admin included. A stage is not an event: nothing here writes a day; a missing day only refuses the move, and the person fills it in.
  //   Past Application Stage (to Mock Stage or later): the university, course, application day and offer (as the Application Team
  //   always had to). Visa Lodge and later (Visa Issued, Visa Rejected; CAS Issued is no stage since 5 Dec 2026): the CAS received day. Visa Issued: the visa
  //   received day. Visa Rejected: the visa refused day (version 1.6, task J). PCI Failed: the Pre-CAS Interview recorded as Fail.
  //   Past Mock Stage (Payment Stage or later): never with Fail.
  // Moving to Payment Stage, CAS Stage or Visa Lodge without that event's own day stays possible (app.js only warns).
  function stageNeeds(row, to, from = '') {
    to = String(to ?? '').trim(); from = String(from ?? '').trim();
    const out = { missing: [], failed: false, notFail: false };
    if (!to || to === from) return out;
    const t = placeOf(to); const f = placeOf(from);
    const passes = (st) => t >= LINE_STAGES.indexOf(st) && f < LINE_STAGES.indexOf(st);
    const need = [
      ...(passes('Mock Stage') ? APPLICATION_PROOF : []),
      // Answer 77 (the owner, 10 Dec 2026): CAS Stage or later needs the saved Payment Date; a CAS day alone is not the payment.
      ...(t >= LINE_STAGES.indexOf('CAS Stage') ? ['PAYMENT DATE'] : []),
      ...(t >= LINE_STAGES.indexOf('Visa Lodge') ? ['CAS RECEIVED DATE'] : []),
      ...(to === 'Visa Issued' ? ['VISA RECEIVED DATE'] : []),
      ...(to === 'Visa Rejected' ? ['VISA REFUSED DATE'] : []),
    ];
    out.missing = need.filter((c) => (/ DATE$/.test(c) ? !isoDay(row && row[c]) : isBlank(row && row[c])));
    out.failed = passes('Payment Stage') && failedPreCas(row);
    out.notFail = to === 'PCI Failed' && !failedPreCas(row);
    return out;
  }
  // The words for what stageNeeds found ('' when nothing): the server and the page say the same.
  function needsMessage(needs, to) {
    if (needs.notFail) return "This student can't go to PCI Failed: the Pre-CAS Interview is not recorded as Fail.";
    if (needs.failed) return `This student can't go to ${to}: the Pre-CAS Interview is Fail.`;
    if (needs.missing.length) return `This student can't go to ${to} yet. Please fill these first:\n\n• ${needs.missing.map(label).join('\n• ')}`;
    return '';
  }
  // What a stage keeps needing while the student is at it (taking one of them away is refused).
  function heldBy(stage) {
    return [...(placeOf(stage) >= LINE_STAGES.indexOf('CAS Stage') ? ['PAYMENT DATE'] : []), ...(placeOf(stage) >= LINE_STAGES.indexOf('Visa Lodge') ? ['CAS RECEIVED DATE'] : []), ...(stage === 'Visa Issued' ? ['VISA RECEIVED DATE'] : []),
      ...(stage === 'Visa Rejected' ? ['VISA REFUSED DATE'] : []), ...(stage === 'PCI Failed' ? ['PRE CAS INTERVIEW'] : [])];
  }
  // Version 1.6: the check of one student's changed cells, for every account (`before`: the student as stored, `after`: as they will
  // be saved). Only the cells that differ are looked at, so an older row with gaps can still be changed elsewhere. '' or why it is
  // refused, in the words the person reads. Used by the server (server.js: the sheet, Admin's save; portal-api.js: the card, Add
  // student, bulk add) and by the page before it saves (app.js), so both say the same.
  // `kept`: columns an Undo on the card puts back exactly as the server replaced them a moment ago (an older NOC word, an older pair of
  // days). Only the list and the order of the days are not asked of them again; what the stage needs is always checked, so an Undo
  // never clears a day the stage needs now, nor takes the Fail from a PCI Failed student (the review of 4 Dec 2026, fix round 2).
  function rowProblem(before, after, { kept = [] } = {}) {
    before = before || {}; after = after || {};
    const was = (c) => String(before[c] ?? '').trim();
    const now = (c) => String(after[c] ?? '').trim();
    const changed = new Set([...Object.keys(before), ...Object.keys(after)].filter((c) => !c.startsWith('_') && was(c) !== now(c)));
    if (!changed.size) return '';
    const asked = (c) => changed.has(c) && !kept.includes(c); // changed, and not put back as it was
    for (const col of Object.keys(CHOICES)) {
      if (asked(col) && now(col) && !CHOICES[col].includes(now(col))) return `${col === STATUS ? 'The stage' : label(col)} must be one of: ${CHOICES[col].join(', ')} (or empty).`;
    }
    const at = now(STATUS);
    if (changed.has(STATUS)) {
      const said = needsMessage(stageNeeds(after, at, was(STATUS)), at);
      if (said) return said;
    } else if (at) {
      // The stage stays: what it needs may not be taken away.
      const gone = heldBy(at).filter((c) => changed.has(c) && (c === 'PRE CAS INTERVIEW' ? !failedPreCas(after) : !isoDay(after[c])));
      if (gone[0] === 'PRE CAS INTERVIEW') return 'The student is at PCI Failed: the Pre-CAS Interview stays Fail. Move the student to another stage first.';
      if (gone.length) return `The student is at ${at}: the ${label(gone[0])} is needed there. Correct it instead of clearing it, or move the student to another stage first.`;
    }
    for (const [early, late, words] of DATE_ORDER) {
      if (!asked(early) && !asked(late)) continue;
      const a = isoDay(after[early]); const b = isoDay(after[late]);
      if (a && b && b < a) return `${words}: ${label(late)} ${dayWords(b)} is before ${label(early)} ${dayWords(a)}.`;
    }
    // Version 1.6, task J (answer 37): the Interview Result is asked only with a UKVI interview (Yes).
    if ((asked('UKVI INTERVIEW RESULT') || asked('UKVI INTERVIEW')) && now('UKVI INTERVIEW RESULT') && now('UKVI INTERVIEW') !== 'Yes') {
      return 'The UKVI Interview Result is kept only when the UKVI Interview is Yes.';
    }
    // Version 1.6, task J (answer 37): a visa is received or refused, never both.
    if ((asked('VISA RECEIVED DATE') || asked('VISA REFUSED DATE')) && isoDay(after['VISA RECEIVED DATE']) && isoDay(after['VISA REFUSED DATE'])) {
      return 'A visa is received or refused, not both: clear the Visa Received Date or the Visa Refused Date.';
    }
    // The full check of version 1.6 (finding 12): what the card's Visa window never allows is refused on All Students too. Pass is
    // followed by the visa received, Fail by the visa refused (answer 37); nothing here moves a stage or fills in a day.
    if (['UKVI INTERVIEW', 'UKVI INTERVIEW RESULT', 'VISA RECEIVED DATE', 'VISA REFUSED DATE'].some(asked) && now('UKVI INTERVIEW') === 'Yes') {
      if (now('UKVI INTERVIEW RESULT') === 'Pass' && isoDay(after['VISA REFUSED DATE'])) return 'The UKVI Interview Result is Pass, so the visa cannot have a Visa Refused Date: clear the Visa Refused Date, or change the result to Fail.';
      if (now('UKVI INTERVIEW RESULT') === 'Fail' && isoDay(after['VISA RECEIVED DATE'])) return 'The UKVI Interview Result is Fail, so the visa cannot have a Visa Received Date: clear the Visa Received Date, or change the result to Pass.';
    }
    return '';
  }

  const isBlank = (v) => String(v ?? '').trim() === '';
  // A column's name as the sheet shows it, for the messages people read ("Student ID", "Pre-CAS Interview").
  const SHOWN_AS = {
    'APPLICATION SUBMISSION DATE': 'Application Submitted', 'OFFER RECEIVED DATE': 'Offer Received', 'CONTACT NUMBER': 'Contact Number (WhatsApp)',
    'LANGUAGE TEST DATE': 'Language Test', 'PRE CAS INTERVIEW': 'Pre-CAS Interview', 'E-VISA': 'E-Visa',
    'UKVI INTERVIEW': 'UKVI Interview', 'UKVI INTERVIEW RESULT': 'UKVI Interview Result',
    ...Object.fromEntries([2, 3, 4].map((n) => [INSTALLMENT_DATE(n), `${ORDINALS[n - 1]} Installment Date`])),
    ...Object.fromEntries(INSTALLMENTS.map((n) => [PAID_THROUGH(n), `Paid Through (${ORDINALS[n - 1]} Installment)`])),
  };
  const KEEP_CAPS = new Set(['ID', 'NOC', 'CAS', 'UK', 'VFS', 'UKVI']);
  const label = (col) => (Object.prototype.hasOwnProperty.call(SHOWN_AS, col) ? SHOWN_AS[col] : '') || col.split(' ').map((w) => (KEEP_CAPS.has(w) ? w : w.charAt(0) + w.slice(1).toLowerCase())).join(' ');

  // Adding a student is not a move (version 1.6, fix round 2, the review of 4 Dec 2026): a student added at a department's own starting
  // stage (Inquiry, Application Stage, Mock Stage) counts as already there, so nothing earlier is asked of them; at any other stage the
  // form must meet what that stage needs. One rule for every account that adds: Admin's Add student and Add many students
  // (portal-api.js addStudent) and a team's Add student (server.js teamSave). So Admin, like the Mock Team, can add a student who comes
  // only for the mock interviews at Mock Stage; nobody is created at PCI Failed, Visa Issued or later.
  const START_STAGES = Object.freeze(ALL_STATUSES.filter((st) => Object.values(DEPARTMENTS).some((d) => d.start === st)));
  function addProblem(row) {
    const at = String((row && row[STATUS]) ?? '').trim();
    return rowProblem({ [STATUS]: START_STAGES.includes(at) ? at : '' }, row || {});
  }
  // The stages Add student offers (Admin): the ones a new student can start at with what the form holds.
  const ADD_STAGES = ALL_STATUSES.filter((st) => !addProblem({ [STATUS]: st }));

  // Normalises "who" into { role: 'admin' | 'manager' | 'staff', departments: [known department names] }.
  function who(x) {
    if (!x) return { role: 'staff', departments: [] };
    let role = typeof x === 'string' ? x : x.role;
    if (role === 'ceo') role = 'manager'; // the Manager role was first called CEO
    if (role === 'admin') return { role, departments: [] };
    // A student's own login sees no student on the sheet and changes nothing (it opens its own portal only, see server.js).
    if (role === 'student') return { role, departments: [] };
    // An agent's own login (answer 76): an outside company, in no team. It sees no student through these rules: the server gives it its
    // own pages and answers only (student-details/agent-portal.js), and every rule here treats it as view only.
    if (role === 'agent') return { role, departments: [] };
    const listed = typeof x === 'object' && Array.isArray(x.departments) ? x.departments : (DEPARTMENTS[role] ? [role] : []);
    // A Manager can also work in teams (their tasks then come from those teams); their rights are Admin's either way (version 1.6).
    return { role: role === 'manager' ? 'manager' : 'staff', departments: [...new Set(listed.filter((d) => DEPARTMENTS[d]))] };
  }

  // The kind of workspace an account gets: admin, manager (Admin's rights since version 1.6), branch, or the one team it works in.
  // A person in several teams gets 'team' (the work of all of them).
  function kindOf(x) {
    const w = who(x);
    if (w.role === 'admin') return 'admin';
    if (w.role === 'student') return 'student';
    if (w.role === 'agent') return 'agent';
    if (w.role === 'manager' || !w.departments.length) return 'manager';
    if (w.departments.some((d) => DEPARTMENTS[d].source)) return 'branch';
    return w.departments.length === 1 ? w.departments[0] : 'team';
  }
  const isAdmin = (x) => who(x).role === 'admin';
  const isManager = (x) => who(x).role === 'manager';
  // Admin's rights (version 1.6, the owner, 4 Dec 2026, answer 35: "the Manager has Admin's rights everywhere"): Admin and the Manager.
  // Every rule about what may be seen or done asks this; isAdmin is kept for who a person is (the Admin account itself, the tasks given
  // to the head of the consultancy, the office mailbox).
  const hasAdminRights = (x) => isAdmin(x) || isManager(x);
  const isStudent = (x) => who(x).role === 'student';
  // An agent's own login (answer 76): an outside company, with its own pages only (student-details/agent-portal.js).
  const isAgent = (x) => who(x).role === 'agent';
  // A student's own login and an agent's login are view only here (the Manager could only view before version 1.6).
  const isReadOnly = (x) => isStudent(x) || isAgent(x);

  // null for Admin and the Manager (no limits, version 1.6); otherwise what this account may see and do.
  function teamOf(x) {
    const w = who(x);
    if (w.role === 'admin' || w.role === 'manager') return null;
    if (w.role === 'student') return { role: w.role, readOnly: true, departments: [], statuses: new Set(), editable: new Set(), sources: new Set(), watches: false, watchOnly: false };
    // An agent (answer 84): view only on the sheet, its own students only (agentSeesRow).
    if (w.role === 'agent') return { role: w.role, readOnly: true, agent: true, agentUser: x, departments: [], statuses: new Set(), editable: new Set(), sources: new Set(), watches: false, watchOnly: false };
    const depts = w.departments.map((d) => DEPARTMENTS[d]);
    return {
      role: w.role,
      readOnly: false,
      // Business Development (answer 76) watches the agents' students; a person only in such teams changes nothing on a student.
      watches: depts.some((d) => d.watch),
      watchOnly: depts.length > 0 && depts.every((d) => d.watch),
      departments: w.departments,
      statuses: new Set(depts.flatMap((d) => d.statuses)),
      editable: new Set(depts.flatMap((d) => [...d.editable])),
      sources: new Set(depts.map((d) => d.source).filter(Boolean)), // the Student Sources this person owns (branches)
    };
  }

  // A short key for "the same view": accounts with the same key are sent the same data.
  function viewKey(x) {
    const w = who(x);
    if (w.role === 'admin') return 'admin';
    // The All Students sheet of the Application and Mock teams (sheetViewFor) depends on the person's own team, not only their teams.
    // Each agent its own view (answer 84): never one agent's students in another agent's answer.
    if (w.role === 'agent') return `agent:${String((x && typeof x === 'object' && x.agent) || '')}`;
    const last = browseLastColumn(x);
    return `${w.role}:${[...w.departments].sort().join('+')}${last ? `|all:${last}` : ''}`;
  }

  // A student whose Student Source is one of this person's branches.
  const ownedByBranch = (team, row) => team.sources.size > 0 && team.sources.has(String((row && row[SOURCE]) || '').trim());

  function seesRow(x, row) { return seesRowOf(teamOf(x), row); }
  // The same, from a team already worked out (teamOf builds its sets each time: once per list, not once per student).
  function seesRowOf(team, row) {
    if (!team || !team.statuses) return true; // Admin and the Manager see every student
    if (team.agent) return agentSeesRow(team.agentUser, row); // an agent: its own students only (answer 84)
    return team.statuses.has(String((row && row[STATUS]) || '').trim()) || ownedByBranch(team, row) || (Boolean(team.watches) && isAgentRow(row));
  }
  // Whether this account only watches (Business Development alone, answer 76): notes and tasks, nothing else (server.js refuses the rest).
  const watchOnly = (x) => { const team = teamOf(x); return Boolean(team && team.watchOnly); };
  const WATCH_REFUSAL = "Business Development watches the agents' students: it writes notes and gives tasks, and changes nothing else.";

  // `row` (optional): the student, so someone can also edit the basics of students their department added.
  function canEdit(x, col, row = null) {
    // The University Partner: Admin, the Manager and the Application Team only (answer 70), whoever else may change the student.
    if (col === PARTNER) return setsPartner(x);
    const team = teamOf(x);
    if (!team) return true;
    if (team.readOnly) return false;
    if (team.watchOnly) return false; // Business Development (answer 76): no stage moves, no profile edits
    // Every team sets or changes the Student Source of a student it may change on its card (the owner, 8 Dec 2026, CLAUDE.md answer 64),
    // a branch student too, and a branch on its own students: the card asks first when a source already there is changed. Who may
    // change the student at all is the caller's (portal-api.js canChange and the card's Profile tab); view-only accounts never.
    // On All Students the source is not a cell (it is chosen on the card), so the sheet's saves refuse it (sheetEdits).
    if (col === SOURCE && row) return true;
    // University name and Course name (the owner, 9 Dec 2026, CLAUDE.md answer 68): every team changes them on the card of a student it
    // works on (its own stage, a branch's own student; the Application Team as before, below), the Mock Team and the Follow-up Team
    // included. The University Partner is Admin's, the Manager's and the Application Team's only (answer 70, at the top). On All
    // Students only the stage changes (answer 66).
    if (row && UNI_COLUMNS.includes(col) && worksOnOf(team, row)) return true;
    // Their own branch's students: every column.
    if (row && ownedByBranch(team, row)) return true;
    if (team.editable.has(col)) return true;
    if (!row && team.sources.size) return col !== SOURCE; // asked in general (not about one student)
    return Boolean(row && team.departments.includes(row._addedByTeam) && NEW_STUDENT_COLUMNS.includes(col));
  }

  // Whether this account may colour (or clear the colour of) this student.
  function canColor(x, row = null) {
    const team = teamOf(x);
    if (!team) return true;
    if (team.readOnly || team.watchOnly) return false; // Business Development changes nothing on All Students (answer 76)
    return true;
  }

  // Application and Mock staff can delete a student at one of their own stages (a duplicate entry), one at a
  // time. Admin and the Manager (Admin's rights, version 1.6) delete freely. `row` (optional): the student, as the server has it.
  // The Chitwan Branch (the owner, 27 Nov 2026) also deletes, one at a time, its own student who is still an Inquiry with
  // nothing applied for (a mistake or a duplicate). The other branches delete nobody.
  const DELETE_DEPARTMENTS = ['application', 'mock'];
  // Any of these filled in means the student went further than an inquiry, whatever the status says now.
  const PAST_INQUIRY_COLUMNS = ['APPLICATION SUBMISSION DATE', 'OFFER RECEIVED DATE', 'MOCK SCHEDULE 1', 'PRE CAS INTERVIEW', 'PAYMENT DATE',
    'CAS REQUESTED DATE', 'CAS RECEIVED DATE', 'VISA LODGE DATE', 'VFS ATTENDED DATE', 'VISA RECEIVED DATE'];
  const inquiryDeleters = (team) => team.departments.filter((d) => DEPARTMENTS[d].deletesOwnInquiry);
  function canDelete(x, row = null) {
    const team = teamOf(x);
    if (!team) return true;
    if (team.readOnly) return false;
    const stage = String((row && row[STATUS]) || '').trim();
    // Only at a stage the team works on (a student who ended at PCI Failed is a record, not a duplicate entry: version 1.6).
    if (team.departments.some((d) => DELETE_DEPARTMENTS.includes(d)) && (!row || (team.statuses.has(stage) && !ENDED_STAGES.includes(stage)))) return true;
    const branches = inquiryDeleters(team);
    if (!branches.length) return false;
    if (!row) return true;
    return branches.some((d) => DEPARTMENTS[d].source === String(row[SOURCE] || '').trim())
      && stage === 'Inquiry' && PAST_INQUIRY_COLUMNS.every((c) => isBlank(row[c]));
  }
  // Why this student can't be deleted, in the words the person reads.
  function deleteRefusal(x, row) {
    if (!canDelete(x)) return 'Only Admin can delete students.';
    const team = teamOf(x);
    if (inquiryDeleters(team).length && !team.departments.some((d) => DELETE_DEPARTMENTS.includes(d))) {
      return 'You can delete only your own student who is still an Inquiry, with nothing applied for.';
    }
    return `Your team can't delete a student at ${String((row && row[STATUS]) || '').trim() || 'no status'}.`;
  }

  // The departments a person can add a new student for (Admin adds without a department).
  // Business Development adds nobody (answer 76: it watches the agents' students; an agent's new student comes from the agent).
  const addableDepartments = (x) => who(x).departments.filter((d) => !DEPARTMENTS[d].watch);

  // The status a new student starts with when this department adds one (the person's only department
  // unless one is named).
  function newStudentStatus(x, dept = null) {
    const team = teamOf(x);
    if (!team || team.readOnly) return '';
    const d = dept || team.departments[0];
    return d && DEPARTMENTS[d] ? DEPARTMENTS[d].start : '';
  }

  // Answer 98 (the owner, 11 Dec 2026, replacing decision 1 for these two teams): the Application Team and the Mock Team move a student
  // they may change to every stage, forward or back, with the rules every account has (stageNeeds); the Follow-up Team, Business
  // Development, agents and read-only accounts keep MOVES. A move of MOVES keeps its "are you sure?" question (warnIfBlank, mockReady's
  // feedback); a refusal comes only from stageNeeds, the same for everyone (mockReady's Fail was already one of its rules).
  const EVERY_STAGE_DEPARTMENTS = ['application', 'mock'];
  const movesEveryStageOf = (team) => Boolean(team && !team.readOnly && !team.watchOnly && !team.agent
    && team.departments.some((d) => EVERY_STAGE_DEPARTMENTS.includes(d)));
  const movesEveryStage = (x) => movesEveryStageOf(teamOf(x));

  // The statuses this account may pick for a student currently at `status` (including staying put).
  function statusChoices(x, status, all, row = null) {
    const team = teamOf(x);
    if (!team) return all;
    if (row && !team.readOnly && ownedByBranch(team, row)) return all; // a branch moves its own students freely
    if (movesEveryStageOf(team)) return all; // answer 98: needs() decides, as for a branch
    const to = MOVES.filter((m) => team.departments.includes(m.dept) && m.from === status).map((m) => m.to);
    return [...new Set([status, ...to])].filter(Boolean);
  }

  // Checks moving `row` from status `from` (its current one unless given) to `to`, with the row's
  // details as they'll be saved. { ok: false, message } refuses it; { ok: true, confirm } asks first.
  // `opts.unseen` (answer 98): `row` is a team's view (All Students' page, teamChanges), without the columns the team never sees (the
  // Payment, CAS and Visa days; the Mock columns for the Application Team): what it cannot see is left to the server, whose own check
  // (server.js, with the student as stored) refuses it in the same words. Only for the Application and Mock Teams.
  function checkMove(x, row, to, from = String((row && row[STATUS]) || '').trim(), opts = {}) {
    const team = teamOf(x);
    to = String(to ?? '').trim();
    // Version 1.6: what each stage needs (stageNeeds) holds for every account, Admin included (before, Admin moved freely).
    const needs = () => { const said = needsMessage(stageNeeds(row || {}, to, from), to); return said ? { ok: false, message: said } : { ok: true }; };
    if (!team) return to && !ALL_STATUSES.includes(to) ? { ok: false, message: 'That is not one of the stages.' } : needs();
    if (team.readOnly) return { ok: false, message: 'Your account can only view students.' };
    if (row && ownedByBranch(team, row)) { // a branch moves its own students freely, but only to a real stage
      if (!ALL_STATUSES.includes(to)) return { ok: false, message: 'That is not one of the stages.' };
      // Several steps at once, but never past what proves the step (the review of 21 Nov 2026: a branch moved a student from Inquiry to
      // Visa Issued with nothing filled in, and they were counted as a visa): stageNeeds, the same rules as everyone's.
      return needs();
    }
    if (movesEveryStageOf(team)) { // answer 98
      if (!ALL_STATUSES.includes(to)) return { ok: false, message: 'That is not one of the stages.' };
      const n = stageNeeds(row || {}, to, from);
      // Never sent to these teams: the Payment, CAS and Visa columns; to the Application Team, the Mock columns of a student it only
      // looks at. A column absent from the view for that reason is the server's to check; any other blank is refused here.
      const unseen = (c) => Boolean(opts.unseen && row) && !(c in row) && (STAGE_SET().has(c) || (c === 'PRE CAS INTERVIEW' && !team.departments.includes('mock')));
      n.missing = n.missing.filter((c) => !unseen(c));
      if (unseen('PRE CAS INTERVIEW')) { n.failed = false; n.notFail = false; }
      const said = needsMessage(n, to);
      // The review of the working day (11 Dec 2026): "Please fill these first: Payment Date" sent the Application Team to a day it never
      // sees nor changes. The rule and its words stay every account's; the team is told who saves what it cannot.
      const notMine = n.missing.filter((c) => !canEdit(x, c, row));
      if (said && notMine.length) {
        const also = [['the Application Team', 'application'], ['the Mock Team', 'mock']].filter(([, d]) => !team.departments.includes(d)
          && notMine.every((c) => canEdit({ role: 'staff', departments: [d] }, c, row))).map(([name]) => name);
        const who = ['Admin', 'the Manager', ...also];
        const one = notMine.length === 1;
        return { ok: false, message: `${said}\n\nYour team does not change ${notMine.length < n.missing.length ? notMine.map(label).join(', ') : one ? 'this' : 'these'}: ${who.slice(0, -1).join(', ')} or ${who[who.length - 1]} saves ${one ? 'it' : 'them'} on the student card.` };
      }
      if (said) return { ok: false, message: said };
      const own = MOVES.find((m) => team.departments.includes(m.dept) && m.from === from && m.to === to);
      const blanks = [...((own && own.warnIfBlank) || []), ...((own && own.ready) ? own.ready(row || {}).missing : [])]
        .filter((c) => !unseen(c) && isBlank(row && row[c]));
      return blanks.length
        ? { ok: true, confirm: `These details are still empty:\n\n• ${[...new Set(blanks)].map(label).join('\n• ')}\n\nAre you sure this student should go to ${to}?` }
        : { ok: true };
    }
    const move = MOVES.find((m) => team.departments.includes(m.dept) && m.from === from && m.to === to);
    if (!move) {
      return { ok: false, message: `Your team can't move a student from ${from || 'no status'} to ${to || 'no status'}.` };
    }
    const ready = move.ready ? move.ready(row) : { missing: [], failed: false };
    if (ready.failed) return { ok: false, message: `This student can't go to ${to}: the Pre-CAS Interview is Fail.` };
    const missing = [...(move.mustFill || []).filter((c) => isBlank(row[c])), ...ready.missing];
    if (missing.length) {
      return {
        ok: false,
        message: `This student can't go to ${to} yet. Please fill these first:\n\n• ${missing.map(label).join('\n• ')}`,
      };
    }
    const general = needs();
    if (!general.ok) return general;
    const blanks = (move.warnIfBlank || []).filter((c) => isBlank(row[c]));
    if (blanks.length) {
      return {
        ok: true,
        confirm: `These details are still empty:\n\n• ${blanks.map(label).join('\n• ')}\n\nAre you sure this student should go to ${to}?`,
      };
    }
    return { ok: true };
  }

  // The current intake: the one that starts last, by the month and year in its name; between two of the same start (or two with no
  // date in the name) the one created last. 🔴 CHANGED (6 Dec 2026, evening): it was the sheet created last, so an earlier intake
  // added later (Sep Intake 2026, added on the morning of 6 Dec for its 18 finished students) became the current intake for every
  // team: new students went onto it and the teams' newest intake was cut to their own stage. Adding an earlier intake never does now.
  // "Created last": sheet ids start with their creation time (see makeSheetId on the page); older ids without one (like "sheet-1")
  // count as oldest, and ties go to the sheet further right.
  function newestSheet(list) {
    const createdAt = (sheet) => {
      const m = /^sheet-([0-9a-z]{8})/.exec(sheet.id);
      return m ? parseInt(m[1], 36) : 0;
    };
    // The intake a sheet is for, from the month and year in its name ("Jan Intake 2027", "April/May 2027", "Sep 2026"); a sheet named
    // in some other way has none and counts as older than every dated intake.
    const startOf = (sheet) => {
      const m = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\W*(?:intake\W*)?(\d{4})/i.exec(String((sheet && sheet.name) || ''));
      return m ? Number(m[2]) * 12 + ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1].toLowerCase()) : -Infinity;
    };
    const later = (a, b) => (startOf(a) - startOf(b)) || (createdAt(a) - createdAt(b));
    return list.reduce((best, sheet) => (!best || later(sheet, best) >= 0 ? sheet : best), null);
  }

  // The intake a page opens on (the owner, 10 Dec 2026, answer 73): the sheet of the season worked now (intake-window.js workedSheet,
  // answer 10), else the newest as before. Where new students go is still the newest sheet (newestSheet above).
  function workedSheet(list, date) {
    const W = typeof module === 'object' && module.exports ? require('../student-details/intake-window.js') : (typeof self !== 'undefined' ? self.IntakeWindow : null);
    return (W && W.workedSheet(list, date)) || newestSheet(list);
  }

  // An earlier intake stays open to the Application Team and the Mock Team while it still has students at their stage (the owner,
  // 28 Nov 2026): with January students still at Application Stage and an April-May sheet started, the Application Team sees both
  // sheets, the January one with only its Application Stage students; once the last of them has moved on to Mock Stage, only the
  // April-May sheet is left. The Follow-up Team keeps its Inquiry, Defer, Hold and Withdrawn students of earlier intakes the same way (answer 40), so a new intake
  // sheet never takes warm leads off its list; on them it has exactly what it has on the newest intake (Remarks, the row colour, its
  // own stage moves), and new students still go on the newest intake only (server.js teamSave). A branch sees its own students on
  // every intake.
  const CARRY_DEPARTMENTS = ['application', 'mock', 'followup'];
  function seesRowOnEarlier(x, row) { return seesRowOnEarlierOf(teamOf(x), row); }
  function seesRowOnEarlierOf(team, row) {
    if (!team) return true;
    if (team.agent) return agentSeesRow(team.agentUser, row); // an agent: its own students of every intake (answer 84)
    if (ownedByBranch(team, row)) return true;
    if (team.watches && isAgentRow(row)) return true; // Business Development: the agents' students of every intake (answer 76)
    const stage = String((row && row[STATUS]) || '').trim();
    // Only a stage with work keeps an earlier intake open (version 1.6: a PCI Failed student has ended, and would keep it open for ever).
    // The Follow-up Team keeps all its own students of earlier intakes, Withdrawn too (the owner, 4 Dec 2026: "Yes, every intake"), to win them back.
    return team.departments.some((d) => CARRY_DEPARTMENTS.includes(d) && (d === 'followup' ? DEPARTMENTS.followup.statuses : WORK_STATUSES(d)).includes(stage));
  }

  // The part of a workbook an account gets. Admin and the Manager: everything. Staff: the current intake (the newest visible sheet)
  // with their departments' students in it, and each earlier visible intake that still has students they work on (seesRowOnEarlier),
  // with only those students. Sheets keep the workbook's order. Version 1.6, task J: without the Payment, CAS and Visa columns for an
  // account that does not see those tabs (withoutStageTabs).
  function viewFor(x, workbook) {
    const team = teamOf(x);
    if (!team) return workbook;
    const current = newestSheet(workbook.sheets.filter((s) => !s.hidden));
    return {
      ...workbook,
      sheets: workbook.sheets
        .filter((s) => !s.hidden)
        .map((s) => ({
          ...s,
          ...stageColumnsOf(team, s),
          rows: s.rows.filter((r) => (s === current ? seesRowOf(team, r) : seesRowOnEarlierOf(team, r))).map((r) => withoutStageTabs(team, r)),
        }))
        .filter((s) => s.id === (current && current.id) || s.rows.length > 0),
    };
  }

  // All Students for the Application Team and the Mock Team (the owner, 29 Nov 2026: "give the team access of all students, the view
  // the same, the Application Team till NOC Number and the Mock Team till the Pre-CAS Interview result"). Their sheet lists every
  // student on every open intake, not only the ones at their stage. A student at another stage is there to look at only, and holds
  // nothing past the team's last column (no fees, payment, CAS or visa). Their own stage's students are sent as before.
  // Everything else (the student card, Today, tasks, messages) still goes by viewFor and its own rules, so a team still works only on
  // its own stage. On the sheet such a student is view only: the page locks it (app.js lookOnly), and a save to it is refused by the
  // server (teamSave keeps only changes to students in viewFor).
  const BROWSE_LAST_COLUMN = { application: 'NOC NUMBER', mock: 'PRE CAS INTERVIEW' };
  function browseLastColumn(x) {
    if (!x || typeof x !== 'object') return '';
    if (ownTeamMock(x)) return BROWSE_LAST_COLUMN.mock;
    if (ownTeamApplication(x)) return BROWSE_LAST_COLUMN.application;
    return '';
  }
  const browsesAll = (x) => Boolean(browseLastColumn(x));
  // Whether this student is one the team works on (its stage, or a branch's own), as opposed to one it only looks at on All Students.
  function worksOn(x, row) { return worksOnOf(teamOf(x), row); }
  function worksOnOf(team, row) {
    if (!team) return true;
    return team.statuses.has(String((row && row[STATUS]) || '').trim()) || ownedByBranch(team, row);
  }
  // What the All Students sheet gets (GET /api/data, the live updates and the sheet's saves). The same as viewFor for everyone but
  // the two teams above.
  function sheetViewFor(x, workbook) {
    const last = browseLastColumn(x);
    if (!last) return viewFor(x, workbook);
    const team = teamOf(x);
    return {
      ...workbook,
      sheets: workbook.sheets.filter((s) => !s.hidden).map((s) => {
        const end = (s.columns || []).indexOf(last);
        // Never a Payment, CAS or Visa column, whatever the order of the sheet's columns (version 1.6, task J).
        const shown = new Set((end === -1 ? (s.columns || []) : s.columns.slice(0, end + 1)).filter((c) => !STAGE_SET().has(c)));
        shown.add(STATUS);
        if (!seesPartnerOf(team)) shown.delete(PARTNER); // answer 68: the Mock Team never sees the University Partner
        const kept = TRIMMED ? trimmedFor(`${last}\u0000${[...shown].join('\u0001')}`) : null;
        return {
          ...s,
          ...stageColumnsOf(team, s),
          rows: s.rows.map((r) => {
            if (worksOnOf(team, r)) return withoutStageTabs(team, r);
            const hit = kept && kept.get(r);
            if (hit) return hit;
            const out = {};
            Object.keys(r).forEach((k) => { if (k.startsWith('_') || shown.has(k)) out[k] = r[k]; });
            if (typeof out.REMARKS === 'string') out.REMARKS = maskRemark(out.REMARKS);
            if (kept) kept.set(r, out);
            return out;
          }),
        };
      }),
    };
  }
  // Version 1.4 (speed, the server only): a student the team only looks at is sent with the columns up to its last one. That shorter copy
  // is kept per row and per set of columns, so the same row gives the same copy every time and the server's remembered text of it
  // (server.js rowTextOf) is used again: the sheet of these two teams holds every student, and each save made thousands of copies.
  // The server never changes a row in place; the page does (as people type), so the page always makes fresh copies.
  const TRIMMED = typeof module === 'object' && module.exports && typeof WeakMap === 'function' ? new Map() : null;
  function trimmedFor(key) {
    if (!TRIMMED.has(key)) { if (TRIMMED.size >= 20) TRIMMED.clear(); TRIMMED.set(key, new WeakMap()); }
    return TRIMMED.get(key);
  }

  // Whether this student, on this sheet, is in the part of the workbook the account gets (viewFor), without building the view.
  function inView(x, workbook, sheetId, row) {
    const team = teamOf(x);
    if (!team) return true;
    const sheet = ((workbook && workbook.sheets) || []).find((s) => s.id === sheetId);
    if (!sheet || sheet.hidden || !row) return false;
    const current = newestSheet(workbook.sheets.filter((s) => !s.hidden));
    return sheet === current ? seesRowOf(team, row) : seesRowOnEarlierOf(team, row);
  }

  // The cell changes someone made between their view of the base version and their edited copy,
  // checked against the rules. Order changes and the auto-calculated columns are ignored (the page
  // reorders and recalculates on its own). New students come back in `adds`, holding only what the
  // person may fill in (anything else in them is dropped) and marked with the department that added them.
  // { changes: [{ sheetId, rowId, col, value }], adds: [{ sheetId, row }], errors: [text] }
  function teamChanges(x, baseView, mineView, calculated = []) {
    const team = teamOf(x);
    if (team && team.readOnly) return { changes: [], adds: [], deletes: [], errors: ['Your account can only view students.'] };
    const changes = [];
    const adds = [];
    const deletes = [];
    const errors = [];
    const skip = new Set(calculated);
    const baseSheets = new Map(baseView.sheets.map((s) => [s.id, s]));
    const mineIds = new Set(mineView.sheets.map((s) => s.id));
    baseView.sheets.forEach((s) => { if (!mineIds.has(s.id)) errors.push(`Only Admin can delete sheets ("${s.name}").`); });
    mineView.sheets.forEach((sheet) => {
      const base = baseSheets.get(sheet.id);
      if (!base) { errors.push(`Only Admin can add sheets ("${sheet.name}").`); return; }
      const baseRows = new Map(base.rows.map((r) => [r._id, r]));
      const mineRowIds = new Set();
      sheet.rows.forEach((row) => {
        // An id is always text: an array or object would be turned into the text of a real student's id and could delete or overwrite them.
        if (typeof row._id !== 'string') { errors.push('A row has an id that is not valid.'); return; }
        mineRowIds.add(row._id);
        const before = baseRows.get(row._id);
        if (!before) {
          // A new student belongs to one of the person's departments (named on the row, or their only one).
          const dept = !team ? null
            : team.departments.includes(row._addedByTeam) ? row._addedByTeam
              : (team.departments.length === 1 ? team.departments[0] : null);
          if (!dept) { errors.push('Choose which team the new student is for.'); return; }
          if (DEPARTMENTS[dept].watch) { errors.push('Your team does not add students.'); return; } // Business Development (answer 76)
          const start = DEPARTMENTS[dept].start;
          const status = String(row[STATUS] ?? '').trim() || start;
          if (status !== start) { errors.push(`A student your team adds starts at ${start}.`); return; }
          const branchSource = DEPARTMENTS[dept].source;
          const added = { _id: row._id, [STATUS]: status, _addedByTeam: dept, ...(branchSource ? { [SOURCE]: branchSource } : {}) };
          Object.keys(row).forEach((col) => {
            if (col.startsWith('_') || col === STATUS || skip.has(col) || isBlank(row[col])) return;
            if (col === SOURCE && branchSource) return; // always the branch, whatever was sent
            if (canEdit(x, col, added)) added[col] = row[col];
            else errors.push(`Your team can't fill in ${label(col)}.`);
          });
          adds.push({ sheetId: sheet.id, row: added });
          return;
        }
        new Set([...Object.keys(before), ...Object.keys(row)]).forEach((col) => {
          if (col === COLOR) {
            const value = String(row[col] ?? '');
            if (value === String(before[col] ?? '')) return;
            if (value && !ROW_COLORS.includes(value)) errors.push('That colour is not one of the choices.');
            else if (!canColor(x, before)) errors.push("Your account can't colour this student.");
            else changes.push({ sheetId: sheet.id, rowId: row._id, col, value });
            return;
          }
          if (col.startsWith('_') || skip.has(col)) return;
          if (String(before[col] ?? '') === String(row[col] ?? '')) return;
          if (col === STATUS) {
            // The Application Team and the Mock Team move a student to Withdrawn only through its reason window (answer 60, POST
            // /api/students/:id/withdraw), which writes the reason and what the student said: a sheet save that sets Withdrawn (a stale
            // page, a crafted save) would leave the Follow-up Team "No reason written" (the workflow review of 8 Dec 2026).
            if (String(row[col] ?? '').trim() === 'Withdrawn' && team && withdrawsAny(x, before) && !ownedByBranch(team, before)) { errors.push(WITHDRAW_BY_WINDOW); return; }
            const check = checkMove(x, { ...row, [SOURCE]: before[SOURCE] }, String(row[col] ?? '').trim(), String(before[col] ?? '').trim(), { unseen: true }); // ownership is by what the server has; answer 98: the days this view lacks are checked by server.js with the stored student
            // The whole message, its list on one line: the first line alone ended "Please fill these first:" with nothing after it (the
            // workflow review of 8 Dec 2026, a page that was behind).
            if (!check.ok) { errors.push(check.message.replace(/:\n\n• /, ': ').replace(/\n• /g, ', ').replace(/\n\n/g, '. ')); return; }
          } else if (!canEdit(x, col, before)) { // `before`: what the server has, not what was sent
            errors.push(`Your team can't change ${label(col)}.`);
            return;
          } else if (col === SOURCE && branchMoveRefusal(x, before[col], row[col])) { // answer 70: never from one branch to another
            errors.push(branchMoveRefusal(x, before[col], row[col]));
            return;
          }
          changes.push({ sheetId: sheet.id, rowId: row._id, col, value: row[col] ?? '' });
        });
      });
      base.rows.forEach((r) => {
        if (mineRowIds.has(r._id)) return;
        if (canDelete(x, r)) deletes.push({ sheetId: sheet.id, rowId: r._id });
        else errors.push(deleteRefusal(x, r));
      });
    });
    if (deletes.length > 1) errors.push('You can delete one student at a time.');
    return { changes, adds, deletes, errors: [...new Set(errors)] };
  }

  // Whether a person's own team is the Application Team (the owner, 21 Nov 2026): chosen as their own team, or the only team they are
  // in; never Admin or the Manager. That team works from Today, All Students and Universities (no Dashboard, Partners or Mock
  // interviews) and shares a course on Universities instead of shortlisting it. The menu (shared/header.js) keeps the same rule.
  // Whether a person's own team is the Follow-up Team, by the same rule (the owner, 21 Nov 2026): they work from All Students, shown
  // to them as the follow-up list (followup.html), and Universities, without Today, the Dashboard or Follow-up (the many-student
  // messages stay with Admin and the branches).
  function ownTeamFollowup(u) {
    if (!u || u.role === 'admin' || u.role === 'manager') return false;
    const deps = Array.isArray(u.departments) ? u.departments : [];
    return u.taskTeam ? u.taskTeam === 'followup' && deps.includes('followup') : deps.length === 1 && deps[0] === 'followup';
  }
  // Whether a person's own team is the Mock Team, by the same rule (the owner, 22 Nov 2026): they work from Today, Bookings, All
  // Students (to look at; mocks are written in the window after a mock and corrected on the student card), Universities and
  // Interview guidelines, without the Dashboard, Partners or Mock interviews (the guides students read stay with Admin and the Manager).
  // A branch person (the owner, 26 Nov 2026): their own team is a branch, or branches are the only teams they are in. They work from
  // Today, Dashboard, All Students and Universities, without Add many students, Follow-up or Partners.
  function ownTeamBranch(u) {
    if (!u || u.role === 'admin' || u.role === 'manager') return false;
    const deps = Array.isArray(u.departments) ? u.departments : [];
    const branch = (d) => Boolean(DEPARTMENTS[d] && DEPARTMENTS[d].source);
    return u.taskTeam ? branch(u.taskTeam) && deps.includes(u.taskTeam) : deps.length > 0 && deps.every(branch);
  }
  // Whether a person's own team is Business Development (answer 76), by the same rule: Today, its Dashboard of the agents, All Students
  // (the agents' students), Agents (its own view of Partners) and Universities.
  function ownTeamBd(u) {
    if (!u || u.role === 'admin' || u.role === 'manager') return false;
    const deps = Array.isArray(u.departments) ? u.departments : [];
    return u.taskTeam ? u.taskTeam === 'bd' && deps.includes('bd') : deps.length === 1 && deps[0] === 'bd';
  }
  function ownTeamMock(u) {
    if (!u || u.role === 'admin' || u.role === 'manager') return false;
    const deps = Array.isArray(u.departments) ? u.departments : [];
    return u.taskTeam ? u.taskTeam === 'mock' && deps.includes('mock') : deps.length === 1 && deps[0] === 'mock';
  }
  function ownTeamApplication(u) {
    if (!u || u.role === 'admin' || u.role === 'manager') return false;
    const deps = Array.isArray(u.departments) ? u.departments : [];
    return u.taskTeam ? u.taskTeam === 'application' && deps.includes('application') : deps.length === 1 && deps[0] === 'application';
  }

  // ---- The student card's six tabs (version 1.6, task J; the owner, 4 Dec 2026, answers 34, 35 and 38) ----
  // Profile, Application, Mock, Payment, CAS and Visa. Who opens which students is unchanged (portal-api.js canSee); only the tabs differ:
  //   Admin, the Manager, and a branch for its own students: all six, edit and upload.
  //   The Application Team: Profile, Application (edit, upload) and Mock (view and download only).
  //   The Mock Team: Profile, Application (view and download only) and Mock (edit the mocks, upload the Pre-CAS Interview Result).
  //   The Follow-up Team: Profile, Application and Mock, view only (answer 38), but on the students it works on (Inquiry, Defer, Hold and Withdrawn since answer 40, its
  //   own list) it keeps its own work: Edit profile, notes, Find course and the Shortlist (fix round 1, the owner's default chosen with
  //   the main session; the owner may still change it). It never records an application or an offer (portal-api.js, the options route).
  // An account that does not see Payment, CAS and Visa is never sent their columns or documents (portal-api.js), and the page's own
  // buttons follow the same answer, so no trick on the page reaches them.
  const CARD_TABS = ['profile', 'application', 'mock', 'payment', 'cas', 'visa'];
  const PAYMENT_COLUMNS = ['GROSS FEE', 'SCHOLARSHIP', 'FEE AFTER SCHOLARSHIP', 'EARLY BIRD DISCOUNT', 'ADDITIONAL DISCOUNT',
    ...INSTALLMENTS.map(INSTALLMENT_AMOUNT), 'REMAINING TUITION FEE', ...INSTALLMENTS.flatMap((n) => [INSTALLMENT_DATE(n), PAID_THROUGH(n)])];
  const CAS_COLUMNS = ['CAS REQUESTED DATE', 'CAS RECEIVED DATE'];
  const VISA_COLUMNS = ['VISA LODGE DATE', 'VFS ATTENDED DATE', 'UKVI INTERVIEW', 'UKVI INTERVIEW RESULT', 'VISA RECEIVED DATE', 'VISA REFUSED DATE', 'E-VISA', 'UK CONTACT NUMBER'];
  // The columns only an account with all six tabs is sent on the card.
  const STAGE_TAB_COLUMNS = Object.freeze([...PAYMENT_COLUMNS, ...CAS_COLUMNS, ...VISA_COLUMNS]);
  // { tabs: [...], edit: { tab: true }, upload: { tab: true }, shortlist } for this account and this student (`row`: as the server has
  // it). `changes`: whether the account may change this student at all (portal-api.js canChange); without it every tab is view only.
  // `shortlist`: Find course and the Shortlist (adding a course, taking one off that is not applied to, giving them to the Application
  // Team); with the Application tab's edit, or for the Follow-up Team on a student it works on.
  function cardTabs(x, row, changes = true) {
    const team = teamOf(x);
    const all = (yes) => Object.fromEntries(CARD_TABS.map((t) => [t, yes]));
    if (!team || (row && ownedByBranch(team, row) && !team.readOnly)) return { tabs: CARD_TABS.slice(), edit: all(Boolean(changes)), upload: all(Boolean(changes)), shortlist: Boolean(changes) };
    const tabs = ['profile', 'application', 'mock'];
    // An agent (answer 84): the three tabs to look at; it uploads its own documents on the Application tab and shortlists (Find course).
    if (team.agent) return { tabs, edit: { profile: false, application: false, mock: false }, upload: { profile: false, application: true, mock: false }, shortlist: true, agent: true };
    // Business Development (answer 76) looks at the three tabs and changes none of them (notes and tasks are not tabs).
    if (team.watchOnly) return { tabs, edit: { profile: false, application: false, mock: false }, upload: { profile: false, application: false, mock: false }, shortlist: false };
    const may = (dept) => Boolean(changes) && !team.readOnly && team.departments.includes(dept);
    // A person only in the Follow-up Team changes only the students it works on (Inquiry, Defer, Hold, Withdrawn); every other student is view only.
    const followOnly = team.departments.length > 0 && team.departments.every((d) => d === 'followup');
    const edit = { profile: Boolean(changes) && !team.readOnly && (!followOnly || worksOnOf(team, row)), application: may('application'), mock: may('mock') };
    const shortlist = edit.application || (team.departments.includes('followup') && edit.profile && worksOnOf(team, row));
    return { tabs, edit, upload: { profile: false, application: edit.application, mock: edit.mock }, shortlist };
  }
  const seesStageTabs = (x, row) => cardTabs(x, row).tabs.includes('payment');
  // Whether this account may give a task on this student (the owner, 4 Dec 2026, answer 40): a person only in the Follow-up Team gives
  // tasks only on its own students (Inquiry, Defer, Hold, Withdrawn); on a student past Inquiry the Application Team, the Mock Team, the
  // branch or Admin give them. Everyone else as before (portal-api.js: the card's Assign a task and the task route).
  function followupGivesTask(x, row) {
    const team = teamOf(x);
    if (!team || team.readOnly) return true;
    const followOnly = team.departments.length > 0 && team.departments.every((d) => d === 'followup');
    return !followOnly || DEPARTMENTS.followup.statuses.includes(String((row && row[STATUS]) || '').trim());
  }
  const FOLLOWUP_TASK_REFUSAL = 'The Application Team, the Mock Team, the branch or Admin give tasks on a student past Inquiry.';
  // Whether this account may send courses to the Application Team for this student (the owner, 4 Dec 2026, answer 40): a person only in
  // the Follow-up Team shortlists on Hold and Withdrawn students too, but sends courses on only once Admin has brought the student back
  // to Inquiry or Defer (sending moves only those to Application Stage; an Apply task on a Hold or Withdrawn student could not be worked).
  function followupSends(x, row) {
    const team = teamOf(x);
    if (!team || team.readOnly) return true;
    const followOnly = team.departments.length > 0 && team.departments.every((d) => d === 'followup');
    return !followOnly || ['Inquiry', 'Defer', ''].includes(String((row && row[STATUS]) || '').trim());
  }
  const FOLLOWUP_SEND_REFUSAL = 'This student is on Hold or Withdrawn. Ask Admin to bring the student back to Inquiry or Defer first, then assign the courses to the Application Team.';
  // Whether an account sees the Payment, CAS and Visa tabs of any student at all: Admin, the Manager and a branch (on its own students).
  // The Application, Mock and Follow-up Teams never do (version 1.6, task J, fix round 2: the message words list, /api/templates).
  const seesStageTabsSomewhere = (x) => { const team = teamOf(x); return !team || (team.sources.size > 0 && !team.readOnly); };

  // ---- Nothing of Payment, CAS and Visa for an account without those tabs (version 1.6, task J, fix round 1; the review of 4 Dec 2026) ----
  // The card was not the only way: the sheet sent every column of a team's own students (a Mock Team student at PCI Failed came with
  // the Gross Fee and the Scholarship). The same rule as cardTabs, on the sheet too: a student's Payment, CAS and Visa columns go only to
  // Admin, the Manager and the student's own branch; the Application, Mock and Follow-up Teams get the student without them, and their
  // sheet does not list those columns. A branch person's sheet keeps the columns (their own students have them filled in).
  // A Remark that finishing a payment, CAS or visa task wrote by itself ("4 Dec 2026: Payment made on 20 Nov 2026: 2,500. ...", see
  // portal-api.js applyPlan) is shown to them as what happened only, without its day, amount or words: "4 Dec 2026: Payment made.".
  // Nothing stored changes; only what is sent.
  let stageSet = null;
  const STAGE_SET = () => stageSet || (stageSet = new Set(STAGE_TAB_COLUMNS));
  const hidesStage = (team, row) => Boolean(team) && !(row && ownedByBranch(team, row) && !team.readOnly);
  // The words a payment, CAS or visa task's note starts with (portal-api.js finishPlan).
  const STAGE_EVENTS = ['Payment made', 'CAS requested', 'CAS received', 'Visa lodged', 'VFS attended', 'Visa received', 'Visa refused'];
  const STAGE_NOTE = new RegExp(`^(${STAGE_EVENTS.join('|')}) on \\d`);
  const STAGE_REMARK = new RegExp(`^(\\d{1,2} [A-Za-z]{3,9} \\d{4}): (${STAGE_EVENTS.join('|')}) on \\d`);
  function maskRemark(v) {
    const m = STAGE_REMARK.exec(String(v ?? ''));
    return m ? `${m[1]}: ${m[2]}.` : v;
  }
  // Answer 68 (9 Dec 2026): without the University Partner too, for an account that does not see it (seesPartnerOf), whose own
  // students included.
  function withoutStageTabs(team, row) {
    if (!row || typeof row !== 'object') return row;
    const stage = hidesStage(team, row);
    const partner = Boolean(team) && !seesPartnerOf(team) && Object.prototype.hasOwnProperty.call(row, PARTNER);
    const agent = Boolean(team && team.agent);
    if (!stage && !partner && !agent) return row;
    const kept = TRIMMED ? trimmedFor(`\u0000stage-tabs${stage ? ':s' : ''}${partner ? ':p' : ''}${agent ? ':a' : ''}`) : null;
    const hit = kept && kept.get(row);
    if (hit) return hit;
    const out = {};
    Object.keys(row).forEach((k) => { if (!(stage && STAGE_SET().has(k)) && !(partner && k === PARTNER) && !(agent && AGENT_HIDDEN.has(k))) out[k] = row[k]; });
    if (stage && typeof out.REMARKS === 'string') out.REMARKS = maskRemark(out.REMARKS);
    if (kept) kept.set(row, out);
    return out;
  }
  // The sheet's columns for this account: without Payment, CAS and Visa unless it owns students (a branch), and without the University
  // Partner unless it sees it (answer 68).
  const stageColumnsOf = (team, sheet) => {
    if (!team || !Array.isArray(sheet.columns)) return {};
    const stage = !(team.sources.size && !team.readOnly);
    const partner = !seesPartnerOf(team);
    const agent = Boolean(team.agent);
    return stage || partner ? { columns: sheet.columns.filter((c) => !(stage && STAGE_SET().has(c)) && !(partner && c === PARTNER) && !(agent && AGENT_HIDDEN.has(c))) } : {};
  };
  // The same for one student of an account (x: the account), as the card, Today and the follow-up list send it.
  const stageRowFor = (x, row) => withoutStageTabs(teamOf(x), row);

  // The last check of an answer, after every route's own masking (the masking review of 9 Dec 2026): an account that sees the Payment, CAS
  // and Visa tabs of no student (the Application, Mock and Follow-up Teams) is never sent a Payment, CAS or Visa column by its name, and
  // an account that does not see the University Partner (answer 68) is never sent that column, however deep in the answer (a student,
  // a task's `wrote`, a list). A key that holds something is taken out; an empty one stays, so the shape of the answer is the same.
  // The routes mask by themselves; this only stops what one of them would let through by mistake. A branch is not covered here (it sees
  // those columns on its own students); its answers are masked student by student (withoutStageTabs, portal-api.js cardFor).
  const holds = (v) => !(v === undefined || v === null || v === '' || (Array.isArray(v) && v.every((e) => e === undefined || e === null || e === '')));
  function maskAnswer(x, answer) {
    const team = teamOf(x);
    if (!team) return answer;
    const stage = !(team.sources.size > 0 && !team.readOnly);
    const partner = !seesPartnerOf(team);
    if (!stage && !partner) return answer;
    const agent = Boolean(team.agent);
    const hidden = (k) => (stage && STAGE_SET().has(k)) || (partner && k === PARTNER) || (agent && AGENT_HIDDEN.has(k));
    const walk = (v, depth) => {
      if (!v || typeof v !== 'object' || depth > 14) return v;
      if (Array.isArray(v)) {
        let out = null;
        v.forEach((e, i) => { const m = walk(e, depth + 1); if (m !== e) { if (!out) out = v.slice(); out[i] = m; } });
        return out || v;
      }
      if (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) return v;
      let out = null;
      Object.keys(v).forEach((k) => {
        const e = v[k];
        if (hidden(k) && holds(e)) { if (!out) out = { ...v }; delete out[k]; return; }
        const m = walk(e, depth + 1);
        if (m !== e) { if (!out) out = { ...v }; out[k] = m; }
      });
      return out || v;
    };
    return walk(answer, 0);
  }

  return {
    isAgent, isAgentRow, agentOf, setAgentOf, setAgentLogin, AGENT_HIDDEN, isWatchTeam, watchOnly, WATCH_REFUSAL, ownTeamBd,
    PARTNER, UNI_COLUMNS, seesPartner, setsPartner, PARTNER_REFUSAL, isBranchTeam, branchTeamOf, taskCrossesBranch, taskTeamsForRow, BRANCH_TASK_REFUSAL, branchMoveRefusal,
    CARD_TABS, MOCK_COLUMNS, PAYMENT_COLUMNS, CAS_COLUMNS, VISA_COLUMNS, STAGE_TAB_COLUMNS, cardTabs, seesStageTabs, followupGivesTask, FOLLOWUP_TASK_REFUSAL, followupSends, FOLLOWUP_SEND_REFUSAL, seesStageTabsSomewhere, hasAdminRights, STAGE_NOTE, maskRemark, stageRowFor, maskAnswer, INSTALLMENTS, ORDINALS, INSTALLMENT_DATE, INSTALLMENT_AMOUNT, PAID_THROUGH, PAID_THROUGH_CHOICES,
    DEPARTMENTS, MOVES, STATUS, ALL_STATUSES, LINE_STAGES, LEFT_STAGES, ENDED_STAGES, WORK_STATUSES, CHOICES, DATE_ORDER, isoDay, dayWords, stageNeeds, needsMessage, heldBy, rowProblem, addProblem, START_STAGES, ADD_STAGES, NEW_STUDENT_COLUMNS, ROW_COLORS, ownTeamApplication, ownTeamFollowup, ownTeamMock, ownTeamBranch,
    who, kindOf, canDelete, deleteRefusal, canColor, isAdmin, isManager, isStudent, isReadOnly, teamOf, viewKey, seesRow, canEdit, addableDepartments, newStudentStatus,
    statusChoices, checkMove, movesEveryStage, withdrawsAny, newestSheet, workedSheet, viewFor, inView, teamChanges, sheetViewFor, browsesAll, browseLastColumn, worksOn, seesRowOnEarlier,
  };
});
