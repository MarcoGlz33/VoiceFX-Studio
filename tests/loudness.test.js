'use strict';

// Loudness (BS.1770 integrated loudness, true peak) and the master limiter, in plain JS and as the AudioWorklet
// source (run here in a VM with a stand-in AudioWorkletProcessor). Checked against ffmpeg's ebur128 during
// development: within 0.1 LU on sines, speech-like and gated noise.

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');

require('../src/js/loudness.js');

const { VFX } = globalThis;
const L = VFX.Loudness;
const SR = 44100;
const sine = (amp, f, sec, phase = 0) => new Float32Array(Math.round(SR * sec)).map((_, i) => amp * Math.sin(2 * Math.PI * f * i / SR + phase));

test('integrated loudness: a 1 kHz sine at -20 dBFS RMS on both channels reads -17 LUFS', () => {
  const x = sine(0.1 * Math.SQRT2, 1000, 5);
  const r = L.integrated([x, x], SR);
  assert.ok(Math.abs(r.lufs - -17.0) < 0.1, String(r.lufs));
  const mono = L.integrated([x], SR).lufs;
  assert.ok(Math.abs(mono - -20.0) < 0.1, 'one channel is 3 dB less: ' + mono);
});

test('integrated loudness gates silence and quiet parts out', () => {
  assert.equal(L.integrated([new Float32Array(SR * 2)], SR).lufs, -Infinity);
  const loud = sine(0.2, 1000, 3);
  const withGaps = new Float32Array(SR * 9);
  withGaps.set(loud, 0);
  withGaps.set(loud, SR * 6);
  for (let i = SR * 3; i < SR * 6; i++) withGaps[i] = 0.0005 * Math.sin(i);
  const a = L.integrated([loud], SR).lufs;
  const b = L.integrated([withGaps], SR).lufs;
  assert.ok(Math.abs(a - b) < 0.3, a + ' vs ' + b);
  // Shorter than one 400 ms block: still a value
  assert.ok(Number.isFinite(L.integrated([sine(0.2, 500, 0.2)], SR).lufs));
});

test('true peak finds the peak between samples', () => {
  // A sine at a quarter of the sample rate, 45 degrees off: every sample sits at 0.707 of the peak
  const x = sine(0.9, SR / 4, 1, Math.PI / 4);
  const sp = L.toDb(L.samplePeak([x]));
  const tp = L.toDb(L.truePeak([x]));
  assert.ok(sp < -3.5, String(sp));
  assert.ok(tp > -1.6 && tp < -0.5, String(tp));
});

test('limiter: peaks held at the ceiling (true peak), quiet parts untouched, no delay', () => {
  const n = SR * 3;
  const x = new Float32Array(n).map((_, i) => (i > SR && i < 2 * SR ? 1.8 : 0.3) * Math.sin(2 * Math.PI * 220 * i / SR));
  const [y] = L.limitChannels([x], SR);
  assert.equal(y.length, n);
  assert.ok(L.toDb(L.truePeak([y])) <= -0.99, String(L.toDb(L.truePeak([y]))));
  for (let i = 1000; i < SR - 2000; i++) assert.ok(Math.abs(y[i] - x[i]) < 1e-6, 'quiet part changed at ' + i);
  // Recovers after the loud part (60 ms release: all but gone half a second later)
  for (let i = 2 * SR + 22050; i < n - 100; i++) assert.ok(Math.abs(y[i] - x[i]) < 2e-3, 'no recovery at ' + i);
});

test('the AudioWorklet source runs and limits exactly like the JS limiter', () => {
  const registered = {};
  const sandbox = {
    Math, Float32Array, Float64Array, Array, Number,
    sampleRate: SR,
    AudioWorkletProcessor: class {},
    registerProcessor: (name, cls) => { registered[name] = cls; },
  };
  vm.createContext(sandbox);
  vm.runInContext(L.limiterWorkletSource(), sandbox);
  const Proc = registered['vfx-limiter'];
  assert.equal(typeof Proc, 'function');
  const node = new Proc({ processorOptions: { ceiling: Math.pow(10, -1 / 20), channels: 2 } });
  const x = sine(1.5, 330, 0.5);
  const core = L.createLimiterCore(SR, { channels: 2 });
  const outA = [new Float32Array(x.length), new Float32Array(x.length)];
  core.process([x, x], outA, x.length);
  const outB = [new Float32Array(x.length), new Float32Array(x.length)];
  for (let i = 0; i < x.length; i += 128) {
    const n = Math.min(128, x.length - i);
    const blockOut = [new Float32Array(n), new Float32Array(n)];
    assert.equal(node.process([[x.subarray(i, i + n), x.subarray(i, i + n)]], [blockOut]), true);
    outB[0].set(blockOut[0], i);
    outB[1].set(blockOut[1], i);
  }
  for (let i = 0; i < x.length; i++) assert.ok(Math.abs(outA[0][i] - outB[0][i]) < 1e-6, 'sample ' + i);
  // With no input for a second it lets the browser drop it
  let alive = true;
  for (let k = 0; k < 400 && alive; k++) alive = node.process([[]], [[new Float32Array(128), new Float32Array(128)]]);
  assert.equal(alive, false);
});

