'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

// Load lamejs into globalThis so workerSource() and encodeMp3 can find it
const lameCode = fs.readFileSync(path.join(__dirname, '../src/vendor/lame.all.js'), 'utf8');
vm.runInThisContext(lameCode);

require('../src/js/dsp.js');
require('../src/js/scenes.js');
require('../src/js/worker.js');

const { VFX } = globalThis;
const { DSP, SC } = VFX;

const FFPROBE_CANDIDATES = [
  'C:/ffmpeg/ffprobe.exe',
  'C:/ffmpeg/bin/ffprobe.exe',
  'ffprobe',
];

function findFfprobe() {
  for (const p of FFPROBE_CANDIDATES) {
    try {
      if (p.includes('/') && !fs.existsSync(p)) continue;
      execFileSync(p, ['-version'], { stdio: 'ignore' });
      return p;
    } catch (_) {
      // continue
    }
  }
  return null;
}

const FFPROBE = findFfprobe();

function dominantFreq(buf, sr) {
  const N = 4096;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const start = Math.max(0, (buf.length >> 1) - (N >> 1));
  for (let n = 0; n < N && start + n < buf.length; n++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * n) / N));
    re[n] = buf[start + n] * w;
  }
  DSP.fft(re, im);
  let bestK = 1;
  let bestMag = 0;
  for (let k = 1; k < N >> 1; k++) {
    const m = Math.hypot(re[k], im[k]);
    if (m > bestMag) {
      bestMag = m;
      bestK = k;
    }
  }
  return (bestK * sr) / N;
}

function stats(buf) {
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i];
    if (!Number.isFinite(v)) throw new Error('Non-finite sample at ' + i);
    sumSq += v * v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
  }
  return { rms: Math.sqrt(sumSq / Math.max(1, buf.length)), peak };
}

test('DSP.rng is deterministic and bounded in [0, 1)', () => {
  const r1 = DSP.rng(42);
  const r2 = DSP.rng(42);
  const r3 = DSP.rng(99);
  for (let i = 0; i < 1000; i++) {
    const v1 = r1();
    const v2 = r2();
    assert.equal(v1, v2);
    assert.ok(v1 >= 0 && v1 < 1);
  }
  assert.notEqual(DSP.rng(42)(), r3());
});

test('DSP.fft and DSP.ifft round-trip and satisfy Parseval theorem', () => {
  const N = 2048;
  const rand = DSP.rng(123);
  const orig = new Float64Array(N);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  let timeEnergy = 0;
  for (let i = 0; i < N; i++) {
    orig[i] = rand() * 2 - 1;
    re[i] = orig[i];
    timeEnergy += orig[i] * orig[i];
  }

  DSP.fft(re, im);
  let freqEnergy = 0;
  for (let k = 0; k < N; k++) {
    freqEnergy += re[k] * re[k] + im[k] * im[k];
  }
  freqEnergy /= N;
  assert.ok(Math.abs(timeEnergy - freqEnergy) < 1e-9);

  DSP.ifft(re, im);
  for (let i = 0; i < N; i++) {
    assert.ok(Math.abs(re[i] - orig[i]) < 1e-11);
    assert.ok(Math.abs(im[i]) < 1e-11);
  }
});

test('DSP.processVoice returns exact copy on neutral params and transforms pitch/speed/effects cleanly', () => {
  const sr = DSP.SR;
  const len = sr; // 1.0s
  const sine440 = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    sine440[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sr);
  }

  // Neutral pass must return an exact sample-for-sample copy
  const neutral = DSP.processVoice(sine440, sr, {});
  assert.equal(neutral.length, sine440.length);
  assert.notEqual(neutral.buffer, sine440.buffer, 'Neutral pass must return a copy, not the same buffer');
  for (let i = 0; i < len; i++) {
    assert.equal(neutral[i], sine440[i]);
  }

  // +12 semitones -> ~880 Hz
  const upOct = DSP.processVoice(sine440, sr, { pitch: 12 });
  const fUp = dominantFreq(upOct, sr);
  assert.ok(Math.abs(fUp - 880) < 25, `Expected ~880 Hz, got ${fUp}`);

  // -12 semitones -> ~220 Hz
  const downOct = DSP.processVoice(sine440, sr, { pitch: -12 });
  const fDown = dominantFreq(downOct, sr);
  assert.ok(Math.abs(fDown - 220) < 20, `Expected ~220 Hz, got ${fDown}`);

  // Speed 2x -> half length; Speed 0.5x -> double length
  const fast = DSP.processVoice(sine440, sr, { speed: 2 });
  assert.equal(fast.length, Math.round(len / 2));
  const slow = DSP.processVoice(sine440, sr, { speed: 0.5 });
  assert.equal(slow.length, Math.round(len * 2));

  // Formant shift only, plus robot, whisper, bitcrush, vibrato
  const combo = DSP.processVoice(sine440, sr, {
    pitch: 4,
    formant: -5,
    vibratoRate: 6,
    vibratoDepth: 1.0,
    robot: 0.5,
    robotPitch: 115,
    whisper: 0.3,
    crushBits: 6,
    crushRate: 4,
  });
  const st = stats(combo);
  assert.ok(st.rms > 0.05 && st.peak <= 1.0);
});

