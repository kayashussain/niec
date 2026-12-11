// NIEC's side of working with agents, round 13 (11 Dec 2026): on Admin's and the Manager's Today, one line when an agent's registration
// is waiting for approval, with the way to it (Partners > Agents, where Approve and Refuse ask first). Only shown: nothing is approved,
// sent or given by itself (decision 3). Every other account's Today is unchanged (the server answers /api/agent-requests/waiting to
// those who decide registrations only, and this line is drawn for Admin and the Manager only).
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ago = (iso) => {
    const t = Date.parse(iso || '');
    if (Number.isNaN(t)) return '';
    const h = Math.max(0, Math.round((Date.now() - t) / 3600000));
    if (h < 1) return 'less than an hour ago';
    if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
    const d = Math.round(h / 24);
    return `${d} day${d === 1 ? '' : 's'} ago`;
  };
  // The words of the line, for a count and the first companies: "1 agent registration is waiting for approval: Everest Pathways".
  function words(d) {
    const n = d.waiting;
    const names = (d.companies || []).join(', ') + (n > (d.companies || []).length ? ` and ${n - d.companies.length} more` : '');
    return { title: `${n} agent registration${n === 1 ? ' is' : 's are'} waiting for approval`, detail: `${names}${d.oldest ? `, the first sent ${ago(d.oldest)}` : ''}` };
  }
  function place(sec) {
    const view = document.getElementById('view');
    const top = view && view.querySelector('.tda-top, .td-hello');
    if (top) { top.after(sec); return true; }
    return false;
  }
  async function start() {
    let me = null;
    try { const r = await fetch('/api/me', { cache: 'no-store' }); me = r.ok ? await r.json() : null; } catch (e) { me = null; }
    if (!me || (me.role !== 'admin' && me.role !== 'manager')) return;
    let d = null;
    try { const r = await fetch('/api/agent-requests/waiting', { cache: 'no-store' }); d = r.ok ? await r.json() : null; } catch (e) { d = null; }
    if (!d || !d.waiting || document.getElementById('agRegLine')) return;
    const w = words(d);
    const sec = document.createElement('section');
    sec.id = 'agRegLine';
    sec.className = 'nr-line';
    sec.setAttribute('aria-label', 'Agent registrations');
    sec.innerHTML = `<div class="nr-words"><b>${esc(w.title)}</b><span>${esc(w.detail)}</span></div><a class="nr-go" href="/agents#agReqs">Open Partners &gt; Agents</a>`;
    if (place(sec)) return;
    const view = document.getElementById('view');
    if (!view) return;
    const mo = new MutationObserver(() => { if (place(sec)) mo.disconnect(); });
    mo.observe(view, { childList: true, subtree: true });
    setTimeout(() => mo.disconnect(), 10000);
  }
  window.NiecAgentsLine = { words };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
