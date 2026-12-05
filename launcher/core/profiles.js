// Profiles: pick a Minecraft version and mod loader per profile, each with its own game folder.
const fs = require('fs');
const { getJson } = require('./net');
const store = require('./store');
const { isVersion } = require('./safe');
const forge = require('./forge');

const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
// Oldest supported release: 1.8 (older versions use legacy assets).
const OLDEST = Date.parse('2014-09-01T00:00:00Z');
// Oldest Minecraft version each loader supports through Ember.
const MIN_VERSION = { fabric: '1.14', quilt: '1.14', forge: '1.13.2', neoforge: '1.20.2' };

const LOADER_META = {
  fabric: (mc) => `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mc)}`,
  quilt: (mc) => `https://meta.quiltmc.org/v3/versions/loader/${encodeURIComponent(mc)}`,
};

/** Release versions the launcher can start (1.8 and newer), newest first. */
async function versions() {
  const m = await getJson(MANIFEST);
  return m.versions.filter((v) => v.type === 'release' && Date.parse(v.releaseTime) >= OLDEST && isVersion(v.id)).map((v) => v.id);
}

/** Newest stable loader version for a Minecraft version, or null if the loader doesn't support it. */
async function latestLoader(loader, mc) {
  if (loader === 'vanilla') return '';
  if (loader === 'forge' || loader === 'neoforge') return forge.latest(loader, mc);
  const list = await getJson(LOADER_META[loader](mc)).catch(() => []);
  const pick = list.find((e) => e.loader?.stable !== false && !/beta|alpha|pre|rc/i.test(e.loader?.version || '')) || list[0];
  const v = pick?.loader?.version;
  return v && isVersion(v) ? v : null;
}

const LOADER_LABEL = { fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', neoforge: 'NeoForge', vanilla: 'Vanilla' };

async function create({ name, mcVersion, loader }) {
  if (typeof name !== 'string' || !name.trim() || name.length > 40) throw new Error('Give the profile a name (up to 40 characters).');
  if (!store.LOADERS.includes(loader)) throw new Error('Unknown mod loader.');
  const all = await versions();
  if (!isVersion(mcVersion) || !all.includes(mcVersion)) throw new Error('Pick a Minecraft version from the list (1.8 or newer).');
  const min = MIN_VERSION[loader];
  if (min && all.indexOf(mcVersion) > all.indexOf(min)) throw new Error(`${LOADER_LABEL[loader]} needs Minecraft ${min} or newer in Ember.`);
  const loaderVersion = await latestLoader(loader, mcVersion);
  if (loaderVersion === null) throw new Error(`${LOADER_LABEL[loader]} doesn't support Minecraft ${mcVersion} yet.`);
  const data = store.getProfiles();
  const base = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'profile';
  let id = base, n = 2;
  while (id === 'ember' || data.list.some((p) => p.id === id)) id = `${base}-${n++}`;
  const profile = { id, name: name.trim(), mcVersion, loader, loaderVersion, ember: false };
  if (!store.validProfile(profile)) throw new Error('That profile is not valid.');
  data.list.push(profile);
  data.selected = id;
  return store.saveProfiles(data);
}

function select(id) {
  const data = store.getProfiles();
  if (!data.list.some((p) => p.id === id)) throw new Error('Unknown profile.');
  data.selected = id;
  return store.saveProfiles(data);
}

/** Removes a profile from the list. Its folder (worlds, mods) is kept unless `deleteFiles` is true. */
function remove(id, deleteFiles = false) {
  if (id === 'ember') throw new Error("The Ember Client profile can't be removed.");
  const data = store.getProfiles();
  const p = data.list.find((x) => x.id === id);
  if (!p) throw new Error('Unknown profile.');
  data.list = data.list.filter((x) => x.id !== id);
  if (data.selected === id) data.selected = 'ember';
  const saved = store.saveProfiles(data);
  // Remove the profile first; a folder that is still in use (game just closed) is left behind instead of failing.
  if (deleteFiles) { try { fs.rmSync(store.profileDir(p), { recursive: true, force: true, maxRetries: 5, retryDelay: 400 }); } catch {} }
  return saved;
}

module.exports = { versions, create, select, remove, latestLoader };
