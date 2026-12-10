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
    list.querySelector('.bp-tools').before(sec);
    window.AgentRequests.mount(document.getElementById('agReqBody'), { onCount: (n) => { document.getElementById('agReqCount').textContent = n ? String(n) : ''; sec.hidden = false; } });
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
      bar.append(editBtn);
      s.append(bar);
    }
    const logins = document.createElement('section');
    logins.className = 'bp-panel ag-logins';
    logins.innerHTML = `<div class="bp-panel-head"><h3>Logins</h3></div>${d.logins.length
      ? `<div class="bp-people">${d.logins.map((l) => `<div class="bp-person"><div class="bp-lines"><span class="bp-strong">${esc(l.name)}${l.owner ? ' (owner)' : ''}</span><span>${esc(l.username)}${l.email ? ` · ${esc(l.email)}` : ''}</span><span>${l.disabled ? 'Turned off' : l.notSetUp ? 'Not logged in yet' : 'Active'}</span></div></div>`).join('')}</div><p class="bp-hero-sub">Turn a login off on Users. Ending the agent stops every login of it.</p>`
      : '<p class="bp-notes">No login yet. An agent gets one when its registration is approved.</p>'}`;
    const bar = page.querySelector('.bp-viewbar, .pl-viewbar');
    if (bar) { bar.before(s); bar.before(logins); } else page.append(s, logins);
  }

  window.AgentAdmin = { mount, requestsBox };
  if (document.body && document.body.dataset.kind === 'agents') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', requestsBox); else requestsBox();
  }
})();