// Voice-like test tone: harmonics shaped by three vowel formants, pitch gliding from f0a to f0b
function vowelGlide(f0a, f0b, sec, sr) {
  const n = Math.round(sec * sr);
  const out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const f0 = f0a * Math.pow(f0b / f0a, i / n);
    ph += f0 / sr;
    let s = 0;
    for (let h = 1; h * f0 < 5000; h++) {
      const f = h * f0;
      const g = (1 / (1 + ((f - 650) / 180) ** 2) + 0.6 / (1 + ((f - 1100) / 220) ** 2) + 0.25 / (1 + ((f - 2500) / 300) ** 2) + 0.05) / h;
      s += g * Math.sin(2 * Math.PI * h * ph);
    }
    out[i] = s * 0.12 * Math.min(1, i / 2000, (n - i) / 2000);
  }
  return out;
}

function pitchSpread(x, sr) {
  const t = DSP.trackPitch(x, sr);
  const st = Array.from(t.f0).filter((f) => f > 0).map((f) => 12 * Math.log2(f));
  const mean = st.reduce((a, b) => a + b, 0) / st.length;
  return { median: t.median, sd: Math.sqrt(st.reduce((a, b) => a + (b - mean) ** 2, 0) / st.length), voiced: st.length / t.f0.length };
}

test('DSP.trackPitch follows a voice pitch glide and finds its median', () => {
  const sr = DSP.SR;
  const t = DSP.trackPitch(vowelGlide(120, 180, 2, sr), sr);
  const v = Array.from(t.f0).filter((f) => f > 0);
  assert.ok(v.length / t.f0.length > 0.9, 'voiced almost throughout');
  assert.ok(Math.abs(v[2] - 121) < 4, `start ${v[2]}`);
  assert.ok(Math.abs(v[v.length - 3] - 178) < 5, `end ${v[v.length - 3]}`);
  assert.ok(Math.abs(t.median - Math.sqrt(120 * 180)) < 4, `median ${t.median}`);
  const silent = DSP.trackPitch(new Float32Array(sr), sr);
  assert.equal(silent.median, 0);
});

test('DSP.processVoice expression controls: intonation, target pitch, tremor, pace, pitch lift, breath', () => {
  const sr = DSP.SR;
  const glide = vowelGlide(120, 180, 2, sr);
  const input = pitchSpread(glide, sr);
  assert.ok(input.sd > 1.5, 'the glide spans several semitones');

  const flat = pitchSpread(DSP.processVoice(glide, sr, { intonation: 0 }), sr);
  assert.ok(flat.sd < 0.2, `intonation 0 = monotone (spread ${flat.sd} st)`);
  assert.ok(Math.abs(flat.median - input.median) < 4, 'the monotone sits on the median pitch');
  const lively = pitchSpread(DSP.processVoice(glide, sr, { intonation: 2 }), sr);
  assert.ok(Math.abs(lively.sd / input.sd - 2) < 0.25, `intonation 2 doubles the melody (${lively.sd} vs ${input.sd})`);

  // Target pitch lands on the requested median whatever the input, contour kept
  for (const target of [95, 220]) {
    const out = pitchSpread(DSP.processVoice(glide, sr, { targetPitch: target, formantFollow: 0.25 }), sr);
    assert.ok(Math.abs(out.median - target) < target * 0.03, `target ${target} Hz -> ${out.median}`);
    assert.ok(Math.abs(out.sd - input.sd) < 0.3, 'melody kept');
  }
  const low = vowelGlide(100, 100, 1.5, sr);
  const high = vowelGlide(230, 230, 1.5, sr);
  const fromLow = pitchSpread(DSP.processVoice(low, sr, { targetPitch: 200 }), sr).median;
  const fromHigh = pitchSpread(DSP.processVoice(high, sr, { targetPitch: 200 }), sr).median;
  assert.ok(Math.abs(fromLow - 200) < 6 && Math.abs(fromHigh - 200) < 6, `same target from a low and a high voice: ${fromLow}, ${fromHigh}`);
  assert.deepEqual(DSP.processVoice(low, sr, { targetPitch: 20 }), low, 'below 50 Hz the target is off');

  const steady = vowelGlide(150, 150, 2, sr);
  const shaky = pitchSpread(DSP.processVoice(steady, sr, { tremor: 0.7 }), sr);
  assert.ok(shaky.sd > 0.25, `tremor makes the pitch wobble (${shaky.sd} st)`);
  assert.ok(Math.abs(DSP.processVoice(steady, sr, { pace: 0.8 }).length / steady.length - 1.25) < 0.01, 'pace 0.8 = 25% longer');
  const lifted = pitchSpread(DSP.processVoice(steady, sr, { pitch: 2, exPitch: 10 }), sr);
  assert.ok(Math.abs(lifted.median - 300) < 6, `pitch + exPitch add up (+12 st -> ${lifted.median})`);
  const breathy = DSP.processVoice(steady, sr, { breath: 1 });
  assert.ok(pitchSpread(breathy, sr).voiced < 0.3, 'full breath = a whisper with no pitch');
  assert.deepEqual(DSP.processVoice(steady, sr, { exPitch: 0, pace: 1, intonation: 1, tremor: 0, breath: 0, targetPitch: 0, formantFollow: 0 }), steady, 'neutral expression = exact copy');
});

