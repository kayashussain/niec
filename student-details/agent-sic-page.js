// The agent's pages after Study Info Centre's (the owner, 10 Dec 2026, CLAUDE.md answer 81), joined to the page agent-page.js drew:
//   Commission (the owner's)  Download: an Excel file of the agent's own rates by intake (university, level, rate; never NIEC's rate,
//                             the partner or the share), and "Your earnings": the students with the visa, the amount NIEC entered for
//                             each, the payments NIEC made, the payment requests with their answer, the balance per currency, and
//                             "Payment request" (amount, currency, the student, a note, an invoice PDF up to 5 MB), checked first.
//   Every page                "Your student sign-up link" in the account menu: the public link, its QR code, Copy link and the On / Off
//                             switch (the owner switches it; a team member sees and copies it).
// Everything comes from /api/agent/* (agent-sic.js), which checks every right again.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}` : ''; };
  const money = (n, c) => `${c === 'GBP' ? '£' : 'Rs '}${Number(n).toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  const toast = (m, type = 'success') => { if (window.NiecUI) window.NiecUI.toast(m, { type }); };
  const X_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  async function api(url, body) {
    const res = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Something went wrong. Please try again.');
    return out;
  }
  // A window in the look of Add student (agent-portal.css .ag-win): Esc and the cross close it; focus goes back where it came from.
  function windowOf(id, title, sub) {
    const back = document.activeElement;
    const dlg = document.createElement('dialog');
    dlg.className = 'ag-win ag-sic-win';
    dlg.id = id;
    dlg.setAttribute('aria-labelledby', `${id}T`);
    dlg.innerHTML = `<div class="ag-win-head"><div><h2 id="${id}T">${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div><button type="button" class="ag-x" aria-label="Close" title="Close (Esc)">${X_ICON}</button></div><div class="ag-win-body"></div><div class="ag-win-foot"><p class="ag-msg" role="alert"></p><div class="ag-win-btns"><span class="ag-grow"></span></div></div>`;
    document.body.append(dlg);
    dlg.querySelector('.ag-x').addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => { dlg.remove(); if (back && back.focus && document.contains(back)) back.focus(); });
    return { dlg, body: dlg.querySelector('.ag-win-body'), btns: dlg.querySelector('.ag-win-btns'), msg: dlg.querySelector('.ag-msg') };
  }

  // ---- the Commission download (owner only: the page's own answer is the owner's) ----
  function commissionRows(d) {
    const out = [];
    (d.intakes || []).forEach((it) => (it.universities || []).forEach((u) => (u.rates || []).forEach((r) => out.push([it.intake, u.university, r.level, r.rate]))));
    return out;
  }
  async function downloadCommission(btn, me) {
    btn.disabled = true;
    try {
      const d = await api('/api/agent/commission');
      const rows = commissionRows(d);
      if (!rows.length) { toast('No commission is listed for the intakes now open yet.', 'error'); return; }
      const ExcelJS = await window.NiecSession.loadExcel();
      const wb = new ExcelJS.Workbook();
      wb.creator = 'Student Recruit 360';
      const ws = wb.addWorksheet('Your commission', { views: [{ state: 'frozen', ySplit: 1 }] });
      ws.columns = [{ header: 'Intake', key: 'intake', width: 18 }, { header: 'University', key: 'university', width: 42 }, { header: 'Level', key: 'level', width: 22 }, { header: 'Your commission', key: 'rate', width: 46 }];
      rows.forEach(([intake, university, level, rate]) => ws.addRow({ intake, university, level, rate }));
      const top = ws.getRow(1);
      top.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      top.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
      ws.autoFilter = { from: 'A1', to: 'D1' };
      const buf = await wb.xlsx.writeBuffer();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = `Commission ${String((me && me.agent && me.agent.name) || '').replace(/[\\/:*?"<>|]+/g, ' ').trim()} ${new Date().toISOString().slice(0, 10)}.xlsx`.replace(/\s+/g, ' ');
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast(`${rows.length} rate${rows.length === 1 ? '' : 's'} downloaded.`);
    } catch (e) { toast(e.message, 'error'); } finally { btn.disabled = false; }
  }

  // ---- Your earnings (owner only) ----
  const STATUS_PILL = { Waiting: 'warn', Paid: 'ok', Refused: 'off' };
  function earningsHtml(e) {
    const cur = Object.keys(e.balance || {});
    const tiles = cur.length ? `<div class="ag-tiles ag-earn-tiles">${cur.map((c) => { const b = e.balance[c]; return `<div class="ag-tile"><span>Earned (${esc(c)})</span><b>${esc(money(b.earned, c))}</b></div><div class="ag-tile"><span>Paid to you (${esc(c)})</span><b>${esc(money(b.paid, c))}</b></div><div class="ag-tile ag-tile-strong"><span>Balance (${esc(c)})</span><b>${esc(money(b.balance, c))}</b></div>`; }).join('')}</div>` : '';
    const stu = e.students.length ? `<div class="ag-frame"><table class="ag-table"><thead><tr><th>Student</th><th>University</th><th>Intake</th><th>Your rate</th><th class="num">Earned</th></tr></thead><tbody>${e.students.map((s) => `<tr><td>${s.gone ? esc(s.name) : `<a href="/agent/student?id=${encodeURIComponent(s.id)}">${esc(s.name)}</a>`}</td><td>${esc(s.university) || '<span class="ag-dim">-</span>'}</td><td>${esc(s.intake) || '<span class="ag-dim">-</span>'}</td><td>${esc(s.rate) || '<span class="ag-no">Ask NIEC</span>'}</td><td class="num">${s.amount != null ? esc(money(s.amount, s.currency)) : '<span class="ag-no">To be entered by NIEC</span>'}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="ag-empty">None yet. A student earns once NIEC saves the Visa Received Date.</p>';
    const paid = e.paid.length ? `<div class="ag-frame"><table class="ag-table"><thead><tr><th>Day</th><th class="num">Amount</th><th>Student</th><th>Note</th></tr></thead><tbody>${e.paid.map((p) => `<tr><td>${esc(day(p.date))}</td><td class="num">${esc(money(p.amount, p.currency))}</td><td>${esc(p.student) || '<span class="ag-dim">-</span>'}</td><td>${esc(p.note) || '<span class="ag-dim">-</span>'}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="ag-empty">No payment from NIEC yet.</p>';
    const reqs = e.requests.length ? `<div class="ag-frame"><table class="ag-table"><thead><tr><th>Sent</th><th class="num">Amount</th><th>Student</th><th>Your note</th><th>Invoice</th><th>Status</th></tr></thead><tbody>${e.requests.map((r) => `<tr><td>${esc(day(r.at))}</td><td class="num">${esc(money(r.amount, r.currency))}</td><td>${esc(r.student) || '<span class="ag-dim">-</span>'}</td><td>${esc(r.note) || '<span class="ag-dim">-</span>'}</td><td>${r.invoice ? `<a class="ag-link" href="/api/agent/payment-requests/${encodeURIComponent(r.id)}/invoice">Download</a>` : '<span class="ag-dim">-</span>'}</td><td><span class="ag-pill ${STATUS_PILL[r.status] || ''}">${esc(r.status)}</span>${r.decidedAt ? `<span class="ag-dim">${esc(day(r.decidedAt))}</span>` : ''}${r.answer ? `<span class="ag-dim">NIEC: ${esc(r.answer)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="ag-empty">No request sent yet.</p>';
    return `<div class="ag-earn-head"><div><h2>Your earnings</h2><p class="ag-sub">What you earn on each student who got the visa, what NIEC has paid you and your balance. NIEC enters each amount; until then the student shows "To be entered by NIEC".</p></div><button type="button" class="ag-btn" id="agPayReq"${e.students.some((s) => !s.gone) ? '' : ' disabled title="You can ask for a payment once one of your students has the visa."'}>Payment request</button></div>`
      + tiles
      + `<h3 class="ag-h3">Students with the visa</h3>${stu}`
      + `<h3 class="ag-h3">Payments from NIEC</h3>${paid}`
      + `<h3 class="ag-h3">Your payment requests</h3>${reqs}`;
  }
  async function drawEarnings(sec) {
    let e;
    try { e = await api('/api/agent/earnings'); } catch (err) { sec.innerHTML = `<h2>Your earnings</h2><p class="ag-msg">${esc(err.message)}</p>`; return; }
    sec.innerHTML = earningsHtml(e);
    const btn = sec.querySelector('#agPayReq');
    if (btn) btn.addEventListener('click', () => paymentRequestWindow(e, () => drawEarnings(sec)));
  }
  function paymentRequestWindow(e, after) {
    if (document.getElementById('agPayWin')) return;
    const { dlg, body, btns, msg } = windowOf('agPayWin', 'Payment request', 'Ask NIEC to pay what you earned. NIEC answers it here: Paid or Refused, with a note.');
    const choices = e.students.filter((s) => !s.gone);
    body.innerHTML = `<form class="ag-form" novalidate autocomplete="off">
      <label class="ag-wide">Student<select class="ag-input" name="student">${choices.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}${s.university ? `, ${esc(s.university)}` : ''}${s.amount != null ? ` (${esc(money(s.amount, s.currency))})` : ''}</option>`).join('')}</select></label>
      <label>Amount<input class="ag-input" name="amount" inputmode="decimal" maxlength="14" placeholder="1250.00" /></label>
      <label>Currency<select class="ag-input" name="currency"><option value="GBP">GBP (£)</option><option value="NPR">NPR (Rs)</option></select></label>
      <label class="ag-wide">Note (optional)<textarea class="ag-input" name="note" maxlength="500" placeholder="For example: the commission for the January intake"></textarea></label>
      <label class="ag-wide">Invoice (optional, a PDF of 5 MB or smaller)<input class="ag-input ag-file" name="invoice" type="file" accept=".pdf,application/pdf" /></label>
    </form><p class="ag-hint">Nothing is sent until you check it and press Send.</p>`;
    const f = body.querySelector('form');
    const pick = choices.find((s) => s.amount != null);
    if (pick) { f.student.value = pick.id; f.currency.value = pick.currency; }
    f.student.addEventListener('change', () => { const s = choices.find((x) => x.id === f.student.value); if (s && s.amount != null) f.currency.value = s.currency; });
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'ag-btn ag-plain'; cancel.textContent = 'Cancel';
    const send = document.createElement('button'); send.type = 'button'; send.className = 'ag-btn'; send.textContent = 'Check and send';
    btns.append(cancel, send);
    cancel.addEventListener('click', () => dlg.close());
    send.addEventListener('click', async () => {
      msg.textContent = '';
      const amount = f.amount.value.replace(/,/g, '').trim();
      if (!/^\d{1,9}(\.\d{1,2})?$/.test(amount) || !(Number(amount) > 0)) { msg.textContent = 'Write the amount as a number above 0, for example 1250 or 1250.50.'; f.amount.focus(); return; }
      const file = f.invoice.files && f.invoice.files[0];
      if (file && !/\.pdf$/i.test(file.name)) { msg.textContent = 'The invoice must be a PDF.'; f.invoice.focus(); return; }
      if (file && file.size > 5 * 1024 * 1024) { msg.textContent = 'The invoice is bigger than 5 MB. Save it as a smaller PDF and choose it again.'; f.invoice.focus(); return; }
      const s = choices.find((x) => x.id === f.student.value);
      // Answer 8: what will be sent is shown, and sent only once confirmed.
      const said = document.createElement('span');
      said.textContent = `NIEC gets a payment request of ${money(amount, f.currency.value)} for ${s ? s.name : 'the student'}${f.note.value.trim() ? `, with your note: "${f.note.value.trim()}"` : ''}${file ? `, and the invoice ${file.name}` : ', without an invoice'}.`;
      const ok = window.NiecUI ? await window.NiecUI.confirm(said, { title: 'Send this payment request?', confirmText: 'Send' }) : true;
      if (!ok) return;
      send.disabled = true;
      try {
        const q = new URLSearchParams({ amount, currency: f.currency.value, student: f.student.value, note: f.note.value.trim(), ...(file ? { name: file.name } : {}) });
        const res = await fetch(`/api/agent/payment-requests?${q}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file || new Blob([]) });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(out.error || 'The request was not sent. Please try again.');
        dlg.close();
        toast('Payment request sent. NIEC answers it here.');
        after();
      } catch (err) { msg.textContent = err instanceof TypeError ? 'The connection failed. Please try again.' : err.message; send.disabled = false; }
    });
    dlg.showModal();
    f.amount.focus();
  }
  function commissionExtras(me) {
    const view = document.getElementById('view');
    const tools = view && view.querySelector('.ag-head .ag-tools');
    if (!tools || document.getElementById('agEarn')) return;
    const dl = document.createElement('button');
    dl.type = 'button';
    dl.className = 'ag-btn ag-plain';
    dl.id = 'agComDl';
    dl.title = 'An Excel file of your rates, by intake';
    dl.textContent = 'Download';
    dl.addEventListener('click', () => downloadCommission(dl, me));
    tools.prepend(dl);
    const sec = document.createElement('section');
    sec.className = 'ag-card ag-earn';
    sec.id = 'agEarn';
    sec.innerHTML = '<h2>Your earnings</h2><span class="ui-skeleton" style="height:60px"></span>';
    view.append(sec);
    drawEarnings(sec);
  }

  // ---- Your student sign-up link (every agent login sees and copies it; the owner switches it) ----
  function loadQr() {
    if (window.Sr360Qr) return Promise.resolve(window.Sr360Qr);
    return new Promise((resolve, reject) => { const sc = document.createElement('script'); sc.src = '/qr.js'; sc.onload = () => resolve(window.Sr360Qr); sc.onerror = reject; document.head.append(sc); });
  }
  const fullLink = (url) => location.origin + '/apply/' + String(url || '').split('/').pop();
  async function linkWindow() {
    if (document.getElementById('agLinkWin')) return;
    let d;
    try { d = await api('/api/agent/signup-link'); } catch (e) { toast(e.message, 'error'); return; }
    const { dlg, body, btns, msg } = windowOf('agLinkWin', 'Your student sign-up link', 'Share it on your website, social media or a poster: a student who signs up becomes your student at Inquiry, and NIEC is told.');
    const close = document.createElement('button'); close.type = 'button'; close.className = 'ag-btn ag-plain'; close.textContent = 'Close';
    close.addEventListener('click', () => dlg.close());
    const draw = async () => {
      msg.textContent = '';
      btns.querySelectorAll('button:not(.ag-grow)').forEach((b) => b.remove());
      if (!d.made) {
        body.innerHTML = d.owner ? '<p class="ag-empty">You have no sign-up link yet. Make it: it opens a short form with your name on it (first and last name, email, phone, the intake and the course wanted).</p>'
          : '<p class="ag-empty">Your owner has not made the sign-up link yet. Ask your owner to make it from this menu.</p>';
        if (d.owner) {
          const make = document.createElement('button'); make.type = 'button'; make.className = 'ag-btn'; make.textContent = 'Make the link and switch it on';
          make.addEventListener('click', async () => { make.disabled = true; try { d = await api('/api/agent/signup-link', { on: true }); toast('Your sign-up link is on.'); draw(); } catch (e) { msg.textContent = e.message; make.disabled = false; } });
          btns.append(close, make);
          make.focus();
        } else { btns.append(close); close.focus(); }
        return;
      }
      const link = fullLink(d.url);
      body.innerHTML = `<div class="ag-link-grid"><div class="ag-qr" aria-label="QR code of your sign-up link" role="img"><span class="ui-skeleton" style="height:180px;width:180px"></span></div>
        <div class="ag-link-side">
          <label class="ag-link-label" for="agLinkUrl">Your link</label>
          <div class="ag-link-row"><input class="ag-input" id="agLinkUrl" readonly value="${esc(link)}" /><button type="button" class="ag-btn ag-plain" id="agLinkCopy">Copy link</button></div>
          <div class="ag-switch-row">${d.owner ? `<button type="button" class="ag-switch" role="switch" id="agLinkOn" aria-checked="${d.on}"><span class="ag-switch-knob" aria-hidden="true"></span><span>${d.on ? 'On: the form takes sign-ups' : 'Off: the page says "This form is closed"'}</span></button>`
            : `<span class="ag-pill ${d.on ? 'ok' : ''}">${d.on ? 'On' : 'Off'}</span><span class="ag-dim">${d.on ? 'The form takes sign-ups.' : 'The page says "This form is closed". Your owner switches it.'}</span>`}</div>
          <p class="ag-dim">${d.today} of ${d.limit} sign-ups today. Each one shows in What's new and in All Students, at Inquiry.</p>
          <a class="ag-link" href="${esc(link)}" target="_blank" rel="noopener">Open the page</a>
        </div></div>`;
      btns.append(close);
      loadQr().then((Q) => { const box = body.querySelector('.ag-qr'); if (box && Q) box.innerHTML = Q.svg(link, { size: 180 }); }).catch(() => { const box = body.querySelector('.ag-qr'); if (box) box.innerHTML = '<p class="ag-dim">The QR code did not load.</p>'; });
      body.querySelector('#agLinkCopy').addEventListener('click', async () => {
        const input = body.querySelector('#agLinkUrl');
        try { await navigator.clipboard.writeText(input.value); toast('Link copied.'); } catch (e) { input.select(); toast('Press Ctrl+C to copy the link.', 'info'); }
      });
      const sw = body.querySelector('#agLinkOn');
      if (sw) {
        sw.addEventListener('click', async () => {
          const next = !d.on;
          if (!next && window.NiecUI && !(await window.NiecUI.confirm('Anyone who opens your link will see "This form is closed" until you switch it on again.', { title: 'Switch the sign-up link off?', confirmText: 'Switch off' }))) return;
          sw.disabled = true;
          try { d = await api('/api/agent/signup-link', { on: next }); toast(next ? 'Your sign-up link is on.' : 'Your sign-up link is off.'); await draw(); const again = document.getElementById('agLinkOn'); if (again) again.focus(); } catch (e) { msg.textContent = e.message; sw.disabled = false; }
        });
      }
      body.querySelector('#agLinkCopy').focus();
    };
    dlg.showModal();
    await draw();
  }

  function wireLink() {
    if (window.__agSicLink) return;
    window.__agSicLink = true;
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a.niec-signup');
      if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      const h = a.closest('.niec-header');
      if (h && h.accountMenu) h.accountMenu.setOpen(false);
      linkWindow();
    });
    if (location.hash === '#signup-link') { history.replaceState(null, '', location.pathname + location.search); linkWindow(); }
  }

  function after(page, me) {
    wireLink();
    if (page === 'commission' && me && me.owner) commissionExtras(me);
  }
  window.AgentSic = { after, commissionRows };
})();
