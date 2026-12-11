// Each page asks the server its first questions as soon as the page has arrived (shared/session.js, data-early), not after every
// script of the page has been read and run; and no question waits for another one it does not need (the badge, Today's tasks, the
// Dashboard's partners and chart, the Follow-up tasks). The page's own scripts still ask in their own words and are handed the
// answer already on its way, so every page reads the same answers as before.
// Checked here in Chromium against the real server, for Admin, the Application, Mock and Follow-up Teams and a branch, page by page:
// each first answer comes inside the page (version 1.5) or goes to the server once, asked by session.js; every one is used by the
// page (none is asked and thrown away); and the page has no script errors. Where Playwright or its browser is not installed the browser part skips itself.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* skipped below */ }
const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('every page that loads session.js names its first questions, and the menu does not wait for the account to ask for the badge', () => {
  const dir = path.join(__dirname, '..', 'student-details');
  fs.readdirSync(dir).filter((f) => f.endsWith('.html')).forEach((f) => {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    if (!html.includes('src="session.js"')) return;
    assert.match(html, /<script src="session\.js" data-early="[a-z-]+"><\/script>/, `${f} names its first questions`);
    // motion.js and phone-link.js are named by the page itself (with their fingerprint, kept by the browser), before header.js runs.
    const at = (s) => html.indexOf(s);
    assert.ok(at('motion.js') !== -1 && at('motion.js') < at('src="header.js"'), `${f}: motion.js before header.js`);
    assert.ok(at('src="phone-link.js" defer') !== -1 && at('phone-link.js') < at('src="header.js"'), `${f}: phone-link.js before header.js`);
  });
  const header = read('shared/header.js');
  assert.ok(header.includes("askUnread(); // asked at once"), 'the badge is asked for at once');
  assert.ok(!/askUnread\(\);\n\s*\}\)\n\s*\.catch/.test(header), 'not after the account has come back');
  const session = read('shared/session.js');
  assert.ok(session.includes('const EARLY_MS = 20000;'));
  // A large answer from inside the page waits for the page's frame to be drawn (else the page stays blank until the list is built), but
  // never in a tab opened behind, where no frame is drawn.
  assert.ok(session.includes("given.length >= BIG_ANSWER ? afterPaint().then(respond) : Promise.resolve(respond())"));
  assert.ok(session.includes("if (document.visibilityState === 'hidden') { setTimeout(resolve, 0); return; }"));
  assert.ok(session.includes("if (opts && ((opts.method && String(opts.method).toUpperCase() !== 'GET') || opts.body != null || opts.signal)) return null;"), 'only a plain GET is answered early');
});

