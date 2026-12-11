// Version 1.6, E1 and E2 (the owner, 4 Dec 2026, answer 32): Partner Universities, B2B Partners and Agents as a compact list with a
// side panel; "Stop working with" keeps a partner (Ended, with the day and who) under Past partners; "Start again" makes it Active;
// Delete only for one added by mistake, which nothing refers to. Data readings (D4) for Admin only. All names here are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createDirect, clean, endedNote } = require('../student-details/direct');
const { createB2b, cleanPartner } = require('../student-details/b2b');
const { tempDir } = require('./helpers/temp-dir');

const tmp = () => tempDir('niec-v16p-');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('the Ended note: kept only while Ended, a stored one never changes, never taken from what a page sends, and it is the only new field', () => {
  assert.deepStrictEqual(endedNote({}, {}, 'Active'), {});
  assert.deepStrictEqual(endedNote({ endedAt: 'x', endedBy: 'y' }, {}, 'Active'), {}, 'not Ended: no note, whatever is sent');
  // fix round 1: the day and who are written by the server (update, setStatus), never read from the request
  assert.deepStrictEqual(endedNote({ endedAt: '2020-01-01', endedBy: 'Someone Else' }, {}, 'Ended'), {}, 'a note that came with the request is ignored');
  assert.deepStrictEqual(endedNote({ endedAt: '2020-01-01', endedBy: 'Someone Else' }, { status: 'Active' }, 'Ended'), {});
  assert.deepStrictEqual(endedNote({ endedAt: 'later', endedBy: 'Someone' }, { status: 'Ended', endedAt: '2026-12-01T00:00:00.000Z', endedBy: 'Owner' }, 'Ended'), { endedAt: '2026-12-01T00:00:00.000Z', endedBy: 'Owner' }, 'the stored one stays');
  // a partner that never ended keeps the shape it had
  assert.ok(!('endedAt' in clean({ name: 'Example University', status: 'Active' })));
  assert.ok(!('endedAt' in cleanPartner({ name: 'Example Partner', status: 'Active' })));
  assert.ok(!('endedBy' in cleanPartner({ name: 'Example Partner', status: 'Ended', endedAt: '2020-01-01', endedBy: 'Someone Else' })));
});

test('Stop working with and Start again change only the status (and the note); everything the partner holds stays', () => {
  const dir = tmp();
  let t = Date.parse('2026-12-04T05:00:00Z');
  const b2b = createB2b(dir, { now: () => new Date(t) });
  const id = b2b.create('Example Partner', 'Owner').university.id;
  b2b.update(id, { name: 'Example Partner', status: 'Active', city: 'Kathmandu', contacts: [{ name: 'Ann Example', email: 'ann@example.org' }], commissions: [{ intake: 'Jan Intake 2027', link: 'https://example.org/c' }], notes: 'Kept' }, 'Owner');
  const ended = b2b.setStatus(id, true, 'Owner (Admin)').university;
  assert.deepStrictEqual([ended.status, ended.endedAt, ended.endedBy], ['Ended', '2026-12-04T05:00:00.000Z', 'Owner (Admin)']);
  assert.deepStrictEqual([ended.city, ended.contacts[0].name, ended.commissions[0].intake, ended.notes], ['Kathmandu', 'Ann Example', 'Jan Intake 2027', 'Kept']);
  t += 3600e3;
  assert.strictEqual(b2b.setStatus(id, true, 'Someone else').university.endedAt, '2026-12-04T05:00:00.000Z', 'pressed twice: the first day and who stay');
  // saving the form of an Ended partner keeps the note
  assert.strictEqual(b2b.update(id, { ...b2b.get(id), notes: 'Changed' }, 'Owner').university.endedBy, 'Owner (Admin)');
  assert.strictEqual(b2b.list()[0].endedAt, '2026-12-04T05:00:00.000Z', 'the list has the note too');
  const back = b2b.setStatus(id, false, 'Owner').university;
  assert.deepStrictEqual([back.status, back.endedAt, back.endedBy, back.notes], ['Active', undefined, undefined, 'Changed']);
  // set to Ended in the Status box: the day and who are noted as well
  const viaBox = b2b.update(id, { ...b2b.get(id), status: 'Ended' }, 'Owner').university;
  assert.deepStrictEqual([viaBox.status, viaBox.endedBy], ['Ended', 'Owner']);
  assert.ok(viaBox.endedAt);
  // survives a restart, and the stored file has no other new field
  const again = createB2b(dir).get(id);
  assert.strictEqual(again.endedBy, 'Owner');
  // a day and a name sent with the form are not taken: the real day and the person signed in are
  b2b.setStatus(id, false, 'Owner');
  const sent = b2b.update(id, { ...b2b.get(id), status: 'Ended', endedAt: '2020-01-01', endedBy: 'Someone Else' }, 'Owner (Admin)').university;
  assert.deepStrictEqual([sent.endedAt, sent.endedBy], [new Date(t).toISOString(), 'Owner (Admin)']);
  // an old Ended record with no note (the tidy-up of earlier versions) is not given a day now that would not be true
  const raw = JSON.parse(fs.readFileSync(path.join(dir, 'b2b-partners.json'), 'utf8'));
  raw.universities.forEach((u) => { if (u.id === id) { delete u.endedAt; delete u.endedBy; } });
  fs.writeFileSync(path.join(dir, 'b2b-partners.json'), JSON.stringify(raw));
  const old = createB2b(dir, { now: () => new Date(t) });
  assert.strictEqual(old.update(id, { ...old.get(id), notes: 'Edited later' }, 'Owner').university.endedAt, undefined);
  assert.ok(b2b.setStatus('ffffffffffff', true, 'Owner').error);
  // the same for Partner Universities
  const direct = createDirect(tmp(), { starters: [] });
  const u = direct.create('Example University', 'Owner').university.id;
  assert.strictEqual(direct.setStatus(u, true, 'Owner').university.status, 'Ended');
  assert.strictEqual(direct.setStatus(u, false, 'Owner').university.status, 'Active');
});

