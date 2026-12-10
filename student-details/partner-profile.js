// A partner's own page in Partners (answer 72, the owner, 10 Dec 2026), for Admin and the Manager: what the side panel shows above
// and below its contacts, worked out on the server from what is already kept, nothing new stored but the card's own About and the
// dated agreement files.
//
//   logo, website   B2B partner: the mark and website kept in the code (partner-brands.js). Partner University: its logo from its
//                   page in Universities, else the mark in the code (Oxford International, Navitas); its website from its page in
//                   Universities when the page has one on the university's own address (university-websites.js), else the
//                   university's own address, else the page's, else the code's. (Deep review 5: University of West London's page in
//                   Universities holds a recruiter's client list as its website; "Ulster University (QA)" had none.)
//   about           the card's own About (written in its Edit window), else the one in the code for a known partner, else (a Partner
//                   University) the first sentences of its About in Universities, else ''. aboutFrom says which: 'own', 'site', 'page'.
//                   (Deep review 5, 10 Dec 2026: the Partner Universities showed no About at all, though Universities has one.)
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
const Websites = require('./university-websites');

// The university's own address, by its name in the list of official websites (a campus run by QA, "Ulster University (QA)", is the
// university's: the brackets and a London, Birmingham or Manchester campus are left out when the whole name is not in the list).
function officialHosts(name) {
  const tries = [String(name || '').trim()];
  const plain = tries[0].replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  tries.push(plain, plain.replace(/\s+(London|Birmingham|Manchester)$/i, ''));
  for (const t of tries) {
    const key = Object.keys(Websites.BY_NAME).find((k) => Names.same(k, t));
    if (key) return Websites.BY_NAME[key];
  }
  return [];
}
function websiteFor(name, pageSite, brandSite) {
  const hosts = officialHosts(name);
  const page = /^https?:\/\//i.test(pageSite || '') ? pageSite : '';
  if (page && (!hosts.length || Websites.onHosts(page, hosts))) return page;
  if (hosts.length) return `https://www.${hosts[0]}/`;
  return page || brandSite || '';
}
// A short About from the page in Universities: its first sentences, up to about 320 characters, never cut inside a word.
function shortAbout(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const sentences = t.match(/[^.!?]+[.!?]+(\s|$)/g) || [t];
  let out = '';
  for (const s of sentences) { if (out && (out + s).length > 320) break; out += s; }
  out = out.trim();
  if (out.length > 360) out = out.slice(0, 357).replace(/\s+\S*$/, '') + '...';
  return out;
}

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
  // A university's own website first (10 Dec 2026: University of West London's page carried a partner-read "website" of another
  // company): the page's typed website, then the profile's when it is on the university's own site, then the university's own site
  // as university-websites.js knows it, then whatever the profile says.
  const UW = require('./university-websites');
  const websiteOfPage = (page) => {
    if (!page) return '';
    const hosts = UW.hostsOf(page);
    const own = (u) => Boolean(u) && (!hosts.length || UW.onHosts(u, hosts));
    const prof = (page.profile && page.profile.website) || '';
    if (page.website) return page.website;
    if (own(prof)) return prof;
    if (hosts.length) return UW.websiteOf(page) + '/';
    return prof;
  };

  // kind 'b2b' or 'direct'; card as the store keeps it (b2b.get / direct.get).
  function profile(kind, card, date) {
    const brand = brandOf(card.name);
    const own = String(card.about || '').trim();
    let about = own || (brand ? brand.about : '');
    let aboutFrom = own ? 'own' : about ? 'site' : '';
    if (kind === 'direct') {
      const page = pageOf(card.name);
      if (!about && page && page.profile) { about = shortAbout(page.profile.about); aboutFrom = about ? 'page' : ''; }
      const campuses = (card.campuses || []).map((c) => [...new Set([c.name, c.city].filter(Boolean).map((x) => String(x).trim()))].join(', ')).filter(Boolean);
      // A group with no page of its own (Navitas, OIEG) shows the places Apply through lists it for.
      const pages = page ? [page] : placesOf(card.name).map(pageOf);
      return {
        kind, logo: logoOf(card.name) || (brand ? 'partner-logos/' + brand.logo /* relative: the page adds the portal's own address (/niec/ on live) */ : ''), website: websiteFor(card.name, websiteOfPage(page), brand ? brand.website : ''),
        about, aboutOwn: Boolean(own), aboutFrom, campuses, intakes: intakesOf(pages, date), agreements: agreementsOf(card, kind),
      };
    }
    const offices = String(card.city || '').split(/\s*[,;/]\s*|\s+and\s+/).map((x) => x.trim()).filter(Boolean);
    return {
      kind, logo: brand ? 'partner-logos/' + brand.logo /* relative: the page adds the portal's own address (/niec/ on live) */ : '', website: brand ? brand.website : '',
      about, aboutOwn: Boolean(own), aboutFrom, offices, intakes: intakesOf(placesOf(card.name).map(pageOf), date), agreements: agreementsOf(card, kind),
    };
  }
  return { profile, placesOf };
}

module.exports = { createPartnerProfile, isAgreement, agreementsOf, seasonsNow, websiteFor, shortAbout };