test('DSP.makeIR generates valid stereo impulse responses for all reverb types', () => {
  const types = ['none', 'room', 'bathroom', 'car', 'hall', 'cathedral', 'cave', 'stadium', 'hangar', 'plate', 'spring', 'closet', 'booth', 'stairwell', 'tunnel', 'chamber', 'cistern', 'forest', 'bucket'];
  for (const t of types) {
    const [L, R] = DSP.makeIR(DSP.SR, t, 101);
    assert.equal(L.length, R.length);
    const sL = stats(L);
    const sR = stats(R);
    assert.ok(sL.peak <= 1.0 && sR.peak <= 1.0);
    if (t !== 'none') {
      assert.ok(L.length > 5000);
      assert.ok(sL.rms > 0.001 && sR.rms > 0.001);
      // Stereo channels must differ
      let diff = 0;
      for (let i = 0; i < L.length; i++) diff += Math.abs(L[i] - R[i]);
      assert.ok(diff > 1.0, `Expected stereo difference for IR ${t}`);
    }
  }
});

test('DSP.voiceEnvelope tracks speech vs silence in 0..1', () => {
  const sr = DSP.SR;
  const x = new Float32Array(sr * 2);
  // First 1s active tone, second 1s silence
  for (let i = 0; i < sr; i++) {
    x[i] = 0.5 * Math.sin((2 * Math.PI * 220 * i) / sr);
  }
  const env = DSP.voiceEnvelope(x, sr, 0.02);
  assert.equal(env.length, 100);
  for (let i = 0; i < env.length; i++) {
    assert.ok(env[i] >= 0 && env[i] <= 1);
  }
  assert.ok(env[25] > 0.7, `Active region envelope should be high (${env[25]})`);
  assert.ok(env[95] < 0.15, `Silent region envelope should decay (${env[95]})`);
});

test('SC.renderScene generates all stereo scenes with balanced RMS (~0.12) and peak <= 0.9', () => {
  assert.equal(SC.SCENES.length, 77);
  assert.equal(new Set(SC.SCENES.map((s) => s.id)).size, 77, 'scene ids must be unique');
  // Sharp, sparse sounds reach the 0.88 peak cap long before RMS 0.12: they must be peak-limited instead
  const SPARSE = new Set(['clock-ticking', 'dispatch-chatter']);
  for (const sc of SC.SCENES) {
    const [L, R] = SC.renderScene(sc.id, DSP.SR, 1.5, 555);
    assert.equal(L.length, Math.round(DSP.SR * 1.5));
    assert.equal(R.length, L.length);
    const sL = stats(L);
    const sR = stats(R);
    const stereoRms = Math.sqrt((sL.rms * sL.rms + sR.rms * sR.rms) / 2);
    if (SPARSE.has(sc.id)) {
      assert.ok(Math.max(sL.peak, sR.peak) > 0.8 && stereoRms > 0.015, `Sparse scene ${sc.id} too quiet: ${stereoRms}`);
    } else {
      assert.ok(stereoRms > 0.06 && stereoRms < 0.18, `Scene ${sc.id} RMS out of range: ${stereoRms}`);
    }
    assert.ok(sL.peak <= 0.9 && sR.peak <= 0.9, `Scene ${sc.id} peak > 0.9`);

    // Determinism check
    const [L2] = SC.renderScene(sc.id, DSP.SR, 1.5, 555);
    assert.equal(L[100], L2[100]);
  }
});

