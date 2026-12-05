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
    quickPlayMultiplayer: opts.demo ? '' : opts.server || '',
  };
  // Demo mode: Mojang's official demo (no multiplayer). It can't be combined with a server or real credentials.
  const demo = opts.demo === true;
  if (demo && (opts.server || creds.type !== 'demo')) throw new Error('The demo is singleplayer only.');
  if (!demo && creds.type === 'demo') throw new Error('Demo credentials can only start the demo.');
  if (demo) vars.user_type = 'msa';
  const features = { has_custom_resolution: !settings.fullscreen, is_quick_play_multiplayer: !demo && !!opts.server, is_demo_user: demo };

  const jvm = [
    `-Xmx${settings.memoryMb}M`, `-Xms${Math.min(settings.memoryMb, 1024)}M`,
    ...settings.jvmArgs.split(/\s+/).filter(Boolean),
    ...expand(profile.arguments.jvm, vars, features),
  ];
  const game = expand(profile.arguments.game, vars, features);
  if (settings.fullscreen) game.push('--fullscreen');
  // Always pass --demo in demo mode, even if a version JSON lacks the is_demo_user rule.
  if (demo && !game.includes('--demo')) game.push('--demo');

  // Never show the access token, or the xuid, in the console page.
  const hidden = [creds.token, creds.xuid].filter((v) => typeof v === 'string' && v.length > 4);
  const redacted = (s) => hidden.reduce((out, v) => out.split(v).join('••••'), s);
  onLog(`[Ember] Starting ${profile.id} with ${settings.memoryMb} MB as ${creds.name}`);

  const child = spawn(javaExe, [...jvm, profile.mainClass, ...game], { cwd: instance, windowsHide: false, shell: false });
  const pipe = (stream) => {
    let buf = '';
    stream.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const l of lines) onLog(redacted(l));
    });
  };
  pipe(child.stdout);
  pipe(child.stderr);
  child.on('error', (e) => onLog('[Ember] Could not start Java: ' + e.message));
  child.on('exit', (code) => onExit(code));
  return child;
}

module.exports = { launch };
