/* Ember Launcher: mods, servers, gallery, stats and sound wiring. Loaded after app.js. */
const fmtNum = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (ms) => { const m = Math.floor(ms / 60000); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`; };
const ago = (t) => {
  if (!t) return 'never';
  const s = (Date.now() - t) / 1000;
  return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
};
const letterIcon = (name) => `<div class="mod-icon letter">${esc((name || '?')[0].toUpperCase())}</div>`;

/* ---------------- sounds hooked into existing UI ---------------- */
(() => {
  const origToast = window.toast;
  window.toast = (msg, kind = '') => { if (kind === 'error') Sound.error(); else if (kind === 'ok') Sound.success(); else Sound.pop(); origToast(msg, kind); };
  const origPick = window.pickTheme;
  window.pickTheme = (name, e) => { if (name !== settings.theme) Sound.theme(name); origPick(name, e); };
  const say = Mascot.say;
  Mascot.say = (t, ms) => { Sound.tick(); say(t, ms); };
  $('#mascot').addEventListener('click', () => Sound.boop());
  $('#play').addEventListener('click', () => { if (state === 'idle') Sound.click(); });
  api.game.onState(({ running, stats }) => { if (running) Sound.launch(); if (stats) renderStats(stats); });
})();

/* ---------------- settings: sounds ---------------- */
function initSoundSettings() {
  const on = settings.sounds !== false, vol = settings.volume ?? 60;
  Sound.setEnabled(on); Sound.setVolume(vol / 100); Sound.setTheme(settings.theme);
  $('#sounds').checked = on;
  $('#sounds').onchange = (e) => { Sound.setEnabled(e.target.checked); save({ sounds: e.target.checked }); };
  const v = $('#volume');
  v.value = vol;
  const upd = () => { $('#vol-value').textContent = v.value + '%'; v.style.setProperty('--fill', v.value + '%'); };
  upd();
  v.oninput = () => { upd(); Sound.setVolume(v.value / 100); Sound.tick(); };
  v.onchange = () => save({ volume: +v.value });
}

/* ---------------- stats + quick join on Home ---------------- */
let modCount = 0;
function renderStats(s) {
  $('#st-time').textContent = fmtTime(s.totalMs);
  $('#st-sessions').textContent = s.sessions;
  $('#st-last').textContent = ago(s.lastPlayed);
  $('#st-mods').textContent = modCount;
}

async function renderQuick() {
  const el = $('#quick');
  const list = (await api.servers.list()).slice(0, 4);
  if (!list.length) { el.innerHTML = ''; return; }
  el.innerHTML = '<span class="quick-label">Quick join</span>' + list.map((s) => `<button class="quick-btn" data-addr="${esc(s.address)}"><span class="dot"></span>${esc(s.name)}</button>`).join('');
  $$('.quick-btn', el).forEach((b) => b.addEventListener('click', () => joinServer(b.dataset.addr)));
}

async function joinServer(address) {
  if (state !== 'idle') { toast('The game is already running.'); return; }
  if (current()?.type !== 'msa') {
    // No Microsoft sign-in in Ember: use the official launcher. Saved servers are added to the
    // in-game Multiplayer list, so the player picks the server there.
    toast('Opening the official launcher. Your saved servers are in Multiplayer.');
    playOfficial();
    return;
  }
  go('home');
  setState('busy');
  label.textContent = 'PREPARING';
  Mascot.say(LINES[settings.theme].play);
  try { await api.game.play(address); } catch (err) { setState('idle'); toast(err.message, 'error'); }
}

/* ---------------- mods ---------------- */
const modState = { type: 'mod', query: '', offset: 0, total: 0, busy: new Set(), timer: null };

function modCard(m, i) {
  const busy = modState.busy.has(m.id);
  return `<article class="mod-card" style="animation-delay:${(i % 24) * 30}ms" data-id="${m.id}">
    ${m.icon ? `<img class="mod-icon" src="${esc(m.icon)}" alt="" loading="lazy">` : letterIcon(m.title)}
    <div class="mod-body">
      <div class="mod-title"><b>${esc(m.title)}</b><small>by ${esc(m.author)}</small></div>
      <p>${esc(m.description)}</p>
      <div class="mod-meta"><span>⬇ ${fmtNum(m.downloads)}</span><span>♥ ${fmtNum(m.follows)}</span>${m.categories.slice(0, 2).map((c) => `<span class="tagchip">${esc(c)}</span>`).join('')}</div>
    </div>
    <div class="mod-actions"><button class="btn view-mod">View</button><button class="btn ${m.installed ? 'done' : 'primary'} install" ${m.installed || busy ? 'disabled' : ''}>${busy ? '<span class="mini-spin"></span>' : m.core ? '✓ Included' : m.installed ? '✓ Installed' : 'Install'}</button></div>
  </article>`;
}

async function searchMods(append = false) {
  const grid = $('#mod-results');
  if (!append) { modState.offset = 0; grid.innerHTML = Array.from({ length: 8 }, () => '<div class="mod-card skeleton"></div>').join(''); }
  try {
    const r = await api.mods.search({ query: modState.query, type: modState.type, offset: modState.offset });
    modState.total = r.total;
    const html = r.hits.map((m, i) => modCard(m, i)).join('');
    if (append) grid.insertAdjacentHTML('beforeend', html); else grid.innerHTML = html || '<div class="empty">Nothing found for this version yet. Try another search.</div>';
    modState.offset += r.hits.length;
    $('#mod-more').hidden = modState.offset >= modState.total;
    $$('.mod-card:not([data-wired])', grid).forEach((card) => {
      card.dataset.wired = 1;
      const hit = r.hits.find((h) => h.id === card.dataset.id);
      $('.install', card)?.addEventListener('click', () => installMod(hit, card));
      $('.view-mod', card)?.addEventListener('click', () => viewMod(hit.id));
    });
  } catch (e) {
    grid.innerHTML = `<div class="empty">Couldn't reach Modrinth. ${esc(e.message)}</div>`;
  }
}

