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
  async function mount(box, { onCount = () => {} } = {}) {
    let d;
    try { d = await api('/api/agent-requests'); } catch (e) { box.innerHTML = `<p class="ag-msg">${esc(e.message)}</p>`; return; }
    const waiting = d.requests.filter((r) => r.status === 'pending');
    const decided = d.requests.filter((r) => r.status !== 'pending');
    onCount(waiting.length);
    const agents = d.agents.filter((a) => a.status !== 'Ended');
    const one = (r) => `<div class="ag-request" data-id="${esc(r.id)}">
        <div class="ag-request-top"><div><b>${esc(r.company)}</b><span class="ag-dim">Registered ${esc(when(r.at))}</span></div><span class="ag-pill warn">Waiting for approval</span></div>
        <dl class="ag-kv" style="margin-top:10px"><dt>Owner</dt><dd>${esc(r.owner)}</dd><dt>Email</dt><dd>${esc(r.email)}</dd><dt>Phone</dt><dd>${esc(r.phone)}</dd><dt>City and country</dt><dd>${esc(r.place)}</dd><dt>Address</dt><dd>${esc(r.address)}</dd><dt>Website</dt><dd>${r.website ? esc(r.website) : '<span class="ag-no">None</span>'}</dd><dt>Username</dt><dd>${esc(r.username)}</dd></dl>
        <div class="ag-form" style="margin-top:12px"><label>On Partners > Agents<select class="ag-input" data-role="link"><option value="">Add ${esc(r.company)} as a new agent</option>${agents.map((a) => `<option value="${esc(a.id)}"${a.name.toLowerCase() === r.company.toLowerCase() ? ' selected' : ''}>Link to ${esc(a.name)}</option>`).join('')}</select></label></div>
        <div data-role="refuse" hidden><label class="ag-dim" style="display:block;margin-top:12px">Why is it refused? (kept with the request)<textarea class="ag-input" data-role="reason" maxlength="500"></textarea></label></div>
        <p class="ag-msg" data-role="msg"></p>
        <div class="ag-actions"><button type="button" class="ag-btn ag-danger" data-act="refuse">Refuse</button><button type="button" class="ag-btn" data-act="approve">Approve</button></div>
      </div>`;
    const past = (r) => `<li><div class="ag-what"><b>${esc(r.company)}</b><small>${r.status === 'approved' ? 'Approved' : `Refused: ${esc(r.reason || '')}`} by ${esc(r.decidedBy || '')}, ${esc(when(r.decidedAt))}</small></div><span class="ag-pill ${r.status === 'approved' ? 'ok' : 'off'}">${r.status === 'approved' ? 'Approved' : 'Refused'}</span></li>`;
    box.innerHTML = (waiting.length ? waiting.map(one).join('') : '<p class="ag-empty">No registration is waiting. Agents register at /agent-register.</p>')
      + (decided.length ? `<details style="margin-top:12px"><summary class="ag-dim">Decided before (${decided.length})</summary><ul class="ag-list">${decided.slice(0, 50).map(past).join('')}</ul></details>` : '');
    box.querySelectorAll('.ag-request').forEach((el) => {
      const id = el.dataset.id;
      const msg = el.querySelector('[data-role="msg"]');
      el.querySelector('[data-act="approve"]').addEventListener('click', async (e) => {
        msg.textContent = '';
        const r = waiting.find((x) => x.id === id);
        const link = el.querySelector('[data-role="link"]').value;
        const linked = agents.find((a) => a.id === link);
        if (window.NiecUI && !(await window.NiecUI.confirm(`${linked ? `Link ${r.company} to ${linked.name}` : `Add ${r.company} to Partners > Agents`} and let ${r.owner} log in as its owner (username ${r.username})?`, { title: 'Approve this agent?', confirmText: 'Approve' }))) return;
        e.target.disabled = true;
        try { await api(`/api/agent-requests/${id}/approve`, { agentId: link }); toast(`${r.company} approved. ${r.owner} can log in now.`); mount(box, { onCount }); } catch (err) { msg.textContent = err.message; e.target.disabled = false; }
      });
      el.querySelector('[data-act="refuse"]').addEventListener('click', async (e) => {
        const area = el.querySelector('[data-role="refuse"]');
        if (area.hidden) { area.hidden = false; e.target.textContent = 'Refuse with this reason'; el.querySelector('[data-role="reason"]').focus(); return; }
        msg.textContent = '';
        e.target.disabled = true;
        try { await api(`/api/agent-requests/${id}/refuse`, { reason: el.querySelector('[data-role="reason"]').value }); toast('Refused.'); mount(box, { onCount }); } catch (err) { msg.textContent = err.message; e.target.disabled = false; }
      });
    });
  }
  window.AgentRequests = { mount };
})();
