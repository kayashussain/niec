// Version 1.6 (strict data, the owner, 4 Dec 2026): a stage needs its proof for every account, Admin included (shared/teams.js
// stageNeeds): past Application Stage the university, course, application day and offer; CAS Issued and later the CAS received day;
// Visa Issued the visa received day (answer 76, 10 Dec 2026: CAS Stage and later a payment day too); PCI Failed the Pre-CAS Interview recorded as Fail. Tests that need a made-up student at a later
// stage give it that proof here, as a person would have to. All values are made up.
'use strict';
const Teams = require('../../shared/teams');

const MADE_UP = {
  'UNIVERSITY NAME': 'Test University', 'COURSE NAME': 'MSc Test', 'APPLICATION SUBMISSION DATE': '2026-09-01', 'OFFER RECEIVED DATE': '2026-09-20',
<<<<<<< HEAD
  'PAYMENT DATE': '2026-10-05', 'CAS RECEIVED DATE': '2026-10-20', 'VISA RECEIVED DATE': '2026-11-20',
=======
  'PAYMENT DATE': '2026-10-05', 'CAS RECEIVED DATE': '2026-10-20', 'VISA RECEIVED DATE': '2026-11-20', // the Payment Date: answer 76
>>>>>>> origin/claude/a-review6
};

// What `row` still needs before `stage` (only the cells that are empty), filled with made-up values.
function proofFor(stage, row = {}) {
  const needs = Teams.stageNeeds(row, stage, '');
  const out = Object.fromEntries(needs.missing.map((c) => [c, MADE_UP[c]]));
  if (needs.notFail) out['PRE CAS INTERVIEW'] = 'Fail';
  return out;
}

// A row of the sheet at `stage`, with its proof (for tests that build the sheet themselves).
const atStage = (stage, row = {}) => ({ ...row, ...proofFor(stage, row), 'APPLICATION STATUS': stage });

// Moves a student to `stage` as Admin does on All Students (one save of the sheet), with the proof the stage needs and `extra`.
// `admin` is a test client: (method, url, body) => { status, json }.
// Since the owner's decision of 8 Dec 2026 (CLAUDE.md answer 66) All Students changes only the stage, for Admin too: the proof and `extra`
// are written first with the card's own save (POST /api/cards/:id/sheet, confirmed as a person confirms it), then the stage alone is
// moved on the sheet.
async function moveAs(admin, id, stage, extra = {}) {
  const before = (await admin('GET', '/api/data')).json;
  const was = before.sheets.flatMap((sh) => sh.rows).find((r) => r._id === id);
  if (!was) throw new Error(`no student ${id}`);
  const fields = { ...extra, ...proofFor(stage, { ...was, ...extra }) };
  delete fields['APPLICATION STATUS'];
  Object.keys(fields).forEach((c) => { if (String(was[c] ?? '') === String(fields[c] ?? '')) delete fields[c]; });
  if (Object.keys(fields).length) {
    const card = await admin('POST', `/api/cards/${encodeURIComponent(id)}/sheet`, { fields, confirmed: true });
    if (card.status !== 200) throw new Error(`filling in ${id} for ${stage}: ${card.status} ${JSON.stringify(card.json)}`);
  }
  const wb = (await admin('GET', '/api/data')).json;
  wb.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r._id === id) r['APPLICATION STATUS'] = stage; }));
  const out = await admin('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision });
  if (out.status !== 200) throw new Error(`moving ${id} to ${stage}: ${out.status} ${JSON.stringify(out.json)}`);
  return out;
}

// The stages Add student offers (teams.js ADD_STAGES: a department's starting stage, or one whose needs the form can meet).
const ADDABLE = Teams.ADD_STAGES.slice();

// Adds a made-up student with Admin's Add student: at `stage` when the form offers it, else at Inquiry, then moved on to `stage` with
// its proof (and `extra`) as Admin does on All Students. `body`: anything else the form sends (sheetId ...).
async function addAt(admin, stage, fields, extra = {}, body = {}) {
  const direct = ADDABLE.includes(stage);
  const made = await admin('POST', '/api/students/new', { ...body, stage: direct ? stage : 'Inquiry', fields });
  if (made.status !== 200) throw new Error(`adding: ${made.status} ${JSON.stringify(made.json)}`);
  const id = made.json.id;
  if (!direct || Object.keys(extra).length) await moveAs(admin, id, stage, extra);
  return id;
}

// Older data, as it came before version 1.6 (days out of order, a stage without its proof): brought in by Admin as a new intake sheet
// (an import), which the server takes as it is (it moves nobody). The new sheet is the newest intake. Returns its id.
async function importSheet(admin, rows, name = 'Imported intake') {
  const wb = (await admin('GET', '/api/data')).json;
  const columns = wb.sheets[0].columns;
  const blank = Object.fromEntries(columns.map((c) => [c, '']));
  const id = `sheet-${Date.now().toString(36)}imp`;
  wb.sheets.push({ ...wb.sheets[0], id, name, hidden: false, rows: rows.map((r) => ({ ...blank, ...r })) });
  const out = await admin('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision });
  if (out.status !== 200) throw new Error(`importing: ${out.status} ${JSON.stringify(out.json)}`);
  return id;
}

module.exports = { proofFor, atStage, moveAs, addAt, importSheet, ADDABLE, MADE_UP };
