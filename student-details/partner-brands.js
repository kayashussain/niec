// The partners NIEC knows by name (answer 72, the owner, 10 Dec 2026): each one's own mark (in partner-logos/), its website and a
// short About, written from what the company says of itself on its own website (read 10 Dec 2026; no figure added that the site does
// not state). Used by the Partners pages (B2B partners and Partner Universities: the logo, Website and the About shown when Admin has
// not written one on the card) and by the server (/api/partner-profile). Kept in the code, never stored: a card's own `about`, once
// written in its Edit window, is shown instead.
//
// Used by the server (require) and by the pages (window.PartnerBrands).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PartnerBrands = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  const BRANDS = [
    {
      test: /oxford\s*international|^\s*oi(e)?g\s*$/i, logo: 'oieg-mark.svg', website: 'https://www.oxfordinternational.com/',
      about: 'Oxford International has supported students and education institutions since 1991, with university partners in the UK, the USA, Canada, Australia, Germany and India. It works with over 5,000 agents, its courses help more than 50,000 students a year, and it runs the Oxford ELLT English test.',
    },
    {
      test: /navitas/i, logo: 'navitas-mark.svg', website: 'https://www.navitas.com/',
      about: 'Navitas is a global education provider that connects students, agents, universities and industry: university pathways, direct-degree entry, managed campuses and English-language education. It states 30+ years in operation, 38 university partners and 100+ colleges and campuses.',
    },
    {
      test: /real\s*dreams/i, logo: 'realdreams-mark.png', website: 'https://www.realdreamsedu.com/',
      about: 'Real Dreams Educational Consultancy is a British Council approved consultancy for study in the UK, serving students since 2003, with offices in London, Sydney, Kathmandu, Butwal, Chitwan, Pokhara and Bhairahawa. It represents 60+ UK university and pathway partners and is the exclusive partner in Nepal for York St John University and the University of Worcester.',
    },
    {
      test: /adventus/i, logo: 'adventus-mark.svg', website: 'https://adventus.io/',
      about: 'Adventus.io is a discovery and booking platform for international student recruitment. Institutions, recruiters and service providers find and work with each other on one platform (1,800+ recruiters and 1,500+ institutions, as the site states).',
    },
    {
      test: /official\s*rep|^\s*tor\s*$/i, logo: 'official-mark.png', website: 'https://www.theofficial.io/',
      about: 'The Official Representative connects universities with a verified network of 2,000+ Education Partners and manages the international student recruitment journey. Over 50 UK universities work with it; applications are submitted and tracked through its partner portal, with account support through to the visa outcome.',
    },
    {
      test: /apply\s*board/i, logo: 'applyboard-mark.svg', website: 'https://www.applyboard.com/',
      about: 'ApplyBoard is a study abroad application platform that connects students, recruitment partners and partner schools on a single platform. Its site lists 1,500+ universities and colleges around the world.',
    },
    {
      test: /nis+us/i, logo: 'nissus-mark.png', website: 'https://www.nissus.edu.np/',
      about: 'NISSUS International Education Foundation is a Government of Nepal registered education consultancy at Mid Baneshwor, Kathmandu. It offers study abroad counselling and advising, application processing, career counselling and training, financial counselling and test preparation, and works in the Nepalese market only.',
    },
    {
      test: /awarded/i, logo: 'awarded-mark.png', website: 'https://www.awardededu.com/nepal',
      about: 'Awarded International Education is a study abroad consultancy in Kathmandu (AIRC, ICEF and MOE certified, an IERIN member), counselling for Australia, the UK, the USA, Canada and Europe. It states direct relationships with 100+ universities, with hubs at Putalisadak (head office), New Baneshwor, Pokhara and Birtamode.',
    },
  ];
  const ABOUT_MAX = 600; // the longest About a card keeps (b2b.js, direct.js)
  // The known partner a name is, or null ("Apply Board", "Applyboard", "OIEG" ...).
  const brandOf = (name) => BRANDS.find((b) => b.test.test(String(name || ''))) || null;
  return { BRANDS, ABOUT_MAX, brandOf };
}));
