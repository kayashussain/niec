// Partners: Partner Universities, B2B Partners and Agents as one section (the owner, 17 Nov 2026). Each of the three pages keeps its own
// address and list; this adds the switch at the top ("Universities | B2B partners | Agents", each with how many there are), showing only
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

  const bar = document.createElement('div');
  bar.className = 'pt-bar';
  bar.innerHTML = '<p class="pt-eyebrow">Partners</p>';
  const nav = document.createElement('nav');
  nav.className = 'p-tabs pt-switch';
  nav.setAttribute('aria-label', 'Partners');
  bar.append(nav);

  // Version 1.6 (full check, admin 7): the count of this page's own tab follows its list. Each page calls PartnersSwitch.update(list)
  // whenever it has loaded its list again (after Add, Stop working with, Start again, Delete), so the tab no longer keeps the count of
  // when the page opened.
  let ownBadge = null;
  let ownCount = null;
  const show = (b, n) => { if (!b || n === null) return; b.textContent = n; b.hidden = false; };
  window.PartnersSwitch = { update(list) { const n = count(list); if (n === null) return; ownCount = n; show(ownBadge, n); } };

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
      get(t.api, own).then((d) => show(a.querySelector('.pt-n'), own && ownCount !== null ? ownCount : count(d)));
    }
    main.prepend(bar);
  });
})();
