// An agent's student sign-up page (the owner, 10 Dec 2026, CLAUDE.md answer 81): /apply/<token>, no login. It shows the agent's name and
// a short form; the server (agent-sic.js, /api/apply/<token>) checks every field again and makes the agent's own student at Inquiry. A
// student NIEC already has is answered "Thank you" like any other, so the page never tells anyone who is in Student Recruit 360. A link
// that is off, unknown or of an agent NIEC stopped working with says "This form is closed".
(function () {
  const token = (location.pathname.match(/\/apply\/([a-f0-9]{24})\/?$/) || [])[1] || '';
  const form = document.getElementById('form');
  const msg = document.getElementById('msg');
  const send = document.getElementById('send');
  const line = document.getElementById('agentLine');
  const card = document.getElementById('card');
  const end = (title, words) => {
    const main = document.createElement('div');
    main.className = 'bk-main ap-done';
    main.innerHTML = '<div class="bk-logo"><span class="bk-mark" aria-hidden="true">SR</span><span class="bk-brand">Student Recruit 360</span></div><h1></h1><p class="bk-dim"></p>';
    main.querySelector('h1').textContent = title;
    main.querySelector('p').textContent = words;
    card.classList.add('bk-done');
    card.replaceChildren(main);
  };
  const closed = () => end('This form is closed', 'This sign-up form is not taking sign-ups at the moment. Please contact the person who gave you the link.');
  async function load() {
    if (!token) { closed(); return; }
    try {
      const res = await fetch('/api/apply/' + token, { cache: 'no-store' });
      const d = await res.json();
      if (!res.ok || d.closed) { closed(); return; }
      line.textContent = `Sign up with ${d.agent}, working with NIEC. Your counsellor at ${d.agent} contacts you.`;
      const sel = document.getElementById('intake');
      (d.intakes || []).forEach((x) => { const o = document.createElement('option'); o.textContent = x; sel.append(o); });
      form.hidden = false;
      form.first.focus();
    } catch (e) { line.textContent = 'The page did not load. Please check the connection and reload it.'; }
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '';
    const missing = [...form.querySelectorAll('input[required]')].find((i) => !String(i.value || '').trim());
    if (missing) { msg.textContent = 'Please fill in every box marked *.'; missing.focus(); return; }
    if (!form.consent.checked) { msg.textContent = 'Please tick the box to agree that we may contact you.'; form.consent.focus(); return; }
    const data = { first: form.first.value, last: form.last.value, email: form.email.value, phone: form.phone.value, intake: form.intake.value, course: form.course.value, consent: true, website: form.website.value };
    send.disabled = true;
    try {
      const res = await fetch('/api/apply/' + token, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const out = await res.json().catch(() => ({}));
      if (out.closed) { closed(); return; }
      if (!res.ok) throw new Error(out.error || 'The form could not be sent. Please try again.');
      end('Thank you', 'Your details are sent. Your counsellor will contact you soon by phone or email.');
    } catch (err) {
      msg.textContent = err.message;
      send.disabled = false;
    }
  });
  load();
})();
