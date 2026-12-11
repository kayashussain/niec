// "Which intake are you looking for?" (version 1.6, the owner, 4 Dec 2026, answer 26). Universities (the list, a university's page and
// the course search) first asks for the intake, then shows that intake only: its courses, its deadlines, open or closed for it.
//
//   one large tile per season the system reads (intake-window.js readParts): "January 2027", "April/May 2027", "September 2027",
//   each with how many universities have courses for it and whether it is closed everywhere (one request, /api/facts/intakes)
//   the season the automatic window gives (answer 10) is pre-highlighted and has the keyboard; the person confirms it with one press,
//   or presses another; from a student's card the student's own intake (their sheet's name) is pre-highlighted instead
//
// The choice stays while the browser tab is open (sessionStorage) and is in the address (?intake=2027-01), so a shared link opens the
// same intake and does not ask again. The page top says "Intake: January 2027" with "Change intake". Nothing is stored on the server.
//
//   window.IntakeChoice.current()                  the intake of the address, else the one chosen in this tab, else ''
//   window.IntakeChoice.remember(code)             keeps it for this tab and writes it into the address
//   window.IntakeChoice.ask(host, { highlight, student }) -> Promise(code)   draws the question in `host` until a tile is pressed
//   window.IntakeChoice.bar(season, onChange)      "Intake: January 2027 · Change intake"
//   window.IntakeChoice.href(url, code)            a link to another Universities page with the intake in it
(function () {
  const W = window.IntakeWindow;
  const KEY = 'sr360Intake';
  const valid = (code) => (W.byCode(code) ? code : '');
  const fromUrl = () => valid(new URLSearchParams(location.search).get('intake'));
  const kept = () => { try { return valid(sessionStorage.getItem(KEY)); } catch (e) { return ''; } };
  const current = () => fromUrl() || kept();
  function remember(code) {
    if (!valid(code)) return;
    try { sessionStorage.setItem(KEY, code); } catch (e) { /* kept in the address only */ }
    try {
      const u = new URL(location.href);
      if (u.searchParams.get('intake') !== code) { u.searchParams.set('intake', code); history.replaceState(history.state, '', u.pathname + u.search + u.hash); }
    } catch (e) { /* the address stays */ }
  }
  const href = (url, code) => (code ? url + (url.includes('?') ? '&' : '?') + 'intake=' + encodeURIComponent(code) : url);

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  const CAL = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>';
  const icon = () => { const s = el('span', 'ic-ico'); s.innerHTML = CAL; return s; }; // a fixed drawing written here, never data

  // The counts of the tiles, asked once per page.
  let countsP = null;
  const counts = () => {
    if (!countsP) countsP = fetch('/api/facts/intakes', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    return countsP;
  };

  // The question, drawn in `host` (the page's own place, not a window over it). Resolves with the code of the tile pressed.
  function ask(host, { highlight = '', student = null } = {}) {
    return new Promise((resolve) => {
      const seasons = W.choices();
      // The student's own intake is marked "Their intake" only when it is one of the tiles; an intake that has passed is named in
      // the help line and the next intake is suggested (the full check of version 1.6, finding 14).
      const own = student && student.sheet ? W.fromSheet(student.sheet) : '';
      const theirs = own && seasons.some((s) => s.code === own) ? own : '';
      const pick = (valid(highlight) && seasons.some((s) => s.code === valid(highlight)) ? valid(highlight) : '') || theirs || W.suggested();
      const auto = W.suggested();
      const box = el('section', 'ic-ask');
      box.setAttribute('aria-labelledby', 'icAskTitle');
      const title = el('h2', 'ic-title', 'Which intake are you looking for?');
      title.id = 'icAskTitle';
      // Fewer words (the owner, 5 Dec 2026): the student's name only, when Universities was opened for one.
      box.append(title);
      // The line under the question, for everyone (board U1); from a student's card the student's line follows it.
      box.append(el('p', 'ic-help', 'Universities then shows that intake only: its courses, its deadlines, open or closed.'));
      if (student) box.append(el('p', 'ic-help ic-for', !theirs && student.sheet ? `For ${student.name}: their intake (${student.sheet}) has passed: the next intake is suggested.` : `For ${student.name}${student.sheet ? ` (${student.sheet})` : ''}`));
      const tiles = el('div', 'ic-tiles');
      tiles.setAttribute('role', 'group');
      tiles.setAttribute('aria-label', 'Intakes');
      const byCode = new Map();
      // The tile's name holds every word drawn on it, in order ("Suggested now. January 2027. Courses starting ..."), so a
      // voice user who reads the tile aloud reaches it (round 10, axe label-content-name-mismatch).
      const tileName = (b) => [...b.querySelectorAll('.ic-tag, .ic-tile-name, .ic-tile-range, .ic-tile-note')].map((e) => e.textContent.trim()).filter(Boolean).join('. ');
      seasons.forEach((s) => {
        const b = el('button', 'ic-tile' + (s.code === pick ? ' is-pick' : ''));
        b.type = 'button';
        b.dataset.code = s.code;
        const top = el('span', 'ic-tile-top');
        top.append(icon());
        // A space between the words (the tile and its top are flex boxes, so nothing on screen moves), so the words read apart.
        if (s.code === auto) top.append(' ', el('span', 'ic-tag', 'Suggested now'));
        if (student && theirs && s.code === theirs) top.append(' ', el('span', 'ic-tag is-student', 'Their intake'));
        const note = el('span', 'ic-tile-note', ' ');
        b.append(top, ' ', el('span', 'ic-tile-name', s.title), ' ', el('span', 'ic-tile-range', s.range), ' ', note);
        b.setAttribute('aria-label', tileName(b));
        b.addEventListener('click', () => { remember(s.code); resolve(s.code); });
        byCode.set(s.code, note);
        tiles.append(b);
      });
      box.append(tiles);
      // The foot note of board U1: how the choice is kept.
      const foot = el('p', 'ic-foot', 'The choice stays until you change it with ');
      foot.append(el('b', '', 'Change intake'), ' at the top of the page.');
      box.append(foot);
      host.replaceChildren(box);
      host.hidden = false;
      // Answer 82.5 (the owner, 10 Dec 2026): the chosen tile has the keyboard when the page opens, but draws its focus ring only once it
      // is reached with the keyboard (:focus-visible). Chrome counts this first focus as one from the keyboard, so the tile is marked
      // `data-quiet` (no ring, universities-green.css) until a key is pressed on it or it loses the focus.
      const first = tiles.querySelector('.ic-tile.is-pick');
      if (first) {
        first.dataset.quiet = '1';
        const loud = () => { delete first.dataset.quiet; first.removeEventListener('keydown', loud); first.removeEventListener('blur', loud); };
        first.addEventListener('keydown', loud);
        first.addEventListener('blur', loud);
        first.focus({ preventScroll: true, focusVisible: false });
      }
      // How many universities have courses for each intake, and whether it is closed everywhere (filled in when the answer comes).
      counts().then((r) => {
        ((r && r.intakes) || []).forEach((x) => {
          const note = byCode.get(x.code);
          if (!note) return;
          note.classList.toggle('is-closed', x.closedEverywhere);
          note.classList.toggle('is-none', !x.universities);
          const more = x.named ? ` · ${x.named} more take${x.named === 1 ? 's' : ''} students (no course list)` : '';
          note.textContent = (!x.universities ? 'No courses listed yet'
            : x.closedEverywhere ? 'Closed everywhere'
              : `${x.universities} ${x.universities === 1 ? 'university' : 'universities'} with courses${x.open < x.universities ? `, ${x.open} still open` : ', all open'}`) + more;
          const tile = note.closest('.ic-tile');
          if (tile) tile.setAttribute('aria-label', tileName(tile));
        });
      });
    });
  }

  // The line at the top of the page: the intake shown, and Change intake.
  function bar(season, onChange) {
    const b = el('div', 'ic-bar no-print');
    b.append(icon());
    const words = el('span', 'ic-bar-words');
    words.append('Intake: ', el('b', '', season.title));
    b.append(words);
    const change = el('button', 'ic-change', 'Change intake');
    change.type = 'button';
    change.addEventListener('click', onChange);
    b.append(change);
    return b;
  }

  window.IntakeChoice = { current, remember, ask, bar, href, season: (code) => W.byCode(code) };
})();
