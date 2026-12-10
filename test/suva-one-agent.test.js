// The owner (10 Dec 2026): "Suva Consultancy and Suva Education Consultancy are same, make them one." Suva Education Consultancy is an
// agent card; one student's Receiving Partner was saved as "Suva Consultancy", a name someone also marked "Not a partner". The other
// spelling is listed, read only, in partner-names.js (ALSO): the student counts for the agent card (performance, references, the
// Dashboard's applicants), the Receiving Partner choices name the agent once, the name is not listed again as an agent "on the sheet
// only" nor as a hidden one, and the saved value stays "Suva Consultancy". Agents with no other spelling are unchanged, and a B2B name
// is never joined to an agent by chance. Made-up students and accounts only (scripts/demo-data.js).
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
const PN = require('../student-details/partner-names');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const SUVA = 'Suva Education Consultancy';
const OLD = 'Suva Consultancy';
const RP = 'RECEIVING PARTNER';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const isStudent = (r) => Boolean(String(r['FIRST NAME'] || '').trim() || String(r['LAST NAME'] || '').trim());

test('partner-names.js: "Suva Consultancy" is read as Suva Education Consultancy, nothing else joins', () => {
  for (const n of [OLD, 'suva consultancy', 'Suva  Consultancy', SUVA]) assert.strictEqual(PN.partnerName(n), SUVA, n);
  assert.ok(PN.samePartner(OLD, SUVA));
  assert.ok(!PN.RENAMES.some(([name, old]) => name === SUVA || old.includes(OLD)), 'not in RENAMES: the one-time tidy-up never rewrites it');
  assert.ok(!PN.samePartner(OLD, 'Apply Board') && !PN.samePartner(SUVA, 'Real Dreams Educational Consultancy'), 'no B2B partner joins it');
  for (const n of ['Himal Education Hub (demo)', 'Suva Travels', 'Suva']) assert.strictEqual(PN.partnerName(n), n, `${n} is left as it is`);
});

test('Suva Consultancy on the sheet counts for the agent card Suva Education Consultancy', async (t) => {
  const root = tempDir('niec-suva-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  const demo = buildDemo({ today: today() });
  const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
  const students = sheet.rows.filter(isStudent);
  // The student saved as "Suva Consultancy" (an applicant, so the Dashboard counts it), and one saved under the card's own name.
  const oldRow = students.find((r) => r['APPLICATION STATUS'] === 'Visa Issued') || students.find((r) => r['APPLICATION STATUS'] === 'CAS Stage');
  const newRow = students.find((r) => r !== oldRow && r['APPLICATION STATUS'] === 'Application Stage');
  assert.ok(oldRow && newRow, 'the demo has the students');
  oldRow[RP] = OLD;
  newRow[RP] = SUVA;
  const suvaCard = { ...demo.agents[0], id: 'a000000005a0', name: SUVA, city: 'Kathmandu', commissions: [], contacts: [], agreements: [] };
  const agents = [...demo.agents, suvaCard];
  demo.planning.settings = { ...demo.planning.settings, notPartners: [OLD], notAgents: [OLD, 'Made-up Not An Agent'] };
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: agents });
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('chitwan', 'staff', ['chitwan'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in: ${r.text}`);
    return call;
  };
  const owner = await client('owner');

  // Agents: the performance, the "on the sheet only" names and the hidden ones.
  const list = await owner('GET', '/api/agents');
  assert.strictEqual(list.status, 200, list.text);
  const perf = list.json.performance;
  assert.strictEqual(perf[SUVA.toLowerCase()].students, 2, 'both students count for the agent card');
  assert.strictEqual(perf[SUVA.toLowerCase()].intakes[sheet.name].students, 2, 'and for the intake');
  assert.ok(!perf[OLD.toLowerCase()], 'no separate "Suva Consultancy" figures');
  assert.ok(!list.json.onSheet.some((x) => /suva/i.test(x.name)), 'not listed as an agent on the sheet only');
  assert.ok(!list.json.notPartners.some((n) => /suva/i.test(n)), 'not shown as a hidden agent: the card\'s own name wins');
  assert.ok(list.json.notPartners.includes('Made-up Not An Agent'), 'another hidden name stays hidden');
  // The agents with no other spelling count exactly as before: by the Receiving Partner, else an Agent source's "Where exactly".
  const office = (v) => /^(head office|.* branch)$/i.test(String(v || '').trim());
  for (const a of demo.agents) {
    const k = a.name.toLowerCase();
    const n = demo.workbook.sheets.flatMap((s) => s.rows).filter((r) => {
      if (!isStudent(r)) return false;
      const rp = String(r[RP] || '').trim();
      if (rp && !office(rp)) return rp.toLowerCase() === k;
      const c = demo.cards[r._id];
      return String(r['STUDENT SOURCE'] || '') === 'Agent' && Boolean(c && c.profile && String(c.profile.sourceDetail || '').trim().toLowerCase() === k);
    }).length;
    assert.strictEqual((perf[k] || { students: 0 }).students, n, `${a.name} counts as before`);
  }

  // References: the card cannot be deleted, both students refer to it.
  const one = await owner('GET', `/api/agents/${suvaCard.id}`);
  assert.strictEqual(one.status, 200, one.text);
  assert.match(one.json.inUse, /2 students/, one.json.inUse);

  // The Receiving Partner choices: one Suva, under the card's own spelling (Admin, and a branch that does not see the partner).
  for (const who of [owner, await client('chitwan')]) {
    const pc = await who('GET', '/api/partner-choices');
    assert.strictEqual(pc.status, 200, pc.text);
    assert.deepStrictEqual(pc.json.agents.filter((n) => /suva/i.test(n)), [SUVA]);
  }

  // The Dashboard's applicants: one agent line, under the card's name.
  const ap = await owner('GET', `/api/applicants?intake=${encodeURIComponent(sheet.id)}`);
  assert.strictEqual(ap.status, 200, ap.text);
  const lines = ap.json.list.filter((x) => /suva/i.test(x.label || x.name || ''));
  assert.ok(lines.length <= 1 && (!lines.length || (lines[0].label || lines[0].name) === SUVA), JSON.stringify(lines));
  const agentLines = ap.json.agents.filter((x) => /suva/i.test(x.label));
  assert.strictEqual(agentLines.length, 1, JSON.stringify(agentLines));
  assert.strictEqual(agentLines[0].label, SUVA);
  assert.strictEqual(agentLines[0].students, 2);

  // Nothing stored is rewritten: the student's Receiving Partner is still "Suva Consultancy", the settings as they were.
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  const back = saved.sheets.flatMap((s) => s.rows).find((r) => r._id === oldRow._id);
  assert.strictEqual(back[RP], OLD);
  const plan = JSON.parse(fs.readFileSync(path.join(dir, 'planning.json'), 'utf8'));
  assert.deepStrictEqual(plan.settings.notPartners, [OLD]);
  assert.deepStrictEqual(plan.settings.notAgents, [OLD, 'Made-up Not An Agent']);
});
