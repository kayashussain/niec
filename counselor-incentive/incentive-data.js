// The Incentive page's student list, built from a Student Details workbook: every sheet is an intake, and only the
// students with a Visa Received Date are listed (version 1.1, the owner, 29 Nov 2026: "a stage is not an event", so the saved visa
// date counts, not the stage; a student at Visa Rejected or Withdrawn is never listed). Before 1.1 it was the stage "Visa Issued". Used by the Incentive page and by the Claude
// connector (student-details/advisor-mcp.js), so both always show the same students.

const { round2, groupByUniversity, displayDate } = require('./calc');
// Student Details' own fee math, so the tuition fee shown always matches what's shown over there.
const { netTuitionFee, unclearFees, readAmount, resolveDiscount, feeAfterScholarship } = require('../student-details/calc');
const { plainPartner } = require('../student-details/card-fields');
const { isoDate } = require('../student-details/dashboard-stats');
// Version 1.1: counted for incentive when the visa was received (a real date in Visa Received Date).
const visaReceived = (r) => Boolean(isoDate(r['VISA RECEIVED DATE'])) && !['Visa Rejected', 'Withdrawn'].includes(String(r['APPLICATION STATUS'] || '').trim());

// The five fee columns of the Incentive page (answer 67, the owner, 8 Dec 2026), read-only, copied from the student's row of
// All Students, worked out exactly as the net fee always was (answer 36): Scholarship is of the Gross Fee, Early Bird and Additional
// Discount of the fee after the scholarship; each discount a fixed amount or a percentage. Each discount is given in pounds, and the
// percentage it was entered as (null when it was entered as an amount). A cell that cannot be read for sure counts as nothing
// (unclearFees names it, and the page says "Fee unclear"), so no commission is ever worked out on a guessed fee.
const PCT = /(-?\d+(?:\.\d+)?)\s*%/;
function pctOf(raw) {
  const m = String(raw === null || raw === undefined ? '' : raw).replace(/(\d),(?=\d{3}(?:\D|$)|\d{2},)/g, '$1').match(PCT);
  return m ? parseFloat(m[1]) : null;
}
function feeParts(row) {
  const r = row || {};
  const unclear = unclearFees(r);
  const bad = (c) => unclear.includes(c);
  const gross = bad('GROSS FEE') ? 0 : readAmount(r['GROSS FEE']).value;
  const base = feeAfterScholarship(r);
  const part = (col, against) => (bad(col) || bad('GROSS FEE') ? 0 : round2(resolveDiscount(r[col], against)));
  const pct = (col) => (bad(col) ? null : pctOf(r[col]));
  return {
    grossFee: round2(Math.max(0, gross)),
    scholarship: part('SCHOLARSHIP', gross), scholarshipPct: pct('SCHOLARSHIP'),
    earlyBirdDiscount: part('EARLY BIRD DISCOUNT', base), earlyBirdDiscountPct: pct('EARLY BIRD DISCOUNT'),
    additionalDiscount: part('ADDITIONAL DISCOUNT', base), additionalDiscountPct: pct('ADDITIONAL DISCOUNT'),
    // The Net Tuition Fee (it was called Total Tuition Fee): Gross − Scholarship − Early Bird − Additional, never below 0.
    tuitionFee: String(r['GROSS FEE'] || '').trim() ? round2(netTuitionFee(r)) : 0,
  };
}

// Student Details -> the fields Incentive cares about. Everything else (visa lodge dates, language test, other tuition
// figures, etc.) stays over there. `agent` is the University Partner column: the agent's name; `source` is the Student Source column.
function normalizeStudent(row, intake) {
  // A fee cell that cannot be read for sure ("12k", "12.500") gives no tuition fee (netTuitionFee is 0); the page names the cells.
  const unclear = unclearFees(row);
  return {
    id: row._id,
    intake,
    name: [row['FIRST NAME'], row['LAST NAME']].filter(Boolean).join(' ').trim(),
    course: row['COURSE NAME'] || '',
    university: row['UNIVERSITY NAME'] || '',
    agent: plainPartner(row['UNIVERSITY PARTNER']), // "Direct (X)" counted as X, as on the Dashboard and Partners
    source: String(row['STUDENT SOURCE'] || '').trim(), // the Student Source column of Student Details
    studentId: row['STUDENT ID'] || '',
    ...feeParts(row), // grossFee, scholarship, earlyBirdDiscount, additionalDiscount (with their %), tuitionFee (the net fee)
    visaIssuedDate: displayDate(row['VISA RECEIVED DATE']),
    ...(unclear.length ? { feeUnclear: unclear } : {}),
  };
}

// { ok, intakes, byIntake }: byIntake[sheetName] only ever contains students with a Visa Received Date right now. Every sheet becomes an intake, even one with no visa-issued students.
// One name per intake: two sheets that share a name would otherwise be shown as the same intake (the second one's students
// replacing the first one's). The second is called "Name (2)", the third "Name (3)", and so on, the same everywhere.
function uniqueNames(sheets) {
  const used = new Set();
  return sheets.map((sheet) => {
    const base = String(sheet && sheet.name !== undefined ? sheet.name : '');
    let name = base;
    for (let n = 2; used.has(name); n += 1) name = `${base} (${n})`;
    used.add(name);
    return name;
  });
}

function syncFromWorkbook(workbook) {
  const sheets = Array.isArray(workbook && workbook.sheets) ? workbook.sheets : [];
  const names = uniqueNames(sheets);
  const byIntake = {};
  sheets.forEach((sheet, i) => {
    const rows = Array.isArray(sheet.rows) ? sheet.rows : [];
    byIntake[names[i]] = groupByUniversity(rows
      .filter((r) => visaReceived(r) && r._id)
      .map((r) => normalizeStudent(r, names[i])));
  });
  // Answer 73 (the owner, 10 Dec 2026): the page opens on the season worked now, as every page with an intake choice (shared/teams.js
  // workedSheet; the newest sheet when none is for it). Its name as the tabs have it.
  const shown = sheets.filter((s) => s && !s.hidden);
  const worked = shown.length ? require('../shared/teams').workedSheet(shown) : null;
  const at = worked ? sheets.indexOf(worked) : -1;
  return { ok: true, intakes: names, byIntake, worked: at >= 0 ? names[at] : '' };
}

module.exports = { feeParts, normalizeStudent, syncFromWorkbook, uniqueNames, visaReceived };
