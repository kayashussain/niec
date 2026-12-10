// The size the whole page is drawn at (Text size in the account menu, the owner, 21 Nov 2026): the page may be drawn smaller than the
// browser's own 100% (CSS zoom on <html>). Positions measured on the screen (getBoundingClientRect, mouse positions, the window's size)
// then come in screen pixels, while a menu placed with style.left/top is placed in page pixels; `sr360Pos` turns the first into the second.
// With no zoom it changes nothing.
(function (root) {
  const zoom = () => { try { const z = parseFloat(getComputedStyle(document.documentElement).zoom); return z > 0 ? z : 1; } catch (e) { return 1; } };
  root.sr360Pos = {
    zoom,
    rect(el) { const z = zoom(); const r = el.getBoundingClientRect(); return { top: r.top / z, bottom: r.bottom / z, left: r.left / z, right: r.right / z, width: r.width / z, height: r.height / z }; },
    width() { return root.innerWidth / zoom(); },
    height() { return root.innerHeight / zoom(); },
    point(x) { return x / zoom(); },
  };
})(this);

// Notices and confirmation boxes for every page, in place of the browser's plain pop-ups: they match the
// site, can be used from the keyboard (Enter confirms, Escape cancels) and don't freeze the page.
// Served as /ui.js together with /ui.css; loaded as window.NiecUI.
//
//   NiecUI.toast('Saved', { type: 'success' })           a short notice that fades by itself (type: info, success, error)
//   await NiecUI.confirm('Delete this?', { danger: true })   true if they confirmed, false if they cancelled
//   await NiecUI.alert('This cannot be done yet.')       a message with one OK button
(function (root) {
  let toastBox = null;
  // The shared line icons (header.js, window.Sr360Icons) in place of text characters; the same drawing is kept here for a page
  // without the menu, where header.js is not loaded.
  const OWN_ICONS = { x: '<path d="M6 6l12 12M18 6L6 18"/>' };
  const icon = (name) => (root.Sr360Icons && root.Sr360Icons[name]) || `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${OWN_ICONS[name] || ''}</svg>`;
  let openDialogs = 0;

  // `action`: { label, onClick } adds one small button (for example Undo, the owner, 22 Nov 2026); pressing it closes the message.
  function toast(message, { type = 'info', duration, action } = {}) {
    if (!toastBox) {
      toastBox = document.createElement('div');
      toastBox.className = 'ui-toasts';
      toastBox.setAttribute('role', 'status');
      toastBox.setAttribute('aria-live', 'polite');
      // In the browser's top layer (a popover), so a message about a window is shown over that window and its shade, not under them
      // (the rights and error review of 7 Dec 2026: "That email address does not look right" sat behind Edit profile, half hidden).
      if (typeof toastBox.showPopover === 'function') toastBox.setAttribute('popover', 'manual');
      document.body.appendChild(toastBox);
    }
    // Over an open window the messages sit at the top of the screen, not on the window's buttons (Save, Cancel) at its foot.
    const overWindow = Boolean(document.querySelector('dialog[open]'));
    toastBox.classList.toggle('ui-toasts-over', overWindow);
    // Shown again after a window opened since, so it is above that window (the last shown is on top).
    if (typeof toastBox.showPopover === 'function' && toastBox.hasAttribute('popover')) {
      try {
        const open = toastBox.matches(':popover-open');
        if (open && document.querySelector('dialog[open]')) toastBox.hidePopover();
        if (!toastBox.matches(':popover-open')) toastBox.showPopover();
      } catch (e) { /* an older browser: the messages stay where they were */ }
    }
    // The same message already showing is not shown twice (the owner, 21 Nov 2026: two "Shortlisted" messages stacked up).
    if ([...toastBox.querySelectorAll('.ui-toast:not(.leaving) .ui-toast-text')].some((x) => x.textContent === String(message))) return;
    const el = document.createElement('div');
    el.className = 'ui-toast ' + type;
    const text = document.createElement('div');
    text.className = 'ui-toast-text';
    text.textContent = String(message);
    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', 'Dismiss');
    close.innerHTML = icon('x');
    el.append(text);
    if (action && action.label && typeof action.onClick === 'function') {
      const act = document.createElement('button');
      act.type = 'button';
      act.className = 'btn btn-sm ui-toast-action';
      act.textContent = String(action.label);
      act.addEventListener('click', () => { remove(); action.onClick(); });
      el.append(act);
    }
    el.append(close);
    toastBox.appendChild(el);
    while (toastBox.children.length > 4) toastBox.firstChild.remove();
    let timer = null;
    const remove = () => {
      clearTimeout(timer);
      if (!el.isConnected || el.classList.contains('leaving')) return;
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 200);
    };
    close.addEventListener('click', remove);
    // Errors stay a little longer than good news.
    timer = setTimeout(remove, duration || (type === 'error' ? 7000 : 3500));
    // Version 1.6 (full check, branches 12): an error about a window (a refused save) goes when that window closes, so it is never left
    // beside the "saved" of the corrected save.
    if (type === 'error' && typeof document.querySelectorAll === 'function') {
      const open = [...document.querySelectorAll('dialog[open]')].pop();
      if (open) open.addEventListener('close', remove, { once: true });
    }
    return remove;
  }

  // One box: a title, a message and one or two buttons. Resolves true for the main button.
  // `message`: words, or a node (words with a few of them in bold). `focusCancel`: Cancel takes the focus first, as a dangerous question's
  // does, while the main button keeps its own colour (the owner, 8 Dec 2026: changing a student's source, answer 64).
  function ask({ title, message, confirmText, cancelText, danger, focusCancel }) {
    if (!root.HTMLDialogElement) { // very old browser: the plain pop-up still works
      const words = message && typeof message === 'object' ? message.textContent : message;
      return Promise.resolve(cancelText === null ? (root.alert(words), true) : root.confirm(words));
    }
    return new Promise((resolve) => {
      const dialog = document.createElement('dialog');
      dialog.className = 'ui-dialog';
      dialog.setAttribute('aria-labelledby', 'ui-dialog-title');
      dialog.setAttribute('aria-describedby', 'ui-dialog-text');
      const form = document.createElement('form');
      form.method = 'dialog';
      const h = document.createElement('h2');
      h.id = 'ui-dialog-title';
      h.textContent = title;
      const p = document.createElement('p');
      p.id = 'ui-dialog-text';
      if (message && typeof message === 'object' && message.nodeType) p.append(message); else p.textContent = message;
      const actions = document.createElement('div');
      actions.className = 'ui-actions';
      let cancel = null;
      if (cancelText !== null) {
        cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.textContent = cancelText;
        actions.appendChild(cancel);
      }
      const ok = document.createElement('button');
      ok.type = 'submit';
      ok.className = 'ui-ok' + (danger ? ' danger' : '');
      ok.textContent = confirmText;
      actions.appendChild(ok);
      form.append(h, p, actions);
      dialog.appendChild(form);

      let answer = false;
      // Closes with a short fade and shrink, like the other pop-ups (at once for a person who prefers less motion).
      // 🔴 Version 1.6: the main button's answer closes it at once (the work it starts can keep the page busy, and a fade waiting for a
      // timer then stays half-drawn); Cancel, Escape and a click outside still fade.
      const shut = () => {
        if (dialog.classList.contains('is-closing') || !dialog.open) return;
        if (answer || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) { dialog.close(); return; }
        dialog.classList.add('is-closing');
        setTimeout(() => { if (dialog.open) dialog.close(); }, 160);
      };
      form.addEventListener('submit', (e) => { e.preventDefault(); answer = true; shut(); });
      if (cancel) cancel.addEventListener('click', shut);
      dialog.addEventListener('cancel', (e) => { e.preventDefault(); shut(); });
      // Clicking the dimmed area outside the box cancels it (not the second press of a double click that opened it).
      dialog.addEventListener('mousedown', (e) => { if (e.target === dialog && e.detail < 2) shut(); });
      dialog.addEventListener('close', () => {
        openDialogs -= 1;
        dialog.remove();
        resolve(answer);
      });
      document.body.appendChild(dialog);
      openDialogs += 1;
      dialog.showModal();
      // A dangerous question starts on Cancel, so a stray Enter doesn't delete anything.
      ((danger || focusCancel) && cancel ? cancel : ok).focus();
    });
  }

  // A question with two (or more) answers besides Cancel, in the same window: Cancel first, then each answer. Resolves the chosen
  // answer's value, or null for Cancel, Escape or a click outside. `focus`: the value whose button is offered first (it takes the
  // focus and the main green; the others are outlined). Used by Incentive's "Is this commission on the Net fee or the Gross fee?"
  // (answer 67, the owner, 8 Dec 2026).
  function choose({ title, message, choices, focus, cancelText = 'Cancel' }) {
    const list = Array.isArray(choices) ? choices : [];
    if (!root.HTMLDialogElement) return Promise.resolve(focus !== undefined ? focus : (list[0] || {}).value ?? null);
    return new Promise((resolve) => {
      const dialog = document.createElement('dialog');
      dialog.className = 'ui-dialog ui-choose';
      dialog.setAttribute('aria-labelledby', 'ui-dialog-title');
      dialog.setAttribute('aria-describedby', 'ui-dialog-text');
      const form = document.createElement('form');
      form.method = 'dialog';
      const h = document.createElement('h2');
      h.id = 'ui-dialog-title';
      h.textContent = title;
      const p = document.createElement('p');
      p.id = 'ui-dialog-text';
      if (message && typeof message === 'object' && message.nodeType) p.append(message); else p.textContent = message;
      const actions = document.createElement('div');
      actions.className = 'ui-actions';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = cancelText;
      actions.appendChild(cancel);
      let answer = null;
      let first = null;
      const shut = () => { if (dialog.open) dialog.close(); };
      list.forEach((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = c.text;
        b.dataset.value = c.value;
        if (c.value === focus) { b.className = 'ui-ok'; first = b; }
        b.addEventListener('click', () => { answer = c.value; shut(); });
        actions.appendChild(b);
      });
      form.append(h, p, actions);
      dialog.appendChild(form);
      form.addEventListener('submit', (e) => e.preventDefault());
      cancel.addEventListener('click', shut);
      dialog.addEventListener('cancel', (e) => { e.preventDefault(); shut(); });
      dialog.addEventListener('mousedown', (e) => { if (e.target === dialog && e.detail < 2) shut(); });
      dialog.addEventListener('close', () => { openDialogs -= 1; dialog.remove(); resolve(answer); });
      document.body.appendChild(dialog);
      openDialogs += 1;
      dialog.showModal();
      (first || actions.querySelectorAll('button')[1] || cancel).focus();
    });
  }

  const confirmBox = (message, o = {}) => ask({
    title: o.title || 'Are you sure?', message, confirmText: o.confirmText || 'OK', cancelText: o.cancelText || 'Cancel', danger: Boolean(o.danger), focusCancel: Boolean(o.focusCancel),
  });
  const alertBox = (message, o = {}) => ask({
    title: o.title || 'Please note', message, confirmText: o.confirmText || 'OK', cancelText: null, danger: false,
  }).then(() => undefined);

  // Changes the page in one smooth step, as moving to another page does (see the page transitions in theme.css): the old picture
  // fades away and the new one glides in. `soft` is for a switch inside a page (a tab, a filter): a quick cross-fade only. Where the
  // browser cannot (or the person prefers less motion) the change is simply made at once.
  function swap(change, { soft = false } = {}) {
    const quick = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (quick || !document.startViewTransition || document.hidden) { change(); return Promise.resolve(); }
    const html = document.documentElement;
    html.classList.toggle('sr360-swap-soft', soft);
    let t; let ran = false;
    const once = () => { if (ran) return undefined; ran = true; return change(); };
    try { t = document.startViewTransition(once); } catch (e) { once(); return Promise.resolve(); }
    t.ready.catch(() => {});
    // A transition the browser cuts short ("Page already revealed" while the page is still arriving) rejects updateCallbackDone; the
    // change is then made at once, so the page never stays on the old picture and no error is left unhandled.
    if (t.updateCallbackDone) t.updateCallbackDone.catch(() => { once(); });
    return t.finished.catch(() => {}).then(() => { html.classList.remove('sr360-swap-soft'); });
  }

  // A mistake in one field is shown on that field (DESIGN.md: a short red line under it), not only at the foot of the form, so the
  // person sees at once which box to fix. A screen reader hears the message with the field (aria-invalid, aria-describedby).
  // The mark goes away by itself as soon as the field is changed; nothing in the field is touched.
  //   NiecUI.fieldError(input, 'Email is needed.')     NiecUI.clearFieldError(input)
  let errorIds = 0;
  function clearFieldError(input) {
    if (!input || !input.classList) return;
    const id = input.dataset.uiErrorId;
    if (id) {
      const note = document.getElementById(id);
      if (note) note.remove();
      const rest = (input.getAttribute('aria-describedby') || '').split(/\s+/).filter((x) => x && x !== id);
      if (rest.length) input.setAttribute('aria-describedby', rest.join(' ')); else input.removeAttribute('aria-describedby');
      delete input.dataset.uiErrorId;
    }
    input.classList.remove('ui-invalid', 'ui-shake');
    input.removeAttribute('aria-invalid');
  }
  function fieldError(input, message) {
    if (!input || !input.classList) return;
    clearFieldError(input);
    const note = document.createElement('div');
    note.className = 'ui-field-error';
    note.id = `ui-field-error-${++errorIds}`;
    note.textContent = String(message || '');
    // After a dressed date box, not inside it; after a box drawn in one row with its neighbours (a slot's two times, the booking link
    // with its address in front, an amount with its currency, a password with Show), under the whole row, not squeezed into it.
    (input.closest('.p-date, .mt-slot, .mt-prefix, .ev-money-row, .bp-pass') || input).insertAdjacentElement('afterend', note);
    input.dataset.uiErrorId = note.id;
    input.setAttribute('aria-describedby', [input.getAttribute('aria-describedby'), note.id].filter(Boolean).join(' '));
    input.setAttribute('aria-invalid', 'true');
    input.classList.add('ui-invalid');
    void input.offsetWidth; // the shake starts again on a second mistake in the same field
    input.classList.add('ui-shake');
    const done = () => { clearFieldError(input); input.removeEventListener('input', done); input.removeEventListener('change', done); };
    input.addEventListener('input', done);
    input.addEventListener('change', done);
  }

  // The browser's own check of a form (a required box left empty, an email or web address that is not one, a number out of range)
  // showed Chrome's yellow "Please fill out this field." bubble, not the canvas look, and on a date box it said nothing in words (the
  // error-states review of 7 Dec 2026). The same check now marks every wrong box at once with a short red line under it, in plain words,
  // and the first wrong box gets the cursor. Nothing is saved while one is wrong (the browser still stops the save itself).
  function invalidWords(el) {
    const v = el.validity || {};
    const type = String(el.type || '').toLowerCase();
    const tag = String(el.tagName || '').toLowerCase();
    if (v.valueMissing) {
      if (tag === 'select' || type === 'radio') return 'Please choose one.';
      if (type === 'checkbox') return 'Please tick this box.';
      if (type === 'file') return 'Please choose a file.';
      if (type === 'date') return 'Please choose a date.';
      if (type === 'time') return 'Please choose a time.';
      return 'Please fill this in.';
    }
    if (v.badInput) {
      if (type === 'number') return 'Please type a number only (no letters).';
      if (type === 'date') return 'That date is not complete or not a real date.';
      return 'This is not in the right form.';
    }
    if (v.typeMismatch) {
      if (type === 'email') return 'That email address does not look right (for example sita@example.com).';
      if (type === 'url') return 'That web address does not look right: it starts with https://';
      return 'This is not in the right form.';
    }
    if (v.patternMismatch) return el.getAttribute('title') || 'This is not in the right form.';
    if (v.tooShort) return `Please use at least ${el.minLength} characters.`;
    if (v.tooLong) return `Please use ${el.maxLength} characters or fewer.`;
    if (v.rangeUnderflow) return type === 'date' ? `The date cannot be before ${el.min}.` : `The smallest allowed is ${el.min}.`;
    if (v.rangeOverflow) return type === 'date' ? `The date cannot be after ${el.max}.` : `The largest allowed is ${el.max}.`;
    if (v.stepMismatch) return Number(el.step) === 1 || !el.step ? 'Please use a whole number.' : `Please use steps of ${el.step}.`;
    if (v.customError) return el.validationMessage;
    return el.validationMessage || 'Please check this.';
  }
  let firstWrong = null;
  if (root.document && root.document.addEventListener) {
    root.document.addEventListener('invalid', (e) => {
      const el = e.target;
      if (!el || !el.classList) return;
      e.preventDefault();
      fieldError(el, invalidWords(el));
      // Every wrong box of the form fires this at once; the first one gets the cursor.
      if (!firstWrong) {
        firstWrong = el;
        setTimeout(() => { try { firstWrong.focus({ preventScroll: false }); } catch (err) { /* hidden */ } firstWrong = null; }, 0);
      }
    }, true);
  }

  root.NiecUI = { toast, confirm: confirmBox, alert: alertBox, choose, swap, fieldError, clearFieldError, invalidWords, isOpen: () => openDialogs > 0 };
})(this);

