// The cards are read per student in loops (Today, the Dashboard): the file is looked at on the disk at most once a second, a write of
// this process is seen at once (also by a second createCards of the same folder), and a change by another program within the second.
const test = require('node:test');
const { tempDir } = require('./helpers/temp-dir');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCards } = require('../student-details/cards');
const { createFileStore } = require('../student-details/store');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function countingStore(dir) {
  const store = createFileStore(dir);
  const counted = { ...store, looks: 0, version(name) { counted.looks += 1; return store.version(name); } };
  return counted;
}

test('reading thousands of cards looks at the file once, and every write is seen at once', async (t) => {
  const dir = tempDir('niec-cards-look-');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = countingStore(dir);
  const cards = createCards(dir, { store });
  cards.addNote('r1', { kind: 'call', text: 'First call' }, 'Asha');
  store.looks = 0;
  for (let i = 0; i < 3000; i += 1) { cards.get('r' + i); cards.has('r' + i); }
  assert.ok(store.looks <= 1, `the file was looked at ${store.looks} times`);

  // A second createCards of the same folder in this process (as the tests and scripts make) sees the first one's write at once.
  const other = createCards(dir);
  assert.strictEqual(other.get('r1').notes.length, 1);
  cards.addNote('r1', { kind: 'call', text: 'Second call' }, 'Asha');
  assert.strictEqual(other.get('r1').notes.length, 2, 'another createCards of the folder sees the write at once');
  other.addNote('r2', { kind: 'call', text: 'Bina' }, 'Asha');
  assert.ok(cards.has('r2'), 'and the other way round');

  // Another program changes the file: seen within the second, never later.
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir, 'cards.json'), 'utf8'));
  delete onDisk.cards.r2;
  fs.writeFileSync(path.join(dir, 'cards.json'), JSON.stringify(onDisk));
  await wait(1100);
  assert.ok(!cards.has('r2'), 'a change made outside this process is seen after at most a second');
});
