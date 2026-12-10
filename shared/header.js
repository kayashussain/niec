// The side menu every page shares: the Student Recruit 360 mark and the name of the consultancy using it, navigation between the pages, and the account
// menu with Log out. A page puts <header class="niec-header" data-page="..."></header> at the top (page
// is dashboard, sheet, b2b, bulk, incentive, users, activity or direct), loads header.css and this file (after
// session.js), and the header fills itself in.
//
// Navigation depends on the account: Admin sees every page (Users and Activity in the account menu), the Manager the Dashboard, All Students and
// Universities, and the teams All Students and Universities. Every team has Interview guidelines (the owner, 27 Nov 2026).
// Text size (the owner, 23 Nov 2026): every page is drawn at Medium for everyone; there is no Text size choice in the account menu any more.
// Only on laptop and desktop screens (theme.css); a phone keeps its own size.
(function () {
  // One size for everyone: Medium (the owner, 23 Nov 2026: the Text size choice is removed from the account menu).
  const size = 'medium';
  // A page shown inside another (the student card opened over All Students) is already drawn at the size of the page around it.
  let framed = false; try { framed = window.self !== window.top; } catch (e) { framed = true; }
  document.documentElement.setAttribute('data-size', framed ? 'framed' : size);
})();

// A quick sideways swipe on a touchpad must not take the person to the page before or after (the owner, 25 Nov 2026). The style sheet switches it off in Chrome and Edge;
// this covers the browsers that still honour it: a sideways wheel movement outside anything that scrolls sideways is stopped.
(function () {
  const sideways = (el) => { for (let n = el; n && n !== document.documentElement; n = n.parentElement) { const c = getComputedStyle(n); if (/(auto|scroll)/.test(c.overflowX) && n.scrollWidth > n.clientWidth + 1) return true; } return false; };
  window.addEventListener('wheel', (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey && !sideways(e.target)) e.preventDefault(); }, { passive: false });
})();

// The two style sheets this file adds itself (apple.css for every account, dark.css in Dark mode). A page names its other files in its
// HTML and the server adds their fingerprint (?v=...); these two are added from here, so scripts/build-dark.js writes theirs below.
// With it the browser keeps each sheet for a year and draws it from its own copy at once, instead of asking the server on every page
// (which showed the page in the plain look for a moment first). A changed sheet gets a new fingerprint and is fetched again.
(function () {
  const STYLE_VERSION = { apple: 'asqgoHN84q', dark: 'Sa4xE4ReIf' }; // written by scripts/build-dark.js
  const CHROME_VERSION = 'UZQ1hj_6G6'; // written by scripts/build-chrome.js
  window.Sr360StyleHref = { apple: '/apple.css?v=' + STYLE_VERSION.apple, dark: '/dark.css?v=' + STYLE_VERSION.dark, chrome: '/chrome.css?v=' + CHROME_VERSION };
})();

// Light and dark mode (the owner, 25 Nov 2026): a choice in the account menu, remembered in this browser, applied before the first draw.
(function () {
  // Light mode only (the owner, 5 Dec 2026): a Dark mode chosen before is forgotten.
  const t = 'light'; try { localStorage.removeItem('sr360Theme'); } catch (e) { /* nothing kept */ }
  // The dark look is its own style sheet (dark.css), added while Dark mode is chosen, written into the page while it is still being read so nothing flashes light first.
  const ensure = (v) => {
    const link = document.querySelector('link[data-dark]');
    if (v !== 'dark') { if (link) link.remove(); return; }
    if (link) return;
    if (document.readyState === 'loading' && document.currentScript) { document.write(`<link rel="stylesheet" href="${window.Sr360StyleHref.dark}" data-dark="1">`); return; }
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = window.Sr360StyleHref.dark; l.setAttribute('data-dark', '1'); document.head.append(l);
  };
  document.documentElement.setAttribute('data-theme', t);
  ensure(t);
  window.Sr360Theme = { get: () => document.documentElement.getAttribute('data-theme'), set(v) { document.documentElement.setAttribute('data-theme', v); ensure(v); try { localStorage.setItem('sr360Theme', v); } catch (e) { /* only this visit */ } } };
  // Paper is always printed in the light look on white, whatever look is on the screen (the full check of version 1.6, finding 6: a
  // card printed in Dark mode came out pale grey on white). Dark mode is set aside while the page is printed and comes back after; the
  // choice kept in this browser is not touched.
  const root = document.documentElement;
  window.addEventListener('beforeprint', () => { if (root.getAttribute('data-theme') === 'dark') { root.setAttribute('data-theme', 'light'); root.setAttribute('data-print-dark', '1'); } });
  window.addEventListener('afterprint', () => { if (root.hasAttribute('data-print-dark')) { root.removeAttribute('data-print-dark'); root.setAttribute('data-theme', 'dark'); } });
})();

