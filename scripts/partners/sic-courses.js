#!/usr/bin/env node
// Read Study Info Centre course search, READ ONLY, with the session made by sic-signin.js. See STUDY-INFO-CENTRE-LOGIN.md.
// Usage: node scripts/partners/sic-courses.js <work-folder> [country] [months]
//   e.g. node scripts/partners/sic-courses.js /tmp/x "United Kingdom" 4,5     (months: 1 = January ... 12 = December, 13 = Anytime)
// Writes <work-folder>/sic-courses.json (partner data: never commit it) and prints universities with course counts.
// Plain requests work once signed in (no held connection needed). One page of 100 every 1.5 s; never apply or change anything.
'use strict';
const fs = require('fs'); const path = require('path');
const WORK = path.resolve(process.argv[2] || '.');
const country = process.argv[3] || 'United Kingdom';
const months = (process.argv[4] || '4,5').split(',').map((s) => s.trim()).filter(Boolean);
const s = JSON.parse(fs.readFileSync(path.join(WORK, 'session.json'), 'utf8'));
(async () => {
  const all = [];
  for (let p = 1; p <= 200; p += 1) {
    const r = await fetch(`https://agentsic.com/api/sic-proxy/fetch-course/?page=${p}&per_page=100`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'JWT ' + s.token, 'X-Client-Device-Id': s.device }, body: JSON.stringify({ location: country, intakes: months }) });
    if (r.status === 401 || r.status === 403) { console.error('Session refused (' + r.status + '): sign in again with sic-signin.js'); process.exit(1); }
    const j = await r.json(); all.push(...j.data);
    if (p >= j.meta.last_pages) break;
    await new Promise((res) => setTimeout(res, 1500));
  }
  fs.writeFileSync(path.join(WORK, 'sic-courses.json'), JSON.stringify(all.map((c) => ({ name: c.name, institute: c.institute, level: c.degree_level, intake: c.intake.map((i) => i.month), fees: c.fees, duration: c.duration, url: c.url }))));
  const by = {}; for (const c of all) by[c.institute] = (by[c.institute] || 0) + 1;
  console.log(`${country}, months ${months.join('+')}: ${all.length} courses at ${Object.keys(by).length} universities`);
  for (const [k, n] of Object.entries(by).sort((a, b) => b[1] - a[1])) console.log(String(n).padStart(5), k);
})();
