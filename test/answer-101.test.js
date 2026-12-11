// Answer 101 (the owner, 11 Dec 2026, after the agent portal's security round 18):
//  1. Only Admin and the Manager link a registration to an existing agent as a second owner. Business Development approves ordinary
//     registrations only: the server refuses it the link (403, in plain words) and the Approve window does not offer it.
//  2. An agent sees a mock booking only when the booking is tied to its own student (by the student's row id), never matched by email
//     alone. NIEC's teams keep the email match (the booking is tied by matchStudent and relink, as before).
// Nothing stored changes shape. Made-up demo data only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { agentDemo } = require('./helpers/agent-demo');
const { REG_EXTRA } = require('./helpers/agent-reg');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const DASHES = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);

const form = (company, username) => ({ company, owner: `Ram ${username.replace(/[^a-z]/g, '')} Madeup`, email: `${username}@example.com`, phone: '+977 9800012345', place: 'Butwal, Nepal',
  address: 'Made up road 1', website: '', username, password: 'Made-Up-Pass-2026-x', password2: 'Made-Up-Pass-2026-x', ...REG_EXTRA });
const register = async (d, body) => {
  const res = await fetch(d.base + '/api/agent-register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return res.status;
};

test('answer 101: the code carries both answers, with no long dashes', () => {
  assert.match(read('student-details/agent-portal.js'), /Only Admin and the Manager add a second owner to an agent\./);
  assert.match(read('student-details/agent-requests-box.js'), /const mayAddOwner = d\.secondOwner === true;/);
  assert.doesNotMatch(read('student-details/mock-team-api.js'), /!b\.rowId && mail/);
  for (const f of ['test/answer-101.test.js', 'student-details/agent-portal.js', 'student-details/agent-requests-box.js', 'student-details/mock-team-api.js']) assert.ok(!DASHES.test(read(f)), `${f}: no long dashes`);
});

test('answer 101 (1): Business Development cannot add a second owner; Admin and the Manager can; BD still approves an ordinary one', { timeout: 180000 }, async (t) => {
  const d = await agentDemo(t, { bd: true });
  const agent = d.agent; // has the demo's agentowner login
  for (const u of ['second101a', 'second101b', 'ordinary101']) assert.strictEqual(await register(d, form(u === 'ordinary101' ? 'Plain New Agency Madeup' : `Second Owner Madeup ${u.slice(-1)}`, u)), 200);
  const bd = await d.client('bd');
  const list = await bd('GET', '/api/agent-requests');
  assert.strictEqual(list.status, 200);
  assert.strictEqual(list.json.secondOwner, false, 'BD is told it adds no second owner');
  const reqOf = (json, u) => json.requests.find((x) => x.username === u);
  const a = reqOf(list.json, 'second101a');
  const refused = await bd('POST', `/api/agent-requests/${a.id}/approve`, { agentId: agent.id, secondOwner: true });
  assert.strictEqual(refused.status, 403, refused.text);
  assert.match(refused.json.error, /^Only Admin and the Manager add a second owner to an agent\./);
  const plain = await bd('POST', `/api/agent-requests/${a.id}/approve`, { agentId: agent.id });
  assert.strictEqual(plain.status, 403, 'nor without the tick');
  assert.strictEqual(reqOf((await bd('GET', '/api/agent-requests')).json, 'second101a').status, 'pending', 'nothing approved');
  // An ordinary registration (a new agent) is still BD's to approve.
  const o = reqOf(list.json, 'ordinary101');
  const ok = await bd('POST', `/api/agent-requests/${o.id}/approve`, {});
  assert.strictEqual(ok.status, 200, ok.text);
  // Admin and the Manager add second owners as before.
  const owner = await d.client('owner');
  const adminList = (await owner('GET', '/api/agent-requests')).json;
  assert.strictEqual(adminList.secondOwner, true);
  assert.ok(adminList.agents.some((x) => x.id === agent.id));
  // The Approve window offers BD no agent that already has an owner, and no "second owner" tick (it reads secondOwner).
  const box = read('student-details/agent-requests-box.js');
  assert.match(box, /\(mayAddOwner \|\| !\(Array\.isArray\(a\.logins\) && a\.logins\.some\(\(l\) => l\.owner\)\)\)/);
  assert.match(box, /const has = mayAddOwner && owners\(a\)\.length > 0;/);
  const yes = await owner('POST', `/api/agent-requests/${a.id}/approve`, { agentId: agent.id, secondOwner: true });
  assert.strictEqual(yes.status, 200, yes.text);
  const chief = await d.client('chief');
  const b = reqOf((await chief('GET', '/api/agent-requests')).json, 'second101b');
  const yes2 = await chief('POST', `/api/agent-requests/${b.id}/approve`, { agentId: agent.id, secondOwner: true });
  assert.strictEqual(yes2.status, 200, yes2.text);
});

const MAYA = 'row-demo0191'; // Himal Education Hub (demo): the agentowner's student
const addDays = (n) => { const x = new Date(); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const booking = (extra) => ({ id: crypto.randomBytes(6).toString('hex'), token: crypto.randomBytes(18).toString('base64url'), owner: 'mockperson', minutes: 30, phone: '', mock: 1,
  university: '', course: '', status: 'booked', at: new Date().toISOString(), siteUrl: '', answer: null, sent: { dayBefore: true, hourBefore: true }, ...extra });

test('answer 101 (2): an agent sees only bookings tied to its student, never one matched by email alone', { timeout: 180000 }, async (t) => {
  let mail = '';
  const d = await agentDemo(t, {
    bd: false,
    mutate: (demo) => { mail = String(demo.workbook.sheets.flatMap((s) => s.rows).find((r) => r._id === MAYA).EMAIL || '').toLowerCase(); },
    files: (dir, write) => write('mock-bookings.json', {
      people: { mockperson: { slug: 'mockdemo', shown: 'Bikram, Mock Team', teams: '', email: '', minutes: 30, weekly: {}, dates: {}, ahead: 30, notice: 60 } },
      bookings: [
        booking({ name: 'Maya Pandey', email: 'maya.pandey191@example.com', rowId: MAYA, day: addDays(4), time: '15:30' }),
        // A public booking with the student's email, not tied to her row: someone else could have booked with that address.
        booking({ name: 'Someone Madeup', email: 'maya.pandey191@example.com', rowId: '', mock: 0, day: addDays(9), time: '10:00' }),
      ],
    }),
  });
  assert.strictEqual(mail, 'maya.pandey191@example.com', 'the demo student has the email of both bookings');
  const ag = await d.client('agentowner');
  const info = (await ag('GET', `/api/cards/${MAYA}`)).json.mockInfo;
  assert.deepStrictEqual(info.map((x) => x.day), [addDays(4)], `only the tied booking: ${JSON.stringify(info)}`);
  // NIEC (Admin, on Bookings) still sees the untied booking on Bookings, to be tied to its student by email as before.
  const bk = await (await d.client('owner'))('GET', '/api/bookings');
  assert.strictEqual(bk.status, 200, bk.text);
  assert.ok(bk.text.includes(addDays(9)), 'the Mock Team still reads the untied booking');
});
