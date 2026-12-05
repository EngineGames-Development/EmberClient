// Minimal uncompressed NBT reader/writer, enough for Minecraft's servers.dat.
// Values are stored as { t: tagId, v: value } so unknown tags round-trip unchanged.

function read(buf) {
  let o = 0;
  const need = (n) => { if (o + n > buf.length) throw new Error('Truncated NBT'); };
  const str = () => { need(2); const n = buf.readUInt16BE(o); o += 2; need(n); const s = buf.toString('utf8', o, o + n); o += n; return s; };
  const payload = (t, depth = 0) => {
    if (depth > 64) throw new Error('NBT too deep');
    switch (t) {
      case 1: need(1); return buf.readInt8(o++);
      case 2: need(2); o += 2; return buf.readInt16BE(o - 2);
      case 3: need(4); o += 4; return buf.readInt32BE(o - 4);
      case 4: need(8); o += 8; return buf.readBigInt64BE(o - 8);
      case 5: need(4); o += 4; return buf.readFloatBE(o - 4);
      case 6: need(8); o += 8; return buf.readDoubleBE(o - 8);
      case 7: { need(4); const n = buf.readInt32BE(o); o += 4; need(n); const b = buf.subarray(o, o + n); o += n; return Buffer.from(b); }
      case 8: return str();
      case 9: { need(5); const et = buf.readInt8(o++); const n = buf.readInt32BE(o); o += 4; const items = []; for (let i = 0; i < n; i++) items.push(payload(et, depth + 1)); return { et, items }; }
      case 10: { const m = {}; for (;;) { need(1); const ct = buf.readInt8(o++); if (ct === 0) return m; const k = str(); m[k] = { t: ct, v: payload(ct, depth + 1) }; } }
      case 11: case 12: { need(4); const n = buf.readInt32BE(o); o += 4; const w = t === 11 ? 4 : 8; need(n * w); const a = []; for (let i = 0; i < n; i++) { a.push(t === 11 ? buf.readInt32BE(o) : buf.readBigInt64BE(o)); o += w; } return a; }
      default: throw new Error('Unknown NBT tag ' + t);
    }
  };
  need(1);
  const t = buf.readInt8(o++);
  if (t !== 10) throw new Error('NBT root is not a compound');
  str();
  return payload(10);
}

function write(root) {
  const parts = [];
  const u8 = (n) => parts.push(Buffer.from([n & 255]));
  const str = (s) => { const b = Buffer.from(s, 'utf8'); const h = Buffer.alloc(2); h.writeUInt16BE(b.length); parts.push(h, b); };
  /** @type {(fn: string, size: number, v: any) => void} */
  const num = (fn, size, v) => { const b = Buffer.alloc(size); /** @type {any} */ (b)[fn](v); parts.push(b); };
  const payload = (t, v) => {
    switch (t) {
      case 1: return num('writeInt8', 1, v);
      case 2: return num('writeInt16BE', 2, v);
      case 3: return num('writeInt32BE', 4, v);
      case 4: return num('writeBigInt64BE', 8, v);
      case 5: return num('writeFloatBE', 4, v);
      case 6: return num('writeDoubleBE', 8, v);
      case 7: num('writeInt32BE', 4, v.length); return parts.push(v);
      case 8: return str(v);
      case 9: u8(v.et); num('writeInt32BE', 4, v.items.length); return v.items.forEach((x) => payload(v.et, x));
      case 10: for (const [k, c] of Object.entries(v)) { u8(c.t); str(k); payload(c.t, c.v); } return u8(0);
      case 11: num('writeInt32BE', 4, v.length); return v.forEach((x) => num('writeInt32BE', 4, x));
      case 12: num('writeInt32BE', 4, v.length); return v.forEach((x) => num('writeBigInt64BE', 8, x));
    }
  };
  u8(10); str(''); payload(10, root);
  return Buffer.concat(parts);
}

module.exports = { read, write };
