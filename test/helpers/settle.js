// Waiting in a browser test for what the page really does, never for a fixed time (flaky tests, 11 Dec 2026).
//
// A test that pressed something and then waited 400 ms or 2.5 s before looking passed on an idle machine and failed under a full
// `npm test` (three test files at once, each with its own server and Chromium): the page had simply not got there yet. And a test
// that waited for a late answer "to have arrived" by the clock proved nothing when the answer came later still. These helpers wait for
// the event itself: a request answered, the page's own work after it done, a state reached.

// The page has run what it was given: two frames drawn and the tasks queued after them (an answer read, a list drawn, a focus moved).
async function settled(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0)))));
}

// Resolves once a request of the page whose URL passes `match` (a RegExp or a function of the request) has been answered, or has
// failed (a page that cancels an answer it no longer needs). Call it before the action that sends the request.
function requestDone(page, match, { timeout = 60000 } = {}) {
  const passes = typeof match === 'function' ? match : (req) => match.test(req.url());
  return new Promise((resolve, reject) => {
    const off = () => { page.off('requestfinished', seen); page.off('requestfailed', seen); clearTimeout(timer); };
    const seen = (req) => { if (passes(req)) { off(); resolve(req); } };
    const timer = setTimeout(() => { off(); reject(new Error(`no answer within ${timeout} ms to a request matching ${match}`)); }, timeout);
    page.on('requestfinished', seen);
    page.on('requestfailed', seen);
  });
}

// Waits until fn (run in the page) is true, at most `timeout` ms, and never throws: the assertion after it says what is wrong, in the
// test's own words, when the state is never reached.
async function until(page, fn, arg, timeout = 60000) {
  try { await page.waitForFunction(fn, arg, { timeout }); return true; } catch (e) { if (/Target .*closed/.test(e.message)) throw e; return false; }
}

// Asks fn (on the test's side: the stored data, the server) again and again until it gives a true value, which is returned; at most
// `timeout` ms. Returns the last (false) value when the time is up, so the test's own assertion says what is wrong. A save that takes
// three seconds under load passes as soon as it is there; one that never comes still fails.
async function eventually(fn, { timeout = 60000, every = 100 } = {}) {
  const end = Date.now() + timeout;
  let value = await fn();
  while (!value && Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, every));
    value = await fn();
  }
  return value;
}

module.exports = { settled, requestDone, until, eventually };
