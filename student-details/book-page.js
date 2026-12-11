// The student's booking page (the owner, 22 Nov 2026; mock-team-api.js on the server). No login.
//
//   /book/<name>       pick a day and a free slot, write your name, email and phone, and book. The confirmation shows the Teams link.
//   /booking/<code>    the booking from the email: its time and Teams link, Change the time (the same picker) and Cancel.
//
// It shows nothing but the free times of one Mock Team person, and the student's own booking.
(function () {
  const view = document.getElementById('view');
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const slug = ((location.pathname.match(/\/book\/([A-Za-z0-9-]{3,40})\/?$/) || [])[1] || '').toLowerCase();
  const token = (location.pathname.match(/\/booking\/([A-Za-z0-9_-]{20,40})$/) || [])[1] || '';

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v === false || v == null) return;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'value') e.value = v;
      else e.setAttribute(k, v === true ? '' : v);
    });
    kids.flat().forEach((c) => { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return e;
  }
  async function call(url, body) {
    const res = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `The booking could not be sent (error ${res.status}). Please try again in a moment.`);
    return json;
  }
  // "Cancel your mock interview?" as the canvas's short question (Bookings' "Are you sure?": the title, one sentence, an outlined
  // button and a red one), not the browser's own grey box (night review round 2, 7 Dec 2026). Escape, the outlined button or a click
  // outside keeps the booking.
  function ask() {
    return new Promise((done) => {
      const keep = h('button', { type: 'button', class: 'bk-plain' }, 'Keep it');
      const yes = h('button', { type: 'button', class: 'bk-go bk-go-danger' }, 'Cancel the mock');
      const box = h('dialog', { class: 'bk-ask', 'aria-labelledby': 'bk-ask-title' },
        h('h2', { id: 'bk-ask-title' }, 'Cancel your mock interview?'),
        h('p', {}, 'You can book another time from the same link whenever you are ready.'),
        h('div', { class: 'bk-ask-actions' }, keep, yes));
      let answer = false;
      const end = (v) => { answer = v; if (box.open) box.close(); };
      keep.addEventListener('click', () => end(false));
      yes.addEventListener('click', () => end(true));
      box.addEventListener('click', (e) => { if (e.target === box) end(false); });
      box.addEventListener('close', () => { box.remove(); done(answer); });
      document.body.append(box);
      box.showModal();
      keep.focus();
    });
  }
  // The canvas mark (board K4, approved 6 Dec 2026): a green square with "SR" and the name beside it, in place of the picture logo.
  const logo = () => h('div', { class: 'bk-logo' }, h('span', { class: 'bk-mark', 'aria-hidden': 'true' }, 'SR'), h('span', { class: 'bk-brand' }, 'Student Recruit 360'));
  // The board's line icons.
  const icon = (d) => {
    const s = h('span', { class: 'bk-ic', 'aria-hidden': 'true' });
    s.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
    return s;
  };

  // The picker: a month calendar with the days that have free slots, the free times of the chosen day, then the form.
  function picker(info, { onBook, form = true, button = 'Book', onStale, keep = {} }) {
    const days = info.days || [];
    const byDay = new Map(days.map((d) => [d.day, d]));
    let chosenDay = days[0] ? days[0].day : '';
    let chosenTime = '';
    let month = chosenDay ? chosenDay.slice(0, 7) : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kathmandu' }).slice(0, 7);
    const wrap = h('div', { class: 'bk-picker' });
    const cal = h('section', { class: 'bk-cal', 'aria-label': 'Pick a day' });
    const times = h('section', { class: 'bk-times', 'aria-label': 'Pick a time' });
    const drawCal = () => {
      cal.replaceChildren();
      const [y, m] = month.split('-').map(Number);
      const first = new Date(Date.UTC(y, m - 1, 1));
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const months = [...new Set(days.map((d) => d.day.slice(0, 7)))];
      const prev = h('button', { type: 'button', class: 'bk-nav', 'aria-label': 'The month before', disabled: months.indexOf(month) <= 0, onclick: () => { month = months[months.indexOf(month) - 1]; drawCal(); } }, icon('M15 6l-6 6 6 6'));
      const next = h('button', { type: 'button', class: 'bk-nav', 'aria-label': 'The month after', disabled: months.indexOf(month) === -1 || months.indexOf(month) >= months.length - 1, onclick: () => { month = months[months.indexOf(month) + 1]; drawCal(); } }, icon('M9 6l6 6-6 6'));
      cal.append(h('div', { class: 'bk-cal-head' }, h('h2', {}, 'Pick a day'), h('div', { class: 'bk-month' }, prev, h('span', {}, `${MONTHS[m - 1]} ${y}`), next)));
      const grid = h('div', { class: 'bk-grid', role: 'grid' });
      DOW.forEach((d) => grid.append(h('span', { class: 'bk-dow', role: 'columnheader' }, d)));
      for (let i = 0; i < first.getUTCDay(); i += 1) grid.append(h('span', { class: 'bk-blank' }));
      for (let d = 1; d <= last; d += 1) {
        const iso = `${month}-${String(d).padStart(2, '0')}`;
        const free = byDay.has(iso);
        grid.append(h('button', { type: 'button', class: `bk-day${free ? ' is-free' : ''}${iso === chosenDay ? ' is-on' : ''}`, disabled: !free, 'aria-pressed': String(iso === chosenDay), 'aria-label': free ? `${byDay.get(iso).label}, free` : `${d}, no free time`,
          onclick: () => { chosenDay = iso; chosenTime = ''; drawCal(); drawTimes(); } }, String(d)));
      }
      cal.append(grid, h('p', { class: 'bk-tz' }, 'Times are in Nepal time.'));
    };
    const drawTimes = () => {
      times.replaceChildren();
      go.disabled = !chosenTime; // Book is greyed until a time is chosen
      if (!chosenTime) go.textContent = 'Choose a time'; // says why it is grey; no stale day and time either
      const d = byDay.get(chosenDay);
      times.append(h('h2', {}, d ? d.label.replace(/ \d{4}$/, '') : 'No free time'));
      if (!d) { times.append(h('p', { class: 'bk-dim' }, 'There is no free time just now. Please ask the consultancy.')); return; }
      d.times.forEach((t) => times.append(h('button', { type: 'button', class: `bk-time${t.time === chosenTime ? ' is-on' : ''}`, 'aria-pressed': String(t.time === chosenTime), onclick: () => { chosenTime = t.time; drawTimes(); go.textContent = `${button} ${d.label.replace(/ \d{4}$/, '')}, ${t.label}`; } }, t.label)));
    };
    const name = h('input', { id: 'bkName', autocomplete: 'name', maxlength: '80' });
    const email = h('input', { id: 'bkEmail', type: 'email', autocomplete: 'email', maxlength: '120' });
    const phone = h('input', { id: 'bkPhone', type: 'tel', autocomplete: 'tel', maxlength: '30', placeholder: '98XXXXXXXX' });
    name.value = keep.name || ''; email.value = keep.email || ''; phone.value = keep.phone || ''; // what was typed stays when the times are refreshed
    // A box nobody sees or reaches with the keyboard: a program that fills in every field fills this one too, and the server then
    // books nothing. Moved off the screen rather than hidden, since such programs skip hidden fields. Its name is no usual one, so
    // the browser's autofill leaves it alone.
    const trap = h('input', { id: 'bkLeave', name: 'bk-leave-empty', autocomplete: 'off', tabindex: '-1' });
    const trapBox = h('div', { 'aria-hidden': 'true' }, h('label', { for: 'bkLeave' }, 'Leave this box empty'), trap);
    trapBox.style.cssText = 'position:absolute;left:-10000px;top:auto;width:1px;height:1px;overflow:hidden';
    const msg = h('p', { class: 'bk-msg', role: 'status' });
    const go = h('button', { type: 'button', class: 'bk-go' }, button);
    go.addEventListener('click', async () => {
      msg.textContent = '';
      if (!chosenTime) { msg.textContent = 'Pick a day and a time first.'; return; }
      if (form && !name.value.trim()) { msg.textContent = 'Please write your name.'; name.focus(); return; }
      if (form && !email.value.trim()) { msg.textContent = 'Please write your email address.'; email.focus(); return; }
      go.disabled = true; const was = go.textContent; go.textContent = 'Booking…';
      try { await onBook({ day: chosenDay, time: chosenTime, name: name.value, email: email.value, phone: phone.value, website: trap.value }); }
      catch (e) {
        msg.textContent = e.message; go.disabled = false; go.textContent = was;
        // A time that was just taken, or a booking that was just changed elsewhere: the page shows the real state instead of staying stuck.
        if (onStale && /no longer free|cancelled|just changed/i.test(e.message)) setTimeout(() => onStale(e, { name: name.value, email: email.value, phone: phone.value }), 1400);
      }
    });
    go.disabled = true; // greyed until a time is chosen (drawTimes sets it)
    drawCal(); drawTimes();
    wrap.append(h('div', { class: 'bk-two' }, cal, times));
    const foot = h('section', { class: 'bk-form' });
    if (form) {
      foot.append(
        h('label', { for: 'bkName' }, h('span', {}, 'Your name ', h('b', { 'aria-hidden': 'true' }, '*')), name),
        h('label', { for: 'bkEmail' }, h('span', {}, 'Email ', h('b', { 'aria-hidden': 'true' }, '*')), email),
        h('label', { for: 'bkPhone' }, h('span', {}, 'Phone (optional)'), phone), trapBox);
    }
    // The Book button on its own line at the right, under the fields (board K4).
    wrap.append(...(form ? [foot] : []), h('div', { class: 'bk-go-row' }, go), msg);
    return wrap;
  }

  function shell(withWho, minutes, ...content) {
    return h('div', { class: 'bk-card' },
      h('aside', { class: 'bk-about' }, logo(), h('p', { class: 'bk-dim' }, withWho), h('h1', {}, 'Mock interview'),
        h('p', { class: 'bk-meta' }, icon('M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2'), `${minutes || 30} minutes`), h('p', { class: 'bk-meta' }, icon('M3 7h12v10H3zM15 10l6-3v10l-6-3'), 'Online, Microsoft Teams'),
        h('p', { class: 'bk-dim' }, 'Practise for your University\'s credibility interview. Have your offer letter, passport and finance papers near you.')),
      h('div', { class: 'bk-main' }, ...content));
  }
  function done(b, emailed, title) {
    view.replaceChildren(h('div', { class: 'bk-card bk-done' },
      h('div', { class: 'bk-main' }, logo(), h('p', { class: 'bk-tick', 'aria-hidden': 'true' }, '✓'), h('h1', {}, title),
        h('dl', { class: 'bk-facts' },
          h('dt', {}, 'When'), h('dd', {}, `${b.dayLabel}, ${b.timeLabel} (${b.minutes} minutes, Nepal time)`),
          h('dt', {}, 'Where'), h('dd', {}, 'Microsoft Teams, online'),
          h('dt', {}, 'With'), h('dd', {}, b.with),
          ...(b.university ? [h('dt', {}, 'University'), h('dd', {}, b.university)] : []),
          ...(b.course ? [h('dt', {}, 'Course'), h('dd', {}, b.course)] : [])),
        b.teams ? h('a', { class: 'bk-go', href: b.teams, target: '_blank', rel: 'noopener' }, 'Join the mock in Teams') : null,
        h('p', { class: 'bk-dim' }, emailed === false ? 'Keep this page: it has your Teams link. Join 5 minutes early, with your camera on.' : 'We emailed you this with the Teams link. Join 5 minutes early, with your camera on.'))));
  }

  async function bookPage(keep = {}, notice = '') {
    let info;
    try { info = await call(`/api/book/${slug}`); } catch (e) { view.replaceChildren(h('div', { class: 'bk-card bk-done' }, h('div', { class: 'bk-main' }, logo(), h('h1', {}, 'This link is not open'), h('p', { class: 'bk-dim' }, e.message)))); return; }
    document.title = `Book a mock interview with ${info.with}`;
    view.replaceChildren(shell(info.with, info.minutes, picker(info, {
      keep, onStale: (e, kept) => bookPage(kept, `${e.message} The free times are updated.`),
      onBook: async (x) => {
        const r = await call(`/api/book/${slug}`, x);
        // No booking code back: the server did not take this booking (it looked filled in by a program).
        if (!r.token) { view.replaceChildren(h('div', { class: 'bk-card bk-done' }, h('div', { class: 'bk-main' }, logo(), h('h1', {}, 'Thank you'), h('p', { class: 'bk-dim' }, 'If your booking went through, you will get an email with the Teams link shortly. If no email comes, please contact the consultancy.')))); return; }
        history.replaceState(null, '', `/booking/${r.token}`); bookingPage(r.token, 'Your mock interview is booked', r.emailed);
      },
      button: 'Book',
    })));
    if (notice) { const m = view.querySelector('.bk-msg'); if (m) m.textContent = notice; }
  }

  async function bookingPage(tk = token, title = 'Your mock interview', emailed = false) {
    let r;
    try { r = await call(`/api/booking/${tk}`); } catch (e) { view.replaceChildren(h('div', { class: 'bk-card bk-done' }, h('div', { class: 'bk-main' }, logo(), h('h1', {}, 'Booking not found'), h('p', { class: 'bk-dim' }, e.message)))); return; }
    const b = r.booking;
    if (b.status !== 'booked') {
      view.replaceChildren(h('div', { class: 'bk-card bk-done' }, h('div', { class: 'bk-main' }, logo(), h('h1', {}, 'This booking is cancelled'),
        h('p', { class: 'bk-dim' }, `It was ${b.dayLabel}, ${b.timeLabel}.`), b.slug ? h('a', { class: 'bk-go', href: `/book/${b.slug}` }, 'Book another time') : null)));
      return;
    }
    done(b, emailed, title);
    const main = view.querySelector('.bk-main');
    if (!b.canChange) { main.append(h('p', { class: 'bk-dim' }, 'It is too close to the mock to change it now. Please contact the consultancy if you cannot come.')); return; }
    const change = h('button', { type: 'button', class: 'bk-plain' }, 'Change the time');
    const cancel = h('button', { type: 'button', class: 'bk-plain bk-danger' }, 'Cancel the booking');
    const msg = h('p', { class: 'bk-msg', role: 'status' });
    cancel.addEventListener('click', async () => {
      if (!(await ask())) return;
      cancel.disabled = true;
      try { await call(`/api/booking/${tk}/cancel`, {}); bookingPage(tk); } catch (e) { msg.textContent = e.message; cancel.disabled = false; }
    });
    change.addEventListener('click', async () => {
      let slots;
      try { slots = await call(`/api/booking/${tk}/slots`); } catch (e) { msg.textContent = e.message; return; }
      view.replaceChildren(shell(b.with, slots.minutes, h('p', { class: 'bk-dim bk-now' }, `Now: ${b.dayLabel}, ${b.timeLabel}`), h('button', { type: 'button', class: 'bk-plain', onclick: () => bookingPage(tk) }, 'Back to my booking'), picker(slots, {
        form: false, button: 'Move to',
        onStale: (e) => { if (/no longer free/i.test(e.message)) change.click(); else bookingPage(tk); },
        onBook: async (x) => { const out = await call(`/api/booking/${tk}/move`, { day: x.day, time: x.time }); history.replaceState(null, '', `/booking/${out.token}`); bookingPage(out.token, 'Your mock interview is moved'); },
      })));
    });
    main.append(h('div', { class: 'bk-actions' }, change, cancel), msg);
  }

  // Opened from an agent's Booking page (answer 76.4): the student's name, email and phone come in the address after #, which never
  // reaches the server, and only fill in the boxes; the student or agent still checks them and presses Book.
  const pre = (() => { try { const q = new URLSearchParams(location.hash.slice(1)); return { name: (q.get('name') || '').slice(0, 120), email: (q.get('email') || '').slice(0, 160), phone: (q.get('phone') || '').slice(0, 40) }; } catch (e) { return {}; } })();
  if (token) bookingPage(); else if (slug) bookPage(pre); else view.replaceChildren(h('p', {}, 'Not found'));
})();
