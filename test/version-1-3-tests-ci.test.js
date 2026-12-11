// The test tools themselves: temp folders are removed, browser tests need no outside network, CI covers the Node versions in
// use with pinned browser tools, and deploy.sh changes the live folder only after the new code passed its tests.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const http = require('node:http');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* skipped below */ }
const ROOT = path.join(__dirname, '..');
const has = (cmd) => spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0;

test('a temp folder made through the helper is gone when the test file ends', () => {
  const helper = JSON.stringify(path.join(__dirname, 'helpers', 'temp-dir.js'));
  const run = spawnSync(process.execPath, ['-e', `const d = require(${helper}).tempDir('sr360-selftest-'); require('fs').writeFileSync(d + '/x.json', '{}'); console.log(d);`], { encoding: 'utf8' });
  assert.strictEqual(run.status, 0, run.stderr);
  const dir = run.stdout.trim();
  assert.ok(dir.startsWith(os.tmpdir()), dir);
  assert.strictEqual(fs.existsSync(dir), false, 'removed at exit, contents and all');
});

test('a temp folder given a test is removed when that test ends', async (t) => {
  let dir;
  await t.test('inner', (tt) => { dir = tempDir('sr360-selftest-', tt); fs.writeFileSync(path.join(dir, 'a'), 'a'); });
  assert.strictEqual(fs.existsSync(dir), false);
});

test('browser tests: an outside picture, script and redirect are answered without the network, the test server is not touched', { timeout: 60000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push(req.url);
    if (req.url.startsWith('/api/media')) { res.writeHead(302, { Location: 'https://pictures.invalid/logo.png' }); res.end(); return; }
    if (req.url === '/local.json') { res.setHeader('content-type', 'application/json'); res.end('{"local":true}'); return; }
    res.setHeader('content-type', 'text/html');
    res.end('<img id=a src="https://pictures.invalid/a.png"><img id=b src="/api/media?u=x"><script src="https://scripts.invalid/x.js"></script>'
      + '<p id=out></p><script>fetch("/local.json").then((r) => r.json()).then((j) => { document.getElementById("out").textContent = String(j.local); });</script>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => document.getElementById('out').textContent === 'true');
  await page.waitForFunction(() => ['a', 'b'].every((id) => document.getElementById(id).complete && document.getElementById(id).naturalWidth === 1));
  assert.deepStrictEqual(errors, [], 'no failed load reaches the console');
  assert.deepStrictEqual(ctx.outsideRequests.map((u) => new URL(u).hostname).sort(), ['pictures.invalid', 'pictures.invalid', 'scripts.invalid']);
  assert.ok(seen.includes('/local.json'), 'the test server still answers its own requests');
  await page.close();
});

test('package.json: version 1.3.0, Node 18 or newer', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.strictEqual(pkg.version, '1.3.0');
  assert.strictEqual(pkg.engines.node, '>=18');
  // Every test file is loaded after test/helpers/setup.js: test servers keep idle connections a minute, and only a few browser test
  // files run at once (flaky tests, 11 Dec 2026).
  assert.strictEqual(pkg.scripts.test, 'node --test --require ./test/helpers/setup.js');
});

test('CI tests Node 20, 22 and 24, pins the browser tools and checks the test files too', () => {
  const ci = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'test.yml'), 'utf8');
  assert.match(ci, /node: \[20, 22, 24\]/);
  assert.match(ci, /node-version: \$\{\{ matrix\.node \}\}/);
  assert.match(ci, /fail-fast: false/);
  assert.match(ci, /playwright@\d+\.\d+\.\d+ axe-core@\d+\.\d+\.\d+/, 'exact versions, never "latest"');
  assert.ok(/for f in [^\n]*test\/\*\.js/.test(ci), 'the syntax check covers test/');
});

// ---- deploy.sh, run for real against a throwaway "origin" and "live" folder (bash and git needed) ----
const canDeploy = process.platform !== 'win32' && has('bash') && has('git');
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.org', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.org' };
const git = (cwd, ...args) => {
  const r = spawnSync('git', ['-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=master', ...args], { cwd, encoding: 'utf8', env: GIT_ENV });
  assert.strictEqual(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};

test('deploy.sh is valid bash and refuses to start until the backup is confirmed', { skip: !canDeploy && 'needs bash and git' }, () => {
  assert.strictEqual(spawnSync('bash', ['-n', path.join(ROOT, 'deploy.sh')]).status, 0);
  const live = tempDir('sr360-deploy-refuse-');
  fs.copyFileSync(path.join(ROOT, 'deploy.sh'), path.join(live, 'deploy.sh'));
  const env = { ...process.env }; delete env.SR360_BACKUP_DONE;
  const r = spawnSync('bash', [path.join(live, 'deploy.sh')], { encoding: 'utf8', env });
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /GO-LIVE-DATA-SAFETY\.md/);
  assert.match(r.stdout, /Back up now/);
  assert.match(r.stderr, /nothing was changed[\s\S]*--backup-done/);
});

