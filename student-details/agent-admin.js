// Partners > Agents, Admin's and the Manager's part of answer 76 (the owner, 10 Dec 2026): the agents' registration requests above the
// list (agent-requests-box.js), and on an opened agent its Commission share ("80% to the agent, 20% to the head office", set and changed by
// Admin only) and the agent's logins (owner and team). The server (agent-portal.js) checks every right; the Manager reads the share.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => String(Math.round(Number(n) * 100) / 100);
  async function api(url, body) {
    const res = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Something went wrong. Please try again.');
    return out;
  }

  // The registration requests, above the list of agents (only shown when one is waiting or was decided).
  function requestsBox() {
    const list = document.getElementById('listView');
    if (!list || !window.AgentRequests || document.getElementById('agReqs')) return;
    const sec = document.createElement('section');
    sec.id = 'agReqs';
    sec.className = 'bp-panel ag-reqs';
    sec.innerHTML = '<div class="bp-panel-head"><h3>Registration requests <span class="ag-count" id="agReqCount"></span></h3></div><div id="agReqBody"></div>';
    sec.hidden = true;
    // Round 17 (answer 87): under the Partners tabs, over the list, so the tabs stand where they stand on every other Partners tab.
    list.querySelector('.bp-tools').after(sec);
    // Round 13: opened from Today's line (/agents#agReqs), the requests come into view once drawn.
    window.AgentRequests.mount(document.getElementById('agReqBody'), { onCount: (n) => { document.getElementById('agReqCount').textContent = n ? String(n) : ''; sec.hidden = false; if (location.hash === '#agReqs') sec.scrollIntoView({ block: 'start' }); }, onApproved: () => { if (window.PartnersList && window.PartnersList.reload) window.PartnersList.reload(); } });
  }

  // The Commission share and the logins, as a part of the opened agent (b2b-page.js calls this).
  async function mount(page, agent, reopen) {
    let d;
    try { d = await api(`/api/agents/${agent.id}/commission-share`); } catch { return; }
    const s = document.createElement('section');
    s.className = 'bp-panel ag-share';
    const share = d.share;
    const line = share == null ? '<p class="bp-notes">Not set yet. The agent\'s owner sees "Your commission share is not set yet".</p>'
      : `<p class="bp-notes"><b>${fmt(share)}%</b> to the agent, <b>${fmt(100 - share)}%</b> to the head office</p>${d.by ? `<p class="bp-hero-sub">Set by ${esc(d.by)}${d.at ? `, ${esc(window.Portal && window.Portal.day ? window.Portal.day(d.at.slice(0, 10)) : d.at.slice(0, 10))}` : ''}</p>` : ''}`;
    s.innerHTML = `<div class="bp-panel-head"><h3>Commission share</h3></div>${line}
      <p class="bp-hero-sub">The agent's owner sees, for each university, NIEC's rate times this share (for example 15% x 80% = 12%), never NIEC's own rate or the partner.</p>
      <div data-role="form" hidden><label class="ag-dim">Percent to the agent <input class="ag-input" data-role="share" type="number" min="0" max="100" step="0.01" value="${share == null ? '' : esc(fmt(share))}" style="width:110px"></label><p class="ag-msg" data-role="msg"></p></div>`;
    if (d.canSet) {
      const bar = document.createElement('div');
      bar.className = 'ag-actions';
      const editBtn = document.createElement('button');
      editBtn.type = 'button'; editBtn.className = 'btn btn-sm'; editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', async () => {
        const form = s.querySelector('[data-role="form"]');
        if (form.hidden) { form.hidden = false; editBtn.textContent = 'Save'; s.querySelector('[data-role="share"]').focus(); return; }
        const v = s.querySelector('[data-role="share"]').value.trim();
        const msg = s.querySelector('[data-role="msg"]');
        msg.textContent = '';
        if (v !== '' && !(Number(v) > 0 && Number(v) <= 100)) { msg.textContent = 'Write a percent above 0 and at most 100, for example 80.'; return; }
        const ask = v === '' ? `Clear ${agent.name}'s commission share? Its owner will see that the share is not set yet.` : `${agent.name} gets ${fmt(v)}% of NIEC's commission and the head office keeps ${fmt(100 - Number(v))}%. Save this?`;
        if (window.NiecUI && !(await window.NiecUI.confirm(ask, { title: 'Commission share', confirmText: 'Save' }))) return;
        editBtn.disabled = true;
        try { await api(`/api/agents/${agent.id}/commission-share`, { share: v === '' ? null : Number(v) }); if (window.NiecUI) window.NiecUI.toast('Commission share saved.', { type: 'success' }); reopen(); } catch (e) { msg.textContent = e.message; editBtn.disabled = false; }
      });
      // Round 15 (keyboard): Escape in the open box closes it (not the whole panel) and gives the keyboard back to Edit.
      escCloses(s, s.querySelector('[data-role="form"]'), () => { editBtn.textContent = 'Edit'; editBtn.focus(); });
      bar.append(editBtn);
      s.append(bar);
    } else {
      // Round 13 (11 Dec 2026): the Manager reads the share and is told who changes it (answer 76.5), instead of a part with no button.
      const only = document.createElement('p');
      only.className = 'bp-hero-sub ag-share-only';
      only.textContent = 'Only Admin sets or changes the commission share.';
      s.append(only);
    }
    // The agent's account manager (answers 80.2 and 84): the person at NIEC (Business Development) who looks after the agent, shown on the
    // agent's Today with Call, WhatsApp and Email. Admin and the Manager set it; the agent only reads it.
    const contact = document.createElement('section');
    contact.className = 'bp-panel ag-niec-contact';
    const c = d.contact || null;
    const say = c ? [c.name, c.phone, c.email, c.whatsapp ? `WhatsApp ${c.whatsapp}` : ''].filter(Boolean) : [];
    contact.innerHTML = `<div class="bp-panel-head"><h3>Account manager</h3></div>${c ? `<p class="bp-notes">${say.map(esc).join('<br>')}</p>${c.by ? `<p class="bp-hero-sub">Set by ${esc(c.by)}${c.at ? `, ${esc(window.Portal && window.Portal.day ? window.Portal.day(c.at.slice(0, 10)) : c.at.slice(0, 10))}` : ''}</p>` : ''}` : '<p class="bp-notes">Not set. The agent sees no account manager on its Today.</p>'}
      <p class="bp-hero-sub">The person at NIEC (Business Development) who looks after this agent: shown on the agent's Today with Call, WhatsApp and Email.</p>
      <div data-role="form" class="ag-contact-form" hidden>
        <label class="ag-dim">Name <input class="ag-input" data-role="name" maxlength="80" value="${esc(c ? c.name : '')}"></label>
        <label class="ag-dim">Phone <input class="ag-input" data-role="phone" type="tel" maxlength="40" value="${esc(c ? c.phone : '')}"></label>
        <label class="ag-dim">Email <input class="ag-input" data-role="email" type="email" maxlength="160" value="${esc(c ? c.email : '')}"></label>
        <label class="ag-dim">WhatsApp <input class="ag-input" data-role="whatsapp" type="tel" maxlength="40" value="${esc(c ? c.whatsapp : '')}"></label>
        <p class="ag-msg" data-role="msg"></p></div>`;
    if (d.canSetContact) {
      const bar = document.createElement('div');
      bar.className = 'ag-actions';
      const form = contact.querySelector('[data-role="form"]');
      const val = (k) => contact.querySelector(`[data-role="${k}"]`).value.trim();
      const editBtn = document.createElement('button');
      editBtn.type = 'button'; editBtn.className = 'btn btn-sm'; editBtn.textContent = c ? 'Edit' : 'Set the account manager';
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button'; clearBtn.className = 'btn btn-sm'; clearBtn.textContent = 'Clear'; clearBtn.hidden = !c;
      const send = async (value) => {
        const msg = contact.querySelector('[data-role="msg"]');
        msg.textContent = '';
        editBtn.disabled = true; clearBtn.disabled = true;
        try { await api(`/api/agents/${agent.id}/niec-contact`, { contact: value }); if (window.NiecUI) window.NiecUI.toast(value ? 'Account manager saved.' : 'Account manager cleared.', { type: 'success' }); reopen(); } catch (e) { msg.textContent = e.message; form.hidden = false; editBtn.disabled = false; clearBtn.disabled = false; }
      };
      editBtn.addEventListener('click', async () => {
        if (form.hidden) { form.hidden = false; editBtn.textContent = 'Save'; contact.querySelector('[data-role="name"]').focus(); return; }
        const value = { name: val('name'), phone: val('phone'), email: val('email'), whatsapp: val('whatsapp') };
        if (!value.name && !value.phone && !value.email && !value.whatsapp) { contact.querySelector('[data-role="msg"]').textContent = 'Write at least the name and one way to reach them, or press Clear.'; return; }
        if (window.NiecUI && !(await window.NiecUI.confirm(`${agent.name} will see this account manager on its Today: ${[value.name, value.phone, value.email, value.whatsapp ? `WhatsApp ${value.whatsapp}` : ''].filter(Boolean).join(', ')}. Save it?`, { title: 'Account manager', confirmText: 'Save' }))) return;
        send(value);
      });
      clearBtn.addEventListener('click', async () => {
        if (window.NiecUI && !(await window.NiecUI.confirm(`${agent.name} will no longer see an account manager on its Today.`, { title: 'Clear the account manager?', confirmText: 'Clear', danger: true }))) return;
        send(null);
      });
      escCloses(contact, form, () => { editBtn.textContent = c ? 'Edit' : 'Set the account manager'; editBtn.focus(); }); // round 15, as above
      bar.append(clearBtn, editBtn);
      contact.append(bar);
    }
    const logins = document.createElement('section');
    logins.className = 'bp-panel ag-logins';
    logins.innerHTML = `<div class="bp-panel-head"><h3>Logins</h3></div>${d.logins.length
      ? `<div class="bp-people">${d.logins.map((l) => `<div class="bp-person"><div class="bp-lines"><span class="bp-strong">${esc(l.name)}${l.owner ? ' (owner)' : ''}</span><span>${esc(l.username)}${l.email ? ` · ${esc(l.email)}` : ''}</span><span>${l.disabled ? 'Turned off' : l.notSetUp ? 'Not logged in yet' : 'Active'}</span></div></div>`).join('')}</div><p class="bp-hero-sub">Turn a login off on Users. Ending the agent stops every login of it.</p>`
      : '<p class="bp-notes">No login yet. An agent gets one when its registration is approved.</p>'}`;
    const papers = await papersParts(agent, reopen);
    const bar = page.querySelector('.bp-viewbar, .pl-viewbar');
    if (bar) { bar.before(s); bar.before(contact); papers.forEach((x) => bar.before(x)); bar.before(logins); } else page.append(s, contact, ...papers, logins);
  }

  // Answer 83: "Bank details" and "Registration documents" of the agent, for Admin and the Manager (the server sends them to no one
  // else). The bank details have their own small Edit (answer 75); a new logo or certificate is uploaded beside the old one, which is
  // kept with its date. Each change is written in Activity by the server, never the account number.
  // Round 15 (keyboard): Escape inside a part's open Edit box closes that box only (the panel's own Escape would close the whole agent
  // and lose what was typed), then `after` puts the button back and gives it the keyboard.
  function escCloses(part, form, after) {
    part.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || form.hidden || !form.contains(e.target)) return;
      e.preventDefault(); e.stopPropagation();
      form.hidden = true;
      after();
    });
  }
  async function papersParts(agent, reopen) {
    const P = window.AgentPapers;
    if (!P) return [];
    let d;
    try { d = await api(`/api/agents/${agent.id}/papers`); } catch { return []; }
    const toast = (m, type = 'success') => { if (window.NiecUI) window.NiecUI.toast(m, { type }); };
    const head = (title) => { const h = P.el('div', 'bp-panel-head'); h.append(P.el('h3', '', title)); return h; };
    // Bank details.
    const bank = P.el('section', 'bp-panel agp-panel agp-bank');
    bank.append(head('Bank details'), P.bank(d.bank, { open: true }));
    if (d.bank && d.bank.at) bank.append(P.el('p', 'bp-hero-sub', `${d.bank.by ? `Set by ${d.bank.by}, ` : ''}${P.day(d.bank.at)}`));
    bank.append(P.el('p', 'bp-hero-sub', "NIEC pays the agent's commission to this account. The agent's owner sees it with the account number hidden but for its last 4 characters, and cannot change it."));
    const form = P.el('div', 'agp-form');
    form.hidden = true;
    const b = d.bank || {};
    const box = (label, key, value, extra = {}) => { const l = P.el('label', 'ag-dim', label); const i = P.el('input', 'ag-input'); i.dataset.role = key; i.maxLength = extra.max || 120; i.value = value || ''; i.autocomplete = 'off'; i.spellcheck = false; l.append(i); if (extra.help) l.append(P.el('small', 'agp-help', extra.help)); form.append(l); return i; };
    box('Account holder name', 'holder', b.holder);
    box('Bank name', 'bank', b.bank);
    box('Branch', 'branch', b.branch);
    box('Account number', 'account', typeof b.account === 'string' ? b.account : '', { max: 60, help: 'Digits, letters and spaces, 6 to 34 characters.' });
    box('SWIFT / BIC code', 'swift', b.swift, { max: 20, help: '8 or 11 letters and digits, or empty.' });
    const msg = P.el('p', 'ag-msg');
    form.append(msg);
    bank.append(form);
    const bar = P.el('div', 'ag-actions');
    const cancel = P.el('button', 'btn btn-sm', 'Cancel'); cancel.type = 'button'; cancel.hidden = true;
    const edit = P.el('button', 'btn btn-sm', d.bank ? 'Edit' : 'Add bank details'); edit.type = 'button';
    cancel.addEventListener('click', () => { form.hidden = true; cancel.hidden = true; edit.textContent = d.bank ? 'Edit' : 'Add bank details'; msg.textContent = ''; edit.focus(); });
    escCloses(bank, form, () => { cancel.hidden = true; edit.textContent = d.bank ? 'Edit' : 'Add bank details'; msg.textContent = ''; edit.focus(); }); // round 15
    edit.addEventListener('click', async () => {
      if (form.hidden) { form.hidden = false; cancel.hidden = false; edit.textContent = 'Save'; form.querySelector('input').focus(); return; }
      const v = (k) => form.querySelector(`[data-role="${k}"]`).value.trim();
      const value = { holder: v('holder'), bank: v('bank'), branch: v('branch'), account: v('account'), swift: v('swift') };
      msg.textContent = '';
      if (!value.holder || !value.bank || !value.branch || !value.account) { msg.textContent = 'Write the account holder, the bank, the branch and the account number.'; return; }
      if (window.NiecUI && !(await window.NiecUI.confirm(`Save these bank details for ${agent.name}? NIEC pays its commission to this account.`, { title: 'Bank details', confirmText: 'Save' }))) return;
      edit.disabled = true;
      try { await api(`/api/agents/${agent.id}/papers/bank`, { bank: value }); toast('Bank details saved.'); reopen(); } catch (e) { msg.textContent = e.message; edit.disabled = false; }
    });
    bar.append(cancel, edit);
    bank.append(bar);
    // Registration documents.
    const docs = P.el('section', 'bp-panel agp-panel agp-docs-panel');
    docs.append(head('Registration documents'));
    const legal = P.el('p', 'bp-notes'); legal.append(P.el('span', 'agp-label', 'Company legal name '), P.el('b', '', agent.name)); docs.append(legal);
    const list = P.el('div', 'agp-docs');
    const url = (kind, f) => `/api/agents/${agent.id}/papers/${kind}${f ? `/${encodeURIComponent(f.id)}` : ''}`;
    [['logo', 'Company logo', d.logos], ['certificate', 'Business registration certificate', d.certificates]].forEach(([kind, label, files]) => {
      const newest = files[0] || null;
      list.append(P.doc(label, newest, url(kind, newest), { logo: kind === 'logo', note: newest && newest.from === 'registration' ? 'sent with the registration' : '' }));
      if (files.length > 1) {
        const older = P.el('details', 'agp-older');
        older.append(P.el('summary', 'ag-dim', `Earlier ${kind === 'logo' ? 'logos' : 'certificates'} (${files.length - 1})`));
        files.slice(1).forEach((f) => older.append(P.doc(label, f, url(kind, f))));
        list.append(older);
      }
    });
    docs.append(list);
    docs.append(P.el('p', 'bp-hero-sub', 'A new file is added beside the old one, which is kept with its date. Logo: PNG, JPG or WEBP, 2 MB. Certificate: PDF, JPG or PNG, 5 MB.'));
    const dmsg = P.el('p', 'ag-msg');
    docs.append(dmsg);
    const dbar = P.el('div', 'ag-actions');
    [['logo', 'Upload a new logo', 'image/png,image/jpeg,image/webp', 2], ['certificate', 'Upload a new certificate', 'application/pdf,image/png,image/jpeg', 5]].forEach(([kind, words, accept, mb]) => {
      const input = P.el('input'); input.type = 'file'; input.accept = accept; input.hidden = true;
      const go = P.el('button', 'btn btn-sm', words); go.type = 'button';
      go.addEventListener('click', () => input.click());
      input.addEventListener('change', async () => {
        const f = input.files[0];
        input.value = '';
        if (!f) return;
        dmsg.textContent = '';
        if (f.size > mb * 1048576) { dmsg.textContent = `That file is larger than ${mb} MB.`; return; }
        if (window.NiecUI && !(await window.NiecUI.confirm(`Add ${f.name} as ${agent.name}'s ${kind === 'logo' ? 'company logo' : 'business registration certificate'}? The one before is kept with its date.`, { title: words, confirmText: 'Upload' }))) return;
        go.disabled = true;
        try {
          const res = await fetch(`/api/agents/${agent.id}/papers/${kind}?name=${encodeURIComponent(f.name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: f });
          const out = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(out.error || 'The file could not be uploaded.');
          toast(kind === 'logo' ? 'New logo added.' : 'New certificate added.');
          reopen();
        } catch (e) { dmsg.textContent = e.message; go.disabled = false; }
      });
      dbar.append(input, go);
    });
    docs.append(dbar);
    return [bank, docs];
  }

  window.AgentAdmin = { mount, requestsBox };
  if (document.body && document.body.dataset.kind === 'agents') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', requestsBox); else requestsBox();
  }
})();
