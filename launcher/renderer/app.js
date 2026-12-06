/* Ember Launcher UI */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const api = window.ember;

const HEADLINES = { fire: ['Play with', 'warmth.'], ice: ['Play it', 'cool.'], kawaii: ['Play with', 'love.'] };
const THEMES = { fire: ['#ff7a2e', '#ffc15e'], ice: ['#2f9bff', '#7fe0ff'], kawaii: ['#ff5fa2', '#ffb0d0'] };
const MODULES = ['FPS', 'CPS', 'Coordinates', 'Direction', 'Ping', 'Speed', 'Clock', 'Memory', 'Biome', 'Server',
  'Keystrokes', 'Potion Effects', 'Armor Status'];

let settings = {};
let accounts = { selected: null, list: [] };
let state = 'idle'; // idle | busy | waiting | running

/* ---------------- themed particles: embers / snowflakes / hearts ---------------- */
const Embers = (() => {
  const c = $('#embers'), g = c.getContext('2d');
  let w = innerWidth, h = innerHeight, dpr = 1, parts = [], on = true, burstQueue = [], theme = 'fire';
  const rgb = () => getComputedStyle(document.body).getPropertyValue('--accent-rgb').trim() || '255,122,46';
  function resize() {
    dpr = devicePixelRatio || 1; w = innerWidth; h = innerHeight;
    c.width = w * dpr; c.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  const falls = () => theme === 'ice';
  const spawn = (x, y, burst = false) => {
    const f = falls() && !burst;
    return {
      x: x ?? Math.random() * w, y: y ?? (f ? -12 : h + 12),
      r: theme === 'fire' ? Math.random() * 2.2 + .6 : Math.random() * 4 + 3,
      vx: burst ? (Math.random() - .5) * 7 : (Math.random() - .5) * .3,
      vy: burst ? -(Math.random() * 5 + 2) : f ? Math.random() * .6 + .35 : -(Math.random() * .6 + .25),
      rot: Math.random() * 6.28, vr: (Math.random() - .5) * .03,
      life: 0, max: burst ? 60 + Math.random() * 50 : 420 + Math.random() * 360,
      phase: Math.random() * 6.28, burst, kind: theme === 'kawaii' ? (Math.random() < .7 ? 'heart' : 'spark') : theme,
    };
  };
  const seed = () => { parts = []; for (let i = 0; i < 60; i++) { const p = spawn(); p.y = Math.random() * h; p.life = Math.random() * 300; parts.push(p); } };
  seed();

  function heart(x, y, r) {
    g.beginPath(); g.moveTo(x, y + r * .35);
    g.bezierCurveTo(x - r * 1.2, y - r * .5, x - r * .5, y - r * 1.3, x, y - r * .45);
    g.bezierCurveTo(x + r * .5, y - r * 1.3, x + r * 1.2, y - r * .5, x, y + r * .35);
    g.fill();
  }
  function flake(p, a) {
    g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
    g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = 1.3; g.lineCap = 'round';
    g.shadowColor = `rgba(${rgb()},${a})`; g.shadowBlur = 6;
    for (let i = 0; i < 6; i++) {
      g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, p.r);
      g.moveTo(0, p.r * .55); g.lineTo(p.r * .28, p.r * .8); g.moveTo(0, p.r * .55); g.lineTo(-p.r * .28, p.r * .8); g.stroke();
    }
    g.restore();
  }
  function frame() {
    g.clearRect(0, 0, w, h);
    const col = rgb();
    parts.push(...burstQueue.splice(0));
    if (on && parts.filter((p) => !p.burst).length < (theme === 'fire' ? 70 : 45)) parts.push(spawn());
    for (const p of parts) {
      p.life++; p.phase += .03; p.rot += p.vr;
      p.x += p.vx + Math.sin(p.phase) * (theme === 'ice' ? .45 : .25); p.y += p.vy;
      if (p.burst) { p.vy += .08; p.vx *= .98; }
      const t = p.life / p.max, a = Math.max(0, Math.sin(Math.PI * Math.min(1, t)) * (.65 + Math.sin(p.phase * 3) * .25));
      if (p.kind === 'fire') {
        g.globalCompositeOperation = 'lighter';
        const grad = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 5);
        grad.addColorStop(0, `rgba(255,236,200,${a})`); grad.addColorStop(.25, `rgba(${col},${a * .8})`); grad.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = grad; g.beginPath(); g.arc(p.x, p.y, p.r * 5, 0, 6.28); g.fill();
      } else if (p.kind === 'ice') {
        g.globalCompositeOperation = 'source-over'; flake(p, a);
      } else if (p.kind === 'heart') {
        g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgba(${col},${a * .55})`; heart(p.x, p.y, p.r);
      } else {
        g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgba(255,170,210,${a})`;
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillRect(-p.r / 4, -p.r, p.r / 2, p.r * 2); g.fillRect(-p.r, -p.r / 4, p.r * 2, p.r / 2); g.restore();
      }
    }
    parts = parts.filter((p) => p.life < p.max && p.y > -30 && p.y < h + 30 && (on || p.burst));
    requestAnimationFrame(frame);
  }
  addEventListener('resize', resize); frame();
  return {
    set(v) { on = v; document.body.classList.toggle('calm', !v); },
    theme(t) { theme = t; seed(); },
    burst(x, y, n = 46) { for (let i = 0; i < n; i++) burstQueue.push(spawn(x, y, true)); },
  };
})();

