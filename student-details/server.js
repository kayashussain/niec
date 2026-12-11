const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
// Version 1.0: settled before the rest of the system is loaded. A second copy the host starts beside a running one only passes
// requests on (one-writer.js), so it no longer reads every part of the system first (it answers in a fraction of the time).
const PORT = process.env.PORT || 4173;
// When this copy started and how long it took to be ready (shown by /healthz, version 1.0).
const STARTED_AT = new Date(Date.now() - Math.round(process.uptime() * 1000)).toISOString();
let READY_MS = null;
const ROOT = __dirname;
// DATA_DIR lets a host's persistent disk (mounted anywhere) hold data.json instead of
// the app folder itself. Unset locally, so local behavior is unchanged.
const DATA_DIR = process.env.STUDENT_DETAILS_DATA_DIR || ROOT;
// Never an empty portal because the data folder setting was lost or mistyped (version-guard.js).
const versionGuard = require('./version-guard');
const DATA_MARKER = path.join(ROOT, '.data-folder');
const wrongFolder = versionGuard.wrongDataFolder({ dataDir: DATA_DIR, markerFile: DATA_MARKER });
if (wrongFolder) { console.error('[startup] not started:', wrongFolder); process.exit(1); }
// One copy of the server per data folder (instance-lock.js): a second copy would overwrite the first one's saves, so it refuses to start.
const instanceLock = require('./instance-lock').acquire(DATA_DIR);
if (instanceLock.error) {
  // A second copy the host started beside a running one holds and writes nothing: it passes each request to that one (one-writer.js).
  if (!instanceLock.running) { console.error('[startup]', instanceLock.error); process.exit(1); }
  console.log('[startup] Another copy is running on this data folder, so this one only passes requests to it.');
  require('./one-writer').passOn(DATA_DIR).listen(PORT, process.env.HOST || undefined);
  return;
}
setInterval(instanceLock.beat, require('./instance-lock').BEAT_MS).unref();
process.on('exit', instanceLock.release);
const {
  sendJSON, send, compressedOnce, SECURITY_HEADERS, createActivityLog, createStaticServer, SHARED_FILES, PUBLIC_SHARED, readJSONBody, readRawBody,
  writeFileAtomic, writeFileAtomicAsync, snapshotDaily, dailyCopies, readDailyCopy, localDate, clientIp, stopBackgroundWork,
} = require('../shared/server-utils');
const { createAccounts, checkerKeyOk } = require('../shared/accounts');
const { applyPatch, snapshot: snapshotOf, diff: diffOf } = require('../shared/patch');
const {
  isAdmin, hasAdminRights, isManager, isStudent, isReadOnly, teamOf, viewKey, viewFor, sheetViewFor, browsesAll, worksOn, inView, seesRow, teamChanges, canEdit, canColor, canDelete, checkMove, movesEveryStage, newestSheet, STATUS,
  rowProblem, addProblem, LEFT_STAGES,
} = require('../shared/teams');
const { buildDashboard } = require('./dashboard-stats');
const caps = require('./caps'); // answer 86: proper capitals on every save
const { createFacts, viewFacts, clean: cleanFact, partnerLogos } = require('./facts');
const { createDirect, viewDirect, MAX_FILE_BYTES, fileWords } = require('./direct');
const { createOffsite, settingsFrom } = require('./offsite');
const freshStart = require('./fresh-start');
const { createBackups, ID: BACKUP_ID, HOUR: BACKUP_HOUR, KEEP_DAYS } = require('./backups');
const { createAdvisorMcp } = require('./advisor-mcp');
const { createAdvisorWrite } = require('./advisor-write');
const { advancesByName } = require('../counselor-incentive/advances');
const { uniqueNames } = require('../counselor-incentive/incentive-data');
const { createIncentive } = require('../counselor-incentive/incentive');
const { createIncentiveLock } = require('../shared/incentive-lock');
const {
  blankWorkbook, ensureRowIds, migrateWorkbook, isValidWorkbook, mergeWorkbooks, cellClashes, createHistory, describeChanges,
} = require('./workbook');
const { createCards, ROW_ID } = require('./cards');
const { createMessages } = require('./messages');
const { createCourseLinks, linkKey, bareCourse } = require('./course-index');
const IntakeWindow = require('./intake-window'); // the seasons Universities offers to choose from (version 1.6)
const { createCourseFinder } = require('./course-finder');
const { createCourseWatch } = require('./course-watch');
const { createPlanning } = require('./planning');
const { createSourceOptions } = require('./source-options');
const CardFields = require('./card-fields');
const { createB2b } = require('./b2b');
const { createApplyThrough } = require('./apply-through');
const { createMockBookings } = require('./mock-bookings');
const { createMockGuidelines } = require('./mock-guidelines');
const { createMockTeamApi, bookingsAccess, guidelinesAccess } = require('./mock-team-api');
const { createPortalApi } = require('./portal-api');
const { createPush } = require('./push');
const { createCourseSitemaps } = require('./course-sitemap');
const { createNavitasToolkit } = require('./navitas-toolkit');
const { createPartnerRefresh } = require('./partner-refresh');
const { createSicReader } = require('./sic-reader'); // Study Info Centre, connected by Admin (answer 99)
const { createSicRefresh } = require('./sic-refresh'); // its weekly reading into Universities (answer 99)
const Readings = require('./readings-health');
const { studentFrom, checkLevel, rulesFromPage, ourLevel: eligLevel } = require('./eligibility');
const FP = require('./fact-present'); // a university page's courses and requirements, as the page shows them
const Levels = require('./levels'); // the course levels, one vocabulary (version 1.6, D1)
const { siteWithBase } = require('./base-path'); // a link in an email names the folder the portal runs under (night review 8)
// One page's courses and requirements, worked out once per version of the page and per day (Universities keeps the same page
// object until the file changes), so the eligibility check does not rebuild every page on every request.
const pageMemo = new WeakMap();
// Version 1.6: one per intake chosen on Universities (`season`), and one for the automatic window.
const pageDataOf = (u, season = null) => {
  const day = localDate(); // the day in Nepal: a deadline closes at Nepal's midnight, not at 5:45 am (night review 8)
  const key = season ? season.code : '';
  let hit = pageMemo.get(u);
  if (!hit || hit.day !== day) { hit = { day, data: new Map() }; pageMemo.set(u, hit); }
  if (!hit.data.has(key)) hit.data.set(key, FP.pageData(u, season));
  return hit.data.get(key);
};
const { tidyPartners, tidyOfficialRep, tidyNov20, tidyNames } = require('./partner-tidy');
const { tidyData } = require('./data-tidy');
const { partnerAccess, applyNow, shapeDirect, seesLogins } = require('./partner-access');
const { createUserMail } = require('./user-mail');
const { createRates } = require('../shared/exchange-rates');
const { buildInsights } = require('./insights-engine');

const DATA_FILE = path.join(DATA_DIR, 'data.json');
const BACKUP_FILE = path.join(DATA_DIR, 'data.backup.json');
const MAX_BODY_BYTES = 20 * 1024 * 1024;
fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 }); // the students' data is private to the account running the server

// The Incentive page's data folder (see below, where it is used).
const INCENTIVE_DIR = process.env.COUNSELOR_DATA_DIR || path.join(DATA_DIR, '..', 'counselor-incentive');
// Before anything may change the data: new code copies it first, and does not start without that copy (version-guard.js).
let versionCopy = null;
// Version 1.1: the code's fingerprint is kept for /healthz, so it shows which code is really running after an upload.
let CODE_ID = '';
try { CODE_ID = versionGuard.codeFingerprint(path.join(ROOT, '..')); } catch (e) { CODE_ID = ''; }
if (process.env.SR360_SKIP_VERSION_BACKUP !== '1') {
  try {
    versionCopy = versionGuard.copyBeforeNewVersion({ dataDir: DATA_DIR, incentiveDir: INCENTIVE_DIR, fingerprint: CODE_ID || versionGuard.codeFingerprint(path.join(ROOT, '..')) });
  } catch (e) {
    console.error('[startup] not started: the data could not be copied before this new version starts. Free disk space or fix the data folder, then start again.', e.message);
    process.exit(1);
  }
}
// The lock's heartbeat is renewed along a long start (7 Dec 2026): the start runs without a pause, so the timer above cannot beat, and
// a start longer than a minute (a large copy on a slow host) looked like a copy that had stopped; another copy then took the lock and
// both wrote. Each beat also stops this copy, before it serves anything, if another one has taken the lock meanwhile.
instanceLock.beat();
versionGuard.rememberDataFolder({ dataDir: DATA_DIR, markerFile: DATA_MARKER });
// Half-written files a crash or a stop left behind (version-guard.js sweepLeftovers): only this app's own names, an hour old or more.
try { const gone = versionGuard.sweepLeftovers({ dataDir: DATA_DIR, incentiveDir: INCENTIVE_DIR }); if (gone.length) console.log('[startup] leftovers removed:', gone.join(', ')); } catch (e) { console.error('[startup] leftovers not swept:', e.message); }

// Only these files are served. data.json, its backups and this server's own code stay private.
const STATIC_FILES = {
  // The B2B partners' own marks (the owner, 10 Dec 2026: Oxford International's and Navitas's logos, from their websites).
  '/partner-logos/oieg-mark.svg': 'image/svg+xml',
  '/partner-logos/navitas-mark.svg': 'image/svg+xml',
  '/partner-logos/realdreams-mark.png': 'image/png',
  '/partner-logos/adventus-mark.svg': 'image/svg+xml',
  '/partner-logos/official-mark.png': 'image/png',
  '/partner-logos/applyboard-mark.svg': 'image/svg+xml',
  '/partner-logos/nissus-mark.png': 'image/png',
  '/partner-logos/awarded-mark.png': 'image/png',
  '/index.html': 'text/html; charset=utf-8',
  '/app.js': 'text/javascript; charset=utf-8',
  '/users.html': 'text/html; charset=utf-8',
  '/users.js': 'text/javascript; charset=utf-8',
  '/activity.html': 'text/html; charset=utf-8',
  '/activity.js': 'text/javascript; charset=utf-8',
  '/dashboard.html': 'text/html; charset=utf-8',
  '/events.html': 'text/html; charset=utf-8',
  '/today.html': 'text/html; charset=utf-8',
  '/today-page.js': 'text/javascript; charset=utf-8',
  '/my-dashboard.html': 'text/html; charset=utf-8',
  '/my-dashboard-page.js': 'text/javascript; charset=utf-8',
  '/events-page.js': 'text/javascript; charset=utf-8',
  '/dashboard.js': 'text/javascript; charset=utf-8',
  '/dashboard-trends.js': 'text/javascript; charset=utf-8',
  '/nepal-map.js': 'text/javascript; charset=utf-8',
  '/dashboard.css': 'text/css; charset=utf-8',
  '/admin.css': 'text/css; charset=utf-8',
  '/universities.html': 'text/html; charset=utf-8',
  '/university.html': 'text/html; charset=utf-8',
  '/universities-page.js': 'text/javascript; charset=utf-8',
  '/uk-places.js': 'text/javascript; charset=utf-8', // the towns, postcode areas and map outline of the Universities search (28 Nov 2026)
  '/university-page.js': 'text/javascript; charset=utf-8',
  '/universities-base.css': 'text/css; charset=utf-8',
  '/direct.html': 'text/html; charset=utf-8',
  '/backup-bar.js': 'text/javascript; charset=utf-8',
  '/direct-page.js': 'text/javascript; charset=utf-8',
  '/calc.js': 'text/javascript; charset=utf-8',
  '/suggest.js': 'text/javascript; charset=utf-8',
  // The portal pages around the sheet: the student card, Follow-up, B2B partners, the decision pages.
  '/sender-setup.js': 'text/javascript; charset=utf-8',
  '/phone-link.js': 'text/javascript; charset=utf-8',
  '/intake-choice.js': 'text/javascript; charset=utf-8', // "Which intake are you looking for?" on Universities (version 1.6)
  '/course-rows.js': 'text/javascript; charset=utf-8', // the courses as a compact list (version 1.6)
  '/wa.html': 'text/html; charset=utf-8',
  '/pair.html': 'text/html; charset=utf-8',
  '/pair-page.js': 'text/javascript; charset=utf-8',
  '/phone.css': 'text/css; charset=utf-8',
  '/qr.js': 'text/javascript; charset=utf-8',
  '/wa-page.js': 'text/javascript; charset=utf-8',
  '/sw.js': 'text/javascript; charset=utf-8',
  '/card-fields.js': 'text/javascript; charset=utf-8',
  '/portal.css': 'text/css; charset=utf-8',
  '/student-card.css': 'text/css; charset=utf-8',
  '/student-look.css': 'text/css; charset=utf-8', // the student card's one look for every person (the owner, 24 Nov 2026)
  '/simple-card.css': 'text/css; charset=utf-8', // the Simple card, the open student card for every team (the owner, 6 Dec 2026), loaded last
  '/universities.css': 'text/css; charset=utf-8',
  '/universities-green.css': 'text/css; charset=utf-8', // the Universities pages in the approved green design (the owner, 6 Dec 2026); hand-written, not in build-dark.js or build-chrome.js
  '/portal-ui.js': 'text/javascript; charset=utf-8',
  '/student.html': 'text/html; charset=utf-8',
  '/bulk.html': 'text/html; charset=utf-8',
  '/followup.html': 'text/html; charset=utf-8',
  '/followup-page.js': 'text/javascript; charset=utf-8',
  '/bulk-add.html': 'text/html; charset=utf-8',
  '/bulk-add-page.js': 'text/javascript; charset=utf-8',
  '/student-file.js': 'text/javascript; charset=utf-8',
  '/bulk-page.js': 'text/javascript; charset=utf-8',
  '/student-page.js': 'text/javascript; charset=utf-8',
  '/card-drawer.js': 'text/javascript; charset=utf-8',
  '/assign-task.js': 'text/javascript; charset=utf-8',
  '/branch-today.js': 'text/javascript; charset=utf-8',
  '/new-student.js': 'text/javascript; charset=utf-8',
  '/source-picker.js': 'text/javascript; charset=utf-8',
  '/b2b.html': 'text/html; charset=utf-8',
  '/agents.html': 'text/html; charset=utf-8',
  '/b2b-page.js': 'text/javascript; charset=utf-8',
  '/sic-connect.js': 'text/javascript; charset=utf-8', // Study Info Centre's Connect window on its partner page (proposed answer 99)
  // Answer 72 (10 Dec 2026): the commission structure of each intake, read from its PDF in the page (pdf.js, vendor/), checked, then saved.
  '/commission-parse.js': 'text/javascript; charset=utf-8',
  '/commission-structure-page.js': 'text/javascript; charset=utf-8',
  '/uni-names.js': 'text/javascript; charset=utf-8', // the one-name rule, to mark a university that is not in Universities
  '/partners-switch.js': 'text/javascript; charset=utf-8',
  '/partner-brands.js': 'text/javascript; charset=utf-8', // the known partners' marks, websites and About (answer 72)
  '/partner-parts.js': 'text/javascript; charset=utf-8', // one part of an opened partner edited at a time (answer 75)
  '/partner-panel.js': 'text/javascript; charset=utf-8', // a partner's About, campuses, current intakes and agreements in Partners (answer 72)
  '/readings-line.js': 'text/javascript; charset=utf-8', // Data readings on Universities, Admin only (version 1.6)
  '/partners-list.js': 'text/javascript; charset=utf-8', // the Partners pages' compact list and side panel (version 1.6)
  '/partners-overview.js': 'text/javascript; charset=utf-8', // the Partners list's intake switch, figures and chart (answer 87, design A2)
  '/apply-through.html': 'text/html; charset=utf-8',
  '/apply-through-page.js': 'text/javascript; charset=utf-8',
  '/dashboard-insights.js': 'text/javascript; charset=utf-8',
  '/fact-finder.js': 'text/javascript; charset=utf-8',
  '/fact-present.js': 'text/javascript; charset=utf-8',
  '/levels.js': 'text/javascript; charset=utf-8', // the course levels, one vocabulary for the server and every page (version 1.6, D1)
  '/intake-window.js': 'text/javascript; charset=utf-8', // the intake Universities works on (January, May or September, whichever comes next)
  // The Mock Team's pages (the owner, 22 Nov 2026): Bookings, Interview guidelines and the student's booking page (no login).
  '/bookings.html': 'text/html; charset=utf-8',
  '/bookings-page.js': 'text/javascript; charset=utf-8',
  '/interview-guidelines.html': 'text/html; charset=utf-8',
  '/interview-guidelines-page.js': 'text/javascript; charset=utf-8',
  '/mock-team.css': 'text/css; charset=utf-8',
  '/book.html': 'text/html; charset=utf-8',
  '/book-page.js': 'text/javascript; charset=utf-8',
  '/book.css': 'text/css; charset=utf-8',
  // Agents and Business Development (answer 76, 10 Dec 2026): the agent's registration page (no login), the agent's own pages, Business
  // Development's Dashboard and Partners, and the agent's part of its card on Partners > Agents (Admin and the Manager).
  '/agent-register.html': 'text/html; charset=utf-8',
  '/agent-register.js': 'text/javascript; charset=utf-8',
  '/agent-register.css': 'text/css; charset=utf-8',
  '/agent.html': 'text/html; charset=utf-8',
  '/agent-page.js': 'text/javascript; charset=utf-8',
  '/agent-portal.css': 'text/css; charset=utf-8',
  '/bd.html': 'text/html; charset=utf-8',
  '/bd-page.js': 'text/javascript; charset=utf-8',
  '/bd-health.js': 'text/javascript; charset=utf-8',
  '/bd-perform.js': 'text/javascript; charset=utf-8',
  '/bd-students.js': 'text/javascript; charset=utf-8',
  '/bd-today.js': 'text/javascript; charset=utf-8',
  '/bd-agent-panel.js': 'text/javascript; charset=utf-8',
  '/bd.css': 'text/css; charset=utf-8',
  '/niec-agents.js': 'text/javascript; charset=utf-8', // round 13: Admin's and the Manager's line on Today for agent registrations waiting
  '/niec-agents.css': 'text/css; charset=utf-8', // round 13: NIEC's side of working with agents (Today, Partners > Agents)
  '/agent-admin.js': 'text/javascript; charset=utf-8',
  '/agent-requests-box.js': 'text/javascript; charset=utf-8',
  '/agent-papers.js': 'text/javascript; charset=utf-8', // answer 83: an agent's bank details and registration documents, drawn
  // Answer 81 (10 Dec 2026, agent-sic.js): All Students' outcome tabs and Applications view, the Commission download and Your earnings
  // (the agent's pages) and Payments to the agent (Partners > Agents). The student sign-up link is removed (answer 82).
  '/agent-sic-page.js': 'text/javascript; charset=utf-8',
  '/agent-sic.css': 'text/css; charset=utf-8',
  '/agent-waiting.js': 'text/javascript; charset=utf-8',
  '/agent-waiting.css': 'text/css; charset=utf-8',
  '/agent-pay-admin.js': 'text/javascript; charset=utf-8',
  '/style.css': 'text/css; charset=utf-8',
  '/all-students.css': 'text/css; charset=utf-8', // All Students' own look (the owner, 6 Dec 2026)
  // Version 1.6, task J: the card's documents. doc-shrink.js makes a picture or a PDF 5 MB or smaller in the browser; the PDF reader
  // (pdf.js, Apache License 2.0, pinned, see vendor/README.md) is loaded only when a PDF over 5 MB is chosen, never when a page opens.
  '/doc-shrink.js': 'text/javascript; charset=utf-8',
  '/doc-kind.js': 'text/javascript; charset=utf-8', // answer 85: does the document look like the one chosen? (read in the browser)
  '/vendor/pdf.min.mjs': 'text/javascript; charset=utf-8',
  '/vendor/pdf.worker.min.mjs': 'text/javascript; charset=utf-8',
  '/favicon.png': 'image/png',
  '/apple-touch-icon.png': 'image/png',
};
const serveStatic = createStaticServer(ROOT, STATIC_FILES, { joinStyles: true }); // a page's style sheets in one file (speed, 7 Dec 2026)

// Files shared with the other app (header, login page, logo, ...). This app answers /login for both,
// as it sits at the site's root.
const serveShared = createStaticServer(path.join(__dirname, '..', 'shared'), SHARED_FILES);

// Every login, logout and change, for Activity page (Admin only). Kept next to the data, where
// the Incentive page adds its changes too.
const activity = createActivityLog(DATA_DIR);

// Security settings (the owner, 5 Dec 2026, SECURITY-PROPOSAL.md): security.json in the data folder, read at most once a minute.
//   blockAutomation  true: an automated browser (a script or an AI agent) is refused at login and its page logged out (S6)
//   readLimits       false switches the reading limits off (S1); on when not said
let securityCache = { at: 0, value: {} };
function securitySettings() {
  if (Date.now() - securityCache.at < 60 * 1000) return securityCache.value;
  let value = {};
  try { value = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'security.json'), 'utf8')) || {}; } catch (e) { value = {}; }
  securityCache = { at: Date.now(), value };
  return value;
}
// One account per person (see shared/accounts.js). Everything except the login page needs a login.
// The account files live next to the data.
const accounts = createAccounts({ dir: DATA_DIR, activity,
  blockAutomation: () => securitySettings().blockAutomation === true,
  onAutomation: (req, user) => { try { readingsHealth.alert({ key: 'automation', title: 'An automated browser tried to log in', text: `Someone tried to log in as ${user.name} (${user.username}) from a browser driven by a program (a script or an AI tool), from ${clientIp(req) || 'an unknown address'}. The login was refused.`, todo: 'If this was not them, change their password on Users.' }); } catch (e) { /* not ready yet */ } },
  studentName: (rowId) => {
  for (const sh of (current && current.sheets) || []) { const r = sh.rows.find((x) => x._id === rowId); if (r) return [r['FIRST NAME'], r['LAST NAME']].filter(Boolean).join(' ') || 'A student without a name'; }
  return '';
}, companyName: () => messages.signature().company,
  // An agent's logins (answer 76) belong to its card on Partners > Agents; a card that is gone or Ended logs none of them in.
  agentCard: (id) => { const c = agents.get(id); return c ? { id: c.id, name: c.name, status: c.status } : null; },
  // The agent journey (round 12): a registration still waiting is told so at login (agentRequests is made further down).
  pendingRegistration: (username) => agentRequests.waitingLogin(username) });
