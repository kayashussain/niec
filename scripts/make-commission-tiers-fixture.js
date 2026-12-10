// Makes test/fixtures/commission-tiers.pdf: a made-up commission structure laid out as some partners send theirs (the owner, 10 Dec
// 2026): a letter on page 1 (no table), then a table with drawn borders "S. N. | Name of Partner Institutions | Program Level | Partner
// Commission" over two pages (the second with no heading row), where a university's cell spans its level rows, a level cell names
// several levels, a commission cell holds tiers on several lines with notes in brackets, and a pathway provider lists its universities
// under a bold group heading. A promotion and its terms follow the table. Every name, rate and word is made up.
//
//   node scripts/make-commission-tiers-fixture.js      (needs Playwright with Chromium; the PDF is committed, so tests do not)
//
// test/commission-tiers.test.js reads it with the portal's own pdf.js and checks every row the reader makes of it.
const path = require('path');
const fs = require('fs');

let playwright;
try { playwright = require('playwright'); } catch (e) { console.error('Playwright is not installed.'); process.exit(1); }

const L = (...lines) => lines.map((l) => `<p>${l}</p>`).join('');
// Each table row: [S. N. (or null under a spanning cell), university cell (or null under a spanning cell), its row span, level cell,
// commission cell].
const PAGE2 = [
  ['1.', '<b>Northbridge University</b>', 2, 'Direct UG', L('1- 6 students enrolled: 21%', '7 + students enrolled: 24%', '(From 7 students)')],
  [null, null, 0, 'Direct PGT', L('21%')],
  ['2.', '<b>Elmstead University</b>', 1, 'UG &amp; PG', L('19%')],
  ['3.', '<b>Westmoor University</b>', 1, 'UG, PG', L('1 to 9 Students 12%', '10 +Students 15%')],
  ['4.', `<b>Fenwick University</b>${L('<i>(No commission is payable for students</i>', '<i>enrolled on Medicine courses)</i>')}`, 2, 'UG', L('1st Year Entry: 20%', '2nd Year Entry: 16%')],
  [null, null, 0, L('MRes', 'DBA', 'PhD/Doctorate'), L('11 %')],
  ['5.', `<b>Harbour Pathways -</b>${L('<b>International Study Centres</b>', 'Ashgrove University', 'University of Kestrel', 'Royal Lindel University of', 'Teston (RLUT)')}`, 1,
    L('Foundation,', 'Int Year one', '&amp; Pre Master'), L('1\u20135 students enrolled: 17%', '6+ students enrolled: 19%', '(From 6 students, Including all Centres)', '(2<sup>nd</sup> Year Progression: 6 %)')],
  ['6.', `<b>University of Corran London</b>${L('<b>Brayford University London</b>')}`, 1, 'PG',
    L('1-10 students 16%', '11-24 students 18 %', '25 + students 20 %', '(Key Point: Total student count will be based on the', 'combined enrolments from both universities.)')],
  ['7.', '<b>Millbank College</b>', 1, 'UG', L('\u00a33000')],
];
const PAGE3 = [
  ['', '', 1, 'PG', L('14%')],
  ['8.', '<b>Quayside University</b>', 1, 'UG, Pre Master &amp; PG', L('1-4Studentsenrolled:15%', '5+ Studentsenrolled:18%')],
];
const row = ([sn, uni, span, level, com]) => `<tr>${sn !== null ? `<td class="sn" rowspan="${span || 1}">${sn}</td>` : ''}${uni !== null ? `<td class="u" rowspan="${span || 1}">${uni}</td>` : ''}<td class="l">${level}</td><td class="c">${com}</td></tr>`;
const table = (rows, head) => `<table>${head ? '<thead><tr><th>S.<br>N.</th><th>Name of Partner<br>Institutions</th><th>Program<br>Level</th><th>Partner Commission<br>(Jan-May 2099)</th></tr></thead>' : ''}<tbody>${rows.map(row).join('')}</tbody></table>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 0; }
  body { margin: 0; font: 12px/1.2 Arial, sans-serif; color: #000; }
  .page { height: 297mm; padding: 18mm 14mm 0; box-sizing: border-box; page-break-after: always; }
  .letter p { margin: 0 0 10px; }
  h2 { text-align: center; font-size: 14px; margin: 0 0 8px; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  col.sn { width: 9%; } col.u { width: 37%; } col.l { width: 18%; } col.c { width: 36%; }
  th, td { border: 1px solid #000; padding: 4px 6px; vertical-align: top; text-align: left; }
  th { font-weight: bold; }
  td p { margin: 0; }
  td.u p { font-weight: normal; }
  td.c, td.l { text-align: center; }
  .after { margin-top: 18px; }
  .after p { margin: 0 0 6px; }
</style></head><body>
  <section class="page letter">
    <p>To: All Made-Up Partner Agents</p>
    <p>Subject: Commission structure for the made-up intake</p>
    <p>Dear Partner, we are pleased to share the commission structure below. Please read the schedule and its terms.</p>
    <p>Yours sincerely, The Example Team</p>
  </section>
  <section class="page">
    <h2>SCHEDULE 1</h2>
    <table><colgroup><col class="sn"><col class="u"><col class="l"><col class="c"></colgroup>${table(PAGE2, true).slice(7)}
  </section>
  <section class="page">
    <h2>SCHEDULE 1</h2>
    <table><colgroup><col class="sn"><col class="u"><col class="l"><col class="c"></colgroup>${table(PAGE3, false).slice(7)}
    <div class="after">
      <p>WIN A MADE-UP TRIP!</p>
      <p>Terms &amp; Conditions: the made-up trip cannot be exchanged for cash.</p>
    </div>
  </section>
</body></html>`;

(async () => {
  const browser = await playwright.chromium.launch();
  const p = await browser.newPage();
  await p.setContent(html);
  const out = path.join(__dirname, '..', 'test', 'fixtures', 'commission-tiers.pdf');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await p.pdf({ path: out, format: 'A4', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await browser.close();
  console.log(`written ${path.relative(process.cwd(), out)}`);
})().catch((e) => { console.error(e); process.exit(1); });
