// The commission structure of each intake, on a B2B partner and on a Partner University (answer 72, the owner, 10 Dec 2026).
//
// On the opened partner (b2b-page.js and direct-page.js call CommissionStructure.mount): a section "Commission structure by intake",
// each intake's details (answer 75: grouped by university, a search, the count, the PDF, the day saved and by whom; an intake switch) and
// for Admin and the Manager (answer 35) "Upload commission structure (PDF)", Edit and Remove on each rate, "Add a rate" and "Remove table".
// Upload: choose the intake and the PDF. The PDF is read here, in the browser (pdf.js, vendor/, loaded only now): its text with
// positions becomes lines and cells (commission-parse.js linesFromItems), then the table (parseRows). A window shows every row to
// check: each cell can be changed, rows removed and added, a university that is not in Universities is marked. Nothing is kept until
// Save (the rule of 16 Nov 2026): the PDF is uploaded and the table saved together; Cancel keeps nothing. A PDF with no text (a scan)
// says so and is kept as the PDF only, with any rows Admin types in.
// A grid of logos (UNIVERSITY | COMMISSION STRUCTURE twice side by side, the university cells pictures; a partner's PDF of 10 Dec 2026) is
// read cell by cell (commission-parse.js gridRows, with the page's ruling lines and pictures from getOperatorList): the window then
// shows the PDF's pages as pictures beside the table (above it on a narrow window), each row says where it is ("Page 1 · row 3 ·
// left") and outlines its cell on the page, typing a university suggests the names in Universities and the first row of a cell fills
// that cell's other rows. Save asks for every university read from a logo first (an empty one would mean every university).
(function () {
  const P = () => window.Portal;
  const say = (t, bad) => window.NiecUI.toast(t, { type: bad ? 'error' : 'success' });
  const CP = () => window.CommissionParse;
  const LEVELS = ['Undergraduate', 'Postgraduate', 'Foundation', 'Year One', 'Pre-Masters', 'All'];
  const MAX_PDF = 10 * 1024 * 1024;
  const MAX_ROWS = 600; // commission-structure.js LIMITS.rows
  let choices = null; // { intakes, universities } from the server, once per page
  const loadChoices = () => { if (!choices) choices = P().api('/api/commission-structures').catch((e) => { choices = null; throw e; }); return choices; };
  const inUniversities = (list, name) => Boolean(name && window.UniNames && window.UniNames.find(list, name));
  const dayOf = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\bSept\b/, 'Sep'); };
  const btn = (cls, words, onClick) => { const b = P().el('button', cls, words); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; };
  // A season key, newest intake first in the list ("Sep Intake 2026" -> "2026-09").
  const keyOf = (name) => { const m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\b[^\d]{0,20}(\d{4})\b/i.exec(String(name || '')); if (!m) return String(name || ''); const i = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1].toLowerCase()); return `${m[2]}-${String([1, 1, 1, 5, 5, 5, 5, 5, 9, 9, 9, 9][i]).padStart(2, '0')}`; };
  const fileLink = (kind, partner, fileId) => {
    const f = (partner.agreements || []).find((a) => a.id === fileId);
    if (!f) return null;
    const a = P().el('a', 'bp-link cs-pdf', `${f.name} ↗`);
    a.href = kind === 'b2b' ? `/api/b2b/${partner.id}/files/${f.id}?open=1` : `/api/direct/${partner.id}/files/${f.id}`;
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  };
  const kindWords = (r) => (r.kind === 'percent' ? 'Rate' : r.kind === 'amount' ? 'Amount' : 'As written');

  // ---- reading the PDF (in the page; nothing is sent while reading) ----
  let reader = null;
  const vendorUrl = (name) => new URL(`vendor/${name}`, document.baseURI).href;
  function loadReader() {
    if (!reader) {
      reader = import(vendorUrl('pdf.min.mjs')).then((lib) => {
        if (!lib || !lib.getDocument) throw new Error('The PDF reader did not load.');
        lib.GlobalWorkerOptions.workerSrc = vendorUrl('pdf.worker.min.mjs');
        return lib;
      }, () => { reader = null; throw new Error('The PDF reader did not load. Check the connection and try again.'); });
    }
    return reader;
  }
  async function readPdf(file) {
    const lib = await loadReader();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const doc = await lib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
    const items = [];
    const boxes = []; // the ruling lines and pictures of each page: a grid of logos and commission cells is read cell by cell
    const pages = Math.min(doc.numPages, 40);
    for (let n = 1; n <= pages; n += 1) {
      const page = await doc.getPage(n);
      const text = await page.getTextContent();
      text.items.forEach((it) => { if (it && typeof it.str === 'string') items.push({ str: it.str, transform: it.transform, width: it.width, height: it.height, page: n }); });
      try {
        const ops = await page.getOperatorList();
        CP().geometryFromOps(ops.fnArray, ops.argsArray, lib.OPS).forEach((b) => boxes.push({ ...b, page: n }));
      } catch (e) { /* no lines: the grid is read from the gaps */ }
    }
    try { await doc.destroy(); } catch (e) { /* already closed */ }
    const lines = CP().linesFromItems(items);
    const grid = lines.length ? CP().gridRows(items, boxes) : null;
    if (grid) return { pages: doc.numPages, lines, ...grid, bytes };
    return { pages: doc.numPages, lines, ...CP().parseRows(lines), bytes };
  }

  // ---- the PDF's pages as pictures beside the table (a grid of logos is read by Admin from them) ----
  // Drawn here, in the page, from the PDF already chosen (nothing is sent). A click on a page shows it larger; a row's place outlines
  // its cell on the page.
  function pictures(bytes, holder) {
    const { el } = P();
    const pagesBox = {};
    let docP = null;
    const open = () => { if (!docP) docP = loadReader().then((lib) => lib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise); return docP; };
    const draw = async (n, width) => {
      const doc = await open();
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(4, Math.max(0.5, (width * (window.devicePixelRatio || 1)) / base.width));
      const vp = page.getViewport({ scale });
      const canvas = el('canvas', 'cs-page-canvas');
      canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const v = page.view;
      return { canvas, view: { x: v[0], y: v[1], w: v[2] - v[0], h: v[3] - v[1] } };
    };
    const ready = open().then(async (doc) => {
      const count = Math.min(doc.numPages, 20);
      const width = Math.max(240, holder.clientWidth || 420);
      for (let n = 1; n <= count; n += 1) {
        const fig = el('figure', 'cs-page');
        const cap = el('figcaption', 'cs-page-cap', `Page ${n} of ${doc.numPages}`);
        const frame = el('button', 'cs-page-frame'); frame.type = 'button';
        frame.setAttribute('aria-label', `Page ${n}: show larger`); frame.title = 'Show this page larger';
        fig.append(cap, frame);
        holder.append(fig);
        const { canvas, view } = await draw(n, width);
        frame.append(canvas);
        pagesBox[n] = { fig, frame, view };
        frame.addEventListener('click', () => zoom(n));
      }
      if (doc.numPages > count) holder.append(el('p', 'cs-page-more', `Pages ${count + 1} to ${doc.numPages}: open the PDF to see them.`));
    }).catch(() => { holder.replaceChildren(el('p', 'cs-page-more', 'The pages could not be drawn here. Open the PDF beside this window to read the logos.')); });
    // Outline a cell (PDF units) on its page and bring the page into view.
    let mark = null;
    const show = (place, scroll) => ready.then(() => {
      if (mark) { mark.remove(); mark = null; }
      const pg = place && pagesBox[place.page];
      if (!pg) return;
      if (place.box) {
        const { x, y, w, h } = pg.view; const b = place.box;
        mark = el('span', 'cs-page-mark');
        mark.style.left = `${((b.x0 - x) / w) * 100}%`; mark.style.width = `${((b.x1 - b.x0) / w) * 100}%`;
        mark.style.top = `${((y + h - b.y1) / h) * 100}%`; mark.style.height = `${((b.y1 - b.y0) / h) * 100}%`;
        pg.frame.append(mark);
      }
      if (scroll) {
        const target = mark || pg.fig;
        const hb = holder.getBoundingClientRect(); const tb = target.getBoundingClientRect();
        if (tb.top < hb.top || tb.bottom > hb.bottom) holder.scrollTop += tb.top - hb.top - (hb.height - Math.min(tb.height, hb.height)) / 2;
      }
    });
    // A page larger, over the window's pictures and table; a click or Escape closes it.
    let big = null;
    const unzoom = () => { if (big) { big.remove(); big = null; } };
    const zoom = async (n) => {
      unzoom();
      const area = holder.closest('.cs-split') || holder;
      big = el('div', 'cs-zoom');
      big.tabIndex = -1; big.setAttribute('role', 'dialog'); big.setAttribute('aria-label', `Page ${n}, larger`);
      const bar = el('div', 'cs-zoom-bar');
      bar.append(el('span', '', `Page ${n} · click the page or press Escape to close`));
      big.append(bar);
      area.append(big);
      const mine = big;
      const { canvas } = await draw(n, Math.max(600, (area.clientWidth || 900) - 40));
      if (big !== mine) return;
      big.append(canvas);
      big.addEventListener('click', unzoom);
      big.focus();
    };
    holder.closest('dialog').addEventListener('keydown', (e) => { if (e.key === 'Escape' && big) { e.preventDefault(); e.stopPropagation(); unzoom(); } }, true);
    return { show, close: () => { unzoom(); if (docP) docP.then((d) => d.destroy()).catch(() => {}); } };
  }

  // ---- the window that checks the table before it is saved ----
  function review({ kind, partner, intake, file, read, rows, fileId, after }) {
    const { el, dialog } = P();
    return loadChoices().then((ch) => dialog(read ? 'Check the commission structure' : `Correct the commission structure`, (body, close) => {
      const dlg = body.closest('dialog'); if (dlg) dlg.classList.add('cs-dialog');
      const top = el('div', 'cs-top');
      const pick = P().field('Intake', { kind: 'select', choices: ch.intakes, value: intake, required: true });
      pick.wrap.classList.add('cs-intake');
      const what = el('div', 'cs-what');
      what.append(el('span', 'cs-partner', partner.name));
      if (file) what.append(el('span', 'cs-file', `${file.name}${read ? ` · ${read.pages} page${read.pages === 1 ? '' : 's'}` : ''}`));
      else if (fileId) { const a = fileLink(kind, partner, fileId); if (a) what.append(a); }
      top.append(what, pick.wrap);
      body.append(top);
      const noText = read && !read.lines.length;
      const grid = Boolean(read && read.grid);
      if (noText) body.append(el('p', 'cs-notice is-warn', 'This PDF has no text the portal can read: it is kept as the PDF. Type the rows below if you want them on the partner, or save the PDF alone.'));
      else if (grid) {
        const n = read.rows.length; const c = read.grid.cells;
        body.append(el('p', 'cs-notice', `Read from the PDF: ${n} row${n === 1 ? '' : 's'} from ${c} commission cell${c === 1 ? '' : 's'}. Its universities are logos: type each one from the pages beside the table (each row says its page, row and side; click it to outline the cell). Typing the university in the first row of a cell fills that cell's other rows. Nothing is kept until you press Save; Cancel keeps nothing (not the PDF either).`));
      } else if (read) body.append(el('p', 'cs-notice', `Read from the PDF: ${read.rows.length} row${read.rows.length === 1 ? '' : 's'}. Check every row against the PDF and correct any cell. Nothing is kept until you press Save; Cancel keeps nothing (not the PDF either).`));
      else body.append(el('p', 'cs-notice', 'Correct any cell, remove or add rows. Nothing changes until you press Save.'));
      const unmatchedLine = el('p', 'cs-unmatched');
      body.append(unmatchedLine);
      const toTypeLine = el('p', 'cs-totype');
      toTypeLine.hidden = true;
      if (grid) body.append(toTypeLine);
      // A grid of logos: the pages as pictures beside the table (above it on a narrow window).
      let split = null; let pics = null;
      if (grid && read.bytes) {
        dlg.classList.add('cs-grid');
        split = el('div', 'cs-split');
        const picsBox = el('div', 'cs-pics');
        picsBox.setAttribute('aria-label', 'The pages of the PDF');
        const main = el('div', 'cs-main');
        split.append(picsBox, main);
        body.append(split);
        pics = pictures(read.bytes, picsBox);
        dlg.addEventListener('close', () => pics.close());
      }
      const into = split ? split.querySelector('.cs-main') : body;

      const wrap = el('div', 'cs-table-wrap');
      const table = el('table', 'cs-table cs-edit');
      const head = el('tr');
      ['University', 'Level', 'Commission', 'Notes', ''].forEach((t) => head.append(el('th', '', t)));
      const thead = el('thead'); thead.append(head);
      const tbody = el('tbody');
      table.append(thead, tbody);
      wrap.append(table);
      into.append(wrap);
      const listId = `cs-levels-${Math.random().toString(36).slice(2, 8)}`;
      const dl = el('datalist'); dl.id = listId; LEVELS.forEach((l) => { const o = el('option'); o.value = l; dl.append(o); }); body.append(dl);
      // Typing a university suggests the names in Universities (the list this window already has).
      const uniListId = `cs-unis-${Math.random().toString(36).slice(2, 8)}`;
      const udl = el('datalist'); udl.id = uniListId;
      [...new Set((ch.universities || []).map((u) => u.name).filter(Boolean))].sort((a, b) => a.localeCompare(b)).forEach((n) => { const o = el('option'); o.value = n; udl.append(o); });
      body.append(udl);
      const lines = [];
      const countUnmatched = () => {
        // Each name once (deep review 5, 10 Dec 2026: two universities on four rows read "4 universities are not in Universities").
        const n = new Set(lines.map((x) => x.uni.value.trim()).filter((v) => v && !inUniversities(ch.universities, v)).map((v) => v.toLowerCase().replace(/\s+/g, ' '))).size;
        unmatchedLine.textContent = n ? `${n} universit${n === 1 ? 'y is' : 'ies are'} not in Universities (marked): kept as typed. Correct the name if it is a spelling of one that is.` : '';
        unmatchedLine.hidden = !n;
        const t = lines.filter((x) => x.needsUni && !x.uni.value.trim()).length;
        toTypeLine.textContent = t ? `${t} row${t === 1 ? ' needs' : 's need'} a university typed from the pictures.` : '';
        toTypeLine.hidden = !t;
      };
      const addRow = (r = {}, focus = false) => {
        const tr = el('tr');
        const box = (cls, value, label, max) => { const i = el('input', `cs-in ${cls}`); i.type = 'text'; i.value = value || ''; i.maxLength = max; i.setAttribute('aria-label', label); return i; };
        const uni = box('cs-uni', r.university, 'University', 200);
        uni.setAttribute('list', uniListId); uni.autocomplete = 'off';
        if (r.needsUniversity) uni.placeholder = 'Type the university (see the picture)';
        const level = box('cs-level', r.level, 'Level', 60); level.setAttribute('list', listId); level.placeholder = 'All';
        const com = box('cs-com', r.commission, 'Commission', 200); com.placeholder = 'e.g. 15% or £2,000';
        const notes = box('cs-notes', r.notes, 'Notes', 500);
        const uniMark = el('span', 'cs-mark', 'not in Universities');
        const comKind = el('span', 'cs-kind');
        const showUni = () => { const v = uni.value.trim(); if (v) uni.classList.remove('is-wrong'); tr.classList.toggle('is-totype', Boolean(r.needsUniversity) && !v); uniMark.hidden = !v || inUniversities(ch.universities, v); tr.classList.toggle('is-unmatched', !uniMark.hidden); countUnmatched(); };
        const showKind = () => {
          const v = com.value.trim();
          const k = v ? CP().readCommission(v) : null;
          comKind.textContent = !k ? '' : k.kind === 'percent' ? `Rate ${k.value}%` : k.kind === 'amount' ? `Amount ${k.currency || ''} ${Number(k.value).toLocaleString('en-GB')}`.replace('  ', ' ') : 'As written';
          com.classList.remove('is-wrong');
        };
        // The first row of a cell fills the empty university of that cell's other rows (and keeps them in step while they are not
        // typed in themselves).
        const fillCell = () => {
          if (!rec.cell) return;
          const same = lines.filter((x) => x.cell === rec.cell);
          if (same[0] !== rec) return;
          same.slice(1).forEach((x) => { if (!x.uni.value.trim() || x.uni.dataset.auto === '1') { x.uni.value = uni.value; x.uni.dataset.auto = '1'; x.showUni(); } });
        };
        uni.addEventListener('input', (e) => { if (e.isTrusted !== false) delete uni.dataset.auto; showUni(); fillCell(); });
        com.addEventListener('input', showKind);
        const td = (...n) => { const c = el('td'); c.append(...n); return c; };
        const remove = btn('cs-remove', '', () => { tr.remove(); lines.splice(lines.indexOf(rec), 1); countUnmatched(); });
        remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
        remove.title = 'Remove this row'; remove.setAttribute('aria-label', 'Remove this row');
        const uniCell = td(uni, uniMark);
        if (r.place && r.place.page) {
          // Where the row is in the PDF ("Page 1 · row 3 · left"): a click outlines that cell on the page's picture.
          const where = btn('cs-where', ['Page', r.place.page, '· row', r.place.row, r.place.side ? `· ${r.place.side}` : ''].join(' ').trim(), () => { if (pics) pics.show(r.place, true); });
          where.title = 'Outline this cell on the page';
          uniCell.append(where);
          tr.addEventListener('focusin', () => { if (pics) pics.show(r.place, true); });
        }
        tr.append(uniCell, td(level), td(com, comKind), td(notes), td(remove));
        const rec = { tr, uni, level, com, notes, cell: r.cell || '', needsUni: Boolean(r.needsUniversity), showUni };
        if (r.cell && !lines.some((x) => x.cell === r.cell)) tr.classList.add('cs-cell-first');
        if (r.cell) tr.classList.add('cs-in-cell');
        lines.push(rec); tbody.append(tr);
        showUni(); showKind();
        if (focus) setTimeout(() => uni.focus(), 0);
        return rec;
      };
      (rows || []).forEach((r) => addRow(r));
      // Enter moves down the column (it never presses Save: the table is checked first).
      tbody.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !e.target.matches('.cs-in')) return;
        e.preventDefault();
        const cls = [...e.target.classList].find((c) => c !== 'cs-in');
        const next = e.target.closest('tr').nextElementSibling;
        const to = next && next.querySelector('.' + cls);
        if (to) to.focus(); else addRow({}, true);
      });
      const tools = el('div', 'cs-tools');
      tools.append(btn('btn btn-sm cs-add', '+ Add a row', () => addRow({}, true)));
      into.append(tools);
      if (read && read.extra && read.extra.length) {
        const more = el('details', 'cs-extra');
        more.append(el('summary', '', `${read.extra.length} line${read.extra.length === 1 ? '' : 's'} of the PDF not in the table (titles, general terms)`));
        const list = el('ul');
        read.extra.slice(0, 60).forEach((t) => {
          const li = el('li'); li.append(el('span', '', t), btn('cs-extra-add', 'Add as a row', () => { addRow({ notes: t }, true); li.remove(); }));
          list.append(li);
        });
        more.append(list); body.append(more);
      }
      const msg = el('p', 'p-msg'); msg.setAttribute('role', 'alert');
      const foot = el('div', 'p-dialog-foot');
      const save = btn('btn btn-primary', 'Save', async () => {
        msg.textContent = ''; msg.className = 'p-msg';
        const chosen = pick.input.value;
        if (!chosen) { window.NiecUI.fieldError(pick.input, 'Choose the intake.'); return; }
        // A row with anything written in it is kept, its level too (deep review 5: a row left with only its level, "Postgraduate
        // Taught" once its commission was cleared, was dropped without a word); only a wholly empty row is left out.
        const out = lines.map((x) => ({ university: x.uni.value.trim(), level: x.level.value.trim(), commission: x.com.value.trim(), notes: x.notes.value.trim(), x })).filter((r) => r.university || r.level || r.commission || r.notes);
        // A row read from a logo still without its university would be saved as "All universities": it is typed first.
        const noUni = out.filter((r) => r.x.needsUni && !r.university);
        if (noUni.length) {
          noUni.forEach((r) => { r.x.uni.classList.add('is-wrong'); });
          window.NiecUI.fieldError(noUni[0].x.uni, 'Type the university from the picture, or remove the row.');
          noUni[0].x.uni.focus();
          msg.className = 'p-msg error'; msg.textContent = `${noUni.length} row${noUni.length === 1 ? ' has' : 's have'} no university yet: type it from the picture, or remove the row. Nothing was saved.`;
          return;
        }
        const missing = out.filter((r) => !r.commission);
        if (missing.length) {
          missing.forEach((r) => { r.x.com.classList.add('is-wrong'); window.NiecUI.fieldError(r.x.com, 'Write the commission, or remove the row.'); });
          missing[0].x.com.focus();
          msg.className = 'p-msg error'; msg.textContent = `${missing.length} row${missing.length === 1 ? ' has' : 's have'} no commission. Nothing was saved.`;
          return;
        }
        if (!out.length && !file && !fileId) { msg.className = 'p-msg error'; msg.textContent = 'There is nothing to save.'; return; }
        // The server keeps at most MAX_ROWS rows (commission-structure.js LIMITS.rows): said here, before the PDF is sent.
        if (out.length > MAX_ROWS) { msg.className = 'p-msg error'; msg.textContent = `A commission structure holds at most ${MAX_ROWS} rows; this one has ${out.length}. Remove the rows that are not needed. Nothing was saved.`; return; }
        save.disabled = true; dlg.dataset.busy = '1';
        let uploaded = ''; // the PDF sent by this Save: taken away again when the table is refused, so a refused Save keeps nothing (as Cancel)
        try {
          let id = fileId || '';
          if (file) {
            const res = await fetch(`/api/${kind}/${partner.id}/files?name=${encodeURIComponent(file.name)}&kind=commission`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
            const j = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(j.error || 'The PDF could not be uploaded. Nothing was saved.');
            const known = new Set((partner.agreements || []).map((a) => a.id));
            const added = (j.agreements || []).find((a) => !known.has(a.id)) || (j.agreements || [])[j.agreements.length - 1];
            id = added ? added.id : '';
            uploaded = id;
            partner.agreements = j.agreements || partner.agreements;
          }
          await P().api(`/api/${kind}/${partner.id}/commission-structure`, { intake: chosen, fileId: id, rows: out.map(({ x, ...r }) => r) });
          delete dlg.dataset.busy;
          close(true);
          say(`The commission structure of ${chosen} is saved for ${partner.name}.`);
          if (after) after();
        } catch (e) {
          // Deep review 5: a table the server refused leaves no PDF behind (it would fill the partner's files, 60 at most since answer 74, unseen).
          if (uploaded) {
            try { const r = await fetch(`/api/${kind}/${partner.id}/files/${uploaded}/delete`, { method: 'POST' }); const j = await r.json().catch(() => ({})); if (r.ok && j.agreements) partner.agreements = j.agreements; } catch (err) { /* kept among the files */ }
          }
          delete dlg.dataset.busy; save.disabled = false;
          msg.className = 'p-msg error'; msg.textContent = e.message;
        }
      });
      foot.append(btn('btn', 'Cancel', () => close()), save);
      body.append(msg, foot);
      countUnmatched();
    }, { wide: true }));
  }

  // ---- choosing the intake and the PDF ----
  function upload({ kind, partner, after, intake }) {
    const { el, dialog } = P();
    return loadChoices().then((ch) => dialog('Upload commission structure (PDF)', (body, close) => {
      const dlg = body.closest('dialog'); if (dlg) dlg.classList.add('cs-dialog', 'cs-pick');
      const saved = (partner.commissionStructures || []).map((e) => e.intake);
      // The next intake that has no table yet is offered first (December: January of the next year).
      const nowKey = keyOf(new Date().toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }));
      const next = ch.intakes.find((n) => !saved.includes(n) && keyOf(n) > nowKey) || ch.intakes.find((n) => keyOf(n) > nowKey) || ch.intakes[ch.intakes.length - 1];
      // Answer 74: from an old intake's "Upload commission structure", that intake is chosen (offered even when it is no longer listed).
      const offered = intake && !ch.intakes.includes(intake) ? [intake, ...ch.intakes] : ch.intakes;
      const pick = P().field('Intake', { kind: 'select', choices: offered, value: intake || next, required: true });
      body.append(el('p', 'cs-notice', `The PDF is read on this computer and shown as a table to check. Nothing is kept until you press Save in the next window.`), pick.wrap);
      const replaces = el('p', 'cs-replaces');
      const showReplaces = () => { replaces.textContent = saved.includes(pick.input.value) ? `${pick.input.value} already has a commission structure: saving replaces its table (the old PDF stays among the files).` : ''; replaces.hidden = !replaces.textContent; };
      pick.input.addEventListener('change', showReplaces); showReplaces();
      body.append(replaces);
      const input = el('input'); input.type = 'file'; input.accept = '.pdf,application/pdf'; input.hidden = true; input.setAttribute('aria-label', 'Choose the PDF');
      const status = el('p', 'p-msg'); status.setAttribute('role', 'alert');
      const choose = btn('btn btn-primary', 'Choose the PDF', () => { if (!pick.input.value) { window.NiecUI.fieldError(pick.input, 'Choose the intake.'); return; } input.click(); });
      input.addEventListener('change', async () => {
        const file = input.files && input.files[0];
        input.value = '';
        if (!file) return;
        status.className = 'p-msg';
        if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { status.className = 'p-msg error'; status.textContent = 'Choose a PDF.'; return; }
        if (file.size > MAX_PDF) { status.className = 'p-msg error'; status.textContent = 'That PDF is larger than 10 MB, the most a partner\'s file may be.'; return; }
        choose.disabled = true; status.textContent = 'Reading the PDF…';
        let read;
        try { read = await readPdf(file); } catch (e) {
          choose.disabled = false; status.className = 'p-msg error';
          status.textContent = /password/i.test(e && e.message) ? 'This PDF is locked with a password; the portal cannot read it.' : (e && /did not load/.test(e.message) ? e.message : 'This PDF could not be read. It may be damaged; try saving it again as a PDF.');
          return;
        }
        const intake = pick.input.value;
        close(true);
        review({ kind, partner, intake, file, read, rows: read.rows, after });
      });
      const foot = el('div', 'p-dialog-foot');
      foot.append(btn('btn', 'Cancel', () => close()), choose);
      body.append(input, status, foot);
    }));
  }

  // ---- the section on the opened partner ----
  // Answer 75 (the owner, 10 Dec 2026, on a partner's Jan Intake 2027 of 83 rows): "Don't show me the edit version. Give me the details
  // and give me the option to edit: if I want to edit a particular row, I can edit it." Each saved intake reads first as details: a table
  // grouped by university (the university once, its levels under it), a search, the count ("83 rates, 42 universities"), the PDF, and the
  // day saved and by whom; with several intakes, a small switch (newest first). Admin and the Manager edit one rate at a time (Edit on its
  // row: a small window with only that rate), add a rate and remove one (asked first); the server changes only that row.
  const FIRST = 50; // the rates shown before "Show all" on a long table
  const chosen = {}; // the intake shown on each opened partner ("b2b:ID" -> intake), kept while the page is open
  // Review 6 (10 Dec 2026): Show all and the search of each table ("b2b:ID|intake" -> { open, q }), kept while the page is open, so a
  // rate edited, added or removed on a long table (after Show all or a search) stays in view instead of the table folding back.
  const views = {};
  const uniKey = (name) => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const ICONS = {
    pencil: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',
    cross: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };
  const iconBtn = (cls, icon, label, onClick) => { const b = btn(cls, '', onClick); b.innerHTML = ICONS[icon]; b.title = label; b.setAttribute('aria-label', label); return b; };
  // The rows of an intake by university, in the order of the table (the PDF's order), each row with its place in the saved list.
  function groups(entry, own) {
    const out = [];
    const at = new Map();
    entry.rows.forEach((r, index) => {
      const k = uniKey(r.university);
      if (!at.has(k)) { at.set(k, out.length); out.push({ name: r.university || own || 'All universities', university: r.university, universityId: r.universityId, rows: [] }); }
      out[at.get(k)].rows.push({ r, index });
    });
    return out;
  }
  const countWords = (entry) => {
    const unis = new Set(entry.rows.map((r) => uniKey(r.university))).size;
    return `${plural(entry.rows.length, 'rate', 'rates')}, ${plural(unis, 'university', 'universities')}`;
  };

  // The details of one intake: the table grouped by university, with a search when it is long.
  function details(entry, { list, own, canEdit, onEdit, onRemove, view = { open: false, q: '' } }) {
    const { el } = P();
    const box = el('div', 'cs-block-table');
    if (!entry.rows.length) { box.append(el('p', 'cs-none', canEdit ? 'Kept as the PDF only (no rates). Add a rate to write one.' : 'Kept as the PDF only (no rates).')); return box; }
    const t = el('table', 'cs-table cs-read');
    const cols = el('colgroup');
    ['cs-col-l', 'cs-col-c', 'cs-col-n', ...(canEdit ? ['cs-col-a'] : [])].forEach((c) => cols.append(el('col', c)));
    const head = el('tr');
    ['Level', 'Commission', 'Notes'].forEach((x) => { const th = el('th', '', x); th.scope = 'col'; head.append(th); });
    if (canEdit) { const th = el('th', 'cs-a'); th.append(el('span', 'cs-sr', 'Change')); head.append(th); }
    const thead = el('thead'); thead.append(head);
    t.append(cols, thead);
    const span = canEdit ? 4 : 3;
    const all = [];
    groups(entry, own).forEach((g) => {
      const tb = el('tbody', 'cs-group');
      const gh = el('tr', 'cs-group-head');
      const th = el('th', 'cs-u'); th.colSpan = span; th.scope = 'rowgroup';
      th.append(el('span', 'cs-u-name', g.name));
      if (g.university && !g.universityId && !inUniversities(list, g.university)) th.append(el('span', 'cs-mark', 'not in Universities'));
      if (g.rows.length > 1) th.append(el('span', 'cs-u-count', plural(g.rows.length, 'level', 'levels')));
      gh.append(th);
      tb.append(gh);
      const trs = g.rows.map(({ r, index }) => {
        const tr = el('tr', 'cs-rate');
        const c = el('td', 'cs-c'); c.append(el('span', `cs-com-text is-${r.kind}`, r.commission)); c.title = kindWords(r);
        tr.append(el('td', 'cs-l', r.level || 'All levels'), c, el('td', 'cs-n', r.notes || ''));
        if (canEdit) {
          const a = el('td', 'cs-a');
          const what = `${g.name}, ${r.level || 'All levels'}`;
          a.append(iconBtn('cs-row-edit', 'pencil', `Edit ${what}`, () => onEdit(r, index)), iconBtn('cs-row-remove', 'cross', `Remove ${what}`, () => onRemove(r, index, g.name)));
          tr.append(a);
        }
        tr.dataset.find = [g.name, r.level, r.commission, r.notes].join(' ').toLowerCase();
        tb.append(tr);
        return tr;
      });
      t.append(tb);
      all.push({ tb, trs });
    });
    // A long table (a partner's 380 rates) opens with its first universities, about FIRST rates, and "Show all"; a search looks
    // through every rate.
    let seen = 0;
    all.forEach((g) => { g.later = seen >= FIRST; seen += g.trs.length; });
    let open = view.open || !all.some((g) => g.later);
    const more = el('button', 'btn btn-sm cs-show-all');
    more.type = 'button';
    const hiddenRates = all.filter((g) => g.later).reduce((n, g) => n + g.trs.length, 0);
    more.textContent = `Show all ${entry.rows.length} rates (${hiddenRates} more, ${all.filter((g) => g.later).length} more universities)`;
    const limit = () => { all.forEach((g) => { g.tb.hidden = !open && g.later; }); more.hidden = open; };
    more.addEventListener('click', () => { open = true; view.open = true; limit(); });
    limit();
    if (entry.rows.length > 8) {
      const find = el('input', 'cs-find'); find.type = 'search';
      find.placeholder = 'Search a university, level or note';
      find.setAttribute('aria-label', `Search the commission structure of ${entry.intake}`);
      const shown = el('p', 'cs-shown'); shown.hidden = true; shown.setAttribute('aria-live', 'polite');
      const none = el('p', 'cs-none', 'No rate matches.'); none.hidden = true;
      const filter = () => {
        view.q = find.value;
        const q = find.value.trim().toLowerCase();
        let n = 0;
        all.forEach(({ tb, trs }) => { let any = 0; trs.forEach((tr) => { const on = !q || tr.dataset.find.includes(q); tr.hidden = !on; if (on) any += 1; }); tb.hidden = !any; n += any; });
        if (!q) limit(); else more.hidden = true;
        none.hidden = n > 0;
        shown.hidden = !q || !n;
        shown.textContent = `${plural(n, 'rate', 'rates')} of ${entry.rows.length} match.`;
      };
      find.addEventListener('input', filter);
      if (view.q) { find.value = view.q; filter(); }
      box.append(find, shown, t, none, more);
    } else box.append(t, more);
    return box;
  }

  // The small window of one rate (Edit on its row, or Add a rate): only that row's University, Level, Commission and Notes. Nothing is
  // kept until Save (the rule of 16 Nov 2026); Cancel keeps nothing.
  function rateWindow({ kind, partner, entry, row, index, done }) {
    const { el, dialog, field, api } = P();
    const adding = !row;
    return loadChoices().then((ch) => dialog(adding ? 'Add a rate' : 'Edit the rate', (body, close) => {
      const dlg = body.closest('dialog'); if (dlg) dlg.classList.add('cs-dialog', 'cs-rate-dialog');
      const r = row || {};
      body.append(el('p', 'cs-rate-where', `${partner.name} · ${entry.intake}`));
      const form = el('div', 'p-form cs-rate-form');
      const uniList = `cs-rate-unis-${Math.random().toString(36).slice(2, 8)}`;
      const lvList = `cs-rate-levels-${Math.random().toString(36).slice(2, 8)}`;
      const uni = field('University', { value: r.university, max: 200, wide: true, list: uniList, placeholder: kind === 'direct' ? `Leave empty for ${partner.name}` : 'Leave empty for every university' });
      uni.input.autocomplete = 'off';
      const udl = el('datalist'); udl.id = uniList;
      [...new Set((ch.universities || []).map((u) => u.name).filter(Boolean))].sort((a, b) => a.localeCompare(b)).forEach((n) => { const o = el('option'); o.value = n; udl.append(o); });
      const mark = el('span', 'cs-mark', 'not in Universities: kept as typed');
      const showMark = () => { const v = uni.input.value.trim(); mark.hidden = !v || inUniversities(ch.universities, v); };
      uni.input.addEventListener('input', showMark); uni.wrap.append(mark); showMark();
      const level = field('Level', { value: r.level, max: 60, list: lvList, placeholder: 'All levels' });
      level.input.autocomplete = 'off';
      const ldl = el('datalist'); ldl.id = lvList; LEVELS.forEach((l) => { const o = el('option'); o.value = l; ldl.append(o); });
      const com = field('Commission', { value: r.commission, max: 200, required: true, placeholder: 'e.g. 15% or GBP 2,000' });
      const kindLine = el('span', 'p-hint cs-kind');
      const showKind = () => { const v = com.input.value.trim(); const k = v ? CP().readCommission(v) : null; kindLine.textContent = !k ? '' : k.kind === 'percent' ? `Read as a rate of ${k.value}%` : k.kind === 'amount' ? `Read as an amount, ${`${k.currency || ''} ${Number(k.value).toLocaleString('en-GB')}`.trim()}` : 'Kept as written'; };
      com.input.addEventListener('input', showKind); com.wrap.append(kindLine); showKind();
      const notes = field('Notes', { kind: 'area', value: r.notes, max: 500, wide: true });
      notes.input.rows = 3;
      form.append(uni.wrap, level.wrap, com.wrap, notes.wrap, udl, ldl);
      body.append(form);
      const msg = el('p', 'p-msg'); msg.setAttribute('role', 'alert');
      const foot = el('div', 'p-dialog-foot');
      const save = btn('btn btn-primary', adding ? 'Add' : 'Save', async () => {
        msg.textContent = ''; msg.className = 'p-msg';
        if (!com.input.value.trim()) { window.NiecUI.fieldError(com.input, 'Write the commission.'); com.input.focus(); return; }
        save.disabled = true; dlg.dataset.busy = '1';
        const next = { university: uni.input.value.trim(), level: level.input.value.trim(), commission: com.input.value.trim(), notes: notes.input.value.trim() };
        try {
          const was = row ? { university: row.university, level: row.level, commission: row.commission, notes: row.notes } : undefined;
          const j = await api(`/api/${kind}/${partner.id}/commission-structure/row`, { intake: entry.intake, action: adding ? 'add' : 'edit', ...(adding ? {} : { index, was }), row: next });
          delete dlg.dataset.busy;
          close(true);
          say(j.unchanged ? 'Nothing was changed.' : adding ? `The rate is added to ${entry.intake}.` : 'The rate is saved.');
          done(j.commissionStructures);
        } catch (e) { delete dlg.dataset.busy; save.disabled = false; msg.className = 'p-msg error'; msg.textContent = e.message; }
      });
      foot.append(btn('btn', 'Cancel', () => close()), save);
      body.append(msg, foot);
      setTimeout(() => (adding ? uni.input : com.input).focus(), 0);
    }));
  }

  function mount(page, { kind, partner, canEdit, reopen }) {
    const { el, api } = P();
    const sec = el('section', 'bp-panel cs-panel');
    const hd = el('div', 'bp-panel-head');
    hd.append(el('h3', '', 'Commission structure by intake'));
    const after = () => { if (reopen) reopen(); };
    if (canEdit) hd.append(btn('btn btn-sm cs-upload', 'Upload commission structure (PDF)', () => upload({ kind, partner, after }).catch((e) => say(e.message, true))));
    sec.append(hd);
    const list = (partner.commissionStructures || []).slice().sort((a, b) => keyOf(b.intake).localeCompare(keyOf(a.intake)));
    // Answer 74 (the owner, 10 Dec 2026): one commission part. A B2B partner's old "Commission by intake" (a link or a PDF per intake)
    // is read here: an intake with no saved structure shows its old Link and PDF with Upload commission structure; where both exist,
    // the old link shows inside that intake. Nothing stored is changed.
    const sameIntake = (a, b) => keyOf(a).toLowerCase() === keyOf(b).toLowerCase();
    const oldOf = {};
    (partner.commissions || []).forEach((c) => {
      if (!c || !(c.link || c.fileId)) return;
      const name = String(c.intake || '').trim() || 'Intake not named';
      const key = Object.keys(oldOf).find((k) => sameIntake(k, name)) || name;
      const o = oldOf[key] || (oldOf[key] = { intake: key, link: '', fileId: '' });
      if (!o.link && c.link) o.link = c.link;
      if (!o.fileId && c.fileId) o.fileId = c.fileId;
    });
    const oldFor = (intake) => Object.values(oldOf).find((o) => sameIntake(o.intake, intake));
    const oldOnly = Object.values(oldOf).filter((o) => !list.some((e) => sameIntake(e.intake, o.intake)));
    const outLink = (words, href, label) => { const a = el('a', 'bp-link cs-old-link', words); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', label); return a; };
    const oldLinks = (o, onlyLink) => {
      const out = [];
      if (o.link) out.push(outLink('Link ↗', o.link, `The commission link of ${o.intake}`));
      const f = !onlyLink && o.fileId && (partner.agreements || []).find((a) => a.id === o.fileId);
      if (f) out.push(outLink('PDF ↗', kind === 'b2b' ? `/api/b2b/${partner.id}/files/${f.id}?open=1` : `/api/direct/${partner.id}/files/${f.id}`, `The commission PDF of ${o.intake}`));
      return out;
    };
    // A Partner University's commission typed by hand before (level, commission, students), for reading until a structure is saved.
    const typed = !list.length ? (partner.slabs || []).filter((x) => x && (x.level || x.commission || x.students)) : [];
    if (!list.length && !oldOnly.length && !typed.length) sec.append(el('p', 'bp-none', canEdit ? 'None uploaded yet. Upload an intake\'s PDF: the portal reads it into a table for you to check.' : 'None uploaded yet.'));
    const ready = loadChoices().catch(() => ({ universities: [] })); // the Universities names, to mark a university that is not there
    const blocks = [];
    oldOnly.forEach((o) => {
      const block = el('div', 'cs-block cs-block-old');
      const top = el('div', 'cs-block-head');
      const words = el('div', 'cs-block-words');
      words.append(el('span', 'cs-intake-name', o.intake), el('span', 'cs-meta', 'Kept from before: no table yet'));
      const acts = el('div', 'cs-block-acts');
      acts.append(...oldLinks(o, false));
      if (canEdit) acts.append(btn('btn btn-sm cs-upload-old', 'Upload commission structure', () => upload({ kind, partner, intake: o.intake === 'Intake not named' ? '' : o.intake, after }).catch((e) => say(e.message, true))));
      top.append(words, acts);
      block.append(top);
      blocks.push({ key: keyOf(o.intake), block });
    });
    if (typed.length) {
      const block = el('div', 'cs-block cs-block-old cs-typed');
      const top = el('div', 'cs-block-head');
      const words = el('div', 'cs-block-words');
      words.append(el('span', 'cs-intake-name', 'Earlier commission (typed)'), el('span', 'cs-meta', 'Typed by hand before; for reading until a commission structure is saved'));
      top.append(words);
      const t = el('table', 'cs-table');
      const head = el('tr'); ['Level', 'Commission', 'Students'].forEach((x) => head.append(el('th', '', x)));
      const thead = el('thead'); thead.append(head);
      const tbody = el('tbody');
      typed.forEach((x) => { const tr = el('tr'); tr.append(el('td', 'cs-l', x.level || 'All'), el('td', 'cs-c', x.commission || ''), el('td', 'cs-n', x.students || '')); tbody.append(tr); });
      t.append(thead, tbody);
      const box = el('div', 'cs-block-table'); box.append(t);
      block.append(top, box);
      blocks.push({ key: '', block });
    }
    // The saved intakes (answer 75): a switch when there are several, newest first, and the chosen one's details.
    if (list.length) {
      const block = el('div', 'cs-block cs-saved');
      const own = kind === 'direct' ? partner.name : '';
      const key = `${kind}:${partner.id}`;
      const draw = (ch) => {
        const entries = (partner.commissionStructures || []).slice().sort((a, b) => keyOf(b.intake).localeCompare(keyOf(a.intake)));
        if (!entries.length) { after(); return; }
        // The owner (10 Dec 2026): it opens on the season worked now, as every page does (answer 73); the newest when that season has no table.
        const worked = window.IntakeWindow && window.IntakeWindow.workedSheet ? window.IntakeWindow.workedSheet(entries.map((e) => ({ name: e.intake }))) : null;
        const entry = entries.find((e) => e.intake === chosen[key]) || (worked && entries.find((e) => e.intake === worked.name)) || entries[0];
        chosen[key] = entry.intake;
        block.replaceChildren();
        if (entries.length > 1) {
          const sw = el('div', 'cs-switch'); sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Intake');
          entries.forEach((e) => {
            const b = btn(`cs-switch-btn${e === entry ? ' is-on' : ''}`, e.intake, () => { chosen[key] = e.intake; draw(ch); });
            b.setAttribute('aria-pressed', String(e === entry));
            b.append(el('span', 'cs-switch-n', String(e.rows.length)));
            sw.append(b);
          });
          block.append(sw);
        }
        const top = el('div', 'cs-block-head');
        const words = el('div', 'cs-block-words');
        words.append(el('span', 'cs-intake-name', entry.intake), el('span', 'cs-meta', [countWords(entry), entry.savedAt ? `saved ${dayOf(entry.savedAt)}${entry.savedBy ? ` by ${entry.savedBy}` : ''}` : ''].filter(Boolean).join(' · ')));
        top.append(words);
        const acts = el('div', 'cs-block-acts');
        const pdf = fileLink(kind, partner, entry.fileId); if (pdf) acts.append(pdf);
        const was = oldFor(entry.intake); if (was) acts.append(...oldLinks(was, true));
        const done = (structures) => { if (structures) partner.commissionStructures = structures; draw(ch); };
        if (canEdit) {
          acts.append(btn('btn btn-sm cs-add-rate', 'Add a rate', () => rateWindow({ kind, partner, entry, done }).catch((e) => say(e.message, true))));
          acts.append(btn('btn btn-sm cs-remove-intake', 'Remove table', async () => {
            const yes = await window.NiecUI.confirm(`The whole table of ${entry.intake} (${countWords(entry)}) is removed from ${partner.name}. Its PDF stays among the partner's files.`, { title: 'Remove this commission structure?', confirmText: 'Remove', danger: true });
            if (!yes) return;
            try { await api(`/api/${kind}/${partner.id}/commission-structure/delete`, { intake: entry.intake }); say(`The commission structure of ${entry.intake} is removed.`); after(); } catch (e) { say(e.message, true); }
          }));
        }
        top.append(acts);
        block.append(top, details(entry, {
          list: (ch && ch.universities) || [], own, canEdit, view: views[`${key}|${entry.intake}`] || (views[`${key}|${entry.intake}`] = { open: false, q: '' }),
          onEdit: (row, index) => rateWindow({ kind, partner, entry, row, index, done }).catch((e) => say(e.message, true)),
          onRemove: async (row, index, uniName) => {
            const yes = await window.NiecUI.confirm(`${uniName}, ${row.level || 'All levels'}: ${row.commission}. Only this rate is removed from ${entry.intake}; the other rates stay.`, { title: 'Remove this rate?', confirmText: 'Remove', danger: true });
            if (!yes) return;
            try {
              const j = await api(`/api/${kind}/${partner.id}/commission-structure/row`, { intake: entry.intake, action: 'remove', index, was: { university: row.university, level: row.level, commission: row.commission, notes: row.notes } });
              say('The rate is removed.'); done(j.commissionStructures);
            } catch (e) { say(e.message, true); }
          },
        }));
      };
      ready.then(draw);
      blocks.push({ key: keyOf(list[0].intake), block });
    }
    // Newest intake first, the saved ones and the old ones together; the typed commission (no intake) last.
    blocks.sort((a, b) => (!a.key) - (!b.key) || b.key.localeCompare(a.key)).forEach((b) => sec.append(b.block));
    page.append(sec);
    return sec;
  }

  window.CommissionStructure = { mount, readPdf };
}());
