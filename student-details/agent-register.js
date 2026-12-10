// The agent company's registration page (the owner, 10 Dec 2026, CLAUDE.md answer 76.1): /agent-register, no login. The form is sent to
// /api/agent-register; the server checks every field again, keeps the request until Admin, the Manager or Business Development approves
// it, and keeps the password only as its hash. Nothing logs in before approval.
(function () {
  const form = document.getElementById('form');
  const msg = document.getElementById('msg');
  const send = document.getElementById('send');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '';
    const data = Object.fromEntries(new FormData(form).entries());
    const missing = [...form.querySelectorAll('input[required]')].find((i) => !String(i.value || '').trim());
    if (missing) { msg.textContent = 'Please fill in every box marked *.'; missing.focus(); return; }
    if (data.password !== data.password2) { msg.textContent = 'The two passwords are not the same.'; form.password2.focus(); return; }
    send.disabled = true;
    try {
      const res = await fetch('/api/agent-register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || 'The registration could not be sent. Please try again.');
      const card = form.closest('.bk-card');
      card.classList.add('bk-done');
      const main = document.createElement('div');
      main.className = 'bk-main ar-done';
      main.innerHTML = '<div class="bk-logo"><span class="bk-mark" aria-hidden="true">SR</span><span class="bk-brand">Student Recruit 360</span></div><h1>Thank you</h1>'
        + '<p class="bk-dim">Your registration is with NIEC now. Once it is approved, you can log in with the username and password you chose. NIEC will contact you.</p>'
        + '<a class="bk-go" href="/login">Go to the login page</a>';
      card.replaceChildren(main);
    } catch (err) {
      msg.textContent = err.message;
      send.disabled = false;
    }
  });
})();
