// Live check of 8 Dec 2026: the hourly reading record (shared/read-guard.js) was written without the person's name, so Activity
// showed a "?" row with no name and a "null" choice under Person. New entries carry the name; old ones borrow it from the same id.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { tempDir } = require('./helpers/temp-dir');
const { createActivityLog } = require('../shared/server-utils');
const { createReadGuard } = require('../shared/read-guard');

const req = { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36' }, socket: { remoteAddress: '203.0.113.5' } };

test('an entry saved without a name shows the name its account id has elsewhere, and never a null person', () => {
  const dir = tempDir('niec-actnames-');
  fs.writeFileSync(path.join(dir, 'activity.jsonl'), [
    { time: '2026-12-07T20:00:00.000Z', account: 'Rina Shrestha (Chitwan Branch)', accountId: 'u7', action: 'Logged in' },
    { time: '2026-12-07T22:01:04.244Z', accountId: 'u7', action: 'Read', app: 'Reading record', changes: ['Opened 1 list'] },
    { time: '2026-12-07T22:02:04.244Z', accountId: 'gone', action: 'Read', app: 'Reading record', changes: ['Opened 1 list'] },
  ].map((e) => JSON.stringify(e)).join('\n') + '\n');
  const log = createActivityLog(dir);
  const out = log.query({});
  assert.strictEqual(out.events.find((e) => e.time.startsWith('2026-12-07T22:01')).account, 'Rina Shrestha (Chitwan Branch)');
  assert.strictEqual(out.events.find((e) => e.accountId === 'gone').account, 'Unknown');
  assert.ok(out.people.every((p) => typeof p === 'string' && p), JSON.stringify(out.people));
  assert.ok(!out.people.includes('Unknown'));
});

test('a user without a label is written with the name, never with no account', () => {
  const log = createActivityLog(tempDir('niec-actnames-'));
  log.record(req, { id: 'u1', name: 'Asha' }, 'Read', { app: 'Reading record' });
  assert.strictEqual(log.latest()[0].account, 'Asha');
});

test('the reading record names the person', () => {
  const seen = [];
  const guard = createReadGuard({ dir: tempDir('niec-actnames-'), isOffice: () => false, record: (r, user) => seen.push(user) });
  const user = { id: 'u7', name: 'Rina Shrestha', username: 'rina', role: 'branch', label: 'Rina Shrestha (Chitwan Branch)' };
  guard.check({ method: 'GET', user, headers: {}, socket: {} }, '/api/data', new URLSearchParams());
  guard.flushAll();
  assert.strictEqual(seen.length, 1);
  assert.strictEqual(seen[0].label, 'Rina Shrestha (Chitwan Branch)');
});
