// Business Development's All Students (round 2, 11 Dec 2026, proposed with answer 85; bd-api.js GET /api/bd/students): an Agent choice
// (every agent's students of the intake shown, counted the same way as BD's Dashboard: the agent the student belongs to, not only a
// Student Source detail) and a quick filter "Waiting on the agent": the students with an open task NIEC gave the agent or a required
// Application document the agent has not sent (the agent's own "Waiting on you", agent-shared.js), so BD knows whom to chase.
// Only filters what the sheet shows; nothing is written. app.js calls start() for a Business Development login only.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const state = { started: false, data: null, agent: '', waiting: false, key: '' };
  let sel = null; let btn = null; let line = null;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
  const info = (row) => (state.data && row && state.data.rows[row._id]) || null;
  const waits = (x) => Boolean(x && (x.tasks || (x.docs && x.docs.length)));
  const refilter = () => document.dispatchEvent(new CustomEvent('bd:filter'));

  function on() { return state.started && Boolean(state.data) && (Boolean(state.agent) || state.waiting); }
  function keep(row) {
    const x = info(row);
    if (state.agent && (!x || x.agent !== state.agent)) return false;
    if (state.waiting && !waits(x)) return false;
    return true;
  }
  // The counts of the intake shown (app.js passes the active sheet's rows before it filters them).
  function sync(rows) {
    if (!state.started || !state.data || !sel) return;
    const list = (rows || []).filter((r) => r && info(r));
    const key = `${list.map((r) => r._id).join(',')}|${state.agent}|${state.waiting}`;
    if (key === state.key) return;
    state.key = key;
    const per = new Map();
    list.forEach((r) => { const x = info(r); per.set(x.agent, (per.get(x.agent) || 0) + 1); });
    const opts = [`<option value="">Agent: every agent (${list.length})</option>`]
      .concat(state.data.agents.filter((a) => per.get(a.id) || a.id === state.agent || a.status !== 'Ended').map((a) => `<option value="${esc(a.id)}"${a.id === state.agent ? ' selected' : ''}>${esc(a.name)} (${per.get(a.id) || 0})</option>`));
    sel.innerHTML = opts.join('');
    sel.value = state.agent;
    const mine = list.filter((r) => !state.agent || info(r).agent === state.agent);
    const w = mine.filter((r) => waits(info(r)));
    btn.querySelector('.bd-w-n').textContent = String(w.length);
    btn.setAttribute('aria-pressed', String(state.waiting));
    btn.classList.toggle('is-on', state.waiting);
    if (state.waiting) {
      const tasks = w.reduce((n, r) => n + (info(r).tasks || 0), 0);
      const docs = w.filter((r) => (info(r).docs || []).length).length;
      line.innerHTML = w.length
        ? `<b>${plural(w.length, 'student')} ${w.length === 1 ? 'waits' : 'wait'} on ${state.agent ? 'the agent' : 'their agent'}</b>: ${plural(tasks, 'open task')} given to the agent, ${plural(docs, 'student')} with Application documents not sent. Open a student to see what is missing, then call the agent.`
        : '<b>Nothing waits on the agents</b> in this intake: every task to an agent is answered and the documents are in.';
      line.hidden = false;
    } else line.hidden = true;
  }
  async function load() {
    const res = await fetch('/api/bd/students', { cache: 'no-store' });
    if (!res.ok) return;
    state.data = await res.json();
    state.key = '';
    refilter();
  }
  function start() {
    if (state.started) return;
    const anchor = document.getElementById('cameFrom');
    if (!anchor) return;
    state.started = true;
    sel = document.createElement('select');
    sel.id = 'bdAgent';
    sel.className = 'came-from bd-agent-pick';
    sel.setAttribute('aria-label', 'Agent: show the students of one agent');
    sel.title = "Show only one agent's students";
    sel.innerHTML = '<option value="">Agent: every agent</option>';
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'bdWaiting';
    btn.className = 'btn as-btn bd-waiting';
    btn.setAttribute('aria-pressed', 'false');
    btn.title = 'Show only the students waiting on their agent: an open task given to the agent, or Application documents not sent';
    btn.innerHTML = 'Waiting on the agent <span class="bd-w-n">0</span>';
    anchor.after(sel, btn);
    line = document.createElement('p');
    line.id = 'bdWaitLine';
    line.className = 'bd-wait-line';
    line.setAttribute('role', 'status');
    line.hidden = true;
    const bar = anchor.closest('.as-find');
    (bar && bar.parentElement ? bar.parentElement : anchor.parentElement).after(line);
    sel.addEventListener('change', () => { state.agent = sel.value; state.key = ''; refilter(); });
    btn.addEventListener('click', () => { state.waiting = !state.waiting; state.key = ''; refilter(); });
    load().catch(() => {});
    // The tasks and documents change while the page is open: read again when the person comes back to the tab.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load().catch(() => {}); });
  }
  window.BdStudents = { start, on, keep, sync, state };
})();
