// Round 18 (11 Dec 2026): a security and rights pass on the agent portal now that it is live, with real requests from every login of
// the demo and a second agency registered and approved through the real routes. Every route an agent, an agent member, Business
// Development, the Application Team and the Mock Team reach was tried with another agency's ids and NIEC's own students' ids; the
// stage, intake, source, defer and withdraw routes; uploads (type by content, size, slot, key); stored markup in every page. Rights held.
// Faults found, fixed, each checked here:
//  1. A self-registered company whose name is an agent students already name (the Receiving Partner, or an Agent source's "Where
//     exactly", with no card on Partners > Agents yet) got those students' cards on Approve, and Admin was not told. The request now
//     says how many (`named`), the Approve window says it, and the server needs Admin's explicit yes (`takeStudents`).
//  2. "Everest-Abroad" could wait beside "Everest Abroad" (the waiting check compared the company as written); now by the agents' key.
//  3. My team answered "That username is already taken" and "Someone already has the name" without limit, so an agent's owner could
//     list NIEC's usernames and staff names; now 10 such answers a day per agent, then 429.
//  4. A company or a person holding NIEC's own name as a word ("NIEC Kathmandu", "NIEC Admin", "Admin Ram") signed notes and tasks as
//     if NIEC wrote them; refused at registration and in My team.
// Nothing stored changes shape. Made-up demo data only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { agentDemo } = require('./helpers/agent-demo');
const { REG_EXTRA } = require('./helpers/agent-reg');

const ROOT = path.join(__dirname, '..');
const DASHES = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const form = (company, username, extra = {}) => ({ company, owner: 'Ram Madeup', email: `${username}@example.com`, phone: '+977 9800012345', place: 'Butwal, Nepal',
  address: 'Made up road 1', website: '', username, password: 'Made-Up-Pass-2026-x', password2: 'Made-Up-Pass-2026-x', ...REG_EXTRA, ...extra });
const anon = (d) => async (body) => {
  const res = await fetch(d.base + '/api/agent-register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null) };
};
const UNLISTED = 'Everest Abroad (made up)';

test('round 18 (1): students already naming an unlisted agent are not handed to a registration of that name without Admin\'s yes', { timeout: 180000 }, async (t) => {
  let taken = [];
  const d = await agentDemo(t, { mutate: (demo) => {
    // Two NIEC students whose Receiving Partner names an agent that is not on Partners > Agents.
    const rows = demo.workbook.sheets.flatMap((s) => s.rows).filter((r) => r && r._id && r['FIRST NAME'] && r['STUDENT SOURCE'] !== 'Agent').slice(0, 2);
    rows.forEach((r) => { r['STUDENT SOURCE'] = 'Agent'; r['RECEIVING PARTNER'] = UNLISTED; });
    taken = rows.map((r) => r._id);
  } });
  assert.strictEqual((await anon(d)(form(UNLISTED, 'everestmadeup18'))).status, 200);
  const owner = await d.client('owner');
  const list = await owner('GET', '/api/agent-requests');
  const req = list.json.requests.find((x) => x.username === 'everestmadeup18');
  assert.strictEqual(req.named, 2, 'the request says how many students already name the company');
  const plain = await owner('POST', `/api/agent-requests/${req.id}/approve`, {});
  assert.strictEqual(plain.status, 409, plain.text);
  assert.match(plain.json.error, /2 students in the portal already name .* as their agent/);
  assert.strictEqual(plain.json.named, 2);
  assert.strictEqual((await owner('GET', '/api/agent-requests')).json.requests.find((x) => x.id === req.id).status, 'pending', 'nothing was approved');
  const yes = await owner('POST', `/api/agent-requests/${req.id}/approve`, { takeStudents: true });
  assert.strictEqual(yes.status, 200, yes.text);
  // A company no student names is approved as before, with no question.
  assert.strictEqual((await anon(d)(form('Clearly New Agency (made up)', 'clearlynew18'))).status, 200);
  const other = (await owner('GET', '/api/agent-requests')).json.requests.find((x) => x.username === 'clearlynew18');
  assert.strictEqual(other.named, 0);
  assert.strictEqual((await owner('POST', `/api/agent-requests/${other.id}/approve`, {})).status, 200);
  // The new agent's login sees exactly the students named for it.
  const res = await fetch(d.base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'everestmadeup18', password: 'Made-Up-Pass-2026-x' }) });
  const cookie = String(res.headers.get('set-cookie')).split(';')[0];
  const data = await (await fetch(d.base + '/api/data', { headers: { cookie } })).json();
  const seen = data.sheets.flatMap((s) => s.rows).filter((r) => r._id && r['FIRST NAME']).map((r) => r._id).sort();
  assert.deepStrictEqual(seen, [...taken].sort());
  // The Approve window says it and sends the yes (the server needs it).
  const box = read('student-details/agent-requests-box.js');
  assert.match(box, /data-role="named"/);
  assert.match(box, /takeStudents \? \{ takeStudents: true \} : \{\}/);
});

