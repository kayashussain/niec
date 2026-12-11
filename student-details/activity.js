// The Activity page (activity.html, Admin only): the record of every login and change, with filters.

// No file paths on the screen (the owner, 5 Dec 2026): "Saved in version-backups/2026-12-05T18..." reads as code. The words stay.
// A day kept in a change as the sheet stores it ("2026-12-07") is shown as every day in the portal, "7 Dec 2026" (night review C,
// 7 Dec 2026); only the words on the screen change, the record keeps what was saved. A moment ("2026-12-07T...") is left alone.
const ACT_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayWords = (t) => t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b(?![T:\d-])/g, (all, y, m, d) => (new Date(Date.UTC(+y, +m - 1, +d)).getUTCDate() === +d && +m >= 1 && +m <= 12 ? `${+d} ${ACT_MON[+m - 1]} ${y}` : all));
const plainLine = (t) => dayWords(String(t).replace(/^Saved in \S+\.\s*/, '').replace(/\s*\((?:version-backups|backups)\/[^)]*\)/g, '').replace(/\b(?:version-backups|backups)\/\S+/g, 'the copy').replace(/\s›\s[a-z]?[0-9a-f]{8,}(?=\s›|\s*$)/gi, ''));
// The server does the filtering and paging (see createActivityLog in shared/server-utils.js).
(function () {
  const $ = (id) => document.getElementById(id);
  const PAGE = 100;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
  // "14 Nov 2026, 2:19:40 pm", as every date in Student Recruit 360 (the day first).
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Every time and day here is Nepal's (UTC+5:45, no summer time), whatever the computer's own clock is set to (8 Dec 2026 review:
  // a laptop set to UK time showed every line, its day heading and the date filters 5 h 45 min out). The record keeps UTC.
  const NPT_MS = 345 * 60000;
  const npt = (t) => new Date((typeof t === 'number' ? t : Date.parse(t)) + NPT_MS); // read with getUTC*: the Nepal clock
  const clockOf = (d, sec) => `${d.getUTCHours() % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')}${sec ? ':' + String(d.getUTCSeconds()).padStart(2, '0') : ''} ${d.getUTCHours() < 12 ? 'am' : 'pm'}`;
  const when = (iso) => { const d = npt(iso); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${clockOf(d, true)}`; };
  let events = []; // what is on screen
  let total = 0;
  let loading = 0; // newest request wins
  let timer = null;

  // The start and the end of a day in Nepal, as the ISO times the server compares.
  const startOf = (d) => (d ? new Date(d + 'T00:00:00+05:45').toISOString() : '');
  const endOf = (d) => (d ? new Date(d + 'T23:59:59.999+05:45').toISOString() : '');
  // The day in Nepal n days ago, as a date box holds it (2026-12-08).
  const nepalDay = (n = 0) => { const d = npt(Date.now() - n * 86400000); const p = (x) => String(x).padStart(2, '0'); return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`; };

  function params(offset) {
    const p = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
    if ($('fPerson').value) p.set('account', $('fPerson').value);
    if ($('fType').value) p.set('category', $('fType').value);
    if ($('fFrom').value) p.set('from', startOf($('fFrom').value));
    if ($('fTo').value) p.set('to', endOf($('fTo').value));
    if ($('fSearch').value.trim()) p.set('q', $('fSearch').value.trim());
    return p;
  }

  // The day of a moment, as a heading: Today, Yesterday, else the date.
  const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dayKey = (t) => { const d = npt(t); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  function dayHead(iso) {
    const d = npt(iso);
    const now = Date.now();
    // Board V1: "Today · Sun 6 Dec", "Yesterday · Sat 5 Dec", then "Fri 4 Dec" (another year adds it).
    const word = dayKey(iso) === dayKey(now) ? 'Today' : dayKey(iso) === dayKey(now - 86400000) ? 'Yesterday' : '';
    const day = `${WEEKDAY[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}${d.getUTCFullYear() === npt(now).getUTCFullYear() ? '' : ' ' + d.getUTCFullYear()}`;
    return `<h3 class="ac-day">${word ? `<b>${word}</b><span class="ac-after">${day}</span>` : `<span>${day}</span>`}</h3>`;
  }
  const clock = (iso) => clockOf(npt(iso), false);
  const mark = (name) => String(name || '?').replace(/\(.*?\)/g, ' ').split(/\s+/).filter((w) => /^[A-Za-z0-9]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

  function entryHtml(e) {
    const action = String(e.action).split(' ')[0].toLowerCase();
    return `<div class="activity-entry is-${esc(e.category)}">
      <span class="ac-mark" aria-hidden="true">${esc(mark(e.account))}</span>
      <div class="ac-body">
      <div class="activity-head">
        <span class="activity-who">${esc(e.account)}</span>
        <span class="activity-action activity-${esc(action)} cat-${esc(e.category)}">${esc(e.action)}</span>
        ${e.app ? `<span class="activity-app">${esc(e.app)}</span>` : ''}
        <span class="activity-time" title="${esc(when(e.time))}">${esc(clock(e.time))}</span>
      </div>
      ${e.device && !/^unknown device$/i.test(String(e.device).trim()) ? `<div class="activity-device">${esc(e.device)}${e.ip ? ` &middot; ${esc(e.ip)}` : ''}</div>` : ''}
      ${e.note ? `<div class="activity-note">${esc(e.note)}</div>` : ''}
      ${Array.isArray(e.changes) && e.changes.length ? `<ul class="activity-changes">${e.changes.slice(0, 6).map((c) => `<li>${esc(plainLine(c))}</li>`).join('')}</ul>${e.changes.length > 6 ? `<details class="activity-more"><summary>Show ${e.changes.length - 6} more</summary><ul class="activity-changes">${e.changes.slice(6).map((c) => `<li>${esc(plainLine(c))}</li>`).join('')}</ul></details>` : ''}` : ''}
      </div>
    </div>`;
  }

  function render() {
    let day = '';
    $('list').innerHTML = events.map((e) => {
      const key = dayKey(e.time);
      const head = key === day ? '' : dayHead(e.time);
      day = key;
      return head + entryHtml(e);
    }).join('') || '<p class="muted ac-none">Nothing matches these filters.</p>';
    $('resultCount').textContent = total ? `Showing ${events.length} of ${total}` : '';
    if (events.length < total) {
      $('list').insertAdjacentHTML('beforeend', `<button class="btn activity-more" type="button" id="more">Show more (${total - events.length} older)</button>`);
      $('more').addEventListener('click', () => load(true));
    }
  }

  function summary(s) {
    $('sLogins').textContent = s.today.logins;
    $('sLoginsWeek').textContent = `${s.week.logins} in the last 7 days`;
    $('sPeople').textContent = s.today.people;
    $('sPeopleOf').textContent = peopleWithLogin == null ? '' : `of ${peopleWithLogin}`;
    $('sChanges').textContent = s.today.changes;
    $('sChangesWeek').textContent = `${s.week.changes} in the last 7 days`;
    $('sFailed').textContent = s.today.failedLogins;
    $('sFailedWeek').textContent = `${s.week.failedLogins} in the last 7 days`;
    $('failedTile').classList.toggle('alert', s.today.failedLogins > 0);
  }

  // "People active today N of M" (board V1): M is everyone with a login, read once from the Users list.
  let peopleWithLogin = null;
  fetch('/api/users', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((list) => {
    if (!Array.isArray(list)) return;
    peopleWithLogin = list.filter((u) => u.role !== 'student').length;
    if ($('sPeople').textContent !== '-') $('sPeopleOf').textContent = `of ${peopleWithLogin}`;
  }).catch(() => {});

  // The quick range that matches the dates shown is selected (board V1: "Today" when the list shows today).
  function markRange() {
    const back = nepalDay;
    const from = $('fFrom').value; const to = $('fTo').value;
    const on = !from && !to ? 'all' : to !== nepalDay(0) ? '' : from === back(0) ? 'today' : from === back(6) ? '7' : from === back(29) ? '30' : '';
    document.querySelectorAll('[data-range]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.range === on)));
  }

  async function load(more = false) {
    if (!more) markRange();
    const mine = (loading += 1);
    try {
      const res = await fetch('/api/activity?' + params(more ? events.length : 0), { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Server error ${res.status}`);
      if (mine !== loading) return;
      // Clear activity is Admin's only (answer 73): the Manager's page has no Clear button.
      if (json.canClear !== true && $('clear')) $('clear').remove();
      else if (json.canClear === true) $('clear').hidden = false;
      events = more ? events.concat(json.events) : json.events;
      total = json.total;
      summary(json.summary);
      const person = $('fPerson');
      const picked = person.value;
      person.length = 1;
      json.people.forEach((p) => person.add(new Option(p, p)));
      person.value = json.people.includes(picked) ? picked : '';
      render();
    } catch (err) {
      if (mine === loading) $('list').innerHTML = `<p class="muted">Could not load the activity: ${esc(err.message)}</p>`;
    }
  }

  const reload = () => { clearTimeout(timer); timer = setTimeout(() => load(false), 250); };
  ['fPerson', 'fType', 'fFrom', 'fTo'].forEach((id) => $(id).addEventListener('change', reload));
  $('fSearch').addEventListener('input', reload);
  $('refresh').addEventListener('click', () => load(false));

  document.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => {
    const r = b.dataset.range;
    if (r === 'all') { $('fFrom').value = ''; $('fTo').value = ''; } else {
      $('fFrom').value = nepalDay(r === 'today' ? 0 : Number(r) - 1);
      $('fTo').value = nepalDay(0);
    }
    load(false);
  }));

  // Starts the record again from zero (Admin only). The server notes who cleared it as the first entry.
  // Starts hidden; shown once the server says this is Admin (answer 73).
  $('clear').addEventListener('click', async () => {
    const yes = await NiecUI.confirm('Every record is deleted. This cannot be undone.',
      { title: 'Clear all saved activity?', confirmText: 'Clear activity', danger: true });
    if (!yes) return;
    try {
      const res = await fetch('/api/activity/clear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Server error ${res.status}`);
      $('fPerson').value = '';
      load(false);
    } catch (err) {
      $('list').innerHTML = `<p class="muted">Could not clear the activity: ${esc(err.message)}</p>`;
    }
  });

  // ---- Restore data (Admin only; the server checks again) ----
  const KIND = { daily: 'Daily backup', manual: 'Backup made by hand', 'before-restore': 'Saved before a restore' };
  const size = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const restoreSay = (text, error) => { $('restoreMsg').textContent = text || ''; $('restoreMsg').className = 'msg' + (error ? ' error' : ''); };
  async function post(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `Server error ${res.status}`);
    return json;
  }

  // The little panel under a row: what to restore, then the final button.
  function restorePanel(b, row) {
    const old = document.getElementById('restoreChoice');
    if (old) old.remove();
    const tr = el('tr'); tr.id = 'restoreChoice';
    const td = el('td'); td.colSpan = 4;
    // The backup named as its row names it ("Tue, 8 Dec 2026, daily backup 4:47 am"), not by its file name: daily-2026-12-07 is the
    // server's day (UTC), so a backup made early in the Nepal morning read as the day before (fresh eyes, 8 Dec 2026).
    const named = b.label || b.id;
    td.append(el('b', '', `Restore from ${named}`));
    const box = el('div', 'filter-row'); box.style.marginTop = '8px';
    const parts = [['students', `Students${b.counts && b.counts.students != null ? ` (${b.counts.students})` : ''}`], ['facts', `Universities${b.counts && b.counts.facts != null ? ` (${b.counts.facts})` : ''}`], ['partners', `Partner Universities${b.counts && b.counts.partners != null ? ` (${b.counts.partners})` : ''}`]];
    // Answer 81 (10 Dec 2026): the student cards (notes, applications, tasks, history, the documents list and the course links), with
    // All Students or alone. Not ticked at first: a restore of the cards is chosen on purpose.
    if (b.counts && b.counts.cards != null) parts.push(['cards', `Student cards (${b.counts.cards}): notes, applications, tasks, documents list, course links`]);
    const boxes = parts.map(([key, label]) => {
      const l = el('label'); l.style.flexDirection = 'row'; l.style.gap = '6px'; l.style.alignItems = 'center';
      const c = el('input'); c.type = 'checkbox'; c.checked = key !== 'cards'; c.value = key; c.style.width = 'auto'; c.name = 'restorePart';
      l.append(c, document.createTextNode(label));
      box.append(l);
      return c;
    });
    const go = el('button', 'btn btn-danger btn-sm', 'Restore these'); go.type = 'button';
    const cancel = el('button', 'btn btn-sm', 'Cancel'); cancel.type = 'button';
    cancel.addEventListener('click', () => tr.remove());
    go.addEventListener('click', async () => {
      const chosen = boxes.filter((c) => c.checked).map((c) => c.value);
      if (!chosen.length) { restoreSay('Tick at least one thing to restore.', true); return; }
      // Asked in plain words (answer 81): "Bring back the student cards as they were on 9 Dec 2026? Today's cards are kept aside as a copy first."
      const words = chosen.map((k) => ({ students: 'All Students', facts: 'Universities', partners: 'the Partner Universities', cards: 'the student cards' }[k]));
      const list = words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0];
      const onlyCards = chosen.length === 1 && chosen[0] === 'cards';
      const yes = await NiecUI.confirm(`Bring back ${list} as they were on ${b.day || named}? Today’s ${onlyCards ? 'cards are' : 'data is'} kept aside as a copy first.`,
        { title: 'Restore this backup?', confirmText: 'Restore', danger: true });
      if (!yes) return;
      go.disabled = true; restoreSay('Restoring...');
      try {
        const r = await post('/api/restore', { id: b.id, parts: chosen });
        tr.remove();
        restoreSay(`Restored ${r.restored.join(', ')}. Saved before: ${r.safety}. Ask everyone to refresh.`);
        NiecUI.toast('Backup restored', { type: 'success' });
        loadBackups();
      } catch (err) { restoreSay(err.message, true); go.disabled = false; }
    });
    box.append(go, cancel);
    const preview = el('div'); preview.style.marginTop = '8px'; preview.style.fontSize = '13px';
    td.append(preview);
    td.append(box);
    tr.append(td);
    row.after(tr);
    // What a restore would change, so the decision is made knowing it (the same preview as on the backup pages).
    preview.textContent = 'Checking what a restore would change...';
    window.NiecBackup.loadCompare(b.id).then((compare) => {
      preview.replaceChildren();
      if (!compare) { preview.textContent = 'Could not work out what would change.'; return; }
      ['students', 'facts', 'partners', 'cards'].forEach((key) => {
        if (key === 'cards' && !compare.cards) return; // a copy made before the cards existed
        const d = window.NiecBackup.describe(key, compare[key]);
        const line = el('div'); line.append(el('b', '', window.NiecBackup.NAMES[key][0].toUpperCase() + window.NiecBackup.NAMES[key].slice(1) + ': '), document.createTextNode(d.text));
        if (d.warn) line.style.color = 'var(--danger)';
        preview.append(line);
        if (d.names) { const n = el('div', '', d.names); n.style.color = 'var(--danger)'; n.style.marginLeft = '12px'; preview.append(n); }
      });
    });
  }

  async function loadBackups() {
    try {
      const res = await fetch('/api/restore/backups', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Server error ${res.status}`);
      const n = json.now;
      $('restoreNow').textContent = `Right now: ${n.students == null ? '?' : n.students} students, ${n.facts} universities, ${n.partners} partners.`; // board V2's words
      const body = $('backupRows');
      if (!json.backups.length) { body.replaceChildren(Object.assign(el('tr'), {})); const td = el('td', 'muted', 'No backups yet.'); td.colSpan = 4; body.firstChild.append(td); return; }
      body.replaceChildren(...json.backups.map((b) => {
        const tr = el('tr');
        // Board V2: the day in words, with what kind of backup it is and its time under it; then what it holds, its size, View and Restore.
        const d = new Date(b.createdAt);
        const dayWords = Number.isNaN(d.getTime()) ? b.id.replace(/^[a-z-]+?-(\d{4})/, '$1') : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kathmandu' }).replace(/\bSept\b/, 'Sep').replace(/^(\w+) /, '$1, ');
        const time = Number.isNaN(d.getTime()) ? '' : `, ${d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kathmandu' })}`;
        const name = el('td'); name.append(el('b', '', dayWords), el('div', 'muted', `${KIND[b.kind] || b.kind}${time}`));
        name.title = b.id;
        b.label = `${dayWords}${time ? `, ${(KIND[b.kind] || b.kind).toLowerCase()}${time.replace(/^,/, '')}` : ''}`;
        b.day = Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kathmandu' }).replace(/\bSept\b/, 'Sep'); // "9 Dec 2026" (answer 81)
        const c = b.counts;
        const num = (n) => (n == null ? '-' : Number(n).toLocaleString('en-US'));
        const holds = el('td', '', c ? `${num(c.students)} students \u00b7 ${num(c.facts)} universities \u00b7 ${num(c.partners)} partners` : 'Could not be read');
        const act = el('td'); act.style.whiteSpace = 'nowrap';
        if (c) {
          const view = el('a', 'btn btn-sm', 'View'); view.href = `/students?backup=${encodeURIComponent(b.id)}`; view.target = '_blank'; view.rel = 'noopener';
          view.title = 'Open this backup, read only, in a new tab';
          const btn = el('button', 'btn btn-sm', 'Restore'); btn.type = 'button'; btn.style.marginLeft = '6px'; btn.addEventListener('click', () => restorePanel(b, tr));
          act.append(view, btn);
        }
        tr.append(name, holds, el('td', '', size(b.bytes)), act);
        return tr;
      }));
    } catch (err) { $('backupRows').replaceChildren(Object.assign(el('tr'), {})); const td = el('td', 'muted', err.message); td.colSpan = 4; $('backupRows').firstChild.append(td); }
  }

  // The off-site copy (OFFSITE-BACKUP.md): whether it is on, when a copy last left the server, and a test (the owner, 28 Nov 2026).
  const offsiteSay = (text, error) => { $('offsiteMsg').textContent = text || ''; $('offsiteMsg').className = 'msg' + (error ? ' error' : ''); };
  const offsiteWhen = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kathmandu' }).replace(/\bSept\b/, 'Sep')} at ${d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kathmandu' })}`; };
  function showOffsite(st) {
    const p = $('offsiteState');
    if (!st || !st.enabled) {
      const pill = document.createElement('span'); // board V2: "Not switched on" as a small amber pill before the words
      pill.className = 'ac-off-pill'; pill.textContent = 'Not switched on';
      p.replaceChildren(pill, document.createTextNode(' Every backup is on this server only. Ask your developer to switch on the off-site copy.')); // board V2's words
      p.className = 'msg error';
      $('offsiteTest').disabled = true;
      return;
    }
    $('offsiteTest').disabled = false;
    const parts = [`On, to the bucket ${st.bucket}.`, st.lastOk ? `Last copy sent ${offsiteWhen(st.lastOk)}.` : 'No copy sent yet.', st.waiting ? `${st.waiting} cop${st.waiting === 1 ? 'y' : 'ies'} waiting to be sent.` : 'Every backup is sent.'];
    if (st.lastError) parts.push(`Last problem (${offsiteWhen(st.lastErrorAt)}): ${st.lastError}`);
    p.textContent = parts.join(' ');
    p.className = st.lastError && st.waiting ? 'msg error' : 'msg';
  }
  async function loadOffsite() {
    try { const res = await fetch('/api/restore/offsite', { cache: 'no-store' }); showOffsite(res.ok ? await res.json() : null); } catch (e) { $('offsiteState').textContent = 'Could not read the off-site state.'; }
  }
  $('offsiteTest').addEventListener('click', async () => {
    $('offsiteTest').disabled = true; offsiteSay('Testing...');
    try {
      const r = await post('/api/restore/offsite-test');
      showOffsite(r.status);
      if (r.ok) offsiteSay(`It works. ${r.sent ? `${r.sent} cop${r.sent === 1 ? 'y was' : 'ies were'} sent now.` : 'Nothing was waiting to be sent.'}`);
      else offsiteSay(r.error, true);
    } catch (err) { offsiteSay(err.message, true); }
    $('offsiteTest').disabled = false;
  });

  $('backupNow').addEventListener('click', async () => {
    $('backupNow').disabled = true; restoreSay('Saving...');
    try { const r = await post('/api/restore/backup-now'); restoreSay(`Saved as ${r.id}.`); loadBackups(); } catch (err) { restoreSay(err.message, true); }
    $('backupNow').disabled = false;
  });


  const freshSay = (text, error) => { $('freshMsg').textContent = text || ''; $('freshMsg').className = 'msg' + (error ? ' error' : ''); };
  $('freshCheck').addEventListener('click', async () => {
    try {
      const res = await fetch('/api/restore/fresh-start', { cache: 'no-store' }); const j = await res.json();
      if (!res.ok) throw new Error(j.error || `Server error ${res.status}`);
      const names = j.removedList.map((r) => `${r.name} (${r.why})`).join(', ');
      freshSay(`${j.kept} students stay. ${j.removed} students would be deleted${names ? ': ' + names : ''}. ${j.cards} student cards would be cleared.`);
      $('freshGo').hidden = false;
    } catch (err) { freshSay(err.message, true); }
  });
  $('freshDo').addEventListener('click', async () => {
    $('freshDo').disabled = true;
    try { const r = await post('/api/restore/fresh-start', { confirm: $('freshWords').value.trim() }); freshSay(`Done. ${r.kept} students kept, ${r.removed} deleted.`); $('freshGo').hidden = true; $('freshWords').value = ''; } catch (err) { freshSay(err.message, true); }
    $('freshDo').disabled = false;
  });

  const tabNames = ['activity', 'restore'];
  function showTab(name) {
    tabNames.forEach((t) => { $('tab-' + t).setAttribute('aria-selected', String(t === name)); $('panel-' + t).hidden = t !== name; });
    if (name === 'restore') { loadBackups(); loadOffsite(); }
    try { history.replaceState(null, '', '#' + name); } catch (e) { /* not important */ }
  }
  tabNames.forEach((t) => $('tab-' + t).addEventListener('click', () => showTab(t)));
  if (location.hash === '#restore') showTab('restore');

  load(false);
})();
