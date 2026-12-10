// Opens a student's card over the page the person is on (the sheet, Universities ...), so they can look
// at the student and carry on where they were. window.CardDrawer.open(rowId, { onClose }). Escape or the Close button shuts it;
// onClose (optional) runs then, so a page can show what was changed on the card (a new note, a new stage).
// There is no Previous / Next bar under the card: the card is closed with Close and another student is
// opened from the list. Pages may still pass `list` and `names`; they are not used.
(function (root) {
  let current = null;
  function close() {
    if (!current) return;
    // The sheet slides out (Motion, motion.js) before it is removed; at once for a reader who asked for less motion and for tests.
    { const b = current.back; const dr = current.drawer; const kit = window.Motion;
      if (kit && kit.sheetOut && !kit.reduced()) { dr.style.pointerEvents = 'none'; b.style.pointerEvents = 'none'; kit.sheetOut(dr, b).then(() => { b.remove(); dr.remove(); }, () => { b.remove(); dr.remove(); }); }
      else { b.remove(); dr.remove(); } }
    if (current.before && document.contains(current.before)) { try { current.before.focus({ preventScroll: true }); } catch (e) { /* the cell is gone: nothing to go back to */ } }
    document.removeEventListener('keydown', current.onKey);
    window.removeEventListener('message', current.onMessage);
    const after = current.onClose;
    const { before, refocus } = current;
    current = null;
    if (typeof after === 'function') after();
    // The deep review of 9 Dec 2026: the place the card was opened from was often drawn again while the card was open (All Students
    // takes a save made on the card or at another desk; Today reads its tasks again on closing), so the keyboard was left on the page's
    // body, and Tab started again from the top of the menu. It goes back to the same place as it is drawn now: the page's own answer
    // (`refocus`, All Students' cell), else the same link, else the row of the same task; tried for a moment while the page redraws.
    if (!before) return;
    const href = before.getAttribute && before.getAttribute('href');
    const taskRow = before.closest && before.closest('[data-task-id]');
    const taskId = taskRow ? taskRow.dataset.taskId : '';
    const lost = () => { const a = document.activeElement; return !a || a === document.body || !a.isConnected; };
    const shown = (x) => x && x.isConnected && x.offsetParent !== null;
    const again = (tries) => {
      if (current || (!lost() && document.activeElement !== before)) return; // the person has gone somewhere since, or opened another card
      const next = () => { if (tries > 0) setTimeout(() => again(tries - 1), 100); };
      if (!lost()) { next(); return; } // still on the place it was opened from: watched a moment longer, as the page may draw it again
      let to = before.isConnected ? before : null;
      if (!shown(to) && typeof refocus === 'function') { try { to = refocus(); } catch (e) { to = null; } }
      if (!shown(to) && href) to = [...document.querySelectorAll('a[href]')].find((a) => a.getAttribute('href') === href && shown(a)) || null;
      if (!shown(to) && taskId) { const row = [...document.querySelectorAll('[data-task-id]')].find((x) => x.dataset.taskId === taskId); to = row ? row.querySelector('[tabindex], button, a[href]') : null; }
      if (shown(to)) { try { to.focus({ preventScroll: true }); } catch (e) { /* not focusable */ } }
      next();
    };
    setTimeout(() => again(30), 0);
  }
  function open(id, { onClose, refocus } = {}) {
    close();
    const back = document.createElement('div');
    back.className = 'p-drawer-back';
    const drawer = document.createElement('aside');
    drawer.className = 'p-drawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-label', 'Student card');
    const frame = document.createElement('iframe');
    frame.title = 'Student card';
    drawer.append(frame);
    frame.src = '/student?embed=1&id=' + encodeURIComponent(id);
    // A form open on the card (Edit profile, a detail being typed): leaving the card by any way (Escape, its Close button, a click
    // beside the window) asks first, so typed words are never lost without a word.
    const busy = () => { try { const w = frame.contentWindow; return Boolean(w && w.sr360CardBusy && w.sr360CardBusy()); } catch (e) { return false; } };
    let asking = false;
    const leave = async () => {
      if (asking) return;
      asking = true;
      try {
        if (busy() && !(await root.NiecUI.confirm('You have changes on this card that are not saved.', { title: 'Leave without saving?', confirmText: 'Leave without saving', cancelText: 'Stay', danger: true }))) return;
      } finally { asking = false; }
      if (current && current.drawer === drawer) close(); // still this card (not one opened meanwhile)
    };
    const onKey = (e) => { if (e.key === 'Escape' && !(root.NiecUI && root.NiecUI.isOpen())) leave(); };
    const onMessage = (e) => {
      if (e.origin !== location.origin || !e.data) return;
      if (e.data.niecCard === 'close') leave();
    };
    back.addEventListener('mousedown', () => leave());
    document.addEventListener('keydown', onKey);
    window.addEventListener('message', onMessage);
    // The keyboard goes with the card: whatever was being typed in on the page underneath (a cell of the sheet, after a
    // double-click on the name) lets go, so nothing typed now lands in a cell hidden behind the card. Closing gives it back.
    const before = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    document.body.append(back, drawer);
    { const kit = window.Motion; if (kit && kit.sheetIn && !kit.reduced()) kit.sheetIn(drawer, back); } // slides in from the right (motion.js)
    if (before && before.blur) before.blur();
    // An iframe takes the focus as it is; tabindex -1 (until the agent round 4) also took the card out of the Tab order (axe:
    // frame-focusable-content), so a keyboard that left the card could not come back to it.
    frame.focus({ preventScroll: true });
    // The card takes a few seconds to arrive in the panel on the live server (2.5 to 4.3 s measured, 8 Dec 2026). Until it has, the
    // keyboard is in the frame's empty first page, where nothing heard Escape, so the panel stayed open. That empty page hears it now
    // (it is replaced by the card's own page, whose Escape closes the panel as before).
    try { const blank = frame.contentDocument; if (blank) blank.addEventListener('keydown', onKey); } catch (e) { /* the card's page is already there */ }
    current = { back, drawer, frame, onKey, onMessage, before, onClose, refocus };
  }

  // Printing while a card is open in the side panel (the full check of version 1.6, finding 2): the panel is a window of one screen's
  // height over the page, so the browser printed that one screen of the card and the page under it, and the fees below were lost.
  // Now the page prints the whole card, as printing the card page itself does: just before printing, the card (as it is drawn in the
  // panel, the tab that is open) is put in the page in place of everything else, with the card page's own style sheets in their order,
  // and just after printing the page is put back exactly as it was. Nothing is saved or sent; the card in the panel is not touched.
  const sheetKey = (s) => { const n = s.ownerNode; if (n && n.tagName === 'LINK' && n.href) { try { return new URL(n.href).pathname; } catch (e) { return n.href; } } return ''; };
  const usable = (s) => !s.disabled && !(s.ownerNode && s.ownerNode.hasAttribute && s.ownerNode.hasAttribute('data-dark'));
  const sheetText = (s) => {
    let text = '';
    try { text = Array.from(s.cssRules, (r) => r.cssText).join('\n'); } catch (e) { return ''; }
    const media = s.media && s.media.mediaText;
    return media && media !== 'all' ? `@media ${media} {\n${text}\n}` : text;
  };
  let printed = null;
  function putBack() {
    if (!printed) return;
    const p = printed;
    printed = null;
    p.copy.remove();
    p.added.forEach((n) => n.remove());
    p.off.forEach((s) => { s.disabled = false; });
    document.documentElement.className = p.htmlClass;
    document.body.className = p.bodyClass;
    if (p.bodyStyle === null) document.body.removeAttribute('style'); else document.body.setAttribute('style', p.bodyStyle);
  }
  function beforePrint() {
    putBack();
    if (!current) return;
    let doc = null;
    try { doc = current.frame.contentDocument; } catch (e) { return; }
    const main = doc && doc.body && doc.querySelector('main');
    if (!main) return;
    const theirs = [...doc.styleSheets].filter(usable);
    const keys = new Set(theirs.map(sheetKey).filter(Boolean));
    const mine = [...document.styleSheets].filter(usable);
    const byKey = new Map(mine.map((s) => [sheetKey(s), s]).filter(([k]) => k));
    // The page's own sheets the card page does not have are set aside; the card page's sheets the page does not have are written in
    // after the sheet they follow on the card page, so every rule wins as it does there. (The sheets both have, and their fonts, stay.)
    const off = mine.filter((s) => !keys.has(sheetKey(s)));
    off.forEach((s) => { s.disabled = true; });
    const added = [];
    let after = null;
    theirs.forEach((s) => {
      const own = byKey.get(sheetKey(s));
      if (own && !own.disabled) { after = own.ownerNode; return; }
      const style = document.createElement('style');
      style.setAttribute('data-card-print', '1');
      style.textContent = sheetText(s);
      if (after && after.parentNode) after.after(style); else document.head.prepend(style);
      after = style;
      added.push(style);
    });
    const only = document.createElement('style');
    only.setAttribute('data-card-print', '1');
    only.textContent = 'body > :not(.p-drawer-print) { display: none !important; }';
    document.head.append(only);
    added.push(only);
    printed = { off, added, htmlClass: document.documentElement.className, bodyClass: document.body.className, bodyStyle: document.body.getAttribute('style') };
    document.documentElement.className = doc.documentElement.className;
    document.body.className = doc.body.className;
    document.body.removeAttribute('style');
    const copy = document.createElement('div');
    copy.className = 'p-drawer-print';
    copy.append(document.importNode(main, true));
    document.body.append(copy);
    printed.copy = copy;
  }
  window.addEventListener('beforeprint', beforePrint);
  window.addEventListener('afterprint', putBack);
  // Loaded in its own stylesheet-less pages too (Universities): make sure the drawer's look is there. A page's style sheets may come
  // joined in one file (shared/server-utils.js, speed 7 Dec 2026), which names its files in data-css.
  if (!document.querySelector('link[href^="portal.css"], link[data-css~="portal.css"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'portal.css';
    document.head.append(link);
  }
  root.CardDrawer = { open, close };
})(this);
