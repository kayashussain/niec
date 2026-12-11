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
//   window.CourseRows.row(c)               one row from { name, link, level, starts, length, lengthFull, campus, fee, scholarship, scholarshipFull,
//                                          applyBy, byNote, state: 'closed' | 'soon' | '', more: [[label, text]], entry, route, actions }
//   11 Dec 2026 (Universities, Courses): `entry` the entry requirement in short ("IELTS 6.0 (5.5) · 2:2 degree"), `route` the partner
//   NIEC applies through (Admin and the Manager only; the server gives it to no one else), `byNote` the words for a course with no
//   apply-by date that is not closed ("Open · no deadline given").
(function () {
  const COLS = [['course', 'Course'], ['starts', 'Starts'], ['length', 'Length'], ['campus', 'Campus'], ['fee', 'Tuition fee'], ['sch', 'Scholarship'], ['by', 'Apply by'], ['acts', '']];
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  const OUT = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

  // How a course's length, name and money are written: fact-present.js, the one place for every page and Share.
  const F = window.FactPresent;
  const years = F.courseYears;
  const cleanName = F.cleanCourseName;
  const plain = F.plainMoney;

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
      name.title = `${cleanName(c.name)}: the university's own page for this course (opens in a new tab)`; // the whole name, where a row shows two lines of it
      // The last word and the "opens in a new tab" mark stay on one line, so the mark never sits alone.
      const words = cleanName(c.name).split(' ');
      const last = el('span', 'cr-last', words.pop());
      const i = el('span', 'cr-out'); i.innerHTML = OUT; last.append(i); // a fixed drawing written here
      name.textContent = words.length ? `${words.join(' ')} ` : '';
      name.append(last);
    }
    if (!c.link) name.title = cleanName(c.name);
    words.append(name);
    const sub = el('div', 'cr-sub');
    if (c.level) sub.append(el('span', 'cr-level', c.level));
    (c.tags || []).forEach((t) => { const s = el('span', `cr-tag ${t.cls || ''}`.trim(), t.text); if (t.title) s.title = t.title; sub.append(s); });
    if (c.entry) { const e = el('span', 'cr-entry', c.entry); e.title = `Entry requirement: ${c.entry}`; sub.append(e); }
    if (c.route) { const t = el('span', 'cr-route', `Via ${c.route}`); t.title = `NIEC applies through ${c.route}`; sub.append(t); }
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
    r.append(cell('starts', c.starts), cell('length', years(c.length), c.lengthFull || ''), cell('campus', c.campus));
    // A long fee or scholarship is shown by its amount ("£6,000..."), the whole of it when the pointer rests on it. Version 1.6, fix
    // round 2: the fee too, now that a course with no fee of its own shows its level's ("£21,000 (the flyer figure). £19,000 to ...").
    const shortOf = (t) => { const lead = t.split(/\s*\(|\.\s|;\s/)[0].trim(); return t.length <= 30 ? t : lead && lead.length <= 30 ? `${lead}...` : `${t.slice(0, 28).trim()}...`; };
    const fee = plain(c.fee);
    // A range in few words (the owner, 5 Dec 2026): "Ranges from £16,950 to £18,700" is shown as "£16,950 to £18,700".
    const feeShort = shortOf(fee.replace(/^(?:ranges?\s+from|from)\s+(?=£)/i, ''));
    r.append(cell('fee', feeShort, feeShort !== fee ? fee : (c.fee && fee !== c.fee ? c.fee : '')));
    // A scholarship is shown by its amount: what names it before the amount ("All IY1 courses: £1,500", "Pre-Masters: £2,500") is in the
    // whole text on hover (fix round 1: a pathway college's rows took three lines for it). Never when what is before the amount says it
    // is the fee left to pay ("Net Tuition Fee after scholarship: £14,000") or names a route of an "IFP or IY1" degree: that figure is
    // not the scholarship (fix round 2 of the review of task D), so the text is shortened as it is, the whole on hover.
    const sch = plain(c.scholarship);
    const label = /^([^£\n]{2,60}?):\s*(?=£)/.exec(sch);
    // A line whose amount is the scholarship's own ("All Foundation courses: 3,000 discount (Fees after schl: 13000)") shows that amount
    // (F.scholarshipAmount), not the first 28 letters, which cut the figure.
    const amount = /^(?:IFP|IY1)\b/.test(sch) ? '' : F.scholarshipAmount(sch);
    const short = amount || shortOf(label && !/\b(?:after|net|fees?)\b|^(?:IFP|IY1)\b/i.test(label[1]) ? sch.slice(label[0].length) : sch);
    r.append(cell('sch', short, c.scholarshipFull || (short !== sch ? sch : '')));
    const by = el('div', 'cr-by');
    if (c.applyBy) by.append(el('span', 'cr-date', c.applyBy));
    else if (c.byNote && c.state !== 'closed') by.append(el('span', 'cr-date is-open', c.byNote));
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

  window.CourseRows = { head, table, row, stateOf };
})();
