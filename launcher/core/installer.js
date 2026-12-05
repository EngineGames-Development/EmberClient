// Installs Minecraft (+ Fabric/Quilt, + Ember for the Ember profile) into %APPDATA%\.ember. Reuses verified files from .minecraft when present.
const fs = require('fs');
const path = require('path');
const { getJson, download, downloadAll, sha1File, fetchRaw } = require('./net');
const store = require('./store');
const { safeJoin, isVersion } = require('./safe');

// Loader profile JSON (same format for Fabric and Quilt).
const PROFILE_JSON = {
  fabric: (mc, l) => `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mc)}/${encodeURIComponent(l)}/profile/json`,
  quilt: (mc, l) => `https://meta.quiltmc.org/v3/versions/loader/${encodeURIComponent(mc)}/${encodeURIComponent(l)}/profile/json`,
};

const P = store.paths;
const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const RUNTIMES = 'https://piston-meta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json';
const RESOURCES = 'https://resources.download.minecraft.net';

const OS_NAME = 'windows';
const ARCH = process.arch === 'arm64' ? 'arm64' : 'x64';

function ruleAllows(rules, features = {}) {
  if (!rules || !rules.length) return true;
  let allowed = false;
  for (const r of rules) {
    let match = true;
    if (r.os) {
      if (r.os.name && r.os.name !== OS_NAME) match = false;
      if (r.os.arch && r.os.arch !== (ARCH === 'x64' ? 'x86_64' : ARCH) && r.os.arch !== ARCH) match = false;
    }
    if (r.features) {
      for (const [k, v] of Object.entries(r.features)) if (!!features[k] !== v) match = false;
    }
    if (match) allowed = r.action === 'allow';
  }
  return allowed;
}

/** "group:artifact:version[:classifier]" -> relative maven path */
function mavenPath(name) {
  const [group, artifact, version, classifier] = name.split(':');
  const file = `${artifact}-${version}${classifier ? '-' + classifier : ''}.jar`;
  return path.join(...group.split('.'), artifact, version, file);
}

function libKey(name) {
  const p = name.split(':');
  return `${p[0]}:${p[1]}${p[3] ? ':' + p[3] : ''}`;
}

/** Merge a Fabric profile onto the vanilla version JSON. */
function mergeProfiles(vanilla, fabric) {
  // Fabric's libraries go first on the classpath (like the official launcher); they win on conflicts.
  const libs = new Map();
  for (const l of fabric.libraries) libs.set(libKey(l.name), l);
  for (const l of vanilla.libraries) if (!libs.has(libKey(l.name))) libs.set(libKey(l.name), l);
  return {
    ...vanilla,
    id: fabric.id,
    mainClass: fabric.mainClass,
    libraries: [...libs.values()],
    arguments: {
      game: [...(vanilla.arguments?.game || []), ...(fabric.arguments?.game || [])],
      jvm: [...(vanilla.arguments?.jvm || []), ...(fabric.arguments?.jvm || [])],
    },
  };
}

