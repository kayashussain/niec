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

  // What is kept for this student: { <type key>: { key, type, name, stored, ext, size, uploadedAt, uploadedBy } }.
  function index(rowId) {
    if (!ID_RE.test(String(rowId || ''))) return {};
    let raw;
    try { raw = JSON.parse(fs.readFileSync(indexFile(rowId), 'utf8')); } catch (e) { return {}; }
    const out = {};
    Object.entries((raw && raw.files) || {}).forEach(([key, e]) => {
      const t = Fields.documentType(key);
      if (!t || !e || typeof e.stored !== 'string' || !/^[a-z0-9-]+\.[a-z]{3,4}$/.test(e.stored)) return;
      out[key] = { key, type: t.name, tab: t.tab, name: String(e.name || ''), stored: e.stored, ext: KINDS.includes(e.ext) ? e.ext : '', size: Number(e.size) || 0, uploadedAt: String(e.uploadedAt || ''), uploadedBy: String(e.uploadedBy || '') };
    });
    return out;
  }
  // The list a person may see: only the tabs given (never a stored name; the file is fetched by its type).
  function listFor(rowId, tabs) {
    return Object.values(index(rowId)).filter((e) => tabs.includes(e.tab)).map(({ stored, ...e }) => e);
  }

  // Saves (or replaces) the file of one type. `ext`: the kind the page says it is (".pdf"); `bytes`: the file.
  // { entry, replaced } or { error, status }.
  function save(rowId, key, studentName, ext, bytes, by) {
    if (!ID_RE.test(String(rowId || ''))) return { error: 'No such student.', status: 404 };
    const t = Fields.documentType(key);
    if (!t || t.key !== key) return { error: 'Choose the document type from the list.', status: 400 };
    const kind = String(ext || '').toLowerCase();
    if (!KINDS.includes(kind)) return { error: 'Please upload a PDF, a picture (JPG or PNG) or a Word document (.doc, .docx).', status: 400 };
    if (!Buffer.isBuffer(bytes) || !bytes.length) return { error: 'The file is empty.', status: 400 };
    if (bytes.length > MAX_BYTES) return { error: 'That file is bigger than 5 MB. It is made smaller on your computer before it is sent: choose it again, or save it as a PDF and upload again.', status: 413 };
    if (!looksLike(kind, bytes)) return { error: `That file is not really a ${kind === '.jpeg' ? 'JPG' : kind.slice(1).toUpperCase()} file. Please upload the original document.`, status: 400 };
    const was = index(rowId);
    const old = was[key] || null;
    const stored = `${t.key}-${crypto.randomBytes(6).toString('hex')}${kind === '.jpeg' ? '.jpg' : kind}`;
    const entry = { key, type: t.name, tab: t.tab, name: Fields.documentName(t.name, studentName, kind === '.jpeg' ? '.jpg' : kind), stored, ext: kind === '.jpeg' ? '.jpg' : kind, size: bytes.length, uploadedAt: new Date().toISOString(), uploadedBy: String(by || '') };
    fs.mkdirSync(folderOf(rowId), { recursive: true });
    // The new file first, then the index that names it; the old file only once both are safely on disk.
    writeFileAtomic(path.join(folderOf(rowId), stored), bytes);
    const files = Object.fromEntries(Object.entries(was).map(([k, e]) => [k, e]));
    files[key] = entry;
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

  // The file of one type: { path, name, type (its MIME type), entry } or null.
  function file(rowId, key) {
    const e = index(rowId)[key];
    if (!e) return null;
    const p = path.join(folderOf(rowId), e.stored);
    if (!fs.existsSync(p)) return null;
    return { path: p, name: e.name, type: FILE_TYPES[e.ext] || 'application/octet-stream', entry: e };
  }

  return { index, listFor, save, file, root };
}

module.exports = { createStudentFiles, MAX_BYTES, KINDS };
