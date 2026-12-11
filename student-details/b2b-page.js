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
  const PO = () => window.PartnersOverview || null;
  let list = null;
  // Answer 87 (11 Dec 2026, design A2): one quiet row per partner (partners-list.js): its mark, name with an active dot, the place, the
  // students of the intake chosen above the list (partners-overview.js), the students-to-visa bar with the offers, what is still missing
  // in amber, one link (Portal or Email). Logins are on the partner's own page. Before: Name, Status, How to apply, City or country,
  // Agreement, Main contact and Students (board R1).
  const seasonStat = (name) => { const st = stats(name); const k = PO() && PO().season(); return k ? (st.intakes && st.intakes[k]) || { students: 0, visas: 0, offers: 0 } : st; };
  const seasonStudents = (it) => (it.x ? (seasonStat(it.x.name).students || 0) : seasonStat(nameOf(it)).students || 0);
  const byBusiest = (a, b) => seasonStudents(b) - seasonStudents(a) || busiest(a, b);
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
    if (!list) {
      list = PL.create({ host: $('list'), tools: document.querySelector('.bp-tools'), what: KIND === 'agents' ? 'agents' : 'partners', none: `No ${WORD.one}s yet.` });
      if (PO()) PO().onSeason(() => draw());
    }
    const items = [...all.map((p) => ({ p })), ...sheet.map((x) => ({ x }))].sort(byBusiest);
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
    const sst = seasonStat(x.name);
    return { id: '', name: x.name, avatar: avatar(x.name), sub: 'On the sheet only', status: 'Not set up', students: sst.students || 0, visas: sst.visas || 0, offers: sst.offers || 0, actions };
  }

  // The place line: the city (a B2B partner's offices) and the main contact.
  const placeLine = (p) => [p.city, String((p.contact && p.contact.name) || '').replace(/\s*\(.*?\)\s*/g, ' ').trim()].filter(Boolean).join(' · ');
  // One link on the row: the portal or the email to apply to (an agent: its contact's email).
  const linkOf = (p) => {
    if (p.status === 'Ended') return null;
    if (p.applyPortal) return { words: 'Portal', href: p.applyPortal };
    if (p.applyEmail) return { words: 'Email', href: mailtoOf(p.applyEmail, p.applyCc), mail: true };
    const e = KIND === 'agents' && p.contact && p.contact.email;
    return e ? { words: 'Email', href: `mailto:${e}`, mail: true } : null;
  };
  function row(p) {
    const st = seasonStat(p.name);
    const k = p.contact || {};
    const actions = [];
    if (p.status === 'Ended' && data.access === 'full') actions.push(PL.againButton(API, p, async () => { justSaved = p.id; await load(); }));
    return {
      id: p.id, name: p.name, avatar: avatar(p.name, false, p.id), status: p.status, ended: p.status === 'Ended', glow: p.id === justSaved,
      sub: p.status === 'Ended' ? PL.endedLine(p) : placeLine(p),
      students: st.students || 0, visas: st.visas || 0, offers: st.offers || 0,
      missing: PO() ? PO().missing(KIND, p.id) : [],
      link: linkOf(p),
      search: [k.name, k.email, k.phone, p.city].filter(Boolean).join(' '),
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

  // ---- one partner as a full page (answer 87, design B; Admin and the Manager) ----
  // Answer 72: a B2B partner's logo, Website, About, How to submit, offices, Current intakes and Agreements (partner-panel.js); answer 75:
  // each part its own small Edit. Answer 87: the partner opens as its own page in place of the side panel: the header (logo, name,
  // status, type, Open portal or Write email, Edit) with its numbers (visas by intake, the commission range of the intake chosen, the
  // universities with a rate), the tabs Overview, Commission, Students, Contacts and login, Agreement, and beside them How to apply, To
  // complete and Stop working with. An agent has no How to apply, About or commission structure: its tabs hold what it has.
  async function view(id) {
    const PP = KIND === 'b2b' && window.PartnerPanel;
    const [card, prof] = await Promise.all([api(`${API}/${id}`), PP ? PP.load('b2b', id) : null]);
    const p = whole(card);
    const st = stats(p.name);
    const section = (title, ...nodes) => { const s = el('section', 'bp-panel'); const hd = el('div', 'bp-panel-head'); hd.append(el('h3', '', title)); s.append(hd, ...nodes); return { s, hd }; };
    const none = (t = 'Not entered yet') => el('p', 'bp-none', t);
    const PT = KIND === 'b2b' && data.access === 'full' && window.PartnerParts;
    const brand = window.PartnerBrands && window.PartnerBrands.brandOf && window.PartnerBrands.brandOf(p.name);
    // After a part is saved: the page is drawn again where it was (the same tab, the same scroll), and the list behind it follows.
    const afterPart = async () => { const y = window.scrollY; await view(id); window.scrollTo(0, y); load().catch(() => {}); };
    const editPart = (part) => PT && PT.edit({ kind: 'b2b', api: `${API}/${id}`, part, statuses: data.statuses, about: (brand && brand.about) || (prof && !prof.aboutOwn ? prof.about : ''), after: afterPart });
    const partEdit = (sec, part, what) => {
      if (PT && sec) sec.hd.append(PT.editButton('Edit', () => editPart(part), `Edit ${what}`));
      return sec ? sec.s : null;
    };
    const tabs = { overview: [], commission: [], contacts: [], agreement: [] };
    const aboutPart = PP && PP.about(prof);
    if (aboutPart || PT) tabs.overview.push(partEdit(section('About', aboutPart || none('Not written yet.')), 'about', 'About'));
    if (KIND === 'b2b') {
      const offices = PP && PP.places(prof);
      if (offices) tabs.overview.push(section('Offices', offices).s);
      if (prof) tabs.overview.push(section('Current intakes', PP.intakes(prof) || none('No university it represents has courses open now.')).s);
    }
    // The visas each intake brought.
    const byIntake = Object.entries(st.intakes || {});
    if (byIntake.length) {
      const t = el('div', 'bp-visas');
      byIntake.forEach(([intake, v]) => { const d = el('div'); d.append(el('span', '', intake), el('b', '', number(v.visas))); t.append(d); });
      const tot = el('div', 'total'); tot.append(el('span', '', 'Total'), el('b', '', number(st.visas))); t.append(tot);
      tabs.overview.push(section('Visas by intake', t).s);
    }
    if (p.notes || PT) tabs.overview.push(partEdit(section('Notes', p.notes ? el('p', 'bp-notes', p.notes) : none('No notes yet.')), 'notes', 'the notes'));
    // Contacts and login: How to submit (board R2's "Application submission", the login with its eye and copy) and the contacts.
    if (KIND === 'b2b') tabs.contacts.push(partEdit(section('How to submit', submitBox(p)), 'submit', 'how to submit'));
    // Study Info Centre (proposed answer 99): its connection, signed in from the server with the code it emails (sic-connect.js).
    if (KIND === 'b2b' && data.access === 'full' && window.SicConnect && window.SicConnect.isSic(p)) tabs.contacts.push(window.SicConnect.section(p));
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
    tabs.contacts.push(partEdit(section('Contacts', contacts.length ? cl : none('No contact yet.')), 'contacts', 'the contacts'));
    // Agreements (answer 72): every agreement and renewal uploaded, newest first, View and Download; Admin and the Manager upload.
    // Answer 75: the day the agreement started at the top, with its own Edit. An agent: the day it started (it keeps no files).
    const startLine = el('p', 'pp-started', p.agreementStart ? `Agreement started ${window.Portal.day(isoDay(p.agreementStart)) || p.agreementStart}` : 'Agreement start not entered yet');
    if (PP && prof) tabs.agreement.push(partEdit(section('Agreements', ...[PT ? startLine : null, PP.agreements(prof, { api: `${API}/${id}`, canUpload: data.access === 'full', after: () => view(id) })].filter(Boolean)), 'agreement', 'the day the agreement started'));
    else if (PT || KIND === 'agents') tabs.agreement.push(partEdit(section('Agreement', startLine), 'agreement', 'the day the agreement started'));
    // Commission (Admin and the Manager): a B2B partner's structure by intake (answer 72), full width; an agent's list by intake.
    if (KIND === 'agents' && (p.commissions || []).length) {
      const clist = el('div', 'bp-people');
      p.commissions.forEach((c) => {
        const d = el('div', 'bp-person'); const w = el('div', 'bp-lines'); w.append(el('span', 'bp-strong', c.intake || 'Intake'));
        const f = (p.agreements || []).find((a) => a.id === c.fileId);
        if (f) w.append(openLink('Open the PDF ↗', `${API}/${p.id}/files/${f.id}?open=1`));
        if (c.link) w.append(openLink('Open the link ↗', c.link));
        d.append(w); clist.append(d);
      });
      tabs.commission.push(section('Commission by intake', clist).s);
    }
    // An agent's own parts (its papers and bank, the commission share, its logins, Payments to the agent, Onboarding) open first, on
    // its Overview, as they did at the top of its panel.
    const agentMoney = KIND === 'agents' && !viewer() && (window.AgentAdmin || window.AgentPayAdmin) ? el('div', 'pa-commission pa-agent-money') : null;
    if (agentMoney) tabs.overview.unshift(agentMoney);
    const agentOnboard = KIND === 'agents' && !viewer() && window.BdAgentPanel ? el('div', 'pa-commission pa-agent-onboard') : null;
    if (agentOnboard) tabs.overview.push(agentOnboard);
    const holder = el('div', 'pa-commission');
    if (KIND === 'b2b' && window.CommissionStructure) window.CommissionStructure.mount(holder, { kind: 'b2b', partner: p, canEdit: data.access === 'full', reopen: () => view(id) });
    if (holder.childNodes.length) tabs.commission.push(holder);
    // The numbers under the header: the visas of the intake before and of the intake chosen, the commission range of that season and
    // how many universities have a rate (board B).
    const season = (PO() && PO().season()) || data.currentIntake || '';
    const seasons = PO() ? PO().seasons() : Object.keys(st.intakes || {});
    const at = seasons.indexOf(season);
    const before = at > 0 ? seasons[at - 1] : '';
    const visasIn = (k) => number(((st.intakes || {})[k] || {}).visas || 0);
    const rate = KIND === 'b2b' ? PL.rateGlance(p, season) : null;
    const numbers = [];
    if (before) numbers.push({ label: `Visas, ${before}`, value: visasIn(before) });
    if (season) numbers.push({ label: `Visas, ${season}`, value: visasIn(season) });
    if (KIND === 'b2b') {
      numbers.push({ label: `Commission, ${PL.seasonShort(season)}`, value: rate ? rate.range : 'No rate saved', tone: rate ? 'green' : '' });
      numbers.push({ label: 'Universities with a rate', value: rate ? number(rate.unis) : '0' });
    } else numbers.push({ label: 'Students, every intake', value: number(st.students) }, { label: 'Visas, every intake', value: number(st.visas), tone: 'green' });
    const S = PL.studentsTab(KIND, id);
    const reopen = () => view(id);
    const todoOf = {
      Agreement: KIND === 'agents' ? { words: 'Agreement start date', act: 'Add', onClick: data.access === 'full' ? () => edit(id) : null } : { words: 'Agreement PDF', act: 'Upload', onClick: PP && data.access === 'full' ? () => PP.upload(`${API}/${id}`, reopen) : null },
      Login: { words: 'How to apply (portal login or email)', act: 'Add', onClick: PT ? () => editPart('submit') : null },
      Contacts: { words: 'Contacts', act: 'Add', onClick: PT ? () => editPart('contacts') : data.access === 'full' ? () => edit(id) : null },
    };
    const todo = (PO() ? PO().missing(KIND, id) : []).map((k) => todoOf[k]).filter(Boolean);
    if (PT && !p.agreementStart && p.status !== 'Ended') todo.splice(1, 0, { words: 'Agreement start date', act: 'Add', onClick: () => editPart('agreement') });
    const canEdit = data.access === 'full';
    const site = websiteOf(p.name) || (prof && prof.website) || '';
    const lineWords = [p.city, started(p), rate ? `commission saved for ${rate.intake}` : ''].filter(Boolean).join(' · ');
    const page = PL.profilePage({
      avatar: avatar(p.name, true, p.id), name: p.name, status: p.status, pill: p.status === 'Ended' ? 'red' : p.status === 'Active' ? 'green' : 'amber', kindWords: KIND === 'agents' ? 'Agent' : 'B2B partner',
      line: lineWords.charAt(0).toUpperCase() + lineWords.slice(1),
      ended: p.status === 'Ended' ? PL.endedLine(p) : '',
      actions: [
        KIND === 'b2b' ? PL.applyButton(p, mailtoOf) : null,
        site ? openLink('Website ↗', site, 'btn pa-site') : null,
        canEdit ? PL.button('btn pa-edit', 'Edit', PT ? () => editPart('name') : () => edit(id)) : null,
      ],
      numbers,
      tabs: [
        { id: 'overview', label: 'Overview', nodes: tabs.overview, always: true },
        { id: 'commission', label: 'Commission', nodes: tabs.commission, wide: true },
        { id: 'students', label: 'Students', count: st.students || 0, nodes: [S.node], always: true, onShow: S.show },
        { id: 'contacts', label: KIND === 'b2b' ? 'Contacts and login' : 'Contacts', nodes: tabs.contacts },
        { id: 'agreement', label: 'Agreement', nodes: tabs.agreement },
      ],
      aside: {
        apply: KIND === 'b2b' ? PL.applySummary(p) : null,
        todo: p.status === 'Ended' ? [] : todo,
        foot: canEdit ? PL.stopButton(API, p, { after: async () => { justSaved = id; closeEditor(); await load(); }, word: WORD.one }) : null,
      },
    });
    if (!tabs.overview.length) page.querySelector('.pa-panel-overview').append(none(`Nothing written about this ${WORD.one} yet.`));
    $('editor').replaceChildren(page);
    PL.open({ title: KIND === 'agents' ? 'Agent' : 'B2B partner', id });
    // Answer 76.5: the agent's Commission share (Admin sets it) and its logins (agent-admin.js), answer 81: Payments to the agent
    // (agent-pay-admin.js), proposed answer 85: its Onboarding (bd-agent-panel.js); on its Overview. Admin and the Manager.
    if (agentMoney && window.AgentAdmin && !viewer()) window.AgentAdmin.mount(agentMoney, p, () => view(id));
    if (agentMoney && window.AgentPayAdmin && !viewer()) window.AgentPayAdmin.mount(agentMoney, p, () => view(id));
    if (agentOnboard && window.BdAgentPanel && !viewer()) window.BdAgentPanel.mount(agentOnboard, p);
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
    PL.open({ title: KIND === 'agents' ? 'Agent' : 'B2B partner', id }); // the same title as the read view (it said "B2B Partners")
  }
  function closeEditor() { PL.close(); }

  async function load() {
    const logos = KIND === 'agents' ? fetch('/api/agent-papers/logos', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).then((x) => (x && x.logos) || {}).catch(() => ({})) : null;
    // Answer 87: the figures of the intake chosen above the list come with it (partners-overview.js), so the rows are drawn once.
    [data] = await Promise.all([api(API), PO() ? PO().ready : null]);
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
  // Answer 87: an address that names a partner (?partner=ID, the browser's Back and Forward) opens its page.
  // Round 13 (11 Dec 2026): /agents?open=<id>#agPay (an agent's payment request opened on Today) opens that agent and goes to its
  // Payments to the agent. Only an agent of the list this account receives; nothing else happens by itself.
  const openAsked = () => {
    const want = new URLSearchParams(location.search).get('open');
    if (!want || !data || !(data.partners || []).some((x) => x && x.id === want)) return;
    view(want).then(() => {
      if (location.hash !== '#agPay') return;
      let tries = 0;
      // Answer 87: Payments to the agent is on the agent's Overview (its tab is shown first if another was chosen).
      const go = () => { const t = document.getElementById('agPay'); if (t && !t.querySelector('.ui-skeleton')) { const tp = t.closest('[role="tabpanel"][hidden]'); if (tp) document.getElementById(tp.getAttribute('aria-labelledby')).click(); t.scrollIntoView({ block: 'start' }); return; } if ((tries += 1) < 40) setTimeout(go, 150); };
      go();
    }).catch(() => {});
  };
  load().then(openAsked).then(() => PL.route((pid) => view(pid).catch((e) => say(e.message, true)))).catch((e) => { $('list').replaceChildren(h('div', { class: 'p-notice bad' }, e.message)); });
  // An approved registration (agent-requests-box.js) adds an agent: the list and its count are read again.
  // Answer 87: the page's own address and tabs still use the rest of PartnersList (PL above holds it), so nothing here needs more.
  window.PartnersList = { reload: () => load().catch(() => {}) };
})();
