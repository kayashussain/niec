// Opens a student's card over the page the person is on (the sheet, Universities ...), so they can look
// at the student and carry on where they were. window.CardDrawer.open(rowId, { onClose }). Escape or the Close button shuts it;
// onClose (optional) runs then, so a page can show what was changed on the card (a new note, a new stage).
// There is no Previous / Next bar under the card: the card is closed with Close and another student is
// opened from the list. Pages may still pass `list` and `names`; they are not used.
(function (root) {
  let current = null;
  function close() {
    if (!current) return;
    current.back.remove();
    current.drawer.remove();
    if (current.before && document.contains(current.before)) { try { current.before.focus({ preventScroll: true }); } catch (e) { /* the cell is gone: nothing to go back to */ } }
    document.removeEventListener('keydown', current.onKey);
    window.removeEventListener('message', current.onMessage);
    const after = current.onClose;
    current = null;
    if (typeof after === 'function') after();
  }
  function open(id, { onClose } = {}) {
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
        if (busy() && !(await root.NiecUI.confirm('You have changes on this card that are not saved. Leave without saving them?', { confirmText: 'Leave without saving', cancelText: 'Stay' }))) return;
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
    if (before && before.blur) before.blur();
    frame.tabIndex = -1;
    frame.focus({ preventScroll: true });
    current = { back, drawer, onKey, onMessage, before, onClose };
  }
  // Loaded in its own stylesheet-less pages too (Universities): make sure the drawer's look is there.
  if (!document.querySelector('link[href^="portal.css"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'portal.css';
    document.head.append(link);
  }
  root.CardDrawer = { open, close };
})(this);
