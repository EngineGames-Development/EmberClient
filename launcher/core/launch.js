// Builds the JVM/game command line from the merged profile and starts the game.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { ruleAllows } = require('./installer');
const store = require('./store');

const P = store.paths;

// Windows can silently redirect AppData for packaged apps; give Java the real on-disk paths
// so Fabric recognises its own jars on the classpath.
const real = (p) => { try { return fs.realpathSync.native(p); } catch { return p; } };

function expand(args, vars, features) {
  const out = [];
  for (const a of args || []) {
    if (typeof a === 'string') out.push(a);
    else if (ruleAllows(a.rules, features)) out.push(...[].concat(a.value));
  }
  return out.map((s) => s.replace(/\$\{([^}]+)\}/g, (m, k) => (k in vars ? vars[k] : m)));
}

function launch({ profile, java, classpath: cp }, creds, settings, onLog, onExit, opts = {}) {
  fs.mkdirSync(P.instance, { recursive: true });
  const nativesDir = path.join(P.natives, profile.id);
  fs.mkdirSync(nativesDir, { recursive: true });
  const classpath = cp.map(real);
  const javaExe = real(java);
  const instance = real(P.instance), assets = real(P.assets), libraries = real(P.libraries), natives = real(nativesDir);

  const vars = {
    auth_player_name: creds.name,
    version_name: profile.id,
    game_directory: instance,
    assets_root: assets,
    assets_index_name: profile.assetIndex.id,
    auth_uuid: creds.uuid.replace(/-/g, ''),
    auth_access_token: creds.token,
    auth_xuid: creds.xuid,
    clientid: '0',
    user_type: creds.type,
    version_type: 'Ember',
    natives_directory: natives,
    launcher_name: 'ember-launcher',
    launcher_version: require('../package.json').version,
    classpath: classpath.join(path.delimiter),
    classpath_separator: path.delimiter,
    library_directory: libraries,
    resolution_width: String(settings.width),
    resolution_height: String(settings.height),
    quickPlayMultiplayer: opts.server || '',
    // Pre-1.13 argument names.
    auth_session: creds.token,
    user_properties: '{}',
    game_assets: assets,
  };
  // Only verified Microsoft accounts can start the game from Ember.
  if (creds.type !== 'msa' || !creds.token) throw new Error('Sign in with a Microsoft account that owns Minecraft: Java Edition.');
  const features = { has_custom_resolution: !settings.fullscreen, is_quick_play_multiplayer: !!opts.server, is_demo_user: false };

  const jvm = [
    `-Xmx${settings.memoryMb}M`, `-Xms${Math.min(settings.memoryMb, 1024)}M`,
    // ZGC needs Java 15+; old versions run on Java 8, so drop flags it doesn't know.
    ...settings.jvmArgs.split(/\s+/).filter(Boolean).filter((a) => (profile.javaMajor || 21) >= 15 || !/ZGC|ZGenerational/.test(a)),
    ...expand(profile.arguments.jvm, vars, features),
  ];
  const game = expand(profile.arguments.game, vars, features);
  if (settings.fullscreen) game.push('--fullscreen');

  // Never show the access token, or the xuid, in the console page.
  const hidden = [creds.token, creds.xuid].filter((v) => typeof v === 'string' && v.length > 4);
  const redacted = (s) => hidden.reduce((out, v) => out.split(v).join('••••'), s);
  onLog(`[Ember] Starting ${profile.id} with ${settings.memoryMb} MB as ${creds.name}`);

  const child = spawn(javaExe, [...jvm, profile.mainClass, ...game], { cwd: instance, windowsHide: false, shell: false });
  const pipe = (stream) => {
    let buf = '';
    const xml = xmlLog((l) => onLog(redacted(l)));
    stream.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const l of lines) xml(l);
    });
  };
  pipe(child.stdout);
  pipe(child.stderr);
  child.on('error', (e) => onLog('[Ember] Could not start Java: ' + e.message));
  child.on('exit', (code) => onExit(code));
  return child;
}

/**
 * Mojang's log config prints log4j XML events to the console. Turns them back into readable
 * "[12:34:56] [thread/LEVEL]: message" lines; plain lines pass through unchanged.
 * @param {(line: string) => void} emit
 */
function xmlLog(emit) {
  /** @type {string | null} */ let head = null;
  /** @type {string[] | null} */ let msg = null;
  const attr = (/** @type {string} */ s, /** @type {string} */ n) => (s.match(new RegExp(n + '="([^"]*)"')) || [])[1] || '';
  const OPEN = /^<log4j:(Message|Throwable)><!\[CDATA\[/;
  return (/** @type {string} */ line) => {
    if (msg !== null) {
      const end = line.indexOf(']]>');
      if (end < 0) { msg.push(line); return; }
      msg.push(line.slice(0, end));
      const [first, ...more] = msg;
      emit((head || '') + first); more.forEach((m) => emit(m));
      msg = null; return;
    }
    const t = line.trim();
    if (t.startsWith('<log4j:Event')) {
      const ts = Number(attr(t, 'timestamp'));
      const time = ts ? new Date(ts).toTimeString().slice(0, 8) : '';
      head = `[${time}] [${attr(t, 'thread')}/${attr(t, 'level')}]: `;
      return;
    }
    if (head !== null && OPEN.test(t)) {
      const body = t.replace(OPEN, '');
      const end = body.indexOf(']]>');
      if (end >= 0) { emit(head + body.slice(0, end)); return; }
      msg = [body]; return;
    }
    if (head !== null && /^<\/?log4j:/.test(t)) { if (t === '</log4j:Event>') head = null; return; }
    if (t) emit(line);
  };
}

module.exports = { launch, xmlLog };
