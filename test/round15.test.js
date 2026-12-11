// Round 15 (11 Dec 2026): where the agent portal (answers 88 to 95) meets account A's newest work on master (answers 83 to 87, wave 81).
//  1. Answer 85 on the agent's own upload: the same file as another of the student's documents the agent sees is asked about (409
//     "same-file", saved with &confirm=1 and an Activity line), never a block, and never compared with a Payment, CAS or Visa document;
//     review 7's `at` holds for the agent too (a file changed meanwhile is not replaced by mistake). The agent removes nothing (answer 83
//     kept stricter for agents); NIEC's teams see the agent's upload and remove it.
//  2. Answer 86 on what an agent and Business Development save: the agent's note with Add student and BD's contact log (the
//     registration form is left as typed until the owner decides: a question in the round's report).
//  3. Answer 84 on an agent's student: after a deferral with the application kept, the agent's Dashboard splits the student's work
//     between the two intakes as a branch's does, the documents are not asked again (card, steps, Waiting on you), the card says where
//     the student was deferred from; the Offer Letter (NIEC's) is never counted as a document the agent sends; "With NIEC" reads the
//     application All Students holds (answer 68.4) as the Universities list does.
//  4. Wave 81 on the agent's and BD's pages: a card tab chosen with Enter keeps the keyboard; "Upload documents" hands it to the
//     documents; Escape in BD's contact log, Admin's "Payments to the agent" and the agent's parts (share, account manager, bank) closes
//     that box only and gives the keyboard back to its button.
// Made-up demo data only. The browser part needs Playwright.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { agentDemo } = require('./helpers/agent-demo');

