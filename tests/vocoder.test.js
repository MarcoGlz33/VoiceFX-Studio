'use strict';

// The phase vocoder's speed changes: every sound stays at its time / speed (the part-time cuts and the timeline,
// voiceToTimeline, assume it; it used to land up to 23 ms off), and speeding up no longer smears a steady vowel
// (its harmonics-to-noise ratio was 12 dB at 2x and 3.5 dB at 3x).

const test = require('node:test');
const assert = require('node:assert/strict');

require('../src/js/dsp.js');

const { VFX } = globalThis;
const DSP = VFX.DSP;
const SR = 44100;
const TIMES = [0.6, 1.1, 1.6, 2.1, 2.6];

// Short two-tone bursts (8 ms, Hann) centred at TIMES
function bursts() {
  const x = new Float32Array(Math.round(3.2 * SR));
  const half = Math.round(0.004 * SR);
  for (const t of TIMES) {
    const c = Math.round(t * SR);
    for (let i = -half; i <= half; i++) {
      const s = c + i;
      const w = 0.5 * (1 + Math.cos((Math.PI * i) / half));
      x[s] += w * 0.5 * (Math.sin((2 * Math.PI * 1000 * s) / SR) + 0.6 * Math.sin((2 * Math.PI * 2500 * s) / SR));
    }
  }
  return x;
}

function centroid(y, center, span) {
  const a = Math.max(0, Math.round((center - span) * SR));
  const b = Math.min(y.length, Math.round((center + span) * SR));
  let e = 0;
  let m = 0;
  for (let i = a; i < b; i++) {
    e += y[i] * y[i];
    m += y[i] * y[i] * i;
  }
  return m / e / SR;
}

test('speed changes keep sounds at t / speed (no shift from the vocoder frames)', () => {
  const x = bursts();
  for (const speed of [0.5, 0.7, 2]) {
    const y = DSP.processVoice(x, SR, { speed: speed });
    const offsetsMs = TIMES.map((t) => 1000 * (centroid(y, t / speed, 0.08) - t / speed));
    const mean = offsetsMs.reduce((s, v) => s + v, 0) / offsetsMs.length;
    // The old frames put sounds 10-23 ms off; a stretched burst's energy centroid itself scatters by a few ms
    assert.ok(Math.abs(mean) < 2.5, 'speed ' + speed + ': mean offset ' + mean.toFixed(2) + ' ms');
    for (const o of offsetsMs) assert.ok(Math.abs(o) < 5, 'speed ' + speed + ': offset ' + o.toFixed(2) + ' ms');
  }
});

// Power within +-3 bins of the harmonics of f0 against the rest, below 8 kHz, in the middle 0.74 s of y
function hnrDb(y, f0) {
  const N = 32768;
  const start = Math.max(0, Math.floor(y.length / 2 - N / 2));
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = (y[start + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  DSP.fft(re, im);
  const binHz = SR / N;
  let harm = 0;
  let total = 0;
  for (let k = 1; k * binHz < 8000; k++) {
    const p = re[k] * re[k] + im[k] * im[k];
    const f = k * binHz;
    total += p;
    const h = Math.round(f / f0);
    if (h >= 1 && Math.abs(f - h * f0) <= 3 * binHz) harm += p;
  }
  return 10 * Math.log10(harm / Math.max(1e-30, total - harm));
}

test('speeding up keeps a steady vowel clean (no smearing from a long analysis hop)', () => {
  // A 150 Hz vowel-like tone (harmonics shaped by three formants), 3 s
  const f0 = 150;
  const x = new Float32Array(SR * 3);
  const formants = [[700, 110], [1220, 120], [2600, 160]];
  for (let h = 1; f0 * h < 8000; h++) {
    const f = f0 * h;
    let a = 0.02;
    for (const [fc, bw] of formants) a += 1 / (1 + Math.pow((f - fc) / bw, 2));
    for (let i = 0; i < x.length; i++) x[i] += ((0.15 * a) / h) * Math.sin((2 * Math.PI * f * i) / SR + ((h * h * 0.7) % (2 * Math.PI)));
  }
  for (const speed of [0.75, 1.65, 2, 3]) {
    const db = hnrDb(DSP.processVoice(x, SR, { speed: speed }), f0);
    assert.ok(db > 33, 'speed ' + speed + ': HNR ' + db.toFixed(1) + ' dB');
  }
  // Pitch shifts up kept 27.5 dB (+4 st) and 25.6 dB (+7 st) with a hop of N / 4; about 38 and 37 dB now
  for (const st of [4, 7]) {
    const db = hnrDb(DSP.processVoice(x, SR, { pitch: st }), f0 * Math.pow(2, st / 12));
    assert.ok(db > 34, 'pitch +' + st + ' st: HNR ' + db.toFixed(1) + ' dB');
  }
});

test('phase vocoder identity phase locking preserves upper harmonics at +12 st and transient phase reset cuts pre-echo', () => {
  const f0 = 150;
  const x = new Float32Array(SR * 3);
  const formants = [[700, 110], [1220, 120], [2600, 160]];
  for (let h = 1; f0 * h < 8000; h++) {
    const f = f0 * h;
    let a = 0.02;
    for (const [fc, bw] of formants) a += 1 / (1 + Math.pow((f - fc) / bw, 2));
    for (let i = 0; i < x.length; i++) x[i] += ((0.15 * a) / h) * Math.sin((2 * Math.PI * f * i) / SR + ((h * h * 0.7) % (2 * Math.PI)));
  }
  const db12 = hnrDb(DSP.processVoice(x, SR, { pitch: 12 }), f0 * 2);
  assert.ok(db12 > 29.5, `pitch +12 st HNR ${db12.toFixed(1)} dB (target > 29.5 dB)`);

  const tr = new Float32Array(SR * 2);
  for (let i = 0; i < SR * 0.8; i++) tr[i] = 0.2 * Math.sin((2 * Math.PI * 150 * i) / SR);
  const tIdx = SR;
  tr[tIdx] = 0.9; tr[tIdx + 1] = -0.7; tr[tIdx + 2] = 0.4;
  for (let i = tIdx + 200; i < tr.length; i++) tr[i] = 0.2 * Math.sin((2 * Math.PI * 150 * (i - tIdx)) / SR);
  const yFast = DSP.processVoice(tr, SR, { speed: 1.5 });
  const targetSample = Math.round(tIdx / 1.5);
  let preE = 0;
  for (let i = targetSample - 882; i < targetSample - 44; i++) preE += yFast[i] * yFast[i];
  const preRms = Math.sqrt(preE / (882 - 44));
  assert.ok(preRms < 0.03, `pre-echo RMS before transient should be < 0.03 (-30 dB), got ${preRms.toFixed(5)}`);
});
