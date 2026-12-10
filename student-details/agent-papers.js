// An agent's bank details and registration documents as the pages draw them (the owner, 10 Dec 2026, CLAUDE.md answer 83): in the
// registration requests box and on the agent's side panel (Admin and the Manager: the account number hidden behind an eye, with copy,
// as the How to apply password), and on the agent owner's "Your company" (the account number masked but for its last 4 characters,
// read only). Every value is put in as text, never as HTML. The server decides who receives what (agent-portal.js).
(function () {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
  const ICON = {
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>',
    eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  };
  const say = (m, type = 'success') => { if (window.NiecUI) window.NiecUI.toast(m, { type }); };
  const iconBtn = (icon, label, onClick) => { const b = el('button', 'bp-icon agp-icon'); b.type = 'button'; b.innerHTML = ICON[icon]; b.title = label; b.setAttribute('aria-label', label); b.addEventListener('click', onClick); return b; };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (iso) => { const d = new Date(iso || ''); return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
  const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);

  // The bank details as a list of label and value. `bank.account` (Admin and the Manager) is shown behind dots with an eye and copy;
  // without it, `bank.masked` (or the owner's `account`, already masked by the server) is shown as it is.
  function bank(b, { open = false } = {}) {
    const dl = el('dl', 'agp-kv');
    if (!b) { const p = el('p', 'agp-none', 'No bank details yet.'); return p; }
    const row = (label, ...value) => { dl.append(el('dt', '', label)); const dd = el('dd'); dd.append(...value); dl.append(dd); };
    row('Account holder', b.holder || '');
    row('Bank', b.bank || '');
    row('Branch', b.branch || '');
    if (open && typeof b.account === 'string' && b.account) {
      const dots = '•'.repeat(10);
      const shown = el('span', 'agp-account', dots);
      const peek = iconBtn('eye', 'Show the account number', () => {
        const showing = shown.textContent !== dots;
        shown.textContent = showing ? dots : b.account;
        peek.classList.toggle('is-on', !showing);
        peek.title = showing ? 'Show the account number' : 'Hide the account number';
        peek.setAttribute('aria-label', peek.title);
      });
      const copy = iconBtn('copy', 'Copy the account number', async () => { try { await navigator.clipboard.writeText(b.account); say('Account number copied'); } catch (e) { say('Could not copy the account number', 'error'); } });
      const line = el('span', 'agp-line'); line.append(shown, peek, copy);
      row('Account number', line);
    } else if (open && b.account === null) {
      row('Account number', el('span', 'agp-none', 'Kept sealed; the key to open it is missing on this server.'));
    } else {
      row('Account number', el('span', 'agp-account', b.masked || b.account || ''));
    }
    row('SWIFT / BIC', b.swift ? b.swift : el('span', 'agp-none', 'None'));
    return dl;
  }

  // One document line: a small preview (the logo), its name and when, then View and Download.
  function doc(label, f, url, { logo = false, note = '' } = {}) {
    const li = el('div', 'agp-doc');
    if (logo) { const m = el('span', 'agp-logo'); if (f) { const img = el('img'); img.alt = ''; img.decoding = 'async'; img.src = url; img.addEventListener('error', () => img.remove()); m.append(img); } li.append(m); }
    const words = el('div', 'agp-doc-words');
    words.append(el('b', '', label));
    if (f) words.append(el('small', '', [f.name, f.size ? size(f.size) : '', f.at ? `added ${day(f.at)}${f.by ? ` by ${f.by}` : ''}` : '', note].filter(Boolean).join(' · ')));
    else words.append(el('small', 'agp-none', 'Not added yet.'));
    li.append(words);
    if (f) {
      const acts = el('span', 'agp-doc-acts');
      const view = el('a', 'agp-btn', 'View'); view.href = url; view.target = '_blank'; view.rel = 'noopener noreferrer';
      const down = el('a', 'agp-btn', 'Download'); down.href = url + (url.includes('?') ? '&' : '?') + 'download=1';
      acts.append(view, down);
      li.append(acts);
    }
    return li;
  }
  window.AgentPapers = { bank, doc, day, size, el };
})();
