// Personal accounts for the whole site: one login per person (username + password), sessions
// the server can end at any moment (disabling a person logs them out everywhere at once).
//
// Files, all in the Student Details data folder (`dir`), never served:
//   users.json     people: username, name, email, role (admin, manager or staff), departments, scrypt password
//                  hash, disabled; while a temporary password waits to be replaced, mustChangePassword and tempIssuedAt
//                  (when it was given: it stops working after 72 hours)
//   sessions.json  logged-in devices, keyed by a SHA-256 of the cookie token (the token itself is never stored)
//   mail.json      the mail server settings, written on the server by `node scripts/email.js setup` (the mail
//                  password is kept sealed with mail-key, see shared/mailer.js, and is never sent to a page)
//
// Access: the first Admin is the owner and nobody else can ever be made Admin. Everyone else is the Manager
// (dashboard and view-only Student Details) or a staff member in one or more departments (Application,
// Mock, Follow-up, any mix). See shared/teams.js for what each can see and change.
//   first-admin-code.txt  only until the first Admin exists (see below)
//
// Logging in: username + password, nothing else. A new person (or one whose password Admin reset) first sets
// their own password. Until an Admin has finished setting up (own password), the server keeps a random
// one-time setup code in first-admin-code.txt next to the data and prints it in its log; whoever has it
// (so: has access to the server) creates the first Admin account. If that setup is left unfinished
// (e.g. the browser was closed), the setup screen and the same code stay available to start again.
// The code is deleted once an Admin has finished. No password is built into the code.
// The Student Details server answers all of this (handleApi) and checks every request's session (requireAuth);
// the Incentive page runs inside the same server.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { send, sendJSON, safeEqual, clientIp, readJSONBody, writeFileAtomic, describeDevice, isSecureRequest } = require('./server-utils');
const Teams = require('./teams');
const AgentNames = require('./agent-names');
const defaultMailer = require('./mailer');
const COMMON_PASSWORDS = require('./common-passwords');

const DEPARTMENTS = Object.assign(Object.create(null), Object.fromEntries(Object.entries(Teams.DEPARTMENTS).map(([id, d]) => [id, d.label]))); // no prototype: "constructor" is not a team

const SESSION_COOKIE = 'niec_session';
const SESSION_MS = 12 * 60 * 60 * 1000; // a login lasts one working day
const PENDING_MS = 10 * 60 * 1000; // between the temporary password and choosing the person's own password
const LAST_SEEN_EVERY_MS = 5 * 60 * 1000;
// For a password chosen from now on. A password chosen earlier under the older rule (10 characters) keeps working: logging in only
// checks the password itself, never these rules.
const MIN_PASSWORD_LENGTH = 12;
// A temporary password (new person, or Admin reset it) that has lain unused this long no longer logs in: an old setup email in a
// forgotten inbox must not stay a way in.
const TEMP_PASSWORD_MS = 72 * 60 * 60 * 1000;


// ---------------------------------------------------------------------------------------------
// Passwords: scrypt with a random salt per password, stored as "scrypt$<salt hex>$<hash hex>".
// ---------------------------------------------------------------------------------------------

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 32);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [kind, saltHex, hashHex] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  if (expected.length !== 32) return false; // a damaged stored hash is a wrong password, not an error
  const given = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), 32);
  return crypto.timingSafeEqual(given, expected);
}

// The same check off the main thread (Node's worker pool), so a burst of login attempts doesn't hold up everyone
// else's page while each scrypt runs (about 50 ms each).
const scryptAsync = (password, salt) => new Promise((resolve, reject) => {
  crypto.scrypt(password, salt, 32, (err, key) => (err ? reject(err) : resolve(key)));
});
async function verifyPasswordAsync(password, stored) {
  const [kind, saltHex, hashHex] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  if (expected.length !== 32) return false;
  const given = await scryptAsync(String(password), Buffer.from(saltHex, 'hex'));
  return crypto.timingSafeEqual(given, expected);
}

// Checked for a username that doesn't exist, so a wrong username takes as long as a wrong password.
const DUMMY_HASH = hashPassword(crypto.randomBytes(8).toString('hex'));

// The usual letter swaps ("P@ssw0rd"), undone before a password is compared with the common ones.
const LEET = { '@': 'a', 4: 'a', 8: 'b', 3: 'e', 1: 'i', '!': 'i', '|': 'i', 0: 'o', $: 's', 5: 's', 7: 't', '+': 't' };
const unleet = (s) => s.replace(/[@48310!|$57+]/g, (c) => LEET[c]);
const lettersOf = (s) => unleet(String(s || '').toLowerCase()).replace(/[^a-z]/g, '');

// What a guesser tries first: the common password itself, with digits or symbols around it, with letter swaps, or typed twice.
function isCommon(pw) {
  const low = pw.toLowerCase();
  // Digits and symbols at the ends go ("Password@2026" -> "password"); a leading @ or $ may be a swapped letter, so it stays for unleet.
  const trimmed = low.replace(/^[^a-z@$]+|[^a-z]+$/g, '');
  const swapped = unleet(trimmed).replace(/^[^a-z]+|[^a-z]+$/g, '');
  const tries = [low, low.replace(/[\s._-]+/g, ''), trimmed, swapped, swapped.replace(/[^a-z]/g, '')];
  tries.slice().forEach((t) => { const twice = /^(.+?)\1+$/.exec(t); if (twice) tries.push(twice[1]); });
  return tries.some((t) => t && COMMON_PASSWORDS.has(t));
}

