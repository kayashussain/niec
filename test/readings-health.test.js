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
  // The server awake: the overdue check every half hour, as server.js does.
  const awake = async (hours) => { let n = 0; for (let i = 0; i < hours * 2; i += 1) { later(0.5); n += await h.check(); } return n; };
  assert.strictEqual(await h.check(), 0, 'nothing is overdue at the start');
  h.seed('watch', { lastRun: '2026-12-02T06:00:00Z', lastGood: '2026-12-02T06:00:00Z' });
  assert.strictEqual(await awake(23), 0, 'a day after it was due is still allowed');
  assert.strictEqual(await awake(1.5), 1, 'the daily course page check, more than two days without a good run');
  assert.strictEqual(mails.length, 0);
  const n = h.notices('owner')[0];
  assert.match(n.title, /Course page check stopped working/);
  assert.match(n.text, /No good run since/);
  assert.strictEqual(await h.check(), 0, 'told once');
  later(24 * 5); // the server asleep (no check for 5 days): when it wakes, each reading first has its chance
  assert.strictEqual(await h.check(), 0, 'nothing is overdue at the moment the server wakes');
  assert.strictEqual(await awake(1), 2, 'the Navitas reading and the course page links (every 4 days), never run, are overdue after 5');
  later(48);
  assert.strictEqual(await awake(1.5), 1, 'the Thursday refresh (every 7 days) after 8, once it has had its chance since waking');
  // kept in the file: a restart knows
  assert.strictEqual(reopen().list().filter((r) => r.state === 'failing').length, 4);
});

// Fix round 1 of the review: the overdue check must not take the time the host had the server stopped or paused for a reading's fault.
test('a server that has just started or woken up gives each reading its chance before calling it overdue (no false alarm, no email)', async () => {
  const dir = tmp();
  const mails = [];
  let t = Date.parse('2026-12-10T06:00:00Z');
  const make = () => R.createReadingsHealth({ dir, now: () => new Date(t), mail: async (m) => { mails.push(m); return 'sent'; } });
  // The record says the course page check last ran well 3 days ago; the server was stopped since and starts now.
  const first = make();
  first.seed('watch', { lastRun: '2026-12-07T06:00:00Z', lastGood: '2026-12-07T06:00:00Z' });
  ['partners', 'navitas', 'sitemaps'].forEach((id) => first.seed(id, { lastRun: '2026-12-09T06:00:00Z', lastGood: '2026-12-09T06:00:00Z' }));
  const h = make();
  t += 60e3; // the first request a minute after the start (dueJobs)
  assert.strictEqual(await h.check(), 0, 'not at the first request');
  t += 60e3;
  assert.strictEqual(await h.check(), 0, 'not two minutes after the start (the first timed check)');
  t += 8 * 60e3; // ten minutes after the start the course page check runs, and works
  assert.strictEqual(await h.ran('watch', R.fromWatch({ checked: 6, unreachable: 0 })), null);
  for (let i = 0; i < 6; i += 1) { t += 30 * 60e3; assert.strictEqual(await h.check(), 0); }
  assert.deepStrictEqual([mails.length, h.notices('owner').length], [0, 0], 'no false alarm and no email');

  // The same after a pause with the server still running (no check for a long while): from the first check after it, a fresh chance.
  t += 3 * 864e5;
  assert.strictEqual(await h.check(), 0, 'woken from a pause of 3 days: not yet');
  t += 30 * 60e3;
  assert.strictEqual(await h.check(), 0, 'half an hour later: still its chance (first try at 10 minutes, plus the margin)');
  t += 30 * 60e3;
  assert.strictEqual(await h.check(), 1, 'an hour after waking with still no good run: the course page check is overdue');
  assert.strictEqual(mails.length, 1);
});

