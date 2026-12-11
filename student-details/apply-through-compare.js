// Apply through, compared (answer 87 C, the owner, 11 Dec 2026): every university and international college on Apply through, one row
// each, with one column per B2B partner (and agent) that offers universities and one "Direct" column for a place's own route (its own
// agreement, Oxford International or Navitas). Each cell is that partner's commission for the intake chosen, read from its saved
// commission structure (answers 72, 74, 75, 79), exactly as the partner's own Commission table draws it: the rate helpers are
// commission-structure-page.js's own (familiesOf, rateView, unitOf through rateView), loaded here once, so a figure is never read two ways.
//
//   GET /api/apply-through/compare?intake=<name>   Admin and the Manager only (partnerAccess applyThrough 'full'); 403 for everyone else.
//
// The answer, for the intake asked (else the season worked now, else the newest intake with a table, answer 79):
//   { intake, intakes, levels, columns: [{ key, name, short, kind }], rows: [{ id, name, type, chosen, changedBy, changedAt, levels,
//     offeredBy, better: { '<level>': true }, cells: { <key>: { partner, offered, via?, v: { '<level>': summary } } } }], stats }
// Level '' is "All levels (range)"; the other keys are the level families found in that intake's tables. A summary is
//   { t: 'none' }                                     the partner offers the place but has no rate for it (or for that level)
//   { t: 'range', text, parts, title, best? }         every rate as a range per unit ("12% to 15%", "£1,500 to £3,000"), tiers by their rates
//   { t: 'one', shape, text, steps?, fixed?, rest?, title, best? }   one level chosen and one rate: the rate, the amount or the tier ladder
//   { t: 'text', text, title }                        written in words only (not compared)
// The best rate of a row is marked (best: true) only when its rated cells are in one unit (all percentages, or all amounts in one
// currency): the highest top rate, then the highest lowest rate; ties are all marked. Mixed units: none is marked. Nothing is stored.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const UniNames = require('./uni-names');
const IntakeWindow = require('./intake-window');
const { partnerName, samePartner, squash } = require('./partner-names');
const { cleanStructures, intakeKey } = require('./commission-structure');

// The commission view of the partner's page, the very code the browser runs (display helpers only; no page or DOM is touched).
let VIEW = null;
function view() {
  if (VIEW) return VIEW;
  const code = fs.readFileSync(path.join(__dirname, 'commission-structure-page.js'), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { filename: 'commission-structure-page.js' });
  const v = sandbox.window.CommissionStructure && sandbox.window.CommissionStructure.view;
  if (!v || !v.rateView || !v.familiesOf) throw new Error('The commission view could not be read.');
  VIEW = v;
  return VIEW;
}

const FAMS = ['Undergraduate', 'Postgraduate', 'Foundation', 'Year One', 'Pre-Masters'];
const SYMBOL = { GBP: '£', USD: '$', EUR: '€' };
const money = (v, cur) => { const n = Number(v).toLocaleString('en-GB', { maximumFractionDigits: 2 }); const c = cur || 'GBP'; return SYMBOL[c] ? `${SYMBOL[c]}${n}` : `${c} ${n}`; };
const pct = (v) => `${Number(v).toLocaleString('en-GB', { maximumFractionDigits: 2 })}%`;
const span = (xs, f) => { const lo = Math.min(...xs); const hi = Math.max(...xs); return lo === hi ? f(lo) : `${f(lo)} to ${f(hi)}`; };
const CUR_OF = [[/£|GBP/i, 'GBP'], [/USD|\$/i, 'USD'], [/EUR|€/i, 'EUR'], [/AUD/i, 'AUD'], [/CAD/i, 'CAD'], [/NZD/i, 'NZD']];

// A short column heading: "Real Dreams Educational Consultancy" -> "Real Dreams", "Nissus International Education Foundation" -> "Nissus".
function shortName(name) {
  const s = String(name || '').replace(/\s+(International\s+)?(Educational|Education)\s+(Consultancy|Consultants|Foundation|Services|Group)\b.*$/i, '').replace(/\s+(Consultancy|Pvt\.?\s*Ltd\.?|Private Limited|Ltd\.?)$/i, '').trim();
  return s || String(name || '');
}

// The names a partner's table row may mean, by the one-name rule (uni-names.js) on each: a place through a college names that college
// ("Swansea University (via The College, Swansea University)" is The College, Swansea University, never the university itself); a
// place written with a dash and its town ("Northumbria University- Newcastle", "Heriot-Watt University - United Kingdom (Edinburgh)")
// is also read without them. Only for finding the row on Apply through: nothing stored is renamed.
function tries(name) {
  const t = String(name || '').trim();
  const via = /\(\s*via\s+([^)]+)\)/i.exec(t);
  if (via) return [via[1].trim()];
  const bare = t.replace(/\s*-\s+.*$/, '').trim();
  return bare && bare !== t ? [t, bare] : [t];
}

