// Round 2 of the agent portal (10 to 11 Dec 2026, the owner: "keep improving the agent portal until morning"): the faults found in a
// working day on the shared pages (answer 84), and the research's best ideas that need no new stored data (AGENT-PORTAL-RESEARCH.md
// section 2, ideas 3 to 6): "Waiting on you", the upload receipt and the documents still to send, NIEC's response time, and each
// application's status history. Nothing is filled in by itself (decisions 2 and 3, answer 8); every "the agent never sees X" stays.
// Made-up students and accounts only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const Fields = require('../student-details/card-fields');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const RP = 'RECEIVING PARTNER';
const UP = 'UNIVERSITY PARTNER';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const DASHES = new RegExp('[' + String.fromCharCode(0x2013) + String.fromCharCode(0x2014) + ']'); // an en or em dash
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

async function demoServer(t) {
  const root = tempDir('niec-agent-r2-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  // The agent's students: one at Application Stage on the season worked now (its documents count), one with the visa.
  const rows = demo.workbook.sheets.flatMap((sh) => sh.rows.map((r) => ({ sh, r }))).filter(({ r }) => r[RP] === agent.name);
  const applying = rows.find(({ r }) => r[S] === 'Application Stage');
  const visa = rows.find(({ r }) => r[S] === 'Visa Issued');
  assert.ok(applying && visa, 'the demo has the agent\'s students');
  applying.r[UP] = 'Adventus';
  visa.r[UP] = 'Adventus';
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('chitwan', 'staff', ['chitwan']),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true }), person('agentmember', 'agent', [], { agent: agent.id, agentOwner: false })] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: 'off', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const call = async (method, url, body, raw) => {
      const headers = { 'content-type': raw ? 'application/octet-stream' : 'application/json', ...(cookie ? { cookie } : {}) };
      const res = await fetch(base + url, { method, redirect: 'manual', headers, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in`);
    return call;
  };
  return { agent, applying: applying.r, visa: visa.r, client };
}

test('round 2: NIEC\'s response time is said from the saved dates only', () => {
  const sent = '2026-12-08T10:00:00.000Z';
  const at = (iso) => Date.parse(iso);
  assert.deepStrictEqual(Fields.agentReply({ sentAt: sent, answeredAt: '' }, at('2026-12-10T10:00:00.000Z')), { waiting: true, text: 'Sent 2 days ago, waiting on NIEC' });
  assert.deepStrictEqual(Fields.agentReply({ sentAt: sent, answeredAt: '' }, at('2026-12-09T09:00:00.000Z')), { waiting: true, text: 'Sent 23 hours ago, waiting on NIEC' });
  assert.deepStrictEqual(Fields.agentReply({ sentAt: sent, answeredAt: '' }, at('2026-12-08T10:00:20.000Z')), { waiting: true, text: 'Sent just now, waiting on NIEC' });
  assert.deepStrictEqual(Fields.agentReply({ sentAt: sent, answeredAt: '2026-12-08T15:00:00.000Z' }, 0), { waiting: false, text: 'Answered in 5 hours' });
  assert.deepStrictEqual(Fields.agentReply({ sentAt: sent, answeredAt: '2026-12-08T10:01:00.000Z' }, 0), { waiting: false, text: 'Answered in 1 minute' });
  assert.deepStrictEqual(Fields.agentReply({ sentAt: sent, answeredAt: '2026-12-09T22:00:00.000Z' }, 0), { waiting: false, text: 'Answered in 2 days' });
  assert.strictEqual(Fields.agentReply({ sentAt: '' }, 0), null, 'no saved date, no words');
});

test('round 2: the pages say it for an agent only, in its own words; NIEC\'s teams\' pages are unchanged', () => {
  const card = read('student-details/student-page.js');
  // Red only for what the agent does itself: a profile detail NIEC fills in is "Not given yet", grey, with how to send it.
  assert.match(card, /if \(data\.can\.agent\) \{ dd\.classList\.add\('is-none', 'is-ask'\); dd\.textContent = missing \? 'Not given yet' : 'Not given yet \(optional\)'; return; \}/);
  assert.match(card, /NIEC fills in the profile\. Send a detail that is not given yet with Assign a task, or tell your account manager\./);
  assert.match(card, /else if \(!value && data\.can\.agent\) \{ dd\.classList\.add\('is-none'\); dd\.textContent = 'Not yet'; \}/);
  assert.match(card, /details'\} \$\{agentDocsDue\(\) \? 'to send' : 'not on file'\}`/);
  // Round 15: the server's docsAsked first (it also leaves out a student deferred with its application kept, answer 84), the stage alone
  // for an older answer.
  assert.match(card, /const agentDocsDue = \(\) => \(data\.agentSteps && typeof data\.agentSteps\.docsAsked === 'boolean' \? data\.agentSteps\.docsAsked : \['Inquiry', 'Application Stage'\]\.includes/);
  assert.match(card, /'Not on file'/);
  // The upload receipt and the documents still to send.
  assert.match(card, /function receipt\(f\)/);
  assert.match(card, /Received by NIEC on \$\{at\}/);
  assert.match(card, /Added by NIEC on \$\{at\}/);
  assert.match(card, /Still to send: \$\{empty\.join\(', '\)\}\./);
  // The status history, and no "on All Students" for an agent (it has no such column to look at).
  assert.match(card, /function appHistory\(o, pri\)/);
  assert.match(card, /if \(data\.can\.agent\) dates = appHistory\(o, pri\);/);
  assert.match(card, /o\.fromSheet && !data\.can\.agent \? 'on All Students' : ''/);
  // Today: the agent's own words; NIEC's teams keep theirs.
  const today2 = read('student-details/today-page.js');
  assert.match(today2, /todayData && todayData\.agent \? 'With NIEC' : 'With our teams'/);
  assert.match(today2, /appClear\('Nothing is waiting on NIEC', 'Press Assign a task to ask NIEC for something\.', null\) : appClear\('Nothing is waiting on our teams'/);
  assert.match(today2, /todayData && todayData\.agent \? 'A task NIEC gives you appears here\.' : 'A task a team assigns to your branch appears here\.'/);
  assert.match(today2, /if \(window\.AgentWaiting\) side\.append\(window\.AgentWaiting\.box\(d\.waitingOnYou\)\);/);
  assert.match(read('student-details/my-dashboard-page.js'), /if \(d\.agent && window\.AgentWaiting\) out\.splice\(1, 0, window\.AgentWaiting\.box\(d\.waitingOnYou, \{ wide: true \}\)\);/);
  // The card's task line: the response time only where the server sent one (an agent's own task to NIEC).
  assert.match(read('student-details/portal-ui.js'), /const said = t\.reply && window\.CardFields && window\.CardFields\.agentReply \? window\.CardFields\.agentReply\(t\.reply\) : null;/);
  // A team member reading the owner's Commission: a note, not a red fault.
  assert.match(read('student-details/agent-page.js'), /failPage\(OWNER_ONLY\[PAGE\], true\)/);
  // "All changes saved" said nothing to an agent, who changes no cell.
  assert.match(read('student-details/app.js'), /\(sheetLocked\(\) \|\| isOffice\(\) \|\| branchOwn\(\) \|\| agentOwn\(\)\) && statusEl\.textContent === 'All changes saved'/);
  // The box and its look are loaded on Today and the Dashboard, and served.
  for (const f of ['student-details/today.html', 'student-details/my-dashboard.html']) {
    assert.match(read(f), /<script src="agent-waiting\.js"><\/script>/, f);
    assert.match(read(f), /<link rel="stylesheet" href="agent-waiting\.css" \/>/, f);
  }
  assert.match(read('student-details/server.js'), /'\/agent-waiting\.js': 'text\/javascript; charset=utf-8',/);
  // Never automatic: the box only lists; nothing it draws writes or sends.
  const box = read('student-details/agent-waiting.js');
  assert.ok(!/fetch\(|XMLHttpRequest|method:/.test(box), 'Waiting on you writes nothing');
  // No em or en dash in the files of this round.
  for (const f of ['student-details/agent-waiting.js', 'student-details/agent-waiting.css', 'student-details/agent-shared.js', 'student-details/student-page.js', 'student-details/today-page.js', 'student-details/portal-ui.js', 'student-details/card-fields.js', 'student-details/agent-sic-page.js', 'student-details/agent-page.js', 'student-details/agent-portal.js', 'student-details/simple-card.css', 'student-details/app.js', 'test/agent-round2.test.js']) assert.ok(!DASHES.test(read(f)), f);
});

test('round 2: Waiting on you, the upload receipt, the response time and the status history, for the agent only', { timeout: 120000 }, async (t) => {
  const { agent, applying, visa, client } = await demoServer(t);
  const ag = await client('agentowner');
  const member = await client('agentmember');
  const admin = await client('owner');
  const branch = await client('chitwan');

  // Waiting on you: on Today and the Dashboard, the same count; the applying student's empty document types are listed.
  let td = (await ag('GET', '/api/today')).json;
  assert.ok(td.waitingOnYou && Array.isArray(td.waitingOnYou.students), 'Today has Waiting on you');
  const dash = (await ag('GET', '/api/my-dashboard')).json;
  assert.deepStrictEqual(dash.waitingOnYou, td.waitingOnYou, 'Today and the Dashboard agree');
  const wa = td.waitingOnYou.students.find((s) => s.id === applying._id);
  assert.ok(wa && wa.docs.includes('Academics') && wa.docs.includes('Statement of Purpose'), 'the empty document types are named');
  assert.ok(!wa.docs.includes('Additional / Supporting Document'), 'an optional type never waits');
  assert.ok(!td.waitingOnYou.students.some((s) => s.id === visa._id && s.docs.length), 'a student past the application is not asked for documents');
  assert.strictEqual(td.waitingOnYou.count, td.waitingOnYou.students.length);
  assert.ok(!/Adventus|UNIVERSITY PARTNER/.test(JSON.stringify(td.waitingOnYou)), 'no partner');
  // NIEC's teams' answers are unchanged: no Waiting on you, no response time.
  assert.strictEqual((await branch('GET', '/api/today')).json.waitingOnYou, undefined);
  assert.strictEqual((await admin('GET', '/api/today')).json.waitingOnYou, undefined);

  // A task NIEC gives the agent counts; once marked done it no longer waits.
  const before = td.waitingOnYou.students.find((s) => s.id === applying._id).tasks;
  let r = await admin('POST', `/api/cards/${applying._id}/tasks`, { team: 'agent', tag: 'documents', text: 'Please send the transcript (made-up).' });
  assert.strictEqual(r.status, 200, r.text);
  td = (await ag('GET', '/api/today')).json;
  assert.strictEqual(td.waitingOnYou.students.find((s) => s.id === applying._id).tasks, before + 1, 'the new task waits on the agent');

  // An upload: the card says who sent it (fromYou) and the type no longer waits.
  r = await ag('POST', `/api/cards/${applying._id}/files/academics?ext=.pdf`, undefined, PDF);
  assert.strictEqual(r.status, 200, r.text);
  const up = r.json.documents.find((d) => d.key === 'academics');
  assert.strictEqual(up.fromYou, true, 'the upload is the agent\'s own');
  assert.ok(up.uploadedAt && /, /.test(up.uploadedBy), 'its saved day and person');
  td = (await ag('GET', '/api/today')).json;
  assert.ok(!td.waitingOnYou.students.find((s) => s.id === applying._id).docs.includes('Academics'), 'Academics no longer waits');
  r = await admin('POST', `/api/cards/${applying._id}/files/english-test-report?ext=.pdf&confirm=1`, undefined, PDF); // answer 85: the same file as Academics, confirmed
  assert.strictEqual(r.status, 200, r.text);
  let card = (await ag('GET', `/api/cards/${applying._id}`)).json;
  assert.strictEqual(card.documents.find((d) => d.key === 'english-test-report').fromYou, false, 'NIEC\'s own file is NIEC\'s');

  // The response time: the agent's own task to NIEC carries its sent and answered times; NIEC's task for the agent carries none.
  r = await ag('POST', `/api/cards/${applying._id}/tasks`, { team: 'niec', tag: 'other', text: 'Is the CV needed? (made-up)' });
  assert.strictEqual(r.status, 200, r.text);
  let mine = (await ag('GET', '/api/tasks')).json.tasks.find((x) => /Is the CV needed/.test(x.text));
  assert.ok(mine.reply && mine.reply.sentAt && mine.reply.answeredAt === '', 'sent, waiting on NIEC');
  const forAgent = (await ag('GET', '/api/tasks')).json.tasks.find((x) => /send the transcript/.test(x.text));
  assert.strictEqual(forAgent.reply, undefined, 'a task NIEC gave has no response time');
  // The agent's own reply is not NIEC's answer; NIEC's first update is.
  r = await ag('POST', `/api/cards/${applying._id}/tasks/${mine.id}`, { comment: 'Adding: the CV is ready (made-up).' });
  assert.strictEqual(r.status, 200, r.text);
  assert.strictEqual((await ag('GET', '/api/tasks')).json.tasks.find((x) => x.id === mine.id).reply.answeredAt, '');
  const onAdmin = (await admin('GET', `/api/cards/${applying._id}`)).json.card.tasks.find((x) => /Is the CV needed/.test(x.text));
  r = await admin('POST', `/api/cards/${applying._id}/tasks/${onAdmin.id}`, { comment: 'Yes please (made-up).' });
  assert.strictEqual(r.status, 200, r.text);
  mine = (await ag('GET', '/api/tasks')).json.tasks.find((x) => x.id === mine.id);
  assert.ok(mine.reply.answeredAt >= mine.reply.sentAt, 'answered, from the saved update');
  card = (await ag('GET', `/api/cards/${applying._id}`)).json;
  assert.ok(card.card.tasks.find((x) => x.id === mine.id).reply.answeredAt, 'the card\'s task says it too');
  // NIEC's own pages never get it.
  assert.ok(!(await admin('GET', `/api/cards/${applying._id}`)).json.card.tasks.some((x) => x.reply), 'Admin\'s card has no reply field');
  assert.ok(!(await admin('GET', '/api/tasks')).json.tasks.some((x) => x.reply), 'Admin\'s Today has no reply field');

  // The status history: saved events only, and for payment, CAS and visa never a day.
  card = (await ag('GET', `/api/cards/${visa._id}`)).json;
  assert.deepStrictEqual(Object.keys(card.saved).sort(), ['cas', 'paid', 'refused', 'visa']);
  assert.ok(Object.values(card.saved).every((v) => typeof v === 'boolean'), 'only that it happened');
  assert.strictEqual(card.saved.visa, Boolean(String(visa['VISA RECEIVED DATE'] || '').trim()), 'the visa from its saved day');
  for (const col of ['PAYMENT DATE', 'CAS RECEIVED DATE', 'VISA RECEIVED DATE', 'VISA LODGE DATE', 'VISA REFUSED DATE', UP, RP, 'STUDENT SOURCE']) assert.ok(!(col in card.student.row), `${col} never reaches the agent`);
  assert.ok(!/Adventus/.test(JSON.stringify(card)), 'no partner on the card');
  // A student NIEC has applied for has had the shortlist and the request steps done (it was submitted).
  const applied = (await ag('GET', `/api/cards/${applying._id}`)).json;
  if (String(applying['APPLICATION SUBMISSION DATE'] || '').trim()) {
    assert.strictEqual(applied.agentSteps.applied, true);
    assert.strictEqual(applied.agentSteps.shortlisted, true);
    assert.strictEqual(applied.agentSteps.requested, true);
  }

  // A team member reads Waiting on you too (it is the agency's work), never the owner's money.
  assert.ok((await member('GET', '/api/today')).json.waitingOnYou);
  assert.strictEqual((await member('GET', '/api/agent/commission')).status, 403);
  // The commission an agent reads: money written as Your earnings writes it ("£1,200", not "£1200").
  const com = (await ag('GET', '/api/agent/commission')).json;
  const words = JSON.stringify(com);
  assert.ok(!/£\d{4,}(?![\d,])/.test(words), 'an amount over 999 has its comma');
  void agent;
});