// The Apple look (the owner, 24 Nov 2026; Mock Team the same day; Follow-up Team 25 Nov 2026, design F1): one stylesheet, apple.css,
// over the pages as they are. Every account now gets it (render() below calls on() for each kind), so it is added at once on every
// page, also the first one in a new browser, which used to draw in the plain look until the server named the account. What this
// browser remembers (the kind of account, one of KINDS below) picks the team touches (app-only, app-mock) and the office marks
// (app-admin, app-manager, app-follow, app-all), on which Admin's review rules and the rules for a person in more than one team hang
// in chrome.css; render() corrects them when the account is known.
// Since 4 Dec 2026 every account also gets the Chrome look over it (chrome.css, class app-chrome): the Mock Team, the Application
// Team and the branches from 3 Dec, Admin, the Manager and the Follow-up Team from 4 Dec (the owner, answers 22 and 23).
(function () {
  const link = () => document.querySelector('link[data-apple]');
  // A stylesheet written into the page while it is still being read reaches the page only when the browser reads on, and an answer
  // that has already come (who is logged in, asked as the page arrived) is handled before that: until then the link is not found, and
  // it was written a second time (the Apple look twice in dark mode on the first page after logging in). Written links are counted as
  // there until the page has been read. A link added later is put where every page has it, after the Apple look, so the first page
  // after logging in has its style sheets in the same order as every other page.
  const pending = new Set(); // 'apple', 'chrome': written, not read yet
  const has = (kind) => {
    const l = document.querySelector(`link[data-${kind}]`);
    if (l) { pending.delete(kind); return l; }
    return pending.has(kind) && document.readyState === 'loading' ? 'pending' : null;
  };
  const whenRead = (kind, then) => {
    const mo = new MutationObserver(() => { const l = document.querySelector(`link[data-${kind}]`); if (l) { mo.disconnect(); then(l); } });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', () => mo.disconnect(), { once: true });
  };
  const afterApple = (l) => {
    const a = has('apple');
    if (a === 'pending') { pending.add('chrome'); whenRead('apple', (al) => { al.after(l); pending.delete('chrome'); }); } else if (a) a.after(l); else document.head.append(l);
  };
  // The kinds of account this browser remembers, by name (the Application Team is remembered as '1'; a branch's 'today' as 'branch').
  // One list for both the remembering in on() and the reading at the end, so the two stay in step.
  const KINDS = ['mock', 'follow', 'branch', 'admin', 'manager', 'all'];
  window.NiecApple = {
    on(kind) {
      const mock = kind === 'mock';
      if (!has('apple')) {
        // While the page is still being read, the stylesheet is written into it, so the browser waits for it before the first picture: the menu and the page never draw at the old size and then jump to the new one (the owner, 24 Nov 2026).
        if (document.readyState === 'loading' && document.currentScript) { pending.add('apple'); document.write(`<link rel="stylesheet" href="${window.Sr360StyleHref.apple}" data-apple="1">`); }
        else { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = window.Sr360StyleHref.apple; l.setAttribute('data-apple', '1'); document.head.append(l); }
      }
      document.documentElement.classList.add('app-apple');
      // 🔴 CSS CHANGED (2026-11-26): a branch's Today has the same touches as the Application Team's and the Mock Team's | from: the plain look | to: kind 'today', for the branch on Today only
      document.documentElement.classList.toggle('app-only', !kind || mock || kind === 'today'); // the Application Team's touches in apple.css hang on this class; the Mock Team shares them (the owner, 25 Nov 2026: one look, one type scale), its own pages (Bookings, Interview guidelines) have their rules under app-mock
      document.documentElement.classList.toggle('app-mock', mock); // the Mock Team's own touches in apple.css hang on this class, so the Application Team is never changed by them
      // 🔴 CSS CHANGED (2026-12-03): the Mock Team's pages | from: the Apple look | to: the Chrome look (chrome.css, class app-chrome), only for the Mock Team
      // 🔴 CSS CHANGED (2026-12-03): the Application Team's pages | from: the Apple look | to: the same Chrome look as the Mock Team (one menu, one student card, one Universities page)
      // The Chrome look (the owner, 3 Dec 2026): the Mock Team's and the Application Team's pages in the look of Google Chrome's own pages.
      // chrome.css (built by scripts/build-chrome.js from every style file) holds every rule again under html.app-chrome.
      // 🔴 CSS CHANGED (2026-12-03): every branch's pages | from: the Apple look | to: the same Chrome look as the Mock Team and the Application Team (the owner approved the Branch view design)
      // 🔴 CSS CHANGED (2026-12-04): Admin's pages | from: the Apple look | to: the same Chrome look (the owner approved the Admin view design, answer 22)
      // 🔴 CSS CHANGED (2026-12-04): the Manager's and the Follow-up Team's pages, and a person in more than one team ('all') | from: the
      // Apple look | to: the same Chrome look (the owner, 4 Dec 2026, answer 23: one look for every team) | why: one look and one menu for everyone
      const branch = kind === 'branch' || kind === 'today'; // a branch: 'today' on its Today page (with the Application Team's touches), 'branch' everywhere else
      // Every kind of account is in the Chrome look (since 4 Dec 2026): no kind is the Application Team (render() calls on() for it),
      // 'mock' the Mock Team, 'branch' and 'today' a branch, 'admin' Admin, 'manager' the Manager, 'follow' the Follow-up Team, 'all' a
      // person in more than one team (and the first page in a new browser, before the server has named the account). So the sheet is
      // always added and never taken away here; only off() takes it away.
      if (!has('chrome')) {
        if (document.readyState === 'loading' && document.currentScript) { pending.add('chrome'); document.write(`<link rel="stylesheet" href="${window.Sr360StyleHref.chrome}" data-chrome="1">`); }
        else { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = window.Sr360StyleHref.chrome; l.setAttribute('data-chrome', '1'); afterApple(l); }
      }
      document.documentElement.classList.add('app-chrome');
      // The accounts with no team touches of their own (Admin, the Manager, the Follow-up Team, a person in more than one team) see the
      // Apple look's touches for html:not(.app-only); the Chrome rules that put those right hang on these classes (scripts/build-chrome.js).
      document.documentElement.classList.toggle('app-admin', kind === 'admin');
      document.documentElement.classList.toggle('app-manager', kind === 'manager');
      document.documentElement.classList.toggle('app-follow', kind === 'follow');
      document.documentElement.classList.toggle('app-all', kind === 'all');
      // Remembered, so the next page draws in the right look from its first picture, before the server has named the account.
      try { localStorage.setItem('niecApple', branch ? 'branch' : KINDS.includes(kind) ? kind : '1'); } catch (e) { /* only the first draw may flash */ }
    },
    off() {
      const l = link(); if (l) l.remove();
      const c = document.querySelector('link[data-chrome]'); if (c) c.remove();
      document.documentElement.classList.remove('app-apple', 'app-mock', 'app-only', 'app-chrome', 'app-admin', 'app-manager', 'app-follow', 'app-all');
      try { localStorage.removeItem('niecApple'); } catch (e) { /* nothing kept */ }
    },
  };
  let kept = null; try { kept = localStorage.getItem('niecApple'); } catch (e) { /* not remembered */ }
  if (kept === '1') window.NiecApple.on(); else window.NiecApple.on(KINDS.includes(kept) ? kept : 'all');
})();