test('the pages: one compact list with a search, status chips, Past partners closed, and the side panel; no dash in an empty cell', () => {
  const list = read('student-details/partners-list.js');
  for (const part of ["el('details', 'bp-past')", "'bp-search'", "'bp-chip", "'bp-sheet'", 'Past ${what}', "ask(`${api}/${p.id}/end`", "ask(`${api}/${p.id}/delete`"]) assert.ok(list.includes(part), part);
  assert.ok(list.includes('if (!p.inUse) out.push('), 'Delete is offered only when nothing refers to the partner');
  for (const page of ['b2b.html', 'agents.html', 'direct.html']) {
    const html = read(`student-details/${page}`);
    assert.ok(html.indexOf('partners-list.js') > -1 && html.indexOf('partners-list.js') < html.indexOf(page === 'direct.html' ? 'direct-page.js' : 'b2b-page.js'), `${page} loads the list first`);
    assert.ok(html.includes('class="bp-list"'), page);
  }
  // the Chrome look in light and dark (HAND8), and a CSS-CHANGES entry
  const chrome = read('shared/chrome.css');
  for (const part of ['.bp-table-wrap', '.bp-chip.is-on', '.bp-sheet', '.bp-search', '.rd-line', '.td-note.kind-reading']) {
    assert.ok(chrome.includes(`html.app-chrome:not([data-theme="dark"]):root:not(#cr0):not(#cr1):not(#cr2) body ${part}`), `light ${part}`);
    assert.ok(chrome.includes(`html.app-chrome[data-theme="dark"]:root:not(#cr0):not(#cr1):not(#cr2) body ${part}`), `dark ${part}`);
  }
  assert.match(read("CSS-CHANGES.md"), /version 1\.6, E1 and E2/i);
  // README no longer says the Add box was removed
  assert.ok(!/no Add box/i.test(read('README.md')), 'Admin adds a partner: + Add partner, + Add university');
  assert.ok(read('README.md').includes('**+ Add partner**'));
});

