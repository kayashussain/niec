// Answer 86 (the owner, 11 Dec 2026): names and places in proper capitals on every save, notes as sentences (shared/text-case.js has the
// rules). This file is the server's side of it:
//
//   knownLists(dir, workbook)   the exact spellings a typed value is matched against, whatever its capitals: the universities and their
//                               courses (Universities), the partners (Partner Universities, B2B partners, agents, the branches and Head
//                               Office), the "Where exactly" choices, and the spellings already used on All Students (the most used
//                               one with capitals). Read from the data folder's files only (nothing is written), so the tidy script
//                               (scripts/tidy-capitals.js) uses the very same lists.
//   fixChangedCells(before, next, lists)   on a save: the cells of the name, place and note columns that this save changed are written
//                               properly in `next` (a cell nobody changed is never touched, so old data stays as it was until the tidy).
//   tidyWorkbook(wb, lists), tidyCards(cards, lists)   the one-time tidy of what is saved (names and places only; notes and history are
//                               left as written, the owner's choice).

const fs = require('fs');
const path = require('path');
const TextCase = require('../shared/text-case');
const Fields = require('./card-fields');

const readJSON = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; } };
const hasCapitals = (s) => /[A-Z]/.test(s) && /[a-z]/.test(s); // a spelling someone wrote with care, not all small or all capitals

// The files read and when: read again only when one of them changed.
let memo = null;
function fromFiles(dir) {
  const files = ['fact-file.json', 'direct-universities.json', 'b2b-partners.json', 'agents.json', 'source-options.json', 'planning.json'].map((f) => path.join(dir, f));
  const stamp = files.map((f) => { try { const s = fs.statSync(f); return `${s.mtimeMs}:${s.size}`; } catch (e) { return '-'; } }).join('|');
  if (memo && memo.dir === dir && memo.stamp === stamp) return memo.lists;
  const university = []; const course = []; const partner = []; const source = [];
  const facts = readJSON(files[0]);
  ((facts && facts.universities) || []).forEach((u) => {
    if (u && u.name) university.push(u.name);
    ((u && u.aliases) || []).forEach((a) => university.push(a));
    ((u && u.profile && u.profile.courses) || []).forEach((c) => { if (c && c.name) course.push(c.name); });
  });
  [files[1], files[2], files[3]].forEach((f) => { const d = readJSON(f); ((d && d.universities) || []).forEach((p) => { if (p && p.name) partner.push(p.name); }); });
  // Direct partners are universities too ("Direct (University of ...)" on All Students).
  const direct = readJSON(files[1]);
  ((direct && direct.universities) || []).forEach((p) => { if (p && p.name) { university.push(p.name); partner.push(`Direct (${p.name})`); } });
  (Fields.BRANCHES || []).forEach((b) => partner.push(`${b} Branch`));
  partner.push('Head Office');
  const starting = Fields.SOURCE_DETAILS || {};
  Object.values(starting).forEach((l) => (Array.isArray(l) ? l : []).forEach((x) => source.push(typeof x === 'string' ? x : (x && (x.label || x.name)) || '')));
  const opts = readJSON(files[4]);
  Object.values((opts && opts.added) || {}).forEach((l) => (Array.isArray(l) ? l : []).forEach((x) => source.push(x)));
  // The events and campaigns of Events and marketing are "Where exactly" of an Events student.
  const plan = readJSON(files[5]);
  ((plan && plan.events) || []).forEach((e) => { if (e && e.name) source.push(e.name); });
  // The spend lines' words are the same "Where exactly" (the Dashboard joins the two by these words), and an agent is an Agent's.
  ((plan && plan.spend) || []).forEach((x) => { if (x && x.detail) source.push(x.detail); });
  partner.forEach((x) => source.push(x));
  const lists = { university, course, partner, source };
  memo = { dir, stamp, lists };
  return lists;
}

// The spellings used on All Students, per known list, the most used one first (only those written with capitals).
function fromWorkbook(wb) {
  const counts = { university: new Map(), course: new Map(), partner: new Map() };
  ((wb && wb.sheets) || []).forEach((sh) => (sh.rows || []).forEach((r) => {
    Object.entries(TextCase.COLUMN_KNOWN).forEach(([col, which]) => {
      const v = String((r && r[col]) || '').replace(/\s+/g, ' ').trim();
      if (v && hasCapitals(v)) counts[which].set(v, (counts[which].get(v) || 0) + 1);
    });
  }));
  const out = {};
  Object.entries(counts).forEach(([k, m]) => { out[k] = [...m.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => v); });
  return out;
}

