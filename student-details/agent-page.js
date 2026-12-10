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
  const fail = (e) => { view().innerHTML = `<div class="ag-card"><p class="ag-msg">${esc(e.message)}</p></div>`; };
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
      <div class="ag-need-acts">${n.done ? '<span class="ag-pill ok">Done</span>' : '<button type="button" class="ag-btn ag-plain ag-small" data-act="reply">Reply</button><button type="button" class="ag-btn ag-small" data-act="done">Mark as done</button>'}</div>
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
      + `<section class="ag-card"><h2>Visas in the last 60 days</h2>${t.visas.length ? `<ul class="ag-list">${t.visas.map((x) => stu(x, 'Visa issued')).join('')}</ul>` : '<p class="ag-empty">No new visas.</p>'}</section>`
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
  async function students() {
    const d = await api('/api/agent/students');
    let intake = 'all';
    let stage = 'all';
    let uni = 'all';
    let q = '';
    // Answer 80.5: the stage and university filters beside the search and the intake, and Export of what is shown.
    const stages = [...new Set(d.students.map((s) => s.stage).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const unis = [...new Set(d.students.flatMap((s) => s.universities || []))].sort((a, b) => a.localeCompare(b));
    const shownNow = () => d.students.filter((s) => (intake === 'all' || s.intake === intake) && (stage === 'all' || s.stage === stage) && (uni === 'all' || (s.universities || []).includes(uni))
      && (!q || [s.name, s.email, s.phone, s.university, s.course].join(' ').toLowerCase().includes(q)));
    const draw = () => {
      const list = shownNow();
      document.getElementById('agRows').innerHTML = list.map((s) => `<tr class="ag-click" data-id="${esc(s.id)}"><td><a href="/agent/student?id=${encodeURIComponent(s.id)}">${esc(s.name)}</a><span class="ag-dim">${esc(s.email || s.phone)}</span></td><td>${esc(s.intake)}</td><td><span class="ag-pill">${esc(s.stage)}</span></td><td>${esc(s.university)}<span class="ag-dim">${esc(s.course)}</span></td><td>${tick(s.steps.applied)}</td><td>${tick(s.steps.offer)}</td><td>${tick(s.steps.paid)}</td><td>${tick(s.steps.cas)}</td><td>${tick(s.steps.visa)}</td></tr>`).join('')
        || '<tr><td colspan="9" class="ag-dim">No student here yet. Press Add student.</td></tr>';
      document.getElementById('agCount').textContent = `${list.length} student${list.length === 1 ? '' : 's'}`;
      document.querySelectorAll('#agRows tr.ag-click').forEach((tr) => tr.addEventListener('click', (e) => { if (e.target.closest('a')) return; location.href = '/agent/student?id=' + encodeURIComponent(tr.dataset.id); }));
    };
    view().innerHTML = head('All Students', 'Your students only. NIEC moves each one from stage to stage; you see where they are.', '<button type="button" class="ag-btn" id="agAdd">Add student</button>')
      + `<section class="ag-card" id="agAddBox" hidden><h2>Add student</h2><p class="ag-sub">The student is added as yours, at Inquiry, on the newest intake. NIEC checks the details and takes the student on.</p>
        <form id="agAddForm" class="ag-form" novalidate>
          <label>First name<input class="ag-input" name="first" maxlength="120" required /></label>
          <label>Last name<input class="ag-input" name="last" maxlength="120" required /></label>
          <label>Email<input class="ag-input" name="email" type="email" maxlength="160" /></label>
          <label>Phone<input class="ag-input" name="phone" type="tel" maxlength="40" placeholder="98..." /></label>
          <label class="ag-wide">What the student wants (optional)<textarea class="ag-input" name="note" maxlength="2000" placeholder="For example: a Masters in Business in London, January intake"></textarea></label>
        </form>
        <p class="ag-msg" id="agAddMsg"></p>
        <div class="ag-actions"><button type="button" class="ag-btn ag-plain" id="agAddCancel">Cancel</button><button type="button" class="ag-btn" id="agAddSave">Add student</button></div></section>`
      + `<div class="ag-tools" style="margin:0 0 12px"><input class="ag-input" id="agQ" type="search" placeholder="Search name, email, phone, university" aria-label="Search your students" style="width:320px" />
        <select class="ag-input" id="agIntake" aria-label="Intake"><option value="all">Every intake</option>${d.intakes.map((x) => `<option>${esc(x)}</option>`).join('')}</select>
        <select class="ag-input" id="agStage" aria-label="Stage"><option value="all">Every stage</option>${stages.map((x) => `<option>${esc(x)}</option>`).join('')}</select>
        <select class="ag-input ag-uni-pick" id="agUni" aria-label="University"><option value="all">Every university</option>${unis.map((x) => `<option>${esc(x)}</option>`).join('')}</select>
        <span class="ag-dim" id="agCount"></span><button type="button" class="ag-btn ag-plain" id="agExport" title="A CSV file of the students shown, for Excel">Export</button></div>`
      + '<div class="ag-frame"><table class="ag-table"><thead><tr><th>Student</th><th>Intake</th><th>Stage</th><th>University and course</th><th>Applied</th><th>Offer</th><th>Payment made</th><th>CAS</th><th>Visa</th></tr></thead><tbody id="agRows"></tbody></table></div>';
    draw();
    document.getElementById('agQ').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); draw(); });
    document.getElementById('agIntake').addEventListener('change', (e) => { intake = e.target.value; draw(); });
    document.getElementById('agStage').addEventListener('change', (e) => { stage = e.target.value; draw(); });
    document.getElementById('agUni').addEventListener('change', (e) => { uni = e.target.value; draw(); });
    document.getElementById('agExport').addEventListener('click', () => {
      const list = shownNow();
      if (!list.length) { toast('No student is shown to export.', 'error'); return; }
      const yes = (on) => (on ? 'Yes' : 'Not yet');
      // A cell that starts like a formula is written as text, so Excel never runs it.
      const cell = (v) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
      const rows = [['Student', 'Email', 'Phone', 'Intake', 'Stage', 'University', 'Course', 'Applications', 'Applied', 'Offer', 'Payment made', 'CAS', 'Visa received'],
        ...list.map((s) => [s.name, s.email, s.phone, s.intake, s.stage, s.university, s.course, s.applications || 0, yes(s.steps.applied), yes(s.steps.offer), yes(s.steps.paid), yes(s.steps.cas), yes(s.steps.visa)])];
      const blob = new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `Students ${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast(`${list.length} student${list.length === 1 ? '' : 's'} exported.`);
    });
    const box = document.getElementById('agAddBox');
    const open = () => { box.hidden = false; box.querySelector('input').focus(); };
    document.getElementById('agAdd').addEventListener('click', open);
    document.getElementById('agAddCancel').addEventListener('click', () => { box.hidden = true; });
    document.getElementById('agAddSave').addEventListener('click', async () => {
      const f = document.getElementById('agAddForm');
      const msg = document.getElementById('agAddMsg');
      msg.textContent = '';
      const btn = document.getElementById('agAddSave');
      btn.disabled = true;
      try {
        const out = await api('/api/agent/students', { fields: { 'FIRST NAME': f.first.value, 'LAST NAME': f.last.value, EMAIL: f.email.value, 'CONTACT NUMBER': f.phone.value }, note: f.note.value });
        toast('Student added. NIEC will check the details and take the student on.');
        location.href = '/agent/student?id=' + encodeURIComponent(out.id);
      } catch (e) { msg.textContent = e.message; btn.disabled = false; }
    });
    if (location.hash === '#add') open();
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
        <div class="ag-steps" aria-label="Where the student has got to">${[['Applied', st.applied], ['Offer', st.offer], ['Payment made', st.paid], ['CAS issued', st.cas], ['Visa issued', st.visa]].map(([w, on]) => `<span class="ag-pill ${on ? 'ok' : ''}">${on ? '&#10003; ' : ''}${w}</span>`).join('')}</div></section>`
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
    const box = document.getElementById('agReqBox');
    document.getElementById('agReq').addEventListener('click', () => { box.hidden = false; document.getElementById('agReqText').focus(); });
    document.getElementById('agReqCancel').addEventListener('click', () => { box.hidden = true; });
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
    const share = d.share;
    const files = d.agreements.length ? `<ul class="ag-list">${d.agreements.map((f) => `<li><div class="ag-what"><b>${esc(f.name)}</b><small>${f.validFrom ? `Valid from ${esc(day(f.validFrom))} · ` : ''}uploaded ${esc(when(f.uploadedAt))}</small></div><a class="ag-btn ag-plain ag-small" href="/api/agent/agreements/${esc(f.id)}">Download</a></li>`).join('')}</ul>` : '<p class="ag-empty">No agreement uploaded yet.</p>';
    if (share === null) { view().innerHTML = head('Commission', 'What you earn on each university.') + '<div class="ag-card"><p class="ag-empty">Your commission share is not set yet; NIEC will set it.</p></div>' + `<section class="ag-card"><h2>Your agreement</h2>${files}</section>`; return; }
    const intakes = d.intakes.map((it) => `<section class="ag-card"><h2>${esc(it.intake)}</h2><p class="ag-sub">${it.universities.length} universit${it.universities.length === 1 ? 'y' : 'ies'}</p>${it.universities.map((u) => `<div class="ag-uni"><b>${esc(u.university)}</b><ul>${u.rates.map((r) => `<li><span>${esc(r.level)}</span><b>${esc(r.rate)}</b></li>`).join('')}</ul></div>`).join('')}</section>`).join('');
    view().innerHTML = head('Commission', 'What you earn on each student who gets the visa, by university, for the intakes now open.')
      + `<div class="ag-card"><div class="ag-share"><span>Your commission share</span><b>${esc(String(share))}%</b></div><p class="ag-dim">The figures below are already your part.</p></div>`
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
      + '<div class="ag-frame"><table class="ag-table"><thead><tr><th>Person</th><th>Role</th><th>Login</th><th>Last login</th><th></th></tr></thead><tbody id="agTeam"></tbody></table></div>';
    draw(d.team, null);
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

  const PAGES = { today, dashboard, sheet: PATH === '/agent/student' ? student : students, bookings: booking, commission, team };
  const TITLES = { today: 'Today', dashboard: 'Dashboard', sheet: 'All Students', bookings: 'Booking', commission: 'Commission', team: 'My team' };
  document.title = `${TITLES[PAGE]} · Student Recruit 360`;
  const start = () => api('/api/agent/me').then((info) => { me = info; return (PAGES[PAGE] || today)(); }).then(wireBell).catch(fail);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