// Version 1.4 (speed): marks on the page instead of style rules that ask the whole page a question. A rule written as body:has(.x)
// made the browser check the whole page again after every change anywhere (every row drawn, menu opened or cell picked): with
// these rules gone, All Students and the Dashboard work out their look in about half the time. Each mark is on <body> exactly while
// the page holds such a part, and the rules read body:is(.mark, .x), which matches the same pages with the same priority. The marks
// follow each change before the browser draws it (a MutationObserver answers before the next paint). Only what a change added or
// removed is looked at, so a long list (Follow-up: 42,000 parts) is not searched again for every row drawn.
(function () {
  if (typeof document === 'undefined' || !window.MutationObserver) return;
  const MARKS = [ // [mark on <body>, the class of the part, true when the part must be a child of <body> itself]
    ['sr360-has-tasks', 'td-tasks'], ['sr360-has-ov', 'ov-card'], ['sr360-has-fact', 'up-fact-label'],
    ['sr360-has-demo', 'niec-demo'], ['sr360-has-header', 'niec-header', true],
  ];
  const WATCHED = new Set(['p-body', ...MARKS.map((m) => m[1])]);
  const OWN = new Set(['sr360-p-body', ...MARKS.map((m) => m[0])]); // the marks: put back if other code takes one off
  const html = document.documentElement;
  const set = (el, mark, on) => { if (el.classList.contains(mark) !== on) el.classList.toggle(mark, on); };
  const holds = (node, cls, child) => (child ? node.parentNode === document.body && node.classList.contains(cls)
    : node.classList.contains(cls) || Boolean(node.querySelector('.' + cls)));
  const check = () => { // the whole page, once at the start and after a change that may have taken a part away
    const body = document.body;
    if (body) MARKS.forEach(([mark, cls, child]) => set(body, mark, Boolean(body.querySelector(child ? ':scope > .' + cls : '.' + cls))));
    set(html, 'sr360-p-body', Boolean(body && body.classList.contains('p-body'))); // html:has(body.p-body): room for the scroll bar
  };
  const names = (v) => String(v || '').split(/\s+/);
  new MutationObserver((list) => {
    const body = document.body;
    let again = !body;
    const add = new Set();
    for (const m of list) {
      if (again) break;
      if (m.type === 'attributes') { // only a watched class (or one of the marks) put on or taken off counts
        const was = new Set(names(m.oldValue)), now = new Set(names(m.target.getAttribute('class')));
        const changed = [...was].filter((c) => !now.has(c)).concat([...now].filter((c) => !was.has(c)));
        if (changed.some((c) => WATCHED.has(c) || OWN.has(c))) again = true;
        continue;
      }
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n === body || n.contains(body)) { again = true; break; }
        if (!body.contains(n)) continue;
        MARKS.forEach(([mark, cls, child]) => { if (!body.classList.contains(mark) && !add.has(mark) && holds(n, cls, child)) add.add(mark); });
      }
      for (const n of m.removedNodes) {
        if (n.nodeType !== 1) continue;
        if (n === body || MARKS.some(([mark, cls]) => body.classList.contains(mark) && (n.classList.contains(cls) || n.querySelector('.' + cls)))) { again = true; break; }
      }
    }
    if (again) check();
    else add.forEach((mark) => body.classList.add(mark));
  }).observe(html, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  check();
})();

