// Fee calculations for the tracker. Loaded by the page before app.js (as window.NiecCalc) and by the tests.
(function (root) {
  // The first amount in a cell, and whether it can be read for sure: { value, unclear }.
  // "£12,500", "12,50,000", "12 500" and "Rs. 1250" read as written; "approx. 500" is 500 (a full stop that is not part of the
  // number does not turn it into a fraction). A fee read wrongly becomes a wrong commission, so a cell that could mean two
  // different amounts is not guessed: "12k", "12 lakh", "12.500" (twelve and a half, or twelve thousand five hundred?),
  // "12,5", "1.250,00" and a range such as "12,000 - 14,000" are unclear, and count as nothing until someone writes them plainly.
  const UNCLEAR = () => ({ value: 0, unclear: true });
  function readAmount(v) {
    if (v === null || v === undefined || v === '') return { value: 0, unclear: false };
    if (typeof v === 'number') return { value: Number.isFinite(v) ? v : 0, unclear: false };
    const s = String(v);
    // ".5" is half, but the full stop of "Rs.12500/-" is not a decimal point.
    // (No look-behind in the pattern: older phone browsers cannot read it, and this file runs on the All Students page.)
    const re = /-?(?:\d|\.\d)[\d., ]*/g;
    let m = re.exec(s);
    while (m && /^-?\./.test(m[0]) && /[A-Za-z.]/.test(s[m.index - 1] || '')) { re.lastIndex = m.index + m[0].indexOf('.') + 1; m = re.exec(s); }
    if (!m) return { value: 0, unclear: false }; // no number at all ("n/a"): nothing to read, nothing to flag
    let chunk = m[0].replace(/[., ]+$/, '');
    const plain = (c) => {
      const neg = c.startsWith('-');
      const d = neg ? c.slice(1) : c;
      let n = null;
      if (/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(d)) n = /^[1-9]\d{0,2}\.\d{3}$/.test(d) ? null : parseFloat(d); // 12.500: a decimal or thousands?
      else if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(d) || /^\d{1,2}(?:,\d{2})*,\d{3}(?:\.\d+)?$/.test(d)) n = parseFloat(d.replace(/,/g, ''));
      else if (/^\d{1,3}(?: \d{3})+(?:\.\d{1,2})?$/.test(d)) n = parseFloat(d.replace(/ /g, ''));
      return n === null ? null : neg ? -n : n;
    };
    let value = plain(chunk);
    // Not one amount with spaces: the first piece is the amount ("3000 2 parts" is 3000).
    if (value === null && chunk.includes(' ')) { chunk = chunk.slice(0, chunk.indexOf(' ')).replace(/[.,]+$/, ''); value = plain(chunk); }
    if (value === null) return UNCLEAR();
    const rest = s.slice(m.index + chunk.length);
    if (/^\s*(?:k|m|mn|million|thousand|lakhs?|lacs?|crores?|cr)\b/i.test(rest)) return UNCLEAR();
    if (/^\s*(?:-|\u2013|\u2014|to\b)\s*[£$]?\s*\d/i.test(rest)) return UNCLEAR();
    return { value, unclear: false };
  }
  function parseNum(v) { return readAmount(v).value; }

  // Resolves a discount entered either as a percentage ("5%") or a flat amount ("500")
  // into an amount against the given base.
  function resolveDiscount(raw, base) {
    const s = String(raw || '').trim();
    if (!s) return 0;
    // Only the number in front of the % sign counts, so "50% (£5,000)" is 50%, not 505000%.
    const pct = s.replace(/(\d),(?=\d{3}(?:\D|$)|\d{2},)/g, '$1').match(/(-?\d+(?:\.\d+)?)\s*%/);
    if (pct) return base * (parseFloat(pct[1]) / 100);
    if (s.includes('%')) return 0;
    return parseNum(s);
  }

  // Scholarship may be an amount ("3,000") or a share of the gross fee ("15%").
  function feeAfterScholarship(row) {
    const gross = parseNum(row['GROSS FEE']);
    return gross - resolveDiscount(row['SCHOLARSHIP'], gross);
  }

  // Whether a discount cell can be read for sure: a percentage ("15%") always can; otherwise as an amount.
  function discountUnclear(raw) {
    const s = String(raw === null || raw === undefined ? '' : raw).trim();
    if (!s) return false;
    if (/(-?\d+(?:\.\d+)?)\s*%/.test(s.replace(/(\d),(?=\d{3}(?:\D|$)|\d{2},)/g, '$1'))) return false;
    return s.includes('%') || readAmount(s).unclear;
  }

  // The cells the net tuition fee is worked out from.
  const NET_FEE_COLUMNS = ['GROSS FEE', 'SCHOLARSHIP', 'EARLY BIRD DISCOUNT', 'ADDITIONAL DISCOUNT'];
  const DISCOUNT_COLUMNS = ['SCHOLARSHIP', 'EARLY BIRD DISCOUNT', 'ADDITIONAL DISCOUNT'];
  // The names of the fee cells of a row that cannot be read for sure (see readAmount), [] when every one can.
  function unclearFees(row, columns = NET_FEE_COLUMNS) {
    const r = row || {};
    return columns.filter((c) => (DISCOUNT_COLUMNS.includes(c) ? discountUnclear(r[c]) : readAmount(r[c]).unclear));
  }

  // The tuition fee the student has to pay: Gross Fee − Scholarship − Early Bird Discount − Additional
  // Discount (before any installments). Worked out from the Gross Fee, so it never depends on a stale
  // Fee After Scholarship cell. Used by the Incentive page and the Dashboard. Nothing (0) when one of those cells is unclear:
  // a commission is never worked out on a guessed fee (the Incentive page shows "Fee unclear" instead).
  function netTuitionFee(row) {
    if (unclearFees(row).length) return 0;
    const base = feeAfterScholarship(row);
    // Never below nothing: a commission is never worked out on a negative fee.
    return Math.max(0, base - resolveDiscount(row['EARLY BIRD DISCOUNT'], base) - resolveDiscount(row['ADDITIONAL DISCOUNT'], base));
  }

  function remainingTuitionFee(row) {
    const base = parseNum(row['FEE AFTER SCHOLARSHIP']);
    const earlyBird = resolveDiscount(row['EARLY BIRD DISCOUNT'], base);
    const additional = resolveDiscount(row['ADDITIONAL DISCOUNT'], base);
    const dep1 = parseNum(row['TUITION FEE DEPOSIT(1st Installment)']);
    const dep2 = parseNum(row['TUITION FEE DEPOSIT(2nd Installment)']);
    const dep3 = parseNum(row['TUITION FEE DEPOSIT(3rd Installment)']);
    // Version 1.6, task J: the 4th installment is paid off the fee as the others are (an empty cell, as on every older sheet, is 0).
    const dep4 = parseNum(row['TUITION FEE DEPOSIT(4th Installment)']);
    return base - earlyBird - additional - dep1 - dep2 - dep3 - dep4;
  }

  // Reduces a phone number to its digits so "+977 981-2345678" and "9812345678" count as the same
  // number. Nepal's 977 country code is dropped when what's left is a full 10-digit mobile.
  function normalizePhone(v) {
    const digits = String(v || '').replace(/\D/g, '');
    return digits.length === 13 && digits.startsWith('977') ? digits.slice(3) : digits;
  }

  // The normalized numbers that appear on more than one of the given rows.
  function duplicatePhones(rows, col) {
    const counts = new Map();
    rows.forEach((row) => {
      const n = normalizePhone(row[col]);
      if (n) counts.set(n, (counts.get(n) || 0) + 1);
    });
    return new Set([...counts].filter(([, c]) => c > 1).map(([n]) => n));
  }

  const api = { readAmount, parseNum, resolveDiscount, unclearFees, NET_FEE_COLUMNS, feeAfterScholarship, netTuitionFee, remainingTuitionFee, normalizePhone, duplicatePhones };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NiecCalc = api;
})(this);
