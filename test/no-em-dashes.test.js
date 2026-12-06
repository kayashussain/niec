const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

// The owner asked for no em dashes anywhere (pages, emails, documents, comments). The pattern is built
// from character codes so this file itself does not contain one.
const DASHES = new RegExp('[' + String.fromCharCode(0x2014, 0x2013) + ']');
const ROOT = path.join(__dirname, '..');
// The demo folder and the copy of the live data are never in git and hold data written elsewhere (made-up students, the partner
// portal's own texts), not the project's own words.
const SKIP = new Set(['node_modules', '.git', '.claude', 'demo-data', 'live-data']);
// Third-party libraries bundled as they come from npm (their own text, not the project's): mammoth (Word documents) and Motion.
const VENDOR = new Set(['shared/mammoth.js', 'shared/motion-lib.js']);
const TEXT = /\.(js|mjs|cjs|html|css|md|json|jsonl|yaml|yml|sh|txt|py|svg)$|^\.gitignore$/;

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (TEXT.test(entry.name)) yield full;
  }
}
// The project's own files are the ones in git (scratch folders, zips and the ignored data files are not); a copy without git is walked.
function* files() {
  let list = null;
  try { list = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean); } catch (e) { list = null; }
  if (!list) { yield* walk(ROOT); return; }
  for (const rel of list) {
    if (rel.split('/').some((p) => SKIP.has(p)) || VENDOR.has(rel) || !TEXT.test(path.basename(rel))) continue;
    const full = path.join(ROOT, rel);
    if (fs.existsSync(full)) yield full;
  }
}

test('no em dashes or en dashes in any project file', () => {
  const found = [];
  for (const file of files()) {
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (DASHES.test(line)) found.push(`${path.relative(ROOT, file)}:${i + 1}: ${line.trim().slice(0, 80)}`);
    });
  }
  assert.deepStrictEqual(found, []);
});
