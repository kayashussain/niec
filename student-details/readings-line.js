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
(function () {
  if (new URLSearchParams(location.search).get('backup')) return;
  const P = window.Portal;
  if (!P) return;
  const { el } = P;
  const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\bSept\b/, 'Sep') : 'Never');
  const WORD = { ok: 'Working', failing: 'Needs attention', waiting: 'Not run yet', off: 'Switched off' };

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
        } else if (r.lastError && r.state !== 'ok') row.append(el('p', 'rd-text', `Last try: ${r.lastError}`));
        // "Try again now" (the owner, 10 Dec 2026): after a login was corrected on its B2B card, Admin reads the partners at once
        // instead of waiting for the next Thursday. Asked first; the result shows here when the reading ends.
        // Read now (11 Dec 2026, the owner: "make it strong"): the same button when the reading works, so Admin can read the partners at
        // once (for example for the April/May intake) instead of waiting for Thursday. Asked first; Activity says who started it.
        if (r.id === 'partners' && r.state !== 'off') {
          const failing = r.state === 'failing';
          const again = el('button', 'btn rd-again', failing ? 'Try again now' : 'Read now');
          again.type = 'button';
          const said = el('p', 'rd-text rd-again-note');
          said.hidden = true;
          again.addEventListener('click', async () => {
            const ok = failing
              ? await window.NiecUI.confirm('Read the partners again now, with the logins saved on their B2B cards? Correct the login on the card first: each wrong sign-in counts against the partner account.', { title: 'Try the partner refresh again?', confirmText: 'Try again now' })
              : await window.NiecUI.confirm('Read the partners now (Real Dreams through Route2Uni, and Adventus), with the logins saved on their B2B cards? It takes about 20 minutes; Universities keeps what it has until the reading ends, and Activity records that you started it.', { title: 'Read the partners now?', confirmText: 'Read now' });
            if (!ok) return;
            again.disabled = true;
            said.hidden = false;
            said.textContent = 'Reading the partners… this can take a few minutes.';
            try {
              const res = await fetch('/api/readings/partners/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
              const a = await res.json().catch(() => ({}));
              if (!res.ok) throw new Error(a.error || 'The reading could not be started. Try again in a moment.');
              if (a.alreadyRunning) said.textContent = 'A reading of the partners was already going (started before your press); its result shows here when it ends.';
            } catch (e) { again.disabled = false; said.textContent = e.message; return; }
            // The run's end is told by a lastRun different from the one shown when pressed (the server's clock, not this computer's).
            const before = r.lastRun || '';
            const t0 = Date.now();
            const poll = async () => {
              if (!again.isConnected) return; // the window was closed
              let now = null;
              try { const d = await (await fetch('/api/readings', { cache: 'no-store' })).json(); now = (d.readings || []).find((x) => x.id === 'partners'); } catch (e) { /* asked again */ }
              if (now && now.lastRun && now.lastRun !== before) {
                again.disabled = false;
                said.textContent = now.state === 'ok' ? 'Done: the partners were read and the reading works again.' : `It did not work: ${(now.problem && now.problem.text) || now.lastError || 'see Activity.'}`;
                if (now.state === 'ok') again.hidden = true;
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
  const setCount = (line, n) => { line.hidden = !n; line.lastChild.textContent = `Possible duplicates (${n})`; };

  fetch('/api/readings', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((data) => {
    if (!data || !Array.isArray(data.readings)) return; // not Admin: nothing is shown
    const head = document.querySelector('.page-head > div') || document.querySelector('.page-head');
    if (!head) return;
    const bad = data.readings.filter((r) => r.state === 'failing').length;
    // All fine: a quiet "Data readings" (no dot, no figures; the owner, 6 Dec 2026: behind-the-scenes information is not shown), only so
    // Admin can open the window and press Read now (11 Dec 2026).
    const line = el('button', `rd-line${bad ? ' is-bad' : ' is-quiet'}`);
    line.type = 'button';
    if (bad) line.append(el('span', 'rd-dot'));
    line.append(el('span', '', bad ? `Data readings: ${bad} need${bad === 1 ? 's' : ''} attention` : 'Data readings'));
    line.title = 'The live readings that bring data into Universities';
    line.addEventListener('click', () => details(data));
    head.append(line);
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
  }).catch(() => { /* the page works without it */ });
})();
