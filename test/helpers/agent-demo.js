// A made-up demo server for the agent and Business Development tests of the agent round 4 (10 Dec 2026): the demo's students, the
// agents and their logins (scripts/demo-data.js), Business Development switched on unless asked otherwise. `mutate(demo)` may change
// the demo before it is written. Nothing here is a real student or a real account.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../../shared/accounts');
const { localDate } = require('../../shared/server-utils');
const { tempDir } = require('./temp-dir');
const { freePort } = require('./free-port');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..', '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function agentDemo(t, { bd = true, mutate = null, files = null } = {}) {
  const { buildDemo, seedDemoUniversities } = require('../../scripts/demo-data');
  const root = tempDir('niec-agent-r4-', t);
  const dir = path.join(root, 'student-details');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'counselor-incentive'));
  // The demo gives the agents' requests to Business Development only while it is on (scripts/demo-data.js reads it as it builds).
  const was = process.env.SR360_BD;
  process.env.SR360_BD = bd ? 'on' : 'off';
  const demo = buildDemo({ today: localDate() });
  if (was === undefined) delete process.env.SR360_BD; else process.env.SR360_BD = was;
  const agent = demo.agents[0];
  if (mutate) mutate(demo, agent);
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  const person = (username, role, departments, extra = {}) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false, ...extra });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']), person('bd', 'staff', ['bd']),
    person('agentowner', 'agent', [], { agent: agent.id, agentOwner: true }), person('agentmember', 'agent', [], { agent: agent.id, agentOwner: false })] });
  seedDemoUniversities(dir, localDate());
  if (files) files(dir, write); // round 13: more made-up files in the data folder before the server starts (a registration waiting)
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: 'ignore',
    env: { ...process.env, SR360_DEMO: '1', SR360_BD: bd ? 'on' : 'off', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(root, 'counselor-incentive'), SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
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
  return { base, demo, agent, client, PASSWORD };
}

module.exports = { agentDemo, PASSWORD };
