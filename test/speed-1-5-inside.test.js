// Version 1.5 (speed): a page arrives with the answers to its first questions inside it (student-details/early-answers.js), and
// session.js hands each to the page's own script when it asks. Checked here without a browser: an answer reads back word for word
// whatever it holds (a "</script>" in a student's note cannot end the block); only a plain "200 OK" JSON answer is written in (never an
// error, a login that has run out or an answer that sets a cookie); and every page names questions session.js asks or keeps for it.
// test/speed-1-5-early.test.js checks in the browser that every answer written in is used and not asked of the server again.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { questionsFor, withAnswers, askInside, pageWithAnswers } = require('../student-details/early-answers');

const PAGE = '<!doctype html><html><head></head><body><main></main><script src="session.js" data-early="today"></script><script src="today-page.js"></script></body></html>';
const blocks = (html) => [...html.matchAll(/<script type="application\/json" data-early-url="([^"]*)">([\s\S]*?)<\/script>/g)].map((m) => [m[1].replace(/&#38;/g, '&'), JSON.parse(m[2])]);

test('an answer reads back word for word, whatever it holds, and goes just before session.js', () => {
  const tricky = { note: '</script><script>alert(1)</script> <!-- & "quotes"   /api/x', list: [1, 'a/b', { '<': '>' }] };
  const html = withAnswers(PAGE, [['/api/today', JSON.stringify(tricky)], ['/api/activity?limit=100&offset=0', '[]'], ['/api/tasks', null]]);
  assert.deepStrictEqual(blocks(html), [['/api/today', tricky], ['/api/activity?limit=100&offset=0', []]]);
  assert.ok(html.indexOf('data-early-url') < html.indexOf('src="session.js"'), 'before session.js');
  assert.strictEqual((html.match(/<\/script>/g) || []).length, 4, 'no block ends early');
  assert.ok(!/<\/script><script>alert/.test(html));
  assert.strictEqual(withAnswers(PAGE, [['/api/today', null]]), PAGE, 'nothing to write in: the page as it is');
});

// A stand-in for the server's handler.
const handler = (answers) => async (req, res) => {
  const a = answers[req.url];
  if (!a) { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{"error":"not found"}'); return; }
  if (a.delay) await new Promise((r) => setTimeout(r, a.delay));
  res.writeHead(a.status || 200, { 'Content-Type': a.type || 'application/json; charset=utf-8', ...(a.headers || {}) });
  res.end(a.body);
};
const REQ = { method: 'GET', url: '/today', headers: { cookie: 'sid=x', 'accept-encoding': 'br', 'if-none-match': 'W/"1"' }, user: { username: 'u' } };

test('only a plain "200 OK" JSON answer is written in, asked with the same login', async () => {
  let seen = null;
  const handle = async (req, res) => { seen = req; return handler({
    '/api/ok': { body: '{"a":1}' },
    '/api/err': { status: 500, body: '{"error":"x"}' },
    '/api/out': { status: 401, body: '{"error":"login"}' },
    '/api/cookie': { body: '{}', headers: { 'Set-Cookie': 'sid=y' } },
    '/api/zip': { body: 'xx', headers: { 'Content-Encoding': 'br' } },
    '/api/html': { body: '<p>', type: 'text/html' },
  })(req, res); };
  assert.strictEqual(await askInside(handle, REQ, '/api/ok'), '{"a":1}');
  assert.strictEqual(seen.headers.cookie, 'sid=x', 'the same login');
  assert.strictEqual(seen.headers['accept-encoding'], undefined, 'asked for plain text');
  assert.strictEqual(seen.headers['if-none-match'], undefined, 'never "not changed"');
  assert.strictEqual(seen.user, undefined, 'the login is found again from the cookie');
  assert.strictEqual(REQ.url, '/today', "the page's own request is untouched");
  for (const u of ['/api/err', '/api/out', '/api/cookie', '/api/zip', '/api/html', '/api/none']) assert.strictEqual(await askInside(handle, REQ, u), null, u);
});

test('a page with no answer to give is sent as it is', async () => {
  assert.strictEqual(await pageWithAnswers(handler({}), REQ, PAGE, '', '/today.html'), null);
  assert.strictEqual(await pageWithAnswers(handler({}), REQ, '<p>no session.js</p>', '', '/x.html'), null);
  const some = await pageWithAnswers(handler({ '/api/me': { body: '{"username":"u"}' }, '/api/today': { body: '{"rows":[]}' } }), REQ, PAGE, '', '/today.html');
  assert.deepStrictEqual(blocks(some).map(([u]) => u), ['/api/me', '/api/today']);
});

test("every page's answers are questions session.js asks or keeps for it", () => {
  const session = fs.readFileSync(path.join(__dirname, '..', 'shared', 'session.js'), 'utf8');
  const asked = new Set([...session.matchAll(/ask\('([^']+)'/g)].map((m) => m[1].replace(/\?.*$/, '')));
  ['/api/dashboard', '/api/insights', '/api/applicants', '/api/trends', '/api/cards/', '/api/facts/', '/api/facts'].forEach((u) => asked.add(u));
  const dir = path.join(__dirname, '..', 'student-details');
  let pages = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    const page = (/<script src="session\.js" data-early="([a-z-]+)"/.exec(html) || [])[1];
    if (!page) continue;
    pages += 1;
    for (const u of questionsFor(page, 'id=row-1&u=Bangor%20University', '/' + f)) {
      const base = u.replace(/\?.*$/, '').replace(/^(\/api\/(cards|facts)\/).*$/, '$1');
      // A page's own questions (data-early="page") are kept for it by session.js, whichever they are; the others it asks itself.
      if (page !== 'page' || ['/api/me', '/api/demo', '/api/tasks/unread'].includes(u)) assert.ok(asked.has(base), `${f}: ${u} is asked by session.js`);
    }
  }
  assert.ok(pages >= 15, `${pages} pages`);
  assert.ok(!questionsFor('sheet', '', '/index.html').includes('/api/data'), "All Students' data is not written in");
  assert.ok(!questionsFor('sheet', '', '/index.html').includes('/api/event-tags'), 'nor its Source list');
  assert.ok(!questionsFor('universities', 'backup=x', '/universities.html').includes('/api/facts'), 'an earlier backup asks its own');
  // Version 1.6: the list of the intake in the address only; none asked before the intake is chosen.
  const code = require('../student-details/intake-window').suggested();
  assert.deepStrictEqual(questionsFor('universities', 'intake=' + code, '/universities.html').filter((u) => u.startsWith('/api/facts')), ['/api/facts?intake=' + code]);
  assert.deepStrictEqual(questionsFor('universities', '', '/universities.html').filter((u) => u.startsWith('/api/facts')), []);
  assert.deepStrictEqual(questionsFor('universities', 'intake=1999-01', '/universities.html').filter((u) => u.startsWith('/api/facts')), [], 'an intake the system does not read is asked about first');
});

test('the server sends a page with answers in it never to be kept (no-store), and only for a GET', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'student-details', 'server.js'), 'utf8');
  assert.match(server, /if \(html && req\.method === 'GET'\)/);
  assert.match(server, /'Content-Type': 'text\/html; charset=utf-8', 'Cache-Control': 'no-store'/);
});