/* ---------------- toasts ---------------- */
function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => { t.classList.add('out'); t.addEventListener('animationend', () => t.remove()); }, kind === 'error' ? 6500 : 3500);
}
const tryRun = async (fn) => { try { return await fn(); } catch (e) { toast(e.message, 'error'); throw e; } };

/* ---------------- navigation ---------------- */
function indexStagger(page) { $$('.stagger', page).forEach((el, i) => el.style.setProperty('--i', i)); }
function go(name) {
  const btn = $(`.nav[data-page="${name}"]`);
  $$('.nav').forEach((b) => b.classList.toggle('active', b === btn));
  $('.rail-pill').style.transform = `translateY(${btn.offsetTop - 14}px)`;
  $$('.page').forEach((p) => {
    const on = p.dataset.page === name;
    if (on && !p.classList.contains('active')) { indexStagger(p); p.classList.remove('active'); void p.offsetWidth; }
    p.classList.toggle('active', on);
  });
}
$$('.nav').forEach((b) => b.addEventListener('click', () => {
  go(b.dataset.page);
  b.classList.remove('wiggle'); void b.offsetWidth; b.classList.add('wiggle');
}));
$('#chip').addEventListener('click', () => go('accounts'));

/* ---------------- window ---------------- */
$$('[data-win]').forEach((b) => b.addEventListener('click', () => api.win[b.dataset.win]()));

/* ---------------- avatars ---------------- */
const skinCache = new Map();
async function drawAvatar(canvas, acc) {
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, 8, 8);
  if (acc?.skinUrl) {
    try {
      if (!skinCache.has(acc.skinUrl)) skinCache.set(acc.skinUrl, await api.skin(acc.skinUrl));
      const img = new Image();
      img.src = skinCache.get(acc.skinUrl);
      await img.decode();
      g.drawImage(img, 8, 8, 8, 8, 0, 0, 8, 8);   // face
      g.drawImage(img, 40, 8, 8, 8, 0, 0, 8, 8);  // hat layer
      return;
    } catch { /* fall through to generated avatar */ }
  }
  // Generated pixel avatar seeded from the name.
  const name = acc?.name || '?';
  let seed = [...name].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const [a1, a2] = THEMES[settings.theme] || THEMES.fire;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
    const v = rnd();
    g.fillStyle = v < .45 ? a1 : v < .75 ? a2 : '#2a2230';
    g.fillRect(x, y, 1, 1); g.fillRect(7 - x, y, 1, 1);
  }
}

/* ---------------- accounts ---------------- */
function current() { return accounts.list.find((a) => a.id === accounts.selected); }

function renderAccounts() {
  const acc = current();
  $('#who-name').textContent = acc ? acc.name : 'Official launcher';
  $('#who-type').textContent = acc ? 'Microsoft account' : 'Play opens Mojang’s launcher with Ember';
  $$('.who .avatar, #chip .avatar').forEach((c) => drawAvatar(c, acc));

  const list = $('#account-list');
  list.innerHTML = '';
  if (!accounts.list.length) {
    list.innerHTML = '<div class="empty">No Microsoft account in Ember. That’s fine: Play uses the official launcher, where you’re already signed in.</div>';
    return;
  }
  accounts.list.forEach((a, i) => {
    const el = document.createElement('div');
    el.className = 'account' + (a.id === accounts.selected ? ' selected' : '');
    el.style.animationDelay = i * 50 + 'ms';
    el.innerHTML = `<canvas class="avatar" width="8" height="8"></canvas>
      <div class="info"><b></b><small>Microsoft</small></div>
      ${a.id === accounts.selected ? '<span class="badge active">Active</span>' : '<button class="btn use">Use</button>'}
      <button class="btn danger rm">Remove</button>`;
    $('b', el).textContent = a.name;
    drawAvatar($('canvas', el), a);
    $('.use', el)?.addEventListener('click', async () => { accounts = await api.accounts.select(a.id); renderAccounts(); toast(`Playing as ${a.name}`, 'ok'); Mascot.cheer(); });
    $('.rm', el).addEventListener('click', () => {
      el.classList.add('leaving');
      el.addEventListener('animationend', async () => {
        accounts = await api.accounts.remove(a.id);
        renderAccounts();
        renderQuick();
        if ($('.page[data-page="servers"]').classList.contains('active')) renderServers();
      }, { once: true });
    });
    list.append(el);
  });
}

