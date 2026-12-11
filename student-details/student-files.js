// Each student's documents (version 1.6, task J; the owner, 4 Dec 2026, answer 34): the files kept on the student card, one per
// document type (card-fields.js DOCUMENT_TYPES), in the student's own folder outside the data file, so the daily data copies stay small.
//
//   DATA_DIR/student-files/<student id>/index.json   what is kept: for each type its saved name, size, kind, who uploaded it and when
//   DATA_DIR/student-files/<student id>/<type>-<random>.<ext>   the file itself
//
// Modelled on the partner agreement files (direct.js): the kinds a file may be, its first bytes checked against its kind (looksLike),
// every write atomic. A new upload of a type replaces the old file: the new file and the index are written first, and only then is the
// old file deleted (the owner: "Delete it straight away", 4 Dec 2026), so a failed write never loses the file that was there. Nothing
// here moves a stage, writes a date or makes a task: an upload is a file, not an event (CLAUDE.md, rules 2 and 3).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeFileAtomic } = require('../shared/server-utils');
const { FILE_TYPES, looksLike } = require('./direct');
const Fields = require('./card-fields');

// The server's own limit (the page makes a file 5 MB or smaller before it is sent; this is the safety net).
const MAX_BYTES = 5 * 1024 * 1024;
// The kinds a document may be: PDF, a picture (JPG, PNG) or Word (.doc, .docx).
const KINDS = ['.pdf', '.jpg', '.jpeg', '.png', '.doc', '.docx'];
// A student id as the card uses it ("row-..."): nothing that could reach another folder.
const ID_RE = /^[\w-]{1,64}$/;

