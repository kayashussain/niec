// Data readings on Universities (version 1.6, D4; the owner, answer 31), for Admin only: one small line under the page title, "Data
// readings: all fine" or "Data readings: 1 needs attention", that opens a window with each live reading (the Thursday partner refresh,
// the Navitas toolkit, the course page links and the course page check): whether it works, its last run and last good run, and for a
// reading that stopped working what happened, since when and what to do. ?readings=1 (the bell's notification, the email's link)
// opens the window at once. Nothing here changes anything: the readings run by themselves (readings-health.js on the server).
//
// Version 1.6 (D2; the owner, answer 30: one name per university): beside it, "Possible duplicates (n)" when two pages look like the
// same university by the one name rule (uni-names.js). Its window shows each pair side by side, the page added first marked as the one kept,
// and Merge; Merge asks first, then keeps the page added first, fills only its empty places from the other, keeps both names, and removes the
// other page. Nothing is merged by itself.
//
// Coverage (11 Dec 2026, the owner: "we have to go very aggressive onto the April May intake"): beside it, for Admin and the Manager,
// "Coverage" opens a window that says at once whether each intake is full: the universities with courses, with a page naming the intake
// only and with nothing; the courses, open, and those without a fee, an entry requirement or an apply-by date (with the universities to
// fill first); each partner reading's courses per intake, its last reading and the change since the daily backup taken before the last
// partner reading; the possible duplicates. Read only (GET /api/facts/coverage, course-list.js).
(function () {
  if (new URLSearchParams(location.search).get('backup')) return;
  const P = window.Portal;
  if (!P) return;
  const { el } = P;
  const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\bSept\b/, 'Sep') : 'Never');
  const WORD = { ok: 'Working', check: 'Working, to check', failing: 'Needs attention', waiting: 'Not run yet', off: 'Switched off' };

  function details(data) {
    P.dialog('Data readings', (body, close) => {
      body.append(el('p', 'rd-intro', 'The readings that bring data into Universities by themselves. When one stops working, Admin gets a notification and one email to the office mailbox; Universities keeps what was read last.'));
      if (!data.mail) body.append(el('p', 'rd-intro rd-nomail', 'The office mailbox is not set up (Users, email settings), so problems come as notifications only.'));
      const list = el('div', 'rd-list');
      data.readings.forEach((r) => {
        const row = el('section', `rd-row is-${r.state}`);
        const head = el('div', 'rd-head');
        head.append(el('h3', 'rd-name', r.name), el('span', `rd-state is-${r.state}`, WORD[r.state] || r.state));
        row.append(head, el('p', 'rd-what', r.what));
        const facts = el('dl', 'rd-facts');
        const fact = (k, v) => { const d = el('div'); d.append(el('dt', '', k), el('dd', '', v)); facts.append(d); };
        fact('Last run', when(r.lastRun));
        fact('Last good run', when(r.lastGood));
        if (r.problem) fact('Since', when(r.problem.since));
        row.append(facts);
        if (r.problem) {
          // Each problem on its own, with its own since, when the reading has more than one (fix round 1: one partner's missing login
          // and another's refused login are two problems).
          const items = Array.isArray(r.problem.items) && r.problem.items.length > 1 ? r.problem.items : [r.problem];
          items.forEach((x) => {
            const p = el('div', 'rd-problem');
            p.append(el('p', 'rd-text', items.length > 1 ? `Since ${when(x.since)}: ${x.text}` : x.text));
            if (x.todo) { const t = el('p', 'rd-todo'); t.append(el('b', '', 'What to do: '), document.createTextNode(x.todo)); p.append(t); }
            row.append(p);
          });
        } else if (r.lastError && r.state !== 'ok' && r.state !== 'check') row.append(el('p', 'rd-text', `Last try: ${r.lastError}`));
        // A reading that worked but left something to check (11 Dec 2026: a partner listing far fewer courses for a university, merged
        // course by course): each on its own line, never as "stopped working".
        if (r.warning && Array.isArray(r.warning.items)) {
          r.warning.items.forEach((x) => {
            const p = el('div', 'rd-problem rd-check');
            p.append(el('p', 'rd-text', x.text));
            if (x.todo) { const t = el('p', 'rd-todo'); t.append(el('b', '', 'To check: '), document.createTextNode(x.todo)); p.append(t); }
            row.append(p);
          });
        }
        // "Try again now" (the owner, 10 Dec 2026): after a login was corrected on its B2B card, Admin reads the partners at once
        // instead of waiting for the next Thursday. Asked first; the result shows here when the reading ends.
        // Read now (11 Dec 2026, the owner: "make it strong"): the same button when the reading works, so Admin can read the partners at
        // once (for example for the April/May intake) instead of waiting for Thursday. Asked first; Activity says who started it.
        // The Navitas toolkit too (11 Dec 2026, the April/May measure: the colleges' May/June intake comes with the toolkit's next
        // reading, Monday or Thursday): Read now reads the sheet at once. Asked first; Activity says who started it.
        const RUN = {
          partners: { path: '/api/readings/partners/run', title: 'Read the partners now?', text: 'Read the partners now (Real Dreams through Route2Uni, and Adventus), with the logins saved on their B2B cards? It takes about 20 minutes; Universities keeps what it has until the reading ends, and Activity records that you started it.', going: 'Reading the partners… this can take a few minutes.', already: 'A reading of the partners was already going (started before your press); its result shows here when it ends.', done: 'Done: the partners were read and the reading works again.' },
          sic: { path: '/api/readings/sic/run', title: 'Read Study Info Centre now?', text: 'Read every UK course of Study Info Centre now, with the connection made on its partner page? It takes a few minutes (a page every second or two); Universities keeps what it has until the reading ends, only empty places are filled and universities it alone lists are added. Activity records that you started it.', going: 'Reading Study Info Centre… this takes a few minutes.', already: 'A reading of Study Info Centre was already going; its result shows here when it ends.', done: 'Done: Study Info Centre was read.' },
          navitas: { path: '/api/readings/navitas/run', title: 'Read the Navitas toolkit now?', text: 'Read the Navitas product toolkit now (the shared Google Sheet), as on Monday and Thursday? It takes under a minute; the Navitas colleges keep what they have until the reading ends, and Activity records that you started it.', going: 'Reading the Navitas toolkit…', already: 'A reading of the Navitas toolkit was already going; its result shows here when it ends.', done: 'Done: the Navitas toolkit was read.' },
        }[r.id];
        if (RUN && r.state !== 'off') {
          const failing = r.state === 'failing';
          const again = el('button', 'btn rd-again', failing ? 'Try again now' : 'Read now');
          again.type = 'button';
          const said = el('p', 'rd-text rd-again-note');
          said.hidden = true;
          again.addEventListener('click', async () => {
            const ok = failing && r.id === 'partners'
              ? await window.NiecUI.confirm('Read the partners again now, with the logins saved on their B2B cards? Correct the login on the card first: each wrong sign-in counts against the partner account.', { title: 'Try the partner refresh again?', confirmText: 'Try again now' })
              : await window.NiecUI.confirm(RUN.text, { title: RUN.title, confirmText: failing ? 'Try again now' : 'Read now' });
            if (!ok) return;
            again.disabled = true;
            said.hidden = false;
            said.textContent = RUN.going;
            try {
              const res = await fetch(RUN.path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
              const a = await res.json().catch(() => ({}));
              if (!res.ok) throw new Error(a.error || 'The reading could not be started. Try again in a moment.');
              if (a.alreadyRunning) said.textContent = RUN.already;
            } catch (e) { again.disabled = false; said.textContent = e.message; return; }
            // The run's end is told by a lastRun different from the one shown when pressed (the server's clock, not this computer's).
            const before = r.lastRun || '';
            const t0 = Date.now();
            const poll = async () => {
              if (!again.isConnected) return; // the window was closed
              let now = null;
              try { const d = await (await fetch('/api/readings', { cache: 'no-store' })).json(); now = (d.readings || []).find((x) => x.id === r.id); } catch (e) { /* asked again */ }
              if (now && now.lastRun && now.lastRun !== before) {
                again.disabled = false;
                said.textContent = (now.state === 'ok' || now.state === 'check') ? RUN.done : `It did not work: ${(now.problem && now.problem.text) || now.lastError || 'see Activity.'}`;
                if (now.state === 'ok' || now.state === 'check') again.hidden = true;
                return;
              }
              if (Date.now() - t0 > 15 * 60000) { again.disabled = false; said.textContent = 'Still reading; open Data readings again later to see the result.'; return; }
              setTimeout(poll, 5000);
            };
            setTimeout(poll, 3000);
          });
          const bar = el('div', 'rd-again-bar');
          bar.append(again, said);
          row.append(bar);
        }
        list.append(row);
      });
      const foot = el('div', 'p-dialog-foot');
      const ok = el('button', 'btn btn-primary', 'Close'); ok.type = 'button'; ok.addEventListener('click', () => close());
      foot.append(ok);
      body.append(list, foot);
    }, { wide: true });
  }

  // The pairs of pages that look like one university, each with Merge (after a confirm).
  let pairs = []; // the pairs still to look at (a merge takes its pair, and any other pair of the page removed, away)
  function duplicates(line) {
    P.dialog('Possible duplicates', (body, close) => {
      body.append(el('p', 'rd-intro', 'These pages look like the same university by their names. Merge keeps the page added first, fills only its empty places from the other (nothing written is replaced), keeps both names so either finds it, and removes the other page. The students\' options and application tasks on the other page move to the page kept.'));
      const list = el('div', 'rd-list');
      const side = (u, kept) => {
        const box = el('div', `dup-page${kept ? ' is-kept' : ''}`);
        const name = el('a', 'dup-name', u.name);
        name.href = '/universities?u=' + encodeURIComponent(u.id);
        name.target = '_blank';
        name.rel = 'noopener';
        box.append(el('span', 'dup-role', kept ? 'Kept (added first)' : 'Merged into it'), name);
        const facts = el('dl', 'rd-facts');
        const fact = (k, v) => { if (!v && v !== 0) return; const d = el('div'); d.append(el('dt', '', k), el('dd', '', String(v))); facts.append(d); };
        fact('City', u.city);
        fact('Courses', u.courses);
        fact('Intakes', (u.intakes || []).join(', '));
        fact('Read from', u.source);
        fact('Last changed', when(u.updatedAt) + (u.updatedBy ? ` by ${u.updatedBy}` : ''));
        box.append(facts);
        return box;
      };
      const draw = (rows) => {
        list.replaceChildren();
        if (!rows.length) list.append(el('p', 'rd-intro', 'No possible duplicates are left.'));
        rows.forEach((pair) => {
          const row = el('section', 'rd-row dup-row');
          const pages = el('div', 'dup-pages');
          pages.append(side(pair.keep, true), side(pair.drop, false));
          const go = el('button', 'btn dup-merge', 'Merge');
          go.type = 'button';
          go.addEventListener('click', async () => {
            // Fix round 1: what happens to a page the Navitas toolkit reads is said before Admin decides. Fix round 2: a kept page that
            // is not the toolkit's own only has its empty places filled by the toolkit (navitas-toolkit.js syncToolkit).
            const kit = pair.keep.toolkit
              ? ` The Navitas toolkit reads this college: its readings keep writing the figures, courses and dates of "${pair.keep.name}", as before.`
              : pair.drop.toolkit
                ? ` The Navitas toolkit reads this college: from its next reading (Monday or Thursday) it only fills what "${pair.keep.name}" leaves empty and keeps the intakes' dates as read (a date the team corrected stays); nothing written on the page is replaced. "${pair.keep.name}" keeps its name; the toolkit's name stays as one of its other names.`
                : '';
            const ok = await window.NiecUI.confirm(`Merge "${pair.drop.name}" into "${pair.keep.name}"? The page added first is kept and only its empty places are filled from the other; the students' options and application tasks on the other page move to it, and the other page is then removed.${kit}`, { title: 'Merge these two pages?', confirmText: 'Merge' });
            if (!ok) return;
            go.disabled = true;
            let answer = null;
            try { const r = await fetch('/api/facts/merge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keep: pair.keep.id, drop: pair.drop.id, confirmed: true }) }); answer = await r.json().catch(() => null); if (!r.ok) throw new Error((answer && answer.error) || 'The two could not be merged: the server did not answer. Try again in a moment.'); } catch (e) { go.disabled = false; window.NiecUI.toast(e.message, { type: 'error' }); return; }
            window.NiecUI.toast(`Merged into ${pair.keep.name}.`);
            pairs = pairs.filter((x) => x !== pair && x.keep.id !== pair.drop.id && x.drop.id !== pair.drop.id);
            setCount(line, pairs.length);
            draw(pairs);
          });
          row.append(pages, go);
          list.append(row);
        });
      };
      draw(pairs);
      const foot = el('div', 'p-dialog-foot');
      const ok = el('button', 'btn btn-primary', 'Close'); ok.type = 'button'; ok.addEventListener('click', () => close());
      foot.append(ok);
      body.append(list, foot);
    }, { wide: true });
  }
  // ---- Coverage ----
  const fmt = (n) => Number(n || 0).toLocaleString('en-GB');
  const dayOf = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\bSept\b/, 'Sep') : '');
  function coverage() {
    P.dialog('Coverage', (body, close) => {
      body.append(el('p', 'rd-intro', 'Is each intake full? What Universities has for each intake now, where it comes from, and what is still to fill. Nothing here changes anything.'));
      const box = el('div', 'cv-box');
      box.append(el('p', 'rd-intro', 'Counting...'));
      body.append(box);
      const foot = el('div', 'p-dialog-foot');
      const ok = el('button', 'btn btn-primary', 'Close'); ok.type = 'button'; ok.addEventListener('click', () => close());
      foot.append(ok);
      body.append(foot);
      fetch('/api/facts/coverage', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('The coverage could not be counted. Try again in a moment.')))).then((c) => {
        box.replaceChildren(...coverageParts(c));
      }).catch((e) => { box.replaceChildren(el('p', 'rd-text', e.message)); });
    }, { wide: true });
  }
  function table(label, head, rows) {
    const t = el('table', 'cv-table');
    t.setAttribute('aria-label', label);
    const thead = el('thead'); const tr = el('tr');
    head.forEach((h, i) => { const th = el('th', i ? 'cv-n' : '', h); th.scope = 'col'; tr.append(th); });
    thead.append(tr);
    const tbody = el('tbody');
    rows.forEach((r) => { const row = el('tr', r.cls || ''); r.cells.forEach((v, i) => { const td = el(i ? 'td' : 'th', i ? 'cv-n' : ''); if (!i) td.scope = 'row'; if (v instanceof Node) td.append(v); else td.textContent = v; if (r.warn && r.warn.includes(i)) td.classList.add('is-warn'); row.append(td); }); tbody.append(row); });
    t.append(thead, tbody);
    return t;
  }
  // A university whose page names the intake with no course list (11 Dec 2026, "go deep on the intake"): its page, the university's own
  // website, and the question for the partner NIEC applies through, written for Admin to send from their own email (a mailto link opens
  // their mail app with it; nothing is sent by itself) or to copy into WhatsApp.
  const question = (u, i) => `Hello${u.partner ? ` ${u.partner} team` : ''},\n\nCould you please share the ${i.title} course list for ${u.name}: the courses open for ${i.title}, their start months, application deadlines, tuition fees and entry requirements?\n\nThank you,\nNIEC`;
  function askList(i) {
    const ul = el('ul', 'cv-list cv-ask');
    i.namedList.forEach((u) => {
      const li = el('li', 'cv-ask-row');
      const name = el('a', 'cv-ask-name', u.name);
      name.href = '/universities?u=' + encodeURIComponent(u.id) + '&intake=' + encodeURIComponent(i.code);
      name.target = '_blank'; name.rel = 'noopener';
      li.append(name, el('span', 'cv-muted', u.partner ? ` · through ${u.partner}` : ' · no partner chosen'));
      const acts = el('span', 'cv-ask-acts');
      if (u.website) { const w = el('a', 'cv-act', "Check the university's page"); w.href = u.website; w.target = '_blank'; w.rel = 'noopener'; acts.append(w); }
      if (u.email) {
        const m = el('a', 'cv-act', `Ask ${u.partner || 'the partner'}`);
        m.href = `mailto:${encodeURIComponent(u.email).replace(/%40/g, '@')}?subject=${encodeURIComponent(`${i.title} course list: ${u.name}`)}&body=${encodeURIComponent(question(u, i))}`;
        m.title = `Opens your email with the question to ${u.email}; you send it yourself.`;
        acts.append(m);
      }
      const copy = el('button', 'cv-act', u.email ? 'Copy the question' : `Copy the question${u.partner ? ` for ${u.partner}` : ''}`);
      copy.type = 'button';
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(question(u, i)); copy.textContent = 'Copied'; } catch (e) { copy.textContent = 'Could not copy'; }
        setTimeout(() => { copy.textContent = u.email ? 'Copy the question' : `Copy the question${u.partner ? ` for ${u.partner}` : ''}`; }, 2000);
      });
      acts.append(copy);
      li.append(acts);
      ul.append(li);
    });
    return ul;
  }
  function coverageParts(c) {
    const out = [];
    out.push(el('h3', 'cv-h', 'By intake'));
    const most = Math.max(1, ...c.intakes.map((i) => i.withCourses)); // an intake with under half the universities of the fullest is marked
    out.push(table('Universities and courses by intake', ['Intake', 'With courses', 'Naming it only', 'Nothing', 'Courses', 'Open', 'No fee', 'No entry requirement', 'No apply-by date'],
      c.intakes.map((i) => ({ cells: [i.title, fmt(i.withCourses), fmt(i.named), fmt(i.none), fmt(i.courses), fmt(i.open), fmt(i.noFee), fmt(i.noEntry), fmt(i.noDate)], warn: [i.withCourses < most / 2 ? 1 : -1, i.noFee ? 6 : -1, i.noEntry ? 7 : -1, i.noDate ? 8 : -1] }))));
    out.push(el('p', 'cv-note', `Out of ${fmt(c.universities)} universities. "Naming it only": the university's page names a start month of the intake but no course list was read (shown on Universities with "course list not given"). "Nothing": no course and no start month of the intake.`));
    c.intakes.forEach((i) => {
      const d = el('details', 'cv-more');
      const sum = el('summary', '', `${i.title}: what to fill`);
      d.append(sum);
      if (i.gaps.length) {
        d.append(el('p', 'cv-sub', `Still missing after every partner was read, per university (${fmt(i.gaps.length)}), most first`));
        const ul = el('ul', 'cv-list');
        i.gaps.forEach((g) => { const li = el('li'); const a = el('a', '', g.name); a.href = '/universities?u=' + encodeURIComponent(g.id) + '&intake=' + encodeURIComponent(i.code); a.target = '_blank'; a.rel = 'noopener'; li.append(a, el('span', 'cv-muted', ` · ${[g.noFee ? `${fmt(g.noFee)} without a fee` : '', g.noEntry ? `${fmt(g.noEntry)} without an entry requirement` : '', g.noDate ? `${fmt(g.noDate)} without an apply-by date` : ''].filter(Boolean).join(', ')} (of ${fmt(g.courses)}${g.from ? `; read from ${g.from}` : ''})`)); ul.append(li); });
        d.append(ul);
      }
      if (i.namedList.length) { d.append(el('p', 'cv-sub', `Naming ${i.title} with no course list (${fmt(i.namedList.length)}): ask the partner or check the university's page`)); d.append(askList(i)); }
      if (i.noneList.length) { d.append(el('p', 'cv-sub', `Nothing for ${i.title} (${fmt(i.noneList.length)})`)); d.append(el('p', 'cv-names', i.noneList.map((u) => u.name).join(', '))); }
      out.push(d);
    });
    out.push(el('h3', 'cv-h', 'By partner reading'));
    const codes = c.intakes.map((i) => i.code);
    const change = (p, code) => { const n = p.change ? p.change[code] : null; return n ? ` (${n > 0 ? '+' : ''}${fmt(n)})` : ''; };
    out.push(table('Courses by partner reading and intake', ['Read from', 'Universities', 'Last read', ...c.intakes.map((i) => i.title)],
      c.partners.map((p) => ({ cells: [p.fills ? `${p.partner} (fills gaps)` : p.partner, fmt(p.universities), p.lastRead ? `${dayOf(p.lastRead)}${p.partner === 'Apply Board' ? ' (cannot be read now: robot check)' : ''}` : (p.partner === 'Own page' ? 'Typed or from its website' : 'Not read'), ...codes.map((k) => fmt(p.courses[k]) + change(p, k))], warn: codes.map((k, n) => (p.partner !== 'Own page' && !p.courses[k] ? 3 + n : -1)) }))));
    const notes = [];
    if (c.lastRun) notes.push(`Last partner reading: ${dayOf(c.lastRun.at)}${c.lastRun.by === 'admin' ? ' (started by Admin)' : ''}, ${c.lastRun.ok ? 'worked' : 'did not work'}: ${fmt(c.lastRun.read)} universities updated, ${fmt(c.lastRun.kept)} kept as they were.`);
    if (c.since) notes.push(`In brackets: the change since the daily backup of ${dayOf(c.since)}, taken before that reading.`);
    notes.push('A page is counted under the partner it is read from first; the others only fill its gaps. A partner marked "fills gaps" (Study Info Centre) is counted again on the pages of other partners it filled, with its own courses there.');
    out.push(el('p', 'cv-note', notes.join(' ')));
    out.push(el('p', 'cv-note', c.duplicates ? `Possible duplicates: ${fmt(c.duplicates)} pairs of pages look like one university (see "Possible duplicates" beside Coverage).` : 'Possible duplicates: none.'));
    return out;
  }
  const setCount = (line, n) => { line.hidden = !n; line.lastChild.textContent = `Possible duplicates (${n})`; };

  fetch('/api/readings', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((data) => {
    if (!data || !Array.isArray(data.readings)) return; // not Admin: nothing is shown
    const head = document.querySelector('.page-head > div') || document.querySelector('.page-head');
    if (!head) return;
    const bad = data.readings.filter((r) => r.state === 'failing').length;
    const toCheck = data.readings.filter((r) => r.state === 'check').length;
    // All fine: a quiet "Data readings" (no dot, no figures; the owner, 6 Dec 2026: behind-the-scenes information is not shown), only so
    // Admin can open the window and press Read now (11 Dec 2026).
    const line = el('button', `rd-line${bad ? ' is-bad' : ' is-quiet'}`);
    line.type = 'button';
    if (bad) line.append(el('span', 'rd-dot'));
    line.append(el('span', '', bad ? `Data readings: ${bad} need${bad === 1 ? 's' : ''} attention` : toCheck ? `Data readings: read, ${toCheck} to check` : 'Data readings'));
    line.title = 'The live readings that bring data into Universities';
    line.addEventListener('click', () => details(data));
    head.append(line);
    const cov = el('button', 'rd-line cv-line is-quiet');
    cov.type = 'button';
    cov.append(el('span', '', 'Coverage'));
    cov.title = 'Is each intake full: universities, courses and what is still to fill';
    cov.addEventListener('click', coverage);
    head.append(cov);
    pairs = Array.isArray(data.duplicates) ? data.duplicates : [];
    if (pairs.length) {
      const dup = el('button', 'rd-line dup-line');
      dup.type = 'button';
      dup.append(el('span', 'rd-dot'), el('span', '', ''));
      setCount(dup, pairs.length);
      dup.title = 'Pages that look like the same university';
      dup.addEventListener('click', () => duplicates(dup));
      head.append(dup);
    }
    if (new URLSearchParams(location.search).get('readings') === '1') details(data);
    if (new URLSearchParams(location.search).get('coverage') === '1') coverage();
  }).catch(() => { /* the page works without it */ });
})();
