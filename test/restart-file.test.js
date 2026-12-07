// The old-process trap (3 and 7 Dec 2026): a newer tmp/restart.txt makes the copy holding the lock stop cleanly, so the host's fresh
// copy takes over with the new code. A restart file touched before the copy started is not a request to stop.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');

const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('a newer restart file stops the copy holding the lock; an older one does not', { timeout: 120000 }, async (t) => {
  const dir = tempDir('niec-restart-');
  const restartFile = path.join(dir, 'restart.txt');
  fs.writeFileSync(restartFile, 'old'); // touched before the start: ignored
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: path.join(dir, 'data'), RESTART_FILE: restartFile, RESTART_CHECK_MS: '200' };
  delete env.ANTHROPIC_API_KEY;
  await wait(1100);
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'student-details'), env, stdio: 'ignore' });
  let exited = null;
  server.on('exit', (code) => { exited = code; });
  t.after(() => { if (exited === null) server.kill(); });
  const codeFile = path.join(dir, 'data', 'first-admin-code.txt');
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = fs.existsSync(codeFile) && (await fetch(`http://127.0.0.1:${port}/login`)).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');
  await wait(1500);
  assert.strictEqual(exited, null, 'a restart file older than the copy does not stop it');
  const later = new Date(Date.now() + 2000);
  fs.utimesSync(restartFile, later, later);
  for (let i = 0; i < 60 && exited === null; i += 1) await wait(200);
  assert.strictEqual(exited, 0, 'the copy stopped cleanly after the restart file was touched');
  assert.ok(!fs.existsSync(path.join(dir, 'data', 'server.lock')), 'and gave the lock back');
});
