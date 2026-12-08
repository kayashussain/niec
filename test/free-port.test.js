// The port helper of the tests (test/helpers/free-port.js, night review 8 Dec 2026): a test server's port is never one the system
// hands out by itself meanwhile, never one another test process holds, and always one that can be opened.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { freePort, LOW, COUNT } = require('./helpers/free-port');

test('ports outside the short-lived range, each one once, held by this process and free to open', async () => {
  const ports = [];
  for (let i = 0; i < 20; i += 1) ports.push(await freePort());
  assert.strictEqual(new Set(ports).size, ports.length, 'never the same port twice');
  for (const p of ports) {
    assert.ok(p >= LOW && p < LOW + COUNT && p < 32768, `${p} is below the range the system hands out by itself`);
    assert.strictEqual(fs.readFileSync(path.join(os.tmpdir(), 'sr360-test-ports', String(p), 'pid'), 'utf8'), String(process.pid), 'held by this process');
  }
  const s = net.createServer();
  await new Promise((resolve, reject) => { s.once('error', reject); s.listen(ports[0], resolve); });
  await new Promise((r) => s.close(r));
});

test('another test process never gets a port this one holds; a port someone else has open is passed over', async () => {
  const mine = [];
  for (let i = 0; i < 30; i += 1) mine.push(await freePort());
  const helper = JSON.stringify(path.join(__dirname, 'helpers', 'free-port.js'));
  const theirs = JSON.parse(execFileSync(process.execPath, ['-e', `const { freePort } = require(${helper}); (async () => { const out = []; for (let i = 0; i < 30; i += 1) out.push(await freePort()); console.log(JSON.stringify(out)); })();`], { encoding: 'utf8' }));
  assert.deepStrictEqual(theirs.filter((p) => mine.includes(p)), [], 'no port is given to two processes at once');
  // The other process above has ended now, and its ports are free again.
  const lockDir = path.join(os.tmpdir(), 'sr360-test-ports', String(theirs[0]));
  assert.ok(!fs.existsSync(lockDir), 'a process gives its ports back when it ends');
  // A port opened by some other program is never handed out.
  const busy = net.createServer();
  const busyPort = await freePort();
  await new Promise((r) => busy.listen(busyPort, r));
  try {
    fs.rmSync(path.join(os.tmpdir(), 'sr360-test-ports', String(busyPort)), { recursive: true, force: true }); // as if someone else opened it
    for (let i = 0; i < 40; i += 1) assert.notStrictEqual(await freePort(), busyPort, 'a port in use is passed over');
  } finally { await new Promise((r) => busy.close(r)); }
});