test('in the browser: every first question is asked once, early, and used', { timeout: 600000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  const dir = tempDir('sr360-early-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(dir, 'incentive') };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(async () => { server.kill(); await browser.close(); });
  const base = `http://127.0.0.1:${port}`;
  let serverUp = false;
  for (let i = 0; i < 240 && !serverUp; i += 1) { try { serverUp = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!serverUp) await wait(250); }
  assert.ok(serverUp, 'the test server started');

  const VIEW = { width: 1440, height: 900 };
  const admin = await browser.newContext({ baseURL: base, viewport: VIEW });
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  assert.ok((await admin.request.post('/api/login/first-admin', { data: { setupCode: code, username: 'owner', name: 'Owner Test' } })).ok());
  assert.ok((await admin.request.post('/api/login/new-password', { data: { password: 'Strong-Pass-2026' } })).ok());
  const person = async (username, departments) => {
    const made = await admin.request.post('/api/users', { data: { username, name: username + ' Test', email: '', departments } });
    assert.ok(made.ok(), `${username} is made`);
    const first = await browser.newContext({ baseURL: base, viewport: VIEW });
    assert.ok((await first.request.post('/api/login', { data: { username, password: (await made.json()).temporaryPassword } })).ok());
    assert.ok((await first.request.post('/api/login/new-password', { data: { password: 'Team-Strong-2026' } })).ok());
    await first.close();
    return { username, password: 'Team-Strong-2026' };
  };
  const OWNER = { username: 'owner', password: 'Strong-Pass-2026' };
  const ASHA = await person('asha', ['application']);
  const MIRA = await person('mira', ['mock']);
  const FUJI = await person('fuji', ['followup']);
  const CHIT = await person('chit', ['chitwan']);

  // A few students, so every page has something to draw.
  const current = await (await admin.request.get('/api/data')).json();
  const sheet = current.sheets[0];
  sheet.rows = Array.from({ length: 30 }, (_, i) => {
    const row = { _id: 'early-' + i };
    sheet.columns.forEach((c) => { row[c] = ''; });
    return Object.assign(row, { 'FIRST NAME': 'Student' + i, 'LAST NAME': 'Test', 'EMAIL': `student${i}@example.com`, 'CONTACT NUMBER': '98' + String(10000000 + i), 'APPLICATION STATUS': 'Application Stage', 'STUDENT SOURCE': 'Visitor' });
  });
  assert.ok((await admin.request.post('/api/data', { data: { sheets: current.sheets, activeSheetId: current.activeSheetId, baseRevision: current.revision } })).ok());

  // The polls of an open page (presence, the live changes, the revision) are asked again and again by design.
  const POLLS = /^\/api\/(presence|events|revision)\b/;
  // inside: the answers that come inside the page (version 1.5, student-details/early-answers.js): never asked of the server while the
  // page opens. early: the questions session.js asks the moment the page arrives.
  const visit = async (who, url, inside, early) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: VIEW });
    assert.ok((await ctx.request.post('/api/login', { data: who })).ok());
    const label = `${who.username} ${url}`;
    const html = await (await ctx.request.get(url.split('#')[0])).text();
    const written = [...html.matchAll(/<script type="application\/json" data-early-url="([^"]*)">/g)].map((m) => m[1].replace(/&#38;/g, '&'));
    inside.forEach((u) => assert.ok(written.includes(u), `${label}: the answer to ${u} comes inside the page`));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    const asked = []; // { url, by }
    cdp.on('Network.requestWillBeSent', (e) => {
      const u = new URL(e.request.url);
      if (e.request.method !== 'GET' || !u.pathname.startsWith('/api/') || POLLS.test(u.pathname)) return;
      const frames = ((e.initiator && e.initiator.stack && e.initiator.stack.callFrames) || []).map((f) => f.url);
      // Who asked: the outermost script on the stack (every question passes through session.js's own fetch on its way).
      // Speed round 3: a question named at the top of the page (<link rel="preload" as="fetch">, early-answers.js withEarlyFetches) is asked
      // by the browser as the page arrives, sooner still: "preload".
      const byPage = e.initiator && e.initiator.type === 'parser';
      asked.push({ url: u.pathname + u.search, by: byPage ? 'preload' : (frames[frames.length - 1] || '').split('/').pop().split('?')[0] });
    });
    await page.goto(url, { waitUntil: 'networkidle' });
    await wait(400);
    const unused = await page.evaluate(() => window.NiecSession.unusedEarly());
    assert.deepStrictEqual(unused, [], `${label}: every answer asked early or given inside the page is used`);
    assert.strictEqual(await page.locator('script[data-early-url]').count(), 0, `${label}: the answers are taken out of the page once read`);
    const count = new Map();
    asked.forEach((a) => count.set(a.url, (count.get(a.url) || 0) + 1));
    const twice = [...count].filter(([, n]) => n > 1).map(([u]) => u);
    assert.deepStrictEqual(twice, [], `${label}: no question is asked twice while the page opens`);
    inside.forEach((u) => assert.ok(!asked.some((x) => x.url === u), `${label}: ${u} is not asked of the server`));
    early.forEach((u) => {
      const a = asked.find((x) => x.url === u);
      assert.ok(a, `${label}: ${u} is asked`);
      assert.ok(a.by === 'session.js' || a.by === 'preload', `${label}: ${u} is asked as the page arrives (${a.by})`);
    });
    assert.deepStrictEqual(errors, [], `${label}: no script errors`);
    await ctx.close();
  };
  const ALL = ['/api/me', '/api/demo', '/api/tasks/unread'];
  const sid = encodeURIComponent(sheet.id);
  await visit(OWNER, '/today', [...ALL, '/api/today', '/api/tasks'], []);
  await visit(OWNER, '/students', [...ALL, '/api/partner-choices'], ['/api/data', '/api/event-tags']);
  await visit(OWNER, '/dashboard', [...ALL, '/api/dashboard?intake=', '/api/insights?intake=', `/api/applicants?intake=${sid}`, `/api/trends?intake=${sid}`], []);
  // Opened on an intake named after "#": its figures are asked as the page arrives; its partners and chart came inside the page when
  // that intake is the one the Dashboard opens on anyway (the only intake here).
  await visit(OWNER, '/dashboard#' + sheet.id, [...ALL, `/api/applicants?intake=${sid}`, `/api/trends?intake=${sid}`], [`/api/dashboard?intake=${sid}`, `/api/insights?intake=${sid}`]);
  await visit(OWNER, '/student?id=early-3', [...ALL, '/api/cards/early-3', '/api/card-lists'], []);
  // Version 1.6: with no intake chosen the page first asks which one, so no list comes inside it; with the intake in the address, the
  // list of that intake does.
  await visit(OWNER, '/universities', [...ALL, '/api/course-watch'], []);
  const season = require('../student-details/intake-window').suggested();
  await visit(OWNER, '/universities?intake=' + season, [...ALL, '/api/facts?intake=' + season, '/api/course-watch'], []);
  await visit(OWNER, '/users', [...ALL, '/api/users', '/api/sessions'], []);
  await visit(OWNER, '/activity', [...ALL, '/api/activity?limit=100&offset=0'], []);
  await visit(OWNER, '/events', [...ALL, '/api/activities'], []);
  await visit(OWNER, '/b2b-partners', [...ALL, '/api/partner-access', '/api/b2b'], []);
  await visit(OWNER, '/agents', [...ALL, '/api/partner-access', '/api/agents'], []);
  await visit(OWNER, '/partner-universities', [...ALL, '/api/partner-access', '/api/direct', '/api/direct-stats'], []);
  await visit(OWNER, '/apply-through', [...ALL, '/api/partner-access', '/api/apply-through'], []);
  await visit(OWNER, '/my-email', [...ALL, '/api/my-mail', '/api/templates'], []);
  await visit(OWNER, '/interview-guidelines', [...ALL, '/api/guidelines'], []);
  await visit(ASHA, '/today', [...ALL, '/api/today', '/api/tasks'], []);
  await visit(ASHA, '/students', [...ALL, '/api/partner-choices'], ['/api/data', '/api/event-tags']);
  await visit(ASHA, '/student?id=early-5', [...ALL, '/api/cards/early-5', '/api/card-lists'], []);
  await visit(MIRA, '/bookings', [...ALL, '/api/bookings'], []);
  await visit(MIRA, '/today', [...ALL, '/api/today', '/api/tasks'], []);
  await visit(MIRA, '/students', [...ALL, '/api/partner-choices', '/api/mock-numbers'], ['/api/data', '/api/event-tags']);
  await visit(FUJI, '/students', [...ALL, '/api/followup', '/api/tasks'], []);
  await visit(CHIT, '/my-dashboard', [...ALL, '/api/my-dashboard'], []);
  await visit(CHIT, '/students', [...ALL, '/api/partner-choices'], ['/api/data', '/api/event-tags']);
});
