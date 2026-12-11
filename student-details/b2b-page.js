// B2B Partners and Agents (one page script for both, chosen by data-kind on the body). Admin and the Manager edit them; since answer 72
// (10 Dec 2026) no other account opens Partners (partner-access.js), so 'setup' (the Application Team) and 'team' are no longer sent;
// `data.access` says which ('full', 'setup', 'commission' or 'team').
// Answer 72: an opened B2B partner shows its logo, Website, About, How to submit, offices, Current intakes and Agreements (partner-panel.js).
//   B2B Partners: the businesses you send applications to (they hold the direct agreement with a university). Each row has its portal
//   link, and the partner's panel shows how to submit (the portal and its login, or the email) ready to copy.
// Version 1.6 (the owner, answer 32): a compact list, one row per partner, that opens the partner in a side panel (partners-list.js);
// Admin stops working with a partner (Ended, kept under Past partners, nothing lost) or starts again, and deletes only one added by mistake.
//   Agents: the businesses that send you their students.
// Each has its contacts, the day its agreement started (chosen on a calendar), the commission list of each intake (a link or a PDF)
// and the visas it has brought. No agreement files are uploaded here (the owner, 15 Nov 2026).
(function () {
  const { el, h, api, field, number } = window.Portal;
  const $ = (id) => document.getElementById(id);
  const say = (t, e) => window.NiecUI.toast(t, { type: e ? 'error' : 'success' });
  const KIND = document.body.dataset.kind === 'agents' ? 'agents' : 'b2b';
  const WORD = KIND === 'agents' ? { one: 'agent', a: 'an agent', title: 'Agents' } : { one: 'partner', a: 'a partner', title: 'B2B Partners' };
  const API = '/api/' + KIND;
  // Version 1.2 (the owner, 30 Nov 2026): one or more email addresses (commas, semicolons or spaces between them) count as an email route.
  const ONE_EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
  const EMAIL = { test: (v) => { const parts = String(v || '').split(/[\s,;]+/).filter(Boolean); return parts.length > 0 && parts.every((x) => ONE_EMAIL.test(x)); } };
  // A mailto: address for To and CC ("a@x.com,b@y.com?cc=c@z.com").
  // The words of a field's label (its required mark, if any, stays).
  const setLabel = (f, words) => { const l = f.wrap.querySelector('.p-label, label > span, span'); if (l && l.firstChild && l.firstChild.nodeType === 3) l.firstChild.textContent = words; };
  const mailtoOf = (to, cc) => `mailto:${String(to || '').split(/[\s,;]+/).filter(Boolean).join(',')}${cc ? `?cc=${encodeURIComponent(String(cc).split(/[\s,;]+/).filter(Boolean).join(','))}` : ''}`;
  let data = null;
  // 'setup': the Application Team sets B2B partners up (details, how to submit, contacts) but not the commission, files or notes.
  const settingUp = () => data && data.access === 'setup';
  const viewer = () => data && data.access && data.access !== 'full' && data.access !== 'setup';
  // Admin edits everything; the Application Team opens the partner and changes only how to submit; everyone else looks.
  const open = (id, o) => view(id, o);

  const stats = (name) => data.performance[String(name).toLowerCase()] || { students: 0, visas: 0, intakes: {} };
  const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  const openLink = (text, href, cls = 'bp-link') => { const a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
  const btn = (cls, label, onClick) => { const b = el('button', cls, label); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; };
  // Small round icon buttons (copy, show the password), each named for screen readers and on hover.
  const ICON = {
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>',
    eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  };
  const iconBtn = (icon, label, onClick) => { const b = btn('bp-icon', '', onClick); b.innerHTML = ICON[icon]; b.title = label; b.setAttribute('aria-label', label); return b; };
  const copy = (value, what) => iconBtn('copy', `Copy the ${what.toLowerCase()}`, async () => { try { await navigator.clipboard.writeText(value); say(`${what} copied`); } catch (e) { say(`Could not copy the ${what.toLowerCase()}`, true); } });
  const initialsOf = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  // A partner's own mark and website (the owner, 10 Dec 2026: the B2B partners' logos taken from their own websites, and their web
  // links on the Partners section), kept in partner-brands.js (answer 72: one list for the pages and the server, with each one's About).
  // Not on the card, so no stored data changes; every other partner keeps its initials.
  const BRANDS = ((window.PartnerBrands && window.PartnerBrands.BRANDS) || []).map((b) => [b.test, b.logo, b.website]);
  const LOGOS = BRANDS.map(([re, file]) => [re, file]);
  const websiteOf = (name) => ((BRANDS.find(([re]) => re.test(String(name || ''))) || [])[2] || '');
  // Answer 83: an agent's own logo (sent with its registration, or uploaded by Admin or the Manager on its card), for those who may see
  // it (the server answers the list to Admin and the Manager only); every other agent keeps its initials.
  let agentLogos = {};
  const avatar = (name, big, id) => {
    const own = KIND === 'agents' && id && agentLogos[id] ? `/api/agents/${id}/papers/logo/${agentLogos[id]}` : '';
    const hit = own ? null : LOGOS.find(([re]) => re.test(String(name || '')));
    if (!hit && !own) return el('span', `bp-avatar${big ? ' is-big' : ''}`, initialsOf(name));
    // QA 8: the initials until the mark has loaded (never an empty box while it is on its way or if it never comes).
    const m = el('span', `bp-avatar${big ? ' is-big' : ''}`, initialsOf(name));
    const img = document.createElement('img');
    img.alt = ''; img.decoding = 'async'; img.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none';
    img.addEventListener('load', () => { if (img.naturalWidth <= 1) { img.remove(); return; } img.removeAttribute('style'); m.classList.add('has-logo'); m.replaceChildren(img); });
    img.addEventListener('error', () => img.remove());
    img.src = own || '/partner-logos/' + hit[1];
    m.append(img);
    return m;
  };
  const PILL = window.PartnersList.PILL; // the colour of each status (partners-list.js)
  // The agreement start as the calendar needs it (2026-01-01). Older records were typed by hand ("1 Jan 2026", "1/31/2026"): they
  // are read when they can be, so they open on the right day; anything else is kept as it was until a day is chosen.
  function isoDay(v) {
    const s = String(v || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
    if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    if (!/\d{4}/.test(s)) return '';
    const t = new Date(s + ' 12:00');
    return Number.isNaN(t.getTime()) ? '' : `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  }
  // Board R2: "working together since Jun 2025" (the month and year of the agreement's start).
  const started = (p) => {
    if (!p.agreementStart) return '';
    const d = isoDay(p.agreementStart);
    const m = /^(\d{4})-(\d{2})/.exec(d || '');
    return `working together since ${m ? `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1]} ${m[1]}` : window.Portal.day(d || p.agreementStart)}`;
  };
  // The partner just saved: its row glows once when the list comes back.
  let justSaved = '';

  // ---- the list ----
  // Version 1.6 (E1, the owner, answer 32): one row per partner in a compact list (partners-list.js) instead of a large card each, with
  // a search and a status filter at the top; the ones NIEC stopped working with (Ended) under "Past partners". The busiest first (the
  // most visas, then the most students, then by name). Each entry is a partner set up ({ p }) or a name on the sheet not set up yet ({ x }).
  const nameOf = (it) => (it.p || it.x).name;
  const studentsOf = (it) => (it.x ? it.x.students : stats(nameOf(it)).students);
  const busiest = (a, b) => stats(nameOf(b)).visas - stats(nameOf(a)).visas || studentsOf(b) - studentsOf(a) || nameOf(a).localeCompare(nameOf(b));
  const PL = window.PartnersList;
  let list = null;
  // Board R1 (the owner, 6 Dec 2026): Name, Status, How to apply (B2B partners only, kept from 5 Dec), City or country, Agreement,
  // Main contact and Students; the two in the middle give way on a narrow window.
  const COLUMNS = [
    ...(KIND === 'b2b' ? [{ key: 'login', label: 'How to apply' }] : []),
    { key: 'place', label: 'City or country', cls: 'bp-narrow-hide2' },
    { key: 'agreement', label: 'Agreement', cls: 'bp-narrow-hide' },
    { key: 'contact', label: 'Main contact', cls: 'bp-narrow-hide' },
    { key: 'students', label: KIND === 'agents' ? 'Students sent' : 'Students', cls: 'bp-num-col' },
  ];
  function draw() {
    const all = data.partners;
    const sheet = data.onSheet || []; // named in the University Partner column, not set up yet
    // Names marked "Not a partner" stay out of the list (the owner, 15 Nov 2026); a small "N hidden" above the list brings one back.
    const hidden = (data.notPartners || []);
    const hiddenBtn = $('hiddenBtn') || (() => { const b = btn('bp-hidden-btn', '', showHidden); b.id = 'hiddenBtn'; document.querySelector('.bp-tools').append(b); return b; })();
    hiddenBtn.textContent = `${hidden.length} hidden`;
    hiddenBtn.hidden = !hidden.length || viewer();
    // Admin adds a partner or an agent with the button beside the title (the owner, 26 Nov 2026).
    addButton(data.access === 'full');
    if (!list) list = PL.create({ host: $('list'), tools: document.querySelector('.bp-tools'), columns: COLUMNS, what: KIND === 'agents' ? 'agents' : 'partners', none: `No ${WORD.one}s yet.` });
    const items = [...all.map((p) => ({ p })), ...sheet.map((x) => ({ x }))].sort(busiest);
    list.draw(items.map((it) => (it.p ? row(it.p) : sheetRow(it.x))));
  }
  // "Add partner" / "Add agent" (Admin only): the name first, then the new partner opens ready to fill in (its editor, as a university
  // added on Partner Universities does), not the read view where every part said "Not entered yet" and Edit was one more press
  // (fresh eyes, 8 Dec 2026). "Add as partner" from the sheet does the same.
  function addButton(show) {
    let b = $('addBtn');
    // The plus drawn as on board R1, not a typed "+" (Manager QA, 7 Dec 2026).
    if (!b) { b = btn('btn btn-primary bp-add', KIND === 'agents' ? 'Add agent' : 'Add partner', addOne); b.insertAdjacentHTML('afterbegin', '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" style="vertical-align:-3px;margin-right:6px"><path d="M12 5v14M5 12h14"/></svg>'); b.id = 'addBtn'; document.querySelector('#listView .p-head').append(b); }
    b.hidden = !show;
  }
  function addOne() {
    window.Portal.dialog(KIND === 'agents' ? 'Add an agent' : 'Add a partner', (body, close) => {
      const name = field(KIND === 'agents' ? 'Company legal name' : 'Partner name', { max: 120, required: true, wide: true, placeholder: KIND === 'agents' ? 'The business that sends you students' : 'The business you apply through' });
      const msg = el('div', 'p-msg');
      const foot = el('div', 'p-dialog-foot');
      const ok = btn('btn btn-primary', 'Add', async () => {
        const value = name.input.value.trim().replace(/\s+/g, ' ');
        // The mistake under the name box (it was a line between the box and the buttons, cut in half by the window's foot line).
        const wrong = (words) => { if (window.NiecUI && window.NiecUI.fieldError) window.NiecUI.fieldError(name.input, words); else { msg.textContent = words; msg.className = 'p-msg error'; } name.input.focus(); };
        if (!value) { wrong('Write the name.'); return; }
        ok.disabled = true;
        try { const made = await api(API, { name: value }); close(); say(`${value} added`); justSaved = made && made.id; await load(); if (made && made.id) edit(made.id); } catch (e) { if (/name|already|full/i.test(e.message)) wrong(e.message); else say(e.message, true); ok.disabled = false; }
      });
      name.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok.click(); } });
      foot.append(btn('btn', 'Cancel', () => close()), ok);
      const form = el('div', 'p-form'); form.append(name.wrap);
      body.append(form, msg, foot);
    });
  }
  // The names marked "Not a partner", each with Show again.
  function showHidden() {
    window.Portal.dialog(`Hidden ${KIND === 'agents' ? 'agents' : 'partners'}`, (body, close) => {
      const list = el('div', 'bp-hidden-list');
      (data.notPartners || []).forEach((n) => {
        const row = el('div', 'bp-hidden-row');
        row.append(el('span', '', n), btn('btn btn-sm', 'Show again', async () => { await api(`${API}/not-partner`, { name: n, undo: true }); close(); load(); }));
        list.append(row);
      });
      const foot = el('div', 'p-dialog-foot'); foot.append(btn('btn', 'Close', () => close()));
      body.append(list, foot);
    });
  }

  // A partner named in the University Partner column but not set up yet: it can be marked as not a B2B partner (it is then hidden here
  // and in the dropdown, and can be shown again), and Admin sets it up in one press (the owner, 26 Nov 2026).
  function sheetRow(x) {
    const st = stats(x.name);
    const notWord = KIND === 'agents' ? 'Not an agent' : 'Not a partner';
    const actions = [btn('btn btn-sm', notWord, async () => {
      // Plain words (the review of 10 Dec 2026: "ARUC is not a B2B partner? It is hidden from the list." read as a question about a fact).
      const ask = KIND === 'agents'
        ? `${x.name} is hidden from this list and from the agent choices. You can show it again.`
        : `${x.name} is hidden from this list and from the partner choices. Students who have it as their University Partner show an amber ⚠ until the right partner is chosen. You can show it again.`;
      if (!(await window.NiecUI.confirm(ask, { title: `Mark ${x.name} as ${KIND === 'agents' ? 'not an agent' : 'not a partner'}?`, confirmText: notWord }))) return;
      await api(`${API}/not-partner`, { name: x.name }); say(`${x.name} hidden`); load();
    })];
    if (data.access === 'full') {
      const add = btn('btn btn-sm btn-primary', KIND === 'agents' ? 'Add as agent' : 'Add as partner', async () => {
        add.disabled = true;
        try { const made = await api(API, { name: x.name }); say(`${x.name} added`); justSaved = made && made.id; await load(); if (made && made.id) edit(made.id); } catch (e) { say(e.message, true); add.disabled = false; }
      });
      actions.push(add);
    }
    return { id: '', name: x.name, avatar: avatar(x.name), sub: 'On the sheet only', status: 'Not set up', pill: 'amber', cells: { students: PL.studentsCell(x.students, st.visas) }, actions };
  }

  function row(p) {
    const st = stats(p.name);
    const k = p.contact || {};
    const actions = [];
    if (p.status === 'Ended' && data.access === 'full') actions.push(PL.againButton(API, p, async () => { justSaved = p.id; await load(); }));
    // Board R1: Edit on the row for Admin and the Manager (straight to the form); the row itself opens the partner (board R2).
    const canEdit = !viewer() && !settingUp();
    actions.push(btn('btn btn-sm bp-open', canEdit ? 'Edit' : 'Open', () => (canEdit ? edit(p.id) : open(p.id))));
    return {
      id: p.id, name: p.name, avatar: avatar(p.name, false, p.id), status: p.status, pill: PILL[p.status] || 'amber', ended: p.status === 'Ended', glow: p.id === justSaved,
      sub: p.status === 'Ended' ? PL.endedLine(p) : '',
      cells: { place: p.city, agreement: PL.agreementText(isoDay(p.agreementStart) || p.agreementStart, isoDay(p.agreementEnd) || p.agreementEnd), login: KIND === 'b2b' ? PL.loginCell(p) : null, contact: PL.contactCell(k, p.contactCount), students: PL.studentsCell(st.students, st.visas) },
      search: [k.name, k.email, k.phone].filter(Boolean).join(' '),
      actions, open: () => open(p.id),
    };
  }

  // How to submit an application through the partner, ready to use from the list: one "Open portal" button, then the username and
  // the password each on its own line with a copy button (and an eye to show the password).
  function submitBox(p) {
    const box = el('div', 'bp-submit');
    const line = (label, value, ...buttons) => { const d = el('div', 'bp-submit-line'); const b = el('span', 'bp-submit-btns'); b.append(...buttons); d.append(el('span', 'bp-submit-label', label), value, b); return d; };
    if (p.applyPortal) {
      const top = el('div', 'bp-submit-top');
      top.append(openLink('Open portal \u2197', p.applyPortal, 'bp-portal'), copy(p.applyPortal, 'Link'));
      box.append(top);
      if (p.applyUser) box.append(line('Username', el('code', 'bp-value', p.applyUser), copy(p.applyUser, 'Username')));
      if (p.applyPassword) {
        const dots = '\u2022'.repeat(10);
        const shown = el('code', 'bp-value', dots);
        const peek = iconBtn('eye', 'Show the password', () => { const showing = shown.textContent !== dots; shown.textContent = showing ? dots : p.applyPassword; peek.classList.toggle('is-on', !showing); peek.title = showing ? 'Show the password' : 'Hide the password'; peek.setAttribute('aria-label', peek.title); });
        box.append(line('Password', shown, peek, copy(p.applyPassword, 'Password')));
      } else if (p.loginHidden) {
        // The login is held back from this account (the Mock Team, a branch ...): the eye says so instead of showing it.
        const locked = iconBtn('eye', 'Show the password', () => window.NiecUI.toast('You do not have access to the portal login.', { type: 'error' }));
        locked.classList.add('is-locked');
        box.append(line('Password', el('code', 'bp-value bp-locked', '\u2022'.repeat(10)), locked));
      }
    } else if (p.applyEmail) {
      const top = el('div', 'bp-submit-top');
      const w = el('a', 'bp-portal', 'Write email \u2197'); w.href = mailtoOf(p.applyEmail, p.applyCc);
      top.append(w);
      box.append(top, line('To', el('code', 'bp-value', p.applyEmail), copy(p.applyEmail, 'To')));
      if (p.applyCc) box.append(line('CC', el('code', 'bp-value', p.applyCc), copy(p.applyCc, 'CC')));
    } else box.append(el('div', 'bp-none', 'Not entered yet')); // on the partner's own page; a card says it in its one line
    return box;
  }

  // ---- one partner, in numbered steps ----
  function step(n, title, help) {
    const s = el('section', 'bp-step');
    const head = el('div', 'bp-step-head');
    const words = el('div'); words.append(el('h3', '', title)); if (help) words.append(el('p', '', help));
    head.append(el('span', 'bp-num', String(n)), words);
    s.append(head);
    return s;
  }
  function grid(cls, ...nodes) { const g = el('div', 'p-form ' + cls); nodes.forEach((n) => g.append(n)); return g; }
  function repeater(cols, items, addLabel) {
    const node = el('div');
    const box = el('div', 'bp-rows');
    const rows = [];
    const add = (item) => {
      const r = el('div', 'bp-row');
      const inputs = {};
      cols.forEach(([k, label, ph]) => { const f = field(label, { value: item[k], placeholder: ph, max: 500 }); inputs[k] = f.input; r.append(f.wrap); });
      r.append(btn('bp-remove', 'Remove', () => { r.remove(); rows.splice(rows.indexOf(inputs), 1); }));
      rows.push(inputs); box.append(r);
    };
    items.forEach(add);
    node.append(box, btn('btn btn-sm bp-add-row', '+ ' + addLabel, () => add({})));
    return { node, rows, values: () => rows.map((i) => Object.fromEntries(Object.entries(i).map(([k, x]) => [k, x.value]))) };
  }
  function commissionEditor(id, p) {
    const node = el('div');
    const box = el('div', 'bp-rows');
    const rows = [];
    const intakes = data.intakes || [];
    const add = (item) => {
      const r = el('div', 'bp-row');
      const intake = field('Intake', { kind: 'select', choices: intakes, value: item.intake || data.currentIntake || '' });
      const link = field('Link (optional)', { value: item.link, placeholder: 'https://…', max: 500 });
      const st = { fileId: item.fileId || '' };
      const fileLine = el('div', 'p-field');
      const showFile = () => {
        const a = (p.agreements || []).find((x) => x.id === st.fileId);
        fileLine.replaceChildren(el('span', 'p-label', 'PDF'), a ? openLink(a.name, `${API}/${id}/files/${a.id}?open=1`) : el('span', 'p-muted', 'None uploaded'));
      };
      showFile();
      const pick = el('input'); pick.type = 'file'; pick.accept = '.pdf,.png,.jpg,.jpeg'; pick.setAttribute('aria-label', 'Upload the commission PDF');
      pick.addEventListener('change', async () => {
        const f = pick.files && pick.files[0]; if (!f) return;
        try {
          const res = await fetch(`${API}/${id}/files?name=${encodeURIComponent(f.name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: f });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || 'Could not upload it.');
          p.agreements = j.agreements; st.fileId = j.agreements[j.agreements.length - 1].id; showFile(); say('Uploaded. Save to keep it for this intake.');
        } catch (e) { say(e.message, true); }
      });
      // The browser's own "Choose File, No file chosen" is hidden behind one plain button.
      const upLabel = el('label', 'btn btn-sm bp-upload');
      upLabel.append(document.createTextNode('Upload PDF'), pick);
      const rec = { intake, link, st };
      r.append(intake.wrap, link.wrap, fileLine, upLabel, btn('bp-remove', 'Remove', () => { r.remove(); rows.splice(rows.indexOf(rec), 1); }));
      rows.push(rec); box.append(r);
    };
    (p.commissions || []).forEach(add);
    node.append(box, btn('btn btn-sm bp-add-row', '+ Add an intake', () => add({})));
    return { node, rows, values: () => rows.map((x) => ({ intake: x.intake.input.value, link: x.link.input.value, fileId: x.st.fileId, note: '' })) };
  }
  // Before a save: every box the server would refuse (or, before, drop without a word) gets a short red line under it, and nothing is
  // sent until they are right (the error-states review of 7 Dec 2026). The server checks the same (b2b.js partnerProblem).
  const LINK = /^https?:\/\/[^\s<>"']+$/i;
  const looksLikeLink = (v) => { let x = String(v || '').trim(); if (!/^[a-z][a-z0-9+.-]*:/i.test(x) && /^[\w-]+(\.[\w-]+)+(:\d+)?([/?#].*)?$/.test(x)) x = 'https://' + x; try { const u = new URL(x); return /^https?:$/.test(u.protocol) && u.hostname.includes('.'); } catch (e) { return false; } };
  function wrongBoxes({ apply, applyCc, contacts, commissions }) {
    const wrong = [];
    const mark = (input, words) => { wrong.push(input); if (window.NiecUI && window.NiecUI.fieldError) window.NiecUI.fieldError(input, words); };
    if (apply) {
      const v = apply.input.value.trim();
      if (v && !EMAIL.test(v) && !looksLikeLink(v)) mark(apply.input, 'Write a web address (https://…) or one or more email addresses.');
      if (v && EMAIL.test(v) && applyCc && applyCc.input.value.trim() && !EMAIL.test(applyCc.input.value.trim())) mark(applyCc.input, 'Write one or more email addresses, separated by commas.');
    }
    (contacts ? contacts.rows : []).forEach((r) => {
      if (r.email && r.email.value.trim() && !EMAIL.test(r.email.value.trim())) mark(r.email, 'That email address does not look right.');
      if (r.phone && r.phone.value.trim() && (r.phone.value.match(/\d/g) || []).length < 6) mark(r.phone, 'That is not a phone number.');
    });
    (commissions ? commissions.rows : []).forEach((r) => { const v = r.link.input.value.trim(); if (v && !LINK.test(v)) mark(r.link.input, 'A link starts with https://'); });
    if (wrong.length) { wrong[0].focus(); say(wrong.length === 1 ? 'One box needs a change before saving. Nothing was saved.' : `${wrong.length} boxes need a change before saving. Nothing was saved.`, true); }
    return wrong.length > 0;
  }

  // A partner as the page uses it: every list present, whatever an older or partial record holds.
  const whole = (p) => ({ ...p, name: p.name || '', contacts: Array.isArray(p.contacts) ? p.contacts : [], commissions: Array.isArray(p.commissions) ? p.commissions : [], agreements: Array.isArray(p.agreements) ? p.agreements : [] });

  // ---- one partner, to look at (everyone but Admin), and for the Application Team to change how to submit ----
  async function view(id, o = {}) {
    // Answer 72: a B2B partner's About, offices, current intakes and agreements (partner-panel.js), read beside the card.
    const PP = KIND === 'b2b' && window.PartnerPanel;
    const [card, prof] = await Promise.all([api(`${API}/${id}`), PP ? PP.load('b2b', id) : null]);
    const p = whole(card);
    const st = stats(p.name);
    const page = el('div', 'bp-detail');
    // The partner at a glance: its initials, name, status, where it is and what it has brought.
    const hero = el('header', 'bp-hero');
    const words = el('div');
    const title = el('div', 'bp-hero-title');
    title.append(el('h2', '', p.name), el('span', `bp-status ${PILL[p.status] || 'amber'}`, p.status));
    words.append(title, el('p', 'bp-hero-sub', [p.city, started(p)].filter(Boolean).join(' · ')));
    const site = websiteOf(p.name);
    if (site) { const a = el('a', 'bp-website', 'Website \u2197'); a.href = site; a.target = '_blank'; a.rel = 'noopener noreferrer'; words.append(a); }
    if (p.status === 'Ended') words.append(el('p', 'bp-ended', PL.endedLine(p)));
    const nums = el('div', 'bp-hero-nums');
    [[st.students, st.students === 1 ? 'student' : 'students'], [st.visas, st.visas === 1 ? 'visa' : 'visas']].forEach(([n, label]) => { const d = el('div'); d.append(el('b', '', number(n)), el('span', '', label)); nums.append(d); });
    hero.append(avatar(p.name, true, p.id), words, nums);
    page.append(hero);
    const section = (title, ...nodes) => { const s = el('section', 'bp-panel'); const hd = el('div', 'bp-panel-head'); hd.append(el('h3', '', title)); s.append(hd, ...nodes); page.append(s); return { s, hd }; };
    const none = (t = 'Not entered yet') => el('p', 'bp-none', t);
    // Answer 75 (the owner, 10 Dec 2026): the panel stays the details; each part has its own small Edit beside its title (partner-parts.js),
    // with only that part in a small window, and Save keeps everything else. Admin and the Manager, on a B2B partner.
    const PT = KIND === 'b2b' && data.access === 'full' && window.PartnerParts;
    const brand = window.PartnerBrands && window.PartnerBrands.brandOf && window.PartnerBrands.brandOf(p.name);
    const partEdit = (sec, part, what) => {
      if (!PT || !sec) return;
      sec.hd.append(PT.editButton('Edit', () => PT.edit({ kind: 'b2b', api: `${API}/${id}`, part, statuses: data.statuses, about: (brand && brand.about) || (prof && !prof.aboutOwn ? prof.about : ''), after: afterPart }), `Edit ${what}`));
    };
    // After a part is saved: the panel is drawn again where it was, and the list behind it follows.
    const afterPart = async () => {
      const body = document.querySelector('.bp-sheet-body'); const top = body ? body.scrollTop : 0;
      await view(id);
      const again = document.querySelector('.bp-sheet-body'); if (again) again.scrollTop = top;
      load().catch(() => {});
    };
    // Answer 72: logo and Website (the hero above), About, How to submit, the offices, Current intakes, in that order.
    const aboutPart = PP && PP.about(prof);
    if (aboutPart || PT) partEdit(section('About', aboutPart || none('Not written yet.')), 'about', 'About');
    if (KIND === 'b2b') {
      const sec = section('How to submit', submitBox(p)); // board R2's "Application submission" (answer 42), named as answer 72 names it
      partEdit(sec, 'submit', 'how to submit');
      // The Application Team changes the portal link (or email), its username and its password here, and nothing else.
      if (settingUp()) {
        const form = () => {
          const apply = field('Portal link or email', { value: p.applyPortal || p.applyEmail, max: 600, wide: true, placeholder: 'https://portal.partner.com  or  applications@partner.com' });
          const user = field('Username', { value: p.applyUser, max: 200 });
          const pass = field('Password', { value: p.applyPassword, max: 200 });
          pass.input.type = 'password'; pass.input.autocomplete = 'new-password';
          const peek = iconBtn('eye', 'Show the password', () => { const hid = pass.input.type === 'password'; pass.input.type = hid ? 'text' : 'password'; peek.classList.toggle('is-on', hid); });
          const passRow = el('div', 'bp-pass'); pass.input.replaceWith(passRow); passRow.append(pass.input, peek);
          const login = grid('bp-two', user.wrap, pass.wrap);
          // A link asks for its username and password; an email asks for To (this box) and CC, each one or more addresses.
          const cc = field('CC', { value: p.applyCc, max: 1200, wide: true, placeholder: 'One or more emails, separated by commas' });
          const showLogin = () => { const v = apply.input.value.trim(); const isEmail = EMAIL.test(v); login.hidden = !v || isEmail; cc.wrap.hidden = !isEmail; setLabel(apply, isEmail ? 'To (one or more emails, separated by commas)' : 'Portal link or email'); };
          apply.input.addEventListener('input', showLogin); showLogin();
          const bar = el('div', 'bp-form-bar');
          const save = btn('btn btn-primary', 'Save', async () => {
            if (wrongBoxes({ apply, applyCc: cc })) return;
            save.disabled = true;
            try {
              const saved = await api(`${API}/${id}`, { apply: apply.input.value, applyUser: user.input.value, applyPassword: pass.input.value, applyCc: cc.input.value });
              if (apply.input.value.trim() && !saved.applyPortal && !saved.applyEmail) { say('That is not a web address or an email address.', true); save.disabled = false; return; }
              if (saved.applyEmail && cc.input.value.trim() && !saved.applyCc) { say('Saved, but CC was not kept: write email addresses separated by commas.', true); }
              say(`${p.name} is saved.`);
              justSaved = id; closeEditor(); await load();
            } catch (e) { say(e.message, true); save.disabled = false; }
          });
          bar.append(save, btn('btn', 'Cancel', () => view(id)));
          const f = el('div', 'bp-submit-form');
          f.append(grid('bp-one', apply.wrap), grid('bp-one', cc.wrap), login, bar);
          sec.s.replaceChildren(sec.hd, f);
          editBtn.hidden = true;
          setTimeout(() => apply.input.focus(), 0);
        };
        const editBtn = btn('btn btn-sm', 'Edit', form);
        sec.hd.append(editBtn);
        if (o.editSubmit) form();
      }
      const offices = PP && PP.places(prof);
      if (offices) section('Offices', offices);
      if (prof) section('Current intakes', PP.intakes(prof) || none('No university it represents has courses open now.'));
    }
    const contacts = (p.contacts || []).filter((c) => c.name || c.phone || c.email);
    const cl = el('div', 'bp-people');
    contacts.forEach((c) => {
      const row = el('div', 'bp-person');
      const w = el('div', 'bp-lines');
      // The name, the role under it, then the phone and email on one line (the owner, 6 Dec 2026: as a Chrome contact card).
      const nameOnly = String(c.name || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
      const role = (String(c.name || '').match(/\(([^)]+)\)/) || [])[1] || '';
      if (nameOnly) w.append(el('span', 'bp-strong', nameOnly));
      if (role) w.append(el('span', 'bp-muted', role));
      const links = el('div', 'bp-links');
      if (c.phone) { const a = el('a', 'bp-link', c.phone); a.href = 'tel:' + c.phone.replace(/[^\d+]/g, ''); links.append(a); }
      if (c.email) { const a = el('a', 'bp-link', c.email); a.href = 'mailto:' + c.email; links.append(a); }
      if (links.childNodes.length) w.append(links);
      row.append(el('span', 'bp-avatar', initialsOf(nameOnly || c.email || '?')), w); // a contact person: initials only, never a company mark
      cl.append(row);
    });
    partEdit(section('Contacts', contacts.length ? cl : none()), 'contacts', 'the contacts');
    // Agreements (answer 72): every agreement and renewal uploaded, newest first, View and Download; Admin and the Manager upload.
    // Answer 75: the day the agreement started at the top, with its own Edit.
    const startLine = PT ? el('p', 'pp-started', p.agreementStart ? `Agreement started ${window.Portal.day(isoDay(p.agreementStart)) || p.agreementStart}` : 'Agreement start not entered yet') : null;
    if (PP && prof) partEdit(section('Agreements', ...[startLine, PP.agreements(prof, { api: `${API}/${id}`, canUpload: data.access === 'full', after: () => view(id) })].filter(Boolean)), 'agreement', 'the day the agreement started');
    else if (startLine) partEdit(section('Agreement', startLine), 'agreement', 'the day the agreement started');
    // The visas each intake brought (moved here from the edit form: it is not typed in).
    const byIntake = Object.entries(st.intakes || {});
    if (byIntake.length) {
      const t = el('div', 'bp-visas');
      byIntake.forEach(([intake, v]) => { const d = el('div'); d.append(el('span', '', intake), el('b', '', number(v.visas))); t.append(d); });
      const tot = el('div', 'total'); tot.append(el('span', '', 'Total'), el('b', '', number(st.visas))); t.append(tot);
      section('Visas by intake', t);
    }
    // The Manager also sees the commission list of each intake and the notes; a team never receives them.
    if (data.access === 'commission' || (!viewer() && !settingUp())) {
      // Answer 74 (10 Dec 2026): a B2B partner has one commission part, "Commission structure by intake" below, which also shows an
      // old link or PDF of an intake; the old list shows on its own for Agents only.
      if (KIND === 'agents') section('Commission by intake', (p.commissions || []).length ? (() => {
        const list = el('div', 'bp-people');
        p.commissions.forEach((c) => {
          const d = el('div', 'bp-person'); const w = el('div', 'bp-lines'); w.append(el('span', 'bp-strong', c.intake || 'Intake'));
          const f = (p.agreements || []).find((a) => a.id === c.fileId);
          if (f) w.append(openLink('Open the PDF ↗', `${API}/${p.id}/files/${f.id}?open=1`));
          if (c.link) w.append(openLink('Open the link ↗', c.link));
          d.append(w); list.append(d);
        });
        return list;
      })() : none());
      // Answer 72: each intake's commission structure, read from its PDF (commission-structure-page.js); Admin and the Manager upload.
      if (KIND === 'b2b' && window.CommissionStructure) window.CommissionStructure.mount(page, { kind: 'b2b', partner: p, canEdit: data.access === 'full', reopen: () => view(id) });
      if (p.notes || PT) partEdit(section('Notes', p.notes ? el('p', 'bp-notes', p.notes) : none('No notes yet.')), 'notes', 'the notes');
    }
    // Stop working with and Edit at the bottom of the panel (answer 42, board R2), for those who may edit. Answer 75: on a B2B partner it
    // is "Edit name and status" (the name, the status and the city), every other part having its own Edit.
    if (!viewer() && !settingUp()) page.append(PL.viewBar(API, p, { after: async () => { justSaved = id; closeEditor(); await load(); }, word: WORD.one, ...(PT ? { editWords: 'Edit name and status', edit: () => PT.edit({ kind: 'b2b', api: `${API}/${id}`, part: 'name', statuses: data.statuses, after: afterPart }) } : { edit: () => edit(id) }) }));
    $('editor').replaceChildren(page);
    PL.open({ title: KIND === 'agents' ? 'Agent' : 'B2B partner' });
    // Answer 76.5: the agent's Commission share (Admin sets it) and its logins (agent-admin.js), for Admin and the Manager.
    if (KIND === 'agents' && window.AgentAdmin && !viewer()) window.AgentAdmin.mount(page, p, () => view(id));
    // Answer 81: Payments to the agent (agent-pay-admin.js), for Admin and the Manager.
    if (KIND === 'agents' && window.AgentPayAdmin && !viewer()) window.AgentPayAdmin.mount(page, p, () => view(id));
    // Proposed answer 85: the agent's Onboarding and a link to its page (bd-agent-panel.js), for Admin and the Manager.
    if (KIND === 'agents' && window.BdAgentPanel && !viewer()) window.BdAgentPanel.mount(page, p);
  }

  async function edit(id) {
    const p = whole(await api(`${API}/${id}`));
    const st = stats(p.name);
    const ed = $('editor');
    const form = el('div');
    const head = el('div', 'bp-ed-head'); head.append(el('h2', '', p.name), el('span', `bp-status ${PILL[p.status] || 'amber'}`, p.status));
    form.append(head, el('p', 'bp-saved', `${number(st.visas)} visa${st.visas === 1 ? '' : 's'} from ${number(st.students)} student${st.students === 1 ? '' : 's'}.`));
    if (p.status === 'Ended') form.append(el('p', 'bp-ended', `${PL.endedLine(p)}. The students who went through it keep it on their row and card.`));
    // How to apply, ready to use as on the list before (Open portal, the login with copy buttons), above the steps that change it.
    let n = 0;
    const name = field(KIND === 'agents' ? 'Company legal name' : 'Name', { value: p.name, max: 120 }); // answer 83: an agent's name is its legal name
    const status = field('Status', { kind: 'select', choices: data.statuses, value: p.status });
    const blank = status.input.querySelector('option[value=""]'); if (blank) blank.remove();
    const city = field('City or country', { value: p.city, max: 300 });
    // When the agreement started, on a calendar (the owner, 15 Nov 2026: no end date asked). A day typed by hand in an older record
    // that cannot be read is named under the calendar and kept until a day is chosen.
    const start = field('Agreement started', { kind: 'date', value: isoDay(p.agreementStart) });
    if (p.agreementStart && !isoDay(p.agreementStart)) start.wrap.append(el('small', 'bp-was', `Was \u201c${p.agreementStart}\u201d. Choose the day.`));
    const s1 = step(++n, `The ${WORD.one}`, '');
    s1.append(grid('bp-four', name.wrap, status.wrap, city.wrap, start.wrap));
    // About (answer 72): two or three plain sentences; left empty, the panel shows the words kept for a known partner (partner-brands.js).
    // B2B partners only (Agents have no About part).
    const brand = window.PartnerBrands && window.PartnerBrands.brandOf(p.name);
    const about = KIND === 'b2b' ? field('About', { kind: 'area', value: p.about, max: (window.PartnerBrands && window.PartnerBrands.ABOUT_MAX) || 600, wide: true, placeholder: brand ? brand.about : `Two or three plain sentences about the ${WORD.one}.`, hint: brand ? 'Left empty, the words from its own website (shown in grey) are used.' : '' }) : null;
    if (about) { about.input.rows = 4; s1.append(grid('bp-one', about.wrap)); }
    const steps = [s1];

    let apply = null; let applyUser = null; let applyPassword = null; let applyCc = null;
    if (KIND === 'b2b') {
      const s2 = step(++n, 'Application submission', 'The portal link or email. Only Admin and the Application Team see the login.');
      apply = field('Portal link or email', { value: p.applyPortal || p.applyEmail, max: 600, wide: true, placeholder: 'e.g. https://portal.partner.com  or  applications@partner.com' });
      const kind = el('span', 'bp-kind');
      apply.wrap.append(kind);
      applyUser = field('Username', { value: p.applyUser, max: 200, placeholder: 'The username or email used to log in' });
      applyPassword = field('Password', { value: p.applyPassword, max: 200, placeholder: 'The password' });
      applyPassword.input.type = 'password'; applyPassword.input.autocomplete = 'new-password';
      const peek = btn('btn btn-sm', 'Show', () => { const hid = applyPassword.input.type === 'password'; applyPassword.input.type = hid ? 'text' : 'password'; peek.textContent = hid ? 'Hide' : 'Show'; });
      const passRow = el('div', 'bp-pass'); applyPassword.input.replaceWith(passRow); passRow.append(applyPassword.input, peek);
      const login = el('div'); login.append(el('h4', 'bp-sub-head', 'Login details'), grid('bp-two', applyUser.wrap, applyPassword.wrap));
      // A link asks for its username and password; an email asks for To (this box) and CC, each one or more addresses.
      applyCc = field('CC', { value: p.applyCc, max: 1200, wide: true, placeholder: 'One or more emails, separated by commas' });
      const showKind = () => { const v = apply.input.value.trim(); const isEmail = EMAIL.test(v); kind.hidden = !v; kind.textContent = isEmail ? 'Email: applications are sent to these addresses (To), with CC below' : 'Portal link: add the login details below'; login.hidden = !v || isEmail; applyCc.wrap.hidden = !isEmail; setLabel(apply, isEmail ? 'To (one or more emails, separated by commas)' : 'Portal link or email'); };
      apply.input.addEventListener('input', showKind); showKind();
      s2.append(grid('bp-one', apply.wrap), grid('bp-one', applyCc.wrap), login);
      steps.push(s2);
    }

    const s3 = step(++n, 'Contacts', '');
    const contacts = repeater([['name', 'Name', 'e.g. Partner manager'], ['phone', 'Phone', 'e.g. 98XXXXXXXX'], ['email', 'Email', 'name@partner.com']], p.contacts, 'Add a contact');
    s3.append(contacts.node); steps.push(s3);

    const full = !settingUp();
    // Answer 74: a B2B partner's commission is uploaded per intake in the panel ("Commission structure by intake"); the old step (a
    // link or a PDF per intake) is offered for Agents only. A B2B save sends no list, so the stored one stays (b2b.js).
    const oldCommission = KIND === 'agents' && full;
    const s4 = oldCommission ? step(++n, 'Commission list by intake', 'A link or the PDF for each intake.') : null;
    const commissions = oldCommission ? commissionEditor(id, p) : null;
    if (s4) { s4.append(commissions.node); steps.push(s4); }

    const byIntake = Object.entries(st.intakes || {});
    const s6 = step(++n, 'Visas by intake', '');
    if (!byIntake.length) s6.append(el('p', 'p-muted', 'No students yet.'));
    else {
      const t = el('div', 'bp-visas');
      byIntake.forEach(([intake, v]) => { const d = el('div'); d.append(el('span', '', intake), el('b', '', number(v.visas))); t.append(d); });
      const tot = el('div', 'total'); tot.append(el('span', '', 'Total'), el('b', '', number(st.visas))); t.append(tot);
      s6.append(t);
    }
    n -= 1; // shown on the summary (view), not in the form

    const notes = field('Notes', { kind: 'area', value: p.notes, max: 12000, wide: true });
    const s7 = step(++n, 'Notes', '');
    s7.append(grid('bp-one', notes.wrap)); if (full) steps.push(s7);
    form.append(...steps);

    const bar = el('div', 'bp-savebar');
    const save = btn('btn btn-primary', 'Save', async () => {
      if (wrongBoxes({ apply, applyCc, contacts, commissions })) return;
      try {
        // The end date is no longer asked; one kept in an older record stays as it was.
        const body = { name: name.input.value, status: status.input.value, city: city.input.value, agreementStart: start.input.value || (isoDay(p.agreementStart) ? '' : p.agreementStart || ''), agreementEnd: p.agreementEnd || '', contacts: contacts.values(), ...(about ? { about: about.input.value } : {}) };
        if (full) Object.assign(body, { notes: notes.input.value });
        if (commissions) Object.assign(body, { commissions: commissions.values() });
        if (apply) Object.assign(body, { apply: apply.input.value, applyUser: applyUser.input.value, applyPassword: applyPassword.input.value, applyCc: applyCc.input.value });
        const saved = await api(`${API}/${id}`, body);
        // Saved: straight back to the list, where the card glows once (the owner, 15 Nov 2026: no "Back to the list" to press).
        if (apply && apply.input.value.trim() && !saved.applyPortal && !saved.applyEmail) say('Saved, but the link was not kept: use a web address or an email address.', true);
        else if (apply && saved.applyEmail && applyCc.input.value.trim() && !saved.applyCc) say('Saved, but CC was not kept: write email addresses separated by commas.', true);
        else say(`${saved.name || name.input.value || 'The ' + WORD.one} is saved.`);
        justSaved = id;
        closeEditor(); await load();
      } catch (e) { say(e.message, true); }
    });
    bar.append(save, btn('btn', 'Cancel', () => view(id)), el('span', 'grow'));
    // Version 1.6 (E2, the owner, answer 32): Stop working with (kept under Past partners, nothing lost) or Start again, and Delete only
    // for a partner added by mistake that nothing refers to (the server says what does, and refuses otherwise).
    let inUseNote = null;
    if (full) {
      const after = async () => { justSaved = id; closeEditor(); await load(); };
      const { buttons, note } = PL.adminButtons(API, p, { after, word: WORD.one });
      bar.append(...buttons);
      inUseNote = note;
    } else bar.append(el('span', 'p-muted p-small', 'The commission list and notes are kept by Admin.'));
    form.append(bar);
    if (inUseNote) form.append(inUseNote);
    ed.replaceChildren(form);
    PL.open({ title: KIND === 'agents' ? 'Agent' : 'B2B partner' }); // the same title as the read view (it said "B2B Partners")
  }
  function closeEditor() { PL.close(); }

  async function load() {
    const logos = KIND === 'agents' ? fetch('/api/agent-papers/logos', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).then((x) => (x && x.logos) || {}).catch(() => ({})) : null;
    data = await api(API);
    if (logos) agentLogos = await logos;
    if (window.PartnersSwitch) window.PartnersSwitch.update(data); // the tab's count follows the list (full check, admin 7)
    if (!viewer()) { const c = document.querySelector('#pageTitle .p-chip'); if (c) c.hidden = true; } // others look at it too now
    if (settingUp()) $('intro').textContent = 'How to apply and who to contact.';
    if (viewer()) {
      const chip = document.querySelector('#pageTitle .p-chip'); if (chip) chip.textContent = 'View only';
      $('intro').textContent = data.access === 'commission'
        ? 'How to apply, contacts and commission. View only.'
        : `View only.`;
    }
    draw();
    if (justSaved) { list.reveal(justSaved); justSaved = ''; }
  }
  // Round 13 (11 Dec 2026): /agents?open=<id>#agPay (an agent's payment request opened on Today) opens that agent and goes to its
  // Payments to the agent. Only an agent of the list this account receives; nothing else happens by itself.
  const openAsked = () => {
    const want = new URLSearchParams(location.search).get('open');
    if (!want || !data || !(data.partners || []).some((x) => x && x.id === want)) return;
    view(want).then(() => {
      if (location.hash !== '#agPay') return;
      let tries = 0;
      const go = () => { const t = document.getElementById('agPay'); if (t && !t.querySelector('.ui-skeleton')) { t.scrollIntoView({ block: 'start' }); return; } if ((tries += 1) < 40) setTimeout(go, 150); };
      go();
    }).catch(() => {});
  };
  load().then(openAsked).catch((e) => { $('list').replaceChildren(h('div', { class: 'p-notice bad' }, e.message)); });
  // An approved registration (agent-requests-box.js) adds an agent: the list and its count are read again.
  window.PartnersList = { reload: () => load().catch(() => {}) };
})();
