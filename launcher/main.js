const { app, BrowserWindow, ipcMain, shell, net, Menu, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const store = require('./core/store');
const auth = require('./core/auth');
const installer = require('./core/installer');
const { launch } = require('./core/launch');
const mods = require('./core/mods');
const servers = require('./core/servers');
const stats = require('./core/stats');
const official = require('./core/official');
const updater = require('./core/updater');
const profiles = require('./core/profiles');
const { watchGame } = require('./core/watch');
const { screen } = require('electron');

let win;
let game = null;
let loginCancelled = false;
let credentialsRequest = null;
let launching = false;
/** Game started through the official launcher: { stop, running, started }. */
let external = null;

// Release builds refuse Chromium's remote-debugging switches, which would expose the IPC bridge.
if (app.isPackaged && ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk'].some((s) => app.commandLine.hasSwitch(s))) {
  app.exit(1);
}

// One launcher at a time: a second start focuses the open window instead.
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });

const APP_PAGE = pathToFileURL(path.join(__dirname, 'renderer', 'index.html')).href;

/** Last window size/position, if it still fits on a connected screen. */
function savedBounds() {
  const b = store.getWindow();
  if (![b.x, b.y, b.width, b.height].every(Number.isFinite)) return {};
  const visible = screen.getAllDisplays().some(({ workArea: w }) =>
    b.x < w.x + w.width - 100 && b.x + b.width > w.x + 100 && b.y >= w.y - 10 && b.y < w.y + w.height - 100);
  return visible ? { x: b.x, y: b.y, width: Math.max(960, b.width), height: Math.max(600, b.height) } : {};
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180, height: 720, ...savedBounds(), minWidth: 960, minHeight: 600,
    frame: false, backgroundColor: '#0b0a0f', show: false, title: 'Ember Launcher',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true,
      devTools: !app.isPackaged, spellcheck: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => { if (store.getWindow().maximized) win.maximize(); win.show(); });
  win.on('close', () => { try { store.saveWindow({ ...win.getNormalBounds(), maximized: win.isMaximized() }); } catch {} });
  win.on('maximize', () => send('window', { maximized: true }));
  win.on('unmaximize', () => send('window', { maximized: false }));
}

// Lock down every web contents: no new windows, no navigation away, no webviews.
app.on('web-contents-created', (_e, contents) => {
  // No new windows. Links clicked in a mod description open in the system browser (http/https only).
  contents.setWindowOpenHandler(({ url }) => {
    try {
      const u = new URL(url);
      if ((u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password) shell.openExternal(u.href);
    } catch { /* not a URL */ }
    return { action: 'deny' };
  });
  contents.on('will-navigate', (e) => e.preventDefault());
  // The mod description iframe may only show its srcdoc; clicked links must not load other pages.
  contents.on('will-frame-navigate', (e) => { if (!e.isMainFrame && !/^about:(srcdoc|blank)$/.test(e.url)) e.preventDefault(); });
  contents.on('will-attach-webview', (e) => e.preventDefault());
});

const send = (ch, data) => win && !win.isDestroyed() && win.webContents.send(ch, data);

app.whenReady().then(() => {
  Menu.setApplicationMenu(null); // no hidden accelerators such as Ctrl+Shift+I or Ctrl+R
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  createWindow();
  updater.init((st) => send('update', st));
});
app.on('window-all-closed', () => app.quit());

/** IPC handler that only answers the launcher's own page and returns { ok, value | error }. */
const handle = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => {
  if (!win || e.sender !== win.webContents || e.senderFrame?.url !== APP_PAGE) {
    return { ok: false, error: 'Request refused.' };
  }
  try { return { ok: true, value: await fn(...a) }; } catch (err) { return { ok: false, error: err instanceof Error ? err.message : String(err) }; }
});

// Argument guards for IPC input.
const str = (v, max = 200) => { if (typeof v !== 'string' || v.length > max) throw new Error('Bad request.'); return v; };
const ADDRESS = /^[A-Za-z0-9.\-_]{1,253}(:\d{1,5})?$/;
const address = (v) => { if (typeof v !== 'string' || !ADDRESS.test(v)) throw new Error('That address looks wrong.'); return v; };

async function authenticatedCredentials() {
  const accounts = auth.list();
  if (!accounts.selected) {
    throw new Error('Sign in with a Microsoft account that owns Minecraft: Java Edition before playing or joining a server.');
  }
  if (!credentialsRequest || credentialsRequest.id !== accounts.selected) {
    credentialsRequest = { id: accounts.selected, promise: auth.credentialsFor(accounts.selected) };
  }
  const request = credentialsRequest;
  try { return await request.promise; } finally {
    if (credentialsRequest === request) credentialsRequest = null;
  }
}