// The icons of Student Recruit 360: one set of line drawings (24 by 24, drawn in the colour of the words around them, 1em big unless a
// style sets a size), used in place of text characters such as × or ▾, which every font draws differently. Any page script can use
// them: element.innerHTML = window.Sr360Icons.x. Each is hidden from screen readers; the button that holds one carries the label.
(function () {
  const svg = (d) => `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
  window.Sr360Icons = Object.freeze({
    today: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8"/>'),
    dashboard: svg('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'),
    sheet: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>'),
    direct: svg('<path d="M3 9l9-5 9 5-9 5-9-5z"/><path d="M7 11.5V16c0 1.4 2.2 3 5 3s5-1.6 5-3v-4.5"/>'),
    b2b: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
    partners: svg('<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M2.5 19c.4-3 2.6-5 5.5-5 1.6 0 3 .6 4 1.7 1-1.1 2.4-1.7 4-1.7 2.9 0 5.1 2 5.5 5"/>'),
    agents: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.5 3.2-5.5 6.5-5.5s6 2 6.5 5.5"/><path d="M16 5a3.5 3.5 0 0 1 0 7M18.5 15c1.8.8 3 2.4 3.3 5"/>'),
    bulk: svg('<path d="M4 5h16v11H8l-4 4V5z"/><path d="M8 9h8M8 12h5"/>'),
    bulkadd: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.5 3.2-5.5 6.5-5.5 1.4 0 2.6.3 3.6.9"/><path d="M18 13v6M15 16h6"/>'),
    users: svg('<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.6-3.8 3.4-6 7-6s6.4 2.2 7 6"/>'),
    activity: svg('<path d="M3 12h4l3-8 4 16 3-8h4"/>'),
    incentive: svg('<path d="M12 3v18M16.5 7.5C15.8 6.4 14.2 6 12.5 6 10.3 6 8.5 7 8.5 8.8c0 4 8 2 8 6.2 0 1.8-1.9 3-4.2 3-2 0-3.7-.6-4.5-1.8"/>'),
    events: svg('<path d="M4 14V8l12-4v14L4 14z"/><path d="M16 8a3 3 0 0 1 0 6M7 14v4a2 2 0 0 0 4 0v-3"/>'),
    // The student's portal (a graduation cap).
    portal: svg('<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c2 2 10 2 12 0v-5"/><path d="M22 9v6"/>'),
    // Bookings (a calendar) and Interview guidelines (a document), the Mock Team's own pages (the owner, 22 Nov 2026).
    bookings: svg('<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    guidelines: svg('<path d="M4.5 4.5h9a1.5 1.5 0 0 1 1.5 1.5v5.5a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3h-1A1.5 1.5 0 0 1 3 11.5V6a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M15 8.5h4.5A1.5 1.5 0 0 1 21 10v5.5a1.5 1.5 0 0 1-1.5 1.5h-1v3L15 17h-4a1.5 1.5 0 0 1-1.5-1.5V13"/><path d="M6.5 7.8h5M6.5 9.8h3.5"/>'), // two speech bubbles: an interview (the owner, 5 Dec 2026; it was a page)
    factfile: svg('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5z"/><path d="M4 19a2 2 0 0 1 2-2h13"/>'),
    // Small controls: open a list, more choices, close, undo and redo, back to the top.
    'chevron-down': svg('<path d="M6 9l6 6 6-6"/>'),
    'chevron-up': svg('<path d="M6 15l6-6 6 6"/>'),
    more: svg('<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>'),
    x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    undo: svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    redo: svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
    'arrow-up': svg('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  });
})();

(function () {
  const header = document.querySelector('.niec-header');
  if (!header) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  header.innerHTML = `
    <button type="button" class="niec-toggle" aria-label="Fold the menu" aria-expanded="true" title="Fold the menu"><span class="niec-fold-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path class="niec-fold-one" d="M15 6l-6 6 6 6"/><path class="niec-fold-two" d="M11 6l-6 6 6 6M19 6l-6 6 6 6"/></svg></span><span class="niec-fold-lbl">Fold the menu</span></button>
    <a class="niec-brand" href="/today" title="Home" id="niecHome" aria-label="Student Recruit 360 home">
      <span class="niec-sr" aria-hidden="true">SR</span><span class="niec-brand-name">Student Recruit 360</span>
    </a>
    <button type="button" class="niec-search" aria-label="Search a student or go to a page" title="Search a student or go to a page"><span class="niec-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4"/></svg></span><span class="niec-search-lbl">Search</span><kbd class="niec-kbd" aria-hidden="true">Ctrl K</kbd></button>
    <button type="button" class="niec-burger" aria-expanded="false" aria-controls="niecNav"><span class="niec-burger-ico" aria-hidden="true"></span><span class="niec-burger-lbl">Menu</span></button>
    <nav class="niec-nav" id="niecNav" aria-label="Pages"></nav>
    <div class="niec-account"></div>`;
  // "Skip to content": the first thing a keyboard reaches, so nobody has to tab through the whole menu on every page. It is hidden
  // until it has focus and moves focus to the page's main area (the first <main>, which every page with this menu has).
  if (!document.querySelector('.niec-skip')) {
    const skip = document.createElement('a');
    skip.className = 'niec-skip';
    // It points at the main area itself (#main), so a screen reader and the accessibility check know it for a skip link; a bare "#"
    // made the check count it as content outside every landmark (the tests on GitHub, 6 Dec 2026).
    const target = document.querySelector('main') || document.querySelector('#page');
    if (target && !target.id) target.id = 'sr360-main';
    skip.href = target ? '#' + target.id : '#';
    skip.textContent = 'Skip to content';
    skip.addEventListener('click', (e) => {
      e.preventDefault();
      const main = document.querySelector('main') || document.querySelector('#page');
      if (!main) return;
      if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
      main.focus({ preventScroll: true });
      main.scrollIntoView({ block: 'start' });
    });
    document.body.prepend(skip);
  }
  // The soft fade between pages: a second click while one page is still fading in skips the fade, which the browser reports as an
  // error although nothing is wrong. It is caught here so it is never shown as one.
  const quiet = (e) => { if (e.viewTransition) e.viewTransition.finished.catch(() => {}); if (e.viewTransition && e.viewTransition.ready) e.viewTransition.ready.catch(() => {}); if (e.viewTransition && e.viewTransition.updateCallbackDone) e.viewTransition.updateCallbackDone.catch(() => {}); };
  // The same harmless "Page already revealed" report can also come from the fade's other promise, so it is never left as an uncaught error.
  window.addEventListener('unhandledrejection', (e) => { const r = e.reason; if (r && r.name === 'InvalidStateError' && /already revealed|Transition was aborted/i.test(String(r.message))) e.preventDefault(); });
  window.addEventListener('pageswap', quiet);
  window.addEventListener('pagereveal', quiet);

  // Only the consultancy's logo at the top of the menu (the owner, 14 Nov 2026); "Student Recruit 360" shows only if there is no logo.
  // The menu's mark is the approved canvas's (the owner, 6 Dec 2026: "give me the logo that has been mentioned in the canvas"): a green
  // square with SR and the name beside it; folded, the square alone.


  // ---- Quick search (Ctrl+K, or the Search button): jump to a page or a student from anywhere, with the keyboard ----
  function palette(links) {
    const back = document.createElement('div');
    back.className = 'fly-pal-back';
    // Drawn as the approved canvas's board X2 (the owner, 6 Dec 2026): a magnifier and Esc in the search line, the results under a
    // heading (Pages, Students) with the menu's icon, and the keys in plain words at the bottom. What each key and click does is unchanged.
    back.innerHTML = '<div class="fly-pal" role="dialog" aria-label="Quick search"><label class="fly-pal-field">' + chromeSvg('<path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4"/>') + '<input class="fly-pal-input" type="search" placeholder="Search a student or go to a page" autocomplete="off" aria-label="Quick search"><kbd class="fly-pal-esc" aria-hidden="true">Esc</kbd></label><div class="fly-pal-list" role="listbox"></div><div class="fly-pal-foot"><span>↑ ↓ choose</span><span>Enter open</span><span>Esc close</span></div></div>';
    document.body.append(back);
    const input = back.querySelector('input');
    const list = back.querySelector('.fly-pal-list');
    let items = [];
    let at = 0;
    let timer;
    let asked = 0;
    // Closed without going anywhere (Escape, a click beside it), the keyboard goes back where it was (the deep review of 9 Dec 2026:
    // it was left on the page's body, so Tab started again from the top of the menu).
    const before = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    const close = (back2) => {
      clearTimeout(timer); asked += 1; // an answer still on its way draws nothing
      back.remove(); document.removeEventListener('keydown', onKey, true);
      if (back2 && before && before.isConnected) { try { before.focus({ preventScroll: true }); } catch (e) { /* not focusable now */ } }
    };
    const go = (it) => { if (!it) return; close(); if (it.card && window.CardDrawer) window.CardDrawer.open(it.card); else location.href = it.href; };
    const draw = () => {
      list.innerHTML = items.length ? items.map((it, i) => `${i === 0 || items[i - 1].kind !== it.kind ? `<div class="fly-pal-group" aria-hidden="true">${it.kind === 'Page' ? 'Pages' : 'Students'}</div>` : ''}<button type="button" class="fly-pal-item${i === at ? ' on' : ''}" role="option" data-i="${i}" aria-label="${esc(it.kind)}: ${esc(it.title)}"><span class="fly-pal-ico">${it.kind === 'Page' ? (CHROME_ICONS[it.key] || CHROME_ICONS.guidelines) : PAL_PERSON}</span><span class="fly-pal-main"><b>${esc(it.title)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span></button>`).join('') : '<div class="fly-pal-empty">Nothing found</div>';
      const on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
    };
    const run = async () => {
      const mine = ++asked;
      const q = input.value.trim().toLowerCase();
      const pages = links.filter(([, , label]) => !q || label.toLowerCase().includes(q)).map(([key, href, label]) => ({ kind: 'Page', key, title: label, href }));
      let people = [];
      if (q.length >= 2 && !studentLogin) {
        try { const r = await (await fetch('/api/students/search?wide=1&q=' + encodeURIComponent(q), { cache: 'no-store' })).json(); people = (r.students || []).slice(0, 8).map((s) => ({ kind: 'Student', title: s.name, sub: [s.stage, s.intake, s.university].filter(Boolean).join(' · '), card: s.id, href: (r.agent ? '/agent/student?id=' : '/student?id=') + encodeURIComponent(s.id) })); } catch (e) { /* only the pages are shown */ }
      }
      // Only the latest search is drawn (the deep review of 9 Dec 2026): "ra" answering after "ram" replaced its students, and Enter
      // then opened a student of the earlier search.
      if (mine !== asked) return;
      items = [...people, ...pages].slice(0, 12); at = 0; draw();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); at = Math.min(items.length - 1, at + 1); draw(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, at - 1); draw(); }
      else if (e.key === 'Enter') { e.preventDefault(); go(items[at]); }
    };
    document.addEventListener('keydown', onKey, true);
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(true); });
    list.addEventListener('click', (e) => { const b = e.target.closest('.fly-pal-item'); if (b) go(items[Number(b.dataset.i)]); });
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 140); });
    run(); input.focus();
  }
  let paletteLinks = [];
  // The Search button at the top of the menu (the approved menu design, 6 Dec 2026) opens the same quick search as Ctrl K (Cmd K on a Mac).
  const searchBtn = header.querySelector('.niec-search');
  if (/Mac|iPhone|iPad/.test(navigator.platform || '')) searchBtn.querySelector('.niec-kbd').textContent = '⌘K';
  searchBtn.addEventListener('click', () => { if (!document.querySelector('.fly-pal-back') && paletteLinks.length) palette(paletteLinks); });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!document.querySelector('.fly-pal-back') && paletteLinks.length) palette(paletteLinks); }
  });

  // The menu is open or folded as the person left it, and open when nothing is saved (the owner, 6 Dec 2026, evening: "don't
  // automatically fold the menu option every time ... if any team wants to fold the menu option, they can fold it", as the setting
  // was before; this replaces answer 49's "always folded"). Fold the menu / Unfold the menu saves the choice for every page.
  // 🔴 CSS CHANGED (2026-12-06, evening): the menu on every page | from: folded each time a page opens | to: open, or folded if the
  // person folded it
  let navSaved = null;
  try { navSaved = localStorage.getItem('niecNav'); } catch (e) { /* nothing kept: open */ }
  document.documentElement.setAttribute('data-nav', navSaved === 'closed' ? 'closed' : 'open');
  const ICONS = window.Sr360Icons;
  const LINKS = {
    admin: [['today', '/today', 'Today'], ['dashboard', '/dashboard', 'Dashboard'], ['sheet', '/students', 'All Students'], ['partners', '/partners', 'Partners'], ['events', '/events', 'Events and marketing'], ['factfile', '/universities', 'Universities']],
    // Version 1.6 (the owner, 4 Dec 2026, answer 35): the Manager has Admin's rights everywhere, so Admin's menu, in Admin's order.
    manager: [['today', '/today', 'Today'], ['dashboard', '/dashboard', 'Dashboard'], ['sheet', '/students', 'All Students'], ['partners', '/partners', 'Partners'], ['events', '/events', 'Events and marketing'], ['factfile', '/universities', 'Universities']],
    staff: [['today', '/today', 'Today'], ['dashboard', '/my-dashboard', 'Dashboard'], ['sheet', '/students', 'All Students'], ['factfile', '/universities', 'Universities']],
    followup: [['today', '/today', 'Today'], ['dashboard', '/my-dashboard', 'Dashboard'], ['sheet', '/students', 'All Students'], ['factfile', '/universities', 'Universities']],
    // A student's own login: nothing (version 1.1, the owner, 29 Nov 2026: no student access; such a login is refused anyway).
    student: [],
    branch: [['today', '/today', 'Today'], ['dashboard', '/my-dashboard', 'Dashboard'], ['sheet', '/students', 'All Students'], ['bulkadd', '/bulk-add', 'Add many students'], ['factfile', '/universities', 'Universities']],
    // Business Development (answer 76): the agents' students, its Dashboard of the agents and its own view of Partners.
    bd: [['today', '/today', 'Today'], ['dashboard', '/bd/dashboard', 'Dashboard'], ['sheet', '/students', 'All Students'], ['partners', '/bd/partners', 'Partners'], ['factfile', '/universities', 'Universities']],
    // An agent's own login (answer 76): its own pages; Commission and My team are the owner's (render below).
    agent: [['today', '/agent', 'Today'], ['dashboard', '/agent/dashboard', 'Dashboard'], ['sheet', '/agent/students', 'All Students'], ['bookings', '/agent/booking', 'Booking'], ['factfile', '/universities', 'Universities'], ['commission', '/agent/commission', 'Commission'], ['team', '/agent/team', 'My team']],
  };
  // The menu of an account: Admin and Manager have their own; a team gets the pages its work needs (a branch adds students, the Follow-up Team follows up).
  const kindOf = (me) => {
    if (me.role === 'student') return 'student';
    if (me.role === 'agent') return 'agent';
    const deps = me.departments || [];
    if (me.role === 'admin' || me.role === 'manager') return me.role; // the Manager has Admin's menu, teams or not (version 1.6)
    if (deps.length && deps.every((d) => d === 'bd')) return 'bd';
    if (deps.some((d) => !['application', 'mock', 'followup', 'bd'].includes(d))) return 'branch';
    return deps.includes('followup') ? 'followup' : 'staff';
  };

  // Admin's own pages (people, the record of what happened), under their own heading in the menu. The account menu holds
// Incentive (Admin only, behind its own password, moved there from the side menu, the owner, 17 Nov 2026), Connect my phone
// (WhatsApp chats open on the person's phone, the owner, 17 Nov 2026) and Log out; a person's own email, signature and WhatsApp
// number are set up under "Your email and signature" (version 1.1: the Follow-up section was removed, the owner, 29 Nov 2026).
// The same four items for every account (the owner, 3 Dec 2026: "the rule will be the constant for everyone", Admin, the Application
// Team, the Mock Team and the branches alike): Add email (its own page, /my-email), Add phone (the WhatsApp pairing, "Connect my
// phone" until 3 Dec 2026), Dark mode, Log out.
// A Manager with no team had no email item before; now everyone has it. Admin keeps Incentive above them.
  const MENU_LINKS = {
    admin: [['users', '/users', 'Users'], ['activity', '/activity', 'Activity']],
    manager: [['users', '/users', 'Users'], ['activity', '/activity', 'Activity']], // Admin's rights (version 1.6)
  };
  const ACCOUNT_LINKS = {
    admin: [['incentive', '/incentive/', 'Incentive']],
    manager: [], // no Incentive for the Manager (the owner, 8 Dec 2026, answer 65: Admin only, an exception to answer 35)
  };

  // The pages a person may open besides their own. Partners (the same rules as student-details/partner-access.js) is in Admin's and the
  // Manager's own menu only (answer 72, 10 Dec 2026); no team has it.
  function sharedLinks(me) {
    if (me.role === 'student' || me.role === 'agent') return { before: [], after: [] };
    // Interview guidelines, in place of Mock interviews (the owner, 26 Nov 2026), for every team to read (the owner, 27 Nov 2026).
    const after = [['guidelines', '/interview-guidelines', 'Interview guidelines']];
    // Mock interview guides were taken out of the portal (the owner, 28 Nov 2026).
    if (me.role === 'admin' || me.role === 'manager') return { before: [], after }; // Partners is in their own menu
    // Answer 72 (10 Dec 2026): Partners is for Admin and the Manager only; no other account has the entry, the Application Team included
    // (answer 71 had kept it for the people in the Application Team; partner-access.js).
    return { before: [], after };
  }

  let studentLogin = false; // a student's own login: no tasks, no student search
  let bound = false; // the menu's own buttons are wired once, however often the menu is drawn
  // Whether a person's own team is the Application Team (the same rule as the server's ownTeamApplication): chosen as their own team,
  // or the only team they are in. The owner, 21 Nov 2026: that team works from Today, All Students and Universities, without the
  // Dashboard, Partners and Mock interviews.
  const ownTeamApplication = (me) => {
    if (!me || me.role === 'admin' || me.role === 'manager') return false;
    const deps = me.departments || [];
    return me.taskTeam ? me.taskTeam === 'application' && deps.includes('application') : deps.length === 1 && deps[0] === 'application';
  };
  // The same for the Follow-up Team (the server's ownTeamFollowup): All Students (their follow-up list) and Universities only, with
  // no Today, Dashboard or Follow-up (the owner, 21 Nov 2026).
  const ownTeamFollowup = (me) => {
    if (!me || me.role === 'admin' || me.role === 'manager') return false;
    const deps = me.departments || [];
    return me.taskTeam ? me.taskTeam === 'followup' && deps.includes('followup') : deps.length === 1 && deps[0] === 'followup';
  };
  // The same for a branch (the server's ownTeamBranch): Today, Dashboard, All Students, Universities (the owner, 26 Nov 2026) and
  // Interview guidelines (27 Nov 2026) only.
  const ownTeamBranch = (me) => {
    if (!me || me.role === 'admin' || me.role === 'manager') return false;
    const deps = me.departments || [];
    const branch = (d) => !['application', 'mock', 'followup', 'bd'].includes(d); // Business Development is no branch (answer 76)
    return me.taskTeam ? branch(me.taskTeam) && deps.includes(me.taskTeam) : deps.length > 0 && deps.every(branch);
  };
  // The same for the Mock Team (the server's ownTeamMock): Today, Bookings, All Students, Universities and Interview guidelines, with no
  // Dashboard, Partners or Mock interviews (the owner, 22 Nov 2026).
  const ownTeamMock = (me) => {
    if (!me || me.role === 'admin' || me.role === 'manager') return false;
    const deps = me.departments || [];
    return me.taskTeam ? me.taskTeam === 'mock' && deps.includes('mock') : deps.length === 1 && deps[0] === 'mock';
  };
  // The menu icons of the Chrome look, drawn as on the approved Chrome design canvas (the owner, 3 Dec 2026: "in the design we have a different
  // icon"): a house for Today, a calendar for Bookings, two people for All Students, a cap for Universities, a page for Interview guidelines,
  // four squares for a Dashboard. One menu for every team in the Chrome look (the owner, 3 Dec 2026, Branch view design; 4 Dec 2026, every
  // team): the Mock Team, the Application Team, every branch, Admin, the Manager and the Follow-up Team show the same icons; only the team's
  // own pages differ (Bookings, Dashboard, Partners, Events and marketing). The icons follow the Chrome look itself (class app-chrome).
  const chromeSvg = (d) => `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
  // The icons of the approved menu canvas ("Simple card, every stage", boards "Menu · Admin" and "Menu · every team", the owner,
  // 6 Dec 2026), drawn as there: a house, four squares, two people, a ticked circle, a loudspeaker, a cap, a page, one person, a pulse.
  // Bookings is drawn on the canvas too (board "Menu · every team", the Mock Team's menu): a square calendar.
  const CHROME_ICONS = Object.freeze({
    today: chromeSvg('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
    bookings: chromeSvg('<path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5"/>'),
    sheet: chromeSvg('<path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3"/>'),
    factfile: chromeSvg('<path d="M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5"/>'),
    dashboard: chromeSvg('<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>'),
    guidelines: chromeSvg('<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7"/>'),
    partners: chromeSvg('<path d="M8 12l3 3 5-5M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0"/>'),
    events: chromeSvg('<path d="M3 10v4l11 5V5zM14 8a4 4 0 0 1 0 8"/>'),
    users: chromeSvg('<path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0"/>'),
    activity: chromeSvg('<path d="M3 12h4l3-8 4 16 3-8h4"/>'),
    // An agent's own pages (answer 76): Commission (a percent sign in a circle) and My team (a person with a plus).
    commission: chromeSvg('<path d="M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0M9 15l6-6M9.5 9.5h.01M14.5 14.5h.01"/>'),
    team: chromeSvg('<path d="M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM3 21a7 7 0 0 1 12-4.9M19 14v6M16 17h6"/>'),
  });
  const PAL_PERSON = chromeSvg('<path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0"/>'); // a student in the quick search
  function render(me) {
    const appOwn = ownTeamApplication(me);
    
    // All Students for the Application Team is a student list (the owner, 24 Nov 2026); the sheet is one switch away.
    const fuOwn = ownTeamFollowup(me);
    const mockOwn = ownTeamMock(me);
    // The look of each kind of account (NiecApple.on above): the Application Team, the Mock Team, the Follow-up Team, Admin, the Manager,
    // a branch, and anyone else ('all', a person in more than one team). Every kind is in the Chrome look; the kind picks the touches.
    const branchOwn = ownTeamBranch(me);
    if (window.NiecApple) { if (appOwn) window.NiecApple.on(); else if (mockOwn) window.NiecApple.on('mock'); else if (fuOwn) window.NiecApple.on('follow'); else if (me.role === 'admin') window.NiecApple.on('admin'); else if (me.role === 'manager') window.NiecApple.on('manager'); else window.NiecApple.on(branchOwn ? (location.pathname === '/today' ? 'today' : 'branch') : 'all'); }
    const own = fuOwn ? [['sheet', '/students', 'All Students'], ['factfile', '/universities', 'Universities']]
      // A branch (the owner, 26 Nov 2026): no Add many students and no Follow-up in its menu; Interview guidelines to read (27 Nov 2026).
      : branchOwn ? [...LINKS.branch.filter(([id]) => !['bulkadd', 'bulk'].includes(id)), ['guidelines', '/interview-guidelines', 'Interview guidelines']]
      : mockOwn ? [['today', '/today', 'Today'], ['bookings', '/bookings', 'Bookings'], ['sheet', '/students', 'All Students'], ['factfile', '/universities', 'Universities'], ['guidelines', '/interview-guidelines', 'Interview guidelines']]
        : (LINKS[kindOf(me)] || []).filter(([id]) => !(appOwn && id === 'dashboard') && !(me.role === 'agent' && ['commission', 'team'].includes(id) && me.agentOwner !== true));
    const shared0 = sharedLinks(me);
    const extra = mockOwn || branchOwn ? { before: [], after: [] } :appOwn ? { before: shared0.before.filter(([id]) => id !== 'partners'), after: shared0.after } : shared0;
    // Partners goes before Events and marketing where the menu has it, so the Manager's menu is in Admin's order (the owner, 3 Dec 2026),
    // else before Universities.
    const atEvents = own.findIndex(([id]) => id === 'events');
    const at = atEvents !== -1 ? atEvents : own.findIndex(([id]) => id === 'factfile');
    const links = at === -1 ? [...own, ...extra.before, ...extra.after] : [...own.slice(0, at), ...extra.before, ...own.slice(at), ...extra.after];
    paletteLinks = [...links, ...(MENU_LINKS[me.role] || []), ...(ACCOUNT_LINKS[me.role] || [])];
    // Add many students belongs to All Students in a menu that has no link of its own.
    const menuPage = ['direct', 'b2b', 'agents', 'apply-through'].includes(header.dataset.page) ? 'partners' : header.dataset.page;
    const page = links.some(([id]) => id === menuPage) || !['bulk', 'bulkadd'].includes(menuPage) ? menuPage : menuPage === 'bulkadd' ? 'sheet' : ''; // Your email and signature (/bulk) is in the account menu: no page of the side menu is chosen there
    const chromeOn = document.documentElement.classList.contains('app-chrome'); // set just above by NiecApple.on(): every account since 4 Dec 2026
    const navIcon = (id) => (chromeOn && CHROME_ICONS[id]) || ICONS[id] || '';
    header.querySelector('.niec-nav').innerHTML = links
      .map(([id, href, label]) => `<a href="${href}" title="${label}"${id === page ? ' aria-current="page"' : ''}><span class="niec-ico" aria-hidden="true">${navIcon(id)}</span><span class="niec-lbl">${label}</span></a>`).join('')
      // Admin's own pages are in the menu too, under their own heading (Users, Activity); Incentive is in the account menu.
      + ((MENU_LINKS[me.role] || []).length ? `<div class="niec-sep" role="presentation"><span>${me.role === 'admin' ? 'Admin only' : 'Admin and Manager'}</span></div>` + (MENU_LINKS[me.role] || []).map(([id, href, label]) => `<a href="${href}" title="${label}"${id === page ? ' aria-current="page"' : ''}><span class="niec-ico" aria-hidden="true">${navIcon(id)}</span><span class="niec-lbl">${label}</span></a>`).join('') : '')
      ;
    const burger = header.querySelector('.niec-burger');
    const toggle = header.querySelector('.niec-toggle');
    const nav = header.querySelector('.niec-nav');
    const firstTime = !bound;
    bound = true;
    if (firstTime) burger.addEventListener('click', () => { const open = !header.classList.contains('menu-open'); header.classList.toggle('menu-open', open); burger.setAttribute('aria-expanded', String(open)); });
    if (firstTime) document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && header.classList.contains('menu-open')) { header.classList.remove('menu-open'); burger.setAttribute('aria-expanded', 'false'); burger.focus(); } });
    const setNav = (closed) => { document.documentElement.setAttribute('data-nav', closed ? 'closed' : 'open'); toggle.setAttribute('aria-expanded', String(!closed)); toggle.title = closed ? 'Unfold the menu' : 'Fold the menu'; toggle.setAttribute('aria-label', toggle.title); };
    toggle.setAttribute('aria-expanded', String(document.documentElement.getAttribute('data-nav') !== 'closed'));
    toggle.title = document.documentElement.getAttribute('data-nav') === 'closed' ? 'Unfold the menu' : 'Fold the menu'; toggle.setAttribute('aria-label', toggle.title);
    if (firstTime) toggle.addEventListener('click', () => { const closed = document.documentElement.getAttribute('data-nav') !== 'closed'; setNav(closed); try { localStorage.setItem('niecNav', closed ? 'closed' : 'open'); } catch (e) { /* not kept: this page only */ } });
    // On a phone the menu may not fit: its right edge fades until it is scrolled to the end, as a hint to swipe.
    const edge = () => nav.classList.toggle('at-end', nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 2);
    if (firstTime) { nav.addEventListener('scroll', edge, { passive: true }); window.addEventListener('resize', edge); }
    // Both read sizes, so they wait until the browser has laid the menu out by itself (its resize observer answers then): read at
    // once, they made the browser lay out the whole page as it was (the menu is drawn before the page's own content), and then once
    // more for the content.
    const fit = () => {
      edge();
      // The current page is scrolled into view in a menu that doesn't fit.
      const here = nav.querySelector('[aria-current="page"]');
      if (here && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = Math.max(0, here.getBoundingClientRect().left - nav.getBoundingClientRect().left + nav.scrollLeft - (nav.clientWidth - here.offsetWidth) / 2);
    };
    if (window.ResizeObserver) { const once = new ResizeObserver(() => { once.disconnect(); fit(); }); once.observe(nav); } else requestAnimationFrame(fit);
    // The logo goes home: the dashboard for the Manager, All Students for everyone else.
    header.querySelector('#niecHome').setAttribute('href', fuOwn ? '/students' : me.role === 'agent' ? '/agent' : '/today');
    studentLogin = me.role === 'student';
    const initials = String(me.name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
    const account = header.querySelector('.niec-account');
    account.innerHTML = `
      <button type="button" class="niec-account-btn" aria-haspopup="menu" aria-expanded="false" aria-label="Account menu for ${esc(me.name)}">
        <span class="niec-avatar" aria-hidden="true">${esc(initials)}</span>
        <span class="niec-account-text"><span class="niec-account-name" title="${esc(me.name)}">${esc(me.name)}</span><span class="niec-account-role" title="${esc(me.roleLabel)}">${esc(me.roleLabel)}</span></span>
        <span class="niec-caret" aria-hidden="true">${ICONS['chevron-up']}</span>
      </button>
      <div class="niec-menu" role="menu" hidden>
        <div class="niec-menu-head"><b>${esc(me.name)}</b><span>${esc(me.username)} · ${esc(me.roleLabel)}</span></div>
        ${(ACCOUNT_LINKS[me.role] || []).map(([id, href, label]) => `<a href="${href}" role="menuitem" class="niec-${id}"${id === page ? ' aria-current="page"' : ''}>${esc(label)}${id === 'incentive' ? '<span class="niec-menu-note">Own password</span>' : ''}</a>`).join('')}
        ${me.role === 'agent' ? '<a href="/agent#signup-link" role="menuitem" class="niec-signup">Your student sign-up link</a>' : ''}
        ${me.role === 'student' || me.role === 'agent' ? '' : '<a href="/my-email" role="menuitem" class="niec-mymail">Add email</a>'}
        ${me.role === 'student' || me.role === 'agent' ? '' : '<button type="button" role="menuitem" class="niec-phone">Add phone</button>'}
        <button type="button" role="menuitem" class="niec-logout">Log out</button>
      </div>`;
    const btn = account.querySelector('.niec-account-btn');
    const menu = account.querySelector('.niec-menu');
    const setOpen = (open) => { menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); };
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      // From the folded strip the whole menu opens first, then the account's own menu (the owner, 25 Nov 2026).
      if (document.documentElement.getAttribute('data-nav') === 'closed') { setNav(false); setTimeout(() => setOpen(true), 260); return; }
      setOpen(menu.hidden);
    });
    // Added once: they act on the account menu as drawn now (it is drawn again when the account's details change).
    header.accountMenu = { account, menu, btn, setOpen };
    if (firstTime) {
      document.addEventListener('click', (e) => { const m = header.accountMenu; if (m && !m.account.contains(e.target)) m.setOpen(false); });
      document.addEventListener('keydown', (e) => { const m = header.accountMenu; if (m && e.key === 'Escape' && !m.menu.hidden) { m.setOpen(false); m.btn.focus(); } });
    }
    account.querySelector('.niec-logout').addEventListener('click', () => window.NiecSession.logout());
    // WhatsApp chats on the person's own phone (see student-details/phone-link.js).
    if (account.querySelector('.niec-phone')) account.querySelector('.niec-phone').addEventListener('click', () => { setOpen(false); if (window.PhoneLink) window.PhoneLink.dialog(); });
  }

  // Every page: what a phone needs to keep Student Recruit 360 on its Home Screen (an iPhone gets notifications only from there), and the WhatsApp
  // link to the person's phone (phone-link.js).
  (function phoneReady() {
    const add = (tag, attrs) => { const e = document.createElement(tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); document.head.append(e); };
    if (!document.querySelector('link[rel="manifest"]')) {
      add('link', { rel: 'manifest', href: '/manifest.webmanifest' });
      add('link', { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' });
      add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
      add('meta', { name: 'apple-mobile-web-app-title', content: 'Student Recruit 360' });
    }
    // A page names both in its HTML (with their fingerprint, so the browser keeps them and never asks again); these are for a page that does not.
    if (!window.PhoneLink && !document.querySelector('script[src*="phone-link.js"]')) add('script', { src: '/phone-link.js', defer: '' });
    // The motion kit (motion.js, DESIGN.md): every page moves the same way.
    if (!window.Motion && !document.querySelector('script[src*="motion.js"]')) add('script', { src: '/motion.js', defer: '' });
  })();

  // The menu is drawn at once from what this browser tab remembers from the last page (who is logged in), so moving from page
  // to page never shows an empty menu; the server's answer then confirms it and redraws only if something changed. The memory is
  // per tab (sessionStorage), holds only the name, username and access, and is wiped at the login page and at Log out.
  const MEMORY = 'sr360Me';
  let shown = '';
  try {
    const kept = sessionStorage.getItem(MEMORY);
    if (kept) {
      const me = JSON.parse(kept);
      render(me); shown = kept;
      // All Students shows its team buttons by the role, so they are right in the first picture instead of appearing a moment later.
      if (me.role && !document.body.dataset.role) document.body.dataset.role = me.role;
    }
  } catch (e) { /* drawn when the server answers */ }
  // A preview made of made-up students says so on every page, so it is never mistaken for the real data.
  const demoBar = () => {
    if (document.querySelector('.niec-demo')) return;
    const bar = document.createElement('div');
    bar.className = 'niec-demo';
    bar.setAttribute('role', 'status');
    bar.textContent = 'DEMO: these students, intakes and numbers are made up. They are not your real data.';
    document.body.prepend(bar);
  };
  try { if (sessionStorage.getItem('sr360Demo') === '1') demoBar(); } catch (e) { /* checked below */ }
  fetch('/api/demo', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
    try { sessionStorage.setItem('sr360Demo', d && d.demo ? '1' : '0'); } catch (e) { /* not kept */ }
    if (d && d.demo) demoBar();
  }).catch(() => { /* no banner */ });
  // A red badge on Today in the menu when something is new on the person's tasks (a comment, a task just given to them), so nobody
  // misses that the team, or whoever gave a task, wrote back (the owner, 14 Nov 2026). Checked on every page, every minute, and at
  // once when the person reads a task (the comments send "sr360-tasks-read").
  let unread = 0;
  try { unread = Number(sessionStorage.getItem('sr360Unread')) || 0; } catch (e) { /* asked below */ }
  const showUnread = () => {
    // An agent's Today is /agent (answer 80.3: the agent's bell counts what changed on its students, agent-news.js).
    const link = header.querySelector('.niec-nav a[href="/today"]') || header.querySelector('.niec-nav a[href="/agent"]');
    if (!link) return;
    let b = link.querySelector('.niec-badge');
    if (!unread) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('span'); b.className = 'niec-badge'; link.append(b); }
    b.textContent = unread > 99 ? '99+' : String(unread);
    b.setAttribute('aria-label', `${unread} new on your tasks`);
    link.title = `Today: ${unread} new on your tasks`;
  };
  // An agent's count is worked out on its own pages (agent-news.js keeps, in this browser, what the person has seen) and told here.
  const agentLogin = () => { try { return JSON.parse(sessionStorage.getItem('sr360Me') || '{}').role === 'agent'; } catch (e) { return false; } };
  window.addEventListener('sr360-agent-news', (e) => { unread = Number(e.detail && e.detail.count) || 0; showUnread(); });
  const askUnread = () => (studentLogin || agentLogin() ? Promise.resolve() : fetch('/api/tasks/unread', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (!d) return;
    const was = unread;
    unread = Number(d.count) || 0;
    try { sessionStorage.setItem('sr360Unread', String(unread)); } catch (e) { /* asked again next page */ }
    showUnread();
    if (unread > was) {
      const b = header.querySelector('.niec-badge');
      // The badge pops: a new badge simply gets the class; one that popped before plays its pop again (without laying the page out).
      if (b && !b.classList.contains('pop')) b.classList.add('pop');
      else if (b) (b.getAnimations ? b.getAnimations() : []).forEach((a) => { a.cancel(); a.play(); });
    }
  }).catch(() => { /* asked again in a minute */ }));
  showUnread();
  askUnread(); // asked at once, beside "who is logged in" below, not after it: the badge does not wait for the menu's answer
  window.addEventListener('sr360-tasks-read', () => setTimeout(askUnread, 300));
  setInterval(() => { if (!document.hidden) askUnread(); }, 60000);
  fetch('/api/me', { cache: 'no-store' })
    .then((res) => (res.ok ? res.json() : null))
    .then((me) => {
      if (!me) return;
      // The own team is kept too (the owner, 21 Nov 2026): the menu of someone whose own team is the Application Team depends on it.
      const fresh = JSON.stringify({ name: me.name, username: me.username, role: me.role, roleLabel: me.roleLabel, departments: me.departments || [], taskTeam: me.taskTeam || '', ...(me.role === 'agent' ? { agentOwner: me.agentOwner === true } : {}) });
      try { sessionStorage.setItem(MEMORY, fresh); } catch (e) { /* not kept */ }
      if (fresh !== shown) { render(JSON.parse(fresh)); showUnread(); }
    })
    .catch(() => { /* the session helper sends a logged-out page to the login page */ });
})();
