// Who sees what of Partner Universities, B2B Partners, Agents and Message templates (student-details/partner-access.js), and a
// branch giving the Application and Mock Teams tasks about its own students. All names and details here are made up.
const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');

const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('partners: the Manager sees the commission, the teams do not, branches and the Follow-up Team not at all; branches give tasks', { timeout: 120000 }, async (t) => {
  const dir = tempDir('niec-access-');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  // Up to 60 seconds for the server to start (15 was sometimes not enough with the whole suite running at once).
  let serverUp = false;
  for (let i = 0; i < 240 && !serverUp; i += 1) { try { serverUp = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!serverUp) await wait(250); }
  assert.ok(serverUp, 'the test server started');
  const person = () => { let cookie = ''; return async (method, url, body) => {
    const res = await fetch(base + url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, redirect: 'manual' });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const tx = await res.text(); let json = null; try { json = JSON.parse(tx); } catch (e) { /* not JSON */ }
    return { status: res.status, json, location: res.headers.get('location') };
  }; };
  const admin = person();
  const code = fs.readFileSync(path.join(dir, 'first-admin-code.txt'), 'utf8').trim();
  await admin('POST', '/api/login/first-admin', { setupCode: code, username: 'owner', name: 'Owner' });
  await admin('POST', '/api/login/new-password', { password: 'Strong-Pass-2026' });
  const login = async (username, departments, manager = false) => {
    const made = (await admin('POST', '/api/users', { username, name: username, email: '', departments, ...(manager ? { manager: true } : {}) })).json;
    const p = person(); await p('POST', '/api/login', { username, password: made.temporaryPassword }); await p('POST', '/api/login/new-password', { password: 'Team-Strong-2026' }); return p;
  };
  const asha = await login('asha', ['application']);
  const bikram = await login('bikram', ['mock']);
  const chitwan = await login('chitwan', ['chitwan']);
  const sunita = await login('sunita', ['followup']);
  const chief = await login('chief', [], true);
  const mina = await login('mina', ['application', 'followup']); // in two teams, neither chosen as her own (no Partners since answer 72)

  // A partner university and a B2B partner with a commission, a login and notes (made up).
  const uni = (await admin('POST', '/api/direct', { name: 'Example University' })).json;
  assert.strictEqual((await admin('POST', `/api/direct/${uni.id}`, { name: 'Example University', apply: 'https://apply.example.org', applyUser: 'nieclogin', applyPassword: 'secret-pass', slabs: [{ level: 'PG', students: '1 to 5', commission: '15%' }], paymentTerms: 'Paid in March', notes: 'Bonus 2%', contacts: [{ name: 'Ann Example', email: 'ann@example.org' }] })).status, 200);
  const partner = (await admin('POST', '/api/b2b', { name: 'Example Partner' })).json;
  assert.strictEqual((await admin('POST', `/api/b2b/${partner.id}`, { name: 'Example Partner', apply: 'https://portal.example.org', applyUser: 'u1', applyPassword: 'p1', commissions: [{ intake: 'Jan Intake 2027', link: 'https://example.org/commission' }], notes: 'Rate 10%' })).status, 200);

  const SECRET = /15%|Paid in March|Bonus 2%|secret-pass|nieclogin|Rate 10%|example\.org\/commission|"p1"|"u1"/;
  const NO_LOGIN_SECRET = /15%|Paid in March|Bonus 2%|Rate 10%|example\.org\/commission/; // what even the Application Team never gets
  // Changed by answer 71 (10 Dec 2026): the Mock Team does not see the University Partner, so it reads none of the partner lists any
  // more (it read Partner Universities, B2B Partners and Agents without the commission since 22 Nov 2026).
  for (const url of ['/api/direct', `/api/direct/${uni.id}`, '/api/direct-stats', '/api/b2b', `/api/b2b/${partner.id}`, '/api/agents', '/api/apply-through']) {
    assert.strictEqual((await bikram('GET', url)).status, 403, `the Mock Team does not read ${url}`);
  }
  assert.deepStrictEqual((await bikram('GET', '/api/apply-through/find?name=Example%20University')).json, { entry: null }, 'no Apply now for the Mock Team');
  // Changed by answer 72 (10 Dec 2026): Partners is for Admin and the Manager only, so the Application Team reads no partner list either
  // (it read Partner Universities and B2B Partners with the portal login, without the commission, since 14 Nov 2026). It keeps the
  // card's partner box and Apply now on a university's page (test/answer-72.test.js).
  for (const url of ['/api/direct', `/api/direct/${uni.id}`, '/api/direct-stats', '/api/b2b', `/api/b2b/${partner.id}`, '/api/agents', '/api/apply-through']) {
    assert.strictEqual((await asha('GET', url)).status, 403, `answer 72: the Application Team does not read ${url}`);
  }
  assert.strictEqual((await asha('POST', `/api/direct/${uni.id}`, { name: 'Changed' })).status, 403, 'asha cannot change it');
  assert.strictEqual((await asha('GET', '/partner-universities')).status, 302);
  assert.strictEqual((await asha('GET', '/message-templates')).status, 302, 'Message templates is gone: it leads to Follow-up');
  assert.ok((await asha('GET', '/api/apply-through/find?name=Example%20University')).status === 200, 'Apply now on a university\'s page is still answered');
  // A university, a Partner University or its short form (OIG, OIEG) is never listed on B2B Partners, not even as hidden (the owner, 20 Nov 2026).
  await admin('POST', '/api/direct', { name: 'Oxford International Education Group' });
  for (const n of ['OIG', 'OIEG', 'Leeds Beckett University', 'Made Up Partner']) await admin('POST', '/api/b2b/not-partner', { name: n });
  assert.deepStrictEqual((await admin('GET', '/api/b2b')).json.notPartners, ['Made Up Partner'], 'only a real partner name can be hidden');
  // The Application Team set B2B partners up (15 Nov 2026) and marked names Not a partner; since answer 72 (10 Dec 2026) Partners is
  // Admin's and the Manager's only, so a person in the Application Team (mina, in two teams) neither reads nor changes B2B Partners.
  for (const url of ['/api/b2b', `/api/b2b/${partner.id}`, '/api/agents']) assert.strictEqual((await mina('GET', url)).status, 403, `answer 72: mina ${url}`);
  assert.strictEqual((await mina('POST', '/api/b2b', { name: 'Set Up By Team' })).status, 403, 'the Application Team does not add partners');
  const before = (await admin('GET', `/api/b2b/${partner.id}`)).json;
  assert.strictEqual((await mina('POST', `/api/b2b/${partner.id}`, { name: 'Renamed by the team', apply: 'https://portal.example.org/new', applyUser: 'team-user', applyPassword: 'team-pass' })).status, 403, 'answer 72: no set-up by the team');
  const after = (await admin('GET', `/api/b2b/${partner.id}`)).json;
  assert.deepStrictEqual([after.name, after.applyPortal, after.applyUser, after.applyPassword], [before.name, before.applyPortal, before.applyUser, before.applyPassword], 'nothing changed');
  assert.strictEqual((await mina('POST', `/api/b2b/${partner.id}/delete`, {})).status, 403, 'only Admin removes a partner');
  assert.strictEqual((await bikram('POST', '/api/b2b/not-partner', { name: 'Someone' })).status, 403);
  assert.strictEqual((await mina('POST', '/api/b2b/not-partner', { name: 'Someone' })).status, 403, 'answer 72: Not a partner is Admin\'s');
  // Set up all is gone (the owner, 20 Nov 2026: nothing is added by hand on the partner pages): the names on the sheet stay as they are.
  const sheetBefore = (await admin('GET', '/api/b2b')).json.onSheet;
  assert.notStrictEqual((await admin('POST', '/api/b2b/setup-all', {})).status, 200, 'there is no Set up all any more');
  assert.deepStrictEqual((await admin('GET', '/api/b2b')).json.onSheet, sheetBefore, 'nothing on the sheet was set up');
  // The Application Team's own people have no Partners pages (21 Nov 2026), so no request of theirs changes B2B Partners (the owner,
  // 27 Nov 2026). Since answer 72 they do not read it either; Apply now on a university still shows the partner and its portal.
  const kept = JSON.stringify((await admin('GET', '/api/b2b')).json);
  assert.strictEqual((await asha('POST', `/api/b2b/${partner.id}`, { name: 'Example Partner', apply: 'https://evil.example.org', applyUser: 'x', applyPassword: 'y' })).status, 403);
  assert.strictEqual((await asha('POST', '/api/b2b/not-partner', { name: 'Someone Else' })).status, 403, 'no marking Not a partner');
  assert.strictEqual(JSON.stringify((await admin('GET', '/api/b2b')).json), kept, 'nothing on B2B Partners changed');
  assert.strictEqual((await asha('GET', `/api/b2b/${partner.id}`)).status, 403, 'answer 72: not readable either');
  assert.notStrictEqual((await admin('POST', '/api/agents/setup-all', {})).status, 200, 'nor for Agents');
  assert.strictEqual((await chitwan('GET', '/api/b2b')).status, 403, 'a branch has no B2B Partners');
  assert.strictEqual((await chitwan('GET', '/api/agents')).status, 403, 'a branch has no Agents');
  assert.strictEqual((await chitwan('GET', '/b2b-partners')).status, 302);
  // A branch has no Partners at all, and neither Add many students nor Follow-up (the owner, 26 Nov 2026).
  assert.strictEqual((await chitwan('GET', '/api/direct')).status, 403, 'a branch has no Partner Universities');
  assert.strictEqual((await chitwan('GET', `/api/direct/${uni.id}`)).status, 403);
  for (const page of ['/partner-universities', '/bulk-add']) assert.strictEqual((await chitwan('GET', page)).location, '/today', `a branch is sent from ${page} to Today`);
  // Their own email, signature and WhatsApp number are open to them ("Add email" in the account menu, the same for every team, the owner, 3 Dec 2026).
  assert.strictEqual((await chitwan('GET', '/my-email')).status, 200, 'a branch opens its own email setup');
  assert.strictEqual((await chitwan('GET', '/bulk')).location, '/my-email', 'the old address leads to it');
  assert.strictEqual((await chitwan('GET', '/api/bulk/students')).status, 410, 'no messages to many students: the page was removed');
  assert.strictEqual((await chitwan('POST', '/api/students/bulk', { rows: [] })).status, 403, 'no adding many students');
  assert.strictEqual((await sunita('GET', '/api/direct')).status, 403, 'the Follow-up Team has no Partner Universities');
  assert.strictEqual((await sunita('GET', '/partner-universities')).status, 302);
  // Partners: one menu entry; it opens the first of the three lists the account may see (the owner, 17 Nov 2026).
  assert.strictEqual((await chitwan('GET', '/partners')).location, '/today', 'a branch has no Partners (the owner, 26 Nov 2026)');
  assert.strictEqual((await asha('GET', '/partners')).location, '/today', 'the Application Team has no Partners (the owner, 21 Nov 2026)');
  assert.strictEqual((await bikram('GET', '/partners')).location, '/today', 'the Mock Team has no Partners (the owner, 22 Nov 2026)');
  assert.ok(!String((await sunita('GET', '/partners')).location).startsWith('/partner'), 'the Follow-up Team is sent home');
  assert.strictEqual((await sunita('GET', '/message-templates')).status, 302);
  const mgr = (await chief('GET', `/api/direct/${uni.id}`)).json;
  // Version 1.6 (the owner, 4 Dec 2026, answer 35): the Manager has Admin's rights everywhere, the partner's login included.
  assert.deepStrictEqual([mgr.slabs[0].commission, mgr.paymentTerms, mgr.applyPassword], ['15%', 'Paid in March', 'secret-pass'], 'the Manager sees what Admin sees');
  assert.strictEqual((await chief('GET', `/api/b2b/${partner.id}`)).json.commissions[0].intake, 'Jan Intake 2027');
  assert.strictEqual((await admin('GET', `/api/direct/${uni.id}`)).json.applyPassword, 'secret-pass', 'Admin sees everything');

  // A partner address that is not one partner's id is "not found" (it used to answer with the whole list, and the page broke).
  assert.strictEqual((await admin('GET', '/api/agents/not-an-id')).status, 404);
  assert.strictEqual((await admin('GET', '/api/b2b/ag0000000000')).status, 404);
  // The visa target can be due before teaching starts (that is normal), so saving it is not refused.
  const sheetId = (await admin('GET', '/api/data')).json.sheets[0].id;
  assert.strictEqual((await admin('POST', `/api/planning/targets/${sheetId}`, { visas: 40, byDate: '2027-01-10', startDate: '2027-01-20' })).status, 200);

  // A branch gives its own student a task for the Application or the Mock Team, or for Admin (no other team), and removes only its own tasks.
  const id = (await admin('POST', '/api/students/new', { stage: 'Application Stage', fields: { 'FIRST NAME': 'Mina', 'LAST NAME': 'Example', 'CONTACT NUMBER': '9800000002', 'STUDENT SOURCE': 'Chitwan Branch' } })).json.id;
  const card = (await chitwan('GET', `/api/cards/${id}`)).json;
  assert.deepStrictEqual(card.assignTeams.map((x) => x.id), ['application', 'mock', 'head']);
  assert.strictEqual((await chitwan('POST', `/api/cards/${id}/tasks`, { team: 'followup', text: 'x' })).status, 400);
  const given = await chitwan('POST', `/api/cards/${id}/tasks`, { team: 'application', text: 'Submit To Example University' });
  assert.strictEqual(given.status, 200);
  const taskId = given.json.card.tasks[0].id;
  assert.ok((await asha('GET', '/api/tasks')).json.tasks.some((x) => x.text === 'Submit To Example University'), 'the Application Team sees it on Today');
  assert.ok((await chitwan('GET', '/api/tasks')).json.tasks.some((x) => x.given && x.text === 'Submit To Example University'), 'the branch sees the task it gave');
  assert.strictEqual((await chitwan('POST', `/api/cards/${id}/tasks/${taskId}`, { done: true, finish: { note: 'Done and checked.', next: 'none' } })).status, 403, 'the team ticks it, not the branch');
  assert.strictEqual((await asha('POST', `/api/cards/${id}/tasks/${taskId}`, { done: true, finish: { note: 'Done and checked.', next: 'none' } })).status, 200); // a tracking task closed with words only needs a next day
  assert.strictEqual((await asha('POST', `/api/cards/${id}/tasks/${taskId}/delete`, {})).status, 403);
  assert.strictEqual((await chitwan('POST', `/api/cards/${id}/tasks/${taskId}/delete`, {})).status, 200, 'the branch removes the task it gave');

  // A branch reads the Interview guidelines and uploads one for a University, but removes none (the owner, 28 Nov 2026).
  assert.strictEqual((await chitwan('GET', '/interview-guidelines')).status, 200);
  const guides = await chitwan('GET', '/api/guidelines');
  assert.deepStrictEqual([guides.status, guides.json.canUpload, guides.json.canRemove], [200, true, false]);
  assert.strictEqual((await chitwan('POST', '/api/guidelines?university=Example', {})).status, 400, 'a branch may upload, so a University from the list is asked for');
  assert.strictEqual((await chitwan('POST', '/api/guidelines/000000000000/delete', {})).status, 403, 'but removes nothing');
  const read = await sunita('GET', '/api/guidelines');
  assert.deepStrictEqual([read.status, read.json.canUpload], [200, false], 'the Follow-up Team reads them too');
  // Its Today is two task lists only (assigned to it, assigned by it): no counts of the day, as Admin's.
  const mine = (await chitwan('GET', '/api/today')).json;
  assert.deepStrictEqual([mine.lead, mine.branchTeam, mine.done, mine.branchDay], [true, true, undefined, undefined]);
  assert.strictEqual((await asha('GET', '/api/today')).json.lead, undefined, 'a team keeps its own Today');
  // Its own students on the Universities pages are told to a branch only.
  const here = await chitwan('GET', '/api/branch-universities');
  assert.deepStrictEqual([here.status, typeof here.json.universities], [200, 'object']);
  assert.strictEqual((await asha('GET', '/api/branch-universities')).status, 403);
});

