// Version 1.5 (speed): a page arrives with the answers to its first questions inside it (student-details/early-answers.js). A test that
// holds one of those answers back, to see the page meet it late, takes it out of the page as well: the page then asks for it, and the
// request is held as before. (On the live portal an answer the server is slow to give is left out of the page in the same way.)
'use strict';

// "*/api/partner-choices*" -> "/api/partner-choices"
const partOf = (pattern) => String(pattern).replace(/^\*+|\*+$/g, '');

// The page's HTML without the answers whose address matches one of the patterns.
function withoutAnswers(html, patterns) {
  const parts = patterns.map(partOf).filter(Boolean);
  return html.replace(/<script type="application\/json" data-early-url="([^"]*)">[\s\S]*?<\/script>/g,
    (block, url) => (parts.some((p) => url.replace(/&#38;/g, '&').includes(p)) ? '' : block));
}

// Call from a CDP 'Fetch.requestPaused' handler with the page's own answer paused at the Response stage. Resolves true when handled.
async function fulfilWithout(cdp, e, patterns) {
  if (e.resourceType !== 'Document' || e.responseStatusCode == null) return false;
  const { body, base64Encoded } = await cdp.send('Fetch.getResponseBody', { requestId: e.requestId });
  const html = base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body;
  const responseHeaders = (e.responseHeaders || []).filter((h) => !/^(content-encoding|content-length)$/i.test(h.name));
  await cdp.send('Fetch.fulfillRequest', { requestId: e.requestId, responseCode: e.responseStatusCode, responseHeaders, body: Buffer.from(withoutAnswers(html, patterns), 'utf8').toString('base64') });
  return true;
}

// The pattern that pauses the page itself (its HTML) once its answer has arrived.
const PAGE_PATTERN = { urlPattern: '*', resourceType: 'Document', requestStage: 'Response' };

module.exports = { withoutAnswers, fulfilWithout, PAGE_PATTERN };
