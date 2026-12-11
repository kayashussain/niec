// Names an agent's logins and an agent's card may not take (the security review of the agent portal, 10 Dec 2026).
//
// Agents are outside companies. A person's name is how NIEC reads who wrote a note, gave a task or replied (portal-api.js, the card), so
// an agent's login must never look like a person or a team of NIEC, and an agent card's name must never be a word the system itself uses
// for students of no named agent ("Agent"), for the head office or for a branch (agent-portal.js matches a card to its students by name).

const Teams = require('./teams');
const { BRANCHES } = require('../student-details/card-fields.js');

// The key a person's name is compared by: Unicode compatibility form (NFKC), no invisible format characters (zero-width spaces and joiners,
// \p{Cf}), every kind of space as a plain space, spaces collapsed, lower case. "Admin" with a zero-width space or a no-break space is not a new name.
function nameKey(v) {
  return String(v == null ? '' : v).normalize('NFKC').replace(/\p{Cf}+/gu, '').replace(/[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/gu, ' ')
    .trim().toLowerCase();
}
// Letters and digits only, after nameKey: "Head-Office" and "head office" are one word.
const squashKey = (v) => nameKey(v).replace(/[^\p{L}\p{N}]+/gu, '');

// The teams' labels a person's name may not be (an agent's login named "Admin" or "Application Team" would pass as NIEC staff).
function teamLabels() {
  const list = ['Admin', 'Administrator', 'Manager', 'Head of Recruitment', 'Head office', 'NIEC', 'Student Recruit 360', 'Business Development', 'The agent'];
  Object.keys(Teams.DEPARTMENTS).forEach((id) => { const d = Teams.DEPARTMENTS[id]; if (d && d.label) list.push(d.label); });
  BRANCHES.forEach((b) => list.push(b, `${b} Branch`));
  return list;
}
// Round 18 (11 Dec 2026): a name that holds NIEC's own name, or Student Recruit 360's, as a word anywhere ("NIEC Admin", "Ram (NIEC)",
// "Student Recruit 360 Desk"): an agent's person or a registering company would read as NIEC on a note or a task. Words only, so
// "Niece" or "Uniec" are not caught.
function niecLikeName(name) {
  const k = nameKey(name).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return /(^| )niec( |$)/.test(k) || /(^| )student ?recruit ?360( |$)/.test(k);
}
// A person's name that is a team's label (compared by squashKey), or starts with the name Student Recruit 360 writes its own lines with,
// or holds NIEC's name as a word, or the word Admin or Administrator (round 18: "Admin Ram" read as NIEC's Admin on a note).
function reservedPersonName(name) {
  const k = squashKey(name);
  if (!k) return false;
  if (k.startsWith('studentrecruit360')) return true;
  if (niecLikeName(name) || /(^| )(admin|administrator)( |$)/.test(nameKey(name).replace(/[^\p{L}\p{N}]+/gu, ' ').trim())) return true;
  return teamLabels().some((l) => squashKey(l) === k);
}
const PERSON_REFUSAL = (name) => `"${String(name || '').trim()}" is the name of a team or of NIEC itself. Please use the person's own name.`;

// The words an agent card (and a registration's company) may not be named: the unnamed agent source, the head office, NIEC, Admin, a
// visitor and every branch; and anything shorter than 3 letters or digits.
function reservedAgentName(name) {
  const k = squashKey(name);
  if (k.length < 3) return true;
  const words = ['agent', 'agents', 'headoffice', 'niec', 'admin', 'visitor', 'direct', 'studentrecruit360'];
  BRANCHES.forEach((b) => { words.push(squashKey(b), squashKey(`${b} Branch`)); });
  Object.keys(Teams.DEPARTMENTS).forEach((id) => { const d = Teams.DEPARTMENTS[id]; if (d && d.source) words.push(squashKey(d.source)); });
  return words.includes(k);
}
const NIEC_NAME_REFUSAL = (name) => `"${String(name || '').trim()}" holds NIEC's own name. Please write your company's own legal name.`;
const AGENT_NAME_REFUSAL = (name) => `"${String(name || '').trim()}" cannot be an agent's name: it is too short, or it is a word Student Recruit 360 uses for the head office, a branch or students of no named agent. Please write the company's full name.`;

module.exports = { nameKey, squashKey, niecLikeName, reservedPersonName, reservedAgentName, PERSON_REFUSAL, AGENT_NAME_REFUSAL, NIEC_NAME_REFUSAL };