const { requireAuth } = accounts;
const earlyAnswers = require('./early-answers');
const facts = createFacts(DATA_DIR);
// Partner Universities: Admin only, kept out of the Advisor connector and every other account's reach.
const direct = createDirect(DATA_DIR);
// The student cards (what is known about a student besides the sheet), the email settings (the consultancy name, message-templates.json), the links typed for single
// courses, the B2B partners and the management records of the Dashboard. Each is a file of its own in the data folder.
const cards = createCards(DATA_DIR);
const stageLog = require('./stage-log');
const messages = createMessages(DATA_DIR);
const courseLinks = createCourseLinks(DATA_DIR);
// Each student's documents (version 1.6, task J): DATA_DIR/student-files, apart from data.json; their lists are in the daily backup (answer 81).
// Shared by the card and the agent's own pages (answer 80.4).
const studentFiles = require('./student-files').createStudentFiles({ dir: DATA_DIR });
// The university pages' pictures, fetched once and kept in the data folder (media-cache.js).
const { createMediaCache, pictureAddresses } = require('./media-cache');
const { logoFinder } = require('./uni-logos');
// The partners' logos in the code are pictures of the University pages too (facts.js shows them where a page has none of its own).
const media = createMediaCache({ dir: DATA_DIR, allowed: () => { const set = pictureAddresses(facts.all()); partnerLogos().forEach((x) => { if (/^https:\/\//.test(x)) set.add(x); }); return set; } });
// Pictures no page uses any more are taken out of the folder a minute after start and then once a day.
// Security review 9 (answer 71): the teams that do not see the University Partner get each picture of Universities as the server's own copy
// under a key (media-cache.js hide), never its address, which named the partner portal it was read from ("photos.applyboard.com").
const pictureFree = (user, value) => (require('../shared/teams').seesPartner(user) ? value : media.hide(value));
// Whether this server can make the Universities list's small pictures (ImageMagick's convert; media-cache.js thumb), said by /healthz.
let smallPictures = null;
media.thumbsReady().then((x) => { smallPictures = x; }, () => { smallPictures = false; });
setTimeout(() => { try { media.prune(); } catch (e) { /* tried again tomorrow */ } }, 60000).unref();
setInterval(() => { try { media.prune(); } catch (e) { /* tried again tomorrow */ } }, 24 * 3600 * 1000).unref();
const sourceOptions = createSourceOptions(DATA_DIR);
const b2b = createB2b(DATA_DIR);
const AgentNames = require('../shared/agent-names');
const agents = createB2b(DATA_DIR, { file: 'agents.json', filesFolder: 'agent-files', what: 'agent', nameProblem: (n) => (AgentNames.reservedAgentName(n) ? AgentNames.AGENT_NAME_REFUSAL(n) : ''),
  // An agent's students are matched by this key (agent-portal.js): no two agents share it (the review of 10 Dec 2026, second round).
  nameKey: (n) => require('./agent-portal').ownerKey(n) });
// The commission structure of each intake on a partner (answer 72, 10 Dec 2026): read in the page, checked and saved by Admin or the Manager.
const commissionStructures = require('./commission-structure').createCommissionStructure({
  direct, b2b, facts, activity, getWorkbook: () => current, partnerAccess, Teams: require('../shared/teams'), readJSONBody, sendJSON,
  syncFromWorkbook: require('../counselor-incentive/incentive-data').syncFromWorkbook,
});
const planning = createPlanning(DATA_DIR);
// The Mock Team's bookings and the interview guidelines of each University (mock-bookings.js, mock-guidelines.js).
const mockBookings = createMockBookings(DATA_DIR);
const mockGuidelines = createMockGuidelines(DATA_DIR);
// Which partner each university is applied through (apply-through.js). The starting list is only for an installation that works
// with Real Dreams, Adventus or Apply Board.
const applyThrough = createApplyThrough(DATA_DIR, { wanted: () => b2b.all().some((p) => /^(real dreams( educational consultancy)?|adventus|apply ?board)$/i.test(String(p.name).trim())) });
// A partner's own page in Partners (answer 72): its About, Website, intakes and agreements, read from what is kept (partner-profile.js).
// Apply through compared (answer 87 C): each partner's commission for an intake, side by side (apply-through-compare.js).
const applyCompare = require('./apply-through-compare').createApplyThroughCompare({ applyThrough, b2b, direct, agents, facts });
const partnerProfile = require('./partner-profile').createPartnerProfile({ facts, applyThrough, logoOf: (name) => logoFinder(facts.list())(name) });
// Daily backups (6 p.m., kept 30 days) and Admin's restore (see backups.js). `current` is the students, held in memory below.
const backups = createBackups(DATA_DIR, () => ({
  // The partners' portal passwords go into the copy sealed, as they are kept in their files (secret-box.js; the owner, 28 Nov 2026).
  students: current, facts: facts.all(), partners: direct.sealedAll(),
  cards: cards.all(), b2b: b2b.sealedAll(), agents: agents.sealedAll(),
  // Answer 81 (10 Dec 2026): the course links people found or typed, and each student's list of documents (the files stay in their
  // folders), so a restore of the cards brings the whole card back.
  courseLinks: courseLinks.stored(), studentDocuments: studentFiles.lists(),
  planning: planning.all(), templates: messages.stored(), sourceOptions: sourceOptions.stored(),
  // The Mock Team's bookings and the list of interview guidelines (the files themselves stay in guideline-files/, as agreement files do).
  mockBookings: mockBookings.all(), mockGuidelines: mockGuidelines.all(),
  // Admin's Apply through choices.
  applyThrough: applyThrough.stored(),
  // Proposed answer 85: Business Development's onboarding ticks and contact log (agent-bd.json).
  agentBd: (() => { try { return bdApi.store.all(); } catch (e) { return null; } })(),
  // The words of the messages sent to students (message-log.jsonl as it is now; the files it was set aside in never change, and the
  // off-site copy takes each of them once). Kept so they can be found again; a restore does not put them back.
  messageLog: cards.messageLogEntries(),
  // The Incentive page's own figures are kept in the same daily copy, so a lost or damaged file can be found again. They stay in the
  // file on the server only: no page shows this part of a backup, so nothing gets past the Incentive password.
  incentives: { commissions: readIncentiveFile('commissions.json', null), advances: readIncentiveFile('advances.json', null) },
}));
// No daily copy is taken while the students could not be read (a damaged file and no good copy): an empty copy would fill the day's place.
// Off-site copy (offsite.js): every backup is also sent, encrypted, to a bucket outside this server when the server's settings name one.
const offsite = createOffsite(DATA_DIR, settingsFrom(), { record: (text) => activity.record({ headers: {}, socket: {} }, { id: 'system', label: 'Student Recruit 360 (automatic)' }, 'Backup problem', { app: 'Off-site backup', changes: [text] }) });
const dailyBackup = () => { if (current) backups.tick(); offsite.tick().catch(() => {}); };
setInterval(dailyBackup, 5 * 60 * 1000).unref();
// Version 1.1: the free disk of the data folder in MB (null when the system cannot say), and one Activity warning a day when it is
// below 500 MB: a full disk stops saves and the server refuses to start.
function freeDiskMb() {
  try { const st = fs.statfsSync(DATA_DIR); return Math.round((Number(st.bavail) * Number(st.bsize)) / (1024 * 1024)); } catch (e) { return null; }
}
let diskWarnedOn = '';
setInterval(() => {
  const free = freeDiskMb();
  const day = localDate();
  if (free === null || free >= 500 || diskWarnedOn === day) return;
  diskWarnedOn = day;
  try { activity.record({ headers: {}, socket: {} }, { id: 'system', label: 'Student Recruit 360 (automatic)' }, 'Disk nearly full', { app: 'Server', changes: [`Only ${free} MB free in the data folder. Free some space on the server soon: when the disk is full, nothing can be saved.`] }); } catch (e) { /* the record itself may not fit */ }
  console.error(`[disk] only ${free} MB free in the data folder`);
}, 30 * 60 * 1000).unref();
// Version 1.1: jobs that are due also run from requests, at most once a minute, like the daily backup: when the host stops the
// server while it is idle, the timers do not fire, and the mock reminders, the Thursday refresh and the Navitas reading ran late
// or never. Each job still decides by itself whether it is due; nothing new is done.
let lastDueCheck = 0;
function dueJobs() {
  const t = Date.now();
  if (t - lastDueCheck < 60 * 1000) return;
  lastDueCheck = t;
  try { if (portalBookings) portalBookings.tick().catch(() => {}); } catch (e) { /* not ready yet */ }
  try { if (typeof partnerRefresh !== 'undefined' && partnerRefresh.enabled()) partnerRefresh.tick(); } catch (e) { /* not ready yet */ }
  try { if (typeof navitas !== 'undefined' && navitas.enabled()) navitas.tick(); } catch (e) { /* not ready yet */ }
  try { if (typeof readingsHealth !== 'undefined') readingsHealth.check().catch(() => {}); } catch (e) { /* not ready yet */ }
}
if (offsite.enabled()) setTimeout(() => offsite.sync().catch(() => {}), 60 * 1000).unref();

// The Incentive page's saved figures (commissions, advances, exchange rate), read-only, so the same Claude connector can also answer
// questions about incentives. They live in the Incentive page's data folder (INCENTIVE_DIR, above): COUNSELOR_DATA_DIR, or (as
// on cPanel and with deploy.sh) the folder next to this app's data. If it cannot be found, the incentive tools say so instead of showing zeros.
function readIncentiveFile(name, fallback) {
  if (!fs.existsSync(INCENTIVE_DIR)) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(INCENTIVE_DIR, name), 'utf8'));
  } catch (e) {
    return e.code === 'ENOENT' ? fallback : null; // not saved yet: nothing entered; unreadable: unknown
  }
}

// Read-only door for the Claude Strategy Advisor project. Off unless NIEC_ADVISOR_TOKEN is set (see advisor-mcp.js).
const advisor = createAdvisorMcp({
  token: process.env.NIEC_ADVISOR_TOKEN,
  getWorkbook: () => current,
  getDashboard: (intake) => buildDashboard(current, { sheetId: intake, includeHidden: true }),
  facts,
  incentive: {
    getCommissions: () => readIncentiveFile('commissions.json', {}),
    // Same intake names as the Incentive page (two sheets called "Sep" become "Sep" and "Sep (2)").
    getAdvances: (sheets) => { const names = uniqueNames(sheets); return advancesByName(readIncentiveFile('advances.json', {}) || {}, sheets.map((x, i) => ({ id: x.id, name: names[i] }))); },
    getRate: () => { const c = readIncentiveFile('exchange-rate-cache.json', null); return c && typeof c.rate === 'number' ? { rate: c.rate, date: c.date, fetchedAt: c.fetchedAt || null } : null; },
  },
  // The rest of the portal (tasks, cards, partners, users and so on), read-only and never passwords (advisor-data.js).
  dataDir: DATA_DIR,
  memoryDir: path.join(DATA_DIR, 'advisor-memory'),
  // Emailing students from Claude (send_followup_email): off unless NIEC_ADVISOR_SEND_AS is the username of the person the emails
  // come from (their own mailbox and signature, as on Follow-up). `portal` is made further down; it is only used when a tool runs.
  sendFollowUp: process.env.NIEC_ADVISOR_SEND_AS ? async (args) => {
    const user = accounts.userByUsername(process.env.NIEC_ADVISOR_SEND_AS);
    if (!user) return { error: `NIEC_ADVISOR_SEND_AS names no active account ("${process.env.NIEC_ADVISOR_SEND_AS}").` };
    const req = { user, headers: { 'user-agent': 'Claude connector' }, socket: {} };
    const out = await portal.followUp(req, args);
    if (!out.error && !args.preview) {
      const sent = out.sendOut.filter((r) => r.status === 'sent').length;
      portal.note(req, [`Bulk email from Claude "${args.subject}": ${sent} sent, ${out.sendOut.length - sent} not sent`], 'Sent message');
    }
    return { ...out, sender: user.name };
  } : null,
});

// The write door for Claude (advisor-write.js): a second, separate secret address that changes a few plain details of one student, in two
// steps, as the portal account named in NIEC_ADVISOR_WRITE_AS (what that account may do is all it may do). Off unless both settings are set.
const advisorWrite = createAdvisorWrite({
  token: process.env.NIEC_ADVISOR_WRITE_TOKEN,
  change: process.env.NIEC_ADVISOR_WRITE_AS ? (kind, args) => {
    const account = accounts.userByUsername(process.env.NIEC_ADVISOR_WRITE_AS);
    if (!account) return { error: `NIEC_ADVISOR_WRITE_AS names no active account ("${process.env.NIEC_ADVISOR_WRITE_AS}").` };
    // The name in the notes and in Activity ends with "(Claude)", so a change made through this door is always recognisable.
    const req = { user: { ...account, name: `${account.name} (Claude)` }, headers: { 'user-agent': 'Claude write door' }, socket: {} };
    return { change: portal.advisorChange, removeTask: portal.advisorRemoveTask, deleteStudent: portal.advisorDeleteStudent }[kind](req, args);
  } : null,
});

// The Incentive page lives here, at /incentive: Admin only (not the Manager, answer 65), and behind its own password (INCENTIVE_PASSWORD) on top of the
// login. The Claude connector above does not go through any of this: it reads the same data folder with its own secret address.
const incentiveLock = createIncentiveLock();
const PAGE_PATHS = new Set(['/', '/students', '/dashboard', '/users', '/activity', '/partner-universities', '/fact-file', '/universities', '/admin',
  '/student', '/my-email', '/bulk-add', '/today', '/my-dashboard', '/wa', '/b2b-partners', '/agents', '/partners', '/apply-through', '/events', '/bookings', '/interview-guidelines',
  '/agent', '/bd/dashboard', '/bd/partners', '/bd/agents', '/bd/agent']);
const incentive = createIncentive({ dataDir: INCENTIVE_DIR, studentDataFile: DATA_FILE, getWorkbook: () => current, activity });

async function handleIncentive(req, res, urlPath) {
  const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  const inner = urlPath.slice('/incentive'.length);
  if (inner === '') return send(res, 301, '', { Location: '/incentive/' + query }); // so the page's relative links resolve here
  req.url = inner + query;
  if (SHARED_FILES[inner]) return serveShared(req, res); // header, styles, logo: nothing private in them
  const api = inner.startsWith('/api/');
  // Only Admin has the Incentive page, the additional payments included; the Manager does not (the owner, 8 Dec 2026, answer 65:
  // an exception to answer 35). Every route below, the password and the lock too, refuses everyone else.
  if (!isAdmin(req.user)) {
    if (api) return sendJSON(res, 403, { error: 'Only Admin can see the Incentive page.' });
    return send(res, 302, '', { Location: '/' });
  }
  if (inner === '/api/lock' && req.method === 'POST') { // sent by the Incentive page as it is closed, reloaded or left
    incentiveLock.lock(req.sessionId);
    return sendJSON(res, 200, { ok: true });
  }
  if (inner === '/api/unlock' && req.method === 'POST') {
    let body;
    try {
      body = await readJSONBody(req, 2048);
    } catch (e) {
      return sendJSON(res, e.statusCode || 400, { error: e.message });
    }
    const result = incentiveLock.unlock(req, body && body.password);
    if (result.ok) {
      activity.record(req, req.user, 'Opened Incentive', { changes: ['Entered the Incentive password'] });
      return sendJSON(res, 200, { ok: true });
    }
    if (result.wrong) activity.record(req, req.user, 'Wrong Incentive password', { changes: ['Typed a wrong Incentive password'] });
    return sendJSON(res, result.status, { error: result.error });
  }
  // A save, opening the page, or a refresh the page marks as following something the person did, counts as using it; the page's
  // timed refreshes (the figures every 20 seconds, the exchange rate every 5 minutes) do not, so they never keep it open by themselves.
  const active = req.method !== 'GET' || !api || req.headers['x-sr360-active'] === '1';
  if (!incentiveLock.isUnlocked(req, { active })) {
    if (api) return sendJSON(res, 403, { error: 'Enter the Incentive password first.', locked: true });
    if (inner === '/' || inner === '/index.html') return incentive.serveLocked(req, res);
    return send(res, 302, '', { Location: '/incentive/' });
  }
  return incentive.handle(req, res, inner);
}

function recordChanges(req, before, after) {
  const changes = describeChanges(before, after);
  if (changes.length) activity.record(req, req.user, 'Changed', { app: 'Student Details', changes });
  stageTimeline(req, before, after);
  preCasDays(req, before, after);
}

// The day a student's final Pre-CAS interview was recorded as Passed, kept on the card (the sheet has no column for that day). Only a
// student already on the sheet counts: a list just brought in has not "passed today".
function preCasDays(req, before, after) {
  try {
    const passed = (r) => /^pass/i.test(String(r['PRE CAS INTERVIEW'] || '').trim());
    const was = new Map();
    ((before && before.sheets) || []).forEach((s) => (s.rows || []).forEach((r) => { if (r && r._id) was.set(r._id, passed(r)); }));
    const moved = [];
    ((after && after.sheets) || []).forEach((s) => (s.rows || []).forEach((r) => { if (r && r._id && was.has(r._id) && was.get(r._id) !== passed(r)) moved.push([r._id, passed(r)]); }));
    if (!moved.length) return;
    const who = (req && req.user && req.user.name) || '';
    cards.batch(() => { for (const [id, now] of moved) { if (now) cards.setPreCasPassed(id, cards.today(), who); else if (cards.has(id) && cards.get(id).preCasPassed) cards.setPreCasPassed(id, false, who); } });
  } catch (e) { console.error('[pre-cas day]', e); }
}

// Every stage change, however it was made (the sheet, the student card, a task, the follow-up list), is written on the student's
// timeline by the person who made it (stage-log.js says which moves are written). A student moved on from Inquiry or Defer, by whoever
// moved them, stays in the Follow-up Team's list, view only ("converted"); a deferred student back in a new intake shows where they came from.
function stageTimeline(req, before, after) {
  let list;
  try { list = stageLog.changes(before, after, (rowId) => { const c = cards.has(rowId) ? cards.get(rowId) : null; return (c && c.profile && c.profile.lostReason) || ''; }); } catch (e) { console.error('[stage log]', e); return; }
  const who = (req && req.user && req.user.name) || '';
  // One write of the cards for the whole save, however many students moved (one write each held the server up for seconds).
  if (list.length) cards.batch(() => { for (const x of list) {
    try {
      cards.addNote(x.rowId, { kind: 'stage', text: x.text }, who);
      // Back from Hold or Withdrawn to an active stage: the old reason must not be shown again at a later stop (it stays on the timeline).
      // (Version 1.6: the stages that leave the way are one list, teams.js LEFT_STAGES, PCI Failed among them.)
      if (['Hold', 'Withdrawn'].includes(x.from) && !LEFT_STAGES.includes(x.to) && ((cards.get(x.rowId) || {}).profile || {}).lostReason) cards.setProfile(x.rowId, { lostReason: '' }, who);
      if (x.back) cards.setFollow(x.rowId, { from: x.fromIntake, next: null, via: null }, who);
      else if (['Inquiry', 'Defer'].includes(x.from) && stageLog.LINE.indexOf(x.to) > 0) cards.setFollow(x.rowId, { via: 'converted', viaBy: who, viaAt: new Date().toISOString() }, who);
    } catch (e) { console.error('[stage log]', e); }
  } });
}

// Recent revisions, so a save based on one of them can be merged instead of refused.
const history = createHistory();
// The recent revisions are also kept on disk when the server stops (an upload, a restart), so a page that was a few saves behind is
// still merged after the restart instead of being told "Not saved" (the owner, 28 Nov 2026: no typed work lost at an upload).
const HISTORY_FILE = path.join(DATA_DIR, 'recent-revisions.json.gz');
const HISTORY_KEPT = 12;
// The file's text is { current, list: [{ revision, by, text }] }, made one revision at a time: each piece is a whole workbook.
function recentRevisionPieces() {
  const head = `{"current":${JSON.stringify(current.revision)},"list":[`;
  const items = history.newest(HISTORY_KEPT).map(([revision, text], i) => () => `${i ? ',' : ''}{"revision":${JSON.stringify(revision)},"by":${JSON.stringify(authorOf.get(revision) || null)},"text":${JSON.stringify(text)}}`);
  return [() => head, ...items, () => ']}'];
}
// Each write (a stop's, or one in the background) is numbered, so an older background write never replaces a newer file.
let historyWrites = 0;
// At a stop: written at once, whole, before the server exits.
function saveRecentRevisions() {
  try {
    if (!current) return;
    historyWrites += 1;
    clearTimeout(historyTimer); historyTimer = null;
    writeFileAtomic(HISTORY_FILE, zlib.gzipSync(recentRevisionPieces().map((piece) => piece()).join(''), { level: 1 }));
  } catch (e) { console.error('[recent revisions] not kept:', e.message); }
}
// While the server runs: a whole workbook per revision is tens of megabytes at 3,000 students, so it is made one revision at a time
// with a pause for other requests between, compressed off the main thread and written without waiting on the disk.
async function saveRecentRevisionsInBackground() {
  if (!current) return;
  const mine = (historyWrites += 1);
  const gzip = zlib.createGzip({ level: 1 });
  const out = [];
  gzip.on('data', (c) => out.push(c));
  const done = new Promise((resolve, reject) => { gzip.on('end', resolve); gzip.on('error', reject); });
  for (const piece of recentRevisionPieces()) {
    if (mine !== historyWrites) { gzip.destroy(); return; } // a stop wrote its own meanwhile
    gzip.write(piece());
    await new Promise((resolve) => setImmediate(resolve));
  }
  gzip.end();
  await done;
  await writeFileAtomicAsync(HISTORY_FILE, Buffer.concat(out), () => mine === historyWrites);
}
// Read back at start, only when it ends with exactly the students the server has now (anything else is out of date and left alone).
// The rolling backup (data.backup.json, the version before the last save) is remembered too, which also covers a crash.
// A version kept by the code before an upload is brought to the shape this code gives data.json at start (version 1.6 adds the
// card's new columns, empty, and changes no cell), so the upload that brings new columns still merges a page a few saves behind.
function upgradedText(text) { return JSON.stringify(migrateWorkbook(looksLikeWorkbook(JSON.parse(text)))); }
function loadRecentRevisions(now) {
  const older = new Map();
  const nowText = JSON.stringify(now);
  try {
    const saved = JSON.parse(zlib.gunzipSync(fs.readFileSync(HISTORY_FILE)).toString('utf8'));
    const last = saved && Array.isArray(saved.list) ? saved.list.find((x) => x && x.revision === now.revision) : null;
    if (saved && saved.current === now.revision && last && typeof last.text === 'string' && (last.text === nowText || upgradedText(last.text) === nowText)) {
      saved.list.forEach((x) => {
        if (!x || !Number.isInteger(x.revision) || x.revision >= now.revision || typeof x.text !== 'string') return;
        try { older.set(x.revision, { ...x, text: upgradedText(x.text) }); } catch (e) { /* skipped */ }
      });
    }
  } catch (e) { /* none kept yet, or unreadable: nothing older is known */ }
  try {
    const text = upgradedText(fs.readFileSync(BACKUP_FILE, 'utf8'));
    const prev = JSON.parse(text);
    if (prev && prev.revision === now.revision - 1 && isValidWorkbook(prev) && !older.has(prev.revision)) older.set(prev.revision, { revision: prev.revision, by: null, text });
  } catch (e) { /* no rolling backup */ }
  [...older.values()].sort((a, b) => a.revision - b.revision).forEach((x) => {
    try { history.remember(JSON.parse(x.text), x.text); if (x.by) authorOf.set(x.revision, x.by); } catch (e) { /* skipped */ }
  });
  return older.size;
}

// The workbook lives in memory: read from data.json once at start, and every save writes it back
// (the file is what survives a restart, and what the Incentive page reads). Nothing re-reads the file
// per request. null if data.json exists but can't be read and no copy reads: then nothing is saved over it
// (see notLoaded) until Admin restores a backup or the file is put right and the server restarted.
let current = null;
// Said by /healthz and every refused request while the students are not loaded. Nothing private: the details are in the log.
const NOT_LOADED = 'The students are not loaded: data.json could not be read and no backup copy reads. Admin can restore a backup; the server log says more.';
const notLoaded = (res) => sendJSON(res, 503, { error: NOT_LOADED });

// A recovery at start-up is written in Activity as well as the log: Admin sees the Activity page, not the server's log, and students
// saved after the copy was made are missing until someone looks.
function recordRecovery(text) {
  try { activity.record({ headers: {}, socket: {} }, { id: 'system', label: 'Student Recruit 360 (automatic)' }, 'Backup problem', { app: 'Data file', changes: [text] }); } catch (e) { /* the log has it */ }
}
const studentsIn = (wb) => (wb.sheets || []).reduce((n, sh) => n + ((sh && sh.rows) || []).length, 0);
const SINCE_COPY = 'Students added or changed after that copy was made are not in it: please check the latest work.';

// Reads data.json, creating a blank workbook on a fresh disk. Throws if the file exists but can't be read.
function loadWorkbook() {
  let text;
  try {
    text = fs.readFileSync(DATA_FILE, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    // A missing data.json with surviving backups (remounted disk, moved file) is recovered, never silently replaced by a blank workbook.
    const rec = recoverWorkbook();
    if (rec) {
      console.error('[startup] data.json is missing; recovered from', rec.from);
      writeFileAtomic(DATA_FILE, JSON.stringify(rec.workbook));
      recordRecovery(`Check the data: data.json was missing, so the students (${studentsIn(rec.workbook)}) were recovered from ${path.basename(rec.from)}. ${SINCE_COPY}`);
      return rec.workbook;
    }
    const fresh = blankWorkbook();
    writeFileAtomic(DATA_FILE, JSON.stringify(fresh));
    return fresh;
  }
  let workbook;
  try {
    workbook = migrateWorkbook(looksLikeWorkbook(JSON.parse(text)));
    if (!isValidWorkbook(workbook)) throw new Error('not a workbook');
  } catch (e) {
    // A damaged data.json (a crash mid-write, a bad copy): set it aside and carry on from the newest copy that reads.
    const recovered = recoverWorkbook();
    if (!recovered) throw e;
    const aside = path.join(DATA_DIR, `data.corrupt-${Date.now()}.json`);
    let setAside = true;
    try { fs.renameSync(DATA_FILE, aside); } catch (e2) { setAside = false; /* keep going */ }
    console.error(`[startup] ${DATA_FILE} could not be read (${e.message}); set aside as ${aside}, carried on from ${recovered.from}`);
    writeFileAtomic(DATA_FILE, JSON.stringify(recovered.workbook));
    // The parser's message is left out: it can quote a piece of the file.
    recordRecovery(`Check the data: data.json could not be read${setAside ? `, so it was set aside as ${path.basename(aside)}` : ''} and the students (${studentsIn(recovered.workbook)}) were recovered from ${path.basename(recovered.from)}. ${SINCE_COPY}`);
    return recovered.workbook;
  }
  const json = JSON.stringify(workbook);
  // Persist the migration once so future reads/writes are already in the new shape.
  if (json !== text) {
    try { writeFileAtomic(DATA_FILE, json); } catch (e) { /* non-fatal */ }
  }
  return workbook;
}

// The old upgrade step turns anything without sheets (null, {}, a wrong file) into an empty sheet, which would then be saved
// over the students. Only a workbook, or the old single-sheet shape, counts as one; anything else is treated as damaged.
function looksLikeWorkbook(raw) {
  const ok = raw && typeof raw === 'object' && !Array.isArray(raw)
    && (Array.isArray(raw.sheets) || (Array.isArray(raw.columns) && Array.isArray(raw.rows)));
  if (!ok) throw new Error('not a workbook');
  return raw;
}

// The newest backup that reads as a workbook: the rolling one, then the daily copies, newest first.
function recoverWorkbook() {
  // The daily copies are compressed (.json.gz); those made before that are plain .json. Both are read.
  const daily = dailyCopies(DATA_DIR, 'data').map((c) => c.file);
  for (const file of [BACKUP_FILE, ...daily]) {
    try {
      const workbook = migrateWorkbook(looksLikeWorkbook(JSON.parse(file === BACKUP_FILE ? fs.readFileSync(file, 'utf8') : readDailyCopy(file))));
      if (isValidWorkbook(workbook)) return { workbook, from: file };
    } catch (e) { /* try the next one */ }
  }
  // Last, the 6 p.m. (and manual) copies in daily-backups, newest first.
  let gz = [];
  try {
    const dir = path.join(DATA_DIR, 'daily-backups');
    gz = fs.readdirSync(dir).filter((f) => /^niec-.*\.json\.gz$/.test(f)).map((f) => path.join(dir, f))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  } catch (e) { /* none */ }
  for (const file of gz) {
    try {
      const snap = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
      const workbook = migrateWorkbook(looksLikeWorkbook(snap && snap.students));
      if (isValidWorkbook(workbook)) return { workbook, from: file };
    } catch (e) { /* try the next one */ }
  }
  return null;
}

// Who saved each revision kept in history (an account id), so a save is never told "someone else changed this" about its own earlier edit.
const authorOf = new Map();
// Did anyone other than `userId` change a cell after revision `baseRev`? Unknown history counts as yes (the safe answer).
// Made once per save and asked per cell: each revision in between is read from history once, and its rows are found by id through
// one map, however many cells are asked (a save of many cells used to re-read a whole workbook per cell and revision).
function othersChangedSince(baseRev, userId) {
  const rowsAt = new Map(); // revision -> Map(row id -> row), or null when that revision is no longer known
  const rowsOf = (r) => {
    if (rowsAt.has(r)) return rowsAt.get(r);
    const wb = r === current.revision ? current : history.get(r);
    let rows = null;
    if (wb) {
      rows = new Map();
      for (const sh of wb.sheets) for (const row of sh.rows) if (!rows.has(row._id)) rows.set(row._id, row); // the first sheet's, as before
    }
    rowsAt.set(r, rows);
    return rows;
  };
  return (rowId, col) => {
    if (!current) return true;
    const cell = (rows) => { const r = rows.get(rowId); return r ? String(r[col] ?? '') : null; };
    let prev = rowsOf(baseRev);
    if (!prev) return true;
    for (let r = baseRev + 1; r <= current.revision; r += 1) {
      const next = rowsOf(r);
      if (!next) return true;
      if (cell(next) !== cell(prev) && (!userId || authorOf.get(r) !== userId)) return true;
      prev = next;
    }
    return false;
  };
}

// The text of this server's last write of data.json, and the file it made (device, file number, size, time). While data.json is still
// that very file, its text is known without reading the disk: this server is the only one that writes it (instance-lock.js), and any
// other change (a copy put back by hand) makes a new file number or time, so the file is read again.
let dataOnDisk = null; // { text, stamp }
const fileStamp = (st) => `${st.dev}:${st.ino}:${st.size}:${st.mtimeMs}`;
function dataFileNow() {
  try { if (dataOnDisk && fileStamp(fs.statSync(DATA_FILE)) === dataOnDisk.stamp) return dataOnDisk.text; } catch (e) { /* read below */ }
  return fs.readFileSync(DATA_FILE);
}

// Answer 86 (11 Dec 2026): a person's save writes the names, places and notes it changed in proper capitals (caps.js, shared/text-case.js);
// Student Recruit 360's own tidy-ups and a restore (no `by`) write exactly what they are given. How many cells were changed this way is
// kept for the save's answer, so the page fetches what was really saved.
let lastCaseFixes = 0;
function writeWorkbook(workbook, by = null) {
  lastCaseFixes = 0;
  if (by && workbook && workbook !== current) {
    try { lastCaseFixes = caps.fixChangedCells(current, workbook, caps.knownLists(DATA_DIR, current)); } catch (e) { console.error('[capitals]', e.message); }
  }
  // Only a file that was read fine is copied into the backups, so a damaged one never replaces a good copy.
  if (current && fs.existsSync(DATA_FILE)) {
    snapshotDaily(DATA_FILE, DATA_DIR, 'data');
    writeFileAtomic(BACKUP_FILE, dataFileNow()); // rolling backup of the previous version (whole or not at all)
  } else if (!current && fs.existsSync(DATA_FILE)) {
    try { fs.renameSync(DATA_FILE, path.join(DATA_DIR, `data.corrupt-${Date.now()}.json`)); } catch (e) { /* replaced below */ }
  }
  const json = JSON.stringify(workbook);
  dataOnDisk = null;
  writeFileAtomic(DATA_FILE, json);
  try { dataOnDisk = { text: json, stamp: fileStamp(fs.statSync(DATA_FILE)) }; } catch (e) { /* the next save reads the file */ }
  current = workbook;
  served.clear();
  patches.clear();
  viewSnaps.delete(workbook.revision); // never a record of another workbook under this number
  history.remember(workbook, json);
  authorOf.set(workbook.revision, by);
  if (authorOf.size > 60) authorOf.delete(authorOf.keys().next().value);
  broadcast();
  scheduleHistorySave();
}
// The recent revisions are written in the background too, not only at a clean stop, so a crash or a hard stop (as on Windows, where a
// stop cannot be caught) still lets pages a few saves behind be merged after the restart. At most once a minute, as the file is large:
// the first save after a quiet minute is written a second later, and a busy minute's saves are written together at its end.
const HISTORY_EVERY_MS = 60 * 1000;
let historyTimer = null;
let historyLastAt = 0;
let historyBusy = false;
function scheduleHistorySave() {
  if (historyTimer) return;
  historyTimer = setTimeout(async () => {
    historyTimer = null;
    if (historyBusy) { scheduleHistorySave(); return; }
    historyBusy = true;
    historyLastAt = Date.now();
    try { await saveRecentRevisionsInBackground(); } catch (e) { console.error('[recent revisions] not kept:', e.message); } finally { historyBusy = false; }
  }, Math.max(1000, historyLastAt + HISTORY_EVERY_MS - Date.now()));
  historyTimer.unref();
}

// What each account sees: Admin and the Manager the whole workbook (version 1.6: the Manager has Admin's rights), staff the current intake and
// only their departments' students in it (shared/teams.js). Accounts with the same access share one view.

// What GET /api/data sends, made once per revision and view (as text, and compressed once per encoding), not per request.
const served = new Map(); // view -> { json, br, gz }
function servedWorkbook(user) {
  const key = viewKey(user);
  // Version 1.4 (speed): compressed on Node's worker threads (Admin's sheet is megabytes), so the server keeps answering the other
  // desks meanwhile. Everyone asking for this view before it is ready waits for the same one (compressedOnce).
  if (!served.has(key)) served.set(key, { json: JSON.stringify(sheetViewFor(user, current)) });
  return served.get(key);
}

// Just the changes since an earlier revision, for screens that already have that one. After a save,
// every open screen asks for the same thing, so each answer is made once. null if that revision is
// no longer remembered (the screen then gets the whole workbook).
const patches = new Map(); // "view:since" -> { json, gz }
// Version 1.4 (speed): the record of each view that a patch is worked out from (patch.js snapshot: each row as text), kept for this
// revision and the one before. After a save every open page asks for the changes since the revision before, and that record was
// made as the "after" of the last round, so the older workbook is no longer read back from history and written out again for each
// view. The patch is the very same as makePatch(view of base, view of current).
const viewSnaps = new Map(); // revision -> Map(view -> snapshot or null)
// Each row's JSON text, remembered per row object: a row the server holds is never changed in place (a save, a card or a task makes a
// new row object for the student it changes, and workbook.js migrateWorkbook tidies by copy), so after a save only the students that
// changed are written out again, once for every view that holds them. A row only some teams see in part (teams.js sheetViewFor) is a
// new object each time and is simply written out each time.
const rowTexts = new WeakMap();
const rowTextOf = (row) => { let t = rowTexts.get(row); if (t === undefined) { t = JSON.stringify(row); rowTexts.set(row, t); } return t; };
function keepViewSnap(revision, view, snap) {
  if (!viewSnaps.has(revision)) viewSnaps.set(revision, new Map());
  viewSnaps.get(revision).set(view, snap);
  for (const r of viewSnaps.keys()) if (r < current.revision - 1) viewSnaps.delete(r);
}
function servedPatch(user, since) {
  const view = viewKey(user);
  const key = `${view}:${since}`;
  if (patches.has(key)) return patches.get(key);
  let baseSnap = viewSnaps.has(since) && viewSnaps.get(since).has(view) ? viewSnaps.get(since).get(view) : undefined;
  if (baseSnap === undefined) {
    const base = since === current.revision ? current : history.get(since);
    if (!base) return null;
    baseSnap = snapshotOf(sheetViewFor(user, base), rowTextOf);
    if (since >= current.revision - 1) keepViewSnap(since, view, baseSnap);
  }
  const { patch, snapshot: nowSnap } = diffOf(baseSnap, sheetViewFor(user, current), rowTextOf);
  keepViewSnap(current.revision, view, nowSnap);
  if (!patch) return null;
  const json = JSON.stringify({ revision: current.revision, patch });
  const entry = { json }; // compressed once per encoding, off the main thread (compressedOnce): it was gzipped here, holding up everyone
  patches.set(key, entry);
  return entry;
}

// The dashboard numbers, made once per revision, view and intake (they are the same for everyone with
// the same access, and cheap to hold).
const dashboards = new Map();
function servedDashboard(user, intake) {
  const key = `all:${intake}`; // Admin and the Manager see the same numbers, earlier intakes included
  const hit = dashboards.get(key);
  if (hit && hit.revision === current.revision && Date.now() - hit.at < 60000) return hit.json;
  if (dashboards.size > 200) dashboards.clear();
  const json = JSON.stringify(buildDashboard(current, { sheetId: intake, includeHidden: true }));
  dashboards.set(key, { revision: current.revision, at: Date.now(), json });
  return json;
}

const CALCULATED_COLUMNS = ['FEE AFTER SCHOLARSHIP', 'REMAINING TUITION FEE'];
// The cells the two worked-out fee columns come from (calc.js feeAfterScholarship and remainingTuitionFee).
const FEE_INPUT_COLUMNS = ['GROSS FEE', 'SCHOLARSHIP', 'EARLY BIRD DISCOUNT', 'ADDITIONAL DISCOUNT', 'TUITION FEE DEPOSIT(1st Installment)',
  'TUITION FEE DEPOSIT(2nd Installment)', 'TUITION FEE DEPOSIT(3rd Installment)', 'TUITION FEE DEPOSIT(4th Installment)'];
// Version 1.6 (full check, admin 6; rule of 16 Nov): the worked-out fee columns of Admin's save are kept only on a row where a person
// changed a fee cell in that save. On every other row they stay as stored: opening All Students works them out for the eye, and a
// save of another cell (or of the order) no longer writes them for rows no one touched, nor lists them in Activity as "Changed".
function keepStoredCalculated(stored, mine) {
  if (!stored || !mine) return;
  const held = new Map();
  (stored.sheets || []).forEach((s) => (s.rows || []).forEach((r) => { if (r && r._id) held.set(r._id, r); }));
  const same = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();
  mine.sheets = mine.sheets.map((sheet) => ({ ...sheet, rows: sheet.rows.map((row) => {
    const was = row && row._id ? held.get(row._id) : null;
    if (!was || was === row) return row;
    if (CALCULATED_COLUMNS.every((c) => same(was[c], row[c]))) return row;
    if (FEE_INPUT_COLUMNS.some((c) => !same(was[c], row[c]))) return row; // a fee cell was changed: its worked-out fees go with it
    const out = { ...row };
    CALCULATED_COLUMNS.forEach((c) => { if (c in was) out[c] = was[c]; else delete out[c]; });
    return out;
  }) }));
}
// Nothing in Admin's save differs from what is stored (the order of the rows aside): nothing is written.
function sameStudents(stored, mine) {
  if (!stored || !mine || stored.sheets.length !== mine.sheets.length) return false;
  const text = (x) => JSON.stringify(x);
  return mine.sheets.every((sheet, i) => {
    const was = stored.sheets[i];
    if (!was || was.id !== sheet.id || was.rows.length !== sheet.rows.length) return false;
    const { rows: a, ...metaA } = was;
    const { rows: b, ...metaB } = sheet;
    if (text(metaA) !== text(metaB)) return false;
    const held = new Map(a.map((r) => [r._id, r]));
    return b.every((r) => { const h = held.get(r._id); return h === r || (h && text(h) === text(r)); });
  });
}
const MAX_CELL_CHARS = 5000;

// A team's cells are plain text (or a number or yes/no), not too long, and in a column the sheet has.
function cellValueError(cells, sheet, user) {
  const columns = new Set((sheet && sheet.columns) || []);
  for (const { col, value } of cells) {
    if (col.startsWith('_')) continue;
    if (!columns.has(col)) return `There is no column called ${col.slice(0, 60)} on this sheet.`;
    if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) return 'A cell can only hold text.';
    if (col === 'STUDENT SOURCE' && String(value ?? '').trim()) {
      // Only a source the portal offers. A branch too, from every team (the owner, 8 Dec 2026, CLAUDE.md answer 64: the card says first
      // that the student will then show in that branch's list).
      const v = String(value).trim();
      const known = CardFields.STORED_SOURCES.find((x) => x.toLowerCase() === v.toLowerCase());
      if (!known) return 'Please choose the Student Source from the list.';
    }
    if (String(value ?? '').length > MAX_CELL_CHARS) return `A cell can hold up to ${MAX_CELL_CHARS} characters.`;
    // Version 1.2 (a stage is not an event: the saved day is): the day of an event holds only a real date (or nothing).
    if (EVENT_DATE_COLUMNS.has(col) && String(value ?? '').trim() && !require('./dashboard-stats').isoDate(value)) return `${CardFields.columnLabel(col)} must be a real date (or empty).`;
  }
  return null;
}
const EVENT_DATE_COLUMNS = new Set(['APPLICATION SUBMISSION DATE', 'OFFER RECEIVED DATE', 'PAYMENT DATE', 'CAS REQUESTED DATE', 'CAS RECEIVED DATE',
  'VISA LODGE DATE', 'VFS ATTENDED DATE', 'VISA RECEIVED DATE', '2ND INSTALLMENT DATE', '3RD INSTALLMENT DATE', '4TH INSTALLMENT DATE', 'VISA REFUSED DATE', // version 1.6, task J: the new days
  'DEFER OFFER REQUESTED DATE', 'DEFER OFFER RECEIVED DATE']); // answer 84

// Admin's save of the whole sheet gets the same cell checks as a team's save (cellValueError), but only on the cells it changes: a
// value the server already holds (in the revision the page started from, or now) is never checked again, so an older cell never
// blocks a save. Returns null, or the answer that names the student and the column.
function adminCellError(stored, mine) {
  const key = (v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''));
  const held = new Map(); // row id -> the rows the server holds for it
  stored.filter(Boolean).forEach((wb) => (wb.sheets || []).forEach((s) => (s.rows || []).forEach((r) => {
    if (r && r._id) held.set(r._id, [...(held.get(r._id) || []), r]);
  })));
  for (const sheet of mine.sheets) {
    for (const row of sheet.rows) {
      const was = (row._id && held.get(row._id)) || [];
      if (was.includes(row)) continue; // the very row the server holds (patch.js shares unchanged rows): no cell of it changed
      const cells = Object.keys(row).filter((col) => !col.startsWith('_') && !was.some((r) => key(r[col]) === key(row[col])))
        .map((col) => ({ col, value: row[col] }));
      // Admin may set any source, a branch too, so no account is passed (that rule is for the teams).
      if (!cells.length || !cellValueError(cells, sheet, null)) continue;
      const bad = cells.find((c) => cellValueError([c], sheet, null));
      return { error: `${studentName(row)}, ${CardFields.columnLabel(bad.col.slice(0, 60))}: ${cellValueError([bad], sheet, null)}`, rowId: String(row._id || ''), col: bad.col.slice(0, 60) };
    }
  }
  return null;
}
const studentName = (row) => [row['FIRST NAME'], row['LAST NAME']].filter((v) => typeof v === 'string' && v.trim()).join(' ').slice(0, 80) || 'A student';

// All Students changes only Application Status, for every account, Admin and the Manager included (the owner, 8 Dec 2026, CLAUDE.md
// answer 66: "all the front end should be the same throughout the whole team"). Every other detail is changed on the student card,
// whose own saves (portal-api.js) do not come here. A sheet save that changes any other cell of a student the server holds is refused
// with the student and the column named; the row colour (Colour rows), students added and deleted, and the intakes themselves are the
// sheet's tools and stay as they were. The worked-out fee columns are never typed by anyone, so they are not a change.
const SHEET_ONLY_STATUS = 'Only Application Status is changed on All Students. Change this on the student card.';
function sheetCellRefusal(stored, mine, { checkFormer = true } = {}) {
  if (!stored || !mine) return null;
  const held = new Map();
  const heldSheets = new Set((stored.sheets || []).map((s) => s.id));
  (stored.sheets || []).forEach((s) => (s.rows || []).forEach((r) => { if (r && r._id) held.set(r._id, r); }));
  for (const sheet of mine.sheets || []) {
    for (const row of sheet.rows || []) {
      let was = row && row._id ? held.get(row._id) : null;
      // A student the server no longer holds but did a moment ago (Admin's Undo of Delete rows) comes back exactly as they were.
      // (Only on an intake the server holds: a new intake, an import, brings students as they were and is never looked up.)
      if (!was && row && row._id && checkFormer && heldSheets.has(sheet.id)) was = formerRow(row._id);
      if (!was || was === row) continue; // a new student, or the very row the server holds
      for (const col of new Set([...Object.keys(was), ...Object.keys(row)])) {
        if (col.startsWith('_') || col === STATUS || CALCULATED_COLUMNS.includes(col)) continue;
        if (String(was[col] ?? '') === String(row[col] ?? '')) continue;
        return { error: `${studentName(row)}, ${CardFields.columnLabel(col.slice(0, 60))}: ${SHEET_ONLY_STATUS}`, rowId: String(row._id || ''), col: col.slice(0, 60), rule: true, sheetOnlyStatus: true };
      }
    }
  }
  return null;
}

// Version 1.6 (strict data, for Admin too): the stage's needs, the lists' choices and the order of the days (teams.js rowProblem), on
// the cells Admin's save changes only. Checked on what will really be written (`next`: Admin's copy, or the merge of it with what
// others saved meanwhile) against the students as the server holds them now (`now`), so a page that is behind is held to the
// student's stage as saved, not to its own older copy (fix round 2, the review of 4 Dec 2026). A sheet the server does not hold yet (a
// new intake, an import) is not checked: it brings students as they were, it does not move them. A student who is not on the server
// now but was a moment ago (Admin's Undo of Delete rows) is compared with that copy, so putting them back exactly is never refused.
// Returns null, or the answer that names the student and the column ({ rule: true }: the page puts that student back as saved).
function adminRuleError(now, next) {
  if (!now) return null;
  const held = new Map();
  const heldSheets = new Set();
  (now.sheets || []).forEach((s) => { heldSheets.add(s.id); (s.rows || []).forEach((r) => { if (r && r._id) held.set(r._id, r); }); });
  for (const sheet of next.sheets) {
    if (!heldSheets.has(sheet.id)) continue;
    for (const row of sheet.rows) {
      const was = (row._id && held.get(row._id)) || null;
      if (was === row) continue; // the very row the server holds: nothing changed
      let before = was || {};
      let refused = rowProblem(before, row);
      if (refused && !was && row._id) { const older = formerRow(row._id); if (older) { before = older; refused = rowProblem(before, row); } }
      if (!refused) continue;
      const cells = Object.keys({ ...before, ...row }).filter((c) => !c.startsWith('_') && String(before[c] ?? '').trim() !== String(row[c] ?? '').trim());
      const col = cells.includes(STATUS) ? STATUS : (cells[0] || STATUS);
      return { error: `${studentName(row)}: ${refused.replace(/\n\n• /, ' ').replace(/\n• /g, ', ')}`, rowId: String(row._id || ''), col: col.slice(0, 60), rule: true };
    }
  }
  return null;
}
// The student as one of the recent saved versions held them (newest first), or null: only looked for when a student Admin's save
// brings back is refused, so it costs nothing on an ordinary save.
function formerRow(id) {
  const needle = `"_id":${JSON.stringify(String(id))}`;
  for (const [, text] of history.newest().reverse()) {
    if (!text.includes(needle)) continue;
    try {
      for (const sh of JSON.parse(text).sheets || []) for (const r of sh.rows || []) if (r && r._id === id) return r;
    } catch (e) { /* an unreadable version: look at the next */ }
  }
  return null;
}

// A team's save: its copy only holds its own students, so instead of merging whole workbooks, each
// cell it changed is checked against its rules and written onto the current workbook. Anything
// outside the rules refuses the whole save (the page never offers it, so that means tampering or a
// stale page).
// `checked`: the add-student form has already looked for duplicates (it may add a brother or sister on the family phone once a person says so).
// `restored` ({ rowId, cols }): the card's Undo putting back exactly what this server replaced a moment ago (portal-api.js setColumns).
function teamSave(req, parsed, { checked = false, fromSheet = false, restored = null } = {}) {
  const base = current && (parsed.baseRevision === current.revision ? current : history.get(parsed.baseRevision));
  if (!base) return { status: 409, body: { error: 'conflict', revision: current ? current.revision : 0 } };
  // The sheet as this account got it (every student for the Application and Mock teams); the card's own saves are built on viewFor.
  const baseView = fromSheet ? sheetViewFor(req.user, base) : viewFor(req.user, base);
  let mineView;
  try {
    mineView = parsed.patch ? applyPatch(baseView, parsed.patch) : { sheets: parsed.sheets };
  } catch (e) {
    return { status: 409, body: { error: 'conflict', revision: current.revision } };
  }
  if (!mineView || !Array.isArray(mineView.sheets)
    || !mineView.sheets.every((s) => s && typeof s.id === 'string' && Array.isArray(s.rows)
      && s.rows.every((r) => r && typeof r === 'object' && !Array.isArray(r)))) return { status: 400, body: { error: 'The sheet that was sent could not be read. Reload the page and try again.' } };
  // All Students changes only Application Status, for every team (the owner, 8 Dec 2026, CLAUDE.md answer 66; before, the Application and
  // Mock Teams' other cells were left out quietly and the other teams typed in their columns): any other cell of a student refuses the
  // save, with the student and the column named (sheetCellRefusal), before the team's own column rules are asked. A row's colour, the
  // students a team adds and deletes keep their own rules (teams.js canColor, canDelete). The Student Source is one of those cells (answer
  // 64: it is changed on the card, with its warning). The card's own saves (portal-api setColumns) come here too, with `fromSheet` false,
  // and are not touched.
  if (fromSheet) {
    const onlyStatus = sheetCellRefusal(baseView, mineView, { checkFormer: false }); // a team's Undo never brings a deleted student back
    if (onlyStatus) {
      activity.record(req, req.user, 'Change refused', { app: 'Student Details', changes: [onlyStatus.error] });
      return { status: 400, body: onlyStatus };
    }
  }
  const worked = teamChanges(req.user, baseView, mineView, CALCULATED_COLUMNS);
  const { errors, adds, deletes } = worked;
  const changes = worked.changes;
  if (errors.length) {
    activity.record(req, req.user, 'Change refused', { app: 'Student Details', changes: errors });
    return { status: 403, body: { error: errors.join(' ') } };
  }
  // Someone else saved after this page's copy: the page is told to fetch its fresh view, so it never claims a revision whose
  // other edits it has not seen (and then sends an old cell back over a newer one).
  const behind = base !== current;
  // A cell the Application Team typed on the sheet is left out (above): the page is told to reload, so it never shows it as saved.
  const dropped = changes.length !== worked.changes.length || adds.length !== worked.adds.length || deletes.length !== worked.deletes.length;
  if (!changes.length && !adds.length && !deletes.length && !dropped) return { status: 200, body: { ok: true, revision: current.revision, reload: behind } };
  if (adds.length > 50) { // a person adds students one or a few at a time; thousands in one save is a mistake or an attack
    activity.record(req, req.user, 'Change refused', { app: 'Student Details', changes: [`Tried to add ${adds.length} students in one save`] });
    return { status: 403, body: { error: 'You can add up to 50 students in one save.' } };
  }
  const conflict = () => ({ status: 409, body: { error: 'conflict', revision: current.revision } });
  // Teams work on the intakes in their view as it is now (shared/teams.js viewFor: the newest intake, and an earlier one while the
  // Application or Mock Team still has students at its stage there; a branch on every intake). New students go on the newest only.
  const intake = newestSheet(current.sheets.filter((s) => !s.hidden));
  const inIntake = (sheetId) => Boolean(intake) && sheetId === intake.id;
  const inViewNow = (sheetId, row) => inView(req.user, current, sheetId, row);
  // Why a student is not in the view now: the intake closed for this team, or the student moved to a stage the team does not have.
  const outWhy = (sheetId, row) => (browsesAll(req.user) && !worksOn(req.user, row) ? `the student is at ${String(row[STATUS] || '').trim() || 'no stage'}, which your team can only look at`
    : !inIntake(sheetId) && (!intake || seesRow(req.user, row)) ? 'a newer intake was started meanwhile' : 'the student moved to another stage meanwhile');
  // Every cell sent is checked, also the ones the Application Team's sheet save then leaves out, so a damaged value is still refused.
  const cellError = cellValueError(worked.changes.map((c) => ({ col: c.col, value: c.value }))
    .concat(adds.flatMap((a) => Object.keys(a.row).map((col) => ({ col, value: a.row[col] })))), intake, req.user);
  if (cellError) return { status: 400, body: { error: cellError } };
  // A new student is checked as a whole (version 1.6, teams.js addProblem): the lists' choices, the order of the days. Adding a
  // student is not a move: a team's new student starts at its department's own stage (teamChanges allows no other), which counts as
  // already there, so the Mock Team still adds a student at Mock Stage without the application details the form cannot hold (the
  // review of 4 Dec 2026: every add by the Mock Team was refused). Admin's Add student follows the same rule (portal-api.js addStudent).
  const addRefused = adds.map((a) => addProblem(a.row)).find(Boolean);
  if (addRefused) return { status: 400, body: { error: addRefused } };
  if (!changes.length && !adds.length && !deletes.length) return { status: 200, body: { ok: true, revision: current.revision, reload: behind || dropped } };
  // A Student Source is stored with the portal's own spelling ("social media" is kept as "Social Media"), so it is counted as one source.
  const sourceSpelling = (v) => CardFields.STORED_SOURCES.find((x) => x.toLowerCase() === String(v ?? '').trim().toLowerCase()) || v;
  changes.forEach((c) => { if (c.col === 'STUDENT SOURCE') c.value = sourceSpelling(c.value); });
  adds.forEach((a) => { if (a.row['STUDENT SOURCE']) a.row['STUDENT SOURCE'] = sourceSpelling(a.row['STUDENT SOURCE']); });
  // A new student whose email or phone is already on the sheet is refused here too, as the Add student form refuses it: the
  // sheet's own save is never a way round the duplicate check.
  if (adds.length && !checked) {
    const emailOf = (r) => String(r.EMAIL ?? '').trim().toLowerCase();
    const phoneOf = (r) => { const d = String(r['CONTACT NUMBER'] ?? '').replace(/\D/g, ''); return d.length >= 7 ? d.slice(-10) : ''; };
    const emails = new Set(); const phones = new Set();
    current.sheets.forEach((sh) => sh.rows.forEach((r) => { if (emailOf(r)) emails.add(emailOf(r)); if (phoneOf(r)) phones.add(phoneOf(r)); }));
    for (const a of adds) {
      const em = emailOf(a.row); const ph = phoneOf(a.row);
      if ((em && emails.has(em)) || (ph && phones.has(ph))) {
        return { status: 409, body: { error: 'This student is already on the sheet (the same email or phone). Search for them instead of adding them again.', duplicate: true, revision: current.revision } };
      }
      if (em) emails.add(em); if (ph) phones.add(ph);
    }
  }
  // The rules were checked against the revision the page had, which may be older. Each change is checked again
  // against the student as the server has them now (someone may have moved them on, or changed their source,
  // meanwhile), so an old page can never change what the rules no longer allow.
  const rowsNow = new Map();
  current.sheets.forEach((s) => s.rows.forEach((r) => rowsNow.set(`${s.id}\u0000${r._id}`, r)));
  // What could not be saved, one line per cell (the owner, 28 Nov 2026: no typed work lost). A cell the rules no longer allow, or one
  // someone else changed meanwhile, is left out and named; every other change of the same save is kept. Before, one such cell
  // refused the whole save, and the person lost every edit when the page was reloaded.
  const notSaved = [];
  const nameOfRow = (row) => (row ? [row['FIRST NAME'], row['LAST NAME']].filter(Boolean).join(' ') : '') || 'A student';
  const skip = (row, col, why) => { notSaved.push({ rowId: row ? row._id : '', name: nameOfRow(row), col: col === '_color' ? 'Row colour' : col, why }); };
  // A cell someone else changed after this page's copy, to a value other than this save's, is not overwritten silently (see cellClashes).
  let kept = changes;
  if (behind) {
    const baseRows = new Map();
    const changedByOthers = othersChangedSince(parsed.baseRevision, req.user && req.user.id);
    base.sheets.forEach((s) => s.rows.forEach((r) => baseRows.set(`${s.id}\u0000${r._id}`, r)));
    kept = changes.filter((c) => {
      if (c.col.startsWith('_')) return true;
      const b = baseRows.get(`${c.sheetId}\u0000${c.rowId}`); const n = rowsNow.get(`${c.sheetId}\u0000${c.rowId}`);
      if (!b || !n) return true;
      const bv = String(b[c.col] ?? ''); const nv = String(n[c.col] ?? ''); const mv = String(c.value ?? '');
      const clash = nv !== bv && nv.trim() !== mv.trim() && changedByOthers(c.rowId, c.col);
      if (clash) skip(n, c.col, `someone else changed it to "${nv.slice(0, 60)}" meanwhile`);
      return !clash;
    });
  }
  const updates = new Map(); // "sheet\0row" -> { col: value }
  const statusChanges = [];
  for (const c of kept) {
    const key = `${c.sheetId}\u0000${c.rowId}`;
    const row = rowsNow.get(key);
    if (!row) { skip(null, c.col, 'the student was removed from the sheet meanwhile'); continue; }
    // Answer 98: the Application Team and the Mock Team move the stage of every student on their All Students (every open intake), not
    // only those at their own stage; checkMove below decides, with the student as stored.
    const everyStage = c.col === STATUS && movesEveryStage(req.user) && browsesAll(req.user) && current.sheets.some((s) => s.id === c.sheetId && !s.hidden);
    if (!everyStage && !inViewNow(c.sheetId, row)) { skip(row, c.col, outWhy(c.sheetId, row)); continue; }
    // The row colour has its own rule (canColor); every other cell except the stage follows the normal edit rule.
    if (c.col === '_color' ? !canColor(req.user, row) : c.col !== STATUS && !canEdit(req.user, c.col, row)) { skip(row, c.col, 'your account can no longer change it'); continue; }
    if (c.col === STATUS) { statusChanges.push(c); continue; } // checked below, with the student's other details as they will be saved
    updates.set(key, { ...(updates.get(key) || {}), [c.col]: c.value });
  }
  for (const c of statusChanges) {
    const key = `${c.sheetId}\u0000${c.rowId}`;
    const row = rowsNow.get(key);
    // The move from the stage the student is at now, with their details as they will be saved.
    const from = String(row[STATUS] ?? '').trim();
    // A stage is stored without stray spaces ("Application Stage " would not match the rules and the dashboard).
    const to = String(c.value ?? '').trim();
    if (from === to) continue; // someone already moved them there
    const check = checkMove(req.user, { ...row, ...updates.get(key), 'STUDENT SOURCE': row['STUDENT SOURCE'] }, to, from);
    if (!check.ok) { skip(row, STATUS, String(check.message || `the move from ${from || 'no status'} to ${to || 'no status'} is not allowed now`).replace(/:\n\n• /, ': ').replace(/\n• /g, ', ')); continue; } // the list too, on one line (the workflow review of 8 Dec 2026)
    updates.set(key, { ...(updates.get(key) || {}), [STATUS]: to });
  }
  // Version 1.6 (strict data): each student's changes together, as they will be saved: the stage's needs, the lists' choices and the
  // order of the days (teams.js rowProblem, only the changed cells). A refused student keeps everything as it was (none of that
  // student's changes is written); the sheet's other students are saved and the refused one is named. The card's own save is refused whole.
  for (const [key, u] of [...updates]) {
    const row = rowsNow.get(key);
    // (An Undo's columns put back as they were: their list and day order are not asked again, what the stage needs always is.)
    const kept = restored && restored.rowId === row._id ? restored.cols : [];
    const refused = rowProblem(row, { ...row, ...u }, { kept });
    if (!refused) continue;
    if (!fromSheet) return { status: 400, body: { error: refused } };
    updates.delete(key);
    skip(row, STATUS in u ? STATUS : Object.keys(u)[0], refused.replace(/\n\n• /, ' ').replace(/\n• /g, ', '));
  }
  // A student deleted by the team must still exist and still be one this team may delete.
  const removed = new Set();
  for (const d of deletes) {
    const key = `${d.sheetId}\u0000${d.rowId}`;
    const row = rowsNow.get(key);
    if (!row) continue; // already gone
    if (!inViewNow(d.sheetId, row) || !canDelete(req.user, row)) { skip(row, 'Delete', 'the student can no longer be deleted from your account (it was kept)'); continue; }
    removed.add(key);
  }
  // The student card's own saves (setColumns, adding a student) are one change each: all of it or none, as before.
  if (notSaved.length && !fromSheet) return { status: 409, body: { error: 'conflict', revision: current.revision, notSaved: notSaved.slice(0, 20) } };
  if (notSaved.length) activity.record(req, req.user, 'Change refused', { app: 'Student Details', changes: notSaved.slice(0, 20).map((x) => `${x.name}, ${x.col}: not saved, ${x.why}`) });
  if (adds.some((a) => !inIntake(a.sheetId))) return conflict();
  // New students go at the end of their (visible) sheet, with an id no other student has.
  const allIds = new Set(current.sheets.flatMap((s) => s.rows.map((r) => r._id)));
  const added = new Map(); // sheet id -> [rows]
  for (const a of adds) {
    const sheet = current.sheets.find((s) => s.id === a.sheetId);
    if (!sheet || sheet.hidden || typeof a.row._id !== 'string' || allIds.has(a.row._id) || !ROW_ID.test(a.row._id)) {
      return { status: 409, body: { error: 'conflict', revision: current.revision } };
    }
    allIds.add(a.row._id);
    added.set(a.sheetId, [...(added.get(a.sheetId) || []), a.row]);
  }
  const before = current;
  const next = {
    ...current,
    revision: current.revision + 1,
    sheets: current.sheets.map((s) => ({
      ...s,
      rows: [
        ...s.rows.filter((r) => !removed.has(`${s.id}\u0000${r._id}`)).map((r) => {
          const u = updates.get(`${s.id}\u0000${r._id}`);
          return u ? { ...r, ...u } : r;
        }),
        ...(added.get(s.id) || []),
      ],
    })),
  };
  // Nothing left to write (every cell was one of those above): the page is told what was not saved and fetches its fresh view.
  if (!updates.size && !removed.size && !added.size) return { status: 200, body: { ok: true, revision: current.revision, reload: true, notSaved: notSaved.slice(0, 20) } };
  writeWorkbook(next, req.user && req.user.id);
  recordChanges(req, before, next);
  // A student moved to another stage leaves this team's view, and a new one is stored as the server
  // checked it: either way the page fetches its fresh view.
  // Version 1.6 (full check, branches 5): a move that leaves the student in this account's view exactly as the page holds them (a
  // branch's own student, at any stage) needs no fresh view, so the page keeps its Undo; a student who leaves the view, or whose
  // row reads differently at the new stage, still makes the page fetch its fresh view.
  const reload = behind || dropped || notSaved.length > 0 || adds.length > 0 || deletes.length > 0 || lastCaseFixes > 0
    || (changes.some((c) => c.col === 'APPLICATION STATUS') && !movesStayAsSent(req.user, next, mineView, changes, fromSheet));
  return { status: 200, body: { ok: true, revision: next.revision, reload, ...(notSaved.length ? { notSaved: notSaved.slice(0, 20) } : {}) } };
}

// True when every student this save moved to another stage is still in the account's view of `next`, with each cell as the page
// sent it (the worked-out fee columns aside: the page works them out itself).
function movesStayAsSent(user, next, mineView, changes, fromSheet) {
  try {
    const view = fromSheet ? sheetViewFor(user, next) : viewFor(user, next);
    const rowIn = (wb, sheetId, rowId) => { const sh = (wb.sheets || []).find((x) => x.id === sheetId); return sh ? sh.rows.find((r) => r && r._id === rowId) : null; };
    const plain = (r) => Object.keys(r).filter((k) => !CALCULATED_COLUMNS.includes(k)).sort().map((k) => [k, String(r[k] ?? '')]).filter(([, v]) => v !== '');
    return changes.filter((c) => c.col === 'APPLICATION STATUS').every((c) => {
      const there = rowIn(view, c.sheetId, c.rowId);
      const sent = rowIn(mineView, c.sheetId, c.rowId);
      return Boolean(there && sent) && JSON.stringify(plain(there)) === JSON.stringify(plain(sent));
    });
  } catch (e) { return false; }
}

// Answers a team's save (see teamSave, which does the work and is also used when a team adds a student from the card form).
function handleTeamSave(req, res, parsed) {
  const out = teamSave(req, parsed, { fromSheet: true });
  return sendJSON(res, out.status, out.body);
}

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };

// Every save says which revision it was based on. If someone else saved since (another tab or device),
// the two are merged cell by cell against that revision and the merged workbook is sent back. Only if
// that revision is no longer remembered (e.g. after a restart) is the save refused with 409.
async function handleSave(req, res) {
  // Who may save is settled before the body is read: a view-only account (or a stale tab) sending the whole workbook no longer has up
  // to 20 MB read and parsed only to be refused. The login itself was checked before this is reached (requireAuth).
  if (!req.user) return sendJSON(res, 401, { error: 'Please log in again.' });
  if (isReadOnly(req.user)) return sendJSON(res, 403, { error: 'Your account can only view students.' });
  // A data.json that is there but could not be read is never replaced by whatever a page sends: that page may hold only part of the
  // students, or none. A new installation always has a workbook (loadWorkbook makes a blank one), so it is never refused here.
  if (!current && fs.existsSync(DATA_FILE)) return notLoaded(res);
  let parsed;
  try {
    parsed = await readJSONBody(req, MAX_BODY_BYTES);
  } catch (e) {
    return sendJSON(res, e.statusCode || 400, { error: e.message });
  }
  if (teamOf(req.user)) return handleTeamSave(req, res, parsed || {});
  // Usually just the changes since the revision the page has; rebuilt into the whole workbook here.
  // If that revision is gone (e.g. after a restart) the page is told to send the whole workbook.
  if (parsed && parsed.patch && current) {
    const base = parsed.baseRevision === current.revision ? current : history.get(parsed.baseRevision);
    let full = null;
    try {
      full = base && applyPatch(base, parsed.patch);
    } catch (e) { /* doesn't fit: ask for the whole workbook */ }
    if (!full) return sendJSON(res, 412, { error: 'send-full' });
    parsed = { sheets: full.sheets, activeSheetId: full.activeSheetId, baseRevision: parsed.baseRevision };
  }
  if (!isValidWorkbook(parsed)) return sendJSON(res, 400, { error: 'The sheet that was sent could not be read. Reload the page and try again.' });
  // A tab opened before a column rename still sends the old names.
  const mine = migrateWorkbook({ sheets: parsed.sheets, activeSheetId: parsed.activeSheetId });
  try {
    if (!current || parsed.baseRevision === current.revision) {
      keepStoredCalculated(current, mine);
      if (current && sameStudents(current, mine)) return sendJSON(res, 200, { ok: true, revision: current.revision });
      const onlyStatus = sheetCellRefusal(current, mine);
      if (onlyStatus) { activity.record(req, req.user, 'Change refused', { app: 'Student Details', changes: [onlyStatus.error] }); return sendJSON(res, 400, onlyStatus); }
      const bad = adminCellError([current], mine) || adminRuleError(current, mine);
      if (bad) return sendJSON(res, 400, bad);
      const before = current;
      const revision = (current ? current.revision : num(parsed.baseRevision)) + 1;
      const next = ensureRowIds({ revision, sheets: mine.sheets, activeSheetId: mine.activeSheetId });
      writeWorkbook(next, req.user && req.user.id);
      recordChanges(req, before, next);
      return sendJSON(res, 200, { ok: true, revision, ...(lastCaseFixes ? { reload: true } : {}) });
    }
    const base = history.get(parsed.baseRevision);
    if (!base) return sendJSON(res, 409, { error: 'conflict', revision: current.revision });
    keepStoredCalculated(base, mine);
    // What this page changed is what differs from the copy it started from (others' saves since then are merged below).
    const onlyStatus = sheetCellRefusal(base, mine);
    if (onlyStatus) { activity.record(req, req.user, 'Change refused', { app: 'Student Details', changes: [onlyStatus.error] }); return sendJSON(res, 400, onlyStatus); }
    const bad = adminCellError([base, current], mine);
    if (bad) return sendJSON(res, 400, bad);
    // A cell someone else changed meanwhile to another value is never overwritten without a word: the page says so and reloads.
    // The worked-out fee columns are never typed by anyone, so they are never a clash.
    const changedByOthers = othersChangedSince(parsed.baseRevision, req.user && req.user.id);
    const clashes = cellClashes(base, current, mine).filter((c) => !CALCULATED_COLUMNS.includes(c.col) && changedByOthers(c.rowId, c.col));
    // Those cells keep the other person's value and are named; every other change of this save is merged and kept (the owner,
    // 28 Nov 2026: before, one such cell refused the whole save, and reloading lost every edit).
    const notSaved = [];
    if (clashes.length) {
      const theirs = new Map();
      current.sheets.forEach((sh) => sh.rows.forEach((r) => theirs.set(r._id, r)));
      const wanted = new Map(clashes.map((c) => [`${c.rowId}\u0000${c.col}`, c]));
      mine.sheets = mine.sheets.map((sh) => ({ ...sh, rows: sh.rows.map((r) => {
        const t = theirs.get(r._id);
        if (!t) return r;
        let out = r;
        Object.keys({ ...r, ...t }).forEach((col) => {
          if (!wanted.has(`${r._id}\u0000${col}`)) return;
          if (out === r) out = { ...r };
          out[col] = t[col] ?? '';
          notSaved.push({ rowId: r._id, name: [t['FIRST NAME'], t['LAST NAME']].filter(Boolean).join(' ') || 'A student', col, why: `someone else changed it to "${String(t[col] ?? '').slice(0, 60)}" meanwhile` });
        });
        return out;
      }) }));
    }
    const before = current;
    const merged = { revision: current.revision + 1, ...mergeWorkbooks(base, current, mine) };
    // What will really be written, against the students as saved now (fix round 2): nothing is written when it is refused.
    const refused = adminRuleError(current, merged);
    if (refused) return sendJSON(res, 400, refused);
    if (!notSaved.length && sameStudents(current, merged)) return sendJSON(res, 200, { ok: true, revision: current.revision, merged: true, workbook: current });
    if (notSaved.length) activity.record(req, req.user, 'Change refused', { app: 'Student Details', changes: notSaved.slice(0, 20).map((x) => `${x.name}, ${x.col}: not saved, ${x.why}`) });
    writeWorkbook(merged, req.user && req.user.id);
    recordChanges(req, before, merged);
    return sendJSON(res, 200, { ok: true, revision: merged.revision, merged: true, workbook: merged, ...(notSaved.length ? { notSaved: notSaved.slice(0, 20) } : {}) });
  } catch (e) {
    console.error('[save]', e);
    return sendJSON(res, 500, { error: 'The change could not be saved on the server. Please try again in a moment.' });
  }
}

// Who is looking at which cell, shown by their name and a colour (each browser tab has its own id the
// page makes up). Kept in memory only: a peer that stops reporting for PRESENCE_TTL_MS disappears.
const PRESENCE_TTL_MS = 15000;
const PEER_COLORS = ['#e8710a', '#188038', '#9334e6', '#d93025', '#0b8a8a', '#c2185b', '#7b5e00', '#1a73e8'];
const peers = new Map(); // "account:tab" -> { n, tab, seen, sheetId, rowId, col, editing, name }
let nextPeerNumber = 1;
const MAX_STREAMS_PER_ACCOUNT = 20;
// Each tab is known by its account and the id the page made up, so nobody can take over (or close) someone else's.
const tabKey = (user, tab) => `${user ? user.id : '-'}:${tab}`;
const tabOf = (v) => (typeof v === 'string' ? v.slice(0, 40) : '');

function recordPresence(body, user) {
  const tab = tabOf(body.id);
  if (!tab) return;
  const now = Date.now();
  peers.forEach((p, key) => { if (now - p.seen > PRESENCE_TTL_MS) peers.delete(key); });
  const key = tabKey(user, tab);
  const peer = peers.get(key) || { n: nextPeerNumber++, tab };
  Object.assign(peer, {
    seen: now,
    sheetId: typeof body.sheetId === 'string' ? body.sheetId.slice(0, 80) : null,
    rowId: typeof body.rowId === 'string' ? body.rowId.slice(0, 80) : null,
    col: typeof body.col === 'string' ? body.col.slice(0, 80) : null,
    editing: Boolean(body.editing),
    name: user ? user.name : null,
  });
  peers.set(key, peer);
}

// The students each view holds, for showing only the cursors that sit on them (made once per revision and view).
const visibleCells = new Map(); // view -> { revision, set of "sheet\0row" }
function visibleTo(user) {
  const key = viewKey(user);
  const hit = visibleCells.get(key);
  if (hit && current && hit.revision === current.revision) return hit.set;
  const set = new Set();
  if (current) sheetViewFor(user, current).sheets.forEach((sh) => sh.rows.forEach((r) => set.add(`${sh.id}\u0000${r._id}`)));
  visibleCells.set(key, { revision: current ? current.revision : null, set });
  return set;
}

// Everyone else's tabs. Someone who doesn't see a student isn't told who is looking at that student, or where.
function othersThan(key, user) {
  const out = [];
  const seeAll = !user || hasAdminRights(user);
  const seen = seeAll ? null : visibleTo(user);
  peers.forEach((p, k) => {
    if (k === key) return;
    const shown = seeAll || (p.sheetId && p.rowId && seen.has(`${p.sheetId}\u0000${p.rowId}`));
    if (!shown) return;
    out.push({
      id: p.tab, name: p.name || 'User ' + p.n, color: PEER_COLORS[(p.n - 1) % PEER_COLORS.length],
      sheetId: p.sheetId, rowId: p.rowId, col: p.col, editing: p.editing,
    });
  });
  return out;
}

// Server-sent events: each open tab holds a connection and is pushed the state the moment anything
// changes (someone moves their cursor, someone saves), instead of asking over and over.
const streams = new Map(); // "account:tab" -> { res, user, sessionKey }

// A stream whose login has ended (logged out, removed, disabled) is closed; one whose role or teams changed sees what the
// account sees now. Returns false when the stream was closed.
function refreshStream(entry, key) {
  const user = accounts.userForSessionKey(entry.sessionKey);
  if (!user) {
    streams.delete(key);
    peers.delete(key);
    try { entry.res.end(); } catch (e) { /* already gone */ }
    return false;
  }
  entry.user = user;
  return true;
}

function stateFor(key, user) {
  return { revision: current ? current.revision : null, peers: othersThan(key, user) };
}

function broadcast() {
  streams.forEach((entry, key) => {
    if (!refreshStream(entry, key)) return;
    try { entry.res.write('data: ' + JSON.stringify(stateFor(key, entry.user)) + '\n\n'); } catch (e) { /* closed; cleaned up below */ }
  });
}

function handleEvents(req, res) {
  const tab = tabOf(new URL(req.url, 'http://x').searchParams.get('id') || '');
  if (!tab) return sendJSON(res, 400, { error: 'id required' });
  const key = tabKey(req.user, tab);
  const prefix = tabKey(req.user, '');
  if (!streams.has(key) && [...streams.keys()].filter((k) => k.startsWith(prefix)).length >= MAX_STREAMS_PER_ACCOUNT) {
    return sendJSON(res, 429, { error: 'Too many open tabs.' });
  }
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform',
    Connection: 'keep-alive', 'X-Accel-Buffering': 'no',
  });
  res.write('retry: 1000\n\n');
  const old = streams.get(key);
  if (old) try { old.res.end(); } catch (e) { /* already gone */ }
  streams.set(key, { res, user: req.user, sessionKey: req.sessionKey });
  res.write('data: ' + JSON.stringify(stateFor(key, req.user)) + '\n\n');
  req.on('close', () => {
    const now = streams.get(key);
    if (!now || now.res !== res) return;
    streams.delete(key);
    peers.delete(key); // closed tab: its box vanishes at once
    broadcast();
  });
}
setInterval(() => streams.forEach((entry, key) => {
  if (!refreshStream(entry, key)) return;
  try { entry.res.write(': ping\n\n'); } catch (e) { /* ignore */ }
}), 15000).unref();

