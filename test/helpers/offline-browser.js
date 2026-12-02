// Browser tests must pass on a machine with no outside network, and must not fail because someone else's site is slow or down.
// The pages show pictures from university and partner sites (/api/media sends the browser to the picture's own address when the
// server has no copy yet), and each failed load is a console error, which the tests rightly count as a script error. So every
// https request (the test server is plain http on this computer) is answered here: pictures with a 1x1 PNG, the rest empty.
//
// Why not page.route: any Playwright route makes Chromium hold every request, the test server's included, until Playwright lets
// it go. The "lock Incentive" beacon a page sends as it closes then arrives after the next page has loaded, and the tests of that
// lock fail. Here only https requests are held, through the browser's own Fetch interface, so the test server is never touched.
// It also catches the picture a redirect points to, which page.route never sees.
//
// The Excel library (cdnjs) is only loaded when someone exports or reads a spreadsheet, which no browser test does. Its empty
// answer would fail the integrity check; a test that needs it must pass allow: ['cdnjs.cloudflare.com'] and have the network.

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64').toString('base64');
const TYPES = { Script: 'application/javascript', Stylesheet: 'text/css', Font: 'font/woff2', Document: 'text/html', Fetch: 'application/json', XHR: 'application/json' };

function answer(request, resourceType) {
  if (resourceType === 'Image') return { contentType: 'image/png', body: PNG };
  const body = resourceType === 'Fetch' || resourceType === 'XHR' ? '{}' : '';
  return { contentType: TYPES[resourceType] || 'text/plain', body: Buffer.from(body).toString('base64') };
}

// Hold the https requests of one page and answer them. Pages made by the test and pages the site opens (popups) are both covered.
async function keepPageOffline(context, page, allow, seen) {
  const cdp = await context.newCDPSession(page);
  cdp.on('Fetch.requestPaused', (e) => {
    const host = (() => { try { return new URL(e.request.url).hostname; } catch (err) { return ''; } })();
    if (allow.includes(host)) { cdp.send('Fetch.continueRequest', { requestId: e.requestId }).catch(() => {}); return; }
    seen.push(e.request.url);
    const { contentType, body } = answer(e.request, e.resourceType);
    cdp.send('Fetch.fulfillRequest', {
      requestId: e.requestId, responseCode: 200, body,
      responseHeaders: [{ name: 'Content-Type', value: contentType }, { name: 'Access-Control-Allow-Origin', value: '*' }],
    }).catch(() => { /* the page closed meanwhile */ });
  });
  await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'https://*', requestStage: 'Request' }] });
  // A page that is closing sends the "lock Incentive" beacon. While interception is on, Chromium can hold that beacon until after
  // the test's next request (the Incentive unlock), which it then undoes. So interception is switched off before the page closes.
  const close = page.close.bind(page);
  page.close = async (options) => { await cdp.send('Fetch.disable').catch(() => { /* already gone */ }); return close(options); };
}

// Answer outside hosts for every page of one browser context. `allow` lists hosts let through on purpose (none by default).
function keepOffline(context, { allow = [] } = {}) {
  context.outsideRequests = [];
  const covering = new WeakMap(); // page -> its cover; the 'page' event and newPage both ask, and both must wait for the same one
  const cover = (page) => {
    if (!covering.has(page)) covering.set(page, keepPageOffline(context, page, allow, context.outsideRequests).catch(() => { /* the page closed at once */ }));
    return covering.get(page);
  };
  // newPage waits for the cover, so the test's first goto is already covered; a popup is covered as soon as it appears.
  const newPage = context.newPage.bind(context);
  context.newPage = async (...args) => { const page = await newPage(...args); await cover(page); return page; };
  context.on('page', (page) => { cover(page); });
  return context;
}

// Launch Chromium so that every context made from it (browser.newContext, and browser.newPage, which makes one) is kept offline.
async function launchOffline(playwright, launchOptions, offlineOptions) {
  const browser = await playwright.chromium.launch(launchOptions);
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (options) => keepOffline(await newContext(options), offlineOptions);
  return browser;
}

module.exports = { keepOffline, launchOffline };
