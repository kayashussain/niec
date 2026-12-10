// Who may look at Partner Universities, B2B Partners and Agents, and how much of each they see (the owner, 14 Nov 2026):
//
//   Admin                     everything, and the only one who changes anything.
//   Manager                   every detail with the commission (slabs, payment terms, commission lists, agreement files), to look at.
//   Application and Mock Team Partner Universities, B2B Partners and Agents without the commission: no slabs, payment terms,
//                             commission lists, agreement files or notes.
//   B2B Partners, set up      the Application Team also sets B2B partners up (the owner, 15 Nov 2026): it sees the whole list with the
//                             names on the sheet that are not set up yet and presses Not a partner (nothing is added by hand any
//                             more, the owner, 20 Nov 2026);
//                             on a partner it changes only how to submit: the portal link (or email), its username and its password.
//                             Everything else (name, status, agreement, contacts, commission lists, notes, removing) stays Admin's.
//                             Since the page closed to that team's own people (21 Nov 2026), their requests change nothing on
//                             B2B Partners (the owner, 27 Nov 2026; portal-api.js). This set-up is left to a person who is also
//                             in another team, whose menu still has the page.
//   Portal logins             the username and password of a portal are for Admin and the Application Team only (the owner,
//                             14 Nov 2026): the Application Team submits the applications; everyone else sees the portal link only.
//                             A person who is also in the Mock Team counts as Application Team here only when the Application Team
//                             is their own team (Users, "Their own team"): the Mock Team never sees a portal password, even when
//                             given the Application Team's students too (the owner, 15 Nov 2026). Where a login was held back the
//                             page is told only that there is one (`loginHidden`), to say "you do not have access" when asked.
//   A branch                  none of these pages (the owner, 26 Nov 2026).
//   Follow-up Team            none of these pages.
//   Answer 71 (10 Dec 2026)   the partner lists are closed to every account that does not see the University Partner
//                             (Teams.seesPartner false: the Mock Team, the branches, the Follow-up Team, a read-only account): no
//                             Partner Universities, B2B Partners, Agents or Apply through for them, so Universities has no "Apply now"
//                             for the Mock Team and no partner name reaches them from these lists (it replaces the Mock Team's view-only
//                             partner pages of 22 Nov 2026). Admin, the Manager and the Application Team are unchanged.
//   Answer 72 (10 Dec 2026)   Partners is for Admin and the Manager only: no other account (the Application Team included) has a
//                             Partners page, entry or partner list (Partner Universities, B2B Partners, Agents, Apply through), and the
//                             Application Team no longer sets B2B partners up. It keeps what the student card needs: the University
//                             Partner box (/api/partner-choices, /api/application-partners, Teams.setsPartner) and, on a university's
//                             page in Universities, where that one university is applied through (applyNow below).
//
// The server strips what an account may not see before anything is sent, so it is never in the page, not even hidden.
const Teams = require('../shared/teams');

// Works as the Application Team for the partner pages: in the Application Team, and not in the Mock Team unless the Application Team
// is their own team. A Mock Team person given the Application Team's students as extra access does not see logins or set partners up.
function appTeam(user) {
  const w = Teams.who(user);
  if (!w.departments.includes('application')) return false;
  if (!w.departments.includes('mock')) return true;
  return Boolean(user && user.taskTeam === 'application');
}

// Apply through (the owner, 20 Nov 2026): Admin chooses the partner; the Application Team (and the Mock Team's own people) look.
function partnerAccess(user) {
  const w = Teams.who(user);
  // Version 1.6 (the owner, 4 Dec 2026, answer 35): the Manager has Admin's rights, so the partners in full too.
  if (w.role === 'admin' || w.role === 'manager') return { direct: 'full', b2b: 'full', agents: 'full', applyThrough: 'full' };
  // Answer 72 (10 Dec 2026): Partners is Admin's and the Manager's only, so every other account is sent no partner list (answer 71 had
  // already closed them to the teams that do not see the University Partner; now the Application Team too).
  return { direct: null, b2b: null, agents: null, applyThrough: null };
}

// Apply now on a university's page in Universities (/api/apply-through/find: where that one university is applied through, its portal
// and contacts): Admin, the Manager and the people who also see the University Partner in the Application Team (answer 71 kept it for
// them; answer 72 keeps Universities for everyone and closes only the Partners lists). Not a list: one university at a time.
function applyNow(user) {
  const w = Teams.who(user);
  if (w.role === 'admin' || w.role === 'manager') return true;
  if (!Teams.seesPartner(user)) return false;
  return appTeam(user) || Teams.ownTeamMock(user);
}

const omit = (o, keys) => { const out = { ...o }; keys.forEach((k) => { delete out[k]; }); return out; };
const LOGIN = ['applyUser', 'applyPassword', 'applyLogin'];
// Who sees the username and password of a portal: Admin and the Application Team.
const seesLogins = (user) => Teams.hasAdminRights(user) || appTeam(user);
const hasLogin = (o) => Boolean(o && (o.applyUser || o.applyPassword || o.applyLogin));
// A Partner University as an account may see it (one from the list, or the whole record). `login`: the portal login is kept.
function shapeDirect(u, level, login = false) {
  if (!u || level === 'full') return u;
  const hide = login ? [] : LOGIN;
  const held = !login && hasLogin(u) ? { loginHidden: true } : {};
  if (level === 'commission') return { ...omit(u, hide), ...held };
  return { ...omit(u, [...hide, 'slabs', 'slabCount', 'paymentTerms', 'agreements', 'agreementCount', 'notes', 'commissionStructures']), ...held };
}
// A B2B partner or an agent as an account may see it.
function shapePartner(p, level, login = false) {
  if (!p || level === 'full') return p;
  const hide = login ? [] : LOGIN;
  const held = !login && hasLogin(p) ? { loginHidden: true } : {};
  if (level === 'commission') return { ...omit(p, hide), ...held };
  return { ...omit(p, [...hide, 'commissions', 'commissionCount', 'agreements', 'agreementCount', 'notes', 'commissionStructures']), ...held };
}

module.exports = { partnerAccess, applyNow, shapeDirect, shapePartner, seesLogins, appTeam };
