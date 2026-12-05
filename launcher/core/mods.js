// Mods, resource packs and shaders from Modrinth, installed into the Ember instance.
const fs = require('fs');
const path = require('path');
const { getJson, download } = require('./net');
const store = require('./store');
const { safeJoin, safeFileName } = require('./safe');

const API = 'https://api.modrinth.com/v2';
const HEADERS = { 'User-Agent': 'ember-launcher/1.0 (Minecraft launcher)' };
const FOLDERS = { mod: 'mods', resourcepack: 'resourcepacks', shader: 'shaderpacks' };
const CORE = /^(ember-client-|fabric-api-)/; // managed by the launcher itself in the Ember profile
const FABRIC_API = 'P7dR8mSH';
const isCore = (file) => store.getSettings().ember && CORE.test(file);

const indexFile = () => path.join(store.paths.instance, 'ember-mods.json');
const readIndex = () => { try { return JSON.parse(fs.readFileSync(indexFile(), 'utf8')); } catch { return {}; } };
const writeIndex = (i) => { fs.mkdirSync(store.paths.instance, { recursive: true }); fs.writeFileSync(indexFile(), JSON.stringify(i, null, 2)); };
const dirFor = (type) => path.join(store.paths.instance, FOLDERS[type] || 'mods');
// Resolves a mod file inside its folder; refuses folders, '..' and non-jar/zip names.
const fileIn = (type, file) => safeJoin(dirFor(type), safeFileName(file));
const PROJECT_ID = /^[A-Za-z0-9]{1,64}$/;
const checkId = (id) => { if (typeof id !== 'string' || !PROJECT_ID.test(id)) throw new Error('Unknown project.'); return id; };

async function search({ query = '', type = 'mod', offset = 0 } = {}) {
  if (!FOLDERS[type]) throw new Error('Unknown project type.');
  query = String(query).slice(0, 200);
  offset = Math.max(0, Math.min(10000, Number.parseInt(String(offset), 10) || 0));
  const s = store.getSettings();
  if (type !== 'resourcepack' && s.loader === 'vanilla') throw new Error('Vanilla profiles have no mod loader. Use resource packs, or create a Fabric or Quilt profile.');
  const facets = [[`project_type:${type}`], [`versions:${s.minecraftVersion}`]];
  if (type === 'mod') facets.push(s.loader === 'quilt' ? ['categories:quilt', 'categories:fabric'] : [`categories:${s.loader}`]);
  const url = `${API}/search?limit=24&offset=${offset}&index=${query ? 'relevance' : 'downloads'}`
    + `&query=${encodeURIComponent(query)}&facets=${encodeURIComponent(JSON.stringify(facets))}`;
  const r = await getJson(url, { headers: HEADERS });
  const installed = readIndex();
  return {
    total: r.total_hits,
    hits: r.hits.map((h) => ({
      id: h.project_id, slug: h.slug, title: h.title, author: h.author, description: h.description,
      icon: h.icon_url || null, downloads: h.downloads, follows: h.follows, type: h.project_type,
      categories: h.display_categories || h.categories || [], installed: !!installed[h.project_id] || (s.ember && h.project_id === FABRIC_API),
      core: s.ember && h.project_id === FABRIC_API,
    })),
  };
}

async function view(projectId) {
  checkId(projectId);
  const project = await getJson(`${API}/project/${encodeURIComponent(projectId)}`, { headers: HEADERS });
  let author = project.author;
  if (!author && project.team) {
    const members = await getJson(`${API}/team/${encodeURIComponent(project.team)}/members`, { headers: HEADERS });
    author = members.find((member) => /^(project lead|owner)$/i.test(member.role))?.user?.username
      || members[0]?.user?.username;
  }
  return {
    id: project.id,
    slug: project.slug,
    title: project.title,
    author: author || 'Unknown author',
    projectType: project.project_type,
    description: project.description,
    body: project.body || '',
    icon: project.icon_url || null,
    categories: project.display_categories || project.categories || [],
    downloads: project.downloads,
    followers: project.followers,
    license: project.license?.name || project.license?.id || '',
    clientSide: project.client_side,
    serverSide: project.server_side,
    gameVersions: project.game_versions || [],
    updated: project.updated,
  };
}

