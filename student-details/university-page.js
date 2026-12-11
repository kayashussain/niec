// One university's page (the owner, 17 Nov 2026): kept up to date by itself, read by everyone, edited by nobody, except the dates of
// the intakes, which the team may correct. What is shown and in which section is decided in fact-present.js (nothing twice, nothing
// extra); this file draws it:
//
//   the deadlines first, highlighted, each date with the days left (read automatically: nobody changes them, the owner, 20 Nov 2026)
//   one table: entry requirements, English, tuition fee, scholarship, deposit, one row per level
//   the courses, grouped by level, each with Shortlist (for the student chosen at the top; the shortlist waits in the tray at the
//   bottom, see fact-finder.js) and an amber warning when the automatic
//   check found no page for it on the university's website
//   under the name, "Apply through" and the partner, for Admin and the Application Team (apply-through.js)
//   then the overview, the application steps, the interview (the team only), location, payments and notes, when there are any.
//
// Everything is put on the page as text, never as HTML. Printing gives a clean document.
(function () {
  const $ = (id) => document.getElementById(id);
  const id = new URLSearchParams(location.search).get('u');
  // ?backup=ID: an earlier daily backup, read only (see backup-bar.js).
  const BACKUP = new URLSearchParams(location.search).get('backup') || '';
  const P = window.FactPresent;
  // A date typed in a partner's own way ("7th DEC") written as every other date ("7 Dec 2026"); anything that is not a date stays as it is.
  const tidyDay = (when, intake) => { const r = when && P.parseDate ? P.parseDate(String(when), intake || '') : null; return r && r.date instanceof Date && !/closed/i.test(String(when)) ? r.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(/\bSept\b/, 'Sep') : when; };
  let uni = null;
  let me = {};
  let courseData = null;
  let watch = { warnings: [], admin: false };
  // "Find the new page" (11 Dec 2026, "7 course pages need a look"): for a course page that is gone or no longer about the course, Admin
  // asks the server to read the university's sitemap now. An address found is shown with "Use this address" (asked first); it is then
  // kept for the course and the warning goes. Nothing is written without that press.
  function findNewButton(w, done) {
    const b = el('button', 'p-link no-print', 'Find the new page');
    b.type = 'button';
    b.title = "Reads the university's own sitemap now for this course's page";
    b.addEventListener('click', async () => {
      b.disabled = true; const was = b.textContent; b.textContent = 'Looking…';
      let a = null;
      try { const r = await fetch('/api/course-watch/find', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: w.key }) }); a = await r.json().catch(() => null); if (!r.ok) throw new Error((a && a.error) || 'The server did not answer. Try again in a moment.'); } catch (e) { b.disabled = false; b.textContent = was; window.NiecUI.toast(e.message, { type: 'error' }); return; }
      b.disabled = false; b.textContent = was;
      if (!a.link) { window.NiecUI.toast(a.error || 'No new page was found for this course.', { type: 'error' }); return; }
      const ok = await window.NiecUI.confirm(`Use ${a.link} as the page of ${w.course}? It was found in the university's own sitemap${a.old ? `; the old address (${a.old}) no longer works` : ''}. Open it first to check it is the right course.`, { title: 'Use the new course page?', confirmText: 'Use this address' });
      if (!ok) return;
      let saved = false;
      try { saved = (await fetch('/api/course-watch/relink', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: w.key, link: a.link, confirmed: true }) })).ok; } catch (e) { /* offline */ }
      if (!saved) { window.NiecUI.toast('The new address could not be kept: the server did not answer. Try again in a moment.', { type: 'error' }); return; }
      window.NiecUI.toast('The new course page is kept.');
      done(a.link);
    });
    return b;
  }
  // Which partner this university is applied through (Apply through, the owner, 20 Nov 2026): only Admin and the Application Team
  // are told; for everyone else the server answers 403 and nothing is shown.
  let applyVia = null;
  let mineHere = null; // a branch's own students at this University

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  // Copy summary and Print with the board's icons (U4): fixed drawings written here, never data.
  const TOOL_ICO = {
    copy: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 011-1h10"/></svg>',
    print: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 9V3h10v6M7 18H5a1 1 0 01-1-1v-6a2 2 0 012-2h12a2 2 0 012 2v6a1 1 0 01-1 1h-2"/><path d="M7 14h10v7H7z"/></svg>',
  };
  function toolBtn(kind, words) { const b = el('button', 'btn up-tool'); b.type = 'button'; const i = el('span', 'up-tool-ico'); i.innerHTML = TOOL_ICO[kind]; b.append(i, words); return b; }
  const has = (s) => String(s || '').trim() !== '';
  const when = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
  // Who shortlists: every account but a read-only Manager (shared/teams.js); a backup is read only. (A student's own login and its
  // shortlist were removed in version 1.1; their last calls here went in version 1.6.)
  // An agent shortlists for its own students (answer 84), as on the list (universities-page.js): the agent round 4 found that one
  // university's page had no Shortlist for an agent, so Find course from the agent's card ended at a page it could not use.
  const team = () => !BACKUP && me.role && (me.role === 'agent' || !(window.TeamRules && window.TeamRules.isReadOnly(me)));
  // The intake chosen (version 1.6, the owner, 4 Dec 2026, answer 26): intake-choice.js asks for it before the page is drawn.
  let season = null;
  const IC = window.IntakeChoice;
  function say(text, error) {
    const m = $('msg'); m.textContent = text || ''; m.className = 'no-print msg' + (error ? ' error' : '');
    if (error) { const skel = document.querySelector('#view > .uv-skel'); if (skel) skel.remove(); } // the loading outline goes with an error (speed, 6 Dec 2026)
  }

  // Text with "## " headings and "- " bullets, as headings, lists and paragraphs.
  function richText(parent, text, { sub = false } = {}) {
    let list = null;
    String(text || '').split('\n').forEach((raw) => {
      const line = raw.trim();
      const heading = /^##\s+(.*)$/.exec(line);
      if (heading) { list = null; parent.append(el(sub ? 'h4' : 'h3', '', heading[1])); return; }
      const bullet = /^[-*•]\s+(.*)$/.exec(line);
      if (bullet) {
        if (!list) { list = el('ul'); parent.append(list); }
        list.append(linked(el('li'), bullet[1]));
      } else {
        list = null;
        if (line) parent.append(linked(el('p'), line));
      }
    });
  }
  // A web address in the text as a link (payment and accommodation pages); "Fees page: https://..." as a link named "Fees page".
  function linked(node, text) {
    const named = /^([^:]{2,40}):\s*(https?:\/\/[^\s<>"']+)\s*$/.exec(String(text));
    if (named) { const a = el('a', '', named[1]); a.href = named[2]; a.target = '_blank'; a.rel = 'noopener'; node.append(a); return node; }
    String(text).split(/(https?:\/\/[^\s<>"')]+)/).forEach((part, i) => {
      if (i % 2) { const a = el('a', '', part.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')); a.href = part; a.target = '_blank'; a.rel = 'noopener'; node.append(a); } else if (part) node.append(part);
    });
    return node;
  }
  function section(doc, title, fill) {
    const s = el('section');
    s.append(el('h2', '', title));
    fill(s);
    doc.append(s);
    return s;
  }

  // ---- the deadlines ----
  const countdown = (days) => {
    if (days === null || days === undefined) return null;
    const c = el('span', `dl-left ${days < 0 ? 'is-past' : days <= 7 ? 'is-urgent' : days <= 30 ? 'is-soon' : ''}`.trim(),
      days < 0 ? 'Passed' : days === 0 ? 'Today' : days === 1 ? '1 day left' : `${days} days left`);
    return c;
  };
  function renderDeadlines(doc, view) {
    const box = el('section', 'dl-band');
    box.setAttribute('aria-label', 'Deadlines');
    const head = el('div', 'dl-head');
    head.append(el('h2', '', 'Deadlines'));
    box.append(head);
    if (!view.deadlines.some((d) => d.applyBy || d.dates.length)) { box.append(el('p', 'dl-none', 'No dates yet.')); doc.append(box); return; }
    const grid = el('div', 'dl-grid');
    view.deadlines.filter((d) => d.applyBy || d.dates.length).forEach((d) => {
      // An intake whose dates have all passed is shown small, after the others.
      const all = [d.applyBy, ...d.dates].filter((x) => x && x.days !== null && x.days !== undefined);
      const over = !(d.applyBy && d.applyBy.closed) && all.length > 0 && all.every((x) => x.days < 0);
      const card = el('div', `dl-card${over ? ' is-over' : ''}${d.applyBy && d.applyBy.closed ? ' is-closed' : ''}`);
      card.append(el('div', 'dl-intake', d.name));
      if (over) { card.append(el('div', 'dl-over', 'All dates have passed')); grid.append(card); return; }
      if (d.applyBy) {
        const main = el('div', 'dl-main');
        main.append(el('span', 'dl-label', d.applyBy.closed ? 'Applications' : 'Apply by'), el('b', 'dl-date', d.applyBy.closed ? d.applyBy.when : tidyDay(d.applyBy.when, d.name)));
        const c = countdown(d.applyBy.days);
        if (c) main.append(c);
        card.append(main);
        if (has(d.applyBy.note)) card.append(el('div', 'dl-note', d.applyBy.note));
      }
      if (d.dates.length) {
        const ul = el('ul', 'dl-list');
        d.dates.forEach((x) => {
          const li = el('li', x.days !== null && x.days < 0 ? 'is-past' : '');
          li.append(el('span', 'dl-what', x.label));
          if (x.when) li.append(el('b', '', x.when));
          const c = countdown(x.days);
          if (c) li.append(c);
          ul.append(li);
        });
        card.append(ul);
      }
      if (d.edited) card.append(el('div', 'dl-edited', `Dates changed by ${d.edited.by || 'the team'}, ${when(d.edited.at)}`));
      grid.append(card);
    });
    // The open intakes first, the closed and passed ones after.
    [...grid.children].filter((c) => c.classList.contains('is-over')).forEach((c) => grid.append(c));
    box.append(grid);
    doc.append(box);
  }

  // ---- entry requirements and fees: one card per level ----
  // A wide table with five columns of long text was crushed and ran off the page (the owner, 17 Nov 2026: make it easy to read), so
  // each level is a card with its facts one under another. A value the same for every level is written once, above the cards.
  function renderTable(doc, view) {
    if (!view.programs.length) return;
    section(doc, 'Entry requirements and fees', (s) => {
      const same = Object.fromEntries(view.columns.map(([key]) => [key, view.programs.length > 1 && has(view.programs[0][key]) && view.programs.every((p) => p[key] === view.programs[0][key])]));
      const shared = view.columns.filter(([key]) => same[key]);
      if (shared.length) {
        const box = el('dl', 'lvl-shared');
        shared.forEach(([key, label]) => { const row = el('div'); row.append(el('dt', '', `${label}, every level`)); const dd = el('dd'); richText(dd, view.programs[0][key]); row.append(dd); box.append(row); });
        s.append(box);
      }
      const grid = el('div', 'lvl-cards');
      view.programs.forEach((p) => {
        const card = el('article', 'lvl-card');
        const head = el('header', 'lvl-head');
        head.append(el('h3', '', p.name));
        if (has(p.duration)) head.append(el('span', 'lvl-dur', p.duration));
        card.append(head);
        const dl = el('dl', 'lvl-facts');
        view.columns.forEach(([key, label]) => {
          if (same[key]) return;
          const row = el('div', `lvl-row lvl-${key}`);
          row.append(el('dt', '', label));
          const dd = el('dd');
          if (has(p[key])) richText(dd, p[key]); else dd.append(el('span', 'dim', 'Not given'));
          row.append(dd);
          dl.append(row);
        });
        card.append(dl);
        grid.append(card);
      });
      s.append(grid);
      // What the cards do not say, under them: a small titled block each ("Entry requirements", "English").
      view.more.forEach(([title, text]) => { const m = el('div', 'more-block'); m.append(el('h3', '', title)); richText(m, text, { sub: true }); s.append(m); });
    });
  }

  // ---- the courses ----
  function linkOf(name) {
    if (!courseData) return { link: '', notFound: false };
    const all = [...(courseData.general || []), ...Object.values(courseData.intakes || {}).flat()];
    const hit = all.find((c) => c.course.toLowerCase() === name.toLowerCase());
    return hit ? { link: hit.link, notFound: hit.notFound } : { link: '', notFound: false };
  }
  function renderCourses(doc, view) {
    if (!view.courses.length) return;
    section(doc, `Courses (${view.courses.length})`, (s) => {
      // A filter for a long list: "nursing" shows only those courses, every group opened (the owner, 17 Nov 2026).
      if (view.courses.length > 12) {
        const wrap = el('div', 'course-filter no-print');
        const box = el('input', 'search');
        box.type = 'search';
        box.placeholder = `Filter the ${view.courses.length} courses, e.g. nursing`;
        box.setAttribute('aria-label', 'Filter the courses');
        box.value = courseQuery;
        const info = el('span', 'course-filter-info');
        info.setAttribute('aria-live', 'polite');
        wrap.append(box, info);
        s.append(wrap);
        box.addEventListener('input', () => { courseQuery = box.value; filterCourses(s, info); });
        setTimeout(() => filterCourses(s, info), 0);
      }
      view.groups.forEach((g) => {
        const items = view.courses.filter((c) => c.group === g);
        if (view.groups.length > 1 || g !== 'Courses') s.append(el('h3', 'course-group', `${g} (${items.length})`));
        const ul = el('ul', 'course-list');
        items.forEach((c) => {
          const li = el('li');
          li.dataset.name = `${c.course} ${c.intakes.join(' ')}`.toLowerCase();
          const { link, notFound } = linkOf(c.full || c.course);
          const name = el(link ? 'a' : 'span', 'course-name', c.course);
          if (link) { name.href = link; name.target = '_blank'; name.rel = 'noopener'; }
          li.append(name);
          if (c.intakes.length) li.append(el('span', 'course-intakes', c.intakes.join(' · ')));
          // Not found on the university's website by the automatic check (course-sitemap.js): only then does the team look.
          if (notFound) li.append(el('span', 'course-warn', 'Course page not found'));
          // The weekly check of the course pages (course-watch.js): a page gone or changed, until Admin confirms it.
          const w = (watch.warnings || []).find((x) => String(x.course).toLowerCase() === (c.full || c.course).toLowerCase());
          if (w) {
            const tag = el('span', 'course-warn', { inactive: 'Course page gone', unclear: 'Course page no longer matches', changed: 'Course page changed' }[w.status] || 'Course page to check');
            tag.title = w.note || '';
            li.append(tag);
            if (watch.admin) {
              const ok = el('button', 'p-link no-print', 'Checked');
              ok.type = 'button';
              ok.addEventListener('click', async () => { let done = false; try { done = (await fetch('/api/course-watch/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: w.key }) })).ok; } catch (e) { /* offline */ } if (!done) { window.NiecUI.toast('The course could not be marked as checked: the server did not answer. Try again in a moment.', { type: 'error' }); return; } watch.warnings = watch.warnings.filter((x) => x !== w); render(); });
              li.append(ok);
              if (w.status !== 'changed') li.append(findNewButton(w, () => { watch.warnings = watch.warnings.filter((x) => x !== w); location.reload(); }));
            }
          }
          const intake = c.intakes[0] || (view.intakeNames.length === 1 ? view.intakeNames[0] : '');
          if (team() && window.ShortlistFor) li.append(window.ShortlistFor.button({ universityId: uni.id, university: uni.name, course: c.full || c.course, intake, level: g }));
          ul.append(li);
        });
        ul.dataset.group = g;
        s.append(ul);
      });
    });
  }
  // Shows only the courses with every word typed; with nothing typed, every course (no Show all: the owner, 20 Nov 2026).
  let courseQuery = '';
  function filterCourses(s, info) {
    const words = courseQuery.toLowerCase().split(/\s+/).filter(Boolean);
    let count = 0;
    s.querySelectorAll('ul.course-list').forEach((ul) => {
      let inGroup = 0;
      ul.querySelectorAll('li').forEach((li) => {
        const hit = words.every((w) => li.dataset.name.includes(w));
        li.hidden = words.length ? !hit : false;
        if (hit) inGroup += 1;
      });
      count += inGroup;
      const off = words.length > 0 && inGroup === 0;
      ul.hidden = off;
      const head = ul.previousElementSibling;
      if (head && head.classList.contains('course-group')) head.hidden = off;
      const more = ul.nextElementSibling;
      if (more && more.classList.contains('course-more')) more.hidden = words.length > 0;
    });
    info.textContent = words.length ? (count ? `${count} course${count === 1 ? '' : 's'} match` : 'No course matches') : '';
  }

  // ---- sharing ----
  // A short summary to paste into WhatsApp or an email (*bold* for WhatsApp): the deadlines, then per level the fee, scholarship,
  // entry and English, from the same clean view as the page.
  const flat = (t) => String(t || '').split('\n').map((l) => l.replace(/^\s*(?:[-*\u2022]\s+|##\s+)/, '').trim()).filter(Boolean).join('; ');
  function summaryText(view) {
    const out = [`*${view.name}*${has(view.city) ? ` (${view.city})` : ''}`];
    if (has(view.website)) out.push(view.website);
    view.deadlines.filter((d) => d.applyBy).forEach((d) => out.push(`${d.name}: ${d.applyBy.closed ? 'closed' : `apply by ${d.applyBy.when}`}`));
    view.programs.forEach((p) => {
      out.push('', `*${p.name}${has(p.duration) ? ` (${p.duration})` : ''}*`);
      [['Tuition fee', p.tuition], ['Scholarship', p.scholarship], ['Entry', p.academic], ['English', p.english], ['Deposit', p.deposit]]
        .forEach(([label, value]) => { if (has(value)) out.push(`${label}: ${flat(value)}`); });
    });
    return out.join('\n');
  }
  async function copySummary(view) {
    try { await navigator.clipboard.writeText(summaryText(view)); window.NiecUI.toast('Summary copied. Paste it into WhatsApp or an email.', { type: 'success' }); } catch (e) { window.NiecUI.toast('Could not copy.', { type: 'error' }); }
  }


  // ---- the university page (the owner, 20 Nov 2026) ----
  // Every university and international college with a profile is drawn this way: a large picture with the logo, the name and the place
  // and, for Admin and the Application Team, one "Apply now" button that opens a window with how to apply (the partner, the portal link
  // or email, the username and password to copy; never a student or a shortlist, the owner, 21 Nov 2026); four facts (location, intake, deadline, tuition from); the video and pictures; a short about
  // with the key points; one card per level (fee and scholarship first, then the entry and English requirements and the rest) in the
  // order foundation, year one, undergraduate, postgraduate, pre-masters, masters by research; every January 2027 course by level, each
  // with Shortlist (Share for the Application Team, the owner, 21 Nov 2026); and the deadlines. The courses and requirements are the partner's January 2027 figures, or, for a direct route
  // (`own`), the university page's own figures. Nothing says which partner it is applied through: that is only in the Apply window.
  // The levels, their order and each course's level are read the same way here, in Assign task and on the server (fact-present.js).
  const { LEVEL_ORDER, levelOf } = P;
  const Lv = window.Levels; // the course levels, one vocabulary (levels.js, version 1.6, D1)
  const PATHWAY_RE = Lv.PATHWAY_NAME;
  // The intake worked on (intake-window.js: January, May or September, whichever comes next), never a year written into the page.
  const Q1 = { test: (t) => (season || window.IntakeWindow.of()).test(t) };
  // "£2,000/- per year", "upto £5,000", "Gross Fee £16,020": each line of a level's fee written plainly (a course's fee in its row is
  // written by fact-present.js plainMoney, the first line only).
  // A level's scholarship figure: the largest of its lines' own amounts ("£3,000", "Up to £2,000", "20%"), else ''.
  const schFigure = (v) => {
    const got = String(v || '').split('\n').map(P.scholarshipAmount).filter(Boolean);
    const num = (x) => Number(((/£([\d,]+)/.exec(x) || [])[1] || '0').replace(/,/g, ''));
    return got.sort((a, b) => num(b) - num(a))[0] || '';
  };
  const tidyMoney = (v) => P.pounds(v).replace(/\/-/g, '').replace(/\bupto\b/gi, 'Up to').replace(/^gross fee:?\s*/i, '').replace(/\s{2,}/g, ' ').trim();
  // Read as numbers: "IELTS: 6 overall (no band below 5.5)" and "IELTS: 6.0 overall (5.5 in each component)" are the same rule.
  const TESTS = [['IELTS UKVI', /ielts\s*ukvi/i], ['IELTS', /ielts/i], ['PTE', /\bpte\b/i], ['TOEFL', /toefl/i], ['Duolingo', /duolingo/i]];
  const testsOf = (v) => {
    const out = {};
    String(v || '').split('\n').forEach((line) => {
      const t = TESTS.find(([, re]) => re.test(line));
      if (!t || out[t[0]]) return;
      const nums = (line.replace(/^[^:]*:/, '').match(/\d+(?:\.\d+)?/g) || []).map(Number);
      if (nums.length) out[t[0]] = nums.slice(0, 2);
    });
    return out;
  };
  // The grade asked: the first percentage of each line (after its label), the lowest of the lines ("Grade 12: 60%, no subject below 40%" is 60).
  const pctOf = (v) => Math.min(...String(v || '').split('\n').map((line) => { const m = /(\d{2})\s*%/.exec(line.replace(/^[^:]*:/, '')); return m ? parseInt(m[1], 10) : 999; }));
  // A course's own requirement is shown when it asks more than its level's general one (the owner, 20 Nov 2026: "IELTS 6.0 with
  // no band below 5.5 for the level, but 7.0 with no band below 7.0 for one course"): a higher overall score, a higher lowest band
  // where both give one, or a higher percentage. When the level gives none, the course's own is shown.
  const differs = (mine, general, kind) => {
    if (!String(mine || '').trim()) return false;
    if (!String(general || '').trim()) return true;
    if (kind === 'English') { const a = testsOf(mine); const b = testsOf(general); return Object.keys(a).some((k) => b[k] && (a[k][0] > b[k][0] || (a[k].length > 1 && b[k].length > 1 && a[k][1] > b[k][1]))); }
    const a = pctOf(mine); const b = pctOf(general);
    return a < 999 && b < 999 && a > b;
  };
  // "January 2027, February 2027" -> "Jan, Feb 2027".
  const shortIntake = (s) => window.IntakeWindow.short(s);
  // A short key for a level's colour on the page.
  const lv0 = (name) => ({ 'International Foundation Year': 'ify', 'International Year One': 'iy1', Undergraduate: 'ug', Postgraduate: 'pg', 'Pre-Masters': 'pm', 'Extended Masters': 'em', 'Masters by Research': 'mr', PhD: 'phd' }[LEVEL_ORDER.includes(name) ? name : levelOf(name)] || 'other');
  const media = (u) => (/^https:\/\//.test(String(u || '')) ? `/api/media?u=${encodeURIComponent(u)}` : u); // the server's kept copy (media-cache.js)
  function img(src, cls, alt = '') { const i = el('img', cls); i.alt = alt; i.loading = 'lazy'; i.decoding = 'async'; i.referrerPolicy = 'no-referrer'; i.src = media(src); i.addEventListener('error', () => { i.remove(); }); return i; }
  function copyBtn(value, label) {
    const b = el('button', 'up-copy no-print', label || 'Copy');
    b.type = 'button';
    b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(value); b.textContent = 'Copied'; setTimeout(() => { b.textContent = label || 'Copy'; }, 1400); } catch (e) { window.NiecUI.toast('Could not copy.', { type: 'error' }); } });
    return b;
  }
  // Lines once each, whatever their spacing or capitals ("IELTS: 6.0 overall" given twice by the partner is shown once).
  const uniq = (lines) => { const seen = new Set(); return lines.map((l) => String(l).trim()).filter((l) => { const k = l.toLowerCase().replace(/[^a-z0-9]+/g, ''); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };
  // The amounts of a fee or scholarship text. An amount named as something else is left out (the owner, 28 Nov 2026: West London
  // showed "Tuition from £3,500", its placement fee): "+ £3,500 placement", "Remaining 6 months: £5,550", "£500 deposit", "£250 per month".
  const OTHER_FEE = /placement|deposit|remaining|instal/i;
  const money = (t) => {
    const s = P.pounds(t); // "Starts from 15500* GBP" and "1,500 GBP" are pounds too (fix round 1)
    const out = [];
    s.replace(/£\s?\d[\d,]*\d/g, (m, i) => {
      const before = s.slice(Math.max(0, i - 40), i).split(/[\n()/;]/).pop();
      const after = s.slice(i + m.length, i + m.length + 24).split(/[\n,;)+/]/)[0];
      if (!OTHER_FEE.test(before) && !OTHER_FEE.test(after) && !/\b(per|a|each)\s+month|monthly/i.test(after)) out.push(Number(m.replace(/[^\d]/g, '')));
      return m;
    });
    return out.filter((n) => n >= 500 && n < 100000);
  };
  const pretty = (n) => `£${n.toLocaleString('en-GB')}`;
  // The Apply window (Admin and the Application Team): where and how to apply, with the login to copy.
  function applyWindow() {
    const A = applyVia;
    window.Portal.dialog(`Apply to ${uni.name}`, (body, close) => {
      const steps = el('ol', 'up-steps');
      const step = (title, ...rest) => { const li = el('li'); const t = el('div', 'up-step-text'); t.append(el('b', '', title), ...rest); li.append(t); steps.append(li); return li; };
      if (A.portal) {
        const go = el('a', 'btn btn-primary', 'Open the portal'); go.href = A.portal; go.target = '_blank'; go.rel = 'noopener';
        step(A.partner, go);
      } else if (A.email) {
        // Version 1.2: To and CC (each one or more addresses), and a button that opens the email with both filled in.
        const split = (v) => String(v || '').split(/[\s,;]+/).filter(Boolean);
        const row = el('div', 'up-cred'); row.append(el('span', 'up-cred-k', 'To'), el('span', '', A.email), copyBtn(A.email));
        const extra = [];
        if (A.cc) { const r = el('div', 'up-cred'); r.append(el('span', 'up-cred-k', 'CC'), el('span', '', A.cc), copyBtn(A.cc)); extra.push(r); }
        const write = el('a', 'btn btn-primary', 'Write the email'); write.href = `mailto:${split(A.email).join(',')}${A.cc ? `?cc=${encodeURIComponent(split(A.cc).join(','))}` : ''}`;
        step(`Send the application to ${A.partner}`, write, row, ...extra);
      } else {
        step(A.partner, el('span', 'up-step-sub', 'No portal saved yet: Admin adds it on Partners.'));
      }
      if (A.login && (A.login.user || A.login.password)) {
        const box = el('div', 'up-creds');
        if (A.login.user) { const r = el('div', 'up-cred'); r.append(el('span', 'up-cred-k', 'Username'), el('code', '', A.login.user), copyBtn(A.login.user)); box.append(r); }
        if (A.login.password) {
          const r = el('div', 'up-cred'); const code = el('code', '', '••••••••••');
          const show = el('button', 'up-copy', 'Show'); show.type = 'button';
          show.addEventListener('click', () => { const on = show.textContent === 'Show'; code.textContent = on ? A.login.password : '••••••••••'; show.textContent = on ? 'Hide' : 'Show'; });
          r.append(el('span', 'up-cred-k', 'Password'), code, show, copyBtn(A.login.password));
          box.append(r);
        }
        step('Log in', box);
      }
      // Only where to apply and the login (the owner, 21 Nov 2026, for everyone): no student, no shortlisted course, no contact people.
      body.append(steps);
      const foot = el('div', 'p-dialog-foot');
      const done = el('button', 'btn', 'Close'); done.type = 'button'; done.addEventListener('click', () => close());
      foot.append(done);
      body.append(foot);
    });
  }
  // A branch's own students at this University (the owner, 27 Nov 2026), under the four tiles: who has an offer, who waits, who has chosen it.
  function mineSection() {
    const sec = el('section', 'up-section up-mine no-print');
    sec.append(el('h2', '', 'Your students here'));
    const sum = [`${mineHere.students.length} student${mineHere.students.length === 1 ? '' : 's'}`, `${mineHere.applications} application${mineHere.applications === 1 ? '' : 's'}`, `${mineHere.offers} offer${mineHere.offers === 1 ? '' : 's'}`];
    if (mineHere.days !== null) sum.push(`${mineHere.days} day${mineHere.days === 1 ? '' : 's'} to an offer on average`);
    sec.append(el('p', 'up-mine-sum', sum.join(' · ')));
    const day = (iso) => `${Number(iso.slice(8, 10))} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(iso.slice(5, 7)) - 1]}`;
    const WORDS = { offer: 'Offer', waiting: 'Waiting for the offer', chosen: 'Chosen, not applied', refused: 'Refused', withdrawn: 'Withdrawn' };
    const ul = el('ul', 'up-mine-list');
    mineHere.students.forEach((s) => {
      const li = el('li');
      const who = el('div', 'up-mine-who');
      const a = el('a', '', s.name);
      a.href = '/student?id=' + encodeURIComponent(s.id);
      who.append(a, el('span', '', [s.course, s.stage].filter(Boolean).join(' · ')));
      const state = el('div', 'up-mine-state');
      state.append(el('b', `is-${s.state}`, WORDS[s.state]));
      const when2 = s.offer ? `Received ${day(s.offer)}` : s.applied ? `Sent ${day(s.applied)}` : '';
      if (when2) state.append(el('span', '', when2));
      li.append(who, state);
      ul.append(li);
    });
    sec.append(ul);
    return sec;
  }
  // Read again after a shortlist is saved (start() below): only the "Your students here" box is drawn again, or its place kept.
  async function readMineAgain() {
    try { const r = await fetch('/api/branch-universities', { cache: 'no-store' }); if (!r.ok) return; mineHere = ((await r.json()).universities || {})[id] || null; } catch (e) { return; }
    const old = document.querySelector('.up-doc .up-mine, .up-doc .up-mine-spot');
    if (!old) return;
    old.replaceWith(mineHere && mineHere.students.length ? mineSection() : Object.assign(el('span', 'up-mine-spot'), { hidden: true }));
  }
  // "Partners differ" (version 1.6, D3): under a figure two partners give differently, each partner's value and the day it was read.
  // Closed by default; the figure shown stays the main partner's.
  const shortDay = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kathmandu' }).replace(/\bSept\b/, 'Sep'); };
  function differNote(box, list, isMoney = false) {
    if (!box || !Array.isArray(list) || list.length < 2) return;
    const d = el('details', 'up-differ no-print');
    d.append(el('summary', '', 'Partners differ'));
    const ul = el('ul');
    list.forEach((x) => {
      const li = el('li');
      const value = isMoney ? P.plainMoney(x.value) : String(x.value).split('\n').map((l) => l.replace(/^[-*\u2022]\s+/, '').trim()).filter(Boolean).slice(0, 2).join('; ');
      li.append(el('b', '', x.partner), document.createTextNode(` ${value}`));
      if (x.at) li.append(el('span', 'up-differ-at', ` read ${shortDay(x.at)}`));
      ul.append(li);
    });
    d.append(ul);
    box.append(d);
  }
  function renderProfile() {
    const P0 = uni.profile;
    const view = P.present(uni);
    const data = P.pageData(uni, season);
    // Version 1.6 (D3): where the figures come from, and where the partners that offer this university do not agree (fact-present.js).
    const sources = P.sources(uni);
    const diff = P.differences(uni, season);
    const doc = el('article', 'doc up-doc');
    const city = P0.city || uni.city;
    const campuses = P.campusesOf(uni, data.courses);
    // The general requirement card of a level (by its category), for the course cards.
    const levelFor = (g) => P.levelCard(data.levels, g) || {};
    const fees = [...data.courses.flatMap((c) => money(c.fee)), ...data.levels.flatMap((l) => money(l.tuition))];
    // A direct route's own dates for the intake chosen (FactPresent.ownApplyBy, the same in Share): another intake's date never stands
    // in for it (version 1.6, fix round 1: Bangor opened for April/May showed January's "Apply by"); any intake's only without a choice.
    const ownApply = P0.own ? P.ownApplyBy(view, season) : null;
    // The next date still open (a date that has passed is never shown as "Apply by"), else "Closed".
    // The first application deadline still to come (a deposit or CAS date never stands in for it once the deadline has passed).
    const liveLines = P0.own ? [] : P.liveDeadlines(uni, new Date(), season);
    const nextPartner = P.nextApplyBy(liveLines);
    const openOwn = ownApply && ownApply.open;
    const anyDate = P0.own ? ownApply.any : liveLines.length > 0;
    // Version 1.1: an intake whose last CAS deadline has passed is closed for this university (the owner, 29 Nov 2026).
    const deadlineText = data.casClosed && !nextPartner ? `${season ? season.title : data.casClosed.season} closed (${data.casClosed.by === 'application' ? 'application' : 'CAS'} deadline ${data.casClosed.when})`
      : openOwn ? tidyDay(openOwn.when, season && season.title) : nextPartner ? nextPartner.when : (anyDate ? 'Closed' : '');
    const daysText = openOwn ? openOwn.days : nextPartner ? nextPartner.days : null;
    // The intake closed for this university: its CAS date or every apply-by date of it has passed (partner pages), or every intake of
    // the season on the page's own dates has (direct routes). Every course of it is then closed.
    const closedNow = Boolean(data.casClosed && !nextPartner) || (P0.own ? ownApply.closed : liveLines.length > 0 && !nextPartner);

    // the top: picture, logo, name, place, Apply now
    const hero = el('header', 'up-hero' + (P0.banner ? '' : ' no-pic'));
    // The top pictures slide one into the next on their own (the owner, 20 Nov 2026: sliding, not zooming).
    clearInterval(heroTimer);
    clearInterval(galleryTimer);
    // The cover takes the first three pictures and the gallery the others, so no picture is shown twice (the reviewer, 20 Nov 2026).
    const allPics = [P0.banner, ...P0.photos].filter(Boolean).filter((x, k, a) => a.indexOf(x) === k);
    // Up to four pictures all go to the cover; with more, the cover takes three and the gallery the rest (never a gallery of one).
    const heroCount = allPics.length <= 4 ? allPics.length : 3;
    const slides = allPics.slice(0, heroCount);
    // A picture that does not load, or is too small to fill the cover sharply, leaves the cover with its dot; with none left the
    // cover shows its blue colour. So no slide is ever empty, black or white (the owner, 20 Nov 2026).
    const dots = el('div', 'up-dots no-print');
    dots.style.setProperty('--dur', `${HERO_MS}ms`);
    let at = 0;
    const dotList = () => [...dots.querySelectorAll('.up-dot')];
    const heroImgs = () => [...hero.querySelectorAll('.up-hero-img')];
    const show = (k) => {
      const all = heroImgs(); if (!all.length) return;
      const last = at; at = (k + all.length) % all.length;
      all.forEach((x, n) => { x.classList.toggle('is-on', n === at); x.classList.toggle('is-out', n === last && n !== at); });
      dotList().forEach((x, n) => { x.classList.remove('is-on'); x.removeAttribute('aria-current'); if (n === at) { void x.offsetWidth; x.classList.add('is-on'); x.setAttribute('aria-current', 'true'); } });
    };
    // A pause button beside the dots (moving pictures must be stoppable); paused, the dot stops filling.
    let heroPaused = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const heroPlay = el('button', 'up-play-toggle up-hero-play no-print');
    heroPlay.type = 'button';
    const showHeroPlay = () => { heroPlay.classList.toggle('is-paused', heroPaused); heroPlay.setAttribute('aria-label', heroPaused ? 'Play the cover pictures' : 'Pause the cover pictures'); dots.classList.toggle('is-held', heroPaused); };
    heroPlay.addEventListener('click', () => { heroPaused = !heroPaused; showHeroPlay(); show(at); tick(); });
    showHeroPlay();
    const tick = () => { clearInterval(heroTimer); if (heroImgs().length > 1 && !heroPaused) heroTimer = setInterval(() => { if (!document.hidden) show(at + 1); }, HERO_MS); };
    const drop = (im) => {
      const n = heroImgs().indexOf(im); if (n < 0) return;
      im.remove(); if (dotList()[n]) dotList()[n].remove();
      if (!heroImgs().length) { hero.classList.add('no-pic'); dots.remove(); clearInterval(heroTimer); return; }
      dots.hidden = heroImgs().length < 2;
      if (n === at || at >= heroImgs().length) { at = 0; show(0); } else if (n < at) at -= 1;
      tick();
    };
    slides.forEach((src, k) => {
      const im = img(src, 'up-hero-img' + (k === 0 ? ' is-on' : ''), '');
      im.loading = 'eager';
      im.addEventListener('error', () => drop(im));
      im.addEventListener('load', () => { if (im.naturalWidth < 560) drop(im); });
      hero.append(im);
      const d = el('button', `up-dot${k === 0 ? ' is-on' : ''}`); d.type = 'button'; d.setAttribute('aria-label', `Picture ${k + 1}`);
      d.addEventListener('click', () => { show(dotList().indexOf(d)); tick(); });
      dots.append(d);
    });
    if (slides.length > 1) { dots.prepend(heroPlay); hero.append(dots); }
    tick();
    const inner = el('div', 'up-hero-inner');
    const id = el('div', 'up-id');
    const logo = el('div', 'up-logo');
    const initials = () => el('span', '', (uni.name.match(/\b[A-Z]/g) || ['U']).slice(0, 3).join(''));
    const logoSrc = P0.logo || uni.logo; // a page with no logo of its own: the partners' one for this name (facts.js)
    if (logoSrc) { const l = img(logoSrc, '', `${uni.name} logo`); l.addEventListener('error', () => logo.append(initials())); logo.append(l); } else logo.append(initials());
    const words = el('div', 'up-titles');
    words.append(el('h1', '', uni.name));
    const sub = el('div', 'up-sub');
    if (has(city)) sub.append(el('span', 'up-place', city));
    sub.append(el('span', 'up-chip', P0.type === 'college' ? 'International college' : 'University'));
    // No partner to apply through yet (the owner, 5 Dec 2026): NIEC finds a representative first.
    if (uni.noPartner) sub.append(el('span', 'up-chip is-nopartner', 'No active partner'));
    words.append(sub);
    id.append(logo, words);
    inner.append(id);
    if (applyVia) { const go = el('button', 'btn btn-primary up-apply no-print', 'Apply now'); go.type = 'button'; go.addEventListener('click', applyWindow); inner.append(go); }
    hero.append(inner);
    doc.append(hero);

    // four facts
    const facts = el('section', 'up-facts up-reveal');
    const fact = (label, value, small) => { const f = el('div', 'up-fact'); f.append(el('span', 'up-fact-label', label), el('b', value ? '' : 'is-none', value || 'Not given')); if (small) f.append(el('small', '', small)); facts.append(f); return f; };
    fact('Location', city);
    const intakeFact = fact('Intake', data.courses.length || !season ? data.intake : season.title, campuses.length > 1 ? `${campuses.length} campuses` : null);
    const applyFact = fact('Apply by', deadlineText, typeof daysText === 'number' ? (daysText === 0 ? 'Today' : daysText === 1 ? '1 day left' : `${daysText} days left`) : null);
    // The days left as a pill, red within a week, amber within a month (board U4; the same colours as the list's cards).
    if (typeof daysText === 'number') { const sm = applyFact.querySelector('small'); if (sm) sm.className = 'up-days ' + (daysText <= 7 ? 'is-urgent' : daysText <= 30 ? 'is-soon' : ''); }
    fact('Tuition from', fees.length ? `${pretty(Math.min(...fees))} a year` : '', data.courses.length ? `${data.courses.length} courses` : null);
    differNote(intakeFact, diff.intake);
    differNote(applyFact, diff.deadline);
    doc.append(facts);
    // Answer 59 (7 Dec 2026): the list leaves out a place closed for the intake ("Open for applications"); opened all the same (a link,
    // a search by its name, the filter off), its page says so plainly at the top, with the way to another intake. Display only.
    if (season && closedNow) {
      const note = el('div', 'up-closed-note no-print');
      note.setAttribute('role', 'status');
      const words = el('div', 'up-closed-words');
      words.append(el('b', '', `Applications closed for ${season.title}`),
        el('span', '', data.casClosed ? `The ${data.casClosed.by === 'application' ? 'last application' : 'CAS'} deadline was ${data.casClosed.when}.` : 'Every apply-by date for this intake has passed.'));
      const other = el('button', 'btn up-closed-change', 'Change intake');
      other.type = 'button';
      other.addEventListener('click', changeIntake);
      note.append(words, other);
      doc.append(note);
    }
    if (sources.length) {
      // "Sources: Real Dreams (read 4 Dec), Adventus (read 1 Dec)": the first is the one the page shows; the others fill its gaps.
      const line = el('p', 'up-sources');
      line.append(el('b', '', 'Sources:'), document.createTextNode(' ' + sources.map((x) => `${x.partner} (${!x.readable ? 'not read by itself' : x.at ? `read ${shortDay(x.at)}` : 'not read yet'})`).join(', ')));
      // A college read from the Navitas toolkit says so in the same quiet line (fix round 2 of the review of task D).
      line.title = sources.length === 1 && sources[0].toolkit ? 'Read by itself from the Navitas toolkit sheet, on Mondays and Thursdays.' : 'The page shows the first partner\'s figures; the others fill only what it leaves empty.';
      doc.append(line);
    }
    if (mineHere && mineHere.students.length) doc.append(mineSection());
    else doc.append(Object.assign(el('span', 'up-mine-spot'), { hidden: true })); // where "Your students here" goes when one is chosen here

    // video and pictures (the owner, 20 Nov 2026): the pictures fill one large frame edge to edge (no blurred bands) and fade one into
    // the next on their own, with a bar under each that fills while it is shown; a click on a bar goes to it, the mouse over the frame
    // holds it. The video has its own frame beside them and plays only when pressed.
    const pics = allPics.slice(heroCount);
    if (pics.length > 1 || P0.video) {
      const m = el('section', 'up-section up-gallery no-print up-reveal');
      m.append(el('h2', '', P0.video ? 'See the campus' : 'Pictures'));
      const row = el('div', 'up-media' + (P0.video && pics.length > 1 ? ' has-both' : ''));
      if (pics.length > 1) {
        const film = el('div', 'up-film');
        const wrap = el('div', 'up-film-wrap');
        const bars = el('div', 'up-bars');
        const count = el('span', 'up-count', `1 / ${pics.length}`);
        pics.forEach((src, k) => {
          const f = img(src, 'up-frame' + (k === 0 ? ' is-on' : ''), `${uni.name}, picture ${k + 1}`);
          f.loading = k < 2 ? 'eager' : 'lazy';
          const b = el('button', k === 0 ? 'is-on' : ''); b.type = 'button'; b.setAttribute('aria-label', `Picture ${k + 1}`);
          b.append(el('i'));
          b.addEventListener('click', () => { go([...bars.children].indexOf(b)); restart(); });
          // A picture that does not load or is too small to fill the frame sharply leaves with its bar (no empty slide).
          const dropF = () => {
            const n = [...film.querySelectorAll('.up-frame')].indexOf(f); if (n < 0) return;
            f.remove(); b.remove();
            const left = film.querySelectorAll('.up-frame').length;
            if (!left) { wrap.remove(); row.classList.remove('has-both'); if (!row.children.length) m.remove(); return; }
            bars.hidden = count.hidden = left < 2;
            if (n <= at) at = Math.max(0, at - 1);
            go(at); restart();
          };
          f.addEventListener('error', dropF);
          f.addEventListener('load', () => { if (f.naturalWidth < 560 || f.naturalWidth / f.naturalHeight > 2.7) dropF(); });
          film.append(f);
          bars.append(b);
        });
        let at = 0;
        const go = (k) => {
          const frames = [...film.querySelectorAll('.up-frame')];
          if (!frames.length) return;
          at = (k + frames.length) % frames.length;
          frames.forEach((x, n) => x.classList.toggle('is-on', n === at));
          [...bars.children].forEach((x, n) => { x.classList.remove('is-on'); if (n === at) { void x.offsetWidth; x.classList.add('is-on'); } });
          count.textContent = `${at + 1} / ${frames.length}`;
        };
        const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
        // It moves only while it can be seen, is not paused with the button, and the mouse is not resting on it.
        let paused = still; let seen = true;
        const held = () => paused || !seen || film.matches(':hover');
        const restart = () => { clearInterval(galleryTimer); film.classList.toggle('is-held', held()); if (!held()) galleryTimer = setInterval(() => { if (!document.hidden && !held()) go(at + 1); }, GALLERY_MS); };
        film.addEventListener('mouseenter', () => film.classList.add('is-held'));
        film.addEventListener('mouseleave', () => { go(at); restart(); });
        const play = el('button', 'up-play-toggle no-print');
        play.type = 'button';
        const showPlay = () => { play.classList.toggle('is-paused', paused); play.setAttribute('aria-label', paused ? 'Play the pictures' : 'Pause the pictures'); };
        play.addEventListener('click', (e) => { e.stopPropagation(); paused = !paused; showPlay(); go(at); restart(); });
        showPlay();
        film.append(play);
        // The arrow keys move between the pictures once the frame has the focus.
        film.tabIndex = 0;
        film.setAttribute('role', 'region');
        film.setAttribute('aria-roledescription', 'carousel');
        film.setAttribute('aria-label', `${uni.name} pictures`);
        film.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); go(at + (e.key === 'ArrowRight' ? 1 : -1)); restart(); } });
        if ('IntersectionObserver' in window) new IntersectionObserver(([en]) => { seen = en.isIntersecting; if (seen) go(at); restart(); }, { threshold: 0.35 }).observe(film);
        // a swipe on a phone moves too
        let x0 = null;
        film.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
        film.addEventListener('touchend', (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) { go(at + (dx < 0 ? 1 : -1)); restart(); } x0 = null; });
        film.append(count);
        wrap.style.setProperty('--dur', `${GALLERY_MS}ms`);
        wrap.append(film, bars);
        row.append(wrap);
        restart();
      }
      if (P0.video) {
        const id2 = (P0.video.match(/embed\/([\w-]{11})/) || [])[1];
        const v = el('button', 'up-watch');
        v.type = 'button';
        v.setAttribute('aria-label', `Play the ${uni.name} video`);
        if (id2) v.append(img(`https://i.ytimg.com/vi/${id2}/hqdefault.jpg`, 'up-watch-img', ''));
        v.append(el('span', 'up-play'), el('span', 'up-watch-label', 'Watch the video'));
        v.addEventListener('click', () => {
          const f = el('iframe', 'up-video');
          f.src = P0.video.replace('www.youtube.com', 'www.youtube-nocookie.com') + '?rel=0&modestbranding=1&autoplay=1';
          f.title = `${uni.name} video`; f.allow = 'accelerometer; autoplay; encrypted-media; picture-in-picture'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin';
          const box = el('div', 'up-watch is-playing');
          box.append(f);
          v.replaceWith(box);
        });
        row.append(v);
      }
      m.append(row);
      doc.append(m);
    }
    // a short about and the key points
    if (has(P0.about) || P0.keyPoints.length) {
      const a = el('section', 'up-section up-about up-reveal');
      const left = el('div');
      left.append(el('h2', '', 'About'));
      if (has(P0.about)) P0.about.split('\n').filter(Boolean).slice(0, 2).forEach((l) => left.append(el('p', 'up-about-text', l)));
      if (has(P0.website)) { const w = el('a', 'up-web', String(P0.website).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')); w.href = /^https?:/.test(P0.website) ? P0.website : 'https://' + P0.website; w.target = '_blank'; w.rel = 'noopener'; left.append(w); }
      a.append(left);
      // A key point about another intake ("73 courses for January 2027" on the September page) is left out (version 1.6).
      const MONTH_YEAR = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+20\d\d\b/i;
      const points = P0.keyPoints.filter((k) => !season || !MONTH_YEAR.test(k) || season.test(k));
      if (points.length) { const ul = el('ul', 'up-points'); points.forEach((k) => ul.append(el('li', '', k))); a.append(ul); }
      doc.append(a);
    }

    // entry requirements: one card per level
    const catOf = (l) => (LEVEL_ORDER.includes(l.level) ? l.level : (levelOf(l.level) || 'Other courses'));
    // A pathway college's "IFP or IY1" degrees are reached through either programme, so they count for the IFP's and the IY1's cards.
    const viaEither = (lv) => (lv === Lv.IFP || lv === Lv.IY1 ? data.courses.filter((c) => c.level === Lv.EITHER).length : 0);
    const levels = [...data.levels].filter((l) => P0.own || !data.courses.length || data.courses.some((c) => c.level === catOf(l)) || viaEither(catOf(l)) > 0).sort((x, y) => { const i = (l) => { const k = LEVEL_ORDER.indexOf(l.level); return k < 0 ? LEVEL_ORDER.indexOf(levelOf(l.level) || 'Other courses') : k; }; return i(x) - i(y); });
    if (levels.length) {
      const sec = el('section', 'up-section');
      sec.append(el('h2', '', 'Entry requirements'));
      levels.forEach((L) => {
        const card = el('div', 'up-level up-reveal');
        card.dataset.level = lv0(L.level);
        const head = el('div', 'up-level-head');
        const lv = LEVEL_ORDER.includes(L.level) ? L.level : (levelOf(L.level) || '');
        const n = data.courses.filter((c) => c.level === lv).length;
        // The level by its category in the owner's order, with the university's own name for it under it when different.
        const h3 = el('h3', '', lv && lv !== 'Other courses' ? lv : L.level);
        if (lv && lv !== L.level && lv !== 'Other courses') h3.append(el('small', 'up-level-own', L.level));
        head.append(h3);
        // How many of the level's courses ask more than this card (each says so on its own card).
        const more = data.courses.filter((c) => c.level === lv && (differs(c.english, L.english, 'English') || differs(c.academic, L.academic, 'Entry'))).length;
        // One pill: the number of courses, and how many of them ask more than this card (each says so on its own card).
        if (n) { const a = el('a', 'up-level-link no-print'); a.append(el('span', '', `${n} course${n === 1 ? '' : 's'}`)); if (more && L.english) { a.append(el('em', 'up-level-more', `${more} ask${more === 1 ? 's' : ''} more`)); a.title = 'Each course that asks more shows its own requirement on its card'; } a.href = '#lvl-' + (lv || L.level).replace(/\W+/g, '-'); head.append(a); }
        // Fix round 1: the degrees the college's list gives through "IFP or IY1" are counted on both cards, linked to their group.
        const either = viaEither(lv);
        if (either) { const a = el('a', 'up-level-link no-print'); a.append(el('span', '', `${either} course${either === 1 ? '' : 's'} through IFP or IY1`)); a.title = 'Degrees the college lists for the IFP or the IY1 without saying which'; a.href = '#lvl-' + Lv.EITHER.replace(/\W+/g, '-'); head.append(a); }
        card.append(head);
        const money2 = el('div', 'up-money');
        [['Tuition fee', L.tuition], ['Scholarship', L.scholarship]].forEach(([k, v]) => {
          const t = el('div', 'up-money-tile');
          t.append(el('span', 'up-money-k', k));
          const amounts = money(v);
          if (/\d\*/.test(String(v || ''))) t.title = String(v).trim(); // a starred figure ("15500* GBP"): its whole text on hover
          // The scholarship's figure is its own amount (fact-present.js scholarshipAmount, fix round 2 of the review of task D): the largest
          // pound on its lines was often the fee left to pay ("Fess after schl.: £14,000"). With no scholarship amount the words say it.
          const own = k === 'Scholarship' ? schFigure(v) : '';
          if (k === 'Scholarship') t.append(el('b', `up-money-v${own || has(v) ? '' : ' is-none'}`, own || (has(v) ? '' : 'Not given')));
          else t.append(el('b', `up-money-v${amounts.length || has(v) ? '' : ' is-none'}`, amounts.length ? (amounts.length > 1 ? `${pretty(Math.min(...amounts))} to ${pretty(Math.max(...amounts))}` : pretty(Math.min(...amounts))) : (has(v) ? '' : 'Not given')));
          // The words under the amount, without a line that only repeats the amount.
          const extra = uniq(String(v || '').split('\n').map(tidyMoney)).filter((line) => !/^(gross fee:?\s*|ranges from\s*|(starts )?from\s*|up to\s*|to\s*|scholarship (of|upto|up to)?\s*)?£\s?[\d,]+(\s*(to|-)\s*£\s?[\d,]+)?(\s*(a|per|each)\s*year)?\.?$/i.test(line.replace(/^[-*•]\s+/, '').trim()));
          if (extra.length) { const d = el('div', 'up-money-d'); extra.slice(0, 4).forEach((line) => d.append(el('p', '', line.replace(/^[-*•]\s+/, '')))); t.append(d); }
          differNote(t, (diff.levels[L.level] || diff.levels[lv] || {})[k === 'Tuition fee' ? 'tuition' : 'scholarship'], true);
          money2.append(t);
        });
        card.append(money2);
        const reqs = el('div', 'up-reqs');
        [['Entry requirement', L.academic, 'up-ic-cap'], ['English', L.english, 'up-ic-lang']].forEach(([k, v, ic]) => {
          const b = el('div', 'up-req');
          b.append(el('span', `up-req-k ${ic}`, k));
          if (has(v)) { const ul = el('ul'); uniq(String(v).split('\n')).forEach((line) => ul.append(el('li', '', line.replace(/^[-*•]\s+/, '')))); b.append(ul); } else b.append(el('p', 'dim', 'Not given'));
          differNote(b, (diff.levels[L.level] || diff.levels[lv] || {})[k === 'English' ? 'english' : 'academic']);
          reqs.append(b);
        });
        card.append(reqs);
        if (has(L.extra)) { const chips = el('div', 'up-extra'); String(L.extra).split('\n').filter(Boolean).forEach((x) => chips.append(el('span', '', x))); card.append(chips); }
        sec.append(card);
      });
      doc.append(sec);
    }

    // every course of the intake chosen, as a compact list (version 1.6, the owner, 4 Dec 2026, answer 28)
    const intakeName = season ? season.title : data.intake;
    const allClosed = closedNow; // the intake closed for this university (above)
    const uniApply = openOwn ? { when: openOwn.when, days: openOwn.days } : nextPartner ? { when: nextPartner.when, days: nextPartner.days } : null;
    doc.append(coursesSection({ data, P0, campuses, levelFor, catOf, intakeName, allClosed, uniApply }));

    // the deadlines for the intake (the partner's, or the page's own; read automatically, nobody changes them)
    const teamDates = (uni.intakes || []).some((i) => i.editedAt && (i.deadline || i.deadlines));
    if (!P0.own && liveLines.length && !teamDates) {
      const sec = el('section', 'up-section');
      const head = el('div', 'up-courses-head');
      head.append(el('h2', '', `Deadlines for ${season ? season.title : data.intake}`));
      sec.append(head);
      const ul = el('ul', 'up-deadlines');
      liveLines.forEach((d) => ul.append(el('li', '', d)));
      sec.append(ul);
      doc.append(sec);
    } else {
      const wrap = el('div', 'up-section');
      // Only the intakes of the season worked on (the owner, 20 Nov 2026; intake-window.js).
      renderDeadlines(wrap, { ...view, deadlines: view.deadlines.filter((d) => Q1.test(d.name)) });
      doc.append(wrap);
    }
    $('view').replaceChildren(doc);
    motion(doc);
    document.title = `${uni.name} · Universities · Student Recruit 360`;
    const bar = $('toolbar');
    const copy = toolBtn('copy', 'Copy summary');
    copy.addEventListener('click', () => copyProfileSummary(data));
    const print = toolBtn('print', 'Print or save as PDF');
    print.addEventListener('click', () => window.print());
    bar.replaceChildren(...(season ? [IC.bar(season, changeIntake)] : []), copy, print);
  }

  // ---- the courses of the intake chosen: a compact list (version 1.6, the owner, 4 Dec 2026, answer 28) ----
  // A toolbar that stays at the top while the courses are scrolled (a search, the levels with how many courses each, "Show closed"),
  // then one row per course under its level's heading (course-rows.js). A course closed for the intake is hidden until "Show closed".
  // On a pathway college's page the degrees are those its students progress to, and are named so (the owner, answer 29).
  const LIST_ORDER = Lv.LIST_ORDER;
  const { SHORT_LEVEL, CARD_LEVELS } = P;
  const PATHWAY_LEVELS = Lv.PATHWAY_LEVELS;
  let courseQuery2 = '';
  let courseLevel = 'all';
  let showClosed = false;
  function linkFor(name) {
    if (!courseData) return { link: '', notFound: false };
    const all = [...(courseData.profile || []), ...(courseData.general || []), ...Object.values(courseData.intakes || {}).flat()];
    const want = String(name || '').toLowerCase();
    const hit = all.find((c) => c.course.toLowerCase() === want && c.link) || all.find((c) => c.course.toLowerCase() === want);
    return hit ? { link: hit.link || '', notFound: Boolean(hit.notFound) } : { link: '', notFound: false };
  }
  function coursesSection({ data, P0, campuses, levelFor, catOf, intakeName, allClosed, uniApply }) {
    const R = window.CourseRows;
    const sec = el('section', 'up-section up-courses up-clist');
    sec.id = 'courses';
    const top = el('div', 'up-courses-head');
    top.append(el('h2', '', `Courses for ${intakeName}${data.courses.length ? ` (${data.courses.length})` : ''}`));
    sec.append(top);
    if (!data.courses.length) {
      // Nothing for this intake: said plainly, never another intake's courses instead (the owner, 4 Dec 2026).
      const none = el('div', 'up-cempty');
      none.append(el('p', '', `No courses listed for ${intakeName} yet.`));
      if (season) { const b = el('button', 'btn no-print', 'Change intake'); b.type = 'button'; b.addEventListener('click', changeIntake); none.append(b); }
      sec.append(none);
      return sec;
    }
    // A pathway college (version 1.6, D1; the owner, answer 29): its programmes are the IFP, the IY1 and the Pre-Masters, each heading
    // its degrees ("IY1, then this degree") with the route's length, its starting fee and its scholarship; a degree is never shown as
    // direct entry. (pageData has already filed every course under the programme the student starts on.)
    const college = P0.type === 'college' || PATHWAY_RE.test(uni.name) || (data.levels.length > 0 && data.levels.every((l) => PATHWAY_LEVELS.includes(catOf(l))));
    if (college) sec.classList.add('is-college');
    const programme = (g) => college && PATHWAY_LEVELS.includes(g);
    const progression = (g) => college && !PATHWAY_LEVELS.includes(g) && g !== 'Other courses';
    const levelName = (g) => (programme(g) ? Lv.ABBR[g] : progression(g) ? `${g} (progression)` : SHORT_LEVEL[g] || g);
    const groupTitle = (g) => (g === Lv.EITHER ? 'IFP or IY1' : programme(g) ? (Lv.ABBR[g] === g ? g : `${g} (${Lv.ABBR[g]})`) : progression(g) ? `${g} degrees you progress to` : g);
    // The programme's own length from its level row ("Int'l Year One (IYO) (4 years in Scotland)"), else the usual one.
    const durationOf = (g) => { const row = (uni.programs || []).find((p) => Lv.canonical(p.name) === g); return row ? row.duration || '' : ''; };
    const groups = [...LIST_ORDER.filter((g) => data.courses.some((c) => c.level === g)), ...[...new Set(data.courses.map((c) => c.level))].filter((g) => !LIST_ORDER.includes(g))];
    // Only what asks more than the level: the English tests whose score or band is higher, the grade when higher.
    const higherTests = (mine, general) => { if (!String(general || '').trim()) return String(mine || '').split('\n').filter(Boolean); const b = testsOf(general); return String(mine || '').split('\n').filter((line) => { const a = testsOf(line); return Object.keys(a).some((k) => b[k] && (a[k][0] > b[k][0] || (a[k].length > 1 && b[k].length > 1 && a[k][1] > b[k][1]))); }); };
    const rows = [];
    const blocks = groups.map((g) => {
      const items = data.courses.filter((c) => c.level === g).sort((x, y) => x.name.localeCompare(y.name));
      const L = levelFor(g);
      const list = items.map((c) => {
        const fee = P.plainMoney(c.fee || L.tuition);
        const sch = P.plainMoney(c.scholarship || L.scholarship);
        const own = [['English', higherTests(c.english, L.english).join('\n'), L.english], ['Entry', c.academic, L.academic]].filter(([k, mine, general]) => differs(mine, general, k));
        const d = c.deadline ? P.parseDate(c.deadline) : null;
        const days = d ? P.daysLeft(d.date) : (uniApply ? uniApply.days : null);
        const state = allClosed ? 'closed' : R.stateOf(days);
        const { link, notFound } = linkFor(c.full || c.name);
        const tags = [];
        if (notFound) tags.push({ text: 'Course page not found', cls: 'is-warn', title: 'The automatic check found no page for it on the university\'s website' });
        const w = (watch.warnings || []).find((x) => String(x.course).toLowerCase() === (c.full || c.name).toLowerCase());
        if (w) tags.push({ text: { inactive: 'Course page gone', unclear: 'Course page no longer matches', changed: 'Course page changed' }[w.status] || 'Course page to check', cls: 'is-warn', title: w.note || '' });
        const starts = String(c.start || '').split(/,\s*/).filter((x) => x && (!season || season.test(x)));
        const location = c.campus || campuses[0] || uni.city || '';
        // The date the row shows is the date Share gives (version 1.6, fix round 2: a direct route's row showed its intake's date and
        // Share said "Not given"). The course goes by its name, never the line it was written on ("BSc ...: £19,000"): that is what
        // the student's card keeps and what the server finds the course's fee by.
        const applyBy = c.deadline ? c.deadline : (uniApply ? uniApply.when : '');
        const actions = team() && window.ShortlistFor ? window.ShortlistFor.button({ universityId: uni.id, university: uni.name, course: c.name, full: c.full || '', intake: starts[0] || data.intake, level: g, fee, scholarship: sch, duration: c.duration ? P.courseYears(c.duration) : '', location, deadline: applyBy, link, closed: state === 'closed' }) : null;
        const routeRow = !c.duration && programme(g) && c.progression;
        const length = c.duration || (routeRow ? Lv.rowLength(g, durationOf(g)) : '');
        const r = R.row({ name: c.name, link, level: programme(g) ? Lv.rowLabel(g, c.name) : levelName(g), starts: shortIntake(starts.join(', ')) || shortIntake(data.intake), length, lengthFull: routeRow ? (g === Lv.EITHER ? Lv.route(g) : Lv.route(g, durationOf(g))) : '', campus: location, fee, scholarship: sch, scholarshipFull: sch && !c.scholarship && L.scholarship ? L.scholarship : '', applyBy, state, more: own.map(([k, v]) => [k, String(v).split('\n').slice(0, 2).join(' · ')]), tags, actions });
        r.dataset.level = g;
        r.dataset.closed = state === 'closed' ? '1' : '';
        if (w && watch.admin) {
          const ok = el('button', 'p-link no-print', 'Checked');
          ok.type = 'button';
          ok.addEventListener('click', async () => { let done = false; try { done = (await fetch('/api/course-watch/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: w.key }) })).ok; } catch (e) { /* offline */ } if (!done) { window.NiecUI.toast('The course could not be marked as checked: the server did not answer. Try again in a moment.', { type: 'error' }); return; } watch.warnings = watch.warnings.filter((x) => x !== w); render(); });
          (r.querySelector('.cr-sub') || r.querySelector('.cr-words')).append(ok);
          if (w.status !== 'changed') (r.querySelector('.cr-sub') || r.querySelector('.cr-words')).append(findNewButton(w, () => { watch.warnings = watch.warnings.filter((x) => x !== w); location.reload(); }));
        }
        rows.push(r);
        return r;
      });
      const block = el('div', 'up-group');
      block.dataset.level = g;
      block.id = 'lvl-' + g.replace(/\W+/g, '-');
      const gh = el('div', 'up-group-head');
      gh.append(el('h3', '', groupTitle(g)), el('span', 'up-group-count', ''));
      block.append(gh);
      if (programme(g)) {
        // The route, the starting fee and the scholarship of the programme, the same as its rows and Share say (levelCard).
        const route = el('div', 'up-route');
        const part = (k, v, title) => { if (!String(v || '').trim()) return; const x = el('span', 'up-route-part'); x.append(el('b', '', k), document.createTextNode(` ${v}`)); if (title) x.title = title; route.append(x); };
        part('Route:', g === Lv.EITHER ? 'through the IFP (4 years in all) or the IY1 (3 years in all); the college\'s list does not say which for these degrees' : Lv.route(g, durationOf(g)));
        const fee = P.plainMoney(L.tuition);
        part('Starting fee:', fee, String(L.tuition || '').trim() !== fee ? L.tuition : '');
        const sch = String(L.scholarship || '').split('\n').map((x) => P.pounds(x.replace(/^[-*\u2022]\s+/, '').trim())).filter(Boolean);
        part('Scholarship:', sch.slice(0, 2).join('; ') + (sch.length > 2 ? '; ...' : ''), sch.length > 2 ? sch.join('\n') : '');
        if (route.children.length) block.append(route);
      }
      block.append(R.table(programme(g) ? `${groupTitle(g)} and the degrees it leads to` : progression(g) ? `${g} degrees you progress to` : `${g} courses`, list));
      return block;
    });

    // the toolbar that stays at the top
    const tool = el('div', 'up-ctool no-print');
    const line = el('div', 'up-ctool-line');
    const find = el('label', 'up-cfind');
    find.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/></svg>'; // a fixed drawing
    const box = el('input');
    box.id = 'upCourseFind';
    box.type = 'search'; box.placeholder = `Search ${data.courses.length} course${data.courses.length === 1 ? '' : 's'}`; box.setAttribute('aria-label', 'Search the courses'); box.autocomplete = 'off';
    box.value = courseQuery2;
    find.append(box);
    const chips = el('div', 'up-cchips');
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', 'Level');
    const chip = (key, label) => { const b = el('button', 'up-cchip'); b.type = 'button'; b.dataset.key = key; b.append(el('span', '', label), el('span', 'up-cchip-n', '')); b.addEventListener('click', () => { courseLevel = key; apply(); }); chips.append(b); return b; };
    chip('all', 'All');
    groups.forEach((g) => chip(g, levelName(g)));
    const closedBtn = el('button', 'up-cchip up-cclosed');
    closedBtn.type = 'button';
    closedBtn.addEventListener('click', () => { showClosed = !showClosed; apply(); });
    line.append(chips, closedBtn);
    // Board U5: the title and the search on one line, the levels under them, all in the toolbar that stays at the top.
    const titleLine = el('div', 'up-ctool-title');
    titleLine.append(top.firstChild, find);
    top.remove();
    tool.append(titleLine, line, R.head());
    sec.append(tool);
    const note = el('div', 'up-level-note no-print');
    note.hidden = true;
    sec.append(note, ...blocks);
    const none = el('div', 'up-cempty no-print');
    none.hidden = true;
    sec.append(none);

    function apply() {
      const words = courseQuery2.toLowerCase().split(/\s+/).filter(Boolean);
      const hit = (r) => words.every((w) => r.dataset.name.includes(w));
      const byLevel = {}; let closedN = 0; let shown = 0;
      // Fix round 1: when every course of the intake is closed, the levels count the closed courses (never "All 0" beside "Show
      // closed 97"), so the chips agree with the heading; the list still waits for Show closed.
      const noneOpen = rows.every((r) => r.dataset.closed === '1');
      rows.forEach((r) => {
        const closed = r.dataset.closed === '1';
        if (hit(r) && (showClosed || !closed || noneOpen)) byLevel[r.dataset.level] = (byLevel[r.dataset.level] || 0) + 1;
        if (hit(r) && closed && (courseLevel === 'all' || r.dataset.level === courseLevel)) closedN += 1;
        const on = hit(r) && (showClosed || !closed) && (courseLevel === 'all' || r.dataset.level === courseLevel);
        r.hidden = !on;
        if (on) shown += 1;
      });
      blocks.forEach((b) => {
        const n = b.querySelectorAll('.cr-row:not([hidden])').length;
        b.hidden = n === 0;
        const total = b.querySelectorAll('.cr-row').length;
        b.querySelector('.up-group-count').textContent = n === total ? `${total} course${total === 1 ? '' : 's'}` : `${n} of ${total}`;
      });
      chips.querySelectorAll('.up-cchip').forEach((b) => {
        const k = b.dataset.key;
        const n = k === 'all' ? Object.values(byLevel).reduce((a, x) => a + x, 0) : byLevel[k] || 0;
        b.querySelector('.up-cchip-n').textContent = String(n);
        b.classList.toggle('is-on', courseLevel === k);
        b.setAttribute('aria-pressed', String(courseLevel === k));
        b.classList.toggle('is-empty', !n && courseLevel !== k);
        b.title = noneOpen && !showClosed && n ? `${n} closed for ${intakeName}` : '';
      });
      const allClosedN = rows.filter((r) => r.dataset.closed === '1').length;
      closedBtn.hidden = !allClosedN;
      closedBtn.replaceChildren(el('span', '', showClosed ? 'Hide closed' : 'Show closed'), el('span', 'up-cchip-n', String(closedN)));
      closedBtn.classList.toggle('is-on', showClosed);
      closedBtn.setAttribute('aria-pressed', String(showClosed));
      none.hidden = shown > 0;
      if (!shown) {
        const clear = el('button', 'btn', words.length ? 'Clear the search' : 'Show every level');
        clear.type = 'button';
        clear.addEventListener('click', () => { courseQuery2 = ''; box.value = ''; courseLevel = 'all'; apply(); });
        // Version 1.6 (full check, admin 11): a search that only closed courses match says so, with Show closed, never "No course matches.".
        const closedHit = !showClosed && closedN > 0;
        const msg = !words.length && closedHit && allClosedN ? `Every course here is closed for ${intakeName}.`
          : words.length && closedHit ? `No open course matches. ${closedN} closed course${closedN === 1 ? ' matches' : 's match'}.` : 'No course matches.';
        none.replaceChildren(el('p', '', msg), ...(msg.startsWith('Every') ? [] : [clear]));
        if (closedHit && (words.length || allClosedN)) { const b = el('button', 'btn', `Show closed (${closedN})`); b.type = 'button'; b.addEventListener('click', () => { showClosed = true; apply(); }); none.append(b); }
      }
    }
    box.addEventListener('input', () => { courseQuery2 = box.value; apply(); });
    // A link with ?q= (a subject) or ?level= (the student card's level) opens with the search and the level set.
    const params = new URLSearchParams(location.search);
    const asked = params.get('q');
    // A link with ?level= carries the student card's level (Foundation, Postgraduate, ...), read as the page's levels.
    const lv = (CARD_LEVELS[params.get('level')] || []).find((g) => groups.includes(g));
    if (asked && !courseQuery2) { courseQuery2 = asked.replace(/[^\w\s-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); box.value = courseQuery2; }
    if (lv && courseLevel === 'all') courseLevel = lv;
    apply();
    if ((asked || lv) && !sec.dataset.scrolled) { sec.dataset.scrolled = '1'; setTimeout(() => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }), 400); }
    return sec;
  }
  // Change intake: the question again, in the page, then the page of the intake pressed.
  async function changeIntake() {
    const code = await IC.ask($('view'), { highlight: season ? season.code : '' });
    season = IC.season(code);
    courseLevel = 'all'; showClosed = false;
    const back = document.querySelector('a[href^="/universities"]:not([href*="u="])');
    if (back && !BACKUP) back.href = IC.href('/universities', code);
    render();
    window.scrollTo(0, 0);
  }
  // Things come into view as the page is scrolled (each card rises and fades in, a little after the one before), and the amounts in
  // the four tiles count up once. Nothing moves for a reader who asked for less motion; anything not yet shown appears after a moment
  // anyway, so the page is never left half empty (printing shows everything).
  let heroTimer = null;
  let galleryTimer = null;
  // 🔴 CSS CHANGED (2026-11-20): how long each gallery picture is shown (the bar under it fills in the same time) | from: 4.5 seconds | to: 3.5 seconds
  // 🔴 CSS CHANGED (2026-11-20): the cover dots fill in this time (set as --dur from here) | from: plain dots | to: the active dot fills like a progress bar over 4.5 seconds
  const HERO_MS = 4500; // each cover picture (one second faster, the owner, 20 Nov 2026)
  const GALLERY_MS = 3500; // how long each picture of the gallery is shown (the owner, 20 Nov 2026: one second faster)
  function motion(doc) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const parts = [...doc.querySelectorAll('.up-reveal')];
    if (reduce || !('IntersectionObserver' in window)) { parts.forEach((x) => x.classList.add('is-in')); return; }
    document.documentElement.classList.add('up-motion');
    const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    parts.forEach((x) => io.observe(x));
    window.addEventListener('beforeprint', () => parts.forEach((x) => x.classList.add('is-in')));
    doc.querySelectorAll('.up-fact b').forEach((b) => {
      const m = /^£([\d,]+)(.*)$/.exec(b.textContent);
      if (!m) return;
      const end = Number(m[1].replace(/,/g, '')); const rest = m[2]; const t0 = performance.now();
      const step = (t) => { const k = Math.min(1, (t - t0) / 900); b.textContent = `£${Math.round(end * (1 - Math.pow(1 - k, 3))).toLocaleString('en-GB')}${rest}`; if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }
  // The same short summary to paste into WhatsApp or an email as on the other pages.
  async function copyProfileSummary(data) {
    const P0 = uni.profile;
    const out = [`*${uni.name}*${has(P0.city || uni.city) ? ` (${P0.city || uni.city})` : ''}`];
    if (has(P0.website)) out.push(String(P0.website));
    out.push(`${season ? season.title : data.intake} intake`);
    (P0.own ? [] : P.liveDeadlines(uni, new Date(), season)).slice(0, 3).forEach((d) => out.push(d));
    data.levels.forEach((L) => {
      out.push('', `*${L.level}*`);
      [['Tuition fee', L.tuition], ['Scholarship', L.scholarship], ['Entry', L.academic], ['English', L.english]].forEach(([k, v]) => { if (has(v)) out.push(`${k}: ${flat(v)}`); });
    });
    try { await navigator.clipboard.writeText(out.join('\n')); window.NiecUI.toast('Summary copied. Paste it into WhatsApp or an email.', { type: 'success' }); } catch (e) { window.NiecUI.toast('Could not copy.', { type: 'error' }); }
  }

  // ---- the page ----
  function render() {
    // Every university in the one page layout (the owner, 20 Nov 2026): a page with no partner profile gets an empty one of its own,
    // so its own requirements, courses and dates show the same way.
    if (!BACKUP) {
      if (!uni.profile) uni.profile = { own: true, type: PATHWAY_RE.test(uni.name) ? 'college' : 'university', intake: (season || window.IntakeWindow.of()).label, logo: '', banner: '', photos: [], video: '', about: '', keyPoints: [], website: uni.website || '', city: uni.city || '', deadlines: [], levels: [], courses: [] };
      renderProfile(); return;
    }
    const view = P.present(uni);
    const doc = el('article', 'doc');
    const top = el('header', 'doc-head');
    const titles = el('div');
    titles.append(el('h1', '', view.name));
    const sub = el('div', 'doc-sub');
    // Version 1.4 (speed): each part carries a class, so the rule that puts a dot between them names it (see theme.css, .doc-sub).
    if (has(view.city)) sub.append(el('span', 'doc-sub-part', view.city));
    if (has(view.website)) { const a = el('a', 'doc-sub-part', view.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')); a.href = /^https?:\/\//i.test(view.website) ? view.website : 'https://' + view.website.replace(/^[a-z][a-z0-9+.-]*:\/*/i, ''); a.target = '_blank'; a.rel = 'noopener'; sub.append(a); }
    if (applyVia) sub.append(el('span', 'doc-sub-part', `Apply through: ${applyVia.partner}`));
    else if (uni && uni.noPartner) sub.append(el('span', 'doc-sub-part is-nopartner', 'No active partner'));
    if (sub.children.length) titles.append(sub);
    top.append(titles);
    doc.append(top);

    renderDeadlines(doc, view);
    renderTable(doc, view);
    renderCourses(doc, view);
    // What is particular to one intake (its own requirements and notes); its dates are at the top.
    const particular = view.deadlines.filter((d) => has(d.requirements) || has(d.notes));
    if (particular.length) {
      section(doc, particular.length === 1 ? `${particular[0].name} intake` : 'Intakes', (s) => {
        particular.forEach((d) => {
          if (particular.length > 1) s.append(el('h3', '', d.name));
          if (has(d.requirements)) richText(s, d.requirements);
          if (has(d.notes)) richText(s, d.notes);
        });
      });
    }
    if (has(view.overview)) section(doc, 'Why students choose it', (s) => richText(s, view.overview));
    if (view.process.length) {
      section(doc, 'How to apply', (s) => {
        const ol = el('ol', 'steps');
        view.process.forEach((p) => { const li = el('li'); li.append(el('div', 'step-title', p.title)); if (has(p.detail)) { const d = el('div'); richText(d, p.detail); li.append(d); } ol.append(li); });
        s.append(ol);
      });
    }
    // The interview questions are long: folded, opened when needed.
    if (has(view.interview)) {
      section(doc, 'Interview', (s) => {
        const d = el('details', 'fold');
        d.append(el('summary', '', 'Show the interview preparation'));
        richText(d, view.interview);
        s.append(d);
      });
    }
    if (has(view.location)) section(doc, 'Location', (s) => richText(s, view.location));
    if (has(view.notes)) section(doc, 'Payments and other information', (s) => richText(s, view.notes));
    if (view.updatedAt) doc.append(el('div', 'foot', `Updated ${when(view.updatedAt)}`));

    // One jump bar only: jumpBar() below draws it (the old index bar here was a second one, council review 29 Nov 2026).
    const view$ = $('view');
    view$.replaceChildren();
    view$.append(doc);
    document.title = `${view.name} · Universities · Student Recruit 360`;

    const bar = $('toolbar');
    bar.replaceChildren();
    const copy = toolBtn('copy', 'Copy summary');
    copy.addEventListener('click', () => copySummary(view));
    bar.append(copy);
    const print = toolBtn('print', 'Print or save as PDF');
    print.addEventListener('click', () => window.print());
    bar.append(print);
  }

  async function start() {
    if (!id) { location.replace('/universities' + (BACKUP ? '?backup=' + encodeURIComponent(BACKUP) : '')); return; }
    try {
      const [meRes, uniRes] = await Promise.all([fetch('/api/me', { cache: 'no-store' }), fetch((BACKUP ? '/api/restore/snapshot/' + encodeURIComponent(BACKUP) + '/facts/' : '/api/facts/') + encodeURIComponent(id), { cache: 'no-store' })]);
      if (!uniRes.ok) { say('That university is not in Universities.', true); return; }
      me = await meRes.json();
      uni = await uniRes.json();
      // The Application Team shares a course instead of shortlisting it (fact-finder.js): told before anything is drawn.
      if (window.ShortlistFor && window.ShortlistFor.useMe) window.ShortlistFor.useMe(me);
    } catch (e) {
      say('Could not load this page. Please reload.', true);
      return;
    }
    // Four reads that do not depend on each other, fetched together: the page waits for the slowest, not for all four in a row.
    await Promise.all([
      (async () => { if (!BACKUP && window.TeamRules && window.TeamRules.ownTeamBranch(me)) { try { const r = await fetch('/api/branch-universities', { cache: 'no-store' }); if (r.ok) mineHere = ((await r.json()).universities || {})[id] || null; } catch (e) { mineHere = null; } } })(),
      (async () => { if (!BACKUP) { try { const r = await fetch('/api/fact-courses?university=' + encodeURIComponent(id), { cache: 'no-store' }); if (r.ok) courseData = await r.json(); } catch (e) { courseData = null; } } })(),
      (async () => { if (!BACKUP) { try { const r = await fetch('/api/course-watch?university=' + encodeURIComponent(id), { cache: 'no-store' }); if (r.ok) watch = { warnings: [], admin: false, ...(await r.json()) }; } catch (e) { /* the page works without it */ } } })(),
      (async () => { if (!BACKUP) { try { const r = await fetch('/api/apply-through/find?name=' + encodeURIComponent(uni.name || ''), { cache: 'no-store' }); if (r.ok) applyVia = (await r.json()).entry; } catch (e) { applyVia = null; } } })(),
    ]);
    if (team() && window.ShortlistFor) { await window.ShortlistFor.ready(); window.ShortlistFor.onChange(render); window.ShortlistFor.tray(); }
    // A branch's "Your students here" follows the shortlist: a course shortlisted or taken off here shows there at once (it was read
    // once, when the page opened, and kept "Chosen, not applied" for a course already taken off). Only that box is drawn again.
    if (team() && window.ShortlistFor && window.ShortlistFor.onSaved && !BACKUP && window.TeamRules && window.TeamRules.ownTeamBranch(me)) {
      window.ShortlistFor.onSaved(readMineAgain);
    }
    // Version 1.6: the intake first (the address, else the one chosen in this tab, else the question), then the page of that intake.
    if (!BACKUP) {
      let code = IC.current();
      if (!code) code = await IC.ask($('view'), {});
      IC.remember(code);
      season = IC.season(code);
      const back = document.querySelector('a[href="/universities"]');
      if (back) back.href = IC.href('/universities', code);
    }
    render();
  }
  // A bar of quick jumps under the title (the owner, 25 Nov 2026): the page is long, so each of its sections is one press away. It is made from the page's own headings and stays at the top while scrolling.
  (function jumpBar() {
    const main = document.querySelector('main'); if (!main) return;
    let timer;
    const short = (t) => String(t || '').replace(/^Courses for .*/, 'Courses').replace(/^Deadlines for .*/, 'Deadlines');
    const build = () => {
      const heads = [...main.querySelectorAll('h2')].filter((h) => h.offsetParent !== null && !h.closest('.up-jump') && !h.closest('.ic-ask'));
      // Version 1.6: only the bar made here (nav.up-jump). The courses' row of levels had the same class and was found and removed
      // instead, so neither bar showed; that row is now the courses' toolbar (.up-ctool).
      const old = main.querySelector('nav.up-jump');
      const height = (nav) => document.documentElement.style.setProperty('--up-jump-h', `${nav ? nav.offsetHeight : 0}px`); // the courses' toolbar stays just under it
      if (heads.length < 3) { if (old) old.remove(); height(null); return; }
      const key = heads.map((h) => short(h.textContent)).join('|');
      if (old && old.dataset.key === key) { height(old); return; }
      if (old) old.remove();
      const nav = document.createElement('nav'); nav.className = 'up-jump no-print'; nav.dataset.key = key; nav.setAttribute('aria-label', 'Jump to a section');
      heads.forEach((h, i) => {
        h.id = h.id || 'up-sec-' + i; h.style.scrollMarginTop = '72px';
        const a = document.createElement('a'); a.href = '#' + h.id; a.textContent = short(h.textContent);
        a.addEventListener('click', (e) => { e.preventDefault(); h.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
        nav.append(a);
      });
      const msg = main.querySelector('.msg') || main.querySelector('.page-head');
      if (msg) msg.after(nav); else main.prepend(nav);
      height(nav);
      mark();
    };
    // The link of the section being read is the current one (board U4: dark words, a green line under them).
    function mark() {
      const nav = main.querySelector('nav.up-jump');
      if (!nav) return;
      const links = [...nav.querySelectorAll('a')];
      let at = 0;
      links.forEach((a, i) => { const h = document.getElementById(a.hash.slice(1)); if (h && h.getBoundingClientRect().top <= 90) at = i; });
      links.forEach((a, i) => { if (i === at) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    }
    let marking = 0;
    window.addEventListener('scroll', () => { if (!marking) marking = requestAnimationFrame(() => { marking = 0; mark(); }); }, { passive: true });
    new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(build, 250); }).observe(main, { childList: true, subtree: true });
  })();
  if (BACKUP) { const back = document.querySelector('a[href="/universities"]'); if (back) back.href = '/universities?backup=' + encodeURIComponent(BACKUP); }
  start();
})();
