// An agent's company papers (the owner, 10 Dec 2026, CLAUDE.md answer 83): the bank account NIEC pays its commission to, its logo and
// its business registration certificate, asked on the registration page (/agent-register) and kept with the agent once approved.
//
//   With a waiting request   the two files in agent-registrations/<requestId>/logo.<ext> and certificate.<ext> (the data folder, never
//                            a folder the web server sends files from); the bank details on the request itself (agent-requests.json),
//                            the account number sealed as the partner portals' passwords are (secret-box.js, sealed:v1, the mail-key).
//   With the agent           agent-docs/<agentId>/docs.json: { bank, logos: [...], certificates: [...] }, and each file beside it as
//                            <kind>-<fileId>.<ext>. A new logo or certificate is added; the older ones are kept with their dates. Kept
//                            apart from agent-files/ (the agreements), so removing an agent card never takes these with it.
//
// Every file is checked by what it is, never by its name: PNG, JPG or WEBP for the logo (2 MB at most), PDF, JPG or PNG for the
// certificate (5 MB at most). Admin and the Manager see the account number open; the agent's owner sees only its last 4 characters.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createSecretBox } = require('./secret-box');
const { writeFileAtomic } = require('../shared/server-utils');
const TextCase = require('../shared/text-case'); // answer 96.2

const MB = 1024 * 1024;
const KINDS = {
  logo: { max: 2 * MB, exts: ['.png', '.jpg', '.webp'], word: 'Company logo', types: 'PNG, JPG or WEBP', limit: '2 MB' },
  certificate: { max: 5 * MB, exts: ['.pdf', '.jpg', '.png'], word: 'Business registration certificate', types: 'PDF, JPG or PNG', limit: '5 MB' },
};
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf' };
// The most files of each kind kept with one agent (the newest and the older ones).
const MAX_KEPT = 20;

