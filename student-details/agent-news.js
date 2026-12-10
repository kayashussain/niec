// The agent's bell (the owner, 10 Dec 2026, CLAUDE.md answer 80.3): what changed on the agent's own students since the person last
// looked. The server (agent-portal.js, GET /api/agent/news) sends what NIEC did lately (a task for the agent, a reply on it, a request
// done) with its time, and where each student is now. This browser keeps, in localStorage, when the person last looked and where each
// student was then; a stage move, an application, an offer, a payment, a CAS or a visa saved since then is new. Nothing about it is
// stored on the server. The count is shown on Today in the menu (header.js reads it) and on the bell of every agent page.
(function (root) {
  'use strict';
  const STEP_WORDS = [['applied', 'Application submitted'], ['offer', 'Offer received'], ['paid', 'Payment made'], ['cas', 'CAS issued'], ['visa', 'Visa received']];
  const keyOf = (who) => `sr360AgentSeen:${String(who || '')}`;
  const read = (who) => { try { const v = JSON.parse(localStorage.getItem(keyOf(who)) || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } };
  let last = null; // { who, news }

  // The new things since the person last looked, newest first, and the older ones of the last 30 days (shown greyed in the list).
  function work(who, news) {
    const seen = read(who);
    const since = seen && seen.at ? seen.at : new Date(Date.parse(news.now) - 7 * 86400000).toISOString(); // a first visit: the last week
    const fresh = []; const older = [];
    (news.events || []).forEach((e) => ((String(e.at) > since) ? fresh : older).push(e));
    if (seen && seen.steps) {
      (news.students || []).forEach((s) => {
        const was = seen.steps[s.id];
        if (!was) return; // a student added since: its first stage is no news
        if (was.stage && s.stage && was.stage !== s.stage) fresh.push({ kind: 'stage', id: `s:${s.id}:${s.stage}`, studentId: s.id, student: s.name, at: news.now, text: `Moved to ${s.stage}` });
        STEP_WORDS.forEach(([k, words]) => { if (s.steps && s.steps[k] && !(was.steps || {})[k]) fresh.push({ kind: 'step', id: `p:${s.id}:${k}`, studentId: s.id, student: s.name, at: news.now, text: words }); });
      });
    }
    fresh.sort((x, y) => String(y.at).localeCompare(String(x.at)));
    return { fresh, older };
  }
  function tell(n) {
    try { sessionStorage.setItem('sr360Unread', String(n)); } catch (e) { /* the menu asks again */ }
    root.dispatchEvent(new CustomEvent('sr360-agent-news', { detail: { count: n } }));
  }
  // Asks the server and answers { fresh, older, count }.
  async function load(who) {
    const res = await fetch('/api/agent/news', { cache: 'no-store' });
    if (!res.ok) throw new Error('The news could not be read.');
    const news = await res.json();
    // Answer 81: the students who signed up through the agent's own sign-up link (agent-sic.js) are news too.
    try {
      const su = await fetch('/api/agent/signups', { cache: 'no-store' });
      if (su.ok) news.events = [...(news.events || []), ...(((await su.json()).events) || [])].sort((x, y) => String(y.at).localeCompare(String(x.at)));
    } catch (e) { /* the rest of the news is shown */ }
    last = { who, news };
    // A first visit: where each student is now is the starting point (the last week's NIEC news still counts as new).
    if (!read(who)) {
      const steps = Object.fromEntries((news.students || []).map((s) => [s.id, { stage: s.stage, steps: s.steps }]));
      try { localStorage.setItem(keyOf(who), JSON.stringify({ at: new Date(Date.parse(news.now) - 7 * 86400000).toISOString(), steps })); } catch (e) { /* counted from the week */ }
    }
    const out = work(who, news);
    tell(out.fresh.length);
    return { ...out, count: out.fresh.length };
  }
  // The person has looked: now is "last seen", and where each student is now is remembered.
  function markSeen(who) {
    if (!last || last.who !== who) return;
    const steps = Object.fromEntries((last.news.students || []).map((s) => [s.id, { stage: s.stage, steps: s.steps }]));
    try { localStorage.setItem(keyOf(who), JSON.stringify({ at: last.news.now, steps })); } catch (e) { /* counted again next time */ }
    tell(0);
  }
  root.AgentNews = { load, markSeen, work };
  if (typeof module === 'object' && module.exports) module.exports = root.AgentNews; // the tests
}(typeof self !== 'undefined' ? self : this));