const ROOT = path.join(__dirname, '..');
const DASHES = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`); // the en and em dash, never written here
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: skipped below */ }

const MAYA = 'row-demo0191'; // Himal Education Hub (demo): Jan 2027, Application Stage
const SANDIP = 'row-demo0231'; // Himal's, CAS Stage
const NABIN = 'row-demo0116'; // Himal's, Sep 2026, Visa Issued (an application, an offer and the visa saved)
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const PDF2 = Buffer.from('%PDF-1.4\n% round 15, another made-up file\n%%EOF\n');
const PDF3 = Buffer.from('%PDF-1.4\n% round 15, a third made-up file\n%%EOF\n');

async function cookieOf(base, username, password) {
  const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  assert.strictEqual(res.status, 200, `${username} logs in`);
  return res.headers.get('set-cookie').split(';')[0];
}
const upload = (base, cookie, id, key, bytes, extra = '') => fetch(`${base}/api/cards/${id}/files/${key}?ext=.pdf${extra}`, { method: 'POST', headers: { cookie, 'content-type': 'application/octet-stream' }, body: bytes })
  .then(async (r) => ({ status: r.status, json: await r.json().catch(() => ({})) }));

test('round 15 (1): answer 85 and answer 83 on the agent\'s uploads', { timeout: 180000 }, async (t) => {
  const d = await agentDemo(t, { bd: false });
  const ao = await cookieOf(d.base, 'agentowner', d.PASSWORD);
  const am = await cookieOf(d.base, 'agentmember', d.PASSWORD);
  const owner = await d.client('owner');
  // The same file as the Passport, sent as the Curriculum Vitae: asked first, saved when the agent says so.
  assert.strictEqual((await upload(d.base, ao, MAYA, 'passport', PDF)).status, 200);
  const same = await upload(d.base, ao, MAYA, 'curriculum-vitae', PDF);
  assert.strictEqual(same.status, 409, 'the agent is asked, as NIEC\'s teams are');
  assert.strictEqual(same.json.warning, 'same-file');
  assert.strictEqual(same.json.other, 'Passport');
  const card = async () => (await owner('GET', `/api/cards/${MAYA}`)).json;
  assert.ok(!(await card()).documents.some((x) => x.key === 'curriculum-vitae'), 'nothing saved before the agent says so');
  assert.strictEqual((await upload(d.base, ao, MAYA, 'curriculum-vitae', PDF, '&confirm=1')).status, 200, 'Upload anyway');
  assert.ok((await card()).documents.some((x) => x.key === 'curriculum-vitae'));
  const log = (await owner('GET', '/api/activity?q=matched')).json;
  assert.match(JSON.stringify(log), /uploaded although it matched Passport/);
  // Never compared with a document the agent does not see (answer 94.3): NIEC's payment receipt, sent again by the agent as a passport.
  assert.strictEqual((await upload(d.base, await cookieOf(d.base, 'owner', d.PASSWORD), SANDIP, 'payment-receipt-1st-installment', PDF2)).status, 200);
  const hidden = await upload(d.base, ao, SANDIP, 'passport', PDF2);
  assert.strictEqual(hidden.status, 200, 'no word of a Payment, CAS or Visa document reaches the agent');
  // Review 7's `at`: the member replaced the owner's Statement of Purpose meanwhile; the owner's page still shows the old one.
  const first = await upload(d.base, ao, MAYA, 'statement-of-purpose', PDF3);
  assert.strictEqual(first.status, 200);
  const seenAt = first.json.document.uploadedAt;
  await new Promise((r) => setTimeout(r, 15));
  assert.strictEqual((await upload(d.base, am, MAYA, 'statement-of-purpose', Buffer.from('%PDF-1.4\n% the member\'s\n%%EOF\n'), `&slot=1&at=${encodeURIComponent(seenAt)}`)).status, 200);
  const stale = await upload(d.base, ao, MAYA, 'statement-of-purpose', Buffer.from('%PDF-1.4\n% the owner\'s late one\n%%EOF\n'), `&slot=1&at=${encodeURIComponent(seenAt)}`);
  assert.strictEqual(stale.status, 409, 'a file changed meanwhile is not replaced by mistake');
  // Answer 83: the agent removes nothing; Admin removes the agent's upload.
  const gone = await fetch(`${d.base}/api/cards/${MAYA}/files/passport/remove?slot=1`, { method: 'POST', headers: { cookie: ao, 'content-type': 'application/json' }, body: '{}' });
  assert.strictEqual(gone.status, 403);
  assert.ok((await card()).documents.some((x) => x.key === 'passport' && /Himal Education Hub/.test(x.uploadedBy)), 'NIEC sees the agent\'s upload');
  const removed = await owner('POST', `/api/cards/${MAYA}/files/passport/remove?slot=1`, {});
  assert.strictEqual(removed.status, 200, removed.text);
  assert.ok(!(await card()).documents.some((x) => x.key === 'passport'));
});

test('round 15 (2): answer 86 on what an agent and Business Development save', { timeout: 180000 }, async (t) => {
  const d = await agentDemo(t, { bd: true });
  // The agent's note with Add student, as a team's note.
  const ag = await d.client('agentowner');
  const add = await ag('POST', '/api/agent/students', { fields: { 'FIRST NAME': 'round', 'LAST NAME': 'fifteen', EMAIL: 'Round.Fifteen@example.com' }, note: 'she wants london in january' });
  assert.strictEqual(add.status, 200, add.text);
  const owner = await d.client('owner');
  const c = (await owner('GET', `/api/cards/${add.json.id}`)).json;
  assert.strictEqual(c.student.row.EMAIL, 'round.fifteen@example.com', 'an email is never given capitals');
  assert.ok(c.card.notes.some((n) => n.text === 'She wants london in January'), c.card.notes.map((n) => n.text).join(' | '));
  // Business Development's contact log: what was said and the next step as notes; the type and days untouched.
  const bd = await d.client('bd');
  const today = new Date(Date.now() + 5.75 * 3600000).toISOString().slice(0, 10);
  const w = await bd('POST', `/api/bd/agents/${d.agent.id}/contacts`, { type: 'Call', date: today, said: 'talked about the january intake and ielts', next: 'send uwl list', nextDate: '' });
  assert.strictEqual(w.status, 200, w.text);
  assert.strictEqual(w.json.contact.said, 'Talked about the January intake and IELTS');
  assert.strictEqual(w.json.contact.next, 'Send UWL List');
  const e = await bd('POST', `/api/bd/agents/${d.agent.id}/contacts/${w.json.contact.id}`, { type: 'Visit', date: today, said: 'visited the office in pokhara', next: '', nextDate: '' });
  assert.strictEqual(e.json.contact.said, 'Visited the office in pokhara');
});

test('round 15 (3): answer 84 on an agent\'s student: a deferral keeps its progress on the agent\'s pages', { timeout: 180000 }, async (t) => {
  const d = await agentDemo(t, { bd: false });
  const owner = await d.client('owner');
  const ag = await d.client('agentowner');
  const intakeOf = (dash, name) => dash.branch.intakes.find((i) => i.name === name).m;
  const before = (await ag('GET', '/api/my-dashboard')).json;
  const sep = intakeOf(before, 'Sep Intake 2026');
  const jan = intakeOf(before, 'Jan Intake 2027');
  const q = (await owner('GET', `/api/cards/${NABIN}/defer`)).json;
  assert.ok(q.application, 'Nabin has an application');
  const moved = await owner('POST', `/api/cards/${NABIN}/defer`, { from: q.from.id, to: q.next });
  assert.strictEqual(moved.status, 200, moved.text);
  // The Dashboard: the visa stays with September (deferred out); January gains one student deferred in, and no visa it did not get.
  const after = (await ag('GET', '/api/my-dashboard')).json;
  const sep2 = intakeOf(after, 'Sep Intake 2026');
  const jan2 = intakeOf(after, 'Jan Intake 2027');
  assert.deepStrictEqual([sep2.visas, sep2.offers, sep2.deferredOut], [sep.visas, sep.offers, 1], 'September keeps what was done there');
  assert.deepStrictEqual([jan2.students, jan2.deferredIn, jan2.newStudents, jan2.visas, jan2.offers], [jan.students + 1, 1, jan.newStudents, jan.visas, jan.offers], 'January counts the student, not September\'s work');
  // A branch's Dashboard does the same (portal-api.js movedOf): the agent's now agrees with it.
  assert.match(read('student-details/agent-shared.js'), /moved: portal\.movedOf\(c\)/);
  // The card: no documents asked again; where the student came from; the steps of NIEC's work kept.
  const card = (await ag('GET', `/api/cards/${NABIN}`)).json;
  assert.strictEqual(card.student.stage, 'Application Stage');
  assert.strictEqual(card.agentSteps.docsAsked, false, 'the application was made already');
  assert.deepStrictEqual(card.deferral, { from: 'Sep Intake 2026', to: 'Jan Intake 2027', on: card.deferral.on });
  assert.ok(card.steps.visa && card.steps.paid, 'the steps keep the saved events');
  const today = (await ag('GET', '/api/today')).json;
  assert.ok(!today.waitingOnYou.students.some((s) => s.id === NABIN && s.docs.length), 'Waiting on you asks no documents of Nabin');
  // Maya (Application Stage, not deferred) is still asked.
  assert.strictEqual((await ag('GET', `/api/cards/${MAYA}`)).json.agentSteps.docsAsked, true);
});

test('round 15: the code carries the fixes', () => {
  const page = read('student-details/student-page.js');
  assert.match(page, /b\.addEventListener\('click', \(e\) => selectTab\(t, \{ focus: e\.detail === 0 \}\)\);/);
  assert.match(page, /if \(data\.can && data\.can\.agent\) return typesOf\(tab\)\.filter\(\(t\) => t\.required && docDue\(t\) && !docOf\(t\.key\)\)\.length;/);
  assert.match(read('student-details/agent-portal.js'), /studentFiles\.sameAs\(f\.row\._id, key, bytes, AGENT_DOC_TABS\)/);
  assert.match(read('student-details/bd-api.js'), /said: TextCase\.note\(said\)/);
  for (const f of ['test/round15.test.js', 'student-details/agent-admin.js', 'student-details/agent-pay-admin.js', 'student-details/bd-health.js', 'student-details/agent-shared.js']) assert.ok(!DASHES.test(read(f)), `${f}: no long dashes`);
});

test('round 15 (4): the pages, by keyboard and with the wrong document', { timeout: 300000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const d = await agentDemo(t, { bd: true });
  const { launchOffline } = require('./helpers/offline-browser');
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const open = async (user, url) => {
    const ctx = await browser.newContext({ baseURL: d.base, viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
    assert.ok((await ctx.request.post('/api/login', { data: { username: user, password: d.PASSWORD } })).ok(), `${user} logs in`);
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) page.errors.push(e.message); });
    await page.goto(url);
    return page;
  };
  const focused = (page) => page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName} ${(a.innerText || '').trim().split('\n')[0]}` : ''; });
  const shots = path.join(ROOT, 'qa-shots', 'round15');
  const shoot = process.env.ROUND15_SHOTS === '1' ? (page, name) => { fs.mkdirSync(shots, { recursive: true }); return page.screenshot({ path: path.join(shots, name) }); } : async () => {};

  // The agent's card: Enter on a tab keeps the keyboard there; "Upload documents" hands it to the documents.
  let page = await open('agentowner', `/student?id=${MAYA}`);
  await page.waitForSelector('#sc-tab-application');
  await page.locator('#sc-tab-application').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.strictEqual(await page.evaluate(() => document.activeElement && document.activeElement.id), 'sc-tab-application', 'the tab keeps the keyboard');
  await page.locator('#sc-tab-profile').focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Upload documents', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.match(await focused(page), /^BUTTON (Upload|Add or replace|View)$/, 'the keyboard goes on to the documents');
  // Answer 85: an MOI sent as the Statement of Purpose is asked about (warn, never block); "Choose another file" saves nothing.
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'r15-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const moi = path.join(tmp, 'moi.pdf');
  fs.writeFileSync(moi, pdfSaying('To whom it may concern. This is to certify that Ms Made Up was a regular student of Bachelor of Business Studies at Example Campus, Example University, from 2019 to 2023. The medium of instruction for the entire programme was English.'));
  await page.locator('.lg-docs .nc-doc', { hasText: 'Statement of Purpose' }).getByRole('button', { name: 'Upload' }).click();
  const win = page.locator('dialog.p-dialog[open]').first();
  await win.locator('input[type="file"]').setInputFiles(moi);
  await win.locator('.lg-file-size', { hasText: /KB|MB/ }).waitFor();
  await win.getByRole('button', { name: 'Upload', exact: true }).click();
  const q = page.locator('dialog.ui-dialog[open]');
  await q.waitFor();
  assert.strictEqual((await q.locator('#ui-dialog-title').textContent()).trim(), 'Check the document');
  assert.match(await q.locator('#ui-dialog-text').textContent(), /This looks like a Medium of Instruction letter\b.*not a Statement of Purpose\./);
  await shoot(page, 'agent-wrong-document-1366.png');
  await q.getByRole('button', { name: 'Choose another file' }).click();
  await q.waitFor({ state: 'detached' });
  await page.keyboard.press('Escape');
  const ag = await d.client('agentowner');
  assert.ok(!(await ag('GET', `/api/cards/${MAYA}`)).json.documents.some((x) => x.key === 'statement-of-purpose'), 'nothing saved');
  // No Remove for the agent anywhere on the card (answer 83 kept stricter).
  assert.strictEqual(await page.locator('.nc-doc-change').count(), 0);
  assert.deepStrictEqual(page.errors, []);
  await page.context().close();

  // Sandip (CAS Stage, an offer saved): the Application tab counts only the documents the agent sends ("0 of 6"), never the Offer Letter.
  page = await open('agentowner', `/student?id=${SANDIP}`);
  await page.waitForSelector('#sc-tab-application');
  assert.match(await page.locator('#sc-tab-application').innerText(), /6 documents not on file/);
  await page.locator('#sc-tab-application').click();
  await page.waitForSelector('.lg-docs');
  assert.doesNotMatch(await page.locator('.lg-docs .nc-doc', { hasText: /^Offer Letter/ }).first().innerText().catch(() => ''), /Not sent yet/);
  // "With NIEC": the application and offer saved on All Students (answer 68.4) are ticked, as the Universities list shows them.
  const done = await page.locator('.sc-agent-niec-step.is-done').allInnerTexts();
  assert.ok(done.includes('Application submitted') && done.includes('Offer received'), done.join(' | '));
  assert.doesNotMatch(await page.locator('.sc-agent-niec').innerText(), /NIEC submits the application/);
  await shoot(page, 'agent-card-application-1366.png');
  await page.context().close();

  // Business Development's contact log: Escape closes the form and gives the keyboard back to "Add a contact".
  page = await open('bd', `/bd/agent?id=${d.agent.id}`);
  const addContact = page.getByRole('button', { name: 'Add a contact', exact: true });
  await addContact.waitFor();
  await addContact.focus();
  await page.keyboard.press('Enter');
  await page.locator('form.bd-cform').waitFor();
  await page.keyboard.press('Escape');
  assert.strictEqual(await page.locator('form.bd-cform').count(), 0);
  assert.strictEqual(await focused(page), 'BUTTON Add a contact');
  await shoot(page, 'bd-agent-page-1366.png');
  await page.context().close();

  // Admin's Partners > Agents, the agent opened: "Add a payment", "Answer" and each part's Edit close with Escape, the panel stays open.
  // Answer 87 (design B): the agent opens as its own page (Overview holds its payments, share, contact and bank details).
  page = await open('owner', '/agents');
  await page.locator('.pa-table tbody tr', { hasText: d.agent.name }).first().click();
  const panel = page.locator('.bp-sheet-wrap.is-page:not([hidden])');
  await panel.waitFor();
  await panel.locator('.ag-pay').waitFor();
  await page.waitForTimeout(700); // the panel's slide in
  await shoot(page, 'admin-agent-panel-1366.png');
  for (const name of ['Add a payment', 'Answer']) {
    const b = panel.getByRole('button', { name, exact: true }).first();
    await b.scrollIntoViewIfNeeded();
    await b.focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    assert.ok(await panel.isVisible(), `${name}: the agent's page stays open`);
    assert.strictEqual(await focused(page), `BUTTON ${name}`, `${name}: the keyboard is back on its button`);
  }
  for (const part of ['.ag-share', '.ag-niec-contact', '.agp-bank']) {
    const b = panel.locator(part).getByRole('button', { name: /^(Edit|Add bank details|Set the account manager)$/ });
    await b.scrollIntoViewIfNeeded();
    await b.focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    assert.ok(await panel.locator(`${part} input`).first().evaluate((i) => i === document.activeElement), `${part}: its box opened`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    assert.ok(await panel.isVisible(), `${part}: Escape closes the box, not the agent`);
    assert.match(await focused(page), /^BUTTON (Edit|Add bank details|Set the account manager)$/, `${part}: the keyboard is back on its button`);
  }
  assert.deepStrictEqual(page.errors, []);
  await page.context().close();
});

// A real one-page PDF whose page says `words` (as test/answer-85.test.js), so the page's PDF reader reads its text.
function pdfSaying(words) {
  const esc = (s) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const lines = words.match(/.{1,80}(\s|$)/g).map((l, i) => `BT /F1 11 Tf 40 ${780 - i * 16} Td (${esc(l.trim())}) Tj ET`).join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(lines)} >>\nstream\n${lines}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const at = [];
  objs.forEach((o, i) => { at.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