// Average power spectrum of x (Hann frames of n samples, half overlapping) and the share of it in [lo, hi] Hz
function powerSpectrum(x, n) {
  const ps = new Float64Array(n / 2 + 1);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let at = 0; at + n <= x.length; at += n / 2) {
    for (let i = 0; i < n; i++) {
      re[i] = x[at + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
      im[i] = 0;
    }
    DSP.fft(re, im);
    for (let k = 0; k <= n / 2; k++) ps[k] += re[k] * re[k] + im[k] * im[k];
  }
  return ps;
}
function bandShare(ps, n, sr, lo, hi) {
  let inBand = 0;
  let all = 0;
  for (let k = 1; k < ps.length; k++) {
    const f = (k * sr) / n;
    if (f < 15) continue;
    all += ps[k];
    if (f >= lo && f <= hi) inBand += ps[k];
  }
  return inBand / all;
}
const monoOf = (L, R) => L.map((v, i) => 0.5 * (v + R[i]));
// RMS of x in frames of `hop` samples
function frameRms(x, hop) {
  const out = [];
  for (let at = 0; at + hop <= x.length; at += hop) {
    let s = 0;
    for (let i = at; i < at + hop; i++) s += x[i] * x[i];
    out.push(Math.sqrt(s / hop));
  }
  return out;
}

test('Industrial plant sounds: drone at 40-80 Hz, roar at 60-500 Hz, fan and mains hum tones', () => {
  const sr = DSP.SR;
  const n = 16384;
  const spectrum = (id) => {
    const [L, R] = SC.renderScene(id, sr, 12, 2025);
    return powerSpectrum(monoOf(L, R), n);
  };
  const drone = bandShare(spectrum('pump-drone'), n, sr, 40, 80);
  assert.ok(drone > 0.9, `pump drone: ${(drone * 100).toFixed(1)} % of its energy at 40-80 Hz`);
  const roar = bandShare(spectrum('hvac-roar'), n, sr, 60, 500);
  assert.ok(roar > 0.9, `HVAC roar: ${(roar * 100).toFixed(1)} % of its energy at 60-500 Hz`);

  // Fan hum: tones, its strongest at 55-120 Hz, with the 60 Hz mains family and the strongest tone's 2nd harmonic
  const ps = spectrum('fan-hum');
  const bin = (f) => Math.round((f * n) / sr);
  const at = (f) => Math.max(ps[bin(f) - 1], ps[bin(f)], ps[bin(f) + 1]);
  let top = 0;
  let topHz = 0;
  for (let k = bin(30); k <= bin(1000); k++) {
    if (ps[k] > top) {
      top = ps[k];
      topHz = (k * sr) / n;
    }
  }
  assert.ok(topHz >= 55 && topHz <= 120, `strongest hum tone at ${topHz.toFixed(1)} Hz`);
  for (const f of [60, 120, 2 * topHz]) {
    assert.ok(at(f) > top / 100, `a tone at ${f.toFixed(1)} Hz, within 20 dB of the strongest`);
  }
  // ...and between the tones only a little air, at least 30 dB down (the median of 40-400 Hz is the floor)
  const floor = Array.from(ps.slice(bin(40), bin(400))).sort((a, b) => a - b)[Math.floor((bin(400) - bin(40)) / 2)];
  assert.ok(floor < top / 1000, `the floor between the tones: ${(10 * Math.log10(floor / top)).toFixed(1)} dB`);
  assert.ok(bandShare(ps, n, sr, 55, 400) > 0.95, 'the hum is low tones');
});

test('Industrial plant sounds: close breathing at 400 Hz - 2 kHz, 12-15 breaths a minute', () => {
  const sr = DSP.SR;
  for (const seed of [2025, 9]) {
    const [L, R] = SC.renderScene('respirator', sr, 30, seed);
    const x = monoOf(L, R);
    const share = bandShare(powerSpectrum(x, 16384), 16384, sr, 400, 2000);
    assert.ok(share > 0.9, `breathing: ${(share * 100).toFixed(1)} % of its energy at 400 Hz - 2 kHz`);
    // The rhythm: the 50 ms envelope repeats every 4-5 s (looked for at 2.5-6 s)
    const env = frameRms(x, Math.round(0.05 * sr));
    const mean = env.reduce((a, b) => a + b, 0) / env.length;
    let best = -Infinity;
    let lag = 0;
    for (let k = 50; k <= 120; k++) {
      let s = 0;
      for (let i = 0; i + k < env.length; i++) s += (env[i] - mean) * (env[i + k] - mean);
      if (s > best) {
        best = s;
        lag = k;
      }
    }
    const perMin = 60 / (lag * 0.05);
    assert.ok(perMin >= 12 && perMin <= 15.5, `seed ${seed}: ${perMin.toFixed(1)} breaths a minute`);
    // Breaths with pauses between them, and close (the same in both ears, near the middle)
    const sorted = env.slice().sort((a, b) => a - b);
    const depth = 20 * Math.log10(sorted[Math.floor(sorted.length * 0.95)] / Math.max(1e-9, sorted[Math.floor(sorted.length * 0.05)]));
    assert.ok(depth > 30, `breathing swells and stops (${depth.toFixed(1)} dB)`);
    let lr = 0;
    let ll = 0;
    let rr = 0;
    for (let i = 0; i < L.length; i++) {
      lr += L[i] * R[i];
      ll += L[i] * L[i];
      rr += R[i] * R[i];
    }
    assert.ok(lr / Math.sqrt(ll * rr) > 0.9, 'close: nearly the same in both channels');
    assert.ok(Math.abs(10 * Math.log10(ll / rr)) < 1.5, 'near the middle');
  }
});

