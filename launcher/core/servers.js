// Saved servers + Minecraft "Server List Ping" (status) over TCP.
const net = require('net');
const fs = require('fs');
const path = require('path');
const store = require('./store');

const file = () => path.join(store.paths.root, 'servers.json');
const read = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return []; } };
const write = (l) => { fs.mkdirSync(store.paths.root, { recursive: true }); fs.writeFileSync(file(), JSON.stringify(l, null, 2)); return l; };

function list() { return read(); }

function add(name, address) {
  address = String(address || '').trim();
  if (!/^[A-Za-z0-9.\-_]+(:\d{1,5})?$/.test(address)) throw new Error('That address looks wrong. Try something like play.example.net');
  const l = read();
  if (l.some((s) => s.address.toLowerCase() === address.toLowerCase())) throw new Error('That server is already in your list.');
  l.push({ id: Date.now().toString(36), name: String(name || address).trim().slice(0, 40), address });
  return write(l);
}

function remove(id) { return write(read().filter((s) => s.id !== id)); }

function varint(n) {
  const out = [];
  do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n);
  return Buffer.from(out);
}
function readVarint(buf, off) {
  let n = 0, shift = 0, b;
  do {
    if (off >= buf.length) return null;
    b = buf[off++]; n |= (b & 0x7f) << shift; shift += 7;
  } while (b & 0x80);
  return [n, off];
}
const packet = (id, data) => { const body = Buffer.concat([varint(id), data]); return Buffer.concat([varint(body.length), body]); };

/** Returns { online, motd, players, max, version, favicon, latency } */
function ping(address, timeout = 6000) {
  const [host, portStr] = address.split(':');
  const port = Number(portStr) || 25565;
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    let buf = Buffer.alloc(0), start = 0, status = null, done = false;
    const finish = (r) => { if (done) return; done = true; sock.destroy(); resolve(r); };
    sock.setTimeout(timeout, () => finish({ online: false }));
    sock.on('error', () => finish({ online: false }));
    sock.on('connect', () => {
      const h = Buffer.from(host, 'utf8');
      const hs = Buffer.concat([varint(770), varint(h.length), h, Buffer.from([port >> 8, port & 255]), varint(1)]);
      sock.write(packet(0, hs));
      sock.write(packet(0, Buffer.alloc(0)));
    });
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      const len = readVarint(buf, 0); if (!len) return;
      const [plen, o1] = len; if (buf.length < o1 + plen) return;
      // A malformed or truncated reply must not throw inside the socket handler.
      const idv = readVarint(buf, o1); if (!idv) return finish({ online: false });
      const [id, o2] = idv;
      if (id === 0 && !status) {
        const sv = readVarint(buf, o2); if (!sv) return finish({ online: false });
        const [slen, o3] = sv;
        try { status = JSON.parse(buf.subarray(o3, o3 + slen).toString('utf8')); } catch { return finish({ online: false }); }
        buf = buf.subarray(o1 + plen);
        start = Date.now();
        const t = Buffer.alloc(8); t.writeBigInt64BE(BigInt(start));
        sock.write(packet(1, t));
      } else if (id === 1) {
        finish(shape(status, Date.now() - start));
      }
    });
    sock.on('close', () => status && finish(shape(status, null)));
  });
}

function flatten(c) {
  if (c == null) return '';
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map(flatten).join('');
  return (c.text || '') + (c.extra ? c.extra.map(flatten).join('') : '');
}

function shape(s, latency) {
  return {
    online: true, latency,
    motd: flatten(s.description).replace(/§./g, '').trim(),
    players: s.players?.online ?? 0, max: s.players?.max ?? 0,
    version: (s.version?.name || '').replace(/§./g, ''),
    favicon: typeof s.favicon === 'string' && s.favicon.startsWith('data:image/png;base64,') ? s.favicon : null,
  };
}

module.exports = { list, add, remove, ping };
