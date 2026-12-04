// Version 1.6 (strict data, the owner, 4 Dec 2026): a stage needs its proof for every account, Admin included (shared/teams.js
// stageNeeds): past Application Stage the university, course, application day and offer; CAS Issued and later the CAS received day;
// Visa Issued the visa received day; PCI Failed the Pre-CAS Interview recorded as Fail. Tests that need a made-up student at a later
// stage give it that proof here, as a person would have to. All values are made up.
'use strict';
const Teams = require('../../shared/teams');

const MADE_UP = {
  'UNIVERSITY NAME': 'Test University', 'COURSE NAME': 'MSc Test', 'APPLICATION SUBMISSION DATE': '2026-09-01', 'OFFER RECEIVED DATE': '2026-09-20',
  'CAS RECEIVED DATE': '2026-10-20', 'VISA RECEIVED DATE': '2026-11-20',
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
async function moveAs(admin, id, stage, extra = {}) {
  const wb = (await admin('GET', '/api/data')).json;
  let found = false;
  wb.sheets.forEach((sh) => sh.rows.forEach((r) => { if (r._id === id) { Object.assign(r, extra); Object.assign(r, proofFor(stage, r), { 'APPLICATION STATUS': stage }); found = true; } }));
  if (!found) throw new Error(`no student ${id}`);
  const out = await admin('POST', '/api/data', { sheets: wb.sheets, activeSheetId: wb.activeSheetId, baseRevision: wb.revision });
  if (out.status !== 200) throw new Error(`moving ${id} to ${stage}: ${out.status} ${JSON.stringify(out.json)}`);
  return out;
}

// The stages Add student offers (the ones whose needs the form can meet).
const ADDABLE = Teams.ALL_STATUSES.filter((st) => !Teams.needsMessage(Teams.stageNeeds({}, st, ''), st));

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
