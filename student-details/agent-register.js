// The agent company's registration page (the owner, 10 Dec 2026, CLAUDE.md answer 76.1): /agent-register, no login. The form is sent to
// /api/agent-register; the server checks every field again, keeps the request until Admin, the Manager or Business Development approves
// it, and keeps the password only as its hash. Nothing logs in before approval. Answer 83: the company's legal name, its bank details,
// its logo and its business registration certificate.
(function () {
  const form = document.getElementById('form');
  const msg = document.getElementById('msg');
  const send = document.getElementById('send');
  // Answer 83: the logo (PNG, JPG or WEBP, 2 MB) and the certificate (PDF, JPG or PNG, 5 MB) go with the form. Checked here for the size
  // and the kind first; the server checks both again by what each file really is.
  const MB = 1024 * 1024;
  const FILES = {
    logo: { input: document.getElementById('arLogo'), name: document.getElementById('arLogoName'), max: 2 * MB, types: ['image/png', 'image/jpeg', 'image/webp'], words: 'The company logo needs to be a PNG, JPG or WEBP picture of at most 2 MB.' },
    certificate: { input: document.getElementById('arCert'), name: document.getElementById('arCertName'), max: 5 * MB, types: ['application/pdf', 'image/png', 'image/jpeg'], words: 'The business registration certificate needs to be a PDF, JPG or PNG file of at most 5 MB.' },
  };
  const preview = document.getElementById('arLogoPreview');
  const sizeWords = (n) => (n >= MB ? `${(n / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const problemOf = (k) => { const f = FILES[k].input.files[0]; if (!f) return ''; return f.size > FILES[k].max || (f.type && !FILES[k].types.includes(f.type)) ? FILES[k].words : ''; };
  Object.entries(FILES).forEach(([k, x]) => x.input.addEventListener('change', () => {
    const f = x.input.files[0];
    x.name.textContent = f ? `${f.name} (${sizeWords(f.size)})` : 'No file chosen';
    x.name.classList.toggle('is-chosen', Boolean(f));
    const problem = problemOf(k);
    msg.textContent = problem;
    if (k === 'logo') {
      preview.replaceChildren();
      preview.classList.remove('has-logo');
      if (f && !problem) {
        const img = document.createElement('img');
        img.alt = '';
        const url = URL.createObjectURL(f);
        img.addEventListener('load', () => URL.revokeObjectURL(url));
        img.addEventListener('error', () => { URL.revokeObjectURL(url); preview.replaceChildren(); preview.classList.remove('has-logo'); });
        img.src = url;
        preview.append(img);
        preview.classList.add('has-logo');
      }
    }
  }));
  const asData = (file) => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result || '')); r.onerror = () => reject(new Error('The file could not be read. Please choose it again.')); r.readAsDataURL(file); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '';
    const data = Object.fromEntries(new FormData(form).entries());
    const missing = [...form.querySelectorAll('input[required]:not([type="file"])')].find((i) => !String(i.value || '').trim());
    if (missing) { msg.textContent = 'Please fill in every box marked *.'; missing.focus(); return; }
    for (const k of Object.keys(FILES)) {
      if (!FILES[k].input.files[0]) { msg.textContent = k === 'logo' ? 'Please choose your company logo.' : 'Please choose your business registration certificate.'; FILES[k].input.focus(); return; }
      const problem = problemOf(k);
      if (problem) { msg.textContent = problem; FILES[k].input.focus(); return; }
    }
    if (data.password !== data.password2) { msg.textContent = 'The two passwords are not the same.'; form.password2.focus(); return; }
    send.disabled = true;
    try {
      const body = {
        company: data.company, place: data.place, website: data.website, address: data.address, owner: data.owner, email: data.email, phone: data.phone,
        username: data.username, password: data.password, password2: data.password2, homepage: data.homepage,
        bank: { holder: data.bankHolder, bank: data.bankName, branch: data.bankBranch, account: data.bankAccount, swift: data.bankSwift },
      };
      for (const k of Object.keys(FILES)) { const f = FILES[k].input.files[0]; body[k] = { name: f.name, data: await asData(f) }; }
      const res = await fetch('/api/agent-register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || 'The registration could not be sent. Please try again.');
      const card = form.closest('.bk-card');
      card.classList.add('bk-done');
      const main = document.createElement('div');
      main.className = 'bk-main ar-done';
      main.innerHTML = '<div class="bk-logo"><span class="bk-mark" aria-hidden="true">SR</span><span class="bk-brand">Student Recruit 360</span></div><h1>Thank you</h1>'
        + '<p class="bk-dim">Your registration is with NIEC now. Once it is approved, you can log in with the username and password you chose. NIEC will contact you.</p>'
        // The agent journey (round 12): the username to keep, and what the login page says meanwhile (no phone call needed to ask).
        + `<p class="bk-dim ar-keep">Your username: <b>${String(data.username || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))}</b>. Until NIEC approves the registration, the login page tells you it is still waiting.</p>`
        + '<a class="bk-go" href="/login">Go to the login page</a>';
      card.replaceChildren(main);
    } catch (err) {
      msg.textContent = err.message;
      send.disabled = false;
    }
  });
})();