test('Industrial plant sounds: process sounds are sparse, start early, never fall into a beat, and keep their start', () => {
  const sr = DSP.SR;
  const [L, R] = SC.renderScene('process-sounds', sr, 60, 2025);
  // Strong onsets: a 20 ms frame 10 dB over the loudest of the 200 ms before it, within 35 dB of the loudest
  const hop = Math.round(0.02 * sr);
  const e = frameRms(monoOf(L, R), hop).map((v) => v * v);
  const top = Math.max(...e);
  const on = [];
  for (let f = 10; f < e.length; f++) {
    const before = Math.max(...e.slice(f - 10, f));
    if (e[f] > 10 * before && e[f] > top * Math.pow(10, -3.5) && (on.length === 0 || f - on[on.length - 1] > 10)) on.push(f);
  }
  assert.ok(on.length >= 5 && on.length <= 30, `${on.length} strong events in a minute`);
  assert.ok(on[0] * 0.02 < 1.5, `the first one early (${(on[0] * 0.02).toFixed(2)} s)`);
  const gaps = on.slice(1).map((f, i) => (f - on[i]) * 0.02);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) * (b - mean), 0) / gaps.length);
  assert.ok(sd / mean > 0.4, `irregular gaps (mean ${mean.toFixed(2)} s, spread ${(sd / mean).toFixed(2)})`);

  // A longer render begins with the same sounds (only the level differs: each render is levelled as a whole)
  const [S] = SC.renderScene('process-sounds', sr, 12, 2025);
  let xy = 0;
  let xx = 0;
  let yy = 0;
  for (let i = 0; i < 8 * sr; i++) {
    xy += S[i] * L[i];
    xx += S[i] * S[i];
    yy += L[i] * L[i];
  }
  assert.ok(xy / Math.sqrt(xx * yy) > 0.999, 'the first 8 s match');
});

// Strong onsets of x: a 20 ms frame 10 dB over the loudest of the 200 ms before it, within 35 dB of the loudest
function strongOnsets(x, sr) {
  const e = frameRms(x, Math.round(0.02 * sr)).map((v) => v * v);
  const top = Math.max(...e);
  const on = [];
  for (let f = 10; f < e.length; f++) {
    const before = Math.max(...e.slice(f - 10, f));
    if (e[f] > 10 * before && e[f] > top * Math.pow(10, -3.5) && (on.length === 0 || f - on[on.length - 1] > 10)) on.push(f);
  }
  return on;
}

