// Console output: Mojang's XML log events become readable lines; official-launcher games are followed via latest.log.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { xmlLog } = require('../core/launch');
const { watchGame } = require('../core/watch');

test('log4j XML events turn into readable lines, plain lines pass through', () => {
  const out = [];
  const feed = xmlLog((l) => out.push(l));
  [
    '<log4j:Event logger="a" timestamp="1700000000000" level="INFO" thread="Render thread">',
    '  <log4j:Message><![CDATA[Hello]]></log4j:Message>',
    '</log4j:Event>',
    '<log4j:Event logger="a" timestamp="1700000000000" level="ERROR" thread="main">',
    '  <log4j:Throwable><![CDATA[java.lang.Error: x',
    '\tat a.b(c.java:1)]]></log4j:Throwable>',
    '</log4j:Event>',
    'plain line',
  ].forEach(feed);
  assert.match(out[0], /^\[\d\d:\d\d:\d\d\] \[Render thread\/INFO\]: Hello$/);
  assert.match(out[1], /\[main\/ERROR\]: java\.lang\.Error: x$/);
  assert.strictEqual(out[2], '\tat a.b(c.java:1)');
  assert.strictEqual(out[3], 'plain line');
  assert.strictEqual(out.length, 4);
});

test('a game started elsewhere is noticed through logs/latest.log', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-watch-'));
  const lines = [];
  let started = false;
  const stop = watchGame(dir, { onStart: () => { started = true; }, onLog: (l) => lines.push(l), onExit: () => {} });
  try {
    fs.mkdirSync(path.join(dir, 'logs'));
    fs.writeFileSync(path.join(dir, 'logs', 'latest.log'), 'one\ntwo\n');
    for (let i = 0; i < 40 && lines.length < 2; i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(started);
    assert.deepStrictEqual(lines, ['one', 'two']);
  } finally {
    stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
