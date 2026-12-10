// "Waiting on you" on an agent's Today and Dashboard (round 2 of the agent portal, AGENT-PORTAL-RESEARCH.md idea 3): how many of the
// agent's students wait on the agent itself, from what is saved only: an open task NIEC gave the agent, or a required Application
// document type still empty while the application is being made (agent-shared.js waitingOnYou). The number is red only above zero; a
// press lists the students, each opening its card. Nothing is written, nothing is sent (decisions 2 and 3, answer 8).
(function () {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  function box(w, opts = {}) {
    const data = w && Array.isArray(w.students) ? w : { count: 0, tasks: 0, students: [] };
    // An agent with no students yet (round 5): the first step, never a row of zeros with nothing to do.
    if (data.total === 0) return firstStep(opts);
    const sec = el('section', `aw-box${opts.wide ? ' is-wide' : ''}${data.count ? ' has-some' : ''}`);
    sec.setAttribute('aria-label', 'Waiting on you');
    const head = el('div', 'aw-head');
    const words = el('div', 'aw-words');
    words.append(el('h2', 'aw-title', 'Waiting on you'));
    const n = el('span', `aw-n${data.count ? ' is-red' : ''}`, String(data.count));
    const line = el('p', 'aw-line', data.count
      ? `${plural(data.count, 'student needs', 'students need')} something from you${data.tasks ? `: ${plural(data.tasks, 'task', 'tasks')} from NIEC` : ''}${data.students.some((s) => s.docs.length) ? `${data.tasks ? ',' : ':'} documents to upload` : ''}.`
      : 'Nothing waits on you: every task from NIEC is answered and the documents are in.');
    words.append(line);
    head.append(n, words);
    sec.append(head);
    if (!data.count) return sec;
    const btn = el('button', 'aw-toggle', 'Show them');
    btn.type = 'button';
    btn.setAttribute('aria-expanded', 'false');
    const list = el('ul', 'aw-list');
    list.hidden = true;
    data.students.forEach((s) => {
      const li = el('li', 'aw-row');
      const a = el('a', 'aw-name', s.name);
      a.href = '/student?id=' + encodeURIComponent(s.id);
      const top = el('div', 'aw-row-top');
      top.append(a, el('span', 'aw-row-sub', [s.stage, s.intake].filter(Boolean).join(' · ')));
      li.append(top);
      const why = el('ul', 'aw-why');
      if (s.tasks) why.append(el('li', '', `${plural(s.tasks, 'task', 'tasks')} from NIEC to answer`));
      if (s.docs.length) why.append(el('li', '', `Documents to upload: ${s.docs.join(', ')}`));
      li.append(why);
      list.append(li);
    });
    btn.addEventListener('click', () => {
      list.hidden = !list.hidden;
      btn.setAttribute('aria-expanded', String(!list.hidden));
      btn.textContent = list.hidden ? 'Show them' : 'Hide them';
    });
    head.append(btn);
    sec.append(list);
    return sec;
  }

  // "No students yet": what to do first, with the button that does it (All Students opens Add student).
  function firstStep(opts = {}) {
    const sec = el('section', `aw-box aw-first${opts.wide ? ' is-wide' : ''}`);
    sec.setAttribute('aria-label', 'Your first student');
    const words = el('div', 'aw-words');
    words.append(el('h2', 'aw-title', 'No students yet'), el('p', 'aw-line', 'Start with Add student. Then, on the student card: Find course and Shortlist, upload the documents, and Request application submission.'));
    const go = el('a', 'aw-go', 'Add student');
    go.href = '/students?add=1';
    const head = el('div', 'aw-head');
    head.append(words, go);
    sec.append(head);
    return sec;
  }

  // "Closing soon" (round 6, AGENT-PORTAL-RESEARCH.md idea 7): the apply-by dates Universities knows for the agent's own students'
  // waiting courses, in the next 21 days, soonest first (agent-closing.js). Nothing is drawn when there is nothing.
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayOf = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1]}` : ''; };
  const leftWords = (n) => (n === 0 ? 'today' : n === 1 ? '1 day' : `${n} days`);
  function closing(list, opts = {}) {
    const rows = Array.isArray(list) ? list.filter((x) => x && x.id && x.applyBy && typeof x.days === 'number' && x.days >= 0) : [];
    if (!rows.length) return null;
    const sec = el('section', `aw-box aw-closing${opts.wide ? ' is-wide' : ''}`);
    sec.setAttribute('aria-label', 'Closing soon');
    const head = el('div', 'aw-head');
    const words = el('div', 'aw-words');
    words.append(el('h2', 'aw-title', 'Closing soon'), el('p', 'aw-line', "Apply-by dates in the next 21 days for your students' courses, soonest first."));
    head.append(words);
    sec.append(head);
    const ul = el('ul', 'aw-close-list');
    rows.forEach((x) => {
      const li = el('li', `aw-close${x.days <= 7 ? ' is-near' : ''}`);
      const what = el('span', 'aw-close-what', `${[x.university, x.course].filter(Boolean).join(', ')}: `);
      const when = el('b', 'aw-close-when', `apply by ${dayOf(x.applyBy)} (${leftWords(x.days)}).`);
      const a = el('a', 'aw-name aw-close-who', x.student);
      a.href = '/student?id=' + encodeURIComponent(x.id);
      li.append(what, when, document.createTextNode(' '), a);
      ul.append(li);
    });
    sec.append(ul);
    return sec;
  }

  window.AgentWaiting = { box, firstStep, closing };
})();
