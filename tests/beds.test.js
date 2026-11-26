'use strict';

// Background sounds: one loudness for every sound (levelBed), and loop windows that do not jump in level at the
// seam (library.js bestLoopWindow).

const test = require('node:test');
const assert = require('node:assert/strict');

for (const f of ['dsp', 'scenes', 'worker', 'presets', 'loudness', 'library', 'engine']) require('../src/js/' + f + '.js');

const { VFX } = globalThis;
VFX.Engine.create({}); // defines VFX.levelBed
const SR = 44100;
const L = VFX.Loudness;

function noise(sec, gainOf, seed) {
  const rnd = VFX.DSP.rng(seed || 3);
  const n = Math.round(sec * SR);
  const l = new Float32Array(n);
  const r = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const g = gainOf(i / SR);
    l[i] = (rnd() * 2 - 1) * g;
    r[i] = (rnd() * 2 - 1) * g;
  }
  return [l, r];
}

test('levelBed brings sounds to -19 LUFS, within +6 / -10 dB and below the peak cap', () => {
  const quiet = noise(10, () => 0.01);
  const loud = noise(10, () => 0.2);
  const mid = noise(10, () => 0.05);
  const huge = noise(10, () => 0.5);
  const before = L.integrated(huge, SR).lufs;
  for (const s of [quiet, loud, mid, huge]) VFX.levelBed(s);
  const lq = L.integrated(quiet, SR).lufs;
  assert.ok(Math.abs(L.integrated(mid, SR).lufs - -19) < 0.3);
  assert.ok(Math.abs(L.integrated(loud, SR).lufs - -19) < 0.3);
  assert.ok(lq < -19.5, 'a very quiet sound gets at most +6 dB: ' + lq);
  assert.ok(Math.abs(L.integrated(huge, SR).lufs - (before - 10)) < 0.3, 'and a very loud one at most -10 dB');
  for (const s of [quiet, loud, mid, huge]) assert.ok(L.samplePeak(s) <= 0.9501);
  // Silence stays silence
  const silent = [new Float32Array(SR), new Float32Array(SR)];
  VFX.levelBed(silent);
  assert.equal(L.samplePeak(silent), 0);
});

test('levelBed keeps the lows of a sound that asks for a lower cut (the pump drone, 40-80 Hz)', () => {
  // 45 Hz and 300 Hz at the same level; their ratio after levelling (amplitudes over the last 2 s, whole cycles)
  const twoTone = () => {
    const x = new Float32Array(4 * SR);
    for (let i = 0; i < x.length; i++) x[i] = 0.1 * Math.sin((2 * Math.PI * 45 * i) / SR) + 0.1 * Math.sin((2 * Math.PI * 300 * i) / SR);
    return [x, Float32Array.from(x)];
  };
  const amp = (x, f) => {
    let s = 0;
    let c = 0;
    for (let i = 2 * SR; i < 4 * SR; i++) {
      s += x[i] * Math.sin((2 * Math.PI * f * i) / SR);
      c += x[i] * Math.cos((2 * Math.PI * f * i) / SR);
    }
    return Math.hypot(s, c);
  };
  const tilt = (chs) => 20 * Math.log10(amp(chs[0], 45) / amp(chs[0], 300));
  const usual = tilt(VFX.levelBed(twoTone()));
  const low = tilt(VFX.levelBed(twoTone(), 30));
  assert.ok(usual < -3, `the usual 50 Hz cut takes 45 Hz down (${usual.toFixed(1)} dB)`);
  assert.ok(low > -1, `a 30 Hz cut keeps it (${low.toFixed(1)} dB)`);
  // Scenes that ask for one ask for 20-50 Hz, and the drone and the plant mix do
  const asks = VFX.SC.SCENES.filter((s) => s.lowCut !== undefined);
  for (const s of asks) assert.ok(s.lowCut >= 20 && s.lowCut <= 50, s.id);
  assert.deepEqual(asks.map((s) => s.id).sort(), ['plant-room', 'pump-drone']);
});

test('bestLoopWindow leaves out a loud ending, so the loop does not jump at its seam', () => {
  // 30 s at one level, the last 8 s 12 dB louder
  const clip = noise(30, (t) => (t > 22 ? 0.4 : 0.1), 9);
  const w = VFX.Library._bestLoopWindow(clip, SR);
  assert.ok(w.end <= 22.6 * SR, 'ends before the loud part: ' + (w.end / SR));
  assert.ok(w.end - w.start >= 0.6 * clip[0].length - SR / 4, 'keeps most of the clip');
  assert.ok(w.xf > 0 && w.xf <= 2 * SR);
  const out = VFX.Library._loopTo(clip[0].subarray(w.start, w.end), 90 * SR, w.xf);
  const db = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += out[i] * out[i]; return 10 * Math.log10(s / (b - a)); };
  const period = w.end - w.start - w.xf;
  for (let p = period; p + w.xf + 2 * SR < out.length; p += period) {
    assert.ok(Math.abs(db(p + w.xf, p + w.xf + 2 * SR) - db(p - 2 * SR, p)) < 1, 'seam at ' + (p / SR));
  }
  // A short clip is used whole
  const short = noise(3, () => 0.1);
  assert.equal(VFX.Library._bestLoopWindow(short, SR).end, short[0].length);
});
