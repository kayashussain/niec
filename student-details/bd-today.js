// Business Development's Today (proposed answer 85, 10 to 11 Dec 2026): the lines to act on about the agents ("No login for 30 days",
// "No new student for 60 days", "A request waiting on NIEC for 3 days", "Onboarding stuck at ... for 14 days", a next step of the contact
// log whose day has come), under the page's own heading. Lines only: nothing is sent, given or emailed by itself (decision 3). Drawn for a
// Business Development login only; every other account's Today is unchanged (bd-api.js answers `today` false for them).
// Round 3 (10 Dec 2026): "This week" above the lines: what the agents' students reached in the last 7 days (students added, applications
// submitted, offers, visas received), counts from saved days only; and the box sits under Today's heading, no longer above it.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function weekHtml(w) {
    if (!w) return '';
    const tiles = [['New students', w.students], ['Applications submitted', w.applications], ['Offers', w.offers], ['Visas received', w.visas]];
    const any = tiles.some(([, n]) => n > 0);
    return `<div class="bd-week" aria-label="This week"><h3>This week <small>the last 7 days, ${any ? plural(w.agents, 'agent', 'agents') : 'every agent'}</small></h3>`
      + `<div class="bd-week-tiles">${tiles.map(([l, n]) => `<div class="bd-week-tile${n ? '' : ' is-zero'}"><b>${n}</b><span>${esc(l)}</span></div>`).join('')}</div>`
      + (any ? '' : '<p>Nothing new from the agents this week: a good week to call the quiet ones.</p>') + '</div>';
  }
  // Under Today's heading (the teams' look draws it a moment after the page opens).
  function place(sec) {
    const view = document.getElementById('view');
    const page = document.getElementById('page');
    const top = view && view.querySelector('.tda-top, .td-hello');
    if (top) { top.after(sec); return true; }
    if (view && view.querySelector('.td-page')) { view.querySelector('.td-page').prepend(sec); return true; }
    if (!view) { if (page) page.prepend(sec); return true; }
    return false;
  }
  async function start() {
    let me = null;
    try { const r = await fetch('/api/me', { cache: 'no-store' }); me = r.ok ? await r.json() : null; } catch (e) { me = null; }
    if (!me || me.role === 'admin' || me.role === 'manager' || me.role === 'agent' || !(me.departments || []).includes('bd')) return;
    let d;
    try { const r = await fetch('/api/bd/attention', { cache: 'no-store' }); if (!r.ok) return; d = await r.json(); } catch (e) { return; }
    if (!d || !d.today || document.getElementById('bdAttn')) return;
    const sec = document.createElement('section');
    sec.id = 'bdAttn';
    sec.setAttribute('aria-label', 'Your agents');
    sec.innerHTML = weekHtml(d.week)
      + `<h2>Agents needing attention${d.lines.length ? ` (${d.lines.length})` : ''}</h2><p>Lines to act on: call, visit or write to the agent and note it in its contact log. Nothing is sent by itself.</p>`
      + (d.lines.length ? `<ul>${d.lines.map((x) => `<li><a href="/bd/agent?id=${esc(x.agentId)}">${esc(x.agent)}</a><span>${esc(x.words)}</span>${x.manager ? `<small>${esc(x.manager)}</small>` : ''}</li>`).join('')}</ul>` : '<p>Every agent is fine today.</p>');
    if (place(sec)) return;
    const mo = new MutationObserver(() => { if (place(sec)) mo.disconnect(); });
    mo.observe(document.getElementById('view'), { childList: true, subtree: true });
    setTimeout(() => { if (!sec.isConnected) { mo.disconnect(); const page = document.getElementById('page'); if (page) page.prepend(sec); } }, 8000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
