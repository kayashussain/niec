// The Partners pages as a compact list (version 1.6, E1; the owner, 4 Dec 2026, answer 32): Partner Universities, B2B Partners and
// Agents show each partner as one row of a Material table (name, status, city or country, agreement, main contact, students sent,
// actions) instead of a large card. Above it a search and a status filter; the partners NIEC stopped working with (Ended) sit under a
// closed "Past partners (n)" part below. A row opens the partner's full details (the same steps, windows and buttons as before) in a
// side panel over the list, so the list stays where it was. The pages (direct-page.js, b2b-page.js) give the rows; this file draws
// them, the filters and the side panel, the same for Admin and the Manager (who looks only), in light and dark.
(function () {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; };
  const SEARCH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/></svg>';

  // ---- one partner as a full page (answer 87, design B: in place of the side panel of answer 42) ----
  // The page's own #editor is shown in place of the list, under a way back ("Partners / B2B partners"), in a frame that keeps the classes
  // of the side panel (.bp-sheet-wrap, .bp-sheet, .bp-sheet-body) so every part keeps its look, but in the page's flow (is-page): no scrim,
  // no window. Opening a partner is a step in the browser's history (?partner=ID), so the browser's Back goes back to the list and a link
  // to a partner opens it (route below). The edit form of a partner opens in the same place, as before.
  let wrap = null; let onClose = null; let lastFocus = null; let openId = ''; let routeTo = null; let crumbWords = 'Partners';
  const listView = () => document.getElementById('listView');
  const LIST_WORDS = { direct: 'Universities', b2b: 'B2B partners', agents: 'Agents' };
  const pageKind = () => (document.querySelector('.niec-header') && document.querySelector('.niec-header').dataset.page) || '';
  function frame() {
    if (wrap) return wrap;
    const ed = document.getElementById('editor');
    wrap = el('div', 'bp-sheet-wrap is-page');
    wrap.hidden = true;
    const panel = el('section', 'bp-sheet');
    panel.tabIndex = -1; // takes the focus on open (no ring: see the styles), so Tab goes on into the page
    const bar = el('nav', 'bp-sheet-bar pa-crumbs');
    bar.setAttribute('aria-label', 'Back to the list');
    const back = el('a', 'pa-back');
    back.href = location.pathname;
    back.addEventListener('click', (e) => { if (e.button || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); dismiss(); });
    const title = el('span', 'bp-sheet-title');
    bar.append(back, title);
    panel.append(bar);
    if (ed) { ed.hidden = false; ed.classList.add('bp-sheet-body'); panel.append(ed); }
    wrap.append(panel);
    const lv = listView();
    if (lv && lv.parentNode) lv.after(wrap); else document.querySelector('main').append(wrap);
    panel.addEventListener('input', (e) => { if (e.isTrusted && isWordBox(e.target)) typed = true; });
    return wrap;
  }
  const params = () => new URLSearchParams(location.search);
  function urlFor(id, tab) {
    const q = params();
    if (id) q.set('partner', id); else { q.delete('partner'); q.delete('tab'); }
    if (id && tab !== undefined) { if (tab) q.set('tab', tab); else q.delete('tab'); }
    const t = q.toString();
    return location.pathname + (t ? `?${t}` : '') + location.hash;
  }
  // Opens the page with what the page has put in #editor. `title`: the kind of partner (the way back reads "Partners / <its list>");
  // `id`: the partner (a new step in the history when another partner, or none, was open); `closed`: told when it closes.
  function open({ title = '', id = '', closed = null } = {}) {
    const w = frame();
    crumbWords = LIST_WORDS[pageKind()] || title || 'Partners';
    const back = w.querySelector('.pa-back');
    back.textContent = '';
    back.append(el('span', 'pa-back-root', 'Partners'), el('span', 'pa-back-sep', ' / '), el('span', 'pa-back-list', crumbWords));
    back.setAttribute('aria-label', `Back to Partners, ${crumbWords}`);
    w.querySelector('.bp-sheet').setAttribute('aria-label', title || 'Details');
    const wasHidden = w.hidden;
    if (wasHidden) lastFocus = document.activeElement;
    onClose = closed;
    typed = false;
    if (id && id !== openId) {
      if (params().get('partner') !== id) history.pushState({ plPartner: id }, '', urlFor(id, ''));
      openId = id;
    } else if (id) openId = id;
    const lv = listView();
    if (lv) lv.hidden = true;
    w.hidden = false;
    document.documentElement.classList.add('pa-page-open');
    if (wasHidden) { window.scrollTo(0, 0); setTimeout(() => { const s = w.querySelector('.bp-sheet'); if (s) s.focus({ preventScroll: true }); }, 0); }
  }
  // Back to the list. `fromHistory`: the browser's Back already moved the address.
  function close(fromHistory) {
    if (!wrap || wrap.hidden) return;
    wrap.hidden = true;
    const lv = listView();
    if (lv) lv.hidden = false;
    document.documentElement.classList.remove('pa-page-open');
    const was = openId; openId = '';
    if (fromHistory !== true && params().get('partner')) {
      if (history.state && history.state.plPartner === was) history.back(); // the step that opened it: Back undoes it
      else history.replaceState(null, '', urlFor(''));
    }
    const done = onClose; onClose = null;
    if (done) done();
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  }
  // Words typed in the edit form and not saved are never lost to a stray press on the way back (the night 7 regression sweep): as every
  // window (portal-ui.js), it asks "Leave without saving?" first, Stay first. Only boxes the person typed in count, and only while one
  // still holds words.
  let typed = false; let asking = false;
  const WORDS = 'textarea, input:not([type]), input[type="text"], input[type="email"], input[type="tel"], input[type="number"], input[type="url"]';
  const isWordBox = (t) => t && t.matches && t.matches(WORDS) && !t.matches('[role="combobox"], [list], [type="search"], [class*="find"], [class*="search"]');
  const unsaved = () => typed && [...wrap.querySelector('.bp-sheet').querySelectorAll(WORDS)].some((b) => isWordBox(b) && String(b.value || '').trim());
  function dismiss(fromHistory) {
    if (!wrap || wrap.hidden || asking) return;
    if (!unsaved() || !(window.NiecUI && window.NiecUI.confirm)) { close(fromHistory); return; }
    asking = true;
    // The browser's Back has already left the partner's address: it is put back while the question is asked.
    if (fromHistory === true && openId) history.pushState({ plPartner: openId }, '', urlFor(openId));
    window.NiecUI.confirm('What you typed in this window is not saved yet.', { title: 'Leave without saving?', confirmText: 'Leave without saving', cancelText: 'Stay', danger: true })
      .then((yes) => { asking = false; if (yes) close(); });
  }
  const isOpen = () => Boolean(wrap && !wrap.hidden);
  // The page tells which partner an address names (`openOne(id)`); called once the list is drawn. The browser's Back and Forward
  // move between the list and a partner.
  function route(openOne) {
    const first = !routeTo;
    routeTo = openOne;
    if (!first) return;
    window.addEventListener('popstate', () => {
      const id = params().get('partner') || '';
      if (!id) { if (isOpen()) dismiss(true); return; }
      if (id !== openId && routeTo) routeTo(id);
    });
    const id = params().get('partner');
    if (id) routeTo(id);
  }
  // The tab shown on the partner's page is kept in its address (?tab=commission), without a new step in the history.
  const tabOf = () => params().get('tab') || '';
  const keepTab = (tab) => { if (openId) history.replaceState(history.state, '', urlFor(openId, tab)); };

  // ---- the list (answer 87, design A2) ----
  // One quiet row per partner: its logo, its name with an active dot, the place under it; the students of the intake chosen, large; a
  // students-to-visa bar with "1 visa of 13 · 10 offers"; what is still missing in amber; one link (Email or Portal). Logins are on the
  // partner's own page, never on the list. The status chips (All, Active ...) and the count stay in the top bar of the list's box, and
  // the partners NIEC stopped working with stay closed under Past partners at the bottom of the same box.
  // draw(items): each item { id, name, avatar (a node), sub (the place line), status, ended, glow, students, visas, offers, missing
  // (['Agreement', ...]), link ({ words, href, mail }), actions ([nodes]), open() (a row press), search (extra words to search) }.
  const num = (n) => (window.Portal && window.Portal.number ? window.Portal.number(n || 0) : String(n || 0));
  const many = (n, one, more) => `${num(n)} ${n === 1 ? one : more}`;
  // "1 visa of 13 · 10 offers", "No visa yet · 2 offers", "No students yet".
  function visaWords(students, visas, offers) {
    if (!students) return 'No students yet';
    const head = visas ? `${many(visas, 'visa', 'visas')} of ${num(students)}` : 'No visa yet';
    return offers ? `${head} · ${many(offers, 'offer', 'offers')}` : head;
  }
  function create({ host, tools, what = 'partners', none = 'Nothing yet.' }) {
    const S = { q: '', status: 'All' };
    let items = [];
    const searchBox = el('label', 'bp-search');
    searchBox.innerHTML = SEARCH_ICON;
    const input = el('input');
    input.type = 'search'; input.placeholder = `Search ${what}`; input.setAttribute('aria-label', `Search ${what}`); input.autocomplete = 'off';
    searchBox.append(input);
    const chips = el('div', 'bp-chips');
    chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Status');
    const count = el('span', 'bp-count');
    count.setAttribute('aria-live', 'polite');
    // The search sits in the row of the tabs (the Partners switch); the status chips and the count in the top bar of the list's box.
    const bar = el('div', 'bp-filter');
    bar.append(searchBox);
    if (tools) tools.prepend(bar);
    const top = el('div', 'bp-cardbar');
    top.append(chips, count);
    input.addEventListener('input', () => { S.q = input.value.trim().toLowerCase(); paint(); });
    let pastOpen = false;

    const words = (it) => [it.name, it.sub, it.search, (it.missing || []).join(' ')].join(' ').toLowerCase();
    const matches = (it) => !S.q || S.q.split(/\s+/).every((w) => words(it).includes(w));

    const HEADS = [['Partner', 'bp-c-name'], ['Students', 'bp-c-students'], ['Students to visa', 'bp-c-visa'], ['To complete', 'bp-c-todo'], ['Apply', 'bp-c-actions']];
    function table(list) {
      const t = el('table', 'bp-table pa-table');
      const head = el('thead');
      const hr = el('tr');
      // One <col> per column, so the working list and Past partners can be given the same widths (align, below).
      const cols = el('colgroup');
      HEADS.forEach(([, cls]) => cols.append(el('col', cls)));
      HEADS.forEach(([label, cls]) => { const th = el('th', cls, label); th.scope = 'col'; hr.append(th); });
      head.append(hr);
      t.append(cols);
      const body = el('tbody');
      list.forEach((it) => {
        const tr = el('tr', `bp-tr${it.ended ? ' is-ended' : ''}${it.glow ? ' is-saved' : ''}`);
        tr.dataset.id = it.id || '';
        const name = el('th', 'bp-c-name');
        name.scope = 'row';
        const who = el('div', 'bp-row-who');
        if (it.avatar) who.append(it.avatar);
        const w = el('div', 'bp-row-words');
        const line = el('span', 'pa-name-line');
        const nameBtn = el(it.open ? 'button' : 'span', 'bp-row-name', it.name);
        if (it.open) { nameBtn.type = 'button'; nameBtn.addEventListener('click', (e) => { e.stopPropagation(); it.open(); }); }
        line.append(nameBtn);
        // The active dot (board A2); any other status in small words beside the name ("Not set up", "On hold", "Ended").
        if (it.status === 'Active') { const d = el('span', 'pa-dot'); d.setAttribute('role', 'img'); d.setAttribute('aria-label', 'Active'); d.title = 'Active'; line.append(d); }
        else if (it.status) line.append(el('span', `pa-state${it.ended ? ' is-ended' : ''}`, it.status));
        w.append(line);
        if (it.sub) w.append(el('span', 'bp-row-sub', it.sub));
        who.append(w);
        name.append(who);
        const st = el('td', 'bp-c-students');
        st.append(el('b', 'pa-big', num(it.students)));
        const vz = el('td', 'bp-c-visa');
        const vbox = el('div', 'pa-visa');
        const barEl = el('span', 'pa-bar');
        barEl.setAttribute('aria-hidden', 'true');
        if (it.students && it.visas) { const fill = el('span', 'pa-fill'); fill.style.width = `${Math.max(4, Math.min(100, Math.round((it.visas / it.students) * 100)))}%`; barEl.append(fill); }
        vbox.append(barEl, el('span', 'pa-visa-words', visaWords(it.students, it.visas, it.offers)));
        vz.append(vbox);
        const todo = el('td', 'bp-c-todo');
        if ((it.missing || []).length) { const m = el('span', 'pa-missing', it.missing.join(' · ')); m.title = `Still to add: ${it.missing.join(', ')}`; todo.append(m); }
        const act = el('td', 'bp-c-actions');
        const box = el('div', 'bp-row-actions');
        (it.actions || []).forEach((a) => { if (a) { a.addEventListener('click', (e) => e.stopPropagation()); box.append(a); } });
        if (it.link && it.link.href) {
          const a = el('a', 'pa-link', it.link.words);
          a.href = it.link.href;
          if (!it.link.mail) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
          a.setAttribute('aria-label', `${it.link.words}: ${it.name}`);
          a.addEventListener('click', (e) => e.stopPropagation());
          box.append(a);
        }
        act.append(box);
        tr.append(name, st, vz, todo, act);
        // The whole row opens the partner (a press on a link or a button in it does what that one says).
        if (it.open) { tr.classList.add('is-link'); tr.addEventListener('click', (e) => { if (e.target.closest('a, button, input, select, textarea')) return; it.open(); }); }
        body.append(tr);
      });
      t.append(head, body);
      const box = el('div', 'bp-table-wrap');
      box.append(t);
      return box;
    }

    function paint() {
      const working = items.filter((it) => !it.ended);
      const past = items.filter((it) => it.ended);
      // The status chips: All, then each status the working list holds, with how many.
      const statuses = [...new Set(working.map((it) => it.status))];
      if (S.status !== 'All' && !statuses.includes(S.status)) S.status = 'All';
      const chip = (label, n) => {
        const b = el('button', `bp-chip${S.status === label ? ' is-on' : ''}`);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(S.status === label));
        b.append(el('span', '', label), el('span', 'bp-chip-n', String(n)));
        b.addEventListener('click', () => { S.status = label; paint(); });
        return b;
      };
      chips.replaceChildren(chip('All', working.length), ...statuses.filter(Boolean).map((s) => chip(s, working.filter((it) => it.status === s).length)));
      const shown = working.filter((it) => (S.status === 'All' || it.status === S.status) && matches(it));
      const pastShown = past.filter(matches);
      count.textContent = S.q || S.status !== 'All' ? `${shown.length} of ${working.length}` : working.length > 1 ? 'Busiest first' : '';
      const parts = [];
      if (!items.length) parts.push(el('div', 'bp-empty', none));
      else if (shown.length) parts.push(table(shown));
      else if (working.length || S.q) parts.push(el('div', 'bp-empty', S.q ? 'Nothing matches that search.' : `No ${what} in this list.`));
      if (past.length) {
        const d = el('details', 'bp-past');
        d.open = pastOpen || Boolean(S.q && pastShown.length && !shown.length);
        d.addEventListener('toggle', () => { pastOpen = d.open; fit(); align(); });
        const sum = el('summary', 'bp-past-head');
        sum.append(el('span', '', `Past ${what}`), el('span', 'bp-chip-n', String(S.q ? pastShown.length : past.length)));
        d.append(sum, el('p', 'bp-past-note', `${what === 'universities' ? 'Universities' : what === 'agents' ? 'Agents' : 'Partners'} NIEC stopped working with. They are kept with everything they hold, and the students who went through them keep them on their row and card.`));
        if (pastShown.length) d.append(table(pastShown)); else d.append(el('div', 'bp-empty', 'Nothing matches that search.'));
        parts.push(d);
      }
      const card = el('div', 'bp-card');
      card.append(top, ...parts);
      host.replaceChildren(card);
      fit(); align();
    }
    // The working list and Past partners line up (fix round 1 of the review): while both are shown, each column after the name gets the
    // wider of its two natural widths in both tables, and the name takes the rest. Measured in the page's own pixels (the page is
    // zoomed to 80%, so a 100px probe says how many screen pixels a CSS pixel is).
    // 🔴 STYLE CHANGED (2026-12-04, fix round 2 of the review, see CSS-CHANGES.md): a table inside Past partners while it is closed
    // still has a box in Chrome, so it is left out because its part is closed, not by its box (the working list alone keeps its own
    // widths). And the two tables are lined up only when the name keeps its room (NAME_MIN) and neither grows wider than its box;
    // otherwise each keeps its own widths (never a sideways scroll, never a cut-off button).
    const NAME_MIN = 240; // the name column's least width in CSS pixels (portal.css, .bp-table .bp-c-name)
    function align() {
      const all = [...host.querySelectorAll('.bp-table')];
      all.forEach((t) => { t.classList.remove('is-aligned'); t.querySelectorAll('col').forEach((c) => { c.style.width = ''; }); });
      const shownTables = all.filter((t) => !t.closest('details:not([open])') && t.getClientRects().length);
      if (shownTables.length < 2) return;
      const probe = el('div');
      probe.style.cssText = 'position:absolute;visibility:hidden;width:100px;height:0';
      host.append(probe);
      const scale = probe.getBoundingClientRect().width / 100 || 1;
      probe.remove();
      const n = shownTables[0].querySelectorAll('thead th').length;
      const measure = (how) => {
        shownTables.forEach((t) => { t.style.width = how; });
        const w = [];
        for (let i = 1; i < n; i += 1) {
          w[i] = Math.ceil(Math.max(...shownTables.map((t) => { const th = t.querySelectorAll('thead th')[i]; return th && th.getClientRects().length ? th.getBoundingClientRect().width : 0; })) / scale);
        }
        return w;
      };
      const w = measure('auto');
      const least = measure('min-content');
      shownTables.forEach((t) => { t.style.width = ''; });
      const room = Math.floor(Math.min(...shownTables.map((t) => (t.parentElement || t).getBoundingClientRect().width / scale)));
      const sum = (list) => list.reduce((a, x) => a + (x || 0), 0);
      const over = sum(w) + NAME_MIN - room;
      if (over > 0) {
        const give = w.map((x, i) => Math.max(0, (x || 0) - (least[i] || 0)));
        const can = sum(give);
        if (can < over) return;
        w.forEach((x, i) => { if (give[i]) w[i] = Math.max(least[i] || 0, x - Math.ceil((give[i] / can) * over)); });
      }
      shownTables.forEach((t) => {
        const cols = t.querySelectorAll('col');
        const shownAt = [...t.querySelectorAll('thead th')].map((th, i) => (th.getClientRects().length ? i : -1)).filter((i) => i >= 0);
        shownAt.forEach((i, j) => { if (j && cols[j]) cols[j].style.width = `${w[i]}px`; });
        for (let j = shownAt.length; j < cols.length; j += 1) cols[j].style.width = '0px'; // never a share of the room (fixed layout)
        t.classList.add('is-aligned');
      });
      if (shownTables.some((t) => t.parentElement && t.parentElement.scrollWidth > t.parentElement.clientWidth + 1)) {
        shownTables.forEach((t) => { t.classList.remove('is-aligned'); t.querySelectorAll('col').forEach((c) => { c.style.width = ''; }); });
      }
    }
    // A narrow window (1366 x 768 zoomed in, or the menu unfolded): when the list would be wider than its box, To complete gives way
    // first, then the bar's words get narrower (the partner's page still shows everything), so nothing scrolls sideways.
    function fit() {
      const card = host.querySelector('.bp-card');
      if (!card) return;
      const STEPS = ['is-tight', 'is-tighter', 'is-tightest'];
      card.classList.remove(...STEPS);
      const over = () => [...card.querySelectorAll('.bp-table-wrap')].some((w) => w.getClientRects().length && w.scrollWidth > w.clientWidth + 1);
      for (const step of STEPS) { if (!over()) break; card.classList.add(step); }
    }
    let resizeTimer = 0;
    window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { fit(); align(); }, 150); });
    return {
      draw(list) { items = list; paint(); },
      // The row of a partner just saved glows once and comes into view.
      reveal(id) {
        const tr = host.querySelector(`tr[data-id="${CSS.escape(id)}"]`);
        if (!tr) return;
        tr.classList.add('is-saved');
        tr.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      },
    };
  }

  // A small text button for a row or the panel.
  const button = (cls, label, onClick) => { const b = el('button', cls, label); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; };
  // The day a partner was stopped, and by whom, for its row and its panel ("Ended on 4 Dec 2026 by Owner").
  const endedLine = (p) => {
    if (!p || p.status !== 'Ended') return '';
    const day = p.endedAt ? new Date(p.endedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\bSept\b/, 'Sep') : '';
    return ['Ended', day ? `on ${day}` : '', p.endedBy ? `by ${p.endedBy}` : ''].filter(Boolean).join(' ');
  };

  // ---- the cells every Partners page shows the same way (one place for them, fix round 1 of the review) ----
  // The colour of a status pill.
  const PILL = { Active: 'green', Ended: 'red' };
  // The main contact: the name (or the email, or the phone) with "+n" for more contacts, and the phone or email under a name.
  function contactCell(k, count) {
    if (!k || !(k.name || k.phone || k.email)) return null;
    const box = el('div', 'bp-lines');
    const who = String(k.name || '').replace(/\s*\(.*?\)\s*/g, ' ').trim() || k.email || k.phone;
    const nm = el('span', 'bp-strong', who);
    nm.title = k.name || who;
    if (count > 1) { const more = el('small', 'bp-more', ` +${count - 1}`); more.title = `${count - 1} more contact${count > 2 ? 's' : ''}`; nm.append(more); }
    box.append(nm);
    const second = k.name ? (k.phone || k.email) : '';
    if (second) box.append(el('small', 'bp-muted', second));
    return box;
  }
  // How to apply, on the row itself (the owner, 5 Dec 2026: "I cannot see the username and password, just a link and Edit"): the
  // portal link, then the username with a copy button and the password as dots with an eye and a copy button; or the email to write
  // to. A team the server holds the login back from sees the dots with a lock. Clicks here never open the partner's panel.
  const SVG = {
    copy: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
    user: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    key: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="M10.8 12.2 20 3M17 6l3 3M15 8l2 2"/></svg>',
    mail: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
    eye: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  };
  function tinyButton(icon, label, onClick) {
    const b = el('button', 'pl-icon');
    b.type = 'button'; b.innerHTML = SVG[icon]; b.title = label; b.setAttribute('aria-label', label);
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(b); });
    return b;
  }
  const say = (text, bad) => { if (window.NiecUI && window.NiecUI.toast) window.NiecUI.toast(text, bad ? { type: 'error' } : undefined); };
  const copyButton = (value, what) => tinyButton('copy', `Copy the ${what.toLowerCase()}`, async () => {
    try { await navigator.clipboard.writeText(value); say(`${what} copied`); } catch (e) { say(`Could not copy the ${what.toLowerCase()}`, true); }
  });
  function loginCell(p) {
    if (!p) return null;
    if (!(p.applyPortal || p.applyEmail)) return el('span', 'pl-login-none', 'Not entered yet');
    const box = el('div', 'pl-login is-line');
    box.addEventListener('click', (e) => e.stopPropagation());
    const ICON_OF = { User: 'user', Password: 'key', To: 'mail' };
    const line = (label, value, ...buttons) => {
      const d = el('div', 'pl-login-line');
      const mark = el('span', 'pl-login-label is-icon'); mark.innerHTML = SVG[ICON_OF[label]] || ''; mark.title = label; mark.setAttribute('aria-label', label); mark.setAttribute('role', 'img');
      if (value) value.title = label === 'Password' ? 'Password' : value.textContent;
      d.append(mark, value, ...buttons); return d;
    };
    if (p.applyPortal) {
      const a = el('a', 'pl-login-open', 'Open portal ↗');
      a.href = p.applyPortal; a.target = '_blank'; a.rel = 'noopener noreferrer';
      box.append(a);
      if (p.applyUser) box.append(line('User', el('code', 'pl-login-value', p.applyUser), copyButton(p.applyUser, 'Username')));
      if (p.applyPassword) {
        const dots = '•'.repeat(8);
        const shown = el('code', 'pl-login-value', dots);
        const peek = tinyButton('eye', 'Show the password', (b) => {
          const showing = shown.textContent !== dots;
          shown.textContent = showing ? dots : p.applyPassword;
          b.classList.toggle('is-on', !showing); b.title = showing ? 'Show the password' : 'Hide the password'; b.setAttribute('aria-label', b.title);
        });
        box.append(line('Password', shown, peek, copyButton(p.applyPassword, 'Password')));
      } else if (p.loginHidden) {
        box.append(line('Password', el('code', 'pl-login-value is-locked', '•'.repeat(8)), tinyButton('eye', 'You do not have access to the portal login', () => say('You do not have access to the portal login.', true))));
      } else if (!p.applyUser) box.append(el('small', 'pl-login-none', 'No login saved'));
    } else {
      const a = el('a', 'pl-login-open', 'Write email ↗');
      a.href = 'mailto:' + p.applyEmail + (p.applyCc ? '?cc=' + encodeURIComponent(p.applyCc) : '');
      box.append(a, line('To', el('code', 'pl-login-value', p.applyEmail), copyButton(p.applyEmail, 'Email')));
    }
    return box;
  }
  // The agreement by months, as board R1 shows it: "Jun 2025 to May 2027" (no dash: the owner asked for none), "Since Jun 2025" or "Until May 2027" (a day that is not a date stays as typed).
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthOf = (v) => { const m = /^(\d{4})-(\d{2})/.exec(String(v || '')); return m ? `${MONTHS[+m[2] - 1]} ${m[1]}` : String(v || '').trim(); };
  function agreementText(start, end) {
    const a = monthOf(start); const b = monthOf(end);
    return a && b ? `${a} to ${b}` : a ? `Since ${a}` : b ? `Until ${b}` : '';
  }
  // The students sent through the partner, with its visas under them.
  const number = (n) => (window.Portal && window.Portal.number ? window.Portal.number(n || 0) : String(n || 0)); // the portal's own way of writing a number
  // "64 students · 21 visas", for the quiet line under a partner's name.
  const countLine = (students, visas) => `${number(students)} student${students === 1 ? '' : 's'} · ${number(visas)} visa${visas === 1 ? '' : 's'}`;
  function studentsCell(students, visas) {
    const box = el('div', 'bp-num-cell');
    box.append(el('b', '', number(students)), el('small', '', `${number(visas)} visa${visas === 1 ? '' : 's'}`));
    return box;
  }
  // Start again on an Ended partner's row (Admin): `after` draws the list again.
  const againButton = (api, p, after) => button('btn btn-sm', 'Start again', () => again(api, p, after));

  // "Stop working with", "Start again" and "Delete" for Admin, the same on the three pages. `api` is the page's list address
  // ('/api/b2b' ...), `p` the partner, `done` what to do after (draw the list again).
  const pastOf = (word) => `Past ${word === 'university' ? 'universities' : `${word}s`}`;
  // One question to the server for the three buttons below. When the server cannot be reached (session.js: "Could not reach Student
  // Recruit 360 ... Nothing was saved") the words are shown; before, the press ended in a script error and nothing was said.
  async function ask(url, body) {
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return { res, j: await res.json().catch(() => ({})) };
    } catch (e) {
      return { res: { ok: false }, j: { error: e.message || 'Could not reach Student Recruit 360. Nothing was saved: try again.' } };
    }
  }
  async function stop(api, p, done, word = 'partner') {
    const ok = await window.NiecUI.confirm(`Stop working with ${p.name}? It leaves the working list and is kept under ${pastOf(word)} with everything it holds. The students who went through it keep it on their row and card, and earlier intakes do not change. You can start again at any time.`, { title: 'Stop working with this partner?', confirmText: 'Stop working with', danger: true });
    if (!ok) return false;
    const { res, j } = await ask(`${api}/${p.id}/end`, {});
    if (!res.ok) { window.NiecUI.toast(j.error || 'Could not change it. Try again.', { type: 'error' }); return false; }
    window.NiecUI.toast(`Stopped working with ${p.name}. It is under ${pastOf(word)}.`, { type: 'success' });
    if (done) await done(j);
    return true;
  }
  async function again(api, p, done) {
    const ok = await window.NiecUI.confirm(`Start working with ${p.name} again? It goes back to the working list as Active.`, { title: 'Work with this partner again?', confirmText: 'Start again' });
    if (!ok) return false;
    const { res, j } = await ask(`${api}/${p.id}/end`, { again: true });
    if (!res.ok) { window.NiecUI.toast(j.error || 'Could not change it. Try again.', { type: 'error' }); return false; }
    window.NiecUI.toast(`${p.name} is Active again.`, { type: 'success' });
    if (done) await done(j);
    return true;
  }
  async function remove(api, p, done) {
    const ok = await window.NiecUI.confirm(`Delete ${p.name}? Only for a partner added by mistake: it is removed for good.`, { title: 'Delete this partner?', danger: true, confirmText: 'Delete' });
    if (!ok) return false;
    const { res, j } = await ask(`${api}/${p.id}/delete`, {});
    if (!res.ok) { window.NiecUI.toast(j.error || 'Could not delete it.', { type: 'error' }); return false; }
    window.NiecUI.toast(`${p.name} deleted`, { type: 'success' });
    if (done) await done(j);
    return true;
  }
  // The panel's buttons for Admin: Stop working with or Start again, and Delete only when nothing refers to the partner (else a note
  // that says why, from the server's `inUse`).
  function adminButtons(api, p, { after, word = 'partner' } = {}) {
    const out = [];
    if (p.status === 'Ended') out.push(button('btn', 'Start again', () => again(api, p, after)));
    else out.push(button('btn bp-stop', 'Stop working with', () => stop(api, p, after, word)));
    if (!p.inUse) out.push(button('btn btn-danger', 'Delete', () => remove(api, p, after)));
    const why = p.inUse ? p.inUse.replace(/^.*? cannot be deleted: /, '').replace(/ Use Stop working with.*$/, '') : '';
    const note = p.inUse ? el('p', 'bp-inuse', `Delete is only for a ${word} added by mistake. ${why.charAt(0).toUpperCase()}${why.slice(1)}`) : null;
    return { buttons: out, note };
  }

  // The opened partner's own bar at the bottom of the panel (answer 42, board R2: "Stop working with and Edit at the bottom"): Stop
  // working with (or Start again on a past partner) at the left in red words, Edit green at the right. The same buttons as before, for
  // the same accounts (those who may edit); Delete stays in the editor, for a partner added by mistake.
  // Answer 75 (10 Dec 2026): on a B2B partner and a Partner University each part has its own Edit, and this one says what is left to it
  // ("Edit name and status").
  function viewBar(api, p, { after, word = 'partner', edit, editWords = 'Edit' } = {}) {
    const bar = el('div', 'bp-viewbar');
    const left = p.status === 'Ended' ? button('btn bp-again', 'Start again', () => again(api, p, after)) : button('btn bp-stop bp-stop-quiet', 'Stop working with', () => stop(api, p, after, word));
    bar.append(left, button('btn btn-primary bp-view-edit', editWords, edit));
    return bar;
  }

  // ---- one partner's page (answer 87, design B) ----
  // The header (logo, name, status, type, a line, Open portal or Write email and Edit) with its numbers under a hairline; the tabs
  // Overview, Commission, Students, Contacts and login, Agreement (only those with something in them, Students always); beside them a
  // short "How to apply" and the "To complete" list (in place of parts saying Not entered yet), and Stop working with at the foot.
  // The tab shown is kept in the address (?tab=...), so drawing the page again after a save stays on it.
  //   profilePage({ avatar, name, status, pill, kindWords, line, ended, actions, numbers: [{ label, value, tone }], tabs: [{ id, label,
  //   nodes }], aside: { apply, todo: [{ words, act, onClick }], foot } })
  function profilePage({ avatar, name, status, pill = 'green', kindWords = '', line = '', ended = '', actions = [], numbers = [], tabs = [], aside = {} }) {
    const page = el('div', 'bp-detail pa-profile');
    const head = el('header', 'pa-head');
    if (avatar) { avatar.classList.add('is-big', 'pa-logo'); head.append(avatar); }
    const words = el('div', 'pa-head-words');
    const tline = el('div', 'pa-head-title');
    tline.append(el('h1', 'pa-name', name));
    if (status) tline.append(el('span', `pa-pill is-${pill}`, status));
    if (kindWords) tline.append(el('span', 'pa-pill is-kind', kindWords));
    words.append(tline);
    if (line) words.append(el('span', 'pa-head-line', line));
    if (ended) words.append(el('span', 'pa-head-line bp-ended', ended));
    head.append(words);
    const acts = el('div', 'pa-head-acts');
    actions.filter(Boolean).forEach((a) => acts.append(a));
    if (acts.childNodes.length) head.append(acts);
    if (numbers.length) {
      const nums = el('div', 'pa-nums');
      numbers.forEach((n) => { const d = el('div', 'pa-num'); d.append(el('span', 'pa-num-label', n.label), el('b', `pa-num-value${n.tone ? ` is-${n.tone}` : ''}`, String(n.value))); nums.append(d); });
      head.append(nums);
    }
    page.append(head);
    const shown = tabs.filter((t) => t && (t.always || (t.nodes || []).filter(Boolean).length));
    const strip = el('div', 'pa-tabs');
    strip.setAttribute('role', 'tablist');
    strip.setAttribute('aria-label', `${name}: parts`);
    const body = el('div', 'pa-body');
    const main = el('div', 'pa-main');
    const panels = {};
    const buttons = {};
    const want = tabOf();
    let current = shown.some((t) => t.id === want) ? want : (shown[0] && shown[0].id);
    const choose = (id, focus) => {
      current = id;
      shown.forEach((t) => {
        const on = t.id === id;
        buttons[t.id].setAttribute('aria-selected', String(on));
        buttons[t.id].tabIndex = on ? 0 : -1;
        panels[t.id].hidden = !on;
        if (on && t.onShow) t.onShow();
      });
      body.classList.toggle('is-wide', Boolean((shown.find((t) => t.id === id) || {}).wide));
      if (focus) buttons[id].focus();
    };
    shown.forEach((t, i) => {
      const b = el('button', 'pa-tab');
      b.type = 'button'; b.setAttribute('role', 'tab'); b.id = `pa-tab-${t.id}`; b.setAttribute('aria-controls', `pa-panel-${t.id}`);
      b.append(el('span', '', t.label));
      if (t.count !== undefined && t.count !== null) b.append(el('span', 'pa-tab-n', String(t.count)));
      b.addEventListener('click', () => { choose(t.id); keepTab(t.id === (shown[0] && shown[0].id) ? '' : t.id); });
      // Arrows, Home and End move between the tabs (the usual tablist keys).
      b.addEventListener('keydown', (e) => {
        const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        let j = null;
        if (k) j = (i + k + shown.length) % shown.length; else if (e.key === 'Home') j = 0; else if (e.key === 'End') j = shown.length - 1;
        if (j === null) return;
        e.preventDefault(); choose(shown[j].id, true); keepTab(j ? shown[j].id : '');
      });
      buttons[t.id] = b;
      strip.append(b);
      const panel = el('section', `pa-panel pa-panel-${t.id}`);
      panel.id = `pa-panel-${t.id}`; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', b.id);
      (t.nodes || []).filter(Boolean).forEach((n) => panel.append(n));
      panels[t.id] = panel;
      main.append(panel);
    });
    page.append(strip);
    const side = el('aside', 'pa-side');
    side.setAttribute('aria-label', 'At a glance');
    const box = (title, ...nodes) => { const sec = el('section', 'pa-side-box'); sec.append(el('h2', 'pa-side-title', title), ...nodes.filter(Boolean)); side.append(sec); return sec; };
    if (aside.apply) box('How to apply', aside.apply);
    const todo = (aside.todo || []).filter(Boolean);
    if (todo.length) {
      const list = el('div', 'pa-todo');
      todo.forEach((x) => {
        const row = el('div', 'pa-todo-row');
        row.append(el('span', 'pa-todo-words', x.words));
        if (x.onClick) { const b = el('button', 'pa-todo-act', x.act || 'Add'); b.type = 'button'; b.setAttribute('aria-label', `${x.act || 'Add'}: ${x.words}`); b.addEventListener('click', x.onClick); row.append(b); }
        list.append(row);
      });
      box('To complete', list);
    }
    if (aside.foot) { const f = el('div', 'pa-side-foot'); f.append(aside.foot); side.append(f); }
    body.append(main);
    if (side.childNodes.length) body.append(side);
    page.append(body);
    if (current) choose(current);
    return page;
  }

  // The Students tab: this partner's students, read only, newest intake first; each opens the student card. Asked from the server only
  // when the tab is first shown (/api/partner-students, Admin and the Manager).
  function studentsTab(kind, id) {
    const box = el('div', 'pa-students');
    let asked = false;
    const show = async () => {
      if (asked) return;
      asked = true;
      box.replaceChildren(el('p', 'bp-none', 'Loading the students…'));
      let list = [];
      try {
        const r = await fetch(`/api/partner-students/${kind}/${id}`, { cache: 'no-store' });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Could not read the students. Try again.');
        list = j.students || [];
      } catch (e) { box.replaceChildren(el('p', 'bp-none', e.message)); asked = false; return; }
      if (!list.length) { box.replaceChildren(el('p', 'bp-none', 'No students through this partner yet.')); return; }
      const keyOf = (n) => (window.IntakeWindow && window.IntakeWindow.seasonKey ? window.IntakeWindow.seasonKey(n) || 0 : 0);
      list.sort((a, b) => keyOf(b.intake) - keyOf(a.intake) || a.name.localeCompare(b.name));
      const top = el('div', 'pa-students-top');
      const sb = el('label', 'bp-search pa-students-search');
      sb.innerHTML = SEARCH_ICON;
      const q = el('input'); q.type = 'search'; q.placeholder = 'Search students'; q.setAttribute('aria-label', 'Search this partner\'s students'); q.autocomplete = 'off';
      sb.append(q);
      const n = el('span', 'pa-students-n', many(list.length, 'student', 'students'));
      n.setAttribute('aria-live', 'polite');
      top.append(sb, n);
      const t = el('table', 'pa-st-table');
      const hr = el('tr');
      [['Student', 'pa-st-name'], ['Intake', 'pa-st-intake'], ['Stage', 'pa-st-stage'], ['University and course', 'pa-st-uni'], ['Offer', 'pa-st-yes'], ['Visa', 'pa-st-yes']].forEach(([w, c]) => { const th = el('th', c, w); th.scope = 'col'; hr.append(th); });
      const thead = el('thead'); thead.append(hr);
      const tbody = el('tbody');
      const rows = list.map((s) => {
        const tr = el('tr');
        const nm = el('th', 'pa-st-name'); nm.scope = 'row';
        const a = el('a', 'pa-st-link', s.name || 'No name'); a.href = `/student?id=${encodeURIComponent(s.id)}`;
        nm.append(a);
        const uni = el('td', 'pa-st-uni');
        uni.append(el('span', 'pa-st-u', s.university || 'Not entered'));
        if (s.course) uni.append(el('span', 'pa-st-c', s.course));
        tr.append(nm, el('td', 'pa-st-intake', s.intake), el('td', 'pa-st-stage', s.stage || ''), uni, el('td', `pa-st-yes${s.offer ? ' is-yes' : ''}`, s.offer ? 'Yes' : ''), el('td', `pa-st-yes${s.visa ? ' is-yes' : ''}`, s.visa ? 'Yes' : ''));
        tbody.append(tr);
        return { tr, words: [s.name, s.intake, s.stage, s.university, s.course].join(' ').toLowerCase() };
      });
      t.append(thead, tbody);
      q.addEventListener('input', () => {
        const w = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        let k = 0;
        rows.forEach((r) => { const on = w.every((x) => r.words.includes(x)); r.tr.hidden = !on; if (on) k += 1; });
        n.textContent = w.length ? `${k} of ${list.length}` : many(list.length, 'student', 'students');
      });
      const wrapT = el('div', 'pa-st-wrap'); wrapT.append(t);
      box.replaceChildren(top, wrapT);
    };
    return { node: box, show };
  }

  // ---- small parts of a partner's page (answer 87) ----
  // "Jan Intake 2027" -> "Jan 2027" (the numbers' labels, as board B writes them).
  const seasonShort = (name) => String(name || '').replace(/\s*\bIntake\b\s*/i, ' ').replace(/\s+/g, ' ').trim();
  // The commission saved for an intake's season: "8% to 20%" (or the fixed amounts, or "Tiered"), how many universities have a rate,
  // and the table's own intake name; null when that season has no table. Display only (commission-structure-page.js reads the rates).
  function rateGlance(partner, season) {
    const list = (partner && partner.commissionStructures) || [];
    const IW = window.IntakeWindow;
    const key = IW && IW.seasonKey ? IW.seasonKey(season) : null;
    const entry = list.find((e) => (key !== null && IW.seasonKey(e.intake) === key) || e.intake === season);
    if (!entry || !(entry.rows || []).length) return null;
    const CS = window.CommissionStructure && window.CommissionStructure.view;
    const words = CS && CS.glanceWords ? CS.glanceWords(entry.rows) : [];
    const first = (words[0] || '').replace(/^(Rates?|Fixed)\s+/, '');
    const range = first && !/tiered/i.test(first) ? first : words.length ? 'Tiered' : 'As written';
    const unis = new Set(entry.rows.map((r) => String(r.university || '').trim().toLowerCase()).filter(Boolean)).size;
    return { range, unis: unis || 1, intake: entry.intake };
  }
  // The header's main button: Open portal, else Write email (one or more addresses, with CC).
  function applyButton(p, mailtoOf) {
    if (p.applyPortal) { const a = el('a', 'btn btn-primary pa-apply', 'Open portal'); a.href = p.applyPortal; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }
    if (p.applyEmail) { const a = el('a', 'btn btn-primary pa-apply', 'Write email'); a.href = mailtoOf ? mailtoOf(p.applyEmail, p.applyCc) : `mailto:${p.applyEmail}`; return a; }
    return null;
  }
  // How to apply, in a line or two beside the tabs; the login itself (with its eye and copy) is on Contacts and login.
  function applySummary(p) {
    const box = el('div', 'pa-apply-sum');
    let words = 'Not saved yet';
    if (p.applyPortal) words = p.applyUser && p.applyPassword ? 'Portal login saved' : p.loginHidden ? 'Portal login saved' : 'Portal link saved, no login yet';
    else if (p.applyEmail) words = `By email to ${String(p.applyEmail).split(/[\s,;]+/).filter(Boolean)[0]}`;
    box.append(el('span', 'pa-apply-words', words));
    if (p.applyPortal || p.applyEmail) {
      const b = el('button', 'pa-todo-act pa-see-login', p.applyPortal ? 'See the login' : 'See the addresses');
      b.type = 'button';
      b.addEventListener('click', () => { const t = document.getElementById('pa-tab-contacts'); if (t) { t.click(); t.focus(); } });
      box.append(b);
    }
    return box;
  }
  // Stop working with <name> at the foot of the page (Start again on a past partner), for those who may edit; and Delete, only for a
  // partner added by mistake that nothing refers to (the server's `inUse` says what does; it refuses otherwise), as the edit form had it.
  function stopButton(api, p, { after, word = 'partner' } = {}) {
    const box = el('div', 'pa-foot-acts');
    if (p.status === 'Ended') box.append(button('btn bp-again pa-stop is-again', 'Start again', () => again(api, p, after)));
    else box.append(button('btn bp-stop pa-stop', `Stop working with ${p.name}`, () => stop(api, p, after, word)));
    if (!p.inUse) { const d = button('btn pa-stop pa-delete', 'Delete (added by mistake)', () => remove(api, p, after)); d.title = `Delete ${p.name}: only for a ${word} added by mistake`; box.append(d); }
    return box;
  }

  window.PartnersList = { create, open, close, isOpen, route, profilePage, studentsTab, visaWords, seasonShort, rateGlance, applyButton, applySummary, stopButton, button, endedLine, stop, again, remove, adminButtons, viewBar, PILL, contactCell, studentsCell, countLine, loginCell, againButton, agreementText };
})();
