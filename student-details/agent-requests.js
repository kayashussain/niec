// Agent registration requests (the owner, 10 Dec 2026, CLAUDE.md answer 76.1): an agent company registers itself from the public page
// /agent-register; the registration waits here as a request until Admin, the Manager or Business Development approves or refuses it.
// Nothing logs in before approval. Kept in agent-requests.json in the data folder, written whole and atomically (stored data approved
// by the owner, answer 76.6). The password is kept only as its hash (shared/accounts.js hashPassword), and only while the request
// waits: an approved request hands the hash to the new login and keeps none; a refused one drops it.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeFileAtomic } = require('../shared/server-utils');
const TextCase = require('../shared/text-case');

const LIMITS = { company: 120, name: 120, email: 160, phone: 40, place: 120, address: 300, website: 300, username: 40, reason: 500, pending: 200, kept: 500 };
const one = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
const USERNAME = /^[a-z0-9][a-z0-9._-]{2,39}$/;

// Answer 96.2 (the owner, 11 Dec 2026): a registration is saved in proper capitals, as answer 86 does for what the teams save: the
// company's legal name, the owner's name, the city and the address (shared/text-case.js: only words typed all small or ALL IN CAPITALS
// change; a known name keeps its list's spelling). Never the email, username, website or phone. `known`: the partners' names (agents,
// B2B partners), whose spelling wins for the company. Used on the form and again on Approve (a request sent before this was built).
function properRequest(r, known = null) {
  if (!r || typeof r !== 'object') return r;
  const out = { ...r };
  if (typeof out.company === 'string') out.company = TextCase.proper(out.company, 'title', known);
  if (typeof out.owner === 'string') out.owner = TextCase.proper(out.owner, 'person');
  if (typeof out.place === 'string') out.place = TextCase.proper(out.place, 'place');
  if (typeof out.address === 'string') out.address = TextCase.proper(out.address, 'place');
  return out;
}