$('#ms-login').addEventListener('click', async () => {
  let flow;
  try { flow = await api.accounts.msStart(); } catch (e) { toast(e.message, 'error'); return; }
  const modal = $('#ms-modal');
  $('#ms-code').textContent = flow.userCode;
  modal.hidden = false;
  $('#ms-code').onclick = () => { navigator.clipboard.writeText(flow.userCode); toast('Code copied'); };
  $('#ms-open').onclick = () => { navigator.clipboard.writeText(flow.userCode); api.open.login(flow.verificationUri); };
  $('#ms-cancel').onclick = () => { api.accounts.msCancel(); modal.hidden = true; };
  try {
    accounts = await api.accounts.msFinish(flow.deviceCode, flow.interval);
    renderAccounts();
    renderQuick();
    if ($('.page[data-page="servers"]').classList.contains('active')) renderServers();
    toast(`Signed in as ${current().name}`, 'ok');
  } catch (e) {
    if (!/cancelled/i.test(e.message)) toast(e.message, 'error');
  } finally { modal.hidden = true; }
});

/* ---------------- settings ---------------- */
function applyTheme(name, origin) {
  if (!THEMES[name]) name = 'fire';
  const swap = () => {
    document.body.dataset.theme = name;
    const [ha, hb] = HEADLINES[name];
    $('#headline-a').textContent = ha;
    const word = $('#headline-b'); word.textContent = hb; word.style.animation = 'none'; void word.offsetWidth; word.style.animation = '';
    Embers.theme(name);
    $$('[data-theme]').forEach((el) => el !== document.body && el.classList.toggle('on', el.dataset.theme === name));
    renderAccounts();
  };
  if (!origin || !document.startViewTransition || !settings.animations) return swap();
  // Circular reveal that grows from where you clicked.
  const { x, y } = origin, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const vt = document.startViewTransition(swap);
  vt.finished.catch(() => {});
  vt.ready.then(() => {
    document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)', pseudoElement: '::view-transition-new(root)' });
  }).catch(() => {});
}
function pickTheme(name, e) {
  if (name === settings.theme) return;
  settings.theme = name;
  save({ theme: name });
  applyTheme(name, e && { x: e.clientX, y: e.clientY });
  Mascot.say(LINES[name].hello);
}
$$('#theme-switch button, .theme-card').forEach((b) => b.addEventListener('click', (e) => pickTheme(b.dataset.theme, e)));

