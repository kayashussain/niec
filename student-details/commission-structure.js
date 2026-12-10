// The commission structure of each intake (answer 72, the owner, 10 Dec 2026), on a B2B partner and on a Partner University.
//
// Admin (and the Manager, who has Admin's rights: answer 35) uploads the intake's PDF on the partner; the page reads its text in the
// browser (commission-parse.js, pdf.js), shows the table for checking, and saves only when Save is pressed (the rule of 16 Nov 2026).
// What is kept, on the partner's own record next to its other lists (approved stored data, 10 Dec 2026):
//
//   commissionStructures: [{ intake: 'Sep Intake 2026', fileId: '<the PDF among the partner's files>', savedAt, savedBy,
//                            rows: [{ university, universityId?, level, commission, kind: 'percent' | 'amount' | 'tiers', value?, currency?, notes }] }]
//
// One entry per intake (saving an intake again replaces its table). `kind` and `value` are read again here from the commission as
// written (commission-parse.js readCommission), never taken from the page. `universityId` is the university's page in Universities
// when its name is the same university by the one-name rule (uni-names.js); a name not in Universities is kept as typed.
// Old records have no list and read as none: nothing is migrated.
//
// Routes (only accounts with the partners in full: Admin and the Manager; no team ever receives a commission, partner-access.js):
//   GET  /api/commission-structures                       the intakes to choose from and the Universities names to match against
//   POST /api/(b2b|direct)/:id/commission-structure        { intake, fileId, rows } saves that intake's table
//   POST /api/(b2b|direct)/:id/commission-structure/delete { intake } removes it (the PDF stays among the partner's files)
//   POST /api/(b2b|direct)/:id/commission-structure/row    { intake, action: 'edit' | 'add' | 'remove', index, was, row } changes one
//        rate of a saved intake (answer 75, the owner, 10 Dec 2026): the other rows, their kinds and the other intakes stay as they are;
//        `was` is the row as the page showed it, so a row changed meanwhile by someone else is never overwritten. One Activity line.
//   GET  /api/commission-structures/suggestions            Admin only (the Incentive page, answer 65): each visa student's partner rate
const CP = require('./commission-parse');
const UniNames = require('./uni-names');
const Levels = require('./levels');
const { samePartner } = require('./partner-names');
const { plainPartner } = require('./card-fields');

const LIMITS = { intakes: 40, rows: 600, university: 200, level: 60, commission: 200, notes: 500, intake: 80 };
const LEVELS = CP.LEVEL_NAMES;
const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

// An intake as a season and year ("Sep Intake 2026", "September 2026" and "Sept 2026" are the same intake), else its plain name.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const SEASON_OF = [1, 1, 1, 5, 5, 5, 5, 5, 9, 9, 9, 9];
function intakeKey(name) {
  const t = String(name || '').toLowerCase();
  const m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\b[^\d]{0,20}(\d{4})\b/.exec(t);
  if (!m) return t.replace(/[^a-z0-9]+/g, '');
  return `${m[2]}-${String(SEASON_OF[MONTHS.indexOf(m[1])]).padStart(2, '0')}`;
}
const SHORT = { 1: 'Jan', 5: 'May', 9: 'Sep' };
// The intakes Admin may choose: the student sheets' own names, and the three seasons of this year and the next as the portal names
// them ("Jan Intake 2027", "May Intake 2027", "Sep Intake 2027"), each once, in order.
function intakeChoices(sheetNames, now = new Date()) {
  const byKey = new Map();
  (sheetNames || []).forEach((n) => { const k = intakeKey(n); if (n && !byKey.has(k)) byKey.set(k, n); });
  const y = now.getFullYear();
  [y, y + 1].forEach((year) => [1, 5, 9].forEach((mo) => { const k = `${year}-${String(mo).padStart(2, '0')}`; if (!byKey.has(k)) byKey.set(k, `${SHORT[mo]} Intake ${year}`); }));
  return [...byKey.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, n]) => n);
}