async function handlePresence(req, res) {
  let body;
  try {
    body = await readJSONBody(req, 4096);
  } catch (e) {
    return sendJSON(res, e.statusCode || 400, { error: e.message });
  }
  recordPresence(body, req.user);
  broadcast();
  return sendJSON(res, 200, stateFor(tabKey(req.user, tabOf(body.id)), req.user));
}

// Universities (the owner, 17 Nov 2026): kept by the automatic readings only (the Navitas toolkit, the course pages).
// Nobody adds, edits or deletes a university by hand; the team may only correct the dates of the intakes.
// Answer 71 (10 Dec 2026): an account that does not see the University Partner (the Mock Team, the branches, the Follow-up Team) is not
// told which partner portals a university's page was read from either: no "Sources: Real Dreams ..., Adventus ..." line and no
// "Partners differ" (the page's profile.source, profile.others, profile.readings and the Route2Uni record). The figures, courses,
// pictures and the Navitas toolkit's own sheet stay; nothing stored changes.
function partnerFreeFacts(user, uni) {
  if (!uni || require('../shared/teams').seesPartner(user)) return uni;
  const out = { ...uni };
  if (out.profile && typeof out.profile === 'object') {
    const { source, others, readings, readAt, key, ...rest } = out.profile; // eslint-disable-line no-unused-vars
    out.profile = rest;
  }
  if (out.source && typeof out.source === 'object') { const { route2uni, ...keep } = out.source; out.source = Object.keys(keep).length ? keep : null; } // eslint-disable-line no-unused-vars
  return out;
}
// Who to ask about a university's intake and where to look (Coverage, Admin and the Manager; 11 Dec 2026): the partner NIEC applies
// through (Apply through), else the partner its page is read from; that partner's first contact email on its B2B card; the
// university's own website. Read only; nothing is sent.
function askPartnerOf(u) {
  if (!u) return null;
  let partner = '';
  try { const e = applyThrough.find(u.name); partner = (e && e.partner) || ''; } catch (err) { partner = ''; }
  const P = u.profile && typeof u.profile === 'object' ? u.profile : null;
  if (!partner && P && !P.own && P.source && P.source.partner) partner = P.source.partner;
  let email = '';
  if (partner) {
    try {
      const { samePartner } = require('./partner-names');
      const card = b2b.all().find((c) => samePartner(c.name, partner));
      email = ((card && card.contacts) || []).map((c) => String(c.email || '').trim()).find((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)) || '';
    } catch (err) { email = ''; }
  }
  const site = String(u.website || (P && P.website) || '').trim();
  return { partner, email, website: /^https?:\/\//i.test(site) ? site : '' };
}
// The coverage, worked out once per version of Universities, day and backup compared with (each backup is read once and its counts kept).
const CourseList = require('./course-list');
let coverageMemo = null;
const backupCounts = new Map(); // backup id -> the universities of that backup (only the newest one compared with is kept)
function coverageNow() {
  const universities = facts.all();
  const last = (typeof partnerRefresh !== 'undefined' && partnerRefresh.lastRun()) || null;
  let pick = null;
  try { pick = CourseList.backupBefore(backups.list(), last && (last.started || last.at)); } catch (e) { pick = null; }
  const key = [localDate(), pick ? pick.id : ''].join('|');
  if (coverageMemo && coverageMemo.universities === universities && coverageMemo.key === key) return coverageMemo.value;
  let then = null;
  if (pick) {
    if (!backupCounts.has(pick.id)) { backupCounts.clear(); const snap = backups.read(pick.id); backupCounts.set(pick.id, snap && Array.isArray(snap.facts) ? snap.facts : null); }
    then = backupCounts.get(pick.id);
  }
  let runs = [];
  try { runs = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'partner-refresh.json'), 'utf8')).runs || []; } catch (e) { runs = last ? [last] : []; }
  const value = CourseList.coverage({ universities, seasons: IntakeWindow.choices(), list: (s) => facts.list('', s), pageData: pageDataOf,
    sinceUniversities: then, since: then && pick ? pick.createdAt : null, runs, duplicates: facts.duplicates().length, askOf: askPartnerOf });
  coverageMemo = { universities, key, value };
  return value;
}
async function handleFacts(req, res, urlPath) {
  const id = (urlPath.match(/^\/api\/facts\/([a-f0-9]{12})/) || [])[1];
  if (req.method === 'GET') {
    // Assign task (the owner, 20 Nov 2026): one university's intake, course levels, locations and courses for its dropdowns.
    if (id && urlPath.endsWith('/choices')) {
      const u = facts.get(id);
      if (!u) return sendJSON(res, 404, { error: 'No such university.' });
      const d = FP.pageData(u);
      const levels = Levels.LIST_ORDER.filter((l) => d.courses.some((c) => c.level === l)); // with a college's "Foundation or Year One" (version 1.6)
      // The months of the intake worked on that this university has courses in (intake-window.js: January, May or September, whichever comes next).
      const w = FP.focus();
      const intakes = w.starts.filter((m) => d.courses.some((c) => String(c.start || '').includes(m)));
      return sendJSON(res, 200, { name: u.name, intakes: intakes.length ? intakes : [d.intake], levels, campuses: FP.campusesOf(u, d.courses), courses: d.courses.map((c) => ({ name: c.name, level: c.level, campus: c.campus || '', start: c.start || '' })) });
    }
    // Version 1.6 (the owner, 4 Dec 2026, answer 26): the tiles of "Which intake are you looking for?", and the list of one intake
    // (?intake=2027-05): each card's courses, deadline and "closed" for that intake only. An intake not read gives the list as before.
    if (urlPath === '/api/facts/intakes') return sendJSON(res, 200, { suggested: IntakeWindow.suggested(), intakes: facts.intakes() });
    // Version 1.6 (D2): Admin's "Possible duplicates": pairs of pages that look like one university by the one name rule.
    if (urlPath === '/api/facts/duplicates') {
      if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Only Admin and the Manager merge pages.' });
      return sendJSON(res, 200, { pairs: facts.duplicates() });
    }
    // Coverage (11 Dec 2026, Admin and the Manager): is each intake full? Per intake the universities with courses, naming it only and
    // with nothing, the courses without a fee, an entry requirement or a date; per partner reading its courses per intake and the change
    // since the daily backup taken before the last partner reading (course-list.js). Read only.
    if (urlPath === '/api/facts/coverage') {
      if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Only Admin and the Manager see the coverage.' });
      return sendJSON(res, 200, coverageNow());
    }
    if (!id) {
      const q = new URL(req.url, 'http://x').searchParams;
      const season = IntakeWindow.byCode(q.get('intake'));
      // A university with no partner to apply through (no B2B partner and no direct route) says so: "No active partner" (the owner,
      // 5 Dec 2026: to apply there, NIEC first finds a representative).
      const partnered = (name) => { try { const e = applyThrough.find(name); return Boolean(e && (e.partner || e.direct)); } catch (err) { return true; } };
      // The Courses view (11 Dec 2026, ?courses=1): every course of the intake, each university with its own, shaped as a search's answer.
      const everyCourse = q.get('courses') === '1';
      const words = (q.get('q') || '').slice(0, 100);
      const list = (everyCourse ? facts.courseList(words, season) : facts.list(words, season)).map((u) => (partnered(u.name) ? u : { ...u, noPartner: true }));
      if (!everyCourse && !String(q.get('q') || '').trim()) return sendJSON(res, 200, pictureFree(req.user, list));
      // A course search: each matching course with its page on the university's own website, when the sitemap reading found it.
      const links = courseLinks.all(facts.all());
      const linkOf = (uid, c) => links[linkKey(uid, c)] || links[linkKey(uid, bareCourse(c))] || '';
      // The route NIEC applies through (Apply through: a B2B partner, or Direct), for Admin and the Manager only (answers 68 to 71).
      const routeOf = hasAdminRights(req.user) ? (name) => { try { const e = applyThrough.find(name); return e && e.partner ? (e.direct ? `Direct (${e.partner})` : e.partner) : ''; } catch (err) { return ''; } } : () => '';
      // A direct route's course is found by the line it was written on as well (`full`, version 1.6, fix round 2).
      return sendJSON(res, 200, pictureFree(req.user, list.map((u) => { const route = routeOf(u.name); return u.courses ? { ...u, ...(route ? { route } : {}), courses: u.courses.map((c) => ({ ...c, link: linkOf(u.id, c.course) || (c.full ? linkOf(u.id, c.full) : '') })) } : u; })));
    }
    const uni = facts.get(id);
    if (!uni) return sendJSON(res, 404, { error: 'No such university.' });
    // "No active partner" on the university's own page too, for every account (the partner's name and login stay Admin's and the
    // Application Team's).
    let hasPartner = true;
    try { const e = applyThrough.find(uni.name); hasPartner = Boolean(e && (e.partner || e.direct)); } catch (err) { hasPartner = true; }
    const shown = pictureFree(req.user, partnerFreeFacts(req.user, uni));
    return sendJSON(res, 200, hasPartner ? shown : { ...shown, noPartner: true });
  }
  // Version 1.6 (D2): Admin merges two pages of one university, after a confirm on the page. The page added first (listed first) is kept and only its empty
  // places are filled; the other page's id keeps pointing to it (a student's option or a task saved before still opens it), and the
  // course pages found for the other page are kept for the page kept (a link it already has is never replaced).
  // The owner, 5 Dec 2026: every UK university UCAS lists for 2027 is added to Universities (the owner looked them up on UCAS's own site;
  // Admin adds them one call each): its name and its intake months, nothing else; the page then says "No active partner" until a partner
  // is chosen, and the university's own website fills the rest. The same university written another way is refused (facts.create).
  if (req.method === 'POST' && urlPath === '/api/facts/add') {
    if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Only Admin and the Manager add universities.' });
    let body;
    try { body = await readJSONBody(req, 4 * 1024); } catch (e) { return sendJSON(res, e.statusCode || 400, { error: e.message }); }
    const name = String((body && body.name) || '').trim().slice(0, 160);
    const intakes = (Array.isArray(body && body.intakes) ? body.intakes : []).map((x) => String(x || '').trim()).filter((x) => /^(January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d$/.test(x)).slice(0, 12);
    const made = facts.create(name, req.user.label);
    if (made.error) return sendJSON(res, 409, { error: made.error, existing: made.existing || null });
    const saved = intakes.length ? facts.update(made.university.id, { ...made.university, intakes: intakes.map((n) => ({ name: n })) }, req.user.label) : made;
    activity.record(req, req.user, 'Added university', { app: 'Universities', changes: [`Added ${name}${intakes.length ? ` (intakes ${intakes.join(', ')})` : ''}${body && body.source ? `, from ${String(body.source).slice(0, 40)}` : ''}`] });
    return sendJSON(res, 200, { ok: true, university: saved.university || made.university });
  }
  if (req.method === 'POST' && urlPath === '/api/facts/merge') {
    if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Only Admin and the Manager merge pages.' });
    let body;
    try { body = await readJSONBody(req, 4 * 1024); } catch (e) { return sendJSON(res, e.statusCode || 400, { error: e.message }); }
    const a = String((body && body.keep) || ''); const b = String((body && body.drop) || '');
    if (!/^[a-f0-9]{12}$/.test(a) || !/^[a-f0-9]{12}$/.test(b) || body.confirmed !== true) return sendJSON(res, 400, { error: 'Choose the two pages and confirm the merge.' });
    const done = facts.merge(a, b, req.user.label);
    if (done.error) return sendJSON(res, 400, { error: done.error });
    const keptId = done.university.id; const goneId = done.removed.id;
    const links = courseLinks.all();
    const moved = Object.entries(links).filter(([k]) => k.startsWith(`${goneId}|`)).map(([k, link]) => [keptId, k.slice(goneId.length + 1), link]);
    if (moved.length) courseLinks.rememberMany(moved);
    // Fix round 2: the weekly check of the course pages and the sitemap reading keep what they found for the removed page under the page
    // kept, as the course links above (a "changed" warning nobody has confirmed yet, a course not found on the website).
    courseWatch.moveUniversity(goneId, keptId);
    courseSitemaps.moveUniversity(goneId, keptId);
    // Fix round 1: every stored reference to the removed page now points at the page kept: the students' University options and
    // application tasks (cards.js) and the interview guideline files, so the kept page shows the students of both pages and a
    // shortlisted course keeps its fee and its link. A reference saved elsewhere still finds the page through `merged` (facts.resolve).
    const onCards = cards.moveUniversity(goneId, keptId);
    const onFiles = mockGuidelines.moveUniversity(goneId, keptId, done.removed.name, done.university.name);
    const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
    activity.record(req, req.user, 'Edited universities', { app: 'Universities', changes: [
      `Merged the page ${done.removed.name} into ${done.university.name} (the page kept; its empty places filled, nothing replaced)`,
      `Moved to the page kept: ${plural(onCards.options, 'University option')}, ${plural(onCards.tasks, 'application task')} and ${plural(onFiles.files, 'interview guideline file')}`,
    ] });
    return sendJSON(res, 200, { university: done.university, removed: { id: goneId, name: done.removed.name }, moved: { options: onCards.options, tasks: onCards.tasks, files: onFiles.files } });
  }
  if (req.method !== 'POST' || !id || !urlPath.endsWith('/deadlines')) return sendJSON(res, 405, { error: 'Universities is kept up to date by itself. Only the dates of an intake can be changed.' });
  // The dates are read automatically and nobody changes them on the page (the owner, 20 Nov 2026); Admin only, with no button, to put a
  // date right in an emergency.
  if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'The dates are read automatically.' });
  let body;
  try { body = await readJSONBody(req, 64 * 1024); } catch (e) { return sendJSON(res, e.statusCode || 400, { error: e.message }); }
  const saved = facts.setDeadlines(id, body && body.intakes, req.user.label);
  if (saved.error) return sendJSON(res, 400, { error: saved.error });
  activity.record(req, req.user, 'Edited universities', { app: 'Universities', changes: [`Changed the intake dates of ${saved.university.name}`] });
  return sendJSON(res, 200, saved.university);
}