let modDetailRequest = 0;
const modTypeName = (type) => type === 'shader' ? 'Shader' : type === 'resourcepack' ? 'Resource pack' : 'Mod';
function modDetailMeta(label, value) {
  return value ? `<div><small>${esc(label)}</small><b>${esc(value)}</b></div>` : '';
}
// Links in project descriptions open in the normal browser (the sandboxed frame can only ask for a popup,
// which the main process hands to the system browser). Relative links point at Modrinth.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    const href = node.getAttribute('href') || '';
    let url = null;
    try { url = new URL(href, 'https://modrinth.com/'); } catch { /* invalid */ }
    if (!href || href.startsWith('#') || !url || !/^https?:$/.test(url.protocol)) node.removeAttribute('href');
    else { node.setAttribute('href', url.href); node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener noreferrer'); node.setAttribute('title', url.href); }
  }
  if (node.tagName === 'IMG') {
    const src = node.getAttribute('src') || '';
    if (/^http:\/\//i.test(src)) node.setAttribute('src', 'https://' + src.slice(7));
    node.setAttribute('loading', 'lazy');
    node.setAttribute('referrerpolicy', 'no-referrer');
  }
});
function renderModBody(body) {
  const content = DOMPurify.sanitize(marked.parse(body || ''), {
    USE_PROFILES: { html: true },
    ADD_TAGS: ['style'],
    FORBID_TAGS: ['form', 'input', 'button', 'textarea', 'select'],
  });
  const text = getComputedStyle(document.body).getPropertyValue('--text').trim();
  const muted = getComputedStyle(document.body).getPropertyValue('--muted').trim();
  const accent = getComputedStyle(document.body).getPropertyValue('--accent-2').trim();
  $('#mod-detail-body').srcdoc = `<!doctype html>
    <html><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src 'none'; connect-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
    <style>
      body { margin: 0; color: ${text}; font: 13px/1.65 system-ui, sans-serif; overflow-wrap: anywhere; }
      h1, h2, h3, h4 { line-height: 1.25; margin: 1.1em 0 .45em; }
      p, ul, ol, blockquote, pre, table { margin: .7em 0; }
      a { color: ${accent}; }
      img { max-width: 100%; height: auto; border-radius: 6px; }
      a img { vertical-align: middle; }
      a:hover { text-decoration: underline; }
      iframe { display: none; }
      pre, code { font-family: Consolas, monospace; }
      pre { overflow: auto; padding: 12px; border-radius: 8px; background: rgba(0,0,0,.2); }
      blockquote { margin-left: 0; padding-left: 12px; border-left: 3px solid ${accent}; color: ${muted}; }
      table { width: 100%; border-collapse: collapse; }
      th, td { padding: 6px 9px; border: 1px solid rgba(127,127,127,.35); text-align: left; }
    </style></head><body>${content}</body></html>`;
}
function closeModDetails() {
  ++modDetailRequest;
  $('#mod-detail-modal').hidden = true;
  $('#mod-detail-body').srcdoc = '';
}
async function viewMod(id) {
  const modal = $('#mod-detail-modal');
  const request = ++modDetailRequest;
  modal.hidden = false;
  $('#mod-detail-type').textContent = 'Loading project…';
  $('#mod-detail-title').textContent = '';
  $('#mod-detail-author').textContent = '';
  $('#mod-detail-meta').innerHTML = '';
  $('#mod-detail-summary').textContent = '';
  $('#mod-detail-body').textContent = '';
  $('#mod-detail-icon').innerHTML = '<span class="mini-spin"></span>';
  try {
    const project = await api.mods.view(id);
    if (request !== modDetailRequest) return;
    $('#mod-detail-type').textContent = modTypeName(project.projectType);
    modDetailUrl = `https://modrinth.com/${project.projectType || 'mod'}/${project.slug || project.id}`;
    $('#mod-detail-title').textContent = project.title;
    $('#mod-detail-author').textContent = `by ${project.author || 'Unknown author'}`;
    $('#mod-detail-icon').innerHTML = project.icon
      ? `<img src="${esc(project.icon)}" alt="">`
      : letterIcon(project.title);
    const updated = project.updated ? new Date(project.updated).toLocaleDateString() : '';
    const categories = project.categories.slice(0, 5).join(', ');
    const compatibility = project.gameVersions.slice(0, 5).join(', ')
      + (project.gameVersions.length > 5 ? ` + ${project.gameVersions.length - 5} more` : '');
    $('#mod-detail-meta').innerHTML = [
      modDetailMeta('Downloads', fmtNum(project.downloads)),
      modDetailMeta('Followers', fmtNum(project.followers)),
      modDetailMeta('License', project.license),
      modDetailMeta('Categories', categories),
      modDetailMeta('Minecraft versions', compatibility),
      modDetailMeta('Client-side', project.clientSide),
      modDetailMeta('Server-side', project.serverSide),
      modDetailMeta('Updated', updated),
    ].join('');
    $('#mod-detail-summary').textContent = project.description || '';
    renderModBody(project.body || project.description || 'No extended description provided.');
  } catch (error) {
    if (request !== modDetailRequest) return;
    $('#mod-detail-type').textContent = 'Unable to load project';
    renderModBody(error.message);
    toast(`Couldn't load project details: ${error.message}`, 'error');
  }
}

