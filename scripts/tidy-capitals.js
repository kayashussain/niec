// Answer 86 (the owner, 11 Dec 2026): the names and places already saved, tidied once into proper capitals, with the same rules every
// save now uses (shared/text-case.js, student-details/caps.js).
//
//   node scripts/tidy-capitals.js <data folder>           lists every change it would make; writes nothing
//   node scripts/tidy-capitals.js <data folder> --write   makes a dated copy of each file it changes first, writes the files, and writes
//                                                         the change list beside them (capitals-changes-<date and time>.csv)
//
// <data folder> is the folder that holds data.json and cards.json (on the live server, the student-details data folder). What changes:
// on All Students the first and last names, the university, the course, the Receiving Partner and the University Partner; on the cards
// the profile's places and titles (Where in the UK, the address, the subject). A known university, course or partner name takes its
// list's exact spelling. "Where exactly" and the platform are left as saved (the Dashboard and the spend lines find students by them). Notes, remarks, feedback, task words and history are NOT changed (the owner
// chose to leave old notes as written), nor emails, phones, passport numbers, student IDs, dates or money.
//
// Stop the portal first (or run it in a quiet moment): the portal keeps the students in memory and would write its own copy back at the
// next save. The revision of data.json is moved on by one, so an open page fetches the tidy students instead of merging old ones.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const caps = require('../student-details/caps');
const { writeFileAtomic } = require('../shared/server-utils');

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
const csvCell = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

// A file written whole or not at all (as the portal writes its own).
const writeWhole = (file, text) => writeFileAtomic(file, text);

function plan(dir) {
  const dataFile = path.join(dir, 'data.json');
  const cardsFile = path.join(dir, 'cards.json');
  if (!fs.existsSync(dataFile)) throw new Error(`No data.json in ${dir}`);
  const wb = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  const lists = caps.knownLists(dir, wb);
  const students = caps.tidyWorkbook(wb, lists);
  const names = new Map();
  (wb.sheets || []).forEach((sh) => (sh.rows || []).forEach((r) => { if (r && r._id) names.set(r._id, [r['FIRST NAME'], r['LAST NAME']].filter(Boolean).join(' ')); }));
  let cardsRaw = null; let cards = { cards: null, changes: [] };
  if (fs.existsSync(cardsFile)) {
    cardsRaw = JSON.parse(fs.readFileSync(cardsFile, 'utf8'));
    cards = caps.tidyCards(cardsRaw, lists, names);
  }
  return { dataFile, cardsFile, wb, students, cardsRaw, cards, changes: [...students.changes, ...cards.changes] };
}

function run(dir, { write = false, now = new Date(), log = console.log } = {}) {
  const p = plan(dir);
  const when = stamp(now);
  const lines = ['file,intake,student id,student,field,from,to', ...p.changes.map((c) => [c.where, c.intake, c.id, c.student, c.field, c.from, c.to].map(csvCell).join(','))];
  p.changes.forEach((c) => log(`${c.where}  ${c.student || c.id}  ${c.field}: "${c.from}" -> "${c.to}"`));
  const studentsN = p.students.changes.length; const cardsN = p.cards.changes.length;
  log(`\n${p.changes.length} change${p.changes.length === 1 ? '' : 's'}: ${studentsN} on All Students (data.json), ${cardsN} on the cards (cards.json).`);
  if (!write) { log('Nothing was written (a dry run). Add --write to make these changes.'); return { written: false, changes: p.changes }; }
  if (!p.changes.length) { log('Nothing to write.'); return { written: false, changes: [] }; }
  const copies = [];
  // The dated copies first; if one cannot be made, nothing is written.
  if (studentsN) { const c = path.join(dir, `data.before-capitals-${when}.json.gz`); fs.writeFileSync(c, zlib.gzipSync(fs.readFileSync(p.dataFile))); copies.push(c); }
  if (cardsN) { const c = path.join(dir, `cards.before-capitals-${when}.json.gz`); fs.writeFileSync(c, zlib.gzipSync(fs.readFileSync(p.cardsFile))); copies.push(c); }
  const list = path.join(dir, `capitals-changes-${when}.csv`);
  fs.writeFileSync(list, lines.join('\n') + '\n');
  if (studentsN) writeWhole(p.dataFile, JSON.stringify({ ...p.students.workbook, revision: (Number(p.wb.revision) || 0) + 1 }));
  if (cardsN) writeWhole(p.cardsFile, JSON.stringify(p.cards.cards));
  log(`Written. Copies made first: ${copies.join(', ')}. The change list: ${list}`);
  return { written: true, changes: p.changes, copies, list };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith('--'));
  if (!dir) { console.error('Usage: node scripts/tidy-capitals.js <data folder> [--write]'); process.exit(2); }
  try { run(path.resolve(dir), { write: args.includes('--write') }); } catch (e) { console.error(e.message); process.exit(1); }
}

module.exports = { run, plan };