test('round 18 (2): a company cannot wait twice under another spelling ("Everest-Abroad" beside "Everest Abroad")', { timeout: 120000 }, async (t) => {
  const d = await agentDemo(t);
  assert.strictEqual((await anon(d)(form('Everest Abroad Madeup', 'everest18a'))).status, 200);
  const twin = await anon(d)(form('EVEREST-ABROAD madeup', 'everest18b'));
  assert.strictEqual(twin.status, 409);
  assert.match(twin.json.error, /already waiting/);
  assert.strictEqual((await anon(d)(form('Everest Abroad Madeup Two', 'everest18c'))).status, 200, 'a different name still registers');
});

test('round 18 (3): My team tells an agent "already taken" at most 10 times a day (no listing of NIEC\'s usernames and staff names)', { timeout: 120000 }, async (t) => {
  const d = await agentDemo(t);
  const agent = await d.client('agentowner');
  const statuses = [];
  for (let i = 0; i < 13; i += 1) statuses.push((await agent('POST', '/api/agent/team', { name: i % 2 ? 'Owner Demo' : `Probe Madeup ${i}`, username: i % 2 ? `fresh${i}madeup` : 'owner', email: '' })).status);
  assert.deepStrictEqual(statuses.slice(0, 10), Array(10).fill(409));
  assert.deepStrictEqual(statuses.slice(10), [429, 429, 429]);
});

test('round 18 (4): no company or person of an agent holds NIEC\'s name, or Admin, as a word', { timeout: 120000 }, async (t) => {
  const d = await agentDemo(t);
  const niec = await anon(d)(form('NIEC Kathmandu Madeup', 'niecktm18'));
  assert.strictEqual(niec.status, 400);
  assert.match(niec.json.error, /NIEC's own name/);
  const person = await anon(d)(form('Fine Agency Madeup', 'fineagency18', { owner: 'Admin Ram' }));
  assert.strictEqual(person.status, 400);
  assert.strictEqual((await anon(d)(form('Niece Education Madeup', 'niece18'))).status, 200, '"Niece" is not NIEC');
  const agent = await d.client('agentowner');
  for (const name of ['NIEC Admin', 'Ram (NIEC)', 'Administrator Sita', 'Student Recruit 360 Desk']) {
    const r = await agent('POST', '/api/agent/team', { name, username: `p${Math.random().toString(36).slice(2, 8)}madeup`, email: '' });
    assert.strictEqual(r.status, 409, `${name}: ${r.text}`);
  }
  assert.strictEqual((await agent('POST', '/api/agent/team', { name: 'Sita Madeup', username: 'sitamadeup18', email: '' })).status, 200);
  const names = require('../shared/agent-names');
  assert.strictEqual(names.reservedPersonName('Adminton Rai'), false);
  assert.strictEqual(names.niecLikeName('Uniec Education'), false);
});

test('round 18: the files touched have no long dashes', () => {
  for (const f of ['student-details/agent-portal.js', 'student-details/agent-requests.js', 'student-details/agent-requests-box.js', 'shared/accounts.js', 'shared/agent-names.js', 'test/round18.test.js']) {
    assert.ok(!DASHES.test(read(f)), f);
  }
});
