// What an agent's registration needs since answer 83 (10 Dec 2026), made up: bank details, a logo (a real small PNG) and a certificate
// (a tiny PDF), as the registration page sends them (base64 in the JSON form).
const { demoLogoPng, demoCertificatePdf } = require('../../scripts/demo-data');

const LOGO = demoLogoPng([20, 83, 45], 24);
const CERT = demoCertificatePdf('Made Up Test Company');
const b64 = (buf) => Buffer.from(buf).toString('base64');
const REG_EXTRA = {
  bank: { holder: 'Made Up Holder (Test)', bank: 'Made Up Bank (Test)', branch: 'Main Branch (Test)', // in proper capitals, as saved (answer 96.2)
    account: '0011 2233 4455', swift: 'MADEUPKA' },
  logo: { name: 'logo.png', data: `data:image/png;base64,${b64(LOGO)}` },
  certificate: { name: 'certificate.pdf', data: `data:application/pdf;base64,${b64(CERT)}` },
};
module.exports = { REG_EXTRA, LOGO, CERT, b64 };
