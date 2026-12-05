// Auto-update from this repository's GitHub releases (electron-updater).
// Installed copies download new versions in the background and install them on restart.
// The portable exe can't replace itself, so it only reports that a new version exists.
// electron-updater checks every download against the SHA-512 in the release's latest.yml, over HTTPS,
// and never installs an older version.
const { app } = require('electron');

/** @type {any} */
const REPO = { provider: 'github', owner: 'EngineGames-Development', repo: 'EmberClient' };
const RELEASES = 'https://github.com/EngineGames-Development/EmberClient/releases/latest';

let state = { status: 'idle', version: app.getVersion(), latest: null, percent: 0, error: null, portable: !!process.env.PORTABLE_EXECUTABLE_DIR };
let updater = null;
/** @type {(s: object) => void} */
let notify = () => {};

const set = (patch) => { state = { ...state, ...patch }; notify(state); };

function init(onChange) {
  notify = onChange;
  if (!app.isPackaged) { set({ status: 'dev' }); return; }
  const { autoUpdater } = require('electron-updater');
  updater = autoUpdater;
  updater.setFeedURL(REPO);
  updater.autoDownload = !state.portable;
  updater.autoInstallOnAppQuit = true;
  updater.allowDowngrade = false;
  updater.allowPrerelease = false;
  updater.on('checking-for-update', () => set({ status: 'checking', error: null }));
  updater.on('update-not-available', () => set({ status: 'current' }));
  updater.on('update-available', (i) => set({ status: state.portable ? 'available' : 'downloading', latest: i.version, percent: 0 }));
  updater.on('download-progress', (p) => set({ status: 'downloading', percent: Math.round(p.percent) }));
  updater.on('update-downloaded', (i) => set({ status: 'ready', latest: i.version, percent: 100 }));
  updater.on('error', (e) => set({ status: 'error', error: String(e?.message || e).split('\n')[0].slice(0, 200) }));
  setTimeout(check, 4000);
  setInterval(check, 6 * 60 * 60 * 1000).unref();
}

async function check() {
  if (!updater || ['checking', 'downloading', 'ready'].includes(state.status)) return state;
  try { await updater.checkForUpdates(); } catch {} // reported through the 'error' event
  return state;
}

/** Restarts into the downloaded update. Refused while the game runs. */
function install(gameRunning) {
  if (state.status !== 'ready' || !updater) throw new Error('No update is ready yet.');
  if (gameRunning) throw new Error('Close Minecraft first.');
  setImmediate(() => updater.quitAndInstall(false, true));
}

module.exports = { init, check, install, status: () => state, RELEASES };