// Checks a NEW password (the login itself never applies these rules, so an older password keeps working). `username` and `company`
// (the consultancy's own name) are refused inside it, being the first words anyone guessing would try. Returns the problem, or null.
// Wrong guesses are limited per address and per account (see the login handler), and a password is never sent or stored in the clear.
function passwordProblem(password, { username = '', company = '' } = {}) {
  const pw = String(password || '');
  if (pw.length < MIN_PASSWORD_LENGTH) return `The password needs at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (/^(.)\1+$/.test(pw) || /^(0123456789|1234567890|password|qwerty)/i.test(pw)) return 'That password is too easy to guess.';
  if (/^[\d\s.+()-]+$/.test(pw)) return 'Please use some letters too: a password of only numbers is often a phone number or a date.';
  const low = pw.toLowerCase();
  const letters = lettersOf(pw);
  // A short username (3 letters, "ram") turns up inside ordinary words, so only one of 4 or more is looked for.
  const user = String(username || '').trim().toLowerCase();
  if ((user.length >= 4 && low.includes(user)) || (lettersOf(user).length >= 4 && letters.includes(lettersOf(user)))) {
    return 'The password must not contain your username.';
  }
  const companyWords = String(company || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const names = ['niec', 'studentrecruit', lettersOf(companyWords.join('')), ...(lettersOf(companyWords[0]).length >= 4 ? [lettersOf(companyWords[0])] : [])];
  if (names.some((n) => n.length >= 4 && letters.includes(n))) return "The password must not contain the company's name.";
  if (letters.includes('nepal') && /(19|20)\d\d/.test(pw)) return 'Nepal with a year is one of the first things anyone would guess. Please choose something less usual.';
  if (isCommon(pw)) {
    return 'That password is one of the most common ones, so it is among the first anyone would guess. '
      + 'Choose something less usual, for example three or four words that have nothing to do with each other.';
  }
  return null;
}

// Easy to read out or type: no 0/O, 1/l/I.
function temporaryPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(14);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

// ---------------------------------------------------------------------------------------------
// JSON files, re-read only when they change on disk (the other app may have written them).
// ---------------------------------------------------------------------------------------------

function createStore(file, fallback, transform = (d) => d) {
  let cache = null; // { mtimeMs, size, data }
  return {
    read() {
      let stat;
      try {
        stat = fs.statSync(file);
      } catch (e) {
        return fallback();
      }
      if (cache && cache.mtimeMs === stat.mtimeMs && cache.size === stat.size) return cache.data;
      const data = transform(JSON.parse(fs.readFileSync(file, 'utf8')));
      cache = { mtimeMs: stat.mtimeMs, size: stat.size, data };
      return data;
    },
    write(data) {
      writeFileAtomic(file, JSON.stringify(data, null, 2));
      try { fs.chmodSync(file, 0o600); } catch (e) { /* not supported on every host */ }
      const stat = fs.statSync(file);
      cache = { mtimeMs: stat.mtimeMs, size: stat.size, data };
    },
  };
}

function readCookie(req, name) {
  const header = String(req.headers.cookie || '');
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq !== -1 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return '';
}

// The same test as the HSTS header (server-utils.js), SITE_URL included, so the cookie's Secure flag and HSTS always agree.
const isHttps = isSecureRequest;
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// Accounts saved before departments existed had one team as their role (role: 'mock'): that becomes a
// staff member in that one department.
// Business Development is switched off until the owner asks for it (answer 76.7, 10 Dec 2026): nobody can be in it, so its pages and
// routes are closed to everyone. SR360_BD=on (the server's environment) switches it on; its code and tests stay ready.
const bdOn = () => process.env.SR360_BD === 'on';
const knownDept = (d) => Boolean(DEPARTMENTS[d]) && (d !== 'bd' || bdOn());
function normalizeUser(raw) {
  // Accounts made while the authenticator existed carry its secret: it is dropped, nothing uses it any more.
  const { totpSecret, totpLastStep, ...u } = raw; // eslint-disable-line no-unused-vars
  if (u.role === 'ceo') return { ...u, role: 'manager', departments: [] }; // the Manager role was first called CEO
  if (u.role === 'manager') return { ...u, departments: (u.departments || []).filter(knownDept) };
  if (DEPARTMENTS[u.role]) return { ...u, role: 'staff', departments: knownDept(u.role) ? [u.role] : [] };
  if (u.role === 'staff') return { ...u, departments: (u.departments || []).filter(knownDept) };
  // An agent's login (answer 76, 10 Dec 2026): the agent card it belongs to (`agent`, the card's id on Partners > Agents) and whether it
  // is the agent's owner (the person who registered) or one of the owner's team members.
  if (u.role === 'agent') return { ...u, departments: [], agent: /^[a-f0-9]{12}$/.test(String(u.agent || '')) ? String(u.agent) : '', agentOwner: u.agentOwner === true };
  return { ...u, departments: [] };
}

// What a person can do, in words: "Admin", "Manager", or their teams joined with a plus.
function accessLabel(u) {
  if (u.role === 'admin') return 'Admin';
  if (u.role === 'student') return 'Student login (switched off)';
  if (u.role === 'agent') return u.agentOwner ? 'Agent owner' : 'Agent team member';
  const teams = (u.departments || []).map((d) => DEPARTMENTS[d]);
  if (u.role === 'manager') return ['Manager', ...teams].join(' + ');
  return teams.join(' + ') || 'No team';
}

// Whose tasks a person in several teams gets (the owner, 15 Nov 2026): someone in the Application Team who can also follow the Mock
// Team's students gets only the Application Team's tasks when this is 'application'. Empty: the tasks of every team they are in. It
// only decides the tasks; which students they see and change still follows all their teams.
const cleanTaskTeam = (value, departments) => {
  const v = String(value || '');
  return Array.isArray(departments) && departments.length > 1 && departments.includes(v) ? v : '';
};

// Who a user is, for pages and the activity record. Never includes the password or secret.
function publicUser(u) {
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    email: u.email || '',
    role: u.role,
    departments: u.departments || [],
    taskTeam: cleanTaskTeam(u.taskTeam, u.departments || []),
    // On the account menu: their own team when they have one ("Application Team"), else every team they are in.
    roleLabel: cleanTaskTeam(u.taskTeam, u.departments || []) && u.role !== 'manager' ? DEPARTMENTS[u.taskTeam] : accessLabel(u),
    label: `${u.name} (${accessLabel(u)})`,
    // A student's own login (the owner, 17 Nov 2026): which student on the sheet it belongs to, for the shortlist.
    ...(u.role === 'student' ? { studentRow: typeof u.studentRow === 'string' ? u.studentRow : '' } : {}),
    // An agent's login (answer 76): which agent, and whether it is the owner (Commission and My team are the owner's).
    ...(u.role === 'agent' ? { agent: String(u.agent || ''), agentOwner: u.agentOwner === true } : {}),
  };
}

// Checks the access chosen for a person: the Manager, or staff in one or more departments. Admin can't be
// chosen, whatever is sent. { role, departments } or { error }.
// An agent's login (answer 76) names the agent card it belongs to: `agentCard(id)` (the server's) gives that card, or null.
function parseAccess(body, { agentCard = () => null } = {}) {
  let role = String(body.role || '');
  if (role === 'ceo') role = 'manager';
  if (role === 'agent') {
    const id = String(body.agent || '');
    const card = /^[a-f0-9]{12}$/.test(id) ? agentCard(id) : null;
    if (!card) return { error: 'Choose which agent this login is for.' };
    if (card.status === 'Ended') return { error: `${card.name} is under Past agents (Ended): start working with it again on Partners first.` };
    return { role: 'agent', departments: [], agent: id, agentOwner: body.agentOwner === true };
  }
  let departments = Array.isArray(body.departments) ? body.departments.map(String) : [];
  if (DEPARTMENTS[role]) { departments = [role]; role = 'staff'; } // the older single-team form
  if (role === 'admin') return { error: "Admin access can't be given to anyone. The Admin account belongs to the owner only." };
  // Version 1.1 (the owner, 29 Nov 2026): no student access for now, so no student login can be made or given.
  if (role === 'student') return { error: 'Student logins are switched off: students do not have access to the system.' };
  const manager = body.manager === true || role === 'manager';
  departments = [...new Set(departments)];
  if (departments.some((d) => !DEPARTMENTS[d])) return { error: 'That team does not exist.' };
  if (departments.includes('bd') && !bdOn()) return { error: 'Business Development is switched off for now.' };
  if (!manager && !departments.length) return { error: 'Choose at least one team, or Manager, for this person.' };
  return { role: manager ? 'manager' : 'staff', departments };
}

// Only plain values are kept from what a page sent: text, numbers, true/false, and lists of those. A nested
// object (or one built to break String()) is dropped, so the handlers below can read fields without guarding each.
function plainBody(body) {
  const plain = (v) => ['string', 'number', 'boolean'].includes(typeof v);
  const out = {};
  Object.keys(body || {}).forEach((k) => {
    const v = body[k];
    if (plain(v)) out[k] = v;
    else if (Array.isArray(v)) out[k] = v.filter(plain).slice(0, 50);
  });
  return out;
}

const USERNAME_RULE = /^[a-z0-9._@-]{3,60}$/;
const USERNAME_HELP = 'Usernames use 3 to 60 letters, numbers, dots, dashes, underscores or @. Capital letters are fine; they are not case sensitive.';
const cleanUsername = (s) => String(s || '').trim().toLowerCase();
// '' for no email, null when it isn't an email address, else the address in lower case.
function cleanEmail(s) {
  const e = String(s || '').trim().toLowerCase();
  if (!e) return '';
  return defaultMailer.isAddress(e) ? e : null;
}

// ---------------------------------------------------------------------------------------------

// The owner's checker (the owner, 6 Dec 2026): Security S6 blocks every automated browser; one that sends the secret checker key in
// the X-Checker-Key header is the owner's own check of the live site and is let through. The key is set on the server only
// (the app's environment variable SR360_CHECKER_KEY), never in code or in the data folder; with no key, or one shorter than 24
// characters, nobody is let through. Compared in constant time.
const CHECKER_HEADER = 'x-checker-key';
function checkerKeyOk(req, key) {
  const want = String(key || '');
  const given = String((req && req.headers && req.headers[CHECKER_HEADER]) || '');
  if (want.length < 24 || !given) return false;
  const sha = (v) => crypto.createHash('sha256').update(v).digest();
  return crypto.timingSafeEqual(sha(given), sha(want));
}

function createAccounts({
  dir, homePath = (req) => req.url, activity = null, writable = true, now = Date.now, mailer = defaultMailer,
  maxFailures = 20, maxUserFailures = 8, maxAccountFailures = 60, windowMs = 15 * 60 * 1000, slowMs = 30 * 1000,
  studentName = () => '', // the name of the student a student's own login is for (the server knows the sheet)
  companyName = () => '', // the consultancy's own name, a stored setting (the email signature); never written into code
  // Security S6 (the owner, 5 Dec 2026): an automated browser (the kind a script or an AI agent drives) is refused at login when this
  // says so (the data folder's security.json, blockAutomation); `onAutomation(req, user)` tells Admin.
  blockAutomation = () => false, onAutomation = () => {},
  // The owner's own checker (6 Dec 2026): an automated browser that carries the checker key (checkerKeyOk above) may log in.
  checkerKey = () => process.env.SR360_CHECKER_KEY || '',
  // An agent's logins (answer 76): the agent card a login belongs to ({ id, name, status }, or null). A login whose card is missing or
  // Ended (Stop working with on Partners) cannot log in or keep a session, so stopping the agent stops all of its logins at once.
  agentCard = () => null,
  // The agent journey (round 12, 11 Dec 2026): a registration still waiting for approval ({ company, passwordHash } for its username, or
  // null). Its owner who tries to log in with the username and password chosen on the form is told it is waiting, not "Wrong username or
  // password"; anyone else (a wrong password) is told only that.
  pendingRegistration = () => null,
}) {
  // Round 5: what an agent's login is told when it cannot go on (login.html shows the first on /login?closed=agent too).
  const AGENT_ENDED = 'NIEC has stopped working with your agency for now, so this login is closed. Your students stay with NIEC. Please contact NIEC.';
  const AGENT_OFF = "Your login is turned off. Ask your agency's owner (or NIEC) to turn it back on.";
  const agentOk = (u) => !u || u.role !== 'agent' || (() => { const c = u.agent ? agentCard(u.agent) : null; return Boolean(c && c.status !== 'Ended'); })();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const usersStore = createStore(path.join(dir, 'users.json'), () => ({ users: [] }),
    (data) => ({ ...data, users: (data.users || []).map(normalizeUser) }));
  const sessionsStore = createStore(path.join(dir, 'sessions.json'), () => ({ sessions: {} }));
  const record = (req, user, action, details) => { if (activity) activity.record(req, user, action, details); };
  const setupCodeFile = path.join(dir, 'first-admin-code.txt');

  const users = () => usersStore.read().users;
  const saveUsers = (list) => usersStore.write({ users: list });
  const findUser = (id) => users().find((u) => u.id === id);

  // The one-time code for creating the first Admin: made (and printed) only while no accounts exist.
  // Someone who can log in: their own password is set.
  const isSetUp = (u) => !u.disabled && !u.mustChangePassword;
  // An Admin made by first-time setup who never finished it (never chose a password, never logged in). An Admin whose password
  // was reset (scripts/reset-login.js) has logged in before: they are not "unfinished", they log in with the temporary password.
  const neverFinished = (u) => u.role === 'admin' && u.mustChangePassword && !u.lastLoginAt;
  // First-time setup is only for a site with no working Admin yet: an Admin waiting to choose a new password still counts as working.
  const hasReadyAdmin = () => users().some((u) => u.role === 'admin' && !u.disabled && !neverFinished(u));

  function setupCode() {
    if (hasReadyAdmin()) return null;
    try {
      return fs.readFileSync(setupCodeFile, 'utf8').trim();
    } catch (e) {
      if (!writable) return null;
      const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
      const code = Array.from(crypto.randomBytes(12), (b) => chars[b % chars.length]).join('').replace(/(.{4})(?!$)/g, '$1-');
      fs.writeFileSync(setupCodeFile, code + '\n', { mode: 0o600 });
      console.log(`[accounts] No accounts yet. First-time setup code: ${code} (also saved in ${setupCodeFile})`);
      return code;
    }
  }
  if (writable) setupCode();

  // A temporary password's age, from tempIssuedAt (set when Admin makes the person or resets the password).
  const tempIssued = (u) => { const t = Date.parse(u.tempIssuedAt || ''); return Number.isFinite(t) ? t : null; };
  const tempExpired = (u) => Boolean(u.mustChangePassword) && tempIssued(u) !== null && now() - tempIssued(u) > TEMP_PASSWORD_MS;
  // Accounts saved before temporary passwords had an age: theirs counts from this start, so nobody waiting to log in for the first
  // time is shut out by the upload itself.
  if (writable) {
    try {
      const list = users();
      if (list.some((u) => u.mustChangePassword && tempIssued(u) === null)) {
        const at = new Date(now()).toISOString();
        saveUsers(list.map((u) => (u.mustChangePassword && tempIssued(u) === null ? { ...u, tempIssuedAt: at } : u)));
      }
    } catch (e) { console.error('[accounts] the age of temporary passwords was not noted:', e.message); }
    // An office mailbox password kept as typed (mail.json from before it was sealed) is sealed once; see sealStoredPassword.
    try {
      const sealed = defaultMailer.sealStoredPassword(dir);
      if (sealed === 'sealed') console.log('[accounts] The office mailbox password in mail.json is now kept sealed (mail-key).');
      else if (sealed === 'no-key' || sealed === 'unreadable') console.error(`[accounts] The office mailbox password in mail.json was left as it is (${sealed}).`);
    } catch (e) { console.error('[accounts] The office mailbox password in mail.json was left as it is:', e.message); }
  }

  // ---- sessions ----
  function sessionsMap() {
    return { ...sessionsStore.read().sessions };
  }
  function saveSessions(map) {
    const t = now();
    Object.keys(map).forEach((k) => { if (map[k].expires <= t) delete map[k]; }); // drop expired ones
    sessionsStore.write({ sessions: map });
  }
  function currentSession(req) {
    const token = readCookie(req, SESSION_COOKIE);
    if (!/^[a-f0-9]{64}$/.test(token)) return null;
    const key = sha256(token);
    const s = sessionsMap()[key];
    if (!s || s.expires <= now()) return null;
    const user = findUser(s.userId);
    if (!user || user.disabled || user.role === 'student') return null; // version 1.1: student logins are switched off
    if (!agentOk(user)) return null; // answer 76: an agent that was stopped (Ended) logs nobody in
    return { key, session: s, user };
  }
  // Round 5: a request whose session is still there but whose agent was stopped (Ended) meanwhile is told so, not "log in again".
  function closedAgentSession(req) {
    const token = readCookie(req, SESSION_COOKIE);
    if (!/^[a-f0-9]{64}$/.test(token)) return false;
    const s = sessionsMap()[sha256(token)];
    if (!s || s.expires <= now()) return false;
    const user = findUser(s.userId);
    return Boolean(user && !user.disabled && user.role === 'agent' && !agentOk(user));
  }
  // The person behind a login that was checked earlier (a live update stream): their current account, or null once the
  // login has ended, expired, or the account was removed or disabled. Their role and teams are read afresh each time.
  function userForSessionKey(key) {
    const s = key && sessionsStore.read().sessions[key];
    if (!s || s.stage !== 'full' || s.expires <= now()) return null;
    const user = findUser(s.userId);
    return user && !user.disabled && user.role !== 'student' && agentOk(user) ? publicUser(user) : null;
  }
  function startSession(req, res, user, stage) {
    const token = crypto.randomBytes(32).toString('hex');
    const t = now();
    const map = sessionsMap();
    const old = currentSession(req);
    if (old) delete map[old.key]; // a pending login turning into a full one
    const ms = stage === 'full' ? SESSION_MS : PENDING_MS;
    map[sha256(token)] = {
      id: crypto.randomBytes(8).toString('hex'), // safe to show; the key is not
      userId: user.id,
      stage,
      created: t,
      lastSeen: t,
      expires: t + ms,
      device: describeDevice(req.headers['user-agent']),
      ip: clientIp(req),
    };
    saveSessions(map);
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${ms / 1000}; HttpOnly; SameSite=Strict`
      + (isHttps(req) ? '; Secure' : ''));
  }
  function endSessions(match) {
    const map = sessionsMap();
    let n = 0;
    Object.keys(map).forEach((k) => { if (match(map[k])) { delete map[k]; n += 1; } });
    if (n) saveSessions(map);
    return n;
  }
  const clearCookie = (res) => res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`);

  // A request a page on another website made the browser send. SameSite=Strict already keeps the
  // cookie off those; this refuses them outright as well.
  // Also refused: a request whose Origin names another website than the one it was sent to (older browsers send no Sec-Fetch-Site).
  // An Origin of "null" is refused too (the security review of 7 Dec 2026): a browser sends it from a page with no origin of its own, such
  // as a sandboxed frame another website puts on its page, so it hid exactly the request this check is for. The portal's own pages
  // always send their real origin.
  const otherOrigin = (req) => {
    const origin = String(req.headers.origin || '');
    if (!origin) return false;
    if (origin === 'null') return true;
    let host = '';
    try { host = new URL(origin).host.toLowerCase(); } catch (e) { return true; }
    const own = [req.headers.host, String(req.headers['x-forwarded-host'] || '').split(',')[0]].map((h) => String(h || '').trim().toLowerCase()).filter(Boolean);
    return !own.includes(host);
  };
  const crossSite = (req) => req.method !== 'GET' && req.method !== 'HEAD'
    && (String(req.headers['sec-fetch-site'] || '') === 'cross-site' || otherOrigin(req));

  // ---- the check every request goes through ----
  function requireAuth(req, res) {
    if (crossSite(req)) {
      sendJSON(res, 403, { error: 'Blocked: this request came from another website.' });
      return false;
    }
    const found = currentSession(req);
    if (found && found.session.stage === 'full') {
      req.user = publicUser(found.user);
      req.sessionId = found.session.id;
      req.sessionKey = found.key;
      if (writable && now() - found.session.lastSeen > LAST_SEEN_EVERY_MS) {
        const map = sessionsMap();
        if (map[found.key]) {
          map[found.key] = { ...map[found.key], lastSeen: now() };
          saveSessions(map);
        }
      }
      return true;
    }
    const wantsPage = req.method === 'GET' && String(req.headers.accept || '').includes('text/html');
    const closed = closedAgentSession(req);
    if (closed) {
      if (wantsPage) send(res, 302, '', { Location: '/login?closed=agent', 'Cache-Control': 'no-store' });
      else send(res, 401, JSON.stringify({ error: AGENT_ENDED, closed: true }), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Login-Closed': 'agent' });
      return false;
    }
    if (wantsPage) {
      // The login page never names the Incentive page, not even in its address (the owner: the login says nothing about incentives).
      const back = homePath(req);
      const hidden = /^\/(incentive|commission)(\/|$)/i.test(String(back));
      send(res, 302, '', { Location: hidden ? '/login' : '/login?next=' + encodeURIComponent(back), 'Cache-Control': 'no-store' });
    } else {
      // Round 5: a save sent after the login ended says plainly that nothing was saved (the session expired mid-form).
      sendJSON(res, 401, { error: req.method === 'GET' || req.method === 'HEAD' ? 'You are logged out. Please log in again.' : 'Not saved: you are logged out. Please log in again (reload the page), then try once more.' });
    }
    return false;
  }

  // ---- wrong-guess limits: per address and per account ----
  const ipFailures = new Map();
  const userFailures = new Map(); // one account from one address
  const accountFailures = new Map(); // one account from every address together
  // Addresses each account has logged in from, kept in memory only. Once the account-wide limit is reached, these still get in, so
  // someone guessing from many addresses cannot lock the real person (the owner's Admin included) out of their own account.
  const knownAddresses = new Map(); // username -> Map(address -> last login time)
  const rememberAddress = (username, ip) => {
    if (!ip) return;
    let m = knownAddresses.get(username);
    if (!m) { m = new Map(); knownAddresses.set(username, m); }
    m.delete(ip);
    m.set(ip, now());
    if (m.size > 20) m.delete(m.keys().next().value); // the oldest goes
  };
  // Also the addresses of the account's logins that are still open, so a restart does not forget them.
  const isKnownAddress = (user, username, ip) => {
    if (!ip) return false;
    if (knownAddresses.has(username) && knownAddresses.get(username).has(ip)) return true;
    if (!user) return false;
    const t = now();
    return Object.values(sessionsMap()).some((s) => s.userId === user.id && s.stage === 'full' && s.expires > t && s.ip === ip);
  };
  // Forgets the wrong tries and known addresses of an account (removed, or its username freed for someone new).
  const forgetFailures = (username) => {
    accountFailures.delete(username);
    knownAddresses.delete(username);
    userFailures.forEach((x, k) => { if (k.split('\n')[0] === username) userFailures.delete(k); });
  };
  function blocked(map, key, limit) {
    const f = map.get(key);
    if (!f) return false;
    if (now() - f.since > windowMs) { map.delete(key); return false; }
    return f.count >= limit;
  }
  function fail(map, key) {
    const f = map.get(key);
    if (f && now() - f.since <= windowMs) { f.count += 1; f.last = now(); }
    else map.set(key, { count: 1, since: now(), last: now() });
    if (map.size > 10000) map.forEach((x, k) => { if (now() - x.since > windowMs) map.delete(k); });
  }
  function unfail(map, key) {
    const f = map.get(key);
    if (f && f.count > 1) f.count -= 1;
    else map.delete(key);
  }
  const TOO_MANY = 'Too many wrong tries. Please wait 15 minutes and try again.';

  // ---- email (setup details for new people, test messages) ----
  // The mail server settings come from the server (see loadConfig in shared/mailer.js), never from a page.
  const emailSettings = () => defaultMailer.loadConfig(dir);
  function emailConfig() {
    const e = emailSettings();
    return e.host && e.port && e.from && e.pass ? e : null;
  }
  // The address this request came to, e.g. https://studentrecruit360.com/niec
  function detectedSiteUrl(req) {
    const host = /^[A-Za-z0-9.-]+(:\d+)?$/.test(String(req.headers.host || '')) ? req.headers.host : 'localhost';
    return require('../student-details/base-path').siteWithBase(`${isHttps(req) ? 'https' : 'http'}://${host}`);
  }
  // The address people open to log in: set in the email settings, else the address this request came to.
  const siteUrlFor = (req) => require('../student-details/base-path').siteWithBase(emailSettings().siteUrl) || detectedSiteUrl(req);
  // Emails a person their login details. status: sent | no-address | not-configured | failed.
  async function sendSetupEmail(req, user, temp, kind) {
    if (!user.email) return { status: 'no-address' };
    const cfg = emailConfig();
    if (!cfg) return { status: 'not-configured', to: user.email };
    const message = mailer.setupEmail({
      name: user.name, username: user.username, temporaryPassword: temp, access: accessLabel(user), siteUrl: siteUrlFor(req), kind,
      company: (() => { try { return String(companyName() || ''); } catch (e) { return ''; } })(),
    });
    try {
      await mailer.sendMail(cfg, { to: user.email, ...message });
      return { status: 'sent', to: user.email };
    } catch (e) {
      return { status: 'failed', to: user.email, error: e.message };
    }
  }
  // One line for the activity record (never includes the password).
  const mailNote = (m) => ({
    sent: `Emailed the login details to ${m.to}`,
    'no-address': 'No email address, so nothing was emailed',
    'not-configured': 'Email is not set up yet, so nothing was emailed',
    failed: `Could not email ${m.to}: ${m.error}`,
  }[m.status]);

  // ---- the login steps and Admin's pages (Student Details only) ----
  const ok = (res, extra = {}) => sendJSON(res, 200, { ok: true, ...extra });
  const bad = (res, status, error) => sendJSON(res, status, { error });

  // What the login page should show next for this browser.
  function loginState(req) {
    const found = currentSession(req);
    // No Admin can log in yet: first-time setup (unless this browser is in the middle of it).
    if (!hasReadyAdmin() && !(found && found.session.stage === 'setup')) return { stage: 'first-admin' };
    if (!found) return { stage: 'password' };
    const { session, user } = found;
    if (session.stage === 'full') return { stage: 'done' };
    if (session.stage === 'setup' && user.mustChangePassword) return { stage: 'new-password', name: user.name };
    return { stage: 'password' };
  }

  // Signs the person in fully once they have set their own password.
  function finishSetupIfDone(req, res, user) {
    if (user.mustChangePassword) return ok(res, loginState(req));
    if (user.role === 'admin') { try { fs.unlinkSync(setupCodeFile); } catch (e) { /* already gone */ } }
    user = updateUser(user.id, { lastLoginAt: new Date(now()).toISOString() });
    rememberAddress(user.username, clientIp(req));
    startSession(req, res, user, 'full');
    record(req, publicUser(user), 'Logged in', { note: 'after setting up their login' });
    return ok(res, { stage: 'done' });
  }

  function updateUser(id, change) {
    const list = users().map((u) => (u.id === id ? { ...u, ...change } : u));
    saveUsers(list);
    return list.find((u) => u.id === id);
  }

  const activeAdmins = (list) => list.filter((u) => u.role === 'admin' && !u.disabled);

  function adminView(u) {
    const map = sessionsMap();
    const devices = Object.values(map).filter((s) => s.userId === u.id && s.stage === 'full' && s.expires > now());
    return {
      ...publicUser(u),
      ...(u.role === 'student' ? { studentName: studentName(u.studentRow) || '(student not found on the sheet)' } : {}),
      ...(u.role === 'agent' ? { agentName: (() => { const c = u.agent ? agentCard(u.agent) : null; return c ? c.name : '(agent not found)'; })() } : {}),
      accessLabel: accessLabel(u),
      disabled: Boolean(u.disabled),
      ...(u.disabled && u.pausedReason ? { pausedReason: String(u.pausedReason), pausedAt: u.pausedAt || '' } : {}),
      mustChangePassword: Boolean(u.mustChangePassword),
      tempExpired: tempExpired(u),
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt || null,
      loggedInDevices: devices.length,
    };
  }

  // Returns true when it answered the request.
  async function handleApi(req, res, urlPath) {
    const method = req.method;
    if (!urlPath.startsWith('/api/login') && !urlPath.startsWith('/api/logout')
      && !urlPath.startsWith('/api/users') && !urlPath.startsWith('/api/sessions')
      && urlPath !== '/api/me') return false;
    if (crossSite(req)) { bad(res, 403, 'Blocked: this request came from another website.'); return true; }
    // A body too big or not JSON is answered as such: read as empty, it came back as "Wrong username or password".
    let raw = {};
    if (method === 'POST') {
      try { raw = await readJSONBody(req, 8192); } catch (e) {
        if (e.statusCode === 413) bad(res, 413, 'The request is too large.');
        else bad(res, 400, 'The request could not be read. Please reload the page and try again.');
        return true;
      }
    }
    const body = plainBody(raw);
    const ip = clientIp(req);

    // -- the login page --
    if (urlPath === '/api/login/state' && method === 'GET') { sendJSON(res, 200, loginState(req)); return true; }

    if (urlPath === '/api/login/first-admin' && method === 'POST') {
      if (hasReadyAdmin()) { bad(res, 409, 'The first Admin account already exists. Please log in.'); return true; }
      if (blocked(ipFailures, ip, maxFailures)) { bad(res, 429, TOO_MANY); return true; }
      const code = setupCode();
      const given = String(body.setupCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!code || !safeEqual(given, code.replace(/-/g, ''))) {
        fail(ipFailures, ip);
        record(req, null, 'Failed login', { note: 'wrong setup code for the first Admin account' });
        bad(res, 401, 'Wrong setup code.');
        return true;
      }
      const username = cleanUsername(body.username);
      const name = String(body.name || '').trim().slice(0, 60);
      if (!USERNAME_RULE.test(username)) { bad(res, 400, USERNAME_HELP); return true; }
      if (!name) { bad(res, 400, 'Please enter your name.'); return true; }
      const user = {
        id: crypto.randomBytes(8).toString('hex'), username, name, role: 'admin', departments: [],
        passwordHash: DUMMY_HASH, mustChangePassword: true,
        disabled: false, createdAt: new Date(now()).toISOString(),
      };
      // An earlier, unfinished setup is replaced (its account could never log in).
      // Only an earlier first Admin that never finished setup goes; nobody else's account is ever touched here.
      const unfinished = users().filter(neverFinished).map((u) => u.id);
      if (users().some((u) => !unfinished.includes(u.id) && u.username === username)) { bad(res, 409, 'That username is taken.'); return true; }
      endSessions((sess) => unfinished.includes(sess.userId));
      saveUsers([...users().filter((u) => !unfinished.includes(u.id)), user]);
      record(req, publicUser(user), 'Added user', { changes: [`Created the first Admin account: ${name} (${username})`] });
      startSession(req, res, user, 'setup');
      ok(res, { stage: 'new-password', name });
      return true;
    }

    if (urlPath === '/api/login' && method === 'POST') {
      const username = cleanUsername(body.username); // not case sensitive
      // The per-account limit counts wrong tries from each address separately, so a stranger guessing from one address cannot
      // lock the real person (the owner included) out from theirs. A much higher limit across all addresses still stops a spread-out guess.
      const userAtIp = username + '\n' + ip;
      if (blocked(ipFailures, ip, maxFailures) || blocked(userFailures, userAtIp, maxUserFailures)) {
        bad(res, 429, TOO_MANY);
        return true;
      }
      const user = users().find((u) => u.username === username);
      // Past the account-wide limit, an address this account has logged in from still gets in. Any other address gets one try per
      // `slowMs` for the whole account (counted from the last try let through): too slow for a spread-out guess to get anywhere, but
      // the real person on a new phone or network is not shut out for good.
      if (blocked(accountFailures, username, maxAccountFailures) && !isKnownAddress(user, username, ip)
        && now() - accountFailures.get(username).last < slowMs) {
        bad(res, 429, TOO_MANY);
        return true;
      }
      // Counted as a wrong try before the (slow) check, and taken back if it was right: tries sent all at once can't
      // all slip past the limit while the first ones are still being checked.
      fail(ipFailures, ip);
      fail(userFailures, userAtIp);
      fail(accountFailures, username);
      let pending = null;
      if (!user) { try { pending = pendingRegistration(username); } catch (e) { pending = null; } }
      const passOk = await verifyPasswordAsync(body.password || '', user ? user.passwordHash : (pending && pending.passwordHash) || DUMMY_HASH);
      if (!user && pending && passOk) {
        record(req, null, 'Failed login', { note: `agent registration "${username}" tried to log in before it was approved` });
        bad(res, 401, `Your registration of ${pending.company || 'your agency'} is waiting for NIEC's approval. You can log in with this username and password as soon as NIEC approves it.`);
        return true;
      }
      // Version 1.1 (the owner, 29 Nov 2026: no student access for now): a student's own login is refused like a disabled one; the
      // account itself is kept, so nothing is lost, and Admin can remove it on Users.
      const off = Boolean(user && (user.disabled || user.role === 'student' || !agentOk(user)));
      // A login paused by the reading limit (security S1) is told so, once the password is right, so the person asks Admin.
      if (user && passOk && user.disabled && user.pausedReason && user.role !== 'student') {
        record(req, publicUser(user), 'Failed login', { note: `paused account "${user.username}" tried to log in (${user.pausedReason})` });
        bad(res, 403, 'Your login is paused because it opened far more students than usual. Ask Admin to turn it back on (Users).');
        return true;
      }
      // Round 5 of the agent portal: an agent's login with the right password is told plainly why it cannot log in (its agency was
      // stopped on Partners, or its owner turned this login off), never "Wrong username or password", which sent it round in circles.
      const agentClosed = user && passOk && user.role === 'agent' ? (!agentOk(user) ? AGENT_ENDED : user.disabled ? AGENT_OFF : '') : '';
      if (!user || !passOk || off) {
        record(req, user && !off ? publicUser(user) : null, 'Failed login', {
          // The typed name is only written down when it is a real account: a password typed into the name box must never reach the record.
          note: user && user.role === 'student' ? `student login "${user.username}" tried to log in (student access is switched off)` : user && !user.disabled && !agentOk(user) ? `agent login "${user.username}" tried to log in (its agent is stopped or removed)` : user && user.disabled ? `disabled account "${user.username}" tried to log in` : user ? 'wrong password' : 'wrong username or password',
        });
        bad(res, 401, agentClosed || 'Wrong username or password.');
        return true;
      }
      unfail(ipFailures, ip);
      unfail(userFailures, userAtIp);
      unfail(accountFailures, username);
      // An automated browser says so itself (navigator.webdriver, sent by the login page as `auto`): refused, recorded, Admin told.
      // The owner's checker (6 Dec 2026): a browser that carries the secret checker key is let in, and its login is written down as such.
      const checker = body.auto === true && checkerKeyOk(req, checkerKey());
      if (body.auto === true && blockAutomation() && !checker) {
        record(req, publicUser(user), 'Failed login', { note: 'an automated browser (a script or an AI tool) tried to log in' });
        try { onAutomation(req, publicUser(user)); } catch (e) { /* telling Admin is not essential to the refusal */ }
        bad(res, 403, 'This browser is driven by a program, so it cannot log in. Open the portal in Chrome, Edge or Safari as usual.');
        return true;
      }
      if (user.mustChangePassword && tempExpired(user)) {
        record(req, publicUser(user), 'Failed login', { note: 'temporary password expired (older than 72 hours)' });
        bad(res, 401, 'This temporary password has expired. Ask Admin for a new one.');
        return true;
      }
      // A temporary password with no age yet (given while the server was running on the older code, or by an older reset script)
      // counts from now.
      if (user.mustChangePassword && tempIssued(user) === null) updateUser(user.id, { tempIssuedAt: new Date(now()).toISOString() });
      rememberAddress(username, ip);
      if (!user.mustChangePassword) {
        const updated = updateUser(user.id, { lastLoginAt: new Date(now()).toISOString() });
        startSession(req, res, updated, 'full');
        record(req, publicUser(updated), 'Logged in', checker ? { note: "the owner's automated checker (it carried the checker key)" } : undefined);
        sendJSON(res, 200, { ok: true, stage: 'done', name: user.name });
        return true;
      }
      // A temporary password (new person, or Admin reset it): they choose their own next.
      startSession(req, res, user, 'setup');
      sendJSON(res, 200, { ok: true, stage: 'new-password', name: user.name });
      return true;
    }

    if (urlPath === '/api/login/new-password' && method === 'POST') {
      const found = currentSession(req);
      // A setup login only sets the first password once: a second device that logged in with the same temporary password
      // cannot later replace the password the person already chose.
      if (!found || found.session.stage !== 'setup' || !found.user.mustChangePassword) { bad(res, 401, 'Please start again with your username and password.'); return true; }
      const company = (() => { try { return String(companyName() || ''); } catch (e) { return ''; } })();
      const problem = passwordProblem(body.password, { username: found.user.username, company });
      if (problem) { bad(res, 400, problem); return true; }
      if (await verifyPasswordAsync(body.password, found.user.passwordHash)) { bad(res, 400, 'Please choose a new password, not the temporary one.'); return true; }
      const updated = updateUser(found.user.id, { passwordHash: hashPassword(body.password), mustChangePassword: false, tempIssuedAt: undefined });
      if (!updated) { bad(res, 401, 'Please start again with your username and password.'); return true; } // removed while this was being checked
      record(req, publicUser(updated), 'Set their own password');
      endSessions((s) => s.userId === found.user.id && s.id !== found.session.id); // any other login made with the temporary password
      finishSetupIfDone(req, res, updated);
      return true;
    }

    if (urlPath === '/api/logout' && method === 'POST') {
      const found = currentSession(req);
      if (found) {
        endSessions((s) => s.id === found.session.id);
        if (found.session.stage === 'full') record(req, publicUser(found.user), 'Logged out');
      }
      clearCookie(res);
      ok(res);
      return true;
    }

    // -- everything below needs a full login --
    if (!requireAuth(req, res)) return true;
    if (urlPath === '/api/me' && method === 'GET') { sendJSON(res, 200, bdOn() && (req.user.role === 'admin' || req.user.role === 'manager') ? { ...req.user, bdOn: true } : req.user); return true; }
    // Users and the devices logged in: Admin, and the Manager (version 1.6, the owner, 4 Dec 2026, answer 35: Admin's rights everywhere).
    // One limit for the Manager: an Admin account (its access, its password, its lock and its devices) stays Admin's own.
    if (req.user.role !== 'admin' && req.user.role !== 'manager') { bad(res, 403, 'Only Admin can do this.'); return true; }
    const managerOnAdmin = (target) => req.user.role !== 'admin' && Boolean(target) && target.role === 'admin';

    if (urlPath === '/api/users' && method === 'GET') {
      sendJSON(res, 200, users().map(adminView));
      return true;
    }

    // A note and a task belong to whoever wrote or gave them by the name they were written with (portal-api.js: a note is removed, a task
    // changed or removed, by whoever wrote or gave it). Two accounts with one name would each remove the other's (the rights review of
    // 7 Dec 2026), and the name Student Recruit 360 writes its own lines with is nobody's. So a name is one person's only.
    // Compared as shared/agent-names.js nameKey does (NFKC, no zero-width characters, every space a plain one), so "Asha\u200b Demo" is
    // not a second "Asha Demo" (the security review, 10 Dec 2026).
    const nameKey = AgentNames.nameKey;
    const nameClash = (name, exceptId = '') => {
      if (nameKey(name).startsWith('student recruit 360')) return 'That name is the one Student Recruit 360 writes its own notes with. Please use the person\'s own name.';
      const other = users().find((u) => u.id !== exceptId && nameKey(u.name) === nameKey(name));
      return other ? `${other.username} already has the name "${other.name}". Add something to tell them apart (for example a surname or the branch), so their notes and tasks stay their own.` : '';
    };
    if (urlPath === '/api/users' && method === 'POST') {
      const username = cleanUsername(body.username);
      const name = String(body.name || '').trim().slice(0, 60);
      const email = cleanEmail(body.email);
      if (!USERNAME_RULE.test(username)) { bad(res, 400, USERNAME_HELP); return true; }
      if (!name) { bad(res, 400, "Please enter the person's name."); return true; }
      if (email === null) { bad(res, 400, 'That email address does not look right.'); return true; }
      const access = parseAccess(body, { agentCard });
      if (access.error) { bad(res, 400, access.error); return true; }
      if (users().some((u) => u.username === username)) { bad(res, 409, 'That username is already taken.'); return true; }
      const clash = nameClash(name);
      if (clash) { bad(res, 409, clash); return true; }
      const temp = temporaryPassword();
      const user = {
        id: crypto.randomBytes(8).toString('hex'), username, name, email, role: access.role, departments: access.departments,
        taskTeam: cleanTaskTeam(body.taskTeam, access.departments), ...(access.studentRow ? { studentRow: access.studentRow } : {}),
        ...(access.role === 'agent' ? { agent: access.agent, agentOwner: access.agentOwner } : {}),
        passwordHash: hashPassword(temp), mustChangePassword: true, tempIssuedAt: new Date(now()).toISOString(),
        disabled: false, createdAt: new Date(now()).toISOString(),
      };
      saveUsers([...users(), user]);
      const mail = await sendSetupEmail(req, user, temp, 'new');
      record(req, req.user, 'Added user', { changes: [`Added ${name} (${username}) as ${accessLabel(user)}`, mailNote(mail)] });
      // The temporary password is shown to Admin only when it could not be emailed.
      sendJSON(res, 200, { user: adminView(user), email: mail, ...(mail.status === 'sent' ? {} : { temporaryPassword: temp }) });
      return true;
    }

    const userMatch = urlPath.match(/^\/api\/users\/([a-f0-9]{16})$/);
    if (userMatch && method === 'POST') {
      const target = findUser(userMatch[1]);
      if (!target) { bad(res, 404, 'No such person.'); return true; }
      const list = users();
      const self = target.id === req.user.id;
      const who = `${target.name} (${target.username})`;
      const action = String(body.action || '');
      const endAll = () => endSessions((s) => s.userId === target.id);
      if (managerOnAdmin(target)) { bad(res, 403, 'Only Admin changes, locks or removes an Admin account or its password.'); return true; }

      if (action === 'disable') {
        if (self) { bad(res, 400, "You can't disable your own account."); return true; }
        if (target.role === 'admin' && activeAdmins(list).length <= 1) { bad(res, 400, 'At least one Admin has to stay active.'); return true; }
        updateUser(target.id, { disabled: true });
        const n = endAll();
        record(req, req.user, 'Disabled user', { changes: [`Disabled ${who}; logged out of ${n} device${n === 1 ? '' : 's'}`] });
      } else if (action === 'remove') {
        // Takes the person off completely: their login is deleted, so their username and password no longer
        // work, and every device they were logged in on is ended. The record of what they did stays.
        if (self) { bad(res, 400, "You can't remove your own account."); return true; }
        if (target.role === 'admin') { bad(res, 400, "The Admin account can't be removed."); return true; }
        const n = endAll();
        saveUsers(list.filter((u) => u.id !== target.id));
        forgetFailures(target.username);
        record(req, req.user, 'Removed user', { changes: [`Removed ${who} (${accessLabel(target)}); logged out of ${n} device${n === 1 ? '' : 's'}`] });
      } else if (action === 'enable') {
        updateUser(target.id, { disabled: false, pausedReason: undefined, pausedAt: undefined });
        record(req, req.user, 'Enabled user', { changes: [`Enabled ${who}${target.pausedReason ? ` (it was paused: ${target.pausedReason})` : ''}`] });
      } else if (action === 'reset-password') {
        if (self) { bad(res, 400, 'To change your own password, use the reset-login script on the server.'); return true; }
        const temp = temporaryPassword();
        const updated = updateUser(target.id, { passwordHash: hashPassword(temp), mustChangePassword: true, tempIssuedAt: new Date(now()).toISOString() });
        endAll();
        const mail = await sendSetupEmail(req, updated, temp, 'reset');
        record(req, req.user, 'Reset password', { changes: [`Gave ${who} a new temporary password and logged them out`, mailNote(mail)] });
        sendJSON(res, 200, { ok: true, email: mail, ...(mail.status === 'sent' ? {} : { temporaryPassword: temp }) });
        return true;
      } else if (action === 'update-person') {
        // Name, email and access. The Admin account keeps its access (and is the only one with it).
        const change = {};
        const notes = [];
        if (body.name !== undefined) {
          if (typeof body.name !== 'string') { bad(res, 400, "Please enter the person's name."); return true; }
          const name = String(body.name || '').trim().slice(0, 60);
          if (!name) { bad(res, 400, "Please enter the person's name."); return true; }
          if (name !== target.name) {
            const clash = nameClash(name, target.id);
            if (clash) { bad(res, 409, clash); return true; }
            change.name = name; notes.push(`name to ${name}`);
          }
        }
        if (body.email !== undefined) {
          const email = cleanEmail(body.email);
          if (email === null) { bad(res, 400, 'That email address does not look right.'); return true; }
          if (email !== (target.email || '')) { change.email = email; notes.push(`email to ${email || 'none'}`); }
        }
        if (body.role !== undefined || body.departments !== undefined) {
          if (target.role === 'admin') { bad(res, 400, "The Admin account's access can't be changed."); return true; }
          const access = parseAccess(body, { agentCard });
          if (access.error) { bad(res, 400, access.error); return true; }
          const next = { ...target, ...access };
          // An agent's login (answer 76): another agent card is a change of access too, though the words stay "Agent owner".
          const otherAgent = access.role === 'agent' && target.role === 'agent' && access.agent !== target.agent;
          if (accessLabel(next) !== accessLabel(target) || otherAgent) {
            Object.assign(change, access);
            if (access.role !== 'agent' && target.role === 'agent') Object.assign(change, { agent: undefined, agentOwner: undefined });
            notes.push(`access from ${accessLabel(target)} to ${accessLabel(next)}${access.role === 'agent' ? ` of ${(agentCard(access.agent) || {}).name || 'an agent'}` : ''}`);
            if (otherAgent && !change.role) change.role = 'agent'; // so every login of theirs ends below
          }
          else if (access.studentRow && access.studentRow !== target.studentRow) { change.studentRow = access.studentRow; notes.push('the student this login is for'); }
          if (access.role !== 'student' && target.studentRow) change.studentRow = '';
        }
        if (body.taskTeam !== undefined || change.departments) {
          // Whose tasks they get: kept only while it is one of their teams and they are in more than one.
          const depts = change.departments || target.departments || [];
          const taskTeam = cleanTaskTeam(body.taskTeam !== undefined ? body.taskTeam : target.taskTeam, depts);
          if (taskTeam !== cleanTaskTeam(target.taskTeam, target.departments || [])) {
            change.taskTeam = taskTeam;
            notes.push(taskTeam ? `gets the tasks of ${DEPARTMENTS[taskTeam] || taskTeam} only` : 'gets the tasks of all their teams');
          }
        }
        if (notes.length) {
          updateUser(target.id, change);
          if (change.role) endAll(); // their pages pick up the new access when they log in again
          record(req, req.user, change.role ? 'Changed access' : 'Updated person', { changes: [`Changed ${who}: ${notes.join(', ')}`] });
        }
      } else if (action === 'logout-everywhere') {
        const n = endAll();
        record(req, req.user, 'Ended sessions', { changes: [`Logged ${who} out of ${n} device${n === 1 ? '' : 's'}`] });
      } else {
        bad(res, 400, 'Unknown action.');
        return true;
      }
      ok(res);
      return true;
    }

    if (urlPath === '/api/sessions' && method === 'GET') {
      const byId = new Map(users().map((u) => [u.id, u]));
      const list = Object.values(sessionsMap())
        .filter((s) => s.stage === 'full' && s.expires > now() && byId.has(s.userId))
        .map((s) => ({
          id: s.id, user: publicUser(byId.get(s.userId)).label, device: s.device, ip: s.ip,
          created: new Date(s.created).toISOString(), lastSeen: new Date(s.lastSeen).toISOString(),
          expires: new Date(s.expires).toISOString(), current: s.id === req.sessionId,
          // Version 1.6 (full check, admin 8): the Manager is not offered Log out on an Admin account's device (refused below).
          ...(managerOnAdmin(byId.get(s.userId)) ? { adminOwn: true } : {}),
        }))
        .sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
      sendJSON(res, 200, list);
      return true;
    }

    const sessionMatch = urlPath.match(/^\/api\/sessions\/([a-f0-9]{16})\/end$/);
    if (sessionMatch && method === 'POST') {
      const owner = (Object.values(sessionsMap()).find((s) => s.id === sessionMatch[1]) || {}).userId;
      if (managerOnAdmin(findUser(owner))) { bad(res, 403, 'Only Admin logs an Admin account out.'); return true; }
      const n = endSessions((s) => s.id === sessionMatch[1]);
      if (n) record(req, req.user, 'Ended sessions', { changes: ['Logged one device out'] });
      ok(res);
      return true;
    }

    if (urlPath === '/api/sessions/end-others' && method === 'POST') {
      // The Manager logs everyone else out but Admin (an Admin account stays Admin's own).
      const n = endSessions((s) => s.id !== req.sessionId && !managerOnAdmin(findUser(s.userId)));
      record(req, req.user, 'Ended sessions', { changes: [`Logged everyone else out (${n} device${n === 1 ? '' : 's'})`] });
      ok(res);
      return true;
    }

    bad(res, 404, 'Not found');
    return true;
  }

  // The people with a login that works, by name (for the Counselor box on a student card). Nothing private is in it.
  // Also their teams and their own team, so a task given to a team can say exactly who gets it (no email, no password).
  const people = () => users().filter((u) => !u.disabled).map((u) => ({ name: u.name, access: accessLabel(u), role: u.role, departments: u.departments || [], taskTeam: cleanTaskTeam(u.taskTeam, u.departments || []) }));
  // A person in two or more teams chooses their own team themselves on Today when Admin has not (the owner, 15 Nov 2026): it only
  // decides whose tasks and work list come to them, never what they may see or change. Admin can change it later in Users.
  function setOwnTeam(req, team) {
    const me = users().find((u) => u.id === (req.user && req.user.id));
    if (!me || me.role === 'admin') return { error: 'Not for this account.' };
    const t = cleanTaskTeam(team, me.departments || []);
    if (!t) return { error: 'Choose one of your teams.' };
    updateUser(me.id, { taskTeam: t });
    record(req, req.user, 'Updated person', { changes: [`${me.name} chose their own team: ${DEPARTMENTS[t] || t}`] });
    return { taskTeam: t };
  }

  // ---- An agent's logins (answer 76, the owner, 10 Dec 2026) ----
  // A name is one person's only (notes and tasks belong to whoever wrote them by name): the same rule as Users.
  // The security review (10 Dec 2026): names are compared after NFKC, without zero-width characters and with every space a plain one, and
  // an agent's login never takes a team's name ("Admin", "Application Team", a branch, "Student Recruit 360"): it would pass as NIEC's.
  const sameName = (a, b) => AgentNames.nameKey(a) === AgentNames.nameKey(b);
  const nameTaken = (name, exceptId = '') => AgentNames.nameKey(name).startsWith('student recruit 360') || users().some((u) => u.id !== exceptId && sameName(u.name, name));
  const usernameTaken = (username) => users().some((u) => u.username === cleanUsername(username));
  // The owner's login, made when Admin, the Manager or Business Development approves a registration (agent-portal.js). The password is
  // the one the owner chose when registering (only its hash was kept). { user } or { error }.
  function createAgentOwner({ username, name, email, passwordHash, agent, secondOwner = false }) {
    const u = cleanUsername(username);
    if (!USERNAME_RULE.test(u)) return { error: USERNAME_HELP };
    if (usernameTaken(u)) return { error: `The username "${u}" is already taken. Refuse this request and ask the agent to register again with another username.` };
    if (!/^[a-f0-9]{12}$/.test(String(agent || '')) || !agentCard(agent)) return { error: 'That agent is not on Partners > Agents.' };
    if (!/^scrypt\$/.test(String(passwordHash || ''))) return { error: 'The password of this request is missing. Ask the agent to register again.' };
    // One owner per agent unless Admin chose a second owner explicitly (the security review: a registration never takes over an agent).
    if (!secondOwner && users().some((x) => x.role === 'agent' && x.agent === agent && x.agentOwner === true)) return { error: `${agentCard(agent).name} already has an owner's login. Add a second owner only if this person really is one.` };
    if (AgentNames.reservedPersonName(name)) return { error: AgentNames.PERSON_REFUSAL(name) };
    let shown = String(name || '').normalize('NFKC').replace(/\p{Cf}+/gu, '').replace(/\s+/gu, ' ').trim().slice(0, 60);
    if (nameTaken(shown)) shown = `${shown} (${agentCard(agent).name})`.slice(0, 60);
    if (!shown || nameTaken(shown)) return { error: `Someone already has the name "${String(name || '').trim()}". Refuse this request and ask the agent to register again with a fuller name.` };
    const user = {
      id: crypto.randomBytes(8).toString('hex'), username: u, name: shown, email: cleanEmail(email) || '', role: 'agent', departments: [], agent, agentOwner: true,
      passwordHash, mustChangePassword: false, disabled: false, createdAt: new Date(now()).toISOString(),
    };
    saveUsers([...users(), user]);
    return { user: publicUser(user) };
  }
  // The logins of one agent card (Admin's agent panel and the owner's My team): never a password or its hash.
  const agentLogins = (agent) => users().filter((u) => u.role === 'agent' && u.agent === agent).map((u) => ({
    id: u.id, name: u.name, username: u.username, email: u.email || '', owner: u.agentOwner === true, disabled: Boolean(u.disabled),
    notSetUp: Boolean(u.mustChangePassword), lastLoginAt: u.lastLoginAt || null,
  }));
  // My team (answer 76.3): the agent's owner adds its own team members and turns them off or on, or gives one a new temporary password.
  // Only the owner, only within its own agent, never another owner; every step is written in Activity. Members see the students and
  // make requests; the commission and the agreement stay the owner's (agent-portal.js).
  // Round 18: the "already taken" answers of My team per agent and day (handleAgentTeam), in memory, started again each day.
  const teamTaken = new Map();
  const TEAM_TAKEN_PER_DAY = 10;
  async function handleAgentTeam(req, res, urlPath) {
    if (urlPath !== '/api/agent/team' && !/^\/api\/agent\/team\/[a-f0-9]{16}$/.test(urlPath)) return false;
    const me = req.user && users().find((u) => u.id === req.user.id);
    if (!me || me.role !== 'agent' || me.agentOwner !== true || !me.agent) { bad(res, 403, "Only the agent's owner manages its team."); return true; }
    const card = agentCard(me.agent);
    if (!card) { bad(res, 403, 'Your company is not set up yet. Please contact your account manager at NIEC.'); return true; }
    if (req.method === 'GET' && urlPath === '/api/agent/team') { sendJSON(res, 200, { team: agentLogins(me.agent), me: me.id, agent: card.name }); return true; }
    if (req.method !== 'POST') { bad(res, 405, 'Method not allowed'); return true; }
    let raw = {};
    try { raw = await readJSONBody(req, 8192); } catch (e) { bad(res, e.statusCode || 400, e.message); return true; }
    const body = plainBody(raw || {});
    if (urlPath === '/api/agent/team') {
      const username = cleanUsername(body.username);
      const name = String(body.name || '').normalize('NFKC').replace(/\p{Cf}+/gu, '').replace(/\s+/gu, ' ').trim().slice(0, 60);
      const email = cleanEmail(body.email);
      if (!name) { bad(res, 400, "Please enter the person's name."); return true; }
      if (AgentNames.reservedPersonName(name)) { bad(res, 409, AgentNames.PERSON_REFUSAL(name)); return true; }
      if (!USERNAME_RULE.test(username)) { bad(res, 400, USERNAME_HELP); return true; }
      if (email === null) { bad(res, 400, 'That email address does not look right.'); return true; }
      // Round 18 (11 Dec 2026): "already taken" tells an outside company whether a username or a person's name is NIEC's, so an agent
      // has a few such answers a day (enough for a real typo, never to list NIEC's logins and staff names); then 429 until tomorrow.
      const takenKey = `${new Date(now()).toISOString().slice(0, 10)}|${me.agent}`;
      for (const k of teamTaken.keys()) if (!k.startsWith(takenKey.slice(0, 11))) teamTaken.delete(k);
      if ((teamTaken.get(takenKey) || 0) >= TEAM_TAKEN_PER_DAY) { bad(res, 429, 'Too many names or usernames already taken today. Try again tomorrow or ask NIEC.'); return true; }
      const taken = (words) => { teamTaken.set(takenKey, (teamTaken.get(takenKey) || 0) + 1); bad(res, 409, words); return true; };
      if (usernameTaken(username)) return taken('That username is already taken. Choose another one.');
      if (nameTaken(name)) return taken(`Someone already has the name "${name}". Add a surname or something to tell them apart.`);
      if (agentLogins(me.agent).length >= 30) { bad(res, 400, 'Your team already has 30 logins, the most allowed. Turn one off or ask NIEC.'); return true; }
      const temp = temporaryPassword();
      const user = {
        id: crypto.randomBytes(8).toString('hex'), username, name, email, role: 'agent', departments: [], agent: me.agent, agentOwner: false,
        passwordHash: hashPassword(temp), mustChangePassword: true, tempIssuedAt: new Date(now()).toISOString(), disabled: false, createdAt: new Date(now()).toISOString(),
      };
      saveUsers([...users(), user]);
      const mail = await sendSetupEmail(req, user, temp, 'new');
      record(req, req.user, 'Added user', { app: 'My team (agent)', changes: [`${me.name} added ${name} (${username}) to the team of the agent ${card.name}`, mailNote(mail)] });
      sendJSON(res, 200, { ok: true, team: agentLogins(me.agent), email: mail, ...(mail.status === 'sent' ? {} : { temporaryPassword: temp }) });
      return true;
    }
    const target = findUser(urlPath.split('/').pop());
    if (!target || target.role !== 'agent' || target.agent !== me.agent) { bad(res, 404, 'No such person in your team.'); return true; }
    if (target.id === me.id || target.agentOwner) { bad(res, 403, "The owner's own login is changed by NIEC only."); return true; }
    const who = `${target.name} (${target.username})`;
    const action = String(body.action || '');
    if (action === 'disable' || action === 'enable') {
      updateUser(target.id, { disabled: action === 'disable' });
      const n = action === 'disable' ? endSessions((s) => s.userId === target.id) : 0;
      record(req, req.user, action === 'disable' ? 'Disabled user' : 'Enabled user', { app: 'My team (agent)', changes: [`${me.name} ${action === 'disable' ? `turned off the login of ${who}; logged out of ${n} device${n === 1 ? '' : 's'}` : `turned the login of ${who} back on`} (agent ${card.name})`] });
      sendJSON(res, 200, { ok: true, team: agentLogins(me.agent) });
      return true;
    }
    if (action === 'reset-password') {
      const temp = temporaryPassword();
      const updated = updateUser(target.id, { passwordHash: hashPassword(temp), mustChangePassword: true, tempIssuedAt: new Date(now()).toISOString() });
      endSessions((s) => s.userId === target.id);
      const mail = await sendSetupEmail(req, updated, temp, 'reset');
      record(req, req.user, 'Reset password', { app: 'My team (agent)', changes: [`${me.name} gave ${who} a new temporary password (agent ${card.name})`, mailNote(mail)] });
      sendJSON(res, 200, { ok: true, team: agentLogins(me.agent), email: mail, ...(mail.status === 'sent' ? {} : { temporaryPassword: temp }) });
      return true;
    }
    bad(res, 400, 'Unknown action.');
    return true;
  }
  // The enabled account with this username, as the pages see it, or null (the Claude connector sends as this person, NIEC_ADVISOR_SEND_AS).
  const userByUsername = (name) => { const u = users().find((x) => x.username === String(name || '').trim().toLowerCase() || x.username === String(name || '').trim()); return u && !u.disabled ? publicUser(u) : null; };
  // The owner, 20 Nov 2026: the student logins of before (Universities only) are deleted, once. A student's login is now for the
  // student's own portal (applications, progress, mock interviews), created again by Admin in Users. Every device they were logged in
  // on is ended. Returns the names removed.
  function removeStudentLogins() {
    const gone = users().filter((u) => u.role === 'student');
    if (!gone.length) return [];
    gone.forEach((u) => { endSessions((x) => x.userId === u.id); forgetFailures(u.username); });
    saveUsers(users().filter((u) => u.role !== 'student'));
    return gone.map((u) => `${u.name} (${u.username})`);
  }
  // Whether this browser is already fully logged in (the login page then sends it on at once instead of an empty card).
  const loggedIn = (req) => loginState(req).stage === 'done';
  // Security S1 (the owner, 5 Dec 2026): a login that read far more students than a person could is paused: it is disabled with the
  // reason, logged out everywhere and written in Activity. Admin turns it back on (Users, Enable). Never Admin or the Manager.
  function pauseUser(userId, reason) {
    const u = users().find((x) => x.id === userId);
    if (!u || u.disabled || u.role === 'admin' || u.role === 'manager') return false;
    updateUser(u.id, { disabled: true, pausedReason: String(reason || 'reading limit').slice(0, 200), pausedAt: new Date(now()).toISOString() });
    const n = endSessions((s) => s.userId === u.id);
    record({ headers: {}, socket: {} }, { id: 'system', label: 'Student Recruit 360 (automatic)' }, 'Paused user', { changes: [`Paused ${u.name} (${u.username}): ${reason}; logged out of ${n} device${n === 1 ? '' : 's'}. Admin turns it back on in Users.`] });
    return true;
  }
  // Security S6: a page found itself in an automated browser after login: that login is ended (only this device).
  function endSessionOf(req) {
    const s = currentSession(req);
    if (!s) return 0;
    const map = sessionsMap();
    if (!map[s.key]) return 0;
    delete map[s.key];
    saveSessions(map);
    return 1;
  }
  return { requireAuth, loggedIn, handleApi, emailConfig, userForSessionKey, people, setOwnTeam, userByUsername, removeStudentLogins, pauseUser, endSessionOf, createAgentOwner, agentLogins, handleAgentTeam, usernameTaken, endSessionsOfAgent: (agent) => endSessions((s) => { const u = findUser(s.userId); return Boolean(u && u.role === 'agent' && u.agent === agent); }) };
}

module.exports = {
  DEPARTMENTS,
  accessLabel,
  parseAccess,
  normalizeUser,
  createAccounts,
  checkerKeyOk,
  hashPassword,
  verifyPassword,
  passwordProblem,
};