// The lists as maps: the official lists first (their spelling wins), then All Students' own. An official name all in capitals is kept
// as it is ("KIEC", "IDP": before review 8 it was skipped and the partner saved as "Kiec"); one all in small letters is skipped, except
// in the source list: "Where exactly" and the platform are found by their very words (the Dashboard, the spend lines of Events and
// marketing, the list of choices), so a choice added in small letters ("college fair") is saved as the list has it, never split in two.
let wbMemo = null;
function knownLists(dir, workbook) {
  const files = fromFiles(dir);
  if (!wbMemo || wbMemo.wb !== workbook || wbMemo.files !== files) {
    const used = fromWorkbook(workbook);
    const official = (k) => (files[k] || []).filter((s) => (k === 'source' ? String(s || '').trim() : /[A-Z]/.test(s)));
    const map = (k) => TextCase.knownOf([...official(k), ...(used[k] || []).filter(hasCapitals)]);
    wbMemo = { wb: workbook, files, lists: { university: map('university'), course: map('course'), partner: map('partner'), source: map('source') } };
  }
  return wbMemo.lists;
}

// On a save: the cells this save changed (against `before`, the students as saved until now) in a name, place or note column, written
// properly. Rows are replaced, never changed in place (a row may be shared with an earlier revision). Returns how many cells changed.
function fixChangedCells(before, next, lists) {
  if (!next || !Array.isArray(next.sheets)) return 0;
  const old = new Map();
  ((before && before.sheets) || []).forEach((sh) => (sh.rows || []).forEach((r) => { if (r && r._id) old.set(r._id, r); }));
  const cols = Object.keys(TextCase.COLUMN_KIND);
  let n = 0;
  const sheets = next.sheets.map((sh) => {
    let rows = null;
    (sh.rows || []).forEach((r, i) => {
      if (!r || typeof r !== 'object') return;
      const was = r._id ? old.get(r._id) : null;
      if (was === r) return; // the same row as before: nothing typed
      let copy = null;
      cols.forEach((col) => {
        const v = r[col];
        if (typeof v !== 'string' || !v || (was && was[col] === v)) return;
        const fixed = TextCase.forColumn(col, v, lists);
        if (fixed === v) return;
        if (!copy) copy = { ...r };
        copy[col] = fixed;
        n += 1;
      });
      if (copy) { if (!rows) rows = sh.rows.slice(); rows[i] = copy; }
    });
    return rows ? { ...sh, rows } : sh;
  });
  if (n) next.sheets = sheets;
  return n;
}

// The one-time tidy of the saved students: every name and place cell (not the notes), with the change list.
function tidyWorkbook(wb, lists) {
  const changes = [];
  const cols = Object.entries(TextCase.COLUMN_KIND).filter(([, k]) => k !== 'note').map(([c]) => c);
  const sheets = ((wb && wb.sheets) || []).map((sh) => {
    let rows = null;
    (sh.rows || []).forEach((r, i) => {
      if (!r || typeof r !== 'object') return;
      let copy = null;
      cols.forEach((col) => {
        const v = r[col];
        if (typeof v !== 'string' || !v.trim()) return;
        const fixed = TextCase.forColumn(col, v, lists);
        if (fixed === v) return;
        if (!copy) copy = { ...r };
        copy[col] = fixed;
        changes.push({ where: 'data.json', intake: sh.name || sh.id, id: r._id || '', student: [r['FIRST NAME'], r['LAST NAME']].filter(Boolean).join(' '), field: col, from: v, to: fixed });
      });
      if (copy) { if (!rows) rows = sh.rows.slice(); rows[i] = copy; }
    });
    return rows ? { ...sh, rows } : sh;
  });
  return { workbook: changes.length ? { ...wb, sheets } : wb, changes };
}

// The one-time tidy of the cards: the places and titles of each profile (Where in the UK, the address, the subject), never the notes,
// remarks or history. `names`: row id -> the student's name, for the change list.
// "Where exactly" and the platform are left as saved: the Dashboard, the spend lines of Events and marketing and the list of choices
// (source-options.json) find the students by these very words, so one changed alone would split a source in two.
const TIDY_SKIPS = ['sourceDetail', 'sourcePlatform'];
function tidyCards(cardsFile, lists, names = new Map()) {
  const changes = [];
  const cards = (cardsFile && cardsFile.cards) || {};
  const out = {};
  Object.entries(cards).forEach(([id, c]) => {
    const p = c && c.profile;
    if (!p || typeof p !== 'object') { out[id] = c; return; }
    let copy = null;
    Object.entries(TextCase.PROFILE_KIND).forEach(([k, kind]) => {
      if (kind === 'note' || TIDY_SKIPS.includes(k) || typeof p[k] !== 'string' || !p[k].trim()) return;
      const fixed = TextCase.forProfile({ [k]: p[k] }, {}, lists)[k];
      if (fixed === p[k]) return;
      if (!copy) copy = { ...p };
      copy[k] = fixed;
      changes.push({ where: 'cards.json', intake: '', id, student: names.get(id) || '', field: `profile.${k}`, from: p[k], to: fixed });
    });
    out[id] = copy ? { ...c, profile: copy } : c;
  });
  return { cards: changes.length ? { ...cardsFile, cards: out } : cardsFile, changes };
}

module.exports = { knownLists, fixChangedCells, tidyWorkbook, tidyCards, fromFiles };
