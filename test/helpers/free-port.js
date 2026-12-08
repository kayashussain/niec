// A port for a test's own server, that nothing else takes before the server opens it (night review, 8 Dec 2026).
//
// The tests used to ask the system for a free port (listen on 0), close it, and start the server on it a moment later. That port
// came from the system's short-lived range, the same one every outgoing connection and every other "listen on 0" draws from: with
// the whole suite running (and other suites beside it) another test's fetch, browser or server sometimes took it in that moment.
// The server then could not open its door, or another test's server answered in its place ("fetch failed", a wrong page, a test
// that waited its whole time and failed; events-figures on Node 24, advisor-write and others, now and then).
//
// Here a port is taken from 20000 to 29999, below the short-lived range of Linux (32768 and up), macOS and Windows (49152 and up), so
// no outgoing connection and no "listen on 0" is ever given it. Test processes running at the same time (node --test runs files side
// by side, and several suites may run at once) agree through a lock folder per port in the system temp folder: a port is held by one
// process until it ends. A port is also checked free by opening it, so a program that chose it on purpose is never disturbed.
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');

const LOW = 20000;
const COUNT = 10000;
const LOCKS = path.join(os.tmpdir(), 'sr360-test-ports');
const held = new Set();

process.on('exit', () => { for (const dir of held) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* best effort */ } } });

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// The lock of a port: made at once (mkdir either makes the folder or fails), with the owner's process id inside. A lock left by a
// process that has ended is taken over.
function lock(port) {
  const dir = path.join(LOCKS, String(port));
  try { fs.mkdirSync(LOCKS, { recursive: true }); } catch (e) { /* made by another process meanwhile */ }
  try {
    fs.mkdirSync(dir);
  } catch (e) {
    if (e.code !== 'EEXIST') return false;
    let pid = 0;
    try { pid = Number(fs.readFileSync(path.join(dir, 'pid'), 'utf8')); } catch (err) { /* being written right now, or left half made */ }
    if (!pid) {
      // A lock with no owner written yet is only taken over once it is clearly old (its maker died between the two steps).
      try { if (Date.now() - fs.statSync(dir).mtimeMs < 60000) return false; } catch (err) { return false; }
    } else if (alive(pid)) return false;
    try { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir); } catch (err) { return false; }
  }
  fs.writeFileSync(path.join(dir, 'pid'), String(process.pid));
  held.add(dir);
  return true;
}
function unlock(port) {
  const dir = path.join(LOCKS, String(port));
  held.delete(dir);
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* best effort */ }
}
const openable = (port) => new Promise((resolve) => {
  const s = net.createServer();
  s.once('error', () => resolve(false));
  s.listen(port, () => s.close(() => resolve(true)));
});

async function freePort() {
  let next = LOW + ((process.pid * 7919 + Math.floor(Math.random() * COUNT)) % COUNT);
  for (let tries = 0; tries < COUNT; tries += 1) {
    const port = next;
    next = LOW + ((next - LOW + 1) % COUNT);
    if (!lock(port)) continue;
    if (await openable(port)) return port;
    unlock(port);
  }
  throw new Error('no free port for a test server between ' + LOW + ' and ' + (LOW + COUNT - 1));
}

module.exports = { freePort, LOW, COUNT };
