// One part of an opened partner changed at a time (answer 75, the owner, 10 Dec 2026): in the side panel of a B2B partner and of a
// Partner University, each part (About, How to submit, Contacts, Agreements' start day, Notes, and on a university its Campuses and
// Payment terms) has its own small Edit next to its title. It opens a small window with only that part; Save sends the whole card, as
// the long Edit form always did, read fresh from the server a moment before, with only that part changed, so nothing else is lost (the
// password, the contacts, the commissions, About, the notes). Nothing is written until Save (the rule of 16 Nov 2026); Cancel keeps nothing.
// Admin and the Manager only (answer 35): the pages offer it only to accounts with the partners in full, and the server refuses others.
//
//   PartnerParts.bodyOf(kind, rec)             the save body that keeps everything the record holds ('b2b' or 'direct')
//   PartnerParts.bodyFor(kind, rec, changes)   the same with only `changes` different
//   PartnerParts.editButton(words, onClick)    the small "Edit" beside a part's title
//   PartnerParts.edit({ kind, api, part, title, statuses, about, after })   opens the window of one part
(function (root) {
  const s = (v) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
  const list = (v) => (Array.isArray(v) ? v : []);

  // Everything a save of the card carries, taken from the record as the server sent it. The lists a save leaves out on purpose (a B2B
  // partner's old commission list, a university's typed commission bands) are not sent, so the server keeps the stored ones; the files
  // and the commission structures are never part of a save.
  function bodyOf(kind, rec) {
    const r = rec || {};
    const out = {
      name: s(r.name), status: s(r.status), agreementStart: s(r.agreementStart), agreementEnd: s(r.agreementEnd),
      contacts: list(r.contacts).map((c) => ({ name: s(c && c.name), phone: s(c && c.phone), email: s(c && c.email) })),
      apply: s(r.applyPortal || r.applyEmail), applyUser: s(r.applyUser), applyPassword: s(r.applyPassword), applyCc: s(r.applyCc),
      notes: s(r.notes), about: s(r.about),
    };
    if (kind === 'direct') {
      Object.assign(out, {
        type: s(r.type) || 'Direct', via: s(r.via), paymentTerms: s(r.paymentTerms),
        campuses: list(r.campuses).map((c) => ({ name: s(c && c.name), city: s(c && c.city) })),
      });
    } else out.city = s(r.city);
    return out;
  }
  const bodyFor = (kind, rec, changes) => ({ ...bodyOf(kind, rec), ...(changes || {}) });

  // The words of each part's window and of the line that says it is saved.
  const TITLES = {
    name: 'Name and status', about: 'About', submit: 'How to submit', contacts: 'Contacts', agreement: 'Agreement started',
    notes: 'Notes', campuses: 'Campuses', payment: 'Payment terms',
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = { bodyOf, bodyFor, TITLES }; return; }

  // ---- in the page ----
  const P = () => root.Portal;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const btn = (cls, words, onClick) => { const b = el('button', cls, words); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; };
  const PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>';
  function editButton(words, onClick, label) {
    const b = btn('btn btn-sm pp-part-edit', '', onClick);
    b.innerHTML = PENCIL;
    b.append(document.createTextNode(words || 'Edit'));
    if (label) { b.title = label; b.setAttribute('aria-label', label); }
    return b;
  }
  const ONE_EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
  const isEmail = (v) => { const parts = String(v || '').split(/[\s,;]+/).filter(Boolean); return parts.length > 0 && parts.every((x) => ONE_EMAIL.test(x)); };
  const looksLikeLink = (v) => { let x = String(v || '').trim(); if (!/^[a-z][a-z0-9+.-]*:/i.test(x) && /^[\w-]+(\.[\w-]+)+(:\d+)?([/?#].*)?$/.test(x)) x = 'https://' + x; try { const u = new URL(x); return /^https?:$/.test(u.protocol) && u.hostname.includes('.'); } catch (e) { return false; } };
  const isoDay = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '').trim()) ? String(v).trim() : '');

  // Rows of boxes (contacts, campuses), each with Remove, and "+ Add".
  function rows(cols, items, addWords) {
    const node = el('div', 'pp-rows');
    const box = el('div', 'pp-rows-list');
    const all = [];
    const add = (item, focus) => {
      const row = el('div', 'pp-row');
      row.style.setProperty('--cols', String(cols.length));
      const inputs = {};
      cols.forEach(([k, label, ph]) => { const f = P().field(label, { value: item[k], placeholder: ph, max: 300 }); inputs[k] = f.input; row.append(f.wrap); });
      const rec = { inputs };
      const rm = btn('pp-row-remove', 'Remove', () => { row.remove(); all.splice(all.indexOf(rec), 1); });
      row.append(rm);
      all.push(rec); box.append(row);
      if (focus) setTimeout(() => inputs[cols[0][0]].focus(), 0);
    };
    (items || []).forEach((it) => add(it));
    node.append(box, btn('btn btn-sm pp-rows-add', '+ ' + addWords, () => add({}, true)));
    return { node, all, values: () => all.map((r) => Object.fromEntries(Object.entries(r.inputs).map(([k, i]) => [k, i.value.trim()]))).filter((r) => Object.values(r).some(Boolean)) };
  }

  // The window of one part. `api` is the card's address ('/api/b2b/ID' or '/api/direct/ID').
  async function edit({ kind, api, part, statuses, about: aboutHint, after }) {
    let rec;
    try { rec = await P().api(api); } catch (e) { root.NiecUI.toast(e.message, { type: 'error' }); return; }
    const title = TITLES[part] || 'Edit';
    P().dialog(title, (body, close) => {
      const dlg = body.closest('dialog'); if (dlg) dlg.classList.add('pp-part-dialog', `pp-part-${part}`);
      const form = el('div', 'p-form pp-part-form');
      const wrong = [];
      const mark = (input, words) => { wrong.push(input); if (root.NiecUI && root.NiecUI.fieldError) root.NiecUI.fieldError(input, words); };
      let read = () => ({});
      let check = () => {};
      form.append(el('p', 'pp-part-who', rec.name || ''));
      if (part === 'name') {
        const name = P().field('Name', { value: rec.name, max: 120, required: true, wide: true });
        const choices = (statuses && statuses.length ? statuses : ['Active', 'Pending', 'On hold']).filter((x) => x !== 'Ended' || rec.status === 'Ended');
        const status = P().field('Status', { kind: 'select', choices, value: rec.status || 'Active' });
        const blank = status.input.querySelector('option[value=""]'); if (blank) blank.remove();
        form.append(name.wrap, status.wrap);
        let city = null;
        if (kind === 'b2b') { city = P().field('City or country', { value: rec.city, max: 300, wide: true }); form.append(city.wrap); }
        if (rec.status === 'Ended') form.append(el('p', 'p-hint', 'Stopped working with: Start again at the bottom of the panel sets it back to Active.'));
        check = () => { if (!name.input.value.trim()) mark(name.input, 'Write the name.'); };
        read = () => ({ name: name.input.value.trim(), status: status.input.value || rec.status || 'Active', ...(city ? { city: city.input.value.trim() } : {}) });
      } else if (part === 'about') {
        const max = (root.PartnerBrands && root.PartnerBrands.ABOUT_MAX) || 600;
        const f = P().field('About', { kind: 'area', value: rec.about, max, wide: true, placeholder: aboutHint || `Two or three plain sentences about the ${kind === 'b2b' ? 'partner' : 'university'}.`, hint: aboutHint ? 'Left empty, the words shown in grey are used.' : '' });
        f.input.rows = 5;
        form.append(f.wrap);
        read = () => ({ about: f.input.value.trim() });
      } else if (part === 'submit') {
        const apply = P().field('Portal link or email', { value: rec.applyPortal || rec.applyEmail, max: 600, wide: true, placeholder: 'https://portal.partner.com  or  applications@partner.com' });
        const cc = P().field('CC', { value: rec.applyCc, max: 1200, wide: true, placeholder: 'One or more emails, separated by commas' });
        const user = P().field('Username', { value: rec.applyUser, max: 200, placeholder: 'The username or email used to log in' });
        const pass = P().field('Password', { value: rec.applyPassword, max: 200, placeholder: 'The password' });
        pass.input.type = 'password'; pass.input.autocomplete = 'new-password';
        const peek = btn('btn btn-sm pp-peek', 'Show', () => { const hid = pass.input.type === 'password'; pass.input.type = hid ? 'text' : 'password'; peek.textContent = hid ? 'Hide' : 'Show'; });
        const passRow = el('div', 'pp-pass'); pass.input.replaceWith(passRow); passRow.append(pass.input, peek);
        const login = el('div', 'pp-login'); login.append(user.wrap, pass.wrap);
        const label = apply.wrap.querySelector('.p-label');
        const show = () => { const v = apply.input.value.trim(); const mail = isEmail(v); login.hidden = !v || mail; cc.wrap.hidden = !mail; if (label && label.firstChild) label.firstChild.textContent = mail ? 'To (one or more emails, separated by commas)' : 'Portal link or email'; };
        apply.input.addEventListener('input', show); show();
        form.append(apply.wrap, cc.wrap, login);
        check = () => {
          const v = apply.input.value.trim();
          if (v && !isEmail(v) && !looksLikeLink(v)) mark(apply.input, 'Write a web address (https://...) or one or more email addresses.');
          if (v && isEmail(v) && cc.input.value.trim() && !isEmail(cc.input.value.trim())) mark(cc.input, 'Write one or more email addresses, separated by commas.');
        };
        // The login of a link is kept as typed; an email keeps no login (as the long form did).
        read = () => ({ apply: apply.input.value.trim(), applyCc: cc.input.value.trim(), applyUser: user.input.value.trim(), applyPassword: pass.input.value });
      } else if (part === 'contacts') {
        const r = rows([['name', 'Name', 'e.g. Sam Taylor (Partner manager)'], ['phone', 'Phone', 'e.g. +44 7700 900000'], ['email', 'Email', 'name@partner.com']], rec.contacts || [], 'Add a contact');
        form.append(r.node);
        check = () => r.all.forEach((x) => {
          const e = x.inputs.email.value.trim(); const ph = x.inputs.phone.value.trim();
          if (e && !ONE_EMAIL.test(e)) mark(x.inputs.email, 'That email address does not look right.');
          if (ph && (ph.match(/\d/g) || []).length < 6) mark(x.inputs.phone, 'That is not a phone number.');
        });
        read = () => ({ contacts: r.values() });
      } else if (part === 'campuses') {
        const r = rows([['name', 'Campus', 'e.g. London Campus'], ['city', 'City', 'e.g. London']], rec.campuses || [], 'Add a campus');
        form.append(r.node);
        read = () => ({ campuses: r.values() });
      } else if (part === 'agreement') {
        const f = P().field('Agreement started', { kind: 'date', value: isoDay(rec.agreementStart), hint: 'The day the agreement with NIEC started.' });
        form.append(f.wrap);
        if (rec.agreementStart && !isoDay(rec.agreementStart)) form.append(el('p', 'p-hint', `Was "${rec.agreementStart}". Choose the day; left empty, it stays as it was.`));
        read = () => ({ agreementStart: f.input.value || (isoDay(rec.agreementStart) ? '' : s(rec.agreementStart)) });
      } else if (part === 'notes' || part === 'payment') {
        const key = part === 'notes' ? 'notes' : 'paymentTerms';
        const f = P().field(title, { kind: 'area', value: rec[key], max: 12000, wide: true, placeholder: part === 'payment' ? 'When and how commission is paid.' : '' });
        f.input.rows = 6;
        form.append(f.wrap);
        read = () => ({ [key]: f.input.value });
      }
      const msg = el('p', 'p-msg'); msg.setAttribute('role', 'alert');
      const foot = el('div', 'p-dialog-foot');
      const save = btn('btn btn-primary', 'Save', async () => {
        wrong.length = 0; msg.textContent = ''; msg.className = 'p-msg';
        check();
        if (wrong.length) { wrong[0].focus(); msg.className = 'p-msg error'; msg.textContent = 'Nothing was saved: correct the box marked in red.'; return; }
        save.disabled = true; dlg.dataset.busy = '1';
        try {
          // The card as it is now on the server, with only this part changed: what someone else saved meanwhile in another part stays.
          const fresh = await P().api(api);
          const saved = await P().api(api, bodyFor(kind, fresh, read()));
          delete dlg.dataset.busy;
          close(true);
          root.NiecUI.toast(`${title} saved for ${saved.name || rec.name}.`, { type: 'success' });
          if (after) after(saved);
        } catch (e) {
          delete dlg.dataset.busy; save.disabled = false;
          msg.className = 'p-msg error'; msg.textContent = e.message;
        }
      });
      foot.append(btn('btn', 'Cancel', () => close()), save);
      body.append(form, msg, foot);
      setTimeout(() => { const first = form.querySelector('input, textarea, select'); if (first) first.focus(); }, 0);
    });
  }

  root.PartnerParts = { bodyOf, bodyFor, TITLES, editButton, edit };
}(typeof self !== 'undefined' ? self : this));