function renderSettings() {
  const mem = $('#memory');
  mem.value = settings.memoryMb;
  const updateMem = () => {
    $('#mem-value').textContent = (mem.value / 1024).toFixed(mem.value % 1024 ? 1 : 0) + ' GB';
    mem.style.setProperty('--fill', ((mem.value - mem.min) / (mem.max - mem.min)) * 100 + '%');
  };
  updateMem();
  mem.oninput = updateMem;
  mem.onchange = () => save({ memoryMb: +mem.value });
  for (const k of ['width', 'height']) { $('#' + k).value = settings[k]; $('#' + k).onchange = (e) => save({ [k]: Math.max(320, +e.target.value || 0) }); }
  for (const k of ['jvmArgs', 'azureClientId']) { $('#' + k).value = settings[k]; $('#' + k).onchange = (e) => save({ [k]: e.target.value.trim() }); }
  for (const k of ['fullscreen', 'closeOnLaunch', 'animations']) {
    $('#' + k).checked = !!settings[k];
    $('#' + k).onchange = (e) => { save({ [k]: e.target.checked }); if (k === 'animations') Embers.set(e.target.checked); };
  }
  const mc = $('#mcver'); if (mc) mc.textContent = settings.minecraftVersion;
}
async function save(patch) { settings = await tryRun(() => api.settings.set(patch)); }
$$('[data-url]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); api.open.url(a.dataset.url); }));
$$('[data-open]').forEach((b) => b.addEventListener('click', () => api.open.folder(b.dataset.open)));

/* ---------------- mascot ---------------- */
const LINES = {
  fire: { hello: 'Toasty! 🔥', pokes: ['Hehe, that tickles!', 'Stay warm out there!', "Let's light it up!", 'I run on hot cocoa ☕', 'Psst… press Play!'],
    play: "Ready? Let's go!", launch: 'Have fun!! 🔥', back: 'Welcome back!', hover: 'Ooh, ooh, click it!' },
  ice: { hello: 'So chilly ❄️', pokes: ['Brrr… hi!', 'Stay cool~', "Don't melt me!", 'Snow day! ⛄', 'Psst… press Play!'],
    play: 'Cool cool cool!', launch: 'Have an ice day! ❄️', back: "You're back! Brrr~", hover: 'Click it! Click it!' },
  kawaii: { hello: 'Yay, pink! 🎀', pokes: ['Hiii~ 💗', "You're doing amazing!", '*happy bunny noises*', 'Sparkle time ✨', 'Psst… press Play!'],
    play: "Eee, let's play!", launch: 'Have the cutest time! 💗', back: 'Missed you~!', hover: 'Pleeease click it~' },
};
const Mascot = (() => {
  const el = $('#mascot'), bubble = $('#bubble');
  let hideTimer, poke = 0;
  addEventListener('mousemove', (e) => {
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height * .6;
    const dx = e.clientX - cx, dy = e.clientY - cy, d = Math.hypot(dx, dy) || 1, m = Math.min(3.2, d / 60);
    for (const p of $$('.pupil', el)) p.setAttribute('transform', `translate(${(dx / d) * m} ${(dy / d) * m})`);
  });
  (function blink() {
    el.classList.add('blink');
    setTimeout(() => el.classList.remove('blink'), 140);
    setTimeout(blink, 2200 + Math.random() * 3800);
  })();
  const anim = (cls, ms) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); };
  function say(text, ms = 2600) {
    bubble.textContent = text; bubble.classList.add('show');
    clearTimeout(hideTimer); hideTimer = setTimeout(() => bubble.classList.remove('show'), ms);
  }
  el.addEventListener('click', (e) => {
    anim('squish', 450);
    const lines = LINES[settings.theme || 'fire'].pokes;
    say(lines[poke++ % lines.length]);
    Embers.burst(e.clientX, e.clientY, 14);
  });
  return {
    say,
    excited(on) { el.classList.toggle('excited', on); },
    cheer() { anim('cheer', 1800); },
  };
})();

/* ---------------- play ---------------- */
const play = $('#play'), label = $('.play-label b', play), fill = $('.play-fill', play), ptext = $('#progress-text');

function setState(s) {
  state = s;
  play.classList.toggle('busy', s === 'busy' || s === 'waiting');
  play.classList.toggle('waiting', s === 'waiting');
  play.classList.toggle('running', s === 'running');
  $('#kill').disabled = s !== 'running';
  if (s === 'idle') { label.textContent = 'PLAY'; fill.style.transform = 'scaleX(0)'; }
  if (s === 'running') { label.textContent = 'PLAYING'; fill.style.transform = 'scaleX(0)'; }
  if (s === 'waiting') { label.textContent = 'WAITING'; fill.style.transform = 'scaleX(1)'; }
  document.body.dataset.game = s;
}

play.addEventListener('mouseenter', () => { if (state === 'idle') { Mascot.excited(true); Mascot.say(LINES[settings.theme].hover, 1500); } });
play.addEventListener('mouseleave', () => Mascot.excited(false));
/** Shared start sequence for every play mode. */
async function startMode(run) {
  if (state === 'running') { go('console'); return false; }
  if (state !== 'idle') { toast(state === 'waiting' ? 'Press Play in the Minecraft Launcher. Ember shows the game here once it starts.' : 'Already preparing the game.'); return false; }
  const r = play.getBoundingClientRect();
  Embers.burst(r.left + r.width / 2, r.top + r.height / 2, 26);
  go('home');
  setState('busy');
  Mascot.excited(false);
  Mascot.say(LINES[settings.theme].play);
  label.textContent = 'PREPARING';
  try {
    await run();
    return true;
  } catch (err) {
    setState('idle');
    ptext.textContent = 'Something went wrong.';
    toast(err.message, 'error');
    return false;
  }
}

