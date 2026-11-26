'use strict';

// The release package's zip writer (tools/package.js): every entry comes back byte for byte (deflated or stored),
// and the archive is the same bytes on every run.

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const { zip, crc32 } = require('../tools/package.js');

function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const dataAt = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const body = buf.subarray(dataAt, dataAt + size);
    const bytes = method === 8 ? zlib.inflateRawSync(body) : Buffer.from(body);
    assert.equal(crc32(bytes), crc, name + ': CRC');
    out.push({ name, method, bytes });
    p += 46 + nameLen;
  }
  return out;
}

test('package zip: entries come back exactly, compressible ones deflated, the same bytes every run', () => {
  const html = Buffer.from('<!DOCTYPE html>' + 'abc'.repeat(20000), 'utf8');
  const noise = crypto.randomBytes(5000);
  const files = [
    { name: 'VoiceFX.html', bytes: html },
    { name: 'licenses/LGPL-3.0.txt', bytes: noise },
  ];
  const a = zip(files);
  const b = zip(files);
  assert.ok(a.equals(b), 'deterministic');
  const back = unzip(a);
  assert.deepEqual(back.map((e) => e.name), ['VoiceFX.html', 'licenses/LGPL-3.0.txt']);
  assert.equal(back[0].method, 8, 'text is deflated');
  assert.equal(back[1].method, 0, 'random bytes are stored (deflate would not shrink them)');
  assert.ok(back[0].bytes.equals(html));
  assert.ok(back[1].bytes.equals(noise));
  assert.ok(a.length < html.length / 10);
  // The CRC-32 of the zip format (the check value of "123456789")
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});