// Segmented controls (the card's tabs, the intake tabs under All Students, the Dashboard's switches): a light pill slides to the
// chosen segment, as on a Mac. It only adds a decorative <span class="seg-thumb"> inside the control; nothing else changes.
(function () {
  if (typeof document === 'undefined' || !window.MutationObserver) return;
  const BOXES = '.p-tabs, .sheet-tabs-list, .dd-switch, .tabs, .ev-pills, .p-seg';
  const isOn = (c) => c.getAttribute('aria-selected') === 'true' || c.getAttribute('aria-current') === 'page' || c.classList.contains('active') || c.classList.contains('on');
  // Version 1.4 (speed): every control on the page in four steps (look, add missing pills, measure, place) instead of one control at
  // a time. Placing one pill and then measuring the next control made the browser lay the page out again for each control.
  // The result is the same as placing each control's pill in turn, as before: a new pill (and has-thumb, which can change the control's layout) is in place
  // before anything is measured.
  const all = (animate) => {
    const boxes = [...document.querySelectorAll(BOXES)].map((box) => {
      const thumb = box.querySelector(':scope > .seg-thumb');
      const on = [...box.children].find((c) => c !== thumb && isOn(c));
      return { box, thumb, on, shown: Boolean(on && on.offsetWidth), fresh: false };
    });
    boxes.forEach((b) => {
      if (!b.shown || b.thumb) return;
      b.thumb = document.createElement('span');
      b.thumb.className = 'seg-thumb';
      b.thumb.setAttribute('aria-hidden', 'true');
      b.box.prepend(b.thumb);
      b.box.classList.add('has-thumb');
      b.fresh = true;
    });
    boxes.forEach((b) => { if (b.shown) b.size = [b.on.offsetWidth, b.on.offsetHeight, b.on.offsetLeft, b.on.offsetTop]; });
    boxes.forEach((b) => {
      if (!b.shown) { if (b.thumb) b.thumb.style.opacity = '0'; return; }
      const move = animate && !b.fresh;
      b.thumb.style.transition = move ? '' : 'none';
      b.thumb.style.opacity = '1';
      b.thumb.style.width = b.size[0] + 'px';
      b.thumb.style.height = b.size[1] + 'px';
      b.thumb.style.transform = `translate(${b.size[2]}px, ${b.size[3]}px)`;
      if (!move) { const t = b.thumb; requestAnimationFrame(() => { t.style.transition = ''; }); }
    });
  };
  let queued = false;
  const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; all(true); }); };
  // Only changes that can move a pill (version 1.0): in a control, or around one (a panel shown, a control added). Every other change
  // on the page, such as each cell picked on All Students, used to make it measure all the controls again.
  // Version 1.4 (speed): the answer for a changed part is worked out once per batch of changes. Scrolling All Students removes each
  // row that left the screen on its own, and each removal searched the whole table again (187 ms of a 5-step scroll on an office
  // computer); the answer is the same as before.
  const touches = (m, near) => {
    const t = m.target;
    if (!t || t.nodeType !== 1 || t.classList.contains('seg-thumb')) return false;
    if (!near.has(t)) near.set(t, Boolean(t.closest(BOXES) || t.querySelector(BOXES)));
    if (near.get(t)) return true;
    return m.type === 'childList' && [...m.addedNodes].some((n) => n.nodeType === 1 && (n.matches(BOXES) || n.querySelector(BOXES)));
  };
  new MutationObserver((list) => { const near = new Map(); if (list.some((m) => touches(m, near))) later(); })
    .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-current'] });
  window.addEventListener('resize', () => all(false));
  document.addEventListener('DOMContentLoaded', () => all(false));
})();

