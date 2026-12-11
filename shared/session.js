// Login session helpers for both pages. Served as /session.js; loaded as window.NiecSession.
// When the login has run out (any request answered 401), the page goes to the login page and comes
// back here afterwards. logout() ends the login on this device.
(function (root) {
  const loginUrl = () => '/login?next=' + encodeURIComponent(location.pathname + location.search);
  let leaving = false;

  // A page with work that is not saved yet can ask to stay where it is when the login runs out (holdWhile), so
  // the work isn't thrown away by a redirect: it shows its own notice, and its saves go through once the person
  // logs in again in another tab (the login cookie is shared by all tabs of the site).
  let holdIf = null;
  let holdNotice = null;
  function holdWhile(isHolding, notice) { holdIf = isHolding; holdNotice = notice; }

  const realFetch = root.fetch.bind(root);

  // The first questions a page asks the server are asked here, the moment the page has arrived, and not after every script of the
  // page has been read and run (on an office computer that took 0.1 to 0.35 s, during which the server sat idle). The page's own
  // script then asks the same question in its own words, the same as before, and is handed the answer already on its way. Nothing
  // else changes: the same addresses, the same answers, read by the same code; a question the page never asks is never asked here.
  // Each page names its own (data-early on its session.js line). An answer is given once, as it came: a page that asks the same
  // question again later is asked anew, and one taken more than 20 seconds after it was asked is not used (the page asks the server).
  // Who is logged in (/api/me) and whether this is the made-up preview (/api/demo) are given to every part of the page that asks in
  // those 20 seconds: the menu and the page itself both ask.
  const EARLY_MS = 20000;
  const BIG_ANSWER = 30000; // characters
  const early = new Map(); // address -> { answer, at, shared }
  const givenInside = new Map(); // address -> the answer's text, as it came inside the page (for peekEarly)
  const givenAt = Date.now();
  (function askEarly() {
    const script = document.currentScript;
    const page = (script && script.dataset && script.dataset.early) || '';
    if (!page) return;
    const q = new URLSearchParams(location.search);
    const backup = q.get('backup') || '';
    // Version 1.5: most first answers came inside the page itself (student-details/early-answers.js): those need no trip at all.
    const inside = new Map();
    document.querySelectorAll('script[type="application/json"][data-early-url]').forEach((el) => { inside.set(el.getAttribute('data-early-url'), el.textContent); givenInside.set(el.getAttribute('data-early-url'), el.textContent); el.remove(); });
    // A large answer (a list the page builds row by row) is handed over once the page's frame is on the screen, as when it came over the
    // network: the menu and the page's frame show at once and the list follows, instead of a blank page until all of it is built.
    let painted = null;
    const afterPaint = () => painted || (painted = new Promise((resolve) => {
      if (document.visibilityState === 'hidden') { setTimeout(resolve, 0); return; } // a tab opened behind: no frame is drawn
      requestAnimationFrame(() => setTimeout(resolve, 0));
    }));
    const ask = (url, shared) => {
      const given = inside.get(url);
      const respond = () => new Response(given, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
      const answer = given == null ? realFetch(url, { cache: 'no-store' })
        : given.length >= BIG_ANSWER ? afterPaint().then(respond) : Promise.resolve(respond());
      answer.catch(() => { /* the page's own question meets the same fault and says so */ });
      early.set(url, { answer, at: Date.now(), shared: Boolean(shared) });
    };
    ask('/api/me', true);
    ask('/api/demo', true);
    ask('/api/tasks/unread');
    let others = true; // keep the page's other answers (below)
    const id = q.get('id') || '';
    if (page === 'today') { ask('/api/today'); ask('/api/tasks'); }
    else if (page === 'sheet') { if (!backup) ask('/api/data'); ask('/api/event-tags'); ask('/api/partner-choices'); }
    else if (page === 'followup') { ask('/api/followup'); ask('/api/tasks'); }
    else if (page === 'card') { if (id) { ask('/api/cards/' + encodeURIComponent(id)); ask('/api/card-lists'); } }
    else if (page === 'dashboard') {
      // The intake the Dashboard opens on, read from the address exactly as dashboard.js reads it.
      let sel = ''; try { sel = decodeURIComponent(location.hash.slice(1)).replace(/^tab=.*/, ''); } catch (e) { sel = ''; }
      const intake = '?intake=' + encodeURIComponent(sel);
      ask('/api/dashboard' + intake); ask('/api/insights' + intake);
      // Opened on an intake named in the address: the answers inside the page are for the usual intake, not this one.
      if (sel) { ask('/api/applicants' + intake); ask('/api/trends' + intake); others = false; }
    }
    else if (page === 'my-dashboard') ask('/api/my-dashboard');
    else if (page === 'bookings') ask('/api/bookings');
    else if (page === 'universities') {
      // Version 1.6: the list of the intake chosen, the one in the address, else (not for a student's card) the one chosen in this tab.
      // With neither, the page first asks "Which intake are you looking for?" and nothing is asked here.
      let code = q.get('intake') || '';
      if (!code && !q.get('for')) { try { code = sessionStorage.getItem('sr360Intake') || ''; } catch (e) { code = ''; } }
      if (!backup && /^\d{4}-\d{2}$/.test(code)) ask('/api/facts?intake=' + code);
      ask('/api/course-watch');
    }
    else if (page === 'university') { const u = q.get('u'); if (u && !backup) { ask('/api/facts/' + encodeURIComponent(u)); ask('/api/fact-courses?university=' + encodeURIComponent(u)); ask('/api/course-watch?university=' + encodeURIComponent(u)); } }
    // Any other answer that came inside the page (the Dashboard's partners and chart, for the intake its figures name) is kept for
    // the page's own question too.
    // What this account may open of the Partners lists is asked by the Partners switch and by Partner Universities' own page: given to
    // both, like who is logged in (it changes only when Admin changes the account).
    if (others) inside.forEach((text, url) => { if (!early.has(url)) ask(url, url === '/api/partner-access'); });
  })();
  // The answer asked for early, if this is the same question: a plain GET of the same address, within 20 seconds.
  function takeEarly(args) {
    if (!early.size) return null;
    const [url, opts] = args;
    if (typeof url !== 'string' || !early.has(url)) return null;
    if (opts && ((opts.method && String(opts.method).toUpperCase() !== 'GET') || opts.body != null || opts.signal)) return null;
    const e = early.get(url);
    const fresh = Date.now() - e.at <= EARLY_MS;
    if (!e.shared || !fresh) early.delete(url);
    if (!fresh) return null;
    return e.shared ? e.answer.then((r) => r.clone()) : e.answer;
  }

  // The answer asked for early (or given inside the page), read without being used up: the Partners switch counts the list of the page
  // it is on, and the page itself then takes that same answer (student-details/partners-switch.js). Null when there is none.
  function peekEarly(url) {
    const e = early.get(url);
    if (e && Date.now() - e.at <= EARLY_MS) return e.answer.then((r) => r.clone());
    const text = givenInside.get(url);
    if (text == null || Date.now() - givenAt > EARLY_MS) return null;
    return Promise.resolve(new Response(text, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
  }

  // A window open on the page (a <dialog>: Edit profile, Payment, Assign a task ...) may hold what the person has typed. When the login
  // ends while it is open (logged out in another tab, or run out), the page stays where it is: the window keeps what was typed, its save
  // says "Please log in again." and a notice says what to do (the rights and error review of 7 Dec 2026: before, the page went to the
  // login at once and the typed words were lost without a word). Once no window is open, the next refused question goes to the login.
  // Also words being written outside a window: a task's update box on Today or the card, Add a person's panel on Users (the error-states
  // review of 7 Dec 2026: Post with the login ended went to the login and the update was lost).
  const typing = (d) => [...d.querySelectorAll('textarea.tk-input, #addCard:not([hidden]) input, main textarea')].some((x) => String(x.value || '').trim());
  const windowOpen = () => { try { return Boolean(root.document && (root.document.querySelector('dialog[open]') || typing(root.document))); } catch (e) { return false; } };
  let windowNoticeShown = false;
  function windowNotice() {
    if (windowNoticeShown) return;
    windowNoticeShown = true;
    setTimeout(() => { windowNoticeShown = false; }, 15000);
    const words = 'Your login has ended (you logged out in another tab, or it ran out). What you typed is still in this window: log in again in another tab, then press Save again.';
    if (root.NiecUI && root.NiecUI.toast) root.NiecUI.toast(words, { type: 'error', duration: 15000 });
  }
  // The server could not be reached at all (no connection, the server restarting): the browser's own words ("Failed to fetch",
  // "Load failed", "NetworkError when attempting to fetch resource") said nothing to the person. A cancelled or timed-out question
  // keeps its own error, so the code that waits for those still knows them.
  const OFFLINE_WORDS = 'Could not reach Student Recruit 360 (no connection, or the server is restarting). Nothing was saved: wait a moment and try again.';
  root.fetch = async function (...args) {
    let res;
    try {
      res = await (takeEarly(args) || realFetch(...args));
    } catch (e) {
      if (e && (e.name === 'AbortError' || e.name === 'TimeoutError')) throw e;
      const err = new Error(OFFLINE_WORDS);
      err.offline = true;
      err.cause = e;
      throw err;
    }
    if (res.status === 401 && !leaving && res.headers && res.headers.get('x-login-closed') === 'agent') {
      // Round 5: the agency was stopped (Ended on Partners): nothing can be saved any more, so the login page says why at once.
      leaving = true;
      location.href = '/login?closed=agent';
    } else if (res.status === 401 && !leaving) {
      if (holdIf && holdIf()) {
        if (holdNotice) holdNotice();
      } else if (windowOpen()) {
        windowNotice();
      } else {
        leaving = true;
        location.href = loginUrl();
      }
    }
    return res;
  };

  async function logout() {
    leaving = true;
    try { sessionStorage.removeItem('sr360Me'); sessionStorage.removeItem('sr360Unread'); localStorage.removeItem('niecApple'); } catch (e) { /* nothing kept */ }
    try { await realFetch('/api/logout', { method: 'POST' }); } catch (e) { /* cookie is cleared below either way */ }
    location.href = '/login';
  }

  // The Excel library is big (about 1 MB), so it's only downloaded the first time someone exports.
  let excel = null;
  function loadExcel() {
    if (root.ExcelJS) return Promise.resolve(root.ExcelJS);
    if (!excel) {
      excel = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';
        // The browser refuses the file unless it is exactly this one (a changed copy on the CDN can't run here).
        s.integrity = 'sha512-dlPw+ytv/6JyepmelABrgeYgHI0O+frEwgfnPdXDTOIZz+eDgfW07QXG02/O8COfivBdGNINy+Vex+lYmJ5rxw==';
        s.crossOrigin = 'anonymous';
        s.referrerPolicy = 'no-referrer';
        s.onload = () => resolve(root.ExcelJS);
        s.onerror = () => { excel = null; reject(new Error('The Excel tool did not load. Check the internet connection and try again.')); };
        document.head.appendChild(s);
      });
    }
    return excel;
  }

  // The early questions no part of the page has taken (for the tests: each page asks only what it uses).
  const unusedEarly = () => [...early.entries()].filter(([, e]) => !e.shared).map(([url]) => url);

  // Security S6 (the owner, 5 Dec 2026): a page opened in a browser driven by a program (a script or an AI tool) says so to the
  // server; where the owner has switched the check on, that login is ended and the page goes to the login.
  if (root.navigator && root.navigator.webdriver === true && root.fetch) {
    root.fetch('/api/security/automation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.ended) root.location.href = '/login'; }).catch(() => {});
  }
  root.NiecSession = { logout, loadExcel, holdWhile, unusedEarly, peekEarly };
})(this);
