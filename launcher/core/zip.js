// Minimal ZIP reader for extracting native libraries (.dll) from LWJGL 2/3 natives jars of Minecraft < 1.19.
// Every entry path is checked with safeJoin (no Zip Slip), and sizes are capped.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { safeJoin } = require('./safe');

const MAX_ENTRY = 64 * 1024 * 1024;

/**
 * Extracts the files of `zipFile` into `destDir`, skipping entries whose path starts with one of `exclude`.
 * Only stored (0) and deflated (8) entries are supported. Returns the number of files written.
 */
function extract(zipFile, destDir, exclude = []) {
  const buf = fs.readFileSync(zipFile);
  // End of central directory: signature 0x06054b50 within the last 64 KB + 22 bytes.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error(`${path.basename(zipFile)} is not a valid zip file.`);
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  let written = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Damaged zip directory.');
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/') || exclude.some((e) => name.startsWith(e))) continue;
    if (size > MAX_ENTRY || compSize > MAX_ENTRY) throw new Error('Zip entry too large.');
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error('Damaged zip entry.');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + compSize);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: MAX_ENTRY });
    else throw new Error('Unsupported zip compression.');
    if (data.length !== size) throw new Error('Zip entry size mismatch.');
    const dest = safeJoin(destDir, ...name.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
    written++;
  }
  return written;
}

module.exports = { extract };
