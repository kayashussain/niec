// The agent's pages after Study Info Centre's (the owner, 10 Dec 2026, CLAUDE.md answer 81), joined to the page agent-page.js drew:
//   Commission (the owner's)  Download: an Excel file of the agent's own rates by intake (university, level, rate; never NIEC's rate,
//                             the partner or the share), and "Your earnings": the students with the visa, the amount NIEC entered for
//                             each, the payments NIEC made, the payment requests with their answer, the balance per currency, and
//                             "Payment request" (amount, currency, the student, a note, an invoice PDF up to 5 MB), checked first.
// Everything comes from /api/agent/* (agent-sic.js), which checks every right again.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}` : ''; };
  // Pence (or paisa) are written in full: £1,988.40, never £1,988.4 (the agent journey, round 12); a whole amount stays £1,200.
  const money = (n, c) => { const v = Number(n); const whole = Number.isInteger(Math.round(v * 100) / 100); return `${c === 'GBP' ? '£' : 'Rs '}${v.toLocaleString('en-GB', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`; };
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
  // NIEC's response time on a payment request (round 2, research idea 5), from its saved dates: "Sent 2 days ago, waiting on NIEC" or
  // "Answered in 5 hours".
  const replyWords = (r) => { const said = window.CardFields && window.CardFields.agentReply ? window.CardFields.agentReply({ sentAt: r.at, answeredAt: r.status !== 'Waiting' ? r.decidedAt : '' }) : null; return said ? said.text : ''; };
  // Round 6 (research idea 1): one statement, a row per student with the visa and its status, worked out on the server from what is
  // saved (agent-sic.js statusOf); the student's newest payment request (amount, invoice, NIEC's answer) on the same row, and Request
  // on the row. The totals per currency at the top, small.
  const ROW_PILL = { Expected: '', 'Confirmed by NIEC': 'ok', Requested: 'warn', Paid: 'ok is-paid', Refused: 'off' };
  const dash = '<span class="ag-dim">-</span>';
  function requestCell(r) {
    if (!r) return dash;
    // A request NIEC has answered never reads "waiting on NIEC" (the agent journey, round 12: a Paid row said so beside its Paid pill).
    const words = r.status !== 'Waiting' && !r.decidedAt ? `Answered: ${String(r.status).toLowerCase()}` : replyWords(r);
    return `<span class="ag-st-req">${esc(money(r.amount, r.currency))} asked ${esc(day(r.at))}</span>`
      + (r.invoice ? `<a class="ag-link" href="/api/agent/payment-requests/${encodeURIComponent(r.id)}/invoice">Invoice</a>` : '')
      + (words ? `<span class="ag-dim ag-reply">${esc(words)}</span>` : '');
  }
  // Round 16: what is still to come for a student NIEC has paid in part (the amount less its payments for the student).
  const leftOf = (s) => (s.amount != null && s.paidSoFar > 0 && s.paidSoFar < s.amount ? Math.round((s.amount - s.paidSoFar) * 100) / 100 : null);
  function statusCell(s) {
    const left = s.status !== 'Paid' ? leftOf(s) : null;
    return `<span class="ag-pill ${ROW_PILL[s.status] || ''}">${esc(s.status || 'Expected')}</span>`
      + (left != null ? `<span class="ag-dim ag-st-note ag-st-part">${esc(money(s.paidSoFar, s.currency))} paid of ${esc(money(s.amount, s.currency))}, ${esc(money(left, s.currency))} to come</span>` : '')
      + (s.status === 'Refused' && s.statusNote ? `<span class="ag-dim ag-st-note">NIEC: ${esc(s.statusNote)}</span>` : '');
  }
  function earningsHtml(e) {
    const totals = e.totals || {};
    const cur = Object.keys(totals);
    const tot = cur.length ? `<dl class="ag-st-totals">${cur.map((c) => { const t = totals[c]; return `<div class="ag-st-cur"><dt>${esc(c)}</dt><dd><span>Confirmed</span><b>${esc(money(t.confirmed, c))}</b></dd><dd><span>Requested</span><b>${esc(money(t.requested, c))}</b></dd><dd><span>Paid</span><b>${esc(money(t.paid, c))}</b></dd><dd class="is-bal"><span>Balance</span><b>${esc(money(t.balance, c))}</b></dd></div>`; }).join('')}</dl>` : '';
    const canAsk = (s) => !s.gone && s.id && s.status !== 'Paid' && s.status !== 'Requested';
    const stu = e.students.length ? `<div class="ag-frame ag-st-frame"><table class="ag-table ag-st-table"><thead><tr><th>Student</th><th>University</th><th>Intake</th><th>Your rate</th><th class="num">Amount</th><th>Status</th><th>Payment request</th></tr></thead><tbody>${e.students.map((s) => `<tr data-id="${esc(s.id)}"><td>${s.gone || !s.id ? esc(s.name) : `<a href="/student?id=${encodeURIComponent(s.id)}">${esc(s.name)}</a>`}</td><td>${esc(s.university) || dash}</td><td>${esc(s.intake) || dash}</td><td>${esc(s.rate) || (s.amount != null ? dash : '<span class="ag-no" title="NIEC enters the amount for this student">Not set yet</span>')}</td><td class="num">${s.amount != null ? esc(money(s.amount, s.currency)) : '<span class="ag-no">Not entered yet</span>'}</td><td>${statusCell(s)}</td><td>${s.request || !canAsk(s) ? requestCell(s.request) : ''}${canAsk(s) ? `<button type="button" class="ag-btn ag-plain ag-st-ask" data-student="${esc(s.id)}">${s.status === 'Refused' ? 'Ask again' : 'Request'}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="ag-empty">None yet. A student shows here once NIEC saves the visa.</p>';
    const paid = e.paid.length ? `<div class="ag-frame"><table class="ag-table"><thead><tr><th>Day</th><th class="num">Amount</th><th>Student</th><th>Note</th></tr></thead><tbody>${e.paid.map((p) => `<tr><td>${esc(day(p.date))}</td><td class="num">${esc(money(p.amount, p.currency))}</td><td>${esc(p.student) || dash}</td><td>${esc(p.note) || dash}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="ag-empty">No payment from NIEC yet.</p>';
    const reqs = e.requests.length ? `<div class="ag-frame"><table class="ag-table"><thead><tr><th>Sent</th><th class="num">Amount</th><th>Student</th><th>Your note</th><th>Invoice</th><th>Status</th></tr></thead><tbody>${e.requests.map((r) => `<tr><td>${esc(day(r.at))}</td><td class="num">${esc(money(r.amount, r.currency))}</td><td>${esc(r.student) || dash}</td><td>${esc(r.note) || dash}</td><td>${r.invoice ? `<a class="ag-link" href="/api/agent/payment-requests/${encodeURIComponent(r.id)}/invoice">Download</a>` : dash}</td><td><span class="ag-pill ${STATUS_PILL[r.status] || ''}">${esc(r.status)}</span>${replyWords(r) ? `<span class="ag-dim ag-reply">${esc(replyWords(r))}</span>` : ''}${r.decidedAt ? `<span class="ag-dim">${esc(day(r.decidedAt))}</span>` : ''}${r.answer ? `<span class="ag-dim">NIEC: ${esc(r.answer)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="ag-empty">No request sent yet.</p>';
    return `<div class="ag-earn-head"><div><h2>Your earnings</h2><p class="ag-sub">One line per student who got the visa, with where the payment stands: Expected (NIEC has not entered the amount yet), Confirmed by NIEC, Requested, Paid or Refused.</p></div><button type="button" class="ag-btn" id="agPayReq"${e.students.some((s) => !s.gone && s.id) ? '' : ' disabled title="You can ask for a payment once one of your students has the visa."'}>Payment request</button></div>`
      + tot
      + stu
      + `<details class="ag-st-more"><summary>Payments from NIEC (${e.paid.length})</summary>${paid}</details>`
      + `<details class="ag-st-more"><summary>All your payment requests (${e.requests.length})</summary>${reqs}</details>`;
  }
  async function drawEarnings(sec) {
    let e;
    try { e = await api('/api/agent/earnings'); } catch (err) { sec.innerHTML = `<h2>Your earnings</h2><p class="ag-msg">${esc(err.message)}</p>`; return; }
    sec.innerHTML = earningsHtml(e);
    const btn = sec.querySelector('#agPayReq');
    if (btn) btn.addEventListener('click', () => paymentRequestWindow(e, () => drawEarnings(sec)));
    sec.querySelectorAll('.ag-st-ask').forEach((b) => b.addEventListener('click', () => paymentRequestWindow(e, () => drawEarnings(sec), b.dataset.student)));
  }
  function paymentRequestWindow(e, after, studentId) {
    if (document.getElementById('agPayWin')) return;
    const { dlg, body, btns, msg } = windowOf('agPayWin', 'Payment request', 'Ask NIEC to pay what you earned. NIEC answers it here: Paid or Refused, with a note.');
    const choices = e.students.filter((s) => !s.gone && s.id);
    body.innerHTML = `<form class="ag-form" novalidate autocomplete="off">
      <label class="ag-wide">Student<select class="ag-input" name="student">${choices.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}${s.university ? `, ${esc(s.university)}` : ''}${s.amount != null ? ` (${esc(money(leftOf(s) != null ? leftOf(s) : s.amount, s.currency))}${leftOf(s) != null ? ' to come' : ''})` : ''}</option>`).join('')}</select></label>
      <label>Amount<input class="ag-input" name="amount" inputmode="decimal" maxlength="14" placeholder="1250.00" /></label>
      <label>Currency<select class="ag-input" name="currency"><option value="GBP">GBP (£)</option><option value="NPR">NPR (Rs)</option></select></label>
      <label class="ag-wide">Note (optional)<textarea class="ag-input" name="note" maxlength="500" placeholder="For example: the commission for the January intake"></textarea></label>
      <label class="ag-wide">Invoice (optional, a PDF of 5 MB or smaller)<input class="ag-input ag-file" name="invoice" type="file" accept=".pdf,application/pdf" /></label>
    </form><p class="ag-hint">Nothing is sent until you check it and confirm.</p>`;
    const f = body.querySelector('form');
    const pick = choices.find((s) => s.id === studentId) || choices.find((s) => s.amount != null);
    if (pick) { f.student.value = pick.id; if (pick.currency) f.currency.value = pick.currency; if (pick.amount != null && pick.id === studentId) f.amount.value = String(leftOf(pick) != null ? leftOf(pick) : pick.amount); }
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
      if (file && !/\.pdf$/i.test(file.name)) { msg.textContent = 'The invoice needs to be a PDF.'; f.invoice.focus(); return; }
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
    // The agent journey (round 12): Your earnings is below every rate table; one press goes there (and a link to
    // /agent/commission#agEarn, from a card with the visa, lands on it).
    const go = document.createElement('a');
    go.className = 'ag-btn ag-plain';
    // Round 16: the page has <base href="/">, so a bare "#agEarn" went to the home page (Today); the link names this page, and a press
    // scrolls to the section without leaving it.
    go.href = `${location.pathname}#agEarn`;
    go.id = 'agEarnGo';
    go.textContent = 'Your earnings';
    go.addEventListener('click', (ev) => {
      const to = document.getElementById('agEarn');
      if (!to) return;
      ev.preventDefault();
      if (history.replaceState) history.replaceState(null, '', `${location.pathname}${location.search}#agEarn`);
      to.scrollIntoView({ block: 'start' });
    });
    tools.prepend(go);
    const sec = document.createElement('section');
    sec.className = 'ag-card ag-earn';
    sec.id = 'agEarn';
    sec.innerHTML = '<h2>Your earnings</h2><span class="ui-skeleton" style="height:60px"></span>';
    view.append(sec);
    drawEarnings(sec).then(() => { if (location.hash === '#agEarn') sec.scrollIntoView({ block: 'start' }); });
  }

  function after(page, me) {
    if (page === 'commission' && me && me.owner) commissionExtras(me);
  }
  window.AgentSic = { after, commissionRows, earningsHtml };
})();
