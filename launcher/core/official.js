// "Play with the official launcher": adds an Ember Client profile to Mojang's Minecraft Launcher.
// The official launcher handles sign-in and ownership, so no Azure app is needed.
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { nativeImage } = require('electron');
const { getJson } = require('./net');
const { PROFILE_JSON } = require('./installer');
const forge = require('./forge');
const store = require('./store');
const { safeJoin, isVersion } = require('./safe');
const nbt = require('./nbt');
const servers = require('./servers');

const PROFILE_KEY = 'ember-client';
// The Ember profile keeps its original key; other profiles get their own entry.
const profileKey = (s) => (!s.profileId || s.profileId === 'ember' ? PROFILE_KEY : `ember-${s.profileId}`);
const STORE_APP = 'Microsoft.4297127D64EC6_8wekyb3d8bbwe!Minecraft';
// Other Minecraft games installed from the Microsoft Store / Xbox app (Bedrock, Dungeons, Legends,
// Education Edition, Preview...). Found through Windows' Start menu list, so no app ID is guessed.
// Ember's mod is Java-only; these games just start as they are.
const APP_ID = /^[A-Za-z0-9.\-]+_[a-z0-9]{13}![A-Za-z0-9.\-]+$/;

/** Installed Minecraft games other than the Java launcher: [{ name, appId }]. */
function games() {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "Get-StartApps | Where-Object { $_.Name -like '*Minecraft*' } | Select-Object Name, AppID | ConvertTo-Json -Compress"],
    { windowsHide: true }, (err, out) => {
      if (err || !out.trim()) return resolve([]);
      /** @type {any[]} */
      let list;
      try { list = [].concat(JSON.parse(out)); } catch { return resolve([]); }
      resolve(list
        .filter((g) => g && typeof g.Name === 'string' && typeof g.AppID === 'string' && APP_ID.test(g.AppID) && g.AppID !== STORE_APP)
        .map((g) => ({ name: g.Name.slice(0, 60), appId: g.AppID })));
    });
  });
}

/** Starts one of the games found by games(). Only IDs from that list are accepted. */
async function openGame(appId) {
  const found = (await games()).find((g) => g.appId === appId);
  if (!found) throw new Error("That game isn't installed.");
  const child = spawn('explorer.exe', [`shell:AppsFolder\\${found.appId}`], { detached: true, stdio: 'ignore', shell: false });
  child.on('error', () => {});
  child.unref();
  return found.name;
}

const mcRoot = () => store.paths.vanillaRoot;
const profilesFile = () => path.join(mcRoot(), 'launcher_profiles.json');

/** Names of running processes (lower case). */
function runningProcesses() {
  return new Promise((resolve) => {
    execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true }, (err, out) => {
      if (err) return resolve([]);
      resolve(out.split(/\r?\n/).map((l) => (l.match(/^"([^"]+)"/) || [])[1]).filter(Boolean).map((n) => n.toLowerCase()));
    });
  });
}

/** True while the official launcher runs; it rewrites launcher_profiles.json when it closes. */
async function isOfficialLauncherRunning() {
  const procs = await runningProcesses();
  return procs.includes('minecraftlauncher.exe') || procs.includes('minecraft.exe');
}

/** Finds the official launcher. Returns { kind: 'exe', path } | { kind: 'store' } | null. */
async function findOfficialLauncher() {
  // Classic installer version (minecraft.net). The Store/Xbox app version (C:\XboxGames\...) can't be started
  // by its exe; Windows has to activate it, so that one is handled as 'store' below.
  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Minecraft Launcher', 'MinecraftLauncher.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Minecraft Launcher', 'MinecraftLauncher.exe'),
  ];
  for (const p of candidates) if (fs.existsSync(p)) return { kind: 'exe', path: p };
  const hasStore = await new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "if (Get-AppxPackage -Name 'Microsoft.4297127D64EC6') { 'yes' }"], { windowsHide: true },
    (err, out) => resolve(!err && /yes/.test(out)));
  });
  return hasStore ? { kind: 'store' } : null;
}

function openOfficialLauncher(found) {
  const child = found.kind === 'exe'
    ? spawn(found.path, [], { detached: true, stdio: 'ignore', shell: false })
    : spawn('explorer.exe', [`shell:AppsFolder\\${STORE_APP}`], { detached: true, stdio: 'ignore', shell: false });
  child.on('error', () => {});
  child.unref();
}

/** 128px PNG data URL of the Ember icon for the launcher profile list. */
function profileIcon() {
  try {
    const img = nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'icon.png'));
    if (!img.isEmpty()) return 'data:image/png;base64,' + img.resize({ width: 128, height: 128 }).toPNG().toString('base64');
  } catch {}
  return 'Furnace';
}