// Partner Universities (campuses, commission slabs, agreement details): Admin only, for reading as well as changing.
async function handleDirect(req, res, urlPath) {
  // Admin changes the list; the Manager, the Application and Mock Teams and the branches look at it, each seeing only what
  // partner-access.js allows (no commission and no portal login for a team).
  const level = partnerAccess(req.user).direct;
  if (!level) return sendJSON(res, 403, { error: 'Partner Universities is not open to your account.' });
  if (level !== 'full' && !(req.method === 'GET' && !/\/delete$/.test(urlPath))) return sendJSON(res, 403, { error: 'Only Admin changes Partner Universities.' });
  const id = (urlPath.match(/^\/api\/direct\/([a-f0-9]{12})/) || [])[1];
  // Agreement files: upload (the file itself is the request body), download, remove.
  const fileMatch = urlPath.match(/^\/api\/direct\/[a-f0-9]{12}\/files(?:\/([a-f0-9]{12})(\/delete)?)?$/);
  if (fileMatch) {
    const fid = fileMatch[1];
    if (req.method === 'GET' && fid && !fileMatch[2]) {
      if (level === 'team') return sendJSON(res, 403, { error: 'The agreement files are not open to your account.' });
      const file = direct.agreementFile(id, fid);
      if (!file) return sendJSON(res, 404, { error: 'No such file.' });
      // ?open=1 shows a PDF in the browser (View, answer 72), as B2B partners' files open; anything else is downloaded.
      const inline = new URL(req.url, 'http://x').searchParams.get('open') === '1' && file.type === 'application/pdf';
      activity.record(req, req.user, inline ? 'Opened agreement' : 'Downloaded agreement', { app: 'Student Details', changes: [`${inline ? 'Opened' : 'Downloaded'} ${file.name}`] });
      return send(res, 200, fs.readFileSync(file.path), {
        'Content-Type': file.type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': inline ? "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:" : "sandbox; default-src 'none'",
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="agreement${path.extname(file.path)}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      });
    }
    if (req.method !== 'POST') return sendJSON(res, 405, { error: 'Method not allowed' });
    if (!fid) {
      const name = new URL(req.url, 'http://x').searchParams.get('name') || '';
      let bytes;
      try {
        bytes = await readRawBody(req, MAX_FILE_BYTES);
      } catch (e) {
        return sendJSON(res, e.statusCode || 400, { error: e.statusCode === 413 ? 'That file is too large (the limit is 10 MB).' : e.message });
      }
      const q = new URL(req.url, 'http://x').searchParams; // answer 72: Upload agreement marks its file, with the day it is valid from
      const added = direct.addAgreement(id, name, bytes, req.user.label, { kind: q.get('kind') || '', validFrom: q.get('validFrom') || '' });
      if (added.error) return sendJSON(res, 400, { error: added.error });
      activity.record(req, req.user, 'Edited partner universities', { app: 'Student Details', changes: [`Uploaded ${fileWords(added.agreement)} ${added.agreement.name} for ${added.university.name}`] });
      return sendJSON(res, 200, added.university);
    }
    if (!fileMatch[2]) return sendJSON(res, 405, { error: 'Method not allowed' }); // only .../delete removes a file, never a stray POST
    const gone = direct.removeAgreement(id, fid, req.user.label);
    if (gone.error) return sendJSON(res, gone.inUse ? 409 : 404, { error: gone.error });
    activity.record(req, req.user, 'Edited partner universities', { app: 'Student Details', changes: [`Removed the agreement ${gone.removed.name} from ${gone.university.name}`] });
    return sendJSON(res, 200, gone.university);
  }
  if (req.method === 'GET') {
    const logoOf = logoFinder(facts.list()); // each university's logo, from its page in Universities
    const shaped = (u) => ({ ...shapeDirect(u, level, seesLogins(req.user)), logo: logoOf(u.name) });
    if (!id) return send(res, 200, JSON.stringify(direct.list().map(shaped)), JSON_HEADERS);
    const uni = direct.get(id);
    // Admin is told what refers to the university, so Delete is offered only for one added by mistake (version 1.6).
    const inUse = level === 'full' && uni && portal.inUseReason ? { inUse: portal.inUseReason('direct', uni) } : {};
    return uni ? send(res, 200, JSON.stringify({ ...shaped(uni), ...inUse }), JSON_HEADERS) : sendJSON(res, 404, { error: 'No such university.' });
  }
  if (req.method !== 'POST') return sendJSON(res, 405, { error: 'Method not allowed' });
  let body;
  try {
    body = await readJSONBody(req, 1024 * 1024);
  } catch (e) {
    return sendJSON(res, e.statusCode || 400, { error: e.message });
  }
  if (!id) {
    const made = direct.create(body && body.name, req.user.label);
    if (made.error) return sendJSON(res, 400, { error: made.error });
    activity.record(req, req.user, 'Edited partner universities', { app: 'Student Details', changes: [`Added ${made.university.name} to Partner Universities`] });
    return sendJSON(res, 200, made.university);
  }
  if (urlPath.endsWith('/delete')) {
    // Version 1.6 (the owner, answer 32): only a university added by mistake is deleted. One that students, Apply through or its
    // commission refer to, or that holds files, is refused with the reason (its files folder is never removed): Stop working with.
    const uni = direct.get(id);
    if (!uni) return sendJSON(res, 404, { error: 'No such university.' });
    const why = portal.inUseReason ? portal.inUseReason('direct', uni) : '';
    if (why) return sendJSON(res, 409, { error: why, inUse: true });
    const gone = direct.remove(id);
    if (gone.error) return sendJSON(res, gone.inUse ? 409 : 404, { error: gone.error, ...(gone.inUse ? { inUse: true } : {}) });
    activity.record(req, req.user, 'Edited partner universities', { app: 'Student Details', changes: [`Deleted ${gone.removed.name} from Partner Universities (added by mistake)`] });
    return sendJSON(res, 200, { ok: true });
  }
  // Stop working with (Ended, with the day and who) and Start again (Active), version 1.6: nothing else of the university changes.
  if (urlPath.endsWith('/end')) {
    const again = Boolean(body && body.again === true);
    const done = direct.setStatus(id, !again, req.user.label);
    if (done.error) return sendJSON(res, 404, { error: done.error });
    activity.record(req, req.user, 'Edited partner universities', { app: 'Student Details', changes: [again ? `Started working with ${done.university.name} again` : `Stopped working with ${done.university.name}; kept under Past universities`] });
    return sendJSON(res, 200, done.university);
  }
  const saved = direct.update(id, body || {}, req.user.label);
  if (saved.error) return sendJSON(res, 400, { error: saved.error });
  activity.record(req, req.user, 'Edited partner universities', { app: 'Student Details', changes: [`Updated ${saved.university.name} in Partner Universities`] });
  return sendJSON(res, 200, saved.university);
}

function num(v) {
  return Number.isInteger(v) ? v : 0;
}

// The Dashboard's decision figures, made once per version of the students, the cards and the management records (and at
// most 30 seconds old, as the partner lists are read fresh). Admin's version also holds the partner agreements.
const insightsCache = new Map();
function servedInsights(user, intake) {
  const admin = hasAdminRights(user);
  const key = `${admin ? 'admin' : 'manager'}:${intake}`;
  const hit = insightsCache.get(key);
  const cardsNow = cards.all();
  const planNow = planning.all();
  if (hit && hit.wb === current && hit.cards === cardsNow && hit.plan === planNow && Date.now() - hit.at < 30000) return hit.json;
  if (insightsCache.size > 200) insightsCache.clear();
  const data = buildInsights({
    workbook: current, cards: cardsNow, planning: planNow, sheetId: intake, admin,
    partners: admin ? direct.all() : [], b2b: admin ? b2b.all() : [],
  });
  const logoOf = logoFinder(facts.list()); // the Dashboard shows each university's logo
  data.universities.list = data.universities.list.map((g) => ({ ...g, logo: logoOf(g.label) }));
  const json = JSON.stringify(data);
  insightsCache.set(key, { wb: current, cards: cardsNow, plan: planNow, at: Date.now(), json });
  return json;
}

const courseFinder = createCourseFinder({ enabled: process.env.COURSE_SEARCH === 'on' }); // version 1.1: no search engine unless switched on
let portalRef = null;
// Bookings (mock-team-api.js), made after the portal; the Mock Team's Missing details on Today asks it (see todayFor).
let portalBookings = null;
const courseWatch = createCourseWatch({ dir: DATA_DIR, getIndex: () => (portalRef ? portalRef.courseIndex() : []), facts, finder: courseFinder, courseLinks });
// Each person's own mailbox for emailing students (Follow-up, Your setup for sending); the office mailbox stays Admin's (see user-mail.js).
const userMail = createUserMail(DATA_DIR);
// A person's connected phones, for "WhatsApp opens on my phone" (see push.js). SR360_PUSH_LOCAL is for the tests' own push service only.
const push = createPush(DATA_DIR, { allowLocal: process.env.SR360_PUSH_LOCAL === '1' });
// The page of every course on the university's own website (course-sitemap.js), twice a week, at least 100 courses each time.
const courseSitemaps = createCourseSitemaps({ dir: DATA_DIR, facts, courseLinks });
// The Navitas product toolkit (a public Google Sheet), read twice a week into Universities: one page per UK Navitas college (see
// navitas-toolkit.js). NAVITAS_SHEET_ID is the sheet's id (else the one the owner gave); NAVITAS_TOOLKIT=off switches it off.
// Version 1.6 (D4, the owner, answer 31): whether each live reading still works (readings-health.js). On a new problem Admin gets a
// notification on the bell and one email to the office mailbox (at most one a day for each reading; with no mailbox set up, only the
// notification), and a "working again" notification when it recovers. /healthz and Universities (Data readings) show the state.
const SYSTEM = { id: 'system', label: 'Student Recruit 360 (automatic)' };
const readingsHealth = Readings.createReadingsHealth({
  dir: DATA_DIR,
  enabled: { sic: () => { try { return process.env.SIC_READING !== 'off' && sicReader.connected(); } catch (e) { return false; } }, partners: process.env.PARTNER_REFRESH !== 'off', navitas: process.env.NAVITAS_TOOLKIT !== 'off', sitemaps: process.env.COURSE_WATCH !== 'off', watch: process.env.COURSE_WATCH !== 'off' },
  mail: async ({ subject, text }) => {
    const mailer = require('../shared/mailer');
    const cfg = accounts.emailConfig();
    if (!cfg) return 'not-configured';
    await mailer.sendMail({ ...cfg, fromName: (() => { try { return messages.signature().company || cfg.fromName; } catch (e) { return cfg.fromName; } })() }, { to: cfg.from, subject, text, auto: true });
    return 'sent';
  },
  record: (changes) => activity.record({ headers: {}, socket: {} }, SYSTEM, 'Data readings', { app: 'Data readings', changes }),
  siteUrl: () => siteWithBase(require('../shared/mailer').loadConfig(DATA_DIR).siteUrl || ''),
});
// Security S1 and S2 (the owner, 5 Dec 2026): reading limits and the reading record (shared/read-guard.js).
const readGuard = require('../shared/read-guard').createReadGuard({
  dir: DATA_DIR,
  isOffice: (u) => hasAdminRights(u),
  pause: (u, reason) => accounts.pauseUser(u.id, reason),
  alert: (a) => { readingsHealth.alert(a).catch(() => {}); },
  record: (reqLike, user, action, details) => activity.record(reqLike, user, action, details),
  enabled: () => securitySettings().readLimits !== false && process.env.NIEC_READ_LIMITS !== 'off',
});
// The weekly reading summary for Admin (S2): Monday morning, on the bell and in Activity (no email).
setInterval(() => {
  try {
    const t = new Date();
    const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', weekday: 'short' }).format(t);
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', hour: '2-digit', hour12: false }).format(t));
    const marker = path.join(DATA_DIR, 'read-summary-sent.txt');
    const week = localDate(t);
    let last = '';
    try { last = fs.readFileSync(marker, 'utf8').trim(); } catch (e) { /* never sent */ }
    if (day !== 'Mon' || hour < 9 || last === week) return;
    writeFileAtomic(marker, week);
    const top = readGuard.week().slice(0, 5);
    if (!top.length) return;
    readingsHealth.alert({ key: `weekly:${week}`, email: false, title: 'Who read the most this week', text: top.map((x) => `${x.name}: ${x.students} students, ${x.lists} lists`).join('; '), todo: 'Only a number far above the others needs a look (Activity shows the hours).' });
  } catch (e) { console.error('[read summary]', e.message); }
}, 30 * 60 * 1000).unref();
const navitas = createNavitasToolkit({ dir: DATA_DIR, facts, sheetId: process.env.NAVITAS_SHEET_ID || undefined, enabled: process.env.NAVITAS_TOOLKIT !== 'off', clean: cleanFact,
  record: (changes) => activity.record({ headers: {}, socket: {} }, SYSTEM, 'Edited universities', { app: 'Navitas toolkit', changes }),
  onRun: (r) => readingsHealth.ran('navitas', Readings.fromNavitas(r, r && r.before)) });
const portal = createPortalApi({
  getWorkbook: () => current, writeWorkbook, recordChanges, teamSave, cellValueError, applyThrough,
  cards, messages, courseLinks, sourceOptions, courseLinker: courseFinder, courseWatch: () => courseWatch, facts, direct, b2b, agents, planning, accounts, activity, rates: createRates(DATA_DIR),
  insights: servedInsights, calculated: CALCULATED_COLUMNS, readings: readingsHealth,
  userMail, push, courseSitemaps, officeMailSettings: () => require('../shared/mailer').loadConfig(DATA_DIR),
  safetyCopy: () => backups.create('manual'),
  mockTeam: () => portalBookings,
  caseLists: () => caps.knownLists(DATA_DIR, current),
  offsiteOn: () => offsite.enabled(),
  studentFiles,
});
// The student's own portal was removed in version 1.1 (the owner, 29 Nov 2026: no student access for now).
// Bookings and Interview guidelines (mock-team-api.js). The emails go from the consultancy's own mailbox (Users, email settings).
const mockTeam = createMockTeamApi({
  bookings: mockBookings, guidelines: mockGuidelines, portal, cards, facts, accounts, activity, mailer: require('../shared/mailer'), pictureFree,
  company: () => { try { return messages.signature().company || ''; } catch (e) { return ''; } },
  configuredSite: () => siteWithBase(require('../shared/mailer').loadConfig(DATA_DIR).siteUrl || ''),
  siteUrlOf: (req) => { const set = siteWithBase(require('../shared/mailer').loadConfig(DATA_DIR).siteUrl); if (set) return set; const host = /^[A-Za-z0-9.-]+(:\d+)?$/.test(String(req.headers.host || '')) ? req.headers.host : 'localhost'; const https = (req.socket && req.socket.encrypted) || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https'; return siteWithBase(`${https ? 'https' : 'http'}://${host}`); },
});
portalBookings = mockTeam;
// Agents and Business Development (answer 76, 10 Dec 2026; agent-portal.js): the registration requests (agent-requests.json) and the
// agents' own answers.
const agentRequests = require('./agent-requests').createAgentRequests(DATA_DIR);
// Answer 83: an agent's bank details, logo and business registration certificate (agent-docs.js), from its registration on.
const agentDocs = require('./agent-docs').createAgentDocs({ dir: DATA_DIR });
const agentPortal = require('./agent-portal').createAgentPortal({
  accounts, agents, b2b, direct, applyThrough, facts, planning, activity, portal, cards, getWorkbook: () => current,
  mockTeam: () => portalBookings, requests: agentRequests, partnerProfile, studentFiles, agentDocs,
});
// Answer 81 (10 Dec 2026, agent-sic.js): the agent's outcomes and applications, its earnings and payment requests, Payments to the agent
// on Partners > Agents. The student sign-up link of answer 81 is removed (answer 82: no student access).
// Answer 84 (10 Dec 2026, agent-shared.js): the portal's own Today, Dashboard and student card answered for an agent's login.
const agentShared = require('./agent-shared').createAgentShared({ agentPortal, portal, cards, activity, b2b, studentFiles, facts, caseLists: () => caps.knownLists(DATA_DIR, current), mockTeam: () => portalBookings, getWorkbook: () => current });
const agentSic = require('./agent-sic').createAgentSic({ agents, activity, portal, cards, agentPortal, dataDir: DATA_DIR });
// Proposed answer 85 (10 to 11 Dec 2026, bd-api.js): Business Development's tools (health list, attention lines, onboarding, contact log).
const bdApi = require('./bd-api').createBdApi({ accounts, agents, portal, cards, getWorkbook: () => current, agentPortal, requests: agentRequests, activity, dataDir: DATA_DIR, waitingOn: (card) => agentShared.waitingOnYou(card) });
// The reminders (the day before and an hour before a mock), looked at every 5 minutes.
setInterval(() => { mockTeam.tick().catch((e) => console.error('[bookings]', e.message)); }, 5 * 60 * 1000).unref();
// The student logins of before (Universities only) are deleted once (the owner, 20 Nov 2026): a student's login is now for their portal.
try {
  const TIDY = 'student-logins-2026-11-20';
  const settings = planning.all().settings;
  if (!(settings.tidied || []).includes(TIDY)) {
    const gone = accounts.removeStudentLogins();
    planning.saveSettings({ tidied: [...(planning.all().settings.tidied || []), TIDY] });
    if (gone.length) {
      activity.record({ headers: {}, socket: {} }, { id: 'system', label: 'Student Recruit 360 (automatic)' }, 'Removed user', { app: 'Users', changes: gone.map((n) => `Removed the old student login of ${n} (Universities only); a student login is now for the student's own portal`) });
      console.log('[startup] old student logins removed:', gone.length);
    }
  }
} catch (e) {
  console.error('[startup] removing the old student logins failed:', e.message);
}


instanceLock.beat();
try {
  current = loadWorkbook();
  const kept = loadRecentRevisions(current);
  if (kept) console.log(`[startup] ${kept} recent revision${kept === 1 ? '' : 's'} read back, so pages a few saves behind still save`);
  history.remember(current);
  instanceLock.beat();
} catch (e) {
  console.error('[startup] could not read', DATA_FILE, '-', e.message);
  recordRecovery('Check the data: data.json could not be read and no backup copy reads, so the students are not loaded and nothing is saved over the file. Restore a backup (Restore), or ask for the server log.');
}
// The one-time fresh start of the live data ran on 25 Nov 2026 and its start-up code was removed the same day: nothing deletes data by
// itself. Start fresh is only the Admin's button (Restore), and it saves a backup first.
// The owner's one-time tidy-up of the partners (15 Nov 2026, see partner-tidy.js); it runs once and is written in Activity.
try {
  const out = tidyPartners({
    getWorkbook: () => current, writeWorkbook, direct, b2b, planning,
    record: (changes) => activity.record({ headers: {}, socket: {} }, { id: 'system', label: 'Student Recruit 360 (automatic)' }, 'Edited partners', { app: 'Partner tidy-up', changes }),
  });
  if (out.changes && out.changes.length) console.log('[startup] partners tidied:', out.changes.join('; '));
  const rep = tidyOfficialRep({
    getWorkbook: () => current, writeWorkbook, b2b, planning,
    record: (changes) => activity.record({ headers: {}, socket: {} }, { id: 'system', label: 'Student Recruit 360 (automatic)' }, 'Edited partners', { app: 'Partner tidy-up', changes }),
  });
  if (rep.changes && rep.changes.length) console.log('[startup] The Official Representative:', rep.changes.join('; '));
  const nov20 = tidyNov20({
    b2b, planning,
    record: (changes) => activity.record({ headers: {}, socket: {} }, { id: 'system', label: 'Student Recruit 360 (automatic)' }, 'Edited partners', { app: 'Partner tidy-up', changes }),
  });
  if (nov20.changes && nov20.changes.length) console.log('[startup] partners tidied (20 Nov):', nov20.changes.join('; '));
  const names = tidyNames({
    getWorkbook: () => current, writeWorkbook, b2b, cards, planning,
    record: (changes) => activity.record({ headers: {}, socket: {} }, { id: 'system', label: 'Student Recruit 360 (automatic)' }, 'Edited partners', { app: 'Partner tidy-up', changes }),
  });
  if (names.changes && names.changes.length) console.log('[startup] partner names:', names.changes.join('; '));
} catch (e) {
  console.error('[startup] partner tidy-up failed:', e.message);
}
// Task kinds. Version 1.1: the start-up change of Documents tasks into Application tasks (21 Nov 2026) is gone. Documents can be
// chosen again since 25 Nov 2026, and the change turned every new Documents task into Application at each restart. Open tasks that
// show as Payment or Visa and CAS are only counted and reported, never changed by themselves.
try {
  const stageOf = new Map();
  (current ? current.sheets : []).forEach((sh) => sh.rows.forEach((r) => { if (r && r._id) stageOf.set(r._id, String(r['APPLICATION STATUS'] || '')); }));
  const left = { payment: 0, visa: 0 };
  Object.entries(cards.all()).forEach(([rowId, c]) => (c.tasks || []).forEach((t) => { if (!t.done) { const k = CardFields.taskTag(t, stageOf.get(rowId) || ''); if (k in left) left[k] += 1; } }));
  if (left.payment || left.visa) console.log(`[startup] task kinds: open tasks shown as Payment: ${left.payment}, as Visa and CAS: ${left.visa} (left as they are)`);
} catch (e) {
  console.error('[startup] task kinds failed:', e.message);
}
// Dates in one form (YYYY-MM-DD) and an office in one spelling, at every start (see data-tidy.js); written in Activity.
try {
  const out = tidyData({
    getWorkbook: () => current, writeWorkbook,
    record: (changes) => activity.record({ headers: {}, socket: {} }, { id: 'system', label: 'Student Recruit 360 (automatic)' }, 'Tidied the data', { app: 'Data tidy-up', changes }),
  });
  if (out.changes.length) console.log('[startup] data tidied:', out.changes.join('; '));
} catch (e) {
  console.error('[startup] data tidy-up failed:', e.message);
}
// After a new version's start: what is gone or blank compared with the copy made before it, written in Activity. Looked at
// again after 15 minutes, once the first background readings of the partner pages have run.
if (versionCopy && versionCopy.folder) {
  const copy = `version-backups/${path.basename(versionCopy.folder)}`;
  const record = (action, changes) => activity.record({ headers: {}, socket: {} }, { id: 'system', label: 'Student Recruit 360 (automatic)' }, action, { app: 'New version', changes });
  let reported = '';
  const check = (first) => {
    try {
      // Stores that bring their saved files up to date when first read are read now, so the comparison includes that.
      [() => facts.all(), () => direct.all(), () => b2b.all(), () => agents.all(), () => cards.all(), () => applyThrough.stored()]
        .forEach((read) => { try { read(); } catch (e) { console.error('[version check]', e.message); } });
      const lines = versionGuard.compareWithCopy(versionCopy.folder, DATA_DIR, INCENTIVE_DIR);
      if (lines.length && lines.join('\n') !== reported) {
        record('Check the data', [`Gone or blank since the copy made before this version${first ? '' : ', including anything people removed since'}:`, ...lines]);
        console.warn('[version check]', lines.join(' | '));
        reported = lines.join('\n');
      } else if (first) { console.log('[version check] copy', copy); record('Copy made before the new version', ['Nothing was missing after the start.']); }
    } catch (e) {
      console.error('[version check] failed:', e.message);
      record('Check the data', ['The data could not be compared with the copy. Check the counts by hand.']);
    }
  };
  check(true);
  setTimeout(() => check(false), 15 * 60 * 1000).unref();
}

// The B2B partners a place can be applied through (Apply through's dropdown): every B2B partner card, A to Z, without the names Admin
// marked as not a B2B partner.
function b2bPartnerNames() {
  const key = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const hidden = new Set(((planning.all().settings || {}).notPartners || []).map(key));
  return [...new Set(b2b.all().map((p) => String(p.name || '').trim()).filter((n) => n && !hidden.has(key(n))))].sort((a, b) => a.localeCompare(b));
}

// Whether a person's own team is the Application Team: the one rule in shared/teams.js (the menu in shared/header.js keeps the same).
const { ownTeamApplication, ownTeamFollowup, ownTeamMock, ownTeamBranch, who } = require('../shared/teams');
const Teams = require('../shared/teams'); // answer 76: isAgent, watchOnly, ownTeamBd

// Start fresh (the owner, 25 Nov 2026): see fresh-start.js. One function for the Admin button and for the one-time run at start-up.
function startFresh(by) {
  // The data as it is now is saved first, as before a restore, so Start fresh can be undone. A backup that fails stops everything here.
  const safety = backups.create('before-restore');
  const p = freshStart.plan(current);
  // All or nothing, as a restore (7 Dec 2026): if the cards or the bookings cannot be written, the students are put back too.
  const changed = [];
  try {
    writeWorkbook(ensureRowIds({ revision: current.revision + 1, sheets: p.sheets, activeSheetId: current.activeSheetId }), by);
    changed.push('students');
    cards.restoreAll({});
    changed.push('cards');
    changed.push('records'); // the bookings are put back with the other records
    mockBookings.restoreAll({ people: (mockBookings.all() || {}).people || {}, bookings: [] });
  } catch (e) {
    const back = undoPutBack(safety, changed, e);
    throw Object.assign(new Error(back ? 'Start fresh could not be finished (the server could not write the data), so everything was put back as it was. Nothing was deleted.'
      : `Start fresh stopped part-way and the data as it was could not be put back. Restore ${safety} (the copy made just before) once the server can write again.`), { shown: true, safety });
  }
  // The sent-messages log is set aside, not emptied, so Start fresh never destroys it.
  try { const log = path.join(DATA_DIR, 'message-log.jsonl'); if (fs.existsSync(log)) fs.renameSync(log, path.join(DATA_DIR, `message-log.before-fresh-${Date.now()}.jsonl`)); } catch (e) { console.error('[start fresh] message log:', e.message); }
  return { ...p, safety };
}

// Puts the chosen parts of a backup back. `changed` gets each part's name once it is written, so a failure part-way can put back exactly
// those (undoPutBack). Each part is one whole write (writeFileAtomic), so a part that fails is left as it was; only the B2B partners and
// Dashboard records are several files, so they count as changed as soon as they are begun. Returns what was restored, in words.
function putBack(snap, parts, changed) {
  const done = [];
  if (parts.includes('students')) {
    const mine = migrateWorkbook({ sheets: snap.students.sheets, activeSheetId: snap.students.activeSheetId });
    // Also when data.json could not be read: then this is exactly what the restore is for. The revision moves past both, so
    // no open page mistakes the restored students for a version it already has.
    const revision = Math.max(current ? current.revision : 0, Number(snap.students.revision) || 0) + 1;
    writeWorkbook(ensureRowIds({ revision, sheets: mine.sheets, activeSheetId: mine.activeSheetId }));
    changed.push('students'); done.push('the students');
  }
  if (parts.includes('facts')) { facts.restoreAll(snap.facts); changed.push('facts'); done.push('Universities'); }
  if (parts.includes('partners')) { direct.restoreAll(snap.partners); changed.push('partners'); done.push('the Partner Universities'); }
  if (parts.includes('cards')) {
    // Answer 81: the cards (notes, applications, tasks, history) with the course links and the documents lists of the same day, when the
    // backup holds them (copies made before 10 Dec 2026 hold the cards only). A document list only gains back what still has its file.
    cards.restoreAll(snap.cards); changed.push('cards');
    if (snap.courseLinks && typeof snap.courseLinks === 'object') courseLinks.restoreAll(snap.courseLinks);
    if (snap.studentDocuments && typeof snap.studentDocuments === 'object') studentFiles.restoreLists(snap.studentDocuments);
    done.push(snap.courseLinks ? 'the student cards and the course links' : 'the student cards');
  }
  if (parts.includes('records')) {
    changed.push('records');
    if (Array.isArray(snap.b2b)) b2b.restoreAll(snap.b2b);
    if (Array.isArray(snap.agents)) agents.restoreAll(snap.agents);
    if (snap.planning) planning.restoreAll(snap.planning);
    if (snap.templates) messages.restoreAll(snap.templates);
    if (snap.sourceOptions) sourceOptions.restoreAll(snap.sourceOptions);
    if (snap.mockBookings) mockBookings.restoreAll(snap.mockBookings);
    if (snap.mockGuidelines) mockGuidelines.restoreAll(snap.mockGuidelines);
    if (Array.isArray(snap.applyThrough)) applyThrough.restoreAll(snap.applyThrough);
    done.push('the B2B partners, the Dashboard records, the email settings and the consultancy name, the Mock Team\'s bookings and guidelines list and the Apply through choices');
  }
  return done;
}
// After a restore or Start fresh failed part-way: the parts already changed are put back from the copy made just before. True when done.
function undoPutBack(safety, changed, why) {
  console.error('[restore] stopped part-way, putting back', changed.join(', ') || 'nothing', '-', why && why.message);
  if (!changed.length) return true;
  const before = backups.read(safety);
  if (!before) { console.error('[restore] could not put back:', safety, 'could not be read'); return false; }
  let back = true;
  changed.forEach((part) => {
    try {
      if (part === 'students' && !isValidWorkbook(before.students)) throw new Error('the students in the copy could not be read');
      putBack(before, [part], []);
    } catch (e) { back = false; console.error(`[restore] could not put back ${part}:`, e.message); }
  });
  return back;
}

// Admin's restore: the backups on the server, a copy made right now, and putting one back (students, Universities and
// Partner Universities, each on its own). The data as it is now is saved first, so a restore can be undone.
async function handleRestore(req, res, urlPath) {
  if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Only Admin can restore data.' });
  if (urlPath === '/api/restore/backups' && req.method === 'GET') {
    return sendJSON(res, 200, {
      backups: backups.list(), keepDays: KEEP_DAYS, hour: BACKUP_HOUR, nextDue: backups.dueDay(),
      now: { students: current ? current.sheets.reduce((n, s) => n + s.rows.length, 0) : null, facts: facts.list().length, partners: direct.list().length, cards: Object.keys(cards.all() || {}).length },
    });
  }
  if (urlPath === '/api/restore/offsite' && req.method === 'GET') return sendJSON(res, 200, offsite.status()); // never the keys, only whether it works
  // Admin's Test button for the off-site backup (OFFSITE-BACKUP.md): a small file to the bucket, then every copy not sent yet.
  if (urlPath === '/api/restore/offsite-test' && req.method === 'POST') {
    const out = await offsite.check();
    activity.record(req, req.user, out.ok ? 'Backup made' : 'Backup problem', { app: 'Off-site backup', changes: [out.ok ? `Tested the off-site backup: it works (${out.sent} cop${out.sent === 1 ? 'y' : 'ies'} sent now)` : `Tested the off-site backup: ${out.error}`] });
    return sendJSON(res, 200, { ...out, status: offsite.status() });
  }
  if (urlPath === '/api/restore/compare' && req.method === 'GET') {
    const id = new URL(req.url, 'http://x').searchParams.get('id') || '';
    if (!BACKUP_ID.test(id)) return sendJSON(res, 400, { error: 'Choose a backup to compare.' });
    const snap = backups.read(id);
    if (!snap) return sendJSON(res, 404, { error: 'That backup could not be read.' });
    return sendJSON(res, 200, backups.compare(snap, { students: current, facts: facts.all(), partners: direct.all(), cards: cards.all() }));
  }
  // Look at a backup (read only): the real pages (Student Details, Universities, Partner Universities) are opened on the
  // backup's data with ?backup=ID and ask for it here, in the same shape the live data has.
  const snapMatch = urlPath.match(/^\/api\/restore\/snapshot\/([a-z0-9-]+)\/(data|facts|partners)(?:\/([a-f0-9]{12}))?$/);
  if (snapMatch && req.method === 'GET') {
    const [, id, part, itemId] = snapMatch;
    if (!BACKUP_ID.test(id)) return sendJSON(res, 400, { error: 'Choose a backup to look at.' });
    const snap = backups.read(id);
    if (!snap) return sendJSON(res, 404, { error: 'That backup could not be read.' });
    const noStore = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
    if (part === 'data') {
      if (!snap.students || !Array.isArray(snap.students.sheets)) return sendJSON(res, 404, { error: 'That backup has no students.' });
      activity.record(req, req.user, 'Viewed backup', { app: 'Student Details', changes: [`Opened the students in the backup ${id}`] });
      const mine = migrateWorkbook({ sheets: JSON.parse(JSON.stringify(snap.students.sheets)), activeSheetId: snap.students.activeSheetId });
      return send(res, 200, JSON.stringify({ revision: 0, sheets: mine.sheets, activeSheetId: mine.activeSheetId }), noStore);
    }
    const items = snap[part === 'facts' ? 'facts' : 'partners'];
    if (!Array.isArray(items)) return sendJSON(res, 404, { error: 'That backup does not hold this part.' });
    const view = part === 'facts' ? viewFacts(items) : viewDirect(direct.openAll(items));
    if (!itemId) return send(res, 200, JSON.stringify(view.list(new URL(req.url, 'http://x').searchParams.get('q') || '')), noStore);
    const one = view.get(itemId);
    return one ? send(res, 200, JSON.stringify(one), noStore) : sendJSON(res, 404, { error: 'No such university in that backup.' });
  }
  // Start fresh (Admin, two steps): GET shows exactly what stays and what goes, POST with the words START FRESH does it.
  if (urlPath === '/api/restore/fresh-start' && req.method === 'GET') {
    if (!current) return notLoaded(res);
    const p = freshStart.plan(current);
    return sendJSON(res, 200, { keep: freshStart.KEEP, kept: p.kept, removed: p.removed.length, removedList: p.removed, cards: Object.keys(cards.all() || {}).length });
  }
  if (req.method !== 'POST') return sendJSON(res, 405, { error: 'Method not allowed' });
  let body;
  try {
    body = await readJSONBody(req, 4096);
  } catch (e) {
    return sendJSON(res, e.statusCode || 400, { error: e.message });
  }
  if (urlPath === '/api/restore/backup-now') {
    if (!current) return notLoaded(res);
    const id = backups.create('manual');
    offsite.sync().catch(() => {});
    activity.record(req, req.user, 'Backup made', { app: 'Student Details', changes: [`Saved a backup copy now (${id})`] });
    return sendJSON(res, 200, { id });
  }
  if (urlPath === '/api/restore/fresh-start') {
    if (body.confirm !== 'START FRESH') return sendJSON(res, 400, { error: 'Type START FRESH to confirm. Nothing was changed.' });
    if (!current) return notLoaded(res);
    let p;
    try { p = startFresh(req.user && req.user.id); } catch (e) {
      if (!e.shown) throw e;
      activity.record(req, req.user, 'Backup problem', { app: 'Student Details', changes: [e.message] });
      return sendJSON(res, 500, { error: e.message, safety: e.safety });
    }
    activity.record(req, req.user, 'Started fresh', { app: 'Student Details', changes: [`Kept ${p.kept} students with ${freshStart.KEEP.join(', ').toLowerCase()}; deleted ${p.removed.length} students, every other detail, all student cards and the Mock Team's bookings. The data as it was before is saved as ${p.safety}`] });
    return sendJSON(res, 200, { ok: true, kept: p.kept, removed: p.removed.length, safety: p.safety });
  }
  if (urlPath !== '/api/restore') return sendJSON(res, 404, { error: 'Not found' });
  const id = String(body.id || '');
  const parts = (Array.isArray(body.parts) ? body.parts : []).filter((p) => ['students', 'facts', 'partners', 'cards', 'records'].includes(p));
  if (!BACKUP_ID.test(id)) return sendJSON(res, 400, { error: 'Choose a backup to restore.' });
  if (!parts.length) return sendJSON(res, 400, { error: 'Choose what to restore.' });
  const snap = backups.read(id);
  if (!snap) return sendJSON(res, 404, { error: 'That backup could not be read.' });
  // Check everything before changing anything.
  if (parts.includes('students') && !isValidWorkbook(snap.students)) return sendJSON(res, 400, { error: 'The students in that backup could not be read, so nothing was restored.' });
  if (parts.includes('facts') && !Array.isArray(snap.facts)) return sendJSON(res, 400, { error: 'That backup has no Universities, so nothing was restored.' });
  if (parts.includes('partners') && !Array.isArray(snap.partners)) return sendJSON(res, 400, { error: 'That backup has no Partner Universities, so nothing was restored.' });
  if (parts.includes('cards') && (!snap.cards || typeof snap.cards !== 'object')) return sendJSON(res, 400, { error: 'That backup has no student cards, so nothing was restored.' });
  if (parts.includes('records') && !snap.planning && !Array.isArray(snap.b2b) && !snap.templates) return sendJSON(res, 400, { error: 'That backup has no B2B partners or Dashboard records, so nothing was restored.' });
  const safety = backups.create('before-restore');
  // All or nothing (7 Dec 2026): when a part cannot be written (a full disk), every part already changed is put back from the copy
  // made just now, so the data is never left half from the backup and half as it was.
  const changed = [];
  let done;
  try { done = putBack(snap, parts, changed); } catch (e) {
    const back = undoPutBack(safety, changed, e);
    activity.record(req, req.user, 'Backup problem', { app: 'Student Details', changes: [back
      ? `The restore of ${id} could not be finished (${e.code || 'the data could not be written'}), so everything was put back as it was before. Nothing was restored.`
      : `The restore of ${id} stopped part-way (${e.code || 'the data could not be written'}) and the data as it was could not be put back. Restore ${safety} (the copy made just before) once the server can write again.`] });
    return sendJSON(res, 500, { error: back
      ? 'The restore could not be finished (the server could not write the data), so everything was put back as it was. Nothing was restored. Free some disk space on the server, then try again.'
      : `The restore stopped part-way and the data as it was could not be put back. Restore ${safety} (the copy made just before) once the server can write again.`, safety });
  }
  activity.record(req, req.user, 'Restored data', { app: 'Student Details', changes: [`Restored ${done.join(', ')} from the backup ${id}. The data as it was before is saved as ${safety}`] });
  return sendJSON(res, 200, { ok: true, restored: done, safety });
}

// Version 1.1 (the owner, 29 Nov 2026: no student access for now): a student's login cannot log in or keep a session
// (shared/accounts.js). This second lock refuses everything to such an account all the same, so an old student login can never
// reach a page or any data. Returns true when it answered.
async function studentGate(req, res, urlPath) {
  if (urlPath.startsWith('/api/')) { sendJSON(res, 403, { error: 'Student logins are switched off.' }); return true; }
  send(res, 302, '', { Location: '/login' });
  return true;
}

// An agent's own login (answer 76, 10 Dec 2026): an outside company. Since answer 84 (10 Dec 2026) it works on the portal's own pages,
// as a branch has them: Today, Dashboard, All Students and the student card, scoped to its own students, with Booking, Commission and
// My team (agent.html, agent-page.js) and Universities. Every shared address it reads is answered for it by agent-shared.js (Today, the
// tasks, the Dashboard, the card and what it may write there) or by the team rules (All Students: Teams.sheetViewFor, its own students
// without the University Partner, the Payment, CAS and Visa columns and the columns of Teams.AGENT_HIDDEN). Any other page sends it to
// Today and every other answer is 404, so no other student, no partner list, no Incentive, Users or Activity is ever looked at for it.
// Returns true when it answered.
const AGENT_OWN_PAGES = new Set(['/agent/booking', '/agent/commission', '/agent/team']);
// The shared pages an agent opens (answer 84), and the old addresses of its own pages, which lead to them.
const AGENT_SHARED_PAGES = { '/today': '/today.html', '/my-dashboard': '/my-dashboard.html', '/students': '/index.html', '/student': '/student.html' };
const AGENT_OLD_PAGES = { '/agent': '/today', '/agent/today': '/today', '/agent/dashboard': '/my-dashboard', '/dashboard': '/my-dashboard', '/agent/students': '/students', '/agent/student': '/student' };
const AGENT_API = [/^\/api\/agent\//, /^\/api\/(me|demo|brand|partner-access|readings|media|fact-courses|eligibility|course-link)$/, /^\/api\/facts(\/intakes|\/english|\/[a-f0-9]{12}(\/deadlines|\/choices)?)?$/, /^\/api\/apply-through\/find$/, /^\/api\/security\/automation$/];
async function agentGate(req, res, urlPath) {
  const q = () => new URL(req.url, 'http://x').searchParams;
  if (urlPath.startsWith('/api/')) {
    // The menu's quick search, its own students only.
    if (urlPath === '/api/students/search' && req.method === 'GET') { sendJSON(res, 200, { students: agentPortal.search(req.user, (q().get('q') || '').slice(0, 100)), agent: true }); return true; }
    // Today, the tasks, the Dashboard and the student card, answered for the agent (agent-shared.js).
    if (await agentShared.handle(req, res, urlPath)) return true;
    // All Students: the sheet of its own students (Teams.sheetViewFor, by the agent's own view key). It changes no cell (answer 84).
    if ((urlPath === '/api/data' || urlPath === '/api/revision') && req.method === 'GET') return false;
    if (urlPath === '/api/data') { sendJSON(res, 403, { error: 'Only NIEC changes the students. Open the student card to write a note or a task.' }); return true; }
    // The sheet's helpers, answered empty: no other desk, no partner, no source list reaches an agent.
    if (urlPath === '/api/presence' && req.method === 'POST') { sendJSON(res, 200, { peers: [], revision: current ? current.revision : 0 }); return true; }
    if (urlPath === '/api/events' && req.method === 'GET') {
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 5000\n\n');
      res.write('data: ' + JSON.stringify({ peers: [], revision: current ? current.revision : 0 }) + '\n\n');
      const end = setTimeout(() => { try { res.end(); } catch (e) { /* gone */ } }, 55000);
      req.on('close', () => clearTimeout(end));
      return true;
    }
    if (urlPath === '/api/event-tags' && req.method === 'GET') { sendJSON(res, 200, { groups: [], sources: {} }); return true; }
    if (urlPath === '/api/partner-choices' && req.method === 'GET') { sendJSON(res, 200, { universities: [], partners: [], allPartners: [], endedPartners: [], offices: [], agents: [], notPartners: [] }); return true; }
    if (urlPath === '/api/card-lists' && req.method === 'GET') { sendJSON(res, 200, { medicalDays: {} }); return true; }
    // The shapes the Universities pages read, empty (the agent's review, 10 Dec 2026: an empty {} left a university's page grey).
    if (urlPath === '/api/course-watch' && req.method === 'GET') { sendJSON(res, 200, { warnings: [], admin: false }); return true; }
    if (urlPath === '/api/branch-universities' && req.method === 'GET') { sendJSON(res, 200, { universities: {} }); return true; }
    const writes = urlPath.startsWith('/api/agent/') || urlPath === '/api/eligibility' || urlPath === '/api/security/automation' || urlPath === '/api/course-link';
    if (AGENT_API.some((r) => r.test(urlPath)) && (req.method === 'GET' || writes)) return false;
    sendJSON(res, 404, { error: 'Not found' });
    return true;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { send(res, 405, 'Method not allowed'); return true; }
  const search = q().toString();
  if (urlPath === '/') { send(res, 302, '', { Location: '/today' }); return true; }
  if (AGENT_OLD_PAGES[urlPath]) { send(res, 302, '', { Location: AGENT_OLD_PAGES[urlPath] + (search ? `?${search}` : '') }); return true; }
  if (AGENT_SHARED_PAGES[urlPath]) { await servePage(req, res, AGENT_SHARED_PAGES[urlPath]); return true; }
  if (AGENT_OWN_PAGES.has(urlPath)) { servePlain(req, res, '/agent.html'); return true; }
  if (urlPath === '/universities' || urlPath === '/fact-file') return false;
  // The files every page loads (scripts, styles, pictures, fonts), never a page of the portal's own.
  if (!/\.html$/i.test(urlPath) && (STATIC_FILES[urlPath] || SHARED_FILES[urlPath] || /^\/(fonts|partner-logos|vendor)\//.test(urlPath) || /^\/[bc]-[\w-]+\.(js|css)$/.test(urlPath))) return false;
  send(res, 302, '', { Location: '/today' });
  return true;
}
// What Business Development (watching only, answer 76.4) may write: a note or a task on a student card, its own task reading, its
// own mailbox, phone and team choice, and the agents' registration requests (agent-portal.js checks each).
const WATCH_WRITES = [/^\/api\/cards\/[\w-]{1,64}\/(notes|tasks)(\/[a-z0-9]{6,32})?(\/delete)?$/, /^\/api\/tasks\/seen$/, /^\/api\/my-team$/, /^\/api\/my-mail(\/|$)/,
  /^\/api\/push\//, /^\/api\/security\/automation$/, /^\/api\/presence$/, /^\/api\/eligibility$/, /^\/api\/agent-requests\/[a-f0-9]{12}\/(approve|refuse)$/, /^\/api\/export-log$/,
  /^\/api\/bd\/agents\/[a-f0-9]{12}\/(checks|contacts)(\/[a-f0-9]{12}(\/delete)?)?$/]; // proposed answer 85: its own onboarding ticks and contact log (bd-api.js)
function servePlain(req, res, file) { req.url = file; return serveStatic(req, res); }

// For /healthz: how long the server lately kept requests waiting (the 99th percentile of the event-loop delay, over the last five
// minutes or so), and when the newest daily copy was made. A slow page can then be told apart from a slow server or a stopped backup.
const loopDelay = require('perf_hooks').monitorEventLoopDelay({ resolution: 20 });
loopDelay.enable();
let loopP99Before = null;
setInterval(() => { loopP99Before = loopDelay.count ? loopDelay.percentile(99) : loopP99Before; loopDelay.reset(); }, 5 * 60 * 1000).unref();
const loopP99Ms = () => {
  const ns = loopDelay.count ? loopDelay.percentile(99) : loopP99Before;
  return ns == null ? 0 : Math.round(ns / 1e5) / 10; // nothing measured yet (just started): no wait seen, so 0
};
let lastDaily = { at: 0, value: null };
function lastDailyBackupAt() {
  if (Date.now() - lastDaily.at < 60 * 1000) return lastDaily.value;
  let newest = 0;
  try {
    fs.readdirSync(backups.folder).forEach((f) => { if (/^niec-daily-.*\.json\.gz$/.test(f)) newest = Math.max(newest, fs.statSync(path.join(backups.folder, f)).mtimeMs); });
  } catch (e) { /* no copies yet */ }
  lastDaily = { at: Date.now(), value: newest ? new Date(newest).toISOString() : null };
  return lastDaily.value;
}

const handle = async (req, res) => {
  try {
    const urlPath = req.url.split('?')[0];
    dailyBackup(); // the day's 6 p.m. copy, if it is due and missing (the host may have put the server to sleep)
    dueJobs(); // version 1.1: the mock reminders, the Thursday refresh and Navitas, if due (the host may have stopped the timers)
    if (urlPath === '/login' && req.method === 'GET') {
      // Already logged in (a bookmark of the login page, or Back after logging in): straight on to the page asked for, or home. Only a
      // path on this site is followed, never another website (the live check of 5 Dec 2026 found an empty sign-in card here).
      if (accounts.loggedIn(req)) {
        const asked = new URL(req.url, 'http://x').searchParams.get('next') || '/';
        const safe = /^\/(?![/\\])/.test(asked.replace(/[\t\n\r]/g, '')) ? asked : '/';
        return send(res, 302, '', { Location: safe, 'Cache-Control': 'no-store' });
      }
      req.url = '/login.html';
      return serveShared(req, res);
    }
    // For an uptime monitor: answers without a login and says nothing about the data. `since` is when this copy of the server
    // started and `startMs` how long it took to get ready (version 1.0), so a slow first page can be told apart: a server the host
    // had stopped and started again shows a new `since`.
    // Version 1.1: also which code is running (the first 8 characters of its fingerprint) and the free disk of the data folder.
    // While the students are not loaded it answers 503 with the reason, so a monitor sees the problem instead of "ok".
    if (urlPath === '/healthz' && req.method === 'GET') {
      const free = freeDiskMb();
      // Nothing secret: the Node version, the memory in use, how long this copy has run, the newest daily copy and the event-loop delay.
      const info = {
        since: STARTED_AT, startMs: READY_MS, code: CODE_ID.slice(0, 8), ...(free === null ? {} : { freeDiskMb: free }),
        node: process.version, rssMb: Math.round(process.memoryUsage.rss() / 1048576), uptimeS: Math.round(process.uptime()),
        // Version 1.4: the memory the data really holds, and how far Node lets it grow before it stops. A host stops a process that
        // passes its own memory limit: heapLimitMb above that limit means set NODE_OPTIONS=--max-old-space-size (README, Speed).
        heapMb: Math.round(process.memoryUsage().heapUsed / 1048576), heapLimitMb: Math.round(require('v8').getHeapStatistics().heap_size_limit / 1048576),
        lastDailyBackup: lastDailyBackupAt(), eventLoopP99Ms: loopP99Ms(),
        // Version 1.6 (D4): each live reading by name, ok or failing, and its last good run (no error text: that is behind the login).
        readings: (() => { try { return readingsHealth.summary(); } catch (e) { return []; } })(),
        smallPictures,
      };
      return current ? sendJSON(res, 200, { ok: true, ...info }) : sendJSON(res, 503, { ok: false, reason: NOT_LOADED, ...info });
    }
    // The product name and the company name, for the login page and the menu: nothing private.
    if (urlPath === '/api/brand' && req.method === 'GET') {
      const sig = messages.signature();
      return sendJSON(res, 200, { product: 'Student Recruit 360', company: sig.company, short: sig.short });
    }
    // The consultancy's logo, for the menu and the login page (nothing private): the consultancy's own brand-logo.png in the data
    // folder wins; the file shipped in shared/ is only the first installation's starting logo.
    if (urlPath === '/brand-logo.png' && req.method === 'GET') {
      let logo = null;
      for (const f of [path.join(DATA_DIR, 'brand-logo.png'), path.join(ROOT, '..', 'shared', 'brand-logo.png')]) { try { logo = fs.readFileSync(f); break; } catch (e) { /* the next one */ } }
      return logo ? send(res, 200, logo, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' }) : send(res, 404, 'Not found');
    }
    // The same logo drawn as a vector picture (always sharp): used while the consultancy has not uploaded its own logo; once it has, this answers
    // "not found" and the pages fall back to that logo (brand-logo.png above).
    if (urlPath === '/brand-logo.svg' && req.method === 'GET') {
      let svg = null;
      if (!fs.existsSync(path.join(DATA_DIR, 'brand-logo.png'))) { try { svg = fs.readFileSync(path.join(ROOT, '..', 'shared', 'brand-logo.svg')); } catch (e) { /* none */ } }
      return svg ? send(res, 200, svg, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' }) : send(res, 404, 'Not found');
    }
    if (urlPath === '/favicon.png' || urlPath === '/apple-touch-icon.png') return serveStatic(req, res);
    // What a phone needs to keep Student Recruit 360 on its Home Screen (the name, the icon, the first page): nothing private, so before the login
    // (a browser asks for it without the login cookie).
    if (urlPath === '/manifest.webmanifest' && req.method === 'GET') {
      const sig = messages.signature();
      // Added to an iPhone's Home Screen from the pairing page, Student Recruit 360 opens on that page again to finish turning WhatsApp on.
      const pairing = new URL(req.url, 'http://x').searchParams.get('pair') || '';
      // Under a folder of the domain (NIEC_BASE_PATH, "/niec" on the live server) every address of the Home Screen app is inside it: this
      // answer is JSON, which base-path.js does not rewrite (review, 28 Nov 2026: the phone app opened the domain's own /today).
      const B = require('./base-path').normalize(process.env.NIEC_BASE_PATH);
      const start = B + (/^[\w-]{20,40}$/.test(pairing) ? `/pair?t=${pairing}` : '/today');
      return send(res, 200, JSON.stringify({ name: `Student Recruit 360${sig.short ? ' · ' + sig.short : ''}`, short_name: 'Student Recruit 360', start_url: start, scope: B + '/', display: 'standalone', background_color: '#f5f5f7', theme_color: '#f5f5f7',
        icons: [{ src: B + '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }, { src: B + '/favicon.png', sizes: '128x128', type: 'image/png' }] }), { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache' });
    }
    // The service worker shows the notification on the phone and opens the chat when it is tapped (see push.js). It must be at the
    // top of the site to work for every page.
    if (urlPath === '/sw.js' && req.method === 'GET') { req.url = '/sw.js'; return serveStatic(req, res); }
    // Connecting a phone (the owner, 17 Nov 2026: as simple as possible): the phone's camera opens /pair?t=<code> from the code on the
    // computer; one tap turns the notifications on. The phone does not log in: the one-time code says whose phone it is. The page that
    // opens a chat (/wa) shows only what is in its own address, so it needs no login either.
    if (req.method === 'GET' && (urlPath === '/pair' || urlPath === '/wa')) { req.url = urlPath + '.html'; return serveStatic(req, res); }
    if (req.method === 'GET' && ['/pair-page.js', '/wa-page.js', '/phone.css'].includes(urlPath)) return serveStatic(req, res);
    if (urlPath === '/api/push/pair-state' && req.method === 'GET') {
      const p = push.pairOf(new URL(req.url, 'http://x').searchParams.get('t'), true);
      return sendJSON(res, 200, p ? { valid: true, name: String(p.user.name || '').split(/\s+/)[0], key: push.publicKey() } : { valid: false });
    }
    if (urlPath === '/api/push/pair' && req.method === 'POST') {
      let body;
      try { body = await readJSONBody(req, 8 * 1024); } catch (e) { return sendJSON(res, e.statusCode || 400, { error: e.message }); }
      const out = push.pairWith(body && body.token, body && body.subscription, String((body && body.name) || '').slice(0, 60), body && body.old);
      if (out.error) return sendJSON(res, 400, { error: out.error });
      activity.record(req, out.user, 'Changed settings', { app: 'My phone', changes: [`Connected their phone (${out.device.name}) for WhatsApp, with the code from the computer`] });
      const site = `https://${String(req.headers.host || 'localhost').replace(/[^\w.:-]/g, '')}`;
      push.send(out.user.id, { title: 'WhatsApp is on', body: 'From now on, WhatsApp on the computer opens the chat here.', url: '/today', tag: 'sr360-test' }, site, 'sr360-test').catch(() => {});
      // The id and secret go to this phone only, so it can hand over a new push address by itself later (push.js renew).
      return sendJSON(res, 200, { ok: true, name: String(out.user.name || '').split(/\s+/)[0], device: { id: out.device.id, secret: out.secret } });
    }
    // The phone's own service worker (no login on the phone; its secret says which phone it is): a new push address when the phone
    // changed it (so it never has to be connected again), and "arrived" / "opened" for a notification (the computer shows it).
    if ((urlPath === '/api/push/renew' || urlPath === '/api/push/ack') && req.method === 'POST') {
      let body;
      try { body = await readJSONBody(req, 8 * 1024); } catch (e) { return sendJSON(res, e.statusCode || 400, { error: e.message }); }
      const b = body || {};
      const out = urlPath === '/api/push/renew' ? push.renew(b.d, b.k, b.subscription) : push.ack(b.d, b.k, b.m, b.ev === 'opened' ? 'opened' : 'got');
      return sendJSON(res, out.error ? (out.gone ? 410 : 400) : 200, out);
    }
    if (PUBLIC_SHARED.has(urlPath)) return serveShared(req, res); // the logo, for the login page
    // The student's booking page and its data (the owner, 22 Nov 2026): no login, only free times (mock-team-api.js).
    if (await mockTeam.handlePublic(req, res, urlPath, serveStatic)) return;
    // An agent company's registration page and its form (answer 76.1): no login; a request waits for approval (agent-portal.js).
    if (await agentPortal.handlePublic(req, res, urlPath, serveStatic)) return;
    // The Advisor connector checks its own secret in the address, so it answers before the login.
    if (await advisor.handle(req, res, urlPath)) return;
    if (await advisorWrite.handle(req, res, urlPath)) return;
    // Logging in, the login steps, /api/me, and Admin's people/devices/settings.
    if (await accounts.handleApi(req, res, urlPath)) return;
    if (!requireAuth(req, res)) return;
    // A student's own login (the owner, 20 Nov 2026) opens their own portal, and nothing else: every other page
    // and every other piece of data is refused here, before any of it is looked at (see studentGate).
    if (isStudent(req.user) && await studentGate(req, res, urlPath)) return;
    // An agent's own login (answer 76) reaches its own pages and answers only, and Universities; everything else is refused here,
    // before any of it is looked at (see agentGate).
    if (Teams.isAgent(req.user) && await agentGate(req, res, urlPath)) return;
    // Business Development (answer 76.4) watches the agents' students: of what writes, only notes, tasks and its own settings.
    if (Teams.watchOnly(req.user) && req.method !== 'GET' && req.method !== 'HEAD' && !WATCH_WRITES.some((r) => r.test(urlPath))) return sendJSON(res, 403, { error: Teams.WATCH_REFUSAL });
    // Security S1 and S2: reading counted; slowed past the soft limit, refused once the login was paused.
    {
      const g = readGuard.check(req, urlPath, new URL(req.url, 'http://x').searchParams);
      if (g.stop) return sendJSON(res, 423, { error: g.stop });
      if (g.wait) await new Promise((r) => setTimeout(r, g.wait));
    }
    // Security S6: a page that finds itself in an automated browser tells the server; with blockAutomation on, this device's
    // login is ended and Admin is told.
    if (urlPath === '/api/security/automation' && req.method === 'POST') {
      if (securitySettings().blockAutomation !== true) return sendJSON(res, 200, { ended: false });
      // The owner's own checker (6 Dec 2026): a browser carrying the secret checker key keeps its login (shared/accounts.js).
      if (checkerKeyOk(req, process.env.SR360_CHECKER_KEY)) return sendJSON(res, 200, { ended: false, checker: true });
      const n = accounts.endSessionOf(req);
      activity.record(req, req.user, 'Logged out', { app: 'Security', changes: ['The page was opened in a browser driven by a program (a script or an AI tool): this login was ended'] });
      readingsHealth.alert({ key: `automation:${req.user.username}`, title: 'An automated browser was used', text: `${req.user.name} (${req.user.username}) opened the portal in a browser driven by a program (a script or an AI tool), from ${clientIp(req) || 'an unknown address'}. That login was ended.`, todo: 'If this was not them, change their password on Users.' }).catch(() => {});
      return sendJSON(res, 200, { ended: n > 0 });
    }
    // Security S3: Export Excel is Admin's and the Manager's; each export is written in Activity before the file is made.
    if (urlPath === '/api/export-log' && req.method === 'POST') {
      if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Only Admin and the Manager export students.' });
      let b = {};
      try { b = (await readJSONBody(req, 4 * 1024)) || {}; } catch (e) { return sendJSON(res, e.statusCode || 400, { error: e.message }); }
      const rows = Math.max(0, Math.min(1e6, Number(b.rows) || 0));
      activity.record(req, req.user, 'Exported', { app: 'Student Details', changes: [`Exported ${rows} student${rows === 1 ? '' : 's'} of ${String(b.intake || 'an intake').slice(0, 80)} to Excel`] });
      return sendJSON(res, 200, { ok: true });
    }

    // Going to any other page of the site locks Incentive again, so its password is asked every time.
    if (req.method === 'GET' && PAGE_PATHS.has(urlPath)) incentiveLock.lock(req.sessionId);
    if (urlPath === '/commission' || urlPath.startsWith('/commission/')) return send(res, 301, '', { Location: '/incentive/' }); // the old address of Incentive
    if (urlPath === '/incentive' || urlPath.startsWith('/incentive/')) return await handleIncentive(req, res, urlPath);

    // The pages. The Manager lands on the dashboard; Admin-only pages send anyone else back home.
    const home = '/today';
    if (req.method === 'GET') {
      const page = {
        '/students': 'index.html', '/dashboard': 'dashboard.html', '/users': 'users.html', '/activity': 'activity.html', '/partner-universities': 'direct.html',
        '/student': 'student.html', '/wa': 'wa.html', '/my-email': 'bulk.html', '/bulk-add': 'bulk-add.html', '/today': 'today.html', '/my-dashboard': 'my-dashboard.html', '/b2b-partners': 'b2b.html', '/agents': 'agents.html', '/apply-through': 'apply-through.html', '/events': 'events.html', '/bookings': 'bookings.html', '/interview-guidelines': 'interview-guidelines.html',
      }[urlPath];
      // The Follow-up Team works from All Students (its follow-up list) and Universities only (the owner, 21 Nov 2026): no Today, no
      // Dashboard, no Follow-up page (messages to many students stay with Admin and the branches).
      const fuOwn = ownTeamFollowup(req.user);
      if (urlPath === '/') return send(res, 302, '', { Location: fuOwn ? '/students' : '/today' });
      if (fuOwn && ['/my-email', '/message-templates'].includes(urlPath)) return send(res, 302, '', { Location: '/students#setup' });
      if (fuOwn && ['/today', '/dashboard', '/my-dashboard', '/bulk', '/bulk-add', '/today.html', '/dashboard.html', '/my-dashboard.html', '/bulk.html', '/bulk-add.html'].includes(urlPath)) return send(res, 302, '', { Location: '/students' });
      if (fuOwn && urlPath === '/students') return servePage(req, res, '/followup.html');
      // The Application Team works from Today, All Students and Universities (the owner, 21 Nov 2026): no Dashboard, no Partners pages,
      // no Mock interviews for anyone whose own team is Application (Apply now on a university still shows the partner and its portal).
      // Nor Follow-up (the owner, 22 Nov 2026): following students up is not the Application Team's work.
      // Also by the file's own address ("/bulk.html"), so a page closed to the team cannot be opened by typing it (review, 22 Nov 2026).
      // Their own email, signature and WhatsApp number (/bulk, "Your email and signature" in the account menu) are open to them (the owner,
      // 3 Dec 2026), so the card's Email button sends from their own mailbox; Add many students stays closed.
      if (ownTeamApplication(req.user) && ['/dashboard', '/my-dashboard', '/partners', '/partner-universities', '/b2b-partners', '/agents', '/apply-through', '/bulk-add',
        '/dashboard.html', '/my-dashboard.html', '/partners.html', '/direct.html', '/b2b.html', '/agents.html', '/apply-through.html', '/bulk-add.html'].includes(urlPath)) return send(res, 302, '', { Location: home });
      // The Mock Team works from Today, Bookings, All Students, Universities and Interview guidelines (the owner, 22 Nov 2026): no
      // Dashboard, no Partners pages, no Add many students. Their own email, signature and WhatsApp number (/bulk, "Your email and
      // signature" in the account menu) are open to them (the owner, 3 Dec 2026), so the card's Email button sends from their mailbox.
      if (ownTeamMock(req.user) && ['/dashboard', '/my-dashboard', '/partners', '/partner-universities', '/b2b-partners', '/agents', '/apply-through', '/bulk-add',
        '/dashboard.html', '/my-dashboard.html', '/partners.html', '/direct.html', '/b2b.html', '/agents.html', '/apply-through.html', '/bulk-add.html'].includes(urlPath)) return send(res, 302, '', { Location: home });
      // A branch works from Today, Dashboard, All Students and Universities (the owner, 26 Nov 2026): no Add many students, no Follow-up
      // and no Partners pages, by their own file's address either. Their own email, signature and WhatsApp number (/bulk, "Add email" in
      // the account menu) are open to them (the owner, 3 Dec 2026: the same account menu for every team).
      if (ownTeamBranch(req.user) && ['/bulk-add', '/partners', '/partner-universities', '/b2b-partners', '/agents',
        '/bulk-add.html', '/partners.html', '/direct.html', '/b2b.html', '/agents.html'].includes(urlPath)) return send(res, 302, '', { Location: home });
      // Business Development (answer 76): Today, its Dashboard of the agents, All Students (the agents' students), its Partners view
      // and Universities. No Add many students, no team Dashboard, no full Partners pages.
      const bdOwn = Teams.ownTeamBd(req.user);
      if (bdOwn && ['/dashboard', '/my-dashboard', '/dashboard.html', '/my-dashboard.html'].includes(urlPath)) return send(res, 302, '', { Location: '/bd/dashboard' });
      // Round 17: Admin's Partners addresses (a link to /agents from Agent health, an old bookmark) open BD's own Partners, at the same tab.
      if (bdOwn && ['/partners', '/partners.html', '/agents', '/agents.html'].includes(urlPath)) return send(res, 302, '', { Location: '/bd/partners' });
      if (bdOwn && ['/b2b-partners', '/b2b.html'].includes(urlPath)) return send(res, 302, '', { Location: '/bd/partners#b2b' });
      if (bdOwn && ['/partner-universities', '/direct.html'].includes(urlPath)) return send(res, 302, '', { Location: '/bd/partners#direct' });
      if (bdOwn && ['/bulk-add', '/bulk-add.html'].includes(urlPath)) return send(res, 302, '', { Location: home });
      if (urlPath === '/bd/dashboard' || urlPath === '/bd/partners' || urlPath === '/bd/agents' || urlPath === '/bd/agent') {
        if (!(bdOwn || hasAdminRights(req.user) || who(req.user).departments.includes('bd'))) return send(res, 302, '', { Location: home + '?notice=admin' });
        return servePlain(req, res, '/bd.html');
      }
      if (urlPath === '/agent' || urlPath.startsWith('/agent/')) return send(res, 302, '', { Location: home }); // an agent's own pages
      // Partners: one place for Partner Universities, B2B Partners and Agents (the owner, 17 Nov 2026). It opens the first of the three
      // this account may see; a switch at the top of each moves between them (partners-switch.js).
      if (urlPath === '/partners') {
        const a = partnerAccess(req.user);
        const first = a.direct ? '/partner-universities' : a.b2b ? '/b2b-partners' : a.agents ? '/agents' : null;
        return send(res, 302, '', { Location: first || home + (String(home).includes('?') ? '&' : '?') + 'notice=admin' });
      }
      // Universities lives at /universities (the owner, 29 Nov 2026: an address that says what the page is). The old /fact-file, in
      // bookmarks and in links already sent, moves there for good with whatever it asked for (?u=..., ?for=..., ?backup=...).
      if (urlPath === '/fact-file') return send(res, 301, '', { Location: '/universities' + new URL(req.url, 'http://x').search });
      if (urlPath === '/universities') { // the list, or one university's page (?u=...); every account may read
        return servePage(req, res, new URL(req.url, 'http://x').searchParams.get('u') ? '/university.html' : '/universities.html');
      }
      if (urlPath === '/admin') return send(res, 302, '', { Location: hasAdminRights(req.user) ? '/users' : home }); // the old address
      // Message templates and the one-student compose page are gone (the owner, 17 Nov 2026: the card has Call, WhatsApp, Email and
      // Copy number); a person's email, signature and WhatsApp number are set up on Follow-up, where messages are sent from.
      // "Add email" in the account menu, for every account (the owner, 3 Dec 2026): its own page at /my-email (bulk.html), which holds
      // only the person's own mailbox, signature and WhatsApp number, so every account may set theirs up. The old addresses
      // (/bulk, where the Follow-up section was until version 1.1, and /message-templates) lead there, so nothing saved or bookmarked breaks.
      if (['/bulk', '/bulk.html', '/message-templates'].includes(urlPath)) return send(res, 302, '', { Location: '/my-email' });
      if (urlPath === '/compose') { const sid = new URL(req.url, 'http://x').searchParams.get('id'); return send(res, 302, '', { Location: sid ? '/student?id=' + encodeURIComponent(sid) : home }); }
      // A team's Dashboard is its own page (My dashboard); Admin and the Manager keep the full one.
      const fullDashboard = hasAdminRights(req.user);
      if (urlPath === '/dashboard' && !fullDashboard) return send(res, 302, '', { Location: '/my-dashboard' });
      if (urlPath === '/my-dashboard' && fullDashboard) return send(res, 302, '', { Location: '/dashboard' });
      if (page) {
        // Every account opens the sheet and a student card (each shows only the students the account sees); the Dashboard is for
        // Admin and the Manager; the partner pages as partner-access.js says; the rest is Admin's.
        const access = partnerAccess(req.user);
        const shared = { '/partner-universities': access.direct, '/b2b-partners': access.b2b, '/agents': access.agents, '/apply-through': access.applyThrough, '/bookings': bookingsAccess(req.user), '/interview-guidelines': guidelinesAccess(req.user) }[urlPath];
        const allowed = Boolean(shared) || ['/students', '/student', '/wa', '/today', '/my-dashboard', '/my-email'].includes(urlPath) || (urlPath === '/bulk-add' && !isReadOnly(req.user)) || hasAdminRights(req.user);
        if (!allowed) return send(res, 302, '', { Location: home + (String(home).includes('?') ? '&' : '?') + 'notice=admin' });
        return servePage(req, res, '/' + page);
      }
    }
    if (urlPath === '/api/demo' && req.method === 'GET') return sendJSON(res, 200, { demo: process.env.SR360_DEMO === '1' });
    // Data readings (version 1.6, D4): each live reading, its state, last runs and problem, for Admin (Universities, Data readings).
    if (urlPath === '/api/readings' && req.method === 'GET') {
      // Fix round 2 of the review of task D: an account without Admin's rights (Admin and the Manager have them, answer 35) opening Universities is told "nothing to show" (no line
      // is drawn), not refused, so its console shows no failed request. Nothing of the readings is given.
      if (!hasAdminRights(req.user)) return sendJSON(res, 200, { readings: null });
      // With the pages that look like one university (version 1.6, D2), for the "Possible duplicates" line beside it (no second request).
      return sendJSON(res, 200, { readings: readingsHealth.list(), mail: Boolean(accounts.emailConfig()), duplicates: facts.duplicates() });
    }
    // "Try again now" (the owner, 10 Dec 2026): Admin starts the Thursday partner refresh at once, after correcting a login on a B2B
    // card, instead of waiting for the next Thursday. One run at a time; the answer comes before the reading ends, and Data readings
    // shows the result (readings-health.js). Only on Admin's press: nothing is tried again by itself.
    // Study Info Centre's Connect window (answer 99): status, Connect (sign in from this server), the emailed code, Disconnect.
    if (urlPath.startsWith('/api/sic/') && await sicReader.handle(req, res, urlPath, { allowed: hasAdminRights, sendJSON, readJSONBody, record: (rq, changes) => { try { activity.record(rq, rq.user, 'Edited partners', { app: 'Study Info Centre', changes }); } catch (e) { /* the answer is sent all the same */ } } })) return;
    // Read now for Study Info Centre (answer 99): once Admin has connected it; one run at a time; Activity records who.
    if (urlPath === '/api/readings/sic/run' && req.method === 'POST') {
      if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Only Admin can start a reading.' });
      if (process.env.SIC_READING === 'off') return sendJSON(res, 409, { error: 'The Study Info Centre reading is switched off on this server.' });
      if (!sicReader.connected()) return sendJSON(res, 409, { error: 'Connect Study Info Centre first (Partners, Study Info Centre, Contacts and login).' });
      if (sicRefresh.isRunning()) return sendJSON(res, 202, { started: false, alreadyRunning: true });
      sicRefresh.run('admin').catch(() => {});
      try { activity.record(req, req.user, 'Edited universities', { app: 'Study Info Centre', changes: ['Started the Study Info Centre reading now (every UK course of its course search)'] }); } catch (e) { /* the reading goes on */ }
      return sendJSON(res, 202, { started: true });
    }
    if (urlPath === '/api/readings/partners/run' && req.method === 'POST') {
      if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Only Admin can start a reading.' });
      if (typeof partnerRefresh === 'undefined' || !partnerRefresh.enabled()) return sendJSON(res, 409, { error: 'The partner refresh is switched off on this server.' });
      // A reading already going (the Thursday one) is not started twice; the window says so and shows that reading's result.
      if (partnerRefresh.isRunning()) return sendJSON(res, 202, { started: false, alreadyRunning: true });
      partnerRefresh.run('admin').catch(() => {});
      // Read now (11 Dec 2026): who started it is written in Activity; the reading writes its own result there when it ends.
      try { activity.record(req, req.user, 'Edited universities', { app: 'Thursday refresh', changes: ['Started the partner reading now (Real Dreams through Route2Uni, and Adventus), with the logins on their B2B cards'] }); } catch (e) { /* the reading goes on */ }
      return sendJSON(res, 202, { started: true });
    }
    // Read now for the Navitas toolkit (11 Dec 2026, the April/May measure: the colleges' May/June intake comes with the toolkit's next
    // reading): Admin reads the sheet at once instead of waiting for Monday or Thursday. One run at a time; Activity records who.
    if (urlPath === '/api/readings/navitas/run' && req.method === 'POST') {
      if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Only Admin can start a reading.' });
      if (!navitas.enabled()) return sendJSON(res, 409, { error: 'The Navitas toolkit reading is switched off on this server.' });
      if (navitas.isRunning()) return sendJSON(res, 202, { started: false, alreadyRunning: true });
      navitas.run('admin').catch(() => {}); // its result goes to Data readings and Activity as on Monday and Thursday (onRun, record)
      try { activity.record(req, req.user, 'Edited universities', { app: 'Navitas toolkit', changes: ['Started the Navitas toolkit reading now (the shared Google Sheet)'] }); } catch (e) { /* the reading goes on */ }
      return sendJSON(res, 202, { started: true });
    }
    // A course page that is gone or no longer matches (11 Dec 2026, "7 course pages need a look"): Admin's "Find the new page" reads the
    // university's sitemap now and offers the address found (nothing is written); "Use this address" (asked first) keeps it for the
    // course, the warning goes and the page is checked again in the next round. Activity records it.
    if (urlPath === '/api/course-watch/find' && req.method === 'POST') {
      if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Only Admin looks for a new course page.' });
      let body;
      try { body = await readJSONBody(req, 4 * 1024); } catch (e) { return sendJSON(res, e.statusCode || 400, { error: e.message }); }
      const key = String((body && body.key) || '');
      const w = courseWatch.warnings().find((x) => x.key === key);
      if (!w) return sendJSON(res, 404, { error: 'That warning is not there any more.' });
      const u = facts.get(key.split('|')[0]);
      if (!u) return sendJSON(res, 404, { error: 'That university is not in Universities any more.' });
      let found;
      try { found = await courseSitemaps.findFor(u, w.course, w.link); } catch (e) { found = { link: '', error: e.message }; }
      return sendJSON(res, 200, { key, course: w.course, old: w.link || '', link: found.link || '', pages: found.pages || 0, error: found.link ? '' : (found.error ? `The sitemap could not be read (${found.error}).` : `No page for this course was found among the ${found.pages || 0} course pages of the university's sitemap.`) });
    }
    if (urlPath === '/api/course-watch/relink' && req.method === 'POST') {
      if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Only Admin changes a course page.' });
      let body;
      try { body = await readJSONBody(req, 4 * 1024); } catch (e) { return sendJSON(res, e.statusCode || 400, { error: e.message }); }
      const key = String((body && body.key) || ''); const link = String((body && body.link) || '').trim();
      if (body.confirmed !== true) return sendJSON(res, 400, { error: 'Confirm the new address first.' });
      const w = courseWatch.warnings().find((x) => x.key === key);
      if (!w) return sendJSON(res, 404, { error: 'That warning is not there any more.' });
      const uid = key.split('|')[0];
      const u = facts.get(uid);
      const { hostsOf, onHosts } = require('./university-websites');
      if (!u || !/^https?:\/\/[^\s<>"']+$/i.test(link) || (hostsOf(u).length && !onHosts(link, hostsOf(u)))) return sendJSON(res, 400, { error: "The address must be a page of the university's own website." });
      courseLinks.remember(uid, w.course, link);
      courseWatch.relink(key, link);
      try { activity.record(req, req.user, 'Edited universities', { app: 'Course pages', changes: [`${w.university}, ${w.course}: course page changed from ${w.link || 'none'} to ${link}`] }); } catch (e) { /* the link is kept */ }
      return sendJSON(res, 200, { ok: true, link });
    }
    // A partner's own page in Partners (answer 72, 10 Dec 2026): logo, Website, About, Campuses or offices, Current intakes and the
    // agreements, for Admin and the Manager only (partner-profile.js). Read only: nothing is written here.
    if (/^\/api\/partner-profile\/(b2b|direct)\/[a-f0-9]{12}$/.test(urlPath) && req.method === 'GET') {
      if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Partners is for Admin and the Manager.' });
      const [, kind, id] = urlPath.match(/^\/api\/partner-profile\/(b2b|direct)\/([a-f0-9]{12})$/);
      const card = (kind === 'b2b' ? b2b : direct).get(id);
      if (!card) return sendJSON(res, 404, { error: kind === 'b2b' ? 'No such partner.' : 'No such university.' });
      return sendJSON(res, 200, partnerProfile.profile(kind, card));
    }
    // What this account sees of the partner pages (the pages hide what is not theirs to change).
    if (urlPath === '/api/partner-access' && req.method === 'GET') return sendJSON(res, 200, partnerAccess(req.user));
    // Apply through (apply-through.js): the list for Admin and the Application Team; only Admin changes a partner.
    if (urlPath === '/api/apply-through' || urlPath.startsWith('/api/apply-through/')) {
      const level = partnerAccess(req.user).applyThrough;
      // A university's page asks where it is applied through for everyone who opens it; an account that may not see Apply through (a
      // branch, the Follow-up Team) is told "no entry", so the page simply has no Apply button and no failed request (fix round 1 of
      // the review of task D: a 403 in every branch's console). Nothing of the list is given. Answer 72 (10 Dec 2026): the list is Admin's
      // and the Manager's only; the Application Team keeps this one university's Apply now (partner-access.js applyNow).
      if (urlPath === '/api/apply-through/find' && req.method === 'GET' && !applyNow(req.user)) return sendJSON(res, 200, { entry: null });
      if (!level && !(urlPath === '/api/apply-through/find' && req.method === 'GET')) return sendJSON(res, 403, { error: 'Apply through is for Admin and the Manager.' });
      if (urlPath === '/api/apply-through/find' && req.method === 'GET') {
        const e = applyThrough.find(new URL(req.url, 'http://x').searchParams.get('name') || '');
        if (!e) return sendJSON(res, 200, { entry: null });
        // Where to apply (the owner, 20 Nov 2026: the Apply button opens the partner's portal, with its contact people): the B2B
        // partner's card, or the Partner University's for a direct route. Only Admin and the Application Team reach this, and both
        // may see portal logins (partner-access.js).
        const key = (x) => String(x || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, '');
        const card = (e.direct ? direct.all() : b2b.all()).find((c) => key(c.name) === key(e.partner) || (key(e.partner).includes('oxfordinternational') && key(c.name) === 'oieg'));
        const where = card ? {
          portal: card.applyPortal || '', email: card.applyEmail || '', cc: card.applyCc || '',
          contacts: (card.contacts || []).filter((c) => c && (c.name || c.email || c.phone)).slice(0, 6).map((c) => ({ name: c.name || '', email: c.email || '', phone: c.phone || '' })),
          ...(seesLogins(req.user) && (card.applyUser || card.applyPassword) ? { login: { user: card.applyUser || '', password: card.applyPassword || '' } } : {}),
        } : {};
        return sendJSON(res, 200, { entry: { name: e.name, partner: e.partner, direct: Boolean(e.direct), ...where } });
      }
      if (urlPath === '/api/apply-through' && req.method === 'GET') {
        const choices = applyThrough.choices();
        // Every B2B partner, for each place's dropdown (the owner, 21 Nov 2026: any place can move to any partner).
        const partners = b2bPartnerNames();
        return sendJSON(res, 200, { canChange: level === 'full', choices, choosable: choices.length, partners });
      }
      // Answer 87 C: the commission of every partner for an intake, side by side (Admin and the Manager: `level` is 'full' for them only).
      if (urlPath === '/api/apply-through/compare' && req.method === 'GET') {
        if (level !== 'full') return sendJSON(res, 403, { error: 'Apply through is for Admin and the Manager.' });
        const out = applyCompare.matrix(new URL(req.url, 'http://x').searchParams.get('intake') || '');
        if (out.error) return sendJSON(res, 400, { error: out.error });
        return sendJSON(res, 200, out);
      }
      const id = (urlPath.match(/^\/api\/apply-through\/([a-z0-9-]{1,160})$/) || [])[1];
      if (id && req.method === 'POST') {
        if (level !== 'full') return sendJSON(res, 403, { error: 'Only Admin changes the partner.' });
        let body;
        try { body = await readJSONBody(req, 4096); } catch (e) { return sendJSON(res, 400, { error: 'Could not read the request.' }); }
        const out = applyThrough.choose(id, body.partner, req.user.label, b2bPartnerNames());
        if (out.error) return sendJSON(res, 400, { error: out.error });
        if (out.from !== out.entry.partner) activity.record(req, req.user, 'Edited partners', { app: 'Apply through', changes: [`${out.entry.name}: apply through ${out.entry.partner} (was ${out.from})`] });
        return sendJSON(res, 200, out.entry);
      }
      return sendJSON(res, 404, { error: 'Not found' });
    }
    if (urlPath === '/api/dashboard' && req.method === 'GET') {
      if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'The dashboard is for Admin and the Manager.' });
      if (!current) return notLoaded(res);
      const intake = new URL(req.url, 'http://x').searchParams.get('intake') || '';
      return send(res, 200, servedDashboard(req.user, intake), JSON_HEADERS);
    }
    if (urlPath === '/api/activity' && req.method === 'GET') {
      if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Only Admin can see the activity.' });
      const q = new URL(req.url, 'http://x').searchParams;
      const num = (name, fallback) => (Number.isInteger(Number(q.get(name))) && q.get(name) !== null ? Number(q.get(name)) : fallback);
      return sendJSON(res, 200, { ...activity.query({
        account: q.get('account') || '', category: q.get('category') || '', from: q.get('from') || '', to: q.get('to') || '',
        q: (q.get('q') || '').slice(0, 100), limit: Math.min(Math.max(num('limit', 100), 1), 500), offset: Math.max(num('offset', 0), 0),
        hideIncentive: !isAdmin(req.user), // only Admin has Incentive (answer 65): the Manager never sees its lines
      }), canClear: isAdmin(req.user) }); // answer 73: the page shows Clear activity to Admin only
    }
    // Answer 73 (the owner, 10 Dec 2026): clearing Activity is Admin's only. The Manager reads Activity (without the Incentive lines,
    // answer 65) but never clears it: clearing would delete the Incentive lines the Manager does not even see.
    if (urlPath === '/api/activity/clear' && req.method === 'POST') {
      if (!isAdmin(req.user)) return sendJSON(res, 403, { error: 'Only Admin can clear the activity. You can read it, but not clear it.' });
      activity.clear();
      activity.record(req, req.user, 'Cleared activity', { changes: ['Deleted the saved activity; the record starts again from here'] });
      return sendJSON(res, 200, { ok: true });
    }
    // Admin's backups: a copy of all students or of Universities to keep, and what the server has copied by itself.
    const backupMatch = urlPath.match(/^\/api\/backup\/(students|fact-file)\.json$/);
    if (backupMatch && req.method === 'GET') {
      if (!hasAdminRights(req.user)) return sendJSON(res, 403, { error: 'Only Admin can make backups.' });
      const which = backupMatch[1];
      if (which === 'students' && !current) return notLoaded(res);
      const data = which === 'students' ? current : { universities: facts.all() };
      activity.record(req, req.user, 'Downloaded backup', { changes: [which === 'students' ? 'Downloaded a copy of all students' : 'Downloaded a copy of Universities'] });
      return send(res, 200, JSON.stringify(data, null, 1), {
        'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="StudentRecruit360-backup-${which}-${localDate()}.json"`,
      });
    }
    // Who can go where (eligibility.js): one student's level, grade, gap and English against every university in Universities that
    // has its rules in numbers, with the courses of that level (narrowed by the subject), the fee and the open
    // intake's deadline. For everyone who reads Universities, a student's own login too.
    // The English test filter of Universities (the owner, 5 Dec 2026): each university's IELTS, PTE and Duolingo requirement (overall
    // and lowest band), by study level, read by the same rules as the eligibility check below. { <id>: { <level>: { IELTS: [overall,
    // band or null], ... }, waiver: true|false } }. Only numbers; the page's own wording stays on the university's page.
    if (urlPath === '/api/facts/english' && req.method === 'GET') {
      const season = IntakeWindow.byCode(new URL(req.url, 'http://x').searchParams.get('intake'));
      const out = {};
      for (const u of facts.all()) {
        let rules = [];
        try {
          const data = pageDataOf(u, season);
          rules = u.profile && !u.profile.own
            ? rulesFromPage({ programs: data.levels.map((l) => ({ name: l.level, academic: [l.academic, l.extra].filter(Boolean).join('\n'), english: l.english })) })
            : (u.rules && u.rules.length ? u.rules : rulesFromPage(u));
        } catch (e) { rules = []; }
        const levels = {};
        rules.forEach((L) => {
          const t = {};
          ['IELTS', 'PTE', 'DUOLINGO'].forEach((k) => { if (L.tests && L.tests[k] !== undefined) t[k] = [L.tests[k], (L.bands || {})[k] !== undefined ? L.bands[k] : null]; });
          if (Object.keys(t).length || L.waiver) levels[L.level] = { ...t, ...(L.waiver ? { waiver: true } : {}) };
        });
        if (Object.keys(levels).length) out[u.id] = levels;
      }
      return sendJSON(res, 200, out, { 'Cache-Control': 'no-store' });
    }
    if (urlPath === '/api/eligibility' && req.method === 'POST') { // pageDataOf: each page worked out once per version and day
      let body;
      try { body = await readJSONBody(req, 8 * 1024); } catch (e) { return sendJSON(res, e.statusCode || 400, { error: e.message }); }
      const s = studentFrom(body || {});
      if (!s.level) return sendJSON(res, 400, { error: 'Choose the study level first.' });
      const words = s.subject.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['and', 'the', 'with', 'hons', 'bsc', 'msc'].includes(w));
      const results = []; const without = [];
      // The finder works on what the university page shows (the owner, 20 Nov 2026): the partner's courses of the intake worked on
      // and requirements, or the page's own; each course with its intake and campus, and the university's nearest open deadline.
      // Version 1.6: the intake chosen on Universities (?intake= of the page, sent as `intake`), else the automatic window.
      const season = IntakeWindow.byCode(body && body.intake);
      const glance = new Map(facts.list('', season).map((x) => [x.id, x]));
      const universities = facts.all();
      const links = courseLinks.all(universities);
      const topUp = s.level === 'Top-up (final year)';
      for (const u of universities) {
        const data = pageDataOf(u, season);
        const partner = u.profile && !u.profile.own;
        const rules = partner
          ? rulesFromPage({ programs: data.levels.map((l) => ({ name: l.level, academic: [l.academic, l.extra].filter(Boolean).join('\n'), english: l.english })) })
          : (u.rules && u.rules.length ? u.rules : rulesFromPage(u));
        if (!rules.length) { without.push(u.name); continue; }
        // A top-up student is checked against the undergraduate rules when no top-up rules are written.
        const r = checkLevel(rules, s) || (topUp ? checkLevel(rules, { ...s, level: 'Undergraduate' }) : null);
        if (!r) continue;
        const levelOfCourse = (c) => { const byName = eligLevel(c.name); return byName === 'Top-up (final year)' ? byName : (eligLevel(c.level) || byName); };
        // A pathway college's degree listed under "IFP or IY1" is open to a Foundation student and a Year One student alike (version 1.6, D1).
        const either = (c) => c.level === Levels.EITHER && (Levels.CARD_OF[Levels.EITHER] || []).includes(s.level);
        const all = data.courses.filter((c) => { const l = levelOfCourse(c); return l === s.level || either(c) || (topUp && l === 'Undergraduate' && /top\s*-?\s*up/i.test(c.name)); });
        const courses = words.length ? all.filter((c) => words.every((w) => c.name.toLowerCase().includes(w))) : all;
        if (words.length && !courses.length) continue; // nothing in that subject here
        const seen = new Set();
        // The most relevant first when a subject is typed: the whole subject in the name, then a name that starts with it, then the
        // shortest (the plainest course), so the three shown are the best matches (the owner, 20 Nov 2026).
        const phrase = s.subject.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const score = (c) => { const n = c.name.toLowerCase(); return (phrase && n.includes(phrase) ? 4 : 0) + (words.length && words.some((w) => new RegExp(`(^|[^a-z])${w}`).test(n.replace(/^(ba|bsc|ma|msc|mba|llb|llm|beng|meng|mres|pgdip|pgcert)\b[^a-z]*(\(hons\))?\s*/, ''))) ? 2 : 0); };
        if (words.length) courses.sort((x, y) => score(y) - score(x) || x.name.length - y.name.length);
        const list = courses.filter((c) => { const k = c.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
          .map((c) => ({ name: c.name, full: c.full || c.name, level: c.level, campus: c.campus || '', intake: String(c.start || data.intake).split(/,\s*/)[0], intakes: c.start || data.intake, fee: c.fee || '', scholarship: c.scholarship || '', deadline: c.deadline || '', link: links[`${u.id}|${c.name.toLowerCase()}`] || links[linkKey(u.id, bareCourse(c.name))] || '' }));
        const row = data.levels.find((l) => eligLevel(l.level) === s.level) || (topUp ? data.levels.find((l) => eligLevel(l.level) === 'Undergraduate') : null) || {};
        const g = glance.get(u.id) || {};
        const deposit = (/Deposit[^:]*:\s*(.+)/i.exec(row.extra || '') || [])[1] || '';
        results.push({ id: u.id, name: u.name, city: (u.profile && u.profile.city) || u.city || '', logo: g.logo || '', cover: g.cover || '', kind: g.kind || 'university',
          status: r.status, reasons: r.reasons, fee: row.tuition || '', scholarship: row.scholarship || '', deposit,
          intake: { name: data.intake, deadline: g.next ? g.next.when : '', days: g.next ? g.next.days : null },
          campuses: FP.campusesOf(u, data.courses), courses: list.slice(0, 40), more: Math.max(0, list.length - 40), total: list.length });
      }
      const order = { yes: 0, check: 1, no: 2 };
      const feeOf = (x) => { const m = /£\s?([\d,]+)/.exec(x.fee); return m ? Number(m[1].replace(/,/g, '')) : 1e9; };
      const daysOf = (x) => (x.intake && typeof x.intake.days === 'number' ? x.intake.days : 1e6);
      results.sort((a, b) => order[a.status] - order[b.status] || daysOf(a) - daysOf(b) || feeOf(a) - feeOf(b) || a.name.localeCompare(b.name));
      const counts = { yes: results.filter((x) => x.status === 'yes').length, check: results.filter((x) => x.status === 'check').length, no: results.filter((x) => x.status === 'no').length };
      return sendJSON(res, 200, pictureFree(req.user, { results, counts, without: without.length, readAt: '' }));
    }
    if (urlPath === '/api/media' && req.method === 'GET') return await media.serve(req, res);
    if (urlPath === '/api/facts' || urlPath === '/api/facts/intakes' || urlPath === '/api/facts/coverage' || urlPath === '/api/facts/duplicates' || urlPath === '/api/facts/merge' || urlPath === '/api/facts/add' || /^\/api\/facts\/[a-f0-9]{12}(\/deadlines|\/choices)?$/.test(urlPath)) return await handleFacts(req, res, urlPath);
    // The student cards and the pages around them (portal-api.js). While the students are not loaded these all answer 503 here,
    // instead of each failing in its own way; Restore, the partners and Universities below and above still work.
    const ownApi = urlPath === '/api/direct' || urlPath.startsWith('/api/direct/') || urlPath === '/api/restore' || urlPath.startsWith('/api/restore/')
      || ['/api/events', '/api/presence', '/api/data', '/api/revision'].includes(urlPath);
    if (!current && urlPath.startsWith('/api/') && !ownApi) return notLoaded(res);
    if (await agentSic.handle(req, res, urlPath)) return; // answer 81: earnings, payments, outcomes, applications (agent-sic.js)
    if (await bdApi.handle(req, res, urlPath)) return; // proposed answer 85: Business Development's tools (bd-api.js)
    if (await agentPortal.handle(req, res, urlPath)) return; // answer 76: agents, their registrations and Business Development (agent-portal.js)
    if (await commissionStructures.handle(req, res, urlPath)) return; // answer 72: commission structures (commission-structure.js)
    if (await mockTeam.handle(req, res, urlPath)) return;
    if (await portal.handle(req, res, urlPath)) return;
    if (urlPath === '/api/direct' || /^\/api\/direct\/[a-f0-9]{12}(\/delete|\/end|\/files(\/[a-f0-9]{12}(\/delete)?)?)?$/.test(urlPath)) return await handleDirect(req, res, urlPath);
    if (urlPath === '/api/restore' || urlPath.startsWith('/api/restore/')) return await handleRestore(req, res, urlPath);
    if (urlPath === '/api/events' && req.method === 'GET') return handleEvents(req, res);
    if (urlPath === '/api/presence') {
      if (req.method === 'POST') return await handlePresence(req, res);
      return sendJSON(res, 405, { error: 'Method not allowed' });
    }
    if (urlPath === '/api/data' || urlPath === '/api/revision') {
      if (req.method === 'GET') {
        if (!current) return notLoaded(res);
        if (urlPath === '/api/revision') return sendJSON(res, 200, { revision: current.revision });
        const since = Number(new URL(req.url, 'http://x').searchParams.get('since'));
        const patch = Number.isInteger(since) && since > 0 ? servedPatch(req.user, since) : null;
        if (patch) return send(res, 200, patch.json, JSON_HEADERS, await compressedOnce(patch, req));
        const full = servedWorkbook(req.user);
        return send(res, 200, full.json, JSON_HEADERS, await compressedOnce(full, req));
      }
      if (req.method === 'POST' && urlPath === '/api/data') return await handleSave(req, res);
      return sendJSON(res, 405, { error: 'Method not allowed' });
    }
    // An address under /api/ that nothing above answered is not a page: it gets JSON like every other API answer, not the static
    // server's plain-text "Not found".
    if (urlPath.startsWith('/api/')) return sendJSON(res, 404, { error: 'Not found' });
    if (SHARED_FILES[urlPath]) return serveShared(req, res);
    // The page files of the Admin-only pages are Admin-only too (their data was already refused; now their shells are as well).
    const pageAccess = partnerAccess(req.user);
    const sharedPage = { '/direct.html': pageAccess.direct, '/b2b.html': pageAccess.b2b, '/agents.html': pageAccess.agents }[urlPath];
    // Follow-up and Bookings by their file's own address: the same people who get their data (the owner, 27 Nov 2026).
    const followUp = hasAdminRights(req.user) || (who(req.user).departments.includes('followup') && !isReadOnly(req.user));
    if ((urlPath === '/followup.html' && !followUp) || (urlPath === '/bookings.html' && !bookingsAccess(req.user))) return send(res, 302, '', { Location: home });
    if (['/users.html', '/activity.html', '/direct.html', '/dashboard.html', '/b2b.html', '/agents.html', '/apply-through.html', '/partners.html', '/events.html'].includes(urlPath) && !hasAdminRights(req.user) && !sharedPage) return send(res, 302, '', { Location: home + (String(home).includes('?') ? '&' : '?') + 'notice=admin' });
    serveStatic(req, res);
  } catch (e) {
    console.error(e);
    if (res.headersSent) return;
    if (String(req.url || '').split('?')[0].startsWith('/api/')) sendJSON(res, 500, { error: 'The server could not finish this. Please try again in a moment.' });
    else send(res, 500, 'Server error');
  }
};
const server = http.createServer(require('./base-path').wrap(handle, process.env.NIEC_BASE_PATH));

// Version 1.5 (speed): a page is sent with the answers to its first questions in it (early-answers.js), so it does not wait for a second
// trip across the internet before it can draw. Anything that goes wrong there sends the page as it is, and the page asks as before.
async function servePage(req, res, file) {
  const search = String(req.url || '').split('?')[1] || '';
  req.url = file;
  const html = serveStatic.page(file);
  if (html && req.method === 'GET') {
    try {
      // The Mock Team's All Students shows its four numbers from the server (app.js, mockOwn).
      // A branch's page of one university shows the branch's own students there (university-page.js asks it only for a branch).
      const uni = new URLSearchParams(search);
      const more = (page) => (page === 'sheet' && ownTeamMock(req.user) ? ['/api/mock-numbers']
        : page === 'university' && uni.get('u') && !uni.get('backup') && ownTeamBranch(req.user) ? ['/api/branch-universities'] : []);
      // Speed round 4: a branch's Universities list asks for the branch's own students per university (universities-page.js) as soon as
      // its scripts run; the page names it at its top instead (early-answers.js). Every other account is refused it, so it is not named.
      const early = (page) => (page === 'universities' && ownTeamBranch(req.user) ? ['/api/branch-universities'] : []);
      const filled = await earlyAnswers.pageWithAnswers(handle, req, html, search, file, more, early);
      if (filled != null && !res.headersSent) return send(res, 200, filled, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    } catch (e) { console.error('[early answers]', e); }
  }
  return serveStatic(req, res);
}

// One bad request must never stop the app for everyone: a failure nobody caught is written to the log and the
// server keeps running (a request that failed this way is answered with a server error by the handler above).
process.on('unhandledRejection', (err) => console.error('[unhandled]', err));
process.on('uncaughtException', (err) => console.error('[uncaught]', err));

// A connection that sends its request very slowly is closed instead of being held for minutes.
server.headersTimeout = 15000;
// The whole request may take up to 5 minutes, so a 10 MB agreement file still goes through on a slow connection (the headers
// must still come within 15 seconds).
server.requestTimeout = 5 * 60 * 1000;
// The tests keep a connection open longer between requests (SR360_KEEP_ALIVE_MS, set by test/helpers/setup.js; flaky tests, 11 Dec
// 2026): a test process the machine left waiting for a few seconds could send its next request on a connection this server had just
// closed after Node's 5 idle seconds, and the request failed ("fetch failed", ECONNRESET). Unset on the live server: Node's own 5 s.
if (Number(process.env.SR360_KEEP_ALIVE_MS) > 0) server.keepAliveTimeout = Number(process.env.SR360_KEEP_ALIVE_MS);

// HOST=127.0.0.1 keeps a copy on the owner's own computer (scripts/start-local.js, scripts/local-live.js) closed to the office
// network. Unset on the live server, which answers on every address as before.
instanceLock.beat(); // the last one before this copy opens its doors
const door = require('./one-writer').openDoor(DATA_DIR, server);
server.listen(PORT, process.env.HOST || undefined, () => {
  READY_MS = Math.round(process.uptime() * 1000);
  console.log(`Student Recruit 360 running at http://localhost:${PORT} (ready in ${READY_MS} ms)`);
  // Version 1.1: a warm-up just after the start, so the first person to open Universities does not wait for the 5 MB of university
  // pages to be read and tidied (measured 266 ms against 6 ms warm on a fast computer; much more on a slow host).
  setTimeout(() => { try { facts.list(''); } catch (e) { /* the page reads them when asked */ } }, 1000).unref();
});

// The weekly check of the course pages (course-watch.js): a slice of the courses every six hours, so each is visited about once a week.
// The first one starts ten minutes after the server does. COURSE_WATCH=off switches it off.
portalRef = portal;
// The Navitas toolkit: looked at every half hour whether a reading is due (Monday and Thursday from 2 a.m.), the first look three
// minutes after the server starts (so a new installation fills in the Navitas colleges at once).
// Every Thursday from 2 a.m. office time, the universities' courses, requirements and dates of the intake worked on are read again from Real Dreams
// (Route2Uni) and Adventus with the logins on their B2B cards (partner-refresh.js). PARTNER_REFRESH=off switches it off.
// Study Info Centre (answer 99): connected by Admin on its partner page (sic-reader.js), then read once a week into Universities
// (sic-refresh.js), a page every 1.5 seconds. In the demo only, SIC_BASE_URL points it at a made-up portal (scripts/sic-fake.js), so
// nothing reaches the real one. SIC_READING=off switches the reading off.
const sicReader = createSicReader({ dir: DATA_DIR, b2b, pauseMs: 1500, ...(process.env.SR360_DEMO === '1' && process.env.SIC_BASE_URL ? { base: process.env.SIC_BASE_URL, pauseMs: 50 } : {}) });
const sicRefresh = createSicRefresh({ dir: DATA_DIR, facts, sic: sicReader, enabled: process.env.SIC_READING !== 'off',
  record: (changes) => activity.record({ headers: {}, socket: {} }, { id: 'system', label: 'Student Recruit 360 (automatic)' }, 'Edited universities', { app: 'Study Info Centre', changes }),
  onRun: (out) => { let before = 0; try { before = (JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'sic-refresh.json'), 'utf8')).runs || []).slice(1).find((r) => r.ok)?.courses || 0; } catch (e) { before = 0; } return readingsHealth.ran('sic', Readings.fromSicRefresh(out, before)); } });
if (process.env.SIC_READING !== 'off') {
  setTimeout(() => sicRefresh.tick(), 20 * 60 * 1000).unref();
  setInterval(() => sicRefresh.tick(), 30 * 60 * 1000).unref();
}
const partnerRefresh = createPartnerRefresh({ dir: DATA_DIR, facts, b2b, enabled: process.env.PARTNER_REFRESH !== 'off',
  record: (changes) => activity.record({ headers: {}, socket: {} }, { id: 'system', label: 'Student Recruit 360 (automatic)' }, 'Edited universities', { app: 'Thursday refresh', changes }),
  onRun: (out) => readingsHealth.ran('partners', Readings.fromPartnerRefresh(out)) });
// The readings' last runs kept before readings-health.json existed, read once, so an upgrade does not report every reading as overdue.
try {
  if (partnerRefresh.enabled()) { const l = partnerRefresh.lastRun(); readingsHealth.seed('partners', { lastRun: l ? l.at : '', lastGood: partnerRefresh.lastGood() }); }
  if (navitas.enabled()) { const n = navitas.summary(); readingsHealth.seed('navitas', { lastRun: n.lastRun ? n.lastRun.at : '', lastGood: n.lastGood }); }
  if (process.env.COURSE_WATCH !== 'off') {
    const sm = courseSitemaps.lastRun(); if (sm) readingsHealth.seed('sitemaps', { lastRun: sm.at, lastGood: sm.at });
    const cw = courseWatch.summary(); if (cw.lastRun) readingsHealth.seed('watch', { lastRun: cw.lastRun, lastGood: cw.lastRun });
  }
} catch (e) { console.error('[data readings] not read:', e.message); }
// Every half hour (and from requests, see dueJobs): a reading with no good run for more than a day after one was due tells Admin once.
setTimeout(() => readingsHealth.check().catch(() => {}), 2 * 60 * 1000).unref();
setInterval(() => readingsHealth.check().catch(() => {}), 30 * 60 * 1000).unref();
if (partnerRefresh.enabled()) {
  setTimeout(() => partnerRefresh.tick(), 5 * 60 * 1000).unref();
  setInterval(() => partnerRefresh.tick(), 30 * 60 * 1000).unref();
}
if (navitas.enabled()) {
  setTimeout(() => navitas.tick(), 3 * 60 * 1000).unref();
  setInterval(() => navitas.tick(), 30 * 60 * 1000).unref();
}
// The course links: whenever 4 days have passed since the last batch.
// Version 1.1: also 15 minutes after a start, so a host that restarts the server more often than every 6 hours still runs it.
if (process.env.COURSE_WATCH !== 'off') {
  const sitemapTick = () => {
    if (!courseSitemaps.due()) return;
    courseSitemaps.run().then((r) => readingsHealth.ran('sitemaps', Readings.fromSitemaps(r)), (e) => readingsHealth.ran('sitemaps', Readings.fromSitemaps({ error: e.message }))).catch(() => {});
  };
  setTimeout(sitemapTick, 15 * 60 * 1000).unref();
  setInterval(sitemapTick, 6 * 60 * 60 * 1000).unref();
}
if (process.env.COURSE_WATCH !== 'off') {
  const tick = () => courseWatch.run().then((r) => {
    if (r && r.checked) console.log(`Course pages checked: ${r.checked}`);
    if (r && !r.skipped) return readingsHealth.ran('watch', Readings.fromWatch(r));
    return null;
  }).catch((e) => { console.log(`Course page check stopped: ${e.message}`); return readingsHealth.ran('watch', Readings.fromWatch({ error: e.message })); }).catch(() => {});
  setTimeout(tick, 10 * 60 * 1000).unref();
  setInterval(tick, 6 * 60 * 60 * 1000).unref();
}

// A restart (pm2, cPanel) lets requests in progress finish, closes the live streams and then exits. Saves are written whole
// before they are answered, so nothing is half written. A forced exit follows after 5 seconds if something hangs on.
// The requests passed on by another copy (through the private door) are waited for too (7 Dec 2026): the web server's own close()
// does not count them, so a stop used to end the process in the middle of one and its save was lost (the other copy answered 502).
let stopping = false;
function shutDown() {
  if (stopping) return;
  stopping = true;
  stopBackgroundWork(); // no new brotli copy of a file: the stop does not wait for them
  instanceLock.stop(); // a copy waiting at the door no longer takes this one for one still starting
  saveRecentRevisions();
  const keptAt = current ? current.revision : null;
  streams.forEach(({ res }) => { try { res.end(); } catch (e) { /* already closed */ } });
  incentive.close(); // the open Incentive tabs' live streams too
  let open = 2;
  // A save answered after the revisions were kept: kept again, so a page a few saves behind still merges after the restart.
  const closed = () => { open -= 1; if (open) return; if (current && current.revision !== keptAt) saveRecentRevisions(); process.exit(0); };
  server.close(closed);
  door.finish(closed);
  // A browser keeps its connection open between requests. Node 19 and later close the idle ones in close(); on Node 18 they held the
  // stop until the forced exit. The streams just ended become idle a moment later, so this runs once more then.
  if (typeof server.closeIdleConnections === 'function') {
    server.closeIdleConnections();
    setTimeout(() => server.closeIdleConnections(), 100).unref();
  }
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', shutDown);
process.on('SIGINT', shutDown);

// The old-process trap (3 and 7 Dec 2026): cPanel's restart is a newer tmp/restart.txt in the app folder. The host then starts fresh
// copies, but they found this copy still holding the lock and only passed requests to it, so the old code kept serving. So this copy
// looks at that file with every lock beat, and when it was touched after this copy started, it stops cleanly (shutDown): the fresh
// copies then find no one at the door, stop, and the host's next copy takes the lock with the new code. RESTART_FILE overrides the path.
const COPY_STARTED_MS = Date.now();
const RESTART_FILES = process.env.RESTART_FILE ? [process.env.RESTART_FILE] : [path.join(ROOT, '..', 'tmp', 'restart.txt'), path.join(ROOT, 'tmp', 'restart.txt')];
let restartAsked = false;
// The time each restart file had when this copy started. Only a touch after that counts (7 Dec 2026): a file whose time lies in the
// future (a clock that was ahead, a copied file) would otherwise read as "touched after the start" by every fresh copy too, and each
// would stop at once, round and round. A file that is made after the start counts as touched.
const mtimeOf = (f) => { try { return fs.statSync(f).mtimeMs; } catch (e) { return null; } };
const RESTART_SEEN = new Map(RESTART_FILES.map((f) => [f, mtimeOf(f)]));
setInterval(() => {
  if (restartAsked) return;
  for (const f of RESTART_FILES) {
    const t = mtimeOf(f);
    if (t === null || t === RESTART_SEEN.get(f)) continue;
    if (t > COPY_STARTED_MS + 1000) {
      restartAsked = true;
      console.log(`[restart] ${f} was touched after this copy started, so this copy stops and a fresh one takes over.`);
      shutDown();
      return;
    }
  }
}, Number(process.env.RESTART_CHECK_MS) || 5000).unref();
