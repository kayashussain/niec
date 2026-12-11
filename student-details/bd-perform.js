// Business Development, round 2 (11 Dec 2026, proposed with answer 85; bd-api.js): three more tabs of BD's Dashboard, each from saved
// data only (decision 2), with no new stored data:
//   Funnel        per agent: students added, applied, offer, payment made, CAS received, visa received in the intake chosen, beside the
//                 intake before as it stood at the same point, and the step where the agent loses the most students;
//   Ranking       the agents ranked by visas received, then applications (internal to NIEC: the server refuses every agent login), with
//                 "No new student in 30 days" flagged;
//   Universities  the universities each agent's students go to, with counts, and across every agent (never the partner).
// Counts only: never a payment, CAS or visa day, the University Partner, a partner, NIEC's rate or the agent's share.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}` : ''; };
  async function api(url) {
    const res = await fetch(url, { cache: 'no-store' });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Something went wrong. Please try again.');
    return out;
  }
  const head = (title, words, tools = '') => `<div class="ag-head"><div><h1>${esc(title)}</h1>${words ? `<p>${esc(words)}</p>` : ''}</div>${tools ? `<div class="ag-tools">${tools}</div>` : ''}</div>`;
  const intakePick = (d) => `<label class="ag-dim bd-pick">Intake <select class="ag-input" data-bd-intake>${[['all', 'Every intake'], ...d.intakes.map((x) => [x, x])].map(([v, w]) => `<option value="${esc(v)}"${v === d.intake ? ' selected' : ''}>${esc(w)}</option>`).join('')}</select></label>`;
  const agentLink = (a) => `<a class="bd-name" href="/bd/agent?id=${esc(a.id)}"><b>${esc(a.name)}</b></a>`;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
  // The intake before, at the same point: "Sep Intake 2026 on 11 Aug 2026".
  const beforeWords = (d) => (d.prev && d.at ? `${d.prev} as it stood on ${day(d.at)}` : '');
  // The intake chosen is shared by the tabs while the page is open.
  const state = { intake: '' };
  const q = () => (state.intake ? `?intake=${encodeURIComponent(state.intake)}` : '');
  function wireIntake(view, again) {
    const s = view.querySelector('[data-bd-intake]');
    if (s) s.addEventListener('change', () => { state.intake = s.value; again(); });
  }

  // ---- Funnel ----
  async function funnel(view, opts = {}) {
    const d = await api('/api/bd/funnel' + q());
    state.intake = d.intake;
    const was = (a, k) => (a.before ? `<span class="bd-was" title="${esc(beforeWords(d))}: ${a.before[k]}">last ${a.before[k]}</span>` : '');
    const pct = (a, k) => (k !== 'added' && a.now.added ? `<span class="bd-pct">${Math.round((a.now[k] / a.now.added) * 100)}%</span>` : '');
    const cell = (a, k) => `<td class="num"><b class="bd-n">${a.now[k]}</b>${pct(a, k)}${was(a, k)}</td>`;
    const leak = (a) => (a.leak ? `<span class="bd-leak">${esc(a.leak.from)} to ${esc(a.leak.to)}</span><span class="ag-dim">${a.leak.lost} of ${a.now[stepKey(d, a.leak.from)]} lost (${a.leak.pct}%)</span>` : '<span class="ag-no">Too few students yet</span>');
    const rows = d.agents.map((a) => `<tr><td>${agentLink(a)}</td>${d.steps.map((s) => cell(a, s.key)).join('')}<td class="num">${a.now.withdrawn}</td><td class="num">${a.now.refused}</td><td>${leak(a)}</td></tr>`).join('');
    const t = { now: d.totals.now, before: d.totals.before };
    const foot = `<tr><td><b>Every agent</b></td>${d.steps.map((s) => cell(t, s.key)).join('')}<td class="num">${t.now.withdrawn}</td><td class="num">${t.now.refused}</td><td></td></tr>`;
    view.innerHTML = head(opts.title || 'Dashboard', 'Where each agent loses students: how many of its students reached each step, from saved days only (a payment is a saved payment, a visa a saved Visa Received Date).', intakePick(d))
      + (opts.tabs || '')
      + (d.prev ? `<p class="ag-sub bd-note">Grey "last" figures: ${esc(beforeWords(d))}, as far from its start as today is from ${esc(d.intake)}'s start. A step with no saved day is not counted there.</p>` : '<p class="ag-sub bd-note">Choose one intake to compare it with the intake before.</p>')
      + `<div class="ag-frame bd-funnel"><table class="ag-table"><thead><tr><th>Agent</th>${d.steps.map((s) => `<th class="num">${esc(s.label)}</th>`).join('')}<th class="num">Withdrawn</th><th class="num">Visa refused</th><th>Loses the most</th></tr></thead>`
      + `<tbody>${rows || `<tr><td colspan="${d.steps.length + 4}" class="ag-dim">No agent yet.</td></tr>`}</tbody><tfoot>${d.agents.length ? foot : ''}</tfoot></table></div>`
      + '<p class="ag-dim bd-foot">The percentage is of the students added. "Loses the most" is the step with the biggest fall, once 3 or more students reached the step before it.</p>';
    wireIntake(view, () => funnel(view, opts).catch(opts.fail));
    if (opts.after) opts.after(view);
  }
  const stepKey = (d, label) => (d.steps.find((s) => s.label === label) || {}).key;

  // ---- Ranking ----
  async function ranking(view, opts = {}) {
    const d = await api('/api/bd/ranking' + q());
    state.intake = d.intake;
    const was = (a, k, kk) => (a.before ? `<span class="bd-was" title="${esc(beforeWords(d))}">last ${a.before[kk || k]}</span>` : '');
    const quiet = (a) => (a.quiet ? `<span class="bd-flag">${a.quietDays === null ? 'No student yet' : `No new student in ${a.quietDays} days`}</span>` : `<span class="ag-dim">Newest ${esc(day(a.newestStudent))}</span>`);
    const rows = d.agents.map((a) => `<tr><td class="num bd-rank">${a.rank}</td><td>${agentLink(a)}${a.city ? `<span class="ag-dim">${esc(a.city)}</span>` : ''}</td><td class="num"><b class="bd-n">${a.visas}</b>${was(a, 'visas')}</td><td class="num"><b class="bd-n">${a.applications}</b>${was(a, 'applications', 'applied')}</td><td class="num">${a.offers}</td><td class="num">${a.students}${was(a, 'students')}</td><td>${quiet(a)}</td><td>${a.manager ? esc(a.manager) : '<span class="ag-no">None named</span>'}</td></tr>`).join('');
    view.innerHTML = head(opts.title || 'Dashboard', "NIEC's agents ranked by visas received, then applications, in the intake chosen. For NIEC only: agents never see this.", intakePick(d))
      + (opts.tabs || '')
      + (d.prev ? `<p class="ag-sub bd-note">Grey "last" figures: ${esc(beforeWords(d))}. "No new student" counts every intake.</p>` : '<p class="ag-sub bd-note">"No new student" counts every intake.</p>')
      + `<div class="ag-frame bd-rankt"><table class="ag-table"><thead><tr><th class="num">Rank</th><th>Agent</th><th class="num" title="A saved Visa Received Date">Visas received</th><th class="num" title="Applications with a saved day or answer">Applications</th><th class="num">Offers</th><th class="num">Students</th><th>New students</th><th>Account manager</th></tr></thead>`
      + `<tbody>${rows || '<tr><td colspan="8" class="ag-dim">No agent yet.</td></tr>'}</tbody></table></div>`;
    wireIntake(view, () => ranking(view, opts).catch(opts.fail));
    if (opts.after) opts.after(view);
  }

  // ---- Universities ----
  async function universities(view, opts = {}) {
    const d = await api('/api/bd/universities' + q());
    state.intake = d.intake;
    const uniTable = (list) => `<table class="ag-table bd-small"><thead><tr><th>University</th><th class="num">Students</th><th class="num">Applied</th><th class="num">Offers</th><th class="num" title="A saved Visa Received Date, at the student's University Name">Visa received</th></tr></thead><tbody>${list.map((u) => `<tr><td>${esc(u.name)}</td><td class="num">${u.students}</td><td class="num">${u.applied}</td><td class="num">${u.offers}</td><td class="num">${u.visas}</td></tr>`).join('')}</tbody></table>`;
    const card = (a) => `<section class="ag-card bd-uni"><div class="bd-card-head"><h2>${agentLink(a)}</h2><span class="ag-dim">${plural(a.students, 'student')}, ${plural(a.universities.length, 'university', 'universities')}</span></div>`
      + (a.universities.length ? uniTable(a.universities) : '<p class="ag-empty">No university chosen yet.</p>') + '</section>';
    view.innerHTML = head(opts.title || 'Dashboard', "The universities the agents' students go to, so you know which universities to push with each agent. A student counts once per university.", intakePick(d))
      + (opts.tabs || '')
      + `<section class="ag-card bd-uni"><div class="bd-card-head"><h2>Across every agent</h2><span class="ag-dim">${plural(d.overall.length, 'university', 'universities')}</span></div>`
      + (d.overall.length ? `<table class="ag-table bd-small"><thead><tr><th>University</th><th class="num">Students</th><th class="num">Agents</th></tr></thead><tbody>${d.overall.map((u) => `<tr><td>${esc(u.name)}</td><td class="num">${u.students}</td><td class="num">${u.agents}</td></tr>`).join('')}</tbody></table>` : '<p class="ag-empty">No university chosen yet.</p>')
      + '</section>'
      + `<div class="bd-uni-grid">${d.agents.map(card).join('')}</div>`;
    wireIntake(view, () => universities(view, opts).catch(opts.fail));
    if (opts.after) opts.after(view);
  }

  window.BdPerform = { funnel, ranking, universities, state };
})();
