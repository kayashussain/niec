// The agents' registration requests (the owner, 10 Dec 2026, CLAUDE.md answer 76.1 and 76.6), for Admin and the Manager on Partners >
// Agents and for Business Development on its Partners page: each waiting request with what the agent wrote, Approve (as a new agent,
// or linked to an agent already on Partners > Agents) and Refuse (with the reason). The server (agent-portal.js) checks who may decide
// and writes every step in Activity; the password the agent chose is never sent to a page.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const when = (iso) => { const d = new Date(iso || ''); return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}, ${d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })}`; };
  async function api(url, body) {
    const res = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Something went wrong. Please try again.');
    return out;
  }
  const toast = (m, type = 'success') => { if (window.NiecUI) window.NiecUI.toast(m, { type }); };

  // Draws the requests into `box` (an element); `onCount(n)` is told how many are waiting.
  async function mount(box, { onCount = () => {}, onApproved = () => {} } = {}) {
    let d;
    try { d = await api('/api/agent-requests'); } catch (e) { box.innerHTML = `<p class="ag-msg">${esc(e.message)}</p>`; return; }
    const waiting = d.requests.filter((r) => r.status === 'pending');
    const decided = d.requests.filter((r) => r.status !== 'pending');
    onCount(waiting.length);
    // Answer 101.1 (11 Dec 2026): only Admin and the Manager add a second owner (d.secondOwner); Business Development is not offered an
    // agent that already has an owner's login, nor the tick (the server refuses it the link).
    const mayAddOwner = d.secondOwner === true;
    const agents = d.agents.filter((a) => a.status !== 'Ended' && (mayAddOwner || !(Array.isArray(a.logins) && a.logins.some((l) => l.owner))));
    // The security review (10 Dec 2026): the window links to an agent only when Admin chooses it ("Link to ..."), shown first only for
    // the exact same name; a chosen agent shows who already logs in for it, and one with an owner's login needs "Add as a second owner".
    const owners = (a) => (a && Array.isArray(a.logins) ? a.logins.filter((l) => l.owner) : []);
    const loginsLine = (a) => {
      if (!a) return '';
      const list = Array.isArray(a.logins) ? a.logins : [];
      return list.length ? `${esc(a.name)} already logs in as: ${list.map((l) => `${esc(l.name)}${l.owner ? ' (owner)' : ''}${l.disabled ? ' (turned off)' : ''}`).join(', ')}` : `${esc(a.name)} has no login yet.`;
    };
    // Round 18 (11 Dec 2026): students already in the portal that name this company as their agent become the new agent's on Approve,
    // so the window says so and Approve asks first (the server needs that yes, takeStudents).
    const namedWords = (r) => `${r.named} student${r.named === 1 ? '' : 's'} in the portal already name${r.named === 1 ? 's' : ''} ${r.company} as ${r.named === 1 ? 'its' : 'their'} agent: added as a new agent, ${r.company}'s logins see ${r.named === 1 ? 'this student' : 'these students'}.`;
    // Round 13 (11 Dec 2026): the tick to choose a request shows only when there are two or more (it serves "Refuse selected" alone).
    const one = (r) => `<div class="ag-request" data-id="${esc(r.id)}">
        <div class="ag-request-top"><div>${waiting.length > 1 ? `<label class="ag-pick"><input type="checkbox" data-role="pick" aria-label="Select the request of ${esc(r.company)}"> <b>${esc(r.company)}</b></label>` : `<b class="ag-pick">${esc(r.company)}</b>`}<span class="ag-dim">Registered ${esc(when(r.at))}</span></div><span class="ag-pill warn">Waiting for approval</span></div>
        <dl class="ag-kv" style="margin-top:10px"><dt>Company legal name</dt><dd>${esc(r.company)}</dd><dt>Owner</dt><dd>${esc(r.owner)}</dd><dt>Email</dt><dd>${esc(r.email)}</dd><dt>Phone</dt><dd>${esc(r.phone)}</dd><dt>City and country</dt><dd>${esc(r.place)}</dd><dt>Address</dt><dd>${esc(r.address)}</dd><dt>Website</dt><dd>${r.website ? esc(r.website) : '<span class="ag-no">None</span>'}</dd><dt>Username</dt><dd>${esc(r.username)}</dd></dl>
        <div class="agp-parts" data-role="papers"></div>
        <div class="ag-form" style="margin-top:12px"><label>On Partners > Agents<select class="ag-input" data-role="link"><option value="">Add ${esc(r.company)} as a new agent</option>${agents.map((a) => `<option value="${esc(a.id)}"${a.name === r.company ? ' selected' : ''}>Link to ${esc(a.name)}</option>`).join('')}</select></label></div>
        <p class="ag-dim ag-logins" data-role="logins" hidden></p>
        ${r.named ? `<p class="ag-dim ag-logins" data-role="named">${esc(namedWords(r))}</p>` : ''}
        <label class="ag-second" data-role="second" hidden><input type="checkbox" data-role="secondOwner"> <span data-role="secondText"></span></label>
        <div data-role="refuse" hidden><label class="ag-dim" style="display:block;margin-top:12px">Why is it refused? (kept with the request)<textarea class="ag-input" data-role="reason" maxlength="500"></textarea></label></div>
        <p class="ag-msg" data-role="msg"></p>
        <div class="ag-actions"><button type="button" class="ag-btn ag-danger" data-act="refuse">Refuse</button><button type="button" class="ag-btn" data-act="approve">Approve</button></div>
      </div>`;
    const past = (r) => `<li><div class="ag-what"><b>${esc(r.company)}</b><small>${r.status === 'approved' ? 'Approved' : `Refused: ${esc(r.reason || '')}`} by ${esc(r.decidedBy || '')}, ${esc(when(r.decidedAt))}</small>${r.status === 'refused' && r.files && Object.keys(r.files).length ? `<details class="agp-sent"><summary class="ag-dim">What was sent</summary><div class="agp-parts" data-papers="${esc(r.id)}"></div></details>` : ''}</div><span class="ag-pill ${r.status === 'approved' ? 'ok' : 'off'}">${r.status === 'approved' ? 'Approved' : 'Refused'}</span></li>`;
    // Answer 83: the bank details and the two documents a registration sent (Admin and the Manager receive them; Business Development
    // does not, and sees neither part).
    const papers = (host, r) => {
      const P = window.AgentPapers;
      if (!host || !P || !r.files) return;
      const part = (title, node) => { const s = P.el('div', 'agp-part'); s.append(P.el('h4', 'agp-h', title), node); host.append(s); };
      part('Bank details', P.bank(r.bank || null, { open: true }));
      const docs = P.el('div', 'agp-docs');
      const url = (k) => `/api/agent-requests/${encodeURIComponent(r.id)}/files/${k}`;
      docs.append(P.doc('Company logo', r.files.logo || null, url('logo'), { logo: true }), P.doc('Business registration certificate', r.files.certificate || null, url('certificate')));
      part('Documents', docs);
    };
    const bulk = waiting.length > 1 ? `<div class="ag-bulk" data-role="bulk"><span class="ag-dim" data-role="picked">Tick requests to refuse several at once.</span>
        <div data-role="bulkArea" hidden><label class="ag-dim" style="display:block">Why are they refused? (one reason, kept with each request)<textarea class="ag-input" data-role="bulkReason" maxlength="500"></textarea></label></div>
        <p class="ag-msg" data-role="bulkMsg"></p>
        <div class="ag-actions"><button type="button" class="ag-btn ag-danger" data-act="refuseMany" disabled>Refuse selected</button></div></div>` : '';
    box.innerHTML = (waiting.length ? bulk + waiting.map(one).join('') : `<p class="ag-empty">No registration is waiting. Agents register at <a href="/agent-register" target="_blank" rel="noopener" data-role="regLink">${esc(location.origin)}/agent-register</a>.</p>`)
      + (decided.length ? `<details style="margin-top:12px"><summary class="ag-dim">Decided before (${decided.length})</summary><ul class="ag-list">${decided.slice(0, 50).map(past).join('')}</ul></details>` : '');
    // The words show the address the link really opens (on live under /niec/, the base path rewrites the href), so a copied address works.
    const regLink = box.querySelector('[data-role="regLink"]');
    if (regLink) regLink.textContent = regLink.href;
    const picks = () => [...box.querySelectorAll('.ag-request')].filter((el) => el.querySelector('[data-role="pick"]').checked).map((el) => el.dataset.id);
    const bulkEl = box.querySelector('[data-role="bulk"]');
    if (bulkEl) {
      const btn = bulkEl.querySelector('[data-act="refuseMany"]');
      const area = bulkEl.querySelector('[data-role="bulkArea"]');
      const bmsg = bulkEl.querySelector('[data-role="bulkMsg"]');
      const sync = () => { const n = picks().length; btn.disabled = !n; btn.textContent = area.hidden ? (n ? `Refuse selected (${n})` : 'Refuse selected') : `Refuse ${n} with this reason`; bulkEl.querySelector('[data-role="picked"]').textContent = n ? `${n} selected.` : 'Tick requests to refuse several at once.'; };
      box.querySelectorAll('[data-role="pick"]').forEach((c) => c.addEventListener('change', sync));
      btn.addEventListener('click', async () => {
        if (area.hidden) { area.hidden = false; sync(); bulkEl.querySelector('[data-role="bulkReason"]').focus(); return; }
        const ids = picks();
        bmsg.textContent = '';
        if (window.NiecUI && !(await window.NiecUI.confirm(`Refuse ${ids.length} registration${ids.length === 1 ? '' : 's'} with this reason? Nobody of them can log in.`, { title: 'Refuse selected?', confirmText: 'Refuse', danger: true }))) return;
        btn.disabled = true;
        try { const out = await api('/api/agent-requests/refuse', { ids, reason: bulkEl.querySelector('[data-role="bulkReason"]').value }); toast(`Refused ${out.refused}.`); mount(box, { onCount, onApproved }); } catch (err) { bmsg.textContent = err.message; btn.disabled = false; }
      });
    }
    box.querySelectorAll('[data-papers]').forEach((host) => papers(host, decided.find((x) => x.id === host.dataset.papers)));
    box.querySelectorAll('.ag-request').forEach((el) => {
      const id = el.dataset.id;
      papers(el.querySelector('[data-role="papers"]'), waiting.find((x) => x.id === id));
      const msg = el.querySelector('[data-role="msg"]');
      const sel = el.querySelector('[data-role="link"]');
      const second = el.querySelector('[data-role="second"]');
      const showLink = () => {
        const a = agents.find((x) => x.id === sel.value);
        const line = el.querySelector('[data-role="logins"]');
        line.hidden = !a; line.innerHTML = loginsLine(a);
        const named = el.querySelector('[data-role="named"]');
        if (named) named.hidden = Boolean(a);
        const has = mayAddOwner && owners(a).length > 0;
        second.hidden = !has;
        if (!has) el.querySelector('[data-role="secondOwner"]').checked = false;
        el.querySelector('[data-role="secondText"]').textContent = a ? `Add as a second owner of ${a.name}` : '';
      };
      sel.addEventListener('change', showLink);
      showLink();
      el.querySelector('[data-act="approve"]').addEventListener('click', async (e) => {
        msg.textContent = '';
        const r = waiting.find((x) => x.id === id);
        const link = sel.value;
        const linked = agents.find((a) => a.id === link);
        const secondOwner = Boolean(linked) && el.querySelector('[data-role="secondOwner"]').checked;
        if (linked && owners(linked).length && !secondOwner) { msg.textContent = `${linked.name} already has an owner's login. Tick "Add as a second owner of ${linked.name}" only if ${r.owner} really is one; else refuse this request.`; return; }
        const takeStudents = !linked && r.named > 0;
        if (window.NiecUI && !(await window.NiecUI.confirm(`${linked ? `Link ${r.company} to ${linked.name}` : `Add ${r.company} to Partners > Agents`} and let ${r.owner} log in as ${secondOwner ? 'a second' : 'its'} owner (username ${r.username})?${takeStudents ? ` ${namedWords(r)} Approve only if this registration really is from that agent.` : ''}`, { title: 'Approve this agent?', confirmText: 'Approve' }))) return;
        e.target.disabled = true;
        try { const done = await api(`/api/agent-requests/${id}/approve`, { agentId: link, ...(secondOwner ? { secondOwner: true } : {}), ...(takeStudents ? { takeStudents: true } : {}) }); toast(`${r.company} approved. ${r.owner} can log in now.${done && done.bankKept ? ` ${done.agent.name}'s bank details already saved are kept; the ones sent stay with this request.` : ''}`); mount(box, { onCount, onApproved }); onApproved(); } catch (err) { msg.textContent = err.message; e.target.disabled = false; }
      });
      // Round 17 (11 Dec 2026): Escape in the open reason closes it (the reason kept for a second try) and gives the keyboard back to
      // Refuse, as every other box of the agent parts does (round 15); the page around it is not closed.
      el.querySelector('[data-role="reason"]').addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault(); e.stopPropagation();
        const b = el.querySelector('[data-act="refuse"]');
        el.querySelector('[data-role="refuse"]').hidden = true;
        msg.textContent = '';
        b.textContent = 'Refuse';
        b.focus();
      });
      el.querySelector('[data-act="refuse"]').addEventListener('click', async (e) => {
        const area = el.querySelector('[data-role="refuse"]');
        if (area.hidden) { area.hidden = false; e.target.textContent = 'Refuse with this reason'; el.querySelector('[data-role="reason"]').focus(); return; }
        msg.textContent = '';
        // The reason is asked on the page first, then the refusal is confirmed (the agent day review, 10 Dec 2026: it was sent at once).
        const reason = el.querySelector('[data-role="reason"]');
        if (!reason.value.trim()) { msg.textContent = 'Write why it is refused first: it is kept with the request.'; reason.focus(); return; }
        const r = waiting.find((x) => x.id === id);
        if (window.NiecUI && !(await window.NiecUI.confirm(`Refuse the registration of ${r.company}? ${r.owner} cannot log in with it.`, { title: 'Refuse this registration?', confirmText: 'Refuse', danger: true }))) return;
        e.target.disabled = true;
        try { await api(`/api/agent-requests/${id}/refuse`, { reason: reason.value }); toast('Refused.'); mount(box, { onCount, onApproved }); } catch (err) { msg.textContent = err.message; e.target.disabled = false; }
      });
    });
  }
  window.AgentRequests = { mount };
})();
