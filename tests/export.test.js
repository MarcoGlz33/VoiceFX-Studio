'use strict';

// The WAV encoder: 16-bit with TPDF dither (the same bytes every time), 24-bit, and the sample rate in the header.
// The MP3 encoder's Info frame (gapless playback: the encoder delay and the padding for decoders to drop).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

require('../src/js/dsp.js');

const { VFX } = globalThis;
const DSP = VFX.DSP;

test('WAV: 24-bit at 48 kHz has the right header and exact samples', () => {
  const x = new Float32Array([0, 0.5, -0.5, 1, -1, 0.25]);
  const bytes = DSP.encodeWav([x], 48000, 24);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), 'RIFF');
  assert.equal(dv.getUint32(24, true), 48000, 'sample rate');
  assert.equal(dv.getUint16(34, true), 24, 'bits');
  assert.equal(dv.getUint16(32, true), 3, 'block align');
  assert.equal(dv.getUint32(40, true), x.length * 3, 'data size');
  const read = (i) => {
    const o = 44 + i * 3;
    let v = bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16);
    if (v & 0x800000) v -= 0x1000000;
    return v / 8388607;
  };
  for (let i = 0; i < x.length; i++) assert.ok(Math.abs(read(i) - x[i]) < 1 / 8388607 + 1e-9, 'sample ' + i);
});

test('WAV: 16-bit dither keeps a very quiet fade alive and is the same on every export', () => {
  // A sine at -100 dBFS: below one 16-bit step; without dither it would round to silence
  const n = 44100;
  const x = new Float32Array(n).map((_, i) => 0.00001 * Math.sin((2 * Math.PI * 440 * i) / 44100));
  const a = DSP.encodeWav([x], 44100, 16);
  const b = DSP.encodeWav([x], 44100, 16);
  assert.deepEqual(a, b, 'deterministic');
  const dv = new DataView(a.buffer, a.byteOffset, a.byteLength);
  assert.equal(dv.getUint16(34, true), 16);
  let nonZero = 0;
  let corr = 0;
  for (let i = 0; i < n; i++) {
    const s = dv.getInt16(44 + i * 2, true);
    if (s !== 0) nonZero++;
    corr += s * Math.sin((2 * Math.PI * 440 * i) / 44100);
  }
  assert.ok(nonZero > n / 4, 'dither noise present');
  assert.ok(corr > 0, 'the sine survives in the dithered signal');
  // Full scale still fits
  const loud = DSP.encodeWav([new Float32Array([1, -1])], 44100, 16);
  const dl = new DataView(loud.buffer, loud.byteOffset, loud.byteLength);
  assert.ok(dl.getInt16(44, true) >= 32766 && dl.getInt16(46, true) <= -32766);
});

test('MP3: an Info frame in front gives decoders the encoder delay and the padding (gapless)', () => {
  const lame = new Function(fs.readFileSync(path.join(__dirname, '../src/vendor/lame.all.js'), 'utf8') + '\nreturn lamejs;')();
  const crc16 = (bytes, to) => {
    let c = 0;
    for (let i = 0; i < to; i++) {
      c ^= bytes[i];
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xa001 : c >>> 1;
    }
    return c;
  };
  const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  for (const [sr, kbps, chN] of [[44100, 192, 2], [44100, 128, 1], [48000, 320, 2]]) {
    const n = sr + 333; // not a whole number of frames
    const x = new Float32Array(n).map((_, i) => 0.3 * Math.sin((2 * Math.PI * 440 * i) / sr));
    const bytes = DSP.encodeMp3(chN === 2 ? [x, x] : [x], sr, kbps, lame);
    const at = 4 + (chN === 2 ? 32 : 17);
    assert.equal(String.fromCharCode(...bytes.slice(at, at + 4)), 'Info', sr + ' ' + kbps + ' ' + chN);
    const frames = u32(bytes, at + 8);
    assert.equal(u32(bytes, at + 12), bytes.length, 'bytes');
    // The audio frames after the tag frame: as many as it says
    const tagLen = Math.floor((144000 * kbps) / sr);
    let count = 0;
    for (let o = tagLen; o < bytes.length; count++) {
      assert.equal(bytes[o], 0xff);
      o += Math.floor((144000 * kbps) / sr) + ((bytes[o + 2] >> 1) & 1);
    }
    assert.equal(count, frames);
    const lameAt = at + 120;
    assert.equal(String.fromCharCode(...bytes.slice(lameAt, lameAt + 4)), 'LAME');
    const dp = (bytes[lameAt + 21] << 16) | (bytes[lameAt + 22] << 8) | bytes[lameAt + 23];
    assert.equal(dp >> 12, 576, 'encoder delay');
    assert.equal(frames * 1152 - 576 - (dp & 4095), n, 'a decoder keeps exactly the samples encoded');
    assert.equal((bytes[lameAt + 34] << 8) | bytes[lameAt + 35], crc16(bytes, lameAt + 34), 'the tag CRC');
  }

  // Low-bitrate MPEG-1 stream (48 kbps stereo at 48 kHz -> 144-byte audio frames < 192-byte Info/LAME header):
  // lameInfoFrame must step up the Info frame bitrate so the 192-byte LAME tag and CRC are not truncated.
  const lowFrameLen = Math.floor((144000 * 48) / 48000); // 144 bytes
  const fakeAudio = new Uint8Array(lowFrameLen * 2);
  for (let f = 0; f < 2; f++) {
    const o = f * lowFrameLen;
    fakeAudio[o] = 0xff;
    fakeAudio[o + 1] = 0xfb;
    fakeAudio[o + 2] = (3 << 4) | (1 << 2); // br index 3 = 48 kbps, sr index 1 = 48000 Hz
    fakeAudio[o + 3] = 0x04; // stereo
  }
  const fakeEnc = function () {};
  fakeEnc.prototype.encodeBuffer = function () { return fakeAudio; };
  fakeEnc.prototype.flush = function () { return new Int8Array(0); };
  const tagged = DSP.encodeMp3([new Float32Array(1500), new Float32Array(1500)], 48000, 48, { Mp3Encoder: fakeEnc });
  const at = 36;
  const lameAt = at + 120;
  assert.ok(tagged.length >= 192 + fakeAudio.length, `expected Info frame >= 192 bytes, got total ${tagged.length}`);
  assert.equal(String.fromCharCode(...tagged.slice(at, at + 4)), 'Info');
  assert.equal(String.fromCharCode(...tagged.slice(lameAt, lameAt + 4)), 'LAME');
  assert.equal((tagged[lameAt + 34] << 8) | tagged[lameAt + 35], crc16(tagged, lameAt + 34), 'low-bitrate Info frame CRC');
});
