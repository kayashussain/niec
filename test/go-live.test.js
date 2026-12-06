// The go-live path any Claude session uses (GO-LIVE.md): scripts/go-live-server.sh on a pretend server, with a pretend portal
// answering /healthz with the code it really finds in the code folder. The data folder must never change.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');
const counts = require('../scripts/data-counts');

const ROOT = path.join(__dirname, '..');
const has = (cmd) => spawnSync('sh', ['-c', `command -v ${cmd}`]).status === 0;
const canRun = process.platform !== 'win32' && ['bash', 'curl', 'tar'].every(has);

test('data-counts: a lost student row stops the go-live; a shrinking login list is only noted', () => {
  const before = { 'data.json': { '(keys)': 3, sheets: 1, 'sheets[].rows': 5 }, 'sessions.json': { 'sessions(keys)': 4 } };
  const same = { 'data.json': { '(keys)': 2, sheets: 1, 'sheets[].rows': 6 }, 'sessions.json': { 'sessions(keys)': 0 } };
  assert.deepStrictEqual(counts.compare(before, same), []);
  assert.strictEqual(counts.compare(before, same, { all: true }).length, 1);
  const lost = { 'data.json': { sheets: 1, 'sheets[].rows': 4 } };
  assert.deepStrictEqual(counts.compare(before, lost), ['data.json sheets[].rows: was 5, now 4']);
  assert.deepStrictEqual(counts.compare(before, {}), ['data.json: the file is gone']);
  assert.deepStrictEqual(counts.countsOf({ sheets: [{ rows: [1, 2] }, { rows: [3] }] }), { '(keys)': 1, sheets: 2, 'sheets[].rows': 3 });
});

function makeServer(appDir) {
  const guard = () => require(path.join(appDir, 'student-details', 'version-guard.js'));
  return http.createServer((req, res) => {
    if (req.url.endsWith('/healthz')) {
      for (const k of Object.keys(require.cache)) if (k.startsWith(appDir)) delete require.cache[k];
      res.end(JSON.stringify({ ok: true, code: guard().codeFingerprint(appDir).slice(0, 8) }));
    } else if (req.url.endsWith('/login')) res.end('<form><input type="password"></form>');
    else { res.statusCode = 404; res.end(); }
  });
}

function run(env) {
  return new Promise((resolve) => {
    const child = spawn('bash', [path.join(env.INCOMING, 'go-live-server.sh')], { env: { ...process.env, ...env }, encoding: 'utf8' });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => resolve({ code, out }));
  });
}

