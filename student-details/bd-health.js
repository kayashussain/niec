// Business Development's tools (proposed answer 85, 10 to 11 Dec 2026; bd-api.js): the agent health list (BD's Dashboard, and
// /bd/agents for Admin and the Manager from Partners > Agents) and one agent's page (/bd/agent?id=): its details and logins, the
// onboarding checklist, the contact log, the quality signals, its students and a printable intake review. Lines to act on, never a
// message, task or email sent by itself (decision 3). The server checks every right; nothing of NIEC's commission, the agent's share, the
// University Partner or a payment, CAS or visa date reaches this page.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // A moment (with a time) is shown as the day on this computer; a day (YYYY-MM-DD) as it is.
  const day = (v) => { if (/T\d{2}:/.test(String(v || ''))) { const t = new Date(v); if (!Number.isNaN(t.getTime())) return `${t.getDate()} ${MON[t.getMonth()]} ${t.getFullYear()}`; } const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}` : ''; };
  const ago = (v) => { const t = Date.parse(v); if (!Number.isFinite(t)) return ''; const d = Math.floor((Date.now() - t) / 86400000); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
  const toast = (m, type = 'success') => { if (window.NiecUI) window.NiecUI.toast(m, { type }); };
  const confirmAsk = (words, opts) => (window.NiecUI ? window.NiecUI.confirm(words, opts) : Promise.resolve(window.confirm(words)));
  async function api(url, body) {
    const res = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Something went wrong. Please try again.');
    return out;
  }
  const head = (title, words, tools = '') => `<div class="ag-head"><div><h1>${title}</h1>${words ? `<p>${esc(words)}</p>` : ''}</div>${tools ? `<div class="ag-tools">${tools}</div>` : ''}</div>`;
  const pill = (s) => `<span class="ag-pill ${s === 'Active' ? 'ok' : s === 'Ended' ? 'off' : 'warn'}">${esc(s)}</span>`;
  const select = (id, label, value, options) => `<label class="ag-dim bd-pick">${esc(label)} <select class="ag-input" id="${id}">${options.map(([v, w]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(w)}</option>`).join('')}</select></label>`;
  const yes = (b) => (b ? '<span class="ag-tick">Yes</span>' : '<span class="ag-no">Not yet</span>');
  const num = (n) => (n == null ? '<span class="ag-no">None</span>' : String(n));

  // This intake against the one before it (round 3): an arrow and the difference, green up, red down, grey level; its words when pointed at.
  const trend = (a, k) => {
    if (!a.trend) return '';
    const was = a.trend[k]; const diff = a[k] - was;
    const what = { students: 'students', applications: 'applications', visas: 'visas received' }[k];
    const words = `${a.trend.intake}${a.trend.at ? ` on ${day(a.trend.at)}, the same point` : ''}: ${was} ${what}`;
    if (!diff) return `<span class="bd-trend" role="img" title="${esc(words)}" aria-label="The same as ${esc(words)}">=</span>`;
    return `<span class="bd-trend ${diff > 0 ? 'is-up' : 'is-down'}" role="img" title="${esc(words)}" aria-label="${diff > 0 ? 'Up' : 'Down'} ${Math.abs(diff)} on ${esc(words)}">${diff > 0 ? '&#9650;' : '&#9660;'} ${Math.abs(diff)}</span>`;
  };
  // The onboarding step an agent waits at, in words ("since today" rather than "0 days").
  const waitWords = (n) => (n == null ? '' : n === 0 ? 'since today' : `${n} day${n === 1 ? '' : 's'}`);

  // ---- the health list ----
  const state = { intake: '', manager: '', status: 'working' };
  async function list(view, opts = {}) {
    const d = await api('/api/bd/health' + (state.intake ? `?intake=${encodeURIComponent(state.intake)}` : ''));
    state.intake = d.intake;
    const from = opts.from ? `&from=${encodeURIComponent(opts.from)}` : '';
    const shown = () => d.agents.filter((a) => (!state.manager || (state.manager === '-' ? !a.manager : a.manager === state.manager))
      && (state.status === 'all' || (state.status === 'working' ? a.status !== 'Ended' : a.status === state.status)));
    const working = d.agents.filter((a) => a.status !== 'Ended');
    const row = (a) => `<tr class="ag-click" data-agent="${esc(a.id)}" tabindex="0"><td><a href="/bd/agent?id=${esc(a.id)}${from}"><b>${esc(a.name)}</b></a> ${a.status !== 'Active' ? pill(a.status) : ''}${a.city ? `<span class="ag-dim">${esc(a.city)}</span>` : ''}${a.attention.length ? `<ul class="bd-attn-mini">${a.attention.map((x) => `<li>${esc(x.words)}</li>`).join('')}</ul>` : ''}</td>`
      + `<td>${a.manager ? esc(a.manager) : '<span class="ag-no">None named</span>'}</td>`
      + `<td>${a.lastLogin ? `${esc(day(a.lastLogin))}<span class="ag-dim">${esc(ago(a.lastLogin))}</span>` : `<span class="ag-no">${a.logins ? 'Never' : 'No login'}</span>`}</td>`
      + `<td class="num">${a.added30}</td><td class="num">${a.added90}</td><td class="num">${a.students}${trend(a, 'students')}</td><td class="num">${a.applications}${trend(a, 'applications')}</td><td class="num">${a.paid}</td><td class="num">${a.visas}${trend(a, 'visas')}</td><td class="num">${a.refused}</td><td class="num">${a.withdrawn}</td>`
      + `<td class="num">${a.requests}${a.requests ? `<span class="ag-dim">oldest ${a.oldestRequestDays} day${a.oldestRequestDays === 1 ? '' : 's'}</span>` : ''}</td>`
      + `<td>${a.lastContact ? `${esc(day(a.lastContact))}<span class="ag-dim">${esc(a.lastContactType)}</span>` : '<span class="ag-no">None</span>'}</td>`
      + `<td>${a.onboarding.done} of ${a.onboarding.total}${a.onboarding.current ? `<span class="ag-dim">Next: ${esc(a.onboarding.current)}${a.onboarding.waited != null ? `, waiting ${waitWords(a.onboarding.waited)}` : ''}</span>` : '<span class="ag-dim">Done</span>'}</td></tr>`;
    const draw = () => {
      const rows = shown();
      view.innerHTML = head(opts.title || 'Agent health', 'One row per agent, from saved data only (a payment is a saved payment, a visa a saved Visa Received Date). Agents needing attention come first.',
        select('bdhIntake', 'Intake', d.intake, [['all', 'Every intake'], ...d.intakes.map((x) => [x, x])])
        + select('bdhManager', 'Account manager', state.manager, [['', 'Everyone'], ...d.managers.map((x) => [x, x]), ['-', 'None named']])
        + select('bdhStatus', 'Status', state.status, [['working', 'Working with NIEC'], ['all', 'Every status'], ...d.statuses.map((x) => [x, x])])
        + '<button type="button" class="ag-btn ag-plain" id="bdhExport">Export to Excel</button>')
        + (opts.tabs || '')
        + `<div class="ag-tiles"><div class="ag-tile"><span>Agents working with NIEC</span><b>${working.length}</b></div><div class="ag-tile"><span>Need attention</span><b>${working.filter((a) => a.attention.length).length}</b></div><div class="ag-tile"><span>Requests waiting on NIEC</span><b>${working.reduce((n, a) => n + a.requests, 0)}</b></div><div class="ag-tile"><span>Students added in 30 days</span><b>${working.reduce((n, a) => n + a.added30, 0)}</b></div></div>`
        + `<div class="ag-frame bd-health"><table class="ag-table"><thead><tr><th>Agent</th><th>Account manager</th><th>Last login</th><th class="num" title="Students added in the last 30 days, every intake">Added 30 days</th><th class="num" title="Students added in the last 90 days, every intake">Added 90 days</th><th class="num">Students</th><th class="num" title="Applications with a saved day or answer">Applications</th><th class="num" title="A saved payment">Payment made</th><th class="num" title="A saved Visa Received Date">Visa received</th><th class="num">Visa refused</th><th class="num">Withdrawn</th><th class="num" title="Requests from the agent that wait on NIEC">Requests open</th><th>Last contact</th><th>Onboarding</th></tr></thead>`
        + `<tbody>${rows.map(row).join('') || '<tr><td colspan="14" class="ag-dim">No agent matches.</td></tr>'}</tbody></table></div>`
        + `<p class="ag-dim bd-foot">Students, applications, payments, visas, refusals and withdrawals follow the intake chosen; logins, new students, requests, contact and onboarding are of every intake.${d.agents.some((a) => a.trend) ? ` The arrows compare with ${esc(d.agents.find((a) => a.trend).trend.intake)} at the same point${d.agents.find((a) => a.trend).trend.at ? ` (${esc(day(d.agents.find((a) => a.trend).trend.at))})` : ''}.` : ''}</p>`;
      view.querySelector('#bdhIntake').addEventListener('change', (e) => { state.intake = e.target.value; list(view, opts).catch(opts.fail); });
      view.querySelector('#bdhManager').addEventListener('change', (e) => { state.manager = e.target.value; draw(); });
      view.querySelector('#bdhStatus').addEventListener('change', (e) => { state.status = e.target.value; draw(); });
      view.querySelector('#bdhExport').addEventListener('click', (e) => exportHealth(e.target, d, shown()));
      view.querySelectorAll('tr[data-agent]').forEach((tr) => {
        const go = () => { location.href = `/bd/agent?id=${encodeURIComponent(tr.dataset.agent)}${from}`; };
        tr.addEventListener('click', (e) => { if (!e.target.closest('a')) go(); });
        tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.target.closest('a')) go(); });
      });
      if (opts.after) opts.after(view);
    };
    draw();
  }

  async function exportHealth(btn, d, rows) {
    if (!rows.length) { toast('No agent to export.', 'error'); return; }
    btn.disabled = true;
    try {
      const ExcelJS = await window.NiecSession.loadExcel();
      const wb = new ExcelJS.Workbook();
      wb.creator = 'Student Recruit 360';
      const ws = wb.addWorksheet('Agent health', { views: [{ state: 'frozen', ySplit: 1 }] });
      ws.columns = [['Agent', 32], ['Status', 12], ['City', 18], ['Account manager', 22], ['Last login', 14], ['Added 30 days', 10], ['Added 90 days', 10], ['Students', 10], ['Applications', 12], ['Payment made', 12], ['Visa received', 12], ['Visa refused', 12], ['Withdrawn', 10], ['Requests open', 12], ['Oldest request (days)', 14], ['Last contact', 14], ['Onboarding done', 12], ['Onboarding step', 24], ['Days at the step', 12], ['Needs attention', 60]]
        .map(([header, width], i) => ({ header, key: `c${i}`, width }));
      rows.forEach((a) => ws.addRow([a.name, a.status, a.city, a.manager, (a.lastLogin || '').slice(0, 10), a.added30, a.added90, a.students, a.applications, a.paid, a.visas, a.refused, a.withdrawn, a.requests, a.oldestRequestDays ?? '', a.lastContact, `${a.onboarding.done} of ${a.onboarding.total}`, a.onboarding.current || 'Done', a.onboarding.waited ?? '', a.attention.map((x) => x.words).join('; ')]));
      const top = ws.getRow(1);
      top.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      top.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
      ws.autoFilter = { from: 'A1', to: 'T1' };
      const buf = await wb.xlsx.writeBuffer();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = `Agent health ${d.intake === 'all' ? 'every intake' : d.intake} ${new Date().toISOString().slice(0, 10)}.xlsx`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ');
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast(`${rows.length} agent${rows.length === 1 ? '' : 's'} exported.`);
    } catch (e) { toast(e.message || 'The export did not work. Please try again.', 'error'); } finally { btn.disabled = false; }
  }

  // ---- the onboarding checklist (also drawn in the agent's panel on Partners > Agents, bd-agent-panel.js) ----
  function checklistHtml(o, btnClass = 'ag-btn ag-plain ag-small') {
    const line = (s) => `<li class="bd-step${s.done ? ' is-done' : ''}${s.key === o.current ? ' is-current' : ''}" data-step="${esc(s.key)}"><span class="bd-box" aria-hidden="true">${s.done ? '&#10003;' : ''}</span>`
      + `<div class="bd-step-what"><b>${esc(s.label)}</b><small>${s.done ? `${s.auto ? 'From the saved data' : 'Ticked'}${s.by ? ` by ${esc(s.by)}` : ''}${s.at ? ` on ${esc(day(s.at))}` : ''}` : s.auto ? `Ticks by itself from the saved data${s.note ? `: ${esc(s.note)}` : ''}` : 'Not ticked yet'}</small></div>`
      + `${s.auto ? '' : `<button type="button" class="${btnClass}" data-act="${s.done ? 'untick' : 'tick'}">${s.done ? 'Untick' : 'Tick'}</button>`}</li>`;
    return `<p class="ag-sub bd-wait">${o.current ? `${o.done} of ${o.total} done. Next step: <b>${esc(o.steps.find((s) => s.key === o.current).label)}</b>${o.waited != null ? (o.waited === 0 ? ', waiting since today' : `, waiting ${o.waited} day${o.waited === 1 ? '' : 's'}${o.since ? ` (since ${esc(day(o.since))})` : ''}`) : ''}.` : `All ${o.total} steps done.`}</p><ul class="bd-steps">${o.steps.map(line).join('')}</ul>`;
  }
  function wireChecklist(box, agent, o, redraw) {
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-act]');
      if (!b || !b.closest('.bd-step')) return;
      const s = o().steps.find((x) => x.key === b.closest('.bd-step').dataset.step);
      const done = b.dataset.act === 'tick';
      // Answer 8: shown and confirmed before it is written.
      if (!(await confirmAsk(done ? `Tick "${s.label}" for ${agent.name}? It is saved with your name and today's date.` : `Untick "${s.label}" for ${agent.name}? It was ticked by ${s.by || 'someone'}${s.at ? ` on ${day(s.at)}` : ''}.`, { title: done ? 'Tick this step?' : 'Untick this step?', confirmText: done ? 'Tick' : 'Untick', danger: !done }))) return;
      b.disabled = true;
      try { await api(`/api/bd/agents/${agent.id}/checks`, { step: s.key, done }); toast(done ? 'Step ticked.' : 'Step unticked.'); redraw(); } catch (err) { toast(err.message, 'error'); b.disabled = false; }
    });
  }

  // ---- the contact log ----
  function contactForm(d, c) {
    const v = c || { type: 'Call', date: d.today, said: '', next: '', nextDate: '' };
    return `<form class="ag-form bd-cform" data-id="${esc(c ? c.id : '')}" novalidate>
      <label>What it was<select class="ag-input" name="type">${d.contactTypes.map((t) => `<option${t === v.type ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Day<input class="ag-input" type="date" name="date" max="${esc(d.today)}" value="${esc(v.date)}" /></label>
      <label class="ag-wide">What was said<textarea class="ag-input" name="said" maxlength="2000" rows="3">${esc(v.said)}</textarea></label>
      <label>Next step (optional)<input class="ag-input" name="next" maxlength="500" value="${esc(v.next)}" placeholder="For example: send the January course list" /></label>
      <label>Day of the next step (optional)<input class="ag-input" type="date" name="nextDate" value="${esc(v.nextDate)}" /></label>
      <p class="ag-msg ag-wide" role="alert"></p>
      <div class="ag-actions ag-wide"><button type="button" class="ag-btn ag-plain" data-act="cancel">Cancel</button><button type="button" class="ag-btn" data-act="save">${c ? 'Save the change' : 'Save to the log'}</button></div></form>`;
  }
  function contactsHtml(d) {
    const item = (c) => `<li data-contact="${esc(c.id)}"><div class="ag-what"><b>${esc(c.type)} on ${esc(day(c.date))}</b><p class="bd-said">${esc(c.said)}</p>${c.next ? `<small>Next step${c.nextDate ? ` on ${esc(day(c.nextDate))}` : ''}: ${esc(c.next)}</small>` : ''}<small>Written by ${esc(c.by)}${c.editedAt ? `, changed by ${esc(c.editedBy)} on ${esc(day(c.editedAt))}` : ''}</small></div>`
      + `${c.canChange ? '<div class="bd-acts"><button type="button" class="ag-btn ag-plain ag-small" data-act="edit">Edit</button><button type="button" class="ag-btn ag-danger ag-small" data-act="remove">Remove</button></div>' : ''}</li>`;
    return `<div class="bd-card-head"><h2>Contact log</h2><button type="button" class="ag-btn ag-small" data-act="add">Add a contact</button></div><p class="ag-sub">Calls, visits, meetings and messages with the agent, newest first. A next step shows on Business Development's Today on its day (a line, never a task).</p><div class="bd-cnew"></div>`
      + (d.contacts.length ? `<ul class="ag-list bd-clist">${d.contacts.map(item).join('')}</ul>` : '<p class="ag-empty">No contact written yet.</p>');
  }
  function wireContacts(box, d, redraw) {
    // Round 15 (keyboard): Escape or Cancel closes the form and gives the keyboard back to the button that opened it ("Add a contact" or
    // the entry's Edit); it fell to the page before.
    let opener = null;
    const shut = (f) => { f.remove(); if (opener && opener.isConnected) opener.focus(); else { const add = box.querySelector('button[data-act="add"]'); if (add) add.focus(); } opener = null; };
    const open = (where, c, by) => { box.querySelectorAll('form.bd-cform').forEach((f) => f.remove()); opener = by || null; where.insertAdjacentHTML('beforeend', contactForm(d(), c)); const f = where.querySelector('form.bd-cform'); f.querySelector('select, textarea').focus(); };
    box.addEventListener('keydown', (e) => { const f = e.target.closest && e.target.closest('form.bd-cform'); if (f && e.key === 'Escape') { e.preventDefault(); shut(f); } });
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      const act = b.dataset.act;
      const li = b.closest('li[data-contact]');
      const c = li ? d().contacts.find((x) => x.id === li.dataset.contact) : null;
      if (act === 'add') { open(box.querySelector('.bd-cnew'), null, b); return; }
      if (act === 'edit') { open(li, c, b); return; }
      if (act === 'cancel') { shut(b.closest('form')); return; }
      if (act === 'remove') {
        if (!(await confirmAsk(`Remove the ${c.type.toLowerCase()} of ${day(c.date)} written by ${c.by}?`, { title: 'Remove this entry?', confirmText: 'Remove', danger: true }))) return;
        try { await api(`/api/bd/agents/${d().agent.id}/contacts/${c.id}/delete`, {}); toast('Entry removed.'); redraw(); } catch (err) { toast(err.message, 'error'); }
        return;
      }
      if (act !== 'save') return;
      const f = b.closest('form');
      const val = (n) => String(f.elements[n].value || '').trim();
      const body = { type: val('type'), date: val('date'), said: val('said'), next: val('next'), nextDate: val('nextDate') };
      const say = (m) => { f.querySelector('.ag-msg').textContent = m; };
      if (!body.said) { say('Write what was said.'); f.elements.said.focus(); return; }
      if (body.nextDate && !body.next) { say('Write the next step for that day, or clear the day.'); f.elements.next.focus(); return; }
      // Answer 8: what will be written is shown and confirmed first.
      if (!(await confirmAsk(`${body.type} with ${d().agent.name} on ${day(body.date) || 'no day'}${body.next ? `. Next step${body.nextDate ? ` on ${day(body.nextDate)}` : ''}: ${body.next}` : ''}. Save it?`, { title: f.dataset.id ? 'Save the change?' : 'Save to the contact log?', confirmText: 'Save' }))) return;
      f.querySelectorAll('button').forEach((x) => { x.disabled = true; });
      try {
        await api(`/api/bd/agents/${d().agent.id}/contacts${f.dataset.id ? `/${f.dataset.id}` : ''}`, body);
        toast(f.dataset.id ? 'Change saved.' : 'Saved to the contact log.');
        redraw();
      } catch (err) { say(err.message); f.querySelectorAll('button').forEach((x) => { x.disabled = false; }); }
    });
  }

  // Call, WhatsApp or Email the agent's main contact (round 3: the account manager's most used buttons), from the contacts saved on
  // Partners > Agents (the first one is the owner who registered). Plain links: nothing is sent by itself (decision 3); after the call,
  // "Add a contact" writes it in the log.
  function reachHtml(a) {
    const c = (a.contacts || []).find((x) => x.phone || x.email);
    if (!c) return '<p class="ag-sub bd-reach">No phone or email saved for this agent (Admin or the Manager adds one on Partners &gt; Agents).</p>';
    const digits = String(c.phone || '').replace(/\D/g, '');
    const wa = digits.length === 10 && /^9[78]/.test(digits) ? `977${digits}` : digits;
    const link = (href, words, extra = '') => `<a class="ag-btn ag-plain ag-small" href="${esc(href)}"${extra}>${words}</a>`;
    return `<div class="bd-reach" aria-label="Reach ${esc(c.name || a.name)}"><span class="ag-dim">${esc(c.name || 'Main contact')}</span>`
      + (digits ? link(`tel:${c.phone.replace(/[^\d+]/g, '')}`, 'Call', ` title="Call ${esc(c.phone)}"`) + link(`https://wa.me/${wa}`, 'WhatsApp', ` target="_blank" rel="noopener" title="WhatsApp ${esc(c.phone)}"`) : '')
      + (c.email ? link(`mailto:${c.email}`, 'Email', ` title="Email ${esc(c.email)}"`) : '')
      + '</div>';
  }

  // ---- one agent's page ----
  async function agent(view, id, opts = {}) {
    let d;
    let intake = '';
    const back = opts.from === 'partners' ? ['/bd/agents', 'Agent health'] : ['/bd/dashboard', 'Dashboard'];
    const load = async () => { d = await api(`/api/bd/agents/${encodeURIComponent(id)}${intake ? `?intake=${encodeURIComponent(intake)}` : ''}`); intake = d.intake; };
    const draw = () => {
      const a = d.agent;
      const h = d.health;
      const q = d.quality;
      const r = d.review;
      const rate = (v) => (v == null ? '<span class="ag-no">None yet</span>' : `${v}%`);
      document.title = `${a.name} · Student Recruit 360`;
      view.innerHTML = `<a class="ag-back bd-back" href="${back[0]}">&larr; ${esc(back[1])}</a>`
        + head(`${esc(a.name)} ${pill(a.status)}`, [a.city, a.manager && a.manager.name ? `Account manager: ${a.manager.name}` : 'No account manager named'].filter(Boolean).join(' · '),
          select('bdaIntake', 'Intake', d.intake, [['all', 'Every intake'], ...d.intakes.map((x) => [x, x])]) + '<button type="button" class="ag-btn ag-plain" id="bdaPrint">Print the intake review</button>')
        + reachHtml(a)
        + (h.attention.length ? `<section class="ag-card bd-attn"><h2>Needs attention</h2><ul class="ag-list">${h.attention.map((x) => `<li><div class="ag-what"><b>${esc(x.words)}</b></div></li>`).join('')}</ul></section>` : '')
        + `<div class="ag-tiles"><div class="ag-tile"><span>Students</span><b>${h.students}</b></div><div class="ag-tile"><span>Applications</span><b>${h.applications}</b></div><div class="ag-tile"><span>Payment made</span><b>${h.paid}</b></div><div class="ag-tile"><span>Visa received</span><b>${h.visas}</b></div><div class="ag-tile"><span>Requests open</span><b>${h.requests}</b></div></div>`
        + `<div class="ag-grid2"><section class="ag-card"><h2>Details</h2>${a.about ? `<p class="bd-about">${esc(a.about)}</p>` : ''}<dl class="ag-kv">`
        + `<dt>Contacts</dt><dd>${a.contacts.length ? a.contacts.map((c) => `${esc(c.name)}<span class="ag-dim">${esc([c.phone, c.email].filter(Boolean).join(' · '))}</span>`).join('') : '<span class="ag-no">None</span>'}</dd>`
        + (d.full ? `<dt>Agreement</dt><dd>${a.agreementStart || a.agreementEnd ? esc([a.agreementStart ? `from ${day(a.agreementStart)}` : '', a.agreementEnd ? `until ${day(a.agreementEnd)}` : ''].filter(Boolean).join(' ')) : '<span class="ag-no">No dates</span>'}</dd>` : '')
        + `<dt>Account manager</dt><dd>${a.manager && a.manager.name ? `${esc(a.manager.name)}<span class="ag-dim">${esc([a.manager.phone, a.manager.email].filter(Boolean).join(' · '))}</span>` : '<span class="ag-no">None named (Admin or the Manager names the account manager on Partners &gt; Agents)</span>'}</dd>`
        + `<dt>Last contact</dt><dd>${h.lastContact ? `${esc(day(h.lastContact))} (${esc(h.lastContactType)})` : '<span class="ag-no">None</span>'}</dd></dl></section>`
        + `<section class="ag-card"><h2>Logins</h2>${d.logins.length ? `<ul class="ag-list">${d.logins.map((l) => `<li><div class="ag-what"><b>${esc(l.name)}</b><small>${[l.owner ? 'Owner' : 'Team member', l.disabled ? 'Turned off' : '', l.notSetUp ? 'Password not changed yet' : ''].filter(Boolean).join(' · ')}</small></div><small>${l.lastLoginAt ? `Last login ${esc(day(l.lastLoginAt))}` : 'Never logged in'}</small></li>`).join('')}</ul>` : '<p class="ag-empty">No login yet.</p>'}</section></div>`
        + `<div class="ag-grid2"><section class="ag-card" id="bdOnb"><h2>Onboarding</h2>${checklistHtml(d.onboarding)}</section><section class="ag-card" id="bdLog">${contactsHtml(d)}</section></div>`
        + `<section class="ag-card"><h2>Quality signals</h2><p class="ag-sub">Of every intake, from saved data only.</p><dl class="ag-kv bd-q"><dt>Withdrawal rate</dt><dd>${rate(q.withdrawalRate)}<span class="ag-dim">${q.withdrawn} of ${q.students} student${q.students === 1 ? '' : 's'} withdrawn</span></dd>`
        + `<dt>Visa refusal rate</dt><dd>${rate(q.refusalRate)}<span class="ag-dim">${q.refused} refused of ${q.decided} visa${q.decided === 1 ? '' : 's'} decided</span></dd>`
        + `<dt>Possible duplicates</dt><dd>${q.duplicates.length ? q.duplicates.map((x) => `<a href="/student?id=${esc(x.studentId)}">${esc(x.student)}</a> (${esc(x.intake)})<span class="ag-dim">The same email or phone as ${x.with ? esc(x.with) : 'a student who is not an agent\'s'}${x.withAgent ? ', also this agent\'s' : ''}</span>`).join('') : '<span class="ag-no">None found</span>'}</dd></dl></section>`
        + reviewHtml(a, r, d.today)
        + `<section class="ag-card"><h2>Students</h2><p class="ag-sub">Every intake. Open a student to read the card, write a note or give a task.</p><div class="ag-frame"><table class="ag-table"><thead><tr><th>Student</th><th>Intake</th><th>Stage</th><th>Added</th><th>Applied</th><th>Offer</th><th>Payment made</th><th>CAS</th><th>Visa received</th></tr></thead><tbody>`
        + (d.students.map((s) => `<tr><td><a href="/student?id=${esc(s.id)}">${esc(s.name)}</a>${s.university ? `<span class="ag-dim">${esc(s.university)}</span>` : ''}</td><td>${esc(s.intake)}</td><td>${esc(s.stage)}</td><td>${s.added ? esc(day(s.added)) : '<span class="ag-no">Not known</span>'}</td><td>${yes(s.applied)}</td><td>${yes(s.offer)}</td><td>${yes(s.paid)}</td><td>${yes(s.cas)}</td><td>${yes(s.visa)}</td></tr>`).join('') || '<tr><td colspan="9" class="ag-dim">No student yet.</td></tr>')
        + '</tbody></table></div></section>';
      view.querySelector('#bdaIntake').addEventListener('change', (e) => { intake = e.target.value; refresh(); });
      view.querySelector('#bdaPrint').addEventListener('click', () => { document.body.classList.add('bd-print-review'); window.print(); });
      wireChecklist(view.querySelector('#bdOnb'), a, () => d.onboarding, refresh);
      wireContacts(view.querySelector('#bdLog'), () => d, refresh);
    };
    const refresh = () => load().then(draw).catch(opts.fail);
    window.addEventListener('afterprint', () => document.body.classList.remove('bd-print-review'));
    await load();
    draw();
  }

  // A request's words without the lead written for NIEC's teams ("Request from the agent <name>: "), which the line already says.
  const plainAsk = (t, name) => {
    const lead = /^(Request|New student) from the agent /;
    let w = String(t || '');
    if (lead.test(w) && w.replace(lead, '').startsWith(`${name}:`)) w = (w.startsWith('New') ? 'New student: ' : '') + w.replace(lead, '').slice(String(name).length + 1).trim();
    return w.charAt(0).toUpperCase() + w.slice(1);
  };
  function reviewHtml(a, r, todayIso) {
    const steps = [['Students', r.reached.students], ['Applied', r.reached.applied], ['Offer', r.reached.offer], ['Payment made', r.reached.paid], ['CAS received', r.reached.cas], ['Visa received', r.reached.visa]];
    const pct = (n) => (r.reached.students ? `${Math.round((n / r.reached.students) * 100)}%` : '');
    const issues = [...r.requests.map((x) => ({ ...x, kind: 'Request from the agent, waiting on NIEC' })), ...r.needs.map((x) => ({ ...x, kind: 'What NIEC needs from the agent' }))];
    return `<section class="ag-card bd-review" id="bdReview"><div class="bd-card-head"><h2>Intake review: ${esc(r.intake === 'all' ? 'every intake' : r.intake)}</h2><span class="ag-dim bd-print-only">${esc(a.name)} · printed ${esc(day(todayIso || new Date().toISOString()))}</span></div>
      <p class="ag-sub">One page for the call with the agent's owner: where the students are, how far they got, refusals and what is still open.</p>
      <div class="bd-review-grid"><div><h3>Pipeline now</h3><table class="ag-table bd-small"><tbody>${r.pipeline.map((p) => `<tr><td>${esc(p.label)}</td><td class="num">${p.count}</td></tr>`).join('')}</tbody></table></div>
      <div><h3>How far they got</h3><table class="ag-table bd-small"><tbody>${steps.map(([l, n], i) => `<tr><td>${esc(l)}</td><td class="num">${n}</td><td class="num ag-dim">${i ? pct(n) : ''}</td></tr>`).join('')}<tr><td>Visa refused</td><td class="num">${r.refused}</td><td></td></tr><tr><td>Withdrawn</td><td class="num">${r.withdrawn}</td><td></td></tr></tbody></table></div></div>
      <h3>Open issues</h3>${issues.length ? `<ul class="ag-list">${issues.map((x) => `<li><div class="ag-what"><b>${esc(x.student)}</b> <span class="ag-dim">${esc(x.kind)}, ${x.days} day${x.days === 1 ? '' : 's'}</span><small>${esc(plainAsk(x.text, a.name))}</small></div></li>`).join('')}</ul>` : '<p class="ag-empty">Nothing open.</p>'}</section>`;
  }

  window.BdHealth = { list, agent, checklistHtml, wireChecklist };
})();
