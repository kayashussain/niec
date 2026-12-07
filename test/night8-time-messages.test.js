// Night review 8 (7 Dec 2026): every message the portal sends or shows about time. NIEC is in Nepal (UTC+5:45) and the server's clock
// is UTC, so a day is Nepal's day, a time names its zone, a link in an email opens the portal under its folder (/niec), and the plain
// text of an email says what its HTML says. Nothing here sends a real email: the mailer only keeps what it was given.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { siteWithBase } = require('../student-details/base-path');
const { createMockBookings, calendarInvite } = require('../student-details/mock-bookings');
const { createMockTeamApi } = require('../student-details/mock-team-api');
const R = require('../student-details/readings-health');
const { tempDir } = require('./helpers/temp-dir');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('a link in an email names the folder the portal runs under, and an address with a folder is kept as it is', () => {
  assert.strictEqual(siteWithBase('https://studentrecruit360.com', '/niec'), 'https://studentrecruit360.com/niec');
  assert.strictEqual(siteWithBase('https://studentrecruit360.com/', 'niec'), 'https://studentrecruit360.com/niec');
  assert.strictEqual(siteWithBase('https://studentrecruit360.com/niec', '/niec'), 'https://studentrecruit360.com/niec');
  assert.strictEqual(siteWithBase('https://portal.example.org/other', '/niec'), 'https://portal.example.org/other', 'a set address with its own folder is used as written');
  assert.strictEqual(siteWithBase('http://localhost:8080', ''), 'http://localhost:8080', 'no folder: nothing changes');
  assert.strictEqual(siteWithBase('', '/niec'), '');
  // The setup email (accounts.js) and the Mock emails (server.js) both go through it.
  assert.match(read('shared/accounts.js'), /siteWithBase\(`\$\{isHttps\(req\)/);
  assert.match(read('student-details/server.js'), /return siteWithBase\(`\$\{https \? 'https' : 'http'\}:\/\/\$\{host\}`\)/);
});

// The Mock Team's emails, from the real booking page code, with a clock the test sets.
function mockSetup(start) {
  const dir = tempDir('niec-night8-mock-');
  let clock = new Date(start);
  const bookings = createMockBookings(dir, { now: () => clock });
  const sent = [];
  const api = createMockTeamApi({
    bookings, guidelines: {}, portal: { rowIndex: () => new Map(), visibleStudents: () => [] }, cards: { all: () => ({}), get: () => null, today: () => '' }, facts: {},
    accounts: { emailConfig: () => ({ host: 'mail.example.org', port: 465, from: 'office@example.org' }) }, activity: { record() {} },
    mailer: { sendMail: async (cfg, m) => { sent.push(m); } }, company: () => 'Example Consultancy', siteUrlOf: () => '', configuredSite: () => '', now: () => clock,
  });
  const week = {}; for (let d = 0; d < 7; d += 1) week[d] = [['06:00', '08:00']];
  // The address the Mock person saved Setup from has the portal's folder: it is kept (it used to be refused, so the link had no address).
  assert.ok(!bookings.saveSetup('p1', { slug: 'bikram', shown: 'Bikram, Mock Team', teams: 'https://teams.live.com/meet/93000?p=x', email: 'bikram@example.org', site: 'https://studentrecruit360.com/niec' }, 'Bikram').error);
  assert.ok(!bookings.saveSlots('p1', { minutes: 30, weekly: week, ahead: 30, notice: 60 }).error);
  async function call(method, url, body) {
    const req = new PassThrough(); Object.assign(req, { method, url, headers: { 'content-type': 'application/json', host: 'x' }, socket: { remoteAddress: '10.0.0.1' } });
    let out = '';
    const res = { statusCode: 200, setHeader() {}, writeHead(s) { this.statusCode = s; }, write(b) { out += b; }, end(b) { out += b || ''; } };
    const p = api.handlePublic(req, res, url, () => {});
    req.end(body ? JSON.stringify(body) : undefined);
    await p;
    await new Promise((r) => setTimeout(r, 30));
    return JSON.parse(out);
  }
  return { api, bookings, sent, call, set: (iso) => { clock = new Date(iso); } };
}

test('the Mock emails: the change link opens the portal under /niec, Nepal time is named, the owner\'s plain text matches its HTML', async () => {
  // 00:05 on Tuesday 8 Dec in Nepal is still Monday 7 Dec in UTC.
  const m = mockSetup('2026-12-07T18:20:00Z');
  const slots = await m.call('GET', '/api/book/bikram');
  assert.strictEqual(slots.days[0].day, '2026-12-08', 'the first free day is Nepal\'s today, not UTC\'s');
  const r = await m.call('POST', '/api/book/bikram', { day: '2026-12-08', time: '06:00', name: 'Sita Ram Thapa', email: 'sita@example.com' });
  assert.ok(r.ok);
  const student = m.sent.find((x) => x.to === 'sita@example.com');
  const owner = m.sent.find((x) => x.to === 'bikram@example.org');
  assert.match(student.text, /Change or cancel: https:\/\/studentrecruit360\.com\/niec\/booking\/[\w-]{20,}/);
  assert.match(student.html, /href="https:\/\/studentrecruit360\.com\/niec\/booking\//);
  assert.match(student.text, /When: Tuesday 8 December 2026, 6:00 AM \(30 minutes, Nepal time\)/);
  for (const x of [student, owner]) assert.doesNotMatch(x.subject + x.text + x.html, /undefined|null|\[object Object\]|NaN/);
  // What the HTML says at the end, the text says too.
  assert.match(owner.html, /The calendar invite is attached/);
  assert.match(owner.text, /The calendar invite is attached: open it to add the mock to your calendar\.$/);
  // The invite is in UTC (Z): 6:00 in Nepal is 00:15 UTC.
  const ics = owner.attachments[0].data.toString('utf8');
  assert.match(ics, /DTSTART:20261208T001500Z\r\nDTEND:20261208T004500Z/);
});

test('the reminder of the day before says "today" when it goes on the mock\'s own day in Nepal', async () => {
  const m = mockSetup('2026-12-06T00:00:00Z');
  const r = await m.call('POST', '/api/book/bikram', { day: '2026-12-08', time: '07:30', name: 'Sita Ram Thapa', email: 'sita@example.com' });
  assert.ok(r.ok);
  m.sent.length = 0;
  // A day ahead in time: "Tomorrow".
  m.set('2026-12-07T02:00:00Z');
  await m.api.tick();
  assert.match(m.sent[0].subject, /^Tomorrow: your mock interview: Tuesday 8 December 2026, 7:30 AM$/);
  assert.match(m.sent[0].text, /your mock interview is tomorrow\./);
  // The same reminder sent late (the server was asleep), at 5:50 am on the mock's own day: "Today", never "Tomorrow".
  const m2 = mockSetup('2026-12-06T00:00:00Z');
  await m2.call('POST', '/api/book/bikram', { day: '2026-12-08', time: '07:30', name: 'Sita Ram Thapa', email: 'sita@example.com' });
  m2.sent.length = 0;
  m2.set('2026-12-08T00:05:00Z');
  await m2.api.tick();
  assert.match(m2.sent[0].subject, /^Today: your mock interview: Tuesday 8 December 2026, 7:30 AM$/);
  assert.match(m2.sent[0].text, /your mock interview is today\./);
});

test('a calendar invite folds its lines at 75 octets and never inside a letter', () => {
  const ics = calendarInvite({
    booking: { id: 'b1', status: 'booked' }, start: new Date('2026-12-08T00:15:00Z'), end: new Date('2026-12-08T00:45:00Z'),
    title: 'Mock interview 1: सीता राम थापा Śrīmatī Sita Ram Thapa, a long name for the line', description: 'Student: सीता राम थापा\nUniversity: Coventry University',
    location: 'https://teams.live.com/meet/1', organizer: 'bikram@example.org',
  });
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75, `too long: ${line}`);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.match(unfolded, /SUMMARY:Mock interview 1: सीता राम थापा Śrīmatī Sita Ram Thapa\\, a long name for the line\r\n/);
  assert.doesNotMatch(ics, /�/);
});

test('a reading that stopped: the email names Nepal time, and an unknown moment is left out, never "Invalid Date"', async () => {
  const dir = tempDir('niec-night8-read-');
  const mails = [];
  let t = Date.parse('2026-12-07T18:20:00Z');
  const h = R.createReadingsHealth({ dir, now: () => new Date(t), mail: async (x) => { mails.push(x); return 'sent'; }, record: () => {}, siteUrl: () => 'https://studentrecruit360.com/niec' });
  await h.ran('navitas', { ok: false, kind: 'error', text: 'The toolkit sheet answered 404.', todo: 'Check it.', since: '2026-12-07T18:20:00Z' });
  assert.strictEqual(mails.length, 1);
  assert.match(mails[0].text, /Since: 8 Dec 2026, 12:05 am Nepal time/);
  assert.doesNotMatch(mails[0].text, /Invalid Date|undefined/);
  t += 3600e3;
  await h.ran('navitas', { ok: true });
  const back = h.notices ? h.notices() : null;
  if (back) assert.ok(JSON.stringify(back).includes('Nepal time'));
});

test('the days the server keeps are Nepal\'s days, not UTC\'s (the Universities lists, the notebook, the disk warning)', () => {
  const server = read('student-details/server.js');
  assert.doesNotMatch(server, /const pageDataOf = \(u, season = null\) => \{\n {2}const day = new Date\(\)\.toISOString\(\)/);
  assert.doesNotMatch(read('student-details/facts.js'), /now\(\)\.toISOString\(\)\.slice\(0, 10\)/);
  assert.doesNotMatch(read('shared/mcp-core.js'), /new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/);
  // The pages' own stand-in for today (before the server's day arrives) is Nepal's day too.
  assert.doesNotMatch(read('student-details/student-page.js'), /new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/);
  assert.doesNotMatch(read('student-details/portal-ui.js'), /new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/);
});

test('a notification is "Yesterday" only on the day before today in Nepal, and a date is never in the browser\'s own format', () => {
  const today = read('student-details/today-page.js');
  assert.doesNotMatch(today, /if \(m < 48 \* 60\) return 'Yesterday';/);
  assert.match(today, /isoDay\(iso\) === before\) return 'Yesterday'/);
  assert.doesNotMatch(read('student-details/direct-page.js'), /toLocaleDateString\(\)/);
});