// Cards lower down a page rise softly into place as they are scrolled to, as on Apple's website. Only cards that start below the
// visible part of the window are held back, so nothing on the first screen ever waits; nothing moves for people who ask for less.
(function () {
  if (typeof document === 'undefined' || !window.IntersectionObserver || !window.MutationObserver) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const CARDS = '.p-card, .md-card, .td-attn, .ov-card, .ev-panel, .dd-card, .ff-card, .tp-panel';
  const seen = new WeakSet();
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('is-in');
    io.unobserve(e.target);
    setTimeout(() => e.target.classList.remove('sr360-reveal', 'is-in'), 900);
  }), { rootMargin: '0px 0px -8% 0px' });
  // Version 1.4 (speed): the new cards are all measured first and marked after. Measuring one, marking it, then measuring the next made
  // the browser work out the whole page's styles and layout again for every card (a Dashboard of many cards paused for it).
  const take = (el, found) => {
    if (seen.has(el)) return;
    seen.add(el);
    if (el.closest('dialog, .card-drawer')) return;
    found.push(el);
  };
  const scan = (node, found) => {
    if (!node || node.nodeType !== 1) return;
    if (node.matches(CARDS)) take(node, found);
    node.querySelectorAll(CARDS).forEach((el) => take(el, found));
  };
  // Where each new card is drawn is asked of the browser's own observer, which answers after its next drawing without stopping
  // anything: measuring the cards straight away made the browser lay out the whole page there and then, while it was still being
  // built (on Today, the Dashboard and the student's card, before anything was on the screen). A card lower down is drawn in place
  // for that one picture, below the edge of the window where nobody sees it, and is then held back until it is scrolled to.
  const firstLook = new IntersectionObserver((entries) => entries.forEach((e) => {
    firstLook.unobserve(e.target);
    const r = e.boundingClientRect;
    const screen = e.rootBounds ? e.rootBounds.height : window.innerHeight;
    if (r.top < screen || r.height === 0 || !e.target.isConnected) return; // on the first screen (or not drawn): shown at once
    e.target.classList.add('sr360-reveal');
    io.observe(e.target);
  }));
  new MutationObserver((list) => {
    const found = [];
    list.forEach((m) => m.addedNodes.forEach((n) => scan(n, found)));
    found.forEach((el) => firstLook.observe(el));
  }).observe(document.documentElement, { childList: true, subtree: true });
})();

