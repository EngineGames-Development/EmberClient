// Server List Ping against a local fake server. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const net = require('net');
const servers = require('../core/servers');

const varint = (n) => { const o = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return Buffer.from(o); };
const packet = (id, data) => { const body = Buffer.concat([varint(id), data]); return Buffer.concat([varint(body.length), body]); };

/** Starts a fake server that answers the status request with `reply(socket)`. */
function fakeServer(reply) {
  return new Promise((resolve) => {
    const srv = net.createServer((sock) => { sock.once('data', () => reply(sock)); sock.on('error', () => {}); });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

test('ping reads a valid status reply', async () => {
  const json = JSON.stringify({ description: { text: '§aHello' }, players: { online: 3, max: 20 }, version: { name: '26.2' } });
  const srv = await fakeServer((sock) => {
    const s = Buffer.from(json);
    sock.write(packet(0, Buffer.concat([varint(s.length), s])));
    sock.on('data', (d) => sock.end(d)); // echo the ping packet back
  });
  const r = await servers.ping(`127.0.0.1:${srv.address().port}`, 3000);
  srv.close();
  assert.strictEqual(r.online, true);
  assert.strictEqual(r.motd, 'Hello');
  assert.strictEqual(r.players, 3);
});

test('ping survives a malformed reply instead of crashing', async () => {
  // Length says 2 bytes follow, but the packet id varint never ends.
  const srv = await fakeServer((sock) => sock.end(Buffer.from([0x02, 0x80, 0x80])));
  const r = await servers.ping(`127.0.0.1:${srv.address().port}`, 3000);
  srv.close();
  assert.strictEqual(r.online, false);
});
