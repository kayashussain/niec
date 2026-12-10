// The B2B Partners list: the other businesses NIEC works with to recruit students or to apply to universities. Each has its contact
// people, agreement dates and files, the commission structure of each intake and notes. Admin changes them, the Application Team sets
// them up without the commission, and the Manager and the Mock Team look at them, with what partner-access.js allows. Kept in b2b-partners.json in the data folder, with the agreement files in b2b-files/
// (never in git, never served as pages). The store itself is the one the Partner Universities use (direct.js).

const { createDirect, applyRoute, endedNote, aboutOf, cleanApplyEmail, STATUSES, LIMITS } = require('./direct');

const str = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').slice(0, max) : '');

// What is kept for a partner, whatever was sent: only the known fields, as text, within limits.
function cleanPartner(input, old = {}) {
  const contacts = (Array.isArray(input.contacts) ? input.contacts : []).slice(0, LIMITS.contacts).map((c) => ({
    name: str(c && c.name, LIMITS.short).trim(), email: str(c && c.email, LIMITS.short).trim(), phone: str(c && c.phone, LIMITS.short).trim(),
  })).filter((c) => c.name || c.email || c.phone);
  // The commission structure of each intake: a link to where it is written (the PDF files are uploaded beside it).
  // Answer 74 (10 Dec 2026): the Edit window no longer asks for these (the commission structure part reads them); a save without them
  // keeps the ones stored. Sent on purpose, they are read as before.
  const commissions = (Array.isArray(input.commissions) ? input.commissions : Array.isArray(old.commissions) ? old.commissions : []).slice(0, 40).map((c) => {
    const link = str(c && c.link, 500).trim();
    // The PDF of the intake's commission list is one of the files uploaded for the partner (named by its id).
    const fileId = /^[a-f0-9]{12}$/.test(String(c && c.fileId)) && (old.agreements || []).some((a) => a.id === c.fileId) ? c.fileId : '';
    return { intake: str(c && c.intake, LIMITS.short).trim(), link: /^https?:\/\/[^\s<>"']+$/i.test(link) ? link : '', fileId, note: str(c && c.note, LIMITS.short).trim() };
  }).filter((c) => c.intake || c.link || c.fileId || c.note);
  const status = STATUSES.includes(input.status) ? input.status : (STATUSES.includes(old.status) ? old.status : 'Active');
  return {
    id: old.id,
    name: str(input.name, LIMITS.name).trim() || old.name || '',
    status,
    city: str(input.city, LIMITS.short).trim(),
    agreementStart: str(input.agreementStart, 40).trim(),
    agreementEnd: str(input.agreementEnd, 40).trim(),
    contacts,
    commissions,
    // Where the team sends a student's application through this partner: a portal (with its login) or an email, as on Partner Universities.
    ...applyRoute(input),
    notes: str(input.notes, LIMITS.text),
    // A short About (answer 72), as on Partner Universities (direct.js aboutOf).
    ...aboutOf(input),
    // Stopped working with (version 1.6): the day and who, kept while it is Ended (see endedNote in direct.js).
    ...endedNote(input, old, status),
  };
}

// What a save would have dropped without a word (the error-states review of 7 Dec 2026): cleanPartner keeps only a real web address or
// email for how to apply, only https links for the commission lists, and the page then said "Saved, but the link was not kept" (half
// saved) or nothing at all. Such a save is now refused whole, with the box named, and nothing is written.
const ONE_EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
function partnerProblem(input) {
  const route = typeof input.apply === 'string' ? applyRoute(input) : null;
  if (route && input.apply.trim() && !route.applyPortal && !route.applyEmail) return 'The portal link or email does not look right: write a web address (https://…) or one or more email addresses. Nothing was saved.';
  if (route && route.applyEmail && typeof input.applyCc === 'string' && input.applyCc.trim() && !cleanApplyEmail(input.applyCc)) return 'CC does not look right: write one or more email addresses, separated by commas. Nothing was saved.';
  for (const c of (Array.isArray(input.contacts) ? input.contacts : [])) {
    const email = String((c && c.email) || '').trim();
    if (email && !ONE_EMAIL.test(email)) return `The contact email "${email.slice(0, 80)}" does not look right. Nothing was saved.`;
    const phone = String((c && c.phone) || '').trim();
    if (phone && (phone.match(/\d/g) || []).length < 6) return `The contact phone "${phone.slice(0, 80)}" is not a phone number. Nothing was saved.`;
  }
  for (const c of (Array.isArray(input.commissions) ? input.commissions : [])) {
    const link = String((c && c.link) || '').trim();
    if (link && !/^https?:\/\/[^\s<>"']+$/i.test(link)) return `The commission link of ${String((c && c.intake) || 'an intake').slice(0, 60)} does not look right: a link starts with https://. Nothing was saved.`;
  }
  return '';
}

const summary = (p) => ({
  id: p.id, name: p.name, status: p.status, city: p.city,
  agreementStart: p.agreementStart, agreementEnd: p.agreementEnd, agreementCount: p.agreements.length, updatedAt: p.updatedAt,
  contact: p.contacts[0] || { name: '', email: '', phone: '' }, contactCount: p.contacts.length, commissionCount: (p.commissions || []).length,
  // The login is carried for Admin, to copy from the list; partner-access.js removes it for everyone else.
  applyPortal: p.applyPortal || '', applyEmail: p.applyEmail || '', applyCc: p.applyCc || '', applyUser: p.applyUser || '', applyPassword: p.applyPassword || '',
  commissions: (p.commissions || []).map((c) => { const f = (p.agreements || []).find((a) => a.id === c.fileId); return { intake: c.intake, link: c.link || '', fileId: c.fileId || '', fileName: f ? f.name : '' }; }),
  ...(p.endedAt ? { endedAt: p.endedAt, endedBy: p.endedBy || '' } : {}),
});

const createB2b = (dir, options = {}) => createDirect(dir, {
  starters: [], file: 'b2b-partners.json', filesFolder: 'b2b-files', clean: cleanPartner, summary, what: 'partner', pdfOnly: false, ...options,
});

module.exports = { createB2b, cleanPartner, partnerProblem };