// One saved row, whatever was sent: text within limits, the level one of the known names (or as typed when it is not), and the kind
// and number read from the commission as written.
function cleanRow(r, universities) {
  const university = str(r && r.university, LIMITS.university);
  const commission = str(r && r.commission, LIMITS.commission);
  const notes = str(r && r.notes, LIMITS.notes);
  const typedLevel = str(r && r.level, LIMITS.level);
  // A plain level is kept by its name ("UG" -> Undergraduate); a qualified one as typed ("Pathway UG", "MRes", "Nursing", "DBA"), so the
  // partner's own split of its rates is not lost when saved.
  const level = LEVELS.includes(typedLevel) ? typedLevel : (CP.plainLevel(typedLevel) || typedLevel);
  if (!university && !commission && !notes) return null;
  const read = CP.readCommission(commission);
  const page = university ? UniNames.find(universities || [], university) : null;
  return {
    university, ...(page && page.id ? { universityId: String(page.id) } : {}), level, commission,
    kind: read.kind, ...(read.value !== undefined ? { value: read.value } : {}), ...(read.currency ? { currency: read.currency } : {}), notes,
  };
}
// The whole list as stored (also used when a record is read, so a hand-edited file never shows more than this).
// Speed (10 Dec 2026): a partner's tables are read on every page that lists partners (All Students' partner list, Partners, the
// Dashboard...), and cleaning 380 rows with their text checks took most of the server's time of those pages. The clean form of a
// stored list is worked out once and kept beside it (the stores never change a stored list in place: a save writes a new list, and a
// list read again from the file is a new list), and every caller gets its own copy of it, so nothing one caller does can reach another.
const cleanedLists = new WeakMap(); // the stored list -> its clean form
function cleanStructures(list) {
  if (!Array.isArray(list)) return [];
  let done = cleanedLists.get(list);
  if (!done) { done = cleanStructuresNow(list); cleanedLists.set(list, done); }
  return done.map((e) => ({ ...e, rows: e.rows.map((r) => ({ ...r })) }));
}
function cleanStructuresNow(list) {
  return (Array.isArray(list) ? list : []).slice(0, LIMITS.intakes).filter((e) => e && typeof e === 'object' && str(e.intake, LIMITS.intake)).map((e) => ({
    intake: str(e.intake, LIMITS.intake),
    fileId: /^[a-f0-9]{12}$/.test(String(e.fileId || '')) ? e.fileId : '',
    rows: (Array.isArray(e.rows) ? e.rows : []).slice(0, LIMITS.rows).filter((r) => r && typeof r === 'object').map((r) => ({
      university: str(r.university, LIMITS.university), ...(/^[a-f0-9]{12}$/.test(String(r.universityId || '')) ? { universityId: r.universityId } : {}),
      level: str(r.level, LIMITS.level), commission: str(r.commission, LIMITS.commission),
      kind: ['percent', 'amount', 'tiers'].includes(r.kind) ? r.kind : 'tiers',
      ...(typeof r.value === 'number' && Number.isFinite(r.value) && r.value > 0 ? { value: r.value } : {}),
      ...(/^[A-Z]{3}$/.test(String(r.currency || '')) ? { currency: r.currency } : {}),
      notes: str(r.notes, LIMITS.notes),
    })),
    savedAt: str(e.savedAt, 40), savedBy: str(e.savedBy, 120),
  }));
}

// The student's level as the commission tables name levels ('' when the course name does not say).
function studentLevel(course) {
  const l = Levels.levelOf(String(course || ''));
  if (!l) return '';
  if (l === 'International Foundation Year' || l === 'Foundation or Year One') return 'Foundation';
  if (l === 'International Year One') return 'Year One';
  if (l === 'Pre-Masters') return 'Pre-Masters';
  if (l === 'Undergraduate' || l === 'Top-up') return 'Undergraduate';
  return 'Postgraduate'; // Postgraduate, Extended Masters, Masters by Research, PhD
}