function libraryTasks(profile) {
  const tasks = [];
  for (const lib of profile.libraries) {
    if (!ruleAllows(lib.rules)) continue;
    const a = lib.downloads?.artifact;
    if (a) {
      tasks.push({ url: a.url, sha1: a.sha1, size: a.size, dest: safeJoin(P.libraries, a.path), reuse: safeJoin(path.join(P.vanillaRoot, 'libraries'), a.path) });
    } else if (lib.url) {
      const rel = mavenPath(lib.name);
      const base = lib.url.endsWith('/') ? lib.url : lib.url + '/';
      if (!/^https:\/\//.test(base)) throw new Error(`Library ${lib.name} is not served over HTTPS.`);
      tasks.push({ url: base + rel.split(path.sep).join('/'), sha1: lib.sha1, size: lib.size, dest: safeJoin(P.libraries, rel) });
    }
  }
  return tasks;
}

function classpathEntries(profile) {
  const out = [];
  for (const lib of profile.libraries) {
    if (!ruleAllows(lib.rules)) continue;
    const rel = lib.downloads?.artifact?.path || (lib.url ? mavenPath(lib.name) : null);
    if (rel) out.push(safeJoin(P.libraries, rel));
  }
  return out;
}

async function installRuntime(component, report) {
  const all = await getJson(RUNTIMES);
  const platform = ARCH === 'arm64' ? 'windows-arm64' : 'windows-x64';
  const entry = all[platform]?.[component]?.[0];
  if (!entry) throw new Error(`No Java runtime "${component}" for ${platform}`);
  if (!isVersion(component)) throw new Error('Unknown Java runtime component.');
  const dir = safeJoin(P.runtimes, component);
  const marker = path.join(dir, '.ember-version');
  const javaw = path.join(dir, 'bin', 'javaw.exe');
  if (fs.existsSync(marker) && fs.readFileSync(marker, 'utf8') === entry.version.name && fs.existsSync(javaw)) return javaw;

  const manifest = await getJson(entry.manifest.url);
  const tasks = [];
  for (const [rel, f] of Object.entries(manifest.files)) {
    const dest = safeJoin(dir, rel);
    if (f.type === 'directory') { fs.mkdirSync(dest, { recursive: true }); continue; }
    if (f.type !== 'file') continue;
    const raw = f.downloads.raw;
    tasks.push({ url: raw.url, sha1: raw.sha1, size: raw.size, dest });
  }
  await downloadAll(tasks, (d, t) => report('Downloading Java ' + entry.version.name, d / t));
  fs.writeFileSync(marker, entry.version.name);
  return javaw;
}

async function installAssets(profile, report) {
  const idx = profile.assetIndex;
  if (!isVersion(idx.id)) throw new Error('Unexpected asset index name.');
  const idxFile = path.join(P.assets, 'indexes', idx.id + '.json');
  await download({ url: idx.url, sha1: idx.sha1, size: idx.size, dest: idxFile, reuse: path.join(P.vanillaRoot, 'assets', 'indexes', idx.id + '.json') });
  const objects = JSON.parse(fs.readFileSync(idxFile, 'utf8')).objects;
  const tasks = Object.values(objects).map(({ hash, size }) => {
    if (!/^[0-9a-f]{40}$/.test(hash)) throw new Error('Unexpected asset hash in the asset index.');
    const rel = path.join(hash.slice(0, 2), hash);
    return {
      url: `${RESOURCES}/${hash.slice(0, 2)}/${hash}`, sha1: hash, size,
      dest: path.join(P.assets, 'objects', rel),
      reuse: path.join(P.vanillaRoot, 'assets', 'objects', rel),
    };
  });
  // Fast path: skip sha1 work for files that already exist with the right size.
  const missing = tasks.filter((t) => { try { return fs.statSync(t.dest).size !== t.size; } catch { return true; } });
  await downloadAll(missing, (d, t) => report('Downloading assets', d / t), 24);
}

async function installMods(settings, report, bundledModsDir) {
  if (!settings.ember) return; // only the Ember Client profile gets Ember and the matching Fabric API
  const mods = path.join(P.instance, 'mods');
  fs.mkdirSync(mods, { recursive: true });
  report('Installing Ember Client', 0);
  const v = settings.fabricApiVersion;
  if (!isVersion(v)) throw new Error('Invalid Fabric API version in settings.');
  const apiName = `fabric-api-${v}.jar`;
  const url = `https://maven.fabricmc.net/net/fabricmc/fabric-api/fabric-api/${v}/${apiName}`;
  const sha1 = (await (await fetchRaw(url + '.sha1')).text()).trim();
  await download({ url, sha1, dest: path.join(mods, apiName) });
  // Remove outdated Fabric API / Ember copies.
  for (const f of fs.readdirSync(mods)) {
    if ((f.startsWith('fabric-api-') && f !== apiName)) fs.rmSync(path.join(mods, f));
  }
  for (const f of fs.readdirSync(bundledModsDir)) {
    const src = path.join(bundledModsDir, f), dest = path.join(mods, f);
    if (!fs.existsSync(dest) || (await sha1File(src)) !== (await sha1File(dest))) fs.copyFileSync(src, dest);
  }
  report('Installing Ember Client', 1);
}

/** Full install/verify. Returns everything launch needs. */
async function install(settings, report, bundledModsDir) {
  const loader = settings.loader || 'fabric';
  if (!isVersion(settings.minecraftVersion) || (loader !== 'vanilla' && !isVersion(settings.loaderVersion))) throw new Error('Invalid Minecraft or loader version in this profile.');
  report('Fetching version info', 0);
  const manifest = await getJson(MANIFEST);
  const ver = manifest.versions.find((v) => v.id === settings.minecraftVersion);
  if (!ver) throw new Error(`Minecraft ${settings.minecraftVersion} not found`);
  const vDir = path.join(P.versions, ver.id);
  const vJson = path.join(vDir, ver.id + '.json');
  await download({ url: ver.url, sha1: ver.sha1, dest: vJson });
  const vanilla = JSON.parse(fs.readFileSync(vJson, 'utf8'));

  let profile = vanilla;
  if (loader !== 'vanilla') {
    const url = PROFILE_JSON[loader];
    if (!url) throw new Error('Unknown mod loader.');
    const lp = await getJson(url(ver.id, settings.loaderVersion));
    if (!isVersion(lp.id) || (lp.inheritsFrom && lp.inheritsFrom !== ver.id)) throw new Error('Unexpected loader profile.');
    profile = mergeProfiles(vanilla, lp);
  }

  const java = await installRuntime(vanilla.javaVersion?.component || 'java-runtime-epsilon', report);

  const client = vanilla.downloads.client;
  const clientJar = path.join(vDir, ver.id + '.jar');
  report('Downloading Minecraft ' + ver.id, 0);
  await download({ url: client.url, sha1: client.sha1, size: client.size, dest: clientJar, reuse: path.join(P.vanillaRoot, 'versions', ver.id, ver.id + '.jar') });

  const libs = libraryTasks(profile);
  // Fabric's meta often omits hashes; use the Maven .sha1 file so every library is verified.
  await Promise.all(libs.filter((t) => !t.sha1).map(async (t) => {
    const res = await fetchRaw(t.url + '.sha1');
    const sum = res.ok ? (await res.text()).trim().slice(0, 40).toLowerCase() : '';
    if (!/^[0-9a-f]{40}$/.test(sum)) throw new Error(`No checksum available for ${path.basename(t.dest)}`);
    t.sha1 = sum;
  }));
  await downloadAll(libs, (d, t) => report('Downloading libraries', d / t));

  await installAssets(profile, report);
  await installMods(settings, report, bundledModsDir);

  return { profile, java, clientJar, classpath: [...classpathEntries(profile), clientJar] };
}

module.exports = { install, installMods, ruleAllows, PROFILE_JSON };