// The calendar of every date box, in the look of Apple's own (the owner, 14 Nov 2026: the browser's calendar looked old): a light
// rounded panel with the month and year, arrows, the days in round cells, today in blue, the chosen day filled blue, and Today and
// Clear underneath. It opens when a date box is clicked (or a page asks for it with showPicker) and puts the date in the box as if it
// had been picked from the browser's own calendar ("input" and "change" are sent, so every page keeps working as before). Typing a
// date still works. On a phone or a tablet the phone's own date wheel is used (that already is the Apple one on an iPhone).
(function () {
  if (typeof document === 'undefined' || !window.HTMLInputElement) return;
  const fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  if (!fine) return;
  document.documentElement.classList.add('sr360-cal-on');
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
  const todayIso = () => { const t = new Date(); return iso(t.getFullYear(), t.getMonth(), t.getDate()); };
  let open = null; // { input, panel, y, m, focus }

  function close(refocus) {
    if (!open) return;
    const { panel, input } = open;
    open = null;
    panel.classList.add('is-closing');
    setTimeout(() => panel.remove(), 140);
    document.removeEventListener('mousedown', outside, true);
    document.removeEventListener('keydown', keys, true);
    window.removeEventListener('resize', place);
    window.removeEventListener('scroll', place, true);
    if (refocus) input.focus();
  }
  function outside(e) { if (open && !open.panel.contains(e.target) && e.target !== open.input) close(false); }
  function choose(value) {
    const { input } = open;
    // The earliest and latest day the box allows (a date of birth is never in the future): the keyboard obeys them as the mouse does.
    if (value && ((input.min && value < input.min) || (input.max && value > input.max))) return; // Clear ('') is always allowed
    close(true);
    if (input.value === value) return;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function place() {
    if (!open) return;
    const r = window.sr360Pos.rect(open.input); // in page pixels, whatever the Text size
    const p = open.panel;
    const h = p.offsetHeight; const w = p.offsetWidth;
    const below = r.bottom + 8 + h <= window.sr360Pos.height() || r.top - 8 - h < 0;
    p.style.top = `${Math.max(8, below ? r.bottom + 8 : r.top - 8 - h)}px`;
    p.style.left = `${Math.max(8, Math.min(r.left, window.sr360Pos.width() - w - 8))}px`;
    p.classList.toggle('above', !below);
  }
  // The month and the year can be picked at once (the owner, 16 Nov 2026: a date of birth in 1999 took a click for every month): a
  // click on "November 2026" shows the years, a year shows the twelve months, and a month goes back to its days.
  function yearRange() {
    const { input } = open;
    const now = new Date().getFullYear();
    const lo = /^\d{4}/.test(input.min || '') ? Number(input.min.slice(0, 4)) : 1940;
    const hi = /^\d{4}/.test(input.max || '') ? Number(input.max.slice(0, 4)) : now + 15;
    return [Math.min(lo, open.y), Math.max(hi, open.y)];
  }
  function drawPick() {
    const { panel, y, m, input, view } = open;
    const chosen = /^\d{4}-\d{2}/.test(input.value) ? input.value.slice(0, 7) : '';
    const thisYear = new Date().getFullYear(); const thisMonth = new Date().getMonth();
    let cells = '';
    if (view === 'years') {
      const [lo, hi] = yearRange();
      for (let v = hi; v >= lo; v -= 1) cells += `<button type="button" class="sr360-cal-cell${v === thisYear ? ' is-today' : ''}${v === y ? ' is-on' : ''}" data-y="${v}"${v === y ? ' aria-pressed="true"' : ''}>${v}</button>`;
    } else {
      MONTHS.forEach((name, i) => {
        const v = `${y}-${pad(i + 1)}`;
        const off = (input.min && v < input.min.slice(0, 7)) || (input.max && v > input.max.slice(0, 7));
        cells += `<button type="button" class="sr360-cal-cell${y === thisYear && i === thisMonth ? ' is-today' : ''}${v === chosen || (!chosen && i === m) ? ' is-on' : ''}" data-m="${i}"${off ? ' disabled' : ''} aria-label="${name} ${y}">${name.slice(0, 3)}</button>`;
      });
    }
    panel.innerHTML = `
      <div class="sr360-cal-head">
        <button type="button" class="sr360-cal-title is-open" aria-label="Back to the days">${view === 'years' ? 'Choose a year' : `${MONTHS[m]} <span>${y}</span>`}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button>
        ${view === 'months' ? `<button type="button" class="sr360-cal-years-link">${y}</button>` : ''}
      </div>
      <div class="sr360-cal-pick ${view === 'years' ? 'is-years' : 'is-months'}">${cells}</div>`;
    if (view === 'years') {
      const on = panel.querySelector('.sr360-cal-cell.is-on');
      const box = panel.querySelector('.sr360-cal-pick');
      if (on && box) box.scrollTop = on.offsetTop - box.clientHeight / 2 + on.offsetHeight / 2;
    }
  }
  function draw() {
    if (open.view && open.view !== 'days') { drawPick(); return; }
    const { panel, y, m, input } = open;
    const chosen = input.value;
    const min = input.min || ''; const max = input.max || '';
    const first = new Date(y, m, 1);
    const lead = (first.getDay() + 6) % 7; // Monday first
    const days = new Date(y, m + 1, 0).getDate();
    const today = todayIso();
    const cells = [];
    for (let i = 0; i < lead; i += 1) cells.push('<span class="sr360-cal-gap"></span>');
    for (let d = 1; d <= days; d += 1) {
      const v = iso(y, m, d);
      const off = (min && v < min) || (max && v > max);
      cells.push(`<button type="button" class="sr360-cal-day${v === today ? ' is-today' : ''}${v === chosen ? ' is-on' : ''}${v === open.focus ? ' is-focus' : ''}" data-v="${v}"${off ? ' disabled' : ''} aria-label="${d} ${MONTHS[m]} ${y}"${v === chosen ? ' aria-pressed="true"' : ''}>${d}</button>`);
    }
    panel.innerHTML = `
      <div class="sr360-cal-head">
        <button type="button" class="sr360-cal-title" aria-label="Choose the month and year">${MONTHS[m]} <span>${y}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
        <div class="sr360-cal-nav">
          <button type="button" class="sr360-cal-prev" aria-label="Previous month"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
          <button type="button" class="sr360-cal-next" aria-label="Next month"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
        </div>
      </div>
      <div class="sr360-cal-week">${DAYS.map((d) => `<span>${d.slice(0, 1)}</span>`).join('')}</div>
      <div class="sr360-cal-grid" role="grid">${cells.join('')}</div>
      <div class="sr360-cal-foot">
        <button type="button" class="sr360-cal-clear"${input.required ? ' hidden' : ''}>Clear</button>
        <button type="button" class="sr360-cal-today">Today</button>
      </div>`;
  }
  function move(months) {
    const d = new Date(open.y, open.m + months, 1);
    open.y = d.getFullYear(); open.m = d.getMonth();
    open.panel.classList.remove('slide-left', 'slide-right');
    void open.panel.offsetWidth;
    open.panel.classList.add(months > 0 ? 'slide-left' : 'slide-right');
    draw();
  }
  // Escape inside the calendar closes only the calendar: the window it sits in stays open with what was typed (the live check of
  // 5 Dec 2026: Escape on the Add Payment date closed the whole window). Chrome closes a <dialog> on Escape whatever the key event
  // says, so the dialog's own "cancel" is stopped for this one key press.
  function keepWindow() {
    const dlg = open && open.input && open.input.closest ? open.input.closest('dialog') : null;
    if (!dlg) return;
    const stop = (ev) => ev.preventDefault();
    dlg.addEventListener('cancel', stop);
    setTimeout(() => dlg.removeEventListener('cancel', stop), 300);
  }
  function keys(e) {
    if (!open) return;
    if (e.key === 'Escape' && open.view !== 'days') { e.preventDefault(); e.stopPropagation(); keepWindow(); open.view = 'days'; draw(); place(); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); keepWindow(); close(true); return; }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (step && open.view === 'days' && (document.activeElement === open.input || open.panel.contains(document.activeElement))) {
      e.preventDefault();
      const base = open.focus || open.input.value || todayIso();
      const [y, m, d] = base.split('-').map(Number);
      const t = new Date(y, m - 1, d + step);
      const next = iso(t.getFullYear(), t.getMonth(), t.getDate());
      if ((open.input.min && next < open.input.min) || (open.input.max && next > open.input.max)) return; // not outside the allowed days
      open.focus = next;
      if (t.getFullYear() !== open.y || t.getMonth() !== open.m) { open.y = t.getFullYear(); open.m = t.getMonth(); }
      draw();
      return;
    }
    if (e.key === 'Enter' && open.focus && document.activeElement === open.input) { e.preventDefault(); choose(open.focus); }
    if (e.key === 'PageUp') { e.preventDefault(); move(-1); }
    if (e.key === 'PageDown') { e.preventDefault(); move(1); }
  }
  function show(input) {
    if (open && open.input === input) return;
    close(false);
    if (input.disabled || input.readOnly) return;
    const base = /^\d{4}-\d{2}-\d{2}$/.test(input.value) ? input.value : todayIso();
    const [y, m] = base.split('-').map(Number);
    const panel = document.createElement('div');
    panel.className = 'sr360-cal';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Choose a date');
    // Clicks inside keep the date box focused, so a page that waits for the box to lose focus is not disturbed.
    panel.addEventListener('mousedown', (e) => { e.preventDefault(); });
    panel.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.classList.contains('sr360-cal-title')) { open.view = open.view && open.view !== 'days' ? 'days' : 'years'; draw(); place(); }
      else if (b.classList.contains('sr360-cal-years-link')) { open.view = 'years'; draw(); place(); }
      else if (b.dataset.y) { open.y = Number(b.dataset.y); open.view = 'months'; draw(); place(); }
      else if (b.dataset.m) { open.m = Number(b.dataset.m); open.view = 'days'; draw(); place(); }
      else if (b.classList.contains('sr360-cal-prev')) move(-1);
      else if (b.classList.contains('sr360-cal-next')) move(1);
      else if (b.classList.contains('sr360-cal-today')) choose(todayIso());
      else if (b.classList.contains('sr360-cal-clear')) choose('');
      else if (b.dataset.v) choose(b.dataset.v);
    });
    // Shown in the top layer (above any pop-up such as Add student), where the browser can; else inside the open pop-up.
    // It is placed inside the open pop-up when there is one (the rest of the page cannot be clicked then).
    (input.closest('dialog[open]') || document.body).append(panel);
    if (typeof panel.showPopover === 'function') { panel.popover = 'manual'; panel.showPopover(); }
    open = { input, panel, y, m: m - 1, focus: '', view: 'days' };
    draw();
    place();
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', keys, true);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
  }
  // A page that opens the calendar itself (the date cells of All Students) gets this one too.
  const native = HTMLInputElement.prototype.showPicker;
  HTMLInputElement.prototype.showPicker = function showPicker() {
    if (this.type === 'date') { show(this); return undefined; }
    return native ? native.call(this) : undefined;
  };
  document.addEventListener('click', (e) => {
    // A click on the empty part of a date box's row (its label spans the whole width) is not a click on the box: the browser would pass it on to the box and open the calendar again (the owner, 26 Nov 2026: a click outside the box kept showing the calendar).
    const row = e.target && e.target.closest && e.target.closest('label');
    if (row && !e.target.closest('input, select, textarea, button, a') && row.querySelector('input[type="date"]')) { e.preventDefault(); return; }
    const input = e.target && e.target.closest && e.target.closest('input[type="date"]');
    if (!input) return;
    e.preventDefault(); // not the browser's own calendar
    show(input);
  }, true);
  // Typing in the box moves the calendar to the typed month.
  document.addEventListener('input', (e) => {
    if (!open || e.target !== open.input || !/^\d{4}-\d{2}-\d{2}$/.test(open.input.value)) return;
    const [y, m] = open.input.value.split('-').map(Number);
    open.y = y; open.m = m - 1; open.view = 'days'; draw();
  }, true);
})();

