// Version 1.6, D4 (the owner, 4 Dec 2026, answer 31): a live reading that stops working is reported to Admin, once, on the bell and by
// one email a day at most, and once more when it works again. Every reading is mocked here: nothing goes to the internet and no email
// is sent (the mailer is a function that only counts). All names are made up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../student-details/readings-health');
const { createNavitasToolkit } = require('../student-details/navitas-toolkit');
const { createFacts, clean } = require('../student-details/facts');
const { tempDir } = require('./helpers/temp-dir');

const tmp = () => tempDir('niec-readings-');
// A clock the test moves by hand, and a mailer that keeps what it was asked to send.
function setup({ mailOn = true, start = '2026-12-03T06:00:00Z' } = {}) {
  const dir = tmp();
  let t = Date.parse(start);
  const mails = [];
  const lines = [];
  const h = R.createReadingsHealth({
    dir, now: () => new Date(t),
    mail: async (m) => { if (!mailOn) return 'not-configured'; mails.push(m); return 'sent'; },
    record: (changes) => lines.push(changes),
    siteUrl: () => 'https://portal.example.org/',
  });
  return { dir, h, mails, lines, later: (hours) => { t += hours * 3600e3; }, reopen: () => R.createReadingsHealth({ dir, now: () => new Date(t) }) };
}

test('each reading\'s result is put in plain words: a refused login names its B2B card, an empty or far smaller answer is a problem', () => {
  assert.deepStrictEqual(R.fromPartnerRefresh({ ok: true, sessionFailed: [], noLogin: [] }), { ok: true });
  const login = R.fromPartnerRefresh({ sessionFailed: [{ partner: 'Adventus', message: 'Adventus refused the login (401)', login: true }] });
  assert.strictEqual(login.kind, 'login');
  assert.match(login.todo, /Adventus card/);
  const none = R.fromPartnerRefresh({ sessionFailed: [], noLogin: ['Real Dreams'] });
  assert.strictEqual(none.kind, 'login');
  assert.match(none.text, /No login is saved on the Real Dreams B2B card/);
  const down = R.fromPartnerRefresh({ sessionFailed: [{ partner: 'Real Dreams', message: 'fetch failed' }] });
  assert.strictEqual(down.kind, 'error');
  assert.match(down.text, /could not be reached/);
  assert.strictEqual(R.fromPartnerRefresh(null).ok, false);

  assert.deepStrictEqual(R.fromNavitas({ colleges: 9 }, 9), { ok: true });
  assert.strictEqual(R.fromNavitas({ error: 'The toolkit sheet answered 403: it must be shared' }).kind, 'error');
  assert.match(R.fromNavitas({ error: 'The toolkit sheet answered 403: it must be shared' }).todo, /Anyone with the link/);
  assert.strictEqual(R.fromNavitas({ error: 'The sheet has no UK college tabs' }).kind, 'empty');
  assert.strictEqual(R.fromNavitas({ colleges: 2 }, 10).kind, 'shrunk', 'far fewer colleges than before');
  assert.deepStrictEqual(R.fromNavitas({ colleges: 2 }, 0), { ok: true }, 'a first reading is never "shrunk"');

  assert.deepStrictEqual(R.fromSitemaps({ linked: 3, visited: 4, reached: 2 }), { ok: true });
  assert.strictEqual(R.fromSitemaps({ visited: 4, reached: 0, lastError: 'ENOTFOUND' }).kind, 'empty');
  assert.deepStrictEqual(R.fromSitemaps({ visited: 0, reached: 0 }), { ok: true }, 'nothing due is not a problem');
  assert.deepStrictEqual(R.fromWatch({ checked: 5, unreachable: 1 }), { ok: true });
  assert.strictEqual(R.fromWatch({ checked: 5, unreachable: 5 }).kind, 'empty');
  assert.deepStrictEqual(R.fromWatch({ checked: 2, unreachable: 2 }), { ok: true }, 'two pages are too few to call it');
});

test('a NEW problem tells Admin once (bell, Activity, one email); the same problem again tells nothing; at most one email a day', async () => {
  const { h, mails, lines, later } = setup();
  const bad = R.fromNavitas({ error: 'The toolkit sheet answered 404.' });
  assert.strictEqual(await h.ran('navitas', bad), 'sent');
  assert.strictEqual(mails.length, 1);
  assert.match(mails[0].subject, /Navitas toolkit reading stopped working/);
  assert.match(mails[0].text, /What to do: /);
  assert.match(mails[0].text, /https:\/\/portal\.example\.org\/universities\?readings=1/, 'the email links to the details');
  assert.strictEqual(h.notices('owner').length, 1);
  assert.strictEqual(lines.length, 1);
  assert.ok(lines[0].includes('Emailed to the office mailbox'));
  assert.strictEqual(h.list().find((r) => r.id === 'navitas').state, 'failing');

  // the same kind of problem at the next try: nothing new
  later(3);
  assert.strictEqual(await h.ran('navitas', bad), null);
  assert.strictEqual(mails.length, 1);
  assert.strictEqual(h.notices('owner').length, 1);

  // another kind the same day: a notification, but no second email that day
  later(1);
  await h.ran('navitas', R.fromNavitas({ colleges: 1 }, 10));
  assert.strictEqual(h.notices('owner').length, 2);
  assert.strictEqual(mails.length, 1, 'one email a day for a reading');
  const since = h.list().find((r) => r.id === 'navitas').problem.since;

  // another reading has its own email
  await h.ran('watch', R.fromWatch({ checked: 4, unreachable: 4 }));
  assert.strictEqual(mails.length, 2);

  // the next day, a new kind again: a new email
  later(24);
  await h.ran('navitas', R.fromNavitas({ error: 'The sheet has no UK college tabs' }));
  assert.strictEqual(mails.length, 3);
  assert.strictEqual(h.list().find((r) => r.id === 'navitas').problem.since, since, 'since stays the start of the trouble');
});