test('go-live-server.sh: backs up, puts the new code in place, waits for it, compares the counts; the data is untouched', { timeout: 120000, skip: !canRun && 'needs bash, curl and tar' }, async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sr360-golive-'));
  const home = path.join(work, 'home');
  const app = path.join(work, 'app');
  const data = path.join(work, 'data', 'student-details');
  const incentive = path.join(work, 'data', 'counselor-incentive');
  [home, data, incentive].forEach((d) => fs.mkdirSync(d, { recursive: true }));
  // The live code now: today's code with one file that this release removes and one older file.
  for (const dir of ['student-details', 'shared', 'counselor-incentive']) fs.cpSync(path.join(ROOT, dir), path.join(app, dir), { recursive: true, filter: (f) => !/node_modules|\.data-folder$/.test(f) });
  fs.writeFileSync(path.join(app, 'student-details', 'gone-in-this-release.js'), '// old\n');
  fs.writeFileSync(path.join(app, 'shared', 'header.js'), '// the old header\n');
  fs.writeFileSync(path.join(app, 'student-details', '.data-folder'), data);
  fs.writeFileSync(path.join(data, 'data.json'), JSON.stringify({ sheets: [{ rows: [{ a: 1 }, { a: 2 }] }] }));
  fs.writeFileSync(path.join(data, 'cards.json'), JSON.stringify({ cards: [{ id: 1 }] }));
  fs.writeFileSync(path.join(incentive, 'commissions.json'), '[]');
  const old = new Date(Date.now() - 3600e3);
  for (const f of ['data.json', 'cards.json']) fs.utimesSync(path.join(data, f), old, old);
  const dataBefore = fs.readFileSync(path.join(data, 'data.json'), 'utf8');

  // What the workflow sends: the new code (this checkout), the removed files, the two scripts.
  const incoming = path.join(home, 'go-live-incoming', 'abc');
  fs.mkdirSync(incoming, { recursive: true });
  assert.strictEqual(spawnSync('tar', ['-czf', path.join(incoming, 'code.tar.gz'), '--exclude=node_modules', '--exclude=.data-folder', '-C', ROOT, 'student-details', 'shared', 'counselor-incentive', 'package.json']).status, 0);
  fs.writeFileSync(path.join(incoming, 'deleted.txt'), 'student-details/gone-in-this-release.js\n../outside.js\n');
  fs.copyFileSync(path.join(ROOT, 'scripts', 'data-counts.js'), path.join(incoming, 'data-counts.js'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'go-live-server.sh'), path.join(incoming, 'go-live-server.sh'));

  const server = makeServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/niec/healthz`;
  try {
    const env = { HOME: home, APP_DIR: app, HEALTH_URL: url, NEW_SHA: 'abcdef1234567890', INCOMING: incoming, QUIET_MINUTES: '5', STAY_UP_SECONDS: '0', STOP_OLD: 'no' };
    const r = await run(env);
    assert.strictEqual(r.code, 0, r.out);
    assert.match(r.out, /Backup made and tested: .*data-.*-before-abcdef1/);
    assert.match(r.out, /Backup made and tested: .*incentive-/);
    assert.match(r.out, /Removed \(deleted in this release\): student-details\/gone-in-this-release\.js/);
    assert.match(r.out, /every count is the same or higher/);
    assert.match(r.out, /LIVE: commit abcdef1/);
    assert.strictEqual(fs.existsSync(path.join(app, 'student-details', 'gone-in-this-release.js')), false);
    assert.strictEqual(fs.readFileSync(path.join(app, 'shared', 'header.js'), 'utf8'), fs.readFileSync(path.join(ROOT, 'shared', 'header.js'), 'utf8'));
    assert.strictEqual(fs.readFileSync(path.join(app, '.live-commit'), 'utf8').trim(), 'abcdef1234567890');
    assert.ok(fs.existsSync(path.join(app, 'tmp', 'restart.txt')));
    assert.strictEqual(fs.readFileSync(path.join(data, 'data.json'), 'utf8'), dataBefore, 'the data is never written');
    assert.strictEqual(fs.existsSync(incoming), false, 'the package is cleaned away');

    // Someone saved a minute ago: it waits, and gives up without changing anything.
    fs.mkdirSync(incoming, { recursive: true });
    for (const f of ['code.tar.gz']) fs.writeFileSync(path.join(incoming, f), 'x');
    fs.copyFileSync(path.join(ROOT, 'scripts', 'go-live-server.sh'), path.join(incoming, 'go-live-server.sh'));
    fs.utimesSync(path.join(data, 'data.json'), new Date(), new Date());
    fs.writeFileSync(path.join(app, 'shared', 'header.js'), '// changed by hand\n');
    const busy = await run({ ...env, QUIET_WAIT_MINUTES: '0' });
    assert.strictEqual(busy.code, 1, busy.out);
    assert.match(busy.out, /people are still saving[\s\S]*Nothing was changed/);
    assert.strictEqual(fs.readFileSync(path.join(app, 'shared', 'header.js'), 'utf8'), '// changed by hand\n');
  } finally {
    server.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test('the Go live workflow only takes master, checks its secrets, and never prints them', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'go-live.yml'), 'utf8');
  assert.match(yml, /workflow_dispatch/);
  assert.match(yml, /is not on master/);
  assert.match(yml, /data_files_checked/);
  assert.match(yml, /npm test/);
  assert.doesNotMatch(yml, /echo[^\n]*\$\{\{\s*secrets\./, 'a secret is never echoed');
  assert.ok(fs.existsSync(path.join(ROOT, 'GO-LIVE.md')));
});
