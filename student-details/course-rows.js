// Courses as a compact list (version 1.6, the owner, 4 Dec 2026, answer 28): one row per course, like a well-made table in Google's
// Material look, instead of a big card each. Used on a university's page (university-page.js, under level headings) and in the
// course search of the list (universities-page.js), so a course looks the same wherever it is found.
//
//   Course (a link to the university's own page for it, in a new tab, when the sitemap reading found one; its level under it; "Asks
//   more" when it asks more than its level's general entry requirement) | Starts | Length | Campus | Tuition fee | Scholarship |
//   Apply by (Closed, Closing soon) | Share and Shortlist
//
// On a phone the row folds into three short lines. Everything is put on the page as text, never as HTML.
//
//   window.CourseRows.table(label, rows)   a group of rows (role table) with its column names for screen readers
//   window.CourseRows.head()               the column names as one line (shown in the toolbar that stays at the top)
//   window.CourseRows.row(c)               one row from { name, link, level, starts, length, campus, fee, scholarship, scholarshipFull,
//                                          applyBy, state: 'closed' | 'soon' | '', more: [[label, text]], actions }
(function () {
  const COLS = [['course', 'Course'], ['starts', 'Starts'], ['length', 'Length'], ['campus', 'Campus'], ['fee', 'Tuition fee'], ['sch', 'Scholarship'], ['by', 'Apply by'], ['acts', '']];
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  const OUT = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

  // "36 months" -> "3 years", "42 months" -> "3 years 6 months".
  const years = (d) => {
    const m = /^(\d+)\s*months?$/i.exec(String(d || '').trim());
    if (!m || +m[1] < 12) return String(d || '');
    const y = Math.floor(+m[1] / 12); const r = +m[1] % 12;
    return `${y} year${y === 1 ? '' : 's'}${r ? ` ${r} month${r === 1 ? '' : 's'}` : ''}`;
  };
  // A course's name without the partner's code at its end: "(NN41)", "(CID921)".
  const cleanName = (n) => String(n || '').replace(/\s*\((?:CID)?[A-Z]{1,4}\d{1,4}[A-Z]{0,2}\)/g, '').replace(/\s{2,}/g, ' ').trim();
  // "£2,000/- per year", "upto £5,000", "Gross Fee £16,020": written plainly.
  const tidyMoney = (v) => String(v || '').split('\n').map((x) => x.trim()).filter(Boolean)[0] || '';
  const plain = (v) => tidyMoney(v).replace(/\/-/g, '').replace(/\bupto\b/gi, 'Up to').replace(/^gross fee:?\s*/i, '').replace(/^scholarships?\s*(of|:|-)?\s*/i, '').replace(/\s{2,}/g, ' ').trim();

  function head() {
    const h = el('div', 'cr-head');
    h.setAttribute('aria-hidden', 'true');
    COLS.forEach(([k, label]) => h.append(el('span', `cr-c cr-${k}`, label)));
    return h;
  }
  function table(label, rows) {
    const t = el('div', 'cr-table');
    t.setAttribute('role', 'table');
    t.setAttribute('aria-label', label);
    const names = el('div', 'cr-sr');
    names.setAttribute('role', 'row');
    COLS.forEach(([, name]) => { const c = el('span', '', name || 'Actions'); c.setAttribute('role', 'columnheader'); names.append(c); });
    t.append(names, ...rows);
    return t;
  }
  function cell(k, value, title) {
    const c = el('div', `cr-c cr-${k}`);
    c.setAttribute('role', 'cell');
    if (value instanceof Node) c.append(value);
    else if (value) c.textContent = value;
    else { c.textContent = 'Not given'; c.classList.add('is-none'); }
    if (title) c.title = title;
    return c;
  }
  function row(c) {
    const r = el('div', 'cr-row' + (c.state === 'closed' ? ' is-closed' : ''));
    r.setAttribute('role', 'row');
    const words = el('div', 'cr-words');
    const name = el(c.link ? 'a' : 'span', 'cr-name', cleanName(c.name));
    if (c.link) {
      name.href = c.link; name.target = '_blank'; name.rel = 'noopener';
      name.title = 'The university\'s own page for this course (opens in a new tab)';
      // The last word and the "opens in a new tab" mark stay on one line, so the mark never sits alone.
      const words = cleanName(c.name).split(' ');
      const last = el('span', 'cr-last', words.pop());
      const i = el('span', 'cr-out'); i.innerHTML = OUT; last.append(i); // a fixed drawing written here
      name.textContent = words.length ? `${words.join(' ')} ` : '';
      name.append(last);
    }
    words.append(name);
    const sub = el('div', 'cr-sub');
    if (c.level) sub.append(el('span', 'cr-level', c.level));
    (c.tags || []).forEach((t) => { const s = el('span', `cr-tag ${t.cls || ''}`.trim(), t.text); if (t.title) s.title = t.title; sub.append(s); });
    let detail = null;
    if (c.more && c.more.length) {
      const text = c.more.map(([k, v]) => `${k}: ${v}`).join('\n');
      const more = el('button', 'cr-more', 'Asks more');
      more.type = 'button';
      more.title = text;
      more.setAttribute('aria-expanded', 'false');
      detail = el('div', 'cr-detail');
      detail.hidden = true;
      c.more.forEach(([k, v]) => { const line = el('div', 'cr-detail-line'); line.append(el('b', '', k), el('span', '', v)); detail.append(line); });
      more.addEventListener('click', () => { detail.hidden = !detail.hidden; more.setAttribute('aria-expanded', String(!detail.hidden)); });
      sub.append(more);
    }
    if (sub.children.length) words.append(sub);
    r.append(cell('course', words));
    r.append(cell('starts', c.starts), cell('length', years(c.length)), cell('campus', c.campus));
    r.append(cell('fee', plain(c.fee), c.fee && plain(c.fee) !== c.fee ? c.fee : ''));
    const sch = plain(c.scholarship);
    // A long scholarship is shown by its amount ("£6,000"), the whole of it when the pointer rests on it.
    const lead = sch.split(/\s*\(|\.\s|;\s/)[0].trim();
    const short = sch.length <= 30 ? sch : lead && lead.length <= 30 ? `${lead}...` : `${sch.slice(0, 28).trim()}...`;
    r.append(cell('sch', short, c.scholarshipFull || (short !== sch ? sch : '')));
    const by = el('div', 'cr-by');
    if (c.applyBy) by.append(el('span', 'cr-date', c.applyBy));
    if (c.state === 'closed') by.append(el('span', 'cr-state is-closed', 'Closed'));
    else if (c.state === 'soon') by.append(el('span', 'cr-state is-soon', 'Closing soon'));
    r.append(cell('by', by.children.length ? by : ''));
    const acts = cell('acts', c.actions || el('span'));
    acts.classList.add('no-print');
    r.append(acts);
    if (detail) r.append(detail);
    r.dataset.name = `${c.name} ${c.campus || ''}`.toLowerCase();
    return r;
  }
  // Whether a date has passed or is near: 'closed' (passed), 'soon' (14 days or fewer), or ''.
  function stateOf(days) {
    if (typeof days !== 'number') return '';
    return days < 0 ? 'closed' : days <= 14 ? 'soon' : '';
  }

  window.CourseRows = { head, table, row, stateOf, years, cleanName, plain };
})();
