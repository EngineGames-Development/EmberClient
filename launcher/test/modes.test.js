// Demo-mode guards and the official-launcher profile merge. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Point %APPDATA% at a temp folder before loading anything that reads it.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-test-'));
process.env.APPDATA = tmp;
const { launch } = require('../core/launch');
const auth = require('../core/auth');
const official = require('../core/official');
const store = require('../core/store');

const profile = { id: 'fabric-test', mainClass: 'x.Main', assetIndex: { id: '1' }, arguments: { game: [], jvm: [] } };
const result = { profile, java: 'java-that-does-not-exist', classpath: [] };
const settings = { memoryMb: 1024, jvmArgs: '', width: 800, height: 600, fullscreen: false };
const msa = { name: 'A', uuid: '11111111-1111-1111-1111-111111111111', token: 'tok12345', type: 'msa', xuid: '1' };
const noop = () => {};

test('demo credentials cannot start the full game', () => {
  assert.throws(() => launch(result, auth.demoCredentials(), settings, noop, noop, {}), /only start the demo/);
});

test('demo cannot join a server or use real credentials', () => {
  assert.throws(() => launch(result, auth.demoCredentials(), settings, noop, noop, { demo: true, server: 'a.b' }), /singleplayer/);
  assert.throws(() => launch(result, msa, settings, noop, noop, { demo: true }), /singleplayer/);
});

test('profile merge keeps other profiles and makes a backup', () => {
  const file = path.join(store.paths.vanillaRoot, 'launcher_profiles.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const original = { profiles: { mine: { name: 'My modpack', type: 'custom', lastVersionId: '1.20.1' } }, settings: { keepLauncherOpen: true }, version: 3 };
  fs.writeFileSync(file, JSON.stringify(original));

  official.writeProfile('fabric-loader-0.20.1-26.2', { memoryMb: 4096, jvmArgs: '-XX:+UseZGC' });
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepStrictEqual(after.profiles.mine, original.profiles.mine);
  assert.deepStrictEqual(after.settings, original.settings);
  const ember = after.profiles[official.PROFILE_KEY];
  assert.strictEqual(ember.lastVersionId, 'fabric-loader-0.20.1-26.2');
  assert.strictEqual(ember.gameDir, store.paths.instance);
  assert.strictEqual(ember.javaArgs, '-Xmx4096M -XX:+UseZGC');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file + '.ember-backup', 'utf8')), original);
});

test('a damaged profile file is left alone', () => {
  const file = path.join(store.paths.vanillaRoot, 'launcher_profiles.json');
  fs.writeFileSync(file, '{ not json');
  assert.throws(() => official.writeProfile('v', { memoryMb: 1024, jvmArgs: '' }), /damaged/);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), '{ not json');
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('saved servers are merged into servers.dat without dropping existing ones', () => {
  const nbt = require('../core/nbt');
  const file = path.join(store.paths.instance, 'servers.dat');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const existing = { servers: { t: 9, v: { et: 10, items: [{ name: { t: 8, v: 'Mine' }, ip: { t: 8, v: 'mine.example' }, acceptTextures: { t: 1, v: 1 } }] } } };
  fs.writeFileSync(file, nbt.write(existing));
  assert.strictEqual(official.syncServerList([{ name: 'Hyp', address: 'mc.hypixel.net' }, { name: 'Dup', address: 'MINE.example' }]), 1);
  const after = nbt.read(fs.readFileSync(file)).servers.v.items;
  assert.deepStrictEqual(after[0], existing.servers.v.items[0]);
  assert.strictEqual(after[1].ip.v, 'mc.hypixel.net');
  assert.strictEqual(official.syncServerList([{ name: 'Hyp', address: 'mc.hypixel.net' }]), 0);
});
