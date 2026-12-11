// Partners > Agents, an opened agent, for Admin and the Manager (the owner, 10 Dec 2026, CLAUDE.md answer 81):
//   Payments to the agent   the amount the agent earned on each of its students with a saved Visa Received Date (answer 9), entered here
//                           (or left to be entered), the payments made to the agent (day, amount, GBP or NPR, the student, a note), the
//                           agent owner's payment requests with the invoice, answered Waiting, Paid or Refused with a note, and the
//                           balance per currency. The agent's owner reads all of it on its Commission page; nothing of NIEC's own
//                           commission, the partner or the share is part of it.
// The server (agent-sic.js) checks every right and writes every change in Activity.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}` : ''; };
  const money = (n, c) => `${c === 'GBP' ? '£' : 'Rs '}${Number(n).toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  const toast = (m, type = 'success') => { if (window.NiecUI) window.NiecUI.toast(m, { type }); };
  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const PILL = { Waiting: 'warn', Paid: 'ok', Refused: 'off' };
  async function api(url, body) {
    const res = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Something went wrong. Please try again.');
    return out;
  }
  const btn = (words, cls = 'btn btn-sm', extra = '') => `<button type="button" class="${cls}" ${extra}>${esc(words)}</button>`;
  const currencySelect = (name, value) => `<select name="${name}"><option value="GBP"${value === 'GBP' ? ' selected' : ''}>GBP (£)</option><option value="NPR"${value === 'NPR' ? ' selected' : ''}>NPR (Rs)</option></select>`;

  function paymentsHtml(agent, d) {
    const cur = Object.keys(d.balance || {});
    const tiles = cur.length ? `<div class="ag-pay-tiles">${cur.map((c) => { const b = d.balance[c]; return `<span>Earned <b>${esc(money(b.earned, c))}</b></span><span>Paid <b>${esc(money(b.paid, c))}</b></span><span class="is-balance">Balance <b>${esc(money(b.balance, c))}</b></span>`; }).join('')}</div>` : '<p class="bp-hero-sub">Nothing entered yet.</p>';
    const students = d.students.length ? `<ul class="ag-pay-list">${d.students.map((s) => `<li data-student="${esc(s.id)}"><div class="ag-pay-what"><b>${esc(s.name)}</b><small>${esc([s.university, s.intake].filter(Boolean).join(', ') || 'No longer the agent\'s student')}${s.rate ? ` · the agent's rate ${esc(s.rate)}` : ''}</small><small>${s.amount != null ? `Earned ${esc(money(s.amount, s.currency))}${s.by ? `, entered by ${esc(s.by)}` : ''}` : 'Amount not entered yet'}</small>
        <form class="ag-pay-form" data-form="earned" hidden novalidate><label>Amount earned by the agent<input name="amount" inputmode="decimal" maxlength="14" value="${s.amount != null ? esc(s.amount) : ''}" /></label><label>Currency${currencySelect('currency', s.currency || 'GBP')}</label><p class="ag-msg ag-wide"></p><div class="ag-pay-btns">${s.amount != null ? btn('Clear', 'btn btn-sm', 'data-act="clear"') : ''}${btn('Cancel', 'btn btn-sm', 'data-act="cancel"')}${btn('Save', 'btn btn-sm btn-primary', 'data-act="save"')}</div></form></div>
        <div class="ag-pay-acts">${btn(s.amount != null ? 'Edit' : 'Enter amount', 'btn btn-sm', 'data-act="edit"')}</div></li>`).join('')}</ul>`
      : '<p class="bp-notes">No student of this agent has a saved Visa Received Date yet.</p>';
    const paid = d.paid.length ? `<ul class="ag-pay-list">${d.paid.map((p) => `<li data-paid="${esc(p.id)}"><div class="ag-pay-what"><b>${esc(money(p.amount, p.currency))} on ${esc(day(p.date))}</b><small>${esc([p.student, p.note].filter(Boolean).join(' · ') || 'No note')}</small><small>Entered by ${esc(p.by || 'NIEC')}</small></div><div class="ag-pay-acts">${btn('Remove', 'btn btn-sm', 'data-act="remove"')}</div></li>`).join('')}</ul>` : '<p class="bp-notes">No payment made to the agent yet.</p>';
    const own = d.students.filter((s) => !s.gone);
    const addPaid = `<form class="ag-pay-form" data-form="paid" hidden novalidate><label>Day<input name="date" type="date" max="${today()}" value="${today()}" /></label><label>Amount<input name="amount" inputmode="decimal" maxlength="14" /></label><label>Currency${currencySelect('currency', 'GBP')}</label><label>Student (optional)<select name="studentId"><option value="">Not for one student</option>${own.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></label><label class="ag-wide">Note (optional)<input name="note" maxlength="500" placeholder="For example: bank transfer, reference 1234" /></label><p class="ag-msg ag-wide"></p><div class="ag-pay-btns">${btn('Cancel', 'btn btn-sm', 'data-act="cancel"')}${btn('Save the payment', 'btn btn-sm btn-primary', 'data-act="save"')}</div></form>`;
    const reqs = d.requests.length ? `<ul class="ag-pay-list">${d.requests.map((r) => `<li data-request="${esc(r.id)}"><div class="ag-pay-what"><b>${esc(money(r.amount, r.currency))}${r.student ? ` for ${esc(r.student)}` : ''}</b><small>Sent ${esc(day(r.at))} by ${esc(r.by)}${r.note ? `: ${esc(r.note)}` : ''}</small>${r.invoice ? `<small>Invoice ${esc(r.invoice.name)}: <a href="/api/agents/${esc(agent.id)}/payments/requests/${esc(r.id)}/invoice?open=1" target="_blank" rel="noopener">View</a> · <a href="/api/agents/${esc(agent.id)}/payments/requests/${esc(r.id)}/invoice">Download</a></small>` : '<small>No invoice</small>'}${r.decidedAt ? `<small>${esc(r.status)} ${esc(day(r.decidedAt))}${r.decidedBy ? ` by ${esc(r.decidedBy)}` : ''}${r.answer ? `: ${esc(r.answer)}` : ''}</small>` : ''}
        <form class="ag-pay-form" data-form="answer" hidden novalidate><label>Status<select name="status">${['Waiting', 'Paid', 'Refused'].map((x) => `<option${x === r.status ? ' selected' : ''}>${x}</option>`).join('')}</select></label><label>Note for the agent<input name="note" maxlength="500" value="${esc(r.answer)}" placeholder="Needed when refused" /></label><p class="bp-hero-sub ag-wide" data-role="paidHint"${r.status === 'Paid' ? '' : ' hidden'}>${r.status === 'Paid' ? 'Paid is the answer only: add the payment under Payments made too, so the agent\'s balance follows.' : `<label class="ag-pay-also"><input type="checkbox" name="alsoPaid" checked> Also add ${esc(money(r.amount, r.currency))} under Payments made, dated today, so the agent's balance follows</label>`}</p><p class="ag-msg ag-wide"></p><div class="ag-pay-btns">${btn('Cancel', 'btn btn-sm', 'data-act="cancel"')}${btn('Save', 'btn btn-sm btn-primary', 'data-act="save"')}</div></form></div>
        <div class="ag-pay-acts"><span class="ag-pill ${PILL[r.status] || ''}">${esc(r.status)}</span>${btn('Answer', 'btn btn-sm', 'data-act="edit"')}</div></li>`).join('')}</ul>` : '<p class="bp-notes">No payment request from the agent.</p>';
    // Round 13 (11 Dec 2026): the requests waiting for an answer come first, under the totals (Admin opens the agent to answer them);
    // with none waiting they stay last, after what was earned and paid.
    const waitingN = d.requests.filter((r) => r.status === 'Waiting').length;
    const reqPart = `<h4 id="agPayRequests">Payment requests${waitingN ? ` <span class="ag-pill warn">${waitingN} waiting</span>` : ''}</h4>${reqs}`;
    return `<div class="bp-panel-head"><h3>Payments to the agent</h3></div>
      <p class="bp-hero-sub">What ${esc(agent.name)} earned and what NIEC paid it. Its owner sees this on its Commission page (never NIEC's own commission or the partner).</p>
      ${tiles}
      ${waitingN ? reqPart : ''}
      <h4>Amount earned, per student with the visa</h4>${students}
      <h4>Payments made</h4>${paid}${addPaid}<div class="ag-actions" data-role="addbar">${btn('Add a payment', 'btn btn-sm', 'data-act="add-paid"')}</div>
      ${waitingN ? '' : reqPart}`;
  }

  function wirePayments(sec, agent, d, redraw) {
    const draw2 = () => redraw();
    const base = `/api/agents/${agent.id}/payments`;
    const formOf = (el) => el.closest('li, section').querySelector('form.ag-pay-form');
    // Round 15 (keyboard): Escape or Cancel hides the form and gives the keyboard back to the button that opened it ("Add a payment",
    // "Answer", "Edit"); it fell to the page before.
    let opener = null;
    const openForm = (form, by) => { sec.querySelectorAll('form.ag-pay-form').forEach((f) => { if (f !== form) f.hidden = true; }); form.hidden = false; opener = by || null; const first = form.querySelector('input, select'); if (first) first.focus(); };
    const shut = (form) => { form.hidden = true; if (opener && opener.isConnected) opener.focus(); opener = null; };
    const say = (form, m) => { const p = form.querySelector('.ag-msg'); if (p) p.textContent = m || ''; };
    const send = async (form, url, body, words) => {
      say(form, '');
      form.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try { await api(url, body); toast(words); redraw(); } catch (e) { say(form, e.message); form.querySelectorAll('button').forEach((b) => { b.disabled = false; }); }
    };
    sec.addEventListener('change', (e) => { const f = e.target.closest && e.target.closest('form[data-form="answer"]'); if (f && e.target.name === 'status') { const h = f.querySelector('[data-role="paidHint"]'); if (h) h.hidden = e.target.value !== 'Paid'; } });
    sec.addEventListener('keydown', (e) => { const f = e.target.closest && e.target.closest('form.ag-pay-form'); if (f && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(f); } });
    sec.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      const act = b.dataset.act;
      const li = b.closest('li');
      if (act === 'edit') { openForm(formOf(b), b); return; }
      if (act === 'add-paid') { openForm(sec.querySelector('form[data-form="paid"]'), b); return; }
      if (act === 'cancel') { shut(b.closest('form')); return; }
      const form = b.closest('form');
      if (act === 'remove') {
        const p = d.paid.find((x) => x.id === li.dataset.paid);
        if (window.NiecUI && !(await window.NiecUI.confirm(`Remove the payment of ${money(p.amount, p.currency)} on ${day(p.date)}? The agent no longer sees it and its balance goes up again.`, { title: 'Remove this payment?', confirmText: 'Remove', danger: true }))) return;
        try { await api(`${base}/paid/${p.id}/delete`, {}); toast('Payment removed.'); redraw(); } catch (err) { toast(err.message, 'error'); }
        return;
      }
      if (act === 'clear') {
        const s = d.students.find((x) => x.id === li.dataset.student);
        if (window.NiecUI && !(await window.NiecUI.confirm(`Clear the amount earned for ${s.name}? The agent then sees "Expected".`, { title: 'Clear the amount?', confirmText: 'Clear', danger: true }))) return;
        send(form, `${base}/earned`, { studentId: s.id, amount: null }, 'Amount cleared.');
        return;
      }
      if (act !== 'save') return;
      const v = (n) => (form.elements[n] ? String(form.elements[n].value || '').trim() : '');
      if (form.dataset.form === 'earned') {
        const s = d.students.find((x) => x.id === li.dataset.student);
        if (window.NiecUI && !(await window.NiecUI.confirm(`${agent.name} earned ${money(v('amount').replace(/,/g, '') || 0, v('currency'))} for ${s.name}. The agent's owner sees this amount. Save it?`, { title: 'Amount earned by the agent', confirmText: 'Save' }))) return;
        send(form, `${base}/earned`, { studentId: s.id, amount: v('amount'), currency: v('currency') }, 'Amount saved.');
      } else if (form.dataset.form === 'paid') {
        if (window.NiecUI && !(await window.NiecUI.confirm(`A payment to ${agent.name} of ${money(v('amount').replace(/,/g, '') || 0, v('currency'))} on ${day(v('date')) || 'no day'}. The agent's owner sees it. Save it?`, { title: 'Payment made to the agent', confirmText: 'Save' }))) return;
        send(form, `${base}/paid`, { date: v('date'), amount: v('amount'), currency: v('currency'), studentId: v('studentId'), note: v('note') }, 'Payment saved.');
      } else if (form.dataset.form === 'answer') {
        // Refused needs its note for the agent: asked here first (the server refuses it too).
        if (v('status') === 'Refused' && !v('note')) { say(form, 'Write why the request is refused: the agent reads it.'); form.elements.note.focus(); return; }
        // Round 13 (11 Dec 2026): answering Paid can add the payment in the same step (ticked, shown and confirmed first); nothing is
        // added unless Admin or the Manager confirms it here.
        const r = d.requests.find((x) => x.id === li.dataset.request);
        const also = v('status') === 'Paid' && r && r.status !== 'Paid' && form.elements.alsoPaid && form.elements.alsoPaid.checked;
        if (also) {
          if (window.NiecUI && !(await window.NiecUI.confirm(`Answer Paid, and add a payment to ${agent.name} of ${money(r.amount, r.currency)} on ${day(today())}${r.student ? ` for ${r.student}` : ''} under Payments made? The agent's owner sees both.`, { title: 'Paid', confirmText: 'Save both' }))) return;
          say(form, '');
          form.querySelectorAll('button').forEach((b) => { b.disabled = true; });
          try {
            await api(`${base}/requests/${r.id}`, { status: 'Paid', note: v('note') });
            await api(`${base}/paid`, { date: today(), amount: String(r.amount), currency: r.currency, studentId: r.studentId || '', note: v('note') || 'Payment request answered Paid' });
            toast('Answer and payment saved. The agent sees both.');
            draw2();
          } catch (e) { say(form, e.message); form.querySelectorAll('button').forEach((b) => { b.disabled = false; }); draw2(); }
          return;
        }
        send(form, `${base}/requests/${li.dataset.request}`, { status: v('status'), note: v('note') }, 'Answer saved. The agent sees it.');
      }
    });
  }

  async function mount(page, agent) {
    const sec = document.createElement('section');
    sec.className = 'bp-panel ag-pay';
    sec.id = 'agPay';
    const draw = async () => {
      let d;
      try { d = await api(`/api/agents/${agent.id}/payments`); } catch (e) { sec.innerHTML = `<div class="bp-panel-head"><h3>Payments to the agent</h3></div><p class="ag-msg">${esc(e.message)}</p>`; return; }
      sec.innerHTML = paymentsHtml(agent, d);
      wireOnce(d);
      // Round 13: the agent's heading says how many payment requests wait, as a button to them (the panel is long at 1366 x 768).
      // Answer 87: on the agent's own page the heading is the page's (.pa-head).
      const top = page.closest('.pa-profile') || page;
      const hero = top.querySelector('.bp-hero, .pa-head-words');
      const old = top.querySelector('.ag-pay-waiting');
      if (old) old.remove();
      const n = d.requests.filter((r) => r.status === 'Waiting').length;
      if (hero && n) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'ag-pay-waiting';
        b.textContent = `${n} payment request${n === 1 ? '' : 's'} waiting`;
        b.addEventListener('click', () => { const tp = sec.closest('[role="tabpanel"][hidden]'); if (tp) document.getElementById(tp.getAttribute('aria-labelledby')).click(); const t = sec.querySelector('#agPayRequests') || sec; t.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
        hero.after(b);
      }
    };
    let current = null;
    const wireOnce = (d) => { current = d; if (!sec.dataset.wired) { sec.dataset.wired = '1'; wirePayments(sec, agent, new Proxy({}, { get: (t, k) => current[k] }), draw); } };
    const bar = page.querySelector('.bp-viewbar, .pl-viewbar');
    if (bar) bar.before(sec); else page.append(sec);
    sec.innerHTML = '<div class="bp-panel-head"><h3>Payments to the agent</h3></div><span class="ui-skeleton" style="height:48px;display:block"></span>';
    await draw();
  }

  window.AgentPayAdmin = { mount };
})();
