// Native-library extraction (Zip Slip) and NeoForge version mapping. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { extract } = require('../core/zip');
const { neoPrefix } = require('../core/forge');

/** Builds a zip with deflated entries: [[name, content], ...]. */
function makeZip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, text] of entries) {
    const data = Buffer.from(text), comp = zlib.deflateRawSync(data), n = Buffer.from(name);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    locals.push(l, n, comp); centrals.push(c, n);
    offset += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, e]);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-zip-'));

test('natives are extracted and META-INF is skipped', () => {
  const z = path.join(tmp, 'a.jar');
  fs.writeFileSync(z, makeZip([['lwjgl64.dll', 'dll'], ['META-INF/MANIFEST.MF', 'x']]));
  const out = path.join(tmp, 'out');
  assert.strictEqual(extract(z, out, ['META-INF/']), 1);
  assert.strictEqual(fs.readFileSync(path.join(out, 'lwjgl64.dll'), 'utf8'), 'dll');
  assert.ok(!fs.existsSync(path.join(out, 'META-INF')));
});

test('entries that point outside the folder are refused (Zip Slip)', () => {
  const z = path.join(tmp, 'evil.jar');
  fs.writeFileSync(z, makeZip([['../../evil.dll', 'boom']]));
  assert.throws(() => extract(z, path.join(tmp, 'out2'), []), /outside/);
  assert.ok(!fs.existsSync(path.join(tmp, 'evil.dll')));
});

test('NeoForge versions map to Minecraft versions', () => {
  assert.strictEqual(neoPrefix('1.21.1'), '21.1.');
  assert.strictEqual(neoPrefix('1.21'), '21.0.');
  assert.strictEqual(neoPrefix('26.1'), '26.1.');
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
