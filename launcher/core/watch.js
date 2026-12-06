// Follows a game started by the official launcher: Ember can't see its process output, so it waits for the
// profile's logs/latest.log to be rewritten, streams new lines to the console page and notices when Java exits.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const javaRunning = () => new Promise((resolve) => {
  execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true }, (err, out) => {
    resolve(!err && /^"(javaw?|java)\.exe"/im.test(out));
  });
});

/**
 * Watches `instanceDir` for a game start. Calls onStart() once, onLog(line) for each new log line,
 * and onExit() when the game closed or never started within `waitMs`. Returns stop().
 */
function watchGame(instanceDir, { onStart, onLog, onExit }, waitMs = 15 * 60 * 1000) {
  const file = path.join(instanceDir, 'logs', 'latest.log');
  const since = Date.now() - 2000;
  let started = false, offset = 0, rest = '', stopped = false, checking = false, idle = 0;
  const finish = () => { if (stopped) return; stop(); onExit(started); };

  const tick = async () => {
    if (stopped || checking) return;
    checking = true;
    try {
      let st = null;
      try { st = fs.statSync(file); } catch { /* not there yet */ }
      if (!started) {
        if (st && st.mtimeMs >= since) { started = true; offset = 0; onStart(); }
        else if (Date.now() - since > waitMs) return finish();
      }
      if (started && st) {
        if (st.size < offset) offset = 0; // a new game run started a fresh log
        if (st.size > offset) {
          const fd = fs.openSync(file, 'r');
          try {
            const len = Math.min(st.size - offset, 4 * 1024 * 1024);
            const buf = Buffer.alloc(len);
            fs.readSync(fd, buf, 0, len, offset);
            offset += len;
            const lines = (rest + buf.toString('utf8')).split(/\r?\n/);
            rest = lines.pop() ?? '';
            for (const l of lines) onLog(l);
          } finally { fs.closeSync(fd); }
          idle = 0;
        } else if (++idle % 3 === 0 && !(await javaRunning())) {
          return finish();
        }
      }
    } finally { checking = false; }
  };
  const timer = setInterval(() => { tick().catch(() => {}); }, 1500);
  function stop() { stopped = true; clearInterval(timer); }
  return stop;
}

module.exports = { watchGame };