async function installMod(m, card) {
  modState.busy.add(m.id);
  const btn = $('.install', card);
  btn.disabled = true; btn.innerHTML = '<span class="mini-spin"></span>';
  try {
    await api.mods.install(m.id);
    m.installed = true;
    btn.className = 'btn done install'; btn.textContent = '✓ Installed';
    card.classList.add('just-installed');
    const r = btn.getBoundingClientRect();
    Embers.burst(r.left + r.width / 2, r.top + r.height / 2, 24);
    toast(`${m.title} installed`, 'ok');
    Mascot.say(['Ooh, new toy!', 'Nice pick!', 'Installed! ✨'][Math.floor(Math.random() * 3)]);
    refreshInstalled();
  } catch (e) {
    btn.disabled = false; btn.textContent = 'Install';
    toast(`${m.title}: ${e.message}`, 'error');
  } finally { modState.busy.delete(m.id); }
}

async function refreshInstalled() {
  const list = await api.mods.list();
  modCount = list.filter((m) => !m.core).length;
  $('#inst-count').textContent = list.length;
  $('#st-mods').textContent = modCount;
  const el = $('#installed-list');
  el.innerHTML = list.map((m, i) => `
    <div class="inst ${m.enabled ? '' : 'off'}" style="animation-delay:${i * 30}ms" data-id="${esc(m.id)}">
      ${m.icon ? `<img class="mod-icon small" src="${esc(m.icon)}" alt="">` : letterIcon(m.title).replace('mod-icon', 'mod-icon small')}
      <div class="info"><b>${esc(m.title)}</b><small>${m.core ? 'Part of Ember' : esc(m.type === 'mod' ? 'Mod' : m.type === 'shader' ? 'Shader' : 'Resource pack')}${m.version ? ' · ' + esc(m.version) : ''}${m.manual ? ' · added by hand' : ''}</small></div>
      ${m.core ? '<span class="badge">Core</span>' : `${!m.manual ? '<button class="btn view-mod">View</button>' : ''}<label class="toggle"><input type="checkbox" ${m.enabled ? 'checked' : ''}><span class="track"><span class="knob"></span></span></label><button class="btn danger rm">Remove</button>`}
    </div>`).join('') || '<div class="empty">Nothing installed yet.</div>';
  $$('.inst', el).forEach((row) => {
    const id = row.dataset.id;
    $('.view-mod', row)?.addEventListener('click', () => viewMod(id));
    $('input', row)?.addEventListener('change', async (e) => { try { await api.mods.enable(id, e.target.checked); row.classList.toggle('off', !e.target.checked); } catch (err) { toast(err.message, 'error'); } });
    $('.rm', row)?.addEventListener('click', () => {
      row.classList.add('leaving');
      row.addEventListener('animationend', async () => { await api.mods.remove(id); refreshInstalled(); if (!$('#mod-browse').hidden) searchMods(); }, { once: true });
    });
  });
}