// The rates of a partner's saved structure for one student: rows of the student's intake and university, the level when known.
function ratesFor(entry, student, { direct = false, universities = [] } = {}) {
  if (!entry) return [];
  const page = UniNames.find(universities, student.university);
  const sameUni = (r) => (!r.university && direct) || (page && r.universityId && r.universityId === String(page.id)) || UniNames.same(r.university, student.university);
  let rows = entry.rows.filter(sameUni);
  const level = studentLevel(student.course);
  // A qualified level ("Pathway UG", "MRes") counts as the level it names (Undergraduate, Postgraduate); one that names none ("Nursing",
  // "DBA") fits every student.
  const family = (l) => (LEVELS.includes(l) ? l : CP.levelOf(l || ''));
  const fits = (r) => { const f = family(r.level); return !f || f === 'All' || !level || f === level; };
  rows = rows.filter(fits);
  // A row for the student's own level comes before one for every level.
  if (level && rows.some((r) => family(r.level) === level)) rows = rows.filter((r) => family(r.level) === level);
  return rows.slice(0, 4).map((r) => ({
    kind: r.kind, ...(r.kind === 'percent' ? { value: r.value } : {}), commission: r.commission, level: r.level || '', university: r.university, notes: r.notes || '', intake: entry.intake,
  }));
}