// The numbers of one rate: { pct: [..], amt: { GBP: [..] }, text } (a ladder gives each of its tier rates).
function numbersOf(rv, unit, commission) {
  const out = { pct: [], amt: {}, text: '' };
  const addAmt = (cur, v) => { (out.amt[cur] = out.amt[cur] || []).push(v); };
  if (rv.kind === 'ladder') {
    rv.steps.forEach((s) => {
      const n = Number(String(s.rate).replace(/[^\d.]/g, ''));
      if (!(n > 0)) return;
      if (/%/.test(s.rate)) out.pct.push(n); else addAmt((CUR_OF.find(([re]) => re.test(s.rate)) || [null, 'GBP'])[1], n);
    });
  } else if (unit.kind === 'percent' && typeof unit.value === 'number') out.pct.push(unit.value);
  else if (unit.kind === 'amount' && typeof unit.value === 'number') addAmt(unit.currency || 'GBP', unit.value);
  if (!out.pct.length && !Object.keys(out.amt).length) out.text = String(commission || '');
  return out;
}

// One cell's summary for the rates shown (`recs`), `one`: a single level was chosen.
function summary(recs, one) {
  if (!recs.length) return { t: 'none' };
  const title = recs.map((x) => `${x.r.level || 'All levels'}: ${x.r.commission}${x.r.notes ? ` (${x.r.notes})` : ''}`).join('\n');
  if (one && recs.length === 1) {
    const x = recs[0];
    const rv = x.rv;
    if (rv.kind === 'ladder') return { t: 'one', shape: 'ladder', steps: rv.steps, text: rv.steps.map((s) => `${s.who} ${s.rate}`).join(', '), rest: rv.rest || '', title, cmp: cmpOf([x]) };
    if (rv.kind === 'percent' || rv.kind === 'amount') return { t: 'one', shape: rv.kind, text: rv.main, ...(rv.kind === 'amount' ? { fixed: true } : {}), rest: rv.rest || '', title, cmp: cmpOf([x]) };
    return { t: 'text', text: x.r.commission, title };
  }
  const pcts = recs.flatMap((x) => x.n.pct);
  const amts = {};
  recs.forEach((x) => Object.entries(x.n.amt).forEach(([c, vs]) => { amts[c] = [...(amts[c] || []), ...vs]; }));
  const parts = [];
  if (pcts.length) parts.push(span(pcts, pct));
  Object.entries(amts).forEach(([c, vs]) => parts.push(span(vs, (v) => money(v, c))));
  if (!parts.length) return { t: 'text', text: recs[0].r.commission, title };
  return { t: 'range', text: parts.join(' · '), parts, title, cmp: cmpOf(recs) };
}
// What a cell is compared by: its one unit with its lowest and highest number, or null when it holds two units (or none).
function cmpOf(recs) {
  const pcts = recs.flatMap((x) => x.n.pct);
  const amts = {};
  recs.forEach((x) => Object.entries(x.n.amt).forEach(([c, vs]) => { amts[c] = [...(amts[c] || []), ...vs]; }));
  const units = [...(pcts.length ? ['%'] : []), ...Object.keys(amts)];
  if (units.length !== 1) return units.length ? { mixed: true } : null;
  const xs = units[0] === '%' ? pcts : amts[units[0]];
  return { unit: units[0], lo: Math.min(...xs), hi: Math.max(...xs) };
}