$$('#mod-tabs button').forEach((b) => b.addEventListener('click', () => {
  $$('#mod-tabs button').forEach((x) => x.classList.toggle('on', x === b));
  const inst = b.dataset.mtab === 'installed';
  $('#mod-browse').hidden = inst; $('#mod-installed').hidden = !inst;
  if (inst) refreshInstalled();
}));
$$('#mod-type button').forEach((b) => b.addEventListener('click', () => {
  $$('#mod-type button').forEach((x) => x.classList.toggle('on', x === b));
  modState.type = b.dataset.type;
  $('#mod-q').placeholder = `Search ${b.textContent.toLowerCase()}…`;
  searchMods();
}));
$('#mod-q').addEventListener('input', (e) => {
  clearTimeout(modState.timer);
  modState.timer = setTimeout(() => { modState.query = e.target.value.trim(); searchMods(); }, 300);
});
$('#mod-more').addEventListener('click', () => searchMods(true));

/* ---------------- servers ---------------- */
async function renderServers() {
  const list = await api.servers.list();
  const authenticated = current()?.type === 'msa';
  const el = $('#server-list');
  el.innerHTML = list.map((s, i) => `
    <div class="server" style="animation-delay:${i * 40}ms" data-id="${s.id}" data-addr="${esc(s.address)}">
      <div class="srv-icon"><div class="mini-spin"></div></div>
      <div class="info"><b>${esc(s.name)}</b><small class="addr">${esc(s.address)}</small><div class="motd">${authenticated ? 'Checking…' : 'Sign in to view server status'}</div></div>
      <div class="srv-stat"><span class="pill">${authenticated ? '…' : 'Sign in required'}</span></div>
      <button class="btn primary join" ${authenticated ? '' : 'disabled'}>Join</button>
      <button class="btn danger rm" title="Remove">✕</button>
    </div>`).join('') || '<div class="empty">No servers yet. Add one above.</div>';
  let accessErrorNotified = false;
  $$('.server', el).forEach(async (row) => {
    $('.join', row).addEventListener('click', () => joinServer(row.dataset.addr));
    $('.rm', row).addEventListener('click', () => {
      row.classList.add('leaving');
      row.addEventListener('animationend', async () => { await api.servers.remove(row.dataset.id); renderServers(); renderQuick(); }, { once: true });
    });
    if (!authenticated) {
      $('.srv-icon', row).innerHTML = `<div class="mod-icon letter">${esc(row.querySelector('b').textContent[0] || '?')}</div>`;
      return;
    }
    const st = await api.servers.ping(row.dataset.addr).catch((error) => {
      if (!accessErrorNotified) { toast(error.message, 'error'); accessErrorNotified = true; }
      return { online: false };
    });
    if (st.favicon) {
      // Server-supplied data: set it as a property, never as HTML.
      const img = document.createElement('img');
      img.alt = '';
      img.src = st.favicon;
      $('.srv-icon', row).replaceChildren(img);
    } else {
      $('.srv-icon', row).innerHTML = `<div class="mod-icon letter">${esc(row.querySelector('b').textContent[0] || '?')}</div>`;
    }
    $('.motd', row).textContent = st.online ? (st.motd || st.version) : 'Offline or unreachable';
    $('.srv-stat', row).innerHTML = st.online
      ? `<span class="pill on">${fmtNum(st.players)} / ${fmtNum(st.max)}</span><small>${st.latency != null ? st.latency + ' ms' : ''}</small>`
      : '<span class="pill">offline</span>';
  });
}
$('#server-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api.servers.add($('#srv-name').value, $('#srv-addr').value);
    $('#srv-name').value = ''; $('#srv-addr').value = '';
    toast('Server added', 'ok');
    renderServers(); renderQuick();
  } catch (err) {
    const i = $('#srv-addr'); i.classList.remove('shake'); void i.offsetWidth; i.classList.add('shake');
    toast(err.message, 'error');
  }
});

