// Paths and persisted launcher state (settings + accounts).
// Account tokens are encrypted with Electron safeStorage (Windows DPAPI): only this Windows user can read them.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { safeStorage } = require('electron');
const { checkSettingsPatch, checkJvmArgs, isVersion } = require('./safe');

const APPDATA = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const ROOT = path.join(APPDATA, '.ember');
const VANILLA_ROOT = path.join(APPDATA, '.minecraft');

const paths = {
  root: ROOT,
  vanillaRoot: VANILLA_ROOT,
  libraries: path.join(ROOT, 'libraries'),
  assets: path.join(ROOT, 'assets'),
  versions: path.join(ROOT, 'versions'),
  runtimes: path.join(ROOT, 'runtime'),
  instance: path.join(ROOT, 'instance'),
  natives: path.join(ROOT, 'natives'),
  settingsFile: path.join(ROOT, 'launcher-settings.json'),
  accountsFile: path.join(ROOT, 'accounts.json'),
  profilesFile: path.join(ROOT, 'profiles.json'),
};

// Profiles: each has its own Minecraft version, mod loader and game folder (like CurseForge instances).
// "ember" is the built-in Ember Client profile; only it gets the Ember mod, which is made for 26.2 + Fabric.
const LOADERS = ['fabric', 'quilt', 'forge', 'neoforge', 'vanilla'];
const EMBER_PROFILE = { id: 'ember', name: 'Ember Client', mcVersion: '26.2', loader: 'fabric', loaderVersion: '0.20.1', ember: true };
const PROFILE_ID = /^[a-z0-9-]{1,40}$/;
const validProfile = (p) => p && PROFILE_ID.test(p.id) && typeof p.name === 'string' && p.name.length >= 1 && p.name.length <= 40
  && isVersion(p.mcVersion) && LOADERS.includes(p.loader) && (p.loader === 'vanilla' || isVersion(p.loaderVersion));

const DEFAULT_SETTINGS = {
  minecraftVersion: '26.2',
  loaderVersion: '0.20.1',
  fabricApiVersion: '0.161.0+26.2',
  memoryMb: 4096,
  width: 1280,
  height: 720,
  fullscreen: false,
  jvmArgs: '-XX:+UseZGC',
  closeOnLaunch: false,
  azureClientId: '',
  theme: 'fire',
  animations: true,
};

// Fields that must never be written to disk in plaintext.
const SECRET_FIELDS = ['msRefresh', 'mcToken'];

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

/** Writes via a temp file + rename so a crash can't leave a half-written file. */
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

/** Drops stored values that are malformed or unsafe, falling back to defaults. */
function sanitizeSettings(s) {
  const out = { ...DEFAULT_SETTINGS, ...s };
  for (const k of ['minecraftVersion', 'loaderVersion', 'fabricApiVersion']) if (!isVersion(out[k])) out[k] = DEFAULT_SETTINGS[k];
  try { checkJvmArgs(out.jvmArgs); } catch { out.jvmArgs = DEFAULT_SETTINGS.jvmArgs; }
  for (const k of ['memoryMb', 'width', 'height']) if (!Number.isInteger(out[k]) || out[k] < 240 || out[k] > 32768) out[k] = DEFAULT_SETTINGS[k];
  return out;
}

function encryptSecrets(acc) {
  const secrets = {};
  for (const f of SECRET_FIELDS) if (acc[f] != null) secrets[f] = acc[f];
  const rest = { ...acc };
  for (const f of SECRET_FIELDS) delete rest[f];
  if (!Object.keys(secrets).length) return rest;
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows could not protect your sign-in. Please try again.');
  rest.secret = safeStorage.encryptString(JSON.stringify(secrets)).toString('base64');
  return rest;
}

function decryptSecrets(acc) {
  const out = { ...acc };
  delete out.secret;
  if (acc.secret) {
    try { Object.assign(out, JSON.parse(safeStorage.decryptString(Buffer.from(acc.secret, 'base64')))); } catch { /* unreadable: account is dropped as signed out */ }
  }
  return out;
}

const store = {
  paths,
  /** Settings merged with the active profile (version, loader, game folder). */
  getSettings() {
    const s = sanitizeSettings(readJson(paths.settingsFile, {}));
    const p = store.activeProfile();
    paths.instance = store.profileDir(p);
    return { ...s, minecraftVersion: p.mcVersion, loader: p.loader, loaderVersion: p.loaderVersion || '', ember: p.ember === true, profileId: p.id, profileName: p.name };
  },
  /** Applies a renderer patch after validating every key and value. */
  setSettings(patch) {
    const next = { ...sanitizeSettings(readJson(paths.settingsFile, {})), ...checkSettingsPatch(patch) };
    writeJson(paths.settingsFile, next);
    return store.getSettings();
  },
  getProfiles() {
    const raw = readJson(paths.profilesFile, {});
    const list = [EMBER_PROFILE, ...(Array.isArray(raw.list) ? raw.list : []).filter((p) => validProfile(p) && p.id !== 'ember').map((p) => ({ ...p, ember: false }))];
    const selected = list.some((p) => p.id === raw.selected) ? raw.selected : 'ember';
    return { selected, list };
  },
  saveProfiles(data) {
    writeJson(paths.profilesFile, { selected: data.selected, list: data.list.filter((p) => p.id !== 'ember') });
    store.getSettings(); // points paths.instance at the newly active profile
    return store.getProfiles();
  },
  activeProfile() { const d = store.getProfiles(); return d.list.find((p) => p.id === d.selected) || EMBER_PROFILE; },
  /** Game folder of a profile. The Ember profile keeps the original instance folder. */
  profileDir(p) { return p.id === 'ember' ? path.join(ROOT, 'instance') : path.join(ROOT, 'instances', p.id); },
  LOADERS,
  validProfile,
  getAccounts() {
    const raw = readJson(paths.accountsFile, { selected: null, list: [] });
    if (!Array.isArray(raw.list)) raw.list = [];
    const s = { selected: raw.selected ?? null, list: raw.list.map(decryptSecrets) };
    // Migrate files written by older versions that kept tokens in plaintext.
    if (raw.list.some((a) => SECRET_FIELDS.some((f) => a[f] != null))) {
      try { store.saveAccounts(s); } catch { /* keep working; retried on next save */ }
    }
    return s;
  },
  saveAccounts(a) {
    writeJson(paths.accountsFile, { selected: a.selected ?? null, list: a.list.map(encryptSecrets) });
    return a;
  },
};

// Window size and position, restored on the next start.
store.getWindow = () => readJson(path.join(paths.root, 'window.json'), {});
store.saveWindow = (b) => writeJson(path.join(paths.root, 'window.json'), b);

module.exports = store;