function createApplyThroughCompare({ applyThrough, b2b, direct, agents, facts, now = () => new Date() }) {
  function matrix(intakeAsked) {
    const V = view();
    const b2bCards = b2b.all();
    const directCards = direct.all();
    const agentCards = agents ? agents.all() : [];
    const entries = applyThrough.choices();
    // The intakes with a saved table (any partner), in order; the one asked, else the season worked now, else the newest.
    const byKey = new Map();
    [...b2bCards, ...directCards].forEach((c) => cleanStructures(c.commissionStructures).forEach((e) => { if (e.rows.length && !byKey.has(intakeKey(e.intake))) byKey.set(intakeKey(e.intake), e.intake); }));
    const intakes = [...byKey.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, n]) => n);
    let intake = '';
    if (intakeAsked) {
      intake = intakes.find((n) => intakeKey(n) === intakeKey(intakeAsked)) || '';
      if (!intake) return { error: `There is no commission table for "${intakeAsked}".` };
    } else if (intakes.length) {
      const worked = IntakeWindow.workedSheet(intakes.map((name) => ({ name })), now());
      intake = worked ? worked.name : intakes[intakes.length - 1];
    }
    const tableOf = (card) => (card && intake ? (cleanStructures(card.commissionStructures).find((e) => intakeKey(e.intake) === intakeKey(intake)) || null) : null);

    // The columns: every partner named on Apply through (offering a place or chosen for one) that is not a place's own route, and every
    // working B2B partner with a table for this intake; then "Direct".
    const directNames = new Set(entries.filter((e) => e.directPartner).map((e) => squash(partnerName(e.directPartner))));
    const isB2b = (n) => b2bCards.some((c) => samePartner(c.name, n));
    const cols = [];
    const colOf = (n) => cols.find((c) => samePartner(c.name, n));
    const addCol = (n) => {
      if (!n || colOf(n)) return;
      if (directNames.has(squash(partnerName(n))) && !isB2b(n)) return;
      const card = b2bCards.find((c) => samePartner(c.name, n)) || agentCards.find((c) => samePartner(c.name, n)) || null;
      const kind = b2bCards.includes(card) ? 'b2b' : card ? 'agent' : 'b2b';
      cols.push({ name: partnerName(card ? card.name : n), card, kind, places: 0 });
    };
    entries.forEach((e) => { [...(e.options || []), ...(e.direct ? [] : [e.partner])].forEach(addCol); });
    b2bCards.filter((c) => c.status !== 'Ended').forEach((c) => { const t = tableOf(c); if (t && t.rows.length) addCol(c.name); });
    entries.forEach((e) => cols.forEach((c) => { if ((e.options || []).some((o) => samePartner(o, c.name)) || (!e.direct && samePartner(e.partner, c.name))) c.places += 1; }));
    cols.sort((a, b) => b.places - a.places || a.name.localeCompare(b.name));
    cols.forEach((c, i) => { c.key = `p${i}`; c.table = tableOf(c.card); });
    const hasDirect = entries.some((e) => e.directPartner);

    // Each table row read once (its levels, its rate for the eye, its numbers) and matched to the places by the one-name rule.
    const pages = (() => { try { return facts.list().map((u) => ({ id: String(u.id), name: u.name, aliases: u.aliases || [] })); } catch (e) { return []; } })();
    const byKeyEntry = new Map();
    const byPage = new Map();
    entries.forEach((e, i) => {
      UniNames.keys(e.name).forEach((k) => { if (!byKeyEntry.has(k)) byKeyEntry.set(k, []); byKeyEntry.get(k).push(i); });
      const page = UniNames.find(pages, e.name);
      if (page && UniNames.key(page.name) === UniNames.key(e.name)) byPage.set(page.id, i);
    });
    const matchOf = (r) => {
      const hit = new Set();
      tries(r.university).forEach((n) => UniNames.keys(n).forEach((k) => (byKeyEntry.get(k) || []).forEach((i) => hit.add(i))));
      if (!hit.size && r.universityId && byPage.has(r.universityId)) hit.add(byPage.get(r.universityId));
      return [...hit];
    };
    const prep = (r) => { const rv = V.rateView(r); const fams = V.familiesOf(r.level); return { r, rv, fams, n: numbersOf(rv, { kind: rv.kind === 'amount' || rv.kind === 'percent' ? rv.kind : r.kind, value: rv.kind === 'amount' ? amountOf(rv, r) : r.value, currency: rv.kind === 'amount' ? currencyOf(rv, r) : r.currency }, r.commission) }; };
    const stats = [];
    const ratesAt = new Map(); // `${entryIndex}|${colKey}` -> recs
    const put = (i, key, rec) => { const k = `${i}|${key}`; if (!ratesAt.has(k)) ratesAt.set(k, []); ratesAt.get(k).push(rec); };
    const levelsFound = new Set();
    cols.forEach((c) => {
      if (!c.table) return;
      let matched = 0;
      c.table.rows.forEach((r) => {
        const hits = r.university ? matchOf(r) : [];
        if (hits.length) matched += 1;
        if (!hits.length) return;
        const rec = prep(r);
        rec.fams.forEach((f) => { if (FAMS.includes(f)) levelsFound.add(f); });
        hits.forEach((i) => put(i, c.key, rec));
      });
      stats.push({ partner: c.name, rows: c.table.rows.length, matched });
    });
    // A place's own route: its Partner University card's table, rows of that place (or naming none, for a university's own card).
    const directCardOf = (n) => directCards.find((c) => samePartner(c.name, n) || UniNames.same(c.name, n) || (squash(partnerName(n)).includes('oxfordinternational') && /^oieg$/i.test(String(c.name).trim())));
    if (hasDirect) {
      const seen = new Set();
      entries.forEach((e, i) => {
        if (!e.directPartner) return;
        const card = directCardOf(e.directPartner);
        const t = tableOf(card);
        if (!t) return;
        t.rows.forEach((r) => {
          if (r.university && !UniNames.same(r.university, e.name)) return;
          const rec = prep(r);
          rec.fams.forEach((f) => { if (FAMS.includes(f)) levelsFound.add(f); });
          put(i, 'direct', rec);
        });
        if (!seen.has(card.id)) { seen.add(card.id); stats.push({ partner: card.name, rows: t.rows.length, matched: t.rows.filter((r) => !r.university || entries.some((x) => x.directPartner && UniNames.same(r.university, x.name))).length, direct: true }); }
      });
    }
    const levels = FAMS.filter((f) => levelsFound.has(f));
    const LEVELS = ['', ...levels];
    const pick = (recs, L) => (L ? recs.filter((x) => x.fams.includes(L) || x.fams.includes('All')) : recs);

    const rows = entries.map((e, i) => {
      const cells = {};
      cols.forEach((c) => {
        const recs = ratesAt.get(`${i}|${c.key}`) || [];
        const offered = recs.length > 0 || (e.options || []).some((o) => samePartner(o, c.name)) || (!e.direct && samePartner(e.partner, c.name));
        if (!offered) return;
        cells[c.key] = { partner: c.name, offered: true, recs };
      });
      if (e.directPartner) cells.direct = { partner: e.directPartner, offered: true, via: e.directPartner, recs: ratesAt.get(`${i}|direct`) || [] };
      const chosen = e.direct ? 'direct' : ((cols.find((c) => samePartner(c.name, e.partner)) || {}).key || '');
      const better = {};
      LEVELS.forEach((L) => {
        Object.values(cells).forEach((cell) => { cell.v = cell.v || {}; cell.v[L] = summary(pick(cell.recs, L), Boolean(L)); });
        const rated = Object.entries(cells).map(([k, cell]) => [k, cell.v[L].cmp]).filter(([, cmp]) => cmp);
        if (!rated.length || rated.some(([, cmp]) => cmp.mixed) || new Set(rated.map(([, cmp]) => cmp.unit)).size > 1) return;
        const top = rated.reduce((m, [, cmp]) => (cmp.hi > m.hi || (cmp.hi === m.hi && cmp.lo > m.lo) ? cmp : m), rated[0][1]);
        const bests = rated.filter(([, cmp]) => cmp.hi === top.hi && cmp.lo === top.lo).map(([k]) => k);
        bests.forEach((k) => { cells[k].v[L].best = true; });
        if (chosen && !bests.includes(chosen)) better[L] = true;
      });
      const fams = new Set();
      let allLevels = false;
      Object.values(cells).forEach((cell) => cell.recs.forEach((x) => x.fams.forEach((f) => { if (FAMS.includes(f)) fams.add(f); else if (f === 'All') allLevels = true; })));
      Object.values(cells).forEach((cell) => { delete cell.recs; Object.values(cell.v).forEach((s) => { delete s.cmp; }); });
      return {
        id: e.id, name: e.name, type: e.type, chosen, partner: e.partner, ...(e.changedBy ? { changedBy: e.changedBy, changedAt: e.changedAt } : {}),
        levels: fams.size || (allLevels ? 0 : null), allLevels: !fams.size && allLevels, offeredBy: Object.keys(cells).length, better, cells,
      };
    });
    const total = stats.filter((s) => !s.direct).reduce((n, s) => n + s.rows, 0);
    const matched = stats.filter((s) => !s.direct).reduce((n, s) => n + s.matched, 0);
    return {
      intake, intakes, levels,
      columns: [...cols.map((c) => ({ key: c.key, name: c.name, short: shortName(c.name), kind: c.kind, hasTable: Boolean(c.table && c.table.rows.length) })), ...(hasDirect ? [{ key: 'direct', name: 'Direct: the place\'s own route (its own agreement, Oxford International or Navitas)', short: 'Direct', kind: 'direct', hasTable: [...ratesAt.keys()].some((k) => k.endsWith('|direct')) }] : [])],
      rows, stats: { partners: stats, rows: total, matched },
    };
  }
  return { matrix };
}
// The amount of a fixed rate as the page reads it ("£1,000 + 5% bonus" is £1,000): from the shown figure.
function amountOf(rv, r) { const n = Number(String(rv.main || '').replace(/[^\d.]/g, '')); return n > 0 ? n : r.value; }
function currencyOf(rv, r) { return (CUR_OF.find(([re]) => re.test(String(rv.main || ''))) || [null, r.currency || 'GBP'])[1]; }

module.exports = { createApplyThroughCompare, shortName, view, tries };
