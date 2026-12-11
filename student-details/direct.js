// The Partner Universities list: the universities NIEC has a direct agreement with, each with its campuses,
// commission slabs and the other details a consultancy needs (agreement, contacts, payment terms, conditions).
// Admin changes it; the Manager, the Application and Mock Teams and the branches look at it, with what partner-access.js allows. Kept in direct-universities.json in the
// data folder, written whole and atomically. Nothing here is shared with the Advisor connector or Universities.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeFileAtomic } = require('../shared/server-utils');
const TextCase = require('../shared/text-case'); // answer 86
const { createSecretBox, isSealed } = require('./secret-box');

const fileName = (v) => String(v || '').replace(/[\\/\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/^\.+/, '').trim().slice(0, 120);

const LIMITS = { name: 120, short: 300, text: 12000, campuses: 40, slabs: 60, contacts: 20, items: 300 };
const STATUSES = ['Active', 'Pending', 'On hold', 'Ended'];
const TYPES = ['Direct', 'Through a B2B partner'];
// Agreement files: a few kinds of document, kept outside the code folder next to the list (see createDirect).
const FILE_TYPES = {
  '.pdf': 'application/pdf', '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
};
// What a file must start with to be what its name says (a renamed program or script is refused).
const MAGIC = {
  '.pdf': [Buffer.from('%PDF-')],
  '.doc': [Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])],
  '.docx': [Buffer.from([0x50, 0x4b, 0x03, 0x04])],
  '.png': [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  '.jpg': [Buffer.from([0xff, 0xd8, 0xff])],
  '.jpeg': [Buffer.from([0xff, 0xd8, 0xff])],
};
const looksLike = (ext, bytes) => (MAGIC[ext] || []).some((m) => bytes.length >= m.length && bytes.subarray(0, m.length).equals(m));
const MAX_FILE_BYTES = 10 * 1024 * 1024;
// Answer 74 (the owner, 10 Dec 2026): a partner keeps up to 60 files, its agreements and commission PDFs together (20 before).
const MAX_FILES = 60;

const str = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').slice(0, max) : '');
const newId = () => crypto.randomBytes(6).toString('hex');
// Where applications to the university are sent: a web portal (only a real http or https address is kept, so a link can
// never run a script; "apply.uni.ac.uk" gets https:// in front) and an email address. Anything else is not kept.
function cleanPortal(v) {
  let s = str(v, 600).trim();
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s) && /^[\w-]+(\.[\w-]+)+(:\d+)?([/?#].*)?$/.test(s)) s = 'https://' + s;
  try { const u = new URL(s); return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : ''; } catch (e) { return ''; }
}
// The one "Application" box: an email goes to applyEmail, anything else is tried as a portal link. Without the box
// (a stored record, a backup) the two stored fields are read as they are. The login is kept only with a portal.
// Version 1.2 (the owner, 30 Nov 2026): an email route has To (one or more addresses, in the Application box) and CC (one or more,
// applyCc); a portal route has its username and password. CC is kept only with an email route, the login only with a portal.
function applyRoute(input) {
  let applyPortal; let applyEmail;
  if (typeof input.apply === 'string') {
    const v = input.apply.trim();
    applyEmail = cleanApplyEmail(v);
    applyPortal = applyEmail ? '' : cleanPortal(v);
  } else {
    applyPortal = cleanPortal(input.applyPortal);
    applyEmail = applyPortal ? '' : cleanApplyEmail(input.applyEmail);
  }
  return {
    applyPortal,
    applyEmail,
    applyCc: applyEmail ? cleanApplyEmail(input.applyCc) : '',
    applyUser: applyPortal ? str(input.applyUser, 200).trim() : '',
    // A password kept sealed (secret-box.js) that could not be opened is kept exactly as it is, never cut short.
    applyPassword: applyPortal ? (isSealed(input.applyPassword) ? input.applyPassword : str(input.applyPassword, 200).replace(/\n/g, '').trim()) : '',
  };
}
// One or more email addresses, written with commas, semicolons, spaces or new lines between them: kept as "a@x.com, b@y.com" (each
// address once, at most 10). Anything that is not an email address makes the whole box not an email (it may be a portal link).
const ONE_EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
function cleanApplyEmail(v) {
  const parts = str(v, 1200).split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length || parts.length > 10 || !parts.every((x) => x.length <= 254 && ONE_EMAIL.test(x))) return '';
  return [...new Set(parts.map((x) => x.toLowerCase()))].map((low) => parts.find((x) => x.toLowerCase() === low)).join(', ');
}

