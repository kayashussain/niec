// The Partners pages as a compact list (version 1.6, E1; the owner, 4 Dec 2026, answer 32): Partner Universities, B2B Partners and
// Agents show each partner as one row of a Material table (name, status, city or country, agreement, main contact, students sent,
// actions) instead of a large card. Above it a search and a status filter; the partners NIEC stopped working with (Ended) sit under a
// closed "Past partners (n)" part below. A row opens the partner's full details (the same steps, windows and buttons as before) in a
// side panel over the list, so the list stays where it was. The pages (direct-page.js, b2b-page.js) give the rows; this file draws
// them, the filters and the side panel, the same for Admin and the Manager (who looks only), in light and dark.
(function () {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; };
  const SEARCH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/></svg>';
  const X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  // ---- the side panel ----
  // One panel per page: the page's own #editor, moved into a frame over the list with a scrim behind it. Escape, the scrim and the X
  // close it (never while a window over it is open: that window takes Escape first).
  let wrap = null; let onClose = null; let lastFocus = null;
  function frame() {
    if (wrap) return wrap;
    const ed = document.getElementById('editor');
    wrap = el('div', 'bp-sheet-wrap');
    wrap.hidden = true;
    const scrim = el('div', 'bp-scrim');
    scrim.addEventListener('click', () => dismiss());
    const panel = el('aside', 'bp-sheet');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.tabIndex = -1; // the panel itself takes the focus on open, so Tab goes on into it and no ring shows on the close button
    const bar = el('div', 'bp-sheet-bar');
    const title = el('span', 'bp-sheet-title');
    const x = el('button', 'bp-sheet-x');
    x.type = 'button'; x.innerHTML = X_ICON; x.title = 'Close'; x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', () => dismiss());
    bar.append(title, x);
    panel.append(bar);
    if (ed) { ed.hidden = false; ed.classList.add('bp-sheet-body'); panel.append(ed); }
    wrap.append(scrim, panel);
    document.body.append(wrap);
    panel.addEventListener('input', (e) => { if (e.isTrusted && isWordBox(e.target)) typed = true; });
    document.addEventListener('keydown', (e) => {
      if (wrap.hidden || document.querySelector('dialog[open], .eg-overlay')) return;
      if (e.key === 'Escape') { e.preventDefault(); dismiss(); return; }
      if (e.key === 'Tab') keepFocusIn(panel, e);
    });
    return wrap;
  }
  // The panel is a window over the list (aria-modal): Tab and Shift+Tab go round inside it and never into the list behind the scrim,
  // as in the approved windows (fix round 1 of the review). A window opened over the panel keeps the focus itself.
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
  function keepFocusIn(panel, e) {
    const all = [...panel.querySelectorAll(FOCUSABLE)].filter((x) => x.getClientRects().length && !x.closest('[hidden], [inert]'));
    if (!all.length) { e.preventDefault(); panel.focus(); return; }
    const first = all[0];
    const last = all[all.length - 1];
    const here = document.activeElement;
    const inside = panel.contains(here);
    if (e.shiftKey && (!inside || here === first || here === panel)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (!inside || here === last)) { e.preventDefault(); first.focus(); }
  }
  // Opens the panel with what the page has put in #editor. `title`: the small heading of its top bar (the partner's name is the
  // panel's own big heading). `closed`: told when the panel closes, however it is closed.
  function open({ title = '', closed = null } = {}) {
    const w = frame();
    w.querySelector('.bp-sheet-title').textContent = title;
    w.querySelector('.bp-sheet').setAttribute('aria-label', title || 'Details');
    if (w.hidden) lastFocus = document.activeElement;
    onClose = closed;
    typed = false;
    w.hidden = false;
    document.documentElement.classList.add('bp-sheet-open');
    const body = w.querySelector('.bp-sheet-body');
    if (body) body.scrollTop = 0;
    setTimeout(() => { const s = w.querySelector('.bp-sheet'); if (s) s.focus({ preventScroll: true }); }, 0);
  }
  function close() {
    if (!wrap || wrap.hidden) return;
    wrap.hidden = true;
    document.documentElement.classList.remove('bp-sheet-open');
    const done = onClose; onClose = null;
    if (done) done();
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  }
  // Words typed in the panel and not saved are never lost to a stray Escape, × or click on the scrim (the night 7 regression sweep,
  // 7 Dec 2026): as every window (portal-ui.js), those ask "Leave without saving?" first, Stay first. The page's own Cancel and a save
  // close it at once. Only boxes the person typed in count, and only while one still holds words.
  let typed = false; let asking = false;
  const WORDS = 'textarea, input:not([type]), input[type="text"], input[type="email"], input[type="tel"], input[type="number"], input[type="url"]';
  const isWordBox = (t) => t && t.matches && t.matches(WORDS) && !t.matches('[role="combobox"], [list], [type="search"], [class*="find"], [class*="search"]');
  function dismiss() {
    if (!wrap || wrap.hidden || asking) return;
    const left = typed && [...wrap.querySelector('.bp-sheet').querySelectorAll(WORDS)].some((b) => isWordBox(b) && String(b.value || '').trim());
    if (!left || !(window.NiecUI && window.NiecUI.confirm)) { close(); return; }
    asking = true;
    window.NiecUI.confirm('What you typed in this window is not saved yet.', { title: 'Leave without saving?', confirmText: 'Leave without saving', cancelText: 'Stay', danger: true })
      .then((yes) => { asking = false; if (yes) close(); });
  }
  const isOpen = () => Boolean(wrap && !wrap.hidden);

  // ---- the list ----
  // `columns`: [{ key, label, cls }] after the name and the status; `what`: 'partners', 'agents' or 'universities' (the words used).
  // draw(items): each item { id, name, avatar (a node), sub, status, pill ('green', 'red', 'amber' ...), ended, cells: { key: text or
  // node }, actions: [nodes], open() (a row press), search (extra words to search) }.
  function create({ host, tools, columns, what = 'partners', none = 'Nothing yet.' }) {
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
    // The approved design (answer 55): the search sits in the row under the title (with the Partners switch); the status chips and the
    // count sit in the top bar of the list's own box, over the table, with Past partners closed at the bottom of the same box.
    const bar = el('div', 'bp-filter');
    bar.append(searchBox);
    if (tools) tools.prepend(bar);
    const top = el('div', 'bp-cardbar');
    top.append(chips, count);
    input.addEventListener('input', () => { S.q = input.value.trim().toLowerCase(); paint(); });
    let pastOpen = false;

    const words = (it) => [it.name, it.sub, it.search, ...Object.values(it.cells || {}).map((v) => (v instanceof Node ? v.textContent : v))].join(' ').toLowerCase();
    const matches = (it) => !S.q || S.q.split(/\s+/).every((w) => words(it).includes(w));

    function table(list) {
      const t = el('table', 'bp-table');
      const head = el('thead');
      const hr = el('tr');
      const heads = [['Name', 'bp-c-name'], ['Status', 'bp-c-status'], ...columns.map((c) => [c.label, `bp-c-${c.key} ${c.cls || ''}`]), ['', 'bp-c-actions']];
      // One <col> per column, so the working list and Past partners can be given the same widths (align, below).
      const cols = el('colgroup');
      heads.forEach(([, cls]) => cols.append(el('col', cls.split(' ')[0])));
      heads.forEach(([label, cls]) => { const th = el('th', cls.trim(), label); th.scope = 'col'; hr.append(th); });
      head.append(hr);
      t.append(cols);
      const body = el('tbody');
      list.forEach((it) => {
        const tr = el('tr', `bp-tr${it.ended ? ' is-ended' : ''}${it.glow ? ' is-saved' : ''}`);
        tr.dataset.id = it.id || '';
        const name = el('td', 'bp-c-name');
        const who = el('div', 'bp-row-who');
        if (it.avatar) who.append(it.avatar);
        const w = el('div', 'bp-row-words');
        const nameBtn = el(it.open ? 'button' : 'span', 'bp-row-name', it.name);
        if (it.open) { nameBtn.type = 'button'; nameBtn.addEventListener('click', (e) => { e.stopPropagation(); it.open(); }); }
        w.append(nameBtn);
        if (it.sub) w.append(el('span', 'bp-row-sub', it.sub));
        who.append(w);
        name.append(who);
        // The status after the name, as board R1 draws it (the owner, 6 Dec 2026: the board's columns with How to apply after Status).
        const st = el('td', 'bp-c-status');
        if (it.status) st.append(el('span', `bp-status ${it.pill || 'amber'}`, it.status));
        tr.append(name, st);
        columns.forEach((c) => {
          const td = el('td', `bp-c-${c.key} ${c.cls || ''}`.trim());
          const v = (it.cells || {})[c.key];
          if (v instanceof Node) td.append(v); else if (v) td.textContent = v; // nothing entered: the cell stays empty (no dash: the owner asked for none)
          tr.append(td);
        });
        const act = el('td', 'bp-c-actions');
        const box = el('div', 'bp-row-actions');
        (it.actions || []).forEach((a) => { if (a) { a.addEventListener('click', (e) => e.stopPropagation()); box.append(a); } });
        act.append(box);
        tr.append(act);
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
      // Each column's width in CSS pixels, the widest of the two tables, measured with the tables as wide as their content asks
      // ('auto': nothing wraps that need not, and no spare room is shared out yet) and as narrow as it allows ('min-content': each
      // line broken where it can be), so the two together ask for no more than they need.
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
      // The room: the narrower of the two boxes must hold every other column and still leave the name its NAME_MIN. When it does not,
      // the columns that can wrap (a contact, the agreement dates) give up room in proportion to what they can give, never below
      // their narrowest; when even that is not enough, the two tables keep their own widths.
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
        // A column hidden on a narrow window (fit(), or portal.css under 1100px) has its cells taken out of the table, so the cells
        // after it move one column to the left while its <col> stays: the widths go, in order, to the columns the shown cells fill
        // (the same columns are hidden in both tables), and the <col>s left over at the end are 0 wide.
        const shownAt = [...t.querySelectorAll('thead th')].map((th, i) => (th.getClientRects().length ? i : -1)).filter((i) => i >= 0);
        shownAt.forEach((i, j) => { if (j && cols[j]) cols[j].style.width = `${w[i]}px`; });
        for (let j = shownAt.length; j < cols.length; j += 1) cols[j].style.width = '0px'; // never a share of the room (fixed layout)
        t.classList.add('is-aligned');
      });
      // A last look: if a table still came out wider than its box (a cell that does not shrink), each keeps its own widths.
      if (shownTables.some((t) => t.parentElement && t.parentElement.scrollWidth > t.parentElement.clientWidth + 1)) {
        shownTables.forEach((t) => { t.classList.remove('is-aligned'); t.querySelectorAll('col').forEach((c) => { c.style.width = ''; }); });
      }
    }
    // A narrow window (1366 x 768 zoomed in, or the menu unfolded): when the list would be wider than its box, Agreement and Main
    // contact give way (the partner's panel still shows them), so the row's buttons are never cut off and nothing scrolls sideways.
    function fit() {
      const card = host.querySelector('.bp-card');
      if (!card) return;
      // Step by step: first Agreement and Main contact, then Campuses (City or country), then How to apply narrower.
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

  window.PartnersList = { create, open, close, isOpen, button, endedLine, stop, again, remove, adminButtons, viewBar, PILL, contactCell, studentsCell, countLine, loginCell, againButton, agreementText };
})();
