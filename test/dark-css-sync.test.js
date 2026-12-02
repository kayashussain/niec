// shared/dark.css is written by scripts/build-dark.js from the light style files, and the fingerprints of apple.css and dark.css are
// written into shared/header.js by the same run. A change to a light style without running the script leaves dark mode behind (or,
// with the fingerprint, keeps an old style sheet in every browser for a year), so the committed files are checked here.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { buildDark, styleVersions, stampHeader, STAMP_RE } = require('../scripts/build-dark');

const ROOT = path.join(__dirname, '..');
const FIX = 'run "node scripts/build-dark.js" and commit shared/dark.css and shared/header.js';

test('shared/dark.css is exactly what scripts/build-dark.js writes from the light style files', () => {
  const built = buildDark();
  const committed = fs.readFileSync(path.join(ROOT, 'shared', 'dark.css'), 'utf8');
  if (built !== committed) {
    const a = built.split('\n'); const b = committed.split('\n');
    const at = a.findIndex((line, i) => line !== b[i]);
    assert.fail(`shared/dark.css is out of date (first difference at line ${at + 1}: "${(b[at] || '').slice(0, 120)}" should be "${(a[at] || '').slice(0, 120)}"): ${FIX}`);
  }
});

test('header.js carries the current fingerprints of apple.css and dark.css', () => {
  const header = fs.readFileSync(path.join(ROOT, 'shared', 'header.js'), 'utf8');
  const line = header.match(STAMP_RE);
  assert.ok(line, 'header.js has its STYLE_VERSION line');
  const v = styleVersions();
  assert.match(v.apple, /^[\w-]{10}$/);
  assert.match(v.dark, /^[\w-]{10}$/);
  assert.strictEqual(stampHeader(header, v), header, `the fingerprints in header.js are stale: ${FIX}`);
});

test('the fingerprint changes when the file changes, so a new look reaches every browser at once', () => {
  const header = "const STYLE_VERSION = { apple: 'old', dark: 'old' }; // written by scripts/build-dark.js";
  assert.strictEqual(stampHeader(header, { apple: 'A1', dark: 'D1' }), "const STYLE_VERSION = { apple: 'A1', dark: 'D1' }; // written by scripts/build-dark.js");
  const a = styleVersions(Buffer.from('a')).dark; const b = styleVersions(Buffer.from('b')).dark;
  assert.notStrictEqual(a, b);
});