/** Full game through Mojang's launcher: Ember adds its profile, the official launcher does sign-in. */
async function playOfficial() {
  const ok = await startMode(() => api.game.official());
  if (!ok) return;
  if (state === 'busy') setState('waiting');
  ptext.textContent = `In the Minecraft Launcher, pick “${officialName()}” next to the Play button.`;
  toast(`Profile added. Pick “${officialName()}” in the Minecraft Launcher and press Play.`, 'ok');
  Mascot.cheer();
}

const officialName = () => (settings.profileId && settings.profileId !== 'ember' ? 'Ember: ' + settings.profileName : 'Ember Client');

play.addEventListener('click', () => {
  // Signed in inside Ember: start directly. Otherwise use the official launcher (the default).
  if (current()?.type === 'msa') startMode(() => api.game.play());
  else playOfficial();
});
$('#official-play').addEventListener('click', playOfficial);
$('#home-modes').addEventListener('click', () => go('accounts'));

api.game.onProgress(({ stage, fraction }) => {
  if (state !== 'busy') return;
  ptext.classList.add('live');
  const pct = Math.round((fraction || 0) * 100);
  label.textContent = pct > 0 && pct < 100 ? pct + '%' : 'PREPARING';
  fill.style.transform = `scaleX(${fraction || 0})`;
  ptext.textContent = stage + (pct > 0 && pct < 100 ? ` · ${pct}%` : '…');
});

api.game.onState(({ running, code, waited }) => {
  ptext.classList.remove('live');
  if (running) {
    setState('running');
    ptext.textContent = 'Minecraft is running. Open the console to follow the log.';
    toast('Minecraft started. Have fun!', 'ok');
    const r = play.getBoundingClientRect();
    Embers.burst(r.left + r.width / 2, r.top + r.height / 2, 70);
    Mascot.cheer(); Mascot.say(LINES[settings.theme].launch, 4000);
  } else if (waited) {
    setState('idle');
    ptext.textContent = "Minecraft wasn't started from the official launcher. Press Play again any time.";
  } else {
    setState('idle');
    ptext.textContent = code === 0 || code === null ? 'See you next time.' : `Minecraft closed unexpectedly (code ${code}). Check the console.`;
    if (code) toast('Minecraft crashed. Details are in the console.', 'error');
    else Mascot.say(LINES[settings.theme].back);
  }
});

/* ---------------- console ---------------- */
const logEl = $('#log');
const logLines = [];
function lineEl(text) {
  const s = document.createElement('span');
  s.textContent = text + '\n';
  if (/\[Ember\]/.test(text)) s.className = 'ember';
  else if (/\b(ERROR|FATAL|Exception)\b/.test(text)) s.className = 'err';
  else if (/\bWARN\b/.test(text)) s.className = 'warn';
  return s;
}
api.game.onLog((line) => {
  logLines.push(line);
  if (logLines.length > 5000) { logLines.shift(); logEl.firstChild?.remove(); }
  const f = $('#log-filter').value.toLowerCase();
  if (f && !line.toLowerCase().includes(f)) return;
  const stick = logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 30;
  logEl.append(lineEl(line));
  if (stick) logEl.scrollTop = logEl.scrollHeight;
});
setInterval(updateLogCount, 1000);
$('#log-filter').addEventListener('input', (e) => {
  const f = e.target.value.toLowerCase();
  logEl.replaceChildren(...logLines.filter((l) => !f || l.toLowerCase().includes(f)).map(lineEl));
  logEl.scrollTop = logEl.scrollHeight;
});
$('#log-copy').addEventListener('click', () => { navigator.clipboard.writeText(logLines.join('\n')); toast('Log copied'); });
$('#log-clear').addEventListener('click', () => { logLines.length = 0; logEl.textContent = ''; updateLogCount(); });
$('#kill').addEventListener('click', () => api.game.kill().catch((e) => toast(e.message, 'error')));
$('#log-save').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([logLines.join('\n')], { type: 'text/plain' }));
  a.download = 'ember-log-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.txt';
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
function updateLogCount() { const n = $('#log-count'); if (n) n.textContent = logLines.length ? logLines.length + ' lines' : 'No output yet. Start the game to see its log here.'; }

/* ---------------- boot ---------------- */
(async () => {
  settings = await api.settings.get();
  applyTheme(settings.theme);
  Embers.set(settings.animations);
  accounts = await api.accounts.list();
  renderSettings();
  renderAccounts();
  if (await api.game.running()) setState('running');
  indexStagger($('.page.active'));
  requestAnimationFrame(() => go('home'));
  setTimeout(() => Mascot.say(LINES[settings.theme].hello), 900);
})();
