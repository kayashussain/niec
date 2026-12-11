// The Partner Universities page (direct.html). Admin and the Manager edit it; since answer 72 (10 Dec 2026) no other account opens it
// (see partner-access.js);
// everything shown is put on the page as text, never as HTML.
// Version 1.6 (the owner, answer 32): a compact list, one row per university with its logo (partners-list.js); a click opens the
// university in a side panel, in numbered steps, with a Save bar that stays at the bottom of the panel. Admin adds one with
// "+ Add university" beside the title, stops working with one (Ended, kept under Past universities with its files) or starts again,
// and deletes only one added by mistake. No summary tiles above the list (the owner, 26 Nov 2026).
(function () {
  const $ = (id) => document.getElementById(id);
  let uni = null; // the university open in the editor
  let all = []; // the list
  // ?backup=ID: this is an earlier daily backup, read only (see backup-bar.js): looked at, never changed.
  const BACKUP = new URLSearchParams(location.search).get('backup') || '';
  const API = BACKUP ? '/api/restore/snapshot/' + encodeURIComponent(BACKUP) + '/partners' : '/api/direct';
  // Version 1.2 (the owner, 30 Nov 2026): one or more email addresses (commas, semicolons or spaces between them) count as an email route.
  const ONE_EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
  const EMAIL = { test: (v) => { const parts = String(v || '').split(/[\s,;]+/).filter(Boolean); return parts.length > 0 && parts.every((x) => ONE_EMAIL.test(x)); } };
  // A mailto: address for To and CC ("a@x.com,b@y.com?cc=c@z.com").
  const mailtoOf = (to, cc) => `mailto:${String(to || '').split(/[\s,;]+/).filter(Boolean).join(',')}${cc ? `?cc=${encodeURIComponent(String(cc).split(/[\s,;]+/).filter(Boolean).join(','))}` : ''}`;
  // What this account sees (student-details/partner-access.js): 'full' Admin, 'commission' the Manager (everything, to look at),
  // 'team' a team or a branch (no commission, no portal login). Only Admin gets the editor; everyone else gets a read-only page.
  let level = BACKUP ? 'full' : 'team';
  const viewer = () => level !== 'full';

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function say(id, text, error) { const m = $(id); if (!m) return; m.textContent = text || ''; m.className = 'msg' + (error ? ' error' : ''); }
  async function api(url, body) {
    const res = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `The server could not finish this (error ${res.status}). Please try again in a moment.`);
    return json;
  }
  const btn = (cls, label, onClick) => { const b = el('button', cls, label); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; };

  // The university's logo (from its page in Universities, sent by the server), else its initials.
  const media = (u) => (/^https:\/\//.test(u) ? `/api/media?u=${encodeURIComponent(u)}` : u);
  // QA 8 (10 Dec 2026): the initials stay until a real picture has loaded, so the box is never empty while a logo is on its way (live:
  // the server's copy answered in about 8 seconds when many came at once), never arrives, or comes back empty.
  function logoMark(u) {
    const m = el('span', 'bp-avatar', initialsOf(u.name));
    if (!u.logo) return m;
    const i = el('img'); i.alt = ''; i.loading = 'lazy'; i.referrerPolicy = 'no-referrer'; // lazy before src (version 1.6, G)
    i.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none'; // in the page (so lazy loading still asks for it), not seen
    i.addEventListener('load', () => { if (i.naturalWidth <= 1) { i.remove(); return; } i.removeAttribute('style'); m.classList.add('has-logo'); m.replaceChildren(i); });
    i.addEventListener('error', () => i.remove());
    i.src = media(u.logo);
    m.append(i);
    return m;
  }

  // ---- the list, in the same look as B2B Partners (the owner, 15 Nov 2026) ----
  let stats = {};
  let currentIntake = '';
  let justSaved = '';
  async function loadList() {
    try {
      const [list, st] = await Promise.all([api(API), BACKUP ? Promise.resolve({ stats: {} }) : api('/api/direct-stats').catch(() => ({ stats: {} })), PO() ? PO().ready : null]);
      all = list;
      if (window.PartnersSwitch) window.PartnersSwitch.update(list); // the tab's count follows the list (full check, admin 7)
      stats = st.stats || {};
      currentIntake = st.currentIntake || '';
      drawList();
    } catch (e) {
      // As B2B Partners and Agents: the loading bars give way to the notice (they stayed, as if still loading, above the message).
      const list = document.getElementById('list');
      if (list && list.querySelector('.sr360-skel')) { const n = document.createElement('div'); n.className = 'p-notice bad'; n.textContent = e.message; list.replaceChildren(n); } else say('listMsg', e.message, true);
    }
  }
  const num = (n) => Number(n || 0).toLocaleString('en-GB');
  const statOf = (u) => stats[u.id] || { students: 0, visas: 0, applied: 0, offers: 0, thisIntake: 0 };
  const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : (many || one + 's')}`;
  const ICON = {
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>',
    eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  };
  const toast = (t, e) => window.NiecUI.toast(t, { type: e ? 'error' : 'success' });
  const iconBtn = (icon, label, onClick) => { const b = btn('bp-icon', '', onClick); b.innerHTML = ICON[icon]; b.title = label; b.setAttribute('aria-label', label); return b; };
  const copy = (value, what) => iconBtn('copy', `Copy the ${what.toLowerCase()}`, async () => { try { await navigator.clipboard.writeText(value); toast(`${what} copied`); } catch (e) { toast(`Could not copy the ${what.toLowerCase()}`, true); } });
  const initialsOf = (name) => String(name || '?').replace(/\(.*?\)/g, '').split(/\s+/).filter((w) => /^[A-Za-z]/.test(w) && !/^(of|the|and|for)$/i.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  const openLink = (text, href, cls) => { const a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
  // A day as the calendar needs it (2026-01-01): older days were typed by hand ("1 Sep 2025", "9/1/2025").
  function isoDay(v) {
    const t = String(v || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
    if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    if (!/\d{4}/.test(t)) return '';
    const d = new Date(t + ' 12:00');
    return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const dayOf = (v) => (window.Portal && /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? window.Portal.day(v) : String(v || ''));
  const PILL = window.PartnersList.PILL; // the colour of each status (partners-list.js)
  const openOne = (id) => (BACKUP ? openEditor(id) : openView(id));

  // Answer 87 (11 Dec 2026, design A2): one quiet row per university (partners-list.js): logo, name with an active dot, the place
  // ("Direct · Ealing, Brentford"), its students in the intake chosen above the list (partners-overview.js), the students-to-visa bar
  // with the offers, what is still missing in amber, one link (Portal or Email). Logins are on the university's own page. The busiest
  // first (the most students in the intake, then in every intake, then by name); the ones NIEC stopped working with under Past
  // universities. Before answer 87: Name, Status, How to apply, Campuses, Agreement, Main contact and Students (board R1).
  const PL = window.PartnersList;
  const PO = () => (!BACKUP && window.PartnersOverview) || null;
  let list = null;
  // The figures of the intake chosen above the list; every intake when none is chosen (an earlier backup).
  const seasonStat = (u) => { const st = statOf(u); const k = PO() && PO().season(); return k ? (st.intakes && st.intakes[k]) || { students: 0, visas: 0, applied: 0, offers: 0 } : st; };
  function drawList() {
    addButton(level === 'full' && !BACKUP);
    if (!list) {
      list = PL.create({ host: $('list'), tools: document.querySelector('.bp-tools'), what: 'universities', none: 'No partner universities yet.' });
      if (PO()) PO().onSeason(() => drawList());
    }
    const ordered = all.slice().sort((x, y) => seasonStat(y).students - seasonStat(x).students || statOf(y).students - statOf(x).students || x.name.localeCompare(y.name));
    list.draw(ordered.map(row));
    if (justSaved) list.reveal(justSaved);
    justSaved = '';
  }
  // The place line: how it is held, then its campuses' towns (and the main contact, as board A2's "Direct · Bangor, Wales · Braj Jha").
  const placeLine = (u) => {
    const how = u.type === 'Through a B2B partner' && u.via ? `Through ${u.via}` : 'Direct';
    // The list sends each campus as words ("Main Campus, Bangor, Wales"), the whole record as { name, city }.
    const towns = [...new Set((u.campuses || []).map((c) => (c && typeof c === 'object' ? String(c.city || c.name || '') : String(c || '')).split(',').pop().trim()).filter(Boolean))];
    const where = towns.length > 3 ? `${towns.slice(0, 3).join(', ')} +${towns.length - 3}` : towns.join(', ');
    const who = String((u.contact && u.contact.name) || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
    return [how, where, who].filter(Boolean).join(' · ');
  };
  // One link on the row: the portal, else the email to apply to.
  const linkOf = (u) => (u.applyPortal ? { words: 'Portal', href: u.applyPortal } : u.applyEmail ? { words: 'Email', href: mailtoOf(u.applyEmail, u.applyCc), mail: true } : null);
  const logoOf = (u) => (u.logo ? u : (() => { const br = window.PartnerBrands && window.PartnerBrands.brandOf && window.PartnerBrands.brandOf(u.name); return br ? { ...u, logo: 'partner-logos/' + br.logo } : u; })());
  function row(u) {
    const st = seasonStat(u);
    const actions = [];
    if (u.status === 'Ended' && level === 'full' && !BACKUP) actions.push(PL.againButton(API, u, async () => { justSaved = u.id; await loadList(); }));
    // An earlier backup opens the university's form, read only, as before.
    if (BACKUP) actions.push(btn('btn btn-sm bp-open', 'Open', () => openOne(u.id)));
    return {
      // A university with no logo of its own in Universities shows its company's mark (Oxford International, Navitas; answer 72).
      id: u.id, name: u.name, avatar: logoMark(logoOf(u)), status: u.status || 'Active', ended: u.status === 'Ended', glow: u.id === justSaved,
      sub: u.status === 'Ended' ? PL.endedLine(u) : placeLine(u),
      students: st.students || 0, visas: st.visas || 0, offers: st.offers || 0,
      missing: PO() ? PO().missing('direct', u.id) : [],
      link: u.status === 'Ended' ? null : linkOf(u),
      search: [u.contact && u.contact.name, u.contact && u.contact.email, ...(u.campuses || [])].filter(Boolean).join(' '),
      actions, open: () => openOne(u.id),
    };
  }
  // A small funnel of a university's students (applied, offers, visas), at the top of its panel as it was on its card.
  function funnel(u) {
    const st = statOf(u);
    if (!st.students) return null;
    const f = el('div', 'bp-funnel');
    [['Students', st.students], ['Applied', st.applied], ['Offers', st.offers], ['Visas', st.visas]].forEach(([k, n], i) => {
      const d = el('div', 'bp-funnel-step'); const bar = el('i'); bar.style.setProperty('--w', `${Math.max(6, Math.round((n / st.students) * 100))}%`);
      if (i === 3) d.classList.add('is-visa');
      d.append(el('b', '', num(n)), el('small', '', k), bar); f.append(d);
    });
    return f;
  }

  // "+ Add university" (Admin only): the name first (suggested from Universities, which brings the logo), then its card opens.
  function addButton(show) {
    let b = $('addBtn');
    // The plus drawn as on board R1, not a typed "+" (Manager QA, 7 Dec 2026).
    if (!b) { b = btn('btn btn-primary bp-add', 'Add university', addOne); b.insertAdjacentHTML('afterbegin', '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" style="vertical-align:-3px;margin-right:6px"><path d="M12 5v14M5 12h14"/></svg>'); b.id = 'addBtn'; document.querySelector('#listView .p-head').append(b); }
    b.hidden = !show;
  }
  function addOne() {
    window.Portal.dialog('Add a partner university', (body, close) => {
      const name = window.Portal.field('University name', { max: 120, required: true, wide: true, placeholder: 'Start typing the name', list: 'puNames' });
      const names = el('datalist'); names.id = 'puNames';
      api('/api/facts').then((rows) => {
        const have = new Set(all.map((u) => u.name.toLowerCase()));
        (Array.isArray(rows) ? rows : []).filter((r) => !have.has(r.name.toLowerCase())).forEach((r) => { const o = el('option'); o.value = r.name; names.append(o); });
      }).catch(() => { /* typed by hand */ });
      const msg = el('div', 'p-msg');
      const foot = el('div', 'p-dialog-foot');
      const wrong = (t) => { msg.textContent = t; msg.className = 'p-msg error'; };
      const ok = btn('btn btn-primary', 'Add', async () => {
        const value = name.input.value.trim().replace(/\s+/g, ' ');
        if (!value) { wrong('Write the name.'); name.input.focus(); return; }
        ok.disabled = true;
        try {
          const made = await api(API, { name: value });
          close(); toast(`${value} added`); justSaved = made.id;
          await loadList(); openEditor(made.id);
        } catch (e) { wrong(e.message); ok.disabled = false; }
      });
      name.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok.click(); } });
      foot.append(btn('btn', 'Cancel', () => close()), ok);
      const form = el('div', 'p-form'); form.append(name.wrap, names);
      body.append(form, msg, foot);
    });
  }

  // How to apply, ready to use from the list (as on B2B Partners): Open portal, then the username and the password each with a copy
  // button (an eye shows the password), or the email.
  function submitBox(u) {
    const box = el('div', 'bp-submit');
    const line = (label, value, ...buttons) => { const d = el('div', 'bp-submit-line'); const b = el('span', 'bp-submit-btns'); b.append(...buttons); d.append(el('span', 'bp-submit-label', label), value, b); return d; };
    if (u.applyPortal) {
      const top = el('div', 'bp-submit-top');
      top.append(openLink('Open portal ↗', u.applyPortal, 'bp-portal'), copy(u.applyPortal, 'Link'));
      box.append(top);
      if (u.applyUser) box.append(line('Username', el('code', 'bp-value', u.applyUser), copy(u.applyUser, 'Username')));
      if (u.applyPassword) {
        const dots = '•'.repeat(10);
        const shown = el('code', 'bp-value', dots);
        const peek = iconBtn('eye', 'Show the password', () => { const showing = shown.textContent !== dots; shown.textContent = showing ? dots : u.applyPassword; peek.classList.toggle('is-on', !showing); peek.title = showing ? 'Show the password' : 'Hide the password'; peek.setAttribute('aria-label', peek.title); });
        box.append(line('Password', shown, peek, copy(u.applyPassword, 'Password')));
      } else if (u.loginHidden) {
        // The login is held back from this account (the Mock Team, a branch ...): the eye says so instead of showing it.
        const locked = iconBtn('eye', 'Show the password', () => window.NiecUI.toast('You do not have access to the portal login.', { type: 'error' }));
        locked.classList.add('is-locked');
        box.append(line('Password', el('code', 'bp-value bp-locked', '\u2022'.repeat(10)), locked));
      }
    } else if (u.applyEmail) {
      const top = el('div', 'bp-submit-top');
      const w = el('a', 'bp-portal', 'Write email ↗'); w.href = mailtoOf(u.applyEmail, u.applyCc);
      top.append(w);
      box.append(top, line('To', el('code', 'bp-value', u.applyEmail), copy(u.applyEmail, 'To')));
      if (u.applyCc) box.append(line('CC', el('code', 'bp-value', u.applyCc), copy(u.applyCc, 'CC')));
    } else box.append(el('div', 'bp-none', viewer() ? 'Not entered yet' : 'Not entered yet'));
    return box;
  }

  // ---- the editor ----
  function field(label, input, { wide = false, hint = '' } = {}) {
    const l = el('label', 'pu-field' + (wide ? ' wide' : ''));
    l.append(el('span', '', label), input);
    if (hint) l.append(el('small', 'pu-hint', hint));
    return l;
  }
  function text(value, max, placeholder) { const i = el('input'); i.value = value || ''; i.maxLength = max || 300; if (placeholder) i.placeholder = placeholder; return i; }
  function area(value, placeholder) { const t = el('textarea'); t.value = value || ''; t.maxLength = 12000; if (placeholder) t.placeholder = placeholder; return t; }
  function step(n, title, help) {
    const s = el('section', 'pu-step');
    const head = el('div', 'pu-step-head');
    const words = el('div'); words.append(el('h3', '', title)); if (help) words.append(el('p', '', help));
    head.append(el('span', 'pu-num', String(n)), words);
    s.append(head);
    return s;
  }

  // A repeatable set of rows (campuses, slabs, contacts): each row has labelled boxes and a Remove link.
  function repeater(cols, items, addLabel) {
    const node = el('div');
    const box = el('div', 'pu-rows');
    const rows = [];
    function add(item) {
      const row = el('div', 'pu-row');
      row.style.setProperty('--cols', String(cols.length));
      const inputs = {};
      cols.forEach(([key, label, ph]) => { inputs[key] = text(item[key], 300, ph); row.append(field(label, inputs[key])); });
      const entry = { inputs };
      row.append(btn('pu-remove', 'Remove', () => { row.remove(); rows.splice(rows.indexOf(entry), 1); }));
      rows.push(entry);
      box.append(row);
    }
    (items || []).forEach(add);
    const addBtn = btn('btn btn-sm pu-add-row', '+ ' + addLabel, () => add({}));
    node.append(box, addBtn);
    return { node, values: () => rows.map((r) => Object.fromEntries(Object.entries(r.inputs).map(([k, i]) => [k, i.value]))) };
  }

  // ---- a university as a full page (answer 87, design B; Admin and the Manager) ----
  // The owner, 6 Dec 2026, then answer 72 (10 Dec 2026): the logo, Website, About, How to submit, Campuses and Current intakes; then the
  // contacts and the agreements (partner-panel.js, from /api/partner-profile). Answer 75: each part has its own small Edit. Answer 87: the
  // university opens as its own page in place of the side panel: the header (logo, name, status, Open portal or Write email, Edit) with
  // its numbers in the intake chosen on the list (students, applied, offers, visas), the tabs Overview, Commission, Students, Contacts and
  // login, Agreement, and beside them How to apply, To complete and Stop working with.
  function openView(id) {
    const PP = window.PartnerPanel;
    return Promise.all([api(API + '/' + id), PP && !BACKUP ? PP.load('direct', id) : null]).then(([u, prof]) => {
      shownProfile = { id: u.id, prof };
      const ed = $('editor');
      const season = (PO() && PO().season()) || currentIntake || '';
      const st = season ? ((statOf(u).intakes || {})[season] || { students: 0, applied: 0, offers: 0, visas: 0 }) : statOf(u);
      // Its logo from Universities, else the mark kept in the code (Oxford International, Navitas: partner-brands.js).
      const mark = logoMark(u.logo || !prof || !prof.logo ? logoOf(u) : { ...u, logo: prof.logo });
      const campuses = (u.campuses || []).map((c) => [...new Set([c.name, c.city].filter(Boolean).map((x) => String(x).trim()))].join(', ')).filter(Boolean);
      const section = (name, ...nodes) => { const sec = el('section', 'bp-panel'); const hd = el('div', 'bp-panel-head'); hd.append(el('h3', '', name)); sec.append(hd, ...nodes); return { sec, hd }; };
      const none = (t) => el('p', 'bp-none', t);
      // Answer 75 (the owner, 10 Dec 2026): each part has its own small Edit beside its title (partner-parts.js), with only that part in a
      // small window, and Save keeps everything else. Admin and the Manager.
      const PT = level === 'full' && !BACKUP && window.PartnerParts;
      const brand = window.PartnerBrands && window.PartnerBrands.brandOf && window.PartnerBrands.brandOf(u.name);
      const afterPart = async () => { const y = window.scrollY; await openView(u.id); window.scrollTo(0, y); loadList(); };
      const editPart = (part) => PT && PT.edit({ kind: 'direct', api: `/api/direct/${u.id}`, part, about: (brand && brand.about) || (prof && !prof.aboutOwn ? prof.about : ''), after: afterPart });
      const partEdit = (part, what) => (x) => {
        if (PT && x) x.hd.append(PT.editButton('Edit', () => editPart(part), `Edit ${what}`));
        return x;
      };
      const tabs = { overview: [], commission: [], contacts: [], agreement: [] };
      const aboutPart = PP && PP.about(prof);
      if (aboutPart || PT) tabs.overview.push(partEdit('about', 'About')(section('About', aboutPart || none('Not written yet.'))).sec);
      const placesPart = PP && PP.places(prof);
      // Answer 75: Edit changes the campuses kept on the card (the chips may come from its page in Universities).
      if (placesPart) tabs.overview.push(partEdit('campuses', 'the campuses')(section('Campuses', placesPart)).sec);
      else if (campuses.length) { const l = el('div', 'pp-chips'); campuses.forEach((c) => l.append(el('span', 'pp-chip', c))); tabs.overview.push(partEdit('campuses', 'the campuses')(section('Campuses', l)).sec); }
      if (prof) tabs.overview.push(section('Current intakes', PP.intakes(prof) || el('p', 'bp-none', 'No courses open on Universities for the intakes now.')).sec);
      if (u.paymentTerms) tabs.overview.push(partEdit('payment', 'the payment terms')(section('Payment terms', el('p', 'bp-notes', u.paymentTerms))).sec);
      if (u.notes) tabs.overview.push(partEdit('notes', 'the notes')(section('Notes', el('p', 'bp-notes', u.notes))).sec);
      // Contacts and login: How to submit (board R2's "Application submission", the login with its eye and copy) and the contacts.
      tabs.contacts.push(partEdit('submit', 'how to submit')(section('How to submit', submitBox(u))).sec);
      const people = (u.contacts || []).filter((c) => c.name || c.phone || c.email);
      if (people.length) {
        const plist = el('div', 'bp-people');
        people.forEach((c) => {
          const prow = el('div', 'bp-person');
          const w = el('div', 'bp-lines');
          const nameOnly = String(c.name || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
          const role = (String(c.name || '').match(/\(([^)]+)\)/) || [])[1] || '';
          if (nameOnly) w.append(el('span', 'bp-strong', nameOnly));
          if (role) w.append(el('span', 'bp-muted', role));
          const links = el('div', 'bp-links');
          if (c.phone) { const a = el('a', 'bp-link', c.phone); a.href = 'tel:' + c.phone.replace(/[^\d+]/g, ''); links.append(a); }
          if (c.email) { const a = el('a', 'bp-link', c.email); a.href = 'mailto:' + c.email; links.append(a); }
          if (links.childNodes.length) w.append(links);
          prow.append(el('span', 'bp-avatar', initialsOf(nameOnly || c.email || '?')), w);
          plist.append(prow);
        });
        tabs.contacts.push(partEdit('contacts', 'the contacts')(section('Contacts', plist)).sec);
      } else if (PT) tabs.contacts.push(partEdit('contacts', 'the contacts')(section('Contacts', none('No contact yet.'))).sec);
      // Agreements (answer 72): every agreement and renewal, newest first, View and Download; Admin and the Manager upload.
      // Answer 75: the day the agreement started at the top, with its own Edit.
      const startLine = PT ? el('p', 'pp-started', u.agreementStart ? `Agreement started ${dayOf(isoDay(u.agreementStart)) || u.agreementStart}` : 'Agreement start not entered yet') : null;
      const reopen = () => { openView(u.id); loadList(); };
      if (prof) tabs.agreement.push(partEdit('agreement', 'the day the agreement started')(section('Agreements', ...[startLine, PP.agreements(prof, { api: `/api/direct/${u.id}`, canUpload: level === 'full', after: reopen })].filter(Boolean))).sec);
      else if (startLine) tabs.agreement.push(partEdit('agreement', 'the day the agreement started')(section('Agreement', startLine)).sec);
      // Answer 72: each intake's commission structure, read from its PDF (commission-structure-page.js), full width on its own tab.
      const holder = el('div', 'pa-commission');
      if (window.CommissionStructure && !BACKUP) window.CommissionStructure.mount(holder, { kind: 'direct', partner: u, canEdit: level === 'full', reopen: () => openView(u.id) });
      if (holder.childNodes.length) tabs.commission.push(holder);
      const rate = PL.rateGlance(u, season);
      const sLabel = PL.seasonShort(season);
      const numbers = [
        { label: season ? `Students, ${sLabel}` : 'Students', value: num(st.students || 0) },
        { label: 'Applied', value: num(st.applied || 0) },
        { label: 'Offers', value: num(st.offers || 0) },
        { label: 'Visas', value: num(st.visas || 0), tone: 'green' },
      ];
      const S = PL.studentsTab('direct', u.id);
      const todoOf = { Agreement: { words: 'Agreement PDF', act: 'Upload', onClick: PP && level === 'full' ? () => PP.upload(`/api/direct/${u.id}`, reopen) : null }, Login: { words: 'How to apply (portal login or email)', act: 'Add', onClick: PT ? () => editPart('submit') : null }, Campuses: { words: 'Campuses', act: 'Add', onClick: PT ? () => editPart('campuses') : null }, Contacts: { words: 'Contacts', act: 'Add', onClick: PT ? () => editPart('contacts') : null } };
      const todo = (PO() ? PO().missing('direct', u.id) : []).map((k) => todoOf[k]).filter(Boolean);
      if (PT && !u.agreementStart && u.status !== 'Ended') todo.splice(1, 0, { words: 'Agreement start date', act: 'Add', onClick: () => editPart('agreement') });
      const canEdit = !viewer() && !BACKUP;
      const page = PL.profilePage({
        avatar: mark, name: u.name, status: u.status || 'Active', pill: u.status === 'Ended' ? 'red' : u.status && u.status !== 'Active' ? 'amber' : 'green', kindWords: u.type === 'Through a B2B partner' ? 'University, through a partner' : 'University partner',
        line: [placeLine(u), rate ? `commission saved for ${rate.intake}` : ''].filter(Boolean).join(' · '),
        ended: u.status === 'Ended' ? PL.endedLine(u) : '',
        actions: [PL.applyButton(u, mailtoOf), canEdit ? PL.button('btn pa-edit', 'Edit', PT ? () => editPart('name') : () => openEditor(u.id)) : null],
        numbers,
        tabs: [
          { id: 'overview', label: 'Overview', nodes: tabs.overview, always: true },
          { id: 'commission', label: 'Commission', nodes: tabs.commission, wide: true },
          { id: 'students', label: 'Students', count: statOf(u).students || 0, nodes: [S.node], always: true, onShow: S.show },
          { id: 'contacts', label: 'Contacts and login', nodes: tabs.contacts },
          { id: 'agreement', label: 'Agreement', nodes: tabs.agreement },
        ],
        aside: {
          apply: PL.applySummary(u),
          todo: u.status === 'Ended' ? [] : todo,
          foot: canEdit ? PL.stopButton(API, u, { after: async () => { justSaved = u.id; closeEditor(); await loadList(); }, word: 'university' }) : null,
        },
      });
      if (!tabs.overview.length) page.querySelector('.pa-panel-overview').append(none('Nothing written about this university yet.'));
      ed.replaceChildren(page);
      PL.open({ title: 'University', id: u.id });
    }).catch((e) => say('listMsg', e.message, true));
  }

  // The profile the opened university last showed: its Edit window shows in grey the About the panel uses when the box is empty.
  let shownProfile = null;
  function openEditor(id) {
    api(API + '/' + id).then((u) => { uni = u; buildEditor(); }).catch((e) => say('listMsg', e.message, true));
  }
  function closeEditor() { PL.close(); }

  function buildEditor() {
    const ed = $('editor');
    const f = {};
    const form = el('form');
    form.autocomplete = 'off';
    const head = el('div', 'pu-ed-head');
    head.append(el('h2', '', uni.name), el('span', `bp-status ${PILL[uni.status] || 'green'}`, uni.status || 'Active'));
    // As on B2B Partners: the students and visas under the name, and when it was last saved, in the office's date style.
    const st = statOf(uni);
    const saved = uni.updatedAt ? `Saved ${new Date(uni.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\bSept\b/, 'Sep')}${uni.updatedBy ? ' by ' + uni.updatedBy : ''}` : '';
    form.append(head, el('p', 'pu-saved', [st.students ? `${plural(st.visas, 'visa')} from ${plural(st.students, 'student')}` : '', saved].filter(Boolean).join(' · ')));
    if (uni.status === 'Ended') form.append(el('p', 'bp-ended', `${PL.endedLine(uni)}. The students who went through it keep it on their row and card.`));
    // How to apply and the students at a glance, as on its card before (Open portal, the login with copy buttons; applied, offers, visas).


    // 1. The university: its name, its campuses and when the agreement started. (Status, how it is held, when it ends
    // and notes are no longer asked: a partner is always active. Anything stored in them is kept as it is.)
    const s1 = step(1, 'The university', '');
    f.name = text(uni.name, 120);
    // The day the agreement started, on a calendar (as on B2B Partners); a day typed by hand earlier opens on the calendar when it can be read.
    f.agreementStart = text(isoDay(uni.agreementStart) || '', 40);
    f.agreementStart.type = 'date';
    const g1 = el('div', 'pu-fields two');
    g1.append(field('University name', f.name), field('Agreement started', f.agreementStart));
    // About (answer 72): two or three plain sentences; left empty, the panel shows the words kept for a known partner (partner-brands.js).
    // Left empty, the words of its page in Universities are used too (deep review 5): they are shown in grey here, as the panel shows them.
    const brand = window.PartnerBrands && window.PartnerBrands.brandOf(uni.name);
    const shown = shownProfile && shownProfile.id === uni.id && shownProfile.prof;
    const fromPage = !brand && shown && shown.aboutFrom === 'page' ? shown.about : '';
    f.about = area(uni.about, brand ? brand.about : fromPage || 'Two or three plain sentences about the university.');
    f.about.maxLength = (window.PartnerBrands && window.PartnerBrands.ABOUT_MAX) || 600;
    const gAbout = el('div', 'pu-fields'); gAbout.style.marginTop = '16px'; f.about.rows = 4;
    gAbout.append(field('About', f.about, { wide: true, hint: brand ? 'Left empty, the words from its own website (shown in grey) are used.' : fromPage ? 'Left empty, the words from its page in Universities (shown in grey) are used.' : '' }));
    const campusHead = el('h4', 'pu-sub-head', 'Campuses');
    const campuses = repeater([['name', 'Campus', 'e.g. London Campus'], ['city', 'City', 'e.g. London']], uni.campuses, 'Add a campus');
    s1.append(g1, gAbout, campusHead, campuses.node);

    // 2. Application submission: one box, a link or an email; the login only for a link.
    const s2 = step(2, 'How to apply', '');
    f.apply = text(uni.applyPortal || uni.applyEmail, 600, 'e.g. https://apply.university.ac.uk  or  admissions@university.ac.uk');
    f.apply.inputMode = 'url';
    const kind = el('span', 'pu-kind');
    f.applyUser = text(uni.applyUser, 200, 'The username or email used to log in');
    f.applyPassword = text(uni.applyPassword, 200, 'The password');
    f.applyPassword.type = 'password';
    f.applyPassword.autocomplete = 'new-password';
    const peek = btn('btn btn-sm', 'Show', () => { const hidden = f.applyPassword.type === 'password'; f.applyPassword.type = hidden ? 'text' : 'password'; peek.textContent = hidden ? 'Hide' : 'Show'; });
    const pass = el('div', 'pu-pass'); pass.append(f.applyPassword, peek);
    const login = el('div');
    const loginFields = el('div', 'pu-fields two');
    loginFields.append(field('Username', f.applyUser), field('Password', pass));
    login.append(el('h4', 'pu-sub-head', 'Login details'), loginFields);
    const g2 = el('div', 'pu-fields');
    const applyField = field('Portal link or email', f.apply, { wide: true });
    applyField.append(kind);
    // A link asks for its username and password; an email asks for To (this box) and CC, each one or more addresses.
    f.applyCc = text(uni.applyCc, 1200, 'One or more emails, separated by commas');
    const ccField = field('CC', f.applyCc, { wide: true });
    g2.append(applyField, ccField);
    const showKind = () => {
      const v = f.apply.value.trim();
      const isEmail = EMAIL.test(v);
      kind.hidden = !v;
      kind.textContent = '';
      login.hidden = !v || isEmail;
      ccField.hidden = !isEmail;
      applyField.firstChild.textContent = isEmail ? 'To (one or more emails, separated by commas)' : 'Portal link or email';
    };
    f.apply.addEventListener('input', showKind); showKind();
    s2.append(g2, login);

    // 3. Contacts
    const s3 = step(3, 'Contacts', '');
    const contacts = repeater([['name', 'Name', 'e.g. Sam Taylor (Regional Manager)'], ['phone', 'Phone', 'e.g. +44 7700 900000'], ['email', 'Email', 'name@university.ac.uk']], uni.contacts, 'Add a contact');
    s3.append(contacts.node);

    // 4. Payment terms. Answer 74: the commission is uploaded per intake in the panel ("Commission structure by intake"); the bands
    // typed by hand before are no longer asked here, and a save sends none, so the stored ones stay (direct.js clean).
    const s5 = step(4, 'Payment terms', '');
    f.paymentTerms = area(uni.paymentTerms, 'When and how commission is paid.');
    const pay = el('div', 'pu-fields');
    pay.append(field('Payment terms', f.paymentTerms, { wide: true }));
    s5.append(pay);

    // 6. Agreement files: uploaded and removed at once (they are not part of Save).
    const s6 = step(5, 'Agreement files', '');
    const fileList = el('div', 'pu-files');
    const size = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
    // Deep review 5: only the agreements (answer 72): a commission structure's PDF is shown with its table, never here with a Remove
    // (the rule of partner-profile.js isAgreement: a file marked as an agreement, or one saved before 10 Dec 2026 that no commission names).
    const isAgreementFile = (a) => (a.kind ? a.kind === 'agreement' : ![...(uni.commissions || []), ...(uni.commissionStructures || [])].some((c) => c && c.fileId === a.id));
    function drawFiles() {
      const agreementFiles = (uni.agreements || []).filter(isAgreementFile);
      if (!agreementFiles.length) { fileList.replaceChildren(el('p', 'pu-hint', 'No agreement uploaded yet.')); return; }
      fileList.replaceChildren(...agreementFiles.map((a) => {
        const row = el('div', 'pu-file');
        const link = BACKUP ? el('span', '', a.name) : el('a', 'pu-link', a.name);
        if (!BACKUP) { link.href = `/api/direct/${uni.id}/files/${a.id}`; link.setAttribute('download', a.name); }
        const info = el('span', 'pu-hint', `${size(a.size)} · uploaded ${new Date(a.uploadedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\bSept\b/, 'Sep')}${a.uploadedBy ? ' by ' + a.uploadedBy : ''}${a.validFrom ? ' · valid from ' + dayOf(a.validFrom) : ''}`);
        const rm = btn('pu-remove', 'Remove', async () => {
          if (!(await window.NiecUI.confirm(`Remove the agreement file ${a.name}?`, { title: 'Remove this file?', confirmText: 'Remove', danger: true }))) return;
          try { uni.agreements = (await api(`/api/direct/${uni.id}/files/${a.id}/delete`, {})).agreements; drawFiles(); loadList(); } catch (e) { say('editMsg', e.message, true); }
        });
        row.append(link, info, rm);
        return row;
      }));
    }
    drawFiles();
    // Answer 74 (10 Dec 2026): a PDF only, marked as an agreement, with the day it is valid from if wanted (as the panel's Upload
    // agreement, partner-panel.js). Files uploaded before (Word, pictures) stay in the list above.
    const pick = el('input'); pick.type = 'file'; pick.accept = '.pdf,application/pdf'; pick.setAttribute('aria-label', 'The agreement (PDF)');
    const pickWrap = el('label', 'p-field pu-agree-pick');
    pickWrap.append(el('span', 'p-label', 'The agreement (PDF, 10 MB at most)'), pick);
    const valid = window.Portal.field('Valid from (optional)', { kind: 'date', hint: 'The day this agreement or renewal starts.' });
    const up = btn('btn btn-sm', 'Upload agreement', async () => {
      const file = pick.files && pick.files[0];
      if (!file) { say('editMsg', 'Choose the agreement PDF first.', true); return; }
      if (!/\.pdf$/i.test(file.name)) { say('editMsg', 'Please choose a PDF.', true); return; }
      if (file.size > 10 * 1024 * 1024) { say('editMsg', 'That file is too large (the limit is 10 MB).', true); return; }
      say('editMsg', 'Uploading...'); up.disabled = true;
      try {
        const q = `name=${encodeURIComponent(file.name)}&kind=agreement${valid.input.value ? '&validFrom=' + encodeURIComponent(valid.input.value) : ''}`;
        const res = await fetch(`/api/direct/${uni.id}/files?${q}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Could not upload it.');
        uni.agreements = json.agreements; pick.value = ''; valid.input.value = ''; drawFiles(); loadList(); say('editMsg', ''); window.NiecUI.toast('Agreement uploaded', { type: 'success' });
      } catch (e) { say('editMsg', e.message, true); }
      up.disabled = false;
    });
    const picker = el('div', 'pu-agree-up'); picker.append(pickWrap, valid.wrap, up);
    s6.append(fileList, picker);

    form.append(s1, s2, s3, s5, s6);

    const bar = el('div', 'pu-savebar');
    const save = el('button', 'btn btn-primary', 'Save'); save.type = 'submit';
    const close = btn('btn', 'Cancel', () => (BACKUP ? closeEditor() : openView(uni.id)));
    const msg = el('div', 'msg grow'); msg.id = 'editMsg'; msg.setAttribute('role', 'status');
    bar.append(save, close, msg);
    // Version 1.6 (E2, the owner, answer 32): Stop working with (kept under Past universities with its files, nothing lost) or Start
    // again, and Delete only for a university added by mistake that nothing refers to (the server says what does, and refuses otherwise).
    let inUseNote = null;
    if (!BACKUP) {
      const after = async () => { justSaved = uni.id; closeEditor(); await loadList(); };
      const { buttons, note } = PL.adminButtons(API, uni, { after, word: 'university' });
      bar.append(...buttons);
      inUseNote = note;
    }
    form.append(bar);
    if (inUseNote) form.append(inUseNote);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(Object.entries(f).map(([k, i]) => [k, i.value]));
      Object.assign(body, { campuses: campuses.values(), contacts: contacts.values() });
      // An older day typed by hand that the calendar cannot read is kept until a day is chosen.
      if (!body.agreementStart && uni.agreementStart && !isoDay(uni.agreementStart)) body.agreementStart = uni.agreementStart;
      // What the page no longer asks is sent back as it was, so nothing stored is lost; the status changes only with Stop working with
      // and Start again (version 1.6).
      Object.assign(body, { status: uni.status || 'Active', type: uni.type || 'Direct', via: uni.via || '', agreementEnd: uni.agreementEnd || '', notes: uni.notes || '' });
      say('editMsg', 'Saving...');
      try {
        uni = await api('/api/direct/' + uni.id, body);
        // A link or email that is not a real address is not kept: say so instead of losing it quietly.
        if (body.apply.trim() && !uni.applyPortal && !uni.applyEmail) window.NiecUI.toast('Saved, but the link was not kept: use a web address or an email address.', { type: 'error' });
        else if (uni.applyEmail && String(body.applyCc || '').trim() && !uni.applyCc) window.NiecUI.toast('Saved, but CC was not kept: write email addresses separated by commas.', { type: 'error' });
        else window.NiecUI.toast('Saved', { type: 'success' });
        // Straight back to the list, where the saved card glows once (as on B2B Partners).
        justSaved = uni.id;
        closeEditor();
        await loadList();
      } catch (err) { say('editMsg', err.message, true); }
    });

    if (BACKUP) { // look only: every box is locked and every button except the way back is gone
      form.querySelectorAll('input, textarea, select').forEach((i) => { i.disabled = true; });
      form.querySelectorAll('button').forEach((b) => { if (b !== close && !b.classList.contains('pu-back') && b !== peek) b.hidden = true; });
      picker.hidden = true;
    }
    ed.replaceChildren(form);
    PL.open({ title: 'University', id: uni.id });
    if (BACKUP) say('editMsg', 'As in the backup (agreement files are not kept in backups).');
  }

  // Everyone but Admin looks only, and the heading says so.
  async function setLevel() {
    if (BACKUP) return;
    try { level = (await api('/api/partner-access')).direct || 'team'; } catch (e) { level = 'team'; }
    if (!viewer()) { $('adminOnly').hidden = true; return; } // other accounts now look at this page too, so it is no longer "Admin only"
    $('adminOnly').textContent = 'View only';
    document.querySelector('.pu-intro').textContent = level === 'commission'
      ? 'Where to apply, contacts, agreements and commission. View only; Admin edits.'
      : 'Where to apply, campuses, contacts and agreements. View only; Admin edits.';
  }
  // Answer 87: an address that names a university (?partner=ID, the browser's Back and Forward) opens its page.
  setLevel().then(loadList).then(() => { if (!BACKUP) PL.route((id) => openView(id)); });
})();