// What a registration form sent, checked: the cleaned request, or the first problem in plain words.
function checkForm(b, { known = null } = {}) {
  const x = b && typeof b === 'object' ? b : {};
  const req = {
    company: one(x.company, LIMITS.company), owner: one(x.owner, LIMITS.name), email: one(x.email, LIMITS.email).toLowerCase(),
    phone: one(x.phone, LIMITS.phone), place: one(x.place, LIMITS.place), address: one(x.address, LIMITS.address),
    website: one(x.website, LIMITS.website), username: one(x.username, LIMITS.username).toLowerCase(),
  };
  if (req.company.length < 2) return { error: "Please write your company's legal name, as on your business registration certificate." };
  if (req.owner.length < 2) return { error: "Please write the owner's name." };
  if (!EMAIL.test(req.email)) return { error: 'That email address does not look right.' };
  if ((req.phone.match(/\d/g) || []).length < 7 || /[^\d\s+()-]/.test(req.phone)) return { error: 'That phone number does not look right. Use digits, for example +977 9800000001.' };
  if (req.place.length < 2) return { error: 'Please write your city and country.' };
  if (req.address.length < 3) return { error: 'Please write your office address.' };
  if (req.website && !/^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(\/[^\s<>"']*)?$/i.test(req.website)) return { error: 'That website does not look right, for example https://example.com. Leave it empty if you have none.' };
  if (req.website && !/^https?:\/\//i.test(req.website)) req.website = 'https://' + req.website;
  if (!USERNAME.test(req.username)) return { error: 'Choose a username of 3 to 40 letters or digits (dots, dashes and underscores allowed), starting with a letter or digit.' };
  return { request: properRequest(req, known) };
}

function createAgentRequests(dir, { now = () => new Date() } = {}) {
  const file = path.join(dir, 'agent-requests.json');
  let cache = null;
  function load() {
    let stat;
    try { stat = fs.statSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; return { requests: [] }; }
    if (cache && cache.mtimeMs === stat.mtimeMs && cache.size === stat.size) return cache.data;
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (data && Array.isArray(data.requests)) { cache = { mtimeMs: stat.mtimeMs, size: stat.size, data }; return data; }
    } catch (e) {
      if (e && e.code) { if (cache) return cache.data; throw e; }
    }
    // A damaged file is kept beside the data (never overwritten), then the list starts again.
    try { fs.renameSync(file, path.join(dir, `agent-requests.damaged-${now().toISOString().replace(/[:.]/g, '-')}.json`)); } catch (e) { /* ignore */ }
    return { requests: [] };
  }
  function write(data) {
    fs.mkdirSync(dir, { recursive: true });
    writeFileAtomic(file, JSON.stringify(data, null, 2));
    const stat = fs.statSync(file);
    cache = { mtimeMs: stat.mtimeMs, size: stat.size, data };
  }
  // A request as the pages see it: never the password hash, nor the bank details (answer 83: agent-portal.js adds them, opened, for
  // Admin and the Manager only).
  const shown = (r) => { const { passwordHash, bank, ...rest } = r; return rest; };
  // The files of the waiting requests together (answer 83): at most this much is kept for registrations nobody has decided yet.
  const PENDING_FILES_MAX = 400 * 1024 * 1024;
  return {
    list() { return load().requests.map(shown).sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || String(b.at).localeCompare(String(a.at))); },
    // Whether as many requests wait as are ever kept waiting (checked before a registration's files are written).
    full() { return load().requests.filter((r) => r.status === 'pending').length >= LIMITS.pending; },
    pending() { return load().requests.filter((r) => r.status === 'pending').map(shown); },
    get(id) { const r = load().requests.find((x) => x.id === id); return r ? shown(r) : null; },
    // The waiting request that holds this username, email or company name, so nobody registers twice while waiting.
    waitingWith(username, email, company) {
      const k = (v) => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim();
      // Round 18: the company also by the key agents are told apart by (agent-portal.js ownerKey: letters and digits only), so
      // "Everest-Abroad" cannot wait beside "Everest Abroad"; an empty key (a name of no Latin letters) is compared as written.
      const ck = (v) => String(v || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, '');
      const same = (a, b) => k(a) === k(b) || (ck(a).length >= 3 && ck(a) === ck(b));
      return load().requests.find((r) => r.status === 'pending' && (k(r.username) === k(username) || k(r.email) === k(email) || same(r.company, company))) || null;
    },
    // A fresh id for a request (its files are written under it before the request is added).
    newId() { return crypto.randomBytes(6).toString('hex'); },
    // Whether the waiting requests' files leave room for `bytes` more (answer 83).
    roomFor(bytes) {
      const held = load().requests.filter((r) => r.status === 'pending').reduce((n, r) => n + Object.values(r.files || {}).reduce((m, f) => m + (Number(f && f.size) || 0), 0), 0);
      return held + bytes <= PENDING_FILES_MAX;
    },
    // The sealed bank details of a request (answer 83), for agent-portal.js only.
    bankOf(id) { const r = load().requests.find((x) => x.id === id); return r && r.bank ? r.bank : null; },
    add(request, passwordHash, id = '') {
      const data = load();
      if (data.requests.filter((r) => r.status === 'pending').length >= LIMITS.pending) return { error: 'Too many registrations are waiting. Please try again later.' };
      const r = { id: /^[a-f0-9]{12}$/.test(id) ? id : crypto.randomBytes(6).toString('hex'), ...request, passwordHash, status: 'pending', at: now().toISOString() };
      // Decided requests are kept (who and when) up to a limit; the oldest decided ones go first.
      let requests = [...data.requests, r];
      let dropped = [];
      if (requests.length > LIMITS.kept) {
        const decided = requests.filter((x) => x.status !== 'pending').sort((a, b) => String(a.decidedAt).localeCompare(String(b.decidedAt)));
        const drop = new Set(decided.slice(0, requests.length - LIMITS.kept).map((x) => x.id));
        requests = requests.filter((x) => !drop.has(x.id));
        dropped = [...drop];
      }
      write({ ...data, requests });
      // `dropped`: the ids of the decided requests no longer kept, so their files are removed too (agent-portal.js).
      return { request: shown(r), dropped };
    },
    // The waiting request of a username (the agent journey, round 12): its company and password hash, for the login's "still waiting"
    // answer only (accounts.js pendingRegistration), never sent to a page.
    waitingLogin(username) {
      const k = String(username || '').toLowerCase().trim();
      const r = k ? load().requests.find((x) => x.status === 'pending' && String(x.username || '').toLowerCase().trim() === k) : null;
      return r && r.passwordHash ? { company: r.company, passwordHash: r.passwordHash } : null;
    },
    // The password hash of a waiting request, for the approval only.
    hashOf(id) { const r = load().requests.find((x) => x.id === id && x.status === 'pending'); return r ? r.passwordHash : ''; },
    decide(id, { approved, reason = '', by = '', agentId = '', userId = '', keepBank = false }) {
      const data = load();
      const i = data.requests.findIndex((r) => r.id === id);
      if (i === -1) return { error: 'No such request.' };
      if (data.requests[i].status !== 'pending') return { error: 'This request was already decided.' };
      // Answer 83: on Approve the bank details move to the agent (agent-docs.js), so the request keeps none; a refused request keeps them
      // (sealed) with its files, so Admin still sees what was sent.
      const { passwordHash, bank, ...rest } = data.requests[i];
      const requests = [...data.requests];
      requests[i] = { ...rest, status: approved ? 'approved' : 'refused', decidedAt: now().toISOString(), decidedBy: one(by, 120), ...(approved ? { agentId, userId, ...(keepBank && bank ? { bank } : {}) } : { ...(bank ? { bank } : {}), reason: one(reason, LIMITS.reason) }) };
      write({ ...data, requests });
      return { request: shown(requests[i]) };
    },
  };
}

module.exports = { createAgentRequests, checkForm, properRequest, LIMITS };
