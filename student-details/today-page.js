// Today: the first screen, kept quiet on purpose (the owner, 21 Nov 2026, "Option A"):
//   1. a team's own tasks behind a switch: Today and Later (a task rescheduled to a later day), and for the Application Team Missing
//      details; each task is one line, the student's name first, then the task, its kind and its course, late ones first; a press opens
//      the course, how to reach the student, the updates and Mark as done, Reschedule, Reassign and View student profile. Admin and
//      the Manager see instead two lists: the tasks assigned to them and the tasks they assigned (the owner, 27 Nov 2026);
//   2. for the other teams, what needs attention: one short list, a line per kind of work with how many students wait.
// The numbers, charts and buttons live on the Dashboard and on All Students, not here.
(function () {
  const { el, h, api, initials, stagePill, handOn, taskPriority, tagOf, tagLabel, dateText } = window.Portal;
  const view = document.getElementById('view');
  if (new URLSearchParams(location.search).get('notice') === 'admin') {
    history.replaceState(null, '', location.pathname);
    setTimeout(() => { if (window.NiecUI) window.NiecUI.toast('That page is for Admin only.', { type: 'error' }); }, 300);
  }
  const greeting = () => { const hr = new Date().getHours(); return hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'; };
  const shortDay = (iso) => dateText(new Date(iso), 'en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kathmandu' }); // the day in Nepal, as the task's own day
  let me = '';

  // Calm by design (the owner, 15 Nov 2026): the tasks can be narrowed to one kind (Payment, Application, NOC ...); each list shows
  // something new first, then the one waiting longest. There are no priorities (the owner, 15 Nov 2026: they added a choice and
  // showed nowhere).
  let tagFilter = 'all';
  let taskView = ''; // 'mine' (Today), 'upcoming', 'gave', or 'others': which tasks are shown
  // Search (the owner, 15 Nov 2026): a student's name, or any word of a task or its tag, narrows every list at once.
  let searchQ = '';
  const fold = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // Admin and the Manager see the tasks as a Board only, a column per team (the owner, 15 Nov 2026: no List, no "done this week").
  const matches = (x) => (!searchQ || fold(`${x.student} ${x.text} ${tagLabel(tagOf(x, x.stage))} ${x.stage} ${x.course ? `${x.course.university} ${x.course.course}` : ''}`).includes(fold(searchQ)));
  const expanded = new Set();
  // The task a notification was pressed for (its later day opens if it waits there).
  let focusTask = null;
  // One task (portal-ui.js taskCard): the tick (only for whoever the task is for), what to do, its updates, the student, who gave it to
  // whom and when.
  function taskRow(t, refresh) {
    const fromName = t.by === me ? 'You' : t.by || 'Someone';
    // Who has it, by name (the owner, 15 Nov 2026: "Parvati", not "your team"); the team's name when nobody has it as their own team.
    const toName = peopleOf(t.team, t.teamLabel);
    return window.Portal.taskCard(t, {
      // canWrite: only who the server lets write (a view-only Manager reads).
      rowId: t.studentId, me, teams: allTeams, stage: t.stage, unread: t.unread || 0, canWrite: (t.forMe || t.by === me || canAssignAll || t.had), today: todayIso,
      mayTick: t.forMe || (canAssignAll && !t.given), tickTitle: `${t.teamLabel} ticks it when it is done`,
      canChange: t.by === me || canAssignAll, // the tag is changed by whoever gave the task, Admin or the Manager (as the server allows)
      student: { name: t.student, href: '/student?id=' + encodeURIComponent(t.studentId) }, fromName, toName,
      actions: [
        !t.done && (t.forMe || t.by === me || canAssignAll) && ['Reschedule', async () => { if (await window.Portal.scheduleTask(t, { rowId: t.studentId, today: todayIso })) { window.NiecUI.toast('Rescheduled. It waits under Later.', { type: 'success' }); refresh(true); } }],
        (canAssignAll || t.by === me) && ['Edit the task', async () => { if (await window.Portal.editTask(t, { rowId: t.studentId, stage: t.stage })) { window.NiecUI.toast('Task updated. The team is told.', { type: 'success' }); refresh(true); } }],
        t.mayHand && ['Reassign to another team', async () => { if (await handOn(t, { rowId: t.studentId, teams: handTeams })) { window.NiecUI.toast('Reassigned. You can still follow it here.', { type: 'success' }); refresh(true); } }],
        (canAssignAll || t.by === me) && ['Remove the task', async () => { if (await window.NiecUI.confirm('Its updates go with it. Notes and history keeps a line saying who removed it.', { title: 'Remove this task?', danger: true, confirmText: 'Remove' })) { try { await api(`/api/cards/${encodeURIComponent(t.studentId)}/tasks/${t.id}/delete`, {}); refresh(true); } catch (e) { window.NiecUI.toast(e.message, { type: 'error' }); } } }, true],
      ],
      onTick: async (done, folded, finish) => {
        try {
          await api(`/api/cards/${encodeURIComponent(t.studentId)}/tasks/${t.id}`, { done, ...(finish ? { finish } : {}) });
          if (done) doneToast(t, finish, () => refresh(true)); else window.NiecUI.toast('Marked as not done', { type: 'success' });
          await folded;
          refresh(true);
        } catch (e) { window.NiecUI.toast(e.message, { type: 'error' }); throw e; }
      },
      onChanged: () => refresh(true),
    });
  }
  // Version 1.6 (full check, branches 1; answer 8): a task answer that wrote something on the student (a payment, a CAS or visa day)
  // can be undone for 5 seconds, as a change saved on the card can: Undo reopens the task and puts back what it wrote (the same as the
  // card's "Reopen and put it back"). A task closed with words only has nothing to put back.
  function doneToast(t, finish, after) {
    const tag = window.Portal.tagOf ? window.Portal.tagOf(t, t.stage) : t.tag;
    const wrote = (tag === 'payment' || tag === 'visa') && finish && Object.keys(finish).some((k) => !['note', 'confirmed'].includes(k));
    if (!wrote) { window.NiecUI.toast(window.Portal.cheer(), { type: 'success' }); return; }
    window.NiecUI.toast('Saved. The task is done.', { type: 'success', duration: 5000, action: { label: 'Undo', onClick: async () => {
      try {
        await api(`/api/cards/${encodeURIComponent(t.studentId)}/tasks/${t.id}`, { done: false, finish: { revert: true } });
        window.NiecUI.toast('Undone: the task is open again and what it wrote was put back.', { type: 'success' });
      } catch (e) { window.NiecUI.toast(e.message, { type: 'error' }); }
      after();
    } } });
  }
  // How many interview guideline files a University has (asked once a page, when a mock task first opens). If the list cannot be
  // read, the link is offered as before (the guidelines page says itself when there is none).
  let guideCounts = null;
  function guidesFor(university) {
    if (!guideCounts) {
      guideCounts = api('/api/guidelines').then((d) => {
        const m = new Map();
        (d.files || []).forEach((f) => { const k = String(f.university || '').toLowerCase(); m.set(k, (m.get(k) || 0) + 1); });
        return m;
      }).catch(() => null);
    }
    return guideCounts.then((m) => (m ? m.get(String(university || '').toLowerCase()) || 0 : 1));
  }
  let canAssignAll = false; // may give, change and remove any task (Admin and a Manager who is not view-only)
  let seesAll = false; // sees every team's tasks on the Board (Admin and every Manager)
  let todayIso = '';
  let allTeams = [];
  let handTeams = []; // where this person may reassign a task (never their own team)
  // The people a team's tasks go to ("Parvati", "Parvati, Sovat", "Parvati, Sovat +2"); "You" when it is this person alone.
  function peopleOf(team, fallback) {
    const names = ((allTeams.find((x) => x.id === team) || {}).members || []).map((n) => (n === me ? 'You' : n));
    if (!names.length) return fallback || team;
    return names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ');
  }

  // One list of tasks under its own heading, the oldest first and the newest last; the ones done in the last 7 days fold away at the bottom.
  // The tasks sit in one calm list, a hairline between each (the owner, 15 Nov 2026: not a separate box per task).
  function listOf(items, refresh) { const l = el('div', 'td-list'); items.forEach((x) => l.append(taskRow(x, refresh))); return l; }
  // Tasks grouped by their day, each day under a small heading.
  function byDay(items, refresh, into) {
    let day = ''; let l = null;
    items.forEach((x) => { if (x.doOn !== day) { day = x.doOn; into.append(el('h3', 'tdx-group', window.Portal.dayLabel(day, todayIso))); l = el('div', 'tdx-list'); into.append(l); } l.append(rowFor(x, refresh)); });
  }
  function emptyNote(text) {
    const empty = el('div', 'td-empty');
    empty.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    empty.append(el('div', '', text));
    return empty;
  }
  // `mode`: 'today' shows only what is for today (a link points at Later), 'upcoming' only the later days, one heading per day;
  // anything else shows today's tasks with the later ones folded under them.
  function group(title, hint, all, refresh, emptyText, mode) {
    const g = el('div', 'td-group');
    const list = (tagFilter === 'all' ? all : all.filter((x) => tagOf(x, x.stage) === tagFilter)).filter(matches);
    // Today and Later (the owner, 15 and 21 Nov 2026): a task rescheduled to a later day waits under Later and is back under Today on its day.
    const later = (x) => x.doOn && todayIso && x.doOn > todayIso;
    const openAll = list.filter((x) => !x.done);
    const open = openAll.filter((x) => !later(x)).sort((a, b) => taskPriority(b) - taskPriority(a));
    const upcoming = openAll.filter(later).sort((a, b) => a.doOn.localeCompare(b.doOn) || taskPriority(b) - taskPriority(a));
    const head = el('div', 'td-group-head');
    // No sentence above the list (the owner, 15 Nov 2026: only what is needed); just what is new or urgent.
    head.append(el('div'));
    const chips = el('div', 'td-sum');
    // What is new shows as a blue dot on the task and a red dot on the switch, so no extra chip here.
    head.append(chips);
    g.append(head);
    if (mode === 'upcoming') {
      if (!upcoming.length) g.append(emptyNote(searchQ ? `No later task matches \u201c${searchQ}\u201d.` : 'Nothing is planned for a later day. A task you reschedule waits here.'));
      byDay(upcoming, refresh, g);
      return g;
    }
    if (!open.length) {
      const kind = tagFilter !== 'all' ? ` about ${tagLabel(tagFilter).toLowerCase()}` : '';
      const where = mode === 'today' ? 'under Later' : 'below';
      g.append(emptyNote(upcoming.length ? `Nothing${kind} for today. ${upcoming.length} on later days, ${where}.` : searchQ ? `No task for today matches \u201c${searchQ}\u201d.` : kind ? `Nothing${kind} for today.` : emptyText));
    }
    // Every open task shows, however many (the owner, 15 Nov 2026: no "Show all"); a task done leaves Today (it stays on the student's
    // card); the later ones are under the Later switch, or folded under the list in You gave and the others (Admin and the Manager).
    if (open.length) rowsOf(open, refresh, g);
    if (upcoming.length && mode !== 'today') {
      const key = 'up:' + title;
      const shown = expanded.has(key) || upcoming.some((x) => x.id === focusTask) || !open.length;
      const tg = h('button', { class: 'td-up-toggle', type: 'button', 'aria-expanded': String(shown) });
      tg.append(el('span', 'td-up-chev'), el('span', '', `Later days (${upcoming.length})`), el('small', '', `next: ${window.Portal.dayLabel(upcoming[0].doOn, todayIso)}`));
      tg.addEventListener('click', () => { if (shown) expanded.delete(key); else expanded.add(key); refresh(); });
      g.append(tg);
      if (shown) { const box = el('div', 'td-upcoming'); byDay(upcoming, refresh, box); g.append(box); }
    }
    return g;
  }

  // ---- Today for a team (the owner, 21 Nov 2026, "Option A"): one line per task, the student's name first and large, then the task,
  // then the course; a press opens what the task needs: the course and how to reach the student, the updates, and four buttons. ----
  const DAY = 86400000;
  const LATE = 3; // days: a task waiting this long is late and listed first
  const opened = new Set(); // the tasks opened on this page (kept when the list is read again every minute)
  let todayData = null; // the /api/today answer: the Missing details list for the Application Team
  // The office day of a moment, remembered by its text (version 1.4, speed: each task's day was worked out again at every redraw).
  const isoDays = new Map();
  const isoDay = (v) => {
    if (!v) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v);
    const key = String(v);
    if (isoDays.has(key)) return isoDays.get(key);
    if (isoDays.size > 5000) isoDays.clear();
    const d = new Date(v);
    let day = '';
    if (!Number.isNaN(d.getTime())) { try { day = dateText(d, 'en-CA', { timeZone: 'Asia/Kathmandu' }); } catch (e) { day = d.toISOString().slice(0, 10); } }
    isoDays.set(key, day);
    return day;
  };
  // How many days a task has waited: from the day it was given, or from the day it was moved to when that is later (a task moved to
  // today is not late at once).
  const waitDays = (x) => {
    const from = [isoDay(x.at), x.doOn || ''].filter(Boolean).sort().pop();
    if (!from || !todayIso) return 0;
    return Math.max(0, Math.round((Date.parse(todayIso + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / DAY));
  };
  const isLate = (x) => waitDays(x) >= LATE;
  const dayShort = (iso) => (iso ? dateText(new Date(iso + 'T12:00:00Z'), 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');
  // What the task asks, in a few words: "Apply to Coventry University", "Has an offer come from Coventry University?", else its words.
  function titleOf(x) {
    const c = x.course;
    if (x.tag === 'offer' && c) return `Has an offer come from ${c.university}?`;
    // A NOC or Medical task names a university too, and may start "Apply for the NOC": it keeps its own words.
    if (c && (!x.tag || x.tag === 'application') && (x.app || /^apply\b/i.test(String(x.text || '')))) return `Apply to ${c.university}`;
    // Round 13: an agent's "Request application submission" names its first university and how many more (its full words open below).
    const asked = Array.isArray(x.asked) ? x.asked : [];
    if (asked.length) return `Apply to ${asked[0].university}${asked.length > 1 ? ` and ${asked.length - 1} more` : ''}${x.contact && x.contact.agent ? `, for the agent ${x.contact.agent}` : ''}`;
    return String(x.text || '').split('\n')[0];
  }
  // Round 13 (11 Dec 2026): the task's own words, whole, in the opened task when the line above shows only part of them (a task of several
  // lines, as an agent's request with its courses, or a long one cut with "..."). Nothing is shown twice for a short one-line task.
  function wordsOf(x) {
    const words = String(x.text || '').trim();
    if (!words || (words === titleOf(x) && !words.includes('\n') && words.length <= 90)) return null;
    const p = el('p', 'tdx-words', words);
    return p;
  }
  // Round 13: the agent a student came from, as the card says it ("From Agent, Himal Education Hub"), for those the server tells.
  const agentOf = (x) => (x && x.contact && x.contact.agent) || '';
  // The grey line under a closed task: the course, its intake and how many updates.
  function metaOf(x) {
    const c = x.course;
    const n = (x.comments || []).filter((m) => m.text).length;
    // A task with no course of its own says the student's stage and intake instead, so every line reads the same.
    const bits = c ? [c.course, c.intake, x.tag === 'offer' && c.applied ? `applied on ${dayShort(c.applied)}` : ''] : [x.stage, x.intake];
    if (n) bits.push(`${n} update${n === 1 ? '' : 's'}`);
    return bits.filter(Boolean).join(' · ');
  }
  // The course and how to reach the student, in one box. The WhatsApp number opens a chat, the email a new email; a detail not saved
  // says so, with Add (the student's profile).
  function factsOf(x) {
    const box = el('div', 'tdx-facts');
    const c = x.course;
    const cell = (label, value, wide) => { const d = el('div', `tdx-fact${wide ? ' is-wide' : ''}`); d.append(el('span', 'tdx-label', label)); const b = el('b', 'tdx-value'); b.append(value); d.append(b); box.append(d); return d; };
    const missingVal = () => { const w = el('span', 'tdx-missing'); w.append('Not saved '); const a = h('a', { href: '/student?id=' + encodeURIComponent(x.studentId) }, 'Add'); w.append(a); return w; };
    if (c) {
      cell('University', c.university, true);
      cell('Course', c.course || 'Not saved', true);
      cell('Intake', c.intake || 'Not saved');
      if (x.tag === 'offer') cell('Applied on', c.applied ? dayShort(c.applied) : 'Not saved');
      else cell('Level', c.level || 'Not saved');
    }
    const k = x.contact || {};
    cell('Source', k.agent ? `${k.source || 'Agent'}, ${k.agent}` : k.source || 'Not saved', Boolean(c));
    let phone;
    if (k.wa) {
      phone = h('a', { href: `https://wa.me/${k.wa}`, target: '_blank', rel: 'noopener', title: 'Open a WhatsApp chat with the student' }, k.phone);
      phone.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); window.Portal.whatsapp(k.wa, x.student, '', x.studentId); });
    } else phone = k.phone ? k.phone : missingVal();
    cell('WhatsApp', phone, true).classList.add('is-contact');
    const mail = k.email ? h('a', { href: `mailto:${k.email}`, title: 'Write a new email to the student' }, k.email.replace(/@/g, '@\u200b')) /* a long email may break after the @, never in the middle of a word, as on the Mock Team's task line */ : (k.emailText ? k.emailText : missingVal());
    cell('Email', mail, true).classList.add('is-contact');
    return box;
  }

  // ---- The Application Team's opened task (the owner, 23 Nov 2026, approved design F5) ----
  // Used only on the Application Team's own Today (the server sends it the task's `details`, and nobody else); every other team and the Admin board
  // keep the opened task as it was. It shows only what the task needs: for an application, the details needed to submit it, with what is
  // missing listed first, a copy button on every value (the team copies them into the university's portal) and the updates folded away.
  // Student source and the partner are not shown (not needed to submit). The names are those of the student card (Profile, Application details).
  const updOpen = new Set(); // the tasks whose updates are unfolded on this page
  const longDay = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(String(iso || '')) ? dateText(new Date(iso + 'T12:00:00Z'), 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
  const languageShown = (v) => { const t = String(v || '').trim(); return /^\d{4}-\d{2}-\d{2}$/.test(t) ? `Test date, ${longDay(t)}` : t; };
  // What an opened task shows (sections of label and value, only the details that exist) and what is still missing before it can be submitted.
  function appInfo(x) {
    const asked = !x.course && Array.isArray(x.asked) ? x.asked : [];
    // Round 13: an agent's request for one course is that course; for several, each is listed under "Courses the agent asked for".
    const c = x.course || (asked.length === 1 ? { ...asked[0], intake: asked[0].intake || x.intake } : null) || (todayData && todayData.branchTeam ? x.studies : null); const k = x.contact || {}; const d = x.details || {}; // a branch: a task with no course of its own shows the student's
    const many = asked.length > 1;
    const email = k.emailText || ''; const phone = k.phone || '';
    const sections = []; const missing = [];
    const add = (title, list) => { const rows = list.filter(([, v]) => v); if (rows.length) sections.push({ title, rows }); };
    const student = [['WhatsApp', phone], ['Email', email]];
    // The same two lists on a Medical, NOC or Documents task (the owner, 25 Nov 2026): University (the one the task is for, else the student's own) and Student.
    const uniRows = () => [['University', (c && c.university) || d.university], ['Course', (c && c.course) || d.course], ['Level', c && c.level], ['Intake', (c && c.intake) || x.intake]];
    // Round 13: the agent (when the student is an agent's) and the Application documents received, read from the card; never "Missing".
    const docsLine = d.docs ? (d.docs.have >= d.docs.need ? `All ${d.docs.need} received` : `${d.docs.have} of ${d.docs.need} received`) : '';
    const extraRows = [...(agentOf(x) ? [['Agent', agentOf(x)]] : []), ...(docsLine ? [['Documents', docsLine]] : [])];
    const studentRows = () => [['Email', email], ['WhatsApp', phone], ['Passport number', d.passport], ['Date of birth', longDay(d.dob) || d.dob], ['Nationality', d.nationality], ['Address', d.address], ...extraRows];
    const askedRows = () => asked.map((a, i) => [`Course ${i + 1}`, [a.course, a.university].filter(Boolean).join(' at ') + (a.level ? ` (${a.level})` : '')]);
    if (x.tag === 'application') {
      const lang = String(d.language || '').trim();
      const langOk = Boolean(lang) && lang !== 'Test Date';
      add('University', [['University', c && c.university], ['Course', c && c.course], ['Level', c && c.level], ['Intake', c && c.intake], ['Language test', langOk ? languageShown(lang) : '']]);
      add('Student', [['Email', email], ['WhatsApp', phone], ['Passport number', d.passport], ['Date of birth', longDay(d.dob) || d.dob], ['Nationality', d.nationality], ['Address', d.address]]);
      // F5: every detail of the two sections that is empty is listed first as missing (University, Course, Level, Intake, Language test, Email, WhatsApp, Passport number, Date of birth, Nationality, Address).
      [...(many ? [] : [['University', c && c.university], ['Course', c && c.course], ['Level', c && c.level], ['Intake', c && c.intake]]), [lang === 'Test Date' ? 'Language test date' : 'Language test', langOk], ['Email', email], ['WhatsApp number', phone], ['Passport number', d.passport], ['Date of birth', d.dob], ['Nationality', d.nationality], ['Address', d.address]].forEach(([l, v]) => { if (!v) missing.push(l); });
    } else if (x.tag === 'offer') {
      add('University', [['University', c && c.university], ['Course', c && c.course], ['Intake', c && c.intake], ['Applied on', longDay(c && c.applied)]]);
      add('Student', student);
    } else if (x.tag === 'medical') {
      add('University', uniRows());
      add('Student', studentRows());
    } else if (x.tag === 'noc' || x.tag === 'documents') {
      if (x.tag === 'noc') add('University', uniRows());
      add('Student', studentRows());
    } else {
      add('University', [['University', c && c.university], ['Course', c && c.course], ['Level', c && c.level], ['Intake', c && c.intake]]);
      add('Student', student);
    }
    // The owner, 24 Nov 2026: a missing detail is not a banner on top; it sits in its own list (Application or Student) as a Missing row.
    let full = null;
    if (x.tag === 'application') {
      const lang2 = String(d.language || '').trim();
      const langRow = [lang2 === 'Test Date' ? 'Language test date' : 'Language test', lang2 && lang2 !== 'Test Date' ? languageShown(lang2) : ''];
      full = [
        many ? { title: 'Courses the agent asked for', rows: [...askedRows(), ['Intake', x.intake], langRow] }
          : { title: 'University', rows: [['University', c && c.university], ['Course', c && c.course], ['Level', c && c.level], ['Intake', c && c.intake], langRow] },
        { title: 'Student', rows: studentRows() },
      ];
    }
    // A Medical, NOC or Documents task lists each detail, an empty one saying Missing (the owner, 25 Nov 2026): University and Student, or Student alone for Documents.
    if (x.tag === 'offer') full = [{ title: 'University', rows: [...uniRows(), ['Applied on', longDay(c && c.applied)]] }, { title: 'Student', rows: studentRows() }];
    else if (x.tag === 'medical' || x.tag === 'noc') full = [{ title: 'University', rows: uniRows() }, { title: 'Student', rows: studentRows() }];
    else if (x.tag === 'documents') full = [{ title: 'Student', rows: studentRows() }];
    return { sections, missing, full, ready: x.tag === 'application' && !missing.length };
  }
  // A branch's opened task: the Application Team's two lists, University and Student, with what the task has (no Student Source:
  // the branch is the source).
  function branchInfo(x) {
    const c = x.course || x.studies || {}; const k = x.contact || {}; // a task with no course of its own shows the student's
    const sections = [
      { title: 'University', rows: [['University', c.university], ['Course', c.course], ['Level', c.level], ['Intake', c.university ? c.intake || x.intake : ''], ['Applied on', x.tag === 'offer' ? longDay(c.applied) : '']] },
      { title: 'Student', rows: [['Email', k.emailText], ['WhatsApp', k.phone]] },
    ].map((s) => ({ title: s.title, rows: s.rows.filter(([, v]) => v) })).filter((s) => s.rows.length);
    return { sections, missing: [], full: null };
  }
  function copyText(v) {
    try { if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(v).then(() => true, () => false); } catch (e) { /* the older way below */ }
    return Promise.resolve((() => { const t = document.createElement('textarea'); t.value = v; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } t.remove(); return ok; })());
  }
  const COPY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/></svg>';
  const TICK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  function appLine(label, value) {
    const r = el('div', 'tdy-dl');
    const b = h('button', { class: 'tdy-cp', type: 'button', 'aria-label': `Copy ${label}`, title: `Copy ${label}` });
    b.innerHTML = COPY_ICON;
    let timer = null;
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const ok = await copyText(value);
      clearTimeout(timer);
      b.classList.toggle('is-done', ok);
      b.innerHTML = ok ? `${TICK_ICON}<span>Copied</span>` : '<span>Could not copy</span>';
      b.setAttribute('aria-label', ok ? `Copied ${label}` : `Could not copy ${label}`);
      timer = setTimeout(() => { b.classList.remove('is-done'); b.innerHTML = COPY_ICON; b.setAttribute('aria-label', `Copy ${label}`); }, 1600);
    });
    r.append(el('span', 'tdy-l', label), h('span', { class: 'tdy-v', title: String(value) }, String(value).replace(/@/g, '@\u200b')), b); // a long email may break after the @, never in the middle of a word (the copy button copies the value as it is)
    return r;
  }
  // The opened task's details: what is missing first, then the sections.
  function appDetails(x, info) {
    const box = el('div', 'tdy-details');
    if (info.full) {
      const colsF = el('div', 'tdy-cols');
      info.full.forEach((sec) => {
        const sF = el('div', 'tdy-sec'); sF.append(el('div', 'tdy-sech', sec.title));
        sec.rows.forEach(([l, v]) => {
          if (v) { sF.append(appLine(l, v)); return; }
          const r = el('div', 'tdy-dl is-missing-row');
          r.append(el('span', 'tdy-l', l), el('span', 'tdy-v tdy-miss', 'Missing'), h('a', { class: 'tdy-add', href: '/student?id=' + encodeURIComponent(x.studentId), 'aria-label': `Add ${l} on the student card` }, 'Add'));
          sF.append(r);
        });
        colsF.append(sF);
      });
      box.append(colsF);
      return box;
    }
    if (info.missing.length) {
      const first = el('div', 'tdy-first');
      first.append(el('div', 'tdy-sech is-missing', info.missing.length === 1 ? 'Add this before you submit' : `Add these ${info.missing.length} before you submit`));
      info.missing.forEach((l) => {
        const r = el('div', 'tdy-dl');
        r.append(el('span', 'tdy-l', l), el('span', 'tdy-v tdy-miss', 'Missing'), h('a', { class: 'tdy-add', href: '/student?id=' + encodeURIComponent(x.studentId), 'aria-label': `Add ${l} on the student card` }, 'Add on the student card'));
        first.append(r);
      });
      box.append(first);
    }
    const cols = el('div', 'tdy-cols');
    info.sections.forEach((sec) => { const s = el('div', 'tdy-sec'); s.append(el('div', 'tdy-sech', sec.title)); sec.rows.forEach(([l, v]) => s.append(appLine(l, v))); cols.append(s); });
    if (info.sections.length) box.append(cols);
    return box;
  }
  // ---- The Mock Team's opened task, in the same look (the owner, 23 Nov 2026, approved design) ----
  // The server sends `mock` only to the Mock Team's own Today: each mock's day and feedback, the Pre-CAS result, the University and course,
  // and the next mock booked on Bookings. What is held up is said in orange under the waiting time, as the Application Team's missing details.
  const niceTime = (hm) => { const [hh, mm] = String(hm || '').split(':').map(Number); return Number.isFinite(hh) ? `${hh % 12 || 12}:${String(mm || 0).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}` : ''; };
  function mockInfo(x) {
    const m = x.mock || {}; const mocks = m.mocks || [];
    const held = mocks.filter((k) => k.on && k.on <= todayIso);
    const noFeedback = held.find((k) => !k.feedback);
    const done = mocks.filter((k) => k.feedback).length;
    const next = mocks.find((k) => !k.on && !k.said);
    const booked = m.booked || null;
    // The first thing that holds the student up, in the same words as Missing details where it has one.
    let hint = '';
    if (noFeedback) hint = `Feedback ${noFeedback.n} not written`;
    else if (booked && booked.over) hint = `Mock ${booked.mock || ''} not answered`.replace('  ', ' ');
    return { m, mocks, done, next, booked, hint };
  }
  function mockDetails(x, mk) {
    const box = el('div', 'tdy-details');
    const first = el('div', 'tdy-first');
    first.append(el('div', 'tdy-sech', `Mocks \u00b7 ${mk.done} of 4 done`));
    mk.mocks.forEach((k) => {
      const r = el('div', 'tdy-dl');
      const v = el('span', 'tdy-v');
      const bookedHere = mk.booked && !k.on && !k.said && (mk.booked.mock === k.n || (!mk.booked.mock && mk.next && mk.next.n === k.n));
      if (k.feedback) { v.append(k.on ? `Done on ${longDay(k.on)}` : (k.said || 'Done')); v.append(el('span', 'tdy-fb', k.feedback)); }
      else if (k.on && k.on <= todayIso) { v.classList.add('tdy-miss'); v.textContent = `Held on ${longDay(k.on)}, feedback not written`; }
      else if (k.on) v.textContent = `Booked for ${longDay(k.on)}`;
      else if (k.said) v.textContent = k.said;
      else if (bookedHere && mk.booked.over) { v.classList.add('tdy-miss'); v.textContent = `Held on ${longDay(mk.booked.day)}, ${niceTime(mk.booked.time)}, not answered yet`; }
      else if (bookedHere) v.textContent = `Booked for ${longDay(mk.booked.day)}, ${niceTime(mk.booked.time)}`;
      else if (mk.next && mk.next.n === k.n && !mk.m.preCas && !mk.booked) { v.classList.add('tdy-miss'); v.textContent = 'Not booked'; }
      else { v.classList.add('tdy-quiet'); v.textContent = 'Not yet'; }
      r.append(el('span', 'tdy-l', `Mock ${k.n}`), v);
      first.append(r);
    });
    const pre = el('div', 'tdy-dl');
    const pv = el('span', `tdy-v${mk.m.preCas ? '' : ' tdy-quiet'}`, mk.m.preCas || 'No result yet');
    pre.append(el('span', 'tdy-l', 'Pre-CAS interview'), pv);
    first.append(pre);
    box.append(first);
    const k = x.contact || {};
    const cols = el('div', 'tdy-cols');
    const app = el('div', 'tdy-sec');
    app.append(el('div', 'tdy-sech', 'University')); // the same names on every team's task: University and Student (the owner, 25 Nov 2026)
    [['University', mk.m.university], ['Course', mk.m.course], ['Intake', x.intake]].forEach(([l, v]) => { if (v) app.append(appLine(l, v)); });
    if (mk.m.university) {
      const g = el('div', 'tdy-dl');
      const v = el('span', 'tdy-v tdy-quiet', 'Looking…');
      // Version 1.6 (full check, teams 10): the link is offered only when Interview guidelines holds a file for the University;
      // otherwise "No guideline yet", as that page says.
      guidesFor(mk.m.university).then((n) => {
        if (n) { v.classList.remove('tdy-quiet'); v.replaceChildren(h('a', { class: 'tdy-add', href: '/interview-guidelines?university=' + encodeURIComponent(mk.m.university) }, `${mk.m.university} guide`)); }
        else v.textContent = 'No guideline yet';
      });
      g.append(el('span', 'tdy-l', 'Interview guide'), v);
      app.append(g);
    }
    const stu = el('div', 'tdy-sec');
    stu.append(el('div', 'tdy-sech', 'Student'));
    [['Email', k.emailText], ['WhatsApp', k.phone]].forEach(([l, v]) => { if (v) stu.append(appLine(l, v)); });
    [app, stu].forEach((sec) => { if (sec.children.length > 1) cols.append(sec); });
    if (cols.children.length) box.append(cols);
    return box;
  }
  // The updates, folded away with the latest one as a preview; open at once when something is new on them.
  function appUpdates(x, thread, n) {
    // Always open (the owner, 25 Nov 2026): the earlier updates and the box to type and post, with no small "Updates" button to press first.
    const wrap = el('div', 'tdy-updates is-open');
    wrap.append(el('div', 'tdy-upd-head', `Updates${n ? ` · ${n}` : ''}`));
    const panel = el('div', 'tdy-upd-body');
    panel.append(thread);
    wrap.append(panel);
    if (x.unread && thread.markRead) thread.markRead();
    return wrap;
  }
  // One task. `refresh(true)` reads the tasks again.
  function rowFor(x, refresh) {
    const r = el('article', `tdx${x.unread ? ' has-unread' : ''}`);
    r.dataset.taskId = x.id;
    const open = opened.has(x.id) || focusTask === x.id;
    const head = h('div', { class: 'tdx-head', role: 'button', tabindex: '0', 'aria-expanded': String(open), title: open ? 'Close' : 'Open the task' });
    const av = el('span', 'tdx-av', initials(x.student));
    av.setAttribute('aria-hidden', 'true');
    const main = el('div', 'tdx-main');
    // The name opens the student with a click. It is not a link inside the task's button (a control inside a control is an accessibility fault); the opened task has its own View student profile link for the keyboard.
    const name = h('span', { class: 'tdx-name', title: 'View student profile' }, window.Portal.niceName ? window.Portal.niceName(x.student) : x.student);
    name.style.cursor = 'pointer';
    name.addEventListener('click', (e) => { e.stopPropagation(); const go = '/student?id=' + encodeURIComponent(x.studentId); if (e.ctrlKey || e.metaKey) window.open(go, '_blank', 'noopener'); else window.location.href = go; });
    const nameLine = el('div', 'tdx-name-line');
    if (x.unread && !open) { const dot = el('span', 'tdx-new'); dot.title = 'Something new'; nameLine.append(dot); }
    nameLine.append(name);
    const task = el('p', 'tdx-task');
    task.append(el('span', '', titleOf(x)), el('span', `tdx-kind tag-${tagOf(x, x.stage)}`, tagLabel(tagOf(x, x.stage))));
    main.append(nameLine, task);
    // A branch has tasks going both ways, so each line also says who it is from, or which team has it.
    // An agent's own task to NIEC says NIEC's response time instead (round 2, research idea 5): "Sent 2 days ago, waiting on NIEC".
    const said = x.reply && window.CardFields && window.CardFields.agentReply ? window.CardFields.agentReply(x.reply) : null;
    const way = said ? '' : todayData && todayData.branchTeam ? (x.forMe ? `From ${x.by === me ? 'you' : x.by || 'someone'}` : `With the ${x.teamLabel}`) : '';
    const meta = [metaOf(x), way].filter(Boolean).join(' · ');
    if (meta || said) {
      const p = el('p', 'tdx-meta', meta);
      if (said) { if (meta) p.append(' · '); p.append(el('span', `tdx-reply${said.waiting ? ' is-waiting' : ' is-answered'}`, said.text)); }
      main.append(p);
    }
    // Admin's and the Manager's Today: who has the task ("To Asha Demo") or who gave it, kept when the row is opened and closed again.
    const who = whoOf.get(x.id);
    if (who && !open) main.append(el('p', 'dt-who', who));
    const w = waitDays(x);
    const later = x.doOn && todayIso && x.doOn > todayIso;
    const age = el('span', `tdx-age${later ? ' is-later' : w >= LATE ? ' is-late' : ''}`, later ? window.Portal.dayLabel(x.doOn, todayIso) : w >= LATE ? `Waiting ${w} days` : w === 0 ? 'New today' : `${w} day${w === 1 ? '' : 's'}`);
    const chev = el('span', 'tdx-chev');
    chev.setAttribute('aria-hidden', 'true');
    // The Application Team sees how many details an application task still lacks before it is opened (the owner, 23 Nov 2026).
    const info = x.details ? appInfo(x) : null;
    const mk = x.mock ? mockInfo(x) : null; // the Mock Team's own Today (the owner, 23 Nov 2026)
    if (info || mk || (todayData && (todayData.branchTeam || todayData.lead))) r.classList.add('tda-row'); // the server sends `details` only to the Application Team's own Today (the Mock Team has a Missing details list too, so that is not the sign)
    if (info && x.tag === 'application' && !x.done && info.missing.length) {
      const side = el('div', 'tdy-side');
      side.append(age, el('span', 'tdy-hint', `${info.missing.length} detail${info.missing.length === 1 ? '' : 's'} missing`));
      head.append(av, main, side, chev);
    } else if (mk && !x.done && mk.hint) {
      const side = el('div', 'tdy-side');
      side.append(age, el('span', 'tdy-hint', mk.hint));
      head.append(av, main, side, chev);
    } else head.append(av, main, age, chev);
    r.append(head);
    // Opened or closed, the task's own line stays in view (its close button never scrolls away).
    // Version 1.4 (speed): only this task is drawn again. Redrawing the whole page for it made the browser work out the look of every
    // task on Today again (0.4 to 0.6 s on an office computer for Admin). Opening or closing a task changes nothing else on the page;
    // the task opened from the bell is the exception (its Later days group may close with it), so that one still redraws the page.
    const toggle = () => {
      if (opened.has(x.id)) opened.delete(x.id); else opened.add(x.id);
      if (focusTask === x.id) { focusTask = null; refresh(); } else if (r.isConnected) r.replaceWith(rowFor(x, refresh)); else refresh();
      const again = document.querySelector(`.tdx[data-task-id="${x.id}"]`);
      if (again) again.scrollIntoView({ block: 'nearest' });
    };
    head.addEventListener('click', (e) => { if (e.target.closest('a')) return; toggle(); });
    head.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('a')) { e.preventDefault(); toggle(); setTimeout(() => { const hd = document.querySelector('.tdx[data-task-id="' + x.id + '"] .tdx-head'); if (hd) hd.focus({ preventScroll: true }); }, 0); } }); // the row is drawn again: the keyboard stays on it
    if (!open) return r;

    r.classList.add('is-open');
    const body = el('div', 'tdx-body');
    // An Offer request is made by Student Recruit 360 when the application is submitted; any other task says who gave it.
    const given = el('p', 'tdx-given', x.tag === 'offer' ? `Made by Student Recruit 360 when the application was submitted${x.at ? ` on ${dayShort(isoDay(x.at))}` : ''}` : `Given by ${x.by === me ? 'you' : x.by || 'someone'}${x.at ? ` on ${dayShort(isoDay(x.at))}` : ''}`);
    const n = (x.comments || []).filter((m) => m.text).length;
    const thread = window.Portal.taskThread(x, { rowId: x.studentId, me, canWrite: !x.done && (x.forMe || x.by === me || canAssignAll), unread: x.unread || 0, teams: allTeams, today: todayIso, always: true });
    if (info) {
      // The Application Team (the owner, 23 Nov 2026): who gave it and whether it is ready, the details, the folded updates.
      body.classList.add('tdy-body');
      given.classList.add('tdy-given');
      // A branch (the owner, 28 Nov 2026) sees the same details for its own student, said as it gave or received the task.
      if (todayData && todayData.branchTeam && !x.forMe && x.tag !== 'offer') given.textContent = `Given by ${x.by === me ? 'you' : x.by || 'someone'} to the ${x.teamLabel}${x.at ? ` on ${dayShort(isoDay(x.at))}` : ''}`;
      const top = el('div', 'tdy-top');
      top.append(given);
      if (info.ready && !(todayData && todayData.branchTeam)) top.append(el('span', 'tdy-ready', 'Ready to submit'));
      body.append(top, appDetails(x, info), appUpdates(x, thread, n));
    } else if (mk) {
      // The Mock Team, in the same look: who gave it, the mocks so far, Application and Student, the folded updates.
      body.classList.add('tdy-body');
      given.classList.add('tdy-given');
      if (todayData && todayData.branchTeam && !x.forMe && x.tag !== 'offer') given.textContent = `Given by ${x.by === me ? 'you' : x.by || 'someone'} to the ${x.teamLabel}${x.at ? ` on ${dayShort(isoDay(x.at))}` : ''}`;
      const top = el('div', 'tdy-top');
      top.append(given);
      body.append(top, mockDetails(x, mk), appUpdates(x, thread, n));
    } else if (todayData && todayData.branchTeam) {
      // A branch, in the Application Team's look (the owner, 28 Nov 2026): who gave it, University and Student, the updates.
      body.classList.add('tdy-body');
      given.classList.add('tdy-given');
      if (!x.forMe && x.tag !== 'offer') given.textContent = `Given by ${x.by === me ? 'you' : x.by || 'someone'} to the ${x.teamLabel}${x.at ? ` on ${dayShort(isoDay(x.at))}` : ''}`;
      const top = el('div', 'tdy-top');
      top.append(given);
      body.append(top, appDetails(x, branchInfo(x)), appUpdates(x, thread, n));
    } else if (todayData && todayData.lead) {
      // Admin and the Manager, in the same look (the owner, 26 Nov 2026): who gave it, the course and how to reach the student, the updates.
      body.classList.add('tdy-body');
      given.classList.add('tdy-given');
      // A task given to someone also says to whom (the approved design "Admin's Today in the same look", 6 Dec 2026).
      if (who && who.startsWith('To ')) given.textContent += ` · to ${who.slice(3)}`;
      const top = el('div', 'tdy-top');
      top.append(given);
      body.append(top, factsOf(x), appUpdates(x, thread, n));
    } else {
      body.append(given, factsOf(x));
      // The updates: the conversation on the task, and the box to write one.
      const ups = el('div', 'tdx-updates');
      ups.append(el('p', 'tdx-label', `Updates on this task${n ? ` · ${n}` : ''}`));
      ups.append(thread);
      body.append(ups);
    }
    // Round 13: the task's whole words under who gave it, and on an agent's payment request a link to Payments to the agent (Admin and the
    // Manager: the server sends agentId to them only).
    const words = wordsOf(x);
    const anchor = body.querySelector(':scope > .tdy-top, :scope > .tdx-given');
    if (words && anchor) anchor.after(words);
    if (x.agentId) {
      const go = h('a', { class: 'tdx-paylink', href: `/agents?open=${encodeURIComponent(x.agentId)}#agPay` }, 'Open Payments to the agent');
      (words || anchor || body.firstChild).after(go);
    }
    if (x.unread && thread.markRead) { thread.markRead(); r.classList.remove('has-unread'); }
    r.openThread = () => { if (thread.markRead) thread.markRead(); };
    // Mark as done, Reschedule, Reassign, View student profile (the owner, 21 Nov 2026); Edit and Remove for whoever gave it.
    const acts = el('div', 'tdx-actions');
    if (!x.done && (x.forMe || (canAssignAll && !x.given))) {
      const done = h('button', { class: 'btn btn-primary tdx-done', type: 'button' });
      done.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
      done.append('Mark as done');
      done.addEventListener('click', async () => {
        if (done.disabled) return;
        done.disabled = true; // one window at a time: a second press while it is open does nothing
        const finish = await window.Portal.doneDialog(x, { rowId: x.studentId, stage: x.stage, student: { name: x.student }, today: todayIso, app: Boolean(x.details), mockLook: Boolean(x.mock) });
        if (!finish) { done.disabled = false; done.focus(); return; } // closed without saving: the keyboard is back on the button
        try {
          await api(`/api/cards/${encodeURIComponent(x.studentId)}/tasks/${x.id}`, { done: true, finish });
          doneToast(x, finish, () => refresh(true));
          opened.delete(x.id);
          refresh(true);
        } catch (e) { done.disabled = false; window.NiecUI.toast(e.message, { type: 'error' }); }
      });
      acts.append(done);
    }
    if (!x.done && (x.forMe || x.by === me || canAssignAll)) {
      acts.append(h('button', { class: 'btn', type: 'button', onclick: async () => { if (await window.Portal.scheduleTask(x, { rowId: x.studentId, today: todayIso })) { window.NiecUI.toast('Rescheduled. It waits under Later.', { type: 'success' }); refresh(true); } } }, 'Reschedule'));
    }
    if (x.mayHand) acts.append(h('button', { class: 'btn', type: 'button', onclick: async () => { if (await handOn(x, { rowId: x.studentId, teams: handTeams })) { window.NiecUI.toast('Reassigned.', { type: 'success' }); refresh(true); } } }, 'Reassign'));
    acts.append(h('a', { class: 'btn tdx-profile', href: '/student?id=' + encodeURIComponent(x.studentId) }, 'View student profile'));
    const mayEdit = canAssignAll || (x.by === me && x.tag !== 'offer'); // an Offer request is Student Recruit 360's own: Admin may change it
    // The Application Team's task has no "..." (the owner, 24 Nov 2026: removed); a task is edited or removed on the student card.
    // Whoever gave the task removes it, on every team's Today (the owner, 7 Dec 2026): the Application Team's and the Mock Team's rows show
    // the menu only then.
    const menu = (info || mk) && !mayEdit ? null : window.Portal.taskMenu([ // the Mock Team's neither (the approved design, 23 Nov 2026)
      mayEdit && ['Edit the task', async () => { if (await window.Portal.editTask(x, { rowId: x.studentId, stage: x.stage })) { window.NiecUI.toast('Task updated. The team is told.', { type: 'success' }); refresh(true); } }],
      mayEdit && ['Remove the task', async () => { if (await window.NiecUI.confirm('Its updates go with it. Notes and history keeps a line saying who removed it.', { title: 'Remove this task?', danger: true, confirmText: 'Remove' })) { try { await api(`/api/cards/${encodeURIComponent(x.studentId)}/tasks/${x.id}/delete`, {}); refresh(true); } catch (e) { window.NiecUI.toast(e.message, { type: 'error' }); } } }, true],
    ]);
    if (menu) acts.append(menu);
    body.append(acts);
    r.append(body);
    return r;
  }
  // A list of tasks; the late ones first under their own heading when there are any (the owner, 21 Nov 2026).
  function rowsOf(items, refresh, into) {
    const late = items.filter(isLate);
    const rest = items.filter((x) => !isLate(x));
    const list = (xs) => { const l = el('div', 'tdx-list'); xs.forEach((x) => l.append(rowFor(x, refresh))); return l; };
    if (late.length) {
      into.append(el('h3', 'tdx-group is-late', `Late, do these first · ${late.length}`), list(late));
      if (rest.length) into.append(el('h3', 'tdx-group', `Today · ${rest.length}`));
    }
    if (rest.length) into.append(list(rest));
  }
  // Missing details (the owner, 21 Nov 2026): every student the Application Team can correct whose application, passport or medical
  // details are missing or do not add up; one line per problem and one button, Fix it.

  // ---- The Application Team's Today screen (the owner, 23 Nov 2026, approved design F5, to be followed strictly) ----
  // The date and "Today", the three tabs at the right, a search box and the kinds in one row, "Late, do these first" and "Today" each in its own
  // panel, one row per task with an arrow; Missing details and the "everything is done" state in the same look. Only the Application Team
  // gets it (the server says so with `appTeam`); every other team and the Admin board keep their own Today.
  let appSegSlot = null;
  // The Mock Team gets the same screen (the owner, 23 Nov 2026, approved design): the server says so with `mockTeam`.
  // And a branch (the owner, 26 Nov 2026): the same screen, said with branchTeam.
  const teamLook = (d) => Boolean(d && (d.appTeam || d.mockTeam || d.branchTeam || d.kind === 'bd')); // Business Development: the teams' look (round 3)
  const isAppToday = () => teamLook(todayData);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function appGroup(title, items, refresh, late) {
    const g = el('div', 'tda-group');
    g.append(el('h2', `tda-gh${late ? ' is-late' : ''}`, `${title} · ${items.length}`));
    const panel = el('div', 'tdx-list tda-panel');
    items.forEach((x) => panel.append(rowFor(x, refresh)));
    g.append(panel);
    return g;
  }
  function appClear(title, line, button) {
    const c = el('div', 'tda-clear');
    const ring = el('span', 'tda-clear-ring');
    ring.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>';
    c.append(ring, el('div', 'tda-clear-title', title), el('div', 'tda-clear-line', line));
    if (button) c.append(button);
    return c;
  }
  function appTasksPanel(t, refresh) {
    canAssignAll = Boolean(t.canAssign);
    seesAll = Boolean(t.seesAll);
    todayIso = t.today || todayIso;
    allTeams = t.teams || [];
    handTeams = t.handTeams || [];
    if (t.me) me = t.me;
    const box = el('section', 'tda-tasks');
    const later = (x) => x.doOn && todayIso && x.doOn > todayIso;
    const open = t.tasks.filter((x) => x.forMe && !x.done);
    const missingAll = (todayData && todayData.missing) || [];
    // A branch (the owner, 28 Nov 2026): the same screen, switching between the tasks assigned to it and the tasks it assigned.
    const branch = Boolean(todayData && todayData.branchTeam);
    const gave = branch ? t.tasks.filter((x) => !x.done && !x.forMe && (x.given || x.by === me)) : [];
    const bothWays = [...open, ...gave];
    // Branch (the owner, 28 Nov 2026): only the two views, no Late and no Later; a task planned for a later day stays in its list.
    const VIEWS = branch
      ? [['mine', 'Assigned to you', open], ['gave', 'Assigned by you', gave]]
      : [['mine', 'Today', open.filter((x) => !later(x))], ['upcoming', 'Later', open.filter(later)], ['missing', 'Missing details', missingAll]];
    // Business Development has no Missing details (it changes no profile, answer 76.4): its Today has Late, Today and Later (round 3).
    const noMissing = Boolean(todayData && todayData.kind === 'bd');
    if (noMissing) VIEWS.pop();
    if (!VIEWS.some((v) => v[0] === taskView)) taskView = 'mine';
    // The three tabs, at the right of the title.
    const seg = el('div', 'tda-seg');
    seg.setAttribute('role', 'tablist');
    seg.setAttribute('aria-label', 'Which tasks');
    VIEWS.forEach(([k, label, list]) => {
      const b = h('button', { class: 'tda-view', type: 'button', role: 'tab', 'aria-selected': String(taskView === k) }, label);
      // Every tab shows its number, 0 included (approved design F5: "Today 0", "Missing details 0").
      b.append(el('span', 'tda-view-n', String(list.length > 999 ? '999+' : list.length)));
      if (list.reduce((m, x) => m + (x.unread || 0), 0)) { const dot = el('span', 'td-view-dot', ''); dot.title = 'Something new'; b.append(dot); }
      b.addEventListener('click', () => { taskView = k; tagFilter = 'all'; refresh(); });
      seg.append(b);
    });
    const F6 = !!(appSegSlot && teamLook(todayData)); // Application Team and, the same layout, the Mock Team (design F6): the tabs go in the filter row, the search box up by the bell
    if (appSegSlot && !F6) appSegSlot.replaceChildren(seg);
    const view = VIEWS.find((v) => v[0] === taskView);
    // The search box and the kinds, in one row.
    const bar = el('div', 'tda-bar');
    if (F6) bar.append(seg);
    if (t.tasks.length || missingAll.length) {
      const field = el('label', 'tda-search');
      const q = el('input', 'td-search-input');
      q.type = 'search'; q.placeholder = view[0] === 'missing' || (window.matchMedia && window.matchMedia('(max-width: 480px)').matches) ? 'Search a student' : 'Search a student or a task'; // a phone: the short words (full check, branches 7)
      q.value = searchQ; // the words typed stay in the box when the list redraws (polish, 10 Dec 2026: it emptied after each letter)
      q.setAttribute('aria-label', 'Search a student or a task');
      let timer = null;
      q.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          const at = q.selectionStart;
          searchQ = q.value.trim();
          refresh();
          const again = document.querySelector('.tda-search .td-search-input');
          if (again) { again.focus(); try { again.setSelectionRange(at, at); } catch (e) { /* not a text box */ } }
        }, 180);
      });
      q.addEventListener('keydown', (e) => { if (e.key === 'Escape' && q.value) { e.preventDefault(); q.value = ''; q.dispatchEvent(new Event('input')); } });
      field.append(q);
      if (F6) appSegSlot.replaceChildren(field); else bar.append(field);
      if (searchQ && view[0] !== 'missing') {
        const n = bothWays.filter(matches).length;
        bar.append(el('span', 'td-search-n', n ? `${n} open task${n === 1 ? '' : 's'} found` : 'No open task found'));
      }
    }
    // Built for every tab, Missing details too (polish, 10 Dec 2026: the four numbers went away on that tab, and the tabs jumped up
    // from under the pointer).
    const tiles = () => {
      // Four numbers at the top (the Application Team's Apple look, the owner, 24 Nov 2026): what is late, what is for today, what waits
      // for a later day and who has details missing. Each opens its tab.
      const nLate = open.filter((x) => !later(x) && isLate(x)).length;
      const box2 = el('div', `tda-tiles${branch ? ' is-two' : noMissing ? ' is-three' : ''}`);
      const four = branch
        ? [['Assigned to you', VIEWS[0][2].length, nLate ? `For you to do, ${nLate} late` : 'For you to do', 'mine', nLate ? 'is-late' : ''], ['Assigned by you', VIEWS[1][2].length, todayData && todayData.agent ? 'With NIEC' : 'With our teams', 'gave', '']]
        : [['Late', nLate, 'Waiting 3 days or more', 'mine', nLate ? 'is-late' : ''], ['Today', VIEWS[0][2].length, nLate ? `Tasks for today, ${nLate} of them late` : 'Tasks for today', 'mine', ''], ['Later', VIEWS[1][2].length, 'Planned for a later day', 'upcoming', ''], ['Missing details', missingAll.length, 'Students to complete', 'missing', missingAll.length ? 'is-miss' : '']];
      if (noMissing && !branch) four.pop();
      four.forEach(([label, n, line, view2, cls]) => {
        const tile = h('button', { class: `tda-tile ${cls}`.trim(), type: 'button', 'aria-label': `${label}: ${n}. ${line}` });
        // A space between the three words (the tile lays them out as blocks, so nothing moves): read together they match the tile's name
        // (label in name, round 9, 10 Dec 2026: "Late6Waiting" was not in "Late: 6. Waiting ...").
        tile.append(el('span', 'tda-tile-k', label), ' ', el('span', 'tda-tile-n', String(n)), ' ', el('span', 'tda-tile-s', line));
        tile.addEventListener('click', () => { taskView = view2; tagFilter = 'all'; refresh(); });
        box2.append(tile);
      });
      return box2;
    };
    if (view[0] === 'missing') {
      if (teamLook(todayData)) box.append(tiles());
      box.append(bar, appMissingPanel(refresh));
      return box;
    }
    const pool = view[2].filter(matches);
    const count = {};
    pool.forEach((x) => { const k = tagOf(x, x.stage); count[k] = (count[k] || 0) + 1; });
    if (tagFilter !== 'all' && !count[tagFilter]) tagFilter = 'all';
    const pills = F6 ? el('div', 'tda-pills') : bar;
    if (F6) { pills.setAttribute('role', 'tablist'); pills.setAttribute('aria-label', 'Kind of task'); }
    if (F6) bar.append(pills);
    // The kinds only when there is a task to sort (live QA, 6 Dec 2026: a row of zeros over "Nothing is waiting" said nothing).
    if (pool.length) {
      const pill = (k, label, n) => {
        const b = h('button', { class: 'tda-pill', type: 'button', role: 'tab', 'aria-selected': String(tagFilter === k) }, label);
        b.append(el('span', 'tda-pill-n', String(n)));
        b.addEventListener('click', () => { tagFilter = k; refresh(); });
        pills.append(b);
      };
      pill('all', 'All', pool.length);
      ((window.CardFields && window.CardFields.TASK_TAGS) || []).forEach(([k, label]) => { if (count[k] || tagFilter === k || (todayData && todayData.mockTeam && /^mock/.test(k))) pill(k, label, count[k] || 0); }); // the Mock Team always sees its four kinds (the owner, 25 Nov 2026)
    }
    if (teamLook(todayData)) box.append(tiles()); // the Application Team and, the same four numbers, the Mock Team (the owner, 24 Nov 2026)
    box.append(bar);
    const list = (tagFilter === 'all' ? pool : pool.filter((x) => tagOf(x, x.stage) === tagFilter));
    if (!list.length) {
      if (searchQ) box.append(appClear(`No ${view[0] === 'upcoming' ? 'later task' : branch ? 'task here' : 'task for today'} matches “${searchQ}”`, 'Try another word.', null));
      else if (view[0] === 'upcoming') box.append(appClear('Nothing is planned for a later day', 'A task you reschedule waits here.', null));
      else if (view[0] === 'gave') box.append(todayData && todayData.agent ? appClear('Nothing is waiting on NIEC', 'Press Assign a task to ask NIEC for something.', null) : appClear('Nothing is waiting on our teams', 'Press Assign a task to ask a team for something.', null));
      else if (branch) {
        const n = VIEWS[1][2].length;
        const go = n ? h('button', { class: 'tda-pill tda-clear-btn', type: 'button' }, `See Assigned by you (${n})`) : null;
        if (go) go.addEventListener('click', () => { taskView = 'gave'; tagFilter = 'all'; refresh(); });
        box.append(appClear('Nothing is waiting for you', todayData && todayData.agent ? 'A task NIEC gives you appears here.' : 'A task a team assigns to your branch appears here.', go));
      } else {
        const next = open.filter(later).sort((a, b) => a.doOn.localeCompare(b.doOn) || taskPriority(b) - taskPriority(a))[0];
        const nMiss = missingAll.length;
        // One heading and a different line under it (live QA, 6 Dec 2026: the heading's words were said again in the line).
        let line = nMiss ? `${plural(nMiss, 'student has', 'students have')} something missing.` : 'No detail is missing either.';
        if (next) { const lab = window.Portal.dayLabel(next.doOn, todayIso); line += ` The next task is ${lab === 'Tomorrow' ? 'tomorrow' : `on ${lab}`}: ${titleOf(next)}${next.student ? ` for ${window.Portal.niceName ? window.Portal.niceName(next.student) : next.student}` : ''}.`; }
        const nLater = open.filter(later).length;
        const go = nLater ? h('button', { class: 'tda-pill tda-clear-btn', type: 'button' }, `See Later (${nLater})`) : (nMiss ? h('button', { class: 'tda-pill tda-clear-btn', type: 'button' }, `See Missing details (${nMiss})`) : null);
        if (go) go.addEventListener('click', () => { taskView = nLater ? 'upcoming' : 'missing'; tagFilter = 'all'; refresh(); });
        box.append(appClear(nMiss ? 'Nothing is waiting today' : 'Everything is done for today', line, go));
      }
      return box;
    }
    if (view[0] === 'upcoming') {
      const sorted = list.slice().sort((a, b) => a.doOn.localeCompare(b.doOn) || taskPriority(b) - taskPriority(a));
      let day = ''; let bucket = [];
      const flush = () => { if (bucket.length) box.append(appGroup(window.Portal.dayLabel(day, todayIso), bucket, refresh, false)); bucket = []; };
      sorted.forEach((x) => { if (x.doOn !== day) { flush(); day = x.doOn; } bucket.push(x); });
      flush();
      return box;
    }
    const sorted = list.slice().sort((a, b) => taskPriority(b) - taskPriority(a));
    const lateOnes = sorted.filter(isLate);
    const rest = sorted.filter((x) => !isLate(x));
    const theirs = view[0] === 'gave'; // what a branch assigned is waited for, not done by it
    if (lateOnes.length) box.append(appGroup(theirs ? 'Late' : 'Late, do these first', lateOnes, refresh, true));
    if (rest.length) box.append(appGroup(theirs ? 'Waiting' : 'Today', rest, refresh, false));
    return box;
  }
  // Missing details in the same look: how many students, then one row each.
  function appMissingPanel(refresh) {
    const box = el('div', 'tda-group');
    const all = (todayData && todayData.missing) || [];
    const list = all.filter((m) => !searchQ || fold(`${m.name} ${m.lines.map((l) => l.text).join(' ')}`).includes(fold(searchQ)));
    if (!list.length) { box.append(appClear(searchQ ? `No student matches “${searchQ}”` : 'Nothing is missing', searchQ ? 'Try another word.' : 'Every detail is in.', null)); return box; }
    box.append(el('h2', 'tda-gh', `${plural(list.length, 'student has', 'students have')} something missing`));
    if (!missStarted) { missStarted = true; const f = list[0]; missOpen.add(f.id || f.name); }
    // Every open intake (answer 73, 10 Dec 2026): the server sends them newest first; with more than one, each has its own heading.
    const intakes = [...new Set(list.map((m) => m.intake || ''))];
    intakes.forEach((name) => {
      const mine = list.filter((m) => (m.intake || '') === name);
      if (intakes.length > 1) box.append(el('h3', 'tda-gh tda-gh-intake', `${name || 'No intake'} \u00b7 ${plural(mine.length, 'student', 'students')}`));
      const panel = el('div', 'tdx-list tda-panel');
      mine.forEach((m) => panel.append(missingRowApp(m, refresh, m.id || m.name)));
      box.append(panel);
    });
    return box;
  }
  // The Application Team's Missing details (the owner, 23 Nov 2026, approved design F5): one student per row with an arrow, "N things missing"
  // when closed; opened, each problem on its own line with its button. The first student's row starts open. What is listed and where the
  // buttons go are exactly as before.
  const missOpen = new Set();
  let missStarted = false;
  function missingRowApp(m, refresh, key) {
    const open = missOpen.has(key);
    const r = el('article', `tdx tdx-miss tdy-missrow tda-row${open ? ' is-open' : ''}`);
    r.dataset.missKey = key;
    const head = h('div', { class: 'tdx-head', role: 'button', tabindex: '0', 'aria-expanded': String(open), title: open ? 'Close' : 'Open' });
    const av = el('span', 'tdx-av', initials(m.name));
    av.setAttribute('aria-hidden', 'true');
    const main = el('div', 'tdx-main');
    const shownName = window.Portal.niceName ? window.Portal.niceName(m.name) : m.name;
    const nameLine = el('div', 'tdx-name-line');
    const nameEl = el('span', 'tdx-name', shownName);
    if (m.id) { nameEl.title = 'View student profile'; nameEl.style.cursor = 'pointer'; nameEl.addEventListener('click', (e) => { e.stopPropagation(); const go = '/student?id=' + encodeURIComponent(m.id); if (e.ctrlKey || e.metaKey) window.open(go, '_blank', 'noopener'); else window.location.href = go; }); } // not a link inside the row's button (accessibility); the opened row keeps its own link
    nameLine.append(nameEl);
    main.append(nameLine, el('p', 'tdx-meta', [m.stage, m.intake].filter(Boolean).join(' \u00b7 ')));
    // One line per thing missing: a line that names several details ("No passport number, address or receiving partner") is shown as one line each.
    const lines = m.lines.flatMap((ln) => (Array.isArray(ln.items) && ln.items.length ? ln.items.map((it) => ({ ...ln, text: `No ${it}`, items: null })) : [ln]));
    const n = lines.length;
    const count = el('span', 'tdy-misscount', `${n} ${n === 1 ? 'thing' : 'things'} missing`);
    const chev = el('span', 'tdx-chev');
    chev.setAttribute('aria-hidden', 'true');
    head.append(av, main, count, chev);
    r.append(head);
    const toggle = () => {
      if (missOpen.has(key)) missOpen.delete(key); else missOpen.add(key);
      refresh();
      // The row is drawn again: the keyboard stays on it.
      setTimeout(() => { const again = [...document.querySelectorAll('.tdy-missrow')].find((n) => n.dataset.missKey === key); const hd = again && again.querySelector('.tdx-head'); if (hd) hd.focus({ preventScroll: true }); }, 0);
    };
    head.addEventListener('click', (e) => { if (e.target.closest('a')) return; toggle(); });
    head.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('a')) { e.preventDefault(); toggle(); } });
    if (!open) return r;
    const body = el('div', 'tdx-body tdy-body tdy-missbody');
    // The same place as before: a line about a Medical task is fixed by finishing that task; everything else on the student card.
    const onTask = m.lines.every((ln) => ln.taskId) ? (tasksNow.find((t) => t.id === m.lines[0].taskId) || null) : null;
    const acts = m.lines.filter((ln) => ln.action && /^\/[\w-]/.test(ln.action.href || '')).map((ln) => ln.action);
    const act = acts.find((a) => a.label === 'Answer') || acts[0];
    const ownAct = Boolean(todayData && todayData.mockTeam); // the Mock Team's lines each have their own button (Answer, Booking link, Write feedback)
    lines.forEach((ln, i) => {
      const cls = `${i === 0 ? 'btn btn-primary' : 'btn'} tdx-fix`;
      const mine = ownAct && ln.action && /^\/[\w-]/.test(ln.action.href || '') ? ln.action : null;
      // A line fixed by finishing one task (a mock to answer in its Feedback task) opens that task, whatever the other lines say.
      const lnTask = ln.taskId && ln.taskLabel ? tasksNow.find((t) => t.id === ln.taskId) : null;
      const fix = lnTask ? h('button', { class: cls, type: 'button', onclick: () => goTo(lnTask, refresh) }, ln.taskLabel)
        : mine ? h('a', { class: cls, href: mine.href }, mine.label) : act ? h('a', { class: cls, href: act.href }, act.label)
        : onTask ? h('button', { class: cls, type: 'button', onclick: () => goTo(onTask, refresh) }, 'Fix it')
        : h('a', { class: cls, href: '/student?id=' + encodeURIComponent(m.id) }, 'Fix it');
      const line = el('div', 'tdy-pr');
      line.append(el('span', 'tdy-pr-text', String(ln.text).replace(/\.$/, '')), fix);
      body.append(line);
    });
    r.append(body);
    return r;
  }
  function missingPanel(refresh) {
    const box = el('div', 'td-group');
    const all = (todayData && todayData.missing) || [];
    const list = all.filter((m) => !searchQ || fold(`${m.name} ${m.lines.map((l) => l.text).join(' ')}`).includes(fold(searchQ)));
    if (!list.length) { box.append(emptyNote(searchQ ? `No student matches “${searchQ}”.` : 'Nothing is missing. Every detail is in.')); return box; }
    const l = el('div', 'tdx-list');
    list.forEach((m) => {
      const r = el('article', 'tdx tdx-miss');
      const head = el('div', 'tdx-head');
      const av = el('span', 'tdx-av', initials(m.name));
      av.setAttribute('aria-hidden', 'true');
      const main = el('div', 'tdx-main');
      const nameLine = el('div', 'tdx-name-line');
      const shownName = window.Portal.niceName ? window.Portal.niceName(m.name) : m.name;
      // A booking not matched to a student yet (the Mock Team) has no card to open.
      nameLine.append(m.id ? h('a', { class: 'tdx-name', href: '/student?id=' + encodeURIComponent(m.id), title: 'View student profile' }, shownName) : el('span', 'tdx-name', shownName));
      main.append(nameLine, el('p', 'tdx-meta', [m.stage, m.intake].filter(Boolean).join(' · ')));
      const ul = el('ul', 'tdx-problems');
      m.lines.forEach((ln) => ul.append(el('li', '', ln.text)));
      main.append(ul);
      // A line about a Medical task is fixed by finishing that task; everything else on the student's profile.
      const onTask = m.lines.every((ln) => ln.taskId) ? (tasksNow.find((t) => t.id === m.lines[0].taskId) || null) : null;
      // The Mock Team's lines say what to do (Write feedback, Answer, Copy booking link) and where (the owner, 22 Nov 2026).
      const acts = m.lines.filter((ln) => ln.action && /^\/[\w-]/.test(ln.action.href || '')).map((ln) => ln.action);
      const act = acts.find((a) => a.label === 'Answer') || acts[0]; // a mock to answer comes first
      const fix = act ? h('a', { class: 'btn btn-primary tdx-fix', href: act.href }, act.label)
        : onTask ? h('button', { class: 'btn btn-primary tdx-fix', type: 'button', onclick: () => goTo(onTask, refresh) }, 'Fix it')
        : h('a', { class: 'btn btn-primary tdx-fix', href: '/student?id=' + encodeURIComponent(m.id) }, 'Fix it');
      head.append(av, main, fix);
      r.append(head);
      l.append(r);
    });
    box.append(l);
    return box;
  }
  let tasksNow = []; // the tasks as last read (Missing details points at a Medical task)
  const whoOf = new Map(); // Admin's and the Manager's Today: a task's "To Asha Demo" / "From you", by task id (set by leadPanel)

  // ---- Today for Admin, the Manager and a branch (the owner, 27 Nov 2026): two lists of open tasks, nothing else ----
  // "Assigned to you": what this person is to do, the late ones first. "Assigned by you": what they gave to others, under the team
  // that has it, with who that is. A task opens as everywhere on Today (updates, Mark as done, Reschedule, Reassign, Edit, Remove).
  function leadPanel(t, refresh) {
    canAssignAll = Boolean(t.canAssign);
    seesAll = Boolean(t.seesAll);
    todayIso = t.today || todayIso;
    allTeams = t.teams || [];
    handTeams = t.handTeams || [];
    if (t.me) me = t.me;
    const later = (x) => Boolean(x.doOn && todayIso && x.doOn > todayIso);
    const first = (a, b) => (later(a) - later(b)) || (later(a) ? a.doOn.localeCompare(b.doOn) : 0) || taskPriority(b) - taskPriority(a);
    const open = t.tasks.filter((x) => !x.done).sort(first);
    const rows = (items, who) => {
      const l = el('div', 'tdx-list');
      items.forEach((x) => {
        const words = who(x);
        if (words) whoOf.set(x.id, words); else whoOf.delete(x.id);
        l.append(rowFor(x, refresh));
      });
      return l;
    };
    const column = (key, title, items, none) => {
      const c = el('section', `dt-col dt-${key}`);
      c.setAttribute('aria-labelledby', `dt-h-${key}`);
      const head = el('div', 'dt-head');
      const h2 = el('h2', '', title);
      h2.id = `dt-h-${key}`;
      head.append(h2, el('span', 'dt-n', String(items.length)));
      const late = items.filter((x) => !later(x) && isLate(x)).length;
      if (late) head.append(el('span', 'dt-late', `${late} late`));
      c.append(head);
      if (!items.length) {
        // Nothing for this person (the approved design "Admin's Today in the same look", 6 Dec 2026): a green tick and a short title.
        const p = el('div', 'dt-none');
        // Both lists empty the same way (the Manager's QA of 7 Dec): the tick, then the title; "Assigned by you" keeps its own words.
        const ico = el('span', 'dt-none-ico');
        ico.setAttribute('aria-hidden', 'true');
        ico.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>';
        if (key === 'to') p.append(ico, el('b', 'dt-none-t', 'Nothing is waiting for you'), el('span', 'dt-none-d', none));
        else p.append(ico, el('b', 'dt-none-t', 'Nothing to follow up'), el('span', 'dt-none-d', 'No open task you gave is waiting.')); // the same two lines as its neighbour, so both boxes are one height (the owner, 7 Dec: calmer)
        c.append(p);
      }
      return c;
    };

    const mine = open.filter((x) => x.forMe);
    const toMe = column('to', 'Assigned to you', mine, 'No open task is assigned to you.');
    const from = (x) => `From ${x.by === me ? 'you' : x.by || 'someone'}`;
    const parts = [['Late, do these first', mine.filter((x) => !later(x) && isLate(x)), ' is-late'], ['Today', mine.filter((x) => !later(x) && !isLate(x)), ''], ['Later', mine.filter(later), '']]
      .filter(([, items]) => items.length);
    parts.forEach(([label, items, cls]) => {
      // A single list of today's tasks needs no heading of its own.
      if (parts.length > 1 || label !== 'Today') toMe.append(el('h3', `tdx-group${cls}`, `${label} · ${items.length}`));
      toMe.append(rows(items, from));
    });

    const given = open.filter((x) => !x.forMe && (x.given || x.by === me));
    const byMe = column('by', 'Assigned by you', given, 'No open task.');
    const teams = [...new Set([...allTeams.map((x) => x.id), ...given.map((x) => x.team)])];
    teams.forEach((id) => {
      const items = given.filter((x) => x.team === id);
      if (!items.length) return;
      // The team in small capitals, then its count in plain figures (board D1: "APPLICATION TEAM  · 5").
      const g = el('h3', 'tdx-group', items[0].teamLabel || id);
      g.append(el('span', 'tdx-group-n', `· ${items.length}`));
      byMe.append(g);
      const people = ((allTeams.find((x) => x.id === id) || {}).members || []).length;
      // Round 13: a task given to an agent says which agent ("To Himal Education Hub"): the agent has no people at NIEC.
      byMe.append(rows(items, (x) => (people ? `To ${peopleOf(x.team, x.teamLabel)}` : x.team === 'agent' && agentOf(x) ? `To ${agentOf(x)}` : '')));
    });

    const box = el('div', 'dt-cols');
    box.append(toMe, byMe);
    return box;
  }

  function tasksPanel(t, refresh) {
    if (isAppToday() && !t.seesAll) return appTasksPanel(t, refresh); // the Application Team's own Today (approved design F5)
    canAssignAll = Boolean(t.canAssign);
    seesAll = Boolean(t.seesAll);
    todayIso = t.today || todayIso;
    allTeams = t.teams || [];
    handTeams = t.handTeams || [];
    if (t.me) me = t.me;
    const box = el('section', 'td-tasks');
    const head = el('div', 'td-tasks-head');
    const titles = el('div');
    titles.append(el('h2', '', 'Tasks'));
    head.append(titles);
    box.append(head);
    // The search box: a student's name or any word of a task. The list redraws as it is typed and the box keeps the cursor.
    if (t.tasks.length || (todayData && todayData.missing && todayData.missing.length)) {
      const sb = el('div', 'td-search');
      const q = el('input', 'td-search-input');
      q.type = 'search'; q.placeholder = 'Find a student, university or task   ( / )'; q.value = searchQ;
      q.setAttribute('aria-label', 'Find a student, university or task');
      let timer = null;
      q.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          const at = q.selectionStart;
          searchQ = q.value.trim();
          refresh();
          const again = document.querySelector('.td-search-input');
          if (again) { again.focus(); try { again.setSelectionRange(at, at); } catch (e) { /* not a text box */ } }
        }, 180);
      });
      q.addEventListener('keydown', (e) => { if (e.key === 'Escape' && q.value) { e.preventDefault(); q.value = ''; q.dispatchEvent(new Event('input')); } });
      const field2 = el('label', 'td-search-field');
      const ico = el('span', 'td-search-ico');
      ico.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
      field2.append(ico, q);
      sb.append(field2);
      if (searchQ) {
        const n = t.tasks.filter((x) => matches(x) && !x.done).length;
        sb.append(el('span', 'td-search-n', n ? `${n} open task${n === 1 ? '' : 's'} found` : 'No open task found'));
      }
      box.append(sb);
    }
    // Which tasks to see (the owner, 15 Nov 2026): one list at a time, never mixed. The tasks for this person are split in two, Today
    // and Later (rescheduled to a later day); for Admin and the Manager also "You gave" and "Given by others". A task handed on to another
    // team is no longer listed here (the owner, 20 Nov 2026).
    const later = (x) => x.doOn && todayIso && x.doOn > todayIso;
    const forMe = t.tasks.filter((x) => x.forMe);
    const gave = t.tasks.filter((x) => !x.forMe && (x.given || x.by === me));
    const others = t.canAssign ? t.tasks.filter((x) => !x.forMe && x.by !== me) : [];
    const showMine = t.isHead || !t.canAssign || forMe.length;
    const todayHint = '';
    // A team sees only its own tasks (the owner, 21 Nov 2026): Today and Later, and for the Application Team Missing details. Later is
    // always there, so a rescheduled task is never lost. "You gave" stays for Admin and the Manager only.
    const VIEWS = [
      ['mine', 'Today', forMe, todayHint, 'No task for today.', showMine, 'today'],
      ['upcoming', 'Later', forMe, '', '', showMine, 'upcoming'],
      ['missing', 'Missing details', [], '', '', Boolean(todayData && todayData.missing), 'missing'],
      ['gave', 'You gave', gave, '', 'Every task you gave is done.', t.canAssign, ''],
      ['others', 'Given by others', others, '', 'All done.', t.canAssign && others.length, ''],
    ].filter((v) => v[5]);
    // The number on each switch: what is open in it (for Later, the later ones; elsewhere, today's).
    const countOf = (v) => (v[6] === 'missing' ? ((todayData && todayData.missing) || []).length : v[2].filter((x) => !x.done && (v[6] === 'upcoming' ? later(x) : !later(x))).length);
    const freshOf = (v) => v[2].filter((x) => v[6] === 'upcoming' ? later(x) : v[6] === 'today' ? !later(x) : true).reduce((m, x) => m + (x.unread || 0), 0);
    if (!VIEWS.some((v) => v[0] === taskView)) taskView = '';
    if (!taskView) taskView = (VIEWS[0] || ['mine'])[0]; // Today first, always (the owner, 21 Nov 2026)
    if (VIEWS.length > 1) {
      const seg = el('div', 'td-views');
      seg.setAttribute('role', 'tablist');
      seg.setAttribute('aria-label', 'Which tasks');
      VIEWS.forEach((v) => {
        const [k, label] = v;
        const b = h('button', { class: 'td-view', type: 'button', role: 'tab', 'aria-selected': String(taskView === k) }, label);
        const n = countOf(v);
        if (n) b.append(el('span', `td-view-n${v[6] === 'missing' ? ' is-missing' : ''}`, n > 999 ? '999+' : String(n)));
        if (freshOf(v)) { const dot = el('span', 'td-view-dot', ''); dot.title = 'Something new'; b.append(dot); }
        b.addEventListener('click', () => { taskView = k; tagFilter = 'all'; refresh(); });
        seg.append(b);
      });
      head.append(seg);
    }
    const view = VIEWS.find((v) => v[0] === taskView) || ['mine', 'Today', forMe, '', 'Nothing here.', true, 'today'];
    const byKind = Boolean(todayData && todayData.missing); // the Application Team
    if (view[6] === 'missing') { box.append(missingPanel(refresh)); return box; }
    const inView = view[2];
    // The kinds (Application, Mock interview ...) of the tasks in this view, each with how many are for TODAY. A kind whose tasks are
    // all moved to later days says "2 later" in blue, so a count never promises tasks that are not under Today.
    const openAll = inView.filter((x) => !x.done && matches(x) && (view[6] === 'upcoming' ? later(x) : view[6] === 'today' ? !later(x) : true));
    if (!openAll.length) tagFilter = 'all'; // nothing open here: no kind is left chosen
    if (openAll.length) {
      const now = {}; const after = {};
      openAll.forEach((x) => { const k = tagOf(x, x.stage); if (later(x)) after[k] = (after[k] || 0) + 1; else now[k] = (now[k] || 0) + 1; });
      if (tagFilter !== 'all' && !now[tagFilter] && !after[tagFilter]) tagFilter = 'all';
      // The Application Team works one kind at a time (the owner, 21 Nov 2026): no "All", the first kind with tasks is open.
      const order = ((window.CardFields && window.CardFields.TASK_TAGS) || []).map(([k]) => k);
      if (byKind && tagFilter === 'all') tagFilter = order.find((k) => now[k]) || order.find((k) => after[k]) || 'all';
      const bar = el('div', 'td-filter');
      bar.setAttribute('role', 'tablist');
      bar.setAttribute('aria-label', 'Show the tasks about');
      const pill = (k, label, n, m) => {
        const b = h('button', { class: `td-filter-pill${k === 'all' ? '' : ' tag-' + k}`, type: 'button', role: 'tab', 'aria-selected': String(tagFilter === k) }, label);
        if (n) b.append(el('span', 'td-filter-n', String(n)));
        else if (m) b.append(el('span', 'td-filter-n is-later', `${m} later`));
        b.addEventListener('click', () => { tagFilter = k; refresh(); });
        bar.append(b);
      };
      const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
      if (!byKind) pill('all', 'All', sum(now), sum(after));
      // One kind only: "All 2, Application 2" says nothing twice, so the row is left out.
      const kinds = new Set([...Object.keys(now), ...Object.keys(after)]);
      ((window.CardFields && window.CardFields.TASK_TAGS) || []).forEach(([k, label]) => { if (now[k] || after[k]) pill(k, label, now[k] || 0, after[k] || 0); });
      if (kinds.size > 1 || tagFilter !== 'all' || byKind) box.append(bar);
    }
    box.append(group(view[0], view[3], inView, refresh, view[4], view[6]));
    return box;
  }

  // ---- Notifications (the owner, 15 Nov 2026): exactly what is new and on which task, newest first. A press goes straight to the task,
  // opens its updates and marks it read, so nobody has to scroll through every task to find the new message. ----
  const ago = (iso) => {
    // An event saved as a day only (an agent's "Offer received", "Application submitted": the agent journey, round 12) is told by its
    // day, never "3 h ago" (it was read as midnight).
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) {
      if (todayIso && iso === todayIso) return 'Today';
      if (todayIso && iso === new Date(Date.parse(todayIso + 'T00:00:00Z') - DAY).toISOString().slice(0, 10)) return 'Yesterday';
      return shortDay(iso);
    }
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (!(m >= 0)) return '';
    if (m < 1) return 'Just now';
    if (m < 60) return `${m} min ago`;
    if (m < 24 * 60) return `${Math.round(m / 60)} h ago`;
    // "Yesterday" is the day before today in Nepal, not any time 24 to 48 hours ago (night review 8, 7 Dec 2026: a notification of
    // Sunday 11 pm read "Yesterday" on Tuesday morning).
    const before = todayIso ? new Date(Date.parse(todayIso + 'T00:00:00Z') - DAY).toISOString().slice(0, 10) : '';
    if (before && isoDay(iso) === before) return 'Yesterday';
    if (!before && m < 48 * 60) return 'Yesterday';
    return shortDay(iso);
  };
  let inboxAll = false;
  const NOTE_VERB = { task: (x) => ` gave ${x.forMe && x.team !== 'head' ? 'your team' : 'you'} a new task`, reassigned: () => ' reassigned a task', edited: () => ' changed a task', scheduled: (x, n) => (n.to && n.to > todayIso ? ` moved a task to ${window.Portal.dayLabel(n.to, todayIso)}` : ' moved a task back to today'), done: () => ' marked a task as done', update: () => ' posted an update' };
  // Notifications (the owner, 15 Nov 2026): every task given, update, change, reassignment and completion of the last 30 days, kept
  // after they are read. The new ones come first under "New" with a blue dot; the rest under "Earlier". Always on Today.
  function inbox(t, refresh) {
    // Admin's Data readings notifications (version 1.6, D4) sit among the task notifications, newest first.
    const items = [...t.tasks.flatMap((x) => (x.history || []).map((n) => ({ ...n, task: x }))), ...(t.notices || []).map((n) => ({ ...n, notice: n }))].sort((a, b) => (b.isNew - a.isNew) || String(b.at).localeCompare(String(a.at)));
    const fresh = items.filter((n) => n.isNew);
    const box = el('section', 'td-inbox');
    box.setAttribute('aria-label', 'Notifications');
    const head = el('div', 'td-inbox-head');
    const title = el('h2', '', 'Notifications');
    if (fresh.length) title.append(el('span', 'td-inbox-count', String(fresh.length)));
    head.append(title);
    if (fresh.length) {
      const clear = h('button', { class: 'td-inbox-clear', type: 'button' }, 'Mark all as read');
      clear.addEventListener('click', async () => {
        clear.disabled = true;
        const ids = [...new Set(fresh.filter((n) => n.task).map((n) => n.task))];
        const noticeIds = fresh.filter((n) => n.notice).map((n) => n.notice.id);
        try { await api('/api/tasks/seen', { ids: ids.map((x) => x.id), ...(noticeIds.length ? { notices: noticeIds } : {}) }); } catch (e) { clear.disabled = false; window.NiecUI.toast(e.message || 'Could not mark them as read. Try again.', { type: 'error' }); return; }
        ids.forEach((x) => { x.news = []; x.unread = 0; (x.history || []).forEach((n) => { n.isNew = false; }); });
        (t.notices || []).forEach((n) => { n.isNew = false; });
        window.dispatchEvent(new Event('sr360-tasks-read'));
        refresh();
      });
      head.append(clear);
    }
    box.append(head);
    if (!items.length) {
      box.append(el('p', 'td-inbox-empty', 'Nothing yet.'));
      return box;
    }
    const SHOW = 5;
    const shown = inboxAll ? items : items.slice(0, Math.max(SHOW, fresh.length));
    const list = el('div', 'td-inbox-list');
    let earlier = false;
    if (fresh.length) list.append(el('div', 'td-inbox-sec', 'New'));
    shown.forEach((n) => {
      if (!n.isNew && !earlier) { earlier = true; list.append(el('div', 'td-inbox-sec', 'Earlier')); }
      if (n.notice) { list.append(n.notice.kind === 'event' ? eventNote(n.notice, refresh) : readingNote(n.notice)); return; }
      const x = n.task;
      const b = h('button', { class: `td-note kind-${n.kind}${n.isNew ? ' is-new' : ''}`, type: 'button' });
      const av = el('span', 'td-note-av', initials(n.by));
      av.setAttribute('aria-hidden', 'true');
      const words = el('div', 'td-note-words');
      const line = el('div', 'td-note-line');
      line.append(el('b', '', n.by === me ? 'You' : n.by), (NOTE_VERB[n.kind] || NOTE_VERB.update)(x, n));
      // The student first, then the task (the owner, 15 Nov 2026).
      const task = el('div', 'td-note-task');
      task.append(el('b', 'td-note-student', window.Portal.niceName(x.student)), el('span', '', x.text));
      words.append(line, task);
      if (n.text) words.append(el('div', 'td-note-text', `\u201c${n.text}\u201d`));
      const side = el('div', 'td-note-side');
      side.append(el('span', 'td-note-when', ago(n.at)));
      b.append(av, words, side);
      b.addEventListener('click', () => goTo(x, refresh));
      list.append(b);
    });
    box.append(list);
    if (items.length > shown.length || inboxAll) {
      const more = h('button', { class: 'td-more', type: 'button' }, inboxAll ? 'Show fewer' : `Show all ${items.length} notifications (last 30 days)`);
      more.addEventListener('click', () => { inboxAll = !inboxAll; refresh(); });
      box.append(more);
    }
    return box;
  }
  // A Data readings notification (Admin, version 1.6): a reading that stopped working, or works again. A press marks it read and opens
  // Universities with the Data readings details.
  function readingNote(n) {
    const b = h('button', { class: `td-note kind-reading${n.kind === 'working' ? ' is-working' : ' is-failing'}${n.isNew ? ' is-new' : ''}`, type: 'button' });
    const av = el('span', 'td-note-av td-note-sys', n.kind === 'working' ? '\u2713' : '!');
    av.setAttribute('aria-hidden', 'true');
    const words = el('div', 'td-note-words');
    const line = el('div', 'td-note-line');
    line.append(el('b', '', 'Data readings'), document.createTextNode(` ${n.title}`));
    words.append(line);
    if (n.text) words.append(el('div', 'td-note-text', n.text));
    if (n.todo) words.append(el('div', 'td-note-task', `What to do: ${n.todo}`));
    const side = el('div', 'td-note-side');
    side.append(el('span', 'td-note-when', ago(n.at)));
    b.append(av, words, side);
    b.addEventListener('click', async () => {
      if (n.isNew) { try { await api('/api/tasks/seen', { ids: [], notices: [n.id] }); } catch (e) { /* opened all the same */ } }
      location.href = '/universities?readings=1';
    });
    return b;
  }
  // An agent's bell line (round 3, answer 80.2): something saved on one of its students (an application submitted, an offer, a
  // refusal, a payment made, the CAS issued, the visa received or refused) or NIEC's answer to its payment request. Payment, CAS and visa
  // come without a day (only that it happened). A press marks it read and opens the student's card (or Commission).
  const EVENT_MARK = { applied: '\u2197', offer: '\u2713', refused: '\u00d7', paid: '\u00a3', cas: 'C', visa: '\u2713', 'visa-refused': '\u00d7', 'payment-request': '\u00a3' };
  function eventNote(n, refresh) {
    const bad = n.event === 'refused' || n.event === 'visa-refused';
    const b = h('button', { class: `td-note kind-event is-${n.event}${bad ? ' is-failing' : ' is-working'}${n.isNew ? ' is-new' : ''}`, type: 'button' });
    const av = el('span', 'td-note-av td-note-sys', EVENT_MARK[n.event] || '\u2022');
    av.setAttribute('aria-hidden', 'true');
    const words = el('div', 'td-note-words');
    const line = el('div', 'td-note-line');
    if (n.student) line.append(el('b', '', window.Portal.niceName(n.student)), document.createTextNode(' '));
    line.append(document.createTextNode(n.title));
    words.append(line);
    const side = el('div', 'td-note-side');
    if (n.at) side.append(el('span', 'td-note-when', ago(n.at)));
    b.append(av, words, side);
    b.addEventListener('click', async () => {
      if (n.isNew) {
        try { await api('/api/tasks/seen', { ids: [], notices: [n.id] }); n.isNew = false; window.dispatchEvent(new Event('sr360-tasks-read')); } catch (e) { /* opened all the same */ }
      }
      if (!n.studentId) { location.href = '/agent/commission'; return; }
      if (closeInbox) closeInbox();
      if (window.CardDrawer) window.CardDrawer.open(n.studentId, { onClose: () => refresh(true) });
      else location.href = `/student?id=${encodeURIComponent(n.studentId)}`;
    });
    return b;
  }
  // Go to one task: every kind shown, then glide to it, open its updates and mark
  // it read.
  // A person in two or more teams with no own team chooses it here, once (the owner, 15 Nov 2026: the Application Team kept seeing
  // the Mock Team's tasks and work). Admin and the Manager are told who has not chosen yet.
  function ownTeamCard(t) {
    const from = t.mineFrom || {};
    if (!t.canAssign && from.allTeams > 1 && !from.ownChosen && (from.choices || []).length > 1) {
      const c = el('section', 'td-own');
      c.append(el('h2', '', 'Which team do you belong to?'), el('p', '', 'Choose your own team: only its tasks come to you.'));
      const row = el('div', 'td-own-choices');
      from.choices.forEach((ch) => {
        const b = h('button', { class: 'btn btn-primary', type: 'button' }, ch.label);
        b.addEventListener('click', async () => {
          row.querySelectorAll('button').forEach((x) => { x.disabled = true; });
          try { await api('/api/my-team', { team: ch.id }); window.NiecUI.toast(`Your own team is now the ${ch.label}.`, { type: 'success' }); setTimeout(() => location.reload(), 600); } catch (e) { window.NiecUI.toast(e.message, { type: 'error' }); row.querySelectorAll('button').forEach((x) => { x.disabled = false; }); }
        });
        row.append(b);
      });
      c.append(row);
      return c;
    }
    if (t.canAssign && (t.noOwnTeam || []).length) {
      const c = el('section', 'td-own is-admin');
      const names = t.noOwnTeam;
      c.append(el('h2', '', `${names.join(', ')} ${names.length === 1 ? 'has' : 'have'} no own team yet`), el('p', '', `In more than one team with no own team chosen. Set it in Users.`));
      const go = h('a', { class: 'btn', href: '/users' }, 'Open Users');
      c.append(go);
      return c;
    }
    return null;
  }
  let closeInbox = () => {};
  function goTo(x, refresh) {
    closeInbox();
    // A done task is no longer on Today: it is on the student's card. So is a task Admin or the Manager neither has nor gave.
    if (x.done || (todayData && todayData.lead && !(x.forMe || x.given || x.by === me))) { api(`/api/cards/${encodeURIComponent(x.studentId)}/tasks/${x.id}`, { seen: true }).catch(() => {}).then(() => { location.href = '/student?id=' + encodeURIComponent(x.studentId); }); return; }
    taskView = x.forMe ? (!x.done && x.doOn && todayIso && x.doOn > todayIso ? 'upcoming' : 'mine') : (x.given || x.by === me) ? 'gave' : 'others';
    if (todayData && todayData.branchTeam && !x.done && x.doOn && todayIso && x.doOn > todayIso) taskView = 'upcoming'; // a branch's Later holds both ways
    tagFilter = todayData && todayData.missing ? tagOf(x, x.stage) : 'all'; // the Application Team has no "All": the task's own kind
    searchQ = '';
    focusTask = x.id;
    refresh();
    requestAnimationFrame(() => {
      const row = document.querySelector(`[data-task-id="${x.id}"]`);
      if (!row) return;
      row.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      row.classList.add('is-flash');
      setTimeout(() => row.classList.remove('is-flash'), 1800);
      if (row.openThread) row.openThread();
      x.news = []; x.unread = 0; (x.history || []).forEach((n) => { n.isNew = false; });
      // Redraw once it is read: the notification, the counts and the dot go (its updates stay open, see portal-ui.js openThreads).
      setTimeout(() => { refresh(); const again = document.querySelector(`[data-task-id="${x.id}"]`); if (again) again.scrollIntoView({ block: 'center' }); }, 700);
    });
  }
  // What needs attention: one line per kind of work that has students waiting; a click opens the first few names.
  // `opts` (Admin's work lists): another title and line under it, the lists that are open kept open when the page is drawn again, and
  // no link to All Students for the rest (it cannot show these lists).
  function attention(sections, opts = {}) {
    const box = el('section', `td-attn${opts.cls ? ` ${opts.cls}` : ''}`);
    const waiting = sections.filter((x) => x.count > 0);
    const head = el('div', 'td-attn-head');
    head.append(el('h2', '', opts.title || 'Needs attention'));
    if (!waiting.length) head.append(el('p', '', 'Nothing is waiting.'));
    else if (opts.sub) head.append(el('p', '', opts.sub));
    box.append(head);
    waiting.forEach((x) => {
      const d = el('details', 'td-attn-row');
      if (opts.open) {
        d.open = opts.open.has(x.key);
        d.addEventListener('toggle', () => { if (d.open) opts.open.add(x.key); else opts.open.delete(x.key); });
      }
      const s = el('summary');
      const words = el('span', 'td-attn-words');
      words.append(el('b', '', x.title), el('small', '', x.hint));
      s.append(words, el('span', 'td-attn-count', String(x.count)));
      d.append(s);
      const list = el('div', 'td-attn-list');
      x.students.forEach((st) => {
        const a = h('a', { class: 'td-attn-student', href: '/student?id=' + encodeURIComponent(st.id), title: 'Open the student card' });
        a.append(el('span', 'td-av', initials(st.name)));
        const mid = el('span', 'td-attn-mid');
        mid.append(el('b', '', st.name), el('small', '', `${st.detail} · ${st.intake}`));
        a.append(mid, stagePill(st.stage));
        list.append(a);
      });
      if (x.count > x.students.length) list.append(opts.open ? el('p', 'td-attn-more', `and ${x.count - x.students.length} more`) : h('a', { class: 'td-attn-more', href: '/students' }, `and ${x.count - x.students.length} more on All Students`));
      d.append(list);
      box.append(d);
    });
    return box;
  }

  // Admin's work lists (the Manager sees the same): the payment, CAS and visa steps waiting, and the details to put right, folded, each
  // with its count. Read only: a name opens the card, where the real day is filled in. Nothing here creates or moves anything.
  const workOpen = new Set();
  function workLists(lists) {
    return attention(lists, { title: 'Work lists', sub: 'Students waiting for a step, longest waiting first. Open a student to record what really happened.', cls: 'td-work', open: workOpen });
  }

  // The day at a glance, at the top: how many tasks are open, how many have waited 3 days or more and how many students wait for a
  // next step. "All caught up" when nothing is open.
  // How many of today's tasks (the person's own, or the whole team's for Admin and the Manager) were finished today, office time.
  function doneTodayOf(tasks) {
    const mine = tasks.canAssign ? tasks.tasks : tasks.tasks.filter((x) => x.forMe);
    const day = (iso) => { try { return dateText(new Date(iso), 'en-CA', { timeZone: 'Asia/Kathmandu' }); } catch (e) { return String(iso || '').slice(0, 10); } };
    return mine.filter((x) => x.done && x.doneAt && day(x.doneAt) === tasks.today).length;
  }
  let firstDraw = true; // the first drawing of the page glides in; the quiet refresh every minute does not
  // The day at a glance (the owner, 21 Nov 2026): one plain sentence that says what to do first, and a thin bar of what was finished today.
  // No ring, no number tiles, no confetti (DESIGN.md).
  function pulse(tasks) {
    const mine = tasks.canAssign ? tasks.tasks : tasks.tasks.filter((x) => x.forMe);
    const later = (x) => x.doOn && tasks.today && x.doOn > tasks.today;
    const openList = mine.filter((x) => !x.done && !later(x));
    const open = openList.length;
    const late = openList.filter(isLate).length;
    const upcoming = mine.filter((x) => !x.done && later(x)).length;
    const doneToday = doneTodayOf(tasks);
    const box = el('section', 'td-pulse td-summary');
    const words = el('div', 'td-pulse-words');
    const lead = !open ? 'All caught up.'
      : tasks.canAssign ? `${open} task${open === 1 ? '' : 's'} open across the teams${late ? `, ${late} late` : ''}.`
        : `You have ${open} task${open === 1 ? '' : 's'} today.${late ? ` Start with the ${late === open ? '' : `${late} `}late one${late === 1 ? '' : 's'}.` : ''}`;
    words.append(el('h2', '', lead));
    if (upcoming) words.append(el('p', '', `${upcoming} more on later days.`));
    else if (!open && doneToday) words.append(el('p', '', 'Everything for today is done.'));
    const bar = el('div', 'td-bar');
    const total = doneToday + open;
    bar.append(el('p', 'td-bar-words', total ? `${doneToday} of ${total} done today` : 'Nothing due today'));
    const track = el('div', 'td-bar-track');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-valuemin', '0'); track.setAttribute('aria-valuemax', String(total || 1)); track.setAttribute('aria-valuenow', String(doneToday));
    track.setAttribute('aria-label', 'Done today');
    const fill = el('div', 'td-bar-fill');
    fill.style.width = `${total ? Math.round((doneToday / total) * 100) : 0}%`;
    track.append(fill);
    bar.append(track);
    box.append(words, bar);
    return box;
  }

  // An agent's account manager (answer 84: "Your account manager", the Business Development person at NIEC who looks after the agent),
  // set by Admin and the Manager on the agent's card on Partners > Agents.
  function accountManager(c) {
    const box = el('aside', 'td-agent-am');
    box.setAttribute('aria-label', 'Your account manager');
    box.append(el('h2', '', 'Your account manager'));
    if (!c) { box.append(el('p', 'td-agent-am-none', 'NIEC has not named your account manager yet. Give NIEC a task with Assign a task, and NIEC answers on Today.')); return box; }
    const who = el('div', 'td-agent-am-who');
    who.append(el('span', 'td-agent-am-av', initials(c.name || 'NIEC')));
    const words = el('div');
    words.append(el('b', '', c.name || 'NIEC'), el('small', '', 'Business Development, NIEC'));
    who.append(words);
    box.append(who);
    const lines = el('ul', 'td-agent-am-lines');
    if (c.phone) lines.append(el('li', '', c.phone));
    if (c.email) lines.append(el('li', '', c.email));
    if (c.whatsapp && c.whatsapp !== c.phone) lines.append(el('li', '', `WhatsApp ${c.whatsapp}`));
    if (lines.children.length) box.append(lines);
    const acts = el('div', 'td-agent-am-acts');
    const wa = window.CardFields && c.whatsapp ? window.CardFields.whatsappNumber(c.whatsapp) : '';
    if (c.phone) acts.append(h('a', { class: 'btn', href: `tel:${String(c.phone).replace(/[^\d+]/g, '')}` }, 'Call'));
    if (wa) acts.append(h('a', { class: 'btn', href: `https://wa.me/${wa}`, target: '_blank', rel: 'noopener' }, 'WhatsApp'));
    if (c.email) acts.append(h('a', { class: 'btn', href: `mailto:${c.email}` }, 'Email'));
    if (acts.children.length) box.append(acts);
    return box;
  }

  // Today and its tasks are asked for together (the tasks used to be asked for only once Today had come back).
  const firstTasks = api('/api/tasks');
  firstTasks.catch(() => { /* the rest of Today still shows */ });
  api('/api/today').then(async (d) => {
    me = d.name || '';
    // Admin only, once a day: every backup is on this server only until the off-site copy is switched on (OFFSITE-BACKUP.md).
    if (d.offsiteOff && window.NiecUI) {
      let shownToday = false;
      try { shownToday = localStorage.getItem('sr360OffsiteNote') === d.today; } catch (e) { /* shown every time */ }
      // Counted as shown only once it is on the screen (leaving Today at once must not use up the day's reminder).
      if (!shownToday) setTimeout(() => {
        window.NiecUI.toast('Off-site backup is off: backups are on this server only.', { type: 'error', duration: 12000, action: { label: 'Open', onClick: () => { location.href = '/activity#restore'; } } });
        try { localStorage.setItem('sr360OffsiteNote', d.today); } catch (e) { /* shown again next time */ }
      }, 600);
    }
    let tasks = { tasks: [], canAssign: false };
    try { tasks = await firstTasks; } catch (e) { /* the rest of Today still shows */ }
    document.title = 'Today · Student Recruit 360';
    const page = el('div', 'td-page');
    const dayLook = Boolean(d.lead && !d.branchTeam); // Admin and the Manager: two lists, to them and from them (the owner, 27 Nov 2026)
    const appLook = dayLook || teamLook(d); // the Application Team's own Today (approved design F5), and the Mock Team's (23 Nov 2026)
    let head; let bellHost;
    if (appLook) {
      page.classList.add('tda-page');
      page.classList.toggle('dw-page', dayLook);
      page.classList.toggle('br-page', Boolean(d.branchTeam));
      head = el('header', 'tda-top');
      const left = el('div', 'tda-title');
      left.append(el('h1', '', 'Today'), el('div', 'tda-date', new Date(d.today + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })));
      const right = el('div', 'tda-right');
      appSegSlot = el('div', 'tda-segslot');
      right.append(appSegSlot);
      head.append(left, right);
      bellHost = right;
    } else {
      head = el('header', 'td-hello');
      const first = String(d.name || '').split(/\s+/)[0] || '';
      const hi = el('h1', '', `${greeting()}${first ? ', ' : ''}`);
      if (first) hi.append(el('span', 'td-name', first));
      head.append(el('span', 'td-kicker', d.title), hi,
        el('p', '', new Date(d.today + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })));
      bellHost = head;
    }
    const slot = el('div');
    const top = el('div');
    // Notifications behind a bell at the top right (the owner, 15 Nov 2026): the red count shows what is new; a press opens them over
    // the page, another press, Escape or a click outside closes them, so the page itself starts with the day and the tasks.
    const bellWrap = el('div', 'td-bell-wrap');
    const bell = h('button', { class: 'td-bell', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-label': 'Notifications', title: 'Notifications' });
    bell.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2H4.5z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>';
    const bellCount = el('span', 'td-bell-count');
    bell.append(bellCount);
    const pop = el('div', 'td-bell-pop');
    pop.hidden = true;
    bellWrap.append(bell, pop);
    bellHost.append(bellWrap);
    // Marks the greeting that holds the bell, for its room on the right (theme.css). Version 1.0: in place of a :has() rule that made
    // every page of the system slower each time anything was added to it.
    { const hello = bellWrap.closest('.td-hello'); if (hello) hello.classList.add('td-has-bell'); }
    let popOpen = false;
    const outside = (e) => { if (!bellWrap.contains(e.target)) setPop(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setPop(false); bell.focus(); } };
    const drawPop = () => { if (popOpen) pop.replaceChildren(inbox(tasks, refresh)); };
    function setPop(open) {
      popOpen = open;
      pop.hidden = !open;
      bell.setAttribute('aria-expanded', String(open));
      if (open) { drawPop(); document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); }
      else { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', onKey, true); }
    }
    bell.addEventListener('click', () => setPop(!popOpen));
    closeInbox = () => setPop(false);
    // The bell's number: everything new on the tasks for this person (the same count as the menu's red number).
    const paintBell = () => {
      const fresh = tasks.tasks.reduce((n, x) => n + (x.history || []).filter((m) => m.isNew).length, 0) + (tasks.notices || []).filter((m) => m.isNew).length;
      bellCount.textContent = fresh > 99 ? '99+' : String(fresh);
      bellCount.hidden = !fresh;
      bell.setAttribute('aria-label', fresh ? `Notifications, ${fresh > 99 ? '99+' : fresh} new` : 'Notifications');
      bell.classList.toggle('has-new', fresh > 0);
      drawPop();
    };
    // A task read on this page (its updates opened, an update written, Mark all as read): the bell follows at once, without redrawing
    // the tasks (an update being typed is never lost). The owner, 21 Nov 2026: the bell stayed at 10 after reading.
    window.addEventListener('sr360-tasks-read', async () => { try { tasks = await api('/api/tasks'); } catch (e) { return; } paintBell(); });
    todayData = d;
    if (d.branchTeam && !d.readOnly && window.BranchToday) {
      // Beside the search and the bell: a branch gives a task from Today.
      bellHost.insertBefore(h('button', { class: 'btn btn-primary bt-assign', type: 'button', onclick: async () => {
        const id = await window.BranchToday.assign();
        if (!id) return;
        await refresh(true);
        // The task just given is shown, opened, under Assigned by you.
        const made = tasksNow.filter((x) => x.studentId === id && x.by === me).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
        if (made) goTo(made, refresh);
      } }, 'Assign a task'), bellWrap);
    }
    let refreshSeq = 0; // only the newest refresh draws: an older answer arriving late never brings a ticked task back
    const refresh = async (reload) => {
      const seq = ++refreshSeq;
      if (reload) {
        let gotTasks = null; let gotToday = null;
        try { gotTasks = await api('/api/tasks'); } catch (e) { /* keep */ }
        // Missing details follows too: a detail fixed on the profile leaves the list (the Application Team only). So do Admin's work lists.
        if (todayData && (todayData.missing || todayData.work)) { try { gotToday = await api('/api/today'); } catch (e) { /* keep */ } }
        if (seq !== refreshSeq) return;
        if (gotTasks) tasks = gotTasks;
        if (gotToday) todayData = gotToday;
      }
      todayIso = tasks.today || d.today || todayIso;
      tasksNow = tasks.tasks || [];
      // A switch, a kind or a tile pressed from the keyboard draws the tasks again, which threw the pressed button away: the keyboard
      // was left on the page body (the deep review of 9 Dec 2026). The same button, as drawn now, gets it back.
      const switchKey = (b) => `${b.getAttribute('role') || ''}|${b.className.replace(/\b(?:on|is-\S+)\b/g, '').trim()}|${(b.textContent || '').replace(/[\d+]+/g, '').trim()}`;
      const was = document.activeElement;
      const hadKey = was && was !== document.body && view.contains(was) && was.tagName === 'BUTTON' && !was.closest('.tdx') ? switchKey(was) : '';
      paintBell();
      const own = ownTeamCard(tasks);
      top.replaceChildren(...(own ? [own] : []), ...(appLook ? [] : [pulse(tasks)])); // the Application Team's F5 screen has no greeting card
      slot.replaceChildren(dayLook ? leadPanel(tasks, refresh) : tasksPanel(tasks, refresh));
      if (window.Motion && firstDraw && !dayLook) window.Motion.reveal(slot, '.tdx-list > *');
      firstDraw = false;
      if (hadKey && (!was.isConnected || document.activeElement === document.body)) {
        const again = [...view.querySelectorAll('button')].find((b) => switchKey(b) === hadKey && b.offsetParent !== null);
        if (again) again.focus({ preventScroll: true });
      }
    };
    refresh();
    // The day at a glance, then the tasks. Needs attention stays for the other teams; for the Application Team its lists are the
    // Missing details switch (the owner, 21 Nov 2026), so nothing shows twice.
    const needs = !d.missing && !dayLook && !d.agent && d.kind !== 'bd'; // Business Development: its agents' lines instead (bd-today.js, round 3) // a branch's Today is its tasks only; its Dashboard has Needs attention
    // The work lists are no longer shown on Today (the owner, 5 Dec 2026: "remove"): Today is the two task columns only.
    // An agent (answer 84): the branch's Today, with its account manager at the side (Call, WhatsApp, Email).
    if (d.agent) {
      const two = el('div', 'td-agent-two');
      const side = el('div', 'td-agent-side');
      if (window.AgentWaiting) side.append(window.AgentWaiting.box(d.waitingOnYou));
      // Round 6: the apply-by dates of the next 21 days for the agent's own students (nothing when there are none).
      const soon = window.AgentWaiting && window.AgentWaiting.closing ? window.AgentWaiting.closing(d.closingSoon) : null;
      if (soon) side.append(soon);
      side.append(accountManager(d.contact));
      two.append(slot, side);
      page.append(head, top, two);
    } else page.append(head, top, slot, ...(needs ? [attention(d.sections)] : []));
    view.replaceChildren(page);
    if (window.Motion && needs) window.Motion.reveal(page, '.td-attn-row');

    // A student's name opens their card over Today (card-drawer.js), with ‹ › to go through every student on the page in order, so
    // nobody leaves Today and comes back (the owner, 17 Nov 2026: less work). Closing it brings the tasks up to date. A Ctrl or
    // middle click still opens the card in a new tab.
    const busy = () => Boolean(document.querySelector('.p-drawer, .p-dialog, dialog[open]')) || popOpen;
    page.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="/student?id="]');
      if (!a || !window.CardDrawer || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      const idOf = (x) => new URL(x.href, location.origin).searchParams.get('id');
      const ids = [...new Set([...page.querySelectorAll('a[href^="/student?id="]')].map(idOf).filter(Boolean))];
      e.preventDefault();
      window.CardDrawer.open(idOf(a), { list: ids, onClose: () => refresh(true) });
    });
    // Today stays open all day: the tasks are read again every minute while the page is in view, and at once when it comes back
    // into view, but never while someone is in a box (an update, the search) or has a card or a window open.
    const typing = () => { const x = document.activeElement; return Boolean(x && /^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName)); };
    const quiet = () => { if (!document.hidden && !busy() && !typing()) refresh(true); };
    setInterval(quiet, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) quiet(); });
    // "/" jumps to the task search, as on Universities.
    document.addEventListener('keydown', (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || busy()) return;
      const q = page.querySelector('.td-search-input');
      if (q) { e.preventDefault(); q.focus(); }
    });
    // The rows by keyboard (the night review of 8 Dec 2026): ↓ and ↑ on a row go to the next or the one before; Escape inside an opened
    // row closes it and the keyboard stays on its line. What is written in its update box is kept (the drafts, above).
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || busy()) return;
      const t = e.target;
      if (!(t instanceof Element) || !page.contains(t)) return;
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && t.matches('.tdx-head')) {
        const heads = [...page.querySelectorAll('.tdx-head')].filter((x) => x.offsetParent !== null);
        const to = heads[heads.indexOf(t) + (e.key === 'ArrowDown' ? 1 : -1)];
        if (to) { e.preventDefault(); to.focus(); to.scrollIntoView({ block: 'nearest' }); }
        return;
      }
      if (e.key !== 'Escape') return;
      const row = t.closest('.tdx.is-open');
      const head = row && row.querySelector(':scope > .tdx-head');
      if (!head) return;
      e.preventDefault();
      if (t === head || !t.matches('input, textarea, select')) head.click();
      else head.focus(); // Escape in a box leaves the box first; a second Escape closes the row
      // The row is drawn again (at once, or with the page a moment later): the keyboard goes back to its line once it is there.
      const find = () => (row.isConnected ? row.querySelector(':scope > .tdx-head') : (row.dataset.taskId ? page.querySelector(`.tdx[data-task-id="${row.dataset.taskId}"] > .tdx-head`) : ([...page.querySelectorAll('.tdy-missrow')].find((n) => n.dataset.missKey === row.dataset.missKey) || { querySelector: () => null }).querySelector('.tdx-head')));
      const lost = () => { const a = document.activeElement; return !a || a === document.body || !a.isConnected; }; // never taken from where the person has gone since
      const refocus = (tries) => { const again = find(); if (again && again.isConnected && lost()) again.focus({ preventScroll: true }); if (tries) setTimeout(() => refocus(tries - 1), 60); };
      setTimeout(() => refocus(25), 0);
    });
  }).catch((e) => view.replaceChildren(el('div', 'p-card', e.message)));
})();
