// Student Recruit 360 motion kit (the owner, 20 Nov 2026: "interactive, engaging, fun to work in, like a game, a surprise every time").
// One small file every page loads (header.js adds it), so every page moves the same way. See DESIGN.md for the rules.
//
//   Motion.reveal(root)          the cards and rows of `root` rise in one after another (each element once)
//   Motion.countUp(el, to)       a number counts up to its value (the final text is always exactly the value)
//   Motion.celebrate(x, y, big)  a burst of confetti from a point (a task done, all caught up)
//   Motion.ring(value, total)    an SVG progress ring that fills with a spring, for "3 of 8 done"
//   Motion.reduced()             true when the person asked for less motion (or a test robot drives the page)
//
// Automatic on every page: the quick colour change and slight dim of buttons and pills when pressed (CSS), and the short
// fade between pages (CSS). Everything is skipped for a reader who asked for less motion, and for automated tests (they
// must read the final numbers at once).
(function () {
  if (window.Motion) return;
  const robot = Boolean(navigator.webdriver);
  const reduced = () => robot || matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.toggle('mo-on', !reduced());

  // ---- rise in, one after another ----
  const seen = new WeakSet();
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('mo-in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -6% 0px' }) : null;
  function reveal(root, selector) {
    if (!root || reduced() || !io) return;
    const items = selector ? [...root.querySelectorAll(selector)] : [...root.children];
    let i = 0;
    items.forEach((x) => {
      if (seen.has(x)) return;
      seen.add(x);
      x.classList.add('mo-rise');
      x.style.setProperty('--mo-i', String(Math.min(i, 14)));
      i += 1;
      io.observe(x);
    });
  }

  // ---- numbers that count up ----
  function countUp(node, to, { duration = 900, format = (n) => String(n) } = {}) {
    if (!node) return;
    const end = Number(to);
    if (!Number.isFinite(end) || reduced() || end === 0) { node.textContent = format(end); return; }
    const t0 = performance.now();
    const ease = (k) => 1 - Math.pow(1 - k, 4);
    const step = (t) => {
      const k = Math.min(1, (t - t0) / duration);
      node.textContent = format(Math.round(end * ease(k)));
      if (k < 1) requestAnimationFrame(step); else node.textContent = format(end);
    };
    requestAnimationFrame(step);
  }

  // ---- confetti ----
  const COLORS = ['#0071e3', '#34c759', '#ff9f0a', '#ff375f', '#bf5af2', '#64d2ff', '#ffd60a'];
  function celebrate(x = innerWidth / 2, y = innerHeight / 3, big = false) {
    if (reduced()) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'mo-confetti';
    canvas.width = innerWidth * devicePixelRatio;
    canvas.height = innerHeight * devicePixelRatio;
    document.body.append(canvas);
    const c = canvas.getContext('2d');
    c.scale(devicePixelRatio, devicePixelRatio);
    const n = big ? 160 : 70;
    const parts = Array.from({ length: n }, () => {
      const a = (big ? Math.random() * Math.PI * 2 : -Math.PI / 2 + (Math.random() - 0.5) * 1.9);
      const v = (big ? 7 : 5.5) + Math.random() * (big ? 9 : 6);
      return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (big ? 2 : 1), w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35, color: COLORS[Math.floor(Math.random() * COLORS.length)], round: Math.random() < 0.3 };
    });
    const t0 = performance.now();
    const life = big ? 2600 : 1700;
    const frame = (t) => {
      const age = t - t0;
      c.clearRect(0, 0, innerWidth, innerHeight);
      parts.forEach((p) => {
        p.vy += 0.22; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        c.save(); c.globalAlpha = Math.max(0, 1 - age / life); c.translate(p.x, p.y); c.rotate(p.r); c.fillStyle = p.color;
        if (p.round) { c.beginPath(); c.arc(0, 0, p.w / 2, 0, Math.PI * 2); c.fill(); } else c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * 0.6);
        c.restore();
      });
      if (age < life) requestAnimationFrame(frame); else canvas.remove();
    };
    requestAnimationFrame(frame);
  }

  // ---- progress ring ----
  function ring(value, total, { size = 112, stroke = 11, label = '' } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'mo-ring';
    wrap.style.setProperty('--mo-size', `${size}px`);
    const r = (size - stroke) / 2;
    const len = 2 * Math.PI * r;
    const share = total > 0 ? Math.min(1, value / total) : 1;
    /* 🔴 CSS CHANGED (2026-11-21): the progress ring's colour set here | from: green to blue | to: solid Apple blue */
    wrap.innerHTML = `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true"><defs><linearGradient id="mo-ring-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0071e3"/><stop offset="1" stop-color="#0071e3"/></linearGradient></defs>`
      + `<circle class="mo-ring-track" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" fill="none"/>`
      + `<circle class="mo-ring-fill" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${len}" stroke-dashoffset="${len}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
    const mid = document.createElement('div');
    mid.className = 'mo-ring-mid';
    const big = document.createElement('b');
    big.textContent = '0%';
    const small = document.createElement('span');
    small.textContent = label;
    mid.append(big, small);
    wrap.append(mid);
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-label', `${Math.round(share * 100)}% ${label}`.trim());
    const fill = wrap.querySelector('.mo-ring-fill');
    const go = () => { fill.style.strokeDashoffset = String(len * (1 - share)); countUp(big, Math.round(share * 100), { duration: 1100, format: (n) => `${n}%` }); };
    if (reduced()) { fill.style.transition = 'none'; fill.style.strokeDashoffset = String(len * (1 - share)); big.textContent = `${Math.round(share * 100)}%`; } else requestAnimationFrame(() => requestAnimationFrame(go));
    return wrap;
  }

  // No light follows the mouse (the owner, 20 Nov 2026: calm, as apple.com, which has none).

  window.Motion = { reveal, countUp, celebrate, ring, reduced };
})();

// ---- Motion (motion.dev) across the portal (the owner, 6 Dec 2026: "install motion and use motion heavily") ----
// motion-lib.js is the Motion library (global MotionLib). It is loaded here, after the kit, and then moves: the page's content as it
// arrives, the student card sheet sliding in, the stage open on the card, the progress dots, windows and menus as they open, toasts,
// and every button as it is pressed. The easing is Material 3's (emphasized decelerate in, accelerate out). Nothing moves for a
// reader who asked for less motion or for automated tests (Motion.reduced()), so they see every page at once, as before.
(function () {
  const kit = window.Motion;
  if (!kit || kit.lib !== undefined) return;
  kit.lib = null;
  if (kit.reduced()) return;
  const IN = [0.05, 0.7, 0.1, 1]; // emphasized decelerate
  const OUT = [0.3, 0, 0.8, 0.15]; // emphasized accelerate
  const s = document.createElement('script');
  s.src = '/motion-lib.js';
  s.async = true;
  s.onload = () => { if (window.MotionLib && window.MotionLib.animate) { kit.lib = window.MotionLib; start(window.MotionLib); } };
  (document.head || document.documentElement).append(s);

  function start(M) {
    const { animate, stagger } = M;
    const done = new WeakSet();
    const once = (el) => { if (!el || done.has(el)) return false; done.add(el); return true; };
    const rise = (els, { y = 14, gap = 0.04, delay = 0, duration = 0.42 } = {}) => {
      const list = [...els].filter((e) => e && e.nodeType === 1 && once(e)).slice(0, 24);
      if (list.length) animate(list, { opacity: [0, 1], y: [y, 0] }, { duration, ease: IN, delay: stagger(gap, { startDelay: delay }) });
    };
    kit.rise = rise;
    // What was on screen before Motion arrived only rises in if the page is still opening: content already shown never blinks out.
    const fresh = () => performance.now() < 1200;

    // The page's content: its first blocks rise in one after another as the page draws them (only the top-level blocks of the page,
    // never the rows of a long list, so a sheet of thousands of cells is not slowed).
    const main = document.querySelector('main');
    if (main) {
      if (fresh()) rise(main.children, { y: 18, gap: 0.05 }); else [...main.children].forEach((c) => done.add(c));
      const mo = new MutationObserver((recs) => recs.forEach((r) => rise(r.addedNodes, { y: 18, gap: 0.05 })));
      mo.observe(main, { childList: true });
      setTimeout(() => mo.disconnect(), 2500);
    }

    // The student card (student-page.js, design 4E): the panel on the left rises in, the progress dots fill one after another, and the
    // stage open rises in again each time another stage is chosen (not when a save draws the same stage again).
    let lastStage = '';
    const view = document.getElementById('view');
    const card = () => {
      const sheet = view && view.querySelector(':scope > .sc-sheet');
      if (!sheet) return;
      if (once(sheet) && (fresh() || lastStage)) {
        rise(sheet.querySelectorAll('.sc-side .sc-avatar, .sc-side .sc-titlerow, .sc-side .sc-meta, .sc-side .sc-reach, .sc-side .sc-actions > .btn, .sc-side .sc-steps-head'), { y: 10, gap: 0.035 });
        const dots = sheet.querySelectorAll('.sc-side .sc-step-dot');
        if (dots.length) animate(dots, { scale: [0, 1] }, { type: 'spring', stiffness: 520, damping: 22, delay: stagger(0.05, { startDelay: 0.2 }) });
        const labels = sheet.querySelectorAll('.sc-side .sc-step-label');
        if (labels.length) animate(labels, { opacity: [0, 1], x: [-6, 0] }, { duration: 0.35, ease: IN, delay: stagger(0.05, { startDelay: 0.22 }) });
        rise(sheet.querySelectorAll('.sc-body .sc-tab'), { y: 8, gap: 0.03, delay: 0.05 });
      }
      const panel = sheet.querySelector('#sc-panel');
      const stage = panel ? panel.getAttribute('aria-labelledby') || '' : '';
      if (panel && stage !== lastStage) {
        const first = !lastStage;
        lastStage = stage;
        if (first && !fresh()) return; // the card was already on screen when Motion arrived: it does not blink
        rise(panel.children, { y: 16, gap: 0.05, delay: first ? 0.12 : 0 });
        const on = sheet.querySelector('.sc-body .sc-tab[aria-selected="true"]');
        if (on && !first) animate(on, { scale: [0.92, 1] }, { type: 'spring', stiffness: 600, damping: 18 });
      }
    };
    if (view) { card(); new MutationObserver(card).observe(view, { childList: true }); }

    // Windows (dialogs), the account menu and other pop-up menus: they grow in from slightly smaller, as Material's do.
    const pop = (el) => animate(el, { opacity: [0, 1], scale: [0.94, 1], y: [10, 0] }, { duration: 0.3, ease: IN });
    const watchPop = new MutationObserver((recs) => recs.forEach((r) => {
      if (r.type === 'attributes') {
        const t = r.target;
        if (r.attributeName === 'open' && t.tagName === 'DIALOG' && t.open) pop(t);
        if (r.attributeName === 'hidden' && !t.hidden && t.matches('.niec-menu, [role="menu"], [role="listbox"]')) animate(t, { opacity: [0, 1], scale: [0.96, 1], y: [-6, 0] }, { duration: 0.22, ease: IN });
        return;
      }
      r.addedNodes.forEach((n) => {
        if (n.nodeType !== 1) return;
        if (n.matches('.p-dialog, [role="dialog"]:not(.p-drawer), dialog[open]')) pop(n.querySelector('.p-dialog-box, .p-dialog-card') || n);
        else if (n.matches('.ui-toast, .p-toast, [role="status"].toast')) animate(n, { opacity: [0, 1], y: [24, 0], scale: [0.96, 1] }, { type: 'spring', stiffness: 420, damping: 30 });
        else if (n.matches('[role="menu"], [role="listbox"], .ui-menu, .p-menu')) animate(n, { opacity: [0, 1], scale: [0.96, 1], y: [-6, 0] }, { duration: 0.22, ease: IN });
      });
    }));
    watchPop.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'hidden'] });

    // Every button presses in a little and springs back (Material's pressed state, with Motion's spring).
    const PRESS = '.btn, button, .sc-tab, .sc-reach-btn, .niec-nav a, a.btn, [role="tab"], [role="menuitem"]';
    document.addEventListener('pointerdown', (e) => {
      const b = e.target.closest && e.target.closest(PRESS);
      if (!b || b.disabled || b.closest('#sheet, .ag-root, table.sheet')) return;
      animate(b, { scale: 0.96 }, { duration: 0.1, ease: 'easeOut' });
      const up = () => { animate(b, { scale: 1 }, { type: 'spring', stiffness: 700, damping: 17 }); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
      addEventListener('pointerup', up); addEventListener('pointercancel', up);
    }, { passive: true });

    // Cards in grids (Universities, Partners, the Dashboard tiles) rise in as they come into view.
    const GRID = '.uni-card, .us-card, .ov-kpi, .bp-card, .dq-card, .ev-card, .td-card';
    const seenGrid = new WeakSet();
    const watchGrid = (root) => {
      const list = [...(root.querySelectorAll ? root.querySelectorAll(GRID) : [])].filter((c) => !seenGrid.has(c));
      if (!list.length) return;
      list.forEach((c) => seenGrid.add(c));
      M.inView(list, (el) => { animate(el, { opacity: [0, 1], y: [16, 0], scale: [0.98, 1] }, { duration: 0.45, ease: IN }); }, { margin: '0px 0px -40px 0px' });
    };
    watchGrid(document);
    new MutationObserver((recs) => recs.forEach((r) => r.addedNodes.forEach((n) => { if (n.nodeType === 1) watchGrid(n.matches && n.matches(GRID) ? n.parentElement || n : n); }))).observe(document.body, { childList: true, subtree: true });

    // The student card sheet over a page (card-drawer.js asks for these): it slides in from the right and slides out again.
    kit.sheetIn = (drawer, back) => {
      if (back) animate(back, { opacity: [0, 1] }, { duration: 0.3, ease: IN });
      return animate(drawer, { x: ['100%', '0%'] }, { type: 'spring', stiffness: 260, damping: 32, mass: 0.9 });
    };
    kit.sheetOut = (drawer, back) => {
      if (back) animate(back, { opacity: 0 }, { duration: 0.2, ease: OUT });
      return animate(drawer, { x: '100%' }, { duration: 0.22, ease: OUT });
    };
  }
})();