// What the bytes really are, from their first bytes ('' when none of the four).
function sniff(bytes) {
  if (!bytes || bytes.length < 12) return '';
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return '.jpg';
  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return '.webp';
  if (bytes.subarray(0, 5).toString('latin1') === '%PDF-') return '.pdf';
  return '';
}
// The name a file was chosen under, only to show (no folder, no control or direction characters).
const shownName = (v) => String(v || '').replace(/[\\/\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, '').replace(/^\.+/, '').trim().slice(0, 120);

// A file as the form sent it ({ name, data: base64 }), checked: { bytes, ext, name, size } or { error } in plain words.
function checkFile(kind, f) {
  const k = KINDS[kind];
  if (!f || typeof f !== 'object' || typeof f.data !== 'string' || !f.data) return { error: `Please choose your ${k.word.toLowerCase()} (${k.types}).` };
  const b64 = f.data.replace(/^data:[^,]*,/, '');
  // Over the limit before it is decoded (4 base64 characters carry 3 bytes).
  if (b64.length > Math.ceil(k.max / 3) * 4 + 8) return { error: `The ${k.word.toLowerCase()} is larger than ${k.limit}. Please choose a smaller file.` };
  if (!/^[A-Za-z0-9+/=\s]+$/.test(b64)) return { error: `The ${k.word.toLowerCase()} could not be read. Please choose it again.` };
  const bytes = Buffer.from(b64, 'base64');
  return checkBytes(kind, bytes, f.name);
}
function checkBytes(kind, bytes, name) {
  const k = KINDS[kind];
  if (!bytes || !bytes.length) return { error: `The ${k.word.toLowerCase()} is empty. Please choose it again.` };
  if (bytes.length > k.max) return { error: `The ${k.word.toLowerCase()} is larger than ${k.limit}. Please choose a smaller file.` };
  const ext = sniff(bytes);
  if (!k.exts.includes(ext)) return { error: `The ${k.word.toLowerCase()} needs to be a ${k.types} file. This file is not one, whatever its name says.` };
  return { bytes, ext, name: shownName(name) || `${kind}${ext}`, size: bytes.length };
}

// The bank details as the form sent them: { bank } (account number still plain) or { error }.
const one = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
// Answer 96.2: the account holder, the bank and the branch in proper capitals (answer 86); never the account number or the SWIFT / BIC.
function properBank(b) {
  if (!b || typeof b !== 'object') return b;
  const out = { ...b };
  if (typeof out.holder === 'string') out.holder = TextCase.proper(out.holder, 'title');
  if (typeof out.bank === 'string') out.bank = TextCase.proper(out.bank, 'title');
  if (typeof out.branch === 'string') out.branch = TextCase.proper(out.branch, 'place');
  return out;
}
function checkBank(x) {
  const b = x && typeof x === 'object' ? x : {};
  const out = { holder: TextCase.proper(one(b.holder, 120), 'title'), bank: TextCase.proper(one(b.bank, 120), 'title'), branch: TextCase.proper(one(b.branch, 120), 'place'), account: one(b.account, 60).toUpperCase(), swift: one(b.swift, 20).replace(/\s+/g, '').toUpperCase() };
  if (out.holder.length < 2) return { error: "Please write the bank account holder's name." };
  if (out.bank.length < 2) return { error: "Please write the bank's name." };
  if (out.branch.length < 2) return { error: "Please write the bank's branch." };
  const bare = out.account.replace(/ /g, '');
  if (!/^[A-Z0-9 ]+$/.test(out.account) || bare.length < 6 || bare.length > 34) return { error: 'The account number does not look right: use digits, letters and spaces, 6 to 34 characters.' };
  if (out.swift && !/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(out.swift)) return { error: 'The SWIFT / BIC code does not look right: 8 or 11 letters and digits. Leave it empty if you have none.' };
  return { bank: out };
}
// The account number masked: at most its last 4 characters, and never more than a third of it (the security review of 10 Dec 2026: a
// 6-character number showed 4 of its 6), so a short number shows its last 2.
const masked = (account) => { const bare = String(account || '').replace(/\s+/g, ''); return bare ? `${'•'.repeat(4)} ${bare.slice(-Math.max(1, Math.min(4, Math.floor(bare.length / 3))))}` : ''; };

function createAgentDocs({ dir, now = () => new Date() }) {
  const box = createSecretBox(dir);
  const reqDir = (id) => path.join(dir, 'agent-registrations', id);
  const agentDir = (id) => path.join(dir, 'agent-docs', id);
  const safeId = (id) => /^[a-f0-9]{12}$/.test(String(id || ''));
  const newId = () => crypto.randomBytes(6).toString('hex');

  // ---- the bank details: sealed on disk, opened for Admin and the Manager, masked for the agent's owner ----
  const sealBank = (b) => ({ holder: b.holder, bank: b.bank, branch: b.branch, account: box.seal(b.account), swift: b.swift || '' });
  // `open`: the account number as typed (null when the key cannot open it; the page then says so). Otherwise masked.
  function shownBank(b, { open = false } = {}) {
    if (!b || typeof b !== 'object' || !b.account) return null;
    const plain = box.open(b.account);
    const out = { holder: b.holder || '', bank: b.bank || '', branch: b.branch || '', swift: b.swift || '', masked: plain === null ? '' : masked(plain), ...(b.at ? { at: b.at, by: b.by || '' } : {}) };
    if (open) out.account = plain === null ? null : plain;
    return out;
  }

  // ---- the request's two files ----
  function saveRequestFiles(requestId, files) {
    if (!safeId(requestId)) throw new Error('bad request id');
    fs.mkdirSync(reqDir(requestId), { recursive: true, mode: 0o700 });
    const meta = {};
    for (const kind of Object.keys(KINDS)) {
      const f = files[kind];
      writeFileAtomic(path.join(reqDir(requestId), kind + f.ext), f.bytes);
      meta[kind] = { ext: f.ext, size: f.size, name: f.name };
    }
    return meta;
  }
  function requestFile(request, kind) {
    const m = request && request.files && request.files[kind];
    if (!m || !KINDS[kind] || !KINDS[kind].exts.includes(m.ext) || !safeId(request.id)) return null;
    const file = path.join(reqDir(request.id), kind + m.ext);
    return fs.existsSync(file) ? { path: file, name: m.name || kind + m.ext, type: TYPES[m.ext], ext: m.ext } : null;
  }

  // ---- the agent's papers ----
  function load(agentId) {
    if (!safeId(agentId)) return { logos: [], certificates: [] };
    try {
      const d = JSON.parse(fs.readFileSync(path.join(agentDir(agentId), 'docs.json'), 'utf8'));
      return { ...(d && d.bank ? { bank: d.bank } : {}), logos: Array.isArray(d && d.logos) ? d.logos : [], certificates: Array.isArray(d && d.certificates) ? d.certificates : [] };
    } catch (e) { return { logos: [], certificates: [] }; }
  }
  function write(agentId, d) {
    fs.mkdirSync(agentDir(agentId), { recursive: true, mode: 0o700 });
    writeFileAtomic(path.join(agentDir(agentId), 'docs.json'), JSON.stringify(d, null, 2));
  }
  const listOf = (kind) => (kind === 'logo' ? 'logos' : 'certificates');
  function addFile(agentId, kind, f, by) {
    if (!safeId(agentId) || !KINDS[kind]) return { error: 'Not a document of an agent.' };
    const d = load(agentId);
    const fid = newId();
    fs.mkdirSync(agentDir(agentId), { recursive: true, mode: 0o700 });
    writeFileAtomic(path.join(agentDir(agentId), `${kind}-${fid}${f.ext}`), f.bytes);
    const entry = { id: fid, ext: f.ext, size: f.size, name: f.name, at: now().toISOString(), by: one(by, 120) };
    const list = [...d[listOf(kind)], entry].slice(-MAX_KEPT);
    write(agentId, { ...d, [listOf(kind)]: list });
    return { entry };
  }
  function file(agentId, kind, fid = '') {
    if (!safeId(agentId) || !KINDS[kind]) return null;
    const list = load(agentId)[listOf(kind)];
    const e = fid ? list.find((x) => x.id === fid) : list[list.length - 1];
    if (!e || !safeId(e.id) || !KINDS[kind].exts.includes(e.ext)) return null;
    const p = path.join(agentDir(agentId), `${kind}-${e.id}${e.ext}`);
    return fs.existsSync(p) ? { path: p, name: e.name, type: TYPES[e.ext], ext: e.ext } : null;
  }
  function setBank(agentId, input, by) {
    const c = checkBank(input);
    if (c.error) return c;
    const d = load(agentId);
    const old = d.bank ? shownBank(d.bank, { open: true }) : null;
    write(agentId, { ...d, bank: { ...sealBank(c.bank), at: now().toISOString(), by: one(by, 120) } });
    return { bank: c.bank, old };
  }
  // On Approve: the request's bank details (already sealed) and a copy of its two files become the agent's.
  function fromRequest(agentId, request, by) {
    if (!safeId(agentId)) return { error: 'No such agent.' };
    const d = load(agentId);
    const at = now().toISOString();
    const next = { ...d };
    // Bank details the agent already has are never replaced by a registration's (the security review of 10 Dec 2026: approving a second
    // owner, or linking a registration to an agent, overwrote the account NIEC pays to, the old one lost). They stay with the request
    // (`bankKept`), where Admin and the Manager see them and change the agent's on purpose with Edit if they are right.
    let bankKept = false;
    if (request.bank && request.bank.account) {
      if (d.bank && d.bank.account) bankKept = true;
      else next.bank = { ...request.bank, at, by: one(by, 120), from: 'registration' };
    }
    for (const kind of Object.keys(KINDS)) {
      const src = requestFile(request, kind);
      if (!src) continue;
      const fid = newId();
      fs.mkdirSync(agentDir(agentId), { recursive: true, mode: 0o700 });
      fs.copyFileSync(src.path, path.join(agentDir(agentId), `${kind}-${fid}${src.ext}`));
      next[listOf(kind)] = [...next[listOf(kind)], { id: fid, ext: src.ext, size: request.files[kind].size || 0, name: src.name, at, by: one(by, 120), from: 'registration' }].slice(-MAX_KEPT);
    }
    write(agentId, next);
    return { ok: true, bankKept };
  }
  // A request's folder of files, removed when the request was not kept (refused before it was added, or dropped as the oldest decided).
  function removeRequestFiles(requestId) {
    if (!safeId(requestId)) return;
    try { fs.rmSync(reqDir(requestId), { recursive: true, force: true }); } catch (e) { /* nothing to remove */ }
  }
  const filesOut = (list) => [...list].reverse().map((e) => ({ id: e.id, name: e.name, size: e.size || 0, at: e.at || '', by: e.by || '', type: TYPES[e.ext] || '', ...(e.from ? { from: e.from } : {}) }));
  // What a page receives: `open` for Admin and the Manager (the account number as typed), else masked.
  function view(agentId, { open = false } = {}) {
    const d = load(agentId);
    return { bank: d.bank ? shownBank(d.bank, { open }) : null, logos: filesOut(d.logos), certificates: filesOut(d.certificates) };
  }
  // The agents that have a logo, with the newest logo's id (Partners > Agents shows it).
  function logos() {
    const out = {};
    let ids = [];
    try { ids = fs.readdirSync(path.join(dir, 'agent-docs')).filter(safeId); } catch (e) { return out; }
    ids.forEach((id) => { const l = load(id).logos; if (l.length) out[id] = l[l.length - 1].id; });
    return out;
  }
  return { KINDS, checkFile, checkBytes, checkBank, properBank, sealBank, shownBank, saveRequestFiles, removeRequestFiles, requestFile, addFile, file, setBank, fromRequest, view, logos, masked };
}

module.exports = { createAgentDocs, checkBank, properBank, checkFile, checkBytes, sniff, masked, KINDS, TYPES };
