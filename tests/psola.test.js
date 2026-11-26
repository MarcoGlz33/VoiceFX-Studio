'use strict';

// The target voices' TD-PSOLA: pitch marks and grains at fractional positions. Marks and grains used to land on
// whole samples, up to half a sample off the true pitch period: that jitter is noise in the upper harmonics (a
// steady vowel kept about 20 dB of harmonics-to-noise ratio below 8 kHz when its period was not a whole number
// of samples).

const test = require('node:test');
const assert = require('node:assert/strict');

require('../src/js/dsp.js');

const { VFX } = globalThis;
const DSP = VFX.DSP;
const SR = 44100;

function vowel(f0) {
  const x = new Float32Array(SR * 3);
  const formants = [[700, 110], [1220, 120], [2600, 160]];
  for (let h = 1; f0 * h < 8000; h++) {
    const f = f0 * h;
    let a = 0.02;
    for (const [fc, bw] of formants) a += 1 / (1 + Math.pow((f - fc) / bw, 2));
    for (let i = 0; i < x.length; i++) x[i] += ((0.15 * a) / h) * Math.sin((2 * Math.PI * f * i) / SR + ((h * h * 0.7) % (2 * Math.PI)));
  }
  return x;
}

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

test('target voices keep the upper harmonics clean when the period is not a whole number of samples', () => {
  for (const src of [155, 118.7]) {
    const x = vowel(src);
    for (const target of [110, 200]) {
      const y = DSP.processVoice(x, SR, { targetPitch: target, formantFollow: 1 });
      const out = DSP.trackPitch(y, SR).median;
      assert.ok(Math.abs(12 * Math.log2(out / target)) < 0.2, 'output pitch ' + out.toFixed(1) + ' Hz for ' + target);
      const db = hnrDb(y, out);
      assert.ok(db > 30, src + ' Hz to ' + target + ' Hz: HNR ' + db.toFixed(1) + ' dB');
    }
  }
});

test('TD-PSOLA time-stretching (pace < 1) keeps unvoiced consonants continuous and preserves zero-shift pitch', () => {
  const x = new Float32Array(SR * 2);
  const rng = DSP.rng(42);
  let z1 = 0;
  for (let i = 0; i < Math.floor(0.45 * SR); i++) {
    const n = (rng() * 2 - 1) * 0.25;
    x[i] = n - 0.85 * z1;
    z1 = n;
  }
  const v = vowel(150);
  for (let i = Math.floor(0.45 * SR); i < x.length; i++) {
    x[i] = v[i];
  }

  const y = DSP.processVoice(x, SR, { targetPitch: 150, pace: 0.5, formantFollow: 0 });

  const win = Math.round(0.002 * SR);
  let minRms = Infinity;
  let maxRms = 0;
  for (let start = Math.round(0.1 * SR); start + win < Math.round(0.7 * SR); start += win) {
    let s = 0;
    for (let i = 0; i < win; i++) s += y[start + i] * y[start + i];
    const r = Math.sqrt(s / win);
    if (r < minRms) minRms = r;
    if (r > maxRms) maxRms = r;
  }
  assert.ok(minRms > maxRms * 0.2, `unvoiced sibilant has periodic silence holes: minRms=${minRms.toFixed(5)} vs maxRms=${maxRms.toFixed(5)}`);

  const voicedSlice = y.subarray(Math.round(1.2 * SR), Math.round(3.5 * SR));
  const outPitch = DSP.trackPitch(voicedSlice, SR).median;
  assert.ok(Math.abs(outPitch - 150) < 5, `expected ~150 Hz when targetPitch matches input at pace=0.5, got ${outPitch.toFixed(1)} Hz`);
});

