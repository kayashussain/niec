// The live review of 10 Dec 2026: at the foot of Admin's Today the round "Back to the top" button sat over the last task's "…"
// button. While the button shows, the page gets room under it (html.sr360-top-room body::after), so the last row scrolls clear.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('the page gets room under it while Back to the top shows, and loses it at the top', () => {
  const src = read('shared/ui.js');
  const start = src.indexOf('// Back to the top');
  const end = src.indexOf('})();', start) + 5;
  const block = src.slice(start, end);
  const classes = new Set();
  let onScroll = null;
  const btn = { classList: { toggle() {} }, addEventListener() {}, setAttribute() {} };
  const sandbox = {
    window: { scrollY: 0, innerHeight: 768, addEventListener: (t, f) => { if (t === 'scroll') onScroll = f; }, matchMedia: () => ({ matches: false }) },
    document: {
      documentElement: { classList: { toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); } } },
      createElement: () => btn, body: { append() {} },
    },
    requestAnimationFrame: (f) => f(),
  };
  vm.runInNewContext(block, sandbox);
  sandbox.window.scrollY = 2000; onScroll();
  assert.ok(classes.has('sr360-top-room'));
  sandbox.window.scrollY = 0; onScroll();
  assert.ok(!classes.has('sr360-top-room'));
  assert.match(read('shared/ui.css'), /html\.sr360-top-room body::after \{ content: ''; display: block; height: 64px; \}/);
});