async function bestVersion(projectId, type) {
  const s = store.getSettings();
  const loaders = type === 'mod' ? (s.loader === 'quilt' ? '["quilt","fabric"]' : JSON.stringify([s.loader])) : type === 'shader' ? '["iris","optifine"]' : '["minecraft"]';
  if (type !== 'resourcepack' && s.loader === 'vanilla') throw new Error('Vanilla profiles have no mod loader.');
  const url = `${API}/project/${encodeURIComponent(projectId)}/version?game_versions=${encodeURIComponent(`["${s.minecraftVersion}"]`)}`
    + (type === 'resourcepack' ? '' : `&loaders=${encodeURIComponent(loaders)}`);
  const versions = await getJson(url, { headers: HEADERS });
  if (!versions.length) throw new Error(`No version for Minecraft ${s.minecraftVersion} yet.`);
  return versions.find((v) => v.version_type === 'release') || versions[0];
}

/** Installs a project and (for mods) its required dependencies. */
async function install(projectId, onProgress, seen = new Set()) {
  checkId(projectId);
  if (seen.has(projectId)) return;
  seen.add(projectId);
  const project = await getJson(`${API}/project/${encodeURIComponent(projectId)}`, { headers: HEADERS });
  const type = project.project_type;
  if (!FOLDERS[type]) throw new Error('Ember can only install mods, resource packs and shaders.');
  const ver = await bestVersion(projectId, type);
  const file = ver.files.find((f) => f.primary) || ver.files[0];
  if (!file) throw new Error('This project has no downloadable file.');
  if (!/^https:\/\/cdn\.modrinth\.com\//.test(file.url)) throw new Error('Refusing a download from outside Modrinth.');
  if (!file.hashes?.sha1) throw new Error('Modrinth gave no checksum for this file.');
  const dest = fileIn(type, file.filename);
  const idx = readIndex();
  if (idx[projectId]?.versionId === ver.id) return;
  onProgress?.(`Installing ${project.title}`);
  const dir = dirFor(type);
  fs.mkdirSync(dir, { recursive: true });
  if (idx[projectId]) { try { fs.rmSync(fileIn(idx[projectId].type, idx[projectId].file)); } catch {} }
  await download({ url: file.url, sha1: file.hashes.sha1, size: file.size, dest });
  idx[projectId] = { title: project.title, icon: project.icon_url, type, file: file.filename, versionId: ver.id, version: ver.version_number, enabled: true };
  writeIndex(idx);
  if (type === 'mod') {
    for (const d of ver.dependencies || []) {
      if (d.dependency_type === 'required' && d.project_id && !(store.getSettings().ember && d.project_id === FABRIC_API)) { // bundled in the Ember profile
        await install(d.project_id, onProgress, seen).catch(() => {});
      }
    }
  }
}

function list() {
  const idx = readIndex();
  const out = [];
  for (const [id, m] of Object.entries(idx)) {
    let p;
    try { p = fileIn(m.type, m.file); } catch { delete idx[id]; continue; }
    const off = p + '.disabled';
    if (!fs.existsSync(p) && !fs.existsSync(off)) { delete idx[id]; continue; }
    out.push({ id, ...m, enabled: fs.existsSync(p) });
  }
  writeIndex(idx);
  // Jars dropped in manually
  const modsDir = dirFor('mod');
  const known = new Set(Object.values(idx).map((m) => m.file));
  for (const f of fs.existsSync(modsDir) ? fs.readdirSync(modsDir) : []) {
    const base = f.replace(/\.disabled$/, '');
    if (!/\.jar$/.test(base) || known.has(base)) continue;
    out.push({ id: 'file:' + base, title: base.replace(/\.jar$/, ''), type: 'mod', file: base, enabled: !f.endsWith('.disabled'), core: isCore(base), manual: true });
  }
  return out.sort((a, b) => (a.core === b.core ? a.title.localeCompare(b.title) : a.core ? -1 : 1));
}

function find(id) {
  if (typeof id !== 'string') return null;
  if (id.startsWith('file:')) return { type: 'mod', file: safeFileName(id.slice(5)) };
  return readIndex()[checkId(id)];
}

function setEnabled(id, enabled) {
  const m = find(id);
  if (!m) throw new Error('That item is no longer installed.');
  if (isCore(m.file)) throw new Error('This one is part of Ember and always on.');
  const p = fileIn(m.type, m.file);
  if (enabled && fs.existsSync(p + '.disabled')) fs.renameSync(p + '.disabled', p);
  if (!enabled && fs.existsSync(p)) fs.renameSync(p, p + '.disabled');
  return list();
}

function remove(id) {
  const m = find(id);
  if (!m) throw new Error('That item is no longer installed.');
  if (isCore(m.file)) throw new Error('This one is part of Ember and cannot be removed.');
  const p = fileIn(m.type, m.file);
  for (const f of [p, p + '.disabled']) if (fs.existsSync(f)) fs.rmSync(f);
  const idx = readIndex();
  delete idx[id];
  writeIndex(idx);
  return list();
}

module.exports = { search, view, install, list, setEnabled, remove };