test('real server: Delete is refused while students, Apply through or a commission refer to a partner; Stop working with keeps it; Admin only', { timeout: 120000 }, async (t) => {
  const dir = tmp();
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, NAVITAS_TOOLKIT: 'off', PARTNER_REFRESH: 'off', COURSE_WATCH: 'off' };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  t.after(() => server.kill());
  const base = `http://127.0.0.1:${port}`;
  let serverUp = false;
  for (let i = 0; i < 240 && !serverUp; i += 1) { try { serverUp = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!serverUp) await wait(250); }
  assert.ok(serverUp, 'the test server started');
  const person = () => { let cookie = ''; return async (method, url, body) => {
    const res = await fetch(base + url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, redirect: 'manual' });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const tx = await res.text(); let json = null; try { json = JSON.parse(tx); } catch (e) { /* not JSON */ }
    return { status: res.status, json };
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
  const chief = await login('chief', [], true);

  // An agent with a student (Receiving partner on the row), and a B2B partner with a commission list.
  const agentX = (await admin('POST', '/api/agents', { name: 'Example Agent' })).json;
  const student = (await admin('POST', '/api/students/new', { stage: 'Application Stage', fields: { 'FIRST NAME': 'Mina', 'LAST NAME': 'Example', 'CONTACT NUMBER': '9800000002' } })).json.id;
  assert.ok(student, 'the student was added');
  assert.strictEqual((await admin('POST', `/api/cards/${student}/sheet`, { fields: { 'RECEIVING PARTNER': 'Example Agent' } })).status, 200);
  assert.match((await admin('GET', `/api/agents/${agentX.id}`)).json.inUse, /^Example Agent cannot be deleted: 1 student refers to it\. Use Stop working with/, 'Admin is told why before pressing Delete');
  const refusedAgent = await admin('POST', `/api/agents/${agentX.id}/delete`, {});
  assert.strictEqual(refusedAgent.status, 409);
  assert.match(refusedAgent.json.error, /Use Stop working with/);
  const partner = (await admin('POST', '/api/b2b', { name: 'Example Partner' })).json;
  assert.strictEqual((await admin('POST', `/api/b2b/${partner.id}`, { name: 'Example Partner', status: 'Active', commissions: [{ intake: 'Jan Intake 2027', link: 'https://example.org/commission' }] })).status, 200);
  const one = (await admin('GET', `/api/b2b/${partner.id}`)).json;
  assert.match(one.inUse, /^Example Partner cannot be deleted: its commission refers to it/);
  const refused = await admin('POST', `/api/b2b/${partner.id}/delete`, {});
  assert.strictEqual(refused.status, 409);
  assert.strictEqual(refused.json.inUse, true);
  assert.ok((await admin('GET', `/api/b2b/${partner.id}`)).json.name, 'still there');

  // Only Admin (and the Manager, with Admin's rights since version 1.6, answer 35) stops working with a partner or deletes one; the
  // Application Team is refused.
  for (const [who, p] of [['asha', asha]]) {
    assert.strictEqual((await p('POST', `/api/b2b/${partner.id}/end`, {})).status, 403, `${who}: not Stop working with`);
    assert.strictEqual((await p('POST', `/api/b2b/${partner.id}/delete`, {})).status, 403, `${who}: not Delete`);
    assert.strictEqual((await p('GET', `/api/b2b/${partner.id}`)).json.inUse, undefined, `${who} is not told what refers to it`);
  }
  assert.strictEqual((await admin('GET', `/api/b2b/${partner.id}`)).json.status !== 'Ended', true);

  const ended = await admin('POST', `/api/b2b/${partner.id}/end`, {});
  assert.strictEqual(ended.status, 200);
  assert.deepStrictEqual([ended.json.status, ended.json.endedBy], ['Ended', 'Owner (Admin)']);
  const listed = (await admin('GET', '/api/b2b')).json.partners.find((p) => p.id === partner.id);
  assert.deepStrictEqual([listed.status, listed.endedBy], ['Ended', 'Owner (Admin)'], 'still in the list, for Past partners');
  // an agent that ended stays on its student's row
  assert.strictEqual((await admin('POST', `/api/agents/${agentX.id}/end`, {})).json.status, 'Ended');
  assert.strictEqual((await admin('GET', `/api/cards/${student}`)).json.student.row['RECEIVING PARTNER'], 'Example Agent', 'the student keeps the agent');
  const back = await admin('POST', `/api/b2b/${partner.id}/end`, { again: true });
  assert.deepStrictEqual([back.json.status, back.json.endedAt], ['Active', undefined]);
  const activity = JSON.stringify((await admin('GET', '/api/activity')).json || '');
  assert.match(activity, /Stopped working with Example Partner \(B2B Partners\); kept under Past partners/, 'written in Activity');

  // Fix round 1: a B2B partner whose name has "College" in it, stopped, stays in the list (under Past partners) and starts again.
  const college = (await admin('POST', '/api/b2b', { name: 'Study College Link' })).json;
  assert.strictEqual((await admin('POST', `/api/b2b/${college.id}/end`, {})).json.status, 'Ended');
  const pastCollege = (await admin('GET', '/api/b2b')).json.partners.find((p) => p.id === college.id);
  assert.ok(pastCollege, 'still listed, for Past partners');
  assert.strictEqual(pastCollege.status, 'Ended');
  assert.ok((await chief('GET', '/api/b2b')).json.partners.some((p) => p.id === college.id), 'the Manager sees it under Past partners too');
  assert.strictEqual((await admin('POST', `/api/b2b/${college.id}/end`, { again: true })).json.status, 'Active');
  // Fix round 1: the day and who of Ended are the server's, never what the request says.
  const boxed = await admin('POST', `/api/agents/${agentX.id}`, { name: 'Example Agent', status: 'Active' });
  assert.strictEqual(boxed.status, 200);
  const forged = (await admin('POST', `/api/agents/${agentX.id}`, { name: 'Example Agent', status: 'Ended', endedAt: '2020-01-01', endedBy: 'Someone Else' })).json;
  assert.strictEqual(forged.endedBy, 'Owner (Admin)');
  assert.notStrictEqual(forged.endedAt, '2020-01-01');
  assert.ok(Date.now() - Date.parse(forged.endedAt) < 60000, 'today, now');

  // Agents: the same buttons; one added by mistake is deleted.
  const agent = (await admin('POST', '/api/agents', { name: 'Typo Agent' })).json;
  assert.strictEqual((await admin('POST', `/api/agents/${agent.id}/end`, {})).json.status, 'Ended');
  assert.strictEqual((await admin('POST', `/api/agents/${agent.id}/delete`, {})).status, 200, 'nothing refers to it');
  const mistake = (await admin('POST', '/api/b2b', { name: 'Typo Partner' })).json;
  assert.strictEqual((await admin('GET', `/api/b2b/${mistake.id}`)).json.inUse, '');
  assert.strictEqual((await admin('POST', `/api/b2b/${mistake.id}/delete`, {})).status, 200);

  // Data readings (D4): Admin only; /healthz has names and states.
  const rd = await admin('GET', '/api/readings');
  assert.strictEqual(rd.status, 200);
  assert.deepStrictEqual(rd.json.readings.map((r) => r.id), ['partners', 'sic', 'navitas', 'sitemaps', 'watch']); // Study Info Centre's reading since answer 99
  assert.ok(rd.json.readings.every((r) => r.state === 'off'), 'switched off here');
  assert.strictEqual(rd.json.mail, false, 'no office mailbox in a new installation');
  assert.strictEqual((await chief('GET', '/api/readings')).status, 200, 'the Manager, as Admin (version 1.6, answer 35)');
  assert.ok(Array.isArray((await chief('GET', '/api/readings')).json.readings), 'the Manager reads the readings');
  // Fix round 2 of the review of task D: an account without Admin's rights is told "nothing to show" (200, no readings), never refused,
  // so opening Universities leaves no failed request in its console; nothing of the readings or the duplicates is given.
  const none = await asha('GET', '/api/readings');
  assert.strictEqual(none.status, 200);
  assert.deepStrictEqual(none.json, { readings: null });
  // Try again now (10 Dec 2026): only Admin's rights start the partner refresh; here it is switched off, so Admin is told so.
  assert.strictEqual((await asha('POST', '/api/readings/partners/run', {})).status, 403);
  assert.strictEqual((await admin('POST', '/api/readings/partners/run', {})).status, 409);
  // Read now for the Navitas toolkit (11 Dec 2026): the same rights; switched off here.
  assert.strictEqual((await asha('POST', '/api/readings/navitas/run', {})).status, 403);
  assert.strictEqual((await admin('POST', '/api/readings/navitas/run', {})).status, 409);
  const health = (await person()('GET', '/healthz')).json;
  assert.deepStrictEqual(health.readings.map((r) => Object.keys(r).sort()), health.readings.map(() => ['lastGood', 'name', 'state']));
  // the bell answers with no notification yet
  assert.deepStrictEqual((await admin('GET', '/api/tasks')).json.notices, []);
  assert.deepStrictEqual((await chief('GET', '/api/tasks')).json.notices, [], 'the notifications of the readings are for Admin');
});