/** Writes the Fabric version JSON where the official launcher looks for versions. */
async function installFabricVersion(settings) {
  const { minecraftVersion: mc, loaderVersion: loader } = settings;
  const kind = settings.loader || 'fabric';
  if (!isVersion(mc)) throw new Error('Invalid Minecraft version in this profile.');
  if (kind === 'vanilla') return mc; // the official launcher installs vanilla versions itself
  if (kind === 'forge' || kind === 'neoforge') {
    // Run the loader's own installer into .minecraft, where the official launcher looks for versions.
    const java = await require('./installer').javaForVersion(mc, () => {});
    return (await forge.install(kind, mc, loader, mcRoot(), java, () => {})).id;
  }
  if (!isVersion(loader) || !PROFILE_JSON[kind]) throw new Error('Invalid loader in this profile.');
  const fabric = await getJson(PROFILE_JSON[kind](mc, loader));
  if (!isVersion(fabric.id) || fabric.inheritsFrom !== mc) throw new Error('Unexpected loader profile.');
  const dir = safeJoin(path.join(mcRoot(), 'versions'), fabric.id);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, fabric.id + '.json');
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(fabric, null, 2));
  fs.renameSync(tmp, file);
  return fabric.id;
}

/** Merges the Ember profile into launcher_profiles.json, keeping every other profile. Backs the file up first. */
function writeProfile(versionId, settings) {
  const file = profilesFile();
  let data = { profiles: {}, settings: {}, version: 3 };
  if (fs.existsSync(file)) {
    const text = fs.readFileSync(file, 'utf8');
    try { data = JSON.parse(text); } catch { throw new Error("launcher_profiles.json is damaged, so Ember won't touch it. Open the official launcher once to repair it."); }
    fs.copyFileSync(file, file + '.ember-backup');
  }
  if (!data.profiles || typeof data.profiles !== 'object') data.profiles = {};
  const now = new Date().toISOString();
  const javaArgs = [`-Xmx${settings.memoryMb}M`, settings.jvmArgs].filter(Boolean).join(' ');
  const key = profileKey(settings);
  const prev = data.profiles[key] || {};
  data.profiles[key] = {
    ...prev,
    name: settings.profileId && settings.profileId !== 'ember' ? `Ember: ${settings.profileName}` : 'Ember Client',
    type: 'custom',
    created: prev.created || now,
    lastUsed: now,
    lastVersionId: versionId,
    gameDir: store.paths.instance,
    icon: profileIcon(),
    javaArgs,
  };
  const tmp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

/**
 * Adds Ember's saved servers to the instance's servers.dat (the in-game Multiplayer list), so they work
 * with the official launcher too. Servers already in the list are kept; a damaged file is left alone.
 */
function syncServerList(list = servers.list()) {
  const file = path.join(store.paths.instance, 'servers.dat');
  let root = { servers: { t: 9, v: { et: 10, items: [] } } };
  if (fs.existsSync(file)) {
    try { root = nbt.read(fs.readFileSync(file)); } catch { return 0; }
    if (!root.servers || root.servers.t !== 9) root.servers = { t: 9, v: { et: 10, items: [] } };
    if (root.servers.v.items.length === 0) root.servers.v.et = 10;
    if (root.servers.v.et !== 10) return 0;
  }
  const items = root.servers.v.items;
  const known = new Set(items.map((s) => String(s.ip?.v || '').toLowerCase()));
  let added = 0;
  for (const s of list) {
    if (!s || typeof s.address !== 'string' || known.has(s.address.toLowerCase())) continue;
    items.push({ name: { t: 8, v: String(s.name || s.address).slice(0, 64) }, ip: { t: 8, v: s.address } });
    known.add(s.address.toLowerCase());
    added++;
  }
  if (!added) return 0;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, nbt.write(root));
  fs.renameSync(tmp, file);
  return added;
}

/**
 * Sets up the "Ember Client" profile and opens the official launcher.
 * `installMods` puts Fabric API and the Ember jar into the Ember instance folder (the profile's game folder).
 */
async function playWithOfficialLauncher(settings, report, installMods) {
  if (await isOfficialLauncherRunning()) {
    throw new Error('Close the official Minecraft Launcher first. It overwrites its profile list when it closes, which would undo the Ember profile.');
  }
  const found = await findOfficialLauncher();
  if (!found) throw new Error("The official Minecraft Launcher isn't installed. Get it from minecraft.net or the Microsoft Store, then try again.");
  report('Adding the Ember profile', 0);
  const versionId = await installFabricVersion(settings);
  await installMods(settings, report);
  writeProfile(versionId, settings);
  syncServerList();
  report('Opening the official launcher', 1);
  openOfficialLauncher(found);
  return { versionId, launcher: found.kind };
}

module.exports = { games, openGame, playWithOfficialLauncher, syncServerList, findOfficialLauncher, isOfficialLauncherRunning, writeProfile, PROFILE_KEY };
