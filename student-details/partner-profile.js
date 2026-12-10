// A partner's own page in Partners (answer 72, the owner, 10 Dec 2026), for Admin and the Manager: what the side panel shows above
// and below its contacts, worked out on the server from what is already kept, nothing new stored but the card's own About and the
// dated agreement files.
//
//   logo, website   B2B partner: the mark and website kept in the code (partner-brands.js). Partner University: its logo from its
//                   page in Universities, else the mark in the code (Oxford International, Navitas); its website from its page in
//                   Universities when the page has one, else the code's.
//   about           the card's own About (written in its Edit window), else the one in the code for a known partner, else ''.
//   campuses        Partner University: its campuses (the card's own). B2B partner: its offices, from the card's City or country.
//   intakes         the intakes now open (the season worked on and the next, intake-window.js) with the universities that have courses
//                   for them on Universities and are not closed: a Partner University's own page; a B2B partner's (or a group's such
//                   as Navitas or OIEG, which has no page of its own) the places Apply through lists it for. Each university opens its
//                   page in Universities at that intake (/universities?u=ID&intake=CODE).
//   agreements      the files uploaded as agreements, newest first (never a commission PDF; see isAgreement).
const IntakeWindow = require('./intake-window');
const Names = require('./uni-names');
const { brandOf } = require('./partner-brands');
const { partnerName, squash } = require('./partner-names');

// An agreement file: one uploaded as an agreement (answer 72). A Partner University's files saved before then were all agreements,
// unless a commission refers to one; a B2B partner's files saved before then were the commission PDFs (commissionEditor), so none of
// those is listed as an agreement.
function isAgreement(file, card, kind) {
  if (!file) return false;
  if (file.kind) return file.kind === 'agreement';
  if (kind !== 'direct') return false;
  return ![...(card.commissions || []), ...(card.commissionStructures || [])].some((c) => c && c.fileId === file.id); // nor a commission structure's PDF
}
const agreementsOf = (card, kind) => (card.agreements || []).filter((a) => isAgreement(a, card, kind))
  .map((a) => ({ id: a.id, name: a.name, size: a.size, uploadedAt: a.uploadedAt, uploadedBy: a.uploadedBy || '', ...(a.validFrom ? { validFrom: a.validFrom } : {}), ext: a.ext }))
  .sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));

// The seasons shown: the one worked on and the next (January 2027 and May 2027 in December 2026).
const seasonsNow = (date) => IntakeWindow.readParts(date).slice(0, 2);

function createPartnerProfile({ facts, applyThrough, logoOf = () => '' }) {
  const pageOf = (name) => Names.find(facts.all(), name);
  // The places Apply through lists a partner for (as its chosen partner, one of its options, or its own direct route).
  function placesOf(name) {
    const k = squash(partnerName(name));
    const named = (n) => squash(partnerName(n)) === k || (k.includes('oxfordinternational') && /^oieg$/i.test(String(n).trim()));
    return (applyThrough ? applyThrough.choices() : []).filter((e) => [e.partner, ...(e.options || []), e.directPartner].filter(Boolean).some(named)).map((e) => e.name);
  }
  // Each season with the universities (pages in Universities) that have open courses in it.
  function intakesOf(pages, date) {
    const ids = [...new Map(pages.filter(Boolean).map((u) => [u.id, u])).values()];
    return seasonsNow(date).map((season) => {
      const byId = new Map(facts.list('', season).map((u) => [u.id, u]));
      const universities = ids.map((p) => byId.get(p.id)).filter((u) => u && u.courseCount > 0 && !u.closed)
        .map((u) => ({ id: u.id, name: u.name })).sort((a, b) => a.name.localeCompare(b.name));
      return { code: season.code, label: season.label, title: season.title, universities };
    }).filter((s) => s.universities.length);
  }
  const websiteOfPage = (page) => (page && ((page.profile && page.profile.website) || page.website)) || '';

  // kind 'b2b' or 'direct'; card as the store keeps it (b2b.get / direct.get).
  function profile(kind, card, date) {
    const brand = brandOf(card.name);
    const own = String(card.about || '').trim();
    const about = own || (brand ? brand.about : '');
    if (kind === 'direct') {
      const page = pageOf(card.name);
      const campuses = (card.campuses || []).map((c) => [...new Set([c.name, c.city].filter(Boolean).map((x) => String(x).trim()))].join(', ')).filter(Boolean);
      // A group with no page of its own (Navitas, OIEG) shows the places Apply through lists it for.
      const pages = page ? [page] : placesOf(card.name).map(pageOf);
      return {
        kind, logo: logoOf(card.name) || (brand ? 'partner-logos/' + brand.logo /* relative: the page adds the portal's own address (/niec/ on live) */ : ''), website: (/^https?:\/\//i.test(websiteOfPage(page)) ? websiteOfPage(page) : '') || (brand ? brand.website : ''),
        about, aboutOwn: Boolean(own), campuses, intakes: intakesOf(pages, date), agreements: agreementsOf(card, kind),
      };
    }
    const offices = String(card.city || '').split(/\s*[,;/]\s*|\s+and\s+/).map((x) => x.trim()).filter(Boolean);
    return {
      kind, logo: brand ? 'partner-logos/' + brand.logo /* relative: the page adds the portal's own address (/niec/ on live) */ : '', website: brand ? brand.website : '',
      about, aboutOwn: Boolean(own), offices, intakes: intakesOf(placesOf(card.name).map(pageOf), date), agreements: agreementsOf(card, kind),
    };
  }
  return { profile, placesOf };
}

module.exports = { createPartnerProfile, isAgreement, agreementsOf, seasonsNow };