// The Mock Team never sees a portal login (the owner, 15 Nov 2026: a Mock Team person also given the Application Team's students saw
// every password). The page is told only that a login exists, so it can say "you do not have access".
test('portal logins: a Mock Team person never sees them, even with the Application Team ticked too, unless that is their own team', () => {
  const { seesLogins, partnerAccess, shapeDirect, shapePartner } = require('../student-details/partner-access');
  const person = (departments, taskTeam = '') => ({ role: 'staff', departments, taskTeam });
  assert.strictEqual(seesLogins(person(['application'])), true, 'the Application Team');
  assert.strictEqual(seesLogins(person(['mock'])), false, 'the Mock Team');
  assert.strictEqual(seesLogins(person(['application', 'mock'])), false, 'in both, no own team chosen');
  assert.strictEqual(seesLogins(person(['application', 'mock'], 'mock')), false, 'in both, the Mock Team their own');
  assert.strictEqual(seesLogins(person(['application', 'mock'], 'application')), true, 'in both, the Application Team their own');
  assert.strictEqual(partnerAccess(person(['application', 'mock'], 'mock')).b2b, null, 'and does not set B2B partners up (no B2B Partners at all since answer 72)');
  const uni = { name: 'Example University', applyPortal: 'https://apply.example.org', applyUser: 'u1', applyPassword: 'p1', slabs: ['UG 15%'], paymentTerms: 'March' };
  const seen = shapeDirect(uni, 'team', false);
  assert.deepStrictEqual([seen.applyUser, seen.applyPassword, seen.slabs, seen.paymentTerms, seen.loginHidden, seen.applyPortal], [undefined, undefined, undefined, undefined, true, 'https://apply.example.org']);
  const partner = shapePartner({ name: 'Example Partner', applyPortal: 'https://p.example.org', applyPassword: 'p2', commissions: [{ intake: 'x' }] }, 'team', false);
  assert.deepStrictEqual([partner.applyPassword, partner.commissions, partner.loginHidden], [undefined, undefined, true]);
  assert.strictEqual(shapeDirect({ name: 'No login', applyPortal: 'https://x.example.org' }, 'team', false).loginHidden, undefined, 'nothing to hide, nothing said');
});
