// One student's card (student.html): the header (who the student is, Call, WhatsApp and Email, the progress), then six tabs, Profile,
// Application, Mock, Payment, CAS and Visa (version 1.6, task J, the owner, 4 Dec 2026), each with Tasks, its own card and documents, and
// the Timeline (tasks, notes and history). Call, WhatsApp and Email are one tap under the name; messages to many students go from Follow-up. The sheet's own details are changed on the sheet; the card never changes them except the Student Source,
// which is chosen here (it is no longer a column of the sheet).
(function () {
  const { el, h, api, day, when, stagePill, initials, field, dialog } = window.Portal;
  // "Last saved" in the clock of the card's history (4 Dec 2026, 06:53), not a second one (6:53 AM) on the same card (live polish, 7 Dec 2026).
  const savedWhen = (iso) => when(iso); // "26 Nov 2026, 11:11 am", the same clock as the history and the rest of the portal (live polish, 7 Dec 2026)
  const F = window.CardFields;
  const params = new URLSearchParams(location.search);
  const id = params.get('id') || '';
  const embedded = params.get('embed') === '1';
  let data = null; // { student, card, can, me, mail, today }
  let lists = { sourceOptions: {}, partners: [] };
  let historyFilter = 'all'; // the student's History: everything, the notes only, or the tasks only
  // Named for what they hold (the owner, 17 Nov 2026): Timeline (every step, day by day) and Applications (shortlist and applications).
  // No tabs any more (the owner, 21 Nov 2026, the Ledger design): Applications, the tasks and the Timeline are panels one under
  // another. "#options" in a link still goes straight to Applications, "#details" to the Timeline.
  // Version 1.6, task J: the card is in six tabs; "#options" opens the Application tab at Applications, "#details" the Timeline of the
  // tab open, and a tab's own name ("#payment") opens that tab.
  const SECTIONS = { details: 'lg-timeline', options: 'lg-apps' };
  const view = document.getElementById('view');
  const say = (text, error) => window.NiecUI.toast(text, { type: error ? 'error' : 'success' });
  // ---- Undo and Redo of a change saved on the card (the owner, 22 Nov 2026): for 5 seconds after saving, Undo (the button on the
  // message, or Ctrl+Z / Cmd+Z) puts the details back as they were; for 5 seconds after an Undo, Redo (Ctrl+Y / Cmd+Shift+Z) puts the
  // change back again. Each step is a save of its own and is written in the student's notes ("Undone on the student card"). ----
  const UNDO_MS = 5000;
  let lastChange = null; // { before: { sheet, prof }, after: { sheet, prof }, at, undone }
  // One Undo or Redo message at a time: the next one closes the one before, so an old Undo button is never left on screen.
  let stepToast = null;
  const stepSay = (message, label, onClick) => {
    if (stepToast) stepToast();
    stepToast = window.NiecUI.toast(message, { type: 'success', duration: UNDO_MS, action: { label, onClick } }) || null;
  };
  async function putState(state, undo) {
    if (state.source !== undefined) await api(`/api/cards/${encodeURIComponent(id)}/source`, { ...(typeof state.source === 'object' ? state.source : { source: state.source }), undo });
    // Redo puts back exactly what was checked and confirmed a moment ago (a payment, CAS or visa day is only saved once confirmed).
    if (Object.keys(state.sheet || {}).length) await api(`/api/cards/${encodeURIComponent(id)}/sheet`, { fields: state.sheet, undo, ...(undo ? {} : { confirmed: true }) });
    if (Object.keys(state.prof || {}).length) await api(`/api/cards/${encodeURIComponent(id)}/profile`, { ...state.prof, markSaved: true, undo });
    data = await api('/api/cards/' + encodeURIComponent(id));
    render();
  }
  // What a save on the sheet really replaced, as the server had it (a colleague may have changed it after this page opened): Undo puts
  // back exactly that, never this page's older copy.
  const tookOver = (was, r) => { if (r && r.replaced) Object.keys(was.sheet || {}).forEach((k) => { if (k in r.replaced) was.sheet[k] = r.replaced[k]; }); };
  // `before` and `after`: { sheet: { COLUMN: value }, prof: { key: value } }, only what changed.
  // `undoneText`: what Undo says when it has put the change back (Add Payment with a receipt: the receipt itself stays, fix round 1).
  function savedWithUndo(message, before, after, undoneText = '') {
    lastChange = { before, after, at: Date.now(), undone: false, undoneText };
    stepSay(message, 'Undo', undoLast);
  }
  const fresh = () => lastChange && Date.now() - lastChange.at <= UNDO_MS;
  let stepping = false;
  async function undoLast() {
    if (stepping || !fresh() || lastChange.undone) return false;
    stepping = true;
    try {
      await putState(lastChange.before, true);
      lastChange.undone = true; lastChange.at = Date.now();
      stepSay(lastChange.undoneText || 'Change undone', 'Redo', redoLast);
    } catch (e) { say(e.message, true); } finally { stepping = false; }
    return true;
  }
  async function redoLast() {
    if (stepping || !fresh() || !lastChange.undone) return false;
    stepping = true;
    try {
      await putState(lastChange.after, false);
      lastChange.undone = false; lastChange.at = Date.now();
      stepSay('Change redone', 'Undo', undoLast);
    } catch (e) { say(e.message, true); } finally { stepping = false; }
    return true;
  }
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    // Typing in a box keeps the box's own undo; a window open keeps its own keys.
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '') || document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase();
    const isUndo = k === 'z' && !e.shiftKey;
    const isRedo = k === 'y' || (k === 'z' && e.shiftKey);
    if (!(isUndo || isRedo) || !fresh()) return;
    if (isUndo ? lastChange.undone : !lastChange.undone) return;
    e.preventDefault();
    if (isUndo) undoLast(); else redoLast();
  });

  if (embedded) {
    document.body.classList.add('p-embed');
    // Asked by the window around the card (card-drawer.js) before it closes or moves to another student.
    window.sr360CardBusy = () => Boolean(editingHero || editingOrigin || editingField || document.querySelector('dialog[open], .p-dialog'));
    document.getElementById('closeEmbed').addEventListener('click', () => parent.postMessage({ niecCard: 'close' }, location.origin));
    { const back = document.getElementById('backEmbed'); if (back) back.addEventListener('click', () => parent.postMessage({ niecCard: 'close' }, location.origin)); }
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !editingHero && !editingOrigin && !editingField && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName) && !document.querySelector('dialog[open], .p-dialog')) parent.postMessage({ niecCard: 'close' }, location.origin); });
    // ← and → go to the previous and next student of the list the card was opened from (card-drawer.js), when nothing is being typed.
    document.addEventListener('keydown', (e) => {
      if (editingHero || editingOrigin || editingField) return; // a form is open: its words are never lost to a keystroke
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const a = document.activeElement;
      if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable || a.closest('[role="tablist"], .p-seg, .p-tabs'))) return;
      if (document.querySelector('dialog[open], .p-dialog')) return;
      parent.postMessage({ niecCard: e.key === 'ArrowRight' ? 'next' : 'prev' }, location.origin);
    });
  }
  const can = () => data.can.edit;
  const profile = () => data.card.profile;
  async function save(path, body, okText) {
    try {
      const r = await api(`/api/cards/${id}/${path}`, body);
      if (r.card) data.card = r.card;
      if (okText) say(okText);
      return r;
    } catch (e) { say(e.message, true); throw e; }
  }

  // ---- the student's profile: shown as a table, changed in one window (the owner, 21 Nov 2026: "one Edit profile for everything") ----
  // No pencil on each line. Edit profile opens one window with every detail; Save changes saves them together and the server records
  // who saved and when, shown under the table. Passport expiry, the studies and the study plans are not on the card any more (the
  // owner, 21 Nov 2026); what was kept for them stays in the student's file.
  let editingHero = false; // kept for the key handlers: the name is now changed in Edit profile
  let editingField = '';
  // The day in Nepal (night review 8, 7 Dec 2026), whatever the computer's own time zone; only a stand-in until the server's day arrives.
  const today = () => window.Portal.dateText(new Date(), 'en-CA', { timeZone: 'Asia/Kathmandu' });
  // The day a file was uploaded, as the reader's own day (the office's, in Nepal), the same in the Documents list and in the Upload
  // window's "Replace file 1 (8 Dec 2026)" (night review C, 7 Dec 2026: the window read the UTC day off the stored time, so a file
  // uploaded before 5:45 am in Nepal was "7 Dec" there and "8 Dec" in the list beside it).
  const fileDay = (iso) => { const x = new Date(iso); return iso && !Number.isNaN(x.getTime()) ? window.Portal.dateText(x, 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : day(String(iso || '').slice(0, 10)); };
  // Answer 80 (the owner, 10 Dec 2026): a detail kept as "NA", "N/A" or "-" is shown as "Not provided" (only the words; the cell keeps it).
  const notGiven = (v) => /^(n\/?a|-)$/i.test(String(v == null ? '' : v).trim());
  const FIELDS = [
    { key: 'EMAIL', on: 'sheet', label: 'Email', type: 'email', get: () => data.student.email, link: (v) => 'mailto:' + v, max: 120 },
    { key: 'CONTACT NUMBER', on: 'sheet', label: 'WhatsApp', type: 'tel', get: () => data.student.phone, wa: true, max: 40 },
    { key: 'passportNo', on: 'profile', label: 'Passport number', get: () => profile().passportNo, upper: true, max: 20 },
    { key: 'dob', on: 'profile', label: 'Date of birth', type: 'date', get: () => profile().dob, show: (v) => day(v) },
    { key: 'nationality', on: 'profile', label: 'Nationality', type: 'select', get: () => profile().nationality || 'Nepali', choices: () => F.NATIONALITIES },
    { key: 'gender', on: 'profile', label: 'Gender', type: 'select', get: () => profile().gender, choices: () => F.GENDERS, optional: true },
    { key: 'address', on: 'profile', label: 'Address', type: 'text', get: () => profile().address, max: 200 },
  ];
  // `missing`: opened from the next step "Add the passport details": the cursor starts in the first of those boxes still empty.
  function editProfile(opts) {
    if (!can()) return;
    const missing = Boolean(opts && opts.missing);
    const row = data.student.row || {};
    dialog('Edit profile', (body, close) => {
      const form = el('form', 'lg-form');
      form.noValidate = true;
      const inputs = {};
      const group = (t) => form.append(el('div', 'lg-form-group', t));
      const fieldBox = (key, label, input, wide) => {
        const w = el('div', `lg-form-field${wide ? ' is-wide' : ''}`);
        const fid = 'ep-' + key.replace(/\W+/g, '-').toLowerCase();
        input.id = fid; input.classList.add('lg-input');
        // A detail of All Students this account may not change here (the server's can.cols) is shown, not offered: the name, email and
        // phone of a student the Follow-up Team did not add (deep review C, 8 Dec 2026: the window let them type, and Save was refused).
        if (/^[A-Z]/.test(key) && !mayEdit(key)) { input.disabled = true; input.title = 'Your team cannot change this detail.'; }
        const l = el('label', 'lg-form-label', label); l.htmlFor = fid;
        w.append(l, input); form.append(w); inputs[key] = input;
      };
      const text = (v, max) => { const i = h('input', { type: 'text', value: v || '' }); if (max) i.maxLength = max; return i; };
      const pick = (v, choices, blank) => { const sel = document.createElement('select'); [...(blank ? [['', 'Choose']] : []), ...choices.map((c) => [c, c])].forEach(([c, t]) => { const o = document.createElement('option'); o.value = c; o.textContent = t; sel.append(o); }); sel.value = v || ''; return sel; };
      group('Name');
      fieldBox('FIRST NAME', 'First name', text(row['FIRST NAME'], 80));
      fieldBox('LAST NAME', 'Last name', text(row['LAST NAME'], 80));
      group('Contact');
      fieldBox('EMAIL', 'Email', h('input', { type: 'email', value: data.student.email || '', maxlength: '120' }));
      fieldBox('CONTACT NUMBER', 'WhatsApp number', h('input', { type: 'tel', value: data.student.phone || '', maxlength: '40' }));
      // The UK contact number and the Remarks were changed only on All Students until answer 66 (the owner, 8 Dec 2026): here now, for
      // whoever could change them there (the server's can.cols), saved with the window's other details and written in Notes and history.
      if (mayEdit('UK CONTACT NUMBER')) fieldBox('UK CONTACT NUMBER', 'UK contact number', h('input', { type: 'tel', value: row['UK CONTACT NUMBER'] || '', maxlength: '40' }));
      group('Passport');
      fieldBox('passportNo', 'Passport number', text(profile().passportNo, 20));
      const dob = h('input', { type: 'date', value: profile().dob || '' }); dob.max = today();
      fieldBox('dob', 'Date of birth', dob);
      fieldBox('nationality', 'Nationality', pick(profile().nationality || 'Nepali', F.NATIONALITIES));
      fieldBox('gender', 'Gender', pick(profile().gender, F.GENDERS, true));
      fieldBox('address', 'Address (as in the passport)', text(profile().address, 200), true);
      // Answer 78 (the owner, 10 Dec 2026), widened by answer 97 (a branch on its own students, the Application Team; the server's
      // can.intake): Admin and the Manager choose the student's intake here (the intakes as All Students lists
      // them, newest first). Saving a new one asks first, then moves the student with everything on it; the stage stays.
      const intakeStart = data.student.sheetId || '';
      const intakeList = (data.can.intake && Array.isArray(data.intakes) ? data.intakes : []);
      if (intakeList.length > 1 && intakeStart) {
        group('Intake');
        const sel = document.createElement('select');
        intakeList.forEach((x) => { const o = document.createElement('option'); o.value = x.id; o.textContent = x.name; sel.append(o); });
        sel.value = intakeStart;
        fieldBox('intake', 'Intake', sel);
      }
      const intakeName = (sid) => (intakeList.find((x) => x.id === sid) || {}).name || '';
      const intakeChanged = () => Boolean(inputs.intake) && inputs.intake.value !== intakeStart;
      if (mayEdit('REMARKS')) { group('Remarks'); const rm = document.createElement('textarea'); rm.rows = 3; rm.maxLength = 5000; rm.value = row.REMARKS || ''; fieldBox('REMARKS', 'Remarks', rm, true); }
      // The Student source is part of the Profile, changed here with the rest (the owner, 22 Nov 2026).
      group('Source');
      const sp = profile();
      const srcStart = { source: data.student.source || '', detail: sp.sourceDetail || '', remarks: sp.sourceRemarks || '', platform: sp.sourcePlatform || '', way: sp.sourceWay || '' };
      const picker = window.SourcePicker.create({ lists, initial: srcStart, disabled: !data.can.source });
      picker.nodes.forEach((n) => { n.classList.add('lg-form-field'); form.append(n); });
      // The heading above already says Student source (the owner, 25 Nov 2026): the box under it does not say it again. Every team
      // changes the source of a student it may change here (the owner, 8 Dec 2026, answer 64): no "Only Admin changes the source." line.
      const srcValue = () => { const v = picker.value(); return { source: v.source || '', detail: v.detail || '', remarks: v.remarks || '', platform: v.platform || '', way: v.way || '' }; };
      // Compared with the picker's own first reading (taken once it has drawn), not the stored words: an older Social Media or branch
      // student is shown in today's form, and only opening the window must never count as a change. Undo puts the stored words back.
      let srcBase = null;
      setTimeout(() => { srcBase = srcValue(); showChanges(); }, 0);
      const srcDiff = () => { if (!srcBase) return []; const v = srcValue(); return Object.keys(srcStart).filter((k) => (k !== 'source' || data.can.source) && v[k] !== srcBase[k]); };
      const srcChanged = () => srcDiff().length > 0;
      const SHEET = ['FIRST NAME', 'LAST NAME', 'EMAIL', 'CONTACT NUMBER', 'UK CONTACT NUMBER', 'REMARKS'];
      const LABEL = { 'FIRST NAME': 'First name', 'LAST NAME': 'Last name', EMAIL: 'Email', 'CONTACT NUMBER': 'WhatsApp number', 'UK CONTACT NUMBER': 'UK contact number', REMARKS: 'Remarks', passportNo: 'Passport number', dob: 'Date of birth', nationality: 'Nationality', gender: 'Gender', address: 'Address' };
      const before = { 'FIRST NAME': row['FIRST NAME'] || '', 'LAST NAME': row['LAST NAME'] || '', EMAIL: data.student.email || '', 'CONTACT NUMBER': data.student.phone || '', 'UK CONTACT NUMBER': String(row['UK CONTACT NUMBER'] || '').trim(), REMARKS: String(row.REMARKS || '').trim(), passportNo: profile().passportNo || '', dob: profile().dob || '', nationality: profile().nationality || 'Nepali', gender: profile().gender || '', address: profile().address || '' };
      const now = () => { const v = {}; Object.keys(inputs).forEach((k) => { v[k] = String(inputs[k].value || '').trim(); }); v.passportNo = v.passportNo.toUpperCase(); return v; };
      const changedKeys = () => { const v = now(); return Object.keys(v).filter((k) => v[k] !== before[k] && k in LABEL); };
      // What will change, said plainly before saving (the owner, 21 Nov 2026: so the team trusts that the details are right).
      const note = el('p', 'lg-form-note');
      const showChanges = () => { const c = [...changedKeys().map((k) => LABEL[k]), ...(srcChanged() ? ['Student source'] : []), ...(intakeChanged() ? ['Intake'] : [])]; note.textContent = c.length ? `Will change: ${c.join(', ')}.` : 'Nothing changed yet.'; };
      form.addEventListener('input', showChanges); form.addEventListener('change', showChanges);
      showChanges();
      form.append(note);
      const foot = el('div', 'p-dialog-foot');
      const saved = profile().savedAt ? `Last saved ${savedWhen(profile().savedAt)} by ${profile().savedBy || 'someone'}` : '';
      if (saved) foot.append(el('span', 'lg-form-saved', saved));
      const ok = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Save changes');
      foot.append(h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), ok);
      form.append(foot);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const v = now(); const c = changedKeys();
        const bad = (msg, k) => { say(msg, true); if (k && inputs[k]) inputs[k].focus(); };
        const srcC = srcChanged();
        const inC = intakeChanged();
        if (!c.length && !srcC && !inC) { close(); return; }
        if (srcC) { const missing = picker.check(); if (missing) return bad(missing); }
        if (!v['FIRST NAME'] && !v['LAST NAME']) return bad('A student needs a name.', 'FIRST NAME');
        if (v.EMAIL && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.EMAIL)) return bad('That email does not look right.', 'EMAIL');
        if (v.dob && v.dob > today()) return bad('A date of birth cannot be in the future.', 'dob');
        // A source already there changed to another is asked about first (the owner, 8 Dec 2026, answer 64); an empty one filled in is not.
        // (It replaces the ten-second "ask your Head of Recruitment" warning: every team may now change the source.)
        // Answer 70 (9 Dec 2026): never from one branch to another branch, except by Admin (who is asked as for any source change).
        if (srcC) { const moved = branchMoveRefusal(srcStart.source, srcValue().source); if (moved) return bad(moved); }
        if (srcC && !(await askSourceChange(srcBase, srcValue(), srcStart))) return;
        const inTo = inC ? inputs.intake.value : '';
        if (inC && !(await window.NiecUI.confirm(`Move ${data.student.name || 'this student'} from ${intakeName(intakeStart) || data.student.intake} to ${intakeName(inTo)}? Everything on the student stays: stage, details, applications, tasks and notes.`, { title: 'Move to another intake?', confirmText: 'Yes, move', cancelText: 'Cancel', focusCancel: true }))) return;
        ok.disabled = true; ok.textContent = 'Saving...';
        try {
          // The move first: a refusal (the student was moved meanwhile) leaves nothing of the window saved.
          if (inC) await api(`/api/cards/${encodeURIComponent(id)}/intake`, { from: intakeStart, to: inTo });
          if (inC && !c.length && !srcC) { data = await api('/api/cards/' + encodeURIComponent(id)); close(); render(); say(`Moved to ${intakeName(inTo)}`); return; }
          // Two people on one student (the workflow review of 8 Dec 2026): a source someone else changed while this window was open is
          // not overwritten (the question above named the source as it was): said before anything of the window is saved, and the
          // server refuses it too (`seen`).
          if (srcC) {
            const fresh = await api('/api/cards/' + encodeURIComponent(id));
            const fp = (fresh.card && fresh.card.profile) || {};
            const there = { source: (fresh.student && fresh.student.source) || '', detail: fp.sourceDetail || '', remarks: fp.sourceRemarks || '', platform: fp.sourcePlatform || '', way: fp.sourceWay || '' };
            if (Object.keys(srcStart).some((k) => there[k] !== srcStart[k])) { ok.disabled = false; ok.textContent = 'Save changes'; return bad(`The student's source was changed to ${F.sourceWords(there) || 'no source'} by someone else while this window was open. Nothing was saved. Close the window to see it, then make your change again.`); }
          }
          const sheet = {}; const prof = { markSaved: true };
          c.forEach((k) => { if (SHEET.includes(k)) sheet[k] = v[k]; else prof[k] = v[k]; });
          const was = { sheet: {}, prof: {} }; const now2 = { sheet: {}, prof: {} };
          c.forEach((k) => { const into = SHEET.includes(k) ? 'sheet' : 'prof'; was[into][k] = before[k]; now2[into][k] = v[k]; });
          // The name, email and phone first: they are the ones the server may refuse, so a refusal leaves nothing half saved.
          // What each changed detail said when the window opened goes with the save: one someone else changed meanwhile is not overwritten.
          if (Object.keys(sheet).length) tookOver(was, await api(`/api/cards/${id}/sheet`, { fields: sheet, seen: { ...was.sheet }, seenProfile: { ...was.prof }, profileNext: { ...now2.prof } }));
          // The profile first, then the source with all its parts in one save (the server writes "Student source changed from A to B
          // by Name" in Notes and history once), so its parts always agree.
          await api(`/api/cards/${id}/profile`, { ...prof, seen: { ...was.prof } });
          if (srcC) {
            const sv = srcValue();
            const r = await api(`/api/cards/${id}/source`, { ...sv, seen: { ...srcStart } });
            was.source = { ...srcStart }; now2.source = { ...sv };
            // A branch that moved its own student to another source no longer has the student (answer 64): the card closes.
            if (r && r.gone) { close(); say('Saved. The student is no longer in your list.'); setTimeout(closeCard, 1500); return; }
          }
          data = await api('/api/cards/' + encodeURIComponent(id));
          close(); render(); savedWithUndo(inC ? `Profile saved, moved to ${intakeName(inTo)}` : 'Profile saved', was, now2);
        } catch (err) { ok.disabled = false; ok.textContent = 'Save changes'; say(err.message, true); }
      });
      body.append(form);
      setTimeout(() => {
        const gap = missing ? ['passportNo', 'dob', 'address'].map((k) => inputs[k]).find((i) => i && !i.value) : null;
        const f = gap || inputs['FIRST NAME'];
        if (f) { f.focus(); if (gap) f.scrollIntoView({ block: 'center' }); }
      }, 0);
    }, { wide: true });
  }

  // ---- small line pictures for the card (drawn in lines, as Apple's own symbols are) ----
  const ICONS = {
    phone: '<path d="M6.6 3.5h2.6l1.4 4-2 1.4a12 12 0 0 0 6.5 6.5l1.4-2 4 1.4v2.6a2 2 0 0 1-2.2 2A17 17 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z"/>',
    whatsapp: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.8z"/><path d="M9.2 8.6c.2 2.6 3.2 5.6 6 6l1-1.3-1.8-.9-.8.8c-1-.4-2.4-1.8-2.8-2.8l.8-.8-.9-1.8z"/>',
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3.5 7l8.5 6.5L20.5 7"/>',
    cake: '<rect x="4" y="11" width="16" height="9" rx="2"/><path d="M4 15c2 1.3 4 1.3 5.3 0s4-1.3 5.4 0 4 1.3 5.3 0M12 11V8M12 5.5v-.01"/>',
    passport: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><circle cx="12" cy="10.5" r="3"/><path d="M9 17h6"/>',
    pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    cap: '<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5V16c2.8 2.3 8.2 2.3 11 0v-4.5M21.5 9.5v5"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    compass: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    back: '<path d="M15 18l-6-6 6-6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    file: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
    more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    alert: '<path d="M12 4l9 15.5H3z"/><path d="M12 10v4M12 17v.01"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    keys: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8"/>',
    // The six tabs (version 1.6, task J): a person, the cap, a speech bubble, a card, a page and the passport; and Upload.
    person: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
    chat: '<path d="M5 5h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 16h-8l-4.5 3.5V16H5a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 5 5z"/>',
    card: '<rect x="3" y="6" width="18" height="12.5" rx="2.5"/><path d="M3 10.5h18M7 15h3"/>',
    doc: '<path d="M7 3.5h7l4.5 4.5v11.5a1.5 1.5 0 0 1-1.5 1.5H7a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13.5 3.5v5h5M8.5 13h7M8.5 16.5h5"/>',
    upload: '<path d="M12 15.5v-11M7.5 9L12 4.5 16.5 9M5 15.5v3A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-3"/>',
    download: '<path d="M12 4.5v11M7.5 11l4.5 4.5 4.5-4.5M5 15.5v3A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-3"/>',
  };
  // ---- small moments of feedback (the owner, 20 Nov 2026: every action answers) ----
  const calm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // A gentle shake for a mistake, so the eye finds the message.
  const shake = (node) => { if (!node || calm() || !node.animate) return; node.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(2px)' }, { transform: 'translateX(0)' }], { duration: 380, easing: 'ease-out' }); };
  // A button that says what it is doing: "Saving..." while it works, then a tick and "Saved" for a moment.
  async function morph(btn, work, { busy = 'Saving…', done = 'Saved' } = {}) {
    const was = [...btn.childNodes];
    btn.disabled = true; btn.classList.add('is-busy');
    btn.replaceChildren(el('span', 'sc-spin'), busy);
    try {
      // "Saving..." stays long enough to be read, and the tick long enough to be seen.
      const [out] = await Promise.all([work(), new Promise((r) => setTimeout(r, calm() ? 0 : 320))]);
      btn.classList.remove('is-busy'); btn.classList.add('is-done');
      btn.replaceChildren(icon('check', 'sc-btn-ico sc-tick'), done);
      await new Promise((r) => setTimeout(r, calm() ? 0 : 1000));
      return out;
    } catch (e) {
      btn.classList.remove('is-busy'); btn.disabled = false; btn.replaceChildren(...was); shake(btn);
      throw e;
    }
  }
  // The light that follows the mouse is the shared motion kit's (motion.js), on the tiles, contact buttons and Timeline bubbles too.
  let openChecks = false; // Details to check is folded behind its count on the Next step line until it is pressed
  let firstDraw = true; // the first drawing: a link to #options goes straight to Applications (on the Application tab)
  const icon = (name, cls) => { const sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sv.setAttribute('viewBox', '0 0 24 24'); sv.setAttribute('aria-hidden', 'true'); if (cls) sv.setAttribute('class', cls); sv.innerHTML = ICONS[name] || ''; return sv; };

  // ---- the top of the card (the Simple card, the owner, 6 Dec 2026): "All Students" and Close, then who the student is (the
  // round initials, the name with the stage, one quiet line: intake, phone, email, where the student came from), Call, WhatsApp, Email
  // and Assign a task. The way through the stages is shown by the six tabs under it (tabStrip), not by a second line of steps.
  const closeCard = () => { if (embedded) parent.postMessage({ niecCard: 'close' }, location.origin); else location.href = '/students'; };
  function hero() {
    const s = data.student;
    const c = el('section', 'nc-hero');
    const bar = el('div', 'nc-topbar');
    const back = h('a', { class: 'nc-back', href: '/students' });
    // Opened over another page (Today, Universities, a branch's Dashboard ...), Back closes the card onto that page, so it names it
    // (the deep review of 7 Dec 2026: over Today it said "All Students" and went back to Today).
    let backTo = 'All Students';
    if (embedded) {
      try {
        const path = String(parent.location.pathname || '').replace(/\/+$/, '');
        const PAGES = [['/today', 'Today'], ['/students', 'All Students'], ['/universities', 'Universities'], ['/my-dashboard', 'Dashboard'], ['/dashboard', 'Dashboard'], ['/bookings', 'Bookings'], ['/interview-guidelines', 'Interview guidelines']];
        const hit = PAGES.find(([p2]) => path === p2 || path.endsWith(p2));
        if (hit) backTo = hit[1];
      } catch (e) { /* another origin: the usual words */ }
    }
    back.append(icon('back'), backTo);
    if (embedded) back.addEventListener('click', (e) => { e.preventDefault(); closeCard(); });
    const x = h('button', { class: 'nc-close', type: 'button', 'aria-label': 'Close the card', title: 'Close' });
    x.append(icon('close'));
    x.addEventListener('click', closeCard);
    bar.append(back, x);
    const head = el('div', 'nc-head');
    const left = el('div', 'nc-who');
    const av = el('div', 'nc-avatar', initials(s.name));
    av.setAttribute('aria-hidden', 'true');
    const words = el('div', 'nc-who-words');
    const titleRow = el('div', 'nc-titlerow');
    const kind = window.Portal.stageKind(s.stage);
    titleRow.append(el('h1', 'nc-name', s.name), el('span', `nc-pill is-${kind}`, s.stage || 'No stage'));
    const meta = el('div', 'nc-meta');
    if (s.intake) meta.append(el('span', '', s.intake));
    if (s.phone) meta.append(el('span', '', s.phone));
    if (s.email) meta.append(el('span', '', s.email));
    const from = sourceRows();
    const fromWords = [from[0] && from[0].value, from[1] && from[1].value].filter(Boolean).join(', ');
    if (fromWords) meta.append(el('span', 'nc-meta-from', `From ${fromWords}`));
    words.append(titleRow, meta);
    left.append(av, words);
    const act = el('div', 'nc-actions');
    const reach = contactBar();
    if (reach) act.append(reach);
    if (data.can.assign) { const b = h('button', { class: 'nc-btn is-primary', type: 'button', onclick: assignTask }); b.append(icon('plus'), 'Assign a task'); act.append(b); }
    // The card's header is the same for every team: Call, WhatsApp, Email and Assign a task, by each account's rights (the owner, 8 Dec
    // 2026, CLAUDE.md answer 66). The Application Team and the Mock Team move a student to Withdrawn by choosing Withdrawn in All Students'
    // Application Status, which asks the reason and checks before saving (Portal.withdrawDialog, POST /api/students/:id/withdraw); the
    // card's own "Move to Withdrawn" button of 7 Dec 2026 is gone.
    head.append(left, act);
    c.append(bar, head);
    return c;
  }

  // A panel with its title bar (the owner, 21 Nov 2026: solid panels and tables, as Route2Uni).
  // The Simple card (6 Dec 2026): a section is a heading (16px) with its actions as green words on the right, no frame.
  function box(title, cls, extra) {
    const sec = el('section', `nc-sec ${cls || ''}`.trim());
    const head = el('div', 'nc-sec-head');
    const t = el('h2', '', title);
    head.append(t);
    if (extra) head.append(el('span', 'nc-sec-sub', extra));
    sec.append(head);
    return { sec, head };
  }
  // The actions of a section's heading, side by side on the right.
  const headActs = (head) => { let a = head.querySelector('.nc-sec-acts'); if (!a) { a = el('div', 'nc-sec-acts'); head.append(a); } return a; };

  // What is not added yet, as small chips under the facts (G1, the owner, 24 Nov 2026): each chip opens the same Edit window, so the
  // card is not a long list of "Not added". What is missing and needed stays a row, in orange.
  function emptyChips(labels, onEdit, plain = []) {
    if (!labels.length) return null;
    const wrap = el('div', 'lg-empty');
    wrap.append(el('span', 'lg-empty-k', 'Not added yet'));
    const chips = el('div', 'lg-empty-chips');
    labels.forEach((l) => { if (onEdit && !plain.includes(l)) chips.append(h('button', { class: 'lg-chip', type: 'button', onclick: onEdit }, l)); else chips.append(el('span', 'lg-chip is-plain', l)); });
    wrap.append(chips);
    return wrap;
  }

  // The Student source rows of the Profile table ({ label, value }): the source, then where exactly (or the platform). An empty one is
  // marked "Missing" and counted in the Profile tab's badge (the full check of version 1.6, finding 8: the badge and the marks agree).
  function sourceRows() {
    if (data.can.agent) return []; // an agent's students are its own: the Student Source is NIEC's (answer 76.2), never sent to it
    const p = profile();
    const s = data.student;
    const g = F.sourceGroup(s.source);
    const plain = (v) => String(v || '').replace(/^(Marketing|Event)\s*:\s*/i, '').replace(/,\s*\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{4}$/, '').trim();
    const out = [{ label: 'Student source', value: g === 'Branch' ? s.source : g }];
    if (g === 'Social Media' && (p.sourcePlatform || p.sourceWay)) out.push({ label: 'Platform', value: p.sourcePlatform });
    else if (g === 'Agent' && !plain(p.sourceDetail) && s.agent) out.push({ label: F.SOURCE_DETAIL_LABEL[g], value: s.agent, hint: 'From the Receiving Partner' }); // round 3: the agent the portal itself reads (shown, never written)
    else if (g && g !== 'Branch') out.push({ label: F.SOURCE_DETAIL_LABEL[g] || 'Where exactly', value: g === 'Events' && data.event ? plain(data.event.name) : plain(p.sourceDetail) });
    return out;
  }

  // ---- the Profile tab: the profile as a table (two to a line) with one Edit profile, and the student source ----
  function profileBox() {
    const { sec, head } = box('Profile', 'lg-profile');
    if (can()) headActs(head).append(h('button', { class: 'nc-link', type: 'button', 'aria-label': 'Edit profile', onclick: editProfile }, 'Edit'));
    const dl = el('dl', 'nc-rows');
    const row = (label, fill) => { const r = el('div', 'nc-row'); const dd = el('dd', 'nc-v'); fill(dd); r.append(el('dt', 'nc-k', label), dd); dl.append(r); };
    // An agent changes no profile detail (answer 84): one it cannot fill in itself is not a red "Missing" but "Not given yet", grey, and
    // the foot says how to send it (round 2 of the agent portal).
    const none = (dd, missing) => {
      // An optional detail (Gender) reads "Not given yet" for an agent too (the agent journey, round 12: "Not added" beside it), with
      // "(optional)" (round 16): the tab counts only the details NIEC needs ("2 details to send"), so three grey lines never meet a 2.
      if (data.can.agent) { dd.classList.add('is-none', 'is-ask'); dd.textContent = missing ? 'Not given yet' : 'Not given yet (optional)'; return; }
      dd.classList.add(missing ? 'is-missing' : 'is-none'); dd.textContent = missing ? 'Missing' : 'Not added';
    };
    // In the order of the approved design: Date of birth, Nationality, Gender, Passport number, Address, WhatsApp (the email is in the
    // line under the name, so it is a row here only when it is missing).
    const ORDER = ['dob', 'nationality', 'gender', 'passportNo', 'address', 'CONTACT NUMBER', 'EMAIL'];
    FIELDS.slice().sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key)).forEach((f) => {
      const v = f.get();
      if (f.key === 'EMAIL' && v) return;
      row(f.label, (dd) => {
        if (!v) { none(dd, !f.optional); return; }
        const shown = f.show ? f.show(v) : v;
        if (f.link || f.wa) {
          const wa = f.wa ? F.whatsappNumber(v) : '';
          const a = el('a', '', shown); a.href = f.link ? f.link(v) : wa ? 'https://wa.me/' + wa : '#';
          if (f.wa && wa) a.addEventListener('click', (e) => { e.preventDefault(); window.Portal.whatsapp(wa, data.student.name, '', id); });
          dd.append(a);
        } else dd.textContent = shown;
      });
    });
    // The Student source, as rows of the Profile (the owner, 22 Nov 2026: not a card of its own); changed in Edit profile.
    sourceRows().forEach((r) => row(r.label, (dd) => { if (r.value) { dd.textContent = r.value; if (r.hint) { dd.title = r.hint; dd.append(el('span', 'nc-hint', ` (${r.hint.toLowerCase()})`)); } } else none(dd, true); }));
    const p = profile();
    if (p.inquiryDate) row('First inquiry', (dd) => { dd.textContent = `${day(p.inquiryDate)}${p.inquiryTime ? ` at ${p.inquiryTime}` : ''}`; });
    sec.append(dl);
    if (data.can.agent && missingOn('profile')) sec.append(el('p', 'nc-foot sc-agent-ask', 'NIEC fills in the profile. Send a detail that is not given yet with Assign a task, or tell your account manager.'));
    if (p.savedAt) sec.append(el('div', 'nc-foot', `Last saved ${savedWhen(p.savedAt)} by ${p.savedBy || 'someone'}`));
    return sec;
  }

  // ---- Application details and Mock interviews (the owner, 22 Nov 2026): every detail of the application on the card ----
  // University, course and University partner come by themselves from the Priority application; the rest is changed with Edit, in
  // one window. Every save is written in the student's notes and can be undone for 5 seconds. The Application Team changes these
  // here, never on the sheet. Mock interviews are changed by the Mock Team (and Admin); the Application Team only looks.
  const rowOf = () => data.student.row || {};
  const mayEdit = (col) => (data.can.cols || []).includes(col) || Boolean(data.can.deferDates && F.DEFER_COLUMNS.includes(col)); // answer 84: the Defer Offer days
  const APP_EDIT = ['RECEIVING PARTNER', 'LANGUAGE TEST DATE', 'STUDENT ID', 'NOC', 'NOC NUMBER', 'MEDICAL REPORT'];
  // ---- University, Course and University partner on the card (the owner, 9 Dec 2026, CLAUDE.md answer 68) ----
  // Every team that works on the student changes them in Application details (the Mock Team and the Follow-up Team too, on their own
  // students: the server's can.cols). Only Admin, the Manager and the Application Team see the University partner (the server sends them
  // the names marked "Not a partner", notPartners) and only they change it (answer 70 as clarified, 9 Dec 2026); the other teams have no
  // partner box at all.
  const UNI_EDIT = ['UNIVERSITY NAME', 'COURSE NAME', 'UNIVERSITY PARTNER'];
  const seesPartnerHere = () => Array.isArray(data && data.notPartners);
  const PARTNER_THREE = 'Only Admin, the Manager and the Application Team change the University Partner.'; // answer 70
  // The partners that represent a university (answer 70 as clarified: "if three university partners represent the same university, we
  // could choose any"): Apply through's partner first (Admin's choice there), the others that list the place, the B2B partner its Partner
  // University goes through, and the university itself for a direct route. Asked of /api/application-partners once a minute for each name,
  // only by the accounts that change the partner (the server answers nothing to the others).
  const repAsked = new Map();
  function representsOf(uni) {
    const k = String(uni || '').trim();
    if (!k) return Promise.resolve({ represents: [], preferred: '' });
    const hit = repAsked.get(k.toLowerCase());
    if (hit && Date.now() - hit.at < 60000) return hit.answer;
    const answer = api('/api/application-partners?u=' + encodeURIComponent(k))
      .then((r) => { const x = (r && r.universities && r.universities[k]) || {}; return { represents: x.represents || [], preferred: x.preferred || '' }; })
      .catch(() => ({ represents: [], preferred: '' }));
    repAsked.set(k.toLowerCase(), { at: Date.now(), answer });
    return answer;
  }
  // The line under a partner box: the university's own partners come first; Apply through sets the one each university goes through.
  const partnerHint = () => {
    // Apply through (which partner each university normally goes through) is changed by Admin and the Manager only (the owner, 10 Dec
    // 2026); the Application Team changes one student's partner here, e.g. when a partner's portal is down.
    const role = ((data && data.me) || {}).role;
    if (role !== 'admin' && role !== 'manager') return el('p', 'lg-form-hint', 'The partners that represent this university come first; any other partner can be chosen for this student.');
    const p = el('p', 'lg-form-hint', 'The partners that represent this university come first; any other partner can be chosen. Each university\'s own partner is set on ');
    p.append(h('a', { href: '/apply-through', target: '_top' }, 'Apply through'), document.createTextNode('.'));
    return p;
  };
  const NOT_PARTNER_WORDS = 'Not a partner. Choose the right University Partner.';
  const npKey = (v) => String(F.plainPartner ? F.plainPartner(v) : v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const isNotPartner = (v) => seesPartnerHere() && Boolean(npKey(v)) && data.notPartners.some((n) => npKey(n) === npKey(v));
  // The partner's name with the small amber sign when it is a name marked "Not a partner" on B2B partners (answer 68).
  const partnerShown = (v, words) => {
    if (!isNotPartner(v)) return words === undefined ? v : words;
    const wrap = el('span', 'np-wrap');
    const flag = el('span', 'np-flag', '\u26a0');
    flag.title = NOT_PARTNER_WORDS; flag.setAttribute('aria-label', NOT_PARTNER_WORDS); flag.setAttribute('role', 'img'); flag.tabIndex = 0;
    wrap.append(words === undefined ? v : words, ' ', flag);
    return wrap;
  };
  const isoDay = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '').trim()) ? String(v).trim() : '');
  const languageShown = (v) => { const t = String(v || '').trim(); if (!t) return ''; const d = isoDay(t); return d ? `Test date, ${day(d)}` : t; };
  // The receiving partner follows the student source (the owner, 25 Nov 2026): Social Media, Visitor, Reference, Language Classes and Events are Head Office;
  // an Agent student is received by that agent; a branch student by that branch.
  const expectedPartner = (source, agent) => {
    const g = F.sourceGroup(source);
    if (!g) return '';
    if (g === 'Branch') return String(source || '').trim();
    if (g === 'Agent') return String(agent || '').trim();
    return 'Head Office';
  };
  const sourceInWords = (source, agent) => {
    const g = F.sourceGroup(source);
    return g === 'Agent' ? 'an agent' + (agent ? ' (' + agent + ')' : '') : g === 'Branch' ? 'the ' + String(source).trim() : g ? g + ', a Head Office student' : 'no source';
  };
  const isAdminUser = () => ['admin', 'manager'].includes(((data && data.me) || {}).role); // Admin's rights: Admin and the Manager (version 1.6)
  // Answer 70 (the owner, 9 Dec 2026): a student's source is not moved from one branch to another branch (Palpa Branch to Chitwan Branch)
  // by anyone but Admin (not the Manager); the server refuses it too (Teams.branchMoveRefusal). Into or out of a branch is as answer 64.
  function branchMoveRefusal(from, to) {
    const a = String(from || '').trim(); const b = String(to || '').trim();
    if (!F.isBranchValue(a) || !F.isBranchValue(b) || a.toLowerCase() === b.toLowerCase() || ((data && data.me) || {}).role === 'admin') return '';
    return `This student is ${a}'s. A student is not moved from one branch to another branch (${a} to ${b}): only Admin does that, for a real mistake. Ask Admin.`;
  }
  // "Change the source?" (the owner, 8 Dec 2026, CLAUDE.md answer 64): asked before a source that is already there is changed to another,
  // in the look of every other question, Cancel first. Resolves true when nothing needs asking. `before`, `after`: { source, detail,
  // platform } as the picker reads them. A change into or out of a branch says whose list the student then shows in.
  function askSourceChange(before, after, stored) {
    const mine = ((data && data.me) || {}).branches || [];
    // The open tasks given to each branch on this student (its label is the branch's source value, "Chitwan Branch").
    const openTasks = {};
    ((data && data.card && data.card.tasks) || []).filter((t) => !t.done).forEach((t) => {
      const team = ((data && data.taskTeams) || []).find((x) => x.id === t.team && x.branch);
      if (team) openTasks[team.label] = (openTasks[team.label] || 0) + 1;
    });
    const c = F.sourceChange(before, after, mine, openTasks);
    if (!c) return Promise.resolve(true);
    // In the words the student's Notes and history will use: the source as it is kept now (an older Social Media student's own words).
    if (stored && F.sourceWords(stored)) c.from = F.sourceWords(stored);
    const words = el('span', 'sc-source-ask');
    words.append("This student's source is now ", h('strong', {}, c.from), '. You are changing it to ', h('strong', {}, c.to), '. ',
      c.to === 'no source' ? 'Are you sure the source should be left empty?' : `Are you sure the student really came from ${c.to}?`);
    if (c.branch) { const more = el('span', 'sc-source-branch', c.branch); more.style.display = 'block'; more.style.marginTop = '10px'; words.append(more); }
    if (c.tasks) { const more = el('span', 'sc-source-tasks', c.tasks); more.style.display = 'block'; more.style.marginTop = '10px'; words.append(more); }
    return window.NiecUI.confirm(words, { title: 'Change the source?', confirmText: 'Yes, change the source', cancelText: 'Cancel', focusCancel: true });
  }
  // A warning card that stays for ten seconds with a thin timer, then closes by itself (the owner, 25 Nov 2026). While it shows, saving is held.
  function tenSecondWarning(host, text, { seconds = 10, onEnd } = {}) {
    host.querySelectorAll('.lg-warn').forEach((n) => { if (n.stop) n.stop(); });
    const card = el('div', 'lg-warn');
    card.setAttribute('role', 'alert');
    const bar = el('div', 'lg-warn-bar'); bar.style.animationDuration = seconds + 's';
    card.append(el('p', 'lg-warn-text', text), el('div', 'lg-warn-time', ''), bar);
    const timeText = card.querySelector('.lg-warn-time');
    let left = seconds; timeText.textContent = left + ' s';
    const tick = setInterval(() => { left -= 1; timeText.textContent = Math.max(left, 0) + ' s'; if (left <= 0) end(); }, 1000);
    function end() { clearInterval(tick); if (card.isConnected) card.remove(); if (onEnd) onEnd(); }
    card.stop = () => { clearInterval(tick); card.remove(); };
    host.prepend(card);
    return card;
  }
  function detailsList(rows, onEdit) {
    // These come by themselves (University, Course and partner from the Priority application, the medical day from Bookings): a chip, but not an Edit.
    const byThemselves = ['University', 'Course', 'University partner', 'Medical booking date'];
    const dl = el('dl', 'nc-rows');
    // Every detail is listed (the owner, 25 Nov 2026): the ones not filled in say Missing (red on the Simple card).
    rows.forEach(([label, value]) => {
      const r = el('div', 'nc-row');
      const dd = el('dd', 'nc-v');
      if (value instanceof Node) dd.append(value);
      else if (!value && data.can.agent) { dd.classList.add('is-none'); dd.textContent = 'Not yet'; } // NIEC's to fill in (round 2): never a red Missing for an agent
      else if (!value) { dd.classList.add('is-missing'); dd.textContent = 'Missing'; }
      else if (notGiven(value)) { dd.classList.add('is-none'); dd.textContent = 'Not provided'; } // answer 80: "NA", "N/A" or "-" kept in the cell
      else dd.textContent = value;
      r.append(el('dt', 'nc-k', label), dd);
      dl.append(r);
    });
    return dl;
  }
  function applicationDetails() {
    const r = rowOf();
    const { sec, head } = box('Application details', 'lg-appdetails');
    const edits = (tabEdit('application') && APP_EDIT.some(mayEdit)) || UNI_EDIT.some(mayEdit);
    if (edits) { head.append(h('button', { class: 'nc-link', type: 'button', onclick: editApplicationDetails }, 'Edit')); warmPartnerChoices(); }
    const med = (data.card.medical && data.card.medical.date) || '';
    const up = String(r['UNIVERSITY PARTNER'] || '').trim();
    sec.append(detailsList([
      ['University', r['UNIVERSITY NAME']], ['Course', r['COURSE NAME']], ...(seesPartnerHere() ? [['University partner', up ? partnerShown(up) : '']] : []),
      ...(data.can.agent ? [] : [['Receiving partner', r['RECEIVING PARTNER']]]), ['Language test', languageShown(r['LANGUAGE TEST DATE'])], ['Student ID', r['STUDENT ID']],
      ['NOC', r.NOC], ['NOC number', r['NOC NUMBER']], ['Medical report', r['MEDICAL REPORT']], ['Medical booking date', med ? day(med) : ''],
    ], edits ? editApplicationDetails : null));
    if (data.can.agent) sec.append(el('p', 'nc-foot sc-agent-ask', 'NIEC fills these in as the application goes on. Anything to add? Send it with Assign a task.'));
    return sec;
  }
  // Speed (6 Dec 2026): the list of partners that Add application and the application's Edit offer is asked for once the card shows
  // either button, not when it is pressed (the window waited 0.3 to 2.3 s for it). The answer is used for a minute after it was
  // asked; a window opened later asks the server again, as before. An answer that failed is asked again at the next press.
  let partnerChoicesAsked = null; // { at, answer }
  function partnerChoices() {
    if (!partnerChoicesAsked || Date.now() - partnerChoicesAsked.at > 60000) {
      const answer = api('/api/partner-choices');
      partnerChoicesAsked = { at: Date.now(), answer };
      answer.catch(() => { if (partnerChoicesAsked && partnerChoicesAsked.answer === answer) partnerChoicesAsked = null; });
    }
    return partnerChoicesAsked.answer;
  }
  function warmPartnerChoices() { if (!partnerChoicesAsked) setTimeout(() => { partnerChoices().catch(() => { /* asked again when the window opens */ }); }, 0); }
  async function editApplicationDetails() {
    const r = rowOf();
    let choices = { offices: [], agents: [] };
    try { choices = await partnerChoices(); } catch (e) { /* the list stays short: the current value is still offered */ }
    const lang = String(r['LANGUAGE TEST DATE'] || '').trim();
    const before = {
      'UNIVERSITY NAME': String(r['UNIVERSITY NAME'] || '').trim(), 'COURSE NAME': String(r['COURSE NAME'] || '').trim(),
      // Write-only for a team that does not see it (answer 68): its box starts empty and is sent only when something is written in it.
      'UNIVERSITY PARTNER': seesPartnerHere() ? String(r['UNIVERSITY PARTNER'] || '').trim() : '',
      'RECEIVING PARTNER': String(r['RECEIVING PARTNER'] || '').trim(), 'LANGUAGE TEST DATE': lang, 'STUDENT ID': String(r['STUDENT ID'] || '').trim(),
      NOC: String(r.NOC || '').trim(), 'NOC NUMBER': String(r['NOC NUMBER'] || '').trim(), 'MEDICAL REPORT': String(r['MEDICAL REPORT'] || '').trim(),
      'MEDICAL BOOKING DATE': (data.card.medical && data.card.medical.date) || '',
    };
    const LABEL = { 'UNIVERSITY NAME': 'University', 'COURSE NAME': 'Course', 'UNIVERSITY PARTNER': 'University partner', 'RECEIVING PARTNER': 'Receiving partner', 'LANGUAGE TEST DATE': 'Language test', 'STUDENT ID': 'Student ID', NOC: 'NOC', 'NOC NUMBER': 'NOC number', 'MEDICAL REPORT': 'Medical report', 'MEDICAL BOOKING DATE': 'Medical booking date' };
    dialog('Application details', (body, close) => {
      const form = el('form', 'lg-form');
      form.noValidate = true;
      const field = (key, label, input, wide) => {
        const w = el('div', `lg-form-field${wide ? ' is-wide' : ''}`);
        input.id = 'ad-' + key.replace(/\W+/g, '-').toLowerCase(); input.classList.add('lg-input');
        if (!mayEdit(key === 'MEDICAL BOOKING DATE' ? 'MEDICAL REPORT' : key.trim())) input.disabled = true;
        const l = el('label', 'lg-form-label', label); l.htmlFor = input.id;
        w.append(l, input); form.append(w);
        // A team that changes only University, Course and University partner here (the Mock Team, the Follow-up Team: answer 68) sees
        // only those three, not a window of boxes it cannot change.
        if (input.disabled && !APP_EDIT.some(mayEdit)) w.hidden = true;
        return w;
      };
      const pick = (v, list) => { const sel = document.createElement('select'); const all = [...new Set([...(v && !list.includes(v) ? [v] : []), ...list])]; [['', 'Choose'], ...all.map((c) => [c, c])].forEach(([c, t]) => { const o = document.createElement('option'); o.value = c; o.textContent = t; sel.append(o); }); sel.value = v || ''; return sel; };
      // University, Course and University partner first (answer 68), as the details list shows them.
      const uniIn = h('input', { type: 'text', value: before['UNIVERSITY NAME'], maxlength: '160', autocomplete: 'off' });
      field('UNIVERSITY NAME', 'University', uniIn, true);
      const courseIn = h('input', { type: 'text', value: before['COURSE NAME'], maxlength: '240', autocomplete: 'off' });
      field('COURSE NAME', 'Course', courseIn, true);
      const partnerIn = h('input', { type: 'text', value: before['UNIVERSITY PARTNER'], maxlength: '120', autocomplete: 'off' });
      const partnerBox = field('UNIVERSITY PARTNER', 'University partner', partnerIn, true);
      // Answer 70 (as clarified, 9 Dec 2026): Admin, the Manager and the Application Team change the University Partner here, from the
      // partners that represent the University written above (first) or any other partner; the teams that do not see it have no partner
      // box at all. One who sees it but may not change this student reads it greyed.
      if (!seesPartnerHere()) partnerBox.hidden = true;
      else if (!mayEdit('UNIVERSITY PARTNER')) { partnerBox.hidden = false; partnerBox.append(el('p', 'lg-form-hint', PARTNER_THREE)); }
      else { pickPartner(partnerIn, partnerBox, choices, { typed: true, uniOf: () => uniIn.value }); partnerBox.append(partnerHint()); }
      if (seesPartnerHere() && isNotPartner(before['UNIVERSITY PARTNER'])) {
        // The amber sign beside the box's name, its words only when pointed at (answer 68: no other words).
        const l = partnerBox.querySelector('label'); if (l) l.append(partnerShown(before['UNIVERSITY PARTNER'], ''));
      }
      const recv = pick(before['RECEIVING PARTNER'], [...(choices.offices || []), ...(choices.agents || []).filter((n) => !(choices.offices || []).includes(n))]);
      field('RECEIVING PARTNER', 'Receiving partner', recv);
      // The partner the student source points to is chosen by itself when nothing is chosen yet; a different choice by someone who is not Admin is held back with a ten-second warning.
      const rowNow = rowOf(); const srcNow = String(rowNow['STUDENT SOURCE'] || (data.student && data.student.source) || '').trim();
      const agentNow = String((profile && profile().sourceDetail) || '').trim();
      const expected = expectedPartner(srcNow, agentNow);
      if (!before['RECEIVING PARTNER'] && expected) { if (![...recv.options].some((o) => o.value === expected)) recv.append(new Option(expected, expected)); recv.value = expected; }
      let lastGood = recv.value;
      const wrongPartner = () => Boolean(expected && recv.value && recv.value !== expected && recv.value !== before['RECEIVING PARTNER']);
      const warnWords = () => 'The student source says this student came from ' + sourceInWords(srcNow, agentNow) + ', so the receiving partner should be ' + expected + ', but ' + recv.value + ' is chosen. Are you sure? Please ask your Head of Recruitment or your team head to confirm the receiving partner.';
      recv.addEventListener('change', () => {
        if (!wrongPartner()) { lastGood = recv.value; return; }
        if (isAdminUser()) { say(warnWords(), false); return; }
        const wrong = recv.value; ok.disabled = true;
        tenSecondWarning(form, warnWords(), { onEnd: () => { if (recv.value === wrong) recv.value = lastGood || expected; ok.disabled = false; showChanges(); } });
      });
      const kindNow = isoDay(lang) || lang === 'Test Date' ? 'Test Date' : lang;
      const kind = pick(kindNow, ['Test Date', 'Waiver', 'University Internal Test']);
      field('LANGUAGE TEST DATE', 'Language test', kind);
      const testDay = h('input', { type: 'date', value: isoDay(lang) });
      const testBox = field('LANGUAGE TEST DATE ', 'Test date', testDay);
      const showDay = () => { testBox.hidden = kind.value !== 'Test Date' || !APP_EDIT.some(mayEdit); };
      kind.addEventListener('change', showDay); showDay();
      const sid = h('input', { type: 'text', value: before['STUDENT ID'], maxlength: '60' });
      field('STUDENT ID', 'Student ID', sid);
      const noc = pick(before.NOC, ['Pending', 'Received']);
      field('NOC', 'NOC', noc);
      const nocNo = h('input', { type: 'text', value: before['NOC NUMBER'], maxlength: '60' });
      field('NOC NUMBER', 'NOC number', nocNo);
      const medR = pick(before['MEDICAL REPORT'], ['Pending', 'Booked', 'Received']);
      field('MEDICAL REPORT', 'Medical report', medR);
      const medD = h('input', { type: 'date', value: before['MEDICAL BOOKING DATE'] });
      field('MEDICAL BOOKING DATE', 'Medical booking date', medD);
      const now = () => ({
        'UNIVERSITY NAME': uniIn.value.trim(), 'COURSE NAME': courseIn.value.trim(), 'UNIVERSITY PARTNER': partnerIn.value.trim(),
        'RECEIVING PARTNER': recv.value, 'LANGUAGE TEST DATE': kind.value === 'Test Date' ? (testDay.value || 'Test Date') : kind.value,
        'STUDENT ID': sid.value.trim(), NOC: noc.value, 'NOC NUMBER': nocNo.value.trim(), 'MEDICAL REPORT': medR.value, 'MEDICAL BOOKING DATE': medD.value,
      });
      const changed = () => { const v = now(); return Object.keys(v).filter((k) => v[k] !== before[k]); };
      const note = el('p', 'lg-form-note');
      const showChanges = () => { const c = changed(); note.textContent = c.length ? `Will change: ${c.map((k) => LABEL[k]).join(', ')}.` : 'Nothing changed yet.'; };
      form.addEventListener('input', showChanges); form.addEventListener('change', showChanges); showChanges();
      form.append(note);
      const foot = el('div', 'p-dialog-foot');
      const ok = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Save changes');
      foot.append(h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), ok);
      form.append(foot);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const v = now(); const c = changed();
        if (!c.length) { close(); return; }
        if (wrongPartner() && !isAdminUser()) { const wrong = recv.value; ok.disabled = true; tenSecondWarning(form, warnWords(), { onEnd: () => { if (recv.value === wrong) recv.value = lastGood || expected; ok.disabled = false; showChanges(); } }); return; }
        ok.disabled = true; ok.textContent = 'Saving...';
        try {
          const was = { sheet: {} }; const now2 = { sheet: {} };
          c.forEach((k) => { was.sheet[k] = before[k]; now2.sheet[k] = v[k]; });
          tookOver(was, await api(`/api/cards/${id}/sheet`, { fields: now2.sheet, seen: was.sheet }));
          data = await api('/api/cards/' + encodeURIComponent(id));
          close(); render(); savedWithUndo('Application details saved', was, now2);
        } catch (err) { ok.disabled = false; ok.textContent = 'Save changes'; say(err.message, true); }
      });
      body.append(form);
      setTimeout(() => { const f = form.querySelector('select:not([disabled]), input:not([disabled])'); if (f) f.focus(); }, 0);
    }, { wide: true });
  }
  // ---- Answer 84: the deferral of a student who kept its application (the owner, 10 Dec 2026) ----
  // The two days of the new offer, asked in red until saved (never filled in by itself: decision 2 and the rule of 16 Nov 2026), changed
  // with Check before saving by whoever changes the Application tab's days. The first offer's days stay as they are, as history.
  const editDeferral = () => checkedEdit('Deferred offer', F.DEFER_COLUMNS.map((c) => ({ col: c, label: F.DEFER_LABELS[c], kind: 'date' })),
    { savedText: 'Deferred offer saved', url: `/api/cards/${encodeURIComponent(id)}/deferral`, undo: false, help: 'The days the deferred offer was asked for and received: the received day is not before the requested day, and neither is after today. The first offer\'s days stay as they are.' });
  function deferralBox() {
    const { sec, head } = box('Deferred offer', 'lg-deferral');
    if (data.can.deferDates) head.append(h('button', { class: 'nc-link', type: 'button', onclick: editDeferral }, 'Edit'));
    const d = data.deferral;
    const r = rowOf();
    sec.append(detailsList([
      ['Deferred from', d.from], ['Deferred to', d.to], ['Deferred on', d.on ? day(d.on) : 'Not recorded'],
      ['Defer offer requested', r[F.DEFER_REQUESTED] ? day(r[F.DEFER_REQUESTED]) : ''],
      ['Defer offer received', r[F.DEFER_RECEIVED] ? day(r[F.DEFER_RECEIVED]) : ''],
    ]));
    return sec;
  }
  function mockInterviews() {
    const r = rowOf();
    const { sec, head } = box('Mock interviews', 'lg-mocks');
    if (tabEdit('mock') && mayEdit('MOCK SCHEDULE 1')) head.append(h('button', { class: 'nc-link', type: 'button', onclick: editMockInterviews }, 'Edit'));
    // As the system works (the owner, 24 Nov 2026), in the words of Today for the Mock Team: each mock says whether it is Done, held with
    // no feedback written yet, Booked for a day to come, Not booked (the next one, at Mock Stage) or Not yet; the feedback is plain text,
    // and the Pre-CAS result is Passed, Fail or No result yet. Only the display changes: what is edited and saved is the same.
    const todayIso = (data && data.today) || today();
    const inMock = String((data.student && data.student.stage) || '') === 'Mock Stage';
    // The booking of each mock (its time, who takes it, the answer after it) comes from Bookings, read only.
    const allInfo = Array.isArray(data.mockInfo) ? data.mockInfo : [];
    // An agent (answer 87.1): its student's bookings come with their state; a cancelled or moved one is never taken for a mock's line.
    const asAgent = Boolean(data.can && data.can.agent);
    const gone = (x) => ['cancelled-team', 'cancelled-student', 'moved'].includes(x.state);
    const info = allInfo.filter((x) => !gone(x));
    const rows = [1, 2, 3, 4].map((n) => {
      const d0 = isoDay(r[`MOCK SCHEDULE ${n}`]);
      const b = info.find((x) => x.mock === n) || (d0 ? info.find((x) => x.day === d0 && !x.mock) : null) || null;
      return { n, d: d0 || (b && isoDay(b.day)) || '', raw: String(r[`MOCK SCHEDULE ${n}`] || '').trim(), fb: String(r[`FEEDBACK ${n}`] || '').trim(), b };
    });
    const nextOpen = rows.find((m) => !m.d && !m.raw && !m.fb);
    // An agent is never sent the feedback, so its count is of the mocks its lines call Held (round 16: "0 of 4 done" stood over "Mock 1,
    // Held"), the same rule as the chip below.
    const heldForAgent = (m) => Boolean(m.fb) || (m.d && m.d <= todayIso && (m.b && m.b.state) !== 'missed' && ((m.b && m.b.state) === 'held' || m.raw));
    const done = rows.filter((m) => (asAgent ? heldForAgent(m) : m.fb)).length;
    const title = head.querySelector('h2');
    const extraDone = ((data.card && data.card.extraMocks) || []).length;
    head.insertBefore(el('span', 'nc-sec-sub', extraDone ? `${done + extraDone} done` : `${done} of 4 done`), head.querySelector('.nc-link'));
    // Version 1.6, task J (the owner, 4 Dec 2026): each mock with its own feedback right under it, Mock 1 and Feedback 1 to Mock 4 and
    // Feedback 4 (then Mock 5 to 7 when they were held), and the Pre-CAS Interview line with its result. What was shown before (the
    // state, the day and time, who took it, the answer after it) stays on each mock's line.
    // The Simple card: one line per mock, "Mock 1" on the left; on the right what happened ("Done 28 Jun 2026" in green, "Booked ...",
    // "Not yet" in grey) with the feedback written under it, then who took it.
    const list = el('dl', 'nc-rows lg-mock-list'); // a list of terms (dt) and what happened (dd), as the profile's rows (the a11y check of 11 Dec 2026)
    // A booking's time as Today and Bookings write it ("3:30 PM", not "15:30"; night review, 7 Dec 2026).
    const time12 = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim()); if (!m) return String(t || ''); const hh = Number(m[1]); return `${hh % 12 || 12}:${m[2]} ${hh < 12 ? 'AM' : 'PM'}`; };
    const mockLine = (n, chip, when, fb, bits) => {
      const row = el('div', `nc-row lg-mock-item ${chip[1]}`.trim());
      row.append(el('dt', 'nc-k', `Mock ${n}`));
      const body = el('dd', 'nc-v nc-wrap');
      const tone = chip[1] === 'is-done' ? ' is-good' : chip[1] === 'is-late' ? ' is-warn' : !when && chip[0] === 'Not yet' ? ' is-none' : '';
      body.append(el('div', `nc-mock-state${tone}`, [chip[0], when].filter(Boolean).join(' ')));
      if (fb) body.append(el('div', 'nc-mock-fb', fb));
      if (bits.length) body.append(el('div', 'nc-mock-who', bits.join(', ')));
      row.append(body);
      list.append(row);
    };
    rows.forEach((m) => {
      let chip = ['Not yet', ''];
      const ans = m.b && m.b.state;
      if (m.fb) chip = ['Done', 'is-done'];
      // An agent is never sent the feedback (Teams.AGENT_HIDDEN): a mock the Mock Team recorded (its day on the student, or the booking
      // answered as joined) reads Held; one the student did not join says so; a booking whose time has passed waits for the Mock Team.
      else if (asAgent && ans === 'missed') chip = ['Did not join', 'is-late'];
      else if (asAgent && m.d && m.d <= todayIso && (ans === 'held' || m.raw)) chip = ['Held', 'is-done'];
      else if (asAgent && m.d && m.d <= todayIso) chip = ['Booked', 'is-booked'];
      else if (m.d && m.d <= todayIso) chip = ['Held, feedback not written', 'is-late'];
      else if (m.d) chip = ['Booked', 'is-booked'];
      else if (m.raw) chip = ['Day noted', ''];
      else if (inMock && nextOpen && nextOpen.n === m.n) chip = ['Not booked', 'is-late'];
      const bits = [];
      if (m.b && asAgent) {
        // The agent reads with whom and how long, as the booking saved them; never the result or who answered it.
        bits.push(`With ${m.b.by || 'the Mock Team'}${m.b.minutes ? ` (${m.b.minutes} minutes)` : ''}`);
        if (ans === 'booked' && m.d && m.d <= todayIso) bits.push('The Mock Team records it after the mock');
      } else if (m.b) {
        const a = m.b.answer;
        if (a && a.joined === false) bits.push('Did not join');
        else if (a) { if (a.by || m.b.by) bits.push(`Taken by ${a.by || m.b.by}`); if (/^ready/i.test(a.result)) bits.push('Ready for the final interview'); else if (/^again/i.test(a.result)) bits.push('Needs another mock'); }
        else if (m.b.by) bits.push(`With ${m.b.by}`);
      }
      mockLine(m.n, chip, m.d || m.raw ? `${m.d ? day(m.d) : m.raw}${m.b && m.b.time ? `, ${time12(m.b.time)}` : ''}` : '', m.fb, bits);
    });
    // Mock 5, 6 and 7 (the owner, 26 Nov 2026): kept on the card, not on All Students; each shows its day and what was written.
    ((data.card && data.card.extraMocks) || []).forEach((m) => mockLine(m.n, ['Done', 'is-done'], m.day ? day(m.day) : '', m.feedback, m.by ? [`Taken by ${m.by}`] : []));
    // An agent (answer 87.1), read only: a booking not on a mock's line yet, then each booking the Mock Team or the student cancelled, or
    // moved to another time, in its own line, newest first, so the agent knows the mock it booked is no longer on.
    if (asAgent) {
      // A booking not tied to a mock line yet (made before the student reached Mock Stage) is shown as it was saved.
      allInfo.filter((x) => !gone(x) && !rows.some((m) => m.b === x)).forEach((x) => {
        const row = el('div', 'nc-row lg-mock-item is-booked');
        row.append(el('dt', 'nc-k', 'Booking'));
        const body = el('dd', 'nc-v nc-wrap');
        const words = x.state === 'held' ? 'Held' : x.state === 'missed' ? 'Did not join' : 'Booked';
        body.append(el('div', `nc-mock-state${x.state === 'held' ? ' is-good' : x.state === 'missed' ? ' is-warn' : ''}`, `${words} ${x.day ? day(x.day) : ''}${x.time ? `, ${time12(x.time)}` : ''}`));
        body.append(el('div', 'nc-mock-who', `With ${x.by || 'the Mock Team'}${x.minutes ? ` (${x.minutes} minutes)` : ''}`));
        row.append(body);
        list.append(row);
      });
      const STATE = { 'cancelled-team': 'Cancelled by the Mock Team', 'cancelled-student': 'Cancelled by the student', moved: 'Moved to another time' };
      allInfo.filter(gone).forEach((x) => {
        const row = el('div', 'nc-row lg-mock-item is-changed');
        row.append(el('dt', 'nc-k', 'Booking'));
        const body = el('dd', 'nc-v nc-wrap');
        body.append(el('div', 'nc-mock-state is-none', `${STATE[x.state]}: ${x.day ? day(x.day) : ''}${x.time ? `, ${time12(x.time)}` : ''}`));
        body.append(el('div', 'nc-mock-who', `With ${x.by || 'the Mock Team'}${x.changedAt ? `, changed ${day(x.changedAt)}` : ''}`));
        row.append(body);
        list.append(row);
      });
    }
    const pre = String(r['PRE CAS INTERVIEW'] || '').trim();
    const pciFailed = String((data.student && data.student.stage) || '') === 'PCI Failed';
    const preRow = el('div', 'nc-row lg-mock-pre');
    preRow.append(el('dt', 'nc-k', 'Pre-CAS interview'));
    const failed = /^fail/i.test(pre) || pciFailed;
    const preBody = el('dd', `nc-v nc-wrap${/^pass/i.test(pre) ? ' is-good' : failed ? ' is-bad' : pre ? '' : ' is-none'}`);
    preBody.append(el('div', '', /^pass/i.test(pre) ? 'Passed' : pre || (pciFailed ? 'Fail' : 'No result yet')));
    // PCI Failed (version 1.6): the stage says the pre-CAS interview failed; shown here in plain words. Nothing moves by itself.
    if (pciFailed) preBody.append(el('div', 'nc-mock-who', 'The student is at PCI Failed: the pre-CAS interview failed.'));
    preRow.append(preBody);
    list.append(preRow);
    sec.append(list);
    if (!(tabEdit('mock') && mayEdit('MOCK SCHEDULE 1'))) sec.append(el('div', 'nc-foot', 'Written by the Mock Team.'));
    // Round 16: an agent's next step on a student with no mock booked ahead (and one it may still book for: the Booking page leaves out
    // Withdrawn, Visa Rejected and Visa Issued) is Booking, with this student chosen there.
    const stageNow = String((data.student && data.student.stage) || '');
    const bookedAhead = allInfo.some((x) => !gone(x) && x.state !== 'held' && x.state !== 'missed' && (!x.day || isoDay(x.day) >= todayIso));
    if (asAgent && !bookedAhead && !['Withdrawn', 'Visa Rejected', 'Visa Issued'].includes(stageNow) && data.student && data.student.id) {
      const p = el('p', 'nc-foot sc-agent-book');
      p.append('No mock interview booked. ');
      p.append(h('a', { class: 'nc-link', href: `/agent/booking?student=${encodeURIComponent(data.student.id)}`, target: '_top' }, 'Book one with the Mock Team'));
      sec.append(p);
    }
    return sec;
  }
  function editMockInterviews() {
    const r = rowOf();
    const COLS = [1, 2, 3, 4].flatMap((n) => [`MOCK SCHEDULE ${n}`, `FEEDBACK ${n}`]).concat('PRE CAS INTERVIEW');
    const before = Object.fromEntries(COLS.map((c) => [c, c.startsWith('MOCK SCHEDULE') ? isoDay(r[c]) || String(r[c] || '').trim() : String(r[c] || '').trim()]));
    const LABEL = (c) => c === 'PRE CAS INTERVIEW' ? 'Pre-CAS interview' : c.startsWith('MOCK') ? `Mock ${c.slice(-1)} day` : `Mock ${c.slice(-1)} feedback`;
    dialog('Mock interviews', (body, close) => {
      const form = el('form', 'lg-form');
      form.noValidate = true;
      const inputs = {};
      const field = (key, label, input, wide) => {
        const w = el('div', `lg-form-field${wide ? ' is-wide' : ''}`);
        input.id = 'mi-' + key.replace(/\W+/g, '-').toLowerCase(); input.classList.add('lg-input');
        if (!mayEdit(key)) input.disabled = true;
        const l = el('label', 'lg-form-label', label); l.htmlFor = input.id;
        w.append(l, input); form.append(w); inputs[key] = input;
      };
      [1, 2, 3, 4].forEach((n) => {
        form.append(el('div', 'lg-form-group', `Mock ${n}`));
        // A day kept in an older form ("3/12/2026") is shown as it is, so saving another detail never empties it.
        const kept = before[`MOCK SCHEDULE ${n}`];
        field(`MOCK SCHEDULE ${n}`, 'Day', kept && !isoDay(kept) ? h('input', { type: 'text', value: kept, maxlength: '40' }) : h('input', { type: 'date', value: kept }));
        const fb = document.createElement('textarea'); fb.rows = 2; fb.maxLength = 2000; fb.value = before[`FEEDBACK ${n}`];
        field(`FEEDBACK ${n}`, 'Feedback', fb, true);
      });
      form.append(el('div', 'lg-form-group', 'Pre-CAS interview'));
      const pc = document.createElement('select'); [['', 'Not yet'], ['Passed', 'Passed'], ['Fail', 'Fail']].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; pc.append(o); }); pc.value = before['PRE CAS INTERVIEW'];
      field('PRE CAS INTERVIEW', 'Result', pc);
      const now = () => Object.fromEntries(COLS.map((c) => [c, String(inputs[c].value || '').trim()]));
      const changed = () => { const v = now(); return COLS.filter((c) => v[c] !== before[c]); };
      const note = el('p', 'lg-form-note');
      const showChanges = () => { const c = changed(); note.textContent = c.length ? `Will change: ${c.map(LABEL).join(', ')}.` : 'Nothing changed yet.'; };
      form.addEventListener('input', showChanges); form.addEventListener('change', showChanges); showChanges();
      form.append(note);
      const foot = el('div', 'p-dialog-foot');
      const ok = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Save changes');
      foot.append(h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), ok);
      form.append(foot);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const v = now(); const c = changed();
        if (!c.length) { close(); return; }
        ok.disabled = true; ok.textContent = 'Saving...';
        try {
          const was = { sheet: {} }; const now2 = { sheet: {} };
          c.forEach((k) => { was.sheet[k] = before[k]; now2.sheet[k] = v[k]; });
          tookOver(was, await api(`/api/cards/${id}/sheet`, { fields: now2.sheet, seen: was.sheet }));
          data = await api('/api/cards/' + encodeURIComponent(id));
          close(); render(); savedWithUndo('Mock interviews saved', was, now2);
        } catch (err) { ok.disabled = false; ok.textContent = 'Save changes'; say(err.message, true); }
      });
      body.append(form);
    }, { wide: true });
  }

  // ---- the card in six tabs (version 1.6, task J; the owner, 4 Dec 2026, answers 34 to 38) ----
  // Profile, Application, Mock, Payment, CAS and Visa, in that order. Every tab shows the student's header first, then Tasks, then the
  // tab's own card, then the Timeline, and Back / "n of 6" / Next at the foot. Which tabs an account sees, and on which it may change
  // and upload, comes from the server (data.tabs, shared/teams.js cardTabs): the Payment, CAS and Visa tabs only for Admin, the Manager
  // and a branch on its own students. Every card opens on Profile. Nothing here moves a stage or writes a day by itself: every change
  // is typed by the person, shown at "Check before saving" and written only once confirmed (the rule of 16 Nov 2026).
  const ORD = ['1st', '2nd', '3rd', '4th'];
  const INSTALLMENTS = ORD.map((o, i) => ({ n: i + 1, label: `${o} Installment`, date: i === 0 ? 'PAYMENT DATE' : `${o.toUpperCase()} INSTALLMENT DATE`, via: `PAID THROUGH (${o.toUpperCase()} INSTALLMENT)`, amount: `TUITION FEE DEPOSIT(${o} Installment)`, receipt: `payment-receipt-${o}-installment` }));
  const PAID_THROUGH = ['Flywire', 'Convera', 'Direct Bank Transfer'];
  const TAB_LIST = [['profile', 'Profile', 'person'], ['application', 'Application', 'cap'], ['mock', 'Mock', 'chat'], ['payment', 'Payment', 'card'], ['cas', 'CAS', 'doc'], ['visa', 'Visa', 'passport']];
  // The "Now" chip: the tab of the student's stage. Inquiry, Defer, Hold and Withdrawn have none (they are no tab's work).
  const NOW_TAB = { 'Application Stage': 'application', 'Mock Stage': 'mock', 'PCI Failed': 'mock', 'Payment Stage': 'payment', 'CAS Stage': 'cas', 'Visa Lodge': 'visa', 'Visa Issued': 'visa', 'Visa Rejected': 'visa' };
  let currentTab = 'profile';
  let tabEdgesWatched = false;
  const tabsOf = () => data.tabs || { tabs: ['profile', 'application', 'mock'], edit: {}, upload: {} };
  const shownTabs = () => TAB_LIST.filter(([t]) => tabsOf().tabs.includes(t));
  const tabEdit = (t) => can() && Boolean(tabsOf().edit[t]);
  const tabUpload = (t) => (can() || Boolean(data.can.agent)) && Boolean(tabsOf().upload[t]); // an agent uploads its student's documents (answer 84)
  const cell = (c) => String(rowOf()[c] || '').trim();
  const amountOf = (v) => { const n = parseFloat(String(v || '').replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? n : 0; };
  const instPaid = (i) => Boolean(cell(i.date)) || amountOf(cell(i.amount)) > 0;
  // The tab strip's tick and words count an event only by a real day, as the Dashboard does (dashboard-stats.js isoDate; answer 73,
  // decision 2): "pending" typed in Payment Date is no payment there, and the card said "Paid" with a tick (review 6, 10 Dec 2026).
  // instPaid stays as it is for Add payment and the receipts, which go by what is written in the cell, as the server does.
  const realDay = (c) => {
    const v = cell(c); let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); let y; let mo; let d;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v))) { y = +m[3]; mo = +m[1]; d = +m[2]; } else return false;
    const t = new Date(Date.UTC(y, mo - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
  };
  const instDone = (i) => realDay(i.date) || amountOf(cell(i.amount)) > 0;
  const pounds = (n) => F.pounds(n); // two decimals, the minus before the pound sign (card-fields.js)
  const sizeOf = (n) => (window.DocShrink ? window.DocShrink.mb(n) : `${Math.max(1, Math.round(n / 1024))} KB`);
  // Up to three files of a type (the owner, 5 Dec 2026): docsOf lists them in order (1, 2, 3); docOf is the first, as before.
  // The files kept under one key (Upload's "Add as file 2" and "Replace file 1" count these).
  const docsOf = (key) => (data.documents || []).filter((d) => d.key === key).sort((a, b) => (a.slot || 1) - (b.slot || 1));
  // The files a listed document shows: its own, then those of an older type joined into it (answer 80: a Medium Of Instruction kept
  // before shows in "English Test Report / Medium Of Instruction" and completes it). `docOf`: whether the document has a file.
  const docsShown = (key) => F.documentKeysOf(key).flatMap(docsOf);
  const docOf = (key) => docsShown(key)[0] || null;
  // When a required document counts as missing (the tab's badge, and "Missing" on its line): the application documents always; the
  // Pre-CAS Interview Result once the interview has a result; a payment receipt once its installment is recorded; the CAS Letter once
  // the CAS is received; the E-Visa and Share Code once the visa is received. Additional / Supporting Document is never required.
  function docDue(t) {
    if (t.when) return F.documentWhen(t, deferCtx()); // answer 84: the Offer Letter once an offer is recorded; the Deferred Offer Letter when deferred
    if (!t.required) return false;
    if (t.tab === 'application') return true;
    if (t.tab === 'mock') return Boolean(cell('PRE CAS INTERVIEW'));
    const inst = INSTALLMENTS.find((i) => i.receipt === t.key);
    if (inst) return instPaid(inst);
    // The CAS Letter once the CAS is received; the medical report and the loan or bank statement once the CAS is asked for.
    if (t.tab === 'cas') return t.key === 'cas-letter' ? Boolean(cell('CAS RECEIVED DATE')) : Boolean(cell('CAS REQUESTED DATE') || cell('CAS RECEIVED DATE'));
    if (t.tab === 'visa') return Boolean(cell('VISA RECEIVED DATE'));
    return true;
  }
  // What the tab's badge counts: the details missing on Profile, the documents missing on the others.
  function missingOn(tab) {
    // (Every detail the Profile table marks "Missing": an optional one, Gender, is shown as "Not added" and not counted.)
    if (tab === 'profile') return FIELDS.filter((f) => !f.optional && !f.get()).length + sourceRows().filter((r) => !r.value).length;
    // An agent (round 15): only the required types it sends, as its steps count them ("0 of 6 sent"); the Offer Letter and the Deferred
    // Offer Letter (answer 84) come from the university through NIEC, and the Defer Offer days are NIEC's.
    if (data.can && data.can.agent) return typesOf(tab).filter((t) => t.required && docDue(t) && !docOf(t.key)).length;
    return typesOf(tab).filter((t) => docDue(t) && !docOf(t.key)).length + (tab === 'application' ? deferDaysMissing().length : 0);
  }
  // Answer 84: what the deferral rules read (the student's row, its applications and whether it was deferred), and the document types a
  // tab lists: the Deferred Offer Letter only on a deferred student (or once a file of it is kept).
  const deferCtx = () => ({ row: rowOf(), options: (data.card && data.card.options) || [], deferred: data.deferral || null });
  const deferDaysMissing = () => F.deferMissing(rowOf(), data.deferral || null);
  const typesOf = (tab) => F.documentTypesOf(tab).filter((t) => t.when !== 'deferred' || data.deferral || docOf(t.key));

  // The Simple card (the owner, 6 Dec 2026): what each tab says under its name. Missing details or documents first, in red; then where
  // the student stands in that step, from what was recorded (a stage is not an event, CLAUDE.md answer 2: a stage alone ticks nothing).
  function tabState(t) {
    const ap = t === 'application' ? appStats() : null;
    const pre = cell('PRE CAS INTERVIEW');
    const f = data.fees || {};
    const paidAny = INSTALLMENTS.some(instDone);
    const stage = data.student.stage || '';
    // Done: the event of the step is recorded.
    const done = {
      profile: Boolean(stage) && stage !== 'Inquiry',
      application: Boolean(ap && ap.offers),
      mock: /^pass/i.test(pre),
      payment: paidAny,
      cas: realDay('CAS RECEIVED DATE'),
      visa: realDay('VISA RECEIVED DATE'),
    }[t];
    let text = '';
    let bad = false;
    if (t === 'profile') text = 'Complete';
    else if (t === 'application') text = ap.offers ? (ap.offers === 1 ? 'Offer received' : `${ap.offers} offers`) : ap.submitted ? `${ap.submitted} submitted` : 'Not submitted yet';
    else if (t === 'mock') {
      const held = [1, 2, 3, 4].filter((n) => cell(`FEEDBACK ${n}`)).length + ((data.card && data.card.extraMocks) || []).length;
      if (/^pass/i.test(pre)) text = 'Passed';
      else if (/^fail/i.test(pre) || stage === 'PCI Failed') { text = 'Failed'; bad = true; }
      else text = held ? `${held} ${held === 1 ? 'mock' : 'mocks'} done` : 'Not yet';
    } else if (t === 'payment') text = !paidAny ? 'Not paid yet' : f.hasFee ? (f.remaining > 0 ? `${pounds(f.remaining)} left` : 'Paid in full') : 'Paid';
    else if (t === 'cas') text = realDay('CAS RECEIVED DATE') ? 'Received' : cell('CAS REQUESTED DATE') ? 'Requested' : 'Not yet';
    else if (t === 'visa') {
      if (cell('VISA REFUSED DATE') || stage === 'Visa Rejected') { text = 'Refused'; bad = true; }
      else text = realDay('VISA RECEIVED DATE') ? 'Issued' : cell('VISA LODGE DATE') ? 'Lodged' : 'Not yet';
    }
    const miss = missingOn(t);
    if (miss) {
      const days = t === 'application' ? deferDaysMissing().length : 0; // answer 84: a deferred student's Defer Offer days
      const docs = miss - days;
      const docWords = docs ? `${docs} ${docs === 1 ? 'document' : 'documents'}` : '';
      const dayWords = days ? `${days} ${days === 1 ? 'date' : 'dates'}` : '';
      text = t === 'profile' ? `${miss} ${miss === 1 ? 'detail' : 'details'} missing` : `${[dayWords, docWords].filter(Boolean).join(' and ')} missing`;
      bad = true;
    }
    // An agent (round 2): red only for what it can do itself (upload the Application documents); a profile detail is sent to NIEC.
    // Its Application documents are asked of it while the application is being made (as Waiting on you counts them); later they are
    // only not on file, grey.
    if (miss && data.can.agent && t === 'application') { if (agentDocsDue()) text = `${miss} ${miss === 1 ? 'document' : 'documents'} to send`; else { text = `${miss} ${miss === 1 ? 'document' : 'documents'} not on file`; bad = false; } }
    // The agent journey (round 12): past the Application Stage the profile is ticked, so its gaps are "not on file", not "to send".
    if (miss && data.can.agent && t !== 'application') { text = t === 'profile' ? `${miss} ${miss === 1 ? 'detail' : 'details'} ${agentDocsDue() ? 'to send' : 'not on file'}` : `${miss} ${miss === 1 ? 'document' : 'documents'} NIEC adds`; bad = false; }
    return { done, text, bad, miss };
  }
  function tabStrip() {
    const list = shownTabs();
    const nav = el('div', 'nc-tabs');
    nav.setAttribute('role', 'tablist');
    nav.setAttribute('aria-label', 'The student, stage by stage');
    nav.style.setProperty('--nc-tabs', String(Math.max(6, list.length))); // three tabs keep the board's width, from the left (N1)
    const now = NOW_TAB[data.student.stage] || (data.student.stage === 'Inquiry' ? 'profile' : '');
    list.forEach(([t, label]) => {
      const on = t === currentTab;
      const st = tabState(t);
      const b = h('button', { class: `nc-tab${on ? ' is-on' : ''}`, type: 'button', role: 'tab', id: `sc-tab-${t}`, 'aria-controls': 'sc-panel', 'aria-selected': String(on), tabindex: on ? '0' : '-1' });
      b.dataset.missing = String(st.miss);
      const top = el('span', 'nc-tab-top');
      // A filled circle with a tick: the step is done; a green ring: the student is at this step now; a grey ring: still to come.
      const dot = el('span', `nc-tab-dot${st.done ? ' is-done' : now === t ? ' is-now' : ''}`);
      if (st.done) dot.append(icon('check'));
      top.append(dot, el('span', 'nc-tab-label', label));
      b.append(top, el('span', `nc-tab-sub${st.bad ? ' is-bad' : ''}`, st.text));
      b.setAttribute('aria-label', [label, st.done ? 'done' : now === t ? 'the student is here now' : '', st.text].filter(Boolean).join(', '));
      // Round 15 (keyboard): a tab chosen with Enter or Space (a click of detail 0) keeps the keyboard on it; the card is drawn again, and
      // the focus fell to the page. A mouse click stays as before (no focus ring on the strip).
      b.addEventListener('click', (e) => selectTab(t, { focus: e.detail === 0 }));
      nav.append(b);
    });
    // ← and → (and Home, End) move between the tabs while the tab strip has the keyboard; elsewhere they still go to the student before
    // or after (the card drawer's keys above).
    nav.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1, Home: 'first', End: 'last' }[e.key];
      if (step === undefined || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault(); e.stopPropagation();
      const ids = list.map(([t]) => t);
      const at = Math.max(0, ids.indexOf(currentTab));
      const to = step === 'first' ? 0 : step === 'last' ? ids.length - 1 : (at + step + ids.length) % ids.length;
      selectTab(ids[to], { focus: true });
    });
    return nav;
  }
  function selectTab(t, { focus = false, top = false } = {}) {
    if (!tabsOf().tabs.includes(t) || !data) return;
    currentTab = t;
    render();
    const strip = view.querySelector('.nc-tabs');
    if (top && strip && strip.getBoundingClientRect().top < 0) strip.scrollIntoView({ block: 'start' });
    const b = view.querySelector(`#sc-tab-${t}`);
    // A tab opened by a link (#payment) is not focused (no focus ring on the board's tab strip); the keys 1 to 6 and the arrows focus it.
    if (b && focus) b.focus({ preventScroll: true });
  }
  // The Simple card's layout of each tab (the owner, 6 Dec 2026): Profile is the profile on the left and Tasks, then Notes and history,
  // on the right; Application is the universities across the top, then the application details and the documents side by side; Mock,
  // Payment, CAS and Visa are the tab's details and its documents side by side. Under them, Tasks and Notes and history.
  const pair = (a, b) => { const g = el('div', 'nc-grid'); g.append(a, b); return g; };
  function tabCards(t, tasks, history) {
    const under = [tasks, history].filter(Boolean);
    if (t === 'application') {
      const apps = el('section', 'nc-sec lg-apps');
      apps.append(optionsTab());
      return [apps, ...(data.deferral && !data.can.agent ? [deferralBox()] : []), pair(applicationDetails(), documentsBox('application')), ...under];
    }
    if (t === 'mock') return [pair(mockInterviews(), documentsBox('mock')), ...under];
    if (t === 'payment') return [pair(paymentBox(), documentsBox('payment')), ...under];
    if (t === 'cas') return [pair(casBox(), documentsBox('cas')), ...under];
    if (t === 'visa') return [pair(visaBox(), documentsBox('visa')), ...under];
    const right = el('div', 'nc-col');
    right.append(...under);
    return [pair(profileBox(), right)];
  }

  // ---- the documents of a tab: one line per document type ----
  // Answer 83 (the owner, 10 Dec 2026, replacing answer 34's "no Remove"): View opens the file in the card's own viewer (Download and
  // Close at its top); Upload when nothing is kept; with a file kept, "Change" opens a small menu: "Upload a new file (replaces this
  // one)", "Add another file" (while fewer than three are kept) and "Remove this file" (red, asked first). An account without upload
  // rights sees View only. A Word .doc cannot be shown in the browser, so its line keeps Download.
  // An agent (answer 84, now 91) never removes a file and never replaces NIEC's own: it keeps "Upload" / "Add or replace" (the upload
  // window asks which), the server's agent route refuses a remove, and a file NIEC added stays (agent-portal.js documentUpload).
  const VIEWABLE = ['.pdf', '.jpg', '.png', '.docx'];
  function documentsBox(tab) {
    const types = typesOf(tab);
    const up = tabUpload(tab);
    const have = types.filter((t) => docOf(t.key)).length;
    // An agent counts as its steps do (the agent journey, round 12: "0 of 8 added" here, "0 of 7 sent" in the steps): the required
    // types it sends; an optional one is marked Optional on its line.
    const need = types.filter((t) => t.required);
    const count = data.can.agent && up ? `${need.filter((t) => docOf(t.key)).length} of ${need.length} sent` : `${have} of ${types.length} added`;
    const { sec } = box('Documents', 'lg-docs', `${count}${up ? '' : ', view only'}`);
    const list = el('ul', 'nc-docs');
    types.forEach((t) => {
      const d = docOf(t.key);
      // Up to three files of a type (the owner, 5 Dec 2026): one file shows as one line, as on the board; with more, each file has its
      // own small line ("File 2 · Added 6 Dec 2026") with its own View and Change. The day is the office's own day.
      const all = docsShown(t.key);
      const own = docsOf(t.key).length;
      const shown = t.name.replace(/ Of /g, ' of '); // shown in sentence style; the stored type name stays as it is
      // Each file by its own key (an older Medium Of Instruction is fetched and removed under its own, answer 80).
      const fileUrl = (f) => `/api/cards/${encodeURIComponent(id)}/files/${f.key || t.key}${(f.slot || 1) > 1 ? `?slot=${f.slot}` : ''}`;
      const fileLinks = (f, into) => {
        const url = fileUrl(f);
        if (VIEWABLE.includes(f.ext)) into.append(h('button', { class: 'nc-link', type: 'button', title: `View ${f.name}`, onclick: () => viewFile(f, url) }, 'View'));
        else into.append(h('a', { class: 'nc-link', href: url, download: f.name, title: 'A Word .doc file cannot be shown here: it is downloaded' }, 'Download'));
        if (!up || data.can.agent) return;
        const older = f.key && f.key !== t.key;
        changeMenu(into, f.name, [
          !older && ['Upload a new file (replaces this one)', () => uploadWindow(tab, t.key, f.slot || 1)],
          own < F.MAX_DOCUMENT_FILES && ['Add another file', () => uploadWindow(tab, t.key)],
          ['Remove this file', () => removeDocument(f, shown), true],
        ]);
      };
      const fileTitle = (f) => `${String(f.ext || '').replace('.', '').toUpperCase()}, ${sizeOf(f.size)}, by ${f.uploadedBy || 'someone'}`;
      const li = el('li', `nc-doc${d ? ' is-up' : ''}${all.length > 1 ? ' has-more' : ''}`);
      const ic = el('span', 'nc-doc-ico'); ic.append(icon('file'));
      const words = el('div', 'nc-doc-words');
      words.append(el('div', 'nc-doc-name', all.length > 1 ? `${shown} (${all.length} files)` : shown));
      if (all.length === 1) { const m = el('div', 'nc-doc-meta', data.can.agent ? receipt(d) : `Added ${fileDay(d.uploadedAt)}`); m.title = fileTitle(d); words.append(m); }
      // With more than one file (the owner, 10 Dec 2026: "make it clean, clear, arranged, aligned"): each file is its own line under the
      // name, its words on the left and its View and Change on the right, in the same column as every other document's.
      const fileLines = [];
      if (all.length > 1) all.forEach((f, n) => {
        const line = el('div', 'nc-doc-file');
        // Numbered as listed (one kept under an older type has a file 1 of its own); an older type says what it is.
        const older = f.key && f.key !== t.key ? ` · ${((F.documentType(f.key) || {}).name || '').replace(/ Of /g, ' of ')}` : '';
        const w = el('span', 'nc-doc-meta nc-doc-file-words', `File ${n + 1}${older} · ${data.can.agent ? receipt(f) : `Added ${fileDay(f.uploadedAt)}`}`); w.title = fileTitle(f);
        const fa = el('div', 'nc-doc-acts nc-doc-file-acts'); fileLinks(f, fa);
        line.append(w, fa); fileLines.push(line);
      });
      // An agent (round 2): NIEC's own document, or one past the time it was asked, is grey; one it still sends is red. The Offer Letter
      // and the Deferred Offer Letter (answer 84) are NIEC's to add (round 15).
      if (!all.length && docDue(t) && data.can.agent) words.append(!up ? el('div', 'nc-doc-meta', 'Not added yet: NIEC adds this') : !t.required ? el('div', 'nc-doc-meta', 'Not added yet: NIEC adds this, or upload it if you have it') : !agentDocsDue() ? el('div', 'nc-doc-meta', 'Not on file') : el('div', 'nc-doc-meta is-missing', 'Not sent yet'));
      else if (!all.length && docDue(t)) words.append(el('div', 'nc-doc-meta is-missing', 'Missing'));
      else if (!all.length && !t.required) words.append(el('div', 'nc-doc-meta', 'Optional'));
      const acts = el('div', 'nc-doc-acts');
      if (all.length === 1) fileLinks(d, acts);
      // An agent: a new file goes in as the next one, or in place of one of its own (the upload window asks which); NIEC's own file stays.
      if (up && data.can.agent) acts.append(h('button', { class: `nc-link${d ? ' is-quiet' : ''}`, type: 'button', title: d ? (!all.every((f) => f.fromYou) ? `Add another ${shown}: NIEC's own file stays` : `Add another ${shown} or upload one in place of a file kept`) : `Upload the ${shown}`, onclick: () => uploadWindow(tab, t.key) }, d ? 'Add or replace' : 'Upload'));
      else if (up && !d) acts.append(h('button', { class: 'nc-link', type: 'button', title: `Upload the ${shown}`, onclick: () => uploadWindow(tab, t.key) }, 'Upload'));
      li.append(ic, words, acts, ...fileLines);
      list.append(li);
    });
    // An agent (round 2, research idea 4): which document types are still empty, in one line above the list.
    const empty = data.can.agent && up && agentDocsDue() ? types.filter((t) => t.required && docDue(t) && !docOf(t.key)).map((t) => t.name.replace(/ Of /g, ' of ')) : [];
    if (empty.length) sec.append(el('p', 'sc-agent-tosend', `Still to send: ${empty.join(', ')}.`));
    sec.append(list);
    return sec;
  }
  // While the agent's student's application is being made (Inquiry, Application Stage), its documents are asked of the agent (agent-shared.js
  // counts the same under Waiting on you).
  // Round 15: the server's own answer (agentSteps.docsAsked: the stage, an intake still worked, and not a student deferred with its
  // application kept, answer 84), so the card asks exactly where "Waiting on you" does; the stage alone for an older answer.
  const agentDocsDue = () => (data.agentSteps && typeof data.agentSteps.docsAsked === 'boolean' ? data.agentSteps.docsAsked : ['Inquiry', 'Application Stage'].includes(data.student.stage || ''));
  // The upload receipt an agent reads on each file (round 2, research idea 4), from the upload's saved day, time and person:
  // "Received by NIEC on 10 Dec 2026, 2:02 pm, sent by Gita" for its own file, "Added by NIEC on ..." for NIEC's.
  function receipt(f) {
    const x = new Date(f.uploadedAt);
    const at = Number.isNaN(x.getTime()) ? fileDay(f.uploadedAt) : `${fileDay(f.uploadedAt)}, ${window.Portal.dateText(x, 'en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s*([ap])m$/i, (m, p) => ` ${p.toLowerCase()}m`)}`;
    if (!f.fromYou) return `Added by NIEC on ${at}`;
    const who = String(f.uploadedBy || '').split(', ')[0];
    return `Received by NIEC on ${at}${who ? `, sent by ${who}` : ''}`;
  }
  // "Change": a word that opens a small menu under it (the same menu as the "..." of Notes and history).
  function changeMenu(cell, fileName, items) {
    const b = h('button', { class: 'nc-link nc-doc-change', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: `Change ${fileName}` }, 'Change');
    const wrap = el('span', 'nc-doc-menu');
    b.addEventListener('click', () => {
      const was = openMenu && openMenu.parentNode === wrap;
      closeMenu();
      if (was) return;
      const m = el('div', 'lg-menu nc-doc-pop'); m.setAttribute('role', 'menu');
      items.filter(Boolean).forEach(([label, fn, danger]) => {
        const it = h('button', { class: `lg-menu-item${danger ? ' is-danger' : ''}`, type: 'button', role: 'menuitem' }, label);
        it.addEventListener('click', () => { closeMenu(); b.focus({ preventScroll: true }); Promise.resolve().then(fn).catch(() => { /* said already */ }); });
        m.append(it);
      });
      // Review 7, by keyboard: arrow Up and Down move between the items (round), Home and End to the first and last; Escape closes the
      // menu and gives the keyboard back to "Change" (the Escape of every menu, below, reads `opener`); Tab closes it and goes on from
      // "Change", as from any button. The items are left out of the Tab order: the arrows move between them.
      const list = () => [...m.querySelectorAll('[role="menuitem"]')];
      m.querySelectorAll('[role="menuitem"]').forEach((it) => { it.tabIndex = -1; });
      m.addEventListener('keydown', (e) => {
        const all = list(); const at = all.indexOf(document.activeElement);
        const to = { ArrowDown: (at + 1) % all.length, ArrowUp: (at - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[e.key];
        if (to !== undefined && all.length) { e.preventDefault(); all[to].focus({ preventScroll: true }); return; }
        if (e.key === 'Tab') { closeMenu(); b.focus({ preventScroll: true }); } // the Tab itself then moves on from "Change"
      });
      m.opener = b;
      wrap.append(m); openMenu = m; b.setAttribute('aria-expanded', 'true');
      new MutationObserver((_, o) => { if (!m.isConnected) { b.setAttribute('aria-expanded', 'false'); o.disconnect(); } }).observe(wrap, { childList: true });
      // Near the foot of the window the whole menu is brought into sight (at 1366 x 768 its last line fell below the screen).
      try { m.scrollIntoView({ block: 'nearest' }); } catch (e) { /* older browsers */ }
      const first = m.querySelector('button'); if (first) first.focus({ preventScroll: true });
    });
    wrap.append(b);
    cell.append(wrap);
  }
  // Remove one file (answer 83): asked first in the portal's own question window; the server deletes it and moves the later files down.
  async function removeDocument(f, shown) {
    const who = (data.student && data.student.name) || 'this student';
    const yes = await window.NiecUI.confirm(`Remove ${f.name} from ${who}'s ${shown}? It is deleted and cannot be brought back.`, { title: 'Remove this file?', danger: true, confirmText: 'Remove', cancelText: 'Cancel' });
    if (!yes) return;
    const res = await fetch(`/api/cards/${encodeURIComponent(id)}/files/${encodeURIComponent(f.key)}/remove?slot=${f.slot || 1}&at=${encodeURIComponent(f.uploadedAt || '')}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const json = await res.json().catch(() => ({}));
    // Review 7: changed by someone else meanwhile (409): nothing removed; the card shows the documents as they are now.
    if (res.status === 409) { try { data = await api('/api/cards/' + encodeURIComponent(id)); render(); } catch (e) { /* said below */ } }
    if (!res.ok) { say(json.error || 'The file was not removed. Please try again.', true); return; }
    if (Array.isArray(json.documents)) data.documents = json.documents;
    render();
    say(`${shown}: ${f.name} removed`);
  }
  const ACCEPT = '.pdf,.jpg,.jpeg,.png,.doc,.docx,application/pdf,image/jpeg,image/png';
  // A file box that makes the chosen file 5 MB or smaller on this computer (doc-shrink.js) and says its size before and after.
  // `onReady(prepared or null)` is told each time the choice changes.
  function filePicker(onReady) {
    const input = h('input', { type: 'file', accept: ACCEPT });
    const sizes = el('p', 'lg-form-note lg-file-size');
    sizes.setAttribute('aria-live', 'polite');
    let turn = 0;
    input.addEventListener('change', async () => {
      const f = input.files && input.files[0];
      const mine = ++turn;
      onReady(null);
      sizes.classList.remove('is-error');
      if (!f) { sizes.textContent = ''; return; }
      if (!window.DocShrink) { sizes.textContent = 'The page did not load fully: refresh it and choose the file again.'; sizes.classList.add('is-error'); return; }
      sizes.textContent = f.size > window.DocShrink.MAX && f.size <= window.DocShrink.HARD_MAX ? `${sizeOf(f.size)}: making it 5 MB or smaller...` : '';
      const r = await window.DocShrink.prepare(f, { onStep: (i, n) => { if (mine === turn && n) sizes.textContent = `${sizeOf(f.size)}: making it smaller, page ${i} of ${n}...`; } });
      if (mine !== turn) return;
      if (!r.ok) { sizes.textContent = r.error; sizes.classList.add('is-error'); onReady(null); return; }
      sizes.textContent = r.shrunk ? `${sizeOf(r.before)}, made smaller to ${sizeOf(r.after)}` : `${sizeOf(r.after)}`;
      onReady(r);
    });
    return { input, sizes };
  }
  // `at` (review 7): the upload time of the file this replaces, or "none" for a new place, so a change made meanwhile by someone else is
  // refused (409) instead of replacing the wrong file.
  async function sendDocument(key, ready, slot, confirm, at) {
    const res = await fetch(`/api/cards/${encodeURIComponent(id)}/files/${encodeURIComponent(key)}?ext=${encodeURIComponent(ready.ext)}${slot ? `&slot=${slot}` : ''}${at ? `&at=${encodeURIComponent(at)}` : ''}${confirm ? '&confirm=1' : ''}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: ready.blob });
    const json = await res.json().catch(() => ({}));
    // Answer 85: the same file as another of the student's documents comes back unsaved, to be asked about.
    if (res.status === 409 && json.warning === 'same-file') { const e = new Error(json.error); e.sameFile = json; throw e; }
    if (res.status === 409) { const e = new Error(json.error || 'The file was not saved. Please try again.'); e.changed = true; throw e; } // review 7
    if (!res.ok) throw new Error(json.error || 'The file was not saved. Please try again.');
    if (Array.isArray(json.documents)) data.documents = json.documents;
    return json;
  }
  // The upload window: the document type (the fixed list of this tab), the file, the name it is saved as (read only), its size before
  // and after, and, when a file of that type is already kept, a warning naming it, who uploaded it and when ("Upload and replace").
  // `slot` (the owner, 5 Dec 2026: up to three files of a type): which file, 1 to 3. Not given: the next free one; with all three kept,
  // the window asks which one the new file replaces.
  function uploadWindow(tab, key, slot) {
    const types = typesOf(tab);
    if (!types.length || !tabUpload(tab)) return;
    dialog('Upload a document', (body, close) => {
      const form = el('form', 'lg-form');
      form.noValidate = true;
      const fieldOf = (label, input, wide) => { const w = el('div', `lg-form-field${wide ? ' is-wide' : ''}`); input.id = input.id || `up-${label.replace(/\W+/g, '-').toLowerCase()}`; if (input.tagName !== 'DIV') input.classList.add('lg-input'); const l = el('label', 'lg-form-label', label); l.htmlFor = input.id; w.append(l, input); form.append(w); return w; };
      const sel = document.createElement('select');
      types.forEach((t) => { const o = document.createElement('option'); o.value = t.key; o.textContent = t.name.replace(/ Of /g, ' of '); sel.append(o); });
      sel.value = key || (types.find((t) => !docOf(t.key)) || types[0]).key;
      fieldOf('Document type', sel, true);
      let ready = null;
      const pick = filePicker((r) => { ready = r; refresh(); });
      const fw = fieldOf('File', pick.input, true);
      fw.append(pick.sizes);
      // Which of the type's files: add as the next one, or put in place of one kept (all three kept: one must be chosen).
      const slotBox = el('div', 'lg-form-field is-wide lg-doc-slots');
      form.append(slotBox);
      let chosenSlot = slot || 0;
      let slotFor = '';
      const warn = el('div', 'lg-doc-warn');
      warn.setAttribute('role', 'note');
      form.append(warn);
      const foot = el('div', 'p-dialog-foot');
      const ok = h('button', { class: 'btn btn-primary', type: 'submit', disabled: true }, 'Upload');
      foot.append(h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), ok);
      form.append(foot);
      function drawSlots(t) {
        const kept = docsOf(t.key);
        if (slotFor !== t.key) { slotFor = t.key; if (!(slot && t.key === key)) chosenSlot = kept.length < F.MAX_DOCUMENT_FILES ? kept.length + 1 : 0; }
        slotBox.replaceChildren();
        slotBox.hidden = !kept.length;
        if (!kept.length) { chosenSlot = 1; return; }
        slotBox.append(el('span', 'lg-form-label', kept.length < F.MAX_DOCUMENT_FILES ? 'Add or replace' : 'Replace which file?'));
        const opts = [...(kept.length < F.MAX_DOCUMENT_FILES ? [[kept.length + 1, `Add as file ${kept.length + 1}`]] : []), ...kept.map((k) => [k.slot || 1, `Replace file ${k.slot || 1} (${fileDay(k.uploadedAt)})`])];
        opts.forEach(([n, label]) => {
          const r = h('input', { type: 'radio', name: 'doc-slot', value: String(n) });
          r.checked = n === chosenSlot;
          r.addEventListener('change', () => { chosenSlot = n; refresh(); });
          const lab = el('label', 'lg-doc-slot'); lab.append(r, document.createTextNode(' ' + label));
          slotBox.append(lab);
        });
      }
      function refresh() {
        const t = F.documentType(sel.value);
        drawSlots(t);
        const d = docsOf(t.key).find((k) => (k.slot || 1) === chosenSlot) || null;
        const f = pick.input.files && pick.input.files[0];
        const ext = ready ? ready.ext : f ? window.DocShrink.extOf(f.name) : '';
        // The choice above already says which file is replaced: no second note (the owner, 5 Dec 2026: fewer words).
        warn.hidden = true;
        if (d) warn.textContent = `Replaces file ${d.slot || 1}, uploaded ${fileDay(d.uploadedAt)}.`;
        ok.textContent = d ? 'Upload and replace' : 'Upload';
        ok.disabled = !ready || !chosenSlot;
      }
      sel.addEventListener('change', refresh);
      refresh();
      // Answer 85: a warning, never a block. "Choose another file" closes the question (the upload window stays, its file box ready);
      // "Upload anyway" goes on.
      // The words are read from the moment the file is chosen (the PDF reader loads meanwhile), so Upload seldom waits at all.
      const wordsFor = { file: null, words: null };
      pick.input.addEventListener('change', () => { const f = pick.input.files && pick.input.files[0]; wordsFor.file = f || null; wordsFor.words = f && window.DocKind ? readWords(f).catch(() => '') : null; });
      const checkAsk = (message) => window.NiecUI.confirm(message, { title: 'Check the document', confirmText: 'Upload anyway', cancelText: 'Choose another file', focusCancel: true });
      // "Choose another file" lets go of the file shown (the day run of 11 Dec 2026: it stayed chosen, so Upload sent the same wrong file) and
      // puts the focus on the file box, ready for another file.
      const againPick = () => {
        try { pick.input.value = ''; } catch (e) { /* older browsers */ }
        ready = null; wordsFor.file = null; wordsFor.words = null; pick.sizes.textContent = '';
        refresh(); pick.input.focus();
      };
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!ready) return;
        const t = F.documentType(sel.value);
        const shownType = t.name.replace(/ Of /g, ' of ');
        const who = (data.student && data.student.name) || 'this student';
        ok.disabled = true;
        // Answer 85: does the file read like the document chosen? Read on this computer, at most about 1.5 seconds; nothing read, nothing said.
        const original = pick.input.files && pick.input.files[0];
        if (original && window.DocKind) {
          ok.textContent = 'Checking...';
          const guess = window.DocKind.verdict(await wordsOf(original, wordsFor.file === original ? wordsFor.words : null), t.key);
          if (guess && !(await checkAsk(window.DocKind.message(guess, shownType)))) { againPick(); return; }
        }
        ok.textContent = 'Uploading...';
        try {
          let r;
          const seen = docsOf(t.key).find((k) => (k.slot || 1) === chosenSlot);
          const at = seen ? seen.uploadedAt || '' : 'none';
          try { r = await sendDocument(t.key, ready, chosenSlot, false, at); } catch (err) {
            if (!err.sameFile) throw err;
            const o = err.sameFile;
            if (!(await checkAsk(`This is the same file as ${who}'s ${String(o.other || '').replace(/ Of /g, ' of ')} (${o.otherName}). Check that you chose the right document.`))) { againPick(); return; }
            ok.disabled = true; ok.textContent = 'Uploading...';
            r = await sendDocument(t.key, ready, chosenSlot, true, at);
          }
          close(true); render();
          say(r.replaced ? `${t.name} replaced` : `${t.name} uploaded`);
        } catch (err) {
          // Review 7: the document was changed by someone else meanwhile: nothing saved; the window closes on the documents as they are now.
          if (err.changed) { close(true); try { data = await api('/api/cards/' + encodeURIComponent(id)); } catch (e) { /* the card stays */ } render(); }
          else refresh();
          say(err.message, true);
        }
      });
      body.append(form);
      setTimeout(() => pick.input.focus(), 0);
    }, { wide: true });
  }

  // ---- The viewer (answer 83): the file in a window, with Download and Close at its top. A PDF in the browser's own reader, a picture
  // as it is, a Word (.docx) document read in the browser (mammoth.js, loaded only when needed) in a frame that runs no script; nothing
  // leaves the portal. ----
  let mammothReady = null;
  const loadMammoth = () => mammothReady || (mammothReady = new Promise((ok, fail) => {
    if (window.mammoth) { ok(window.mammoth); return; }
    const s = document.createElement('script'); s.src = '/mammoth.js'; s.async = true;
    s.onload = () => (window.mammoth ? ok(window.mammoth) : fail(new Error('The Word reader did not load.')));
    s.onerror = () => { mammothReady = null; fail(new Error('The Word reader did not load. Try again.')); };
    document.head.append(s);
  }));
  // Answer 85: the words of a chosen file, read on this computer: a PDF's first two pages (the PDF reader of doc-shrink.js) or a Word
  // .docx's text (mammoth.js), at most about 4000 characters. Upload waits at most about 1.5 seconds for them: what is not read by then is not used,
  // and nothing read (a scan, a picture, an error) is simply no words, so the upload goes on as before.
  // 11 Dec 2026: the words keep their lines, and a PDF's large print on the first page (a title) is given apart as `big`, so doc-kind.js
  // can weigh what a document says at its top more than its body ({ text, big }).
  const READ_MS = 1500;
  async function readWords(file) {
    const ext = window.DocShrink ? window.DocShrink.extOf(file.name) : '';
    if (ext === '.pdf') {
      const lib = await window.DocShrink.loadReader();
      const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
      let out = '';
      let big = '';
      try {
        for (let i = 1; i <= Math.min(2, doc.numPages) && out.length < 4000; i += 1) {
          const tc = await (await doc.getPage(i)).getTextContent();
          const lines = [];
          let line = null;
          tc.items.forEach((x) => {
            const tr = x.transform || [0, 0, 0, 0, 0, 0];
            const y = Math.round(tr[5]);
            if (!line || Math.abs(y - line.y) > 2) { line = { y, t: '', h: 0 }; lines.push(line); }
            line.t += (x.str || '') + (x.hasEOL ? ' ' : '');
            if ((x.str || '').trim()) line.h = Math.max(line.h, Math.hypot(tr[2], tr[3]));
          });
          const real = lines.filter((l) => l.t.trim());
          out += real.map((l) => l.t.trim()).join('\n') + '\n';
          if (i === 1) {
            const hs = real.map((l) => l.h).filter(Boolean).sort((a, b) => a - b);
            const mid = hs[Math.floor(hs.length / 2)] || 0;
            big = real.filter((l) => mid && l.h >= mid * 1.3).map((l) => l.t.trim()).join('\n').slice(0, 300);
          }
        }
      } finally { try { doc.destroy(); } catch (e) { /* gone */ } }
      return { text: out.slice(0, 4000), big };
    }
    if (ext === '.docx') {
      const mammoth = await loadMammoth();
      const r = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      return String(r.value || '').slice(0, 4000);
    }
    return '';
  }
  // `started`: the reading begun when the file was chosen; at Upload it gets at most READ_MS more.
  const wordsOf = (file, started) => Promise.race([started || readWords(file).catch(() => ''), new Promise((ok) => setTimeout(() => ok(''), READ_MS))]);
  function viewFile(f, url) {
    const open = `${url}${url.includes('?') ? '&' : '?'}open=1`;
    dialog(f.name, (body, close) => {
      const d = body.closest('dialog');
      d.classList.add('lg-viewer');
      // The page is drawn at about 80% (decision 14): the window is sized by the screen itself, so the document gets the room it needs.
      d.style.setProperty('--vz', String((window.sr360Pos && window.sr360Pos.zoom()) || parseFloat(getComputedStyle(document.documentElement).zoom) || 1));
      const head = d.querySelector('.p-dialog-head');
      const bar = el('div', 'lg-viewer-bar');
      bar.append(h('a', { class: 'btn', href: url, download: f.name }, 'Download'), h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Close'));
      const x = head.querySelector('.p-x'); if (x) x.remove();
      head.append(bar);
      if (f.ext === '.pdf') {
        // Fitted to the width, the page list closed (the owner, 11 Dec 2026: "it cuts documents, we couldn't see the full document").
        const frame = h('iframe', { class: 'lg-file-view', title: f.name, src: `${open}#navpanes=0&view=FitH` });
        body.append(frame);
      } else if (f.ext === '.jpg' || f.ext === '.png') {
        // Review 7: a tall picture is fitted whole into the viewer (no scrolling); a click (or Enter) on a picture larger than the viewer
        // shows it at its actual size, scrolled inside the viewer, and a second click fits it again. The pointer says which (zoom in, out).
        const pic = el('div', 'lg-pic-view');
        const img = h('img', { src: open, alt: f.name });
        const big = () => img.naturalWidth > pic.clientWidth - 32 || img.naturalHeight > pic.clientHeight - 32; // 16px padding each side
        const toggle = () => {
          if (!pic.classList.contains('is-actual') && !big()) return;
          const actual = pic.classList.toggle('is-actual');
          img.title = actual ? 'Click to fit the picture in the window' : 'Click to see the picture at its actual size';
          img.setAttribute('aria-pressed', String(actual));
          if (!actual) pic.scrollTo(0, 0);
        };
        img.addEventListener('load', () => {
          if (!big()) return;
          pic.classList.add('can-zoom');
          img.tabIndex = 0; img.setAttribute('role', 'button'); img.setAttribute('aria-pressed', 'false');
          img.title = 'Click to see the picture at its actual size';
        });
        img.addEventListener('click', toggle);
        img.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && pic.classList.contains('can-zoom')) { e.preventDefault(); toggle(); } });
        pic.append(img); body.append(pic);
      } else {
        const wait = el('p', 'lg-form-note', 'Opening the document...');
        body.append(wait);
        Promise.all([loadMammoth(), fetch(url, { credentials: 'same-origin' }).then((r) => { if (!r.ok) throw new Error('The document could not be opened.'); return r.arrayBuffer(); })])
          .then(([mammoth, buf]) => mammoth.convertToHtml({ arrayBuffer: buf }))
          .then((res) => {
            const frame = document.createElement('iframe');
            frame.className = 'lg-word-view';
            frame.title = f.name;
            frame.setAttribute('sandbox', '');
            frame.srcdoc = '<!doctype html><meta charset="utf-8"><style>body{font:16px/1.6 Roboto,Arial,sans-serif;color:#1f1f1f;margin:32px 40px;max-width:760px}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #c4c7c5;padding:6px 10px}h1,h2,h3{font-weight:500}</style>' + res.value;
            wait.replaceWith(frame);
          })
          .catch((err) => { wait.textContent = err.message || 'The document could not be opened.'; });
      }
    }, { wide: true });
  }

  // ---- "Check before saving", shared by every window of the Payment, CAS and Visa tabs: what the server will write, as it worked it
  // out (with what does not add up, and the money after it), and only "Yes, this is correct" writes it. ----
  // Net Fee = Tuition Fee − Scholarship − Early Bird Discount − Additional Discount (calc.js), then what was paid and what is left.
  const moneyLines = (m) => [...(m.hasFee && m.after.net !== undefined ? [`Net Fee: ${pounds(m.after.net)}`] : []), `Paid: ${pounds(m.after.paid)}`, m.hasFee ? `Remaining Balance: ${pounds(m.after.remaining)}` : 'Remaining Balance: no Tuition Fee recorded yet'];
  function reviewStep(sure, form, p, onYes, lead) {
    sure.replaceChildren();
    // The one-line "Will add ..." (`lead`) is not repeated here: the rows below say the same, one per line.
    window.Portal.checkSummary(sure, [
      { kind: 'warn', title: 'Check this first', items: p.warnings || [] },
      { kind: 'changes', title: 'What will be saved', items: p.changes || [] },
      { kind: 'list', title: 'Money after saving', items: p.money ? moneyLines(p.money) : [] },
      { kind: 'quiet', title: 'Not changed', items: p.kept || [] },
    ]);
    const f2 = el('div', 'p-dialog-foot');
    const yes = h('button', { class: 'btn btn-primary', type: 'button' }, 'Yes, this is correct');
    yes.addEventListener('click', async () => {
      yes.disabled = true; yes.textContent = 'Saving...';
      try { await onYes(); } catch (err) { yes.disabled = false; yes.textContent = 'Yes, this is correct'; say(err.message, true); }
    });
    f2.append(h('button', { class: 'btn', type: 'button', onclick: () => { sure.hidden = true; form.hidden = false; } }, 'Back'), yes);
    sure.append(f2);
    form.hidden = true; sure.hidden = false;
    yes.focus();
  }

  // ---- one window to change the details of a tab, with "Check before saving" (Payment, CAS, Visa) ----
  // `specs`: [{ group }] or [{ col, label, kind: 'date' | 'select' | 'amount', choices, when(values) }]. A field whose `when` says no is
  // hidden and emptied (shown in "Will change" and at "Check before saving", so nothing is emptied without the person seeing it).
  function checkedEdit(title, specs, { savedText, help, url = `/api/cards/${encodeURIComponent(id)}/sheet`, undo = true } = {}) {
    const items = specs.filter((s) => s.col);
    const before = Object.fromEntries(items.map((s) => [s.col, cell(s.col)]));
    dialog(title, (body, close) => {
      const form = el('form', 'lg-form');
      form.noValidate = true;
      const inputs = {}; const wraps = {};
      specs.forEach((s) => {
        if (s.group) { form.append(el('div', 'lg-form-group', s.group)); return; }
        const kept = before[s.col];
        let input;
        // A day kept in an older form ("3/12/2026") is shown as it is, so saving another detail never empties it.
        if (s.kind === 'date') input = kept && !isoDay(kept) ? h('input', { type: 'text', value: kept, maxlength: '40' }) : h('input', { type: 'date', value: kept, max: today() });
        else if (s.kind === 'select') {
          input = document.createElement('select');
          [['', 'Not set'], ...s.choices.map((v) => [v, v]), ...(kept && !s.choices.includes(kept) ? [[kept, kept]] : [])].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; input.append(o); });
          input.value = kept;
        } else if (s.kind === 'text') input = h('input', { type: 'text', value: kept, maxlength: String(s.max || 120) }); // words (the E-Visa)
        else if (s.kind === 'tel') input = h('input', { type: 'tel', value: kept, maxlength: String(s.max || 40) }); // a phone number (answer 80)
        else input = h('input', { type: 'text', value: kept, maxlength: '40', inputmode: 'decimal', placeholder: s.hint || '' });
        input.id = 'te-' + s.col.replace(/\W+/g, '-').toLowerCase(); input.classList.add('lg-input');
        if (!mayEdit(s.col)) input.disabled = true;
        const w = el('div', 'lg-form-field');
        const l = el('label', 'lg-form-label', s.label); l.htmlFor = input.id;
        w.append(l, input); form.append(w); inputs[s.col] = input; wraps[s.col] = w;
      });
      if (help) form.append(el('p', 'lg-form-note', help));
      const typed = () => Object.fromEntries(items.map((s) => [s.col, String(inputs[s.col].value || '').trim()]));
      const shownNow = (v) => items.filter((s) => !s.when || s.when(v)).map((s) => s.col);
      const now = () => { const v = typed(); const vis = shownNow(v); items.forEach((s) => { if (!vis.includes(s.col)) v[s.col] = ''; }); return v; };
      const changed = () => { const v = now(); return items.map((s) => s.col).filter((c) => v[c] !== before[c]); };
      // The column's own name in the note (as on Check before saving): "Payment date (1st installment)", never a bare "Payment Date".
      const LABEL = Object.fromEntries(items.map((s) => [s.col, F.columnLabel(s.col)]));
      const note = el('p', 'lg-form-note');
      const showChanges = () => {
        const vis = shownNow(typed());
        items.forEach((s) => { wraps[s.col].hidden = !vis.includes(s.col); });
        const c = changed();
        note.textContent = c.length ? `Will change: ${c.map((k) => LABEL[k] + (now()[k] ? '' : ' (emptied)')).join(', ')}. The stage stays as it is.` : 'Nothing changed yet.';
      };
      form.addEventListener('input', showChanges); form.addEventListener('change', showChanges); showChanges();
      form.append(note);
      const foot = el('div', 'p-dialog-foot');
      const next = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Check before saving');
      foot.append(h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), next);
      form.append(foot);
      const sure = el('div', 'td-done-step');
      sure.hidden = true;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const v = now(); const c = changed();
        if (!c.length) { close(); return; }
        const fields = Object.fromEntries(c.map((k) => [k, v[k]]));
        next.disabled = true;
        try {
          const seen = Object.fromEntries(Object.keys(fields).map((k) => [k, before[k]]));
          const res = await api(url, { fields, seen, preview: true });
          reviewStep(sure, form, res.preview || {}, async () => {
            const was = { sheet: {} }; const now2 = { sheet: {} };
            Object.keys(fields).forEach((k) => { was.sheet[k] = before[k]; now2.sheet[k] = fields[k]; });
            tookOver(was, await api(url, { fields, seen, confirmed: true }));
            data = await api('/api/cards/' + encodeURIComponent(id));
            close(true); render(); if (undo) savedWithUndo(savedText || `${title} saved`, was, now2); else say(savedText || `${title} saved`);
          });
        } catch (err) { say(err.message, true); }
        next.disabled = false;
      });
      body.append(form, sure);
      setTimeout(() => { const f = form.querySelector('input:not([disabled]), select:not([disabled])'); if (f) f.focus(); }, 0);
    }, { wide: true });
  }
  const DATE_LIST = (rows) => {
    const dl = el('dl', 'nc-rows');
    rows.forEach(([label, value, chip, tone, none]) => {
      const r = el('div', 'nc-row');
      const dd = el('dd', 'nc-v');
      if (chip && value) { dd.textContent = value; if (/is-done/.test(chip)) dd.classList.add('is-good'); if (/is-fail/.test(chip)) dd.classList.add('is-bad'); }
      else if (value) { dd.textContent = isoDay(value) ? day(value) : value; if (tone) dd.classList.add(tone); }
      else { dd.textContent = none || 'Not recorded'; dd.classList.add('is-none'); }
      r.append(el('dt', 'nc-k', label), dd);
      dl.append(r);
    });
    return dl;
  };

  // ---- Payment: the fee (worked out by the fee maths of All Students, calc.js, its order unchanged) and the four installments ----
  const PAYMENT_FIELDS = () => [
    { group: 'Fee' },
    { col: 'GROSS FEE', label: 'Tuition Fee', kind: 'amount', hint: 'In pounds, for example 14000' },
    { col: 'SCHOLARSHIP', label: 'Scholarship', kind: 'amount', hint: 'Pounds or %, for example 3000 or 20%' },
    { col: 'EARLY BIRD DISCOUNT', label: 'Early Bird Discount', kind: 'amount', hint: 'Pounds or %, for example 500 or 5%' },
    { col: 'ADDITIONAL DISCOUNT', label: 'Additional Discount', kind: 'amount', hint: 'Pounds or %, for example 500 or 5%' },
    ...INSTALLMENTS.flatMap((i) => [{ group: i.label }, { col: i.date, label: 'Payment Date', kind: 'date' }, { col: i.via, label: 'Paid Through', kind: 'select', choices: PAID_THROUGH }, { col: i.amount, label: 'Amount (£)', kind: 'amount', hint: 'For example 2500' }]),
  ];
  const editPayment = () => checkedEdit('Payment', PAYMENT_FIELDS(), { savedText: 'Payment saved' });
  function paymentBox() {
    const f = data.fees || {};
    // The Simple card: "Fee" with Add Payment and Edit payment; the four parts, then Net Fee, Paid and Remaining in a soft grey box; then
    // "Installments", one line each: the day and how it was paid, and the amount.
    const { sec, head } = box('Fee', 'lg-payment');
    if (tabEdit('payment')) {
      const acts = headActs(head);
      const all = INSTALLMENTS.every(instPaid);
      const add = h('button', { class: 'nc-link', type: 'button', disabled: all, title: all ? 'All four installments are recorded: use Edit payment to correct one' : 'Record a payment the student made' }, 'Add payment');
      add.addEventListener('click', addPayment);
      acts.append(add, h('button', { class: 'nc-link', type: 'button', onclick: editPayment }, 'Edit payment'));
    }
    const money = el('dl', 'nc-money lg-money');
    const line = (into, label, value, cls) => { const r = el('div', `nc-money-row ${cls || ''}`.trim()); const dd = el('dd', value === null ? 'is-none' : ''); dd.textContent = value === null ? 'Not added' : value; r.append(el('dt', '', label), dd); into.append(r); };
    // An empty part, or one that takes nothing off (0, £0, 0%), reads "Not added" in grey as on board N4 (fix batch A): only a display;
    // nothing is written or assumed (decision 2).
    const minus = (col, n) => (cell(col) && Number(n) !== 0 ? `\u2212${pounds(n)}${/%$/.test(cell(col)) ? ` (${cell(col)})` : ''}` : null);
    line(money, 'Tuition Fee', f.hasFee ? pounds(f.tuition) : null);
    line(money, 'Scholarship', minus('SCHOLARSHIP', f.scholarship));
    line(money, 'Early Bird Discount', minus('EARLY BIRD DISCOUNT', f.earlyBird));
    line(money, 'Additional Discount', minus('ADDITIONAL DISCOUNT', f.additional));
    // Net Fee, Paid and Remaining: a list of its own right under the four parts (a dl may hold only its rows, never a box of rows;
    // the a11y check of 11 Dec 2026). The same grey box in the same place.
    const sum = el('dl', 'nc-money-sum');
    line(sum, 'Net Fee', f.hasFee ? pounds(f.net) : null, 'is-total');
    line(sum, 'Paid', pounds(f.paid));
    line(sum, 'Remaining', f.hasFee ? pounds(f.remaining) : null, 'is-total');
    sec.append(money, sum);
    if ((f.unclear || []).length) sec.append(el('p', 'nc-warn', `Not clear: ${f.unclear.map((c) => F.columnLabel ? F.columnLabel(c) : c).join(', ')}. Correct it with Edit payment, so the Net Fee can be worked out.`));
    const ih = el('div', 'nc-sec-head nc-sec-head-2'); ih.append(el('h2', '', 'Installments'));
    sec.append(ih);
    const ul = el('div', 'nc-inst');
    INSTALLMENTS.forEach((i, k) => {
      const paid = instPaid(i);
      const r = el('div', `nc-inst-row${paid ? ' is-paid' : ''}`);
      r.append(el('span', 'nc-k', i.label));
      const d = cell(i.date); const via = cell(i.via); const amt = (f.paidEach || [])[k] || amountOf(cell(i.amount));
      if (paid) r.append(el('span', 'nc-v', [d ? (isoDay(d) ? day(d) : d) : 'Paid, day not recorded', via].filter(Boolean).join(', ')), el('span', 'nc-inst-amt', amt ? pounds(amt) : 'Amount not recorded'));
      else r.append(el('span', 'nc-v is-none', 'Not paid yet'), el('span', 'nc-inst-amt is-none', pounds(0))); // answer 80: 0, not a blank
      ul.append(r);
    });
    sec.append(ul);
    return sec;
  }
  // Add Payment (the owner, 4 Dec 2026): the next installment not paid yet is offered (it can be changed), the Payment Date is empty
  // until the person types it (never today by itself), Paid Through and the Amount are chosen and typed, and the Payment Receipt may be
  // chosen too. "Check before saving" shows "Will add: ..." and the money after it; the stage never moves.
  function addPayment() {
    const open = INSTALLMENTS.filter((i) => !instPaid(i));
    if (!open.length) { say('All four installments are recorded. Use Edit to correct one.', true); return; }
    const url = `/api/cards/${encodeURIComponent(id)}/sheet`;
    dialog('Add payment', (body, close) => {
      const form = el('form', 'lg-form');
      form.noValidate = true;
      const fieldOf = (label, input, wide) => { const w = el('div', `lg-form-field${wide ? ' is-wide' : ''}`); input.id = `ap-${label.replace(/\W+/g, '-').toLowerCase()}`; input.classList.add('lg-input'); const l = el('label', 'lg-form-label', label); l.htmlFor = input.id; w.append(l, input); form.append(w); return w; };
      const inst = document.createElement('select');
      open.forEach((i) => { const o = document.createElement('option'); o.value = String(i.n); o.textContent = i.label; inst.append(o); });
      fieldOf('Installment', inst);
      const date = h('input', { type: 'date', max: today() });
      fieldOf('Payment Date', date);
      const via = document.createElement('select');
      [['', 'Choose'], ...PAID_THROUGH.map((v) => [v, v])].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; via.append(o); });
      fieldOf('Paid Through', via);
      const amount = h('input', { type: 'text', inputmode: 'decimal', maxlength: '20', placeholder: 'In pounds, for example 2500' });
      fieldOf('Amount', amount);
      let ready = null;
      const pick = filePicker((r) => { ready = r; words(); });
      const fw = fieldOf('Receipt (optional)', pick.input, true);
      const named = el('p', 'lg-form-note lg-saved-as');
      fw.append(pick.sizes, named);
      const note = el('p', 'lg-will');
      form.append(note);
      const chosen = () => INSTALLMENTS.find((i) => String(i.n) === inst.value);
      function words() {
        const i = chosen();
        // In plain words (5 Dec 2026): what is still to fill in, or, once all is there, the payment as one sentence.
        const left = [date.value ? '' : 'the payment date', via.value ? '' : 'how it was paid', amount.value.trim() ? '' : 'the amount'].filter(Boolean);
        note.textContent = left.length
          ? `Still to fill in: ${left.join(', ')}.`
          : `${i.label}: ${pounds(amountOf(amount.value))} paid on ${day(date.value)} by ${via.value}. The stage stays as it is.`;
        note.classList.toggle('is-ready', !left.length);
        const d = docOf(i.receipt);
        named.textContent = ready ? `Saved as ${F.documentName(`Payment Receipt ${i.label}`, data.student.name, ready.ext)}${d ? ` (replaces ${d.name})` : ''}.` : '';
      }
      [inst, date, via, amount].forEach((x) => { x.addEventListener('input', words); x.addEventListener('change', words); });
      words();
      const foot = el('div', 'p-dialog-foot');
      const next = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Check before saving');
      foot.append(h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), next);
      form.append(foot);
      const sure = el('div', 'td-done-step');
      sure.hidden = true;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const i = chosen();
        if (!date.value) { say('Type the Payment Date.', true); date.focus(); return; }
        if (!via.value) { say('Choose how it was paid (Paid Through).', true); via.focus(); return; }
        if (!(amountOf(amount.value) > 0)) { say('Type the amount paid.', true); amount.focus(); return; }
        const fields = { [i.date]: date.value, [i.via]: via.value, [i.amount]: amount.value.trim() };
        next.disabled = true;
        try {
          const res = await api(url, { fields, addPayment: i.n, preview: true });
          const lead = `Will add: ${i.label}, ${day(date.value)}, ${via.value}, ${pounds(amountOf(amount.value))}.${ready ? ` With the Payment Receipt (${sizeOf(ready.after)}).` : ''}`;
          reviewStep(sure, form, res.preview || {}, async () => {
            const was = { sheet: Object.fromEntries(Object.keys(fields).map((k) => [k, cell(k)])) };
            tookOver(was, await api(url, { fields, addPayment: i.n, confirmed: true }));
            let receipt = '';
            // The receipt is sent once the payment is saved; if it fails, the payment stays and the receipt can be uploaded again.
            if (ready) { try { await sendDocument(i.receipt, ready, 1); receipt = ' with its receipt'; } catch (err) { say(`The payment is saved, but the receipt was not: ${err.message} Upload it again under Documents.`, true); } }
            data = await api('/api/cards/' + encodeURIComponent(id));
            // Undo takes the payment back, not the file: the receipt stays under Documents, where Upload replaces it (the toast says so).
            close(true); render(); savedWithUndo(`${i.label} added${receipt}`, was, { sheet: fields }, receipt ? `${i.label} taken back. Its receipt stays under Documents; Upload there replaces it.` : '');
          }, lead);
        } catch (err) { say(err.message, true); }
        next.disabled = false;
      });
      body.append(form, sure);
      setTimeout(() => inst.focus(), 0);
    }, { wide: true });
  }

  // ---- CAS: the two days; the CAS Letter is under Documents (uploading it writes no day) ----
  const editCas = () => checkedEdit('CAS', [{ col: 'CAS REQUESTED DATE', label: 'CAS Requested', kind: 'date' }, { col: 'CAS RECEIVED DATE', label: 'CAS Received', kind: 'date' }], { savedText: 'CAS saved' });
  function casBox() {
    const { sec, head } = box('CAS', 'lg-cas');
    if (tabEdit('cas')) head.append(h('button', { class: 'nc-link', type: 'button', onclick: editCas }, 'Edit'));
    // Board N5: "CAS requested", "CAS received" (the day received in green); the window keeps the column names.
    sec.append(DATE_LIST([['CAS requested', cell('CAS REQUESTED DATE')], ['CAS received', cell('CAS RECEIVED DATE'), '', 'is-good']]));
    return sec;
  }
  // ---- Visa: Visa Lodged, VFS Attended, UKVI Interview (Yes or No); Yes asks the Interview Result; Pass (or No) the Visa Received Date,
  // Fail the Visa Refused Date. A visa refused without an interview: No, then the Visa Refused Date. A result of Fail moves nothing. ----
  const VISA_FIELDS = () => [
    { col: 'VISA LODGE DATE', label: 'Visa Lodged', kind: 'date' },
    { col: 'VFS ATTENDED DATE', label: 'VFS Attended', kind: 'date' },
    { col: 'UKVI INTERVIEW', label: 'UKVI Interview', kind: 'select', choices: ['Yes', 'No'] },
    { col: 'UKVI INTERVIEW RESULT', label: 'Interview Result', kind: 'select', choices: ['Pass', 'Fail'], when: (v) => v['UKVI INTERVIEW'] === 'Yes' },
    { col: 'VISA RECEIVED DATE', label: 'Visa Received Date', kind: 'date', when: (v) => !(v['UKVI INTERVIEW'] === 'Yes' && v['UKVI INTERVIEW RESULT'] !== 'Pass') },
    { col: 'VISA REFUSED DATE', label: 'Visa Refused Date', kind: 'date', when: (v) => !(v['UKVI INTERVIEW'] === 'Yes' && v['UKVI INTERVIEW RESULT'] !== 'Fail') },
    // Typed on All Students until answer 66 (the owner, 8 Dec 2026): changed here now, with the window's Check before saving.
    { col: 'E-VISA', label: 'E-Visa', kind: 'text', max: 120 },
    // Answer 80 (the owner, 10 Dec 2026): the UK contact number here too, with the visa details: the same column, box and rights as in
    // Edit profile (40 characters; who may change it there may change it here: the server's can.cols and its card save).
    { col: 'UK CONTACT NUMBER', label: 'UK contact number', kind: 'tel', max: 40 },
  ];
  const editVisa = () => checkedEdit('Visa', VISA_FIELDS(), { savedText: 'Visa saved', help: 'UKVI Interview Yes asks the Interview Result: Pass, then the Visa Received Date; Fail, then the Visa Refused Date. No: the Visa Received Date (or the Visa Refused Date, for a visa refused without an interview). Saving never moves the stage.' });
  function visaBox() {
    const { sec, head } = box('Visa', 'lg-visa');
    if (tabEdit('visa')) head.append(h('button', { class: 'nc-link', type: 'button', onclick: editVisa }, 'Edit'));
    const ukvi = cell('UKVI INTERVIEW'); const res = cell('UKVI INTERVIEW RESULT');
    // Board N6: the labels in sentence case ("Visa lodged", "UKVI interview"), the Visa received day in green; the window keeps the column names.
    const rows = [['Visa lodged', cell('VISA LODGE DATE')], ['VFS attended', cell('VFS ATTENDED DATE')], ['UKVI interview', ukvi, ukvi === 'Yes' ? 'is-booked' : ' ']];
    if (ukvi === 'Yes') rows.push(['Interview result', res, res === 'Pass' ? 'is-done' : res === 'Fail' ? 'is-fail' : ' ']);
    // A refused visa (Fail, or a Visa Refused Date saved with No) shows no empty "Visa received" line above it (night review C).
    if (!((ukvi === 'Yes' && res === 'Fail') || cell('VISA REFUSED DATE')) || cell('VISA RECEIVED DATE')) rows.push(['Visa received', cell('VISA RECEIVED DATE'), '', 'is-good']);
    if (cell('VISA REFUSED DATE') || (ukvi === 'Yes' && res === 'Fail') || data.student.stage === 'Visa Rejected') rows.push(['Visa refused', cell('VISA REFUSED DATE'), '', 'is-bad']);
    // The E-Visa (changed in this window since answer 66) and the UK contact number (changed in Edit profile): shown when there is something.
    if (cell('E-VISA')) rows.push(['E-Visa', cell('E-VISA')]);
    // Answer 80: the UK contact number always has its line, "Not provided" in grey when there is none (or only "NA" or "-").
    const uk = notGiven(cell('UK CONTACT NUMBER')) ? '' : cell('UK CONTACT NUMBER');
    rows.push(['UK contact number', uk, '', '', 'Not provided']);
    sec.append(DATE_LIST(rows));
    return sec;
  }
  // "Fill in the day" from Details to check opens the window of the tab the day belongs to.
  const fillDay = (key) => {
    const k = String(key || '').split(':')[1];
    const [tab, open] = k === 'paid' ? ['payment', editPayment] : k === 'cas' ? ['cas', editCas] : ['visa', editVisa];
    selectTab(tab); open();
  };

  // ---- tasks given to a team about this student ----
  // The window itself is shared with a branch's Today (assign-task.js).
  function assignTask() {
    window.AssignTask.open({ data, save: (payload) => save('tasks', payload) }).then((done) => { if (done) render(); });
  }
  // The tasks about this student, in the same look as Today, each with its comments: shown only when there is one (the "Assign a
  // task" button is at the top).
  function tasksCard() {
    const lastAt = (t) => { const c = t.comments || []; return String(c.length ? c[c.length - 1].at : t.at); };
    // Only the open tasks: a done one is in Notes and history (the owner, 15 Nov 2026). The oldest first, the newest last.
    const tasks = (data.card.tasks || []).filter((t) => !t.done).sort((a, b) => window.Portal.taskPriority(b) - window.Portal.taskPriority(a) || lastAt(b).localeCompare(lastAt(a)));
    // The Simple card: "Tasks" with how many are open, a small red "N new" when someone has written, and "+ Assign a task" as words.
    const c = el('section', 'nc-sec nc-tasks');
    const head = el('div', 'nc-sec-head');
    const open = tasks.length;
    const title = el('h2', '', 'Tasks');
    title.append(el('span', 'nc-count', String(open)));
    head.append(title);
    c.append(head);
    const label = (id) => ((data.taskTeams || []).find((t) => t.id === id) || { label: id }).label;
    const me = (data.me || {}).name || '';
    const unread = data.taskUnread || {};
    const fresh = Object.values(unread).reduce((n, x) => n + x, 0);
    if (fresh) title.append(el('span', 'nc-new', `${fresh} new`));
    if (data.can.assign) headActs(head).append(h('button', { class: 'nc-link', type: 'button', onclick: assignTask }, '+ Assign a task'));
    const list = el('div', 'td-list');
    c.append(list);
    // No open task: the section stays, as on the approved board, with one quiet line.
    if (!tasks.length) list.append(el('p', 'nc-empty', 'No open tasks.'));
    tasks.forEach((t) => {
      const forMe = (data.can.myTeams || []).includes(t.team) || (t.team === 'head' && (data.me || {}).role === 'admin');
      const mine = data.can.removeAnyTask || forMe;
      const had = (t.route || []).some((x) => (data.can.myTeams || []).includes(x) || (x === 'head' && (data.me || {}).role === 'admin'));
      const reload = async () => { data = await api('/api/cards/' + encodeURIComponent(id)); render(); };
      // An agent (answer 84): it replies on every task, marks done a task NIEC gave it (the "Mark as done?" window first, answer 8) and
      // removes a request it gave while NIEC has not finished it. It never reschedules, edits or reassigns a task.
      if (data.can.agent) {
        list.append(window.Portal.taskCard(t, {
          rowId: id, me, fold: true, teams: data.taskTeams || [], stage: data.student.stage, unread: unread[t.id] || 0, today: data.today,
          canWrite: true, mayTick: Boolean(t.forMe), canChange: false, student: null,
          fromName: t.forMe ? (t.by || 'NIEC') : 'You', toName: t.forMe ? 'you' : 'NIEC',
          actions: [t.given && !t.done && ['Remove the task', async () => { if (await window.NiecUI.confirm('Its updates go with it. Notes and history keeps a line saying who removed it.', { title: 'Remove this task?', danger: true, confirmText: 'Remove' })) { await save(`tasks/${t.id}/delete`, {}, 'Task removed'); render(); } }, true]],
          onTick: async (done, folded, finish) => { await save(`tasks/${t.id}`, { done, ...(finish ? { finish } : {}) }, done ? window.Portal.cheer() : 'Marked as not done'); await folded; data = await api('/api/cards/' + encodeURIComponent(id)); render(); },
          onChanged: reload,
        }));
        return;
      }
      list.append(window.Portal.taskCard(t, {
        rowId: id, me, fold: true, teams: data.taskTeams || [], stage: data.student.stage, unread: unread[t.id] || 0, today: data.today,
        canWrite: !data.can.readOnly && (mine || t.by === me || had), mayTick: mine, canChange: !data.can.readOnly && (Boolean(data.can.removeAnyTask) || t.by === me), // the tag: whoever gave it, Admin or the Manager
        student: null, fromName: t.by === me ? 'You' : t.by || 'Someone', toName: forMe && t.team === 'head' ? 'you' : label(t.team),
        actions: [
          // Reassign (the team it is with, whoever gave it, Admin and the Manager) and Remove.
          !t.done && !data.can.readOnly && (mine || t.by === me) && ['Reschedule', async () => { if (await window.Portal.scheduleTask(t, { rowId: id, today: data.today })) { say('Rescheduled. It waits under Later on Today.'); reload(); } }],
          (data.can.removeAnyTask || t.by === me) && ['Edit the task', async () => { if (await window.Portal.editTask(t, { rowId: id, stage: data.student.stage })) { say('Task updated. The team is told.'); reload(); } }],
          !data.can.readOnly && (mine || t.by === me) && ['Reassign to another team', async () => { if (await window.Portal.handOn(t, { rowId: id, teams: data.handTeams || [] })) { say('Reassigned'); reload(); } }],
          (data.can.removeAnyTask || t.by === me) && ['Remove the task', async () => { if (await window.NiecUI.confirm('Its updates go with it. Notes and history keeps a line saying who removed it.', { title: 'Remove this task?', danger: true, confirmText: 'Remove' })) { await save(`tasks/${t.id}/delete`, {}, 'Task removed'); render(); } }, true],
        ],
        onTick: async (done, folded, finish) => { await save(`tasks/${t.id}`, { done, ...(finish ? { finish } : {}) }, done ? window.Portal.cheer() : 'Marked as not done'); await folded; data = await api('/api/cards/' + encodeURIComponent(id)); render(); },
        onChanged: reload,
      }));
    });
    return c;
  }



  // The Student source is shown in the Profile and changed in Edit profile (the owner, 22 Nov 2026). Kept for the key handlers.
  let editingOrigin = false;

  // ---- Notes (replace the Remarks column of the sheet) ----
  // A note is a note (the owner, 14 Nov 2026): no kinds to choose (phone call, office visit, message); notes kept with a kind
  // before still show, all simply as notes. Notes are about the student (IELTS booked, the CAS result, money ready); the talk with
  // a team about a piece of work is in the comments of its task.
  let noteDraft = '';
  let tlLastSeen = null; // when this person last opened this student ('' the first time), read once when the card opens
  // A note being written is kept in this browser until it is added, so closing the card or the window never loses it.
  const draftKey = () => `sr360Draft:${(data && data.me && data.me.name) || ''}:${id}`;
  // N starts a note (when nothing is being typed and no window is open), as a quick key in Apple's apps.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'n' || e.ctrlKey || e.metaKey || e.altKey) return;
    const a = document.activeElement;
    if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
    if (document.querySelector('dialog[open], .p-dialog')) return;
    const box = document.querySelector('.sc-tl-input');
    if (box) { e.preventDefault(); box.focus(); box.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  });
  // Web addresses, email addresses and phone numbers in what was written open with one click.
  const LINKABLE = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]|www\.[^\s<>"]+[^\s<>".,;:!?)\]]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\+?977[\s-]?9\d{9}|\b9[678]\d{8}\b)/g;
  function linked(text) {
    const out = []; const t = String(text || ''); let i = 0; let m;
    LINKABLE.lastIndex = 0;
    while ((m = LINKABLE.exec(t))) {
      if (m.index > i) out.push(t.slice(i, m.index));
      const v = m[0];
      const a = el('a', 'sc-tl-link', v);
      if (/@/.test(v) && !/^https?:|^www\./.test(v)) a.href = 'mailto:' + v;
      else if (/^[+\d]/.test(v)) a.href = 'tel:' + v.replace(/[^\d+]/g, '');
      else { a.href = /^www\./.test(v) ? 'https://' + v : v; a.target = '_blank'; a.rel = 'noopener'; }
      out.push(a);
      i = m.index + v.length;
    }
    if (i < t.length) out.push(t.slice(i));
    return out;
  }
  // The Timeline (the owner, 21 Nov 2026, the Ledger design): one table, newest first, with When, What, What happened and By. Every
  // event is shown, never cut short and never folded; what can be done to an event (Reopen a done task, Remove a note, Read an email)
  // is in its small "..." menu. What is written stays as it was written.
  let openMenu = null;
  const closeMenu = () => { if (openMenu) { openMenu.remove(); openMenu = null; } };
  document.addEventListener('click', (e) => { if (openMenu && !openMenu.contains(e.target) && !e.target.closest('.lg-more, .nc-doc-change')) closeMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openMenu) { e.stopPropagation(); const back = openMenu.opener; closeMenu(); if (back && back.isConnected) back.focus({ preventScroll: true }); } }, true);
  function moreMenu(cell, items) {
    const b = h('button', { class: 'lg-more', type: 'button', 'aria-haspopup': 'menu', 'aria-label': 'More for this event', title: 'More' }, '...');
    b.addEventListener('click', () => {
      const was = openMenu && openMenu.parentNode === cell;
      closeMenu();
      if (was) return;
      const m = el('div', 'lg-menu'); m.setAttribute('role', 'menu');
      // The keyboard goes back to "..." before the action, so a question it asks gives it back there on Cancel; a save the server refuses
      // has said why already (save()), so it is not also an uncaught error (the deep review of 9 Dec 2026).
      items.forEach(([label, fn, danger]) => { const it = h('button', { class: `lg-menu-item${danger ? ' is-danger' : ''}`, type: 'button', role: 'menuitem' }, label); it.addEventListener('click', () => { closeMenu(); b.focus({ preventScroll: true }); Promise.resolve().then(fn).catch(() => { /* said by save() */ }); }); m.append(it); });
      // By keyboard, as the documents' Change menu (the a11y check of 11 Dec 2026): Escape gave the keyboard back to nowhere (no
      // `opener`), so it fell to the page's top; now Escape and Tab go back to "...", the arrows, Home and End move between the items.
      const all = () => [...m.querySelectorAll('[role="menuitem"]')];
      all().forEach((it) => { it.tabIndex = -1; });
      m.addEventListener('keydown', (e) => {
        const list = all(); const at = list.indexOf(document.activeElement);
        const to = { ArrowDown: (at + 1) % list.length, ArrowUp: (at - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[e.key];
        if (to !== undefined && list.length) { e.preventDefault(); list[to].focus({ preventScroll: true }); return; }
        if (e.key === 'Tab') { closeMenu(); b.focus({ preventScroll: true }); }
      });
      m.opener = b;
      cell.append(m); openMenu = m; b.setAttribute('aria-expanded', 'true');
      new MutationObserver((_, o) => { if (!m.isConnected) { b.setAttribute('aria-expanded', 'false'); o.disconnect(); } }).observe(cell, { childList: true });
      const first = m.querySelector('button'); if (first) first.focus();
    });
    cell.append(b);
  }
  function notes() {
    // The Simple card (the owner, 6 Dec 2026): "Notes and history", a box to write a note with Add note, the filters (All, Notes,
    // Tasks, Stages, Messages), then everything newest first on one progress line: a filled green dot for a stage move, a ring for a
    // note, a task or a message, each with a small tag and who and when.
    const wrap = el('section', 'nc-sec lg-timeline nc-history');
    const head = el('div', 'nc-sec-head');
    const title = el('h2', '', 'Notes and history');
    head.append(title);
    wrap.append(head);
    // What is new since this person last opened the student: a small blue dot. Kept in this browser only.
    const meName = (data.me || {}).name || '';
    if (tlLastSeen === null) {
      const key = `sr360Seen:${meName}:${id}`;
      try { tlLastSeen = localStorage.getItem(key) || ''; localStorage.setItem(key, new Date().toISOString()); } catch (e) { tlLastSeen = ''; }
    }
    if (can() || data.can.note) {
      const box2 = el('div', 'lg-compose nc-compose');
      const text = el('textarea', 'nc-input sc-tl-input');
      text.placeholder = 'Write a note';
      text.setAttribute('aria-label', 'Write a note');
      text.maxLength = 4000;
      text.rows = 1;
      text.value = noteDraft;
      const add = h('button', { class: 'nc-btn', type: 'button' }, 'Add note');
      text.addEventListener('input', () => { noteDraft = text.value; try { if (noteDraft.trim()) localStorage.setItem(draftKey(), noteDraft); else localStorage.removeItem(draftKey()); } catch (e) { /* not kept */ } });
      text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add.click(); } });
      add.addEventListener('click', async () => {
        if (!text.value.trim()) { text.focus(); return; }
        add.disabled = true; add.textContent = 'Adding...';
        try {
          await save('notes', { text: text.value, kind: 'note' }, 'Note added');
          noteDraft = ''; try { localStorage.removeItem(draftKey()); } catch (e) { /* nothing kept */ }
          if (historyFilter !== 'all' && historyFilter !== 'note') historyFilter = 'all';
          render();
        } catch (e) { add.disabled = false; add.textContent = 'Add note'; }
      });
      box2.append(text, add);
      wrap.append(box2);
    }
    // Every note, every task event (given, each update, reassigned, moved, done) and every message sent from Follow-up.
    const teamName = (tid) => (((data.taskTeams || []).find((x) => x.id === tid) || {}).label || tid).replace(/\s*\(.*\)$/, '');
    const AUTO = 'Student Recruit 360 (automatic)';
    // A stage moved on and a call with no answer are written by Student Recruit 360 (the owner, 21 Nov 2026) and shown as such.
    const events = data.card.notes.map((n) => ({ kind: n.by === AUTO ? 'auto' : n.kind === 'stage' ? 'stage' : n.kind === 'try' ? 'try' : 'note', at: n.at, by: n.by, text: n.text, note: n }));
    (data.card.tasks || []).forEach((t) => {
      const tag = window.Portal.tagOf(t, data.student.stage);
      // Given to the team it was given to: a task reassigned since is with another team now (its first hand-on says where it started).
      const firstHand = (t.comments || []).find((c) => c && c.handoff && c.handoff.from);
      events.push({ kind: 'task', at: t.at, by: t.by, label: 'Task given', lead: `Given to ${teamName(firstHand ? firstHand.handoff.from : t.team)}`, ref: t.text, text: '', tag, tid: t.id, given: true });
      (t.comments || []).forEach((c) => {
        if (c.handoff) events.push({ kind: 'task', at: c.at, by: c.by, label: 'Reassigned', lead: `${teamName(c.handoff.from)} to ${teamName(c.handoff.to)}`, ref: t.text, text: c.text || '', tid: t.id });
        else if (c.schedule) events.push({ kind: 'task', at: c.at, by: c.by, label: 'Moved', lead: c.schedule.to ? `Moved to ${window.Portal.dayLabel(c.schedule.to, data.today)}` : 'Moved back to today', ref: t.text, text: c.text || '', tid: t.id });
        else if (c.text) events.push({ kind: 'update', at: c.at, by: c.by, label: 'Task update', ref: t.text, text: c.text, tid: t.id });
      });
      if (t.done && t.doneAt) events.push({ kind: 'done', at: t.doneAt, by: t.doneBy, label: 'Task done', ref: t.text, text: '', task: t, tid: t.id });
    });
    (data.card.messages || []).forEach((m) => {
      const label = m.channel === 'whatsapp' ? 'WhatsApp' : m.status === 'sent' ? 'Email sent' : m.status === 'failed' ? 'Email not sent' : 'Email prepared';
      events.push({ kind: 'message', at: m.at, by: m.by, label, lead: m.subject || m.template || '', text: '', message: m });
    });
    events.sort((x, y) => String(y.at).localeCompare(String(x.at)));
    // A stage moved (a person's "Moved to ..." note, or Student Recruit 360's "Stage moved to ...") is its own kind on the line.
    const isMove = (e) => e.kind === 'stage' || (e.kind === 'auto' && /Stage moved to /.test(String(e.text || '')));
    const group = (e) => (isMove(e) ? 'stage' : ['note', 'auto', 'try'].includes(e.kind) ? 'note' : e.kind === 'message' ? 'message' : 'task');
    const present = new Set(events.map(group));
    if (historyFilter !== 'all' && !present.has(historyFilter)) historyFilter = 'all';
    const remark = data.student.remarks && data.student.remarks !== data.card.autoRemark ? data.student.remarks : '';
    const shown = events.filter((e) => historyFilter === 'all' || group(e) === historyFilter);
    if (events.length) {
      const seg = el('div', 'nc-chips');
      seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Show');
      [['all', 'All'], ['note', 'Notes'], ['task', 'Tasks'], ['stage', 'Stages'], ['message', 'Messages']].filter(([k]) => k === 'all' || present.has(k)).forEach(([k, label]) => {
        // "All" counts the earlier remark too (the QA review of 6 Dec 2026), as "Notes" does.
        const withRemark = remark && (k === 'all' || k === 'note') ? 1 : 0;
        const n = (k === 'all' ? events.length : events.filter((e) => group(e) === k).length) + withRemark;
        const b = h('button', { class: 'nc-chip', type: 'button', 'aria-pressed': String(historyFilter === k), title: `${n} ${n === 1 ? 'entry' : 'entries'}` }, label);
        b.addEventListener('click', () => { historyFilter = k; render(); });
        seg.append(b);
      });
      wrap.append(seg);
    }
    const pad = (n) => String(n).padStart(2, '0');
    const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const todayIso = isoOf(new Date());
    // "Admin, 9 Sep 2026, 2:20 pm" (Today and Yesterday by name), the clock as everywhere else on the card (Portal.when).
    const whenText = (at) => {
      const d = new Date(at);
      if (Number.isNaN(d.getTime())) return String(at || '');
      const iso = isoOf(d);
      const ago = Math.round((Date.parse(todayIso + 'T00:00:00Z') - Date.parse(iso + 'T00:00:00Z')) / 86400000);
      // Another day as Portal.when writes it ("19 Sep 2026", where the browser's own short month is "Sept").
      if (ago !== 0 && ago !== 1) return window.Portal.when(at);
      return `${ago === 0 ? 'Today' : 'Yesterday'}, ${window.Portal.dateText(d, 'en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })}`;
    };
    const KIND = { note: 'Note', auto: 'Automatic', update: 'Task update', done: 'Task done', stage: 'Stage', try: 'No answer' };
    const shownVal = (v) => { const t = String(v || ''); return isoDay(t) ? day(t) : t; };
    const itemFor = (e) => {
      const nc = e.kind === 'note' && e.note && Array.isArray(e.note.changes) && e.note.changes.length ? e.note.changes : null;
      const move = isMove(e);
      const li = el('li', `nc-tl-item is-${move ? 'move' : e.kind}`);
      const rail = el('span', 'nc-tl-rail'); rail.append(el('span', 'nc-tl-dot'));
      const body = el('div', 'nc-tl-body');
      const top = el('div', 'nc-tl-top');
      const what = el('div', 'nc-tl-what');
      // As on the approved board: one line with the main words and its tag right after them, then any detail on a quieter line.
      // A stage move as written ("Moved to Payment Stage"), a note as written, a task by its own words ("Given to Mock Team" under it).
      const line = el('div', 'nc-tl-line');
      const main = el('span', 'nc-tl-main');
      const extra = [];
      const textP = () => { const p2 = el('p', 'nc-tl-text'); p2.append(...linked(e.text)); return p2; };
      if (e.ref) { main.append(e.ref); if (e.lead) extra.push(el('span', 'nc-tl-lead', e.lead)); if (e.text) extra.push(textP()); }
      else if (nc) {
        main.append(e.note.undo ? 'Put back' : 'Details changed');
        const list = el('div', 'nc-diff');
        // Money the same way everywhere (the owner, 5 Dec 2026): "£2,500.00", no "(£)" in the label; a long list shows its first 3 lines
        // with "Show N more" for the rest.
        const SHOWN = 3;
        nc.forEach((c, i) => {
          const isMoney = /\(£\)\s*$/.test(String(c.label || ''));
          const m = (v) => { const x = Number(String(v).replace(/[£,\s]/g, '')); return isMoney && String(v).trim() !== '' && Number.isFinite(x) ? pounds(x) : v; };
          const from = m(shownVal(c.from)); const to = m(shownVal(c.to));
          const label = isMoney ? String(c.label).replace(/\s*\(£\)\s*$/, '') : String(c.label || '');
          const row = el('div', 'nc-diff-row');
          row.append(el('span', 'nc-diff-l', `${label}: `), from && to ? `${from} \u2192 ${to}` : to || `${from} removed`);
          if (i >= SHOWN) row.hidden = true;
          list.append(row);
        });
        if (nc.length > SHOWN) {
          const more = h('button', { class: 'nc-link nc-diff-more', type: 'button' }, `Show ${nc.length - SHOWN} more`);
          more.addEventListener('click', () => { list.querySelectorAll('.nc-diff-row[hidden]').forEach((x) => { x.hidden = false; }); more.remove(); });
          list.append(more);
        }
        extra.push(list);
      } else if (e.text) { main.append(...linked(e.text)); if (e.lead) extra.unshift(el('span', 'nc-tl-lead', e.lead)); }
      else main.append(e.lead || e.label || '');
      const tag = move ? 'Stage' : nc ? (e.note.undo ? 'Change undone' : 'Details changed') : KIND[e.kind] || e.label || '';
      // The tag names the kind of line; when the line's own words already say it ("Details changed" twice), it is left out.
      line.append(main);
      if (tag && tag !== main.textContent) line.append(el('span', `nc-tl-tag is-${move ? 'move' : e.kind}`, tag));
      what.append(line, ...extra);
      top.append(what);
      if (tlLastSeen && String(e.at) > tlLastSeen && e.by !== meName) { li.classList.add('is-unseen'); line.append(el('span', 'nc-new', 'New')); }
      const more = el('div', 'nc-tl-more');
      const items = [];
      if (e.message && e.message.channel === 'email') items.push(['Read the email', () => readMessage(e.message)]);
      const mayReopen = e.task && !data.can.readOnly && (data.can.removeAnyTask || (data.can.myTeams || []).includes(e.task.team) || (e.task.team === 'head' && (data.me || {}).role === 'admin'));
      if (mayReopen) items.push(['Reopen the task', async () => {
        const how = await window.Portal.reopenDialog(e.task);
        if (!how) return;
        const r = await save(`tasks/${e.task.id}`, { done: false, finish: how }, 'Reopened');
        if (r && r.undone && r.undone.length) say(`Reopened. Put back: ${r.undone.join('; ')}${r.left && r.left.length ? `. ${r.left.join('; ')}` : ''}`);
        data = await api('/api/cards/' + encodeURIComponent(id)); render();
      }]);
      let n = e.note;
      // An agent's note is written as "Name, Agent" (answer 84): its writer may remove it too.
      if (n && data.can.agent && String(n.by || '').startsWith(meName + ', ')) n = { ...n, by: meName };
      if (n && !data.can.readOnly && (n.by === meName || data.can.removeAnyNote)) items.push(['Remove the note', async () => { if (await window.NiecUI.confirm('The note disappears from Notes and history.', { title: 'Remove this note?', danger: true, confirmText: 'Remove' })) { await save('notes/' + n.id + '/delete', {}, 'Note removed'); render(); } }, true]);
      if (items.length) { moreMenu(more, items); top.append(more); }
      const by = el('div', 'nc-tl-by', `${e.kind === 'auto' ? 'Student Recruit 360' : e.by || 'Someone'}, ${whenText(e.at)}`);
      by.title = when(e.at);
      body.append(top, by);
      li.append(rail, body);
      return li;
    };
    const ol = el('ol', 'nc-tl');
    shown.forEach((e) => ol.append(itemFor(e)));
    // The Remarks All Students kept before the card had notes, last on the line.
    if (remark && (historyFilter === 'all' || historyFilter === 'note')) {
      const li = el('li', 'nc-tl-item is-auto');
      const rail = el('span', 'nc-tl-rail'); rail.append(el('span', 'nc-tl-dot'));
      const body = el('div', 'nc-tl-body');
      const top = el('div', 'nc-tl-top');
      const what = el('div', 'nc-tl-what');
      const line = el('div', 'nc-tl-line'); line.append(el('span', 'nc-tl-main', remark), el('span', 'nc-tl-tag is-auto', 'Remark'));
      what.append(line); top.append(what);
      body.append(top, el('div', 'nc-tl-by', 'All Students, earlier'));
      li.append(rail, body); ol.append(li);
    }
    if (!ol.children.length) wrap.append(el('p', 'nc-empty', 'No history yet. Notes, tasks and messages about this student will show here.'));
    else wrap.append(ol);
    return wrap;
  }

  // ---- University options ----
  // The shortlist (the owner, 17 Nov 2026): the courses shortlisted from Universities or added here, numbered 1, 2, 3 in the order to
  // apply. Nothing is typed: the fee, scholarship, deposit and course page come from Universities by themselves. "Share options" (emails these
  // options, a short word so the row stays tidy) and "Assign to the Application Team" open the same windows as on Universities (fact-finder.js): the second asks, for every course,
  // through which partner it goes, and for notes. Up and Down change the order before assigning.
  const refreshCard = async () => { data = await api('/api/cards/' + encodeURIComponent(id)); render(); };
  let sendOrder = null; // option ids not yet sent, in the order chosen on this page
  const studentRef = () => ({ id, name: (data.student && data.student.name) || 'the student', email: (data.student && data.student.row && data.student.row.EMAIL) || '' });
  // Applied to and offers, from Applications, or All Students' own days for a student recorded before (one application).
  function appStats() {
    const o = data.card.options;
    const row = data.student.row || {};
    let submitted = o.filter((x) => x.applied).length; let offers = o.filter((x) => x.offer).length;
    if (!submitted && String(row['APPLICATION SUBMISSION DATE'] || '').trim()) submitted = 1;
    if (!offers && String(row['OFFER RECEIVED DATE'] || '').trim()) offers = 1;
    return { submitted, offers };
  }
  function waitingOptions() {
    const waiting = data.card.options.filter(F.onShortlist);
    const ids = waiting.map((o) => o.id);
    sendOrder = (sendOrder || []).filter((x) => ids.includes(x));
    ids.forEach((x) => { if (!sendOrder.includes(x)) sendOrder.push(x); });
    return sendOrder.map((x) => waiting.find((o) => o.id === x));
  }
  // Version 1.6, task J (the owner, 4 Dec 2026): the applications are changed by those who may change the Application tab (Admin, the
  // Manager, a branch on its own students, the Application Team); the shortlist also by the Follow-up Team on the students it works on
  // (Inquiry, Defer, Hold and Withdrawn: answer 40), who shortlist from Universities. The server gives the answer (shared/teams.js cardTabs `shortlist`).
  const canApp = () => tabEdit('application');
  const canShort = () => (can() || Boolean(data.can.agent)) && Boolean(tabsOf().shortlist); // an agent shortlists on its own students (answer 84)
  // One shortlisted or applied course: its name, university, partner and what Universities says.
  function optionItem(o, waiting) {
    const item = el('li', 'p-chosen-item');
    const i = waiting.indexOf(o);
    // Version 1.6, task J: the shortlist by those who shortlist, the applications by those who may change the Application tab.
    const mayHere = () => (waiting.length ? canShort() : canApp());
    // The university first, the course under it (the owner, 17 Nov 2026: long course names looked packed). An application shows the
    // university's initials in its round badge; the shortlist keeps 1, 2, 3, the order to apply.
    item.dataset.mono = String(o.university || '').replace(/\b(of|the|and|for|at|in)\b/gi, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
    if (i < 0 && isGoingAhead(o)) item.classList.add('is-priority');
    const header = el('header');
    const title = el('div', 'p-chosen-title');
    title.append(el('h3', '', o.university || o.course));
    const courseLine = [o.university ? o.course : '', o.intake, o.level].filter(Boolean).join(' · ');
    if (courseLine) title.append(el('p', 'p-chosen-course', courseLine));
    header.append(title);
    const tools = el('div', 'p-chosen-tools');
    if (mayHere() && i >= 0 && waiting.length > 1 && !data.can.agent) {
      const move = (d) => () => { const j = i + d; if (j < 0 || j >= sendOrder.length) return; [sendOrder[i], sendOrder[j]] = [sendOrder[j], sendOrder[i]]; render(); };
      tools.append(h('button', { class: 'btn btn-sm', type: 'button', 'aria-label': 'Move up', disabled: i === 0, onclick: move(-1) }, '↑'), h('button', { class: 'btn btn-sm', type: 'button', 'aria-label': 'Move down', disabled: i === waiting.length - 1, onclick: move(1) }, '↓'));
    }
    // Taken off the shortlist right here (the owner, 17 Nov 2026: no going back to Universities), until an application is recorded.
    const answered = o.applied || o.offer || o.refused || o.withdrawn || o.skipped;
    // A course already given to the team is answered, not removed; only Admin may still take it off (as the server allows).
    if (mayHere() && o.id && !answered && (!o.sent || isAdminUser())) {
      tools.append(h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => {
        if (o.sent && !(await window.NiecUI.confirm(`Take ${o.university}${o.course ? ` (${o.course})` : ''} off? It was given to the Application Team on ${day(o.sent)}; tell them too.`, { title: 'Take this course off?', danger: true, confirmText: 'Take it off' }))) return;
        try { await save('options/' + o.id + '/delete', {}, 'Taken off the shortlist'); render(); } catch (e) { /* the message is shown */ }
      } }, 'Remove from shortlist'));
    }
    if (mayHere() && i < 0) tools.append(h('button', { class: 'btn btn-sm', type: 'button', onclick: () => updateApplication(o) }, answered ? 'Update' : 'Record submission'));
    // Remove an application typed wrongly (the owner, 2 Dec 2026): a university or course put in by mistake. Admin may remove any;
    // a team only one with no day or answer and not given to the Application Team (the server holds the same rule and says why).
    // Only Update on a university applied to (the owner, 6 Dec 2026: "just give me option to update, remove the remove option").
    header.append(tools);
    item.append(header);
    const sub = el('div', 'p-chosen-sub');
    // The priority university (the one the student goes ahead with, named on All Students): its tag first, chosen above the list.
    if (i < 0 && isGoingAhead(o)) sub.append(el('span', 'p-applied is-priority', 'Priority'));
    if (o.fromSheet) sub.append(el('span', 'p-chosen-partner', 'On All Students'));
    // The partner by its name only (the owner, 21 Nov 2026): "Adventus", "Route2Uni", or the university itself when sent direct; never
    // "Direct" or "B2B".
    if (o.partner) { const pn = el('span', 'p-chosen-partner'); pn.append(el('small', '', 'Partner '), /^direct$/i.test(o.partner) ? (o.university || 'the university') : o.partner); sub.append(pn); }
    if (o.sent && !o.applied) sub.append(el('span', 'p-applied is-sent', `With the Application Team since ${day(o.sent)}, not submitted yet`));
    if (o.applied) sub.append(el('span', 'p-applied', `Submitted ${day(o.applied)}`));
    if (o.offer) sub.append(el('span', 'p-applied is-offer', `${o.offerType ? o.offerType + ' offer' : 'Offer'} ${day(o.offer)}`));
    if (o.refused) sub.append(el('span', 'p-applied is-refused', `Refused ${day(o.refused)}`));
    if (o.withdrawn) sub.append(el('span', 'p-applied is-refused', `Withdrawn ${day(o.withdrawn)}`));
    if (o.skipped) sub.append(el('span', 'p-applied is-refused', `Not submitted (${day(o.skipped)})`));
    if (o.applied && !o.offer && !o.refused && !o.withdrawn) sub.append(el('span', 'p-applied is-sent', 'Waiting for the answer'));
    if (sub.children.length) item.append(sub);
    if (o.reason && (o.refused || o.withdrawn || o.skipped)) item.append(el('p', 'p-muted p-small', `Reason: ${o.reason}`));
    // What Universities says, read only (the owner, 17 Nov 2026: "I don't want to fill any details").
    const facts = el('dl', 'p-chosen-facts');
    [['Tuition fee', o.fee], ['Scholarship', o.scholarship], ['Deposit', o.deposit]].forEach(([k, v]) => { if (v) { const d = el('div'); d.append(el('dt', '', k), el('dd', '', v)); facts.append(d); } });
    if (o.link) { const d = el('div'); const a = el('a', '', 'Course page'); a.href = o.link; a.target = '_blank'; a.rel = 'noopener'; const dd = el('dd'); dd.append(a); d.append(el('dt', '', 'Link'), dd); facts.append(d); }
    if (facts.children.length) item.append(facts);
    if (!o.link && can() && o.universityId) {
      // No link yet: the server looks the course page up and keeps it.
      window.SendToStudent.lookupLink(o).then(async (found) => {
        if (!found) return;
        try { await save('options/' + o.id, { link: found }); o.link = found; } catch (e) { /* shown */ }
      });
    }
    return item;
  }

  // The Application Team records each application here (the owner, 17 Nov 2026): the day it was submitted, then the answer (an offer
  // with its day, or refused or withdrawn with the reason). The same days an Application task records when it is marked done.
  // A course given to the team but not submitted (not eligible ...) is marked Not submitted, with the reason. Each change is also a
  // line in the Timeline, and the first submission and first offer are kept in All Students' own (hidden) columns by the server.
  const RESULTS = [['', 'Waiting for the answer'], ['offer', 'Offer (type not known)'], ['Conditional', 'Conditional offer'], ['Unconditional', 'Unconditional offer'], ['refused', 'Refused'], ['withdrawn', 'Withdrawn'], ['skipped', 'Not submitted']];
  // The answers a person can choose (the owner, 25 Nov 2026): an old application that already says "Offer (type not known)" still shows it, but it is not offered for a new answer.
  const answerChoices = (now) => RESULTS.filter(([v]) => v !== 'offer' || now === 'offer');
  const WITH_REASON = ['refused', 'withdrawn', 'skipped'];
  // What the day is called follows what was chosen: the day the offer was received, the day it was refused, withdrawn or decided.
  const DAY_LABEL = { offer: 'Offer received on', Conditional: 'Offer received on', Unconditional: 'Offer received on', refused: 'Refused on', withdrawn: 'Withdrawn on', skipped: 'Decided on' };
  const setDayLabel = (f, r) => { const l = f.wrap.querySelector('.p-label'); if (l) l.textContent = DAY_LABEL[r] || 'Date'; };
  async function updateApplication(o, { offer: forOffer } = {}) {
    const wasSheet = Boolean(o.fromSheet);
    const sheetItem = o; // what All Students names (its university and course), kept to correct the row if they are changed here
    // 🔴 Version 1.6 (the owner, 4 Dec 2026, answer 24): an application only on All Students is kept in University options when Save is
    // pressed, never on opening the window; Cancel leaves everything as it was (it used to be saved on opening, with timeline notes).
    const sameUni = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const todayIso = data.today || today();
    // The University partner All Students shows for this application, typed by hand as All Students took it before answer 66 (the owner,
    // 8 Dec 2026): only on the application All Students names, for whoever could type it there (can.cols).
    // Answer 70 (as clarified, 9 Dec 2026): Admin, the Manager and the Application Team have the box (can.cols), on every application:
    // the one All Students names keeps its partner there (the column), any other its own (the application's "through ...").
    const partnerHere = mayEdit('UNIVERSITY PARTNER');
    const onSheet = wasSheet || isGoingAhead(o);
    const ownName = (v) => (/^direct$/i.test(String(v || '').trim()) ? o.university || '' : String(v || '').trim());
    const partnerWas = !seesPartnerHere() ? '' : onSheet ? String((data.student.row || {})['UNIVERSITY PARTNER'] || '').trim() : ownName(o.partner);
    const pc = partnerHere ? await partnerChoices().catch(() => null) : null;
    const saved = await dialog(`${o.university}${o.course ? ': ' + o.course : ''}`, (body, close) => {
      const form = el('div', 'p-form');
      // The university and the course can be corrected here too (a wrong name, or a course changed), not only the answer.
      const uniF = field('University', { value: o.university || '', max: 160, required: true, wide: true });
      const courseF = field('Course', { value: o.course || '', max: 240, wide: true });
      const applied = field('Application submitted on', { kind: 'date', value: o.applied || '' });
      const now = o.skipped ? 'skipped' : o.refused ? 'refused' : o.withdrawn ? 'withdrawn' : o.offer ? (o.offerType || 'offer') : '';
      const result = field('Update on the application', { kind: 'select', choices: answerChoices(now), value: now, wide: true });
      const when2 = field('Date', { kind: 'date', value: o.skipped || o.refused || o.withdrawn || o.offer || '' });
      const reason = field('Reason', { wide: true, max: 300, value: o.reason || '', placeholder: 'e.g. Grades below the entry requirement, course full' });
      [applied, when2].forEach((f) => { f.input.max = todayIso; });
      const show = () => { const r = result.input.value; when2.wrap.hidden = !r; reason.wrap.hidden = !WITH_REASON.includes(r); applied.wrap.hidden = r === 'skipped'; setDayLabel(when2, r); };
      // Opened from Next step "Record offer": the answer is the first thing to choose.
      if (forOffer && !now) { setTimeout(() => result.input.focus(), 50); }
      result.input.addEventListener('change', show);
      show();
      // The same fields in the same order as Add application (the overseer, 7 Dec 2026): the day it was submitted, then the update.
      const partnerF = partnerHere ? partnerField(pc, partnerWas, { typed: true, uniOf: () => uniF.input.value }) : null;
      form.append(uniF.wrap, courseF.wrap, ...(partnerF ? [partnerF.wrap] : []), applied.wrap, result.wrap, when2.wrap, reason.wrap);
      const msg = el('div', 'p-msg');
      const foot = el('div', 'p-dialog-foot');
      const ok = h('button', { class: 'btn btn-primary', type: 'button' }, 'Save');
      ok.addEventListener('click', async () => {
        const r = result.input.value; const d = when2.input.value; const a = applied.input.value;
        const fail = (t) => { msg.textContent = t; msg.className = 'p-msg error'; };
        if (r && !a && !['withdrawn', 'skipped'].includes(r)) return fail('Fill in the day the application was submitted.');
        if (r && !d) return fail(r === 'Conditional' || r === 'Unconditional' || r === 'offer' ? 'Fill in the day the offer was received.' : 'Fill in the date.');
        if (a && d && d < a) return fail('The answer cannot come before the application was submitted.');
        if (!uniF.input.value.trim()) return fail('Write the university.');
        if (WITH_REASON.includes(r) && reason.input.value.trim().length < 8) return fail('Write the reason in a few words (at least 8 letters), for example: grades below the entry requirement.');
        ok.disabled = true;
        const offer = ['offer', 'Conditional', 'Unconditional'].includes(r);
        try {
          if (!o.id) {
            // Kept in University options first (with the days All Students has), then updated like any other. Once kept, a second
            // Save after an error updates it instead of keeping it twice.
            const made = await save('options', { university: sheetItem.university, course: sheetItem.course, applied: sheetItem.applied, offer: sheetItem.offer });
            o = (made && made.option) || data.card.options.find((x) => sameUni(x.university) === sameUni(sheetItem.university));
            if (!o || !o.id) throw new Error('This application could not be kept. Refresh the page and try again.');
          }
          await save('options/' + o.id, { university: uniF.input.value.trim(), course: courseF.input.value.trim(), applied: r === 'skipped' ? '' : a, offer: offer ? d : '', offerType: offer && r !== 'offer' ? r : '', refused: r === 'refused' ? d : '', withdrawn: r === 'withdrawn' ? d : '', skipped: r === 'skipped' ? d : '', reason: WITH_REASON.includes(r) ? reason.input.value.trim() : '' }, 'Saved');
          // The application All Students names: a corrected university or course is corrected there too, so it does not appear twice.
          if (wasSheet && data.can.edit && (uniF.input.value.trim() !== sheetItem.university || courseF.input.value.trim() !== (sheetItem.course || ''))) {
            try { await save('sheet', { fields: { 'UNIVERSITY NAME': uniF.input.value.trim(), 'COURSE NAME': courseF.input.value.trim() } }); } catch (e) { /* shown by save */ }
          }
          // A University partner typed or chosen here goes on All Students as typed (after the university, which may bring its own), for
          // the application All Students names; any other application keeps it as its own partner ("Direct" for the university itself).
          const partnerNow = partnerF ? partnerF.input.value.trim() : partnerWas;
          if (partnerF && partnerNow !== partnerWas) {
            if (onSheet) await save('sheet', { fields: { 'UNIVERSITY PARTNER': partnerNow } });
            else await save('options/' + o.id, { partner: sameUni(partnerNow) && sameUni(partnerNow) === sameUni(uniF.input.value) ? 'Direct' : partnerNow }, 'Saved');
          }
          close({ a, offer: offer ? d : '' });
        } catch (e) { fail(e.message); ok.disabled = false; }
      });
      foot.append(h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), ok);
      body.append(form, msg, foot);
    });
    // All Students' own two columns follow by themselves on the server (the first application and the first offer). An application
    // kept from All Students before a failed save and a Cancel shows as kept too.
    if (saved || (wasSheet && o.id)) refreshCard();
  }

  // Remove a university put in by mistake (the owner, 2 Dec 2026). It is asked first and says what goes with it: the days recorded for it,
  // and, when All Students holds the same days or university name, those too (nothing else is touched). The timeline keeps a line.
  async function removeApplication(o) {
    const name = `${o.university || 'This university'}${o.course ? ` (${o.course})` : ''}`;
    const days = [o.applied ? `submitted ${day(o.applied)}` : '', o.offer ? `offer ${day(o.offer)}` : ''].filter(Boolean).join(', ');
    const warn = o.sent && !o.applied ? ' It was given to the Application Team; tell them too.' : '';
    const ok = await window.NiecUI.confirm(`Remove ${name} from this student's applications?${days ? ` Its days (${days}) are removed with it, and All Students no longer shows them.` : ''}${warn} This cannot be undone; add it again with Add application if it was a mistake.`, { title: 'Remove this application?', danger: true, confirmText: 'Remove' });
    if (!ok) return;
    try {
      if (o.fromSheet && !o.id) {
        // Only on All Students so far: kept on the card first, then removed like any other.
        const r = await save('options', { university: o.university, course: o.course, applied: o.applied, offer: o.offer });
        o = (r && r.option) || data.card.options.find((x) => x.university === o.university);
        if (!o) return;
      }
      await save('options/' + o.id + '/delete', {}, 'University removed');
      refreshCard();
    } catch (e) { /* the message is shown */ }
  }

  // The University partner box with its list, shared by Add application, the application's own window and Application details' Edit.
  // Answer 70 as clarified (9 Dec 2026): the partners that represent the university written in the window come first ("Represents ...":
  // Apply through's own partner first, marked), then every other partner (Partner universities and B2B partners, each named for what it
  // is), so any of several partners, or another one, can be chosen. `typed`: a name not on the list may be kept, as All Students took it
  // before answer 66. `uniOf`: the university the window names now. Only the accounts that change the partner get a box.
  function partnerField(pc, value, { required = false, typed = false, uniOf = null } = {}) {
    const partnerF = field('University partner', { value, max: 120, wide: true, required, placeholder: typed ? 'Search, choose or type the university partner' : 'Search or choose the university partner' });
    if (value && isNotPartner(value)) {
      const l = partnerF.wrap.querySelector('label, .p-label'); if (l) l.append(partnerShown(value, ''));
    }
    const picker = pickPartner(partnerF.input, partnerF.wrap, pc, { typed, uniOf });
    partnerF.wrap.append(partnerHint());
    partnerF.names = picker.names;
    partnerF.represents = picker.represents;
    return partnerF;
  }
  // Whether a mouse or finger press is going on (pickPartner's list waits for it to end before closing).
  let pointerDown = false;
  document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
  document.addEventListener('pointerup', () => { setTimeout(() => { pointerDown = false; }, 0); }, true);
  function pickPartner(input, wrap, pc, { typed = false, uniOf = null } = {}) {
    const endedSet = new Set((pc && pc.endedPartners) || []);
    const partnerNames = [...new Set([...((pc && pc.universities) || []), ...((pc && (pc.allPartners || pc.partners)) || [])])];
    const universityNames = new Set((pc && pc.universities) || []);
    let rep = { represents: [], preferred: '', uni: '' };
    // A list inside the window that scrolls by itself, shown only while the box is used: on a click every name (so another of the
    // university's partners can be chosen in place of the one written), while typing the names that match.
    const pick = el('div', 'p-pick'); pick.setAttribute('role', 'listbox'); pick.setAttribute('aria-label', 'University partner'); pick.hidden = true;
    let typing = false;
    const drawPick = () => {
      const q = typing ? input.value.trim().toLowerCase() : '';
      const now = input.value.trim();
      pick.replaceChildren();
      const item = (n, kind) => {
        const b = h('button', { type: 'button', class: 'p-pick-i' + (n === now ? ' is-on' : ''), role: 'option', 'aria-selected': String(n === now) }, n, el('span', 'p-pick-s', ' (' + kind + ')'));
        b.addEventListener('mousedown', (e) => e.preventDefault()); // the box keeps the cursor, so the list does not close before the click lands
        b.addEventListener('click', () => { input.value = n; pick.hidden = true; typing = false; input.dispatchEvent(new Event('change', { bubbles: true })); });
        return b;
      };
      const kindOf = (n) => (universityNames.has(n) ? 'Partner university' : endedSet.has(n) ? 'B2B partner, ended' : 'B2B partner');
      const own = rep.represents.filter((n) => !q || n.toLowerCase().includes(q));
      const others = partnerNames.filter((n) => !rep.represents.includes(n) && (!q || n.toLowerCase().includes(q)));
      if (own.length) {
        pick.append(el('div', 'p-pick-h p-pick-g', 'Represents ' + rep.uni));
        own.forEach((n) => pick.append(item(n, n === rep.preferred ? 'set on Apply through' : n.toLowerCase() === rep.uni.toLowerCase() ? 'direct' : kindOf(n))));
        if (others.length) pick.append(el('div', 'p-pick-h p-pick-g', 'Every other partner'));
      }
      others.forEach((n) => pick.append(item(n, kindOf(n))));
      if (!pick.querySelector('.p-pick-i')) pick.append(el('div', 'p-pick-h', typed ? 'No partner matches: the name as typed is kept.' : 'No partner matches. Add it under Partners first.'));
    };
    // The university's own partners, asked again when the university written in the window changes.
    const loadRep = () => {
      const u = String(uniOf ? uniOf() : '').trim();
      if (u === rep.uni) return;
      representsOf(u).then((r) => { if (String(uniOf ? uniOf() : '').trim() !== u) return; rep = { ...r, uni: u }; if (!pick.hidden) drawPick(); });
    };
    if (uniOf) loadRep();
    input.addEventListener('focus', () => { if (uniOf) loadRep(); typing = false; drawPick(); pick.hidden = false; });
    input.addEventListener('click', () => { if (pick.hidden) { typing = false; drawPick(); pick.hidden = false; } });
    input.addEventListener('input', () => { typing = true; drawPick(); pick.hidden = false; });
    // Closed when the box is left. Left by a press elsewhere in the window (Save, say), it closes when the press ends, not when it
    // starts: closing at once moved what was under the pointer up, and the press missed the button.
    input.addEventListener('blur', () => {
      typing = false;
      if (!pointerDown) { pick.hidden = true; return; }
      document.addEventListener('pointerup', () => { if (document.activeElement !== input) pick.hidden = true; }, { once: true, capture: true });
    });
    // By keyboard (the night review of 8 Dec 2026): ↓ and ↑ go through the list, Enter takes the one marked (or the only match), Escape
    // closes the list and leaves the window open. The box is a combobox, so the window's Enter (its main button) leaves it alone.
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    // A combobox says whether its list is open and which list it is (the a11y check of 11 Dec 2026).
    if (!pick.id) pick.id = 'pp-pick-' + Math.random().toString(36).slice(2, 9);
    input.setAttribute('aria-controls', pick.id);
    input.setAttribute('aria-expanded', 'false');
    new MutationObserver(() => input.setAttribute('aria-expanded', String(!pick.hidden))).observe(pick, { attributes: true, attributeFilter: ['hidden'] });
    input.addEventListener('keydown', (e) => {
      const opts = [...pick.querySelectorAll('.p-pick-i')];
      const at = opts.findIndex((o) => o.classList.contains('is-key'));
      const mark = (i) => { opts.forEach((o, k) => o.classList.toggle('is-key', k === i)); if (opts[i]) opts[i].scrollIntoView({ block: 'nearest' }); };
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (pick.hidden) { drawPick(); pick.hidden = false; return; }
        if (opts.length) mark(at < 0 ? (e.key === 'ArrowDown' ? 0 : opts.length - 1) : (at + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length);
      } else if (e.key === 'Enter' && !pick.hidden) {
        const take = opts[at] || (opts.length === 1 ? opts[0] : null);
        if (take) { e.preventDefault(); take.click(); }
      } else if (e.key === 'Escape' && !pick.hidden) {
        e.preventDefault(); e.stopPropagation(); pick.hidden = true;
      }
    });
    wrap.append(pick);
    return { names: partnerNames, represents: () => rep, reload: loadRep };
  }

  // Add an application that was made outside the portal (the owner, 17 and 24 Nov 2026: the + beside "Universities applied to"): the
  // university, the course and the partner it went through, the day it was submitted and, if it is known, the answer. It is kept in
  // University options like any other application, so Update, the Priority University and the timeline work on it the same way.
  async function addApplication() {
    const todayIso = data.today || today();
    const pc = await partnerChoices().catch(() => null);
    const saved = await dialog('Add an application', (body, close) => {
      const form = el('div', 'p-form');
      const uniF = field('University', { value: '', max: 160, required: true, wide: true, placeholder: 'The university the student applied to' });
      const courseF = field('Course', { value: '', max: 240, wide: true, required: true, placeholder: 'The course applied for' });
      // The university partner is whom the application was submitted to (not the sub agent): our direct universities (Partner Universities) and the B2B partners. Receiving partner, on the student's details, is a different thing: who sent us the student.
      // Answer 70 (as clarified, 9 Dec 2026): the partner is filled by itself from the partner set for the university on Apply through
      // (Admin's first or preferred one), for every team that adds an application: the server fills it when none is sent. Admin, the
      // Manager and the Application Team see it filled here and may choose another; the other teams have no box and never see it.
      const partnerF = mayEdit('UNIVERSITY PARTNER') ? partnerField(pc, '', { typed: true, uniOf: () => uniF.input.value }) : null;
      let autoPartner = '';
      if (partnerF) {
        partnerF.input.placeholder = 'Filled from Apply through once the university is written';
        const fill = () => representsOf(uniF.input.value).then((r) => {
          if (partnerF.input.value.trim() && partnerF.input.value.trim() !== autoPartner) return; // one chosen by hand stays
          partnerF.input.value = r.preferred || ''; autoPartner = partnerF.input.value;
        });
        uniF.input.addEventListener('change', fill);
        uniF.input.addEventListener('blur', fill);
      }
      const applied = field('Application submitted on', { kind: 'date', value: '' });
      const result = field('Update on the application', { kind: 'select', choices: answerChoices(''), value: '', wide: true });
      const when2 = field('Date', { kind: 'date', value: '' });
      const reason = field('Reason', { wide: true, max: 300, value: '', placeholder: 'e.g. Grades below the entry requirement, course full' });
      [applied, when2].forEach((f) => { f.input.max = todayIso; });
      const show = () => { const r = result.input.value; when2.wrap.hidden = !r; reason.wrap.hidden = !WITH_REASON.includes(r); applied.wrap.hidden = r === 'skipped'; setDayLabel(when2, r); };
      result.input.addEventListener('change', show);
      show();
      form.append(uniF.wrap, courseF.wrap, ...(partnerF ? [partnerF.wrap] : []), applied.wrap, result.wrap, when2.wrap, reason.wrap);
      const msg = el('div', 'p-msg');
      const foot = el('div', 'p-dialog-foot');
      const ok = h('button', { class: 'btn btn-primary', type: 'button' }, 'Save');
      ok.addEventListener('click', async () => {
        const r = result.input.value; const d = when2.input.value; const a = applied.input.value;
        const fail = (t) => { msg.textContent = t; msg.className = 'p-msg error'; };
        if (!uniF.input.value.trim()) return fail('Write the university.');
        if (!courseF.input.value.trim()) return fail('Write the course.');
        if (r !== 'skipped' && !a) return fail('Fill in the day the application was submitted.');
        if (r && !d) return fail(r === 'Conditional' || r === 'Unconditional' || r === 'offer' ? 'Fill in the day the offer was received.' : 'Fill in the date.');
        if (a && d && d < a) return fail('The answer cannot come before the application was submitted.');
        if (WITH_REASON.includes(r) && reason.input.value.trim().length < 8) return fail('Write the reason in a few words (at least 8 letters), for example: grades below the entry requirement.');
        ok.disabled = true;
        const offer = ['offer', 'Conditional', 'Unconditional'].includes(r);
        try {
          await save('options', { university: uniF.input.value.trim(), course: courseF.input.value.trim(), ...(partnerF && partnerF.input.value.trim() ? { partner: partnerF.input.value.trim().toLowerCase() === uniF.input.value.trim().toLowerCase() ? 'Direct' : partnerF.input.value.trim() } : {}), applied: r === 'skipped' ? '' : a, offer: offer ? d : '', offerType: offer && r !== 'offer' ? r : '', refused: r === 'refused' ? d : '', withdrawn: r === 'withdrawn' ? d : '', skipped: r === 'skipped' ? d : '', reason: WITH_REASON.includes(r) ? reason.input.value.trim() : '', note: 'Added by hand: applied outside the portal' }, 'Application added');
          close({ a });
        } catch (e) { fail(e.message); ok.disabled = false; }
      });
      foot.append(h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), ok);
      body.append(form, msg, foot);
      setTimeout(() => uniF.input.focus(), 60);
    });
    if (saved) refreshCard();
  }

  // The application the student goes ahead with: the one whose university (and course) All Students names.
  const squashName = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function isGoingAhead(o) {
    const row = data.student.row || {};
    const u = squashName(row['UNIVERSITY NAME']); const c = squashName(row['COURSE NAME']);
    return Boolean(u) && squashName(o.university) === u && (!c || !o.course || squashName(o.course) === c);
  }
  // The applications still going (not refused, withdrawn or left unsubmitted), and how one is named.
  const liveApps = () => data.card.options.filter((o) => o.id && (o.sent || o.applied || o.offer) && !o.refused && !o.withdrawn && !o.skipped);
  const appName = (o) => [o.university, o.course].filter(Boolean).join(', ');
  async function goAhead(o) {
    try {
      const row0 = data.student.row || {};
      const was = { sheet: { 'UNIVERSITY NAME': row0['UNIVERSITY NAME'] || '', 'COURSE NAME': row0['COURSE NAME'] || '' } };
      const now2 = { sheet: { 'UNIVERSITY NAME': o.university || '', 'COURSE NAME': o.course || '' } };
      tookOver(was, await api(`/api/cards/${id}/sheet`, { fields: now2.sheet, seen: was.sheet }));
      savedWithUndo(`Priority: ${o.university}. All Students is updated.`, was, now2);
      refreshCard();
    } catch (e) { say(e.message, true); }
  }

  // ---- an agent's steps (the owner, 10 Dec 2026, answer 84: "step by step, not in a single step") ----
  // 1 Student added, 2 Course shortlisted, 3 Documents uploaded, 4 Application submission requested: each ticked only by what is saved
  // (decision 2: a shortlisted course, an uploaded file, a request task), never by a stage. The next step to do has its button.
  function agentSteps() {
    const st = data.agentSteps || {};
    // Ticked only when every required document type of the Application tab is sent (round 5): until then the step says how many are,
    // "Documents: 1 of 7 sent", never "uploaded" for one file.
    const docs = Boolean(st.documents);
    const need = Number(st.docsNeeded) || 0;
    const docsLabel = docs || !need ? 'Documents uploaded' : `Documents: ${Number(st.docsSent) || 0} of ${need} sent`;
    const steps = [
      ['Student added', true, null],
      ['Course shortlisted', Boolean(st.shortlisted), () => h('a', { class: 'nc-link', href: '/universities?for=' + encodeURIComponent(id), target: '_top' }, 'Find course')],
      // Review 8 (11 Dec 2026): past the Application Stage, or in an intake no longer worked, the documents are not asked for (as "Waiting
      // on you" and Business Development's list say): the step shows its count but is not the next step to press.
      [docsLabel, docs, st.docsAsked === false ? null : () => h('button', { class: 'nc-link', type: 'button', onclick: () => { selectTab('application', { top: true }); const first = view.querySelector('.lg-docs .nc-doc-acts button'); if (first) first.focus({ preventScroll: true }); } }, 'Upload documents')], // round 15: the keyboard goes on to the documents (the card is drawn again)
      ['Application submission requested', Boolean(st.requested), () => requestButton(true)],
    ];
    const box2 = el('section', 'sc-agent-steps');
    box2.setAttribute('aria-label', 'Steps for this student');
    // Round 5: a withdrawn or refused student, or one with the visa, shows where the student stands, not a next step to press.
    // The agent journey (round 12): the owner of an agency is shown where the visa leads, Your earnings.
    if (st.ended) {
      box2.classList.add('is-ended');
      const p = el('p', 'sc-agent-ended', st.ended);
      if (data.can.owner && data.steps && data.steps.visa) { p.append(' '); p.append(h('a', { class: 'nc-link', href: '/agent/commission#agEarn', target: '_top' }, 'See Your earnings')); }
      box2.append(p);
      return box2;
    }
    const list = el('ol', 'sc-agent-step-list');
    let nextShown = false;
    steps.forEach(([label, done, act], i) => {
      const li = el('li', `sc-agent-step${done ? ' is-done' : ''}`);
      const dot = el('span', 'sc-agent-dot');
      if (done) dot.append(icon('check')); else dot.textContent = String(i + 1);
      li.append(dot, el('span', 'sc-agent-step-name', label));
      if (!done && act && !nextShown) { nextShown = true; li.classList.add('is-next'); li.append(act()); }
      list.append(li);
    });
    box2.append(list);
    if (st.requested) box2.append(niecSteps());
    return box2;
  }
  // The agent journey (round 12): once the agent's four steps are done the line went quiet. NIEC's part follows on one line, each ticked
  // only by a saved event (decision 2: a submitted day, an offer day, that a payment, the CAS and the visa are saved; never a stage), with
  // the next one named, so the agent knows what happens next without phoning NIEC. Only what the card already sends (steps, options).
  function niecSteps() {
    // Round 15: with the application All Students holds (answer 68.4, sheetApplication), as the Universities list above shows it: a
    // student submitted and offered on All Students only (Sandip Rai) read "Next: NIEC submits the application" under "Offer 12 Aug".
    const sh = sheetApplication();
    const opts = [...(sh ? [sh] : []), ...(data.card.options || [])].filter((o) => o && !o.refused && !o.withdrawn && !o.skipped);
    const st = data.steps || {};
    const steps = [
      ['Application submitted', opts.some((o) => o.applied) || opts.some((o) => o.offer), 'NIEC submits the application; it shows under Universities.'],
      ['Offer received', opts.some((o) => o.offer), "The university's answer. NIEC saves the offer when it comes."],
      ['Payment made', Boolean(st.paid), "The student's payment to the university. NIEC saves it once it is made."],
      ['CAS issued', Boolean(st.cas), 'NIEC asks the university for the CAS after the payment.'],
      ['Visa received', Boolean(st.visa), 'The student applies for the visa with the CAS; NIEC saves the visa when it comes.'],
    ];
    const wrap = el('div', 'sc-agent-niec');
    wrap.append(el('span', 'sc-agent-niec-h', 'With NIEC:'));
    const ol = el('ol', 'sc-agent-niec-list');
    let next = '';
    steps.forEach(([label, done, what]) => {
      const li = el('li', `sc-agent-niec-step${done ? ' is-done' : ''}`);
      if (done) { const d = el('span', 'sc-agent-dot sm'); d.append(icon('check')); li.append(d); }
      li.append(el('span', '', label));
      if (!done && !next) { next = what; li.classList.add('is-next'); }
      ol.append(li);
    });
    wrap.append(ol);
    if (next) wrap.append(el('p', 'sc-agent-niec-next', `Next: ${next}`));
    return wrap;
  }
  // "Request application submission": the shortlisted courses not asked for yet, chosen with ticks, as one task to NIEC (Admin while
  // Business Development is off, answer 76.7), shown and confirmed before it is sent (answer 8). University and course only (answer 70).
  function requestButton(small) {
    const waiting = ((data.agentSteps || {}).waiting || []);
    const open = waiting.filter((w) => !w.asked);
    const why = !waiting.length ? 'Shortlist a course first: press "Find course".' : !open.length ? 'Every shortlisted course is asked for already: see Tasks.' : '';
    const b = h('button', { class: small ? 'nc-link' : 'nc-btn is-primary', type: 'button', title: why || 'Ask NIEC to submit the application for the shortlisted courses' }, 'Request application submission');
    if (why) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
    b.addEventListener('click', () => { if (!b.disabled) requestSubmission(); });
    if (!why || small) return b;
    const wrap = el('span', 'sc-agent-req');
    wrap.append(b, el('span', 'sc-agent-why', why));
    return wrap;
  }
  async function requestSubmission() {
    const open = ((data.agentSteps || {}).waiting || []).filter((w) => !w.asked);
    if (!open.length) return;
    const sent = await dialog('Request application submission', (body, close) => {
      const intro = el('p', 'p-hint', 'NIEC gets one task with the courses you tick, and submits the applications. You can follow it in Tasks.');
      const list = el('ul', 'sc-agent-pick');
      const boxes = open.map((w) => {
        const li = el('li');
        const lab = el('label');
        const cb = h('input', { type: 'checkbox' });
        cb.checked = true;
        lab.append(cb, el('span', '', w.line));
        li.append(lab);
        list.append(li);
        return { w, cb };
      });
      const note = window.Portal.field('A note for NIEC (optional)', { kind: 'area', max: 600 });
      const msg = el('p', 'p-msg');
      msg.setAttribute('role', 'status');
      const foot = el('div', 'p-dialog-foot');
      const cancel = h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => close() }, 'Cancel');
      const next = h('button', { class: 'btn btn-primary', type: 'button' }, 'Check before sending');
      foot.append(cancel, next);
      body.append(intro, list, note.wrap, msg, foot);
      next.addEventListener('click', () => {
        const chosen = boxes.filter((x) => x.cb.checked).map((x) => x.w);
        if (!chosen.length) { msg.className = 'p-msg error'; msg.textContent = 'Tick at least one course.'; return; }
        // The check (answer 8): exactly what NIEC will read, then Send or Back.
        const words = ['Please submit the application for:', ...chosen.map((w, i) => `${i + 1}. ${w.line}`)].join('\n');
        const check = el('div', 'sc-agent-check');
        check.append(el('p', 'p-hint', 'NIEC will get this task:'));
        const pre = el('pre', 'sc-agent-words', words + (note.input.value.trim() ? `\nThe agent wrote: ${note.input.value.trim()}` : ''));
        check.append(pre);
        const foot2 = el('div', 'p-dialog-foot');
        const back = h('button', { class: 'btn btn-secondary', type: 'button' }, 'Back');
        const send = h('button', { class: 'btn btn-primary', type: 'button' }, 'Send to NIEC');
        foot2.append(back, send);
        const kept = [...body.childNodes];
        body.replaceChildren(check, msg, foot2);
        back.addEventListener('click', () => body.replaceChildren(...kept));
        send.addEventListener('click', async () => {
          send.disabled = true; body.closest('dialog').dataset.busy = '1';
          try {
            await api(`/api/agent/students/${encodeURIComponent(id)}/apply`, { options: chosen.map((w) => w.id), note: note.input.value.trim(), confirmed: true });
            close(true);
          } catch (e) { msg.className = 'p-msg error'; msg.textContent = e.message; send.disabled = false; delete body.closest('dialog').dataset.busy; }
        });
        send.focus();
      });
    });
    if (sent) { say('Sent to NIEC. The request is under Tasks.'); await refreshCard(); }
  }

  function chosenOptions() {
    const box = el('section', 'nc-sub nc-shortlist');
    const head = el('div', 'nc-sec-head');
    const waiting = waitingOptions();
    { const t = el('h2', '', 'Shortlist'); t.append(el('span', 'nc-count', String(waiting.length))); head.append(t); }
    const acts = el('div', 'nc-sec-acts');
    // Straight to Universities with this student already chosen, so the team shortlists without searching for the student again.
    // target _top: from the half card (an iframe on All Students) Universities opens as the whole page, not inside the card.
    if (canShort()) acts.append(h('a', { class: 'nc-link', href: '/universities?for=' + encodeURIComponent(id), target: '_top' }, 'Find course'));
    // Share options: only for those who may change the student, and only the options still open (never a refused, withdrawn or not
    // submitted university under "the options we have shortlisted for you").
    const openOpts = data.card.options.filter((o) => !o.refused && !o.withdrawn && !o.skipped);
    // An agent (answer 84) asks NIEC to submit the applications: one task with the shortlisted courses, confirmed first.
    if (data.can.agent) acts.append(requestButton());
    else if (canShort() && openOpts.length) {
      acts.append(h('button', { class: 'nc-link', type: 'button', title: 'Email these options to the student', onclick: () => window.OptionActions.email(studentRef(), waiting.length ? waiting : openOpts).then((r) => { if (r) refreshCard(); }) }, 'Share options'));
      // A Hold or Withdrawn student is brought back by Admin before the Follow-up Team sends courses on (answer 40): the button says why.
      if (waiting.length && canShort() && data.can.sendCourses === false) acts.append(h('button', { class: 'nc-link', type: 'button', disabled: true, title: 'Ask Admin to bring the student back to Inquiry or Defer first.' }, 'Assign to the Application Team (bring back first)'));
      else if (waiting.length && canShort()) acts.append(h('button', { class: 'nc-btn is-primary', type: 'button', onclick: () => window.OptionActions.assign(studentRef(), waitingOptions()).then((r) => { if (r) { sendOrder = null; refreshCard(); } }) }, 'Assign to the Application Team'));
    }
    if (acts.children.length) head.append(acts);
    box.append(head);
    if (!waiting.length) box.append(el('p', 'nc-empty', data.can.agent ? 'No course shortlisted yet. Press "Find course" to choose the courses for this student.' : 'No course waiting to be assigned.')); // fewer words (the live copy, 6 Dec 2026)
    else { const list = el('ol', 'p-chosen'); waiting.forEach((o) => list.append(optionItem(o, waiting))); box.append(list); }
    return box;
  }

  // The application on All Students (its university, course, days and partner) when the card's applications do not have it yet, or null.
  // Answer 68 (the owner, 9 Dec 2026): for every intake, shown whenever All Students has a University name or a Course name, with or
  // without its days (a September student with only a university and course showed nothing; January students showed theirs). Only shown:
  // nothing is written until Update is saved (decision 3). A course only shortlisted for that university is the one Update then records.
  // The partner comes only to the accounts that see it (the server sends it to them only).
  function sheetApplication() {
    const row = data.student.row || {};
    const squash = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const sheetUni = String(row['UNIVERSITY NAME'] || '').trim();
    const sheetCourse = String(row['COURSE NAME'] || '').trim();
    const iso = (v) => { const t = String(v || '').trim(); const d = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(t); if (d) return d[1]; const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t); return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : ''; }; // month first, as the sheet keeps it (dashboard-stats.js isoDate)
    if (!sheetUni && !sheetCourse) return null;
    const isApp = (o) => o.sent || o.applied || o.offer || o.refused || o.withdrawn || o.skipped;
    const same = (o) => (sheetUni ? squash(o.university) === squash(sheetUni) : !o.university && squash(o.course) === squash(sheetCourse));
    if (data.card.options.some((o) => isApp(o) && same(o))) return null;
    const applied = iso(row['APPLICATION SUBMISSION DATE']); const offer = iso(row['OFFER RECEIVED DATE']);
    const partner = String(row['UNIVERSITY PARTNER'] || '').trim();
    const shortlisted = data.card.options.find((o) => o.id && same(o));
    const base = shortlisted ? { ...shortlisted } : { id: '' };
    return { ...base, fromSheet: true, university: sheetUni, course: sheetCourse || base.course || '', applied: base.applied || applied, offer: base.offer || offer, ...(partner ? { partner: F.plainPartner && /^direct\b/i.test(partner) ? 'Direct' : partner } : {}) };
  }

  // Applications (the owner, 17 Nov 2026): every university the student was assigned to or applied to, with the course, the day it
  // was submitted and the answer, so one look shows where the student has applied and holds an offer. A student can apply to many.
  function applicationsList() {
    const apps = data.card.options.filter((o) => o.sent || o.applied || o.offer || o.refused || o.withdrawn || o.skipped);
    // The application on All Students (its university, course and days) when University options does not have it yet: shown too, and
    // its Update keeps it in University options from then on.
    const fromSheet = sheetApplication();
    if (fromSheet) apps.unshift(fromSheet);
    // The Simple card (the owner, 6 Dec 2026): "Universities" with Find course and Add application as words; one line per university:
    // the star (the priority university, chosen by pressing it), the university with "Priority", the course and the partner under it,
    // and on the right the days (Submitted, Offer) with Update.
    const box = el('section', 'nc-sub nc-apps');
    const head = el('div', 'nc-sec-head');
    head.append(el('h2', '', 'Universities'));
    const acts = headActs(head);
    if (canShort() && !waitingOptions().length) acts.append(h('a', { class: 'nc-link', href: '/universities?for=' + encodeURIComponent(id), target: '_top' }, 'Find course'));
    if (canApp()) { acts.append(h('button', { class: 'nc-link', type: 'button', title: 'Add an application made outside the portal', onclick: () => addApplication() }, 'Add application')); warmPartnerChoices(); }
    box.append(head);
    // Version 1.6, fix round 2: the hint names only the buttons this account has (the Follow-up Team shortlists; a view-only card has none).
    if (!apps.length) {
      // An application given as a task ("Assign a task", Application) is not on this list: say so, so "Nothing assigned yet" does not
      // read as if it were lost (fresh eyes, 8 Dec 2026: a branch gave one and the card said nothing was assigned).
      const asked = [...new Set((data.card.tasks || []).filter((t) => !t.done && t.tag === 'application' && t.app && t.app.university).map((t) => t.app.university))];
      const hint = asked.length ? `Nothing assigned here yet. An application task is open for ${asked.join(', ')}: see Tasks.` : (canApp() ? 'Nothing assigned yet. Shortlist with "Find course", then press "Assign to the Application Team", or press Add application for one made outside the portal.'
        // The agent journey (round 12): once the submission is asked for, the hint no longer asks for it again.
        : data.can.agent ? ((data.agentSteps || {}).requested ? 'No application submitted yet. NIEC has your request (see Tasks); each application shows here once NIEC submits it.' : 'No application yet. Shortlist with "Find course", upload the documents, then press "Request application submission".')
        : canShort() ? 'Nothing assigned yet. Shortlist with "Find course", then press "Assign to the Application Team".' : 'Nothing assigned yet.');
      box.append(el('p', 'nc-empty', hint)); return box;
    }
    const order = (o) => (isGoingAhead(o) ? -1 : o.offer ? 0 : o.applied && !o.refused && !o.withdrawn ? 1 : o.sent && !o.applied && !o.skipped ? 2 : 3);
    const list = el('ol', 'nc-app-list');
    apps.slice().sort((a, b) => order(a) - order(b) || Number(a.rank || 99) - Number(b.rank || 99)).forEach((o) => list.append(appRow(o)));
    box.append(list);
    return box;
  }
  function appRow(o) {
    const pri = isGoingAhead(o);
    const live = liveApps().includes(o);
    const r = el('li', `nc-app${pri ? ' is-priority' : ''}`);
    const mayStar = canApp() && live && !pri;
    const star = h('button', { class: `nc-star${pri ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(pri), 'aria-label': pri ? 'The priority university' : 'Make this the priority university', title: pri ? 'The priority university (named on All Students)' : mayStar ? 'Make this the priority university' : '', disabled: !mayStar });
    star.append(icon('star'));
    if (mayStar) star.addEventListener('click', () => goAhead(o));
    const words = el('div', 'nc-app-words');
    const name = el('div', 'nc-app-name', o.university || o.course);
    if (pri) name.append(el('span', 'nc-app-pri', 'Priority'));
    words.append(name);
    // The partner by its name only (the owner, 21 Nov 2026): "through Adventus", or "direct" when sent to the university itself.
    const partner = o.partner ? (/^direct$/i.test(o.partner) ? 'direct' : `through ${o.partner}`) : '';
    const course = [o.university ? o.course : '', partner, o.fromSheet && !data.can.agent ? 'on All Students' : ''].filter(Boolean).join(', ');
    // The amber sign beside a partner marked "Not a partner" (answer 68), for the accounts that see the partner.
    if (course) { const line = el('div', 'nc-app-course'); line.append(o.partner && isNotPartner(o.partner) ? partnerShown(o.partner, course) : course); words.append(line); }
    if (o.reason && (o.refused || o.withdrawn || o.skipped)) words.append(el('div', 'nc-app-course', `Reason: ${o.reason}`));
    const right = el('div', 'nc-app-right');
    let dates = el('div', 'nc-app-dates');
    const line = (text, cls) => dates.append(el('div', `nc-app-date ${cls || ''}`.trim(), text));
    if (o.sent && !o.applied && !o.skipped) line(`With the Application Team since ${day(o.sent)}`, 'is-quiet');
    if (o.applied) line(`Submitted ${day(o.applied)}`);
    if (o.offer) line(`${o.offerType ? o.offerType + ' offer' : 'Offer'} ${day(o.offer)}`, 'is-good');
    if (o.refused) line(`Refused ${day(o.refused)}`, 'is-bad');
    if (o.withdrawn) line(`Withdrawn ${day(o.withdrawn)}`, 'is-bad');
    if (o.skipped) line(`Not submitted (${day(o.skipped)})`, 'is-bad');
    if (o.applied && !o.offer && !o.refused && !o.withdrawn) line('Waiting for the answer', 'is-quiet');
    // An agent reads the application's status history instead (round 2, research idea 6), newest first: only what is saved (decision 2).
    if (data.can.agent) dates = appHistory(o, pri);
    right.append(dates);
    const answered = o.applied || o.offer || o.refused || o.withdrawn || o.skipped;
    if (canApp()) right.append(h('button', { class: 'nc-link', type: 'button', onclick: () => updateApplication(o) }, answered ? 'Update' : 'Record submission'));
    // Remove an application typed wrongly (the owner, 2 Dec 2026): Admin may remove any; a team only one with no day or answer and not
    // given to the Application Team (the server holds the same rule and says why).
    // Only Update on a university applied to (the owner, 6 Dec 2026: "just give me option to update, remove the remove option").
    r.append(star, words, right);
    return r;
  }
  // An application's status history for an agent (round 2, AGENT-PORTAL-RESEARCH.md idea 6): the saved events newest first, each with its
  // day (Shortlisted, With NIEC's Application Team, Submitted, Offer, Refused, Withdrawn); for the student's own application (the
  // priority one, named on All Students) also Payment made, CAS issued and Visa received or refused, without their days (the agent never
  // reads those days, as on its Dashboard). Never a stage alone (decision 2).
  function appHistory(o, pri) {
    const box = el('ol', 'nc-app-dates sc-app-history');
    box.setAttribute('aria-label', `Status history of ${o.university || o.course || 'this application'}`);
    const ev = [];
    const add = (at, words, cls) => { if (at) ev.push({ at: String(at).slice(0, 10), words, cls }); };
    add(o.addedAt, 'Shortlisted', 'is-quiet');
    add(o.sent, 'With NIEC\'s Application Team', 'is-quiet');
    add(o.applied, 'Submitted', '');
    add(o.offer, o.offerType ? `${o.offerType} offer` : 'Offer', 'is-good');
    add(o.refused, 'Refused', 'is-bad');
    add(o.withdrawn, 'Withdrawn', 'is-bad');
    add(o.skipped, 'Not submitted', 'is-bad');
    ev.sort((a, b) => b.at.localeCompare(a.at));
    const own = (pri || o.fromSheet) && data.saved ? data.saved : {};
    const undated = [own.visa && ['Visa received', 'is-good'], own.refused && ['Visa refused', 'is-bad'], own.cas && ['CAS issued', 'is-good'], own.paid && ['Payment made', 'is-good']].filter(Boolean);
    undated.forEach(([words, cls]) => box.append(el('li', `nc-app-date ${cls}`.trim(), words)));
    ev.forEach((e) => box.append(el('li', `nc-app-date ${e.cls}`.trim(), `${e.words} ${day(e.at)}`)));
    if (o.applied && !o.offer && !o.refused && !o.withdrawn && !undated.length) box.prepend(el('li', 'nc-app-date is-quiet', 'Waiting for the university\'s answer'));
    return box;
  }
  // University options (the owner, 17 Nov 2026): the Shortlist (courses waiting to be assigned, with Find course, which opens the
  // whole university page with this student chosen, and Assign to the Application Team), then Applications: every university assigned
  // or applied to, with the course, the day it was submitted and the answer (offer, refused or withdrawn with the reason).
  function optionsTab() {
    const wrap = el('div', 'nc-apps-wrap');
    // The student card is the same for everyone; who may shortlist differs. The Application Team does not shortlist, so it sees only the applications.
    const appTeamOnly = (data.can.myTeams || []).length > 0 && (data.can.myTeams || []).every((t) => t === 'application');
    if (appTeamOnly || !waitingOptions().length) wrap.append(applicationsList()); else wrap.append(chosenOptions(), applicationsList());
    return wrap;
  }

  async function readMessage(m) {
    try {
      const r = await api(`/api/cards/${id}/messages/${m.id}`);
      dialog(m.subject || m.template, (body, close) => {
        body.append(el('p', 'p-muted p-small', `To ${m.to || ''}, ${when(m.at)}, by ${m.by}`), el('pre', 'p-wa-preview', r.text || '(the words were not kept)'), el('div', 'p-dialog-foot'));
        body.lastChild.append(h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Close'));
      }, { wide: true });
    } catch (e) { say(e.message, true); }
  }

  function select(name) {
    if (name === 'options' && currentTab !== 'application') selectTab('application');
    else if (TAB_LIST.some(([t]) => t === name)) { selectTab(name, { top: true }); return; }
    const sec = view.querySelector('.' + (SECTIONS[name] || SECTIONS.details));
    if (sec) sec.scrollIntoView({ block: 'start' });
    history.replaceState(null, '', location.pathname + location.search + '#' + name);
  }

  // Details that do not add up (the owner, 16 Nov 2026), right under the student's name: each says what is wrong. Correct it with
  // Edit above (or the sheet), or press "It is correct" once checked, and it leaves the list (and Today's "Details to check").
  function checksBox() {
    const box = el('section', 'sc-checks');
    const head = el('div', 'sc-checks-head');
    const ic = el('span', 'sc-checks-ico'); ic.append(icon('alert'));
    const t = el('h2', '', 'Details to check');
    t.append(el('span', 'sc-checks-count', String(data.checks.length)));
    head.append(ic, t);
    const list = el('ul');
    data.checks.forEach((c) => {
      const li = el('li');
      li.append(el('span', 'sc-checks-text', c.text));
      // A stage past a step whose day is missing: the day is filled in right here, in the Payment, CAS and visa window.
      if (/^stage-no-date:/.test(c.key) && tabEdit(({ paid: 'payment', cas: 'cas' })[c.key.split(':')[1]] || 'visa')) li.append(h('button', { class: 'btn btn-sm', type: 'button', onclick: () => fillDay(c.key) }, 'Fill in the day'));
      if (can()) {
        const b = h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => {
          try {
            await morph(b, () => save('checks', { key: c.key }), { busy: 'Saving…', done: 'Checked' });
            li.classList.add('is-leaving');
            await new Promise((r) => setTimeout(r, calm() ? 0 : 380));
            data = await api('/api/cards/' + encodeURIComponent(id)); say('Marked as checked'); render();
          } catch (e) { /* shown */ }
        } });
        b.append(icon('check', 'sc-btn-ico'), 'It is correct');
        li.append(b);
      }
      list.append(li);
    });
    // (The full check of version 1.6, finding 13: the card has Edit profile and each tab's Edit, no "Edit details". The open-tasks check
    // is put right by finishing the tasks, so it gets no "correct it" line.)
    if (data.checks.some((c) => !/^ended-tasks:/.test(c.key))) box.append(head, list, el('p', 'sc-checks-foot', 'Wrong? Correct it with Edit on the tab it belongs to, or on All Students.'));
    else box.append(head, list);
    return box;
  }
  // ---- fewer clicks (the owner, 17 Nov 2026) ----
  // Working through a list ("Work through them"): "3 of 12" with Previous and Next, and the [ and ] keys, so the next
  // student opens without going back to the list.
  function queue() {
    try {
      const q = JSON.parse(sessionStorage.getItem('sr360Queue') || 'null');
      if (!q || !Array.isArray(q.ids)) return null;
      const at = q.ids.indexOf(id);
      return at === -1 ? null : { ...q, at };
    } catch (e) { return null; }
  }
  function queueBar() {
    const q = queue();
    if (!q || embedded) return null;
    const bar = el('nav', 'p-queue');
    bar.setAttribute('aria-label', 'Students in this list');
    const go = (i) => { location.href = '/student?id=' + encodeURIComponent(q.ids[i]); };
    const prev = h('button', { class: 'btn btn-sm', type: 'button', disabled: q.at === 0, onclick: () => go(q.at - 1), title: 'The student before ( [ )' }, '‹ Previous');
    const next = h('button', { class: 'btn btn-primary btn-sm', type: 'button', disabled: q.at === q.ids.length - 1, onclick: () => go(q.at + 1), title: 'The next student ( ] )' }, 'Next ›');
    const where = el('div', 'p-queue-where');
    where.append(el('b', '', `${q.at + 1} of ${q.ids.length}`), el('span', '', q.label || ''));
    bar.append(h('a', { class: 'p-queue-back', href: q.back || '/today' }, 'Back to the list'), where, el('span', 'p-queue-gap'), prev, next);
    if (!queueBar.keys) {
      queueBar.keys = true;
      document.addEventListener('keydown', (e) => {
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName) || document.querySelector('dialog[open]')) return;
        const cur = queue(); if (!cur) return;
        if (e.key === ']' && cur.at < cur.ids.length - 1) go(cur.at + 1);
        if (e.key === '[' && cur.at > 0) go(cur.at - 1);
      });
    }
    return bar;
  }
  // One tap to reach the student: call, WhatsApp or email (no Copy number, the owner, 17 Nov 2026), in the main card under the name.
  function contactBar() {
    const s = data.student;
    const wa = F.whatsappNumber(s.phone);
    if (!s.phone && !s.email) return null;
    const bar = el('div', 'sc-reach nc-reach');
    // The Simple card: each is a plain outlined button with its icon and its word (Call, WhatsApp, Email).
    const btn = (cls, ico, text, attrs) => { const a = h('a', { class: `nc-btn ${cls}`, ...attrs }); a.append(icon(ico), text); return a; };
    // Call rings the student from the person's own phone, as WhatsApp does (phone-link.js); with no phone connected it says how.
    if (s.phone) bar.append(btn('is-call', 'phone', 'Call', { href: 'tel:' + String(s.phone).replace(/[^\d+]/g, ''), onclick: (e) => { if (!window.PhoneLink || !wa) return; e.preventDefault(); window.PhoneLink.call({ id, number: wa, name: s.name }); } }));
    if (wa) bar.append(btn('is-wa', 'whatsapp', 'WhatsApp', { href: 'https://wa.me/' + wa, target: '_blank', rel: 'noopener', onclick: (e) => { e.preventDefault(); window.Portal.whatsapp(wa, s.name, '', id); } }));
    if (s.email) bar.append(btn('is-mail', 'mail', 'Email', { href: 'mailto:' + s.email }));
    return bar;
  }
  // The next thing the sheet needs for this student, done right here: one day to pick and Save, or the passport details to add.
  function nextStep() {
    if (!can()) return null;
    const s = data.student;
    const row = s.row || {};
    const iso = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
    const applied = iso(row['APPLICATION SUBMISSION DATE']);
    const pp = profile();
    let step = null;
    if (String(row['LANGUAGE TEST DATE'] || '').trim() === 'Test Date') step = { title: 'Pick the language test day', why: 'No test day yet', col: 'LANGUAGE TEST DATE', label: 'Test date' };
    // The application and the offer are recorded per university, under Applications (the owner, 17 Nov 2026).
    else if (s.stage === 'Application Stage' && !applied && data.card.options.some((o) => o.sent && !o.applied && !o.skipped)) step = { title: 'Record the applications', why: 'The day each university was applied to', apps: true, act: 'Record submission', pick: () => { const w = data.card.options.filter((o) => o.sent && !o.applied && !o.skipped); return w.length === 1 ? w[0] : null; } };
    else if (applied && !iso(row['OFFER RECEIVED DATE']) && ['Application Stage', 'Mock Stage'].includes(s.stage)) {
      const waited = Math.max(0, Math.round((Date.parse(data.today || today()) - Date.parse(applied)) / 86400000));
      // The one application waiting for its answer may be only on All Students (fresh eyes, 8 Dec 2026: the button said "Open Applications"
      // and the offer took two more clicks); its window is the same as its Update in Universities, saved only on Save (answer 24).
      step = { title: 'Record the offer', why: `Applied ${day(applied)}, ${waited} ${waited === 1 ? 'day' : 'days'} ago`, apps: true, act: 'Record offer', pick: () => { const sh = sheetApplication(); const w = [...(sh ? [sh] : []), ...data.card.options].filter((o) => (o.id || o.fromSheet) && o.applied && !o.offer && !o.refused && !o.withdrawn && !o.skipped); return w.length === 1 ? w[0] : null; } };
    } else if (s.stage && !['Inquiry', 'Visa Issued', ...F.LOST_STAGES].includes(s.stage) && (!pp.dob || !pp.passportNo || !pp.address)) {
      const gone = [['date of birth', pp.dob], ['passport number', pp.passportNo], ['address', pp.address]].filter(([, v]) => !v).map(([k]) => k);
      step = { title: 'Add the passport details', why: `Missing: ${gone.join(', ')}`, edit: true };
    }
    // Only a step this account may do (the overnight live check, 11 Dec 2026: the Mock Team, which cannot change the Application tab,
    // was offered "Record offer"): applications need the Application tab's edit, the passport details the Profile's, a day its column.
    const ed = (data.tabs && data.tabs.edit) || {};
    if (step && step.apps && ed.application === false) step = null;
    else if (step && step.edit && ed.profile === false) step = null;
    else if (step && step.col && Array.isArray(data.can.cols) && !data.can.cols.includes(step.col)) step = null;
    if (!step) return null;
    const box = el('section', 'sc-next');
    const ic = el('span', 'sc-next-ico'); ic.append(icon('arrow'));
    const words = el('div', 'sc-next-words');
    words.append(el('span', 'sc-eyebrow', 'Next step'), el('b', '', step.title), el('span', 'sc-next-why', step.why));
    const act = el('div', 'sc-next-act');
    // One university to record: the button does it at once; several: it opens Applications to choose.
    const one = step.apps ? step.pick() : null;
    if (one) act.append(h('button', { class: 'btn btn-primary', type: 'button', onclick: () => updateApplication(one, { offer: step.act === 'Record offer' }) }, step.act));
    else if (step.apps) act.append(h('button', { class: 'btn btn-primary', type: 'button', onclick: () => select('options') }, 'Open Applications'));
    else if (step.edit) act.append(h('button', { class: 'btn btn-primary', type: 'button', onclick: () => editProfile({ missing: true }) }, 'Add them'));
    else {
      const input = h('input', { type: 'date', 'aria-label': step.label });
      input.max = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      if (step.col === 'LANGUAGE TEST DATE') input.removeAttribute('max'); // a test can be booked ahead
      if (step.min) input.min = step.min;
      const ok = h('button', { class: 'btn btn-primary', type: 'button', disabled: true }, 'Save');
      input.addEventListener('change', () => { ok.disabled = !input.value; });
      input.addEventListener('input', () => { ok.disabled = !input.value; });
      ok.addEventListener('click', async () => {
        ok.disabled = true;
        try {
          const was = { sheet: { [step.col]: (data.student.row || {})[step.col] || '' } };
          tookOver(was, await api(`/api/cards/${encodeURIComponent(id)}/sheet`, { fields: { [step.col]: input.value }, seen: { [step.col]: was.sheet[step.col] } }));
          data = await api('/api/cards/' + encodeURIComponent(id));
          render();
          savedWithUndo(`Saved: ${step.label.toLowerCase()} ${day(input.value)}`, was, { sheet: { [step.col]: input.value } });
        } catch (e) { say(e.message, true); ok.disabled = false; }
      });
      act.append(input, ok);
    }
    box.append(ic, words, act);
    return box;
  }

  // A student recorded before the days were kept per university: All Students' own application and offer days belong to the
  // university named there, so its line under Applications shows them (Update then keeps them on that university).
  function sheetDaysOnOptions() {
    const row = data.student.row || {};
    const squash = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    // Only for a student recorded before the days were kept per university (no university has its own day yet).
    if (data.card.options.some((x) => x.applied || x.offer)) return;
    const o = data.card.options.find((x) => squash(x.university) && squash(x.university) === squash(row['UNIVERSITY NAME']));
    if (!o) return;
    const iso = (v) => { const t = String(v || '').trim(); return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : ''; };
    if (!o.applied && !o.skipped && iso(row['APPLICATION SUBMISSION DATE'])) o.applied = iso(row['APPLICATION SUBMISSION DATE']);
    if (!o.offer && !o.refused && iso(row['OFFER RECEIVED DATE'])) o.offer = iso(row['OFFER RECEIVED DATE']);
  }
  // The card keeps its proportions at any browser zoom (the owner, 24 Nov 2026): the width it was designed for (about 1480 CSS px, the
  // usual laptop) is scaled to the space there is, so zooming out does not stretch it and zooming in does not make the text huge and the
  // card long. It never goes below 85% (text stays readable); narrower than that the two columns stack (see student-look.css).
  const openDiffs = new Set(); // the change lists a person has opened, kept across a re-render
  const CARD_REF_WIDTH = 1480;
  // `width`: the space measured before the card was drawn into it (render), so the new card is laid out once, at its zoom, instead
  // of once at 100% (measuring it straight after drawing) and once more at its zoom. The page always keeps room for its scroll bar
  // (scrollbar-gutter: stable in theme.css), so the space is the same before and after.
  function fitCard(width) {
    // The Simple card (6 Dec 2026) is drawn at the sizes of its approved design and lays itself out by width (simple-card.css), so it
    // is not zoomed; the error notice (no #view.nc) still is.
    if (view.classList.contains('nc')) { [...view.children].forEach((c) => { c.style.zoom = ''; }); return; }
    const w = width || view.clientWidth;
    if (!w) return;
    const z = Math.min(1.5, Math.max(0.85, w / CARD_REF_WIDTH));
    // The slim bar is not zoomed itself (its top offset under the Close bar must stay 60px); its inside is.
    // The sheet of design 4E (6 Dec 2026) keeps the sizes of its design; a notice (a student that cannot be opened) is fitted as before.
    [...view.children].forEach((c) => { const t = c.classList.contains('sc-mini') ? c.firstElementChild : c; if (!t) return; t.style.zoom = c.classList.contains('sc-sheet') ? '' : String(Math.round(z * 1000) / 1000); });
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => requestAnimationFrame(() => fitCard())).observe(view); /* the next frame: resizing inside the notice made Safari report an error */
  function render() {
    view.classList.add('nc'); document.body.classList.add('nc-page'); // the Simple card (simple-card.css)
    sheetDaysOnOptions();
    document.title = `${data.student.name} · Student · Student Recruit 360`;
    const keepY = window.scrollY;
    const fitWidth = view.clientWidth; // read with the scroll position: the page is laid out once for both
    const frag = document.createDocumentFragment();
    const q = queueBar(); if (q) frag.append(q);
    const heroEl = hero();
    frag.append(heroEl);
    // Answer 84: a deferred student's card says so on top, on every tab.
    if (data.deferral) { const b = el('div', 'nc-note sc-deferred'); b.setAttribute('role', 'note'); b.append(icon('calendar', 'sc-deferred-ico'), el('span', '', F.deferBanner(data.deferral))); frag.append(b); }
    if (!tabsOf().tabs.includes(currentTab)) currentTab = 'profile';
    if (canApp()) warmPartnerChoices(); // Add application and the application's Edit open without waiting (speed, 6 Dec 2026)
    // Next step and Details to check (only when there is something) sit under the tabs, a soft grey line each.
    let top = [];
    { const n = nextStep(); const cb = (data.checks || []).length ? checksBox() : null;
      if (n && cb) {
        cb.hidden = !openChecks;
        const chip = h('button', { class: 'nc-link sc-checks-chip', type: 'button', 'aria-expanded': String(openChecks) });
        chip.append(`${data.checks.length} ${data.checks.length === 1 ? 'detail' : 'details'} to check`);
        chip.addEventListener('click', () => { openChecks = cb.hidden; cb.hidden = !openChecks; chip.setAttribute('aria-expanded', String(openChecks)); });
        const act = n.querySelector('.sc-next-act'); if (act) act.prepend(chip); else n.append(chip);
      }
      top = [n, cb].filter(Boolean); }
    const panel = el('div', 'nc-body');
    panel.id = 'sc-panel';
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', `sc-tab-${currentTab}`);
    if (data.can.agent) panel.append(agentSteps());
    // Business Development (answer 76.4): it watches the agents' students, writes notes and gives tasks, and changes nothing else (round 3:
    // the card said "View only" above the note box it can use).
    else if (!can() && data.can.watch) { const vo = el('div', 'nc-note sc-viewonly'); vo.setAttribute('role', 'note'); vo.append(icon('eye', 'sc-viewonly-ico'), el('span', '', 'You follow this agent\'s student: write a note or give a task. The teams change the details and the stage.')); panel.append(vo); }
    else if (!can()) { const vo = el('div', 'nc-note sc-viewonly'); vo.setAttribute('role', 'note'); vo.append(icon('eye', 'sc-viewonly-ico'), el('span', '', 'View only: this card can be read, not changed, from your account.')); panel.append(vo); }
    panel.append(...top, ...tabCards(currentTab, tasksCard(), notes()));
    frag.append(tabStrip(), panel);
    view.replaceChildren(frag);
    fitCard(fitWidth);
    // On a narrow screen the tabs scroll sideways: the tab open is brought into view in the strip (only sideways, the page stays put).
    { const strip = view.querySelector('.nc-tabs'); const on = strip && strip.querySelector('[aria-selected="true"]');
      if (on && strip.scrollWidth > strip.clientWidth) { const a = strip.getBoundingClientRect(); const b = on.getBoundingClientRect(); strip.scrollLeft += (b.left + b.width / 2) - (a.left + a.width / 2); }
      // When the strip scrolls, the side with more tabs fades out, so it is seen that there are more (the full check of version 1.6).
      if (strip) {
        strip.sr360Edges = () => { const more = strip.scrollWidth > strip.clientWidth + 1; strip.classList.toggle('has-more-left', more && strip.scrollLeft > 2); strip.classList.toggle('has-more-right', more && strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 2); };
        strip.addEventListener('scroll', strip.sr360Edges, { passive: true });
        strip.sr360Edges();
        if (!tabEdgesWatched) { tabEdgesWatched = true; window.addEventListener('resize', () => { const s2 = view.querySelector('.nc-tabs'); if (s2 && s2.sr360Edges) s2.sr360Edges(); }); }
      } }
    if (keepY) window.scrollTo(0, keepY); // at the top it stays at the top (scrolling there made the browser lay the new card out at once)
    focusForm();
    interactions();
    if (firstDraw) { firstDraw = false; const want = location.hash.slice(1); if ((SECTIONS[want] && want !== 'details') || TAB_LIST.some(([t]) => t === want && t !== 'profile')) select(want); }
  }

  // Keys for the card (the owner, 20 Nov 2026), when nothing is being typed and no window is open: N a note (above), E Edit details,
  // A Assign a task, 1 and 2 the tabs, ? the list of keys. Ctrl+K (quick search) and the arrow keys (the next student) are kept.
  // Version 1.6, task J: 1 to 6 open the tabs (Profile to Visa, as many as the account sees); ← and → on the tabs move between them.
  const KEYS = [['N', 'Write a note'], ['E', 'Edit profile'], ['A', 'Assign a task'], ['1 … 6', 'Open a tab: Profile, Application, Mock, Payment, CAS, Visa'], ['← →', 'On the tabs: the tab before or after; elsewhere: the student before or after (from All Students)'], ['Ctrl K', 'Quick search'], ['?', 'These shortcuts']];
  document.addEventListener('keydown', (e) => {
    if (!data || e.ctrlKey || e.metaKey || e.altKey) return;
    const a = document.activeElement;
    if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
    if (document.querySelector('dialog[open], .p-dialog') || editingHero || editingOrigin || editingField) return;
    const k = e.key.toLowerCase();
    if (k === 'e' && can()) { e.preventDefault(); editProfile(); }
    else if (k === 'a' && data.can.assign) { e.preventDefault(); assignTask(); }
    else if (/^[1-6]$/.test(k)) { const t = shownTabs()[Number(k) - 1]; if (t) { e.preventDefault(); selectTab(t[0], { top: true, focus: true }); } }
    else if (e.key === '?') {
      e.preventDefault();
      dialog('Shortcuts for this card', (body, close) => {
        const list = el('dl', 'sc-keys');
        KEYS.forEach(([key, what]) => { const d = el('div'); const dt = el('dt'); key.split(' ').forEach((x) => dt.append(el('kbd', '', x))); d.append(dt, el('dd', '', what)); list.append(d); });
        const foot = el('div', 'p-dialog-foot');
        foot.append(h('button', { class: 'btn btn-primary', type: 'button', onclick: () => close() }, 'Got it'));
        body.append(list, foot);
      });
    }
  });

  // An open form inside the card (Edit details, the source): Escape cancels it, as Cancel does (the owner, 20 Nov 2026: one way out
  // everywhere), and the cursor starts in its first box.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !(editingHero || editingOrigin || editingField) || document.querySelector('dialog[open], .p-dialog[open]')) return;
    e.preventDefault(); editingHero = false; editingOrigin = false; editingField = ''; render();
  });
  const focusForm = () => { if (!(editingHero || editingOrigin || editingField)) return; const f = view.querySelector('.sc-source.is-editing select, .sc-source.is-editing input'); if (f && document.activeElement !== f) { f.focus({ preventScroll: true }); if (f.select && f.type !== 'date') f.select(); } };
  // ---- solid, not floating (the owner, 21 Nov 2026: "it should feel like a hard rock, not like flowing in a river") ----
  // Nothing slides or fades in: everything is simply there.
  function interactions() {
    view.querySelectorAll('.sc-tl-item, .sc-tl-list, .p-chosen-item').forEach((x) => x.classList.add('is-seen'));
  }
  async function start() {
    if (!id) { view.replaceChildren(el('div', 'p-card', 'Choose a student from the sheet first.')); return; }
    try {
      const [d, l] = await Promise.all([api('/api/cards/' + encodeURIComponent(id)), api('/api/card-lists')]);
      data = d; lists = l;
      try { noteDraft = localStorage.getItem(draftKey()) || ''; } catch (e) { /* none kept */ }
      render();
    } catch (e) {
      view.replaceChildren(h('div', { class: 'p-card' }, el('h1', 'p-error-title', 'This student cannot be opened'), el('p', '', e.message), h('a', { class: 'btn', href: '/students' }, 'Back to All Students')));
      // Fitted like the card itself (fitCard, above). Without this the notice was drawn at two sizes from one opening to the next:
      // fitted when the server's answer came before the page's first fit, at its plain size when it came after (the fit had then gone
      // to the grey placeholder the notice replaces, and nothing fitted again until the window changed size).
      fitCard();
    }
  }
  window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (data && (SECTIONS[t] || TAB_LIST.some(([x]) => x === t))) select(t); });
  start();
})();
