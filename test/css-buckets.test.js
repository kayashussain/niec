// Version 1.5 (speed): the server sends each style sheet with its rules written so the browser can file them (shared/css-buckets.js):
// a rule ending in a list, such as "body :is(h1, .btn)", was tried on every element of every page; it is sent as one selector per name
// in the list. Checked here: the same weight (specificity) for every selector it writes, in every style file of the portal; the browser
// keeps every rule; every element matches exactly the same rules; and on real pages, light and dark, for Admin, the Application Team,
// the Mock Team and a branch, every property of every element (and of its ::before and ::after) is exactly what it was.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { tempDir } = require('./helpers/temp-dir');
const { launchOffline } = require('./helpers/offline-browser');
const { fileableCss, splitSelector } = require('../shared/css-buckets');
const { stripCssComments } = require('../shared/server-utils');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* skipped below */ }
const ROOT = path.join(__dirname, '..');
const CSS_FILES = ['shared', 'student-details'].flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.css')).map((f) => path.join(d, f)));
const source = (rel) => stripCssComments(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

// An independent count of a selector's weight [ids, classes, types], written for this test.
function specificity(sel) {
  const w = [0, 0, 0];
  let i = 0;
  const s = sel;
  const add = (x) => { w[0] += x[0]; w[1] += x[1]; w[2] += x[2]; };
  const argOf = () => { let d = 0; const start = i; for (; i < s.length; i += 1) { if (s[i] === '(') d += 1; else if (s[i] === ')') { d -= 1; if (d === 0) { i += 1; break; } } } return s.slice(start + 1, i - 1); };
  const topSplit = (list) => { const out = []; let d = 0; let cur = ''; for (const ch of list) { if (ch === '(' || ch === '[') d += 1; if (ch === ')' || ch === ']') d -= 1; if (ch === ',' && d === 0) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
  const max = (list) => topSplit(list).map((x) => specificity(x.trim())).reduce((a, b) => (b[0] > a[0] || (b[0] === a[0] && (b[1] > a[1] || (b[1] === a[1] && b[2] > a[2]))) ? b : a), [0, 0, 0]);
  while (i < s.length) {
    const ch = s[i];
    if (ch === '#') { w[0] += 1; i += 1; while (i < s.length && /[\w-]/.test(s[i])) i += 1; }
    else if (ch === '.') { w[1] += 1; i += 1; while (i < s.length && /[\w-]/.test(s[i])) i += 1; }
    else if (ch === '[') { w[1] += 1; while (i < s.length && s[i] !== ']') i += 1; i += 1; }
    else if (ch === ':' && s[i + 1] === ':') { w[2] += 1; i += 2; while (i < s.length && /[\w-]/.test(s[i])) i += 1; if (s[i] === '(') argOf(); }
    else if (ch === ':') {
      i += 1; const start = i; while (i < s.length && /[\w-]/.test(s[i])) i += 1;
      const name = s.slice(start, i).toLowerCase();
      if (s[i] === '(') { const arg = argOf(); if (name === 'where') continue; if (['is', 'not', 'has', 'matches'].includes(name)) add(max(arg)); else w[1] += 1; }
      else w[1] += 1;
    } else if (/[a-zA-Z]/.test(ch)) { w[2] += 1; while (i < s.length && /[\w-]/.test(s[i])) i += 1; }
    else i += 1;
  }
  return w;
}

// Every style rule's selectors, in every style file (inside @media and @supports too).
function selectorsOf(css) {
  const out = [];
  const walk = (text) => {
    let i = 0;
    while (i < text.length) {
      let j = i; let depth = 0; let q = '';
      for (; j < text.length; j += 1) { const c = text[j]; if (q) { if (c === q && text[j - 1] !== '\\') q = ''; continue; } if (c === '"' || c === "'") { q = c; continue; } if (c === '(' || c === '[') depth += 1; if (c === ')' || c === ']') depth -= 1; if ((c === '{' || c === ';' || c === '}') && depth === 0) break; }
      if (j >= text.length) break;
      if (text[j] !== '{') { i = j + 1; continue; }
      const head = text.slice(i, j).trim();
      let d = 1; let k = j + 1; q = ''; let p = 0;
      for (; k < text.length && d > 0; k += 1) { const c = text[k]; if (q) { if (c === q && text[k - 1] !== '\\') q = ''; continue; } if (c === '"' || c === "'") { q = c; continue; } if (c === '(') p += 1; else if (c === ')') p -= 1; else if (p <= 0 && c === '{') d += 1; else if (p <= 0 && c === '}') d -= 1; }
      const body = text.slice(j + 1, k - 1);
      if (/^@(media|supports|container|layer)/.test(head)) walk(body);
      else if (!head.startsWith('@') && !body.includes('{')) out.push(head);
      i = k;
    }
  };
  walk(css);
  return out;
}
const topList = (list) => { const out = []; let d = 0; let cur = ''; let q = ''; for (const ch of list) { if (q) { cur += ch; if (ch === q) q = ''; continue; } if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; } if (ch === '(' || ch === '[') d += 1; if (ch === ')' || ch === ']') d -= 1; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; };

test('every selector it writes weighs exactly what the one it replaces weighed, in every style file of the portal', () => {
  let split = 0;
  for (const rel of CSS_FILES) {
    for (const head of selectorsOf(source(rel))) {
      for (const sel of topList(head)) {
        const out = splitSelector(sel);
        if (out.length === 1 && out[0] === sel) continue;
        split += 1;
        const want = specificity(sel);
        out.forEach((o) => assert.deepStrictEqual(specificity(o), want, `${rel}: ${sel}\n  -> ${o}`));
      }
    }
  }
  assert.ok(split > 200, `the lists are split (${split})`);
});

test('the forms it splits and the forms it keeps as written', () => {
  assert.deepStrictEqual(splitSelector('.app-chrome body :is(p, .btn, a)'),
    ['.app-chrome body :where(p):not(.sr360-pad)', '.app-chrome body :where(.btn):not(.sr360-pad)', '.app-chrome body :where(a):not(.sr360-pad)']);
  assert.deepStrictEqual(splitSelector('x :is(.a, .b):hover::before'), ['x :where(.a):not(.sr360-pad):hover::before', 'x :where(.b):not(.sr360-pad):hover::before']);
  assert.deepStrictEqual(splitSelector('x :where(.a, button)'), ['x :where(.a)', 'x :where(button)']);
  // The list weighs as its heaviest name (".b > i": a class and a type); each selector written carries that weight.
  assert.deepStrictEqual(splitSelector('h :is(.a, .b > i)'), ['h :where(.a):not(.sr360-pad):not(sr360-pad)', 'h :where(.b > i):not(.sr360-pad):not(sr360-pad)']);
  // Speed (10 Dec 2026): a name with a combinator in it is filed by its own last part, and one whose last part is itself a list is
  // split first; each keeps the weight of the whole list (":has()" weighs as its heaviest argument, as ":is()").
  assert.deepStrictEqual(splitSelector('h :where(main.ac-page .tile-label, .ev-band > div > span)'), ['h :where(main.ac-page .tile-label)', 'h :where(.ev-band > div > span)']);
  assert.deepStrictEqual(splitSelector('h :is(.tda-seg > .tda-view, .tabs > :is(button, a)):hover'),
    ['h :where(.tda-seg > .tda-view):not(.sr360-pad):not(.sr360-pad):hover', 'h :where(.tabs>:where(button):not(sr360-pad)):not(.sr360-pad):not(.sr360-pad):hover', 'h :where(.tabs>:where(a):not(sr360-pad)):not(.sr360-pad):not(.sr360-pad):hover']);
  assert.deepStrictEqual(splitSelector('td :is(.f.e, select.s:has(> option:checked))'),
    ['td :where(.f.e):not(.sr360-pad):not(.sr360-pad):not(sr360-pad):not(sr360-pad)', 'td :where(select.s:has(> option:checked)):not(.sr360-pad):not(.sr360-pad):not(sr360-pad):not(sr360-pad)']);
  // A name whose own last part cannot be filed stays in the list with the others like it.
  assert.deepStrictEqual(splitSelector('x :where(.a .b, .c *)'), ['x :where(.a .b)', 'x :where(.c *)']);
  for (const keep of ['x :where(.r.head *, .d.head *)', 'b :is(main.p, body.q main.p) :not(svg)']) assert.deepStrictEqual(splitSelector(keep), [keep]);
  // Kept as written: already filed, nothing to file, an unknown state, an escaped name, a pseudo-element inside the list.
  for (const keep of ['.a :is(.b, .c).d', 'x *', 'x :focus-visible', 'x :is(.a, :-moz-focusring)', 'x :is(.w-1\\/2, .b)', 'x :is(.a, ::before)']) assert.deepStrictEqual(splitSelector(keep), [keep]);
  // Rules with rules inside them, @font-face and @keyframes are sent as they are.
  const css = '@font-face{font-family:x;src:url(a.woff2)}@keyframes k{from{opacity:0}to{opacity:1}}.n{&:hover{color:red}}';
  assert.strictEqual(fileableCss(css), css);
});

const { freePort } = require('./helpers/free-port'); // a port nothing else takes meanwhile (helpers/free-port.js)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('in the browser: every rule kept, every element matched by the same rules, every style the same', { timeout: 1500000, skip: !playwright && 'Playwright is not installed' }, async (t) => {
  let browser;
  try { browser = await launchOffline(playwright); } catch (e) { t.skip('no Chromium browser available'); return; }
  // The made-up students of the demo (scripts/demo-data.js), with its accounts, as scripts/local-demo.js makes them.
  const dir = tempDir('sr360-buckets-');
  const { buildDemo } = require('../scripts/demo-data');
  const { hashPassword } = require('../shared/accounts');
  const { localDate } = require('../shared/server-utils');
  const demo = buildDemo({ today: localDate() });
  demo.workbook.sheets.forEach((sh) => { sh.rows = sh.rows.slice(0, 80); }); // enough to fill every page (styles do not depend on how many)
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook); write('cards.json', { cards: demo.cards }); write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b }); write('agents.json', { universities: demo.agents });
  const hash = hashPassword('Demo-Password-2026');
  const person = (username, role, departments) => ({ id: username + '0000000000'.slice(username.length), username, name: username + ' Demo', email: '', role, departments, passwordHash: hash, mustChangePassword: false, disabled: false, createdAt: new Date().toISOString() });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']), person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan'])] });
  fs.mkdirSync(path.join(dir, 'incentive'), { recursive: true });
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: path.join(dir, 'incentive'), SR360_DEMO: '1' };
  delete env.ANTHROPIC_API_KEY;
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(ROOT, 'student-details'), env, stdio: 'ignore' });
  t.after(async () => { server.kill(); await browser.close(); });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 240 && !up; i += 1) { try { up = (await fetch(base + '/login')).ok; } catch (e) { /* not up yet */ } if (!up) await wait(250); }
  assert.ok(up, 'the test server started');

  const sources = Object.fromEntries(CSS_FILES.map((rel) => ['/' + path.basename(rel), source(rel)]));
  const splitRules = CSS_FILES.flatMap((rel) => selectorsOf(source(rel)).flatMap((head) => topList(head)).map((sel) => [sel, splitSelector(sel)]).filter(([sel, out]) => !(out.length === 1 && out[0] === sel)));

  const look = async (user, url, theme, width = 1366) => {
    const ctx = await browser.newContext({ baseURL: base, viewport: { width, height: 768 }, reducedMotion: 'reduce' });
    await ctx.addInitScript((th) => { try { localStorage.setItem('sr360Theme', th); } catch (e) { /* default */ } }, theme);
    assert.ok((await ctx.request.post('/api/login', { data: { username: user, password: 'Demo-Password-2026' } })).ok(), `${user} logs in`);
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => { /* the universities' photos */ });
    // The menu (header.js) adds the team's look (chrome.css) once it knows the account: waited for, with every sheet loaded, up to
    // 30 s on a busy machine. A fixed wait alone sometimes froze the page before it ("the page's sheets (3)", night review 8 Dec 2026);
    // if it never comes, the checks below say so.
    await page.waitForFunction(() => !!document.querySelector('link[data-chrome]') && [...document.querySelectorAll('link[rel="stylesheet"]')].every((l) => l.sheet), null, { timeout: 30000 }).catch(() => { /* reported by the checks below */ });
    await page.waitForTimeout(1500);
    const label = `${user} ${url} ${theme} ${width}`;
    // The browser keeps every rule of every sheet as sent (a selector it could not read would drop its whole rule).
    const counts = await page.evaluate(() => [...document.styleSheets].filter((s) => s.href).map((s) => {
      const n = (rules) => [...rules].reduce((a, r) => a + 1 + (r.cssRules ? n(r.cssRules) : 0), 0);
      return [new URL(s.href).pathname, n(s.cssRules)];
    }));
    // Every element matches a split rule exactly when it matches the rule as written.
    const mismatch = await page.evaluate((rules) => {
      const els = [document.documentElement, ...document.querySelectorAll('*')];
      const bad = [];
      for (const [sel, out] of rules) {
        if (/::/.test(sel)) continue;
        let a; try { a = els.map((e) => e.matches(sel)); } catch (e) { continue; }
        const b = els.map((e) => out.some((o) => e.matches(o)));
        if (a.some((v, i) => v !== b[i])) bad.push(sel);
      }
      return bad;
    }, splitRules);
    assert.deepStrictEqual(mismatch, [], `${label}: the same elements match`);
    // The page as it stands, frozen (no scripts), drawn twice in the same size of window: with each sheet as the server sends it and as
    // it is written in the repository, in the same place. Nothing on the page can change between the two.
    const frozen = await page.evaluate(() => {
      const doc = document.documentElement.cloneNode(true);
      doc.querySelectorAll('script').forEach((x) => x.remove());
      const joined = [];
      const links = [...doc.querySelectorAll('link[rel="stylesheet"]')].map((l, i) => { const href = l.href; joined.push(l.getAttribute('data-css') || ''); l.replaceWith(Object.assign(document.createElement('style'), { textContent: `/*sheet ${i}*/` })); return href; });
      return { html: '<!doctype html>' + doc.outerHTML, links, joined };
    });
    // A page's own sheets may come joined in one file (speed, 7 Dec 2026), which names them in data-css: counted and checked by name.
    const names = frozen.links.flatMap((h, i) => (frozen.joined[i] ? frozen.joined[i].split(' ') : [new URL(h).pathname.replace(/^.*\//, '')]));
    assert.ok(names.length >= 4, `${label}: the page's sheets (${names.length})`);
    // Each sheet once, the shared ones in the same order on every page (dark mode used to load apple.css twice on a first open).
    assert.deepStrictEqual(names.filter((n, i) => names.indexOf(n) !== i), [], `${label}: no sheet twice (${names.join(' ')})`);
    const ORDER = ['theme.css', 'dark.css', 'apple.css', 'chrome.css'];
    const shared = names.filter((n) => ORDER.includes(n));
    assert.deepStrictEqual(shared, [...shared].sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y)), `${label}: in order (${names.join(' ')})`);
    if (theme === 'dark') assert.ok(names.includes('dark.css'), `${label}: the dark sheet`);
    // maxRetries: a request sent on a kept-alive socket the server closed at that moment is reset (ECONNRESET, seen on GitHub's
    // runner); Playwright sends it again, as a browser does. An answer that comes back is checked as before.
    const getText = async (href) => (await ctx.request.get(href, { maxRetries: 2 })).text();
    const sent = await Promise.all(frozen.links.map(getText));
    const asWritten = frozen.links.map((href, i) => (frozen.joined[i] && frozen.joined[i].split(' ').every((f) => sources['/' + f] != null)
      ? frozen.joined[i].split(' ').map((f) => sources['/' + f]).join('\n')
      : sources[new URL(href).pathname.replace(/^.*\//, '/')] ?? sent[i]));
    assert.ok(sent.some((css, i) => css !== asWritten[i]), `${label}: the server sends some sheet rewritten`);
    const drawWith = async (sheets) => {
      const p = await ctx.newPage();
      // Pictures are left out of both (they change no style, and the test server cannot fetch the universities' photos offline).
      await p.route('**/*', (r) => {
        const type = r.request().resourceType();
        if (type === 'document') return r.fulfill({ contentType: 'text/html', body: sheets.reduce((h, css, i) => h.replace(`/*sheet ${i}*/`, () => css), frozen.html) });
        return type === 'image' ? r.abort() : r.continue();
      });
      await p.goto(base + '/frozen-copy', { waitUntil: 'load' });
      // Settled: every font the page uses loaded, and two frames drawn.
      await p.evaluate(async () => {
        const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
        for (let i = 0; i < 3; i += 1) {
          document.body.offsetHeight; // eslint-disable-line no-unused-expressions
          await document.fonts.ready;
          await frame(); await frame();
        }
      });
      // Each element's styles (and its ::before's and ::after's), as one line; only a fingerprint of each leaves the page, and the lines
      // themselves only for the elements asked for (those whose fingerprints differ).
      const read = (only) => p.evaluate((wanted) => {
        const els = [document.documentElement, ...document.querySelectorAll('body, body *:not(style)')];
        const line = (k) => {
          // Speed round 2 (10 Dec 2026): each element's ::selection too (the colours of selected words), which the server writes for
          // the children of what a rule names (shared/css-buckets.js selectionByInheritance).
          const el = els[Math.floor(k / 4)]; const pe = [null, '::before', '::after', '::selection'][k % 4];
          const cs = getComputedStyle(el, pe); const t = [];
          // A ::before or ::after with nothing in it is not drawn: only that is compared.
          if ((pe === '::before' || pe === '::after') && /^(none|normal)$/.test(cs.content)) t.push('content:' + cs.content);
          else for (let i = 0; i < cs.length; i += 1) t.push(cs[i] + ':' + cs.getPropertyValue(cs[i]));
          return [`@${el.tagName}#${el.id}.${String(el.className && el.className.baseVal != null ? el.className.baseVal : el.className).trim().replace(/\s+/g, '.')}${pe || ''}`].concat(t.sort()).join(';');
        };
        if (wanted) return wanted.map(line);
        const hash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + ':' + str.length; };
        return Array.from({ length: els.length * 4 }, (_, k) => hash(line(k)));
      }, only || null);
      const out = { prints: await read(), lines: null };
      return { ...out, read, close: () => p.close() };
    };
    const served = await drawWith(sent);
    const written = await drawWith(asWritten);
    assert.ok(served.prints.length > 300, `${label}: ${served.prints.length / 4} elements compared`);
    assert.strictEqual(written.prints.length, served.prints.length, `${label}: the same elements`);
    const differ = served.prints.map((h, i) => (h === written.prints[i] ? null : i)).filter((i) => i !== null);
    const [a, b] = differ.length ? [await served.read(differ.slice(-5)), await written.read(differ.slice(-5))] : [[], []];
    await served.close(); await written.close();
    // Reported: the last (innermost) elements that differ, each with the properties that differ.
    assert.deepStrictEqual(a.map((line, n) => { const x = line.split(';'); const y = b[n].split(';'); return [x[0], ...x.filter((v, k) => v !== y[k]).slice(0, 4), '<>', ...y.filter((v, k) => v !== x[k]).slice(0, 4)].join(' | '); }), [], `${label}: every style the same (${differ.length} differ)`);
    await ctx.close();
    return counts;
  };
  // Light mode only since 5 Dec 2026 (the owner): a Dark mode chosen before is forgotten, so only the light pages are compared.
  for (const theme of ['light']) {
    // Speed round 2 (10 Dec 2026): the owner's laptop width (1366) and the narrowest zoom (910, answer 14), and every page the round
    // measured: All Students of each team, Today, the card, Partners, Universities and the Dashboard.
    const card = '/student?id=' + encodeURIComponent(demo.workbook.sheets[0].rows[3]._id);
    const pages = [['owner', '/today'], ['owner', '/students'], ['owner', card], ['owner', '/partners'], ['owner', '/dashboard'], ['owner', '/universities'],
      ['asha', '/today'], ['asha', '/students'], ['asha', card], ['bikram', '/bookings'], ['bikram', '/students'], ['chitwan', '/my-dashboard'],
      ['chitwan', '/students'], ['sunita', '/students'], ['chief', '/today']].flatMap(([u, p], i) => [[u, p, 1366], ...([1, 0, 2, 3, 7].includes(i) ? [[u, p, 910]] : [])]);
    for (const [user, url, width] of pages) {
      const counts = await look(user, url, theme, width);
      // The rule counts the browser read from the sheets as sent equal those of the sheets as written.
      const check = await (async () => {
        const ctx = await browser.newContext({ baseURL: base });
        const page = await ctx.newPage();
        await page.setContent('<!doctype html><title>x</title>');
        const res = await page.evaluate((src) => Object.fromEntries(Object.entries(src).map(([name, css]) => {
          const s = new CSSStyleSheet(); s.replaceSync(css);
          const n = (rules) => [...rules].reduce((a, r) => a + 1 + (r.cssRules ? n(r.cssRules) : 0), 0);
          return [name, n(s.cssRules)];
        })), sources);
        await ctx.close();
        return res;
      })();
      counts.forEach(([p, n]) => { const name = p.replace(/^.*\//, '/'); if (name in check) assert.strictEqual(n, check[name], `${user} ${url} ${theme}: ${name} keeps every rule`); });
    }
  }
});
