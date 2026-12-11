// Answer 83 (the owner, 10 Dec 2026): an agent registers with its company legal name, its bank details, its logo and its business
// registration certificate. Checked with real requests against a demo server:
//   1. The form refuses a registration missing any required box or file, a file that is not what it says (a ".png" that is text), files
//      over 2 MB (logo) or 5 MB (certificate), a form larger than both, a bad account number and a bad SWIFT / BIC code.
//   2. A good registration keeps the account number sealed (sealed:v1; the number as typed is nowhere in the data folder's JSON), the two
//      files in agent-registrations/<id>/ (never sent by the web server as a file), Admin and the Manager see them, nobody else does.
//   3. Approve moves the bank details and a copy of the logo and the certificate to the agent; the logo shows on Partners > Agents.
//      Refuse keeps them with the request.
//   4. Rights: Admin and the Manager see the account number open and change it, upload a new logo or certificate (the old one kept);
//      every team gets 403; the agent's owner sees its own, the account number masked, read only; a team member and a logged-out
//      visitor get nothing. 5. Activity: every change and upload, never the account number; looking is not written.
//   6. In the browser: a bank name or a file name with HTML in it is shown as text in the requests box and the agent's panel.
// Made-up companies, people, banks and files only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const { REG_EXTRA, LOGO, CERT, b64 } = require('./helpers/agent-reg');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const ACCOUNT = '0011 2233 4455';

async function demoServer(t) {
  const root = tempDir('niec-agent-83-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const agent = demo.agents[0];
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  const users = [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true }), person('agentmember', 'agent', [], { agent: agent.id, agentOwner: false })];
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  write('users.json', { users });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: 'off', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  let ip = 0;
  const call = (box) => async (method, url, body, raw) => {
    ip += 1; // each request from its own made-up address, so the per-address limit of the public page is not what is tested
    const headers = { 'content-type': raw ? 'application/octet-stream' : 'application/json', 'x-forwarded-for': `10.83.${Math.floor(ip / 250)}.${ip % 250}`, ...(box.cookie ? { cookie: box.cookie } : {}) };
    const res = await fetch(base + url, { method, redirect: 'manual', headers, body: raw || (body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))) });
    const set = res.headers.get('set-cookie');
    if (set) box.cookie = set.split(';')[0];
    const buf = Buffer.from(await res.arrayBuffer());
    const text = buf.toString('utf8');
    let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: res.status, json, text, buf, type: res.headers.get('content-type') || '', location: res.headers.get('location') };
  };
  const anon = call({});
  const client = async (username) => { const c = call({}); c.login = await c('POST', '/api/login', { username, password: PASSWORD }); assert.strictEqual(c.login.status, 200, username); return c; };
  return { anon, client, dir, agent, base, call };
}

let n = 0;
const form = (extra = {}) => {
  n += 1;
  return { company: `Made Up Agency ${n} Pvt Ltd (test)`, owner: `Ram Made Up ${n}`, email: `ram${n}@example.com`, phone: '+977 9800012345', place: 'Kathmandu, Nepal', address: 'Street 1, Kathmandu', website: '', username: `madeup83x${n}`, password: 'Long-River-Pass-77', password2: 'Long-River-Pass-77', ...REG_EXTRA, ...extra };
};
const fileOf = (name, buf, type = 'image/png') => ({ name, data: `data:${type};base64,${b64(buf)}` });
const big = (head, size) => { const b = Buffer.alloc(size, 0x41); head.copy(b); return b; };
const allJson = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.json') || f.endsWith('.jsonl')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const requestOf = async (admin, username) => (await admin('GET', '/api/agent-requests')).json.requests.find((r) => r.username === username);

