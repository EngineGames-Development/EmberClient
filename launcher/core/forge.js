// Forge and NeoForge: their client setup needs the official installer (it patches Minecraft locally),
// so Ember downloads the installer from the loader's own Maven over HTTPS, checks its SHA-1 and runs it
// with Mojang's Java runtime, like other third-party launchers. Nothing is redistributed.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { getJson, download, fetchRaw } = require('./net');
const { isVersion } = require('./safe');

const FORGE_MAVEN = 'https://maven.minecraftforge.net/net/minecraftforge/forge';
const FORGE_PROMOS = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const NEO_MAVEN = 'https://maven.neoforged.net/releases/net/neoforged/neoforge';
const NEO_VERSIONS = 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge';

/** NeoForge versions are named after the Minecraft version: 1.21.1 -> 21.1.x, 1.21 -> 21.0.x, 26.1 -> 26.1.x. */
function neoPrefix(mc) {
  if (mc.startsWith('1.')) { const [, a, b = '0'] = mc.split('.'); return `${a}.${b}.`; }
  return mc + '.';
}

/** Newest loader version for a Minecraft version, or null when the loader doesn't support it. */
async function latest(loader, mc) {
  if (loader === 'forge') {
    const promos = (await getJson(FORGE_PROMOS).catch(() => ({}))).promos || {};
    const v = promos[`${mc}-recommended`] || promos[`${mc}-latest`];
    return v && isVersion(v) ? v : null;
  }
  if (loader === 'neoforge') {
    const list = (await getJson(NEO_VERSIONS).catch(() => ({}))).versions || [];
    const mine = list.filter((v) => typeof v === 'string' && v.startsWith(neoPrefix(mc)) && isVersion(v));
    return mine.filter((v) => !/beta|alpha/i.test(v)).pop() || mine.pop() || null;
  }
  return null;
}

/** Version id the installer creates in versions/. */
function versionId(loader, mc, v) {
  return loader === 'forge' ? `${mc}-forge-${v}` : `neoforge-${v}`;
}

function installerUrl(loader, mc, v) {
  return loader === 'forge'
    ? `${FORGE_MAVEN}/${mc}-${v}/forge-${mc}-${v}-installer.jar`
    : `${NEO_MAVEN}/${v}/neoforge-${v}-installer.jar`;
}

/**
 * Installs Forge/NeoForge into `root` (a .minecraft-style folder with versions/ and libraries/)
 * and returns the parsed version JSON. Skips the installer when that version is already there.
 */
async function install(loader, mc, v, root, javaw, report) {
  if (!['forge', 'neoforge'].includes(loader) || !isVersion(mc) || !isVersion(v)) throw new Error('Invalid Forge/NeoForge version.');
  const id = versionId(loader, mc, v);
  const json = path.join(root, 'versions', id, id + '.json');
  // Written only after the installer reports success; a half-finished install is run again.
  const marker = path.join(root, 'versions', id, '.ember-installed');
  if (!fs.existsSync(json) || !fs.existsSync(marker)) {
    report(`Installing ${loader === 'forge' ? 'Forge' : 'NeoForge'} ${v}`, 0);
    const url = installerUrl(loader, mc, v);
    const res = await fetchRaw(url + '.sha1');
    const sha1 = res.ok ? (await res.text()).trim().slice(0, 40).toLowerCase() : '';
    if (!/^[0-9a-f]{40}$/.test(sha1)) throw new Error('No checksum for the installer, so Ember won\'t run it.');
    const tmp = path.join(root, '.ember-installer');
    const jar = path.join(tmp, path.basename(new URL(url).pathname));
    await download({ url, sha1, dest: jar });
    // The installers refuse to run without a launcher_profiles.json in the target folder.
    const profiles = path.join(root, 'launcher_profiles.json');
    const madeProfiles = !fs.existsSync(profiles);
    if (madeProfiles) fs.writeFileSync(profiles, JSON.stringify({ profiles: {}, settings: {}, version: 3 }));
    // javaw has no console; use java.exe next to it so the installer can print progress.
    const java = fs.existsSync(path.join(path.dirname(javaw), 'java.exe')) ? path.join(path.dirname(javaw), 'java.exe') : javaw;
    try {
      await new Promise((resolve, reject) => {
        // Windows-ROOT: trust the Windows certificate store, like browsers do (needed behind antivirus HTTPS scanning).
        const child = execFile(java, ['-Djavax.net.ssl.trustStoreType=Windows-ROOT', '-jar', jar, '--installClient', root], { cwd: tmp, windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 15 * 60 * 1000 },
          (err, out, errOut) => {
            if (!err && fs.existsSync(json) && /success/i.test(String(out))) return resolve(null);
            const tail = `${out || ''}\n${errOut || ''}\n${err ? err.message : ''}`.trim().split(/\r?\n/).filter(Boolean).slice(-5).join(' | ');
            reject(new Error(`The ${loader} installer failed: ${tail.slice(0, 600)}`));
          });
        let lines = 0;
        child.stdout?.on('data', (d) => { lines += String(d).split('\n').length; report(`Installing ${loader === 'forge' ? 'Forge' : 'NeoForge'} ${v}`, Math.min(0.95, lines / 400)); });
      });
    } finally {
      if (madeProfiles) fs.rmSync(profiles, { force: true });
      fs.rmSync(tmp, { recursive: true, force: true });
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
  const data = JSON.parse(fs.readFileSync(json, 'utf8'));
  if (data.id !== id || (data.inheritsFrom && data.inheritsFrom !== mc)) throw new Error('Unexpected Forge/NeoForge version file.');
  return data;
}

module.exports = { latest, install, versionId, neoPrefix };
