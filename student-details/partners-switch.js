// Partners: Partner Universities, B2B Partners and Agents as one section (the owner, 17 Nov 2026). Each of the three pages keeps its own
// address and list; this adds the switch under the title ("Universities | B2B partners | Agents", each with how many there are), showing only
// the lists this account may open (partner-access.js on the server). One list only (a branch) or an earlier backup: no switch.
(function () {
  if (new URLSearchParams(location.search).get('backup')) return;
  const main = document.querySelector('main');
  if (!main) return;
  const here = document.querySelector('.niec-header') && document.querySelector('.niec-header').dataset.page;
  const TABS = [
    { id: 'direct', href: '/partner-universities', label: 'Universities', api: '/api/direct', hint: 'Universities you hold a direct agreement with' },
    { id: 'b2b', href: '/b2b-partners', label: 'B2B partners', api: '/api/b2b', hint: 'Businesses you send applications through' },
    { id: 'agents', href: '/agents', label: 'Agents', api: '/api/agents', hint: 'Businesses that send you their students' },
    // Admin and the Application Team (the owner, 20 Nov 2026): the places two or more B2B partners offer, and which one to use.
    { id: 'applyThrough', page: 'apply-through', href: '/apply-through', label: 'Apply through', api: '/api/apply-through', hint: 'Which B2B partner each university is applied through, where more than one offers it' },
  ];
  // The list of the page this is on came inside the page (version 1.5): it is read here without being used up, so the page itself takes
  // it and does not ask the server again (session.js, peekEarly).
  const peek = (url) => (window.NiecSession && window.NiecSession.peekEarly ? window.NiecSession.peekEarly(url) : null);
  const get = (url, own) => ((own && peek(url)) || fetch(url, { cache: 'no-store' })).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // The same total as the list's own "All" chip (version 1.6, fix round 1): the partners NIEC works with, so not those under Past
  // partners (Ended), and on B2B Partners and Agents the names on the sheet not set up yet.
  // Apply through answers with the number of places (`choosable`) as well as the partners' names: the places are counted (26 Nov 2026: the tab read 1).
  const working = (list) => list.filter((p) => !p || p.status !== 'Ended').length;
  const count = (x) => (Array.isArray(x) ? working(x) : x && typeof x.choosable === 'number' ? x.choosable : x && Array.isArray(x.partners) ? working(x.partners) + (x.onSheet || []).length : null);

  // The approved design (the owner, 6 Dec 2026, answer 55): the page is called Partners, and the switch is a grey segmented control
  // at the left of one row under the title, the search at the right of the same row (the list's status chips sit in the list's own
  // top bar, partners-list.js). The row is the page's .bp-tools; Apply through has none, so one is made and its search moved into it.
  const nav = document.createElement('nav');
  nav.className = 'p-tabs pt-switch';
  nav.setAttribute('aria-label', 'Partners');
  function place() {
    const head = main.querySelector('.p-head');
    let row = main.querySelector('.bp-tools');
    if (!row) {
      row = document.createElement('div');
      row.className = 'bp-tools';
      if (head) head.after(row); else main.prepend(row);
      const q = document.getElementById('q');
      if (q) row.append(q);
    }
    row.classList.add('pt-tools');
    row.prepend(nav);
    // The title says Partners (the switch says which list); the page's own line under it says what the chosen list holds.
    const h1 = head && head.querySelector('h1');
    const words = h1 && [...h1.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (words) words.textContent = 'Partners ';
  }

  // Version 1.6 (full check, admin 7): the count of this page's own tab follows its list. Each page calls PartnersSwitch.update(list)
  // whenever it has loaded its list again (after Add, Stop working with, Start again, Delete), so the tab no longer keeps the count of
  // when the page opened.
  let ownBadge = null;
  let ownCount = null;
  const show = (b, n) => { if (!b || n === null) return; b.textContent = n; b.hidden = false; };
  window.PartnersSwitch = { update(list) { const n = count(list); if (n === null) return; ownCount = n; show(ownBadge, n); } };

  // The line under the title, as board R1 writes it on every tab: "Who NIEC works with · 9 universities, 4 B2B partners, 3 agents"
  // (the counts of the switch; a list this account cannot open is left out).
  const counts = {};
  const WORDS = { direct: ['university', 'universities'], b2b: ['B2B partner', 'B2B partners'], agents: ['agent', 'agents'] };
  function line() {
    const head = main.querySelector('.p-head');
    const p = head && head.querySelector(':scope > div > p, .pu-intro, #intro');
    if (!p) return;
    const parts = Object.keys(WORDS).filter((k) => k in counts).map((k) => `${counts[k]} ${WORDS[k][counts[k] === 1 ? 0 : 1]}`);
    if (parts.length) p.textContent = `Who NIEC works with · ${parts.join(', ')}`;
  }
  const own = window.PartnersSwitch.update;
  window.PartnersSwitch.update = (list) => { own(list); const t = TABS.find((x) => (x.page || x.id) === here); if (t && ownCount !== null) { counts[t.id] = ownCount; line(); } };

  get('/api/partner-access').then((access) => {
    const open = TABS.filter((t) => access && access[t.id]);
    if (open.length < 2) return;
    for (const t of open) {
      const a = document.createElement('a');
      a.href = t.href;
      a.title = t.hint;
      if ((t.page || t.id) === here) a.setAttribute('aria-current', 'page');
      a.innerHTML = `<span>${t.label}</span><span class="pt-n" hidden></span>`;
      nav.append(a);
      const own = (t.page || t.id) === here;
      if (own) ownBadge = a.querySelector('.pt-n');
      get(t.api, own).then((d) => { const n = own && ownCount !== null ? ownCount : count(d); show(a.querySelector('.pt-n'), n); if (n !== null) { counts[t.id] = n; line(); } });
      // Round 13 (11 Dec 2026): the Agents tab says when an agent's registration waits for approval ("1 waiting"), for those who may
      // decide it (the server answers them only); nothing else changes.
      if (t.id === 'agents' && access.agents === 'full') {
        fetch('/api/agent-requests/waiting', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
          if (!d || !d.waiting) return;
          const w = document.createElement('span');
          w.className = 'pt-wait';
          w.textContent = `${d.waiting} waiting`;
          a.append(w);
          a.title = `${t.hint}. ${d.waiting} registration${d.waiting === 1 ? '' : 's'} waiting for approval`;
        }).catch(() => {});
      }
    }
    place();
  });
})();
