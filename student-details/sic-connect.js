// Study Info Centre's connection, on its partner page (Partners, B2B partners, Study Info Centre, Contacts and login), for Admin and the
// Manager (proposed answer 99; the server side is sic-reader.js). Study Info Centre signs in a new device only after a 6-character code
// it emails to the login's own inbox, and only from the address that asked, so the server signs in and the code is typed here:
//   Not connected   "Connect Study Info Centre": the server signs in with the login on the card.
//   Code            "Enter the 6-character code Study Info Centre emailed to <email>", Verify; "Ask for a new code" (at most once a minute).
//   Connected       since when and by whom, the last reading (courses per intake), Disconnect (asked first).
// Nothing is read before it is connected; once it is, its weekly reading and Read now (Universities, Data readings) read it (sic-refresh.js).
(function () {
  const { el, api, field } = window.Portal;
  const isSic = (p) => Boolean(p && (/study\s*info\s*cent(re|er)/i.test(String(p.name || '')) || /(^|\/\/|\.)agentsic\.com/i.test(String(p.applyPortal || ''))));
  const when = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kathmandu' }); };
  const btn = (cls, label, onClick) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', onClick); return b; };

  function section() {
    const s = el('section', 'bp-panel sic-connect');
    const hd = el('div', 'bp-panel-head');
    hd.append(el('h3', '', 'Study Info Centre connection'));
    const body = el('div', 'sic-body');
    const msg = el('p', 'sic-msg');
    msg.setAttribute('role', 'alert');
    msg.hidden = true;
    s.append(hd, body, msg);
    let timer = null;
    const say = (text, bad = true) => { msg.textContent = text || ''; msg.hidden = !text; msg.classList.toggle('is-bad', Boolean(bad)); };
    const busy = (b, on, words) => { b.disabled = on; if (words) b.textContent = words; };

    async function draw(st, keepMsg = false) {
      clearInterval(timer);
      if (!keepMsg) say('');
      body.replaceChildren();
      const pill = el('span', `sic-pill is-${st.state}`, st.state === 'connected' ? 'Connected' : st.state === 'code' ? 'Waiting for the code' : 'Not connected');
      body.append(pill);
      if (st.state === 'connected') {
        body.append(el('p', 'sic-line', `Connected${st.connectedAt ? ` on ${when(st.connectedAt)}` : ''}${st.connectedBy ? ` by ${st.connectedBy}` : ''}. Read once a week into Universities, and at once with Read now (Universities, Data readings, Study Info Centre reading). Only the course search is read; nothing is applied for or changed at Study Info Centre.`));
        const r = st.lastRead;
        if (r && r.at) {
          const per = Object.entries(r.byIntake || {}).map(([k, v]) => `${k} ${Number(v).toLocaleString('en-GB')}`).join(', ');
          body.append(el('p', 'sic-line', `Last read ${when(r.at)}: ${Number(r.courses || 0).toLocaleString('en-GB')} UK courses of ${r.universities || 0} universities${per ? ` (${per})` : ''}; ${r.matched || 0} ${r.matched === 1 ? 'is' : 'are'} in Universities, ${r.unmatched || 0} ${r.unmatched === 1 ? 'is' : 'are'} not.`));
        } else body.append(el('p', 'sic-line sic-muted', 'Not read yet: it is read within half an hour, or press Read now in Universities, Data readings.'));
        if (st.problem) body.append(el('p', 'sic-line sic-warn', st.problem));
        const off = btn('btn', 'Disconnect', async () => {
          const yes = window.NiecUI ? await window.NiecUI.confirm('Disconnect Study Info Centre? Its courses are no longer read until you connect it again (Study Info Centre may then email a new code). Nothing in Universities is removed.', { title: 'Disconnect Study Info Centre', confirmText: 'Disconnect', danger: true }) : true;
          if (!yes) return;
          busy(off, true);
          try { draw(await api('/api/sic/disconnect', {})); } catch (e) { say(e.message); busy(off, false); }
        });
        const row = el('div', 'sic-actions'); row.append(off); body.append(row);
        return;
      }
      if (st.state === 'code') {
        body.append(el('p', 'sic-line sic-strong', `Enter the 6-character code Study Info Centre emailed to ${st.codeEmail || st.email}.`));
        body.append(el('p', 'sic-line sic-muted', `The code lasts 15 minutes${st.codeExpiresAt ? ` (until ${when(st.codeExpiresAt)})` : ''}. Type it here only: this server sends it to Study Info Centre from the same place that asked.`));
        const f = field('Code (6 characters)', { max: 6 });
        f.input.classList.add('sic-code');
        f.input.autocomplete = 'one-time-code';
        f.input.spellcheck = false;
        const verify = btn('btn btn-primary', 'Verify', async () => {
          const code = f.input.value.replace(/[\s-]/g, '').toUpperCase();
          if (!/^[A-Z0-9]{6}$/.test(code)) { say('The code is 6 letters or numbers, as in the email from Study Info Centre.'); f.input.focus(); return; }
          busy(verify, true, 'Verifying...');
          try { const s2 = await api('/api/sic/verify', { code }); draw(s2); say('Connected. Study Info Centre is read within half an hour, or press Read now in Universities, Data readings.', false); } catch (e) { busy(verify, false, 'Verify'); say(e.message); }
        });
        f.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); verify.click(); } });
        const again = btn('btn', 'Ask for a new code', () => ask(again));
        const row = el('div', 'sic-actions sic-code-row'); row.append(f.wrap, verify, again); body.append(row);
        countdown(again, st.askAgainIn);
        setTimeout(() => f.input.focus(), 0);
        return;
      }
      // Connected before, but the last reading was asked for a new code (or another fault): said first, with the way back.
      if (st.problem) body.append(el('p', 'sic-line sic-warn', `Last reading: ${st.problem}`));
      else body.append(el('p', 'sic-line', 'Not read yet. Study Info Centre asks for a code it emails the first time this server signs in, so its courses are read only after you connect it here.'));
      if (!st.login) {
        body.append(el('p', 'sic-line sic-warn', 'Enter the portal username and password in How to submit first (Edit), then connect.'));
        return;
      }
      body.append(el('p', 'sic-line sic-muted', `The server signs in with the login above (${st.email}). If Study Info Centre asks, it emails a 6-character code to that address, and this box asks for it.`));
      const go = btn('btn btn-primary', 'Connect Study Info Centre', () => ask(go));
      const row = el('div', 'sic-actions'); row.append(go); body.append(row);
      countdown(go, st.askAgainIn);
    }
    // At most one sign-in a minute (each one emails a new code): the button waits and says how long.
    function countdown(b, secs) {
      const words = b.textContent;
      let left = Number(secs) || 0;
      if (left <= 0) return;
      const tick = () => { if (left <= 0) { clearInterval(timer); b.disabled = false; b.textContent = words; return; } b.disabled = true; b.textContent = `${words} (${left} s)`; left -= 1; };
      tick();
      timer = setInterval(tick, 1000);
    }
    async function ask(b) {
      const words = b.textContent;
      busy(b, true, 'Asking Study Info Centre...');
      try {
        const st = await api('/api/sic/connect', {});
        await draw(st);
        if (st.state === 'connected') say('Connected. Study Info Centre is read within half an hour, or press Read now in Universities, Data readings.', false);
        else say(`Study Info Centre emailed a code to ${st.codeEmail || st.email}.`, false);
      } catch (e) {
        busy(b, false, words);
        say(e.message);
      }
    }
    api('/api/sic/status').then((st) => draw(st)).catch((e) => { body.replaceChildren(); say(e.message); });
    return s;
  }

  window.SicConnect = { isSic, section };
}());