/* ---------------- gallery ---------------- */
let lbName = null;
async function renderGallery() {
  const el = $('#gallery');
  const shots = await api.shots.list();
  if (!shots.length) { el.innerHTML = '<div class="empty">No screenshots yet. Press F2 in game. 📸</div>'; return; }
  el.innerHTML = shots.map((s, i) => `<button class="shot" style="animation-delay:${i * 25}ms" data-name="${esc(s.name)}"><div class="shot-img"></div><small>${esc(new Date(s.time).toLocaleString())}</small></button>`).join('');
  const io = new IntersectionObserver((entries) => entries.forEach(async (en) => {
    if (!en.isIntersecting) return;
    io.unobserve(en.target);
    const src = await api.shots.data(en.target.dataset.name).catch(() => null);
    if (src) { en.target.querySelector('.shot-img').style.backgroundImage = `url("${src}")`; en.target.classList.add('loaded'); en.target.dataset.src = src; }
  }), { root: $('.page[data-page=gallery]') });
  $$('.shot', el).forEach((b) => {
    io.observe(b);
    b.addEventListener('click', () => openShot(b.dataset.name));
  });
}
/** Opens a screenshot in the viewer, loading it first if the thumbnail isn't there yet. */
async function openShot(name) {
  if (!name) return;
  const b = $('.shot').find((x) => x.dataset.name === name);
  const src = b?.dataset.src || await api.shots.data(name).catch(() => null);
  if (!src) { toast('Could not open that screenshot.', 'error'); return; }
  if (b) b.dataset.src = src;
  lbName = name; $('#lb-img').src = src; $('#lb-name').textContent = name; $('#lightbox').hidden = false;
}
function stepShot(dir) {
  const names = $('.shot').map((x) => x.dataset.name);
  const i = names.indexOf(lbName);
  if (i >= 0 && names.length > 1) openShot(names[(i + dir + names.length) % names.length]);
}
$('#lb-close').addEventListener('click', () => { $('#lightbox').hidden = true; });
$('#lightbox').addEventListener('click', (e) => { if (e.target.id === 'lightbox') $('#lightbox').hidden = true; });
$('#mod-detail-close').addEventListener('click', closeModDetails);
let modDetailUrl = '';
$('#mod-detail-open').addEventListener('click', () => { if (modDetailUrl) api.open.url(modDetailUrl); });
$('#mod-detail-modal').addEventListener('click', (e) => { if (e.target.id === 'mod-detail-modal') closeModDetails(); });
$('#lb-del').addEventListener('click', async () => { await api.shots.remove(lbName); $('#lightbox').hidden = true; toast('Moved to trash'); renderGallery(); });
$('#shots-refresh').addEventListener('click', renderGallery);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { $('#lightbox').hidden = true; closeModDetails(); }
  if (!$('#lightbox').hidden && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) stepShot(e.key === 'ArrowLeft' ? -1 : 1);
  if (e.ctrlKey && e.key.toLowerCase() === 'f' && $('.page.active')?.dataset.page === 'console') { e.preventDefault(); $('#log-filter').focus(); }
});

