// The top of the Partners list (answer 87, the owner, 11 Dec 2026: design A2 of the canvas "Partners, a professional redesign"), on
// Universities, B2B partners and Agents (Apply through keeps its own page). Over the title the intake shown ("Jan Intake 2027"); beside
// the title a switch of the intakes (the shown intake sheets, as the portal lists them), which opens on the season worked now (answer
// 73, IntakeWindow.workedSheet); under the title one panel at a glance: Active partners (universities, B2B, agents), Students placed
// (with a university partner, in the intake shown), Visas (of those), To complete (partners still lacking an agreement, a login,
// campuses or contacts), and beside it a small chart of the intake's students by university partner. The rows of the list follow the
// intake chosen (direct-page.js, b2b-page.js). Admin and the Manager only, as Partners (answer 72); read only, nothing is stored.
//
//   PartnersOverview.ready            a promise of the figures (null when they cannot be read: the list then shows every intake)
//   PartnersOverview.season()         the intake sheet chosen ("Jan Intake 2027"), or ''
//   PartnersOverview.onSeason(fn)     fn(name) whenever another intake is chosen
//   PartnersOverview.missing(kind, id)   what that partner still lacks (['Agreement', 'Login', ...])
(function () {
  if (new URLSearchParams(location.search).get('backup')) return; // an earlier backup, read only: the list as it was
  const main = document.querySelector('main');
  if (!main) return;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; };
  const num = (n) => (window.Portal && window.Portal.number ? window.Portal.number(n || 0) : String(n || 0));
  const many = (n, one, more) => `${num(n)} ${n === 1 ? one : more}`;
  const peek = (url) => (window.NiecSession && window.NiecSession.peekEarly ? window.NiecSession.peekEarly(url) : null);
  const get = (url) => (peek(url) || fetch(url, { cache: 'no-store' })).then((r) => (r && r.ok ? r.json() : null)).catch(() => null);
  // "Jan Intake 2027" -> "Jan 2027" for the switch; "April/May 2027" stays.
  const short = (name) => String(name || '').replace(/\s*\bIntake\b\s*/i, ' ').replace(/\s+/g, ' ').trim();

  let chosen = '';
  const listeners = [];
  let glance = null;
  let lists = { direct: [], b2b: [], agents: [] };

  // The glance is this file's own early answer: taken (fetch uses it up); the lists are the pages' own: only looked at.
  const own = (url) => fetch(url, { cache: 'no-store' }).then((r) => (r && r.ok ? r.json() : null)).catch(() => null);
  const ready = Promise.all([own('/api/partners-glance'), get('/api/direct'), get('/api/b2b'), get('/api/agents')]).then(([g, d, b, a]) => {
    if (!g || !Array.isArray(g.seasons)) return null;
    glance = g;
    lists = { direct: Array.isArray(d) ? d : [], b2b: (b && b.partners) || [], agents: (a && a.partners) || [] };
    chosen = g.worked || (g.seasons.length ? g.seasons[g.seasons.length - 1].name : '');
    draw();
    return g;
  });

  const seasonOf = (name) => (glance ? glance.seasons.find((s) => s.name === name) : null) || { placed: 0, visas: 0, partners: [] };

  // The intakes in the switch: the shown sheets around the season worked now (at most four: the one before it, it and those after).
  function switchSeasons() {
    const all = glance.seasons.map((s) => s.name);
    const at = Math.max(0, all.indexOf(glance.worked));
    const from = Math.max(0, Math.min(at - 1, all.length - 4));
    return all.slice(from, from + 4);
  }

  let head = null; let eyebrow = null; let sw = null; let panel = null;
  function place() {
    const ph = main.querySelector('#listView .p-head') || main.querySelector('.p-head');
    if (!ph) return false;
    if (!eyebrow) {
      const words = ph.querySelector(':scope > div');
      eyebrow = el('span', 'pa-eyebrow');
      if (words) words.prepend(eyebrow);
      ph.classList.add('pa-titlebar');
      // The line under the title ("Who NIEC works with · ...") gives way to the panel, which says the same with its figures.
      const line = ph.querySelector(':scope > div > p, .pu-intro, #intro');
      if (line) line.classList.add('pa-line-hidden');
    }
    if (!sw) {
      sw = el('div', 'pa-season');
      sw.setAttribute('role', 'group');
      sw.setAttribute('aria-label', 'Intake');
      ph.append(sw);
    }
    if (!panel) {
      panel = el('section', 'pa-glance');
      panel.setAttribute('aria-label', 'At a glance');
      ph.after(panel);
    }
    head = ph;
    return true;
  }

  function figure(label, value, sub, tone) {
    const d = el('div', 'pa-fig');
    d.append(el('span', 'pa-fig-label', label), el('b', `pa-fig-value${tone ? ` is-${tone}` : ''}`, num(value)), el('span', 'pa-fig-sub', sub));
    return d;
  }

  function draw() {
    if (!glance || !place()) return;
    eyebrow.textContent = chosen;
    sw.replaceChildren(...switchSeasons().map((name) => {
      const b = el('button', 'pa-season-btn', short(name));
      b.type = 'button';
      b.title = name;
      b.setAttribute('aria-pressed', String(name === chosen));
      b.addEventListener('click', () => { if (name === chosen) return; chosen = name; draw(); listeners.forEach((fn) => { try { fn(name); } catch (e) { /* one page's drawing never stops the others */ } }); });
      return b;
    }));
    const working = (list) => list.filter((p) => p && p.status !== 'Ended');
    const active = (list) => list.filter((p) => p && p.status === 'Active').length;
    const nU = active(lists.direct); const nB = active(lists.b2b); const nA = active(lists.agents);
    const s = seasonOf(chosen);
    // To complete: the working partners that still lack something; under it the thing most often missing.
    const miss = glance.missing || {};
    const kinds = { direct: working(lists.direct), b2b: working(lists.b2b), agents: working(lists.agents) };
    let lacking = 0; const what = {};
    Object.entries(kinds).forEach(([k, list]) => list.forEach((p) => {
      const m = (miss[k] || {})[p.id] || [];
      if (m.length) lacking += 1;
      m.forEach((w) => { what[w] = (what[w] || 0) + 1; });
    }));
    const WORDS = { Agreement: ['agreement not uploaded', 'agreements not uploaded'], Login: ['login not saved', 'logins not saved'], Campuses: ['university with no campuses', 'universities with no campuses'], Contacts: ['partner with no contacts', 'partners with no contacts'] };
    const top = Object.entries(what).sort((a, b) => b[1] - a[1])[0];
    const todoSub = top ? `${num(top[1])} ${WORDS[top[0]][top[1] === 1 ? 0 : 1]}` : 'nothing missing';
    const figs = el('div', 'pa-figs');
    figs.append(
      figure('Active partners', nU + nB + nA, [many(nU, 'university', 'universities'), `${num(nB)} B2B`, many(nA, 'agent', 'agents')].join(' · ')),
      figure('Students placed', s.placed, 'with a university partner'),
      figure('Visas', s.visas, 'through university partners', 'green'),
      figure('To complete', lacking, todoSub, lacking ? 'amber' : ''),
    );
    // The chart: the three busiest university partners of the intake, the rest as "Others (n)".
    const chart = el('div', 'pa-chart');
    chart.append(el('span', 'pa-chart-title', 'Students by university partner'));
    const parts = s.partners || [];
    if (!parts.length) chart.append(el('p', 'pa-chart-none', `No students with a university partner in ${chosen} yet.`));
    else {
      const rows = parts.slice(0, 3).map((p) => ({ name: p.name, n: p.students }));
      const rest = parts.slice(3);
      if (rest.length) rows.push({ name: `Others (${rest.length})`, n: rest.reduce((a, p) => a + p.students, 0), others: true });
      const max = Math.max(...rows.map((r) => r.n), 1);
      const g = el('div', 'pa-chart-rows');
      g.setAttribute('role', 'list');
      rows.forEach((r) => {
        const name = el('span', 'pa-chart-name', r.name); name.title = r.name;
        const track = el('span', 'pa-chart-track');
        const bar = el('span', `pa-chart-bar${r.others ? ' is-others' : ''}`); bar.style.width = `${Math.max(3, Math.round((r.n / max) * 100))}%`;
        track.append(bar);
        const row = el('div', 'pa-chart-row'); row.setAttribute('role', 'listitem'); row.setAttribute('aria-label', `${r.name}: ${many(r.n, 'student', 'students')}`);
        row.append(name, track, el('b', 'pa-chart-n', num(r.n)));
        g.append(row);
      });
      chart.append(g);
    }
    panel.replaceChildren(figs, chart);
  }

  window.PartnersOverview = {
    ready,
    season: () => chosen,
    onSeason: (fn) => { listeners.push(fn); },
    missing: (kind, id) => ((glance && glance.missing && glance.missing[kind]) || {})[id] || [],
    seasons: () => (glance ? glance.seasons.map((s) => s.name) : []),
    worked: () => (glance ? glance.worked : ''),
  };
})();
