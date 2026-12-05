// Input guards shared by the main process: path containment, file names and settings validation.
const path = require('path');

/** Joins `rel` onto `root` and throws if the result escapes `root`. */
function safeJoin(root, ...rel) {
  const base = path.resolve(root);
  const full = path.resolve(base, ...rel);
  const inside = path.relative(base, full);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) throw new Error('Blocked a path outside the Ember folder.');
  return full;
}

// Any Windows-legal name without folder separators, ending in .jar or .zip.
const FILE_NAME = /^[^\\/:*?"<>|\x00-\x1f]{1,200}\.(jar|zip)$/i;
/** A plain file name (no folders) for mods, resource packs and shaders. */
function safeFileName(name) {
  if (typeof name !== 'string' || !FILE_NAME.test(name) || name !== path.basename(name) || name.startsWith('.')) {
    throw new Error('Unsafe file name: ' + String(name).slice(0, 80));
  }
  return name;
}

const VERSION = /^[\w.+\-]{1,64}$/;
const isVersion = (v) => typeof v === 'string' && VERSION.test(v);

// JVM flags users may set. Anything that loads code or changes the classpath is refused.
const JVM_FLAG = /^-(XX:[+\-]?[\w.]+(=[\w.:%\-]+)?|Xss\d+[kKmMgG]?|Xmn\d+[kKmMgG]?|D[\w.\-]+=[\w.:\/\-]*)$/;
const JVM_BLOCKED = new RegExp('^-(D(java\\.library\\.path|java\\.class\\.path|java\\.system\\.class\\.loader|java\\.security|fabric\\.|log4j)'
  + '|XX:[+\\-]?(OnError|OnOutOfMemoryError|Flags|VMOptionsFile|CompileCommandFile|ErrorFile|HeapDumpPath|LogFile|StartFlightRecording))', 'i');
function checkJvmArgs(s) {
  if (typeof s !== 'string' || s.length > 1000) throw new Error('JVM arguments are too long.');
  for (const a of s.split(/\s+/).filter(Boolean)) {
    if (!JVM_FLAG.test(a) || JVM_BLOCKED.test(a)) {
      throw new Error(`"${a.slice(0, 60)}" isn't allowed. Use -XX: options or -Dkey=value.`);
    }
  }
  return s.trim();
}

// Settings the renderer may change, with their checks. Version settings are launcher-managed.
const SETTINGS = {
  memoryMb: (v) => Number.isInteger(v) && v >= 1024 && v <= 32768,
  width: (v) => Number.isInteger(v) && v >= 320 && v <= 16384,
  height: (v) => Number.isInteger(v) && v >= 240 && v <= 16384,
  fullscreen: (v) => typeof v === 'boolean',
  closeOnLaunch: (v) => typeof v === 'boolean',
  animations: (v) => typeof v === 'boolean',
  sounds: (v) => typeof v === 'boolean',
  volume: (v) => typeof v === 'number' && v >= 0 && v <= 100,
  theme: (v) => ['fire', 'ice', 'kawaii'].includes(v),
  azureClientId: (v) => typeof v === 'string' && /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/i.test(v.trim()),
  jvmArgs: (v) => { checkJvmArgs(v); return true; },
};

/** Validates a settings patch from the renderer; returns a clean copy or throws. */
function checkSettingsPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Bad settings.');
  const out = {};
  for (const [k, v] of Object.entries(patch)) {
    const check = SETTINGS[k];
    if (!check) throw new Error(`The setting "${String(k).slice(0, 40)}" can't be changed here.`);
    if (!check(v)) throw new Error(k === 'azureClientId' ? 'That client ID should look like 00000000-0000-0000-0000-000000000000.' : `Invalid value for ${k}.`);
    out[k] = typeof v === 'string' ? v.trim() : v;
  }
  return out;
}

module.exports = { safeJoin, safeFileName, isVersion, checkJvmArgs, checkSettingsPatch };
