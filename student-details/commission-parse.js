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
    if (!out.length) return null;
    const sideOrder = (r) => (r.cell.split('-')[2] | 0);
    out.sort((a, b) => a.place.page - b.place.page || a.place.row - b.place.row || sideOrder(a) - sideOrder(b));
    const rows = out.map(({ top, ...r }) => {
      const commission = clean(r.commission);
      return { university: clean(r.university), level: r.level, commission, ...readCommission(commission), notes: clean(r.notes), place: r.place, cell: r.cell, needsUniversity: r.needsUniversity };
    });
    return { rows, extra: [], grid: { cells, pages: pages.length } };
  }

  return { linesFromItems, parseRows, readCommission, levelOf, plainLevel, levelLabel, isUniversity, LEVEL_NAMES, geometryFromOps, gridRows };
}));
