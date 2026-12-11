// A request to a partner or a university website that does not give up at the first hiccup (the owner, 11 Dec 2026: "make that
// fetching system very strong"). Every reader of Universities (partner-refresh.js, navitas-toolkit.js, course-sitemap.js,
// course-watch.js) asks through this:
//   - each try has its own time limit (a stalled website never holds a reading);
//   - a try that fails on the way (no answer, the connection cut, the time limit) or that the website answers "busy" (429) or with a
//     fault of its own (500 and up) is tried again, up to 3 tries in all, waiting longer each time (2 s, then 6 s; a 429's
//     Retry-After is followed up to 30 s);
//   - any other answer (200, 301, 401, 404 ...) is given back at once: a refused login is never tried again (repeated wrong sign-ins
//     can lock an account) and a page that is gone stays gone.
// The last answer or error is what the reader gets, so a reading that still fails after 3 tries is told as before.
// SR360_RETRY_WAIT_MS (the tests set it to 0) replaces the waits; unset on the live server.

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const DEFAULT_WAITS = [2000, 6000];

function waitsFromEnv() {
  const v = process.env.SR360_RETRY_WAIT_MS;
  if (v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? [n, n] : null;
}

// `fetchImpl` is fetch or a test's stand-in. Options: tries (3), timeoutMs (30000, per try; not added when the caller gives its own
// signal), waits ([2000, 6000]), retryStatus (429 and 500 up), wait (a stand-in for the pause), onRetry({ url, attempt, reason }).
function retrying(fetchImpl, { tries = 3, timeoutMs = 30000, waits = null, retryStatus = (s) => s === 429 || s >= 500, wait = sleep, onRetry = () => {} } = {}) {
  const pauses = waits || waitsFromEnv() || DEFAULT_WAITS;
  return async function fetchWithRetry(url, opts = {}) {
    let lastError = null;
    for (let attempt = 1; attempt <= tries; attempt += 1) {
      const signal = opts.signal || (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined);
      let res = null;
      try {
        res = await fetchImpl(url, signal ? { ...opts, signal } : opts);
      } catch (e) {
        lastError = e;
        if (attempt === tries || (opts.signal && opts.signal.aborted)) throw e;
        try { onRetry({ url, attempt, reason: String((e && e.message) || e) }); } catch (x) { /* only a note */ }
        await wait(pauses[Math.min(attempt - 1, pauses.length - 1)]);
        continue;
      }
      if (!res || !retryStatus(Number(res.status)) || attempt === tries) return res;
      // Busy or a fault of the website: the answer's body is let go and the request tried again.
      let pause = pauses[Math.min(attempt - 1, pauses.length - 1)];
      const after = Number(res.headers && res.headers.get ? res.headers.get('retry-after') : NaN);
      if (Number(res.status) === 429 && Number.isFinite(after) && after > 0 && pause > 0) pause = Math.min(30000, Math.max(pause, after * 1000));
      try { if (res.body && res.body.cancel) await res.body.cancel(); } catch (x) { /* nothing to let go */ }
      try { onRetry({ url, attempt, reason: `answered ${res.status}` }); } catch (x) { /* only a note */ }
      await wait(pause);
    }
    if (lastError) throw lastError;
    return null;
  };
}

// Lets the live server answer people between two steps of a long reading (a whole reading is hundreds of pages).
const breathe = () => new Promise((r) => setImmediate(r));

module.exports = { retrying, breathe, sleep };