function createCommissionStructure({ direct, b2b, facts, activity, getWorkbook, partnerAccess, Teams, readJSONBody, sendJSON, syncFromWorkbook }) {
  const universities = () => { try { return facts.list().map((u) => ({ id: u.id, name: u.name, aliases: u.aliases || [] })); } catch (e) { return []; } };
  const sheetNames = () => { const wb = getWorkbook(); return wb && Array.isArray(wb.sheets) ? wb.sheets.map((s) => s.name).filter(Boolean) : []; };
  const storeOf = (kind) => (kind === 'b2b' ? b2b : direct);
  const what = (kind) => (kind === 'b2b' ? 'B2B Partners' : 'Partner Universities');
  const record = (req, line, kind) => activity.record(req, req.user, kind === 'b2b' ? 'Edited partners' : 'Edited partner universities', { app: kind === 'b2b' ? 'B2B Partners' : 'Student Details', changes: [line] });

  async function handle(req, res, urlPath) {
    const one = /^\/api\/(b2b|direct)\/([a-f0-9]{12})\/commission-structure(\/delete|\/row)?$/.exec(urlPath);
    const top = urlPath === '/api/commission-structures' || urlPath === '/api/commission-structures/suggestions';
    if (!one && !top) return false;
    // Admin only, for the Incentive page (answer 65: not the Manager).
    if (urlPath === '/api/commission-structures/suggestions') {
      if (req.method !== 'GET') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
      if (!Teams.isAdmin(req.user)) { sendJSON(res, 403, { error: 'Incentive is for Admin only.' }); return true; }
      sendJSON(res, 200, { byStudent: suggestions() });
      return true;
    }
    const kind = one ? one[1] : 'b2b';
    const level = partnerAccess(req.user)[kind];
    if (level !== 'full') { sendJSON(res, 403, { error: 'The commission structures are for Admin and the Manager only.' }); return true; }
    if (top) {
      if (req.method !== 'GET') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
      sendJSON(res, 200, { intakes: intakeChoices(sheetNames()), universities: universities().map((u) => ({ id: u.id, name: u.name })) });
      return true;
    }
    if (req.method !== 'POST') { sendJSON(res, 405, { error: 'Method not allowed' }); return true; }
    const store = storeOf(kind);
    const id = one[2];
    const partner = store.get(id);
    if (!partner) { sendJSON(res, 404, { error: kind === 'b2b' ? 'No such partner.' : 'No such university.' }); return true; }
    let body;
    try { body = await readJSONBody(req, 1024 * 1024); } catch (e) { sendJSON(res, e.statusCode || 400, { error: e.message }); return true; }
    const intake = str(body && body.intake, LIMITS.intake);
    if (!intake) { sendJSON(res, 400, { error: 'Choose the intake of this commission structure. Nothing was saved.' }); return true; }
    const now = cleanStructures(partner.commissionStructures);
    const others = now.filter((e) => intakeKey(e.intake) !== intakeKey(intake));
    if (one[3] === '/row') return oneRow(req, res, { kind, id, partner, store, now, intake, body });
    if (one[3]) {
      if (others.length === now.length) { sendJSON(res, 404, { error: `${partner.name} has no commission structure for ${intake}.` }); return true; }
      const saved = store.setCommissionStructures(id, others, req.user.label);
      if (saved.error) { sendJSON(res, 400, { error: saved.error }); return true; }
      record(req, `Removed the commission structure of ${intake} from ${partner.name} (${what(kind)}); its PDF stays among the files`, kind);
      sendJSON(res, 200, { commissionStructures: cleanStructures(saved.university.commissionStructures) });
      return true;
    }
    if (!intakeChoices(sheetNames()).some((n) => intakeKey(n) === intakeKey(intake))) { sendJSON(res, 400, { error: `"${intake}" is not an intake of the portal. Nothing was saved.` }); return true; }
    const fileId = String((body && body.fileId) || '');
    if (fileId && !(partner.agreements || []).some((a) => a.id === fileId)) { sendJSON(res, 400, { error: 'That PDF is not among this partner\'s files. Upload it again. Nothing was saved.' }); return true; }
    // Deep review 5: a file uploaded as an agreement stays an agreement; it is never taken as a commission structure's PDF.
    if (fileId && (partner.agreements || []).some((a) => a.id === fileId && a.kind === 'agreement')) { sendJSON(res, 400, { error: 'That file is an agreement, not a commission structure. Upload the commission PDF. Nothing was saved.' }); return true; }
    if (!Array.isArray(body.rows)) { sendJSON(res, 400, { error: 'The table is missing. Nothing was saved.' }); return true; }
    if (body.rows.length > LIMITS.rows) { sendJSON(res, 400, { error: `A commission structure holds at most ${LIMITS.rows} rows. Nothing was saved.` }); return true; }
    if (!fileId && !body.rows.length) { sendJSON(res, 400, { error: 'There is nothing to save: no PDF and no rows.' }); return true; }
    const unis = universities();
    const rows = body.rows.map((r) => cleanRow(r, unis)).filter(Boolean);
    const blankCommission = rows.findIndex((r) => !r.commission);
    if (blankCommission !== -1) { sendJSON(res, 400, { error: `Row ${blankCommission + 1} (${rows[blankCommission].university || 'no university'}) has no commission. Write it, or remove the row. Nothing was saved.` }); return true; }
    const entry = { intake: (intakeChoices(sheetNames()).find((n) => intakeKey(n) === intakeKey(intake))) || intake, fileId, rows, savedAt: new Date().toISOString(), savedBy: str(req.user.label, 120) };
    const saved = store.setCommissionStructures(id, [...others, entry].sort((a, b) => intakeKey(a.intake).localeCompare(intakeKey(b.intake))), req.user.label);
    if (saved.error) { sendJSON(res, 400, { error: saved.error }); return true; }
    const changed = others.length !== now.length;
    record(req, `${changed ? 'Replaced' : 'Saved'} the commission structure of ${entry.intake} for ${partner.name} (${what(kind)}): ${rows.length} row${rows.length === 1 ? '' : 's'}${fileId ? ' with its PDF' : ''}`, kind);
    sendJSON(res, 200, { commissionStructures: cleanStructures(saved.university.commissionStructures) });
    return true;
  }

  // Answer 75 (the owner, 10 Dec 2026): one rate of a saved intake changed, added or removed from the details of the opened partner.
  // Only that row changes; the rest of the intake (its rows with their kinds, its PDF) and every other intake are kept as stored. Nothing
  // is written until the page's Save (or Remove, after its question): the rule of 16 Nov 2026.
  function oneRow(req, res, { kind, id, partner, store, now, intake, body }) {
    const entry = now.find((e) => intakeKey(e.intake) === intakeKey(intake));
    if (!entry) { sendJSON(res, 404, { error: `${partner.name} has no commission structure for ${intake}. Nothing was saved.` }); return true; }
    const action = ['edit', 'add', 'remove'].includes(body && body.action) ? body.action : '';
    if (!action) { sendJSON(res, 400, { error: 'Say what to do with the rate. Nothing was saved.' }); return true; }
    const rows = entry.rows.slice();
    const index = Number(body.index);
    const sameText = (a, b) => ['university', 'level', 'commission', 'notes'].every((k) => str(a && a[k], 600) === str(b && b[k], 600));
    if (action !== 'add') {
      if (!Number.isInteger(index) || index < 0 || index >= rows.length) { sendJSON(res, 404, { error: 'That rate is no longer in the table. Open the partner again. Nothing was saved.' }); return true; }
      if (!sameText(rows[index], body.was)) { sendJSON(res, 409, { error: 'That rate was changed by someone else after you opened it. Open the partner again to see it. Nothing was saved.' }); return true; }
    }
    let row = null;
    if (action !== 'remove') {
      row = cleanRow(body.row, universities());
      if (!row) { sendJSON(res, 400, { error: 'The rate is empty. Write at least the commission. Nothing was saved.' }); return true; }
      if (!row.commission) { sendJSON(res, 400, { error: 'Write the commission of this rate. Nothing was saved.' }); return true; }
      if (action === 'add' && rows.length >= LIMITS.rows) { sendJSON(res, 400, { error: `A commission structure holds at most ${LIMITS.rows} rows. Nothing was saved.` }); return true; }
    }
    const uniWord = (r) => r.university || (kind === 'direct' ? partner.name : 'All universities');
    const levelWord = (r) => r.level || 'All levels';
    const head = `${partner.name}, ${entry.intake}: `;
    let line;
    if (action === 'edit') {
      const was = rows[index];
      if (sameText(was, row)) { sendJSON(res, 200, { commissionStructures: now, unchanged: true }); return true; }
      const parts = [];
      if (was.university !== row.university) parts.push(`university ${uniWord(was)} to ${uniWord(row)}`);
      if (was.level !== row.level) parts.push(`level ${levelWord(was)} to ${levelWord(row)}`);
      if (was.commission !== row.commission) parts.push(`${was.commission} to ${row.commission}`);
      if (was.notes !== row.notes) parts.push(row.notes ? `notes "${row.notes.slice(0, 80)}"` : 'notes cleared');
      line = `${head}${uniWord(was)}, ${levelWord(was)} ${parts.join(', ')}`;
      rows[index] = row;
    } else if (action === 'add') {
      line = `${head}added ${uniWord(row)}, ${levelWord(row)} ${row.commission}`;
      rows.push(row);
    } else {
      const was = rows[index];
      line = `${head}removed ${uniWord(was)}, ${levelWord(was)} ${was.commission}`;
      rows.splice(index, 1);
    }
    const next = { ...entry, rows, savedAt: new Date().toISOString(), savedBy: str(req.user.label, 120) };
    const saved = store.setCommissionStructures(id, now.map((e) => (e === entry ? next : e)), req.user.label);
    if (saved.error) { sendJSON(res, 400, { error: saved.error }); return true; }
    record(req, line, kind);
    sendJSON(res, 200, { commissionStructures: cleanStructures(saved.university.commissionStructures) });
    return true;
  }

  // Each visa student's partner rate for the Incentive page: the student's University Partner (a B2B partner) or, for a direct student,
  // the Partner University itself; that partner's table of the student's intake; the rows of the student's university (and level).
  function suggestions() {
    const wb = getWorkbook();
    if (!wb) return {};
    const sync = syncFromWorkbook(wb);
    const partners = b2b.all().filter((p) => (p.commissionStructures || []).length);
    const directs = direct.all().filter((u) => (u.commissionStructures || []).length);
    if (!partners.length && !directs.length) return {};
    const unis = universities();
    const out = {};
    Object.entries(sync.byIntake || {}).forEach(([intake, groups]) => {
      const students = Array.isArray(groups) ? groups : []; // incentive-data.js: the intake's visa students, a flat list
      students.forEach((s) => {
        if (!s || !s.id) return;
        const agent = plainPartner(s.agent);
        let owner = agent ? partners.find((p) => samePartner(p.name, agent)) : null;
        let isDirect = false;
        if (!owner) { owner = directs.find((u) => (agent && UniNames.same(u.name, agent)) || (!agent && UniNames.same(u.name, s.university))); isDirect = Boolean(owner); }
        if (!owner) return;
        const entry = cleanStructures(owner.commissionStructures).find((e) => intakeKey(e.intake) === intakeKey(intake));
        const rates = ratesFor(entry, s, { direct: isDirect, universities: unis });
        if (rates.length) out[s.id] = { partner: owner.name, rates };
      });
    });
    return out;
  }

  return { handle, suggestions };
}

module.exports = { createCommissionStructure, cleanStructures, cleanRow, intakeKey, intakeChoices, ratesFor, studentLevel };