test('Sound settings: events a minute, alarm interval (or off) and breaths a minute change the plant sounds', () => {
  const sr = DSP.SR;
  // Every setting a scene lists exists, within its range; no settings given means the defaults
  const keys = SC.CONTROLS.map((c) => c.key);
  for (const sc of SC.SCENES) for (const k of sc.controls || []) assert.ok(keys.includes(k), `${sc.id}: unknown setting ${k}`);
  for (const c of SC.CONTROLS) assert.ok(c.default >= c.min && c.default <= c.max && c.label && c.help, c.key);
  const defaults = Object.fromEntries(SC.CONTROLS.map((c) => [c.key, c.default]));
  assert.deepEqual(SC.renderScene('plant-room', sr, 3, 5)[0], SC.renderScene('plant-room', sr, 3, 5, defaults)[0]);

  // Busier: more events (strong ones; far and quiet events are not counted, so fewer than set)
  const count = (busy) => {
    const [L, R] = SC.renderScene('process-sounds', sr, 60, 2025, { busy, alarm: 0 });
    return strongOnsets(monoOf(L, R), sr).length;
  };
  const few = count(4);
  const usual = count(15);
  const many = count(40);
  assert.ok(few <= 6 && few < usual && usual < many, `events a minute 4 / 15 / 40: ${few} / ${usual} / ${many} strong ones`);

  // The alarm: the part of a render that the same render without an alarm does not have (the events are the same;
  // only the level differs, matched over the first 2.5 s, before any alarm)
  const alarmStarts = (every) => {
    const [A] = SC.renderScene('process-sounds', sr, 60, 2025, { busy: 4, alarm: 0 });
    const [B] = SC.renderScene('process-sounds', sr, 60, 2025, { busy: 4, alarm: every });
    let ab = 0;
    let bb = 0;
    for (let i = 0; i < 2.5 * sr; i++) {
      ab += A[i] * B[i];
      bb += B[i] * B[i];
    }
    const g = ab / bb;
    const e = frameRms(B.map((v, i) => v * g - A[i]), Math.round(0.25 * sr));
    const top = Math.max(...e);
    const starts = [];
    let quiet = 99;
    for (let f = 0; f < e.length; f++) {
      if (top > 1e-6 && e[f] > top * 0.05) {
        if (quiet > 6) starts.push(f * 0.25);
        quiet = 0;
      } else quiet++;
    }
    return starts;
  };
  const often = alarmStarts(15);
  assert.ok(often.length >= 3 && often[0] <= 5, `alarm every 15 s: at ${often.join(', ')} s`);
  const usualAlarm = alarmStarts(50);
  assert.ok(usualAlarm.length >= 1 && usualAlarm.length <= 2 && usualAlarm[0] >= 5.5 && usualAlarm[0] <= 16.5, `alarm every 50 s: at ${usualAlarm.join(', ')} s`);
  assert.deepEqual(alarmStarts(0), [], 'alarm off');

  // Breaths a minute: the breathing's 50 ms envelope repeats at the set rate (each breath varies a little)
  for (const breath of [8, 24]) {
    const [L, R] = SC.renderScene('respirator', sr, 60, 2025, { breath });
    const env = frameRms(monoOf(L, R), Math.round(0.05 * sr));
    const mean = env.reduce((a, b) => a + b, 0) / env.length;
    let best = -Infinity;
    let lag = 0;
    for (let k = 30; k <= 200; k++) {
      let s = 0;
      for (let i = 0; i + k < env.length; i++) s += (env[i] - mean) * (env[i + k] - mean);
      s /= env.length - k;
      if (s > best) {
        best = s;
        lag = k;
      }
    }
    const perMin = 60 / (lag * 0.05);
    assert.ok(Math.abs(perMin - breath) / breath < 0.08, `set to ${breath} breaths a minute, measured ${perMin.toFixed(1)}`);
  }
});

test('SC.renderStinger and SC.renderNoise generate all 18 stingers and 4 noise beds', () => {
  assert.equal(SC.STINGERS.length, 32);
  for (const st of SC.STINGERS) {
    const buf = SC.renderStinger(st.id, DSP.SR, 777);
    assert.ok(buf.length > Math.round(DSP.SR * 0.2), `Stinger ${st.id} too short`);
    const s = stats(buf);
    assert.ok(s.rms > 0.02 && s.peak <= 0.9, `Stinger ${st.id} bad stats: ${JSON.stringify(s)}`);
  }

  assert.deepEqual(SC.NOISES, ['static', 'crackle', 'hum', 'hiss']);
  for (const n of SC.NOISES) {
    const buf = SC.renderNoise(n, DSP.SR, 1.0, 888);
    assert.equal(buf.length, DSP.SR);
    const s = stats(buf);
    assert.ok(s.rms > 0.04 && s.peak <= 0.9, `Noise ${n} bad stats: ${JSON.stringify(s)}`);
  }
});

