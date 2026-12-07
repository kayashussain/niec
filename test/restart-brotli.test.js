// A restart soon after a start used to wait for every file's brotli copy: they were all queued at once on Node's worker threads, and a
// process ends only after every queued job has run (up to four seconds on GitHub's runner). They are now made one at a time, and none
// is begun once the server is stopping (shared/server-utils.js, brotliLater and stopBackgroundWork; student-details/server.js, shutDown).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

test('brotli copies are made one at a time, and none is begun after stopBackgroundWork', async () => {
  const utils = require('../shared/server-utils');
  const real = zlib.brotliCompress;
  let running = 0;
  let most = 0;
  let begun = 0;
  zlib.brotliCompress = (data, opts, cb) => { begun += 1; running += 1; most = Math.max(most, running); setTimeout(() => { running -= 1; cb(null, Buffer.from('br')); }, 5); };
  try {
    const done = [];
    for (let i = 0; i < 4; i += 1) utils.brotliLater(Buffer.from('file ' + i), {}, (out) => done.push(out));
    await new Promise((r) => setTimeout(r, 60));
    assert.strictEqual(done.length, 4, 'all four made');
    assert.strictEqual(most, 1, 'never two at once');
    utils.brotliLater(Buffer.from('a'), {}, () => {});
    utils.brotliLater(Buffer.from('b'), {}, () => {});
    utils.stopBackgroundWork();
    utils.brotliLater(Buffer.from('c'), {}, () => {});
    await new Promise((r) => setTimeout(r, 40));
    assert.strictEqual(begun, 5, 'the one already begun finishes; the queued one and the later one are never begun');
  } finally {
    zlib.brotliCompress = real;
  }
});

test('a restart stops the background copies first', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'server.js'), 'utf8');
  const stop = server.slice(server.indexOf('function shutDown() {'));
  // After the guard that runs a stop once only (a SIGTERM and the restart file can both ask).
  assert.ok(/^function shutDown\(\) \{\n  if \(stopping\) return;\n  stopping = true;\n  stopBackgroundWork\(\);/.test(stop), 'the first thing a restart does');
  const base = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'base-path.js'), 'utf8');
  assert.ok(!/zlib\.brotliCompress\(raw/.test(base), 'the folder copies go through the same queue');
});
