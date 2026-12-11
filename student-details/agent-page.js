// An agent's own pages (the owner, 10 Dec 2026, CLAUDE.md answers 76, 81 and 84): /agent/booking, /agent/commission and /agent/team
// (the owner's). Today, Dashboard, All Students and the student card are the portal's own pages since answer 84 (the agent works in the
// same portal as NIEC's teams), answered for an agent by agent-shared.js. Everything here comes from /api/agent/* (agent-portal.js), which
// sends only the agent's own students and only what an agent may see: never the University Partner, the Student Source, a payment
// amount or day, another team's notes, NIEC's commission rates or a partner's name.
(function () {
  const PATH = location.pathname.replace(/\/+$/, '') || '/agent/booking';
  const PAGE = { '/agent/booking': 'bookings', '/agent/commission': 'commission', '/agent/team': 'team' }[PATH] || 'bookings';
  // The menu (header.js) reads which page is open as it draws, so it is set before header.js runs.
  const header = document.querySelector('.niec-header');
  if (header) header.dataset.page = PAGE;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}` : ''; };
  const when = (iso) => { if (!iso) return ''; const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
  const view = () => document.getElementById('view');
  async function api(url, body) {
    const res = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Something went wrong. Please try again.');
    return out;
  }
  const head = (title, words, tools = '') => `<div class="ag-head"><div><h1>${esc(title)}</h1>${words ? `<p>${esc(words)}</p>` : ''}</div><div class="ag-tools">${tools}</div></div>`;
  // A page that could not be drawn keeps its title and a way back to Today (the agent day review, 10 Dec 2026: it was a lone red line).
  // `note`: a page that is the owner's, read by a team member, is not a fault: the words are plain grey, not red (round 2).
  const failPage = (words, note = false) => {
    const title = { bookings: 'Booking', commission: 'Commission', team: 'My team' }[PAGE] || 'Booking';
    view().innerHTML = `<div class="ag-head"><div><h1>${esc(title)}</h1></div></div><div class="ag-card ${note ? 'ag-note' : 'ag-fail'}"><p class="${note ? 'ag-sub' : 'ag-msg'}">${esc(words)}</p><p><a class="ag-btn ag-plain" href="/today">Back to Today</a></p></div>`;
  };
  const fail = (e) => failPage(e.message);
  const toast = (m, type = 'success') => { if (window.NiecUI) window.NiecUI.toast(m, { type }); };
  let me = null;

  // ---- Booking ----
  async function booking() {
    const d = await api('/api/agent/booking');
    if (!d.links.length) { view().innerHTML = head('Booking', 'Book a mock interview for one of your students.') + '<div class="ag-card"><p class="ag-empty">No booking link is open at the moment. Please ask NIEC.</p></div>'; return; }
    // Round 5: no student to book for yet (none added, or every one withdrawn, refused or with the visa): the next step, never an empty list.
    if (!d.students.length) { view().innerHTML = head('Booking', "Book a mock interview with NIEC's Mock Team for one of your students.") + '<div class="ag-card"><p class="ag-empty">You have no student to book a mock interview for yet. Add your student first on All Students; a student who is withdrawn, refused or already has the visa is not listed here.</p><p><a class="ag-btn" href="/students?add=1">Add student</a></p></div>'; return; }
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
    // Round 16: "Book one with the Mock Team" on a student's card opens this page with the student chosen.
    const asked = new URLSearchParams(location.search).get('student');
    if (asked && d.students.some((x) => x.id === asked)) { stu.value = asked; draw(); }
    go.addEventListener('click', (e) => { if (!stu.value) { e.preventDefault(); document.getElementById('agBMsg').textContent = 'Choose the student first.'; } });
  }

  // ---- Commission (the owner only) ----
  async function commission() {
    const d = await api('/api/agent/commission');
    const files = d.agreements.length ? `<ul class="ag-list">${d.agreements.map((f) => `<li><div class="ag-what"><b>${esc(f.name)}</b><small>${f.validFrom ? `Valid from ${esc(day(f.validFrom))} · ` : ''}uploaded ${esc(when(f.uploadedAt))}</small></div><a class="ag-btn ag-plain ag-small" href="/api/agent/agreements/${esc(f.id)}">Download</a></li>`).join('')}</ul>` : '<p class="ag-empty">No agreement uploaded yet. NIEC puts your signed agreement here to download; until then your account manager can send you a copy.</p>';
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
      // The agent journey (round 12): the new person needs the username and where to log in too, not only the password, so all three are
      // shown together with one Copy (the owner gives them in person or in a message of its own).
      const loginAt = `${location.origin}/login`;
      const words = temp ? `Log in at ${loginAt}\nUsername: ${temp.username || ''}\nTemporary password: ${temp.password}\nYou choose your own password when you first log in.` : '';
      document.getElementById('agTemp').innerHTML = temp ? `<div class="ag-card ag-temp"><p>Login details for <b>${esc(temp.who)}</b></p><dl class="ag-kv"><dt>Log in at</dt><dd>${esc(loginAt)}</dd><dt>Username</dt><dd><code>${esc(temp.username || '')}</code></dd><dt>Temporary password</dt><dd><code>${esc(temp.password)}</code></dd></dl><p class="ag-dim">Give these in person. The password works once, for 72 hours, and is not shown again; ${esc(temp.who)} then chooses their own.</p><div class="ag-actions"><button type="button" class="ag-btn ag-plain ag-small" id="agTCopy">Copy the login details</button></div></div>` : '';
      const copy = document.getElementById('agTCopy');
      if (copy) copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(words); toast('Copied.'); } catch (e) { toast('Could not copy: select the details and copy them.', 'error'); } });
      document.querySelectorAll('#agTeam button[data-act]').forEach((b) => b.addEventListener('click', async () => {
        const p = list.find((x) => x.id === b.dataset.id);
        if (b.dataset.act === 'disable' && window.NiecUI && !(await window.NiecUI.confirm(`Turn off ${p.name}'s login? They are logged out at once.`, { title: 'Turn off this login?', danger: true, confirmText: 'Turn off' }))) return;
        try {
          const out = await api('/api/agent/team/' + b.dataset.id, { action: b.dataset.act });
          draw(out.team, out.temporaryPassword ? { who: p.name, username: p.username, password: out.temporaryPassword } : null);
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
    const saveBtn = document.getElementById('agTSave');
    saveBtn.addEventListener('click', async () => {
      // Round 5: a double press adds the person once (the button waits for the answer).
      if (saveBtn.disabled) return;
      const m = document.getElementById('agTMsg');
      m.textContent = '';
      const name = document.getElementById('agTName').value;
      const username = document.getElementById('agTUser').value.trim();
      saveBtn.disabled = true;
      try {
        const out = await api('/api/agent/team', { name, username, email: document.getElementById('agTEmail').value });
        box.hidden = true;
        ['agTName', 'agTUser', 'agTEmail'].forEach((k) => { document.getElementById(k).value = ''; });
        // The username as the server saved it (it may write it in small letters).
        const made = (out.team || []).find((x) => String(x.username || '').toLowerCase() === username.toLowerCase());
        draw(out.team, out.temporaryPassword ? { who: name, username: made ? made.username : username, password: out.temporaryPassword } : null);
        toast(out.temporaryPassword ? 'Added. Give them the temporary password.' : 'Added. The login details were emailed.');
      } catch (e) { m.textContent = e.message; } finally { saveBtn.disabled = false; }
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
    host.replaceChildren(P.el('h2', '', 'Your company'), P.el('p', 'ag-sub', `${c.agent}: the details NIEC keeps for your agency. To change any of them, ask your account manager.`));
    const part = (title, node) => { const s = P.el('div', 'agp-part'); s.append(P.el('h3', 'agp-h', title), node); host.append(s); };
    part('Bank details', P.bank(c.bank, { open: false }));
    const docs = P.el('div', 'agp-docs');
    docs.append(P.doc('Company logo', c.logo, '/api/agent/company/logo', { logo: true }), P.doc('Business registration certificate', c.certificate, '/api/agent/company/certificate'));
    part('Documents', docs);
    host.hidden = false;
  }

  const PAGES = { bookings: booking, commission, team };
  const TITLES = { bookings: 'Booking', commission: 'Commission', team: 'My team' };
  document.title = `${TITLES[PAGE]} · Student Recruit 360`;
  // Answer 81: the Commission download and Your earnings (agent-sic-page.js) join the page once it is drawn.
  // Commission and My team are the owner's (answers 76.3 and 81): a team member is told so on the page, without asking the server for
  // what it would refuse.
  const OWNER_ONLY = { commission: 'Commission and the agreement are for your agency\'s owner (the person who registered it with NIEC). Ask your owner for them.', team: 'My team is for your agency\'s owner (the person who registered it with NIEC): the owner adds and turns off the logins.' };
  const start = () => api('/api/agent/me').then((info) => { me = info; if (OWNER_ONLY[PAGE] && !me.owner) { failPage(OWNER_ONLY[PAGE], true); return null; } return PAGES[PAGE](); }).then(() => { if (window.AgentSic) window.AgentSic.after(PAGE, me); }).catch(fail);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