test('expander: room noise between words goes down by the range, the words pass unchanged', () => {
  const n = SR * 2;
  const x = new Float32Array(n);
  const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1; })();
  // 0.5 s of "speech" (a tone at -14 dBFS), 1 s of room noise at -55 dBFS, 0.5 s of speech
  for (let i = 0; i < n; i++) {
    const talk = i < SR / 2 || i >= 1.5 * SR;
    x[i] = talk ? 0.2 * Math.sin(2 * Math.PI * 200 * i / SR) : 0.0018 * rnd();
  }
  const run = (range) => {
    const core = L.createExpanderCore(SR, {});
    const y = new Float32Array(n);
    core.process(x, y, n, () => range);
    return { y, lat: core.latency };
  };
  const rmsDb = (a, s0, s1) => { let s = 0; for (let i = s0; i < s1; i++) s += a[i] * a[i]; return 10 * Math.log10(s / (s1 - s0)); };
  const off = run(0);
  const on = run(12);
  // range 0: a plain delay
  for (let i = off.lat; i < n; i += 997) assert.ok(Math.abs(off.y[i] - x[i - off.lat]) < 1e-7);
  // the noise in the middle (after the gate closed) is 12 dB down, the speech is not touched
  const noiseDrop = rmsDb(off.y, 0.9 * SR, 1.4 * SR) - rmsDb(on.y, 0.9 * SR, 1.4 * SR);
  assert.ok(noiseDrop > 11 && noiseDrop < 12.5, 'noise down by ' + noiseDrop);
  const speechChange = rmsDb(on.y, 0.1 * SR, 0.45 * SR) - rmsDb(off.y, 0.1 * SR, 0.45 * SR);
  assert.ok(Math.abs(speechChange) < 0.05, 'speech changed by ' + speechChange);
  // the gate is already open when the second word starts (it looks 5 ms ahead): its first 10 ms are not cut
  const onset = Math.round(1.5 * SR) + on.lat;
  assert.ok(rmsDb(on.y, onset, onset + Math.round(0.01 * SR)) - rmsDb(off.y, onset, onset + Math.round(0.01 * SR)) > -1.5);
  // and the worklet source registers it
  const registered = {};
  const sandbox = { Math, Float32Array, Float64Array, Array, Number, sampleRate: SR, AudioWorkletProcessor: class {}, registerProcessor: (name, cls) => { registered[name] = cls; } };
  vm.createContext(sandbox);
  vm.runInContext(L.limiterWorkletSource(), sandbox);
  assert.equal(typeof registered['vfx-expander'], 'function');
  assert.equal(registered['vfx-expander'].parameterDescriptors.map((d) => d.name).join(','), 'range');
});

test('loudGain targets mono LUFS/peak on mono downmix and respects mono true-peak ceiling', () => {
  require('../src/js/dsp.js');
  require('../src/js/scenes.js');
  require('../src/js/presets.js');
  require('../src/js/engine.js');
  VFX.Engine.create({});

  const m = {
    lufs: -18,
    peakDb: -1.94,
    tpDb: -1.94,
    monoPeakDb: -7.96,
    monoLufs: -24,
    monoTpDb: -7.96,
  };
  const gStereoPeak = VFX._loudGain(m, 'peak', false);
  const gMonoPeak = VFX._loudGain(m, 'peak', true);
  assert.ok(Math.abs(gStereoPeak.gainDb - 0.94) < 0.05, `stereo peak gain: ${gStereoPeak.gainDb}`);
  assert.ok(Math.abs(gMonoPeak.gainDb - 6.96) < 0.05, `mono peak gain should normalize downmix: ${gMonoPeak.gainDb}`);

  const gStereoLufs = VFX._loudGain(m, -16, false);
  const gMonoLufs = VFX._loudGain(m, -16, true);
  assert.ok(Math.abs(gStereoLufs.gainDb - 2.0) < 0.05, `stereo lufs gain: ${gStereoLufs.gainDb}`);
  assert.ok(Math.abs(gMonoLufs.gainDb - 8.0) < 0.05, `mono lufs gain should bring mono downmix to -16 LUFS: ${gMonoLufs.gainDb}`);
});

test('engine previewLevel and loudnessInfo do not apply stale loudness measurements from an older mix', async () => {
  const eng = VFX.Engine.create({});
  const x = new Float32Array(SR * 2).map((_, i) => 0.4 * Math.sin(2 * Math.PI * 440 * i / SR));
  await eng.setVoiceAudio(0, x);
  const info0 = eng.getLoudness();
  assert.equal(info0.upToDate, false, 'loudness is not up to date immediately after voice change');
  assert.equal(info0.gainDb, 0, 'stale gain is not applied when mix key changes');
});

test('the preview keeps the last measured loudness while a changed mix is measured again (no 12 dB dip per edit)', async () => {
  const eng = VFX.Engine.create({});
  const x = new Float32Array(SR * 2).map((_, i) => 0.02 * Math.sin(2 * Math.PI * 220 * i / SR));
  await eng.setVoiceAudio(0, x);
  // A quiet take measured at -28 LUFS: the default -16 LUFS target plays it 12 dB up
  eng._setLoudness({ lufs: -28, peakDb: -30, tpDb: -30, monoLufs: -28, monoPeakDb: -30, monoTpDb: -30 });
  const measured = eng.getPreviewLevel();
  assert.ok(Math.abs(20 * Math.log10(measured) - 12) < 0.01, `measured: ${(20 * Math.log10(measured)).toFixed(2)} dB`);
  // An edit: the mix is no longer the measured one; the display says so, the level stays until the next measurement
  eng.setParam('reverbMix', 0.3, true);
  assert.equal(eng.getLoudness().upToDate, false);
  assert.equal(eng.getPreviewLevel(), measured, 'the level does not drop to the master level and jump back');
});
