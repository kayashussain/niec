// Round 13 (11 Dec 2026): NIEC's side of working with agents, a working morning as Admin, the Manager and the Application Team at
// 1366 x 768 (Business Development switched off, as live: answer 76.7). Friction found and fixed, nobody's rights changed, nothing
// done by itself (decision 3), no stored data added:
//  1. An agent's registration waiting was nowhere on Today: Admin's and the Manager's Today has one line with "Open Partners > Agents"
//     (niec-agents.js, /api/agent-requests/waiting), and the Agents tab says "1 waiting".
//  2. An agent's "Request application submission" showed only "Please submit the application for:" on Today (the courses were on the
//     next lines, never drawn), and the Application Team's opened task read University and Course "Missing". The line now says "Apply
//     to <first university> and N more, for the agent <name>"; the opened task shows the task's whole words, and the Application Team
//     sees "Courses the agent asked for" (each course and level), the agent and the Application documents received ("0 of 7 received").
//  3. Which agent: the opened task's Source reads "Agent, <name>"; a task given to an agent says "To <agent>" on Admin's Assigned by you.
//  4. Reassign on Today offered Business Development while it is switched off (the server refused it): no longer offered.
//  5. A payment request: the opened task links to the agent's Payments to the agent (Admin and the Manager only); there the waiting
//     requests come first with a "N payment requests waiting" button under the agent's name; the invoice opens (View) as well as
//     downloads; answering Paid offers, ticked and confirmed, to add the payment under Payments made so the agent's balance follows.
//  6. The Manager reads the commission share with "Only Admin sets or changes the commission share." (answer 76.5).
//  7. One registration waiting showed a tick box that did nothing (it serves "Refuse selected" only, with two or more).
//  8. The card keeps a task's lines (an agent's courses one per line).
// Made-up data only. The browser part needs Playwright (and axe-core for the contrast check: npm i --no-save axe-core@4.14.1).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }
let axeSource = null;
try { axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { /* the contrast part skips itself */ }

test('round 13: the code carries the fixes', () => {
  const today = read('student-details/today-page.js');
  assert.match(today, /function wordsOf\(x\)/, 'the opened task shows its whole words');
  assert.match(today, /Apply to \$\{asked\[0\]\.university\}\$\{asked\.length > 1 \? ` and \$\{asked\.length - 1\} more` : ''\}/);
  assert.match(today, /'Courses the agent asked for'/);
  assert.match(today, /\['Documents', docsLine\]/);
  assert.match(today, /cell\('Source', k\.agent \? `\$\{k\.source \|\| 'Agent'\}, \$\{k\.agent\}`/);
  assert.match(today, /x\.team === 'agent' && agentOf\(x\) \? `To \$\{agentOf\(x\)\}`/);
  assert.match(today, /'Open Payments to the agent'/);
  const api = read('student-details/portal-api.js');
  assert.match(api, /function agentTaskBits\(user, row, card, task\)/);
  assert.match(api, /contact: \{ \.\.\.contactOf\(row\), \.\.\.agentShownTo\(req\.user, row\) \}/, 'the agent only to those the card already tells');
  assert.match(api, /handTeams: handTeamsFor\(req\.user\)\.filter\(\(x\) => process\.env\.SR360_BD === 'on' \|\| !Teams\.isWatchTeam\(x\.id\)\)/);
  assert.match(api, /if \(Teams\.hasAdminRights\(user\) && \/\^Payment request from the agent \//);
  const pay = read('student-details/agent-pay-admin.js');
  assert.ok(pay.indexOf('${waitingN ? reqPart : \'\'}') < pay.indexOf('<h4>Amount earned, per student with the visa</h4>'), 'waiting requests first');
  assert.match(pay, /invoice\?open=1" target="_blank" rel="noopener">View<\/a>/);
  assert.match(pay, /name="alsoPaid" checked/);
  assert.match(pay, /confirmText: 'Save both'/, 'asked first (answer 8)');
  assert.match(read('student-details/agent-sic.js'), /function sendInvoice\(res, card, r, open = false\)/);
  assert.match(read('student-details/agent-admin.js'), /Only Admin sets or changes the commission share\./);
  assert.match(read('student-details/agent-requests-box.js'), /\$\{waiting\.length > 1 \? `<label class="ag-pick">/);
  assert.match(read('student-details/agent-portal.js'), /urlPath === '\/api\/agent-requests\/waiting' && req\.method === 'GET'/);
  assert.match(read('student-details/partners-switch.js'), /w\.className = 'pt-wait';/);
  assert.match(read('student-details/b2b-page.js'), /load\(\)\.then\(openAsked\)/);
  assert.match(read('student-details/simple-card.css'), /\.td-task-text \{ white-space: pre-line !important; \}/);
  assert.match(read('student-details/server.js'), /'\/niec-agents\.js': 'text\/javascript; charset=utf-8'/);
  assert.match(read('student-details/today.html'), /<script src="niec-agents\.js" defer><\/script>/);
  for (const f of ['agents.html', 'b2b.html', 'direct.html', 'apply-through.html', 'today.html']) assert.match(read(`student-details/${f}`), /href="niec-agents\.css"/, f);
  for (const f of ['student-details/niec-agents.js', 'student-details/niec-agents.css', 'test/round13.test.js']) assert.ok(!/[\u2013\u2014]/.test(read(f)), `${f}: no long dashes`);
  // The registration line words.
  const realFetch = global.fetch;
  global.window = {}; global.document = { readyState: 'complete', getElementById: () => null };
  global.fetch = async () => ({ ok: false, json: async () => ({}) });
  delete require.cache[require.resolve('../student-details/niec-agents.js')];
  require('../student-details/niec-agents.js');
  const w = global.window.NiecAgentsLine.words({ waiting: 1, companies: ['Everest Pathways'], oldest: '' });
  assert.strictEqual(w.title, '1 agent registration is waiting for approval');
  assert.strictEqual(w.detail, 'Everest Pathways');
  assert.strictEqual(global.window.NiecAgentsLine.words({ waiting: 4, companies: ['A', 'B', 'C'], oldest: '' }).detail, 'A, B, C and 1 more');
  delete global.window; delete global.document; global.fetch = realFetch;
});

const REQUEST = { id: 'a9e000000013', company: 'Everest Pathways (made up)', owner: 'Mina Demo', email: 'mina@example.com', phone: '+977 9800011122', place: 'Kathmandu, Nepal',
  address: 'Made-up street', website: '', username: 'everestmadeup', passwordHash: 'x', status: 'pending', at: new Date(Date.now() - 2 * 3600000).toISOString() };
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

// The morning's data: a registration waiting, an agent's new student with two shortlisted courses and its request, and a payment request
// with an invoice for one of its students with the visa.
async function morning(t) {
  const { agentDemo } = require('./helpers/agent-demo');
  const d = await agentDemo(t, { bd: false, files: (dir, write) => write('agent-requests.json', { requests: [REQUEST] }) });
  const ag = await d.client('agentowner');
  const added = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'Nabin', 'LAST NAME': 'Madeup', EMAIL: 'nabin.madeup@example.com', 'CONTACT NUMBER': '9800012345' }, note: 'Wants nursing in London.' });
  assert.strictEqual(added.status, 200, added.text);
  const id = added.json.id;
  for (const o of [{ university: 'University of West London', course: 'BSc (Hons) Adult Nursing', level: 'Undergraduate', intake: 'January 2027' }, { university: 'University of Greenwich', course: 'MSc Public Health', level: 'Postgraduate', intake: 'January 2027' }]) {
    const r = await ag('POST', `/api/cards/${id}/options`, o);
    assert.strictEqual(r.status, 200, r.text);
  }
  const card = (await ag('GET', `/api/cards/${id}`)).json.card;
  const asked = await ag('POST', `/api/agent/students/${id}/apply`, { options: card.options.map((o) => o.id), confirmed: true, note: 'Documents are uploaded.' });
  assert.strictEqual(asked.status, 200, asked.text);
  const earn = (await ag('GET', '/api/agent/earnings')).json;
  const visa = earn.students[0];
  assert.ok(visa, 'a student with the visa in the demo');
  // The invoice is the body; the rest is in the address (agent-sic.js).
  const login = await fetch(d.base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'agentowner', password: d.PASSWORD }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const q = new URLSearchParams({ amount: '700', currency: 'GBP', student: visa.id, note: 'Round 13 request', name: 'INV-13.pdf' });
  const pr = await fetch(`${d.base}/api/agent/payment-requests?${q}`, { method: 'POST', headers: { cookie, 'content-type': 'application/pdf' }, body: PDF });
  assert.strictEqual(pr.status, 200, await pr.text());
  return { ...d, id, visa };
}

test('round 13: what Admin, the Manager and the Application Team receive about an agent\'s work', { timeout: 120000 }, async (t) => {
  const d = await morning(t);
  const owner = await d.client('owner');
  const tasks = (await owner('GET', '/api/tasks')).json;
  assert.ok(!tasks.handTeams.some((x) => x.id === 'bd'), 'Reassign offers no Business Development while it is off');
  const req = tasks.tasks.find((x) => x.studentId === d.id && /^Request from the agent /.test(x.text));
  assert.ok(req, 'the request reaches Admin');
  assert.deepStrictEqual(req.asked.map((a) => [a.university, a.course, a.level]), [['University of West London', 'BSc (Hons) Adult Nursing', 'Undergraduate'], ['University of Greenwich', 'MSc Public Health', 'Postgraduate']]);
  assert.ok(!JSON.stringify(req.asked).includes('partner'), 'never a partner');
  assert.strictEqual(req.contact.agent, d.agent.name);
  const payTask = tasks.tasks.find((x) => /^Payment request from the agent /.test(x.text) && x.studentId === d.visa.id);
  assert.strictEqual(payTask.agentId, d.agent.id, 'the payment request opens the agent');
  assert.strictEqual(req.agentId, undefined);
  const chief = await d.client('chief');
  assert.ok((await chief('GET', '/api/tasks')).json.tasks.some((x) => x.agentId === d.agent.id), 'the Manager too (answer 35)');
  // Reassign to the Application Team, as tasks already do (one step, nothing automatic).
  const hand = await owner('POST', `/api/cards/${d.id}/tasks/${req.id}`, { handTo: 'application', reason: 'Please submit the two applications.' });
  assert.strictEqual(hand.status, 200, hand.text);
  const asha = await d.client('asha');
  const mine = (await asha('GET', '/api/tasks')).json.tasks.find((x) => x.id === req.id);
  assert.strictEqual(mine.asked.length, 2);
  assert.strictEqual(mine.contact.agent, d.agent.name);
  assert.deepStrictEqual(mine.details.docs, { have: 0, need: 6 } /* answer 80 (master): English test and MOI are one document */);
  assert.strictEqual(mine.agentId, undefined, 'the Application Team has no Payments to the agent');
  // The other teams are told nothing new: no agent's name on a task (answer 68's rule for who sees it is agentShownTo).
  for (const u of ['bikram', 'sunita', 'chitwan']) {
    const c = await d.client(u);
    const list = (await c('GET', '/api/tasks')).json.tasks || [];
    assert.ok(list.every((x) => !(x.contact && x.contact.agent) && !x.agentId), u);
  }
  // Registrations waiting: Admin and the Manager are told the count; a team is refused.
  const w = await owner('GET', '/api/agent-requests/waiting');
  assert.deepStrictEqual([w.status, w.json.waiting, w.json.companies], [200, 1, [REQUEST.company]]);
  assert.ok(!('bank' in w.json) && !w.text.includes('passwordHash'));
  assert.strictEqual((await chief('GET', '/api/agent-requests/waiting')).status, 200);
  assert.strictEqual((await asha('GET', '/api/agent-requests/waiting')).status, 403);
  assert.ok([403, 404].includes((await (await d.client('agentowner'))('GET', '/api/agent-requests/waiting')).status), 'an agent is refused');
  // The invoice: View opens it in the browser, Download saves it.
  const pay = (await owner('GET', `/api/agents/${d.agent.id}/payments`)).json;
  const r = pay.requests.find((x) => /^Round 13 request$/i.test(x.note)); // answer 86: "Round 13 Request"
  const viewed = await owner('GET', `/api/agents/${d.agent.id}/payments/requests/${r.id}/invoice?open=1`);
  assert.strictEqual(viewed.status, 200);
  const login = await fetch(d.base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'owner', password: d.PASSWORD }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const head = async (q) => (await fetch(`${d.base}/api/agents/${d.agent.id}/payments/requests/${r.id}/invoice${q}`, { headers: { cookie } })).headers;
  assert.match((await head('?open=1')).get('content-disposition'), /^inline;/);
  assert.doesNotMatch((await head('?open=1')).get('content-security-policy'), /script/);
  assert.match((await head('')).get('content-disposition'), /^attachment;/);
  assert.strictEqual((await asha('GET', `/api/agents/${d.agent.id}/payments/requests/${r.id}/invoice?open=1`)).status, 403);
  // Paid and the payment, as the window saves them after its question: the agent's statement agrees.
  assert.strictEqual((await owner('POST', `/api/agents/${d.agent.id}/payments/requests/${r.id}`, { status: 'Paid', note: 'Bank transfer (made up)' })).status, 200);
  assert.strictEqual((await owner('POST', `/api/agents/${d.agent.id}/payments/paid`, { date: new Date().toISOString().slice(0, 10), amount: '700', currency: 'GBP', studentId: d.visa.id, note: 'Bank transfer (made up)' })).status, 200);
  const st = (await (await d.client('agentowner'))('GET', '/api/agent/earnings')).json;
  assert.ok(st.paid.some((p) => p.amount === 700 && p.studentId === d.visa.id), 'the agent sees the payment');
  assert.strictEqual(st.requests ? st.requests.find((x) => /^Round 13 request$/i.test(x.note)).status : st.students.find((s) => s.id === d.visa.id).request.status, 'Paid');
});

test('round 13: the morning in the browser at 1366 x 768, and nothing spills at 910 or 2040', { timeout: 300000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const d = await morning(t);
  const { launchOffline } = require('./helpers/offline-browser');
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const open = async (user, url, width = 1366) => {
    const ctx = await browser.newContext({ baseURL: d.base, viewport: { width, height: 768 }, deviceScaleFactor: 1 });
    assert.ok((await ctx.request.post('/api/login', { data: { username: user, password: d.PASSWORD } })).ok(), `${user} logs in`);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(d.base + url);
    await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(700);
    page.errors = errors;
    page.ctx = ctx;
    return page;
  };
  const spill = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  // Admin's Today: the registration line, the request with its courses and the agent.
  const p = await open('owner', '/today');
  await p.waitForSelector('#agRegLine', { timeout: 15000 });
  assert.match(await p.locator('#agRegLine').innerText(), /1 agent registration is waiting for approval[\s\S]*Everest Pathways \(made up\)/);
  assert.strictEqual(await p.locator('#agRegLine a.nr-go').getAttribute('href'), '/agents#agReqs');
  const row = p.locator('.tdx', { hasText: 'Apply to University of West London and 1 more' }).first();
  assert.match(await row.innerText(), new RegExp(`for the agent ${d.agent.name.replace(/[()]/g, '\\$&')}`));
  await row.locator('.tdx-head').click();
  await p.waitForSelector('.tdx.is-open .tdx-words');
  const words = await p.locator('.tdx.is-open .tdx-words').innerText();
  assert.match(words, /1\. BSc \(Hons\) Adult Nursing at University of West London\n2\. MSc Public Health at University of Greenwich/);
  assert.match(await p.locator('.tdx.is-open').innerText(), new RegExp(`Agent, ${d.agent.name.replace(/[()]/g, '\\$&')}`));
  if (axeSource) {
    await p.evaluate(axeSource);
    const r = await p.evaluate(() => axe.run({ include: [['#agRegLine'], ['.tdx.is-open']] }, { runOnly: { type: 'rule', values: ['color-contrast', 'link-name', 'nested-interactive'] } }));
    assert.deepStrictEqual(r.violations.map((v) => `${v.id}: ${v.nodes[0].target.join(' ')}`), []);
  }
  assert.ok(await spill(p) <= 0);
  // The payment request opens Payments to the agent, the waiting requests first.
  await row.locator('.tdx-head').click();
  await p.locator('.tdx-head', { hasText: 'Payment request from the agent' }).first().click();
  const link = p.locator('.tdx.is-open a.tdx-paylink');
  assert.strictEqual(await link.getAttribute('href'), `/agents?open=${d.agent.id}#agPay`);
  assert.deepStrictEqual(p.errors, []);
  await p.ctx.close();
  const a = await open('owner', `/agents?open=${d.agent.id}#agPay`);
  await a.waitForSelector('#agPay #agPayRequests', { timeout: 20000 });
  const order = await a.evaluate(() => { const hs = [...document.querySelectorAll('#agPay h4')].map((h) => h.textContent); return hs; });
  assert.match(order[0], /^Payment requests/, 'waiting requests come first');
  assert.match(await a.locator('button.ag-pay-waiting').innerText(), /^\d+ payment requests? waiting$/);
  assert.ok(await a.locator('#agPay a', { hasText: 'View' }).count() >= 1);
  assert.match(await a.locator('.pt-switch a[href="/agents"]').innerText(), /1 waiting/);
  // One registration: no tick box that does nothing.
  assert.strictEqual(await a.locator('#agReqs [data-role="pick"]').count(), 0);
  // Answer Paid: the payment is offered, ticked, and asked before both are saved.
  const li = a.locator('#agPay li[data-request]').first();
  await li.locator('button[data-act="edit"]').click();
  await li.locator('select[name="status"]').selectOption('Paid');
  assert.ok(await li.locator('input[name="alsoPaid"]').isChecked());
  assert.ok(await spill(a) <= 0);
  assert.deepStrictEqual(a.errors, []);
  await a.ctx.close();
  // The Manager reads the share with who changes it.
  const m = await open('chief', `/agents?open=${d.agent.id}`);
  await m.waitForSelector('.ag-share', { timeout: 20000 });
  assert.match(await m.locator('.ag-share').innerText(), /Only Admin sets or changes the commission share\./);
  await m.ctx.close();
  // The Application Team, once Admin has reassigned it: the courses, the agent and the documents received.
  const owner = await d.client('owner');
  const tk = (await owner('GET', '/api/tasks')).json.tasks.find((x) => x.studentId === d.id && x.asked);
  await owner('POST', `/api/cards/${d.id}/tasks/${tk.id}`, { handTo: 'application', reason: 'Please submit them.' });
  const s = await open('asha', '/today');
  await s.locator('.tdx-head', { hasText: 'Apply to University of West London and 1 more' }).first().click();
  const box = s.locator('.tdx.is-open');
  await box.waitFor();
  const text = await box.innerText();
  assert.match(text, /Courses the agent asked for/i);
  assert.match(text, /Course 2\s+MSc Public Health at University of Greenwich \(Postgraduate\)/);
  assert.match(text, /Documents\s+0 of 6 received/);
  assert.doesNotMatch(text, /University\s+Missing/);
  assert.ok(await spill(s) <= 0);
  await s.ctx.close();
  // Zoom: the page stays inside the window from 910 to 2040 CSS pixels wide.
  for (const width of [910, 2040]) {
    for (const url of ['/today', `/agents?open=${d.agent.id}#agPay`]) {
      const z = await open('owner', url, width);
      await z.waitForTimeout(800);
      assert.ok(await spill(z) <= 0, `${url} at ${width}`);
      await z.ctx.close();
    }
  }
});
