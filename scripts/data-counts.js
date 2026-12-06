#!/usr/bin/env node
// Counts what each data file holds, file by file, for the go-live check (GO-LIVE.md). Reads only; never writes the data.
//
//   node scripts/data-counts.js <data folder> [<incentive data folder>]     prints the counts as JSON
//   node scripts/data-counts.js --compare <before.json> <after.json>        lists every count that went down or disappeared
//
// A count is the number of entries in each list inside a file, up to three levels deep (for example data.json
// "sheets[].rows": every student row of every sheet), and the number of keys of each top-level object.
// Nothing private is printed: only file names, list names and numbers.
'use strict';
const fs = require('fs');
const path = require('path');

function countsOf(value) {
  const out = {};
  const add = (key, n) => { out[key] = (out[key] || 0) + n; };
  const walk = (v, label, depth) => {
    if (depth > 3 || v === null || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      add(label || '[]', v.length);
      v.forEach((item) => {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          for (const [k, child] of Object.entries(item)) if (Array.isArray(child)) walk(child, `${label || ''}[].${k}`, depth + 1);
        }
      });
      return;
    }
    if (depth === 0) add('(keys)', Object.keys(v).length);
    for (const [k, child] of Object.entries(v)) {
      const key = label ? `${label}.${k}` : k;
      if (Array.isArray(child)) walk(child, key, depth + 1);
      else if (child && typeof child === 'object' && depth === 0) add(`${key}(keys)`, Object.keys(child).length);
    }
  };
  walk(value, '', 0);
  return out;
}

function countFolder(dir, prefix) {
  const result = {};
  let names = [];
  try { names = fs.readdirSync(dir).sort(); } catch (e) { return result; }
  for (const name of names) {
    const file = path.join(dir, name);
    let stat;
    try { stat = fs.statSync(file); } catch (e) { continue; }
    if (!stat.isFile()) {
      if (name === 'student-files' && stat.isDirectory()) {
        let n = 0;
        for (const sub of fs.readdirSync(file)) { try { n += fs.readdirSync(path.join(file, sub)).filter((f) => f !== 'index.json').length; } catch (e) { /* not a folder */ } }
        result[`${prefix}student-files/`] = { files: n };
      }
      continue;
    }
    if (name.endsWith('.json')) {
      try { result[prefix + name] = countsOf(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (e) { result[prefix + name] = { unreadable: 1 }; }
    } else if (name.endsWith('.jsonl')) {
      const text = fs.readFileSync(file, 'utf8');
      result[prefix + name] = { lines: text ? text.split('\n').filter(Boolean).length : 0 };
    } else if (/\.(sqlite|db)$/.test(name)) {
      result[prefix + name] = { bytes: stat.size };
    }
  }
  return result;
}

// The files holding people's own work (the same list as WATCHED in student-details/version-guard.js, plus the students'
// documents). A count that goes down in one of these stops the go-live as failed; in any other file (logins, caches, readings)
// it is only noted, because those shrink by themselves.
const PEOPLES_WORK = new Set(['data.json', 'cards.json', 'users.json', 'fact-file.json', 'direct-universities.json', 'b2b-partners.json',
  'agents.json', 'planning.json', 'mock-bookings.json', 'mock-guidelines.json', 'apply-through.json', 'message-templates.json',
  'source-options.json', 'course-links.json', 'counselor-incentive/commissions.json', 'counselor-incentive/advances.json', 'student-files/']);

function compare(before, after, { all = false } = {}) {
  const problems = [];
  for (const [file, counts] of Object.entries(before)) {
    if (!all && !PEOPLES_WORK.has(file)) continue;
    if (!(file in after)) { problems.push(`${file}: the file is gone`); continue; }
    for (const [key, n] of Object.entries(counts)) {
      if (key === '(keys)') continue; // a file's own bookkeeping keys come and go
      if (key === 'bytes') continue; // a database file can shrink when it is tidied; its rows are checked by the server itself
      const now = after[file][key];
      if (now === undefined) problems.push(`${file} ${key}: was ${n}, now missing`);
      else if (now < n) problems.push(`${file} ${key}: was ${n}, now ${now}`);
    }
  }
  return problems;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args[0] === '--compare') {
    const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
    const before = read(args[1]); const after = read(args[2]);
    const problems = compare(before, after);
    const notes = compare(before, after, { all: true }).filter((p) => !problems.includes(p));
    if (notes.length) { console.log('Noted only (files that shrink by themselves):'); notes.forEach((p) => console.log('  ' + p)); }
    if (problems.length) { console.log('People\'s work: counts that went down or disappeared:'); problems.forEach((p) => console.log('  ' + p)); process.exit(3); }
    console.log('People\'s work: every count is the same or higher than before.');
  } else {
    if (!args[0]) { console.error('Usage: node scripts/data-counts.js <data folder> [<incentive data folder>]'); process.exit(2); }
    const all = countFolder(args[0], '');
    if (args[1]) Object.assign(all, countFolder(args[1], 'counselor-incentive/'));
    console.log(JSON.stringify(all, null, 1));
  }
}

module.exports = { countsOf, countFolder, compare, PEOPLES_WORK };
