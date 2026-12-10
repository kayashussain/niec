// Partners > Agents for Admin and the Manager (proposed answer 85, 10 to 11 Dec 2026): an "Agent health" link beside the page's title
// (the health list, /bd/agents) and, on an opened agent, its Onboarding (the checklist of bd-health.js, ticked here too, confirmed first)
// with what needs attention and a link to the agent's page (contact log, quality signals, intake review). Useful to Admin now, while
// Business Development is switched off (answer 76.7). The server (bd-api.js) checks every right.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let me = null;
  const ready = fetch('/api/me', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((u) => { me = u; return u; }).catch(() => null);
  const mayUse = () => Boolean(me && (me.role === 'admin' || me.role === 'manager'));

  // The link beside "Agents" at the top of the list.
  function link() {
    const headRow = document.querySelector('#listView .p-head');
    if (!headRow || document.getElementById('bdHealthLink')) return;
    const a = document.createElement('a');
    a.id = 'bdHealthLink';
    a.className = 'btn';
    a.href = '/bd/agents';
    a.textContent = 'Agent health';
    a.title = 'Every agent: logins, new students, requests, contact and onboarding';
    // Beside Add agent, the two together at the right of the title (the button itself is unchanged).
    const add = document.getElementById('addBtn');
    if (add && add.parentElement === headRow) {
      const tools = document.createElement('div');
      tools.className = 'bd-head-tools';
      add.before(tools);
      tools.append(a, add);
    } else headRow.append(a);
  }

  async function mount(page, agent) {
    await ready;
    if (!mayUse() || !window.BdHealth) return;
    const sec = document.createElement('section');
    sec.className = 'bp-panel';
    sec.id = 'bdPanel';
    const title = '<div class="bp-panel-head"><h3>Onboarding</h3></div>';
    const draw = async () => {
      let d;
      try {
        const res = await fetch(`/api/bd/agents/${encodeURIComponent(agent.id)}`, { cache: 'no-store' });
        d = await res.json();
        if (!res.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
      } catch (e) { sec.innerHTML = `${title}<p class="bp-notes">${esc(e.message)}</p>`; return; }
      const attn = d.health.attention;
      sec.innerHTML = title + '<div class="bd-pbody">' + (attn.length ? `<ul class="bd-attn-mini">${attn.map((x) => `<li>${esc(x.words)}</li>`).join('')}</ul>` : '')
        + window.BdHealth.checklistHtml(d.onboarding, 'btn btn-sm')
        + `<p class="bp-notes"><a class="bd-open" href="/bd/agent?id=${esc(agent.id)}&amp;from=partners">Open the agent's page: contact log, quality signals and the intake review &rarr;</a></p></div>`;
      current = d.onboarding;
    };
    let current = null;
    window.BdHealth.wireChecklist(sec, agent, () => current, draw);
    const bar = page.querySelector('.bp-viewbar, .pl-viewbar');
    if (bar) bar.before(sec); else page.append(sec);
    sec.innerHTML = `${title}<span class="ui-skeleton" style="height:48px;display:block"></span>`;
    await draw();
  }

  const start = () => { ready.then(() => { if (mayUse()) link(); }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.BdAgentPanel = { mount };
})();
