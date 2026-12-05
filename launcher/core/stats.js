// Play time tracking and screenshots.
const fs = require('fs');
const path = require('path');
const store = require('./store');

const file = () => path.join(store.paths.root, 'stats.json');
const read = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return { totalMs: 0, sessions: 0, lastPlayed: null, streakDays: [] }; } };

function get() {
  const s = read();
  return { totalMs: s.totalMs, sessions: s.sessions, lastPlayed: s.lastPlayed };
}

function record(ms) {
  if (ms < 5000) return get();
  const s = read();
  s.totalMs += ms;
  s.sessions += 1;
  s.lastPlayed = Date.now();
  fs.mkdirSync(store.paths.root, { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(s, null, 2));
  return get();
}

function screenshots(limit = 60) {
  const dir = path.join(store.paths.instance, 'screenshots');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => /\.png$/i.test(f))
    .map((f) => ({ name: f, time: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.time - a.time)
    .slice(0, limit);
}

function screenshotData(name) {
  if (!/^[\w\-. ]+\.png$/i.test(name)) throw new Error('Bad file name');
  const p = path.join(store.paths.instance, 'screenshots', name);
  return 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
}

function deleteScreenshot(name) {
  if (!/^[\w\-. ]+\.png$/i.test(name)) throw new Error('Bad file name');
  const { shell } = require('electron');
  return shell.trashItem(path.join(store.paths.instance, 'screenshots', name));
}

module.exports = { get, record, screenshots, screenshotData, deleteScreenshot };