// Fix round 1 of the review: a problem of the same kind about another partner is a NEW problem (it used to be merged into the old one).
test('a new problem of the same kind is told: a missing Real Dreams login does not hide a refused Adventus login or a shrunk answer', async () => {
  const { h, mails, lines, later } = setup();
  const noLogin = { ok: true, read: 3, sessionFailed: [], noLogin: ['Real Dreams'], shrunk: [] };
  assert.strictEqual(await h.ran('partners', R.fromPartnerRefresh(noLogin)), 'sent');
  assert.strictEqual(h.notices('owner').length, 1);
  later(3);
  assert.strictEqual(await h.ran('partners', R.fromPartnerRefresh(noLogin)), null, 'the same problem again: quiet');
  later(24);
  const both = { ...noLogin, sessionFailed: [{ partner: 'Adventus', message: 'Adventus did not accept the login saved on the Adventus card.', login: true }] };
  assert.strictEqual(await h.ran('partners', R.fromPartnerRefresh(both)), 'sent', 'a refused Adventus login is new: told, and emailed (a new day)');
  const [n] = h.notices('owner');
  assert.match(n.title, /Thursday partner refresh: a new problem/);
  assert.match(n.text, /Adventus login on the Adventus B2B card was refused/);
  assert.doesNotMatch(n.text, /Real Dreams/, 'the notification says only what is new');
  assert.match(mails[1].text, /Adventus/);
  assert.match(lines[lines.length - 1][0], /Adventus/);
  const st = h.list().find((r) => r.id === 'partners');
  assert.strictEqual(st.problem.items.length, 2, 'the details hold both problems');
  assert.match(st.problem.text, /Real Dreams/);
  assert.match(st.problem.text, /Adventus/);
  const adv = st.problem.items.find((x) => x.key === 'login:Adventus');
  assert.notStrictEqual(adv.since, st.problem.items.find((x) => x.key === 'nologin:Real Dreams').since, 'each problem keeps its own since');
  // A university with far fewer courses, still with the login missing: new too (the same day: a notification, no second email).
  later(1);
  const shrunk = { ...both, shrunk: ['Example University: 12 courses before, 3 now'] };
  assert.strictEqual(await h.ran('partners', R.fromPartnerRefresh(shrunk)), 'not-sent');
  assert.match(h.notices('owner')[0].text, /fewer courses for Example University \(12 courses before, 3 now\)/);
  assert.strictEqual(mails.length, 2, 'one email a day for a reading');
  // Each partner's problem in plain words: a changed sign-in page is not a refused password.
  const changed = R.fromPartnerRefresh({ sessionFailed: [{ partner: 'Adventus', message: 'Adventus sign-in page has changed.', changed: true }] });
  assert.strictEqual(changed.kind, 'changed');
  assert.doesNotMatch(changed.text + changed.todo, /refused|Check the username and password/);
  assert.match(changed.todo, /not the cause/);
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

test('the same problem in other words is not new: another website named, another network fault, another status number', async () => {
  const { h, mails, later } = setup();
  assert.strictEqual(await h.ran('sitemaps', R.fromSitemaps({ visited: 5, reached: 0, lastError: 'getaddrinfo ENOTFOUND www.one.example' })), 'sent');
  later(6);
  assert.strictEqual(await h.ran('sitemaps', R.fromSitemaps({ visited: 7, reached: 0, lastError: 'connect ECONNRESET www.two.example' })), null, 'no website answered again: the same problem');
  assert.strictEqual(await h.ran('watch', R.fromWatch({ error: 'fetch failed' })), 'sent');
  later(6);
  assert.strictEqual(await h.ran('watch', R.fromWatch({ error: 'The operation was aborted due to timeout' })), null, 'a network fault in other words');
  assert.strictEqual(await h.ran('navitas', R.fromNavitas({ error: 'The toolkit sheet answered 404.' })), 'sent');
  later(3);
  assert.strictEqual(await h.ran('navitas', R.fromNavitas({ error: 'The toolkit sheet answered 410.' })), null, 'only the number changed');
  assert.strictEqual(h.notices('owner').length, 3);
  assert.strictEqual(mails.length, 3);
});

// Fix round 2 of the review: an empty answer is one problem whatever last error its words quote (a network word one run, a status
// the next), so it is not told again, nor emailed again on another day.
test('an empty answer quoting a network fault one run and a status the next is still one problem', async () => {
  const { h, mails, later } = setup();
  assert.strictEqual(await h.ran('sitemaps', R.fromSitemaps({ visited: 30, reached: 0, lastError: 'read ECONNRESET' })), 'sent');
  later(4 * 24);
  assert.strictEqual(await h.ran('sitemaps', R.fromSitemaps({ visited: 30, reached: 0, lastError: 'answered 404' })), null, 'the same problem');
  later(4 * 24);
  assert.strictEqual(await h.ran('sitemaps', R.fromSitemaps({ visited: 30, reached: 0, lastError: 'answered 403' })), null);
  assert.deepStrictEqual(h.notices('owner').map((n) => n.title), ['Course page links stopped working']);
  assert.strictEqual(mails.length, 1);
  assert.deepStrictEqual(h.list().find((x) => x.id === 'sitemaps').problem.items.map((x) => x.key), ['empty']);
  assert.ok(!('NETWORK' in R), 'nothing exported that no one uses');
});
