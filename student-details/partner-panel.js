// A partner's own page in Partners (answer 72, the owner, 10 Dec 2026), the parts the opened partner shows for B2B partners and Partner
// Universities alike, in the canvas look of the panel (answer 42, "Simple card" sections): About, Campuses (a B2B partner's offices),
// Current intakes, and Agreements. The page (b2b-page.js, direct-page.js) draws its logo, Website and How to submit, and puts these parts
// in the order of answer 72: logo, Website, About, How to submit, Campuses, Current intakes; Agreements after the contacts.
// What it shows comes from /api/partner-profile (partner-profile.js on the server; Admin and the Manager only). Everything is put on the
// page as text, never as HTML.
//
//   PartnerPanel.load(kind, id)                      the profile, or null when it cannot be read (the panel then shows its other parts)
//   PartnerPanel.about(prof)                         the About words (the card's own, else the one kept in the code), or null
//   PartnerPanel.places(prof)                        the campuses (or offices) as chips, or null when there are none
//   PartnerPanel.intakes(prof)                       the intakes now open, each opening Universities at that intake, or null
//   PartnerPanel.agreements(prof, { api, canUpload, after })   the agreements, newest first, with Upload agreement
(function (root) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const btn = (cls, label, onClick) => { const b = el('button', cls, label); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayOf = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : ''; };
  // The day a file was uploaded, in office time (Nepal), as "10 Dec 2026".
  const uploadedDay = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kathmandu' }).replace(/\bSept\b/, 'Sep'); };
  const size = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((n || 0) / 1024)) + ' KB');
  const say = (t, e) => root.NiecUI && root.NiecUI.toast(t, { type: e ? 'error' : 'success' });
  const MAX = 10 * 1024 * 1024; // the limit of every partner file (direct.js MAX_FILE_BYTES)
  const SHOWN = 4; // the universities named on an intake's line before "and N more"

  async function load(kind, id) {
    try {
      const r = await fetch(`/api/partner-profile/${kind}/${id}`, { cache: 'no-store' });
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }

  function about(prof) {
    if (!prof || !prof.about) return null;
    const box = el('div', 'pp-about');
    box.append(el('p', 'pp-about-text', prof.about));
    // Words kept in the code (from the partner's own website) or taken from its page in Universities say so; the card's own About
    // needs no note.
    if (!prof.aboutOwn) box.append(el('p', 'pp-note', prof.aboutFrom === 'page' ? 'From its page in Universities. Admin can write its own About in Edit.' : 'From its own website. Admin can write its own About in Edit.'));
    return box;
  }

  function places(prof) {
    const list = prof && (prof.campuses || prof.offices) || [];
    if (!list.length) return null;
    const box = el('div', 'pp-chips');
    list.forEach((c) => box.append(el('span', 'pp-chip', c)));
    return box;
  }

  // A university's page in Universities at that intake (answer 26: /universities?u=ID&intake=CODE opens it without asking).
  const uniHref = (u, code) => `/universities?u=${encodeURIComponent(u.id)}&intake=${encodeURIComponent(code)}`;
  const uniLink = (u, code) => { const a = el('a', 'pp-uni', u.name); a.href = uniHref(u, code); return a; };
  function intakes(prof) {
    const list = (prof && prof.intakes) || [];
    if (!list.length) return null;
    const box = el('div', 'pp-intakes');
    // A Partner University with its own page: one chip per intake, each opening its page at that intake.
    const own = prof.kind === 'direct' && list.every((s) => s.universities.length === 1) && new Set(list.map((s) => s.universities[0].id)).size === 1;
    if (own) {
      const chips = el('div', 'pp-chips');
      list.forEach((s) => { const a = el('a', 'pp-chip is-link', s.label); a.href = uniHref(s.universities[0], s.code); a.title = `Open ${s.universities[0].name} in Universities, ${s.title}`; chips.append(a); });
      box.append(chips);
      return box;
    }
    // A B2B partner (or a group such as Navitas): by intake, the universities it represents with courses open in it.
    list.forEach((s) => {
      const row = el('div', 'pp-intake');
      const names = el('div', 'pp-unis');
      const draw = (all) => {
        const shown = all ? s.universities : s.universities.slice(0, SHOWN);
        names.replaceChildren();
        shown.forEach((u, i) => { if (i) names.append(document.createTextNode(', ')); names.append(uniLink(u, s.code)); });
        const more = s.universities.length - shown.length;
        if (more > 0) { names.append(document.createTextNode(' ')); names.append(btn('pp-more', `and ${more} more`, () => draw(true))); }
      };
      draw(false);
      row.append(el('span', 'pp-chip', s.label), names);
      box.append(row);
    });
    return box;
  }

  // The agreements, newest first, each with its upload day (and the day it is valid from), View and Download. No Remove here.
  function agreements(prof, { api, canUpload = false, after } = {}) {
    const box = el('div', 'pp-agreements');
    const list = (prof && prof.agreements) || [];
    if (!list.length) box.append(el('p', 'bp-none', 'No agreement uploaded yet.'));
    list.forEach((a) => {
      const row = el('div', 'pp-agree');
      const words = el('div', 'pp-agree-words');
      words.append(el('span', 'pp-agree-name', a.name));
      const line = [`Uploaded ${uploadedDay(a.uploadedAt)}${a.uploadedBy ? ' by ' + a.uploadedBy : ''}`, a.validFrom ? `valid from ${dayOf(a.validFrom)}` : '', a.size ? size(a.size) : ''].filter(Boolean).join(' · ');
      words.append(el('span', 'pp-agree-line', line));
      const acts = el('div', 'pp-agree-acts');
      const view = el('a', 'btn btn-sm pp-view', 'View'); view.href = `${api}/files/${a.id}?open=1`; view.target = '_blank'; view.rel = 'noopener noreferrer';
      const down = el('a', 'btn btn-sm pp-download', 'Download'); down.href = `${api}/files/${a.id}`; down.setAttribute('download', a.name);
      acts.append(view, down);
      row.append(words, acts);
      box.append(row);
    });
    if (canUpload) { const foot = el('div', 'pp-agree-foot'); foot.append(btn('btn btn-sm pp-upload', 'Upload agreement', () => upload(api, after))); box.append(foot); }
    return box;
  }

  // Upload agreement: a PDF (10 MB at most) and, if wanted, the day it is valid from. The file is kept at once (it is not part of Save).
  function upload(api, after) {
    const P = root.Portal;
    P.dialog('Upload agreement', (body, close) => {
      const form = el('div', 'p-form');
      const fileWrap = el('label', 'p-field p-wide');
      const pick = el('input'); pick.type = 'file'; pick.accept = '.pdf,application/pdf';
      fileWrap.append(el('span', 'p-label', 'The agreement (PDF, 10 MB at most)'), pick);
      const valid = P.field('Valid from (optional)', { kind: 'date', hint: 'The day this agreement or renewal starts.' });
      form.append(fileWrap, valid.wrap);
      const msg = el('div', 'p-msg');
      const wrong = (t) => { msg.textContent = t; msg.className = 'p-msg error'; };
      const foot = el('div', 'p-dialog-foot');
      const ok = btn('btn btn-primary', 'Upload', async () => {
        const f = pick.files && pick.files[0];
        if (!f) { wrong('Choose the agreement PDF first.'); return; }
        if (!/\.pdf$/i.test(f.name)) { wrong('Please choose a PDF.'); return; }
        if (f.size > MAX) { wrong('That file is too large (the limit is 10 MB).'); return; }
        ok.disabled = true; msg.textContent = 'Uploading...'; msg.className = 'p-msg';
        try {
          const q = `name=${encodeURIComponent(f.name)}&kind=agreement${valid.input.value ? '&validFrom=' + encodeURIComponent(valid.input.value) : ''}`;
          const res = await fetch(`${api}/files?${q}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: f });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || 'Could not upload it.');
          close(true); say('Agreement uploaded');
          if (after) after();
        } catch (e) { wrong(e.message); ok.disabled = false; }
      });
      foot.append(btn('btn', 'Cancel', () => close()), ok);
      body.append(form, msg, foot);
    });
  }

  root.PartnerPanel = { load, about, places, intakes, agreements, upload };
}(typeof self !== 'undefined' ? self : this));
