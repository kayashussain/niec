// Business Development's own pages (the owner, 10 Dec 2026, CLAUDE.md answer 76): /bd/dashboard, the agents' performance (how many
// agents, each agent's students by stage and by intake, payments made and visas), and /bd/partners, its view of Partners: Partner
// Universities (name, status, campuses), B2B partners (name, status, website, About), Agents (contacts, students and performance) and the
// agents' registration requests. Everything is sent already stripped by the server (agent-portal.js): no agreement, commission,
// portal login or notes reach this page. Admin and the Manager may open it too.
(function () {
  const PATH = location.pathname.replace(/\/+$/, '');
  // Proposed answer 85 (bd-health.js): /bd/agents is the agent health list for Admin and the Manager (from Partners > Agents), /bd/agent
  // one agent's page; Business Development's Dashboard opens on the health list, with its students by stage beside it.
  const PAGE = PATH === '/bd/partners' ? 'partners' : PATH === '/bd/agents' ? 'agents' : PATH === '/bd/agent' ? 'agent' : 'dashboard';
  const QS = new URLSearchParams(location.search);
  const FROM = QS.get('from') === 'partners' ? 'partners' : '';
  const header = document.querySelector('.niec-header');
  if (header) header.dataset.page = PAGE === 'agents' || (PAGE === 'agent' && FROM) ? 'partners' : PAGE === 'agent' ? 'dashboard' : PAGE;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const view = () => document.getElementById('view');
  async function api(url) {
    const res = await fetch(url, { cache: 'no-store' });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Something went wrong. Please try again.');
    return out;
  }
  const head = (title, words, tools = '') => `<div class="ag-head"><div><h1>${esc(title)}</h1>${words ? `<p>${esc(words)}</p>` : ''}</div>${tools ? `<div class="ag-tools">${tools}</div>` : ''}</div>`;
  const statusPill = (s) => `<span class="ag-pill ${s === 'Active' ? 'ok' : s === 'Ended' ? 'off' : s === 'Not on Agents' ? '' : 'warn'}">${esc(s)}</span>`;

  async function dashboard(intake) {
    const d = await api('/api/bd/dashboard' + (intake ? `?intake=${encodeURIComponent(intake)}` : ''));
    const cols = d.stageLabels;
    const t = d.totals;
    const row = (a) => `<tr><td>${a.id ? `<a class="bd-name" href="/bd/agent?id=${esc(a.id)}"><b>${esc(a.name)}</b></a>` : `<b>${esc(a.name)}</b>`}</td><td>${statusPill(a.status)}</td><td class="num">${a.total}</td>${cols.map((s) => `<td class="num">${a.stages[s.key] || 0}</td>`).join('')}<td class="num">${a.paid}</td><td class="num">${a.visas}</td></tr>`;
    view().innerHTML = head('Dashboard', "NIEC's agents and their students: where each agent's students are now. Payment made counts a saved payment only.",
      `<label class="ag-dim">Intake <select class="ag-input" id="bdIntake"><option value="all"${d.intake === 'all' ? ' selected' : ''}>Every intake</option>${d.intakes.map((x) => `<option${x === d.intake ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`)
      + dashTabs('stages')
      + `<div class="ag-tiles"><div class="ag-tile"><span>Agents working with NIEC</span><b>${d.count}</b></div><div class="ag-tile"><span>Agents' students</span><b>${t.total}</b></div><div class="ag-tile"><span>At Application</span><b>${t.stages.application}</b></div><div class="ag-tile"><span>At Mock</span><b>${t.stages.mock}</b></div><div class="ag-tile"><span>Payment made</span><b>${t.paid}</b></div><div class="ag-tile"><span>Visas issued</span><b>${t.visas}</b></div></div>`
      + `<div class="ag-frame"><table class="ag-table"><thead><tr><th>Agent</th><th>Status</th><th class="num">Students</th>${cols.map((s) => `<th class="num">${esc(s.label)}</th>`).join('')}<th class="num" title="A saved Payment Date">Payment made</th><th class="num" title="A saved Visa Received Date">Visa received</th></tr></thead>`
      + `<tbody>${d.agents.map(row).join('') || `<tr><td colspan="${cols.length + 5}" class="ag-dim">No agent yet.</td></tr>`}</tbody>`
      + `<tfoot>${row({ name: 'Every agent', status: '', ...t }).replace(statusPill(''), '')}</tfoot></table></div>`;
    document.getElementById('bdIntake').addEventListener('change', (e) => dashboard(e.target.value).catch(fail));
  }

  async function partners() {
    const d = await api('/api/bd/partners');
    const tabs = [['agents', 'Agents', d.agents.length], ['requests', 'Registration requests', ''], ['direct', 'Partner Universities', d.direct.length], ['b2b', 'B2B partners', d.b2b.length]];
    let tab = (location.hash || '').slice(1) || 'agents';
    if (!tabs.some(([k]) => k === tab)) tab = 'agents';
    const cols = d.stageLabels.filter((s) => ['application', 'mock', 'payment', 'cas', 'visa'].includes(s.key));
    const body = () => {
      if (tab === 'agents') {
        return `<div class="ag-frame bd-pagents"><table class="ag-table"><thead><tr><th>Agent</th><th>Status</th><th>City</th><th>Main contact</th><th>Logins</th><th class="num">Students</th>${cols.map((s) => `<th class="num" title="Students at ${esc(s.label)} now">At ${esc(s.label)}</th>`).join('')}<th class="num" title="A saved payment">Payment made</th></tr></thead><tbody>`
          + d.agents.map((a) => { const c = a.contacts[0] || {}; return `<tr><td>${a.id ? `<a class="bd-name" href="/bd/agent?id=${esc(a.id)}"><b>${esc(a.name)}</b></a>` : `<b>${esc(a.name)}</b>`}${a.about ? `<span class="ag-dim">${esc(a.about)}</span>` : ''}</td><td>${statusPill(a.status)}</td><td>${esc(a.city)}</td><td>${esc(c.name || '')}<span class="ag-dim">${esc([c.email, c.phone].filter(Boolean).join(' · '))}</span>${a.contacts.length > 1 ? `<span class="ag-dim">and ${a.contacts.length - 1} more</span>` : ''}</td><td>${a.logins.length ? a.logins.map((l) => `<div class="bd-login">${esc(l.name)}${l.owner || l.disabled ? `<span class="ag-dim">${[l.owner ? 'Owner' : '', l.disabled ? 'Turned off' : ''].filter(Boolean).join(', ')}</span>` : ''}</div>`).join('') : '<span class="ag-no">No login</span>'}</td><td class="num">${a.total}</td>${cols.map((s) => `<td class="num">${(a.stages || {})[s.key] || 0}</td>`).join('')}<td class="num">${a.paid}</td></tr>`; }).join('')
          + '</tbody></table></div><p class="ag-dim bd-foot">Every intake. "At" counts where the students are now; Payment made counts a saved payment. The Dashboard shows one intake at a time.</p>';
      }
      if (tab === 'requests') return '<section class="ag-card" id="bdReq"><p class="ag-empty">One moment...</p></section>';
      if (tab === 'direct') return `<div class="ag-frame"><table class="ag-table"><thead><tr><th>Partner University</th><th>Status</th><th>Campuses</th></tr></thead><tbody>${d.direct.map((u) => `<tr><td><b>${esc(u.name)}</b></td><td>${statusPill(u.status)}</td><td>${u.campuses.map(esc).join('<br>') || '<span class="ag-no">None listed</span>'}</td></tr>`).join('')}</tbody></table></div>`;
      return `<div class="ag-frame"><table class="ag-table"><thead><tr><th>B2B partner</th><th>Status</th><th>Website</th><th>About</th></tr></thead><tbody>${d.b2b.map((p) => `<tr><td><b>${esc(p.name)}</b></td><td>${statusPill(p.status)}</td><td>${p.website ? `<a href="${esc(p.website)}" target="_blank" rel="noopener">${esc(p.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>` : '<span class="ag-no">None</span>'}</td><td>${esc(p.about) || '<span class="ag-no">None</span>'}</td></tr>`).join('')}</tbody></table></div>`;
    };
    // Round 17 (answer 87): BD's Partners in the look of Admin's Partners (design A2): the #f7f8fa page, the title, underlined tabs
    // with their counts and the lists in white boxes with 16px corners (bd.css, .bd-pa). What BD sees is unchanged.
    document.body.classList.add('bd-pa');
    const draw = () => {
      view().innerHTML = head('Partners', "NIEC's agents, their registrations, and the partners NIEC works with. Agreements, commission and portal logins stay with Admin and the Manager.")
        + `<div class="bd-pa-tabs" role="tablist" aria-label="Partners">${tabs.map(([k, label, n]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === tab}">${esc(label)}<span class="ag-count" data-count="${k}">${n === '' ? '' : n}</span></button>`).join('')}</div>`
        + body();
      view().querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; history.replaceState(null, '', '#' + tab); draw(); }));
      if (tab === 'requests' && window.AgentRequests) window.AgentRequests.mount(document.getElementById('bdReq'), { onCount: (n) => { const c = view().querySelector('[data-count="requests"]'); if (c) c.textContent = n ? String(n) : ''; } });
    };
    draw();
    // The number waiting, on the tab, without opening it.
    fetch('/api/agent-requests', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((x) => { if (!x) return; const n = x.requests.filter((r) => r.status === 'pending').length; const c = view().querySelector('[data-count="requests"]'); if (c) c.textContent = n ? String(n) : ''; }).catch(() => {});
  }
  // BD's Dashboard: Agent health (first) and Students by stage (the agents' performance of answer 76).
  // Round 2 (11 Dec 2026, bd-perform.js): Funnel, Ranking and Universities beside them.
  const DASH = [['health', 'Agent health'], ['funnel', 'Funnel'], ['ranking', 'Ranking'], ['universities', 'Universities'], ['stages', 'Students by stage']];
  const dashTabs = (k) => `<div class="ag-tabs" role="tablist">${DASH.map(([key, label]) => `<button type="button" role="tab" data-dash="${key}" aria-selected="${key === k}">${label}</button>`).join('')}</div>`;
  function dashboardPage() {
    const asked = (location.hash || '').slice(1);
    const tab = DASH.some(([k]) => k === asked) ? asked : 'health';
    const opts = { title: 'Dashboard', tabs: dashTabs(tab), fail };
    const go = tab === 'stages' ? dashboard() : tab === 'health' ? window.BdHealth.list(view(), opts) : window.BdPerform[tab](view(), opts);
    return go.then(() => {
      if (view().dataset.dashWired) return;
      view().dataset.dashWired = '1';
      view().addEventListener('click', (e) => { const b = e.target.closest('[data-dash]'); if (!b) return; history.replaceState(null, '', b.dataset.dash === 'health' ? location.pathname : `#${b.dataset.dash}`); dashboardPage().catch(fail); });
    });
  }
  const fail = (e) => { view().innerHTML = `<div class="ag-card"><p class="ag-msg">${esc(e.message)}</p></div>`; };
  document.title = `${PAGE === 'partners' ? 'Partners' : PAGE === 'agents' ? 'Agent health' : PAGE === 'agent' ? 'Agent' : 'Dashboard'} · Student Recruit 360`;
  const start = () => (PAGE === 'partners' ? partners()
    : PAGE === 'agents' ? window.BdHealth.list(view(), { title: 'Agent health', from: 'partners', fail, tabs: '<p class="ag-dim bd-from"><a href="/agents">&larr; Partners &gt; Agents</a></p>' })
      : PAGE === 'agent' ? window.BdHealth.agent(view(), QS.get('id') || '', { from: FROM, fail })
        : dashboardPage()).catch(fail);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
