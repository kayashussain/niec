// The commission structure of each intake, on a B2B partner and on a Partner University (answer 72, the owner, 10 Dec 2026).
//
// On the opened partner (b2b-page.js and direct-page.js call CommissionStructure.mount): a section "Commission structure by intake",
// each intake's table (compact, with a search when it is long) and its PDF; for Admin and the Manager (answer 35) "Upload commission
// structure (PDF)", "Correct" and "Remove".
// Upload: choose the intake and the PDF. The PDF is read here, in the browser (pdf.js, vendor/, loaded only now): its text with
// positions becomes lines and cells (commission-parse.js linesFromItems), then the table (parseRows). A window shows every row to
// check: each cell can be changed, rows removed and added, a university that is not in Universities is marked. Nothing is kept until
// Save (the rule of 16 Nov 2026): the PDF is uploaded and the table saved together; Cancel keeps nothing. A PDF with no text (a scan)
// says so and is kept as the PDF only, with any rows Admin types in.
(function () {
  const P = () => window.Portal;
  const say = (t, bad) => window.NiecUI.toast(t, { type: bad ? 'error' : 'success' });
  const CP = () => window.CommissionParse;
  const LEVELS = ['Undergraduate', 'Postgraduate', 'Foundation', 'Year One', 'Pre-Masters', 'All'];
  const MAX_PDF = 10 * 1024 * 1024;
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
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    const items = [];
    const pages = Math.min(doc.numPages, 40);
    for (let n = 1; n <= pages; n += 1) {
      const page = await doc.getPage(n);
      const text = await page.getTextContent();
      text.items.forEach((it) => { if (it && typeof it.str === 'string') items.push({ str: it.str, transform: it.transform, width: it.width, height: it.height, page: n }); });
    }
    try { await doc.destroy(); } catch (e) { /* already closed */ }
    const lines = CP().linesFromItems(items);
    return { pages: doc.numPages, lines, ...CP().parseRows(lines) };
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
      if (noText) body.append(el('p', 'cs-notice is-warn', 'This PDF has no text the portal can read: it is kept as the PDF. Type the rows below if you want them on the partner, or save the PDF alone.'));
      else if (read) body.append(el('p', 'cs-notice', `Read from the PDF: ${read.rows.length} row${read.rows.length === 1 ? '' : 's'}. Check every row against the PDF and correct any cell. Nothing is kept until you press Save; Cancel keeps nothing (not the PDF either).`));
      else body.append(el('p', 'cs-notice', 'Correct any cell, remove or add rows. Nothing changes until you press Save.'));
      const unmatchedLine = el('p', 'cs-unmatched');
      body.append(unmatchedLine);

      const wrap = el('div', 'cs-table-wrap');
      const table = el('table', 'cs-table cs-edit');
      const head = el('tr');
      ['University', 'Level', 'Commission', 'Notes', ''].forEach((t) => head.append(el('th', '', t)));
      const thead = el('thead'); thead.append(head);
      const tbody = el('tbody');
      table.append(thead, tbody);
      wrap.append(table);
      body.append(wrap);
      const listId = `cs-levels-${Math.random().toString(36).slice(2, 8)}`;
      const dl = el('datalist'); dl.id = listId; LEVELS.forEach((l) => { const o = el('option'); o.value = l; dl.append(o); }); body.append(dl);
      const lines = [];
      const countUnmatched = () => {
        const n = lines.filter((x) => x.uni.value.trim() && !inUniversities(ch.universities, x.uni.value.trim())).length;
        unmatchedLine.textContent = n ? `${n} universit${n === 1 ? 'y is' : 'ies are'} not in Universities (marked): kept as typed. Correct the name if it is a spelling of one that is.` : '';
        unmatchedLine.hidden = !n;
      };
      const addRow = (r = {}, focus = false) => {
        const tr = el('tr');
        const box = (cls, value, label, max) => { const i = el('input', `cs-in ${cls}`); i.type = 'text'; i.value = value || ''; i.maxLength = max; i.setAttribute('aria-label', label); return i; };
        const uni = box('cs-uni', r.university, 'University', 200);
        const level = box('cs-level', r.level, 'Level', 60); level.setAttribute('list', listId); level.placeholder = 'All';
        const com = box('cs-com', r.commission, 'Commission', 200); com.placeholder = 'e.g. 15% or £2,000';
        const notes = box('cs-notes', r.notes, 'Notes', 500);
        const uniMark = el('span', 'cs-mark', 'not in Universities');
        const comKind = el('span', 'cs-kind');
        const showUni = () => { const v = uni.value.trim(); uniMark.hidden = !v || inUniversities(ch.universities, v); tr.classList.toggle('is-unmatched', !uniMark.hidden); countUnmatched(); };
        const showKind = () => {
          const v = com.value.trim();
          const k = v ? CP().readCommission(v) : null;
          comKind.textContent = !k ? '' : k.kind === 'percent' ? `Rate ${k.value}%` : k.kind === 'amount' ? `Amount ${k.currency || ''} ${Number(k.value).toLocaleString('en-GB')}`.replace('  ', ' ') : 'As written';
          com.classList.remove('is-wrong');
        };
        uni.addEventListener('input', showUni); com.addEventListener('input', showKind);
        const td = (...n) => { const c = el('td'); c.append(...n); return c; };
        const remove = btn('cs-remove', '', () => { tr.remove(); lines.splice(lines.indexOf(rec), 1); countUnmatched(); });
        remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
        remove.title = 'Remove this row'; remove.setAttribute('aria-label', 'Remove this row');
        tr.append(td(uni, uniMark), td(level), td(com, comKind), td(notes), td(remove));
        const rec = { tr, uni, level, com, notes };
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
      body.append(tools);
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
        const out = lines.map((x) => ({ university: x.uni.value.trim(), level: x.level.value.trim(), commission: x.com.value.trim(), notes: x.notes.value.trim(), x })).filter((r) => r.university || r.commission || r.notes);
        const missing = out.filter((r) => !r.commission);
        if (missing.length) {
          missing.forEach((r) => { r.x.com.classList.add('is-wrong'); window.NiecUI.fieldError(r.x.com, 'Write the commission, or remove the row.'); });
          missing[0].x.com.focus();
          msg.className = 'p-msg error'; msg.textContent = `${missing.length} row${missing.length === 1 ? ' has' : 's have'} no commission. Nothing was saved.`;
          return;
        }
        if (!out.length && !file && !fileId) { msg.className = 'p-msg error'; msg.textContent = 'There is nothing to save.'; return; }
        save.disabled = true; dlg.dataset.busy = '1';
        try {
          let id = fileId || '';
          if (file) {
            const res = await fetch(`/api/${kind}/${partner.id}/files?name=${encodeURIComponent(file.name)}&kind=commission`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
            const j = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(j.error || 'The PDF could not be uploaded. Nothing was saved.');
            const known = new Set((partner.agreements || []).map((a) => a.id));
            const added = (j.agreements || []).find((a) => !known.has(a.id)) || (j.agreements || [])[j.agreements.length - 1];
            id = added ? added.id : '';
            partner.agreements = j.agreements || partner.agreements;
          }
          await P().api(`/api/${kind}/${partner.id}/commission-structure`, { intake: chosen, fileId: id, rows: out.map(({ x, ...r }) => r) });
          delete dlg.dataset.busy;
          close(true);
          say(`The commission structure of ${chosen} is saved for ${partner.name}.`);
          if (after) after();
        } catch (e) {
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
  function upload({ kind, partner, after }) {
    const { el, dialog } = P();
    return loadChoices().then((ch) => dialog('Upload commission structure (PDF)', (body, close) => {
      const dlg = body.closest('dialog'); if (dlg) dlg.classList.add('cs-dialog', 'cs-pick');
      const saved = (partner.commissionStructures || []).map((e) => e.intake);
      // The next intake that has no table yet is offered first (December: January of the next year).
      const nowKey = keyOf(new Date().toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }));
      const next = ch.intakes.find((n) => !saved.includes(n) && keyOf(n) > nowKey) || ch.intakes.find((n) => keyOf(n) > nowKey) || ch.intakes[ch.intakes.length - 1];
      const pick = P().field('Intake', { kind: 'select', choices: ch.intakes, value: next, required: true });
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
  function table(entry, list, own) {
    const { el } = P();
    const box = el('div', 'cs-block-table');
    const t = el('table', 'cs-table');
    const head = el('tr'); ['University', 'Level', 'Commission', 'Notes'].forEach((x) => head.append(el('th', '', x)));
    const thead = el('thead'); thead.append(head);
    const tbody = el('tbody');
    const trs = entry.rows.map((r) => {
      const tr = el('tr');
      const u = el('td', 'cs-u'); u.append(document.createTextNode(r.university || own || 'All universities'));
      if (r.university && !r.universityId && !inUniversities(list, r.university)) { tr.classList.add('is-unmatched'); u.append(el('span', 'cs-mark', 'not in Universities')); }
      const c = el('td', 'cs-c'); c.append(el('span', `cs-com-text is-${r.kind}`, r.commission)); c.title = kindWords(r);
      tr.append(u, el('td', 'cs-l', r.level || 'All'), c, el('td', 'cs-n', r.notes || ''));
      tr.dataset.find = [r.university, r.level, r.commission, r.notes].join(' ').toLowerCase();
      tbody.append(tr);
      return tr;
    });
    t.append(thead, tbody);
    if (entry.rows.length > 8) {
      const find = el('input', 'cs-find'); find.type = 'search'; find.placeholder = `Search ${entry.rows.length} rows`; find.setAttribute('aria-label', `Search the commission structure of ${entry.intake}`);
      const none = el('p', 'cs-none', 'No row matches.'); none.hidden = true;
      find.addEventListener('input', () => { const q = find.value.trim().toLowerCase(); let n = 0; trs.forEach((tr) => { const on = !q || tr.dataset.find.includes(q); tr.hidden = !on; if (on) n += 1; }); none.hidden = n > 0; });
      box.append(find, t, none);
    } else box.append(t);
    if (!entry.rows.length) box.replaceChildren(el('p', 'cs-none', 'Kept as the PDF only (no rows).'));
    return box;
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
    if (!list.length) sec.append(el('p', 'bp-none', canEdit ? 'None uploaded yet. Upload an intake\'s PDF: the portal reads it into a table for you to check.' : 'None uploaded yet.'));
    const ready = loadChoices().catch(() => ({ universities: [] })); // the Universities names, to mark a university that is not there
    list.forEach((entry) => {
      const block = el('div', 'cs-block');
      const top = el('div', 'cs-block-head');
      const words = el('div', 'cs-block-words');
      words.append(el('span', 'cs-intake-name', entry.intake), el('span', 'cs-meta', [`${entry.rows.length} row${entry.rows.length === 1 ? '' : 's'}`, entry.savedAt ? `saved ${dayOf(entry.savedAt)}${entry.savedBy ? ` by ${entry.savedBy}` : ''}` : ''].filter(Boolean).join(' · ')));
      top.append(words);
      const acts = el('div', 'cs-block-acts');
      const pdf = fileLink(kind, partner, entry.fileId); if (pdf) acts.append(pdf);
      if (canEdit) {
        acts.append(btn('btn btn-sm', 'Correct', () => review({ kind, partner, intake: entry.intake, rows: entry.rows, fileId: entry.fileId, after }).catch((e) => say(e.message, true))));
        acts.append(btn('btn btn-sm cs-remove-intake', 'Remove', async () => {
          const yes = await window.NiecUI.confirm(`The table of ${entry.intake} is removed from ${partner.name}. Its PDF stays among the partner's files.`, { title: 'Remove this commission structure?', confirmText: 'Remove', danger: true });
          if (!yes) return;
          try { await api(`/api/${kind}/${partner.id}/commission-structure/delete`, { intake: entry.intake }); say(`The commission structure of ${entry.intake} is removed.`); after(); } catch (e) { say(e.message, true); }
        }));
      }
      top.append(acts);
      block.append(top);
      const slot = el('div');
      block.append(slot);
      ready.then((ch) => slot.replaceChildren(table(entry, (ch && ch.universities) || [], kind === 'direct' ? partner.name : '')));
      sec.append(block);
    });
    page.append(sec);
    return sec;
  }

  window.CommissionStructure = { mount, readPdf };
}());
