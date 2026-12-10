// node scripts/live/drawcheck.js <base url, e.g. "$NIEC_LIVE_URL" or http://localhost:8100> <demo login | ENV:ADMIN | ENV:APPLICATION | ENV:MOCK | ENV:BRANCH> [1366|910|2040]
// Opens every page of that login's menu (and one student card) and prints, per page, whether it drew, its time and its errors. Read only.
const { chromium } = require('playwright');
const [base, who, W] = process.argv.slice(2); const w = Number(W || 1366), h = w === 910 ? 512 : w === 2040 ? 1146 : 768;
const MARK = { '/today': /Today/, '/students': /students/, '/dashboard': /The student journey/, '/my-dashboard': /Conversion/, '/partner-universities': /Partners/, '/events': /Events and marketing/, '/universities': /Universities|Which intake/, '/interview-guidelines': /Interview guidelines/, '/users': /Users/, '/activity': /Activity/, '/incentive/': /Incentive/, '/bookings': /Bookings|Upcoming/ };
(async () => { const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: w, height: h } }); const p = await c.newPage();
  let user, pass; if (who.startsWith('ENV:')) { user = process.env['NIEC_' + who.slice(4) + '_USERNAME']; pass = process.env['NIEC_' + who.slice(4) + '_PASSWORD']; } else { user = who; pass = 'Demo-Password-2026'; }
  const r = await p.request.post(base + '/api/login', { data: { username: user, password: pass } }); if (r.status() !== 200) { console.log('login', r.status()); process.exit(1); }
  const pages = await p.evaluate(() => 0).then(() => null);
  await p.goto(base + '/today', { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForTimeout(2500);
  const links = await p.evaluate(() => [...document.querySelectorAll('.niec-nav a[href]')].map((a) => new URL(a.href).pathname.replace(/^\/niec/, '')));
  const d = await (await p.request.get(base + '/api/data')).json(); const row = (d.sheets || []).flatMap((s) => s.rows || [])[0];
  if (row) links.push('/student?id=' + encodeURIComponent(row._id));
  for (const path of links) { const errs = []; const cons = []; const pe = (e) => errs.push(String(e).slice(0, 140)); const ce = (m) => { if (m.type() === 'error' && !/ERR_TUNNEL|net::ERR|Failed to load resource/.test(m.text())) cons.push(m.text().slice(0, 140)); };
    p.on('pageerror', pe); p.on('console', ce); const t0 = Date.now();
    await p.goto(base + path, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => errs.push('goto ' + String(e).slice(0, 60)));
    const key = Object.keys(MARK).find((k) => path.startsWith(k)); const re = key ? MARK[key] : /./;
    const drawn = await p.waitForFunction((src) => new RegExp(src).test(document.body.innerText) && ![...document.querySelectorAll('.ui-skeleton, .p-skel')].some((e) => e.offsetParent !== null), re.source, { timeout: 25000 }).then(() => true).catch(() => false);
    const ms = Date.now() - t0; await p.waitForTimeout(800);
    const info = await p.evaluate(() => ({ joined: [...document.scripts].filter((s) => /\/b-[\w-]+\.js/.test(s.src)).length, scripts: document.scripts.length, sw: document.documentElement.scrollWidth > document.documentElement.clientWidth, nc: path => 0 }));
    console.log(w, path.slice(0, 24).padEnd(24), drawn ? 'drawn' : 'NOT DRAWN', String(ms).padStart(6) + 'ms', 'joined', info.joined + '/' + info.scripts, info.sw ? 'SPILL' : '', errs.length ? 'PAGEERR ' + errs.join(' | ') : '', cons.length ? 'CONSOLE ' + cons.join(' | ') : '');
    p.off('pageerror', pe); p.off('console', ce); }
  await b.close(); })();
