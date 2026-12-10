// Review 7 on the student card (10 Dec 2026), three small things:
//   1. A tall picture (JPG/PNG) in the document viewer is fitted whole into it (no scrolling); a click on a picture larger than the
//      viewer shows it at its actual size (scrolled inside the viewer) and a second click fits it again; the pointer is a zoom in or out.
//   2. The "Change" menu of a document by keyboard: arrow Up and Down between its items (round), Home and End, Escape closes it and gives
//      the keyboard back to "Change", Tab closes it; a click outside closes it.
//   3. "Remove this file?" and the upload window by keyboard: the safe button (Cancel) has the keyboard first, Escape cancels, and the
//      keyboard goes back to "Change".
// Made-up students and accounts only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { launchOffline } = require('./helpers/offline-browser');
const { startServer } = require('./helpers/card-files-server');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* not installed: the browser test is skipped */ }
const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');

// A plain grey PNG of the given size (a "scanned page" much taller than the screen).
function png(w, hgt) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(hgt, 4); ihdr[8] = 8; ihdr[9] = 0; // 8-bit grey
  const raw = Buffer.alloc((w + 1) * hgt, 0xc8); for (let y = 0; y < hgt; y += 1) raw[y * (w + 1)] = 0;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

test('the viewer, the Change menu, Remove this file? and the upload window, by mouse and keyboard', { timeout: 240000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  t.after(() => browser.close());
  const { client, base } = await startServer(t);
  const owner = await client('owner');
  assert.strictEqual((await owner.upload('app1', 'academics', '.png', png(900, 3200), 1)).status, 200);
  assert.strictEqual((await owner.upload('app1', 'statement-of-purpose', '.png', png(120, 90), 1)).status, 200);
  assert.strictEqual((await owner.upload('app1', 'curriculum-vitae', '.pdf', PDF)).status, 200);

  for (const width of [1366, 910, 2040]) {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width, height: width === 1366 ? 768 : Math.round(width * 768 / 1366) } });
    assert.ok((await ctx.request.post('/api/login', { data: { username: 'asha', password: PASSWORD } })).ok());
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => { if (!/Transition was aborted/.test(e.message)) errors.push(e.message); });
    await page.goto('/student?id=app1');
    await page.getByRole('tab', { name: /^Application/ }).click();
    await page.locator('.lg-docs').waitFor();
    const row = (name) => page.locator('.lg-docs .nc-doc', { hasText: name });

    // 1. A tall picture fits whole: no scrolling in the viewer, the picture inside the window.
    await row('Academics').getByRole('button', { name: 'View' }).click();
    const viewer = page.locator('dialog.lg-viewer[open]');
    const pic = viewer.locator('.lg-pic-view');
    await pic.locator('img').evaluate((img) => (img.complete && img.naturalWidth ? null : new Promise((ok) => img.addEventListener('load', ok))));
    await page.waitForFunction(() => document.querySelector('.lg-pic-view.can-zoom'));
    const fit = await viewer.evaluate((d) => {
      const p = d.querySelector('.lg-pic-view'); const img = p.querySelector('img'); const r = img.getBoundingClientRect(); const pr = p.getBoundingClientRect(); const dr = d.getBoundingClientRect();
      const body = d.querySelector('.p-dialog-body');
      return { scrolls: p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1, bodyScrolls: body.scrollHeight > body.clientHeight + 1, dialogScrolls: d.scrollHeight > d.clientHeight + 1,
        inside: r.top >= pr.top - 1 && r.bottom <= pr.bottom + 1 && r.left >= pr.left - 1 && r.right <= pr.right + 1, inWindow: dr.top >= 0 && dr.bottom <= innerHeight + 1 && dr.left >= 0 && dr.right <= innerWidth + 1,
        ratio: Math.abs(r.width / r.height - 900 / 3200) < 0.02, cursor: getComputedStyle(img).cursor, docWide: document.documentElement.scrollWidth <= innerWidth + 1 };
    });
    assert.deepStrictEqual(fit, { scrolls: false, bodyScrolls: false, dialogScrolls: false, inside: true, inWindow: true, ratio: true, cursor: 'zoom-in', docWide: true }, `at ${width}`);
    // A click: the actual size, scrolled inside the viewer; a second click fits it again.
    await pic.locator('img').click();
    const actual = await pic.evaluate((p) => ({ on: p.classList.contains('is-actual'), scrolls: p.scrollHeight > p.clientHeight + 1, h: p.querySelector('img').getBoundingClientRect().height, cursor: getComputedStyle(p.querySelector('img')).cursor }));
    assert.ok(actual.on && actual.scrolls && actual.cursor === 'zoom-out', JSON.stringify(actual));
    await pic.locator('img').click({ position: { x: 10, y: 10 } });
    assert.strictEqual(await pic.evaluate((p) => p.classList.contains('is-actual') || p.scrollHeight > p.clientHeight + 1), false);
    // By keyboard too: the picture is reached and Enter toggles it.
    await pic.locator('img').focus();
    await page.keyboard.press('Enter');
    assert.ok(await pic.evaluate((p) => p.classList.contains('is-actual')));
    await page.keyboard.press('Enter');
    await viewer.locator('.p-dialog-head').getByRole('button', { name: 'Close' }).click();
    await viewer.waitFor({ state: 'detached' });

    if (width === 1366) {
      // A small picture is shown as it is: nothing to zoom, an ordinary pointer.
      await row('Statement of Purpose').getByRole('button', { name: 'View' }).click();
      const small = page.locator('dialog.lg-viewer[open] .lg-pic-view');
      await small.locator('img').evaluate((img) => (img.complete && img.naturalWidth ? null : new Promise((ok) => img.addEventListener('load', ok))));
      await page.waitForTimeout(100);
      assert.deepStrictEqual(await small.evaluate((p) => ({ zoom: p.classList.contains('can-zoom'), cursor: getComputedStyle(p.querySelector('img')).cursor, asIs: Math.abs(p.querySelector('img').getBoundingClientRect().width / (parseFloat(getComputedStyle(p.closest('dialog')).getPropertyValue('--vz')) || 1) - 120) <= 2 })), { zoom: false, cursor: 'auto', asIs: true });
      await small.locator('img').click();
      assert.strictEqual(await small.evaluate((p) => p.classList.contains('is-actual')), false);
      await page.keyboard.press('Escape');
      await page.locator('dialog.lg-viewer').waitFor({ state: 'detached' });

      // 2. The Change menu by keyboard.
      const change = row('Curriculum Vitae').getByRole('button', { name: 'Change' });
      await change.focus();
      await page.keyboard.press('Enter');
      const menu = row('Curriculum Vitae').locator('[role="menu"]');
      await menu.waitFor();
      const focused = () => page.evaluate(() => document.activeElement.textContent.trim());
      assert.strictEqual(await focused(), 'Upload a new file (replaces this one)');
      await page.keyboard.press('ArrowDown'); assert.strictEqual(await focused(), 'Add another file');
      await page.keyboard.press('ArrowDown'); assert.strictEqual(await focused(), 'Remove this file');
      await page.keyboard.press('ArrowDown'); assert.strictEqual(await focused(), 'Upload a new file (replaces this one)', 'round');
      await page.keyboard.press('ArrowUp'); assert.strictEqual(await focused(), 'Remove this file', 'round, upwards');
      await page.keyboard.press('Home'); assert.strictEqual(await focused(), 'Upload a new file (replaces this one)');
      await page.keyboard.press('End'); assert.strictEqual(await focused(), 'Remove this file');
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'detached' });
      assert.ok(await change.evaluate((b) => b === document.activeElement && b.getAttribute('aria-expanded') === 'false'), 'Escape: back to Change');
      assert.strictEqual(await page.locator('dialog[open]').count(), 0, 'Escape closed the menu only, not the card');
      // Tab closes it and goes on from Change.
      await page.keyboard.press('Enter'); await menu.waitFor();
      await page.keyboard.press('Tab');
      await menu.waitFor({ state: 'detached' });
      assert.ok(await change.evaluate((b) => b !== document.activeElement && Boolean(b.compareDocumentPosition(document.activeElement) & Node.DOCUMENT_POSITION_FOLLOWING)), 'Tab: on to what follows Change');
      // A click outside closes it.
      await change.click(); await menu.waitFor();
      await page.locator('.lg-docs .nc-doc-name').first().click();
      await menu.waitFor({ state: 'detached' });

      // 3. Remove this file? by keyboard: Cancel first, Escape cancels, back to Change; nothing removed.
      await change.focus(); await page.keyboard.press('Enter'); await menu.waitFor();
      await page.keyboard.press('End'); await page.keyboard.press('Enter');
      const q = page.locator('dialog.ui-dialog[open]');
      await q.waitFor();
      assert.strictEqual(await page.evaluate(() => document.activeElement.textContent.trim()), 'Cancel', 'the safe button first');
      await page.keyboard.press('Escape');
      await q.waitFor({ state: 'detached' });
      assert.ok(await change.evaluate((b) => b === document.activeElement), 'Escape: back to Change');
      assert.strictEqual(await row('Curriculum Vitae').getByRole('button', { name: 'View' }).count(), 1, 'nothing removed');
      // Enter on the first button (Cancel) does not remove either.
      await page.keyboard.press('Enter'); await menu.waitFor(); await page.keyboard.press('End'); await page.keyboard.press('Enter');
      await q.waitFor(); await page.keyboard.press('Enter'); await q.waitFor({ state: 'detached' });
      assert.ok(await change.evaluate((b) => b === document.activeElement));
      assert.strictEqual(await row('Curriculum Vitae').getByRole('button', { name: 'View' }).count(), 1, 'Enter on Cancel removed nothing');

      // The upload window by keyboard: the file box first (nothing is sent until a file is chosen), Escape closes it, back to Change.
      await page.keyboard.press('Enter'); await menu.waitFor(); await page.keyboard.press('Enter');
      const up = page.locator('dialog.p-dialog[open]');
      await up.waitFor();
      await page.waitForFunction(() => document.activeElement && document.activeElement.type === 'file');
      assert.strictEqual(await up.getByRole('button', { name: /^Upload/ }).isDisabled(), true, 'Upload waits for a file');
      await page.keyboard.press('Escape');
      await up.waitFor({ state: 'detached' });
      assert.ok(await change.evaluate((b) => b === document.activeElement), 'Escape: back to Change');
      // Cancel by keyboard too.
      await page.keyboard.press('Enter'); await menu.waitFor(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
      await up.waitFor();
      await up.getByRole('button', { name: 'Cancel' }).focus();
      await page.keyboard.press('Enter');
      await up.waitFor({ state: 'detached' });
      assert.ok(await change.evaluate((b) => b === document.activeElement), 'Cancel: back to Change');
    }
    assert.deepStrictEqual(errors, [], `at ${width}`);
    await ctx.close();
  }
});

test('the code: the picture fitted with object-fit contain, the zoom pointers, the menu keys', () => {
  const css = fs.readFileSync(path.join(ROOT, 'student-details', 'simple-card.css'), 'utf8');
  const page = fs.readFileSync(path.join(ROOT, 'student-details', 'student-page.js'), 'utf8');
  assert.match(css, /\.lg-pic-view img \{[^}]*max-height: 100% !important;[^}]*object-fit: contain !important;/);
  assert.match(css, /\.lg-pic-view\.can-zoom img \{ cursor: zoom-in !important; \}/);
  assert.match(css, /\.lg-pic-view\.is-actual img \{[^}]*cursor: zoom-out !important;/);
  assert.match(page, /ArrowDown: \(at \+ 1\) % all\.length, ArrowUp: \(at - 1 \+ all\.length\) % all\.length, Home: 0, End: all\.length - 1/);
  assert.match(page, /const back = openMenu\.opener; closeMenu\(\); if \(back && back\.isConnected\) back\.focus/);
});
