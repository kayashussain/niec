// Reading a partner's commission structure (answer 72, the owner, 10 Dec 2026): Admin uploads the PDF of an intake's commission
// structure, the page takes its text (pdf.js, in the browser, nothing sent anywhere), and this file turns that text into a table of
// University, Level, Commission and Notes that Admin checks, corrects and saves (nothing is saved before Save: the rule of 16 Nov 2026).
//
// Two steps, both pure functions (no page, no server), so they are tested in Node (test/commission-parse.test.js):
//   linesFromItems(items)  pdf.js text pieces (each with its position) -> lines, each a list of cells { text, x }: pieces on the same
//                          height make a line, ordered left to right; a wide gap between two pieces starts a new cell.
//   parseRows(lines)       lines (cells as text or { text, x }) -> { rows, extra }: each row { university, level, commission, kind,
//                          value?, currency?, notes }, and the lines that were not part of the table (titles, general notes).
// readCommission(text)     one commission as written -> { kind: 'percent' | 'amount' | 'tiers', value?, currency? }. 'tiers' is
//                          anything that is not one percentage or one amount (a range, tiers by students, "15% or £2,000"): it is
//                          kept as written and never offered as a number.
// The server reads the commission of every saved row again with readCommission, so what is stored never depends on the page.
//
// Limits (said in the review window): a scanned PDF has no text (nothing to read; the PDF is kept); a table drawn as a picture, or
// with its columns not lined up, may need more corrections; nothing is ever guessed beyond what the line says.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CommissionParse = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  const clean = (s) => String(s == null ? '' : s).replace(/[   ]/g, ' ').replace(/[‐-―−]/g, '-').replace(/\s+/g, ' ').trim();

  // ---- 1. pdf.js pieces -> lines of cells ----
  // items: [{ str, transform: [a, b, c, d, x, y], width, height, page? }] (pdf.js getTextContent, `page` added by the caller).
  function linesFromItems(items, { gap = null } = {}) {
    const pieces = (items || []).filter((it) => it && typeof it.str === 'string' && clean(it.str) && Array.isArray(it.transform))
      .map((it) => ({ text: it.str, x: Number(it.transform[4]) || 0, y: Number(it.transform[5]) || 0, w: Math.max(0, Number(it.width) || 0), h: Math.abs(Number(it.height) || Number(it.transform[3]) || 10), page: Number(it.page) || 1 }));
    if (!pieces.length) return [];
    const heights = pieces.map((p) => p.h).sort((a, b) => a - b);
    const mid = heights[Math.floor(heights.length / 2)] || 10;
    const sameLine = Math.max(2, mid * 0.45);
    const cellGap = gap == null ? Math.max(5, mid * 0.75) : gap;
    // Pages in order, then top to bottom (a PDF's y grows upwards), then left to right.
    pieces.sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
    const lines = [];
    pieces.forEach((p) => {
      const line = lines.length ? lines[lines.length - 1] : null;
      if (line && line.page === p.page && Math.abs(line.y - p.y) <= sameLine) line.pieces.push(p);
      else lines.push({ page: p.page, y: p.y, h: p.h, pieces: [p] });
    });
    let last = null;
    return lines.map((line) => {
      line.pieces.sort((a, b) => a.x - b.x);
      const cells = [];
      line.pieces.forEach((p) => {
        const cell = cells[cells.length - 1];
        if (cell && p.x - cell.end <= cellGap) {
          const join = p.x - cell.end > mid * 0.15 && !/\s$/.test(cell.text) && !/^\s/.test(p.text) ? ' ' : '';
          cell.text += join + p.text; cell.end = Math.max(cell.end, p.x + p.w);
        } else cells.push({ text: p.text, x: p.x, end: p.x + p.w });
      });
      // How far below the line before it (in line heights): a wrapped cell's next line is close, a new row a little further.
      const out = { cells: cells.map((c) => ({ text: clean(c.text), x: Math.round(c.x * 10) / 10 })).filter((c) => c.text), page: line.page, step: last && last.page === line.page ? (last.y - line.y) / (line.h || mid) : null };
      last = line;
      return out;
    }).filter((l) => l.cells.length);
  }

  // ---- 2. what each piece of text is ----
  const LEVELS = [
    ['Pre-Masters', /\bpre[\s-]?(?:masters?|master's|sessional)\b|\bpmp\b|\bpre[\s-]?msc\b/i],
    ['Foundation', /\b(?:international )?foundation(?: year| programme| program| certificate)?\b|\bifp\b|\bify\b|\bify\b/i],
    ['Year One', /\b(?:international )?year (?:one|1)\b|\biy1\b|\bdiploma\b(?!.*\bpost)/i],
    ['Postgraduate', /\bpost[\s-]?graduate\b|\bpg(?:t|r)?\b|\bmasters?\b|\bmaster's\b|\bmsc\b|\bmba\b|\bma\b|\bllm\b|\bmres\b|\bphd\b|\bdoctora/i],
    ['Undergraduate', /\bunder[\s-]?graduate\b|\bug\b|\bbachelors?\b|\bbachelor's\b|\bbsc\b|\bba\b|\bbeng\b|\bllb\b|\btop[\s-]?up\b|\bdegree\b/i],
    ['All', /^(?:all|all levels|all programmes|all programs|all courses|any|every level|all ug (?:and|&) pg)$/i],
  ];
  const LEVEL_NAMES = ['Undergraduate', 'Postgraduate', 'Foundation', 'Year One', 'Pre-Masters', 'All'];
  // The level a piece of text names ('' when none). "UG & PG" or "All" is All.
  function levelOf(text) {
    const t = clean(text);
    if (!t) return '';
    if (/^(?:all\b|any\b|every\b)/i.test(t) || (/\b(?:ug|undergraduate)\b/i.test(t) && /\b(?:pg|postgraduate)\b/i.test(t))) return 'All';
    const hit = LEVELS.find(([, re]) => re.test(t));
    return hit ? hit[0] : '';
  }
  // A cell that is only a level ("UG", "Postgraduate", "Pre-Masters"), not a university or a note that mentions one.
  const isLevelCell = (t) => {
    const s = clean(t);
    if (!s || s.length > 40 || hasCommission(s) || isUniversity(s)) return false;
    const rest = s.replace(/\b(?:programmes?|programs?|courses?|level|levels|students?|degrees?|only|and|&|\/|,|-)\b/gi, ' ')
      .replace(new RegExp(LEVELS.map(([, re]) => re.source).join('|'), 'gi'), ' ').replace(/[\s()/,&+-]+/g, '');
    return Boolean(levelOf(s)) && rest.length <= 3;
  };
  const UNI = /\buniversit|\bcollege\b|\binstitute\b|\bschool of\b|\bbusiness school\b|\bacademy\b|\bisc\b|\bstudy cent(?:re|er)\b|\bkaplan\b|\binto\b|\bnavitas\b|\boncampus\b|\buniv\.?\b|\buni\b|\bconservatoire\b|\bpolytechnic\b/i;
  const isUniversity = (t) => UNI.test(clean(t));
  const COUNTRIES = /^(?:the )?(?:united kingdom|uk|england|scotland|wales|northern ireland|ireland|republic of ireland|australia|canada|usa|united states(?: of america)?|new zealand|europe|germany|france|netherlands|spain|dubai|uae|united arab emirates|malaysia|singapore|cyprus|malta|switzerland|sweden|finland|denmark|poland|hungary|italy)(?:\s+(?:universities|institutions|partners))?:?$/i;
  const isCountry = (t) => COUNTRIES.test(clean(t));
  const PCT = /(\d{1,3}(?:\.\d+)?)\s*%/g;
  const CUR = { '£': 'GBP', gbp: 'GBP', '$': 'USD', usd: 'USD', aud: 'AUD', cad: 'CAD', '€': 'EUR', eur: 'EUR', npr: 'NPR', rs: 'NPR', 'rs.': 'NPR', nzd: 'NZD' };
  const AMOUNT = /(£|€|\$|\b(?:gbp|usd|aud|cad|eur|npr|nzd|rs\.?)\b)\s*(\d[\d,]*(?:\.\d+)?)(k\b)?|(\d[\d,]*(?:\.\d+)?)(k\b)?\s*(\b(?:gbp|usd|aud|cad|eur|npr|nzd)\b|£|€)/gi;
  const amountsIn = (t) => {
    const out = [];
    String(t).replace(AMOUNT, (m, c1, n1, k1, n2, k2, c2) => {
      const cur = CUR[String(c1 || c2 || '').toLowerCase()] || '';
      const value = Number(String(n1 || n2).replace(/,/g, '')) * ((k1 || k2) ? 1000 : 1);
      if (Number.isFinite(value) && value > 0) out.push({ value, currency: cur });
      return m;
    });
    return out;
  };
  const percentsIn = (t) => { const out = []; String(t).replace(PCT, (m, n) => { const v = Number(n); if (v > 0 && v <= 100) out.push(v); return m; }); return out; };
  // "10-15%" or "10% to 15%": a range, never one number.
  const RANGE = /\d+(?:\.\d+)?\s*%?\s*(?:-|to|\u2013)\s*\d+(?:\.\d+)?\s*%/i;
  const TIER_WORDS = /\bstudents?\b|\benrol(?:l?ment|ments|led)?s?\b|\bapplicants?\b|\btier\b|\bslab\b|\bband\b|\d+\s*\+|\b\d+\s*(?:-|to)\s*\d+\b(?!\s*%)|\babove\b|\bup to\b|\bmore than\b|\bover\b/i;
  function hasCommission(t) { const s = clean(t); return percentsIn(s).length > 0 || amountsIn(s).length > 0; }

  // One commission as written -> what kind it is, and its number when it is exactly one percentage or one amount.
  function readCommission(text) {
    const t = clean(text).replace(/\s*\bper (?:student|enrol(?:l)?ment|application|head)\b/gi, '');
    const pcts = percentsIn(t);
    const amounts = amountsIn(t);
    if (!pcts.length && !amounts.length) return { kind: 'tiers' };
    if (RANGE.test(t)) return { kind: 'tiers' };
    if (pcts.length === 1 && !amounts.length && !TIER_WORDS.test(t.replace(PCT, ''))) return { kind: 'percent', value: pcts[0] };
    if (pcts.length === 1 && amounts.length && /\bbonus\b/i.test(t)) return { kind: 'percent', value: pcts[0] }; // "15% + £500 bonus": the rate is 15%
    if (amounts.length === 1 && !pcts.length && !TIER_WORDS.test(t.replace(AMOUNT, ''))) return { kind: 'amount', value: amounts[0].value, currency: amounts[0].currency || 'GBP' };
    return { kind: 'tiers' };
  }

  // A commission cell may carry several levels at once ("UG 15% / PG 12%", "Undergraduate: 15%, Postgraduate: 12%").
  const LEVEL_WORD = '(undergraduate|postgraduate|under[\\s-]graduate|post[\\s-]graduate|ug|pg|foundation|ifp|iy1|year one|pre[\\s-]?masters?|bachelors?|masters?)';
  function splitByLevel(text) {
    const re = new RegExp(`${LEVEL_WORD}\\s*[:=-]?\\s*(\\d{1,3}(?:\\.\\d+)?\\s*%|(?:£|gbp\\s*)\\d[\\d,]*)`, 'gi');
    const out = []; let m;
    while ((m = re.exec(text))) out.push({ level: levelOf(m[1]), commission: clean(m[2]) });
    return out.length >= 2 && new Set(out.map((x) => x.level)).size === out.length ? out : null;
  }

  // ---- 3. lines -> rows ----
  const HEAD = {
    university: /\b(?:universit(?:y|ies)|institution|provider|partner institution|college|school|name|course provider)\b/i,
    level: /\b(?:level|levels|programme|program|study level|course level|course type|programme type)\b/i,
    commission: /\b(?:commission|rate|rates|%|payable|amount|fee share|percentage)\b/i,
    tier: /\b(?:students?|enrol(?:l?ments?)?|volume|tier|slab|band|no\.? of)\b/i,
    notes: /\b(?:notes?|remarks?|conditions?|comments?|bonus|terms|details|incentives?)\b/i,
    country: /\b(?:country|destination|location|campus)\b/i,
  };
  const cellsOf = (line) => {
    if (typeof line === 'string') return clean(line) ? line.split(/\t|\s{3,}|\s\|\s/).map((t) => ({ text: clean(t) })).filter((c) => c.text) : [];
    const cells = Array.isArray(line) ? line : (line && line.cells) || [];
    // Each cell keeps its place in the line (i) and the line its number of cells (n), so a blank cell still says which column is which.
    return cells.map((c, i) => (typeof c === 'string' ? { text: clean(c), i, n: cells.length } : { text: clean(c && c.text), x: c && typeof c.x === 'number' ? c.x : undefined, i, n: cells.length })).filter((c) => c.text);
  };
  // A heading line: two or more cells naming the columns, with no commission in it.
  function headerOf(cells) {
    if (cells.length < 2 || cells.some((c) => /\d\s*%|£\s*\d/.test(c.text))) return null;
    const roles = cells.map((c) => {
      const t = c.text;
      if (t.length > 40) return '';
      if (HEAD.commission.test(t) && !HEAD.university.test(t)) return 'commission';
      if (HEAD.tier.test(t) && !HEAD.level.test(t)) return 'tier';
      if (HEAD.level.test(t) && !/universit/i.test(t)) return 'level';
      if (HEAD.notes.test(t)) return 'notes';
      if (HEAD.country.test(t)) return 'country';
      if (HEAD.university.test(t)) return 'university';
      return '';
    });
    const named = roles.filter(Boolean);
    if (!named.includes('commission') || !(named.includes('university') || named.includes('level'))) return null;
    return { roles, xs: cells.map((c) => c.x) };
  }
  // A cell's column under the heading: by position when the line has positions, else by its place in the line.
  function columnOf(head, cell, i, count) {
    if (typeof cell.x === 'number' && head.xs.every((x) => typeof x === 'number')) {
      let best = 0;
      head.xs.forEach((x, k) => { if (cell.x >= x - 12) best = k; });
      return head.roles[best];
    }
    if (cell.n === head.roles.length) return head.roles[cell.i];
    return count === head.roles.length ? head.roles[i] : '';
  }
  const blank = () => ({ university: '', level: '', commission: '', notes: '', tier: '' });
  const noteJoin = (a, b) => [clean(a), clean(b)].filter(Boolean).join('; ');

  function parseRows(input) {
    const lines = (input || []).map((l) => ({ cells: cellsOf(l), step: l && typeof l === 'object' && !Array.isArray(l) ? l.step : null }));
    const out = [];
    const extra = [];
    let head = null;
    let uniCtx = ''; let levelCtx = ''; let last = null; let lastWasData = false;
    const push = (r) => {
      // Tiers on separate lines ("1-5 students | 10%", then "6+ | 12%") join the row above them of the same university and level.
      if (r.tier && last && last.tier && (!r.university || r.university === last.university) && (r.level || '') === (last.level || '')) {
        last.commission = `${last.commissionParts.join(', ')}, ${r.commission} (${r.tier})`;
        last.commissionParts.push(`${r.commission} (${r.tier})`);
        last.notes = noteJoin(last.notes, r.notes);
        return;
      }
      const university = r.university || uniCtx;
      const parts = r.tier ? [`${r.commission} (${r.tier})`] : [r.commission];
      const row = { university, level: r.level || levelCtx, commission: parts.join(', '), commissionParts: parts, notes: r.notes, tier: r.tier };
      out.push(row); last = row; lastWasData = true;
      if (head && university) uniCtx = university; // in a table, a blank university cell is the one above (a merged cell)
    };
    lines.forEach(({ cells, step }) => {
      if (!cells.length) return;
      const whole = clean(cells.map((c) => c.text).join(' '));
      const h = headerOf(cells);
      if (h) { head = h; uniCtx = ''; levelCtx = ''; lastWasData = false; return; }
      let r = blank();
      if (head) {
        cells.forEach((c, i) => {
          const role = columnOf(head, c, i, cells.length) || 'notes';
          if (role === 'country') return;
          r[role] = r[role] ? `${r[role]} ${c.text}` : c.text;
        });
        // A level written in the university's column, or a university in the level's column, is moved to where it belongs.
        if (r.university && !r.level && isLevelCell(r.university) && !isUniversity(r.university)) { r.level = r.university; r.university = ''; }
      } else {
        // No heading: each cell is read for what it is.
        cells.forEach((c) => {
          const t = c.text;
          if (!r.commission && hasCommission(t) && !isUniversity(t)) r.commission = t;
          else if (!r.level && isLevelCell(t)) r.level = t;
          else if (!r.university && !hasCommission(t) && isUniversity(t)) r.university = t;
          else if (!r.university && !hasCommission(t) && !isCountry(t) && /^[A-Z]/.test(t) && !TIER_WORDS.test(t) && !/^(?:note|bonus|minimum|min\.|\*)/i.test(t) && cells.length > 1) r.university = t;
          else if (TIER_WORDS.test(t) && !hasCommission(t) && t.length <= 30) r.tier = r.tier ? `${r.tier} ${t}` : t;
          else r.notes = noteJoin(r.notes, t);
        });
      }
      r.university = clean(r.university); r.level = clean(r.level); r.commission = clean(r.commission); r.notes = clean(r.notes); r.tier = clean(r.tier);
      // The commission column holding words only ("TBC", "As per agreement") is a note on that row, not a number.
      if (r.commission && !hasCommission(r.commission)) {
        if (!r.university && !r.level) { r.notes = noteJoin(r.commission, r.notes); r.commission = ''; }
      }
      // A commission written in the notes, or a level inside the commission cell ("PG 12%").
      if (!r.commission && hasCommission(r.notes) && (r.university || r.level || uniCtx)) { r.commission = r.notes; r.notes = ''; }
      const several = r.commission && !r.tier && !r.level && splitByLevel(r.commission);
      if (several) { several.forEach((x) => push({ ...r, level: x.level, commission: x.commission })); return; }
      if (r.commission && !r.level && isLevelCell(r.commission.replace(PCT, '').replace(AMOUNT, ''))) {
        r.level = clean(r.commission.replace(PCT, '').replace(AMOUNT, '').replace(/[:=-]+/g, ' ')); r.commission = clean((r.commission.match(PCT) || r.commission.match(AMOUNT) || [r.commission])[0]);
      }
      // A commission cell wrapped onto the next line ("10% (1-5 students)," then "12% (6+)"), close below its row.
      const near = typeof step === 'number' && step > 0 && step < 1.5;
      if (r.commission && near && head && last && lastWasData && !r.university && !r.level && /(?:[,;/&+]|\b(?:and|or|then))$/i.test(last.commission)) {
        last.commission = clean(`${last.commission} ${r.commission}`); last.commissionParts = [last.commission];
        if (r.notes) last.notes = noteJoin(last.notes, r.notes);
        return;
      }
      if (r.commission) { push(r); return; }
      // A line with no commission: a heading (a country, a level, a university over its levels), a wrapped cell, or a note.
      const only = cells.length === 1 || (!r.notes && !r.level) || (!r.notes && !r.university);
      if (only && isCountry(whole)) { uniCtx = ''; levelCtx = ''; lastWasData = false; return; }
      if (only && isLevelCell(whole)) { levelCtx = levelOf(whole); lastWasData = false; return; }
      // A wrapped line of the row above (close below it, in the same columns).
      const close = typeof step === 'number' && step > 0 && step < 1.5;
      if (last && lastWasData && close && head) {
        if (r.university) last.university = clean(`${last.university} ${r.university}`);
        if (r.level) last.level = clean(`${last.level} ${r.level}`);
        if (r.notes || r.tier) last.notes = clean(`${last.notes} ${[r.tier, r.notes].filter(Boolean).join(' ')}`);
        return;
      }
      if (r.university && !r.notes && isUniversity(r.university)) { uniCtx = r.university; levelCtx = r.level ? levelOf(r.level) : ''; lastWasData = false; return; }
      if (!head && cells.length === 1 && isUniversity(whole)) { uniCtx = whole; levelCtx = ''; lastWasData = false; return; }
      // A note under the row it belongs to ("Bonus £500 for 10+ students"), else a line of its own (titles, general terms).
      if (last && lastWasData && (/^(?:\*|note\b|notes\b|bonus\b|min(?:imum)?\.?\s|plus\b|\+|paid\b|payable\b|conditions?\b|subject to\b|only\b|excluding\b|including\b)/i.test(whole) || /^[a-z(]/.test(whole))) { last.notes = noteJoin(last.notes, whole); return; }
      extra.push(whole); lastWasData = false;
    });
    const rows = out.map((r) => {
      const commission = clean(r.commission);
      const read = readCommission(commission);
      const level = levelOf(r.level) || (r.level ? clean(r.level) : '');
      return { university: clean(r.university), level, commission, ...read, notes: clean(r.notes) };
    }).filter((r) => r.commission || r.university);
    return { rows, extra };
  }

  return { linesFromItems, parseRows, readCommission, levelOf, isUniversity, LEVEL_NAMES };
}));
