// Events and marketing: what was run to find students, where it ran, when, at what cost, and the students and visas it brought.
// Admin adds and changes them; the Manager reads. The list Admin uploads for an event (Excel or CSV) is the truth of who came from
// it: new students go into All Students at Inquiry tagged with it, students already on the sheet are found (phone or email) and
// tagged, and every line is shown for review before anything is saved. An event opens as its own view with its students, so the
// team can work through them (open the card, call, write the note).
(function () {
  const { el, h, api, field, number, dialog, day } = window.Portal;
  const $ = (id) => document.getElementById(id);
  const say = (t, e) => window.NiecUI.toast(t, { type: e ? 'error' : 'success' });
  const rupees = (n) => (n || n === 0 ? 'Rs ' + Number(n).toLocaleString('en-IN') : '');
  let data = null;
  let show = 'all';
  let open = null; // the event open in its own view
  let openedFrom = null; // what had the keyboard in the list when it was opened (given back on closing)
  let find = ''; // the words typed in the search box of the list
  // The intake shown (the owner, 17 Nov 2026: Events and marketing intake by intake, All as a choice): the id of an intake tab, or
  // 'all'. Answer 73 (the owner, 10 Dec 2026): it opens on the season worked now (the server's currentIntake, as every page with an
  // intake choice), not on the intake chosen last on this computer; the choice holds while the page stays open.
  const INTAKE_KEY = 'sr360EventsIntake';
  let intake = '';
  try { localStorage.removeItem(INTAKE_KEY); } catch (e) { /* nothing was kept */ }
  const intakeName = (id) => ((data && data.intakes) || []).find((x) => x.id === id)?.name || '';
  // The intake picker, filled from the server's list: each intake (the current one first) and All intakes last.
  function picker() {
    const sel = $('intake');
    const ids = (data.intakes || []).map((x) => x.id);
    if (intake !== 'all' && !ids.includes(intake)) intake = data.currentIntake && ids.includes(data.currentIntake) ? data.currentIntake : (ids[0] || 'all');
    sel.replaceChildren(...(data.intakes || []).map((x) => h('option', { value: x.id }, x.name)), h('option', { value: 'all' }, 'All intakes'));
    sel.value = intake;
  }

  // "5 Nov to 20 Nov 2026" when both days are in the same year, so the dates stay short.
  const ran = (a) => {
    if (!a.endDate || a.endDate === a.date) return day(a.date);
    const from = day(a.date);
    return a.date.slice(0, 4) === a.endDate.slice(0, 4) ? `${from.replace(/\s\d{4}$/, '')} to ${day(a.endDate)}` : `${from} to ${day(a.endDate)}`;
  };
  // A moment as its day here, written like every other date ("13 Sep 2026").
  const localDay = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : day(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); };
  // A cost paid in dollars or pounds, as typed and at what rate it was turned into rupees: "$500 at Rs 135.20 a dollar".
  const SIGN = { USD: '$', GBP: '\u00a3' };
  const UNIT = { USD: 'dollar', GBP: 'pound' };
  const paidIn = (a) => (a.costCurrency && a.costCurrency !== 'NPR' && a.costAmount ? `${SIGN[a.costCurrency]}${Number(a.costAmount).toLocaleString('en-US', { maximumFractionDigits: 2 })} at Rs ${Number(a.costRate).toFixed(2)} a ${UNIT[a.costCurrency]}` : '');
  // Students of an event still waiting for a follow-up: never contacted, or the next follow-up date has come.
  const waitOf = (a) => ((a.follow && a.follow.new) || 0) + ((a.follow && a.follow.due) || 0);
  const per = (cost, n) => (cost > 0 && n > 0 ? rupees(Math.round(cost / n)) : 'None yet');
  // The grey line under a name: where it ran and when.
  const where = (a, more) => [a.channel || 'Other', ...more].filter(Boolean).join(' \u00b7 ');
  function band(items) {
    const b = el('div', 'ev-band');
    b.style.setProperty('--n', String(items.length));
    items.forEach(([label, value, sub]) => { const d = el('div', 'ev-band-cell'); d.append(el('span', '', label), el('b', '', value)); if (sub) d.append(el('small', '', sub)); b.append(d); });
    return b;
  }
  // How an event's follow-up stands, in a word and a colour: never contacted first, then due, then all done.
  function followPill(a) {
    const fresh = (a.follow && a.follow.new) || 0; const due = (a.follow && a.follow.due) || 0;
    if (fresh) { const s = el('span', 'ev-fu bad', `${number(fresh)} not contacted`); if (due) s.title = `And ${number(due)} with the follow-up due`; return s; }
    if (due) return el('span', 'ev-fu warn', `${number(due)} follow-up due`);
    return a.leads ? el('span', 'ev-fu good', 'All followed up') : el('span', 'ev-fu quiet', 'No students yet');
  }
  // Board E1: the picture says where it ran. A hall or hotel is a building, our office or a college a talk at a screen, a campaign a
  // megaphone (blue), anything else a signpost; an older place keeps the calendar.
  const ICON = {
    Event: '<path d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4"/>',
    Marketing: '<path d="M3 10v4l11 5V5zM14 8a4 4 0 010 8"/>',
    Venue: '<path d="M3 21h18M5 21V10l7-5 7 5v11M9 21v-6h6v6"/>',
    Talk: '<path d="M4 5h16v11H4zM8 20h8M12 16v4"/>',
    Sign: '<path d="M12 3v18M5 6h12l2 3-2 3H5z"/>',
  };
  const iconOf = (a) => {
    if (a.kind === 'Marketing') return 'Marketing';
    const c = String(a.channel || '');
    if (/^Another venue/.test(c)) return 'Venue';
    if (c === 'Our office' || c === 'A college or school') return 'Talk';
    if (c === 'Other') return 'Sign';
    return 'Event';
  };
  const icon = (a) => { const s = el('span', `ev-ico${a.kind === 'Marketing' ? ' is-campaign' : ''}`); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[iconOf(a)]}</svg>`; return s; };
  // One event or campaign in the list (the design of 6 Dec 2026, "Events and marketing as it opens: one intake, compact list"): a
  // row with what and where, when, its cost, how far its students got and who still waits for a follow-up. The name opens it, and so
  // does a click anywhere on the row.
  function eventRow(a) {
    const r = el('tr', 'ev-row');
    const go = () => { const from = document.activeElement; window.NiecUI.swap(() => { openEvent(a.id, { focus: true }); window.scrollTo({ top: 0 }); openedFrom = from; }); };
    const name = el('td');
    const wrap = el('div', 'ev-namecell');
    const words = el('div', 'ev-namewords');
    const sub = [a.kind === 'Marketing' ? 'Campaign' : 'Event', a.channel || 'Other', a.place, intake === 'all' ? (a.intakeName || 'No intake yet') : ''].filter(Boolean).join(' · ');
    const sl = el('span', 'ev-sub', sub);
    sl.title = sub;
    words.append(h('button', { type: 'button', class: 'ev-name', title: a.name, onclick: (e) => { e.stopPropagation(); go(); } }, a.name), sl);
    wrap.append(icon(a), words);
    name.append(wrap);
    const pct = a.leads ? Math.round(((a.applied || 0) / a.leads) * 100) : 0;
    const applied = el('td', 'num');
    const ap = el('div', 'ev-appl');
    const bar = el('i'); bar.style.setProperty('--w', `${pct}%`);
    ap.append(el('b', '', number(a.applied || 0)), bar, el('span', '', a.leads ? `${pct}%` : ''));
    applied.append(ap);
    const cells = [
      name,
      el('td', 'ev-when-cell', a.date ? ran(a) : 'No date'),
      el('td', `num${a.cost ? '' : ' none'}`, a.cost ? rupees(a.cost) : 'Not entered'),
      el('td', 'num strong', number(a.leads || 0)),
      applied,
      el('td', 'num strong', number(a.visas || 0)),
      el('td', `num${a.cost > 0 && a.visas > 0 ? '' : ' none'}`, a.cost > 0 && a.visas > 0 ? per(a.cost, a.visas) : 'No visa yet'),
    ];
    const fu = el('td'); fu.append(followPill(a)); cells.push(fu);
    r.append(...cells);
    r.addEventListener('click', go);
    return r;
  }

  // ---- the list ----
  function draw() {
    const every = data.activities;
    const acts = intake === 'all' ? every : every.filter((a) => a.intake === intake);
    const scopeName = intake === 'all' ? 'all intakes' : intakeName(intake);
    const t = acts.reduce((s, a) => ({ cost: s.cost + (a.cost || 0), leads: s.leads + a.leads, applied: s.applied + (a.applied || 0), visas: s.visas + a.visas, fresh: s.fresh + ((a.follow && a.follow.new) || 0), due: s.due + ((a.follow && a.follow.due) || 0) }), { cost: 0, leads: 0, applied: 0, visas: 0, fresh: 0, due: 0 });
    const share = (n) => (t.leads ? `${Math.round((n / t.leads) * 100)}% of inquiries` : '');
    const waitingAll = acts.reduce((n, a) => n + waitOf(a), 0);
    $('band').replaceWith(Object.assign(band([
      ['Spent', rupees(t.cost) || 'Rs 0', `${acts.length === 1 ? '1 event or campaign' : `${acts.length} events and campaigns`}, ${scopeName}`],
      ['Inquiries', number(t.leads), t.cost > 0 && t.leads > 0 ? `${per(t.cost, t.leads)} for each inquiry` : ''],
      ['Applied', number(t.applied), share(t.applied)],
      ['Visas', number(t.visas), t.cost > 0 && t.visas > 0 ? `${per(t.cost, t.visas)} for each visa` : share(t.visas)],
      ['Waiting for a follow-up', number(waitingAll), waitingAll ? `${number(t.fresh)} never contacted · ${number(t.due)} due` : (t.leads ? 'All followed up' : '')],
    ]), { id: 'band' }));
    $('note').replaceChildren();
    const unlinked = intake === 'all' ? data.unlinkedSocial : ((data.unlinkedByIntake || {})[intake] || 0);
    if (unlinked > 0) {
      // Board E1: a warning triangle, the count in bold, the words, and "Show them" at the right, which lists who they are (each name
      // opens the card, where the campaign is chosen or Organic is marked).
      const who = (data.unlinkedStudents || []).filter((x) => intake === 'all' || x.intake === intake);
      const note = el('div', 'ev-note warn ev-note-row');
      note.insertAdjacentHTML('afterbegin', '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="M12 8v5M12 16.5v.5M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/></svg>');
      const words = el('span'); words.append(el('b', '', `${number(unlinked)} social media ${unlinked === 1 ? 'student' : 'students'}`), ` ${intake === 'all' ? '' : `of ${scopeName} `}${unlinked === 1 ? 'is' : 'are'} on no campaign's list.`);
      note.append(words);
      const list = el('p', 'ev-note-who'); list.hidden = true;
      who.forEach((x, i) => { if (i) list.append(', '); const a = el('a', '', x.name); a.href = 'student?id=' + encodeURIComponent(x.id); list.append(a); });
      if (who.length) {
        const more = el('button', 'ev-note-show', 'Show them'); more.type = 'button';
        more.addEventListener('click', () => { list.hidden = !list.hidden; more.textContent = list.hidden ? 'Show them' : 'Hide them'; });
        note.append(more);
      }
      $('note').append(note, list);
    }
    // An event with no intake chosen and no students yet belongs to no intake: it is only under All intakes, so say so.
    const loose = intake === 'all' ? 0 : every.filter((a) => !a.intake).length;
    if (loose > 0) $('note').append(el('p', 'ev-note', `${number(loose)} ${loose === 1 ? 'event or campaign has' : 'events and campaigns have'} no intake yet (none chosen and no students yet), so ${loose === 1 ? 'it is' : 'they are'} only under All intakes. Choose the intake with Edit.`));
    $('add').hidden = !data.canEdit;
    // The counts on the filter chips are of the intake shown.
    const kinds = { all: acts.length, Marketing: acts.filter((a) => a.kind === 'Marketing').length, Event: acts.filter((a) => a.kind !== 'Marketing').length };
    document.querySelectorAll('#filter button').forEach((b) => { const i = b.querySelector('i') || b.appendChild(el('i')); i.textContent = String(kinds[b.dataset.f]); });
    const q = find.trim().toLowerCase();
    const shown = (show === 'all' ? acts : acts.filter((a) => (show === 'Marketing' ? a.kind === 'Marketing' : a.kind !== 'Marketing')))
      .filter((a) => !q || `${a.name} ${a.channel || ''} ${a.place || ''}`.toLowerCase().includes(q));
    // The order, as drawn on E1, and how many show while a search or a kind narrows the list. The search is always there (E1).
    $('count').textContent = shown.length !== acts.length ? `${shown.length} of ${acts.length} \u00b7 Newest first` : 'Newest first';
    const list = $('list');
    const empty = (title, line, withAdd) => {
      const e = el('div', 'ev-empty');
      e.append(el('b', '', title), el('p', '', line));
      // One "+ New event or campaign" on the page: the one at the top (the owner, 6 Dec 2026).
      return e;
    };
    if (!every.length) { list.replaceChildren(empty('No events or campaigns yet', 'Add the first one to see its cost, inquiries and visas here.', true)); return; }
    if (!acts.length) { list.replaceChildren(empty(`No events or campaigns for ${scopeName} yet`, 'Choose another intake at the top, or All intakes.', true)); return; }
    if (!shown.length) { list.replaceChildren(empty(q ? `Nothing matches “${find.trim()}”` : 'Nothing here yet', q ? 'Try another word, or clear the search.' : 'Choose All to see every event and campaign.')); return; }
    const table = h('table', { class: 'ev-table' });
    const head = h('tr', {});
    [['Event or campaign', ''], ['When', ''], ['Cost', 'num'], ['Inquiries', 'num'], ['Applied', 'num'], ['Visas', 'num'], ['Per visa', 'num'], ['Follow-up', '']].forEach(([x, c]) => head.append(h('th', { scope: 'col', class: c }, x)));
    const body = h('tbody', {});
    body.append(...shown.map(eventRow));
    table.append(h('thead', {}, head), body);
    list.replaceChildren(table);
  }

  // ---- one event: its figures, its follow-up, and the upload of its students ----
  // The design of 6 Dec 2026 ("One event opened: its figures and Follow-up"): the name with its tags, Edit and Upload the inquiry list
  // at the top, four figures, then on the left how far its students got and who followed them up, and on the right the follow-up.
  function openEvent(id, { focus = false } = {}) {
    const a = data.activities.find((x) => x.id === id);
    if (!a) return;
    open = a;
    $('listView').hidden = true;
    const v = $('eventView'); v.hidden = false;
    const back = h('button', { class: 'ev-back', type: 'button', onclick: () => window.NiecUI.swap(closeEvent) }, 'Events and marketing');
    // Board E2: a line chevron before the words (not an arrow character).
    back.insertAdjacentHTML('afterbegin', '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="M15 6l-6 6 6 6"/></svg>');
    const head = el('div', 'ev-head');
    const left = el('div', 'ev-head-words');
    const tags = el('div', 'ev-tags');
    [a.kind === 'Marketing' ? 'Campaign' : 'Event', [a.channel || 'Other', a.place].filter(Boolean).join(' · '), a.date ? ran(a) : 'No date', a.intakeName ? `${a.intakeName}${a.intakeHow === 'students' ? ' (from its students)' : ''}` : 'No intake yet']
      .forEach((x) => tags.append(el('span', 'ev-tag', x)));
    left.append(el('h2', '', a.name), tags);
    if (a.note) left.append(el('p', 'ev-about', a.note));
    // Its students in more than one intake: where they are, so the figures below (every intake) are read right.
    if ((a.perIntake || []).length > 1) left.append(el('p', 'ev-about', `Its students: ${a.perIntake.map((x) => `${number(x.students)} in ${x.name}`).join(', ')}. The figures below count all of them.`));
    const acts = el('div', 'ev-head-acts');
    const tools = data.canEdit ? uploadTools(a) : null;
    if (data.canEdit) acts.append(h('button', { class: 'btn', type: 'button', onclick: () => form(a) }, 'Edit'), ...(a.leads ? [tools.takeBack] : []), tools.button); // Remove the inquiries only once a list has added students (the live check of 5 Dec 2026)
    head.append(left, acts);
    const pc = (n) => (a.leads ? `${Math.round((n / a.leads) * 100)}% of inquiries` : '');
    const figs = band([
      ['Total cost', a.cost ? rupees(a.cost) : 'Not entered', paidIn(a) || (data.canEdit && !a.cost ? 'Add it with Edit' : '')],
      ['Inquiries', number(a.leads), a.cost > 0 && a.leads > 0 ? `${per(a.cost, a.leads)} for each inquiry` : ''],
      ['Applied', number(a.applied), pc(a.applied)],
      ['Visas', number(a.visas), a.cost > 0 && a.visas > 0 ? `${per(a.cost, a.visas)} for each visa` : pc(a.visas)],
    ]);
    // From inquiry to visa (board E2): the event's students at each step as bars, payment, CAS and visa from their saved dates.
    const funnel = el('section', 'ev-box ev-side');
    funnel.append(el('h3', 'ev-box-title', 'From inquiry to visa'));
    const flow = el('div', 'ev-flow2');
    [['Inquiries', a.leads], ['Applied', a.applied], ['Offer', a.offers], ['Payment made', a.paid], ['CAS issued', a.cas], ['Visa issued', a.visas]].forEach(([label, n], k) => {
      const line = el('div', `ev-flow2-line is-${k}`);
      const bar = el('i'); bar.style.setProperty('--w', n && a.leads ? `${Math.max(2, Math.min(100, Math.round((n / a.leads) * 100)))}%` : '0%');
      line.append(el('span', '', label), bar, el('b', '', number(n || 0)));
      flow.append(line);
    });
    flow.append(el('p', 'ev-flow2-note', 'Payment, CAS and visa are counted from their saved dates, not from the stage.'));
    funnel.append(flow);
    const who = el('section', 'ev-box ev-side');
    who.append(el('h3', 'ev-box-title', 'Who followed up'));
    const whoList = el('div', 'ev-who'); who.append(whoList);
    const side = el('div', 'ev-sidecol'); side.append(funnel, who);
    const people = el('section', 'ev-box ev-follow');
    const listBox = el('div'); listBox.innerHTML = '<div class="sr360-skel" role="status" aria-label="Loading"><i></i><i></i><i></i></div>';
    people.append(listBox);
    const cols = el('div', 'ev-cols'); cols.append(side, people);
    v.replaceChildren(back, head, ...(tools ? [tools.status] : []), figs, cols);
    // The keyboard goes with the page (the a11y check of 11 Dec 2026): it was left on the hidden list, so the next Tab started at the
    // page's top. Now it is on "Events and marketing" (back), and back on the event's name in the list when the event is closed.
    if (focus) back.focus({ preventScroll: true });
    if (tools) tools.bindDrop(v);
    loadPeople(a, listBox, whoList);
  }
  function closeEvent() { const from = openedFrom; openedFrom = null; open = null; $('eventView').hidden = true; $('eventView').replaceChildren(); $('listView').hidden = false; window.scrollTo({ top: 0 }); if (from && from.isConnected && $('listView').contains(from)) from.focus({ preventScroll: true }); }

  // Where each student of the event stands in the follow-up (worked out on the server from the stage, the notes and the messages).
  // The tiles above the table filter it; those never contacted come first.
  const VIEWS = [
    ['', 'All', () => true, ''],
    ['new', 'Not contacted', (s) => s.follow === 'new', 'bad'],
    ['due', 'Follow-up due', (s) => s.follow === 'due', 'warn'],
    ['ok', 'Followed up', (s) => s.follow === 'ok', 'quiet'],
    ['applied', 'Applying', (s) => s.follow === 'applied', 'info'],
    ['visa', 'Visa', (s) => s.follow === 'visa', 'good'],
    ['inactive', 'Inactive', (s) => s.follow === 'inactive', 'quiet'],
  ];
  const FOLLOW_ORDER = ['new', 'due', 'ok', 'applied', 'visa', 'inactive'];
  const ago = (d) => (d === null || d === undefined ? '' : d === 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`);

  async function loadPeople(a, box, whoList) {
    let got;
    try { got = await api(`/api/activities/${a.id}/students`); } catch (e) { box.replaceChildren(el('div', 'p-notice bad', e.message)); return; }
    const list = got.students || [];
    // Who followed them up: the person of each student's last contact; those never contacted are "Not yet".
    if (whoList) {
      const by = new Map();
      list.forEach((s) => { const k = s.follow === 'new' ? '' : ((s.lastContact && s.lastContact.by) || 'Not recorded'); by.set(k, (by.get(k) || 0) + 1); });
      const rows = [...by.entries()].filter(([k]) => k).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
      if (by.get('')) rows.push(['Not yet', by.get('')]);
      whoList.replaceChildren(...(rows.length ? rows.map(([k, n]) => { const r = el('div', `ev-who-row${k === 'Not yet' ? ' is-none' : ''}`); r.append(el('span', '', k), el('b', '', number(n))); return r; }) : [el('p', 'ev-none ev-who-empty', 'Nobody yet.')]));
    }
    const title = el('div', 'ev-box-head');
    const contacted = list.filter((s) => s.follow !== 'new').length;
    const converted = list.filter((s) => s.follow === 'applied' || s.follow === 'visa').length;
    title.append(el('h3', 'ev-box-title', 'Follow-up'), el('span', 'ev-box-note', list.length ? `${number(contacted)} of ${number(list.length)} contacted at least once · ${number(converted)} converted` : ''));
    if (!list.length) { box.replaceChildren(title, el('div', 'ev-empty small', data.canEdit ? 'No students yet. Upload the inquiry list to start the follow-up.' : 'No students yet.')); return; }
    let state = list.some(VIEWS[1][2]) ? 'new' : list.some(VIEWS[2][2]) ? 'due' : '';
    const tiles = el('div', 'ev-tiles');
    tiles.setAttribute('role', 'group'); tiles.setAttribute('aria-label', 'Show');
    const tileBtns = VIEWS.slice(1).map(([k, label, ok, tone]) => {
      const b = h('button', { type: 'button', class: `ev-tile ${tone}${k === state ? ' on' : ''}` });
      b.append(el('b', '', number(list.filter(ok).length)), el('span', '', label));
      b.setAttribute('aria-pressed', String(k === state));
      // A second press on the chosen tile shows everyone again.
      b.addEventListener('click', () => { state = state === k ? '' : k; tileBtns.forEach((x, n) => { const on = VIEWS[n + 1][0] === state; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }); drawPeople(); });
      return b;
    });
    tiles.append(...tileBtns);
    const search = h('input', { class: 'ev-search', type: 'search', placeholder: 'Search a name or phone', 'aria-label': 'Search the students' });
    const showing = el('span', 'ev-box-note');
    const rows = el('div', 'ev-people');
    const drawPeople = () => {
      const q = search.value.trim().toLowerCase();
      const pick = VIEWS.find((x) => x[0] === state)[2];
      const shown = list.filter((s) => pick(s) && (!q || `${s.name} ${s.phone} ${s.email}`.toLowerCase().includes(q)))
        .sort((x, y) => FOLLOW_ORDER.indexOf(x.follow) - FOLLOW_ORDER.indexOf(y.follow) || (y.days ?? 999) - (x.days ?? 999) || x.name.localeCompare(y.name));
      showing.textContent = state ? `${VIEWS.find((x) => x[0] === state)[1]}: ${number(shown.length)}` : `Everyone: ${number(shown.length)}`;
      if (!shown.length) { rows.replaceChildren(el('div', 'ev-empty small', q ? 'No student matches.' : 'Nobody here right now.')); return; }
      const hd = el('div', 'ev-person head'); ['Student', 'Phone', 'Stage', 'Last contact', 'Remark', ''].forEach((x) => hd.append(el('div', '', x)));
      rows.replaceChildren(hd, ...shown.map((s) => {
        const r = el('div', 'ev-person');
        const name = el('div');
        name.append(h('button', { class: 'who', type: 'button', onclick: () => window.CardDrawer.open(s.id, { onClose: () => refresh() }) }, s.name));
        // Board E2: the phone in a column of its own, after the name.
        const phone = el('div', 'ev-phone');
        if (s.phone) phone.append(h('a', { href: `tel:${String(s.phone).replace(/[^\d+]/g, '')}`, title: `Call ${s.name}` }, s.phone));
        const stageCell = el('div'); stageCell.append(window.Portal.stagePill(s.stage));
        // The last contact: when and by whom, then its words; an inquiry still waiting says so in orange.
        const last = el('div');
        const lc = s.lastContact;
        if (s.follow === 'new') last.append(el('div', 'ev-when wait', 'Never contacted'));
        else if (lc) last.append(el('div', 'ev-when' + (s.follow === 'due' ? ' wait' : ''), `${ago(s.days) || localDay(lc.at)}${lc.by ? ' \u00b7 ' + lc.by : ''}${s.follow === 'due' ? ' \u00b7 follow-up due' : ''}`));
        else last.append(el('div', 'ev-when ev-none', 'No contact recorded'));
        if (lc && (lc.text || lc.what !== 'note')) { const w = el('div', 'ev-words', `${lc.what !== 'note' ? `${lc.what}: ` : ''}${lc.text || 'sent'}`); w.title = lc.text || ''; last.append(w); }
        if (s.follow === 'due') last.title = 'At Inquiry, and the next follow-up date has come (or none was set)';
        const remark = el('div', 'ev-remark');
        const said = [s.remarks && (!lc || s.remarks !== lc.text) ? s.remarks : '', s.follow === 'inactive' && s.lostReason ? `Why: ${s.lostReason}` : ''].filter(Boolean);
        if (said.length) remark.textContent = said.join(' \u00b7 '); else remark.append(el('span', 'ev-none', 'No remark'));
        const act = el('div', 'ev-pact');
        if (s.canNote) {
          const add = h('button', { class: 'btn btn-sm', type: 'button', title: `Write a note on ${s.name}'s card` }, 'Note');
          add.insertAdjacentHTML('afterbegin', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="M12 5v14M5 12h14"/></svg>'); // board E2: a plus before Note
          add.addEventListener('click', () => quickNote(r, s, add));
          act.append(add);
        }
        r.append(name, phone, stageCell, last, remark, act);
        return r;
      }));
    };
    // A note written here goes on the student's card, as if written there, and the list is refreshed.
    function quickNote(row, s, btn) {
      if (row.nextSibling && row.nextSibling.classList && row.nextSibling.classList.contains('ev-qnote')) { row.nextSibling.querySelector('textarea').focus(); return; }
      const box = el('div', 'ev-qnote');
      const area = h('textarea', { rows: '2', maxlength: '2000', placeholder: `What happened with ${s.name}? (a call, a message, their answer)`, 'aria-label': `Note on ${s.name}` });
      // The next follow-up date is always chosen (the owner, 21 Nov 2026: no automatic days), as on the follow-up list.
      const min = new Date(Date.now() + 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      const nextIn = h('input', { type: 'date', min, 'aria-label': `Next follow-up for ${s.name}`, 'aria-required': 'true' });
      const nextWrap = el('label', 'ev-qnote-next'); nextWrap.append('Next follow-up', nextIn);
      const save = h('button', { class: 'btn btn-primary btn-sm', type: 'button' }, 'Save note');
      const cancel = h('button', { class: 'btn btn-sm', type: 'button', onclick: () => box.remove() }, 'Cancel');
      const go = async () => {
        const t = area.value.trim();
        if (!t) { area.focus(); return; }
        if (!nextIn.value) { say('Choose the next follow-up date.', true); nextIn.focus(); return; }
        save.disabled = true;
        try { await api(`/api/cards/${s.id}/notes`, { text: t, next: nextIn.value }); say(`Note saved on ${s.name}'s card`); await refresh(); } catch (e) { say(e.message, true); save.disabled = false; }
      };
      save.addEventListener('click', go);
      area.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go(); } if (e.key === 'Escape') box.remove(); });
      const foot = el('div', 'ev-qnote-foot'); foot.append(nextWrap, save, cancel, el('span', 'p-muted', 'Saved on the student’s card. Ctrl+Enter to save.'));
      box.append(area, foot);
      row.after(box);
      area.focus();
      btn.blur();
    }
    search.addEventListener('input', drawPeople);
    drawPeople();
    const bar = el('div', 'ev-tools'); bar.append(showing, search);
    box.replaceChildren(title, tiles, bar, rows);
  }

  // The upload of an event's inquiry list (the design of 6 Dec 2026): Upload the inquiry list at the top of the event chooses the file,
  // and a file dropped anywhere on the event does the same. Every line is then reviewed in its own window (review, below).
  const MAX_LINES = 1000; // the lines one upload of an inquiry list takes
  function uploadTools(a) {
    // New inquiries go into the event's own intake unless another is chosen in the review window.
    const firstIntake = a.intake && (data.intakes || []).some((s) => s.id === a.intake) ? a.intake : '';
    const file = h('input', { type: 'file', accept: '.xlsx,.csv', hidden: true, 'aria-label': 'The inquiry list (Excel or CSV)' });
    const button = h('button', { class: 'btn btn-primary', type: 'button', title: 'Excel or CSV, one student per row. Every line is checked before anything is saved.' }, 'Upload the inquiry list');
    button.insertAdjacentHTML('afterbegin', '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></svg>'); // board E2: the upload icon
    button.addEventListener('click', () => file.click());
    const status = el('div', 'ev-status');
    status.append(file);
    const sayStatus = (node) => { status.replaceChildren(file, ...(node ? [node] : [])); };
    // Take the list back (the owner, 14 Nov 2026): remove the enquiries this list added, to upload a better one, without deleting
    // the event. Only those nobody has worked on go; the review says who stays and why, and a copy of everything is saved first.
    const takeBack = h('button', { class: 'btn', type: 'button' }, 'Remove the inquiries this list added');
    takeBack.addEventListener('click', async () => {
      takeBack.disabled = true;
      let pre = null;
      try { pre = await api(`/api/activities/${a.id}/students/remove`, { preview: true }); } catch (e) { say(e.message, true); }
      takeBack.disabled = false;
      if (pre) dialog('Remove the inquiries this list added', (body, close) => { body.classList.add('ev-win'); body.append(removal(a, pre, () => close())); }, { wide: true });
    });
    file.addEventListener('change', () => { const f = file.files && file.files[0]; if (f) useFile(f); });
    // A file dropped on the event: the page shows where it may go while it is held over it.
    const bindDrop = (area) => {
      let depth = 0;
      area.addEventListener('dragenter', (e) => { if (!e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); depth += 1; area.classList.add('ev-dropping'); });
      area.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
      area.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) area.classList.remove('ev-dropping'); });
      area.addEventListener('drop', (e) => {
        depth = 0; area.classList.remove('ev-dropping');
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (!f) return;
        e.preventDefault();
        if (!/\.(xlsx|csv)$/i.test(f.name)) { say('Choose an Excel (.xlsx) or CSV file.', true); return; }
        useFile(f);
      });
    };
    async function useFile(f) {
      sayStatus(el('p', 'p-muted', `Reading ${f.name}…`));
      button.disabled = true;
      const done = await (async () => {
        let lines;
        try { lines = await window.StudentFile.readFile(f, MAX_LINES + 1); } catch (e) { sayStatus(el('div', 'p-notice bad', 'Could not read the file: ' + e.message)); return null; }
        if (!lines.length) { sayStatus(el('div', 'p-notice bad', 'No names were found in that file.')); return null; }
        // More than the 1000 lines one upload takes: the review says so (the lines after the 1000th used to be left out without a word).
        const over = lines.length > MAX_LINES;
        if (over) lines = lines.slice(0, MAX_LINES);
        const rows = lines.map((r) => ({ first: r.first, last: r.last, email: r.email, phone: r.phone, level: r.level || '', intake: r.intake || '', inquiryDate: r.inquiryDate || '', inquiryTime: r.inquiryTime || '', place: r.place || '', extra: r.extra || '' }));
        let pre;
        try { pre = await api(`/api/activities/${a.id}/students`, { rows, sheetId: firstIntake, preview: true }); } catch (e) { sayStatus(el('div', 'p-notice bad', e.message)); return null; }
        sayStatus(null);
        return review({ file: f.name, rows, pre, over, sheetId: firstIntake, preview: (sheetId) => api(`/api/activities/${a.id}/students`, { rows, sheetId, preview: true }), save: (sheetId) => api(`/api/activities/${a.id}/students`, { rows, sheetId }) });
      })();
      button.disabled = false;
      file.value = '';
      if (done === 'again') { file.click(); return; }
      if (!done) return;
      say(`${done.added} added, ${done.linked} linked${done.updated ? `, ${done.updated} given the new details` : ''}`);
      await refresh();
      if (done.failed.length) window.NiecUI.toast('Not done: ' + done.failed.join(' | '), { type: 'error' });
    }
    return { button, takeBack, status, bindDrop };
  }

  // An intake's name as the review window (board E4) writes it, for display only (the sheet keeps its name): "January 2027" in the
  // picker, "Jan 2027" in the list. Any other name is shown as it is.
  const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const intakeParts = (name) => {
    const m = /^\s*([A-Za-z]{3,9})\.?\s*(?:intake)?\s*[-,]?\s*(\d{4})\s*(?:intake)?\s*$/i.exec(String(name || ''));
    const i = m ? MONTHS_LONG.findIndex((x) => x.slice(0, 3).toLowerCase() === m[1].slice(0, 3).toLowerCase()) : -1;
    return i < 0 ? null : [MONTHS_LONG[i], m[2]];
  };
  const intakeLong = (name) => { const p = intakeParts(name); return p ? `${p[0]} ${p[1]}` : String(name || ''); };
  const intakeShort = (name) => { const p = intakeParts(name); return p ? `${p[0].slice(0, 3)} ${p[1]}` : String(name || ''); };
  const WHAT = { new: 'New', link: 'Match', update: 'Update', already: 'Already linked', other: 'Other event', check: 'Check', removed: 'Removed before', joined: 'Joined', problem: 'Skipped' };
  // The colour of each kind of line (the design of 6 Dec 2026): green is added, blue is changed, orange asks for a look, red is not added
  // back, grey is left as it is.
  const TONE = { new: 'good', link: 'info', update: 'info', already: 'quiet', joined: 'quiet', problem: 'quiet', other: 'warn', check: 'warn', removed: 'bad' };
  // The words of the counts, in the order of the design: what is done first, then what is left.
  const COUNT_WORDS = [['new', 'new'], ['link', 'matched, will be linked'], ['update', 'update'], ['already', 'already linked'], ['other', 'in another event'], ['joined', 'joined'], ['check', 'to check'], ['problem', 'skipped'], ['removed', 'removed before']];
  // "Add 41, link 3 and update 6": what the main button will do, in plain words.
  function doWords(c) {
    const parts = [c.new ? `add ${c.new}` : '', c.link ? `link ${c.link}` : '', c.update ? `update ${c.update}` : ''].filter(Boolean);
    if (!parts.length) return '';
    const s = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
    return s[0].toUpperCase() + s.slice(1);
  }
  // The review of an uploaded list, in its own window (the design "Upload the inquiry list: every line reviewed first", 6 Dec 2026):
  // the file, the counts, the intake for new inquiries (a change checks the list again), every line with what will happen to it, and
  // one button that says what it does. Nothing is saved until it is pressed. Resolves with the server's answer, 'again' for Choose
  // another file, or nothing when closed.
  function review({ file, rows, pre, over, sheetId, preview, save }) {
    return dialog('Review the inquiry list', (body, close) => {
      body.classList.add('ev-rv', 'ev-win');
      const sub = el('p', 'ev-rv-sub', `${file} · ${over ? `the first ${rows.length} lines` : `${rows.length} line${rows.length === 1 ? '' : 's'}`} · nothing is saved until you confirm`);
      const tooMany = over ? el('div', 'p-notice warn ev-missing', `The file has more than ${MAX_LINES} lines. Only the first ${MAX_LINES} are read; upload the rest as a second file.`) : null;
      const counts = el('div', 'ev-rv-counts');
      const intake = h('select', { 'aria-label': 'Intake for new inquiries' });
      (data.intakes || []).forEach((s) => intake.append(h('option', { value: s.id, title: s.name }, intakeLong(s.name))));
      if (sheetId) intake.value = sheetId;
      const pick = el('div', 'ev-rv-intake');
      const lab = el('label'); lab.append('Intake for new inquiries', intake);
      pick.append(lab, el('span', '', 'A line that names its intake goes into that intake.'));
      const gone = el('div');
      const table = el('div', 'ev-rv-table');
      const foot = el('div', 'ev-rv-foot');
      const again = h('button', { type: 'button', class: 'ev-rv-again' }, 'Choose another file');
      again.addEventListener('click', () => close('again'));
      const ok = h('button', { class: 'btn btn-primary', type: 'button' });
      foot.append(again, el('span', 'ev-rv-gap'), h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), ok);
      const draw = () => {
        const c = pre.counts;
        counts.replaceChildren(...COUNT_WORDS.filter(([k]) => c[k]).map(([k, w]) => { const s = el('span', `ev-rv-count ${TONE[k]}`); s.append(el('b', '', String(c[k])), ` ${w}`); return s; }));
        // Students tagged with this event earlier who are not on this list: they stay as they are, and are named here to be checked.
        gone.replaceChildren();
        if (pre.missing && pre.missing.length) {
          const box = el('div', 'p-notice warn ev-missing');
          const words = el('div');
          words.append(el('b', '', `${pre.missing.length} ${pre.missing.length === 1 ? 'student was' : 'students were'} on an earlier list but ${pre.missing.length === 1 ? 'is' : 'are'} not in this one.`), el('div', '', 'They stay tagged with this event.'));
          const names = el('div', 'ev-missing-names');
          pre.missing.slice(0, 60).forEach((m) => { const b = h('button', { type: 'button', class: 'ev-missing-name', onclick: () => window.CardDrawer.open(m.id) }, m.name); b.title = `${m.intake} · ${m.stage || 'no stage'}`; names.append(b); });
          if (pre.missing.length > 60) names.append(el('span', 'p-muted', `and ${pre.missing.length - 60} more`));
          words.append(names);
          box.append(words);
          gone.append(box);
        }
        const t = h('table', {});
        const head = h('tr', {});
        ['Name', 'Phone', 'Email', 'Intake', 'Result', 'What will happen'].forEach((x) => head.append(h('th', { scope: 'col' }, x)));
        const tb = h('tbody', {});
        const order = ['new', 'update', 'link', 'check', 'removed', 'other', 'joined', 'already', 'problem'];
        [...pre.rows].sort((x, y) => order.indexOf(x.action) - order.indexOf(y.action)).forEach((r) => {
          const tr = h('tr', {});
          const res = el('span', `ev-rv-pill ${TONE[r.action] || 'quiet'}`, WHAT[r.action] || r.action);
          const intakeName = ['problem', 'joined'].includes(r.action) ? '-' : (r.intake || r.intakeName || '-');
          // One line a row, as board E4 draws it: a cut cell shows its whole text on hover.
          // An empty cell is a long dash (\u2014), as board E4 draws it.
          [el('b', '', r.name || '(no name)'), r.phone || '\u2014', r.email || '\u2014', intakeName === '-' ? '\u2014' : intakeShort(intakeName), res, el('span', 'why', r.note)].forEach((v, i) => {
            const td = h('td', {}); td.append(v);
            const full = i === 3 ? intakeName : (typeof v === 'string' ? v : v.textContent);
            if (full && full !== '-' && full !== '\u2014') td.title = full;
            tr.append(td);
          });
          tb.append(tr);
        });
        t.append(h('thead', {}, head), tb);
        table.replaceChildren(t);
        const words = doWords(c);
        ok.textContent = words || 'Nothing new to add';
        ok.disabled = !words;
      };
      intake.addEventListener('change', async () => {
        ok.disabled = true; intake.disabled = true; body.dataset.checking = '1';
        try { pre = await preview(intake.value); } catch (e) { say(e.message, true); }
        intake.disabled = false; delete body.dataset.checking;
        draw();
      });
      ok.addEventListener('click', async () => {
        const d = body.closest('dialog');
        ok.disabled = true; ok.textContent = 'Saving…'; if (d) d.dataset.busy = '1';
        try { const done = await save(intake.value); if (d) delete d.dataset.busy; close(done); } catch (e) { if (d) delete d.dataset.busy; say(e.message, true); draw(); }
      });
      draw();
      body.append(sub, counts, pick, ...(tooMany ? [tooMany] : []), gone, table, foot);
    }, { wide: true });
  }

  // The review before a list's enquiries are removed: who goes, who stays and why.
  function removal(a, pre, onCancel) {
    const box = el('div');
    const counts = el('div', 'ev-counts');
    [['other', `${pre.remove.length} will be removed`], ['already', `${pre.worked.length} worked on, stay`], ['already', `${pre.before.length} in Student Recruit 360 before the list, stay`]]
      .forEach(([k, t]) => counts.append(el('span', `ev-count ${k}`, t)));
    const list = el('div', 'ev-review');
    const line = (x, what, look, why) => { const r = el('div', 'ev-rline'); r.append(el('span', `what ${look}`, what), el('b', '', x.name), el('span', '', `${x.intake}, ${x.stage || 'no stage'}`), el('span', 'why', why)); list.append(r); };
    pre.remove.forEach((x) => line(x, 'Remove', 'other', 'Added by this list'));
    pre.worked.forEach((x) => line(x, 'Stays', 'already', x.why));
    pre.before.forEach((x) => line(x, 'Stays', 'already', x.why));
    const ok = h('button', { class: 'btn btn-danger', type: 'button', disabled: !pre.remove.length }, pre.remove.length ? `Remove ${pre.remove.length} inquir${pre.remove.length === 1 ? 'y' : 'ies'}` : 'Nothing to remove');
    ok.addEventListener('click', async () => {
      if (!(await window.NiecUI.confirm(`Remove the ${pre.remove.length} inquir${pre.remove.length === 1 ? 'y' : 'ies'} this list added? A copy is saved first.`, { title: 'Remove these inquiries?', danger: true, confirmText: 'Remove' }))) return;
      ok.disabled = true;
      try {
        const done = await api(`/api/activities/${a.id}/students/remove`, {});
        say(`${done.removed} removed. Upload the corrected list now.`);
        onCancel();
        await refresh();
      } catch (e) { say(e.message, true); ok.disabled = false; }
    });
    // The canvas window: a line over the buttons, the words at the left, Cancel then the red button at the right (as board E4).
    const actions = el('div', 'ev-actions ev-rv-foot ev-rm-foot'); actions.append(el('span', 'p-muted', 'Nothing is removed until you confirm.'), el('span', 'ev-rv-gap'), h('button', { class: 'btn', type: 'button', onclick: onCancel }, 'Cancel'), ok);
    box.append(counts, list, actions);
    return box;
  }

  // ---- add or change one ----
  function form(a) {
    dialog(a ? 'Edit event or campaign' : 'New event or campaign', (body, close) => {
      body.classList.add('ev-win');
      const f = {
        name: field('Name', { required: true, value: a && a.name, max: 120, wide: true, placeholder: 'e.g. UK Education Fair, Kathmandu' }),
        place: field('Venue or page (optional)', { value: a && a.place, max: 120, placeholder: 'e.g. Hotel Annapurna' }),
        cost: field('Cost', { value: a && (a.costAmount || a.cost) ? String(a.costAmount || a.cost) : '', max: 14, placeholder: 'e.g. 25000' }),
        date: field('Starts', { kind: 'date', required: true, value: a && a.date }),
        endDate: field('Ends (optional)', { kind: 'date', value: a && a.endDate }),
        note: field('Note (optional)', { kind: 'area', value: a && a.note, max: 600, wide: true }),
        // The intake it was run for; a new one starts on the intake being looked at.
        intake: field('Intake', { kind: 'select', value: a ? a.chosenIntake : (intake !== 'all' ? intake : ''), choices: [['', 'Not chosen (from its students)'], ...(data.intakes || []).map((x) => [x.id, x.name])], hint: 'Which intake it was run for. Not chosen: the intake most of its students are in.' }),
      };
      let channel = (a && a.channel) || '';
      // Where it ran: one choice list (the design of 6 Dec 2026). An older entry whose place is no longer offered keeps it as a choice.
      // Event or Campaign (board E3): the switch only narrows "Where it ran"; what is saved is where it ran, and the server works out
      // from it whether it is a campaign, as before.
      const marketing = data.marketingChannels || ['Social media', 'Newspaper, radio or TV', 'Online ads (Google, YouTube)'];
      const isCampaign = (c) => marketing.includes(c);
      let kind = channel && isCampaign(channel) ? 'Campaign' : 'Event';
      const whereSel = h('select', { 'aria-required': 'true' });
      const fillWhere = () => {
        const offered = data.channels.filter((c) => (kind === 'Campaign') === isCampaign(c));
        if (channel && !data.channels.includes(channel)) offered.push(channel); // an older place that is no longer offered stays a choice
        if (channel && !offered.includes(channel)) channel = '';
        whereSel.replaceChildren(h('option', { value: '' }, 'Choose where it ran'), ...offered.map((c) => h('option', { value: c }, c)));
        whereSel.value = channel;
      };
      fillWhere();
      whereSel.addEventListener('change', () => { channel = whereSel.value; });
      const kindBox = el('div', 'ev-kind p-wide');
      kindBox.setAttribute('role', 'radiogroup'); kindBox.setAttribute('aria-label', 'Event or campaign');
      const kindBtns = ['Event', 'Campaign'].map((k) => {
        const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === kind) }, k);
        b.addEventListener('click', () => { if (kind === k) return; kind = k; kindBtns.forEach((x) => x.setAttribute('aria-checked', String(x === b))); fillWhere(); });
        return b;
      });
      kindBox.append(...kindBtns);
      const whereLab = el('span', 'ev-choice-label', 'Where it ran');
      const star = el('b', 'p-req', ' *'); star.setAttribute('aria-hidden', 'true'); star.title = 'Required'; whereLab.append(star);
      const where = el('label', 'p-field'); where.append(whereLab, whereSel);
      // The investment in rupees, US dollars or pounds: dollars and pounds are turned into rupees at today's rate when saved.
      let currency = (a && a.costCurrency) || 'NPR';
      const money = el('div', 'ev-money');
      // The currency as a select beside the amount (board E3).
      const cur = h('select', { class: 'ev-cur', 'aria-label': 'Currency' });
      cur.append(...[['NPR', 'Rs'], ['USD', '$'], ['GBP', '\u00a3']].map(([k, t]) => h('option', { value: k, title: { NPR: 'Nepalese rupees', USD: 'US dollars', GBP: 'Pounds' }[k] }, t)));
      cur.value = currency;
      cur.addEventListener('change', () => { currency = cur.value; hint(); });
      const conv = el('small', 'ev-conv');
      const hint = () => { conv.textContent = currency === 'NPR' ? 'In rupees.' : `Turned into rupees at today\u2019s rate.`; };
      hint();
      f.cost.input.inputMode = 'decimal';
      const line = el('div', 'ev-money-row');
      f.cost.input.replaceWith(line);
      line.append(f.cost.input, cur);
      f.cost.wrap.append(conv);
      money.append(f.cost.wrap);
      const grid = el('div', 'p-form p-form-2');
      grid.append(kindBox, f.name.wrap, where, f.place.wrap, f.date.wrap, f.endDate.wrap, f.intake.wrap, money, f.note.wrap);
      const msg = el('div', 'p-msg');
      const foot = el('div', 'p-dialog-foot');
      foot.append(h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'));
      if (a) {
        const remove = h('button', { class: 'btn btn-danger', type: 'button' }, 'Remove');
        remove.addEventListener('click', async () => {
          if (remove.disabled || !(await window.NiecUI.confirm('Its students stay.', { title: 'Remove this event?', danger: true, confirmText: 'Remove' }))) return;
          remove.disabled = true;
          try { await api(`/api/planning/events/${a.id}/delete`, {}); close('removed'); } catch (e) {
            // The window stays open with the event as it was, and says why.
            remove.disabled = false;
            say(`The event was not removed: ${e.message}`, true);
          }
        });
        foot.append(remove);
      }
      const ok = h('button', { class: 'btn btn-primary', type: 'button' }, 'Save');
      ok.addEventListener('click', async () => {
        if (ok.disabled) return;
        // Every box to fix gets its own short red line, all at once (the error-states review of 7 Dec 2026: one line at the foot named
        // one mistake at a time, and "needs a name and a start date" did not say which box).
        const wrong = [];
        const mark = (input, words) => { wrong.push(input); if (window.NiecUI && window.NiecUI.fieldError) window.NiecUI.fieldError(input, words); };
        if (!f.name.input.value.trim()) mark(f.name.input, 'Write the name.');
        if (!channel) mark(whereSel, 'Choose where it ran.');
        if (!f.date.input.value) mark(f.date.input, 'Choose the day it started.');
        if (f.date.input.value && f.endDate.input.value && f.endDate.input.value < f.date.input.value) mark(f.endDate.input, 'The end is before the start.');
        const costTyped = f.cost.input.value.trim();
        if (costTyped && !/^(rs\.?\s*|[£$]\s*)?\d[\d,\s]*(\.\d+)?$/i.test(costTyped)) mark(f.cost.input, 'Write the cost as a number, for example 25000.');
        if (wrong.length) { msg.textContent = ''; msg.className = 'p-msg'; wrong[0].focus(); return; }
        ok.disabled = true;
        try {
          // The older "type" of an entry is sent back as it was, so nothing stored is lost.
          const typed = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.input.value]));
          const made = await api('/api/planning/events', { ...(a ? { id: a.id, type: a.type } : {}), channel, ...typed, costAmount: typed.cost, costCurrency: currency });
          // A new event or campaign opens once saved (fresh eyes, 8 Dec 2026): its next step, Upload the inquiry list, is there; it was
          // one more press on its row in the list. A change to one already there stays where it was.
          close(!a && made && made.entry && made.entry.id ? { opened: made.entry.id } : true);
        } catch (e) { ok.disabled = false; msg.textContent = e.message; msg.className = 'p-msg error'; }
      });
      foot.append(ok);
      body.append(grid, msg, foot);
    }).then(async (changed) => {
      if (!changed) return;
      say(changed === 'removed' ? 'Removed' : 'Saved');
      if (changed === 'removed') closeEvent();
      await refresh();
      if (changed.opened && data.activities.some((x) => x.id === changed.opened)) openEvent(changed.opened);
    });
  }

  async function refresh() {
    data = await api('/api/activities');
    picker();
    draw();
    if (open) { const still = data.activities.find((x) => x.id === open.id); if (still) openEvent(still.id); else closeEvent(); }
  }
  $('add').addEventListener('click', () => form(null));
  $('intake').addEventListener('change', () => {
    intake = $('intake').value;
    if (data) window.NiecUI.swap(draw, { soft: true });
  });
  // The list is drawn once typing pauses, not at every key.
  let findTimer = null;
  $('find').addEventListener('input', () => { clearTimeout(findTimer); findTimer = setTimeout(() => { find = $('find').value; if (data) draw(); }, 150); });
  // "/" jumps to the search box and Esc clears it, as on the Partners page.
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable);
    if (e.key === '/' && !typing && !$('listView').hidden && !$('find').hidden) { e.preventDefault(); $('find').focus(); }
    else if (e.key === 'Escape' && e.target === $('find') && $('find').value) { clearTimeout(findTimer); $('find').value = ''; find = ''; draw(); }
  });
  document.querySelectorAll('#filter button').forEach((b) => b.addEventListener('click', () => {
    show = b.dataset.f;
    document.querySelectorAll('#filter button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    if (data) window.NiecUI.swap(draw, { soft: true });
  }));
  refresh().catch((e) => { $('list').replaceChildren(h('div', { class: 'p-notice bad' }, e.message)); });
})();
