'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

require('../src/js/dsp.js');
require('../src/js/scenes.js');
require('../src/js/library.js');

const { VFX } = globalThis;
const ROOT = path.join(__dirname, '..');
const SR = 44100;

test('Library.loopTo makes a seamless loop: no level dip or bump at the crossfades', () => {
  // A steady noise clip; looping it must keep the level steady across the joins (equal-power crossfade)
  const rand = VFX.DSP.rng(1);
  const clip = new Float32Array(SR * 2).map(() => rand() * 2 - 1);
  const out = VFX.Library._loopTo(clip, SR * 7, Math.round(0.5 * SR));
  assert.equal(out.length, SR * 7);
  const rmsAt = (a, b) => {
    let s = 0;
    for (let i = a; i < b; i++) s += out[i] * out[i];
    return Math.sqrt(s / (b - a));
  };
  const base = rmsAt(0, SR);
  for (let t = 0.1; t < 6.8; t += 0.25) {
    const r = rmsAt(Math.round(t * SR), Math.round((t + 0.2) * SR));
    assert.ok(r > base * 0.75 && r < base * 1.3, `level at ${t.toFixed(2)} s is ${(r / base).toFixed(2)} of normal`);
  }
});

test('Library.splitEvents finds separate barks and keeps their tails; sequenceEvents fills the length', () => {
  const clip = new Float32Array(SR * 4);
  const burst = (at, len) => { for (let i = 0; i < len * SR; i++) clip[Math.round(at * SR) + i] = Math.sin(i / 7) * 0.8; };
  burst(0.5, 0.2);
  burst(1.2, 0.25);
  burst(2.5, 0.2);
  const events = VFX.Library._splitEvents([clip], SR, 0.3);
  assert.equal(events.length, 3);
  assert.ok(events[0][0] <= 0.5 * SR && events[0][1] >= 0.7 * SR + 0.1 * SR, 'event keeps pre-roll and tail');

  const merged = VFX.Library._splitEvents([clip], SR, 1.0);
  assert.equal(merged.length, 2, 'silences shorter than split are merged into one event');

  const out = VFX.Library._sequenceEvents([clip], SR, SR * 20, { split: 0.3, burst: [1, 3], within: [0.1, 0.3], between: [1, 2] }, VFX.DSP.rng(7));
  assert.equal(out.length, 2);
  assert.equal(out[0].length, SR * 20);
  let active = 0;
  for (let s = 0; s < 20; s++) {
    let e = 0;
    for (let i = s * SR; i < (s + 1) * SR; i++) e += out[0][i] * out[0][i];
    if (e > 1) active++;
  }
  assert.ok(active >= 6 && active <= 18, `events spread over the whole length (${active} of 20 s active)`);
});

test('Lite edition (no embedded library) uses procedural sounds everywhere', () => {
  assert.equal(VFX.Library.isFull(), false);
  assert.equal(VFX.Library.source('scene', 'rain'), 'synth');
});

test('sound library: licenses allowed, credits complete, ids exist, MP3 files present', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/sound-library.json'), 'utf8'));
  const sceneIds = new Set(VFX.SC.SCENES.map((s) => s.id));
  const stingerIds = new Set(VFX.SC.STINGERS.map((s) => s.id));
  const allowed = /^(CC0( 1\.0)?|Public domain|CC BY [1-4]\.0)$/;
  for (const s of manifest.sounds) {
    assert.match(s.license, allowed, `${s.id}: license "${s.license}" is not CC0 / public domain / CC BY`);
    assert.ok(s.title && s.author && s.source && /^https:\/\//.test(s.page), `${s.id}: incomplete credit`);
    // either downloaded by the tool, or a Freesound file the user downloaded into sounds-inbox/
    assert.ok(/^https:\/\//.test(s.download || '') || (s.source === 'Freesound' && /^sounds-inbox\//.test(s.file || '')), `${s.id}: no source file`);
    assert.ok(s.kind === 'scene' ? sceneIds.has(s.id) : stingerIds.has(s.id), `${s.id}: not a known ${s.kind}`);
  }
  const libFile = path.join(ROOT, 'src/sounds/library.json');
  if (!fs.existsSync(libFile)) return; // library not built on this machine
  const lib = JSON.parse(fs.readFileSync(libFile, 'utf8'));
  for (const e of lib.sounds) {
    assert.ok(fs.existsSync(path.join(ROOT, 'src/sounds', e.file)), `missing ${e.file}`);
    assert.match(e.credit.license, allowed);
    assert.ok(manifest.sounds.some((s) => s.kind === e.kind && s.id === e.id), `${e.id} not in tools/sound-library.json`);
  }
});
