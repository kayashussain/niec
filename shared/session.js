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
  const early = new Map(); // address -> { answer, at, shared }
  (function askEarly() {
    const script = document.currentScript;
    const page = (script && script.dataset && script.dataset.early) || '';
    if (!page) return;
    const q = new URLSearchParams(location.search);
    const backup = q.get('backup') || '';
    const ask = (url, shared) => {
      const answer = realFetch(url, { cache: 'no-store' });
      answer.catch(() => { /* the page's own question meets the same fault and says so */ });
      early.set(url, { answer, at: Date.now(), shared: Boolean(shared) });
    };
    ask('/api/me', true);
    ask('/api/demo', true);
    ask('/api/tasks/unread');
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
      if (sel) { ask('/api/applicants' + intake); ask('/api/trends' + intake); }
    }
    else if (page === 'my-dashboard') ask('/api/my-dashboard');
    else if (page === 'bookings') ask('/api/bookings');
    else if (page === 'universities') { if (!backup) ask('/api/facts'); ask('/api/course-watch'); }
    else if (page === 'university') { const u = q.get('u'); if (u && !backup) ask('/api/facts/' + encodeURIComponent(u)); }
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

  root.fetch = async function (...args) {
    const res = await (takeEarly(args) || realFetch(...args));
    if (res.status === 401 && !leaving) {
      if (holdIf && holdIf()) {
        if (holdNotice) holdNotice();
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
        s.onerror = () => { excel = null; reject(new Error('Excel library failed to load')); };
        document.head.appendChild(s);
      });
    }
    return excel;
  }

  // The early questions no part of the page has taken (for the tests: each page asks only what it uses).
  const unusedEarly = () => [...early.entries()].filter(([, e]) => !e.shared).map(([url]) => url);

  root.NiecSession = { logout, loadExcel, holdWhile, unusedEarly };
})(this);
