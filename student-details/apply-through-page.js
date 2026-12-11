// Apply through (the owner, 20 and 21 Nov 2026; answer 87 C, 11 Dec 2026): every university and international college on Apply through,
// one row each, with each partner's commission for the intake chosen side by side (GET /api/apply-through/compare, one answer for the
// whole table: apply-through-compare.js), the best rate of the row marked, and a star in each partner's cell: the filled star is the
// partner the place is applied through. A click on another star asks first, in the portal's own question window ("Apply to X through Y
// instead of Z?"); only Yes saves, through the same save as before (POST /api/apply-through/:id: the same rights, the same Activity line,
// the same Last changed). Nothing changes by itself. Admin and the Manager only (the server sends nothing to anyone else).
(function () {
  const $ = (id) => document.getElementById(id);
  const { el, api, when } = window.Portal;
  const STAR = 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z';
  let data = null; // the compare answer
  let canChange = false;
  let type = 'university';
  let show = 'all';
  const level = () => $('atcLevel').value;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  function say(text, error) { const m = $('msg'); m.textContent = text || ''; m.className = 'p-msg' + (error ? ' error' : ''); }

  // Whether a better rate than the chosen partner's exists in a row, at a level (the best marked by the server, compared like with like).
  function better(row, L) {
    const bests = Object.keys(row.cells).filter((k) => row.cells[k].v && row.cells[k].v[L] && row.cells[k].v[L].best);
    return bests.length > 0 && Boolean(row.chosen) && !bests.includes(row.chosen);
  }
  const colName = (key) => { const c = data.columns.find((x) => x.key === key); return c ? c.name : ''; };
  // The name a row's partner goes by: a column's partner, or the place's own route for Direct.
  const partnerOf = (row, key) => (key === 'direct' ? row.cells.direct.partner : colName(key));
  const chosenName = (row) => (row.chosen ? partnerOf(row, row.chosen) : row.partner);

  function head() {
    const tr = $('atcHeadRow');
    const first = el('th', 'atc-uni', type === 'college' ? 'International college' : 'University');
    first.scope = 'col';
    tr.replaceChildren(first, ...data.columns.map((c) => {
      const th = el('th', 'atc-col');
      th.scope = 'col';
      th.title = c.name + (c.hasTable ? '' : ' (no commission table for this intake)');
      th.append(el('span', 'atc-col-name', c.short));
      if (!c.hasTable) th.append(el('span', 'atc-col-sub', 'no table'));
      return th;
    }));
  }

  function rateNode(s) {
    const box = el('span', 'atc-rate');
    if (!s || s.t === 'none') { box.append(el('span', 'atc-none', 'No rate saved')); return box; }
    if (s.t === 'text') { box.append(el('span', 'atc-text', s.text)); return box; }
    const line = el('span', 'atc-line');
    if (s.t === 'one' && s.shape === 'ladder') {
      const lad = el('span', 'atc-ladder');
      s.steps.forEach((x) => { const st = el('span', 'atc-step'); st.append(el('span', 'atc-step-who', x.who), el('b', 'atc-step-rate', x.rate)); lad.append(st); });
      line.append(lad);
    } else if (s.t === 'range' && s.parts && s.parts.length > 1) {
      // A percentage and a fixed amount together: both shown, one under the other (never compared with a single unit).
      const both = el('span', 'atc-both');
      s.parts.forEach((x) => both.append(el('b', 'atc-val', x)));
      line.append(both);
    } else {
      line.append(el('b', 'atc-val', s.text));
      if (s.fixed) line.append(el('span', 'atc-unit', 'fixed'));
    }
    if (s.best) line.append(el('span', 'atc-best', 'Best'));
    box.append(line);
    if (s.rest) box.append(el('span', 'atc-rest', s.rest));
    return box;
  }

  function cellOf(row, key) {
    const cell = row.cells[key];
    if (!cell) { const td = el('td', 'atc-no', 'Not offered'); return td; }
    const L = level();
    const s = cell.v && cell.v[L];
    const chosen = row.chosen === key;
    const td = el('td', 'atc-c' + (chosen ? ' is-chosen' : '') + (s && s.best ? ' is-best' : ''));
    if (s && s.title) td.title = s.title;
    const inner = el('div', 'atc-in');
    const words = el('span', 'atc-words');
    words.append(rateNode(s));
    if (cell.via) words.append(el('span', 'atc-via', `via ${cell.via}`));
    inner.append(words);
    const partner = partnerOf(row, key);
    const star = el('button', 'atc-star');
    star.type = 'button';
    star.setAttribute('aria-pressed', String(chosen));
    star.setAttribute('aria-label', chosen ? `Apply through ${partner} (chosen)` : `Apply through ${partner}`);
    star.title = chosen ? `${row.name} is applied through ${partner}${row.changedBy ? ` (changed by ${row.changedBy}, ${when(row.changedAt)})` : ''}` : (canChange ? `Apply to ${row.name} through ${partner}` : '');
    star.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" stroke-width="1.6" aria-hidden="true"><path d="${STAR}"></path></svg>`;
    if (!canChange) star.disabled = true;
    else star.addEventListener('click', () => choose(row, key, star));
    inner.append(star);
    td.append(inner);
    return td;
  }

  function subWords(row) {
    const out = [];
    if (row.levels > 0) out.push(plural(row.levels, 'level', 'levels'));
    else if (row.allLevels) out.push('all levels');
    if (row.offeredBy === 1) out.push('offered by one partner');
    if (!out.length) out.push('no rate saved');
    return out.join(' · ');
  }

  function draw() {
    if (!data) return;
    const words = $('atcFind').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const L = level();
    const of = (t) => data.rows.filter((r) => r.type === t);
    $('nUni').textContent = of('university').length;
    $('nCol').textContent = of('college').length;
    const found = of(type).filter((r) => {
      if (!words.length) return true;
      const text = [r.name, ...Object.keys(r.cells).map((k) => partnerOf(r, k))].join(' ').toLowerCase();
      return words.every((w) => text.includes(w));
    });
    const betterRows = found.filter((r) => better(r, L));
    const oneRows = found.filter((r) => r.offeredBy === 1);
    $('atcAll').textContent = found.length;
    $('atcBetter').textContent = betterRows.length;
    $('atcOne').textContent = oneRows.length;
    const list = show === 'better' ? betterRows : show === 'one' ? oneRows : found;
    head();
    if (!list.length) {
      const td = el('td', 'atc-empty', words.length ? 'Nothing matches that search.' : show === 'better' ? 'The star is on the best rate in every row.' : show === 'one' ? 'No place here is offered by one partner only.' : 'No place in this list yet.');
      td.colSpan = data.columns.length + 1;
      const tr = el('tr'); tr.append(td); $('rows').replaceChildren(tr);
      return;
    }
    $('rows').replaceChildren(...list.map((r) => {
      const tr = el('tr');
      tr.dataset.id = r.id;
      const th = el('th', 'atc-uni');
      th.scope = 'row';
      const name = el('span', 'atc-uni-in');
      name.append(el('b', 'atc-uni-name', r.name), el('span', 'atc-uni-sub', subWords(r)));
      th.append(name);
      tr.append(th, ...data.columns.map((c) => cellOf(r, c.key)));
      return tr;
    }));
  }

  function foot() {
    const parts = (data.stats.partners || []).filter((p) => !p.direct && p.rows).map((p) => `${p.partner} ${p.matched} of ${p.rows}`);
    $('atcFoot').textContent = data.intake
      ? `Rates from each partner's saved commission table for ${data.intake}. Rates matched to a place in this list: ${parts.join(', ') || 'none'}. Pointing at a rate shows it as written.`
      : 'No partner has a commission table saved yet: upload one on the partner (Commission structure by intake) to compare rates here.';
  }

  // The table fills the window under the tools, so its header row and the university column stay in sight while it scrolls.
  function fit() {
    const wrap = $('atcWrap');
    let top = 0;
    for (let n = wrap; n; n = n.offsetParent) top += n.offsetTop;
    const below = ($('atcFoot').offsetHeight || 0) + 40;
    wrap.style.maxHeight = `max(320px, calc(100vh / var(--sr360-z, 1) - ${Math.round(top + below)}px))`;
  }

  async function choose(row, key, star) {
    if (row.chosen === key) { say(`${row.name} is already applied through ${partnerOf(row, key)}.`); return; }
    const partner = partnerOf(row, key);
    const current = chosenName(row) || 'no partner';
    const yes = await window.NiecUI.confirm(`Universities and Add application will use ${partner} for ${row.name}. Students already applied keep their partner.`, {
      title: `Apply to ${row.name} through ${partner} instead of ${current}?`, confirmText: 'Yes, change', cancelText: 'Cancel',
    });
    if (!yes) return;
    star.disabled = true;
    try {
      const saved = await api(`/api/apply-through/${encodeURIComponent(row.id)}`, { partner });
      row.chosen = key;
      row.partner = saved.partner;
      row.changedBy = saved.changedBy;
      row.changedAt = saved.changedAt;
      say(`Saved: ${row.name} is applied through ${partner}.`);
      draw();
      const again = document.querySelector(`#rows tr[data-id="${CSS.escape(row.id)}"] .atc-star[aria-pressed="true"]`);
      if (again) again.focus();
    } catch (err) {
      star.disabled = false;
      say(err.message, true);
    }
  }

  function intakes() {
    const pick = $('atcIntake');
    pick.replaceChildren(...(data.intakes.length ? data.intakes : ['No tables yet']).map((n) => { const o = el('option', '', n); o.value = data.intakes.length ? n : ''; return o; }));
    pick.value = data.intake || '';
    pick.disabled = data.intakes.length < 2;
    const lv = $('atcLevel');
    const was = lv.value;
    lv.replaceChildren(...[['', 'All levels (range)'], ...data.levels.map((l) => [l, l])].map(([v, w]) => { const o = el('option', '', w); o.value = v; return o; }));
    lv.value = data.levels.includes(was) ? was : '';
  }

  async function load(intake) {
    const url = '/api/apply-through/compare' + (intake ? `?intake=${encodeURIComponent(intake)}` : '');
    data = await api(url);
    intakes();
    foot();
    draw();
    fit();
  }

  $('tabs').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-type]');
    if (!b) return;
    type = b.dataset.type;
    [...$('tabs').children].forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    draw();
  });
  $('atcShow').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-show]');
    if (!b) return;
    show = b.dataset.show;
    [...$('atcShow').children].forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    draw();
  });
  $('atcFind').addEventListener('input', draw);
  $('atcLevel').addEventListener('change', draw);
  $('atcIntake').addEventListener('change', () => { load($('atcIntake').value).catch((err) => say(err.message, true)); });
  window.addEventListener('resize', () => { if (data) fit(); });

  // The list (its count also feeds the Partners switch) and the comparison, asked together.
  Promise.all([api('/api/apply-through'), load('')]).then(([d]) => {
    canChange = Boolean(d.canChange);
    if (!canChange) $('chip').hidden = false;
    if (window.PartnersSwitch) window.PartnersSwitch.update(d);
    draw();
    fit();
  }).catch((err) => {
    const td = el('td', 'atc-empty', err.message);
    const tr = el('tr'); tr.append(td); $('rows').replaceChildren(tr);
  });
})();