test('1. the registration form refuses what is missing or wrong, files by what they are, and sizes', async (t) => {
  const { anon } = await demoServer(t);
  const refused = async (extra, re, status = 400) => {
    const r = await anon('POST', '/api/agent-register', form(extra));
    assert.strictEqual(r.status, status, `${JSON.stringify(Object.keys(extra))}: ${r.text.slice(0, 200)}`);
    if (re) assert.match(r.json.error, re);
  };
  await refused({ company: '' }, /legal name/);
  for (const [k, re] of [['holder', /holder/], ['bank', /bank's name/], ['branch', /branch/], ['account', /account number/]]) await refused({ bank: { ...REG_EXTRA.bank, [k]: '' } }, re);
  await refused({ bank: undefined }, /holder/);
  await refused({ bank: { ...REG_EXTRA.bank, account: '0011-2233-4455' } }, /digits, letters and spaces, 6 to 34/);
  await refused({ bank: { ...REG_EXTRA.bank, account: '123 4' } }, /6 to 34/);
  await refused({ bank: { ...REG_EXTRA.bank, account: '1'.repeat(35) } }, /6 to 34/);
  await refused({ bank: { ...REG_EXTRA.bank, swift: 'ABC' } }, /SWIFT/);
  await refused({ logo: undefined }, /company logo/);
  await refused({ certificate: undefined }, /certificate/);
  // A ".png" that is really text, a PDF given as the logo, a WEBP-named text as the certificate.
  await refused({ logo: fileOf('logo.png', Buffer.from('this is only text, not a picture at all')) }, /PNG, JPG or WEBP/);
  await refused({ logo: fileOf('logo.png', CERT, 'application/pdf') }, /PNG, JPG or WEBP/);
  await refused({ certificate: fileOf('cert.pdf', Buffer.from('<html><script>alert(1)</script></html>'), 'application/pdf') }, /PDF, JPG or PNG/);
  // Too large: a logo just over 2 MB, a certificate just over 5 MB (real headers, so only the size is wrong).
  await refused({ logo: fileOf('logo.png', big(LOGO, 2 * 1024 * 1024 + 10)) }, /larger than 2 MB/);
  await refused({ certificate: fileOf('cert.pdf', big(CERT, 5 * 1024 * 1024 + 10), 'application/pdf') }, /larger than 5 MB/);
  // A form larger than both files together is refused before it is read.
  const huge = await anon('POST', '/api/agent-register', JSON.stringify({ ...form(), pad: 'x'.repeat(10 * 1024 * 1024) }));
  assert.strictEqual(huge.status, 413);
  // The honeypot still answers "ok" and keeps nothing; the good form passes.
  assert.strictEqual((await anon('POST', '/api/agent-register', form({ homepage: 'spam' }))).status, 200);
  assert.strictEqual((await anon('POST', '/api/agent-register', form())).status, 200);
  // The page says "Company legal name" and asks for the bank details and both documents.
  const page = await anon('GET', '/agent-register');
  assert.strictEqual(page.status, 200);
  ['Company legal name', 'As on your business registration certificate.', 'Bank details', 'NIEC pays your commission to this account.', 'Account holder name', 'SWIFT / BIC code', 'Company logo', 'Business registration certificate'].forEach((w) => assert.ok(page.text.includes(w), w));
});

test('2 and 3. the account number is sealed; Admin and the Manager see what was sent; Approve moves it to the agent; Refuse keeps it', async (t) => {
  const { anon, client, dir } = await demoServer(t);
  const good = form({ logo: fileOf('<b>logo</b>.png', LOGO) });
  assert.strictEqual((await anon('POST', '/api/agent-register', good)).status, 200);
  const stored = fs.readFileSync(path.join(dir, 'agent-requests.json'), 'utf8');
  assert.ok(stored.includes('sealed:v1:'), 'the account number is sealed');
  assert.ok(!stored.includes(ACCOUNT) && !stored.includes(ACCOUNT.replace(/ /g, '')), 'the number as typed is not in the file');
  const owner = await client('owner');
  const r = await requestOf(owner, good.username);
  assert.ok(fs.existsSync(path.join(dir, 'agent-registrations', r.id, 'logo.png')) && fs.existsSync(path.join(dir, 'agent-registrations', r.id, 'certificate.pdf')));
  assert.strictEqual(r.bank.account, ACCOUNT, 'Admin sees the account number open');
  assert.strictEqual(r.bank.holder, REG_EXTRA.bank.holder);
  assert.strictEqual(r.files.logo.name, '<b>logo<b>.png', 'kept to show, without a slash');
  const logo = await owner('GET', `/api/agent-requests/${r.id}/files/logo`);
  assert.strictEqual(logo.status, 200);
  assert.ok(logo.buf.equals(LOGO) && /^image\/png/.test(logo.type));
  assert.ok((await owner('GET', `/api/agent-requests/${r.id}/files/certificate?download=1`)).buf.equals(CERT));
  const chief = await client('chief');
  assert.strictEqual((await requestOf(chief, good.username)).bank.account, ACCOUNT, 'the Manager too');
  // Never a file the web server sends from a folder.
  for (const url of [`/agent-registrations/${r.id}/logo.png`, `/student-details/agent-registrations/${r.id}/logo.png`, `/../agent-registrations/${r.id}/logo.png`]) assert.ok(!(await anon('GET', url)).buf.equals(LOGO), url);
  // Approve: the agent has the bank details (sealed), the logo and the certificate; the request keeps no bank details.
  const ok = await owner('POST', `/api/agent-requests/${r.id}/approve`, {});
  assert.strictEqual(ok.status, 200, ok.text);
  const agentId = ok.json.agent.id;
  const docsFile = fs.readFileSync(path.join(dir, 'agent-docs', agentId, 'docs.json'), 'utf8');
  assert.ok(docsFile.includes('sealed:v1:') && !docsFile.includes(ACCOUNT));
  assert.ok(!JSON.parse(fs.readFileSync(path.join(dir, 'agent-requests.json'), 'utf8')).requests.find((x) => x.id === r.id).bank, 'moved, not kept twice');
  const papers = await owner('GET', `/api/agents/${agentId}/papers`);
  assert.strictEqual(papers.json.bank.account, ACCOUNT);
  assert.strictEqual(papers.json.logos.length, 1);
  assert.strictEqual(papers.json.certificates.length, 1);
  const logos = await owner('GET', '/api/agent-papers/logos');
  assert.ok(logos.json.logos[agentId], 'the logo shows on Partners > Agents');
  assert.ok((await owner('GET', `/api/agents/${agentId}/papers/logo/${logos.json.logos[agentId]}`)).buf.equals(LOGO));
  assert.ok((await owner('GET', `/api/agents/${agentId}/papers/certificate`)).buf.equals(CERT));
  // Refuse: the files and the bank details stay with the request; Admin still sees what was sent.
  const bad = form();
  await anon('POST', '/api/agent-register', bad);
  const r2 = await requestOf(owner, bad.username);
  assert.strictEqual((await owner('POST', `/api/agent-requests/${r2.id}/refuse`, { reason: 'Not a real company' })).status, 200);
  const after = await requestOf(owner, bad.username);
  assert.strictEqual(after.status, 'refused');
  assert.strictEqual(after.bank.account, ACCOUNT);
  assert.ok((await owner('GET', `/api/agent-requests/${r2.id}/files/logo`)).buf.equals(LOGO));
  assert.ok(fs.existsSync(path.join(dir, 'agent-registrations', r2.id, 'certificate.pdf')));
  // Nowhere in the data folder's JSON is the account number as typed (Activity included).
  assert.ok(!allJson(dir).includes(ACCOUNT));
});

test('4 and 5. who sees and changes an agent\'s bank details and documents, and Activity', async (t) => {
  const { anon, client, dir, agent } = await demoServer(t);
  const owner = await client('owner');
  // Admin adds the bank details and a logo and a certificate on the agent.
  const set = await owner('POST', `/api/agents/${agent.id}/papers/bank`, { bank: { holder: 'Made Up Holder', bank: '<img src=x onerror=alert(1)> Bank', branch: 'Lakeside', account: '1234 5678 9012', swift: 'DEMONPKA' } });
  assert.strictEqual(set.status, 200, set.text);
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/papers/bank`, { bank: { holder: 'X Y', bank: 'B', branch: 'C', account: '12' } })).status, 400);
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/papers/logo?name=first.png`, undefined, LOGO)).status, 200);
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/papers/logo?name=fake.png`, undefined, Buffer.from('plain text pretending to be a png file'))).status, 400);
  assert.strictEqual((await owner('POST', `/api/agents/${agent.id}/papers/certificate?name=cert.pdf`, undefined, CERT)).status, 200);
  // The Manager changes them too; the old logo is kept with its date.
  const chief = await client('chief');
  assert.strictEqual((await chief('POST', `/api/agents/${agent.id}/papers/bank`, { bank: { holder: 'Made Up Holder', bank: 'Made Up Bank', branch: 'Lakeside', account: '1234 5678 9999', swift: '' } })).status, 200);
  assert.strictEqual((await chief('POST', `/api/agents/${agent.id}/papers/logo?name=second.png`, undefined, LOGO)).status, 200);
  const seen = await chief('GET', `/api/agents/${agent.id}/papers`);
  assert.strictEqual(seen.json.bank.account, '1234 5678 9999');
  assert.deepStrictEqual(seen.json.logos.map((f) => f.name), ['second.png', 'first.png'], 'newest first, the old one kept');
  // Every team: refused on the server.
  for (const who of ['asha', 'bikram', 'sunita', 'chitwan']) {
    const c = await client(who);
    for (const url of [`/api/agents/${agent.id}/papers`, `/api/agents/${agent.id}/papers/logo`, `/api/agents/${agent.id}/papers/certificate`, '/api/agent-papers/logos', '/api/agent-requests']) {
      const res = await c('GET', url);
      assert.ok([403, 404].includes(res.status), `${who} ${url}: ${res.status}`);
      assert.ok(!res.text.includes('9999') && !res.buf.equals(LOGO), `${who} ${url} gets nothing`);
    }
    assert.ok([403, 404].includes((await c('POST', `/api/agents/${agent.id}/papers/bank`, { bank: { holder: 'Hacker', bank: 'B', branch: 'C', account: '999999999' } })).status));
  }
  // The agent's owner: its own, masked, read only.
  const ao = await client('agentowner');
  const mine = await ao('GET', '/api/agent/company');
  assert.strictEqual(mine.status, 200, mine.text);
  assert.strictEqual(mine.json.bank.account, '•••• 9999');
  assert.ok(!mine.text.includes('1234 5678') && !mine.text.includes('123456789999') && !mine.text.includes('sealed'), 'never the whole number');
  assert.strictEqual(mine.json.logo.name, 'second.png');
  assert.ok((await ao('GET', '/api/agent/company/logo')).buf.equals(LOGO));
  assert.ok((await ao('GET', '/api/agent/company/certificate')).buf.equals(CERT));
  assert.strictEqual((await ao('POST', '/api/agent/company', { bank: { account: '1111111111' } })).status, 405);
  for (const url of [`/api/agents/${agent.id}/papers`, `/api/agents/${agent.id}/papers/logo`]) assert.ok([403, 404].includes((await ao('GET', url)).status), url);
  assert.ok([403, 404].includes((await ao('POST', `/api/agents/${agent.id}/papers/bank`, { bank: { holder: 'Agent Owner', bank: 'B', branch: 'C', account: '111111111' } })).status));
  // A team member: nothing.
  const am = await client('agentmember');
  for (const url of ['/api/agent/company', '/api/agent/company/logo', '/api/agent/company/certificate']) {
    const res = await am('GET', url);
    assert.strictEqual(res.status, 403, url);
    assert.ok(!res.text.includes('9999') && !res.buf.equals(LOGO));
  }
  // Logged out: nothing.
  for (const url of ['/api/agent/company', `/api/agents/${agent.id}/papers`, `/api/agents/${agent.id}/papers/logo`, '/api/agent-papers/logos']) {
    const res = await anon('GET', url);
    assert.ok([401, 302, 403].includes(res.status), `${url}: ${res.status}`);
    assert.ok(!res.text.includes('9999') && !res.buf.equals(LOGO));
  }
  // Activity: each change and upload, never the account number; looking is not written.
  const lines = fs.readFileSync(path.join(dir, 'activity.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const ours = lines.filter((e) => /bank details|company logo|registration certificate/.test(JSON.stringify(e.changes || '')));
  assert.ok(ours.some((e) => /bank details added/.test(JSON.stringify(e.changes))));
  assert.ok(ours.some((e) => /bank details changed.*the account number/.test(JSON.stringify(e.changes))));
  assert.strictEqual(ours.filter((e) => /uploaded a new company logo/.test(JSON.stringify(e.changes))).length, 2);
  assert.strictEqual(ours.filter((e) => /uploaded a new business registration certificate/.test(JSON.stringify(e.changes))).length, 1);
  assert.strictEqual(ours.length, 5, 'two bank saves and three uploads, and nothing for looking');
  const all = lines.map((l) => JSON.stringify(l)).join('\n');
  assert.ok(!all.includes('1234 5678') && !all.includes('123456789'), 'never the account number');
});

test('6. a bank name or a file name with HTML is shown as text in the requests box and on the agent\'s panel', { timeout: 180000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  const { anon, client, base } = await demoServer(t);
  const evil = '<img src=x id=pwn1 onerror="window.__pwn=1">';
  const evilBank = require('../shared/text-case').proper(`${evil} Bank`, 'title'); // answer 96.2: saved in proper capitals, still only text
  const reg = form({ bank: { ...REG_EXTRA.bank, holder: `${evil} Holder`, bank: `${evil} Bank` }, logo: fileOf(`${evil}.png`, LOGO), certificate: fileOf('<script>window.__pwn=2</script>.pdf', CERT, 'application/pdf') });
  assert.strictEqual((await anon('POST', '/api/agent-register', reg)).status, 200);
  const { launchOffline } = require('./helpers/offline-browser');
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const owner = await client('owner');
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
  assert.ok((await ctx.request.post('/api/login', { data: { username: 'owner', password: PASSWORD } })).ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
  await page.goto(`${base}/agents`);
  await page.waitForSelector('.ag-request .agp-kv', { timeout: 30000 });
  const box = await page.evaluate(() => ({ pwn: window.__pwn || 0, img: Boolean(document.getElementById('pwn1')), text: document.querySelector('.ag-request').textContent }));
  assert.strictEqual(box.pwn, 0);
  assert.strictEqual(box.img, false, 'no element made from the bank name');
  assert.ok(box.text.includes(evilBank) && box.text.includes(`${evil}.png`), 'shown as text');
  // Approve, then open the agent's panel: the same, as text.
  const r = await requestOf(owner, reg.username);
  const ok = await owner('POST', `/api/agent-requests/${r.id}/approve`, {});
  assert.strictEqual(ok.status, 200);
  await page.goto(`${base}/agents`);
  await page.waitForSelector('#list', { timeout: 30000 });
  await page.evaluate((name) => { const row = [...document.querySelectorAll('#list *')].find((e) => e.textContent.trim().toLowerCase() === name); if (row) row.click(); }, reg.company.toLowerCase()); // answer 86: the name in proper capitals
  await page.waitForSelector('.agp-bank .agp-kv', { timeout: 30000 });
  const panel = await page.evaluate(() => ({ pwn: window.__pwn || 0, img: Boolean(document.getElementById('pwn1')), text: document.querySelector('.agp-bank').textContent + document.querySelector('.agp-docs-panel').textContent }));
  assert.strictEqual(panel.pwn, 0);
  assert.strictEqual(panel.img, false);
  assert.ok(panel.text.includes(evilBank) && panel.text.includes(`${evil}.png`));
  assert.deepStrictEqual(errors, []);
});
