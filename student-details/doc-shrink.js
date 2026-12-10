// A document made 5 MB or smaller on the person's own computer before it is sent (version 1.6, task J; the owner, 4 Dec 2026: "the
// document should be automatically compressed to 5 MB"). Used by the upload window of the student card (student-page.js).
//
//   A file up to 5 MB is sent as it is.
//   A picture (JPG, PNG) over 5 MB is drawn again smaller: its longest side and its quality are stepped down until it is 5 MB or less
//   (saved as a JPG).
//   A PDF over 5 MB has its pages drawn as pictures by the PDF reader (vendor/pdf.min.mjs, loaded only now, never when a page opens) and
//   saved again as a new PDF of those pictures, each page given its share of the 5 MB.
//   A Word file over 5 MB, or anything that cannot get under 5 MB, is not sent: the person is told what to do.
//   Anything over 200 MB is refused before it is read (the owner chose 200 MB as the largest file that can be chosen).
// Nothing is guessed: the person sees the size before and after, and the server refuses anything over 5 MB all the same.
(function () {
  const MAX = 5 * 1024 * 1024;
  const HARD_MAX = 200 * 1024 * 1024;
  const KINDS = { pdf: '.pdf', jpg: '.jpg', jpeg: '.jpg', png: '.png', doc: '.doc', docx: '.docx' };
  const extOf = (name) => KINDS[String(name || '').toLowerCase().split('.').pop()] || '';
  const mb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

  const toBlob = (canvas, quality) => new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', quality));
  // A canvas `w` by `h` with a white ground (a see-through PNG would otherwise turn black as a JPG).
  function canvasOf(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    return { c, g };
  }
  async function readImage(file) {
    if (typeof createImageBitmap === 'function') { try { return await createImageBitmap(file); } catch (e) { /* the older way below */ } }
    const url = URL.createObjectURL(file);
    try {
      return await new Promise((resolve, reject) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = () => reject(new Error('This picture cannot be read.')); im.src = url; });
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  // Longest side and quality, stepped down together until the picture fits.
  const IMAGE_STEPS = [[4000, 0.85], [3200, 0.8], [2600, 0.75], [2200, 0.7], [1800, 0.65], [1500, 0.6], [1200, 0.55]];
  async function shrinkImage(file, limit, onStep) {
    const im = await readImage(file);
    const w0 = im.width || im.naturalWidth; const h0 = im.height || im.naturalHeight;
    if (!w0 || !h0) throw new Error('This picture cannot be read.');
    for (const [side, q] of IMAGE_STEPS) {
      const k = Math.min(1, side / Math.max(w0, h0));
      const { c, g } = canvasOf(w0 * k, h0 * k);
      g.drawImage(im, 0, 0, c.width, c.height);
      if (onStep) onStep();
      const b = await toBlob(c, q);
      if (b && b.size <= limit) return b;
    }
    return null;
  }

  // The PDF reader, loaded once, only when it is needed. Fix round 1 (the review of 4 Dec 2026): pdf.js 4.10.38, its legacy build (a
  // module, loaded with import()), in place of 3.11.174, which had a known flaw (CVE-2024-4367); it is still asked never to run code
  // from a PDF's fonts (isEvalSupported: false, below). The address is the page's own folder, so it works under /niec too.
  let reader = null;
  const vendorUrl = (name) => new URL(`vendor/${name}`, document.baseURI).href;
  function loadReader() {
    if (!reader) {
      reader = import(vendorUrl('pdf.min.mjs')).then((lib) => {
        if (!lib || !lib.getDocument) throw new Error('The PDF reader did not load.');
        lib.GlobalWorkerOptions.workerSrc = vendorUrl('pdf.worker.min.mjs');
        return lib;
      }, () => { reader = null; throw new Error('The PDF reader did not load. Check the connection and try again.'); });
    }
    return reader;
  }
  // A PDF of pictures, one picture per page (each JPG kept as it is: /DCTDecode). `pages`: [{ jpg: Uint8Array, w, h (pixels), pw, ph (points) }].
  function pdfOfPictures(pages) {
    const enc = new TextEncoder();
    const parts = []; let size = 0; const offsets = [];
    const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
    const obj = (n, body) => { offsets[n] = size; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
    put('%PDF-1.4\n%âãÏÓ\n');
    const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
    obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => put(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`));
    pages.forEach((p, i) => {
      const page = 3 + i * 3; const img = page + 1; const content = page + 2;
      const pw = p.pw.toFixed(2); const ph = p.ph.toFixed(2);
      obj(page, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${img} 0 R >> >> /Contents ${content} 0 R >>`));
      obj(img, () => { put(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`); put(p.jpg); put('\nendstream'); });
      const draw = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
      obj(content, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    });
    const count = 3 + pages.length * 3;
    const xref = size;
    let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
    for (let n = 1; n < count; n += 1) table += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
    put(table + `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }
  const PAGE_STEPS = [[1800, 0.8], [1500, 0.72], [1250, 0.65], [1000, 0.58], [800, 0.5], [650, 0.45]];
  async function shrinkPdf(file, limit, onStep) {
    const lib = await loadReader();
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    const n = doc.numPages;
    const budget = (limit - 4096 - n * 400) / n; // each page's share, after the PDF's own words
    if (budget < 20000) return { blob: null, pages: n };
    const out = [];
    for (let i = 1; i <= n; i += 1) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      let done = null;
      for (const [side, q] of PAGE_STEPS) {
        const k = side / Math.max(base.width, base.height);
        const vp = page.getViewport({ scale: k });
        const { c, g } = canvasOf(vp.width, vp.height);
        await page.render({ canvasContext: g, viewport: vp }).promise;
        const b = await toBlob(c, q);
        if (b && b.size <= budget) { done = { jpg: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height, pw: base.width, ph: base.height }; break; }
      }
      page.cleanup();
      if (onStep) onStep(i, n);
      if (!done) { doc.destroy(); return { blob: null, pages: n }; }
      out.push(done);
    }
    doc.destroy();
    const blob = pdfOfPictures(out);
    return { blob: blob.size <= limit ? blob : null, pages: n };
  }

  // { ok: true, blob, ext, before, after, shrunk } or { ok: false, error } for the file the person chose.
  async function prepare(file, { limit = MAX, onStep } = {}) {
    const ext = extOf(file && file.name);
    if (!file || !ext) return { ok: false, error: 'Choose a PDF, a picture (JPG or PNG) or a Word document (.doc, .docx).' };
    if (file.size > HARD_MAX) return { ok: false, error: `This file is ${mb(file.size)}. Files up to 200 MB can be chosen: save a smaller copy and upload again.` };
    if (!file.size) return { ok: false, error: 'This file is empty.' };
    if (file.size <= limit) return { ok: true, blob: file, ext, before: file.size, after: file.size, shrunk: false };
    try {
      if (ext === '.jpg' || ext === '.png') {
        const b = await shrinkImage(file, limit, onStep);
        if (!b) return { ok: false, error: 'This picture cannot be made 5 MB or smaller. Save it as a PDF and upload again.' };
        return { ok: true, blob: b, ext: '.jpg', before: file.size, after: b.size, shrunk: true };
      }
      if (ext === '.pdf') {
        const r = await shrinkPdf(file, limit, onStep);
        if (!r.blob) return { ok: false, error: `This PDF (${r.pages} pages) cannot be made 5 MB or smaller here. Split it into smaller PDFs, or save a smaller copy, and upload again.` };
        return { ok: true, blob: r.blob, ext: '.pdf', before: file.size, after: r.blob.size, shrunk: true };
      }
      return { ok: false, error: `This Word document is ${mb(file.size)}, more than 5 MB. Save it as PDF and upload again.` };
    } catch (e) {
      return { ok: false, error: `This file cannot be read (${e && e.message ? e.message : 'unknown reason'}). Save it as PDF and upload again.` };
    }
  }

  window.DocShrink = { prepare, extOf, mb, MAX, HARD_MAX, pdfOfPictures, loadReader }; // loadReader: also for answer 85's reading of the words
})();
