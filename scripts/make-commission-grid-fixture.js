// Makes test/fixtures/commission-grid.pdf: a made-up commission structure laid out as some partners send theirs (answer 72, the owner,
// 10 Dec 2026): a grid UNIVERSITY | COMMISSION STRUCTURE | UNIVERSITY | COMMISSION STRUCTURE, a few rows a page, each university cell a
// picture (here a plain grey box, no name and no logo of anyone), each commission cell several lines. One cell writes its universities
// as text under the picture. A page header and footer (address, page number) surround the grid. Every name and rate is made up.
//
//   node scripts/make-commission-grid-fixture.js      (needs Playwright with Chromium; the PDF is committed, so tests do not)
//
// test/commission-grid.test.js reads it with the portal's own pdf.js and checks every row the reader makes of it.
const path = require('path');
const fs = require('fs');

let playwright;
try { playwright = require('playwright'); } catch (e) { console.error('Playwright is not installed.'); process.exit(1); }

const L = (...lines) => lines.map((l) => `<p>${l}</p>`).join('');
// Each grid row: [left university, left commission, right university, right commission]; a university is null (a picture only) or
// the names written under the picture.
const PAGES = [
  [
    [null, L('PG:', 'North Campus 14%', 'South Campus 14%', 'MRES 9%'), null, L('UG: 11%', 'PG: 12%', '', 'WELCOME BONUS:', '5+ enrolments: 13%', '[Claimable from the 1st student]')],
    [null, L('Nursing: 10%', 'PG 15%', 'MRES: 9%'), null, L('Nursing: 10%', 'PG: 16%')],
    [null, L('Direct UG: 21%', 'Pathway courses: 19%', 'PG: 18%', '<span class="w">£300/- additional bonus for Direct - UG &amp; PG (per enrolment)</span>'), null, L('UG: 22%', 'PG: 20%', 'Pathway UG: 16%', 'Pathway PG: 16%', 'Progression commission: 6%')],
    [null, L('UG: 17%', 'PG: 17%'), null, L('PG: 17%')],
    [null, L('UG: 12%', 'PG: 12%'), null, L('UG: 17.5%', 'PG: 17.5%')],
  ],
  [
    [null, L('UG: 13%', 'PG: 13%', '<span class="w">2nd &amp; 3rd Year Progression Commission: 4%</span>'), null, L('UG: 14%', 'PG: 14%', 'DBA: 11%')],
    [null, L('TBC'), null, L('PG: 19%', '10+ Enrolments: 21%', '[Claimable from the 1st student]')],
    [['Example City University (IFP/IY1)', 'Sample Metropolitan University (IFP/IY1)'], L('15%'), null, L('20%')],
  ],
];
const uniCell = (names) => `<div class="logo"></div>${(names || []).map((n) => `<p class="name">${n}</p>`).join('')}`;
const pageHtml = (rows, n) => `
  <section class="page">
    <header><div class="brand"></div><h1>INCENTIVES<br>MADE-UP INTAKE</h1><span class="upd">UPDATED ON: 01/01/2026</span></header>
    <table>
      <thead><tr><th>UNIVERSITY</th><th>COMMISSION<br>STRUCTURE</th><th>UNIVERSITY</th><th>COMMISSION<br>STRUCTURE</th></tr></thead>
      <tbody>${rows.map(([lu, lc, ru, rc]) => `<tr><td class="u">${uniCell(lu)}</td><td class="c">${lc}</td><td class="u">${uniCell(ru)}</td><td class="c">${rc}</td></tr>`).join('')}</tbody>
    </table>
    <footer><p>Tel: +00 0000 000000</p><p>Email: info@example.invalid</p><p class="pg">PAGE: ${n} of ${PAGES.length}</p><p class="addr">1 Made-Up Street, Nowhere</p></footer>
  </section>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 0; }
  body { margin: 0; font: 12px/1.15 "Times New Roman", serif; color: #000; }
  .page { position: relative; height: 297mm; padding: 10mm 9mm 0; box-sizing: border-box; page-break-after: always; }
  header { display: flex; align-items: center; justify-content: space-between; height: 32mm; }
  header .brand { width: 50mm; height: 20mm; background: #ccc; }
  header h1 { margin: 0; font-size: 24px; text-align: center; color: #b8860b; }
  header .upd { font-size: 9px; align-self: flex-end; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th { background: #1f5f8b; color: #fff; font-size: 13px; padding: 10px 4px; border: 1px solid #000; }
  td { border: 1px solid #000; vertical-align: middle; text-align: center; padding: 8px 4px; height: 70px; }
  td p { margin: 0 0 9px; font-size: 11px; font-weight: bold; }
  td p:last-child { margin-bottom: 0; }
  td p:empty { height: 4px; }
  td .w { display: inline-block; width: 120px; }
  td .logo { width: 110px; height: 46px; margin: 0 auto; background: #bdbdbd; }
  td p.name { margin: 6px 0 0; font-weight: normal; }
  footer { position: absolute; left: 9mm; right: 9mm; bottom: 8mm; font-size: 9px; }
  footer p { margin: 0 0 2px; }
  footer .pg { text-align: center; }
</style></head><body>${PAGES.map((rows, i) => pageHtml(rows, i + 1)).join('')}</body></html>`;

(async () => {
  const browser = await playwright.chromium.launch();
  const p = await browser.newPage();
  await p.setContent(html);
  // The grey boxes become pictures in the PDF (as a logo is), not drawn rectangles.
  await p.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 110; c.height = 46;
    const g = c.getContext('2d'); g.fillStyle = '#bdbdbd'; g.fillRect(0, 0, 110, 46); g.fillStyle = '#9e9e9e'; g.fillRect(10, 10, 90, 26);
    const url = c.toDataURL('image/png');
    document.querySelectorAll('.logo, .brand').forEach((d) => { const img = new Image(); img.src = url; img.style.cssText = `display:block;margin:0 auto;width:${d.offsetWidth}px;height:${d.offsetHeight}px`; d.replaceWith(img); });
  });
  const out = path.join(__dirname, '..', 'test', 'fixtures', 'commission-grid.pdf');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await p.pdf({ path: out, format: 'A4', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await browser.close();
  console.log(`written ${path.relative(process.cwd(), out)}`);
})().catch((e) => { console.error(e); process.exit(1); });
