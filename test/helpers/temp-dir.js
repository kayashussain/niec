// A private temporary folder for one test, removed again when the test (if given) or the test file ends.
// Without this every run left its data folders in the system temp folder, thousands of them after a few days of work.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const made = new Set();
const remove = (dir) => {
  // maxRetries: a server that was just stopped can still hold a file open for a moment (Windows refuses to delete it).
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { /* best effort: never fail a test over cleanup */ }
  made.delete(dir);
};
// 'exit' handlers must be synchronous, which rmSync is. Each test file runs in its own process, so this runs per file.
process.on('exit', () => { for (const dir of [...made]) remove(dir); });

function tempDir(prefix = 'sr360-test-', t = null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  made.add(dir);
  if (t && typeof t.after === 'function') t.after(() => remove(dir));
  return dir;
}

module.exports = { tempDir };
