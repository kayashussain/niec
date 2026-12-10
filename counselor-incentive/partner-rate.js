// The partner's rate beside a student's Commission % (answer 72, the owner, 10 Dec 2026). When the student's University Partner (or,
// for a direct student, the Partner University itself) has a saved commission structure for the student's intake with a rate for the
// student's university (and level, when the course says it), the Commission % cell shows "Partner rate: 15% (Sep Intake 2026)" with
// "Use this". Use this only puts the number in the cell, as if typed: Admin presses Enter to save it as usual (and is asked whether it
// is on the Net or the Gross fee, answer 67). Nothing is filled in by itself (the rule of 16 Nov 2026). An amount or tiers are shown as
// words, with no Use this. The rates come from /api/commission-structures/suggestions, which only Admin may read (answer 65).
(function () {
  let byStudent = {};
  let asked = 0;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const short = (level) => ({ Undergraduate: 'UG', Postgraduate: 'PG', 'Pre-Masters': 'Pre-Masters', Foundation: 'Foundation', 'Year One': 'Year One' }[level] || '');
  async function load() {
    const now = Date.now();
    if (now - asked < 15000) return;
    asked = now;
    try {
      const res = await fetch('/api/commission-structures/suggestions', { cache: 'no-store' });
      if (!res.ok) return;
      const j = await res.json();
      const next = (j && j.byStudent) || {};
      const changed = JSON.stringify(next) !== JSON.stringify(byStudent);
      byStudent = next;
      if (changed && typeof window.render === 'function') window.render();
    } catch (e) { /* no rate shown; nothing else depends on it */ }
  }
  // Fills the Commission % cell `td` of student `s` (after the page wrote its number). `current`: the saved Commission %. `use(value)`:
  // puts the number in the cell for Admin to save.
  function decorate(td, s, current, use) {
    load();
    const hit = s && byStudent[s.id];
    if (!hit || !hit.rates || !hit.rates.length) return;
    // An empty cell shows the words in place of its dashed box (the row stays low); typing in it works as before.
    const box = document.createElement('div');
    box.className = 'pr-hint';
    const several = hit.rates.length > 1;
    hit.rates.forEach((r) => {
      const line = document.createElement('div');
      line.className = 'pr-line';
      const lvl = several && r.level ? ` ${short(r.level) || r.level}` : '';
      const what = r.kind === 'percent' ? `${Number(r.value).toLocaleString('en-US', { maximumFractionDigits: 2 })}%` : r.commission;
      line.innerHTML = `<span class="pr-text">Partner rate: <b>${esc(what)}</b>${esc(lvl)} <span class="pr-intake">(${esc(r.intake)})</span></span>`;
      line.title = `${hit.partner}'s commission structure for ${r.intake}: ${r.university || 'every university'}${r.level ? `, ${r.level}` : ''}: ${r.commission}${r.notes ? `. ${r.notes}` : ''}`;
      if (r.kind === 'percent' && Number(r.value) > 0) {
        if (Number(current) === Number(r.value)) line.insertAdjacentHTML('beforeend', ' <span class="pr-same">in use</span>');
        else {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'pr-use';
          b.textContent = 'Use this';
          b.setAttribute('aria-label', `Use the partner rate ${r.value}% for ${s.name || 'this student'}`);
          // The grid selects a cell on mousedown and reads keys itself: the button keeps them to itself (as "on net" does).
          b.addEventListener('mousedown', (e) => e.stopPropagation());
          b.addEventListener('keydown', (e) => e.stopPropagation());
          b.addEventListener('click', (e) => { e.stopPropagation(); use(r.value); });
          line.append(' ', b);
        }
      }
      box.append(line);
    });
    td.classList.add('has-partner-rate');
    td.append(box);
  }
  window.PartnerRate = { decorate, load, reset: () => { asked = 0; } };
}());