test('working again: one "working again" notification and a line in Activity, no email; then quiet', async () => {
  const { h, mails, lines, later } = setup();
  await h.ran('partners', R.fromPartnerRefresh({ sessionFailed: [{ partner: 'Adventus', message: 'Adventus refused the login', login: true }] }));
  later(2);
  assert.strictEqual(await h.ran('partners', { ok: true }), 'not-sent');
  const [working] = h.notices('owner');
  assert.strictEqual(working.kind, 'working');
  assert.match(working.title, /is working again/);
  assert.strictEqual(mails.length, 1, 'no email for good news');
  assert.deepStrictEqual(lines[lines.length - 1], ['Thursday partner refresh: working again']);
  const st = h.list().find((r) => r.id === 'partners');
  assert.deepStrictEqual([st.state, st.problem, st.lastError], ['ok', null, '']);
  later(2);
  assert.strictEqual(await h.ran('partners', { ok: true }), null, 'a good run after a good run says nothing');
  assert.strictEqual(h.notices('owner').length, 2);
});

test('with no office mailbox only the notification comes; a reading that has not run well for too long is overdue, once', async () => {
  const { h, mails, later, reopen } = setup({ mailOn: false });
  assert.strictEqual(await h.check(), 0, 'nothing is overdue at the start');
  h.seed('watch', { lastRun: '2026-12-02T06:00:00Z', lastGood: '2026-12-02T06:00:00Z' });
  later(23);
  assert.strictEqual(await h.check(), 0, 'a day after it was due is still allowed');
  later(2);
  assert.strictEqual(await h.check(), 1, 'the daily course page check, more than two days without a good run');
  assert.strictEqual(mails.length, 0);
  const n = h.notices('owner')[0];
  assert.match(n.title, /Course page check stopped working/);
  assert.match(n.text, /No good run since/);
  assert.strictEqual(await h.check(), 0, 'told once');
  later(24 * 5);
  assert.strictEqual(await h.check(), 2, 'the Navitas reading and the course page links (every 4 days), never run, are overdue after 5');
  later(48);
  assert.strictEqual(await h.check(), 1, 'the Thursday refresh (every 7 days) after 8');
  // kept in the file: a restart knows
  assert.strictEqual(reopen().list().filter((r) => r.state === 'failing').length, 4);
});

test('the bell: notifications are new for each Admin until seen; /healthz gets names and states, never the error text', async () => {
  const { h, dir } = setup();
  await h.ran('sitemaps', R.fromSitemaps({ error: 'secret-ish detail of the server' }));
  assert.strictEqual(h.unseen('owner'), 1);
  assert.strictEqual(h.unseen('second'), 1);
  const id = h.notices('owner')[0].id;
  assert.strictEqual(h.markSeen('owner', [id]), 1);
  assert.strictEqual(h.unseen('owner'), 0);
  assert.strictEqual(h.unseen('second'), 1, 'seen for one Admin only');
  assert.strictEqual(h.markSeen('owner', [id]), 0);
  assert.ok(!('seenBy' in h.notices('owner')[0]), 'who has seen it stays on the server');
  const sum = h.summary();
  assert.deepStrictEqual(sum.map((s) => s.name), R.READINGS.map((r) => r.name));
  assert.strictEqual(sum.find((s) => s.name === 'Course page links').state, 'failing');
  assert.ok(!JSON.stringify(sum).includes('secret-ish'), 'no error text without a login');
  assert.ok(fs.existsSync(path.join(dir, 'readings-health.json')));
  // a switched-off reading shows as off
  const off = R.createReadingsHealth({ dir: tmp(), enabled: { navitas: false } });
  assert.strictEqual(off.list().find((r) => r.id === 'navitas').state, 'off');
  assert.strictEqual(await off.check(new Date(Date.now() + 30 * 864e5)), 3, 'a switched-off reading is never overdue');
});

test('the Navitas toolkit writes a failed reading into Activity and tells readings-health its result', async () => {
  const dir = tmp();
  const facts = createFacts(dir);
  const lines = [];
  const results = [];
  const kit = createNavitasToolkit({
    dir, facts, clean, fetchImpl: async () => ({ ok: false, status: 404, text: async () => '' }),
    record: (changes) => lines.push(changes), onRun: (r) => results.push(r),
  });
  await kit.run('test');
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0][0], /^Could not read the Navitas toolkit: The toolkit sheet answered 404/);
  assert.strictEqual(results.length, 1);
  assert.match(results[0].error, /404/);
  assert.strictEqual(R.fromNavitas(results[0], results[0].before).kind, 'error');
});