/* ---------------- page hooks + keyboard shortcuts ---------------- */
const loaded = new Set();
$$('.nav').forEach((b) => b.addEventListener('click', () => {
  const p = b.dataset.page;
  if (p === 'mods' && !loaded.has(p)) { searchMods(); refreshInstalled(); }
  if (p === 'servers') renderServers();
  if (p === 'gallery') renderGallery();
  loaded.add(p);
}));
addEventListener('keydown', (e) => {
  if (e.target.matches('input')) return;
  if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); $('#play').click(); }
  const pages = $$('.nav').map((n) => n.dataset.page);
  if (e.ctrlKey && /^[1-9]$/.test(e.key) && pages[e.key - 1]) $(`.nav[data-page="${pages[e.key - 1]}"]`).click();
});

/* ---------------- boot ---------------- */
(async () => {
  for (let i = 0; i < 50 && !settings.minecraftVersion; i++) await new Promise((r) => setTimeout(r, 40));
  initSoundSettings();
  refreshInstalled().catch(() => {});
  renderStats(await api.stats());
  renderQuick();
})();

/* ---------------- updates ---------------- */
function renderUpdate(u) {
  if (!u) return;
  $('#upd-version').textContent = 'v' + u.version;
  const text = {
    dev: 'Updates are off in development builds.',
    idle: 'Not checked yet.',
    checking: 'Checking for updates…',
    current: "You're on the latest version.",
    available: `Version ${u.latest} is available. The portable exe can't update itself.`,
    downloading: `Downloading version ${u.latest}… ${u.percent}%`,
    ready: `Version ${u.latest} is ready.`,
    error: "Couldn't check for updates. " + (u.error || ''),
  }[u.status] || '';
  $('#upd-text').textContent = text;
  $('#upd-install').hidden = !(u.status === 'ready' || u.status === 'available');
  $('#upd-install').textContent = u.status === 'available' ? 'Download' : 'Restart and update';
  $('#upd-check').disabled = ['dev', 'checking', 'downloading', 'ready'].includes(u.status);
}
let updateToastShown = false;
api.update.onChange((u) => {
  renderUpdate(u);
  if (u.status === 'ready' && !updateToastShown) { updateToastShown = true; toast(`Ember Launcher ${u.latest} is ready. Restart to update (Settings).`); }
});
$('#upd-check').addEventListener('click', () => api.update.check().then(renderUpdate).catch((e) => toast(e.message, 'error')));
$('#upd-install').addEventListener('click', async () => {
  const u = await api.update.status();
  if (u.status === 'available') api.update.releases();
  else api.update.install().catch((e) => toast(e.message, 'error'));
});
api.update.status().then(renderUpdate);
$$('[data-folder]').forEach((b) => b.addEventListener('click', () => api.open.folder(b.dataset.folder)));