// Every date box reads "14 Nov 2026" (or "Choose a date"), not the browser's "mm/dd/yyyy" (month first, which reads wrongly in Nepal
// and the UK). The box keeps working as before: a click opens the calendar above, and typing shows the browser's own day, month and
// year boxes while a date is typed. The date cells of All Students draw their own text and are left alone.
(function () {
  if (typeof document === 'undefined' || !window.MutationObserver) return;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const words = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}` : ''; };
  function dress(input) {
    if (input.dataset.dressed || input.classList.contains('date-input') || input.closest('#body, .p-date')) return;
    input.dataset.dressed = '1';
    const box = document.createElement('span');
    box.className = 'p-date';
    const shown = document.createElement('span');
    shown.className = 'p-date-text';
    shown.setAttribute('aria-hidden', 'true');
    input.replaceWith(box);
    box.append(input, shown);
    const show = () => { shown.textContent = words(input.value) || input.placeholder || 'Choose a date'; box.classList.toggle('is-empty', !input.value); };
    input.addEventListener('input', show);
    input.addEventListener('change', show);
    input.addEventListener('keydown', (e) => { if (/^\d$/.test(e.key) || e.key === 'Backspace') box.classList.add('typing'); });
    input.addEventListener('blur', () => { box.classList.remove('typing'); show(); });
    // A page that sets the value itself (a filter reset, a form filled in) is followed too.
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    Object.defineProperty(input, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); show(); } });
    show();
  }
  const scan = (node) => {
    if (!node || node.nodeType !== 1) return;
    if (node.matches('input[type="date"]')) dress(node);
    node.querySelectorAll('input[type="date"]').forEach(dress);
  };
  new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(scan))).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', () => scan(document.body));
  if (document.body) scan(document.body);
})();

// Back to the top (the owner, 14 Nov 2026, in place of a title bar across the top): a small round button with an up arrow at the
// bottom right, shown only once the page has been scrolled down a screen; a click glides back to the top. Nothing else changes.
(function () {
  if (typeof document === 'undefined') return;
  let btn = null; let queued = false;
  function ensure() {
    if (btn) return btn;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sr360-top';
    btn.title = 'Back to the top';
    btn.setAttribute('aria-label', 'Back to the top');
    btn.innerHTML = (window.Sr360Icons && window.Sr360Icons['arrow-up']) || '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 19V5M6 11l6-6 6 6"/></svg>'; // the shared icon; the same drawing where header.js is not loaded
    btn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
    document.body.append(btn);
    return btn;
  }
  function check() {
    queued = false;
    const down = window.scrollY > window.innerHeight * 0.9;
    if (down) ensure();
    if (btn) btn.classList.toggle('is-on', down);
    // Room under the page while the button shows (the live review of 10 Dec 2026: at the foot of Admin's Today the round button sat
    // over the last task's "…" button), so the last row can always be scrolled clear of it.
    document.documentElement.classList.toggle('sr360-top-room', down);
  }
  window.addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(check); } }, { passive: true });
})();

// The big figures count up from nought when a page first opens (the owner, 15 Nov 2026: a portal that feels alive), in under a
// second, once per page load: a figure drawn again later (after a save) just shows its value. Only plain numbers count ("349",
// "1,250"); anything else ("0 of 6", "Rs 3,85,000") is left as it is. Never for people who ask their device for less motion.
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // One count-up only (the owner, 17 Nov 2026): a second one ran on the same figures, each stopped when it saw the other write, and
  // a figure could stay half way (Events and marketing showed 4 inquiries for 106). Never add another.
  const SEL = '.ov-kpi-value, .md-kpi b, .bp-band b, .td-stat b, .td-team-num b, .bp-funnel-step b, .ev-band b, .tile-value, .pu-num, .bp-num, .sc-num';
  const started = Date.now();
  const WINDOW_MS = 6000; // only while the page is first coming in
  const seen = new WeakSet();
  const plain = /^\d{1,3}(,\d{3})+$|^\d+$/;
  const ease = (k) => 1 - Math.pow(1 - k, 3);
  function run(node) {
    if (seen.has(node)) return;
    seen.add(node);
    const text = node.textContent.trim();
    if (node.children.length || !plain.test(text)) return;
    const target = Number(text.replace(/,/g, ''));
    if (!(target > 1)) return;
    const dur = Math.min(900, 380 + target * 6);
    const t0 = performance.now();
    let last = '0';
    // If the page writes a new value into the figure meanwhile, the count stops and the new value stays.
    const step = (now) => {
      if (node.textContent !== last) return;
      const k = Math.min(1, (now - t0) / dur);
      last = k < 1 ? Math.round(target * ease(k)).toLocaleString('en-GB') : text;
      node.textContent = last;
      if (k < 1) requestAnimationFrame(step);
    };
    node.textContent = '0';
    requestAnimationFrame(step);
  }
  const scan = () => { if (Date.now() - started <= WINDOW_MS) document.querySelectorAll(SEL).forEach(run); };
  let queued = false;
  const obs = new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; scan(); }); } });
  const go = () => { scan(); obs.observe(document.body, { childList: true, subtree: true }); setTimeout(() => obs.disconnect(), WINDOW_MS); };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();