// What is kept for a university, whatever was sent: only the known fields, as text, within limits.
// Only what a consultancy needs day to day: campuses, commission slabs and payment terms, when the agreement ends,
// who to contact, and a notes box for anything else.
// Answer 86 (11 Dec 2026): the partner's name, its towns and its contacts' names in proper capitals when a person saves them (a name
// typed in mixed case on purpose, "SI-UK" or "ApplyBoard", is kept). Only what differs from the saved partner is changed, so opening and
// saving a partner never rewrites what was there before.
function properNames(cleaned, old = {}) {
  const out = { ...cleaned };
  if (out.name && out.name !== old.name) out.name = TextCase.proper(out.name, 'title');
  if (typeof out.city === 'string' && out.city && out.city !== old.city) out.city = TextCase.proper(out.city, 'place');
  const oldContacts = new Set((old.contacts || []).map((c) => c && c.name));
  if (Array.isArray(out.contacts)) out.contacts = out.contacts.map((c) => (c && c.name && !oldContacts.has(c.name) ? { ...c, name: TextCase.proper(c.name, 'person') } : c));
  const oldCampuses = new Set((old.campuses || []).map((c) => c && `${c.name}|${c.city}`));
  if (Array.isArray(out.campuses)) out.campuses = out.campuses.map((c) => (c && !oldCampuses.has(`${c.name}|${c.city}`) ? { ...c, name: TextCase.proper(c.name || '', 'title'), city: TextCase.proper(c.city || '', 'place') } : c));
  return out;
}

function clean(input, old = {}) {
  const campuses = (Array.isArray(input.campuses) ? input.campuses : []).slice(0, LIMITS.campuses).map((c) => ({
    name: str(c && c.name, LIMITS.short).trim(),
    city: str(c && c.city, LIMITS.short).trim(),
  })).filter((c) => c.name || c.city);
  // The slabs: one row per band, e.g. level "UG", students "1 to 5", commission "15% of the first year fee".
  // Answer 74: the typed slabs are no longer asked in the Edit window; a save without them keeps the ones stored (read in the commission
  // structure part as "Earlier commission (typed)"). Sent on purpose, they are read as before.
  const slabs = (Array.isArray(input.slabs) ? input.slabs : Array.isArray(old.slabs) ? old.slabs : []).slice(0, LIMITS.slabs).map((s) => ({
    level: str(s && s.level, LIMITS.short).trim(),
    students: str(s && s.students, LIMITS.short).trim(),
    commission: str(s && s.commission, LIMITS.short).trim(),
  })).filter((s) => s.level || s.students || s.commission);
  const contacts = (Array.isArray(input.contacts) ? input.contacts : []).slice(0, LIMITS.contacts).map((c) => ({
    name: str(c && c.name, LIMITS.short).trim(),
    email: str(c && c.email, LIMITS.short).trim(),
    phone: str(c && c.phone, LIMITS.short).trim(),
  })).filter((c) => c.name || c.email || c.phone);
  const status = STATUSES.includes(input.status) ? input.status : (STATUSES.includes(old.status) ? old.status : 'Active');
  return {
    id: old.id,
    name: str(input.name, LIMITS.name).trim() || old.name || '',
    status,
    // How you hold the partnership: its own agreement with the university, or through a B2B partner (named in `via`).
    type: TYPES.includes(input.type) ? input.type : (TYPES.includes(old.type) ? old.type : 'Direct'),
    via: str(input.via, LIMITS.name).trim(),
    agreementStart: str(input.agreementStart, 40).trim(),
    campuses,
    slabs,
    paymentTerms: str(input.paymentTerms, LIMITS.text),
    agreementEnd: str(input.agreementEnd, 40).trim(),
    contacts,
    // How the team sends an application to this university: one box, a portal link OR an email (`apply`), kept as
    // applyPortal or applyEmail. A portal can have the login the team uses on it. All optional; older records have none.
    ...applyRoute(input),
    notes: str(input.notes, LIMITS.text),
    // Answer 72 (10 Dec 2026): a short About of the partner, written by Admin or the Manager in the Edit window (optional; when empty the
    // page shows the one kept in the code for a known partner, partner-brands.js). Only stored when written.
    ...aboutOf(input),
    ...endedNote(input, old, status),
  };
}
const ABOUT_MAX = 600;
function aboutOf(input) {
  const about = str(input && input.about, ABOUT_MAX).replace(/\s+/g, ' ').trim();
  return about ? { about } : {};
}

