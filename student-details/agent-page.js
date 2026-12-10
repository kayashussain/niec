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
  const head = (title, words, tools = '') => `<div class="ag-head"><div><h1>${esc(title)}</h1>${words ? `<p>${esc(words)}</p>` : ''}</div>${tools ? `<div class="ag-tools">${tools}</div>` : ''}</div>`;
  const fail = (e) => { view().innerHTML = `<div class="ag-card"><p class="ag-msg">${esc(e.message)}</p></div>`; };
  const toast = (m, type = 'success') => { if (window.NiecUI) window.NiecUI.toast(m, { type }); };
  let me = null;

  // ---- Today ----
  async function today() {
    const [t, info] = await Promise.all([api('/api/agent/today'), api('/api/agent/me')]);
    me = info;
    const c = t.counts;
    const req = (x) => `<li><div class="ag-what"><a href="/agent/student?id=${encodeURIComponent(x.studentId)}"><b>${esc(x.student)}</b></a><small>${esc(x.text)}</small><small>${esc(x.by)}, ${esc(when(x.at))}${x.done ? ` · answered ${esc(when(x.doneAt))}` : ''}</small></div>${x.done ? '<span class="ag-pill ok">Done</span>' : '<span class="ag-pill warn">Waiting</span>'}</li>`;
    const stu = (x, what) => `<li><div class="ag-what"><a href="/agent/student?id=${encodeURIComponent(x.id)}"><b>${esc(x.name)}</b></a><small>${esc([x.university, x.course].filter(Boolean).join(' · ') || x.intake)}</small></div><span class="ag-pill ok">${esc(what)}</span></li>`;
    view().innerHTML = head('Today', `${info.agent.name}: your requests to NIEC and the latest news on your students.`, '<a class="ag-btn" href="/agent/students#add">Add student</a>')
      + `<div class="ag-tiles"><div class="ag-tile"><span>Your students</span><b>${c.total}</b></div><div class="ag-tile"><span>At Application</span><b>${c.stages.application}</b></div><div class="ag-tile"><span>At Mock</span><b>${c.stages.mock}</b></div><div class="ag-tile"><span>Payment made</span><b>${c.paid}</b></div><div class="ag-tile" title="Students with a saved Visa Received Date"><span>Visa received</span><b>${c.visas}</b></div></div>`
      + '<div class="ag-grid2">'
      + `<section class="ag-card"><h2>Your requests waiting</h2><p class="ag-sub">What you asked NIEC. Each one moves to the right when NIEC has done it.</p>${t.open.length ? `<ul class="ag-list">${t.open.map(req).join('')}</ul>` : '<p class="ag-empty">Nothing waiting. Open a student and press Request to ask NIEC something.</p>'}</section>`
      + `<section class="ag-card"><h2>Answered in the last 14 days</h2><p class="ag-sub">Requests NIEC has done.</p>${t.done.length ? `<ul class="ag-list">${t.done.map(req).join('')}</ul>` : '<p class="ag-empty">None in the last 14 days.</p>'}</section>`
      + `<section class="ag-card"><h2>Offers in the last 30 days</h2>${t.offers.length ? `<ul class="ag-list">${t.offers.map((x) => stu(x, 'Offer')).join('')}</ul>` : '<p class="ag-empty">No new offers.</p>'}</section>`
      + `<section class="ag-card"><h2>Visas in the last 60 days</h2>${t.visas.length ? `<ul class="ag-list">${t.visas.map((x) => stu(x, 'Visa issued')).join('')}</ul>` : '<p class="ag-empty">No new visas.</p>'}</section>`
      + '</div>';
  }

  // ---- Dashboard ----
  async function dashboard() {
    const d = await api('/api/agent/dashboard');
    const cols = d.stageLabels;
    const row = (name, c) => `<tr><td>${esc(name)}</td><td class="num">${c.total}</td>${cols.map((s) => `<td class="num">${c.stages[s.key] || 0}</td>`).join('')}<td class="num">${c.paid}</td><td class="num">${c.visas}</td></tr>`;
    const a = d.all;
    view().innerHTML = head('Dashboard', 'Your students by intake and by where each one is now. Payment made counts a saved payment only.')
      + `<div class="ag-tiles"><div class="ag-tile"><span>Your students</span><b>${a.total}</b></div>${cols.filter((s) => ['application', 'mock', 'payment', 'cas', 'visa'].includes(s.key)).map((s) => `<div class="ag-tile" title="Where your students are now"><span>At ${esc(s.label)}</span><b>${a.stages[s.key] || 0}</b></div>`).join('')}</div>`
      + `<div class="ag-frame"><table class="ag-table"><thead><tr><th>Intake</th><th class="num">Students</th>${cols.map((s) => `<th class="num">${esc(s.label)}</th>`).join('')}<th class="num" title="A saved Payment Date">Payment made</th><th class="num" title="A saved Visa Received Date">Visa received</th></tr></thead>`
      + `<tbody>${d.intakes.map((x) => row(x.name, x)).join('') || `<tr><td colspan="${cols.length + 4}" class="ag-dim">No students yet.</td></tr>`}</tbody>`
      + (d.intakes.length > 1 ? `<tfoot>${row('Every intake', a)}</tfoot>` : '') + '</table></div>';
  }

  // ---- All Students, with Add student ----
  async function students() {
    const d = await api('/api/agent/students');
    let intake = 'all';
    let q = '';
    const draw = () => {
      const list = d.students.filter((s) => (intake === 'all' || s.intake === intake) && (!q || [s.name, s.email, s.phone, s.university, s.course].join(' ').toLowerCase().includes(q)));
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
        <select class="ag-input" id="agIntake" aria-label="Intake"><option value="all">Every intake</option>${d.intakes.map((x) => `<option>${esc(x)}</option>`).join('')}</select><span class="ag-dim" id="agCount"></span></div>`
      + '<div class="ag-frame"><table class="ag-table"><thead><tr><th>Student</th><th>Intake</th><th>Stage</th><th>University and course</th><th>Applied</th><th>Offer</th><th>Payment made</th><th>CAS</th><th>Visa</th></tr></thead><tbody id="agRows"></tbody></table></div>';
    draw();
    document.getElementById('agQ').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); draw(); });
    document.getElementById('agIntake').addEventListener('change', (e) => { intake = e.target.value; draw(); });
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
    const apps = s.applications.length ? `<div class="ag-frame"><table class="ag-table"><thead><tr><th>University</th><th>Course</th><th>Applied</th><th>Offer</th><th>Answer</th></tr></thead><tbody>${s.applications.map((a) => `<tr><td>${esc(a.university)}</td><td>${esc(a.course)}</td><td>${esc(day(a.applied)) || '<span class="ag-no">Not yet</span>'}</td><td>${esc(day(a.offer)) || '<span class="ag-no">Not yet</span>'}${a.offerType ? ` <span class="ag-dim">${esc(a.offerType)}</span>` : ''}</td><td>${a.refused ? `<span class="ag-pill off">Refused ${esc(day(a.refused))}</span>` : a.withdrawn ? '<span class="ag-pill">Withdrawn</span>' : a.offer ? '<span class="ag-pill ok">Offer</span>' : a.applied ? '<span class="ag-pill warn">Waiting</span>' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="ag-empty">No application yet.</p>';
    const mocks = s.mocks.length ? `<ul class="ag-list">${s.mocks.map((m) => `<li><div class="ag-what"><b>Mock${m.mock ? ` ${m.mock}` : ''}</b><small>${esc(day(m.day))} at ${esc(m.time)}</small></div><span class="ag-pill ${m.status === 'Held' ? 'ok' : m.status === 'Missed' ? 'off' : ''}">${esc(m.status)}</span></li>`).join('')}</ul>` : '<p class="ag-empty">No mock interview booked. Book one on <a href="/agent/booking">Booking</a>.</p>';
    const notes = s.notes.length ? `<ul class="ag-list">${s.notes.map((n) => `<li><div class="ag-what">${esc(n.text)}<small>${esc(n.by)}, ${esc(when(n.at))}</small></div></li>`).join('')}</ul>` : '<p class="ag-empty">No notes from your team yet.</p>';
    const reqs = s.requests.length ? `<ul class="ag-list">${s.requests.map((r) => `<li><div class="ag-what">${esc(r.text)}<small>${esc(r.by)}, ${esc(when(r.at))}${r.done ? ` · done ${esc(when(r.doneAt))}` : ''}</small></div>${r.done ? '<span class="ag-pill ok">Done</span>' : '<span class="ag-pill warn">Waiting</span>'}</li>`).join('')}</ul>` : '<p class="ag-empty">No requests yet.</p>';
    const st = s.steps;
    view().innerHTML = '<a class="ag-back" href="/agent/students">&larr; All Students</a>'
      + head(s.name, `${s.intake} · ${s.stage}`, '<button type="button" class="ag-btn" id="agReq">Request</button>')
      + '<div class="ag-grid2">'
      + `<section class="ag-card"><h2>The student</h2><dl class="ag-kv"><dt>Stage</dt><dd><span class="ag-pill">${esc(s.stage)}</span></dd><dt>Intake</dt><dd>${esc(s.intake)}</dd><dt>Email</dt><dd>${esc(s.email) || '<span class="ag-no">Not given</span>'}</dd><dt>Phone</dt><dd>${esc(s.phone) || '<span class="ag-no">Not given</span>'}</dd><dt>University</dt><dd>${esc(s.university) || '<span class="ag-no">Not chosen yet</span>'}</dd><dt>Course</dt><dd>${esc(s.course) || '<span class="ag-no">Not chosen yet</span>'}</dd></dl>
        <div class="ag-steps" aria-label="Where the student has got to">${[['Applied', st.applied], ['Offer', st.offer], ['Payment made', st.paid], ['CAS issued', st.cas], ['Visa issued', st.visa]].map(([w, on]) => `<span class="ag-pill ${on ? 'ok' : ''}">${on ? '&#10003; ' : ''}${w}</span>`).join('')}</div></section>`
      + `<section class="ag-card" id="agReqBox" hidden><h2>Request</h2><p class="ag-sub">Ask NIEC something about ${esc(s.name)}. NIEC gets it as a task; you see here when it is done.</p><textarea class="ag-input" id="agReqText" maxlength="2000" placeholder="For example: please send the offer letter, or the student wants to change the course."></textarea><p class="ag-msg" id="agReqMsg"></p><div class="ag-actions"><button type="button" class="ag-btn ag-plain" id="agReqCancel">Cancel</button><button type="button" class="ag-btn" id="agReqSend">Send the request</button></div></section>`
      + `<section class="ag-card"><h2>Your requests</h2>${reqs}</section>`
      + '</div>'
      + `<section class="ag-card"><h2>Applications</h2><p class="ag-sub">Where NIEC applied for the student, and the answers.</p>${apps}</section>`
      + '<div class="ag-grid2">'
      + `<section class="ag-card"><h2>Mock interviews</h2>${mocks}</section>`
      + `<section class="ag-card"><h2>Your notes</h2><p class="ag-sub">Notes your team writes here; NIEC sees them on the student's card.</p>${notes}<textarea class="ag-input" id="agNote" maxlength="2000" placeholder="Write a note" style="margin-top:10px"></textarea><p class="ag-msg" id="agNoteMsg"></p><div class="ag-actions"><button type="button" class="ag-btn ag-plain" id="agNoteSave">Add note</button></div></section>`
      + '</div>';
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
      } catch (e) { m.textContent = e.message; }
    };
    document.getElementById('agReqSend').addEventListener('click', send('request', 'agReqText', 'agReqMsg'));
    document.getElementById('agNoteSave').addEventListener('click', send('notes', 'agNote', 'agNoteMsg'));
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
  const start = () => (PAGES[PAGE] || today)().catch(fail);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
