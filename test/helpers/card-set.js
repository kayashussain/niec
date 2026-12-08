// Since the owner's decision of 8 Dec 2026 (CLAUDE.md answer 66) All Students changes only Application Status, for every account,
// Admin included: a detail of a student is changed on the student card. Tests that change a detail "by hand" do it here, as the card does:
// the details with the card's Edit (POST /api/cards/:id/sheet), confirmed as a person confirms it at "Check before saving"; the Student
// Source with the card's source window (POST /api/cards/:id/source, answer 64); and then the stage alone on All Students.
// `call` is a test client: (method, url, body) => { status, json }.
'use strict';
const S = 'APPLICATION STATUS';
const SOURCE = 'STUDENT SOURCE';

// The card's own save of some details of one student. Returns the server's answer.
async function cardSet(call, id, fields) {
  return call('POST', `/api/cards/${encodeURIComponent(id)}/sheet`, { fields, confirmed: true });
}

// What a test used to do with one save of the whole sheet: `mutate(workbook)` changes it as before; each student it changed is then
// written the way a person does it now (source, details on the card, then the stage on All Students). New and removed rows, colours and
// sheets go in one save of the sheet, as before. Returns the first answer that was not 200, or the last one.
async function adminSheet(call, mutate) {
  const before = (await call('GET', '/api/data')).json;
  const after = JSON.parse(JSON.stringify(before));
  mutate(after);
  const held = new Map();
  before.sheets.forEach((sh) => sh.rows.forEach((r) => held.set(r._id, r)));
  const stages = new Map();
  let last = { status: 200, json: { ok: true } };
  for (const sh of after.sheets) {
    for (const row of sh.rows) {
      const was = held.get(row._id);
      if (!was) continue;
      const fields = {};
      let source = null;
      for (const col of new Set([...Object.keys(was), ...Object.keys(row)])) {
        if (col.startsWith('_') || String(was[col] ?? '') === String(row[col] ?? '')) continue;
        if (col === S) stages.set(row._id, row[col]);
        else if (col === SOURCE) source = row[col];
        else fields[col] = row[col] ?? '';
      }
      if (source !== null) { last = await call('POST', `/api/cards/${encodeURIComponent(row._id)}/source`, { source }); if (last.status !== 200) return last; }
      if (Object.keys(fields).length) { last = await cardSet(call, row._id, fields); if (last.status !== 200) return last; }
    }
  }
  // The stage, colours, new and removed students: one save of All Students on top of what the card saved.
  const now = (await call('GET', '/api/data')).json;
  const rowsAfter = new Map();
  after.sheets.forEach((sh) => sh.rows.forEach((r) => rowsAfter.set(r._id, r)));
  const sheets = after.sheets.map((sh) => ({ ...sh, rows: sh.rows.map((r) => {
    const fresh = now.sheets.flatMap((x) => x.rows).find((x) => x._id === r._id);
    if (!fresh || !held.has(r._id)) return r; // a new student (or one brought back) goes as the test made it
    const out = { ...fresh };
    Object.keys(r).filter((k) => k.startsWith('_')).forEach((k) => { out[k] = r[k]; });
    Object.keys(fresh).filter((k) => k.startsWith('_') && !(k in r)).forEach((k) => { delete out[k]; });
    if (stages.has(r._id)) out[S] = stages.get(r._id);
    return out;
  }) }));
  const sent = await call('POST', '/api/data', { sheets, activeSheetId: after.activeSheetId, baseRevision: now.revision });
  return sent.status !== 200 ? sent : (sent.json && sent.json.ok ? sent : last);
}

module.exports = { cardSet, adminSheet };
