const { contextBridge, ipcRenderer } = require('electron');

const call = async (ch, ...a) => {
  const r = await ipcRenderer.invoke(ch, ...a);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
const on = (ch) => (fn) => ipcRenderer.on(ch, (_e, d) => fn(d));

contextBridge.exposeInMainWorld('ember', {
  win: { min: () => call('win:min'), max: () => call('win:max'), close: () => call('win:close'), onChange: on('window') },
  settings: { get: () => call('settings:get'), set: (p) => call('settings:set', p) },
  accounts: {
    list: () => call('accounts:list'),
    remove: (id) => call('accounts:remove', id),
    select: (id) => call('accounts:select', id),
    msStart: () => call('accounts:msStart'),
    msFinish: (c, i) => call('accounts:msFinish', c, i),
    msCancel: () => call('accounts:msCancel'),
  },
  skin: (url) => call('skin', url),
  mods: {
    search: (q) => call('mods:search', q), view: (id) => call('mods:view', id), install: (id) => call('mods:install', id), list: () => call('mods:list'),
    enable: (id, on) => call('mods:enable', id, on), remove: (id) => call('mods:remove', id), onProgress: on('mods:progress'),
  },
  servers: { list: () => call('servers:list'), add: (n, a) => call('servers:add', n, a), remove: (id) => call('servers:remove', id), ping: (a) => call('servers:ping', a) },
  stats: () => call('stats:get'),
  shots: { list: () => call('shots:list'), data: (n) => call('shots:data', n), remove: (n) => call('shots:delete', n) },
  profiles: { list: () => call('profiles:list'), versions: () => call('profiles:versions'), create: (p) => call('profiles:create', p), select: (id) => call('profiles:select', id), remove: (id, files) => call('profiles:remove', id, files) },
  games: { list: () => call('games:list'), play: (id) => call('games:play', id) },
  update: { status: () => call('update:status'), check: () => call('update:check'), install: () => call('update:install'), releases: () => call('open:releases'), onChange: on('update') },
  open: { folder: (w) => call('open:folder', w), login: (u) => call('open:login', u), url: (u) => call('open:url', u) },
  game: {
    play: (server) => call('game:play', server), demo: () => call('game:demo'),
    official: () => call('official:play'), officialStatus: () => call('official:status'), kill: () => call('game:kill'), running: () => call('game:running'),
    onProgress: on('progress'), onLog: on('log'), onState: on('game'),
  },
});
