// 10 Dec 2026 (the owner): the B2B partners' own marks on their cards (list and opened panel), taken from their websites, and their
// web links ("Website" on the opened partner). Every other partner keeps its initials; a contact person never gets a company mark. No stored data is involved.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('the marks are served, safe and used only for their partners; each has its website', () => {
  const FILES = ['oieg-mark.svg', 'navitas-mark.svg', 'realdreams-mark.png', 'adventus-mark.svg', 'official-mark.png', 'applyboard-mark.svg', 'nissus-mark.png', 'awarded-mark.png'];
  const server = read('student-details/server.js');
  FILES.forEach((f) => {
    const type = f.endsWith('.svg') ? 'image/svg\\+xml' : 'image/png';
    assert.match(server, new RegExp(`'/partner-logos/${f.replace('.', '\\.')}': '${type}'`));
    if (f.endsWith('.svg')) {
      const svg = read(`student-details/partner-logos/${f}`);
      assert.match(svg, /^<svg[\s>]/);
      assert.doesNotMatch(svg, /<script|\son[a-z]+=|javascript:|foreignObject/i, `${f} has no script`);
    } else assert.ok(fs.statSync(path.join(__dirname, '..', 'student-details', 'partner-logos', f)).size < 60000);
  });
  const page = read('student-details/b2b-page.js');
  // Answer 72 (10 Dec 2026): the list is kept in student-details/partner-brands.js (with each one's About) for the pages and the server;
  // b2b-page.js reads it from there (window.PartnerBrands).
  assert.match(page, /window\.PartnerBrands\.BRANDS/);
  const BRANDS = require('../student-details/partner-brands').BRANDS.map((b) => [b.test, b.logo, b.website]);
  const pick = (n) => (BRANDS.find(([re]) => re.test(n)) || []).slice(1).join(' ');
  assert.strictEqual(pick('Oxford International Education Group'), 'oieg-mark.svg https://www.oxfordinternational.com/');
  assert.strictEqual(pick('OIEG'), 'oieg-mark.svg https://www.oxfordinternational.com/');
  assert.strictEqual(pick('Navitas'), 'navitas-mark.svg https://www.navitas.com/');
  assert.strictEqual(pick('Real Dreams Educational Consultancy'), 'realdreams-mark.png https://www.realdreamsedu.com/');
  assert.strictEqual(pick('Adventus'), 'adventus-mark.svg https://adventus.io/');
  assert.strictEqual(pick('The Official Representative'), 'official-mark.png https://www.theofficial.io/');
  assert.strictEqual(pick('Applyboard'), 'applyboard-mark.svg https://www.applyboard.com/');
  assert.strictEqual(pick('Apply Board'), 'applyboard-mark.svg https://www.applyboard.com/');
  assert.strictEqual(pick('Nissus International Education Foundation'), 'nissus-mark.png https://www.nissus.edu.np/');
  assert.strictEqual(pick('Awarded International Education'), 'awarded-mark.png https://www.awardededu.com/nepal');
  assert.strictEqual(pick('QA'), '');
  assert.strictEqual(pick('Some Other Partner'), '');
  assert.match(page, /el\('span', 'bp-avatar', initialsOf\(nameOnly \|\| c\.email \|\| '\?'\)\)/, 'a contact keeps initials');
  assert.match(page, /a\.rel = 'noopener noreferrer'/, 'the website opens in a new tab, safely');
});
