// Review 8 of the agent portal and Business Development (11 Dec 2026), a fresh reviewer's faults, each with the case that showed it.
// Made-up demo data only.
//   1. An agent's document upload replaced a file NIEC added to the same place while the agent's file was still arriving (the check
//      ran before the upload's body was read, so NIEC's file was deleted). The place is checked again once the file has arrived.
//   2. Business Development's contact log wrote the same entry twice when Save was sent again within a moment (a lost answer).
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { agentDemo, PASSWORD } = require('./helpers/agent-demo');

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const PDF2 = Buffer.from('%PDF-1.4\n% NIEC copy\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

async function cookieOf(base, username) {
  const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: PASSWORD }) });
  assert.strictEqual(res.status, 200, `${username} logs in`);
  return res.headers.get('set-cookie').split(';')[0];
}

test('review 8: an agent upload that arrives after NIEC added the same document does not replace NIEC\'s file', { timeout: 120000 }, async (t) => {
  const { base, demo, agent, client } = await agentDemo(t);
  const mine = demo.workbook.sheets.flatMap((s) => s.rows).find((r) => r['RECEIVING PARTNER'] === agent.name);
  const agentCookie = await cookieOf(base, 'agentowner');
  const url = new URL(`${base}/api/cards/${mine._id}/files/passport?ext=.pdf`);
  // The agent's upload starts: the headers and part of the file are sent, the rest waits.
  const answer = new Promise((resolve, reject) => {
    const req = http.request({ hostname: url.hostname, port: url.port, path: url.pathname + url.search, method: 'POST', headers: { cookie: agentCookie, 'content-type': 'application/octet-stream', 'content-length': PDF.length } }, (res) => {
      let body = ''; res.on('data', (d) => { body += d; }); res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.write(PDF.subarray(0, 10));
    t.agentReq = req;
  });
  await new Promise((r) => setTimeout(r, 300));
  // Meanwhile the Application Team uploads the passport on the card.
  const ashaCookie = await cookieOf(base, 'asha');
  const niec = await fetch(`${base}/api/cards/${mine._id}/files/passport?ext=.pdf`, { method: 'POST', headers: { cookie: ashaCookie, 'content-type': 'application/octet-stream' }, body: PDF2 });
  assert.strictEqual(niec.status, 200, await niec.text());
  // The agent's file finishes arriving.
  t.agentReq.end(PDF.subarray(10));
  const got = await answer;
  assert.strictEqual(got.status, 409, `the agent's late upload is refused: ${got.status} ${got.body}`);
  // NIEC's file is still the one kept.
  const owner = await client('owner');
  const card = await owner('GET', `/api/cards/${mine._id}`);
  const doc = (card.json.documents || []).find((d) => d.key === 'passport');
  assert.ok(doc, 'the passport is listed');
  assert.ok(!/Agent/.test(doc.uploadedBy), `kept as NIEC's upload, not the agent's: ${doc.uploadedBy}`);
  const file = await fetch(`${base}/api/cards/${mine._id}/files/passport`, { headers: { cookie: ashaCookie } });
  assert.strictEqual(file.status, 200);
  assert.ok(Buffer.from(await file.arrayBuffer()).equals(PDF2), 'NIEC\'s bytes are kept');
});

test('review 8: the same contact log entry sent twice in a moment is written once', { timeout: 120000 }, async (t) => {
  const { agent, client } = await agentDemo(t);
  const bd = await client('bd');
  const before = (await bd('GET', `/api/bd/agents/${agent.id}`)).json.contacts.length;
  const entry = { type: 'Call', date: new Date().toISOString().slice(0, 10), said: 'Talked about the January intake.', next: '', nextDate: '' };
  const one = await bd('POST', `/api/bd/agents/${agent.id}/contacts`, entry);
  assert.strictEqual(one.status, 200, one.text);
  const two = await bd('POST', `/api/bd/agents/${agent.id}/contacts`, entry);
  assert.strictEqual(two.status, 409, two.text);
  assert.strictEqual((await bd('GET', `/api/bd/agents/${agent.id}`)).json.contacts.length, before + 1, 'one entry written');
  // Another entry (other words) is written as before.
  assert.strictEqual((await bd('POST', `/api/bd/agents/${agent.id}/contacts`, { ...entry, said: 'Sent the commission sheet.' })).status, 200);
});

test('review 8: the card asks an agent for documents only where "Waiting on you" does (Application Stage, an intake being worked)', { timeout: 120000 }, async (t) => {
  const { demo, agent, client } = await agentDemo(t);
  const ag = await client('agentowner');
  const rows = demo.workbook.sheets.flatMap((s) => s.rows.map((r) => ({ r, sheet: s }))).filter(({ r }) => r['RECEIVING PARTNER'] === agent.name);
  const waiting = (await ag('GET', '/api/my-dashboard')).json.waitingOnYou.students;
  const later = rows.find(({ r }) => ['CAS Stage', 'Mock Stage', 'Payment Stage', 'Visa Lodge'].includes(r['APPLICATION STATUS']));
  assert.ok(later, 'the demo has an agent student past the Application Stage');
  const card = (await ag('GET', `/api/cards/${later.r._id}`)).json;
  assert.ok(card.agentSteps.docsNeeded > card.agentSteps.docsSent, 'its documents are not all sent');
  assert.strictEqual(card.agentSteps.docsAsked, false, 'past the Application Stage the card does not ask for them');
  assert.ok(!waiting.some((w) => w.id === later.r._id && w.docs.length), 'nor does Waiting on you');
  // A student whose documents Waiting on you asks for: the card asks too.
  const asked = waiting.find((w) => w.docs.length);
  if (asked) assert.strictEqual((await ag('GET', `/api/cards/${asked.id}`)).json.agentSteps.docsAsked, true);
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'student-details', 'student-page.js'), 'utf8');
  assert.match(src, /st\.docsAsked === false \? null : \(\) => h\('button'/, 'no Upload documents button as the next step when not asked');
});
