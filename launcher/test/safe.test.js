// Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { safeJoin, safeFileName, checkJvmArgs, checkSettingsPatch, isVersion } = require('../core/safe');

const root = path.resolve('C:/ember/instance/mods');

test('safeJoin keeps paths inside the root', () => {
  assert.strictEqual(safeJoin(root, 'sodium.jar'), path.join(root, 'sodium.jar'));
  assert.strictEqual(safeJoin(root, 'a/b/c.jar'), path.join(root, 'a', 'b', 'c.jar'));
  for (const bad of ['..\\..\\x.jar', '../x.jar', 'C:\\Windows\\x.jar', '/etc/passwd', '', '.']) {
    assert.throws(() => safeJoin(root, bad), bad);
  }
});

test('safeFileName accepts normal mod names and rejects folders', () => {
  for (const ok of ['sodium-fabric-0.6.0+mc1.21.jar', 'Complementary [r5.2].zip', 'my mod (1).jar']) assert.strictEqual(safeFileName(ok), ok);
  for (const bad of ['..\\x.jar', '../x.jar', 'a/b.jar', 'C:x.jar', 'x.exe', '.hidden.jar', '', null, 'x.jar\u0000']) {
    assert.throws(() => safeFileName(bad), String(bad));
  }
});

test('JVM args allow tuning flags but not code loading', () => {
  assert.strictEqual(checkJvmArgs('-XX:+UseZGC -XX:MaxGCPauseMillis=50 -Dfile.encoding=UTF-8'), '-XX:+UseZGC -XX:MaxGCPauseMillis=50 -Dfile.encoding=UTF-8');
  for (const bad of ['-javaagent:C:\\evil.jar', '-agentpath:x.dll', '-cp x', '-XX:OnOutOfMemoryError=calc', '-XX:OnError=calc',
    '-XX:Flags=x', '-Djava.library.path=C:\\x', '-Dfabric.addMods=C:\\x.jar', '@argfile', '-jar x.jar']) {
    assert.throws(() => checkJvmArgs(bad), bad);
  }
});

test('settings patches are whitelisted and type-checked', () => {
  assert.deepStrictEqual(checkSettingsPatch({ memoryMb: 4096, theme: 'ice', fullscreen: true }), { memoryMb: 4096, theme: 'ice', fullscreen: true });
  assert.deepStrictEqual(checkSettingsPatch({ azureClientId: ' 00000000-0000-0000-0000-000000000000 ' }), { azureClientId: '00000000-0000-0000-0000-000000000000' });
  for (const bad of [{ minecraftVersion: '../../x' }, { fabricApiVersion: '1' }, { memoryMb: 1e9 }, { memoryMb: '4096' }, { theme: 'x' },
    { jvmArgs: '-javaagent:x' }, { azureClientId: 'not-an-id' }, { __proto__: { x: 1 }, foo: 1 }, null, []]) {
    assert.throws(() => checkSettingsPatch(bad), JSON.stringify(bad));
  }
});

test('isVersion only allows plain version strings', () => {
  assert.ok(isVersion('0.161.0+26.2'));
  for (const bad of ['../x', 'a/b', '', 'x'.repeat(65), 1]) assert.ok(!isVersion(bad));
});
