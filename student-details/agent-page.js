// An agent's own pages (the owner, 10 Dec 2026, CLAUDE.md answer 76): /agent (Today), /agent/dashboard, /agent/students and
// /agent/student?id=..., /agent/booking, /agent/commission and /agent/team (the owner's). Everything comes from /api/agent/*
// (agent-portal.js), which sends only the agent's own students and only what an agent may see: never the University Partner, the
// Student Source, a payment amount or day, another team's notes, NIEC's commission rates or a partner's name.
(function () {
  const PATH = location.pathname.replace(/\/+$/, '') || '/agent';
  const PAGE = { '/agent': 'today', '/agent/today': 'today', '/agent/dashboard': 'dashboard', '/agent/students': 'sheet', '/agent/student': 'sheet', '/agent/booking': 'bookings', '/agent/commission': 'commission', '/agent/team': 'team' }[PATH] || 'today';
  // The menu (header.js) reads which page is open as it draws, so it is set before header.js runs.
  const header = document.querySelector('.niec-header');
  if (header) header.dataset.page = PAGE;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}` : ''; };
  const when = (iso) => { if (!iso) return ''; const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
  const tick = (on) => (on ? '<span class="ag-tick" aria-label="Yes">Yes</span>' : '<span class="ag-no" aria-label="Not yet">Not yet</span>');
  const view = () => document.getElementById('view');
  async function api(url, body) {
    const res = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Something went wrong. Please try again.');
    return out;
  }
  // Every page's head has the bell (answer 80.3) at the right of its buttons.
  const BELL = '<button type="button" class="ag-bell" id="agBell" aria-haspopup="dialog" aria-expanded="false" title="What changed on your students since you last looked"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg><span>What\'s new</span><b class="ag-bell-n" id="agBellN" hidden></b></button>';
  const head = (title, words, tools = '') => `<div class="ag-head"><div><h1>${esc(title)}</h1>${words ? `<p>${esc(words)}</p>` : ''}</div><div class="ag-tools">${tools}${BELL}</div></div>`;
  // A page that could not be drawn keeps its title and a way back (the agent day review, 10 Dec 2026: it was a lone red line).
  const failPage = (words, back) => {
    const title = { today: 'Today', dashboard: 'Dashboard', sheet: 'All Students', bookings: 'Booking', commission: 'Commission', team: 'My team' }[PAGE] || 'Today';
    const [href, label] = back || (PATH === '/agent/student' ? ['/agent/students', 'Back to All Students'] : PAGE === 'today' ? ['/agent', 'Try again'] : ['/agent', 'Back to Today']);
    view().innerHTML = `<div class="ag-head"><div><h1>${esc(title)}</h1></div></div><div class="ag-card ag-fail"><p class="ag-msg">${esc(words)}</p><p><a class="ag-btn ag-plain" href="${href}">${esc(label)}</a></p></div>`;
  };
  const fail = (e) => failPage(e.message);
  const toast = (m, type = 'success') => { if (window.NiecUI) window.NiecUI.toast(m, { type }); };
  let me = null;

  // ---- the bell (answer 80.3): what changed on the agent's students since the person last looked (agent-news.js) ----
  let news = null;
  const whoKey = () => (me && (me.username || me.name)) || '';
  function setBell(n) {
    const b = document.getElementById('agBellN');
    if (!b) return;
    b.hidden = !n;
    b.textContent = n > 99 ? '99+' : String(n || '');
    const btn = document.getElementById('agBell');
    if (btn) btn.setAttribute('aria-label', n ? `What's new: ${n} new on your students` : "What's new on your students");
  }
  async function wireBell() {
    const btn = document.getElementById('agBell');
    if (!btn || !window.AgentNews || !me) return;
    btn.addEventListener('click', (e) => { e.stopPropagation(); toggleNews(btn); });
    if (!news) { try { news = await window.AgentNews.load(whoKey()); } catch (e) { return; } }
    setBell(news.count);
  }
  function closeNews() {
    const p = document.getElementById('agNews');
    if (!p) return;
    p.remove();
    const btn = document.getElementById('agBell');
    if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.focus(); }
    document.removeEventListener('keydown', newsKeys, true);
    document.removeEventListener('mousedown', newsOutside, true);
  }
  function newsKeys(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeNews(); } }
  function newsOutside(e) { const p = document.getElementById('agNews'); if (p && !p.contains(e.target) && !e.target.closest('#agBell')) closeNews(); }
  async function toggleNews(btn) {
    if (document.getElementById('agNews')) { closeNews(); return; }
    try { news = await window.AgentNews.load(whoKey()); } catch (e) { toast(e.message, 'error'); return; }
    const item = (x, isNew) => `<li class="${isNew ? 'is-new' : ''}"><a href="/agent/student?id=${encodeURIComponent(x.studentId)}"><b>${esc(x.student)}</b><span>${esc(x.text)}</span><small>${isNew ? 'New · ' : ''}${esc(when(x.at))}</small></a></li>`;
    const fresh = news.fresh || [];
    const older = (news.older || []).slice(0, Math.max(0, 25 - fresh.length));
    const panel = document.createElement('div');
    panel.id = 'agNews';
    panel.className = 'ag-news';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', "What's new on your students");
    panel.innerHTML = `<div class="ag-news-head"><b>What's new</b><span>${fresh.length ? `${fresh.length} new since you last looked` : 'Nothing new since you last looked'}</span></div>`
      + (fresh.length || older.length ? `<ul>${fresh.map((x) => item(x, true)).join('')}${older.map((x) => item(x, false)).join('')}</ul>` : '<p class="ag-empty">Nothing in the last 30 days. Here you see what NIEC asks you, its replies, your requests it has done, and every stage, offer, payment, CAS and visa saved on your students.</p>');
    btn.closest('.ag-tools').append(panel);
    btn.setAttribute('aria-expanded', 'true');
    window.AgentNews.markSeen(whoKey());
    news = { ...news, count: 0 };
    setBell(0);
    document.addEventListener('keydown', newsKeys, true);
    document.addEventListener('mousedown', newsOutside, true);
    const first = panel.querySelector('a');
    if (first) first.focus();
  }

  // ---- "What NIEC needs from you" (answer 80.1): the tasks NIEC gives the agent; a reply or Done is shown and confirmed first ----
  function needItem(n, showStudent) {
    const replies = n.replies || [];
    const lastOne = replies[replies.length - 1];
    return `<li class="ag-need${n.done ? ' is-done' : ''}" data-id="${esc(n.id)}" data-student="${esc(n.studentId)}" data-name="${esc(n.student)}">
      <div class="ag-need-main">
        ${showStudent ? `<a class="ag-need-who" href="/agent/student?id=${encodeURIComponent(n.studentId)}">${esc(n.student)}</a>` : ''}
        <p class="ag-need-text">${n.kind ? `<span class="ag-pill">${esc(n.kind)}</span> ` : ''}${esc(n.text)}</p>
        <small>Asked by ${esc(n.by || 'NIEC')}, ${esc(when(n.at))}${n.done ? ` · done ${esc(when(n.doneAt))}${n.doneBy ? ` by ${esc(n.doneBy)}` : ''}` : ''}</small>
        ${lastOne ? `<small class="ag-need-last">${esc(lastOne.by)}: ${esc(lastOne.text)}</small>` : ''}
        ${replies.length > 1 ? `<details class="ag-need-thread"><summary>${replies.length} replies</summary><ul>${replies.map((r) => `<li><b>${esc(r.by)}</b>, ${esc(when(r.at))}<span>${esc(r.text)}</span></li>`).join('')}</ul></details>` : ''}
        <div class="ag-need-form" hidden><textarea class="ag-input" maxlength="2000" aria-label="Your answer for NIEC"></textarea><p class="ag-msg"></p><div class="ag-actions"><button type="button" class="ag-btn ag-plain ag-small" data-act="cancel">Cancel</button><button type="button" class="ag-btn ag-small" data-act="send">Check and send</button></div></div>
      </div>
      <div class="ag-need-acts">${n.done ? '<span class="ag-pill ok">Done</span>' : `${n.kind === 'Documents' ? `<a class="ag-btn ag-plain ag-small" href="${showStudent ? `/agent/student?id=${encodeURIComponent(n.studentId)}` : ''}#agDocs">Upload documents</a>` : ''}<button type="button" class="ag-btn ag-plain ag-small" data-act="reply">Reply</button><button type="button" class="ag-btn ag-small" data-act="done">Mark as done</button>`}</div>
    </li>`;
  }
  // `after(student)`: what to draw once the answer is written (the server answers the student again).
  function wireNeeds(root, after) {
    root.querySelectorAll('li.ag-need').forEach((li) => {
      const form = li.querySelector('.ag-need-form');
      const area = form.querySelector('textarea');
      const msg = form.querySelector('.ag-msg');
      const send = form.querySelector('[data-act="send"]');
      let mode = 'reply';
      const open = (m) => {
        mode = m;
        form.hidden = false;
        msg.textContent = '';
        area.placeholder = m === 'done' ? 'Anything NIEC should know? (optional)' : 'Write your answer for NIEC';
        send.textContent = m === 'done' ? 'Check and mark as done' : 'Check and send';
        area.focus();
      };
      li.querySelectorAll('[data-act="reply"], [data-act="done"]').forEach((b) => b.addEventListener('click', () => open(b.dataset.act)));
      form.querySelector('[data-act="cancel"]').addEventListener('click', () => { form.hidden = true; });
      area.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); form.hidden = true; } });
      send.addEventListener('click', async () => {
        const words = area.value.trim();
        msg.textContent = '';
        if (mode === 'reply' && !words) { msg.textContent = 'Write your answer first.'; area.focus(); return; }
        // Answer 8: what will be written is shown, and written only once confirmed.
        const said = document.createElement('span');
        const lead = document.createElement('span');
        lead.textContent = mode === 'done' ? `This is marked as done for ${li.dataset.name}${words ? ', with your words:' : '.'}` : `This is written on ${li.dataset.name}'s task for NIEC, with your name:`;
        said.append(lead);
        if (words) { const q = document.createElement('q'); q.className = 'ag-quote'; q.textContent = words; said.append(document.createElement('br'), q); }
        const ok = window.NiecUI ? await window.NiecUI.confirm(said, { title: mode === 'done' ? 'Mark as done?' : 'Send this reply?', confirmText: mode === 'done' ? 'Mark as done' : 'Send' }) : true;
        if (!ok) return;
        send.disabled = true;
        try {
          const out = await api(`/api/agent/students/${encodeURIComponent(li.dataset.student)}/needs/${encodeURIComponent(li.dataset.id)}`, { reply: words, done: mode === 'done', confirmed: true });
          toast(mode === 'done' ? 'Marked as done. NIEC sees it.' : 'Reply sent. NIEC sees it on the task.');
          after(out.student);
        } catch (e) { msg.textContent = e.message; send.disabled = false; }
      });
    });
  }
  // The contact NIEC names for the agent (answer 80.2): Call, WhatsApp and Email.
  function contactCard(c) {
    if (!c) return '';
    const wa = window.CardFields && c.whatsapp ? window.CardFields.whatsappNumber(c.whatsapp) : '';
    const links = [c.phone ? `<a class="ag-btn ag-plain ag-small" href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">Call</a>` : '', wa ? `<a class="ag-btn ag-plain ag-small" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : '', c.email ? `<a class="ag-btn ag-plain ag-small" href="mailto:${esc(c.email)}">Email</a>` : ''].join('');
    return `<section class="ag-card ag-contact"><h2>Your contact at NIEC</h2>${c.name ? `<p class="ag-contact-name">${esc(c.name)}</p>` : ''}<small>${esc([c.phone, c.email, c.whatsapp && c.whatsapp !== c.phone ? `WhatsApp ${c.whatsapp}` : ''].filter(Boolean).join(' · '))}</small>${links ? `<div class="ag-contact-links">${links}</div>` : ''}</section>`;
  }

  // ---- Today ----
  async function today() {
    const t = await api('/api/agent/today');
    const info = me;
    const c = t.counts;
    const req = (x) => `<li><div class="ag-what"><a href="/agent/student?id=${encodeURIComponent(x.studentId)}"><b>${esc(x.student)}</b></a><small>${esc(x.text)}</small><small>${esc(x.by)}, ${esc(when(x.at))}${x.done ? ` · answered ${esc(when(x.doneAt))}` : ''}</small></div>${x.done ? '<span class="ag-pill ok">Done</span>' : '<span class="ag-pill warn">Waiting</span>'}</li>`;
    const stu = (x, what) => `<li><div class="ag-what"><a href="/agent/student?id=${encodeURIComponent(x.id)}"><b>${esc(x.name)}</b></a><small>${esc([x.university, x.course].filter(Boolean).join(' · ') || x.intake)}</small></div><span class="ag-pill ok">${esc(what)}</span></li>`;
    const needs = `<section class="ag-card ag-needs-card" id="agNeeds"><h2>What NIEC needs from you${t.needs.length ? ` <span class="ag-pill warn">${t.needs.length}</span>` : ''}</h2><p class="ag-sub">NIEC asks you for something on one of your students. Reply, or mark it as done when you have sent it.</p>`
      + (t.needs.length ? `<ul class="ag-needs">${t.needs.map((n) => needItem(n, true)).join('')}</ul>` : '<p class="ag-empty">Nothing waiting on you.</p>')
      + (t.needsDone.length ? `<details class="ag-need-thread"><summary>Done in the last 14 days (${t.needsDone.length})</summary><ul class="ag-needs">${t.needsDone.map((n) => needItem(n, true)).join('')}</ul></details>` : '')
      + '</section>';
    view().innerHTML = head('Today', `${info.agent.name}: what NIEC needs from you, your requests to NIEC and the latest news on your students.`, '<a class="ag-btn" href="/agent/students#add">Add student</a>')
      + `<div class="ag-tiles"><div class="ag-tile"><span>Your students</span><b>${c.total}</b></div><div class="ag-tile"><span>At Application</span><b>${c.stages.application}</b></div><div class="ag-tile"><span>At Mock</span><b>${c.stages.mock}</b></div><div class="ag-tile"><span>Payment made</span><b>${c.paid}</b></div><div class="ag-tile" title="Students with a saved Visa Received Date"><span>Visa received</span><b>${c.visas}</b></div></div>`
      + `<div class="ag-top${t.contact ? '' : ' is-alone'}">${needs}${contactCard(t.contact)}</div>`
      + '<div class="ag-grid2">'
      + `<section class="ag-card"><h2>Your requests waiting</h2><p class="ag-sub">What you asked NIEC. Each one moves to the right when NIEC has done it.</p>${t.open.length ? `<ul class="ag-list">${t.open.map(req).join('')}</ul>` : '<p class="ag-empty">Nothing waiting. Open a student and press Request to ask NIEC something.</p>'}</section>`
      + `<section class="ag-card"><h2>Answered in the last 14 days</h2><p class="ag-sub">Requests NIEC has done.</p>${t.done.length ? `<ul class="ag-list">${t.done.map(req).join('')}</ul>` : '<p class="ag-empty">None in the last 14 days.</p>'}</section>`
      + `<section class="ag-card"><h2>Offers in the last 30 days</h2>${t.offers.length ? `<ul class="ag-list">${t.offers.map((x) => stu(x, 'Offer')).join('')}</ul>` : '<p class="ag-empty">No new offers.</p>'}</section>`
      + `<section class="ag-card"><h2>Visas in the last 60 days</h2>${t.visas.length ? `<ul class="ag-list">${t.visas.map((x) => stu(x, 'Visa received')).join('')}</ul>` : '<p class="ag-empty">No new visas.</p>'}</section>`
      + '</div>';
    wireNeeds(document.getElementById('agNeeds'), () => { news = null; today().then(wireBell).catch(fail); });
  }

  // ---- Dashboard ----
  async function dashboard() {
    const d = await api('/api/agent/dashboard');
    const cols = d.stageLabels;
    const row = (name, c) => `<tr><td>${esc(name)}</td><td class="num">${c.total}</td>${cols.map((s) => `<td class="num">${c.stages[s.key] || 0}</td>`).join('')}<td class="num">${c.paid}</td><td class="num">${c.visas}</td></tr>`;
    const a = d.all;
    // The journey line (answer 80.5): how many of your students reached each step (saved days and answers only, decision 2), and under
    // each step how many students waiting there have something NIEC needs from you.
    const journey = (d.journey || []).length ? `<section class="ag-card"><h2>Your students' journey</h2><p class="ag-sub">How many of your students reached each step, from what NIEC has saved. Under each step: the students waiting there with something NIEC needs from you.</p><ol class="ag-journey">${d.journey.map((j) => `<li><span class="ag-j-label">${esc(j.label)}</span><b class="ag-j-n">${j.count}</b>${j.waiting ? `<a class="ag-j-wait" href="/agent#agNeeds">${j.waiting} waiting on you</a>` : '<span class="ag-j-none">Nothing waiting on you</span>'}</li>`).join('')}</ol></section>` : '';
    view().innerHTML = head('Dashboard', 'Your students by intake and by where each one is now. Payment made counts a saved payment only.')
      + journey
      + `<div class="ag-tiles"><div class="ag-tile"><span>Your students</span><b>${a.total}</b></div>${cols.filter((s) => ['application', 'mock', 'payment', 'cas', 'visa'].includes(s.key)).map((s) => `<div class="ag-tile" title="Where your students are now"><span>At ${esc(s.label)}</span><b>${a.stages[s.key] || 0}</b></div>`).join('')}</div>`
      + `<div class="ag-frame"><table class="ag-table"><thead><tr><th>Intake</th><th class="num">Students</th>${cols.map((s) => `<th class="num">${esc(s.label)}</th>`).join('')}<th class="num" title="A saved Payment Date">Payment made</th><th class="num" title="A saved Visa Received Date">Visa received</th></tr></thead>`
      + `<tbody>${d.intakes.map((x) => row(x.name, x)).join('') || `<tr><td colspan="${cols.length + 4}" class="ag-dim">No students yet.</td></tr>`}</tbody>`
      + (d.intakes.length > 1 ? `<tfoot>${row('Every intake', a)}</tfoot>` : '') + '</table></div>';
  }

  // ---- All Students, with Add student ----
  // Answer 81 (after Study Info Centre's): tabs by outcome (Active, Visa received, Visa refused, Withdrawn, All, each with its count, from
  // saved data only, decision 2) and a "Students | Applications" switch: one row per application with the same filters, search and
  // Export. Never a University Partner (the server sends none).
  const OUTCOMES = [['active', 'Active', 'Every student not withdrawn and not refused'], ['visa', 'Visa received', 'A saved Visa Received Date'], ['refused', 'Visa refused', 'A saved Visa Refused Date, or the stage Visa Rejected or PCI Failed'], ['withdrawn', 'Withdrawn', 'The stage Withdrawn'], ['all', 'All', 'Every one of your students']];
  // A cell that starts like a formula is written as text, so Excel never runs it.
  const csvCell = (v) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  function downloadCsv(rows, name) {
    const blob = new Blob(['﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name} ${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function students() {
    const [d, x] = await Promise.all([api('/api/agent/students'), api('/api/agent/applications').catch(() => ({ outcomes: {}, applications: [] }))]);
    let intake = 'all';
    let stage = 'all';
    let uni = 'all';
    let q = '';
    const asked = new URLSearchParams(location.search);
    let tab = OUTCOMES.some(([k]) => k === asked.get('tab')) ? asked.get('tab') : 'active';
    let mode = asked.get('view') === 'applications' ? 'applications' : 'students';
    const outcome = (id) => x.outcomes[id] || { active: true };
    const inTab = (id, k = tab) => k === 'all' || Boolean(outcome(id)[k]);
    // Answer 80.5: the stage and university filters beside the search and the intake, and Export of what is shown.
    const stages = [...new Set(d.students.map((s) => s.stage).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const unis = [...new Set([...d.students.flatMap((s) => s.universities || []), ...x.applications.map((a) => a.university)].filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const studentPass = (s) => (intake === 'all' || s.intake === intake) && (stage === 'all' || s.stage === stage) && (uni === 'all' || (s.universities || []).includes(uni))
      && (!q || [s.name, s.email, s.phone, s.university, s.course].join(' ').toLowerCase().includes(q));
    const appPass = (a) => (intake === 'all' || a.intake === intake || a.studentIntake === intake) && (stage === 'all' || a.stage === stage) && (uni === 'all' || a.university === uni)
      && (!q || [a.student, a.university, a.course].join(' ').toLowerCase().includes(q));
    const shownNow = () => d.students.filter((s) => inTab(s.id) && studentPass(s));
    const appsNow = () => x.applications.filter((a) => inTab(a.studentId) && appPass(a));
    const offerCell = (a) => (a.refused ? '<span class="ag-pill off">Refused</span>' : a.withdrawn ? '<span class="ag-pill">Withdrawn</span>' : a.offer ? `<span class="ag-pill ok">${esc(a.offerType || 'Offer')}</span><span class="ag-dim">${esc(day(a.offer))}</span>` : '<span class="ag-no">Not yet</span>');
    const goes = (a, on, refusedWords) => (!a.chosen ? '<span class="ag-dim" title="Saved on the application the student goes with">-</span>' : refusedWords && a.visaRefused ? `<span class="ag-pill off">${refusedWords}</span>` : tick(on));
    const draw = () => {
      // The counts on the tabs follow the other filters, so each tab says how many it would show.
      const counts = Object.fromEntries(OUTCOMES.map(([k]) => [k, mode === 'students' ? d.students.filter((s) => inTab(s.id, k) && studentPass(s)).length : x.applications.filter((a) => inTab(a.studentId, k) && appPass(a)).length]));
      document.getElementById('agTabs').innerHTML = OUTCOMES.map(([k, label, tip]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === tab}" tabindex="${k === tab ? 0 : -1}" title="${esc(tip)}">${esc(label)}<span class="ag-count">${counts[k]}</span></button>`).join('');
      document.querySelectorAll('#agMode button').forEach((b) => { b.setAttribute('aria-selected', String(b.dataset.mode === mode)); b.tabIndex = b.dataset.mode === mode ? 0 : -1; });
      document.getElementById('agStuFrame').hidden = mode !== 'students';
      document.getElementById('agAppFrame').hidden = mode !== 'applications';
      if (mode === 'students') {
        const list = shownNow();
        document.getElementById('agRows').innerHTML = list.map((s) => `<tr class="ag-click" data-id="${esc(s.id)}"><td><a href="/agent/student?id=${encodeURIComponent(s.id)}">${esc(s.name)}</a><span class="ag-dim">${esc(s.email || s.phone)}</span></td><td>${esc(s.intake)}</td><td><span class="ag-pill">${esc(s.stage)}</span></td><td>${esc(s.university)}<span class="ag-dim">${esc(s.course)}</span></td><td>${tick(s.steps.applied)}</td><td>${tick(s.steps.offer)}</td><td>${tick(s.steps.paid)}</td><td>${tick(s.steps.cas)}</td><td>${outcome(s.id).refused ? '<span class="ag-pill off">Refused</span>' : tick(s.steps.visa)}</td></tr>`).join('')
          || `<tr><td colspan="9" class="ag-dim">${d.students.length ? 'No student matches. Choose another tab or filter.' : 'No student here yet. Press Add student.'}</td></tr>`;
        document.getElementById('agCount').textContent = `${list.length} student${list.length === 1 ? '' : 's'}`;
      } else {
        const list = appsNow();
        document.getElementById('agAppRows').innerHTML = list.map((a) => `<tr class="ag-click" data-id="${esc(a.studentId)}"><td><a href="/agent/student?id=${encodeURIComponent(a.studentId)}">${esc(a.student)}</a><span class="ag-dim">${esc(a.stage)}</span></td><td>${esc(a.university)}</td><td>${esc(a.course) || '<span class="ag-dim">-</span>'}</td><td>${esc(a.intake)}</td><td>${a.applied ? esc(day(a.applied)) : '<span class="ag-no">Not yet</span>'}</td><td>${offerCell(a)}</td><td>${goes(a, a.paid)}</td><td>${goes(a, a.cas)}</td><td>${goes(a, a.visa, 'Refused')}</td></tr>`).join('')
          || `<tr><td colspan="9" class="ag-dim">${x.applications.length ? 'No application matches. Choose another tab or filter.' : 'No application yet. NIEC applies for your students and each application shows here.'}</td></tr>`;
        document.getElementById('agCount').textContent = `${list.length} application${list.length === 1 ? '' : 's'}`;
      }
      document.querySelectorAll('#agRows tr.ag-click, #agAppRows tr.ag-click').forEach((tr) => tr.addEventListener('click', (e) => { if (e.target.closest('a')) return; location.href = '/agent/student?id=' + encodeURIComponent(tr.dataset.id); }));
      // The tab and the view are kept in the address, so Back from a student comes back to them.
      const p = new URLSearchParams(location.search);
      if (tab === 'active') p.delete('tab'); else p.set('tab', tab);
      if (mode === 'students') p.delete('view'); else p.set('view', mode);
      const s = p.toString();
      history.replaceState(null, '', location.pathname + (s ? `?${s}` : '') + location.hash);
    };
    view().innerHTML = head('All Students', 'Your students only. NIEC moves each one from stage to stage; you see where they are.', '<button type="button" class="ag-btn" id="agAdd">Add student</button>')
      + '<div class="ag-sheet-bar"><div class="ag-tabs" id="agTabs" role="tablist" aria-label="Students by outcome"></div><div class="ag-tabs ag-mode" id="agMode" role="tablist" aria-label="Show"><button type="button" role="tab" data-mode="students">Students</button><button type="button" role="tab" data-mode="applications">Applications</button></div></div>'
      + `<div class="ag-tools ag-filters"><input class="ag-input" id="agQ" type="search" placeholder="Search name, email, phone, university" aria-label="Search your students" />
        <select class="ag-input" id="agIntake" aria-label="Intake"><option value="all">Every intake</option>${d.intakes.map((i) => `<option>${esc(i)}</option>`).join('')}</select>
        <select class="ag-input" id="agStage" aria-label="Stage"><option value="all">Every stage</option>${stages.map((i) => `<option>${esc(i)}</option>`).join('')}</select>
        <select class="ag-input ag-uni-pick" id="agUni" aria-label="University"><option value="all">Every university</option>${unis.map((i) => `<option>${esc(i)}</option>`).join('')}</select>
        <span class="ag-dim" id="agCount"></span><button type="button" class="ag-btn ag-plain" id="agExport" title="A CSV file of what is shown, for Excel">Export</button></div>`
      + '<div class="ag-frame" id="agStuFrame"><table class="ag-table"><thead><tr><th>Student</th><th>Intake</th><th>Stage</th><th>University and course</th><th>Applied</th><th>Offer</th><th>Payment made</th><th>CAS</th><th>Visa</th></tr></thead><tbody id="agRows"></tbody></table></div>'
      + '<div class="ag-frame" id="agAppFrame" hidden><table class="ag-table ag-apps"><thead><tr><th>Student</th><th>University</th><th>Course</th><th>Intake</th><th>Applied</th><th>Offer</th><th title="A saved payment, on the application the student goes with">Payment made</th><th>CAS</th><th>Visa</th></tr></thead><tbody id="agAppRows"></tbody></table></div>';
    draw();
    document.getElementById('agTabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-tab]'); if (!b) return; tab = b.dataset.tab; draw(); const on = document.querySelector(`#agTabs button[data-tab="${tab}"]`); if (on) on.focus(); });
    document.getElementById('agMode').addEventListener('click', (e) => { const b = e.target.closest('button[data-mode]'); if (!b) return; mode = b.dataset.mode; draw(); const on = document.querySelector(`#agMode button[data-mode="${mode}"]`); if (on) on.focus(); });
    // The arrow keys move between the tabs of a strip.
    ['agTabs', 'agMode'].forEach((idName) => document.getElementById(idName).addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const all = [...e.currentTarget.querySelectorAll('button')];
      const i = all.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length].click();
    }));
    document.getElementById('agQ').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); draw(); });
    document.getElementById('agIntake').addEventListener('change', (e) => { intake = e.target.value; draw(); });
    document.getElementById('agStage').addEventListener('change', (e) => { stage = e.target.value; draw(); });
    document.getElementById('agUni').addEventListener('change', (e) => { uni = e.target.value; draw(); });
    document.getElementById('agExport').addEventListener('click', () => {
      const yes = (on) => (on ? 'Yes' : 'Not yet');
      const tabName = OUTCOMES.find(([k]) => k === tab)[1];
      if (mode === 'applications') {
        const list = appsNow();
        if (!list.length) { toast('No application is shown to export.', 'error'); return; }
        const own = (a, v) => (a.chosen ? v : '');
        downloadCsv([['Student', 'Stage', 'University', 'Course', 'Intake', 'Applied', 'Offer', 'Offer day', 'Payment made', 'CAS', 'Visa'],
          ...list.map((a) => [a.student, a.stage, a.university, a.course, a.intake, a.applied, a.refused ? 'Refused' : a.withdrawn ? 'Withdrawn' : a.offer ? (a.offerType || 'Offer') : 'Not yet', a.offer, own(a, yes(a.paid)), own(a, yes(a.cas)), own(a, a.visaRefused ? 'Refused' : yes(a.visa))])], `Applications ${tabName}`);
        toast(`${list.length} application${list.length === 1 ? '' : 's'} exported.`);
        return;
      }
      const list = shownNow();
      if (!list.length) { toast('No student is shown to export.', 'error'); return; }
      downloadCsv([['Student', 'Email', 'Phone', 'Intake', 'Stage', 'University', 'Course', 'Applications', 'Applied', 'Offer', 'Payment made', 'CAS', 'Visa'],
        ...list.map((s) => [s.name, s.email, s.phone, s.intake, s.stage, s.university, s.course, s.applications || 0, yes(s.steps.applied), yes(s.steps.offer), yes(s.steps.paid), yes(s.steps.cas), outcome(s.id).refused ? 'Refused' : yes(s.steps.visa)])], `Students ${tabName}`);
      toast(`${list.length} student${list.length === 1 ? '' : 's'} exported.`);
    });
    // Answer 80: Add student is a window of four steps (addStudentWindow below).
    const open = () => addStudentWindow(d.current);
    document.getElementById('agAdd').addEventListener('click', open);
    if (location.hash === '#add') open();
  }

  // ---- Add student, in four steps (answer 80, after Route2Uni's): 1 Student details, 2 Course (may be skipped), 3 Documents (may be
  // skipped), 4 Review. Nothing is written before "Send to NIEC" (answer 8). The student is then made as before (the agent's own, its
  // task to NIEC naming the course chosen) and the documents chosen go up one by one through the student's own documents route; a file
  // that fails is said and can be uploaded again here or on the student's page. Never a partner, a commission or Apply through. ----
  const STEPS = ['Student details', 'Course', 'Documents', 'Review'];
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  // The start months an intake of Universities holds (intake-window.js, answer 59): January = January to March, April/May = April to
  // August, September = September to December.
  const intakeMonths = (code) => { const m = /^(\d{4})-(\d{2})$/.exec(code || ''); if (!m) return null; const k = Number(m[2]); return { year: Number(m[1]), from: k <= 3 ? 1 : k <= 8 ? 4 : 9, to: k <= 3 ? 3 : k <= 8 ? 8 : 12 }; };
  const inIntake = (start, w) => { const m = /([a-z]+)\s+(\d{4})/i.exec(String(start || '')); if (!m || !w) return false; const mo = MONTHS.indexOf(m[1].toLowerCase()) + 1; return Number(m[2]) === w.year && mo >= w.from && mo <= w.to; };
  const words = (v) => String(v || '').toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (name, q) => { const n = String(name || '').toLowerCase(); return words(q).every((w) => n.includes(w)); };
  const X_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function addStudentWindow(current) {
    if (document.getElementById('agAddWin')) return;
    const types = ((window.CardFields && window.CardFields.DOCUMENT_TYPES) || []).filter((t) => t.tab === 'application');
    const state = { step: 0, reached: 0, checked: '', busy: false, sent: null, intakes: [], intake: '', unis: {}, uni: null, courses: [], files: {} };
    const dlg = document.createElement('dialog');
    dlg.className = 'ag-win';
    dlg.id = 'agAddWin';
    dlg.setAttribute('aria-labelledby', 'agAddTitle');
    dlg.innerHTML = `<div class="ag-win-head"><div><h2 id="agAddTitle">Add student</h2><p>Added as yours, at Inquiry, to ${current ? esc(current) : 'the newest intake'}. NIEC checks the details and takes the student on.</p></div><button type="button" class="ag-x" id="agAddX" aria-label="Close" title="Close (Esc)">${X_ICON}</button></div>
      <ol class="ag-stepper" id="agAddSteps">${STEPS.map((w, i) => `<li><button type="button" data-go="${i}"><span class="ag-step-n">${i + 1}</span><span class="ag-step-w">${w}${i === 1 || i === 2 ? '<small>Optional</small>' : ''}</span></button></li>`).join('')}</ol>
      <div class="ag-win-body">
        <section class="ag-pane" data-pane="0">
          <form id="agAddForm" class="ag-form" novalidate autocomplete="off">
            <label>First name<input class="ag-input" name="first" maxlength="120" required /></label>
            <label>Last name<input class="ag-input" name="last" maxlength="120" required /></label>
            <label>Email<input class="ag-input" name="email" type="email" maxlength="160" /></label>
            <label>Phone<input class="ag-input" name="phone" type="tel" maxlength="40" placeholder="98..." /></label>
            <label class="ag-wide">What the student wants (optional)<textarea class="ag-input" name="note" maxlength="2000" placeholder="For example: a Masters in Business in London, January intake"></textarea></label>
          </form>
          <p class="ag-hint">The first and last name, and an email or a phone number, are needed.</p>
        </section>
        <section class="ag-pane" data-pane="1" hidden>
          <div class="ag-form">
            <label class="ag-wide">Intake<select class="ag-input" id="agAddIntake"><option value="">Loading the intakes...</option></select></label>
            <div class="ag-wide ag-combo"><label for="agAddUni">University</label><input class="ag-input" id="agAddUni" maxlength="160" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="agAddUniList" placeholder="Type to search the universities" /><ul class="ag-combo-list" id="agAddUniList" role="listbox" aria-label="Universities" hidden></ul></div>
            <div class="ag-wide ag-combo"><label for="agAddCourse">Course</label><input class="ag-input" id="agAddCourse" maxlength="240" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="agAddCourseList" placeholder="Choose the university first" disabled /><ul class="ag-combo-list" id="agAddCourseList" role="listbox" aria-label="Courses" hidden></ul></div>
          </div>
          <p class="ag-hint">Choose from the list, or type a university or course that is not listed. NIEC checks it and finds the right way to apply.</p>
        </section>
        <section class="ag-pane" data-pane="2" hidden>
          <p class="ag-hint ag-hint-top">The student's documents for the application. Each file is named "Document Type_Student Name" and made 5 MB or smaller on this computer; it is uploaded when you send the student to NIEC.</p>
          <ul class="ag-list ag-docs" id="agAddDocs"></ul>
          <input type="file" id="agAddFile" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,application/pdf,image/jpeg,image/png" hidden />
        </section>
        <section class="ag-pane" data-pane="3" hidden><div id="agAddReview"></div></section>
        <section class="ag-pane" data-pane="sent" hidden><div id="agAddSent" aria-live="polite"></div></section>
      </div>
      <div class="ag-win-foot"><p class="ag-msg" id="agAddMsg" role="alert"></p><div class="ag-win-btns"><button type="button" class="ag-btn ag-plain" id="agAddBack">Back</button><span class="ag-grow"></span><button type="button" class="ag-btn ag-plain" id="agAddSkip">Skip</button><button type="button" class="ag-btn" id="agAddNext">Next</button></div></div>`;
    document.body.append(dlg);
    const $ = (sel) => dlg.querySelector(sel);
    const f = $('#agAddForm');
    const msg = $('#agAddMsg');
    const say = (m, ok) => { msg.className = ok ? 'ag-msg ok' : 'ag-msg'; msg.textContent = m || ''; };
    const details = () => ({ 'FIRST NAME': f.first.value.trim(), 'LAST NAME': f.last.value.trim(), EMAIL: f.email.value.trim(), 'CONTACT NUMBER': f.phone.value.trim() });
    const fullName = () => [f.first.value.trim(), f.last.value.trim()].filter(Boolean).join(' ').replace(/\s+/g, ' ');
    const uniIn = $('#agAddUni');
    const courseIn = $('#agAddCourse');
    const intakeSel = $('#agAddIntake');
    const intakeTitle = () => { const x = state.intakes.find((i) => i.code === state.intake); return x ? x.title || x.label : ''; };
    const dirty = () => Boolean(fullName() || f.email.value.trim() || f.phone.value.trim() || f.note.value.trim() || uniIn.value.trim() || courseIn.value.trim() || Object.keys(state.files).length);
    const docName = (t, ext) => (window.CardFields ? window.CardFields.documentName(t.name, fullName() || 'Student', ext) : t.name);
    const mb = (n) => (window.DocShrink ? window.DocShrink.mb(n) : '');
    const shownType = (t) => t.name.replace(/ Of /g, ' of ');

    // ---- moving between the steps ----
    function draw() {
      const sent = Boolean(state.sent);
      dlg.classList.toggle('is-sent', sent);
      dlg.querySelectorAll('.ag-pane').forEach((p) => { p.hidden = sent ? p.dataset.pane !== 'sent' : p.dataset.pane !== String(state.step); });
      $('#agAddSteps').hidden = sent;
      dlg.querySelectorAll('#agAddSteps li').forEach((li, i) => {
        li.className = i === state.step ? 'is-on' : i <= state.reached ? 'is-done' : '';
        const b = li.querySelector('button');
        b.disabled = i > state.reached || state.busy;
        if (i === state.step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      });
      $('#agAddBack').hidden = sent || state.step === 0;
      $('#agAddSkip').hidden = sent || !(state.step === 1 || state.step === 2);
      const next = $('#agAddNext');
      next.hidden = sent;
      next.textContent = state.step === 3 ? 'Send to NIEC' : 'Next';
      next.disabled = state.busy;
      $('#agAddBack').disabled = state.busy;
      $('#agAddSkip').disabled = state.busy;
      if (!sent && state.step === 2) drawDocs();
      if (!sent && state.step === 3) drawReview();
    }
    function focusStep() {
      const pane = dlg.querySelector(`.ag-pane[data-pane="${state.step}"]`);
      const first = state.step === 3 ? $('#agAddNext') : pane && pane.querySelector('input:not([type=file]):not([disabled]), select, button');
      if (first) first.focus();
    }
    // The first step asks the server the same checks as before (names, email or phone, the duplicate check that names nobody): nothing
    // is written.
    async function checkDetails() {
      const d = details();
      const key = JSON.stringify(d);
      if (key === state.checked) return true;
      if (!d['FIRST NAME'] || !d['LAST NAME']) { say("Please enter the student's first and last name."); (d['FIRST NAME'] ? f.last : f.first).focus(); return false; }
      if (!d.EMAIL && !d['CONTACT NUMBER']) { say("Please enter the student's email or phone number."); f.email.focus(); return false; }
      try { await api('/api/agent/students', { fields: d, check: true }); } catch (e) { say(e.message); (/email/i.test(e.message) ? f.email : /phone/i.test(e.message) ? f.phone : f.first).focus(); return false; }
      state.checked = key;
      return true;
    }
    async function go(to) {
      if (state.busy || state.sent || to === state.step || to < 0 || to > 3) return;
      say('');
      if (to > state.step) {
        state.busy = true; draw();
        const ok = await checkDetails();
        state.busy = false;
        if (!ok) { draw(); if (state.step !== 0) { state.step = 0; draw(); focusStep(); } return; }
        if (state.step <= 1 && to > 1 && courseIn.value.trim() && !uniIn.value.trim()) { state.step = 1; draw(); say('Choose the university of the course too.'); uniIn.focus(); return; }
      }
      closeLists();
      state.step = to;
      state.reached = Math.max(state.reached, to);
      draw();
      if (to === 1) loadIntakes();
      focusStep();
    }
    $('#agAddSteps').addEventListener('click', (e) => { const b = e.target.closest('button[data-go]'); if (b && !b.disabled) go(Number(b.dataset.go)); });
    $('#agAddBack').addEventListener('click', () => go(state.step - 1));
    $('#agAddNext').addEventListener('click', () => (state.step === 3 ? send() : go(state.step + 1)));
    $('#agAddSkip').addEventListener('click', () => {
      // Skip leaves the step out: what was chosen in it is not sent.
      if (state.step === 1) { uniIn.value = ''; courseIn.value = ''; state.uni = null; state.courses = []; courseIn.disabled = true; courseIn.placeholder = 'Choose the university first'; }
      if (state.step === 2) state.files = {};
      go(state.step + 1);
    });

    // ---- closing: Esc and the cross ask first when something was typed; once the student is sent they open the student ----
    let asking = false;
    async function close() {
      if (state.busy || asking) return;
      if (state.sent) { openStudent(); return; }
      if (dirty() && window.NiecUI) {
        asking = true;
        const ok = await window.NiecUI.confirm('What you typed and the files you chose are not kept. Nothing has been sent to NIEC.', { title: 'Close without sending?', confirmText: 'Close', cancelText: 'Keep working', focusCancel: true });
        asking = false;
        if (!ok) return;
      }
      shutting = true;
      dlg.close();
    }
    let shutting = false;
    // The new student's page; the window is shut first (a page change with a window open stops the browser's page transition).
    function openStudent() {
      shutting = true;
      if (dlg.open) dlg.close();
      location.href = '/agent/student?id=' + encodeURIComponent(state.sent);
    }
    dlg.addEventListener('close', () => {
      // The browser may close a window itself on a repeated Esc (it does not always let the page ask first): it is opened again and
      // asked, so nothing typed is lost; after the student is sent it opens the student.
      if (!shutting) {
        if (state.sent) { openStudent(); return; }
        if (dirty() || state.busy) { dlg.showModal(); if (!state.busy) close(); return; }
      }
      dlg.remove();
      if (location.hash === '#add') history.replaceState(null, '', location.pathname + location.search);
      const b = document.getElementById('agAdd');
      if (b) b.focus();
    });
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); if (!e.cancelable) return; if (openList()) { closeLists(); return; } close(); });
    $('#agAddX').addEventListener('click', close);
    // Enter moves to the next step when the step is right (not in the note, not on a button, not while a list is open).
    dlg.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest('textarea, button, a, .ag-combo-list') || openList() || state.sent || state.step === 3) return;
      e.preventDefault();
      go(state.step + 1);
    });

    // ---- step 2: the intake, then a university and a course from Universities (search as you type; anything may be typed) ----
    let intakesLoaded = false;
    async function loadIntakes() {
      if (intakesLoaded) return;
      intakesLoaded = true;
      try {
        const d = await api('/api/facts/intakes');
        state.intakes = (d.intakes || []).filter((i) => i && i.code);
        state.intake = state.intakes.some((i) => i.code === d.suggested) ? d.suggested : (state.intakes[0] || {}).code || '';
        intakeSel.innerHTML = state.intakes.map((i) => `<option value="${esc(i.code)}">${esc(i.title || i.label)}</option>`).join('') || '<option value="">No intake listed</option>';
        intakeSel.value = state.intake;
        loadUnis();
      } catch (e) { intakesLoaded = false; intakeSel.innerHTML = '<option value="">The intakes did not load</option>'; say(e.message); }
    }
    async function loadUnis() {
      if (!state.intake) return [];
      if (state.unis[state.intake]) return state.unis[state.intake];
      try {
        const list = await api('/api/facts?intake=' + encodeURIComponent(state.intake));
        state.unis[state.intake] = (Array.isArray(list) ? list : []).map((u) => ({ id: u.id, name: u.name, city: u.city || u.profileCity || '', courses: Number(u.courseCount) || 0 }));
      } catch (e) { return []; }
      return state.unis[state.intake];
    }
    intakeSel.addEventListener('change', async () => {
      state.intake = intakeSel.value;
      await loadUnis();
      if (state.uni) loadCourses(state.uni);
    });
    // One list under each box: the arrows move, Enter or a click chooses, Esc closes the list only.
    const lists = { uni: $('#agAddUniList'), course: $('#agAddCourseList') };
    const inputOf = (kind) => (kind === 'uni' ? uniIn : courseIn);
    const openList = () => Object.values(lists).find((l) => !l.hidden) || null;
    function closeLists() { Object.keys(lists).forEach((k) => { lists[k].hidden = true; inputOf(k).setAttribute('aria-expanded', 'false'); inputOf(k).removeAttribute('aria-activedescendant'); }); }
    function showList(kind, items, render, pick) {
      const list = lists[kind];
      const input = inputOf(kind);
      input.removeAttribute('aria-activedescendant');
      if (!items.length || document.activeElement !== input) { list.hidden = true; input.setAttribute('aria-expanded', 'false'); return; }
      list.innerHTML = items.map((x, i) => `<li role="option" id="ag-${kind}-${i}" data-i="${i}" aria-selected="false">${render(x)}</li>`).join('');
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      list.items = items;
      list.pick = pick;
      list.scrollTop = 0;
      list.scrollIntoView({ block: 'nearest' });
    }
    function moveIn(kind, by) {
      const list = lists[kind];
      const opts = [...list.querySelectorAll('li')];
      if (!opts.length) return;
      let i = opts.findIndex((o) => o.getAttribute('aria-selected') === 'true');
      i = i < 0 ? (by > 0 ? 0 : opts.length - 1) : (i + by + opts.length) % opts.length;
      opts.forEach((o, k) => o.setAttribute('aria-selected', k === i ? 'true' : 'false'));
      inputOf(kind).setAttribute('aria-activedescendant', opts[i].id);
      opts[i].scrollIntoView({ block: 'nearest' });
    }
    function comboKeys(kind) {
      return (e) => {
        const list = lists[kind];
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.hidden) (kind === 'uni' ? suggestUnis : suggestCourses)(); else moveIn(kind, e.key === 'ArrowDown' ? 1 : -1); return; }
        if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); e.stopPropagation(); closeLists(); return; }
        if (e.key === 'Enter' && !list.hidden) {
          const on = list.querySelector('li[aria-selected="true"]');
          e.preventDefault(); e.stopPropagation();
          if (on) list.pick(list.items[Number(on.dataset.i)]); else closeLists();
        }
      };
    }
    Object.keys(lists).forEach((kind) => {
      const input = inputOf(kind);
      input.addEventListener('keydown', comboKeys(kind));
      lists[kind].addEventListener('mousedown', (e) => { const li = e.target.closest('li[data-i]'); if (!li) return; e.preventDefault(); lists[kind].pick(lists[kind].items[Number(li.dataset.i)]); });
      input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) { lists[kind].hidden = true; input.setAttribute('aria-expanded', 'false'); } }, 120));
    });
    async function suggestUnis() {
      const all = await loadUnis();
      const q = uniIn.value.trim();
      const hits = all.filter((u) => matches(u.name, q)).sort((a, b) => (b.courses > 0) - (a.courses > 0) || a.name.localeCompare(b.name)).slice(0, 40);
      showList('uni', hits, (u) => `<b>${esc(u.name)}</b><small>${esc([u.city, u.courses ? `${u.courses} course${u.courses === 1 ? '' : 's'} for this intake` : 'No courses listed for this intake yet'].filter(Boolean).join(' · '))}</small>`, (u) => {
        uniIn.value = u.name;
        closeLists();
        loadCourses(u);
        courseIn.focus();
      });
    }
    uniIn.addEventListener('input', () => {
      // A university typed by hand: its courses are not listed, and any course may be typed.
      if (state.uni && uniIn.value.trim() !== state.uni.name) { state.uni = null; state.courses = []; }
      courseIn.disabled = !uniIn.value.trim();
      courseIn.placeholder = courseIn.disabled ? 'Choose the university first' : 'Type the course';
      suggestUnis();
    });
    uniIn.addEventListener('focus', () => { if (uniIn.value.trim()) suggestUnis(); });
    async function loadCourses(u) {
      state.uni = u;
      state.courses = [];
      courseIn.disabled = false;
      courseIn.placeholder = 'Loading the courses...';
      try {
        const d = await api(`/api/facts/${encodeURIComponent(u.id)}/choices`);
        if (state.uni !== u) return;
        const w = intakeMonths(state.intake);
        const all = (d.courses || []).map((c) => ({ name: String(c.name || ''), level: c.level || '', campus: c.campus || '', start: c.start || '' })).filter((c) => c.name);
        const here = all.filter((c) => inIntake(c.start, w));
        state.courses = here.length ? here : all;
        courseIn.placeholder = state.courses.length ? `Type to search ${state.courses.length} course${state.courses.length === 1 ? '' : 's'}` : 'No courses listed: type the course';
        if (document.activeElement === courseIn) suggestCourses();
      } catch (e) { courseIn.placeholder = 'Type the course'; }
    }
    function suggestCourses() {
      const q = courseIn.value.trim();
      const hits = state.courses.filter((c) => matches(`${c.name} ${c.level}`, q)).slice(0, 60);
      showList('course', hits, (c) => `<b>${esc(c.name)}</b><small>${esc([c.level, c.campus, c.start].filter(Boolean).join(' · '))}</small>`, (c) => { courseIn.value = c.name; closeLists(); });
    }
    courseIn.addEventListener('input', suggestCourses);
    courseIn.addEventListener('focus', () => { if (state.courses.length) suggestCourses(); });

    // ---- step 3: the documents chosen, kept on this computer until the student is sent ----
    const fileIn = $('#agAddFile');
    let fileKey = '';
    function drawDocs() {
      $('#agAddDocs').innerHTML = types.map((t) => {
        const c = state.files[t.key];
        return `<li class="ag-doc${c ? ' is-up' : ''}"><div class="ag-what"><b>${esc(shownType(t))}</b><small>${c ? `${esc(docName(t, c.ext))} · ${esc(mb(c.blob.size))}` : 'No file chosen'}</small></div><div class="ag-doc-acts">${c ? `<button type="button" class="ag-link" data-drop="${esc(t.key)}" aria-label="Remove ${esc(shownType(t))}">Remove</button>` : ''}<button type="button" class="ag-btn ag-plain ag-small" data-pick="${esc(t.key)}" aria-label="${c ? 'Change' : 'Choose'} ${esc(shownType(t))}">${c ? 'Change' : 'Choose file'}</button></div></li>`;
      }).join('');
    }
    $('#agAddDocs').addEventListener('click', (e) => {
      if (state.busy) return;
      const pick = e.target.closest('[data-pick]');
      const drop = e.target.closest('[data-drop]');
      if (pick) { fileKey = pick.dataset.pick; fileIn.value = ''; fileIn.click(); }
      if (drop) { delete state.files[drop.dataset.drop]; drawDocs(); const b = $(`[data-pick="${drop.dataset.drop}"]`); if (b) b.focus(); }
    });
    fileIn.addEventListener('change', async () => {
      const file = fileIn.files && fileIn.files[0];
      if (!file || !fileKey) return;
      const key = fileKey;
      if (!window.DocShrink) { say('The page did not load fully: refresh it and choose the file again.'); return; }
      say(file.size > window.DocShrink.MAX ? `${mb(file.size)}: making it 5 MB or smaller...` : '', true);
      state.busy = true; draw();
      const ready = await window.DocShrink.prepare(file, {});
      state.busy = false; draw();
      if (!ready.ok) { say(ready.error); return; }
      say('');
      state.files[key] = { blob: ready.blob, ext: ready.ext };
      drawDocs();
      const b = $(`[data-pick="${key}"]`);
      if (b) b.focus();
    });

    // ---- step 4: everything shown before it is sent (answer 8) ----
    function drawReview() {
      const d = details();
      const edit = (i, what) => `<button type="button" class="ag-link" data-go="${i}" aria-label="Edit ${what}">Edit</button>`;
      const chosen = types.filter((t) => state.files[t.key]);
      const uni = uniIn.value.trim();
      const course = courseIn.value.trim();
      $('#agAddReview').innerHTML = '<p class="ag-hint ag-hint-top">Check everything. Nothing is saved until you press Send to NIEC.</p>'
        + `<div class="ag-rv"><div class="ag-rv-head"><h3>Student details</h3>${edit(0, 'the student details')}</div><dl class="ag-kv"><dt>Name</dt><dd>${esc(fullName())}</dd><dt>Email</dt><dd>${esc(d.EMAIL) || '<span class="ag-no">Not given</span>'}</dd><dt>Phone</dt><dd>${esc(d['CONTACT NUMBER']) || '<span class="ag-no">Not given</span>'}</dd>${f.note.value.trim() ? `<dt>What the student wants</dt><dd>${esc(f.note.value.trim())}</dd>` : ''}</dl></div>`
        + `<div class="ag-rv"><div class="ag-rv-head"><h3>Course</h3>${edit(1, 'the course')}</div>${uni ? `<dl class="ag-kv"><dt>Intake</dt><dd>${esc(intakeTitle()) || '<span class="ag-no">Not chosen</span>'}</dd><dt>University</dt><dd>${esc(uni)}</dd><dt>Course</dt><dd>${esc(course) || '<span class="ag-no">Not chosen</span>'}</dd></dl>` : '<p class="ag-empty">No course chosen. NIEC can choose it with the student.</p>'}</div>`
        + `<div class="ag-rv"><div class="ag-rv-head"><h3>Documents</h3>${edit(2, 'the documents')}</div>${chosen.length ? `<ul class="ag-rv-files">${chosen.map((t) => `<li><span>${esc(docName(t, state.files[t.key].ext))}</span><small>${esc(mb(state.files[t.key].blob.size))}</small></li>`).join('')}</ul>` : '<p class="ag-empty">No documents chosen. You can upload them on the student\'s page later.</p>'}</div>`;
      $('#agAddReview').querySelectorAll('button[data-go]').forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.go))));
    }

    // ---- Send to NIEC: the student first, then each document, one by one ----
    async function send() {
      if (state.busy) return;
      say('');
      state.busy = true; draw();
      const uni = uniIn.value.trim();
      const fields = { ...details(), ...(uni ? { 'UNIVERSITY NAME': uni, 'COURSE NAME': courseIn.value.trim() } : {}) };
      let out;
      try {
        const res = await fetch('/api/agent/students', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields, note: f.note.value, ...(uni && intakeTitle() ? { intake: intakeTitle() } : {}) }) });
        out = await res.json().catch(() => ({}));
        if (!res.ok) {
          state.busy = false;
          // A detail the server refused: back to the step it belongs to, with its words.
          if (res.status === 400 || res.status === 409) { state.checked = ''; state.step = /university|course/i.test(out.error || '') ? 1 : 0; draw(); say(out.error || 'Please check the details.'); focusStep(); return; }
          draw(); say(out.error || 'The student was not saved. Please try again.'); return;
        }
      } catch (e) { state.busy = false; draw(); say('The student was not saved: the connection failed. Please try again.'); return; }
      state.sent = out.id;
      const queue = types.filter((t) => state.files[t.key]).map((t) => ({ t, file: state.files[t.key], status: 'wait', error: '' }));
      if (!queue.length) { toast('Student added. NIEC will check the details and take the student on.'); openStudent(); return; }
      await upload(queue);
    }
    function drawSent(queue, doing) {
      const done = queue.filter((q) => q.status === 'ok').length;
      const failed = queue.filter((q) => q.status === 'fail').length;
      const label = { wait: 'Waiting', up: 'Uploading...', ok: 'Uploaded', fail: 'Not uploaded' };
      const tone = { wait: '', up: 'warn', ok: 'ok', fail: 'off' };
      const words2 = doing ? `Uploading the documents: ${done} of ${queue.length} done.`
        : failed ? `${done} of ${queue.length} documents uploaded. ${failed === 1 ? 'One was' : `${failed} were`} not uploaded: press Try again, or upload ${failed === 1 ? 'it' : 'them'} on the student's page.` : 'Every document is uploaded.';
      $('#agAddSent').innerHTML = `<div class="ag-sent-top"><span class="ag-pill ok">Student added</span><p>${esc(fullName())} is sent to NIEC. ${esc(words2)}</p></div>`
        + `<div class="ag-progress" role="progressbar" aria-label="Documents uploaded" aria-valuemin="0" aria-valuemax="${queue.length}" aria-valuenow="${done}"><span style="width:${Math.round((done / queue.length) * 100)}%"></span></div>`
        + `<ul class="ag-list ag-up">${queue.map((q) => `<li><div class="ag-what"><b>${esc(shownType(q.t))}</b>${q.error ? `<small class="ag-doc-miss">${esc(q.error)}</small>` : `<small>${esc(docName(q.t, q.file.ext))}</small>`}</div><span class="ag-pill ${tone[q.status]}">${label[q.status]}</span></li>`).join('')}</ul>`
        + (doing ? '' : `<div class="ag-actions">${failed ? '<button type="button" class="ag-btn ag-plain" id="agAddRetry">Try again</button>' : ''}<a class="ag-btn" id="agAddOpen" href="/agent/student?id=${encodeURIComponent(state.sent)}">Open the student's page</a></div>`);
      const retry = $('#agAddRetry');
      if (retry) retry.addEventListener('click', () => upload(queue));
      const go2 = $('#agAddOpen');
      if (go2) go2.addEventListener('click', (e) => { if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); openStudent(); });
    }
    async function upload(queue) {
      state.busy = true; draw();
      for (const q of queue) {
        if (q.status === 'ok') continue;
        q.status = 'up'; q.error = '';
        drawSent(queue, true);
        try {
          const res = await fetch(`/api/agent/students/${encodeURIComponent(state.sent)}/documents/${encodeURIComponent(q.t.key)}?ext=${encodeURIComponent(q.file.ext)}&slot=1`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: q.file.blob });
          const o = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(o.error || 'The file was not saved.');
          q.status = 'ok';
        } catch (e) { q.status = 'fail'; q.error = e instanceof TypeError ? 'The connection failed.' : e.message; }
      }
      state.busy = false;
      draw();
      if (!queue.some((q) => q.status === 'fail')) { toast('Student added with the documents. NIEC will check the details and take the student on.'); openStudent(); return; }
      drawSent(queue, false);
      const r = $('#agAddRetry');
      if (r) r.focus();
    }

    draw();
    dlg.showModal();
    f.first.focus();
  }

  // ---- One student ----
  async function student() {
    const id = new URLSearchParams(location.search).get('id') || '';
    const d = await api('/api/agent/students/' + encodeURIComponent(id));
    drawStudent(d.student);
  }
  function drawStudent(s) {
    // Answer 80.5: each application on its own line; the payment, CAS and visa on the one the student goes with (saved events only).
    const notYet = '<span class="ag-no">Not yet</span>';
    const offerCell = (a) => (a.refused ? `<span class="ag-pill off">Refused ${esc(day(a.refused))}</span>` : a.withdrawn ? '<span class="ag-pill">Withdrawn</span>' : a.offer ? `<span class="ag-pill ok">${esc(a.offerType || 'Offer')}</span><span class="ag-dim">${esc(day(a.offer))}</span>` : a.applied ? '<span class="ag-pill warn">Waiting</span>' : notYet);
    const goes = (a, on, words) => (!a.chosen ? '<span class="ag-dim" title="Saved on the application the student goes with">-</span>' : on ? `<span class="ag-tick">${words}</span>` : notYet);
    const apps = s.applications.length ? `<div class="ag-frame"><table class="ag-table ag-apps"><thead><tr><th>University</th><th>Course</th><th>Intake</th><th>Applied</th><th>Offer</th><th>Payment made</th><th>CAS</th><th>Visa</th></tr></thead><tbody>${s.applications.map((a) => `<tr${a.chosen ? ' class="is-chosen"' : ''}><td>${esc(a.university)}${a.chosen && s.applications.length > 1 ? '<span class="ag-dim">The student goes with this one</span>' : ''}</td><td>${esc(a.course)}</td><td>${esc(a.intake)}</td><td>${esc(day(a.applied)) || notYet}</td><td>${offerCell(a)}</td><td>${goes(a, a.paid, 'Yes')}</td><td>${goes(a, a.cas, 'Issued')}</td><td>${a.chosen && a.visaRefused ? '<span class="ag-pill off">Refused</span>' : goes(a, a.visa, 'Received')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="ag-empty">No application yet.</p>';
    const needs = `<section class="ag-card ag-needs-card" id="agNeeds"><h2>What NIEC needs from you</h2>${(s.needs || []).length ? `<ul class="ag-needs">${s.needs.map((n) => needItem(n, false)).join('')}</ul>` : '<p class="ag-empty">Nothing NIEC needs from you on this student.</p>'}</section>`;
    const docs = documentsPart(s);
    const mocks = s.mocks.length ? `<ul class="ag-list">${s.mocks.map((m) => `<li><div class="ag-what"><b>Mock${m.mock ? ` ${m.mock}` : ''}</b><small>${esc(day(m.day))} at ${esc(m.time)}</small></div><span class="ag-pill ${m.status === 'Held' ? 'ok' : m.status === 'Missed' ? 'off' : ''}">${esc(m.status)}</span></li>`).join('')}</ul>` : '<p class="ag-empty">No mock interview booked. Book one on <a href="/agent/booking">Booking</a>.</p>';
    const notes = s.notes.length ? `<ul class="ag-list">${s.notes.map((n) => `<li><div class="ag-what">${esc(n.text)}<small>${esc(n.by)}, ${esc(when(n.at))}</small></div></li>`).join('')}</ul>` : '<p class="ag-empty">No notes from your team yet.</p>';
    const reqs = s.requests.length ? `<ul class="ag-list">${s.requests.map((r) => `<li><div class="ag-what">${esc(r.text)}<small>${esc(r.by)}, ${esc(when(r.at))}${r.done ? ` · done ${esc(when(r.doneAt))}` : ''}</small></div>${r.done ? '<span class="ag-pill ok">Done</span>' : '<span class="ag-pill warn">Waiting</span>'}</li>`).join('')}</ul>` : '<p class="ag-empty">No requests yet.</p>';
    const st = s.steps;
    view().innerHTML = '<a class="ag-back" href="/agent/students">&larr; All Students</a>'
      + head(s.name, `${s.intake} · ${s.stage}`, '<button type="button" class="ag-btn" id="agReq">Request</button>')
      + ((s.needs || []).length ? needs : '')
      + '<div class="ag-grid2">'
      + `<section class="ag-card"><h2>The student</h2><dl class="ag-kv"><dt>Stage</dt><dd><span class="ag-pill">${esc(s.stage)}</span></dd><dt>Intake</dt><dd>${esc(s.intake)}</dd><dt>Email</dt><dd>${esc(s.email) || '<span class="ag-no">Not given</span>'}</dd><dt>Phone</dt><dd>${esc(s.phone) || '<span class="ag-no">Not given</span>'}</dd><dt>University</dt><dd>${esc(s.university) || '<span class="ag-no">Not chosen yet</span>'}</dd><dt>Course</dt><dd>${esc(s.course) || '<span class="ag-no">Not chosen yet</span>'}</dd></dl>
        <div class="ag-steps" aria-label="Where the student has got to">${[['Applied', st.applied], ['Offer', st.offer], ['Payment made', st.paid], ['CAS issued', st.cas], ['Visa received', st.visa]].map(([w, on]) => `<span class="ag-pill ${on ? 'ok' : ''}">${on ? '&#10003; ' : ''}${w}</span>`).join('')}</div></section>`
      + `<section class="ag-card" id="agReqBox" hidden><h2>Request</h2><p class="ag-sub">Ask NIEC something about ${esc(s.name)}. NIEC gets it as a task; you see here when it is done.</p><textarea class="ag-input" id="agReqText" maxlength="2000" placeholder="For example: please send the offer letter, or the student wants to change the course."></textarea><p class="ag-msg" id="agReqMsg"></p><div class="ag-actions"><button type="button" class="ag-btn ag-plain" id="agReqCancel">Cancel</button><button type="button" class="ag-btn" id="agReqSend">Send the request</button></div></section>`
      + `<section class="ag-card"><h2>Your requests</h2>${reqs}</section>`
      + '</div>'
      + `<section class="ag-card"><h2>Applications</h2><p class="ag-sub">Where NIEC applied for the student, and the answers. Payment, CAS and visa show on the application the student goes with.</p>${apps}</section>`
      + docs
      + '<div class="ag-grid2">'
      + `<section class="ag-card"><h2>Mock interviews</h2>${mocks}</section>`
      + `<section class="ag-card"><h2>Your notes</h2><p class="ag-sub">Notes your team writes here; NIEC sees them on the student's card.</p>${notes}<textarea class="ag-input" id="agNote" maxlength="2000" placeholder="Write a note" style="margin-top:10px"></textarea><p class="ag-msg" id="agNoteMsg"></p><div class="ag-actions"><button type="button" class="ag-btn ag-plain" id="agNoteSave">Add note</button></div></section>`
      + '</div>';
    if (document.getElementById('agNeeds')) wireNeeds(document.getElementById('agNeeds'), (st2) => { news = null; drawStudent(st2); wireBell(); });
    wireDocuments(s);
    // "Upload documents" on a Documents task (Today or this page) opens here at the documents.
    if (location.hash === '#agDocs' && document.getElementById('agDocs')) { document.getElementById('agDocs').scrollIntoView({ block: 'start' }); history.replaceState(null, '', location.pathname + location.search); }
    const box = document.getElementById('agReqBox');
    document.getElementById('agReq').addEventListener('click', () => { box.hidden = false; document.getElementById('agReqText').focus(); });
    const shutReq = () => { box.hidden = true; document.getElementById('agReq').focus(); };
    document.getElementById('agReqCancel').addEventListener('click', shutReq);
    document.getElementById('agReqText').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shutReq(); } });
    const send = (part, input, msg) => async () => {
      const m = document.getElementById(msg);
      m.textContent = '';
      try {
        const out = await api(`/api/agent/students/${encodeURIComponent(s.id)}/${part}`, { text: document.getElementById(input).value });
        toast(part === 'request' ? 'Request sent to NIEC.' : 'Note added.');
        drawStudent(out.student);
        wireBell();
      } catch (e) { m.textContent = e.message; }
    };
    document.getElementById('agReqSend').addEventListener('click', send('request', 'agReqText', 'agReqMsg'));
    document.getElementById('agNoteSave').addEventListener('click', send('notes', 'agNote', 'agNoteMsg'));
  }

  // ---- the student's documents (answer 80.4): the card's document types of the Application tab, each file named
  // "Document Type_Student Name", made 5 MB or smaller on this computer (doc-shrink.js); a new upload replaces the old one; View,
  // Download and Upload, no Remove. NIEC's teams see the same files on the student's card. ----
  const docUrl = (s, key, slot) => `/api/agent/students/${encodeURIComponent(s.id)}/documents/${encodeURIComponent(key)}${(slot || 1) > 1 ? `?slot=${slot}` : ''}`;
  function documentsPart(s) {
    const types = s.docTypes || [];
    if (!types.length) return '';
    const have = types.filter((t) => (s.documents || []).some((d) => d.key === t.key)).length;
    const line = (t) => {
      const files = (s.documents || []).filter((d) => d.key === t.key).sort((a, b) => (a.slot || 1) - (b.slot || 1));
      const shown = t.name.replace(/ Of /g, ' of ');
      const links = (f) => { const u = docUrl(s, t.key, f.slot); const join = (f.slot || 1) > 1 ? '&' : '?'; return `${['.pdf', '.jpg', '.png'].includes(f.ext) ? `<a class="ag-link" href="${u}${join}open=1" target="_blank" rel="noopener">View</a>` : ''}<a class="ag-link" href="${u}" download="${esc(f.name)}">Download</a>`; };
      const meta = files.length === 1 ? `<small>Added ${esc(when(files[0].uploadedAt))}</small>`
        : files.length > 1 ? files.map((f) => `<small class="ag-doc-file">File ${f.slot || 1} · Added ${esc(when(f.uploadedAt))} ${links(f)}</small>`).join('')
        : `<small class="${t.required ? 'ag-doc-miss' : ''}">${t.required ? 'Missing' : 'Optional'}</small>`;
      return `<li class="ag-doc${files.length ? ' is-up' : ''}"><div class="ag-what"><b>${esc(files.length > 1 ? `${shown} (${files.length} files)` : shown)}</b>${meta}</div><div class="ag-doc-acts">${files.length === 1 ? links(files[0]) : ''}<button type="button" class="ag-link" data-doc="${esc(t.key)}">${files.length ? 'Replace' : 'Upload'}</button></div></li>`;
    };
    return `<section class="ag-card ag-docs" id="agDocs"><h2>Documents</h2><p class="ag-sub">${have} of ${types.length} added. Upload the student's documents here; NIEC sees them on the student's card. A new upload replaces the file it is put in place of.</p><ul class="ag-list">${types.map(line).join('')}</ul><input type="file" id="agDocFile" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,application/pdf,image/jpeg,image/png" hidden /><p class="ag-msg" id="agDocMsg" aria-live="polite"></p></section>`;
  }
  function wireDocuments(s) {
    const part = document.getElementById('agDocs');
    if (!part) return;
    const input = document.getElementById('agDocFile');
    const msg = document.getElementById('agDocMsg');
    let key = '';
    part.querySelectorAll('button[data-doc]').forEach((b) => b.addEventListener('click', () => { key = b.dataset.doc; input.value = ''; input.click(); }));
    input.addEventListener('change', async () => {
      const f = input.files && input.files[0];
      if (!f || !key) return;
      msg.className = 'ag-msg ok';
      const t = (s.docTypes || []).find((x) => x.key === key);
      if (!window.DocShrink) { msg.className = 'ag-msg'; msg.textContent = 'The page did not load fully: refresh it and choose the file again.'; return; }
      msg.textContent = f.size > window.DocShrink.MAX ? `${window.DocShrink.mb(f.size)}: making it 5 MB or smaller...` : '';
      const ready = await window.DocShrink.prepare(f, {});
      if (!ready.ok) { msg.className = 'ag-msg'; msg.textContent = ready.error; return; }
      // Which file: with files of this type kept, add the next one or put it in place of one (asked first, as on the card).
      const kept = (s.documents || []).filter((d) => d.key === key).sort((a, b) => (a.slot || 1) - (b.slot || 1));
      let slot = 1;
      const name = window.CardFields ? window.CardFields.documentName(t.name, s.name, ready.ext) : f.name;
      if (kept.length && window.NiecUI) {
        const max = (window.CardFields && window.CardFields.MAX_DOCUMENT_FILES) || 3;
        const choices = [...(kept.length < max ? [{ value: kept.length + 1, label: `Add as file ${kept.length + 1}` }] : []), ...kept.map((k) => ({ value: k.slot || 1, label: `Replace file ${k.slot || 1}` }))];
        slot = await window.NiecUI.choose({ title: `Upload ${t.name.replace(/ Of /g, ' of ')}`, message: `${name}, ${window.DocShrink.mb(ready.after)}. ${kept.length} kept already: add this one, or put it in place of one?`, choices, focus: choices[0].value });
        if (slot == null) { msg.textContent = ''; return; }
      }
      msg.className = 'ag-msg ok';
      msg.textContent = 'Uploading...';
      try {
        const res = await fetch(`${docUrl(s, key)}?ext=${encodeURIComponent(ready.ext)}&slot=${slot}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: ready.blob });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(out.error || 'The file was not saved. Please try again.');
        toast(out.replaced ? `${t.name} replaced.` : `${t.name} uploaded. NIEC sees it on the student's card.`);
        const again = await api('/api/agent/students/' + encodeURIComponent(s.id));
        drawStudent(again.student);
        wireBell();
        const back = document.getElementById('agDocs');
        if (back) back.scrollIntoView({ block: 'nearest' });
      } catch (e) { msg.className = 'ag-msg'; msg.textContent = e.message; }
    });
  }

  // ---- Booking ----
  async function booking() {
    const d = await api('/api/agent/booking');
    if (!d.links.length) { view().innerHTML = head('Booking', 'Book a mock interview for one of your students.') + '<div class="ag-card"><p class="ag-empty">No booking link is open at the moment. Please ask NIEC.</p></div>'; return; }
    view().innerHTML = head('Booking', "Book a mock interview with NIEC's Mock Team for one of your students: choose the student, then open the booking page with the student's details filled in.")
      + `<section class="ag-card"><div class="ag-form"><label>Student<select class="ag-input" id="agBStu"><option value="">Choose the student...</option>${d.students.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.stage)}, ${esc(s.intake)})</option>`).join('')}</select></label>
        <label>With<select class="ag-input" id="agBLink">${d.links.map((l) => `<option value="${esc(l.slug)}">${esc(l.with)}</option>`).join('')}</select></label></div>
        <div id="agBWho" class="ag-card" style="margin:14px 0 0" hidden></div>
        <p class="ag-msg" id="agBMsg"></p>
        <div class="ag-actions"><a class="ag-btn" id="agBGo" href="#" target="_blank" rel="noopener" aria-disabled="true">Open the booking page</a></div></section>`
      + '<p class="ag-dim">The booking page opens in a new tab with the name, email and phone filled in: check them, choose a day and time and press Book. The student gets the email with the Teams link.</p>';
    const stu = document.getElementById('agBStu');
    const link = document.getElementById('agBLink');
    const go = document.getElementById('agBGo');
    const who = document.getElementById('agBWho');
    const draw = () => {
      const s = d.students.find((x) => x.id === stu.value);
      if (!s) { who.hidden = true; go.setAttribute('aria-disabled', 'true'); go.href = '#'; return; }
      const hash = new URLSearchParams({ name: s.name, email: s.email, phone: s.phone }).toString();
      go.href = `/book/${encodeURIComponent(link.value)}#${hash}`;
      go.removeAttribute('aria-disabled');
      who.hidden = false;
      who.innerHTML = `<h2>${esc(s.name)}</h2><dl class="ag-kv"><dt>Email</dt><dd>${esc(s.email) || '<span class="ag-no">Not given: the booking page needs one</span>'}</dd><dt>Phone</dt><dd>${esc(s.phone) || '<span class="ag-no">Not given</span>'}</dd></dl>`;
    };
    stu.addEventListener('change', draw);
    link.addEventListener('change', draw);
    go.addEventListener('click', (e) => { if (!stu.value) { e.preventDefault(); document.getElementById('agBMsg').textContent = 'Choose the student first.'; } });
  }

  // ---- Commission (the owner only) ----
  async function commission() {
    const d = await api('/api/agent/commission');
    const files = d.agreements.length ? `<ul class="ag-list">${d.agreements.map((f) => `<li><div class="ag-what"><b>${esc(f.name)}</b><small>${f.validFrom ? `Valid from ${esc(day(f.validFrom))} · ` : ''}uploaded ${esc(when(f.uploadedAt))}</small></div><a class="ag-btn ag-plain ag-small" href="/api/agent/agreements/${esc(f.id)}">Download</a></li>`).join('')}</ul>` : '<p class="ag-empty">No agreement uploaded yet.</p>';
    // Answer 76.8: the agent sees only its own rates, never its commission share.
    if (!d.set) { view().innerHTML = head('Commission', 'What you earn on each university.') + '<div class="ag-card"><p class="ag-empty">Your commission share is not set yet; NIEC will set it.</p></div>' + `<section class="ag-card"><h2>Your agreement</h2>${files}</section>`; return; }
    const intakes = d.intakes.map((it) => `<section class="ag-card"><h2>${esc(it.intake)}</h2><p class="ag-sub">${it.universities.length} universit${it.universities.length === 1 ? 'y' : 'ies'}</p>${it.universities.map((u) => `<div class="ag-uni"><b>${esc(u.university)}</b><ul>${u.rates.map((r) => `<li><span>${esc(r.level)}</span><b>${esc(r.rate)}</b></li>`).join('')}</ul></div>`).join('')}</section>`).join('');
    view().innerHTML = head('Commission', 'What you earn on each student who gets the visa, by university, for the intakes now open.')
      + '<div class="ag-card"><p class="ag-dim">These are your rates for each university, by intake.</p></div>'
      + (intakes || '<div class="ag-card"><p class="ag-empty">No commission is listed for the intakes now open yet.</p></div>')
      + `<section class="ag-card"><h2>Your agreement</h2>${files}</section>`;
  }

  // ---- My team (the owner only) ----
  async function team() {
    const d = await api('/api/agent/team');
    const draw = (list, temp) => {
      document.getElementById('agTeam').innerHTML = list.map((p) => `<tr><td><b>${esc(p.name)}</b><span class="ag-dim">${esc(p.username)}${p.email ? ` · ${esc(p.email)}` : ''}</span></td><td>${p.owner ? '<span class="ag-pill ok">Owner</span>' : 'Team member'}</td><td>${p.disabled ? '<span class="ag-pill off">Turned off</span>' : p.notSetUp ? '<span class="ag-pill warn">Not set up yet</span>' : '<span class="ag-pill ok">Active</span>'}</td><td>${esc(when(p.lastLoginAt)) || '<span class="ag-no">Never</span>'}</td><td>${p.owner ? '' : `<button type="button" class="ag-btn ag-plain ag-small" data-act="${p.disabled ? 'enable' : 'disable'}" data-id="${esc(p.id)}">${p.disabled ? 'Turn on' : 'Turn off'}</button> <button type="button" class="ag-btn ag-plain ag-small" data-act="reset-password" data-id="${esc(p.id)}">New temporary password</button>`}</td></tr>`).join('');
      document.getElementById('agTemp').innerHTML = temp ? `<div class="ag-card"><p>Temporary password for <b>${esc(temp.who)}</b>: <code>${esc(temp.password)}</code></p><p class="ag-dim">Give it in person. It works once, for 72 hours, and is not shown again.</p></div>` : '';
      document.querySelectorAll('#agTeam button[data-act]').forEach((b) => b.addEventListener('click', async () => {
        const p = list.find((x) => x.id === b.dataset.id);
        if (b.dataset.act === 'disable' && window.NiecUI && !(await window.NiecUI.confirm(`Turn off ${p.name}'s login? They are logged out at once.`, { title: 'Turn off this login?', danger: true, confirmText: 'Turn off' }))) return;
        try {
          const out = await api('/api/agent/team/' + b.dataset.id, { action: b.dataset.act });
          draw(out.team, out.temporaryPassword ? { who: p.name, password: out.temporaryPassword } : null);
          toast(b.dataset.act === 'reset-password' ? (out.temporaryPassword ? 'New temporary password made.' : 'New login details emailed.') : 'Saved.');
        } catch (e) { toast(e.message, 'error'); }
      }));
    };
    view().innerHTML = head('My team', `The people of ${d.agent} who log in. Team members see your students, add students and make requests; the commission and the agreement are yours only.`, '<button type="button" class="ag-btn" id="agTAdd">Add a team member</button>')
      + `<section class="ag-card" id="agTBox" hidden><h2>Add a team member</h2><div class="ag-form"><label>Name<input class="ag-input" id="agTName" maxlength="60" /></label><label>Username<input class="ag-input" id="agTUser" maxlength="60" autocapitalize="none" spellcheck="false" /></label><label class="ag-wide">Email (the login details are sent here)<input class="ag-input" id="agTEmail" type="email" maxlength="160" /></label></div><p class="ag-msg" id="agTMsg"></p><div class="ag-actions"><button type="button" class="ag-btn ag-plain" id="agTCancel">Cancel</button><button type="button" class="ag-btn" id="agTSave">Add</button></div></section>`
      + '<div id="agTemp"></div>'
      + '<div class="ag-frame"><table class="ag-table"><thead><tr><th>Person</th><th>Role</th><th>Login</th><th>Last login</th><th></th></tr></thead><tbody id="agTeam"></tbody></table></div>'
      + '<section class="ag-card agp-company" id="agCompany" hidden></section>';
    draw(d.team, null);
    company();
    const box = document.getElementById('agTBox');
    document.getElementById('agTAdd').addEventListener('click', () => { box.hidden = false; document.getElementById('agTName').focus(); });
    document.getElementById('agTCancel').addEventListener('click', () => { box.hidden = true; });
    document.getElementById('agTSave').addEventListener('click', async () => {
      const m = document.getElementById('agTMsg');
      m.textContent = '';
      const name = document.getElementById('agTName').value;
      try {
        const out = await api('/api/agent/team', { name, username: document.getElementById('agTUser').value, email: document.getElementById('agTEmail').value });
        box.hidden = true;
        draw(out.team, out.temporaryPassword ? { who: name, password: out.temporaryPassword } : null);
        toast(out.temporaryPassword ? 'Added. Give them the temporary password.' : 'Added. The login details were emailed.');
      } catch (e) { m.textContent = e.message; }
    });
  }

  // Answer 83: "Your company" below the team (the owner only, read only): the bank details NIEC pays the commission to, the account
  // number hidden but for its last 4 characters, and the logo and business registration certificate sent with the registration.
  async function company() {
    const host = document.getElementById('agCompany');
    const P = window.AgentPapers;
    if (!host || !P) return;
    let c;
    try { c = await api('/api/agent/company'); } catch (e) { return; }
    host.replaceChildren(P.el('h2', '', 'Your company'), P.el('p', 'ag-sub', `${c.agent}: the details NIEC keeps for your agency. To change any of them, ask your contact at NIEC.`));
    const part = (title, node) => { const s = P.el('div', 'agp-part'); s.append(P.el('h3', 'agp-h', title), node); host.append(s); };
    part('Bank details', P.bank(c.bank, { open: false }));
    const docs = P.el('div', 'agp-docs');
    docs.append(P.doc('Company logo', c.logo, '/api/agent/company/logo', { logo: true }), P.doc('Business registration certificate', c.certificate, '/api/agent/company/certificate'));
    part('Documents', docs);
    host.hidden = false;
  }

  const PAGES = { today, dashboard, sheet: PATH === '/agent/student' ? student : students, bookings: booking, commission, team };
  const TITLES = { today: 'Today', dashboard: 'Dashboard', sheet: 'All Students', bookings: 'Booking', commission: 'Commission', team: 'My team' };
  document.title = `${TITLES[PAGE]} · Student Recruit 360`;
  // Answer 81: the Commission download and Your earnings (agent-sic-page.js) join the page once it is drawn.
  // Commission and My team are the owner's (answers 76.3 and 81): a team member is told so on the page, without asking the server for
  // what it would refuse.
  const OWNER_ONLY = { commission: 'Commission and the agreement are for your agency\'s owner (the person who registered it with NIEC). Ask your owner for them.', team: 'My team is for your agency\'s owner (the person who registered it with NIEC): the owner adds and turns off the logins.' };
  const start = () => api('/api/agent/me').then((info) => { me = info; if (OWNER_ONLY[PAGE] && !me.owner) { failPage(OWNER_ONLY[PAGE]); return null; } return (PAGES[PAGE] || today)(); }).then(() => { if (window.AgentSic) window.AgentSic.after(PAGE, me); return wireBell(); }).catch(fail);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