// Version 1.6 (the owner, answer 32): a partner NIEC stopped working with is kept, set to Ended, with a note of the day and who
// ("Stop working with"). The note is kept only while the partner is Ended, so a partner that never ended keeps the shape it had;
// "Start again" sets it back to Active and the note goes. Only the stored note of a partner that was already Ended is kept; the day and
// who are never taken from what a page sends (fix round 1): update() and setStatus() write them, the real day and the person signed in.
function endedNote(input, old, status) {
  if (status !== 'Ended' || !old || old.status !== 'Ended') return {};
  const at = str(old.endedAt, 40).trim();
  const by = str(old.endedBy, 120).trim();
  return { ...(at ? { endedAt: at } : {}), ...(by ? { endedBy: by } : {}) };
}

// The list starts with NIEC's direct universities (names and campuses only; Admin fills in the commission). They are
// added once, when the list is first created: a university Admin later removes is not added back.
const STARTERS = [
  { name: 'Ulster University (QA)', campuses: [{ name: 'London', city: 'London' }, { name: 'Birmingham', city: 'Birmingham' }, { name: 'Manchester', city: 'Manchester' }], notes: 'Delivered with QA.' },
  { name: 'Northumbria University London (QA)', campuses: [{ name: 'London Campus', city: 'London' }], notes: 'Delivered with QA.' },
  { name: 'University of West London', campuses: [{ name: 'Ealing', city: 'London' }, { name: 'Brentford', city: 'London' }, { name: 'Reading', city: 'Reading' }] },
  {
    name: 'Bangor University', campuses: [{ name: 'Main Campus', city: 'Bangor, Wales' }],
    // The regional team named on Bangor's flyer (also in its university page).
    contacts: [
      { name: 'Braj Jha (Regional Manager)', email: 'b.jha@bangor.ac.uk', phone: '+44 7833769210' },
      { name: 'Rajinder Kaur (Senior Regional Officer)', email: 'r.kaur@bangor.ac.uk', phone: '+91 98770 80865' },
      { name: 'Swathy Nair (Regional Officer)', email: 's.nair@bangor.ac.uk', phone: '+91 98714 92221' },
    ],
  },
  { name: 'Middlesex University', campuses: [{ name: 'London Campus', city: 'London' }] },
];

