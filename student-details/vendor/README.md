# Libraries kept with the portal

- `pdf.min.js` and `pdf.worker.min.js`: pdf.js 3.11.174 (Mozilla, Apache License 2.0, `LICENSE-pdfjs.txt`), the `build` folder of the
  npm package `pdfjs-dist@3.11.174`, unchanged. Used only by `doc-shrink.js` on the student card, and loaded only when a PDF over 5 MB
  is chosen for upload (version 1.6, task J): its pages are drawn as pictures and saved again as a smaller PDF in the browser.
  Pinned: a new version is taken only on purpose, with its own check.
