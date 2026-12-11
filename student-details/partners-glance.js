// Partners at a glance (answer 87, the owner, 11 Dec 2026: design A2 of the canvas "Partners, a professional redesign"). Read only:
// nothing here is stored or changes what is stored. The server (portal-api.js) gives the Partners list, for Admin and the Manager only:
//
//   missingOf(kind, card)        what a working partner still lacks, from its own data, in the list's words: 'Agreement' (no agreement
//                                file uploaded; an agent, which has no files, no day its agreement started), 'Login' (no way to apply saved, or a portal with no username or password; B2B partners
//                                and universities), 'Campuses' (a university with none), 'Contacts' (no contact person). A partner NIEC
//                                stopped working with (Ended) lacks nothing.
//   seasonOf(rows, opts)         one intake sheet's students with a University Partner: how many, their visas, and how many each partner
//                                has (the partner's one name, partner-names.js), busiest first.
//   studentOf(row, sheet, card)  one student of a partner as its page lists it (read only, opening the card): name, intake, stage, the
//                                university and course, and whether an offer or a visa is recorded (decision 2: only saved days count).
const { isAgreement } = require('./partner-profile');

const text = (v) => (v === undefined || v === null ? '' : String(v)).trim();

function missingOf(kind, card) {
  if (!card || card.status === 'Ended') return [];
  const out = [];
  // An agent has no agreement files (b2b-page.js: none are uploaded for agents): its agreement is the day it started.
  if (kind === 'agents' ? !text(card.agreementStart) : !(card.agreements || []).some((a) => isAgreement(a, card, kind))) out.push('Agreement');
  if (kind !== 'agents') {
    const portal = text(card.applyPortal);
    const email = text(card.applyEmail);
    if (!portal && !email) out.push('Login');
    else if (portal && !(text(card.applyUser) && text(card.applyPassword))) out.push('Login');
  }
  if (kind === 'direct' && !(card.campuses || []).some((c) => c && (text(c.name) || text(c.city)))) out.push('Campuses');
  if (!(card.contacts || []).some((c) => c && (text(c.name) || text(c.phone) || text(c.email)))) out.push('Contacts');
  return out;
}

// rows: the sheet's student rows; partnerOf(row): the partner's one name or ''; visaOf(row): true when a visa is recorded.
function seasonOf(rows, { partnerOf, visaOf }) {
  const by = new Map();
  let placed = 0; let visas = 0;
  (rows || []).forEach((row) => {
    const name = text(partnerOf(row));
    if (!name) return;
    placed += 1;
    if (visaOf(row)) visas += 1;
    const k = name.toLowerCase();
    const e = by.get(k) || { name, students: 0 };
    e.students += 1;
    by.set(k, e);
  });
  const partners = [...by.values()].sort((a, b) => b.students - a.students || a.name.localeCompare(b.name));
  return { placed, visas, partners };
}

function studentOf(row, sheet, { nameOf, stageOf, offerOf, visaOf }) {
  return {
    id: row._id, name: nameOf(row), intake: sheet.name, stage: stageOf(row),
    university: text(row['UNIVERSITY NAME']), course: text(row['COURSE NAME']), offer: Boolean(offerOf(row)), visa: Boolean(visaOf(row)),
  };
}

module.exports = { missingOf, seasonOf, studentOf };
