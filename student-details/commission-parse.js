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
// A grid of logos and commission cells (two pairs of columns side by side) is read cell by cell instead: gridRows, section 4.
// A table with drawn borders (cells spanning rows, tiers on several lines, a pathway group's universities) is read by its cell
// rectangles: gridRows hands it to tableRows, section 5 (test/commission-tiers.test.js).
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

  // A percentage that is a bonus: "5% bonus", "bonus of 5%", "bonus: 5%".
  const BONUS_PCT = /\d\s*%\s*(?:extra\s+|additional\s+|volume\s+)?bonus\b|\bbonus\b\s*(?:of|:|=|-)?\s*\d{1,3}(?:\.\d+)?\s*%/i;
  // One commission as written -> what kind it is, and its number when it is exactly one percentage or one amount.
  function readCommission(text) {
    const t = clean(text).replace(/\s*\bper (?:student|enrol(?:l)?ment|application|head)\b/gi, '');
    const pcts = percentsIn(t);
    const amounts = amountsIn(t);
    if (!pcts.length && !amounts.length) return { kind: 'tiers' };
    if (RANGE.test(t)) return { kind: 'tiers' };
    if (pcts.length === 1 && !amounts.length && !TIER_WORDS.test(t.replace(PCT, ''))) return { kind: 'percent', value: pcts[0] };
    // "£1,000 + 5% bonus": the percentage is the bonus, the rate is the fixed amount (review 8: it was read as a rate of 5%).
    if (pcts.length === 1 && amounts.length === 1 && BONUS_PCT.test(t)) return { kind: 'amount', value: amounts[0].value, currency: amounts[0].currency || 'GBP' };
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

  // ---- 4. a grid of cells: University | Commission, often two pairs side by side, the university a logo (answer 72, 10 Dec 2026) ----
  // Some partners send a grid, not a table: UNIVERSITY | COMMISSION STRUCTURE | UNIVERSITY | COMMISSION STRUCTURE, a few rows a page,
  // the university cell a logo (a picture, no text) and the commission cell several lines ("UG: 18%", "PG: 18%", "WELCOME BONUS:",
  // "5+ enrolments: 20%", "TBC"). Read line by line it mixes two universities on one line, so it is read cell by cell:
  //   geometryFromOps(fnArray, argsArray, OPS)  pdf.js getOperatorList -> the page's ruling lines and pictures as boxes
  //                                             { kind: 'path' | 'image', x0, y0, x1, y1 } in the same units as the text.
  //   gridRows(items, boxes)                    text pieces (as for linesFromItems) and boxes (each with `page`) -> { rows, extra,
  //                                             grid } or null when the PDF has no such grid (then parseRows reads it as a table).
  // The columns come from the heading row (the words UNIVERSITY and COMMISSION, the edges from the ruling lines between them when the
  // PDF draws them); the grid rows from the ruling lines across a university column, else from its pictures, else from the gaps. Each
  // commission cell gives one row per "LEVEL: rate" line (a bare "15%" or "TBC" one row with no level); its other lines (bonus,
  // minimum students, progression commission) go into the Notes of that cell's rows. An empty university cell (a logo) leaves the
  // University empty for Admin to type from the picture; names written in it give one row per name and level. Headings, the page
  // header and footer are left out. Every row says where it is: { page, row, side }.
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const boxOf = (m, ax, ay, bx, by) => {
    const c = [apply(m, ax, ay), apply(m, bx, by), apply(m, ax, by), apply(m, bx, ay)];
    return { x0: Math.min(...c.map((p) => p[0])), x1: Math.max(...c.map((p) => p[0])), y0: Math.min(...c.map((p) => p[1])), y1: Math.max(...c.map((p) => p[1])) };
  };
  function geometryFromOps(fnArray, argsArray, OPS) {
    const out = [];
    if (!fnArray || !argsArray || !OPS) return out;
    let ctm = [1, 0, 0, 1, 0, 0]; const stack = []; let path = null;
    const paints = new Set([OPS.fill, OPS.eoFill, OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].filter((n) => n !== undefined));
    const images = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintJpegXObject].filter((n) => n !== undefined));
    for (let i = 0; i < fnArray.length && out.length < 20000; i += 1) {
      const f = fnArray[i]; const a = argsArray[i];
      if (f === OPS.save) stack.push(ctm);
      else if (f === OPS.restore) ctm = stack.pop() || ctm;
      else if (f === OPS.transform && a && a.length === 6) ctm = mul(ctm, Array.from(a, Number));
      else if (f === OPS.constructPath) {
        const mm = a && a[2];
        path = mm && mm.length >= 4 && [...mm].slice(0, 4).every(Number.isFinite) ? boxOf(ctm, mm[0], mm[1], mm[2], mm[3]) : null;
      } else if (paints.has(f)) { if (path) out.push({ kind: 'path', ...path }); path = null; }
      else if (f === OPS.endPath) path = null;
      else if (images.has(f)) out.push({ kind: 'image', ...boxOf(ctm, 0, 0, 1, 1) });
    }
    return out;
  }

  const RATE_SRC = '(\\d{1,3}(?:\\.\\d+)?\\s*%|(?:£|€|\\$|gbp|usd|eur|aud|cad)\\s*\\d[\\d,]*(?:\\.\\d+)?(?:\\s*\\/-)?|tbc|tba|n\\/a)';
  const LABEL_RATE = new RegExp(`^(.*?)[\\s:=-]*${RATE_SRC}$`, 'i');
  const ENDS_RATE = new RegExp(`${RATE_SRC}\\s*$`, 'i');
  const NOTEISH = /\bbonus\b|\bprogression\b|\benrol|\bstudents?\b|\bclaimable\b|\badditional\b|\bper\b|\d\s*\+|\byear\b|\bminimum\b|\bmin\b|\bincentive|\bcommission\b|\bafter\b|\bfrom\b/i;
  const FOOTER = /^(?:page\s*:?\s*\d+(?:\s*(?:of|\/)\s*\d+)?$|page\s*:?$|tel\b|tel:|phone\b|mobile\b|e-?mail\b|website\b|www\.|https?:|facebook\b|updated on\b|registered in\b|registration no|vat\b|company no)/i;
  const tidyWord = (w) => {
    const up = { ug: 'UG', pg: 'PG', mres: 'MRes', dba: 'DBA', mba: 'MBA', phd: 'PhD', llm: 'LLM', ifp: 'IFP', iy1: 'IY1', msc: 'MSc', ma: 'MA' }[w.toLowerCase()];
    return up || w;
  };
  const tidyLabel = (s) => { const t = clean(s).split(' ').map(tidyWord).join(' '); return t.charAt(0).toUpperCase() + t.slice(1); };
  // A level as Admin would write it: a plain level by its name ("UG" -> Undergraduate), a qualified one as written ("Pathway UG",
  // "Direct UG", "MRes", "Nursing", "DBA", "Pathway courses"); '' when the words are not a level.
  const PLAIN = /^(?:ug|pg|undergraduate|postgraduate|under[\s-]graduate|post[\s-]graduate|postgraduate taught|foundation(?: year| programme)?|international foundation(?: year| programme)?|ifp|ify|iy1|year one|international year one|pre[\s-]?masters?|all|all levels|all programmes|all courses|ug\s*(?:&|and|\/)\s*pg)$/i;
  function plainLevel(text) { const s = clean(text).replace(/[:.]+$/, '').trim(); return PLAIN.test(s) ? levelOf(s) : ''; }
  function levelLabel(text) {
    const s = clean(text).replace(/[:.\s-]+$/, '').trim();
    if (!s || s.length > 30) return '';
    if (PLAIN.test(s)) return levelOf(s);
    if (/^(?:pathway|direct|top[\s-]?up|online|distance|research)\s+(?:ug|pg|undergraduate|postgraduate|foundation|ifp|iy1|pre[\s-]?masters?)$/i.test(s)) return tidyLabel(s);
    if (/^(?:nursing|mres|dba|mba|phd|llm|msc|ma|top[\s-]?up|research|pathway(?:\s+(?:courses?|programmes?|programs?))?|pathways)$/i.test(s)) return tidyLabel(s);
    return '';
  }

  function gridRows(items, boxes) {
    const pieces = (items || []).filter((it) => it && typeof it.str === 'string' && clean(it.str) && Array.isArray(it.transform)).map((it) => {
      const h = Math.abs(Number(it.height) || Number(it.transform[3]) || 10);
      const x = Number(it.transform[4]) || 0; const y = Number(it.transform[5]) || 0; const w = Math.max(0, Number(it.width) || 0);
      return { text: it.str, x, y, w, h, cx: x + w / 2, mid: y + h * 0.35, page: Number(it.page) || 1 };
    });
    if (!pieces.length) return null;
    const allBoxes = (boxes || []).filter((b) => b && [b.x0, b.x1, b.y0, b.y1].every(Number.isFinite));
    const pages = [...new Set(pieces.map((p) => p.page))].sort((a, b) => a - b);
    const isUniHead = (t) => /^(?:universit(?:y|ies)|institutions?|providers?|partner universit(?:y|ies))$/i.test(clean(t));
    const isComHead = (t) => /^(?:commissions?|commission structure|commission rates?|rates?|incentives?)$/i.test(clean(t));
    // The heading row of a page: the highest band holding a university and a commission heading.
    function headingOf(list) {
      const heads = list.filter((p) => isUniHead(p.text) || isComHead(p.text)).sort((a, b) => b.y - a.y);
      for (const top of heads) {
        const band = heads.filter((p) => Math.abs(p.y - top.y) <= Math.max(top.h, p.h) * 2.5);
        const cols = [];
        band.slice().sort((a, b) => a.cx - b.cx).forEach((p) => {
          const role = isComHead(p.text) ? 'commission' : 'university';
          const near = cols.find((c) => Math.abs(c.cx - p.cx) < 30);
          if (near) { if (role === 'commission') near.role = role; } else cols.push({ role, cx: p.cx });
        });
        const pairs = [];
        cols.forEach((c, i) => { if (c.role === 'commission' && i > 0 && cols[i - 1].role === 'university') pairs.push({ uni: i - 1, com: i }); });
        // A heading row with other columns too (Level, Notes, Country) is a table: parseRows reads it.
        const others = list.filter((p) => !band.includes(p) && Math.abs(p.y - top.y) <= top.h * 0.6 && !/^(?:structure|rates?)$/i.test(clean(p.text)));
        if (pairs.length && !others.length) {
          const low = Math.min(...band.map((p) => p.y));
          // A second heading line just below ("COMMISSION" over "STRUCTURE") belongs to the heading too.
          const under = list.filter((p) => p.y < low && low - p.y <= top.h * 1.6 && /^(?:structure|rates?|\(?%\)?)$/i.test(clean(p.text)));
          return { cols, pairs, bottom: Math.min(low, ...under.map((p) => p.y)), band: band.concat(under) };
        }
      }
      return null;
    }
    // Lines of a few pieces (the same height, left to right), then lines wrapped in the cell joined into one.
    function linesOf(list) {
      const sorted = list.slice().sort((a, b) => b.mid - a.mid || a.x - b.x);
      const lines = [];
      sorted.forEach((p) => {
        const line = lines[lines.length - 1];
        if (line && Math.abs(line.mid - p.mid) <= Math.max(line.h, p.h) * 0.5) { line.pieces.push(p); line.h = Math.max(line.h, p.h); } else lines.push({ mid: p.mid, h: p.h, pieces: [p] });
      });
      return lines.map((l) => {
        l.pieces.sort((a, b) => a.x - b.x);
        let text = ''; let end = null;
        l.pieces.forEach((p) => { const gap = end === null ? 0 : p.x - end; text += (end !== null && gap > l.h * 0.15 && !/\s$/.test(text) && !/^\s/.test(p.text) ? ' ' : '') + p.text; end = Math.max(end === null ? -Infinity : end, p.x + p.w); });
        return { text: clean(text), mid: l.mid, h: l.h };
      }).filter((l) => l.text && !FOOTER.test(l.text));
    }
    function logical(lines, { names = false } = {}) {
      const out = [];
      lines.forEach((l) => {
        const prev = out[out.length - 1];
        const close = prev && prev.last - l.mid < Math.max(prev.h, l.h) * 1.6;
        const own = LABEL_RATE.test(l.text) && levelLabel(l.text.replace(LABEL_RATE, '$1'));
        if (close && !own && (names ? !/\)\s*$/.test(prev.text) : !ENDS_RATE.test(prev.text) && !/[\])]\s*$/.test(prev.text))) { prev.text = clean(`${prev.text} ${l.text}`); prev.last = l.mid; return; }
        out.push({ text: l.text, last: l.mid, h: l.h });
      });
      return out.map((l) => l.text);
    }
    // One commission cell (and its university cell) -> rows.
    function cellRows(uniLines, comLines) {
      const rates = []; const notes = []; let ctx = '';
      comLines.forEach((t) => {
        const m = LABEL_RATE.exec(t);
        const label = m ? clean(m[1]).replace(/[:\s-]+$/, '') : '';
        if (m && !label) { rates.push({ level: ctx, commission: clean(m[2]), own: '' }); return; }
        if (m && levelLabel(label)) { rates.push({ level: levelLabel(label), commission: clean(m[2]), own: '' }); return; }
        if (m && !NOTEISH.test(label) && label.length <= 40 && !/[\[\]()]/.test(label)) { rates.push({ level: ctx, commission: clean(m[2]), own: label }); return; }
        if (!m && levelLabel(t)) { ctx = levelLabel(t); return; }
        const prev = notes[notes.length - 1];
        if (prev !== undefined && (/:\s*$/.test(prev) || /^[\[(a-z]/.test(t))) notes[notes.length - 1] = `${prev} ${t}`;
        else notes.push(t);
      });
      const cellNote = notes.join('; ');
      if (!rates.length && notes.length) {
        // Only words: one row with the cell as written (a rate inside a note is never taken as the main rate by itself).
        rates.push({ level: ctx, commission: hasCommission(cellNote) ? cellNote : '', own: hasCommission(cellNote) ? '' : cellNote, whole: true });
      }
      const names = [];
      uniLines.forEach((t) => {
        const m = /^(.*?)\s*\(\s*([^)]*?)\s*\)\s*$/.exec(t);
        const levels = m ? m[2].split(/\s*(?:\/|,|&|\band\b)\s*/).map(levelLabel).filter(Boolean) : [];
        if (m && levels.length && clean(m[1])) names.push({ name: clean(m[1]), levels });
        else names.push({ name: t, levels: [] });
      });
      const rows = [];
      const make = (university, level, r) => rows.push({ university, level, commission: r.commission, notes: [r.own, r.whole ? '' : cellNote].filter(Boolean).join('; ') });
      if (!names.length) rates.forEach((r) => make('', r.level, r));
      else names.forEach((n) => rates.forEach((r) => { if (r.level || !n.levels.length) make(n.name, r.level, r); else n.levels.forEach((lv) => make(n.name, lv, r)); }));
      return { rows, needsUniversity: !names.length };
    }

    const out = [];
    let cells = 0;
    let carry = null; // a page without its own heading row keeps the columns of the page before
    pages.forEach((pg) => {
      const list = pieces.filter((p) => p.page === pg);
      const pb = allBoxes.filter((b) => (Number(b.page) || 1) === pg);
      const head = headingOf(list) || (carry && { ...carry, bottom: Infinity, band: [] });
      if (!head) return;
      const images = pb.filter((b) => b.kind === 'image' && b.x1 - b.x0 > 8 && b.y1 - b.y0 > 8);
      // A grid: two pairs of columns or more side by side, or one pair whose university cells are pictures.
      if (head.pairs.length < 2) {
        const ux = head.cols[head.pairs[0].uni].cx;
        if (!images.some((b) => b.x0 <= ux && b.x1 >= ux && b.y1 < head.bottom + 2)) return;
      }
      const vRules = pb.filter((b) => b.kind !== 'image' && b.x1 - b.x0 < 2.5 && b.y1 - b.y0 > 8);
      const hRules = pb.filter((b) => b.kind !== 'image' && b.y1 - b.y0 < 2.5 && b.x1 - b.x0 > 8);
      // Column edges: the ruling line between two headings when there is one, else halfway.
      const cxs = head.cols.map((c) => c.cx);
      const edges = cxs.slice(1).map((cx, i) => {
        const a = cxs[i]; const half = (a + cx) / 2;
        const v = vRules.map((b) => (b.x0 + b.x1) / 2).filter((x) => x > a + 10 && x < cx - 10).sort((p, q) => Math.abs(p - half) - Math.abs(q - half))[0];
        return v === undefined ? half : v;
      });
      const colOf = (x) => { let k = 0; while (k < edges.length && x >= edges[k]) k += 1; return k; };
      const inHead = new Set(head.band);
      let body = list.filter((p) => !inHead.has(p) && p.mid < head.bottom);
      // Ruling lines by height: a line drawn in pieces (one per column) is one line. `crosses(y, x)`: the line at y passes over x.
      const levels = [];
      hRules.filter((b) => b.y0 < head.bottom).forEach((b) => {
        const y = (b.y0 + b.y1) / 2;
        const at = levels.find((l) => Math.abs(l.y - y) <= 1.5);
        if (at) at.segs.push(b); else levels.push({ y, segs: [b] });
      });
      const crosses = (l, x) => l.segs.some((b) => b.x0 - 1 <= x && b.x1 + 1 >= x);
      // The table ends at its lowest ruling line across two columns or more (an underlined link in the footer is not one).
      const across = levels.filter((l) => cxs.filter((x) => crosses(l, x)).length >= 2);
      if (across.length >= 2) { const bottom = Math.min(...across.map((l) => l.y)); body = body.filter((p) => p.mid > bottom - 1); } else {
        // No ruling lines: the footer starts at its first line ("PAGE: 1 of 3", "Tel:", "Email:" under the table).
        const foot = body.filter((p) => FOOTER.test(clean(p.text))).map((p) => p.mid);
        if (foot.length) { const top = Math.max(...foot); body = body.filter((p) => p.mid > top + 1); }
      }
      head.pairs.forEach((pair, side) => {
        const lo = pair.uni === 0 ? -Infinity : edges[pair.uni - 1];
        const hi = edges[pair.uni];
        const ucx = cxs[pair.uni];
        const mine = body.filter((p) => { const c = colOf(p.cx); return c === pair.uni || c === pair.com; });
        // Grid rows: ruling lines across the university column, else its pictures, else the gaps between lines.
        // (A line across the university and the commission column; one under a part of a cell only is not a grid row.)
        const bounds = levels.filter((l) => crosses(l, ucx) && crosses(l, cxs[pair.com])).map((l) => l.y).sort((a, b) => b - a);
        let intervals = [];
        if (bounds.length >= 2) {
          for (let i = 0; i + 1 < bounds.length; i += 1) intervals.push([bounds[i], bounds[i + 1]]);
          // Text above the first line or below the last (a table with no outer border) gets a row of its own.
          if (mine.some((p) => p.mid > bounds[0])) intervals.unshift([Infinity, bounds[0]]);
        } else {
          const pics = images.filter((b) => (b.x0 + b.x1) / 2 > lo && (b.x0 + b.x1) / 2 < hi && b.y1 < head.bottom + 2).sort((a, b) => b.y1 - a.y1);
          if (pics.length >= 2) {
            const cuts = pics.slice(1).map((b, i) => (pics[i].y0 + b.y1) / 2);
            [Infinity, ...cuts].forEach((top, i) => intervals.push([top, i < cuts.length ? cuts[i] : -Infinity]));
          } else {
            const ls = linesOf(mine);
            if (!ls.length) return;
            const steps = ls.slice(1).map((l, i) => ls[i].mid - l.mid).sort((a, b) => a - b);
            const median = steps.length ? steps[Math.floor(steps.length / 2)] : 0;
            let top = Infinity;
            ls.forEach((l, i) => {
              if (i && ls[i - 1].mid - l.mid > Math.max(l.h * 2.6, median * 1.6)) { const cut = (ls[i - 1].mid + l.mid) / 2; intervals.push([top, cut]); top = cut; }
            });
            intervals.push([top, -Infinity]);
          }
        }
        let row = 0;
        intervals.forEach(([top, bottom]) => {
          const inCell = mine.filter((p) => p.mid <= top && p.mid > bottom);
          if (!inCell.length) return;
          const com = logical(linesOf(inCell.filter((p) => colOf(p.cx) === pair.com)));
          const uni = logical(linesOf(inCell.filter((p) => colOf(p.cx) === pair.uni)), { names: true });
          row += 1;
          if (!com.length) return;
          const made = cellRows(uni, com);
          if (!made.rows.length) return;
          cells += 1;
          const place = { page: pg, row, side: head.pairs.length === 2 ? (side ? 'right' : 'left') : head.pairs.length > 2 ? `column ${side + 1}` : '' };
          // Where the cell is on the page (PDF units), so the check window can outline it on the page's picture.
          const ys = inCell.map((p) => p.mid);
          const vx = vRules.map((b) => (b.x0 + b.x1) / 2);
          const left = Number.isFinite(lo) ? lo : (vx.filter((x) => x < ucx).sort((a, b) => b - a)[0] ?? ucx - (hi - ucx));
          const ccx = cxs[pair.com];
          const rightEdge = pair.com < edges.length ? edges[pair.com] : (vx.filter((x) => x > ccx).sort((a, b) => a - b)[0] ?? ccx + (ccx - edges[pair.com - 1]));
          place.box = {
            x0: Math.round(left), x1: Math.round(rightEdge),
            y1: Math.round(Number.isFinite(top) ? top : Math.max(...ys) + 12), y0: Math.round(Number.isFinite(bottom) ? bottom : Math.min(...ys) - 12),
          };
          made.rows.forEach((r) => out.push({ ...r, place, cell: `${pg}-${row}-${side}`, needsUniversity: made.needsUniversity, top }));
        });
      });
      carry = { cols: head.cols, pairs: head.pairs };
    });
    if (!out.length) return tableRows(pieces, allBoxes);
    const sideOrder = (r) => (r.cell.split('-')[2] | 0);
    out.sort((a, b) => a.place.page - b.place.page || a.place.row - b.place.row || sideOrder(a) - sideOrder(b));
    const rows = out.map(({ top, ...r }) => {
      const commission = clean(r.commission);
      return { university: clean(r.university), level: r.level, commission, ...readCommission(commission), notes: clean(r.notes), place: r.place, cell: r.cell, needsUniversity: r.needsUniversity };
    });
    return { rows, extra: [], grid: { cells, pages: pages.length } };
  }

  // ---- 5. a table with drawn borders: one cell spanning several rows (the owner, 10 Dec 2026) ----
  // Some partners send a ruled table "S. N. | Name of the partner institution | Program level | Partner commission", where a university's
  // cell spans the rows of its levels, a level cell names several levels ("UG & PG", "Foundation, Int Year one & Pre Master"), a
  // commission cell holds tiers on several lines ("1-6 students enrolled: 22%", "7+ students enrolled: 25%", "(From 7 students)"), and a
  // pathway provider lists its universities in one cell under a group heading. Read line by line, the spanning cells and the lines of
  // one cell are lost; so the table is read by its cell rectangles (the ruling lines from geometryFromOps):
  //   - the columns are the vertical ruling lines; the heading row names them (S. N. is left out); a page with no heading row keeps the
  //     columns of the page before;
  //   - in each column the cells are cut by the horizontal lines that cross it, so a cell with no line under it spans the rows beside it;
  //   - every (university cell, level cell, commission cell) met going down gives rows: one per university named in the university
  //     cell (a group heading's universities each get the rows; the heading goes in Notes) and one per level named in the level cell;
  //   - the commission is the cell's lines as written, tidied ("1-6 students: 22%; 7+ students: 25%"); its lines in brackets go in Notes;
  //   - an empty university cell is the university above it (also over a page break); lines outside the table are `extra`.
  // Returns { rows, extra } (no `grid`: the universities are words, not pictures), or null when no page has such a table.
  const LEVEL_TOKENS = [
    [/^(?:(direct|pathway)\s*)?(?:ug|undergraduate|under[\s-]graduate)$/i, (q) => (q ? `${tidyLabel(q)} UG` : 'Undergraduate')],
    [/^(?:(direct|pathway)\s*)?(?:pg|pgt|postgraduate|post[\s-]graduate|postgraduate taught)$/i, (q) => (q ? `${tidyLabel(q)} PG` : 'Postgraduate')],
    [/^(?:international\s+|int\.?\s+)?foundation(?:\s+year|\s+programme)?$|^ifp$/i, () => 'Foundation'],
    [/^(?:international\s+|int\.?\s+)?year\s+(?:one|1)$|^iy1$/i, () => 'Year One'],
    [/^pre[\s-]?masters?$|^pre[\s-]?master's$|^pmp$/i, () => 'Pre-Masters'],
    [/^mres$/i, () => 'MRes'], [/^dba$/i, () => 'DBA'], [/^(?:phd|doctorate|phd\s*\/\s*doctorate)$/i, () => 'PhD'],
    [/^mba$/i, () => 'MBA'], [/^mbbs$/i, () => 'MBBS'], [/^llm$/i, () => 'LLM'], [/^top[\s-]?up$/i, () => 'Top-up'],
  ];
  const levelToken = (t, carry) => {
    const s = clean(t).replace(/[.:]+$/, '');
    for (const [re, name] of LEVEL_TOKENS) {
      const m = re.exec(s);
      if (m) return name(m[1] || (/^(?:ug|pg|pgt)$/i.test(s) ? carry : ''));
    }
    return '';
  };
  // A level cell -> its levels, in order. "UG & PG" -> Undergraduate, Postgraduate; "Direct UG & PG" -> Direct UG, Direct PG;
  // "MRes DBA PhD/Doctorate" -> MRes, DBA, PhD. A cell that is not only levels is kept whole, as written.
  function splitLevels(text) {
    const s = clean(text).replace(/\b(direct|pathway)(?=(?:ug|pg)\b)/gi, '$1 ').replace(/\s*&\s*/g, ' & ');
    if (!s) return [''];
    const parts = s.split(/\s*(?:,|&|\+|;|\band\b|\/(?!\s*doctor))\s*/i).filter(Boolean);
    const out = []; let carry = '';
    const ok = parts.every((p) => {
      let one = levelToken(p, carry);
      if (one) { const q = /^(direct|pathway)\b/i.exec(p); if (q) carry = q[1]; out.push(one); return true; }
      // Several levels with no comma between them ("MRes DBA PhD/Doctorate"): each word (or two) a level.
      const words = p.split(' '); const got = [];
      for (let i = 0; i < words.length;) {
        const n = [3, 2, 1].find((k) => i + k <= words.length && levelToken(words.slice(i, i + k).join(' '), carry));
        if (!n) return false;
        got.push(levelToken(words.slice(i, i + n).join(' '), carry)); i += n;
      }
      out.push(...got);
      return got.length > 0;
    });
    if (!ok || !out.length) { const one = levelLabel(s) || levelOf(s); return [/^(?:All|Undergraduate|Postgraduate|Foundation|Year One|Pre-Masters)$/.test(one) || levelLabel(s) ? one : s]; }
    return [...new Set(out)];
  }
  // One line of tiers, tidied: "1- 6 students enrolled: 22%" -> "1-6 students: 22%"; "7 + Students enrolled : 25 %" -> "7+ students: 25%";
  // "1 to 9 Students 13%" -> "1-9 students: 13%"; "1-4Studentsenrolled:15%" -> "1-4 students: 15%". Other lines keep their words;
  // only the spaces around %, :, - and + are tidied.
  function tidyTier(text) {
    let t = clean(text).replace(/(\d)\s+%/g, '$1%').replace(/\s+:/g, ':').replace(/:(?=\S)/g, ': ');
    if (/students?/i.test(t)) {
      t = t.replace(/(\d\+?)(?=students?)/gi, '$1 ').replace(/(students?)(?=enrol)/gi, '$1 ').replace(/\s*\benrol(?:l)?ed\b/gi, '').replace(/(\d)\s*(?:-|to)\s*(\d)/gi, '$1-$2').replace(/(\d)\s*\+/g, '$1+')
        .replace(/(\d\+?)\s*(students?)\b/gi, (m, n, w) => `${n} ${w.toLowerCase()}`)
        .replace(/\b(students?)\s*:?\s*(?=\d{1,3}(?:\.\d+)?%|£|€|\$)/gi, '$1: ');
    }
    return clean(t);
  }
  // A commission cell's lines -> { commission, notes }. Lines in brackets ("(From 7 students)", "(Key Point: ...)") are notes; a line
  // starting in lower case, or inside an open bracket, continues the line above; a heading line with no rate ("1st Year Pathways")
  // leads the next line ("1st Year Pathways: 1-5 students: 18%").
  function commissionCell(lines) {
    const joined = [];
    lines.forEach((t) => {
      const prev = joined[joined.length - 1];
      const open = prev !== undefined && (prev.match(/\(/g) || []).length > (prev.match(/\)/g) || []).length;
      if (prev !== undefined && (open || /^[a-z]/.test(t))) joined[joined.length - 1] = clean(`${prev} ${t}`);
      else joined.push(clean(t));
    });
    const main = []; const notes = []; let lead = '';
    joined.forEach((t) => {
      if (/^\(.*\)$/.test(t)) { notes.push(tidyTier(t.slice(1, -1))); return; }
      if (!hasCommission(t) && !/^(?:tbc|tba|n\/a|nil|none)$/i.test(t)) { lead = lead ? `${lead} ${t}` : t; return; }
      const line = tidyTier(t);
      main.push(lead ? `${lead.replace(/[:\s]+$/, '')}: ${line}` : line); lead = '';
    });
    if (lead) { if (main.length) notes.push(lead); else main.push(lead); }
    return { commission: main.join('; '), notes: notes.join('; ') };
  }
  // A university cell's lines -> { names, group, notes }. Wrapped lines are joined (a line ending in "of", "&", "-" or ",", or starting
  // with "(", "&", "-" or a small letter, or one that is not a university's name by itself); several universities' names, one per
  // line, stay apart; a first line naming a pathway provider ("... Pathways - International Study Centres", "OnCampus") over two
  // universities or more is the group heading; a long bracket ("(No commission is payable for ...)") is a note.
  function universityCell(lines) {
    const units = [];
    const named = (t) => isUniversity(t) || /\bstudy cent(?:re|er)s?\b|\bpathways?\b|\bgroup\b/i.test(t);
    lines.forEach((t) => {
      const prev = units[units.length - 1];
      const join = prev !== undefined && (/(?:\bof|\bthe|\band|\bfor|&|-|,)$/i.test(prev) || /^[(&,\-a-z]/.test(t) || /^(?:international\s+)?study cent(?:re|er)s?$/i.test(t) || !named(prev) || !named(t)
        || (prev.match(/\(/g) || []).length > (prev.match(/\)/g) || []).length);
      if (join) units[units.length - 1] = clean(/-$/.test(prev) || /^-/.test(t) ? `${prev.replace(/\s*-$/, '')} - ${t.replace(/^-\s*/, '')}` : `${prev} ${t}`);
      else units.push(clean(t));
    });
    const notes = [];
    const names = units.map((u) => {
      const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(u);
      if (m && clean(m[1]) && m[2].split(/\s+/).length >= 4) { notes.push(clean(m[2])); return clean(m[1]); }
      return u;
    }).filter(Boolean);
    let group = '';
    if (names.length >= 3) {
      const first = names[0];
      const rest = names.slice(1);
      if (/\bpathways?\b|\bstudy cent(?:re|er)s?\b|\bgroup\b/i.test(first) || rest.every((n) => n.toLowerCase().startsWith(first.toLowerCase()))) { group = first; names.shift(); }
    }
    return { names, group, notes: notes.join('; ') };
  }
  // The heading row's cells -> each column's part ('' for S. N. and anything else left out).
  function tableRoles(texts) {
    const roles = texts.map((raw) => {
      const t = clean(raw);
      if (!t || t.length > 60) return '';
      if (/^(?:s\.?\s*n(?:o|um)?\.?|sl\.?\s*no\.?|serial(?: no\.?)?|no\.?|#|sr\.?\s*no\.?)$/i.test(t)) return '';
      if (HEAD.commission.test(t) && !HEAD.university.test(t.replace(/\bpartner\b/gi, ''))) return 'commission';
      if (HEAD.level.test(t) && !/universit|institution/i.test(t)) return 'level';
      if (HEAD.university.test(t)) return 'university';
      if (HEAD.notes.test(t)) return 'notes';
      return '';
    });
    return roles.includes('university') && roles.includes('commission') ? roles : null;
  }
  function tableRows(pieces, boxes) {
    const pages = [...new Set(pieces.map((p) => p.page))].sort((a, b) => a - b);
    const rows = []; const extra = [];
    let carry = null; // { xs, roles } of the page before
    let lastNames = null; let tables = 0;
    // Pieces -> lines (a smaller piece a little above, such as the "nd" of "2nd", is on the line it belongs to), left to right.
    const lineTexts = (list) => {
      const sorted = list.slice().sort((a, b) => b.y - a.y || a.x - b.x);
      const lines = [];
      sorted.forEach((p) => {
        const line = lines.find((l) => Math.abs(l.y - p.y) <= Math.max(l.h, p.h) * 0.45);
        if (line) { line.pieces.push(p); if (p.h > line.h) { line.h = p.h; line.y = p.y; } } else lines.push({ y: p.y, h: p.h, pieces: [p] });
      });
      return lines.sort((a, b) => b.y - a.y).map((l) => {
        l.pieces.sort((a, b) => a.x - b.x);
        let text = ''; let end = null;
        l.pieces.forEach((p) => { const gap = end === null ? 0 : p.x - end; text += (end !== null && gap > l.h * 0.15 && !/\s$/.test(text) && !/^\s/.test(p.text) ? ' ' : '') + p.text; end = Math.max(end === null ? -Infinity : end, p.x + p.w); });
        return clean(text);
      }).filter(Boolean);
    };
    const cluster = (vals, tol) => {
      const out = [];
      vals.slice().sort((a, b) => a.v - b.v).forEach((o) => { const c = out[out.length - 1]; if (c && o.v - c.last <= tol) { c.sum += o.v; c.n += 1; c.len += o.len; c.last = o.v; } else out.push({ sum: o.v, n: 1, len: o.len, last: o.v }); });
      return out.map((c) => ({ v: c.sum / c.n, len: c.len }));
    };
    pages.forEach((pg) => {
      const list = pieces.filter((p) => p.page === pg);
      const pb = boxes.filter((b) => (Number(b.page) || 1) === pg && b.kind !== 'image');
      const vR = pb.filter((b) => b.x1 - b.x0 < 2.5 && b.y1 - b.y0 > 4);
      const hR = pb.filter((b) => b.y1 - b.y0 < 2.5 && b.x1 - b.x0 > 8);
      const vx = cluster(vR.map((b) => ({ v: (b.x0 + b.x1) / 2, len: b.y1 - b.y0 })), 2);
      const longest = Math.max(0, ...vx.map((c) => c.len));
      const xs = vx.filter((c) => c.len >= longest * 0.4 && c.len > 40).map((c) => c.v);
      if (xs.length < 3) { if (tables) lineTexts(list).forEach((t) => extra.push(t)); return; }
      const inTable = vR.filter((b) => xs.some((x) => Math.abs((b.x0 + b.x1) / 2 - x) <= 2));
      const top = Math.max(...inTable.map((b) => b.y1)); const bottom = Math.min(...inTable.map((b) => b.y0));
      const cols = xs.slice(0, -1).map((x, i) => ({ x0: x, x1: xs[i + 1], cx: (x + xs[i + 1]) / 2 }));
      // The horizontal lines across each column, top to bottom (the table's top and bottom included).
      const ys = cluster(hR.filter((b) => (b.y0 + b.y1) / 2 <= top + 2 && (b.y0 + b.y1) / 2 >= bottom - 2).map((b) => ({ v: (b.y0 + b.y1) / 2, len: 0, b })), 1.5);
      const cuts = cols.map((c) => {
        const at = ys.filter((y) => hR.some((b) => Math.abs((b.y0 + b.y1) / 2 - y.v) <= 1.6 && b.x0 - 1 <= c.cx && b.x1 + 1 >= c.cx)).map((y) => y.v);
        return [top, ...at, bottom].map((v) => Math.round(v * 10) / 10).sort((a, b) => b - a).filter((v, i, a) => !i || a[i - 1] - v > 1.5);
      });
      const colOf = (p) => cols.findIndex((c) => p.cx >= c.x0 && p.cx < c.x1);
      const inside = list.filter((p) => p.mid <= top + 1 && p.mid >= bottom - 1 && colOf(p) >= 0);
      const outside = list.filter((p) => !inside.includes(p));
      const cellAt = (ci, y) => { const k = cuts[ci].findIndex((v, i) => i + 1 < cuts[ci].length && y <= v && y > cuts[ci][i + 1]); return k; };
      const cellText = (ci, k) => (k < 0 ? [] : lineTexts(inside.filter((p) => colOf(p) === ci && cellAt(ci, p.mid) === k)));
      // The heading row: the top cell of each column, when it names the columns; else the columns of the page before.
      let roles = tableRoles(cols.map((c, ci) => cellText(ci, 0).join(' ')));
      let first = roles ? 1 : 0;
      if (!roles && carry && carry.roles.length === cols.length && carry.xs.every((x, i) => Math.abs(x - xs[i]) <= 6)) roles = carry.roles;
      if (!roles) { if (tables) lineTexts(list).forEach((t) => extra.push(t)); return; }
      tables += 1;
      carry = { xs, roles };
      const uc = roles.indexOf('university'); const lc = roles.indexOf('level'); const cc = roles.indexOf('commission'); const nc = roles.indexOf('notes');
      const below = first ? cuts.map((c) => c[1]).reduce((a, b) => Math.min(a, b)) : top;
      const used = [uc, lc, cc, nc].filter((i) => i >= 0);
      const fine = [...new Set(used.flatMap((ci) => cuts[ci]).filter((v) => v <= below + 0.5))].sort((a, b) => b - a);
      const seen = new Set(); const uniDone = new Map();
      fine.slice(0, -1).forEach((y, i) => {
        const mid = (y + fine[i + 1]) / 2;
        const key = used.map((ci) => cellAt(ci, mid)).join('|');
        if (seen.has(key)) return;
        seen.add(key);
        const com = commissionCell(cellText(cc, cellAt(cc, mid)));
        const levels = lc >= 0 ? splitLevels(cellText(lc, cellAt(lc, mid)).join(' ')) : [''];
        const uk = cellAt(uc, mid);
        const uniLines = cellText(uc, uk);
        let uni = uniDone.get(uk);
        if (!uni) {
          uni = uniLines.length ? universityCell(uniLines) : (lastNames || { names: [], group: '', notes: '' });
          uniDone.set(uk, uni);
        }
        if (uniLines.length) lastNames = uni;
        if (!com.commission && !(levels.length && levels[0])) return;
        const cellNotes = nc >= 0 ? cellText(nc, cellAt(nc, mid)).join(' ') : '';
        const notes = [uni.group, uni.notes, com.notes, cellNotes].filter(Boolean).join('; ');
        const names = uni.names.length ? uni.names : [''];
        names.forEach((name) => levels.forEach((level) => rows.push({ university: name, level, commission: com.commission, ...readCommission(com.commission), notes, needsUniversity: !name })));
      });
      lineTexts(outside).forEach((t) => extra.push(t));
    });
    if (!rows.length) return null;
    // A university named twice in one group, or a line repeated on every page ("SCHEDULE 1"), is kept once.
    const once = (list, key) => { const seen = new Set(); return list.filter((x) => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; }); };
    return { rows: once(rows, (r) => [r.university, r.level, r.commission, r.notes].join('|').toLowerCase()), extra: once(extra, (t) => t.toLowerCase()) };
  }

  return { linesFromItems, parseRows, readCommission, levelOf, plainLevel, levelLabel, isUniversity, LEVEL_NAMES, geometryFromOps, gridRows, splitLevels, tidyTier };
}));