test('TD-PSOLA large downshift (233.4 Hz -> 85 Hz) has continuous grain coverage without inter-period dead gaps', () => {
  const x = vowel(233.4);
  const y = DSP.processVoice(x, SR, { targetPitch: 85, formantFollow: 0 });
  const win = Math.round(0.0015 * SR);
  let minRms = Infinity;
  let sumRms = 0;
  let count = 0;
  for (let start = Math.round(0.5 * SR); start + win < Math.round(2.5 * SR); start += Math.round(win / 2)) {
    let s = 0;
    for (let i = 0; i < win; i++) s += y[start + i] * y[start + i];
    const r = Math.sqrt(s / win);
    if (r < minRms) minRms = r;
    sumRms += r;
    count++;
  }
  const meanRms = sumRms / count;
  // (0.00 before the fold; the fold reads back and forth now, with no DC offset propping the troughs up: about 0.1)
  assert.ok(minRms > meanRms * 0.08, `inter-period dead gap on large downshift: minRms=${minRms.toFixed(5)} vs meanRms=${meanRms.toFixed(5)}`);
  const outPitch = DSP.trackPitch(y, SR).median;
  assert.ok(Math.abs(12 * Math.log2(outPitch / 85)) < 0.25, `expected ~85 Hz, got ${outPitch.toFixed(1)} Hz`);
  const db = hnrDb(y, outPitch);
  assert.ok(db > 27, `233.4 Hz -> 85 Hz HNR ${db.toFixed(1)} dB`);
});

test('TD-PSOLA female-to-male large downshift (195 Hz -> 92 Hz) does not retain input pulses and matches target', () => {
  const x = vowel(195);
  const y = DSP.processVoice(x, SR, { targetPitch: 92, formantFollow: 0.25 });
  const outPitch = DSP.trackPitch(y, SR).median;
  const centsErr = Math.abs(1200 * Math.log2(outPitch / 92));
  assert.ok(centsErr < 40, `female-to-male downshift output pitch should be ~92 Hz (err < 40 c), got ${outPitch.toFixed(1)} Hz (err ${centsErr.toFixed(1)} c)`);
});


// The middle 60 % of y: mean relative to RMS (dB), and the share of energy above 9 kHz (dB)
function dcDb(y) {
  const a = Math.floor(y.length * 0.2);
  const b = Math.floor(y.length * 0.8);
  let m = 0;
  let e = 0;
  for (let i = a; i < b; i++) {
    m += y[i];
    e += y[i] * y[i];
  }
  return 20 * Math.log10(Math.abs(m / (b - a)) / Math.sqrt(e / (b - a)));
}
function above9kDb(y) {
  const N = 32768;
  const start = Math.floor(y.length / 2 - N / 2);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = y[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  DSP.fft(re, im);
  let hi = 0;
  let all = 0;
  for (let k = 1; k < N / 2; k++) {
    const p = re[k] * re[k] + im[k] * im[k];
    all += p;
    if ((k * SR) / N > 9000) hi += p;
  }
  return 10 * Math.log10(hi / all);
}

test('TD-PSOLA: high voices (560-700 Hz, which the tracker now reads) reach their target voice', () => {
  // Periods were held at 520 Hz or slower: 650 Hz -> 300 Hz came out at 244 Hz with no harmonics left
  for (const [from, to] of [[560, 300], [650, 300], [700, 235]]) {
    const y = DSP.processVoice(vowel(from), SR, { targetPitch: to, formantFollow: 0.28 });
    const out = DSP.trackPitch(y, SR).median;
    const cents = 1200 * Math.log2(out / to);
    assert.ok(Math.abs(cents) < 15, `${from} -> ${to} Hz came out at ${out.toFixed(1)} Hz (${cents.toFixed(0)} cents)`);
    assert.ok(hnrDb(y, out) > 20, `${from} -> ${to} Hz HNR ${hnrDb(y, out).toFixed(1)} dB`);
  }
});

test('TD-PSOLA: big downshifts (woman -> man) leave no DC offset and no fizz above 9 kHz', () => {
  // The folded tail jumped back (a sawtooth: fizz) and leaned every grain the same way (an offset that cost ~11 dB HNR)
  for (const [from, to] of [[195, 92], [175, 98]]) {
    const y = DSP.processVoice(vowel(from), SR, { targetPitch: to, formantFollow: 0.25 });
    const out = DSP.trackPitch(y, SR).median;
    assert.ok(dcDb(y) < -40, `${from} -> ${to} Hz: DC ${dcDb(y).toFixed(1)} dB re RMS`);
    assert.ok(above9kDb(y) < -45, `${from} -> ${to} Hz: ${above9kDb(y).toFixed(1)} dB above 9 kHz`);
    assert.ok(hnrDb(y, out) > 33, `${from} -> ${to} Hz HNR ${hnrDb(y, out).toFixed(1)} dB`);
  }
});
