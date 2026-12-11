// Loaded before every test file of `npm test` (package.json: node --test --require ./test/helpers/setup.js). Flaky tests, 11 Dec 2026:
// a full run (three test files side by side, often with other suites on the same machine) failed one browser test now and then that
// passed alone. Two causes are taken away here, for every test file at once.
//
// 1. Connections closed under a waiting test. A test server closes a connection that has been idle for 5 seconds (Node's own
//    keepAliveTimeout). A test process the machine left without the processor for a few seconds then sent its next request on that
//    just-closed connection, and it failed: "fetch failed" (UND_ERR_SOCKET) or ECONNRESET in the middle of a test (sheet-status-only,
//    v16-stages-fix2, speed-1-4-team-order). Test servers inherit this process's environment, so they keep idle connections for a
//    minute (SR360_KEEP_ALIVE_MS, read by student-details/server.js; unset on the live server).
//
// 2. Too many browsers at once. A browser test file starts its own server and Chromium, often with a demo of hundreds of students;
//    three of them at once, with other suites beside them, left pages waiting so long that a test ran out of time. A file that uses
//    Playwright first takes one of SR360_TEST_BROWSERS slots (default: half the cores, at least one), waiting for one to be free
//    before it loads, so the wait is never counted in a test's own time limit. Other files run at once, as before. The slots are lock
//    folders in the system temp folder, as the test ports (free-port.js), so every suite run on this machine at the same time shares
//    them; a slot left by a process that has ended is taken over. It is given back when the file's process ends.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

if (!process.env.SR360_KEEP_ALIVE_MS) process.env.SR360_KEEP_ALIVE_MS = '60000';
// 3. The readers' retries (student-details/fetch-retry.js) wait 2 s and 6 s between tries on the live server; a test's stand-in website
//    answers at once, so the tests do not wait (11 Dec 2026, the readers made strong).
if (!process.env.SR360_RETRY_WAIT_MS) process.env.SR360_RETRY_WAIT_MS = '0';

const file = process.argv[1] || '';
const isBrowserTest = (() => {
  if (!/\.test\.[cm]?js$/.test(file)) return false; // the test runner itself, or a server a test starts
  try { return /require\(['"]playwright['"]\)/.test(fs.readFileSync(file, 'utf8')); } catch (e) { return false; }
})();

const cores = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
const SLOTS = Math.max(1, Number(process.env.SR360_TEST_BROWSERS) || Math.floor(cores / 2));
const DIR = path.join(os.tmpdir(), 'sr360-test-browsers');
const MOST_WAIT = 30 * 60 * 1000; // a safety net: never wait for ever (a slot held by a process that hangs)

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function take(slot) {
  const dir = path.join(DIR, String(slot));
  try {
    fs.mkdirSync(dir);
  } catch (e) {
    if (e.code !== 'EEXIST') return null;
    let pid = 0;
    try { pid = Number(fs.readFileSync(path.join(dir, 'pid'), 'utf8')); } catch (err) { /* being written right now */ }
    if (!pid) { try { if (Date.now() - fs.statSync(dir).mtimeMs < 60000) return null; } catch (err) { return null; } } else if (alive(pid)) return null;
    try { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir); } catch (err) { return null; }
  }
  fs.writeFileSync(path.join(dir, 'pid'), String(process.pid));
  return dir;
}

if (isBrowserTest && SLOTS < 1000) {
  try { fs.mkdirSync(DIR, { recursive: true }); } catch (e) { /* made by another process meanwhile */ }
  const end = Date.now() + MOST_WAIT;
  let held = null;
  while (!held && Date.now() < end) {
    for (let slot = 0; slot < SLOTS && !held; slot += 1) held = take(slot);
    if (!held) sleep(250);
  }
  if (held) process.on('exit', () => { try { fs.rmSync(held, { recursive: true, force: true }); } catch (e) { /* best effort */ } });
}
