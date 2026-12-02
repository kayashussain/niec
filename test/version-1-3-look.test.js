// Version 1.3, look and feel: one consistent, polished front end on the approved look (apple.css). Guards for each fix, read from
// the files themselves, so a later change that brings a weak focus ring, a text-character icon or a stale dark.css back is caught.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const noComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

test('the keyboard focus ring is solid #0071e3 (3:1 or more), never the pale 2:1 glow', () => {
  const apple = noComments(read('shared/apple.css'));
  const rings = apple.split('\n').filter((l) => /:focus(-visible)?\b/.test(l) && /(outline|box-shadow)\s*:[^;]*rgba\(0, 113, 227, \.(3|35|4|45|5)\)/.test(l));
  assert.deepStrictEqual(rings, [], 'a focus ring still uses a pale rgba blue');
  // two screen pixels at the page zoom (a plain 2px line is drawn one pixel wide at zoom .82)
  assert.match(apple, /html:root \{ --sr360-ring: calc\(2\.5px \/ var\(--sr360-z, 1\)\); \}/);
  assert.match(apple, /html:root body :focus-visible \{ outline: var\(--sr360-ring\) solid #0071e3; outline-offset: 2px;/);
  assert.match(apple, /\[tabindex\]\):focus-visible \{ outline: var\(--sr360-ring\) solid #0071e3; outline-offset: 2px; \}/);
  // a text field gets the same ring just inside its edge, whatever its own box-shadow does
  assert.match(apple, /select, textarea\):focus-visible \{ outline-offset: calc\(-1 \* var\(--sr360-ring\)\); \}/);
});

test('every page with the menu gets a "Skip to content" link that is hidden until it has focus', () => {
  const header = read('shared/header.js');
  assert.ok(header.includes("skip.className = 'niec-skip'"));
  assert.ok(header.includes("textContent = 'Skip to content'"));
  assert.ok(header.includes('document.body.prepend(skip)'));
  const css = read('shared/header.css');
  assert.match(css, /\.niec-skip \{[^}]*position: fixed;[^}]*transform: translateY\(-300%\);/);
  assert.match(css, /\.niec-skip:focus, \.niec-skip:focus-visible \{ transform: none;/);
});