// Answer 72 (10 Dec 2026): a file uploaded as an agreement says so (`kind: 'agreement'`, with the day it is valid from when one was
// picked), because the B2B commission PDFs are kept in the same list; a file saved before then has no kind.
const FILE_KINDS = ['agreement', 'commission'];
// What Activity calls an uploaded file (deep review 5, 10 Dec 2026: a commission structure's PDF was written as "Uploaded the agreement").
const fileWords = (entry) => (entry && entry.kind === 'commission' ? 'the commission structure PDF' : entry && entry.kind === 'agreement' ? 'the agreement' : 'the file');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// A day that is on the calendar (deep review 5: "2027-13-45" was kept and shown as "45 undefined 2027").
const realDay = (v) => { if (!DAY.test(String(v || ''))) return false; const d = new Date(`${v}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v; };
const agreementsOf = (u) => (Array.isArray(u.agreements) ? u.agreements : []).filter((a) => a && /^[a-f0-9]{12}$/.test(a.id)).map((a) => ({
  id: a.id, name: fileName(a.name), size: Number(a.size) || 0, uploadedAt: a.uploadedAt || '', uploadedBy: a.uploadedBy || '', ext: Object.prototype.hasOwnProperty.call(FILE_TYPES, a.ext) ? a.ext : '',
  ...(FILE_KINDS.includes(a.kind) ? { kind: a.kind } : {}), ...(realDay(a.validFrom) ? { validFrom: a.validFrom } : {}),
}));
// The commission structure of each intake (answer 72, 10 Dec 2026; commission-structure.js): kept on the record, never sent to a team
// (partner-access.js), and only when there is one, so an older record reads exactly as before.
const structuresOf = (u) => { const list = require('./commission-structure').cleanStructures(u && u.commissionStructures); return list.length ? { commissionStructures: list } : {}; };
// An agent's Commission share (answer 76.5, 10 Dec 2026): the percent of NIEC's commission the agent gets (80 = 80% to the agent, 20% to
// the head office), set by Admin only on the agent's card. Kept only when set, so an older record reads exactly as before.
const shareOk = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 100 && Math.round(v * 100) === v * 100;
// An agent's account manager at NIEC (answers 80.2 and 84, 10 Dec 2026): the person NIEC names for the agent (name, phone, email, WhatsApp, each
// optional), set by Admin or the Manager on the agent's card and shown on the agent's Today. Kept only when set.
const contactStr = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max) : '');
function cleanContact(c) {
  if (!c || typeof c !== 'object') return null;
  const out = { name: contactStr(c.name, 80), phone: contactStr(c.phone, 40), email: contactStr(c.email, 160).toLowerCase(), whatsapp: contactStr(c.whatsapp, 40) };
  if (!out.name && !out.phone && !out.email && !out.whatsapp) return null;
  return { ...out, at: contactStr(c.at, 40), by: contactStr(c.by, 120) };
}
const contactOf = (u) => { const c = u && cleanContact(u.niecContact); return c ? { niecContact: c } : {}; };
// Answer 81 (10 Dec 2026): an agent's payments record (agentPayments: { earned, paid, requests }), checked by agent-sic.js and kept on
// the card as given. Kept only when set, so an older record reads exactly as before; an edit of the card's details keeps it.
const EXTRA_KEYS = ['agentPayments'];
// Answer 82 (10 Dec 2026): the student sign-up link of answer 81 is removed. An old signupLink stored on an agent is neither read nor
// sent anywhere; an edit of the card's details keeps it as stored (no migration).
const keptOf = (u) => (u && u.signupLink && typeof u.signupLink === 'object' && !Array.isArray(u.signupLink) ? { signupLink: u.signupLink } : {});
const extrasOf = (u) => Object.fromEntries(EXTRA_KEYS.filter((k) => u && u[k] && typeof u[k] === 'object' && !Array.isArray(u[k])).map((k) => [k, u[k]]));
const shareOf = (u) => (u && shareOk(u.commissionShare) ? { commissionShare: u.commissionShare, ...(typeof u.commissionShareAt === 'string' ? { commissionShareAt: u.commissionShareAt.slice(0, 40) } : {}), ...(typeof u.commissionShareBy === 'string' ? { commissionShareBy: u.commissionShareBy.slice(0, 120) } : {}) } : {});
const full = (u) => ({ ...clean(u, u), agreements: agreementsOf(u), ...structuresOf(u), id: u.id, updatedAt: u.updatedAt, updatedBy: u.updatedBy || '' });
const summary = (u) => ({
  id: u.id, name: u.name, status: u.status, type: u.type, via: u.via,
  campuses: u.campuses.map((c) => [...new Set([c.name, c.city].filter(Boolean))].join(', ')),
  slabCount: u.slabs.length,
  slabs: u.slabs.map((x) => [x.level, x.students, x.commission].filter(Boolean).join(' ')),
  agreementEnd: u.agreementEnd, agreementCount: u.agreements.length, updatedAt: u.updatedAt,
  // The first contact person is shown in the list; the rest are on the university's page.
  contact: u.contacts[0] || { name: '', email: '', phone: '' }, contactCount: u.contacts.length,
  applyPortal: u.applyPortal || '', applyEmail: u.applyEmail || '', applyCc: u.applyCc || '', applyLogin: Boolean(u.applyUser || u.applyPassword),
  // The portal login is in the list for Admin, to copy without opening the university; partner-access.js removes it for everyone else.
  applyUser: u.applyUser || '', applyPassword: u.applyPassword || '', agreementStart: u.agreementStart || '',
  ...(u.endedAt ? { endedAt: u.endedAt, endedBy: u.endedBy || '' } : {}),
});


// Read only list and pages of a given set of partner universities (a backup), shaped like the live ones.
const viewDirect = (universities) => ({
  list: () => universities.map(full).map(summary).sort((a, b) => a.name.localeCompare(b.name)),
  get: (id) => { const u = universities.find((x) => x.id === id); return u ? full(u) : null; },
});

// The same store also keeps the B2B partners (b2b.js): another file, another folder for its agreement files, and its
// own list of details (`clean` and `summary`). Everything else (agreement files, the damaged file set aside) is shared.
function createDirect(dir, {
  now = () => new Date(), starters = STARTERS, file: storeFile = 'direct-universities.json', filesFolder = 'direct-files',
  clean: cleanOne = clean, summary: summaryOf = summary, what = 'university',
  // Answer 74: every file of a Partner University is a PDF (agreements and commission structures); B2B partners pass false.
  pdfOnly = true,
  // A check of a new name ('' when it is fine): agents refuse the words Student Recruit 360 itself uses (shared/agent-names.js).
  nameProblem = () => '',
  // The key two names are the same by ('' when a name has none). Agents pass the key their students are matched by (agent-portal.js),
  // so a card is never named so like another that its logins would see that agent's students (the review of 10 Dec 2026, second round).
  nameKey = () => '',
} = {}) {
  const sameName = (a, b) => { if (a.toLowerCase() === b.toLowerCase()) return true; const k = nameKey(a); return Boolean(k) && nameKey(b) === k; };
  const file = path.join(dir, storeFile);
  const full = (u) => ({ ...cleanOne(u, u), agreements: agreementsOf(u), ...structuresOf(u), ...shareOf(u), ...contactOf(u), ...extrasOf(u), id: u.id, updatedAt: u.updatedAt, updatedBy: u.updatedBy || '' });
  // The list (speed, 10 Dec 2026): a summary never shows the commission tables, so they are not worked out for it.
  const forList = (u) => ({ ...cleanOne(u, u), agreements: agreementsOf(u), ...shareOf(u), ...contactOf(u), id: u.id, updatedAt: u.updatedAt, updatedBy: u.updatedBy || '' });
  let cache = null; // { mtimeMs, size, data }
  // The portal password is sealed in the file (the owner, 28 Nov 2026) and open in memory, so every page and the Thursday refresh read
  // it as before. One that cannot be opened (the key file is missing) stays sealed: it is never emptied.
  const box = createSecretBox(dir);
  const opened = (u) => { if (!u || !isSealed(u.applyPassword)) return u; const plain = box.open(u.applyPassword); return plain === null ? u : { ...u, applyPassword: plain }; };
  const sealed = (u) => {
    if (!u || !u.applyPassword || isSealed(u.applyPassword)) return u;
    try { return { ...u, applyPassword: box.seal(u.applyPassword) }; } catch (e) { console.error('[partner logins] not sealed:', e.message); return u; }
  };

  function start() {
    const universities = starters.map((u) => ({ ...cleanOne(u), id: newId(), updatedAt: now().toISOString(), updatedBy: '' }));
    const data = { universities };
    if (universities.length) write(data);
    return data;
  }

  function load() {
    let stat;
    try { stat = fs.statSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; return start(); } // first time: the starting list (a disk error never replaces a real list)
    if (cache && cache.mtimeMs === stat.mtimeMs && cache.size === stat.size) return cache.data;
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(data.universities)) {
        // A file from before the passwords were sealed is written once more, sealed (nothing else in it changes).
        const plain = data.universities.some((u) => u && u.applyPassword && !isSealed(u.applyPassword));
        data.universities = data.universities.map(opened);
        cache = { mtimeMs: stat.mtimeMs, size: stat.size, data };
        if (plain) { try { write(data); } catch (e) { console.error('[partner logins] not sealed yet:', e.message); } }
        return data;
      }
    } catch (e) {
      if (e && e.code) { if (cache) return cache.data; throw e; } // a lock or a busy disk is not a damaged file: it is never moved or copied aside
    }
    // A damaged file is kept next to the data (never overwritten), then the list starts again.
    try { fs.renameSync(file, path.join(dir, `${storeFile.replace(/\.json$/, '')}.damaged-${now().toISOString().replace(/[:.]/g, '-')}.json`)); } catch (e) { /* ignore */ }
    return { universities: [] };
  }
  function write(data) {
    fs.mkdirSync(dir, { recursive: true });
    writeFileAtomic(file, JSON.stringify({ ...data, universities: (data.universities || []).map(sealed) }, null, 2));
    const stat = fs.statSync(file);
    cache = { mtimeMs: stat.mtimeMs, size: stat.size, data };
  }

  const filesDir = (id) => path.join(dir, filesFolder, id);

  return {
    list() { return load().universities.map(forList).map(summaryOf).sort((a, b) => a.name.localeCompare(b.name)); },
    all() { return load().universities.map(full); },
    get(id) { const u = load().universities.find((x) => x.id === id); return u ? full(u) : null; },
    create(name, by) {
      const data = load();
      const cleaned = properNames(cleanOne({ name }));
      if (!cleaned.name) return { error: `Please enter the ${what} name.` };
      { const problem = nameProblem(cleaned.name); if (problem) return { error: problem }; }
      if (data.universities.some((u) => sameName(u.name, cleaned.name))) return { error: `That ${what} is already in the list.` };
      if (data.universities.length >= LIMITS.items) return { error: 'The list is full.' };
      const uni = { ...cleaned, id: newId(), updatedAt: now().toISOString(), updatedBy: by };
      write({ ...data, universities: [...data.universities, uni] });
      return { university: full(uni) };
    },
    update(id, input, by) {
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      if (i === -1) return { error: `No such ${what}.` };
      const cleaned = properNames(cleanOne(input, data.universities[i]), data.universities[i]);
      if (cleaned.name !== data.universities[i].name) { const problem = nameProblem(cleaned.name); if (problem) return { error: problem }; }
      // The key is asked of a new name only: two cards already that alike (from before) can still be edited.
      { const renamed = cleaned.name !== data.universities[i].name; const twin = data.universities.find((u, k) => k !== i && (renamed ? sameName(u.name, cleaned.name) : u.name.toLowerCase() === cleaned.name.toLowerCase())); if (twin) return { error: twin.name.toLowerCase() === cleaned.name.toLowerCase() ? `Another ${what} already has that name.` : `That name reads as ${twin.name}, already in the list. Choose a name that is clearly different.` }; }
      // Set to Ended here (the Status box of B2B Partners and Agents): the day and who are noted, as Stop working with does, when it
      // becomes Ended (an old Ended record with no note is not given one now, with a day that would not be true).
      if (cleaned.status === 'Ended' && data.universities[i].status !== 'Ended') Object.assign(cleaned, { endedAt: now().toISOString(), endedBy: str(by, 120) });
      const universities = [...data.universities];
      universities[i] = { ...cleaned, agreements: agreementsOf(data.universities[i]), ...structuresOf(data.universities[i]), ...shareOf(data.universities[i]), ...contactOf(data.universities[i]), ...extrasOf(data.universities[i]), ...keptOf(data.universities[i]), id, updatedAt: now().toISOString(), updatedBy: by };
      write({ ...data, universities });
      return { university: full(universities[i]) };
    },
    // Version 1.6 (the owner, answer 32): "Stop working with" and "Start again". Only the status changes (Ended, or back to Active),
    // with a note of the day and who while it is Ended; everything else the partner holds (contacts, commission, files, notes) stays.
    setStatus(id, ended, by) {
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      if (i === -1) return { error: `No such ${what}.` };
      const old = data.universities[i];
      const { endedAt, endedBy, ...rest } = old;
      const next = ended
        ? { ...old, status: 'Ended', endedAt: old.status === 'Ended' && endedAt ? endedAt : now().toISOString(), endedBy: old.status === 'Ended' && endedBy ? endedBy : str(by, 120) }
        : { ...rest, status: 'Active' };
      const universities = [...data.universities];
      universities[i] = { ...next, updatedAt: now().toISOString(), updatedBy: by };
      write({ ...data, universities });
      return { university: full(universities[i]) };
    },
    // Delete is for a partner added by mistake (the server first checks that no student, Apply through place or commission refers
    // to it). One that holds agreement or commission files is never deleted here, so its files folder is never removed with it.
    remove(id) {
      const data = load();
      const uni = data.universities.find((u) => u.id === id);
      if (!uni) return { error: `No such ${what}.` };
      if (agreementsOf(uni).length) return { error: `${uni.name} has files kept with it. Use Stop working with instead: nothing is lost.`, inUse: true };
      write({ ...data, universities: data.universities.filter((u) => u.id !== id) });
      try { fs.rmSync(filesDir(id), { recursive: true, force: true }); } catch (e) { /* nothing to remove */ }
      return { removed: uni };
    },
    // Puts back the whole list from a backup. An agreement whose file is no longer on disk is dropped from the page.
    // Every record as it is kept in the file: the portal passwords sealed (for the daily backups, so they hold no password as typed).
    sealedAll() { return load().universities.map((u) => ({ ...full(u), ...keptOf(u) })).map(sealed); },
    // Records from a backup, with their sealed passwords opened (to show a backup's page).
    openAll(list) { return (Array.isArray(list) ? list : []).map(opened); },
    restoreAll(universities) {
      if (!Array.isArray(universities)) return { error: 'The backup has no Partner Universities in it.' };
      const restored = universities.filter((u) => u && /^[a-f0-9]{12}$/.test(u.id) && u.name).map((u) => {
        const kept = full(opened(u));
        return { ...kept, ...keptOf(u), agreements: kept.agreements.filter((a) => a.ext && fs.existsSync(path.join(filesDir(kept.id), a.id + a.ext))) };
      });
      write({ ...load(), universities: restored });
      return { count: restored.length };
    },
    // Agreement files. The file is stored under its own id (never under the name typed), the name is only kept to show.
    // The commission structures of the intakes (answer 72): the whole list, already checked by commission-structure.js.
    setCommissionStructures(id, list, by) {
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      if (i === -1) return { error: `No such ${what}.` };
      const kept = require('./commission-structure').cleanStructures(list);
      const { commissionStructures, ...rest } = data.universities[i];
      const universities = [...data.universities];
      universities[i] = { ...rest, ...(kept.length ? { commissionStructures: kept } : {}), updatedAt: now().toISOString(), updatedBy: by };
      write({ ...data, universities });
      return { university: full(universities[i]) };
    },
    // An agent's Commission share (answer 76.5): a percent above 0 and at most 100 (two decimals at most), or null to clear it.
    setCommissionShare(id, value, by) {
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      if (i === -1) return { error: `No such ${what}.` };
      if (value !== null && !shareOk(value)) return { error: 'Write the share as a percent above 0 and at most 100, for example 80.' };
      const { commissionShare, commissionShareAt, commissionShareBy, ...rest } = data.universities[i];
      const universities = [...data.universities];
      universities[i] = { ...rest, ...(value === null ? {} : { commissionShare: value, commissionShareAt: now().toISOString(), commissionShareBy: str(by, 120) }), updatedAt: now().toISOString(), updatedBy: by };
      write({ ...data, universities });
      return { university: full(universities[i]) };
    },
    // An agent's account manager at NIEC (answers 80.2 and 84): { name, phone, email, whatsapp }, or null to clear it.
    setNiecContact(id, contact, by) {
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      if (i === -1) return { error: `No such ${what}.` };
      const c = contact === null ? null : cleanContact(contact);
      const { niecContact, ...rest } = data.universities[i];
      const universities = [...data.universities];
      universities[i] = { ...rest, ...(c ? { niecContact: { ...c, at: now().toISOString(), by: str(by, 120) } } : {}), updatedAt: now().toISOString(), updatedBy: by };
      write({ ...data, universities });
      return { university: full(universities[i]) };
    },
    // Answer 81: an agent's payments record (EXTRA_KEYS), already checked by agent-sic.js; null takes it off.
    // `quiet`: the card's "updated by" stays as it was.
    setAgentExtra(id, key, value, by, { quiet = false } = {}) {
      if (!EXTRA_KEYS.includes(key)) return { error: 'Not a part of the card.' };
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      if (i === -1) return { error: `No such ${what}.` };
      const { [key]: _old, ...rest } = data.universities[i];
      const universities = [...data.universities];
      universities[i] = { ...rest, ...(value && typeof value === 'object' ? { [key]: value } : {}), ...(quiet ? {} : { updatedAt: now().toISOString(), updatedBy: by }) };
      write({ ...data, universities });
      return { university: full(universities[i]) };
    },
    // `extra` (answer 72): { kind: 'agreement' | 'commission', validFrom: '2027-01-01' }; an agreement is a PDF.
    addAgreement(id, name, bytes, by, extra = {}) {
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      if (i === -1) return { error: `No such ${what}.` };
      const shown = fileName(name);
      const ext = path.extname(shown).toLowerCase();
      if (!shown || !Object.prototype.hasOwnProperty.call(FILE_TYPES, ext)) return { error: 'Please upload a PDF, Word document (.doc, .docx) or an image (.png, .jpg).' };
      const kind = FILE_KINDS.includes(extra && extra.kind) ? extra.kind : '';
      if ((kind === 'agreement' || pdfOnly) && ext !== '.pdf') return { error: kind === 'agreement' ? 'Please upload the agreement as a PDF.' : 'Please upload a PDF.' };
      if (!bytes || !bytes.length) return { error: 'That file is empty.' };
      if (bytes.length > MAX_FILE_BYTES) return { error: 'That file is too large (the limit is 10 MB).' };
      if (!looksLike(ext, bytes)) return { error: 'That file is not really a ' + ext.slice(1).toUpperCase() + ' document. Please upload the original PDF, Word document or image.' };
      const current = agreementsOf(data.universities[i]);
      if (current.length >= MAX_FILES) return { error: `This ${what} already has ${MAX_FILES} files, the most allowed.` };
      const fid = newId();
      fs.mkdirSync(filesDir(id), { recursive: true });
      writeFileAtomic(path.join(filesDir(id), fid + ext), bytes);
      const validFrom = realDay(extra && extra.validFrom) ? extra.validFrom : '';
      const entry = { id: fid, name: shown, size: bytes.length, uploadedAt: now().toISOString(), uploadedBy: by || '', ext, ...(kind ? { kind } : {}), ...(validFrom ? { validFrom } : {}) };
      const universities = [...data.universities];
      universities[i] = { ...data.universities[i], agreements: [...current, entry], updatedAt: now().toISOString(), updatedBy: by };
      write({ ...data, universities });
      return { university: full(universities[i]), agreement: entry };
    },
    // Where an agreement file is on disk, and how to send it. null if there is no such file.
    agreementFile(id, fid) {
      const u = load().universities.find((x) => x.id === id);
      const entry = u && agreementsOf(u).find((a) => a.id === fid);
      if (!entry || !entry.ext) return null;
      const file = path.join(filesDir(id), fid + entry.ext);
      return fs.existsSync(file) ? { path: file, name: entry.name, type: FILE_TYPES[entry.ext] } : null;
    },
    removeAgreement(id, fid, by) {
      const data = load();
      const i = data.universities.findIndex((u) => u.id === id);
      const entry = i !== -1 && agreementsOf(data.universities[i]).find((a) => a.id === fid);
      if (!entry) return { error: 'No such file.' };
      // Deep review 5: the PDF of a saved commission structure is not removed from under it (its table would point at nothing).
      const usedBy = require('./commission-structure').cleanStructures(data.universities[i].commissionStructures).find((e) => e.fileId === fid);
      if (usedBy) return { error: `${entry.name} is the PDF of the commission structure of ${usedBy.intake}. Remove that commission structure first.`, inUse: true };
      const universities = [...data.universities];
      universities[i] = { ...data.universities[i], agreements: agreementsOf(data.universities[i]).filter((a) => a.id !== fid), updatedAt: now().toISOString(), updatedBy: by };
      // The list first, then the file (7 Dec 2026): a list that cannot be written (a full disk) keeps the file it still names.
      write({ ...data, universities });
      try { fs.rmSync(path.join(filesDir(id), fid + entry.ext), { force: true }); } catch (e) { /* already gone */ }
      return { university: full(universities[i]), removed: entry };
    },
  };
}

module.exports = { createDirect, viewDirect, clean, applyRoute, endedNote, aboutOf, ABOUT_MAX, FILE_KINDS, fileWords, cleanPortal, cleanApplyEmail, STATUSES, TYPES, STARTERS, FILE_TYPES, MAX_FILE_BYTES, MAX_FILES, LIMITS, looksLike };