handle('win:min', () => win.minimize());
handle('win:max', () => (win.isMaximized() ? win.unmaximize() : win.maximize()));
handle('win:close', () => win.close());

handle('settings:get', () => store.getSettings());
handle('settings:set', (patch) => store.setSettings(patch));

handle('accounts:list', () => auth.list());
handle('accounts:remove', (id) => auth.remove(str(id)));
handle('accounts:select', (id) => auth.select(str(id)));
handle('accounts:msStart', async () => { loginCancelled = false; return auth.startDeviceLogin(); });
handle('accounts:msFinish', (code, interval) => {
  const secs = Number.isInteger(interval) && interval >= 1 && interval <= 60 ? interval : 5;
  return auth.finishDeviceLogin(str(code, 2000), secs, () => loginCancelled);
});
handle('accounts:msCancel', () => { loginCancelled = true; });

handle('skin', async (url) => {
  if (typeof url !== 'string' || !/^https:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]+$/.test(url)) return null;
  const res = await net.fetch(url);
  return 'data:image/png;base64,' + Buffer.from(await res.arrayBuffer()).toString('base64');
});

handle('open:folder', (which) => {
  const dir = { instance: store.paths.instance, mods: path.join(store.paths.instance, 'mods'),
    screenshots: path.join(store.paths.instance, 'screenshots') }[which] || store.paths.root;
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});
handle('open:login', (url) => {
  if (typeof url === 'string' && /^https:\/\/((www\.)?microsoft\.com\/(link|devicelogin)|login\.microsoft\.com\/device)([/?#]|$)/.test(url)) shell.openExternal(url);
});
handle('open:url', (url) => {
  const allowed = ['https://aka.ms/mce-reviewappid', 'https://portal.azure.com/', 'https://www.minecraft.net/eula', 'https://www.minecraft.net/usage-guidelines'];
  if (allowed.includes(url) || (typeof url === 'string' && /^https:\/\/modrinth\.com\/(mod|shader|resourcepack|datapack|modpack|plugin)\/[\w.-]{1,64}$/.test(url))) shell.openExternal(url);
});

handle('game:running', () => !!game || !!external?.running);
handle('update:status', () => updater.status());
handle('profiles:list', () => store.getProfiles());
handle('profiles:versions', () => profiles.versions());
handle('profiles:create', (p) => {
  if (game || launching || external?.running) throw new Error('Close the game first.');
  if (!p || typeof p !== 'object') throw new Error('Bad request.');
  return profiles.create({ name: str(p.name, 40), mcVersion: str(p.mcVersion, 64), loader: str(p.loader, 16) });
});
handle('profiles:select', (id) => {
  if (game || launching || external?.running) throw new Error('Close the game first.');
  return profiles.select(str(id, 40));
});
handle('profiles:remove', (id, files) => {
  if (game || launching || external?.running) throw new Error('Close the game first.');
  return profiles.remove(str(id, 40), files === true);
});
handle('games:list', () => official.games());
handle('games:play', (appId) => official.openGame(str(appId, 200)));
handle('update:check', () => updater.check());
handle('update:install', () => updater.install(!!game));
handle('open:releases', () => shell.openExternal(updater.RELEASES));
handle('game:kill', () => { if (game) game.kill(); else if (external?.running) throw new Error('Close Minecraft from the game window; it was started by the official launcher.'); });

handle('mods:search', (q) => mods.search(q && typeof q === 'object' ? { query: q.query, type: q.type, offset: q.offset } : {}));
handle('mods:install', (id) => mods.install(str(id, 64), (stage) => send('mods:progress', { id, stage })).then(() => mods.list()));
handle('mods:list', () => mods.list());
handle('mods:enable', (id, on) => mods.setEnabled(str(id, 260), on === true));
handle('mods:view', (id) => mods.view(str(id, 64)));
handle('mods:remove', (id) => mods.remove(str(id, 260)));
handle('servers:list', () => servers.list());
handle('servers:add', (n, a) => servers.add(str(n ?? '', 200), str(a, 300)));
handle('servers:remove', (id) => servers.remove(str(id, 40)));
// A status ping only needs a signed-in account; full ownership checks happen at launch.
handle('servers:ping', (a) => {
  if (!auth.list().selected) throw new Error('Sign in with a Microsoft account to see server status.');
  return servers.ping(address(a));
});
handle('stats:get', () => stats.get());
handle('shots:list', () => stats.screenshots());
handle('shots:data', (n) => stats.screenshotData(str(n, 260)));
handle('shots:delete', (n) => stats.deleteScreenshot(str(n, 260)));

const report = (stage, fraction) => {
  send('progress', { stage, fraction });
  // Progress on the taskbar icon too, so it's visible while the window is in the background.
  if (win && !win.isDestroyed()) win.setProgressBar(fraction > 0 && fraction < 1 ? fraction : -1);
};
const BUNDLED_MODS = path.join(__dirname, 'mods');

/** Installs, then starts the game with credentials from `getCreds` (checked again right before launch). */
async function startGame(getCreds, opts) {
  if (game || launching || external?.running) throw new Error(launching ? 'The game is already starting.' : 'The game is already running.');
  external?.stop(); external = null;
  launching = true;
  try {
    const settings = store.getSettings();
    await getCreds();
    const result = await installer.install(settings, report, BUNDLED_MODS);
    const creds = await getCreds();
    report('Launching', 1);
    const started = Date.now();
    game = launch(result, creds, settings, (line) => send('log', line), (code) => {
      game = null;
      send('game', { running: false, code, stats: stats.record(Date.now() - started) });
      if (!win.isVisible()) win.show();
    }, opts);
    send('game', { running: true });
    if (settings.closeOnLaunch) win.hide();
    return true;
  } finally {
    launching = false;
  }
}

// Full game: needs a verified Microsoft account.
handle('game:play', (server) => {
  const target = server == null || server === '' ? '' : address(server);
  return startGame(authenticatedCredentials, { server: target });
});

// Full game through Mojang's official launcher, which handles sign-in and ownership itself.
let officialBusy = false;
handle('official:play', async () => {
  if (game || external?.running) throw new Error('The game is already running.');
  if (officialBusy || launching) throw new Error('Already preparing the game.');
  officialBusy = true;
  try {
    const settings = store.getSettings();
    const result = await official.playWithOfficialLauncher(settings, report,
      (s, r) => installer.installMods(s, r, BUNDLED_MODS));
    followOfficialGame();
    return result;
  } finally {
    officialBusy = false;
  }
});
/** Shows the official launcher's game in Ember: Play button state, console lines and play time. */
function followOfficialGame() {
  external?.stop();
  const ext = { running: false, started: 0, stop: () => {} };
  external = ext;
  send('log', '[Ember] Waiting for Minecraft to start from the official launcher…');
  ext.stop = watchGame(store.paths.instance, {
    onStart: () => { ext.running = true; ext.started = Date.now(); send('game', { running: true, external: true }); },
    onLog: (line) => send('log', line),
    onExit: (started) => {
      if (external === ext) external = null;
      send('game', started ? { running: false, code: 0, stats: stats.record(Date.now() - ext.started) } : { running: false, code: null, waited: true });
    },
  });
}

handle('official:status', async () => ({ installed: !!(await official.findOfficialLauncher()) }));

// --- Renderer self-test (EMBER_SELFTEST=1, development only): capture screenshots without launching gameplay.
if (process.env.EMBER_SELFTEST && !app.isPackaged && process.env.EMBER_SELFTEST_DIR && fs.existsSync(process.env.EMBER_SELFTEST_DIR)) {
  app.whenReady().then(async () => {
    const out = process.env.EMBER_SELFTEST_DIR || '.';
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    win.webContents.on('console-message', (e) => console.log('[renderer]', e.message));
    await wait(2500);
    const shots = process.env.EMBER_SHOTS ? [['fire', 'home'], ['fire', 'mods'], ['ice', 'servers'], ['kawaii', 'mods'], ['ice', 'settings'], ['fire', 'gallery'], ['fire', 'home']] : [];
    for (const [t, p] of shots) {
      await win.webContents.executeJavaScript(`document.querySelector('#theme-switch [data-theme="${t}"]').click()`);
      await wait(900);
      await win.webContents.executeJavaScript(`document.querySelector('.nav[data-page="${p}"]').click()`);
      await wait(p === 'mods' ? 3500 : 1800);
      fs.writeFileSync(path.join(out, `${t}-${p}.png`), (await win.webContents.capturePage()).toPNG());
    }
    app.quit();
  }).catch((e) => { console.log('[selftest] FAILED', e); app.quit(); });
}