test('deploy.sh tests the new code first: a failing test leaves the live folder as it was; a passing one switches and reloads', { timeout: 120000, skip: !canDeploy && 'needs bash and git' }, () => {
  const work = tempDir('sr360-deploy-');
  const origin = path.join(work, 'origin.git');
  const seed = path.join(work, 'seed');
  const live = path.join(work, 'live');
  const bin = path.join(work, 'bin');
  const data = path.join(work, 'data');
  const pm2Log = path.join(work, 'pm2.log');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'pm2'), '#!/bin/sh\necho "$@" >> "$PM2_LOG"\nexit 0\n', { mode: 0o755 });

  git(work, 'init', '-q', '--bare', origin);
  git(work, 'init', '-q', seed);
  const commit = (marker, testExit) => {
    fs.copyFileSync(path.join(ROOT, 'deploy.sh'), path.join(seed, 'deploy.sh'));
    fs.writeFileSync(path.join(seed, 'package.json'), JSON.stringify({ name: 'x', version: '0.0.0', private: true, scripts: { test: `node -e "process.exit(${testExit})"` } }));
    fs.writeFileSync(path.join(seed, 'marker.txt'), marker);
    git(seed, 'add', '-A');
    git(seed, 'commit', '-q', '-m', marker);
    git(seed, 'push', '-q', origin, 'HEAD:master');
    return git(seed, 'rev-parse', 'HEAD');
  };
  const first = commit('A', 0);
  git(work, 'clone', '-q', origin, live);

  const deploy = () => spawnSync('bash', [path.join(live, 'deploy.sh'), '--backup-done', 'master'], {
    cwd: live, encoding: 'utf8', timeout: 100000,
    env: { ...GIT_ENV, PATH: bin + path.delimiter + process.env.PATH, PM2_LOG: pm2Log, DATA_ROOT: data, TMPDIR: work, STUDENT_DETAILS_DATA_DIR: '/nonexistent-live-data' },
  });

  commit('B', 1); // the new code fails its tests
  const failed = deploy();
  assert.strictEqual(failed.status, 1, failed.stdout + failed.stderr);
  assert.match(failed.stderr, /tests failed\. The live code was NOT changed/);
  assert.strictEqual(git(live, 'rev-parse', 'HEAD'), first, 'the live folder is still on the old commit');
  assert.strictEqual(fs.readFileSync(path.join(live, 'marker.txt'), 'utf8'), 'A');
  assert.strictEqual(fs.existsSync(pm2Log), false, 'nothing was reloaded');
  assert.deepStrictEqual(fs.readdirSync(work).filter((n) => n.startsWith('sr360-deploy-')), [], 'the test folder is removed');
  assert.strictEqual(git(live, 'worktree', 'list').split('\n').length, 1, 'and forgotten by git');

  const good = commit('C', 0);
  const passed = deploy();
  assert.strictEqual(passed.status, 0, passed.stdout + passed.stderr);
  assert.strictEqual(git(live, 'rev-parse', 'HEAD'), good, 'the live folder is on the tested commit');
  assert.strictEqual(fs.readFileSync(path.join(live, 'marker.txt'), 'utf8'), 'C');
  assert.match(fs.readFileSync(pm2Log, 'utf8'), /^describe niec\nreload niec --update-env\nsave\n$/);
  assert.match(passed.stdout, /After the upload/);
  assert.ok(fs.existsSync(path.join(data, 'student-details')), 'the data folder is outside the code folder, as before');
});

test('deploy.sh refuses a data folder inside the code folder', { timeout: 60000, skip: !canDeploy && 'needs bash and git' }, () => {
  const live = tempDir('sr360-deploy-inside-');
  git(live, 'init', '-q');
  fs.copyFileSync(path.join(ROOT, 'deploy.sh'), path.join(live, 'deploy.sh'));
  const r = spawnSync('bash', [path.join(live, 'deploy.sh'), '--backup-done'], { encoding: 'utf8', env: { ...GIT_ENV, DATA_ROOT: path.join(live, 'data') } });
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /inside the code folder/);
});
