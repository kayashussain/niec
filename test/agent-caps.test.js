// The merge of master into the agent portal (11 Dec 2026): master's answer 86 (proper capitals on every save) holds for what an agent
// types, as for a team (the agent's own routes in agent-shared.js, agent-portal.js and agent-sic.js go through shared/text-case.js), and
// master's answer 83 (remove a document) is never open to an agent: its card offers no Remove and the server refuses it.
// Made-up demo data only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { agentDemo, PASSWORD } = require('./helpers/agent-demo');

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

async function cookieOf(base, username) {
  const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: PASSWORD }) });
  assert.strictEqual(res.status, 200, `${username} logs in`);
  return res.headers.get('set-cookie').split(';')[0];
}

test('answer 86 for an agent: Add student, a note, a task and a reply are written in proper capitals', { timeout: 120000 }, async (t) => {
  const { demo, agent, client } = await agentDemo(t, { bd: false });
  const ag = await client('agentowner');
  const owner = await client('owner');
  const add = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'ramesh', 'LAST NAME': 'MADEUP-THAPA', EMAIL: 'ramesh.madeup.caps@example.com' } });
  assert.strictEqual(add.status, 200, add.text);
  const id = add.json.id;
  const card = (await owner('GET', `/api/cards/${id}`)).json;
  assert.strictEqual(card.student.row['FIRST NAME'], 'Ramesh');
  assert.strictEqual(card.student.row['LAST NAME'], 'Madeup-Thapa');
  const told = card.card.tasks.find((x) => /New student from the agent/.test(x.text));
  assert.ok(told && /Ramesh Madeup-Thapa/.test(told.text), `the task to NIEC names the student as saved: ${told && told.text}`);

  const mine = demo.workbook.sheets.flatMap((s) => s.rows).find((r) => r['RECEIVING PARTNER'] === agent.name);
  const note = await ag('POST', `/api/cards/${mine._id}/notes`, { text: 'not interested yet' });
  assert.strictEqual(note.status, 200, note.text);
  const notes = (await owner('GET', `/api/cards/${mine._id}`)).json.card.notes;
  assert.ok(notes.some((n) => n.text === 'Not Interested Yet'), `a short note: every word capital, as a team's: ${notes.map((n) => n.text).join(' | ')}`);

  const task = await ag('POST', `/api/cards/${mine._id}/tasks`, { team: 'niec', tag: 'other', text: 'please check the passport copy i sent in january.' });
  assert.strictEqual(task.status, 200, task.text);
  const tasks = (await owner('GET', `/api/cards/${mine._id}`)).json.card.tasks;
  const given = tasks.find((x) => /Request from the agent/.test(x.text) && /passport copy/i.test(x.text));
  assert.ok(given && /: Please check the passport copy I sent in January\.$/.test(given.text), `a longer task as a sentence: ${given && given.text}`);

  const reply = await ag('POST', `/api/cards/${mine._id}/tasks/${given.id}`, { comment: 'sent again today' });
  assert.strictEqual(reply.status, 200, reply.text);
  const after = (await owner('GET', `/api/cards/${mine._id}`)).json.card.tasks.find((x) => x.id === given.id);
  assert.ok((after.comments || []).some((c) => c.text === 'Sent Again Today'), JSON.stringify(after.comments));
});

test('answer 83 for an agent: the agent removes no document (its card has no Remove; the server refuses)', { timeout: 120000 }, async (t) => {
  const { base, demo, agent } = await agentDemo(t, { bd: false });
  const mine = demo.workbook.sheets.flatMap((s) => s.rows).find((r) => r['RECEIVING PARTNER'] === agent.name);
  const agentCookie = await cookieOf(base, 'agentowner');
  const up = await fetch(`${base}/api/cards/${mine._id}/files/passport?ext=.pdf`, { method: 'POST', headers: { cookie: agentCookie, 'content-type': 'application/octet-stream' }, body: PDF });
  assert.strictEqual(up.status, 200, await up.text());
  const gone = await fetch(`${base}/api/cards/${mine._id}/files/passport/remove?slot=1`, { method: 'POST', headers: { cookie: agentCookie, 'content-type': 'application/json' }, body: '{}' });
  assert.strictEqual(gone.status, 403, 'an agent never removes a document, not even its own');
  const file = await fetch(`${base}/api/cards/${mine._id}/files/passport`, { headers: { cookie: agentCookie } });
  assert.strictEqual(file.status, 200, 'the file is still kept');
  // The page: the Change menu (with Remove this file) is never drawn for an agent.
  const src = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'student-page.js'), 'utf8');
  assert.match(src, /if \(!up \|\| data\.can\.agent\) return;\s*\n\s*const older = f\.key && f\.key !== t\.key;\s*\n\s*changeMenu\(/);
});
