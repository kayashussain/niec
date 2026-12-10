// Business Development's Today (proposed answer 85, 10 to 11 Dec 2026): the lines to act on about the agents ("No login for 30 days",
// "No new student for 60 days", "A request waiting on NIEC for 3 days", "Onboarding stuck at ... for 14 days", a next step of the contact
// log whose day has come), above the page's own lists. Lines only: nothing is sent, given or emailed by itself (decision 3). Drawn for a
// Business Development login only; every other account's Today is unchanged (bd-api.js answers `today` false for them).
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function start() {
    let me = null;
    try { const r = await fetch('/api/me', { cache: 'no-store' }); me = r.ok ? await r.json() : null; } catch (e) { me = null; }
    if (!me || me.role === 'admin' || me.role === 'manager' || me.role === 'agent' || !(me.departments || []).includes('bd')) return;
    let d;
    try { const r = await fetch('/api/bd/attention', { cache: 'no-store' }); if (!r.ok) return; d = await r.json(); } catch (e) { return; }
    if (!d || !d.today) return;
    const page = document.getElementById('page');
    const view = document.getElementById('view');
    if (!page || !view || document.getElementById('bdAttn')) return;
    const sec = document.createElement('section');
    sec.id = 'bdAttn';
    sec.setAttribute('aria-label', 'Agents needing attention');
    sec.innerHTML = `<h2>Agents needing attention${d.lines.length ? ` (${d.lines.length})` : ''}</h2><p>Lines to act on: call, visit or write to the agent and note it in its contact log. Nothing is sent by itself.</p>`
      + (d.lines.length ? `<ul>${d.lines.map((x) => `<li><a href="/bd/agent?id=${esc(x.agentId)}">${esc(x.agent)}</a><span>${esc(x.words)}</span>${x.manager ? `<small>${esc(x.manager)}</small>` : ''}</li>`).join('')}</ul>` : '<p>Every agent is fine today.</p>');
    page.insertBefore(sec, view);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
