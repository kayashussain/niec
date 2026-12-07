// One server per data folder. The workbook lives in memory and every save writes the whole file, so a second copy of the server on
// the same folder would silently overwrite the first one's saves. The first copy writes server.lock (its process number and a
// heartbeat); a second copy that finds a live one refuses to start and says why. A lock left by a copy that stopped or crashed
// (its process is gone, or the heartbeat is older than a minute) is taken over at once, so a restart never waits on it.

const fs = require('fs');
const path = require('path');
const { writeFileAtomic } = require('../shared/server-utils');

const BEAT_MS = 15 * 1000;
const STALE_MS = 60 * 1000;

const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

function acquire(dir, { pid = process.pid, now = () => Date.now(), isAlive = alive, exit = (code) => process.exit(code) } = {}) {
  const file = path.join(dir, 'server.lock');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // A copy that is stopping says so in the lock (7 Dec 2026), so another copy waiting at its door does not take it for one still starting.
  let stopping = false;
  const mine = () => JSON.stringify(stopping ? { pid, at: now(), stopping: true } : { pid, at: now() });
  // The heartbeat. After a long stall (a host that froze this process for over a minute) another copy may have found the lock stale
  // and taken it. Writing our number back then would leave two copies both saving over each other, so this copy stops instead,
  // without writing: the other one holds the students now.
  const beat = () => {
    let holder = null;
    try { holder = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { holder = null; } // gone or unreadable: ours to write again
    if (holder && Number.isInteger(holder.pid) && holder.pid !== pid && isAlive(holder.pid)) {
      console.error(`[lock] Another copy (process ${holder.pid}) took over this data folder while this one was stalled, so this one stops.`);
      exit(1);
      return;
    }
    try { writeFileAtomic(file, mine()); } catch (e) { /* next beat */ } // whole file at once: another copy never reads it half-written and takes it as left over
  };
  for (let tries = 0; tries < 3; tries += 1) {
    try {
      fs.writeFileSync(file, mine(), { flag: 'wx', mode: 0o600 }); // only one process can create it
      const stop = () => { stopping = true; try { writeFileAtomic(file, mine()); } catch (e) { /* the next copy waits a little longer */ } };
      return { file, beat, stop, release: () => { try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); if (d.pid === pid) fs.unlinkSync(file); } catch (e) { /* gone */ } } };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    let other = null;
    try { other = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { other = null; } // unreadable: treated as left over
    const live = other && Number.isInteger(other.pid) && other.pid !== pid && isAlive(other.pid) && now() - Number(other.at) < STALE_MS;
    if (live) return { running: other.pid, error: `Another copy of Student Recruit 360 (process ${other.pid}) is already running on this data folder (${dir}). A second copy would overwrite its saves, so this one is not started. Stop the other copy first.` };
    try { fs.unlinkSync(file); } catch (e) { /* taken by someone else; try again */ }
  }
  return { error: `Could not take the lock ${file}.` };
}

module.exports = { acquire, BEAT_MS, STALE_MS };