function createStudentFiles({ dir }) {
  const root = path.join(dir, 'student-files');
  const folderOf = (rowId) => path.join(root, rowId);
  const indexFile = (rowId) => path.join(folderOf(rowId), 'index.json');

  // Up to three files of one type (the owner, 5 Dec 2026). The first is kept under the type's key, as before (so every file already
  // kept stays where it was); the 2nd and 3rd under "<key>#2" and "<key>#3".
  const MAX_FILES = Fields.MAX_DOCUMENT_FILES;
  const slotKey = (key, slot) => (slot > 1 ? `${key}#${slot}` : key);
  // Review 7: whether the file in a place is the one the person saw (`at`: its upload time, "none": the place was empty).
  const CHANGED_MEANWHILE = 'This document was changed by someone else while the card was open. Nothing was changed. Refresh the card to see it.';
  const seenThere = (e, at) => (at === null || at === undefined ? true : at === 'none' ? !e : Boolean(e) && e.uploadedAt === String(at));
  const slotOf = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= MAX_FILES ? n : 0; };
  // What is kept for this student: { <type key, or key#2 / key#3>: { key, slot, type, name, stored, ext, size, uploadedAt, uploadedBy } }.
  function index(rowId) {
    if (!ID_RE.test(String(rowId || ''))) return {};
    let raw;
    try { raw = JSON.parse(fs.readFileSync(indexFile(rowId), 'utf8')); } catch (e) { return {}; }
    const out = {};
    Object.entries((raw && raw.files) || {}).forEach(([k, e]) => {
      const m = /^([a-z0-9-]+)(?:#([23]))?$/.exec(k);
      const t = m && Fields.documentType(m[1]);
      if (!t || t.key !== m[1] || !e || typeof e.stored !== 'string' || !/^[a-z0-9-]+\.[a-z]{3,4}$/.test(e.stored)) return;
      const slot = m[2] ? Number(m[2]) : 1;
      out[k] = { key: t.key, slot, type: t.name, tab: t.tab, name: String(e.name || ''), stored: e.stored, ext: KINDS.includes(e.ext) ? e.ext : '', size: Number(e.size) || 0, uploadedAt: String(e.uploadedAt || ''), uploadedBy: String(e.uploadedBy || '') };
    });
    return out;
  }
  // The list a person may see: only the tabs given (never a stored name; the file is fetched by its type).
  function listFor(rowId, tabs) {
    return Object.values(index(rowId)).filter((e) => tabs.includes(e.tab)).map(({ stored, ...e }) => e);
  }

  // Saves (or replaces) one file of a type. `ext`: the kind the page says it is (".pdf"); `bytes`: the file; `slot`: which of the
  // type's three files (1 to 3) it is; none: the first (as before one file per type). The card names it: the next free one, or with all
  // three kept the one the person chose to replace.
  // { entry, replaced } or { error, status }.
  // `at` (review 7): the upload day of the file the person saw in that place ("none": the place was empty), so a file removed, moved or
  // added by someone else meanwhile is never replaced by mistake (409); not given (an older page): as before.
  function save(rowId, key, studentName, ext, bytes, by, slot = 0, at = null) {
    if (!ID_RE.test(String(rowId || ''))) return { error: 'No such student.', status: 404 };
    const t = Fields.documentType(key);
    if (!t || t.key !== key) return { error: 'Choose the document type from the list.', status: 400 };
    // A type joined into another (answer 80: Medium Of Instruction into "English Test Report / Medium Of Instruction") is only read now:
    // a new file goes under the one type, so each document has one place.
    if (t.olderOf) { const into = Fields.documentType(t.olderOf); return { error: `Upload it as "${into ? into.name : t.olderOf}".`, status: 400 }; }
    const kind = String(ext || '').toLowerCase();
    if (!KINDS.includes(kind)) return { error: 'Please upload a PDF, a picture (JPG or PNG) or a Word document (.doc, .docx).', status: 400 };
    if (!Buffer.isBuffer(bytes) || !bytes.length) return { error: 'The file is empty.', status: 400 };
    if (bytes.length > MAX_BYTES) return { error: 'That file is bigger than 5 MB. It is made smaller on your computer before it is sent: choose it again, or save it as a PDF and upload again.', status: 413 };
    if (!looksLike(kind, bytes)) return { error: `That file is not really a ${kind === '.jpeg' ? 'JPG' : kind.slice(1).toUpperCase()} file. Please upload the original document.`, status: 400 };
    const was = index(rowId);
    let n = slotOf(slot);
    if (slot && !n) return { error: 'Choose which of the three files this is.', status: 400 };
    if (!n) n = 1; // no file named: the first, replaced as before (the card always names one)
    // A 2nd file only next to a 1st, a 3rd only next to a 2nd: the files stay numbered 1, 2, 3 with no gap.
    if (n > 1 && !was[slotKey(key, n - 1)]) return { error: `Upload the ${t.name} as file ${n - 1} first.`, status: 400 };
    const ix = slotKey(key, n);
    const old = was[ix] || null;
    if (!seenThere(old, at)) return { error: CHANGED_MEANWHILE, status: 409 };
    const stored = `${t.key}-${crypto.randomBytes(6).toString('hex')}${kind === '.jpeg' ? '.jpg' : kind}`;
    const entry = { key, slot: n, type: t.name, tab: t.tab, name: Fields.documentName(t.name, studentName, kind === '.jpeg' ? '.jpg' : kind, n), stored, ext: kind === '.jpeg' ? '.jpg' : kind, size: bytes.length, uploadedAt: new Date().toISOString(), uploadedBy: String(by || '') };
    fs.mkdirSync(folderOf(rowId), { recursive: true });
    // The new file first, then the index that names it; the old file only once both are safely on disk.
    writeFileAtomic(path.join(folderOf(rowId), stored), bytes);
    const files = Object.fromEntries(Object.entries(was).map(([k, e]) => [k, e]));
    files[ix] = entry;
    try {
      writeFileAtomic(indexFile(rowId), JSON.stringify({ files }, null, 2));
    } catch (e) {
      try { fs.rmSync(path.join(folderOf(rowId), stored), { force: true }); } catch (e2) { /* never written */ }
      throw e;
    }
    if (old && old.stored !== stored) { try { fs.rmSync(path.join(folderOf(rowId), old.stored), { force: true }); } catch (e) { /* already gone */ } }
    const { stored: s1, ...shown } = entry;
    return { entry: shown, replaced: old ? { name: old.name, size: old.size, uploadedAt: old.uploadedAt, uploadedBy: old.uploadedBy } : null };
  }

  // One file of a type (`slot` 1 to 3, the first when not given): { path, name, type (its MIME type), entry } or null.
  function file(rowId, key, slot = 1) {
    const e = index(rowId)[slotKey(key, slotOf(slot) || 1)];
    if (!e) return null;
    const p = path.join(folderOf(rowId), e.stored);
    if (!fs.existsSync(p)) return null;
    return { path: p, name: e.name, type: FILE_TYPES[e.ext] || 'application/octet-stream', entry: e };
  }

  // Removes one file of a type (answer 83, the owner, 10 Dec 2026: a team put a student's MOI in her SOP and could not take it off).
  // The index is written without it first, then the file is deleted (as save does), so a failed write never leaves the index naming a
  // file that is gone. The files after it move down (file 2 becomes file 1, file 3 file 2): no gap, each renamed by its new number. An
  // older type joined into another (answer 80: a Medium Of Instruction) is removed the same way. Nothing else: no stage, no date.
  // { removed, moved } or { error, status }.
  function remove(rowId, key, slot, studentName, at = null) {
    if (!ID_RE.test(String(rowId || ''))) return { error: 'No such student.', status: 404 };
    const t = Fields.documentType(key);
    if (!t || t.key !== key) return { error: 'No such document type.', status: 404 };
    const n = slot === undefined || slot === null || slot === '' ? 1 : slotOf(slot);
    if (!n) return { error: 'Choose which of the three files to remove.', status: 400 };
    const was = index(rowId);
    const gone = was[slotKey(key, n)];
    if (!gone) return { error: at ? CHANGED_MEANWHILE : 'There is no such file to remove.', status: at ? 409 : 404 };
    if (!seenThere(gone, at)) return { error: CHANGED_MEANWHILE, status: 409 };
    const files = { ...was };
    delete files[slotKey(key, n)];
    const moved = [];
    for (let k = n + 1; k <= MAX_FILES; k += 1) {
      const e = was[slotKey(key, k)];
      if (!e) break;
      delete files[slotKey(key, k)];
      const name = Fields.documentName(t.name, studentName, e.ext, k - 1);
      files[slotKey(key, k - 1)] = { ...e, slot: k - 1, name };
      moved.push({ from: k, to: k - 1, name });
    }
    writeFileAtomic(indexFile(rowId), JSON.stringify({ files }, null, 2));
    try { fs.rmSync(path.join(folderOf(rowId), gone.stored), { force: true }); } catch (e) { /* already gone */ }
    const { stored, ...shown } = gone;
    return { removed: shown, moved };
  }

  // Answer 85 (the owner, 10 Dec 2026): the same file kept under another document of this student (the size first, then SHA-256), or
  // null. A type joined into this one (answer 80: an older Medium Of Instruction) counts as the same document, not another.
  // `tabs` (round 15): only the documents of these card tabs are compared (an agent's upload: never a Payment, CAS or Visa document it
  // does not see, so the answer never tells it one is kept); not given: every document, as for NIEC's teams.
  function sameAs(rowId, key, bytes, tabs = null) {
    if (!ID_RE.test(String(rowId || '')) || !Buffer.isBuffer(bytes)) return null;
    const own = new Set(Fields.documentKeysOf(key));
    const t = Fields.documentType(key);
    if (t && t.olderOf) Fields.documentKeysOf(t.olderOf).forEach((k) => own.add(k));
    let digest = null;
    for (const e of Object.values(index(rowId))) {
      if (own.has(e.key) || e.size !== bytes.length) continue;
      if (Array.isArray(tabs) && !tabs.includes(e.tab || (Fields.documentType(e.key) || {}).tab)) continue;
      let kept;
      try { kept = fs.readFileSync(path.join(folderOf(rowId), e.stored)); } catch (err) { continue; }
      digest = digest || crypto.createHash('sha256').update(bytes).digest('hex');
      if (crypto.createHash('sha256').update(kept).digest('hex') === digest) { const { stored, ...shown } = e; return shown; }
    }
    return null;
  }

  // Every student's list of documents as kept (index.json), for the daily backup (answer 81, 10 Dec 2026): { <student id>: { files } }.
  // Only the lists: the files themselves stay in their folders, as the partners' agreement files do.
  function lists() {
    const out = {};
    let ids = [];
    try { ids = fs.readdirSync(root); } catch (e) { return out; }
    ids.filter((id) => ID_RE.test(id)).forEach((id) => {
      try {
        const raw = JSON.parse(fs.readFileSync(indexFile(id), 'utf8'));
        if (raw && raw.files && typeof raw.files === 'object' && Object.keys(raw.files).length) out[id] = raw.files;
      } catch (e) { /* no list, or a damaged one: nothing to keep */ }
    });
    return out;
  }
  // Puts back the lists of a backup (answer 81) without ever losing a file kept now: an entry comes back only where the student's list
  // has nothing in that place today and its file is still in the folder (a newer upload replaced and deleted the old file, so its old
  // entry would name nothing). Returns how many entries came back.
  function restoreLists(saved) {
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return 0;
    let back = 0;
    Object.keys(saved).filter((id) => ID_RE.test(id)).forEach((id) => {
      const from = saved[id];
      if (!from || typeof from !== 'object') return;
      let raw = {};
      try { raw = JSON.parse(fs.readFileSync(indexFile(id), 'utf8')) || {}; } catch (e) { raw = {}; }
      const files = raw.files && typeof raw.files === 'object' ? { ...raw.files } : {};
      // Review 7: a file already listed today (under another place: the files move down when one is removed) is never listed twice, and
      // an entry comes back in the first free place of its type, so the files stay numbered 1, 2, 3 with no gap.
      const listed = new Set(Object.values(files).map((e) => e && e.stored));
      let added = 0;
      Object.entries(from).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).forEach(([k, e]) => {
        const m = /^([a-z0-9-]+)(?:#([23]))?$/.exec(k);
        if (!m || !e || typeof e.stored !== 'string' || !/^[a-z0-9-]+\.[a-z]{3,4}$/.test(e.stored) || listed.has(e.stored)) return;
        if (!fs.existsSync(path.join(folderOf(id), e.stored))) return;
        let n = 1;
        while (n <= MAX_FILES && files[slotKey(m[1], n)]) n += 1;
        if (n > MAX_FILES) return;
        files[slotKey(m[1], n)] = { ...e, slot: n };
        listed.add(e.stored); added += 1;
      });
      if (!added) return;
      writeFileAtomic(indexFile(id), JSON.stringify({ ...raw, files }, null, 2));
      back += added;
    });
    return back;
  }

  return { index, listFor, save, file, remove, sameAs, root, lists, restoreLists };
}

module.exports = { createStudentFiles, MAX_BYTES, KINDS };
