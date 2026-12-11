// Shortlisting from Universities for a student (the owner, 17 Nov 2026). The team presses Shortlist beside any course; the first time,
// it asks for which student (there is no "Choose the student first" bar any more, the owner, 20 Nov 2026), and the student is kept
// while the browser tab is open: on a university's page, in the search results ("nursing" lists every matching
// course of every university) and in "Find universities for a student". Nobody leaves Universities: a tray at the bottom of the page
// holds the student's name and what is shortlisted on one line, the list numbered 1, 2, 3 in the order to apply (each with a ⋯ menu:
// Move up, Move down, Remove), and one ⋯ menu for the rest (the owner, 20 Nov 2026):
//
//   Share options (by email)         the student gets the courses in one email (fee, scholarship, deposit and course page by themselves)
//   Assign to the Application Team  (answer 70: only Admin chooses the partner; the others send the university and course only, and
//                                   the Manager and the Application Team read the route Admin set) shows, for Admin, the partner (Change
//                                   partner picks another for this student only) and asks only when none is known, and for notes,
//                                   then gives the Application Team one task with the numbered list
//   Open the card                   the student card in a new tab, so Universities stays where it was
//   Stop shortlisting (in the ⋯ menu) ends the shortlisting: the tray goes away; courses not yet given to the Application
//                                   Team can be kept on the student card or discarded (the owner, 17 Nov 2026)
//
// The chosen student is kept while moving between university pages, but a refresh of the page starts clean, with no student chosen
// (the owner, 17 Nov 2026: the bar kept coming back after every refresh).
//
// The same two windows are used on the student card (student-page.js) through window.OptionActions.
//
// Also the look-up of a course's page on the university's website for the student card (SendToStudent.lookupLink).
(function (root) {
  const { el, h, api, field, dialog } = root.Portal;
  const say = (t, e) => root.NiecUI.toast(t, { type: e ? 'error' : 'success' });
  const KEY = 'sr360ShortlistFor';
  const ORDER_KEY = 'sr360ShortlistOrder';
  const state = { student: null, options: [], listeners: [], saved: [], order: null, open: false, shareOnly: false };
  // The Application Team does not shortlist (it does not give itself applications): beside each course it has Share, and no tray
  // (the owner, 21 Nov 2026). The page tells this module who is looking (useMe) before it draws anything.
  // Share instead of Shortlist for the Application Team, and for the Mock Team's own people (the owner, 22 Nov 2026: Universities the same).
  // An agent (answer 84) shortlists for its own students only: Shortlist without Share (the student's email goes from NIEC), and the tray
  // sends it back to the card, where "Request application submission" asks NIEC.
  function useMe(me) { const T = root.TeamRules; state.agent = Boolean(me && me.role === 'agent'); state.shareOnly = Boolean(T && ((T.ownTeamApplication && T.ownTeamApplication(me)) || (T.ownTeamMock && T.ownTeamMock(me)))); }
  const optKey = (universityId, course, intake) => `${universityId}|${String(course).toLowerCase()}|${String(intake || '').toLowerCase()}`;
  // A shortlist change only repaints the Shortlist buttons and the tray, at once (the owner, 17 Nov 2026: quick, fast and smooth);
  // the page itself is redrawn only when the student changes (its "Shortlisting for ..." bars).
  const changed = () => { syncButtons(); drawTray(); };
  const studentChanged = () => { state.listeners.forEach((f) => f()); changed(); };
  // A shortlist saved on the server (a course added or taken off): a page that shows what is chosen where (a branch's "Your students
  // here" on a University's page) reads it again, so it never shows a course taken off or misses one just added.
  const saved = () => { state.saved.forEach((f) => { try { f(); } catch (e) { /* the page carries on */ } }); };
  // The order chosen in the tray, kept for this student while the tab is open (a reload keeps it).
  const saveOrder = () => { try { if (state.student) sessionStorage.setItem(ORDER_KEY, JSON.stringify({ id: state.student.id, order: state.order || [] })); } catch (e) { /* this page only */ } };
  const savedOrder = () => { try { const o = JSON.parse(sessionStorage.getItem(ORDER_KEY) || 'null'); return o && state.student && o.id === state.student.id ? o.order : null; } catch (e) { return null; } };

  function remembered() { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function remember(s) { try { if (s) sessionStorage.setItem(KEY, JSON.stringify(s)); else sessionStorage.removeItem(KEY); } catch (e) { /* kept for this page only */ } }

  async function loadOptions() {
    if (!state.student) { state.options = []; return; }
    try {
      const r = await api(`/api/cards/${encodeURIComponent(state.student.id)}`);
      state.options = (r.card && r.card.options) || [];
      state.row = (r.student && r.student.row) || {};
      sheetDaysOnOptions(state.options, state.row);
      // A Hold or Withdrawn student of the Follow-up Team: shortlisted, but sent on only after Admin brings them back (answer 41).
      state.canSend = !(r.can && r.can.sendCourses === false);
      state.student.email = (r.student && r.student.row && r.student.row.EMAIL) || '';
      if (r.student && r.student.name) state.student.name = r.student.name;
    } catch (e) { state.student = null; remember(null); state.options = []; }
  }
  // A student recorded before the days were kept per university: All Students' own application and offer days belong to the course
  // of the university named there, as the student card shows it ("Submitted 29 Jul 2025", student-page.js sheetDaysOnOptions). The
  // tray reads them the same way, so a course the card says is submitted is never offered here as shortlisted, nor assigned to the
  // Application Team a second time (deep review 4, 10 Dec 2026). Only shown: nothing is written.
  function sheetDaysOnOptions(options, row) {
    if (options.some((x) => x.applied || x.offer)) return;
    const squash = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const o = options.find((x) => squash(x.university) && squash(x.university) === squash(row['UNIVERSITY NAME']));
    if (!o) return;
    const iso = (v) => { const t = String(v || '').trim(); return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : ''; };
    if (!o.applied && !o.skipped && iso(row['APPLICATION SUBMISSION DATE'])) o.applied = iso(row['APPLICATION SUBMISSION DATE']);
    if (!o.offer && !o.refused && iso(row['OFFER RECEIVED DATE'])) o.offer = iso(row['OFFER RECEIVED DATE']);
  }
  // The courses not yet given to the Application Team, in the order chosen in the tray.
  function waiting() {
    const list = state.options.filter(CardFields.onShortlist);
    const ids = list.map((o) => o.id);
    state.order = (state.order || []).filter((x) => ids.includes(x));
    ids.forEach((x) => { if (!state.order.includes(x)) state.order.push(x); });
    saveOrder();
    return state.order.map((x) => list.find((o) => o.id === x));
  }

  // Pick one student from the ones this account sees (by name, email or phone number).
  // Board U8: the course on a line under the title, the stage as a coloured tag beside the name, a line at the foot with Close.
  const STAGE_TONE = (st) => (/hold|withdrawn|defer/i.test(st) ? 'is-amber' : /inquiry/i.test(st) ? 'is-grey' : /refus|fail|reject/i.test(st) ? 'is-red' : 'is-blue');
  function pickStudent(o) {
    return dialog('Shortlist for which student?', (body, close) => {
      body.classList.add('sl-pick-win');
      const q = field('Search', { placeholder: 'Search by name or email', max: 100 });
      q.input.setAttribute('aria-label', 'Search by name, email or phone number');
      const results = el('div', 'p-pick-list');
      if (o && o.course) body.append(el('p', 'sl-pick-for', [o.course, o.university, o.intake].filter(Boolean).join(' · ')));
      body.append(q.wrap, results);
      const foot = el('div', 'p-dialog-foot sl-pick-foot');
      foot.append(el('span', 'sl-pick-hint', 'Pick a student: the course goes on their shortlist'), h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Close'));
      body.append(foot);
      let timer;
      let asked = 0;
      const run = async () => {
        const mine = ++asked;
        try {
          const r = await api('/api/students/search?q=' + encodeURIComponent(q.input.value));
          if (mine !== asked) return; // a later search was asked meanwhile: an earlier answer arriving late never replaces its list
          results.replaceChildren(...(r.students.length ? r.students.map((s) => {
            const b = el('button', 'p-pick');
            b.type = 'button';
            const t = el('span', 'p-pick-text');
            const top = el('span', 'sl-pick-top');
            top.append(el('b', '', s.name));
            if (s.stage) top.append(el('span', `sl-stage ${STAGE_TONE(s.stage)}`, s.stage));
            t.append(top, el('small', '', [s.intake, s.email].filter(Boolean).join(' · ')));
            b.append(el('span', 'p-avatar sm', root.Portal.initials(s.name)), t, el('span', 'sl-pick-go', 'Shortlist'));
            b.addEventListener('click', () => close({ id: s.id, name: s.name }));
            return b;
          }) : [el('div', 'p-empty', 'No student found.')]));
        } catch (e) { if (mine === asked) results.replaceChildren(el('div', 'p-notice bad', e.message)); }
      };
      q.input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 200); });
      run();
      setTimeout(() => q.input.focus(), 30);
    });
  }
  async function choose(o) {
    const s = await pickStudent(o);
    if (!s) return false;
    state.student = s;
    remember(s);
    state.order = savedOrder();
    await loadOptions();
    state.open = true;
    studentChanged();
    return true;
  }

  // Ends the shortlisting for this student. Courses still waiting (not yet with the Application Team) can stay on the card or be discarded.
  async function stop() {
    if (!state.student) return;
    const who = state.student;
    const left = waiting();
    let discard = false;
    if (left.length) {
      const answer = await dialog(`Stop shortlisting for ${who.name}?`, (body, close) => {
        const foot = el('div', 'p-dialog-foot');
        body.append(el('p', '', `${left.length} course${left.length === 1 ? ' is' : 's are'} shortlisted and not yet given to the Application Team.`), foot);
        foot.append(
          h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'),
          h('button', { class: 'btn', type: 'button', onclick: () => close('keep') }, 'Keep them on the card'),
          h('button', { class: 'btn btn-danger', type: 'button', onclick: () => close('discard') }, 'Discard them'),
        );
      });
      if (!answer) return;
      discard = answer === 'discard';
    }
    const sid = encodeURIComponent(who.id);
    if (discard) {
      let failed = 0;
      for (const o of left) { if (String(o.id).startsWith('new-')) continue; try { await api(`/api/cards/${sid}/options/${o.id}/delete`, {}); } catch (e) { failed += 1; } }
      say(failed ? `${failed} course${failed === 1 ? '' : 's'} could not be taken off: see the student card.` : `Discarded ${left.length} course${left.length === 1 ? '' : 's'} for ${who.name}`, Boolean(failed));
    } else say(left.length ? `Stopped. The shortlist stays on ${who.name}'s card.` : 'Stopped shortlisting.');
    state.student = null; state.options = []; state.order = null; state.open = false;
    remember(null);
    try { sessionStorage.removeItem(ORDER_KEY); } catch (e) { /* nothing kept */ }
    // "?for=" in the address would bring the student back; it is taken off.
    try { const u = new URL(location.href); if (u.searchParams.has('for')) { u.searchParams.delete('for'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } } catch (e) { /* the address stays */ }
    studentChanged();
  }

  // Shortlist / Shortlisted beside a course. The fee, scholarship, deposit and course page are added by the server from Universities.
  // The button changes the moment it is pressed and the server is told behind it; if the server refuses, the button goes back.
  // `full` (not kept) is the line a direct route's course was written on ("BSc ...: £19,000"): a course shortlisted before version 1.6's
  // fix round 2 kept that line as its name, and is still found by it (never shortlisted twice).
  const found = (o) => state.options.find((x) => optKey(x.universityId, x.course, x.intake) === optKey(o.universityId, o.course, o.intake)
    || Boolean(o.full && o.full !== o.course && optKey(x.universityId, x.course, x.intake) === optKey(o.universityId, o.full, o.intake)));
  function paint(b) {
    const on = found(b.slOption);
    b.classList.toggle('is-on', Boolean(on));
    b.classList.toggle('is-sent', Boolean(on && CardFields.WITH_TEAM(on)));
    b.setAttribute('aria-pressed', String(Boolean(on)));
    // The mark is its own span, so Universities (green look) can draw its icon in its place (board U5).
    b.replaceChildren(el('span', 'sl-mark', on ? '✓ ' : '+ '), on ? (CardFields.WITH_TEAM(on) ? 'With the team' : 'Shortlisted') : 'Shortlist');
    b.title = on ? (CardFields.WITH_TEAM(on) ? 'Already given to the Application Team' : 'Press again to take it off the shortlist') : (state.student ? `Shortlist for ${state.student.name}` : 'Choose the student, then shortlist');
  }
  function syncButtons() { document.querySelectorAll('.sl-pick').forEach((b) => { if (b.slOption) paint(b); }); }
  // Adds or removes a course on the student's shortlist, at once on the page.
  async function toggle(o) {
    if (!state.student && !(await choose(o))) return;
    const now = found(o);
    const sid = encodeURIComponent(state.student.id);
    const before = state.options;
    if (now && CardFields.WITH_TEAM(now)) { say('Already given to the Application Team: change it on the student card.', true); return; }
    // A second press while the first is still on its way (a double click, the deep review of 9 Dec 2026) took off a course the server
    // had not kept yet ("new-..."), was refused, and showed an error beside "Shortlisted": it waits for the first answer instead.
    if (now && now.pending) return;
    if (now) state.options = state.options.filter((x) => x !== now);
    else state.options = [...state.options, { id: 'new-' + Date.now(), universityId: o.universityId, university: o.university, course: o.course, intake: o.intake || '', level: o.level || '', fee: o.fee || '', pending: true }];
    changed();
    try {
      const r = now ? await api(`/api/cards/${sid}/options/${now.id}/delete`, {})
        : await api(`/api/cards/${sid}/options`, { universityId: o.universityId, university: o.university, course: o.course, level: o.level || '', intake: o.intake || '' });
      if (r && r.card && Array.isArray(r.card.options)) { state.options = r.card.options; sheetDaysOnOptions(state.options, state.row || {}); } else await loadOptions();
      say(now ? `Taken off ${state.student.name}'s shortlist` : `Shortlisted for ${state.student.name}`);
      saved();
    } catch (e) {
      state.options = before;
      say(e.message, true);
    }
    changed();
  }
  // Version 1.6 (the owner, 4 Dec 2026, answer 28): Share and Shortlist side by side for everyone who shortlists (Admin, the branches,
  // the Follow-up Team, a Manager with teams); the Application and Mock Teams keep Share only.
  function button(o) {
    if (state.shareOnly) return shareButton(o);
    const b = h('button', { class: 'sl-pick no-print', type: 'button' }, '');
    b.slOption = o;
    paint(b);
    b.addEventListener('click', () => toggle(o));
    if (state.agent) { const one = el('span', 'sl-acts no-print'); one.append(b); return one; }
    const both = el('span', 'sl-acts no-print');
    both.append(shareButton(o), b);
    return both;
  }

  // ---- the tray at the bottom of Universities ----
  let trayBox = null;
  function drawTray() {
    if (!trayBox) return;
    trayBox.hidden = !state.student;
    document.body.classList.toggle('has-sl-tray', Boolean(state.student));
    if (!state.student) return;
    const list = waiting();
    const sent = state.options.filter(CardFields.WITH_TEAM).length;
    const sid = encodeURIComponent(state.student.id);
    trayBox.replaceChildren();
    // One line: the student, what is shortlisted (the latest course), and a ⋯ menu with everything else (the owner, 20 Nov 2026).
    const head = el('div', 'sl-tray-head');
    const who = el('button', 'sl-tray-who');
    who.type = 'button';
    who.setAttribute('aria-expanded', String(state.open));
    who.append(el('span', 'p-avatar sm', root.Portal.initials(state.student.name)));
    const words = el('span', 'sl-tray-words');
    const last = list[list.length - 1];
    words.append(el('b', '', state.student.name), el('small', '', list.length
      ? `${list.length} shortlisted${last ? `: ${last.course || last.university}` : ''}${list.length > 1 ? ' and more' : ''}`
      : (sent ? `${sent} with the Application Team` : 'Nothing shortlisted yet')));
    who.append(words, el('span', `sl-tray-chev${state.open ? ' is-open' : ''}`));
    who.addEventListener('click', () => { state.open = !state.open; drawTray(); });
    const menu = root.Portal.taskMenu([
      ['Open the student card', () => window.open(`/student?id=${sid}#options`, '_blank', 'noopener')],
      list.length && state.agent ? ['Request application submission (on the card)', () => { window.location.href = `/student?id=${sid}#options`; }] : null,
      list.length && !state.agent ? ['Share options with the student', () => emailOptions(state.student, list).then((r) => { if (r) loadOptions().then(changed); })] : null,
      list.length && !state.agent && state.canSend === false ? ['Assign to the Application Team: Admin brings the student back first', () => say((root.TeamRules && root.TeamRules.FOLLOWUP_SEND_REFUSAL) || 'Ask Admin to bring the student back to Inquiry or Defer first.', true)] : null,
      list.length && !state.agent && state.canSend !== false ? ['Assign to the Application Team', () => assign(state.student, list).then((r) => { if (r) { state.order = null; loadOptions().then(changed); } })] : null,
      ['Change student', () => choose()],
      ['Stop shortlisting', () => stop(), true],
    ]);
    if (menu) { const b = menu.querySelector('button'); if (b) { b.setAttribute('aria-label', 'More for this shortlist'); b.title = 'More'; } }
    // The agent journey (round 12): an agent's next step after shortlisting is on the card (the documents, then Request application
    // submission); it was only inside the ⋯ menu, so it is a visible button beside the student.
    const next = list.length && state.agent ? el('a', 'sl-tray-next', 'Back to the card: Request application submission') : null;
    if (next) next.href = `/student?id=${sid}#application`;
    head.append(who, next || '', menu || '');
    trayBox.append(head);
    if (state.open && list.length) {
      const ol = el('ol', 'sl-tray-list');
      list.forEach((o, i) => {
        const li = el('li');
        const t = el('div', 'sl-tray-text');
        t.append(el('b', '', o.course || o.university), el('span', '', [o.course ? o.university : '', o.intake, o.fee].filter(Boolean).join(' · ')));
        if (o.pending) li.classList.add('is-pending');
        const move = (d) => () => { const j = i + d; if (j < 0 || j >= state.order.length) return; [state.order[i], state.order[j]] = [state.order[j], state.order[i]]; saveOrder(); drawTray(); };
        const m = root.Portal.taskMenu([
          i > 0 ? ['Move up', move(-1)] : null,
          i < list.length - 1 ? ['Move down', move(1)] : null,
          ['Remove', () => toggle(o), true],
        ]);
        if (m) { const b = m.querySelector('button'); if (b) { b.setAttribute('aria-label', `More for ${o.course || o.university}`); b.title = 'More'; } }
        // The course's menu is drawn over the tray, not inside the list, whose scrolling cut it off (4 Dec 2026): it opens above the
        // ... button when there is room, otherwise below it. Placed in page pixels (sr360Pos), whatever the Text size.
        if (m) {
          const b = m.querySelector('button'); const mm = m.querySelector('.td-menu');
          b.addEventListener('click', () => {
            if (mm.hidden) { mm.removeAttribute('style'); return; }
            if (!document.documentElement.classList.contains('app-chrome')) return; // the Apple look keeps its menu as it was
            const P = root.sr360Pos || { rect: (e) => e.getBoundingClientRect() };
            Object.assign(mm.style, { position: 'fixed', top: '0px', left: '0px', right: 'auto', bottom: 'auto', animation: 'none' }); // measured at rest, not mid-animation
            const o0 = P.rect(mm); const r = P.rect(b);
            const up = r.top - 6 - o0.height >= 8;
            mm.style.top = `${(up ? r.top - 6 - o0.height : r.bottom + 6) - o0.top}px`;
            mm.style.left = `${Math.max(8, r.right - o0.width) - o0.left}px`;
            const o1 = P.rect(mm); // a margin of the menu's own moves it: set it exactly 6px from the button
            mm.style.top = `${parseFloat(mm.style.top) + (up ? r.top - 6 - o1.bottom : r.bottom + 6 - o1.top)}px`;
            mm.style.animation = ''; // the opening animation plays from its place
            root.addEventListener('resize', () => { if (!mm.hidden) b.click(); }, { once: true }); // a resized window closes it, as a scrolled list
          });
          ol.addEventListener('wheel', () => { if (!mm.hidden && mm.style.position === 'fixed') b.click(); }, { passive: true }); // a scrolled list closes it (the Chrome look's placed menu)
        }
        li.append(t, m || '');
        ol.append(li);
      });
      trayBox.append(ol);
    }
  }
  function tray() {
    if (state.shareOnly) return;
    if (!trayBox) {
      trayBox = el('aside', 'sl-tray no-print');
      trayBox.setAttribute('aria-label', 'Shortlist');
      document.body.append(trayBox);
    }
    drawTray();
  }

  // ---- Email these options (a window; also used on the student card) ----
  const SUBJECT = 'Your university options';
  const BODY = 'Dear {first_name},\n\nThank you for your interest in studying in the UK. Here are the university options we have shortlisted for you:\n\n{options_table}\n\nPlease have a look and tell us which ones you like. We are happy to answer any question.';
  function emailOptions(student, options) {
    return dialog(`Email the options to ${student.name}`, (body, close) => {
      const ids = options.map((o) => o.id);
      const ul = el('ol', 'oa-list');
      options.forEach((o) => { const li = el('li'); li.append(el('b', '', o.course || o.university), el('span', 'p-muted p-small', [o.course ? o.university : '', o.fee].filter(Boolean).join(' · '))); ul.append(li); });
      const to = field('To', { value: student.email || '', disabled: true, placeholder: 'No email address on the sheet' });
      const subject = field('Subject', { value: SUBJECT, max: 200 });
      const text = field('Message', { kind: 'area', value: BODY, max: 6000, hint: '{options_table} is where the table of courses (fee, scholarship, deposit and course page) goes.' });
      text.input.rows = 7;
      const view = el('div', 'oa-preview');
      const msg = el('div', 'p-msg');
      const foot = el('div', 'p-dialog-foot');
      const preview = h('button', { class: 'btn', type: 'button' }, 'Preview');
      const send = h('button', { class: 'btn btn-primary', type: 'button' }, `Send to ${student.name.split(/\s+/)[0]}`);
      const payload = () => ({ subject: subject.input.value, body: text.input.value, optionIds: ids, channel: 'email' });
      preview.addEventListener('click', async () => {
        preview.disabled = true;
        try {
          const r = await api(`/api/cards/${encodeURIComponent(student.id)}/messages/preview`, payload());
          const frame = el('iframe', 'oa-frame');
          frame.setAttribute('sandbox', '');
          frame.title = 'The email as the student will see it';
          frame.srcdoc = r.html;
          view.replaceChildren(frame);
        } catch (e) { msg.textContent = e.message; msg.className = 'p-msg error'; }
        preview.disabled = false;
      });
      send.addEventListener('click', async () => {
        send.disabled = true;
        msg.textContent = 'Sending...'; msg.className = 'p-msg';
        try {
          const r = await api(`/api/cards/${encodeURIComponent(student.id)}/messages/send`, payload());
          say(r.status === 'sent' ? `Emailed to ${student.name}` : 'Email is not set up on this server: the email is kept on the card as a preview.', r.status !== 'sent');
          close(true);
        } catch (e) { msg.textContent = e.message; msg.className = 'p-msg error'; send.disabled = false; }
      });
      foot.append(h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), preview, send);
      body.append(el('h3', 'oa-sub', `${options.length} course${options.length === 1 ? '' : 's'}`), ul, to.wrap, subject.wrap, text.wrap, view, msg, foot);
    }, { wide: true });
  }

  // ---- Assign to the Application Team (a window; also used on the student card) ----
  // Every course needs its partner (Direct, or the B2B partner it goes through) before the task can be given.
  function assign(student, options) {
    return dialog(`Assign ${student.name} to the Application Team`, (body, close) => {
      // The partner is asked only where the system knows none (the owner, 22 Nov 2026): the words follow once the partners are known.
      const intro = el('p', 'p-muted p-small', 'In the order to apply.');
      body.append(intro);
      const list = el('ol', 'oa-assign');
      const picks = [];
      options.forEach((o) => {
        const li = el('li');
        const t = el('div', 'oa-assign-text');
        t.append(el('b', '', o.course || o.university), el('span', 'p-muted p-small', [o.course ? o.university : '', o.intake].filter(Boolean).join(' · ')));
        const sel = el('select', 'oa-partner');
        sel.setAttribute('aria-label', `Partner for ${o.university}`);
        sel.append(new Option('Loading the partners...', ''));
        sel.disabled = true;
        const hint = el('div', 'oa-hint');
        // The partner the system already knows is shown as chosen (the owner, 22 Nov 2026): "Applying through: <partner>", with Change
        // partner to pick another one for this student only (it is kept on this student's course, never on Apply through).
        const via = el('div', '');
        via.hidden = true;
        const viaText = el('span', '');
        const change = h('button', { class: 'p-link', type: 'button' }, 'Change partner');
        via.append(viaText, el('br'), change);
        const side = el('div', '');
        side.append(via, sel);
        li.append(t, side, hint);
        list.append(li);
        picks.push({ o, sel, hint, via, viaText, change });
      });
      const note = field('Notes for the Application Team', { kind: 'area', max: 1500, placeholder: 'e.g. Documents are in the email from Chitwan. Apply for the January intake.' });
      note.input.rows = 3;
      const msg = el('div', 'p-msg');
      const go = h('button', { class: 'btn btn-primary', type: 'button', disabled: true }, 'Assign to the Application Team');
      // The button says how many partners are still to choose, so nobody wonders why it cannot be pressed.
      const ready = () => {
        const left = picks.filter((p) => !p.sel.value).length;
        go.disabled = left > 0;
        go.textContent = left ? `Choose ${left} more partner${left === 1 ? '' : 's'}` : `Assign ${options.length} course${options.length === 1 ? '' : 's'} to the Application Team`;
        picks.forEach((p) => p.sel.classList.toggle('is-missing', !p.sel.value));
      };
      const foot = el('div', 'p-dialog-foot');
      foot.append(h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), go);
      body.append(list, note.wrap, msg, foot);
      const qs = [...new Set(options.map((o) => o.university).filter(Boolean))].map((u) => 'u=' + encodeURIComponent(u)).join('&');
      api('/api/application-partners?' + qs).then((r) => {
        // Answer 70 (the owner, 9 Dec 2026): only Admin chooses the partner. Everyone else sends the university and the course only; the
        // course goes through the route Admin set on Apply through. Whoever sees the partner (the Manager, the Application Team) reads that
        // route here; the others see no partner at all.
        if (!r.choose) {
          picks.forEach((p) => {
            p.sel.remove();
            p.change.remove();
            const route = (r.universities[p.o.university] || {}).suggested || '';
            const uni = p.o.university || 'the university';
            if (r.universities[p.o.university]) {
              p.viaText.textContent = route ? `Applying through: ${route === 'Direct' ? `Direct with ${uni}` : `${route} to ${uni}`} (set on Apply through)` : 'Applying through: not set yet (Admin sets it on Partners, Apply through)';
              p.via.hidden = false;
            }
          });
          go.disabled = false;
          go.textContent = `Assign ${options.length} course${options.length === 1 ? '' : 's'} to the Application Team`;
          return;
        }
        picks.forEach((p) => {
          const info = r.universities[p.o.university] || { suggested: '', used: [] };
          const pick = p.o.partner || info.suggested || '';
          const uni = p.o.university || 'the university';
          // How a route reads (the owner, 22 Nov 2026): "Direct with University of West London", "Navitas to Keele University
          // International College", "QA Higher Education to Ulster University ...", "Apply Board to Aberystwyth University".
          const routeText = (v) => (v === 'Direct' ? `Direct with ${uni}` : `${v} to ${uni}`);
          p.sel.replaceChildren(new Option('Choose the partner...', ''));
          if (info.choices && info.choices.length) {
            // A place on Apply through: only its own partners (the owner, 22 Nov 2026), and the one this student already has.
            [...new Set([...(pick ? [pick] : []), ...info.choices])].forEach((n) => p.sel.append(new Option(routeText(n), n)));
          } else {
            p.sel.append(new Option(`Direct with ${uni}`, 'Direct'));
            const group = document.createElement('optgroup');
            group.label = 'B2B partners';
            const names = [...new Set([...info.used.filter((n) => n !== 'Direct'), ...r.b2b])];
            if (pick && pick !== 'Direct' && !names.includes(pick)) names.unshift(pick);
            names.forEach((n) => group.append(new Option(n, n)));
            p.sel.append(group);
          }
          p.sel.value = pick;
          p.sel.disabled = false;
          if (p.sel.value) {
            p.viaText.textContent = `Applying through: ${routeText(p.sel.value)}`;
            p.via.hidden = false; p.sel.hidden = true;
            // Nothing to change to when the place has one route only (a Navitas college): no Change partner then.
            if (p.sel.options.length > 2) p.change.addEventListener('click', () => { p.via.hidden = true; p.sel.hidden = false; p.sel.focus(); });
            else p.change.hidden = true;
          }
          p.sel.addEventListener('change', () => {
            p.hint.replaceChildren();
            // With several courses, one press gives the same partner to the ones still without one (most go through one partner).
            const empty = picks.filter((x) => x !== p && !x.sel.value && [...x.sel.options].some((op) => op.value === p.sel.value));
            if (p.sel.value && empty.length) {
              const all = h('button', { class: 'p-link oa-all', type: 'button' }, `Use ${p.sel.value === 'Direct' ? 'Direct' : p.sel.value} for the other ${empty.length}`);
              all.addEventListener('click', () => { empty.forEach((x) => { x.sel.value = p.sel.value === 'Direct' ? 'Direct' : p.sel.value; x.hint.replaceChildren(); }); all.remove(); ready(); });
              p.hint.append(all);
            }
            ready();
          });
        });
        if (picks.some((p) => !p.sel.value)) intro.textContent = 'In the order to apply. Choose through which partner each application goes.';
        ready();
      }).catch((e) => {
        // The routes could not be read: the courses still go (the server gives each the route Admin set).
        msg.textContent = e.message; msg.className = 'p-msg error';
        picks.forEach((p) => { p.sel.remove(); p.change.remove(); });
        go.disabled = false; go.textContent = `Assign ${options.length} course${options.length === 1 ? '' : 's'} to the Application Team`;
      });
      go.addEventListener('click', async () => {
        go.disabled = true;
        try {
          // Only Admin's window has the partner boxes (answer 70); the others send no partner.
          const choosing = picks.some((p) => p.sel.isConnected);
          await api(`/api/cards/${encodeURIComponent(student.id)}/options/send`, { ids: picks.map((p) => p.o.id), ...(choosing ? { partners: Object.fromEntries(picks.map((p) => [p.o.id, p.sel.value])) } : {}), note: note.input.value.trim() });
          say(`Assigned to the Application Team: ${options.length} course${options.length === 1 ? '' : 's'} for ${student.name}`);
          close(true);
          saved();
        } catch (e) { msg.textContent = e.message; msg.className = 'p-msg error'; if (picks.some((p) => p.sel.isConnected)) ready(); else go.disabled = false; }
      });
    }, { wide: true });
  }

  // The student comes from the address (?for=ID, from "Find course" on the student card), else the one chosen before in this tab.
  // A refresh starts clean: the student chosen before is forgotten (moving to another university page keeps it).
  const refreshed = () => { try { const n = performance.getEntriesByType('navigation')[0]; return Boolean(n && n.type === 'reload'); } catch (e) { return false; } };
  const ready = async () => {
    if (state.shareOnly) { state.student = null; state.options = []; return; }
    if (refreshed()) {
      remember(null);
      try { sessionStorage.removeItem(ORDER_KEY); const u = new URL(location.href); if (u.searchParams.has('for')) { u.searchParams.delete('for'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } } catch (e) { /* nothing kept */ }
    }
    const asked = new URLSearchParams(location.search).get('for');
    state.student = asked && /^[\w-]{1,64}$/.test(asked) ? { id: asked, name: '' } : remembered();
    await loadOptions();
    if (state.student) { remember(state.student); state.order = savedOrder(); if (asked) state.open = true; }
  };
  // The courses shortlisted at one university for the chosen student (the Apply window shows them, the owner, 20 Nov 2026).
  const shortlisted = (universityId) => (state.student ? state.options.filter((o) => o.universityId === universityId && CardFields.onShortlist(o)) : []);
  // ---- Share (the owner, 21 Nov 2026): the Application Team shares a course's details instead of shortlisting it. A window shows the
  // university, the course and what the university page says about it (the fee, the scholarship, the intake, the length, where it is
  // taught and the deadline, when given), with Copy to send them to whoever asked. ----
  const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  // The course's details: what the page gave with the button, then the university's own data for the rest.
  async function detailsOf(o) {
    // Version 1.6 (full check, admin 12): a course the row shows as Closed is shared as closed, never "Apply by: Not given".
    const out = { university: o.university || '', course: o.course || '', level: o.level || '', intake: o.intake || '', duration: o.duration || '', location: o.location || '', fee: o.fee || '', scholarship: o.scholarship || '', deadline: o.deadline || '', link: o.link || '', closed: Boolean(o.closed) };
    const P = root.FactPresent;
    if (!P || !o.universityId) return out;
    let uni = null;
    try { uni = await api(`/api/facts/${encodeURIComponent(o.universityId)}`); } catch (e) { return out; }
    if (!uni || !uni.name) return out;
    // Version 1.6, fix round 1: the course of the intake the row was shown for (a May row reads May's course, fee and dates), never
    // the automatic window's course of the same name. An intake the system does not read gives the automatic window, as before.
    const season = P.seasonOf(o.intake);
    const data = P.pageData(uni, season);
    const want = norm(o.course);
    // The same course by its name; a near name only when exactly one course fits it (never another course's fee).
    const exact = data.courses.find((x) => want && (norm(x.full) === want || norm(x.name) === want));
    const near = exact ? [] : data.courses.filter((x) => want.length > 5 && norm(x.name).length > 5 && (norm(x.full).startsWith(want) || want.startsWith(norm(x.name))));
    const c = exact || (near.length === 1 ? near[0] : {});
    const lvl = c.level || o.level || '';
    const L = P.levelCard(data.levels, lvl) || {};
    const fromExtra = (k) => (Array.isArray(L.extra) ? L.extra : []).map(String).find((x) => x.toLowerCase().startsWith(k.toLowerCase() + ':'));
    // The intake's own date: a partner's dates of that season, or a direct route's own dates of it (version 1.6, fix round 2: a direct
    // route has no partner dates, so Share said "Not given" beside a row that showed its date).
    const own = uni.profile && uni.profile.own ? P.ownApplyBy(P.present(uni), season) : null;
    const next = own ? own.open : P.nextApplyBy(P.liveDeadlines(uni, new Date(), season));
    // The course's start months of that intake ("January and February 2027"), else the intake the row named.
    const startsHere = String(c.start || '').split(/,\s*/).filter((x) => x.trim() && (!season || season.test(x)));
    return {
      university: out.university || uni.name,
      course: out.course,
      level: out.level || lvl,
      intake: (startsHere.length ? P.intakeLabel(startsHere) : '') || out.intake || data.intake || '',
      duration: P.courseYears(out.duration || c.duration || (fromExtra('Duration') || '').replace(/^duration:\s*/i, '')),
      location: out.location || c.campus || (P.campusesOf(uni, data.courses)[0]) || uni.city || '',
      fee: P.plainMoney(out.fee || c.fee || L.tuition),
      scholarship: P.plainMoney(out.scholarship || c.scholarship || L.scholarship),
      deadline: out.deadline || c.deadline || (next && next.when) || '',
      link: out.link,
      closed: out.closed,
    };
  }
  // Version 1.6 (answer 28): the course's own page on the university's website goes with the details when the system has found it.
  const SHARE_ROWS = [['University', 'university'], ['Course', 'course'], ['Level', 'level'], ['Intake', 'intake'], ['Course duration', 'duration'], ['Location', 'location'], ['Tuition fee', 'fee'], ['Scholarship', 'scholarship'], ['Apply by', 'deadline'], ['Course page', 'link']];
  function shareButton(o) {
    const b = h('button', { class: 'sl-pick sl-share no-print', type: 'button', title: `Share the details of ${o.course || 'this course'}` }, 'Share');
    b.addEventListener('click', () => shareWindow(o));
    return b;
  }
  function shareWindow(o) {
    return dialog('Share this course', (body, close) => {
      const wait = el('p', 'p-muted p-small', 'Reading the course details...');
      body.append(wait);
      detailsOf(o).then((d) => {
        wait.remove();
        body.classList.add('sl-share-win');
        const table = el('table', 'p-table');
        const tb = el('tbody');
        SHARE_ROWS.forEach(([label, k]) => {
          const tr = el('tr');
          const td = el('td', '', k === 'deadline' && d.closed ? 'Closed' : k === 'link' && d[k] ? '' : d[k] || (k === 'link' ? 'Not found yet' : 'Not given'));
          // Board U7: "8 Dec 2026 · 2 days left" (shown only; the copied line keeps the date alone).
          const due = k === 'deadline' && !d.closed && d[k] ? Date.parse(d[k]) : NaN;
          if (!Number.isNaN(due)) { const n = Math.ceil((due - Date.now()) / 86400000); if (n >= 0) td.append(el('span', 'sl-share-left', ` · ${n === 0 ? 'closes today' : n === 1 ? '1 day left' : `${n} days left`}`)); }
          if (!d[k] && k !== 'deadline') td.classList.add('is-none');
          if (k === 'link' && d[k]) td.append(h('a', { href: d[k], target: '_blank', rel: 'noopener' }, d[k].replace(/^https?:\/\/(www\.)?/, '')));
          tr.append(el('th', '', label), td); tb.append(tr);
        });
        table.append(tb);
        // What is copied: only the details that are given, one per line, ready to paste in a message.
        const text = SHARE_ROWS.filter(([, k]) => d[k] && !(k === 'deadline' && d.closed)).map(([label, k]) => `${label}: ${d[k]}`).join('\n');
        const foot = el('div', 'p-dialog-foot');
        const copy = h('button', { class: 'btn btn-primary sl-copy', type: 'button' }, el('span', 'sl-copy-ico'), el('span', 'sl-copy-words', 'Copy details'));
        const words = copy.querySelector('.sl-copy-words');
        copy.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(text); words.textContent = 'Copied'; setTimeout(() => { words.textContent = 'Copy details'; }, 1600); } catch (e) { say('Could not copy. Select the details and copy them.', true); }
        });
        foot.append(h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Close'), copy);
        body.append(table, el('p', 'sl-share-note', 'Copy details puts these lines on the clipboard, ready to paste into WhatsApp or an email.'), foot);
      });
    });
  }
  // `details` is what Share shows for a course (also run by the tests, test/version-1-6-universities-fix2.test.js).
  root.ShortlistFor = { ready, button, tray, shortlisted, useMe, stop, onChange: (f) => state.listeners.push(f), onSaved: (f) => state.saved.push(f), current: () => state.student, details: detailsOf };
  root.OptionActions = { email: emailOptions, assign };

  // Looks the course page up on the university's website (the server does the search); resolves to a link or ''.
  async function lookupLink(o) {
    try { const r = await api('/api/course-link', { universityId: o.universityId, university: o.university, course: o.course }); return r.link || ''; } catch (e) { return ''; }
  }
  root.SendToStudent = { lookupLink };
})(this);
