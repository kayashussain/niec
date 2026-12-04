# Libraries kept with the portal

- `pdf.min.mjs` and `pdf.worker.min.mjs`: pdf.js 4.10.38 (Mozilla, Apache License 2.0, `LICENSE-pdfjs.txt`), the `legacy/build` folder
  of the npm package `pdfjs-dist@4.10.38`, unchanged. Used only by `doc-shrink.js` on the student card, and loaded only when a PDF over
  5 MB is chosen for upload (version 1.6, task J): its pages are drawn as pictures and saved again as a smaller PDF in the browser.
  `doc-shrink.js` opens every PDF with `isEvalSupported: false`, so no code from a PDF's fonts is ever run.
  Pinned: a new version is taken only on purpose, with its own check.
  SHA-256 as taken from the package:
  `pdf.min.mjs` 44ec6f011027ee77791386b66c14876a5fc29e20bf0433c07c6726fff7212b72,
  `pdf.worker.min.mjs` bd88805178a26c729db8c0107a5b630cb900ec070f4d8c7529a3e45530afd41d.
- Before version 1.6 fix round 1 this was pdf.js 3.11.174 (`pdf.min.js`), replaced because of a known flaw in that version
  (CVE-2024-4367, a PDF could run code in the page when the font option above was left on).
