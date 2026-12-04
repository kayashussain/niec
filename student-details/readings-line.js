// Data readings on Universities (version 1.6, D4; the owner, answer 31), for Admin only: one small line under the page title, "Data
// readings: all fine" or "Data readings: 1 needs attention", that opens a window with each live reading (the Thursday partner refresh,
// the Navitas toolkit, the course page links and the course page check): whether it works, its last run and last good run, and for a
// reading that stopped working what happened, since when and what to do. ?readings=1 (the bell's notification, the email's link)
// opens the window at once. Nothing here changes anything: the readings run by themselves (readings-health.js on the server).
(function () {
  if (new URLSearchParams(location.search).get('backup')) return;
  const P = window.Portal;
  if (!P) return;
  const { el } = P;
  const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Never');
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
        list.append(row);
      });
      const foot = el('div', 'p-dialog-foot');
      const ok = el('button', 'btn btn-primary', 'Close'); ok.type = 'button'; ok.addEventListener('click', () => close());
      foot.append(ok);
      body.append(list, foot);
    }, { wide: true });
  }

  fetch('/api/readings', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((data) => {
    if (!data || !Array.isArray(data.readings)) return; // not Admin: nothing is shown
    const head = document.querySelector('.page-head > div') || document.querySelector('.page-head');
    if (!head) return;
    const bad = data.readings.filter((r) => r.state === 'failing').length;
    const line = el('button', `rd-line${bad ? ' is-bad' : ''}`);
    line.type = 'button';
    line.append(el('span', 'rd-dot'), el('span', '', `Data readings: ${bad ? `${bad} need${bad === 1 ? 's' : ''} attention` : 'all fine'}`));
    line.title = 'The live readings that bring data into Universities';
    line.addEventListener('click', () => details(data));
    head.append(line);
    if (new URLSearchParams(location.search).get('readings') === '1') details(data);
  }).catch(() => { /* the page works without it */ });
})();
