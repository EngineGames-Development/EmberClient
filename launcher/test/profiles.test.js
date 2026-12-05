// Profile storage: the built-in Ember profile, validation and per-profile folders. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-prof-'));
process.env.APPDATA = tmp;
const store = require('../core/store');

test('the Ember profile is always there and selected by default', () => {
  const d = store.getProfiles();
  assert.strictEqual(d.selected, 'ember');
  assert.strictEqual(d.list[0].ember, true);
  const s = store.getSettings();
  assert.strictEqual(s.minecraftVersion, '26.2');
  assert.strictEqual(s.ember, true);
  assert.strictEqual(store.paths.instance, path.join(tmp, '.ember', 'instance'));
});

test('a saved profile switches version, loader and game folder', () => {
  store.saveProfiles({ selected: 'pack', list: [{ id: 'pack', name: 'Pack', mcVersion: '1.21.4', loader: 'quilt', loaderVersion: '0.29.0' }] });
  const s = store.getSettings();
  assert.deepStrictEqual([s.minecraftVersion, s.loader, s.ember], ['1.21.4', 'quilt', false]);
  assert.strictEqual(store.paths.instance, path.join(tmp, '.ember', 'instances', 'pack'));
});

test('bad or forged profiles are dropped', () => {
  const file = store.paths.profilesFile;
  fs.writeFileSync(file, JSON.stringify({ selected: 'x', list: [
    { id: '../evil', name: 'E', mcVersion: '1.21', loader: 'fabric', loaderVersion: '1' },
    { id: 'forge', name: 'F', mcVersion: '1.21', loader: 'forge', loaderVersion: '1' },
    { id: 'ember', name: 'Fake', mcVersion: '1.8', loader: 'vanilla', ember: true },
    { id: 'x', name: 'X', mcVersion: '1.21', loader: 'fabric', loaderVersion: '0.16.0', ember: true },
  ] }));
  const d = store.getProfiles();
  assert.deepStrictEqual(d.list.map((p) => p.id), ['ember', 'x']);
  assert.strictEqual(d.list[0].mcVersion, '26.2');
  assert.strictEqual(d.list[1].ember, false); // only the built-in profile gets the Ember mod
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