/* ---------------- profiles (version + loader per profile) ---------------- */
const LOADER_NAMES = { fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', neoforge: 'NeoForge', vanilla: 'Vanilla' };
async function renderProfiles() {
  const data = await api.profiles.list();
  const sel = $('#profile-select');
  sel.innerHTML = '';
  for (const p of data.list) {
    const o = document.createElement('option');
    o.value = p.id;
    o.textContent = `${p.name} · ${p.mcVersion} ${LOADER_NAMES[p.loader] || ''}`;
    o.selected = p.id === data.selected;
    sel.append(o);
  }
  const p = data.list.find((x) => x.id === data.selected);
  $('#profile-tag').textContent = `Minecraft ${p.mcVersion} · ${LOADER_NAMES[p.loader]}${p.ember ? ' · Ember 1.0' : ''}`;
  $('#profile-delete').hidden = p.id === 'ember';
  settings = await api.settings.get();
}
async function afterProfileChange() {
  await renderProfiles();
  refreshInstalled().catch(() => {});
  renderGallery().catch(() => {});
  renderStats?.(await api.stats());
}
$('#profile-select').addEventListener('change', async (e) => {
  try { await api.profiles.select(e.target.value); } catch (err) { toast(err.message, 'error'); }
  afterProfileChange();
});
$('#profile-new').addEventListener('click', async () => {
  $('#profile-modal').hidden = false;
  $('#np-name').focus();
  const vs = $('#np-version');
  try {
    const list = await api.profiles.versions();
    vs.innerHTML = list.map((v) => `<option>${esc(v)}</option>`).join('');
  } catch (err) { vs.innerHTML = '<option value="">Could not load versions</option>'; toast(err.message, 'error'); }
});
$('#np-cancel').addEventListener('click', () => { $('#profile-modal').hidden = true; });
$('#np-create').addEventListener('click', async () => {
  const btn = $('#np-create');
  btn.disabled = true;
  try {
    await api.profiles.create({ name: $('#np-name').value, mcVersion: $('#np-version').value, loader: $('#np-loader').value });
    $('#profile-modal').hidden = true;
    $('#np-name').value = '';
    toast('Profile created. Press Play to install it.', 'ok');
    afterProfileChange();
  } catch (err) { toast(err.message, 'error'); }
  btn.disabled = false;
});
$('#profile-delete').addEventListener('click', async () => {
  const id = $('#profile-select').value;
  if (!confirm('Remove this profile from the list? Its worlds and mods stay on disk (Settings → Folders).')) return;
  try { await api.profiles.remove(id, false); } catch (err) { toast(err.message, 'error'); }
  afterProfileChange();
});
renderProfiles().catch(() => {});

/* ---------------- other Minecraft games (Bedrock, Dungeons, ...) ---------------- */
api.games.list().then((list) => {
  const box = $('#home-games');
  for (const g of list) {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = g.name.replace(/^Minecraft for Windows$/, 'Bedrock Edition');
    b.title = 'Start ' + g.name + ' (Ember features are Java-only)';
    b.addEventListener('click', async () => {
      try { const name = await api.games.play(g.appId); toast(`Starting ${name}.`, 'ok'); } catch (err) { toast(err.message, 'error'); }
    });
    box.append(b);
  }
}).catch(() => {});
