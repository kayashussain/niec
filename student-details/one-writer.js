// A host (LiteSpeed or Passenger) may start more than one copy of the server when several requests arrive together. Only one copy
// may hold the students and write them (instance-lock.js). So the first copy also listens on a private door of its own, and every
// other copy only passes its requests through that door: it reads and writes nothing itself. When the first copy is gone, the
// passing copy stops, so the host starts a fresh one that takes its place.
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');
const { STALE_MS } = require('./instance-lock');

// A socket file in the data folder (which only this account can open). Windows has no socket files: a named pipe there.
function doorOf(dir) {
  if (process.platform !== 'win32') return path.join(dir, 'primary.sock');
  return '\\\\.\\pipe\\sr360-' + crypto.createHash('sha256').update(path.resolve(dir).toLowerCase()).digest('hex').slice(0, 24);
}

// The first copy: whatever comes through the door is answered by the same server as everything else. A plain net server, so a
// host that takes over the web server's listen() leaves this one alone.
// The requests that came through the door are not counted by the web server's own close() (they never reached its listener), so a
// stop used to end this process while one of them was still being read or saved: the other copy answered 502 and the save was not
// made (seen 7 Dec 2026). `finish(done)` closes the door to new requests and calls `done` once every request already through it has
// been answered (each comes with Connection: close, so its socket ends with its answer).
function openDoor(dir, server) {
  const door = doorOf(dir);
  if (process.platform !== 'win32') { try { fs.unlinkSync(door); } catch (e) { /* none left over */ } }
  const open = new Set();
  let closing = false;
  const inner = net.createServer((socket) => {
    open.add(socket);
    socket.once('close', () => { open.delete(socket); if (closing && !open.size && inner.onEmpty) inner.onEmpty(); });
    server.emit('connection', socket);
  });
  inner.on('error', (e) => console.error('[one-writer] the private door did not open:', e.message));
  inner.listen(door, () => { if (process.platform !== 'win32') { try { fs.chmodSync(door, 0o600); } catch (e) { /* the folder is private anyway */ } } });
  inner.unref();
  inner.finish = (done) => {
    closing = true;
    let called = false;
    const once = () => { if (!called) { called = true; done(); } };
    inner.onEmpty = once;
    try { inner.close(); } catch (e) { /* not listening */ }
    if (!open.size) once();
  };
  inner.openRequests = () => open.size;
  return inner;
}

// Connects to the first copy, waiting a short while: it may still be starting.
function connect(door, waitMs, pauseMs = 150) {
  const until = Date.now() + waitMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect(door);
      const failed = (e) => { socket.destroy(); if (Date.now() < until) setTimeout(attempt, pauseMs); else reject(e); };
      socket.once('error', failed);
      socket.once('connect', () => { socket.removeListener('error', failed); resolve(socket); });
    };
    attempt();
  });
}

// The X-Forwarded-For to pass on. The first copy takes the last entry as the client (clientIp in server-utils.js), because a proxy
// in front appends the address it saw. A request that reached this copy straight from the internet has no such proxy, so whatever
// the client wrote there was passed on as its address: the real address is appended, so the last entry can't be made up. From a
// proxy on this machine or a private network, its header already ends with the address it saw and is passed on as it is.
// (The same private ranges as clientIp.) A request from a proxy gets no entry of its own here, so the count of TRUST_PROXY_HOPS is
// the same whichever copy the host gave the request to.
const PRIVATE_ADDRESS = /^(::1$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|f[cd][0-9a-f]{2}:|::ffff:(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/i;
function forwardedFor(given, remote) {
  const sent = String(given || '').trim();
  if (!remote) return sent || undefined;
  if (!sent) return remote;
  return PRIVATE_ADDRESS.test(remote) ? sent : `${sent}, ${remote}`;
}

// Whether a live copy holds the data folder's lock with a fresh heartbeat (instance-lock.js). While it does, it is the first copy and
// is still starting (a copy that is stopping says so in the lock; its door opens once the students are read, which can take longer than the wait on a slow host).
function holderStarting(dir) {
  let other = null;
  try { other = JSON.parse(fs.readFileSync(path.join(dir, 'server.lock'), 'utf8')); } catch (e) { return false; }
  if (!other || other.stopping || !Number.isInteger(other.pid) || other.pid === process.pid || Date.now() - Number(other.at) >= STALE_MS) return false;
  try { process.kill(other.pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

// Requests that change nothing and carry no body: these alone may be sent a second time.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const hasBody = (req) => (req.headers['content-length'] && req.headers['content-length'] !== '0') || req.headers['transfer-encoding'];

// Another copy: a web server that only passes each request on, and the answer back as it comes (live updates included).
// It tries once more (7 Dec 2026, the host retiring the copy that holds the data) only where that is safe:
//   - the door does not answer, but a live copy holds the lock: it is still starting, so this copy waits for it once more instead of
//     answering 503 (nothing has been sent yet, so nothing can be done twice);
//   - the first copy went away before answering a request that changes nothing (GET, HEAD): it is sent once more.
// A save is never sent twice: it may have been written before its answer was lost. The page is told to try again (the sheet does so
// by itself), and a stop now answers every save already through the door before it ends (openDoor's finish).
function passOn(dir, { waitMs = 8000, gone = () => process.exit(1), starting = () => holderStarting(dir) } = {}) {
  const door = doorOf(dir);
  const reach = async () => {
    try { return await connect(door, waitMs); } catch (e) {
      if (!starting()) throw e;
      console.error('[one-writer] the first copy is still starting, so this one waits for it once more.');
      return connect(door, waitMs);
    }
  };
  return http.createServer((req, res) => {
    const safe = SAFE_METHODS.has(req.method) && !hasBody(req);
    const forward = async (again) => {
      let socket;
      try { socket = await reach(); } catch (e) {
        console.error('[one-writer] the first copy does not answer, so this one stops:', e.message);
        res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '2', Connection: 'close' });
        res.end('The system is restarting. Please try again.', () => gone());
        return;
      }
      const headers = { ...req.headers, connection: 'close' };
      if (req.socket.encrypted && !headers['x-forwarded-proto']) headers['x-forwarded-proto'] = 'https';
      const xff = forwardedFor(headers['x-forwarded-for'], req.socket.remoteAddress);
      if (xff) headers['x-forwarded-for'] = xff; else delete headers['x-forwarded-for'];
      let answered = false;
      const out = http.request({ method: req.method, path: req.url, headers, createConnection: () => socket }, (answer) => {
        answered = true;
        res.writeHead(answer.statusCode, answer.rawHeaders.reduce((all, value, i, list) => {
          if (i % 2 === 0 && value.toLowerCase() !== 'connection') {
            const key = value.toLowerCase();
            all[key] = key === 'set-cookie' ? [].concat(all[key] || [], list[i + 1]) : list[i + 1];
          }
          return all;
        }, {}));
        answer.pipe(res);
      });
      out.on('error', () => {
        if (res.headersSent) { res.destroy(); return; }
        if (!answered && safe && !again && !res.destroyed) { forward(true); return; }
        res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Please try again.');
      });
      res.once('close', () => out.destroy());
      if (safe) out.end(); else req.pipe(out);
    };
    forward(false);
  });
}

module.exports = { doorOf, openDoor, passOn, forwardedFor, holderStarting };