test('Self-contained workerSource() runs in isolated VM context and handles all RPC types + ffprobe check', async () => {
  const src = VFX.workerSource();
  let lastMsg = null;
  const progressValues = [];

  const sandbox = {
    Float32Array,
    Float64Array,
    Int8Array,
    Int16Array,
    Int32Array,
    Uint8Array,
    ArrayBuffer,
    DataView,
    Math,
    Number,
    String,
    Object,
    Array,
    Map,
    Error,
    setTimeout,
    postMessage(msg) {
      if (typeof msg.progress === 'number') {
        progressValues.push(msg.progress);
      } else {
        lastMsg = msg;
        replies.push(msg);
        if (waiter && msg.id === waiter.id) {
          const w = waiter;
          waiter = null;
          w.resolve(msg);
        }
      }
    },
  };
  // Jobs are queued in the worker and answered a moment later
  const replies = [];
  let waiter = null;
  const ask = (data) => new Promise((resolve) => {
    waiter = { id: data.id, resolve };
    sandbox.onmessage({ data });
  });
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  assert.equal(typeof sandbox.onmessage, 'function');

  const sr = DSP.SR;
  const testTone = new Float32Array(sr);
  for (let i = 0; i < sr; i++) {
    testTone[i] = 0.4 * Math.sin((2 * Math.PI * 330 * i) / sr);
  }

  // 1. Voice RPC
  await ask({ id: 1, type: 'voice', x: testTone, sr, params: { pitch: 5 } });
  assert.equal(lastMsg.id, 1);
  assert.equal(lastMsg.ok, true);
  assert.equal(lastMsg.result.length, sr);

  // 2. Scene RPC
  await ask({ id: 2, type: 'scene', sceneId: 'ocean', sr, seconds: 0.5 });
  assert.equal(lastMsg.id, 2);
  assert.equal(lastMsg.ok, true);
  assert.equal(lastMsg.result.length, 2);
  // the industrial plant mix uses every plant helper (reverb, metal hits, alarms) inside the worker
  await ask({ id: 21, type: 'scene', sceneId: 'plant-room', sr, seconds: 1 });
  assert.equal(lastMsg.ok, true, lastMsg.error);
  assert.equal(lastMsg.result[0].length, sr);
  assert.ok(lastMsg.result[0].some((v) => v !== 0));

  // 3. Stinger RPC
  await ask({ id: 3, type: 'stinger', stingerId: 'quindar-in', sr });
  assert.equal(lastMsg.id, 3);
  assert.equal(lastMsg.ok, true);
  assert.ok(lastMsg.result.length > 1000);

  // 4. Noise RPC
  await ask({ id: 4, type: 'noise', noiseType: 'static', sr, seconds: 0.5 });
  assert.equal(lastMsg.id, 4);
  assert.equal(lastMsg.ok, true);
  assert.equal(lastMsg.result.length, Math.round(sr * 0.5));

  // 5. IR RPC
  await ask({ id: 5, type: 'ir', irType: 'hall', sr });
  assert.equal(lastMsg.id, 5);
  assert.equal(lastMsg.ok, true);
  assert.equal(lastMsg.result.length, 2);

  // 6. WAV RPC
  await ask({ id: 6, type: 'wav', channels: [testTone, testTone], sr });
  assert.equal(lastMsg.id, 6);
  assert.equal(lastMsg.ok, true);
  const wavBytes = lastMsg.result;
  assert.equal( Buffer.from(wavBytes.slice(0, 4)).toString('ascii'), 'RIFF');

  // 7. MP3 RPC
  await ask({ id: 7, type: 'mp3', channels: [testTone, testTone], sr, kbps: 192 });
  assert.equal(lastMsg.id, 7);
  assert.equal(lastMsg.ok, true);
  assert.ok(progressValues.length > 0);
  const mp3Bytes = lastMsg.result;
  assert.ok(mp3Bytes.byteLength > 10000);

  // 8. A newer job with the same key drops the older one that has not started yet
  replies.length = 0;
  sandbox.onmessage({ data: { id: 8, type: 'ir', irType: 'room', sr, key: 'k' } });
  await ask({ id: 9, type: 'ir', irType: 'hall', sr, key: 'k' });
  assert.deepEqual(replies.map((m) => [m.id, Boolean(m.superseded), Boolean(m.ok)]), [[8, true, false], [9, false, true]]);

  if (FFPROBE) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vfx-test-'));
    try {
      const wavPath = path.join(tmpDir, 'out.wav');
      const mp3Path = path.join(tmpDir, 'out.mp3');
      fs.writeFileSync(wavPath, wavBytes);
      fs.writeFileSync(mp3Path, mp3Bytes);

      const wavInfo = JSON.parse(execFileSync(FFPROBE, [
        '-v', 'error', '-show_entries', 'stream=codec_name,sample_rate,channels', '-of', 'json', wavPath,
      ], { encoding: 'utf8' }));
      assert.equal(wavInfo.streams[0].codec_name, 'pcm_s16le');
      assert.equal(Number(wavInfo.streams[0].sample_rate), 44100);
      assert.equal(wavInfo.streams[0].channels, 2);

      const mp3Info = JSON.parse(execFileSync(FFPROBE, [
        '-v', 'error', '-show_entries', 'stream=codec_name,sample_rate,channels', '-of', 'json', mp3Path,
      ], { encoding: 'utf8' }));
      assert.equal(mp3Info.streams[0].codec_name, 'mp3');
      assert.equal(Number(mp3Info.streams[0].sample_rate), 44100);
      assert.equal(mp3Info.streams[0].channels, 2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});

test('pitch tracker: mains hum under the voice does not pull the median pitch down', () => {
  const DSP = VFX.DSP;
  const SR = 44100;
  const n = SR * 6;
  const voice = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const f0 = 110 * (1 + 0.04 * Math.sin((2 * Math.PI * 0.7 * i) / SR));
    ph += f0 / SR;
    const syl = Math.max(0, Math.sin((2 * Math.PI * 1.6 * i) / SR));
    let s = 0;
    for (let h = 1; h < 20; h++) s += Math.sin(2 * Math.PI * h * ph) / h;
    voice[i] = 0.25 * s * syl;
  }
  let e = 0;
  for (let i = 0; i < n; i++) e += voice[i] * voice[i];
  const rms = Math.sqrt(e / n);
  const clean = DSP.trackPitch(voice, SR).median;
  for (const [f, rel] of [[60, -10], [50, -10], [60, -20]]) {
    const g = rms * Math.pow(10, rel / 20);
    const hum = voice.map((v, i) => v + g * (Math.sin((2 * Math.PI * f * i) / SR) + 0.6 * Math.sin((2 * Math.PI * 2 * f * i) / SR) + 0.4 * Math.sin((2 * Math.PI * 3 * f * i) / SR)) / 1.25);
    const m = DSP.trackPitch(hum, SR).median;
    assert.ok(Math.abs(12 * Math.log2(m / clean)) < 0.3, f + ' Hz hum at ' + rel + ' dB moved the median to ' + m + ' (clean ' + clean + ')');
  }
  assert.ok(Math.abs(12 * Math.log2(clean / 110)) < 0.5, 'clean median ' + clean);

  // Off-nominal mains hum (60.15 Hz / 49.85 Hz from grid + crystal drift) and first-frame settling
  for (const f of [60.15, 49.85]) {
    const hum = voice.map((v, i) => v + 0.35 * (Math.sin((2 * Math.PI * f * i) / SR) + 0.5 * Math.sin((2 * Math.PI * 2 * f * i) / SR)));
    const tracked = DSP.trackPitch(hum, SR);
    assert.ok(Math.abs(12 * Math.log2(tracked.median / clean)) < 0.3, `off-nominal ${f} Hz hum pulled median to ${tracked.median} (clean ${clean})`);
    // Opening voiced frames (first 200 ms) must not be pulled down to 50/60 Hz by notch filter startup ring
    for (let k = 2; k < 10; k++) {
      if (tracked.f0[k] > 0) {
        assert.ok(tracked.f0[k] > 85, `frame ${k} at start pulled down to ${tracked.f0[k]} Hz by hum startup transient`);
      }
    }
  }
});

test('worker pool dispatches distinct keys with colliding hashes to idle workers instead of queuing on one slot', async () => {
  const sent = [];
  const origWorker = globalThis.Worker;
  const origBlob = globalThis.Blob;
  const origURL = globalThis.URL;
  try {
    let workerSeq = 0;
    globalThis.Blob = class { constructor(parts) { this.parts = parts; } };
    globalThis.URL = { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} };
    globalThis.Worker = class {
      constructor() {
        this.idx = workerSeq++;
        this.onmessage = null;
        this.onerror = null;
      }
      postMessage(msg) {
        sent.push({ worker: this.idx, id: msg.id, key: msg.key });
        setTimeout(() => {
          if (this.onmessage) this.onmessage({ data: { id: msg.id, ok: true, result: new Float32Array(4) } });
        }, 20);
      }
      terminate() {}
    };
    VFX.terminateWorker();
    const x = new Float32Array(16);
    // 'voice:1' and 'voice:3' have the same parity in hashKey(k) % 2
    await Promise.all([
      VFX.call('voice', { x, sr: 44100, params: {} }, null, { key: 'voice:1' }),
      VFX.call('voice', { x, sr: 44100, params: {} }, null, { key: 'voice:5' }),
    ]);
    assert.equal(sent.length, 2);
    assert.notEqual(sent[0].worker, sent[1].worker, `expected distinct colliding keys to use idle workers, both went to worker ${sent[0].worker}`);
  } finally {
    VFX.terminateWorker();
    globalThis.Worker = origWorker;
    globalThis.Blob = origBlob;
    globalThis.URL = origURL;
  }
});

test('pitch tracker tracks soprano and child pitches above 500 Hz up to 800 Hz accurately', () => {
  const sr = 44100;
  for (const f of [520, 580, 660, 750]) {
    const x = new Float32Array(sr * 2);
    for (let i = 0; i < x.length; i++) {
      x[i] = 0.6 * Math.sin((2 * Math.PI * f * i) / sr) + 0.3 * Math.sin((2 * Math.PI * 2 * f * i) / sr);
    }
    const tr = DSP.trackPitch(x, sr);
    assert.ok(Math.abs(tr.median - f) < 3, `expected ~${f} Hz, got ${tr.median.toFixed(1)} Hz (octave-low error)`);
  }
});
