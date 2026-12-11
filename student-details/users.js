// The Users page (users.html, Admin only): people and their access, and logged-in devices. Everything it changes is checked again by the server
// (shared/accounts.js) and recorded in the activity.
(function () {
  const $ = (id) => document.getElementById(id);
  const DEPARTMENTS = {
    application: { label: 'Application Team', help: 'Application Stage students, up to NOC Number and the Medical Report.' },
    mock: { label: 'Mock Team', help: 'Mock Stage students: mock interviews and Pre-CAS.' },
    followup: { label: 'Follow-up Team', help: 'Inquiry, Defer, Hold and Withdrawn students: remarks, notes, shortlists and tasks; moving Inquiry and Defer students on.' },
    // Answer 76 (10 Dec 2026): grows and follows NIEC's agents.
    bd: { label: 'Business Development', help: "The agents' students: watches them, writes notes and gives tasks; no stage moves or profile edits. Its Dashboard of the agents, Partners without commission or agreements, and the agents' registrations." },
  };
  // A branch team for each branch in the one list (card-fields.js).
  window.CardFields.BRANCHES.forEach((name) => {
    DEPARTMENTS[name.toLowerCase().replace(/[^a-z0-9]+/g, '')] = { label: `${name} Branch`, help: `Its own students (Student Source: ${name} Branch): the whole card except the University Partner. Adds students.` };
  });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Last login as the board S1 writes it (the owner, 6 Dec 2026): "Today, 9:12 am", "Yesterday, 5:20 pm", "4 Dec, 3:02 pm"; another year adds it.
  // In Nepal time, as Activity shows the same logins (deep review 4, 10 Dec 2026: a computer set to another time zone showed a login
  // at 7:32 am here and 1:17 pm on Activity, and "Today" or "Yesterday" by that computer's day). The record itself keeps UTC.
  const NPT = 'Asia/Kathmandu';
  const nepalDay = (d) => d.toLocaleDateString('en-CA', { timeZone: NPT }); // "2026-12-10"
  const lastLogin = (iso) => {
    if (!iso) return 'Never';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Never';
    const now = new Date();
    const time = d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: NPT });
    const day = nepalDay(d);
    const today = nepalDay(now);
    const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
    if (day === today) return `Today, ${time}`;
    if (day === yesterday) return `Yesterday, ${time}`;
    const [y, m, dd] = day.split('-').map(Number);
    return `${dd} ${MON[m - 1]}${y === Number(today.slice(0, 4)) ? '' : ' ' + y}, ${time}`;
  };
  // Logged-in devices (board S3): "Just now" under a minute, else as Last login ("Today, 9:12 am", "Yesterday, ...", the date).
  const seen = (iso) => { const t = new Date(iso).getTime(); return iso && Date.now() - t >= 0 && Date.now() - t < 60000 ? 'Just now' : lastLogin(iso); };
  const initials = (name) => String(name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  let me = null;
  let people = {}; // user id -> person, for the questions and the edit box

  async function api(url, body) {
    const res = await fetch(url, body === undefined ? { cache: 'no-store' } : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `Server error ${res.status}`);
    return json;
  }

  function message(id, text, isError) {
    const el = $(id);
    el.textContent = text || '';
    el.className = 'msg' + (isError ? ' error' : '');
  }

  // A refusal about one box (the name another person has, a username taken or not allowed, an email that is not one) is shown as a
  // short red line under that box (DESIGN.md), not only at the foot of the window (the error-states review of 7 Dec 2026).
  function onField(err, boxes) {
    const m = String((err && err.message) || '');
    const box = /^Usernames? |username/i.test(m) ? boxes.username : /email/i.test(m) ? boxes.email : /name/i.test(m) ? boxes.name : null;
    if (box && window.NiecUI && NiecUI.fieldError) { NiecUI.fieldError(box, m); box.focus(); return true; }
    return false;
  }
  // The edit window's note under the boxes: grey for the note about access, red for a refusal.
  function editNote(text, isError) {
    $('editNote').textContent = text || '';
    $('editNote').classList.toggle('us-note-error', Boolean(isError));
  }

  // ---- Access chooser (used when adding and when editing) ----
  // Tick any mix of the three teams and Manager. Admin is never offered.
  function accessFields(name) {
    const boxes = Object.entries(DEPARTMENTS).map(([id, d]) => `
      <label class="check"><input type="checkbox" name="${name}-dept" value="${id}"><span><b>${d.label}</b><small>${d.help}</small></span></label>`).join('');
    return `
      <fieldset class="access">
        <legend>Access: tick all that apply</legend>
        <div class="check-group">
          ${boxes}
          <label class="check"><input type="checkbox" name="${name}-manager"><span><b>Manager</b><small>Admin's rights everywhere, except the Incentive page and changing, locking or deleting an Admin account.</small></span></label>
          <label class="check check-agent"><input type="checkbox" name="${name}-agent"><span><b>Agent login</b><small>For an agent company on Partners > Agents: its own students only, Add student, requests and mock booking. The owner also sees its commission share and manages its team.</small></span></label>
          <label class="check check-student" hidden><input type="checkbox" name="${name}-student"><span><b>Student (own portal)</b><small>For a student: their own portal only (their applications, where they are, mock interviews and the interview guides). Sees nothing else, no other student.</small></span></label>
        </div>
        <small class="us-owner-note">Admin is the owner account only.</small>
        <div class="agent-pick" hidden>
          <label><span><b>Which agent is this login for?</b></span><select name="${name}-agent-card"><option value="">Choose the agent...</option></select></label>
          <label class="check"><input type="checkbox" name="${name}-agent-owner"><span><b>The agent's owner</b><small>Sees the commission share and the agreement, and adds or turns off the agent's team members. Leave it off for a team member.</small></span></label>
        </div>
        <div class="student-pick" hidden>
          <span><b>Which student is this login for?</b><small>Their choices go to this student's University options, and the Application Team gets a task.</small></span>
          <input type="search" name="${name}-student-q" placeholder="Type the student's name, email or phone" autocomplete="off" aria-label="Find the student" />
          <div class="student-results" role="listbox"></div>
          <input type="hidden" name="${name}-student-row" />
          <div class="student-chosen"></div>
        </div>
        <label class="task-team" hidden>
          <span><b>Their own team</b><small>Their tasks, Today and Dashboard come from this team. Other ticked teams are extra access.</small></span>
          <select name="${name}-task-team"></select>
        </label>
      </fieldset>`;
  }

  // "Their own team" (the owner, 15 Nov 2026): asked once two or more teams are ticked. A person ticked in the Application and the Mock
  // Team who belongs to the Application Team gets only the Application Team's tasks, Today and dashboard; the Mock Team is extra
  // access. It must be chosen before saving (an older person without one gets every team's tasks until it is chosen).
  function drawTaskTeam(container, name, keep) {
    const ticked = [...container.querySelectorAll(`input[name="${name}-dept"]:checked`)].map((c) => c.value);
    const wrap = container.querySelector('.task-team');
    const select = container.querySelector(`select[name="${name}-task-team"]`);
    let was = keep !== undefined ? keep : select.value;
    // Ticking a second team keeps the first one as their own team, ready to change.
    if (!ticked.includes(was) && container.dataset.single && ticked.includes(container.dataset.single)) was = container.dataset.single;
    select.innerHTML = [['', 'Choose their team...'], ...ticked.map((d) => [d, (DEPARTMENTS[d] || { label: d }).label])]
      .map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    select.value = ticked.includes(was) ? was : '';
    wrap.hidden = ticked.length < 2;
    container.dataset.single = ticked.length === 1 ? ticked[0] : (select.value || '');
    wrap.classList.toggle('is-missing', ticked.length >= 2 && !select.value);
    select.onchange = () => wrap.classList.toggle('is-missing', !select.value);
  }
  // Refused before saving: a person in two or more teams with no team of their own.
  const missingOwnTeam = (container, name) => {
    const ticked = container.querySelectorAll(`input[name="${name}-dept"]:checked`).length;
    const select = container.querySelector(`select[name="${name}-task-team"]`);
    if (ticked < 2 || select.value) return false;
    container.querySelector('.task-team').classList.add('is-missing');
    select.focus();
    return true;
  };

  // A student's own login (the owner, 17 Nov 2026): ticking Student clears the teams and Manager, and asks which student it is for.
  function drawStudent(container, name) {
    const on = container.querySelector(`input[name="${name}-student"]`).checked;
    container.querySelectorAll(`input[name="${name}-dept"], input[name="${name}-manager"]`).forEach((c) => { if (on) c.checked = false; c.disabled = on; });
    container.querySelector('.student-pick').hidden = !on;
    if (on) drawTaskTeam(container, name, '');
  }
  // An agent's login (answer 76): ticking Agent login clears the teams and Manager, and asks which agent it is for and whether it is
  // the owner. The agents are those on Partners > Agents that are not Ended.
  let agentCards = null;
  async function loadAgents(container, name, keep) {
    const select = container.querySelector(`select[name="${name}-agent-card"]`);
    if (!agentCards) { try { agentCards = ((await api('/api/agent-requests')).agents || []); } catch (e) { agentCards = []; } }
    const was = keep !== undefined ? keep : select.value;
    select.innerHTML = '<option value="">Choose the agent...</option>' + agentCards.filter((a) => a.status !== 'Ended' || a.id === was).map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');
    select.value = was || '';
  }
  function drawAgent(container, name) {
    const on = container.querySelector(`input[name="${name}-agent"]`).checked;
    container.querySelectorAll(`input[name="${name}-dept"], input[name="${name}-manager"]`).forEach((c) => { if (on) c.checked = false; c.disabled = on; });
    container.querySelector('.agent-pick').hidden = !on;
    if (on) { drawTaskTeam(container, name, ''); loadAgents(container, name); }
  }
  function chooseStudent(container, name, s) {
    container.querySelector(`input[name="${name}-student-row"]`).value = s ? s.id : '';
    container.querySelector('.student-chosen').innerHTML = s ? `For: <b>${esc(s.name)}</b>${s.sub ? ` <span class="muted">${esc(s.sub)}</span>` : ''}` : '';
    container.querySelector('.student-results').innerHTML = '';
  }
  function wireAccess(container, name) {
    container.innerHTML = accessFields(name);
    container.querySelectorAll(`input[name="${name}-dept"]`).forEach((c) => c.addEventListener('change', () => drawTaskTeam(container, name)));
    container.querySelector(`input[name="${name}-student"]`).addEventListener('change', () => drawStudent(container, name));
    container.querySelector(`input[name="${name}-agent"]`).addEventListener('change', () => drawAgent(container, name));
    const q = container.querySelector(`input[name="${name}-student-q"]`);
    const results = container.querySelector('.student-results');
    let timer;
    q.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (q.value.trim().length < 2) { results.innerHTML = ''; return; }
        try {
          const r = await api('/api/students/search?q=' + encodeURIComponent(q.value.trim()));
          const list = (r.students || []).slice(0, 8).map((x) => ({ id: x.id, name: x.name, sub: [x.stage, x.intake, x.email].filter(Boolean).join(' · ') }));
          results.innerHTML = list.length ? list.map((x, i) => `<button type="button" class="student-result" data-i="${i}"><b>${esc(x.name)}</b><small>${esc(x.sub)}</small></button>`).join('') : '<div class="muted">No student found.</div>';
          results.querySelectorAll('.student-result').forEach((b) => b.addEventListener('click', () => { chooseStudent(container, name, list[Number(b.dataset.i)]); q.value = ''; }));
        } catch (e) { results.innerHTML = `<div class="msg error">${esc(e.message)}</div>`; }
      }, 200);
    });
    drawTaskTeam(container, name, '');
  }

  const readAccess = (container, name) => (container.querySelector(`input[name="${name}-agent"]`).checked
    ? { role: 'agent', departments: [], agent: container.querySelector(`select[name="${name}-agent-card"]`).value, agentOwner: container.querySelector(`input[name="${name}-agent-owner"]`).checked }
    : container.querySelector(`input[name="${name}-student"]`).checked
    ? { role: 'student', studentRow: container.querySelector(`input[name="${name}-student-row"]`).value, departments: [] }
    : {
      role: '',
      manager: container.querySelector(`input[name="${name}-manager"]`).checked,
      departments: [...container.querySelectorAll(`input[name="${name}-dept"]:checked`)].map((c) => c.value),
      taskTeam: container.querySelector(`select[name="${name}-task-team"]`).value,
    });

  function setAccess(container, name, person) {
    container.querySelector(`input[name="${name}-student"]`).checked = person.role === 'student';
    drawStudent(container, name);
    chooseStudent(container, name, person.role === 'student' && person.studentRow ? { id: person.studentRow, name: person.studentName || 'the linked student', sub: '' } : null);
    container.querySelector(`input[name="${name}-agent"]`).checked = person.role === 'agent';
    container.querySelector(`input[name="${name}-agent-owner"]`).checked = person.role === 'agent' && person.agentOwner === true;
    drawAgent(container, name);
    if (person.role === 'agent') loadAgents(container, name, person.agent || '');
    container.querySelector(`input[name="${name}-manager"]`).checked = person.role === 'manager';
    container.querySelectorAll(`input[name="${name}-dept"]`).forEach((c) => { c.checked = (person.departments || []).includes(c.value); });
    drawTaskTeam(container, name, person.taskTeam || '');
  }

  wireAccess($('addAccess'), 'add');
  wireAccess($('editAccess'), 'edit');

  // ---- Tabs ----
  const tabs = ['people', 'devices'];
  function showTab(name) {
    tabs.forEach((t) => {
      $('tab-' + t).setAttribute('aria-selected', String(t === name));
      $('panel-' + t).hidden = t !== name;
    });
    if (name === 'devices') loadSessions();
    try { history.replaceState(null, '', '#' + name); } catch (e) { /* not important */ }
  }
  tabs.forEach((t) => $('tab-' + t).addEventListener('click', () => showTab(t)));

  // ---- Setup email results ----
  // What happened to the setup email, in a sentence, and whether the temporary password has to be shown.
  function showSetupResult(person, result) {
    const box = $('tempBox');
    const mail = result.email || {};
    let html;
    if (mail.status === 'sent') {
      html = `Login details sent to <b>${esc(mail.to)}</b>.`;
    } else {
      const why = {
        'no-address': 'No email address was entered for this person.',
        'not-configured': 'Email is not set up on the server yet.',
        failed: `The email could not be sent: ${esc(mail.error)}`,
      }[mail.status] || 'The email was not sent.';
      html = `${why}<br>Temporary password for <b>${esc(person)}</b>: <code>${esc(result.temporaryPassword)}</code><br>`
        + 'Give it in person. It works once, for 72 hours, and is not shown again.';
    }
    box.innerHTML = html;
    box.hidden = false;
    box.scrollIntoView({ block: 'nearest' });
  }

  // ---- People ----
  function status(u) {
    // Security S1 (the owner, 5 Dec 2026): a login paused by the reading limit says why; Enable turns it back on.
    if (u.disabled && u.pausedReason) return `<span class="pill pill-off" title="${esc(`Paused by ${u.pausedReason}. Check with them, then Enable.`)}">Paused: read too much</span>`;
    if (u.disabled) return '<span class="pill pill-off">Disabled</span>';
    // A temporary password unused for 72 hours no longer logs in: Admin sends a new one (Resend setup email).
    if (u.mustChangePassword && u.tempExpired) return '<span class="pill pill-wait" title="The temporary password is older than 72 hours. Use Resend setup email.">Temporary password expired</span>';
    if (u.mustChangePassword) return '<span class="pill pill-wait">Not set up yet</span>';
    return '<span class="pill pill-ok">Active</span>';
  }

  // Their own team first (a solid chip), then the other teams as extra access ("+ Mock Team"); a person in two or more teams with no
  // own team chosen yet shows an orange "Own team not chosen", so it is noticed and set.
  function accessChips(u) {
    if (u.role === 'admin') return '<span class="chip chip-admin">Admin</span>';
    // Version 1.1: student logins are switched off (no student access for now); an old one shows as such, and Admin can remove it.
    if (u.role === 'agent') return `<span class="chip chip-agent">${u.agentOwner ? 'Agent owner' : 'Agent team member'}</span> <span class="muted">${esc(u.agentName || '')}</span>`;
    if (u.role === 'student') return `<span class="chip chip-student">Student login, switched off</span>${u.studentName ? ` <span class="muted">${esc(u.studentName)}</span>` : ''}`;
    const depts = u.departments || [];
    const label = (d) => esc((DEPARTMENTS[d] || { label: d }).label);
    const own = u.taskTeam && depts.includes(u.taskTeam) ? u.taskTeam : (depts.length === 1 ? depts[0] : '');
    const teams = own
      ? `<span class="chip chip-${own}">${label(own)}</span>` + depts.filter((d) => d !== own).map((d) => `<span class="chip chip-extra" title="Extra access: sees and works on these students, gets no tasks">+ ${label(d)}</span>`).join('')
      : depts.map((d) => `<span class="chip chip-${d}">${label(d)}</span>`).join('');
    const warn = depts.length > 1 && !own ? ' <span class="chip chip-warn" title="Edit them and choose their own team, so they get only that team\'s tasks">Own team not chosen</span>' : '';
    return ((u.role === 'manager' ? '<span class="chip chip-manager">Manager</span>' : '') + teams || '<span class="muted">No team</span>') + warn;
  }

  // Which of the filters a person belongs to, and the colour of their round mark (their own team's).
  const BRANCH_IDS = window.CardFields.BRANCHES.map((n) => n.toLowerCase().replace(/[^a-z0-9]+/g, ''));
  const GROUPS = [['', 'Everyone'], ['admin', 'Admin'], ['manager', 'Manager'], ['application', 'Application'], ['mock', 'Mock'], ['followup', 'Follow-up'], ['bd', 'Business Development'], ['branch', 'Branches'], ['agent', 'Agents']];
  function groupsOf(u) {
    if (u.role === 'admin') return ['admin'];
    if (u.role === 'agent') return ['agent'];
    const out = (u.departments || []).map((d) => (BRANCH_IDS.includes(d) ? 'branch' : d));
    if (u.role === 'manager') out.unshift('manager');
    return [...new Set(out)];
  }
  const toneOf = (u) => {
    if (u.role === 'admin' || u.role === 'student' || u.role === 'agent') return u.role;
    const own = u.taskTeam || (u.departments || [])[0] || '';
    return u.role === 'manager' ? 'manager' : BRANCH_IDS.includes(own) ? 'branch' : own || 'none';
  };
  // The filter pills (only the groups somebody is in) and the search box above the team's list.
  let shownGroup = '';
  function narrow() {
    const q = $('peopleFind').value.trim().toLowerCase();
    let any = false;
    $('users').querySelectorAll('tr[data-groups]').forEach((tr) => {
      const on = (!shownGroup || tr.dataset.groups.split(' ').includes(shownGroup)) && (!q || tr.dataset.find.includes(q));
      tr.hidden = !on;
      any = any || on;
    });
    $('peopleNone').hidden = any || !$('users').querySelector('tr[data-groups]');
  }
  function drawFilter(team) {
    const counts = GROUPS.map(([k, label]) => [k, label, k ? team.filter((u) => groupsOf(u).includes(k)).length : team.length]).filter((x) => !x[0] || x[2]);
    if (!counts.some((x) => x[0] === shownGroup)) shownGroup = '';
    $('peopleFilter').innerHTML = counts.map(([k, label, n]) => `<button type="button" data-g="${k}" aria-pressed="${k === shownGroup}">${label}<span>${n}</span></button>`).join('');
  }
  $('peopleFilter').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-g]');
    if (!b) return;
    shownGroup = b.dataset.g;
    $('peopleFilter').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    narrow();
  });
  $('peopleFind').addEventListener('input', narrow);

  async function loadUsers() {
    let users;
    try {
      users = await api('/api/users');
    } catch (e) {
      $('users').innerHTML = `<tr><td class="muted" colspan="6">${esc(e.message)}</td></tr>`;
      return;
    }
    people = Object.fromEntries(users.map((u) => [u.id, u]));
    // A person's "..." menu near the bottom of the screen opens upwards, so none of it is cut off (the live check of 5 Dec 2026).
    if (!window.sr360MenuUp) {
      window.sr360MenuUp = true;
      document.addEventListener('toggle', (e) => {
        const d = e.target;
        if (!(d instanceof HTMLDetailsElement) || !d.classList.contains('row-more')) return;
        d.classList.remove('is-up');
        if (!d.open) return;
        const m = d.querySelector('.row-menu');
        if (m && m.getBoundingClientRect().bottom > window.innerHeight - 8) d.classList.add('is-up');
      }, true);
    }
    $('peopleCount').textContent = users.filter((u) => !u.disabled).length;
    // The line under the title (board S1): how many people have a login, and how many of them are not disabled.
    const team = users.filter((u) => u.role !== 'student');
    $('peopleSummary').textContent = ` \u00b7 ${team.length} ${team.length === 1 ? 'person' : 'people'}, ${team.filter((u) => !u.disabled).length} active`;
    const row = (u) => {
      const self = me && u.id === me.id;
      const notSetUp = !u.disabled && u.mustChangePassword;
      // Version 1.6 (answer 35): the Manager has Admin's rights here too, but an Admin account stays Admin's own (the server refuses it).
      const adminsOwn = me && me.role !== 'admin' && u.role === 'admin';
      const actions = self ? `<div class="actions"><button class="btn btn-sm" data-act="edit" data-id="${u.id}" aria-label="Edit your name or email">Edit</button><span class="muted">This is you</span></div>` : adminsOwn ? '<div class="actions"><span class="muted">Only Admin changes this account</span></div>' : `
        <div class="actions">
          <button class="btn btn-sm" data-act="edit" data-id="${u.id}">Edit</button>
          <details class="row-more">
            <summary class="btn btn-sm" aria-label="More for ${esc(u.name)}" title="More">\u2026</summary>
            <div class="row-menu" role="menu">
              <button type="button" role="menuitem" data-act="reset-password" data-id="${u.id}">${notSetUp ? (u.email ? 'Resend setup email' : 'New temporary password') : 'Reset password'}</button>
              <button type="button" role="menuitem" data-act="logout-everywhere" data-id="${u.id}">Log out everywhere</button>
              ${u.disabled
    ? `<button type="button" role="menuitem" data-act="enable" data-id="${u.id}">Enable</button>`
    : `<button type="button" role="menuitem" data-act="disable" data-id="${u.id}">Disable</button>`}
              <button type="button" role="menuitem" class="danger" data-act="remove" data-id="${u.id}">Remove</button>
            </div>
          </details>
        </div>`;
      return `<tr class="${u.disabled ? 'is-disabled' : ''}" data-groups="${groupsOf(u).join(' ') || 'none'}" data-find="${esc([u.name, u.username, u.email].filter(Boolean).join(' ').toLowerCase())}">
        <td><div class="who"><span class="avatar tone-${toneOf(u)}" aria-hidden="true">${esc(initials(u.name))}</span><div><b>${esc(u.name)}</b><span>${esc(u.username)}${u.email && u.email.toLowerCase() !== String(u.username || '').toLowerCase() ? ' &middot; ' + esc(u.email) : ''}</span></div></div></td>
        <td data-label="Access"><div class="chips">${accessChips(u)}</div></td>
        <td data-label="Status">${status(u)}</td>
        <td data-label="Last login">${u.lastLoginAt ? lastLogin(u.lastLoginAt) : '<span class="us-never">Never</span>'}</td>
        <td data-label="Devices">${u.loggedInDevices}</td>
        <td>${actions}</td>
      </tr>`;
    };
    // The team first; the students' own logins in a list of their own (the owner, 20 Nov 2026).
    const students = users.filter((u) => u.role === 'student');
    $('users').innerHTML = users.filter((u) => u.role !== 'student').map(row).join('') || '<tr><td class="muted" colspan="6">No one yet.</td></tr>';
    $('studentsCard').hidden = !students.length;
    $('studentUsers').innerHTML = students.map(row).join('');
    drawFilter(users.filter((u) => u.role !== 'student'));
    narrow();
  }

  const CONFIRM = {
    remove: (n) => `Remove ${n}? Their login is deleted and they are logged out everywhere. This cannot be undone.`,
    disable: (n) => `Disable ${n}? They are logged out until enabled again.`,
    'reset-password': (n, p) => (p.email
      ? `Email ${n} a new temporary password? Their current one stops working.`
      : `${n} has no email: the new temporary password is shown here for you to give them. Continue?`),
    'logout-everywhere': (n) => `Log ${n} out of every device?`,
  };

  const CONFIRM_TITLE = {
    remove: 'Remove this person?', disable: 'Disable this login?', 'reset-password': 'Give a new temporary password?',
    'logout-everywhere': 'Log out of every device?',
  };
  const CONFIRM_BUTTON = {
    remove: 'Remove', disable: 'Disable', 'reset-password': 'Reset password', 'logout-everywhere': 'Log out',
  };

  // One "…" menu open at a time; it closes when something outside it is clicked, or once a choice is made.
  const closeMenus = (except) => document.querySelectorAll('.row-more[open]').forEach((d) => { if (d !== except) d.open = false; });
  document.addEventListener('click', (e) => { closeMenus(e.target.closest('.row-more')); });
  // Both lists (the team and the students) answer the same buttons.
  $('panel-people').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    closeMenus(null);
    const person = people[btn.dataset.id];
    if (!person) return;
    if (btn.dataset.act === 'edit') { openEdit(person); return; }
    const ask = CONFIRM[btn.dataset.act];
    if (ask) {
      const danger = btn.dataset.act === 'remove' || btn.dataset.act === 'disable';
      const yes = await NiecUI.confirm(ask(person.name, person), { title: CONFIRM_TITLE[btn.dataset.act], confirmText: CONFIRM_BUTTON[btn.dataset.act], danger });
      if (!yes) return;
    }
    message('usersMsg', '');
    $('tempBox').hidden = true;
    try {
      const result = await api(`/api/users/${person.id}`, { action: btn.dataset.act });
      if (btn.dataset.act === 'reset-password') showSetupResult(person.name, result);
      else message('usersMsg', btn.dataset.act === 'remove' ? `${person.name} was removed.` : 'Done.');
    } catch (err) {
      message('usersMsg', err.message, true);
    }
    refresh();
  });

  // ---- Add ----
  // The form opens from "+ Add a person" beside the title (the owner, 26 Nov 2026) and closes with Close.
  function showAdd(on) {
    $('addCard').hidden = !on;
    $('addOpen').setAttribute('aria-expanded', String(on));
    $('addOpen').hidden = on;
    if (on) { showTab('people'); $('addName').focus(); }
  }
  // Words typed and not saved are never lost to a stray Escape or × (the night 7 regression sweep, 7 Dec 2026): as every other window
  // (portal-ui.js), these ask "Leave without saving?" first, Stay first. Close stays a plain choice. Only boxes the person typed in count.
  const leaveAsked = (boxes, typed) => {
    if (!typed() || !boxes.some((b) => String(b.value || '').trim()) || !(window.NiecUI && NiecUI.confirm)) return Promise.resolve(true);
    return NiecUI.confirm('What you typed in this window is not saved yet.', { title: 'Leave without saving?', confirmText: 'Leave without saving', cancelText: 'Stay', danger: true });
  };
  let addTyped = false;
  $('addForm').addEventListener('input', (e) => { if (e.isTrusted && e.target.matches('input[type="text"], input[type="email"], input:not([type])')) addTyped = true; });
  const addBoxes = () => [$('addName'), $('addUsername'), $('addEmail')];
  $('addOpen').addEventListener('click', () => { addTyped = false; showAdd(true); });
  $('addClose').addEventListener('click', () => { showAdd(false); message('addMsg', ''); $('addOpen').focus(); });
  // The × at the top right of the panel (board S2) closes it as Close does, once typed words are let go.
  $('addX').addEventListener('click', async () => { if (await leaveAsked(addBoxes(), () => addTyped)) $('addClose').click(); });
  // Escape closes the Add a person panel as it closes every other window (live QA, 7 Dec 2026), unless a window over it is open.
  document.addEventListener('keydown', async (e) => {
    if (e.key !== 'Escape' || $('addCard').hidden || document.querySelector('dialog[open]') || e.defaultPrevented) return;
    e.preventDefault();
    if (await leaveAsked(addBoxes(), () => addTyped)) $('addClose').click();
  });
  $('addForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    message('addMsg', '');
    $('tempBox').hidden = true;
    if (missingOwnTeam($('addAccess'), 'add')) { message('addMsg', 'Choose their own team: the team whose tasks they get.', true); return; }
    const access = readAccess($('addAccess'), 'add');
    try {
      const result = await api('/api/users', {
        name: $('addName').value, username: $('addUsername').value, email: $('addEmail').value, ...access,
      });
      // When the email did not go, the one-time password is also written here, in the panel that stays open: the box on the page
      // with it sits behind this panel's shade (fresh eyes, 8 Dec 2026: Admin had to close the panel to read it).
      const handOver = result.temporaryPassword && !(result.email && result.email.status === 'sent')
        ? ` Temporary password: ${result.temporaryPassword} (give it in person; it works once, for 72 hours).` : '';
      message('addMsg', `${result.user.name} was added: ${result.user.accessLabel}${result.user.taskTeam ? `, their own team is the ${result.user.roleLabel}` : ''}.${handOver}`);
      showSetupResult(result.user.name, result);
      $('addForm').reset();
      wireAccess($('addAccess'), 'add');
    } catch (err) {
      if (!onField(err, { name: $('addName'), username: $('addUsername'), email: $('addEmail') })) message('addMsg', err.message, true);
    }
    refresh();
  });

  // ---- Edit ----
  let editing = null;
  function openEdit(person) {
    editing = person;
    $('editName').value = person.name;
    $('editEmail').value = person.email || '';
    setAccess($('editAccess'), 'edit', person);
    $('editAccess').hidden = person.role === 'admin'; // the Admin's access never changes
    // The note only when there is access to change (the QA review of 6 Dec 2026: it showed under Admin's own name and email).
    editNote(person.role === 'admin' ? '' : 'Changing access logs the person out.');
    [$('editName'), $('editEmail')].forEach((b) => { if (window.NiecUI && NiecUI.clearFieldError) NiecUI.clearFieldError(b); });
    $('editDialog').showModal();
    $('editName').focus(); // the keyboard starts in the first box, as in every other window (the night review of 8 Dec 2026)
  }
  let editTyped = false;
  $('editForm').addEventListener('input', (e) => { if (e.isTrusted && e.target.matches('input[type="text"], input[type="email"], input:not([type])')) editTyped = true; });
  $('editDialog').addEventListener('close', () => { editTyped = false; });
  const editLeave = async () => { if (await leaveAsked([$('editName'), $('editEmail')], () => editTyped)) $('editDialog').close(); };
  $('editCancel').addEventListener('click', () => $('editDialog').close());
  $('editX').addEventListener('click', editLeave);
  $('editDialog').addEventListener('cancel', (e) => { e.preventDefault(); editLeave(); });
  $('editForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!editing) return;
    if (editing.role !== 'admin' && missingOwnTeam($('editAccess'), 'edit')) { editNote('Choose their own team: the team whose tasks they get.', true); return; }
    try {
      await api(`/api/users/${editing.id}`, {
        // The Admin's access never changes, so only their name and email are sent (the server refuses any access change).
        action: 'update-person', name: $('editName').value, email: $('editEmail').value, ...(editing.role === 'admin' ? {} : readAccess($('editAccess'), 'edit')),
      });
      $('editDialog').close();
      message('usersMsg', `${editing.name} was updated.`);
    } catch (err) {
      if (!onField(err, { name: $('editName'), email: $('editEmail') })) editNote(err.message, true);
      return;
    }
    refresh();
  });

  // ---- Devices ----
  async function loadSessions() {
    let list;
    try {
      list = await api('/api/sessions');
    } catch (e) {
      $('sessions').innerHTML = `<tr><td class="muted" colspan="6">${esc(e.message)}</td></tr>`;
      return;
    }
    $('devicesCount').textContent = list.length;
    // Board S3: the name with the team in grey under it (the label is "Name (Team)"), the device with "This device" under your own.
    const split = (label) => { const m = String(label || '').match(/^(.*) \((.*)\)$/); return m ? [m[1], m[2]] : [String(label || ''), '']; };
    $('sessions').innerHTML = list.map((s) => { const [name, team] = split(s.user); return `<tr data-find="${esc([name, team, s.device, s.ip].join(' ').toLowerCase())}">
      <td><div class="who"><span class="avatar" aria-hidden="true">${esc(initials(name))}</span><div><b>${esc(name)}</b>${team ? `<span>${esc(team)}</span>` : ''}</div></div></td>
      <td data-label="Device"><div class="us-device"><b>${esc(s.device)}</b>${s.current ? '<span>This device</span>' : ''}</div></td>
      <td data-label="IP address">${esc(s.ip)}</td>
      <td data-label="Logged in">${seen(s.created)}</td>
      <td data-label="Last active">${seen(s.lastSeen)}</td>
      <td>${s.current ? '<div class="actions"><span class="us-this">This device</span></div>' : s.adminOwn ? '<span class="muted" title="Only Admin logs an Admin account out.">Admin\'s own</span>' : `<div class="actions"><button class="btn btn-sm" data-end="${s.id}">Log out</button></div>`}</td>
    </tr>`; }).join('') || '<tr><td class="muted" colspan="6">No one is logged in.</td></tr>';
    narrowDevices();
  }
  // The search above the devices (board S3) narrows the rows on this page; nothing is asked of the server.
  function narrowDevices() {
    const q = $('devicesFind').value.trim().toLowerCase();
    let any = false;
    $('sessions').querySelectorAll('tr[data-find]').forEach((tr) => { const on = !q || tr.dataset.find.includes(q); tr.hidden = !on; any = any || on; });
    $('devicesNone').hidden = any || !$('sessions').querySelector('tr[data-find]');
  }
  $('devicesFind').addEventListener('input', narrowDevices);

  $('sessions').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-end]');
    if (!btn) return;
    try {
      await api(`/api/sessions/${btn.dataset.end}/end`, {});
    } catch (err) {
      message('sessionsMsg', err.message, true);
    }
    refresh();
  });

  $('endOthers').addEventListener('click', async () => {
    // The Manager's "log out everyone" leaves Admin's devices logged in (accounts.js end-others), so the question says so.
    const manager = Boolean(me && me.role === 'manager');
    const yes = await NiecUI.confirm(manager ? 'They will need to log in again. Admin accounts stay logged in.' : 'They will need to log in again.', { title: manager ? 'Log out everyone except you and Admin?' : 'Log out everyone except you?', confirmText: 'Log them out', danger: true });
    if (!yes) return;
    try {
      await api('/api/sessions/end-others', {});
      message('sessionsMsg', 'Everyone else has been logged out.');
    } catch (err) {
      message('sessionsMsg', err.message, true);
    }
    refresh();
  });

  const refresh = () => Promise.all([loadUsers(), loadSessions()]);
  api('/api/me').then((user) => { me = user; }).catch(() => {}).finally(() => {
    // Business Development is offered only while it is switched on (answer 76.7); the server refuses it otherwise.
    if (!(me && me.bdOn)) delete DEPARTMENTS.bd;
    refresh();
    const start = location.hash.slice(1);
    if (tabs.includes(start)) showTab(start);
  });
})();
